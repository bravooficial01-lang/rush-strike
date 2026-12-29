-- Modo ranqueado escolhido pelo jogador (Contra Bot ou Online):
-- é ele que decide qual patente/pontos aparecem no menu e no
-- perfil. Fica salvo no perfil pra reabrir o jogo mostrando a
-- patente que ele colocou, em vez de voltar sempre pra Online.
-- Null = nunca escolheu nesta versão (vale o padrão Online).
ALTER TABLE profiles ADD COLUMN set_ranked_kind TEXT;
