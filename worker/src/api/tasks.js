/**
 * Task API Endpoints for Todio
 * Uses stable task definitions plus per-day task state rows.
 */

import {
    validatePercent,
    validateTaskDate,
    validateTaskText,
    validateTaskType,
} from '../utils/validation.js';

function normalizeTaskId(taskId) {
    const numericTaskId = Number.parseInt(taskId, 10);
    if (!Number.isInteger(numericTaskId) || numericTaskId <= 0) {
        throw new Error('Invalid task id');
    }

    return numericTaskId;
}

function validateCreatePayload(taskData) {
    const dateValidation = validateTaskDate(taskData.date);
    if (!dateValidation.valid) {
        throw new Error(dateValidation.error);
    }

    const textValidation = validateTaskText(taskData.text);
    if (!textValidation.valid) {
        throw new Error(textValidation.error);
    }

    const percentValidation = validatePercent(taskData.percent);
    if (!percentValidation.valid) {
        throw new Error(percentValidation.error);
    }

    const typeValidation = validateTaskType(taskData.type);
    if (!typeValidation.valid) {
        throw new Error(typeValidation.error);
    }

    const parentTaskId = taskData.parentTaskId == null
        ? null
        : normalizeTaskId(taskData.parentTaskId);

    return {
        date: dateValidation.value,
        text: textValidation.value,
        percent: percentValidation.value,
        type: typeValidation.value,
        isSubtask: taskData.isSubtask ? 1 : 0,
        parentTaskId,
    };
}

function validateStatePayload(stateData) {
    const dateValidation = validateTaskDate(stateData.date);
    if (!dateValidation.valid) {
        throw new Error(dateValidation.error);
    }

    const percentValidation = validatePercent(stateData.percent);
    if (!percentValidation.valid) {
        throw new Error(percentValidation.error);
    }

    return {
        date: dateValidation.value,
        percent: percentValidation.value,
        source: stateData.source === 'carryover' ? 'carryover' : 'manual',
    };
}

function validateUpdatePayload(updates) {
    const normalizedUpdates = {};

    if (updates.text !== undefined) {
        const textValidation = validateTaskText(updates.text);
        if (!textValidation.valid) {
            throw new Error(textValidation.error);
        }
        normalizedUpdates.text = textValidation.value;
    }

    if (updates.type !== undefined) {
        const typeValidation = validateTaskType(updates.type);
        if (!typeValidation.valid) {
            throw new Error(typeValidation.error);
        }
        normalizedUpdates.type = typeValidation.value;
    }

    if (updates.parentTaskId !== undefined) {
        normalizedUpdates.parentTaskId = updates.parentTaskId == null
            ? null
            : normalizeTaskId(updates.parentTaskId);
    }

    if (updates.percent !== undefined) {
        const percentValidation = validatePercent(updates.percent);
        if (!percentValidation.valid) {
            throw new Error(percentValidation.error);
        }
        normalizedUpdates.percent = percentValidation.value;
    }

    if (updates.date !== undefined) {
        const dateValidation = validateTaskDate(updates.date);
        if (!dateValidation.valid) {
            throw new Error(dateValidation.error);
        }
        normalizedUpdates.date = dateValidation.value;
    }

    return normalizedUpdates;
}

async function getTaskDefinition(env, userId, taskId) {
    return env.DB.prepare(`
        SELECT id, user_id, is_subtask, parent_task_id
        FROM tasks
        WHERE id = ? AND user_id = ?
    `).bind(taskId, userId).first();
}

async function ensureParentTask(env, userId, parentTaskId) {
    if (parentTaskId == null) {
        return null;
    }

    const parentTask = await env.DB.prepare(`
        SELECT id, is_subtask
        FROM tasks
        WHERE id = ? AND user_id = ?
    `).bind(parentTaskId, userId).first();

    if (!parentTask) {
        throw new Error('Parent task not found');
    }

    if (parentTask.is_subtask) {
        throw new Error('Parent task cannot be a subtask');
    }

    return parentTask;
}

async function insertTaskDefinition(env, userId, taskData) {
    await ensureParentTask(env, userId, taskData.parentTaskId);

    const result = await env.DB.prepare(`
        INSERT INTO tasks (user_id, text, type, is_subtask, parent_task_id)
        VALUES (?, ?, ?, ?, ?)
    `).bind(
        userId,
        taskData.text,
        taskData.type,
        taskData.isSubtask,
        taskData.parentTaskId
    ).run();

    return result.meta.last_row_id;
}

