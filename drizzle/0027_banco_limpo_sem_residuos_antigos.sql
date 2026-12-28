DROP TABLE IF EXISTS device_states;
--> statement-breakpoint
DROP TABLE IF EXISTS player_states;
--> statement-breakpoint
DROP TABLE IF EXISTS account_states;
--> statement-breakpoint
DROP TABLE IF EXISTS rate_limits;
--> statement-breakpoint
CREATE TABLE rooms_clean (
  code TEXT PRIMARY KEY,
  phase TEXT NOT NULL DEFAULT 'waiting',
  round INTEGER NOT NULL DEFAULT 1,
  score0 INTEGER NOT NULL DEFAULT 0,
  score1 INTEGER NOT NULL DEFAULT 0,
  phase_at INTEGER NOT NULL DEFAULT 0,
  winner INTEGER,
  arena TEXT NOT NULL DEFAULT 'classica',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO rooms_clean (code, phase, round, score0, score1, phase_at, winner, arena, created_at, updated_at) SELECT code, phase, round, score0, score1, phase_at, winner, arena, created_at, updated_at FROM rooms;
--> statement-breakpoint
DROP TABLE rooms;
--> statement-breakpoint
ALTER TABLE rooms_clean RENAME TO rooms;
--> statement-breakpoint
CREATE TABLE room_players_clean (
  code TEXT NOT NULL,
  slot INTEGER NOT NULL,
  token TEXT NOT NULL,
  name TEXT,
  verified INTEGER NOT NULL DEFAULT 0,
  weapon TEXT NOT NULL DEFAULT 'fuzil',
  snap_x REAL,
  snap_y REAL,
  snap_vx REAL,
  snap_vy REAL,
  snap_angle REAL,
  snap_aim REAL,
  snap_hp REAL,
  snap_dead INTEGER,
  snap_firing INTEGER,
  snap_locked INTEGER,
  snap_shield INTEGER,
  snap_gelo INTEGER,
  snap_grenades INTEGER,
  snap_kits INTEGER,
  snap_weapon TEXT,
  snap_reward INTEGER,
  snap_character TEXT,
  snap_skin TEXT,
  rematch INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (code, slot)
);
--> statement-breakpoint
INSERT INTO room_players_clean (code, slot, token, name, verified, weapon, snap_x, snap_y, snap_vx, snap_vy, snap_angle, snap_aim, snap_hp, snap_dead, snap_firing, snap_locked, snap_shield, snap_gelo, snap_grenades, snap_kits, snap_weapon, snap_reward, snap_character, snap_skin, rematch, updated_at) SELECT code, slot, token, name, verified, weapon, snap_x, snap_y, snap_vx, snap_vy, snap_angle, snap_aim, snap_hp, snap_dead, snap_firing, snap_locked, snap_shield, snap_gelo, snap_grenades, snap_kits, snap_weapon, snap_reward, snap_character, snap_skin, rematch, updated_at FROM room_players;
--> statement-breakpoint
DROP TABLE room_players;
--> statement-breakpoint
ALTER TABLE room_players_clean RENAME TO room_players;
--> statement-breakpoint
CREATE TABLE room_events_clean (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL,
  slot INTEGER NOT NULL,
  type TEXT NOT NULL,
  x REAL,
  y REAL,
  tx REAL,
  ty REAL,
  dur REAL,
  wall_id INTEGER,
  dmg REAL,
  shield_hp REAL,
  emoji TEXT,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO room_events_clean (id, code, slot, type, x, y, tx, ty, dur, wall_id, dmg, shield_hp, emoji, created_at) SELECT id, code, slot, type, x, y, tx, ty, dur, wall_id, dmg, shield_hp, emoji, created_at FROM room_events;
--> statement-breakpoint
DROP TABLE room_events;
--> statement-breakpoint
ALTER TABLE room_events_clean RENAME TO room_events;
--> statement-breakpoint
CREATE TABLE room_event_bullets_clean (
  event_id INTEGER NOT NULL,
  idx INTEGER NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  vx REAL NOT NULL,
  vy REAL NOT NULL,
  life REAL NOT NULL,
  homing INTEGER NOT NULL DEFAULT 0,
  home REAL NOT NULL DEFAULT 0,
  speed REAL NOT NULL,
  dmg INTEGER NOT NULL,
  wdmg INTEGER NOT NULL,
  PRIMARY KEY (event_id, idx)
);
--> statement-breakpoint
INSERT INTO room_event_bullets_clean (event_id, idx, x, y, vx, vy, life, homing, home, speed, dmg, wdmg) SELECT event_id, idx, x, y, vx, vy, life, homing, home, speed, dmg, wdmg FROM room_event_bullets;
--> statement-breakpoint
DROP TABLE room_event_bullets;
--> statement-breakpoint
ALTER TABLE room_event_bullets_clean RENAME TO room_event_bullets;
--> statement-breakpoint
CREATE TABLE players_clean (
  token TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 1000,
  xp INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  country TEXT NOT NULL DEFAULT 'BR',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO players_clean (token, name, points, xp, wins, losses, country, created_at, updated_at) SELECT token, name, points, xp, wins, losses, country, created_at, updated_at FROM players;
--> statement-breakpoint
DROP TABLE players;
--> statement-breakpoint
ALTER TABLE players_clean RENAME TO players;
--> statement-breakpoint
CREATE TABLE match_queue_clean (
  token TEXT PRIMARY KEY,
  name TEXT,
  weapon TEXT NOT NULL DEFAULT 'fuzil',
  arena TEXT NOT NULL DEFAULT 'classica',
  points INTEGER NOT NULL DEFAULT 1000,
  verified INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'searching',
  room_code TEXT,
  slot INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO match_queue_clean (token, name, weapon, arena, points, verified, status, room_code, slot, created_at, updated_at) SELECT token, name, weapon, arena, points, verified, status, room_code, slot, created_at, updated_at FROM match_queue;
--> statement-breakpoint
DROP TABLE match_queue;
--> statement-breakpoint
ALTER TABLE match_queue_clean RENAME TO match_queue;
--> statement-breakpoint
CREATE TABLE accounts_clean (
  code_hash TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 1000,
  xp INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  country TEXT NOT NULL DEFAULT 'BR',
  verified INTEGER NOT NULL DEFAULT 0,
  set_weapon TEXT,
  set_red_weapon TEXT,
  set_fps INTEGER,
  set_quality TEXT,
  set_show_fps INTEGER,
  set_music_on INTEGER,
  set_arena TEXT,
  set_character TEXT,
  set_red_character TEXT,
  set_skin TEXT,
  set_controls_opacity REAL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO accounts_clean (code_hash, name, points, xp, wins, losses, country, verified, set_weapon, set_red_weapon, set_fps, set_quality, set_show_fps, set_music_on, set_arena, set_character, set_red_character, set_skin, set_controls_opacity, created_at, updated_at) SELECT code_hash, name, points, xp, wins, losses, country, verified, set_weapon, set_red_weapon, set_fps, set_quality, set_show_fps, set_music_on, set_arena, set_character, set_red_character, set_skin, set_controls_opacity, created_at, updated_at FROM accounts;
--> statement-breakpoint
DROP TABLE accounts;
--> statement-breakpoint
ALTER TABLE accounts_clean RENAME TO accounts;
--> statement-breakpoint
CREATE TABLE account_sessions_clean (
  token_hash TEXT PRIMARY KEY,
  account_code_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO account_sessions_clean (token_hash, account_code_hash, created_at, updated_at) SELECT token_hash, account_code_hash, created_at, updated_at FROM account_sessions;
--> statement-breakpoint
DROP TABLE account_sessions;
--> statement-breakpoint
ALTER TABLE account_sessions_clean RENAME TO account_sessions;
--> statement-breakpoint
CREATE TABLE account_control_spots_clean (
  account_code_hash TEXT NOT NULL,
  control TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  scale REAL NOT NULL,
  PRIMARY KEY (account_code_hash, control)
);
--> statement-breakpoint
INSERT INTO account_control_spots_clean (account_code_hash, control, x, y, scale) SELECT account_code_hash, control, x, y, scale FROM account_control_spots;
--> statement-breakpoint
DROP TABLE account_control_spots;
--> statement-breakpoint
ALTER TABLE account_control_spots_clean RENAME TO account_control_spots;
--> statement-breakpoint
CREATE TABLE action_attempts_clean (
  purpose TEXT NOT NULL,
  subject TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (purpose, subject)
);
--> statement-breakpoint
INSERT INTO action_attempts_clean (purpose, subject, count, window_start, updated_at) SELECT purpose, subject, count, window_start, updated_at FROM action_attempts;
--> statement-breakpoint
DROP TABLE action_attempts;
--> statement-breakpoint
ALTER TABLE action_attempts_clean RENAME TO action_attempts;
--> statement-breakpoint
CREATE TABLE ranked_matches_clean (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  account_code_hash TEXT,
  name TEXT,
  kind TEXT NOT NULL DEFAULT 'bot',
  room_code TEXT,
  slot INTEGER,
  status TEXT NOT NULL DEFAULT 'active',
  points_before INTEGER NOT NULL DEFAULT 1000,
  delta INTEGER NOT NULL DEFAULT 0,
  points_after INTEGER,
  hidden_at INTEGER,
  heartbeat_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  resolved_at INTEGER
);
--> statement-breakpoint
INSERT INTO ranked_matches_clean (id, token, account_code_hash, name, kind, room_code, slot, status, points_before, delta, points_after, hidden_at, heartbeat_count, created_at, updated_at, resolved_at) SELECT id, token, account_code_hash, name, kind, room_code, slot, status, points_before, delta, points_after, hidden_at, heartbeat_count, created_at, updated_at, resolved_at FROM ranked_matches;
--> statement-breakpoint
DROP TABLE ranked_matches;
--> statement-breakpoint
ALTER TABLE ranked_matches_clean RENAME TO ranked_matches;
--> statement-breakpoint
CREATE INDEX room_events_code_id ON room_events (code, id);
--> statement-breakpoint
CREATE INDEX players_points_idx ON players (points DESC);
--> statement-breakpoint
CREATE INDEX accounts_name_idx ON accounts (lower(name));
--> statement-breakpoint
CREATE INDEX accounts_points_idx ON accounts (points DESC);
--> statement-breakpoint
CREATE INDEX account_sessions_account_idx ON account_sessions (account_code_hash);
--> statement-breakpoint
CREATE INDEX ranked_matches_status_idx ON ranked_matches (status, updated_at);
--> statement-breakpoint
CREATE INDEX ranked_matches_token_idx ON ranked_matches (token, status);
--> statement-breakpoint
CREATE INDEX rooms_phase_idx ON rooms (phase, updated_at);
