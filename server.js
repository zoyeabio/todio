/**
 * Todio 本地开发服务器
 * 使用 Node.js 原生 http 模块
 * 同时提供静态文件和简单的 API
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3000;
const HTML_FILE = path.join(__dirname, 'index.html');

// 读取 index.html
let htmlContent;
try {
    htmlContent = fs.readFileSync(HTML_FILE, 'utf8');
    console.log('✅ 已加载 index.html');
} catch (error) {
    console.error('❌ 无法读取 index.html:', error.message);
    process.exit(1);
}

// CORS headers
const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

// 创建服务器
const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const path = url.pathname;

    // 设置 CORS
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    // CORS 预检
    if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
    }

    try {
        // 根路径 - 返回 Todio 界面
        if (path === '/' && req.method === 'GET') {
            res.writeHead(200, {
                'Content-Type': 'text/html; charset=utf-8',
                'Cache-Control': 'no-cache'
            });
            res.end(htmlContent);
            return;
        }

        // Health check
        if (path === '/health' && req.method === 'GET') {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                status: 'ok',
                timestamp: new Date().toISOString(),
                environment: 'development'
            }));
            return;
        }

        // 404
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not found');

    } catch (error) {
        console.error('Error:', error);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
            error: 'Internal server error',
            message: error.message
        }));
    }
});

// 启动服务器
server.listen(PORT, () => {
    console.log('');
    console.log('═'.repeat(50));
    console.log('🚀 Todio 本地服务器已启动');
    console.log('═'.repeat(50));
    console.log(`📝 访问地址: http://localhost:${PORT}`);
    console.log('⚡ 按 Ctrl+C 停止服务器');
    console.log('═'.repeat(50));
    console.log('');
});

// 优雅退出
process.on('SIGINT', () => {
    console.log('\n\n👋 服务器已停止');
    process.exit(0);
});