async function upsertTaskDailyState(env, taskId, stateData) {
    return env.DB.prepare(`
        INSERT INTO task_daily_states (task_id, date, percent)
        VALUES (?, ?, ?)
        ON CONFLICT(task_id, date) DO UPDATE SET
            percent = excluded.percent,
            updated_at = CURRENT_TIMESTAMP
    `).bind(
        taskId,
        stateData.date,
        stateData.percent
    ).run();
}

async function getTaskDailySkip(env, taskId, date) {
    return env.DB.prepare(`
        SELECT task_id, date
        FROM task_daily_skips
        WHERE task_id = ? AND date = ?
    `).bind(taskId, date).first();
}

async function upsertTaskDailySkip(env, taskId, date) {
    await env.DB.prepare(`
        INSERT INTO task_daily_skips (task_id, date)
        VALUES (?, ?)
        ON CONFLICT(task_id, date) DO NOTHING
    `).bind(taskId, date).run();
}

async function clearTaskDailySkip(env, taskId, date) {
    await env.DB.prepare(`
        DELETE FROM task_daily_skips
        WHERE task_id = ? AND date = ?
    `).bind(taskId, date).run();
}

async function deleteTaskDefinitionIfUnused(env, taskId) {
    const remainingState = await env.DB.prepare(`
        SELECT task_id
        FROM task_daily_states
        WHERE task_id = ?
        LIMIT 1
    `).bind(taskId).first();

    if (!remainingState) {
        await env.DB.prepare(`
            DELETE FROM tasks
            WHERE id = ?
        `).bind(taskId).run();
    }
}

/**
 * Create a new stable task plus its first daily state.
 */
export async function createTask(env, userId, taskData) {
    const normalizedTask = validateCreatePayload(taskData);
    const taskId = await insertTaskDefinition(env, userId, normalizedTask);
    await upsertTaskDailyState(env, taskId, normalizedTask);

    return {
        taskId,
        date: normalizedTask.date,
    };
}

/**
 * Create or update a daily state row for an existing task.
 */
export async function createTaskState(env, userId, taskId, stateData) {
    const normalizedTaskId = normalizeTaskId(taskId);
    const normalizedState = validateStatePayload(stateData);

    const existingTask = await getTaskDefinition(env, userId, normalizedTaskId);
    if (!existingTask) {
        throw new Error('Task not found');
    }

    const existingSkip = await getTaskDailySkip(env, normalizedTaskId, normalizedState.date);
    if (existingSkip && normalizedState.source === 'carryover') {
        return {
            taskId: normalizedTaskId,
            date: normalizedState.date,
            skipped: true,
        };
    }

    await clearTaskDailySkip(env, normalizedTaskId, normalizedState.date);
    await upsertTaskDailyState(env, normalizedTaskId, normalizedState);
    return {
        taskId: normalizedTaskId,
        date: normalizedState.date,
    };
}

/**
 * Batch create/update tasks
 * Retained for import and migration use cases.
 */
export async function batchCreateTasks(env, userId, tasks) {
    const results = { created: 0, updated: 0, errors: [] };

    for (const task of tasks) {
        try {
            if (task.taskId) {
                await createTaskState(env, userId, task.taskId, task);
                results.updated++;
            } else {
                await createTask(env, userId, task);
                results.created++;
            }
        } catch (error) {
            console.error('Failed to create task:', error);
            results.errors.push({
                task,
                error: error.message,
            });
        }
    }

    return results;
}

function taskSelectBase() {
    return `
        SELECT
            t.id AS task_id,
            s.date,
            t.text,
            s.percent,
            t.type,
            t.is_subtask,
            t.parent_task_id
        FROM tasks t
        JOIN task_daily_states s ON s.task_id = t.id
    `;
}

/**
 * Get all task states for a user.
 */
export async function getTasksByUser(env, userId) {
    const stmt = env.DB.prepare(`
        ${taskSelectBase()}
        WHERE t.user_id = ?
        ORDER BY s.date, t.is_subtask, t.id
    `);
    return stmt.bind(userId).all();
}

/**
 * Get tasks for a specific date.
 */
export async function getTasksByDate(env, userId, date) {
    const dateValidation = validateTaskDate(date);
    if (!dateValidation.valid) {
        throw new Error(dateValidation.error);
    }

    const stmt = env.DB.prepare(`
        ${taskSelectBase()}
        WHERE t.user_id = ? AND s.date = ?
        ORDER BY t.is_subtask, t.id
    `);
    return stmt.bind(userId, dateValidation.value).all();
}

/**
 * Update task definition fields and/or one daily percent value.
 */
