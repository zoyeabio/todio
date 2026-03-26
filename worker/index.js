/**
 * Todio Worker
 * API, auth, and static asset routing for Cloudflare Workers.
 */

import { loginUser, logoutUser, registerUser, verifySession } from './src/api/auth.js';
import {
    batchCreateTasks,
    createTask,
    createTaskState,
    deleteTask,
    getTasksByDate,
    getTasksByDateRange,
    getTasksByType,
    getTasksByUser,
    updateTask,
} from './src/api/tasks.js';

const ALLOWED_ORIGINS = {
    development: ['http://localhost:8787', 'http://127.0.0.1:8787'],
    production: ['https://todio.cloud', 'https://www.todio.cloud'],
};

function getCorsHeaders(request, env) {
    const origin = request.headers.get('Origin');
    const isDevelopment = env?.ENVIRONMENT === 'development' ||
        (origin && (origin.includes('localhost') || origin.includes('127.0.0.1')));

    const allowedOrigins = isDevelopment
        ? ALLOWED_ORIGINS.development
        : ALLOWED_ORIGINS.production;

    const headers = {
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'X-XSS-Protection': '1; mode=block',
    };

    if (origin && allowedOrigins.includes(origin)) {
        headers['Access-Control-Allow-Origin'] = origin;
        headers['Vary'] = 'Origin';
    }

    return headers;
}

function createRequestId() {
    if (typeof crypto?.randomUUID === 'function') {
        return crypto.randomUUID();
    }

    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function jsonResponse(data, request, env, requestId, init = {}) {
    const headers = new Headers(getCorsHeaders(request, env));
    const extraHeaders = new Headers(init.headers ?? {});

    for (const [key, value] of extraHeaders.entries()) {
        headers.set(key, value);
    }

    if (requestId) {
        headers.set('X-Request-Id', requestId);
    }

    return Response.json(data, {
        ...init,
        headers,
    });
}

function parseCookies(request) {
    const cookieHeader = request.headers.get('Cookie');
    if (!cookieHeader) {
        return {};
    }

    return Object.fromEntries(
        cookieHeader
            .split(';')
            .map((part) => part.trim())
            .filter(Boolean)
            .map((part) => {
                const separatorIndex = part.indexOf('=');
                if (separatorIndex === -1) {
                    return [part, ''];
                }

                return [
                    part.slice(0, separatorIndex),
                    decodeURIComponent(part.slice(separatorIndex + 1)),
                ];
            })
    );
}

function getToken(request) {
    const authHeader = request.headers.get('Authorization');
    if (authHeader?.startsWith('Bearer ')) {
        return authHeader.slice('Bearer '.length);
    }

    return parseCookies(request).todio_session ?? null;
}

function getClientIp(request) {
    const forwarded = request.headers.get('CF-Connecting-IP') ?? request.headers.get('X-Forwarded-For');
    if (!forwarded) {
        return null;
    }

    return forwarded.split(',')[0].trim() || null;
}

async function getCurrentUser(env, token) {
    if (!token) {
        return null;
    }

    return verifySession(env, token);
}

function isAssetRequest(request) {
    return request.method === 'GET' || request.method === 'HEAD';
}

async function serveAsset(request, env) {
    if (!env?.ASSETS?.fetch) {
        return new Response('Not found', { status: 404 });
    }

    return env.ASSETS.fetch(request);
}

function withRequestId(response, requestId) {
    if (!requestId) {
        return response;
    }

    const headers = new Headers(response.headers);
    headers.set('X-Request-Id', requestId);

    return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
    });
}

function createSessionCookie(token, env) {
    const parts = [
        `todio_session=${encodeURIComponent(token)}`,
        'HttpOnly',
        'Path=/',
        'SameSite=Lax',
        'Max-Age=2592000',
    ];

    if (env?.ENVIRONMENT === 'production') {
        parts.push('Secure');
    }

    return parts.join('; ');
}

