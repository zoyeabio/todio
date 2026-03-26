import assert from 'node:assert/strict';

import worker from '../worker/index.js';
import { MockD1Database } from '../support/mock-d1.js';

async function jsonRequest(env, path, init = {}) {
  const headers = new Headers(init.headers ?? {});
  let body = init.body;

  if (body && typeof body !== 'string') {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(body);
  }

  const response = await worker.fetch(
    new Request(`https://example.com${path}`, {
      method: init.method ?? 'GET',
      headers,
      body,
    }),
    env,
    {}
  );

  const text = await response.text();
  const json = text ? JSON.parse(text) : null;
  return { response, json };
}

async function main() {
  const env = {
    ENVIRONMENT: 'development',
    DB: new MockD1Database(),
  };

  const health = await jsonRequest(env, '/health');
  assert.equal(health.response.status, 200);
  assert.equal(health.json.status, 'ok');

  const unauthorized = await jsonRequest(env, '/api/tasks');
  assert.equal(unauthorized.response.status, 401);
  assert.equal(unauthorized.json.error, 'Unauthorized');

  const email = `smoke_${Date.now()}@example.com`;
  const password = 'test123456';

  const register = await jsonRequest(env, '/api/auth/register', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(register.response.status, 200);
  assert.equal(register.json.success, true);

  const login = await jsonRequest(env, '/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  assert.equal(login.response.status, 200);
  assert.equal(login.json.success, true);
  assert.match(login.json.token, /^[a-f0-9]{64}$/);
  assert.match(login.response.headers.get('set-cookie') ?? '', /todio_session=/);

  const sessionCookie = login.response.headers.get('set-cookie');

  const verify = await jsonRequest(env, '/api/auth/verify', {
    headers: {
      Cookie: sessionCookie,
    },
  });
  assert.equal(verify.response.status, 200);
  assert.equal(verify.json.success, true);
  assert.equal(verify.json.user.email, email);

  const createFirstTask = await jsonRequest(env, '/api/tasks', {
    method: 'POST',
    headers: {
      Cookie: sessionCookie,
    },
    body: {
      task: {
        date: '2026-03-25',
        text: 'Smoke task one',
        percent: 25,
        type: 'experiment',
        isSubtask: 0,
      },
    },
  });
  assert.equal(createFirstTask.response.status, 200);
  assert.equal(createFirstTask.json.success, true);
  const firstTaskId = createFirstTask.json.result.taskId;

  const createSecondTask = await jsonRequest(env, '/api/tasks', {
    method: 'POST',
    headers: {
      Cookie: sessionCookie,
    },
    body: {
      task: {
        date: '2026-03-25',
        text: 'Smoke task two',
        percent: 80,
        type: 'study',
        isSubtask: 0,
      },
    },
  });
  assert.equal(createSecondTask.response.status, 200);
  assert.equal(createSecondTask.json.success, true);
  const secondTaskId = createSecondTask.json.result.taskId;

  const carryOver = await jsonRequest(env, `/api/tasks/${firstTaskId}/states`, {
    method: 'POST',
    headers: {
      Cookie: sessionCookie,
    },
    body: {
      state: {
        date: '2026-03-26',
        percent: 25,
        source: 'carryover',
      },
    },
  });
  assert.equal(carryOver.response.status, 200);
  assert.equal(carryOver.json.success, true);
  assert.equal(carryOver.json.result.taskId, firstTaskId);

  const tasksOnFirstDay = await jsonRequest(env, '/api/tasks/date?date=2026-03-25', {
    headers: {
      Cookie: sessionCookie,
    },
  });
  assert.equal(tasksOnFirstDay.response.status, 200);
  assert.equal(tasksOnFirstDay.json.length, 2);

  const tasksOnSecondDay = await jsonRequest(env, '/api/tasks/date?date=2026-03-26', {
    headers: {
      Cookie: sessionCookie,
    },
  });
  assert.equal(tasksOnSecondDay.response.status, 200);
  assert.equal(tasksOnSecondDay.json.length, 1);
  assert.equal(tasksOnSecondDay.json[0].task_id, firstTaskId);

  const deleteCarriedTask = await jsonRequest(env, `/api/tasks/${firstTaskId}?date=2026-03-26`, {
    method: 'DELETE',
    headers: {
      Cookie: sessionCookie,
    },
  });
  assert.equal(deleteCarriedTask.response.status, 200);
  assert.equal(deleteCarriedTask.json.success, true);

  const carryOverAfterDelete = await jsonRequest(env, `/api/tasks/${firstTaskId}/states`, {
    method: 'POST',
    headers: {
      Cookie: sessionCookie,
    },
    body: {
      state: {
        date: '2026-03-26',
        percent: 25,
        source: 'carryover',
      },
    },
  });
  assert.equal(carryOverAfterDelete.response.status, 200);
  assert.equal(carryOverAfterDelete.json.success, true);
  assert.equal(carryOverAfterDelete.json.result.skipped, true);

  const secondDayAfterDelete = await jsonRequest(env, '/api/tasks/date?date=2026-03-26', {
    headers: {
      Cookie: sessionCookie,
    },
  });
  assert.equal(secondDayAfterDelete.response.status, 200);
  assert.equal(secondDayAfterDelete.json.length, 0);

  const recreateCarriedTask = await jsonRequest(env, `/api/tasks/${firstTaskId}/states`, {
    method: 'POST',
    headers: {
      Cookie: sessionCookie,
    },
    body: {
      state: {
        date: '2026-03-26',
        percent: 25,
        source: 'manual',
      },
    },
  });
  assert.equal(recreateCarriedTask.response.status, 200);
  assert.equal(recreateCarriedTask.json.success, true);

  const updateTask = await jsonRequest(env, `/api/tasks/${firstTaskId}`, {
    method: 'PUT',
    headers: {
      Cookie: sessionCookie,
    },
    body: {
      updates: {
        percent: 100,
        date: '2026-03-25',
      },
    },
  });
  assert.equal(updateTask.response.status, 200);
  assert.equal(updateTask.json.success, true);

  const deleteTask = await jsonRequest(env, `/api/tasks/${secondTaskId}?date=2026-03-25&deleteAllStates=true`, {
    method: 'DELETE',
    headers: {
      Cookie: sessionCookie,
    },
  });
  assert.equal(deleteTask.response.status, 200);
  assert.equal(deleteTask.json.success, true);

  const tasksAfterDelete = await jsonRequest(env, '/api/tasks/filter/range?startDate=2026-03-25&endDate=2026-03-26', {
    headers: {
      Cookie: sessionCookie,
    },
  });
  assert.equal(tasksAfterDelete.response.status, 200);
  assert.equal(tasksAfterDelete.json.length, 2);
  assert.deepEqual(
    tasksAfterDelete.json.map((item) => [item.task_id, item.date, item.percent]),
    [
      [firstTaskId, '2026-03-25', 100],
      [firstTaskId, '2026-03-26', 25],
    ]
  );

  const logout = await jsonRequest(env, '/api/auth/logout', {
    method: 'POST',
    headers: {
      Cookie: sessionCookie,
    },
  });
  assert.equal(logout.response.status, 200);
  assert.equal(logout.json.success, true);
  assert.match(logout.response.headers.get('set-cookie') ?? '', /Max-Age=0/);

  const verifyAfterLogout = await jsonRequest(env, '/api/auth/verify', {
    headers: {
      Cookie: sessionCookie,
    },
  });
  assert.equal(verifyAfterLogout.response.status, 401);
  assert.equal(verifyAfterLogout.json.success, false);

  console.log('smoke ok: auth and stable task-state flow passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
