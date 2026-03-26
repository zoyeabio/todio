import test from 'node:test';
import assert from 'node:assert/strict';

import worker from '../worker/index.js';

test('serves the root document from the assets binding', async () => {
    const calls = [];
    const env = {
        ENVIRONMENT: 'development',
        ASSETS: {
            async fetch(request) {
                calls.push(new URL(request.url).pathname);
                return new Response('<html>app</html>', {
                    headers: { 'Content-Type': 'text/html; charset=utf-8' },
                });
            },
        },
    };

    const response = await worker.fetch(new Request('https://example.com/'), env);

    assert.equal(response.status, 200);
    assert.deepEqual(calls, ['/']);
    assert.match(response.headers.get('X-Request-Id') ?? '', /[0-9a-f-]{16,}/);
    assert.match(await response.text(), /app/);
});

test('serves the login page from the assets binding', async () => {
    const calls = [];
    const env = {
        ENVIRONMENT: 'development',
        ASSETS: {
            async fetch(request) {
                calls.push(new URL(request.url).pathname);
                return new Response('<html>login</html>', {
                    headers: { 'Content-Type': 'text/html; charset=utf-8' },
                });
            },
        },
    };

    const response = await worker.fetch(new Request('https://example.com/login'), env);

    assert.equal(response.status, 200);
    assert.deepEqual(calls, ['/login']);
    assert.match(response.headers.get('X-Request-Id') ?? '', /[0-9a-f-]{16,}/);
    assert.match(await response.text(), /login/);
});
