function taskRow(definition, state) {
    return {
        task_id: definition.id,
        date: state.date,
        text: definition.text,
        percent: state.percent,
        type: definition.type,
        is_subtask: definition.is_subtask,
        parent_task_id: definition.parent_task_id,
    };
}

function compareTaskRows(left, right) {
    return (
        left.date.localeCompare(right.date) ||
        left.is_subtask - right.is_subtask ||
        left.task_id - right.task_id
    );
}

export class MockD1Database {
    constructor() {
        this.users = [];
        this.sessions = [];
        this.authRateLimits = [];
        this.taskDefinitions = [];
        this.taskDailyStates = [];
        this.taskDailySkips = [];
        this.nextUserId = 1;
        this.nextTaskId = 1;
    }

    prepare(query) {
        return {
            bind: (...params) => ({
                first: async () => this.first(query, params),
                all: async () => this.all(query, params),
                run: async () => this.run(query, params),
            }),
        };
    }

    async first(query, params) {
        if (query.includes('SELECT id FROM users WHERE email = ?')) {
            const [email] = params;
            const user = this.users.find((item) => item.email === email);
            return user ? { id: user.id } : null;
        }

        if (query.includes('SELECT id, password_hash FROM users WHERE email = ? AND is_active = 1')) {
            const [email] = params;
            const user = this.users.find((item) => item.email === email && item.is_active === 1);
            return user ? { id: user.id, password_hash: user.password_hash } : null;
        }

        if (query.includes('FROM auth_rate_limits')) {
            const [key] = params;
            const rateLimit = this.authRateLimits.find((item) => item.key === key);
            return rateLimit ?? null;
        }

        if (query.includes('FROM sessions s') && query.includes('JOIN users u')) {
            const [token] = params;
            const session = this.sessions.find((item) => item.id === token);
            if (!session) {
                return null;
            }

            const user = this.users.find((item) => item.id === session.user_id);
            if (!user) {
                return null;
            }

            return {
                user_id: session.user_id,
                expires_at: session.expires_at,
                email: user.email,
                is_active: user.is_active,
            };
        }

        if (query.includes('SELECT id, user_id, is_subtask, parent_task_id') && query.includes('FROM tasks')) {
            const [taskId, userId] = params;
            const task = this.taskDefinitions.find(
                (item) => item.id === Number(taskId) && item.user_id === userId
            );
            if (!task) {
                return null;
            }

            return {
                id: task.id,
                user_id: task.user_id,
                is_subtask: task.is_subtask,
                parent_task_id: task.parent_task_id,
            };
        }

        if (query.includes('SELECT id, is_subtask') && query.includes('FROM tasks')) {
            const [taskId, userId] = params;
            const task = this.taskDefinitions.find(
                (item) => item.id === Number(taskId) && item.user_id === userId
            );
            if (!task) {
                return null;
            }

            return {
                id: task.id,
                is_subtask: task.is_subtask,
            };
        }

        if (query.includes('SELECT task_id') && query.includes('FROM task_daily_states')) {
            const [taskId] = params;
            const state = this.taskDailyStates.find((item) => item.task_id === Number(taskId));
            return state ? { task_id: state.task_id } : null;
        }

        if (query.includes('FROM task_daily_skips')) {
            const [taskId, date] = params;
            const skip = this.taskDailySkips.find(
                (item) => item.task_id === Number(taskId) && item.date === date
            );
            return skip ? { task_id: skip.task_id, date: skip.date } : null;
        }

        throw new Error(`Unsupported first() query: ${query}`);
    }

