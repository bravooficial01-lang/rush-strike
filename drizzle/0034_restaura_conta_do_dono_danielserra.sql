-- Conta do dono (danielserra, nome exato, já existente antes
-- desta correção): devolve o selo de verificado, a patente
-- Prata II (1.615 pontos) e o nível 7 (900 de XP) que ele já
-- tinha, e apaga as derrotas contadas sem ele ter perdido.
-- Nome parecido e conta criada depois não são tocados.
UPDATE profiles SET verified = 1, points = MAX(points, 1615), xp = MAX(xp, 900), losses = 0 WHERE lower(name) = 'danielserra' AND created_at < 1798435024432;
--> statement-breakpoint
UPDATE players SET points = MAX(points, 1615), xp = MAX(xp, 900), losses = 0 WHERE lower(name) = 'danielserra' AND created_at < 1798435024432;
--> statement-breakpoint
UPDATE ranked_matches SET status = 'cancelled', hidden_at = NULL, resolved_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000, updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE status = 'active' AND lower(COALESCE(name, '')) = 'danielserra';
