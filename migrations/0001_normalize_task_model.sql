PRAGMA foreign_keys = OFF;

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_login DATETIME,
    is_active BOOLEAN DEFAULT 1
);

CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    task_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    text TEXT NOT NULL,
    percent INTEGER DEFAULT 0 CHECK (percent >= 0 AND percent <= 100),
    type TEXT DEFAULT 'other' CHECK (type IN ('experiment', 'trade', 'study', 'other')),
    is_subtask BOOLEAN DEFAULT 0,
    parent_task_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, task_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

DROP INDEX IF EXISTS idx_tasks_user_date;
DROP INDEX IF EXISTS idx_tasks_user_type;
DROP INDEX IF EXISTS idx_tasks_user_parent;
ALTER TABLE tasks RENAME TO legacy_tasks;

CREATE TABLE tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    legacy_task_id INTEGER,
    text TEXT NOT NULL,
    type TEXT DEFAULT 'other' CHECK (type IN ('experiment', 'trade', 'study', 'other')),
    is_subtask BOOLEAN DEFAULT 0,
    parent_task_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, legacy_task_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (parent_task_id) REFERENCES tasks(id) ON DELETE SET NULL
);

CREATE TABLE task_daily_states (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    percent INTEGER DEFAULT 0 CHECK (percent >= 0 AND percent <= 100),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(task_id, date),
    FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

INSERT INTO tasks (user_id, legacy_task_id, text, type, is_subtask, created_at, updated_at)
SELECT user_id, task_id, text, type, is_subtask, created_at, updated_at
FROM legacy_tasks;

UPDATE tasks
SET parent_task_id = (
    SELECT parent.id
    FROM legacy_tasks legacy
    JOIN tasks parent
      ON parent.user_id = legacy.user_id
     AND parent.legacy_task_id = legacy.parent_task_id
    WHERE legacy.user_id = tasks.user_id
      AND legacy.task_id = tasks.legacy_task_id
)
WHERE legacy_task_id IS NOT NULL;

INSERT INTO task_daily_states (task_id, date, percent, created_at, updated_at)
SELECT normalized.id, legacy.date, legacy.percent, legacy.created_at, legacy.updated_at
FROM legacy_tasks legacy
JOIN tasks normalized
  ON normalized.user_id = legacy.user_id
 AND normalized.legacy_task_id = legacy.task_id;

DROP TABLE legacy_tasks;

CREATE INDEX IF NOT EXISTS idx_tasks_user_type ON tasks(user_id, type);
CREATE INDEX IF NOT EXISTS idx_tasks_user_parent ON tasks(user_id, parent_task_id);
CREATE INDEX IF NOT EXISTS idx_task_states_task_date ON task_daily_states(task_id, date);
CREATE INDEX IF NOT EXISTS idx_task_states_date ON task_daily_states(date);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

PRAGMA foreign_keys = ON;
