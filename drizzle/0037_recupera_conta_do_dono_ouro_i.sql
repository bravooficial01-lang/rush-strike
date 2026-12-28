-- Conta do dono (danielserra, nome exato, já existente antes
-- desta correção): no Render, depois do deploy com o banco
-- externo Neon ligado, ela apareceu resetada (Bronze I, Nv. 1,
-- 1.000 pontos, sem verificado). Devolve o que ela já tinha:
-- selo de verificado, Ouro I (1.785 pontos), nível 7 (900 de
-- XP), 2 vitórias e 0 derrotas. Nome parecido e conta criada
-- depois não são tocados; nenhuma outra conta ganha nada.
UPDATE profiles SET verified = 1, points = MAX(points, 1785), xp = MAX(xp, 900), wins = MAX(wins, 2), losses = 0 WHERE lower(name) = 'danielserra' AND created_at < 1798480860885;
--> statement-breakpoint
UPDATE players SET points = MAX(points, 1785), xp = MAX(xp, 900), wins = MAX(wins, 2), losses = 0 WHERE lower(name) = 'danielserra' AND created_at < 1798480860885;
--> statement-breakpoint
UPDATE ranked_matches SET status = 'cancelled', hidden_at = NULL, resolved_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000, updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE status = 'active' AND lower(COALESCE(name, '')) = 'danielserra';
