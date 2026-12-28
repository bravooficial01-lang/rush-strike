CREATE TABLE room_players (
  code TEXT NOT NULL,
  slot INTEGER NOT NULL,
  token TEXT NOT NULL,
  weapon TEXT NOT NULL DEFAULT 'fuzil',
  rematch INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (code, slot)
);
--> statement-breakpoint
CREATE TABLE room_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  slot INTEGER NOT NULL,
  type TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX room_events_code_id ON room_events (code, id);
