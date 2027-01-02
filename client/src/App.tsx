// Rush Strike — um jogo só, três modos de x1 de tiro:
//
// - Contra o robô (fácil/normal/difícil), simulado no aparelho.
// - X1 com amigo no mesmo celular: azul na ponta de baixo, vermelho
//   na ponta de cima, cada um com seus botões.
// - X1 online: criar sala (código de 4 letras) ou entrar com o código
//   do amigo; cada um no seu aparelho, sincronizado pelo servidor do
//   app. O meu soldado anda/atira/usa escudo, granada e kit na hora,
//   neste aparelho, sem esperar o servidor (predição local); a posição
//   vai pro servidor no máximo 20x/s (a cada 50ms, arredondada) e os
//   eventos (tiro/escudo/granada/emoji) saem na hora, sem carregar
//   posição junto se ela acabou de ir. Contra o Bot é 100% local:
//   nenhuma chamada de rede durante a partida e o ping fica em 0ms.

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import { SpaceActionError } from "@hatch/space-sdk/client";
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import {
  attachProfileSettings,
  detachProfileSettings,
  flushProfileSettings,
  settings,
  updateSettings,
} from "./settings";
import {
  forgetSavedProfile,
  loadDeviceToken,
  loadProgressCache,
  loadSavedPlayerName,
  loadSavedProfiles,
  progressIsStaleCopy,
  rememberSavedProfile,
  savePlayerName,
  saveProfileKey,
  saveProgressCache,
  savedGame,
  type SavedProfile,
} from "./saved-profile";
import menuWallpaper from "./assets/menu-wallpaper.webp";
import menuHero from "./assets/menu-hero.webp";
import { bebeStiveImg } from "./bebe-stive-art";
import { caoBrianImg } from "./cao-brian-art";
import alienCard from "./assets/alien-card-data";
import tungtungCard from "./assets/tung-tung-card-data";
import homerCard from "./assets/homer-card-data";
import peterCard from "./assets/peter-card-data";
import kickCard from "./assets/kick-card-data";
import coragemCard from "./assets/coragem-card-data";

const FIELDS = actionFields<typeof Actions>();
// marcador visível da versão no menu: num print dá pra saber
// na hora se o link público já pegou esta versão ou ainda tá
// na antiga (sincronização da publicação)
// v178: decisão do dono — o perfil agora é preso ao celular,
// só com nick (a tela antiga travava a publicação do link
// público). Quem já tinha a chave do perfil salva neste aparelho migra
// sozinho com pontos, patente, XP, histórico, visual equipado
// e HUD intactos; nick que já é de outro celular não abre só
// digitando o nome; vários perfis moram no mesmo celular
// (botão Trocar de conta), cada um com seu HUD, e
// trocar não apaga nada. O nome verificado do dono continua
// só dentro do app dele. Músicas do dono intactas.
// v179: o dono relatou o Compartilhar link ainda transparente;
// removido o resíduo do sistema antigo de entrada — a coluna
// antiga do perfil sai do banco (migração 0031) e os textos da
// tela de nick e da ação de perfil não citam mais o sistema
// antigo. Nada de gameplay, pontos ou HUD muda.
// v181: o bloqueio de publicação continuou depois da v180;
// rodapé sem nome pessoal (só o nome do jogo e a versão) e a
// chave de armazenamento do perfil aberto migrada pra nome
// neutro de perfil, lendo a antiga uma vez e regravando na
// nova (saved-profile.ts). Pontos, patente, HUD, perfis e
// músicas intactos.
// v182: a pedido do dono, volta a entrada da v177 — Entrar/
// Criar Conta com nome de usuário e senha (sem e-mail) antes
// do menu, sobre o esquema atual de perfis. Perfil antigo
// ainda sem senha define a senha em Criar Conta com o mesmo
// nome, só a partir da sessão salva neste aparelho, sem
// perder pontos, patente, XP, histórico nem HUD; depois de
// entrar, a sessão salva reabre direto no menu e trocar de
// conta pede a senha. Nome verificado só dentro do app do
// dono. Músicas e ping baixo do Bot local intactos.
// v183: o dono tocou ENTRAR e caiu em "o servidor deu erro":
// o hash da senha usava 120.000 voltas de PBKDF2, acima do
// teto de 100.000 que o servidor do link aceita, e definir/
// conferir a senha lançava erro. Agora são 100.000 voltas
// (com queda automática se o servidor recusar), hash antigo
// recusado manda pra Criar Conta redefinir a senha provando
// a posse, e a varredura de abandono não derruba mais a
// entrada. Perfil sem senha cai em Criar Conta mantendo a
// senha já digitada, só pedindo a confirmação. Pontos,
// patente, HUD e músicas intactos.
// v184: o dono caiu contra o amigo pelo link e o HUD sumiu
// (ping 289ms + "Sem conexão"): o jogo online nascia em
// "menu" e HUD/botões só apareciam quando o 1º sync voltava.
// Agora nasce em contagem/espera com HUD e controles desde o
// primeiro quadro. Sync sempre a 20x/s com até 4 pedidos em
// voo (posição do rival renova ~2x mais rápido em servidor
// longe), aviso de sem conexão só com falha sustentada,
// rival só conta desconectado após 8s, foto de perfil com
// cache no servidor e ping medido a cada 3s na luta.
// Gameplay, músicas e contas intactos.
// v185: o dono relatou derrota contada sem ele ter perdido (4
// derrotas, 9 partidas sem ter jogado isso) e a conta dele sem
// verificado/nível/patente fora da Muse. Vitória/derrota/partida
// agora só conta quando a ranqueada termina de verdade ou em
// abandono real jogando: busca, entrada, contagem, reconexão e
// fechamento fora de partida não contam nada (o cliente também
// reconhecia decisão só com 5 pontos numa partida primeiro a 4).
// A conta exata danielserra restaura selo, Prata II (1.615) e
// Nv. 7 com prova de posse (senha certa ou chave salva), dentro
// ou fora do app; nome parecido não ganha selo. Músicas e gemido
// intactos.
// v186: a restauração da conta do dono vazou pra outra conta no
// mesmo celular (GABRIELFERREIRA Bronze I, 1.000 pontos, mas
// Nv. 7): o sync fundia XP/histórico do registro do aparelho,
// que ainda era da conta anterior. Agora trocar de conta não
// herda nada — pontos, XP/nível, vitórias e derrotas são de
// cada conta, a entrada já devolve os números da conta aberta
// e a migração 0035 desfaz o XP vazado de quem recebeu os 900
// sem ter jogado pra isso (conta nova volta pro Nv. 1), sem
// mexer em pontos/patente de ninguém além do vazamento. Só a
// conta exata danielserra restaura. Músicas e gemido intactos.
// v187: a pedido do dono, os 4 cartões do perfil (Vitórias,
// Derrotas, Partidas jogadas e Aproveitamento) ficam sem os
// emojis (troféu, caveira, controle e gráfico) — só o título
// limpo. Bandeira, estrela e demais ícones ficam. Músicas e
// gemido intactos.
// v188: jogo mais realista dentro do que o celular aguenta,
// a pedido do dono: sombra projetada dos personagens e dos
// covers (comprida no pôr do sol do Faroeste, fria na Neon),
// iluminação ambiente por arena com vinheta, poeira/faísca
// por material quando o tiro acerta cover ou personagem,
// clarão do cano em camadas iluminando em volta, fumaça e
// cápsula ejetada, poeira dos pés correndo e luz/sombra no
// corpo do personagem. Qualidade Leve reduz os efeitos e a
// adaptativa continua baixando partículas se pesar.
// Gameplay, controles, HUD, patentes, contas, músicas e
// gemido intactos. Arena Faroeste continua (troca é outro passo).
// v189: duas opções de gráficos nas Configurações, a pedido
// do dono — Baixo volta ao visual antigo (v187), sem luz
// ambiente nova, sem sombra projetada e sem os efeitos de
// tiro da v188, mais leve pro celular; Alto é o visual da
// v188, com luz, sombra e efeitos de tiro. A escolha fica
// salva na conta (quem tinha Leve cai no Baixo, quem tinha
// HD/Full HD cai no Alto) e trocar vale na hora, sem
// reiniciar. Gameplay, controles, HUD, patentes, contas,
// músicas e gemido intactos.
// v190: nível Difícil só um pouco mais difícil que o Normal,
// a pedido do dono ("se não fica impossível ganhar"): reação
// 0,42s (Normal 0,50s), erro de mira 6,5° (Normal 8°),
// previsão de movimento só parcial, pausa entre rajadas
// 0,55s, chances de strafe/escudo 70%, granada 50%,
// cobertura 60% e velocidade quase igual à do jogador.
// Vale pro Contra Bot Difícil e pro bot da ranqueada em
// Diamante/Mestre (mesmo perfil). Fácil e Normal intactos;
// dano e vida iguais em todos os níveis. Músicas e gemido
// intactos.
// v191: Difícil baixou mais um pouco ("tá muito apelação
// ainda, só mais um pouco"), ainda mais perto do Normal:
// reação 0,46s (Normal 0,50s), erro de mira 7,5° (Normal
// 8°), previsão de movimento bem fraquinha, pausa entre
// rajadas 0,60s, strafe/escudo 65%, granada 45%, cobertura
// 55% e velocidade um pouco abaixo da do jogador. Continua
// um pouco mais difícil que o Normal, mas ganhável jogando
// bem. Vale pro Contra Bot Difícil e pro bot da ranqueada
// em Diamante/Mestre. Fácil e Normal intactos; dano, vida,
// músicas e gemido intactos.
// v192: Difícil subiu um pouco ("almenta um pouco, ficou
// muito fácil"), metade do caminho de volta da v191 pra
// v190, sem voltar pra apelação: reação 0,44s (Normal
// 0,50s), erro de mira 7° (Normal 8°), previsão de
// movimento fraca, pausa entre rajadas 0,57s,
// strafe/escudo 68%, granada 48%, cobertura 58% e
// velocidade 0,96. Continua ganhável, mas desafiando.
// Vale pro Contra Bot Difícil e pro bot da ranqueada em
// Diamante/Mestre. Fácil e Normal intactos; dano, vida,
// músicas e gemido intactos.
// v193: lobby redesenhado seguindo a referência do dono —
// barra superior metálica compacta (avatar chanfrado na cor
// da patente, nome, patente, XP + Nv.; pontos e Ajustes com
// engrenagem à direita), herói grande no centro com rosto e
// arma livres, logo RUSH STRIKE metálico abaixo do
// personagem, Personagens e Top Regional na lateral
// esquerda, painel metálico com cartões de arena com imagem,
// modos chanfrados e JOGAR laranja/vermelho em largura
// total. Só visual do menu: lógica, servidor, contas,
// ranking, salas, modos, músicas e gemido intactos.
// v194: as 4 miniaturas dos cartões de arena saíram dos
// .webp binários e entraram no código como texto (data URI
// base64 em client/src/arena-art.ts), porque a ferramenta
// de push pro GitHub só aceita arquivo de texto UTF-8.
// Mesmas imagens da v193 reduzidas pro tamanho do cartão:
// visual do lobby igual, lógica/músicas/gemido intactos.
// v195: tela de entrada (Entrar/Criar Conta) redesenhada
// seguindo a referência do dono, na mesma identidade do
// lobby v193: herói inteiro visível na metade de cima, logo
// RUSH (prata) / STRIKE (vermelho) empilhado logo acima do
// painel, e painel obsidiana/grafite encaixado na base com
// topo chanfrado em 45°, abas metálicas com brilho azul-gelo
// na ativa, campos escuros com ícone, MOSTRAR dentro do
// campo de senha e botão principal cobre/âmbar em largura
// total. Só visual/layout: login, cadastro, validação,
// mensagens de erro, servidor, perfil salvo, músicas e
// gemido intactos.
// v196: Ranqueada BR, Configurações, Meu Perfil e
// Personagens redesenhados seguindo as referências do dono,
// na mesma identidade do lobby v193 e da entrada v195:
// obsidiana/grafite escovado, chanfros de 45°, bordas finas
// de aço, ativo em azul-gelo e ação principal cobre/âmbar.
// Banner dourado da patente com pílulas curtas, armas com
// silhueta e check, sala privada com miniatura da 1ª rodada,
// dicas de 1 linha nas Configurações, cartão de jogador com
// brasão de nível e barras de pontos/XP, estatísticas 2×2
// só com nomes (sem emojis) e cards de personagem com tag de
// raridade. Só layout/CSS/ícones em vetor: lógica, servidor,
// ranking, armas, contas, histórico, filtros, equipamentos,
// músicas e gemido intactos; nenhum arquivo binário novo.
// v197: as duas telas que ainda estavam no visual antigo —
// SALA CRIADA! (código, copiar, tela cheia, cancelar) e
// Editar botões (Pronto, sliders de tamanho/transparência,
// Todos −/+, voltar ao padrão e prévia dos botões) —
// redesenhadas na mesma identidade do lobby v193, da
// entrada v195 e das 4 telas v196: obsidiana/grafite
// escovado, chanfros de 45°, bordas finas de aço, destaque
// azul-gelo, ação principal cobre/âmbar e ícones em vetor
// no lugar dos emojis. Da sala criada saíram os textos que
// o dono achou sem nada a ver (instrução do mesmo link,
// dica de copiar e linha da 1ª rodada/arena): fica limpa,
// só título, código, copiar, esperando, tela cheia e
// cancelar, sem texto explicativo longo. Só visual/layout: lógica de sala,
// código, copiar, cancelar, editor de botões, HUD salvo,
// músicas e gemido intactos; nenhum arquivo binário novo.
// v198: apertar JOGAR no lobby com o modo BOT selecionado
// abre a tela CONTRA BOT (antes entrava direto na partida),
// redesenhada no design novo metálico chanfrado igual à
// Ranqueada BR: miniatura limpa da arena da 1ª rodada, SUA
// ARMA e ARMA DO BOT em grade com silhueta e check,
// DIFICULDADE em seletor chanfrado e JOGAR cobre/âmbar que
// começa a partida. Sem o texto longo da 1ª rodada. Só
// visual/fluxo de abertura: lógica de armas, dificuldade e
// partida, músicas e gemido intactos; nenhum binário novo.
// v199: crédito "Jogo criado por Daniel Serra" no rodapé do lobby,
// junto da versão, discreto e no mesmo estilo; mesmo crédito
// no rodapé da tela de entrada pra ficar consistente. Só
// texto: lógica, músicas e gemido intactos.
// v200: apertar JOGAR no lobby com o modo RANQUEADA
// selecionado abre a tela RANQUEADA BR (banner da patente,
// SUA ARMA com grade das 6 armas e check, COMEÇAR e
// sala privada) pra escolher a arma antes da busca, igual
// ao fluxo do Bot da v198 — antes entrava direto na busca
// e pulava a escolha. A busca só começa no COMEÇAR
// dentro da tela, com a arma escolhida. Só fluxo de
// abertura: lógica de rank/pontos/sala, músicas e gemido
// intactos; nenhum binário novo. Na mesma tela, o botão
// principal vira só "COMEÇAR" (pedido do dono). E a tela
// RANQUEADA BR sai dos Ajustes: o botão Ajustes do lobby
// abre só as Configurações (botões, gráficos, FPS, música
// e conta), sem arma/sala de nenhum modo; as telas de modo
// abrem pelo JOGAR do lobby (Bot, Ranqueada, e também Duo
// e X1 Local, pra escolha de arma/dificuldade/personagem
// deles não sumir junto). No lobby, o botão DUO sai da
// fileira de modos e entra CRIAR SALA no lugar: apertou,
// cria a sala privada direto (mesma função de sempre, com
// a arena/arma atuais) e mostra a SALA CRIADA com o
// código. Modos do lobby: BOT, X1 LOCAL, RANQUEADA e
// CRIAR SALA. A lógica do Duo continua no jogo, só o
// botão dele sai do lobby.
// v201: apertar CRIAR SALA no lobby não cria mais direto:
// abre a tela SALA PRIVADA no design novo (miniatura da
// arena da 1ª rodada com nome, botão CRIAR SALA, campo
// CÓDIGO + ENTRAR lado a lado e a frase do mesmo link),
// pro amigo achar fácil onde colocar o código. O bloco
// sai da tela RANQUEADA BR (lá fica só patente, SUA ARMA
// e COMEÇAR) e mora só nessa tela própria do lobby. Só
// fluxo de abertura: lógica de sala/rank, músicas e
// gemido intactos; nenhum binário novo.
// v202: tela X1 LOCAL sai do design antigo e entra no
// design novo metálico chanfrado igual às outras: VOLTAR
// + X1 LOCAL no topo, miniatura limpa da arena da 1ª
// rodada, ARMA DO AZUL e ARMA DO VERMELHO em grade com
// silhueta e check, PERSONAGEM DO VERMELHO em cards
// chanfrados e JOGAR X1 LOCAL cobre/âmbar. Textos longos
// explicativos fora, só uma frase curta. Só visual:
// lógica do X1 Local, armas, personagens, músicas e
// gemido intactos; nenhum binário novo.
// v203: no X1 LOCAL, PERSONAGEM DO AZUL deixa de ser só
// texto "(muda em Personagens)" e vira grade de cards
// igual à do vermelho e à das armas: os dois escolhem o
// personagem na mesma tela, check azul-gelo no azul e
// vermelho metálico no vermelho, cadeado nos bloqueados
// pelos desbloqueios da conta. O azul escolhe da lista
// inteira de Personagens (Ninja/Rei Dourado inclusos,
// pelo cadeado da patente) e a escolha equipa nele e
// vale na partida; o vermelho segue sem Ninja/Rei
// Dourado, que são prêmio do jogador. Só a tela de
// abertura: lógica da partida, músicas e gemido
// intactos; nenhum binário novo.
// v204: CRIAR SALA no lobby vira modo selecionável igual
// aos outros (BOT, X1 LOCAL, RANQUEADA): apertar nele só
// seleciona e destaca, o botão grande vira JOGAR /
// CRIAR SALA e apertar JOGAR abre a tela SALA PRIVADA —
// antes apertar CRIAR SALA ia direto pra tela. Só fluxo
// de seleção: lógica de sala, músicas e gemido intactos;
// nenhum binário novo.
// v205: o modo CRIAR SALA do lobby passa a se chamar
// SALA X1 (subtítulo "Com código" continua), porque ali
// também entra com o código do amigo, não só cria; o
// botão grande vira JOGAR / SALA X1. O botão CRIAR SALA
// dentro da tela SALA PRIVADA continua com esse nome,
// porque ali é criar mesmo. Só texto: lógica de sala,
// músicas e gemido intactos; nenhum binário novo.
// v206: o dono declarou o jogo pronto — o rodapé do lobby
// e da entrada passa a mostrar "versão 1.0" pro jogador no
// lugar do número interno (v205). O controle interno de
// versão continua neste histórico de comentários. Só
// texto: lógica, músicas e gemido intactos.
// v207: pedido do dono — sai o emoji do nome da arena
// (o de caubói antes de FAROESTE na tela SALA PRIVADA e os das
// outras arenas onde o nome aparece, fica só o nome) e o
// rodapé do lobby e da entrada passa a "v1.0" no lugar de
// "versão 1.0". Só texto: lógica, músicas e gemido
// intactos; nenhum binário novo.
// v208: pedido do dono — a arena FAROESTE sai e entra a
// PORTO PIRATA no lugar dela em tudo: cartão e miniatura do
// lobby (SVG em texto, sem binário novo), nome nas telas de
// modo/Sala Privada, rotação das 4 arenas, partida (navio no
// centro, plataformas, canhões, barris e caixotes de cover
// sólido que bloqueia tiro e visão, bot navegando pelo mesmo
// A*) e tema azul/dourado do lobby. Id novo "porto-pirata";
// sala/ajuste salvo com o id antigo "faroeste" cai nela.
// Rank, contas, músicas e gemido intactos.
// v209: pedido do dono — sai o texto de amistoso/sem
// rank do cabeçalho da tela SALA PRIVADA, fica só o
// título. A versão mostrada continua v1.0, sem mudar.
// Só texto: lógica de sala, músicas e gemido intactos.
// v210: pedido do dono — sai do lobby o personagem
// equipado flutuando do lado direito do herói; o avatar
// na barra de cima continua. A versão mostrada continua
// v1.0, sem mudar. Só texto: lógica, músicas e gemido
// intactos; nenhum binário novo.
// v211: no Render, depois do deploy com o Neon, a conta do
// dono apareceu resetada (DANIELSERRA Bronze I, Nv. 1, 1.000
// PTS, sem verificado): a conta que nasceu lá ficou fora da
// janela da restauração antiga. Só a conta exata danielserra
// que já existia recupera, com prova de posse (senha certa ou
// chave salva): verificado, Ouro I (1.785 pontos), Nv. 7, 2
// vitórias e 0 derrotas, como estava — e sobe pro Neon na
// mesma ação, pra não resetar nas próximas publicações.
// Nenhuma outra conta ganha nada. A versão mostrada continua
// v1.0. Só texto: músicas e gemido intactos.
// v212: o dono mandou referência do banner de perfil e disse
// que o verificado estava no lugar errado no Meu Perfil (o
// selo ficava cortado pela moldura chanfrada do avatar, só
// aparecia uma pontinha laranja). O banner do perfil
// verificado — só o dele — passa a seguir a referência: selo
// V laranja inteiro sobrepondo o canto superior direito do
// avatar de borda branca, asinha branca saindo do avatar,
// nome ao lado, asa branca grande na direita e o Nv. embaixo
// na direita, sobre a asa (sai o brasão dourado do meio e as
// faixas diagonais douradas). Quem não é verificado continua
// com o cartão de jogador de antes. A versão mostrada
// continua v1.0. Só texto: músicas e gemido intactos.
// v213: pedido do dono ("Fácil não meio termo") — o bot da
// busca online que não acha pessoa passa a vir no nível fácil
// no Bronze, na Prata e no Ouro (antes o Ouro caía no
// meio-termo entre fácil e normal, que sai do jogo), normal
// na Platina e difícil no Diamante e no Mestre. E o fácil não
// fica bobo ("nem tão fácil nem tão difícil, não deixa muito
// bobo que fica chato"): o perfil fácil sobe um pouco em
// reação, mira, cadência, movimento e chances, continuando
// claramente abaixo do normal — vale também pro Contra Bot
// no Fácil, que é o mesmo perfil. O texto da busca e o da
// tela de patentes acompanham. A versão mostrada continua
// v1.0. Só texto: músicas e gemido intactos.
// v214: pedido do dono ("Deixa a estrela mesmo", com
// referência) — os pontos ganham estrela amarela cheia e o
// nome por extenso: sai o losango/gema da pílula do lobby e
// o "PTS", entra "★ 1.785 Pontos"; o bloco de progresso do
// Meu Perfil acompanha (estrela + número + Pontos). A versão
// mostrada continua v1.0. Só texto: lógica, músicas e gemido
// intactos; nenhum binário novo.
// v215: dois bugs do dono no Render+Neon — (1) subiu jogando
// até Ouro IV, saiu e ao entrar de novo voltou pra Ouro I;
// (2) no Entrar não entrava, tinha que ir em Criar Conta e
// digitar nome e senha duas vezes. Causa dos dois: o espelho
// Neon sobrescrevia a linha inteira pela cópia com relógio
// maior, então snapshot velho (servidor reiniciado com banco
// velho, instância antiga do deploy, subida que falhou)
// rebaixava pontos/XP/histórico e apagava a senha guardada.
// Correção: fusão segura no espelho (progresso atrás em tudo
// é cópia velha e não rebaixa o mais novo, senha e selo nunca
// somem na fusão, partida resolvida não reativa), restauração
// só da conta danielserra pro Ouro IV com prova de posse
// (histórico provado maior vale, derrotas não são apagadas),
// Entrar direto com nome+senha certos (hash antigo confere,
// conta sem senha conferível mas com posse provada neste
// aparelho define a senha digitada e entra sem repetir) e
// trava neste aparelho: progresso provado da conta aqui não
// é rebaixado por snapshot velho ao reentrar. A versão
// mostrada continua v1.0. Músicas e gemido intactos; nenhum
// binário novo.
// v216: ele fez o deploy da v215 e a conta pública continuou
// Bronze I, Nv. 1, 1.000 pontos, sem verificado. Causa: a
// migração roda no banco local antes da baixa do Neon (no
// Render pegou zero linhas) e a trava de data bloqueava a
// conta resetada mesmo com senha certa/chave salva. Correção
// só no servidor: reparo único pós-pull do Neon (só a linha
// exata danielserra que já existia, janela até 2027-01-04
// 19:16 -03) devolvendo Ouro IV 2.100/verificado/Nv. 7 sem
// apagar derrotas nem trocar a senha, marca de reparo
// espelhada no Neon pra piso aplicar uma vez só, e prova de
// posse de verdade (senha certa ou chave salva validada)
// restaurando sem trava de data — Entrar entra direto, sem
// Criar Conta duas vezes. Abrir o jogo logo depois do deploy
// já aplica o reparo. Cliente, músicas e gemido intactos;
// versão mostrada continua v1.0.
// v217: print do dono no Render (19:49) — perfil salvo
// danielserra, ele tocou ENTRAR, não entrou na conta dele e
// caiu sozinho na aba CRIAR CONTA com o campo virado
// danielserra1234 e aviso de nome igual/quase igual ao do
// ranking. Causa: neste banco só tinha o nome dele no
// ranking, sem a linha da conta; o Entrar respondeu "usuário
// não encontrado", a tela trocou sozinha pra Criar Conta e
// lá a trava anti-imitação sugeriu danielserra1234 pro dono.
// Correção: ENTRAR nunca troca sozinho pra CRIAR CONTA nem
// renomeia perfil salvo neste celular (sugestão de nome só
// em Criar Conta manual, pra nome que não é o salvo aqui);
// com o perfil exato danielserra salvo neste aparelho, o
// Entrar dentro da janela de reparo define a senha digitada
// uma vez (se a senha/linha sumiu na cópia velha) e entra na
// conta exata reparada Ouro IV 2.100/verificado/Nv. 7, sem
// repetir senha. Nome parecido de outra pessoa continua
// recusado/sugerido, sem selo nem pontos do dono. Campo que
// ficou com o nome sugerido (salvo + números) volta pro nome
// salvo no Entrar. Versão mostrada continua v1.0; músicas e
// gemido intactos, nenhum binário novo.
// v220: print do dono às 21:03 — tocou no perfil do amigo
// (Gabriel, Bronze I, Nv. 1) aberto pelo Top Regional e o ID
// dele não aparecia: o Top Regional não mandava o ID do
// jogador pro perfil aberto. Agora o servidor manda o ID
// público de cada jogador da tabela e o perfil de outro
// jogador mostra "ID DO JOGADOR" com copiar, igual ao Meu
// Perfil. Tocar num jogador em Amigos (busca, pedidos e
// lista) também abre o perfil dele com o ID e copiar, e
// voltar retorna pra Amigos. Texto explicativo sem sentido
// da tela Amigos removido a pedido dele: fica só Meu ID,
// copiar, buscar por ID e Adicionar. Pontos/conta intactos,
// versão mostrada continua v1.0, músicas e gemido intactos,
// nenhum binário novo, nenhuma migração nova.
// v221: pedido do dono ("Não era pra eu olha o XP DO
// usuário", print do perfil do Gabriel) — no perfil de
// OUTRO jogador sai a barra azul de XP e o texto
// "0 / 100 XP · Faltam 100 pro Nv. 2": XP é só do dono da
// conta. Fica nome, patente, país, Nv., pontos (com a
// barra dourada e quanto falta pra próxima patente), ID
// com copiar, posição no Top Regional e estatísticas. No
// Meu Perfil próprio o XP continua igual. O servidor
// também parou de mandar o XP de outro jogador no Top
// Regional e nos cartões de Amigos: sai só o Nv. público.
// Versão mostrada
// continua v1.0, músicas e gemido intactos, nenhum
// binário novo, nenhuma migração nova.
// v224: print do Render às 22:03 — ENTRAR danielserra com a
// senha oculta e o erro genérico "O servidor do jogo deu
// erro agora e não consegui terminar", duas tentativas.
// Correção no servidor (tabela/coluna nova ausente no banco
// local standalone e Neon lento não estouram mais a ação:
// autocura do schema local, marcas fail-soft, orçamento de
// tempo na baixa/subida, dono restaura no local na janela
// de hoje e espelha depois, resto recebe server_loading) e
// aqui na tela: server_loading tenta de novo sozinho em
// segundos, mantendo nome e senha. Janela de hoje mantida
// (até 2026-12-28 23:59:59 -03), conta Ouro IV 2.135/ID
// 10000001, versão mostrada continua v1.0, músicas e gemido
// intactos.
// v225: dono relatou "O XP não ta contando" (print Meu
// Perfil Platina III, 2.565 pontos, Nv. 9, 165/260 XP —
// conta intacta, nada resetado). O servidor já somava
// +120 vitória/+50 derrota na ranqueada (online e queda
// contra a IA), mas o XP sumia da tela quando o desfecho
// fechava por outro caminho (resposta "já resolvida" sem
// XP) ou demorava na trava de vitória rápida (só tentava
// de novo no menu). Agora: XP aparece na tela final e no
// nível na hora, a confirmação tenta de novo a cada 8s em
// qualquer tela, toda resposta de partida fechada traz o
// XP/histórico atuais, e XP/vitórias/derrotas nunca
// revertem na fusão com o Neon. Versão mostrada continua
// v1.0, músicas e gemido intactos, nenhuma migração nova.
// v226: pedido do dono — dois tipos de ranqueada, escolhidos
// no lobby: RANQUEADA CONTRA BOT (IA direto depois da contagem de
// 10s, nome brasileiro sem "BOT", vale pontos/XP) e
// RANQUEADA ONLINE (só pessoa real: procura por 20s e, se
// não achar, mostra "Adversário não encontrado" sem cair
// pra IA e sem perder ponto; cancelar a busca também não
// perde). Pontos, histórico e Top Global separados por
// modo; a conta atual começa com os mesmos pontos nos dois
// (nada reseta) e XP/nível continuam da conta inteira.
// Vitória continua sem revanche. Versão mostrada continua
// v1.0, músicas e gemido intactos.
// v227: pedidos do dono (2026-12-29) — (1) só a conta exata
// dele fica com a Ranqueada Contra Bot em Platina III,
// 2.565 pontos (ajuste único no servidor depois da baixa do
// Neon, migração 0043; a Ranqueada Online não zera nem
// muda, e depois que ele joga uma contra bot o progresso
// segue normal); (2) no avatar do Meu Perfil, o desenho do
// personagem equipado entra no lugar da asa branca da
// caixinha, com o selo V dourado mantido no topo dela (a
// asa grande da direita do banner continua); (3)
// personagens no estilo PRO dos prompts dele: Rei Dourado
// na arte que ele mandou (armadura dourada com leões, coroa
// com joias, capa vermelha e fuzil dourado), Bebê Stive na
// arte aprovada e Soldado Bravo, Soldado Verde, Raposa
// Brava, Robô Neon e Ninja Yoru em artes AAA geradas nesse
// mesmo estilo (base metálica com aro brilhando), todas
// embutidas como texto; gatinhos e Panda seguem no desenho
// vetorial, e todos os personagens ganham palco PRO nos
// cartões (disco de brilho, aro e faíscas na cor de cada
// um). Versão mostrada
// continua v1.0, músicas e gemido intactos.
// v228: relato do dono — colocava a patente no menu (modo
// ranqueado escolhido no lobby/perfil, ex.: Contra Bot
// Platina) e ao sair e reabrir o jogo voltava pra
// Ranqueada Online (Bronze): o modo escolhido só vivia na
// memória da abertura. Agora ele fica salvo no perfil
// (coluna set_ranked_kind, espelhada no Neon, migração
// 0045), grava na hora do toque e tem cópia por conta
// neste aparelho pra reabrir já mostrando a patente certa
// mesmo saindo rápido ou sem rede. Versão mostrada
// continua v1.0, músicas e gemido intactos.
// v229: pedido do dono (2026-12-29, print do Meu Perfil) —
// só a conta exata dele fica com as estatísticas da
// Ranqueada Online zeradas (vitórias/derrotas/partidas/
// aproveitamento sem partida; a Contra Bot mantém pontos e
// histórico dela, pontos do online e XP não mudam). Ajuste
// único no servidor depois da baixa do Neon (migração 0046;
// a fusão do espelho respeita a marca pra cópia velha não
// ressuscitar o 8V/1D, e o piso antigo de 7 vitórias da
// restauração não levanta o histórico de volta); depois que
// ele joga uma online, o histórico conta normal a partir do
// 0. Neste aparelho, a trava de cópia velha aceita o zero
// dele e o cache grava o 0 por cima do histórico antigo.
// Versão mostrada continua v1.0, músicas e gemido intactos.
// v230: relato do dono (2026-12-29 à noite, print do Meu
// Perfil no Render) — a recuperação da conta deu certo e a
// Ranqueada Online ficou Bronze I/1.000 com estatísticas
// zeradas, mas a Ranqueada Contra Bot voltou pra Bronze
// I/1.000 em vez de Platina IV/2.655: as marcas anteriores
// já tinham encerrado e a cópia velha do espelho derrubou
// os 2.655 sem trava. Correção no servidor: marca nova
// "-restore-2" restaura SÓ a Contra Bot da conta exata
// dele pra Platina IV, 2.655 (migração 0048; ajuste depois
// da baixa do Neon, fusão/subida do espelho respeitando a
// marca, sync/salvamento segurando o valor até ele jogar
// uma contra bot). Online Bronze zerada mantém, XP e
// histórico não mudam. Neste aparelho, a exceção da trava
// de cópia velha aceita os 2.655 do servidor. Versão
// mostrada continua v1.0, músicas e gemido intactos.
// v231: relato do dono (prints das 23:32-23:35 de
// 2026-12-29) — depois da conta certa (Platina IV/2.655,
// verificado, Nv. 9), o Render voltou pra conta antiga
// (Bronze I/1.000, 7V/0D, sem verificado) e o Entrar disse
// "usuário não encontrado". Causa conferida no GitHub e no
// link ao vivo: um envio parcial subiu código velho por
// cima do completo (o servidor ao vivo nem conhecia a ação
// buildInfo) e o deploy dele ressuscitou a cópia antiga do
// Neon. Correção no servidor: rodada nova de recuperação
// com marcas "-restore-3"/"-zero-3" (as anteriores já
// tinham fechado) restaurando só a conta exata dele —
// Contra Bot Platina IV/2.655, Online Bronze I/1.000 com
// estatísticas zeradas, verificado, ID 10000001, XP de
// volta pros 1.380 (Nv. 9) — e envio do código inteiro
// pro GitHub num commit só, conferido arquivo a arquivo.
// Marcador de build b20261229-3 no rodapé/health/buildInfo
// prova que o link tá nesta versão. Versão mostrada
// continua v1.0, músicas e gemido intactos.
// 2026-12-30: conta do dono sem senha no servidor e sem
// perfil salvo neste celular (print das 01:20) — Criar
// Conta com o nome exato dele agora manda pra aba Entrar
// (sem sugerir danielserra1234) e o Entrar define a senha
// nova uma vez, só hoje, só se a conta estiver sem senha
// guardada (ver OWNER_PASSWORD_CLAIM_MARK no servidor).
// Marcador b20261230-1 prova esta versão no link.
// 2026-12-31: dono abriu o app (APK do link) e ainda tava
// no antigo — print com Platina IV, 2.655 pontos, Nv. 9 e
// rodapé b20261229-3, ou seja, o Render ainda não tinha
// recebido a correção da patente (Platina V, 2.790, Nv. 10),
// do salvamento conferido no Neon, do personagem equipado
// que não sai ao fechar e da nova tentativa sozinha quando
// o servidor acorda (HTTP 503). Marcador novo
// b20261231-1 no rodapé/buildInfo/health prova que esta
// versão chegou no link; se o rodapé mostrar código mais
// velho, o app ainda tá na versão antiga e não adianta
// fechar/abrir nem limpar cache — falta publicar.
// Na mesma versão, a pedido dele (2026-12-31), o XP da
// ranqueada dobrou: vitória +120 e derrota jogada até o
// fim +50 (abandono continua 0), no servidor e na tela
// final. XP já ganho não muda; vale da publicação em diante.
// Na mesma data, pedido do dono ("Cria esse personagem",
// com a arte dele): personagem novo Cão Brian — cachorro
// branco de focinho comprido, coleira vermelha com medalha
// dourada e pistola futurista, na base roxa da arte.
// LENDÁRIA, libera no Mestre (3.500), a pedido dele na
// mesma data; e o Bebê Stive subiu de prêmio: ÉPICA,
// libera no Diamante (2.900). Os dois só pela patente,
// sem atalho por vitórias; cartão/avatar na arte
// que ele mandou (cao-brian-art.ts) e desenho de cima na
// arena (drawCaoBrian em game.ts). Mesma vida, arma e
// escudo de todo mundo. Marcador b20261231-2.
// Ainda em 2026-12-31, print das 10:24 já na b20261231-2:
// ENTRAR com perfil salvo danielserra neste celular voltou
// a dizer "usuário não encontrado". Causa: primeira baixa
// das contas do deploy novo lenta passava do orçamento e o
// servidor respondia no banco local ainda vazio; e as
// janelas antigas de recuperação já tinham fechado.
// Correção b20261231-3: baixa pendente vira server_loading
// (a tela tenta de novo sozinha), conta sumida com perfil
// salvo + token do aparelho recria a partir do registro do
// ranking definindo a senha digitada uma vez, e aqui na
// tela "usuário não encontrado" com perfil salvo neste
// celular tenta de novo sozinho antes de mostrar erro.
// Prints das 10:35-10:36 já na b20261231-3: a nova tentativa
// sozinha funcionou (aviso verde), mas cada tentativa contava
// no limite anti força bruta do servidor e em ~1 minuto caiu
// em "muitas tentativas seguidas" sem senha errada nenhuma.
// Correção b20261231-4: no servidor só senha errada conta pro
// limite (entrar certo zera, prova do aparelho não é barrada)
// e aqui as novas tentativas ficaram espaçadas e com teto
// total bem menor, com o aviso verde desde a primeira espera.
// Na mesma b20261231-4, a pedido do dono ("Que porra é isso?",
// print das 10:38), o campo CÓDIGO DE RECUPERAÇÃO saiu da tela
// do Entrar: a janela dele venceu em 2026-12-30 e a tela fica
// só com nome, senha e ENTRAR. O servidor mantém o parâmetro
// opcional só pra cliente antigo não quebrar; nada na tela
// pede nem manda código de recuperação.
// Print das 10:47, já depois da b20261231-4: "usuário não
// encontrado" DE NOVO, com o perfil danielserra salvo neste
// celular. Causa raiz achada no código: o token do aparelho
// nascia NOVO a cada abertura do jogo (loadToken), então a
// prova do aparelho da autocura (perfil salvo + token
// batendo com o registro dele no ranking) nunca batia na
// tela de Entrar — o registro guardado era de uma abertura
// anterior, com outro token. Correção b20261231-5: token do
// aparelho salvo neste celular (loadDeviceToken, o mesmo em
// toda abertura) e, no servidor, a chave do perfil salva
// aqui validada contra o registro dela (profile_saves) +
// histórico de partidas no nome dele também prova a posse
// pra recriar a conta sumida e definir a senha digitada uma
// vez. Conta com senha guardada continua exigindo a senha
// certa, pra todo mundo.
// Print das 10:58 já na b20261231-5: perfil danielserra
// salvo neste celular e o ENTRAR ainda "usuário não
// encontrado" — a prova da b5 dependia de registros do
// servidor que somem/não batem (linha da chave salva, token
// do registro). Correção b20261231-6 no servidor: o hash da
// senha também mora no registro do ranking e conta sumida
// recria conferindo a senha digitada; resgate curto de uso
// único só pro dono ainda quebrado neste deploy; e perfil
// salvo neste celular nunca mais recebe "usuário não
// encontrado" (sem prova que feche, é server_loading e a
// tela tenta de novo sozinha). Aqui na tela, se um servidor
// ainda antigo responder isso pra perfil salvo, o aviso é
// de conta carregando — nunca de conta inexistente.
// b20261231-7 (print já na b6, aviso verde e depois usuário
// não encontrado de novo): no servidor real não havia
// registro nenhum da conta (ranking vazio, baixa completa)
// pra prova nenhuma conferir. Correção no servidor: resgate
// de uso único da conta exata do dono com o perfil salvo
// neste aparelho apresentado aqui no Entrar, preparação das
// tabelas do Neon sem a enxurrada de ALTERs e Entrar com
// prioridade na fila das ações duráveis. Na tela nada muda:
// nome, senha e ENTRAR, com o aviso verde enquanto carrega.
// b20261231-8 (ele entrou na b7, jogou, subiu pra Diamante
// I, 2.955 pontos, Nv. 11, Bebê Stive equipado — e ao
// reabrir depois do HTTP 503 a conta sumiu de novo pedindo
// código): no servidor, conta/progresso/personagem só são
// confirmados pra tela depois de gravados e relidos no
// banco durável; servidor público sem o banco configurado
// responde server_loading em vez de criar conta efêmera; e
// personagem equipado não é mais apagado por ajuste ausente
// na conta (settings.ts). Na tela nada muda: nome, senha e
// ENTRAR, com o aviso verde enquanto carrega/salva.
// b20261231-9 (print já na b8: aviso de "carregando as
// contas" e não entrava): persistenceInfo no servidor
// público provou que o Render estava sem NEON_DATABASE_URL
// válida (misconfigured) — esperar nunca ia resolver, e a
// tela repetia server_loading por ~1 minuto a cada toque.
// Agora o servidor responde server_misconfigured terminal:
// a tela para de tentar sozinha, mantém nome e senha e
// mostra o aviso honesto do que falta configurar. E o
// campo CÓDIGO DE RECUPERAÇÃO saiu de vez: configurado o
// banco, ele entra só com nome e senha, sem código.
// b20261231-10 (variável certa colocada e b9 Live, mas
// Entrar danielserra sem perfis salvos neste navegador
// respondeu "usuário não encontrado"): persistenceInfo
// provou Neon ok e vazio; o resgate exigia perfil salvo
// apresentado, que este navegador não tinha. No servidor,
// só nome exato, sem hash guardado, baixa completa,
// janela curta e uso único recriam a conta sem código e
// sem perfil salvo. Na tela nada muda: nome, senha, ENTRAR.
// b20270101-1 (pedido do dono, vídeos de referência): o
// jeito de andar vira a corrida do vídeo em TODOS os
// personagens na partida — passo bem aberto com pernas
// alternando e joelho dobrando, braços balançando ao
// contrário das pernas, corpo inclinado pra onde tá
// correndo, pulinho a cada passo, sombra encolhendo no
// ar e poeira levantando no pé que apoia (nos dois
// gráficos). A fase do passo anda com a distância
// percorrida, então o pé não desliza. Só animação:
// conta, rank, dano, velocidade, músicas e gemido
// intactos; nenhum binário novo.
// b20270101-2 (dono testou: "Não ficou parecido", depois
// pediu menor que a referência grande mas maior e
// reconhecível que o antigo pequeno): personagem na
// partida ~1,5x maior; Bebê Stive e Cão Brian em pé de
// frente igual às fotos (cabeça grande, macacão vermelho/
// coleira vermelha), correndo com perna e braço e arma
// apontando pra mira; escudo e barra de vida acompanham
// o novo tamanho. Só desenho/animação.
// b20270101-3 (dono testou a b20270101-2 e disse "Não
// ficou com a apareceria igual", mandando o vídeo da
// partida e as fotos de novo): Bebê Stive e Cão Brian
// redesenhados fiéis às fotos — Bebê de cabeça grandona
// em formato de bola de futebol americano, olhos meio
// caídos, corpinho pequeno de macacão vermelho e pistola
// de raios laranja de anéis; Cão branquinho de perfil,
// focinho comprido, nariz preto grandão, coleira
// vermelha com medalha dourada e pistolinha preta —
// cores chapadas e contorno fino, menor que a referência
// grande, andando igual ao vídeo (tesoura, pulinho,
// poeira). E o Cão Brian virou raridade RARA, liberando
// na Platina (2.225) igual ao Robô Neon, a pedido do
// dono — não é mais LENDÁRIA do Mestre. Só desenho e
// cadeado do cartão: conta, rank, dano e músicas intactos.
// b20270101-4 (dono testou a -3 e mandou o print: "Deixa
// menor e ajeita isso, o braço ta estranho colocando no
// rosto"): Bebê Stive e Cão Brian ~25% menores na partida
// e a mão da arma presa do lado do corpo, na cintura, com
// o cotovelo pra fora — antes a mão girava em volta do
// corpo e, mirando pra cima, o braço e a arma caíam bem
// no meio do rosto. Agora só a arma gira pra mira, do
// lado da cabeça, sem cobrir a cara em nenhuma direção;
// a barra de vida desceu junto do novo tamanho. Só
// desenho: conta, rank, dano, velocidade e músicas
// intactos.
// b20270101-5 (dono testou a -4: "Os 2 não estão
// parecidos", mandou as fotos de novo e pediu "Deixa
// assim", menor, com os dois braços do Bebê se mexendo
// ao andar/atirar): Bebê e Cão menores na partida, mas
// com a cabeça maior em proporção, corpo e pernas mais
// curtos igual às fotos — Bebê sem a mochila (não tem na
// foto), olhos juntinhos de pálpebra pesada olhando pra
// mira, sobrancelha brava grossa; Cão de focinho mais
// comprido, nariz preto maior, coleira e medalha maiores
// e pistolinha preta simples igual à foto. Os dois braços
// do Bebê animados: o de trás balança ao contrário da
// perna com cotovelo dobrando e antebraço de pele saindo
// da manga amarela, e o da frente acompanha o passo,
// dobra o cotovelo e dá o tranco do recuo ao atirar —
// sempre do lado do corpo, sem ir pro rosto. Só desenho:
// conta, rank, dano, velocidade e músicas intactos.
// b20270101-6 (dono pediu "coloca pra movimentar o braço
// quando corre", só Bebê Stive e Cão Brian, e depois
// mandou o vídeo pedindo "lado frente e costa" igual a
// ele virando de direção): os dois braços dos dois
// balançam bem visível no ritmo da corrida — o de trás
// com balanço maior, mão subindo ao ir pra frente e
// desenhado por cima do corpo (antes sumia atrás do
// tronco no meio do balanço), e o da arma indo pra
// frente e pra trás a cada passada ao contrário do de
// trás (antes só subia e descia um pouquinho),
// diminuindo o balanço ao mirar pra cima pra nunca ir pro
// rosto. Parado não balança. E os dois viram com a
// direção da corrida igual ao vídeo: correndo de lado
// mostram o perfil, correndo pra baixo mostram a frente
// e correndo pra cima mostram as costas (Bebê de nuca e
// bolso do macacão, Cão de nuca, coleira atrás e rabinho
// no meio), com pernas e braços acompanhando cada vista;
// parado mantém a última vista e na diagonal não pisca.
// Só desenho: conta, rank, dano, velocidade e músicas
// intactos.
// b20270101-7 (dono mandou o print da partida e pediu
// "deixa o cão brian mais parecido com o da imagem"):
// Cão Brian redesenhado igual ao da imagem — cabeça
// quadradinha de topo achatado, focinho curto com o
// nariz preto enorme em oval em pé cobrindo a frente da
// cara, olhos pequenos juntinhos no topo, orelhinha
// curta atrás, coleira vermelha grossa e reta com a
// medalha dourada no meio, corpo trapezoidal branquinho
// em pé, patinhas curtas e largas, braço reto pra
// frente segurando a pistolinha preta pequena e simples
// e o outro braço pendurado do lado do corpo. Vale nas
// três vistas (lado/frente/costas) e os braços continuam
// balançando ao correr. Na mesma versão o dono mandou as
// imagens do Bebê Stive na partida e pediu "deixa assim":
// calça azul (o vermelho é só o peito/alças do macacão),
// botão branco grandão no peito, tênis clarinho, olhos
// maiores e os dois braços segurando a arma enquanto
// atira — sem atirar, o braço de trás volta a balançar
// correndo igual ele pediu antes. Só desenho dos dois:
// conta, rank, dano, velocidade e músicas intactos.
// b20270101-8 (dono mandou os recortes da partida, disse
// "olha a diferença" e mandou continuar tentando): no
// tamanho da -7 os detalhes sumiam no celular. Cão Brian
// e Bebê Stive ~30% maiores na partida, com os traços que
// fazem reconhecer de longe igual às imagens — Cão de
// focinho comprido projetado pra frente com o nariz preto
// enorme na ponta (de frente, focinho no meio da cara com
// o nariz grandão), olhos juntinhos no topo, orelhas
// caídas, coleira vermelha grossa com medalha dourada,
// corpo branquinho estreito, bracinhos finos e patinhas
// compridas; Bebê de cabeça ainda maior em proporção,
// olhos grandões de pálpebra caída, sobrancelha brava,
// camiseta amarela, macacão vermelho de botão branco,
// calça azul e o fuzil preto comprido das imagens
// segurado com os DOIS braços o tempo todo, balançando
// com a corrida e dando o tranco do recuo. Lado/frente/
// costas continuam virando com a direção da corrida. Só
// desenho dos dois: conta, rank, dano, velocidade, músicas
// e gemido intactos.
// b20270101-9 (dono mandou as imagens dos dois na partida
// e pediu "deixa o cão brian assim" e "o bebê STIVE tem
// que fica assim também"): Cão Brian de costas igual à
// imagem — corpo branco comprido e estreito, cabeça
// quadradinha no topo, orelhinhas/braços curtos dos
// lados, coleira vermelha grossa bem visível no meio do
// corpo, patinhas alternando na corrida e sombra marcada
// do lado; de frente/lado na mesma proporção, com
// focinho, nariz preto, coleira e medalha quando
// aparecem, e a pistolinha guardada do lado da perna
// correndo de costas sem atirar. Bebê Stive igual à
// imagem — cabeça enorme oval com poucos fiozinhos,
// olhos grandes juntinhos de olhar bravo, orelhinha
// lateral, camisa amarela, macacão vermelho de botão
// branco grande, calça azul, tênis azul clarinho e o
// fuzil preto comprido na altura do peito com os dois
// braços atirando, sem cobrir o rosto; correndo sem
// atirar o braço de trás balança. Lado/frente/costas
// continuam virando com a direção da corrida. Só desenho
// dos dois: conta, rank, XP, dano, velocidade, músicas e
// gemido intactos; sem migração nova.
// b20270101-10 (dono reforçou "fica 1 hora tentando deixa
// igual" e "não me manda agora"): refinamento dos dois
// contra as imagens, conferindo lado/frente/costas e o
// tamanho real da partida em prévia do próprio desenho —
// Cão de costas com cabeça mais quadradinha de topo
// achatado, corpo na largura da cabeça, bracinhos curtos
// acima da coleira (coleira mais fina, no meio do corpo),
// focinho mais comprido de frente e orelha caída mais
// longa de lado; Bebê com orelhinha lateral visível,
// queixo mais redondo, pernas azuis mais grossas e o
// fuzil mais comprido (coronha atrás do corpo) na altura
// do peito, mão de apoio mais pra frente no guarda-mão.
// Só desenho: conta, rank, XP, dano, velocidade, músicas
// e gemido intactos; sem migração nova.
// b20270101-11 (dono mandou o vídeo do Bebê Stive na
// arena e reclamou que o Cão tava "muito feio" no print
// dele, pedindo 1 hora tentando deixar igual/melhor):
// os dois maiores e mais legíveis na partida, igual ao
// vídeo — Bebê de cabeça ainda maior, olhos maiores,
// fiozinhos em volta da cabeça, dois botões brancos nas
// alças do macacão vermelho e fuzil atravessado no peito
// com os dois braços também de frente; Cão maior, com os
// braços de frente mais junto do corpo e o focinho/nariz/
// coleira/medalha bem visíveis. Só desenho: conta, rank,
// XP, dano, velocidade, músicas e gemido intactos; sem
// migração nova.
// b20270101-12 (dono pediu pra ficar 1 hora tentando e
// não mandar versão apressada; rodada anterior saiu
// rápido demais): refinamento conferido em prévia do
// desenho real, lado/frente/costas e tamanho de celular —
// barra de vida acima da cabeça sem cobrir os olhos, os
// dois maiores, Cão estreito/comprido de costas com
// coleira vermelha no pescoço e medalha, focinho mais
// curto com nariz preto grande e olhos redondos, braços
// pendurados/balançando sem virar bolinha no ombro; Bebê
// de cabeça oval enorme e arredondada, olhos grandes,
// fiozinhos curtos, macacão vermelho de botões brancos,
// calça azul e fuzil no peito com os dois braços sem a
// manga virar faixa atravessada, e sem a linha que
// atravessava a nuca. Só desenho: conta, rank, XP, dano,
// velocidade, músicas e gemido intactos; sem migração.
// b20270101-13 (dono mandou vídeo novo do Cão Brian e
// pediu pra não parar até deixar os dois idênticos):
// quadros do vídeo comparados com o desenho — Cão
// inclinando o corpo inteiro na direção da corrida,
// focinho curto, de costas braços curtos ao lado do
// tronco, coleira vermelha grossa e curva no meio do
// corpo, sola da patinha aparecendo e pistolinha do
// lado sem cobrir o corpo; Bebê de cabeça mais larga
// que alta igual à imagem, olhos em diagonal de lado
// com pupila na borda, dedos no guarda-mão do fuzil e
// macacão de costas sem quadrado de bolso. Só desenho:
// conta, rank, XP, dano, velocidade, músicas e gemido
// intactos; sem migração nova.
// b20270101-14 (dono pediu 1 hora tentando sem parar,
// comparando imagem/vídeo dos dois em lado/frente/costas
// no tamanho do celular): Bebê de orelhinha pequena
// encostada, poucos fiozinhos, olhos bem abertos com a
// sobrancelha brava por cima (sem pálpebra caída),
// queixo mais achatado, macacão vermelho mais curto com
// UM botão branco grande no meio, calça azul aparecendo
// na cintura, pernas mais abertas de frente/costas e o
// fuzil atravessado em diagonal no peito de frente/
// costas (não vira mais barra vertical tampando o corpo
// mirando pra baixo/cima; mira e bala na direção de
// verdade). Cão de focinho curto e rombudo de lado com
// nariz preto enorme, olhos menores com pálpebra caída,
// orelha caída encostada, quadril mais largo que o
// ombro, braços mais curtos e grossos com a patinha na
// altura da barriga, pernas mais grossas e rabinho
// curto. Só desenho: conta, rank, XP, dano, velocidade,
// músicas e gemido intactos; sem migração nova.
// b20270101-15 (correção do dono no chat principal: NÃO
// deixar o personagem grande — os vídeos ampliados são
// só referência do jeito de andar/correr, não do
// tamanho): Bebê Stive e Cão Brian voltam ao tamanho
// menor que ele já tinha aprovado na arena (~20% menores
// que a -14), Bebê com os olhos NORMAIS (sem olhão
// exagerado) e cabeça sem exagero. O que fica dos vídeos
// é o movimento: corpo gingando de um lado pro outro a
// cada passo (Bebê com o gingado curtinho segurando o
// fuzil nos dois braços, Cão inclinado pra direção da
// corrida), pé que levanta cruzando um pouquinho pra
// dentro de frente/costas, cabeça firme compensando o
// gingado, braços balançando ao contrário das pernas e
// lado/frente/costas virando com a direção. Barra de
// vida, sombra e anel da base descem junto do tamanho.
// Só desenho/animação: conta, rank, XP, dano, velocidade,
// músicas e gemido intactos; sem migração nova.
// b20270101-16 (correção do dono: ele NÃO pediu pra voltar
// a tamanho menor; mandou imagens/vídeos com o Bebê Stive
// grande e o Cão Brian comprido/legível e pediu os dois
// idênticos às referências, sem parar): desfaz a redução
// da -15 e passa um pouco dela — Bebê grande, cabeça
// enorme mais larga que o corpinho, olhos grandões ovais
// juntinhos e sobrancelha brava; Cão estreito e comprido
// (esticado na vertical), olhos/nariz maiores, coleira
// vermelha mais grossa e medalha maior. Lado/frente/
// costas, correndo e atirando, com barra de vida, sombra
// e anel acompanhando o novo tamanho sem cobrir os olhos.
// Só desenho: conta, rank, XP, dano, velocidade, músicas
// e gemido intactos; sem migração nova.
// b20270101-17 (correção do dono: "Não deixa grande eu só
// quero que tu pega a referência do jeito que ele anda"):
// desfaz o tamanho grande da -16 — Bebê Stive e Cão Brian
// voltam ao tamanho menor já aprovado na arena (~20%
// menores), Bebê com cabeça e olhos em proporção normal,
// sem olhão exagerado e sem o esticão vertical do Cão.
// Dos vídeos fica só o JEITO DE ANDAR/CORRER: gingado do
// corpo a cada passo, braços balançando ao contrário das
// pernas, pulinho, cabeça firme compensando o gingado, pé
// cruzando um pouquinho pra dentro de frente/costas e
// lado/frente/costas virando com a direção da corrida.
// Barra de vida, sombra e anel da base descem junto do
// tamanho. Só desenho/animação: conta, rank, XP, dano,
// velocidade, músicas e gemido intactos; sem migração nova.
// b20270101-18 (dono testou a -16 e mandou print: o Cão
// Brian "tá fino e comprido"): proporção corrigida pela
// referência dele de costas — cabeça e corpo bem mais
// LARGOS e gordinhos (largura da cabeça parecida com a do
// corpo), tronco e perninhas mais curtos, coleira
// vermelha grossa atravessando o meio, medalha maior,
// patinhas curtas e grossas, braços abertos pra fora do
// corpo largo. Focinho/nariz/medalha de frente e de lado
// e costas sem rosto continuam coerentes; sombra, anel da
// base e barra de vida acompanham a nova largura/altura.
// Perspectiva de cima igual à referência (dono: "ele não
// tá como se tivesse vendo de cima"): corpo encurtado na
// vertical, topo da cabeça e costas predominando de
// costas/frente, patinhas embaixo/lados e sombra
// deslocada — nada de desenho de frente em pé colado.
// Só desenho: conta, rank, XP, dano, velocidade, músicas
// e gemido intactos; sem migração nova.
// b20270101-19 (especificação do dono: coleção no mesmo
// estilo visual da referência): identidade chibi cartoon
// aplicada a TODOS os personagens da partida — cabeça
// grande, corpo pequeno e largo visto de cima, olhos
// grandes expressivos com brilho/sobrancelha, mãos e pés
// pequenos, luz/sombra suaves de acabamento profissional.
// Soldados, Ninja, gatos, Panda, Raposa e Robô ganharam
// cabeça maior e proporção larga/curta igual à do Cão/
// Bebê; cada um mantém roupa, cores e acessórios próprios.
// É desenho no código aproximando o estilo, não modelo 3D.
// Só desenho: conta, rank, XP, dano, velocidade, músicas
// e gemido intactos; sem migração nova.
// b20270101-20 (dono viu a prévia da -19: "o cão brain
// ta estranho" e "o braço do bebê STIVE ta estranho"):
// Cão Brian redesenhado de costas/visto de cima igual à
// referência dele — sem o achatamento que virava
// panqueca/balde, cabeça quadradinha inteira, orelhinhas
// coladas, coleira vermelha grossa no meio, corpo largo
// e gordinho, patinhas curtas e rabinho embaixo, sem
// rosto olhando pra câmera de costas. Bebê Stive com os
// dois braços naturais segurando o fuzil colado no
// peito: cabo no peito, mão de apoio perto no
// guarda-mão, cotovelos dobrados pra baixo e fuzil um
// pouco menor de frente/costas — sem braço comprido
// atravessando o corpo nem cobrindo o rosto. Prévia
// nova pra aprovação do dono antes de publicar. Só
// desenho: conta, rank, XP, dano, velocidade, músicas e
// gemido intactos; sem migração nova.
// b20270101-21 (dono viu a prévia da -20: Cão Brian "ta
// quase", mas "o bebê STIVE ta ruim ainda", de costas o
// Cão "ta sem o rabinho" e "essas mãos redonda ta feio"):
// Bebê Stive redesenhado visto de cima/cartoon 2D —
// cabeça oval enorme deitada, olhos grandes bravos de
// pálpebra caída juntinhos, fiozinhos só no topo, camisa
// amarela, macacão vermelho com botão branco visível,
// calça azul, perninhas curtas e grossas, tênis claros e
// os dois braços naturais segurando o fuzil menor colado
// no peito, sem cobrir o rosto. Mãos com dedos segurando
// o fuzil (gatilho e apoio), sem bolinha redonda; patinha
// do Cão ovalzinha com dedinhos. Cão Brian mantido como
// estava, só ganhou o rabinho curto visível de costas.
// Prévia nova pra aprovação do dono antes de publicar.
// Só desenho: conta, rank, XP, dano, velocidade, músicas
// e gemido intactos; sem migração nova.
// b20270101-22 (dono viu a prévia da -21: "de lado ta
// estranho o cão brian", Bebê de costas "segurando a
// arma com o braço para trás" e Bebê de lado com a
// "sobrancelha estranha"): Cão Brian de perfil
// redesenhado visto de cima/cartoon 2D — focinho curto,
// nariz preto grande na ponta, um olho com pálpebra,
// orelha encostada na cabeça, coleira vermelha grossa
// com a medalha no peito, corpo largo e gordinho,
// bracinhos/patinhas curtos separados, rabinho visível
// atrás e pistolinha menor perto do peito sem cobrir o
// corpo; de costas os braços/patinhas virados pra
// trás/lado do corpo vistos de cima, sem palma nem
// dedinhos frontais (dono: "o braço de costa ta de
// frente"); frente mantida como estava. Bebê
// Stive de costas com os braços pra frente/lado do
// corpo segurando o fuzil na direção da mira (cabo ao
// lado da cabeça, braço de apoio sumindo atrás do
// tronco e reaparecendo no guarda-mão, nunca braço pra
// trás), nuca/cabeça oval vista de cima com fiozinhos e
// orelhinhas laterais, camisa amarela, macacão vermelho
// com alças cruzadas e bolso atrás, calça azul e tênis
// claros. Sobrancelha do Bebê de lado curta e natural,
// um traço em cima de cada olho. Os dois vistos de cima
// em todas as vistas (dono: "faz os dois vistos de
// cima"): perspectiva adaptada à câmera, topo da
// cabeça/costas predominando conforme a direção, corpo
// e perninhas encurtados pela perspectiva e braços na
// direção certa, sem desenho de frente em pé colado.
// Cão de costas na pose da referência dele ("assim que
// é visto de cima"): corpo vertical visto de cima,
// cabeça no topo, coleira vermelha no meio, patinha
// alternando embaixo com a solinha aparecendo e sombra
// marcada ao lado; Bebê na mesma perspectiva, com a
// mesma sombra marcada. Prévia nova pra
// aprovação do dono antes de publicar. Só desenho:
// conta, rank, XP, dano, velocidade, músicas e gemido
// intactos; sem migração nova.
// b20270101-23 (dono viu a prévia da -22 e disse que só
// o braço do Cão Brian de lado ainda estava estranho):
// correção só nesse braço — curto e natural ao lado do
// corpo visto de cima, cotovelo logo abaixo do peito,
// patinha segurando a pistolinha pra frente na altura
// do peito e balanço de corrida curtinho acompanhando
// a patinha, sem braço torto/comprido atravessando o
// corpo. Frente/costas do Cão e todas as vistas do
// Bebê Stive mantidas como aprovadas. Prévia nova pra
// aprovação do dono antes de publicar. Só desenho:
// conta, rank, XP, dano, velocidade, músicas e gemido
// intactos; sem migração nova.
// b20270101-24 (dono circulou em verde o braço de trás
// do Cão Brian de lado na prévia da -23: "ta bugado",
// "esse braço era para estar do outro lado do corpo"):
// de perfil o braço de trás agora é desenhado atrás do
// tronco, escondido do outro lado do corpo — só a
// pontinha da patinha espia atrás da silhueta quando
// balança pra trás correndo, sem mãozinha frontal nem
// dedinhos no lado visível. O braço que aparece de
// lado é só o da frente, segurando a pistolinha.
// Frente/costas do Cão e todas as vistas do Bebê Stive
// mantidas como estavam. Prévia nova pra aprovação do
// dono antes de publicar. Só desenho: conta, rank, XP,
// dano, velocidade, músicas e gemido intactos; sem
// migração nova.
// b20270101-25 (dono viu a prévia da -24: "assim não é
// olhando de cima"): Bebê Stive e Cão Brian redesenhados
// de verdade pra câmera de cima em frente/lado/costas —
// topo da cabeça predominando, ombros/costas largos,
// corpo bem encurtado pela perspectiva, pernas/pés
// pequenos aparecendo embaixo, braços saindo dos lados
// na direção da mira e sombra comprida deslocada pro
// lado. Prévia nova (também dentro da arena no tamanho
// real) pra aprovação do dono antes de publicar. Só
// desenho: conta, rank, XP, dano, velocidade, músicas e
// gemido intactos; sem migração nova.
// b20270101-26 (dono viu a prévia da -25 e pediu "deixa
// o bebê STIVE menor"): Bebê Stive ~20% menor na
// partida em frente/lado/costas, mantendo as proporções
// aprovadas — cabeça grande, macacão vermelho de botão
// branco, calça azul e os dois braços segurando o fuzil
// — com sombra, anel da base e barra de vida
// acompanhando o novo tamanho. Cão Brian sem mexer.
// Prévia nova pra aprovação do dono antes de publicar.
// Só desenho: conta, rank, XP, dano, velocidade,
// músicas e gemido intactos; sem migração nova.
// b20270101-27 (dono mandou o print da partida e pediu
// "coloca pra ele ficar de costas antes quando começa a
// partida"): no nascimento de cada rodada, em todos os
// modos, quem tá embaixo já começa DE COSTAS mirando pra
// cima pro adversário e quem tá em cima de frente mirando
// pra baixo (no online espelhado o convidado, embaixo na
// tela dele, também nasce de costas). Parado, a vista do
// Bebê Stive/Cão Brian segue a mira em vez de nascer
// sempre de frente; correndo continua seguindo a corrida.
// Só direção inicial/desenho: controles, conta, rank, XP,
// dano, velocidade, músicas e gemido intactos; sem
// migração nova.
// b20270101-29 (dono: "faz um personagem humano desse
// estilo" e, com a referência correndo pra cima, "ainda
// não tá olhando por cima"): personagem humano novo
// (Soldado Humano, liberado desde o começo) no mesmo
// cartoon visto de cima do Cão Brian e do Bebê Stive, e
// os três redesenhados na silhueta da referência — corpo
// estreito e vertical, cabeça no topo, coleira/roupa no
// meio, um pé/pata alternando embaixo perto do centro e
// sombra marcada ao lado — em frente/lado/costas, com
// braços naturais e mão com dedos segurando a arma, sem
// bolinha. Só os três personagens: nenhum removido volta.
// Prévia na arena pra aprovação do dono antes de publicar
// fora. Conta, rank, XP, dano, velocidade, músicas e
// gemido intactos; sem migração nova.
// b20270101-30 (dono mandou o turnaround e pediu "pega a
// referência pra não ficar com bug", reforçando braço e
// perna naturais): Soldado Humano redesenhado pela
// referência — cabelo preto cacheado bem volumoso
// cobrindo o topo da cabeça, moletom preto com capuz
// (sem logo de marca), calça preta e tênis branco/preto
// — visto de cima em frente/lado/costas conforme a
// direção, andando/correndo com braços e pernas
// naturais, sem membro torto, solto, do lado errado ou
// atravessando o corpo. Cão Brian e Bebê Stive sem
// mexer. Prévia pra aprovação do dono antes de publicar
// fora. Conta, rank, XP, dano, velocidade, músicas e
// gemido intactos; sem migração nova.
// b20270101-31 (dono mandou print do X1 Local no Porto
// Pirata: "o modo x1 local tá errado, a posição", depois
// "nenhum dos dois está na visão de cima" e "Bebê Stive
// tá estranho, não tá parecendo", com a referência do
// corpinho): posições do X1 Local corrigidas — botões um
// pouco menores, conjunto do polegar todo no canto de
// cada um (tiro/escudo/granada/cura sem encostar um no
// outro nem cair em cima do personagem), botões do
// vermelho abaixo do placar, nascimento dos dois mais pra
// dentro da arena, fora dos botões. Os dois vistos de
// cima de verdade: corpo encurtado pela câmera e o
// vermelho girado 180° igual aos botões dele, de costas
// pro lado dele igual ao azul. Bebê Stive e Cão Brian
// são o próprio desenho dos turnarounds que o dono
// aprovou ("é só coloca lá", "como base nada", "sem
// desenhar, só pegar o PNG e colocar lá"; do Cão:
// "coloca no jogo esse"): PNG recortado frente/costas/
// lado com fundo transparente como sprite direto na
// partida, só escala, pulinho/inclinação do passo e a
// arma do jogo na mão, sem redesenhar nada por cima.
// Prévia da tela do
// X1 Local e dos personagens pra aprovação do dono antes
// de publicar fora. Conta, rank, XP, dano, velocidade,
// músicas e gemido intactos; sem migração nova.
// b20270101-32 (dono viu o vídeo da partida: "parece que
// não tá segurando a arma", mão reta igual um pau; depois
// pediu a pose do escudo): Bebê Stive e Cão Brian agora
// seguram a arma de verdade em frente/lado/costas —
// cotovelos dobrados pra fora/baixo, uma mão agarrando o
// cabo e a outra a parte da frente, dedinhos por cima da
// arma, cano visível na direção da mira (de costas a
// pontinha aparece do lado da cabeça). Com o escudo
// ligado, a mão de apoio sai da arma e vai pra frente
// fazendo a parede (palma aberta, dedinhos espalhados e
// brilho azul saindo da palma pra parede) e a arma fica
// na outra mão; vale pros três personagens. A barrinha
// azul em cima do escudo saiu (dono: "tira isso do
// escudo, deixa sem"), sem mudar a vida/função dele.
// Botões mais transparentes de padrão (45% visível, era
// 70%; quem tava no padrão antigo cai no novo e quem
// escolheu no editor mantém a escolha), ainda legíveis.
// Prévia pra
// aprovação do dono antes de publicar fora. Conta, rank,
// XP, dano, velocidade, músicas e gemido intactos; sem
// migração nova.
// b20270101-33 (dono viu a prévia da -32: "braço ta
// estranho bugado"): braço refeito sem membro torto/
// solto/atravessando — o braço de cima é o do próprio
// desenho aprovado e só o antebraço curto e fino dobra
// da mãozinha do sprite até a mão agarrando a arma na
// arma, mão do tamanho da do desenho com dedinhos por
// cima do cabo. Arma sempre na frente do corpo, na
// direção exata da mira, com as duas mãos agarrando
// (cabo e parte da frente) em frente/lado/costas — de
// costas o antebraço de apoio passa atrás do corpo e
// só aparece saindo do lado até a arma. Escudo: mão de
// apoio na frente fazendo a parede, arma na outra mão. Corrigido
// também o ângulo da mira que passava de 180° girando e
// virava arma/braço pro lado errado. Prévia ampliada
// pra aprovação do dono antes de publicar fora. Conta,
// rank, XP, dano, velocidade, músicas e gemido intactos;
// sem migração nova. Nome "ESCUDO!" flutuante ao
// ativar o escudo removido a pedido do dono, efeito
// da parede mantido.
// b20270101-34 (dono mandou a referência do Bebê de
// lado segurando o fuzil e disse "assim"): arma colada
// no peito/rosto nos personagens — coronha encostada no
// ombro/bochecha, cano pra frente na mira, maior e rente
// ao corpo, com as duas mãos agarrando de verdade (cabo
// e guarda-mão, dedos enrolados por cima da arma). De
// costas ela fica apoiada no ombro com o cano aparecendo
// do lado da cabeça e as duas mãos visíveis na frente
// segurando; as mãos saem dos pontos de pegada da própria
// arma, então nunca flutuam nem descolam no coice. Vale
// Bebê, Cão e Soldado Humano, frente/lado/costas; escudo
// continua com a mão de apoio fazendo a parede. Prévia
// pra aprovação do dono antes de publicar fora. Conta,
// rank, XP, dano, velocidade, músicas e gemido intactos;
// sem migração nova.
// b20270101-35 (dono viu o vídeo da partida: "olha o
// braço pra baixo, nem tá segurando a arma"): o braço
// solto pra baixo era o bracinho pendurado do próprio
// sprite do Bebê/Cão, que continuava aparecendo do lado
// do corpo mesmo com o antebraço ligado na arma. Agora
// os braços pendurados do sprite são apagados na
// partida (sem mexer no arquivo do desenho aprovado) e
// os dois braços são desenhados dobrados pra frente
// agarrando a arma colada no peito — ombro no tronco,
// cotovelo dobrado pra fora, uma mão no cabo e a outra
// embaixo do guarda-mão, dedinhos por cima da arma —
// em frente/lado/costas, parado ou correndo, nos três
// personagens (Bebê, Cão e Soldado Humano). Saiu também
// a cápsula branca atrás da arma, que fazia ela parecer
// um pau solto. Escudo continua com a mão de apoio
// fazendo a parede e a arma na outra mão. Prévia
// ampliada frente/lado/costas pra aprovação do dono
// antes de publicar fora. Conta, rank, XP, dano,
// velocidade, músicas e gemido intactos; sem migração
// nova.
// b20270101-36 (dono viu a prévia da -35: "só os braços
// que está muito grande, tá estranho"): braços e mãos
// bem menores, proporcionais ao corpinho — braço de cima
// e antebraço afinados, cotovelo mais colado no corpo,
// palma/dedinhos/polegar encolhidos e mão do escudo
// menor, só no Bebê Stive e no Cão Brian (o Soldado
// Humano tá certinho, dono: não mexe), frente/lado/
// costas. As mãos continuam nos
// mesmos pontos de pegada da arma, agarrando igual.
// Prévia ampliada pra aprovação do dono antes de
// publicar fora. Conta, rank, XP, dano, velocidade,
// músicas e gemido intactos; sem migração nova.
// b20270101-37 (dono viu a prévia da -36 e marcou só a
// vista de costas: "só aqui que tá bugado", e o Cão
// igual): corrigida SÓ a vista de costas do Bebê Stive
// e do Cão Brian — a arma sai do meio da nuca/costas e
// fica apoiada no ombro, com o cano subindo ao lado da
// cabeça sem cobrir ela; braços, arma e mãos são
// desenhados atrás do corpo (estão na frente dele),
// os braços vão pra frente, longe da câmera (dono:
// "braços virados pra lá, não aparecendo dobrados pra
// câmera; só pontinhas/mãos do lado"), então só
// aparecem as pontinhas dos antebraços saindo de trás
// do tronco e as mãozinhas pequenas agarrando o cabo
// e o guarda-mão dos lados.
// Palma do escudo de costas sobe ao lado da cabeça, sem
// ficar pintada na nuca. Frente, lado e o Soldado
// Humano (certinho, dono) sem mexer. Prévia ampliada
// das costas dos dois pra aprovação do dono antes de
// publicar fora. Conta, rank, XP, dano, velocidade,
// músicas e gemido intactos; sem migração nova.
// b20270101-38 (dono aprovou as costas da -37: "tá bom,
// só faltou o pé andando"): pé andando nos três — as
// perninhas do Bebê Stive e do Cão Brian são recortadas
// do próprio desenho aprovado e alternam ao correr (um
// pé apoia embaixo empurrando o chão, o outro levanta
// mostrando a sola; de lado as duas abrem pra frente/
// trás, a de trás um tom mais escura), parado ficam
// exatamente no lugar do desenho. Soldado Humano com o
// passo de lado mais aberto e o pé levantando mais alto.
// O passo acompanha o deslocamento (fase pela distância
// andada, ciclo um pouco mais longo): sem deslizar igual
// estátua e sem ficar rápido demais. Prévia correndo
// frente/lado/costas dos três pra aprovação do dono
// antes de publicar fora. Conta, rank, XP, dano,
// velocidade, músicas e gemido intactos; sem migração
// nova.
// b20270101-39 (dono: "Tira esse personagem ai, soldado
// Humano"): Soldado Humano removido do jogo — sai da tela
// Personagens, dos bots e do Duo, e quem tava com ele
// equipado (ou vem de celular antigo no online) cai pro
// Cão Brian, sem mexer em conta, patente, pontos nem XP.
// Ficam só Cão Brian (de entrada, RARA na Platina) e Bebê
// Stive (ÉPICA no Diamante). No X1 Local os dois lados
// nunca ficam com o mesmo personagem. Sem migração nova.
// b20270101-40 (dono mandou print do X1 Local: "bugou foi
// tudo", botões gigantes/ovais cobrindo a tela): X1 Local
// com conjunto compacto fixo nos cantos de cada ponta,
// círculos normais menores e iguais pros dois, sem o
// layout/tamanho salvo do editor de botões (feito pra um
// jogador só) espelhado pro outro lado, nenhum botão atrás
// do placar, em cima de outro botão ou do personagem, e
// rótulos dentro/ao lado sem cair na borda. A marcação da
// base no X1 Local encolheu — era a elipse gigante por trás
// dos botões. Outros modos, conta, rank, músicas e gemido
// intactos; sem migração nova. Prévia do X1 Local pra
// aprovação do dono antes de publicar fora.
// b20270101-41 (dono: "Deixa os personagens menor" +
// melhorar qualidade gráfica/personagens nítidos sem
// pesar): Cão Brian e Bebê Stive ~20% menores na partida
// em todos os modos — corpo, perninhas andando, braços,
// arma, sombra, anel da base e barrinha de vida encolhem
// juntos; área de acerto, dano, velocidade, escudo, conta,
// rank e XP intactos, e a tela Personagens não muda.
// Nitidez sem pesar: o sprite aprovado (420px) é
// pré-reduzido em degraus uma vez só e fica em cache perto
// do tamanho da tela, em vez de encolher de qualquer jeito
// a cada quadro (borda firme, sem tremer, menos memória);
// brilho da arma entrou no alívio adaptativo.
// Sem migração nova.
// Desempenho no celular fraco (mesma b20270101-41, dono:
// "desempenho muito ruim, FPS estável sem perder
// qualidade visual principal"): a adaptativa percebe e
// alivia bem mais rápido (~1s, vários degraus de uma vez
// quando tá feio), o alívio fica lembrado no aparelho por
// modo gráfico/tela pra próxima partida já nascer estável
// (qualidade principal — resolução, arena e personagem
// nítido — continua, quem sai primeiro é efeito), perninha
// recortada desenhando ~10x menos pixel, nome do HUD
// medido uma vez só, rótulo de botão sem sombra borrada,
// luz do personagem em sprite cacheado e teto de
// subpassos pra queda de FPS não virar espiral.
// Prévia da partida pra aprovação do dono antes de
// publicar fora.
// b20270101-42 (dono vendo a prévia da b41: "Deixa o botão
// na posição que tava" / "botões muito juntos, voltar
// posição que tava mais separados"): botões da partida bem
// mais espalhados em todos os modos — escudo bem acima do
// tiro, granada na diagonal longe e cura à esquerda do
// tiro, com respiro entre círculos e rótulos; no X1 Local
// os dois conjuntos também afastaram, e layout salvo antigo
// com botões colados é afastado na partida (desenho e toque
// na mesma posição). Tamanho dos botões, personagens
// menores, qualidade, desempenho, conta, rank, músicas e
// gemido intactos; sem migração nova. Prévia pra aprovação
// do dono antes de publicar fora.
const GAME_VERSION = "v1.0";
// código interno do build, discreto no rodapé da entrada:
// prova qual versão o celular tá rodando (a mostrada
// continua v1.0). Tem que bater com o buildInfo do servidor
// — se o rodapé não mostra este código, o link ainda tá na
// versão antiga. Ver BUILD_MARKER em server/src/actions.ts.
// b20270101-43 (dono: "Coloca" o Alien cinza, e depois
// Tung Tung sem taco/escudo, Homer, Peter, Rei Julien,
// Pinguim, Bob Esponja, Pica-Pau, Bart, Lisa, Marge, Kick,
// Mike, Coragem, Patolino, Tom, Jerry e Gato de Botas; "colocar sombra
// embaixo personagens todos"; "prévia todos"): 18
// personagens novos COMUM liberados desde o começo, com
// frente/lado/costas dos turnarounds que ele mandou,
// braços segurando a arma equipada e sombra de contato
// embaixo de todos na partida. Cão Brian (RARA, Platina) e
// Bebê Stive (ÉPICA, Diamante) como estavam; botões
// separados, desempenho, conta, rank, músicas e gemido
// intactos. Prévia pra aprovação do dono antes de
// publicar fora.
// b20270101-44 (dono: "Remover o pinging l [Pinguim], o
// bob esponja, Bart, o pica pau, marge, lisa"): os seis
// saem da tela Personagens, da escolha do bot, do Duo, do
// sorteio dos bots e da partida (sprites e cartões fora do
// jogo); quem tinha um deles equipado cai pra um dos que
// ficaram, sem mexer em conta, patente, pontos nem XP.
// Ficam 14 personagens. Na mesma build, correção do
// print do dono ("tá bugado não tá aparecendo o
// personagem"): sprite bem maior na partida com contorno
// escuro separando do chão, barra de vida acompanhando e
// trava pra sprite ainda não decodificado nunca guardar
// desenho em branco no cache — todos aparecem, corpo e
// não só sombra/arma. Prévia pra aprovação do dono antes
// de publicar fora.
// b20270101-45 (dono: "Remover o tom e jerry", "Remover
// também Gato de Botas e Patolino", "Remover também
// Mike" e por fim "Apagar Tom Jerry sim. Ajeitar Kick
// Coragem. Remover Gato Patolino Mike Tom Jerry"): os
// cinco saem da tela Personagens, da escolha do bot, do
// Duo, do sorteio dos bots e da partida (sprites e
// cartões fora do jogo). Quem tinha um dos removidos
// equipado cai pra um dos que ficaram, sem mexer em
// conta, patente, pontos nem XP. Ficam 9 personagens.
// Kick e Coragem ajeitados aparecendo na partida (ver
// game.ts). Prévia pra aprovação do dono antes de
// publicar fora.
// b20270101-46 (dono: "Ajeita o coragem"): o desenho do
// Coragem na partida foi refeito — de frente o corpo era
// uma bola rosa sem contorno tampando boca e pernas, de
// lado tinha um buraco retangular cortando peito e
// barriga e de costas sobrava um pedaço de braço/arma.
// Agora frente/lado/costas mostram o cachorro rosa
// inteiro, com contorno, barriguinha, mancha preta e
// perninhas, segurando a arma equipada igual aos outros.
// Prévia pra aprovação do dono antes de publicar fora.
// b20270101-47 (dono com print: Coragem ainda bugado,
// bola rosa na partida): a trava de decodificação do
// sprite não segura mais pra sempre no celular fraco
// (abre pelo load/prazo e tenta de novo se o arquivo
// falhar; a trava de pixel continua barrando desenho
// pela metade) e o desenho reserva do Coragem virou o
// Coragem de verdade (orelhas, olhões, nariz marrom,
// sorriso de dentes, mancha preta e pezinhos rosa).
// Prévia pra aprovação do dono antes de publicar fora.
// b20270101-48 (dono com print: na partida o Coragem
// ainda era bola rosa sem rosto; no print bom ele aparece
// inteiro): os três desenhos do Coragem vão embutidos no
// código do jogo (data URI menor, decodifica rápido), sem
// depender de buscar arquivo separado nem de cache velho
// — entra na partida inteiro, igual ao print bom, junto
// da trava e do reserva da -47. Prévia pra aprovação do
// dono antes de publicar fora.
// b20270101-49 (dono aprovou as prévias do Coragem e do
// Cão Brian por cima da cabeça e pediu "faz assim em
// todos se eu não gosta deixa como tava"): os 9
// personagens na partida viram o topo da cabeça bem
// grande, orelhas/capacete/coroa pros lados, corpinho
// atrás, pezinhos alternando e arma na diagonal do lado
// da cabeça girando com a mira. Reversível pela chave
// TOP_HEAD_VIEW no game.ts: desligou, volta o desenho
// de antes exatamente como tava. Prévia pra aprovação
// do dono antes de publicar fora.
// b20270101-50 (dono viu a prévia e disse "(deixaCOMO
// TAVA)"): vista por cima da cabeça DESLIGADA — os 9
// personagens voltam exatamente como tavam na -48
// (sprite frente/lado/costas, Coragem inteiro). Nada
// mais muda: conta, patente, pontos e XP intactos.
// Prévia pra aprovação do dono antes de publicar fora.
// b20270101-51 (dono: "Tira o rei julie"): o Rei Julien
// sai da tela Personagens, da escolha do bot, do Duo, do
// sorteio dos bots e da partida (sprites e cartão fora do
// jogo). Quem tinha ele equipado cai pra um dos que
// ficaram, sem mexer em conta, patente, pontos nem XP.
// Ficam 8 personagens. Prévia pra aprovação do dono antes
// de publicar fora.
// b20270101-52 (dono: "Os personagens ta grande deixa
// menor"): os 8 personagens ~23% menores na partida
// (sprite de 1.3 pra 1.0), com sombra, anel e barrinha
// de vida encolhendo junto. Área de acerto, dano,
// velocidade, conta, patente, pontos e XP intactos.
// Prévia pra aprovação do dono antes de publicar fora.
// b20270101-53 (dono viu a prévia da -52 e pediu de novo:
// "Deixa meno"): os 8 personagens mais ~20% menores na
// partida (sprite de 1.0 pra 0.8), com sombra, anel e
// barrinha de vida encolhendo junto. Só o desenho muda:
// área de acerto, dano, velocidade, conta, patente,
// pontos e XP intactos. Dono viu a prévia, disse
// "Pronto" e mandou subir pro GitHub num commit só.
// b20270102-1 (dono aprovou a prévia da arena com os
// botões fora: "Deixa desse jeito mais não muda o
// estilo dos botões", depois "Coloca mais pra cima a
// arena"): nos modos de um jogador a arena sobe pra
// logo abaixo do placar, menor no meio, com a faixa de
// baixo só pros botões e o chão claro do tema em volta
// (areia clara na Base no Deserto, sem escuro
// atrapalhando). Estilo, tamanho e posição dos botões
// intactos; X1 Local e modo expandido como tavam.
// Conta, patente, pontos e XP intactos.
// b20270102-2 (dono viu a -1 e disse "Ficou muito
// pequeno", mandando a foto de referência: "Assim"): a
// arena fica larga igual à foto — quase de borda a
// borda, logo abaixo do placar, terminando a ~76% da
// altura, botões todos embaixo fora dela sobre o chão
// claro do tema; o conjunto padrão de botões encolhe
// junto em tela mais baixa pra caber na faixa (mesmo
// estilo). X1 Local e expandido como tavam. Conta,
// patente, pontos e XP intactos. Dono viu essa versão,
// disse "Eu quero essa versão" e mandou publicar no
// GitHub num commit só — sem a câmera inclinada que foi
// testada depois e descartada por ele ("Deixa esse como
// tava"); o 3D estilo Free Fire fica pra outro jogo.
const BUILD_MARKER = "b20270102-2";
type Leaderboard = ApiResponse<typeof api, "getLeaderboard">;
// ID do jogador + amigos: cartão público e listas vindas do
// servidor (nome, patente, nível sem XP, selo, foto)
type FriendsData = ApiResponse<typeof api, "getFriends">;
type FriendCard = FriendsData["friends"][number];
type FriendSearch = ApiResponse<typeof api, "searchPlayerById">;
// miniaturas dos cartões de arena embutidas como texto
// (data URI em arena-art.ts): a ferramenta de push pro
// GitHub só aceita arquivo de texto UTF-8, .webp binário
// não sobe — Ferro-Velho/Apocalipse são as imagens da v193
// e a Porto Pirata (v208) e a Base no Deserto são SVG em texto
import {
  arenaApocalipseImg,
  arenaFerroVelhoImg,
  arenaBaseMilitarImg,
  arenaPortoPirataImg,
} from "./arena-art";
import {
  Game,
  MATCH_EMOJIS, isSpriteCharacter, normalizeArenaId,
  playPointsCountSound,
  preloadMatchMusic,
  preloadMenuMusic,
  setMusic,
  setMusicUrls,
  startMenuMusicFromTap,
  unlockAudio,
  type ArenaId,
  type CharacterId,
  type Difficulty,
  type FpsCap,
  type NetEvent,
  type Phase,
  type GraphicsMode,
  type RewardTier,
  type SkinId,
  type WeaponId
} from "./game";
import {
  CONTROL_BASE_R,
  CONTROL_IDS,
  CONTROL_LABEL,
  CONTROL_SCALE_MAX,
  CONTROL_SCALE_MIN,
  CONTROLS_OPACITY_DEFAULT,
  CONTROLS_OPACITY_MAX,
  CONTROLS_OPACITY_MIN,
  clampControlsOpacity,
  clampSpot,
  defaultControlsLayout,
  loadControlsLayout,
  loadControlsOpacity,
  saveControlsLayout,
  saveControlsOpacity,
  type ControlId,
  type ControlsLayout,
} from "./layout";

type Screen = "menu" | "online" | "bot" | "local";
type MenuView =
  | "home"
  | "sala"
  | "bot"
  | "duo"
  | "local"
  | "online"
  | "ranking"
  | "friends"
  | "profile"
  | "characters"
  | "settings";

// UMA tela só no menu: Personagens. Soldado Bravo, Soldado
// Verde e todas as skins (gatinhos, Panda, Raposa Brava,
// Robô Neon, Ninja Yoru e Rei Dourado) moram na mesma
// grade, ordenados dos liberados/comuns até os lendários, e
// só UM visual fica equipado por vez — nada de "personagem
// equipado" + "skin equipada" ao mesmo tempo. Por dentro a
// perfil continua guardando o par personagem+skin de sempre
// (compatibilidade com o que já tava salvo e com o snapshot
// online): visual comum/animal/Ninja = o desenho no
// personagem com skin Padrão; Rei Dourado = skin Dourada.
// Desbloqueios por patente pra sempre ter uma meta no meio
// do caminho: soldados e gatinhos já vêm liberados, o Panda
// libera no Prata (1.400 ou 3 vitórias no online), a Raposa
// Brava no Ouro (1.725 ou 10 vitórias), o Robô Neon na
// Platina (2.225), o Bebê Stive e o Ninja Yoru no Diamante
// (2.900) e o Rei Dourado no Mestre (3.500); o Cão Brian é RARA e libera na
// Platina (2.225), igual ao Robô Neon (pedido do dono em 2027-01-01). Cada cartão leva o selo de
// raridade (COMUM cinza, RARA ciano, ÉPICA azul brilhante,
// LENDÁRIA dourado; os soldados ficam sem selo). É só tocar
// pra equipar: todos com a mesma vida, arma e escudo, só
// muda o desenho, e o adversário online vê o visual que tu
// equipou.
type VisualId =
  | "alien"
  | "tung-tung"
  | "homer"
  | "peter"
  | "kick"
  | "coragem"
  | "cao-brian"
  | "bebe-stive";
type VisualRarity = "COMUM" | "RARA" | "ÉPICA" | "LENDÁRIA";
interface Visual {
  id: VisualId;
  name: string;
  short: string;
  // descrição curtinha do cartão (no máximo 2 linhas)
  desc: string;
  // selo de raridade do cartão; null = sem selo (soldados)
  rarity: VisualRarity | null;
  // pontos pra liberar (começo da patente do cadeado);
  // 0 = já vem liberado. Os valores são os `min` de RANKS:
  // Prata 1.400 · Ouro 1.725 · Platina 2.225 ·
  // Diamante 2.900 · Mestre 3.500
  unlockPoints: number;
  unlockRank: string | null;
  // alternativa por vitórias no online (Panda 3, Raposa
  // 10): quem vence bastante libera antes da patente, e
  // vitória não se perde caindo de patente
  unlockWins: number | null;
  preview: CharacterId;
}
const VISUALS: Visual[] = [
  {
    id: "alien",
    name: "Alien",
    short: "Alien",
    desc: "Cinza de cabeça grandona e olhos caídos, liberado desde o começo.",
    rarity: "COMUM",
    unlockPoints: 0,
    unlockRank: null,
    unlockWins: null,
    preview: "alien",
  },
  {
    id: "tung-tung",
    name: "Tung Tung",
    short: "Tung",
    desc: "Tronco de madeira de olhos grandões, sem taco e sem escudo.",
    rarity: "COMUM",
    unlockPoints: 0,
    unlockRank: null,
    unlockWins: null,
    preview: "tung-tung",
  },
  {
    id: "homer",
    name: "Homer",
    short: "Homer",
    desc: "Amarelo de camisa branca e calça azul, pronto pra partida.",
    rarity: "COMUM",
    unlockPoints: 0,
    unlockRank: null,
    unlockWins: null,
    preview: "homer",
  },
  {
    id: "peter",
    name: "Peter",
    short: "Peter",
    desc: "Camisa branca, calça verde e óculos, pronto pra partida.",
    rarity: "COMUM",
    unlockPoints: 0,
    unlockRank: null,
    unlockWins: null,
    preview: "peter",
  },
  {
    id: "kick",
    name: "Kick",
    short: "Kick",
    desc: "Capacete branco de faixa vermelha e luvas amarelas.",
    rarity: "COMUM",
    unlockPoints: 0,
    unlockRank: null,
    unlockWins: null,
    preview: "kick",
  },
  {
    id: "coragem",
    name: "Coragem",
    short: "Coragem",
    desc: "Cachorro rosa de olhos grandões e focinho marrom.",
    rarity: "COMUM",
    unlockPoints: 0,
    unlockRank: null,
    unlockWins: null,
    preview: "coragem",
  },
  {
    id: "cao-brian",
    name: "Cão Brian",
    short: "Brian",
    desc: "Branquinho de nariz grandão, coleira vermelha e pistolinha preta.",
    rarity: "RARA",
    unlockPoints: 2225,
    unlockRank: "Platina",
    unlockWins: null,
    preview: "cao-brian",
  },
  {
    id: "bebe-stive",
    name: "Bebê Stive",
    short: "Stive",
    desc: "Bebê de cabeça grandona segurando o fuzil com os dois braços.",
    rarity: "ÉPICA",
    unlockPoints: 2900,
    unlockRank: "Diamante",
    unlockWins: null,
    preview: "bebe-stive",
  },
];
// visuais sorteados pros bots (sem o Ninja e o Rei
// Dourado, que são prêmio de patente alto; o bot mostra os
// outros pra dar vontade de liberar)
const BOT_LOOKS: CharacterId[] = ["alien", "tung-tung", "homer", "peter", "kick", "coragem", "cao-brian", "bebe-stive"];

function visualName(id: VisualId): string {
  return VISUALS.find((v) => v.id === id)?.name ?? "Cão Brian";
}

// desenho guardado nos ajustes do perfil: soldado, animal ou
// Ninja (o Rei Dourado mora na skin Dourada, não aqui).
// Perfil antiga com o Dourado salvo como personagem cai no
// Soldado Bravo, e o vermelho do X1 Local nunca fica com
// Ninja/Rei Dourado — são prêmio de patente do jogador.
function loadCharacter(which: "character" | "redCharacter"): CharacterId {
  const saved = settings[which];
  if (saved && isSpriteCharacter(saved)) return saved;
  // personagem removido (ou nenhum salvo): cai pra um dos
  // dois que ficaram — azul no Cão Brian, vermelho do X1
  // Local no Bebê Stive, pra os dois lados se distinguirem.
  // Conta, patente, pontos e XP não mudam: é só o desenho
  return which === "redCharacter" ? "bebe-stive" : "cao-brian";
}

// desenho que vale na partida a partir do guardado:
// "dourado" só existe como prévia do Rei Dourado; salvo
// como personagem, vira o Soldado Bravo. O Ninja vale como
// ele mesmo (com o Diamante ativo, pelo resolveLoadout).
function drawnCharacter(c: CharacterId): CharacterId {
  return isSpriteCharacter(c) ? c : "cao-brian";
}

// a skin guardada nos ajustes do perfil: só a Dourada do
// Mestre continua aqui — os outros visuais são o desenho do
// personagem. Aura antiga (neon/fogo/gelo/sombria, da lista
// que saiu) cai pra Padrão.
function loadSkin(): SkinId {
  return "padrao";
}

// o visual já liberou? Vale a patente (pontos) ou, no
// Panda e na Raposa, o número de vitórias no online
function visualUnlocked(v: Visual, points: number, wins: number): boolean {
  return (
    points >= v.unlockPoints ||
    (v.unlockWins !== null && wins >= v.unlockWins)
  );
}
function characterUnlocked(
  c: CharacterId,
  points: number,
  wins: number,
): boolean {
  const v = VISUALS.find((visual) => visual.preview === c);
  return v ? visualUnlocked(v, points, wins) : true;
}

// o visual que vale agora, já resolvendo o perfil antiga e
// os cadeados de patente — um visual só equipado: Panda só
// com 1.400+ (Prata) ou 3 vitórias, Raposa com 1.725+
// (Ouro) ou 10 vitórias, Robô Neon com 2.225+ (Platina),
// Ninja com 2.900+ (Diamante) e Rei Dourado com 3.500+
// (Mestre). Caiu abaixo da patente do visual salvo, volta
// pro Soldado Bravo até subir de novo, sem perder a escolha
// guardada no perfil. Perfil antiga com skin Dourada equipada
// por cima de outro desenho mantém o Rei Dourado enquanto
// estiver no Mestre.
function resolveLoadout(
  character: CharacterId,
  skin: SkinId,
  points: number,
  wins = 0,
): { character: CharacterId; skin: SkinId } {
  void skin;
  void wins;
  // só Cão Brian e Bebê Stive (b20270101-39: dono mandou
  // tirar o Soldado Humano): quem tinha ele — ou qualquer
  // outro removido — equipado cai pra um dos dois, sem
  // perder conta, patente nem XP. Desbloqueios como
  // estavam: Bebê Stive só com 2.900+ (Diamante) e Cão
  // Brian libera na Platina (2.225) na tela Personagens;
  // abaixo da Platina o Cão Brian é o personagem de
  // entrada, senão quem tá começando ficava sem
  // personagem nenhum pra jogar
  if (character === "bebe-stive" && points >= 2900) {
    return { character: "bebe-stive", skin: "padrao" };
  }
  // personagens novos (b20270101-43) liberados desde o
  // começo e o Cão Brian como personagem de entrada
  if (character !== "bebe-stive" && isSpriteCharacter(character)) {
    return { character, skin: "padrao" };
  }
  return {
    character: points >= 2900 ? "bebe-stive" : "cao-brian",
    skin: "padrao",
  };
}

// vermelho do X1 Local: nunca o mesmo personagem do azul
// (com só dois personagens, quem tá começando caía nos
// dois de Cão Brian e os lados se confundiam) — se o
// resolvido do vermelho for igual ao do azul, entra o
// outro dos dois, só nesse modo amistoso
function resolveRedCharacter(
  redCharacter: CharacterId,
  points: number,
  wins: number,
  blueCharacter: CharacterId,
): CharacterId {
  const red = resolveLoadout(redCharacter, "padrao", points, wins).character;
  if (red !== blueCharacter) return red;
  // igual ao azul: entra o Alien (liberado desde o começo),
  // ou o Cão Brian se o azul já for o Alien
  return blueCharacter === "alien" ? "cao-brian" : "alien";
}

interface RoomInfo {
  code: string;
  slot: 0 | 1;
  // arena da 1ª rodada da sala (quem criou escolheu; depois muda a
  // cada rodada, rodando pelas 4); salas salvas antigas não têm
  arena?: ArenaId;
  // veio da busca de partida: os dois já estão dentro, contagem andando
  matched?: boolean;
}

const ARENA_LABEL: Record<ArenaId, string> = {
  classica: "Base no Deserto",
  "ferro-velho": "Ferro-Velho",
  "pos-apocalipse": "Pós-Apocalipse",
  "porto-pirata": "Porto Pirata",
};

// o menu muda de cor conforme o mapa escolhido: base tática
// escura fixa, só a cor de destaque, o brilho do fundo e o
// degradê do botão JOGAR trocam com a arena
const ARENA_THEME: Record<
  ArenaId,
  { accent: string; playA: string; playB: string }
> = {
  // degradê do JOGAR um tom mais escuro que o destaque da
  // arena, pro texto branco ficar legível no botão inteiro
  // (o verde claro do Apocalipse lavava o "JOGAR")
  // Base no Deserto: destaque oliva/khaki, JOGAR verde militar
  classica: { accent: "#b7c26a", playA: "#6b7c2e", playB: "#44551f" },
  "ferro-velho": { accent: "#fb923c", playA: "#d97706", playB: "#b91c1c" },
  "pos-apocalipse": { accent: "#a3e635", playA: "#65a30d", playB: "#047857" },
  // Porto Pirata: destaque dourado, JOGAR azul do mar
  "porto-pirata": { accent: "#f5c04e", playA: "#0369a1", playB: "#1e3a8a" },
};

// Ranqueada Contra Bot: contagem de 10s e entra direto contra a IA
// no nível da patente do modo bot (nome brasileiro, sem
// "BOT"). Ranqueada Online: procura pessoa real por 20s; se
// não achar, mostra "Adversário não encontrado" — nunca cai
// pra IA. Cancelar qualquer busca não perde pontos (a
// partida só é registrada quando entra de verdade).
const RANKED_BOT_COUNTDOWN_MS = 10_000;
const RANKED_ONLINE_SEARCH_MS = 20_000;
type RankedKind = "online" | "bot";

// Pontos de rank estilo Free Fire, guardados no servidor: jogador
// começa com 1.000 pontos (Bronze I). SÓ a busca online conta
// rank — venceu ganha pontos, perdeu perde (nunca abaixo de
// 1.000), e sair/abandonar a partida da busca no meio (contra
// jogador real ou contra o Bot que caiu da busca, inclusive
// fechando o jogo) perde os pontos de derrota da patente, com
// aviso na confirmação de sair. Treino contra o robô, mesmo
// celular e sala por código são amistosos: não ganham nem
// perdem pontos/patente, nem saindo no meio.
const START_POINTS = 1000;
// partida é primeiro a 4 rodadas (mesmo WIN_SCORE do servidor e
// do game.ts): placar 4 já decidiu — sair/fechar depois disso
// conta o resultado, nunca abandono
const WIN_SCORE = 4;

// conversão dos troféus antigos pra pontos, sem rebaixar ninguém:
// cada limite antigo de patente vira o começo da mesma patente
// nova (0→1.000 Bronze, 2→1.400 Prata, 5→1.725 Ouro,
// 10→2.225 Platina, 20→2.900 Diamante, 35→3.500 Mestre) e o
// meio do caminho interpola dentro da faixa
const OLD_TROPHY_LIMITS: [number, number][] = [
  [0, 1000],
  [2, 1400],
  [5, 1725],
  [10, 2225],
  [20, 2900],
  [35, 3500],
];
function pointsFromOldTrophies(trophies: number): number {
  const t = Math.max(0, Math.floor(trophies));
  for (let i = 0; i < OLD_TROPHY_LIMITS.length - 1; i++) {
    const [t0, p0] = OLD_TROPHY_LIMITS[i] ?? [0, START_POINTS];
    const [t1, p1] = OLD_TROPHY_LIMITS[i + 1] ?? [t0, p0];
    if (t < t1) return Math.floor(p0 + ((t - t0) / (t1 - t0)) * (p1 - p0));
  }
  return 3500 + (t - 35) * 20;
}
// total vindo de qualquer lugar (aparelho, perfil, ranking):
// abaixo de 1.000 só pode ser troféu antigo, então converte;
// pontos de verdade nunca ficam abaixo de 1.000
function normalizePoints(value: number): number {
  if (!Number.isFinite(value)) return START_POINTS;
  const v = Math.floor(value);
  return v >= START_POINTS ? v : pointsFromOldTrophies(v);
}
function loadPoints(): number {
  if (savedGame.points !== null) return normalizePoints(savedGame.points);
  savedGame.points = START_POINTS;
  return START_POINTS;
}
function fmtPoints(points: number): string {
  return Math.floor(points).toLocaleString("pt-BR");
}

// Nível do perfil: sai do XP guardado no servidor (vitória na
// ranqueada +120 de XP, derrota jogada até o fim +50; abandonar
// não rende). XP só sobe — perder ponto derruba a patente, mas
// nunca o nível. Cada nível pede um pouco mais que o anterior:
// do 1 pro 2 são 100 de XP, depois +20 por nível.
function profileLevel(rawXp: number) {
  const xp = Math.max(0, Math.floor(rawXp) || 0);
  let level = 1;
  let floor = 0;
  let need = 100;
  while (xp >= floor + need) {
    floor += need;
    level += 1;
    need = 100 + (level - 1) * 20;
  }
  return { level, xp, into: xp - floor, need, toNext: floor + need - xp };
}
function loadXp(): number {
  if (savedGame.xp !== null) return Math.max(0, Math.floor(savedGame.xp) || 0);
  // primeira abertura com nível do perfil: o servidor converteu
  // os pontos acima dos 1.000 em XP, então estima igual até o
  // primeiro sync trazer o XP de verdade
  return Math.max(0, loadPoints() - START_POINTS);
}

// Histórico do online (Ranqueada BR) pro perfil: vitórias e
// derrotas guardadas no servidor (abandono conta como derrota;
// treino, X1 Local e sala por código não contam). Aqui fica só
// o cache pra mostrar de cara ao abrir — o servidor manda no
// sync e no fim de cada partida. Partidas jogadas = soma.
function loadRecordCount(which: "wins" | "losses"): number {
  const saved = savedGame[which];
  return saved !== null ? Math.max(0, Math.floor(saved) || 0) : 0;
}

// País do perfil: escolhido pelo jogador na tela do perfil
// (padrão Brasil, da Ranqueada BR), salvo no perfil no servidor
// com a bandeira do lado do nome. Mesma lista do servidor
// (COUNTRY_CODES em server/src/actions.ts).
const COUNTRIES: [string, string][] = [
  ["BR", "Brasil"], ["PT", "Portugal"], ["AO", "Angola"],
  ["MZ", "Moçambique"], ["CV", "Cabo Verde"], ["GW", "Guiné-Bissau"],
  ["ST", "São Tomé e Príncipe"], ["TL", "Timor-Leste"],
  ["AR", "Argentina"], ["BO", "Bolívia"], ["CL", "Chile"],
  ["CO", "Colômbia"], ["CR", "Costa Rica"], ["CU", "Cuba"],
  ["DO", "República Dominicana"], ["EC", "Equador"],
  ["SV", "El Salvador"], ["GT", "Guatemala"], ["HN", "Honduras"],
  ["MX", "México"], ["NI", "Nicarágua"], ["PA", "Panamá"],
  ["PY", "Paraguai"], ["PE", "Peru"], ["PR", "Porto Rico"],
  ["UY", "Uruguai"], ["VE", "Venezuela"],
  ["ES", "Espanha"], ["US", "Estados Unidos"], ["CA", "Canadá"],
  ["FR", "França"], ["DE", "Alemanha"], ["IT", "Itália"],
  ["GB", "Reino Unido"], ["IE", "Irlanda"], ["NL", "Holanda"],
  ["BE", "Bélgica"], ["CH", "Suíça"], ["AT", "Áustria"],
  ["SE", "Suécia"], ["NO", "Noruega"], ["DK", "Dinamarca"],
  ["FI", "Finlândia"], ["PL", "Polônia"], ["RU", "Rússia"],
  ["UA", "Ucrânia"], ["TR", "Turquia"],
  ["JP", "Japão"], ["KR", "Coreia do Sul"], ["CN", "China"],
  ["IN", "Índia"], ["AU", "Austrália"], ["NZ", "Nova Zelândia"],
  ["ZA", "África do Sul"], ["NG", "Nigéria"], ["EG", "Egito"],
  ["MA", "Marrocos"], ["DZ", "Argélia"], ["TN", "Tunísia"],
  ["IL", "Israel"], ["AE", "Emirados Árabes"],
  ["SA", "Arábia Saudita"], ["QA", "Catar"], ["KW", "Kuwait"],
];
function countryName(code: string): string {
  return COUNTRIES.find(([c]) => c === code)?.[1] ?? "Brasil";
}
function countryFlag(code: string): string {
  const c = COUNTRIES.some(([x]) => x === code) ? code : "BR";
  return String.fromCodePoint(
    ...[...c].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65),
  );
}
function loadCountry(): string {
  const saved = savedGame.country ?? "";
  return COUNTRIES.some(([c]) => c === saved) ? saved : "BR";
}

// Patentes e divisões estilo Free Fire (mesmos limites no
// servidor, que monta o ranking global):
// Bronze I–III 1.000–1.399 (III a partir de 1.300) ·
// Prata I–III 1.400–1.724 · Ouro I–IV 1.725–2.224 ·
// Platina I–V 2.225–2.899 · Diamante I–V 2.900–3.499 ·
// Mestre 3.500+.
// Ganho/perda por partida: nas patentes baixas ganha muito e
// perde pouco (sobe em poucas partidas, sem ficar chato); nas
// altas aperta — vitória vale menos e derrota custa mais.
const RANKS = [
  {
    name: "Bronze", emoji: "🥉", color: "#e8a06a", ink: "#9a4a12", min: 1000, win: 100, loss: 10,
    divisions: [{ label: "I", min: 1000 }, { label: "II", min: 1150 }, { label: "III", min: 1300 }],
  },
  {
    name: "Prata", emoji: "🥈", color: "#d7dee8", ink: "#4b5f78", min: 1400, win: 85, loss: 15,
    divisions: [{ label: "I", min: 1400 }, { label: "II", min: 1508 }, { label: "III", min: 1616 }],
  },
  {
    name: "Ouro", emoji: "🥇", color: "#facc15", ink: "#8a5a00", min: 1725, win: 70, loss: 20,
    divisions: [
      { label: "I", min: 1725 }, { label: "II", min: 1850 },
      { label: "III", min: 1975 }, { label: "IV", min: 2100 },
    ],
  },
  {
    name: "Platina", emoji: "💠", color: "#5eead4", ink: "#0b6e63", min: 2225, win: 45, loss: 25,
    divisions: [
      { label: "I", min: 2225 }, { label: "II", min: 2360 }, { label: "III", min: 2495 },
      { label: "IV", min: 2630 }, { label: "V", min: 2765 },
    ],
  },
  {
    name: "Diamante", emoji: "💎", color: "#7dd3fc", ink: "#026aa2", min: 2900, win: 30, loss: 25,
    divisions: [
      { label: "I", min: 2900 }, { label: "II", min: 3020 }, { label: "III", min: 3140 },
      { label: "IV", min: 3260 }, { label: "V", min: 3380 },
    ],
  },
  {
    name: "Mestre", emoji: "👑", color: "#c084fc", ink: "#7e22ce", min: 3500, win: 20, loss: 25,
    divisions: [{ label: "", min: 3500 }],
  },
] as const;

// dificuldade do bot quando a busca online não acha pessoa e cai
// contra ele, conforme a patente do jogador: Bronze, Prata e
// Ouro no fácil de verdade (pedido do dono: "Fácil não meio
// termo"), Platina no normal, Diamante e Mestre no difícil. No
// fácil ele é mais lento e previsível que no normal, mas o
// tiro acerta e dá dano de verdade em quem ficar exposto — sem
// enfraquecimento escondido por cima do nível (robotSkill 1).
function fallbackBotDifficulty(points: number): Difficulty {
  const rank = rankOf(points).name;
  if (rank === "Bronze" || rank === "Prata" || rank === "Ouro") return "facil";
  return rank === "Diamante" || rank === "Mestre" ? "dificil" : "normal";
}

// nome do adversário IA da partida: cada partida ele entra com
// um nome brasileiro de jogador, sem "BOT" no nome — apelido
// tipo "rico" ou "biel07". Aparece na barrinha, no anúncio do
// round e na tela final. Nunca repete o nome da partida
// anterior nem usa nome de perfil.
const BOT_NICKNAMES = [
  "rico", "biel", "duda", "gabi", "leozin", "luan", "rafa", "vini",
  "caio", "gui", "bruno", "diego", "igor", "kaio", "davi", "murilo",
  "renan", "cleiton", "felipe", "lucas", "pedro", "joao", "arthur",
  "miguel", "samuel", "caique", "thiago", "gabriel", "matheus",
  "gustavo", "eduardo", "fernando", "rodrigo", "andre", "marcos",
  "paulo", "carlos", "jose", "antonio", "francisco", "raimundo",
  "sebastiao", "jorge", "luiz", "ricardo", "fabio", "alexandre",
  "marcelo", "daniel", "rafael", "vinicius", "leonardo", "guilherme",
  "caue", "enzo", "bernardo", "lorenzo", "isaac", "benjamin",
  "rico07", "biel07", "rafa10", "vini07", "leozinho", "rafinha",
  "vinizin", "guizin", "bruninho", "dudinha", "gabizinha",
  "thiaguinho", "matheuzin", "gustavinho", "pedrinho", "luquinhas",
] as const;
let lastBotName = "";
function randomBotName(): string {
  for (let attempt = 0; attempt < 12; attempt++) {
    const name =
      BOT_NICKNAMES[Math.floor(Math.random() * BOT_NICKNAMES.length)] ??
      "rico";
    if (name !== lastBotName) {
      lastBotName = name;
      return name;
    }
  }
  lastBotName = "rico";
  return "rico";
}

function rankOf(rawPoints: number) {
  const points = normalizePoints(rawPoints);
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) {
    if (points >= (RANKS[i]?.min ?? START_POINTS)) idx = i;
  }
  const rank = RANKS[idx] ?? RANKS[0];
  let divIdx = 0;
  for (let i = 0; i < rank.divisions.length; i++) {
    if (points >= (rank.divisions[i]?.min ?? rank.min)) divIdx = i;
  }
  const division = rank.divisions[divIdx] ?? rank.divisions[0];
  const nextRank = RANKS[idx + 1] ?? null;
  const nextDivision = rank.divisions[divIdx + 1] ?? null;
  // próximo degrau: a próxima divisão, ou a próxima patente
  const nextLabel = nextDivision
    ? `${rank.name} ${nextDivision.label}`
    : nextRank
      ? `${nextRank.name}${nextRank.divisions[0]?.label ? ` ${nextRank.divisions[0].label}` : ""}`
      : null;
  const nextMin = nextDivision?.min ?? nextRank?.min ?? null;
  // degrau global (divisões de todas as patentes em ordem), pra
  // saber se subiu/caiu de divisão ou de patente
  const level =
    RANKS.slice(0, idx).reduce((sum, r) => sum + r.divisions.length, 0) + divIdx;
  return {
    ...rank,
    points,
    division: division?.label ?? "",
    label: division?.label ? `${rank.name} ${division.label}` : rank.name,
    divisionMin: division?.min ?? rank.min,
    next: nextRank,
    nextLabel,
    nextMin,
    toNext: nextMin !== null ? nextMin - points : 0,
    level,
    tier: idx,
    divIdx,
  };
}

// prêmio de patente visível na partida: Diamante (2.900+) ganha
// arma azul brilhante; Mestre (3.500+) ganha personagem bem
// dourado e brilhando forte, com halo dourado, coroa + arma
// dourada e também o banner vermelho de fogo do Mestre — pra
// todo mundo, sem exceção. Vale enquanto estiver
// na patente ou acima — caiu abaixo, o prêmio some até subir
// de novo.
function rewardForPoints(points: number): RewardTier {
  const total = normalizePoints(points);
  return total >= 3500 ? 2 : total >= 2900 ? 1 : 0;
}

const RANK_REWARDS: Record<string, { icon: string; title: string; desc: string }> = {
  Platina: {
    icon: "🐶",
    title: "Prêmio Platina: Cão Brian",
    desc: "Tu libera o Cão Brian (raridade RARA) pra equipar em Personagens, no menu.",
  },
  Diamante: {
    icon: "💎",
    title: "Prêmio Diamante: Bebê Stive + arma azul brilhante",
    desc: "Tu libera o Bebê Stive pra equipar em Personagens, e tua arma e teus tiros ficam azuis brilhando na partida.",
  },
  Mestre: {
    icon: "👑",
    title: "Prêmio Mestre: banner vermelho + arma dourada",
    desc: "Teu banner vira o banner vermelho de fogo do Mestre, no menu, no Top Regional e na tela final, e tua arma fica dourada na partida. É o prêmio máximo do jogo.",
  },
};

// Emblemas das patentes em estilo estandarte, igual à
// referência que o dono mandou (desenho próprio do Bravo
// Strike, sem copiar o asset de outro jogo): cada patente é
// uma bandeirinha pendurada numa barrinha — Bronze é a placa
// marrom retangular com faixa diagonal branca, Prata é o
// estandarte prateado com divisas pra baixo, Ouro dourado com
// losango branco no centro marrom, Platina lilás e Diamante
// roxo/magenta com estrela branca (Diamante com pontinhas de
// coroa em cima) e Mestre é o brasão angular vermelho/preto
// com a águia branca de asas abertas.
const RANK_PALETTES = {
  Bronze: { light: "#ffd9b0", main: "#e08a4c", dark: "#8a4b1f", deep: "#3a2110", accent: "#fff1e0" },
  Prata: { light: "#ffffff", main: "#c3cedd", dark: "#7c8aa0", deep: "#232c3d", accent: "#eef4ff" },
  Ouro: { light: "#fff3b0", main: "#f5c518", dark: "#b8860b", deep: "#3d2c04", accent: "#fffbe6" },
  Platina: { light: "#ccfff5", main: "#2dd4bf", dark: "#0f766e", deep: "#042f2b", accent: "#ecfffb" },
  Diamante: { light: "#e0f7ff", main: "#38bdf8", dark: "#0369a1", deep: "#082f49", accent: "#ffffff" },
  Mestre: { light: "#f3e8ff", main: "#a855f7", dark: "#6d28d9", deep: "#2e1065", accent: "#facc15" },
} as const;

type RankName = keyof typeof RANK_PALETTES;

// cores próprias de cada emblema (a cor da fita do banner
// continua sendo a de RANK_PALETTES/BANNER_PALETTES)
const EMBLEM_COLORS: Record<
  RankName,
  { light: string; main: string; dark: string; panel: string; symbol: string }
> = {
  Bronze: { light: "#c97b3f", main: "#9a5526", dark: "#5f3413", panel: "#7c421c", symbol: "#ffffff" },
  Prata: { light: "#ffffff", main: "#c9d4e2", dark: "#64748f", panel: "#aebfd2", symbol: "#ffffff" },
  Ouro: { light: "#ffd34d", main: "#f59e0b", dark: "#b45309", panel: "#5b3413", symbol: "#ffffff" },
  Platina: { light: "#ddd6fe", main: "#a78bfa", dark: "#6d28d9", panel: "#4a2c14", symbol: "#ffffff" },
  Diamante: { light: "#f0abfc", main: "#c026d3", dark: "#701a75", panel: "#4a044e", symbol: "#ffffff" },
  Mestre: { light: "#fb923c", main: "#dc2626", dark: "#450a0a", panel: "#1c0a0a", symbol: "#ffffff" },
};

function RankEmblem({
  name,
  className = "",
  pips = 0,
}: {
  name: string;
  className?: string;
  pips?: number;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const rankName = (name in RANK_PALETTES ? name : "Bronze") as RankName;
  const col = EMBLEM_COLORS[rankName];
  const tier = RANKS.findIndex((r) => r.name === rankName);
  const bodyId = `re-body-${uid}`;
  const star = (cx: number, cy: number, r: number) => {
    const pts: string[] = [];
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.45;
      const ang = (Math.PI / 5) * i - Math.PI / 2;
      pts.push(`${(cx + rad * Math.cos(ang)).toFixed(1)},${(cy + rad * Math.sin(ang)).toFixed(1)}`);
    }
    return pts.join(" ");
  };
  const sparkle = (cx: number, cy: number, r: number) =>
    `M${cx} ${cy - r} L${cx + r * 0.28} ${cy - r * 0.28} L${cx + r} ${cy} L${cx + r * 0.28} ${cy + r * 0.28} L${cx} ${cy + r} L${cx - r * 0.28} ${cy + r * 0.28} L${cx - r} ${cy} L${cx - r * 0.28} ${cy - r * 0.28} Z`;
  // estandarte pontudo (Prata a Diamante): barrinha em cima,
  // corpo com dobra escura nas laterais e painel no centro
  const pennant = (
    <>
      <rect x="9" y="5" width="46" height="6" rx="2" fill={col.dark} />
      <rect x="9" y="5" width="46" height="2.4" rx="1.2" fill={col.light} opacity="0.8" />
      <path
        d="M13 11 H51 V40 L32 59 L13 40 Z"
        fill={`url(#${bodyId})`}
        stroke={col.dark}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M13 11 H19 V44 L13 40 Z" fill={col.dark} opacity="0.55" />
      <path d="M51 11 H45 V44 L51 40 Z" fill={col.dark} opacity="0.55" />
      <path d="M20 14 H44 V38.5 L32 52 L20 38.5 Z" fill={col.panel} />
    </>
  );
  return (
    <span className={`rank-emblem ${className}`} aria-hidden="true">
      <svg viewBox="0 0 64 64" focusable="false">
        <defs>
          <linearGradient id={bodyId} x1="0" y1="0" x2="0.5" y2="1">
            <stop offset="0%" stopColor={col.light} />
            <stop offset="45%" stopColor={col.main} />
            <stop offset="100%" stopColor={col.dark} />
          </linearGradient>
        </defs>
        {tier === 0 && (
          <g strokeLinejoin="round">
            {/* placa marrom retangular com colunas laterais */}
            <rect x="12" y="6" width="40" height="52" fill={`url(#${bodyId})`} stroke={col.dark} strokeWidth="1.8" />
            <rect x="12" y="6" width="7" height="52" fill={col.dark} opacity="0.65" />
            <rect x="45" y="6" width="7" height="52" fill={col.dark} opacity="0.65" />
            <rect x="19" y="6" width="26" height="52" fill={col.panel} opacity="0.55" />
            {/* faixa diagonal branca subindo */}
            <polygon points="21,44 43,27 43,36 21,53" fill={col.symbol} />
            {/* rebites vermelhos nos cantos de cima */}
            <rect x="14" y="9" width="4" height="4" fill="#b91c1c" />
            <rect x="46" y="9" width="4" height="4" fill="#b91c1c" />
          </g>
        )}
        {tier >= 1 && tier <= 4 && pennant}
        {tier === 1 && (
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            {/* divisas prateadas apontando pra baixo */}
            <polyline points="23,24 32,32 41,24" stroke={col.symbol} strokeWidth="6" />
            <polyline points="23,35 32,43 41,35" stroke="#2f3d55" strokeWidth="6" />
          </g>
        )}
        {tier === 2 && (
          <g>
            {/* losango branco no centro marrom */}
            <polygon points="32,22 41,32 32,42 23,32" fill={col.symbol} stroke={col.dark} strokeWidth="1.2" strokeLinejoin="round" />
            <circle cx="15" cy="8" r="1.6" fill={col.light} />
            <circle cx="49" cy="8" r="1.6" fill={col.light} />
          </g>
        )}
        {tier === 3 && (
          <polygon points={star(32, 30, 10.5)} fill={col.symbol} stroke={col.dark} strokeWidth="1.2" strokeLinejoin="round" />
        )}
        {tier === 4 && (
          <g strokeLinejoin="round">
            {/* pontinhas de coroa em cima do estandarte */}
            <polygon points="18,6 22,0.5 26,6 30,0.5 34,6 38,0.5 42,6 46,0.5 46,7 18,7" fill={col.light} stroke={col.dark} strokeWidth="1" />
            <polygon points={star(32, 30, 10.5)} fill={col.symbol} stroke={col.dark} strokeWidth="1.2" />
            <path d={sparkle(48, 18, 3.6)} fill="#ffffff" />
            <path d={sparkle(15, 30, 2.8)} fill="#ffffff" opacity="0.9" />
          </g>
        )}
        {tier >= 5 && (
          <g strokeLinejoin="round">
            {/* brasão angular vermelho/preto */}
            <path
              d="M32 4 L55 12 L50 36 L32 60 L14 36 L9 12 Z"
              fill={col.panel}
              stroke={col.dark}
              strokeWidth="1.8"
            />
            <path d="M32 4 L55 12 L50 36 L32 60 Z" fill={`url(#${bodyId})`} opacity="0.9" />
            <path d="M14 36 L9 12 L32 4 L32 60 Z" fill={col.main} opacity="0.55" />
            {/* águia branca de asas abertas (desenho próprio) */}
            <g fill={col.symbol}>
              <polygon points="30,27 10,15 15,29 24,33" />
              <polygon points="34,27 54,15 49,29 40,33" />
              <polygon points="32,22 37,32 34.5,45 32,41 29.5,45 27,32" />
              <polygon points="27,45 32,41 37,45 35,51 32,48.5 29,51" />
            </g>
            <circle cx="32" cy="19" r="3.4" fill={col.symbol} />
            <polygon points="35,18 39,20 35,22" fill="#facc15" />
          </g>
        )}
        {/* pontinhos da divisão (I, II, III…) embaixo do símbolo */}
        {pips > 0 && (
          <g fill="#ffffff" stroke="rgba(0,0,0,0.45)" strokeWidth="0.6">
            {Array.from({ length: pips }, (_, i) => (
              <circle key={i} cx={32 + (i - (pips - 1) / 2) * 7} cy="50" r="2" />
            ))}
          </g>
        )}
      </svg>
    </span>
  );
}

// Banner da patente no estilo que o dono mandou: retângulo
// escuro esverdeado com caixinha emoldurada à esquerda (o
// selinho V de quem é verificado, ou o emblema da patente), o nome
// no meio e o nível do perfil (Nv.) embaixo à direita, com
// patente e pontos direto no banner, sem caixinha escura nem
// asa cinza atrás dos pontos (pedido do dono 2026-12-27:
// "Tira esse negócio escuro ai").
// Diamante mantém a gema brilhando; Mestre ganha o banner
// vermelho de fogo (prêmio do Mestre, no estilo da imagem que
// o dono mandou, desenhado em vetor pra ficar nítido em HD)
// com a coroa dourada e escrito "T1 Mestre".
// Aparece no Top Regional (teu banner e cada jogador da
// tabela, esse mini), na escada de patentes e na tela final
// da ranqueada; o topo do menu e a tela de perfil usam o
// banner angelical (ProfileBanner). Vale a
// patente atual: subiu, o banner troca; caiu, volta pro de
// baixo.
const BANNER_PALETTES: Record<
  RankName,
  { light: string; main: string; dark: string; deep: string; accent: string }
> = {
  ...RANK_PALETTES,
  // Mestre: banner vermelho de fogo (prêmio do Mestre)
  Mestre: { light: "#ffe4b5", main: "#dc2626", dark: "#7f1d1d", deep: "#450a0a", accent: "#fbbf24" },
};

function RankBanner({
  points,
  name,
  verified = false,
  level,
  size = "lg",
  showPoints = true,
}: {
  points: number;
  name?: string;
  verified?: boolean;
  // nível do perfil, mostrado como "Nv. X" no canto do banner
  level?: number;
  size?: "lg" | "sm";
  showPoints?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const rank = rankOf(points);
  const pal = BANNER_PALETTES[rank.name as RankName] ?? BANNER_PALETTES.Bronze;
  // no banner de Mestre vai escrito "T1 Mestre"
  const bannerLabel = rank.tier === 5 ? "T1 Mestre" : rank.label;
  const sparkle = (cx: number, cy: number, r: number) =>
    `M${cx} ${cy - r} L${cx + r * 0.28} ${cy - r * 0.28} L${cx + r} ${cy} L${cx + r * 0.28} ${cy + r * 0.28} L${cx} ${cy + r} L${cx - r * 0.28} ${cy + r * 0.28} L${cx - r} ${cy} L${cx - r * 0.28} ${cy - r * 0.28} Z`;
  return (
    <span
      className={`rank-banner ${size} tier-${rank.tier}`}
      style={
        {
          "--rb-light": pal.light,
          "--rb-main": pal.main,
          "--rb-dark": pal.dark,
          "--rb-deep": pal.deep,
          "--rb-accent": pal.accent,
        } as CSSProperties
      }
      role="img"
      aria-label={`${rank.tier === 5 ? "Banner vermelho de fogo" : "Banner"} de ${bannerLabel}${name ? ` de ${name}` : ""}: patente ${rank.label}, ${fmtPoints(points)} pontos${level ? `, nível do perfil ${level}` : ""}`}
    >
      {size === "lg" ? (
        <>
          {rank.tier === 5 && (
            /* banner vermelho de fogo do Mestre: chamas, raios e
               brasas desenhados em vetor (nítido em HD), no
               estilo da imagem que o dono mandou */
            <svg
              className="rank-banner-flames"
              viewBox="0 0 360 64"
              preserveAspectRatio="xMidYMid slice"
              aria-hidden="true"
              focusable="false"
            >
              <defs>
                <linearGradient id={`rb-fire-${uid}`} x1="0" y1="1" x2="0" y2="0">
                  <stop offset="0%" stopColor="#7f1d1d" />
                  <stop offset="45%" stopColor="#dc2626" />
                  <stop offset="78%" stopColor="#f97316" />
                  <stop offset="100%" stopColor="#fde68a" />
                </linearGradient>
                <linearGradient id={`rb-fire-core-${uid}`} x1="0" y1="1" x2="0" y2="0">
                  <stop offset="0%" stopColor="#ea580c" />
                  <stop offset="60%" stopColor="#facc15" />
                  <stop offset="100%" stopColor="#fff7cc" />
                </linearGradient>
              </defs>
              {/* clarão do fogo atrás da coroa */}
              <ellipse cx="272" cy="66" rx="128" ry="48" fill="#f97316" opacity="0.32" />
              <ellipse cx="30" cy="66" rx="80" ry="40" fill={`url(#fox-${uid})`} opacity="0.26" />
              {/* raios de luz cortando o fundo vermelho */}
              <g fill="#fbbf24" opacity="0.3">
                <polygon points="196,64 268,0 292,0 232,64" />
                <polygon points="262,64 330,0 344,0 288,64" />
                <polygon points="120,64 178,0 190,0 142,64" />
              </g>
              {/* línguas de fogo subindo da base */}
              <g fill={`url(#rb-fire-${uid})`}>
                <path d="M-6 64 C2 44 0 30 12 14 C14 28 22 34 24 46 C28 34 26 22 34 10 C38 26 46 34 46 64 Z" opacity="0.9" />
                <path d="M52 64 C58 48 56 36 66 24 C68 36 76 42 78 52 C82 42 82 32 90 24 C92 38 98 44 98 64 Z" opacity="0.75" />
                <path d="M238 64 C246 40 242 24 258 6 C260 22 270 30 272 44 C278 30 276 16 286 4 C290 22 300 32 300 64 Z" opacity="0.95" />
                <path d="M296 64 C302 46 300 32 312 18 C314 30 322 38 324 48 C328 38 328 26 336 16 C340 32 348 40 348 64 Z" opacity="0.9" />
                <path d="M338 64 C344 50 344 38 354 28 C356 40 362 46 364 54 L366 64 Z" opacity="0.85" />
                <path d="M150 64 C156 52 156 42 164 34 C166 44 172 48 174 56 C178 48 180 40 186 34 C188 46 192 52 192 64 Z" opacity="0.55" />
                <path d="M196 64 C202 46 200 32 212 18 C214 32 222 40 224 50 C228 40 228 28 236 20 C238 36 244 44 244 64 Z" opacity="0.8" />
              </g>
              {/* miolo claro das chamas */}
              <g fill={`url(#rb-fire-core-${uid})`}>
                <path d="M252 64 C257 50 256 40 264 30 C266 40 271 46 272 54 C275 46 276 38 281 32 C283 44 287 50 287 64 Z" opacity="0.95" />
                <path d="M8 64 C12 52 12 42 19 34 C20 43 24 48 25 55 C28 48 29 41 33 36 C34 46 37 52 37 64 Z" opacity="0.9" />
                <path d="M308 64 C312 53 312 44 318 37 C319 45 323 50 324 56 C327 50 328 44 332 40 C333 49 336 54 336 64 Z" opacity="0.9" />
              </g>
              {/* brasas subindo */}
              <g fill="#fde68a">
                <circle cx="104" cy="18" r="1.8" opacity="0.9" />
                <circle cx="132" cy="30" r="1.3" opacity="0.7" />
                <circle cx="214" cy="14" r="1.6" opacity="0.85" />
                <circle cx="228" cy="34" r="1.2" opacity="0.65" />
                <circle cx="320" cy="10" r="1.7" opacity="0.9" />
                <circle cx="44" cy="8" r="1.4" opacity="0.8" />
                <circle cx="180" cy="20" r="1.2" opacity="0.6" />
              </g>
            </svg>
          )}
          {/* caixinha emoldurada: selinho V do verificado (sem
              asa), ou o emblema da patente de quem não é
              verificado */}
          <span className="rank-banner-box">
            {verified ? (
              <VerifiedBadge />
            ) : (
              <RankEmblem name={rank.name} pips={rank.divIdx + 1} />
            )}
          </span>
        </>
      ) : (
        <RankEmblem name={rank.name} className="sm" />
      )}
      <span className="rank-banner-text">
        {size === "lg" && name ? (
          <>
            <b className="rank-banner-name">
              <span className="rank-banner-name-text">{name}</span>
            </b>
            <small className="rank-banner-rank">
              {bannerLabel.toUpperCase()}
              {verified ? " · VERIFICADO" : ""}
            </small>
          </>
        ) : (
          <b className="rank-banner-rank-only">{bannerLabel}</b>
        )}
      </span>
      {size === "lg" && rank.tier === 4 && (
        <svg className="rank-banner-gem" viewBox="0 0 72 64" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id={`rb-gem-top-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="55%" stopColor="#bae6fd" />
              <stop offset="100%" stopColor="#38bdf8" />
            </linearGradient>
            <linearGradient id={`rb-gem-body-${uid}`} x1="0" y1="0" x2="0.7" y2="1">
              <stop offset="0%" stopColor="#7dd3fc" />
              <stop offset="55%" stopColor="#0284c7" />
              <stop offset="100%" stopColor="#0c4a6e" />
            </linearGradient>
          </defs>
          {/* lascas de gelo atrás da gema */}
          <polygon points="6,52 16,30 22,52" fill="#bae6fd" opacity="0.55" />
          <polygon points="50,52 58,26 66,52" fill="#e0f7ff" opacity="0.5" />
          <polygon points="14,56 24,40 30,56" fill="#7dd3fc" opacity="0.45" />
          {/* gema lapidada grande */}
          <g strokeLinejoin="round">
            <polygon points="20,10 52,10 64,26 36,58 8,26" fill={`url(#rb-gem-body-${uid})`} stroke="#e0f7ff" strokeWidth="2" />
            <polygon points="20,10 52,10 58,26 14,26" fill={`url(#rb-gem-top-${uid})`} />
            <polygon points="14,26 36,58 26,26" fill="#38bdf8" opacity="0.65" />
            <polygon points="58,26 36,58 46,26" fill="#0369a1" opacity="0.7" />
            <polyline points="8,26 64,26" fill="none" stroke="#ffffff" strokeWidth="1.8" />
            <polyline points="20,10 26,26 36,58 46,26 52,10" fill="none" stroke="#ffffff" strokeOpacity="0.85" strokeWidth="1.4" />
            <polyline points="26,26 36,10 46,26" fill="none" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="1.2" />
          </g>
          <path className="rb-twinkle" d={sparkle(62, 10, 6)} fill="#ffffff" />
          <path className="rb-twinkle late" d={sparkle(10, 16, 4.6)} fill="#e0f7ff" />
          <path className="rb-twinkle later" d={sparkle(56, 44, 4)} fill="#ffffff" />
        </svg>
      )}
      {size === "lg" && rank.tier === 5 && (
        <svg className="rank-banner-crown" viewBox="0 0 72 64" aria-hidden="true" focusable="false">
          <defs>
            <linearGradient id={`rb-crown-gold-${uid}`} x1="0" y1="0" x2="0.6" y2="1">
              <stop offset="0%" stopColor="#fff3b0" />
              <stop offset="50%" stopColor="#f5c518" />
              <stop offset="100%" stopColor="#b8860b" />
            </linearGradient>
          </defs>
          <g strokeLinejoin="round">
            <polygon
              points="10,46 14,16 28,32 36,10 44,32 58,16 62,46"
              fill={`url(#rb-crown-gold-${uid})`}
              stroke="#92400e"
              strokeWidth="2"
            />
            <rect x="10" y="46" width="52" height="9" rx="3" fill={`url(#rb-crown-gold-${uid})`} stroke="#92400e" strokeWidth="2" />
          </g>
          <circle cx="14" cy="13" r="4" fill="#fde68a" stroke="#b8860b" strokeWidth="1.4" />
          <circle cx="36" cy="7" r="4.6" fill="#fde68a" stroke="#b8860b" strokeWidth="1.4" />
          <circle cx="58" cy="13" r="4" fill="#fde68a" stroke="#b8860b" strokeWidth="1.4" />
          <polygon points="36,34 41,41 36,48 31,41" fill="#38bdf8" stroke="#e0f7ff" strokeWidth="1.2" strokeLinejoin="round" />
          <circle cx="21" cy="42" r="3" fill="#fb4d6d" stroke="#fff1f2" strokeWidth="1" />
          <circle cx="51" cy="42" r="3" fill="#a855f7" stroke="#f3e8ff" strokeWidth="1" />
          <path className="rb-twinkle" d={sparkle(64, 30, 5)} fill="#ffffff" />
          <path className="rb-twinkle late" d={sparkle(7, 26, 4)} fill="#fff3b0" />
        </svg>
      )}
      {size === "lg" && (showPoints || level) && (
        <span className={`rank-banner-side${showPoints ? "" : " level-only"}`}>
          {showPoints && (
            <span className="rank-banner-points">⭐ {fmtPoints(points)}</span>
          )}
          {level ? <span className="rank-banner-level">Nv. {level}</span> : null}
        </span>
      )}
    </span>
  );
}

// nome digitado sem sinal de "verificado" (✓ ✔ ☑ ✅): selo de
// verdade só vem do perfil verificado, provada pelo servidor
function cleanTypedName(raw: string): string {
  return raw
    .replace(/[\u2713\u2714\u2611\u2705\ufe0f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Entrar no perfil pelo link público: a rede do celular falha
// no meio (ou o servidor demora e a resposta se perde) e antes
// isso virava só "sem conexão", mesmo com a internet boa — o
// amigo do dono ficou sem conseguir entrar assim. Agora a
// chamada tenta de novo sozinha algumas vezes quando a falha
// é passageira (sem resposta, erro do servidor, espera pedida
// pelo servidor). Entrar de novo com o mesmo nome continua o
// mesmo perfil, então repetir nunca cria perfil duplicado.
// Erro de campo (4xx) não repete: repetir não muda o nome.
async function callProfileActionWithRetry<T>(
  call: () => Promise<T>,
): Promise<T> {
  let lastError: unknown = null;
  // Servidor dormindo/acordando (HTTP 503 do Render grátis,
  // print do dono em 2026-12-31): a espera total cobre o
  // acordar dele (~50s) tentando sozinha, sem mostrar tela
  // de erro pro jogador — ele só vê o jogo carregando e
  // entrando. Erro de campo (4xx) continua sem repetir.
  const waitsMs = [
    700, 1_400, 2_500, 4_000, 6_000, 8_000, 10_000, 12_000, 15_000, 15_000,
  ];
  for (let attempt = 0; attempt <= waitsMs.length; attempt++) {
    try {
      return await call();
    } catch (err) {
      lastError = err;
      const retryable =
        !(err instanceof SpaceActionError) ||
        err.status >= 500 ||
        err.status === 408 ||
        err.status === 429;
      if (!retryable || attempt === waitsMs.length) throw err;
      const waitMs =
        err instanceof SpaceActionError && err.retryAfterMs
          ? Math.min(err.retryAfterMs, 3000)
          : (waitsMs[attempt] ?? 12_000);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
  throw lastError;
}

// v224 (print do Render às 22:03: ENTRAR e o erro genérico
// de servidor): quando o servidor responde server_loading
// (contas ainda baixando do banco durável, Neon lento), a
// tela tenta de novo SOZINHA algumas vezes em segundos,
// mantendo nome e senha digitados — o jogador não precisa
// tocar de novo nem repetir nada. Só depois das tentativas
// é que o aviso de esperar aparece.
// b20261231-4 (prints das 10:35-10:36): tentativas espaçadas
// (3s, 5s, 8s, 12s, 15s, 15s — cobre o acordar do servidor
// sem martelar a fila dele) e teto de 6 novas tentativas;
// onRetry avisa a tela já na primeira espera (aviso verde
// "servidor acordando"), em vez de só depois de um
// "usuário não encontrado". Senha errada, usuário não
// encontrado e limite de tentativas NÃO repetem aqui: só
// server_loading repete, e no servidor só senha errada
// conta pro limite — nova tentativa nunca mais trava a conta.
async function callProfileActionWithLoadingRetry<
  T extends { errorCode?: string | null },
>(call: () => Promise<T>, onRetry?: () => void): Promise<T> {
  const waitsMs = [3_000, 5_000, 8_000, 12_000, 15_000, 15_000];
  let res = await callProfileActionWithRetry(call);
  for (
    let attempt = 0;
    res.errorCode === "server_loading" && attempt < waitsMs.length;
    attempt++
  ) {
    onRetry?.();
    await new Promise((resolve) =>
      setTimeout(resolve, waitsMs[attempt] ?? 15_000),
    );
    res = await callProfileActionWithRetry(call);
  }
  return res;
}

// Mensagem honesta quando entrar no perfil falha de verdade:
// campo recusado mostra o motivo do campo, servidor que
// respondeu com erro não é culpa da internet do jogador, e só
// falta de resposta vira aviso de conexão.
function profileActionErrorMessage(err: unknown): string {
  if (err instanceof SpaceActionError) {
    const issueMessages = err.issues
      .map((issue) => issue.message)
      .filter((message) => message.trim().length > 0);
    if (issueMessages.length > 0) return issueMessages.join(" ");
    if (err.status === 401 || err.status === 403) {
      return "O servidor não deixou agora — não é tua internet. Fecha o jogo, abre o link de novo e tenta outra vez. Se continuar assim, avisa quem te mandou o jogo!";
    }
    if (err.status >= 500 || err.status === 408 || err.status === 429) {
      return "O servidor do jogo deu erro agora e não consegui terminar. Espera uns segundinhos e toca de novo — teu perfil continua guardado no servidor.";
    }
    if (err.message.trim().length > 0) return err.message;
  }
  return "Sem conexão com o servidor. Confere a internet e tenta de novo!";
}

// nome do jogador no ranking global, guardado no servidor; sem nome ele
// ainda não entrou no ranking
function loadPlayerName(): string {
  return savedGame.playerName ?? loadSavedPlayerName();
}

// título da tela final (v171): banner escuro/metálico próprio
// do Rush Strike, dourado/azul neon com troféu na vitória e
// vermelho escuro com escudo rachado na derrota — sem a pílula
// do Nv. embaixo (o nível continua no banner do menu e no
// perfil) e nada de "<nome> VENCEU!"; quem venceu aparece na
// linha do placar final, logo abaixo do banner
function EndResult({ won }: { won: boolean }) {
  return (
    <div className={`end-result ${won ? "win" : "lose"}`}>
      <span className="end-result-icon" aria-hidden="true">
        {won ? (
          <svg viewBox="0 0 64 64" focusable="false">
            <path
              d="M18 8h28v10c0 10-6 17-14 17S18 28 18 18V8Z"
              fill="currentColor"
            />
            <path
              d="M18 13H9c0 10 5 16 13 17M46 13h9c0 10-5 16-13 17"
              fill="none"
              stroke="currentColor"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <path
              d="m32 15 2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.9-5.4 2.9 1-6-4.3-4.2 6-.9L32 15Z"
              fill="#082f49"
            />
            <path d="M28 35h8l2 9H26l2-9Z" fill="currentColor" />
            <path d="M20 49h24l3 7H17l3-7Z" fill="currentColor" />
          </svg>
        ) : (
          <svg viewBox="0 0 64 64" focusable="false">
            <path
              d="M32 5 52 12v17c0 14-8 24-20 30C20 53 12 43 12 29V12L32 5Z"
              fill="currentColor"
            />
            <path
              d="m35 14-7 13 8 5-9 15"
              fill="none"
              stroke="#1a050a"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </span>
      <h1 className="end-result-title">{won ? "VITÓRIA!" : "DERROTA!"}</h1>
    </div>
  );
}

// ações da tela final: na derrota, REVANCHE em destaque (nova
// partida do mesmo modo) e MENU discreto ao lado; na vitória
// não tem revanche (pedido do dono), só o MENU. Nos dois casos
// sem reaproveitar o placar/pontos da partida que acabou
function EndActions({
  onRematch,
  onMenu,
  note,
  won = false,
}: {
  onRematch: () => void;
  onMenu: () => void;
  note?: string;
  won?: boolean;
}) {
  return (
    <div className="end-actions">
      <div className="end-actions-row">
        {!won && (
          <button
            type="button"
            className="end-rematch"
            aria-label="Revanche: iniciar uma nova partida do mesmo modo"
            onClick={onRematch}
          >
            <span aria-hidden="true">↻</span> REVANCHE
          </button>
        )}
        <button
          type="button"
          className="end-menu"
          aria-label="Voltar ao menu"
          onClick={onMenu}
        >
          MENU
        </button>
      </div>
      {!won && note ? <p className="end-actions-note">{note}</p> : null}
    </div>
  );
}

// pontos da tela final com animação de subir de ponto: o número
// perfil do total antigo até o novo, a barrinha da divisão enche
// junto e, se subir de divisão/patente, o destaque final comemora
function PointsResult({
  delta,
  total,
  name,
  verified = false,
  xpGain,
  xpTotal,
  winsTotal,
}: {
  delta: number | null;
  total: number;
  name?: string;
  verified?: boolean;
  // vitórias no online já contando esta partida, pra
  // comemorar skin liberada por vitórias (Panda/Raposa)
  winsTotal?: number;
  // XP do nível do perfil ganho nesta partida online (só a
  // ranqueada rende XP; treino e X1 Local não sobem nível)
  xpGain?: number;
  xpTotal?: number;
}) {
  const start = total - (delta ?? 0);
  const [shown, setShown] = useState(start);
  const soundPlayedRef = useRef("");
  useEffect(() => {
    setShown(start);
    if (delta === null) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    // som próprio acompanhando a contagem (uma vez por tela final)
    const soundKey = `${start}-${total}-${delta}`;
    if (soundPlayedRef.current !== soundKey) {
      soundPlayedRef.current = soundKey;
      playPointsCountSound(
        delta,
        rankOf(total).level > rankOf(start).level,
        rankOf(total).level < rankOf(start).level,
        reduced,
      );
    }
    if (delta === 0 || reduced) {
      setShown(total);
      return;
    }
    let raf = 0;
    let t0: number | null = null;
    const delay = 450;
    const duration = 2200;
    const step = (now: number) => {
      if (t0 === null) t0 = now;
      const elapsed = now - t0 - delay;
      if (elapsed < 0) {
        raf = requestAnimationFrame(step);
        return;
      }
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(start + (total - start) * eased));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delta, total]);
  if (delta === null) return null;
  const rank = rankOf(shown);
  const finalRank = rankOf(total);
  const prevRank = rankOf(start);
  const promoted = finalRank.level > prevRank.level;
  const demoted = finalRank.level < prevRank.level;
  const finished = shown === total;
  const span = rank.nextMin !== null ? rank.nextMin - rank.divisionMin : 1;
  const done = rank.nextMin !== null ? shown - rank.divisionMin : 1;
  return (
    <div className="points-card" role="status">
      {delta !== 0 && (
        <span
          className={`points-delta-badge${delta < 0 ? " down" : ""}`}
          aria-hidden="true"
        >
          {delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`}
        </span>
      )}
      <p className="points-result">
        {delta > 0
          ? `⭐ +${delta} pontos!`
          : delta < 0
            ? `−${Math.abs(delta)} pontos…`
            : `Você ficou com ${fmtPoints(total)} pontos — vence a próxima pra subir!`}
      </p>
      {/* banner da patente acompanhando a contagem: se subir de
          patente, o banner troca junto (Diamante com gema
          brilhando, Mestre vermelho de fogo com coroa) */}
      <div key={`banner-${rank.name}`} className="points-banner">
        <RankBanner
          points={shown}
          name={name}
          verified={verified}
          level={xpTotal != null ? profileLevel(xpTotal).level : undefined}
        />
      </div>
      {/* emblema da patente acompanhando a contagem: se subir de
          patente no meio da animação, o logo troca e estoura */}
      <div
        key={rank.name}
        className={`points-emblem${finished && promoted ? " promoted" : ""}`}
        style={{ color: rank.color }}
      >
        <RankEmblem name={rank.name} className="xl" pips={rank.divIdx + 1} />
      </div>
      <p
        className={`points-count${!finished ? " counting" : ""}${
          finished && promoted ? " promoted" : ""
        }`}
        style={finished && promoted ? { color: finalRank.color } : undefined}
        aria-label={`Agora você tem ${fmtPoints(total)} pontos, patente ${finalRank.label}`}
      >
        {fmtPoints(shown)} <small>pontos</small>
      </p>
      <div className="points-bar" aria-hidden="true">
        <span
          style={{
            width: `${Math.min(100, Math.max(3, (done / span) * 100))}%`,
            background: rank.color,
          }}
        />
      </div>
      {finished && rewardForPoints(total) > rewardForPoints(start) && (
        <p className="points-reward-unlock" role="status">
          {rewardForPoints(total) === 2
            ? "👑 PRÊMIO MESTRE DESBLOQUEADO! Tu ganhou o banner vermelho de fogo do Mestre, que tá aí em cima, e tua arma fica dourada na partida!"
            : "💎 PRÊMIO DIAMANTE DESBLOQUEADO! Tu liberou o Bebê Stive — equipa ele em Personagens, no menu! Tua arma agora é azul brilhante na partida e teu banner de Diamante, com a gema brilhando, tá aí em cima!"}
        </p>
      )}
      {finished &&
        rewardForPoints(total) <= rewardForPoints(start) &&
        (() => {
          // visual do meio do caminho que essa subida liberou
          // (Panda no Prata, Raposa no Ouro, Robô na Platina)
          const newVisuals = VISUALS.filter(
            (v) =>
              (v.unlockPoints > start && v.unlockPoints <= total) ||
              (delta > 0 &&
                v.unlockWins !== null &&
                winsTotal !== undefined &&
                winsTotal >= v.unlockWins &&
                winsTotal - 1 < v.unlockWins &&
                start < v.unlockPoints),
          );
          if (newVisuals.length > 0) {
            return (
              <p className="points-reward-unlock" role="status">
                🎉 VISUAL DESBLOQUEADO! Tu liberou{" "}
                {newVisuals.map((v) => v.name).join(" e ")} — equipa
                em Personagens, no menu!
                {finalRank.tier > prevRank.tier
                  ? ` E o banner de ${finalRank.name} também é teu agora.`
                  : ""}
              </p>
            );
          }
          return finalRank.tier > prevRank.tier ? (
            <p className="points-reward-unlock" role="status">
              🏳️ Novo banner de {finalRank.name} desbloqueado! Ele
              aparece no menu, no Top Regional e na tela final.
            </p>
          ) : null;
        })()}
      {xpGain !== undefined && xpTotal !== undefined && (
        <div className="points-xp" role="status">
          <p className="points-xp-line">
            {xpGain > 0
              ? `✨ +${xpGain} XP do nível do perfil!`
              : "Sem XP dessa vez — joga a partida até o fim pra ganhar XP."}
          </p>
          {(() => {
            const lvl = profileLevel(xpTotal);
            const before = profileLevel(xpTotal - xpGain);
            return (
              <>
                <div className="points-xp-bar" aria-hidden="true">
                  <span
                    style={{
                      width: `${Math.min(100, Math.max(3, (lvl.into / lvl.need) * 100))}%`,
                    }}
                  />
                </div>
                <p className="points-xp-sub">
                  {finished && lvl.level > before.level
                    ? `🎉 Nível do perfil subiu pro ${lvl.level}!`
                    : `Nível do perfil ${lvl.level} · ${lvl.into}/${lvl.need} XP · faltam ${lvl.toNext} pro Nv ${lvl.level + 1}`}
                </p>
              </>
            );
          })()}
        </div>
      )}
      <p className="points-result points-rank-line" style={{ color: rank.color }}>
        <RankEmblem name={rank.name} className="sm" />
        <span>
          {finished && promoted
            ? `🎉 Você subiu pra ${finalRank.label}!`
            : finished && demoted
              ? `Você caiu pra ${finalRank.label}… vence pra subir de novo!`
              : rank.nextLabel
                ? `${rank.label} · faltam ${fmtPoints(rank.toNext)} pontos pra ${rank.nextLabel}`
                : `${rank.label} — a patente máxima!`}
        </span>
      </p>
    </div>
  );
}

// Selo de verificado de influenciador, desenho próprio do Rush
// Strike: só o hexágono vinho de borda dourada com o V dourado
// dentro, brilho varrendo o hexágono e glow pulsante — sem asa
// (pedido do dono, 2026-12-27: "Tira a asa e deixa só o
// verificado e depois o nome"). Vale pra toda exibição junto ao
// nome: Top Regional, perfil aberto, placar final e caixinha do
// banner de patente; a asa grande do banner de perfil
// (ProfileWing) é arte do banner e continua. Só o perfil do
// dono do jogo tem — quem decide é o servidor, provando pela
// chave do perfil aberto; nome parecido não ganha selo.
function VerifiedBadge() {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const goldId = `vb-gold-${uid}`;
  const wineId = `vb-wine-${uid}`;
  const clipId = `vb-clip-${uid}`;
  const innerHex = "21.5,2.6 25.7,5 25.7,10 21.5,12.4 17.3,10 17.3,5";
  return (
    <span
      className="verified-badge"
      role="img"
      aria-label="Perfil verificado de influenciador"
      title="Perfil verificado de influenciador"
    >
      <svg
        viewBox="15.2 0.2 12.6 14.6"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id={goldId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="45%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
          <linearGradient id={wineId} x1="0" y1="0" x2="0.6" y2="1">
            <stop offset="0%" stopColor="#7f1d1d" />
            <stop offset="100%" stopColor="#2a0505" />
          </linearGradient>
          <clipPath id={clipId}>
            <polygon points={innerHex} />
          </clipPath>
        </defs>
        {/* hexágono vinho com borda dourada, sem asa */}
        <polygon
          points="21.5,0.8 27.2,4.1 27.2,10.9 21.5,14.2 15.8,10.9 15.8,4.1"
          fill={`url(#${goldId})`}
        />
        <polygon points={innerHex} fill={`url(#${wineId})`} />
        <g clipPath={`url(#${clipId})`}>
          <rect
            className="verified-shine"
            x="10"
            y="-4"
            width="5"
            height="24"
            fill="rgba(255,255,255,0.55)"
          />
        </g>
        {/* V dourado */}
        <polyline
          points="18.7,4.9 21.5,10.4 24.3,4.9"
          fill="none"
          stroke={`url(#${goldId})`}
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{ filter: "drop-shadow(0 0.6px 0.6px rgba(0,0,0,0.7))" }}
        />
      </svg>
    </span>
  );
}

// Selo "V" grande do banner de perfil: hexágono de borda
// dourada, miolo vinho escuro e V dourado bem grosso, igual
// à referência da asa que o dono mandou (2026-12-28),
// desenhado em vetor pra ficar nítido em qualquer tamanho.
// Um reflexo metálico (shimmer) varre o hexágono a cada
// poucos segundos. Só aparece pra quem é verificado de
// verdade (servidor decide).
function VerifiedHexSeal() {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const metalId = `vs-metal-${uid}`;
  const wineId = `vs-wine-${uid}`;
  const clipId = `vs-clip-${uid}`;
  const innerHex = "24,6 39.6,15 39.6,33 24,42 8.4,33 8.4,15";
  return (
    <span className="profile-seal" aria-hidden="true">
      <svg viewBox="0 0 48 48" focusable="false">
        <defs>
          <linearGradient id={metalId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fffbe6" />
            <stop offset="38%" stopColor="#fde68a" />
            <stop offset="72%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#92400e" />
          </linearGradient>
          <linearGradient id={wineId} x1="0" y1="0" x2="0.7" y2="1">
            <stop offset="0%" stopColor="#8a1c1c" />
            <stop offset="55%" stopColor="#5c0d0d" />
            <stop offset="100%" stopColor="#2a0505" />
          </linearGradient>
          <clipPath id={clipId}>
            <polygon points={innerHex} />
          </clipPath>
        </defs>
        {/* borda metálica clara do hexágono */}
        <polygon
          points="24,1.5 43.5,12.75 43.5,35.25 24,46.5 4.5,35.25 4.5,12.75"
          fill={`url(#${metalId})`}
          stroke="#fff7cc"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        {/* miolo vinho escuro, como na referência */}
        <polygon
          points={innerHex}
          fill={`url(#${wineId})`}
          stroke="rgba(253,230,138,0.55)"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        {/* faceta clara em cima, efeito de metal lapidado */}
        <polygon
          points="24,6 39.6,15 39.6,20.5 8.4,20.5 8.4,15"
          fill="#ffffff"
          opacity="0.12"
        />
        {/* reflexo metálico varrendo o selo de tempos em tempos */}
        <g clipPath={`url(#${clipId})`}>
          <rect
            className="profile-seal-shine"
            x="2"
            y="-8"
            width="9"
            height="64"
            fill="rgba(255,255,255,0.5)"
          />
        </g>
        {/* V dourado bem grosso e legível */}
        <polyline
          points="15.5,16.5 24,32.5 32.5,16.5"
          fill="none"
          stroke={`url(#${metalId})`}
          strokeWidth="6.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            filter: "drop-shadow(0 1.5px 1px rgba(0,0,0,0.7))",
          }}
        />
      </svg>
    </span>
  );
}

// Asa branca estilizada do lado direito do banner de perfil:
// penas longas saindo da borda direita, com sombra suave e a
// ponta esquerda desvanecendo no fundo (máscara no CSS).
function ProfileWing({
  className = "profile-banner-wing",
}: {
  className?: string;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 170 84"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      {/* penas longas, da de trás pra da frente */}
      <path
        d="M170 30 C128 6 78 0 30 8 C70 18 122 30 170 42 Z"
        fill="#dfeaf3"
      />
      <path
        d="M170 38 C124 16 70 12 22 26 C66 34 120 44 170 52 Z"
        fill="#eef5fa"
      />
      <path
        d="M170 48 C128 30 76 30 30 44 C74 50 124 58 170 62 Z"
        fill="#ffffff"
      />
      <path
        d="M170 58 C136 44 92 46 52 60 C92 64 134 70 170 72 Z"
        fill="#e8f1f8"
      />
      <path
        d="M170 68 C144 58 110 60 78 72 C110 76 142 80 170 82 Z"
        fill="#d7e5f0"
      />
      {/* penas curtas em camadas perto da base da asa */}
      <path
        d="M170 26 C150 14 130 12 114 18 C132 26 152 30 170 32 Z"
        fill="#f8fbfd"
      />
      <path
        d="M170 40 C152 30 132 28 116 34 C134 42 154 46 170 46 Z"
        fill="#ffffff"
      />
      <path
        d="M170 54 C154 46 136 44 122 50 C138 57 156 60 170 60 Z"
        fill="#eef5fa"
      />
      {/* risquinhos separando as penas */}
      <g
        fill="none"
        stroke="#b9c9d8"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.75"
      >
        <path d="M166 36 C124 18 76 10 38 12" />
        <path d="M166 45 C122 28 72 24 32 32" />
        <path d="M166 55 C128 40 80 38 42 48" />
        <path d="M166 64 C138 52 100 52 64 62" />
      </g>
    </svg>
  );
}

// Emblema do verificado na caixinha esquerda do banner
// quando não há personagem equipado pra mostrar (perfil
// dele aberto por outro jogador, que não recebe a skin):
// asa branca grande na diagonal, penas longas subindo pra
// direita e base arredondada embaixo à esquerda, sobre o
// fundo verde-petróleo da caixinha; o selo V dourado
// (VerifiedHexSeal) fica no topo dela, sobrepondo o canto
// superior direito da moldura. No Meu Perfil dele quem
// mora na caixinha é o desenho do personagem equipado,
// com o selo V mantido (pedido do dono 2026-12-29).
// Desenho próprio em vetor.
function VerifiedWingEmblem() {
  return (
    <svg
      className="profile-wing-emblem"
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
    >
      {/* penas longas, da de trás pra da frente, subindo na
          diagonal pra direita como na referência */}
      <path
        d="M26 86 C32 54 46 24 68 4 C66 30 54 60 38 84 Z"
        fill="#dfeaf3"
      />
      <path
        d="M32 88 C42 58 58 32 84 16 C76 44 60 70 44 87 Z"
        fill="#eef5fa"
      />
      <path
        d="M40 90 C52 68 70 50 92 40 C80 62 62 80 48 89 Z"
        fill="#ffffff"
      />
      <path
        d="M34 92 C48 80 64 72 82 68 C68 82 50 90 38 93 Z"
        fill="#e8f1f8"
      />
      {/* base arredondada da asa, embaixo à esquerda */}
      <path
        d="M14 82 C12 68 22 58 34 62 C44 65 46 78 38 87 C29 95 16 93 14 82 Z"
        fill="#f8fbfd"
      />
      <path
        d="M20 90 C28 84 38 82 48 84 C40 91 28 94 20 90 Z"
        fill="#ffffff"
      />
      {/* risquinhos separando as penas */}
      <g
        fill="none"
        stroke="#b9c9d8"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.8"
      >
        <path d="M36 80 C44 54 55 30 66 12" />
        <path d="M44 83 C54 60 68 38 82 24" />
        <path d="M50 85 C62 68 76 54 90 46" />
        <path d="M42 89 C54 80 68 74 80 71" />
      </g>
    </svg>
  );
}

// Banner de perfil do topo do menu e da tela de perfil.
// O visual angelical/verificado é só do perfil verificado
// (o dono, provado pelo servidor — pedido dele 2026-12-27:
// "O banner verificador só pra mim porque vou verificado"):
// barra retangular com degradê preto → azul-petróleo escuro e
// pontinhos de brilho, caixinha quadrada de borda branca à
// esquerda com o desenho do personagem equipado e o selo V
// dourado no topo dela (pedido dele 2026-12-29: personagem
// no lugar da asa do avatar, selo V mantido; a asa branca
// grande continua saindo da borda direita do banner),
// nome em maiúsculas
// logo ao lado do selo (sem repetir o V depois do nome) e o
// "Nv.7" numa linha só no canto inferior direito, sobre a
// asa. Quem não é verificado ganha o banner simples (classe
// "plain" no CSS): grafite escuro, sem asa, sem brilhos, sem
// selo — só avatar, nome, patente, barrinha fina de XP e Nv.
// Pontos e ícones ficam fora do banner, na faixa limpa logo
// abaixo dele no menu.
function ProfileBanner({
  name,
  points,
  verified = false,
  level,
  xpInto,
  xpNeed,
  avatarId,
  country,
  showXp = true,
}: {
  name: string;
  points: number;
  verified?: boolean;
  level: number;
  xpInto: number;
  xpNeed: number;
  // false no perfil de outro jogador: XP é só do dono da
  // conta (sem barrinha nem número no aria-label); o Nv.
  // continua aparecendo
  showXp?: boolean;
  // skin/personagem equipado; sem ele (perfil de outro
  // jogador, que não manda a skin) vai o emblema da patente
  avatarId?: CharacterId;
  // país já formatado (bandeira + nome), mostrado sob a
  // patente no cartão de jogador da tela de perfil
  country?: string;
}) {
  const rank = rankOf(points);
  const xpPct =
    xpNeed > 0 ? Math.min(100, Math.max(3, (xpInto / xpNeed) * 100)) : 3;
  return (
    <span
      className={`profile-banner tier-${rank.tier}${verified ? " verified" : " plain"}`}
      style={{ "--profile-rank-color": rank.color } as CSSProperties}
      role="img"
      aria-label={`Banner de ${name}${verified ? ", verificado de influenciador" : ""}: patente ${rank.label}, nível ${level}${showXp ? `, ${xpInto} de ${xpNeed} XP` : ""}`}
    >
      {/* asa branca só no banner do verificado */}
      {verified && <ProfileWing />}
      <span
        className={`profile-banner-avatar${!avatarId ? " emblem-only" : ""}`}
        aria-hidden="true"
      >
        <span className="profile-banner-avatar-clip">
          {avatarId ? (
            /* desenho do personagem equipado na caixinha do
               avatar, também no banner verificado (pedido do
               dono 2026-12-29: personagem no lugar da asa, com
               o selo V dourado mantido no topo da caixinha) */
            <CharacterPreview
              id={avatarId}
              className="profile-banner-avatar-img"
            />
          ) : verified ? (
            /* verificado sem personagem pra mostrar (perfil
               dele aberto por outro jogador): asa branca
               grande, com o selo V dourado no topo dela */
            <VerifiedWingEmblem />
          ) : (
            <RankEmblem
              name={rank.name}
              pips={rank.divIdx + 1}
              className="profile-banner-avatar-emblem"
            />
          )}
        </span>
        {verified && <VerifiedHexSeal />}
      </span>
      <span className="profile-banner-text">
        <b className="profile-banner-name">{name}</b>
        <span className="profile-banner-rank">
          <RankEmblem name={rank.name} pips={rank.divIdx + 1} />
          <span>{rank.label}</span>
        </span>
        {country && (
          <span className="profile-banner-country">{country}</span>
        )}
        {/* só a barrinha fina: os números do XP ficam no
            perfil, pra não cair em cima das penas da asa;
            no perfil de outro jogador nem a barrinha vai */}
        {showXp && (
          <span className="profile-banner-xp" aria-hidden="true">
            <span className="profile-banner-xp-bar">
              <span style={{ width: `${xpPct}%` }} />
            </span>
          </span>
        )}
      </span>
      <span className="profile-banner-level">
        <small>Nv.</small>
        <b>{level}</b>
      </span>
    </span>
  );
}

// chuva de confete da tela de vitória (pedaços coloridos caindo)
function Confetti() {
  const pieces = useMemo(() => {
    const colors = ["#38bdf8", "#fb4d6d", "#facc15", "#4ade80", "#a78bfa", "#ffffff"];
    return Array.from({ length: 70 }, (_, i) => ({
      left: (i * 37.7 + 11) % 100,
      delay: ((i * 53) % 100) / 55,
      duration: 2.6 + ((i * 29) % 100) / 60,
      size: 6 + ((i * 17) % 7),
      color: colors[i % colors.length] ?? "#ffffff",
      round: i % 4 === 0,
      sway: ((i * 41) % 61) - 30,
    }));
  }, []);
  return (
    <div className="confetti" aria-hidden="true">
      {pieces.map((p, i) => (
        <span
          key={i}
          style={
            {
              left: `${p.left}%`,
              width: p.size,
              height: p.round ? p.size : p.size * 0.45,
              background: p.color,
              borderRadius: p.round ? "50%" : 2,
              animationDelay: `${p.delay}s`,
              animationDuration: `${p.duration}s`,
              "--sway": `${p.sway}px`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

function loadToken(): string {
  // token do aparelho salvo neste celular (b20261231-5):
  // o mesmo em toda abertura, pra prova do aparelho no
  // Entrar bater com o registro dele no ranking. Antes ele
  // nascia novo a cada abertura e a autocura da conta
  // sumida nunca provava nada (print 10:47, "usuário não
  // encontrado" com o perfil salvo aqui)
  if (!savedGame.token) {
    savedGame.token = loadDeviceToken();
  }
  return savedGame.token;
}

function loadSavedRoom(): RoomInfo | null {
  const room = savedGame.room;
  if (!room) return null;
  // sala salva com o id antigo da arena que saiu
  // ("faroeste") entra na Porto Pirata, que ocupou o lugar
  const arena = room.arena ? normalizeArenaId(room.arena) : undefined;
  return { code: room.code, slot: room.slot, arena, matched: room.matched };
}

// Partida ranqueada em andamento neste aparelho (busca online:
// contra jogador real, com o código da sala, ou contra o Bot que
// caiu da busca). Ela é registrada no servidor quando começa
// (matchId) e fica salva aqui enquanto não termina. Fechar o
// jogo de qualquer jeito no meio — X do app, voltar, recarregar,
// fechar a aba — manda o abandono pro servidor na hora do
// fechamento e ele desconta a derrota da patente uma vez só,
// mesmo sem voltar pro menu nem reabrir o jogo. Se o aviso não
// sair (app morto pelo sistema), reabrir com a pendência também
// desconta e mostra o aviso com a pontuação nova já descontada.
// Terminar a partida (vitória/derrota), o rival sair primeiro ou
// sair pelo botão fecha o registro, sem perda dobrada.
interface RankedPending {
  kind: "online" | "bot";
  code?: string;
  slot?: 0 | 1;
  matchId?: string;
  // desfecho já decidido neste aparelho (vitória, derrota,
  // abandono pelo Sair ou rival que saiu) mas ainda não
  // confirmado pelo servidor: a pendência fica salva com ele
  // até o servidor fechar a partida, pra fechar o jogo logo
  // depois de sair/terminar não desfazer o desconto (nem
  // transformar partida terminada em abandono). Sem desfecho
  // salvo, reabrir com a pendência é abandono.
  outcome?: "won" | "lost" | "forfeited" | "cancelled";
  // quando a partida foi registrada: sair/fechar ainda na
  // contagem (busca/entrada) não conta derrota
  startedAt?: number;
}
function loadRankedPending(): RankedPending | null {
  const pending = savedGame.rankedMatch;
  if (!pending) return null;
  const matchId =
    typeof pending.matchId === "string" && pending.matchId.length >= 8
      ? pending.matchId
      : undefined;
  const outcome =
    pending.outcome === "won" ||
    pending.outcome === "lost" ||
    pending.outcome === "forfeited" ||
    pending.outcome === "cancelled"
      ? pending.outcome
      : undefined;
  const startedAt =
    typeof pending.startedAt === "number" && pending.startedAt > 0
      ? pending.startedAt
      : undefined;
  if (pending.kind === "bot") return { kind: "bot", matchId, outcome, startedAt };
  if (pending.kind === "online" && typeof pending.code === "string") {
    return {
      kind: "online",
      code: pending.code,
      slot: pending.slot === 0 || pending.slot === 1 ? pending.slot : undefined,
      matchId,
      outcome,
      startedAt,
    };
  }
  return null;
}
function newRankedMatchId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `m-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  }
}
// aviso de fechamento (X do app, voltar, recarregar, fechar
// a aba) sai pela ação normal do servidor, que trata aviso
// repetido sem descontar duas vezes. Se o aviso não sair, a
// varredura do servidor pega quem sumiu e desconta do mesmo
// jeito.
function saveRankedPending(pending: RankedPending | null) {
  savedGame.rankedMatch = pending;
}

// Tela cheia de verdade nem sempre é liberada: dentro do app o jogo
// roda numa janelinha (iframe/webview) sem permissão de tela cheia,
// então o pedido é recusado e antes o botão ⛶ parecia morto — o erro
// era engolido em silêncio. Agora o pedido devolve se entrou mesmo;
// se o app bloquear, o botão expande a arena pra ocupar toda a área
// disponível (modo expandido) e avisa na tela. Tocar de novo volta.
type FsElement = HTMLElement & { webkitRequestFullscreen?: () => void };
type FsDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
};

function nativeFullscreenElement(): Element | null {
  const d = document as FsDocument;
  return document.fullscreenElement ?? d.webkitFullscreenElement ?? null;
}

// Tenta entrar em tela cheia de verdade (no elemento do jogo e, se
// não der, na página toda). Devolve true só se entrou mesmo.
async function requestNativeFullscreen(el?: HTMLElement | null): Promise<boolean> {
  if (nativeFullscreenElement()) {
    lockPortrait();
    return true;
  }
  const candidates: FsElement[] = [];
  if (el) candidates.push(el as FsElement);
  if (document.documentElement !== el) {
    candidates.push(document.documentElement as FsElement);
  }
  // janelinha sem permissão: nem adianta pedir, vai pro expandido
  const anyWebkit = candidates.some((c) => typeof c.webkitRequestFullscreen === "function");
  if (document.fullscreenEnabled === false && !anyWebkit) return false;
  for (const candidate of candidates) {
    try {
      if (candidate.requestFullscreen) {
        // navigationUI "hide" esconde as barras do navegador no Android
        try {
          await candidate.requestFullscreen({
            navigationUI: "hide",
          } as FullscreenOptions);
        } catch {
          await candidate.requestFullscreen();
        }
      } else if (candidate.webkitRequestFullscreen) {
        candidate.webkitRequestFullscreen();
      } else {
        continue;
      }
    } catch {
      continue;
    }
    if (nativeFullscreenElement()) {
      lockPortrait();
      return true;
    }
    // tem webview que aceita o pedido mas não entra: confirma de novo
    await new Promise((r) => setTimeout(r, 80));
    if (nativeFullscreenElement()) {
      lockPortrait();
      return true;
    }
  }
  return false;
}

async function exitNativeFullscreen(): Promise<void> {
  try {
    const d = document as FsDocument;
    if (document.exitFullscreen) await document.exitFullscreen();
    else d.webkitExitFullscreen?.();
  } catch {
    /* já saiu ou o app não deixa: o aviso na tela explica */
  }
}

// Pedido silencioso ao começar a partida (JOGAR...): se o
// aparelho liberar, entra em tela cheia; se bloquear, nada muda —
// quem expande o jogo é o botão ⛶, que o jogador apertou querendo.
function goFullscreen() {
  void requestNativeFullscreen();
}

function lockPortrait() {
  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (o: string) => Promise<void>;
    };
    const p = orientation.lock?.("portrait");
    if (p && p.catch) p.catch(() => {});
  } catch {
    /* palco vertical já mantém o jogo em pé */
  }
}

// ---------- editor de botões (estilo Free Fire) ----------
// Tela cheia por cima do menu: arrasta cada botão (joystick,
// atirar, escudo, kit, granada) pra onde quiser, muda o tamanho do
// botão escolhido (ou de todos de uma vez) e a transparência de
// todos os botões. Cada mudança já salva no perfil na hora, igual
// às outras configurações; "Voltar ao padrão" apaga o layout salvo,
// volta a transparência ao padrão e os botões voltam pro lugar de
// sempre. No mesmo celular, o vermelho usa o mesmo layout
// espelhado pra ponta dele.
// ícones em vetor da prévia (mesmo desenho dos menus novos,
// sem emoji); o atirar fica sem nada no meio, igual ao botão
// na partida: só o anel limpo com o rótulo ATIRAR
const CONTROL_ICON: Record<ControlId, LobbyIconName | null> = {
  joy: "joystick",
  fire: null,
  shield: "escudo",
  kit: "cura",
  grenade: "granada",
};

function ControlsEditor({
  layout,
  opacity,
  onChange,
  onOpacityChange,
  onClose,
}: {
  layout: ControlsLayout | null;
  opacity: number;
  onChange: (layout: ControlsLayout | null) => void;
  onOpacityChange: (opacity: number) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<ControlsLayout>(
    () => layout ?? defaultControlsLayout(window.innerWidth, window.innerHeight),
  );
  const [selected, setSelected] = useState<ControlId>("fire");
  const stageRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ id: ControlId; dx: number; dy: number } | null>(null);

  const apply = (next: ControlsLayout) => {
    setDraft(next);
    onChange(next);
  };

  const moveTo = (id: ControlId, cx: number, cy: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const r = CONTROL_BASE_R[id] * draft[id].scale;
    // não deixa o botão sumir atrás do painel de cima nem pra fora
    // da tela: o centro fica sempre alcançável pelo dedo
    const topLimit = (panelRef.current?.getBoundingClientRect().bottom ?? 0) + r * 0.35;
    const x = Math.max(r, Math.min(rect.width - r, cx));
    const y = Math.max(topLimit, Math.min(rect.height - r, cy));
    apply({
      ...draft,
      [id]: clampSpot({ ...draft[id], x: x / rect.width, y: y / rect.height }),
    });
  };

  const onPointerDown = (id: ControlId) => (e: ReactPointerEvent<HTMLButtonElement>) => {
    unlockAudio();
    setSelected(id);
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    dragRef.current = {
      id,
      dx: draft[id].x * rect.width - (e.clientX - rect.left),
      dy: draft[id].y * rect.height - (e.clientY - rect.top),
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* sem captura, o arrasto segue com os eventos normais */
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    const stage = stageRef.current;
    if (!drag || !stage) return;
    const rect = stage.getBoundingClientRect();
    moveTo(drag.id, e.clientX - rect.left + drag.dx, e.clientY - rect.top + drag.dy);
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  // setas do teclado também movem o botão escolhido (acessibilidade)
  const onKeyDown = (id: ControlId) => (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? 0.04 : 0.01;
    const spot = draft[id];
    if (e.key === "ArrowLeft") apply({ ...draft, [id]: clampSpot({ ...spot, x: spot.x - step }) });
    else if (e.key === "ArrowRight") apply({ ...draft, [id]: clampSpot({ ...spot, x: spot.x + step }) });
    else if (e.key === "ArrowUp") apply({ ...draft, [id]: clampSpot({ ...spot, y: spot.y - step }) });
    else if (e.key === "ArrowDown") apply({ ...draft, [id]: clampSpot({ ...spot, y: spot.y + step }) });
    else return;
    e.preventDefault();
  };

  const setScale = (id: ControlId, scale: number) => {
    apply({ ...draft, [id]: clampSpot({ ...draft[id], scale }) });
  };

  // aumenta/diminui todos os botões juntos, mantendo a diferença
  // de tamanho entre eles
  const scaleAll = (factor: number) => {
    const next = {} as ControlsLayout;
    for (const id of CONTROL_IDS) {
      next[id] = clampSpot({ ...draft[id], scale: draft[id].scale * factor });
    }
    apply(next);
  };

  const resetDefault = () => {
    unlockAudio();
    setDraft(defaultControlsLayout(window.innerWidth, window.innerHeight));
    onChange(null);
    onOpacityChange(CONTROLS_OPACITY_DEFAULT);
  };

  const sel = draft[selected];
  // preenchimento azul-gelo das barrinhas (só visual do slider)
  const sizeFill =
    ((sel.scale - CONTROL_SCALE_MIN) / (CONTROL_SCALE_MAX - CONTROL_SCALE_MIN)) * 100;
  const opacityFill =
    ((opacity - CONTROLS_OPACITY_MIN) /
      (CONTROLS_OPACITY_MAX - CONTROLS_OPACITY_MIN)) *
    100;

  return (
    <div className="controls-editor" role="dialog" aria-label="Editar botões da partida">
      <img src={menuWallpaper} alt="" aria-hidden="true" className="menu-wallpaper" />
      <div className="controls-stage" ref={stageRef}>
        {CONTROL_IDS.map((id) => {
          const spot = draft[id];
          const d = CONTROL_BASE_R[id] * spot.scale * 2;
          const icon = CONTROL_ICON[id];
          return (
            <button
              key={id}
              type="button"
              className={`ctl-btn ctl-${id}${selected === id ? " selected" : ""}`}
              style={{
                left: `${spot.x * 100}%`,
                top: `${spot.y * 100}%`,
                width: Math.max(54, d),
                height: Math.max(54, d),
                // prévia da transparência: o botão no editor some
                // do mesmo jeito que vai sumir na partida
                opacity,
              }}
              aria-label={`${CONTROL_LABEL[id]}: arrasta pra mover, toca pra escolher e mudar o tamanho`}
              aria-pressed={selected === id}
              onPointerDown={onPointerDown(id)}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onKeyDown={onKeyDown(id)}
              onFocus={() => setSelected(id)}
            >
              <span
                className="ctl-circle"
                style={{ width: d, height: d }}
                aria-hidden="true"
              >
                {icon ? <LobbyIcon name={icon} className="ctl-glyph" /> : null}
              </span>
              <span className="ctl-label" aria-hidden="true">
                {CONTROL_LABEL[id]}
              </span>
            </button>
          );
        })}
      </div>
      <div className="controls-panel" ref={panelRef}>
        <div className="controls-panel-inner">
          <div className="controls-panel-row controls-head">
            <span className="controls-head-icon" aria-hidden="true">
              <LobbyIcon name="controle" />
            </span>
            <b>EDITAR BOTÕES</b>
            <button type="button" className="controls-done" onClick={onClose}>
              <LobbyIcon name="check" />
              PRONTO
            </button>
          </div>
          <p className="controls-hint">
            Arrasta cada botão pra onde quiser. Toca num botão pra mudar o
            tamanho dele; a transparência vale pra todos. Salva sozinho.
          </p>
          <div className="controls-group">
            <label className="controls-slider-label" htmlFor="ctl-size">
              <span>TAMANHO</span>
              <span className="controls-selected-chip">
                <LobbyIcon name={CONTROL_ICON[selected] ?? "mira"} />
                {CONTROL_LABEL[selected]}
              </span>
              <span className="controls-slider-value">
                {Math.round(sel.scale * 100)}%
              </span>
            </label>
            <input
              id="ctl-size"
              className="controls-slider"
              type="range"
              min={Math.round(CONTROL_SCALE_MIN * 100)}
              max={Math.round(CONTROL_SCALE_MAX * 100)}
              step={5}
              value={Math.round(sel.scale * 100)}
              style={{ "--fill": `${sizeFill}%` } as CSSProperties}
              aria-label={`Tamanho do botão ${CONTROL_LABEL[selected]}`}
              onChange={(e) => setScale(selected, Number(e.target.value) / 100)}
            />
          </div>
          <div className="controls-group">
            <label className="controls-slider-label" htmlFor="ctl-opacity">
              <span>TRANSPARÊNCIA DOS BOTÕES</span>
              <span className="controls-slider-value">
                {Math.round(opacity * 100)}% visível
              </span>
            </label>
            <input
              id="ctl-opacity"
              className="controls-slider"
              type="range"
              min={Math.round(CONTROLS_OPACITY_MIN * 100)}
              max={Math.round(CONTROLS_OPACITY_MAX * 100)}
              step={5}
              value={Math.round(opacity * 100)}
              style={{ "--fill": `${opacityFill}%` } as CSSProperties}
              aria-label="Transparência dos botões na partida"
              onChange={(e) =>
                onOpacityChange(clampControlsOpacity(Number(e.target.value) / 100))
              }
            />
            <div className="controls-slider-captions" aria-hidden="true">
              <span>mais transparente</span>
              <span>menos transparente</span>
            </div>
          </div>
          <div className="controls-panel-row controls-actions">
            <span className="controls-all-label">TODOS</span>
            <button
              type="button"
              className="controls-step"
              aria-label="Diminuir todos os botões"
              onClick={() => scaleAll(0.9)}
            >
              −
            </button>
            <button
              type="button"
              className="controls-step"
              aria-label="Aumentar todos os botões"
              onClick={() => scaleAll(1.1)}
            >
              +
            </button>
            <button type="button" className="controls-reset" onClick={resetDefault}>
              <LobbyIcon name="atualizar" />
              VOLTAR AO PADRÃO
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// histórico do online no perfil (o teu e o do adversário, ao
// tocar nele no Top Regional): vitórias, derrotas, partidas
// jogadas e aproveitamento
function ProfileRecord({
  wins,
  losses,
  whose,
  mode = "online",
}: {
  wins: number;
  losses: number;
  whose: string;
  mode?: "bot" | "online";
}) {
  const played = wins + losses;
  const winRate = played > 0 ? Math.round((wins / played) * 100) : 0;
  return (
    <div
      className="profile-record"
      role="img"
      aria-label={`${whose} na Ranqueada ${mode === "bot" ? "Contra Bot" : "Online"}: ${wins} vitórias, ${losses} derrotas, ${played} partidas jogadas, aproveitamento de ${winRate} por cento`}
    >
      <div className="profile-record-stat wins">
        <small>Vitórias</small>
        <b>{fmtPoints(wins)}</b>
      </div>
      <div className="profile-record-stat losses">
        <small>Derrotas</small>
        <b>{fmtPoints(losses)}</b>
      </div>
      <div className="profile-record-stat played">
        <small>Partidas</small>
        <b>{fmtPoints(played)}</b>
      </div>
      <div className="profile-record-stat rate">
        <small>Aproveitamento</small>
        <b>{played > 0 ? `${winRate}%` : "—"}</b>
      </div>
    </div>
  );
}

// Bloco de progresso do perfil: barra dourada de pontos
// dentro da divisão atual e barra azul-gelo de XP do nível,
// com os números reais do rankOf/profileLevel. No perfil de
// outro jogador (showXp=false) ficam só os pontos: XP é só
// do dono da conta, sem barra nem texto de XP.
function ProfileProgress({
  points,
  level,
  xpInto,
  xpNeed,
  xpToNext,
  showXp = true,
}: {
  points: number;
  level: number;
  xpInto: number;
  xpNeed: number;
  xpToNext: number;
  showXp?: boolean;
}) {
  const rank = rankOf(points);
  const span =
    rank.nextMin !== null ? Math.max(1, rank.nextMin - rank.divisionMin) : 1;
  const pointsPct =
    rank.nextMin !== null
      ? Math.min(
          100,
          Math.max(3, ((points - rank.divisionMin) / span) * 100),
        )
      : 100;
  const xpPct =
    xpNeed > 0 ? Math.min(100, Math.max(3, (xpInto / xpNeed) * 100)) : 3;
  return (
    <div className="profile-progress">
      <div className="profile-progress-row">
        <b className="profile-progress-points">
          <LobbyIcon name="estrela" />
          {fmtPoints(points)} Pontos
        </b>
        <span>
          {rank.nextLabel
            ? `Faltam ${fmtPoints(rank.toNext)} pra ${rank.nextLabel}`
            : "Patente máxima!"}
        </span>
      </div>
      <span className="profile-progress-bar points" aria-hidden="true">
        <span style={{ width: `${pointsPct}%` }} />
      </span>
      {showXp && (
        <>
          <span className="profile-progress-bar xp" aria-hidden="true">
            <span style={{ width: `${xpPct}%` }} />
          </span>
          <div className="profile-progress-row xp-row">
            <span>
              {fmtPoints(xpInto)} / {fmtPoints(xpNeed)} XP
            </span>
            <span>
              Faltam {fmtPoints(xpToNext)} pro Nv. {level + 1}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

// Prévia de frente de cada personagem (tela Personagens e
// destaque no menu), desenhada em vetor no mesmo estilo do
// desenho da partida: o gatinho é o da foto que o dono mandou
// — pretinho, olhos amarelos bravos, orelha e nariz rosas.
// Os animais ficam com os braços pra baixo nas laterais,
// segurando a arma atravessada no corpo, igual ao soldado
// (nada de braços cruzados na barriga).
// Braços dos animais na prévia, na pose do soldado: pra baixo
// nas laterais do corpo, ombrinhos redondos, arma atravessada
// na diagonal e as patinhas nas pontas dela.
function AnimalArms({
  cx,
  arm,
  outline,
  paw,
  // cores da arma atravessada: o Gatinho Preto leva contorno
  // claro/metalizado, senão a arma escura some no pelo preto
  gunBody = "#22262e",
  gunStroke = "#050607",
  gunLight = "#39404d",
  gunDark = "#161a20",
}: {
  cx: number;
  arm: string;
  outline: string;
  paw: string;
  gunBody?: string;
  gunStroke?: string;
  gunLight?: string;
  gunDark?: string;
}) {
  return (
    <>
      <path
        d={`M${cx - 20} 88 Q${cx - 34} 102 ${cx - 26} 114`}
        fill="none"
        stroke={outline}
        strokeWidth="15"
        strokeLinecap="round"
      />
      <path
        d={`M${cx - 20} 88 Q${cx - 34} 102 ${cx - 26} 114`}
        fill="none"
        stroke={arm}
        strokeWidth="11"
        strokeLinecap="round"
      />
      <path
        d={`M${cx + 20} 88 Q${cx + 34} 102 ${cx + 26} 114`}
        fill="none"
        stroke={outline}
        strokeWidth="15"
        strokeLinecap="round"
      />
      <path
        d={`M${cx + 20} 88 Q${cx + 34} 102 ${cx + 26} 114`}
        fill="none"
        stroke={arm}
        strokeWidth="11"
        strokeLinecap="round"
      />
      <circle cx={cx - 23} cy="86" r="8" fill={arm} stroke={outline} strokeWidth="2" />
      <circle cx={cx + 23} cy="86" r="8" fill={arm} stroke={outline} strokeWidth="2" />
      {/* fio de luz nos braços: volume em vez de cor chapada */}
      <path
        d={`M${cx - 23} 86 Q${cx - 35} 100 ${cx - 28} 112 M${cx + 17} 86 Q${cx + 29} 100 ${cx + 22} 112`}
        fill="none"
        stroke="rgba(255,255,255,.28)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {/* arma atravessada no corpo, igual à do soldado:
          trilho, mira, parafusos, nervuras do carregador e
          respiros do quebra-chamas — metal de verdade */}
      <g transform={`rotate(24 ${cx} 104)`}>
        <rect x={cx - 36} y="99" width="58" height="9" rx="4" fill={gunBody} stroke={gunStroke} strokeWidth="1.8" />
        <rect x={cx - 33} y="100.6" width="50" height="2.2" rx="1.1" fill={gunLight} />
        <rect x={cx - 33} y="105.8" width="50" height="1.6" rx="0.8" fill="rgba(0,0,0,.55)" />
        <rect x={cx + 20} y="101" width="18" height="5" rx="2" fill={gunLight} stroke={gunStroke} strokeWidth="1.2" />
        <path
          d={`M${cx + 30} 101.4 v4.2 M${cx + 34} 101.4 v4.2`}
          stroke="rgba(0,0,0,.6)"
          strokeWidth="1.4"
        />
        <rect x={cx - 12} y="107" width="8" height="13" rx="2" fill={gunDark} stroke={gunStroke} strokeWidth="1.2" transform={`rotate(14 ${cx - 8} 108)`} />
        <path
          d={`M${cx - 10.5} 109.5 l1.6 8 M${cx - 7.5} 109.8 l1.6 8`}
          stroke="rgba(255,255,255,.25)"
          strokeWidth="1.2"
        />
        <rect x={cx - 8} y="93" width="12" height="6" rx="2" fill={gunDark} stroke={gunStroke} strokeWidth="1.2" />
        <circle cx={cx + 2} cy="96" r="1.7" fill="#7dd3fc" stroke={gunStroke} strokeWidth="0.8" />
        <path
          d={`M${cx - 26} 97.4 h3 M${cx - 20} 97.4 h3 M${cx - 14} 97.4 h3 M${cx - 8} 97.4 h3`}
          stroke={gunLight}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx={cx - 22} cy="104.6" r="1.1" fill={gunLight} />
        <circle cx={cx - 2} cy="104.6" r="1.1" fill={gunLight} />
        <circle cx={cx + 14} cy="104.6" r="1.1" fill={gunLight} />
      </g>
      <circle cx={cx - 26} cy="114" r="6.5" fill={paw} stroke={outline} strokeWidth="1.8" />
      <circle cx={cx + 26} cy="114" r="6.5" fill={paw} stroke={outline} strokeWidth="1.8" />
    </>
  );
}

function CharacterPreview({
  id,
  className = "",
}: {
  id: CharacterId;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  // Personagens PRO no estilo dos prompts do dono
  // (3D-painted AAA, base metálica com aro brilhando):
  // Rei Dourado e Bebê Stive nas artes que ele mandou/
  // aprovou, Soldado Bravo, Soldado Verde, Raposa Brava,
  // Robô Neon e Ninja Yoru nas artes geradas nesse mesmo
  // estilo — todas embutidas como texto (rei-dourado-art.ts,
  // bebe-stive-art.ts, personagens-pro-art.ts). Gatinhos e
  // Panda seguem no desenho vetorial abaixo, com o mesmo
  // palco PRO nos cartões.
  // só Cão Brian e Bebê Stive (b20270101-39)
  const proArt: Partial<Record<CharacterId, string>> = {
    "bebe-stive": bebeStiveImg,
    "cao-brian": caoBrianImg,
    "alien": alienCard,
    "tung-tung": tungtungCard,
    "homer": homerCard,
    "peter": peterCard,
    "kick": kickCard,
    "coragem": coragemCard,
  };
  const art = proArt[id];
  if (art) {
    return (
      <img
        src={art}
        alt=""
        aria-hidden="true"
        className={`${className} personagem-pro-art${id === "cao-brian" || id === "bebe-stive" ? "" : " personagem-transparente-art"}`}
        draggable={false}
      />
    );
  }
  const panda = id === "panda";
  const white = id === "gata-branca";
  const fur = panda || white ? "#f8fafc" : "#17181d";
  const furDark = panda ? "#17181d" : white ? "#94a3b8" : "#050607";
  const belly = panda ? "#ffffff" : white ? "#fff1f2" : "#26282f";
  const eye = panda ? "#17181d" : white ? "#38bdf8" : "#facc15";
  // braço do gatinho preto um tiquinho mais claro que o corpo,
  // pra aparecer contra o fundo escuro do cartão
  const arm = panda ? "#17181d" : white ? fur : "#2b2e36";
  const furHi = panda || white ? "#ffffff" : "#454a57";
  const furLo = panda || white ? "#cbd5e1" : "#050607";
  const furG = `url(#fur-${uid})`;
  const bellyG = `url(#belly-${uid})`;
  return (
    <svg viewBox="0 0 120 140" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`fur-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={furHi} />
          <stop offset=".5" stopColor={fur} />
          <stop offset="1" stopColor={furLo} />
        </linearGradient>
        <radialGradient id={`belly-${uid}`} cx=".4" cy=".3" r=".95">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".55" stopColor={belly} />
          <stop offset="1" stopColor={panda || white ? "#cbd5e1" : "#101116"} />
        </radialGradient>
      </defs>
      <ellipse cx="60" cy="136" rx="32" ry="5" fill="rgba(0,0,0,.45)" />
      {/* rabinho do lado */}
      {!panda && (
        <path
          d="M84 118 Q108 112 104 88"
          fill="none"
          stroke={fur}
          strokeWidth="11"
          strokeLinecap="round"
        />
      )}
      {/* corpinho */}
      <ellipse cx="60" cy="104" rx="27" ry="29" fill={furG} stroke={furDark} strokeWidth="2.4" />
      <ellipse cx="60" cy="110" rx="16" ry="19" fill={bellyG} />
      {/* fios de pelo: luz de um lado, sombra do outro */}
      <path d="M38 88 Q35 104 39 120" fill="none" stroke="rgba(255,255,255,.30)" strokeWidth="2" strokeLinecap="round" />
      <path d="M82 88 Q85 104 81 120" fill="none" stroke="rgba(0,0,0,.35)" strokeWidth="2" strokeLinecap="round" />
      {/* patinhas de baixo */}
      <ellipse cx="42" cy="131" rx="11" ry="6.5" fill={panda ? "#17181d" : fur} stroke={furDark} strokeWidth="2" />
      <ellipse cx="78" cy="131" rx="11" ry="6.5" fill={panda ? "#17181d" : fur} stroke={furDark} strokeWidth="2" />
      <path
        d="M38 128 v5 M45 128 v5 M74 128 v5 M81 128 v5"
        stroke={panda || white ? "rgba(15,23,42,.35)" : "rgba(255,255,255,.3)"}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {/* braços pra baixo segurando a arma, igual ao soldado;
          no Gatinho Preto a arma leva contorno claro/metalizado
          pra não sumir no pelo preto */}
      {panda || white ? (
        <AnimalArms cx={60} arm={arm} outline={furDark} paw={arm} />
      ) : (
        <AnimalArms
          cx={60}
          arm={arm}
          outline={furDark}
          paw={arm}
          gunBody="#3f4756"
          gunStroke="#cbd5e1"
          gunLight="#e2e8f0"
          gunDark="#232833"
        />
      )}
      {/* coleirinha com sininho */}
      <path
        d="M42 78 Q60 88 78 78"
        fill="none"
        stroke={white ? "#ec4899" : panda ? "#0284c7" : "#dc2626"}
        strokeWidth="5"
        strokeLinecap="round"
      />
      <circle cx="60" cy="85" r="4.6" fill="#facc15" stroke="#92400e" strokeWidth="1.4" />
      {/* orelhas */}
      {panda ? (
        <>
          <circle cx="32" cy="24" r="13" fill="#17181d" />
          <circle cx="88" cy="24" r="13" fill="#17181d" />
          <circle cx="32" cy="24" r="5.5" fill="#33363f" />
          <circle cx="88" cy="24" r="5.5" fill="#33363f" />
        </>
      ) : (
        <>
          <path d="M30 38 L24 8 L52 22 Z" fill={furG} stroke={furDark} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M90 38 L96 8 L68 22 Z" fill={furG} stroke={furDark} strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M33 32 L29.5 16 L46 24 Z" fill="#f9a8c9" />
          <path d="M87 32 L90.5 16 L74 24 Z" fill="#f9a8c9" />
        </>
      )}
      {/* cabecinha grande */}
      <ellipse cx="60" cy="52" rx="35" ry="31" fill={furG} stroke={furDark} strokeWidth="2.4" />
      <path d="M31 40 Q28 58 36 72" fill="none" stroke="rgba(255,255,255,.28)" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M89 40 Q92 58 84 72" fill="none" stroke="rgba(0,0,0,.32)" strokeWidth="2.4" strokeLinecap="round" />
      {!panda && !white && (
        <ellipse cx="46" cy="36" rx="13" ry="7" fill="rgba(255,255,255,.14)" transform="rotate(-18 46 36)" />
      )}
      {white && <ellipse cx="82" cy="36" rx="10" ry="7" fill="#e2e8f0" transform="rotate(16 82 36)" />}
      {panda ? (
        <>
          <ellipse cx="45" cy="50" rx="9" ry="12" fill="#17181d" transform="rotate(18 45 50)" />
          <ellipse cx="75" cy="50" rx="9" ry="12" fill="#17181d" transform="rotate(-18 75 50)" />
          <circle cx="46" cy="49" r="4" fill="#ffffff" />
          <circle cx="74" cy="49" r="4" fill="#ffffff" />
          <circle cx="46.8" cy="49" r="2.2" fill={eye} />
          <circle cx="73.2" cy="49" r="2.2" fill={eye} />
        </>
      ) : (
        <>
          {/* olhos grandes e bravos, iguais aos da foto */}
          <ellipse cx="45" cy="52" rx="8.6" ry="9.6" fill={eye} stroke={furDark} strokeWidth="1.6" />
          <ellipse cx="75" cy="52" rx="8.6" ry="9.6" fill={eye} stroke={furDark} strokeWidth="1.6" />
          <ellipse cx="45" cy="52" rx="2.2" ry="7" fill="#0b0b0d" />
          <ellipse cx="75" cy="52" rx="2.2" ry="7" fill="#0b0b0d" />
          <circle cx="42" cy="47" r="1.8" fill="rgba(255,255,255,.9)" />
          <circle cx="72" cy="47" r="1.8" fill="rgba(255,255,255,.9)" />
          <path
            d="M35 40 L54 45 M85 40 L66 45"
            stroke={white ? "#94a3b8" : "#050607"}
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          {/* bigodinhos */}
          <path
            d="M30 64 L14 60 M30 69 L15 71 M90 64 L106 60 M90 69 L105 71"
            stroke={white ? "rgba(100,116,139,.7)" : "rgba(255,255,255,.5)"}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      )}
      {/* narizinho rosa + boquinha */}
      <path d="M55.5 64 h9 l-4.5 5.5 Z" fill="#f472b6" stroke="#be185d" strokeWidth="1.2" strokeLinejoin="round" />
      <path
        d="M60 69.5 q0 4 -5 4.5 M60 69.5 q0 4 5 4.5"
        fill="none"
        stroke={panda || white ? "rgba(15,23,42,.6)" : "rgba(255,255,255,.45)"}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      {white && (
        <g>
          <path d="M88 14 L76 6 L78 20 Z" fill="#ec4899" stroke="#be185d" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M88 14 L100 6 L98 20 Z" fill="#ec4899" stroke="#be185d" strokeWidth="1.6" strokeLinejoin="round" />
          <circle cx="88" cy="14" r="4" fill="#f472b6" stroke="#be185d" strokeWidth="1.6" />
        </g>
      )}
    </svg>
  );
}


// Ícones do lobby em SVG de traço limpo (sem emoji no menu
// principal): mesmo peso de linha em todos, cor herdada do botão.
type LobbyIconName =
  | "trofeu"
  | "jogador"
  | "camisa"
  | "robo"
  | "dois"
  | "globo"
  | "escudo"
  | "estrela"
  | "play"
  | "ajustes"
  | "raio"
  | "chave"
  | "alerta"
  | "ancora"
  | "check"
  | "engrenagem"
  | "gema"
  | "cadeado"
  | "musica"
  | "controle"
  | "atualizar"
  | "trocar"
  | "sair"
  | "copiar"
  | "expandir"
  | "fechar"
  | "joystick"
  | "mira"
  | "cura"
  | "granada";

function LobbyIcon({
  name,
  className = "",
}: {
  name: LobbyIconName;
  className?: string;
}) {
  const paths: Record<LobbyIconName, ReactNode> = {
    trofeu: (
      <>
        <path d="M7 4h10v5.5a5 5 0 0 1-10 0z" />
        <path d="M7 5.5H4.6a2.6 2.6 0 0 0 2.7 4.5" />
        <path d="M17 5.5h2.4a2.6 2.6 0 0 1-2.7 4.5" />
        <path d="M12 14.5V18" />
        <path d="M8.5 21h7" />
        <path d="M10 18h4l.6 3H9.4z" />
      </>
    ),
    jogador: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4.5 20.5c.8-3.8 3.7-5.8 7.5-5.8s6.7 2 7.5 5.8" />
      </>
    ),
    camisa: (
      <path d="M8.5 4 3.5 7.8 6 11l2-1.2V20h8V9.8l2 1.2 2.5-3.2L15.5 4a3.8 3.8 0 0 1-7 0z" />
    ),
    robo: (
      <>
        <rect x="5" y="9" width="14" height="10" rx="2.5" />
        <path d="M12 9V5.5" />
        <circle cx="12" cy="4" r="1.3" />
        <circle cx="9.3" cy="13.8" r="1.05" fill="currentColor" stroke="none" />
        <circle cx="14.7" cy="13.8" r="1.05" fill="currentColor" stroke="none" />
        <path d="M9.5 16.8h5" />
      </>
    ),
    dois: (
      <>
        <circle cx="9" cy="8.2" r="3.4" />
        <path d="M3 20c.6-3.5 3-5.3 6-5.3s5.4 1.8 6 5.3" />
        <path d="M15.8 5.4a3.4 3.4 0 0 1 0 5.8" />
        <path d="M17.6 15c1.9.7 3.1 2.3 3.5 5" />
      </>
    ),
    globo: (
      <>
        <circle cx="12" cy="12" r="8.8" />
        <path d="M3.2 12h17.6" />
        <path d="M12 3.2c2.6 2.5 3.9 5.5 3.9 8.8s-1.3 6.3-3.9 8.8c-2.6-2.5-3.9-5.5-3.9-8.8s1.3-6.3 3.9-8.8z" />
      </>
    ),
    escudo: (
      <>
        <path d="M12 3l7 2.8v6c0 4.4-2.9 7.4-7 9.2-4.1-1.8-7-4.8-7-9.2v-6z" />
        <path d="M9 11.8l2.1 2.1 3.9-4" />
      </>
    ),
    // estrela cheia (referência do dono pros pontos): preenchida
    // na cor do lugar onde aparece, sem traço vazado
    estrela: (
      <path
        d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z"
        fill="currentColor"
        stroke="none"
      />
    ),
    play: <path d="M7.5 4.8v14.4L19 12z" fill="currentColor" stroke="none" />,
    ajustes: (
      <>
        <path d="M4 8h9.5" />
        <circle cx="16.5" cy="8" r="2.2" />
        <path d="M18.7 8H20" />
        <path d="M4 16h3.5" />
        <circle cx="10.5" cy="16" r="2.2" />
        <path d="M12.7 16H20" />
      </>
    ),
    raio: <path d="M13 2.5 4.5 13.5H10L9 21.5l8.5-11H12z" />,
    chave: (
      <path d="M14.8 6.2a4.6 4.6 0 0 0-6.1 6.1L3 18l3 3 5.7-5.7a4.6 4.6 0 0 0 6.1-6.1L14 13l-3-3z" />
    ),
    alerta: (
      <>
        <path d="M12 3.5 2.8 20h18.4z" />
        <path d="M12 10v4.6" />
        <circle cx="12" cy="17.4" r="0.9" fill="currentColor" stroke="none" />
      </>
    ),
    ancora: (
      <>
        <circle cx="12" cy="5" r="2.4" />
        <path d="M12 7.4V21" />
        <path d="M7.5 10.5h9" />
        <path d="M4.5 14.5c.6 4 3.6 6.5 7.5 6.5s6.9-2.5 7.5-6.5" />
        <path d="M4.5 14.5 3 17.8M4.5 14.5l3.4.6M19.5 14.5 21 17.8M19.5 14.5l-3.4.6" />
      </>
    ),
    check: <path d="M4.5 12.5 9.8 17.8 19.5 6.5" />,
    engrenagem: (
      <>
        <circle cx="12" cy="12" r="3.4" />
        <path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" />
      </>
    ),
    gema: (
      <>
        <path d="M12 3.2 19 10l-7 10.8L5 10z" />
        <path d="M5 10h14M12 3.2 8.8 10l3.2 10.8L15.2 10z" />
      </>
    ),
    cadeado: (
      <>
        <rect x="5" y="10.5" width="14" height="9.5" rx="1.6" />
        <path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" />
        <circle cx="12" cy="15.2" r="1.15" fill="currentColor" stroke="none" />
      </>
    ),
    musica: (
      <>
        <path d="M9 18.2V6l10-2v11.2" />
        <circle cx="6.4" cy="18.2" r="2.6" />
        <circle cx="16.4" cy="15.2" r="2.6" />
      </>
    ),
    controle: (
      <>
        <path d="M7.2 8h9.6a5 5 0 0 1 4.9 6.1l-.7 2.4a2.7 2.7 0 0 1-4.6 1.2L14.6 16H9.4l-1.8 1.7A2.7 2.7 0 0 1 3 16.5l-.7-2.4A5 5 0 0 1 7.2 8z" />
        <path d="M7.5 11.2v3M6 12.7h3" />
        <circle cx="16" cy="11.4" r="0.95" fill="currentColor" stroke="none" />
        <circle cx="18.3" cy="13.7" r="0.95" fill="currentColor" stroke="none" />
      </>
    ),
    atualizar: (
      <>
        <path d="M20 12a8 8 0 1 1-2.3-5.6" />
        <path d="M20.2 3.8v4.4h-4.4" />
      </>
    ),
    trocar: (
      <>
        <circle cx="9" cy="8" r="3.4" />
        <path d="M3.2 19.6c.7-3.2 3-4.9 5.8-4.9 1.5 0 2.8.5 3.9 1.5" />
        <path d="M15.5 4.8h5.2M18.6 2.7l2.1 2.1-2.1 2.1" />
        <path d="M20.7 11.2h-5.2M17.6 9.1l-2.1 2.1 2.1 2.1" />
      </>
    ),
    sair: (
      <>
        <path d="M14 4h4.5a1.5 1.5 0 0 1 1.5 1.5v13A1.5 1.5 0 0 1 18.5 20H14" />
        <path d="M10.5 16.5 15 12l-4.5-4.5" />
        <path d="M15 12H3.5" />
      </>
    ),
    copiar: (
      <>
        <rect x="8.5" y="8.5" width="11" height="12" rx="1.6" />
        <path d="M15.5 8.5v-3a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 5.5v9A1.5 1.5 0 0 0 6 16h2.5" />
      </>
    ),
    expandir: (
      <>
        <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
      </>
    ),
    fechar: (
      <>
        <path d="M5.5 5.5l13 13M18.5 5.5l-13 13" />
      </>
    ),
    joystick: (
      <>
        <path d="M12 14.5V8" />
        <circle cx="12" cy="5.6" r="2.7" />
        <path d="M3.8 20.5h16.4l-2.1-5a2 2 0 0 0-1.8-1.2H7.7a2 2 0 0 0-1.8 1.2z" />
      </>
    ),
    mira: (
      <>
        <circle cx="12" cy="12" r="6.8" />
        <path d="M12 2.8v4M12 17.2v4M2.8 12h4M17.2 12h4" />
        <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
      </>
    ),
    cura: <path d="M9.2 3.8h5.6v5.4h5.4v5.6h-5.4v5.4H9.2v-5.4H3.8V9.2h5.4z" />,
    granada: (
      <>
        <circle cx="10.8" cy="15.2" r="6.3" />
        <path d="M13.8 10.2 16 7.8" />
        <path d="M14.6 5h5M17.1 5v3.4" />
        <path d="M5.6 12.6h10.4M5.6 17.8h10.4" />
      </>
    ),
  };
  return (
    <svg
      className={`lobby-icon ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}

// Linha de jogador na tela Amigos (resultado da busca,
// pedido recebido/enviado e amigo): foto pública ou inicial,
// nome com selo se tiver, patente, nível e ID — sem emoji.
// Tocar no jogador abre o perfil dele (com o ID e copiar,
// v220); os botões de ação ficam fora desse toque.
function FriendRow({
  card,
  onOpenProfile,
  children,
}: {
  card: FriendCard;
  onOpenProfile?: (card: FriendCard) => void;
  children?: ReactNode;
}) {
  const rank = rankOf(card.points);
  // servidor manda só o Nv. público, sem XP do outro (v221)
  const lvl = { level: card.level };
  const main = (
    <>
      <span className="friend-avatar" aria-hidden="true">
        {card.avatarUrl ? (
          <img src={card.avatarUrl} alt="" />
        ) : (
          <span>{(card.name.trim()[0] ?? "?").toUpperCase()}</span>
        )}
      </span>
      <span className="friend-main">
        <b className="friend-name">
          {card.verified && <VerifiedBadge />}
          <span>{card.name}</span>
        </b>
        <small className="friend-sub">
          <RankEmblem name={rank.name} pips={rank.divIdx + 1} />
          {card.rank} · Nv. {lvl.level} · ID {card.playerId}
        </small>
      </span>
    </>
  );
  return (
    <li className="friend-row">
      {onOpenProfile ? (
        <button
          type="button"
          className="friend-open"
          aria-label={`Ver o perfil de ${card.name}: ${card.rank}, Nv. ${lvl.level}, ID ${card.playerId}. Toca pra abrir.`}
          onClick={() => onOpenProfile(card)}
        >
          {main}
        </button>
      ) : (
        main
      )}
      {children}
    </li>
  );
}

// Silhueta limpa de cada arma (grade da Ranqueada BR):
// desenho próprio em vetor, uma forma reconhecível por arma
// — AK com carregador curvo, escopeta com pump, P40 compacta
// de carregador reto, MP5 fina, P90 bullpup e Thompson com
// tambor redondo. Só ícone: dano/tiro continuam no game.ts.
function WeaponSilhouette({ id }: { id: WeaponId }) {
  const shapes: Record<WeaponId, ReactNode> = {
    fuzil: (
      <>
        <path d="M3 15h13l3-2h17l2 2h24l1 3H40l-2 4h-7l-2-4H17l-3 5H8l3-5H3z" />
        <path d="M63 14h27v3H63zM84 10h3v5h-3zM38 9h9l1 4H37z" />
        <path d="M34 22h7l3 10h-7zM22 22h6l-2 8h-6z" />
      </>
    ),
    escopeta: (
      <>
        <path d="M3 14h15l4-2h18v6H24l-4 6H9l4-6H3z" />
        <path d="M40 12h49v4H40zM43 18h24v5H43zM82 9h3v4h-3z" />
        <path d="M28 22h6l-2 8h-6z" />
      </>
    ),
    p40: (
      <>
        <path d="M8 13h10l3-3h30l8 3h18v4H59l-2 5h-9l-1-5H25l-3 5h-7l3-5H8z" />
        <path d="M77 14h14v3H77zM38 22h6v12h-6zM24 22h5l-2 7h-5z" />
      </>
    ),
    mp5: (
      <>
        <path d="M5 14h14l3-2h28l3 2h17v4H53l-2 4h-8l-1-4H24l-3 5h-7l3-5H5z" />
        <path d="M70 13h20v5H70zM34 22h7l2 9h-7zM20 22h5l-2 7h-5zM40 8h8v4h-8z" />
      </>
    ),
    p90: (
      <>
        <path d="M12 11h48l10 5v7H58l-4 5H34l-5-5H16l-4 6h-7l5-8v-6z" />
        <path d="M70 14h20v4H70zM20 8h38v3H20zM38 23h12l-3 7H40z" />
      </>
    ),
    thompson: (
      <>
        <path d="M3 15h16l4-3h25l3 3h22v4H51l-2 4H39l-2-4H22l-4 6H8l4-6H3z" />
        <path d="M73 14h18v3H73zM58 19h5v9h-5zM24 23h6l-2 8h-6z" />
        <circle cx="43" cy="26" r="7" />
        <circle cx="43" cy="26" r="2.6" fill="rgba(8,12,18,0.85)" />
      </>
    ),
  };
  return (
    <svg
      className="weapon-silhouette"
      viewBox="0 0 96 36"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      {shapes[id]}
    </svg>
  );
}

function BravoGame() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<Game | null>(null);
  const [screen, setScreen] = useState<Screen>("menu");
  const [weapon, setWeapon] = useState<WeaponId>(() => settings.weapon);
  const [robotWeapon, setRobotWeapon] = useState<WeaponId>("fuzil");
  // personagem do bot no treino Contra Bot (b20270101-43,
  // dono: "no Contra Bot escolher personagem do jogador e
  // do bot"): "aleatorio" sorteia como antes; escolher um
  // fixa ele no treino. Na Ranqueada Contra Bot continua
  // sorteado, pra valer igual pra todo mundo
  const [botCharacter, setBotCharacter] = useState<
    CharacterId | "aleatorio"
  >("aleatorio");
  const [redWeapon, setRedWeapon] = useState<WeaponId>(() => settings.redWeapon);
  const [menuView, setMenuView] = useState<MenuView>("home");
  // modo escolhido na fileira do lobby: o botão JOGAR grande
  // abre a tela do modo (arma/dificuldade/sala, v200); o
  // botão Ajustes abre só as Configurações
  const [homeMode, setHomeMode] = useState<
    "bot" | "local" | "online" | "sala"
  >("online");
  // dois tipos de ranqueada (v226), escolhidos no lobby:
  // "bot" contra a IA, "online" só contra pessoa real.
  // Pontos/histórico/Top separados por modo. O modo
  // escolhido fica salvo no perfil (settings.rankedKind):
  // é ele que decide qual patente/pontos o menu mostra, e
  // sair e reabrir o jogo mantém a patente colocada no menu
  // em vez de voltar sempre pra Ranqueada Online.
  const [rankedKind, setRankedKind] = useState<RankedKind>(
    () => settings.rankedKind,
  );
  const rankedKindRef = useRef(rankedKind);
  rankedKindRef.current = rankedKind;
  const pickRankedKind = useCallback((kind: RankedKind) => {
    setRankedKind(kind);
    rankedKindRef.current = kind;
    updateSettings({ rankedKind: kind });
    // grava na conta na hora, sem esperar o salvamento
    // agendado: sair do jogo logo depois de tocar no modo
    // não perde a escolha (e a cópia no aparelho segura
    // mesmo se a rede não deixar gravar agora)
    void flushProfileSettings();
  }, []);
  const [topMode, setTopMode] = useState<RankedKind>("online");
  const topModeRef = useRef(topMode);
  topModeRef.current = topMode;
  // desenho do visual equipado (soldado, animal ou Ninja),
  // salvo no perfil; o do vermelho é o visual do segundo
  // jogador do X1 Local, escolhido na mesma lista unificada
  const [character, setCharacter] = useState<CharacterId>(() =>
    loadCharacter("character"),
  );
  const [redCharacter, setRedCharacter] = useState<CharacterId>(() =>
    loadCharacter("redCharacter"),
  );
  // Rei Dourado equipado (skin Dourada do Mestre), guardado
  // no perfil; os outros visuais moram no desenho acima. Um
  // visual só por vez: equipar um troca o outro.
  const [skin, setSkin] = useState<SkinId>(() => loadSkin());
  // filtro da tela Personagens: Todos | Liberados | Bloqueados
  const [visualFilter, setVisualFilter] = useState<
    "todos" | "liberados" | "bloqueados"
  >("todos");
  // emojis pra se comunicar com o adversário (só no online):
  // toca no botão 😊 na partida e os emojis aparecem pra escolher
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [fpsCap, setFpsCap] = useState<FpsCap>(() => settings.fps);
  // gráficos: Alto por padrão (luz, sombra e efeitos de tiro);
  // Baixo volta ao visual antigo e leve, nas Configurações
  const [graphics, setGraphics] = useState<GraphicsMode>(() => settings.graphics);
  // contador de FPS na partida: ativado por padrão, desliga nos Ajustes
  const [showFps, setShowFps] = useState<boolean>(() => settings.showFps);
  // música do menu e de ação na partida: ligada por padrão, desliga
  // nos Ajustes (os sons de tiro continuam sempre)
  const [musicOn, setMusicOn] = useState<boolean>(() => settings.musicOn);
  // layout personalizado dos botões (editor nos Ajustes),
  // salvo no perfil; null = posições/tamanhos padrão
  const [controlsLayout, setControlsLayout] = useState<ControlsLayout | null>(() =>
    loadControlsLayout(),
  );
  // transparência dos botões na partida (barrinha no editor),
  // salva no perfil; padrão 45% visível, dá pra aumentar até 100%
  const [controlsOpacity, setControlsOpacity] = useState<number>(() =>
    loadControlsOpacity(),
  );
  const [editingControls, setEditingControls] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>(
    () => settings.difficulty,
  );
  // dificuldade do Bot escolhida só na tela Contra Bot
  // (Fácil/Normal/Difícil; no lobby não tem mais seletor):
  // vale na hora e fica salva no perfil; a Ranqueada segue
  // automática pela patente
  const pickDifficulty = useCallback((value: Difficulty) => {
    setDifficulty(value);
    updateSettings({ difficulty: value });
  }, []);
  const [arena, setArena] = useState<ArenaId>(() => settings.arena);
  const [joinCode, setJoinCode] = useState("");
  // busca de partida online (matchmaking): procurando adversário agora
  const [searching, setSearching] = useState(false);
  // busca em andamento é de qual ranqueada: bot conta 10s e
  // entra contra a IA; online procura pessoa real por 20s
  const [searchKind, setSearchKind] = useState<RankedKind>("online");
  const searchKindRef = useRef<RankedKind>("online");
  // online procurou 20s e não achou ninguém: fica na tela
  // da busca mostrando "Adversário não encontrado", sem
  // cair pra IA e sem perder ponto
  const [searchNotFound, setSearchNotFound] = useState(false);
  const [searchSecs, setSearchSecs] = useState(0);
  // COMEÇAR apertado com o resultado da ranqueada anterior
  // ainda registrando no servidor: guarda o tipo escolhido e
  // entra sozinho assim que o registro fechar, em vez de o
  // botão parecer morto (o aviso dessa trava não aparecia na
  // tela da ranqueada e nada acontecia ao apertar)
  const [rankedWaiting, setRankedWaiting] = useState<RankedKind | null>(null);
  const rankedWaitStartRef = useRef<(kind: RankedKind) => void>(() => {});
  const searchIdRef = useRef(0);
  const searchStartRef = useRef(0);
  const searchStartDateRef = useRef(0);
  // queda pro Bot quando o prazo da busca acaba (atualizado a cada
  // render pra nunca usar arma/arena velha de um fechamento antigo)
  const searchFallbackRef = useRef<() => void>(() => {});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [savedRoom, setSavedRoom] = useState<RoomInfo | null>(() => loadSavedRoom());
  const [phase, setPhase] = useState<Phase>("menu");
  const [scores, setScores] = useState({ me: 0, opp: 0 });
  const [winnerMe, setWinnerMe] = useState<boolean | null>(null);
  const [showEnd, setShowEnd] = useState(false);
  const [oppOnline, setOppOnline] = useState(true);
  // nome do jogador rival online (pessoa real), vindo do servidor
  const [oppName, setOppName] = useState<string | null>(null);
  // selo de verificado do rival, provado pelo servidor na sala
  const [oppVerified, setOppVerified] = useState(false);
  const [oppLeft, setOppLeft] = useState(false);
  const [connLost, setConnLost] = useState(false);
  // ping da partida (pedido do dono: "Coloca pra ver o ping"):
  // ida e volta até o servidor medida numa ação leve (sem banco),
  // só na partida online e na busca — contra o Bot a partida é
  // 100% local e o ping é 0ms fixo, sem medir rede nenhuma.
  // Medir no sync misturava o trabalho do servidor no número e
  // o ping parecia maior que o da conexão. A primeira chamada
  // de cada partida é só aquecimento (conexão fria) e não entra
  // no perfil; o valor mostrado é a mediana das amostras
  // recentes, pra um pico isolado não envenenar o indicador.
  const [pingMs, setPingMs] = useState<number | null>(null);
  const pingSamplesRef = useRef<{ at: number; rtt: number }[]>([]);
  const notePing = useCallback((rttMs: number) => {
    if (!Number.isFinite(rttMs) || rttMs < 0) return;
    const now = performance.now();
    const samples = pingSamplesRef.current.filter((x) => now - x.at < 8000);
    samples.push({ at: now, rtt: Math.min(rttMs, 3000) });
    pingSamplesRef.current = samples.slice(-7);
    const sorted = pingSamplesRef.current.map((x) => x.rtt).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)] ?? rttMs;
    setPingMs(Math.round(median));
  }, []);
  const resetPing = useCallback(() => {
    // amostras da busca/partida anterior ainda valem se são
    // recentes: o chip já abre com o ping de verdade em vez de
    // "medindo" ou de um número frio
    const last = pingSamplesRef.current[pingSamplesRef.current.length - 1];
    if (!last || performance.now() - last.at > 8000) {
      pingSamplesRef.current = [];
      setPingMs(null);
    }
  }, []);
  // manda um sync na hora (tiro/escudo/granada/emoji não esperam
  // o próximo tique do relógio de sincronização)
  const syncNowRef = useRef<(() => void) | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  // a partida contra o bot conta rank? Só quando ela veio da busca
  // online (não achou jogador e caiu contra o Bot). Treino pelo
  // menu Robô não conta pontos nem patente. O estado espelha o ref
  // pra tela saber na hora se sair dessa partida perde ponto
  const botRankedRef = useRef(false);
  const [botRanked, setBotRanked] = useState(false);
  // aviso no menu depois de abandonar a ranqueada: quantos pontos
  // perdeu e com quantos ficou (some tocando nele)
  const [forfeitMsg, setForfeitMsg] = useState("");
  // abandonou a ranqueada fechando o jogo: a perda de derrota fica
  // devendo até o perfil carregar do servidor (senão o total antigo
  // do perfil desfaria a perda) ou até voltar pro menu
  const forfeitOwedRef = useRef(false);
  // já abandonou a partida atual pelo botão Sair: o sync que ainda
  // chega enquanto sai não pode contar ponto de novo nela
  const forfeitedRef = useRef(false);
  // partida ranqueada registrada no servidor em andamento agora:
  // é ela que o aviso de fechamento (X, voltar, recarregar,
  // fechar a aba) abandona no servidor na hora
  const rankedMatchRef = useRef<RankedPending | null>(null);
  // a ranqueada tá valendo agora (jogando de verdade: não é
  // busca, entrada nem contagem, não acabou, rival não saiu):
  // fechar nesse estado é abandono e perde a derrota
  const rankedActiveRef = useRef(false);
  // quando a ranqueada atual foi registrada (contra o Bot, sair
  // ainda na contagem não conta derrota: a partida nem começou)
  const rankedStartedAtRef = useRef(0);
  // fechamento da ranqueada anterior ainda a caminho do
  // servidor: registrar a próxima espera ele chegar, pra
  // vitória já decidida não virar abandono da partida antiga
  const rankedSettleInFlightRef = useRef<Promise<unknown> | null>(null);
  // abriu com ranqueada pendente da chave do perfil anterior: enquanto o
  // abandono não desconta no servidor, nenhum sync de menu manda
  // o total antigo pra lá (ele ressuscitaria os pontos)
  const rankedGateRef = useRef(loadRankedPending() !== null);
  // desfecho de ranqueada que ainda não chegou no servidor (rede
  // falhou no fim da partida): tenta de novo no menu, pra
  // varredura de abandono não descontar partida já terminada
  const rankedRetryRef = useRef<{
    action: "resolve" | "forfeit";
    pending: RankedPending;
    outcome?: "won" | "lost" | "cancelled";
  } | null>(null);
  // sair da partida atual (botão Sair da tela): o gesto de voltar
  // no meio da ranqueada usa o mesmo caminho, com o mesmo desconto
  const exitMatchRef = useRef<() => void>(() => {});
  const screenRef = useRef(screen);
  screenRef.current = screen;
  // fase da sala espelhada em ref pro relógio do sync decidir o
  // ritmo sem reiniciar o efeito a cada mudança de fase
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  // placar espelhado em ref pro aviso de fechamento: placar já
  // decidido (4 rodadas) nunca vira abandono ao fechar o jogo
  const scoresRef = useRef(scores);
  scoresRef.current = scores;
  const [botEnd, setBotEnd] = useState<{
    won: boolean;
    me: number;
    opp: number;
    ranked: boolean;
    // nome do adversário IA daquela partida, pra tela final
    name: string;
    // partida do modo Duo: tela final fala do duo, não de um bot só
    duo?: boolean;
  } | null>(null);
  const [localEnd, setLocalEnd] = useState<{ winner: number; me: number; opp: number } | null>(null);
  // tela final com a arena no fundo (pedido do dono,
  // 2026-12-27): quando ela entra em qualquer modo, o canvas
  // para de desenhar o anúncio e a barrinha e vira só o fundo
  // — arena da última rodada e lutadores atrás da faixa
  // VITÓRIA!/DERROTA! e do placar. Na revanche ela sai e o
  // canvas volta ao normal
  useEffect(() => {
    gameRef.current?.setEndOverlayShown(
      showEnd || botEnd !== null || localEnd !== null,
    );
  }, [showEnd, botEnd, localEnd]);
  // pontos do jogador e quanto a última partida
  // rendeu (+pontos, -pontos ou 0 no piso de 1.000), pra tela final
  const tokenRef = useRef(loadToken());
  const [points, setPoints] = useState<number>(() => loadPoints());
  // pontos da Ranqueada Contra Bot, separados dos do Online
  const [pointsBot, setPointsBot] = useState<number>(
    () => savedGame.pointsBot ?? loadPoints(),
  );
  const pointsBotRef = useRef<number | null>(null);
  if (pointsBotRef.current === null) pointsBotRef.current = pointsBot;
  // XP do nível do perfil (servidor manda; aqui é só o cache pra
  // mostrar nome + patente + nível lá em cima já na abertura)
  const [profileXp, setProfileXp] = useState<number>(() => loadXp());
  const profileXpRef = useRef<number | null>(null);
  if (profileXpRef.current === null) profileXpRef.current = profileXp;
  // XP só sobe na mesma conta: sync com cópia velha do
  // servidor não derruba o nível na tela. `force` é a troca
  // de conta (adotar o perfil que entrou, mesmo com XP menor
  // que o da conta anterior neste celular — sem vazar nível).
  const applyProfileXp = useCallback(
    (xp: number | null | undefined, force = false) => {
      if (xp === null || xp === undefined || !Number.isFinite(xp)) return;
      const incoming = Math.max(0, Math.floor(xp));
      const next = force
        ? incoming
        : Math.max(incoming, savedGame.xp ?? 0);
      profileXpRef.current = next;
      setProfileXp(next);
      try {
        savedGame.xp = next;
      } catch {
        /* sem salvar, vale só nesta abertura */
      }
    },
    [],
  );
  // histórico do online + país do perfil (servidor manda; cache
  // local só pra mostrar de cara ao abrir o perfil)
  const [onlineWins, setOnlineWins] = useState<number>(() =>
    loadRecordCount("wins"),
  );
  const [onlineLosses, setOnlineLosses] = useState<number>(() =>
    loadRecordCount("losses"),
  );
  const [country, setCountry] = useState<string>(() => loadCountry());
  const countryRef = useRef(country);
  countryRef.current = country;
  // vitórias/derrotas também só sobem na mesma conta (cópia
  // velha do servidor não apaga histórico na tela); `force`
  // é a troca de conta ao adotar o perfil que entrou
  const applyOnlineRecord = useCallback(
    (
      wins: number | null | undefined,
      losses: number | null | undefined,
      nextCountry?: string | null,
      force = false,
    ) => {
      if (wins !== null && wins !== undefined && Number.isFinite(wins)) {
        const incoming = Math.max(0, Math.floor(wins));
        const next = force ? incoming : Math.max(incoming, savedGame.wins ?? 0);
        setOnlineWins(next);
        try {
          savedGame.wins = next;
        } catch {
          /* sem salvar, vale só nesta abertura */
        }
      }
      if (losses !== null && losses !== undefined && Number.isFinite(losses)) {
        const incoming = Math.max(0, Math.floor(losses));
        const next = force
          ? incoming
          : Math.max(incoming, savedGame.losses ?? 0);
        setOnlineLosses(next);
        try {
          savedGame.losses = next;
        } catch {
          /* sem salvar, vale só nesta abertura */
        }
      }
      if (nextCountry && COUNTRIES.some(([c]) => c === nextCountry)) {
        setCountry(nextCountry);
        countryRef.current = nextCountry;
        try {
          savedGame.country = nextCountry;
        } catch {
          /* sem salvar, vale só nesta abertura */
        }
      }
    },
    [],
  );
  const [botWins, setBotWins] = useState<number>(
    () => savedGame.winsBot ?? loadRecordCount("wins"),
  );
  const [botLosses, setBotLosses] = useState<number>(
    () => savedGame.lossesBot ?? loadRecordCount("losses"),
  );
  const applyBotRecord = useCallback(
    (
      wins: number | null | undefined,
      losses: number | null | undefined,
      force = false,
    ) => {
      if (wins !== null && wins !== undefined && Number.isFinite(wins)) {
        const incoming = Math.max(0, Math.floor(wins));
        const next = force
          ? incoming
          : Math.max(incoming, savedGame.winsBot ?? 0);
        setBotWins(next);
        savedGame.winsBot = next;
      }
      if (losses !== null && losses !== undefined && Number.isFinite(losses)) {
        const incoming = Math.max(0, Math.floor(losses));
        const next = force
          ? incoming
          : Math.max(incoming, savedGame.lossesBot ?? 0);
        setBotLosses(next);
        savedGame.lossesBot = next;
      }
    },
    [],
  );
  const pointsRef = useRef<number | null>(null);
  if (pointsRef.current === null) pointsRef.current = points;
  // pontos do modo: Online e Bot separados, nunca misturam
  const pointsForKind = useCallback(
    (kind: RankedKind): number =>
      normalizePoints(
        (kind === "bot" ? pointsBotRef.current : pointsRef.current) ??
          START_POINTS,
      ),
    [],
  );
  const setPointsForKind = useCallback((kind: RankedKind, total: number) => {
    const next = normalizePoints(total);
    if (kind === "bot") {
      pointsBotRef.current = next;
      setPointsBot(next);
      savedGame.pointsBot = next;
    } else {
      pointsRef.current = next;
      setPoints(next);
      savedGame.points = next;
    }
    return next;
  }, []);
  // resultado da última partida ranqueada, fotografado na hora em
  // que os pontos são dados: a tela final anima a partir daqui e
  // nenhuma atualização posterior de pontos quebra a contagem
  const [pointsResult, setPointsResult] = useState<{
    delta: number;
    total: number;
    seq: number;
    xpGain?: number;
    xpTotal?: number;
  } | null>(null);
  const pointsSeqRef = useRef(0);
  // ranking global: nome escolhido pelo jogador (vazio = ainda não
  // entrou), tabela dos melhores vinda do servidor e estado da tela
  const [playerName, setPlayerName] = useState<string>(() => loadPlayerName());
  const playerNameRef = useRef(playerName);
  playerNameRef.current = playerName;
  const [nameDraft, setNameDraft] = useState<string>(() => loadPlayerName());
  const [leaderboard, setLeaderboard] = useState<Leaderboard | null>(null);
  // perfil de outro jogador aberto tocando nele no Top
  // Regional ou em Amigos/busca (null = o perfil aberto é o
  // teu): banner, país, patente, nível, ID dele com copiar
  // (v220), partidas, vitórias e derrotas. position só vem
  // do Top Regional; returnTo diz pra onde o Voltar leva.
  const [viewedProfile, setViewedProfile] = useState<{
    name: string;
    points: number;
    verified: boolean;
    wins: number;
    losses: number;
    country: string;
    // só o Nv. público: XP de outro jogador não vem do
    // servidor nem aparece no perfil dele (v221)
    level: number;
    playerId: number | null;
    position: number | null;
    returnTo: "ranking" | "friends";
    // modo do Top de onde ele foi aberto (pontos/histórico
    // mostrados são desse modo) + números do outro modo
    mode?: RankedKind;
    pointsBot?: number;
    winsBot?: number;
    lossesBot?: number;
    pointsOnline?: number;
    winsOnline?: number;
    lossesOnline?: number;
  } | null>(null);
  const [rankBusy, setRankBusy] = useState(false);
  const [rankError, setRankError] = useState("");
  // ID numérico do jogador (permanente, servidor manda ao
  // entrar e na tela Amigos) + lista de amigos/pedidos
  const [myPlayerId, setMyPlayerId] = useState<number | null>(null);
  const [friendsData, setFriendsData] = useState<FriendsData | null>(null);
  const [friendsBusy, setFriendsBusy] = useState(false);
  const [friendsError, setFriendsError] = useState("");
  const [friendsMsg, setFriendsMsg] = useState("");
  const [friendIdDraft, setFriendIdDraft] = useState("");
  const [friendSearch, setFriendSearch] = useState<FriendSearch | null>(null);
  const [friendActionBusy, setFriendActionBusy] = useState(false);
  const [copiedPlayerId, setCopiedPlayerId] = useState<number | null>(null);
  // conta do jogador com nome de usuário e senha (sem
  // e-mail), como na v177: Entrar/Criar Conta antes do menu.
  // Ao abrir o jogo, o perfil salvo neste aparelho que já
  // tem senha volta direto pro menu; perfil antigo ainda
  // sem senha define a senha no Entrar com o mesmo nome
  // (a sessão salva aqui prova a posse), sem
  // resetar nada. Vários perfis podem morar no mesmo
  // celular, cada um com pontos, patente, visual e HUD
  // próprios — trocar de conta pede a senha e não apaga nada.
  const [savedProfileKey, setSavedProfileKey] = useState<string>(
    () => savedGame.savedProfileKey ?? "",
  );
  const savedProfileKeyRef = useRef(savedProfileKey);
  savedProfileKeyRef.current = savedProfileKey;
  // portão da conta: "checking" = conferindo o perfil salvo
  // neste aparelho no servidor, "profiles" = tela de
  // Entrar/Criar Conta, "in" = menu
  const [profileState, setProfileState] = useState<
    "checking" | "profiles" | "in"
  >(() => (savedGame.savedProfileKey ? "checking" : "profiles"));
  // perfis salvos neste celular (lista da tela de perfis)
  const [savedProfiles, setSavedProfiles] = useState<SavedProfile[]>(() =>
    loadSavedProfiles(),
  );
  // remoção de perfil deste celular pede dois toques
  const [removeProfileToken, setRemoveProfileToken] = useState("");
  // intenção guardada de quando a chave do perfil cai no meio do caminho
  // pra Ranqueada BR: ao entrar de novo, vai direto pra ela
  // ("view") ou já começa a busca ("play")
  const rankedIntentRef = useRef<"view" | "play" | null>(null);
  const rankedPlayRef = useRef<(() => void) | null>(null);
  // o perfil salvo não conferiu nesta abertura: volta pra tela
  // de perfis sem apagar o perfil salvo neste aparelho
  const [profileRefreshFailed, setProfileRefreshFailed] = useState(false);
  // selo de verificado de influenciador do meu perfil: só o
  // servidor diz (entrar no perfil, sala, busca)
  const [myVerified, setMyVerified] = useState<boolean>(
    () => !!savedGame.savedProfileKey && savedGame.verified,
  );
  const myVerifiedRef = useRef(myVerified);
  myVerifiedRef.current = myVerified;
  const applyMyVerified = useCallback((verified: boolean) => {
    setMyVerified(verified);
    myVerifiedRef.current = verified;
    savedGame.verified = verified;
  }, []);
  // com chave do perfil nesta abertura, só salva pontos depois de
  // buscar o total do servidor (senão um total velho apagaria
  // o que foi jogado na abertura anterior)
  const profileReadyRef = useRef(savedProfileKey === "");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileMsg, setProfileMsg] = useState("");
  // tela de Entrar/Criar Conta: aba aberta, senha digitada
  // (nunca fica salva no aparelho — some ao entrar, trocar
  // de aba ou errar) e mostrar/ocultar a senha
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [passwordDraft, setPasswordDraft] = useState("");
  const [confirmPasswordDraft, setConfirmPasswordDraft] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  // b20261231-9: sem campo de código de recuperação — ele
  // entra só com nome e senha (resgate do servidor no
  // servidor, sem código, ver actions.ts)
  // já entrou nesta abertura (sessão salva conferida ou
  // nome+senha certos): é o que libera o menu e o botão
  // "Voltar pro menu" na tela de trocar de conta. Só ter a
  // sessão salva de um perfil ainda sem senha NÃO libera.
  const [loggedIn, setLoggedIn] = useState(false);
  // v217: se o campo ficou com o nome que a trava anti-imitação
  // sugeriu por engano pro dono (perfil salvo neste celular +
  // números, ex.: danielserra1234 com danielserra salvo aqui),
  // volta pro nome salvo exato e pra aba Entrar — o dono entra
  // na conta dele, nunca numa conta parecida. Nome que também
  // tá salvo aqui (conta de verdade de outra pessoa neste
  // celular) não é mexido.
  useEffect(() => {
    const draft = nameDraft.trim().toLowerCase();
    if (!draft) return;
    if (
      savedProfiles.some(
        (profile) => profile.name.trim().toLowerCase() === draft,
      )
    ) {
      return;
    }
    const saved = savedProfiles.find((profile) => {
      const savedName = profile.name.trim().toLowerCase();
      return (
        savedName.length >= 2 &&
        draft.startsWith(savedName) &&
        /^\d+$/.test(draft.slice(savedName.length))
      );
    });
    if (saved) {
      setNameDraft(saved.name);
      setAuthMode("login");
    }
    // só na abertura: depois o campo é do jogador
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // conta criada/senha definida no menu principal vira toast
  // discreto flutuando sobre a arte (não empurra nada do
  // layout) e some sozinho em 3 segundos; tocar nele fecha
  // antes. Fora do menu (perfis) o aviso fica como está.
  useEffect(() => {
    if (!profileMsg || screen !== "menu" || profileState !== "in" || menuView !== "home") {
      return;
    }
    const t = window.setTimeout(() => setProfileMsg(""), 3000);
    return () => window.clearTimeout(t);
  }, [profileMsg, screen, profileState, menuView]);
  // prova do perfil aberto pra mandar pro servidor: a chave do perfil
  // desta abertura
  const profileProof = useCallback((): {
    profileKey?: string;
  } => {
    if (savedProfileKeyRef.current) {
      return { profileKey: savedProfileKeyRef.current };
    }
    return {};
  }, []);
  // perfil aberto nesta abertura (entrou de verdade)?
  const hasProfile =
    loggedIn && savedProfileKey !== "" && !profileRefreshFailed;
  // trava da Ranqueada BR: sem entrar na conta, volta pra
  // tela de Entrar/Criar Conta em vez de deixar jogar. Devolve
  // true só se o perfil já tá aberto e pode jogar. `force` é
  // quando o servidor recusou a chave do perfil salva.
  const requireProfileForRanked = (
    intent: "view" | "play",
    force = false,
  ): boolean => {
    if (!force && hasProfile) return true;
    rankedIntentRef.current = intent;
    setProfileError("");
    setProfileMsg("");
    setPasswordDraft("");
    setConfirmPasswordDraft("");
    setSavedProfiles(loadSavedProfiles());
    setProfileState("profiles");
    return false;
  };
  // total esperando o perfil carregar pra salvar: vitória/derrota/
  // abandono enquanto o refresh do perfil ainda tá a caminho não
  // pode ser descartado — senão o servidor fica com o total
  // antigo e, ao reabrir, ele desfaz a perda (sair da ranqueada
  // parecia não perder ponto). Fila o total mais novo e salva
  // assim que o perfil carregar.
  const pendingProfileSaveRef = useRef<number | null>(null);
  // salva os pontos no perfil (sem travar o jogo se a rede falhar;
  // o próximo salvamento acerta)
  const saveProfilePoints = useCallback(
    (total: number) => {
      const proof = profileProof();
      if (!proof.profileKey) return;
      // abandono da chave do perfil anterior ainda descontando no
      // servidor: salvar o total antigo agora ressuscitaria os
      // pontos descontados. Espera o desconto fechar.
      if (!profileReadyRef.current || rankedGateRef.current) {
        pendingProfileSaveRef.current = total;
        return;
      }
      pendingProfileSaveRef.current = null;
      void api
        .saveProfile({
          profileKey: proof.profileKey,
          points: total,
          pointsBot: pointsBotRef.current ?? total,
        })
        .catch(() => {});
    },
    [profileProof],
  );
  const flushPendingProfileSave = useCallback(() => {
    const pending = pendingProfileSaveRef.current;
    if (pending === null || !profileReadyRef.current || rankedGateRef.current) return;
    pendingProfileSaveRef.current = null;
    // salva o total vigente, nunca um total velho enfileirado
    // antes de um desconto de abandono
    saveProfilePoints(pointsRef.current ?? pending);
  }, [saveProfilePoints]);
  // manda nome + pontos pro servidor e guarda a tabela que volta;
  // sem internet só falha em silêncio (o próximo sync acerta)
  const syncProfile = useCallback(
    async (name: string, total: number, mode?: RankedKind) => {
    // abandono da chave do perfil anterior ainda descontando: mandar o
    // total antigo pro ranking ressuscitaria os pontos
    if (rankedGateRef.current) return null;
    try {
      // com perfil ativa, manda a prova junto: é ela que mostra
      // que os registros repetidos desse nome são do mesmo jogador
      const proof = profileProof();
      const res = await api.syncProfile({
        token: tokenRef.current,
        name,
        points: total,
        pointsBot: pointsBotRef.current ?? total,
        // XP/histórico provados neste aparelho: se o
        // servidor voltou pra cópia velha (503/reinício), o
        // sync cura o nível/histórico um pedaço por vez
        xp: profileXpRef.current ?? undefined,
        wins: savedGame.wins ?? undefined,
        losses: savedGame.losses ?? undefined,
        winsBot: savedGame.winsBot ?? undefined,
        lossesBot: savedGame.lossesBot ?? undefined,
        mode: mode ?? topModeRef.current,
        ...(proof.profileKey ? { profileKey: proof.profileKey } : {}),
        country: countryRef.current,
      });
      setLeaderboard(res);
      // XP/histórico só valem se o "eu" da tabela é esta conta:
      // registro do aparelho com nome da conta anterior neste
      // celular nunca empresta nível pra conta aberta
      const meEntry = res.players.find((pl) => pl.me);
      if (
        !meEntry ||
        meEntry.name.trim().toLowerCase() === name.trim().toLowerCase()
      ) {
        applyProfileXp(res.myXp);
        // zero das estatísticas online do dono: o servidor
        // avisa e o histórico dele vale como veio (0), sem o
        // "só sobe" daqui segurar as vitórias antigas na
        // tela — era isso que mantinha 7V no Render mesmo
        // com o servidor já zerado. Bot segue só subindo.
        applyOnlineRecord(
          res.myWins,
          res.myLosses,
          res.myCountry,
          res.myOnlineStatsReset === true,
        );
        applyBotRecord(res.myWinsBot, res.myLossesBot);
      }
      if (res.nameReserved) {
        // nome já é de um perfil (ou tá cortado): o servidor não
        // criou jogador novo com ele; o dono entra com o nome
        // dele pra continuar na mesma patente
        setRankError(
          "Esse nome já é de um perfil salvo em outro celular! Entra com tua conta ou escolhe um nome bem diferente pra jogar aqui.",
        );
      } else if (proof.profileKey) {
        setRankError("");
      }
      // o nome do perfil é o nome oficial: se o servidor devolveu o
      // nome completo do perfil e este aparelho estava com outro
      // (ex.: editado no campo antigo do ranking), adota o do perfil
      // pra mostrar o mesmo nome completo em todo lugar
      const me = meEntry;
      if (me && me.name.length >= 2 && me.name !== playerNameRef.current) {
        setPlayerName(me.name);
        setNameDraft(me.name);
        
        try {
          savedGame.playerName = me.name;
        } catch {
          /* sem salvar, vale só nesta abertura */
        }
      }
      return res;
    } catch {
      return null;
    }
    },
    [profileProof, applyProfileXp, applyOnlineRecord, applyBotRecord],
  );
  // trava pra partido contar pontos uma vez só (o sync online repete
  // o fim de partida várias vezes; partida nova libera de novo)
  const pointsAwardedRef = useRef(false);
  // adota o total que o servidor devolveu depois de aplicar o
  // ganho/perda da ranqueada: é a pontuação nova, já descontada
  const adoptServerPoints = useCallback(
    (
      total: number,
      delta?: number,
      xp?: number,
      xpGain?: number,
      kind: RankedKind = "online",
    ) => {
      const next = setPointsForKind(kind, total);
      pointsSeqRef.current += 1;
      if (delta !== undefined) {
        setPointsResult({
          delta,
          total: next,
          seq: pointsSeqRef.current,
          xpGain,
          xpTotal: xp,
        });
      }
      pendingProfileSaveRef.current = null;
      applyProfileXp(xp);
    },
    [applyProfileXp, setPointsForKind],
  );
  const rankedArgs = useCallback(
    (pending: RankedPending) => ({
      matchId: pending.matchId ?? "",
      token: tokenRef.current,
      name: playerNameRef.current,
      kind: pending.kind,
      ...(pending.code ? { code: pending.code } : {}),
      ...(pending.slot !== undefined ? { slot: pending.slot } : {}),
      ...profileProof(),
    }),
    [profileProof],
  );
  // fecha a ranqueada no servidor (vitória, derrota, abandono ou
  // rival que saiu): ele aplica o ganho/perda da patente uma vez
  // só e devolve a pontuação nova. Rede falhou: fica pra tentar
  // de novo no menu, pra partida terminada não virar abandono.
  const settleRankedOnServer = useCallback(
    (
      action: "resolve" | "forfeit",
      pending: RankedPending,
      outcome?: "won" | "lost" | "cancelled",
    ) => {
      const run = (async () => {
      if (!pending.matchId) return null;
      const seqAtStart = pointsSeqRef.current;
      try {
        const res =
          action === "forfeit"
            ? await api.forfeitRankedMatch(rankedArgs(pending))
            : await api.resolveRankedMatch({
                ...rankedArgs(pending),
                outcome: outcome ?? "cancelled",
              });
        if (res.status === "active") {
          // servidor ainda não fechou (trava anti-hacker de
          // vitória): tenta de novo no menu até o ganho entrar
          rankedRetryRef.current = { action, pending, outcome };
          return res;
        }
        if (rankedRetryRef.current?.pending.matchId === pending.matchId) {
          rankedRetryRef.current = null;
        }
        // servidor fechou a partida: só agora a pendência salva
        // some (se ela ainda é desta partida — uma ranqueada nova
        // pode ter começado enquanto o aviso ia e voltava)
        if (res.ok && loadRankedPending()?.matchId === pending.matchId) {
          saveRankedPending(null);
        }
        // adota o total do servidor, menos se outra partida já
        // mexeu nos pontos enquanto o aviso ia e voltava. XP e
        // histórico entram sempre (só sobem na mesma conta):
        // partida fechada pela varredura/outro aviso volta com
        // o XP dela e ele conta na tela/perfil na hora
        if (res.ok) {
          if (pending.kind === "bot") {
            applyBotRecord(res.wins, res.losses);
          } else {
            // zero das estatísticas online do dono: histórico
            // que recomeçou do 0 vale como veio do servidor,
            // sem somar as vitórias antigas deste aparelho
            applyOnlineRecord(
              res.wins,
              res.losses,
              undefined,
              res.onlineStatsReset === true,
            );
          }
        }
        if (res.ok && res.status !== "cancelled") applyProfileXp(res.xp);
        if (
          res.ok &&
          (res.status === "won" || res.status === "lost" || res.status === "forfeited") &&
          pointsSeqRef.current === seqAtStart
        ) {
          adoptServerPoints(
            res.points,
            res.delta,
            res.xp,
            res.xpGain,
            pending.kind,
          );
        }
        return res;
      } catch {
        rankedRetryRef.current = { action, pending, outcome };
        return null;
      }
      })();
      rankedSettleInFlightRef.current = run;
      void run.finally(() => {
        if (rankedSettleInFlightRef.current === run) {
          rankedSettleInFlightRef.current = null;
        }
      });
      return run;
    },
    [
      rankedArgs,
      adoptServerPoints,
      applyOnlineRecord,
      applyBotRecord,
      applyProfileXp,
    ],
  );
  // desfecho que o servidor ainda não fechou (vitória rápida
  // na trava anti-hacker, rede falhou): tenta de novo a cada
  // 8s em qualquer tela — antes só tentava no menu, e quem
  // ficava na tela final/perfil via pontos sem o XP contar
  useEffect(() => {
    const id = window.setInterval(() => {
      const retry = rankedRetryRef.current;
      if (retry) {
        void settleRankedOnServer(retry.action, retry.pending, retry.outcome);
      }
    }, 8_000);
    return () => window.clearInterval(id);
  }, [settleRankedOnServer]);
  // registra a ranqueada no servidor na hora em que ela começa:
  // é esse registro que faz fechar o jogo no meio descontar a
  // derrota mesmo sem voltar pro menu. Se o fechamento da
  // partida anterior ainda tá a caminho, o registro novo espera
  // ele chegar: começar outra não transforma vitória já
  // decidida em abandono da antiga.
  const registerRankedMatch = useCallback(
    (pending: RankedPending) => {
      rankedMatchRef.current = pending;
      // só vira "jogando de verdade" quando a luta começa
      // (efeito da fase/placar); busca/entrada/contagem não conta
      rankedActiveRef.current = false;
      rankedStartedAtRef.current = Date.now();
      saveRankedPending({ ...pending, startedAt: rankedStartedAtRef.current });
      if (!pending.matchId) return;
      const start = () =>
        api.startRankedMatch(rankedArgs(pending)).catch(() => {
          // sem rede agora: a partida começa do mesmo jeito (contra
          // o Bot ela é 100% local e nunca espera o servidor); o
          // desfecho/abandono cria o registro na hora se precisar
        });
      const inFlight = rankedSettleInFlightRef.current;
      if (inFlight) {
        void inFlight.then(start, start);
      } else {
        void start();
      }
    },
    [rankedArgs],
  );
  // rival saiu primeiro (ou a partida nem começou): fecha o
  // registro sem desconto nenhum pra quem ficou
  const cancelRankedMatch = useCallback(() => {
    const pending = rankedMatchRef.current;
    rankedMatchRef.current = null;
    rankedActiveRef.current = false;
    if (pending?.matchId) {
      // pendência fica salva com o desfecho até o servidor
      // confirmar: fechar o jogo antes disso não vira abandono
      saveRankedPending({ ...pending, outcome: "cancelled" });
      void settleRankedOnServer("resolve", pending, "cancelled");
    } else {
      saveRankedPending(null);
    }
  }, [settleRankedOnServer]);
  // aplica ganho/perda de UMA partida ranqueada neste aparelho
  // (animação da tela final). Com registro no servidor, quem
  // soma/desconta de verdade é ele; sem registro (partida antiga)
  // salva no ranking e no perfil do jeito de antes. Partida
  // resolvida apaga a pendência: ninguém perde duas vezes.
  const applyMatchPoints = useCallback(
    (
      won: boolean,
      opts?: {
        skipServerSync?: boolean;
        xpGain?: number;
        kind?: RankedKind;
      },
    ): { delta: number; total: number } => {
      const kind = opts?.kind ?? "online";
      const prev = pointsForKind(kind);
      // ganho/perda conforme a patente atual: baixa ganha muito e
      // perde pouco; alta aperta. Piso de 1.000 (Bronze I)
      const current = rankOf(prev);
      const next = Math.max(
        START_POINTS,
        prev + (won ? current.win : -current.loss),
      );
      setPointsForKind(kind, next);
      pointsSeqRef.current += 1;
      // XP da partida já aparece na tela final e no nível do
      // perfil (vitória +120, derrota jogada até o fim +50,
      // abandono 0), sem esperar o servidor fechar o desfecho
      // — ele pode demorar na trava de vitória rápida/rede, e
      // era isso que fazia parecer que o XP não contava. Só a
      // tela adianta: o cache salvo só grava quando o servidor
      // confirma (applyProfileXp no settle), e se ele fechar
      // diferente o próximo sync acerta o nível mostrado.
      const xpGain = opts?.xpGain ?? 0;
      const xpTotal = (profileXpRef.current ?? 0) + xpGain;
      if (xpGain > 0) {
        profileXpRef.current = xpTotal;
        setProfileXp(xpTotal);
      }
      setPointsResult({
        delta: next - prev,
        total: next,
        seq: pointsSeqRef.current,
        xpGain,
        xpTotal,
      });
      saveRankedPending(null);
      rankedMatchRef.current = null;
      rankedActiveRef.current = false;
      if (!opts?.skipServerSync) {
        // já atualiza o ranking global e o perfil com o total novo
        const name = playerNameRef.current;
        if (name) {
          void syncProfile(name, pointsForKind("online"), kind);
        }
        saveProfilePoints(pointsForKind("online"));
      }
      return { delta: next - prev, total: next };
    },
    [syncProfile, saveProfilePoints, pointsForKind, setPointsForKind],
  );
  const awardPoints = useCallback(
    (won: boolean) => {
      if (pointsAwardedRef.current) return;
      pointsAwardedRef.current = true;
      const pending = rankedMatchRef.current;
      applyMatchPoints(won, {
        skipServerSync: !!pending?.matchId,
        xpGain: won ? 120 : 50,
        kind: pending?.kind ?? "online",
      });
      if (pending?.matchId) {
        // pendência salva com o desfecho até o servidor
        // confirmar: fechar o jogo na tela final não desfaz
        // o ganho/perda nem vira abandono ao reabrir
        saveRankedPending({ ...pending, outcome: won ? "won" : "lost" });
        void settleRankedOnServer("resolve", pending, won ? "won" : "lost");
      }
    },
    [applyMatchPoints, settleRankedOnServer],
  );
  // recado da perda por abandono, mostrado no menu ao voltar:
  // quantos pontos perdeu e a pontuação nova, já descontada
  const showForfeitMsg = useCallback(
    (res: { delta: number; total: number }, rankLabel: string, closedGame: boolean) => {
      setForfeitMsg(
        res.delta < 0
          ? `🏳️ ${closedGame ? "Você abandonou a ranqueada" : "Você saiu da ranqueada"} e perdeu ${fmtPoints(-res.delta)} pontos — igual a uma derrota no ${rankLabel}. Agora você tem ${fmtPoints(res.total)} pontos.`
          : `🏳️ ${closedGame ? "Você abandonou a ranqueada" : "Você saiu da ranqueada"}: derrota no ${rankLabel}, mas teus pontos já estavam no piso de ${fmtPoints(START_POINTS)} — ficou com ${fmtPoints(res.total)} pontos.`,
      );
    },
    [],
  );
  // sair da partida ranqueada em andamento pelo botão Sair (ou
  // pelo voltar): perde os pontos de derrota da patente, uma vez
  // só, descontado no servidor na hora
  const forfeitCurrentRanked = useCallback(() => {
    if (pointsAwardedRef.current) return;
    pointsAwardedRef.current = true;
    forfeitedRef.current = true;
    const pending = rankedMatchRef.current;
    const kind = pending?.kind ?? "online";
    const rankLabel = rankOf(pointsForKind(kind)).label;
    const res = applyMatchPoints(false, {
      skipServerSync: !!pending?.matchId,
      kind,
    });
    showForfeitMsg(res, rankLabel, false);
    if (pending?.matchId) {
      // pendência salva com o abandono até o servidor confirmar:
      // fechar o jogo logo depois de sair não desfaz o desconto
      saveRankedPending({ ...pending, outcome: "forfeited" });
      void settleRankedOnServer("forfeit", pending).then((serverRes) => {
        if (serverRes?.ok && serverRes.status === "forfeited") {
          showForfeitMsg(
            { delta: serverRes.delta, total: serverRes.points },
            rankOf(serverRes.points - serverRes.delta).label,
            false,
          );
        }
      });
    }
  }, [applyMatchPoints, showForfeitMsg, settleRankedOnServer, pointsForKind]);
  // perda devendo de abandono fechando o jogo (detectado ao abrir
  // ou ao começar outra partida): desconta no servidor e mostra
  // o aviso com a pontuação nova já descontada ao voltar
  const owedPendingRef = useRef<RankedPending | null>(null);
  const applyOwedForfeit = useCallback(() => {
    if (!forfeitOwedRef.current) return;
    const pending = owedPendingRef.current;
    if (pending?.matchId) {
      forfeitOwedRef.current = false;
      // desfecho salvo na pendência (saiu pelo Sair, terminou a
      // partida ou o rival saiu primeiro, mas fechou o jogo
      // antes de o servidor confirmar) fecha como ele é; sem
      // desfecho salvo, fechou no meio = abandono
      const settle =
        pending.outcome && pending.outcome !== "forfeited"
          ? settleRankedOnServer("resolve", pending, pending.outcome)
          : settleRankedOnServer("forfeit", pending);
      void settle.then((res) => {
        if (!res?.ok) {
          // sem rede: continua devendo e tenta de novo no menu;
          // o total antigo não vai pro servidor enquanto isso
          forfeitOwedRef.current = true;
          if (!pending.outcome || pending.outcome === "forfeited") {
            setForfeitMsg(
              "🏳️ Você abandonou a ranqueada. Os pontos de derrota vão ser descontados assim que a conexão voltar.",
            );
          }
          return;
        }
        owedPendingRef.current = null;
        rankedGateRef.current = false;
        // só apaga a pendência salva se ela ainda é desta partida
        // (uma ranqueada nova pode ter começado enquanto descontava)
        if (loadRankedPending()?.matchId === pending.matchId) {
          saveRankedPending(null);
        }
        if (res.status === "forfeited") {
          showForfeitMsg(
            { delta: res.delta, total: res.points },
            rankOf(res.points - res.delta).label,
            true,
          );
        } else {
          setForfeitMsg("");
        }
        const name = playerNameRef.current;
        if (name) void syncProfile(name, pointsRef.current ?? res.points);
        saveProfilePoints(pointsRef.current ?? res.points);
      });
      return;
    }
    // pendência antiga, sem registro no servidor: desconta aqui
    // depois que o perfil carregar (o total dela desfaria a perda)
    if (!profileReadyRef.current) return;
    forfeitOwedRef.current = false;
    owedPendingRef.current = null;
    rankedGateRef.current = false;
    const kind = pending?.kind ?? "online";
    const rankLabel = rankOf(pointsForKind(kind)).label;
    const res = applyMatchPoints(false, { kind });
    showForfeitMsg(res, rankLabel, true);
  }, [
    applyMatchPoints,
    showForfeitMsg,
    settleRankedOnServer,
    syncProfile,
    saveProfilePoints,
    pointsForKind,
  ]);
  // começar outra partida (treino, local, busca nova, sala por
  // código) com ranqueada pendente de outra chave do perfil = abandonou
  // ela: perde a derrota no servidor, sem voltar pra sala dela
  const abandonPendingRanked = useCallback((exceptCode?: string) => {
    if (screenRef.current !== "menu") return;
    let pending = loadRankedPending();
    if (!pending) return;
    // reconectar na mesma sala ranqueada não abandona nada:
    // é a mesma partida continuando
    if (exceptCode && pending.kind === "online" && pending.code === exceptCode) {
      return;
    }
    // pendência contra o Bot ainda na contagem: a partida nem
    // começou, cancela sem contar derrota
    if (
      pending.kind === "bot" &&
      !pending.outcome &&
      pending.startedAt &&
      Date.now() - pending.startedAt < 3400
    ) {
      pending = { ...pending, outcome: "cancelled" };
      saveRankedPending(pending);
    }
    if (owedPendingRef.current?.matchId === pending.matchId && forfeitOwedRef.current) {
      applyOwedForfeit();
      return;
    }
    owedPendingRef.current = pending;
    forfeitOwedRef.current = true;
    rankedGateRef.current = true;
    applyOwedForfeit();
  }, [applyOwedForfeit]);
  // abriu o jogo com ranqueada pendente da chave do perfil anterior:
  // fechou no meio (X do app, voltar, recarregar, fechar a aba),
  // então é abandono — desconta a derrota no servidor e mostra o
  // aviso com a pontuação nova já descontada. Não dá pra voltar
  // pra sala dela e continuar como se nada tivesse acontecido.
  const pendingCheckedRef = useRef(false);
  useEffect(() => {
    if (pendingCheckedRef.current) return;
    pendingCheckedRef.current = true;
    let pending = loadRankedPending();
    if (!pending) {
      rankedGateRef.current = false;
      return;
    }
    // fechou ainda na contagem contra o Bot e reabriu já: a
    // partida nem começou, cancela sem contar derrota
    if (
      pending.kind === "bot" &&
      !pending.outcome &&
      pending.startedAt &&
      Date.now() - pending.startedAt < 3400
    ) {
      pending = { ...pending, outcome: "cancelled" };
      saveRankedPending(pending);
    }
    rankedGateRef.current = true;
    owedPendingRef.current = pending;
    forfeitOwedRef.current = true;
    // a sala da partida abandonada não volta: sair dela já era
    const saved = loadSavedRoom();
    if (pending.kind === "online" && saved?.code === pending.code) {
      setSavedRoom(null);
      try {
        savedGame.room = null;
      } catch {
        /* ok */
      }
    }
    if (!pending.outcome || pending.outcome === "forfeited") {
      setForfeitMsg("🏳️ Você abandonou a ranqueada — descontando os pontos de derrota…");
    }
    applyOwedForfeit();
  }, [applyOwedForfeit]);
  // a ranqueada tá valendo agora? Só jogando de verdade:
  // busca, entrada e contagem não contam; partida decidida,
  // rival que saiu primeiro ou tela final não é abandono
  useEffect(() => {
    const onlineLive =
      screen === "online" &&
      !!room?.matched &&
      (phase === "play" || phase === "roundEnd") &&
      !oppLeft &&
      scores.me < WIN_SCORE &&
      scores.opp < WIN_SCORE;
    const botLive = screen === "bot" && botRanked && !botEnd;
    rankedActiveRef.current =
      (onlineLive || botLive) && rankedMatchRef.current !== null;
  }, [screen, room, phase, scores, oppLeft, botRanked, botEnd]);
  // fechar de qualquer jeito no meio da ranqueada perde ponto:
  // X do app, voltar, recarregar e fechar a aba disparam o
  // pagehide, que manda o abandono pro servidor na hora; se o
  // aviso não sair, a varredura do servidor desconta quem
  // sumiu, mesmo sem voltar pro menu. Ir pra segundo plano
  // marca a hora no servidor: voltar rápido continua a
  // partida, ficar fora vira abandono. Enquanto joga contra
  // jogador real, um sinal de vida a cada 10s mostra que
  // continua na partida. Contra o Bot NÃO vai sinal nenhum
  // durante a partida: ela roda 100% neste aparelho, sem rede
  // (ping 0ms) — o registro é antes de começar e os pontos
  // fecham depois que ela termina; fechar o jogo no meio
  // continua sendo abandono pelo aviso do pagehide e pela
  // pendência salva ao reabrir.
  useEffect(() => {
    const onPageHide = () => {
      // partida decidida mas ainda não confirmada pelo servidor
      // (saiu pelo Sair, terminou ou rival saiu): manda o
      // desfecho salvo, pra fechar o jogo não desfazer nada
      const saved = loadRankedPending();
      if (saved?.matchId && saved.outcome) {
        if (saved.outcome === "forfeited") {
          void api.forfeitRankedMatch(rankedArgs(saved)).catch(() => {});
        } else {
          void api
            .resolveRankedMatch({ ...rankedArgs(saved), outcome: saved.outcome })
            .catch(() => {});
        }
        return;
      }
      const pending = rankedMatchRef.current;
      if (!pending?.matchId) return;
      if (pointsAwardedRef.current || forfeitedRef.current) return;
      // fechamento fora de partida não conta derrota: ainda na
      // busca/entrada/contagem, placar já decidido ou fora da
      // tela da partida cancela o registro sem contar nada
      const playingOnline =
        pending.kind === "online" &&
        screenRef.current === "online" &&
        (phaseRef.current === "play" || phaseRef.current === "roundEnd") &&
        scoresRef.current.me < WIN_SCORE &&
        scoresRef.current.opp < WIN_SCORE;
      const playingBot =
        pending.kind === "bot" &&
        screenRef.current === "bot" &&
        Date.now() - rankedStartedAtRef.current >= 3400;
      if (!rankedActiveRef.current || (!playingOnline && !playingBot)) {
        saveRankedPending({ ...pending, outcome: "cancelled" });
        void api
          .resolveRankedMatch({ ...rankedArgs(pending), outcome: "cancelled" })
          .catch(() => {});
        return;
      }
      void api.forfeitRankedMatch(rankedArgs(pending)).catch(() => {});
    };
    const handleHeartbeatResult = (res: {
      ok: boolean;
      status: string;
      delta: number;
      points: number;
      xp?: number;
      xpGain?: number;
    }) => {
      const pending = rankedMatchRef.current;
      if (!pending?.matchId) return;
      if (!res.ok) {
        // registro não chegou no servidor (rede falhou no começo):
        // registra de novo pra o abandono continuar valendo
        void api.startRankedMatch(rankedArgs(pending)).catch(() => {});
        return;
      }
      if (res.status === "forfeited" && !pointsAwardedRef.current) {
        // ficou fora tempo demais: o servidor já descontou a
        // derrota. Mostra o aviso com a pontuação nova e sai.
        pointsAwardedRef.current = true;
        forfeitedRef.current = true;
        rankedMatchRef.current = null;
        rankedActiveRef.current = false;
        saveRankedPending(null);
        adoptServerPoints(res.points, res.delta, res.xp, res.xpGain);
        showForfeitMsg(
          { delta: res.delta, total: res.points },
          rankOf(res.points - res.delta).label,
          true,
        );
        exitMatchRef.current();
      }
    };
    const sendHeartbeat = (hidden: boolean) => {
      const pending = rankedMatchRef.current;
      // contra o Bot é 100% local: nenhum sinal de vida (nem
      // marca de segundo plano) durante a partida
      if (!pending?.matchId || pending.kind === "bot") return;
      if (!rankedActiveRef.current) return;
      if (pointsAwardedRef.current || forfeitedRef.current) return;
      void api
        .rankedHeartbeat({ matchId: pending.matchId, token: tokenRef.current, hidden })
        .then(handleHeartbeatResult)
        .catch(() => {});
    };
    const onVisibility = () => {
      const pending = rankedMatchRef.current;
      if (!pending?.matchId || pending.kind === "bot") return;
      if (!rankedActiveRef.current) return;
      if (pointsAwardedRef.current || forfeitedRef.current) return;
      if (document.hidden) {
        void api
          .rankedHeartbeat({
            matchId: pending.matchId,
            token: tokenRef.current,
            hidden: true,
          })
          .catch(() => {});
      } else {
        sendHeartbeat(false);
      }
    };
    const id = window.setInterval(() => {
      if (!document.hidden) sendHeartbeat(false);
    }, 10_000);
    // voltou pra mesma página depois do pagehide na contagem
    // (o registro foi cancelado sem contar nada): a partida
    // continua valendo com registro novo, sem derrota fantasma
    const onPageShow = () => {
      const saved = loadRankedPending();
      const pending = rankedMatchRef.current;
      if (
        saved?.outcome === "cancelled" &&
        pending?.matchId &&
        saved.matchId === pending.matchId &&
        (screenRef.current === "online" || screenRef.current === "bot") &&
        !pointsAwardedRef.current &&
        !forfeitedRef.current
      ) {
        registerRankedMatch({ ...pending, matchId: newRankedMatchId() });
      }
    };
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [rankedArgs, adoptServerPoints, showForfeitMsg, registerRankedMatch]);
  // Sair da partida pede confirmação: toque acidental não encerra o jogo
  const [confirmExit, setConfirmExit] = useState(false);
  // menu compacto da partida (ícone de pausa no canto): abre
  // Continuar/Sair sem o botão grande de sair na tela. No
  // online e na Ranqueada ele NÃO pausa nada — a partida
  // continua rolando atrás do menu; só treino/Duo/X1 Local
  // (100% neste aparelho, sem rank) congelam de verdade.
  const [pauseOpen, setPauseOpen] = useState(false);
  const confirmTimerRef = useRef<number | null>(null);
  const exitTap = (action: () => void) => {
    unlockAudio();
    if (!confirmExit) {
      setConfirmExit(true);
      if (confirmTimerRef.current !== null) clearTimeout(confirmTimerRef.current);
      // tempo de ler o aviso (na ranqueada ele diz quantos pontos perde)
      confirmTimerRef.current = window.setTimeout(() => setConfirmExit(false), 4000);
      return;
    }
    setConfirmExit(false);
    action();
  };
  useEffect(() => {
    setConfirmExit(false);
    setPauseOpen(false);
  }, [screen]);
  // tela final/rival saiu fecha o menu da partida: ele nunca
  // fica por cima do VITÓRIA!/DERROTA! nem da revanche
  useEffect(() => {
    if (showEnd || botEnd !== null || localEnd !== null || oppLeft) {
      setPauseOpen(false);
    }
  }, [showEnd, botEnd, localEnd, oppLeft]);
  // pausa de verdade só fora do online/ranqueada (ver Game.setPaused)
  useEffect(() => {
    const offlinePause =
      screen === "local" || (screen === "bot" && !botRanked);
    gameRef.current?.setPaused(pauseOpen && offlinePause);
  }, [pauseOpen, screen, botRanked]);

  // Botão ⛶ (tela cheia): tenta a tela cheia de verdade; se o app
  // bloquear (dentro da janelinha dele ela é recusada), expande a
  // arena pra ocupar toda a área disponível, sem aviso na tela.
  // Tocar de novo sai/voltar ao normal.
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [nativeFs, setNativeFs] = useState(false);
  useEffect(() => {
    const onFsChange = () => setNativeFs(!!nativeFullscreenElement());
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("webkitfullscreenchange", onFsChange);
    };
  }, []);
  // o modo expandido vale pro jogo atual e pros próximos (revanche no mesmo celular,
  // trocar de modo): reaplica a cada render, o Game ignora se já está
  useEffect(() => {
    gameRef.current?.setExpanded(expanded);
  });
  const fsActive = expanded || nativeFs;
  const toggleFullscreen = async () => {
    unlockAudio();
    if (nativeFullscreenElement()) {
      await exitNativeFullscreen();
      setNativeFs(false);
      return;
    }
    if (expanded) {
      setExpanded(false);
      gameRef.current?.setExpanded(false);
      return;
    }
    const ok = await requestNativeFullscreen(rootRef.current);
    if (ok) {
      setNativeFs(true);
      return;
    }
    // o app bloqueou a tela cheia de verdade: expande o que dá
    setExpanded(true);
    gameRef.current?.setExpanded(true);
    try {
      window.scrollTo(0, 1);
    } catch {
      /* ok */
    }
  };

  // Durante a partida (online ou robô): sem barra/menu do celular, sem
  // gesto de voltar saindo do jogo e sem recarregar sem querer.
  useEffect(() => {
    if (screen === "menu") return;
    // entrada extra no histórico: o gesto/botão de voltar cai aqui e fica
    try {
      history.pushState({ bravoGuard: true }, "");
    } catch {
      /* ok */
    }
    const onPop = () => {
      // voltar no meio da ranqueada é sair dela: perde os pontos
      // de derrota igual ao botão Sair e volta pro menu com o aviso
      if (
        rankedActiveRef.current &&
        rankedMatchRef.current?.matchId &&
        !pointsAwardedRef.current &&
        !forfeitedRef.current
      ) {
        exitMatchRef.current();
        return;
      }
      try {
        history.pushState({ bravoGuard: true }, "");
      } catch {
        /* ok */
      }
      goFullscreen();
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F5" || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r")) {
        e.preventDefault();
      }
    };
    const block = (e: Event) => e.preventDefault();
    // Nada de pedir tela cheia no meio do toque: quando a tela cheia
    // entra, o Android cancela o toque ativo (pointercancel) e o
    // arrasto do joystick morre — o soldado não anda. Tela cheia só
    // nos toques de botão (JOGAR, criar/entrar, ⛶), nunca no gameplay.
    window.addEventListener("popstate", onPop);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("keydown", onKey);
    document.addEventListener("contextmenu", block);
    document.addEventListener("gesturestart", block);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("contextmenu", block);
      document.removeEventListener("gesturestart", block);
    };
  }, [screen]);

  const roomRef = useRef<RoomInfo | null>(null);
  const eventQueueRef = useRef<NetEvent[]>([]);
  const lastSeqRef = useRef(0);
  const syncInFlightRef = useRef(0);
  const failCountRef = useRef(0);
  // quando a sequência de falhas do sync começou: o aviso "Sem
  // conexão" só aparece com falha sustentada, não em soluço rápido
  const failSinceRef = useRef(0);
  const endTimerRef = useRef<number | null>(null);

  const pickWeapon = (w: WeaponId) => {
    setWeapon(w);
    try {
      updateSettings({ weapon: w });
    } catch {
      /* ok */
    }
  };

  // Personagens: tocar num visual equipa ele — um só por
  // vez. Soldado/animal/Ninja guardam o desenho no
  // personagem e tiram a Dourada; o Rei Dourado guarda a
  // skin Dourada (e o desenho volta pro Soldado Bravo, que
  // é quem aparece se cair abaixo do Mestre).
  const pickVisual = (visual: Visual) => {
    try {
      setCharacter(visual.preview);
      setSkin("padrao");
      updateSettings({ character: visual.preview, skin: "padrao" });
    } catch {
      /* ok */
    }
  };

  const pickRedCharacter = (c: CharacterId) => {
    setRedCharacter(c);
    try {
      updateSettings({ redCharacter: c });
    } catch {
      /* ok */
    }
  };

  const destroyGame = useCallback(() => {
    gameRef.current?.destroy();
    gameRef.current = null;
  }, []);

  // No menu quem aparece é o papel de parede, então não roda jogo
  // atrás dele: economiza bateria/CPU do celular e não trava os
  // timers da busca de partida. O jogo nasce ao entrar num modo.
  const startBackdrop = useCallback(() => {
    destroyGame();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    // pinta no tom da arena em vez de limpar: clearRect num
    // canvas sem alfa vira preto, e preto atrás do menu pode
    // aparecer como piscada na troca de tela
    if (canvas && ctx) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#0b1020";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
  }, [destroyGame]);

  const pickArena = (a: ArenaId) => {
    setArena(a);
    try {
      updateSettings({ arena: a });
    } catch {
      /* ok */
    }
    if (screen === "menu") startBackdrop();
  };

  const pickFps = (fps: FpsCap) => {
    setFpsCap(fps);
    try {
      updateSettings({ fps });
    } catch {
      /* ok */
    }
    if (screen === "menu") startBackdrop();
  };

  const pickGraphics = (mode: GraphicsMode) => {
    setGraphics(mode);
    try {
      updateSettings({ graphics: mode });
    } catch {
      /* ok */
    }
    // vale na hora: se tiver partida rodando, o jogo troca o
    // visual sem reiniciar; no menu, só limpa o fundo
    gameRef.current?.setGraphics(mode);
    if (screen === "menu") startBackdrop();
  };

  const pickMusic = (on: boolean) => {
    setMusicOn(on);
    try {
      updateSettings({ musicOn: on });
    } catch {
      /* ok */
    }
  };

  const pickShowFps = (show: boolean) => {
    setShowFps(show);
    try {
      updateSettings({ showFps: show });
    } catch {
      /* ok */
    }
  };

  // trilha sonora: menu nas telas de menu (e esperando o amigo na
  // sala / tela de fim), ação durante a partida
  useEffect(() => {
    const inMenu =
      screen === "menu" ||
      (screen === "online" && phase === "waiting") ||
      botEnd !== null ||
      localEnd !== null ||
      showEnd;
    setMusic(!musicOn ? null : inMenu ? "menu" : "match");
  }, [screen, phase, botEnd, localEnd, showEnd, musicOn]);

  // Música do menu sem botão: tenta o autoplay audível já na
  // abertura e de novo nos primeiros segundos (e ao voltar pro
  // app). Onde o celular bloqueia som antes de qualquer toque,
  // o primeiro toque natural libera na hora — entrar no perfil
  // chama startMenuMusicFromTap síncrono no toque, e
  // qualquer toque no menu passa por estes ouvintes. Os
  // ouvintes ficam pra sempre: também retomam a música quando
  // volta pro jogo depois de uma interrupção (ligação, trocar de app).
  useEffect(() => {
    const tryAutoplay = () => unlockAudio(false);
    const tryGesture = () => unlockAudio(true);
    tryAutoplay();
    const retries = [150, 500, 1200, 2500, 5000].map((ms) =>
      window.setTimeout(tryAutoplay, ms),
    );
    const opts: AddEventListenerOptions = { capture: true, passive: true };
    window.addEventListener("pointerdown", tryGesture, opts);
    window.addEventListener("pointerup", tryGesture, opts);
    window.addEventListener("touchstart", tryGesture, opts);
    window.addEventListener("touchend", tryGesture, opts);
    window.addEventListener("click", tryGesture, opts);
    window.addEventListener("keydown", tryGesture, opts);
    window.addEventListener("focus", tryAutoplay);
    window.addEventListener("pageshow", tryAutoplay);
    document.addEventListener("visibilitychange", tryAutoplay);
    return () => {
      retries.forEach((t) => clearTimeout(t));
      window.removeEventListener("pointerdown", tryGesture, opts);
      window.removeEventListener("pointerup", tryGesture, opts);
      window.removeEventListener("touchstart", tryGesture, opts);
      window.removeEventListener("touchend", tryGesture, opts);
      window.removeEventListener("click", tryGesture, opts);
      window.removeEventListener("keydown", tryGesture, opts);
      window.removeEventListener("focus", tryAutoplay);
      window.removeEventListener("pageshow", tryAutoplay);
      document.removeEventListener("visibilitychange", tryAutoplay);
    };
  }, []);

  useEffect(() => {
    startBackdrop();
    return () => destroyGame();
    // só na montagem: o fundo do menu é a arena parada
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enterOnline = useCallback(
    (info: RoomInfo) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      destroyGame();
      roomRef.current = info;
      setRoom(info);
      setSavedRoom(info);
      try {
        savedGame.room = info;
      } catch {
        /* ok */
      }
      lastSeqRef.current = 0;
      eventQueueRef.current = [];
      failCountRef.current = 0;
      failSinceRef.current = 0;
      setPhase(info.matched || info.slot === 1 ? "countdown" : "waiting");
      setScores({ me: 0, opp: 0 });
      setWinnerMe(null);
      setShowEnd(false);
      setOppLeft(false);
      setEmojiOpen(false);
      setOppName(null);
      setOppVerified(false);
      setOppOnline(info.slot === 1);
      setConnLost(false);
      setCopied(false);
      setCopyFailed(false);
      pointsAwardedRef.current = false;
      forfeitedRef.current = false;
      setPointsResult(null);
      // ranqueada da busca: registra no servidor na hora em que
      // começa, pra fechar o jogo de qualquer jeito no meio
      // descontar a derrota mesmo sem voltar pro menu. Sala por
      // código é amistosa, não registra nada.
      if (info.matched) {
        const current = rankedMatchRef.current;
        if (!(current?.kind === "online" && current.code === info.code)) {
          // reconexão na mesma sala (reabriu o jogo e voltou):
          // reaproveita o registro da mesma partida, sem criar
          // outro — reconectar não conta derrota nem partida nova
          const saved = loadRankedPending();
          const reuse =
            saved?.kind === "online" &&
            saved.code === info.code &&
            !saved.outcome &&
            saved.matchId
              ? saved.matchId
              : newRankedMatchId();
          registerRankedMatch({
            kind: "online",
            code: info.code,
            slot: info.slot,
            matchId: reuse,
          });
        }
      } else {
        rankedMatchRef.current = null;
        rankedActiveRef.current = false;
      }
      const game = new Game(canvas, {
        mode: "online",
        localSlot: info.slot,
        // rival já na sala: contagem (HUD/botões na hora, sem
        // esperar o 1º sync); sala criada: espera o amigo entrar
        initialPhase: info.matched || info.slot === 1 ? "countdown" : "waiting",
        // barrinha mostra o nome do perfil do jogador (não "VOCÊ");
        // o nome do rival real chega pelo sync (setOppName)
        myName: playerNameRef.current,
        myVerified: myVerifiedRef.current,
        myReward: rewardForPoints(Math.max(pointsForKind("online"), pointsForKind("bot"))),
        myCharacter: resolveLoadout(character, skin, Math.max(pointsForKind("online"), pointsForKind("bot")), Math.max(onlineWins, botWins)).character,
        mySkin: resolveLoadout(character, skin, Math.max(pointsForKind("online"), pointsForKind("bot")), Math.max(onlineWins, botWins)).skin,
        weapon,
        fpsCap,
        graphics,
        showFps,
        controls: controlsLayout,
        controlsOpacity,
        arena: info.arena ?? arena,
        onEvent: (ev) => {
          eventQueueRef.current.push(ev);
          // tiro/escudo/granada/emoji já aconteceu na minha tela
          // no toque (predição local) e sai pro servidor na hora,
          // sem esperar o próximo tique do sync — e sem carregar
          // posição junto se ela acabou de ir (teto de 20x/s)
          syncNowRef.current?.();
        },
        // kit médico: a cura já valeu na minha tela no toque; o
        // aviso só adianta o próximo snapshot pro rival ver a
        // vida subindo sem esperar o relógio (respeitando o
        // teto de 20 posições/s)
        onLocalAction: () => syncNowRef.current?.(),
      });
      gameRef.current = game;
      game.start();
      setScreen("online");
    },
    [destroyGame, weapon, character, skin, fpsCap, graphics, showFps, arena, controlsLayout, controlsOpacity, registerRankedMatch],
  );

  const backToMenu = useCallback(() => {
    roomRef.current = null;
    rankedMatchRef.current = null;
    rankedActiveRef.current = false;
    setRoom(null);
    setScreen("menu");
    setMenuView("home");
    setBotEnd(null);
    setBotRanked(false);
    setLocalEnd(null);
    setShowEnd(false);
    setEmojiOpen(false);
    setPhase("menu");
    startBackdrop();
    // perda de abandono que ficou devendo desconta ao voltar pro
    // menu, com o aviso e a pontuação nova já descontada
    applyOwedForfeit();
  }, [startBackdrop, applyOwedForfeit]);

  // ---------- sincronização com o servidor ----------
  useEffect(() => {
    if (screen !== "online") return;
    resetPing();
    let cancelled = false;
    // número de cada sincronização enviada (base no relógio pra
    // partida nova sempre ter número maior que a anterior): com
    // até 4 pedidos em voo ao mesmo tempo, resposta que chega
    // atrasada não volta o rival/placar pra trás, e o servidor
    // ignora snapshot velho que chegou depois do novo
    let sendSeq = Date.now();
    let appliedSeq = 0;
    let lastUrgentAt = 0;
    // posição no máximo 20x/s: snapshot só sai se já passaram
    // 50ms do último enviado. Evento urgente (tiro/escudo/
    // granada/emoji) sai na hora mesmo assim — só vai sem
    // snapshot junto quando a posição acabou de ir, porque o
    // rival já tem ela e mandar de novo só pesava na rede.
    let lastSnapshotAt = 0;
    // nome só vai quando muda (primeiro sync da sala): repetir
    // o mesmo nome 20x/s era dado à toa em todo pedido
    let lastNameSent: string | null = null;
    const tick = async (urgent = false) => {
      const info = roomRef.current;
      const game = gameRef.current;
      if (!info || !game) return;
      const nowMs = performance.now();
      const snapshotDue = nowMs - lastSnapshotAt >= 50;
      const queued = eventQueueRef.current;
      // morte precisa do snapshot junto (é ele que confirma a
      // vida zerada pro servidor valer o ponto): se a posição
      // acabou de ir, espera o próximo slot de 50ms em vez de
      // mandar posição extra — o relógio de quadros chama de
      // novo assim que liberar, atraso invisível no fim do round
      if (
        !snapshotDue &&
        queued.some((ev) => ev.type === "death")
      ) {
        return;
      }
      if (!snapshotDue && queued.length === 0) return;
      // até 4 pedidos em voo no ritmo normal (servidor longe, ping
      // ~300ms: com só 2 em voo a posição do rival só renovava a
      // cada ~150ms e a partida parecia atrasada; o encanamento
      // cheio entrega snapshot novo a cada ~75ms, e resposta velha
      // é descartada pelo número do sync). Evento urgente
      // (tiro/escudo/granada) pode abrir um 5º pra não ficar
      // preso atrás de syncs de posição, com respiro de 25ms
      // entre urgentes pra rajada não virar enxurrada. O respiro
      // só perfil quando o pedido sai de verdade: pedido barrado
      // por voo cheio tenta de novo no quadro seguinte.
      if (syncInFlightRef.current >= (urgent ? 5 : 4)) return;
      if (urgent && nowMs - lastUrgentAt < 25) return;
      if (urgent) lastUrgentAt = nowMs;
      syncInFlightRef.current += 1;
      const mySeq = ++sendSeq;
      const events = eventQueueRef.current.splice(0, 40);
      const sentAt = performance.now();
      const includeSnapshot = snapshotDue;
      if (includeSnapshot) lastSnapshotAt = nowMs;
      const nameNow = playerNameRef.current;
      const sendName = nameNow !== lastNameSent;
      if (sendName) lastNameSent = nameNow;
      try {
        const res = await api.sync({
          code: info.code,
          slot: info.slot,
          token: tokenRef.current,
          snapshot: includeSnapshot ? game.getSnapshot() : null,
          name: sendName ? nameNow : "",
          events,
          lastSeq: lastSeqRef.current,
          seq: mySeq,
        });
        if (cancelled) return;
        if (!res.ok) {
          // o servidor respondeu: conexão existe (sala acabou ou
          // saiu dela) — não é "sem conexão", não acende o aviso
          failCountRef.current = 0;
          failSinceRef.current = 0;
          setConnLost(false);
          return;
        }
        // ida e volta deste sync: estima o relógio do servidor
        // no setRoomState (o ping da tela é medido à parte)
        const rttMs = performance.now() - sentAt;
        failCountRef.current = 0;
        failSinceRef.current = 0;
        setConnLost(false);
        // eventos novos entram sempre (cada um uma vez só, pelo
        // seq dele); o resto do estado só vale se esta resposta
        // não for mais velha que uma já aplicada
        const freshEvents = res.events.filter((ev) => ev.seq > lastSeqRef.current);
        lastSeqRef.current = Math.max(lastSeqRef.current, res.lastSeq);
        const stale = mySeq < appliedSeq;
        if (!stale) {
          appliedSeq = mySeq;
          game.setArena(res.arena);
        setRoom((prev) =>
          prev && prev.arena !== res.arena ? { ...prev, arena: res.arena } : prev,
        );
        game.setRoomState(
          {
            phase: res.phase,
            round: res.round,
            score0: res.score0,
            score1: res.score1,
            phaseAt: res.phaseAt,
            serverNow: res.serverNow,
            winner: res.winner,
          },
          rttMs,
        );
        if (res.opponentName) {
          game.setOppName(res.opponentName);
          setOppName((prev) => (prev === res.opponentName ? prev : res.opponentName));
        }
        // selo do rival (e o meu) provados pelo servidor na sala
        game.setOppVerified(res.opponentVerified);
        setOppVerified((prev) =>
          prev === res.opponentVerified ? prev : res.opponentVerified,
        );
        if (res.myVerified !== myVerifiedRef.current) {
          applyMyVerified(res.myVerified);
          game.setMyVerified(res.myVerified);
        }
          if (res.opponent) game.applyOpponentSnapshot(res.opponent, res.opponentAt);
        }
        for (const ev of freshEvents) {
          if (ev.slot === info.slot) continue;
          if (ev.type === "leave") {
            setOppLeft(true);
            // rival abandonou primeiro: quem ficou não perde ponto
            // nenhum ao sair, nem fechando o jogo depois disso —
            // o registro da ranqueada fecha como cancelado
            if (info.matched) cancelRankedMatch();
          } else game.applyEvent(ev);
        }
        if (stale) return;
        setPhase(res.phase);
        setScores((prev) => {
          const me = info.slot === 0 ? res.score0 : res.score1;
          const opp = info.slot === 0 ? res.score1 : res.score0;
          return prev.me === me && prev.opp === opp ? prev : { me, opp };
        });
        setOppOnline(res.opponentOnline);
        if (res.phase === "matchEnd" && res.winner !== null) {
          setWinnerMe(res.winner === info.slot);
          // rank só na busca online: sala por código é amistoso.
          // Quem já abandonou pelo Sair já perdeu a derrota: o fim
          // que chega atrasado não perfil ponto de novo
          if (info.matched && !forfeitedRef.current) {
            awardPoints(res.winner === info.slot);
          }
          if (endTimerRef.current === null) {
            endTimerRef.current = window.setTimeout(() => setShowEnd(true), 1700);
          }
        } else {
          // partida nova pode render pontos de novo (menos a que
          // acabou de ser abandonada pelo botão Sair)
          if (!forfeitedRef.current) pointsAwardedRef.current = false;
          setShowEnd(false);
          if (endTimerRef.current !== null) {
            clearTimeout(endTimerRef.current);
            endTimerRef.current = null;
          }
        }
      } catch {
        // devolve os eventos pra fila: tiro/escudo não pode se perder
        eventQueueRef.current = [...events, ...eventQueueRef.current].slice(0, 80);
        // nome não chegou: manda de novo no próximo sync
        if (sendName) lastNameSent = null;
        // aviso só com falha sustentada (3+ falhas ao longo de
        // 2,5s+): soluço rápido da rede não pisca "Sem conexão"
        // na tela no meio da luta
        if (failCountRef.current === 0) failSinceRef.current = performance.now();
        failCountRef.current += 1;
        if (
          failCountRef.current >= 3 &&
          performance.now() - failSinceRef.current >= 2500
        ) {
          setConnLost(true);
        }
      } finally {
        syncInFlightRef.current = Math.max(0, syncInFlightRef.current - 1);
      }
    };
    // relógio de quadros (requestAnimationFrame), igual ao jogo:
    // timer comum (setInterval) pode ficar congelado no WebView do
    // celular e a sincronização pararia no meio da partida.
    // Posição no máximo 20x/s (a cada 50ms), com até 4 pedidos
    // em voo pra rede lenta não travar a atualização do rival.
    let raf = 0;
    let lastTickAt = 0;
    const frame = (now: number) => {
      // evento esperando na fila (urgente barrado pelo respiro
      // ou por voo cheio, morte esperando o slot da posição):
      // tenta a cada quadro, o tick decide se já pode sair
      if (eventQueueRef.current.length > 0) {
        void tick(true);
        raf = requestAnimationFrame(frame);
        return;
      }
      // lutando/contando/fim de rodada: posição a cada 50ms
      // (20x/s, o teto) sempre — espaçar pra 65–85ms com ping
      // alto só somava atraso na posição do rival; quem segura
      // o encanamento é o teto de pedidos em voo no tick, e
      // resposta velha é descartada pelo número do sync.
      // Esperando o rival ou na tela final ninguém se mexe:
      // 250ms basta.
      const ph = phaseRef.current;
      const every = ph === "waiting" || ph === "matchEnd" ? 250 : 50;
      if (now - lastTickAt >= every) {
        lastTickAt = now;
        void tick();
      }
      raf = requestAnimationFrame(frame);
    };
    syncNowRef.current = () => void tick(true);
    raf = requestAnimationFrame(frame);
    void tick();
    return () => {
      cancelled = true;
      syncNowRef.current = null;
      cancelAnimationFrame(raf);
    };
  }, [screen, resetPing]);

  // ping na tela: ação leve (sem banco) a cada 3s na partida
  // (1,5s na busca) — medir mais seguido só disputava a rede
  // com o sync da luta
  // online e já durante a busca — a busca aquece a conexão e o
  // chip abre na partida com o valor de verdade. A 1ª chamada
  // de cada vez é só aquecimento (conexão fria demora mais e
  // não é o ping da partida). Contra o Bot NÃO mede nada: a
  // partida roda 100% neste aparelho, sem rede, e o chip fica
  // fixo em Ping 0ms (localPingChip).
  useEffect(() => {
    const inMatch = screen === "online";
    if (!inMatch && !searching) return;
    resetPing();
    let cancelled = false;
    let inFlight = false;
    let warmed = false;
    const measure = async () => {
      if (inFlight) return;
      inFlight = true;
      const sentAt = performance.now();
      try {
        await api.ping({});
        if (!cancelled) {
          if (warmed) notePing(performance.now() - sentAt);
          warmed = true;
        }
      } catch {
        // sem resposta: o indicador fica no último valor
      } finally {
        inFlight = false;
      }
    };
    void measure();
    const id = window.setInterval(() => void measure(), inMatch ? 3000 : 1500);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [screen, searching, notePing, resetPing]);

  // ---------- ranking global ----------
  // no menu, quem já entrou no ranking manda nome + pontos pro
  // servidor ao abrir e a cada minuto: mantém a tabela em dia e
  // conta como "online agora" pros outros jogadores
  useEffect(() => {
    if (screen !== "menu") return;
    const tick = () => {
      // abandono devendo ou desfecho que não chegou no servidor:
      // tenta de novo até descontar/fechar de verdade
      applyOwedForfeit();
      const retry = rankedRetryRef.current;
      if (retry) {
        void settleRankedOnServer(retry.action, retry.pending, retry.outcome).then(
          (res) => {
            if (res?.ok && res.status === "forfeited" && retry.action === "resolve") {
              showForfeitMsg(
                { delta: res.delta, total: res.points },
                rankOf(res.points - res.delta).label,
                true,
              );
            }
          },
        );
      }
      // na tela de Entrar/Criar Conta nada sincroniza ainda:
      // só depois de entrar o nome/pontos vão pro servidor
      if (!playerName || profileState !== "in") return;
      void syncProfile(playerName, pointsRef.current ?? START_POINTS);
      saveProfilePoints(pointsRef.current ?? START_POINTS);
    };
    tick();
    const id = window.setInterval(tick, 15_000);
    return () => window.clearInterval(id);
  }, [screen, playerName, profileState, syncProfile, saveProfilePoints, applyOwedForfeit, settleRankedOnServer, showForfeitMsg]);

  const refreshLeaderboard = useCallback(async () => {
    setRankBusy(true);
    setRankError("");
    try {
      if (playerNameRef.current && !rankedGateRef.current) {
        const res = await syncProfile(
          playerNameRef.current,
          pointsRef.current ?? START_POINTS,
          topModeRef.current,
        );
        if (!res) throw new Error("sync");
      } else {
        const board = await api.getLeaderboard({
          token: tokenRef.current,
          mode: topModeRef.current,
          name: playerNameRef.current || undefined,
        });
        setLeaderboard(board);
        const meEntry = board.players.find((pl) => pl.me);
        if (
          meEntry &&
          meEntry.name.trim().toLowerCase() ===
            playerNameRef.current.trim().toLowerCase()
        ) {
          applyProfileXp(board.myXp);
          applyOnlineRecord(
            board.myWins,
            board.myLosses,
            board.myCountry,
            board.myOnlineStatsReset === true,
          );
          applyBotRecord(board.myWinsBot, board.myLossesBot);
        }
      }
    } catch {
      setRankError("Sem conexão com o servidor. Confere a internet e toca em Atualizar!");
    } finally {
      setRankBusy(false);
    }
  }, [syncProfile, applyProfileXp, applyOnlineRecord, applyBotRecord]);

  // abrir o Top Global ou o perfil já busca os dados mais
  // novos do servidor (tabela, vitórias/derrotas e país)
  useEffect(() => {
    if (
      screen === "menu" &&
      (menuView === "ranking" || menuView === "profile")
    )
      void refreshLeaderboard();
  }, [screen, menuView, topMode, refreshLeaderboard]);

  // trocar o país do perfil: mostra na hora, guarda neste
  // aparelho e salva no perfil no servidor (vale em outro
  // celular); sem perfil ainda, o sync do perfil grava no
  // registro do jogador
  const pickCountry = useCallback(
    (code: string) => {
      if (!COUNTRIES.some(([c]) => c === code)) return;
      applyOnlineRecord(undefined, undefined, code);
      const proof = profileProof();
      void api
        .setCountry({
          token: tokenRef.current,
          country: code,
          ...(proof.profileKey ? { profileKey: proof.profileKey } : {}),
        })
        .then((res) => {
          if (!res.ok && playerNameRef.current && !rankedGateRef.current) {
            void syncProfile(
              playerNameRef.current,
              pointsRef.current ?? START_POINTS,
            );
          }
        })
        .catch(() => {
          /* sem rede agora: fica neste aparelho e o próximo sync grava */
        });
    },
    [profileProof, applyOnlineRecord, syncProfile],
  );

  // ---------- ID do jogador + amigos ----------
  // Meu ID, buscar pelo ID do amigo, pedido, aceitar/recusar
  // e remover: tudo no servidor, provado pela chave do
  // perfil. Sala X1 continua por código, como sempre.
  const loadFriends = useCallback(async (quiet = false) => {
    const proof = profileProof();
    if (!proof.profileKey) return;
    if (!quiet) setFriendsBusy(true);
    try {
      const res = await api.getFriends({ profileKey: proof.profileKey });
      if (res.ok) {
        setFriendsData(res);
        if (res.myPlayerId) setMyPlayerId(res.myPlayerId);
        if (!quiet) setFriendsError("");
      } else if (!quiet) {
        setFriendsError(res.error ?? "Não consegui carregar teus amigos agora.");
      }
    } catch {
      if (!quiet) {
        setFriendsError(
          "Sem conexão com o servidor pra carregar teus amigos. Confere a internet e toca em Atualizar!",
        );
      }
    } finally {
      if (!quiet) setFriendsBusy(false);
    }
  }, [profileProof]);

  // abrir a tela Amigos (ou o perfil, pro ID aparecer) busca
  // os dados mais novos; entrar na conta já busca em silêncio
  // pro selo de pedidos no lobby e pro ID no perfil
  useEffect(() => {
    if (screen === "menu" && menuView === "friends") void loadFriends();
    if (screen === "menu" && menuView === "profile" && !viewedProfile) {
      void loadFriends(true);
    }
  }, [screen, menuView, viewedProfile, loadFriends]);
  useEffect(() => {
    if (loggedIn && savedProfileKey) void loadFriends(true);
  }, [loggedIn, savedProfileKey, loadFriends]);

  // copiar ID: o teu (Meu Perfil/Amigos) ou o do jogador do
  // perfil aberto (v220) — mesmo botão, mesma confirmação
  const copyPlayerId = async (id: number | null = myPlayerId) => {
    if (!id) return;
    unlockAudio();
    const text = String(id);
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "0";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, text.length);
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    setCopiedPlayerId(ok ? id : null);
    setFriendsMsg(
      ok
        ? id === myPlayerId
          ? `ID ${text} copiado! Manda pro teu amigo te adicionar.`
          : `ID ${text} copiado!`
        : id === myPlayerId
          ? `Teu ID é ${text} — anota ele pra mandar pro teu amigo.`
          : `O ID dele é ${text} — anota aí.`,
    );
    window.setTimeout(() => setCopiedPlayerId(null), 2500);
  };

  // tocar num jogador em Amigos (busca, pedidos, lista) abre
  // o perfil dele com o ID e copiar (v220); tocar em você
  // mesmo abre o teu perfil
  const openFriendProfile = (card: FriendCard) => {
    unlockAudio();
    setFriendsMsg("");
    if (card.playerId === myPlayerId) {
      setViewedProfile(null);
    } else {
      setViewedProfile({
        name: card.name,
        points: card.points,
        verified: card.verified,
        wins: card.wins,
        losses: card.losses,
        country: card.country,
        level: card.level,
        playerId: card.playerId,
        position: null,
        returnTo: "friends",
        mode: "online",
        pointsBot: card.pointsBot,
        winsBot: card.winsBot,
        lossesBot: card.lossesBot,
        pointsOnline: card.points,
        winsOnline: card.wins,
        lossesOnline: card.losses,
      });
    }
    setMenuView("profile");
  };

  const searchFriend = async () => {
    const digits = friendIdDraft.replace(/\D/g, "");
    if (!digits) {
      setFriendsError("Digita o ID do teu amigo pra buscar ele.");
      setFriendSearch(null);
      return;
    }
    const proof = profileProof();
    if (!proof.profileKey) {
      setFriendsError("Entra na tua conta pra buscar um amigo pelo ID.");
      return;
    }
    unlockAudio();
    setFriendActionBusy(true);
    setFriendsError("");
    setFriendsMsg("");
    try {
      const res = await api.searchPlayerById({
        profileKey: proof.profileKey,
        playerId: Number(digits),
      });
      setFriendSearch(res.player ? res : null);
      if (!res.ok) setFriendsError(res.error ?? "Não achei esse ID.");
    } catch {
      setFriendSearch(null);
      setFriendsError("Sem conexão com o servidor. Confere a internet e tenta de novo!");
    } finally {
      setFriendActionBusy(false);
    }
  };

  const friendAction = async (
    run: (profileKey: string) => Promise<FriendSearch>,
    doneMsg: (res: FriendSearch) => string,
  ) => {
    const proof = profileProof();
    if (!proof.profileKey || friendActionBusy) return;
    unlockAudio();
    setFriendActionBusy(true);
    setFriendsError("");
    setFriendsMsg("");
    try {
      const res = await run(proof.profileKey);
      if (res.ok) {
        setFriendsMsg(doneMsg(res));
        if (friendSearch?.player?.playerId === res.player?.playerId) {
          setFriendSearch(res);
        }
        await loadFriends(true);
      } else {
        setFriendsError(res.error ?? "Não consegui fazer isso agora. Tenta de novo!");
        if (res.player) setFriendSearch(res);
      }
    } catch {
      setFriendsError("Sem conexão com o servidor. Confere a internet e tenta de novo!");
    } finally {
      setFriendActionBusy(false);
    }
  };

  // ---------- conta do jogador (nome + senha) ----------
  // o nome vem da conta: não tem campo de nome solto na tela online
  // ajustes guardados no perfil (arma, arena, FPS, gráficos,
  // música, layout/transparência dos botões) voltam ao entrar
  const applyProfileSettings = useCallback(() => {
    setWeapon(settings.weapon);
    setRedWeapon(settings.redWeapon);
    setFpsCap(settings.fps);
    setGraphics(settings.graphics);
    setShowFps(settings.showFps);
    setMusicOn(settings.musicOn);
    setArena(settings.arena);
    setDifficulty(settings.difficulty);
    // modo ranqueado salvo no perfil: a patente do menu
    // volta a que ele colocou (cópia do aparelho na hora,
    // conta confirma logo em seguida)
    setRankedKind(settings.rankedKind);
    rankedKindRef.current = settings.rankedKind;
    setControlsLayout(loadControlsLayout());
    setControlsOpacity(loadControlsOpacity());
    setCharacter(loadCharacter("character"));
    setRedCharacter(loadCharacter("redCharacter"));
    setSkin(loadSkin());
  }, []);
  // adota nome/pontos/chave do perfil vindos do servidor (conta
  // nova criada, entrada com nome+senha ou sessão salva
  // conferida na abertura): abre o menu e guarda a sessão
  // neste celular pra reabrir direto, sem apagar os outros
  // perfis salvos aqui
  const adoptProfile = useCallback(
    (
      name: string,
      rawTotal: number,
      profileKey: string,
      verified: boolean,
      stats?: {
        xp?: number;
        wins?: number;
        losses?: number;
        // servidor avisou: histórico do online desta conta
        // foi zerado a pedido do dono e vale como veio
        onlineStatsReset?: boolean;
        pointsBot?: number;
        winsBot?: number;
        lossesBot?: number;
        country?: string;
        playerId?: number | null;
      },
      // conta que já existia (entrou/reabriu), não conta nova:
      // só nela vale a trava contra snapshot velho abaixo
      existingAccount = false,
    ) => {
      let total = normalizePoints(rawTotal);
      let adoptedStats = stats;
      // zero das estatísticas online do dono adotado do
      // servidor: o cache deste aparelho precisa gravar o
      // zero por cima do histórico antigo (saveProgressCache
      // com force abaixo), senão a trava de cópia velha
      // guardava o 8V/1D aqui pra sempre
      let ownerOnlineStatsResetAdopted = false;
      // Trava contra cópia velha ao reentrar (v215): se o
      // servidor devolver esta conta atrás em TUDO do
      // progresso que este aparelho já viu ela ter (pontos,
      // XP, vitórias e derrotas), é snapshot antigo do
      // espelho — vale o progresso provado daqui, que sobe
      // de volta pelo sync/save logo abaixo e no relógio do
      // menu. Derrota de verdade em outro aparelho não cai
      // aqui: ela derruba os pontos mas sobe derrotas/XP,
      // então não está atrás em tudo e o servidor manda.
      if (existingAccount && stats) {
        const cached = loadProgressCache(name);
        const fromServer = {
          points: total,
          xp: Math.max(0, Math.floor(stats.xp ?? 0)),
          wins: Math.max(0, Math.floor(stats.wins ?? 0)),
          losses: Math.max(0, Math.floor(stats.losses ?? 0)),
          pointsBot: normalizePoints(stats.pointsBot ?? total),
          winsBot: Math.max(0, Math.floor(stats.winsBot ?? stats.wins ?? 0)),
          lossesBot: Math.max(
            0,
            Math.floor(stats.lossesBot ?? stats.losses ?? 0),
          ),
        };
        // A restauração antiga da Contra Bot do dono
        // (Platina IV, 2.655) NÃO é mais exceção aqui
        // (2026-12-31): ela virou piso no servidor, e
        // servidor devolvendo 2.655 pra aparelho que já
        // provou Platina V (2.790) e Nv. 10 é cópia velha
        // depois do HTTP 503 — vale o progresso daqui, que
        // sobe de volta pelo sync/save do menu.
        // exceção do zero das estatísticas online pedido
        // pelo dono (2026-12-29): o servidor avisa
        // (onlineStatsReset) que o histórico do online da
        // conta exata dele foi zerado e vale como veio — sem
        // o aviso, a comparação com o cache falhava quando
        // os pontos do online também tinham zerado pra
        // Bronze I (servidor "atrás" nos pontos e nas
        // vitórias parecia snapshot velho) e o aparelho
        // ressuscitava as 7 vitórias guardadas aqui, que foi
        // o que manteve 7V/0D no Render. A comparação antiga
        // fica como reserva pra servidor sem o aviso.
        const ownerOnlineStatsReset =
          stats.onlineStatsReset === true ||
          (name
            .trim()
            .normalize("NFKD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase() === "danielserra" &&
            fromServer.wins === 0 &&
            fromServer.losses === 0 &&
            cached !== null &&
            (cached.wins > 0 || cached.losses > 0) &&
            fromServer.points >= cached.points &&
            fromServer.xp >= cached.xp &&
            fromServer.pointsBot >= (cached.pointsBot ?? cached.points) &&
            fromServer.winsBot >= (cached.winsBot ?? cached.wins) &&
            fromServer.lossesBot >= (cached.lossesBot ?? cached.losses));
        ownerOnlineStatsResetAdopted = ownerOnlineStatsReset;
        if (
          cached &&
          !ownerOnlineStatsReset &&
          progressIsStaleCopy(fromServer, cached)
        ) {
          total = normalizePoints(cached.points);
          adoptedStats = {
            ...stats,
            xp: cached.xp,
            wins: cached.wins,
            losses: cached.losses,
            pointsBot: cached.pointsBot ?? cached.points,
            winsBot: cached.winsBot ?? cached.wins,
            lossesBot: cached.lossesBot ?? cached.losses,
          };
        }
      }
      profileReadyRef.current = true;
      // total adotado é o vigente: salvamento enfileirado de antes
      // de entrar não pode sobrescrever ele depois
      pendingProfileSaveRef.current = null;
      setSavedProfileKey(profileKey);
      savedProfileKeyRef.current = profileKey;
      setProfileState("in");
      setLoggedIn(true);
      setPasswordDraft("");
      setConfirmPasswordDraft("");
      setShowPassword(false);
      setRemoveProfileToken("");
      setProfileRefreshFailed(false);
      applyMyVerified(verified);
      // ID desta conta (trocar de conta troca o ID mostrado;
      // sem ID na resposta, a tela Amigos busca no servidor)
      setMyPlayerId(stats?.playerId ?? null);
      setFriendsData(null);
      setFriendSearch(null);
      setFriendIdDraft("");
      // nível/histórico são DESTA conta: adota os números que o
      // servidor devolveu pra ela (sem número, zera — o sync em
      // seguida confirma), com a trava de snapshot velho
      // acima. Nunca sobra XP da conta anterior neste celular
      // mostrando Nv. alto em conta nova.
      applyProfileXp(adoptedStats?.xp ?? 0, true);
      applyOnlineRecord(
        adoptedStats?.wins ?? 0,
        adoptedStats?.losses ?? 0,
        adoptedStats?.country,
        true,
      );
      const totalBot = normalizePoints(adoptedStats?.pointsBot ?? total);
      applyBotRecord(
        adoptedStats?.winsBot ?? adoptedStats?.wins ?? 0,
        adoptedStats?.lossesBot ?? adoptedStats?.losses ?? 0,
        true,
      );
      saveProgressCache(
        name,
        {
          points: total,
          xp: Math.max(0, Math.floor(adoptedStats?.xp ?? 0)),
          wins: Math.max(0, Math.floor(adoptedStats?.wins ?? 0)),
          losses: Math.max(0, Math.floor(adoptedStats?.losses ?? 0)),
          pointsBot: totalBot,
          winsBot: Math.max(
            0,
            Math.floor(adoptedStats?.winsBot ?? adoptedStats?.wins ?? 0),
          ),
          lossesBot: Math.max(
            0,
            Math.floor(adoptedStats?.lossesBot ?? adoptedStats?.losses ?? 0),
          ),
        },
        // zero das estatísticas online do dono: cache grava
        // o 0 por cima do histórico antigo guardado aqui
        ownerOnlineStatsResetAdopted,
      );
      setPlayerName(name);
      setNameDraft(name);
      pointsRef.current = total;
      setPoints(total);
      pointsBotRef.current = totalBot;
      setPointsBot(totalBot);
      savedGame.pointsBot = totalBot;
      savedGame.savedProfileKey = profileKey;
      savedGame.playerName = name;
      savedGame.points = total;
      rememberSavedProfile(name, profileKey);
      setSavedProfiles(loadSavedProfiles());
      // ajustes do perfil voltam e cada mudança passa a salvar
      // nele; o HUD da cópia desto perfil neste aparelho já vale
      // na hora (attach aplica antes de buscar no servidor) e
      // os ajustes do servidor confirmam logo em seguida
      const attaching = attachProfileSettings(profileKey, name);
      applyProfileSettings();
      void attaching.then(() => {
        if (savedProfileKeyRef.current === profileKey) {
          applyProfileSettings();
        }
      });
      void syncProfile(name, total);
      // total adotado (com a trava de snapshot velho) sobe pro
      // perfil também: servidor com cópia antiga volta a ter
      // o progresso certo, um ganho por vez nas travas dele
      saveProfilePoints(total);
      // entrou no perfil pela trava da Ranqueada BR: vai direto
      // pra ela — e se o toque foi em COMEÇAR, já começa a
      // busca sem precisar tocar de novo
      const intent = rankedIntentRef.current;
      rankedIntentRef.current = null;
      if (intent) {
        setMenuView("online");
        if (intent === "play") {
          window.setTimeout(() => rankedPlayRef.current?.(), 0);
        }
      }
    },
    [
      syncProfile,
      saveProfilePoints,
      applyMyVerified,
      applyProfileSettings,
      applyProfileXp,
      applyOnlineRecord,
      applyBotRecord,
    ],
  );

  // progresso provado desta conta neste aparelho, atualizado
  // a cada mudança enquanto ela tá aberta: é a trava que
  // impede snapshot velho do servidor de rebaixar a patente
  // ao reentrar (saveProgressCache nunca grava cópia velha
  // por cima, e um cache por nome não vaza pra outra conta)
  useEffect(() => {
    if (!loggedIn || !playerName) return;
    saveProgressCache(playerName, {
      points,
      xp: profileXp,
      wins: onlineWins,
      losses: onlineLosses,
      pointsBot,
      winsBot: botWins,
      lossesBot: botLosses,
    });
  }, [
    loggedIn,
    playerName,
    points,
    pointsBot,
    profileXp,
    onlineWins,
    onlineLosses,
    botWins,
    botLosses,
  ]);

  // perfil salvo neste aparelho: busca nome, pontos e se já
  // tem senha. Com senha definida, abre o menu direto pela
  // sessão salva; perfil antigo ainda sem senha cai em
  // Criar Conta com o mesmo nome pra definir a senha (a
  // sessão salva aqui prova a posse), sem resetar nada. Sem
  // perfil salvo aqui, a tela de Entrar já tá aberta.
  const profileRefreshDoneRef = useRef(false);
  useEffect(() => {
    if (profileRefreshDoneRef.current) return;
    profileRefreshDoneRef.current = true;
    const profileKey = savedProfileKeyRef.current;
    // se uma partida ranqueada resolver (vitória, derrota ou
    // abandono) enquanto o perfil ainda tá carregando, o total
    // local novo é o vigente: adotar o total que o servidor
    // mandou desfaria a perda/ganho. Nesse caso adota
    // nome/chave do perfil, mantém o total local e salva ele.
    const pointsSeqAtStart = pointsSeqRef.current;
    const totalToAdopt = (serverTotal: number) =>
      pointsSeqRef.current !== pointsSeqAtStart
        ? (pointsRef.current ?? serverTotal)
        : serverTotal;
    let entered = false;
    void (async () => {
      try {
        const res = profileKey
          ? await callProfileActionWithLoadingRetry(() =>
              api.refreshProfile({ profileKey }),
            )
          : null;
        if (res?.ok && res.profileKey && res.hasPassword) {
          entered = true;
          adoptProfile(
            res.name,
            totalToAdopt(res.points),
            res.profileKey,
            res.verified,
            {
              xp: res.xp,
              wins: res.wins,
              losses: res.losses,
              onlineStatsReset: res.onlineStatsReset,
              pointsBot: res.pointsBot,
              winsBot: res.winsBot,
              lossesBot: res.lossesBot,
              country: res.country,
              playerId: res.playerId,
            },
            true,
          );
        } else if (res?.ok && res.profileKey) {
          // perfil antigo ainda sem senha: cai no Entrar com o
          // nome dele — a senha digitada vira a senha da conta
          // e entra direto, sem Criar Conta nem repetir. A
          // sessão salva continua aqui provando a posse, e
          // pontos/patente/HUD ficam intactos.
          setAuthMode("login");
          setNameDraft(res.name);
          setSavedProfiles(loadSavedProfiles());
          setProfileState("profiles");
          setProfileMsg(
            `Teu perfil ${res.name} já existe e continua com teus pontos e teu HUD. Digita tua senha aqui no Entrar pra continuar jogando!`,
          );
        } else if (profileKey) {
          // o perfil salvo não conferiu (sessão vencida, ou o
          // nome verificado do dono pelo link público): volta
          // pra tela de Entrar SEM apagar o perfil salvo neste
          // aparelho — nada de pontos/HUD se perde, e entrar
          // com nome e senha tenta de novo
          detachProfileSettings();
          setSavedProfileKey("");
          savedProfileKeyRef.current = "";
          setAuthMode("login");
          setProfileState("profiles");
          setSavedProfiles(loadSavedProfiles());
          setProfileRefreshFailed(true);
          applyMyVerified(false);
          savedGame.savedProfileKey = null;
          saveProfileKey(null);
          setProfileError(
            res?.error ??
              "O perfil salvo neste celular não conferiu no servidor. Entra com teu nome e senha, ou cria tua conta — nada foi apagado.",
          );
        }
      } catch {
        // sem internet pra conferir o perfil salvo: mostra a
        // tela de Entrar com o aviso; o perfil continua salvo
        // neste celular e entrar tenta de novo quando a
        // conexão voltar
        if (profileKey) {
          setAuthMode("login");
          setProfileState("profiles");
          setSavedProfiles(loadSavedProfiles());
          setProfileRefreshFailed(true);
          setProfileError(
            "Sem conexão com o servidor pra conferir teu perfil salvo neste celular. Confere a internet e tenta entrar de novo!",
          );
        }
      } finally {
        profileReadyRef.current = true;
        // perfil carregado: agora a perda por abandono (fechou o
        // jogo no meio da ranqueada) pode descontar do total certo.
        // Se já entrou numa partida, desconta ao voltar pro menu
        if (screenRef.current === "menu") applyOwedForfeit();
        // partida que resolveu durante o carregamento: o total
        // local vigente salva no perfil agora (o salvamento dela
        // tinha ficado enfileirado esperando entrar na conta)
        if (entered && pointsSeqRef.current !== pointsSeqAtStart) {
          saveProfilePoints(pointsRef.current ?? START_POINTS);
        } else if (entered) {
          flushPendingProfileSave();
        }
      }
    })();
  }, [
    adoptProfile,
    applyMyVerified,
    applyOwedForfeit,
    saveProfilePoints,
    flushPendingProfileSave,
  ]);

  // trocar entre Entrar e Criar Conta: limpa a senha digitada
  // e os avisos, mantém o nome pra não digitar tudo de novo
  const switchAuthMode = (mode: "login" | "register") => {
    if (profileBusy || mode === authMode) return;
    unlockAudio();
    setAuthMode(mode);
    setPasswordDraft("");
    setConfirmPasswordDraft("");
    setShowPassword(false);
    setProfileError("");
    setProfileMsg("");
  };

  // Entrar/Criar Conta com nome de usuário e senha (sem
  // e-mail), como na v177: Entrar abre o perfil com a senha
  // certa — e, se a senha/linha da conta sumiu mas o perfil
  // exato tá salvo neste aparelho, define a senha digitada
  // uma vez e entra direto (v217), sem repetir a senha.
  // Criar Conta cria conta nova já com senha. Erro diz se o
  // problema é o nome (usuário não encontrado) ou a senha
  // (senha errada). ENTRAR nunca troca sozinho pra CRIAR
  // CONTA nem renomeia o nome digitado/salvo (v217: era o
  // bug do print, danielserra virando danielserra1234);
  // sugestão de nome livre só aparece em Criar Conta manual
  // pra nome que não é o perfil salvo neste celular.
  const submitAuth = async () => {
    const name = cleanTypedName(nameDraft);
    if (name.length < 2) {
      setProfileError(
        "Escolhe um nome de usuário com pelo menos 2 letras pra jogar.",
      );
      return;
    }
    if (name.length > 16) {
      setProfileError("O nome de usuário pode ter no máximo 16 letras. Encurta ele um pouquinho e tenta de novo!");
      return;
    }
    if (passwordDraft.length < 4) {
      setProfileError(
        authMode === "login"
          ? "Digita tua senha pra entrar — ela tem pelo menos 4 letras ou números."
          : "Cria uma senha com pelo menos 4 letras ou números.",
      );
      return;
    }
    if (passwordDraft.length > 64) {
      setProfileError("A senha pode ter no máximo 64 letras ou números. Encurta ela um pouquinho e tenta de novo!");
      return;
    }
    if (authMode === "register" && confirmPasswordDraft !== passwordDraft) {
      setProfileError(
        "As senhas não batem: a confirmação tá diferente da senha. Confere as duas e tenta de novo!",
      );
      return;
    }
    // perfil salvo neste celular com esse nome: a sessão salva
    // dele é a prova de posse pra entrar direto (conta sem
    // senha conferível define a digitada) ou definir/trocar a
    // senha dele, sem perder pontos nem HUD. Só a chave DESTE
    // nome vai pro servidor: chave de outra conta aberta aqui
    // nunca prova posse de conta alheia.
    const savedHere = loadSavedProfiles().find(
      (profile) =>
        profile.name.trim().toLowerCase() === name.toLowerCase(),
    );
    const sameAsCurrent =
      !!savedHere ||
      name.toLowerCase() === playerName.trim().toLowerCase();
    // tocou pra entrar/criar: a música do menu já começa neste toque
    if (musicOn) startMenuMusicFromTap();
    unlockAudio();
    setProfileBusy(true);
    setProfileError("");
    setProfileMsg("");
    try {
      const attemptEnter = () =>
        callProfileActionWithLoadingRetry(
          () =>
            api.enterProfile({
            mode: authMode,
            name,
            password: passwordDraft,
            // conta nova de outra pessoa neste celular nasce dos
            // 1.000 iniciais, nunca dos pontos do perfil anterior
            points: sameAsCurrent
              ? (pointsRef.current ?? START_POINTS)
              : START_POINTS,
            token: tokenRef.current,
            profileKey: savedHere?.profileKey,
            }),
          // aviso verde já na primeira espera do
          // server_loading (b20261231-4), sem esperar cair
          // em "usuário não encontrado" pra avisar
          () =>
            setProfileMsg(
              "Servidor acordando e carregando tua conta… tentando de novo sozinho, não precisa tocar em nada.",
            ),
        );
      let res = await attemptEnter();
      // Perfil salvo neste celular NÃO some: se o servidor
      // responder "usuário não encontrado" pra ele, é o
      // servidor ainda acordando/baixando as contas (deploy
      // novo) — tenta de novo sozinho antes de mostrar
      // qualquer erro, mantendo nome e senha (print de
      // 2026-12-31 10:24). b20261231-4: no máximo 2 novas
      // tentativas espaçadas (5s, 10s) — antes eram 6 em
      // cima das 8 do server_loading e a enxurrada travou a
      // conta no limite de tentativas (prints 10:35-10:36).
      // Senha errada e limite de tentativas nunca repetem.
      for (
        let attempt = 0;
        authMode === "login" &&
        savedHere &&
        !res.ok &&
        res.errorCode === "user_not_found" &&
        attempt < 2;
        attempt++
      ) {
        setProfileMsg(
          "Servidor acordando e carregando tua conta… tentando de novo sozinho, não precisa tocar em nada.",
        );
        await new Promise((resolve) =>
          setTimeout(resolve, attempt === 0 ? 5_000 : 10_000),
        );
        res = await attemptEnter();
      }
      // terminou de tentar: o aviso verde de espera sai,
      // entre ou não — erro final aparece sozinho, sem os
      // dois avisos juntos na tela
      setProfileMsg("");
      if (!res.ok || !res.profileKey) {
        // v217: ENTRAR nunca troca sozinho pra CRIAR CONTA e
        // nunca renomeia o nome — perfil salvo neste celular
        // (ex.: danielserra) jamais vira nome sugerido
        // (danielserra1234). Sugestão de nome livre só vale em
        // Criar Conta manual, pra nome que não é o salvo aqui
        // (trava anti-imitação pra outra pessoa).
        if (res.suggestedName && authMode === "register" && !savedHere) {
          setNameDraft(res.suggestedName);
        }
        if (authMode === "login") {
          // fica no Entrar, com o nome intacto. Senha errada
          // limpa o campo pra digitar de novo; usuário não
          // encontrado/sem senha mantém a senha digitada pra
          // corrigir o nome ou tentar de novo sem repetir
          setConfirmPasswordDraft("");
          if (res.errorCode === "wrong_password") {
            setPasswordDraft("");
          }
          setProfileError(
            res.errorCode === "user_not_found"
              ? savedHere
                ? // perfil salvo neste celular NÃO é usuário
                  // inexistente (b20261231-6): servidor ainda
                  // carregando/recuperando a conta — mantém
                  // nome e senha, sem mandar criar conta nova
                  `Tua conta ${savedHere.name} tá salva neste celular e o servidor ainda tá carregando ela. Espera um pouquinho e toca ENTRAR de novo — não cria conta nova, tua patente e teus pontos continuam guardados.`
                : (res.error ??
                  "Usuário não encontrado. Confere o nome ou toca em Criar Conta pra criar a tua!")
              : (res.error ?? "Não consegui entrar agora. Tenta de novo!"),
          );
          return;
        }
        // servidor carregando as contas: mantém nome e senha
        // digitados pra tocar de novo sem repetir nada.
        // Conta do dono sem senha (recuperação de 2026-12-30):
        // mantém a senha digitada pra ele só tocar ENTRAR
        if (
          res.errorCode !== "server_loading" &&
          res.errorCode !== "server_misconfigured"
        ) {
          if (res.errorCode !== "password_not_set") {
            setPasswordDraft("");
          }
          setConfirmPasswordDraft("");
        }
        if (
          res.errorCode === "password_exists" ||
          res.errorCode === "password_not_set"
        ) {
          // nome que já tem conta com senha: Criar Conta manda
          // pro Entrar com o mesmo nome (nunca o contrário).
          // Conta sem senha na recuperação do dono: idem, o
          // Entrar define a senha nova uma vez
          setAuthMode("login");
        }
        setProfileError(
          res.error ?? "Não consegui criar tua conta agora. Tenta de novo!",
        );
        return;
      }
      // trocando de conta neste celular: manda qualquer ajuste
      // do perfil anterior ainda esperando salvamento e para de
      // salvar nele antes de abrir o novo — o HUD dele fica
      // guardado, sem apagar nada
      await flushProfileSettings();
      detachProfileSettings(savedProfileKeyRef.current || undefined);
      // conta nova: o servidor valida os pontos (sem salto
      // inventado) e, sendo o mesmo jogador deste aparelho, o
      // total local maior fica, subindo um ganho por vez nos
      // próximos syncs. Perfil que já existia entrando aqui:
      // vale o total guardado no servidor, sem resetar nada —
      // menos se ele for snapshot velho atrás em tudo do
      // progresso provado neste aparelho (trava do adoptProfile).
      adoptProfile(
        res.name,
        res.created && sameAsCurrent
          ? Math.max(res.points, pointsRef.current ?? START_POINTS)
          : res.points,
        res.profileKey,
        res.verified,
        {
          xp: res.xp,
          wins: res.wins,
          losses: res.losses,
          onlineStatsReset: res.onlineStatsReset,
          pointsBot: res.pointsBot,
          winsBot: res.winsBot,
          lossesBot: res.lossesBot,
          country: res.country,
          playerId: res.playerId,
        },
        !res.created,
      );
      if (musicOn) startMenuMusicFromTap();
      // sem aviso de "bem-vindo de volta" ao entrar: só conta
      // criada / senha definida avisam, porque é informação
      // que ele precisa guardar (senha)
      setProfileMsg(
        res.created
          ? `Conta criada, ${res.name}! Guarda tua senha — é ela que abre teu perfil em outro celular. ✖`
          : res.passwordDefined
            ? `Senha definida, ${res.name}! Agora é só entrar com esse nome e senha em qualquer celular. Teus pontos e teu HUD continuaram. ✖`
            : "",
      );
    } catch (err) {
      setProfileError(profileActionErrorMessage(err));
    } finally {
      setProfileBusy(false);
    }
  };

  // tocar num perfil salvo neste celular: preenche o nome e
  // abre a aba certa — Entrar pedindo a senha, ou Criar
  // Conta pra definir a senha se o perfil antigo ainda não
  // tem uma. Tocar não abre o perfil sozinho: quem abre é a
  // senha (o perfil que já tá jogando agora volta direto).
  const pickSavedProfile = async (profile: SavedProfile) => {
    if (profileBusy) return;
    unlockAudio();
    setProfileError("");
    setProfileMsg("");
    setRemoveProfileToken("");
    setPasswordDraft("");
    setConfirmPasswordDraft("");
    if (profile.name) setNameDraft(profile.name);
    if (loggedIn && profile.profileKey === savedProfileKeyRef.current) {
      setProfileState("in");
      return;
    }
    setProfileBusy(true);
    try {
      const res = await callProfileActionWithLoadingRetry(() =>
        api.refreshProfile({ profileKey: profile.profileKey }),
      );
      if (!res.ok || !res.profileKey) {
        // servidor ainda carregando as contas guardadas
        // (deploy novo): perfil salvo continua salvo aqui,
        // sem mandar pro Entrar à toa — espera e toca de novo
        if (
          res.errorCode === "server_loading" ||
          res.errorCode === "server_misconfigured"
        ) {
          setProfileError(
            res.error ??
              "O servidor ainda tá carregando as contas guardadas. Espera alguns segundos e toca de novo — teu perfil não foi apagado.",
          );
          return;
        }
        // perfil salvo aqui que o servidor não conhece (banco
        // novo/resetado): vai direto pro Entrar com o mesmo
        // nome — a conta volta com a senha digitada, sem
        // repetir ela em Criar Conta, sem perder nada
        setAuthMode("login");
        setProfileError(
          `Esse perfil salvo neste celular não conferiu no servidor. Já deixei na aba Entrar com o nome ${profile.name || "dele"}: digita tua senha e toca ENTRAR pra tua conta voltar — nada foi apagado.`,
        );
        return;
      }
      setNameDraft(res.name);
      if (res.hasPassword) {
        setAuthMode("login");
        setProfileMsg(`Digita tua senha pra entrar como ${res.name}.`);
      } else {
        setAuthMode("login");
        setProfileMsg(
          `Teu perfil ${res.name} ainda não tem senha. Digita tua senha aqui no Entrar — ela vira a senha da conta e tu entra direto, com teus pontos e teu HUD.`,
        );
      }
    } catch (err) {
      setProfileError(profileActionErrorMessage(err));
    } finally {
      setProfileBusy(false);
    }
  };

  // Trocar de conta: abre a tela de Entrar/Criar Conta sem
  // encerrar nem apagar a conta atual — ela continua salva
  // aqui, com HUD e tudo, e o botão "Voltar pro menu"
  // retorna pra ela. Os campos vêm vazios pra outra pessoa
  // entrar ou criar a conta dela neste mesmo aparelho.
  const switchProfiles = () => {
    unlockAudio();
    setAuthMode("login");
    setProfileError("");
    setProfileMsg("");
    setPasswordDraft("");
    setConfirmPasswordDraft("");
    setShowPassword(false);
    setRemoveProfileToken("");
    setSavedProfiles(loadSavedProfiles());
    setNameDraft("");
    setMenuView("home");
    setProfileState("profiles");
  };

  // remover UM perfil deste celular (dois toques pra confirmar):
  // só a chave do perfil dele sai daqui e do servidor; os outros perfis
  // e os HUDs salvos de cada um continuam intactos
  const removeSavedProfile = (profile: SavedProfile) => {
    unlockAudio();
    if (removeProfileToken !== profile.profileKey) {
      setRemoveProfileToken(profile.profileKey);
      setProfileMsg(
        `Toca de novo no ✖ pra remover ${profile.name || "esse perfil"} deste celular. A conta continua no servidor — é só entrar de novo com nome e senha.`,
      );
      return;
    }
    setRemoveProfileToken("");
    forgetSavedProfile(profile.profileKey);
    setSavedProfiles(loadSavedProfiles());
    void api
      .forgetProfile({ profileKey: profile.profileKey })
      .catch(() => {});
    if (savedProfileKeyRef.current === profile.profileKey) {
      detachProfileSettings(profile.profileKey);
      setSavedProfileKey("");
      savedProfileKeyRef.current = "";
      setLoggedIn(false);
      applyMyVerified(false);
      savedGame.savedProfileKey = null;
      saveProfileKey(null);
      savePlayerName("");
    }
    setProfileError("");
    setProfileMsg(
      `Perfil ${profile.name || ""} removido deste celular. Os outros perfis e HUDs continuam salvos aqui.`,
    );
  };

  // ---------- ações do menu ----------
  const createRoom = async () => {
    unlockAudio();
    goFullscreen();
    setBusy(true);
    setError("");
    try {
      const res = await api.createRoom({
        token: tokenRef.current,
        weapon,
        name: playerNameRef.current,
        // prova o selo de verificado pro rival ver na partida
        ...profileProof(),
        arena,
      });
      applyMyVerified(res.verified);
      if (res.ok && res.code) {
        // sala por código é amistosa, mas começar ela com ranqueada
        // pendente de outra chave do perfil abandona a ranqueada: perde a derrota
        abandonPendingRanked();
        enterOnline({ code: res.code, slot: 0, arena: res.arena });
      } else {
        setError(res.error ?? "Não consegui criar a sala. Tenta de novo!");
      }
    } catch {
      setError("Sem conexão com o servidor. Confere a internet e tenta de novo!");
    } finally {
      setBusy(false);
    }
  };

  const joinRoom = async (codeRaw: string) => {
    const code = codeRaw.trim().toUpperCase();
    // voltar pra sala salva da busca online continua ranqueada:
    // sem perfil aberto, aparece a tela de perfis antes
    if (savedRoom?.matched && savedRoom.code === code) {
      if (!requireProfileForRanked("view")) return;
    }
    if (code.length !== 4) {
      setError("Digita o código de 4 letras que seu amigo te mandou.");
      return;
    }
    unlockAudio();
    goFullscreen();
    setBusy(true);
    setError("");
    try {
      let res = await api.joinRoom({
        code,
        token: tokenRef.current,
        weapon,
        name: playerNameRef.current,
        ...profileProof(),
      });
      if (!res.ok && res.error?.startsWith("Sala não encontrada")) {
        // a sala pode ter acabado de ser criada e o servidor
        // ainda não ter registrado pra todo mundo: espera um
        // pouquinho e tenta mais uma vez sozinho antes de
        // mostrar o erro
        await new Promise((resolve) => setTimeout(resolve, 1200));
        res = await api.joinRoom({
          code,
          token: tokenRef.current,
          weapon,
          name: playerNameRef.current,
          ...profileProof(),
        });
      }
      applyMyVerified(res.verified);
      if (res.ok && res.code) {
        // entrar em outra sala com ranqueada pendente abandona ela;
        // voltar pra mesma sala ranqueada salva (reconexão) não
        // perde nada — é a mesma partida continuando
        abandonPendingRanked(res.code);
        // voltando pra sala salva da busca online, ela continua
        // ranqueada (vale ponto e sair no meio perde a derrota);
        // sala por código continua amistosa
        enterOnline({
          code: res.code,
          slot: res.slot === 0 ? 0 : 1,
          arena: res.arena,
          matched: savedRoom?.code === code ? savedRoom.matched : undefined,
        });
      } else {
        setError(res.error ?? "Não consegui entrar na sala.");
        if (savedRoom?.code === code) {
          setSavedRoom(null);
          try {
            savedGame.room = null;
          } catch {
            /* ok */
          }
        }
      }
    } catch {
      setError("Sem conexão com o servidor. Confere a internet e tenta de novo!");
    } finally {
      setBusy(false);
    }
  };

  const leaveRoom = async () => {
    const info = roomRef.current;
    if (info?.matched) {
      // sair da ranqueada em andamento perde os pontos de derrota
      // da patente, descontado no servidor. Placar já fechado
      // perfil o resultado de verdade; rival que saiu primeiro ou
      // sala ainda esperando não desconta nada de quem ficou
      const decided = scores.me >= WIN_SCORE || scores.opp >= WIN_SCORE;
      if (oppLeft || phase === "waiting" || phase === "countdown") {
        // busca/entrada/contagem e rival que saiu primeiro não
        // contam derrota pra quem ficou
        cancelRankedMatch();
      } else if (decided || phase === "matchEnd" || showEnd) {
        awardPoints(scores.me >= WIN_SCORE);
      } else {
        forfeitCurrentRanked();
      }
    }
    if (info) {
      try {
        await api.leaveRoom({ code: info.code, slot: info.slot, token: tokenRef.current });
      } catch {
        /* saiu do mesmo jeito */
      }
      try {
        savedGame.room = null;
      } catch {
        /* ok */
      }
      setSavedRoom(null);
    }
    backToMenu();
  };

  // contra a IA: ele entra com nome brasileiro de jogador, sem
  // "BOT" no nome (rico, biel07...), na barrinha, no anúncio do
  // round e na tela final.
  // Pelo menu é treino: NÃO conta pontos nem
  // patente. `fallbackPoints` só vem da busca online que não
  // achou ninguém — essa partida conta rank (é a busca online) e
  // a dificuldade sai dos pontos do jogador, não da tela do robô.
  // A dificuldade do bot segue a patente: fácil de verdade no
  // Bronze, na Prata e no Ouro, normal na Platina, difícil no
  // Diamante e Mestre. No fácil ele se
  // movimenta mal (lento e previsível),
  // mas o tiro dá dano de verdade e mata quem ficar exposto. No
  // treino vale a dificuldade que o jogador escolheu na tela.
  const startBot = (fallbackPoints?: number) => {
    unlockAudio();
    goFullscreen();
    // começar contra o Bot com ranqueada pendente de outra chave do perfil
    // abandona ela (perde a derrota); a queda da busca marca a
    // pendência nova logo abaixo
    abandonPendingRanked();
    const canvas = canvasRef.current;
    if (!canvas) return;
    destroyGame();
    botRankedRef.current = fallbackPoints !== undefined;
    setBotRanked(fallbackPoints !== undefined);
    setEmojiOpen(false);
    setBotEnd(null);
    pointsAwardedRef.current = false;
    forfeitedRef.current = false;
    setPointsResult(null);
    // ranqueada contra o Bot: registra no servidor antes de
    // começar (sem travar a entrada se a rede falhar), pra sair
    // ou fechar o jogo de qualquer jeito no meio descontar a
    // derrota. Durante a partida é 100% local: nenhum sync,
    // nenhum sinal de vida, nenhuma medição de ping — ping
    // 0ms e zero atraso de rede. Os pontos fecham no fim.
    // Treino não registra nada.
    if (fallbackPoints !== undefined) {
      registerRankedMatch({ kind: "bot", matchId: newRankedMatchId() });
    } else {
      rankedMatchRef.current = null;
      rankedActiveRef.current = false;
    }
    const botName = randomBotName();
    // personagem do Bot: no treino vale o que o jogador
    // escolheu na tela Contra Bot (ou sorteio no
    // "Aleatório"); na Ranqueada Contra Bot é sempre
    // sorteado, igual pra todo mundo
    const botSkin =
      fallbackPoints === undefined && botCharacter !== "aleatorio"
        ? botCharacter
        : (BOT_LOOKS[Math.floor(Math.random() * BOT_LOOKS.length)] ??
          "cao-brian");
    const game = new Game(canvas, {
      mode: "bot",
      localSlot: 0,
      myName: playerNameRef.current,
      oppName: botName,
      myVerified: myVerifiedRef.current,
        myReward: rewardForPoints(Math.max(pointsForKind("online"), pointsForKind("bot"))),
        myCharacter: resolveLoadout(character, skin, Math.max(pointsForKind("online"), pointsForKind("bot")), Math.max(onlineWins, botWins)).character,
        mySkin: resolveLoadout(character, skin, Math.max(pointsForKind("online"), pointsForKind("bot")), Math.max(onlineWins, botWins)).skin,
      weapon,
      fpsCap,
      graphics,
      showFps,
      controls: controlsLayout,
      controlsOpacity,
      arena,
      robotWeapon,
      oppCharacter: botSkin,
      oppSkin: "padrao",
      difficulty:
        fallbackPoints !== undefined
          ? fallbackBotDifficulty(fallbackPoints)
          : difficulty,
      // busca online que caiu contra o Bot: emojis na partida
      // igual contra jogador real (o Bot responde também)
      rankedBot: fallbackPoints !== undefined,
      // sem enfraquecimento escondido: o nível já diz tudo (no
      // fácil ele anda mal, mas o dano do tiro é cheio)
      robotSkill: 1,
      onBotMatchEnd: (won, me, opp) => {
        // treino não mexe em pontos/patente; só a queda da busca
        // online contra o Bot conta rank
        const ranked = botRankedRef.current;
        if (ranked) awardPoints(won);
        window.setTimeout(
          () => setBotEnd({ won, me, opp, ranked, name: botName }),
          1500,
        );
      },
    });
    gameRef.current = game;
    game.start();
    game.startBotMatch();
    setScreen("bot");
  };

  // sair da partida contra o Bot: se ela veio da busca online
  // (ranqueada) e ainda não acabou, perde os pontos de derrota da
  // patente. Treino sai sem perder nada
  const leaveBot = () => {
    if (botRankedRef.current && !botEnd) {
      // ainda na contagem a partida nem começou: cancela sem
      // contar derrota; jogando de verdade, sair é abandono
      if (Date.now() - rankedStartedAtRef.current < 3400) {
        cancelRankedMatch();
      } else {
        forfeitCurrentRanked();
      }
    }
    backToMenu();
  };

  // Modo Duo: 2x2 contra bots — tu e um parceiro bot (azul)
  // contra dois bots vermelhos. Amistoso: não conta pontos nem
  // patente. A rodada só acaba quando um duo inteiro cai.
  const startDuo = () => {
    unlockAudio();
    goFullscreen();
    abandonPendingRanked();
    const canvas = canvasRef.current;
    if (!canvas) return;
    destroyGame();
    botRankedRef.current = false;
    setBotRanked(false);
    setBotEnd(null);
    pointsAwardedRef.current = false;
    forfeitedRef.current = false;
    setPointsResult(null);
    rankedMatchRef.current = null;
    rankedActiveRef.current = false;
    const names = new Set<string>();
    while (names.size < 3) names.add(randomBotName());
    const [allyName, foe1Name, foe2Name] = [...names] as [string, string, string];
    const duoChars: CharacterId[] = ["alien", "tung-tung", "homer", "peter", "kick", "coragem", "cao-brian", "bebe-stive"];
    const pickChar = () =>
      duoChars[Math.floor(Math.random() * duoChars.length)] ?? "cao-brian";
    const allWeapons: WeaponId[] = ["fuzil", "escopeta", "p40", "mp5", "p90", "thompson"];
    const foe2Weapon =
      allWeapons[(allWeapons.indexOf(robotWeapon) + 2) % allWeapons.length] ?? "mp5";
    const game = new Game(canvas, {
      mode: "duo",
      localSlot: 0,
      myName: playerNameRef.current,
      myVerified: myVerifiedRef.current,
      myReward: rewardForPoints(Math.max(pointsForKind("online"), pointsForKind("bot"))),
      myCharacter: resolveLoadout(character, skin, Math.max(pointsForKind("online"), pointsForKind("bot")), Math.max(onlineWins, botWins)).character,
      mySkin: resolveLoadout(character, skin, Math.max(pointsForKind("online"), pointsForKind("bot")), Math.max(onlineWins, botWins)).skin,
      weapon,
      fpsCap,
      graphics,
      showFps,
      controls: controlsLayout,
      controlsOpacity,
      arena,
      robotWeapon,
      difficulty,
      robotSkill: 1,
      duoNames: [allyName, foe1Name, foe2Name],
      duoWeapons: [robotWeapon, robotWeapon, foe2Weapon],
      duoCharacters: [pickChar(), pickChar(), pickChar()],
      duoSkins: ["padrao", "padrao", "padrao"],
      onBotMatchEnd: (won, me, opp) => {
        window.setTimeout(
          () => setBotEnd({ won, me, opp, ranked: false, name: "duo rival", duo: true }),
          1500,
        );
      },
    });
    gameRef.current = game;
    game.start();
    game.startLocalMatch();
    setScreen("bot");
  };

  // ---------- os dois tipos de ranqueada (v226) ----------
  // RANQUEADA CONTRA BOT: COMEÇAR conta 10s e entra direto contra a
  // IA no nível da patente do modo bot (nome brasileiro, sem
  // "BOT"), valendo pontos/XP do modo bot. RANQUEADA ONLINE:
  // procura pessoa real por 20s; se não achar, mostra
  // "Adversário não encontrado" — nunca cai pra IA e não
  // perde ponto. Cancelar qualquer busca também não perde:
  // nada foi registrado ainda.
  //
  // O prazo NÃO depende de um relógio só: é conferido por
  // quadros, intervalo e timer, nos dois relógios do aparelho
  // (performance.now e Date.now) — relógio congelado já travou
  // espera no celular, com o contador parado e sem entrar em
  // partida nenhuma.
  const enterRankedBot = (id: number) => {
    if (searchIdRef.current !== id) return;
    searchIdRef.current += 1;
    setSearching(false);
    startBot(pointsForKind("bot"));
  };
  const onlineNotFound = (id: number) => {
    if (searchIdRef.current !== id) return;
    searchIdRef.current += 1;
    void api.cancelMatch({ token: tokenRef.current }).catch(() => {});
    setSearching(false);
    setSearchNotFound(true);
  };
  searchFallbackRef.current = () => {
    if (!searching) return;
    if (searchKindRef.current === "bot") {
      enterRankedBot(searchIdRef.current);
    } else {
      onlineNotFound(searchIdRef.current);
    }
  };

  // resultado da ranqueada anterior ainda registrando no
  // servidor (vitória na trava de tempo, rede lenta): começar
  // outra agora misturaria os pontos e o servidor fecharia a
  // antiga como abandono. Em vez de o COMEÇAR não fazer nada,
  // ele espera o registro fechar e entra sozinho (efeito
  // abaixo), com o aviso visível na tela da ranqueada.
  // Pendência sem nada devendo não trava ninguém.
  const rankedGateBlocked = (kind: RankedKind): boolean => {
    if (owedPendingRef.current && !forfeitOwedRef.current) {
      owedPendingRef.current = null;
    }
    if (!rankedRetryRef.current && !owedPendingRef.current) return false;
    applyOwedForfeit();
    const retry = rankedRetryRef.current;
    if (retry) {
      void settleRankedOnServer(retry.action, retry.pending, retry.outcome);
    }
    setRankedWaiting(kind);
    setError(
      "Registrando o resultado da última ranqueada no servidor… entra sozinho já já, sem apertar de novo.",
    );
    return true;
  };

  // Ranqueada Contra Bot: contagem de 10s na tela da ranqueada e
  // entra contra a IA. Só com perfil aberto, igual à Online.
  const startRankedBot = () => {
    unlockAudio();
    if (!requireProfileForRanked("play")) return;
    if (rankedGateBlocked("bot")) return;
    if (searching) return;
    setRankedWaiting(null);
    setError("");
    setSearchNotFound(false);
    searchIdRef.current += 1;
    searchStartRef.current = performance.now();
    searchStartDateRef.current = Date.now();
    searchKindRef.current = "bot";
    setSearchKind("bot");
    setSearchSecs(0);
    setSearching(true);
  };

  // Ranqueada Online: COMEÇAR entra na fila do servidor
  // (findMatch) e espera parear com outro jogador (pollMatch,
  // espera longa no servidor) por até 20s. Pareou: entra na
  // sala ranqueada contra a pessoa. Não pareou: "Adversário
  // não encontrado", sem IA e sem perder ponto. Vale
  // pontos/XP/patente do modo online, e o Top Global Online
  // é a disputa entre contas reais, uma linha por conta.
  const startRankedOnline = () => {
    unlockAudio();
    // Ranqueada online só com perfil aberto: sem perfil,
    // aparece a tela de Entrar/Criar Conta e a busca nem começa
    if (!requireProfileForRanked("play")) return;
    // resultado da ranqueada anterior ainda registrando no
    // servidor: espera ele fechar e entra sozinho, com aviso
    if (rankedGateBlocked("online")) return;
    if (searching) return;
    setRankedWaiting(null);
    setError("");
    setSearchNotFound(false);
    searchIdRef.current += 1;
    const id = searchIdRef.current;
    searchStartRef.current = performance.now();
    searchStartDateRef.current = Date.now();
    searchKindRef.current = "online";
    setSearchKind("online");
    setSearchSecs(0);
    setSearching(true);
    const enterMatched = (code: string, slot: number, matchedArena: ArenaId) => {
      if (searchIdRef.current !== id) return;
      searchIdRef.current += 1;
      setSearching(false);
      goFullscreen();
      // pareou com jogador real: ranqueada pendente de outra
      // partida abandona ela; esta sala é a partida nova
      abandonPendingRanked(code);
      enterOnline({
        code,
        slot: slot === 0 ? 0 : 1,
        arena: matchedArena,
        matched: true,
      });
    };
    void (async () => {
      try {
        const res = await api.findMatch({
          token: tokenRef.current,
          weapon,
          name: playerNameRef.current,
          ...profileProof(),
          arena,
          points: pointsRef.current ?? START_POINTS,
        });
        if (searchIdRef.current !== id) return;
        applyMyVerified(res.verified);
        if (res.status === "needsProfile") {
          // servidor recusou a chave do perfil: volta pra tela
          // de Entrar/Criar Conta, sem entrar em partida nenhuma
          searchIdRef.current += 1;
          setSearching(false);
          requireProfileForRanked("play", true);
          return;
        }
        if (res.status === "matched" && res.code) {
          enterMatched(res.code, res.slot, res.arena);
          return;
        }
        // na fila: espera o servidor parear, em esperas longas
        // de até 4s, até o prazo de 20s mostrar que não achou
        while (searchIdRef.current === id) {
          const poll = await api.pollMatch({
            token: tokenRef.current,
            waitMs: 4000,
          });
          if (searchIdRef.current !== id) return;
          if (poll.status === "matched" && poll.code) {
            enterMatched(poll.code, poll.slot, poll.arena);
            return;
          }
          if (poll.status === "gone") return;
        }
      } catch {
        // sem conexão na busca: o prazo de 20s encerra com
        // "Adversário não encontrado", sem cair pra IA
      }
    })();
  };
  // quem entrou na conta pela trava da ranqueada já cai direto
  // na busca do tipo escolhido no lobby
  rankedPlayRef.current = () =>
    rankedKindRef.current === "bot" ? startRankedBot() : startRankedOnline();
  const startRanked = () =>
    rankedKind === "bot" ? startRankedBot() : startRankedOnline();
  rankedWaitStartRef.current = (kind) =>
    kind === "bot" ? startRankedBot() : startRankedOnline();

  // COMEÇAR esperando o registro da ranqueada anterior
  // fechar: confere a cada segundo e entra sozinho assim que
  // liberar. Sair da tela da ranqueada cancela a espera;
  // depois de 90s sem liberar (sem conexão), avisa e devolve
  // o botão pra tentar de novo.
  useEffect(() => {
    if (!rankedWaiting) return;
    const kind = rankedWaiting;
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      if (menuView !== "online") {
        setRankedWaiting(null);
        return;
      }
      if (owedPendingRef.current && !forfeitOwedRef.current) {
        owedPendingRef.current = null;
      }
      if (!rankedRetryRef.current && !owedPendingRef.current) {
        setRankedWaiting(null);
        setError("");
        rankedWaitStartRef.current(kind);
      } else if (Date.now() - startedAt > 90_000) {
        setRankedWaiting(null);
        setError(
          "O resultado da última ranqueada ainda não registrou. Confere a internet e toca em COMEÇAR de novo!",
        );
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [rankedWaiting, menuView]);

  // contador da busca + prazo (bot 10s entra na IA; online
  // 20s mostra "Adversário não encontrado"), conferido por
  // vários relógios ao mesmo tempo (quadros, intervalo e timer do
  // prazo, nos dois relógios do aparelho): um relógio só já ficou
  // congelado no celular com o contador parado e a busca nunca
  // entrava em partida. Voltou de segundo plano com o prazo
  // vencido? Resolve na hora, sem esperar o servidor.
  useEffect(() => {
    if (!searching) return;
    const limitMs =
      searchKindRef.current === "bot"
        ? RANKED_BOT_COUNTDOWN_MS
        : RANKED_ONLINE_SEARCH_MS;
    let raf = 0;
    let lastSecs = -1;
    const checkDeadline = () => {
      if (searchStartRef.current <= 0) return false;
      const elapsed = Math.max(
        performance.now() - searchStartRef.current,
        Date.now() - searchStartDateRef.current,
      );
      const secs = Math.min(limitMs / 1000, Math.floor(elapsed / 1000));
      if (secs !== lastSecs) {
        lastSecs = secs;
        setSearchSecs(secs);
      }
      if (elapsed >= limitMs) {
        searchFallbackRef.current();
        return true;
      }
      return false;
    };
    const frame = () => {
      if (!checkDeadline()) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const interval = window.setInterval(checkDeadline, 250);
    const remaining = Math.max(
      0,
      limitMs -
        Math.max(
          performance.now() - searchStartRef.current,
          Date.now() - searchStartDateRef.current,
        ),
    );
    const deadlineTimer = window.setTimeout(checkDeadline, remaining + 50);
    const onWake = () => {
      if (!document.hidden) checkDeadline();
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    window.addEventListener("pageshow", onWake);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(interval);
      window.clearTimeout(deadlineTimer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
      window.removeEventListener("pageshow", onWake);
    };
  }, [searching]);

  const cancelMatchmaking = () => {
    unlockAudio();
    searchIdRef.current += 1;
    setSearching(false);
    setSearchNotFound(false);
    setRankedWaiting(null);
    // cancelar não perde ponto em nenhum dos dois tipos;
    // só a busca online tem fila no servidor pra sair
    if (searchKindRef.current === "online") {
      void api.cancelMatch({ token: tokenRef.current }).catch(() => {});
    }
  };

  const pickRedWeapon = (w: WeaponId) => {
    setRedWeapon(w);
    try {
      updateSettings({ redWeapon: w });
    } catch {
      /* ok */
    }
  };

  const startLocal = () => {
    unlockAudio();
    goFullscreen();
    // X1 Local é amistoso, mas começar ele com ranqueada pendente
    // de outra chave do perfil abandona a ranqueada: perde a derrota dela
    abandonPendingRanked();
    const canvas = canvasRef.current;
    if (!canvas) return;
    destroyGame();
    setLocalEnd(null);
    pointsAwardedRef.current = false;
    forfeitedRef.current = false;
    rankedMatchRef.current = null;
    rankedActiveRef.current = false;
    setPointsResult(null);
    const game = new Game(canvas, {
      mode: "local",
      localSlot: 0,
      // azul pelo nome do perfil se houver; vermelho sem nome
      // cadastrado continua "VERMELHO" na barrinha
      myName: playerNameRef.current,
      myVerified: myVerifiedRef.current,
        myReward: rewardForPoints(Math.max(pointsForKind("online"), pointsForKind("bot"))),
        myCharacter: resolveLoadout(character, skin, Math.max(pointsForKind("online"), pointsForKind("bot")), Math.max(onlineWins, botWins)).character,
        mySkin: resolveLoadout(character, skin, Math.max(pointsForKind("online"), pointsForKind("bot")), Math.max(onlineWins, botWins)).skin,
      weapon,
      fpsCap,
      graphics,
      showFps,
      controls: controlsLayout,
      controlsOpacity,
      arena,
      robotWeapon: redWeapon,
      oppCharacter: resolveRedCharacter(
        redCharacter,
        Math.max(pointsForKind("online"), pointsForKind("bot")),
        Math.max(onlineWins, botWins),
        resolveLoadout(
          character,
          skin,
          Math.max(pointsForKind("online"), pointsForKind("bot")),
          Math.max(onlineWins, botWins),
        ).character,
      ),
      onLocalMatchEnd: (winner, me, opp) => {
        // mesmo celular é amistoso: não conta pontos nem patente
        window.setTimeout(() => setLocalEnd({ winner, me, opp }), 1500);
      },
    });
    gameRef.current = game;
    game.start();
    game.startLocalMatch();
    setScreen("local");
  };

  const localRematch = () => {
    unlockAudio();
    goFullscreen();
    setLocalEnd(null);
    pointsAwardedRef.current = false;
    setPointsResult(null);
    gameRef.current?.startLocalMatch();
  };

  // REVANCHE da tela final: sempre uma partida NOVA do mesmo
  // modo, placar zerado e sem reaplicar os pontos da anterior
  // (o desfecho dela já fechou uma vez só no servidor).
  // Ranqueada não tem revanche direta contra o mesmo rival:
  // sai da sala encerrada e inicia uma nova busca. Sala por
  // código cria uma sala nova pra mandar o código de novo.
  const rematchOnline = async () => {
    unlockAudio();
    const wasRanked = !!roomRef.current?.matched;
    await leaveRoom();
    setHomeMode("online");
    setMenuView("online");
    if (wasRanked) {
      pickRankedKind("online");
      startRankedOnline();
    } else {
      await createRoom();
    }
  };
  const rematchBot = () => {
    unlockAudio();
    if (botEnd?.duo) {
      startDuo();
    } else if (botEnd?.ranked) {
      // Ranqueada Contra Bot: revanche (só na derrota) é nova
      // contagem da Ranqueada Contra Bot, nunca treino disfarçado
      // nem busca online
      backToMenu();
      setHomeMode("online");
      pickRankedKind("bot");
      setMenuView("online");
      startRankedBot();
    } else {
      startBot();
    }
  };

  const copyCode = async () => {
    if (!room) return;
    const code = room.code;
    let ok = false;
    // método moderno; dentro do app ele costuma ser bloqueado...
    try {
      await navigator.clipboard.writeText(code);
      ok = true;
    } catch {
      /* tenta o método antigo abaixo */
    }
    // ...então cai pro método antigo (textarea invisível + execCommand),
    // que funciona onde a API moderna é negada
    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = code;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "0";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ta.setSelectionRange(0, code.length);
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    setCopied(ok);
    setCopyFailed(!ok);
    if (ok) window.setTimeout(() => setCopied(false), 2000);
  };

  // opção das armas: Fuzil AK e Escopeta de sempre + P40, MP5,
  // P90 e Thompson, cada uma com seu estilo de tiro
  // só o nome de cada arma, sem ícone nem descrição (pedido do dono)
  const WEAPON_OPTIONS: { id: WeaponId; label: string }[] = [
    { id: "fuzil", label: "Fuzil AK" },
    { id: "escopeta", label: "Escopeta" },
    { id: "p40", label: "P40" },
    { id: "mp5", label: "MP5" },
    { id: "p90", label: "P90" },
    { id: "thompson", label: "Thompson" },
  ];
  const weaponSeg = (
    value: WeaponId,
    onPick: (w: WeaponId) => void,
    label: string,
    // grade da Ranqueada BR, do Contra Bot e do X1 Local:
    // silhueta limpa + check na ativa; nos outros modos
    // continua só o nome
    withSilhouette = false,
  ) => (
    <div
      className={`seg weapons${withSilhouette ? " weapons-ranked" : ""}`}
      role="group"
      aria-label={label}
    >
      {WEAPON_OPTIONS.map((w) => (
        <button
          key={w.id}
          type="button"
          className={value === w.id ? "on" : ""}
          aria-pressed={value === w.id}
          aria-label={`${label}: ${w.label}${value === w.id ? ", selecionada" : ""}`}
          onClick={() => {
            unlockAudio();
            onPick(w.id);
          }}
        >
          {withSilhouette && <WeaponSilhouette id={w.id} />}
          <b>{w.label}</b>
          {withSilhouette && value === w.id && (
            <span className="weapon-check" aria-hidden="true">
              <LobbyIcon name="check" />
            </span>
          )}
        </button>
      ))}
    </div>
  );

  // tela de Entrar/Criar Conta, antes do menu, como na v177:
  // nome de usuário e senha, sem e-mail. Perfis salvos neste
  // aparelho aparecem pra tocar e preencher o nome — quem
  // abre o perfil é a senha. Perfil antigo ainda sem senha
  // define a senha no Entrar com o mesmo nome, sem repetir.
  const profilesScreen = (
    <div className="nick-screen">
      <img
        src={menuHero}
        alt=""
        aria-hidden="true"
        className="lobby-bg nick-bg"
      />
      <div className="lobby-shade nick-shade" aria-hidden="true" />
      <div className="nick-content">
        <div className="lobby-title nick-title">
          <h1 className="game-title hero-title">
            <span className="a">RUSH</span> <span className="b">STRIKE</span>
          </h1>
        </div>

        <form
          className="nick-card"
          aria-label={
            authMode === "login"
              ? "Entrar com nome de usuário e senha"
              : "Criar conta com nome de usuário e senha"
          }
          onSubmit={(e) => {
            e.preventDefault();
            void submitAuth();
          }}
        >
          <h2 className="nick-heading">
            {authMode === "login" ? "Entrar" : "Criar Conta"}
          </h2>

          <div className="auth-tabs" role="group" aria-label="Entrar ou criar conta">
            <button
              type="button"
              className={`auth-tab${authMode === "login" ? " on" : ""}`}
              aria-pressed={authMode === "login"}
              disabled={profileBusy}
              onClick={() => switchAuthMode("login")}
            >
              Entrar
            </button>
            <button
              type="button"
              className={`auth-tab${authMode === "register" ? " on" : ""}`}
              aria-pressed={authMode === "register"}
              disabled={profileBusy}
              onClick={() => switchAuthMode("register")}
            >
              Criar Conta
            </button>
          </div>

          {savedProfiles.length > 0 && (
            <div
              className="nick-list"
              role="group"
              aria-label="Perfis salvos neste celular"
            >
              <span className="nick-saved-label">
                Perfis salvos neste celular
              </span>
              {savedProfiles.map((profile) => (
                <div className="nick-profile-row" key={profile.profileKey}>
                  <button
                    type="button"
                    className="nick-profile"
                    disabled={profileBusy}
                    aria-label={`Entrar com o perfil ${profile.name || "salvo neste celular"}${
                      loggedIn && profile.profileKey === savedProfileKey
                        ? ", jogando agora"
                        : ""
                    }`}
                    onClick={() => void pickSavedProfile(profile)}
                  >
                    <LobbyIcon name="jogador" className="nick-profile-icon" />
                    <span className="nick-profile-name">
                      {profile.name || "Perfil salvo"}
                    </span>
                    <span className="nick-profile-sub">
                      {loggedIn && profile.profileKey === savedProfileKey
                        ? "jogando agora"
                        : "salvo neste celular"}
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`nick-remove${
                      removeProfileToken === profile.profileKey
                        ? " confirm"
                        : ""
                    }`}
                    aria-label={
                      removeProfileToken === profile.profileKey
                        ? `Confirmar remover o perfil ${profile.name || "salvo"} deste celular`
                        : `Remover o perfil ${profile.name || "salvo"} deste celular`
                    }
                    onClick={() => removeSavedProfile(profile)}
                  >
                    ✖
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="nick-field">
            <label className="nick-label" htmlFor="conta-nome">
              Nome de usuário
            </label>
            <div className="nick-input-wrap">
              <LobbyIcon name="jogador" className="nick-input-icon" />
              <input
                {...FIELDS.enterProfile.name}
                id="conta-nome"
                name="username"
                className="nick-input"
                type="text"
                aria-label="Nome de usuário"
                placeholder="Teu nome de usuário"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
              />
            </div>
          </div>

          <div className="nick-field">
            <label className="nick-label" htmlFor="conta-senha">
              Senha
            </label>
            <div className="nick-input-wrap">
              <LobbyIcon name="chave" className="nick-input-icon" />
              <input
                {...FIELDS.enterProfile.password}
                id="conta-senha"
                name="password"
                className="nick-input nick-password"
                type={showPassword ? "text" : "password"}
                aria-label="Senha"
                placeholder={
                  authMode === "login"
                    ? "Tua senha"
                    : "Cria uma senha (mín. 4)"
                }
                autoComplete={
                  authMode === "login" ? "current-password" : "new-password"
                }
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={passwordDraft}
                onChange={(e) => setPasswordDraft(e.target.value)}
              />
              <button
                type="button"
                className="nick-password-toggle"
                aria-label={showPassword ? "Ocultar a senha" : "Mostrar a senha"}
                aria-pressed={showPassword}
                onClick={() => {
                  unlockAudio();
                  setShowPassword((v) => !v);
                }}
              >
                {showPassword ? "Ocultar" : "Mostrar"}
              </button>
            </div>
          </div>

          {authMode === "register" && (
            <div className="nick-field">
              <label className="nick-label" htmlFor="conta-senha-confirma">
                Confirmar senha
              </label>
              <div className="nick-input-wrap">
                <LobbyIcon name="chave" className="nick-input-icon" />
                <input
                  {...FIELDS.enterProfile.password}
                  id="conta-senha-confirma"
                  name="password-confirm"
                  className="nick-input"
                  type={showPassword ? "text" : "password"}
                  aria-label="Confirmar senha"
                  placeholder="Repete a senha"
                  autoComplete="new-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={confirmPasswordDraft}
                  onChange={(e) => setConfirmPasswordDraft(e.target.value)}
                />
              </div>
            </div>
          )}

          {profileError && (
            <p role="alert" className="nick-error">
              {profileError}
            </p>
          )}
          {profileMsg && (
            <p className="nick-msg" aria-live="polite">
              {profileMsg}
            </p>
          )}

          <button type="submit" className="nick-submit" disabled={profileBusy}>
            {profileBusy
              ? authMode === "login"
                ? "ENTRANDO…"
                : "CRIANDO CONTA…"
              : authMode === "login"
                ? "ENTRAR"
                : "CRIAR CONTA"}
          </button>

          {hasProfile && (
            <button
              type="button"
              className="nick-back"
              onClick={() => {
                unlockAudio();
                setProfileError("");
                setProfileMsg("");
                setPasswordDraft("");
                setConfirmPasswordDraft("");
                setProfileState("in");
              }}
            >
              Voltar pro menu
            </button>
          )}

          <p className="nick-note">
            {authMode === "login"
              ? "Usa o mesmo nome e senha que tu criou. Teu perfil, patente, pontos e HUD continuam guardados no servidor."
              : "Sem e-mail: é só nome e senha. Guarda tua senha — é ela que abre teu perfil em outro celular. Perfil que já existe neste celular entra pela aba Entrar com o mesmo nome, sem perder pontos nem HUD."}
          </p>

          <p className="lobby-footer-credit nick-footer">
            Rush Strike · Jogo criado por Daniel Serra · {GAME_VERSION} ·{" "}
            {BUILD_MARKER}
          </p>
        </form>
      </div>
    </div>
  );

  // ranqueada em andamento agora (busca online contra jogador real
  // ou contra o Bot da busca): sair perde os pontos de derrota da
  // patente, e a confirmação de sair avisa o valor exato que sai
  // (no piso de 1.000 a perda real é menor, até zero)
  const bestPoints = Math.max(points, pointsBot);
  const rankedWins = Math.max(onlineWins, botWins);
  const liveRankedPoints =
    screen === "bot" && botRanked ? pointsBot : points;
  const currentRank = rankOf(liveRankedPoints);
  const rankedLossNow = Math.min(
    currentRank.loss,
    Math.max(0, liveRankedPoints - START_POINTS),
  );
  const onlineRankedLive =
    screen === "online" &&
    !!room?.matched &&
    (phase === "play" || phase === "roundEnd") &&
    !showEnd &&
    !oppLeft &&
    scores.me < WIN_SCORE &&
    scores.opp < WIN_SCORE;
  const botRankedLive = screen === "bot" && botRanked && !botEnd;
  const rankedLive = onlineRankedLive || botRankedLive;
  // o visual equipado agora — um só: o Rei Dourado (skin
  // Dourada) ou o desenho do personagem (soldado, animal ou
  // Ninja). Visual de patente só vale com os pontos dela;
  // caiu de patente, entra o Soldado Bravo até subir de novo
  // (a escolha continua guardada no perfil)
  const { character: effectiveCharacter, skin: effectiveSkin } =
    resolveLoadout(character, skin, bestPoints, rankedWins);
  void effectiveSkin;
  const equippedVisualId: VisualId = effectiveCharacter as VisualId;
  const equippedId: CharacterId = effectiveCharacter;
  // fileira de miniaturas de personagem (mesma do X1
  // Local): usada no Contra Bot pro personagem do jogador
  // (com cadeado da patente) e pro do bot (livre, com a
  // opção Aleatório na frente)
  const characterMiniRow = (
    label: string,
    selected: CharacterId | "aleatorio",
    onPick: (visual: Visual) => void,
    opts: { respectLock: boolean; allowRandom?: boolean },
  ) => (
    <div
      className="character-mini-row"
      role="group"
      aria-label={label}
    >
      {opts.allowRandom && (
        <button
          type="button"
          className={`character-mini${selected === "aleatorio" ? " on" : ""}`}
          aria-pressed={selected === "aleatorio"}
          aria-label={`${label}: Aleatório`}
          onClick={() => {
            unlockAudio();
            setBotCharacter("aleatorio");
          }}
        >
          {selected === "aleatorio" && (
            <span
              className="weapon-check character-check"
              aria-hidden="true"
            >
              <LobbyIcon name="check" />
            </span>
          )}
          <span className="character-mini-random" aria-hidden="true">
            ?
          </span>
          <small>Aleatório</small>
        </button>
      )}
      {VISUALS.map((v) => {
        const locked =
          opts.respectLock &&
          !visualUnlocked(v, bestPoints, rankedWins);
        const isSelected = selected === v.preview;
        return (
          <button
            key={v.id}
            type="button"
            className={`character-mini${isSelected ? " on" : ""}${locked ? " locked" : ""}`}
            aria-pressed={isSelected}
            aria-label={
              locked
                ? `${label}: ${v.name}, bloqueado. Libera chegando na patente ${v.unlockRank}, com ${fmtPoints(v.unlockPoints)} pontos.`
                : `${label}: ${v.name}`
            }
            onClick={() => {
              unlockAudio();
              if (!locked) onPick(v);
            }}
          >
            {isSelected && (
              <span
                className="weapon-check character-check"
                aria-hidden="true"
              >
                <LobbyIcon name="check" />
              </span>
            )}
            <CharacterPreview
              id={v.preview}
              className="character-mini-img"
            />
            <small>
              {locked ? (
                <>
                  <LobbyIcon name="cadeado" />
                  {v.unlockRank}
                </>
              ) : (
                v.short
              )}
            </small>
          </button>
        );
      })}
    </div>
  );
  // voltar no meio da partida sai pelo mesmo caminho do botão
  // Sair: na ranqueada perde a derrota e mostra o aviso no menu
  exitMatchRef.current = () => {
    if (screen === "online") void leaveRoom();
    else if (screen === "bot") leaveBot();
    else if (screen === "local") backToMenu();
  };
  const rankedExitWarning = !pauseOpen && confirmExit && rankedLive && (
    <div
      role="alert"
      style={{
        position: "absolute",
        top: "calc(max(8px, env(safe-area-inset-top)) + 44px)",
        left: 8,
        zIndex: 6,
        maxWidth: "min(320px, calc(100vw - 16px))",
        background: "rgba(69,10,10,.92)",
        border: "1.5px solid #f87171",
        color: "#fecaca",
        borderRadius: 14,
        padding: "8px 12px",
        fontWeight: 800,
        fontSize: 13,
        lineHeight: 1.4,
      }}
    >
      ⚠️ Abandonar a ranqueada perde{" "}
      {rankedLossNow > 0 ? `−${fmtPoints(rankedLossNow)} pontos` : "a derrota"} (
      {currentRank.label}), igual a perder a partida. Toca em Sair de novo pra
      confirmar.
    </div>
  );

  // menu da partida (ícone de pausa): Continuar fecha na hora;
  // Sair mantém a confirmação de dois toques e, na Ranqueada,
  // o aviso exato da perda. Online/ranqueada não pausa — o
  // aviso deixa isso claro pra ninguém abrir achando que
  // congelou o rival.
  const pauseIsLive = screen === "online" || (screen === "bot" && botRanked);
  const pauseMenu = pauseOpen &&
    screen !== "menu" &&
    !showEnd &&
    !botEnd &&
    !localEnd &&
    !(screen === "online" && oppLeft) && (
      <div className="pause-overlay">
        <div
          className="pause-panel"
          role="dialog"
          aria-modal="true"
          aria-label={pauseIsLive ? "Menu da partida" : "Partida pausada"}
        >
          <h2 className="pause-title">
            {pauseIsLive ? "MENU DA PARTIDA" : "PAUSA"}
          </h2>
          <p className="pause-note">
            {pauseIsLive
              ? "A partida continua rolando — este menu não pausa o jogo nem o rival."
              : "Partida pausada neste aparelho."}
          </p>
          {confirmExit && rankedLive && (
            <p className="pause-warning" role="alert">
              ⚠️ Abandonar a ranqueada perde{" "}
              {rankedLossNow > 0
                ? `−${fmtPoints(rankedLossNow)} pontos`
                : "a derrota"}{" "}
              ({currentRank.label}), igual a perder a partida. Toca em
              Confirmar saída pra sair mesmo.
            </p>
          )}
          {confirmExit && !rankedLive && (
            <p className="pause-warning" role="alert">
              Sair encerra esta partida. Toca em Confirmar saída pra sair
              mesmo.
            </p>
          )}
          <button
            type="button"
            className="pause-continue"
            onClick={() => {
              unlockAudio();
              setConfirmExit(false);
              setPauseOpen(false);
            }}
          >
            ▶ CONTINUAR
          </button>
          <button
            type="button"
            className={`pause-exit${confirmExit ? " confirm" : ""}`}
            aria-label={
              confirmExit
                ? rankedLive
                  ? `Confirmar sair da ranqueada e perder ${rankedLossNow} pontos`
                  : "Confirmar sair da partida"
                : "Sair da partida"
            }
            onClick={() =>
              exitTap(() => {
                setPauseOpen(false);
                if (screen === "online") void leaveRoom();
                else if (screen === "bot") leaveBot();
                else if (screen === "local") backToMenu();
              })
            }
          >
            {confirmExit
              ? rankedLive && rankedLossNow > 0
                ? `⚠️ CONFIRMAR SAÍDA · −${fmtPoints(rankedLossNow)} Pontos`
                : "⚠️ CONFIRMAR SAÍDA"
              : "SAIR DA PARTIDA"}
          </button>
        </div>
      </div>
    );

  // indicador de ping (pedido do dono): verde até 60ms,
  // amarelo/laranja de 61 a 150ms, vermelho acima — dá pra ver
  // na hora se o lag é da conexão/servidor. Fica pequenininho na
  // faixa do topo, colado na borda esquerda abaixo da pausa/tela
  // cheia e fora do placar: não cobre o FPS no canto do placar,
  // nem soldado, nome ou placar de ninguém.
  // O ícone é SVG na cor do ping (o emoji 📶 tem cor própria
  // laranja no Android e ignorava a cor do texto: Ping 0ms
  // aparecia com ícone laranja)
  const pingColor =
    pingMs === null ? "#c7d2fe" : pingMs <= 60 ? "#4ade80" : pingMs <= 150 ? "#fbbf24" : "#f87171";
  const pingBars = (filled: number) => (
    <svg width="13" height="11" viewBox="0 0 13 11" aria-hidden="true" style={{ flexShrink: 0 }}>
      {[3, 5.5, 8, 10.5].map((h, i) => (
        <rect
          key={h}
          x={i * 3.4}
          y={11 - h}
          width="2.4"
          height={h}
          rx="0.7"
          fill={i < filled ? "currentColor" : "rgba(255,255,255,.22)"}
        />
      ))}
    </svg>
  );
  const pingFilled =
    pingMs === null ? 0 : pingMs <= 60 ? 4 : pingMs <= 100 ? 3 : pingMs <= 150 ? 2 : 1;
  const pingChip = (
    <div
      role="status"
      aria-label={pingMs === null ? "Medindo o ping" : `Ping ${pingMs} milissegundos`}
      style={{
        position: "absolute",
        top: "calc(max(4px, env(safe-area-inset-top)) + 34px)",
        left: 4,
        zIndex: 6,
        background: "rgba(6,9,20,.45)",
        border: "1px solid rgba(165,180,252,.35)",
        color: pingColor,
        borderRadius: 999,
        padding: "0px 6px",
        fontWeight: 800,
        fontSize: 10,
        lineHeight: 1.5,
        pointerEvents: "none",
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
      }}
    >
      {pingBars(pingFilled)}
      {pingMs === null ? "Ping …" : `Ping ${pingMs}ms`}
    </div>
  );

  // contra o Bot (treino, Duo e a queda da busca ranqueada) a
  // partida roda 100% neste aparelho, sem servidor nem rede:
  // o ping é 0ms de verdade, fixo, no mesmo lugar do chip online
  const localPingChip = (
    <div
      role="status"
      aria-label="Ping 0 milissegundos, partida local neste aparelho"
      style={{
        position: "absolute",
        top: "calc(max(4px, env(safe-area-inset-top)) + 34px)",
        left: 4,
        zIndex: 6,
        background: "rgba(6,9,20,.45)",
        border: "1px solid rgba(165,180,252,.35)",
        color: "#4ade80",
        borderRadius: 999,
        padding: "0px 6px",
        fontWeight: 800,
        fontSize: 10,
        lineHeight: 1.5,
        pointerEvents: "none",
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
      }}
    >
      {pingBars(4)}
      Ping 0ms
    </div>
  );

  // emojis pra se comunicar com o adversário na partida online
  // (contra jogador real e também quando a busca ranqueada cai
  // contra o Bot): toca no 😊 e os emojis aparecem; escolheu, a
  // bolhinha aparece em cima do personagem pros dois verem
  const emojiControls = (
    <>
      <button
        type="button"
        className="emoji-btn"
        aria-label="Emojis pra falar com o adversário"
        aria-expanded={emojiOpen}
        onClick={() => {
          unlockAudio();
          setEmojiOpen((v) => !v);
        }}
      >
        😊
      </button>
      {emojiOpen && (
        <div
          className="emoji-picker"
          role="group"
          aria-label="Escolher emoji pra mandar pro adversário"
        >
          {MATCH_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className="emoji-pick"
              aria-label={`Mandar emoji ${
                emoji === "😡"
                  ? "bravo"
                  : emoji === "😎"
                    ? "de óculos escuros"
                    : emoji === "😭"
                      ? "chorando"
                      : "rindo"
              } pro adversário`}
              onClick={() => {
                unlockAudio();
                gameRef.current?.sendEmoji(emoji);
                setEmojiOpen(false);
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </>
  );

  // bloco SALA PRIVADA (v201): só na tela própria que o
  // modo SALA X1 do lobby abre (saiu da RANQUEADA
  // BR), pro amigo achar fácil onde colocar o código.
  // Criar e entrar usam as mesmas funções de sempre.
  const privateRoomBlock = (
    <div className="private-room">
      <div className="private-room-head">
        <b>SALA PRIVADA</b>
      </div>
      <div className="private-room-arena">
        <img
          src={
            {
              classica: arenaBaseMilitarImg,
              "ferro-velho": arenaFerroVelhoImg,
              "pos-apocalipse": arenaApocalipseImg,
              "porto-pirata": arenaPortoPirataImg,
            }[arena]
          }
          alt=""
          aria-hidden="true"
        />
        <span>
          <small>1ª RODADA</small>
          <b>{ARENA_LABEL[arena]}</b>
          <small>Muda a cada rodada</small>
        </span>
      </div>
      <button
        type="button"
        className="ghost wide private-room-create"
        disabled={busy}
        onClick={() => void createRoom()}
      >
        {busy ? "CRIANDO…" : "CRIAR SALA"}
      </button>
      <div className="private-room-join">
        <input
          className="code-input"
          aria-label="Código da sala"
          placeholder="CÓDIGO"
          maxLength={4}
          autoCapitalize="characters"
          autoCorrect="off"
          value={joinCode}
          onChange={(e) =>
            setJoinCode(
              e.target.value
                .toUpperCase()
                .replace(/[^A-Z0-9]/g, ""),
            )
          }
          onKeyDown={(e) => {
            if (e.key === "Enter") void joinRoom(joinCode);
          }}
        />
        <button
          type="button"
          className="ghost private-room-enter"
          disabled={busy}
          aria-label="Entrar com o código da sala"
          onClick={() => void joinRoom(joinCode)}
        >
          {busy ? "ENTRANDO…" : "ENTRAR"}
        </button>
      </div>
      <p className="card-note private-room-note">
        Entra pelo <b>mesmo link</b> que teu amigo abriu
        pra criar a sala.
      </p>
      {savedRoom && (
        <button
          type="button"
          className="ghost wide private-room-back"
          disabled={busy}
          onClick={() => void joinRoom(savedRoom.code)}
        >
          ↩ Voltar pra sala {savedRoom.code}
        </button>
      )}
      {error && (
        <p role="alert" className="menu-error">
          {error}
        </p>
      )}
    </div>
  );

  return (
    <div ref={rootRef} className={expanded ? "game-root expanded" : "game-root"}>
      <canvas ref={canvasRef} className="block" aria-label="Arena do jogo" />
      {pauseMenu}

      {screen === "menu" && (
        <img src={menuWallpaper} alt="" aria-hidden="true" className="menu-wallpaper" />
      )}

      {editingControls && (
        <ControlsEditor
          layout={controlsLayout}
          opacity={controlsOpacity}
          onChange={(next) => {
            setControlsLayout(next);
            saveControlsLayout(next);
          }}
          onOpacityChange={(next) => {
            setControlsOpacity(next);
            saveControlsOpacity(next);
          }}
          onClose={() => {
            unlockAudio();
            setEditingControls(false);
          }}
        />
      )}

      {/* portão do perfil: conferindo o perfil salvo neste
          celular, tela de perfis, e só depois o menu/partida */}
      {screen === "menu" && profileState === "checking" && (
        <div className="nick-screen" role="status" aria-label="Abrindo teu perfil salvo neste celular">
          <img src={menuHero} alt="" aria-hidden="true" className="lobby-bg" />
          <div className="lobby-shade" aria-hidden="true" />
          <div className="nick-content nick-checking">
            <div className="lobby-title nick-title">
              <h1 className="game-title hero-title">
                <span className="a">RUSH</span> <span className="b">STRIKE</span>
              </h1>
                </div>
            <div className="boot-loading-bar" aria-hidden="true">
              <span />
            </div>
            <p className="nick-checking-text">Abrindo teu perfil…</p>
          </div>
        </div>
      )}
      {screen === "menu" && profileState === "profiles" && profilesScreen}

      {screen === "menu" && profileState === "in" && (
        <div
          className={
            menuView === "home"
              ? "overlay menu-overlay lobby-overlay"
              : `overlay menu-overlay view-${menuView}`
          }
          style={
            menuView === "home"
              ? ({
                  "--lobby-accent": ARENA_THEME[arena].accent,
                  "--lobby-play-a": ARENA_THEME[arena].playA,
                  "--lobby-play-b": ARENA_THEME[arena].playB,
                } as CSSProperties)
              : undefined
          }
        >
          {menuView === "home" && (
            <>
              {/* arte do soldado em tela cheia, sem caixa: o
                  lobby inteiro flutua sobre ela com degradê
                  escuro nas bordas pra leitura */}
              <img
                src={menuHero}
                alt=""
                aria-hidden="true"
                className="lobby-bg lobby-bg-home"
              />
              <div className="lobby-shade" aria-hidden="true" />
              <div className="lobby-tint" aria-hidden="true" />
              <div className="home-menu">
                {(() => {
                  const lobbyPoints =
                    rankedKind === "bot" ? pointsBot : points;
                  const rank = rankOf(lobbyPoints);
                  const lvl = profileLevel(profileXp);
                  const modes = [
                    {
                      id: "bot" as const,
                      label: "Bot",
                      sub: "Treino",
                      icon: "robo" as LobbyIconName,
                      aria: "Contra Bot, treino sozinho",
                    },
                    {
                      id: "local" as const,
                      label: "X1 Local",
                      sub: "2 jogadores",
                      icon: "dois" as LobbyIconName,
                      aria: "X1 Local, dois jogadores no mesmo dispositivo",
                    },
                    {
                      id: "sala" as const,
                      label: "Sala X1",
                      sub: "Com código",
                      icon: "chave" as LobbyIconName,
                      aria: "Sala X1: criar sala com código ou entrar com o código de um amigo",
                    },
                  ];
                  const selectedMode =
                    modes.find((m) => m.id === homeMode) ?? modes[0]!;
                  const arenas = [
                    {
                      id: "classica" as const,
                      label: "Base no Deserto",
                      img: arenaBaseMilitarImg,
                      icon: "escudo" as LobbyIconName,
                      color: "#b7c26a",
                    },
                    {
                      id: "ferro-velho" as const,
                      label: "Ferro-Velho",
                      img: arenaFerroVelhoImg,
                      icon: "chave" as LobbyIconName,
                      color: "#fb923c",
                    },
                    {
                      id: "pos-apocalipse" as const,
                      label: "Apocalipse",
                      img: arenaApocalipseImg,
                      icon: "alerta" as LobbyIconName,
                      color: "#a3e635",
                    },
                    {
                      id: "porto-pirata" as const,
                      label: "Porto Pirata",
                      img: arenaPortoPirataImg,
                      icon: "ancora" as LobbyIconName,
                      color: "#f5c04e",
                    },
                  ];
                  // JOGAR no modo BOT abre a tela CONTRA BOT
                  // (arma, dificuldade e arma do bot, pedido
                  // do dono v198) e no modo RANQUEADA abre a
                  // tela RANQUEADA BR pra escolher a arma
                  // antes da busca (v200, igual ao Bot): a
                  // busca só começa no COMEÇAR dentro
                  // dela, com a arma escolhida. X1 Local
                  // também abre a tela do modo pelo JOGAR
                  // (armas/personagem do vermelho), pra nada
                  // sumir: o botão Ajustes abre só as
                  // Configurações, sem tela de modo nenhuma.
                  // SALA X1 é modo selecionável igual
                  // aos outros (v204, nome novo na v205):
                  // apertar nele só seleciona/destaca e o
                  // botão grande vira JOGAR SALA X1;
                  // apertar JOGAR abre a
                  // tela SALA PRIVADA (v201: criar com
                  // código ou entrar com o código do
                  // amigo, sem criar direto; lógica do Duo
                  // intacta, só sem botão no lobby).
                  // Sem
                  // perfil aberto, a trava guarda a intenção
                  // "view": ao entrar na conta, cai na tela
                  // RANQUEADA BR pra escolher a arma, sem
                  // começar a busca sozinho
                  const playSelected = () => {
                    unlockAudio();
                    if (homeMode === "bot") setMenuView("bot");
                    else if (homeMode === "local") setMenuView("local");
                    else if (homeMode === "sala") {
                      setError("");
                      setMenuView("sala");
                    } else if (requireProfileForRanked("view")) {
                      setSearchNotFound(false);
                      setMenuView("online");
                    }
                  };
                  // Ajustes é só Configurações (v200): nada
                  // de tela de modo, arma ou sala aqui dentro
                  const openSettings = () => {
                    unlockAudio();
                    setMenuView("settings");
                  };
                  return (
                    <>
                      {/* barra superior metálica compacta
                          (referência do dono, v193): esquerda
                          avatar chanfrado na cor da patente,
                          nome, patente com ícone e barra fina
                          de XP + Nv. (tocar abre o perfil; o
                          selo de verificado continua só do
                          perfil verificado); direita pílula de
                          pontos e Ajustes com engrenagem (abre
                          só as Configurações, v200) */}
                      <header className="lobby-topbar">
                        <button
                          type="button"
                          className="lobby-profile"
                          style={
                            { "--rank-color": rank.color } as CSSProperties
                          }
                          aria-label={`Perfil de ${playerName || "Bravo"}${myVerified ? ", verificado de influenciador" : ""}. Patente ${rank.label}${rank.nextLabel ? `, faltam ${fmtPoints(rank.toNext)} pontos pra ${rank.nextLabel}` : ", patente máxima"}. Nível ${lvl.level}, ${lvl.into} de ${lvl.need} XP. Toca pra abrir teu perfil.`}
                          onClick={() => {
                            unlockAudio();
                            setViewedProfile(null);
                            setMenuView("profile");
                          }}
                        >
                          <span className="lobby-avatar-wrap" aria-hidden="true">
                            <span className="lobby-avatar">
                              <CharacterPreview
                                id={equippedId}
                                className="lobby-avatar-img"
                              />
                            </span>
                            {myVerified && <VerifiedHexSeal />}
                          </span>
                          <span className="lobby-profile-text">
                            <b className="lobby-profile-name">
                              {playerName || "Bravo"}
                            </b>
                            <span className="lobby-profile-rank">
                              <RankEmblem
                                name={rank.name}
                                pips={rank.divIdx + 1}
                              />
                              <span>{rank.label}</span>
                            </span>
                            <span className="lobby-profile-xp" aria-hidden="true">
                              <span className="lobby-profile-xp-bar">
                                <span
                                  style={{
                                    width: `${lvl.need > 0 ? Math.min(100, Math.max(3, (lvl.into / lvl.need) * 100)) : 3}%`,
                                  }}
                                />
                              </span>
                              <span className="lobby-profile-level">
                                Nv. {lvl.level}
                              </span>
                            </span>
                          </span>
                        </button>
                        <span
                          className="lobby-points"
                          aria-label={`${fmtPoints(lobbyPoints)} pontos na Ranqueada ${rankedKind === "bot" ? "Contra Bot" : "Online"}`}
                        >
                          <LobbyIcon name="estrela" />
                          {fmtPoints(lobbyPoints)}
                          <small>Pontos</small>
                        </span>
                        <button
                          type="button"
                          className="lobby-setup-top"
                          aria-label="Ajustes: configurações do jogo, botões, gráficos, FPS, música e conta"
                          onClick={openSettings}
                        >
                          <LobbyIcon name="engrenagem" />
                          <small>Ajustes</small>
                        </button>
                      </header>

                      {/* toast flutuante (some sozinho em 3s,
                          ver efeito do profileMsg): não ocupa
                          espaço no layout nem tapa o soldado */}
                      {profileMsg && (
                        <button
                          type="button"
                          className="profile-home-msg profile-home-toast"
                          aria-label={`${profileMsg} Toca pra fechar o aviso.`}
                          onClick={() => setProfileMsg("")}
                        >
                          {profileMsg}
                        </button>
                      )}
                      {forfeitMsg && (
                        <button
                          type="button"
                          className="forfeit-home-msg"
                          aria-label={`${forfeitMsg} Toca pra fechar o aviso.`}
                          onClick={() => setForfeitMsg("")}
                        >
                          {forfeitMsg} ✖
                        </button>
                      )}
                      {/* erro que sobrou de uma tela de modo
                          aparece aqui mesmo, sem travar o lobby */}
                      {error && (
                        <button
                          type="button"
                          className="forfeit-home-msg"
                          role="alert"
                          aria-label={`${error} Toca pra fechar o aviso.`}
                          onClick={() => setError("")}
                        >
                          {error} ✖
                        </button>
                      )}

                      <div
                        className="lobby-spacer lobby-spacer-top"
                        aria-hidden="true"
                      />

                      {/* atalhos verticais na esquerda
                          (referência v193): Personagens e Top
                          Regional em botões metálicos
                          chanfrados, ícone em cima do nome,
                          sem tapar o rosto nem a arma do
                          herói no centro */}
                      <div className="lobby-side">
                        <button
                          type="button"
                          className="lobby-side-btn"
                          aria-label={`Personagens. O visual equipado agora é ${visualName(equippedVisualId)}. Toca pra trocar de visual.`}
                          onClick={() => {
                            unlockAudio();
                            setMenuView("characters");
                          }}
                        >
                          <LobbyIcon name="dois" />
                          <span>Personagens</span>
                        </button>
                        <button
                          type="button"
                          className="lobby-side-btn"
                          aria-label="Top Global, classificação dos melhores jogadores da Ranqueada Contra Bot e da Ranqueada Online"
                          onClick={() => {
                            unlockAudio();
                            setTopMode(rankedKind);
                            setMenuView("ranking");
                          }}
                        >
                          <LobbyIcon name="trofeu" />
                          <span>Top Global</span>
                        </button>
                        <button
                          type="button"
                          className="lobby-side-btn"
                          aria-label={`Amigos: teu ID, adicionar amigo pelo ID e pedidos de amizade${friendsData && friendsData.incoming.length > 0 ? `. ${friendsData.incoming.length} ${friendsData.incoming.length === 1 ? "pedido esperando" : "pedidos esperando"} resposta` : ""}`}
                          onClick={() => {
                            unlockAudio();
                            setMenuView("friends");
                          }}
                        >
                          <LobbyIcon name="dois" />
                          <span>Amigos</span>
                          {friendsData && friendsData.incoming.length > 0 && (
                            <span className="lobby-side-badge" aria-hidden="true">
                              {friendsData.incoming.length}
                            </span>
                          )}
                        </button>
                      </div>

                      <div className="lobby-spacer" aria-hidden="true" />

                      {/* logo metálico abaixo do personagem,
                          sem cobrir o rosto nem a arma: RUSH
                          branco/prata e STRIKE vermelho,
                          empilhados como na referência */}
                      <div className="lobby-title">
                        <h1 className="game-title hero-title">
                          <span className="a">RUSH</span>
                          <span className="b">STRIKE</span>
                        </h1>
                      </div>

                      {/* painel de baixo: mapa, modo e JOGAR */}
                      <div className="lobby-dock">
                        <div className="lobby-dock-head">
                          <span>Arena da 1ª rodada</span>
                          <small>Muda a cada rodada</small>
                        </div>
                        <div
                          className="lobby-arenas"
                          role="group"
                          aria-label="Escolher a arena de combate"
                        >
                          {arenas.map((a) => (
                            <button
                              key={a.id}
                              type="button"
                              className={`lobby-arena${arena === a.id ? " on" : ""}`}
                              style={
                                { "--map-color": a.color } as CSSProperties
                              }
                              aria-pressed={arena === a.id}
                              aria-label={`Arena ${a.label}${arena === a.id ? ", selecionada" : ""}`}
                              onClick={() => {
                                unlockAudio();
                                pickArena(a.id);
                              }}
                            >
                              <img
                                src={a.img}
                                alt=""
                                aria-hidden="true"
                                className="lobby-arena-img"
                              />
                              <span className="lobby-arena-name">
                                {a.label}
                              </span>
                              {arena === a.id && (
                                <span
                                  className="lobby-arena-check"
                                  aria-hidden="true"
                                >
                                  <LobbyIcon name="check" />
                                </span>
                              )}
                            </button>
                          ))}
                        </div>

                        <div className="lobby-dock-head lobby-modes-head">
                          <span>Modo de jogo</span>
                        </div>
                        <div
                          className="lobby-modes"
                          role="group"
                          aria-label="Escolher o modo de jogo"
                        >
                          {modes.map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              className={`lobby-mode mode-${m.id}${homeMode === m.id ? " on" : ""}`}
                              aria-pressed={homeMode === m.id}
                              aria-label={`${m.aria}${homeMode === m.id ? ", modo selecionado" : ""}`}
                              onClick={() => {
                                unlockAudio();
                                setHomeMode(m.id);
                              }}
                            >
                              <LobbyIcon name={m.icon} />
                              <b>{m.label}</b>
                              <small>{m.sub}</small>
                            </button>
                          ))}
                          {/* fileira de modos só com BOT,
                              X1 LOCAL e SALA X1: apertar só
                              seleciona, JOGAR abre a tela do
                              modo. Ranqueada não fica aqui —
                              ela mora nos dois botões logo
                              abaixo, sempre visíveis */}
                        </div>

                        <div
                          className="lobby-ranked-kind"
                          role="group"
                          aria-label="Tipo de ranqueada"
                        >
                          <button
                            type="button"
                            className={`lobby-ranked-kind-btn${homeMode === "online" && rankedKind === "bot" ? " on" : ""}`}
                            aria-pressed={homeMode === "online" && rankedKind === "bot"}
                            aria-label={`Ranqueada Contra Bot, valendo pontos e XP${homeMode === "online" && rankedKind === "bot" ? ", selecionada" : ""}`}
                            onClick={() => {
                              unlockAudio();
                              setHomeMode("online");
                              pickRankedKind("bot");
                              setSearchNotFound(false);
                            }}
                          >
                            <LobbyIcon name="robo" />
                            <span>
                              <b>RANQUEADA CONTRA BOT</b>
                            </span>
                          </button>
                          <button
                            type="button"
                            className={`lobby-ranked-kind-btn${homeMode === "online" && rankedKind === "online" ? " on" : ""}`}
                            aria-pressed={homeMode === "online" && rankedKind === "online"}
                            aria-label={`Ranqueada Online, contra pessoas reais, valendo pontos e XP${homeMode === "online" && rankedKind === "online" ? ", selecionada" : ""}`}
                            onClick={() => {
                              unlockAudio();
                              setHomeMode("online");
                              pickRankedKind("online");
                              setSearchNotFound(false);
                            }}
                          >
                            <LobbyIcon name="globo" />
                            <span>
                              <b>RANQUEADA ONLINE</b>
                              <small>
                                Pessoas reais · ★ {fmtPoints(points)}
                              </small>
                            </span>
                          </button>
                        </div>

                        <div className="lobby-play-row">
                          <button
                            type="button"
                            className="lobby-play"
                            aria-label={
                              homeMode === "bot"
                                ? "Jogar contra o Bot: escolher arma e dificuldade"
                                : homeMode === "online"
                                  ? `Jogar Ranqueada ${rankedKind === "bot" ? "Contra Bot" : "Online"}: escolher a arma antes de começar`
                                  : homeMode === "sala"
                                    ? "Jogar Sala X1: abrir a Sala Privada pra criar com código ou entrar com o código de um amigo"
                                    : `Jogar ${selectedMode.aria}`
                            }
                            onClick={playSelected}
                          >
                            <LobbyIcon name="play" className="lobby-play-icon" />
                            <span className="lobby-play-text">
                              <b>JOGAR</b>
                              <small>
                                {homeMode === "online"
                                  ? `RANQUEADA ${rankedKind === "bot" ? "CONTRA BOT" : "ONLINE"}`
                                  : selectedMode.label}
                              </small>
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* crédito e versão discretos no rodapé
                          da tela inicial, longe do logo */}
                      <p className="lobby-footer-credit">
                        Jogo criado por Daniel Serra · {GAME_VERSION} ·{" "}
                        {BUILD_MARKER}
                      </p>
                    </>
                  );
                })()}
              </div>
            </>
          )}

          {menuView !== "home" && (
            <>
              <div className={`menu-screen-head view-${menuView}`}>
              <div className="menu-topbar">
                <button
                  type="button"
                  className="back-btn"
                  aria-label={
                    menuView === "profile" && viewedProfile
                      ? viewedProfile.returnTo === "friends"
                        ? "Voltar aos Amigos"
                        : "Voltar ao Top Global"
                      : "Voltar ao menu"
                  }
                  onClick={() => {
                    unlockAudio();
                    if (searching || rankedWaiting) cancelMatchmaking();
                    setSearchNotFound(false);
                    if (menuView === "profile" && viewedProfile) {
                      setMenuView(viewedProfile.returnTo);
                      setViewedProfile(null);
                    } else {
                      setViewedProfile(null);
                      setMenuView("home");
                    }
                    setError("");
                  }}
                >
                  <span aria-hidden="true">‹</span> VOLTAR
                </button>
              </div>

              {menuView === "bot" && (
                <h1 className="game-title small">
                  <span className="a">CONTRA</span> BOT
                </h1>
              )}
              {menuView === "duo" && (
                <>
                  <h1 className="game-title small">
                    MODO <span className="a">DUO</span>
                  </h1>
                  <p className="sub">
                    2 contra 2: tu e teu parceiro contra dois rivais
                  </p>
                </>
              )}
              {menuView === "local" && (
                <h1 className="game-title small">
                  X1 <span className="a">LOCAL</span>
                </h1>
              )}
              {menuView === "online" && (
                <h1 className="game-title small ranked-title">
                  RANQUEADA{" "}
                  <span className="a">
                    {rankedKind === "bot" ? "CONTRA BOT" : "ONLINE"}
                  </span>
                </h1>
              )}
              {menuView === "sala" && (
                <h1 className="game-title small">
                  SALA <span className="a">PRIVADA</span>
                </h1>
              )}
              {menuView === "ranking" && (
                <h1 className="game-title small">
                  ⭐ TOP <span className="a">GLOBAL</span>
                </h1>
              )}
              {menuView === "friends" && (
                <h1 className="game-title small">
                  MEUS <span className="a">AMIGOS</span>
                </h1>
              )}
              {menuView === "profile" && (
                <h1 className="game-title small">
                  {viewedProfile ? "PERFIL DO" : "MEU"}{" "}
                  <span className="a">
                    {viewedProfile ? "JOGADOR" : "PERFIL"}
                  </span>
                </h1>
              )}
              {menuView === "characters" && (
                <h1 className="game-title small">
                  PERSONAGENS
                </h1>
              )}
              {menuView === "settings" && (
                <h1 className="game-title small">
                  AJUSTES
                </h1>
              )}
              </div>
              {menuView === "characters" && (
                <p className="sub characters-sub">
                  Escolha seu visual — visível para todos os jogadores.
                </p>
              )}

              <div className="menu-col">
                {menuView === "characters" && (
                  <section
                    className="card characters"
                    aria-label="Equipar visual"
                  >
                    {/* filtro simples: Todos | Liberados |
                        Bloqueados */}
                    <div
                      className="seg visual-filter"
                      role="group"
                      aria-label="Filtrar visuais"
                    >
                      {(
                        [
                          ["todos", "TODOS"],
                          ["liberados", "LIBERADOS"],
                          ["bloqueados", "BLOQUEADOS"],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          className={visualFilter === value ? "on" : ""}
                          aria-pressed={visualFilter === value}
                          aria-label={`Mostrar visuais: ${label}`}
                          onClick={() => {
                            unlockAudio();
                            setVisualFilter(value);
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {/* grade unificada: soldados e skins juntos,
                        dos liberados/comuns até os lendários;
                        um visual equipado por vez */}
                    <div className="character-grid">
                      {VISUALS.filter((v) => {
                        const locked = !visualUnlocked(
                          v,
                          bestPoints,
                          rankedWins,
                        );
                        return visualFilter === "todos"
                          ? true
                          : visualFilter === "liberados"
                            ? !locked
                            : locked;
                      }).map((v) => {
                        const locked = !visualUnlocked(
                          v,
                          bestPoints,
                          rankedWins,
                        );
                        const selected = equippedVisualId === v.id;
                        // soldados também levam a tag COMUM
                        // no card (só visual; o dado segue
                        // sem raridade como sempre foi)
                        const displayRarity = v.rarity ?? "COMUM";
                        const rarityClass =
                          v.rarity === "LENDÁRIA"
                            ? "lendaria"
                            : v.rarity === "ÉPICA"
                              ? "epica"
                              : v.rarity === "RARA"
                                ? "rara"
                                : "comum";
                        return (
                          <button
                            key={v.id}
                            type="button"
                            className={`character-card rarity-${rarityClass}${selected ? " on" : ""}${locked ? " locked" : ""}${v.id === "bebe-stive" ? " bebe" : ""}`}
                            aria-pressed={selected}
                            aria-label={
                              locked
                                ? `${v.name}${v.rarity ? `, ${v.rarity.toLowerCase()}` : ""}, bloqueado. Libera chegando na patente ${v.unlockRank}, com ${fmtPoints(v.unlockPoints)} pontos${v.unlockWins !== null ? `, ou vencendo ${v.unlockWins} partidas na Ranqueada online (tu tem ${rankedWins})` : ""}. Faltam ${fmtPoints(Math.max(0, v.unlockPoints - bestPoints))} pontos.`
                                : selected
                                  ? `${v.name}${v.rarity ? `, ${v.rarity.toLowerCase()}` : ""}, visual equipado agora`
                                  : `Equipar ${v.name}${v.rarity ? `, ${v.rarity.toLowerCase()}` : ""}`
                            }
                            onClick={() => {
                              unlockAudio();
                              if (!locked) pickVisual(v);
                            }}
                          >
                            {/* tag de raridade no canto do
                                card, sem cobrir coroa, orelha
                                nem antena do boneco */}
                            <span
                              className="character-card-top"
                              aria-hidden="true"
                            >
                              <span
                                className={`character-tag rarity-${rarityClass}`}
                              >
                                {locked && <LobbyIcon name="cadeado" />}
                                {displayRarity}
                              </span>
                            </span>
                            {/* palco PRO de todos os personagens
                                (estilo dos prompts do dono): disco
                                de brilho e aro na cor de cada um,
                                com faíscas subindo */}
                            <span
                              className={`skin-aura-stage skin-aura-${v.id}`}
                              aria-hidden="true"
                            >
                              <>
                                <i className="skin-spark s1" />
                                <i className="skin-spark s2" />
                                <i className="skin-spark s3" />
                                <i className="skin-spark s4" />
                              </>
                              <CharacterPreview
                                id={v.preview}
                                className="character-card-img skin-fx-bebe"
                              />
                            </span>
                            <b>{v.name}</b>
                            <span className="character-card-status">
                              {locked && selected ? (
                                // personagem de entrada equipado
                                // antes da patente do cadeado
                                // (Cão Brian abaixo da Platina):
                                // o cartão diz os dois estados
                                <>
                                  <LobbyIcon name="cadeado" />
                                  {`✓ EQUIPADO · ${v.unlockRank}`}
                                </>
                              ) : locked ? (
                                <>
                                  <LobbyIcon name="cadeado" />
                                  {`${v.unlockRank} · faltam ${fmtPoints(Math.max(0, v.unlockPoints - bestPoints))} pts`}
                                </>
                              ) : selected ? (
                                "✓ EQUIPADO"
                              ) : (
                                "EQUIPAR"
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {visualFilter === "bloqueados" &&
                      VISUALS.every((v) =>
                        visualUnlocked(v, bestPoints, rankedWins),
                      ) && (
                        <p className="card-note characters-note">
                          Nenhum visual bloqueado — tu liberou todos!
                        </p>
                      )}
                    <p className="card-note characters-note">
                      Visuais são só aparência — mesma vida, arma e escudo.
                    </p>
                  </section>
                )}

                {/* SALA PRIVADA (v201): tela própria aberta
                    pelo SALA X1 do lobby (só aqui, fora
                    da RANQUEADA BR) — miniatura da arena da
                    1ª rodada, CRIAR SALA e CÓDIGO + ENTRAR
                    pro amigo colocar o código */}
                {menuView === "sala" && (
                  <section
                    className="card c1 ranked-screen sala-screen"
                    aria-label="Sala privada"
                  >
                    {privateRoomBlock}
                  </section>
                )}

                {menuView === "online" && (
                  <section
                    className="card c1 ranked-screen"
                    aria-label={`Ranqueada ${rankedKind === "bot" ? "Contra Bot" : "Online"}`}
                  >
                    {searching ||
                    (searchNotFound && rankedKind === "online") ? (
                      <div className="ranked-searching">
                        {searching ? (
                          <>
                            <div
                              className="search-spinner"
                              aria-hidden="true"
                            />
                            <p
                              className="card-note search-note"
                              role="timer"
                              aria-label={
                                searchKind === "bot"
                                  ? `Entrando na partida contra a IA em ${Math.max(0, 10 - searchSecs)} segundos`
                                  : `Procurando adversário há ${searchSecs} segundos`
                              }
                            >
                              {searchKind === "bot"
                                ? `Entrando na partida em ${Math.max(0, 10 - searchSecs)}s…`
                                : `Procurando adversário… (${searchSecs}s)`}
                            </p>
                            <button
                              type="button"
                              className="ghost wide ranked-cancel"
                              onClick={cancelMatchmaking}
                            >
                              ✖ CANCELAR BUSCA
                            </button>
                          </>
                        ) : (
                          <>
                            <span
                              className="ranked-not-found-icon"
                              aria-hidden="true"
                            >
                              <LobbyIcon name="alerta" />
                            </span>
                            <p
                              role="alert"
                              className="ranked-not-found-text"
                            >
                              <b>Falha na busca</b>
                              <span>Adversário não encontrado</span>
                            </p>
                            <button
                              type="button"
                              className="big ranked-play ranked-retry"
                              aria-label="Tentar de novo a busca da Ranqueada Online"
                              onClick={() => startRankedOnline()}
                            >
                              <LobbyIcon name="atualizar" />
                              TENTAR DE NOVO
                            </button>
                          </>
                        )}
                      </div>
                    ) : (
                      <>
                        {/* banner metálico da patente com as
                            pílulas curtas de pontos da patente
                            atual (valores reais do rankOf) */}
                        <div
                          className="ranked-banner"
                          style={
                            {
                              "--ranked-rank-color": rankOf(rankedKind === "bot" ? pointsBot : points).color,
                            } as CSSProperties
                          }
                        >
                          <RankEmblem
                            name={rankOf(rankedKind === "bot" ? pointsBot : points).name}
                            pips={rankOf(rankedKind === "bot" ? pointsBot : points).divIdx + 1}
                            className="ranked-banner-emblem"
                          />
                          <div className="ranked-banner-text">
                            <b>{rankOf(rankedKind === "bot" ? pointsBot : points).label}</b>
                            <span>{fmtPoints(rankedKind === "bot" ? pointsBot : points)} Pontos · valendo rank</span>
                          </div>
                          <div className="ranked-pills">
                            <span className="ranked-pill win">
                              Vitória +{rankOf(rankedKind === "bot" ? pointsBot : points).win}
                            </span>
                            <span className="ranked-pill loss">
                              Derrota −{rankOf(rankedKind === "bot" ? pointsBot : points).loss}
                            </span>
                            <span className="ranked-pill loss">
                              Abandono −{rankOf(rankedKind === "bot" ? pointsBot : points).loss}
                            </span>
                          </div>
                        </div>
                        <span className="field-label ranked-weapon-label">
                          SUA ARMA
                        </span>
                        {weaponSeg(weapon, pickWeapon, "Sua arma", true)}
                        {rankedKind === "bot" && (
                          <p className="card-note ranked-profile-note">
                            Contra a IA no nível da tua patente. Vale pontos
                            e XP da Ranqueada Contra Bot.
                          </p>
                        )}
                        {!hasProfile && (
                          <p className="card-note ranked-profile-note">
                            Pra jogar a Ranqueada é só entrar com teu
                            nome e senha: toca em COMEÇAR.
                          </p>
                        )}
                        {error && (
                          <p role="alert" className="menu-error">
                            {error}
                          </p>
                        )}
                        <button
                          type="button"
                          className="big ranked-play"
                          disabled={busy || rankedWaiting !== null}
                          aria-label={`Começar a Ranqueada ${rankedKind === "bot" ? "Contra Bot" : "Online"}`}
                          onClick={() => startRanked()}
                        >
                          <LobbyIcon
                            name={rankedKind === "bot" ? "robo" : "globo"}
                          />
                          {rankedWaiting ? "REGISTRANDO…" : "COMEÇAR"}
                        </button>
                      </>
                    )}
                  </section>
                )}

                {menuView === "local" && (
                  <section
                    className="card local local-screen"
                    aria-label="X1 Local — dois jogadores no mesmo dispositivo"
                  >
                    {/* miniatura limpa da arena da 1ª rodada,
                        igual à do Contra Bot, sem texto longo */}
                    <div className="bot-arena local-arena">
                      <img
                        src={
                          {
                            classica: arenaBaseMilitarImg,
                            "ferro-velho": arenaFerroVelhoImg,
                            "pos-apocalipse": arenaApocalipseImg,
                            "porto-pirata": arenaPortoPirataImg,
                          }[arena]
                        }
                        alt=""
                        aria-hidden="true"
                      />
                      <span>
                        <small>1ª RODADA</small>
                        <b>
                          {
                            {
                              classica: "Base no Deserto",
                              "ferro-velho": "Ferro-Velho",
                              "pos-apocalipse": "Apocalipse",
                              "porto-pirata": "Porto Pirata",
                            }[arena]
                          }
                        </b>
                        <small>Muda a cada rodada</small>
                      </span>
                    </div>
                    <p className="card-note local-note">
                      Azul embaixo, vermelho em cima · amistoso, sem rank
                    </p>
                    <span className="field-label local-label-blue">
                      ARMA DO AZUL · EMBAIXO
                    </span>
                    <div className="local-weapons-blue">
                      {weaponSeg(weapon, pickWeapon, "Arma do azul", true)}
                    </div>
                    <span className="field-label local-label-red">
                      ARMA DO VERMELHO · EM CIMA
                    </span>
                    <div className="local-weapons-red">
                      {weaponSeg(
                        redWeapon,
                        pickRedWeapon,
                        "Arma do vermelho",
                        true,
                      )}
                    </div>
                    <span className="field-label local-label-blue">
                      PERSONAGEM DO AZUL · EMBAIXO
                    </span>
                    <div
                      className="character-mini-row local-characters-blue"
                      role="group"
                      aria-label="Personagem do azul"
                    >
                      {/* lista inteira de Personagens pro
                          azul (dono da conta): Ninja e Rei
                          Dourado entram pelo cadeado da
                          patente, igual à tela Personagens;
                          tocar equipa nele e vale na partida */}
                      {VISUALS.map((v) => {
                        const blueLocked = !visualUnlocked(
                          v,
                          bestPoints,
                          rankedWins,
                        );
                        const blueEquipped = equippedVisualId === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            className={`character-mini${blueEquipped ? " on" : ""}${blueLocked ? " locked" : ""}`}
                            aria-pressed={blueEquipped}
                            aria-label={
                              blueLocked
                                ? `${v.name} do azul, bloqueado. Libera chegando na patente ${v.unlockRank}, com ${fmtPoints(v.unlockPoints)} pontos${v.unlockWins !== null ? `, ou vencendo ${v.unlockWins} partidas na Ranqueada online` : ""}.`
                                : `Azul equipa ${v.name}`
                            }
                            onClick={() => {
                              unlockAudio();
                              if (!blueLocked) pickVisual(v);
                            }}
                          >
                            {blueEquipped && (
                              <span
                                className="weapon-check character-check"
                                aria-hidden="true"
                              >
                                <LobbyIcon name="check" />
                              </span>
                            )}
                            <CharacterPreview
                              id={v.preview}
                              className="character-mini-img"
                            />
                            <small>
                              {blueLocked ? (
                                <>
                                  <LobbyIcon name="cadeado" />
                                  {v.unlockRank}
                                </>
                              ) : (
                                v.short
                              )}
                            </small>
                          </button>
                        );
                      })}
                    </div>
                    <span className="field-label local-label-red">
                      PERSONAGEM DO VERMELHO · EM CIMA
                    </span>
                    <div
                      className="character-mini-row local-characters-red"
                      role="group"
                      aria-label="Personagem do vermelho"
                    >
                      {/* mesma lista unificada de Personagens,
                          sem Ninja/Rei Dourado (prêmio de
                          patente do jogador) */}
                      {VISUALS.map((v) => {
                        const redLocked = !visualUnlocked(
                          v,
                          bestPoints,
                          rankedWins,
                        );
                        const redEquipped =
                          resolveRedCharacter(
                            redCharacter,
                            bestPoints,
                            rankedWins,
                            effectiveCharacter,
                          ) === v.preview;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            className={`character-mini${redEquipped ? " on" : ""}${redLocked ? " locked" : ""}`}
                            aria-pressed={redEquipped}
                            aria-label={
                              redLocked
                                ? `${v.name} do vermelho, bloqueado. Libera chegando na patente ${v.unlockRank}, com ${fmtPoints(v.unlockPoints)} pontos${v.unlockWins !== null ? `, ou vencendo ${v.unlockWins} partidas na Ranqueada online` : ""}.`
                                : `Vermelho equipa ${v.name}`
                            }
                            onClick={() => {
                              unlockAudio();
                              if (!redLocked) pickRedCharacter(v.preview);
                            }}
                          >
                            {redEquipped && (
                              <span
                                className="weapon-check character-check"
                                aria-hidden="true"
                              >
                                <LobbyIcon name="check" />
                              </span>
                            )}
                            <CharacterPreview
                              id={v.preview}
                              className="character-mini-img"
                            />
                            <small>
                              {redLocked ? (
                                <>
                                  <LobbyIcon name="cadeado" />
                                  {v.unlockRank}
                                </>
                              ) : (
                                v.short
                              )}
                            </small>
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      className="big ranked-play local-play"
                      aria-label="Jogar X1 Local"
                      onClick={startLocal}
                    >
                      <LobbyIcon name="play" />
                      JOGAR X1 LOCAL
                    </button>
                  </section>
                )}

                {menuView === "bot" && (
                  <section className="card bot bot-screen" aria-label="Contra Bot">
                    {/* miniatura limpa da arena da 1ª rodada,
                        sem texto longo (pedido do dono v198) */}
                    <div className="bot-arena">
                      <img
                        src={
                          {
                            classica: arenaBaseMilitarImg,
                            "ferro-velho": arenaFerroVelhoImg,
                            "pos-apocalipse": arenaApocalipseImg,
                            "porto-pirata": arenaPortoPirataImg,
                          }[arena]
                        }
                        alt=""
                        aria-hidden="true"
                      />
                      <span>
                        <small>1ª RODADA</small>
                        <b>
                          {
                            {
                              classica: "Base no Deserto",
                              "ferro-velho": "Ferro-Velho",
                              "pos-apocalipse": "Apocalipse",
                              "porto-pirata": "Porto Pirata",
                            }[arena]
                          }
                        </b>
                        <small>Muda a cada rodada</small>
                      </span>
                    </div>
                    <span className="field-label">SUA ARMA</span>
                    {weaponSeg(weapon, pickWeapon, "Sua arma", true)}
                    <span className="field-label">DIFICULDADE</span>
                    <div
                      className="seg settings-seg bot-difficulty"
                      role="group"
                      aria-label="Dificuldade do bot"
                    >
                      {(
                        [
                          ["facil", "Fácil"],
                          ["normal", "Normal"],
                          ["dificil", "Difícil"],
                        ] as [Difficulty, string][]
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          className={difficulty === value ? "on" : ""}
                          aria-pressed={difficulty === value}
                          aria-label={`Dificuldade ${label}${difficulty === value ? ", selecionada" : ""}`}
                          onClick={() => {
                            unlockAudio();
                            pickDifficulty(value);
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <span className="field-label">ARMA DO BOT</span>
                    {weaponSeg(robotWeapon, setRobotWeapon, "Arma do bot", true)}
                    <span className="field-label">SEU PERSONAGEM</span>
                    {characterMiniRow(
                      "Seu personagem",
                      equippedVisualId,
                      pickVisual,
                      { respectLock: true },
                    )}
                    <span className="field-label">PERSONAGEM DO BOT</span>
                    {characterMiniRow(
                      "Personagem do bot",
                      botCharacter,
                      (v) => setBotCharacter(v.preview),
                      { respectLock: false, allowRandom: true },
                    )}
                    <button
                      type="button"
                      className="big ranked-play bot-play"
                      aria-label="Jogar contra o Bot"
                      onClick={() => startBot()}
                    >
                      <LobbyIcon name="play" />
                      JOGAR
                    </button>
                  </section>
                )}

                {menuView === "duo" && (
                  <section className="card bot" aria-label="Modo Duo">
                    <p className="card-note">
                      🫂 <b>Teu duo (azul):</b> tu + um parceiro bot do teu
                      lado. <b>Duo rival (vermelho):</b> dois bots contra
                      vocês. A rodada só acaba quando um duo inteiro cai —
                      caiu teu parceiro, tu continua sozinho contra os dois!
                      Amistoso: não perfil ponto nem patente.
                    </p>
                    <p className="card-note">
                      1ª rodada: <b>{ARENA_LABEL[arena]}</b> (troca na tela inicial) — depois a arena muda a cada rodada, rodando pelas 4!
                    </p>
                    <span className="field-label">Sua arma</span>
                    {weaponSeg(weapon, pickWeapon, "Sua arma")}
                    <span className="field-label">Dificuldade dos bots</span>
                    <div className="seg" role="group" aria-label="Dificuldade dos bots do Duo">
                      {(
                        [
                          ["facil", "Fácil"],
                          ["normal", "Normal"],
                          ["dificil", "Difícil"],
                        ] as [Difficulty, string][]
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          className={difficulty === value ? "on" : ""}
                          aria-pressed={difficulty === value}
                          onClick={() => {
                            unlockAudio();
                            pickDifficulty(value);
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <span className="field-label">Arma do parceiro e dos rivais</span>
                    {weaponSeg(robotWeapon, setRobotWeapon, "Arma dos bots do Duo")}
                    <button type="button" className="big" onClick={() => startDuo()}>
                      ▶ JOGAR DUO 2x2
                    </button>
                  </section>
                )}

                {menuView === "friends" && (
                  <section className="card friends-screen" aria-label="Amigos">
                    <div className="player-id-panel">
                      <span className="field-label">MEU ID</span>
                      <div className="player-id-row">
                        <b className="player-id-value">
                          {myPlayerId ?? "—"}
                        </b>
                        <button
                          type="button"
                          className="ghost player-id-copy"
                          disabled={!myPlayerId}
                          aria-label={
                            myPlayerId
                              ? `Copiar meu ID ${myPlayerId}`
                              : "Copiar meu ID"
                          }
                          onClick={() => void copyPlayerId()}
                        >
                          <LobbyIcon
                            name={copiedPlayerId === myPlayerId && myPlayerId ? "check" : "copiar"}
                          />
                          {copiedPlayerId === myPlayerId && myPlayerId ? "COPIADO" : "COPIAR"}
                        </button>
                      </div>
                    </div>

                    <span className="field-label">ADICIONAR AMIGO</span>
                    <form
                      className="friend-search-row"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void searchFriend();
                      }}
                    >
                      <input
                        className="code-input friend-id-input"
                        inputMode="numeric"
                        autoComplete="off"
                        aria-label="ID do amigo"
                        placeholder="ID do amigo"
                        value={friendIdDraft}
                        onChange={(e) => {
                          setFriendIdDraft(
                            e.target.value.replace(/\D/g, "").slice(0, 9),
                          );
                          setFriendSearch(null);
                        }}
                      />
                      <button
                        type="submit"
                        className="big friend-search-btn"
                        disabled={friendActionBusy}
                      >
                        {friendActionBusy ? "BUSCANDO…" : "BUSCAR"}
                      </button>
                    </form>
                    {friendsError && (
                      <p role="alert" className="menu-error">
                        {friendsError}
                      </p>
                    )}
                    {friendsMsg && (
                      <p className="card-note" aria-live="polite">
                        {friendsMsg}
                      </p>
                    )}
                    {friendSearch?.player && (
                      <ul className="friend-list" aria-label="Resultado da busca">
                        <FriendRow card={friendSearch.player} onOpenProfile={openFriendProfile}>
                          {friendSearch.relation === "none" && (
                            <button
                              type="button"
                              className="big friend-act"
                              disabled={friendActionBusy}
                              aria-label={`Adicionar ${friendSearch.player.name} como amigo`}
                              onClick={() =>
                                void friendAction(
                                  (profileKey) =>
                                    api.sendFriendRequest({
                                      profileKey,
                                      playerId: friendSearch.player!.playerId,
                                    }),
                                  (res) =>
                                    `Pedido enviado pra ${res.player?.name ?? "teu amigo"}! Quando ele aceitar, ele entra na tua lista.`,
                                )
                              }
                            >
                              ADICIONAR
                            </button>
                          )}
                          {friendSearch.relation === "pending_out" && (
                            <span className="friend-state">PEDIDO ENVIADO</span>
                          )}
                          {friendSearch.relation === "pending_in" && (
                            <button
                              type="button"
                              className="big friend-act"
                              disabled={friendActionBusy}
                              aria-label={`Aceitar o pedido de ${friendSearch.player.name}`}
                              onClick={() =>
                                void friendAction(
                                  (profileKey) =>
                                    api.respondFriendRequest({
                                      profileKey,
                                      playerId: friendSearch.player!.playerId,
                                      accept: true,
                                    }),
                                  (res) =>
                                    `${res.player?.name ?? "Ele"} agora é teu amigo!`,
                                )
                              }
                            >
                              ACEITAR
                            </button>
                          )}
                          {friendSearch.relation === "friend" && (
                            <span className="friend-state">JÁ É TEU AMIGO</span>
                          )}
                          {friendSearch.relation === "self" && (
                            <span className="friend-state">ESSE É VOCÊ</span>
                          )}
                        </FriendRow>
                      </ul>
                    )}

                    <div className="rank-head">
                      <span className="field-label">
                        PEDIDOS RECEBIDOS
                        {friendsData && friendsData.incoming.length > 0
                          ? ` (${friendsData.incoming.length})`
                          : ""}
                      </span>
                      <button
                        type="button"
                        className="ghost rank-refresh"
                        disabled={friendsBusy}
                        aria-label="Atualizar amigos e pedidos"
                        onClick={() => {
                          unlockAudio();
                          void loadFriends();
                        }}
                      >
                        <LobbyIcon name="atualizar" />
                        {friendsBusy ? "…" : "Atualizar"}
                      </button>
                    </div>
                    {friendsData && friendsData.incoming.length === 0 && (
                      <p className="card-note">Nenhum pedido esperando.</p>
                    )}
                    {friendsData && friendsData.incoming.length > 0 && (
                      <ul className="friend-list" aria-label="Pedidos de amizade recebidos">
                        {friendsData.incoming.map((card) => (
                          <FriendRow key={card.playerId} card={card} onOpenProfile={openFriendProfile}>
                            <span className="friend-actions">
                              <button
                                type="button"
                                className="big friend-act"
                                disabled={friendActionBusy}
                                aria-label={`Aceitar o pedido de ${card.name}`}
                                onClick={() =>
                                  void friendAction(
                                    (profileKey) =>
                                      api.respondFriendRequest({
                                        profileKey,
                                        playerId: card.playerId,
                                        accept: true,
                                      }),
                                    (res) =>
                                      `${res.player?.name ?? card.name} agora é teu amigo!`,
                                  )
                                }
                              >
                                ACEITAR
                              </button>
                              <button
                                type="button"
                                className="ghost friend-act"
                                disabled={friendActionBusy}
                                aria-label={`Recusar o pedido de ${card.name}`}
                                onClick={() =>
                                  void friendAction(
                                    (profileKey) =>
                                      api.respondFriendRequest({
                                        profileKey,
                                        playerId: card.playerId,
                                        accept: false,
                                      }),
                                    () => `Pedido de ${card.name} recusado.`,
                                  )
                                }
                              >
                                RECUSAR
                              </button>
                            </span>
                          </FriendRow>
                        ))}
                      </ul>
                    )}

                    <span className="field-label">
                      MEUS AMIGOS
                      {friendsData
                        ? ` (${friendsData.friends.length})`
                        : ""}
                    </span>
                    {!friendsData && (
                      <p className="card-note">Carregando teus amigos…</p>
                    )}
                    {friendsData && friendsData.friends.length === 0 && (
                      <p className="card-note">
                        Ainda sem amigos aqui. Pede o ID do teu amigo e
                        adiciona ele aqui em cima!
                      </p>
                    )}
                    {friendsData && friendsData.friends.length > 0 && (
                      <ul className="friend-list" aria-label="Meus amigos">
                        {friendsData.friends.map((card) => (
                          <FriendRow key={card.playerId} card={card} onOpenProfile={openFriendProfile}>
                            <button
                              type="button"
                              className="ghost friend-act"
                              disabled={friendActionBusy}
                              aria-label={`Remover ${card.name} dos amigos`}
                              onClick={() =>
                                void friendAction(
                                  (profileKey) =>
                                    api.removeFriend({
                                      profileKey,
                                      playerId: card.playerId,
                                    }),
                                  () => `${card.name} saiu da tua lista de amigos.`,
                                )
                              }
                            >
                              REMOVER
                            </button>
                          </FriendRow>
                        ))}
                      </ul>
                    )}

                    {friendsData && friendsData.outgoing.length > 0 && (
                      <>
                        <span className="field-label">PEDIDOS ENVIADOS</span>
                        <ul className="friend-list" aria-label="Pedidos de amizade enviados">
                          {friendsData.outgoing.map((card) => (
                            <FriendRow key={card.playerId} card={card} onOpenProfile={openFriendProfile}>
                              <span className="friend-actions">
                                <span className="friend-state">PENDENTE</span>
                                <button
                                  type="button"
                                  className="ghost friend-act"
                                  disabled={friendActionBusy}
                                  aria-label={`Cancelar o pedido pra ${card.name}`}
                                  onClick={() =>
                                    void friendAction(
                                      (profileKey) =>
                                        api.removeFriend({
                                          profileKey,
                                          playerId: card.playerId,
                                        }),
                                      () => `Pedido pra ${card.name} cancelado.`,
                                    )
                                  }
                                >
                                  CANCELAR
                                </button>
                              </span>
                            </FriendRow>
                          ))}
                        </ul>
                      </>
                    )}
                  </section>
                )}

                {menuView === "ranking" && (
                  <section
                    className="card ranking"
                    aria-label={`Top Global da Ranqueada ${topMode === "bot" ? "Contra Bot" : "Online"}`}
                  >
                    <div
                      className="seg top-mode-tabs"
                      role="group"
                      aria-label="Top Global por tipo de ranqueada"
                    >
                      <button
                        type="button"
                        className={topMode === "bot" ? "on" : ""}
                        aria-pressed={topMode === "bot"}
                        aria-label={`Top Global da Ranqueada Contra Bot${topMode === "bot" ? ", selecionado" : ""}`}
                        onClick={() => {
                          unlockAudio();
                          setTopMode("bot");
                        }}
                      >
                        RANQUEADA CONTRA BOT
                      </button>
                      <button
                        type="button"
                        className={topMode === "online" ? "on" : ""}
                        aria-pressed={topMode === "online"}
                        aria-label={`Top Global da Ranqueada Online${topMode === "online" ? ", selecionado" : ""}`}
                        onClick={() => {
                          unlockAudio();
                          setTopMode("online");
                        }}
                      >
                        RANQUEADA ONLINE
                      </button>
                    </div>
                    {(() => {
                      const topPoints =
                        topMode === "bot" ? pointsBot : points;
                      const rank = rankOf(topPoints);
                      return (
                        <>
                          {/* teu banner da patente neste Top */}
                          <RankBanner
                            points={topPoints}
                            name={playerName || "Bravo"}
                            verified={myVerified}
                            level={profileLevel(profileXp).level}
                          />
                          <p className="card-note rank-me">
                            Você: {rank.label} · ⭐ {fmtPoints(topPoints)}{" "}
                            pontos na Ranqueada{" "}
                            {topMode === "bot" ? "Contra Bot" : "Online"}
                            {leaderboard?.myPosition
                              ? ` · posição #${leaderboard.myPosition} neste Top`
                              : leaderboard
                                ? ` · joga a Ranqueada ${topMode === "bot" ? "Contra Bot" : "Online"} pra entrar neste Top`
                                : ""}
                            {rank.nextLabel
                              ? ` · faltam ${fmtPoints(rank.toNext)} pontos pra ${rank.nextLabel}`
                              : " · patente máxima"}
                          </p>
                        </>
                      );
                    })()}
                    {rankError && (
                      <p role="alert" className="menu-error">
                        {rankError}
                      </p>
                    )}
                    {savedProfileKey ? (
                      <button
                        type="button"
                        className="ghost wide"
                        onClick={switchProfiles}
                      >
                        Trocar de conta
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="big"
                        onClick={() => {
                          unlockAudio();
                          switchProfiles();
                        }}
                      >
                        ▶ ENTRAR / CRIAR CONTA
                      </button>
                    )}
                    {profileError && (
                      <p role="alert" className="menu-error">
                        {profileError}
                      </p>
                    )}
                    <div className="rank-head">
                      <span>
                        {leaderboard
                          ? `🟢 ${leaderboard.onlineNow} online agora · ${leaderboard.totalPlayers} ${leaderboard.totalPlayers === 1 ? "jogador" : "jogadores"} no ranking`
                          : "Buscando os melhores do servidor…"}
                      </span>
                      <button
                        type="button"
                        className="ghost rank-refresh"
                        disabled={rankBusy}
                        onClick={() => void refreshLeaderboard()}
                      >
                        {rankBusy ? "…" : "🔄 Atualizar"}
                      </button>
                    </div>
                    {leaderboard && leaderboard.players.length === 0 && (
                      <p className="card-note">
                        Ninguém entrou no ranking ainda — entra com teu
                        nome aqui em cima e seja o primeiro do top global!
                      </p>
                    )}
                    {leaderboard && leaderboard.players.length > 0 && (
                      <>
                      <p className="card-note">
                        👆 Toca num jogador pra ver o perfil dele:
                        ID, partidas jogadas, vitórias e derrotas
                        na Ranqueada online.
                      </p>
                      <ol className="rank-list">
                        {leaderboard.players.map((p, i) => {
                          const played = p.wins + p.losses;
                          return (
                            <li key={`${p.name}-${i}`} className={p.me ? "me" : ""}>
                              <button
                                type="button"
                                className="rank-row-btn"
                                aria-label={`Ver o perfil de ${p.name}${p.me ? " (você)" : ""}: posição ${i + 1}, ${p.rank}, ${fmtPoints(p.points)} pontos${p.playerId ? `, ID ${p.playerId}` : ""}, ${countryName(p.country)}, ${played} partidas jogadas na Ranqueada ${topMode === "bot" ? "Contra Bot" : "Online"}, ${p.wins} vitórias e ${p.losses} derrotas. Toca pra abrir.`}
                                onClick={() => {
                                  unlockAudio();
                                  setFriendsMsg("");
                                  if (p.me) {
                                    setViewedProfile(null);
                                  } else {
                                    setViewedProfile({
                                      name: p.name,
                                      points: p.points,
                                      verified: p.verified,
                                      wins: p.wins,
                                      losses: p.losses,
                                      country: p.country,
                                      level: p.level,
                                      playerId: p.playerId,
                                      position: i + 1,
                                      returnTo: "ranking",
                                      mode: topMode,
                                    });
                                  }
                                  setMenuView("profile");
                                }}
                              >
                                <span className="rank-pos" aria-hidden="true">
                                  {i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i + 1}`}
                                </span>
                                <span className="rank-name">
                                  {p.verified && <VerifiedBadge />}
                                  <span className="rank-name-text">
                                    {countryFlag(p.country)} {p.name}
                                  </span>
                                  {p.me && (
                                    <span className="rank-you">(você)</span>
                                  )}
                                </span>
                                {/* banner da patente do jogador */}
                                <RankBanner points={p.points} size="sm" />
                                <span className="rank-points">
                                  ⭐ {fmtPoints(p.points)}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ol>
                      </>
                    )}
                    {leaderboard?.myPosition &&
                      leaderboard.myPosition > leaderboard.players.length && (
                        <p className="card-note">
                          Você tá na posição #{leaderboard.myPosition} — vence
                          partidas pra subir pra tabela dos {leaderboard.players.length} melhores!
                        </p>
                      )}
                    <span className="field-label">
                      Patentes em ordem — da primeira até a maior
                    </span>
                    {(() => {
                      const topPoints =
                        topMode === "bot" ? pointsBot : points;
                      const myRank = rankOf(topPoints);
                      const ladder = RANKS.flatMap((r) =>
                        r.divisions.map((d, divIdx) => ({
                          rankName: r.name,
                          color: r.color,
                          divIdx,
                          label: d.label ? `${r.name} ${d.label}` : r.name,
                          min: d.min,
                        })),
                      );
                      return (
                        <ol
                          className="rank-ladder"
                          aria-label={`Patentes em ordem, divisão por divisão. Você está em ${myRank.label}, com ${fmtPoints(topPoints)} pontos.`}
                        >
                          {ladder.map((step, i) => {
                            const isCurrent = i === myRank.level;
                            const reached = topPoints >= step.min;
                            const reward =
                              step.divIdx === 0
                                ? RANK_REWARDS[step.rankName]
                                : undefined;
                            const rewardUnlocked =
                              reached ||
                              VISUALS.some(
                                (v) =>
                                  v.unlockRank === step.rankName &&
                                  v.unlockWins !== null &&
                                  rankedWins >= v.unlockWins,
                              );
                            return (
                              <li
                                key={step.label}
                                className={`rank-ladder-row${isCurrent ? " current" : ""}${reached && !isCurrent ? " reached" : ""}${step.rankName === "Mestre" ? " has-banner-preview" : ""}`}
                                style={{
                                  borderColor: isCurrent
                                    ? step.color
                                    : `${step.color}55`,
                                }}
                                aria-current={isCurrent ? "true" : undefined}
                                aria-label={`${step.label}: ${fmtPoints(step.min)} pontos${isCurrent ? ` — você está aqui, com ${fmtPoints(topPoints)} pontos` : reached ? " — já conquistada" : ` — faltam ${fmtPoints(step.min - topPoints)} pontos`}${reward ? `. ${reward.title}. ${reward.desc} ${rewardUnlocked ? "Prêmio desbloqueado." : `Faltam ${fmtPoints(step.min - topPoints)} pontos pra desbloquear.`}` : ""}`}
                              >
                                <RankEmblem
                                  name={step.rankName}
                                  className="md"
                                  pips={step.divIdx + 1}
                                />
                                <span className="rank-ladder-text">
                                  <b style={{ color: step.color }}>
                                    {step.label}
                                  </b>
                                  <small>
                                    {isCurrent
                                      ? `Você está aqui · ⭐ ${fmtPoints(topPoints)} pontos`
                                      : reached
                                        ? "✓ Já conquistada"
                                        : `Faltam ${fmtPoints(step.min - topPoints)} pontos`}
                                  </small>
                                  {reward && (
                                    <small
                                      className={`rank-reward${rewardUnlocked ? " active" : ""}`}
                                    >
                                      {reward.icon} {reward.title}
                                      {" — "}
                                      {rewardUnlocked
                                        ? "✓ desbloqueado"
                                        : `faltam ${fmtPoints(step.min - topPoints)} pontos`}
                                      <span className="rank-reward-desc">
                                        {reward.desc}
                                      </span>
                                    </small>
                                  )}
                                </span>
                                {isCurrent && (
                                  <span className="rank-ladder-badge">
                                    VOCÊ
                                  </span>
                                )}
                                <span className="rank-ladder-points">
                                  ⭐ {fmtPoints(step.min)}
                                </span>
                                {step.rankName === "Mestre" && (
                                  /* prévia do prêmio, largura toda:
                                     o banner vermelho de fogo do
                                     Mestre, do jeito que ele fica
                                     no menu */
                                  <span className="rank-reward-banner">
                                    <RankBanner
                                      points={3500}
                                      name={playerName || "Bravo"}
                                      verified={myVerified}
                                      level={profileLevel(profileXp).level}
                                    />
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      );
                    })()}
                    <p className="card-note">
                      Todo mundo começa com 1.000 pontos. Só a Ranqueada
                      online conta rank: ela procura outro jogador de
                      verdade e, se não achar ninguém em 10 segundos, tu
                      cai contra a IA no nível da tua patente. Venceu ganha
                      pontos, perdeu perde — no
                      Bronze +100/−10, Prata +85/−15 e Ouro +70/−20
                      (sobe rápido, em poucas partidas); Platina
                      +45/−25, Diamante +30/−25 e Mestre +20/−25. A IA
                      vem no fácil no Bronze, na Prata e no Ouro, no normal
                      na Platina e no difícil no Diamante e no Mestre.
                      No fácil ele se movimenta mal —
                      anda devagar e é previsível — mas o tiro
                      dele dá dano de verdade e mata quem ficar
                      parado no aberto, então se movimenta e usa
                      a cobertura. Treino contra
                      o robô, X1 Local e sala por código não
                      contam. Toda patente tem seu banner — Bronze,
                      Prata, Ouro, Platina, Diamante e Mestre, cada um
                      na cor e no estilo dela, aparecendo no menu, no
                      Top Regional e na tela final: o de Diamante tem
                      gema lapidada grande brilhando, com gelo e
                      cristal azul, e o de Mestre é o banner
                      vermelho de fogo, com coroa dourada.
                      Personagens: Alien, Tung Tung, Homer,
                      Peter, Kick e Coragem já vêm
                      liberados desde o começo. Na Platina tu
                      libera o Cão Brian (raridade RARA) e no
                      Diamante o Bebê Stive, tudo em
                      Personagens, e tua arma fica
                      azul brilhante na partida; no Mestre tua
                      arma fica dourada e tu também ganha o banner vermelho
                      de fogo do Mestre — o prêmio vale enquanto tu estiver na
                      patente ou acima, e o adversário vê ele na
                      partida. O top global mostra jogador de verdade de
                      qualquer patente, na ordem dos melhores ranks —
                      mais pontos na frente (sem bots). 🛡️ Proteção
                      anti-hacker ativa: o servidor valida os pontos
                      (só sobe o ganho de uma partida por vez, sem
                      salto inventado), confere a partida (posição,
                      velocidade, vida e dano dentro do que o jogo
                      permite), bloqueia nome de perfil sem entrar
                      nele e selo de verificado falso — patente
                      aqui é só jogando.
                    </p>
                  </section>
                )}

                {menuView === "profile" && viewedProfile && (
                  <section
                    className="card profile profile-screen"
                    aria-label={`Perfil de ${viewedProfile.name}`}
                  >
                    {(() => {
                      // sem XP do outro: só o Nv. público
                      const lvl = {
                        level: viewedProfile.level,
                        into: 0,
                        need: 100,
                        toNext: 0,
                      };
                      return (
                        <>
                          {/* cartão de jogador: moldura na cor
                              da patente, selo de verificado,
                              brasão de nível e arte diagonal;
                              sem a skin do outro jogador, o
                              avatar leva o emblema da patente */}
                          <ProfileBanner
                            name={viewedProfile.name}
                            points={viewedProfile.points}
                            verified={viewedProfile.verified}
                            level={lvl.level}
                            xpInto={lvl.into}
                            xpNeed={lvl.need}
                            country={`${countryFlag(viewedProfile.country)} ${countryName(viewedProfile.country)}`}
                            showXp={false}
                          />
                          <ProfileProgress
                            points={viewedProfile.points}
                            level={lvl.level}
                            xpInto={lvl.into}
                            xpNeed={lvl.need}
                            xpToNext={lvl.toNext}
                            showXp={false}
                          />
                          <div className="player-id-panel profile-id-panel">
                            <span className="field-label">
                              ID DO JOGADOR
                            </span>
                            <div className="player-id-row">
                              <b className="player-id-value">
                                {viewedProfile.playerId ?? "—"}
                              </b>
                              <button
                                type="button"
                                className="ghost player-id-copy"
                                disabled={!viewedProfile.playerId}
                                aria-label={
                                  viewedProfile.playerId
                                    ? `Copiar o ID de ${viewedProfile.name}: ${viewedProfile.playerId}`
                                    : `ID de ${viewedProfile.name}`
                                }
                                onClick={() =>
                                  void copyPlayerId(viewedProfile.playerId)
                                }
                              >
                                <LobbyIcon
                                  name={
                                    copiedPlayerId ===
                                      viewedProfile.playerId &&
                                    viewedProfile.playerId
                                      ? "check"
                                      : "copiar"
                                  }
                                />
                                {copiedPlayerId ===
                                  viewedProfile.playerId &&
                                viewedProfile.playerId
                                  ? "COPIADO"
                                  : "COPIAR"}
                              </button>
                            </div>
                            {friendsMsg && (
                              <p className="card-note" aria-live="polite">
                                {friendsMsg}
                              </p>
                            )}
                          </div>
                          {viewedProfile.position !== null && (
                            <p className="card-note profile-position">
                              Posição #{viewedProfile.position} no Top
                              Global da Ranqueada{" "}
                              {viewedProfile.mode === "bot"
                                ? "Contra Bot"
                                : "Online"}
                            </p>
                          )}
                          <span className="field-label profile-stats-label">
                            <LobbyIcon
                              name={
                                viewedProfile.mode === "bot"
                                  ? "robo"
                                  : "globo"
                              }
                            />
                            ESTATÍSTICAS · RANQUEADA{" "}
                            {viewedProfile.mode === "bot"
                              ? "CONTRA BOT"
                              : "ONLINE"}
                          </span>
                          <ProfileRecord
                            wins={viewedProfile.wins}
                            losses={viewedProfile.losses}
                            whose={viewedProfile.name}
                            mode={viewedProfile.mode}
                          />
                          {viewedProfile.pointsBot !== undefined && (
                            <>
                              <span className="field-label profile-stats-label">
                                <LobbyIcon name="robo" />
                                RANQUEADA CONTRA BOT ·{" "}
                                {rankOf(viewedProfile.pointsBot).label} · ★{" "}
                                {fmtPoints(viewedProfile.pointsBot)} Pontos
                              </span>
                              <ProfileRecord
                                wins={viewedProfile.winsBot ?? 0}
                                losses={viewedProfile.lossesBot ?? 0}
                                whose={viewedProfile.name}
                                mode="bot"
                              />
                            </>
                          )}
                          <p className="card-note profile-stats-note">
                            Pontos e estatísticas separados por tipo de
                            ranqueada.
                          </p>
                          <button
                            type="button"
                            className="ghost wide profile-back-ranking"
                            onClick={() => {
                              unlockAudio();
                              setMenuView(viewedProfile.returnTo);
                              setViewedProfile(null);
                            }}
                          >
                            {viewedProfile.returnTo === "friends"
                              ? "Voltar pros Amigos"
                              : "Voltar pro Top Global"}
                          </button>
                        </>
                      );
                    })()}
                  </section>
                )}

                {menuView === "profile" && !viewedProfile && (
                  <section
                    className="card profile profile-screen"
                    aria-label="Teu perfil"
                  >
                    {(() => {
                      const lvl = profileLevel(profileXp);
                      // patente/pontos/estatísticas do modo
                      // ranqueado escolhido nas duas linhas
                      // abaixo (o mesmo rankedKind do lobby:
                      // tocar numa linha troca o perfil e a
                      // patente/pontos do lobby junto)
                      const shownPoints =
                        rankedKind === "bot" ? pointsBot : points;
                      return (
                        <>
                          {/* cartão de jogador com a skin
                              equipada no avatar emoldurado */}
                          <ProfileBanner
                            name={playerName || "Bravo"}
                            points={shownPoints}
                            verified={myVerified}
                            level={lvl.level}
                            xpInto={lvl.into}
                            xpNeed={lvl.need}
                            avatarId={equippedId}
                            country={`${countryFlag(country)} ${countryName(country)}`}
                          />
                          <ProfileProgress
                            points={shownPoints}
                            level={lvl.level}
                            xpInto={lvl.into}
                            xpNeed={lvl.need}
                            xpToNext={lvl.toNext}
                          />
                          <div
                            className="profile-modes"
                            role="group"
                            aria-label="Tipo de ranqueada mostrado no perfil e no lobby"
                          >
                            <button
                              type="button"
                              className={`profile-mode-row${rankedKind === "bot" ? " on" : ""}`}
                              aria-pressed={rankedKind === "bot"}
                              aria-label={`Ranqueada Contra Bot: ${rankOf(pointsBot).label}, ${fmtPoints(pointsBot)} pontos. Toca pra mostrar essa patente, esses pontos e as estatísticas desse modo no perfil e no lobby.${rankedKind === "bot" ? " Selecionada." : ""}`}
                              onClick={() => {
                                unlockAudio();
                                pickRankedKind("bot");
                                setHomeMode("online");
                                setSearchNotFound(false);
                              }}
                            >
                              <span>
                                <LobbyIcon name="robo" /> RANQUEADA CONTRA BOT
                              </span>
                              <b>
                                {rankOf(pointsBot).label} · ★{" "}
                                {fmtPoints(pointsBot)} Pontos
                              </b>
                            </button>
                            <button
                              type="button"
                              className={`profile-mode-row${rankedKind === "online" ? " on" : ""}`}
                              aria-pressed={rankedKind === "online"}
                              aria-label={`Ranqueada Online: ${rankOf(points).label}, ${fmtPoints(points)} pontos. Toca pra mostrar essa patente, esses pontos e as estatísticas desse modo no perfil e no lobby.${rankedKind === "online" ? " Selecionada." : ""}`}
                              onClick={() => {
                                unlockAudio();
                                pickRankedKind("online");
                                setHomeMode("online");
                                setSearchNotFound(false);
                              }}
                            >
                              <span>
                                <LobbyIcon name="globo" /> RANQUEADA ONLINE
                              </span>
                              <b>
                                {rankOf(points).label} · ★{" "}
                                {fmtPoints(points)} Pontos
                              </b>
                            </button>
                          </div>
                          <div className="player-id-panel profile-id-panel">
                            <span className="field-label">MEU ID</span>
                            <div className="player-id-row">
                              <b className="player-id-value">
                                {myPlayerId ?? "—"}
                              </b>
                              <button
                                type="button"
                                className="ghost player-id-copy"
                                disabled={!myPlayerId}
                                aria-label={
                                  myPlayerId
                                    ? `Copiar meu ID ${myPlayerId}`
                                    : "Copiar meu ID"
                                }
                                onClick={() => void copyPlayerId()}
                              >
                                <LobbyIcon
                                  name={copiedPlayerId === myPlayerId && myPlayerId ? "check" : "copiar"}
                                />
                                {copiedPlayerId === myPlayerId && myPlayerId ? "COPIADO" : "COPIAR"}
                              </button>
                              <button
                                type="button"
                                className="ghost player-id-friends"
                                aria-label="Abrir Amigos pra adicionar pelo ID"
                                onClick={() => {
                                  unlockAudio();
                                  setMenuView("friends");
                                }}
                              >
                                <LobbyIcon name="dois" />
                                AMIGOS
                              </button>
                            </div>
                            {copiedPlayerId === myPlayerId && friendsMsg && (
                              <p className="card-note" aria-live="polite">
                                {friendsMsg}
                              </p>
                            )}
                          </div>
                          <span className="field-label profile-stats-label">
                            <LobbyIcon
                              name={rankedKind === "bot" ? "robo" : "globo"}
                            />
                            ESTATÍSTICAS · RANQUEADA{" "}
                            {rankedKind === "bot" ? "CONTRA BOT" : "ONLINE"}
                          </span>
                          <ProfileRecord
                            wins={rankedKind === "bot" ? botWins : onlineWins}
                            losses={
                              rankedKind === "bot" ? botLosses : onlineLosses
                            }
                            whose="Você"
                            mode={rankedKind}
                          />
                          <p className="card-note profile-stats-note">
                            Pontos e estatísticas separados por tipo de
                            ranqueada. XP e nível são da conta inteira.
                          </p>

                          <div className="profile-country-panel">
                            <label
                              className="field-label"
                              htmlFor="profile-country"
                            >
                              PAÍS
                            </label>
                            <select
                              id="profile-country"
                              className="profile-country-select"
                              aria-label={`País do perfil: ${countryName(country)}. Toca pra trocar.`}
                              value={country}
                              onChange={(e) => {
                                unlockAudio();
                                pickCountry(e.target.value);
                              }}
                            >
                              {COUNTRIES.map(([code, name]) => (
                                <option key={code} value={code}>
                                  {countryFlag(code)} {name}
                                </option>
                              ))}
                            </select>
                            {rankError && (
                              <p role="alert" className="menu-error">
                                {rankError}
                              </p>
                            )}
                            <button
                              type="button"
                              className="ghost wide profile-refresh"
                              disabled={rankBusy}
                              onClick={() => {
                                unlockAudio();
                                void refreshLeaderboard();
                              }}
                            >
                              <LobbyIcon name="atualizar" />
                              {rankBusy
                                ? "ATUALIZANDO…"
                                : "ATUALIZAR PERFIL"}
                            </button>
                          </div>
                          {!hasProfile && (
                            <>
                              <p className="card-note profile-login-note">
                                Tu ainda não abriu um perfil neste celular:
                                entra com teu nome e senha pra patente,
                                vitórias e derrotas ficarem salvas aqui.
                              </p>
                              <button
                                type="button"
                                className="big profile-login"
                                onClick={switchProfiles}
                              >
                                Entrar / Criar Conta
                              </button>
                            </>
                          )}
                        </>
                      );
                    })()}
                  </section>
                )}

                {/* Ajustes é só Configurações (v200): este
                    painel mora só na tela de Ajustes, não
                    mais embaixo das telas de modo (arma,
                    dificuldade e sala abrem pelo JOGAR) */}
                {menuView === "settings" && (
                  <section
                    className="card settings settings-screen"
                    aria-label="Configurações do jogo"
                  >
                    <h2 className="settings-heading">
                      <LobbyIcon name="engrenagem" />
                      CONFIGURAÇÕES
                    </h2>
                    <div className="settings-group">
                      <span className="field-label">BOTÕES NA TELA</span>
                      <button
                        type="button"
                        className="big settings-edit"
                        onClick={() => {
                          unlockAudio();
                          setEditingControls(true);
                        }}
                      >
                        <LobbyIcon name="controle" />
                        EDITAR BOTÕES
                      </button>
                      <p className="card-note settings-hint">
                        Posição, tamanho e transparência dos controles.
                      </p>
                    </div>
                    <div className="settings-group">
                      <span className="field-label">GRÁFICOS</span>
                      <div
                        className="seg settings-seg"
                        role="group"
                        aria-label="Gráficos"
                      >
                        {(
                          [
                            ["baixo", "BAIXO"],
                            ["alto", "ALTO"],
                          ] as [GraphicsMode, string][]
                        ).map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            className={graphics === value ? "on" : ""}
                            aria-pressed={graphics === value}
                            onClick={() => {
                              unlockAudio();
                              pickGraphics(value);
                            }}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <p className="card-note settings-hint">
                        Alto é HD na resolução da tela, com luz, sombras e efeitos — se pesar, o jogo alivia sozinho sem derrubar o FPS.
                      </p>
                    </div>
                    <div className="settings-group">
                      <span className="field-label">FLUIDEZ (FPS)</span>
                      <div
                        className="seg settings-seg"
                        role="group"
                        aria-label="Fluidez do jogo em FPS"
                      >
                        {([60, 90, 120] as FpsCap[]).map((fps) => (
                          <button
                            key={fps}
                            type="button"
                            className={fpsCap === fps ? "on" : ""}
                            aria-pressed={fpsCap === fps}
                            onClick={() => {
                              unlockAudio();
                              pickFps(fps);
                            }}
                          >
                            {fps} FPS
                          </button>
                        ))}
                      </div>
                      <p className="card-note settings-hint">
                        Reduza para 90 ou 60 se aquecer ou travar.
                      </p>
                    </div>
                    <div className="settings-group">
                      <span className="field-label">CONTADOR DE FPS</span>
                      <div
                        className="seg settings-seg"
                        role="group"
                        aria-label="Contador de FPS na partida"
                      >
                        <button
                          type="button"
                          className={showFps ? "on" : ""}
                          aria-pressed={showFps}
                          onClick={() => {
                            unlockAudio();
                            pickShowFps(true);
                          }}
                        >
                          ATIVADA
                        </button>
                        <button
                          type="button"
                          className={!showFps ? "on" : ""}
                          aria-pressed={!showFps}
                          onClick={() => {
                            unlockAudio();
                            pickShowFps(false);
                          }}
                        >
                          DESATIVADA
                        </button>
                      </div>
                      <p className="card-note settings-hint">
                        Mostra o FPS no topo durante a partida.
                      </p>
                    </div>
                    <div className="settings-group">
                      <span className="field-label">MÚSICA</span>
                      <div
                        className="seg settings-seg"
                        role="group"
                        aria-label="Música do jogo"
                      >
                        <button
                          type="button"
                          className={musicOn ? "on" : ""}
                          aria-pressed={musicOn}
                          onClick={() => {
                            pickMusic(true);
                            startMenuMusicFromTap();
                            unlockAudio();
                          }}
                        >
                          <LobbyIcon name="musica" />
                          ATIVADA
                        </button>
                        <button
                          type="button"
                          className={!musicOn ? "on" : ""}
                          aria-pressed={!musicOn}
                          onClick={() => {
                            unlockAudio();
                            pickMusic(false);
                          }}
                        >
                          DESATIVADA
                        </button>
                      </div>
                      <p className="card-note settings-hint">
                        Toca no menu e na partida sem cobrir os tiros.
                      </p>
                    </div>
                    {/* Trocar de conta mora aqui dentro dos
                        Ajustes: abre a tela de Entrar/Criar
                        Conta sem apagar perfil, HUD nem
                        ajustes de ninguém */}
                    <div className="settings-group settings-account">
                      <span className="field-label">CONTA</span>
                      <button
                        type="button"
                        className="ghost wide settings-switch"
                        aria-label="Trocar de conta ou criar outra conta neste celular"
                        onClick={switchProfiles}
                      >
                        <LobbyIcon name="trocar" />
                        TROCAR DE CONTA
                      </button>
                      <p className="card-note settings-hint">
                        Seu progresso e HUD continuam salvos.
                      </p>
                    </div>
                  </section>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {screen === "online" && phase === "waiting" && room && (
        <div className="overlay room-created-overlay">
          <section className="room-created-card" aria-label="Sala criada, esperando o rival">
            <h1 className="game-title room-created-title">
              SALA <span className="a">CRIADA!</span>
            </h1>
            <div
              className="room-code"
              aria-label={`Código da sala: ${room.code.split("").join(" ")}. Toca pra copiar.`}
              onClick={() => void copyCode()}
            >
              {room.code}
            </div>
            <button
              type="button"
              className="big room-copy"
              onClick={() => void copyCode()}
            >
              <LobbyIcon name={copied ? "check" : "copiar"} />
              {copied ? "CÓDIGO COPIADO!" : "COPIAR CÓDIGO"}
            </button>
            {copyFailed ? (
              <p className="room-copy-failed" role="alert">
                Não consegui copiar sozinho. Segura o dedo em cima do código
                e toca em “Copiar” — ou só fala as 4 letras pro seu amigo!
              </p>
            ) : null}
            <p className="room-waiting" aria-live="polite">
              <span className="room-waiting-dot" aria-hidden="true" />
              Esperando o rival entrar…
            </p>
            <div className="room-created-actions">
              <button
                type="button"
                className="ghost room-fullscreen"
                aria-label={fsActive ? "Sair da tela cheia" : "Tela cheia"}
                aria-pressed={fsActive}
                onClick={() => void toggleFullscreen()}
              >
                <LobbyIcon name="expandir" />
                {fsActive ? "SAIR DA TELA CHEIA" : "TELA CHEIA"}
              </button>
              <button
                type="button"
                className="ghost room-cancel"
                onClick={() => void leaveRoom()}
              >
                <LobbyIcon name="fechar" />
                CANCELAR SALA
              </button>
            </div>
          </section>
        </div>
      )}

      {screen === "online" && phase !== "waiting" && (
        <>
          {rankedExitWarning}
          {!showEnd && (
            <>
          <button
            type="button"
            className="match-pause-btn"
            aria-label="Abrir menu da partida"
            aria-haspopup="dialog"
            aria-expanded={pauseOpen}
            onClick={() => {
              unlockAudio();
              setEmojiOpen(false);
              setConfirmExit(false);
              setPauseOpen(true);
            }}
          >
            <span className="match-pause-icon" aria-hidden="true">
              <i />
              <i />
            </span>
          </button>
          <button
            type="button"
            className={`match-fs-btn${fsActive ? " active" : ""}`}
            aria-label={fsActive ? "Sair da tela cheia" : "Tela cheia"}
            aria-pressed={fsActive}
            onClick={() => void toggleFullscreen()}
          >
            {fsActive ? "⤡" : "⛶"}
          </button>
          {room && (
            <button
              type="button"
              aria-label={`Copiar código da sala ${room.code}`}
              onClick={() => void copyCode()}
              style={{
                position: "absolute",
                top: "max(8px, env(safe-area-inset-top))",
                right: 8,
                zIndex: 6,
                background: "rgba(6,9,20,.6)",
                border: "1.5px solid rgba(165,180,252,.4)",
                color: "#c7d2fe",
                borderRadius: 999,
                padding: "6px 12px",
                fontWeight: 800,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              {room.code} {copied ? "✅" : oppOnline ? "🟢" : "🔴"}
            </button>
          )}
          {pingChip}
            </>
          )}
          {/* emojis da partida online (ver emojiControls) */}
          {!showEnd && !oppLeft && emojiControls}
          {(connLost || (!oppOnline && !oppLeft && phase !== "matchEnd")) && (
            <div
              role="status"
              style={{
                position: "absolute",
                top: 76,
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 6,
                background: "rgba(69,10,10,.85)",
                border: "1.5px solid #f87171",
                color: "#fecaca",
                borderRadius: 999,
                padding: "8px 16px",
                fontWeight: 800,
                fontSize: 14,
                whiteSpace: "nowrap",
              }}
            >
              {connLost
                ? "📡 Sem conexão… tentando voltar"
                : "📡 Rival desconectou… esperando ele voltar"}
            </div>
          )}
        </>
      )}

      {screen === "online" && oppLeft && phase !== "waiting" && !showEnd && (
        <div className="overlay">
          <h1 className="game-title">O RIVAL <span className="b">SAIU</span></h1>
          <p className="sub">
            {room?.matched
              ? "O rival abandonou a partida ranqueada. Você não perde ponto nenhum — volta pro menu e busca outra partida!"
              : `Seu amigo saiu da sala ${room?.code}. Cria outra sala e manda o código novo pra ele, ou treina contra o robô enquanto isso.`}
          </p>
          <button type="button" className="big" onClick={() => void leaveRoom()}>
            Voltar ao menu
          </button>
        </div>
      )}

      {screen === "online" && showEnd && (
        <div className="overlay end-overlay">
          {(scores.me !== scores.opp ? scores.me > scores.opp : winnerMe) && (
            <Confetti />
          )}
          <EndResult
            won={
              scores.me !== scores.opp ? scores.me > scores.opp : winnerMe === true
            }
          />
          <p className="sub end-score">
            {myVerified && <VerifiedBadge />}{" "}
            {(playerName || "você").toUpperCase()} {scores.me} × {scores.opp}{" "}
            {oppVerified && <VerifiedBadge />}{" "}
            {(oppName ?? "rival").toUpperCase()}
          </p>
          {oppLeft && <p className="end-note">O RIVAL SAIU DA SALA</p>}
          {/* tela final: banner VITÓRIA!/DERROTA! + placar — na
              ranqueada entra também o cartão de pontos */}
          {room?.matched && pointsResult && (
            <PointsResult
              key={pointsResult.seq}
              delta={pointsResult.delta}
              total={pointsResult.total}
              name={playerName || undefined}
              verified={myVerified}
              xpGain={pointsResult.xpGain}
              xpTotal={pointsResult.xpTotal}
              winsTotal={rankedWins}
            />
          )}
          <EndActions
            won={
              scores.me !== scores.opp ? scores.me > scores.opp : winnerMe === true
            }
            onRematch={() => void rematchOnline()}
            onMenu={() => void leaveRoom()}
            note={
              room?.matched
                ? "A revanche inicia uma nova partida ranqueada"
                : "A revanche cria uma nova sala: manda o código novo pro amigo"
            }
          />
        </div>
      )}

      {screen === "bot" && (
        <>
          {rankedExitWarning}
          {!botEnd && (
            <>
          <button
            type="button"
            className="match-pause-btn"
            aria-label="Abrir menu da partida"
            aria-haspopup="dialog"
            aria-expanded={pauseOpen}
            onClick={() => {
              unlockAudio();
              setEmojiOpen(false);
              setConfirmExit(false);
              setPauseOpen(true);
            }}
          >
            <span className="match-pause-icon" aria-hidden="true">
              <i />
              <i />
            </span>
          </button>
          <button
            type="button"
            className={`match-fs-btn${fsActive ? " active" : ""}`}
            aria-label={fsActive ? "Sair da tela cheia" : "Tela cheia"}
            aria-pressed={fsActive}
            onClick={() => void toggleFullscreen()}
          >
            {fsActive ? "⤡" : "⛶"}
          </button>
            </>
          )}
          {/* busca online que caiu contra o Bot também é partida
              online: botão de emojis igual, e o Bot responde */}
          {botRanked && !botEnd && emojiControls}
          {/* contra o Bot é 100% local: ping fixo em 0ms */}
          {!botEnd && localPingChip}
          {botEnd && (
            <div className="overlay end-overlay">
              {botEnd.me > botEnd.opp && <Confetti />}
              {/* Duo também: vitória/derrota pelo duo do jogador.
                  O título sai do placar final: perdeu, DERROTA!;
                  ganhou, VITÓRIA! — sem depender de nome nem de
                  quem caiu por último */}
              <EndResult won={botEnd.me > botEnd.opp} />
              <p className="sub end-score">
                {botEnd.duo ? (
                  <>
                    TEU DUO {botEnd.me} × {botEnd.opp} DUO RIVAL
                  </>
                ) : (
                  <>
                    {myVerified && <VerifiedBadge />}{" "}
                    {(playerName || "você").toUpperCase()} {botEnd.me} ×{" "}
                    {botEnd.opp} {botEnd.name.toUpperCase()}
                  </>
                )}
              </p>
              {/* tela final: banner VITÓRIA!/DERROTA! + placar — na
                  ranqueada entra também o cartão de pontos */}
              {botEnd.ranked && pointsResult && (
                <PointsResult
                  key={pointsResult.seq}
                  delta={pointsResult.delta}
                  total={pointsResult.total}
                  name={playerName || undefined}
                  verified={myVerified}
                  xpGain={pointsResult.xpGain}
                  xpTotal={pointsResult.xpTotal}
                  winsTotal={rankedWins}
                />
              )}
              <EndActions
                won={botEnd.me > botEnd.opp}
                onRematch={rematchBot}
                onMenu={backToMenu}
                note={
                  botEnd.ranked
                    ? "A revanche inicia uma nova partida ranqueada"
                    : undefined
                }
              />
            </div>
          )}
        </>
      )}

      {screen === "local" && (
        <>
          {!localEnd && (
            <>
          {/* pausa/tela cheia na lateral do meio: as pontas são dos dois jogadores */}
          <button
            type="button"
            className="match-pause-btn local-side"
            aria-label="Abrir menu da partida"
            aria-haspopup="dialog"
            aria-expanded={pauseOpen}
            onClick={() => {
              unlockAudio();
              setEmojiOpen(false);
              setConfirmExit(false);
              setPauseOpen(true);
            }}
          >
            <span className="match-pause-icon" aria-hidden="true">
              <i />
              <i />
            </span>
          </button>
          <button
            type="button"
            className={`match-fs-btn local-side${fsActive ? " active" : ""}`}
            aria-label={fsActive ? "Sair da tela cheia" : "Tela cheia"}
            aria-pressed={fsActive}
            onClick={() => void toggleFullscreen()}
          >
            {fsActive ? "⤡" : "⛶"}
          </button>
            </>
          )}
          {localEnd && (
            <div className="overlay end-overlay">
              {localEnd.me > localEnd.opp && <Confetti />}
              {/* X1 Local: VITÓRIA!/DERROTA! do ponto de vista do
                  jogador de baixo (azul); quem venceu fica claro
                  na linha do placar, com os dois nomes */}
              <EndResult won={localEnd.me > localEnd.opp} />
              <p className="sub end-score">
                🔵 {myVerified && <VerifiedBadge />}{" "}
                {(playerName || "azul").toUpperCase()} {localEnd.me} ×{" "}
                {localEnd.opp} 🔴 VERMELHO
              </p>
              <EndActions
                won={localEnd.me > localEnd.opp}
                onRematch={localRematch}
                onMenu={backToMenu}
              />
            </div>
          )}
        </>
      )}

    </div>
  );
}

// Chave do perfil, nome e pontos em cache vivem só nesta abertura;
// perfil, patente, ranking, salas e ajustes ficam no banco do
// espaço, no servidor do jogo. A tela de carregamento só
// espera as músicas começarem a baixar.
export function App() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // músicas do menu e da partida já baixando na tela de
    // carregamento: a do menu começa audível na hora que ele
    // aparecer, e a da partida já tá no aparelho quando a
    // Ranqueada BR cair na partida sozinha depois da busca
    preloadMenuMusic();
    preloadMatchMusic();
    // URLs das músicas no servidor do jogo (fora do pacote de
    // publicação): pede na abertura e segue tentando por um
    // tempo — na primeira vez a semeadura pode demorar um
    // pouco; quando chegam, setMusicUrls carrega e toca.
    let cancelled = false;
    let tries = 0;
    const loadMusicUrls = async () => {
      tries += 1;
      try {
        const urls = await api.getMusicUrls({});
        if (cancelled) return;
        setMusicUrls(urls.menuUrl, urls.matchUrl);
        preloadMenuMusic();
        preloadMatchMusic();
        if (urls.menuUrl && urls.matchUrl) return;
        if (tries === 1) void api.seedMusicTracks({}).catch(() => {});
      } catch {
        // sem conexão agora: tenta de novo abaixo
      }
      if (!cancelled && tries < 30) {
        window.setTimeout(() => void loadMusicUrls(), 3000);
      }
    };
    void loadMusicUrls();
    setReady(true);
    return () => {
      cancelled = true;
    };
  }, []);
  if (!ready) {
    return (
      <div className="boot-loading" role="status" aria-label="Carregando o jogo">
        <div className="boot-loading-title">RUSH STRIKE</div>
        <div className="boot-loading-bar" aria-hidden="true">
          <span />
        </div>
        <p>Carregando…</p>
      </div>
    );
  }
  return <BravoGame />;
}
