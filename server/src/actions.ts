// Bravo Arena Online — servidor das salas x1.
//
// O jogo roda nos dois celulares; o servidor guarda a sala (código de 4
// letras), o placar/fase da partida, o último snapshot de cada jogador
// e uma fila de eventos (tiros, escudo, morte...). Cada
// celular chama `sync` umas 10x por segundo: manda o snapshot dele +
// eventos novos e recebe o snapshot do rival + os eventos que faltam.
// Dano é autoritativo de quem apanha (o celular dele decide se o tiro
// pegou), então o servidor só arbitra placar, fase e revanche.
//
// Proteção anti-hacker: o servidor não confia em nada que o celular
// manda. Pontos só sobem/desce no valor de UMA partida da patente
// atual (salto impossível é cortado) e ganho novo só é aceito depois
// de um intervalo mínimo; snapshot é validado (dentro da arena,
// velocidade/teleporte possíveis, vida só sobe usando kit, kits/
// kits/escudo não passam do que o jogo permite, prêmio de
// patente só com os pontos que o servidor conhece); eventos passam
// por lista permitida com dano/velocidade da arma de verdade; nome
// de perfil (ou parecido/cortado) sem o perfil aberto não entra nem
// ganha selo, e a conta verificada do dono (danielserra) só abre
// com a senha certa dela ou a chave salva no aparelho dele, dentro
// ou fora do app (exceções de uso único pedidas por ele: a
// recuperação simplificada até 2026-12-28 23:59:59 -03, ver
// OWNER_SIMPLE_CLAIM_MARK, e a de senha de 2026-12-30, ver
// OWNER_PASSWORD_CLAIM_MARK); e as ações têm rate limit (criar perfil/sala, busca, sync)
// contra spam. O perfil entra com nome de usuário e senha
// (sem e-mail), como na v177.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, eq, gt, inArray, lt, ne, sql } from "drizzle-orm";
import * as schema from "./schema";
import {
  neonDeleteAvatar,
  neonMirrorState,
  neonPersistenceProbe,
  neonPull,
  neonPush,
  neonSaveAvatar,
  neonSqlContract,
  OWNER_ACCOUNT_RECOVERY_DONE_MARK,
  OWNER_ACCOUNT_RECOVERY_MARK,
  OWNER_BOT_RANK_RESTORE_DONE_MARK,
  OWNER_BOT_RANK_RESTORE_MARK,
  OWNER_BOT_RANK_RESTORE_POINTS,
  OWNER_ONLINE_STATS_RESET_MARK,
} from "./neon";

// Marcador interno de build (2026-12-29): a versão mostrada
// pro jogador continua v1.0, sem mudar. Este código é só
// pra provar qual código tá no ar no link público (Render):
// a ação buildInfo e o rodapé da entrada mostram o mesmo
// código, e ele muda a cada envio completo pro GitHub. Sem
// ele, "tá a versão antiga" não tinha como conferir sem
// print — foi o que travou a recuperação da conta do dono
// (o repo estava com código/migrações velhos e o deploy
// manual redeployava a versão antiga). Ver DEPLOY-RENDER.md.
// b20261231-4 (prints das 10:35-10:36, já na b20261231-3):
// a tela tentava de novo sozinha enquanto as contas baixavam
// e CADA nova tentativa contava no limite anti força bruta
// do Entrar (20 em 10 min, contado na porta, antes de saber
// se era senha errada) — em ~1 minuto o limite estourou e o
// dono caiu em "muitas tentativas seguidas" sem ter errado a
// senha nenhuma vez. Correção: o limite só conta SENHA
// ERRADA de verdade (server_loading, usuário não encontrado
// enquanto baixa, entrar certo e criar conta não contam),
// entrar certo zera o contador, e tentativa com prova do
// aparelho dele (perfil salvo + token do registro dele) não
// é barrada pelo contador que as novas tentativas encheram.
// Na tela, as novas tentativas ficaram espaçadas e com teto
// total bem menor (ver callProfileActionWithLoadingRetry).
// b20261231-5 (print das 10:47: "usuário não encontrado" de
// novo, perfil danielserra salvo neste celular): a prova do
// aparelho da autocura nunca batia porque o token do
// aparelho nascia novo a cada abertura do jogo no cliente
// (loadToken) — o registro dele no ranking guardava o token
// de uma abertura anterior. Correções: token do aparelho
// salvo no celular (mesmo em toda abertura); aqui, a chave
// do perfil salva no aparelho validada contra o registro
// dela (profile_saves) e amarrada ao nome pelo histórico de
// partidas/marcas também prova a posse pra recriar a conta
// sumida (pra qualquer jogador, sem prazo); e, só pra conta
// exata do dono em estado quebrado (sem linha ou sem senha
// guardada, com registro dele no ranking e prova de posse
// validada no servidor), janela curta de resgate até 2027-01-02
// 23:59:59 -03 com marca de uso único — conta com senha
// guardada nunca é redefinida por ela, vale a senha certa.
// b20261231-6 (print das 10:58 já na b20261231-5: perfil
// danielserra salvo neste celular, ENTRAR ainda "usuário
// não encontrado" — a autocura da b5 não pegou no aparelho
// real porque a prova dependia da linha da chave salva e do
// token do aparelho, justamente os registros que somem/não
// batem). Correção definitiva: o hash da senha também mora
// no registro do ranking (players.password_hash, tabela que
// o espelho nunca apaga); conta sumida com registro presente
// recria conferindo a SENHA DIGITADA contra a cópia — certa
// entra com patente/pontos/XP, errada é senha errada, nome
// sozinho não recria nada, pra qualquer jogador e sem
// prazo. Chave salva órfã do dono (emitida pelo servidor,
// linha da conta sumida, sem vínculo com outro nome) também
// prova a posse. E só pra conta exata do dono ainda quebrada
// NESTE deploy (sem linha, sem hash em lugar nenhum — o
// estado do print), resgate curto de uso único até
// 2027-01-02 23:59:59 -03 com o perfil salvo neste aparelho
// apresentado no Entrar: a senha digitada vira a senha da
// conta uma vez, a marca fecha na hora e a cópia no ranking
// nasce junto — ele entra logo depois do deploy, sem
// compartilhar o link antes. Perfil salvo neste celular
// nunca mais recebe "usuário não encontrado": sem prova que
// feche, a resposta é server_loading e a tela tenta de novo.
// b20261231-7 (print já na b6, aviso verde e depois usuário
// não encontrado de novo): diagnóstico no servidor real —
// getLeaderboard respondeu VAZIO (0 jogadores) e o
// refreshProfile respondeu sem server_loading, ou seja, a
// baixa do Neon não estava pendente/falhada: não havia
// NENHUM registro da conta no servidor (nem profiles, nem
// players, nem chave salva, nem hash pra conferir). Todas as
// provas das b3-b6 dependiam de um registro do servidor, e
// registro nenhum existia. Correções: (1) resgate de uso
// único da conta exata do dono mesmo com o servidor vazio
// (ver OWNER_BROKEN_CLAIM_B7_MARK), só com o perfil salvo
// neste aparelho apresentado, só quando a baixa completou
// (conta de verdade ainda baixando nunca é tomada) e só sem
// hash guardado em lugar nenhum; (2) a preparação das
// tabelas do Neon não manda mais ~80 ALTERs por processo
// (neon.ts: uma consulta ao information_schema e só altera
// coluna que falta); (3) Entrar/perfil salvo têm prioridade
// na fila das ações duráveis e a subida pro Neon de ação de
// fundo não segura a fila por minutos (probe no servidor
// real: enterProfile passou de 90s atrás da fila).
// b20261231-8 (o dono entrou na b7, jogou, subiu pra
// Diamante I, 2.955 pontos, Nv. 11, Bebê Stive equipado — e
// ao reabrir depois do HTTP 503 a conta tinha sumido de
// novo, pedindo código de recuperação): persistência
// confirmada de verdade. (1) Servidor público sem
// NEON_DATABASE_URL válida não é mais "desligado" silencioso:
// é misconfigured e ação de conta falha fechada
// (server_loading), sem criar conta efêmera no banco local
// do Render. (2) Entrar/perfil salvo/desfecho ranqueado/
// ajustes só respondem sucesso depois que a subida pro Neon
// foi confirmada com leitura de volta dos campos críticos
// (conta, senha, pontos, XP, personagem); sem confirmação, a
// resposta é recuperável e a tela tenta de novo sozinha.
// (3) Subida falhada agenda nova tentativa em segundo plano
// e subidas rodam em fila única. (4) Ajuste/personagem/senha
// seguem a cópia mais recente na fusão, sem a dominância de
// progresso desfazer o personagem equipado. (5) Piso do dono
// no estado provado por ele: Diamante I, 2.955, Nv. 11
// (1.900 XP), Bebê Stive equipado. (6) Ação persistenceInfo
// prova escrita+leitura no Neon e diz se a variável tá
// ausente/errada ou se a escrita tá falhando, sem expor
// segredo. Sem brecha: nome sozinho continua não abrindo
// conta nenhuma.
// b20261231-9 (print já na b8: "O servidor ainda tá
// carregando as contas guardadas... tento de novo sozinho"
// e não entrava): persistenceInfo chamado no servidor
// público provou a causa — status "misconfigured",
// configured false, banco local com 0 perfis/0 jogadores:
// o Render está SEM NEON_DATABASE_URL válida (ausente,
// errada ou apagada por sincronização de Blueprint), então
// nenhuma conta tinha onde morar de forma durável e a b8
// falhava fechada pra sempre, com a tela repetindo
// server_loading por ~1 minuto a cada toque como se fosse
// só esperar. Correções: (1) misconfigured vira resposta
// TERMINAL própria (server_misconfigured), sem nova
// tentativa automática e com aviso honesto nomeando a
// variável que falta no painel — esperar não configura
// servidor; (2) resgate da conta exata do dono SEM código
// de recuperação (ele pediu: entrar só com nome e senha):
// uso único, janela curta, só com o perfil salvo neste
// aparelho apresentado, só sem hash guardado em lugar
// nenhum, só com a baixa do Neon COMPLETA provando que não
// há conta guardada pra tomar e só respondendo sucesso
// depois da subida confirmada com leitura de volta (b8) —
// recria em Diamante I/2.955, Nv. 11, Bebê Stive equipado.
// Se a conta estiver no Neon quando a variável voltar,
// nem resgate precisa: a senha certa entra normal e o piso
// da b8 levanta o estado. A parte que código nenhum faz:
// NEON_DATABASE_URL tem que existir no painel do Render
// (ver DEPLOY-RENDER.md, seção b20261231-9).
// b20261231-10 (dono colocou a NEON_DATABASE_URL certa,
// deploy b9 Live, mas Entrar danielserra respondeu
// "usuário não encontrado" sem perfis salvos neste
// navegador): persistenceInfo público provou status ok,
// configured true, baixa completa e Neon/local com 0
// perfis e 0 jogadores. O resgate b9 não disparou porque
// exigia o perfil salvo neste aparelho apresentado —
// prova impossível num navegador sem perfil salvo e sem
// registro nenhum no servidor pra validar. Correção: só
// neste estado provado (nome EXATO, ENTRAR, nenhum hash
// guardado em perfil/ranking, baixa completa, janela
// curta e marca nova de uso único), o resgate não exige
// perfil salvo nem código: recria Diamante I/2.955,
// Nv. 11, Bebê Stive equipado, define a senha digitada
// uma vez e só responde sucesso depois da subida
// confirmada no Neon. Com hash guardado, continua
// valendo só a senha certa; nome parecido não ganha nada.
// Ele entra logo depois do deploy, sem compartilhar o
// link antes, porque a janela fecha no primeiro Entrar.
// b20270101-43: 18 personagens novos (Alien, Tung Tung,
// Homer, Peter, Rei Julien, Pinguim, Bob Esponja, Pica-Pau,
// Bart, Lisa, Marge, Kick, Mike, Coragem, Patolino, Tom, Jerry e
// Gato de Botas) liberados desde o começo no cliente e aceitos
// aqui no snapshot online e nos ajustes salvos do perfil;
// Cão Brian e Bebê Stive com os desbloqueios de sempre
// (Bebê só com 2.900+ conhecidos). Conta, patente, pontos,
// XP e Neon intactos.
// b20270101-44 (dono mandou remover Pinguim, Bob Esponja,
// Bart, Pica-Pau, Marge e Lisa): os seis saem de
// KEPT_CHARACTERS, então ajuste salvo, snapshot de celular
// antigo e sala antiga com um deles caem pro fallback na
// normalização — nunca desenha de novo. Os ids continuam
// nos enums só pra conta/celular antigo não quebrarem.
// Conta, patente, pontos, XP e Neon intactos.
// b20270101-45 (dono mandou remover Gato de Botas,
// Patolino, Mike, Tom e Jerry): os cinco saem de
// KEPT_CHARACTERS, então ajuste salvo, snapshot de celular
// antigo e sala antiga com um deles caem pro fallback na
// normalização — nunca desenha de novo. Os ids continuam
// nos enums só pra conta/celular antigo não quebrarem.
// Conta, patente, pontos, XP e Neon intactos.
// b20270101-46 (dono: "Ajeita o coragem"): só o desenho
// do Coragem no cliente (frente/lado/costas refeitos);
// servidor, conta, patente, pontos, XP e Neon intactos.
// b20270101-47 (dono com print: Coragem ainda bugado):
// só o cliente (trava do sprite e desenho reserva do
// Coragem); servidor, conta, patente, pontos, XP e Neon
// intactos.
// b20270101-48 (dono com print: Coragem bola rosa na
// partida): só o cliente (desenhos do Coragem embutidos
// no código); servidor, conta, patente, pontos, XP e
// Neon intactos.
// b20270101-49: vista por cima da cabeça nos 9
// personagens, só no cliente; servidor intacto (o
// marcador daqui ficou na -48 naquela build).
// b20270101-50 (dono: "(deixaCOMO TAVA)"): vista por
// cima da cabeça desligada no cliente, personagens
// voltam como tavam na -48; servidor, conta, patente,
// pontos, XP e Neon intactos.
// b20270101-51 (dono: "Tira o rei julie"): o Rei Julien
// sai de KEPT_CHARACTERS, então ajuste salvo, snapshot de
// celular antigo e sala antiga com ele caem pro fallback
// na normalização — nunca desenha de novo. O id continua
// nos enums só pra conta/celular antigo não quebrarem.
// Conta, patente, pontos, XP e Neon intactos.
// b20270101-52 e -53 (dono: "Os personagens ta grande
// deixa menor", depois "Deixa meno"): os 8 personagens
// menores na partida em duas rodadas (sprite de 1.3 pra
// 1.0 e depois pra 0.8, sombra/anel/barrinha junto), só
// no cliente. Dono viu a prévia da -53, disse "Pronto" e
// mandou subir pro GitHub num commit só — marcador
// alinhado aqui pra health/buildInfo/rodapé provarem o
// deploy. Conta, patente, pontos, XP e Neon intactos.
// b20270102-1 (dono aprovou a prévia: arena mais pra
// cima, botões fora dela sem mudar o estilo deles e
// chão claro do tema em volta, sem escuro): só o
// cliente (arenaView/fundo em game.ts); marcador
// alinhado aqui pra health/buildInfo/rodapé provarem o
// deploy. Servidor, conta, patente, pontos, XP e Neon
// intactos.
// b20270102-2 (dono: "Ficou muito pequeno" + foto de
// referência): arena larga quase de borda a borda,
// terminando a ~76% da altura, botões embaixo fora
// dela — só o cliente (arenaView/botões em game.ts e
// layout.ts); marcador alinhado aqui pra
// health/buildInfo/rodapé provarem o deploy. Servidor,
// conta, patente, pontos, XP e Neon intactos. Dono
// aprovou essa versão ("Eu quero essa versão") e mandou
// publicar no GitHub num commit só.
const BUILD_MARKER = "b20270102-2";

// Ação durável: mexe em conta, pontos, rank, XP, perfil, HUD
// ou histórico. Com NEON_DATABASE_URL no servidor externo,
// baixa as contas do Neon antes de rodar (servidor novo/
// resetado recupera todo mundo) e sobe o que mudou depois —
// ver server/src/neon.ts. Sem a variável (Muse/local), a
// baixa/subida não fazem nada e a ação roda como sempre. O
// sync da partida e o ping NÃO usam isto: partida nunca
// espera banco externo, ping intacto. O contrato declarado
// é o neonSqlContract de server/src/neon.ts (mesmo nome e
// esquemas da ponte de server/src/privileged.ts, sem
// importar "@space/privileged": o build standalone do
// servidor externo não resolve esse apelido nem tem o
// helper do SDK, e o deploy caía no bun run build).
// Ações duráveis rodam em FILA, uma de cada vez neste
// processo (v222): no deploy novo o banco local nasce vazio
// e a primeira ação baixa as contas do Neon; sem fila, a
// segunda ação (o cliente dispara várias ao abrir: perfil,
// ranking, amigos...) rodava durante a baixa, no banco
// ainda vazio, e respondia "usuário não encontrado" pra
// conta que existe — e a subida dela enxergava um local
// divergente do snapshot da baixa. Com fila, quem chega
// espera a baixa + ação + subida da anterior terminar e só
// então roda, já com as contas no local. Sync da partida e
// ping NÃO passam por aqui: partida continua sem espera.
// b20261231-7: a fila ganhou prioridade e teto. No servidor
// real o Entrar passou de 90s atrás de ações de fundo
// (ranking/perfil/amigos que o cliente dispara ao abrir,
// cada uma esperando baixa+subida do Neon com novas
// tentativas) — o jogador via o aviso verde, a tela tentava
// de novo e empilhava mais chamadas na mesma fila. Agora
// ação de entrada (com fallback: Entrar, perfil salvo) passa
// na frente das de fundo que ainda não começaram, e baixa/
// subida de ação de fundo têm orçamento: estourou, ela roda
// no local/responde e a sincronização continua em segundo
// plano, sem segurar quem tá tentando entrar.
type DurableQueuedRun = {
  run: () => Promise<unknown>;
  priority: boolean;
  resolve: (value: never) => void;
  reject: (error: unknown) => void;
};
const durablePending: DurableQueuedRun[] = [];
let durableRunning = false;
function pumpDurableQueue(): void {
  if (durableRunning) return;
  const item = durablePending.shift();
  if (!item) return;
  durableRunning = true;
  item
    .run()
    .then(
      (value) => item.resolve(value as never),
      (error) => item.reject(error),
    )
    .finally(() => {
      durableRunning = false;
      pumpDurableQueue();
    });
}
function enqueueDurable<T>(
  run: () => Promise<T>,
  priority: boolean,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const item: DurableQueuedRun = {
      run: run as () => Promise<unknown>,
      priority,
      resolve: resolve as (value: never) => void,
      reject,
    };
    if (priority) {
      const firstBackground = durablePending.findIndex(
        (pending) => !pending.priority,
      );
      if (firstBackground < 0) durablePending.push(item);
      else durablePending.splice(firstBackground, 0, item);
    } else {
      durablePending.push(item);
    }
    pumpDurableQueue();
  });
}

// v224 (print do Render às 22:03, depois do deploy da v223:
// ENTRAR danielserra, senha oculta, duas tentativas e o erro
// genérico "O servidor do jogo deu erro agora e não consegui
// terminar" — ou seja, a ação estourou exceção e virou 500,
// em vez de entrar ou de pedir pra esperar). Causas que
// estouravam sem rede de proteção no caminho standalone:
// tabela/coluna nova (owner_repairs, profile_friends,
// profiles.player_id) ausente no banco LOCAL do servidor
// externo (migração que não chegou/aplicou lá) fazia o
// select das marcas e o select de perfis lançarem "no such
// table/column" direto no Entrar; e Neon lento/acordando
// segurava a fila das ações duráveis até a chamada estourar
// o tempo e virar o mesmo erro genérico. Correções:
// (1) autocura do schema local abaixo, antes da baixa;
// (2) marcas de reparo fail-soft (ownerRepairMarks/
// markOwnerRepaired nunca lançam); (3) orçamento de tempo
// pra baixa/subida do Neon nas ações de entrada — estourou
// o orçamento, o dono na janela de hoje restaura no local e
// espelha depois, e os outros recebem server_loading
// recuperável (a tela tenta de novo sozinha em segundos),
// nunca exceção genérica; (4) fallback server_loading se o
// handler da entrada lançar qualquer coisa inesperada.
let localSchemaReady = false;
let localSchemaRetryAt = 0;
async function ensureLocalDurableSchema(ctx: Ctx): Promise<void> {
  if (localSchemaReady || Date.now() < localSchemaRetryAt) return;
  const db = ctx.db<typeof schema>();
  const runRaw = (db as { run?: unknown }).run;
  if (typeof runRaw !== "function") {
    // servidor sem db.run: segue sem autocura (as marcas
    // fail-soft e o fallback seguram a entrada mesmo assim)
    localSchemaRetryAt = Date.now() + 60_000;
    return;
  }
  const statements = [
    "CREATE TABLE IF NOT EXISTS owner_repairs (subject TEXT PRIMARY KEY, repaired_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
    "CREATE TABLE IF NOT EXISTS profile_friends (requester_player_id INTEGER NOT NULL, addressee_player_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (requester_player_id, addressee_player_id))",
    "CREATE TABLE IF NOT EXISTS action_attempts (purpose TEXT NOT NULL, subject TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, window_start INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (purpose, subject))",
    // coluna que já existe lança "duplicate column": é o
    // estado normal, ignorado no catch de cada comando
    "ALTER TABLE profiles ADD COLUMN player_id INTEGER",
    // Ranqueada Bot x Online (v226): colunas novas nascem
    // vazias no standalone e o UPDATE abaixo copia os pontos
    // que a conta já tinha (só onde tá vazio: nunca levanta
    // de volta quem já perdeu ponto no modo bot)
    "ALTER TABLE profiles ADD COLUMN points_bot INTEGER",
    "ALTER TABLE profiles ADD COLUMN wins_bot INTEGER",
    "ALTER TABLE profiles ADD COLUMN losses_bot INTEGER",
    // cópia do hash da senha no registro do ranking
    // (b20261231-6): standalone sem a migração ganha a coluna
    // aqui, vazia, e a passada de cópia preenche
    "ALTER TABLE players ADD COLUMN password_hash TEXT",
    "ALTER TABLE players ADD COLUMN points_bot INTEGER",
    "ALTER TABLE players ADD COLUMN wins_bot INTEGER",
    "ALTER TABLE players ADD COLUMN losses_bot INTEGER",
    "UPDATE profiles SET points_bot = points WHERE points_bot IS NULL",
    "UPDATE profiles SET wins_bot = wins WHERE wins_bot IS NULL",
    "UPDATE profiles SET losses_bot = losses WHERE losses_bot IS NULL",
    "UPDATE players SET points_bot = points WHERE points_bot IS NULL",
    "UPDATE players SET wins_bot = wins WHERE wins_bot IS NULL",
    "UPDATE players SET losses_bot = losses WHERE losses_bot IS NULL",
    "CREATE INDEX IF NOT EXISTS profiles_player_id_idx ON profiles (player_id)",
  ];
  let allOk = true;
  let alterFailed = false;
  for (const statement of statements) {
    try {
      await (runRaw as (q: unknown) => Promise<unknown>).call(
        db,
        sql.raw(statement),
      );
      // índice criado = coluna existe: o ALTER que falhou
      // era só "coluna já existe" com mensagem embrulhada
      // pelo driver, estado normal e não falha de verdade
      if (statement.startsWith("CREATE INDEX")) alterFailed = false;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : String(error);
      if (statement.startsWith("ALTER TABLE")) {
        alterFailed = true;
      } else if (!/duplicate column|already exists/i.test(message)) {
        allOk = false;
        console.warn(
          "Schema local: não consegui preparar tabela/coluna nova agora, seguindo mesmo assim.",
          message,
        );
      }
    }
  }
  if (alterFailed) allOk = false;
  if (allOk) localSchemaReady = true;
  else localSchemaRetryAt = Date.now() + 30_000;
}

// espera uma promessa só até o orçamento: estourou, devolve
// null e a promessa continua em segundo plano (a baixa que
// terminar depois funde as contas pro próximo toque; a
// subida que terminar depois espelha pro Neon igual)
async function withinBudget<T>(
  promise: Promise<T>,
  budgetMs: number,
): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), budgetMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function defineDurableAction<Req extends z.ZodType, Res extends z.ZodType>(spec: {
  request: Req;
  response: Res;
  description?: string;
  handler: (ctx: Ctx, args: z.infer<Req>) => Promise<z.infer<Res>>;
  // ações de entrada (Entrar/perfil salvo): resposta
  // recuperável quando algo inesperado lança ou a baixa do
  // Neon passa do orçamento — server_loading, a tela tenta
  // de novo sozinha em segundos, nunca erro genérico (v224)
  fallback?: (args: z.infer<Req>) => z.infer<Res>;
  // servidor público sem NEON_DATABASE_URL válida
  // (b20261231-9): resposta TERMINAL, diferente do
  // server_loading — esperar/tentar de novo sozinho nunca
  // configura a variável que falta no painel, então a tela
  // para de repetir e mostra o aviso honesto na hora
  misconfiguredFallback?: (args: z.infer<Req>) => z.infer<Res>;
  // com a baixa lenta demais: "proceed" roda no banco local
  // mesmo assim (só o Entrar do dono na janela de hoje, que
  // restaura a conta dele no local e espelha depois);
  // "fallback" responde server_loading sem rodar o handler
  onSlowPull?: (args: z.infer<Req>) => "proceed" | "fallback";
  // persistência confirmada (b20261231-8): resultado que só
  // pode ser respondido como sucesso depois que a subida pro
  // Neon foi confirmada (leitura de volta em neon.ts). Sem
  // confirmação dentro do orçamento, responde
  // persistenceFallback (recuperável: a tela tenta de novo
  // sozinha e a nova tentativa encontra a escrita local e
  // tenta subir outra vez) em vez de "salvo" mentiroso que
  // sumia no reinício/503. Dentro da Muse, sem Neon, a
  // subida desligada conta como confirmada (banco local do
  // espaço é durável); no servidor público sem variável
  // válida, nunca confirma.
  confirmPersistence?: (result: z.infer<Res>, args: z.infer<Req>) => boolean;
  persistenceFallback?: (
    result: z.infer<Res> | null,
    args: z.infer<Req>,
  ) => z.infer<Res>;
  pushBudgetMs?: number;
  priority?: boolean;
}) {
  return defineAction({
    request: spec.request,
    response: spec.response,
    description: spec.description,
    privileged: [neonSqlContract],
    handler(ctx, args) {
      const run = async (): Promise<z.infer<Res>> => {
        // tabela/coluna nova ausente no local não pode
        // derrubar a entrada (v224, ver acima)
        await ensureLocalDurableSchema(ctx).catch(() => undefined);
        // baixa com orçamento nas ações de entrada: Neon
        // lento/acordando não segura o Entrar até estourar
        // o tempo da chamada e virar erro genérico. Nas
        // outras ações duráveis a baixa espera o que precisar
        // (são chamadas de fundo do menu, e rodar no local
        // parcial poderia responder conta/ranking errado)
        let pull: Awaited<ReturnType<typeof neonPull>>;
        if (spec.fallback) {
          const pulled = await withinBudget(neonPull(ctx), 5_000).catch(
            () => null,
          );
          if (pulled === null) {
            if (spec.onSlowPull?.(args) !== "proceed") {
              return spec.fallback(args);
            }
            // dono na janela de hoje: restaura no local agora,
            // a baixa que terminar depois funde sem rebaixar
            // (mergeMirrorRow) e a subida espelha quando der
            pull = { status: "failed", seen: new Map() };
          } else {
            pull = pulled;
          }
        } else {
          // ação de fundo também tem teto de baixa
          // (b20261231-7): Neon lento não segura a fila por
          // minutos atrás dela — estourou, ela roda no local
          // com a baixa marcada falhada (nada é apagado, a
          // próxima ação baixa de novo) e o Entrar, que tem
          // prioridade, não fica preso atrás dela
          const pulled = await withinBudget(neonPull(ctx), 8_000).catch(
            () => null,
          );
          pull = pulled ?? {
            status: "failed" as const,
            seen: new Map<string, Set<string>>(),
          };
        }
        // servidor público sem NEON_DATABASE_URL válida
        // (b20261231-8): banco local dele é efêmero, então
        // conta/progresso/ajuste NÃO nascem nem se confirmam
        // aqui — resposta recuperável sem rodar o handler,
        // em vez de gravar no vazio, responder sucesso e a
        // conta sumir no próximo reinício/503 pedindo código
        // de recuperação de novo. Leitura de fundo (ranking,
        // amigos) segue no local; escrita crítica, não.
        if (
          pull.status === "misconfigured" &&
          (spec.fallback || spec.confirmPersistence)
        ) {
          if (spec.misconfiguredFallback) {
            return spec.misconfiguredFallback(args);
          }
          if (spec.fallback) return spec.fallback(args);
          if (spec.persistenceFallback) {
            return spec.persistenceFallback(null, args);
          }
        }
        // reparo único da conta do dono DEPOIS da baixa do Neon
        // e antes da ação (v216): migração local roda antes da
        // baixa e pegava zero linhas no servidor externo, então
        // a conta pública continuava resetada mesmo com deploy
        // novo. Aqui a linha que veio do Neon é reparada uma
        // vez só e sobe reparada (com a marca) no neonPush
        // abaixo, na mesma ação — ver repairOwnerMirrorRows.
        // v218/v222: se a linha exata dele sumiu de vez, a
        // primeira ação durável na janela curta de
        // reivindicação recria ela sem senha e sobe pro Neon
        // aqui também; o Entrar define a senha uma vez e
        // fecha a janela.
        // reparo/ID já se protegem por dentro; o catch aqui é
        // a segunda trava pra nenhum dos dois derrubar a ação
        await repairOwnerMirrorRows(ctx).catch(() => undefined);
        // ajuste da Ranqueada Contra Bot do dono (2026-12-29):
        // Platina IV, 2.655 pontos, só pra conta exata dele e
        // só no modo bot — online não zera. Também depois da
        // baixa e antes da ação, pra resposta já vir com o
        // valor novo e ele subir pro Neon no neonPush abaixo
        // (ver applyOwnerBotRankAdjustment)
        await applyOwnerBotRankAdjustment(ctx).catch(() => undefined);
        // ajuste da Ranqueada Online do dono (2026-12-29):
        // Bronze I, 1.000 pontos, só pra conta exata dele e
        // só no modo online — a Contra Bot mantém o valor
        // dela. Também depois da baixa e antes da ação, pra
        // resposta já vir com o valor novo e ele subir pro
        // Neon no neonPush abaixo
        // (ver applyOwnerOnlineRankAdjustment)
        await applyOwnerOnlineRankAdjustment(ctx).catch(() => undefined);
        // zero das estatísticas da Ranqueada Online do dono
        // (2026-12-29): vitórias/derrotas do online em 0 só
        // pra conta exata dele — Contra Bot mantém o
        // histórico dela, pontos e XP não mudam. Também
        // depois da baixa e antes da ação, pra resposta já
        // vir zerada e o zero subir pro Neon no neonPush
        // abaixo (ver applyOwnerOnlineStatsReset)
        await applyOwnerOnlineStatsReset(ctx).catch(() => undefined);
        // recuperação da conta do dono (2026-12-29 à noite):
        // só danielserra sumiu no Render (Entrar = "usuário
        // não encontrado", só o registro do ranking sobrou).
        // Recria/restaura só a conta exata dele — Contra Bot
        // Platina IV 2.655, Online Bronze I 1.000 com
        // estatísticas zeradas, verificado, ID 10000001 — e
        // segura esses valores contra cópia velha até ele
        // entrar com a senha dele (hash preservado, ou senha
        // definida uma vez com prova do aparelho dele no
        // enterProfile). Depois dos ajustes acima, é ela que
        // manda no estado final, e sobe pro Neon no push
        // abaixo (ver applyOwnerAccountRecovery)
        await applyOwnerAccountRecovery(ctx).catch(() => undefined);
        // piso do progresso provado do dono (2026-12-31):
        // Platina V, 2.790 pontos na Contra Bot e Nv. 10,
        // depois da recuperação e antes da ação responder —
        // a resposta já vem com a patente/nível dele e o
        // piso sobe pro Neon no push abaixo
        // (ver applyOwnerProgressFloor)
        await applyOwnerProgressFloor(ctx).catch(() => undefined);
        // ID do jogador: conta que já existia (inclusive a do
        // dono) ganha o ID numérico permanente aqui, depois da
        // baixa do Neon e antes da ação responder — migração
        // local sozinha pegaria zero linhas no servidor externo,
        // igual ao reparo acima. Quem já tem ID não muda nunca.
        // Baixa que falhou não atribui ID novo (ensurePlayerIds
        // confere o estado do espelho): ID atribuído no local
        // parcial podia colidir com o de conta que ainda não
        // baixou e trocar o número dos dois.
        await ensurePlayerIds(ctx).catch(() => undefined);
        // cópia do hash da senha pros registros do ranking
        // (b20261231-6): protege as contas que já existem se
        // a linha da conta sumir depois — o Entrar confere a
        // senha digitada na cópia e recria a conta
        await mirrorAccountPasswordHashes(ctx).catch(() => undefined);
        let result: z.infer<Res>;
        try {
          result = await spec.handler(ctx, args);
        } catch (error) {
          // entrada nunca estoura exceção genérica (v224):
          // qualquer falha inesperada no handler vira
          // server_loading recuperável e a tela tenta de
          // novo sozinha — se a escrita parcial já definiu a
          // senha/marca, a nova tentativa entra com ela
          if (!spec.fallback) throw error;
          console.warn(
            "Entrada falhou de um jeito inesperado, respondendo server_loading pra tela tentar de novo.",
            error instanceof Error ? error.message : error,
          );
          return spec.fallback(args);
        }
        // subida com o snapshot DESTA baixa: exclusão pelo
        // espelho só do que o jogador apagou durante a ação
        // (e conta nunca é apagada — ver neon.ts v222).
        // Nas ações de entrada a subida tem orçamento: Neon
        // lento não segura a resposta do Entrar (a subida
        // continua em segundo plano e a próxima ação tenta
        // de novo o que faltar) e falha de subida nunca
        // derruba quem já entrou
        // Subida conferida (2026-12-31, bug da patente que
        // voltava com HTTP 503): se o Neon recusou/não
        // respondeu, tenta UMA vez mais antes de responder —
        // responder "salvo" com o progresso só no banco local
        // do servidor é o que fazia Platina V/Nv. 10 voltarem
        // pra Platina IV/Nv. 9 quando a instância caía. A
        // conferência de leitura dentro do neonPush garante
        // que linha mantida pela fusão de lá continua suja e
        // sobe de novo na próxima ação.
        const pushWithRetry = async () => {
          const first = await neonPush(ctx, pull).catch(() => null);
          if (!first) return null;
          if (first.ok || first.disabled) return first;
          await new Promise((r) => setTimeout(r, 700));
          return neonPush(ctx, pull).catch(() => null);
        };
        const push = pushWithRetry();
        const needsConfirmation =
          spec.confirmPersistence?.(result, args) === true;
        // baixa já falhou/lenta: Neon tá fora ou acordando,
        // a subida espelha em segundo plano sem segurar a
        // resposta de quem já entrou — MENOS quando o sucesso
        // precisa de persistência confirmada (b20261231-8):
        // aí a resposta espera a confirmação dentro do
        // orçamento e, sem ela, volta recuperável
        let pushResult: Awaited<ReturnType<typeof pushWithRetry>> = null;
        if (needsConfirmation) {
          pushResult = await withinBudget(
            push,
            spec.pushBudgetMs ?? (spec.fallback ? 12_000 : 9_000),
          );
        } else if (spec.fallback) {
          // 9s (era 4s): conta recriada/senha definida no
          // Entrar precisa CHEGAR no Neon antes da resposta —
          // responder com a subida ainda em segundo plano e a
          // instância cair/redeployar em seguida era o caminho
          // pra conta "sumir" de novo no próximo deploy
          await withinBudget(push, pull.status === "failed" ? 1_500 : 9_000);
        } else {
          // ação de fundo: subida com teto (b20261231-7) —
          // Neon lento/falhando com novas tentativas por
          // tabela segurava a fila inteira e o Entrar atrás
          // dela estourava o tempo da chamada. A subida
          // continua em segundo plano (com nova tentativa
          // agendada em neon.ts) e a próxima ação tenta de
          // novo o que faltar
          await withinBudget(push, spec.pushBudgetMs ?? 4_000);
        }
        if (needsConfirmation && pushResult?.ok !== true) {
          // sucesso ainda NÃO está no banco durável: não
          // confirma pra tela. A escrita local fica, a subida
          // continua em segundo plano com novas tentativas e
          // a nova tentativa da tela encontra tudo aqui e só
          // recebe sucesso quando o Neon confirmar — era o
          // sucesso sem confirmação que sumia no 503
          console.warn(
            "Persistência ainda não confirmada no Neon; respondendo de forma recuperável pra tela tentar de novo.",
            pushResult?.failedTables?.join(",") ?? "timeout",
          );
          if (spec.persistenceFallback) {
            return spec.persistenceFallback(result, args);
          }
          if (spec.fallback) return spec.fallback(args);
        }
        return result;
      };
      // entrada (fallback) na frente das ações de fundo que
      // ainda não começaram (b20261231-7)
      return enqueueDurable(
        run,
        spec.fallback !== undefined || spec.priority === true,
      );
    },
  });
}

const WIN_SCORE = 4; // partida é primeiro a 4 rodadas
const COUNTDOWN_MS = 3400;
const ROUND_END_MS = 1900;
// jogador sem sync há mais que isso é considerado fora da sala
const STALE_MS = 20_000;
const ROOM_TTL_MS = 2 * 60 * 60 * 1000;

// Pontos de rank estilo Free Fire (mesmos limites no cliente, que
// mostra a patente no menu mesmo sem internet): jogador começa
// com 1.000 pontos. Bronze I–III 1.000–1.399 (III a partir de
// 1.300) · Prata I–III 1.400–1.724 · Ouro I–IV 1.725–2.224 ·
// Platina I–V 2.225–2.899 · Diamante I–V 2.900–3.499 ·
// Mestre 3.500+.
export const START_POINTS = 1000;
const RANK_DIVISIONS: [number, string][] = [
  [3500, "Mestre"],
  [3380, "Diamante V"], [3260, "Diamante IV"], [3140, "Diamante III"],
  [3020, "Diamante II"], [2900, "Diamante I"],
  [2765, "Platina V"], [2630, "Platina IV"], [2495, "Platina III"],
  [2360, "Platina II"], [2225, "Platina I"],
  [2100, "Ouro IV"], [1975, "Ouro III"], [1850, "Ouro II"], [1725, "Ouro I"],
  [1616, "Prata III"], [1508, "Prata II"], [1400, "Prata I"],
  [1300, "Bronze III"], [1150, "Bronze II"], [1000, "Bronze I"],
];

// conversão dos troféus antigos pra pontos, sem rebaixar ninguém:
// cada limite antigo de patente vira o começo da mesma patente
// nova (0→1.000, 2→1.400, 5→1.725, 10→2.225, 20→2.900,
// 35→3.500) e o meio do caminho interpola dentro da faixa. A
// migração converte as linhas guardadas; esta função cobre
// qualquer total antigo que ainda chegue (celular desatualizado,
// linha não convertida): abaixo de 1.000 só pode ser troféu
// antigo, porque pontos de verdade nunca ficam abaixo de 1.000.
const OLD_TROPHY_LIMITS: [number, number][] = [
  [0, 1000], [2, 1400], [5, 1725], [10, 2225], [20, 2900], [35, 3500],
];
export function normalizePoints(value: number): number {
  if (!Number.isFinite(value)) return START_POINTS;
  const v = Math.floor(value);
  if (v >= START_POINTS) return v;
  const t = Math.max(0, v);
  for (let i = 0; i < OLD_TROPHY_LIMITS.length - 1; i++) {
    const [t0, p0] = OLD_TROPHY_LIMITS[i] ?? [0, START_POINTS];
    const [t1, p1] = OLD_TROPHY_LIMITS[i + 1] ?? [t0, p0];
    if (t < t1) return Math.floor(p0 + ((t - t0) / (t1 - t0)) * (p1 - p0));
  }
  return 3500 + (t - 35) * 20;
}

// Dois tipos de ranqueada, pontos e tops separados (v226):
// "online" = pessoas reais (colunas points/wins/losses de
// sempre), "bot" = contra a IA (points_bot/wins_bot/
// losses_bot). XP/nível são da conta inteira. Linha antiga
// sem points_bot (Neon/standalone antes da separação) copia
// os pontos que já tinha: a patente atual vale nos dois
// modos e ninguém reseta.
export type RankedKind = "online" | "bot";
type ModeProgressRow = {
  points: number;
  pointsBot?: number | null;
  wins: number;
  losses: number;
  winsBot?: number | null;
  lossesBot?: number | null;
};
function pointsOf(row: ModeProgressRow, kind: RankedKind): number {
  if (kind === "bot") {
    const bot = row.pointsBot;
    return bot !== null && bot !== undefined && bot > 0
      ? normalizePoints(bot)
      : normalizePoints(row.points);
  }
  return normalizePoints(row.points);
}
function winsOf(row: ModeProgressRow, kind: RankedKind): number {
  const v = kind === "bot" ? (row.winsBot ?? row.wins) : row.wins;
  return Math.max(0, Math.floor(v) || 0);
}
function lossesOf(row: ModeProgressRow, kind: RankedKind): number {
  const v = kind === "bot" ? (row.lossesBot ?? row.losses) : row.losses;
  return Math.max(0, Math.floor(v) || 0);
}

export function rankName(rawPoints: number): string {
  const points = normalizePoints(rawPoints);
  for (const [min, label] of RANK_DIVISIONS) {
    if (points >= min) return label;
  }
  return "Bronze I";
}

// Ganho/perda de UMA partida conforme a patente (mesmos valores do
// cliente): Bronze +100/−10, Prata +85/−15, Ouro +70/−20,
// Platina +45/−25, Diamante +30/−25, Mestre +20/−25.
const RANK_STEPS: [number, number, number][] = [
  [3500, 20, 25],
  [2900, 30, 25],
  [2225, 45, 25],
  [1725, 70, 20],
  [1400, 85, 15],
  [1000, 100, 10],
];
function rankStep(rawPoints: number): { win: number; loss: number } {
  const points = normalizePoints(rawPoints);
  for (const [min, win, loss] of RANK_STEPS) {
    if (points >= min) return { win, loss };
  }
  return { win: 100, loss: 10 };
}

// Anti-hacker de pontos: o total que o celular manda nunca é aceito
// direto. Comparado com o total que o servidor já conhece (`prev`),
// ele só pode subir o ganho de uma partida da patente atual — ou
// até `trustedCeiling`, um total que o próprio servidor já provou
// (ex.: os pontos do perfil aberto) — e só pode descer a perda de
// uma partida. Salto maior que isso é impossível numa partida só:
// subida exagerada é cortada no teto, e queda exagerada (aparelho
// desatualizado sincronizando total velho, ou tentativa de zerar
// alguém) é ignorada e vale o total do servidor. Quem jogou
// legítimo com o total local maior (ex.: ganhou partidas antes de
// criar o perfil) não perde nada: o servidor vai aceitando um ganho
// por vez nos próximos syncs até alcançar o total dele.
function clampPointsDelta(
  prev: number,
  submitted: number,
  trustedCeiling = prev,
): number {
  const base = normalizePoints(prev);
  const total = normalizePoints(submitted);
  const { win, loss } = rankStep(base);
  const ceiling = Math.max(base + win, normalizePoints(trustedCeiling));
  if (total > ceiling) return ceiling;
  if (total < base - loss) return base;
  return Math.max(START_POINTS, total);
}

// prêmio de patente que o servidor reconhece pros pontos dele:
// Diamante (2.900+) arma azul, Mestre (3.500+) dourado com coroa
function rewardTierForPoints(rawPoints: number): number {
  const points = normalizePoints(rawPoints);
  return points >= 3500 ? 2 : points >= 2900 ? 1 : 0;
}

// ---------- limite de tentativas (anti força bruta / spam) ----------
// Perfildor por ação e por quem tenta, guardado no servidor na
// tabela tipada action_attempts: dentro da janela, no máximo
// `limit` vezes. Janela vencida zera. Corrida entre duas
// chamadas ao mesmo tempo pode deixar passar uma a mais — o
// objetivo é barrar abuso em massa, não contar exato.
type AttemptPurpose = schema.AttemptPurpose;

function attemptWhere(purpose: AttemptPurpose, subject: string) {
  return and(
    eq(schema.actionAttempts.purpose, purpose),
    eq(schema.actionAttempts.subject, subject),
  );
}

async function hitRateLimit(
  ctx: Ctx,
  purpose: AttemptPurpose,
  subject: string,
  limit: number,
  windowMs: number,
  now: number,
): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.actionAttempts)
    .where(attemptWhere(purpose, subject))
    .limit(1);
  const row = rows[0] ?? null;
  if (!row) {
    await db
      .insert(schema.actionAttempts)
      .values({ purpose, subject, count: 1, windowStart: now, updatedAt: now })
      .onConflictDoNothing();
    return true;
  }
  if (now - row.windowStart >= windowMs) {
    await db
      .update(schema.actionAttempts)
      .set({ count: 1, windowStart: now, updatedAt: now })
      .where(attemptWhere(purpose, subject));
    return true;
  }
  if (row.count >= limit) return false;
  await db
    .update(schema.actionAttempts)
    .set({ count: row.count + 1, updatedAt: now })
    .where(attemptWhere(purpose, subject));
  return true;
}

// Só confere se o limite já estourou, sem contar a tentativa:
// criar perfil que falha na validação (nome parecido com o de
// outro jogador) não pode travar o jogador por 1 hora — ele
// corrige o campo e tenta de novo na hora. Quem perfil é só o
// perfil criado de verdade (hitRateLimit na hora de gravar),
// que é o abuso que o limite barra: criar perfil atrás de perfil.
async function peekRateLimit(
  ctx: Ctx,
  purpose: AttemptPurpose,
  subject: string,
  limit: number,
  windowMs: number,
  now: number,
): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.actionAttempts)
    .where(attemptWhere(purpose, subject))
    .limit(1);
  const row = rows[0] ?? null;
  if (!row) return true;
  if (now - row.windowStart >= windowMs) return true;
  return row.count < limit;
}

// Zera o contador de tentativas (entrar com a senha certa
// limpa as senhas erradas de antes: quem provou que sabe a
// senha não fica travado pelo contador, e a próxima janela
// de força bruta começa do zero). Falha aqui nunca derruba
// quem já entrou — o contador é proteção, não a conta.
async function clearRateLimit(
  ctx: Ctx,
  purpose: AttemptPurpose,
  subject: string,
): Promise<void> {
  try {
    const db = ctx.db<typeof schema>();
    await db
      .delete(schema.actionAttempts)
      .where(attemptWhere(purpose, subject));
  } catch {
    // segue: entrar certo vale mesmo se o contador não zerou
  }
}

// Ganho de pontos aceito no máximo uma vez a cada intervalo: uma
// partida ranqueada de verdade (primeiro a 4 rodadas, com contagem)
// demora bem mais que isso, então ganho atrás de ganho em segundos
// é chamada repetida tentando subir na mão. O sync legítimo que
// chegar cedo demais só não sobe ainda — o próximo (menu sincroniza
// sozinho) aceita, sem o jogador perder o ganho.
const POINTS_GAIN_INTERVAL_MS = 20_000;
async function pointsGainAllowed(
  ctx: Ctx,
  purpose: "points_up_profile" | "points_up_profile_total",
  subject: string,
  now: number,
): Promise<boolean> {
  return hitRateLimit(ctx, purpose, subject, 1, POINTS_GAIN_INTERVAL_MS, now);
}

// jogador visto nos últimos 3 minutos conta como online agora
const ONLINE_WINDOW_MS = 3 * 60 * 1000;
const LEADERBOARD_SIZE = 50;
// top global na ordem dos melhores ranks, igual temporada de jogo
// ranqueado: todo jogador de verdade aparece (sem exigir Diamante),
// patente maior e mais pontos na frente. Robô rival nunca entra.

// países do perfil (código de 2 letras): o jogador escolhe na
// tela do perfil, padrão Brasil (Ranqueada BR); a lista é a
// mesma do cliente (COUNTRIES em client/src/App.tsx)
const COUNTRY_CODES = new Set([
  "BR", "PT", "AO", "MZ", "CV", "GW", "ST", "TL",
  "AR", "BO", "CL", "CO", "CR", "CU", "DO", "EC", "SV", "GT",
  "HN", "MX", "NI", "PA", "PY", "PE", "PR", "UY", "VE",
  "ES", "US", "CA", "FR", "DE", "IT", "GB", "IE", "NL", "BE",
  "CH", "AT", "SE", "NO", "DK", "FI", "PL", "RU", "UA", "TR",
  "JP", "KR", "CN", "IN", "AU", "NZ", "ZA", "NG", "EG", "MA",
  "DZ", "TN", "IL", "AE", "SA", "QA", "KW",
]);
const countrySchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((c) => COUNTRY_CODES.has(c), "País não reconhecido.");

// Nível público a partir do XP (mesma curva do cliente,
// profileLevel em App.tsx): do 1 pro 2 são 100 de XP, depois
// +20 por nível. Só o nível sai pra outro jogador; o XP em
// si fica no servidor e só o dono da conta vê o dele.
function levelOfXp(rawXp: number): number {
  const xp = Math.max(0, Math.floor(rawXp) || 0);
  let level = 1;
  let floor = 0;
  let need = 100;
  while (xp >= floor + need) {
    floor += need;
    level += 1;
    need = 100 + (level - 1) * 20;
  }
  return level;
}

const leaderboardSchema = z.object({
  players: z.array(
    z.object({
      name: z.string(),
      points: z.number(),
      rank: z.string(),
      me: z.boolean(),
      // selo de verificado de influenciador: só o perfil do dono
      // do jogo (o nick do dono) tem; nome parecido nunca tem
      verified: z.boolean(),
      // histórico do online + país + nível: tocar no jogador
      // no Top Regional abre o perfil dele (adversário vê
      // partidas jogadas, vitórias e derrotas). XP de outro
      // jogador não sai do servidor (v221, pedido do dono):
      // só o Nv. público, o XP é só do dono da conta
      wins: z.number(),
      losses: z.number(),
      country: z.string(),
      level: z.number(),
      // ID numérico público do jogador (v220): tocar nele no
      // Top Regional abre o perfil com o ID dele e copiar.
      // Null só pra registro antigo do ranking ainda sem
      // conta/perfil (ID é da conta, ensurePlayerIds atribui).
      playerId: z.number().nullable(),
      // foto de perfil pública do jogador (null = sem foto,
      // vale o emblema/visual como antes)
      avatarUrl: z.string().nullable(),
    }),
  ),
  // posição de quem pediu no top global (null só se ele ainda não
  // entrou no ranking com um nome)
  myPosition: z.number().nullable(),
  totalPlayers: z.number(),
  onlineNow: z.number(),
  // true quando o sync foi recusado porque o nome mandado é o nome
  // de umo perfil (ou o nome dela cortado) e veio sem o perfil
  // aberta provando: nenhum jogador novo foi criado com esse nome
  nameReserved: z.boolean(),
  // XP do nível do perfil de quem pediu (null se ele ainda não
  // tem registro/perfil no servidor): o nível sai dele no menu
  myXp: z.number().nullable(),
  // histórico do online de quem pediu, pro perfil: vitórias,
  // derrotas (abandono perfil) e país; null sem registro/perfil.
  // Partidas jogadas no online = myWins + myLosses.
  myWins: z.number().nullable(),
  myLosses: z.number().nullable(),
  // true só pra conta exata do dono depois do zero das
  // estatísticas online pedido por ele (2026-12-29): o
  // histórico do online dele foi zerado no servidor e o
  // celular adota myWins/myLosses como vieram, sem o
  // "só sobe" do cache local segurar as vitórias antigas
  // na tela (era isso que mantinha 7V no Render). Contra
  // Bot não entra aqui: histórico dela segue só subindo.
  myOnlineStatsReset: z.boolean().optional(),
  // top que esta tabela mostra: "online" (pessoas reais) ou
  // "bot" (contra a IA) — pontos e tops separados por modo
  mode: z.enum(["online", "bot"]).optional(),
  // meus pontos/histórico do OUTRO modo também, pra tela
  // mostrar os dois sem outra chamada
  myPoints: z.number().nullable().optional(),
  myPointsBot: z.number().nullable().optional(),
  myWinsBot: z.number().nullable().optional(),
  myLossesBot: z.number().nullable().optional(),
  myCountry: z.string().nullable(),
  // foto de perfil pública de quem pediu (null = sem foto)
  myAvatarUrl: z.string().nullable(),
});
type Leaderboard = z.infer<typeof leaderboardSchema>;

// Foto de perfil pública: o JPEG quadrado mora em ctx.blobs e
// o perfil guarda só a chave (avatar_blob_key). A URL que o
// celular mostra sai daqui; chave vazia ou blob sumido = sem
// foto (null) e o jogo volta pro visual equipado/emblema.
// URL da foto guardada por 60s: o sync da partida pede a foto
// dos dois a cada resposta (20x/s) e gerar URL nova toda vez era
// trabalho repetido somando no ping. Trocar de foto gera chave
// nova, então o cache nunca mostra foto velha.
const avatarUrlCache = new Map<string, { url: string | null; at: number }>();
async function avatarUrlOf(
  ctx: Ctx,
  blobKey: string | null | undefined,
): Promise<string | null> {
  if (!blobKey) return null;
  const cached = avatarUrlCache.get(blobKey);
  if (cached && Date.now() - cached.at < 60_000) return cached.url;
  try {
    const url = await ctx.blobs.getUrl(blobKey);
    if (avatarUrlCache.size > 2000) avatarUrlCache.clear();
    avatarUrlCache.set(blobKey, { url, at: Date.now() });
    return url;
  } catch {
    return null;
  }
}

// Foto de perfil que o celular manda: JPEG quadrado já
// comprimido no aparelho (256×256). O servidor confere o
// formato de verdade (assinatura JPEG + dimensões no cabeçalho)
// e o tamanho antes de guardar — nada de arquivo disfarçado
// nem foto gigante pesando no ranking/partida de todo mundo.
const AVATAR_MAX_BYTES = 150_000;
function decodeAvatarJpeg(base64: string): Uint8Array | null {
  let binary: string;
  try {
    binary = atob(base64);
  } catch {
    return null;
  }
  if (binary.length < 1024 || binary.length > AVATAR_MAX_BYTES) return null;
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  // assinatura JPEG: FF D8 FF ... FF D9
  if (
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes[2] !== 0xff ||
    bytes[bytes.length - 2] !== 0xff ||
    bytes[bytes.length - 1] !== 0xd9
  ) {
    return null;
  }
  // dimensões no marcador SOF0/SOF2: quadrada, até 512×512
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1] ?? 0;
    if (marker === 0xc0 || marker === 0xc2) {
      const height = ((bytes[i + 5] ?? 0) << 8) | (bytes[i + 6] ?? 0);
      const width = ((bytes[i + 7] ?? 0) << 8) | (bytes[i + 8] ?? 0);
      if (width < 64 || width > 512 || width !== height) return null;
      return bytes;
    }
    const len = ((bytes[i + 2] ?? 0) << 8) | (bytes[i + 3] ?? 0);
    if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}

async function buildLeaderboard(
  ctx: Ctx,
  token: string,
  now: number,
  nameReserved = false,
  expectedName?: string,
  mode: RankedKind = "online",
): Promise<Leaderboard> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.players);
  const profileRows = await db.select().from(schema.profiles);
  // Nome oficial de um registro: se ele ficou com um nome cortado
  // (faltando as últimas letras do nome completo, ex.: "danielser"
  // em vez de "jogadorx"), ele é o mesmo jogador do nome
  // completo e entra no grupo dele — nunca como um segundo jogador
  // no ranking, pra nenhum usuário. Vale pro nome completo de uma
  // perfil e pro de um registro mais longo já no ranking; o nome de
  // perfil é oficial e para a subida (não funde num nome maior).
  const candidateNames = [
    ...profileRows.map((a) => a.name),
    ...rows.map((r) => r.name),
  ];
  function canonicalName(rowName: string): { name: string; exact: boolean } {
    let current = rowName;
    for (let step = 0; step < 8; step++) {
      if (profileRows.some((a) => nameKey(a.name) === nameKey(current))) break;
      const next = candidateNames
        .filter((c) => isTruncatedVariant(current, c))
        .sort(
          (a, b) =>
            a.length - b.length || nameKey(a).localeCompare(nameKey(b)),
        )[0];
      if (!next) break;
      current = next;
    }
    return { name: current, exact: nameKey(current) === nameKey(rowName) };
  }
  // Um jogador = um nome: maiúscula/minúscula não cria jogador novo.
  // O mesmo jogador em outro aparelho (ou outro navegador) tem outro
  // token e pode ter deixado registro repetido; aqui os registros do
  // mesmo nome viram um só, com a maior patente/pontos dele — mas só
  // entre registros do nome completo. Registro com o nome cortado é
  // resto antigo: se já existe o registro do nome completo, o
  // cortado não manda nos pontos (senão o total velho dele
  // mascarava derrota/abandono: o jogador perdia ponto no registro
  // certo e o ranking continuava mostrando o total de antes).
  // Cortado só perfil enquanto não há nenhum registro completo.
  type Entry = {
    name: string;
    // o nome mostrado veio de um registro com o nome completo (não
    // do registro cortado): o completo sempre ganha a exibição
    exactName: boolean;
    points: number;
    // maior total entre os registros do nome completo (null = só
    // tem registro cortado por enquanto)
    exactPoints: number | null;
    // quando ele chegou no total atual (desempate: quem chegou antes)
    reachedAt: number;
    lastSeen: number;
    me: boolean;
    wins: number;
    losses: number;
    xp: number;
    country: string;
  };
  const byName = new Map<string, Entry>();
  for (const p of rows) {
    const canonical = canonicalName(p.name);
    const key = nameKey(canonical.name);
    const rowPoints = pointsOf(p, mode);
    const cur = byName.get(key);
    if (!cur) {
      byName.set(key, {
        name: canonical.name,
        exactName: canonical.exact,
        points: rowPoints,
        exactPoints: canonical.exact ? rowPoints : null,
        reachedAt: p.updatedAt,
        lastSeen: p.updatedAt,
        me: p.token === token,
        wins: winsOf(p, mode),
        losses: lossesOf(p, mode),
        xp: p.xp,
        country: p.country,
      });
      continue;
    }
    cur.me = cur.me || p.token === token;
    cur.lastSeen = Math.max(cur.lastSeen, p.updatedAt);
    cur.wins = Math.max(cur.wins, winsOf(p, mode));
    cur.losses = Math.max(cur.losses, lossesOf(p, mode));
    cur.xp = Math.max(cur.xp, p.xp);
    if (canonical.exact) cur.country = p.country;
    if (canonical.exact) {
      if (!cur.exactName) {
        cur.name = canonical.name;
        cur.exactName = true;
      }
      if (cur.exactPoints === null || rowPoints > cur.exactPoints) {
        cur.exactPoints = rowPoints;
        cur.points = rowPoints;
        cur.reachedAt = p.updatedAt;
      } else if (rowPoints === cur.exactPoints) {
        cur.reachedAt = Math.min(cur.reachedAt, p.updatedAt);
      }
    } else if (cur.exactPoints === null) {
      // só registro cortado até agora: vale o maior deles
      if (rowPoints > cur.points) {
        cur.points = rowPoints;
        cur.reachedAt = p.updatedAt;
      } else if (rowPoints === cur.points) {
        cur.reachedAt = Math.min(cur.reachedAt, p.updatedAt);
      }
    }
  }
  // ordem de melhores ranks: mais pontos (patente maior) na frente;
  // empatou, quem chegou naquele total primeiro fica na frente
  const entries = [...byName.values()].sort(
    (a, b) => b.points - a.points || a.reachedAt - b.reachedAt,
  );
  // quem pediu é a conta aberta (expectedName): o registro do
  // aparelho com nome de OUTRA conta (troca de conta no mesmo
  // celular) não é "eu" e o XP/histórico dele não vaza pra cá
  if (expectedName) {
    for (const e of entries) {
      e.me = nameKey(e.name) === nameKey(expectedName);
    }
  }
  const myIndex = entries.findIndex((e) => e.me);
  // selo de verificado sai do perfil marcada no servidor, nunca do
  // nome digitado: só o nome exato do perfil verificado ganha selo
  const verifiedNames = new Set(
    profileRows.filter((a) => a.verified === 1).map((a) => nameKey(a.name)),
  );
  // XP de quem pediu: o maior entre os registros DO NOME dele
  // e o perfil dele (jogou em outro celular, o XP do perfil
  // manda). Registro deste aparelho com nome de outra conta
  // nunca entra: trocar de conta não herda nível de ninguém.
  const myEntry = myIndex >= 0 ? entries[myIndex] : undefined;
  const myXp = myEntry
    ? Math.max(
        0,
        ...rows
          .filter(
            (r) =>
              nameKey(canonicalName(r.name).name) === nameKey(myEntry.name),
          )
          .map((r) => r.xp),
        ...profileRows
          .filter((a) => nameKey(a.name) === nameKey(myEntry.name))
          .map((a) => a.xp),
      )
    : null;
  // vitórias/derrotas/país de quem pediu: vale o maior histórico
  // conhecido entre os registros dele e o perfil dele (o perfil
  // manda quando existe, igual ao XP); país sai do perfil, senão
  // do registro deste aparelho
  const myRows = myEntry
    ? rows.filter(
        (r) =>
          nameKey(canonicalName(r.name).name) === nameKey(myEntry.name),
      )
    : [];
  const myProfiles = myEntry
    ? profileRows.filter((a) => nameKey(a.name) === nameKey(myEntry.name))
    : [];
  const myWins = myEntry
    ? Math.max(
        0,
        ...myRows.map((r) => winsOf(r, mode)),
        ...myProfiles.map((a) => winsOf(a, mode)),
      )
    : null;
  const myLosses = myEntry
    ? Math.max(
        0,
        ...myRows.map((r) => lossesOf(r, mode)),
        ...myProfiles.map((a) => lossesOf(a, mode)),
      )
    : null;
  // meus pontos dos dois modos (perfil manda, registro ajuda):
  // a tela do Top e o perfil mostram Bot e Online separados
  const myPointsOf = (kind: RankedKind): number | null =>
    myEntry
      ? Math.max(
          START_POINTS,
          ...myRows.map((r) => pointsOf(r, kind)),
          ...myProfiles.map((a) => pointsOf(a, kind)),
        )
      : null;
  const myRecordOf = (
    kind: RankedKind,
  ): { wins: number; losses: number } | null =>
    myEntry
      ? {
          wins: Math.max(
            0,
            ...myRows.map((r) => winsOf(r, kind)),
            ...myProfiles.map((a) => winsOf(a, kind)),
          ),
          losses: Math.max(
            0,
            ...myRows.map((r) => lossesOf(r, kind)),
            ...myProfiles.map((a) => lossesOf(a, kind)),
          ),
        }
      : null;
  const myCountry = myEntry
    ? (myProfiles[0]?.country ??
      myRows.find((r) => r.token === token)?.country ??
      myRows[0]?.country ??
      "BR")
    : null;
  // perfil do jogador manda no histórico/país do perfil dele
  for (const e of entries) {
    const mine = profileRows.filter(
      (a) => nameKey(a.name) === nameKey(e.name),
    );
    if (mine.length > 0) {
      e.wins = Math.max(e.wins, ...mine.map((a) => winsOf(a, mode)));
      e.losses = Math.max(e.losses, ...mine.map((a) => lossesOf(a, mode)));
      e.xp = Math.max(e.xp, ...mine.map((a) => a.xp));
      e.country = mine[0]?.country ?? e.country;
    }
  }
  // ID público sai do perfil do nome (perfil repetido do
  // mesmo nome compartilha o mesmo ID; vale o menor válido)
  const playerIdByName = new Map<string, number>();
  for (const a of profileRows) {
    if (a.playerId !== null && a.playerId > 0) {
      const key = nameKey(a.name);
      const cur = playerIdByName.get(key);
      if (cur === undefined || a.playerId < cur) {
        playerIdByName.set(key, a.playerId);
      }
    }
  }
  // foto de perfil pública sai do perfil do nome (perfil repetida
  // do mesmo nome: vale a primeira com foto)
  const avatarKeyByName = new Map<string, string>();
  for (const a of profileRows) {
    if (a.avatarBlobKey && !avatarKeyByName.has(nameKey(a.name))) {
      avatarKeyByName.set(nameKey(a.name), a.avatarBlobKey);
    }
  }
  // zero das estatísticas online do dono (2026-12-29):
  // enquanto ele não termina uma ranqueada online depois do
  // zero, o histórico do online dele nesta tabela é 0 — o
  // "vale o maior" acima pegava as 7 vitórias do registro
  // antigo com o nome cortado ("danielser", mesmo jogador
  // no grupo dele) e a tabela ressuscitava o histórico
  // zerado em toda resposta, mesmo com perfil/registro do
  // nome exato já em 0. Só o online da conta exata dele:
  // Contra Bot (wins_bot/losses_bot) e todo mundo mais
  // seguem como estavam. O aviso myOnlineStatsReset vai
  // sempre que a marca existe (mesmo depois de ele jogar):
  // é ele que faz o celular adotar o histórico do servidor
  // sem o cache local segurar as vitórias antigas.
  const ownerStatsMarks = await ownerRepairMarks(ctx);
  const ownerStatsResetMarked = ownerStatsMarks.has(
    OWNER_ONLINE_STATS_RESET_MARK,
  );
  const ownerStatsResetHold =
    ownerStatsResetMarked &&
    !ownerStatsMarks.has(OWNER_ONLINE_STATS_RESET_DONE_MARK);
  const myOnlineStatsReset =
    ownerStatsResetMarked &&
    myEntry !== undefined &&
    isOwnerProfileName(myEntry.name);
  if (ownerStatsResetHold && mode === "online") {
    for (const e of entries) {
      if (isOwnerProfileName(e.name)) {
        e.wins = 0;
        e.losses = 0;
      }
    }
  }
  return {
    players: await Promise.all(
      entries.slice(0, LEADERBOARD_SIZE).map(async (e) => ({
        name: e.name,
        points: e.points,
        rank: rankName(e.points),
        me: e.me,
        verified: verifiedNames.has(nameKey(e.name)),
        wins: e.wins,
        losses: e.losses,
        country: e.country,
        level: levelOfXp(e.xp),
        playerId: playerIdByName.get(nameKey(e.name)) ?? null,
        avatarUrl: await avatarUrlOf(
          ctx,
          avatarKeyByName.get(nameKey(e.name)),
        ),
      })),
    ),
    myPosition: myIndex >= 0 ? myIndex + 1 : null,
    totalPlayers: entries.length,
    onlineNow: entries.filter((e) => now - e.lastSeen < ONLINE_WINDOW_MS).length,
    nameReserved,
    myXp,
    // myWins/myLosses são do modo desta tabela; os do outro
    // modo vão junto pra tela não misturar os históricos.
    // Na trava do zero do dono, o online dele é 0 aqui
    // também (ver acima), sem mexer no histórico da Bot.
    myWins:
      ownerStatsResetHold && myOnlineStatsReset
        ? 0
        : (myRecordOf("online")?.wins ?? myWins),
    myLosses:
      ownerStatsResetHold && myOnlineStatsReset
        ? 0
        : (myRecordOf("online")?.losses ?? myLosses),
    myOnlineStatsReset,
    mode,
    myPoints: myPointsOf("online"),
    myPointsBot: myPointsOf("bot"),
    myWinsBot: myRecordOf("bot")?.wins ?? null,
    myLossesBot: myRecordOf("bot")?.losses ?? null,
    myCountry,
    myAvatarUrl: myEntry
      ? await avatarUrlOf(ctx, avatarKeyByName.get(nameKey(myEntry.name)))
      : null,
  };
}

const weaponSchema = z.enum(["fuzil", "escopeta", "p40", "mp5", "p90", "thompson"]);
type WeaponId = z.infer<typeof weaponSchema>;
// id antigo "faroeste" (arena que saiu na v208) ainda é
// aceito na entrada e vira "porto-pirata", que ocupou o
// lugar dela: celular com versão antiga, sala salva ou
// ajuste salvo no perfil não quebra nem perde a escolha.
// O id "classica" é a Base no Deserto (a antiga Arena Neon
// saiu a pedido do dono e ela ocupou o lugar na roda, com o
// mesmo id pra sala/ajuste salvo não quebrar)
const arenaSchema = z
  .enum(["classica", "ferro-velho", "pos-apocalipse", "porto-pirata", "faroeste"])
  .transform((v) => (v === "faroeste" ? ("porto-pirata" as const) : v));
type ArenaId = z.infer<typeof arenaSchema>;
function normalizeArenaId(value: string): ArenaId {
  return value === "faroeste" || value === "porto-pirata"
    ? "porto-pirata"
    : value === "ferro-velho" || value === "pos-apocalipse"
      ? value
      : "classica";
}
// A arena MUDA A CADA RODADA, rodando pelas 4: a arena guardada na
// sala (a escolhida por quem criou / por quem esperava na busca) é a
// da rodada 1; a rodada 2 é a próxima da lista, a 3 a seguinte, a 4
// a última — nas 4 primeiras rodadas, uma arena diferente em cada.
// Passou da 4ª, a roda continua do começo sem repetir a anterior.
// O sync manda a arena da rodada atual calculada aqui, então os dois
// celulares caem sempre na mesma arena (mesmo um com versão antiga,
// que só obedece o setArena do sync). Mesma roda do cliente
// (ARENA_ROTATION em client/src/game.ts).
const ARENA_ROTATION: ArenaId[] = [
  "classica",
  "ferro-velho",
  "pos-apocalipse",
  "porto-pirata",
];
function arenaForRound(start: ArenaId, round: number): ArenaId {
  const i = ARENA_ROTATION.indexOf(normalizeArenaId(start));
  const at = (i < 0 ? 0 : i) + Math.max(1, Math.floor(round) || 1) - 1;
  return ARENA_ROTATION[at % ARENA_ROTATION.length] ?? "classica";
}
const codeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{4}$/, "Código de 4 letras/números");
const tokenSchema = z.string().min(8).max(64);
// nome do jogador pra mostrar pro adversário (vazio = ainda não escolheu)
const playerNameSchema = z.string().trim().max(16).default("");
function cleanName(raw: string): string {
  // sem caracteres de controle, sem caracteres invisíveis (largura
  // zero, direção de texto — truque pra fingir nome igual ao de
  // outro jogador) e sem sinal de "verificado" digitado no nome
  // (✓ ✔ ☑ ✅): selo de verdade só vem do perfil verificado
  return raw
    .replace(
      /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060\ufeff\u2713\u2714\u2611\u2705\ufe0f]/g,
      "",
    )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 16);
}

// Identidade do jogador no ranking/perfil é o nome sem diferenciar
// maiúscula de minúscula nem acento: "Jogadorx", "jogadorx"
// e "dánielserra" são o mesmo jogador, nunca dois registros —
// acento não serve pra se passar pelo dono do perfil.
function nameKey(name: string): string {
  return cleanName(name)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

// Nome cortado do nome oficial do perfil: é o começo dele, faltando
// de 1 a 3 letras no fim (ex.: "jogador" de "jogadorx", que um
// aparelho antigo guardou cortado). É o mesmo jogador, nunca um
// jogador novo: o registro cortado funde no nome completo, e sync
// sem o perfil aberto não cria registro com nome cortado. Nome
// curto demais não perfil (prefixo genérico não reserva nada).
function isTruncatedVariant(name: string, officialName: string): boolean {
  const a = nameKey(name);
  const b = nameKey(officialName);
  return a.length >= 6 && b.length - a.length >= 1 && b.length - a.length <= 3 && b.startsWith(a);
}

// O registro do ranking deste aparelho (players.token) só é do
// jogador se o nome dele bate com o nome da conta aberta (exato
// ou cortado, que é o mesmo jogador). Trocar de conta no mesmo
// celular NÃO herda nada da conta anterior: pontos, XP/nível,
// vitórias e derrotas são de cada conta. Foi esse vazamento que
// fez outra conta aparecer Nv. 7 com os 900 XP restaurados só
// na conta do dono (danielserra).
function isSamePlayerName(a: string, b: string): boolean {
  return (
    nameKey(a) === nameKey(b) ||
    isTruncatedVariant(a, b) ||
    isTruncatedVariant(b, a)
  );
}

// Nome livre parecido com o tentado (nome + número), pra quem
// esbarrou num nome já usado não ficar chutando nome atrás de
// nome: a tela já preenche a sugestão e ele só confirma. Livre =
// nenhumo perfil/jogador com esse nome nem nome cortado dele (as
// mesmas regras que recusam a criação).
function suggestFreeName(
  name: string,
  takenNames: string[],
): string | null {
  const isFree = (candidate: string) =>
    takenNames.every(
      (taken) =>
        nameKey(taken) !== nameKey(candidate) &&
        !isTruncatedVariant(candidate, taken) &&
        !isTruncatedVariant(taken, candidate),
    );
  // sufixo de 4 números: nome + 1 a 3 letras/números seria
  // recusado como "nome estendido" do dono (isTruncatedVariant),
  // então a sugestão precisa diferir por 4+ pra passar de verdade
  for (let n = 1234; n <= 9999; n++) {
    const suffix = String(n);
    const candidate = `${name.slice(0, 16 - suffix.length)}${suffix}`;
    if (candidate.length >= 2 && isFree(candidate)) return candidate;
  }
  return null;
}

const snapshotSchema = z.object({
  // limites largos só pra recusar absurdo; o valor que vale é o
  // validado em sanitizeSnapshot (dentro da arena, velocidade do jogo)
  x: z.number().min(-200).max(920),
  y: z.number().min(-200).max(1480),
  vx: z.number().min(-2000).max(2000),
  vy: z.number().min(-2000).max(2000),
  angle: z.number().min(-100).max(100),
  aim: z.number().min(-100).max(100),
  hp: z.number().min(0).max(100),
  dead: z.boolean(),
  firing: z.boolean(),
  locked: z.boolean(),
  // escudo: vida dele em 0..40 (40 = cheio, 0 = desligado/quebrado);
  // gelo é da versão antiga do jogo, aceito e repassado zerado pra
  // celular desatualizado não quebrar
  shield: z.number().int().min(0).max(99).default(0),
  gelo: z.number().int().min(0).max(9).default(0),
  // granadas restantes no round (3 por round, botão próprio
  // com arremesso preciso); celular antigo não manda e entra
  // o padrão
  grenades: z.number().int().min(0).max(9).default(3),
  // default: celular com versão antiga do jogo ainda sincroniza
  kits: z.number().int().min(0).max(9).default(5),
  weapon: weaponSchema,
  // prêmio de patente (0 nenhum, 1 Diamante arma azul, 2 Mestre
  // dourado com coroa): vai no snapshot pro adversário ver na partida
  reward: z.number().int().min(0).max(2).default(0),
  // desenho equipado: o Soldado Bravo, o Soldado Verde de
  // roupa verde (skin Padrão), a skin
  // de animal (gatinho preto, gatinha branca, panda, raposa
  // ou robô) ou o Ninja Yoru (prêmio do Diamante): vai
  // no snapshot pro adversário ver; celular antigo não
  // manda e entra o Soldado Bravo. "dourado" fica no enum
  // só pra celular antigo não quebrar — o sanitize
  // normaliza.
  character: z
    .enum([
      "soldado",
      "soldado-verde",
      "gato-preto",
      "gata-branca",
      "panda",
      "raposa",
      "robo",
      "bebe-stive",
      "cao-brian",
      "alien",
      "tung-tung",
      "homer",
      "peter",
      "rei-julien",
      "pinguim",
      "bob-esponja",
      "pica-pau",
      "bart",
      "lisa",
      "marge",
      "kick",
      "mike",
      "coragem",
      "patolino",
      "tom",
      "jerry",
  "gato-botas",
      "gato-botas",
      "soldado-humano",
      "ninja",
      "dourado",
    ])
    .default("soldado"),
  // skin equipada (a Dourada do Mestre; aura de celular
  // antigo ainda passa, é só visual): vai no snapshot pro
  // adversário ver; celular antigo não manda e entra Padrão.
  skin: z
    .enum(["padrao", "neon", "fogo", "gelo", "sombria", "dourada"])
    .default("padrao"),
});
type Snapshot = z.infer<typeof snapshotSchema>;

// Eventos da partida, cada um com os campos próprios dele e
// nada além disso: o celular manda só estes formatos, o
// servidor limpa os valores (sanitizeEvents), grava em
// colunas próprias e devolve pro rival no mesmo formato.
// Não existe evento de texto livre nem dado genérico.
const bulletSchema = z.object({
  x: z.number().min(-200).max(920),
  y: z.number().min(-200).max(1480),
  vx: z.number().min(-3000).max(3000),
  vy: z.number().min(-3000).max(3000),
  life: z.number().min(0).max(5),
  homing: z.boolean(),
  home: z.number().min(0).max(20),
  speed: z.number().min(0).max(3000),
  dmg: z.number().min(0).max(100),
  wdmg: z.number().min(0).max(100),
});
const emptyEventData = z.object({});
const eventInSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("shot"),
    data: z.object({ bullets: z.array(bulletSchema).max(12) }),
  }),
  z.object({
    type: z.literal("grenade"),
    data: z.object({
      x: z.number().min(-200).max(920),
      y: z.number().min(-200).max(1480),
      tx: z.number().min(-200).max(920),
      ty: z.number().min(-200).max(1480),
      dur: z.number().min(0).max(5),
    }),
  }),
  z.object({
    type: z.literal("wallHit"),
    data: z.object({
      kind: z.literal("brick"),
      id: z.number().int().min(0).max(500),
      dmg: z.number().min(0).max(100),
      x: z.number().min(-200).max(920),
      y: z.number().min(-200).max(1480),
    }),
  }),
  z.object({
    type: z.literal("shield"),
    data: z.object({ hp: z.number().min(0).max(2) }),
  }),
  z.object({
    type: z.literal("emoji"),
    data: z.object({ emoji: z.enum(["😡", "😎", "😭", "🤣"]) }),
  }),
  z.object({ type: z.literal("shieldOff"), data: emptyEventData }),
  z.object({ type: z.literal("shieldBreak"), data: emptyEventData }),
  z.object({ type: z.literal("nextRound"), data: emptyEventData }),
  z.object({ type: z.literal("rematch"), data: emptyEventData }),
  z.object({ type: z.literal("death"), data: emptyEventData }),
]);
type RoomEventIn = z.infer<typeof eventInSchema>;
// o que volta pro rival: o mesmo evento, com a ordem (seq) e
// a vaga de quem mandou; "leave" só o servidor gera
const eventOutSchema = z.discriminatedUnion("type", [
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("shot"),
    data: z.object({ bullets: z.array(bulletSchema) }),
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("grenade"),
    data: z.object({
      x: z.number(),
      y: z.number(),
      tx: z.number(),
      ty: z.number(),
      dur: z.number(),
    }),
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("wallHit"),
    data: z.object({
      kind: z.literal("brick"),
      id: z.number(),
      dmg: z.number(),
      x: z.number(),
      y: z.number(),
    }),
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("shield"),
    data: z.object({ hp: z.number() }),
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("emoji"),
    data: z.object({ emoji: z.enum(["😡", "😎", "😭", "🤣"]) }),
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("shieldOff"),
    data: emptyEventData,
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("shieldBreak"),
    data: emptyEventData,
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("nextRound"),
    data: emptyEventData,
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("rematch"),
    data: emptyEventData,
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("death"),
    data: emptyEventData,
  }),
  z.object({
    seq: z.number(),
    slot: z.number(),
    // quando o servidor recebeu o evento: o celular do rival
    // adianta bala/granada pelo tempo que ela levou na rede
    at: z.number(),
    type: z.literal("leave"),
    data: z.null(),
  }),
]);
type RoomEventOut = z.infer<typeof eventOutSchema>;
// evento já limpo pelo servidor (ou o "leave" que ele gera),
// pronto pra gravar nas colunas da sala
type CleanRoomEvent = RoomEventIn | { type: "leave"; data: null };

// O estado do jogador na sala mora em colunas próprias da linha
// dele (snap_* em room_players): gravar é espalhar estas colunas
// no update/insert, ler é montar o objeto de volta e validar.
type RoomPlayerRow = typeof schema.roomPlayers.$inferSelect;

const NO_SNAPSHOT = {
  snapX: null,
  snapY: null,
  snapVx: null,
  snapVy: null,
  snapAngle: null,
  snapAim: null,
  snapHp: null,
  snapDead: null,
  snapFiring: null,
  snapLocked: null,
  snapShield: null,
  snapGelo: null,
  snapGrenades: null,
  snapKits: null,
  snapWeapon: null,
  snapReward: null,
  snapCharacter: null,
  snapSkin: null,
};

function snapshotColumns(snap: Snapshot) {
  return {
    snapX: snap.x,
    snapY: snap.y,
    snapVx: snap.vx,
    snapVy: snap.vy,
    snapAngle: snap.angle,
    snapAim: snap.aim,
    snapHp: snap.hp,
    snapDead: snap.dead ? 1 : 0,
    snapFiring: snap.firing ? 1 : 0,
    snapLocked: snap.locked ? 1 : 0,
    snapShield: snap.shield,
    snapGelo: snap.gelo,
    snapGrenades: snap.grenades,
    snapKits: snap.kits,
    snapWeapon: snap.weapon,
    snapReward: snap.reward,
    snapCharacter: snap.character,
    snapSkin: snap.skin,
  };
}

function snapshotOf(row: RoomPlayerRow): Snapshot | null {
  if (row.snapX === null || row.snapY === null) return null;
  const parsed = snapshotSchema.safeParse({
    x: row.snapX,
    y: row.snapY,
    vx: row.snapVx ?? 0,
    vy: row.snapVy ?? 0,
    angle: row.snapAngle ?? 0,
    aim: row.snapAim ?? 0,
    hp: row.snapHp ?? 100,
    dead: row.snapDead === 1,
    firing: row.snapFiring === 1,
    locked: row.snapLocked === 1,
    shield: row.snapShield ?? 0,
    gelo: row.snapGelo ?? 0,
    grenades: row.snapGrenades ?? 3,
    kits: row.snapKits ?? 5,
    weapon: row.snapWeapon ?? row.weapon,
    reward: row.snapReward ?? 0,
    character: keptCharacter(row.snapCharacter, "cao-brian"),
    skin: row.snapSkin ?? "padrao",
  });
  return parsed.success ? parsed.data : null;
}

// snapshot igual ao que já tá guardado (jogador parado, tela de
// espera/fim): gravar de novo a cada sync era escrita à toa
// somando no ping; o sync pula a escrita e só renova a presença
// de vez em quando
function sameSnapshot(a: Snapshot, b: Snapshot): boolean {
  return (
    a.x === b.x && a.y === b.y && a.vx === b.vx && a.vy === b.vy &&
    a.angle === b.angle && a.aim === b.aim && a.hp === b.hp &&
    a.dead === b.dead && a.firing === b.firing && a.locked === b.locked &&
    a.shield === b.shield && a.kits === b.kits &&
    a.grenades === b.grenades && a.weapon === b.weapon &&
    a.reward === b.reward && a.character === b.character && a.skin === b.skin
  );
}

// ---------- validação da partida (anti-hacker no snapshot/eventos) ----------
// Números do jogo (mesmos do cliente): arena 720×1280, soldado com
// raio 18 andando a no máximo 575/s, vida 100, kit cura 40 (5 por
// round), escudo com vida 0..40 no snapshot.
const ARENA_W = 720;
const ARENA_H = 1280;
const PLAYER_R = 18;
const MAX_SPEED = 575;
const KIT_HEAL = 40;
const MAX_KITS = 5;
const MAX_SHIELD = 40;

const WEAPON_STATS: Record<
  WeaponId,
  { dmg: number; wdmg: number; speed: number; pellets: number; life: number; shotsPerSec: number; shotBurst: number }
> = {
  fuzil: { dmg: 7, wdmg: 12, speed: 1200, pellets: 1, life: 1.8, shotsPerSec: 10, shotBurst: 20 },
  escopeta: { dmg: 8, wdmg: 7, speed: 1000, pellets: 7, life: 0.58, shotsPerSec: 1.5, shotBurst: 4 },
  // submetralhadoras novas, mesmos números do cliente (WEAPONS)
  p40: { dmg: 5, wdmg: 9, speed: 1150, pellets: 1, life: 1.5, shotsPerSec: 11, shotBurst: 24 },
  mp5: { dmg: 5, wdmg: 10, speed: 1250, pellets: 1, life: 1.6, shotsPerSec: 13, shotBurst: 28 },
  p90: { dmg: 4, wdmg: 8, speed: 1200, pellets: 1, life: 1.35, shotsPerSec: 17, shotBurst: 36 },
  thompson: { dmg: 7, wdmg: 11, speed: 1100, pellets: 1, life: 1.45, shotsPerSec: 10, shotBurst: 22 },
};

function clampNum(v: number, min: number, max: number): number {
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min;
}

// Orçamento de movimento por jogador (em memória): acumula
// velocidade máxima × tempo, com teto pequeno pra absorver a
// tremida da rede. Andar/teleportar mais que o orçamento é cortado
// na posição possível — speed hack e teleporte não sustentam,
// porque o orçamento só recarrega na velocidade do jogo.
type MoveTrack = { x: number; y: number; at: number; budget: number };
const moveTracks = new Map<string, MoveTrack>();
// balde de eventos por jogador (tiros/parede): taxa sustentada do
// jogo com rajada inicial pra evento atrasado na rede não se perder
type EventBucket = { tokens: number; at: number };
const eventBuckets = new Map<string, EventBucket>();
// syncs por jogador na última janela (o jogo manda ~20/s)
const syncWindows = new Map<string, { count: number; windowStart: number }>();
// último número de sync aplicado por jogador: o jogo manda até 2
// pedidos em voo pra partida não travar em rede lenta, e um
// snapshot velho que chega depois do novo é ignorado (senão o
// rival andava pra trás na tela do outro)
const lastSyncSeq = new Map<string, { seq: number; at: number }>();
// pontos conhecidos por aparelho, guardados por 15s: os
// pontos do jogador não mudam no meio da partida, e consultar o
// ranking em todo sync (20x/s) de quem usa prêmio/skin de
// patente era uma ida ao banco a mais somando no lag
const knownPointsCache = new Map<
  string,
  { points: number; wins: number; at: number }
>();

// cadeado dos visuais por patente (mesmos limites do cliente):
// gatinhos liberados desde o começo, Panda no Prata (1.400),
// Raposa no Ouro (1.725), Robô Neon na Platina (2.225),
// Bebê Stive e Ninja Yoru no Diamante (2.900) e Rei
// Dourado no Mestre (3.500, pela skin dourada); o Cão
// Brian é RARA e libera na Platina (2.225), igual ao Robô
// Neon (pedido do dono em 2027-01-01)
const SKIN_UNLOCK_POINTS: Record<string, number> = {
  panda: 1400,
  raposa: 1725,
  "bebe-stive": 2900,
  "cao-brian": 2225,
  robo: 2225,
  ninja: 2900,
};
// alternativa por vitórias no online: Panda com 3 vitórias,
// Raposa Brava com 10 — libera antes da patente e não
// tranca de novo caindo de patente
const SKIN_UNLOCK_WINS: Record<string, number> = {
  panda: 3,
  raposa: 10,
};

// Personagens de sprite no jogo (os novos junto do Cão
// Brian e do Bebê Stive, liberados desde o começo;
// Pinguim, Bob Esponja, Pica-Pau, Bart, Lisa e Marge
// saíram na b20270101-44, Mike, Patolino, Gato de
// Botas, Tom e Jerry na b20270101-45 e o Rei Julien na
// b20270101-51): personagem removido salvo
// na conta ou vindo de celular antigo cai pro fallback,
// sem mexer em conta, patente, pontos nem XP.
// Desbloqueios como estavam (Brian Platina, Stive
// Diamante); abaixo da Platina o Brian é o de entrada.
// O id antigo continua nos enums só pra conta/celular
// antigo não quebrarem — a normalização aqui nunca
// devolve ele
const KEPT_CHARACTERS = [
  "cao-brian",
  "bebe-stive",
  "alien",
  "tung-tung",
  "homer",
  "peter",
  "kick",
  "coragem",
] as const;
type KeptCharacter = (typeof KEPT_CHARACTERS)[number];
function keptCharacter(
  value: string | null | undefined,
  fallback: "cao-brian" | "bebe-stive",
): KeptCharacter {
  return (KEPT_CHARACTERS as readonly string[]).includes(value ?? "")
    ? (value as KeptCharacter)
    : fallback;
}

function pruneMemoryMaps(now: number) {
  if (moveTracks.size > 4000) {
    for (const [k, v] of moveTracks) if (now - v.at > 60_000) moveTracks.delete(k);
  }
  if (eventBuckets.size > 4000) {
    for (const [k, v] of eventBuckets) if (now - v.at > 60_000) eventBuckets.delete(k);
  }
  if (syncWindows.size > 4000) {
    for (const [k, v] of syncWindows) if (now - v.windowStart > 60_000) syncWindows.delete(k);
  }
  if (lastSyncSeq.size > 4000) {
    for (const [k, v] of lastSyncSeq) if (now - v.at > 60_000) lastSyncSeq.delete(k);
  }
  if (knownPointsCache.size > 4000) {
    for (const [k, v] of knownPointsCache) if (now - v.at > 60_000) knownPointsCache.delete(k);
  }
}

function takeEventToken(
  key: string,
  perSec: number,
  burst: number,
  now: number,
): boolean {
  const bucket = eventBuckets.get(key) ?? { tokens: burst, at: now };
  bucket.tokens = Math.min(
    burst,
    bucket.tokens + ((now - bucket.at) / 1000) * perSec,
  );
  bucket.at = now;
  if (bucket.tokens < 1) {
    eventBuckets.set(key, bucket);
    return false;
  }
  bucket.tokens -= 1;
  eventBuckets.set(key, bucket);
  return true;
}

// Snapshot que o servidor aceita e repassa pro rival: tudo dentro
// do que o jogo permite. Valor impossível é cortado pro possível
// (não derruba a partida de quem tá jogando legítimo com rede ruim).
function sanitizeSnapshot(
  prev: Snapshot | null,
  next: Snapshot,
  opts: {
    phase: string;
    moveKey: string;
    weapon: WeaponId;
    rewardCap: number;
    knownPoints: number;
    knownWins: number;
    prevAt: number;
    now: number;
  },
): Snapshot {
  const s: Snapshot = { ...next };
  s.x = clampNum(s.x, PLAYER_R, ARENA_W - PLAYER_R);
  s.y = clampNum(s.y, PLAYER_R, ARENA_H - PLAYER_R);
  // velocidade relatada não passa da do jogo (o rival usa pra prever)
  const speed = Math.hypot(s.vx, s.vy);
  if (speed > MAX_SPEED + 25) {
    s.vx = (s.vx / speed) * (MAX_SPEED + 25);
    s.vy = (s.vy / speed) * (MAX_SPEED + 25);
  }
  s.angle = Math.atan2(Math.sin(s.angle), Math.cos(s.angle));
  s.aim = Math.atan2(Math.sin(s.aim), Math.cos(s.aim));
  s.hp = clampNum(Math.round(s.hp), 0, 100);
  s.shield = clampNum(Math.round(s.shield), 0, MAX_SHIELD);
  s.gelo = 0;
  s.grenades = clampNum(Math.round(s.grenades), 0, 3);
  s.kits = clampNum(Math.round(s.kits), 0, MAX_KITS);
  // arma é a escolhida ao entrar na sala: trocar no meio da partida
  // pelo snapshot não vale
  s.weapon = opts.weapon;
  // prêmio de patente só até onde os pontos conhecidos do servidor
  // alcançam: ninguém aparece dourado de Mestre sem ter os pontos
  s.reward = clampNum(Math.round(s.reward), 0, opts.rewardCap);
  // skin de aura (neon, fogo, gelo, sombria) é só visual e
  // passa; a Dourada do Mestre só com os pontos de Mestre
  // conhecidos do servidor — sem eles, entra sem aura
  if (s.skin === "dourada") {
    // Rei Dourado saiu (b20270101-28): skin dourada antiga
    // não troca mais o desenho de ninguém
    s.skin = "padrao";
  }
  // os personagens são o Soldado Bravo e o Soldado Verde e
  // visuais da tela Personagens: soldados e gatinhos passam do
  // jeito que vieram; "dourado"
  // como desenho (celular antigo) só vale com a Dourada do
  // Mestre equipada, senão entra o Soldado Bravo. Skin de
  // patente (Panda/Raposa/Robô/Ninja) só passa com os
  // pontos da patente conhecidos do servidor — sem eles,
  // entra o Soldado Bravo
  s.character = keptCharacter(s.character, "cao-brian");
  if (
    s.character === "bebe-stive" &&
    opts.knownPoints < (SKIN_UNLOCK_POINTS["bebe-stive"] ?? 2900)
  ) {
    // Bebê Stive continua liberando só no Diamante
    s.character = "cao-brian";
  }
  if (s.hp <= 0) {
    s.hp = 0;
    s.dead = true;
  }
  if (s.dead) {
    s.hp = 0;
    s.firing = false;
    s.shield = 0;
    s.vx = 0;
    s.vy = 0;
  }

  const continuity =
    opts.phase === "play" &&
    prev !== null &&
    !prev.dead &&
    !s.dead &&
    opts.now - opts.prevAt <= 3000;
  if (continuity && prev) {
    // kits e granadas não recarregam no meio do round
    s.kits = Math.min(s.kits, prev.kits);
    s.grenades = Math.min(s.grenades, prev.grenades);
    // vida só sobe curando: no máximo 40 por kit consumido desde o
    // snapshot anterior (+1 de arredondamento)
    const kitsUsed = Math.max(0, prev.kits - s.kits);
    const maxHp = prev.hp + kitsUsed * KIT_HEAL + 1;
    if (s.hp > maxHp) s.hp = Math.max(0, Math.round(maxHp));
    // escudo ligado só perde vida (recarrega desligado): ligado nos
    // dois snapshots, não sobe além de uma folguinha de rede
    if (prev.shield > 0 && s.shield > prev.shield + 2) {
      s.shield = prev.shield + 2;
    }
  }

  // movimento: durante o round, posição anda no máximo na
  // velocidade do jogo (orçamento acima). Fora do round (contagem,
  // fim de round, morte) o soldado volta pro spawn: reposiciona o
  // rastreio sem punir o teleporte legítimo do round novo.
  if (opts.phase === "play" && !s.dead) {
    const track = moveTracks.get(opts.moveKey);
    if (!track || opts.now - track.at > 3000) {
      moveTracks.set(opts.moveKey, { x: s.x, y: s.y, at: opts.now, budget: 60 });
    } else {
      const dt = Math.max(0, (opts.now - track.at) / 1000);
      track.budget = Math.min(180, track.budget + MAX_SPEED * dt);
      const dx = s.x - track.x;
      const dy = s.y - track.y;
      const dist = Math.hypot(dx, dy);
      if (dist > track.budget && dist > 0) {
        s.x = track.x + (dx / dist) * track.budget;
        s.y = track.y + (dy / dist) * track.budget;
        track.budget = 0;
      } else {
        track.budget -= dist;
      }
      track.x = s.x;
      track.y = s.y;
      track.at = opts.now;
      moveTracks.set(opts.moveKey, track);
    }
  } else {
    moveTracks.set(opts.moveKey, { x: s.x, y: s.y, at: opts.now, budget: 60 });
  }
  return s;
}

// Eventos que o servidor aceita repassar pro rival, já limpos:
// cada tipo tem os campos próprios dele (eventInSchema) e
// tiro/parede/granada têm dano, velocidade, alcance e
// quantidade forçados pros valores da arma de verdade — tiro
// com dano 9999 ou 50 balas vira tiro normal.
function sanitizeEvents(
  events: RoomEventIn[],
  opts: {
    phase: string;
    round: number;
    eventKey: string;
    weapon: WeaponId;
    snapshot: Snapshot | null;
    prevSnapshot: Snapshot | null;
    now: number;
  },
): CleanRoomEvent[] {
  const stats = WEAPON_STATS[opts.weapon];
  const pos = opts.snapshot ?? opts.prevSnapshot;
  const alive = pos !== null && !pos.dead;
  const out: CleanRoomEvent[] = [];
  for (const ev of events) {
    switch (ev.type) {
      case "shot": {
        if (opts.phase !== "play" || !alive) break;
        if (
          !takeEventToken(
            `${opts.eventKey}:shot`,
            stats.shotsPerSec,
            stats.shotBurst,
            opts.now,
          )
        ) {
          break;
        }
        const bullets: z.infer<typeof bulletSchema>[] = [];
        for (const b of ev.data.bullets.slice(0, stats.pellets)) {
          const bx = clampNum(b.x, -20, ARENA_W + 20);
          const by = clampNum(b.y, -20, ARENA_H + 20);
          // bala nasce na boca da arma, perto do soldado: tiro
          // nascendo do outro lado do mapa é descartado
          if (pos && Math.hypot(bx - pos.x, by - pos.y) > 240) continue;
          const mag = Math.hypot(b.vx, b.vy);
          if (mag <= 0) continue;
          bullets.push({
            x: bx,
            y: by,
            vx: Math.round((b.vx / mag) * stats.speed),
            vy: Math.round((b.vy / mag) * stats.speed),
            life: clampNum(b.life, 0.05, stats.life),
            homing: b.homing,
            home: clampNum(b.home, 0, 8.5),
            speed: stats.speed,
            dmg: stats.dmg,
            wdmg: stats.wdmg,
          });
        }
        if (bullets.length > 0) out.push({ type: "shot", data: { bullets } });
        break;
      }
      case "grenade": {
        // granada precisa: sai de perto do soldado, cai dentro
        // da arena e no alcance máximo do arremesso, com ritmo
        // limitado (3 por round, recarga de 0,9s no cliente)
        if (opts.phase !== "play" || !alive) break;
        if (!takeEventToken(`${opts.eventKey}:grenade`, 1.2, 2, opts.now)) break;
        const gx = clampNum(ev.data.x, 0, ARENA_W);
        const gy = clampNum(ev.data.y, 0, ARENA_H);
        const tx = clampNum(ev.data.tx, 0, ARENA_W);
        const ty = clampNum(ev.data.ty, 0, ARENA_H);
        if (pos && Math.hypot(gx - pos.x, gy - pos.y) > 240) break;
        if (Math.hypot(tx - gx, ty - gy) > 640) break;
        out.push({
          type: "grenade",
          data: {
            x: Math.round(gx),
            y: Math.round(gy),
            tx: Math.round(tx),
            ty: Math.round(ty),
            dur: clampNum(ev.data.dur || 0.7, 0.3, 1.1),
          },
        });
        break;
      }
      case "wallHit": {
        if (opts.phase !== "play") break;
        if (!takeEventToken(`${opts.eventKey}:wall`, 16, 32, opts.now)) break;
        if (ev.data.id > 200) break;
        out.push({
          type: "wallHit",
          data: {
            kind: "brick",
            id: ev.data.id,
            dmg: clampNum(ev.data.dmg, 0, 12),
            x: clampNum(ev.data.x, 0, ARENA_W),
            y: clampNum(ev.data.y, 0, ARENA_H),
          },
        });
        break;
      }
      case "shield": {
        // escudo só religa com pelo menos 15/60 de vida
        out.push({
          type: "shield",
          data: { hp: clampNum(ev.data.hp, 0.2, 1) },
        });
        break;
      }
      case "emoji": {
        // emoji pra se comunicar com o adversário (só no online):
        // só os 4 do jogo (o esquema já recusa outro), com
        // limite pra não virar spam
        if (!takeEventToken(`${opts.eventKey}:emoji`, 1.2, 3, opts.now)) break;
        out.push({ type: "emoji", data: { emoji: ev.data.emoji } });
        break;
      }
      case "shieldOff":
      case "shieldBreak":
      case "nextRound":
      case "rematch": {
        out.push({ type: ev.type, data: {} });
        break;
      }
      case "death": {
        // morte só vale no round jogando e com a vida de verdade no
        // fim: snapshot morto ou quase zerado confirma
        const hp = opts.snapshot?.hp ?? opts.prevSnapshot?.hp ?? 100;
        const dead = opts.snapshot?.dead ?? opts.prevSnapshot?.dead ?? false;
        if (opts.phase === "play" && (dead || hp <= 20)) {
          out.push({ type: "death", data: {} });
        }
        break;
      }
    }
  }
  return out.slice(0, 40);
}

// Evento limpo gravado em colunas próprias (room_events, e as
// balas em room_event_bullets) e montado de volta pro rival no
// mesmo formato que o celular dele espera.
type RoomEventRow = typeof schema.roomEvents.$inferSelect;
type RoomEventBulletRow = typeof schema.roomEventBullets.$inferSelect;

async function insertRoomEvent(
  ctx: Ctx,
  code: string,
  slot: number,
  ev: CleanRoomEvent,
  now: number,
): Promise<void> {
  const db = ctx.db<typeof schema>();
  const base = { code, slot, createdAt: now };
  switch (ev.type) {
    case "shot": {
      const inserted = await db
        .insert(schema.roomEvents)
        .values({ ...base, type: "shot" })
        .returning({ id: schema.roomEvents.id });
      const eventId = inserted[0]?.id;
      if (eventId !== undefined && ev.data.bullets.length > 0) {
        await db.insert(schema.roomEventBullets).values(
          ev.data.bullets.map((b, idx) => ({
            eventId,
            idx,
            x: b.x,
            y: b.y,
            vx: b.vx,
            vy: b.vy,
            life: b.life,
            homing: b.homing ? 1 : 0,
            home: b.home,
            speed: b.speed,
            dmg: Math.round(b.dmg),
            wdmg: Math.round(b.wdmg),
          })),
        );
      }
      return;
    }
    case "grenade":
      await db.insert(schema.roomEvents).values({
        ...base,
        type: "grenade",
        x: ev.data.x,
        y: ev.data.y,
        tx: ev.data.tx,
        ty: ev.data.ty,
        dur: ev.data.dur,
      });
      return;
    case "wallHit":
      await db.insert(schema.roomEvents).values({
        ...base,
        type: "wallHit",
        x: ev.data.x,
        y: ev.data.y,
        wallId: ev.data.id,
        dmg: ev.data.dmg,
      });
      return;
    case "shield":
      await db.insert(schema.roomEvents).values({
        ...base,
        type: "shield",
        shieldHp: ev.data.hp,
      });
      return;
    case "emoji":
      await db
        .insert(schema.roomEvents)
        .values({ ...base, type: "emoji", emoji: ev.data.emoji });
      return;
    case "shieldOff":
    case "shieldBreak":
    case "nextRound":
    case "rematch":
    case "death":
    case "leave":
      await db
        .insert(schema.roomEvents)
        .values({ ...base, type: ev.type });
      return;
  }
}

// monta o evento guardado nas colunas de volta pro rival, no
// formato tipado que o celular dele espera
function roomEventOut(
  row: RoomEventRow,
  bullets: RoomEventBulletRow[],
): RoomEventOut {
  const base = { seq: row.id, slot: row.slot, at: row.createdAt };
  switch (row.type) {
    case "shot":
      return {
        ...base,
        type: "shot",
        data: {
          bullets: bullets.map((b) => ({
            x: b.x,
            y: b.y,
            vx: b.vx,
            vy: b.vy,
            life: b.life,
            homing: b.homing === 1,
            home: b.home,
            speed: b.speed,
            dmg: b.dmg,
            wdmg: b.wdmg,
          })),
        },
      };
    case "grenade":
      return {
        ...base,
        type: "grenade",
        data: {
          x: row.x ?? 0,
          y: row.y ?? 0,
          tx: row.tx ?? 0,
          ty: row.ty ?? 0,
          dur: row.dur ?? 0.7,
        },
      };
    case "wallHit":
      return {
        ...base,
        type: "wallHit",
        data: {
          kind: "brick",
          id: row.wallId ?? 0,
          dmg: row.dmg ?? 0,
          x: row.x ?? 0,
          y: row.y ?? 0,
        },
      };
    case "shield":
      return { ...base, type: "shield", data: { hp: row.shieldHp ?? 1 } };
    case "emoji":
      return {
        ...base,
        type: "emoji",
        data: { emoji: row.emoji ?? "😎" },
      };
    case "leave":
      return { ...base, type: "leave", data: null };
    case "shieldOff":
    case "shieldBreak":
    case "nextRound":
    case "rematch":
    case "death":
      return { ...base, type: row.type, data: {} };
  }
}

// Apaga eventos da sala (e as balas deles): todos, ao começar
// partida nova na sala, ou só os velhos da poda da fila.
async function deleteRoomEvents(
  ctx: Ctx,
  code: string,
  beforeId?: number,
): Promise<void> {
  const db = ctx.db<typeof schema>();
  const where =
    beforeId === undefined
      ? eq(schema.roomEvents.code, code)
      : and(
          eq(schema.roomEvents.code, code),
          lt(schema.roomEvents.id, beforeId),
        );
  const rows = await db
    .select({ id: schema.roomEvents.id })
    .from(schema.roomEvents)
    .where(where);
  const ids = rows.map((r) => r.id);
  if (ids.length === 0) return;
  await db
    .delete(schema.roomEventBullets)
    .where(inArray(schema.roomEventBullets.eventId, ids));
  await db.delete(schema.roomEvents).where(where);
}

const roomStateSchema = z.object({
  ok: z.boolean(),
  error: z.string().nullable(),
  serverNow: z.number(),
  phase: z.enum(["waiting", "countdown", "play", "roundEnd", "matchEnd"]),
  round: z.number(),
  score0: z.number(),
  score1: z.number(),
  phaseAt: z.number(),
  winner: z.number().nullable(),
  arena: arenaSchema,
  opponent: snapshotSchema.nullable(),
  // quando o servidor recebeu esse snapshot do rival: com a
  // velocidade dele, o celular projeta o rival até o agora em
  // vez de desenhar ele centenas de ms atrás do real
  opponentAt: z.number(),
  opponentName: z.string().nullable(),
  // selo de verificado de cada lado, provado pelo perfil aberto
  // ao entrar na sala (nome parecido não ganha selo)
  opponentVerified: z.boolean(),
  myVerified: z.boolean(),
  // foto de perfil pública de cada lado (null = sem foto),
  // provada pelo perfil aberto ao entrar na sala igual ao selo
  opponentAvatarUrl: z.string().nullable(),
  myAvatarUrl: z.string().nullable(),
  opponentOnline: z.boolean(),
  opponentRematch: z.boolean(),
  myRematch: z.boolean(),
  events: z.array(eventOutSchema),
  lastSeq: z.number(),
});
type RoomState = z.infer<typeof roomStateSchema>;

function emptyState(error: string): RoomState {
  return {
    ok: false,
    error,
    serverNow: Date.now(),
    phase: "waiting",
    round: 1,
    score0: 0,
    score1: 0,
    phaseAt: 0,
    winner: null,
    arena: "classica",
    opponent: null,
    opponentAt: 0,
    opponentName: null,
    opponentVerified: false,
    myVerified: false,
    opponentAvatarUrl: null,
    myAvatarUrl: null,
    opponentOnline: false,
    opponentRematch: false,
    myRematch: false,
    events: [],
    lastSeq: 0,
  };
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sem I, L, O, 0, 1
function randomCode(): string {
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

// Perfil do jogador com nome de usuário e senha (sem
// e-mail), de volta como na v177: Entrar/Criar Conta antes
// do menu, sobre o esquema atual de perfis (nada de tabela
// antiga). Nome novo em Criar Conta cria o perfil já com
// senha; nome que já tem senha entra em Entrar com a senha
// certa, em qualquer celular. Perfil antigo ainda sem
// senha define a senha em Criar Conta com o mesmo nome, SÓ
// a partir da sessão salva no aparelho dele (a chave do
// perfil salva prova a posse) — só digitar o nome de outro
// celular NÃO abre nem toma o perfil de ninguém, porque o
// nome aparece no ranking e qualquer um pegaria
// patente/pontos de outro jogador. Depois de entrar, a
// chave do perfil fica salva neste aparelho e reabrir volta
// direto pro menu; vários perfis podem morar no mesmo
// celular, cada um com sua chave salva, seus
// pontos/patente/XP/histórico, visual equipado e HUD
// próprios: trocar de conta pede a senha e não apaga nada.
// A conta verificada do dono (danielserra) entra dentro ou
// fora do app dele, mas só com prova de posse: senha certa no
// Entrar ou chave salva no aparelho dele. Nome parecido não
// ganha selo e só digitar o nome não abre nada.
const profileSchema = z.object({
  ok: z.boolean(),
  error: z.string().nullable(),
  // token de chave do perfil desta abertura do jogo
  profileKey: z.string().nullable(),
  name: z.string(),
  points: z.number(),
  rank: z.string(),
  // selo de verificado de influenciador do perfil (só o do dono)
  verified: z.boolean(),
  // ID numérico público do jogador (permanente, pra amigo
  // adicionar): null só se a atribuição falhar nesta chamada
  playerId: z.number().nullable().optional(),
  // XP/nível, histórico e país DESTA conta: o menu já abre com
  // os números dela, nunca com os da conta anterior neste
  // celular (trocar de conta não herda nível de ninguém)
  xp: z.number().optional(),
  wins: z.number().optional(),
  losses: z.number().optional(),
  // true só pra conta exata do dono depois do zero das
  // estatísticas online pedido por ele (2026-12-29): o
  // celular adota wins/losses do servidor como vieram,
  // sem a trava de cópia velha ressuscitar o histórico
  // antigo guardado nele. Contra Bot não muda.
  onlineStatsReset: z.boolean().optional(),
  // Ranqueada Bot: pontos/histórico separados dos do Online
  pointsBot: z.number().optional(),
  winsBot: z.number().optional(),
  lossesBot: z.number().optional(),
  country: z.string().optional(),
  // foto de perfil pública do perfil (null = sem foto, vale o
  // visual equipado no avatar)
  avatarUrl: z.string().nullable().optional(),
  // true quando o nome era novo e o perfil acabou de ser criado
  created: z.boolean(),
  // true quando um perfil que já existia reabriu neste aparelho
  // provando a posse (chave do perfil salva dele aqui, ou o dono no app
  // dele pro nome verificado) e continuou de onde estava
  claimed: z.boolean().optional(),
  // o perfil já tem senha definida? (perfil antigo sem senha
  // vai pra Criar Conta definir a dele com o mesmo nome)
  hasPassword: z.boolean().optional(),
  // true quando esta chamada definiu/trocou a senha de um
  // perfil que já existia (provando a posse pela sessão
  // salva neste aparelho)
  passwordDefined: z.boolean().optional(),
  // código do erro pra tela se ajeitar sozinha sem o jogador
  // ficar preso: usuário que não existe, senha errada,
  // perfil ainda sem senha, nome que já tem conta, nome
  // parecido com o de outro jogador ou nome reservado do dono
  errorCode: z
    .enum([
      "name_taken",
      "name_reserved",
      "rate_limited",
      "user_not_found",
      "wrong_password",
      "password_not_set",
      "password_exists",
      // banco durável (Neon) ainda não baixou neste servidor:
      // conta ausente no local não quer dizer conta
      // inexistente — a tela mantém nome/senha e pede pra
      // tentar de novo em alguns segundos (v222)
      "server_loading",
      // servidor público sem o banco durável configurado
      // (NEON_DATABASE_URL ausente/errada no painel,
      // b20261231-9): terminal, sem nova tentativa
      // automática — esperar não configura servidor
      "server_misconfigured",
    ])
    .nullable()
    .optional(),
  // nome livre parecido com o que ele tentou, quando o dele já
  // tá usado: a tela já preenche o campo com ele
  suggestedName: z.string().nullable().optional(),
});
type Profile = z.infer<typeof profileSchema>;

// resposta recuperável da entrada (v224): baixa do Neon lenta
// demais ou falha inesperada no handler viram server_loading
// — a tela mantém nome/senha e tenta de novo sozinha em
// segundos, em vez do erro genérico de servidor do print das
// 22:03. Conta nenhuma é apagada nem criada por isto.
function serverLoadingProfile(name: string, points: number): Profile {
  const total = normalizePoints(points);
  return {
    ok: false,
    error:
      "O servidor ainda tá carregando as contas guardadas. Espera alguns segundos — tento de novo sozinho, e tua conta não foi apagada.",
    errorCode: "server_loading",
    profileKey: null,
    name,
    points: total,
    pointsBot: total,
    rank: rankName(total),
    verified: false,
    created: false,
  };
}

// resposta terminal do servidor público sem banco durável
// configurado (b20261231-9, persistenceInfo provou
// misconfigured/configured:false no Render): a tela NÃO
// tenta de novo sozinha (server_loading repetindo por ~1
// minuto era o "não entra" do print) e o aviso nomeia o
// que falta, sem pedir código nem mandar criar conta nova.
// Conta nenhuma é criada, apagada ou confirmada aqui.
function serverMisconfiguredProfile(name: string, points: number): Profile {
  const total = normalizePoints(points);
  return {
    ok: false,
    error:
      "O servidor do jogo tá sem o banco das contas configurado (falta a variável NEON_DATABASE_URL no painel do Render), então não dá pra entrar nem criar conta agora — e esperar não resolve. Tua conta não foi apagada: não cria conta nova. Assim que a variável for configurada e o servidor reiniciar, entra com teu nome e tua senha, sem código nenhum.",
    errorCode: "server_misconfigured",
    profileKey: null,
    name,
    points: total,
    pointsBot: total,
    rank: rankName(total),
    verified: false,
    created: false,
  };
}

function randomProfileCode(): string {
  return `${randomCode()}-${randomCode()}`;
}

function normalizeProfileCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fromHex(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || /[^0-9a-f]/i.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

// Senha do jogador: guardada só como hash PBKDF2-SHA256 com
// sal aleatório por perfil, no formato
// "pbkdf2-sha256$<voltas>$<sal em hex>$<hash em hex>" na
// coluna password_hash. A senha em si nunca fica salva em
// lugar nenhum — nem no servidor, nem no celular.
// Voltas: o servidor do link recusa PBKDF2 acima de 100.000
// voltas (deriveBits lança erro e a entrada virava "o
// servidor deu erro" na v182, que usava 120.000). 100.000 é
// o teto aceito; se mesmo assim o servidor recusar, o hash
// cai pra menos voltas sozinho em vez de derrubar a entrada.
const PASSWORD_ITERATIONS = 100_000;
// PBKDF2-HMAC-SHA256 na mão (um bloco de 32 bytes basta):
// só entra quando o deriveBits do servidor recusa as voltas
// gravadas no hash (ex.: 120.000 da v182, acima do teto de
// 100.000 deste servidor). Sem isto, hash antigo nunca
// conferia aqui e o Entrar com a senha certa não entrava —
// o jogador tinha que redefinir a senha em Criar Conta toda
// vez. Com o cálculo manual a senha certa confere no Entrar
// direto, e o login regrava o hash nas voltas atuais.
async function derivePasswordHashManual(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const first = new Uint8Array(salt.length + 4);
  first.set(salt);
  first[salt.length + 3] = 1; // INT32BE(1): primeiro (e único) bloco
  let u = new Uint8Array(await crypto.subtle.sign("HMAC", key, first));
  const out = new Uint8Array(u);
  for (let i = 1; i < iterations; i++) {
    u = new Uint8Array(await crypto.subtle.sign("HMAC", key, u));
    for (let j = 0; j < out.length; j++) out[j] = (out[j] ?? 0) ^ (u[j] ?? 0);
  }
  return out;
}
async function derivePasswordHash(
  password: string,
  salt: Uint8Array,
  iterations: number,
): Promise<Uint8Array> {
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(password),
      "PBKDF2",
      false,
      ["deriveBits"],
    );
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations },
      key,
      256,
    );
    return new Uint8Array(bits);
  } catch {
    return derivePasswordHashManual(password, salt, iterations);
  }
}
async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  // teto do servidor do link primeiro; se ele recusar as
  // voltas, desce a escada até aceitar — definir a senha
  // nunca pode virar erro de servidor pro jogador. As voltas
  // que valeram ficam gravadas no próprio hash.
  let lastError: unknown = null;
  for (const iterations of [PASSWORD_ITERATIONS, 50_000, 25_000, 10_000]) {
    try {
      const hash = await derivePasswordHash(password, salt, iterations);
      return `pbkdf2-sha256$${iterations}$${toHex(salt)}$${toHex(hash)}`;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("hash da senha recusado pelo servidor");
}
// "unsupported" = hash que não dá pra conferir aqui (voltas
// absurdas gravadas, ou o cálculo falhou): não é senha
// errada nem erro de servidor — quem prova a posse pela
// sessão salva define a senha de novo e entra direto, sem
// passar por Criar Conta. Hash antigo de 120.000 voltas
// (v182) NÃO cai mais aqui: derivePasswordHash confere ele
// no cálculo manual quando o deriveBits recusa.
async function verifyPassword(
  password: string,
  stored: string | null,
): Promise<"ok" | "wrong" | "unsupported"> {
  if (!stored) return "wrong";
  const [scheme, iterationsRaw, saltHex, hashHex] = stored.split("$");
  if (scheme !== "pbkdf2-sha256" || !saltHex || !hashHex) return "wrong";
  const iterations = Number(iterationsRaw);
  const salt = fromHex(saltHex);
  const expected = fromHex(hashHex);
  if (!salt || !expected || !Number.isInteger(iterations) || iterations < 1) {
    return "wrong";
  }
  if (iterations > 1_000_000) return "unsupported";
  let actual: Uint8Array;
  try {
    actual = await derivePasswordHash(password, salt, iterations);
  } catch {
    return "unsupported";
  }
  if (actual.length !== expected.length) return "wrong";
  // comparação em tempo constante: não vaza quantos bytes
  // bateram pelo tempo da resposta
  let diff = 0;
  for (let i = 0; i < actual.length; i++) {
    diff |= (actual[i] ?? 0) ^ (expected[i] ?? 0);
  }
  return diff === 0 ? "ok" : "wrong";
}

// Cópia do hash da senha no registro do ranking
// (b20261231-6, print das 10:58 já na b20261231-5: perfil
// danielserra salvo neste celular e o Entrar ainda dizendo
// "usuário não encontrado"). Por que a autocura da b5 não
// pegou no aparelho real: ela dependia de registros do
// servidor que são justamente os que somem — a linha da
// chave salva (profile_saves é apagável pelo espelho e a
// subida dela pode não ter chegado no Neon antes do deploy)
// e o token do aparelho batendo com o registro do ranking
// (o token só passou a ficar salvo no celular na b5; o
// registro guardava o token de uma abertura anterior, então
// nunca batia). Sem linha da conta, sem linha da chave e
// sem token batendo, não sobrava prova nenhuma pra conferir
// e o Entrar caía em "usuário não encontrado".
// Correção definitiva: o hash da senha também mora no
// registro do ranking (players.password_hash, tabela que o
// espelho nunca apaga — ver neon.ts). Toda entrada com
// senha certa/definida grava a cópia aqui, e uma passada
// antes das ações duráveis copia o hash das contas que já
// existem pros registros delas. Se a linha da conta sumir
// de novo, o Entrar confere a SENHA DIGITADA contra esta
// cópia: certa, recria a conta a partir do registro
// (pontos/XP/histórico, piso do dono) e entra; errada, é
// senha errada — saber só o nome nunca recria nem define
// senha de ninguém, pra nenhum jogador, sem prazo.
async function mirrorPasswordHashToPlayers(
  ctx: Ctx,
  name: string,
  passwordHash: string,
  now: number,
): Promise<void> {
  try {
    const db = ctx.db<typeof schema>();
    const rows = await db.select().from(schema.players);
    for (const row of rows) {
      if (nameKey(row.name) !== nameKey(name)) continue;
      if (row.passwordHash === passwordHash) continue;
      await db
        .update(schema.players)
        .set({ passwordHash, updatedAt: now })
        .where(eq(schema.players.token, row.token));
    }
  } catch (error) {
    // cópia falhar não derruba quem acabou de entrar: a
    // próxima entrada/passada tenta de novo
    console.warn(
      "Cópia da senha no registro do ranking não gravou agora, tento de novo na próxima ação.",
      error instanceof Error ? error.message : error,
    );
  }
}

// passada de cópia pras contas que já existem (b20261231-6):
// depois da baixa do Neon e antes da ação, copia o hash da
// senha de cada conta pros registros do ranking do mesmo
// nome que ainda não têm a cópia (ou têm uma velha). É o que
// protege quem já tinha conta antes desta versão sem
// precisar entrar de novo primeiro. Uma vez por processo,
// com nova tentativa espaçada se falhar; conta sem senha
// guardada não copia nada e registro de outro nome nunca é
// tocado.
let passwordMirrorDone = false;
let passwordMirrorRetryAt = 0;
async function mirrorAccountPasswordHashes(ctx: Ctx): Promise<void> {
  if (passwordMirrorDone || Date.now() < passwordMirrorRetryAt) return;
  try {
    const db = ctx.db<typeof schema>();
    const allProfiles = await db.select().from(schema.profiles);
    const allPlayers = await db.select().from(schema.players);
    const now = Date.now();
    for (const player of allPlayers) {
      const account = allProfiles.find(
        (a) => a.passwordHash && nameKey(a.name) === nameKey(player.name),
      );
      if (!account?.passwordHash) continue;
      if (player.passwordHash === account.passwordHash) continue;
      await db
        .update(schema.players)
        .set({ passwordHash: account.passwordHash, updatedAt: now })
        .where(eq(schema.players.token, player.token));
    }
    passwordMirrorDone = true;
  } catch (error) {
    passwordMirrorRetryAt = Date.now() + 30_000;
    console.warn(
      "Cópia das senhas pros registros do ranking não aplicou agora, tento de novo na próxima ação.",
      error instanceof Error ? error.message : error,
    );
  }
}

// Perfis antigas do mesmo jogador: mesmo nome sem diferenciar
// maiúscula de minúscula (criadas antes de o nome ser único).
// Só quem entra no perfil (chave do perfil desta abertura) funde os
// pontos delas.
async function sameNameProfiles(ctx: Ctx, name: string) {
  const db = ctx.db<typeof schema>();
  const key = nameKey(name);
  const rows = await db.select().from(schema.profiles);
  return rows.filter((a) => nameKey(a.name) === key);
}

// Perfis repetidas do mesmo nome: vale a maior patente/pontos
// dele, e as atrasadas são igualadas pra não voltar atrás.
async function mergedProfilePoints(
  ctx: Ctx,
  profile: { name: string; points: number; pointsBot?: number | null },
  kind: RankedKind = "online",
): Promise<number> {
  const db = ctx.db<typeof schema>();
  const sameName = await sameNameProfiles(ctx, profile.name);
  const points = Math.max(
    pointsOf(
      { points: profile.points, pointsBot: profile.pointsBot, wins: 0, losses: 0 },
      kind,
    ),
    ...sameName.map((a) => pointsOf(a, kind)),
  );
  const now = Date.now();
  for (const other of sameName) {
    if (pointsOf(other, kind) !== points) {
      await db
        .update(schema.profiles)
        .set(
          kind === "bot"
            ? { pointsBot: points, updatedAt: now }
            : { points, updatedAt: now },
        )
        .where(eq(schema.profiles.profileId, other.profileId));
    }
  }
  return points;
}

// Gera o ID interno de um perfil NOVO a partir de códigos
// aleatórios recém-sorteados. Este é o único uso: a entrada
// bruta não é salva nem mostrada, e nenhum caminho recalcula
// este hash pra procurar/comparar um perfil existente — depois
// da criação, todo acesso usa o profile_id já gravado (vindo
// da chave do perfil salva, da partida ranqueada ou dos
// ajustes). Por isso trocar o prefixo aqui não quebra perfil
// nenhum: ele só separa o domínio dos IDs novos, e os IDs
// antigos continuam valendo exatamente como estão no banco,
// com pontos, patente e HUD intactos. Não há leitura legada
// pra fazer porque não existe hash antigo comparável.
async function newProfileId(raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(`rush-strike-profile:${normalizeProfileCode(raw)}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

type ProfileRow = typeof schema.profiles.$inferSelect;

// Perfil provado pelo token de chave do perfil salvo neste aparelho.
// Chave do perfil velha demais expira; o perfil continua guardado no
// servidor, mas sem a chave do perfil salva aqui ele não reabre só pelo
// nick (é o preço do perfil preso ao celular).
const PROFILE_KEY_TTL_MS = 365 * 24 * 60 * 60 * 1000;
async function hashProfileKey(raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(`rush-strike-profile-key:${raw}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return toHex(new Uint8Array(digest));
}

// prefixo antigo do hash da chave do perfil (do sistema de
// entrada anterior): só serve pra reconhecer, uma única vez,
// a chave que já estava salva no celular do jogador e
// regravar a linha dela com o prefixo novo (profileByKeyRaw).
// Chave nova já nasce com o prefixo novo em issueSave.
async function hashProfileKeyLegacy(raw: string): Promise<string> {
  const bytes = new TextEncoder().encode(`bravo-session:${raw}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return toHex(new Uint8Array(digest));
}

// Conta do dono do jogo (Bravo/Daniel Serra): nome exato
// "danielserra" (maiúscula/acento não mudam a identidade, igual
// ao resto do jogo; nome parecido — danielserra1, danielserr —
// NÃO é a conta dele e nunca ganha selo). Quando o jogo foi
// publicado fora (Render, com o banco externo Neon ligado), a
// conta dele nasceu de novo lá sem o selo, sem o nível e sem a
// patente que ele já tinha — apareceu Bronze I, Nv. 1, 1.000
// pontos, sem verificado. Depois ele jogou e subiu até Ouro
// IV, saiu e ao entrar de novo voltou pra Ouro I: cópia velha
// do espelho Neon sobrescrevendo o progresso novo (a causa
// raiz tá corrigida na fusão de server/src/neon.ts, v215).
// A restauração só acontece com prova de posse da conta:
// senha certa no Entrar, chave do perfil salva no aparelho
// dele, ou ele abrindo como dono dentro do app. Só digitar o
// nome não restaura nada pra ninguém, e amigo com nome
// parecido não ganha selo nem ponto. Depois de restaurar, a
// conta sobe pro Neon na mesma ação durável (neonPush), e a
// fusão nova não deixa cópia velha rebaixar ela de novo.
// v216 (ele fez o deploy e continuou Bronze I, Nv. 1, 1.000
// pontos, sem verificado): duas travas impediam a v215 de
// pegar na conta pública — (1) a migração 0039 roda no banco
// local ANTES da baixa do Neon, então no Render ela pegou
// zero linhas e a baixa trouxe a cópia resetada; (2) a conta
// resetada nasceu depois do corte de data e sem selo, e a
// guarda de restoreOwnerProfile bloqueava justamente ela,
// mesmo com a senha certa no Entrar ou a chave salva no
// aparelho dele (prova de posse de verdade não forçava a
// restauração). Correção: reparo único pós-pull
// (repairOwnerMirrorRows, entre neonPull e neonPush de toda
// ação durável, só pra linha exata dele que já existia antes
// desta correção e só dentro da janela), marca de reparo
// espelhada no Neon (owner_repairs) pra piso de pontos
// aplicar uma vez só — derrota de verdade depois do reparo
// derruba normalmente — e prova de posse (senha certa, chave
// salva validada, dono no app) restaurando sem a trava de
// data. Senha guardada nunca é apagada nem trocada pelo
// reparo, derrotas nunca são apagadas, e nenhuma outra
// conta ganha selo, ponto ou nível com isso.
// v218 (print real do Render às 20:11, depois do deploy do
// commit 6c9f430 já Live): aba ENTRAR, perfil salvo
// danielserra, nome e senha preenchidos, e mesmo assim
// "Usuário não encontrado" — a linha da conta E o registro
// da chave salva sumiram do Render/Neon, então a prova da
// v217 não tinha onde conferir. A pedido explícito e
// urgente do próprio dono, que está presente pedindo pra
// recuperar só a conta dele, abre uma janela curta de
// reivindicação SÓ pro nome exato danielserra e SÓ enquanto
// não houver senha definida pra ele: a primeira ação durável
// depois do deploy recria/restaura a linha dele (ou o
// Entrar, se ela ainda não tiver sido recriada), o Entrar
// define a senha digitada uma vez e cai no lobby, e a
// janela fecha na hora em que a senha é definida — ou no
// prazo abaixo, o que vier primeiro. Ele entra
// imediatamente depois do deploy e não compartilha o link
// antes disso. Nome parecido não entra nesta janela, conta
// com senha definida nunca é redefinida por ela, e vencida
// a janela vale só a exigência normal (senha certa/chave
// válida). Mínimo coerente corrigido por ele: estava Ouro
// I com 1.785 pontos e 2 vitórias/0 derrotas e subiu
// jogando até Ouro IV; vitória no Ouro vale +70, então são
// pelo menos mais 5 vitórias — 1.785 + 5×70 = 2.135 pontos,
// 7 vitórias, 0 derrotas inventadas e XP 900 + 5×60 =
// 1.200. Valor maior comprovado no histórico guardado
// continua valendo; derrota conhecida nunca é apagada.
const OWNER_PROFILE_NAME_KEY = "danielserra";
// mínimo coerente do Ouro IV dele (ver v218 acima): se o
// histórico de partidas guardado provar valor maior que
// esse, vale o maior provado — nunca inventa além disso
const OWNER_RESTORE_POINTS = 2135; // Ouro IV (1.785 + 5 vitórias × 70)
// piso antigo (Ouro I, 1.785), que volta a valer depois da
// janela abaixo: passado o prazo da correção, derrota de
// verdade pode derrubar ele do Ouro IV normalmente, sem a
// restauração ficar segurando a patente pra sempre
const OWNER_RESTORE_POINTS_AFTER_WINDOW = 1785; // Ouro I
const OWNER_RESTORE_XP = 1200; // 900 + 5 vitórias × 60 de XP
const OWNER_RESTORE_WINS = 7; // 2 que ele já tinha + 5 da subida
// janela curta de reivindicação da conta apagada (v218):
// só até o fim do dia do pedido (2026-12-28 23:59:59 -03)
// e fecha antes disso assim que a senha dele for definida
// no Entrar; depois, só senha certa/chave válida, como
// qualquer conta
// JANELA REABERTA SÓ HOJE (v222, print do Render às 21:22
// de 2026-12-28): ele entrou certo às 20:48 com a senha
// definida, vieram os deploys de ID/amigos e o Entrar
// voltou a dizer "usuário não encontrado" pra danielserra.
// A causa raiz da persistência tá corrigida no espelho
// (neon.ts v222: conta append-only, baixa que falhou não
// vira "não existe", ações duráveis em fila).
// v223 (print do Render às 21:49 do mesmo dia): aba nova,
// SEM perfil salvo nesta aba e SEM token batendo, ENTRAR
// com danielserra continuou "usuário não encontrado" — a
// prova de aparelho da v222 (perfil salvo + token) era
// justamente o que ele não tinha naquela aba. A pedido
// explícito e urgente do próprio dono, a recuperação foi
// SIMPLIFICADA só pra hoje: até 2026-12-28 23:59:59 -03,
// ENTRAR (mode=login) com o nome EXATO danielserra
// recria/restaura só a conta dele (Ouro IV, 2.135 pontos,
// verificado, 1.200 XP = Nv. 7, 7 vitórias/0 derrotas, ID
// 10000001), define a senha digitada UMA vez, espelha pro
// Neon na mesma ação durável e cai no lobby — mesmo sem
// perfil salvo e sem token do aparelho. A marca
// OWNER_SIMPLE_CLAIM_MARK (owner_repairs, espelhada no
// Neon) é gravada nesse Entrar e FECHA a janela na hora:
// depois dela, e depois do prazo, só a senha certa abre a
// conta, como qualquer outra. Ele entra imediatamente
// depois do deploy e não compartilha o link antes disso.
// Nome parecido (danielserra1, danielserr...) não entra
// nesta janela, nenhuma outra conta ganha selo/ponto/ID
// com ela, e Criar Conta não reivindica nada.
// Janela vencida em 2026-12-28 23:59:59 -03 e FECHADA de vez
// (0 = nunca abre): só a senha certa ou a chave salva abre a
// conta do dono, como qualquer outra. Nome exato sozinho não
// define senha nem restaura nada.
const OWNER_CLAIM_UNTIL_MS = 0;
// marca de uso único da recuperação simplificada da v223:
// gravada no Entrar que define a senha (ou que entra com a
// senha já certa) e espelhada no Neon junto com a conta,
// pra redeploy/servidor novo não reabrir a janela
const OWNER_SIMPLE_CLAIM_MARK = "claim:danielserra:2026-12-28-entrar";
// ID numérico do dono: a conta dele é a primeira do jogo
// (o amigo dele já aparece com 10000002), então restauração
// da linha dele volta com 10000001 se ninguém mais tiver
// esse ID — amigo que já adicionou pelo ID continua achando
const OWNER_PLAYER_ID = 10_000_001;
// janela da restauração pro Ouro IV: 7 dias a partir do
// relato (2026-12-28 19:16 -03), tempo de publicar no
// Render/Fly e ele entrar de novo; vencida, o piso volta pro
// Ouro I de antes
const OWNER_OURO_IV_UNTIL_MS = 1799100972000; // 2027-01-04 19:16 -03
// só a conta dele que JÁ existia antes desta correção restaura
// (a que ele usa no link público, criada antes do reset no
// Render/Neon); conta nova com esse nome criada depois não
// ganha selo nenhum
const OWNER_RESTORE_CREATED_BEFORE_MS = 1798480860885;
// janela curta da recuperação pelo perfil salvo no aparelho
// (enterProfile): só pro dono recuperar a conta dele no
// Render/Neon, agora até o fim da janela do Ouro IV acima
// (2027-01-04 19:16 -03); vencida a janela, a porta fecha
// sozinha pra sempre e vale só senha/chave válida
const OWNER_RECOVERY_UNTIL_MS = OWNER_OURO_IV_UNTIL_MS;
// reparo pós-pull (v216): só linha exata dele que JÁ existia
// quando o print do reset chegou (2026-12-28 19:35 -03,
// Bronze I/1.000 no Render) — conta com esse nome criada
// depois desta correção não é reparada pelo espelho, só
// entra/restaura com prova de posse dentro da janela, igual
// a qualquer conta. O reparo aplica no deploy: na primeira
// ação durável depois de publicar (ele abrindo o jogo já
// basta), a linha que baixou do Neon volta pro mínimo
// coerente do Ouro IV/verificado e sobe reparada pro Neon
// na mesma ação.
const OWNER_REPAIR_CREATED_BEFORE_MS = 1798497600000; // 2026-12-28 19:40 -03
// ajuste pedido pelo dono em 2026-12-29: só a conta exata
// dele, só na Ranqueada Contra Bot, fica em Platina III
// (2.565 pontos). A Ranqueada Online não zera nem muda, e
// XP/histórico dos dois modos ficam como estão. Aplica uma
// vez (marca em owner_repairs, espelhada no Neon) depois da
// baixa do Neon — migração local sozinha pegaria zero linhas
// no servidor externo, igual ao reparo da v216 — e segura o
// valor contra cópia velha (celular/Neon com total anterior)
// só até ele terminar uma ranqueada contra bot: aí a marca
// de fim grava e vitória/derrota jogada vale normalmente,
// sem o ajuste ficar segurando a patente dele pra sempre.
// Ver applyOwnerBotRankAdjustment.
// Atualizado na noite do mesmo dia, na recuperação da conta
// dele (ver OWNER_ACCOUNT_RECOVERY_UNTIL_MS): ele jogou e
// subiu pra Platina IV, 2.655 pontos — é esse o valor que a
// recuperação restaura e que este ajuste segura contra
// cópia velha até a próxima ranqueada contra bot dele.
// Depois da recuperação ele entrou ("deu certo"), a Online
// ficou Bronze I/1.000 zerada como pedido, mas a Contra
// Bot voltou pra 1.000 (print do Meu Perfil): as marcas
// anteriores já tinham fechado (ajuste encerrado quando ele
// jogou e subiu pra Platina IV; recuperação encerrada
// quando ele entrou) e a cópia velha do espelho venceu sem
// trava nenhuma segurando os 2.655. A pedido dele, SÓ a
// Contra Bot da conta exata dele restaura de novo pra
// Platina IV, 2.655 — Online Bronze I/1.000 com
// estatísticas zeradas mantém como está, XP/histórico não
// mudam, nenhuma outra conta é tocada. A marca é NOVA
// ("-restore-2", mora em neon.ts porque a fusão/subida do
// espelho também respeita ela): recomeça a trava do zero,
// segura os 2.655 contra cópia velha do Neon/celular e só
// encerra quando ele terminar uma ranqueada contra bot
// DEPOIS desta marca — aí o desfecho já moveu os pontos a
// partir dos 2.655 e o progresso segue normal.
const OWNER_BOT_RANK_POINTS = OWNER_BOT_RANK_RESTORE_POINTS; // Platina IV, 2.655
const OWNER_BOT_RANK_MARK = OWNER_BOT_RANK_RESTORE_MARK;
const OWNER_BOT_RANK_DONE_MARK = OWNER_BOT_RANK_RESTORE_DONE_MARK;
// ajuste pedido pelo dono em 2026-12-29: só a conta exata
// dele, só na Ranqueada Online, fica em Bronze I
// (1.000 pontos). A Ranqueada Contra Bot mantém o valor
// dela, e XP/histórico dos dois modos ficam como estão.
// Aplica uma vez (marca em owner_repairs, espelhada no
// Neon) depois da baixa do Neon — migração local sozinha
// pegaria zero linhas no servidor externo, igual ao reparo
// da v216 — e segura o valor contra cópia velha
// (celular/Neon com o total anterior do online, que a
// fusão do espelho trataria como progresso dominante) só
// até ele terminar uma ranqueada online: aí a marca de fim
// grava e vitória/derrota jogada vale normalmente, sem o
// ajuste ficar segurando a patente dele pra sempre. O piso
// antigo do Ouro IV (restoreOwnerProfile) também não
// levanta o online de volta depois deste pedido.
// Ver applyOwnerOnlineRankAdjustment.
const OWNER_ONLINE_RANK_POINTS = 1000; // Bronze I
const OWNER_ONLINE_RANK_MARK =
  "online-rank:danielserra:2026-12-29-bronze-i-1000-restore-3";
const OWNER_ONLINE_RANK_DONE_MARK = `${OWNER_ONLINE_RANK_MARK}:done`;
// ajuste pedido pelo dono em 2026-12-29 (print do Meu
// Perfil: Ranqueada Online em Bronze I, 1.000 pontos, mas
// estatísticas ainda com 8 vitórias/1 derrota/9 partidas/
// 89%): só a conta exata dele, só as estatísticas da
// Ranqueada Online zeram — vitórias e derrotas do online
// em 0 (partidas sai delas: 0, aproveitamento sem
// partida fica "—" na tela). A
// Ranqueada Contra Bot mantém pontos e histórico dela, e
// pontos do online/XP/nível não mudam. Aplica uma vez
// (marca OWNER_ONLINE_STATS_RESET_MARK em owner_repairs,
// espelhada no Neon — a constante mora em neon.ts porque a
// fusão do espelho precisa dela pra cópia velha com o
// histórico antigo não ressuscitar o zero) depois da baixa
// do Neon, e segura o zero contra cópia velha só até ele
// terminar uma ranqueada online: aí a marca de fim grava e
// vitória/derrota jogada conta normalmente a partir do 0.
// O piso antigo de 7 vitórias da restauração
// (restoreOwnerProfile/repairOwnerMirrorRows) também não
// levanta o histórico de volta depois deste pedido.
// A primeira versão zerou só o nome exato e o registro
// antigo dele com o nome cortado ("danielser") ressuscitou
// as 7 vitórias em todo sync/tabela pelo "vale o maior" —
// no Render continuou 7V/0D com os pontos já em Bronze I.
// A marca nova ("-zero-2", em neon.ts) recomeça o zero
// cobrindo o nome cortado, a trava
// ownerOnlineStatsResetHoldActive segura o 0 no
// sync/tabela/desfecho enquanto ele não joga uma online, e
// o aviso onlineStatsReset/myOnlineStatsReset faz o
// celular adotar o histórico do servidor sem o cache
// local segurar as vitórias antigas na tela.
// Ver applyOwnerOnlineStatsReset.
const OWNER_ONLINE_STATS_RESET_DONE_MARK =
  `${OWNER_ONLINE_STATS_RESET_MARK}:done`;
// Recuperação da conta do dono pedida em 2026-12-29 à noite
// ("recupera minha conta", prints do Render às 19:52): só a
// conta exata danielserra sumiu de novo no servidor externo
// — ENTRAR com nome e senha dele respondeu "usuário não
// encontrado" e CRIAR CONTA recusou o nome por ser igual ao
// de um jogador do ranking, ou seja, a linha da conta
// (profiles) sumiu e só o registro dele no ranking
// (players) sobrou. Estado que ele confirmou pra recuperar:
// Ranqueada Contra Bot Platina IV, 2.655 pontos; Ranqueada
// Online Bronze I, 1.000 pontos, estatísticas do online
// zeradas (0 vitórias/0 derrotas); verificado; ID 10000001;
// e a senha dele entra. XP/nível e histórico da Contra Bot
// preservam o maior total conhecido dele (nada disso zera).
// Como funciona (applyOwnerAccountRecovery, entre a baixa
// do Neon e a ação, igual aos ajustes acima): se a linha da
// conta sumiu mas o registro dele no ranking existe, a
// conta é recriada sem senha já nesses valores (reaproveita
// o profile_id antigo quando ele aparece no histórico/
// marcas, pra chave salva no aparelho dele e o layout dos
// botões voltarem a valer); se a linha existe, os valores
// são restaurados nela e nos registros dele (nome exato e
// cortado). Senha: hash guardado que ainda exista nunca é
// apagado nem trocado — a senha dele entra direto. Sem
// hash (conta recriada), o Entrar define a senha digitada
// uma vez SÓ com prova do aparelho dele: perfil exato salvo
// neste celular (o cliente só manda a chave desse nome) e
// token deste aparelho batendo com o registro dele no
// ranking, ou chave salva validada no servidor como sendo
// dele, ou ele abrindo como dono dentro do app. Só saber o
// nome, de outro aparelho, não define senha nem abre a
// conta — a janela nome-só da v223 continua fechada. A
// marca OWNER_ACCOUNT_RECOVERY_MARK (neon.ts) faz a fusão
// do espelho respeitar os valores restaurados contra a
// cópia velha maior do Neon, e a marca de fim grava quando
// ele entra (senha certa ou definida) ou termina uma
// ranqueada depois da recuperação — daí em diante vale a
// regra normal e derrota/vitória jogada conta normalmente.
// Prazo: até 2026-12-31 23:59:59 -03 (tempo de publicar no
// Render e entrar); vencido, a recuperação para de segurar
// valores e de definir senha, e vale só a exigência normal.
// Nenhuma outra conta é criada, tocada ou ganha selo/ponto.
const OWNER_ACCOUNT_RECOVERY_UNTIL_MS = 1798772399000; // 2026-12-31 23:59:59 -03
const OWNER_RECOVERY_BOT_POINTS = OWNER_BOT_RANK_POINTS; // Platina IV, 2.655
// XP que ele tinha quando a conta estava certa (print das
// 23:30 de 2026-12-29: Nv. 9, 20/260 XP = 1.380 de XP
// total). A cópia antiga que o código velho ressuscitou
// tinha 1.200 (Nv. 8, 80/240); a recuperação "-restore-3"
// usa este piso pra nível não voltar atrás junto.
const OWNER_RECOVERY_XP = 1380;
const OWNER_RECOVERY_ONLINE_POINTS = OWNER_ONLINE_RANK_POINTS; // Bronze I, 1.000
// Recuperação de senha do dono pedida em 2026-12-30 01:24
// -03 ("Oque eu faço pra resolver isso da conta", print do
// link público às 01:20): a conta exata danielserra existe
// no servidor mas está SEM senha guardada, e neste celular/
// APK o perfil dele não está salvo — então o Criar Conta
// barrava ("perfil salvo em outro celular e ainda não tem
// senha") e sugeria danielserra1234, sem caminho pra ele
// voltar pra conta dele. A pedido dele, janela curta de uso
// único só hoje (2026-12-30 23:59:59 -03): ENTRAR com o nome
// EXATO danielserra, o código de recuperação secreto que a
// Muse passou só pra ele (no servidor fica só o hash dele,
// abaixo — saber o nome público não prova nada) e uma senha
// nova (mín. 4) define essa senha uma vez e entra na conta
// dele como ela está
// (patente/pontos/XP/histórico preservados, selo e ID
// 10000001 conferidos), e a marca abaixo fecha a janela na
// hora, espelhada no Neon junto com a senha. Trava
// importante: só vale se NENHUMA linha da conta tiver senha
// guardada — se a senha dele voltar a aparecer no servidor,
// ela confere normal e esta janela não troca nada. Nome
// parecido não entra, nenhuma outra conta é tocada, e ele
// entra logo depois do deploy, sem compartilhar o link
// antes disso. Vencido o prazo ou usada a marca, volta a
// exigência normal (senha certa ou chave salva).
const OWNER_PASSWORD_CLAIM_UNTIL_MS = 1798685999000; // 2026-12-30 23:59:59 -03
const OWNER_PASSWORD_CLAIM_MARK = "claim:danielserra:2026-12-30-senha";
// hash SHA-256 do código de recuperação de uso único que a
// Muse passou só pro dono (o código em si não fica no
// código-fonte nem no banco): sem ele, o nome exato sozinho
// não define senha nenhuma nesta janela
const OWNER_PASSWORD_CLAIM_CODE_HASH =
  "de8fe1031f74e5eacb777888c0f00a27ad02863bd01ab0a5f62ccab90e06aa8f";
// Resgate da conta quebrada do dono (b20261231-5, print de
// 2026-12-31 10:47: "usuário não encontrado" com o perfil
// danielserra salvo neste celular, depois de todas as
// janelas anteriores fecharem e a prova do aparelho nunca
// bater por causa do token que nascia novo a cada abertura
// — ver BUILD_MARKER). Janela curta, só até 2027-01-02
// 23:59:59 -03, só ENTRAR, só nome EXATO dele, e só no
// estado quebrado: nenhuma linha da conta com senha
// guardada (linha sumida ou sem hash), registro dele no
// ranking presente (a conta existiu de verdade) e prova de
// posse VALIDADA no servidor (chave salva amarrada ao nome
// dele pelo histórico, ou token do aparelho batendo com o
// registro dele — só apresentar uma chave qualquer nunca
// autoriza). A senha digitada
// vira a senha da conta uma vez, a marca de uso único fecha
// a janela na hora e espelha no Neon junto com a conta.
// Conta com senha guardada NUNCA entra aqui: a senha certa
// confere normal e senha errada continua errada. Nome
// parecido não ganha nada, nenhuma outra conta é tocada, e
// ele entra logo depois do deploy, sem compartilhar o link
// antes disso. Vencido o prazo ou usada a marca, vale só a
// prova de verdade (senha certa, chave validada, token do
// aparelho agora salvo no celular).
const OWNER_BROKEN_CLAIM_UNTIL_MS = 1798945199000; // 2027-01-02 23:59:59 -03
// b20261231-6 (print das 10:58, já na b5): marca nova,
// mesma janela curta, só ENTRAR, só nome EXATO dele e só no
// estado quebrado de verdade: nenhuma linha da conta com
// senha guardada E nenhuma cópia do hash no registro do
// ranking (se houver hash em qualquer lugar, vale a senha
// certa e este resgate não abre). A prova continua VALIDADA
// no servidor — chave salva emitida pelo servidor e
// amarrada a ele, inclusive órfã sem vínculo com outro nome
// (a novidade da b6: antes exigia vínculo positivo no
// histórico de partidas/marcas, que também some no espelho
// e era o que não fechava no aparelho real), ou token do
// aparelho batendo com o registro dele. Chave inventada,
// sem linha em profile_saves, nunca prova posse. A senha
// digitada vira a
// senha da conta uma vez, a marca fecha a janela na hora, a
// cópia do hash no ranking nasce junto (daí em diante a
// prova permanente é a senha) e ele entra logo depois do
// deploy, sem compartilhar o link antes disso. Nome
// parecido não ganha nada e nenhuma outra conta é tocada.
const OWNER_BROKEN_CLAIM_B6_MARK =
  "claim:danielserra:2026-12-31-conta-quebrada-b6";
// b20261231-7 (print já na b6: aviso verde, depois usuário
// não encontrado de novo). Diagnóstico no servidor real
// nesta data: getLeaderboard respondeu 0 jogadores e
// refreshProfile respondeu sem server_loading — a baixa do
// Neon tinha completado (ou o Neon está desligado neste
// servidor) e NÃO havia registro nenhum da conta: nem linha
// em profiles, nem registro em players, nem chave em
// profile_saves, nem hash pra conferir. Por isso nenhuma
// prova das b3-b6 fechava: todas conferiam contra um
// registro do servidor, e registro nenhum existia. Resgate
// de uso único, mesma janela curta (até 2027-01-02 23:59:59
// -03, ele entra logo depois do deploy, sem compartilhar o
// link antes): só ENTRAR, só nome EXATO dele, só com o
// perfil salvo neste aparelho apresentado (o cliente só
// manda a chave do perfil salvo com este nome), só sem hash
// guardado em lugar nenhum (com hash, vale a senha certa e
// este resgate não abre) e só com a baixa COMPLETA — baixa
// pendente/falhada continua server_loading, então conta de
// verdade ainda baixando do Neon nunca é recriada por cima
// nem tomada. A senha digitada vira a senha da conta uma
// vez, a conta volta no estado confirmado por ele (Contra
// Bot Platina V 2.790, Online Bronze I 1.000 com
// estatísticas zeradas, Nv. 10, verificado, ID 10000001), a
// marca fecha na hora e espelha no Neon junto com a conta,
// o registro do ranking e a cópia do hash. Nome parecido
// não ganha nada e nenhuma outra conta é tocada.
const OWNER_BROKEN_CLAIM_B7_MARK =
  "claim:danielserra:2026-12-31-servidor-vazio-b7";
// b20261231-9: o resgate do servidor vazio NÃO pede mais
// código de recuperação (pedido do dono depois do print na
// b8: entrar só com nome e senha). persistenceInfo provou
// que o Render estava sem NEON_DATABASE_URL válida — a
// conta não tinha onde morar — então, configurada a
// variável, ou a conta está no Neon e a senha certa entra
// normal, ou o Neon está vazio e este resgate recria a
// conta exata dele uma única vez. Travas que ficam: só
// ENTRAR, só nome EXATO, só com o perfil salvo neste
// aparelho apresentado, só sem hash guardado em lugar
// nenhum (com hash, vale a senha certa e isto não abre),
// só com a baixa do Neon completa provando que não há
// conta guardada pra tomar, janela curta e marca de uso
// único que fecha na hora; o sucesso só responde depois da
// subida confirmada com leitura de volta (b8), então a
// conta recriada já nasce durável e sobrevive a reinício.
// Ele entra logo depois do deploy, sem compartilhar o link
// antes disso. Nome parecido não ganha nada.
const OWNER_BROKEN_CLAIM_B9_MARK =
  "claim:danielserra:2026-12-31-servidor-vazio-b9-sem-codigo";
const OWNER_BROKEN_CLAIM_B9_UNTIL_MS = 1799117999000; // 2027-01-04 23:59:59 -03
// b20261231-10: mesma janela curta, marca nova. O print
// depois da variável certa provou Neon ok mas vazio e
// nenhum perfil salvo neste navegador; exigir essa chave
// era a trava que impedia o resgate de disparar.
const OWNER_BROKEN_CLAIM_B10_MARK =
  "claim:danielserra:2026-12-31-neon-vazio-b10-sem-perfil-salvo";
async function ownerRecoveryCodeOk(
  raw: string | undefined,
): Promise<boolean> {
  const code = (raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 12) return false;
  const bytes = new TextEncoder().encode(
    `rush-strike-owner-recovery-2026-12-30:${code}`,
  );
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return toHex(new Uint8Array(digest)) === OWNER_PASSWORD_CLAIM_CODE_HASH;
}
function isOwnerProfileName(name: string): boolean {
  return nameKey(name) === OWNER_PROFILE_NAME_KEY;
}

// marcas de reparo único já aplicadas (owner_repairs,
// espelhada no Neon): piso de pontos da restauração só
// levanta registro sem marca; com marca, derrota de verdade
// vale e ninguém fica segurando a patente dele pra sempre.
// O valor é a hora em que a marca gravou (repaired_at), pra
// ajuste com prazo (Ranqueada Bot do dono) saber o que já
// aconteceu depois dele
async function ownerRepairMarks(ctx: Ctx): Promise<Map<string, number>> {
  // fail-soft (v224): tabela de marcas ausente/ilegível no
  // banco local standalone não pode estourar o Entrar com
  // erro genérico — sem marca legível, a janela de hoje do
  // dono continua valendo até o prazo e a autocura do schema
  // (ensureLocalDurableSchema) recria a tabela pra próxima
  try {
    const db = ctx.db<typeof schema>();
    const rows = await db.select().from(schema.ownerRepairs);
    return new Map(rows.map((r) => [r.subject, r.repairedAt]));
  } catch (error) {
    console.warn(
      "Marcas de reparo ilegíveis agora, seguindo sem elas nesta ação.",
      error instanceof Error ? error.message : error,
    );
    return new Map();
  }
}
async function markOwnerRepaired(
  ctx: Ctx,
  subjects: string[],
  now: number,
): Promise<void> {
  if (subjects.length === 0) return;
  // fail-soft igual à leitura (v224): gravar a marca falhar
  // não derruba quem acabou de entrar/restaurar; a próxima
  // ação durável tenta gravar de novo e o prazo da janela
  // fecha a recuperação de qualquer jeito
  try {
    const db = ctx.db<typeof schema>();
    for (const subject of subjects) {
      await db
        .insert(schema.ownerRepairs)
        .values({ subject, repairedAt: now, updatedAt: now })
        .onConflictDoNothing();
    }
  } catch (error) {
    console.warn(
      "Marca de reparo não gravou agora, tento de novo na próxima ação.",
      error instanceof Error ? error.message : error,
    );
  }
}
// Ajuste da Ranqueada Contra Bot do dono (2026-12-29, ver
// OWNER_BOT_RANK_POINTS): roda entre neonPull e neonPush de
// toda ação durável, igual ao reparo da v216. Só a conta
// exata danielserra (perfis repetidos dela e registros do
// ranking dele, nome exato e cortado), só a coluna
// points_bot — online (Bronze I/1.000, estatísticas
// zeradas), XP e histórico intactos, nenhuma outra conta
// é tocada. Marca nova "-restore-2": a anterior já tinha
// encerrado e a Contra Bot dele voltou pra 1.000 depois da
// recuperação da conta (ver OWNER_BOT_RANK_MARK).
// Enquanto ele não termina uma ranqueada contra bot depois
// do ajuste, cada ação durável reconfere o valor: cópia
// velha do Neon/celular com total anterior do modo bot
// (a fusão do espelho trata total menor sem histórico novo
// como snapshot antigo e restauraria o valor de antes) não
// desfaz o pedido dele. Terminou uma contra bot (vitória,
// derrota ou abandono resolvido depois da marca), grava a
// marca de fim e nunca mais segura: o desfecho já aplicou
// +45/−25 da Platina sobre os 2.655 e o progresso segue
// normal. Sem linha exata neste banco ainda (baixa do Neon
// pendente), não grava marca nenhuma e tenta de novo na
// próxima ação — ajuste não nasce em conta que não chegou.
let ownerBotRankDone = false;
let ownerBotRankRetryAt = 0;
async function applyOwnerBotRankAdjustment(ctx: Ctx): Promise<void> {
  if (ownerBotRankDone) return;
  const now = Date.now();
  if (now < ownerBotRankRetryAt) return;
  try {
    const marks = await ownerRepairMarks(ctx);
    if (marks.has(OWNER_BOT_RANK_DONE_MARK)) {
      ownerBotRankDone = true;
      return;
    }
    const db = ctx.db<typeof schema>();
    const exactProfiles = (await db.select().from(schema.profiles)).filter(
      (a) => isOwnerProfileName(a.name),
    );
    // registros dele no ranking: nome exato E o nome cortado
    // de aparelho antigo ("danielser" etc. — mesmo jogador,
    // funde no grupo dele na tabela). Só o exato deixava o
    // cortado com o total velho ressuscitando no sync/tabela,
    // igual aconteceu no zero das estatísticas online.
    const exactPlayers = (await db.select().from(schema.players)).filter(
      (p) =>
        isOwnerProfileName(p.name) ||
        isTruncatedVariant(p.name, OWNER_PROFILE_NAME_KEY),
    );
    if (exactProfiles.length === 0 && exactPlayers.length === 0) {
      ownerBotRankRetryAt = now + 30_000;
      return;
    }
    const startedAt = marks.get(OWNER_BOT_RANK_MARK);
    if (startedAt !== undefined) {
      // já jogou ranqueada contra bot depois do ajuste? O
      // desfecho dela (settleRankedMatch) já moveu os pontos
      // a partir dos 2.655 — ajuste encerrado, marca de fim
      // espelha no Neon e redeploy não reaplica
      const exactIds = new Set(exactProfiles.map((a) => a.profileId));
      const matchRows = await db.select().from(schema.rankedMatches);
      const playedBotAfter = matchRows.some(
        (r) =>
          r.kind === "bot" &&
          (r.status === "won" ||
            r.status === "lost" ||
            r.status === "forfeited") &&
          r.resolvedAt !== null &&
          r.resolvedAt > startedAt &&
          ((r.profileId !== null && exactIds.has(r.profileId)) ||
            (r.name !== null && isOwnerProfileName(r.name))),
      );
      if (playedBotAfter) {
        await markOwnerRepaired(ctx, [OWNER_BOT_RANK_DONE_MARK], now);
        ownerBotRankDone = true;
        return;
      }
    }
    // Piso, nunca teto (2026-12-31): total acima dos 2.655
    // é progresso jogado depois da restauração (Platina V,
    // 2.790 no print dele) — a restauração encerra em vez
    // de forçar 2.655 de volta. Era esse teto, rearmado a
    // cada reinício sem a marca de fim no Neon, que fazia
    // a patente "sempre voltar pro mesmo lugar".
    const progressedBeyondRestore = [...exactProfiles, ...exactPlayers].some(
      (row) => pointsOf(row, "bot") > OWNER_BOT_RANK_POINTS,
    );
    if (progressedBeyondRestore) {
      await markOwnerRepaired(ctx, [OWNER_BOT_RANK_DONE_MARK], now);
      ownerBotRankDone = true;
      return;
    }
    let changed = false;
    for (const profile of exactProfiles) {
      if (pointsOf(profile, "bot") < OWNER_BOT_RANK_POINTS) {
        await db
          .update(schema.profiles)
          .set({ pointsBot: OWNER_BOT_RANK_POINTS, updatedAt: now })
          .where(eq(schema.profiles.profileId, profile.profileId));
        changed = true;
      }
    }
    for (const player of exactPlayers) {
      if (pointsOf(player, "bot") < OWNER_BOT_RANK_POINTS) {
        await db
          .update(schema.players)
          .set({ pointsBot: OWNER_BOT_RANK_POINTS, updatedAt: now })
          .where(eq(schema.players.token, player.token));
        changed = true;
      }
    }
    if (startedAt === undefined) {
      await markOwnerRepaired(ctx, [OWNER_BOT_RANK_MARK], now);
    }
    if (changed) ctx.invalidateQueries();
  } catch (error) {
    // ajuste nunca derruba a ação do jogador: tenta de novo
    // na próxima ação durável
    ownerBotRankRetryAt = now + 30_000;
    console.warn(
      "Ajuste da Ranqueada Bot do dono não aplicou agora, tento de novo na próxima ação.",
      error instanceof Error ? error.message : error,
    );
  }
}
// Ajuste da Ranqueada Online do dono (2026-12-29, ver
// OWNER_ONLINE_RANK_POINTS): roda entre neonPull e neonPush
// de toda ação durável, igual ao ajuste do modo bot. Só
// linhas do nome exato danielserra (perfis repetidos e
// registros do ranking dele), só a coluna points — Contra
// Bot, XP e histórico intactos, nenhuma outra conta é
// tocada. Enquanto ele não termina uma ranqueada online
// depois do ajuste, cada ação durável reconfere o valor:
// cópia velha do Neon com o total anterior (2.185, Ouro IV)
// domina a cópia de 1.000 na fusão do espelho e restauraria
// a patente antiga, e celular com o total velho sincronizando
// subiria de novo pelo clamp de uma partida. Terminou uma
// online (vitória, derrota ou abandono resolvido depois da
// marca), grava a marca de fim e nunca mais segura: o
// desfecho já aplicou o ganho/perda do Bronze sobre os
// 1.000 e o progresso segue normal. Sem linha exata neste
// banco ainda (baixa do Neon pendente), não grava marca
// nenhuma e tenta de novo na próxima ação — ajuste não
// nasce em conta que não chegou.
let ownerOnlineRankDone = false;
let ownerOnlineRankRetryAt = 0;
async function applyOwnerOnlineRankAdjustment(ctx: Ctx): Promise<void> {
  if (ownerOnlineRankDone) return;
  const now = Date.now();
  if (now < ownerOnlineRankRetryAt) return;
  try {
    const marks = await ownerRepairMarks(ctx);
    if (marks.has(OWNER_ONLINE_RANK_DONE_MARK)) {
      ownerOnlineRankDone = true;
      return;
    }
    const db = ctx.db<typeof schema>();
    const exactProfiles = (await db.select().from(schema.profiles)).filter(
      (a) => isOwnerProfileName(a.name),
    );
    const exactPlayers = (await db.select().from(schema.players)).filter(
      (p) => isOwnerProfileName(p.name),
    );
    if (exactProfiles.length === 0 && exactPlayers.length === 0) {
      ownerOnlineRankRetryAt = now + 30_000;
      return;
    }
    const startedAt = marks.get(OWNER_ONLINE_RANK_MARK);
    if (startedAt !== undefined) {
      // já jogou ranqueada online depois do ajuste? O
      // desfecho dela (settleRankedMatch) já moveu os pontos
      // a partir dos 1.000 — ajuste encerrado, marca de fim
      // espelha no Neon e redeploy não reaplica
      const exactIds = new Set(exactProfiles.map((a) => a.profileId));
      const matchRows = await db.select().from(schema.rankedMatches);
      const playedOnlineAfter = matchRows.some(
        (r) =>
          r.kind === "online" &&
          (r.status === "won" ||
            r.status === "lost" ||
            r.status === "forfeited") &&
          r.resolvedAt !== null &&
          r.resolvedAt > startedAt &&
          ((r.profileId !== null && exactIds.has(r.profileId)) ||
            (r.name !== null && isOwnerProfileName(r.name))),
      );
      if (playedOnlineAfter) {
        await markOwnerRepaired(ctx, [OWNER_ONLINE_RANK_DONE_MARK], now);
        ownerOnlineRankDone = true;
        return;
      }
    }
    let changed = false;
    for (const profile of exactProfiles) {
      if (pointsOf(profile, "online") !== OWNER_ONLINE_RANK_POINTS) {
        await db
          .update(schema.profiles)
          .set({ points: OWNER_ONLINE_RANK_POINTS, updatedAt: now })
          .where(eq(schema.profiles.profileId, profile.profileId));
        changed = true;
      }
    }
    for (const player of exactPlayers) {
      if (pointsOf(player, "online") !== OWNER_ONLINE_RANK_POINTS) {
        await db
          .update(schema.players)
          .set({ points: OWNER_ONLINE_RANK_POINTS, updatedAt: now })
          .where(eq(schema.players.token, player.token));
        changed = true;
      }
    }
    if (startedAt === undefined) {
      await markOwnerRepaired(ctx, [OWNER_ONLINE_RANK_MARK], now);
    }
    if (changed) ctx.invalidateQueries();
  } catch (error) {
    // ajuste nunca derruba a ação do jogador: tenta de novo
    // na próxima ação durável
    ownerOnlineRankRetryAt = now + 30_000;
    console.warn(
      "Ajuste da Ranqueada Online do dono não aplicou agora, tento de novo na próxima ação.",
      error instanceof Error ? error.message : error,
    );
  }
}
// Zero das estatísticas da Ranqueada Online do dono
// (2026-12-29, ver OWNER_ONLINE_STATS_RESET_MARK): roda
// entre neonPull e neonPush de toda ação durável, igual aos
// ajustes de patente. Só linhas do nome exato danielserra
// (perfis repetidos e registros do ranking dele), só as
// colunas wins/losses do online — Contra Bot
// (wins_bot/losses_bot), pontos e XP intactos, nenhuma
// outra conta é tocada. Enquanto ele não termina uma
// ranqueada online depois do zero, cada ação durável
// reconfere: cópia velha do Neon/celular com o histórico
// antigo (8V/1D) não desfaz o pedido dele — a fusão do
// espelho já respeita a marca (neon.ts), e esta reconferência
// cobre a cópia que baixar antes da marca chegar neste
// servidor. Terminou uma online (vitória, derrota ou
// abandono resolvido depois da marca), grava a marca de fim
// e nunca mais segura: o desfecho já somou a partir do 0 e
// o histórico segue normal. Sem linha exata neste banco
// ainda (baixa do Neon pendente), não grava marca nenhuma e
// tenta de novo na próxima ação — zero não nasce em conta
// que não chegou.
let ownerOnlineStatsResetDone = false;
let ownerOnlineStatsResetRetryAt = 0;
async function applyOwnerOnlineStatsReset(ctx: Ctx): Promise<void> {
  if (ownerOnlineStatsResetDone) return;
  const now = Date.now();
  if (now < ownerOnlineStatsResetRetryAt) return;
  try {
    const marks = await ownerRepairMarks(ctx);
    if (marks.has(OWNER_ONLINE_STATS_RESET_DONE_MARK)) {
      ownerOnlineStatsResetDone = true;
      return;
    }
    const db = ctx.db<typeof schema>();
    // linhas dele: nome exato E o nome cortado de aparelho
    // antigo ("danielser" etc. — mesmo jogador, funde no
    // grupo dele na tabela). A primeira versão do zero só
    // pegava o nome exato e o registro cortado continuou
    // com as 7 vitórias, ressuscitando o histórico em todo
    // sync pelo "vale o maior" — no Render ficou 7V/0D
    // mesmo com os pontos já em Bronze I. Só wins/losses
    // do online dessas linhas zeram; Contra Bot, pontos e
    // XP delas e de todo mundo ficam como estão.
    const isOwnerRow = (name: string) =>
      isOwnerProfileName(name) ||
      isTruncatedVariant(name, OWNER_PROFILE_NAME_KEY);
    const exactProfiles = (await db.select().from(schema.profiles)).filter(
      (a) => isOwnerRow(a.name),
    );
    const exactPlayers = (await db.select().from(schema.players)).filter(
      (p) => isOwnerRow(p.name),
    );
    if (exactProfiles.length === 0 && exactPlayers.length === 0) {
      ownerOnlineStatsResetRetryAt = now + 30_000;
      return;
    }
    const startedAt = marks.get(OWNER_ONLINE_STATS_RESET_MARK);
    if (startedAt !== undefined) {
      // já jogou ranqueada online depois do zero? O desfecho
      // dela (settleRankedMatch) já somou vitória/derrota a
      // partir do 0 — ajuste encerrado, marca de fim espelha
      // no Neon e redeploy não reaplica nem apaga o que ele
      // jogou depois
      const exactIds = new Set(exactProfiles.map((a) => a.profileId));
      const matchRows = await db.select().from(schema.rankedMatches);
      const playedOnlineAfter = matchRows.some(
        (r) =>
          r.kind === "online" &&
          (r.status === "won" ||
            r.status === "lost" ||
            r.status === "forfeited") &&
          r.resolvedAt !== null &&
          r.resolvedAt > startedAt &&
          ((r.profileId !== null && exactIds.has(r.profileId)) ||
            (r.name !== null && isOwnerProfileName(r.name))),
      );
      if (playedOnlineAfter) {
        await markOwnerRepaired(
          ctx,
          [OWNER_ONLINE_STATS_RESET_DONE_MARK],
          now,
        );
        ownerOnlineStatsResetDone = true;
        return;
      }
    }
    let changed = false;
    for (const profile of exactProfiles) {
      if (profile.wins !== 0 || profile.losses !== 0) {
        await db
          .update(schema.profiles)
          .set({ wins: 0, losses: 0, updatedAt: now })
          .where(eq(schema.profiles.profileId, profile.profileId));
        changed = true;
      }
    }
    for (const player of exactPlayers) {
      if (player.wins !== 0 || player.losses !== 0) {
        await db
          .update(schema.players)
          .set({ wins: 0, losses: 0, updatedAt: now })
          .where(eq(schema.players.token, player.token));
        changed = true;
      }
    }
    if (startedAt === undefined) {
      await markOwnerRepaired(ctx, [OWNER_ONLINE_STATS_RESET_MARK], now);
    }
    if (changed) ctx.invalidateQueries();
  } catch (error) {
    // ajuste nunca derruba a ação do jogador: tenta de novo
    // na próxima ação durável
    ownerOnlineStatsResetRetryAt = now + 30_000;
    console.warn(
      "Zero das estatísticas online do dono não aplicou agora, tento de novo na próxima ação.",
      error instanceof Error ? error.message : error,
    );
  }
}
// Recuperação da conta do dono (2026-12-29 à noite, ver
// OWNER_ACCOUNT_RECOVERY_UNTIL_MS): roda entre a baixa do
// Neon e a ação, depois dos ajustes de patente/estatísticas
// (é ela que manda no estado final). Só a conta exata
// danielserra e os registros dele no ranking (nome exato e
// cortado): Contra Bot Platina IV 2.655, Online Bronze I
// 1.000 com estatísticas do online zeradas, verificado, ID
// 10000001 se estiver livre ou já for dele. XP e histórico
// da Contra Bot preservam o maior total conhecido dele.
// Linha da conta sumida com registro dele no ranking: a
// conta é recriada sem senha nesses valores, reaproveitando
// o profile_id antigo quando ele aparece no histórico de
// partidas/marcas (chave salva no aparelho dele e layout
// dos botões voltam a valer) — a senha quem define é o
// Entrar dele, com prova do aparelho (ver enterProfile), e
// hash guardado que ainda exista nunca é tocado aqui.
// Enquanto ele não entra nem termina uma ranqueada depois
// da recuperação, cada ação durável reconfere os valores:
// cópia velha do Neon/celular não desfaz o estado que ele
// confirmou (a fusão do espelho também respeita a marca —
// neon.ts). Entrou ou jogou, a marca de fim grava (aqui ou
// no enterProfile) e nunca mais segura: o progresso segue
// normal a partir dos valores recuperados. Sem linha nem
// registro dele neste banco ainda (baixa do Neon pendente),
// não cria nada do nada e tenta de novo na próxima ação —
// recuperação não nasce em servidor que ainda não viu a
// conta dele, e nenhuma outra conta é tocada.
let ownerAccountRecoveryDone = false;
let ownerAccountRecoveryRetryAt = 0;
async function applyOwnerAccountRecovery(ctx: Ctx): Promise<void> {
  if (ownerAccountRecoveryDone) return;
  const now = Date.now();
  if (now >= OWNER_ACCOUNT_RECOVERY_UNTIL_MS) {
    ownerAccountRecoveryDone = true;
    return;
  }
  if (now < ownerAccountRecoveryRetryAt) return;
  try {
    const marks = await ownerRepairMarks(ctx);
    if (marks.has(OWNER_ACCOUNT_RECOVERY_DONE_MARK)) {
      ownerAccountRecoveryDone = true;
      return;
    }
    const db = ctx.db<typeof schema>();
    const allProfiles = await db.select().from(schema.profiles);
    const allPlayers = await db.select().from(schema.players);
    const exactProfiles = allProfiles.filter((a) =>
      isOwnerProfileName(a.name),
    );
    const isOwnerRow = (name: string) =>
      isOwnerProfileName(name) ||
      isTruncatedVariant(name, OWNER_PROFILE_NAME_KEY);
    const ownerPlayers = allPlayers.filter((p) => isOwnerRow(p.name));
    const exactPlayers = ownerPlayers.filter((p) =>
      isOwnerProfileName(p.name),
    );
    if (exactProfiles.length === 0 && exactPlayers.length === 0) {
      // conta ainda baixando do Neon: tenta de novo em 3s,
      // não 30s — a espera longa deixava o Entrar seguinte
      // (já com a baixa pronta) sem recuperação/piso e ele
      // respondia "usuário não encontrado" (print 10:24)
      ownerAccountRecoveryRetryAt = now + 3_000;
      return;
    }
    const startedAt = marks.get(OWNER_ACCOUNT_RECOVERY_MARK);
    if (startedAt !== undefined) {
      // já terminou uma ranqueada depois da recuperação? O
      // desfecho dela já moveu pontos/histórico a partir dos
      // valores recuperados — recuperação encerrada, marca
      // de fim espelha no Neon e redeploy não reaplica
      const exactIds = new Set(exactProfiles.map((a) => a.profileId));
      const matchRows = await db.select().from(schema.rankedMatches);
      const playedAfter = matchRows.some(
        (r) =>
          (r.status === "won" ||
            r.status === "lost" ||
            r.status === "forfeited") &&
          r.resolvedAt !== null &&
          r.resolvedAt > startedAt &&
          ((r.profileId !== null && exactIds.has(r.profileId)) ||
            (r.name !== null && isOwnerProfileName(r.name))),
      );
      if (playedAfter) {
        await markOwnerRepaired(
          ctx,
          [OWNER_ACCOUNT_RECOVERY_DONE_MARK],
          now,
        );
        ownerAccountRecoveryDone = true;
        return;
      }
    }
    // maior total conhecido dele do que NÃO zera: XP/nível e
    // histórico da Contra Bot
    const xp = Math.max(
      OWNER_RECOVERY_XP,
      ...exactProfiles.map((a) => a.xp),
      ...ownerPlayers.map((p) => p.xp),
    );
    const winsBot = Math.max(
      0,
      ...exactProfiles.map((a) => winsOf(a, "bot")),
      ...ownerPlayers.map((p) => winsOf(p, "bot")),
    );
    const lossesBot = Math.max(
      0,
      ...exactProfiles.map((a) => lossesOf(a, "bot")),
      ...ownerPlayers.map((p) => lossesOf(p, "bot")),
    );
    const ownerIdFree = !allProfiles.some(
      (a) => a.playerId === OWNER_PLAYER_ID && !isOwnerProfileName(a.name),
    );
    let changed = false;
    if (exactProfiles.length === 0) {
      // conta sumida, registro dele no ranking presente: só
      // recria com a baixa do Neon em dia — no local parcial
      // a linha de verdade pode ainda estar pra baixar, e
      // recriar outra duplicaria a conta dele
      if (neonMirrorState().pullFailed) {
        ownerAccountRecoveryRetryAt = now + 30_000;
        return;
      }
      // profile_id antigo dele, se der pra provar pelo
      // histórico guardado: partida ranqueada no nome exato
      // dele ou marca de reparo de um perfil dele. Reusar o
      // ID faz a chave salva no aparelho dele e o layout dos
      // botões (profile_control_spots) voltarem a valer
      const matchRows = await db.select().from(schema.rankedMatches);
      const candidateIds = [
        ...matchRows
          .filter(
            (r) =>
              r.profileId !== null &&
              r.name !== null &&
              isOwnerProfileName(r.name),
          )
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .map((r) => r.profileId as string),
        ...[...marks.entries()]
          .filter(([subject]) => subject.startsWith("profile:"))
          .sort((a, b) => b[1] - a[1])
          .map(([subject]) => subject.slice("profile:".length)),
      ];
      let profileId =
        candidateIds.find(
          (id) => !allProfiles.some((a) => a.profileId === id),
        ) ?? null;
      for (let attempt = 0; attempt < 12 && !profileId; attempt++) {
        const candidate = await newProfileId(
          `${randomProfileCode()}-${randomProfileCode()}`,
        );
        if (!allProfiles.some((a) => a.profileId === candidate)) {
          profileId = candidate;
        }
      }
      if (!profileId) {
        ownerAccountRecoveryRetryAt = now + 30_000;
        return;
      }
      const createdAt = Math.min(
        now,
        ...exactPlayers.map((p) => p.createdAt),
      );
      const profile: ProfileRow = {
        profileId,
        name: OWNER_PROFILE_NAME_KEY,
        // sem senha por enquanto: quem define é o Entrar
        // dele, uma vez, com prova do aparelho dele — e aí a
        // recuperação fecha (marca de fim no enterProfile)
        passwordHash: null,
        points: OWNER_RECOVERY_ONLINE_POINTS,
        pointsBot: OWNER_RECOVERY_BOT_POINTS,
        winsBot,
        lossesBot,
        xp,
        wins: 0,
        losses: 0,
        country: exactPlayers[0]?.country ?? "BR",
        verified: 1,
        playerId: ownerIdFree ? OWNER_PLAYER_ID : null,
        avatarBlobKey: null,
        setWeapon: null,
        setRedWeapon: null,
        setFps: null,
        setQuality: null,
        setShowFps: null,
        setMusicOn: null,
        setArena: null,
        setCharacter: marks.has(OWNER_PROGRESS_FLOOR_MARK)
          ? null
          : OWNER_PROGRESS_FLOOR_CHARACTER,
        setRedCharacter: null,
        setSkin: null,
        setDifficulty: null,
        // menu mostrando a patente da Contra Bot (Diamante
        // I), que era a que ele tinha colocado
        setRankedKind: "bot",
        setControlsOpacity: null,
        createdAt,
        updatedAt: now,
      };
      await db.insert(schema.profiles).values(profile);
      exactProfiles.push(profile);
      changed = true;
    }
    for (const profile of exactProfiles) {
      const patch: Partial<ProfileRow> = {};
      if (normalizePoints(profile.points) !== OWNER_RECOVERY_ONLINE_POINTS) {
        patch.points = OWNER_RECOVERY_ONLINE_POINTS;
      }
      // piso, nunca teto: total do bot acima dos 2.655 é
      // progresso jogado depois da recuperação (Platina V)
      if (pointsOf(profile, "bot") < OWNER_RECOVERY_BOT_POINTS) {
        patch.pointsBot = OWNER_RECOVERY_BOT_POINTS;
      }
      if (profile.wins !== 0) patch.wins = 0;
      if (profile.losses !== 0) patch.losses = 0;
      if (winsOf(profile, "bot") !== winsBot) patch.winsBot = winsBot;
      if (lossesOf(profile, "bot") !== lossesBot) {
        patch.lossesBot = lossesBot;
      }
      if (profile.xp !== xp) patch.xp = xp;
      if (profile.verified !== 1) patch.verified = 1;
      if (ownerIdFree && profile.playerId !== OWNER_PLAYER_ID) {
        patch.playerId = OWNER_PLAYER_ID;
      }
      if (profile.setRankedKind === null) patch.setRankedKind = "bot";
      if (Object.keys(patch).length > 0) {
        await db
          .update(schema.profiles)
          .set({ ...patch, updatedAt: now })
          .where(eq(schema.profiles.profileId, profile.profileId));
        changed = true;
      }
    }
    for (const player of ownerPlayers) {
      const patch: Partial<(typeof ownerPlayers)[number]> = {};
      if (normalizePoints(player.points) !== OWNER_RECOVERY_ONLINE_POINTS) {
        patch.points = OWNER_RECOVERY_ONLINE_POINTS;
      }
      if (pointsOf(player, "bot") < OWNER_RECOVERY_BOT_POINTS) {
        patch.pointsBot = OWNER_RECOVERY_BOT_POINTS;
      }
      if (player.wins !== 0) patch.wins = 0;
      if (player.losses !== 0) patch.losses = 0;
      if (winsOf(player, "bot") !== winsBot) patch.winsBot = winsBot;
      if (lossesOf(player, "bot") !== lossesBot) {
        patch.lossesBot = lossesBot;
      }
      if (player.xp !== xp) patch.xp = xp;
      if (Object.keys(patch).length > 0) {
        await db
          .update(schema.players)
          .set({ ...patch, updatedAt: now })
          .where(eq(schema.players.token, player.token));
        changed = true;
      }
    }
    if (startedAt === undefined) {
      await markOwnerRepaired(ctx, [OWNER_ACCOUNT_RECOVERY_MARK], now);
    }
    if (changed) ctx.invalidateQueries();
  } catch (error) {
    // recuperação nunca derruba a ação do jogador: tenta de
    // novo na próxima ação durável
    ownerAccountRecoveryRetryAt = now + 30_000;
    console.warn(
      "Recuperação da conta do dono não aplicou agora, tento de novo na próxima ação.",
      error instanceof Error ? error.message : error,
    );
  }
}
// Piso do progresso provado do dono (2026-12-31, prints
// dele): na b20261231-7 ele entrou, jogou e subiu pra
// Diamante I com 2.955 pontos na Ranqueada Contra Bot,
// Nv. 11, Bebê Stive equipado — e ao reabrir depois do
// HTTP 503 a conta tinha sumido de novo, pedindo código de
// recuperação. Só a conta exata danielserra (e os registros
// dele no ranking, nome exato e cortado) ganha PISO de
// 2.955 pontos no modo bot e 1.900 de XP (começo do
// Nv. 11), com o Bebê Stive equipado uma vez: aplica uma
// vez depois da baixa do Neon, grava a marca nova e sobe
// pro Neon confirmado na mesma ação. Piso, nunca teto nem
// valor forçado: total maior já guardado fica, derrota
// jogada depois derruba normalmente e trocar de personagem
// depois não é desfeito — a marca impede reaplicar.
// Online, histórico e qualquer outra conta não são tocados,
// e XP/vitórias/derrotas não são inventados além do piso
// mínimo do nível provado.
const OWNER_PROGRESS_FLOOR_MARK =
  "progress-floor:danielserra:2026-12-31-diamante-i-2955-nv11-bebe-stive";
const OWNER_PROGRESS_FLOOR_POINTS_BOT = 2955; // Diamante I
const OWNER_PROGRESS_FLOOR_XP = 1900; // começo do Nv. 11
const OWNER_PROGRESS_FLOOR_CHARACTER = "bebe-stive" as const;
let ownerProgressFloorDone = false;
let ownerProgressFloorRetryAt = 0;
async function applyOwnerProgressFloor(ctx: Ctx): Promise<void> {
  if (ownerProgressFloorDone) return;
  const now = Date.now();
  if (now < ownerProgressFloorRetryAt) return;
  try {
    const marks = await ownerRepairMarks(ctx);
    if (marks.has(OWNER_PROGRESS_FLOOR_MARK)) {
      ownerProgressFloorDone = true;
      return;
    }
    const db = ctx.db<typeof schema>();
    const exactProfiles = (await db.select().from(schema.profiles)).filter(
      (a) => isOwnerProfileName(a.name),
    );
    const ownerPlayers = (await db.select().from(schema.players)).filter(
      (p) =>
        isOwnerProfileName(p.name) ||
        isTruncatedVariant(p.name, OWNER_PROFILE_NAME_KEY),
    );
    if (exactProfiles.length === 0 && ownerPlayers.length === 0) {
      // conta ainda não baixou do Neon: não grava marca e
      // tenta de novo em 3s (30s deixava o Entrar seguinte
      // sem o piso, com a patente velha na tela)
      ownerProgressFloorRetryAt = now + 3_000;
      return;
    }
    let changed = false;
    for (const profile of exactProfiles) {
      const patch: Partial<ProfileRow> = {};
      if (pointsOf(profile, "bot") < OWNER_PROGRESS_FLOOR_POINTS_BOT) {
        patch.pointsBot = OWNER_PROGRESS_FLOOR_POINTS_BOT;
      }
      if (profile.xp < OWNER_PROGRESS_FLOOR_XP) {
        patch.xp = OWNER_PROGRESS_FLOOR_XP;
      }
      // personagem equipado provado no print dele: volta
      // uma vez nesta rodada (a marca impede forçar de novo
      // depois que ele trocar)
      if (profile.setCharacter !== OWNER_PROGRESS_FLOOR_CHARACTER) {
        patch.setCharacter = OWNER_PROGRESS_FLOOR_CHARACTER;
      }
      if (Object.keys(patch).length > 0) {
        await db
          .update(schema.profiles)
          .set({ ...patch, updatedAt: now })
          .where(eq(schema.profiles.profileId, profile.profileId));
        changed = true;
      }
    }
    for (const player of ownerPlayers) {
      const patch: Partial<(typeof ownerPlayers)[number]> = {};
      if (pointsOf(player, "bot") < OWNER_PROGRESS_FLOOR_POINTS_BOT) {
        patch.pointsBot = OWNER_PROGRESS_FLOOR_POINTS_BOT;
      }
      if (player.xp < OWNER_PROGRESS_FLOOR_XP) {
        patch.xp = OWNER_PROGRESS_FLOOR_XP;
      }
      if (Object.keys(patch).length > 0) {
        await db
          .update(schema.players)
          .set({ ...patch, updatedAt: now })
          .where(eq(schema.players.token, player.token));
        changed = true;
      }
    }
    if (exactProfiles.length === 0) {
      // só o registro do ranking existe por enquanto: piso
      // dele já subiu acima, mas a marca NÃO grava — a conta
      // recriada depois ainda precisa nascer com o Bebê
      // Stive equipado (b20261231-8)
      ownerProgressFloorRetryAt = now + 30_000;
      if (changed) ctx.invalidateQueries();
      return;
    }
    await markOwnerRepaired(ctx, [OWNER_PROGRESS_FLOOR_MARK], now);
    ownerProgressFloorDone = true;
    if (changed) ctx.invalidateQueries();
  } catch (error) {
    ownerProgressFloorRetryAt = now + 30_000;
    console.warn(
      "Piso de progresso do dono não aplicou agora, tento de novo na próxima ação.",
      error instanceof Error ? error.message : error,
    );
  }
}
// Recuperação ainda segurando os valores? Marca presente,
// sem marca de fim e dentro do prazo: sync/salvamento do
// celular com total velho não sobe online/bot nem
// ressuscita estatística por cima do estado recuperado
async function ownerAccountRecoveryHoldActive(
  ctx: Ctx,
): Promise<boolean> {
  if (ownerAccountRecoveryDone) return false;
  if (Date.now() >= OWNER_ACCOUNT_RECOVERY_UNTIL_MS) return false;
  const marks = await ownerRepairMarks(ctx);
  return (
    marks.has(OWNER_ACCOUNT_RECOVERY_MARK) &&
    !marks.has(OWNER_ACCOUNT_RECOVERY_DONE_MARK)
  );
}
// Ele entrou (senha certa ou definida na recuperação) ou
// abriu o perfil salvo dele: recuperação concluída, marca
// de fim espelha no Neon e os valores seguem normais daqui
async function completeOwnerAccountRecovery(
  ctx: Ctx,
  now: number,
): Promise<void> {
  if (ownerAccountRecoveryDone) return;
  const marks = await ownerRepairMarks(ctx);
  if (!marks.has(OWNER_ACCOUNT_RECOVERY_MARK)) return;
  if (marks.has(OWNER_ACCOUNT_RECOVERY_DONE_MARK)) {
    ownerAccountRecoveryDone = true;
    return;
  }
  await markOwnerRepaired(ctx, [OWNER_ACCOUNT_RECOVERY_DONE_MARK], now);
  ownerAccountRecoveryDone = true;
}
// O ajuste do online ainda tá segurando os 1.000? O ajuste
// roda antes de toda ação durável, então dentro do handler
// a marca sem a marca de fim já diz que ele ainda não
// terminou uma online depois do pedido: sync/salvamento do
// celular com o total velho (2.185) não pode subir o online
// de novo pelo clamp de uma partida (+100) nem na resposta
// da tabela — vale os 1.000 até ele jogar a online.
async function ownerOnlineRankHoldActive(ctx: Ctx): Promise<boolean> {
  // recuperação da conta dele ativa segura os 1.000 igual
  if (await ownerAccountRecoveryHoldActive(ctx)) return true;
  if (ownerOnlineRankDone) return false;
  const marks = await ownerRepairMarks(ctx);
  return (
    marks.has(OWNER_ONLINE_RANK_MARK) &&
    !marks.has(OWNER_ONLINE_RANK_DONE_MARK)
  );
}
// O ajuste da Contra Bot (Platina IV, 2.655) ainda tá
// segurando? Igual ao do online: sync/salvamento do celular
// com total velho do modo bot não move os 2.655 recuperados
async function ownerBotRankHoldActive(ctx: Ctx): Promise<boolean> {
  if (await ownerAccountRecoveryHoldActive(ctx)) return true;
  if (ownerBotRankDone) return false;
  const marks = await ownerRepairMarks(ctx);
  return (
    marks.has(OWNER_BOT_RANK_MARK) &&
    !marks.has(OWNER_BOT_RANK_DONE_MARK)
  );
}
// O zero das estatísticas online do dono ainda tá segurando
// o 0? Igual ao ajuste de pontos acima: marca sem a marca
// de fim = ele ainda não terminou uma ranqueada online
// depois do pedido, então sync/tabela/desfecho não podem
// ressuscitar o histórico antigo pelo "vale o maior" (o
// registro cortado dele guardava as 7 vitórias e era isso
// que mantinha 7V/0D no Render). Só wins/losses do online
// da conta exata dele; Contra Bot nunca entra aqui.
async function ownerOnlineStatsResetHoldActive(
  ctx: Ctx,
): Promise<boolean> {
  // recuperação da conta dele ativa segura o 0 igual
  if (await ownerAccountRecoveryHoldActive(ctx)) return true;
  if (ownerOnlineStatsResetDone) return false;
  const marks = await ownerRepairMarks(ctx);
  return (
    marks.has(OWNER_ONLINE_STATS_RESET_MARK) &&
    !marks.has(OWNER_ONLINE_STATS_RESET_DONE_MARK)
  );
}
// Aviso pro celular da conta exata do dono: o histórico do
// online dela foi zerado a pedido dele, então wins/losses
// do servidor valem como vieram (sem o "só sobe" do cache
// local). Vale desde a marca, mesmo depois de ele jogar a
// primeira online: se o celular perdeu o desfecho dela,
// reabrir o jogo ainda adota o histórico novo (1V, por
// exemplo) em vez de segurar as 7 vitórias antigas.
async function ownerOnlineStatsResetFlag(
  ctx: Ctx,
  name: string,
): Promise<boolean> {
  if (!isOwnerProfileName(name)) return false;
  const marks = await ownerRepairMarks(ctx);
  return (
    marks.has(OWNER_ONLINE_STATS_RESET_MARK) ||
    marks.has(OWNER_ACCOUNT_RECOVERY_MARK)
  );
}
async function restoreOwnerProfile(
  ctx: Ctx,
  profile: ProfileRow,
  now: number,
  // prova de posse DE VERDADE desta conta (v216): senha certa
  // no Entrar, chave salva validada no servidor como sendo
  // dela, ou ele abrindo como dono dentro do app. A conta
  // resetada no Render nasceu DEPOIS do corte abaixo e sem
  // selo; com prova, a trava de data não bloqueia a
  // restauração dela — era essa trava que mantinha ele em
  // Bronze I/1.000 mesmo entrando certo. Só digitar o nome,
  // ou apresentar uma chave qualquer, continua não provando
  // nada pra ninguém.
  force = false,
  // reivindicação da v218 definindo a senha agora: o piso do
  // mínimo coerente vale neste Entrar mesmo se a conta
  // recriada já tiver marca de reparo (cópia velha pode ter
  // derrubado os pontos entre a recriação e a entrada dele).
  // Depois que a senha é definida a janela fecha e a marca
  // volta a proteger derrota de verdade normalmente.
  claimFloor = false,
): Promise<ProfileRow> {
  if (!isOwnerProfileName(profile.name)) return profile;
  const pointsFloor =
    now < OWNER_OURO_IV_UNTIL_MS
      ? OWNER_RESTORE_POINTS
      : OWNER_RESTORE_POINTS_AFTER_WINDOW;
  const marks = await ownerRepairMarks(ctx);
  const alreadyRepaired =
    !claimFloor && marks.has(`profile:${profile.profileId}`);
  // pedido dele de 2026-12-29 (Ranqueada Online em Bronze I,
  // 1.000): o piso antigo do Ouro IV e o histórico provado
  // não levantam o online de volta — selo/XP/vitórias ainda
  // restauram se faltarem, pontos do online ficam no total
  // atual dele (1.000, ou o que ele jogar depois do ajuste)
  // recuperação da conta dele (2026-12-29 à noite) vale
  // igual: online recuperado em Bronze I/1.000 não volta
  // pro piso do Ouro IV por aqui
  const onlineResetByOwner =
    marks.has(OWNER_ONLINE_RANK_MARK) ||
    marks.has(OWNER_ACCOUNT_RECOVERY_MARK);
  // pedido dele de 2026-12-29 (estatísticas da Ranqueada
  // Online zeradas): o piso antigo de 7 vitórias não levanta
  // o histórico do online de volta — selo/XP ainda restauram
  // se faltarem, vitórias/derrotas do online ficam no total
  // atual dele (0, ou o que ele jogar depois do zero). O
  // histórico da Contra Bot não é tocado aqui nem lá.
  const onlineStatsResetByOwner =
    marks.has(OWNER_ONLINE_STATS_RESET_MARK) ||
    marks.has(OWNER_ACCOUNT_RECOVERY_MARK);
  // já tá como devia (verificado, nível/vitórias no piso ou
  // acima, e pontos no piso ou reparo já aplicado): nada a
  // restaurar. Com a marca, ponto abaixo do piso é derrota
  // de verdade jogada depois do reparo e nunca é desfeita.
  const needsRestore =
    profile.verified !== 1 ||
    (!alreadyRepaired &&
      !onlineResetByOwner &&
      normalizePoints(profile.points) < pointsFloor) ||
    profile.xp < OWNER_RESTORE_XP ||
    (!onlineStatsResetByOwner && profile.wins < OWNER_RESTORE_WINS);
  if (!needsRestore) {
    // conta dele já certa: grava a marca (se faltar) pra
    // derrota futura valer sem o piso levantar de volta
    if (!alreadyRepaired && (force || profile.verified === 1)) {
      const db0 = ctx.db<typeof schema>();
      const same0 = await sameNameProfiles(ctx, profile.name);
      const players0 = (await db0.select().from(schema.players)).filter(
        (p) => isOwnerProfileName(p.name),
      );
      await markOwnerRepaired(
        ctx,
        [
          ...same0.map((a) => `profile:${a.profileId}`),
          ...players0.map((p) => `player:${p.token}`),
        ],
        now,
      );
    }
    return profile;
  }
  if (
    !force &&
    profile.verified !== 1 &&
    profile.createdAt >= OWNER_RESTORE_CREATED_BEFORE_MS &&
    ctx.viewer?.isOwner !== true
  ) {
    // conta sem selo criada depois do corte não ganha nada:
    // só a conta dele de verdade (já verificada, ou a antiga
    // de antes do reset, ou a recuperação provada) restaura
    return profile;
  }
  const db = ctx.db<typeof schema>();
  const sameName = await sameNameProfiles(ctx, profile.name);
  const playerRows = (await db.select().from(schema.players)).filter((p) =>
    isOwnerProfileName(p.name),
  );
  // maior valor PROVADO dele no histórico guardado: pontos de
  // antes/depois das partidas ranqueadas registradas no nome
  // ou no perfil dele. Se ele tinha passado do começo do
  // Ouro IV, volta pra onde o histórico prova — sem inventar
  // ponto além disso.
  const sameNameIds = new Set(sameName.map((a) => a.profileId));
  const matchRows = await db.select().from(schema.rankedMatches);
  const provenPoints =
    now < OWNER_OURO_IV_UNTIL_MS
      ? matchRows
          .filter(
            (r) =>
              (r.profileId !== null && sameNameIds.has(r.profileId)) ||
              (r.name !== null && isOwnerProfileName(r.name)),
          )
          .flatMap((r) => [r.pointsBefore, r.pointsAfter ?? 0])
          .map((v) => normalizePoints(v))
      : [];
  // piso + histórico provado só levantam os pontos no reparo
  // único (sem marca); depois da marca — ou depois do pedido
  // dele de deixar o online em Bronze I — vale o maior total
  // atual conhecido dele, sem desfazer derrota jogada nem o
  // ajuste dos 1.000
  const points = alreadyRepaired || onlineResetByOwner
    ? Math.max(
        ...sameName.map((a) => normalizePoints(a.points)),
        ...playerRows.map((p) => normalizePoints(p.points)),
      )
    : Math.max(
        pointsFloor,
        ...sameName.map((a) => normalizePoints(a.points)),
        ...playerRows.map((p) => normalizePoints(p.points)),
        ...provenPoints,
      );
  const xp = Math.max(
    OWNER_RESTORE_XP,
    ...sameName.map((a) => a.xp),
    ...playerRows.map((p) => p.xp),
  );
  const wins = onlineStatsResetByOwner
    ? // estatísticas online zeradas a pedido dele: vale o
      // maior total atual conhecido, sem o piso de 7
      Math.max(
        0,
        ...sameName.map((a) => a.wins),
        ...playerRows.map((p) => p.wins),
      )
    : Math.max(
        OWNER_RESTORE_WINS,
        ...sameName.map((a) => a.wins),
        ...playerRows.map((p) => p.wins),
      );
  // derrotas NÃO são apagadas: histórico que ele jogou fica
  // como está (vale o maior total conhecido dele) — depois
  // do zero pedido por ele, o maior conhecido já é o total
  // novo a partir do 0
  const losses = Math.max(
    0,
    ...sameName.map((a) => a.losses),
    ...playerRows.map((p) => p.losses),
  );
  for (const other of sameName) {
    await db
      .update(schema.profiles)
      .set({ verified: 1, points, xp, wins, losses, updatedAt: now })
      .where(eq(schema.profiles.profileId, other.profileId));
  }
  // o registro do ranking do mesmo nome acompanha, pra tabela
  // e perfil mostrarem a mesma patente restaurada
  for (const p of playerRows) {
    await db
      .update(schema.players)
      .set({ points, xp, wins, losses, updatedAt: now })
      .where(eq(schema.players.token, p.token));
  }
  // partida ranqueada antiga ainda aberta no nome dele não vira
  // derrota depois da restauração: fecha como cancelada (só
  // no reparo único; partida em andamento depois dele nunca
  // é cancelada por aqui)
  if (!alreadyRepaired) {
    const active = await db
      .select()
      .from(schema.rankedMatches)
      .where(eq(schema.rankedMatches.status, "active"));
    for (const row of active) {
      if (
        row.profileId === profile.profileId ||
        (row.name !== null && isOwnerProfileName(row.name))
      ) {
        await db
          .update(schema.rankedMatches)
          .set({ status: "cancelled", hiddenAt: null, resolvedAt: now, updatedAt: now })
          .where(eq(schema.rankedMatches.id, row.id));
      }
    }
  }
  await markOwnerRepaired(
    ctx,
    [
      ...sameName.map((a) => `profile:${a.profileId}`),
      ...playerRows.map((p) => `player:${p.token}`),
    ],
    now,
  );
  ctx.invalidateQueries();
  return {
    ...profile,
    verified: 1,
    points,
    xp,
    wins,
    losses,
    updatedAt: now,
  };
}

// Reparo único da conta do dono no espelho (v216), chamado
// entre neonPull e neonPush de toda ação durável: a linha
// exata dele que já existia antes desta correção e baixou do
// Neon resetada (Bronze I, Nv. 1, 1.000 pontos, sem selo)
// volta pro mínimo coerente do Ouro IV (2.135 pontos, ou
// maior provado no histórico), verificado, 1.200 XP, pelo
// menos 7 vitórias e derrotas preservadas — e sobe reparada
// pro Neon na mesma ação, junto com a marca de reparo
// (owner_repairs, também espelhada), então redeploy não
// reaplica nem desfaz derrota jogada depois. Senha guardada
// não é tocada: Entrar com a senha certa continua entrando
// direto, sem Criar Conta.
// Janela curta: só até OWNER_OURO_IV_UNTIL_MS (2027-01-04
// 19:16 -03) e só linha criada até
// OWNER_REPAIR_CREATED_BEFORE_MS; conta com esse nome criada
// depois, nome parecido e qualquer outra conta não ganham
// nada aqui. Ele deve abrir o jogo/entrar logo depois do
// deploy pra confirmar — a primeira ação durável (abrir o
// jogo já chama refreshProfile) aplica o reparo.
// v218: se a linha exata dele nem existe mais neste banco
// (print das 20:11: conta e chave registrada sumiram do
// Render/Neon, só o nome no ranking/perfil salvo no
// celular), a primeira ação durável dentro da janela curta
// de reivindicação (OWNER_CLAIM_UNTIL_MS, pedido explícito
// do dono) recria SÓ essa linha, sem senha, já no mínimo
// coerente acima e com o histórico do ranking dele
// preservado; ela sobe pro Neon no neonPush da mesma ação.
// O Entrar seguinte define a senha digitada uma vez e a
// janela fecha; enquanto a senha não for definida, cada
// ação durável reconfere o piso (cópia velha não derruba a
// conta recriada antes de ele entrar). Com senha definida,
// vale só a exigência normal e o reparo volta a ser único.
let ownerMirrorRepairDone = false;
let ownerMirrorRepairRetryAt = 0;
async function repairOwnerMirrorRows(ctx: Ctx): Promise<void> {
  if (ownerMirrorRepairDone) return;
  const now = Date.now();
  if (now >= OWNER_OURO_IV_UNTIL_MS) {
    ownerMirrorRepairDone = true;
    return;
  }
  if (now < ownerMirrorRepairRetryAt) return;
  try {
    const db = ctx.db<typeof schema>();
    const allProfiles = await db.select().from(schema.profiles);
    const allPlayers = await db.select().from(schema.players);
    const exactProfiles = allProfiles.filter((a) =>
      isOwnerProfileName(a.name),
    );
    const exactPlayers = allPlayers.filter((p) =>
      isOwnerProfileName(p.name),
    );
    // janela de reivindicação da v218: aberta só até o prazo
    // curto e só enquanto nenhuma linha exata dele tiver
    // senha definida — definiu a senha no Entrar, fechou.
    // v223: a marca da recuperação simplificada também fecha
    // esta janela aqui — depois que ele definiu a senha no
    // Entrar, o reparo não recria linha sem senha nem força
    // o piso Ouro IV de novo (derrota jogada depois vale)
    const repairMarks = await ownerRepairMarks(ctx);
    const claimOpen =
      now < OWNER_CLAIM_UNTIL_MS &&
      !repairMarks.has(OWNER_SIMPLE_CLAIM_MARK);
    const exactHasPassword = exactProfiles.some((a) => a.passwordHash);
    const claimNoPassword = claimOpen && !exactHasPassword;
    if (exactProfiles.length === 0 && claimOpen) {
      // estado exato do print das 20:11: sem linha da conta e
      // sem chave registrada, só o nome dele no ranking (e o
      // perfil salvo no celular dele). Recria SÓ a linha
      // exata danielserra, sem senha, no mínimo coerente
      // (2.135/verificado/1.200 XP/7 vitórias), preservando
      // valor maior e derrotas do registro dele no ranking e
      // do histórico de partidas; sobe pro Neon no neonPush
      // desta mesma ação durável. Nome parecido não passa
      // por aqui e nenhuma outra conta é criada ou tocada.
      const matchRows = await db.select().from(schema.rankedMatches);
      const provenPoints = matchRows
        .filter((r) => r.name !== null && isOwnerProfileName(r.name))
        .flatMap((r) => [r.pointsBefore, r.pointsAfter ?? 0])
        .map((v) => normalizePoints(v));
      const points = Math.max(
        OWNER_RESTORE_POINTS,
        ...exactPlayers.map((p) => normalizePoints(p.points)),
        ...provenPoints,
      );
      const xp = Math.max(
        OWNER_RESTORE_XP,
        ...exactPlayers.map((p) => p.xp),
      );
      const wins = Math.max(
        OWNER_RESTORE_WINS,
        ...exactPlayers.map((p) => p.wins),
      );
      const losses = Math.max(0, ...exactPlayers.map((p) => p.losses));
      let profile: ProfileRow | null = null;
      for (let attempt = 0; attempt < 12 && !profile; attempt++) {
        const profileId = await newProfileId(
          `${randomProfileCode()}-${randomProfileCode()}`,
        );
        const existing = await db
          .select()
          .from(schema.profiles)
          .where(eq(schema.profiles.profileId, profileId))
          .limit(1);
        if (existing[0]) continue;
        profile = {
          profileId,
          name: OWNER_PROFILE_NAME_KEY,
          // sem senha por enquanto: quem define é o Entrar
          // dele, uma vez, dentro da janela — e aí ela fecha
          passwordHash: null,
          points,
          pointsBot: points,
          winsBot: wins,
          lossesBot: losses,
          xp,
          wins,
          losses,
          country: exactPlayers[0]?.country ?? "BR",
          verified: 1,
          // ID dele de volta (10000001, a primeira conta do
          // jogo) se nenhuma outra conta tiver esse ID: quem
          // já adicionou ele pelo ID continua achando, e os
          // pedidos/amigos gravados nesse ID voltam a valer
          playerId: allProfiles.some(
            (a) =>
              a.playerId === OWNER_PLAYER_ID &&
              !isOwnerProfileName(a.name),
          )
            ? null
            : OWNER_PLAYER_ID,
          avatarBlobKey: null,
          setWeapon: null,
          setRedWeapon: null,
          setFps: null,
          setQuality: null,
          setShowFps: null,
          setMusicOn: null,
          setArena: null,
          // recuperação do dono nasce com o personagem que ele
          // tinha equipado (Bebê Stive, print dele), não com o
          // padrão que apagava a escolha ao reentrar
          setCharacter: repairMarks.has(OWNER_PROGRESS_FLOOR_MARK)
            ? null
            : OWNER_PROGRESS_FLOOR_CHARACTER,
          setRedCharacter: null,
          setSkin: null,
          setDifficulty: null,
          setRankedKind: null,
          setControlsOpacity: null,
          createdAt: now,
          updatedAt: now,
        };
        // conta nova/recuperada: o modo bot nasce com os
        // mesmos pontos/histórico do online, depois separa
        profile.winsBot = profile.wins;
        profile.lossesBot = profile.losses;
        await db.insert(schema.profiles).values(profile);
      }
      if (!profile) {
        ownerMirrorRepairRetryAt = now + 30_000;
        return;
      }
      // registro dele no ranking acompanha a conta recriada
      // na mesma ação, sem apagar derrota conhecida
      for (const player of exactPlayers) {
        await db
          .update(schema.players)
          .set({
            points: Math.max(points, normalizePoints(player.points)),
            xp: Math.max(xp, player.xp),
            wins: Math.max(wins, player.wins),
            losses: Math.max(losses, player.losses),
            updatedAt: now,
          })
          .where(eq(schema.players.token, player.token));
      }
      // partida antiga aberta no nome dele não vira derrota
      // depois da recriação
      const active = await db
        .select()
        .from(schema.rankedMatches)
        .where(eq(schema.rankedMatches.status, "active"));
      for (const row of active) {
        if (row.name !== null && isOwnerProfileName(row.name)) {
          await db
            .update(schema.rankedMatches)
            .set({
              status: "cancelled",
              hiddenAt: null,
              resolvedAt: now,
              updatedAt: now,
            })
            .where(eq(schema.rankedMatches.id, row.id));
        }
      }
      await markOwnerRepaired(
        ctx,
        [
          `profile:${profile.profileId}`,
          ...exactPlayers.map((p) => `player:${p.token}`),
        ],
        now,
      );
      // não encerra neste processo: enquanto a senha não for
      // definida, a próxima ação durável reconfere o piso da
      // conta recriada (e o Entrar define a senha e fecha a
      // janela)
      ctx.invalidateQueries();
      return;
    }
    const eligibleProfiles = exactProfiles.filter(
      (a) =>
        a.createdAt <= OWNER_REPAIR_CREATED_BEFORE_MS ||
        // linha recriada na janela (v218) ou linha exata sem
        // senha enquanto a janela tá aberta: o piso vale até
        // a senha ser definida, mesmo já marcada
        (claimNoPassword && !a.passwordHash) ||
        // v222, janela curta de hoje: a linha exata dele que
        // voltou resetada/sem ID depois dos deploys de
        // ID/amigos entra no reparo mesmo criada depois do
        // corte e mesmo já marcada — só até 23:59:59 de hoje,
        // só levantando pro piso Ouro IV e pro ID dele
        claimOpen,
    );
    const eligiblePlayers = exactPlayers.filter(
      (p) =>
        p.createdAt <= OWNER_REPAIR_CREATED_BEFORE_MS ||
        claimNoPassword ||
        claimOpen,
    );
    if (eligibleProfiles.length === 0 && eligiblePlayers.length === 0) {
      // linha dele ainda não chegou neste servidor (baixa do
      // Neon pendente/fora do ar): tenta de novo em 30s, sem
      // travar ação nenhuma por causa disso
      ownerMirrorRepairRetryAt = now + 30_000;
      return;
    }
    const marks = await ownerRepairMarks(ctx);
    // estatísticas online zeradas a pedido dele (2026-12-29):
    // vitória do online abaixo do piso antigo de 7 não é
    // conta resetada — é o zero que ele pediu, e o reparo
    // não levanta o histórico de volta
    const onlineStatsResetByOwner =
      marks.has(OWNER_ONLINE_STATS_RESET_MARK) ||
      marks.has(OWNER_ACCOUNT_RECOVERY_MARK);
    const profileBelowFloor = (a: ProfileRow) =>
      a.verified !== 1 ||
      normalizePoints(a.points) < OWNER_RESTORE_POINTS ||
      a.xp < OWNER_RESTORE_XP ||
      (!onlineStatsResetByOwner && a.wins < OWNER_RESTORE_WINS);
    const playerBelowFloor = (p: (typeof exactPlayers)[number]) =>
      normalizePoints(p.points) < OWNER_RESTORE_POINTS ||
      p.xp < OWNER_RESTORE_XP ||
      (!onlineStatsResetByOwner && p.wins < OWNER_RESTORE_WINS);
    // ID dele (10000001) livre ou já dele: linha exata com ID
    // faltando/errado (atribuído no local parcial durante os
    // deploys de ID/amigos) volta pro ID dele na janela de
    // hoje; ID de outra conta nunca é tomado
    const ownerIdFree = !allProfiles.some(
      (a) => a.playerId === OWNER_PLAYER_ID && !isOwnerProfileName(a.name),
    );
    const profileNeedsOwnerId = (a: ProfileRow) =>
      ownerIdFree && a.playerId !== OWNER_PLAYER_ID;
    const pendingProfiles = eligibleProfiles.filter(
      (a) =>
        !marks.has(`profile:${a.profileId}`) ||
        (claimNoPassword && !a.passwordHash && profileBelowFloor(a)) ||
        (claimOpen && (profileBelowFloor(a) || profileNeedsOwnerId(a))),
    );
    const pendingPlayers = eligiblePlayers.filter(
      (p) =>
        !marks.has(`player:${p.token}`) ||
        (claimNoPassword && playerBelowFloor(p)) ||
        (claimOpen && playerBelowFloor(p)),
    );
    if (pendingProfiles.length === 0 && pendingPlayers.length === 0) {
      // conta recriada ainda sem senha: continua conferindo
      // nas próximas ações duráveis até o Entrar definir a
      // senha (aí a janela fecha) ou o prazo vencer
      if (claimNoPassword && exactProfiles.length > 0) return;
      if (eligibleProfiles.length > 0) ownerMirrorRepairDone = true;
      else ownerMirrorRepairRetryAt = now + 30_000;
      return;
    }
    // maior total conhecido/provado dele (todas as linhas do
    // nome exato + histórico de ranqueadas), sem inventar
    // ponto além do provado e sem apagar derrota nenhuma
    const sameName = allProfiles.filter((a) => isOwnerProfileName(a.name));
    const playerRows = allPlayers.filter((p) => isOwnerProfileName(p.name));
    const sameNameIds = new Set(sameName.map((a) => a.profileId));
    const matchRows = await db.select().from(schema.rankedMatches);
    const provenPoints = matchRows
      .filter(
        (r) =>
          (r.profileId !== null && sameNameIds.has(r.profileId)) ||
          (r.name !== null && isOwnerProfileName(r.name)),
      )
      .flatMap((r) => [r.pointsBefore, r.pointsAfter ?? 0])
      .map((v) => normalizePoints(v));
    // online em Bronze I a pedido dele / recuperação da
    // conta dele: o piso do Ouro IV e o histórico provado
    // não levantam o online de volta por aqui — vale o maior
    // total atual conhecido dele (1.000, ou o que ele jogar
    // depois), e a recuperação/ajuste conferem o valor exato
    const onlineResetByOwner =
      marks.has(OWNER_ONLINE_RANK_MARK) ||
      marks.has(OWNER_ACCOUNT_RECOVERY_MARK);
    const points = onlineResetByOwner
      ? Math.max(
          OWNER_ONLINE_RANK_POINTS,
          ...sameName.map((a) => normalizePoints(a.points)),
          ...playerRows.map((p) => normalizePoints(p.points)),
        )
      : Math.max(
          OWNER_RESTORE_POINTS,
          ...sameName.map((a) => normalizePoints(a.points)),
          ...playerRows.map((p) => normalizePoints(p.points)),
          ...provenPoints,
        );
    const xp = Math.max(
      OWNER_RESTORE_XP,
      ...sameName.map((a) => a.xp),
      ...playerRows.map((p) => p.xp),
    );
    const wins = onlineStatsResetByOwner
      ? Math.max(
          0,
          ...sameName.map((a) => a.wins),
          ...playerRows.map((p) => p.wins),
        )
      : Math.max(
          OWNER_RESTORE_WINS,
          ...sameName.map((a) => a.wins),
          ...playerRows.map((p) => p.wins),
        );
    const losses = Math.max(
      0,
      ...sameName.map((a) => a.losses),
      ...playerRows.map((p) => p.losses),
    );
    for (const profile of pendingProfiles) {
      await db
        .update(schema.profiles)
        .set({
          verified: 1,
          points,
          xp,
          wins,
          losses,
          // ID dele de volta se estiver livre (ver acima);
          // fora da janela de hoje, ID já atribuído não muda
          ...(claimOpen && profileNeedsOwnerId(profile)
            ? { playerId: OWNER_PLAYER_ID }
            : {}),
          updatedAt: now,
        })
        .where(eq(schema.profiles.profileId, profile.profileId));
    }
    for (const player of pendingPlayers) {
      await db
        .update(schema.players)
        .set({ points, xp, wins, losses, updatedAt: now })
        .where(eq(schema.players.token, player.token));
    }
    // partida antiga aberta no nome dele (interrompida pelo
    // deploy/reset) não vira derrota depois do reparo
    const active = await db
      .select()
      .from(schema.rankedMatches)
      .where(eq(schema.rankedMatches.status, "active"));
    for (const row of active) {
      if (
        (row.profileId !== null && sameNameIds.has(row.profileId)) ||
        (row.name !== null && isOwnerProfileName(row.name))
      ) {
        await db
          .update(schema.rankedMatches)
          .set({
            status: "cancelled",
            hiddenAt: null,
            resolvedAt: now,
            updatedAt: now,
          })
          .where(eq(schema.rankedMatches.id, row.id));
      }
    }
    await markOwnerRepaired(
      ctx,
      [
        ...pendingProfiles.map((a) => `profile:${a.profileId}`),
        ...pendingPlayers.map((p) => `player:${p.token}`),
      ],
      now,
    );
    // só encerra neste processo quando a linha do perfil dele
    // foi reparada/marcada; se só o registro do ranking tinha
    // chegado, continua conferindo pra reparar o perfil
    // quando ele baixar do Neon. Conta recriada na janela da
    // v218 ainda sem senha também continua conferindo: o
    // piso vale até o Entrar definir a senha e fechar a
    // janela, depois o reparo volta a ser único
    if (claimNoPassword && exactProfiles.length > 0) {
      // segue conferindo na próxima ação durável
    } else if (eligibleProfiles.length > 0) ownerMirrorRepairDone = true;
    else ownerMirrorRepairRetryAt = now + 30_000;
    ctx.invalidateQueries();
  } catch (error) {
    // reparo nunca derruba a ação do jogador: tenta de novo
    // na próxima ação durável
    ownerMirrorRepairRetryAt = now + 30_000;
    console.warn(
      "Reparo da conta do dono não aplicou agora, tento de novo na próxima ação.",
      error instanceof Error ? error.message : error,
    );
  }
}

async function profileByKeyRaw(
  ctx: Ctx,
  profileKey: string | undefined,
): Promise<ProfileRow | null> {
  if (!profileKey) return null;
  const db = ctx.db<typeof schema>();
  const keyHash = await hashProfileKey(profileKey);
  let savedKeys = await db
    .select()
    .from(schema.savedProfileKeys)
    .where(eq(schema.savedProfileKeys.keyHash, keyHash))
    .limit(1);
  if (!savedKeys[0]) {
    // chave salva antes da troca do prefixo do hash: confere
    // pelo prefixo antigo uma vez e regrava a linha com o
    // novo, pra o perfil continuar abrindo neste celular sem
    // perder pontos, patente nem HUD
    const legacyHash = await hashProfileKeyLegacy(profileKey);
    savedKeys = await db
      .select()
      .from(schema.savedProfileKeys)
      .where(eq(schema.savedProfileKeys.keyHash, legacyHash))
      .limit(1);
    if (savedKeys[0]) {
      try {
        await db
          .update(schema.savedProfileKeys)
          .set({ keyHash, updatedAt: Date.now() })
          .where(eq(schema.savedProfileKeys.keyHash, legacyHash));
        savedKeys = [{ ...savedKeys[0], keyHash }];
      } catch {
        // linha com o hash novo já existe: vale a que achou,
        // sem derrubar a entrada do perfil por causa da troca
      }
    }
  }
  const savedKey = savedKeys[0] ?? null;
  if (!savedKey) return null;
  if (Date.now() - savedKey.createdAt > PROFILE_KEY_TTL_MS) {
    await db
      .delete(schema.savedProfileKeys)
      .where(eq(schema.savedProfileKeys.keyHash, savedKey.keyHash));
    return null;
  }
  const rows = await db
    .select()
    .from(schema.profiles)
    .where(eq(schema.profiles.profileId, savedKey.profileId))
    .limit(1);
  const profile = rows[0] ?? null;
  if (!profile) return null;
  // chave do perfil salva neste aparelho, validada no
  // servidor como sendo desta conta, é prova de posse de
  // verdade (v216): a conta do dono restaura selo/nível/
  // patente aqui também, sem a trava de data que bloqueava a
  // conta resetada no Render (vale fora da Muse, no link
  // público, no aparelho dele; marca de reparo impede o piso
  // de desfazer derrota jogada depois)
  return restoreOwnerProfile(ctx, profile, Date.now(), true);
}

// Linha da chave salva no servidor (profile_saves), se a chave
// apresentada foi emitida por este servidor e ainda não expirou
// — confere o hash novo e o antigo, igual ao profileByKeyRaw,
// sem abrir perfil nenhum. Serve pra recuperação do dono
// (v217): a chave salva no aparelho dele continua registrada
// no servidor/Neon mesmo quando a linha da conta sumiu na
// cópia velha; chave inventada não tem linha e não prova nada.
async function savedKeyRowFor(
  ctx: Ctx,
  profileKey: string | undefined,
): Promise<{ profileId: string } | null> {
  if (!profileKey) return null;
  const db = ctx.db<typeof schema>();
  for (const keyHash of [
    await hashProfileKey(profileKey),
    await hashProfileKeyLegacy(profileKey),
  ]) {
    const rows = await db
      .select()
      .from(schema.savedProfileKeys)
      .where(eq(schema.savedProfileKeys.keyHash, keyHash))
      .limit(1);
    const row = rows[0];
    if (row) {
      if (Date.now() - row.createdAt > PROFILE_KEY_TTL_MS) return null;
      return { profileId: row.profileId };
    }
  }
  return null;
}

// A chave do perfil salva neste aparelho é a prova de posse do
// perfil — inclusive o verificado do dono, dentro ou fora do
// app dele. Sem a chave (ou sem a senha certa no Entrar), nome
// nenhum abre perfil de ninguém.
async function profileByKey(
  ctx: Ctx,
  profileKey: string | undefined,
): Promise<ProfileRow | null> {
  return profileByKeyRaw(ctx, profileKey);
}

// ---------- ID do jogador + amigos ----------
// Cada conta tem um ID numérico público, único e permanente
// (a partir de 10000001, na ordem em que as contas foram
// criadas): é ele que aparece no Meu Perfil e na tela Amigos,
// e é ele que o amigo digita pra buscar e adicionar. Conta
// que já existia ganha o ID na primeira ação durável depois
// do deploy (ensurePlayerIds, entre a baixa do Neon e a
// ação, igual ao reparo do dono) sem mudar pontos, patente,
// XP, senha nem selo. Perfis repetidos do mesmo nome são a
// mesma conta e compartilham o mesmo ID. O ID espelha no
// Neon junto com o perfil e a fusão nunca apaga nem troca um
// ID já atribuído (server/src/neon.ts). ID não é senha nem
// chave de perfil: mostrar/buscar por ele não abre conta de
// ninguém — toda ação de amigo exige a chave do perfil de
// quem pede, e a resposta só leva nome, patente, nível (sem XP),
// selo e foto pública.
const PLAYER_ID_START = 10_000_001;

async function ensurePlayerIds(ctx: Ctx): Promise<void> {
  try {
    // baixa do Neon falhou: o banco local tá parcial e
    // atribuir ID agora pode dar o número de uma conta que
    // ainda não baixou pra outra (foi o risco nos deploys de
    // ID/amigos). ID espera a baixa dar certo; quem já tem
    // ID continua com ele, e sem Neon (Muse/local) o banco
    // local é a fonte e atribui normal
    if (neonMirrorState().pullFailed) return;
    const db = ctx.db<typeof schema>();
    const rows = await db.select().from(schema.profiles);
    if (rows.length === 0) return;
    // uma conta = um nome (maiúscula/minúscula não separa)
    const groups = new Map<string, ProfileRow[]>();
    for (const row of rows) {
      const key = nameKey(row.name);
      const group = groups.get(key) ?? [];
      group.push(row);
      groups.set(key, group);
    }
    const ordered = [...groups.values()].sort(
      (a, b) =>
        Math.min(...a.map((r) => r.createdAt)) -
        Math.min(...b.map((r) => r.createdAt)),
    );
    // ID que cada conta já tem (o menor, se linhas repetidas
    // divergirem) e quem é dono de cada ID: se dois servidores
    // atribuíram o mesmo ID pra contas diferentes antes de
    // sincronizar, a conta mais antiga fica com ele e a outra
    // ganha um novo — unicidade vale mais que o número que
    // ela mostrou por instantes sem sincronizar
    const claimed = new Map<number, ProfileRow[]>();
    for (const group of ordered) {
      const ids = group
        .map((r) => r.playerId)
        .filter((v): v is number => v !== null && v >= PLAYER_ID_START);
      if (ids.length > 0 && !claimed.has(Math.min(...ids))) {
        claimed.set(Math.min(...ids), group);
      }
    }
    // conta do dono sem ID (linha restaurada/recriada) tem o
    // primeiro ID reservado se ele estiver livre: ela é a
    // primeira conta do jogo, mesmo que a linha restaurada
    // tenha data de criação nova e outra conta sem ID seja
    // processada antes dela
    const ownerGroup = ordered.find((group) =>
      group.some((r) => isOwnerProfileName(r.name)),
    );
    if (
      ownerGroup &&
      !ownerGroup.some(
        (r) => r.playerId !== null && r.playerId >= PLAYER_ID_START,
      ) &&
      !claimed.has(PLAYER_ID_START)
    ) {
      claimed.set(PLAYER_ID_START, ownerGroup);
    }
    let next =
      Math.max(
        PLAYER_ID_START - 1,
        ...rows.map((r) => r.playerId ?? 0),
      ) + 1;
    const now = Date.now();
    for (const group of ordered) {
      const ids = group
        .map((r) => r.playerId)
        .filter((v): v is number => v !== null && v >= PLAYER_ID_START);
      let playerId = ids.length > 0 ? Math.min(...ids) : null;
      if (
        playerId === null &&
        claimed.get(PLAYER_ID_START) === group &&
        group.some((r) => isOwnerProfileName(r.name))
      ) {
        playerId = PLAYER_ID_START;
      } else if (playerId === null || claimed.get(playerId) !== group) {
        // não entrega o ID reservado do dono pra outra conta
        if (next === PLAYER_ID_START && claimed.has(PLAYER_ID_START)) {
          next += 1;
        }
        playerId = next;
        next += 1;
        claimed.set(playerId, group);
      }
      for (const row of group) {
        if (row.playerId !== playerId) {
          await db
            .update(schema.profiles)
            .set({ playerId, updatedAt: now })
            .where(eq(schema.profiles.profileId, row.profileId));
          row.playerId = playerId;
        }
      }
    }
  } catch (error) {
    // ID não pode derrubar entrar/jogar: tenta de novo na
    // próxima ação durável
    console.warn(
      "ID do jogador: não consegui atribuir agora, tento de novo na próxima ação.",
      error instanceof Error ? error.message : error,
    );
  }
}

// cartão público de um jogador pelo ID: só o que qualquer um
// já vê no Top Regional (nome, patente, pontos, nível — sem
// XP, que é só do dono da conta, v221 — selo, foto pública,
// vitórias/derrotas e país pro perfil aberto tocando nele em
// Amigos/busca, v220) — nunca senha, chave ou profile_id
const friendCardSchema = z.object({
  playerId: z.number(),
  name: z.string(),
  points: z.number(),
  rank: z.string(),
  level: z.number(),
  verified: z.boolean(),
  avatarUrl: z.string().nullable(),
  wins: z.number(),
  losses: z.number(),
  // Ranqueada Bot do jogador, separada da Online
  pointsBot: z.number().optional(),
  winsBot: z.number().optional(),
  lossesBot: z.number().optional(),
  country: z.string(),
});
type FriendCard = z.infer<typeof friendCardSchema>;

const friendRelationSchema = z.enum([
  "none",
  "self",
  "friend",
  "pending_out",
  "pending_in",
]);
type FriendRelation = z.infer<typeof friendRelationSchema>;

const friendsSchema = z.object({
  ok: z.boolean(),
  error: z.string().nullable(),
  myPlayerId: z.number().nullable(),
  friends: z.array(friendCardSchema),
  incoming: z.array(friendCardSchema),
  outgoing: z.array(friendCardSchema),
});
type Friends = z.infer<typeof friendsSchema>;

const friendActionSchema = z.object({
  ok: z.boolean(),
  error: z.string().nullable(),
  relation: friendRelationSchema,
  player: friendCardSchema.nullable(),
});
type FriendAction = z.infer<typeof friendActionSchema>;

async function friendCardOf(
  ctx: Ctx,
  playerId: number,
  allProfiles: ProfileRow[],
): Promise<FriendCard | null> {
  const rows = allProfiles.filter((a) => a.playerId === playerId);
  const first = rows[0];
  if (!first) return null;
  const points = Math.max(...rows.map((a) => normalizePoints(a.points)));
  return {
    playerId,
    name: first.name,
    points,
    rank: rankName(points),
    level: levelOfXp(Math.max(0, ...rows.map((a) => a.xp))),
    verified: rows.some((a) => a.verified === 1),
    avatarUrl: await avatarUrlOf(
      ctx,
      rows.find((a) => a.avatarBlobKey)?.avatarBlobKey,
    ),
    wins: Math.max(0, ...rows.map((a) => a.wins)),
    losses: Math.max(0, ...rows.map((a) => a.losses)),
    pointsBot: Math.max(...rows.map((a) => pointsOf(a, "bot"))),
    winsBot: Math.max(0, ...rows.map((a) => winsOf(a, "bot"))),
    lossesBot: Math.max(0, ...rows.map((a) => lossesOf(a, "bot"))),
    country: first.country,
  };
}

function friendRelationOf(
  rows: (typeof schema.profileFriends.$inferSelect)[],
  myPlayerId: number,
  otherPlayerId: number,
): FriendRelation {
  if (myPlayerId === otherPlayerId) return "self";
  const row = rows.find(
    (r) =>
      (r.requesterPlayerId === myPlayerId &&
        r.addresseePlayerId === otherPlayerId) ||
      (r.requesterPlayerId === otherPlayerId &&
        r.addresseePlayerId === myPlayerId),
  );
  if (!row) return "none";
  if (row.status === "accepted") return "friend";
  return row.requesterPlayerId === myPlayerId
    ? "pending_out"
    : "pending_in";
}

// quem tá pedindo, provado pela chave do perfil, com o ID dele
async function friendActor(
  ctx: Ctx,
  profileKey: string | undefined,
): Promise<{ profile: ProfileRow; myPlayerId: number } | null> {
  const profile = await profileByKey(ctx, profileKey);
  if (!profile) return null;
  await ensurePlayerIds(ctx);
  const sameName = await sameNameProfiles(ctx, profile.name);
  const myPlayerId =
    profile.playerId ??
    sameName.find((a) => a.playerId !== null)?.playerId ??
    null;
  if (myPlayerId === null) return null;
  return { profile, myPlayerId };
}

async function buildFriends(
  ctx: Ctx,
  myPlayerId: number,
): Promise<Friends> {
  const db = ctx.db<typeof schema>();
  const allProfiles = await db.select().from(schema.profiles);
  const rows = await db.select().from(schema.profileFriends);
  const mine = rows.filter(
    (r) =>
      r.requesterPlayerId === myPlayerId ||
      r.addresseePlayerId === myPlayerId,
  );
  const cards = async (ids: number[]): Promise<FriendCard[]> => {
    const out: FriendCard[] = [];
    for (const id of [...new Set(ids)]) {
      const card = await friendCardOf(ctx, id, allProfiles);
      if (card) out.push(card);
    }
    return out.sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  };
  return {
    ok: true,
    error: null,
    myPlayerId,
    friends: await cards(
      mine
        .filter((r) => r.status === "accepted")
        .map((r) =>
          r.requesterPlayerId === myPlayerId
            ? r.addresseePlayerId
            : r.requesterPlayerId,
        ),
    ),
    incoming: await cards(
      mine
        .filter(
          (r) =>
            r.status === "pending" && r.addresseePlayerId === myPlayerId,
        )
        .map((r) => r.requesterPlayerId),
    ),
    outgoing: await cards(
      mine
        .filter(
          (r) =>
            r.status === "pending" && r.requesterPlayerId === myPlayerId,
        )
        .map((r) => r.addresseePlayerId),
    ),
  };
}

// Ajustes do jogador em colunas próprias do perfil (set_*):
// arma, arena, FPS, gráficos (Baixo/Alto), música, personagem, skin,
// layout e transparência dos botões. Lidos e gravados só
// com a chave do perfil, nas ações
// getProfileSettings/saveProfileSettings no fim do arquivo.
const weaponSettingSchema = z.enum([
  "fuzil",
  "escopeta",
  "p40",
  "mp5",
  "p90",
  "thompson",
]);
const characterSettingSchema = z.enum([
  "soldado",
  "soldado-verde",
  "gato-preto",
  "gata-branca",
  "panda",
  "raposa",
  "robo",
  "bebe-stive",
  "cao-brian",
  "alien",
  "tung-tung",
  "homer",
  "peter",
  "rei-julien",
  "pinguim",
  "bob-esponja",
  "pica-pau",
  "bart",
  "lisa",
  "marge",
  "kick",
  "mike",
  "coragem",
  "patolino",
  "tom",
  "jerry",
  "gato-botas",
  "soldado-humano",
  "ninja",
  "dourado",
]);
const controlSpotSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  scale: z.number().min(0.6).max(1.8),
});
const controlsLayoutSchema = z.object({
  joy: controlSpotSchema,
  fire: controlSpotSchema,
  shield: controlSpotSchema,
  kit: controlSpotSchema,
  grenade: controlSpotSchema,
});
const profileSettingsSchema = z.object({
  weapon: weaponSettingSchema,
  redWeapon: weaponSettingSchema,
  fps: z.union([z.literal(60), z.literal(90), z.literal(120)]),
  graphics: z.enum(["baixo", "alto"]),
  showFps: z.boolean(),
  musicOn: z.boolean(),
  arena: arenaSchema,
  // null na leitura = conta ainda não tem personagem/skin
  // salvos (conta recriada, por exemplo): NÃO é "soldado
  // escolhido" — o cliente mantém o personagem equipado
  // neste aparelho e regrava (b20261231-8). Na gravação o
  // cliente manda o personagem concreto; null não apaga o
  // que já tá salvo na conta
  character: characterSettingSchema.nullable(),
  redCharacter: characterSettingSchema,
  skin: z
    .enum(["padrao", "neon", "fogo", "gelo", "sombria", "dourada"])
    .nullable(),
  difficulty: z.enum(["facil", "normal", "dificil"]),
  // modo ranqueado escolhido (patente/pontos do menu e do
  // perfil); null na leitura = perfil ainda não escolheu
  // nesta versão, o cliente mantém a cópia do aparelho se
  // tiver uma e regrava — na gravação sempre vai o modo
  rankedKind: z.enum(["bot", "online"]).nullable().optional(),
  controlsLayout: controlsLayoutSchema.nullable(),
  controlsOpacity: z.number().min(0.25).max(1),
});
type ProfileSettings = z.infer<typeof profileSettingsSchema>;

// ajustes salvos no perfil; null = perfil nunca salvou ajuste
// (vale o padrão do jogo). Coluna vazia cai no padrão. O layout
// dos botões vem das linhas de profile_control_spots (uma por
// botão); botão faltando/fora do limite é completado com o
// padrão dele, sem descartar o resto do layout.
async function profileSettingsOf(
  ctx: Ctx,
  profile: ProfileRow,
): Promise<ProfileSettings | null> {
  const db = ctx.db<typeof schema>();
  const spots = await db
    .select()
    .from(schema.profileControlSpots)
    .where(
      eq(schema.profileControlSpots.profileId, profile.profileId),
    );
  const saved =
    profile.setWeapon !== null ||
    profile.setRedWeapon !== null ||
    profile.setFps !== null ||
    profile.setQuality !== null ||
    profile.setShowFps !== null ||
    profile.setMusicOn !== null ||
    profile.setArena !== null ||
    profile.setCharacter !== null ||
    profile.setRedCharacter !== null ||
    profile.setSkin !== null ||
    profile.setDifficulty !== null ||
    profile.setRankedKind !== null ||
    spots.length > 0 ||
    profile.setControlsOpacity !== null;
  if (!saved) return null;
  // layout salvo antigo pode não ter algum botão (botão novo
  // no jogo) ou ter valor fora do limite: completa só esse
  // botão com a posição padrão e prende os valores nos
  // limites, em vez de descartar o HUD inteiro e voltar pro
  // padrão. Sem nenhuma linha, aí sim é "nunca editou" (null).
  const DEFAULT_SPOTS: Record<string, { x: number; y: number; scale: number }> =
    {
      joy: { x: 0.2, y: 0.89, scale: 1 },
      fire: { x: 0.8, y: 0.89, scale: 1 },
      shield: { x: 0.8, y: 0.79, scale: 1 },
      kit: { x: 0.5, y: 0.96, scale: 1 },
      grenade: { x: 0.57, y: 0.83, scale: 1 },
    };
  const clampNum = (v: number, lo: number, hi: number, fallback: number) =>
    Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
  const spotOf = (control: string) => {
    const fallback = DEFAULT_SPOTS[control] ?? { x: 0.5, y: 0.5, scale: 1 };
    const row = spots.find((sp) => sp.control === control);
    if (!row) return fallback;
    return {
      x: clampNum(row.x, 0, 1, fallback.x),
      y: clampNum(row.y, 0, 1, fallback.y),
      scale: clampNum(row.scale, 0.6, 1.8, 1),
    };
  };
  const controlsLayout: ProfileSettings["controlsLayout"] =
    spots.length === 0
      ? null
      : {
          joy: spotOf("joy"),
          fire: spotOf("fire"),
          shield: spotOf("shield"),
          kit: spotOf("kit"),
          grenade: spotOf("grenade"),
        };
  return {
    weapon: profile.setWeapon ?? "fuzil",
    redWeapon: profile.setRedWeapon ?? "fuzil",
    fps:
      profile.setFps === 60 || profile.setFps === 90 ? profile.setFps : 120,
    // gráficos: valor novo (baixo/alto) vale como tá; valor
    // antigo da qualidade mapeia — "leve" vira Baixo, HD/Full
    // HD e coluna vazia viram Alto (padrão)
    graphics:
      profile.setQuality === "baixo" || profile.setQuality === "leve"
        ? "baixo"
        : "alto",
    showFps: profile.setShowFps !== 0,
    musicOn: profile.setMusicOn !== 0,
    arena: profile.setArena ?? "classica",
    character:
      profile.setCharacter === null
        ? null
        : keptCharacter(profile.setCharacter, "cao-brian"),
    redCharacter: keptCharacter(profile.setRedCharacter, "bebe-stive"),
    skin: profile.setSkin === "dourada" ? "padrao" : profile.setSkin,
    difficulty: profile.setDifficulty ?? "normal",
    // null = nunca escolheu o modo nesta versão (não é o
    // mesmo que escolher Online): o cliente decide entre a
    // cópia do aparelho e o padrão
    rankedKind: profile.setRankedKind,
    controlsLayout,
    // coluna vazia = nunca escolheu opacidade: vale o
    // padrão bem transparente (45%, b20270101-32). Valor
    // salvo exatamente no padrão antigo (70%) também cai
    // no novo — ele era gravado junto com qualquer ajuste,
    // mesmo sem a pessoa mexer na transparência. Um 70%
    // escolhido à mão no editor novo é guardado como
    // 0.7001 (ver saveProfileSettings) e volta como tá;
    // qualquer outro valor salvo também volta como tá.
    controlsOpacity:
      profile.setControlsOpacity !== null &&
      Number.isFinite(profile.setControlsOpacity)
        ? profile.setControlsOpacity === 0.7
          ? 0.45
          : Math.min(1, Math.max(0.25, profile.setControlsOpacity))
        : 0.45,
  };
}

// prova do perfil vinda do aparelho: a chave do perfil desta abertura
async function profileByProof(
  ctx: Ctx,
  proof: { profileKey?: string },
): Promise<ProfileRow | null> {
  return profileByKey(ctx, proof.profileKey);
}

// entrou no perfil com o nome de jogador: entrega o token de
// chave do perfil deste aparelho
async function issueSave(
  ctx: Ctx,
  profile: ProfileRow,
): Promise<string> {
  const db = ctx.db<typeof schema>();
  const now = Date.now();
  const profileKey = toHex(crypto.getRandomValues(new Uint8Array(32)));
  await db.insert(schema.savedProfileKeys).values({
    keyHash: await hashProfileKey(profileKey),
    profileId: profile.profileId,
    createdAt: now,
    updatedAt: now,
  });
  return profileKey;
}

// Identidade provada pra sala/busca online: com o perfil
// aberto (chave do perfil desta abertura), o nome oficial é o do perfil
// e o selo de verificado é o dele (só o perfil do dono tem
// selo). Sem prova
// — ou com prova que não confere — vale o nome digitado e
// NENHUM selo, mesmo se o nome for igual ou parecido com o do
// dono: ninguém falsifica o verificador só escolhendo o nome.
async function provenIdentity(
  ctx: Ctx,
  submittedName: string,
  proof: { profileKey?: string },
): Promise<{
  name: string | null;
  verified: boolean;
  proven: boolean;
  avatarBlobKey: string | null;
}> {
  const profile = await profileByProof(ctx, proof);
  if (profile) {
    return {
      name: profile.name,
      verified: profile.verified === 1,
      proven: true,
      avatarBlobKey: profile.avatarBlobKey,
    };
  }
  const name = cleanName(submittedName);
  if (name) {
    // Sem o perfil aberto, nome que já é de umo perfil — exato,
    // cortado ou estendido por 1-3 letras — não entra na partida:
    // ninguém se passa pelo dono (nem por outro jogador registrado)
    // só digitando o nome dele. Quem é dono do nome entra no
    // perfil dele e aparece com o nome (e o selo, se tiver).
    const db = ctx.db<typeof schema>();
    const profileRows = await db.select().from(schema.profiles);
    const reserved = profileRows.some(
      (a) =>
        nameKey(a.name) === nameKey(name) ||
        isTruncatedVariant(name, a.name) ||
        isTruncatedVariant(a.name, name),
    );
    if (reserved)
      return { name: null, verified: false, proven: false, avatarBlobKey: null };
  }
  return {
    name: name || null,
    verified: false,
    proven: false,
    avatarBlobKey: null,
  };
}

// token de chave do perfil aberto neste aparelho (opcional:
// sem perfil, joga só com o nome digitado e sem selo)
const profileKeySchema = z.string().trim().max(128).optional();

async function getRoom(ctx: Ctx, code: string) {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.rooms).where(eq(schema.rooms.code, code)).limit(1);
  return rows[0] ?? null;
}

async function getPlayer(ctx: Ctx, code: string, slot: number) {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.roomPlayers)
    .where(and(eq(schema.roomPlayers.code, code), eq(schema.roomPlayers.slot, slot)))
    .limit(1);
  return rows[0] ?? null;
}

// ---------- partida ranqueada registrada no servidor ----------
// A ranqueada (busca online, contra jogador real ou contra o Bot
// que caiu da busca) é registrada no servidor quando começa.
// Fechar o jogo de qualquer jeito no meio — X do app, voltar,
// recarregar, fechar a aba — manda o abandono pro servidor na
// hora do fechamento (pagehide), e o servidor desconta a derrota
// da patente uma vez só, no perfil e no ranking, mesmo que o
// jogador nunca volte pro menu nem reabra o jogo. Se o fechamento
// não deixar o aviso sair (app morto pelo sistema), a marca de
// segundo plano + a varredura abaixo descontam do mesmo jeito, e
// reabrir o jogo com a partida pendente também. Terminar a
// partida ou o rival sair primeiro fecha o registro sem desconto
// de abandono. O primeiro desfecho que chega ganha: aviso
// repetido nunca desconta duas vezes.
// segundo plano por poucos segundos (notificação, foto da tela,
// responder mensagem e voltar) NÃO é abandono: só vira derrota
// quem fica fora de verdade, sem voltar pra partida
const RANKED_HIDDEN_GRACE_MS = 60_000;
// sem sinal de vida há mais que isso no meio da ranqueada =
// abandonou (o jogo manda sinal a cada 10s enquanto joga)
const RANKED_STALE_MS = 90_000;
const rankedMatchIdSchema = z.string().trim().min(8).max(64);
const rankedStatusSchema = z.enum([
  "active",
  "won",
  "lost",
  "forfeited",
  "cancelled",
]);
const rankedResultSchema = z.object({
  ok: z.boolean(),
  status: rankedStatusSchema,
  // quanto essa partida mudou nos pontos (negativo = perdeu)
  delta: z.number(),
  // total de pontos do jogador depois do desfecho
  points: z.number(),
  // a partida já tinha desfecho: nada foi descontado de novo
  alreadyResolved: z.boolean(),
  // XP do nível do perfil depois do desfecho e quanto essa
  // partida rendeu (vitória +120, derrota +50, abandono 0)
  xp: z.number().optional(),
  xpGain: z.number().optional(),
  // histórico do online depois do desfecho (pro perfil):
  // vitórias e derrotas totais; partidas = wins + losses
  wins: z.number().optional(),
  losses: z.number().optional(),
  // true só pra conta exata do dono na ranqueada online
  // depois do zero das estatísticas pedido por ele
  // (2026-12-29): o celular adota wins/losses como
  // vieram, sem o cache local somar as vitórias antigas
  // por cima do histórico que recomeçou do 0
  onlineStatsReset: z.boolean().optional(),
});
type RankedResult = z.infer<typeof rankedResultSchema>;
type RankedMatchRow = typeof schema.rankedMatches.$inferSelect;

async function getRankedMatch(
  ctx: Ctx,
  id: string,
): Promise<RankedMatchRow | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.rankedMatches)
    .where(eq(schema.rankedMatches.id, id))
    .limit(1);
  return rows[0] ?? null;
}

// total que o servidor já conhece deste jogador: perfil provada
// manda (maior total entre os perfis do mesmo nome), senão o
// registro do ranking deste aparelho
async function serverKnownPoints(
  ctx: Ctx,
  token: string,
  profile: ProfileRow | null,
  kind: RankedKind = "online",
): Promise<number> {
  if (profile) {
    const sameName = await sameNameProfiles(ctx, profile.name);
    return Math.max(
      pointsOf(profile, kind),
      ...sameName.map((a) => pointsOf(a, kind)),
    );
  }
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.players)
    .where(eq(schema.players.token, token))
    .limit(1);
  const row = rows[0];
  return row ? pointsOf(row, kind) : START_POINTS;
}

// grava o total novo em todo lugar que o servidor guarda os
// pontos do jogador: perfis do mesmo nome e registros do
// ranking dele (este aparelho e os do mesmo nome). Total
// absoluto, não decremento: gravar de novo o mesmo desfecho
// nunca desconta duas vezes.
// XP que o servidor já conhece deste jogador (perfil provada
// manda, senão o registro do ranking deste aparelho): o nível
// do perfil só sobe, então vale sempre o maior total conhecido
async function serverKnownXp(
  ctx: Ctx,
  token: string,
  profile: ProfileRow | null,
): Promise<number> {
  const db = ctx.db<typeof schema>();
  const playerRows = await db.select().from(schema.players);
  const mine = playerRows.filter(
    (p) =>
      (p.token === token &&
        (profile === null || isSamePlayerName(p.name, profile.name))) ||
      (profile !== null && nameKey(p.name) === nameKey(profile.name)),
  );
  const profileXp = profile
    ? Math.max(
        profile.xp,
        ...(await sameNameProfiles(ctx, profile.name)).map((a) => a.xp),
      )
    : 0;
  return Math.max(0, profileXp, ...mine.map((p) => p.xp));
}

// histórico do online que o servidor já conhece (perfil provada
// e registros do nome dela / deste aparelho): vitórias e
// derrotas só sobem, então vale o maior total conhecido de cada
async function serverKnownRecord(
  ctx: Ctx,
  token: string,
  profile: ProfileRow | null,
  kind: RankedKind = "online",
): Promise<{ wins: number; losses: number }> {
  const db = ctx.db<typeof schema>();
  const playerRows = await db.select().from(schema.players);
  const mine = playerRows.filter(
    (p) =>
      (p.token === token &&
        (profile === null || isSamePlayerName(p.name, profile.name))) ||
      (profile !== null && nameKey(p.name) === nameKey(profile.name)),
  );
  const sameName = profile ? await sameNameProfiles(ctx, profile.name) : [];
  // zero das estatísticas online do dono ainda segurando:
  // a base do histórico dele é 0, mesmo se algum registro
  // antigo (nome cortado) ainda guardar as vitórias de
  // antes — o desfecho soma a partir do 0. Só o online da
  // conta exata dele; Contra Bot segue o maior conhecido.
  if (
    kind === "online" &&
    (profile
      ? isOwnerProfileName(profile.name)
      : mine.some(
          (p) =>
            isOwnerProfileName(p.name) ||
            isTruncatedVariant(p.name, OWNER_PROFILE_NAME_KEY),
        )) &&
    (await ownerOnlineStatsResetHoldActive(ctx))
  ) {
    return { wins: 0, losses: 0 };
  }
  return {
    wins: Math.max(
      0,
      ...mine.map((p) => winsOf(p, kind)),
      ...sameName.map((a) => winsOf(a, kind)),
    ),
    losses: Math.max(
      0,
      ...mine.map((p) => lossesOf(p, kind)),
      ...sameName.map((a) => lossesOf(a, kind)),
    ),
  };
}

async function writeServerPoints(
  ctx: Ctx,
  who: { token: string; profile: ProfileRow | null; name: string | null },
  total: number,
  now: number,
  xpTotal?: number,
  record?: { wins: number; losses: number },
  kind: RankedKind = "online",
): Promise<void> {
  // só as colunas do modo desta partida mudam: ganhar na
  // Ranqueada Bot não mexe nos pontos do Online e vice-versa
  const pointsSet =
    kind === "bot" ? { pointsBot: total } : { points: total };
  const recordSet = (row: ModeProgressRow) =>
    record
      ? kind === "bot"
        ? {
            winsBot: Math.max(winsOf(row, "bot"), record.wins),
            lossesBot: Math.max(lossesOf(row, "bot"), record.losses),
          }
        : {
            wins: Math.max(row.wins, record.wins),
            losses: Math.max(row.losses, record.losses),
          }
      : {};
  const db = ctx.db<typeof schema>();
  if (who.profile) {
    const sameName = await sameNameProfiles(ctx, who.profile.name);
    const targets = sameName.length > 0 ? sameName : [who.profile];
    for (const other of targets) {
      await db
        .update(schema.profiles)
        .set({
          ...pointsSet,
          ...(xpTotal !== undefined ? { xp: Math.max(other.xp, xpTotal) } : {}),
          ...recordSet(other),
          updatedAt: now,
        })
        .where(eq(schema.profiles.profileId, other.profileId));
    }
  }
  const name = who.profile?.name ?? who.name;
  const playerRows = await db.select().from(schema.players);
  // só mexe no registro deste aparelho — e, com o perfil provada,
  // nos registros do nome dela (são do mesmo jogador). Nome
  // digitado sem prova nunca altera o registro de outro jogador:
  // ninguém desconta ponto de vítima usando o nome dela.
  const mine = playerRows.filter(
    (p) =>
      (p.token === who.token &&
        isSamePlayerName(p.name, who.profile?.name ?? who.name ?? p.name)) ||
      (who.profile !== null && nameKey(p.name) === nameKey(who.profile.name)),
  );
  for (const p of mine) {
    await db
      .update(schema.players)
      .set({
        ...pointsSet,
        ...(xpTotal !== undefined ? { xp: Math.max(p.xp, xpTotal) } : {}),
        ...recordSet(p),
        updatedAt: now,
      })
      .where(eq(schema.players.token, p.token));
  }
  if (mine.length === 0 && name && name.length >= 2) {
    await db
      .insert(schema.players)
      .values({
        token: who.token,
        name,
        // cópia do hash da senha (b20261231-6) já nasce no
        // registro criado pelo desfecho da partida
        passwordHash: who.profile?.passwordHash ?? null,
        points: kind === "online" ? total : START_POINTS,
        pointsBot: kind === "bot" ? total : START_POINTS,
        xp: xpTotal ?? 0,
        wins: kind === "online" ? (record?.wins ?? 0) : 0,
        losses: kind === "online" ? (record?.losses ?? 0) : 0,
        winsBot: kind === "bot" ? (record?.wins ?? 0) : 0,
        lossesBot: kind === "bot" ? (record?.losses ?? 0) : 0,
        country: who.profile?.country ?? "BR",
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
  }
}

// perfil dona de um registro de partida (pelo hash guardado no
// registro, sem precisar da chave do perfil de novo: o id da partida +
// token do aparelho já provam que é o jogador dela)
async function profileOfRankedMatch(
  ctx: Ctx,
  row: RankedMatchRow,
): Promise<ProfileRow | null> {
  if (!row.profileId) return null;
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.profiles)
    .where(eq(schema.profiles.profileId, row.profileId))
    .limit(1);
  return rows[0] ?? null;
}

// resultado de um registro que já tinha desfecho (aviso
// repetido, varredura que fechou antes, heartbeat depois do
// fim): devolve XP/histórico atuais junto, senão o celular
// adotava só os pontos e o XP da partida nunca aparecia na
// tela/perfil até um sync posterior — parecia que o XP não
// contou, mesmo já gravado no servidor. xpGain sai do
// desfecho gravado (vitória +120, derrota +50, resto 0).
async function rankedResultOf(
  ctx: Ctx,
  row: RankedMatchRow,
  alreadyResolved: boolean,
): Promise<RankedResult> {
  const profile = await profileOfRankedMatch(ctx, row);
  const xp = await serverKnownXp(ctx, row.token, profile);
  const record = await serverKnownRecord(ctx, row.token, profile, row.kind);
  return {
    ok: true,
    status: row.status,
    delta: row.delta,
    points: normalizePoints(row.pointsAfter ?? row.pointsBefore),
    alreadyResolved,
    xp,
    xpGain: row.status === "won" ? 120 : row.status === "lost" ? 50 : 0,
    wins: record.wins,
    losses: record.losses,
    onlineStatsReset:
      row.kind === "online" &&
      (await ownerOnlineStatsResetFlag(
        ctx,
        profile?.name ?? row.name ?? "",
      )),
  };
}

// fecha um registro ativo com um desfecho e aplica o ganho/perda
// no servidor: vitória soma o ganho da patente, derrota e
// abandono tiram a perda da patente (piso de 1.000), cancelada
// (rival saiu primeiro) não mexe. Reivindica o desfecho primeiro
// (só quem sai de active aplica), então aviso repetido ou
// corrida entre fechar e terminar nunco perfil duas vezes.
async function settleRankedMatch(
  ctx: Ctx,
  row: RankedMatchRow,
  outcome: "won" | "lost" | "forfeited" | "cancelled",
  now: number,
): Promise<RankedResult> {
  const db = ctx.db<typeof schema>();
  const claimed = await db
    .update(schema.rankedMatches)
    .set({ status: outcome, hiddenAt: null, resolvedAt: now, updatedAt: now })
    .where(
      and(
        eq(schema.rankedMatches.id, row.id),
        eq(schema.rankedMatches.status, "active"),
      ),
    )
    .returning({ id: schema.rankedMatches.id });
  if (claimed.length === 0) {
    const current = await getRankedMatch(ctx, row.id);
    return rankedResultOf(ctx, current ?? row, true);
  }
  const profile = await profileOfRankedMatch(ctx, row);
  const prev = await serverKnownPoints(ctx, row.token, profile, row.kind);
  const step = rankStep(prev);
  const delta =
    outcome === "won"
      ? step.win
      : outcome === "cancelled"
        ? 0
        : Math.max(START_POINTS, prev - step.loss) - prev;
  const total = Math.max(START_POINTS, prev + delta);
  // nível do perfil: vitória rende 120 de XP, derrota jogada até
  // o fim rende 50; abandonar ou o rival sair não rende nada.
  // XP só sobe — perder ponto nunca derruba o nível.
  const xpGain = outcome === "won" ? 120 : outcome === "lost" ? 50 : 0;
  const xpTotal = (await serverKnownXp(ctx, row.token, profile)) + xpGain;
  // histórico do online pro perfil: vitória soma 1 vitória;
  // derrota e abandono somam 1 derrota; rival que saiu primeiro
  // (cancelled) não conta pra quem ficou. Só quem reivindicou o
  // desfecho (saiu de active) chega aqui, então aviso repetido
  // nunco perfil a mesma partida duas vezes.
  const knownRecord = await serverKnownRecord(
    ctx,
    row.token,
    profile,
    row.kind,
  );
  const record = {
    wins: knownRecord.wins + (outcome === "won" ? 1 : 0),
    losses:
      knownRecord.losses +
      (outcome === "lost" || outcome === "forfeited" ? 1 : 0),
  };
  if (delta !== 0 || xpGain > 0 || outcome !== "cancelled") {
    await writeServerPoints(
      ctx,
      { token: row.token, profile, name: row.name },
      total,
      now,
      xpTotal,
      record,
      row.kind,
    );
  }
  await db
    .update(schema.rankedMatches)
    .set({ delta, pointsAfter: total, updatedAt: now })
    .where(eq(schema.rankedMatches.id, row.id));
  // abandonou partida online: avisa o rival e libera a vaga,
  // igual a sair pelo botão Sair
  if (outcome === "forfeited" && row.kind === "online" && row.roomCode && row.slot !== null) {
    const me = await getPlayer(ctx, row.roomCode, row.slot);
    if (me && me.token === row.token) {
      await insertRoomEvent(
        ctx,
        row.roomCode,
        row.slot,
        { type: "leave", data: null },
        now,
      );
      await db
        .update(schema.roomPlayers)
        .set({
          token: `left-${now}`,
          name: null,
          verified: 0,
          ...NO_SNAPSHOT,
          rematch: 0,
          updatedAt: now - STALE_MS - 1000,
        })
        .where(
          and(
            eq(schema.roomPlayers.code, row.roomCode),
            eq(schema.roomPlayers.slot, row.slot),
          ),
        );
      if (row.slot === 0) {
        await db
          .update(schema.rooms)
          .set({ phase: "waiting", phaseAt: now, updatedAt: now })
          .where(eq(schema.rooms.code, row.roomCode));
      }
    }
  }
  ctx.invalidateQueries();
  return {
    ok: true,
    status: outcome,
    delta,
    points: total,
    alreadyResolved: false,
    xp: xpTotal,
    xpGain,
    wins: record.wins,
    losses: record.losses,
    // dono na online depois do zero pedido por ele: o
    // celular adota o histórico novo sem somar o antigo
    onlineStatsReset:
      row.kind === "online" &&
      (await ownerOnlineStatsResetFlag(
        ctx,
        profile?.name ?? row.name ?? "",
      )),
  };
}

// Resultado de verdade de uma ranqueada online, lido da sala:
// partida só conta vitória/derrota quando ela TERMINOU (placar
// chegou no alvo / fase de fim com vencedor). Busca, entrada,
// contagem, reconexão e fechamento fora de partida não contam
// nada. "undecided" = ainda jogando; "gone" = a partida nem
// começou de verdade ou o rival saiu primeiro (cancelar, sem
// derrota pra quem ficou).
type RankedRoomVerdict = "won" | "lost" | "undecided" | "gone";
async function rankedRoomVerdict(
  ctx: Ctx,
  row: RankedMatchRow,
  now: number,
): Promise<RankedRoomVerdict> {
  if (row.kind !== "online" || !row.roomCode || row.slot === null) {
    return "undecided";
  }
  const room = await getRoom(ctx, row.roomCode);
  if (!room) return "gone";
  const myScore = row.slot === 0 ? room.score0 : room.score1;
  const oppScore = row.slot === 0 ? room.score1 : room.score0;
  if (myScore >= WIN_SCORE || oppScore >= WIN_SCORE) {
    return myScore >= WIN_SCORE ? "won" : "lost";
  }
  if (room.phase === "matchEnd" && room.winner !== null) {
    return room.winner === row.slot ? "won" : "lost";
  }
  // sala voltou a esperar com vencedor gravado: alguém saiu
  // depois do fim — vale o vencedor que ficou gravado
  if (room.phase === "waiting" && room.winner !== null) {
    return room.winner === row.slot ? "won" : "lost";
  }
  if (room.phase === "waiting" || room.phase === "countdown") {
    // ainda não começou a jogar de verdade: fechar/sair aqui é
    // entrada/busca, não abandono de partida
    return "gone";
  }
  const opp = await getPlayer(ctx, row.roomCode, 1 - row.slot);
  const oppPresent =
    opp !== null &&
    !opp.token.startsWith("left-") &&
    now - opp.updatedAt < STALE_MS;
  if (!oppPresent) return "gone";
  return "undecided";
}

// fecha uma ranqueada ativa pelo veredito da sala quando ele já
// existe; devolve true se fechou (vitória/derrota de verdade ou
// cancelada sem contar), false se a partida segue valendo
async function settleByRoomVerdict(
  ctx: Ctx,
  row: RankedMatchRow,
  now: number,
): Promise<boolean> {
  const verdict = await rankedRoomVerdict(ctx, row, now);
  if (verdict === "undecided") return false;
  await settleRankedMatch(
    ctx,
    row,
    verdict === "gone" ? "cancelled" : verdict,
    now,
  );
  return true;
}

// varredura de abandono: partida ranqueada ativa de quem sumiu —
// foi pra segundo plano e não voltou na tolerância, ou parou de
// mandar sinal de vida — é abandono e perde a derrota, mesmo que
// o jogador nunca reabra o jogo. Roda nas ações que o menu e a
// busca já chamam, então o desconto aparece pra todo mundo.
// Contra o Bot NÃO varre: a partida roda 100% no aparelho, sem
// sinal de vida nem rede durante o jogo (ping 0ms) — silêncio
// ali é o normal, não abandono. Fechar o jogo no meio continua
// descontando pelo aviso de fechamento, pela pendência ao
// reabrir e ao começar outra ranqueada com ela aberta.
async function sweepStaleRankedMatches(ctx: Ctx, now: number): Promise<void> {
  const db = ctx.db<typeof schema>();
  const active = await db
    .select()
    .from(schema.rankedMatches)
    .where(eq(schema.rankedMatches.status, "active"));
  for (const row of active) {
    if (row.kind === "bot") continue;
    const hiddenTooLong =
      row.hiddenAt !== null && now - row.hiddenAt >= RANKED_HIDDEN_GRACE_MS;
    const silentTooLong = now - row.updatedAt >= RANKED_STALE_MS;
    if (!hiddenTooLong && !silentTooLong) continue;
    // partida já terminada na sala conta o resultado de verdade,
    // nunca abandono; partida que nem começou ou rival que saiu
    // primeiro cancela sem derrota pra quem ficou
    if (await settleByRoomVerdict(ctx, row, now)) continue;
    // ainda sincronizando na sala = ainda jogando (o sinal de
    // vida pode ter falhado com a rede lenta, mas a posição dele
    // continua chegando): não é abandono, limpa a marca
    if (row.roomCode && row.slot !== null) {
      const me = await getPlayer(ctx, row.roomCode, row.slot);
      if (
        me &&
        me.token === row.token &&
        now - me.updatedAt < STALE_MS
      ) {
        await db
          .update(schema.rankedMatches)
          .set({ hiddenAt: null, updatedAt: now })
          .where(eq(schema.rankedMatches.id, row.id));
        continue;
      }
    }
    await settleRankedMatch(ctx, row, "forfeited", now);
  }
  // registro antigo já resolvido não precisa ficar pra sempre
  await db
    .delete(schema.rankedMatches)
    .where(
      and(
        ne(schema.rankedMatches.status, "active"),
        lt(schema.rankedMatches.resolvedAt, now - 30 * 24 * 60 * 60 * 1000),
      ),
    );
}

// Varredura na entrada do perfil: ela só adianta o desconto
// de abandono pra pontuação já vir certa — se ela falhar, a
// entrada continua (a próxima ação do menu varre de novo),
// nunca vira "o servidor deu erro" na tela de Entrar.
async function sweepBeforeProfileEntry(ctx: Ctx, now: number): Promise<void> {
  try {
    await sweepStaleRankedMatches(ctx, now);
  } catch {
    // segue pra entrada; o desconto vale na próxima varredura
  }
}

interface RankedMatchArgs {
  matchId: string;
  token: string;
  name: string;
  kind: "online" | "bot";
  code?: string;
  slot?: number;
  profileKey?: string;
  profileCode?: string;
}

// acha o registro da partida ou cria ele na hora: o aviso de
// abandono ao fechar o jogo pode chegar antes do registro de
// começo (rede fora de ordem), e mesmo assim o desconto tem que
// valer. Nome de perfil sem o perfil aberto não entra no registro
// (impostor não desconta ponto de ninguém).
async function ensureRankedMatch(
  ctx: Ctx,
  args: RankedMatchArgs,
  now: number,
): Promise<RankedMatchRow | null> {
  const existing = await getRankedMatch(ctx, args.matchId);
  if (existing) return existing.token === args.token ? existing : null;
  const profile = await profileByProof(ctx, {
    profileKey: args.profileKey,
  });
  const identity = await provenIdentity(ctx, args.name, {
    profileKey: args.profileKey,
  });
  const db = ctx.db<typeof schema>();
  // sem perfil provada, nome que já é de outro jogador no ranking
  // não entra no registro: a partida vale só pro token deste
  // aparelho, sem tocar nos pontos de quem tem esse nome
  let matchName = identity.name;
  if (!profile && matchName) {
    const nameToCheck = matchName;
    const playerRows = await db.select().from(schema.players);
    const takenByOther = playerRows.some(
      (p) => p.token !== args.token && nameKey(p.name) === nameKey(nameToCheck),
    );
    if (takenByOther) matchName = null;
  }
  await db
    .insert(schema.rankedMatches)
    .values({
      id: args.matchId,
      token: args.token,
      profileId: profile?.profileId ?? null,
      name: matchName,
      kind: args.kind,
      roomCode: args.code ?? null,
      slot: args.slot ?? null,
      status: "active",
      pointsBefore: await serverKnownPoints(
        ctx,
        args.token,
        profile,
        args.kind,
      ),
      delta: 0,
      pointsAfter: null,
      hiddenAt: null,
      createdAt: now,
      updatedAt: now,
      resolvedAt: null,
    })
    .onConflictDoNothing();
  const row = await getRankedMatch(ctx, args.matchId);
  return row && row.token === args.token ? row : null;
}

// total antigo de um aparelho que ainda não viu o desconto do
// abandono não pode ressuscitar os pontos: logo depois de um
// abandono, sync/save só sobe de novo se uma partida ranqueada
// terminou de verdade depois dele (vitória/derrota registrada)
async function recentForfeitBlocksRaise(
  ctx: Ctx,
  token: string,
  profile: ProfileRow | null,
  now: number,
): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.rankedMatches);
  const mine = rows.filter((r) =>
    profile !== null
      ? r.profileId === profile.profileId
      : r.token === token,
  );
  const lastForfeitAt = Math.max(
    0,
    ...mine
      .filter((r) => r.status === "forfeited")
      .map((r) => r.resolvedAt ?? 0),
  );
  if (lastForfeitAt === 0 || now - lastForfeitAt > 30 * 60 * 1000) return false;
  return !mine.some(
    (r) =>
      (r.status === "won" || r.status === "lost") &&
      (r.resolvedAt ?? 0) > lastForfeitAt,
  );
}

const rankedMatchRequest = {
  matchId: rankedMatchIdSchema,
  token: tokenSchema,
  name: playerNameSchema,
  kind: z.enum(["online", "bot"]).default("bot"),
  code: codeSchema.optional(),
  slot: z.number().int().min(0).max(1).optional(),
  profileKey: profileKeySchema,
};

// Avança fases que dependem só do relógio (contagem -> jogando).
// Round novo e revanche dependem de pedido dos jogadores (eventos).
async function tickRoom(ctx: Ctx, code: string, now: number) {
  const db = ctx.db<typeof schema>();
  const room = await getRoom(ctx, code);
  if (!room) return null;
  const patch: Partial<typeof schema.rooms.$inferInsert> = {};
  if (room.phase === "countdown" && now >= room.phaseAt) {
    patch.phase = "play";
    patch.phaseAt = now;
  }
  if (Object.keys(patch).length > 0) {
    patch.updatedAt = now;
    await db.update(schema.rooms).set(patch).where(eq(schema.rooms.code, code));
    return { ...room, ...patch };
  }
  return room;
}

type RoomRow = typeof schema.rooms.$inferSelect;

async function buildState(
  ctx: Ctx,
  code: string,
  slot: number,
  lastSeq: number,
  now: number,
  // o sync já leu a sala e o próprio jogador pra validar o
  // pedido: reler os dois aqui eram 2 consultas a mais em todo
  // sync (20x/s por jogador) somando no ping da partida
  known?: { room?: RoomRow | null; me?: RoomPlayerRow | null },
): Promise<RoomState> {
  const db = ctx.db<typeof schema>();
  const [room, me, opp, rows] = await Promise.all([
    known?.room !== undefined ? Promise.resolve(known.room) : tickRoom(ctx, code, now),
    known?.me !== undefined ? Promise.resolve(known.me) : getPlayer(ctx, code, slot),
    getPlayer(ctx, code, 1 - slot),
    db
      .select()
      .from(schema.roomEvents)
      .where(and(eq(schema.roomEvents.code, code), gt(schema.roomEvents.id, lastSeq)))
      .orderBy(asc(schema.roomEvents.id))
      .limit(200),
  ]);
  if (!room) return emptyState("Sala não encontrada. Confere o código!");
  const shotIds = rows.filter((r) => r.type === "shot").map((r) => r.id);
  const bulletRows =
    shotIds.length > 0
      ? await db
          .select()
          .from(schema.roomEventBullets)
          .where(inArray(schema.roomEventBullets.eventId, shotIds))
          .orderBy(
            asc(schema.roomEventBullets.eventId),
            asc(schema.roomEventBullets.idx),
          )
      : [];
  const events = rows.map((r) =>
    roomEventOut(
      r,
      bulletRows.filter((b) => b.eventId === r.id),
    ),
  );
  const [opponentAvatarUrl, myAvatarUrl] = await Promise.all([
    avatarUrlOf(ctx, opp?.avatarBlobKey),
    avatarUrlOf(ctx, me?.avatarBlobKey),
  ]);
  return {
    ok: true,
    error: null,
    // hora de agora, no fim do sync: o celular usa pra estimar
    // a idade do snapshot/eventos do rival e projetar até o presente
    serverNow: Date.now(),
    phase: room.phase,
    round: room.round,
    score0: room.score0,
    score1: room.score1,
    phaseAt: room.phaseAt,
    winner: room.winner,
    // arena da rodada atual: room.arena é a da rodada 1 e a roda
    // gira a cada rodada (ver arenaForRound)
    arena: arenaForRound(room.arena, room.round),
    opponent: opp ? snapshotOf(opp) : null,
    opponentAt: opp?.updatedAt ?? 0,
    opponentName: opp?.name ? opp.name : null,
    opponentVerified: opp?.verified === 1,
    myVerified: me?.verified === 1,
    opponentAvatarUrl,
    myAvatarUrl,
    // 8s de silêncio pra contar como desconectado: com ping
    // alto o sync do rival atrasa em rajada e 4s piscava o
    // aviso "Rival desconectou" no meio da luta
    opponentOnline: opp !== null && now - opp.updatedAt < 8000,
    opponentRematch: opp !== null && opp.rematch === 1,
    myRematch: me !== null && me.rematch === 1,
    events,
    lastSeq: events.length > 0 ? (events[events.length - 1]?.seq ?? lastSeq) : lastSeq,
  };
}

// Processa os eventos que mudam a partida (os outros só são repassados
// pro rival pela fila). Roda dentro do sync de quem mandou.
async function processEvents(
  ctx: Ctx,
  code: string,
  slot: number,
  events: { type: string }[],
  now: number,
): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  // true = algum evento mexeu na sala (morte/rodada/revanche):
  // quem chama relê a sala; senão reaproveita a que já leu
  let roomChanged = false;
  for (const ev of events) {
    // tiro/escudo/emoji/granada só são repassados: reler a sala
    // pra cada um deles era consulta à toa no meio do sync
    if (ev.type !== "death" && ev.type !== "nextRound" && ev.type !== "rematch") continue;
    const room = await getRoom(ctx, code);
    if (!room) return roomChanged;
    roomChanged = true;
    if (ev.type === "death" && room.phase === "play") {
      // quem morreu avisa; ponto pro rival
      const score0 = room.score0 + (slot === 1 ? 1 : 0);
      const score1 = room.score1 + (slot === 0 ? 1 : 0);
      const winner = score0 >= WIN_SCORE ? 0 : score1 >= WIN_SCORE ? 1 : null;
      await db
        .update(schema.rooms)
        .set({
          score0,
          score1,
          winner,
          phase: winner !== null ? "matchEnd" : "roundEnd",
          phaseAt: now,
          updatedAt: now,
        })
        .where(eq(schema.rooms.code, code));
    } else if (ev.type === "nextRound" && room.phase === "roundEnd" && now - room.phaseAt >= ROUND_END_MS - 400) {
      await db
        .update(schema.rooms)
        .set({
          phase: "countdown",
          round: room.round + 1,
          phaseAt: now + COUNTDOWN_MS,
          updatedAt: now,
        })
        .where(eq(schema.rooms.code, code));
    } else if (ev.type === "rematch" && room.phase === "matchEnd") {
      await db
        .update(schema.roomPlayers)
        .set({ rematch: 1, updatedAt: now })
        .where(and(eq(schema.roomPlayers.code, code), eq(schema.roomPlayers.slot, slot)));
      const opp = await getPlayer(ctx, code, 1 - slot);
      if (opp && opp.rematch === 1) {
        // os dois toparam: zera o placar e começa de novo
        await db
          .update(schema.roomPlayers)
          .set({ rematch: 0 })
          .where(eq(schema.roomPlayers.code, code));
        await db
          .update(schema.rooms)
          .set({
            phase: "countdown",
            round: 1,
            score0: 0,
            score1: 0,
            winner: null,
            phaseAt: now + COUNTDOWN_MS,
            updatedAt: now,
          })
          .where(eq(schema.rooms.code, code));
      }
    }
  }
  return roomChanged;
}

// Músicas do dono fora do pacote de publicação (ver
// getMusicUrls/saveMusicTrack/seedMusicTracks): chave no
// ctx.blobs, tamanho e SHA-256 exatos dos arquivos que ele
// mandou (client/src/assets/menu-music.mp3 e match-music.mp3,
// que continuam na pasta do jogo como fonte da semeadura).
const MUSIC_TRACKS = {
  menu: {
    key: "music/menu-music.mp3",
    size: 3_700_609,
    sha256:
      "f2d1486d5022c99cfe663df3a9989d013479513a1c0863a0bd711d674f459bcc",
  },
  match: {
    key: "music/match-music.mp3",
    size: 1_648_475,
    sha256:
      "8cfeb85d31f5b9b09c5224eb58c7b71767df2119b5730d9393f8a68d85248145",
  },
} as const;
type MusicTrackName = keyof typeof MUSIC_TRACKS;

async function musicUrlOf(
  ctx: Ctx,
  track: MusicTrackName,
): Promise<string | null> {
  const spec = MUSIC_TRACKS[track];
  try {
    const head = await ctx.blobs.head(spec.key);
    if (!head || head.size !== spec.size) return null;
    return await ctx.blobs.getUrl(spec.key, { public: true });
  } catch {
    return null;
  }
}

function decodeBase64Bytes(base64: string): Uint8Array | null {
  let binary: string;
  try {
    binary = atob(base64);
  } catch {
    return null;
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export const Actions = {
  // ping leve: não toca no banco, só devolve a hora do servidor;
  // o jogo mede a ida e volta e mostra na tela na busca e na
  // partida online. Contra o Bot não mede: é 100% local, 0ms.
  ping: defineAction({
    description:
      "Responde na hora, sem tocar no banco, pra o jogo medir e mostrar o ping até o servidor.",
    request: z.object({}),
    response: z.object({ serverNow: z.number() }),
    async handler() {
      return { serverNow: Date.now() };
    },
  }),
  // marcador de build: não toca no banco nem no Neon, só diz
  // qual código o servidor tá rodando — é assim que se prova
  // que o deploy do Render pegou a versão nova (comparar com
  // o código no rodapé da entrada do jogo). Ver BUILD_MARKER.
  buildInfo: defineAction({
    description:
      "Devolve o código interno do build que o servidor tá rodando, pra conferir se o link público já tá na versão nova (a versão mostrada no jogo continua v1.0).",
    request: z.object({}),
    response: z.object({ ok: z.boolean(), game: z.string(), build: z.string() }),
    async handler() {
      return { ok: true, game: "Rush Strike", build: BUILD_MARKER };
    },
  }),
  // diagnóstico de persistência (b20261231-8): prova
  // escrita+leitura no Neon e diz se a variável tá
  // ausente/errada no servidor público (misconfigured), se
  // a escrita tá falhando (failed) ou se tá tudo durável
  // (ok), com a conta do dono como ela tá NO NEON. Nunca
  // devolve segredo, hash nem string de conexão.
  persistenceInfo: defineDurableAction({
    description:
      "Diagnostica a persistência das contas: prova escrita e leitura no banco durável e devolve o estado da sincronização e da conta do dono sem expor segredo.",
    request: z.object({}),
    response: z.object({
      build: z.string(),
      status: z.enum(["disabled", "misconfigured", "ok", "failed"]),
      external: z.boolean(),
      configured: z.boolean().nullable(),
      errorKind: z.string().nullable(),
      pullOutcome: z.string(),
      pullEverSucceeded: z.boolean(),
      lastPullOkAt: z.number(),
      lastPushOkAt: z.number(),
      lastPushFailed: z.boolean(),
      failedTables: z.array(z.string()),
      localProfiles: z.number(),
      localPlayers: z.number(),
      remoteProfiles: z.number().nullable(),
      remotePlayers: z.number().nullable(),
      ownerLocal: z
        .object({
          pointsBot: z.number(),
          pointsOnline: z.number(),
          xp: z.number(),
          character: z.string().nullable(),
          verified: z.boolean(),
          playerId: z.number().nullable(),
          hasPassword: z.boolean(),
        })
        .nullable(),
      ownerRemote: z
        .object({
          pointsBot: z.number(),
          pointsOnline: z.number(),
          xp: z.number(),
          character: z.string().nullable(),
          verified: z.boolean(),
          playerId: z.number().nullable(),
          hasPassword: z.boolean(),
        })
        .nullable(),
    }),
    priority: true,
    pushBudgetMs: 12_000,
    async handler(ctx) {
      const now = Date.now();
      const allowed = await hitRateLimit(
        ctx,
        "sync_profile",
        "persistence-info",
        30,
        60 * 60_000,
        now,
      ).catch(() => true);
      const db = ctx.db<typeof schema>();
      const [profileRows, playerRows] = await Promise.all([
        db.select().from(schema.profiles),
        db.select().from(schema.players),
      ]);
      // b20270101-2: diagnóstico público não devolve dados
      // da conta do dono (pontos/XP/ID/senha) pra ninguém
      const ownerLocal = null;
      if (!allowed) {
        const mirror = neonMirrorState();
        return {
          build: BUILD_MARKER,
          status: "failed" as const,
          external: mirror.external,
          configured: mirror.configured,
          errorKind: "rate_limited",
          pullOutcome: mirror.lastPullOutcome,
          pullEverSucceeded: mirror.pullEverSucceeded,
          lastPullOkAt: mirror.lastPullOkAt,
          lastPushOkAt: mirror.lastPushOkAt,
          lastPushFailed: mirror.lastPushFailed,
          failedTables: mirror.lastPushFailedTables,
          localProfiles: profileRows.length,
          localPlayers: playerRows.length,
          remoteProfiles: null,
          remotePlayers: null,
          ownerLocal,
          ownerRemote: null,
        };
      }
      // sobe o estado atual (piso do dono incluso) antes de
      // provar: o diagnóstico mostra a conta como ela ficou
      // no Neon depois desta ação, não antes dela
      await neonPush(ctx, { status: "failed", seen: new Map() }).catch(
        () => undefined,
      );
      const probe = await neonPersistenceProbe(ctx);
      const mirror = neonMirrorState();
      return {
        build: BUILD_MARKER,
        status: probe.status,
        external: probe.external,
        configured: probe.configured,
        errorKind: probe.errorKind ?? mirror.lastErrorKind,
        pullOutcome: mirror.lastPullOutcome,
        pullEverSucceeded: mirror.pullEverSucceeded,
        lastPullOkAt: mirror.lastPullOkAt,
        lastPushOkAt: mirror.lastPushOkAt,
        lastPushFailed: mirror.lastPushFailed,
        failedTables: mirror.lastPushFailedTables,
        localProfiles: profileRows.length,
        localPlayers: playerRows.length,
        remoteProfiles: probe.remoteProfiles,
        remotePlayers: probe.remotePlayers,
        ownerLocal,
        ownerRemote: null,
      };
    },
  }),
  createRoom: defineDurableAction({
    description: "Cria uma sala x1 online começando na arena escolhida (depois a arena muda a cada rodada, rodando pelas 4) e devolve o código de 4 letras pra mandar pro amigo.",
    request: z.object({
      token: tokenSchema,
      weapon: weaponSchema,
      name: playerNameSchema,
      // perfil aberto neste aparelho (opcional): prova o selo
      // de verificado
      profileKey: profileKeySchema,
      // default: celular com versão antiga do jogo ainda cria sala
      arena: arenaSchema.default("classica"),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      code: z.string().nullable(),
      slot: z.number(),
      arena: arenaSchema,
      serverNow: z.number(),
      verified: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      // anti-spam: criar sala atrás de sala é bloqueado por um tempo
      if (!(await hitRateLimit(ctx, "create_room", args.token, 20, 60_000, now))) {
        return { ok: false, error: "Muitas salas criadas seguidas. Espera um pouquinho e tenta de novo!", code: null, slot: 0, arena: args.arena, serverNow: now, verified: false };
      }
      const identity = await provenIdentity(ctx, args.name, {
        profileKey: args.profileKey,
      });
      // limpa salas velhas de vez em quando
      await db.delete(schema.rooms).where(lt(schema.rooms.updatedAt, now - ROOM_TTL_MS));
      for (let attempt = 0; attempt < 12; attempt++) {
        const code = randomCode();
        const existing = await getRoom(ctx, code);
        if (existing) continue;
        await db.insert(schema.rooms).values({
          code,
          phase: "waiting",
          round: 1,
          score0: 0,
          score1: 0,
          phaseAt: now,
          winner: null,
          arena: args.arena,
          createdAt: now,
          updatedAt: now,
        });
        await db.insert(schema.roomPlayers).values({
          code,
          slot: 0,
          token: args.token,
          name: identity.name,
          verified: identity.verified ? 1 : 0,
          avatarBlobKey: identity.avatarBlobKey,
          weapon: args.weapon,
          ...NO_SNAPSHOT,
          rematch: 0,
          updatedAt: now,
        });
        ctx.invalidateQueries();
        return { ok: true, error: null, code, slot: 0, arena: args.arena, serverNow: now, verified: identity.verified };
      }
      return { ok: false, error: "Não consegui criar a sala agora. Tenta de novo!", code: null, slot: 0, arena: args.arena, serverNow: now, verified: identity.verified };
    },
  }),

  joinRoom: defineDurableAction({
    description: "Entra numa sala x1 pelo código de 4 letras (ou reconecta na sua vaga) e devolve a arena da 1ª rodada da sala (depois muda a cada rodada, rodando pelas 4).",
    request: z.object({
      code: codeSchema,
      token: tokenSchema,
      weapon: weaponSchema,
      name: playerNameSchema,
      // perfil aberto neste aparelho (opcional): prova o selo
      // de verificado
      profileKey: profileKeySchema,
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      code: z.string().nullable(),
      slot: z.number(),
      arena: arenaSchema,
      serverNow: z.number(),
      verified: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      // anti força bruta: adivinhar código de sala tentando sem
      // parar é bloqueado por um tempo (entrar/reconectar normal
      // usa pouquíssimas tentativas)
      if (!(await hitRateLimit(ctx, "join_room", args.token, 30, 60_000, now))) {
        return { ok: false, error: "Muitas tentativas seguidas. Espera um pouquinho e tenta de novo!", code: null, slot: 1, arena: "classica" as const, serverNow: now, verified: false };
      }
      const identity = await provenIdentity(ctx, args.name, {
        profileKey: args.profileKey,
      });
      const room = await getRoom(ctx, args.code);
      if (!room) {
        // o caso mais comum: um criou a sala dentro do app e o
        // outro tentou entrar pelo link público (ou o contrário) —
        // são cópias separadas do jogo, com dados separados, e a
        // sala de uma não existe na outra. Os dois precisam abrir
        // o mesmo link, com quem criou esperando na tela da sala.
        return { ok: false, error: "Sala não encontrada. Confere o código e abre o mesmo link que teu amigo abriu pra criar a sala — um no link e outro dentro do app não se encontram. Se ele fechou a sala, pede pra criar outra e ficar esperando nela!", code: null, slot: 1, arena: "classica" as const, serverNow: now, verified: identity.verified };
      }
      // reconexão: mesmo token volta pra mesma vaga. Com o perfil
      // provada de novo, nome e selo atualizam; sem prova, mantém
      // o nome/selo que já estavam guardados na vaga
      for (const slot of [0, 1]) {
        const p = await getPlayer(ctx, args.code, slot);
        if (p && p.token === args.token) {
          const verified = identity.proven ? identity.verified : p.verified === 1;
          await db
            .update(schema.roomPlayers)
            .set({
              weapon: args.weapon,
              name: identity.proven
                ? identity.name
                : p.verified === 1
                  ? p.name
                  : cleanName(args.name) || p.name,
              verified: verified ? 1 : 0,
              // foto acompanha a prova: com o perfil provada vale
              // a foto atual dela; sem prova, mantém a da vaga
              avatarBlobKey: identity.proven
                ? identity.avatarBlobKey
                : p.avatarBlobKey,
              updatedAt: now,
            })
            .where(and(eq(schema.roomPlayers.code, args.code), eq(schema.roomPlayers.slot, slot)));
          return { ok: true, error: null, code: args.code, slot, arena: room.arena, serverNow: now, verified };
        }
      }
      const guest = await getPlayer(ctx, args.code, 1);
      const guestGone = guest !== null && now - guest.updatedAt > STALE_MS;
      if (guest && !guestGone) {
        return { ok: false, error: "Essa sala já tem 2 jogadores!", code: null, slot: 1, arena: room.arena, serverNow: now, verified: identity.verified };
      }
      if (guest) {
        await db
          .update(schema.roomPlayers)
          .set({
            token: args.token,
            name: identity.name,
            verified: identity.verified ? 1 : 0,
            avatarBlobKey: identity.avatarBlobKey,
            weapon: args.weapon,
            ...NO_SNAPSHOT,
            rematch: 0,
            updatedAt: now,
          })
          .where(and(eq(schema.roomPlayers.code, args.code), eq(schema.roomPlayers.slot, 1)));
      } else {
        await db.insert(schema.roomPlayers).values({
          code: args.code,
          slot: 1,
          token: args.token,
          name: identity.name,
          verified: identity.verified ? 1 : 0,
          avatarBlobKey: identity.avatarBlobKey,
          weapon: args.weapon,
          ...NO_SNAPSHOT,
          rematch: 0,
          updatedAt: now,
        });
      }
      // segundo jogador entrou: começa a contagem do round 1
      await db
        .update(schema.rooms)
        .set({
          phase: "countdown",
          round: 1,
          score0: 0,
          score1: 0,
          winner: null,
          phaseAt: now + COUNTDOWN_MS + 600,
          updatedAt: now,
        })
        .where(eq(schema.rooms.code, args.code));
      await deleteRoomEvents(ctx, args.code);
      ctx.invalidateQueries();
      return { ok: true, error: null, code: args.code, slot: 1, arena: room.arena, serverNow: now, verified: identity.verified };
    },
  }),

  sync: defineAction({
    description:
      "Sincroniza a partida: manda snapshot e eventos do jogador e recebe o estado da sala, o rival e os eventos dele.",
    request: z.object({
      code: codeSchema,
      slot: z.number().int().min(0).max(1),
      token: tokenSchema,
      snapshot: snapshotSchema.nullable(),
      name: playerNameSchema,
      events: z.array(eventInSchema).max(40),
      lastSeq: z.number().int().min(0),
      // número deste sync (cresce a cada pedido do mesmo celular):
      // com pedidos em voo, snapshot velho não sobrescreve o novo
      seq: z.number().int().min(0).optional(),
    }),
    response: roomStateSchema,
    async handler(ctx, args): Promise<RoomState> {
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      // jogador e sala ao mesmo tempo (consultas em série somavam
      // no tempo de resposta de cada sync = lag na partida)
      const [me, room] = await Promise.all([
        getPlayer(ctx, args.code, args.slot),
        tickRoom(ctx, args.code, now),
      ]);
      if (!me || me.token !== args.token) {
        return emptyState("Você saiu da sala ou a sala acabou.");
      }
      // anti-flood: posição vai no máximo 20x/s e evento urgente
      // (tiro/escudo/granada) sai na hora sem posição junto, então
      // em troca de tiros pesada o total passa de 20 pedidos/s;
      // muito além do ritmo do jogo, o sync é ignorado (devolve
      // o estado atual, sem aplicar nada)
      pruneMemoryMaps(now);
      const syncKey = `${args.code}:${args.slot}`;
      const window = syncWindows.get(syncKey) ?? { count: 0, windowStart: now };
      if (now - window.windowStart >= 1000) {
        window.count = 0;
        window.windowStart = now;
      }
      window.count += 1;
      syncWindows.set(syncKey, window);
      if (window.count > 55) {
        return buildState(ctx, args.code, args.slot, args.lastSeq, now, { room, me });
      }
      // a fase já avançou pelo relógio no tickRoom acima, antes de
      // processar eventos (morte no sync que cruza o fim da
      // contagem não é descartada)
      const phase = room?.phase ?? "waiting";
      // snapshot velho (pedido em voo que chegou depois do novo):
      // não aplica a posição antiga; os eventos dele ainda valem.
      // Salto gigante no número = partida/chave do perfil nova, recomeça.
      let staleSnapshot = false;
      if (args.seq !== undefined) {
        const prevSeq = lastSyncSeq.get(syncKey);
        if (prevSeq && args.seq <= prevSeq.seq && prevSeq.seq - args.seq < 10_000_000) {
          staleSnapshot = true;
        } else {
          lastSyncSeq.set(syncKey, { seq: args.seq, at: now });
        }
      }
      // nome no sync: quem tem selo fica com o nome do perfil
      // provada, e ninguém troca o nome no meio da partida pro nome
      // de umo perfil registrada (impostor) — sem prova, nome
      // reservado não entra
      let syncName = me.name;
      const submittedName = cleanName(args.name);
      if (me.verified !== 1 && submittedName && submittedName !== me.name) {
        const profileRows = await db.select().from(schema.profiles);
        const reserved = profileRows.some(
          (a) =>
            nameKey(a.name) === nameKey(submittedName) ||
            isTruncatedVariant(submittedName, a.name) ||
            isTruncatedVariant(a.name, submittedName),
        );
        if (!reserved) syncName = submittedName;
      }
      // prêmio e skin de patente limitados aos pontos que o
      // servidor conhece deste aparelho (ranking): snapshot
      // não inventa Prata/Ouro/Platina/Diamante/Mestre. A
      // consulta só acontece quando o snapshot pede algo de
      // patente (prêmio, Dourada ou skin trancada)
      let rewardCap = 0;
      let knownPoints = START_POINTS;
      let knownWins = 0;
      const snap = args.snapshot;
      if (
        snap &&
        (snap.reward > 0 ||
          snap.skin === "dourada" ||
          (SKIN_UNLOCK_POINTS[snap.character] ?? 0) > 0)
      ) {
        const cached = knownPointsCache.get(args.token);
        if (cached && now - cached.at < 15_000) {
          knownPoints = cached.points;
          knownWins = cached.wins;
        } else {
          const profileRows = await db
            .select()
            .from(schema.players)
            .where(eq(schema.players.token, args.token))
            .limit(1);
          const knownRow = profileRows[0];
          knownPoints = knownRow
            ? Math.max(pointsOf(knownRow, "online"), pointsOf(knownRow, "bot"))
            : START_POINTS;
          knownWins = knownRow
            ? Math.max(winsOf(knownRow, "online"), winsOf(knownRow, "bot"))
            : 0;
          knownPointsCache.set(args.token, {
            points: knownPoints,
            wins: knownWins,
            at: now,
          });
        }
        rewardCap = rewardTierForPoints(knownPoints);
      }
      const prevSnapshot = snapshotOf(me);
      const cleanSnapshot = args.snapshot && !staleSnapshot
        ? sanitizeSnapshot(prevSnapshot, args.snapshot, {
            phase,
            moveKey: syncKey,
            weapon: me.weapon,
            rewardCap,
            knownPoints,
            knownWins,
            prevAt: me.updatedAt,
            now,
          })
        : null;
      // só grava quando algo mudou de verdade (posição/vida/nome)
      // ou pra renovar a presença: snapshot repetido (parado,
      // esperando, tela final) e snapshot velho em voo não viram
      // escrita — era uma escrita por sync, 20x/s por jogador,
      // disputando o banco com o sync do rival
      const snapshotChanged =
        cleanSnapshot !== null &&
        (prevSnapshot === null || !sameSnapshot(prevSnapshot, cleanSnapshot));
      const presenceStale = now - me.updatedAt >= 1000;
      let meRow: RoomPlayerRow = me;
      if (snapshotChanged || syncName !== me.name || presenceStale) {
        await db
          .update(schema.roomPlayers)
          .set({
            name: syncName,
            ...(cleanSnapshot ? snapshotColumns(cleanSnapshot) : {}),
            // arma é a da entrada na sala, o estado não troca
            weapon: me.weapon,
            updatedAt: now,
          })
          .where(and(eq(schema.roomPlayers.code, args.code), eq(schema.roomPlayers.slot, args.slot)));
        meRow = { ...me, name: syncName, updatedAt: now };
      }
      const validEvents = sanitizeEvents(
        args.events,
        {
          phase,
          round: room?.round ?? 1,
          eventKey: syncKey,
          weapon: me.weapon,
          snapshot: cleanSnapshot,
          prevSnapshot,
          now,
        },
      );
      for (const ev of validEvents) {
        await insertRoomEvent(ctx, args.code, args.slot, ev, now);
      }
      const roomChanged =
        validEvents.length > 0
          ? await processEvents(ctx, args.code, args.slot, validEvents, now)
          : false;
      // "sala viva" só precisa renovar de vez em quando (a limpeza
      // apaga sala parada há muito tempo): escrever isso em todo
      // sync era uma escrita a mais somando no lag
      if (!room || now - room.updatedAt > 20_000) {
        await db
          .update(schema.rooms)
          .set({ updatedAt: now })
          .where(eq(schema.rooms.code, args.code));
      }
      // poda a fila de eventos antigos (ninguém volta mais de 400
      // eventos): raramente e fora da luta, pra poda não virar
      // um pico de lag no meio da troca de tiros
      if (args.lastSeq > 0 && phase !== "play" && Math.random() < 0.02) {
        await deleteRoomEvents(ctx, args.code, args.lastSeq - 400);
      }
      // sem invalidateQueries aqui: o jogo busca o estado da sala
      // na mão a cada sync (não usa query automática nenhuma), e
      // invalidar 20x/s por jogador só pesava no servidor.
      // Sala/jogador já lidos vão junto: buildState só busca o
      // rival e os eventos (relê a sala só se um evento mexeu nela)
      return buildState(ctx, args.code, args.slot, args.lastSeq, now, {
        room: roomChanged ? undefined : room,
        me: roomChanged ? undefined : meRow,
      });
    },
  }),

  leaveRoom: defineAction({
    description: "Sai da sala x1 e avisa o rival.",
    request: z.object({ code: codeSchema, slot: z.number().int().min(0).max(1), token: tokenSchema }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      const me = await getPlayer(ctx, args.code, args.slot);
      if (!me || me.token !== args.token) return { ok: false };
      // sair da sala de uma ranqueada JOGANDO de verdade é
      // abandono e perde a derrota no servidor, venha o aviso de
      // onde vier (botão Sair, fechar o jogo, voltar). Partida já
      // decidida conta o resultado dela (vitória não vira derrota
      // por sair na tela final); contagem/entrada e rival que
      // saiu primeiro não contam nada pra quem ficou.
      const room = await getRoom(ctx, args.code);
      const active = await db
        .select()
        .from(schema.rankedMatches)
        .where(
          and(
            eq(schema.rankedMatches.status, "active"),
            eq(schema.rankedMatches.roomCode, args.code),
            eq(schema.rankedMatches.token, args.token),
          ),
        );
      let forfeitedAny = false;
      for (const row of active) {
        if (await settleByRoomVerdict(ctx, row, now)) continue;
        await settleRankedMatch(ctx, row, "forfeited", now);
        forfeitedAny = true;
      }
      // o abandono já avisou o rival e liberou a vaga
      if (forfeitedAny) return { ok: true };
      await insertRoomEvent(
        ctx,
        args.code,
        args.slot,
        { type: "leave", data: null },
        now,
      );
      // marca como fora há muito tempo: a vaga libera e o rival vê offline
      await db
        .update(schema.roomPlayers)
        .set({ token: `left-${now}`, name: null, verified: 0, avatarBlobKey: null, ...NO_SNAPSHOT, rematch: 0, updatedAt: now - STALE_MS - 1000 })
        .where(and(eq(schema.roomPlayers.code, args.code), eq(schema.roomPlayers.slot, args.slot)));
      if (args.slot === 0 && room?.phase === "waiting") {
        // quem criou cancelou antes de alguém entrar: a sala
        // acaba de verdade e o código para de valer (antes ele
        // continuava aceitando entrada pra uma partida sem o
        // dono da sala). Pra jogar, é só criar outra sala.
        await deleteRoomEvents(ctx, args.code);
        await db
          .delete(schema.roomPlayers)
          .where(eq(schema.roomPlayers.code, args.code));
        await db.delete(schema.rooms).where(eq(schema.rooms.code, args.code));
      } else if (args.slot === 0) {
        // quem criou saiu no meio/fim: a sala volta a esperar
        // (o código continua valendo pra revanche/reconexão)
        await db
          .update(schema.rooms)
          .set({ phase: "waiting", phaseAt: now, updatedAt: now })
          .where(eq(schema.rooms.code, args.code));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  findMatch: defineDurableAction({
    description:
      "Procura partida da Ranqueada BR agora (só com o perfil aberto; sem perfil devolve needsProfile): se tiver outro jogador procurando, cria a sala e pareia os dois; senão entra na fila de espera.",
    request: z.object({
      token: tokenSchema,
      weapon: weaponSchema,
      name: playerNameSchema,
      // perfil aberto neste aparelho (obrigatório pra ranqueada):
      // prova o perfil e o selo de verificado
      profileKey: profileKeySchema,
      arena: arenaSchema.default("classica"),
      points: z.number().int().min(0).max(100000).default(1000),
    }),
    response: z.object({
      status: z.enum(["searching", "matched", "needsProfile"]),
      code: z.string().nullable(),
      slot: z.number(),
      arena: arenaSchema,
      verified: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      // quem abandonou ranqueada e sumiu perde a derrota antes
      // de qualquer busca nova valer
      await sweepStaleRankedMatches(ctx, now);
      // anti-spam na fila de busca
      if (!(await hitRateLimit(ctx, "find_match", args.token, 30, 60_000, now))) {
        return { status: "searching" as const, code: null, slot: 0, arena: args.arena, verified: false };
      }
      const identity = await provenIdentity(ctx, args.name, {
        profileKey: args.profileKey,
      });
      // pontos da busca são os que o servidor conhece (perfil
      // aberto ou registro do ranking deste aparelho), nunca o
      // total que o celular manda
      const provenProfile = await profileByProof(ctx, {
        profileKey: args.profileKey,
      });
      // Ranqueada BR só com perfil: sem perfil provado (chave do perfil
      // desta abertura), não entra na fila — o jogo mostra a
      // tela de perfis deste celular.
      // Treino Contra Bot e X1 Local não passam por aqui.
      if (!provenProfile) {
        return {
          status: "needsProfile" as const,
          code: null,
          slot: 0,
          arena: args.arena,
          verified: false,
        };
      }
      args.points = normalizePoints(provenProfile.points);
      // limpa fila velha: procurando sem heartbeat há 30s desistiu;
      // matched antigo já entrou na sala (ou abandonou)
      await db
        .delete(schema.matchQueue)
        .where(
          and(
            eq(schema.matchQueue.status, "searching"),
            lt(schema.matchQueue.updatedAt, now - 30_000),
          ),
        );
      await db
        .delete(schema.matchQueue)
        .where(
          and(
            eq(schema.matchQueue.status, "matched"),
            lt(schema.matchQueue.updatedAt, now - 2 * 60_000),
          ),
        );
      // busca nova começa do zero (não volta pra partida antiga)
      await db.delete(schema.matchQueue).where(eq(schema.matchQueue.token, args.token));
      // quem tá esperando há mais tempo entra primeiro; arena é a dele
      const waiters = await db
        .select()
        .from(schema.matchQueue)
        .where(
          and(
            eq(schema.matchQueue.status, "searching"),
            ne(schema.matchQueue.token, args.token),
            gt(schema.matchQueue.updatedAt, now - 15_000),
          ),
        )
        .orderBy(asc(schema.matchQueue.createdAt))
        .limit(5);
      for (const waiter of waiters) {
        // reivindica o jogador da fila: só um pareamento ganha ele
        const claimed = await db
          .update(schema.matchQueue)
          .set({ status: "matched", updatedAt: now })
          .where(
            and(
              eq(schema.matchQueue.token, waiter.token),
              eq(schema.matchQueue.status, "searching"),
            ),
          )
          .returning({ token: schema.matchQueue.token });
        if (claimed.length === 0) continue;
        // cria a sala já com os dois dentro e a contagem andando
        let code: string | null = null;
        for (let attempt = 0; attempt < 12 && !code; attempt++) {
          const candidate = randomCode();
          if (await getRoom(ctx, candidate)) continue;
          code = candidate;
        }
        if (!code) {
          await db
            .update(schema.matchQueue)
            .set({ status: "searching" })
            .where(eq(schema.matchQueue.token, waiter.token));
          break;
        }
        await db.insert(schema.rooms).values({
          code,
          phase: "countdown",
          round: 1,
          score0: 0,
          score1: 0,
          phaseAt: now + COUNTDOWN_MS + 600,
          winner: null,
          arena: waiter.arena,
          createdAt: now,
          updatedAt: now,
        });
        await db.insert(schema.roomPlayers).values([
          {
            code,
            slot: 0,
            token: waiter.token,
            name: waiter.name,
            verified: waiter.verified,
            avatarBlobKey: waiter.avatarBlobKey,
            weapon: waiter.weapon,
            ...NO_SNAPSHOT,
            rematch: 0,
            updatedAt: now,
          },
          {
            code,
            slot: 1,
            token: args.token,
            name: identity.name,
            verified: identity.verified ? 1 : 0,
            avatarBlobKey: identity.avatarBlobKey,
            weapon: args.weapon,
            ...NO_SNAPSHOT,
            rematch: 0,
            updatedAt: now,
          },
        ]);
        await db
          .update(schema.matchQueue)
          .set({ roomCode: code, slot: 0, updatedAt: now })
          .where(eq(schema.matchQueue.token, waiter.token));
        await db.insert(schema.matchQueue).values({
          token: args.token,
          name: identity.name,
          verified: identity.verified ? 1 : 0,
          avatarBlobKey: identity.avatarBlobKey,
          weapon: args.weapon,
          arena: waiter.arena,
          points: args.points,
          status: "matched",
          roomCode: code,
          slot: 1,
          createdAt: now,
          updatedAt: now,
        });
        ctx.invalidateQueries();
        return { status: "matched" as const, code, slot: 1, arena: waiter.arena, verified: identity.verified };
      }
      // ninguém procurando: entra na fila e espera o próximo
      await db.insert(schema.matchQueue).values({
        token: args.token,
        name: identity.name,
        verified: identity.verified ? 1 : 0,
        avatarBlobKey: identity.avatarBlobKey,
        weapon: args.weapon,
        arena: args.arena,
        points: args.points,
        status: "searching",
        roomCode: null,
        slot: null,
        createdAt: now,
        updatedAt: now,
      });
      ctx.invalidateQueries();
      return { status: "searching" as const, code: null, slot: 0, arena: args.arena, verified: identity.verified };
    },
  }),

  pollMatch: defineAction({
    description:
      "Espera a busca de partida online achar adversário (espera longa no servidor, sem depender de timer do celular) e mantém o jogador vivo na fila.",
    request: z.object({
      token: tokenSchema,
      // quanto tempo o servidor segura a resposta esperando parear
      waitMs: z.number().int().min(0).max(20000).default(0),
    }),
    response: z.object({
      status: z.enum(["searching", "matched", "gone"]),
      code: z.string().nullable(),
      slot: z.number(),
      arena: arenaSchema,
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const deadline = Date.now() + args.waitMs;
      let lastBeat = 0;
      for (;;) {
        const now = Date.now();
        const rows = await db
          .select()
          .from(schema.matchQueue)
          .where(eq(schema.matchQueue.token, args.token))
          .limit(1);
        const row = rows[0] ?? null;
        if (!row)
          return { status: "gone" as const, code: null, slot: 0, arena: "classica" as const };
        if (row.status === "matched" && row.roomCode) {
          return {
            status: "matched" as const,
            code: row.roomCode,
            slot: row.slot ?? 0,
            arena: row.arena,
          };
        }
        // heartbeat na fila a cada poucos segundos
        if (now - lastBeat >= 4000) {
          lastBeat = now;
          await db
            .update(schema.matchQueue)
            .set({ updatedAt: now })
            .where(eq(schema.matchQueue.token, args.token));
        }
        if (now >= deadline) {
          return { status: "searching" as const, code: null, slot: 0, arena: row.arena };
        }
        await new Promise((r) => setTimeout(r, Math.min(600, deadline - now)));
      }
    },
  }),

  cancelMatch: defineAction({
    description: "Sai da fila de busca de partida online.",
    request: z.object({ token: tokenSchema }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.matchQueue).where(eq(schema.matchQueue.token, args.token));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  startRankedMatch: defineDurableAction({
    description:
      "Registra no servidor a partida ranqueada que começou (busca online, contra jogador real ou contra o Bot), pra abandono no meio descontar a derrota mesmo fechando o jogo.",
    request: z.object(rankedMatchRequest),
    response: rankedResultSchema,
    confirmPersistence: (result) => result.ok,
    persistenceFallback: (result) => ({
      ok: true,
      status: "active" as const,
      delta: 0,
      points: result ? result.points - result.delta : START_POINTS,
      alreadyResolved: false,
    }),
    pushBudgetMs: 4_000,
    async handler(ctx, args): Promise<RankedResult> {
      const now = Date.now();
      await sweepStaleRankedMatches(ctx, now);
      // Ranqueada BR só com perfil aberto: partida nova sem perfil
      // provado não registra (o jogo mostra os perfis antes).
      // Registro que já existe continua valendo — re-registrar a
      // mesma partida e fechar abandono antigo não são bloqueados.
      const existing = await getRankedMatch(ctx, args.matchId);
      if (!existing) {
        const provenProfile = await profileByProof(ctx, {
          profileKey: args.profileKey,
        });
        if (!provenProfile) {
          return { ok: false, status: "cancelled", delta: 0, points: START_POINTS, alreadyResolved: true };
        }
      }
      const row = await ensureRankedMatch(ctx, args, now);
      if (!row) {
        return { ok: false, status: "cancelled", delta: 0, points: START_POINTS, alreadyResolved: true };
      }
      if (row.status !== "active") {
        return rankedResultOf(ctx, row, true);
      }
      // começar outra ranqueada com uma antiga ainda aberta:
      // antiga já terminada conta o resultado de verdade dela
      // (vitória não vira derrota porque o aviso dela atrasou);
      // antiga na MESMA sala/vaga é reconexão/registro repetido,
      // cancela o duplicado sem contar nada; só antiga jogando
      // de verdade e largada pra começar outra é abandono
      const db = ctx.db<typeof schema>();
      const others = await db
        .select()
        .from(schema.rankedMatches)
        .where(eq(schema.rankedMatches.status, "active"));
      for (const other of others) {
        if (other.id === row.id) continue;
        const samePlayer =
          row.profileId !== null
            ? other.profileId === row.profileId
            : other.token === args.token;
        if (!samePlayer) continue;
        const sameSeat =
          other.kind === "online" &&
          row.kind === "online" &&
          other.roomCode !== null &&
          other.roomCode === row.roomCode &&
          other.slot === row.slot;
        if (sameSeat) {
          await settleRankedMatch(ctx, other, "cancelled", now);
          continue;
        }
        if (await settleByRoomVerdict(ctx, other, now)) continue;
        await settleRankedMatch(ctx, other, "forfeited", now);
      }
      const current = await getRankedMatch(ctx, row.id);
      return rankedResultOf(ctx, current ?? row, current?.status !== "active");
    },
  }),

  forfeitRankedMatch: defineDurableAction({
    description:
      "Abandona a partida ranqueada em andamento: desconta na hora, no servidor, os pontos de derrota da patente (uma vez só) e devolve a pontuação nova já descontada.",
    request: z.object(rankedMatchRequest),
    response: rankedResultSchema,
    confirmPersistence: (result) => result.ok && result.status !== "active",
    persistenceFallback: (result) => ({
      ok: true,
      status: "active" as const,
      delta: 0,
      points: result ? result.points - result.delta : START_POINTS,
      alreadyResolved: false,
    }),
    async handler(ctx, args): Promise<RankedResult> {
      const now = Date.now();
      const row = await ensureRankedMatch(ctx, args, now);
      if (!row) {
        return { ok: false, status: "cancelled", delta: 0, points: START_POINTS, alreadyResolved: true };
      }
      if (row.status !== "active") {
        return rankedResultOf(ctx, row, true);
      }
      // abandono só conta em partida jogando de verdade:
      // terminada conta o resultado dela; busca/entrada/contagem
      // e rival que saiu primeiro cancelam sem derrota
      if (row.kind === "online") {
        const verdict = await rankedRoomVerdict(ctx, row, now);
        if (verdict !== "undecided") {
          return settleRankedMatch(
            ctx,
            row,
            verdict === "gone" ? "cancelled" : verdict,
            now,
          );
        }
      } else if (now - row.createdAt < COUNTDOWN_MS) {
        // fechou/saiu ainda na contagem contra o Bot: a partida
        // nem começou, não conta derrota
        return settleRankedMatch(ctx, row, "cancelled", now);
      }
      return settleRankedMatch(ctx, row, "forfeited", now);
    },
  }),

  resolveRankedMatch: defineDurableAction({
    description:
      "Termina a partida ranqueada no servidor (vitória, derrota ou rival que saiu primeiro) e aplica o ganho/perda da patente uma vez só.",
    request: z.object({
      ...rankedMatchRequest,
      outcome: z.enum(["won", "lost", "cancelled"]),
    }),
    response: rankedResultSchema,
    // desfecho só é confirmado pra tela com pontos/XP no
    // banco durável; sem confirmação volta "active" e o
    // jogo tenta de novo sozinho (b20261231-8)
    confirmPersistence: (result) => result.ok && result.status !== "active",
    persistenceFallback: (result) => ({
      ok: true,
      status: "active" as const,
      delta: 0,
      points: result ? result.points - result.delta : START_POINTS,
      alreadyResolved: false,
    }),
    async handler(ctx, args): Promise<RankedResult> {
      const now = Date.now();
      const row = await ensureRankedMatch(ctx, args, now);
      if (!row) {
        return { ok: false, status: "cancelled", delta: 0, points: START_POINTS, alreadyResolved: true };
      }
      if (row.status !== "active") {
        return rankedResultOf(ctx, row, true);
      }
      // no online, quem manda no resultado é a sala: partida
      // terminada conta vitória/derrota de verdade mesmo se o
      // aviso do celular disser outra coisa ou chegar depois de
      // alguém sair da tela final (a sala volta a esperar, mas
      // placar/vencedor ficam gravados)
      let outcome = args.outcome;
      if (row.kind === "online") {
        const verdict = await rankedRoomVerdict(ctx, row, now);
        if (verdict === "won" || verdict === "lost") outcome = verdict;
      }
      // vitória só vale com partida de verdade: no online, a sala
      // tem que ter encerrado com esse jogador vencedor no
      // servidor; contra o Bot, a partida tem que ter durado o
      // tempo de uma partida de verdade (primeiro a 4 rodadas) —
      // sem sinal de vida durante ela, porque contra o Bot o
      // jogo roda 100% local, sem rede. E ganho de vitória só entra
      // uma vez por intervalo — inventar partida atrás de partida
      // não sobe patente. Quem jogou de verdade e caiu numa
      // trava dessas só espera: o jogo tenta de novo no menu e o
      // ganho entra, sem perder nada.
      if (outcome === "won") {
        const stillActive: RankedResult = {
          ok: true,
          status: "active",
          delta: 0,
          points: normalizePoints(row.pointsBefore),
          alreadyResolved: false,
        };
        if (row.kind === "online") {
          const room = row.roomCode ? await getRoom(ctx, row.roomCode) : null;
          const verdict = await rankedRoomVerdict(ctx, row, now);
          if (!room || verdict !== "won") {
            return stillActive;
          }
          // quem reivindica a vitória tem que ser o jogador da
          // vaga vencedora na sala (mesmo token, ou a vaga já
          // liberada porque ele saiu da tela final), registrado
          // enquanto a partida tava valendo — conhecer o código
          // de uma sala encerrada não rende vitória pra ninguém,
          // e a mesma sala não paga vitória duas vezes com
          // registros novos
          const seat =
            row.roomCode && row.slot !== null
              ? await getPlayer(ctx, row.roomCode, row.slot)
              : null;
          if (
            !seat ||
            (seat.token !== row.token && !seat.token.startsWith("left-"))
          ) {
            return settleRankedMatch(ctx, row, "cancelled", now);
          }
          if (row.createdAt > room.phaseAt + 120_000) {
            return settleRankedMatch(ctx, row, "cancelled", now);
          }
          const db = ctx.db<typeof schema>();
          const paid = await db
            .select()
            .from(schema.rankedMatches)
            .where(
              and(
                eq(schema.rankedMatches.kind, "online"),
                eq(schema.rankedMatches.roomCode, row.roomCode ?? ""),
                eq(schema.rankedMatches.slot, row.slot ?? -1),
                eq(schema.rankedMatches.status, "won"),
              ),
            );
          if (paid.some((other) => other.id !== row.id)) {
            return settleRankedMatch(ctx, row, "cancelled", now);
          }
        } else if (now - row.createdAt < 30_000) {
          return stillActive;
        }
        const winSubject = row.profileId ?? row.token;
        if (!(await hitRateLimit(ctx, "ranked_win", winSubject, 1, 60_000, now))) {
          return stillActive;
        }
      }
      return settleRankedMatch(ctx, row, outcome, now);
    },
  }),

  rankedHeartbeat: defineAction({
    description:
      "Sinal de vida da partida ranqueada online em andamento: mostra que o jogador continua nela (ou que o jogo foi pra segundo plano, pra abandono descontar se ele não voltar). Contra o Bot não há sinal: a partida é 100% local.",
    request: z.object({
      matchId: rankedMatchIdSchema,
      token: tokenSchema,
      hidden: z.boolean().default(false),
    }),
    response: rankedResultSchema,
    async handler(ctx, args): Promise<RankedResult> {
      const now = Date.now();
      const row = await getRankedMatch(ctx, args.matchId);
      if (!row || row.token !== args.token) {
        return { ok: false, status: "cancelled", delta: 0, points: START_POINTS, alreadyResolved: true };
      }
      if (row.status !== "active") {
        return rankedResultOf(ctx, row, true);
      }
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.rankedMatches)
        .set({
          updatedAt: now,
          heartbeatCount: row.heartbeatCount + 1,
          // foi pra segundo plano: marca a hora (voltar rápido
          // limpa; ficar fora vira abandono na varredura)
          hiddenAt: args.hidden ? (row.hiddenAt ?? now) : null,
        })
        .where(eq(schema.rankedMatches.id, row.id));
      return {
        ok: true,
        status: "active",
        delta: 0,
        points: normalizePoints(row.pointsBefore),
        alreadyResolved: false,
      };
    },
  }),

  syncProfile: defineDurableAction({
    description:
      "Guarda no servidor o nome e os pontos do jogador e devolve o top global na ordem dos melhores ranks, com a posição dele.",
    request: z.object({
      token: tokenSchema,
      name: z
        .string()
        .trim()
        .min(2, "O nome precisa de pelo menos 2 letras.")
        .max(16, "O nome pode ter no máximo 16 letras."),
      points: z.number().int().min(0).max(100000),
      // pontos da Ranqueada Bot (separados dos do Online);
      // celular antigo sem o campo não mexe no modo bot
      pointsBot: z.number().int().min(0).max(100000).optional(),
      // XP/histórico provados neste aparelho (2026-12-31):
      // se o servidor voltou pra cópia velha (503/reinício
      // sem a subida chegar no Neon), o aparelho cura o
      // nível/histórico pelo sync — com perfil provado e
      // trava de ganho por sync, igual aos pontos. Celular
      // antigo sem os campos não mexe em nada.
      xp: z.number().int().min(0).max(1000000).optional(),
      wins: z.number().int().min(0).max(100000).optional(),
      losses: z.number().int().min(0).max(100000).optional(),
      winsBot: z.number().int().min(0).max(100000).optional(),
      lossesBot: z.number().int().min(0).max(100000).optional(),
      // qual top devolver: Bot ou Online (pessoas reais)
      mode: z.enum(["online", "bot"]).optional(),
      // perfil aberto neste aparelho (opcional): prova que os
      // registros repetidos desse nome são do mesmo jogador
      profileKey: profileKeySchema,
      // país escolhido no perfil neste aparelho (só vale sem
      // perfil provado; com perfil, o país salvo nele manda)
      country: countrySchema.optional(),
    }),
    response: leaderboardSchema,
    // sync grava progresso: no servidor público sem Neon
    // válido ele não cria registro efêmero (b20261231-8)
    confirmPersistence: () => true,
    persistenceFallback: (result, args) =>
      result ?? {
        players: [],
        myPosition: null,
        totalPlayers: 0,
        onlineNow: 0,
        nameReserved: false,
        myXp: null,
        myWins: null,
        myLosses: null,
        mode: args.mode ?? "online",
        myCountry: null,
        myAvatarUrl: null,
      },
    pushBudgetMs: 6_000,
    async handler(ctx, args): Promise<Leaderboard> {
      args.points = normalizePoints(args.points);
      if (args.pointsBot !== undefined) {
        args.pointsBot = normalizePoints(args.pointsBot);
      }
      const boardMode: RankedKind = args.mode ?? "online";
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      // abandono de quem fechou o jogo e sumiu desconta antes da
      // tabela montar: o ranking já mostra a pontuação nova
      await sweepStaleRankedMatches(ctx, now);
      // anti-spam: sync de perfil legítimo é 1x/min no menu + fim
      // de partida; flood só recebe a tabela, sem gravar nada
      if (!(await hitRateLimit(ctx, "sync_profile", args.token, 40, 60_000, now))) {
        return buildLeaderboard(ctx, args.token, now, false, args.name, boardMode);
      }
      // nome limpo: sem caracteres de controle nem espaços duplicados
      let name = cleanName(args.name);
      // Com o perfil aberto, o nome oficial é o nome completo da
      // perfil — mesmo se o aparelho mandar outro nome (ex.: editado
      // no campo antigo do ranking, "danielser" em vez de
      // "jogadorx"), o ranking guarda e mostra o do perfil, igual
      // em todo lugar. Fundir/apagar registro de outro aparelho só
      // com o perfil provando que o nome é dele. Sem prova, o sync
      // mexe só no registro deste aparelho — a tabela mesmo assim
      // mostra um jogador por nome, com a maior patente dele
      // (buildLeaderboard).
      let proven = false;
      const provenProfile = await profileByProof(ctx, {
        profileKey: args.profileKey,
      });
      if (provenProfile) {
        proven = true;
        name = provenProfile.name;
      }
      // registros do ranking lidos DEPOIS da prova do perfil: a
      // restauração da conta do dono (profileByKey) já igualou
      // pontos/XP/vitórias e zerou as derrotas lá, e ler antes
      // ressuscitaria os números velhos do reset neste sync
      const rows = await db.select().from(schema.players);
      const mine = rows.find((r) => r.token === args.token) ?? null;
      const key = nameKey(name);
      if (!proven) {
        // Sem o perfil aberto, sync nenhum cria jogador novo com
        // nome que já é de alguém: nem o nome exato de um perfil ou
        // de um registro do ranking, nem esse nome cortado
        // (faltando as últimas letras). É isso que impedia o nome
        // cortado antigo de voltar como um segundo jogador quando
        // um aparelho desatualizado sincronizava sem o perfil. Quem
        // já tem o registro com esse nome exato neste aparelho
        // continua atualizando ele normalmente; quem é o dono da
        // perfil entra com o nome dele e funde tudo.
        const profileRows = await db.select().from(schema.profiles);
        const submittedKey = nameKey(name);
        const mineHasSubmitted =
          mine !== null && nameKey(mine.name) === submittedKey;
        const nameTaken =
          profileRows.some((a) => nameKey(a.name) === submittedKey) ||
          rows.some(
            (r) => r.token !== args.token && nameKey(r.name) === submittedKey,
          );
        const truncatedOfSomeone =
          profileRows.some((a) => isTruncatedVariant(name, a.name)) ||
          rows.some(
            (r) => r.token !== args.token && isTruncatedVariant(name, r.name),
          );
        // e o contrário também: estender o nome de outro jogador
        // por 1-3 letras (ex.: sincronizar "jogadorx" quando o
        // registro de outro aparelho é "danielser") não cria
        // registro que funde/herda o dele. Renomear o próprio
        // registro cortado pro nome completo continua valendo: o
        // token deste aparelho prova que o registro é dele.
        const extendsSomeone =
          profileRows.some((a) => isTruncatedVariant(a.name, name)) ||
          rows.some(
            (r) => r.token !== args.token && isTruncatedVariant(r.name, name),
          );
        if (
          (truncatedOfSomeone || nameTaken || extendsSomeone) &&
          !mineHasSubmitted
        ) {
          return buildLeaderboard(ctx, args.token, now, true, name, boardMode);
        }
      }
      // Registros repetidos do mesmo jogador: mesmo nome do perfil
      // (mudando só maiúscula/minúscula) vindo de outro aparelho/
      // token. Com o perfil provada pela chave do perfil, esses fundem num
      // registro só, mantendo a maior patente/pontos dele, e os
      // repetidos são apagados do servidor. Registro com o nome
      // cortado de outro aparelho NÃO é apagado nem tem pontos
      // transferido aqui: sem prova de que ele é do dono do perfil,
      // apagar seria deixar umo perfil nova estendendo o nome de
      // outro jogador roubar o registro dele. O cortado funde na
      // exibição do ranking (buildLeaderboard) e a migração apaga
      // o cortado quando já existe o registro do nome completo.
      const duplicates = proven
        ? rows.filter((r) => r.token !== args.token && nameKey(r.name) === key)
        : [];
      // Anti-hacker de pontos: o total mandado só vale dentro do
      // que uma partida muda (ganho/perda da patente atual) a
      // partir do total que o servidor já conhece — registro deste
      // aparelho, repetidos fundidos, ou 1.000 pra quem tá entrando
      // no ranking agora. Com o perfil aberto, o total dela (que o
      // servidor já provou) também é teto confiável. Salto
      // impossível é cortado, e ganho novo atrás de ganho em
      // segundos não sobe ainda (o próximo sync aceita).
      // registro deste aparelho com nome de OUTRA conta é da
      // conta anterior neste celular: não entra em pontos, XP
      // nem histórico desta conta (só a linha é reaproveitada
      // com os números dela, sem herdar nada)
      const mineSamePlayer =
        mine !== null && isSamePlayerName(mine.name, name);
      const prevPoints = Math.max(
        mineSamePlayer && mine
          ? normalizePoints(mine.points)
          : START_POINTS,
        ...duplicates.map((r) => normalizePoints(r.points)),
      );
      const trustedCeiling = provenProfile
        ? Math.max(prevPoints, normalizePoints(provenProfile.points))
        : prevPoints;
      let points = clampPointsDelta(prevPoints, args.points, trustedCeiling);
      if (points > prevPoints && points > trustedCeiling) {
        const gainOk = await pointsGainAllowed(
          ctx,
          "points_up_profile", args.token,
          now,
        );
        if (!gainOk) points = Math.max(prevPoints, Math.min(points, trustedCeiling));
      }
      // aparelho com total de antes do abandono não ressuscita
      // os pontos descontados no servidor
      if (
        points > prevPoints &&
        (await recentForfeitBlocksRaise(ctx, args.token, provenProfile, now))
      ) {
        points = prevPoints;
      }
      // ajuste do dono (online em Bronze I, 1.000) ainda
      // segurando: celular com o total velho do online não
      // sobe de novo pelo clamp — só o online trava, o modo
      // bot abaixo segue com o valor dele
      if (
        isOwnerProfileName(name) &&
        (await ownerOnlineRankHoldActive(ctx))
      ) {
        points = OWNER_ONLINE_RANK_POINTS;
      }
      // XP do nível do perfil: fundir registros repetidos DO
      // MESMO nome nunca perde XP — vale o maior entre este
      // aparelho (só se o registro dele já é deste jogador),
      // os repetidos e o perfil provado, e o perfil fica
      // igualado. Conta trocada neste celular começa do XP
      // dela: nível de outra conta nunca vaza pra cá.
      let xp = Math.max(
        0,
        mineSamePlayer ? (mine?.xp ?? 0) : 0,
        ...duplicates.map((r) => r.xp),
        provenProfile?.xp ?? 0,
      );
      // histórico do online e país fundem igual ao XP: maior
      // total conhecido deste jogador, país do perfil manda
      let wins = Math.max(
        0,
        mineSamePlayer ? (mine?.wins ?? 0) : 0,
        ...duplicates.map((r) => r.wins),
        provenProfile?.wins ?? 0,
      );
      let losses = Math.max(
        0,
        mineSamePlayer ? (mine?.losses ?? 0) : 0,
        ...duplicates.map((r) => r.losses),
        provenProfile?.losses ?? 0,
      );
      // zero das estatísticas online do dono ainda
      // segurando: registro antigo dele (nome cortado deste
      // aparelho, cópia velha) não ressuscita as vitórias
      // zeradas pelo "vale o maior" acima — só o histórico
      // do online trava em 0, o da Contra Bot abaixo segue
      // com o valor dele
      if (
        (isOwnerProfileName(name) ||
          (provenProfile && isOwnerProfileName(provenProfile.name))) &&
        (await ownerOnlineStatsResetHoldActive(ctx))
      ) {
        wins = 0;
        losses = 0;
      }
      const country =
        provenProfile?.country ??
        args.country ??
        (mineSamePlayer ? mine?.country : undefined) ??
        "BR";
      // Ranqueada Bot: mesma trava de uma partida por vez,
      // comparada com o total do modo bot que o servidor já
      // conhece; sem o campo (celular antigo), o total do
      // servidor fica como está
      const prevPointsBot = Math.max(
        mineSamePlayer && mine ? pointsOf(mine, "bot") : START_POINTS,
        ...duplicates.map((r) => pointsOf(r, "bot")),
      );
      const trustedCeilingBot = provenProfile
        ? Math.max(prevPointsBot, pointsOf(provenProfile, "bot"))
        : prevPointsBot;
      let pointsBot =
        args.pointsBot === undefined
          ? Math.max(prevPointsBot, trustedCeilingBot)
          : clampPointsDelta(prevPointsBot, args.pointsBot, trustedCeilingBot);
      if (
        pointsBot > prevPointsBot &&
        pointsBot > trustedCeilingBot &&
        !(await pointsGainAllowed(
          ctx,
          "points_up_profile",
          `${args.token}:bot`,
          now,
        ))
      ) {
        pointsBot = Math.max(
          prevPointsBot,
          Math.min(pointsBot, trustedCeilingBot),
        );
      }
      if (
        pointsBot > prevPointsBot &&
        (await recentForfeitBlocksRaise(ctx, args.token, provenProfile, now))
      ) {
        pointsBot = prevPointsBot;
      }
      // ajuste/recuperação do dono segurando a Contra Bot em
      // Platina IV, 2.655: celular com total velho do modo
      // bot não move o valor recuperado pelo clamp
      if (
        isOwnerProfileName(name) &&
        (await ownerBotRankHoldActive(ctx))
      ) {
        pointsBot = Math.max(pointsBot, OWNER_BOT_RANK_POINTS);
      }
      let winsBot = Math.max(
        0,
        mineSamePlayer && mine ? winsOf(mine, "bot") : 0,
        ...duplicates.map((r) => winsOf(r, "bot")),
        provenProfile ? winsOf(provenProfile, "bot") : 0,
      );
      let lossesBot = Math.max(
        0,
        mineSamePlayer && mine ? lossesOf(mine, "bot") : 0,
        ...duplicates.map((r) => lossesOf(r, "bot")),
        provenProfile ? lossesOf(provenProfile, "bot") : 0,
      );
      // cura do aparelho (2026-12-31): XP/histórico que este
      // celular já viu a conta ter e o servidor perdeu
      // (cópia velha depois de 503/reinício) voltam pelo
      // sync, um pedaço por vez — XP até +120 (duas
      // vitórias) e histórico até +2 por sync, só com o
      // perfil provado. O tick do menu repete a cada 15s,
      // então o nível/histórico alcançam o provado em
      // segundos sem abrir porta pra salto inventado.
      // Estatísticas online do dono zeradas a pedido dele
      // não curam: o zero continua mandando.
      if (provenProfile) {
        const heal = (
          current: number,
          submitted: number | undefined,
          step: number,
        ) =>
          submitted === undefined
            ? current
            : Math.max(current, Math.min(submitted, current + step));
        xp = heal(xp, args.xp, 120);
        winsBot = heal(winsBot, args.winsBot, 2);
        lossesBot = heal(lossesBot, args.lossesBot, 2);
        const ownerStatsZeroed =
          isOwnerProfileName(name) &&
          (await ownerOnlineStatsResetHoldActive(ctx));
        if (!ownerStatsZeroed) {
          wins = heal(wins, args.wins, 2);
          losses = heal(losses, args.losses, 2);
        }
      }
      // cópia do hash da senha neste registro (b20261231-6):
      // perfil provado manda o hash dele; sem prova, só fica
      // a cópia que já era deste mesmo jogador (registro
      // deste aparelho ou repetido fundido) — registro
      // reaproveitado de outra conta neste celular não herda
      // hash de ninguém, e fundir repetido não apaga a cópia
      const mirroredHash =
        provenProfile?.passwordHash ??
        (mineSamePlayer ? mine?.passwordHash : null) ??
        duplicates.find((r) => r.passwordHash)?.passwordHash ??
        null;
      for (const dup of duplicates) {
        await db.delete(schema.players).where(eq(schema.players.token, dup.token));
      }
      if (mine) {
        await db
          .update(schema.players)
          .set({
            name,
            passwordHash: mirroredHash,
            points,
            pointsBot,
            xp,
            wins,
            losses,
            winsBot,
            lossesBot,
            country,
            updatedAt: now,
          })
          .where(eq(schema.players.token, args.token));
      } else {
        await db.insert(schema.players).values({
          token: args.token,
          name,
          passwordHash: mirroredHash,
          points,
          pointsBot,
          xp,
          wins,
          losses,
          winsBot,
          lossesBot,
          country,
          createdAt: now,
          updatedAt: now,
        });
      }
      if (provenProfile) {
        const sameName = await sameNameProfiles(ctx, provenProfile.name);
        for (const other of sameName) {
          if (
            other.xp < xp ||
            other.wins < wins ||
            other.losses < losses ||
            winsOf(other, "bot") < winsBot ||
            lossesOf(other, "bot") < lossesBot
          ) {
            await db
              .update(schema.profiles)
              .set({
                xp: Math.max(other.xp, xp),
                wins: Math.max(other.wins, wins),
                losses: Math.max(other.losses, losses),
                winsBot: Math.max(winsOf(other, "bot"), winsBot),
                lossesBot: Math.max(lossesOf(other, "bot"), lossesBot),
                updatedAt: now,
              })
              .where(eq(schema.profiles.profileId, other.profileId));
          }
        }
      }
      ctx.invalidateQueries();
      return buildLeaderboard(ctx, args.token, now, false, name, boardMode);
    },
  }),

  getLeaderboard: defineDurableAction({
    description:
      "Devolve o top global na ordem dos melhores ranks (jogadores reais de qualquer patente, nome, patente e pontos), a posição de quem pediu e quantos estão online agora.",
    request: z.object({
      token: tokenSchema,
      mode: z.enum(["online", "bot"]).optional(),
      name: z.string().trim().max(16).optional(),
    }),
    response: leaderboardSchema,
    async handler(ctx, args): Promise<Leaderboard> {
      const now = Date.now();
      await sweepStaleRankedMatches(ctx, now);
      return buildLeaderboard(
        ctx,
        args.token,
        now,
        false,
        args.name || undefined,
        args.mode ?? "online",
      );
    },
  }),

  enterProfile: defineDurableAction({
    description:
      "Entrar/Criar Conta com nome de usuário e senha (sem e-mail), antes do menu: Entrar abre direto o perfil existente com a senha certa em qualquer celular, sem precisar de Criar Conta nem repetir a senha; Criar Conta cria perfil novo já com senha. Perfil antigo ainda sem senha conferível define a senha digitada no Entrar só a partir da sessão salva no aparelho dele, sem perder pontos, patente, XP, histórico nem HUD. A conta do dono (danielserra) entra com a senha certa dela dentro ou fora do app, direto; como a conta dele voltou a aparecer como inexistente no servidor externo depois dos deploys de ID/amigos (ele já tinha entrado certo com a senha definida, e no print das 21:49 estava numa aba sem perfil salvo), a pedido explícito dele a recuperação foi simplificada só até 2026-12-28 23:59:59 -03: ENTRAR com o nome exato danielserra recria/restaura só a conta dele (Ouro IV, 2.135 pontos, verificado, Nv. 7, 7 vitórias/0 derrotas, ID 10000001), define a senha digitada uma vez mesmo sem perfil salvo/token do aparelho, espelha pro banco durável e cai no lobby; a marca gravada nesse Entrar fecha a janela na hora. Depois disso, e vencido o prazo, só saber o nome exato não define senha nem abre a conta — vale a senha certa, a chave salva validada ou o dono dentro do app. Se as contas ainda não baixaram do banco durável, o Entrar pede pra esperar alguns segundos em vez de dizer que o usuário não existe. Se o banco durável estiver lento/falhando ou tabela nova faltar no servidor, o Entrar nunca estoura erro genérico: o dono na janela de hoje restaura no banco local e espelha depois, e os outros recebem server_loading com nova tentativa automática em segundos (v224). Em 2026-12-29 à noite só a conta dele sumiu de novo no servidor externo (Entrar = usuário não encontrado, só o registro do ranking sobrou): a pedido dele, a conta exata danielserra é recriada/restaurada no estado que ele confirmou (Ranqueada Contra Bot Platina IV, 2.655 pontos; Ranqueada Online Bronze I, 1.000 pontos, estatísticas do online zeradas; verificado; ID 10000001) e a senha dele entra — hash guardado que exista confere normal e nunca é trocado; sem hash, o Entrar define a senha digitada uma vez só com prova do aparelho dele (perfil exato salvo neste celular e token batendo com o registro dele no ranking, chave salva validada dele, ou ele como dono no app), até 2026-12-31 23:59:59 -03, e a marca de fim fecha a recuperação quando ele entra. Nome parecido de outra pessoa continua recusado pela trava anti-imitação, sem selo nem pontos do dono. Em 2026-12-30 a conta dele voltou a ficar sem senha guardada no servidor e sem perfil salvo neste celular (print das 01:20, Criar Conta sugerindo danielserra1234): a pedido dele, só até 2026-12-30 23:59:59 -03, ENTRAR com o nome exato danielserra e o código de recuperação secreto que a Muse passou só pra ele (no servidor só o hash) define a senha digitada uma vez — só se nenhuma linha da conta tiver senha guardada; nome sozinho não define nada; com senha guardada, ela confere normal e nada é trocado — preservando patente/pontos/XP/histórico, e a marca de uso único fecha a janela na hora. Criar Conta com o nome exato dele nessa janela manda pra aba Entrar em vez de sugerir nome parecido. Autocura permanente (2026-12-31, erro de entrar voltou no print das 10:24): baixa das contas ainda em andamento responde server_loading, nunca usuário não encontrado; e conta cuja linha sumiu mas cujo registro no ranking existe recria no Entrar com prova do aparelho (perfil salvo com este nome neste celular + token batendo com o registro dele), a partir dos pontos/XP/histórico do registro, definindo a senha digitada uma vez — só saber o nome não recria nada. Limite anti força bruta (2026-12-31, prints das 10:35-10:36): só senha errada de verdade conta (20 em 10 min, de aparelho sem prova); nova tentativa automática enquanto as contas baixam, usuário não encontrado e entrar certo não contam, entrar certo zera o contador e tentativa com prova do aparelho do jogador não é barrada por ele. Correção b20261231-5 (print das 10:47, usuário não encontrado de novo com perfil salvo neste celular): o token do aparelho agora fica salvo no celular (antes nascia novo a cada abertura e a prova do aparelho nunca batia), a chave do perfil salva validada no servidor e amarrada ao nome pelo histórico de partidas também prova a posse pra recriar conta sumida, e só pra conta exata do dono em estado quebrado (sem linha ou sem senha guardada, com registro dele no ranking e prova de posse validada no servidor) há resgate de uso único até 2027-01-02 23:59:59 -03 definindo a senha digitada uma vez — conta com senha guardada continua exigindo a senha certa. Correção b20261231-6 (print das 10:58 já na b5, usuário não encontrado de novo com perfil salvo): o hash da senha também mora no registro do ranking (players.password_hash) e conta sumida recria conferindo a senha digitada contra a cópia — certa entra preservando patente/pontos/XP, errada é senha errada, nome sozinho não recria nada, pra qualquer jogador e sem prazo; chave salva órfã do dono também prova a posse; e só pra conta exata do dono ainda quebrada neste deploy (sem hash em lugar nenhum) há resgate de uso único até 2027-01-02 23:59:59 -03 com prova validada no servidor (chave salva dele, inclusive órfã, ou token batendo), definindo a senha digitada uma vez e fechando na hora — chave inventada nunca prova posse. Perfil salvo neste celular nunca recebe usuário não encontrado. Correção b20261231-7 (print já na b6): diagnóstico no servidor real mostrou ranking vazio e baixa completa — nenhum registro da conta existia pra prova nenhuma conferir. Resgate de uso único só pra conta exata do dono com o perfil salvo neste aparelho apresentado, só sem hash guardado em lugar nenhum e só com a baixa completa (baixa pendente/falhada continua server_loading), até 2027-01-02 23:59:59 -03, recriando no estado confirmado (Contra Bot Platina V 2.790, Online Bronze I 1.000 zerado, Nv. 10, verificado, ID 10000001) e definindo a senha digitada uma vez; preparação das tabelas do Neon sem ~80 ALTERs por processo e Entrar com prioridade na fila das ações duráveis. Devolve a chave do perfil pra ficar salva neste aparelho. Correção b20261231-9 (persistenceInfo no servidor público provou misconfigured/configured:false e banco local vazio — o Render estava sem NEON_DATABASE_URL válida): sem a variável, Entrar responde server_misconfigured terminal com aviso honesto, sem nova tentativa automática e sem criar conta efêmera; configurada a variável, a conta do dono entra com nome e senha, sem código — se estiver no Neon, a senha certa abre e o piso Diamante I/2.955/Nv. 11/Bebê Stive vale; se o Neon estiver vazio, resgate de uso único até 2027-01-04 23:59:59 -03 recria só a conta exata dele nesse estado, só com o perfil salvo neste aparelho apresentado, só sem hash guardado e só com a baixa completa, respondendo sucesso só depois da subida confirmada no Neon. Correção b20261231-10 (variável certa colocada, b9 Live, mas Entrar danielserra sem perfis salvos neste navegador respondeu usuário não encontrado; persistenceInfo público: status ok, configured true, baixa completa, Neon/local com 0 perfis/0 jogadores): o resgate não disparou porque exigia perfil salvo apresentado. Agora, só nome exato no ENTRAR, sem hash guardado em lugar nenhum, com baixa completa, janela até 2027-01-04 23:59:59 -03 e marca nova de uso único, recria sem código e sem perfil salvo em Diamante I/2.955, Nv. 11, Bebê Stive equipado, definindo a senha digitada uma vez e respondendo sucesso só depois da subida confirmada no Neon; com hash guardado vale só a senha certa.",
    request: z.object({
      // "login" = Entrar, "register" = Criar Conta
      mode: z.enum(["login", "register"]),
      name: z
        .string()
        .trim()
        .min(2, "O nome de usuário precisa de pelo menos 2 letras.")
        .max(16, "O nome de usuário pode ter no máximo 16 letras."),
      password: z
        .string()
        .min(4, "A senha precisa de pelo menos 4 letras ou números.")
        .max(64, "A senha pode ter no máximo 64 letras ou números."),
      points: z.number().int().min(0).max(100000),
      // token deste aparelho: prova que um registro do ranking com
      // esse nome (ou com ele cortado) é do próprio jogador
      token: tokenSchema.optional(),
      // chave do perfil salva neste aparelho: o cliente só manda
      // a chave do perfil salvo com ESTE nome exato. Prova de
      // posse pra definir a senha de um perfil antigo ainda sem
      // senha no Entrar; pro dono exato salvo aqui, dentro da
      // janela de reparo, também recupera a conta se a linha
      // dela/senha sumiu na cópia velha (v217). Na janela curta
      // da v218 ela nem precisa conferir no servidor: a linha
      // e o registro da chave sumiram, e é o nome exato sem
      // senha definida que reivindica a conta uma vez
      profileKey: profileKeySchema,
      // código de recuperação secreto de uso único (só a
      // conta do dono, só na janela de 2026-12-30 e só se
      // ela estiver sem senha guardada): a Muse passa o
      // código só pra ele, o servidor confere o hash
      recoveryCode: z.string().trim().max(32).optional(),
    }),
    response: profileSchema,
    // v224: Entrar nunca estoura erro genérico — falha
    // inesperada ou Neon lento demais viram server_loading
    // e a tela tenta de novo sozinha; só o dono exato no
    // ENTRAR dentro da janela de hoje roda no banco local
    // mesmo com a baixa lenta/falhando, restaura a conta
    // dele e espelha pro Neon quando der
    fallback: (args) =>
      serverLoadingProfile(cleanName(args.name), args.points),
    // b20261231-9: sem NEON_DATABASE_URL válida no servidor
    // público, resposta terminal honesta em vez de
    // server_loading repetindo pra sempre
    misconfiguredFallback: (args) =>
      serverMisconfiguredProfile(cleanName(args.name), args.points),
    // b20261231-8: entrar/criar só responde sucesso com a
    // conta confirmada no banco durável; sem confirmação a
    // tela mantém nome/senha e tenta de novo sozinha
    confirmPersistence: (result) => result.ok,
    persistenceFallback: (_result, args) =>
      serverLoadingProfile(cleanName(args.name), args.points),
    onSlowPull: (args) =>
      args.mode === "login" &&
      isOwnerProfileName(cleanName(args.name)) &&
      (Date.now() < OWNER_CLAIM_UNTIL_MS ||
        // recuperação da conta dele (2026-12-29 à noite):
        // Entrar dele roda no local mesmo com a baixa lenta
        // e a prova do aparelho é conferida no handler
        Date.now() < OWNER_ACCOUNT_RECOVERY_UNTIL_MS ||
        // recuperação de senha de 2026-12-30: Entrar dele
        // roda no local mesmo com a baixa lenta, pra definir
        // a senha uma vez sem esperar o Neon acordar
        Date.now() < OWNER_PASSWORD_CLAIM_UNTIL_MS ||
        // resgate da conta quebrada (b20261231-5): idem, o
        // handler confere o estado quebrado e a marca
        Date.now() < OWNER_BROKEN_CLAIM_UNTIL_MS)
        ? "proceed"
        : "fallback",
    async handler(ctx, args): Promise<Profile> {
      args.points = normalizePoints(args.points);
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      const name = cleanName(args.name);
      const fail = (
        error: string,
        errorCode: Profile["errorCode"],
        suggestedName: string | null = null,
      ): Profile => ({
        ok: false,
        error,
        errorCode,
        suggestedName,
        profileKey: null,
        name,
        points: args.points,
        rank: rankName(args.points),
        verified: false,
        created: false,
      });
      // abandonou a ranqueada fechando o jogo e voltou: o
      // desconto já vale antes de a entrada devolver os
      // pontos, então a pontuação que aparece já é a nova
      await sweepBeforeProfileEntry(ctx, now);
      // Recuperação simplificada do dono (v223, print das
      // 21:49: aba sem perfil salvo, ENTRAR danielserra =
      // "usuário não encontrado"): só hoje, só ENTRAR, só o
      // nome EXATO dele e só enquanto a marca de uso único
      // não existir. Sem perfil salvo e sem token do aparelho
      // ele recria/restaura a conta, define a senha digitada
      // uma vez e a marca fecha a janela — depois, só senha
      // certa. Nome parecido nunca entra aqui.
      const ownerMarks = await ownerRepairMarks(ctx);
      const ownerSimpleClaim =
        args.mode === "login" &&
        isOwnerProfileName(name) &&
        now < OWNER_CLAIM_UNTIL_MS &&
        !ownerMarks.has(OWNER_SIMPLE_CLAIM_MARK);
      // Recuperação da conta do dono (2026-12-29 à noite,
      // ver OWNER_ACCOUNT_RECOVERY_UNTIL_MS): só a conta
      // exata dele sumiu no Render e a linha já foi
      // recriada/restaurada antes deste handler
      // (applyOwnerAccountRecovery) — Contra Bot Platina IV
      // 2.655, Online Bronze I 1.000 com estatísticas
      // zeradas, verificado, ID 10000001. Aqui a senha dele
      // entra: hash guardado que exista confere normal; sem
      // hash, define a senha digitada uma vez SÓ com prova
      // do aparelho dele (claimDeviceProof/ownerSavedOnDevice
      // abaixo) ou ele como dono no app. Nome exato sozinho,
      // de outro aparelho, não define nada.
      const ownerAccountRecovery =
        isOwnerProfileName(name) &&
        now < OWNER_ACCOUNT_RECOVERY_UNTIL_MS &&
        !ownerMarks.has(OWNER_ACCOUNT_RECOVERY_DONE_MARK);
      // Recuperação de senha do dono (2026-12-30, ver
      // OWNER_PASSWORD_CLAIM_MARK): conta exata dele sem
      // senha guardada e sem perfil salvo neste celular.
      // Só o ENTRAR define a senha digitada, uma vez, e só
      // se nenhuma linha dele tiver senha (conferido abaixo
      // em ownerClaim) — com senha guardada, vale a senha.
      const ownerPasswordClaim =
        isOwnerProfileName(name) &&
        now < OWNER_PASSWORD_CLAIM_UNTIL_MS &&
        !ownerMarks.has(OWNER_PASSWORD_CLAIM_MARK);
      // prova da recuperação: o código secreto que a Muse
      // passou só pra ele. Sem o código certo, esta janela
      // não define senha nenhuma — o nome danielserra é
      // público no ranking e não prova posse
      const ownerPasswordClaimProven =
        ownerPasswordClaim &&
        (await ownerRecoveryCodeOk(args.recoveryCode));
      // anti força bruta (b20261231-4, prints das 10:35-10:36):
      // o limite NÃO conta mais aqui na porta. Contando toda
      // chamada, a nova tentativa automática da tela enquanto
      // as contas baixavam (server_loading) encheu os 20 em
      // ~1 minuto e travou o dono sem ele errar a senha.
      // Agora só SENHA ERRADA conta (hitRateLimit no ramo
      // wrong_password abaixo), o bloqueio é conferido sem
      // contar (peekRateLimit) só antes de conferir a senha
      // de conta que existe, e entrar certo zera o contador
      // (clearRateLimit no openExisting). Server_loading,
      // usuário não encontrado, conta sem senha e Criar Conta
      // não contam nem são barrados por este limite — criar
      // conta atrás de conta continua barrado pelo
      // create_profile_key mais abaixo.
      const allProfiles = await db.select().from(schema.profiles);
      const allPlayers = await db.select().from(schema.players);
      const takenNames = [
        ...allProfiles.map((a) => a.name),
        ...allPlayers.map((pl) => pl.name),
      ];
      // v217 (print do dono no Render, 2026-12-28 19:49): perfil
      // salvo danielserra neste celular, ele tocou ENTRAR e caiu
      // na aba CRIAR CONTA com o campo virado danielserra1234 e
      // aviso de nome igual/quase igual ao do ranking. Causa:
      // neste banco só tinha o registro dele no ranking, sem a
      // linha da conta — o Entrar respondeu "usuário não
      // encontrado", a tela trocou sozinha pra Criar Conta e lá
      // a trava anti-imitação tratou o dono exato como imitador
      // e sugeriu danielserra1234. Correção: o cliente só manda
      // profileKey quando o perfil salvo neste aparelho tem
      // ESTE nome exato, e o servidor confere essa chave contra
      // o registro dela em profile_saves (chave emitida pelo
      // servidor, espelhada no Neon): ela precisa estar ligada
      // à conta exata do dono — ou, se a linha da conta caiu na
      // cópia velha (o caso do print), ter prova positiva desse
      // vínculo no histórico guardado (partida no nome dele com
      // esse profile_id, marca de reparo dele, ou token deste
      // aparelho no registro dele do ranking). Chave inventada,
      // chave de outra conta e chave órfã sem vínculo com o
      // dono não recuperam nada. Dentro da janela de reparo, esse
      // perfil salvo do dono exato recupera a conta dele no
      // Entrar (define a senha digitada uma vez se a senha/
      // linha sumiu), sem sugerir nome parecido. Limites: só
      // nome EXATO danielserra, só na janela, e só quando não
      // há senha conferível guardada — hash que confere
      // continua exigindo a senha certa, nunca é redefinido por
      // cima. Nome parecido (danielserra1234 e afins) continua
      // recusado/sugerido pela anti-imitação, sem selo nem
      // pontos dele.
      // v218 (print das 20:11, deploy 6c9f430 já Live): nem a
      // linha da conta nem o registro da chave existiam mais,
      // então a prova acima não tinha onde conferir e o Entrar
      // respondeu "usuário não encontrado" pro próprio dono.
      // A pedido explícito e urgente dele, janela curta de
      // reivindicação só pro nome EXATO danielserra e só
      // enquanto não houver senha definida pra ele (até
      // 2026-12-28 23:59:59 -03): a primeira ação durável já
      // recriou a linha sem senha (repairOwnerMirrorRows) e
      // este Entrar define a senha digitada uma vez e cai no
      // lobby — sem Criar Conta, sem 1234, sem repetir senha.
      // Definiu a senha, a janela fecha na hora; conta com
      // senha nunca é redefinida por ela, nome parecido não
      // ganha nada e, vencido o prazo, volta a exigência
      // normal. Ele entra imediatamente depois do deploy e
      // não compartilha o link antes disso.
      // Prova pela chave salva (b20261231-5, print das
      // 10:47): a chave do perfil salvo neste aparelho é
      // conferida contra o registro dela no servidor
      // (profile_saves, emitida pelo servidor e espelhada no
      // Neon) pra QUALQUER jogador, sem prazo. Se a linha da
      // conta ainda existe, a chave tem que ser dela (mesmo
      // nome). Se a linha sumiu, a chave órfã só vale com
      // vínculo positivo com ESTE nome no histórico guardado:
      // partida ranqueada com esse profile_id neste nome
      // (exato ou cortado, que é o mesmo jogador), marca de
      // reparo desse profile_id (só a conta do dono tem), ou
      // token deste aparelho batendo com o registro deste
      // nome no ranking. Partida da chave em nome de OUTRO
      // jogador barra de vez. Chave inventada não tem
      // registro e não prova nada. Era esta prova que
      // faltava: a autocura só aceitava o token do aparelho,
      // e o token nascia novo a cada abertura do jogo, então
      // nunca batia na tela de Entrar.
      const presentedKeyRow = args.profileKey
        ? await savedKeyRowFor(ctx, args.profileKey)
        : null;
      const exactPlayerRowsAll = allPlayers.filter(
        (pl) => nameKey(pl.name) === nameKey(name),
      );
      const tokenProof =
        !!args.profileKey &&
        args.token !== undefined &&
        exactPlayerRowsAll.some((pl) => pl.token === args.token);
      let keyProofForName = false;
      if (presentedKeyRow) {
        const linkedProfile = allProfiles.find(
          (a) => a.profileId === presentedKeyRow.profileId,
        );
        if (linkedProfile) {
          keyProofForName =
            nameKey(linkedProfile.name) === nameKey(name);
        } else {
          const matchRows = await db.select().from(schema.rankedMatches);
          const marks = await ownerRepairMarks(ctx);
          const tiedToName =
            matchRows.some(
              (r) =>
                r.profileId === presentedKeyRow.profileId &&
                r.name !== null &&
                isSamePlayerName(r.name, name),
            ) ||
            (isOwnerProfileName(name) &&
              marks.has(`profile:${presentedKeyRow.profileId}`)) ||
            tokenProof;
          const tiedToOther = matchRows.some(
            (r) =>
              r.profileId === presentedKeyRow.profileId &&
              r.name !== null &&
              !isSamePlayerName(r.name, name),
          );
          // chave órfã do dono (b20261231-6): chave emitida
          // pelo servidor, linha da conta sumida, registro
          // dele no ranking presente e NENHUM vínculo da chave
          // com outro nome. Exigir vínculo positivo no
          // histórico (partida/marca) era o que não fechava no
          // aparelho real — histórico também some no espelho.
          // Chave inventada não tem linha em profile_saves e
          // não entra aqui; chave de outra conta existente é
          // barrada acima; e conta com senha guardada continua
          // exigindo a senha certa nos ramos abaixo
          const orphanOwnerKey =
            isOwnerProfileName(name) &&
            exactPlayerRowsAll.length > 0 &&
            !tiedToOther;
          keyProofForName = (tiedToName || orphanOwnerKey) && !tiedToOther;
        }
      }
      const ownerSavedOnDevice =
        isOwnerProfileName(name) && keyProofForName;
      // Prova do aparelho pra janela curta de hoje (v222):
      // só saber o nome público danielserra NÃO reivindica a
      // conta. Quem reivindica é o celular onde o perfil
      // exato dele tá salvo (o cliente só manda a chave do
      // perfil salvo com este nome) E o token deste aparelho
      // batendo com o registro dele no ranking — token é
      // sorteado no aparelho, guardado no servidor e não
      // aparece pra ninguém; chave inventada sem o token
      // certo não prova nada, e sem registro dele no ranking
      // a janela não reivindica (vale chave salva validada
      // no servidor ou o dono dentro do app). Link aberto em
      // outro celular, sem o perfil salvo dele, não define
      // senha nenhuma;
      // com o hash guardado, nem janela precisa: entra com a
      // senha que ele já definiu, em qualquer aparelho.
      const ownerExactPlayerRows = allPlayers.filter((pl) =>
        isOwnerProfileName(pl.name),
      );
      const claimDeviceProof =
        ownerSavedOnDevice ||
        (!!args.profileKey &&
          args.token !== undefined &&
          ownerExactPlayerRows.some((pl) => pl.token === args.token));
      // prova do aparelho pra qualquer jogador (não só o
      // dono): chave salva validada e amarrada a este nome
      // (keyProofForName) OU perfil salvo com este nome neste
      // celular + token batendo com o registro do nome exato
      // no ranking (token agora salvo no celular, mesmo em
      // toda abertura — b20261231-5). É ela que recria conta
      // sumida e define senha de conta que ficou sem hash
      // (autocura de 2026-12-31)
      const deviceProof = keyProofForName || tokenProof;
      // prova pela senha guardada no registro do ranking
      // (b20261231-6, ver mirrorPasswordHashToPlayers): a
      // cópia do hash mora numa tabela que o espelho nunca
      // apaga, então ela sobrevive à linha da conta sumir.
      // Senha digitada conferindo aqui é prova de verdade —
      // recria a conta sumida ou abre a conta que ficou sem
      // hash, pra qualquer jogador, sem prazo. Senha que não
      // confere com cópia presente é senha errada (a conta
      // existe), nunca "usuário não encontrado"
      const playersHashRows = exactPlayerRowsAll.filter(
        (pl) => pl.passwordHash,
      );
      let playersPasswordOk = false;
      let playersPasswordUnsupported = false;
      if (args.mode === "login") {
        for (const row of playersHashRows) {
          const verdict = await verifyPassword(
            args.password,
            row.passwordHash,
          );
          if (verdict === "ok") {
            playersPasswordOk = true;
            break;
          }
          if (verdict === "unsupported") playersPasswordUnsupported = true;
        }
      }
      // resgate da conta quebrada do dono (b20261231-5/6, ver
      // OWNER_BROKEN_CLAIM_B6_MARK): só ENTRAR, nome exato
      // dele, janela curta aberta e marca de uso único ainda
      // não gravada. O estado quebrado (nenhuma senha
      // guardada em lugar nenhum: nem na linha da conta, nem
      // na cópia do ranking) é conferido em cada ramo abaixo
      // — com senha guardada, esta porta não abre e a senha
      // certa continua mandando. A prova tem que ser
      // VALIDADA no servidor: chave salva emitida pelo
      // servidor e amarrada a ele (inclusive órfã, b6) ou
      // token do aparelho batendo com o registro dele. Só
      // apresentar uma chave qualquer NÃO prova posse —
      // nome público + chave inventada não tomam a conta
      // dele, nem na janela do resgate.
      const ownerBrokenClaim =
        args.mode === "login" &&
        isOwnerProfileName(name) &&
        now < OWNER_BROKEN_CLAIM_UNTIL_MS &&
        !ownerMarks.has(OWNER_BROKEN_CLAIM_B6_MARK) &&
        playersHashRows.length === 0 &&
        (keyProofForName || tokenProof);
      // resgate do servidor vazio (b20261231-7, ver
      // OWNER_BROKEN_CLAIM_B7_MARK): sem registro nenhum pra
      // validar chave/token/hash, a porta é o perfil salvo
      // neste aparelho apresentado no Entrar + baixa completa
      // provando que não há conta guardada pra tomar. Com
      // hash em qualquer lugar, ou baixa pendente/falhada,
      // esta porta não abre
      const mirrorNow = neonMirrorState();
      // b20261231-10: sem código de recuperação e sem
      // exigir perfil salvo neste navegador (print depois
      // da NEON_DATABASE_URL certa: persistenceInfo ok,
      // Neon/local vazios, nenhum perfil salvo aqui — a
      // exigência antiga era exatamente o que barrava).
      // Baixa
      // completa de verdade: no servidor público, pelo menos
      // uma baixa do Neon já deu certo neste processo
      // (pullEverSucceeded) — sem isso, "servidor vazio"
      // podia ser só "contas ainda não baixaram" e a conta
      // de verdade seria recriada por cima. Misconfigured
      // nem chega aqui (defineDurableAction responde
      // server_misconfigured antes do handler), mas a trava
      // fica explícita.
      const ownerEmptyServerClaim =
        args.mode === "login" &&
        isOwnerProfileName(name) &&
        now < OWNER_BROKEN_CLAIM_B9_UNTIL_MS &&
        !ownerMarks.has(OWNER_BROKEN_CLAIM_B7_MARK) &&
        !ownerMarks.has(OWNER_BROKEN_CLAIM_B9_MARK) &&
        !ownerMarks.has(OWNER_BROKEN_CLAIM_B10_MARK) &&
        playersHashRows.length === 0 &&
        // b20270101-2 (auditoria de segurança): nome público
        // sozinho NÃO reivindica mais a conta do dono nem no
        // servidor vazio — exige prova de posse de verdade:
        // chave salva validada dele, token do aparelho dele
        // ou o código secreto de recuperação
        (keyProofForName ||
          tokenProof ||
          (await ownerRecoveryCodeOk(args.recoveryCode))) &&
        !mirrorNow.misconfigured &&
        !mirrorNow.pullFailed &&
        !mirrorNow.pullPending &&
        (mirrorNow.pullEverSucceeded || !mirrorNow.external);
      // Nome que já tem perfil: Entrar abre com a senha certa
      // (em qualquer celular) e continua de onde estava
      // (patente, pontos, XP, histórico, visuais, ajustes e
      // HUD preservados, sem resetar nada). Perfil antigo
      // ainda sem senha define a senha em Criar Conta com o
      // mesmo nome, só provando a posse pela sessão salva no
      // aparelho dele — só saber o nome NÃO abre nem toma o
      // perfil de ninguém, porque o nome aparece no ranking.
      // A conta verificada do dono (danielserra) entra em
      // qualquer lugar — dentro da Muse e no link público
      // (Render/Fly) — com a senha certa dela ou a chave salva
      // no aparelho dele; sem prova, ninguém se passa por ele,
      // e nome parecido não ganha selo nenhum.
      const sameName = allProfiles.filter(
        (a) => nameKey(a.name) === nameKey(name),
      );
      if (sameName.length > 0) {
        const verifiedProfile = sameName.find((a) => a.verified === 1);
        const proofProfile = await profileByKey(
          ctx,
          args.profileKey,
        );
        // Recuperação da conta do dono: só pro nome EXATO dele,
        // só enquanto a conta não tiver senha conferível, e só
        // com prova de posse DE VERDADE — chave salva validada
        // no servidor como sendo desta conta, ou ele abrindo
        // como dono dentro do app. Só apresentar uma chave
        // qualquer NÃO prova nada (v215: presença de chave
        // inventada não recupera conta de ninguém, nem a dele).
        // Com a prova, a senha digitada no Entrar vira a senha
        // da conta e restaura verificado/Ouro IV mínimo
        // coerente, subindo pro Neon na mesma ação durável —
        // sem Criar Conta nem repetir a senha. Conta verificada
        // com senha só abre com a senha certa dela. Nenhuma
        // outra conta ganha nada com isso.
        // v218: reivindicação da conta apagada — nome EXATO,
        // janela curta aberta e NENHUMA linha dele com senha
        // definida (a recriada pela primeira ação durável vem
        // sem senha). É só neste estado que o Entrar define a
        // senha digitada sem a chave registrada; definiu,
        // fechou, e o próximo Entrar exige essa senha.
        const ownerClaim =
          // v223: recuperação simplificada de hoje — nome
          // exato no ENTRAR, sem perfil salvo/token, define a
          // senha digitada uma vez (marca fecha a janela),
          // tenha a linha sumido, esteja sem senha ou com um
          // hash que não é mais o dele
          ownerSimpleClaim ||
          (isOwnerProfileName(name) &&
            now < OWNER_CLAIM_UNTIL_MS &&
            claimDeviceProof &&
            !sameName.some((a) => a.passwordHash)) ||
          // recuperação de 2026-12-29 à noite: conta exata
          // recriada sem senha define a senha digitada uma
          // vez com prova do aparelho dele (perfil salvo
          // neste celular + token batendo com o registro dele
          // no ranking, ou chave salva validada dele). Com
          // hash guardado, esta porta não abre: a senha dele
          // confere normal abaixo
          (ownerAccountRecovery &&
            claimDeviceProof &&
            !sameName.some((a) => a.passwordHash)) ||
          // recuperação de senha de 2026-12-30: nome exato
          // no ENTRAR, conta sem nenhuma senha guardada,
          // define a senha digitada uma vez (marca fecha a
          // janela). Com senha guardada esta porta não abre
          (ownerPasswordClaimProven &&
            args.mode === "login" &&
            !sameName.some((a) => a.passwordHash)) ||
          // resgate da conta quebrada (b20261231-5): linha
          // dele presente mas sem nenhuma senha guardada,
          // prova de posse validada e registro dele no
          // ranking — define a senha digitada uma vez e a
          // marca fecha a janela. Com hash guardado, não abre
          (ownerBrokenClaim &&
            !sameName.some((a) => a.passwordHash)) ||
          // resgate do servidor vazio (b20261231-7): linha
          // dele presente mas sem senha guardada e sem
          // registro pra validar prova — define a senha
          // digitada uma vez e a marca fecha a janela
          (ownerEmptyServerClaim &&
            !sameName.some((a) => a.passwordHash));
        const ownerRecovery =
          isOwnerProfileName(name) &&
          now < OWNER_RECOVERY_UNTIL_MS &&
          (ctx.viewer?.isOwner === true ||
            (proofProfile !== null &&
              sameName.some((a) => a.profileId === proofProfile.profileId))) &&
          // fecha assim que a conta recuperada tiver senha:
          // verificada com senha só abre com a senha dela
          !(verifiedProfile && sameName.some((a) => a.passwordHash));
        const provenOwner =
          ownerRecovery ||
          ownerClaim ||
          (isOwnerProfileName(name) && ctx.viewer?.isOwner === true) ||
          (proofProfile !== null &&
            sameName.some((a) => a.profileId === proofProfile.profileId));
        let profile =
          verifiedProfile ??
          sameName.reduce((best, a) => (a.points > best.points ? a : best));
        // perfis repetidos do mesmo nome (de antes de o nome
        // ser único): a senha vale se bater com qualquer um
        // deles, e depois fica igualada em todos
        const passwordRows = sameName.filter((a) => a.passwordHash);
        const openExisting = async (
          passwordDefined = false,
          // hash que vale agora (definido/restaurado neste
          // Entrar): a cópia no registro do ranking acompanha
          // na mesma ação (b20261231-6)
          currentPasswordHash?: string,
        ): Promise<Profile> => {
          // só chega aqui quem provou a posse DE VERDADE
          // (v216): senha certa no Entrar, sessão salva
          // validada como sendo desta conta, ou dono no app —
          // ou a reivindicação curta da v218 definindo a senha
          // da conta exata recriada sem senha. A conta do dono
          // restaura selo, XP e patente na hora, uma vez só
          // (marca de reparo; na reivindicação o piso vale
          // neste Entrar e fecha com a senha definida), sem a
          // trava de data que bloqueava a conta resetada no
          // Render mesmo com a senha certa — Entrar entra
          // direto, sem Criar Conta nem repetir a senha
          if (ownerSimpleClaim) {
            // v223: este Entrar é a recuperação simplificada
            // de hoje (nome exato, sem perfil salvo/token).
            // Restaura só a conta dele no estado que ele
            // confirmou — Ouro IV 2.135, verificado, 1.200 XP
            // (Nv. 7), 7 vitórias/0 derrotas, ID 10000001 se
            // estiver livre ou já for dele — sem rebaixar
            // valor maior já provado, e grava a marca de uso
            // único que fecha a janela na hora. Conta, marca
            // e registro do ranking sobem pro Neon no
            // neonPush desta mesma ação durável; depois,
            // só a senha certa abre.
            const ownerIdFree = !allProfiles.some(
              (a) =>
                a.playerId === OWNER_PLAYER_ID &&
                !isOwnerProfileName(a.name),
            );
            const restoredPoints = Math.max(
              OWNER_RESTORE_POINTS,
              ...sameName.map((a) => normalizePoints(a.points)),
              ...ownerExactPlayerRows.map((p) =>
                normalizePoints(p.points),
              ),
            );
            const restoredXp = Math.max(
              OWNER_RESTORE_XP,
              ...sameName.map((a) => a.xp),
              ...ownerExactPlayerRows.map((p) => p.xp),
            );
            const restoredWins = Math.max(
              OWNER_RESTORE_WINS,
              ...sameName.map((a) => a.wins),
              ...ownerExactPlayerRows.map((p) => p.wins),
            );
            for (const other of sameName) {
              other.verified = 1;
              other.points = restoredPoints;
              other.xp = restoredXp;
              other.wins = restoredWins;
              other.losses = 0;
              if (ownerIdFree) other.playerId = OWNER_PLAYER_ID;
              other.updatedAt = now;
              await db
                .update(schema.profiles)
                .set({
                  verified: 1,
                  points: restoredPoints,
                  xp: restoredXp,
                  wins: restoredWins,
                  losses: 0,
                  ...(ownerIdFree
                    ? { playerId: OWNER_PLAYER_ID }
                    : {}),
                  updatedAt: now,
                })
                .where(
                  eq(schema.profiles.profileId, other.profileId),
                );
            }
            for (const player of ownerExactPlayerRows) {
              await db
                .update(schema.players)
                .set({
                  points: restoredPoints,
                  xp: restoredXp,
                  wins: restoredWins,
                  losses: 0,
                  updatedAt: now,
                })
                .where(eq(schema.players.token, player.token));
            }
            profile = {
              ...profile,
              verified: 1,
              points: restoredPoints,
              xp: restoredXp,
              wins: restoredWins,
              losses: 0,
              playerId: ownerIdFree
                ? OWNER_PLAYER_ID
                : profile.playerId,
              updatedAt: now,
            };
            await markOwnerRepaired(
              ctx,
              [OWNER_SIMPLE_CLAIM_MARK],
              now,
            );
          }
          // recuperação de senha de 2026-12-30: senha nova
          // definida neste Entrar — marca de uso único fecha
          // a janela na hora (sobe pro Neon junto com a
          // senha nesta mesma ação), selo volta, ID dele
          // volta se estiver livre e o XP não fica abaixo
          // dos 1.380 que ele já tinha. Patente, pontos e
          // histórico ficam como estão no servidor: esta
          // recuperação é só da senha, não mexe no progresso
          if (ownerPasswordClaim && passwordDefined) {
            const ownerIdFree = !allProfiles.some(
              (a) =>
                a.playerId === OWNER_PLAYER_ID &&
                !isOwnerProfileName(a.name),
            );
            for (const other of sameName) {
              const xp = Math.max(other.xp, OWNER_RECOVERY_XP);
              await db
                .update(schema.profiles)
                .set({
                  verified: 1,
                  xp,
                  ...(ownerIdFree
                    ? { playerId: OWNER_PLAYER_ID }
                    : {}),
                  updatedAt: now,
                })
                .where(eq(schema.profiles.profileId, other.profileId));
              other.verified = 1;
              other.xp = xp;
              if (ownerIdFree) other.playerId = OWNER_PLAYER_ID;
            }
            profile = {
              ...profile,
              verified: 1,
              xp: Math.max(profile.xp, OWNER_RECOVERY_XP),
              playerId: ownerIdFree
                ? OWNER_PLAYER_ID
                : profile.playerId,
            };
            await markOwnerRepaired(
              ctx,
              [OWNER_PASSWORD_CLAIM_MARK],
              now,
            );
          }
          // resgate da conta quebrada (b20261231-5): senha
          // definida neste Entrar — marca de uso único fecha
          // a janela na hora e sobe pro Neon junto com a
          // senha nesta mesma ação
          if (ownerBrokenClaim && passwordDefined) {
            await markOwnerRepaired(
              ctx,
              [OWNER_BROKEN_CLAIM_B6_MARK],
              now,
            );
          }
          // resgate do servidor vazio (b20261231-7): senha
          // definida neste Entrar — marca de uso único fecha
          // a janela na hora, junto com as marcas do estado
          // confirmado dele (online Bronze I/estatísticas
          // zeradas), pra cópia velha não desfazer depois
          if (ownerEmptyServerClaim && passwordDefined) {
            await markOwnerRepaired(
              ctx,
              [
                OWNER_BROKEN_CLAIM_B7_MARK,
                OWNER_BROKEN_CLAIM_B9_MARK,
                OWNER_BROKEN_CLAIM_B10_MARK,
                OWNER_ONLINE_RANK_MARK,
                OWNER_ONLINE_STATS_RESET_MARK,
              ],
              now,
            );
          }
          // recuperação de 2026-12-29 à noite: ele entrou —
          // senha certa dele, ou senha definida uma vez com
          // prova do aparelho dele na conta recriada. Marca
          // de fim grava e espelha no Neon na subida desta
          // ação, junto com os valores recuperados (Contra
          // Bot Platina IV 2.655, Online Bronze I 1.000,
          // estatísticas zeradas, verificado, ID 10000001);
          // daqui em diante o progresso segue normal
          if (isOwnerProfileName(profile.name)) {
            await completeOwnerAccountRecovery(ctx, now);
          }
          profile = await restoreOwnerProfile(
            ctx,
            profile,
            now,
            true,
            // piso Ouro IV neste Entrar só na recuperação de
            // hoje (v223, marca fecha a janela) ou definindo
            // a senha na reivindicação antiga; depois da
            // marca/prazo, derrota de verdade vale normalmente
            ownerSimpleClaim ||
              (passwordDefined && ownerClaim && !ownerPasswordClaim),
          );
          const points = await mergedProfilePoints(ctx, profile);
          const pointsBot = await mergedProfilePoints(ctx, profile, "bot");
          // cópia do hash da senha no registro do ranking
          // (b20261231-6): toda entrada provada grava/atualiza
          // a cópia, pra conta sumida depois recriar conferindo
          // a senha digitada — sem janela e sem brecha
          const hashToMirror =
            currentPasswordHash ??
            profile.passwordHash ??
            sameName.find((a) => a.passwordHash)?.passwordHash ??
            null;
          if (hashToMirror) {
            await mirrorPasswordHashToPlayers(
              ctx,
              profile.name,
              hashToMirror,
              now,
            );
          }
          const profileKey = await issueSave(ctx, profile);
          // entrou: zera o contador de senhas erradas deste
          // nome (b20261231-4) — quem sabe a senha não fica
          // travado por tentativa antiga nem pela nova
          // tentativa automática da tela
          await clearRateLimit(ctx, "open_profile", nameKey(name));
          ctx.invalidateQueries();
          return {
            ok: true,
            error: null,
            profileKey,
            name: profile.name,
            points,
            rank: rankName(points),
            verified: profile.verified === 1,
            playerId:
              profile.playerId ??
              sameName.find((a) => a.playerId !== null)?.playerId ??
              null,
            xp: profile.xp,
            wins: profile.wins,
            losses: profile.losses,
            onlineStatsReset: await ownerOnlineStatsResetFlag(
              ctx,
              profile.name,
            ),
            pointsBot,
            winsBot: Math.max(
              winsOf(profile, "bot"),
              ...sameName.map((a) => winsOf(a, "bot")),
            ),
            lossesBot: Math.max(
              lossesOf(profile, "bot"),
              ...sameName.map((a) => lossesOf(a, "bot")),
            ),
            country: profile.country,
            avatarUrl: await avatarUrlOf(ctx, profile.avatarBlobKey),
            created: false,
            claimed: true,
            hasPassword: true,
            passwordDefined,
          };
        };
        if (args.mode === "login") {
          // Entrar direto (v215): conta existente com a senha
          // certa entra aqui, sem Criar Conta e sem repetir a
          // senha. Se a conta ainda não tem senha conferível
          // neste banco (perfil antigo sem senha, senha apagada
          // por cópia velha do espelho, hash que não confere)
          // mas a posse tá provada neste aparelho (chave salva
          // dele, dono no app, recuperação do dono), a senha
          // digitada no Entrar vira a senha da conta e ele
          // entra na hora — mesma prova que Criar Conta
          // pedia, sem a volta extra. Sem prova, nada muda:
          // ninguém define senha de conta alheia só sabendo o
          // nome, e senha errada continua sendo senha errada
          // (nunca redefine por cima de hash que confere).
          const definePasswordAndEnter = async (): Promise<Profile> => {
            const passwordHash = await hashPassword(args.password);
            for (const other of sameName) {
              await db
                .update(schema.profiles)
                .set({ passwordHash, updatedAt: now })
                .where(eq(schema.profiles.profileId, other.profileId));
            }
            return openExisting(true, passwordHash);
          };
          if (passwordRows.length === 0) {
            // conta sem hash mas com a cópia no registro do
            // ranking (b20261231-6): a senha digitada confere
            // na cópia — certa, o hash volta pra conta e ele
            // entra com a senha dele; errada, é senha errada
            // (conta existe), nunca define senha por cima
            if (playersPasswordOk) {
              const restoredHash = playersHashRows[0]?.passwordHash;
              if (restoredHash) {
                for (const other of sameName) {
                  await db
                    .update(schema.profiles)
                    .set({ passwordHash: restoredHash, updatedAt: now })
                    .where(eq(schema.profiles.profileId, other.profileId));
                }
                return openExisting(false, restoredHash);
              }
            }
            if (
              playersHashRows.length > 0 &&
              !playersPasswordUnsupported &&
              !provenOwner &&
              !ownerSavedOnDevice &&
              !deviceProof
            ) {
              await hitRateLimit(
                ctx,
                "open_profile",
                nameKey(name),
                20,
                10 * 60_000,
                now,
              );
              return fail(
                `Senha errada pro nome ${profile.name}. O nome tá certo — confere a senha e tenta de novo!`,
                "wrong_password",
              );
            }
            // sem senha guardada (apagada pela cópia velha ou
            // perfil antigo): posse provada — ou, pro dono
            // exato, perfil salvo neste aparelho dentro da
            // janela de reparo (v217) — define a senha
            // digitada no Entrar uma vez e entra direto
            if (provenOwner || ownerSavedOnDevice || deviceProof) {
              return definePasswordAndEnter();
            }
            if (ownerPasswordClaim) {
              return fail(
                `Essa é a tua conta, ${profile.name} — ela tá sem senha no servidor. Digita o código de recuperação que a Muse te passou, confere tua senha e toca ENTRAR pra ela valer na tua conta, com tua patente e teus pontos. Sem o código certo, nada é definido.`,
                "password_not_set",
              );
            }
            return fail(
              `O nome ${profile.name} já tem perfil, mas ainda não tem senha definida. A senha só pode ser definida no celular onde esse perfil tá salvo. Se esse perfil não é teu, cria tua conta com outro nome.`,
              "password_not_set",
            );
          }
          // anti força bruta (b20261231-4): só aqui, com conta
          // que existe e senha guardada pra conferir, o limite
          // barra — e conferindo SEM contar (peek). Quem conta
          // é a senha errada de verdade, no ramo abaixo.
          // Tentativa com prova do aparelho (chave salva
          // validada desta conta, perfil do dono salvo aqui,
          // ou perfil salvo + token batendo com o registro
          // dele no ranking) não é barrada nem conta: é o
          // celular do próprio jogador, e era ele que ficava
          // travado pelo contador que a nova tentativa
          // automática da tela encheu (prints 10:35-10:36).
          // De outro aparelho, sem prova, 20 senhas erradas
          // em 10 min continuam barrando igual a antes.
          const passwordAttemptExempt =
            ownerSimpleClaim ||
            ownerPasswordClaimProven ||
            provenOwner ||
            ownerSavedOnDevice ||
            deviceProof;
          if (
            !passwordAttemptExempt &&
            !(await peekRateLimit(
              ctx,
              "open_profile",
              nameKey(name),
              20,
              10 * 60_000,
              now,
            ))
          ) {
            return fail(
              "Muitas tentativas seguidas com esse nome. Espera um pouquinho e tenta de novo!",
              "rate_limited",
            );
          }
          let matchedHash: string | null = null;
          let unsupportedHash = false;
          for (const row of passwordRows) {
            const verdict = await verifyPassword(
              args.password,
              row.passwordHash,
            );
            if (verdict === "ok") {
              matchedHash = row.passwordHash;
              break;
            }
            if (verdict === "unsupported") unsupportedHash = true;
          }
          if (
            !matchedHash &&
            unsupportedHash &&
            (provenOwner || ownerSavedOnDevice)
          ) {
            // hash que não dá pra conferir aqui, mas a posse
            // tá provada neste aparelho: define a senha
            // digitada e entra direto, sem perder nada
            return definePasswordAndEnter();
          }
          if (!matchedHash) {
            // v223: recuperação simplificada de hoje — o hash
            // guardado não bate com a senha que ele digitou
            // (conta que sumiu/voltou entre deploys), então
            // esta senha digitada vira a senha da conta dele
            // uma vez, a marca fecha a janela e ele cai no
            // lobby. Depois, senha errada volta a ser senha
            // errada pra todo mundo, inclusive pra ele.
            if (ownerSimpleClaim) {
              return definePasswordAndEnter();
            }
            // só a senha errada de verdade conta pro limite
            // anti força bruta (b20261231-4); nova tentativa
            // automática por server_loading/usuário não
            // encontrado nunca chega aqui e não conta nada
            if (!passwordAttemptExempt) {
              await hitRateLimit(
                ctx,
                "open_profile",
                nameKey(name),
                20,
                10 * 60_000,
                now,
              );
            }
            return fail(
              `Senha errada pro nome ${profile.name}. O nome tá certo — confere a senha e tenta de novo!`,
              "wrong_password",
            );
          }
          // senha certa: iguala o hash em todas as linhas do
          // nome e, se ele era de voltas antigas (ex.: 120.000
          // da v182), regrava nas voltas atuais pra próxima
          // entrada conferir direto em qualquer servidor
          const matchedIterations = Number(matchedHash.split("$")[1] ?? 0);
          const hashToSave =
            matchedIterations === PASSWORD_ITERATIONS
              ? matchedHash
              : await hashPassword(args.password);
          for (const other of sameName) {
            if (other.passwordHash !== hashToSave) {
              await db
                .update(schema.profiles)
                .set({ passwordHash: hashToSave, updatedAt: now })
                .where(eq(schema.profiles.profileId, other.profileId));
            }
          }
          return openExisting(false, hashToSave);
        }
        // Criar Conta com nome que já tem perfil: só define
        // (ou troca, se esqueceu) a senha quem prova a posse
        // pela sessão salva neste aparelho — ou o dono dentro
        // do app dele, pro nome verificado. Dono exato salvo
        // neste aparelho sem senha guardada, na janela de
        // reparo (v217), também define e entra na conta dele
        // aqui — nunca recebe sugestão de nome parecido. Com
        // senha guardada, vale o Entrar com a senha certa.
        if (
          !provenOwner &&
          !(ownerSavedOnDevice && passwordRows.length === 0)
        ) {
          // recuperação de senha de 2026-12-30: Criar Conta
          // com o nome exato dele não sugere danielserra1234
          // — manda pra aba Entrar, onde a senha nova é
          // definida uma vez na conta dele (a tela troca de
          // aba sozinha com este código e mantém a senha
          // digitada)
          if (ownerPasswordClaim && passwordRows.length === 0) {
            return fail(
              `Essa é a tua conta, ${profile.name} — ela tá sem senha no servidor. Já deixei na aba Entrar: confere o nome ${profile.name}, digita o código de recuperação que a Muse te passou, cria tua senha nova (mín. 4 letras ou números) e toca ENTRAR pra ela valer na tua conta, com tua patente e teus pontos.`,
              "password_not_set",
            );
          }
          if (passwordRows.length > 0) {
            return fail(
              `O nome ${profile.name} já tem conta com senha. Toca em Entrar e usa tua senha pra abrir teu perfil.`,
              "password_exists",
            );
          }
          const suggestedName = suggestFreeName(name, takenNames);
          return fail(
            `O nome ${profile.name} já é de um perfil salvo em outro celular e ainda não tem senha, então não dá pra definir a senha dele aqui — é pra ninguém pegar o perfil de outro jogador.${suggestedName ? ` Já deixei o nome ${suggestedName} no campo pra ti: toca em CRIAR CONTA pra criar tua conta com ele!` : " Escolhe um nome novo pra criar tua conta!"}`,
            "name_taken",
            suggestedName,
          );
        }
        const passwordHash = await hashPassword(args.password);
        for (const other of sameName) {
          await db
            .update(schema.profiles)
            .set({ passwordHash, updatedAt: now })
            .where(eq(schema.profiles.profileId, other.profileId));
        }
        return openExisting(true, passwordHash);
      }
      // conta do dono que não existe neste banco (Render/Neon
      // novo, ou linha apagada pela cópia velha — o print da
      // v217, em que só o nome dele tinha sobrado no ranking):
      // ele mesmo, abrindo como dono dentro do app, OU o perfil
      // exato danielserra salvo neste aparelho dentro da janela
      // de reparo, recria/recupera a conta verificada dele — no
      // Entrar também, definindo a senha digitada uma vez, sem
      // ir em Criar Conta repetir a senha e sem a trava
      // anti-imitação sugerir danielserra1234 pro dono. Sem o
      // perfil salvo neste aparelho e fora do app, só digitar
      // o nome dele NÃO cria nem recupera conta verificada pra
      // ninguém, e nome parecido continua recusado abaixo.
      // v218: a linha e o registro da chave sumiram de vez
      // (print das 20:11) e a primeira ação durável já recria
      // a linha sem senha antes deste handler; se ela ainda
      // não tiver sido recriada (reparo já encerrado neste
      // processo ou falha passageira), a janela curta de
      // reivindicação — pedido explícito do dono, só nome
      // exato, só até 2026-12-28 23:59:59 -03 e fechando com
      // a senha definida aqui — recria e entra neste Entrar,
      // no mínimo coerente, sem Criar Conta nem 1234.
      // Autocura permanente da conta sumida (print de
      // 2026-12-31 10:24: deploy novo no ar, perfil salvo
      // danielserra neste celular, nome e senha certos e
      // mesmo assim "usuário não encontrado" — as janelas de
      // recuperação antigas já tinham fechado/marca de fim
      // gravada, então nenhuma porta recriava a conta).
      // Regra nova, sem prazo e pra qualquer jogador: linha
      // da conta ausente MAS registro dele no ranking presente
      // e prova do aparelho DE VERDADE — perfil salvo com
      // este nome neste celular (o cliente só manda a chave
      // desse nome) E token deste aparelho batendo com o
      // registro dele no ranking — recria a conta a partir
      // do registro (pontos dos dois modos, XP, histórico),
      // define a senha digitada uma vez e entra direto.
      // Só saber o nome, de outro aparelho, não recria nem
      // define senha de ninguém; nome parecido não entra
      // (registro tem que ser do nome exato); selo/ID do
      // dono só pro nome exato dele, como sempre.
      const exactPlayerRows = exactPlayerRowsAll;
      // autocura da conta sumida: prova do aparelho, resgate
      // curto do dono (b20261231-5/6) ou — a prova definitiva
      // e permanente da b6 — a senha digitada conferindo com
      // a cópia do hash no registro do ranking
      // (playersPasswordOk). Recria a conta a partir do
      // registro (pontos/XP/histórico, piso do dono) e entra
      const deviceHeal =
        args.mode === "login" &&
        (deviceProof || ownerBrokenClaim || playersPasswordOk);
      const ownerRecovery =
        isOwnerProfileName(name) &&
        ctx.viewer?.isOwner === true &&
        now < OWNER_RECOVERY_UNTIL_MS;
      const ownerClaimRecovery =
        // v223: nome exato no ENTRAR de hoje recria a conta
        // mesmo sem perfil salvo/token (print das 21:49)
        ownerSimpleClaim ||
        (isOwnerProfileName(name) &&
          now < OWNER_CLAIM_UNTIL_MS &&
          claimDeviceProof) ||
        // recuperação de 2026-12-29 à noite: se a linha
        // ainda não foi recriada antes deste handler, o
        // Entrar dele com prova do aparelho recria a conta
        // exata nos valores confirmados e define a senha
        // digitada uma vez — nome sozinho não recria nada
        (ownerAccountRecovery && claimDeviceProof) ||
        // recuperação de senha de 2026-12-30: se a linha da
        // conta sumiu de novo mas o registro dele no ranking
        // existe, o ENTRAR com o nome exato recria a conta
        // dele nos valores confirmados e define a senha
        // digitada uma vez — sem registro dele, nome sozinho
        // não cria conta verificada pra ninguém
        (ownerPasswordClaimProven &&
          args.mode === "login" &&
          ownerExactPlayerRows.length > 0) ||
        // autocura permanente (2026-12-31): conta do dono
        // sumida de novo depois das janelas fecharem recria
        // com prova do aparelho dele, sem prazo
        (deviceHeal && isOwnerProfileName(name)) ||
        // resgate do servidor vazio (b20261231-7): nem linha
        // nem registro dele existem neste servidor e a baixa
        // completou — recria a conta exata dele no estado
        // confirmado, definindo a senha digitada uma vez
        ownerEmptyServerClaim;
      const ownerSavedRecovery = ownerSavedOnDevice || ownerClaimRecovery;
      // Baixa do Neon ainda em andamento: nome ausente no
      // local é "contas baixando", NUNCA "usuário não
      // encontrado" nem conta recriada por cima da que ainda
      // vai baixar (print 10:24: primeira baixa do deploy
      // novo passou do orçamento, handler rodou no local
      // vazio e respondeu que a conta não existia). A tela
      // tenta de novo sozinha em segundos, já com a baixa
      // pronta — vale pra todo mundo, dono incluso.
      if (neonMirrorState().pullPending) {
        return fail(
          "O servidor ainda tá carregando as contas guardadas. Espera alguns segundos e toca de novo — tua conta não foi apagada.",
          "server_loading",
        );
      }
      // v222: nome ausente no banco local com a baixa do Neon
      // falhada NÃO é "usuário não encontrado" nem conta nova
      // pra criar — é o servidor ainda carregando as contas
      // do banco durável (deploy novo, Neon acordando). Sem
      // isto, o Entrar dizia que a conta não existia e o
      // Criar Conta podia duplicar conta que já existe no
      // Neon. A tela mantém nome/senha e ele toca de novo em
      // alguns segundos; a próxima ação tenta baixar de novo
      // na hora. Recuperação provada do dono segue o caminho
      // dela acima/abaixo, sem travar.
      if (
        neonMirrorState().pullFailed &&
        !ownerRecovery &&
        !ownerSavedRecovery &&
        !deviceHeal
      ) {
        return fail(
          "O servidor ainda tá carregando as contas guardadas. Espera alguns segundos e toca de novo — tua conta não foi apagada.",
          "server_loading",
        );
      }
      // Entrar com nome que não tem perfil: usuário não
      // encontrado, sem rodeio — a tela fica no Entrar (v217:
      // nunca troca sozinha pra Criar Conta) e quem quiser
      // criar conta toca na aba Criar Conta. Duas exceções
      // (b20261231-6): cópia do hash no ranking presente e
      // senha que não confere é SENHA ERRADA (a conta existe,
      // só a linha dela sumiu); e perfil salvo neste celular
      // apresentado NUNCA recebe "usuário não encontrado" —
      // sem prova que feche agora, é server_loading e a tela
      // tenta de novo sozinha, mantendo nome e senha
      if (
        args.mode === "login" &&
        !ownerRecovery &&
        !ownerSavedRecovery &&
        !deviceHeal
      ) {
        if (playersHashRows.length > 0 && !playersPasswordUnsupported) {
          if (!deviceProof) {
            await hitRateLimit(
              ctx,
              "open_profile",
              nameKey(name),
              20,
              10 * 60_000,
              now,
            );
          }
          return fail(
            `Senha errada pro nome ${name}. O nome tá certo — confere a senha e tenta de novo!`,
            "wrong_password",
          );
        }
        if (args.profileKey) {
          return fail(
            "O servidor ainda tá carregando tua conta salva neste celular. Espera alguns segundos — tentando de novo sozinho, não cria conta nova.",
            "server_loading",
          );
        }
        return fail(
          `Usuário não encontrado: não tem conta com o nome ${name}. Confere o nome ou toca em Criar Conta pra criar a tua!`,
          "user_not_found",
        );
      }
      // Nome quase igual ao de quem já tá no ranking não cria
      // conta nova, em nenhuma direção: nem o nome cortado de um
      // perfil/jogador, nem o nome de um jogador estendido por
      // 1-3 letras. Também não cria conta com o nome exato de um
      // registro do ranking de outro aparelho. A exceção é o
      // próprio jogador: se todos os registros com esse nome (ou
      // com ele cortado) são deste aparelho (mesmo token), ele só
      // tá criando a conta do nome que já usa. Quem é novo
      // recebe um nome livre parecido já preenchido na tela.
      const truncatedOfSomeone =
        allProfiles.some((a) => isTruncatedVariant(name, a.name)) ||
        allPlayers.some((pl) => isTruncatedVariant(name, pl.name));
      const extendsProfile = allProfiles.some((a) =>
        isTruncatedVariant(a.name, name),
      );
      const relatedPlayers = allPlayers.filter(
        (pl) =>
          nameKey(pl.name) === nameKey(name) ||
          isTruncatedVariant(pl.name, name),
      );
      const ownsRelatedPlayers = relatedPlayers.every(
        (pl) => args.token !== undefined && pl.token === args.token,
      );
      // Anti-hacker: perfil novo não nasce com ponto inventado. O
      // total inicial é o que o servidor já conhece deste aparelho
      // (registro do ranking dele) mais no máximo o ganho de uma
      // partida — ou, sem registro nenhum, no máximo um ganho acima
      // dos 1.000 iniciais.
      const knownPoints =
        relatedPlayers.length > 0 && ownsRelatedPlayers
          ? Math.max(...relatedPlayers.map((pl) => normalizePoints(pl.points)))
          : START_POINTS;
      args.points = Math.max(
        knownPoints,
        clampPointsDelta(knownPoints, args.points),
      );
      if (
        !ownerRecovery &&
        !ownerSavedRecovery &&
        !deviceHeal &&
        (truncatedOfSomeone ||
          extendsProfile ||
          (relatedPlayers.length > 0 && !ownsRelatedPlayers))
      ) {
        const suggestedName = suggestFreeName(name, takenNames);
        return fail(
          `O nome ${name} é igual ou quase igual ao de um jogador que já tá no ranking!${suggestedName ? ` Já deixei o nome ${suggestedName} no campo pra ti — é só tocar em CRIAR CONTA pra criar tua conta com ele, ou mudar o nome do teu jeito.` : " Escolhe um nome bem diferente pra criar tua conta."}`,
          "name_taken",
          suggestedName,
        );
      }
      // anti-spam de contas: criar conta atrás de conta com o
      // mesmo aparelho é bloqueado por um tempo. Tentativa
      // recusada na validação acima não conta — só a conta
      // criada de verdade conta, na hora de gravar.
      const subject = args.token ?? nameKey(name);
      if (
        // recuperação do dono no Entrar não é spam de conta
        // nova: não trava nas tentativas que ele já fez hoje
        // (autocura provada pelo aparelho idem)
        !ownerSavedRecovery &&
        !deviceHeal &&
        (!(await peekRateLimit(ctx, "create_profile_key", subject, 10, 60 * 60_000, now)) ||
          !(await hitRateLimit(ctx, "create_profile_key", subject, 10, 60 * 60_000, now)))
      ) {
        return fail(
          "Muitas contas criadas seguidas neste aparelho. Espera um pouquinho e tenta de novo!",
          "rate_limited",
        );
      }
      // estatísticas online do dono zeradas a pedido dele
      // (2026-12-29): se a linha da conta dele sumiu e ele
      // recria/recupera aqui, o piso antigo de 7 vitórias não
      // volta — o online nasce do total atual dos registros
      // dele (zerado pelo ajuste) e a Contra Bot mantém o
      // histórico dela dos mesmos registros
      const ownerStatsReset =
        isOwnerProfileName(name) &&
        (ownerAccountRecovery ||
          ownerPasswordClaimProven ||
          ownerEmptyServerClaim ||
          (await ownerRepairMarks(ctx)).has(
            OWNER_ONLINE_STATS_RESET_MARK,
          ));
      // piso b20261231-8 ainda não aplicado: conta do dono
      // recriada já nasce com o Bebê Stive equipado dele
      const ownerFloorMarkPresent = (await ownerRepairMarks(ctx)).has(
        OWNER_PROGRESS_FLOOR_MARK,
      );
      // conta nova já nasce com a senha guardada só como hash
      const newPasswordHash = await hashPassword(args.password);
      for (let attempt = 0; attempt < 12; attempt++) {
        // ID interno do perfil novo (nunca mostrado pro
        // jogador): sorteado na hora, só conferido contra
        // colisão e gravado como está; abrir o perfil depois
        // usa esse ID gravado, nunca um novo cálculo daqui.
        // Autocura com chave salva validada (b20261231-5):
        // reaproveita o profile_id da chave apresentada, pra
        // chave salva neste aparelho e layout dos botões
        // (profile_control_spots) voltarem a valer na conta
        // recriada
        const profileId =
          attempt === 0 && keyProofForName && presentedKeyRow
            ? presentedKeyRow.profileId
            : await newProfileId(
                `${randomProfileCode()}-${randomProfileCode()}`,
              );
        const existing = await db
          .select()
          .from(schema.profiles)
          .where(eq(schema.profiles.profileId, profileId))
          .limit(1);
        if (existing[0]) continue;
        // conta nova só nasce verificada se for o dono com o
        // nome exato dele: abrindo dentro do app dele
        // (ownerRecovery), com o perfil exato salvo neste
        // aparelho dentro da janela de reparo (v217) ou na
        // janela curta de reivindicação da conta apagada
        // (v218, ownerSavedRecovery — a linha e a chave
        // registrada sumiram e só o nome dele sobrou no
        // ranking/perfil salvo; a senha definida aqui fecha a
        // janela). Fora dessas janelas, no link público só
        // digitar o nome dele não ganha selo nenhum, e nome
        // parecido nunca entra neste caminho: selo/pontos não
        // vazam pra danielserra1234 nem pra outra conta
        const ownerCreating =
          ownerRecovery ||
          ownerSavedRecovery ||
          (isOwnerProfileName(name) && ctx.viewer?.isOwner === true);
        // histórico da recuperação só dos registros do nome
        // EXATO dele no ranking — registro de nome parecido
        // não entra nem sai daqui
        const ownerExactPlayers = ownerCreating
          ? relatedPlayers.filter((pl) => isOwnerProfileName(pl.name))
          : [];
        // recuperação de 2026-12-29 à noite: a conta exata
        // dele recria já no estado confirmado (Online Bronze
        // I 1.000, Contra Bot Platina IV 2.655, estatísticas
        // do online zeradas), sem o piso antigo do Ouro IV
        // nem o total velho do celular/registro levantarem
        const ownerRecovering =
          ownerCreating &&
          (ownerAccountRecovery || ownerPasswordClaimProven);
        // autocura pelo aparelho: valores vêm do registro
        // dele no ranking (os dois modos separados), com o
        // piso provado do dono (Platina V 2.790/Nv. 10) se
        // for a conta exata dele — nunca o total do online
        // copiado pro modo bot nem estatística zerada
        // ressuscitada
        const healRows =
          deviceHeal || ownerEmptyServerClaim ? exactPlayerRows : [];
        const startPoints = ownerEmptyServerClaim
          ? // resgate b7: online volta Bronze I, 1.000 — o
            // piso antigo do Ouro IV não levanta o online dele
            OWNER_RECOVERY_ONLINE_POINTS
          : deviceHeal
            ? ownerCreating && ownerStatsReset
              ? OWNER_RECOVERY_ONLINE_POINTS
              : Math.max(
                  START_POINTS,
                  ...healRows.map((pl) => normalizePoints(pl.points)),
                )
            : ownerRecovering
              ? OWNER_RECOVERY_ONLINE_POINTS
              : ownerCreating
                ? Math.max(
                    args.points,
                    OWNER_RESTORE_POINTS,
                    ...ownerExactPlayers.map((pl) =>
                      normalizePoints(pl.points),
                    ),
                  )
                : args.points;
        const profile: ProfileRow = {
          profileId,
          name,
          passwordHash: newPasswordHash,
          points: startPoints,
          pointsBot:
            deviceHeal || ownerEmptyServerClaim
              ? Math.max(
                  ...healRows.map((pl) => pointsOf(pl, "bot")),
                  ownerCreating ? OWNER_PROGRESS_FLOOR_POINTS_BOT : 0,
                )
              : ownerRecovering
                ? OWNER_RECOVERY_BOT_POINTS
                : startPoints,
          winsBot: 0,
          lossesBot: 0,
          // nível do perfil nasce do XP que o jogador já tinha
          // neste aparelho (ou dos pontos acima dos 1.000)
          xp: Math.max(
            ownerPasswordClaimProven
              ? OWNER_RECOVERY_XP
              : ownerCreating
                ? OWNER_PROGRESS_FLOOR_XP
                : 0,
            ownerRecovering || deviceHeal || ownerEmptyServerClaim
              ? 0
              : args.points - START_POINTS,
            ...healRows.map((pl) => pl.xp),
            ...(ownerCreating
              ? ownerExactPlayers.map((pl) => pl.xp)
              : ownsRelatedPlayers
                ? relatedPlayers.map((pl) => pl.xp)
                : []),
          ),
          wins:
            ownerRecovering ||
            ownerEmptyServerClaim ||
            (deviceHeal && ownerStatsReset)
              ? 0
              : deviceHeal
                ? Math.max(0, ...healRows.map((pl) => pl.wins))
                : Math.max(
                ownerCreating && !ownerStatsReset
                  ? OWNER_RESTORE_WINS
                  : 0,
                ...(ownerCreating
                  ? ownerExactPlayers.map((pl) => pl.wins)
                  : ownsRelatedPlayers
                    ? relatedPlayers.map((pl) => pl.wins)
                    : []),
              ),
          // derrotas nunca são apagadas (v216) — menos nas
          // recuperações em que ele confirmou o estado exato
          // da conta (v223: 7 vitórias/0 derrotas; 2026-12-29
          // à noite: estatísticas do online zeradas)
          losses:
            ownerSimpleClaim ||
            ownerRecovering ||
            ownerEmptyServerClaim ||
            (deviceHeal && ownerStatsReset)
              ? 0
              : deviceHeal
                ? Math.max(0, ...healRows.map((pl) => pl.losses))
                : ownerCreating
                ? Math.max(
                    0,
                    ...ownerExactPlayers.map((pl) => pl.losses),
                  )
                : ownsRelatedPlayers
                  ? Math.max(
                      0,
                      ...relatedPlayers.map((pl) => pl.losses),
                    )
                  : 0,
          country:
            (deviceHeal
              ? healRows[0]?.country
              : ownerCreating
                ? ownerExactPlayers[0]?.country
                : ownsRelatedPlayers
                  ? relatedPlayers[0]?.country
                  : undefined) ?? "BR",
          verified: ownerCreating ? 1 : 0,
          // ID do jogador já nasce com a conta nova: próximo
          // número livre depois dos IDs que já existem (as
          // contas antigas ganharam o delas no ensurePlayerIds
          // antes deste handler) e nunca muda depois. Conta do
          // dono recuperada volta com o ID dele (10000001) se
          // estiver livre, pra amigo/pedido antigo continuar
          // valendo
          playerId:
            ownerCreating &&
            !allProfiles.some(
              (a) =>
                a.playerId === OWNER_PLAYER_ID &&
                !isOwnerProfileName(a.name),
            )
              ? OWNER_PLAYER_ID
              : Math.max(
                  PLAYER_ID_START - 1,
                  ...allProfiles.map((a) => a.playerId ?? 0),
                ) + 1,
          avatarBlobKey: null,
          setWeapon: null,
          setRedWeapon: null,
          setFps: null,
          setQuality: null,
          setShowFps: null,
          setMusicOn: null,
          setArena: null,
          // recuperação do dono nasce com o personagem que ele
          // tinha equipado (Bebê Stive, print dele), não com o
          // padrão que apagava a escolha ao reentrar
          setCharacter:
            ownerEmptyServerClaim ||
            (ownerCreating && !ownerFloorMarkPresent)
              ? OWNER_PROGRESS_FLOOR_CHARACTER
              : null,
          setRedCharacter: null,
          setSkin: null,
          setDifficulty: null,
          // recuperação dele: menu mostrando a patente da
          // Contra Bot (Diamante I), a que ele tinha colocado
          setRankedKind:
            ownerRecovering ||
            ownerEmptyServerClaim ||
            (deviceHeal && ownerCreating)
              ? "bot"
              : null,
          setControlsOpacity: null,
          createdAt: now,
          updatedAt: now,
        };
        // conta nova: modo bot nasce com o histórico do
        // online e depois separa. Recuperação do dono depois
        // do zero das estatísticas online: a Contra Bot
        // mantém o histórico dela dos registros dele, sem
        // copiar o online zerado por cima
        profile.winsBot =
          deviceHeal || ownerEmptyServerClaim
            ? Math.max(0, ...healRows.map((pl) => winsOf(pl, "bot")))
          : ownerCreating && ownerStatsReset
            ? Math.max(
                0,
                ...ownerExactPlayers.map((pl) => winsOf(pl, "bot")),
              )
            : profile.wins;
        profile.lossesBot =
          deviceHeal || ownerEmptyServerClaim
            ? Math.max(0, ...healRows.map((pl) => lossesOf(pl, "bot")))
          : ownerCreating && ownerStatsReset
            ? Math.max(
                0,
                ...ownerExactPlayers.map((pl) => lossesOf(pl, "bot")),
              )
            : profile.losses;
        await db.insert(schema.profiles).values(profile);
        if (ownerCreating) {
          // conta recuperada já nasce reparada e marcada
          // (v216): piso não levanta de novo depois de derrota
          await markOwnerRepaired(
            ctx,
            [
              `profile:${profile.profileId}`,
              ...relatedPlayers
                .filter((pl) => isOwnerProfileName(pl.name))
                .map((pl) => `player:${pl.token}`),
              // v223: marca de uso único fecha a janela da
              // recuperação simplificada neste Entrar
              ...(ownerSimpleClaim ? [OWNER_SIMPLE_CLAIM_MARK] : []),
              // recuperação de senha de 2026-12-30 concluída
              // neste Entrar: marca fecha a janela na hora
              ...(ownerPasswordClaimProven
                ? [OWNER_PASSWORD_CLAIM_MARK]
                : []),
              // resgate da conta quebrada concluído neste
              // Entrar (b20261231-5): marca fecha a janela
              ...(ownerBrokenClaim
                ? [OWNER_BROKEN_CLAIM_B6_MARK]
                : []),
              // resgate do servidor vazio (b20261231-7): marca
              // de uso único fecha a janela neste Entrar, e as
              // marcas do estado confirmado dele (online
              // Bronze I, estatísticas zeradas) nascem junto
              // pra cópia velha não desfazer depois
              ...(ownerEmptyServerClaim
                ? [
                    OWNER_BROKEN_CLAIM_B7_MARK,
                    OWNER_BROKEN_CLAIM_B9_MARK,
                    OWNER_BROKEN_CLAIM_B10_MARK,
                    OWNER_ONLINE_RANK_MARK,
                    OWNER_ONLINE_STATS_RESET_MARK,
                    OWNER_PROGRESS_FLOOR_MARK,
                  ]
                : []),
              // recuperação de 2026-12-29 à noite concluída
              // neste Entrar: marcas sobem pro Neon junto com
              // a conta recriada e a senha definida
              ...(ownerRecovering
                ? [
                    OWNER_ACCOUNT_RECOVERY_MARK,
                    OWNER_ACCOUNT_RECOVERY_DONE_MARK,
                  ]
                : []),
            ],
            now,
          );
          if (ownerRecovering) ownerAccountRecoveryDone = true;
          // o registro dele no ranking (resetado no Neon)
          // acompanha a recuperação na mesma ação, pra subir
          // pro Neon junto com o perfil
          for (const pl of relatedPlayers) {
            if (!isOwnerProfileName(pl.name)) continue;
            await db
              .update(schema.players)
              .set(
                ownerEmptyServerClaim
                  ? {
                      // resgate b7: registro acompanha o estado
                      // confirmado (bot Platina V piso, online
                      // Bronze I zerado, Nv. 10 piso)
                      points: OWNER_RECOVERY_ONLINE_POINTS,
                      pointsBot: profile.pointsBot,
                      xp: Math.max(profile.xp, pl.xp),
                      wins: 0,
                      losses: 0,
                      winsBot: profile.winsBot,
                      lossesBot: profile.lossesBot,
                      updatedAt: now,
                    }
                  : ownerRecovering
                    ? {
                      points: OWNER_RECOVERY_ONLINE_POINTS,
                      pointsBot: OWNER_RECOVERY_BOT_POINTS,
                      xp: Math.max(profile.xp, pl.xp),
                      wins: 0,
                      losses: 0,
                      winsBot: profile.winsBot,
                      lossesBot: profile.lossesBot,
                      updatedAt: now,
                    }
                  : {
                      points: Math.max(
                        startPoints,
                        normalizePoints(pl.points),
                      ),
                      pointsBot: Math.max(
                        profile.pointsBot,
                        pointsOf(pl, "bot"),
                      ),
                      winsBot: Math.max(
                        profile.winsBot,
                        winsOf(pl, "bot"),
                      ),
                      lossesBot: Math.max(
                        profile.lossesBot,
                        lossesOf(pl, "bot"),
                      ),
                      xp: Math.max(profile.xp, pl.xp),
                      wins: Math.max(profile.wins, pl.wins),
                      // derrotas preservadas (v216), menos o 0D
                      // confirmado na recuperação de hoje (v223)
                      losses: ownerSimpleClaim
                        ? 0
                        : Math.max(profile.losses, pl.losses),
                      updatedAt: now,
                    },
              )
              .where(eq(schema.players.token, pl.token));
          }
        }
        // resgate do servidor vazio (b20261231-7): sem
        // registro dele no ranking, ele nasce agora neste
        // aparelho (token dele) já no estado confirmado e com
        // a cópia do hash — Top Global, prova do aparelho e
        // autocura pela senha voltam a existir daqui em diante
        if (
          ownerEmptyServerClaim &&
          args.token !== undefined &&
          !exactPlayerRows.some((pl) => pl.token === args.token)
        ) {
          await db
            .insert(schema.players)
            .values({
              token: args.token,
              name,
              passwordHash: newPasswordHash,
              points: profile.points,
              pointsBot: profile.pointsBot,
              winsBot: profile.winsBot,
              lossesBot: profile.lossesBot,
              xp: profile.xp,
              wins: profile.wins,
              losses: profile.losses,
              country: profile.country,
              createdAt: now,
              updatedAt: now,
            })
            .onConflictDoNothing();
        }
        // cópia do hash da senha no registro do ranking
        // (b20261231-6): conta criada/recuperada já nasce com
        // a cópia, pra próxima vez que a linha sumir o Entrar
        // conferir a senha digitada e recriar sem janela
        await mirrorPasswordHashToPlayers(ctx, name, newPasswordHash, now);
        const profileKey = await issueSave(ctx, profile);
        // conta criada/recuperada e entrada feita: contador
        // de senhas erradas deste nome zera igual ao
        // openExisting (b20261231-4)
        await clearRateLimit(ctx, "open_profile", nameKey(name));
        ctx.invalidateQueries();
        return {
          ok: true,
          error: null,
          profileKey,
          name,
          points: startPoints,
          rank: rankName(startPoints),
          verified: ownerCreating,
          playerId: profile.playerId,
          xp: profile.xp,
          wins: profile.wins,
          losses: profile.losses,
          onlineStatsReset: await ownerOnlineStatsResetFlag(ctx, name),
          pointsBot: profile.pointsBot,
          winsBot: profile.winsBot,
          lossesBot: profile.lossesBot,
          country: profile.country,
          avatarUrl: null,
          // recuperação do dono (v217/v218) não é conta nova:
          // é a conta exata dele voltando com a senha digitada
          // definida uma vez — a tela avisa isso, sem mandar
          // criar outra conta nem repetir a senha, e cai no
          // lobby já com o mínimo coerente restaurado
          created: !ownerSavedRecovery && !deviceHeal,
          hasPassword: true,
          // autocura conferindo a senha na cópia do ranking
          // (b20261231-6) não definiu senha nova: é a senha
          // de sempre dele, sem aviso de senha definida
          passwordDefined:
            (ownerSavedRecovery || deviceHeal) && !playersPasswordOk,
        };
      }
      return fail("Não consegui criar tua conta agora. Tenta de novo!", null);
    },
  }),

  refreshProfile: defineDurableAction({
    description:
      "Busca o perfil provado pela chave do perfil salva neste aparelho e devolve nome, pontos, rank e se ele já tem senha (perfil antigo sem senha define a dele no Entrar, sem repetir); a conta verificada do dono abre com a chave salva dele dentro ou fora do app.",
    request: z.object({
      profileKey: profileKeySchema,
    }),
    response: profileSchema,
    // v224: perfil salvo também nunca estoura erro genérico
    fallback: () => serverLoadingProfile("", START_POINTS),
    misconfiguredFallback: () =>
      serverMisconfiguredProfile("", START_POINTS),
    confirmPersistence: (result) => result.ok,
    persistenceFallback: () => serverLoadingProfile("", START_POINTS),
    async handler(ctx, args): Promise<Profile> {
      // abandonou a ranqueada fechando o jogo e voltou: o
      // desconto já vale antes de o perfil devolver os pontos,
      // então a pontuação que aparece já é a nova, descontada
      await sweepBeforeProfileEntry(ctx, Date.now());
      const bySave = await profileByKeyRaw(
        ctx,
        args.profileKey,
      );
      if (bySave) {
        const points = await mergedProfilePoints(ctx, bySave);
        const pointsBot = await mergedProfilePoints(ctx, bySave, "bot");
        // perfil repetido do mesmo nome pode já ter a senha
        // definida numa das linhas: vale qualquer uma
        const sameName = await sameNameProfiles(ctx, bySave.name);
        // recuperação da conta do dono (2026-12-29 à noite):
        // perfil salvo dele abrindo já com senha definida
        // conclui a recuperação (valores restaurados antes
        // deste handler sobem no push desta ação). Sem senha
        // ainda, a recuperação segue aberta pro Entrar dele
        // definir a senha uma vez com prova do aparelho
        if (
          isOwnerProfileName(bySave.name) &&
          sameName.some((a) => a.passwordHash)
        ) {
          await completeOwnerAccountRecovery(ctx, Date.now());
        }
        return {
          ok: true,
          error: null,
          profileKey: args.profileKey ?? null,
          name: bySave.name,
          points,
          rank: rankName(points),
          verified: bySave.verified === 1,
          playerId:
            bySave.playerId ??
            sameName.find((a) => a.playerId !== null)?.playerId ??
            null,
          xp: Math.max(bySave.xp, ...sameName.map((a) => a.xp)),
          wins: Math.max(bySave.wins, ...sameName.map((a) => a.wins)),
          losses: Math.max(bySave.losses, ...sameName.map((a) => a.losses)),
          // dono depois do zero das estatísticas online: o
          // celular adota wins/losses daqui sem ressuscitar
          // o histórico antigo guardado nele
          onlineStatsReset: await ownerOnlineStatsResetFlag(
            ctx,
            bySave.name,
          ),
          pointsBot,
          winsBot: Math.max(
            winsOf(bySave, "bot"),
            ...sameName.map((a) => winsOf(a, "bot")),
          ),
          lossesBot: Math.max(
            lossesOf(bySave, "bot"),
            ...sameName.map((a) => lossesOf(a, "bot")),
          ),
          country: bySave.country,
          avatarUrl: await avatarUrlOf(ctx, bySave.avatarBlobKey),
          created: false,
          hasPassword: sameName.some((a) => a.passwordHash),
        };
      }
      // baixa do Neon falhada: perfil salvo ausente no local
      // é "carregando as contas", não perfil que não confere
      // (v222) — a tela mantém o perfil salvo e pede pra
      // tentar de novo, sem mandar pro Entrar à toa
      if (neonMirrorState().pullFailed) {
        return {
          ok: false,
          error:
            "O servidor ainda tá carregando as contas guardadas. Espera alguns segundos e toca de novo — teu perfil não foi apagado.",
          errorCode: "server_loading",
          profileKey: null,
          name: "",
          points: START_POINTS,
          rank: rankName(START_POINTS),
          verified: false,
          created: false,
        };
      }
      return {
        ok: false,
        error:
          "O perfil salvo neste celular não conferiu no servidor. Entra com teu nome e senha, ou cria tua conta — nada foi apagado.",
        profileKey: null,
        name: "",
        points: START_POINTS,
        rank: rankName(START_POINTS),
        verified: false,
        created: false,
      };
    },
  }),

  forgetProfile: defineDurableAction({
    description:
      "Remove um perfil deste aparelho: apaga a chave do perfil dele no servidor e a cópia salva aqui sai da lista (os outros perfis deste celular e os HUDs deles não são tocados).",
    request: z.object({
      profileKey: z.string().trim().min(8).max(128),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // apaga a linha da chave tanto no prefixo novo quanto no
      // antigo (perfil que ainda não abriu depois da troca)
      for (const keyHash of [
        await hashProfileKey(args.profileKey),
        await hashProfileKeyLegacy(args.profileKey),
      ]) {
        await db
          .delete(schema.savedProfileKeys)
          .where(eq(schema.savedProfileKeys.keyHash, keyHash));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveProfile: defineDurableAction({
    description:
      "Salva os pontos atuais no perfil aberto do jogador, pra patente ficar guardada no servidor.",
    request: z.object({
      profileKey: profileKeySchema,
      points: z.number().int().min(0).max(100000),
      pointsBot: z.number().int().min(0).max(100000).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      points: z.number(),
      pointsBot: z.number().optional(),
    }),
    confirmPersistence: (result) => result.ok,
    persistenceFallback: (result, args) => ({
      ok: false,
      points: result?.points ?? args.points,
      pointsBot: result?.pointsBot ?? args.pointsBot,
    }),
    async handler(ctx, args) {
      args.points = normalizePoints(args.points);
      if (args.pointsBot !== undefined) {
        args.pointsBot = normalizePoints(args.pointsBot);
      }
      const db = ctx.db<typeof schema>();
      const profile = await profileByProof(ctx, {
        profileKey: args.profileKey,
      });
      if (!profile) return { ok: false, points: args.points };
      const now = Date.now();
      // anti-spam de salvamento
      if (!(await hitRateLimit(ctx, "save_profile", profile.profileId, 40, 60_000, now))) {
        return { ok: false, points: normalizePoints(profile.points) };
      }
      // Anti-hacker de pontos, igual ao ranking: comparado com o
      // total que o perfil já tem no servidor, o total mandado só
      // sobe o ganho de uma partida da patente atual (e ganho novo
      // atrás de ganho em segundos espera o próximo sync) e só
      // desce a perda de uma partida. Salto impossível é cortado.
      const sameName = await sameNameProfiles(ctx, profile.name);
      const prevPoints = Math.max(
        normalizePoints(profile.points),
        ...sameName.map((a) => normalizePoints(a.points)),
      );
      let points = clampPointsDelta(prevPoints, args.points);
      if (points > prevPoints) {
        const gainOk = await pointsGainAllowed(
          ctx,
          "points_up_profile_total", profile.profileId,
          now,
        );
        if (!gainOk) points = prevPoints;
      }
      // total de antes do abandono não ressuscita o desconto
      if (
        points > prevPoints &&
        (await recentForfeitBlocksRaise(ctx, "", profile, now))
      ) {
        points = prevPoints;
      }
      // ajuste do dono (online em Bronze I, 1.000) ainda
      // segurando: salvar o total velho do online não sobe
      // de novo pelo clamp — só o online trava, o modo bot
      // abaixo segue com o valor dele
      if (
        isOwnerProfileName(profile.name) &&
        (await ownerOnlineRankHoldActive(ctx))
      ) {
        points = OWNER_ONLINE_RANK_POINTS;
      }
      // Ranqueada Bot: mesma trava, total separado; sem o
      // campo, o total do servidor fica como está
      const prevPointsBot = Math.max(
        pointsOf(profile, "bot"),
        ...sameName.map((a) => pointsOf(a, "bot")),
      );
      let pointsBot =
        args.pointsBot === undefined
          ? prevPointsBot
          : clampPointsDelta(prevPointsBot, args.pointsBot);
      if (pointsBot > prevPointsBot) {
        const gainOk = await pointsGainAllowed(
          ctx,
          "points_up_profile_total",
          `${profile.profileId}:bot`,
          now,
        );
        if (!gainOk) pointsBot = prevPointsBot;
      }
      if (
        pointsBot > prevPointsBot &&
        (await recentForfeitBlocksRaise(ctx, "", profile, now))
      ) {
        pointsBot = prevPointsBot;
      }
      // ajuste/recuperação do dono segurando a Contra Bot em
      // Platina IV, 2.655: salvar total velho do modo bot
      // não move o valor recuperado pelo clamp
      if (
        isOwnerProfileName(profile.name) &&
        (await ownerBotRankHoldActive(ctx))
      ) {
        pointsBot = Math.max(pointsBot, OWNER_BOT_RANK_POINTS);
      }
      // salva em todas os perfis do mesmo nome: entrar com
      // qualquer uma delas mostra a mesma patente/pontos
      for (const other of sameName) {
        await db
          .update(schema.profiles)
          .set({ points, pointsBot, updatedAt: now })
          .where(eq(schema.profiles.profileId, other.profileId));
      }
      ctx.invalidateQueries();
      return { ok: true, points, pointsBot };
    },
  }),

  setCountry: defineDurableAction({
    description:
      "Salva o país do perfil do jogador (escolhido na tela do perfil) no perfil e no registro dele no ranking.",
    request: z.object({
      token: tokenSchema,
      country: countrySchema,
      profileKey: profileKeySchema,
    }),
    response: z.object({ ok: z.boolean(), country: z.string() }),
    confirmPersistence: (result) => result.ok,
    persistenceFallback: (_result, args) => ({
      ok: false,
      country: args.country,
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      if (!(await hitRateLimit(ctx, "set_country", args.token, 20, 60_000, now))) {
        return { ok: false, country: args.country };
      }
      const profile = await profileByProof(ctx, {
        profileKey: args.profileKey,
      });
      let saved = false;
      if (profile) {
        const sameName = await sameNameProfiles(ctx, profile.name);
        for (const other of sameName.length > 0 ? sameName : [profile]) {
          await db
            .update(schema.profiles)
            .set({ country: args.country, updatedAt: now })
            .where(eq(schema.profiles.profileId, other.profileId));
        }
        // registros do ranking do nome do perfil acompanham
        const playerRows = await db.select().from(schema.players);
        for (const row of playerRows) {
          if (
            (row.token === args.token &&
              isSamePlayerName(row.name, profile.name)) ||
            nameKey(row.name) === nameKey(profile.name)
          ) {
            await db
              .update(schema.players)
              .set({ country: args.country, updatedAt: now })
              .where(eq(schema.players.token, row.token));
          }
        }
        saved = true;
      } else {
        const updated = await db
          .update(schema.players)
          .set({ country: args.country, updatedAt: now })
          .where(eq(schema.players.token, args.token))
          .returning({ token: schema.players.token });
        saved = updated.length > 0;
      }
      ctx.invalidateQueries();
      return { ok: saved, country: args.country };
    },
  }),

  getProfileSettings: defineDurableAction({
    description:
      "Devolve os ajustes salvos no perfil do jogador (arma, arena, FPS, gráficos Baixo/Alto, música, personagem, skin, modo ranqueado escolhido pra patente do menu, layout e transparência dos botões), provado pela chave do perfil dele; sem chave do perfil válida ou sem ajuste salvo devolve null.",
    request: z.object({ profileKey: profileKeySchema }),
    response: z.object({ settings: profileSettingsSchema.nullable() }),
    async handler(ctx, args) {
      const profile = await profileByKey(ctx, args.profileKey);
      if (!profile) return { settings: null };
      return { settings: await profileSettingsOf(ctx, profile) };
    },
  }),
  saveProfileSettings: defineDurableAction({
    description:
      "Guarda os ajustes do jogador nas colunas do perfil dele, provado pela chave do perfil dele.",
    request: z.object({
      profileKey: profileKeySchema,
      settings: profileSettingsSchema,
    }),
    response: z.object({ ok: z.boolean() }),
    // personagem/ajustes só confirmados com a conta no
    // banco durável; sem confirmação o cliente mantém a
    // escolha pendente e tenta de novo (b20261231-8)
    confirmPersistence: (result) => result.ok,
    persistenceFallback: () => ({ ok: false }),
    async handler(ctx, args) {
      const profile = await profileByKey(ctx, args.profileKey);
      if (!profile) return { ok: false };
      const now = Date.now();
      if (
        !(await hitRateLimit(
          ctx,
          "profile_settings",
          profile.profileId,
          120,
          60_000,
          now,
        ))
      ) {
        return { ok: false };
      }
      const db = ctx.db<typeof schema>();
      const st = args.settings;
      await db
        .update(schema.profiles)
        .set({
          setWeapon: st.weapon,
          setRedWeapon: st.redWeapon,
          setFps: st.fps,
          setQuality: st.graphics,
          setShowFps: st.showFps ? 1 : 0,
          setMusicOn: st.musicOn ? 1 : 0,
          setArena: st.arena,
          // null (leitura devolvida/cliente antigo) não apaga
          // personagem/skin já salvos na conta
          setCharacter:
            st.character === null
              ? profile.setCharacter === null
                ? null
                : keptCharacter(profile.setCharacter, "cao-brian")
              : keptCharacter(st.character, "cao-brian"),
          setRedCharacter: keptCharacter(st.redCharacter, "bebe-stive"),
          setSkin:
            (st.skin ?? profile.setSkin) === "dourada"
              ? "padrao"
              : (st.skin ?? profile.setSkin),
          setDifficulty: st.difficulty,
          // cliente antigo (sem o campo) ou leitura devolvida
          // não apaga a escolha já salva na conta
          setRankedKind: st.rankedKind ?? profile.setRankedKind,
          // 70% escolhido à mão no editor novo vira 0.7001
          // pra leitura não confundir com o padrão antigo
          setControlsOpacity:
            st.controlsOpacity === 0.7 ? 0.7001 : st.controlsOpacity,
          updatedAt: now,
        })
        .where(eq(schema.profiles.profileId, profile.profileId));
      // layout dos botões: uma linha por botão em
      // profile_control_spots; sem layout, apaga as linhas
      await db
        .delete(schema.profileControlSpots)
        .where(
          eq(schema.profileControlSpots.profileId, profile.profileId),
        );
      if (st.controlsLayout) {
        const layout = st.controlsLayout;
        await db.insert(schema.profileControlSpots).values(
          (["joy", "fire", "shield", "kit", "grenade"] as const).map(
            (control) => ({
              profileId: profile.profileId,
              control,
              x: layout[control].x,
              y: layout[control].y,
              scale: layout[control].scale,
            }),
          ),
        );
      }
      return { ok: true };
    },
  }),

  setAvatarPhoto: defineDurableAction({
    description:
      "Guarda a foto de perfil pública do jogador (JPEG quadrado comprimido no aparelho) no perfil provado pela chave do perfil dele; aparece pra todo mundo no banner, perfil, Top Regional e partida online. Ninguém troca a foto de outro perfil.",
    request: z.object({
      profileKey: z.string().trim().min(8).max(128),
      // JPEG quadrado em base64 (o jogo corta e comprime pra
      // 256×256 antes de mandar)
      imageBase64: z.string().min(100).max(220_000),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      avatarUrl: z.string().nullable(),
    }),
    confirmPersistence: (result) => result.ok,
    persistenceFallback: (result) => ({
      ok: false,
      error:
        "O servidor ainda tá salvando tua conta. Espera alguns segundos e tenta de novo — tua foto não foi apagada.",
      avatarUrl: result?.avatarUrl ?? null,
    }),
    async handler(ctx, args) {
      const profile = await profileByKey(ctx, args.profileKey);
      if (!profile) {
        return {
          ok: false,
          error: "Abre teu perfil neste celular pra trocar a foto dele.",
          avatarUrl: null,
        };
      }
      const now = Date.now();
      if (
        !(await hitRateLimit(ctx, "avatar_photo", profile.profileId, 20, 3_600_000, now))
      ) {
        return {
          ok: false,
          error: "Muitas trocas de foto seguidas. Espera um pouquinho e tenta de novo!",
          avatarUrl: await avatarUrlOf(ctx, profile.avatarBlobKey),
        };
      }
      const bytes = decodeAvatarJpeg(args.imageBase64);
      if (!bytes) {
        return {
          ok: false,
          error: "Essa imagem não conferiu. Escolhe outra foto da galeria e tenta de novo!",
          avatarUrl: await avatarUrlOf(ctx, profile.avatarBlobKey),
        };
      }
      // chave nova a cada troca: a URL muda e nenhum celular
      // fica mostrando a foto antiga do cache
      const key = `avatar/${profile.profileId.slice(0, 16)}-${now}.jpg`;
      await ctx.blobs.put(key, bytes, { contentType: "image/jpeg" });
      if (!(await neonSaveAvatar(ctx, key, bytes))) {
        return {
          ok: false,
          error:
            "O servidor ainda tá salvando tua conta. Espera alguns segundos e tenta de novo — tua foto não foi apagada.",
          avatarUrl: await avatarUrlOf(ctx, profile.avatarBlobKey),
        };
      }
      const db = ctx.db<typeof schema>();
      const sameName = await sameNameProfiles(ctx, profile.name);
      const oldKeys = new Set(
        sameName
          .map((a) => a.avatarBlobKey)
          .filter((k): k is string => !!k && k !== key),
      );
      for (const other of sameName.length > 0 ? sameName : [profile]) {
        await db
          .update(schema.profiles)
          .set({ avatarBlobKey: key, updatedAt: now })
          .where(eq(schema.profiles.profileId, other.profileId));
      }
      for (const oldKey of oldKeys) {
        await ctx.blobs.delete(oldKey).catch(() => {});
        await neonDeleteAvatar(ctx, oldKey);
      }
      ctx.invalidateQueries();
      return { ok: true, error: null, avatarUrl: await avatarUrlOf(ctx, key) };
    },
  }),

  removeAvatarPhoto: defineDurableAction({
    description:
      "Remove a foto de perfil pública do jogador do perfil provado pela chave do perfil dele; o avatar volta a mostrar o visual equipado.",
    request: z.object({
      profileKey: z.string().trim().min(8).max(128),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    confirmPersistence: (result) => result.ok,
    persistenceFallback: () => ({
      ok: false,
      error:
        "O servidor ainda tá salvando tua conta. Espera alguns segundos e tenta de novo.",
    }),
    async handler(ctx, args) {
      const profile = await profileByKey(ctx, args.profileKey);
      if (!profile) {
        return { ok: false, error: "Abre teu perfil neste celular pra remover a foto." };
      }
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      const sameName = await sameNameProfiles(ctx, profile.name);
      const oldKeys = new Set(
        sameName
          .map((a) => a.avatarBlobKey)
          .filter((k): k is string => !!k),
      );
      for (const other of sameName.length > 0 ? sameName : [profile]) {
        await db
          .update(schema.profiles)
          .set({ avatarBlobKey: null, updatedAt: now })
          .where(eq(schema.profiles.profileId, other.profileId));
      }
      for (const oldKey of oldKeys) {
        await ctx.blobs.delete(oldKey).catch(() => {});
        await neonDeleteAvatar(ctx, oldKey);
      }
      ctx.invalidateQueries();
      return { ok: true, error: null };
    },
  }),

  // ---------- ID do jogador + amigos ----------
  // Tela Amigos: meu ID, buscar pelo ID do amigo, pedido,
  // aceitar/recusar e lista de amigos. Tudo provado pela
  // chave do perfil de quem pede e persistido no servidor
  // (profile_friends, espelhado no Neon igual às contas).
  // Sala X1 continua por código, como sempre.
  getFriends: defineDurableAction({
    description:
      "Devolve o ID numérico do jogador e a lista de amigos dele (amigos, pedidos recebidos e pedidos enviados), provado pela chave do perfil.",
    request: z.object({ profileKey: profileKeySchema }),
    response: friendsSchema,
    async handler(ctx, args): Promise<Friends> {
      const actor = await friendActor(ctx, args.profileKey);
      if (!actor) {
        return {
          ok: false,
          error: "Entra na tua conta pra ver teus amigos.",
          myPlayerId: null,
          friends: [],
          incoming: [],
          outgoing: [],
        };
      }
      return buildFriends(ctx, actor.myPlayerId);
    },
  }),

  searchPlayerById: defineDurableAction({
    description:
      "Busca um jogador pelo ID numérico dele pra adicionar como amigo: devolve nome, patente, nível (sem XP), selo de verificado se tiver e a relação atual (amigo, pedido pendente ou nenhuma).",
    request: z.object({
      profileKey: profileKeySchema,
      playerId: z.number().int().min(1).max(999_999_999),
    }),
    response: friendActionSchema,
    async handler(ctx, args): Promise<FriendAction> {
      const actor = await friendActor(ctx, args.profileKey);
      if (!actor) {
        return {
          ok: false,
          error: "Entra na tua conta pra buscar um amigo pelo ID.",
          relation: "none",
          player: null,
        };
      }
      const now = Date.now();
      if (
        !(await hitRateLimit(
          ctx,
          "friend_search",
          String(actor.myPlayerId),
          60,
          60_000,
          now,
        ))
      ) {
        return {
          ok: false,
          error: "Muitas buscas seguidas. Espera um pouquinho e tenta de novo!",
          relation: "none",
          player: null,
        };
      }
      const db = ctx.db<typeof schema>();
      const allProfiles = await db.select().from(schema.profiles);
      const player = await friendCardOf(ctx, args.playerId, allProfiles);
      if (!player) {
        return {
          ok: false,
          error: `Nenhum jogador com o ID ${args.playerId}. Confere o número com teu amigo e tenta de novo!`,
          relation: "none",
          player: null,
        };
      }
      const rows = await db.select().from(schema.profileFriends);
      return {
        ok: true,
        error: null,
        relation: friendRelationOf(rows, actor.myPlayerId, args.playerId),
        player,
      };
    },
  }),

  sendFriendRequest: defineDurableAction({
    description:
      "Manda pedido de amizade pro jogador do ID informado: não adiciona a si mesmo, não duplica pedido nem amizade, e pedido já pendente continua pendente.",
    request: z.object({
      profileKey: profileKeySchema,
      playerId: z.number().int().min(1).max(999_999_999),
    }),
    response: friendActionSchema,
    confirmPersistence: (result) => result.ok,
    persistenceFallback: (result) => ({
      ok: false,
      error:
        "O servidor ainda tá salvando as contas. Espera alguns segundos e tenta de novo.",
      relation: "none" as const,
      player: result?.player ?? null,
    }),
    async handler(ctx, args): Promise<FriendAction> {
      const actor = await friendActor(ctx, args.profileKey);
      if (!actor) {
        return {
          ok: false,
          error: "Entra na tua conta pra adicionar um amigo.",
          relation: "none",
          player: null,
        };
      }
      const db = ctx.db<typeof schema>();
      const allProfiles = await db.select().from(schema.profiles);
      const player = await friendCardOf(ctx, args.playerId, allProfiles);
      if (!player) {
        return {
          ok: false,
          error: `Nenhum jogador com o ID ${args.playerId}. Confere o número com teu amigo e tenta de novo!`,
          relation: "none",
          player: null,
        };
      }
      if (args.playerId === actor.myPlayerId) {
        return {
          ok: false,
          error: "Esse ID é o teu! Pede o ID do teu amigo pra adicionar ele.",
          relation: "self",
          player,
        };
      }
      const rows = await db.select().from(schema.profileFriends);
      const relation = friendRelationOf(
        rows,
        actor.myPlayerId,
        args.playerId,
      );
      if (relation === "friend") {
        return {
          ok: true,
          error: null,
          relation,
          player,
        };
      }
      if (relation === "pending_out") {
        return { ok: true, error: null, relation, player };
      }
      if (relation === "pending_in") {
        // ele já te pediu: adicionar de volta aceita o pedido
        const now = Date.now();
        await db
          .update(schema.profileFriends)
          .set({ status: "accepted", updatedAt: now })
          .where(
            and(
              eq(schema.profileFriends.requesterPlayerId, args.playerId),
              eq(
                schema.profileFriends.addresseePlayerId,
                actor.myPlayerId,
              ),
            ),
          );
        ctx.invalidateQueries();
        return { ok: true, error: null, relation: "friend", player };
      }
      const now = Date.now();
      if (
        !(await hitRateLimit(
          ctx,
          "friend_request",
          String(actor.myPlayerId),
          30,
          3_600_000,
          now,
        ))
      ) {
        return {
          ok: false,
          error: "Muitos pedidos seguidos. Espera um pouquinho e tenta de novo!",
          relation: "none",
          player,
        };
      }
      await db.insert(schema.profileFriends).values({
        requesterPlayerId: actor.myPlayerId,
        addresseePlayerId: args.playerId,
        status: "pending",
        createdAt: now,
        updatedAt: now,
      });
      ctx.invalidateQueries();
      return { ok: true, error: null, relation: "pending_out", player };
    },
  }),

  respondFriendRequest: defineDurableAction({
    description:
      "Aceita ou recusa um pedido de amizade recebido, pelo ID de quem pediu: aceitar vira amigo na lista dos dois, recusar apaga o pedido.",
    request: z.object({
      profileKey: profileKeySchema,
      playerId: z.number().int().min(1).max(999_999_999),
      accept: z.boolean(),
    }),
    response: friendActionSchema,
    confirmPersistence: (result) => result.ok,
    persistenceFallback: (result) => ({
      ok: false,
      error:
        "O servidor ainda tá salvando as contas. Espera alguns segundos e tenta de novo.",
      relation: "none" as const,
      player: result?.player ?? null,
    }),
    async handler(ctx, args): Promise<FriendAction> {
      const actor = await friendActor(ctx, args.profileKey);
      if (!actor) {
        return {
          ok: false,
          error: "Entra na tua conta pra responder o pedido.",
          relation: "none",
          player: null,
        };
      }
      const db = ctx.db<typeof schema>();
      const allProfiles = await db.select().from(schema.profiles);
      const player = await friendCardOf(ctx, args.playerId, allProfiles);
      const rows = await db.select().from(schema.profileFriends);
      const relation = friendRelationOf(
        rows,
        actor.myPlayerId,
        args.playerId,
      );
      if (relation !== "pending_in") {
        return {
          ok: false,
          error:
            relation === "friend"
              ? "Vocês já são amigos!"
              : "Esse pedido não tá mais esperando resposta.",
          relation,
          player,
        };
      }
      const now = Date.now();
      if (args.accept) {
        await db
          .update(schema.profileFriends)
          .set({ status: "accepted", updatedAt: now })
          .where(
            and(
              eq(schema.profileFriends.requesterPlayerId, args.playerId),
              eq(
                schema.profileFriends.addresseePlayerId,
                actor.myPlayerId,
              ),
            ),
          );
      } else {
        await db
          .delete(schema.profileFriends)
          .where(
            and(
              eq(schema.profileFriends.requesterPlayerId, args.playerId),
              eq(
                schema.profileFriends.addresseePlayerId,
                actor.myPlayerId,
              ),
            ),
          );
      }
      ctx.invalidateQueries();
      return {
        ok: true,
        error: null,
        relation: args.accept ? "friend" : "none",
        player,
      };
    },
  }),

  removeFriend: defineDurableAction({
    description:
      "Remove um amigo (ou cancela um pedido enviado) pelo ID dele: some da lista dos dois lados.",
    request: z.object({
      profileKey: profileKeySchema,
      playerId: z.number().int().min(1).max(999_999_999),
    }),
    response: friendActionSchema,
    confirmPersistence: (result) => result.ok,
    persistenceFallback: (result) => ({
      ok: false,
      error:
        "O servidor ainda tá salvando as contas. Espera alguns segundos e tenta de novo.",
      relation: "none" as const,
      player: result?.player ?? null,
    }),
    async handler(ctx, args): Promise<FriendAction> {
      const actor = await friendActor(ctx, args.profileKey);
      if (!actor) {
        return {
          ok: false,
          error: "Entra na tua conta pra remover um amigo.",
          relation: "none",
          player: null,
        };
      }
      const db = ctx.db<typeof schema>();
      const allProfiles = await db.select().from(schema.profiles);
      const player = await friendCardOf(ctx, args.playerId, allProfiles);
      const rows = await db.select().from(schema.profileFriends);
      const relation = friendRelationOf(
        rows,
        actor.myPlayerId,
        args.playerId,
      );
      if (relation !== "friend" && relation !== "pending_out") {
        return {
          ok: false,
          error: "Esse jogador não tá na tua lista de amigos.",
          relation,
          player,
        };
      }
      const row = rows.find(
        (r) =>
          (r.requesterPlayerId === actor.myPlayerId &&
            r.addresseePlayerId === args.playerId) ||
          (r.requesterPlayerId === args.playerId &&
            r.addresseePlayerId === actor.myPlayerId),
      );
      if (row) {
        await db
          .delete(schema.profileFriends)
          .where(
            and(
              eq(
                schema.profileFriends.requesterPlayerId,
                row.requesterPlayerId,
              ),
              eq(
                schema.profileFriends.addresseePlayerId,
                row.addresseePlayerId,
              ),
            ),
          );
      }
      ctx.invalidateQueries();
      return { ok: true, error: null, relation: "none", player };
    },
  }),

  // Músicas do dono (menu e partida): os arquivos exatos que ele
  // mandou moram em ctx.blobs, fora do pacote de publicação —
  // embutidas no pacote elas eram 7,1 MB dos 9,6 MB e a
  // sincronização do link público ficava travada no envio.
  // Guardar só aceita os bytes exatos (tamanho + SHA-256
  // conferidos): ninguém troca a música do jogo por essa ação.
  // Quem grava é a tarefa de semeadura (seedMusicTracks), que
  // manda os arquivos originais da pasta do jogo; o celular só
  // pede as URLs públicas pra tocar, igual à foto de perfil.
  getMusicUrls: defineAction({
    description:
      "Devolve as URLs públicas das músicas do menu e da partida do Rush Strike (arquivos do dono guardados no servidor do jogo), ou null enquanto elas ainda não foram semeadas.",
    request: z.object({}),
    response: z.object({
      menuUrl: z.string().nullable(),
      matchUrl: z.string().nullable(),
    }),
    async handler(ctx) {
      return {
        menuUrl: await musicUrlOf(ctx, "menu"),
        matchUrl: await musicUrlOf(ctx, "match"),
      };
    },
  }),

  saveMusicTrack: defineAction({
    description:
      "Guarda uma música do dono (menu ou partida) no servidor do jogo; só aceita os bytes exatos do arquivo original dele (tamanho e SHA-256 conferidos), qualquer outro arquivo é recusado.",
    request: z.object({
      track: z.enum(["menu", "match"]),
      fileBase64: z.string().min(1000).max(5_200_000),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const spec = MUSIC_TRACKS[args.track];
      const bytes = decodeBase64Bytes(args.fileBase64);
      if (!bytes || bytes.length !== spec.size) {
        return { ok: false, error: "Arquivo não confere com a música original." };
      }
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      if (toHex(new Uint8Array(digest)) !== spec.sha256) {
        return { ok: false, error: "Arquivo não confere com a música original." };
      }
      await ctx.blobs.put(spec.key, bytes, {
        contentType: "audio/mpeg",
        public: true,
      });
      ctx.invalidateQueries();
      return { ok: true, error: null };
    },
  }),

  seedMusicTracks: defineAction({
    description:
      "Se as músicas do dono ainda não estiverem no servidor do jogo, pede pra tarefa de semeadura gravar os arquivos originais do menu e da partida; se já estiverem, não faz nada.",
    request: z.object({}),
    response: z.object({ ok: z.boolean(), seeded: z.boolean() }),
    async handler(ctx) {
      const menu = await musicUrlOf(ctx, "menu");
      const match = await musicUrlOf(ctx, "match");
      if (menu && match) return { ok: true, seeded: false };
      const now = Date.now();
      if (!(await hitRateLimit(ctx, "music_seed", "music", 6, 3_600_000, now))) {
        return { ok: true, seeded: false };
      }
      try {
        await ctx.agent.spawnTask(
          [
            "Grave as duas músicas originais do Rush Strike no servidor do jogo, sem alterar nenhum byte dos arquivos.",
            'Chame a ação saveMusicTrack duas vezes: uma com {"track": "menu", "fileBase64": {"$file": "/home/hatch/workspace/ts-spaces/rush-strike/client/src/assets/menu-music.mp3"}} e outra com {"track": "match", "fileBase64": {"$file": "/home/hatch/workspace/ts-spaces/rush-strike/client/src/assets/match-music.mp3"}}.',
            "A ação confere tamanho e SHA-256 e recusa qualquer arquivo diferente do original. Não edite, recomprima nem substitua os arquivos.",
          ].join("\n"),
          { expectsAction: "saveMusicTrack" },
        );
      } catch {
        return { ok: false, seeded: false };
      }
      return { ok: true, seeded: true };
    },
  }),
} satisfies ActionsModule;
