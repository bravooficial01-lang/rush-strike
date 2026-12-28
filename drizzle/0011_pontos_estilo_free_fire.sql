ALTER TABLE players RENAME COLUMN trophies TO points;
--> statement-breakpoint
ALTER TABLE match_queue RENAME COLUMN trophies TO points;
--> statement-breakpoint
ALTER TABLE accounts RENAME COLUMN trophies TO points;
--> statement-breakpoint
UPDATE players SET points = CASE
  WHEN points >= 1000 THEN points
  WHEN points <= 0 THEN 1000
  WHEN points < 2 THEN 1000 + points * 200
  WHEN points < 5 THEN 1400 + (points - 2) * 325 / 3
  WHEN points < 10 THEN 1725 + (points - 5) * 100
  WHEN points < 20 THEN 2225 + (points - 10) * 675 / 10
  WHEN points < 35 THEN 2900 + (points - 20) * 40
  ELSE 3500 + (points - 35) * 20
END;
--> statement-breakpoint
UPDATE match_queue SET points = CASE
  WHEN points >= 1000 THEN points
  WHEN points <= 0 THEN 1000
  WHEN points < 2 THEN 1000 + points * 200
  WHEN points < 5 THEN 1400 + (points - 2) * 325 / 3
  WHEN points < 10 THEN 1725 + (points - 5) * 100
  WHEN points < 20 THEN 2225 + (points - 10) * 675 / 10
  WHEN points < 35 THEN 2900 + (points - 20) * 40
  ELSE 3500 + (points - 35) * 20
END;
--> statement-breakpoint
UPDATE accounts SET points = CASE
  WHEN points >= 1000 THEN points
  WHEN points <= 0 THEN 1000
  WHEN points < 2 THEN 1000 + points * 200
  WHEN points < 5 THEN 1400 + (points - 2) * 325 / 3
  WHEN points < 10 THEN 1725 + (points - 5) * 100
  WHEN points < 20 THEN 2225 + (points - 10) * 675 / 10
  WHEN points < 35 THEN 2900 + (points - 20) * 40
  ELSE 3500 + (points - 35) * 20
END;
