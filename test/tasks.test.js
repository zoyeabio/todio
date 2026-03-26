import test from 'node:test';
import assert from 'node:assert/strict';

import {
    createTask,
    createTaskState,
    deleteTask,
    getTasksByDateRange,
    updateTask,
} from '../worker/src/api/tasks.js';
import { MockD1Database } from '../support/mock-d1.js';

function createMockEnv() {
    return {
        env: {
            DB: new MockD1Database(),
        },
    };
}

test('createTask creates a stable definition plus the first daily state', async () => {
    const { env } = createMockEnv();

    const result = await createTask(env, 7, {
        date: '2026-03-25',
        text: 'Ship Phase 1',
        percent: 40,
        isSubtask: true,
        parentTaskId: null,
    });

    assert.deepEqual(result, { taskId: 1, date: '2026-03-25' });
    assert.equal(env.DB.taskDefinitions.length, 1);
    assert.deepEqual(env.DB.taskDefinitions[0], {
        id: 1,
        user_id: 7,
        legacy_task_id: null,
        text: 'Ship Phase 1',
        type: 'other',
        is_subtask: 1,
        parent_task_id: null,
        created_at: env.DB.taskDefinitions[0].created_at,
        updated_at: env.DB.taskDefinitions[0].updated_at,
    });
    assert.equal(env.DB.taskDailyStates.length, 1);
    assert.deepEqual(
        {
            task_id: env.DB.taskDailyStates[0].task_id,
            date: env.DB.taskDailyStates[0].date,
            percent: env.DB.taskDailyStates[0].percent,
        },
        {
            task_id: 1,
            date: '2026-03-25',
            percent: 40,
        }
    );
});

test('createTask rejects invalid task payloads', async () => {
    const { env } = createMockEnv();

    await assert.rejects(
        createTask(env, 7, {
            date: '2026-03-25',
            text: '   ',
            percent: 40,
            isSubtask: false,
        }),
        /任务名称不能为空/
    );
});

test('createTaskState reuses the same task id for a new day', async () => {
    const { env } = createMockEnv();

    const created = await createTask(env, 7, {
        date: '2026-03-25',
        text: 'Long-running task',
        percent: 20,
        type: 'study',
        isSubtask: false,
        parentTaskId: null,
    });

    const state = await createTaskState(env, 7, created.taskId, {
        date: '2026-03-26',
        percent: 35,
    });

    assert.deepEqual(state, { taskId: created.taskId, date: '2026-03-26' });
    assert.equal(env.DB.taskDefinitions.length, 1);
    assert.equal(env.DB.taskDailyStates.length, 2);
    assert.deepEqual(
        env.DB.taskDailyStates.map((item) => [item.task_id, item.date, item.percent]),
        [
            [1, '2026-03-25', 20],
            [1, '2026-03-26', 35],
        ]
    );
});

test('updateTask rejects empty update payloads', async () => {
    const { env } = createMockEnv();
    const created = await createTask(env, 7, {
        date: '2026-03-25',
        text: 'Task to edit',
        percent: 10,
        isSubtask: false,
        parentTaskId: null,
    });

    await assert.rejects(
        updateTask(env, 7, created.taskId, {}),
        /No fields to update/
    );
});

test('updateTask requires date when updating percent', async () => {
    const { env } = createMockEnv();
    const created = await createTask(env, 7, {
        date: '2026-03-25',
        text: 'Task to edit',
        percent: 10,
        isSubtask: false,
        parentTaskId: null,
    });

    await assert.rejects(
        updateTask(env, 7, created.taskId, { percent: 50 }),
        /Date is required when updating percent/
    );
});

test('updateTask updates definition fields and a specific daily percent', async () => {
    const { env } = createMockEnv();
    const created = await createTask(env, 5, {
        date: '2026-03-25',
        text: 'Original task',
        percent: 20,
        type: 'experiment',
        isSubtask: false,
        parentTaskId: null,
    });

    await updateTask(env, 5, created.taskId, {
        text: 'Updated task',
        type: 'trade',
        percent: 100,
        date: '2026-03-25',
    });

    assert.equal(env.DB.taskDefinitions[0].text, 'Updated task');
    assert.equal(env.DB.taskDefinitions[0].type, 'trade');
    assert.equal(env.DB.taskDailyStates[0].percent, 100);
});

test('deleteTask requires a date and only removes the requested daily state', async () => {
    const { env } = createMockEnv();
    const created = await createTask(env, 5, {
        date: '2026-03-25',
        text: 'Carry-over task',
        percent: 20,
        isSubtask: false,
        parentTaskId: null,
    });
    await createTaskState(env, 5, created.taskId, {
        date: '2026-03-26',
        percent: 25,
    });

    await assert.rejects(
        deleteTask(env, 5, created.taskId),
        /任务日期格式无效/
    );

    const deleted = await deleteTask(env, 5, created.taskId, { date: '2026-03-25' });
    assert.deepEqual(deleted, { taskId: created.taskId, date: '2026-03-25' });
    assert.equal(env.DB.taskDefinitions.length, 1);
    assert.deepEqual(
        env.DB.taskDailyStates.map((item) => item.date),
        ['2026-03-26']
    );
    assert.deepEqual(env.DB.taskDailySkips, [
        {
            task_id: created.taskId,
            date: '2026-03-25',
            created_at: env.DB.taskDailySkips[0].created_at,
        },
    ]);
});

