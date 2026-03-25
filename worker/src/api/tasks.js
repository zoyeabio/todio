/**
 * Task API Endpoints for Todio
 * Handles CRUD operations for tasks in D1 database
 */

/**
 * Create or update a single task
 * Uses UPSERT logic via ON CONFLICT
 */
export async function createTask(env, userId, taskData) {
    const stmt = env.DB.prepare(`
        INSERT INTO tasks (user_id, task_id, date, text, percent, type, is_subtask, parent_task_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, task_id) DO UPDATE SET
            text = excluded.text,
            percent = excluded.percent,
            type = excluded.type,
            parent_task_id = excluded.parent_task_id,
            updated_at = CURRENT_TIMESTAMP
    `);
    return await stmt.bind(
        userId,
        taskData.taskId,
        taskData.date,
        taskData.text,
        taskData.percent,
        taskData.type || 'other',
        taskData.isSubtask ? 1 : 0,
        taskData.parentTaskId || null
    ).run();
}

/**
 * Batch create/update tasks
 * Processes multiple tasks in a single request
 */
export async function batchCreateTasks(env, userId, tasks) {
    const results = { created: 0, updated: 0, errors: [] };

    for (const task of tasks) {
        try {
            await createTask(env, userId, task);
            results.created++;
        } catch (error) {
            console.error('Failed to create task:', error);
            results.errors.push({
                task: task,
                error: error.message
            });
        }
    }

    return results;
}

/**
 * Get all tasks for a user
 * Returns tasks ordered by date and type
 */
export async function getTasksByUser(env, userId) {
    const stmt = env.DB.prepare(`
        SELECT task_id, date, text, percent, type, is_subtask, parent_task_id
        FROM tasks
        WHERE user_id = ?
        ORDER BY date, is_subtask, task_id
    `);
    return await stmt.bind(userId).all();
}

/**
 * Get tasks for a specific date
 */
export async function getTasksByDate(env, userId, date) {
    const stmt = env.DB.prepare(`
        SELECT task_id, date, text, percent, type, is_subtask, parent_task_id
        FROM tasks
        WHERE user_id = ? AND date = ?
        ORDER BY is_subtask, task_id
    `);
    return await stmt.bind(userId, date).all();
}

/**
 * Update a single task field
 */
export async function updateTask(env, userId, taskId, updates) {
    const fields = [];
    const values = [];

    if (updates.text !== undefined) {
        fields.push('text = ?');
        values.push(updates.text);
    }
    if (updates.percent !== undefined) {
        fields.push('percent = ?');
        values.push(updates.percent);
    }
    if (updates.type !== undefined) {
        fields.push('type = ?');
        values.push(updates.type);
    }
    if (updates.parentTaskId !== undefined) {
        fields.push('parent_task_id = ?');
        values.push(updates.parentTaskId);
    }

    if (fields.length === 0) {
        throw new Error('No fields to update');
    }

    fields.push('updated_at = CURRENT_TIMESTAMP');
    values.push(userId, taskId);

    const stmt = env.DB.prepare(`
        UPDATE tasks
        SET ${fields.join(', ')}
        WHERE user_id = ? AND task_id = ?
    `);

    return await stmt.bind(...values).run();
}

/**
 * Delete a task
 */
export async function deleteTask(env, userId, taskId) {
    const stmt = env.DB.prepare(`
        DELETE FROM tasks
        WHERE user_id = ? AND task_id = ?
    `);
    return await stmt.bind(userId, taskId).run();
}

/**
 * Get tasks by type filter
 */
export async function getTasksByType(env, userId, type) {
    const stmt = env.DB.prepare(`
        SELECT task_id, date, text, percent, type, is_subtask, parent_task_id
        FROM tasks
        WHERE user_id = ? AND type = ?
        ORDER BY date, task_id
    `);
    return await stmt.bind(userId, type).all();
}

/**
 * Get tasks with date range filter
 */
export async function getTasksByDateRange(env, userId, startDate, endDate) {
    const stmt = env.DB.prepare(`
        SELECT task_id, date, text, percent, type, is_subtask, parent_task_id
        FROM tasks
        WHERE user_id = ? AND date >= ? AND date <= ?
        ORDER BY date, is_subtask, task_id
    `);
    return await stmt.bind(userId, startDate, endDate).all();
}