    async all(query, params) {
        if (query.includes('SELECT id') && query.includes('FROM tasks') && query.includes('parent_task_id = ?')) {
            const [userId, parentTaskId] = params;
            return {
                results: this.taskDefinitions
                    .filter(
                        (item) =>
                            item.user_id === userId &&
                            item.parent_task_id === Number(parentTaskId)
                    )
                    .map((item) => ({ id: item.id })),
            };
        }

        if (query.includes('FROM tasks t') && query.includes('JOIN task_daily_states s')) {
            const rows = this.taskDefinitions.flatMap((definition) =>
                this.taskDailyStates
                    .filter((state) => state.task_id === definition.id)
                    .map((state) => taskRow(definition, state))
            );

            let filteredRows = rows;
            if (query.includes('WHERE t.user_id = ? AND s.date >= ? AND s.date <= ?')) {
                const [userId, startDate, endDate] = params;
                filteredRows = rows.filter(
                    (item) =>
                        this.taskDefinitions.find((task) => task.id === item.task_id)?.user_id === userId &&
                        item.date >= startDate &&
                        item.date <= endDate
                );
            } else if (query.includes('WHERE t.user_id = ? AND s.date = ?')) {
                const [userId, date] = params;
                filteredRows = rows.filter(
                    (item) =>
                        this.taskDefinitions.find((task) => task.id === item.task_id)?.user_id === userId &&
                        item.date === date
                );
            } else if (query.includes('WHERE t.user_id = ? AND t.type = ?')) {
                const [userId, type] = params;
                filteredRows = rows.filter(
                    (item) =>
                        this.taskDefinitions.find((task) => task.id === item.task_id)?.user_id === userId &&
                        item.type === type
                );
            } else if (query.includes('WHERE t.user_id = ?')) {
                const [userId] = params;
                filteredRows = rows.filter(
                    (item) => this.taskDefinitions.find((task) => task.id === item.task_id)?.user_id === userId
                );
            } else {
                throw new Error(`Unsupported all() query: ${query}`);
            }

            return {
                results: filteredRows.sort(compareTaskRows),
            };
        }

        throw new Error(`Unsupported all() query: ${query}`);
    }