test('createTaskState does not resurrect a day explicitly deleted by the user during carry-over', async () => {
    const { env } = createMockEnv();
    const created = await createTask(env, 5, {
        date: '2026-03-25',
        text: 'Carry-over task',
        percent: 20,
        isSubtask: false,
        parentTaskId: null,
    });

    await createTaskState(env, 5, created.taskId, {
        date: '2026-03-26',
        percent: 20,
        source: 'carryover',
    });
    await deleteTask(env, 5, created.taskId, { date: '2026-03-26' });

    const skipped = await createTaskState(env, 5, created.taskId, {
        date: '2026-03-26',
        percent: 20,
        source: 'carryover',
    });

    assert.deepEqual(skipped, {
        taskId: created.taskId,
        date: '2026-03-26',
        skipped: true,
    });
    assert.deepEqual(
        env.DB.taskDailyStates.map((item) => item.date),
        ['2026-03-25']
    );
});

test('deleteTask can remove the entire logical task history', async () => {
    const { env } = createMockEnv();
    const created = await createTask(env, 5, {
        date: '2026-03-25',
        text: 'Persistent task',
        percent: 20,
        isSubtask: false,
        parentTaskId: null,
    });
    await createTaskState(env, 5, created.taskId, {
        date: '2026-03-26',
        percent: 20,
    });

    const deleted = await deleteTask(env, 5, created.taskId, {
        deleteAllStates: true,
    });

    assert.deepEqual(deleted, {
        taskId: created.taskId,
        deletedAllStates: true,
    });
    assert.equal(env.DB.taskDefinitions.length, 0);
    assert.equal(env.DB.taskDailyStates.length, 0);
    assert.equal(env.DB.taskDailySkips.length, 0);
});

test('deleteTask cascades same-day subtask states and prunes unused definitions', async () => {
    const { env } = createMockEnv();
    const parent = await createTask(env, 5, {
        date: '2026-03-25',
        text: 'Parent task',
        percent: 20,
        isSubtask: false,
        parentTaskId: null,
    });
    const child = await createTask(env, 5, {
        date: '2026-03-25',
        text: 'Child task',
        percent: 20,
        isSubtask: true,
        parentTaskId: parent.taskId,
    });

    await deleteTask(env, 5, parent.taskId, {
        date: '2026-03-25',
        cascadeSubtasks: true,
    });

    assert.equal(env.DB.taskDefinitions.length, 0);
    assert.equal(env.DB.taskDailyStates.length, 0);
    assert.equal(child.taskId, 2);
});

test('deleteTask can remove a parent task and all child history at once', async () => {
    const { env } = createMockEnv();
    const parent = await createTask(env, 5, {
        date: '2026-03-25',
        text: 'Parent task',
        percent: 20,
        isSubtask: false,
        parentTaskId: null,
    });
    const child = await createTask(env, 5, {
        date: '2026-03-25',
        text: 'Child task',
        percent: 20,
        isSubtask: true,
        parentTaskId: parent.taskId,
    });
    await createTaskState(env, 5, parent.taskId, {
        date: '2026-03-26',
        percent: 20,
    });
    await createTaskState(env, 5, child.taskId, {
        date: '2026-03-26',
        percent: 20,
    });

    await deleteTask(env, 5, parent.taskId, {
        deleteAllStates: true,
        cascadeSubtasks: true,
    });

    assert.equal(env.DB.taskDefinitions.length, 0);
    assert.equal(env.DB.taskDailyStates.length, 0);
    assert.equal(env.DB.taskDailySkips.length, 0);
});

test('getTasksByDateRange returns joined task states with stable task ids', async () => {
    const { env } = createMockEnv();
    const created = await createTask(env, 3, {
        date: '2026-03-01',
        text: 'Range task',
        percent: 10,
        type: 'study',
        isSubtask: false,
        parentTaskId: null,
    });
    await createTaskState(env, 3, created.taskId, {
        date: '2026-03-31',
        percent: 90,
    });

    const result = await getTasksByDateRange(env, 3, '2026-03-01', '2026-03-31');

    assert.deepEqual(result.results, [
        {
            task_id: created.taskId,
            date: '2026-03-01',
            text: 'Range task',
            percent: 10,
            type: 'study',
            is_subtask: 0,
            parent_task_id: null,
        },
        {
            task_id: created.taskId,
            date: '2026-03-31',
            text: 'Range task',
            percent: 90,
            type: 'study',
            is_subtask: 0,
            parent_task_id: null,
        },
    ]);
});
