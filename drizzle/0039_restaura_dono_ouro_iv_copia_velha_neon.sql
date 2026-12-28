-- Conta do dono (danielserra, nome exato): ele jogou no Render
-- e subiu até Ouro IV, saiu e ao entrar de novo voltou pra
-- Ouro I — cópia velha do espelho Neon sobrescrevendo o
-- progresso novo (causa corrigida na fusão de
-- server/src/neon.ts, v215). Devolve o Ouro IV (2.100 pontos,
-- começo da divisão; se o histórico provar mais, a restauração
-- em actions.ts usa o maior provado), selo de verificado,
-- nível 7 (900 de XP) e pelo menos as 2 vitórias que ele já
-- tinha. Derrotas NÃO são apagadas: histórico jogado fica.
-- updated_at sobe pra agora pra fusão reconhecer esta como a
-- cópia mais nova e subir pro Neon. Nome parecido e qualquer
-- outra conta não são tocados.
UPDATE profiles SET verified = 1, points = MAX(points, 2100), xp = MAX(xp, 900), wins = MAX(wins, 2), updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) = 'danielserra';
--> statement-breakpoint
UPDATE players SET points = MAX(points, 2100), xp = MAX(xp, 900), wins = MAX(wins, 2), updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) = 'danielserra';
