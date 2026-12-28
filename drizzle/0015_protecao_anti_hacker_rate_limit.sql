CREATE TABLE rate_limits (
  purpose TEXT NOT NULL,
  subject TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (purpose, subject)
);
