const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TASK_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TASK_TYPES = new Set(['experiment', 'trade', 'study', 'other']);

export function normalizeEmail(email) {
    if (typeof email !== 'string') {
        return '';
    }

    return email.trim();
}

export function validateEmail(email) {
    const normalizedEmail = normalizeEmail(email);

    if (normalizedEmail.length === 0) {
        return { valid: false, error: '邮箱不能为空' };
    }

    if (!EMAIL_REGEX.test(normalizedEmail)) {
        return { valid: false, error: '邮箱格式不正确' };
    }

    return { valid: true, value: normalizedEmail };
}

export function validatePassword(password) {
    if (typeof password !== 'string' || password.length === 0) {
        return { valid: false, error: '密码不能为空' };
    }

    if (password.length < 8) {
        return { valid: false, error: '密码至少需要 8 位字符' };
    }

    if (password.length > 128) {
        return { valid: false, error: '密码过长（最大 128 字符）' };
    }

    return { valid: true };
}

export function validateTaskText(text) {
    if (typeof text !== 'string') {
        return { valid: false, error: '任务名称不能为空' };
    }

    const normalizedText = text.trim();
    if (normalizedText.length === 0) {
        return { valid: false, error: '任务名称不能为空' };
    }

    if (normalizedText.length > 200) {
        return { valid: false, error: '任务名称过长（最大 200 字符）' };
    }

    return { valid: true, value: normalizedText };
}

export function validatePercent(percent) {
    if (!Number.isInteger(percent)) {
        return { valid: false, error: '进度必须是整数' };
    }

    if (percent < 0 || percent > 100) {
        return { valid: false, error: '进度必须在 0 到 100 之间' };
    }

    return { valid: true, value: percent };
}

export function validateTaskType(type) {
    const normalizedType = type ?? 'other';
    if (!TASK_TYPES.has(normalizedType)) {
        return { valid: false, error: '任务类型无效' };
    }

    return { valid: true, value: normalizedType };
}

export function validateTaskDate(date) {
    if (typeof date !== 'string' || !TASK_DATE_REGEX.test(date)) {
        return { valid: false, error: '任务日期格式无效' };
    }

    return { valid: true, value: date };
}