function createExpiredSessionCookie(env) {
    const parts = [
        'todio_session=',
        'HttpOnly',
        'Path=/',
        'SameSite=Lax',
        'Max-Age=0',
        'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    ];

    if (env?.ENVIRONMENT === 'production') {
        parts.push('Secure');
    }

    return parts.join('; ');
}

export default {
    async fetch(request, env) {
        const requestId = createRequestId();
        const respondJson = (data, init = {}) => jsonResponse(data, request, env, requestId, init);
        const respondNotFound = () => new Response('Not found', {
            status: 404,
            headers: {
                ...getCorsHeaders(request, env),
                'X-Request-Id': requestId,
            },
        });

        if (request.method === 'OPTIONS') {
            return new Response(null, {
                headers: {
                    ...getCorsHeaders(request, env),
                    'X-Request-Id': requestId,
                },
            });
        }

        const url = new URL(request.url);
        const path = url.pathname;

        try {
            if (path === '/api/auth/register' && request.method === 'POST') {
                const body = await request.json();
                const result = await registerUser(env, body.email, body.password, {
                    clientIp: getClientIp(request),
                });
                return respondJson(result, {
                    headers: { 'Cache-Control': 'no-store' },
                });
            }

            if (path === '/api/auth/login' && request.method === 'POST') {
                const body = await request.json();
                const result = await loginUser(env, body.email, body.password, {
                    clientIp: getClientIp(request),
                });
                return respondJson(result, {
                    headers: result.success
                        ? {
                            'Set-Cookie': createSessionCookie(result.token, env),
                            'Cache-Control': 'no-store',
                        }
                        : { 'Cache-Control': 'no-store' },
                });
            }

            const token = getToken(request);
            const currentUser = await getCurrentUser(env, token);

            if (path === '/health' && request.method === 'GET') {
                return respondJson({
                    status: 'ok',
                    timestamp: new Date().toISOString(),
                    environment: env.ENVIRONMENT || 'development',
                    phase: 'Phase 6',
                    user: currentUser?.email || 'anonymous',
                    requestId,
                });
            }

            if (path === '/api/auth/verify' && request.method === 'GET') {
                if (!currentUser) {
                    return respondJson(
                        { success: false, error: 'Unauthorized' },
                        { status: 401 }
                    );
                }

                return respondJson({ success: true, user: currentUser }, {
                    headers: { 'Cache-Control': 'no-store' },
                });
            }

            if (path === '/api/auth/logout' && request.method === 'POST') {
                if (token) {
                    await logoutUser(env, token);
                }
                return respondJson(
                    { success: true },
                    {
                        headers: {
                            'Set-Cookie': createExpiredSessionCookie(env),
                            'Cache-Control': 'no-store',
                        },
                    }
                );
            }

            if (path.startsWith('/api/')) {
                if (!currentUser) {
                    return respondJson({ error: 'Unauthorized' }, { status: 401 });
                }

                if (path === '/api/tasks/batch' && request.method === 'POST') {
                    try {
                        const body = await request.json();
                        const result = await batchCreateTasks(env, currentUser.userId, body.tasks);
                        return respondJson(result);
                    } catch (error) {
                        return respondJson({ success: false, error: error.message }, { status: 400 });
                    }
                }

                if (path === '/api/tasks' && request.method === 'POST') {
                    try {
                        const body = await request.json();
                        const result = await createTask(env, currentUser.userId, body.task);
                        return respondJson({ success: true, result });
                    } catch (error) {
                        return respondJson({ success: false, error: error.message }, { status: 400 });
                    }
                }

                if (/^\/api\/tasks\/\w+\/states$/.test(path) && request.method === 'POST') {
                    try {
                        const taskId = path.split('/')[3];
                        const body = await request.json();
                        const result = await createTaskState(env, currentUser.userId, taskId, body.state);
                        return respondJson({ success: true, result });
                    } catch (error) {
                        return respondJson({ success: false, error: error.message }, { status: 400 });
                    }
                }

                if (path === '/api/tasks' && request.method === 'GET') {
                    const tasks = await getTasksByUser(env, currentUser.userId);
                    return respondJson(tasks.results);
                }

                if (path === '/api/tasks/date' && request.method === 'GET') {
                    try {
                        const date = url.searchParams.get('date');
                        const tasks = await getTasksByDate(env, currentUser.userId, date);
                        return respondJson(tasks.results);
                    } catch (error) {
                        return respondJson({ success: false, error: error.message }, { status: 400 });
                    }
                }

                if (/^\/api\/tasks\/\w+$/.test(path) && request.method === 'PUT') {
                    try {
                        const taskId = path.split('/').pop();
                        const body = await request.json();
                        const result = await updateTask(env, currentUser.userId, taskId, body.updates);
                        return respondJson({ success: true, result });
                    } catch (error) {
                        return respondJson({ success: false, error: error.message }, { status: 400 });
                    }
                }

                if (/^\/api\/tasks\/\w+$/.test(path) && request.method === 'DELETE') {
                    try {
                        const taskId = path.split('/').pop();
                        const result = await deleteTask(env, currentUser.userId, taskId, {
                            date: url.searchParams.get('date'),
                            cascadeSubtasks: url.searchParams.get('cascadeSubtasks') === 'true',
                            deleteAllStates: url.searchParams.get('deleteAllStates') === 'true',
                        });
                        return respondJson({ success: true, result });
                    } catch (error) {
                        return respondJson({ success: false, error: error.message }, { status: 400 });
                    }
                }

                if (path === '/api/tasks/filter/type' && request.method === 'GET') {
                    try {
                        const type = url.searchParams.get('type');
                        const tasks = await getTasksByType(env, currentUser.userId, type);
                        return respondJson(tasks.results);
                    } catch (error) {
                        return respondJson({ success: false, error: error.message }, { status: 400 });
                    }
                }

                if (path === '/api/tasks/filter/range' && request.method === 'GET') {
                    try {
                        const startDate = url.searchParams.get('startDate');
                        const endDate = url.searchParams.get('endDate');
                        const tasks = await getTasksByDateRange(env, currentUser.userId, startDate, endDate);
                        return respondJson(tasks.results);
                    } catch (error) {
                        return respondJson({ success: false, error: error.message }, { status: 400 });
                    }
                }

                return respondJson({ error: 'Not found' }, { status: 404 });
            }

            if (isAssetRequest(request)) {
                return withRequestId(await serveAsset(request, env), requestId);
            }

            return respondNotFound();
        } catch (error) {
            console.error('Worker request failed', {
                requestId,
                method: request.method,
                path,
                error: error.message,
            });

            const isDevelopment = env?.ENVIRONMENT === 'development';
            return respondJson(
                {
                    error: isDevelopment ? error.message : 'Internal Server Error',
                    requestId,
                    ...(isDevelopment && { stack: error.stack }),
                },
                { status: 500 }
            );
        }
    },
};