export async function updateTask(env, userId, taskId, updates) {
    const normalizedTaskId = normalizeTaskId(taskId);
    const normalizedUpdates = validateUpdatePayload(updates);
    const task = await getTaskDefinition(env, userId, normalizedTaskId);

    if (!task) {
        throw new Error('Task not found');
    }

    const definitionFields = [];
    const definitionValues = [];

    if (normalizedUpdates.text !== undefined) {
        definitionFields.push('text = ?');
        definitionValues.push(normalizedUpdates.text);
    }
    if (normalizedUpdates.type !== undefined) {
        definitionFields.push('type = ?');
        definitionValues.push(normalizedUpdates.type);
    }
    if (normalizedUpdates.parentTaskId !== undefined) {
        await ensureParentTask(env, userId, normalizedUpdates.parentTaskId);
        definitionFields.push('parent_task_id = ?');
        definitionValues.push(normalizedUpdates.parentTaskId);
    }

    let updatedAnything = false;

    if (definitionFields.length > 0) {
        definitionFields.push('updated_at = CURRENT_TIMESTAMP');
        definitionValues.push(normalizedTaskId, userId);

        await env.DB.prepare(`
            UPDATE tasks
            SET ${definitionFields.join(', ')}
            WHERE id = ? AND user_id = ?
        `).bind(...definitionValues).run();

        updatedAnything = true;
    }

    if (normalizedUpdates.percent !== undefined) {
        if (!normalizedUpdates.date) {
            throw new Error('Date is required when updating percent');
        }

        await upsertTaskDailyState(env, normalizedTaskId, {
            date: normalizedUpdates.date,
            percent: normalizedUpdates.percent,
        });
        updatedAnything = true;
    }

    if (!updatedAnything) {
        throw new Error('No fields to update');
    }

    return { taskId: normalizedTaskId };
}

/**
 * Delete one day's task state or the entire logical task history.
 */
export async function deleteTask(env, userId, taskId, options = {}) {
    const normalizedTaskId = normalizeTaskId(taskId);
    const task = await getTaskDefinition(env, userId, normalizedTaskId);
    if (!task) {
        throw new Error('Task not found');
    }

    const childTasks = options.cascadeSubtasks
        ? await env.DB.prepare(`
            SELECT id
            FROM tasks
            WHERE user_id = ? AND parent_task_id = ?
        `).bind(userId, normalizedTaskId).all()
        : { results: [] };

    const deletedTaskIds = [normalizedTaskId, ...(childTasks.results ?? []).map((childTask) => childTask.id)];

    if (options.deleteAllStates) {
        for (const deletedTaskId of deletedTaskIds.slice().reverse()) {
            await env.DB.prepare(`
                DELETE FROM tasks
                WHERE id = ?
            `).bind(deletedTaskId).run();
        }

        return {
            taskId: normalizedTaskId,
            deletedAllStates: true,
        };
    }

    const dateValidation = validateTaskDate(options.date);
    if (!dateValidation.valid) {
        throw new Error(dateValidation.error);
    }

    await env.DB.prepare(`
        DELETE FROM task_daily_states
        WHERE task_id = ? AND date = ?
    `).bind(normalizedTaskId, dateValidation.value).run();
    await upsertTaskDailySkip(env, normalizedTaskId, dateValidation.value);

    for (const childTask of childTasks.results ?? []) {
        await env.DB.prepare(`
            DELETE FROM task_daily_states
            WHERE task_id = ? AND date = ?
        `).bind(childTask.id, dateValidation.value).run();
        await upsertTaskDailySkip(env, childTask.id, dateValidation.value);
    }

    for (const deletedTaskId of deletedTaskIds) {
        await deleteTaskDefinitionIfUnused(env, deletedTaskId);
    }

    return {
        taskId: normalizedTaskId,
        date: dateValidation.value,
    };
}

/**
 * Get tasks by type filter.
 */
export async function getTasksByType(env, userId, type) {
    const typeValidation = validateTaskType(type);
    if (!typeValidation.valid) {
        throw new Error(typeValidation.error);
    }

    const stmt = env.DB.prepare(`
        ${taskSelectBase()}
        WHERE t.user_id = ? AND t.type = ?
        ORDER BY s.date, t.id
    `);
    return stmt.bind(userId, typeValidation.value).all();
}

/**
 * Get tasks with date range filter.
 */
export async function getTasksByDateRange(env, userId, startDate, endDate) {
    const startDateValidation = validateTaskDate(startDate);
    if (!startDateValidation.valid) {
        throw new Error(startDateValidation.error);
    }

    const endDateValidation = validateTaskDate(endDate);
    if (!endDateValidation.valid) {
        throw new Error(endDateValidation.error);
    }

    const stmt = env.DB.prepare(`
        ${taskSelectBase()}
        WHERE t.user_id = ? AND s.date >= ? AND s.date <= ?
        ORDER BY s.date, t.is_subtask, t.id
    `);
    return stmt.bind(userId, startDateValidation.value, endDateValidation.value).all();
}
