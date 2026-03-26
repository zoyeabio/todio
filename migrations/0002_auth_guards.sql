CREATE TABLE IF NOT EXISTS auth_rate_limits (
    key TEXT PRIMARY KEY,
    failures INTEGER NOT NULL DEFAULT 0,
    first_failure_at DATETIME NOT NULL,
    last_failure_at DATETIME NOT NULL,
    blocked_until DATETIME
);

CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_blocked_until ON auth_rate_limits(blocked_until);
CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_last_failure ON auth_rate_limits(last_failure_at);
