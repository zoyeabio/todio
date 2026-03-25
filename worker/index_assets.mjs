/**
 * Todio Worker - 提供静态文件和 API
 * 让用户可以直接在浏览器访问 http://localhost:8787
 */

import { batchCreateTasks, getTasksByUser, getTasksByDate, updateTask, deleteTask, getTasksByType, getTasksByDateRange } from './src/api/tasks.js';
import htmlContent from '../index.html?raw';

// CORS headers
const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

/**
 * 主请求处理器
 */
export default {
    async fetch(request, env, ctx) {
        // CORS 预检请求
        if (request.method === 'OPTIONS') {
            return new Response(null, { headers: corsHeaders });
        }

        const url = new URL(request.url);
        const path = url.pathname;

        try {
            // ========== 静态文件路由 ==========
            
            // 根路径 - 返回 Todio 界面
            if (path === '/' && request.method === 'GET') {
                return new Response(htmlContent, {
                    headers: {
                        'Content-Type': 'text/html; charset=utf-8',
                        'Cache-Control': 'no-cache'
                    }
                });
            }

            // ========== API 路由 ==========

            // Health check
            if (path === '/health' && request.method === 'GET') {
                return Response.json({
                    status: 'ok',
                    timestamp: new Date().toISOString(),
                    environment: env.ENVIRONMENT || 'development'
                }, { headers: corsHeaders });
            }

            // Batch tasks endpoint
            if (path === '/api/tasks/batch' && request.method === 'POST') {
                const body = await request.json();
                const result = await batchCreateTasks(env, body.userId, body.tasks);
                return Response.json(result, { headers: corsHeaders });
            }

            // Get all tasks for user
            if (path === '/api/tasks' && request.method === 'GET') {
                const userId = url.searchParams.get('userId');
                if (!userId) {
                    return Response.json({ error: 'userId required' }, {
                        status: 400,
                        headers: corsHeaders
                    });
                }
                const tasks = await getTasksByUser(env, userId);
                return Response.json(tasks.results, { headers: corsHeaders });
            }

            // Get tasks for specific date
            if (path === '/api/tasks/date' && request.method === 'GET') {
                const userId = url.searchParams.get('userId');
                const date = url.searchParams.get('date');
                if (!userId || !date) {
                    return Response.json({ error: 'userId and date required' }, {
                        status: 400,
                        headers: corsHeaders
                    });
                }
                const tasks = await getTasksByDate(env, userId, date);
                return Response.json(tasks.results, { headers: corsHeaders });
            }

            // Update task
            if (path.match(/^\/api\/tasks\/\w+$/) && request.method === 'PUT') {
                const taskId = path.split('/').pop();
                const body = await request.json();
                const result = await updateTask(env, body.userId, taskId, body.updates);
                return Response.json({ success: true, result }, { headers: corsHeaders });
            }

            // Delete task
            if (path.match(/^\/api\/tasks\/\w+$/) && request.method === 'DELETE') {
                const taskId = path.split('/').pop();
                const body = await request.json();
                const result = await deleteTask(env, body.userId, taskId);
                return Response.json({ success: true, result }, { headers: corsHeaders });
            }

            // Filter tasks by type
            if (path === '/api/tasks/filter/type' && request.method === 'GET') {
                const userId = url.searchParams.get('userId');
                const type = url.searchParams.get('type');
                if (!userId || !type) {
                    return Response.json({ error: 'userId and type required' }, {
                        status: 400,
                        headers: corsHeaders
                    });
                }
                const tasks = await getTasksByType(env, userId, type);
                return Response.json(tasks.results, { headers: corsHeaders });
            }

            // Filter tasks by date range
            if (path === '/api/tasks/filter/range' && request.method === 'GET') {
                const userId = url.searchParams.get('userId');
                const startDate = url.searchParams.get('startDate');
                const endDate = url.searchParams.get('endDate');
                if (!userId || !startDate || !endDate) {
                    return Response.json({ error: 'userId, startDate, and endDate required' }, {
                        status: 400,
                        headers: corsHeaders
                    });
                }
                const tasks = await getTasksByDateRange(env, userId, startDate, endDate);
                return Response.json(tasks.results, { headers: corsHeaders });
            }

            // 404
            return new Response('Not found', {
                status: 404,
                headers: corsHeaders
            });

        } catch (error) {
            console.error('Error handling request:', error);
            return Response.json({
                error: 'Internal server error',
                message: error.message
            }, {
                status: 500,
                headers: corsHeaders
            });
        }
    }
};
