-- Desfaz o vazamento da restauração da conta do dono: os 900 XP
-- (Nv. 7) são SÓ da conta exata danielserra (migração 0034), mas
-- o sync fundia o XP do registro do aparelho, então outra conta
-- aberta no mesmo celular herdou o nível (ex.: conta nova
-- Bronze I, 1.000 pontos, aparecendo Nv. 7). XP de verdade só
-- vem de ranqueada jogada: vitória +60, derrota jogada até o
-- fim +25 (abandono não rende). Conta que não é a do dono, com
-- XP de 900 pra cima sem vitórias/derrotas que paguem esse XP,
-- recebeu vazamento: volta pro XP que ela tinha de verdade
-- (conta nova = 0, Nv. 1). Quem jogou pra ter o XP não é
-- tocado, e pontos/patente de ninguém mudam além de desfazer o
-- vazamento no registro do ranking de quem nunca jogou.
UPDATE profiles SET xp = wins * 60 + losses * 25 WHERE lower(name) <> 'danielserra' AND xp >= 900 AND wins * 60 + losses * 25 < 900;
--> statement-breakpoint
UPDATE players SET xp = wins * 60 + losses * 25, points = CASE WHEN wins = 0 AND losses = 0 AND points > 1000 THEN COALESCE((SELECT MAX(profiles.points) FROM profiles WHERE lower(profiles.name) = lower(players.name)), 1000) ELSE points END WHERE lower(name) <> 'danielserra' AND xp >= 900 AND wins * 60 + losses * 25 < 900;
