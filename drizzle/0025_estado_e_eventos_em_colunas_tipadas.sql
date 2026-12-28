ALTER TABLE room_players ADD COLUMN snap_x real;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_y real;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_vx real;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_vy real;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_angle real;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_aim real;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_hp real;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_dead integer;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_firing integer;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_locked integer;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_shield integer;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_gelo integer;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_grenades integer;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_kits integer;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_weapon text;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_reward integer;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_character text;
--> statement-breakpoint
ALTER TABLE room_players ADD COLUMN snap_skin text;
--> statement-breakpoint
ALTER TABLE room_events ADD COLUMN x real;
--> statement-breakpoint
ALTER TABLE room_events ADD COLUMN y real;
--> statement-breakpoint
ALTER TABLE room_events ADD COLUMN tx real;
--> statement-breakpoint
ALTER TABLE room_events ADD COLUMN ty real;
--> statement-breakpoint
ALTER TABLE room_events ADD COLUMN dur real;
--> statement-breakpoint
ALTER TABLE room_events ADD COLUMN wall_id integer;
--> statement-breakpoint
ALTER TABLE room_events ADD COLUMN dmg real;
--> statement-breakpoint
ALTER TABLE room_events ADD COLUMN shield_hp real;
--> statement-breakpoint
ALTER TABLE room_events ADD COLUMN emoji text;
--> statement-breakpoint
DELETE FROM room_events WHERE type NOT IN ('shot', 'grenade', 'wallHit', 'shield', 'emoji', 'shieldOff', 'shieldBreak', 'nextRound', 'rematch', 'death', 'leave');
--> statement-breakpoint
CREATE TABLE room_event_bullets (
  event_id integer NOT NULL,
  idx integer NOT NULL,
  x real NOT NULL,
  y real NOT NULL,
  vx real NOT NULL,
  vy real NOT NULL,
  life real NOT NULL,
  homing integer NOT NULL DEFAULT 0,
  home real NOT NULL DEFAULT 0,
  speed real NOT NULL,
  dmg integer NOT NULL,
  wdmg integer NOT NULL,
  PRIMARY KEY (event_id, idx)
);
--> statement-breakpoint
CREATE TABLE account_control_spots (
  account_code_hash text NOT NULL,
  control text NOT NULL,
  x real NOT NULL,
  y real NOT NULL,
  scale real NOT NULL,
  PRIMARY KEY (account_code_hash, control)
);
