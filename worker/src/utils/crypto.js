/**
 * 密码工具函数
 * Cloudflare Workers Web Crypto API
 */

const PASSWORD_HASH_VERSION = 'pbkdf2_sha256';
const PASSWORD_HASH_ITERATIONS = 120000;
const PASSWORD_SALT_BYTES = 16;
const PASSWORD_KEY_BYTES = 32;

function bytesToHex(bytes) {
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
    if (hex.length % 2 !== 0) {
        throw new Error('Invalid hex string');
    }

    const bytes = new Uint8Array(hex.length / 2);
    for (let index = 0; index < hex.length; index += 2) {
        bytes[index / 2] = Number.parseInt(hex.slice(index, index + 2), 16);
    }
    return bytes;
}

async function derivePasswordHash(password, salt, iterations = PASSWORD_HASH_ITERATIONS) {
    const encoder = new TextEncoder();
    const passwordKey = await crypto.subtle.importKey(
        'raw',
        encoder.encode(password),
        'PBKDF2',
        false,
        ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
        {
            name: 'PBKDF2',
            hash: 'SHA-256',
            salt,
            iterations,
        },
        passwordKey,
        PASSWORD_KEY_BYTES * 8
    );

    return bytesToHex(new Uint8Array(bits));
}

async function hashLegacyPassword(password) {
    const encoder = new TextEncoder();
    const data = encoder.encode(password);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return bytesToHex(new Uint8Array(hashBuffer));
}

function constantTimeEqual(left, right) {
    if (left.length !== right.length) {
        return false;
    }

    let result = 0;
    for (let index = 0; index < left.length; index++) {
        result |= left.charCodeAt(index) ^ right.charCodeAt(index);
    }
    return result === 0;
}

export function isLegacyPasswordHash(passwordHash) {
    return !passwordHash.includes('$');
}

/**
 * 哈希密码
 */
export async function hashPassword(password) {
    const salt = crypto.getRandomValues(new Uint8Array(PASSWORD_SALT_BYTES));
    const derivedHash = await derivePasswordHash(password, salt);
    return [
        PASSWORD_HASH_VERSION,
        String(PASSWORD_HASH_ITERATIONS),
        bytesToHex(salt),
        derivedHash,
    ].join('$');
}

/**
 * 验证密码
 */
export async function verifyPassword(password, passwordHash) {
    if (isLegacyPasswordHash(passwordHash)) {
        const legacyHash = await hashLegacyPassword(password);
        return constantTimeEqual(legacyHash, passwordHash);
    }

    const [version, iterationString, saltHex, storedHash] = passwordHash.split('$');
    if (version !== PASSWORD_HASH_VERSION || !iterationString || !saltHex || !storedHash) {
        return false;
    }

    const iterations = Number.parseInt(iterationString, 10);
    if (!Number.isInteger(iterations) || iterations < 1000) {
        return false;
    }

    const derivedHash = await derivePasswordHash(password, hexToBytes(saltHex), iterations);
    return constantTimeEqual(derivedHash, storedHash);
}

/**
 * 生成会话 token
 */
export function generateToken() {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    return bytesToHex(array);
}
