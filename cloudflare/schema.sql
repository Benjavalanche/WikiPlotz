-- WikiPlotz D1 schema. Safe to run more than once.
CREATE TABLE IF NOT EXISTS movies   (id TEXT PRIMARY KEY, year INTEGER, title TEXT, data TEXT NOT NULL, updated_at TEXT);
CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS plots    (id TEXT PRIMARY KEY, data TEXT NOT NULL, fetched_at TEXT);
CREATE TABLE IF NOT EXISTS movie_stats (id TEXT PRIMARY KEY, plays INTEGER NOT NULL DEFAULT 0, correct INTEGER NOT NULL DEFAULT 0,
                                     skipped INTEGER NOT NULL DEFAULT 0, sentences INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS daily_scores (date TEXT NOT NULL, player TEXT NOT NULL, name TEXT NOT NULL, score INTEGER NOT NULL,
                                     correct INTEGER NOT NULL, total INTEGER NOT NULL, grid TEXT, created_at TEXT,
                                     PRIMARY KEY (date, player));
CREATE INDEX IF NOT EXISTS daily_by_score ON daily_scores (date, score DESC);
CREATE TABLE IF NOT EXISTS rate (key TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL);
