import test from 'node:test';
import assert from 'node:assert/strict';

import { cleanExpiredSessions, loginUser, registerUser } from '../worker/src/api/auth.js';
import { MockD1Database } from '../support/mock-d1.js';

function createMockEnv() {
    return {
        env: {
            DB: new MockD1Database(),
        },
    };
}

async function hashLegacyPassword(password) {
    const buffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password));
    return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

test('registerUser rejects invalid email and weak password on the server side', async () => {
    const { env } = createMockEnv();

    const invalidEmail = await registerUser(env, 'not-an-email', 'password123');
    assert.equal(invalidEmail.success, false);
    assert.match(invalidEmail.error, /邮箱格式/);

    const weakPassword = await registerUser(env, 'user@example.com', 'short');
    assert.equal(weakPassword.success, false);
    assert.match(weakPassword.error, /至少需要 8 位/);

    assert.equal(env.DB.users.length, 0);
});

test('registerUser stores a salted pbkdf2 password hash', async () => {
    const { env } = createMockEnv();

    const result = await registerUser(env, 'user@example.com', 'password123', {
        clientIp: '203.0.113.10',
        now: new Date('2026-03-25T12:00:00.000Z'),
    });

    assert.equal(result.success, true);
    assert.equal(env.DB.users.length, 1);
    assert.match(env.DB.users[0].password_hash, /^pbkdf2_sha256\$\d+\$[a-f0-9]+\$[a-f0-9]+$/);
    assert.equal(env.DB.authRateLimits.length, 0);
});

test('loginUser upgrades legacy password hashes after a successful login', async () => {
    const { env } = createMockEnv();
    env.DB.users.push({
        id: 1,
        email: 'legacy@example.com',
        password_hash: await hashLegacyPassword('password123'),
        is_active: 1,
        last_login: null,
    });

    const result = await loginUser(env, 'legacy@example.com', 'password123', {
        clientIp: '203.0.113.20',
        now: new Date('2026-03-25T12:00:00.000Z'),
    });

    assert.equal(result.success, true);
    assert.equal(env.DB.sessions.length, 1);
    assert.match(env.DB.users[0].password_hash, /^pbkdf2_sha256\$\d+\$[a-f0-9]+\$[a-f0-9]+$/);
    assert.equal(env.DB.authRateLimits.length, 0);
});

test('loginUser rate limits repeated failed attempts from the same client ip', async () => {
    const { env } = createMockEnv();
    const passwordHash = await hashLegacyPassword('password123');
    env.DB.users.push({
        id: 1,
        email: 'user@example.com',
        password_hash: passwordHash,
        is_active: 1,
        last_login: null,
    });

    for (let attempt = 1; attempt < 5; attempt++) {
        const result = await loginUser(env, 'user@example.com', 'wrong-password', {
            clientIp: '203.0.113.30',
            now: new Date(`2026-03-25T12:0${attempt}:00.000Z`),
        });
        assert.equal(result.success, false);
        assert.equal(result.error, '邮箱或密码错误');
    }

    const blocked = await loginUser(env, 'user@example.com', 'wrong-password', {
        clientIp: '203.0.113.30',
        now: new Date('2026-03-25T12:05:00.000Z'),
    });

    assert.equal(blocked.success, false);
    assert.equal(blocked.error, '请求过于频繁，请稍后再试');
    assert.equal(env.DB.authRateLimits.length, 1);
    assert.equal(env.DB.authRateLimits[0].failures, 5);
    assert.match(env.DB.authRateLimits[0].key, /^login:/);
});

test('cleanExpiredSessions removes only expired sessions', async () => {
    const { env } = createMockEnv();
    env.DB.sessions.push(
        {
            id: 'expired',
            user_id: 1,
            expires_at: '2026-03-24T00:00:00.000Z',
        },
        {
            id: 'active',
            user_id: 1,
            expires_at: '2026-03-26T00:00:00.000Z',
        }
    );

    const removed = await cleanExpiredSessions(env, new Date('2026-03-25T12:00:00.000Z'));

    assert.equal(removed, 1);
    assert.deepEqual(env.DB.sessions.map((item) => item.id), ['active']);
});
