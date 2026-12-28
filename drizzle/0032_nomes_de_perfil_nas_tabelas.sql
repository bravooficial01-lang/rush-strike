ALTER TABLE accounts RENAME TO profiles;
--> statement-breakpoint
ALTER TABLE account_sessions RENAME TO profile_saves;
--> statement-breakpoint
ALTER TABLE account_control_spots RENAME TO profile_control_spots;
--> statement-breakpoint
ALTER TABLE profiles RENAME COLUMN code_hash TO profile_id;
--> statement-breakpoint
ALTER TABLE profile_saves RENAME COLUMN token_hash TO key_hash;
--> statement-breakpoint
ALTER TABLE profile_saves RENAME COLUMN account_code_hash TO profile_id;
--> statement-breakpoint
ALTER TABLE profile_control_spots RENAME COLUMN account_code_hash TO profile_id;
--> statement-breakpoint
ALTER TABLE ranked_matches RENAME COLUMN account_code_hash TO profile_id;
--> statement-breakpoint
DROP INDEX IF EXISTS accounts_name_idx;
--> statement-breakpoint
DROP INDEX IF EXISTS accounts_points_idx;
--> statement-breakpoint
DROP INDEX IF EXISTS account_sessions_account_idx;
--> statement-breakpoint
CREATE INDEX profiles_name_idx ON profiles (lower(name));
--> statement-breakpoint
CREATE INDEX profiles_points_idx ON profiles (points DESC);
--> statement-breakpoint
CREATE INDEX profile_saves_profile_idx ON profile_saves (profile_id);
--> statement-breakpoint
DELETE FROM action_attempts WHERE purpose IN ('create_account_token', 'save_account', 'points_up_account', 'account_settings');
