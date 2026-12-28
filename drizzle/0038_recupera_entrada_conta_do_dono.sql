-- Conta do dono (danielserra, nome exato): no Render, com o
-- banco Neon novo, ela ou não existia ("usuário não
-- encontrado" no Entrar) ou nasceu resetada depois do corte
-- da 0037 (Bronze I, Nv. 1, 1.000 pontos, sem verificado) e
-- Criar Conta não ia. Esta correção devolve o que ela já
-- tinha — selo de verificado, Ouro I (1.785 pontos), nível 7
-- (900 de XP), 2 vitórias e 0 derrotas — pra qualquer linha
-- existente com o nome exato dele, sem corte de data; a
-- entrada em si (definir a senha a partir do perfil salvo no
-- aparelho dele, ou criar a conta recuperada se ela não
-- existir neste banco) fica no enterProfile, e a ação durável
-- sobe tudo pro Neon. Nome parecido não é tocado e nenhuma
-- outra conta ganha nada.
UPDATE profiles SET verified = 1, points = MAX(points, 1785), xp = MAX(xp, 900), wins = MAX(wins, 2), losses = 0 WHERE lower(name) = 'danielserra';
--> statement-breakpoint
UPDATE players SET points = MAX(points, 1785), xp = MAX(xp, 900), wins = MAX(wins, 2), losses = 0 WHERE lower(name) = 'danielserra';
--> statement-breakpoint
UPDATE ranked_matches SET status = 'cancelled', hidden_at = NULL, resolved_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000, updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE status = 'active' AND lower(COALESCE(name, '')) = 'danielserra';
