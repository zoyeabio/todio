/**
 * 认证 API
 * 处理用户注册、登录、登出
 */

import { hashPassword, verifyPassword, generateToken } from '../utils/crypto.js';

/**
 * 用户注册
 * @param {object} env - Worker 环境变量
 * @param {string} email - 用户邮箱
 * @param {string} password - 明文密码
 * @returns {Promise<object>} 注册结果
 */
export async function registerUser(env, email, password) {
    // 检查邮箱是否已存在
    const existingUser = await env.DB.prepare(
        'SELECT id FROM users WHERE email = ?'
    ).bind(email).first();

    if (existingUser) {
        return {
            success: false,
            error: '邮箱已被注册'
        };
    }

    // 哈希密码
    const passwordHash = await hashPassword(password);

    // 创建用户
    const stmt = env.DB.prepare(
        'INSERT INTO users (email, password_hash) VALUES (?, ?)'
    );

    try {
        const result = await stmt.bind(email, passwordHash).run();
        return {
            success: true,
            userId: result.meta.last_row_id
        };
    } catch (error) {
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
export async function loginUser(env, email, password) {
    // 查找用户
    const user = await env.DB.prepare(
        'SELECT id, password_hash FROM users WHERE email = ? AND is_active = 1'
    ).bind(email).first();

    if (!user) {
        return {
            success: false,
            error: '邮箱或密码错误'
        };
    }

    // 验证密码
    const isValid = await verifyPassword(password, user.password_hash);
    if (!isValid) {
        return {
            success: false,
            error: '邮箱或密码错误'
        };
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
export async function cleanExpiredSessions(env) {
    const result = await env.DB.prepare(
        'DELETE FROM sessions WHERE expires_at < ?'
    ).bind(new Date().toISOString()).run();

    return result.meta.changes;
}
