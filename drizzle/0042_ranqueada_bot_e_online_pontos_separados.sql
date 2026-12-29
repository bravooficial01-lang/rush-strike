ALTER TABLE profiles ADD COLUMN points_bot INTEGER NOT NULL DEFAULT 1000;
--> statement-breakpoint
ALTER TABLE profiles ADD COLUMN wins_bot INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE profiles ADD COLUMN losses_bot INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE players ADD COLUMN points_bot INTEGER NOT NULL DEFAULT 1000;
--> statement-breakpoint
ALTER TABLE players ADD COLUMN wins_bot INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE players ADD COLUMN losses_bot INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
UPDATE profiles SET points_bot = points, wins_bot = wins, losses_bot = losses;
--> statement-breakpoint
UPDATE players SET points_bot = points, wins_bot = wins, losses_bot = losses;
