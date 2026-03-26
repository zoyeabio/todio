/**
 * 认证 API
 * 处理用户注册、登录、登出
 */

import { generateToken, hashPassword, isLegacyPasswordHash, verifyPassword } from '../utils/crypto.js';
import { validateEmail, validatePassword } from '../utils/validation.js';

const AUTH_RATE_LIMIT_MAX_FAILURES = 5;
const AUTH_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const AUTH_RATE_LIMIT_BLOCK_MS = 15 * 60 * 1000;
const AUTH_RATE_LIMIT_ERROR = '请求过于频繁，请稍后再试';

function getNow(context = {}) {
    return context.now instanceof Date ? context.now : new Date();
}

function getAuthThrottleKey(action, context = {}) {
    const normalizedIp = typeof context.clientIp === 'string' && context.clientIp.trim().length > 0
        ? context.clientIp.trim().slice(0, 128)
        : 'unknown';

    return `${action}:${normalizedIp}`;
}

async function getAuthRateLimit(env, key) {
    return env.DB.prepare(`
        SELECT key, failures, first_failure_at, last_failure_at, blocked_until
        FROM auth_rate_limits
        WHERE key = ?
    `).bind(key).first();
}

async function clearAuthRateLimit(env, key) {
    await env.DB.prepare(`
        DELETE FROM auth_rate_limits
        WHERE key = ?
    `).bind(key).run();
}

async function ensureAuthAllowed(env, key, now) {
    const rateLimit = await getAuthRateLimit(env, key);
    if (!rateLimit?.blocked_until) {
        return;
    }

    if (new Date(rateLimit.blocked_until) > now) {
        throw new Error(AUTH_RATE_LIMIT_ERROR);
    }

    await clearAuthRateLimit(env, key);
}

async function recordAuthFailure(env, key, now) {
    const existingLimit = await getAuthRateLimit(env, key);
    const nowIso = now.toISOString();
    const windowStart = now.getTime() - AUTH_RATE_LIMIT_WINDOW_MS;
    const withinWindow = existingLimit?.last_failure_at &&
        new Date(existingLimit.last_failure_at).getTime() >= windowStart;

    const failures = withinWindow ? (existingLimit.failures + 1) : 1;
    const firstFailureAt = withinWindow
        ? (existingLimit.first_failure_at ?? nowIso)
        : nowIso;
    const blockedUntil = failures >= AUTH_RATE_LIMIT_MAX_FAILURES
        ? new Date(now.getTime() + AUTH_RATE_LIMIT_BLOCK_MS).toISOString()
        : null;

    await env.DB.prepare(`
        INSERT INTO auth_rate_limits (key, failures, first_failure_at, last_failure_at, blocked_until)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
            failures = excluded.failures,
            first_failure_at = excluded.first_failure_at,
            last_failure_at = excluded.last_failure_at,
            blocked_until = excluded.blocked_until
    `).bind(key, failures, firstFailureAt, nowIso, blockedUntil).run();

    return blockedUntil;
}

async function runAuthMaintenance(env, now) {
    await cleanExpiredSessions(env, now);
    await env.DB.prepare(`
        DELETE FROM auth_rate_limits
        WHERE (blocked_until IS NOT NULL AND blocked_until < ?)
           OR (last_failure_at < ?)
    `).bind(
        now.toISOString(),
        new Date(now.getTime() - AUTH_RATE_LIMIT_WINDOW_MS).toISOString()
    ).run();
}

/**
 * 用户注册
 * @param {object} env - Worker 环境变量
 * @param {string} email - 用户邮箱
 * @param {string} password - 明文密码
 * @returns {Promise<object>} 注册结果
 */
export async function registerUser(env, email, password, context = {}) {
    const now = getNow(context);
    const throttleKey = getAuthThrottleKey('register', context);

    const emailValidation = validateEmail(email);
    if (!emailValidation.valid) {
        return {
            success: false,
            error: emailValidation.error
        };
    }

    const passwordValidation = validatePassword(password);
    if (!passwordValidation.valid) {
        return {
            success: false,
            error: passwordValidation.error
        };
    }

    try {
        await runAuthMaintenance(env, now);
        await ensureAuthAllowed(env, throttleKey, now);
    } catch (error) {
        return {
            success: false,
            error: error.message
        };
    }

    // 检查邮箱是否已存在
    const existingUser = await env.DB.prepare(
        'SELECT id FROM users WHERE email = ?'
    ).bind(emailValidation.value).first();

    if (existingUser) {
        const blockedUntil = await recordAuthFailure(env, throttleKey, now);
        return {
            success: false,
            error: blockedUntil ? AUTH_RATE_LIMIT_ERROR : '邮箱已被注册'
        };
    }

    // 哈希密码
    const passwordHash = await hashPassword(password);

    // 创建用户
    const stmt = env.DB.prepare(
        'INSERT INTO users (email, password_hash) VALUES (?, ?)'
    );

    try {
        const result = await stmt.bind(emailValidation.value, passwordHash).run();
        await clearAuthRateLimit(env, throttleKey);
        return {
            success: true,
            userId: result.meta.last_row_id
        };
    } catch (error) {
        await recordAuthFailure(env, throttleKey, now);
        return {
            success: false,
            error: '注册失败：' + error.message
        };
    }
}