    async run(query, params) {
        if (query.includes('INSERT INTO users (email, password_hash) VALUES (?, ?)')) {
            const [email, passwordHash] = params;
            const user = {
                id: this.nextUserId++,
                email,
                password_hash: passwordHash,
                created_at: new Date().toISOString(),
                last_login: null,
                is_active: 1,
            };
            this.users.push(user);
            return {
                meta: {
                    last_row_id: user.id,
                    changes: 1,
                },
            };
        }

        if (query.includes('UPDATE users SET password_hash = ? WHERE id = ?')) {
            const [passwordHash, userId] = params;
            const user = this.users.find((item) => item.id === userId);
            if (user) {
                user.password_hash = passwordHash;
            }
            return {
                meta: {
                    changes: user ? 1 : 0,
                },
            };
        }

        if (query.includes('UPDATE users SET last_login = ? WHERE id = ?')) {
            const [lastLogin, userId] = params;
            const user = this.users.find((item) => item.id === userId);
            if (user) {
                user.last_login = lastLogin;
            }
            return {
                meta: {
                    changes: user ? 1 : 0,
                },
            };
        }

        if (query.includes('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)')) {
            const [id, userId, expiresAt] = params;
            this.sessions.push({
                id,
                user_id: userId,
                created_at: new Date().toISOString(),
                expires_at: expiresAt,
            });
            return {
                meta: {
                    changes: 1,
                },
            };
        }

        if (query.includes('DELETE FROM sessions WHERE id = ?')) {
            const [token] = params;
            const before = this.sessions.length;
            this.sessions = this.sessions.filter((item) => item.id !== token);
            return {
                meta: {
                    changes: before - this.sessions.length,
                },
            };
        }

        if (query.includes('DELETE FROM sessions WHERE expires_at < ?')) {
            const [cutoff] = params;
            const before = this.sessions.length;
            this.sessions = this.sessions.filter((item) => item.expires_at >= cutoff);
            return {
                meta: {
                    changes: before - this.sessions.length,
                },
            };
        }

        if (query.includes('INSERT INTO auth_rate_limits')) {
            const [key, failures, firstFailureAt, lastFailureAt, blockedUntil] = params;
            const existing = this.authRateLimits.find((item) => item.key === key);

            if (existing) {
                existing.failures = failures;
                existing.first_failure_at = firstFailureAt;
                existing.last_failure_at = lastFailureAt;
                existing.blocked_until = blockedUntil;
            } else {
                this.authRateLimits.push({
                    key,
                    failures,
                    first_failure_at: firstFailureAt,
                    last_failure_at: lastFailureAt,
                    blocked_until: blockedUntil,
                });
            }

            return {
                meta: {
                    changes: 1,
                },
            };
        }

        if (query.includes('DELETE FROM auth_rate_limits') && query.includes('WHERE key = ?')) {
            const [key] = params;
            const before = this.authRateLimits.length;
            this.authRateLimits = this.authRateLimits.filter((item) => item.key !== key);
            return {
                meta: {
                    changes: before - this.authRateLimits.length,
                },
            };
        }

        if (query.includes('DELETE FROM auth_rate_limits') && query.includes('blocked_until')) {
            const [blockedCutoff, lastFailureCutoff] = params;
            const before = this.authRateLimits.length;
            this.authRateLimits = this.authRateLimits.filter((item) => {
                const blockedExpired = item.blocked_until !== null && item.blocked_until < blockedCutoff;
                const staleFailure = item.last_failure_at < lastFailureCutoff;
                return !(blockedExpired || staleFailure);
            });
            return {
                meta: {
                    changes: before - this.authRateLimits.length,
                },
            };
        }

        if (query.includes('INSERT INTO tasks (user_id, text, type, is_subtask, parent_task_id)')) {
            const [userId, text, type, isSubtask, parentTaskId] = params;
            const task = {
                id: this.nextTaskId++,
                user_id: userId,
                legacy_task_id: null,
                text,
                type,
                is_subtask: isSubtask,
                parent_task_id: parentTaskId,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
            };
            this.taskDefinitions.push(task);
            return {
                meta: {
                    last_row_id: task.id,
                    changes: 1,
                },
            };
        }

        if (query.includes('INSERT INTO task_daily_states (task_id, date, percent)')) {
            const [taskId, date, percent] = params;
            const existing = this.taskDailyStates.find(
                (item) => item.task_id === Number(taskId) && item.date === date
            );

            if (existing) {
                existing.percent = percent;
                existing.updated_at = new Date().toISOString();
            } else {
                this.taskDailyStates.push({
                    id: this.taskDailyStates.length + 1,
                    task_id: Number(taskId),
                    date,
                    percent,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                });
            }

            return {
                meta: {
                    changes: 1,
                },
            };
        }

        if (query.includes('INSERT INTO task_daily_skips')) {
            const [taskId, date] = params;
            const existing = this.taskDailySkips.find(
                (item) => item.task_id === Number(taskId) && item.date === date
            );

            if (!existing) {
                this.taskDailySkips.push({
                    task_id: Number(taskId),
                    date,
                    created_at: new Date().toISOString(),
                });
            }

            return {
                meta: {
                    changes: 1,
                },
            };
        }

        if (query.includes('UPDATE tasks')) {
            const taskId = Number(params.at(-2));
            const userId = params.at(-1);
            const task = this.taskDefinitions.find(
                (item) => item.id === taskId && item.user_id === userId
            );

            if (!task) {
                return {
                    meta: {
                        changes: 0,
                    },
                };
            }

            let index = 0;
            if (query.includes('text = ?')) {
                task.text = params[index++];
            }
            if (query.includes('type = ?')) {
                task.type = params[index++];
            }
            if (query.includes('parent_task_id = ?')) {
                task.parent_task_id = params[index++];
            }
            task.updated_at = new Date().toISOString();

            return {
                meta: {
                    changes: 1,
                },
            };
        }

        if (query.includes('DELETE FROM task_daily_states')) {
            const [taskId, date] = params;
            const before = this.taskDailyStates.length;
            this.taskDailyStates = this.taskDailyStates.filter(
                (item) => !(item.task_id === Number(taskId) && item.date === date)
            );
            return {
                meta: {
                    changes: before - this.taskDailyStates.length,
                },
            };
        }

        if (query.includes('DELETE FROM task_daily_skips')) {
            const [taskId, date] = params;
            const before = this.taskDailySkips.length;
            this.taskDailySkips = this.taskDailySkips.filter(
                (item) => !(item.task_id === Number(taskId) && item.date === date)
            );
            return {
                meta: {
                    changes: before - this.taskDailySkips.length,
                },
            };
        }

        if (query.includes('DELETE FROM tasks') && query.includes('WHERE id = ?')) {
            const [taskId] = params;
            const before = this.taskDefinitions.length;
            const normalizedTaskId = Number(taskId);
            this.taskDefinitions = this.taskDefinitions.filter((item) => item.id !== normalizedTaskId);
            this.taskDailyStates = this.taskDailyStates.filter((item) => item.task_id !== normalizedTaskId);
            this.taskDailySkips = this.taskDailySkips.filter((item) => item.task_id !== normalizedTaskId);
            return {
                meta: {
                    changes: before - this.taskDefinitions.length,
                },
            };
        }

        throw new Error(`Unsupported run() query: ${query}`);
    }
}
