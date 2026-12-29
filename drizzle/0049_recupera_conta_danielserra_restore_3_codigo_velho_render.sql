-- Conta do dono (danielserra, nome exato), rodada
-- "-restore-3" (prints das 23:32-23:35 de 2026-12-29):
-- depois da conta certa (Contra Bot Platina IV, 2.655;
-- Online Bronze I, 1.000, estatísticas zeradas;
-- verificado; Nv. 9), um envio parcial pro GitHub subiu
-- código velho por cima do completo e o deploy dele no
-- Render ressuscitou a conta antiga (Bronze I/1.000,
-- 7V/0D no online, sem verificado, Entrar = "usuário não
-- encontrado"). As marcas das rodadas anteriores já
-- tinham fechado, então esta rodada recomeça com marcas
-- novas ("-restore-3"/"-zero-3", em neon.ts): só a conta
-- exata dele volta pros valores confirmados — Contra Bot
-- 2.655, Online 1.000 com wins/losses do online zerados,
-- verificado, ID 10000001 e XP no piso de 1.380 (Nv. 9,
-- 20/260 do print dele; XP maior guardado continua
-- valendo). Senha guardada nunca é apagada nem trocada
-- aqui; histórico da Contra Bot não muda; nome parecido e
-- qualquer outra conta não são tocados. O registro cortado
-- dele no ranking (danielserr/danielser/danielse) acompanha
-- os valores pra não ressuscitar o estado antigo no
-- sync/tabela. No servidor externo esta migração roda no
-- banco local antes da baixa do Neon e pode pegar zero
-- linhas; quem garante a conta pública é a recuperação
-- pós-pull em actions.ts (applyOwnerAccountRecovery com a
-- marca nova), que recria a linha se ela sumiu e segura os
-- valores contra cópia velha (fusão do espelho em neon.ts)
-- até ele entrar/jogar de novo.
UPDATE profiles SET points = 1000, points_bot = 2655, wins = 0, losses = 0, xp = MAX(xp, 1380), verified = 1, updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) = 'danielserra';
--> statement-breakpoint
UPDATE profiles SET player_id = 10000001, updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) = 'danielserra' AND NOT EXISTS (SELECT 1 FROM profiles AS other WHERE other.player_id = 10000001 AND lower(other.name) <> 'danielserra');
--> statement-breakpoint
UPDATE players SET points = 1000, points_bot = 2655, wins = 0, losses = 0, xp = MAX(xp, 1380), updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000 WHERE lower(name) IN ('danielserra', 'danielserr', 'danielser', 'danielse');
--> statement-breakpoint
INSERT OR IGNORE INTO owner_repairs (subject, repaired_at, updated_at) VALUES ('account-recovery:danielserra:2026-12-29-restore-3', CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000);
--> statement-breakpoint
INSERT OR IGNORE INTO owner_repairs (subject, repaired_at, updated_at) VALUES ('bot-rank:danielserra:2026-12-29-platina-iv-2655-restore-3', CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000);
--> statement-breakpoint
INSERT OR IGNORE INTO owner_repairs (subject, repaired_at, updated_at) VALUES ('online-stats:danielserra:2026-12-29-zero-3', CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000);
--> statement-breakpoint
INSERT OR IGNORE INTO owner_repairs (subject, repaired_at, updated_at) VALUES ('online-rank:danielserra:2026-12-29-bronze-i-1000-restore-3', CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000);