/**
 * 用户登录
 * @param {object} env - Worker 环境变量
 * @param {string} email - 用户邮箱
 * @param {string} password - 明文密码
 * @returns {Promise<object>} 登录结果
 */
export async function loginUser(env, email, password, context = {}) {
    const now = getNow(context);
    const throttleKey = getAuthThrottleKey('login', context);

    const emailValidation = validateEmail(email);
    if (!emailValidation.valid) {
        return {
            success: false,
            error: emailValidation.error
        };
    }

    if (typeof password !== 'string' || password.length === 0) {
        return {
            success: false,
            error: '密码不能为空'
        };
    }

    try {
        await runAuthMaintenance(env, now);
        await ensureAuthAllowed(env, throttleKey, now);
    } catch (error) {
        return {
            success: false,
            error: error.message
        };
    }

    // 查找用户
    const user = await env.DB.prepare(
        'SELECT id, password_hash FROM users WHERE email = ? AND is_active = 1'
    ).bind(emailValidation.value).first();

    if (!user) {
        const blockedUntil = await recordAuthFailure(env, throttleKey, now);
        return {
            success: false,
            error: blockedUntil ? AUTH_RATE_LIMIT_ERROR : '邮箱或密码错误'
        };
    }

    // 验证密码
    const isValid = await verifyPassword(password, user.password_hash);
    if (!isValid) {
        const blockedUntil = await recordAuthFailure(env, throttleKey, now);
        return {
            success: false,
            error: blockedUntil ? AUTH_RATE_LIMIT_ERROR : '邮箱或密码错误'
        };
    }

    if (isLegacyPasswordHash(user.password_hash)) {
        const upgradedPasswordHash = await hashPassword(password);
        await env.DB.prepare(
            'UPDATE users SET password_hash = ? WHERE id = ?'
        ).bind(upgradedPasswordHash, user.id).run();
    }

    // 生成 session token
    const token = generateToken();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 天

    // 创建 session
    await env.DB.prepare(
        'INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)'
    ).bind(token, user.id, expiresAt.toISOString()).run();

    // 更新最后登录时间
    await env.DB.prepare(
        'UPDATE users SET last_login = ? WHERE id = ?'
    ).bind(new Date().toISOString(), user.id).run();

    await clearAuthRateLimit(env, throttleKey);

    return {
        success: true,
        token,
        userId: user.id,
        expiresAt: expiresAt.toISOString()
    };
}

/**
 * 验证 session token
 * @param {object} env - Worker 环境变量
 * @param {string} token - session token
 * @returns {Promise<object|null>} 用户信息或 null
 */
export async function verifySession(env, token) {
    const session = await env.DB.prepare(`
        SELECT s.user_id, s.expires_at, u.email, u.is_active
        FROM sessions s
        JOIN users u ON s.user_id = u.id
        WHERE s.id = ?
    `).bind(token).first();

    if (!session) {
        return null;
    }

    // 检查是否过期
    const expiresAt = new Date(session.expires_at);
    if (expiresAt < new Date()) {
        // 删除过期 session
        await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(token).run();
        return null;
    }

    // 检查用户是否激活
    if (!session.is_active) {
        return null;
    }

    return {
        userId: session.user_id,
        email: session.email
    };
}

/**
 * 用户登出
 * @param {object} env - Worker 环境变量
 * @param {string} token - session token
 * @returns {Promise<boolean>} 是否成功
 */
export async function logoutUser(env, token) {
    const result = await env.DB.prepare(
        'DELETE FROM sessions WHERE id = ?'
    ).bind(token).run();

    return result.meta.changes > 0;
}

/**
 * 清理过期 sessions
 * @param {object} env - Worker 环境变量
 * @returns {Promise<number>} 删除的数量
 */
export async function cleanExpiredSessions(env, now = new Date()) {
    const result = await env.DB.prepare(
        'DELETE FROM sessions WHERE expires_at < ?'
    ).bind(now.toISOString()).run();

    return result.meta.changes;
}
