// Motor do Bravo Arena (mesmo visual e gameplay do jogo original),
// adaptado pro online: mundo fixo 720×1280 (os dois celulares veem o
// mesmo mapa), cada jogador controla o seu soldado (sempre o azul, em
// baixo da tela dele — quem entrou na sala vê o mundo girado 180°) e o
// rival é desenhado a partir dos snapshots que chegam do servidor.
//
// Dano é autoritativo de quem apanha: tiro do rival só tira
// vida no celular de quem foi atingido. Paredes de tijolo têm vida
// compartilhada via eventos (quem atira avisa o dano). O escudo é
// uma parede curvada sempre virada pro adversário (gira atrás dele
// sozinha), com vida própria: os tiros do adversário vão
// destruindo ele (racha conforme apanha), mas dura o bastante pra
// dar tempo de usar 2 kits antes de quebrar. Também desliga
// quando o próprio jogador atira — e aí é só apertar o
// botão de novo pra ligar outra vez com a vida que sobrou (ele
// recarrega aos poucos desligado). Quebrou, espera recarregar um
// pouco pra religar. Sem velocidade nenhuma.
// Nos modos robô e X1 no mesmo celular tudo é simulado local, igual ao
// jogo original: no mesmo celular o azul joga da ponta de baixo e o
// vermelho da ponta de cima, cada um com seus botões na sua ponta.
// Contra o Bot é 100% local, sem rede durante a partida (ping 0ms).
// No online vale a predição local: meu movimento, tiro, escudo,
// granada e cura acontecem na hora neste aparelho, sem esperar o
// servidor; a posição vai no máximo 20x/s e o rival é desenhado
// projetado/suavizado a partir dos snapshots dele, sem teleporte.

import shotUrl from "./assets/shot.mp3";
import gruntUrl from "./assets/grunt-male.mp3";
import auraUrl from "./assets/farmei-aura.mp3";
// Bebê Stive: o próprio desenho do turnaround que o dono
// aprovou (b20270101-31, "é só coloca lá", "como base
// nada", "sem desenhar, só pegar o PNG e colocar lá"),
// recortado frente/costas/lado com fundo transparente —
// sprite direto na partida, sem redesenhar por cima
import bebeFrenteUrl from "./assets/bebe-stive-frente-data";
import bebeCostasUrl from "./assets/bebe-stive-costas-data";
import bebeLadoUrl from "./assets/bebe-stive-lado-data";
// Cão Brian em pé: mesmo caminho do Bebê (b20270101-31),
// o próprio desenho do turnaround que o dono aprovou
// ("coloca no jogo esse"), recortado frente/costas/lado
// com fundo transparente — sprite direto, sem redesenhar
import caoFrenteUrl from "./assets/cao-brian-frente-data";
import caoCostasUrl from "./assets/cao-brian-costas-data";
import caoLadoUrl from "./assets/cao-brian-lado-data";
// Personagens novos aprovados pelo dono (b20270101-43,
// com Pinguim, Bob Esponja, Pica-Pau, Bart, Lisa e Marge
// removidos a pedido dele na b20270101-44, Mike,
// Patolino, Gato de Botas, Tom e Jerry removidos na
// b20270101-45 e o Rei Julien removido na b20270101-51):
// Alien cinza, Tung Tung sem taco/escudo,
// Homer, Peter, Kick e Coragem —
// frente/lado/costas recortados dos turnarounds que ele
// mandou, sem a arma/braços pendurados da arte: os braços
// e a arma equipada são desenhados pelo jogo, igual ao
// Cão Brian e ao Bebê Stive.
import alienFrenteUrl from "./assets/alien-frente-data";
import alienCostasUrl from "./assets/alien-costas-data";
import alienLadoUrl from "./assets/alien-lado-data";
import tungtungFrenteUrl from "./assets/tung-tung-frente-data";
import tungtungCostasUrl from "./assets/tung-tung-costas-data";
import tungtungLadoUrl from "./assets/tung-tung-lado-data";
import homerFrenteUrl from "./assets/homer-frente-data";
import homerCostasUrl from "./assets/homer-costas-data";
import homerLadoUrl from "./assets/homer-lado-data";
import peterFrenteUrl from "./assets/peter-frente-data";
import peterCostasUrl from "./assets/peter-costas-data";
import peterLadoUrl from "./assets/peter-lado-data";
import kickFrenteUrl from "./assets/kick-frente-data";
import kickCostasUrl from "./assets/kick-costas-data";
import kickLadoUrl from "./assets/kick-lado-data";
// Coragem refeito (b20270101-46, dono: "Ajeita o
// coragem"): frente sem a bola rosa que tampava o corpo,
// lado sem o buraco retangular no peito/barriga e costas
// sem o pedaço de braço/arma — cachorro rosa inteiro nas
// três vistas, arma e braços desenhados pelo jogo
// b20270101-48: desenhos do Coragem embutidos no código
// (data URI, ver coragem-sprites.ts) — na partida ele
// ainda caía na bola rosa sem rosto no celular do dono,
// então o desenho não depende mais de buscar arquivo
import {
  CORAGEM_FRENTE as coragemFrenteUrl,
  CORAGEM_COSTAS as coragemCostasUrl,
  CORAGEM_LADO as coragemLadoUrl,
} from "./coragem-sprites";
import type { ControlsLayout } from "./layout";

// sprites do Bebê Stive carregados uma vez; enquanto não
// chegam (primeiro quadro), o desenho em código segura o
// lugar e o sprite assume assim que carrega
// Sprite só entra na partida DEPOIS de decodificar por
// inteiro (b20270101-45, dono com print: Kick e Coragem
// "bugados não tá aparecendo eles" na partida): no
// celular fraco o webp maior podia estar "complete" com
// a decodificação ainda no meio — o primeiro desenho
// saía só com parte do corpo e esse desenho incompleto
// ficava guardado no cache a partida inteira. Agora o
// sprite só é usado (e guardado) quando o decode()
// termina; até lá vale o desenho reserva em código, que
// aparece inteiro. Se o decode falhar/não existir, libera
// e a trava de pixel abaixo continua segurando o branco.
const decodedSprites = new WeakSet<HTMLImageElement>();
// b20270101-47 (dono com print: Coragem ainda "bugado" —
// bola rosa do desenho reserva a partida inteira, sem o
// desenho de verdade): no celular fraco o decode() de
// imagem fora da tela pode nunca resolver, e a trava da
// -45 segurava o sprite pra sempre. Agora a trava abre
// também pelo load + uma folga curta, por um prazo máximo
// depois de carregado e, se a busca do arquivo falhar,
// tenta de novo até 3x (sem cache) — quem continua
// segurando desenho em branco/pela metade é a trava de
// pixel em armlessSprite, que não guarda nada no cache
// até o corpo inteiro ter pixel.
function trackSpriteDecode(img: HTMLImageElement) {
  const base = img.src;
  let tries = 0;
  const release = () => decodedSprites.add(img);
  const arm = () => {
    img.addEventListener(
      "load",
      () => {
        window.setTimeout(release, 900);
        if (img.decode) void img.decode().then(release).catch(release);
      },
      { once: true },
    );
    img.addEventListener(
      "error",
      () => {
        if (tries >= 3) {
          release();
          return;
        }
        tries += 1;
        window.setTimeout(() => {
          // desenho embutido (data URI, Coragem na -48) não
          // leva "?r=" — só arquivo buscado na rede
          img.src = base.startsWith("data:")
            ? base
            : `${base}${base.includes("?") ? "&" : "?"}r=${tries}`;
          arm();
        }, 600 * tries);
      },
      { once: true },
    );
    if (img.complete && img.naturalWidth > 0) {
      window.setTimeout(release, 900);
    }
  };
  arm();
  if (img.decode) void img.decode().then(release).catch(() => {});
  window.setTimeout(() => {
    if (img.complete && img.naturalWidth > 0) release();
  }, 2500);
}
const bebeSprites: Record<"front" | "back" | "side", HTMLImageElement> = {
  front: new Image(),
  back: new Image(),
  side: new Image(),
};
bebeSprites.front.src = bebeFrenteUrl;
bebeSprites.back.src = bebeCostasUrl;
bebeSprites.side.src = bebeLadoUrl;
for (const img of Object.values(bebeSprites)) {
  trackSpriteDecode(img);
}
const caoSprites: Record<"front" | "back" | "side", HTMLImageElement> = {
  front: new Image(),
  back: new Image(),
  side: new Image(),
};
caoSprites.front.src = caoFrenteUrl;
caoSprites.back.src = caoCostasUrl;
caoSprites.side.src = caoLadoUrl;
for (const img of Object.values(caoSprites)) {
  trackSpriteDecode(img);
}

type SpriteSet = Record<"front" | "back" | "side", HTMLImageElement>;
function spriteSet(front: string, back: string, side: string): SpriteSet {
  const set: SpriteSet = { front: new Image(), back: new Image(), side: new Image() };
  set.front.src = front;
  set.back.src = back;
  set.side.src = side;
  // decodifica já na abertura do jogo (b20270101-44) e
  // só libera pra partida com a decodificação completa
  // (b20270101-45: Kick/Coragem sumindo na partida)
  for (const img of Object.values(set)) {
    trackSpriteDecode(img);
  }
  return set;
}
// Geometria de cada personagem de sprite na partida: altura
// do desenho, peito onde a arma cola, escala da arma, desvio
// do eixo dela de costas/frente, mão do escudo de costas,
// ombros, cores de manga/antebraço/mão, grossura do braço,
// sola do pé levantado e cores do desenho reserva enquanto
// o sprite carrega. Cão Brian e Bebê Stive mantêm os valores
// que já tinham; os novos foram medidos nos turnarounds.
type SpriteGeometry = {
  h: number; chestY: number; weaponScale: number;
  axisBack: number; axisFront: number; shieldX: number;
  shoulderY: number; shoulderX: number;
  sleeveNear: string; sleeveFar: string;
  foreNear: string; foreFar: string;
  handNear: string; handFar: string;
  armNear: number; armFar: number;
  sole: string; soleEdge: string;
  body: string; head: string;
};
const SPRITE_GEOMETRY: Record<string, SpriteGeometry> = {
  "cao-brian": { h: 62, chestY: -2, weaponScale: 0.9, axisBack: 14.5, axisFront: 5.5, shieldX: 19.5, shoulderY: -7, shoulderX: 12, sleeveNear: "#ffffff", sleeveFar: "#dbe4f0", foreNear: "#ffffff", foreFar: "#dbe4f0", handNear: "#ffffff", handFar: "#e8eef7", armNear: 4.1, armFar: 3.4, sole: "rgba(244,114,182,.55)", soleEdge: "rgba(190,24,93,.5)", body: "#ffffff", head: "#ffffff" },
  "bebe-stive": { h: 60, chestY: 4, weaponScale: 0.88, axisBack: 20, axisFront: 7, shieldX: 25, shoulderY: 4, shoulderX: 13, sleeveNear: "#f7c948", sleeveFar: "#e0aa2e", foreNear: "#f7cfa5", foreFar: "#e8b98a", handNear: "#f7cfa5", handFar: "#eab98d", armNear: 4.1, armFar: 3.4, sole: "#eef4fd", soleEdge: "#7db3e8", body: "#e02626", head: "#f7cfa5" },
  "alien": { h: 68, chestY: 5, weaponScale: 0.86, axisBack: 15, axisFront: 6, shieldX: 18, shoulderY: 3, shoulderX: 9, sleeveNear: "#d8dad2", sleeveFar: "#bfc2ba", foreNear: "#d8dad2", foreFar: "#bfc2ba", handNear: "#e2e3da", handFar: "#c9ccc4", armNear: 3.2, armFar: 2.7, sole: "#c9ccc4", soleEdge: "#8a8f88", body: "#d8dad2", head: "#e2e3da" },
  "tung-tung": { h: 70, chestY: -2, weaponScale: 0.88, axisBack: 14.5, axisFront: 5.5, shieldX: 19.5, shoulderY: -7, shoulderX: 13, sleeveNear: "#e99a3f", sleeveFar: "#cf7f2e", foreNear: "#e99a3f", foreFar: "#cf7f2e", handNear: "#f0a64a", handFar: "#d98a35", armNear: 3.8, armFar: 3.2, sole: "#f2b15f", soleEdge: "#b45309", body: "#e99a3f", head: "#f0a64a" },
  "homer": { h: 62, chestY: -4, weaponScale: 0.9, axisBack: 14.5, axisFront: 5.5, shieldX: 19.5, shoulderY: -7, shoulderX: 13, sleeveNear: "#ffffff", sleeveFar: "#dbe4f0", foreNear: "#ffd90f", foreFar: "#e6c200", handNear: "#ffd90f", handFar: "#e6c200", armNear: 4, armFar: 3.4, sole: "#2b2f36", soleEdge: "#111827", body: "#ffffff", head: "#ffd90f" },
  "peter": { h: 62, chestY: -8, weaponScale: 0.9, axisBack: 16, axisFront: 6, shieldX: 21, shoulderY: -14, shoulderX: 15, sleeveNear: "#ffffff", sleeveFar: "#dbe4f0", foreNear: "#f2c9a7", foreFar: "#e0aa82", handNear: "#f2c9a7", handFar: "#e0aa82", armNear: 4.2, armFar: 3.6, sole: "#2b2f36", soleEdge: "#111827", body: "#ffffff", head: "#f2c9a7" },
  "kick": { h: 62, chestY: 4, weaponScale: 0.88, axisBack: 15, axisFront: 6, shieldX: 19, shoulderY: 2, shoulderX: 12, sleeveNear: "#ffffff", sleeveFar: "#dbe4f0", foreNear: "#ffe135", foreFar: "#e6c200", handNear: "#ffe135", handFar: "#e6c200", armNear: 3.8, armFar: 3.2, sole: "#ffe135", soleEdge: "#a16207", body: "#ffffff", head: "#ffffff" },
  "coragem": { h: 64, chestY: 2, weaponScale: 0.88, axisBack: 15, axisFront: 6, shieldX: 19, shoulderY: 0, shoulderX: 12, sleeveNear: "#e79ad7", sleeveFar: "#d67fc2", foreNear: "#e79ad7", foreFar: "#d67fc2", handNear: "#f0b2e2", handFar: "#e08fcb", armNear: 3.4, armFar: 2.9, sole: "#e79ad7", soleEdge: "#9d4edd", body: "#e79ad7", head: "#e79ad7" },
};
const CHARACTER_SPRITES: Record<string, SpriteSet> = {
  "cao-brian": caoSprites,
  "bebe-stive": bebeSprites,
  "alien": spriteSet(alienFrenteUrl, alienCostasUrl, alienLadoUrl),
  "tung-tung": spriteSet(tungtungFrenteUrl, tungtungCostasUrl, tungtungLadoUrl),
  "homer": spriteSet(homerFrenteUrl, homerCostasUrl, homerLadoUrl),
  "peter": spriteSet(peterFrenteUrl, peterCostasUrl, peterLadoUrl),
  "kick": spriteSet(kickFrenteUrl, kickCostasUrl, kickLadoUrl),
  "coragem": spriteSet(coragemFrenteUrl, coragemCostasUrl, coragemLadoUrl),
};
export function isSpriteCharacter(id: CharacterId): boolean {
  return id in SPRITE_GEOMETRY;
}

// Braços do sprite APAGADOS (b20270101-35, dono vendo o
// vídeo: "olha o braço pra baixo, nem tá segurando a
// arma"): o desenho aprovado tem os bracinhos pendurados
// pra baixo dos lados do corpo, e ligar um antebraço por
// cima deixava o braço solto do sprite MAIS o braço da
// arma — parecia que não tava segurando nada. Agora o
// sprite entra na partida SEM os braços pendurados
// (apagados aqui, em tempo de execução, sem mexer no
// arquivo do desenho aprovado) e os dois braços são
// desenhados dobrados pra frente, agarrando a arma
// colada no peito (ver drawTopDown). Polígonos em % do
// sprite, um por braço pendurado; de lado o braço fica
// por cima do tronco, então a área apagada é repintada
// com a cor do tronco (fill) pra não abrir buraco no
// corpo, com o contorno das costas refeito.
type ArmMask = { poly: [number, number][]; fill?: string };
const SPRITE_ARM_MASKS: Record<string, ArmMask[]> = {
  "cao-brian:front": [
    { poly: [[0, 40], [20, 41], [18, 60], [17.5, 77], [0, 78]] },
    { poly: [[100, 40], [80, 41], [82, 60], [82.5, 77], [100, 78]] },
  ],
  "cao-brian:back": [
    { poly: [[0, 40], [18, 41], [16.5, 60], [16, 77], [0, 78]] },
    { poly: [[100, 40], [82, 41], [83.5, 60], [84, 77], [100, 78]] },
  ],
  "cao-brian:side": [
    {
      poly: [[56, 43], [86, 44], [88, 62], [84, 77], [57, 77], [55, 58]],
      fill: "#ffffff",
    },
  ],
  "bebe-stive:front": [
    { poly: [[0, 56], [25, 56], [24, 72], [23, 85], [0, 85]] },
    { poly: [[100, 56], [75, 56], [76, 72], [77, 85], [100, 85]] },
  ],
  // de costas a máscara abraça a mãozinha pendurada
  // inteira (b20270101-37): a pontinha dela ficava
  // aparecendo na cintura, parecendo um par de braços a
  // mais junto dos cotovelos da pose nova. O macacão
  // começa depois dela, então nada do corpo é comido
  "bebe-stive:back": [
    { poly: [[0, 56], [26, 56], [27, 66], [30, 74], [29, 87], [0, 87]] },
    { poly: [[100, 56], [74, 56], [73, 66], [70, 74], [71, 87], [100, 87]] },
  ],
  "bebe-stive:side": [
    {
      poly: [[44, 56], [76, 56], [79, 70], [76, 85], [45, 85], [43, 70]],
      fill: "#e02626",
    },
  ],
};
// Personagens ~20% menores NA PARTIDA (b20270101-41, dono:
// "Deixa os personagens menor") e mais nítidos sem pesar:
// o desenho inteiro (corpo, braços, arma, sombra e anel)
// encolhe junto por este fator — área de acerto, dano,
// velocidade e escudo não mudam. A nitidez vem do sprite
// pré-reduzido em cache (ver spriteParts): o desenho
// aprovado tem 420px de altura e era encolhido pra ~50px
// físicos a cada quadro, o que borrava/tremia nas bordas
// e pesava na memória do celular; reduzido uma vez só, em
// degraus, ele desenha nítido e leve em todo quadro.
// b20270101-52 (dono: "Os personagens ta grande deixa
// menor"): todos os personagens ~23% menores na partida
// de novo — desenho, braços, arma, sombra, anel e
// barrinha de vida encolhem juntos; área de acerto,
// dano, velocidade e escudo não mudam
// b20270101-53 (dono viu a prévia da -52 e pediu de novo:
// "Deixa meno"): mais ~20% menores na partida, do mesmo
// jeito — tudo encolhe junto e a jogabilidade não muda
const CHARACTER_MATCH_SCALE = 0.5;
// Personagem de sprite BEM maior na partida
// (b20270101-44, dono com print: "tá bugado não tá
// aparecendo o personagem"): o desenho recortado é alto e
// fininho (o Alien tem 183px de largura pra 420 de
// altura), e com a escala 0.8 ele virava um fiozinho de
// ~12px de largura na tela do celular — só sombra e arma
// apareciam. Com 1.3 o corpo inteiro aparece (altura e
// largura ~60% maiores), braços/arma/perninhas encolhem
// e crescem junto na mesma proporção, e a área de acerto
// continua a mesma de sempre.
// b20270101-52: de 1.3 pra 1.0 — o dono achou os
// personagens grandes demais na partida
// b20270101-53: de 1.0 pra 0.8 — o dono viu a prévia da
// -52 e pediu menor de novo ("Deixa meno"). O desenho
// reserva, a sombra e o anel encolhem junto pela mesma
// escala, então o corpo continua inteiro e reconhecível,
// só ocupando menos da arena
const SPRITE_MATCH_SCALE = 0.8;
// Vista POR CIMA DA CABEÇA na partida (b20270101-49, dono
// aprovou as prévias do Coragem e do Cão Brian assim e
// pediu "faz assim em todos se eu não gosta deixa como
// tava"): os 9 personagens viram o topo da cabeça bem
// grande dominando o desenho, orelhas/capacete/coroa
// pros lados, corpinho pequeno atrás, pezinhos
// alternando atrás ao correr e a arma na diagonal do
// lado da cabeça apontando pra mira — girando inteiro
// com a mira, igual às prévias. REVERSÍVEL de propósito:
// o desenho antigo (sprite frente/lado/costas) continua
// inteiro embaixo, intocado; se o dono não gostar, é só
// virar esta chave pra false e volta exatamente como
// tava, sem desfazer nada.
// b20270101-50: o dono viu a prévia e disse "(deixaCOMO
// TAVA)" — chave DESLIGADA, os 9 personagens voltam ao
// desenho de antes (sprite frente/lado/costas da -48,
// Coragem inteiro com olhões e nariz). O desenho por
// cima da cabeça continua guardado aqui embaixo,
// desligado, sem aparecer na partida.
const TOP_HEAD_VIEW = false;
// Cores e tamanho do topo da cabeça de cada um dos 9
// (head = cor base, light/shade = luz e sombra do
// volume, body = roupa/corpo atrás da cabeça, foot =
// pezinho que aparece atrás ao correr, rx/ry = raio da
// cabeça no eixo da mira e de lado)
type TopHeadSpec = {
  head: string; light: string; shade: string;
  body: string; foot: string; rx: number; ry: number;
};
const TOP_HEAD_SPECS: Record<string, TopHeadSpec> = {
  "cao-brian": { head: "#ffffff", light: "#ffffff", shade: "#d7dee9", body: "#f4f7fb", foot: "#ffffff", rx: 19, ry: 19 },
  "bebe-stive": { head: "#f7cfa5", light: "#ffe3c2", shade: "#e0aa7e", body: "#e02626", foot: "#dbeafe", rx: 19, ry: 23 },
  "alien": { head: "#d8dad2", light: "#f2f3ec", shade: "#a9aca2", body: "#c9ccc4", foot: "#c9ccc4", rx: 24, ry: 16 },
  "tung-tung": { head: "#e99a3f", light: "#f7bc72", shade: "#c97a26", body: "#cf7f2e", foot: "#e99a3f", rx: 19, ry: 19 },
  "homer": { head: "#ffd90f", light: "#ffe95c", shade: "#e0b800", body: "#ffffff", foot: "#2b2f36", rx: 19, ry: 19 },
  "peter": { head: "#f2c9a7", light: "#ffd9b8", shade: "#d9a87e", body: "#ffffff", foot: "#2b2f36", rx: 20, ry: 21 },
  "kick": { head: "#ffffff", light: "#ffffff", shade: "#d7dee9", body: "#ffffff", foot: "#ffe135", rx: 20, ry: 20 },
  "coragem": { head: "#f0a8dc", light: "#ffc4ec", shade: "#d67fc2", body: "#e79ad7", foot: "#e79ad7", rx: 19, ry: 19 },
};
const armlessSpriteCache = new Map<string, HTMLCanvasElement>();
function armlessSprite(
  character: string,
  view: "front" | "back" | "side",
  img: HTMLImageElement,
): HTMLCanvasElement | null {
  const key = `${character}:${view}`;
  const cached = armlessSpriteCache.get(key);
  if (cached) return cached;
  if (!img.complete || img.naturalWidth === 0) return null;
  if (!decodedSprites.has(img)) return null;
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d");
  if (!c) return null;
  c.drawImage(img, 0, 0);
  // trava anti-invisível (b20270101-44): se o desenho
  // ainda não decodificou no celular, o drawImage sai em
  // branco mesmo com complete/naturalWidth ok — guardar
  // esse branco no cache deixava o personagem invisível
  // a partida inteira (só sombra/arma). Sem pixel opaco,
  // não guarda nada: vale o desenho reserva em código e
  // tenta de novo no próximo quadro, até o sprite chegar
  try {
    const px = c.getImageData(0, 0, w, h).data;
    // exige pixel opaco no topo, no meio E embaixo
    // (b20270101-45): decodificação pela metade passava
    // no teste antigo (só "algum pixel") e guardava o
    // personagem sem corpo no cache
    const bands = [0, 0, 0];
    for (let y = 0; y < h; y += 7) {
      const band = Math.min(2, Math.floor((y / h) * 3));
      for (let x = 0; x < w; x += 7) {
        if ((px[(y * w + x) * 4 + 3] ?? 0) > 16) {
          bands[band] = (bands[band] ?? 0) + 1;
        }
      }
    }
    if (!bands.every((n) => n >= 8)) return null;
  } catch {
    /* sem leitura de pixel: segue com o desenho */
  }
  const masks = SPRITE_ARM_MASKS[key] ?? [];
  const trace = (poly: [number, number][]) => {
    c.beginPath();
    poly.forEach(([px, py], i) => {
      const x = (px / 100) * w;
      const y = (py / 100) * h;
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    });
    c.closePath();
  };
  for (const mask of masks) {
    if (mask.fill) {
      // braço por cima do tronco (vista de lado): repinta
      // a área com a cor do tronco só onde o sprite é
      // opaco, pra não abrir buraco no corpo
      const solid = document.createElement("canvas");
      solid.width = w;
      solid.height = h;
      const s = solid.getContext("2d");
      if (!s) continue;
      s.drawImage(img, 0, 0);
      s.globalCompositeOperation = "source-in";
      s.fillStyle = mask.fill;
      s.fillRect(0, 0, w, h);
      c.save();
      trace(mask.poly);
      c.clip();
      c.drawImage(solid, 0, 0);
      c.restore();
      // contorno das costas refeito por cima da repintura
      c.strokeStyle = "#20242b";
      c.lineWidth = Math.max(3, w * 0.014);
      c.lineCap = "round";
      c.lineJoin = "round";
      c.beginPath();
      mask.poly.slice(1, 4).forEach(([px, py], i) => {
        const x = (px / 100) * w;
        const y = (py / 100) * h;
        if (i === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      });
      c.stroke();
    } else {
      c.save();
      c.globalCompositeOperation = "destination-out";
      trace(mask.poly);
      c.fill();
      c.restore();
    }
  }
  armlessSpriteCache.set(key, canvas);
  return canvas;
}

// Perninhas do sprite ANDANDO (b20270101-38, dono aprovou
// as costas da -37 e disse "só faltou o pé andando"): o
// sprite inteiro parado deslizava pela arena com os pés
// colados no chão. Agora cada perninha é recortada do
// próprio desenho aprovado (sem mexer no arquivo) e
// animada alternando ao correr — um pé apoia embaixo do
// corpo enquanto o outro levanta mostrando a sola, de
// lado os dois abrem pra frente/trás igual corrida de
// verdade (a perna de trás é a mesma perninha um tom
// mais escura, só aparece correndo). Parado, as pernas
// voltam exatamente pro lugar do desenho: o personagem
// parado fica idêntico ao aprovado. O corte fica em 84%
// da altura (embaixo do macacão vermelho do Bebê e da
// barriga/rabinho do Cão); a peça da perna é recortada
// um pouco acima do corte pra coxa preencher o vão
// quando o pé apoia e empurra, sem abrir buraco entre o
// corpo e a perna. Regiões em % do sprite: x0..x1 da
// perna e px = centro dela (o eixo do balanço).
const SPRITE_LEG_CUT_Y = 84;
const SPRITE_LEG_TOP_Y = 77;
type SpriteLegRegion = { x0: number; x1: number; px: number };
const SPRITE_LEG_REGIONS: Record<string, SpriteLegRegion[]> = {
  "bebe-stive:front": [
    { x0: 27, x1: 50, px: 40 },
    { x0: 50, x1: 73, px: 60 },
  ],
  "bebe-stive:back": [
    { x0: 28, x1: 50, px: 40 },
    { x0: 50, x1: 72, px: 60 },
  ],
  "bebe-stive:side": [{ x0: 22, x1: 63, px: 45 }],
  "cao-brian:front": [
    { x0: 9, x1: 48, px: 29 },
    { x0: 52, x1: 91, px: 71 },
  ],
  // de costas as regiões param antes do rabinho, que fica
  // no corpo entre as pernas, sem ser cortado
  "cao-brian:back": [
    { x0: 11, x1: 46, px: 28 },
    { x0: 54, x1: 89, px: 72 },
  ],
  "cao-brian:side": [{ x0: 33, x1: 88, px: 63 }],
  "alien:front": [{ x0: 22, x1: 46, px: 34 }, { x0: 56, x1: 79, px: 68 }],
  "alien:back": [{ x0: 18, x1: 48, px: 33 }, { x0: 58, x1: 88, px: 73 }],
  "alien:side": [{ x0: 8, x1: 57, px: 32 }],
  "tung-tung:front": [{ x0: 17, x1: 36, px: 26 }, { x0: 62, x1: 84, px: 73 }],
  "tung-tung:back": [{ x0: 20, x1: 39, px: 29 }, { x0: 61, x1: 82, px: 71 }],
  "tung-tung:side": [{ x0: 23, x1: 73, px: 48 }],
  "homer:front": [{ x0: 7, x1: 46, px: 26 }, { x0: 52, x1: 94, px: 73 }],
  "homer:back": [{ x0: 7, x1: 48, px: 27 }, { x0: 51, x1: 95, px: 73 }],
  "homer:side": [{ x0: 28, x1: 91, px: 60 }],
  "peter:front": [{ x0: 9, x1: 46, px: 27 }, { x0: 52, x1: 92, px: 72 }],
  "peter:back": [{ x0: 11, x1: 51, px: 31 }, { x0: 54, x1: 97, px: 75 }],
  "peter:side": [{ x0: 20, x1: 90, px: 55 }],
  "kick:front": [{ x0: 17, x1: 46, px: 31 }, { x0: 57, x1: 84, px: 70 }],
  "kick:back": [{ x0: 14, x1: 38, px: 26 }, { x0: 40, x1: 63, px: 51 }],
  "kick:side": [{ x0: 54, x1: 77, px: 65 }],
  // perninhas do desenho refeito (b20270101-46): pés em
  // ~35% e ~68% de frente, ~37% e ~80% de costas
  "coragem:front": [{ x0: 26, x1: 44, px: 35 }, { x0: 59, x1: 77, px: 68 }],
  "coragem:back": [{ x0: 28, x1: 46, px: 37 }, { x0: 71, x1: 89, px: 80 }],
  "coragem:side": [{ x0: 42, x1: 83, px: 62 }],
};
type SpriteParts = {
  body: HTMLCanvasElement;
  legs: HTMLCanvasElement[];
  farLeg: HTMLCanvasElement | null;
  regions: SpriteLegRegion[];
};
// Reduz o sprite em degraus (metade por vez, suavização
// alta) até perto do tamanho que a tela mostra de verdade
// (b20270101-41): encolher 420px pra ~50px num drawImage
// só, a cada quadro, amostrarava o desenho de qualquer
// jeito — borda borrada/tremendo ao andar e textura
// gigante na memória. Em degraus a média dos pixels sai
// certa (contorno firme, sem serrilha), e o resultado em
// cache ainda fica ~3x maior que o tamanho físico na tela
// do celular, então continua nítido em tablet/tela grande
// desenhando bem menos pixel por quadro.
const SPRITE_CACHE_H = 176;
function downscaleSprite(src: HTMLCanvasElement): HTMLCanvasElement {
  if (src.height <= SPRITE_CACHE_H) return src;
  let current = src;
  while (current.height > SPRITE_CACHE_H * 2) {
    const half = document.createElement("canvas");
    half.width = Math.max(1, Math.round(current.width / 2));
    half.height = Math.max(1, Math.round(current.height / 2));
    const hc = half.getContext("2d");
    if (!hc) return current;
    hc.imageSmoothingEnabled = true;
    hc.imageSmoothingQuality = "high";
    hc.drawImage(current, 0, 0, half.width, half.height);
    current = half;
  }
  const targetW = Math.max(
    1,
    Math.round((current.width * SPRITE_CACHE_H) / current.height),
  );
  const out = document.createElement("canvas");
  out.width = targetW;
  out.height = SPRITE_CACHE_H;
  const oc = out.getContext("2d");
  if (!oc) return current;
  oc.imageSmoothingEnabled = true;
  oc.imageSmoothingQuality = "high";
  oc.drawImage(current, 0, 0, targetW, SPRITE_CACHE_H);
  return out;
}
const spritePartsCache = new Map<string, SpriteParts>();
function spriteParts(
  character: string,
  view: "front" | "back" | "side",
  img: HTMLImageElement,
): SpriteParts | null {
  const key = `${character}:${view}`;
  const cached = spritePartsCache.get(key);
  if (cached) return cached;
  const base = armlessSprite(character, view, img);
  if (!base) return null;
  const w = base.width;
  const h = base.height;
  const regions = SPRITE_LEG_REGIONS[key] ?? [];
  const copyOf = (src: HTMLCanvasElement) => {
    const canvas = document.createElement("canvas");
    canvas.width = src.width;
    canvas.height = src.height;
    canvas.getContext("2d")?.drawImage(src, 0, 0);
    return canvas;
  };
  // corpo sem as perninhas abaixo do corte (elas são
  // desenhadas atrás dele, andando)
  const body = copyOf(base);
  const bc = body.getContext("2d");
  if (bc) {
    bc.globalCompositeOperation = "destination-out";
    for (const region of regions) {
      bc.fillRect(
        (region.x0 / 100) * w,
        (SPRITE_LEG_CUT_Y / 100) * h,
        ((region.x1 - region.x0) / 100) * w,
        ((100 - SPRITE_LEG_CUT_Y) / 100) * h,
      );
    }
  }
  // cada perninha recortada do desenho, um pouco acima do
  // corte pra coxa tapar o vão no apoio. O recorte é SÓ a
  // perna (b20270101-41): antes cada perninha era uma
  // imagem do tamanho do corpo inteiro, quase toda
  // transparente, desenhada a cada quadro — pixel
  // transparente também custa no celular fraco. Recortada
  // ela desenha ~10x menos pixel, no mesmo lugar (o
  // drawLegs posiciona pelo recorte em % do sprite).
  const legs = regions.map((region) => {
    const sx = (region.x0 / 100) * w;
    const sy = (SPRITE_LEG_TOP_Y / 100) * h;
    const sw = ((region.x1 - region.x0) / 100) * w;
    const sh = ((100 - SPRITE_LEG_TOP_Y) / 100) * h;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(sw));
    canvas.height = Math.max(1, Math.round(sh));
    const c = canvas.getContext("2d");
    if (c) {
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = "high";
      c.drawImage(base, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    }
    return canvas;
  });
  // de lado o desenho só tem uma perna: a de trás é a
  // mesma, um tom mais escura pra separar da da frente
  let farLeg: HTMLCanvasElement | null = null;
  const nearLeg = legs[0];
  if (regions.length === 1 && nearLeg) {
    farLeg = copyOf(nearLeg);
    const fc = farLeg.getContext("2d");
    if (fc) {
      fc.globalCompositeOperation = "source-atop";
      fc.fillStyle = "rgba(30,41,59,.38)";
      fc.fillRect(0, 0, farLeg.width, farLeg.height);
    }
  }
  // corpo pré-reduzido pro cache nítido (b20270101-41);
  // as perninhas recortadas já nascem pequenas e nítidas.
  // O alinhamento corpo/perna sai das regiões em % do
  // sprite, então não muda um pixel; o desenho grande
  // original sai da memória
  // contorno escuro em volta do corpo (b20270101-45):
  // Kick (branco) e Coragem (rosa clarinho) sumiam no
  // chão claro da arena, parecendo que não estavam na
  // partida. A silhueta escura atrás do desenho separa
  // o personagem do piso em qualquer arena, sem mudar a
  // arte; vale pra todos os sprites, no mesmo tamanho e
  // alinhamento de sempre (o contorno nasce dentro do
  // próprio quadro do sprite)
  const outlinedBody = (() => {
    const baseBody = downscaleSprite(body);
    const out = document.createElement("canvas");
    out.width = baseBody.width;
    out.height = baseBody.height;
    const oc = out.getContext("2d");
    if (!oc) return baseBody;
    const silhouette = document.createElement("canvas");
    silhouette.width = baseBody.width;
    silhouette.height = baseBody.height;
    const sc = silhouette.getContext("2d");
    if (!sc) return baseBody;
    sc.drawImage(baseBody, 0, 0);
    sc.globalCompositeOperation = "source-in";
    sc.fillStyle = "rgba(10,14,24,.92)";
    sc.fillRect(0, 0, silhouette.width, silhouette.height);
    const step = Math.max(2, Math.round(baseBody.height * 0.016));
    for (const [dx, dy] of [
      [-step, 0],
      [step, 0],
      [0, -step],
      [0, step],
      [-step, -step],
      [step, -step],
      [-step, step],
      [step, step],
    ] as [number, number][]) {
      oc.drawImage(silhouette, dx, dy);
    }
    oc.drawImage(baseBody, 0, 0);
    return out;
  })();
  const parts: SpriteParts = {
    body: outlinedBody,
    legs,
    farLeg,
    regions,
  };
  spritePartsCache.set(key, parts);
  armlessSpriteCache.delete(key);
  return parts;
}

// Armas do jogo: o Fuzil AK e a Escopeta de sempre, mais as
// submetralhadoras que o dono pediu — P40, MP5, P90 e Thompson —
// cada uma com cadência, dano, espalhamento, alcance e desenho
// próprios (ver WEAPONS e drawWeapon).
export type WeaponId =
  | "fuzil"
  | "escopeta"
  | "p40"
  | "mp5"
  | "p90"
  | "thompson";
export const WEAPON_IDS: WeaponId[] = [
  "fuzil",
  "escopeta",
  "p40",
  "mp5",
  "p90",
  "thompson",
];
export function isWeaponId(v: unknown): v is WeaponId {
  return (
    v === "fuzil" ||
    v === "escopeta" ||
    v === "p40" ||
    v === "mp5" ||
    v === "p90" ||
    v === "thompson"
  );
}
// desenho jogável: todos os visuais da tela Personagens —
// Soldado Bravo, Soldado Verde de roupa verde, os animais
// (o Gatinho Preto que o dono mandou, olhos
// amarelos, orelha rosa, cara de bravo), a Gatinha Branca, o
// Panda, a Raposa Brava (laranjinha de rabo peludo com ponta
// branca), o Robô Neon (metal com visor e luzes ciano
// brilhando), o Bebê Stive (bebê inventor de cabeça
// oval, macacão vermelho, mochila azul de engenhocas e
// pistola de raios retrô, desenhado de cima pelo código
// que o dono mandou), o Ninja Yoru (skin de quem chega no
// Diamante, 2.900+: roupa preta, faixa azul com gema e
// katana nas costas) e a Dourada do Mestre. "dourado" é só a
// prévia da Dourada; na partida ela usa a base "soldado". O
// desenho vale em todos os modos e vai no snapshot online
// pro adversário ver quem tá do outro lado.
export type CharacterId =
  | "soldado"
  | "soldado-verde"
  | "gato-preto"
  | "gata-branca"
  | "panda"
  | "raposa"
  | "robo"
  | "bebe-stive"
  | "cao-brian"
  | "alien"
  | "tung-tung"
  | "homer"
  | "peter"
  | "rei-julien"
  | "pinguim"
  | "bob-esponja"
  | "pica-pau"
  | "bart"
  | "lisa"
  | "marge"
  | "kick"
  | "mike"
  | "coragem"
  | "patolino"
  | "tom"
  | "jerry"
  | "gato-botas"
  | "soldado-humano"
  | "ninja"
  | "dourado";
export const CHARACTER_IDS: CharacterId[] = [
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
  "kick",
  "coragem",
  "soldado-humano",
  "ninja",
  "dourado",
];
// emojis pra se comunicar com o adversário na partida ONLINE
// (contra jogador real e contra o Bot da busca ranqueada):
// toca no botão de emoji, escolhe um e ele
// aparece numa bolhinha em cima do personagem, pros dois verem
// — e cada emoji tem seu som, pros dois ouvirem: 😡 raiva
// (rosnado), 😎 voz falando "farmei aura", 😭 chorando e
// 🤣 rindo (ver sEmoji)
export const MATCH_EMOJIS = ["😡", "😎", "😭", "🤣"] as const;
export type MatchEmoji = (typeof MATCH_EMOJIS)[number];
export function isMatchEmoji(v: unknown): v is MatchEmoji {
  return v === "😡" || v === "😎" || v === "😭" || v === "🤣";
}
export function isCharacterId(v: unknown): v is CharacterId {
  return (
    v === "soldado" ||
    v === "soldado-verde" ||
    v === "gato-preto" ||
    v === "gata-branca" ||
    v === "panda" ||
    v === "raposa" ||
    v === "robo" ||
    v === "bebe-stive" ||
    v === "cao-brian" ||
    v === "alien" ||
    v === "tung-tung" ||
    v === "homer" ||
    v === "peter" ||
    v === "rei-julien" ||
    v === "pinguim" ||
    v === "bob-esponja" ||
    v === "pica-pau" ||
    v === "bart" ||
    v === "lisa" ||
    v === "marge" ||
    v === "kick" ||
    v === "mike" ||
    v === "coragem" ||
    v === "patolino" ||
    v === "tom" ||
    v === "jerry" ||
    v === "gato-botas" ||
    v === "soldado-humano" ||
    v === "ninja" ||
    v === "dourado"
  );
}
// Personagens de sprite no jogo (Alien, Tung Tung, Homer,
// Peter, Kick e Coragem, junto do Cão Brian
// e do Bebê Stive; Pinguim, Bob Esponja, Pica-Pau, Bart,
// Lisa e Marge saíram na b20270101-44, Mike, Patolino,
// Gato de Botas, Tom e Jerry na b20270101-45 e o Rei
// Julien na b20270101-51): personagem
// removido salvo,
// sorteado ou vindo de celular antigo cai pro fallback.
// O id antigo continua no tipo/enum só pra conta e
// celular antigo não quebrarem — nunca desenha
function keptCharacter(
  value: CharacterId | undefined,
  fallback: "cao-brian" | "bebe-stive",
): CharacterId {
  return value && value in SPRITE_GEOMETRY ? value : fallback;
}
// "skin" guardada no perfil/snapshot: na tela Personagens os
// visuais são os animais (vão no desenho, CharacterId) e a Dourada
// do Mestre (só libera com 3.500+ pontos, igual ao prêmio;
// equipada, troca o visual pro Soldado Dourado). Neon, Fogo,
// Gelo e Sombria eram as auras da lista antiga: continuam no
// tipo só pra celular antigo não quebrar e a aura dele ainda
// desenhar na partida.
export type SkinId =
  | "padrao"
  | "neon"
  | "fogo"
  | "gelo"
  | "sombria"
  | "dourada";
export const SKIN_IDS: SkinId[] = [
  "padrao",
  "neon",
  "fogo",
  "gelo",
  "sombria",
  "dourada",
];
export function isSkinId(v: unknown): v is SkinId {
  return (
    v === "padrao" ||
    v === "neon" ||
    v === "fogo" ||
    v === "gelo" ||
    v === "sombria" ||
    v === "dourada"
  );
}
// efeito de cada skin na partida: aura pulsante atrás do
// personagem, aro brilhando e faíscas girando ao redor
// (Padrão não tem efeito nenhum)
export const SKIN_FX: Record<
  SkinId,
  { glow: string; ring: string; spark: string } | null
> = {
  padrao: null,
  neon: { glow: "rgba(34,211,238,.55)", ring: "#22d3ee", spark: "#f0abfc" },
  fogo: { glow: "rgba(249,115,22,.55)", ring: "#fb923c", spark: "#fde68a" },
  gelo: { glow: "rgba(125,211,252,.55)", ring: "#7dd3fc", spark: "#ffffff" },
  sombria: { glow: "rgba(168,85,247,.55)", ring: "#a855f7", spark: "#e9d5ff" },
  dourada: { glow: "rgba(250,204,21,.6)", ring: "#facc15", spark: "#fff7d6" },
};
// prêmio de patente visível na partida: 0 = nenhum, 1 = Diamante
// (arma azul brilhante), 2 = Mestre (personagem dourado com coroa
// + arma dourada). Vale enquanto estiver na patente ou acima.
export type RewardTier = 0 | 1 | 2;
// quatro arenas: a base no deserto (no lugar da antiga Arena
// Neon, a pedido do dono com imagem de referência: metade
// deserto e metade asfalto, heliponto com H no centro,
// caminhão militar atravessado, sacos de areia, caixas
// verdes, pneus, tendas, tambores e ruínas nos cantos), o
// ferro-velho (carcaças de carros velhos), o pós-apocalipse
// (cidade destruída: prédios quebrados, escombros e carros
// queimados) e o porto pirata (v208, no lugar do faroeste a
// pedido do dono: navio atravessado no centro, plataformas
// de madeira, canhões, barris e caixotes como cobertura,
// azul/dourado). O id interno da base continua "classica"
// (o mesmo da arena antiga): sala salva, ajuste salvo no
// perfil e servidor na versão anterior caem nela sem quebrar
// nada nem perder a escolha.
export type ArenaId = "classica" | "ferro-velho" | "pos-apocalipse" | "porto-pirata";
// id antigo da arena que saiu: sala salva, ajuste salvo no
// perfil ou servidor ainda na versão anterior mandando
// "faroeste" cai na Porto Pirata, que ocupou o lugar dela na
// roda — ninguém perde a escolha nem cai numa arena quebrada
export function normalizeArenaId(value: unknown): ArenaId {
  if (value === "faroeste" || value === "porto-pirata") return "porto-pirata";
  if (value === "ferro-velho" || value === "pos-apocalipse") return value;
  return "classica";
}
// A arena MUDA A CADA RODADA, rodando pelas 4: a escolhida no menu
// (ou a de quem criou a sala / de quem esperava na busca) é a da
// rodada 1, a rodada 2 é a próxima da lista, a 3 a seguinte, a 4 a
// última — nas 4 primeiras rodadas, uma arena diferente em cada.
// Se a partida passar da 4ª (primeiro a 4 pode ir até a 7ª), a
// roda continua do começo, nunca repetindo a arena da rodada
// anterior. Vale em todos os modos: Contra Bot, X1 Local, sala por
// código e busca online (no online o servidor manda a arena da
// rodada no sync, calculada do mesmo jeito, pros dois celulares
// caírem sempre na mesma arena).
export const ARENA_ROTATION: ArenaId[] = [
  "classica",
  "ferro-velho",
  "pos-apocalipse",
  "porto-pirata",
];
export const ARENA_NAME: Record<ArenaId, string> = {
  classica: "Base no Deserto",
  "ferro-velho": "Ferro-Velho",
  "pos-apocalipse": "Pós-Apocalipse",
  "porto-pirata": "Porto Pirata",
};
export function arenaForRound(start: ArenaId, round: number): ArenaId {
  const i = ARENA_ROTATION.indexOf(normalizeArenaId(start));
  const at = (i < 0 ? 0 : i) + Math.max(1, Math.floor(round) || 1) - 1;
  return ARENA_ROTATION[at % ARENA_ROTATION.length] ?? "classica";
}
// níveis do bot: fácil, normal e difícil — sem meio-termo
// (pedido do dono: no Ouro da ranqueada o bot vem no fácil de
// verdade, igual ao Bronze e à Prata)
export type Difficulty = "facil" | "normal" | "dificil";
export type Phase = "menu" | "waiting" | "countdown" | "play" | "roundEnd" | "matchEnd";

export interface Snapshot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  aim: number;
  hp: number;
  dead: boolean;
  firing: boolean;
  locked: boolean;
  // vida do escudo em 0..40 (40 = cheio, 0 = desligado/quebrado).
  // Celular com a versão antiga lê como "segundos restantes x10" e,
  // com o snapshot renovando toda hora, o escudo dele fica até virar 0.
  shield: number;
  // versão antiga do jogo ainda manda gelo; ignorado, só não quebra
  gelo?: number;
  // granadas restantes no round (3 por round): vai no
  // snapshot pro adversário saber quantas tu ainda tem;
  // celular antigo não manda e entra o padrão
  grenades?: number;
  kits: number;
  weapon: WeaponId;
  // prêmio de patente do dono do snapshot (0/1/2), pro adversário
  // ver a arma azul do Diamante / o dourado com coroa do Mestre
  reward?: number;
  // skin escolhida pelo dono do snapshot, pro adversário ver
  // o gatinho/panda/dourada dele na partida
  character?: CharacterId;
  // Dourada do Mestre equipada pelo dono do snapshot, pro
  // adversário ver a aura dela também; celular antigo não
  // manda e entra sem aura
  skin?: SkinId;
}

// Eventos da partida online, cada um com os campos próprios
// dele — o mesmo formato tipado que o servidor aceita, limpa
// e devolve pro rival. Nada de dado livre/genérico.
export interface NetBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  homing: boolean;
  home: number;
  speed: number;
  dmg: number;
  wdmg: number;
}
// `at` é a hora do servidor em que ele recebeu o evento (só
// vem no evento que volta do servidor): com ela o jogo adianta
// a bala/granada do rival pelo tempo que ela levou na rede, em
// vez de ela nascer atrasada na boca da arma dele
export type NetEvent =
  | { type: "shot"; at?: number; data: { bullets: NetBullet[] } }
  | {
      type: "grenade";
      at?: number;
      data: { x: number; y: number; tx: number; ty: number; dur: number };
    }
  | {
      type: "wallHit";
      at?: number;
      data: { kind: "brick"; id: number; dmg: number; x: number; y: number };
    }
  | { type: "shield"; at?: number; data: { hp: number } }
  | { type: "emoji"; at?: number; data: { emoji: MatchEmoji } }
  | { type: "shieldOff"; at?: number; data: Record<string, never> }
  | { type: "shieldBreak"; at?: number; data: Record<string, never> }
  | { type: "nextRound"; at?: number; data: Record<string, never> }
  | { type: "rematch"; at?: number; data: Record<string, never> }
  | { type: "death"; at?: number; data: Record<string, never> };

export interface RoomStateIn {
  phase: Phase;
  round: number;
  score0: number;
  score1: number;
  phaseAt: number;
  serverNow: number;
  winner: number | null;
}

interface Obstacle {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  type?: "brick" | "sand" | "concrete" | "car" | "tires" | "ruin" | "rubble" | "ship" | "platform" | "cannon" | "crate" | "barrel" | "truck" | "post" | "barricade" | "cluster" | "tent" | "checkpoint" | "corner";
  // carro velho: cor da pintura, frente virada e se é a van do centro.
  // Base no Deserto: paint guarda o espelho da peça (bit 1 = espelho
  // horizontal, bit 2 = espelho vertical) pras peças dos quatro
  // cantos olharem pro centro igual na imagem de referência
  paint?: number;
  flip?: boolean;
  van?: boolean;
  // peça girada (barricada diagonal da Base no Deserto): o desenho
  // gira junto e a colisão/tiro/visão/bot giram o ponto pro
  // quadro da peça (ver obstacleLocal) — o que se vê é o que
  // bloqueia, sem canto invisível travando a passagem
  rot?: number;
  hp: number;
  maxHp: number;
  dead: boolean;
}

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  owner: number;
  life: number;
  homing: boolean;
  home: number;
  speed: number;
  dmg: number;
  wdmg: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  t: number;
  color: string;
  r: number;
  // desenho/física da partícula (v188, realismo leve):
  // spark = faísca em risquinho, dust = poeira macia que
  // cresce e sobe, smoke = fumaça cinza, debris = pedacinho
  // sólido (lasca, cápsula, entulho). Sem kind = debris.
  kind?: "spark" | "dust" | "smoke" | "debris";
}

interface Floater {
  x: number;
  y: number;
  t: number;
  dur?: number;
  text: string;
  color: string;
  // número de dano: maior, com contorno e um pulinho ao nascer
  big?: boolean;
}

interface Player {
  slot: number;
  // time no modo Duo (0 azul, 1 vermelho); nos modos x1, me=0/opp=1
  team: 0 | 1;
  // nome do bot no modo Duo (parceiro e rivais), pra mostrar na cabeça
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  score: number;
  angle: number;
  aim: number;
  locked: boolean;
  // tempo de graça da mira grudenta: atirando, ela não solta na
  // hora se o adversário passar um instante atrás da beirada de
  // uma cobertura (senão o tiro sai na direção do movimento)
  lockGrace: number;
  cool: number;
  flash: number;
  dead: boolean;
  keyFire: boolean;
  // escudo (parede curvada sempre virada pro adversário, com vida
  // própria): ligado ou não, pra onde a parede tá virada (acompanha
  // o adversário sozinha, não segue a mira), vida restante (tiro do
  // adversário destrói; desligado recarrega aos poucos depois de
  // uma pausa), há quanto tempo ligou (animação de nascer), flash do
  // botão, flash ao bloquear e as ondulações dos impactos recentes
  // (ângulo no aro + idade). Atirar cancela; apertar o botão de novo
  // religa com a vida que sobrou — quebrou de vez, só religa depois
  // de recarregar um pouco.
  shieldOn: boolean;
  shieldAngle: number;
  shieldHp: number;
  shieldRegenT: number;
  shieldAge: number;
  shieldFlash: number;
  shieldHit: number;
  shieldRipples: { a: number; t: number }[];
  // direção do último dano tomado (pro arco vermelho do impacto)
  hitAngle: number;
  kits: number;
  kitCool: number;
  kitFlash: number;
  // granadas do round (3 por round, botão próprio): arremesso
  // preciso mirado no adversário, com marcador de onde cai
  grenades: number;
  grenadeCool: number;
  grenadeFlash: number;
  color: string;
  dark: string;
  joy: { active: boolean; id: number | null; ox: number; oy: number; dx: number; dy: number };
  firing: boolean;
  fireId: number | null;
  weapon: WeaponId;
  muzzle: number;
  reward: RewardTier;
  character: CharacterId;
  // Dourada do Mestre equipada: aura/aro/faíscas douradas,
  // sem mudar vida, arma nem escudo
  skin: SkinId;
  // emoji mandado na partida online e quanto tempo falta pra
  // bolhinha sumir (só no online)
  emoji: string;
  emojiT: number;
  // corrida do vídeo de referência (b20270101-1): fase do
  // passo acumulada pela distância andada (o pé apoia sem
  // deslizar no chão) e mistura 0..1 parado->correndo pra
  // animação entrar e sair suave, sem tranco
  runPhase: number;
  runBlend: number;
  // vista do Bebê Stive/Cão Brian em pé (b20270101-6,
  // dono pediu "lado frente e costa" igual ao vídeo dele
  // virando de direção correndo): correndo de lado mostra
  // o perfil, correndo pra baixo (pra quem vê) mostra a
  // frente e correndo pra cima (de costas pra quem vê)
  // mostra as costas. Parado mantém a última vista, pra
  // não virar sozinho só mirando; na diagonal mantém a
  // vista anterior até a direção ficar clara (sem piscar)
  uprightView: "side" | "front" | "back";
  ai: {
    tx: number; ty: number; strafe: number; strafeT: number; strafeOn: boolean;
    losT: number; phaseT: number; firingPhase: boolean; err: number;
    shieldThink: number; shieldHold: number; kitT: number; grenadeT: number; mode: string; coverT: number;
    // posição ATUAL do adversário: pra NAVEGAÇÃO o bot tem a
    // mesma visão de cima da arena inteira que o jogador (pedido
    // do dono, 2026-12-27: "ele deve ter a mesma visão por cima
    // igual eu"), então seenX/seenY acompanham o adversário o
    // tempo todo e a rota mira sempre nele. O combate continua
    // justo: atirar/mirar grudado exige linha de tiro livre.
    // O erro de mira anda até errGoal e re-sorteia de tempos em
    // tempos (errT); strafeOn é o sorteio chanceStrafe da
    // decisão atual; decisão de cobertura tem espera própria
    // (coverRollT) pra chance ser por decisão, não por frame.
    // coverX/coverY é o ponto atrás da cobertura pra onde ele
    // tá recuando, coverAge há quanto tempo ele tá nela e
    // coverEmergency se entrou por escudo quebrado/vida baixa.
    seenX: number; seenY: number;
    errGoal: number; errT: number; coverRollT: number;
    coverX: number; coverY: number; coverAge: number; coverEmergency: boolean;
    // navegação A*: a rota guardada (path/pathCells, passo
    // atual pathI, destino pathGoalX/Y, tx/ty é o próximo
    // ponto dela), recalculada a cada ~0,4s ou quando o
    // destino anda; anti-travamento: âncora stuckX/Y da janela
    // de 0,7s, fuga escapeT na direção escapeX/Y, disco de
    // custo avoidX/Y/avoidR por avoidT pra forçar outra
    // abertura, e flankX/Y/flankT como destino intermediário
    // (abertura central/lateral) se travar de novo
    path: { x: number; y: number }[]; pathCells: number[]; pathI: number;
    pathGoalX: number; pathGoalY: number; repathT: number;
    stuckX: number; stuckY: number; stuckWinT: number; stuckCount: number;
    escapeT: number; escapeX: number; escapeY: number;
    avoidX: number; avoidY: number; avoidR: number; avoidT: number;
    flankX: number; flankY: number; flankT: number; flankCoolT: number;
  };
}

export const AW = 720;
export const AH = 1280;
const WIN_SCORE = 4; // partida é primeiro a 4 rodadas
// faixa reservada no topo só pra barrinha de
// nomes/placar/vidas: a arena encolhe pra nunca entrar nela, então
// "VOCÊ × ROBÔ" não fica mais por cima da área de jogo
const HUD_SPACE = 62;
// b20270102-1 (dono aprovou a prévia: "Deixa desse jeito
// mais não muda o estilo dos botões" e depois "Coloca
// mais pra cima a arena"): nos modos de um jogador
// (Contra Bot, Duo e online) a arena sobe e encosta
// logo abaixo da barrinha do placar, menor no meio da
// tela, e a faixa de baixo fica só pros botões —
// joystick, tiro, cura e granada fora da arena, sem
// mudar estilo, tamanho nem posição de botão nenhum.
// Ao redor da arena não é mais escuro (dono: "o escuro
// atrapalha ainda"): fica o chão claro do tema de cada
// arena (areia na Base no Deserto), igual à prévia sem
// escuro que ele aprovou. X1 Local continua como tava
// (dois conjuntos de botões, um em cada ponta) e o modo
// expandido do botão ⛶ continua esticando a arena
// quando o dono aperta.
// b20270102-2 (dono viu a -1 no celular e disse "Ficou
// muito pequeno", mandando a foto de referência de novo:
// "Assim"): a arena fica LARGA igual à foto — quase de
// borda a borda (6px de respiro de cada lado), encostada
// logo abaixo do placar e terminando a ~76% da altura da
// tela, com os botões todos embaixo dela, fora da arena,
// sobre o chão claro do tema (areia clara na Base no
// Deserto). Pra caber na faixa de baixo sem entrar na
// arena, o conjunto padrão de botões encolhe junto em
// tela mais baixa (mesmo estilo, mesmos ícones/rótulos e
// mesma arrumação da foto — só o tamanho acompanha a
// faixa). X1 Local e expandido como tavam.
const ARENA_TOP = HUD_SPACE + 2;
const ARENA_BOTTOM_FRAC = 0.76;
// pontos pegando fogo no pós-apocalipse (carros queimados e
// escombros): brilho tremulando, fumaça subindo e brasas voando,
// desenhados por cima da camada estática sem custar quase nada
const APOC_FIRES: [number, number][] = [
  [105, 520], [AW - 105, AH - 520], [AW - 105, 520], [105, AH - 520],
  [255, 448], [AW - 255, AH - 448],
];

const WEAPONS: Record<
  WeaponId,
  {
    cool: number; dmg: number; wdmg: number; speed: number;
    pellets: number; spread: number; life: number; muzzle: number;
    // distância que o robô prefere manter e alcance dele com a arma
    botPref: number; botRange: number;
    // tom do som do tiro (1 = som da AK do dono, sem mudar)
    soundRate: number;
  }
> = {
  fuzil: { cool: 0.12, dmg: 7, wdmg: 12, speed: 1200, pellets: 1, spread: 0, life: 1.8, muzzle: 46, botPref: 540, botRange: 1150, soundRate: 1 },
  // escopeta: alcance de ~580 — o robô mantém ~540 de distância
  // atirando de fuzil, e com o alcance antigo (~450) os bagos
  // morriam antes de chegar nele: o robô não tomava dano nenhum
  // de escopeta. De longe o espalhamento já deixa o dano fraco;
  // de perto continua devastadora.
  escopeta: { cool: 0.85, dmg: 8, wdmg: 7, speed: 1000, pellets: 7, spread: 0.26, life: 0.58, muzzle: 40, botPref: 245, botRange: 430, soundRate: 1 },
  // P40: rajada firme e controlada, dano médio, boa de média distância
  p40: { cool: 0.1, dmg: 5, wdmg: 9, speed: 1150, pellets: 1, spread: 0.035, life: 1.5, muzzle: 43, botPref: 430, botRange: 950, soundRate: 1.15 },
  // MP5: a mais rápida e precisa das submetralhadoras
  mp5: { cool: 0.085, dmg: 5, wdmg: 10, speed: 1250, pellets: 1, spread: 0.02, life: 1.6, muzzle: 43, botPref: 460, botRange: 1000, soundRate: 1.25 },
  // P90: spray veloz de perto, espalha mais e perde de longe
  p90: { cool: 0.065, dmg: 4, wdmg: 8, speed: 1200, pellets: 1, spread: 0.055, life: 1.35, muzzle: 41, botPref: 370, botRange: 850, soundRate: 1.35 },
  // Thompson: tiro pesado, dano alto por bala, cadência mais lenta
  thompson: { cool: 0.11, dmg: 7, wdmg: 11, speed: 1100, pellets: 1, spread: 0.045, life: 1.45, muzzle: 45, botPref: 410, botRange: 900, soundRate: 0.9 },
};

// Perfil dos bots do jeito que o dono passou (2026-12-27): a
// mesma IA lê esses valores em todo nível — tempoReacao =
// segundos pra reagir ao ver o jogador (só atira/escuda depois
// disso); erroMiraGraus = margem de erro da mira em graus (o
// erro sorteia dentro dela e muda durante a rajada);
// preverMovimento = mira onde o jogador vai estar quando a bala
// chegar (só o difícil); cadenciaTiro = segundos sem atirar
// entre uma rajada e outra; chanceStrafe/chanceUsarEscudo/
// chanceUsarGranada = chance por decisão (não por frame);
// vidaParaCurar = fração da vida em que ele lembra do kit;
// buscaCoberturaParaCurar = se protege atrás de cobertura antes
// de curar (o fácil cura exposto mesmo); recuaSemEscudo = com o
// escudo quebrado/recarregando, recua e procura cobertura em vez
// de ficar trocando tiro exposto. chanceUsarCobertura vem da
// tabela anterior do dono e continua valendo junto do perfil
// novo. Não há limite de distância de visão: pra navegação o
// bot enxerga a arena inteira de cima igual ao jogador e a
// rota A* mira sempre na posição atual dele; pra atirar ele
// precisa de linha de tiro livre (e do tempoReacao do nível).
const PERFIL_BOT = {
  // v213 (pedido do dono: Bronze/Prata/Ouro no fácil, mas
  // "nem tão fácil nem tão difícil, não deixa muito bobo que
  // fica chato") e v228 (print do dono parado na frente dele:
  // "no fácil quando eu tô aqui o bot não acerta os tiros" +
  // "bot fácil mais inteligente e rápido, sem apelar" — só o
  // fácil muda, normal e difícil intactos): reação, mira,
  // cadência e chances sobem de novo, mas cada número continua
  // abaixo do normal (reação 0,5s, erro 8°, pausa 0,65s,
  // chances 0,4–0,6) e ele segue ingênuo no que importa: não
  // prevê movimento, cura exposto e não recua sem escudo. Com
  // erro de 10,5° (era 14°) quem fica parado exposto na frente
  // dele apanha de verdade, sem virar meio-termo. Dano e vida
  // iguais em todos os níveis, como sempre.
  facil: {
    tempoReacao: 0.6,
    erroMiraGraus: 10.5,
    preverMovimento: false,
    cadenciaTiro: 0.72, // segundos entre rajadas/tiros
    chanceStrafe: 0.5,
    chanceUsarEscudo: 0.5,
    chanceUsarGranada: 0.33,
    vidaParaCurar: 0.38, // 38%
    buscaCoberturaParaCurar: false,
    recuaSemEscudo: false,
    chanceUsarCobertura: 0.42,
  },
  normal: {
    tempoReacao: 0.5,
    erroMiraGraus: 8,
    preverMovimento: false,
    cadenciaTiro: 0.65,
    chanceStrafe: 0.6,
    chanceUsarEscudo: 0.6,
    chanceUsarGranada: 0.4,
    vidaParaCurar: 0.45,
    buscaCoberturaParaCurar: true,
    recuaSemEscudo: true,
    chanceUsarCobertura: 0.5,
  },
  // v190 (pedido do dono: "deixa o nível difícil só um pouco
  // mais difícil que o normal, se não fica impossível ganhar"),
  // v191 ("tá muito apelação ainda, só mais um pouco") e v192
  // ("almenta um pouco, ficou muito fácil"): a v192 volta
  // metade do caminho entre a v191 e a v190, sem voltar pra
  // apelação — cada número continua só um pouco acima do
  // normal. Antes o salto era grande (reação 0,22s, erro 3°,
  // chances de 0,85–0,9) e o bot ficava apelão.
  // Fácil e normal não mudaram; dano e vida são os mesmos em
  // todos os níveis.
  dificil: {
    tempoReacao: 0.44,
    erroMiraGraus: 7,
    preverMovimento: true, // prevê só um pouco (ver DIFF)
    cadenciaTiro: 0.57,
    chanceStrafe: 0.68,
    chanceUsarEscudo: 0.68,
    chanceUsarGranada: 0.48,
    vidaParaCurar: 0.49,
    buscaCoberturaParaCurar: true,
    recuaSemEscudo: true,
    chanceUsarCobertura: 0.58,
  },
};

// O resto do comportamento (velocidade, duração da rajada,
// quanto a bala curva atrás do alvo — home — e ritmo de trocar
// de lado do strafe) acompanha o nível: o fácil anda
// devagar e troca de direção raramente; o difícil anda um
// pouco mais rápido que o normal e troca de lado um pouco
// mais seguido (v190: só um degrau acima do normal). O dano do tiro é cheio em todos os níveis (o
// mesmo do jogador): o que muda é o perfil acima.
const DIFF: Record<
  Difficulty,
  {
    speed: number; react: number; burst: number; pause: number; err: number;
    cover: number; lead: number;
    home: number; shield: number; strafe: number; strafeAmp: number;
    strafeChance: number; grenadeChance: number; healHp: number;
    coverHeal: boolean; retreatNoShield: boolean;
  }
> = {
  facil: {
    // v228: anda, desvia e curva a bala melhor que o fácil da
    // v213 (speed 0,72, burst 0,85, home 0,55, strafe
    // 1,65/0,55), ainda abaixo do normal (0,92 / 1,0 / 1,1 /
    // 1,1 / 0,8) em tudo — mais rápido e esperto, sem apelar
    speed: 0.82, burst: 0.92, home: 0.85, strafe: 1.35, strafeAmp: 0.68,
    react: PERFIL_BOT.facil.tempoReacao,
    err: (PERFIL_BOT.facil.erroMiraGraus * Math.PI) / 180,
    lead: PERFIL_BOT.facil.preverMovimento ? 0.95 : 0,
    pause: PERFIL_BOT.facil.cadenciaTiro,
    strafeChance: PERFIL_BOT.facil.chanceStrafe,
    shield: PERFIL_BOT.facil.chanceUsarEscudo,
    grenadeChance: PERFIL_BOT.facil.chanceUsarGranada,
    healHp: PERFIL_BOT.facil.vidaParaCurar * 100,
    coverHeal: PERFIL_BOT.facil.buscaCoberturaParaCurar,
    retreatNoShield: PERFIL_BOT.facil.recuaSemEscudo,
    cover: PERFIL_BOT.facil.chanceUsarCobertura,
  },
  normal: {
    speed: 0.92, burst: 1.0, home: 1.1, strafe: 1.1, strafeAmp: 0.8,
    react: PERFIL_BOT.normal.tempoReacao,
    err: (PERFIL_BOT.normal.erroMiraGraus * Math.PI) / 180,
    lead: PERFIL_BOT.normal.preverMovimento ? 0.95 : 0,
    pause: PERFIL_BOT.normal.cadenciaTiro,
    strafeChance: PERFIL_BOT.normal.chanceStrafe,
    shield: PERFIL_BOT.normal.chanceUsarEscudo,
    grenadeChance: PERFIL_BOT.normal.chanceUsarGranada,
    healHp: PERFIL_BOT.normal.vidaParaCurar * 100,
    coverHeal: PERFIL_BOT.normal.buscaCoberturaParaCurar,
    retreatNoShield: PERFIL_BOT.normal.recuaSemEscudo,
    cover: PERFIL_BOT.normal.chanceUsarCobertura,
  },
  dificil: {
    // só um pouco acima do normal (v192, metade do caminho
    // de volta da v191 pra v190): anda um pouco abaixo da
    // velocidade do jogador (antes era mais rápido que ele),
    // rajada um pouco maior que a do normal, bala curva um
    // pouco mais e troca de lado um pouco mais seguido que o
    // normal. A previsão de movimento é fraca (0,3 do caminho
    // da bala; já foi quase total, 0,4 na v190 e 0,15 na
    // v191): ele antecipa um pouco do desvio, sem grudar a
    // mira onde o jogador vai estar.
    speed: 0.96, burst: 1.08, home: 1.25, strafe: 0.95, strafeAmp: 0.82,
    react: PERFIL_BOT.dificil.tempoReacao,
    err: (PERFIL_BOT.dificil.erroMiraGraus * Math.PI) / 180,
    lead: PERFIL_BOT.dificil.preverMovimento ? 0.3 : 0,
    pause: PERFIL_BOT.dificil.cadenciaTiro,
    strafeChance: PERFIL_BOT.dificil.chanceStrafe,
    shield: PERFIL_BOT.dificil.chanceUsarEscudo,
    grenadeChance: PERFIL_BOT.dificil.chanceUsarGranada,
    healHp: PERFIL_BOT.dificil.vidaParaCurar * 100,
    coverHeal: PERFIL_BOT.dificil.buscaCoberturaParaCurar,
    retreatNoShield: PERFIL_BOT.dificil.recuaSemEscudo,
    cover: PERFIL_BOT.dificil.chanceUsarCobertura,
  },
};

// números da dificuldade com a força do robô aplicada: skill 1 não
// muda nada; skill menor deixa o robô mais lento pra reagir,
// com rajadas mais curtas, pausas maiores, mira pior, menos
// chances de strafe/escudo/granada/cobertura e kit
// lembrado mais tarde
function scaledDiff(difficulty: Difficulty, skill: number) {
  const d = DIFF[difficulty];
  if (skill >= 1) return d;
  const s = Math.max(0.3, skill);
  return {
    speed: d.speed * (0.55 + 0.45 * s),
    react: d.react / s,
    burst: d.burst * s,
    pause: d.pause / s,
    err: d.err * (2 - s),
    cover: d.cover * s,
    lead: d.lead * s,
    home: d.home * s,
    shield: d.shield * s,
    strafe: d.strafe / s,
    strafeAmp: d.strafeAmp,
    strafeChance: d.strafeChance * s,
    grenadeChance: d.grenadeChance * s,
    healHp: d.healHp * (0.55 + 0.45 * s),
    coverHeal: d.coverHeal,
    retreatNoShield: d.retreatNoShield,
  };
}

// velocidade que a mira (e o corpo desenhado nela) gira até o alvo:
// rápida, mas sem estalo — o soldado nunca vira de repente sozinho
const AIM_TURN = 18; // rad/s
// 8 direções da grade de navegação do bot (pares dc,dr)
const NAV_DIRS = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, 1, -1, -1, 1, -1, -1];

function dist(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return Math.sqrt(dx * dx + dy * dy);
}
function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

// aleatório com semente (mulberry32): detalhe desenhado igual em todo
// frame e nos dois celulares, sem piscar
function seededRand(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- áudio (mesmos sons do jogo original) ----------
let AC: AudioContext | null = null;
let master: DynamicsCompressorNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let shotBuf: AudioBuffer | null = null;
let shotLoading = false;
let shotLastTry = 0;
let gruntBuf: AudioBuffer | null = null;
let gruntLoading = false;
let gruntLastTry = 0;
let auraBuf: AudioBuffer | null = null;
let auraLoading = false;
let auraLastTry = 0;
let auraSource: AudioBufferSourceNode | null = null;

// gemido de dano: só o "uuu" do segundo gemido (o masculino)
// do vídeo que o dono mandou, recortado em
// assets/grunt-male.mp3. Toca pelo WebAudio (buffer decodificado,
// igual ao som do tiro), NÃO por elemento <audio>: elemento que
// nunca tocou dentro de um toque tem o play() bloqueado pelo
// celular quando o dano acontece no meio da partida (sem toque
// na hora) — era isso que tinha calado o gemido nas partidas,
// o mesmo bloqueio que já tinha calado a música da partida na
// Ranqueada. Buffer no AudioContext já destravado pelos toques
// toca na hora, em qualquer modo.
function loadGrunt() {
  if (!AC || gruntBuf || gruntLoading) return;
  const now = performance.now();
  if (now - gruntLastTry < 5000) return;
  gruntLastTry = now;
  gruntLoading = true;
  fetch(musicSrc(gruntUrl as string))
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.arrayBuffer();
    })
    .then((ab) => {
      if (!AC) {
        gruntLoading = false;
        return;
      }
      AC.decodeAudioData(
        ab,
        (buf) => {
          gruntBuf = buf;
          gruntLoading = false;
        },
        () => {
          gruntLoading = false;
        },
      );
    })
    .catch(() => {
      gruntLoading = false;
    });
}

// voz do emoji 😎 falando "farmei aura" (assets/farmei-aura.mp3,
// gravada pro jogo): mesmo esquema do gemido — buffer no
// WebAudio, pra tocar também no celular do adversário, onde o
// emoji chega sem toque nenhum na hora
function loadAura() {
  if (!AC || auraBuf || auraLoading) return;
  const now = performance.now();
  if (now - auraLastTry < 5000) return;
  auraLastTry = now;
  auraLoading = true;
  fetch(musicSrc(auraUrl as string))
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.arrayBuffer();
    })
    .then((ab) => {
      if (!AC) {
        auraLoading = false;
        return;
      }
      AC.decodeAudioData(
        ab,
        (buf) => {
          auraBuf = buf;
          auraLoading = false;
        },
        () => {
          auraLoading = false;
        },
      );
    })
    .catch(() => {
      auraLoading = false;
    });
}

// som de tiro da AK-47 que o dono mandou (assets/shot.mp3, o
// mesmo sample de sempre): buffer no WebAudio igual ao gemido,
// buscado como arquivo do próprio jogo — sem base64 embutido no
// código, o pacote de publicação fica menor
function loadShot() {
  if (!AC || shotBuf || shotLoading) return;
  const now = performance.now();
  if (now - shotLastTry < 5000) return;
  shotLastTry = now;
  shotLoading = true;
  fetch(musicSrc(shotUrl as string))
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.arrayBuffer();
    })
    .then((ab) => {
      if (!AC) {
        shotLoading = false;
        return;
      }
      AC.decodeAudioData(
        ab,
        (buf) => {
          shotBuf = buf;
          shotLoading = false;
        },
        () => {
          shotLoading = false;
        },
      );
    })
    .catch(() => {
      shotLoading = false;
    });
}

export function unlockAudio(fromGesture = true) {
  // toque na tela também libera a música do menu (autoplay bloqueado):
  // o play() sai síncrono dentro do gesto, que é o que o celular exige.
  // Sem gesto (abertura do jogo, retries, voltar pro app) tenta o
  // autoplay audível do mesmo jeito — onde o aparelho permite, a
  // música já começa sozinha ao entrar, sem tocar em nada.
  if (musicWanted === "menu") {
    playMenuMusic(fromGesture);
    // o mesmo toque destrava o elemento da música da partida:
    // na Ranqueada BR a partida começa sozinha depois da busca
    // (sem toque na hora), e elemento que nunca tocou dentro de
    // um gesto é bloqueado pelo celular nessa hora
    if (fromGesture) primeMatchMusic();
  } else if (musicWanted === "match") playMatchMusic(fromGesture);
  if (!AC) {
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      AC = new Ctor();
      master = AC.createDynamicsCompressor();
      master.threshold.value = -14;
      master.knee.value = 24;
      master.ratio.value = 8;
      master.attack.value = 0.002;
      master.release.value = 0.12;
      master.connect(AC.destination);
      noiseBuf = AC.createBuffer(1, Math.floor(AC.sampleRate * 0.4), AC.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // quando o som liberar (autoplay permitido ou primeiro toque),
      // a trilha pedida pela tela começa na hora
      AC.onstatechange = () => {
        if (AC && AC.state === "running") kickMusic();
      };
      loadShot();
      loadGrunt();
      loadAura();
    } catch {
      AC = null;
    }
  }
  if (!AC) return;
  loadShot();
  loadGrunt();
  loadAura();
  if (AC.state !== "running") {
    // buffer mudo de 1 amostra dentro do toque: alguns celulares só
    // destravam o áudio quando um som é disparado no gesto
    try {
      const src = AC.createBufferSource();
      src.buffer = AC.createBuffer(1, 1, AC.sampleRate);
      src.connect(AC.destination);
      src.start(0);
    } catch {
      /* ok */
    }
    // o resume é assíncrono: quando liberar de verdade, kickMusic
    // garante que a trilha pedida (menu/partida) esteja tocando
    void AC.resume()
      .then(() => kickMusic())
      .catch(() => {});
  } else {
    kickMusic();
  }
}

function beep(freq: number, dur: number, type: OscillatorType, vol: number, slide?: number) {
  if (!AC) return;
  const o = AC.createOscillator();
  const g = AC.createGain();
  const t = AC.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(master ?? AC.destination);
  o.start(t);
  o.stop(t + dur);
}

// ---------- música: menu + ação na partida ----------
// No menu toca a música que o dono do jogo mandou (arquivo
// assets/menu-music.mp3), em loop e sem botão: tenta começar
// sozinha ao entrar e, onde o celular bloqueia som sem toque,
// começa no toque de abrir o perfil ou no primeiro toque no
// menu. Na partida entra a outra música que o dono mandou
// (assets/match-music.mp3), em loop, mais baixinha e abaixando
// sozinha quando sai tiro/explosão pra nunca atrapalhar os sons
// do jogo. Nas Configurações dá pra desligar a música (menu e
// partida); os sons do jogo continuam.
export type MusicTrack = "menu" | "match";

// música do menu (arquivo do dono): elemento de áudio em loop,
// pausando quando sai do menu ou o jogo vai pra segundo plano e
// retomando de onde parou ao voltar. SEM botão de música.
//
// Como ela começa: ao abrir o jogo o elemento já carrega o
// arquivo (preload na tela de carregamento) e, assim que o menu
// aparece, tenta tocar AUDÍVEL sozinha. Onde o aparelho permite
// autoplay com som, começa ao entrar, sem tocar em nada. Onde o
// Android bloqueia som antes de qualquer toque na página (regra
// do sistema, nenhum site fura), o primeiro toque natural já
// libera: entrar no perfil com o nome de jogador, tocar num modo,
// numa arena, nas Configurações — qualquer toque no menu chama
// playMenuMusic síncrono dentro do gesto.
//
// O que NÃO fazemos mais (era o bug de "a música não toca"):
// tocar mudo pra "bufferizar" e desmutar depois. No Chrome do
// Android, elemento que começou mudo pode ser pausado ao
// desmutar, e a tentativa recusada de autoplay remutava o
// elemento mesmo depois de o toque do jogador já ter liberado
// o som — a música ficava tocando muda pra sempre. Agora o
// elemento nunca fica mudo: ou toca com som, ou fica pausado
// esperando o toque, e nenhuma tentativa recusada mexe no
// volume/mudo de uma tentativa mais nova (contador de geração).
// As músicas do dono não vão mais embutidas no pacote do jogo
// (eram 7,1 MB dos 9,6 MB e travavam a sincronização do link
// público): os arquivos exatos moram no servidor do jogo e a
// tela pede as URLs na abertura (getMusicUrls), entregando aqui
// via setMusicUrls. Sem URL ainda, o elemento espera sem tocar;
// quando a URL chega, carrega e toca se a tela já pediu.
let menuMusicUrl: string | null = null;
let matchMusicUrl: string | null = null;
export function setMusicUrls(menuUrl: string | null, matchUrl: string | null) {
  if (menuUrl && menuUrl !== menuMusicUrl) {
    menuMusicUrl = menuUrl;
    menuMusicReloaded = false;
    if (menuAudio) {
      menuAudio.src = menuUrl;
      menuAudio.load();
      if (musicWanted === "menu") playMenuMusic(false);
    }
  }
  if (matchUrl && matchUrl !== matchMusicUrl) {
    matchMusicUrl = matchUrl;
    matchMusicReloaded = false;
    if (matchAudio) {
      matchAudio.src = matchUrl;
      matchAudio.load();
      if (musicWanted === "match") playMatchMusic(false);
    }
  }
}

const MENU_MUSIC_VOL = 0.9;
let menuAudio: HTMLAudioElement | null = null;
// true depois que o som audível foi aceito uma vez: daí em diante
// as retomadas (voltar pro menu/app) tocam com som direto
let menuMusicUnlocked = false;
let menuMusicRetryTimer: number | null = null;
let menuMusicRetryCount = 0;
// geração da tentativa de play mais recente: a recusa de uma
// tentativa antiga nunca pode calar uma tentativa mais nova
let menuMusicPlaySeq = 0;
let menuMusicReloaded = false;

function menuMusicAudible(): boolean {
  return (
    !!menuAudio &&
    !menuAudio.paused &&
    !menuAudio.muted &&
    menuAudio.volume > 0 &&
    menuAudio.readyState >= 2
  );
}

// URL do arquivo resolvida a partir do script do jogo (que fica
// na mesma pasta assets/ da música), não da página: assim toca
// igual abrindo dentro da Muse ou pelo link público, com ou sem
// barra no fim do endereço.
function musicSrc(raw: string): string {
  try {
    return new URL(raw.replace(/^\.\/assets\//, "./"), import.meta.url).href;
  } catch {
    return raw;
  }
}

function ensureMenuAudio(): HTMLAudioElement {
  if (!menuAudio) {
    menuAudio = new Audio();
    if (menuMusicUrl) menuAudio.src = menuMusicUrl;
    menuAudio.loop = true;
    menuAudio.preload = "auto";
    menuAudio.muted = false;
    menuAudio.volume = MENU_MUSIC_VOL;
    menuAudio.setAttribute("playsinline", "");
    menuAudio.setAttribute("aria-hidden", "true");
    // preso no DOM (invisível): alguns WebViews do Android só
    // carregam/tocam mídia que está na página
    menuAudio.style.cssText =
      "position:fixed;width:0;height:0;opacity:0;pointer-events:none";
    document.body.appendChild(menuAudio);
    // arquivo pronto pra tocar: se o menu já pediu a música e ela
    // ainda não tá soando, tenta de novo na hora
    menuAudio.addEventListener("canplay", () => {
      if (musicWanted === "menu" && !menuMusicAudible()) playMenuMusic(false);
    });
    // erro de rede/decodificação: recarrega uma vez furando o
    // cache (arquivo velho/corrompido guardado no celular não
    // pode calar a música pra sempre)
    menuAudio.addEventListener("error", () => {
      if (!menuAudio || menuMusicReloaded) return;
      menuMusicReloaded = true;
      if (!menuMusicUrl) return;
      const src = menuMusicUrl;
      menuAudio.src = src + (src.includes("?") ? "&" : "?") + "retry=1";
      menuAudio.load();
      if (musicWanted === "menu") playMenuMusic(false);
    });
    menuAudio.load();
    document.addEventListener("visibilitychange", () => {
      if (!menuAudio) return;
      if (document.hidden) {
        if (!menuAudio.paused) menuAudio.pause();
      } else if (musicWanted === "menu") {
        playMenuMusic(false);
      }
    });
  }
  return menuAudio;
}

// Carrega a música já na tela de carregamento do jogo, só
// baixando o arquivo (sem tocar, nem mudo): quando o menu
// aparece, o play audível entra na hora, sem esperar baixar.
// Quem desligou a música nas Configurações não ouve nada: o
// menu nunca pede a trilha e o elemento fica pausado.
export function preloadMenuMusic() {
  const a = ensureMenuAudio();
  if (menuMusicUrl && a.readyState === 0 && !a.error) a.load();
}

function scheduleMenuMusicRetry() {
  if (menuMusicRetryTimer !== null || menuMusicUnlocked || menuMusicRetryCount >= 12)
    return;
  const delays = [400, 1000, 2200, 4500];
  const delay = delays[Math.min(menuMusicRetryCount, delays.length - 1)] ?? 4500;
  menuMusicRetryCount += 1;
  menuMusicRetryTimer = window.setTimeout(() => {
    menuMusicRetryTimer = null;
    if (musicWanted === "menu" && !document.hidden && !menuMusicAudible()) {
      playMenuMusic(false);
    }
  }, delay);
}

function playMenuMusic(fromGesture: boolean, attempt = 0) {
  if (document.hidden || musicWanted !== "menu" || !menuMusicUrl) return;
  const a = ensureMenuAudio();
  a.muted = false;
  a.volume = MENU_MUSIC_VOL;
  if (menuMusicAudible()) return; // já tocando com som: não mexe
  const seq = ++menuMusicPlaySeq;
  let p: Promise<void> | undefined;
  try {
    p = a.play();
  } catch {
    p = undefined;
  }
  if (!p) {
    menuMusicUnlocked = true;
    menuMusicRetryCount = 0;
    return;
  }
  p.then(() => {
    if (seq !== menuMusicPlaySeq) return;
    menuMusicUnlocked = true;
    menuMusicRetryCount = 0;
    a.muted = false;
    a.volume = MENU_MUSIC_VOL;
  }).catch(() => {
    // Tentativa recusada. Se uma tentativa mais nova já assumiu
    // (ex.: o toque de abrir o perfil liberou o som enquanto o
    // autoplay ainda tava pendente), esta recusa não mexe em
    // nada — era ela que remutava a música depois do toque.
    if (seq !== menuMusicPlaySeq || menuMusicAudible()) return;
    if (fromGesture && attempt < 3) {
      // toque recusado costuma ser AbortError (load/seek no meio
      // do play): tenta de novo rapidinho, ainda dentro da
      // janela de ativação do toque
      window.setTimeout(
        () => {
          if (musicWanted === "menu" && !document.hidden)
            playMenuMusic(true, attempt + 1);
        },
        120 * (attempt + 1),
      );
      return;
    }
    // sem toque o aparelho pode recusar: fica pausado (nunca
    // mudo) e segue tentando sozinho; qualquer toque libera
    scheduleMenuMusicRetry();
  });
}

// Toque que pede a música do menu já tocando dentro do gesto:
// entrar no perfil com o nome de jogador e o "Ativada" das
// Configurações chamam isto síncrono no toque, então a música
// começa assim que abre o perfil, sem botão de música nenhum.
export function startMenuMusicFromTap() {
  musicWanted = "menu";
  stopMatchMusic();
  menuMusicRetryCount = 0;
  playMenuMusic(true);
}

function pauseMenuMusic() {
  // invalida tentativa pendente: a recusa dela não pode
  // ressuscitar nem calar a música depois
  menuMusicPlaySeq += 1;
  if (!menuAudio) return;
  if (!menuAudio.paused) menuAudio.pause();
}

// música da partida (arquivo que o dono mandou,
// assets/match-music.mp3): elemento de áudio em loop, com
// volume mais baixo que o do menu e abaixando sozinha a cada
// tiro/explosão (ducking), pra nunca cobrir os sons de tiro,
// do gemido de dano e do resto do jogo. Pausa ao sair da
// partida ou quando o jogo vai pra segundo plano e retoma de
// onde parou ao voltar.
const MATCH_MUSIC_VOL = 0.62;
const MATCH_MUSIC_DUCK_VOL = 0.28;
let musicWanted: MusicTrack | null = null; // o que a tela pede
let matchAudio: HTMLAudioElement | null = null;
// geração da tentativa de play mais recente: a recusa de uma
// tentativa antiga nunca pode calar uma tentativa mais nova
let matchMusicPlaySeq = 0;
let matchMusicReloaded = false;
// true depois que o elemento já tocou (mudo, rapidinho) dentro
// de um toque: daí o celular deixa ele começar sozinho quando
// a partida da Ranqueada BR começa depois da busca, sem toque
let matchMusicPrimed = false;
let matchMusicRetryTimer: number | null = null;
let matchMusicRetryCount = 0;
let matchFadeTimer: number | null = null;
let matchFadeTarget = 0;
let matchDuckTimer: number | null = null;
let lastDuckAt = 0;

function matchMusicAudible(): boolean {
  return (
    !!matchAudio &&
    !matchAudio.paused &&
    !matchAudio.muted &&
    matchAudio.volume > 0 &&
    matchAudio.readyState >= 2
  );
}

// sobe/desce o volume da música da partida aos poucos, pra
// troca menu <-> partida não cortar de repente
function rampMatchVolume(target: number, ms: number, done?: () => void) {
  matchFadeTarget = target;
  if (matchFadeTimer !== null) {
    clearInterval(matchFadeTimer);
    matchFadeTimer = null;
  }
  if (!matchAudio) {
    done?.();
    return;
  }
  const a = matchAudio;
  const from = a.volume;
  if (ms <= 0 || Math.abs(from - target) < 0.01) {
    a.volume = target;
    done?.();
    return;
  }
  const started = performance.now();
  matchFadeTimer = window.setInterval(() => {
    const f = Math.min(1, (performance.now() - started) / ms);
    a.volume = from + (target - from) * f;
    if (f >= 1) {
      if (matchFadeTimer !== null) clearInterval(matchFadeTimer);
      matchFadeTimer = null;
      done?.();
    }
  }, 30);
}

function ensureMatchAudio(): HTMLAudioElement {
  if (!matchAudio) {
    matchAudio = new Audio();
    if (matchMusicUrl) matchAudio.src = matchMusicUrl;
    matchAudio.loop = true;
    matchAudio.preload = "auto";
    matchAudio.muted = false;
    matchAudio.volume = 0;
    matchAudio.setAttribute("playsinline", "");
    matchAudio.setAttribute("aria-hidden", "true");
    // preso no DOM (invisível), igual à música do menu: alguns
    // WebViews do Android só carregam/tocam mídia que está na página
    matchAudio.style.cssText =
      "position:fixed;width:0;height:0;opacity:0;pointer-events:none";
    document.body.appendChild(matchAudio);
    // arquivo pronto pra tocar: se a partida já pediu a música e
    // ela ainda não tá soando, tenta de novo na hora
    matchAudio.addEventListener("canplay", () => {
      if (musicWanted === "match" && matchAudio?.paused) playMatchMusic(false);
    });
    // erro de rede/decodificação: recarrega uma vez furando o cache
    matchAudio.addEventListener("error", () => {
      if (!matchAudio || matchMusicReloaded) return;
      matchMusicReloaded = true;
      if (!matchMusicUrl) return;
      const src = matchMusicUrl;
      matchAudio.src = src + (src.includes("?") ? "&" : "?") + "retry=1";
      matchAudio.load();
      if (musicWanted === "match") playMatchMusic(false);
    });
    matchAudio.load();
    document.addEventListener("visibilitychange", () => {
      if (!matchAudio) return;
      if (document.hidden) {
        matchMusicPlaySeq += 1;
        if (matchFadeTimer !== null) {
          clearInterval(matchFadeTimer);
          matchFadeTimer = null;
        }
        if (matchDuckTimer !== null) {
          clearTimeout(matchDuckTimer);
          matchDuckTimer = null;
        }
        if (!matchAudio.paused) matchAudio.pause();
        matchAudio.volume = 0;
      } else if (musicWanted === "match") {
        playMatchMusic(false);
      }
    });
  }
  return matchAudio;
}

// Baixa a música da partida já na tela de carregamento, igual
// à do menu: quando a partida começar (na Ranqueada BR, sozinha
// depois da busca), o arquivo já tá no aparelho e o play entra
// na hora, sem esperar baixar 1,6 MB no meio da contagem.
export function preloadMatchMusic() {
  const a = ensureMatchAudio();
  if (matchMusicUrl && a.readyState === 0 && !a.error) a.load();
}

// Destrava o elemento da música da partida dentro de um toque
// qualquer no menu (abrir o perfil, tocar em JOGAR ONLINE,
// escolher arena...): toca com volume zero e pausa na hora,
// sem ninguém ouvir. Era o que faltava na Ranqueada BR: lá a
// partida começa sozinha depois da busca de até 20s — sem
// toque na hora — e o celular bloqueia play() de elemento que
// nunca tocou dentro de um gesto, então a música da partida
// não entrava (no Contra Bot/X1 Local a partida começa no
// próprio toque, por isso lá ela tocava). Elemento já
// destravado uma vez pode começar sozinho depois.
function primeMatchMusic() {
  // leitura sem estreitamento de tipo: o valor muda entre o
  // toque e a resposta do play()
  const wantedNow = (): MusicTrack | null => musicWanted;
  if (matchMusicPrimed || wantedNow() === "match" || !matchMusicUrl) return;
  const a = ensureMatchAudio();
  if (!a.paused) {
    matchMusicPrimed = true;
    return;
  }
  a.muted = false;
  a.volume = 0;
  const seq = ++matchMusicPlaySeq;
  let p: Promise<void> | undefined;
  try {
    p = a.play();
  } catch {
    p = undefined;
  }
  if (!p) {
    matchMusicPrimed = true;
    if (wantedNow() !== "match") a.pause();
    return;
  }
  p.then(() => {
    matchMusicPrimed = true;
    // outra tentativa assumiu (a partida já começou): não pausa
    // nem mexe no volume dela
    if (seq !== matchMusicPlaySeq) return;
    if (wantedNow() !== "match") {
      a.pause();
      a.volume = 0;
      try {
        a.currentTime = 0;
      } catch {
        /* ok */
      }
    } else {
      rampMatchVolume(MATCH_MUSIC_VOL, 700);
    }
  }).catch(() => {
    // recusado neste toque: o próximo toque no menu tenta de novo
  });
}

// Play recusado sem toque (partida da Ranqueada começando
// sozinha): segue tentando sozinho por um tempo, igual à
// música do menu, em vez de ficar calado até o próximo toque.
function scheduleMatchMusicRetry() {
  if (matchMusicRetryTimer !== null || matchMusicRetryCount >= 16) return;
  matchMusicRetryCount += 1;
  matchMusicRetryTimer = window.setTimeout(() => {
    matchMusicRetryTimer = null;
    if (musicWanted === "match" && !document.hidden && !matchMusicAudible()) {
      playMatchMusic(false);
    }
  }, 700);
}

function playMatchMusic(fromGesture: boolean, attempt = 0) {
  if (document.hidden || musicWanted !== "match" || !matchMusicUrl) return;
  const a = ensureMatchAudio();
  a.muted = false;
  if (!a.paused) {
    // já tocando: garante o volume de volta — inclusive se um
    // fade de saída pro menu ainda tava descendo o volume
    // quando a partida (re)começou, senão ela ficava tocando
    // muda em volume zero. Só não desfaz o ducking de um tiro
    // que acabou de sair.
    if (
      matchDuckTimer === null &&
      a.volume < MATCH_MUSIC_VOL - 0.01 &&
      (matchFadeTimer === null || matchFadeTarget < MATCH_MUSIC_VOL - 0.01)
    ) {
      rampMatchVolume(MATCH_MUSIC_VOL, 350);
    }
    return;
  }
  if (matchDuckTimer !== null) {
    clearTimeout(matchDuckTimer);
    matchDuckTimer = null;
  }
  a.volume = 0;
  const seq = ++matchMusicPlaySeq;
  let p: Promise<void> | undefined;
  try {
    p = a.play();
  } catch {
    p = undefined;
  }
  if (!p) {
    matchMusicPrimed = true;
    matchMusicRetryCount = 0;
    rampMatchVolume(MATCH_MUSIC_VOL, 700);
    return;
  }
  p.then(() => {
    matchMusicPrimed = true;
    if (seq !== matchMusicPlaySeq || musicWanted !== "match") return;
    matchMusicRetryCount = 0;
    a.muted = false;
    rampMatchVolume(MATCH_MUSIC_VOL, 700);
  }).catch(() => {
    if (seq !== matchMusicPlaySeq || matchMusicAudible()) return;
    if (fromGesture && attempt < 3) {
      // toque recusado costuma ser AbortError (load/seek no meio
      // do play): tenta de novo rapidinho, ainda dentro da
      // janela de ativação do toque
      window.setTimeout(
        () => {
          if (musicWanted === "match" && !document.hidden)
            playMatchMusic(true, attempt + 1);
        },
        120 * (attempt + 1),
      );
      return;
    }
    // sem toque o aparelho pode recusar (partida da Ranqueada
    // começando sozinha depois da busca): fica pausado (nunca
    // mudo) e segue tentando sozinho; o canplay e o próximo
    // toque (unlockAudio) também tentam de novo
    scheduleMatchMusicRetry();
  });
}

function stopMatchMusic() {
  // invalida tentativa pendente: a recusa dela não pode
  // ressuscitar nem calar a música depois
  matchMusicPlaySeq += 1;
  if (matchDuckTimer !== null) {
    clearTimeout(matchDuckTimer);
    matchDuckTimer = null;
  }
  if (!matchAudio || matchAudio.paused) {
    if (matchAudio) matchAudio.volume = 0;
    return;
  }
  rampMatchVolume(0, 240, () => {
    if (matchAudio && musicWanted !== "match") {
      matchAudio.pause();
      matchAudio.volume = 0;
    }
  });
}

// Som liberado e trilha pedida: garante que ela esteja tocando.
// Chamado quando o áudio destrava (autoplay ou primeiro toque).
function kickMusic() {
  if (musicWanted === "menu") playMenuMusic(false);
  else if (musicWanted === "match") playMatchMusic(false);
}

// A tela diz o que quer ouvir (menu/partida/nada); a troca faz
// fade pra não cortar a música de repente.
export function setMusic(track: MusicTrack | null) {
  musicWanted = track;
  if (track === "menu") {
    stopMatchMusic();
    playMenuMusic(false);
    return;
  }
  pauseMenuMusic();
  if (track === "match") {
    matchMusicRetryCount = 0;
    playMatchMusic(false);
  } else stopMatchMusic();
}

// tiro/explosão abaixa a música por um instante (ducking): ela
// fica bem baixinha enquanto o tiroteio dura e volta sozinha
// logo depois, pra nunca atrapalhar os sons do jogo. Som mais
// longo (emoji) pede um tempo maior abaixada, pra dar pra
// ouvir a voz/risada inteira por cima da música.
function duckMusic(holdMs = 190) {
  if (musicWanted !== "match" || !matchAudio || matchAudio.paused) return;
  const now = performance.now();
  if (now - lastDuckAt < 70) return;
  lastDuckAt = now;
  if (matchFadeTimer !== null) {
    clearInterval(matchFadeTimer);
    matchFadeTimer = null;
  }
  matchFadeTarget = MATCH_MUSIC_DUCK_VOL;
  matchAudio.volume = MATCH_MUSIC_DUCK_VOL;
  if (matchDuckTimer !== null) clearTimeout(matchDuckTimer);
  matchDuckTimer = window.setTimeout(() => {
    matchDuckTimer = null;
    if (musicWanted === "match" && matchAudio && !matchAudio.paused) {
      rampMatchVolume(MATCH_MUSIC_VOL, 320);
    }
  }, holdMs);
}

// Tiro idêntico ao som da AK-47 que o Jhon mandou, sem mudar tom nem cortar.
function sShoot(rate = 1) {
  if (!AC) return;
  duckMusic();
  if (!shotBuf) {
    loadShot();
    sShootSynth();
    return;
  }
  const t = AC.currentTime;
  const src = AC.createBufferSource();
  src.buffer = shotBuf;
  src.playbackRate.value = rate;
  const g = AC.createGain();
  g.gain.setValueAtTime(0.95, t);
  src.connect(g);
  g.connect(master ?? AC.destination);
  src.start(t);
}
function sShootSynth() {
  if (!AC || !noiseBuf) return;
  const t = AC.currentTime;
  const rate = 1.5 + Math.random() * 0.12;
  const noiseBurst = (start: number, dur: number, vol: number, fromHz: number, toHz: number, type: BiquadFilterType = "lowpass") => {
    if (!AC || !noiseBuf) return;
    const src = AC.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = rate;
    const f = AC.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(fromHz, start);
    f.frequency.exponentialRampToValueAtTime(Math.max(60, toHz), start + dur);
    const g = AC.createGain();
    g.gain.setValueAtTime(vol, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master ?? AC.destination);
    src.start(start);
    src.stop(start + dur + 0.02);
  };
  noiseBurst(t, 0.11, 0.85, 7500, 700);
  noiseBurst(t, 0.035, 0.45, 2600, 1900, "highpass");
  noiseBurst(t + 0.04, 0.09, 0.13, 1600, 350);
  const o = AC.createOscillator();
  const g = AC.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(185, t);
  o.frequency.exponentialRampToValueAtTime(48, t + 0.09);
  g.gain.setValueAtTime(0.55, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  o.connect(g);
  g.connect(master ?? AC.destination);
  o.start(t);
  o.stop(t + 0.11);
}
function sShotgun() {
  if (!AC || !noiseBuf) return;
  duckMusic();
  const t = AC.currentTime;
  const burstN = (start: number, dur: number, vol: number, fromHz: number, toHz: number) => {
    if (!AC || !noiseBuf) return;
    const src = AC.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 0.8;
    const f = AC.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(fromHz, start);
    f.frequency.exponentialRampToValueAtTime(Math.max(50, toHz), start + dur);
    const g = AC.createGain();
    g.gain.setValueAtTime(vol, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f);
    f.connect(g);
    g.connect(master ?? AC.destination);
    src.start(start);
    src.stop(start + dur + 0.02);
  };
  burstN(t, 0.3, 1.0, 1100, 110);
  burstN(t, 0.06, 0.5, 3200, 900);
  burstN(t + 0.09, 0.22, 0.16, 700, 140);
  const o = AC.createOscillator();
  const g = AC.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(130, t);
  o.frequency.exponentialRampToValueAtTime(38, t + 0.26);
  g.gain.setValueAtTime(0.8, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
  o.connect(g);
  g.connect(master ?? AC.destination);
  o.start(t);
  o.stop(t + 0.3);
}
// gemido de dor do personagem ao tomar dano: só o "uuu" do
// segundo gemido (o masculino) do vídeo que o dono mandou,
// recortado em assets/grunt-male.mp3, sem o resto do áudio do
// vídeo. Dano maior = gemido mais alto; tiros seguidos não
// empilham gemido em cima de gemido. Se o arquivo ainda não
// carregou, cai no gemido sintetizado de reserva.
let lastGruntAt = 0;
function sGrunt(amount: number) {
  if (!AC) unlockAudio(false);
  if (!AC) return;
  const now = performance.now();
  if (now - lastGruntAt < 170) return;
  lastGruntAt = now;
  if (AC.state !== "running") void AC.resume().catch(() => {});
  // abaixa a música um pouquinho mais tempo que o tiro, pra o
  // gemido aparecer por cima da música e do tiroteio
  duckMusic(340);
  if (!gruntBuf) {
    loadGrunt();
    sGruntSynth(amount);
    return;
  }
  const strength = clamp(amount / 40, 0.25, 1);
  const src = AC.createBufferSource();
  src.buffer = gruntBuf;
  const g = AC.createGain();
  g.gain.value = 0.8 + strength * 0.55;
  src.connect(g);
  g.connect(master ?? AC.destination);
  src.start();
}
// reserva: gemido sintetizado com WebAudio (voz grave caindo
// de tom, formantes de vogal e sopro), usado só enquanto o
// arquivo do gemido não carregou
function sGruntSynth(amount: number) {
  if (!AC) return;
  const strength = clamp(amount / 40, 0.25, 1);
  const t = AC.currentTime;
  const dur = 0.16 + strength * 0.14;
  const base = (138 + Math.random() * 32) * (1 - strength * 0.12);
  const vol = 0.22 + strength * 0.16;
  const o = AC.createOscillator();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(base * 1.25, t);
  o.frequency.exponentialRampToValueAtTime(base * 0.72, t + dur);
  // tremor rápido na voz, pra não soar robô
  const lfo = AC.createOscillator();
  lfo.type = "sine";
  lfo.frequency.value = 27;
  const lfoGain = AC.createGain();
  lfoGain.gain.value = base * 0.045;
  lfo.connect(lfoGain);
  lfoGain.connect(o.frequency);
  const g = AC.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.setValueAtTime(vol, t + dur * 0.45);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  // saturação leve: aspereza de voz forçada, sem virar distorção
  const shaper = AC.createWaveShaper();
  const curve = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const x = i / 128 - 1;
    curve[i] = Math.tanh(2.2 * x);
  }
  shaper.curve = curve;
  o.connect(shaper);
  shaper.connect(g);
  // formantes de vogal ("ãh" grave) varrendo pra baixo conforme
  // o gemido sai + corpo abafado
  for (const [from, to, q, gain] of [
    [720, 460, 1.1, 0.95],
    [1250, 820, 2.0, 0.42],
  ] as const) {
    const f = AC.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    f.Q.value = q;
    const fg = AC.createGain();
    fg.gain.value = gain;
    g.connect(f);
    f.connect(fg);
    fg.connect(master ?? AC.destination);
  }
  const lp = AC.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 1500;
  const lpGain = AC.createGain();
  lpGain.gain.value = 0.35;
  g.connect(lp);
  lp.connect(lpGain);
  lpGain.connect(master ?? AC.destination);
  o.start(t);
  o.stop(t + dur + 0.03);
  lfo.start(t);
  lfo.stop(t + dur + 0.03);
  // sopro de respiração junto do gemido
  if (noiseBuf) {
    const src = AC.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = AC.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(950, t);
    f.frequency.exponentialRampToValueAtTime(480, t + dur);
    f.Q.value = 0.8;
    const ng = AC.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.045 + strength * 0.035, t + 0.03);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(ng);
    ng.connect(master ?? AC.destination);
    src.start(t, Math.random() * 0.3);
    src.stop(t + dur + 0.02);
  }
}
// ---------- sons dos emojis da partida online ----------
// Cada emoji tem seu som, e os dois jogadores ouvem: quem
// mandou ouve na hora do toque e o adversário ouve quando o
// emoji chega nele. 😎 é a voz gravada falando "farmei aura"
// (assets/farmei-aura.mp3); 😡 (raiva/rosnado), 😭 (chorando)
// e 🤣 (rindo) são vozes geradas na hora com WebAudio — mesma
// técnica do gemido de dano (oscilador + formantes de vogal +
// sopro), desenho de som próprio do Rush Strike. Emoji novo
// corta o som do anterior, pra não empilhar voz em cima de voz.
const emojiActive: { out: GainNode; oscs: OscillatorNode[] }[] = [];
function stopEmojiSound() {
  if (AC) {
    const t = AC.currentTime;
    for (const a of emojiActive) {
      try {
        a.out.gain.cancelScheduledValues(t);
        a.out.gain.setValueAtTime(a.out.gain.value, t);
        a.out.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
        for (const o of a.oscs) o.stop(t + 0.06);
      } catch {
        /* ok */
      }
    }
  }
  emojiActive.length = 0;
  if (auraSource) {
    try {
      auraSource.stop();
    } catch {
      /* ok */
    }
    auraSource = null;
  }
}

// uma sílaba/grito de voz: tom que sobe ou desce, formantes da
// vogal, aspereza (saturação), tremor e sopro junto
function emojiVoiceBurst(o: {
  delay: number;
  dur: number;
  from: number;
  to: number;
  vol: number;
  formants: readonly [number, number];
  harsh?: number;
  breath?: number;
  attack?: number;
  vibratoHz?: number;
  vibratoDepth?: number;
  tremoloHz?: number;
}) {
  if (!AC) return;
  const t = AC.currentTime + o.delay;
  const attack = o.attack ?? 0.02;
  const out = AC.createGain();
  out.gain.value = 1;
  out.connect(master ?? AC.destination);
  const oscs: OscillatorNode[] = [];
  const osc = AC.createOscillator();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(o.from, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, o.to), t + o.dur);
  oscs.push(osc);
  if (o.vibratoHz) {
    const lfo = AC.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = o.vibratoHz;
    const lg = AC.createGain();
    lg.gain.value = o.vibratoDepth ?? 12;
    lfo.connect(lg);
    lg.connect(osc.frequency);
    oscs.push(lfo);
  }
  const g = AC.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.vol, t + attack);
  g.gain.setValueAtTime(o.vol, t + Math.max(attack, o.dur * 0.55));
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  if (o.tremoloHz) {
    // tremor rápido do volume: rosnado de raiva / voz tremendo
    const lfo = AC.createOscillator();
    lfo.type = "sine";
    lfo.frequency.value = o.tremoloHz;
    const lg = AC.createGain();
    lg.gain.value = o.vol * 0.42;
    lfo.connect(lg);
    lg.connect(g.gain);
    oscs.push(lfo);
  }
  const shaper = AC.createWaveShaper();
  const curve = new Float32Array(256);
  const harsh = o.harsh ?? 1.8;
  for (let i = 0; i < 256; i++) {
    const x = i / 128 - 1;
    curve[i] = Math.tanh(harsh * x);
  }
  shaper.curve = curve;
  osc.connect(shaper);
  shaper.connect(g);
  for (const [i, freq] of o.formants.entries()) {
    const f = AC.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(freq * 0.85, t + o.dur);
    f.Q.value = i === 0 ? 1.1 : 2.1;
    const fg = AC.createGain();
    fg.gain.value = i === 0 ? 1.0 : 0.45;
    g.connect(f);
    f.connect(fg);
    fg.connect(out);
  }
  // corpo abafado da voz por baixo dos formantes
  const lp = AC.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 1600;
  const lpGain = AC.createGain();
  lpGain.gain.value = 0.32;
  g.connect(lp);
  lp.connect(lpGain);
  lpGain.connect(out);
  for (const oscNode of oscs) {
    oscNode.start(t);
    oscNode.stop(t + o.dur + 0.03);
  }
  emojiActive.push({ out, oscs });
  // sopro junto da voz (respiração do grito/risada/choro)
  if (o.breath && noiseBuf) emojiNoiseBurst(o.delay, o.dur, 1050, 520, o.breath);
}

// sopro/fungada: ruído filtrado, sem voz (fungada do choro,
// respiração do rosnado e da risada)
function emojiNoiseBurst(
  delay: number,
  dur: number,
  fromHz: number,
  toHz: number,
  vol: number,
) {
  if (!AC || !noiseBuf) return;
  const t = AC.currentTime + delay;
  const out = AC.createGain();
  out.gain.value = 1;
  out.connect(master ?? AC.destination);
  const src = AC.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = AC.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.setValueAtTime(fromHz, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(80, toHz), t + dur);
  f.Q.value = 0.9;
  const g = AC.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.04, dur * 0.3));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f);
  f.connect(g);
  g.connect(out);
  src.start(t, Math.random() * 0.3);
  src.stop(t + dur + 0.02);
  // entra na lista dos que cortam junto (o src não é oscilador,
  // mas parar pelo ganho já silencia na hora)
  emojiActive.push({ out, oscs: [] });
}

function sEmoji(emoji: MatchEmoji, volScale = 1) {
  if (!AC) unlockAudio(false);
  stopEmojiSound();
  if (emoji === "😎") {
    // voz falando "farmei aura" + brilhinho no final
    duckMusic(1200);
    if (AC && auraBuf) {
      if (AC.state !== "running") void AC.resume().catch(() => {});
      const src = AC.createBufferSource();
      src.buffer = auraBuf;
      const g = AC.createGain();
      g.gain.value = clamp(volScale, 0, 1);
      src.connect(g);
      g.connect(master ?? AC.destination);
      auraSource = src;
      src.onended = () => {
        if (auraSource === src) auraSource = null;
      };
      src.start();
    } else {
      // arquivo ainda não decodificou: pelo menos o brilho toca
      loadAura();
      noteAt(1320, 0, 0.16, "sine", 0.09 * volScale);
      noteAt(1760, 0.1, 0.24, "sine", 0.09 * volScale);
    }
    noteAt(2093, 1.02, 0.2, "sine", 0.035 * volScale);
    return;
  }
  if (!AC) return;
  if (emoji === "😡") {
    // raiva: rosnado grave tremendo que vira grito "ARRR"
    duckMusic(1050);
    emojiVoiceBurst({
      delay: 0, dur: 0.58, from: 108, to: 80, vol: 0.52 * volScale,
      formants: [520, 900], harsh: 3.2, breath: 0.06 * volScale,
      tremoloHz: 26, attack: 0.03,
    });
    emojiVoiceBurst({
      delay: 0.36, dur: 0.64, from: 215, to: 118, vol: 0.44 * volScale,
      formants: [730, 1090], harsh: 2.6, breath: 0.05 * volScale,
      tremoloHz: 17, attack: 0.025,
    });
  } else if (emoji === "😭") {
    // chorando: três soluços descendo de tom, com fungada no meio
    duckMusic(1550);
    const sobs: [number, number, number][] = [
      [0, 565, 365],
      [0.48, 595, 375],
      [0.96, 625, 330],
    ];
    for (const [delay, from, to] of sobs) {
      emojiVoiceBurst({
        delay, dur: delay > 0.9 ? 0.56 : 0.42, from, to,
        vol: 0.31 * volScale, formants: [650, 1100], harsh: 1.5,
        breath: 0.028 * volScale, attack: 0.06,
        vibratoHz: 9, vibratoDepth: 17,
      });
    }
    emojiNoiseBurst(0.41, 0.13, 1500, 750, 0.055 * volScale);
    emojiNoiseBurst(0.89, 0.13, 1500, 750, 0.055 * volScale);
  } else {
    // 🤣 rindo: "ha ha ha ha" acelerando, tom descendo
    duckMusic(1350);
    const has: [number, number][] = [
      [0, 465], [0.17, 445], [0.33, 425],
      [0.49, 402], [0.64, 380], [0.79, 356],
    ];
    for (const [delay, from] of has) {
      emojiVoiceBurst({
        delay, dur: 0.14, from, to: from * 0.72,
        vol: 0.35 * volScale, formants: [730, 1090], harsh: 1.8,
        breath: 0.032 * volScale, attack: 0.014,
      });
    }
    emojiVoiceBurst({
      delay: 0.95, dur: 0.3, from: 338, to: 228, vol: 0.31 * volScale,
      formants: [700, 1050], harsh: 1.7, breath: 0.03 * volScale,
      attack: 0.016,
    });
  }
}

const sDie = () => beep(420, 0.45, "sawtooth", 0.12, -360);
const sCount = (last: boolean) => beep(last ? 880 : 440, last ? 0.28 : 0.14, "sine", 0.12);
// escudo ligando: varredura subindo, parede de energia abrindo
const sShieldUp = () => {
  beep(520, 0.28, "sine", 0.11, 980);
  setTimeout(() => beep(1560, 0.2, "triangle", 0.06, 420), 70);
};
// tiro batendo na parede do escudo: ping metálico curto
const sShieldBlock = () => beep(1900, 0.09, "triangle", 0.055, -900);
// escudo acabando: varredura descendo
const sShieldDown = () => beep(1400, 0.24, "sine", 0.07, -950);
// escudo quebrando de tiro: estalo agudo + varredura caindo
const sShieldBreak = () => {
  beep(2600, 0.16, "square", 0.07, -1900);
  beep(1500, 0.3, "sine", 0.09, -1150);
  setTimeout(() => beep(3200, 0.1, "triangle", 0.05, -2200), 45);
};
const sDenied = () => beep(220, 0.14, "square", 0.06, -70);
// granada voando: assobiozinho subindo e caindo no arco
const sGrenadeThrow = () => {
  beep(700, 0.32, "sine", 0.05, 1250);
  setTimeout(() => beep(1250, 0.3, "sine", 0.04, 650), 300);
};
// explosão da granada: estrondo grave com ruído, abaixando a
// música da partida pra aparecer por cima
function sExplosion() {
  duckMusic(520);
  if (!AC || !noiseBuf) {
    beep(110, 0.4, "sawtooth", 0.16, -70);
    return;
  }
  const t = AC.currentTime;
  const src = AC.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.55;
  const f = AC.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.setValueAtTime(1600, t);
  f.frequency.exponentialRampToValueAtTime(90, t + 0.5);
  const g = AC.createGain();
  g.gain.setValueAtTime(1.0, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
  src.connect(f);
  f.connect(g);
  g.connect(master ?? AC.destination);
  src.start(t);
  src.stop(t + 0.6);
  const o = AC.createOscillator();
  const og = AC.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(120, t);
  o.frequency.exponentialRampToValueAtTime(34, t + 0.45);
  og.gain.setValueAtTime(0.9, t);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
  o.connect(og);
  og.connect(master ?? AC.destination);
  o.start(t);
  o.stop(t + 0.52);
}
const sHeal = () => {
  beep(660, 0.12, "sine", 0.1);
  setTimeout(() => beep(990, 0.18, "sine", 0.1), 110);
};

// ---------- som de subir de ponto (tela final online) ----------
// Som próprio do Rush Strike, gerado na hora com WebAudio (sem
// arquivo e sem copiar som de outro jogo): enquanto o número
// perfil, blips curtos sobem de tom acompanhando a contagem; no
// fim, um acorde de confirmação — e se subiu de divisão/patente,
// uma fanfarra curta com tambor. Derrota: blips descendo e nota
// grave no fim (queda de divisão, descida maior).
function noteAt(
  freq: number,
  delay: number,
  dur: number,
  type: OscillatorType,
  vol: number,
  slideTo?: number,
) {
  if (!AC) return;
  const o = AC.createOscillator();
  const g = AC.createGain();
  const t = AC.currentTime + delay;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g);
  g.connect(master ?? AC.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export function playPointsCountSound(
  delta: number,
  promoted: boolean,
  demoted: boolean,
  instant = false,
) {
  unlockAudio();
  if (!AC) return;
  // a contagem visual espera 0,45s e dura 2,2s: o som anda junto
  const countStart = instant ? 0 : 0.45;
  const countDur = instant ? 0 : 2.2;
  if (!instant && delta !== 0) {
    const ticks = 14;
    for (let i = 0; i < ticks; i++) {
      const t = i / (ticks - 1);
      // ganho: tom sobe uma oitava; perda: desce
      const freq =
        delta > 0 ? 587 * Math.pow(2, t) : 880 * Math.pow(2, -t * 0.7);
      noteAt(freq, countStart + t * countDur * 0.92, 0.09, "triangle", 0.07 + t * 0.05);
      noteAt(freq * 2, countStart + t * countDur * 0.92, 0.05, "sine", 0.02);
    }
  }
  const end = countStart + countDur + 0.04;
  if (promoted) {
    // fanfarra do Rush Strike: Ré–Fá–Lá–Ré subindo com brilho e
    // tambor grave marcando a subida de divisão/patente
    const notes = [587, 698, 880, 1175];
    notes.forEach((freq, i) => {
      noteAt(freq, end + i * 0.11, 0.42, "triangle", 0.16);
      noteAt(freq, end + i * 0.11, 0.42, "sawtooth", 0.045);
      noteAt(freq * 2, end + i * 0.11, 0.3, "sine", 0.05);
    });
    noteAt(146, end, 0.4, "sine", 0.3, 55);
    noteAt(146, end + 0.33, 0.5, "sine", 0.34, 49);
    // brilho final segurando o acorde
    for (const freq of [587, 880, 1175]) {
      noteAt(freq, end + 0.44, 0.7, "triangle", 0.09);
    }
  } else if (delta > 0) {
    // ganhou pontos sem subir de divisão: confirmação curta
    noteAt(880, end, 0.22, "triangle", 0.13);
    noteAt(1175, end + 0.12, 0.38, "triangle", 0.15);
    noteAt(2350, end + 0.12, 0.25, "sine", 0.04);
  } else if (delta < 0) {
    // perdeu pontos: descida grave; caiu de divisão, mais funda
    noteAt(demoted ? 392 : 440, end, 0.3, "triangle", 0.12, demoted ? 196 : 262);
    noteAt(demoted ? 98 : 131, end + 0.08, 0.45, "sine", 0.18, 65);
  } else {
    noteAt(587, end, 0.25, "triangle", 0.1);
  }
}

// ---------- geometria / física ----------
// ponto do mundo no quadro da cobertura: peça girada (rot)
// gira o ponto de volta em volta do centro dela, e aí toda a
// geometria de retângulo reto vale igual pra ela
function obstacleLocal(o: Obstacle, x: number, y: number): { x: number; y: number } {
  if (!o.rot) return { x, y };
  const cx = o.x + o.w / 2;
  const cy = o.y + o.h / 2;
  const cos = Math.cos(-o.rot);
  const sin = Math.sin(-o.rot);
  const dx = x - cx;
  const dy = y - cy;
  return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
}
function obstacleWorld(o: Obstacle, x: number, y: number): { x: number; y: number } {
  if (!o.rot) return { x, y };
  const cx = o.x + o.w / 2;
  const cy = o.y + o.h / 2;
  const cos = Math.cos(o.rot);
  const sin = Math.sin(o.rot);
  const dx = x - cx;
  const dy = y - cy;
  return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos };
}

function collideCircleRect(p: Player, r: Obstacle) {
  // peça girada: resolve no quadro dela e volta pro mundo
  if (r.rot) {
    const local = obstacleLocal(r, p.x, p.y);
    const ghost = { ...p, x: local.x, y: local.y };
    collideCircleRect(ghost, { ...r, rot: undefined });
    const back = obstacleWorld(r, ghost.x, ghost.y);
    p.x = back.x;
    p.y = back.y;
    return;
  }
  // Carro, pilha de pneus, barril, canhão e navio têm canto
  // REDONDO no desenho
  // (raio 15 na lataria): a colisão acompanha esse canto
  // em vez de tratar a carcaça como caixa quadrada — era o
  // canto invisível que travava a passagem entre dois
  // carros no Ferro-Velho. Parede/caixa continua quadrada.
  // Tiro e visão seguem no retângulo inteiro (cover igual).
  const rad =
    r.type === "car"
      ? r.van
        ? 9
        : 15
      : r.type === "tires"
        ? 16
        : r.type === "barrel"
          ? 14
          : r.type === "cannon"
            ? 12
            : r.type === "ship"
              ? 18
              : 0;
  const ix0 = r.x + rad;
  const iy0 = r.y + rad;
  const ix1 = r.x + r.w - rad;
  const iy1 = r.y + r.h - rad;
  const nx = Math.max(ix0, Math.min(p.x, ix1));
  const ny = Math.max(iy0, Math.min(p.y, iy1));
  const dx = p.x - nx;
  const dy = p.y - ny;
  const reach = p.r + rad;
  const d2 = dx * dx + dy * dy;
  if (d2 >= reach * reach) return;
  if (d2 > 0) {
    const d = Math.sqrt(d2);
    p.x = nx + (dx / d) * reach;
    p.y = ny + (dy / d) * reach;
    return;
  }
  // centro dentro do cover: sai pelo lado mais perto
  // (antes jogava sempre pra cima, atravessando o carro)
  const left = p.x - r.x;
  const right = r.x + r.w - p.x;
  const top = p.y - r.y;
  const bottom = r.y + r.h - p.y;
  const min = Math.min(left, right, top, bottom);
  if (min === left) p.x = r.x - p.r;
  else if (min === right) p.x = r.x + r.w + p.r;
  else if (min === top) p.y = r.y - p.r;
  else p.y = r.y + r.h + p.r;
}

// Resolve a colisão com todos os covers em passadas: sair
// de um carro pode empurrar pra dentro do vizinho no vão
// entre eles, e uma passada só deixava o corpo preso no
// gargalo. Três passadas assentam sem atravessar nada.
function collideWithObstacles(p: Player, obstacles: Obstacle[]) {
  for (let pass = 0; pass < 3; pass++) {
    for (const o of obstacles) if (!o.dead) collideCircleRect(p, o);
  }
}
function pointInRect(x: number, y: number, r: { x: number; y: number; w: number; h: number }): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}
function segHitsRect(
  x1: number, y1: number, x2: number, y2: number,
  r: { x: number; y: number; w: number; h: number },
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - r.x, r.x + r.w - x1, y1 - r.y, r.y + r.h - y1];
  for (let i = 0; i < 4; i++) {
    const pi = p[i] ?? 0;
    const qi = q[i] ?? 0;
    if (pi === 0) {
      if (qi < 0) return false;
    } else {
      const t = qi / pi;
      if (pi < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return true;
}
// versões que respeitam peça girada (barricada diagonal):
// giram o ponto/segmento pro quadro da cobertura e reusam a
// geometria reta — tiro, visão e laser batem no desenho
function pointInObstacle(x: number, y: number, o: Obstacle): boolean {
  const l = obstacleLocal(o, x, y);
  return pointInRect(l.x, l.y, o);
}
function segHitsObstacle(
  x1: number, y1: number, x2: number, y2: number, o: Obstacle, grow = 0,
): boolean {
  const a = obstacleLocal(o, x1, y1);
  const b = obstacleLocal(o, x2, y2);
  return segHitsRect(a.x, a.y, b.x, b.y, {
    x: o.x - grow, y: o.y - grow, w: o.w + grow * 2, h: o.h + grow * 2,
  });
}
function rayRectDist(x: number, y: number, dx: number, dy: number, r: { x: number; y: number; w: number; h: number }): number {
  let tmin = 0;
  let tmax = Infinity;
  if (Math.abs(dx) < 1e-9) {
    if (x < r.x || x > r.x + r.w) return Infinity;
  } else {
    let t1 = (r.x - x) / dx;
    let t2 = (r.x + r.w - x) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  if (Math.abs(dy) < 1e-9) {
    if (y < r.y || y > r.y + r.h) return Infinity;
  } else {
    let t1 = (r.y - y) / dy;
    let t2 = (r.y + r.h - y) / dy;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return Infinity;
  }
  return tmin;
}
function rayObstacleDist(x: number, y: number, dx: number, dy: number, o: Obstacle): number {
  if (!o.rot) return rayRectDist(x, y, dx, dy, o);
  const l = obstacleLocal(o, x, y);
  const cos = Math.cos(-o.rot);
  const sin = Math.sin(-o.rot);
  return rayRectDist(l.x, l.y, dx * cos - dy * sin, dx * sin + dy * cos, o);
}
// ---------- o jogo ----------
export type FpsCap = 60 | 90 | 120;
// gráficos (Configurações > Gráficos): Baixo = visual antigo
// (v187), sem luz ambiente nova, sem sombra projetada e sem os
// efeitos de tiro da v188, com resolução interna menor pra
// celular fraco; Alto = visual da v188, com luz, sombra e
// efeitos de tiro em Full HD. Só desenho: gameplay igual.
export type GraphicsMode = "baixo" | "alto";

export interface GameOpts {
  mode: "online" | "bot" | "local" | "duo";
  localSlot: 0 | 1;
  // online: fase já na criação (contagem quando o rival já tá na
  // sala, espera quando ainda vai entrar). Sem isso o jogo nascia
  // em "menu" e HUD/botões só apareciam quando o 1º sync voltava —
  // com servidor longe ou falhando, a partida abria sem HUD e sem
  // controle nenhum (relato do dono contra o amigo, 2026-12-27)
  initialPhase?: "waiting" | "countdown";
  weapon: WeaponId;
  fpsCap?: FpsCap;
  graphics?: GraphicsMode;
  // contador de FPS na partida (Configurações > Taxa de quadros)
  showFps?: boolean;
  robotWeapon?: WeaponId;
  difficulty?: Difficulty;
  // partida da busca online que caiu contra o Bot (ranqueada):
  // os emojis valem igual à partida online contra jogador real
  // — bolhinha e som pro jogador, e o Bot responde com emoji
  rankedBot?: boolean;
  // força do robô dentro do nível: hoje sempre 1 — quem manda é a
  // dificuldade (no fácil ele anda pior que no normal, mas o dano é cheio)
  robotSkill?: number;
  // nome do próprio jogador (nome do perfil) pra barrinha da
  // partida no lugar de "VOCÊ"; vazio = ainda não escolheu nome
  myName?: string;
  // selo de verificado de influenciador do jogador: só o perfil
  // do dono do jogo tem, provado pelo servidor (perfil aberto)
  myVerified?: boolean;
  // prêmio de patente do jogador (Diamante/Mestre), desenhado no
  // soldado/arma dele em todos os modos e mandado no snapshot
  // online pro adversário ver também
  myReward?: RewardTier;
  // visual escolhido na tela Personagens do menu (vale em
  // todos os modos; no online vai no snapshot pro rival ver)
  myCharacter?: CharacterId;
  // visual do segundo jogador no mesmo celular (vermelho) ou do
  // Bot; no online a do rival chega pelo snapshot
  oppCharacter?: CharacterId;
  // Rei Dourado equipado (Dourada do Mestre, em Personagens):
  // vale em todos os modos e no online vai no snapshot pro
  // rival ver a aura dela
  mySkin?: SkinId;
  // Dourada do segundo jogador no mesmo celular (vermelho)
  oppSkin?: SkinId;
  // nome do adversário: online chega pelo sync (via setOppName);
  // no mesmo celular, o nome do segundo jogador; contra o bot, o
  // nome brasileiro dele da partida, sem "BOT" (tipo rico)
  oppName?: string;
  // selo de verificado do adversário, provado pelo servidor na
  // sala e atualizado pelo sync (setOppVerified)
  oppVerified?: boolean;
  // modo Duo (2x2 contra bots): nomes, armas e skins do parceiro
  // (azul, contigo) e dos dois rivais (vermelhos), nessa ordem
  duoNames?: [string, string, string];
  duoWeapons?: [WeaponId, WeaponId, WeaponId];
  duoCharacters?: [CharacterId, CharacterId, CharacterId];
  duoSkins?: [SkinId, SkinId, SkinId];
  arena?: ArenaId;
  // layout personalizado dos botões (editor nas Configurações):
  // posição/tamanho de joystick, tiro, escudo e kit.
  // null/ausente = posições e tamanhos padrão de sempre. No mesmo
  // celular o vermelho usa o mesmo layout espelhado pra ponta dele.
  controls?: ControlsLayout | null;
  // transparência dos botões na partida (editor nas Configurações):
  // padrão 45% visível, menor = botões mais transparentes
  controlsOpacity?: number;
  onEvent?: (ev: NetEvent) => void;
  // ação local sem evento próprio (kit médico): já valeu na
  // tela no toque; o aviso só adianta o próximo snapshot
  onLocalAction?: () => void;
  onBotMatchEnd?: (winnerLocal: boolean, scoreLocal: number, scoreOpp: number) => void;
  onLocalMatchEnd?: (winnerSlot: number, score0: number, score1: number) => void;
}

const FIRE_R = 40;
const JOY_R = 58;
const SHIELD_BTN_R = 33;
// escudo curvado sempre virado pro adversário: parede em arco que
// acompanha o rival sozinha (não segue a mira nem é bolha em
// volta), só proteção, mas com vida própria: os tiros do
// adversário vão destruindo ele. 60 de vida aguenta ~1s de fuzil
// acertando tudo (ou 1 tiro cheio de escopeta e quebra no
// segundo) — quebra bem rápido, mas ainda dá tempo de usar 2
// kits (recarga do kit é 0,6s) antes de cair. Atirar cancela;
// apertar de novo religa com a vida que sobrou. Desligado,
// recarrega 17/s depois de 2,2s sem apanhar; quebrou, só religa
// com pelo menos 15 de vida (~3s depois), senão era só apertar
// de novo e nunca morrer. Como a
// parede fica sempre pro lado do adversário, tiro dele sempre bate
// nela; só explosão atrás do arco pega o soldado. Sem velocidade
// de andar nem de atirar.
const SHIELD_R = 52; // borda de fora da parede (proporcional ao personagem menor)
const SHIELD_INNER_R = 38; // borda de dentro (14 de grossura)
const SHIELD_HALF = 1.22; // metade do arco: ~70° pra cada lado do adversário
const SHIELD_MAX_HP = 60;
const SHIELD_MIN_HP = 15;
const SHIELD_REGEN = 17;
const SHIELD_REGEN_DELAY = 2.2;
// kit menor e bem embaixo, no meio da borda inferior, pra não
// tampar a arena (pedido do jogador com print marcado)
const KIT_R = 23;
const KIT_COUNT = 5;
const KIT_HEAL = 40;
// granada (voltou a pedido do dono, com mais precisão e sem
// destruir o escudo): 3 por round, botão próprio. O arremesso
// é preciso — mira no adversário já contando o movimento dele
// (lead igual ao tiro grudado), voa em arco por cima das
// coberturas e o marcador no chão mostra onde ela vai cair
// enquanto voa. Explode ao cair: dano cai com a distância do
// centro. Escudo ligado SEGURA a explosão sem perder vida
// nenhuma — a granada nunca destrói o escudo; só pega quem
// tá sem escudo ou com a explosão atrás do arco. Arremessar
// cancela o próprio escudo, igual atirar.
const GRENADE_BTN_R = 27;
const GRENADE_COUNT = 3;
const GRENADE_COOL = 0.9;
const GRENADE_RANGE = 580;
const GRENADE_BLAST_R = 98;
const GRENADE_DMG_MAX = 34;
const GRENADE_DMG_MIN = 10;

interface Grenade {
  sx: number; sy: number; // de onde saiu
  tx: number; ty: number; // onde vai cair (marcador de precisão)
  x: number; y: number; // posição atual no voo
  t: number; dur: number;
  owner: number; // slot de quem arremessou
}

// estado da IA zerado numa posição: rota vazia (o primeiro
// cálculo sai já no começo da rodada, escalonado pela vaga pra
// os bots do Duo não recalcularem todos no mesmo frame)
function makeAi(x: number, y: number, slot = 0): Player["ai"] {
  return {
    tx: x, ty: y, strafe: Math.random() < 0.5 ? -1 : 1, strafeT: 0.01, strafeOn: false,
    losT: 0, phaseT: 0, firingPhase: false, err: 0, shieldThink: 0, shieldHold: 0,
    kitT: 1 + Math.random(), grenadeT: 2.5 + Math.random() * 2, mode: "hunt", coverT: 0,
    seenX: x, seenY: y, errGoal: 0, errT: 0, coverRollT: 0,
    coverX: x, coverY: y, coverAge: 0, coverEmergency: false,
    path: [], pathCells: [], pathI: 0, pathGoalX: x, pathGoalY: y,
    repathT: slot * 0.13,
    stuckX: x, stuckY: y, stuckWinT: 0, stuckCount: 0,
    escapeT: 0, escapeX: 0, escapeY: 0,
    avoidX: 0, avoidY: 0, avoidR: 0, avoidT: 0,
    flankX: x, flankY: y, flankT: 0, flankCoolT: 0,
  };
}

function makePlayer(slot: number, isLocal: boolean): Player {
  // time pela vaga: 0 e 2 azuis (embaixo), 1 e 3 vermelhos (em cima);
  // no online o convidado (slot 1) continua azul pra ele mesmo
  const team: 0 | 1 = slot % 2 === 0 ? 0 : 1;
  return {
    slot, team, name: "", x: 0, y: 0, vx: 0, vy: 0, r: 15.5, hp: 100, score: 0,
    angle: team === 0 ? -Math.PI / 2 : Math.PI / 2,
    aim: team === 0 ? -Math.PI / 2 : Math.PI / 2,
    locked: false, lockGrace: 0, cool: 0, flash: 0, dead: false, keyFire: false,
    shieldOn: false, shieldAngle: team === 0 ? -Math.PI / 2 : Math.PI / 2,
    shieldHp: SHIELD_MAX_HP, shieldRegenT: 0,
    shieldAge: 0, shieldFlash: 0, shieldHit: 0, shieldRipples: [], hitAngle: 0,
    kits: KIT_COUNT, kitCool: 0, kitFlash: 0,
    grenades: GRENADE_COUNT, grenadeCool: 0, grenadeFlash: 0,
    color: isLocal ? "#38bdf8" : "#fb4d6d",
    dark: isLocal ? "#0369a1" : "#9f1239",
    joy: { active: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 },
    firing: false, fireId: null, weapon: "fuzil", muzzle: 0, reward: 0,
    character: "cao-brian", skin: "padrao", emoji: "", emojiT: 0,
    runPhase: slot * 2.4, runBlend: 0, uprightView: "front",
    ai: makeAi(0, 0, slot),
  };
}

export class Game {
  phase: Phase = "menu";
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private opts: GameOpts;
  private me: Player;
  private opp: Player;
  private players: Player[];
  private mirrored: boolean;
  private W = 0;
  private H = 0;
  private obstacles: Obstacle[] = [];
  // grade de navegação do bot (células livres/bloqueadas +
  // proximidade de parede), refeita só quando a arena muda ou
  // uma cobertura destrutível cai — o A* de cada recálculo lê
  // dela sem remontar nada, leve pro celular fraco
  private navCache = new Map<string, { blocked: Uint8Array; costAdd: Float32Array }>();
  private navG: Float32Array | null = null;
  private navCame: Int32Array | null = null;
  private navClosed: Uint8Array | null = null;
  private navHeapF = new Float32Array(16384);
  private navHeapI = new Int32Array(16384);
  private navOldStamp: Uint32Array | null = null;
  private navStamp = 0;
  // arena da rodada atual e arena da rodada 1 (a escolhida): a de
  // cada rodada sai da roda ARENA_ROTATION a partir dela
  private arena: ArenaId;
  private startArena: ArenaId;
  private bullets: Bullet[] = [];
  private grenades: Grenade[] = [];
  private particles: Particle[] = [];
  private floaters: Floater[] = [];
  private time = 0;
  private shake = 0;
  private countT = 0;
  private lastCount = 4;
  private roundEndT = 0;
  private raf = 0;
  private lastTs = 0;
  // cache do mapa estático (fundo + coberturas): desenhado 1x num canvas
  // fora da tela e só refeito quando uma parede quebra ou a tela muda.
  // Num celular simples isso tira a maior parte do custo de cada frame.
  private bgCanvas: HTMLCanvasElement | null = null;
  // sprites de brilho radial pré-desenhados (luz do disparo,
  // fogo do pós-apocalipse), um por cor: criar degradê radial
  // e preencher círculo grande a cada quadro, pra cada
  // atirador, era custo de preenchimento à toa — o sprite é
  // o mesmo visual com um drawImage só
  private glowSprites = new Map<string, HTMLCanvasElement>();
  // nome do HUD já medido/encurtado (b20270101-41): medir
  // texto e cortar letra a letra a cada quadro era CPU à
  // toa — nome, largura da barra e selo quase nunca mudam
  private hudLabelCache = new Map<
    string,
    { shown: string; size: number; width: number }
  >();
  private bgDirty = true;
  private bgSoftDirtyAt = 0;
  private dpr = 1;
  // teto de resolução que a qualidade adaptativa já baixou
  // nesta partida: um resize (barrinha do app, tela cheia) não
  // pode ressuscitar a resolução alta, senão ela volta a cair
  // degrau a degrau — e cada degrau redimensiona o canvas,
  // que apaga o desenho pra preto por um quadro (o "pisca
  // preto" na partida relatado pelo dono, 2026-12-27)
  private dprCap = Number.POSITIVE_INFINITY;
  // resolução que o modo gráfico pede (applyResize) e o piso
  // até onde a adaptativa pode descer: no Alto o piso fica
  // perto da nativa (72% dela, mínimo 1,35) — descer até 1,0
  // num aparelho de tela 720 (dpr 2) cortava a nitidez pela
  // metade e a partida ficava borrada, que era a queixa do
  // dono ("a qualidade ta ruim nas partidas", 2026-12-29).
  // Quem alivia primeiro são os efeitos (perfTier), não a
  // resolução; e se o ritmo volta, a resolução sobe de volta
  // devagar (adaptQuality), em vez de ficar baixa a partida
  // inteira por causa de uma travada no começo.
  private wantedDpr = 1;
  private dprFloor = 1;
  private qualityClock = 0;
  private lastDegradeAt = -10000;
  private goodMs = 0;
  // resize em rajada (animação da barrinha/tela cheia) vira um
  // ajuste só no próximo quadro, não vários seguidos
  private resizePending = false;
  // já desenhou pelo menos um quadro: redimensionar redesenha
  // na hora, pra o canvas apagado nunca aparecer preto
  private started = false;
  private frameMsEma = 16;
  // tempo de CPU do quadro (update+draw): se ele encosta no
  // orçamento do quadro, o aparelho tá prestes a derrubar
  // frame mesmo antes do intervalo entre quadros acusar
  private workMsEma = 0;
  private fpsShown = 0;
  private nextFrameAt = 0;
  private qualityT = 0;
  private particleScale = 1;
  // degrau de alívio da qualidade adaptativa (só desenho,
  // gameplay igual): 0 = visual cheio; 1 = sem shadowBlur no
  // que se mexe (o brilho borrado é o efeito mais caro do
  // canvas em WebView de celular fraco) e sem poeira/luz
  // ambiente por quadro; 2 = sem os efeitos do Alto (luz do
  // disparo, faísca/poeira) — a arena parada continua com
  // luz/sombra porque ela mora no cache do fundo, de graça.
  // Sobe rápido quando o aparelho não segura o ritmo e nunca
  // desce na mesma partida (sem ficar pulando de visual).
  private perfTier = 0;
  // razão de resolução que este aparelho já provou que
  // segura (b20270101-41, dono: desempenho muito ruim no
  // celular fraco): fica salva no aparelho por modo
  // gráfico/tamanho de tela, então a próxima partida já
  // nasce no alívio certo em vez de travar de novo até a
  // adaptativa perceber. 1 = resolução cheia, sem alívio
  // lembrado. A recuperação continua podendo subir a
  // qualidade se o ritmo ficar bom de verdade.
  private savedDprRatio = 1;
  // quantos alívios a adaptativa já aplicou nesta partida:
  // a ordem é tier 1 -> resolução -> tier 2 -> resolução...
  private degradeStep = 0;
  private reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // brasas do pós-apocalipse: acumulador pra soltar pouquinhas por
  // segundo (não pesa no celular, e cai junto com particleScale)
  private emberT = 0;
  private destroyed = false;
  // todos os listeners de entrada morrem junto com o jogo: sem isso cada
  // partida/menu novo empilhava handlers no mesmo canvas e os jogos
  // antigos continuavam recebendo os toques
  private inputAbort: AbortController | null = null;
  private keys: Record<string, boolean> = {};
  // online
  private round = 0;
  private serverOffset = 0; // serverNow - Date.now()
  private phaseAt = 0;
  private nextRoundSentFor = -1;
  // vencedor da partida online dito pelo servidor (slot),
  // pra tela final nunca depender de quem tá marcado morto
  // no snapshot que chegou por último
  private serverWinner: number | null = null;
  // tela final em HTML por cima da arena (pedido do dono,
  // 2026-12-27: "com a arena no fundo"): enquanto ela tá aberta,
  // o canvas desenha só a arena da última rodada e os
  // lutadores — sem o anúncio VITÓRIA!/DERROTA! nem a barrinha
  // do topo, senão o título e o placar aparecem duplicados
  // atrás da faixa da tela final
  private endOverlayShown = false;
  // pausa de verdade só nos modos 100% locais sem rank
  // (treino/Duo/X1 Local): online e Bot da busca ranqueada
  // nunca congelam — o menu da partida é só visual neles
  private paused = false;
  private oppBuffer: { t: number; snap: Snapshot }[] = [];
  // ritmo real de chegada dos snapshots do rival (ms entre um e
  // outro): o atraso da interpolação acompanha a rede em vez de
  // ser fixo — rede rápida mostra o rival mais perto do agora,
  // rede lenta espera um pouco mais pra não tremer
  private oppSnapIntervalEma = 100;
  private lastOppSnapAt = 0;
  private lastShieldPing = 0;
  private oppSeen = false;
  // modo expandido do botão ⛶: quando o app bloqueia a tela cheia de
  // verdade, a arena estica até encostar nas bordas da área que dá
  private expanded = false;

  constructor(canvas: HTMLCanvasElement, opts: GameOpts) {
    this.canvas = canvas;
    // o arrasto do joystick é do jogo: sem isso o navegador pode tomar
    // o gesto (rolagem/zoom) e cancelar o toque no meio do caminho
    canvas.style.touchAction = "none";
    // sem desynchronized: em alguns WebViews Android ele troca
    // latência por tearing/piscada preta no meio da partida
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("canvas 2d indisponível");
    this.ctx = ctx;
    this.opts = opts;
    this.arena = normalizeArenaId(opts.arena ?? "classica");
    this.startArena = this.arena;
    this.mirrored = opts.mode === "online" && opts.localSlot === 1;
    const p0 = makePlayer(0, opts.localSlot === 0);
    const p1 = makePlayer(1, opts.localSlot === 1);
    // mesmo celular: os dois um pouco maiores que no online
    // (desenho e área de acerto juntos), porque os dois jogam
    // na mesma tela — mas sem o tamanho exagerado de antes,
    // que tapava os covers e parecia boneco gigante na arena
    if (opts.mode === "local") {
      p0.r = 18.5;
      p1.r = 18.5;
    }
    this.players = [p0, p1];
    this.me = opts.localSlot === 0 ? p0 : p1;
    this.opp = opts.localSlot === 0 ? p1 : p0;
    this.me.weapon = opts.weapon;
    this.me.reward = opts.myReward ?? 0;
    this.me.character = keptCharacter(opts.myCharacter, "cao-brian");
    this.me.skin = opts.mySkin ?? "padrao";
    // visual do adversário local: vermelho do X1 Local e
    // Bot do treino (sorteado entre os três personagens).
    // Antes só o X1 Local aplicava e o Bot ficava sempre
    // de Cão Brian, o padrão do makePlayer. No online o
    // visual do rival chega pelo snapshot.
    if (opts.mode !== "online") {
      this.opp.character = keptCharacter(opts.oppCharacter, "bebe-stive");
      this.opp.skin = opts.oppSkin ?? "padrao";
    }
    if (opts.mode !== "online") this.opp.weapon = opts.robotWeapon ?? "fuzil";
    if (opts.mode === "duo") {
      // Duo 2x2: tu + parceiro bot (azul) contra dois bots
      // vermelhos. O placar do time fica no me (azul) e no opp
      // (vermelho); a rodada só acaba quando um duo inteiro cai.
      const ally = makePlayer(2, true);
      const foe2 = makePlayer(3, false);
      const names = opts.duoNames ?? ["biel", "rafa", "vini"];
      const weapons = opts.duoWeapons ?? [
        opts.robotWeapon ?? "fuzil",
        opts.robotWeapon ?? "fuzil",
        opts.robotWeapon ?? "fuzil",
      ];
      const chars = opts.duoCharacters ?? ["cao-brian", "bebe-stive", "cao-brian"];
      ally.name = names[0];
      this.opp.name = names[1];
      foe2.name = names[2];
      ally.weapon = weapons[0];
      this.opp.weapon = weapons[1];
      foe2.weapon = weapons[2];
      ally.character = keptCharacter(chars[0], "cao-brian");
      this.opp.character = keptCharacter(chars[1], "bebe-stive");
      foe2.character = keptCharacter(chars[2], "cao-brian");
      const duoSkins = opts.duoSkins ?? ["padrao", "padrao", "padrao"];
      ally.skin = duoSkins[0];
      this.opp.skin = duoSkins[1];
      foe2.skin = duoSkins[2];
      this.players = [p0, p1, ally, foe2];
    }
    this.particleScale = opts.graphics === "baixo" ? 0.5 : 1;
    this.buildObstacles();
    this.spawnPositions();
    if (opts.mode === "online") {
      // HUD e botões desde o primeiro quadro, sem esperar o sync:
      // a contagem local é só uma estimativa até o servidor mandar
      // o relógio dele (setRoomState corrige fase e contagem, e se
      // a rede cair a contagem termina e os controles respondem)
      this.round = 1;
      this.phase = opts.initialPhase ?? "countdown";
      this.phaseAt = Date.now() + 3400;
      this.countT = 3.4;
      this.lastCount = 4;
    }
    this.bindInput();
    this.loadPerfProfile();
    this.applyResize();
  }

  start() {
    this.started = true;
    const frame = (ts: number) => {
      if (this.destroyed) return;
      this.raf = requestAnimationFrame(frame);
      // teto de FPS do menu (60/90/120): pula o frame se ainda não deu o
      // intervalo. 120 = sem teto prático, roda no máximo da tela.
      const interval = 1000 / (this.opts.fpsCap ?? 120);
      if (ts < this.nextFrameAt - 1) return;
      this.nextFrameAt = Math.max(ts, this.nextFrameAt + interval);
      const rawMs = ts - this.lastTs;
      this.lastTs = ts;
      // Sem teto baixo de dt: se o celular cair pra 20 FPS o jogo continua
      // em velocidade normal (antes o teto de 33ms deixava tudo em câmera
      // lenta). Subpassos de até 1/60 mantêm colisão e bala estáveis.
      // Teto de 66ms/4 subpassos (b20270101-41): abaixo de
      // ~15 FPS, simular o tempo todo de uma vez custava
      // ainda mais CPU e derrubava o próximo quadro junto
      // (espiral) — assim o jogo desacelera um tiquinho no
      // pior momento e o FPS se recupera, em vez de travar
      // cada vez mais. Em 20 FPS pra cima nada muda.
      const dt = Math.min(0.066, rawMs / 1000 || 0);
      const workStart = performance.now();
      if (!this.paused) {
        const steps = Math.max(1, Math.min(4, Math.ceil(dt / (1 / 60))));
        for (let i = 0; i < steps; i++) this.update(dt / steps);
      }
      this.draw();
      const workMs = performance.now() - workStart;
      if (rawMs > 0 && rawMs < 250) {
        const fps = 1000 / rawMs;
        this.fpsShown = this.fpsShown === 0 ? fps : this.fpsShown * 0.92 + fps * 0.08;
      }
      this.adaptQuality(rawMs, workMs);
    };
    this.raf = requestAnimationFrame(frame);
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.inputAbort?.abort();
    this.inputAbort = null;
  }

  // Liga/desliga o modo expandido (botão ⛶ quando a tela cheia de
  // verdade é bloqueada pelo app): a arena passa a ocupar a tela
  // toda, sem faixa vazia em cima/embaixo. O fundo parado é
  // redesenhado porque ele depende do tamanho da arena.
  setExpanded(v: boolean) {
    if (this.expanded === v) return;
    this.expanded = v;
    this.bgDirty = true;
  }

  // Gráficos Alto = luz/sombra/efeitos da v188; Baixo = visual
  // antigo, sem nada disso. Trocar vale na hora, sem reiniciar
  // a partida: o fundo parado (sombras dos covers + luz
  // ambiente) é redesenhado, a resolução interna acompanha e
  // as partículas dos efeitos novos somem na troca pro Baixo.
  private fxHigh(): boolean {
    // no último degrau do alívio adaptativo os efeitos do
    // Alto saem do que se mexe (a arena parada mantém a
    // luz/sombra dela no cache do fundo)
    return this.opts.graphics !== "baixo" && this.perfTier < 2;
  }

  // shadowBlur do que se mexe: no degrau 1+ do alívio ele
  // some — é o efeito mais caro do canvas 2D em WebView de
  // celular fraco (borra a forma inteira a cada quadro)
  private shadowBlurFor(v: number): number {
    return this.perfTier >= 1 ? 0 : v;
  }

  setGraphics(mode: GraphicsMode) {
    if (this.opts.graphics === mode) return;
    this.opts.graphics = mode;
    this.particleScale = mode === "baixo" ? 0.5 : 1;
    // escolha manual nova merece chance limpa: esquece o
    // alívio lembrado deste modo (se pesar de novo, a
    // adaptativa alivia rápido e salva outra vez)
    this.savedDprRatio = 1;
    try {
      window.localStorage.removeItem(this.perfStorageKey());
    } catch {
      // sem armazenamento: segue só com a adaptativa
    }
    // a escolha nova manda na resolução: o teto que a
    // adaptativa baixou na partida não segura o modo novo
    // (se pesar de novo, ela baixa outra vez sozinha)
    this.dprCap = Number.POSITIVE_INFINITY;
    this.perfTier = 0;
    this.degradeStep = 0;
    this.qualityT = 0;
    this.qualityClock = 0;
    this.lastDegradeAt = -10000;
    this.goodMs = 0;
    this.frameMsEma = 16;
    this.workMsEma = 0;
    if (mode === "baixo") {
      this.particles = this.particles.filter(
        (pt) => !pt.kind || pt.kind === "debris",
      );
    }
    this.bgDirty = true;
    this.applyResize();
  }

  // evento de resize da janela: agrupa a rajada (barrinha do
  // app aparecendo/sumindo, entrada na tela cheia disparam
  // vários seguidos) num ajuste só no próximo quadro
  private resize = () => {
    if (this.resizePending || this.destroyed) return;
    this.resizePending = true;
    requestAnimationFrame(() => {
      this.resizePending = false;
      if (!this.destroyed) this.applyResize();
    });
  };

  private applyResize() {
    // Resolução interna pelos gráficos escolhidos
    // (Configurações), NUNCA acima da resolução de verdade
    // da tela: desenhar mais pixel do que a tela mostra é
    // desperdício puro — o WebView só encolhe de volta. Era
    // o maior peso no Galaxy A06 (tela 720x1600, ~360px de
    // CSS): o Alto desenhava em 1080x2400, 2,25x os pixels
    // da tela. Agora o Alto desenha na resolução nativa
    // (720x1600 no A06, mesma nitidez que a tela entrega) e
    // o Baixo um pouco abaixo dela pra pesar de verdade.
    // Se o aparelho não segurar o ritmo, a qualidade
    // adaptativa baixa mais — e o resize respeita esse teto
    // já baixado (dprCap), pra não voltar a cair degrau a
    // degrau piscando preto a cada degrau.
    const native = window.devicePixelRatio || 1;
    // HD de verdade no Alto: desenha na resolução NATIVA da
    // tela (o máximo de nitidez que o aparelho mostra — mais
    // que isso é pixel jogado fora), com teto de 2,75 pra
    // tela 1440p não virar forno. Antes o alvo fixo de
    // 1080 no lado curto deixava tablet/tela grande abaixo
    // da nativa e a partida borrava. Se o aparelho não
    // segurar o ritmo, a qualidade adaptativa desce degrau
    // a degrau (adaptQuality) — nitidez sem derrubar o FPS.
    // Baixo continua um pouco abaixo da nativa, leve.
    const wanted =
      this.opts.graphics === "baixo"
        ? Math.max(1, native * 0.82)
        : Math.min(2.75, Math.max(native, 1.5));
    this.wantedDpr = wanted;
    // piso da adaptativa: no Alto nunca abaixo de 72% da
    // nativa (nem de 1,35) — efeito sai antes de nitidez.
    // No Baixo o jogador já escolheu leve, o piso é 1,0.
    this.dprFloor =
      this.opts.graphics === "baixo"
        ? 1
        : Math.min(wanted, Math.max(1.35, native * 0.72));
    if (this.savedDprRatio < 1 && !Number.isFinite(this.dprCap)) {
      this.dprCap = Math.max(this.dprFloor, wanted * this.savedDprRatio);
    }
    this.dpr = Math.min(wanted, this.dprCap);
    this.applySize();
  }

  private applySize() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const pixelW = Math.round(W * this.dpr);
    const pixelH = Math.round(H * this.dpr);
    // mesmo tamanho de verdade: não mexe no canvas. Atribuir
    // canvas.width/height (mesmo com o mesmo valor) apaga o
    // desenho pra preto até o próximo quadro — era uma das
    // piscadas pretas na partida
    if (
      this.W === W &&
      this.H === H &&
      this.canvas.width === pixelW &&
      this.canvas.height === pixelH
    ) {
      return;
    }
    this.W = W;
    this.H = H;
    this.canvas.width = pixelW;
    this.canvas.height = pixelH;
    this.canvas.style.width = `${W}px`;
    this.canvas.style.height = `${H}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = "high";
    this.bgDirty = true;
    // o redimensionamento apagou o canvas: redesenha já neste
    // mesmo instante, sem esperar o próximo quadro, pra tela
    // nunca mostrar o preto do canvas vazio
    if (this.started && !this.destroyed) this.draw();
  }

  // Perfil de desempenho lembrado neste aparelho
  // (b20270101-41): o degrau de alívio e a razão de
  // resolução que o celular provou segurar ficam salvos
  // por modo gráfico e tamanho de tela. Sem isso, toda
  // partida começava em qualidade cheia, travava por
  // alguns segundos até a adaptativa aliviar, e repetia
  // o sofrimento na partida seguinte. Com o perfil, ela
  // já nasce estável — e a recuperação ainda sobe a
  // qualidade se o aparelho mostrar ritmo bom de verdade
  // (ex.: fechou os apps pesados). Só desenho: gameplay,
  // conta e rank não sabem disso.
  private perfStorageKey(): string {
    const mode = this.opts.graphics ?? "alto";
    const bucket = `${Math.round(window.innerWidth / 20) * 20}x${Math.round(window.innerHeight / 20) * 20}`;
    return `rushStrikePerf_${mode}_${bucket}`;
  }

  private loadPerfProfile() {
    try {
      const raw = window.localStorage.getItem(this.perfStorageKey());
      if (!raw) return;
      const saved = JSON.parse(raw) as { tier?: unknown; ratio?: unknown };
      const tier =
        typeof saved.tier === "number" ? clamp(Math.round(saved.tier), 0, 2) : 0;
      const ratio =
        typeof saved.ratio === "number" ? clamp(saved.ratio, 0.5, 1) : 1;
      if (tier === 0 && ratio >= 0.99) return;
      this.perfTier = tier;
      this.degradeStep = tier;
      this.savedDprRatio = ratio;
      const base = this.opts.graphics === "baixo" ? 0.5 : 1;
      this.particleScale =
        tier >= 2 ? Math.min(base, 0.35) : tier === 1 ? Math.min(base, 0.75) : base;
    } catch {
      // armazenamento indisponível/corrompido: qualidade
      // cheia e a adaptativa cuida do resto
    }
  }

  private savePerfProfile() {
    try {
      const ratio =
        this.wantedDpr > 0 ? clamp(this.dpr / this.wantedDpr, 0.5, 1) : 1;
      this.savedDprRatio = ratio;
      if (this.perfTier === 0 && ratio >= 0.99) {
        window.localStorage.removeItem(this.perfStorageKey());
        return;
      }
      window.localStorage.setItem(
        this.perfStorageKey(),
        JSON.stringify({ tier: this.perfTier, ratio }),
      );
    } catch {
      // sem armazenamento: o alívio vale só nesta partida
    }
  }

  // FPS e qualidade juntos (pedido do dono, 2026-12-29:
  // "melhora FPS e qualidade juntos, HD nítido sem borrar").
  // A versão anterior derrubava a resolução até 1,0 em ~2s
  // sempre que o FPS caía pra casa dos 50 (limiar de 18,5ms,
  // checagem a cada 400ms, degraus de 0,3–0,5) e nunca
  // voltava: a partida ficava borrada o tempo todo num
  // aparelho que segurava 45–55 FPS. Agora:
  //  - os primeiros 0,7s não contam (o fundo parado é
  //    desenhado aí e a travada inicial não é o ritmo real;
  //    b20270101-41 encurtou a espera e a checagem pra
  //    ~0,45s: celular fraco estabiliza em ~1s, não em
  //    vários segundos de partida travando);
  //  - só alivia se o ritmo cair de verdade (média acima de
  //    ~20,5ms = abaixo de ~49 FPS, ou CPU do quadro
  //    estourada junto com frame caindo);
  //  - quem sai primeiro é efeito, não nitidez: degrau 1 sem
  //    shadowBlur do que se mexe, degrau 2 sem efeitos do
  //    Alto no que se mexe, e só depois a resolução desce —
  //    em degraus pequenos de 0,15 e nunca abaixo do piso
  //    (dprFloor: 72% da nativa no Alto);
  //  - se o ritmo voltar e ficar bom por ~3s (e já tiverem
  //    passado 5s do último alívio), a qualidade sobe de
  //    volta um degrau por vez: resolução primeiro, efeitos
  //    depois. Uma travada passageira não condena a partida
  //    inteira, e a histerese (limiares bem separados)
  //    impede ficar pulando de visual.
  // Só mede na contagem/jogo: tela parada não mexe em nada.
  private adaptQuality(rawMs: number, workMs: number) {
    if (!(rawMs > 0) || rawMs > 250) return;
    if (this.phase !== "play" && this.phase !== "countdown") return;
    this.qualityClock += rawMs;
    if (this.qualityClock < 700) return;
    this.frameMsEma = this.frameMsEma * 0.8 + rawMs * 0.2;
    this.workMsEma = this.workMsEma * 0.8 + workMs * 0.2;
    this.qualityT += rawMs;
    if (this.qualityT < 450) return;
    this.qualityT = 0;
    const struggling =
      this.frameMsEma > 20.5 ||
      (this.frameMsEma > 18.5 && this.workMsEma > 12);
    if (!struggling) {
      // ritmo bom: acumula pra recuperar a qualidade que um
      // alívio anterior tirou (resolução primeiro)
      const good = this.frameMsEma < 17.8 && this.workMsEma < 9.5;
      this.goodMs = good ? this.goodMs + 450 : 0;
      if (
        this.goodMs >= 3000 &&
        this.qualityClock - this.lastDegradeAt > 5000
      ) {
        this.goodMs = 0;
        if (this.dpr < this.wantedDpr - 0.01) {
          this.dpr = Math.min(this.wantedDpr, this.dpr + 0.15);
          this.dprCap = this.dpr;
          this.applySize();
        } else if (this.perfTier > 0) {
          this.perfTier--;
          // próximo alívio reaplica exatamente o degrau que
          // acabou de voltar (tier 1->0: shadowBlur; 2->1:
          // efeitos do Alto), sem pular pra resolução
          this.degradeStep = this.perfTier;
          this.particleScale = Math.min(
            this.opts.graphics === "baixo" ? 0.5 : 1,
            this.particleScale + 0.25,
          );
        }
        this.savePerfProfile();
      }
      return;
    }
    this.goodMs = 0;
    this.lastDegradeAt = this.qualityClock;
    // aparelho bem fraco (APK/WebView sofrendo): vários
    // degraus de uma vez pra estabilizar rápido, em vez
    // de arrastar a partida travando degrau a degrau
    const severe = this.frameMsEma > 27 || this.workMsEma > 16;
    const stepsToApply = severe ? 3 : 1;
    for (let n = 0; n < stepsToApply; n++) {
      const step = this.degradeStep++;
      if (step === 0) {
        this.perfTier = Math.max(this.perfTier, 1);
        this.particleScale = Math.max(0.5, this.particleScale - 0.25);
      } else if (step === 1) {
        this.perfTier = 2;
        this.particleScale = Math.max(0.35, this.particleScale - 0.15);
      } else if (this.dpr <= this.dprFloor + 0.01) {
        // já no piso e sem efeitos pra tirar: não acumula
        // degrau à toa, senão a recuperação depois não
        // reaplicaria os alívios de efeito na ordem certa
        this.degradeStep--;
      } else {
        // degrau pequeno e com piso perto da nativa: guarda
        // o teto pra resize nenhum ressuscitar a resolução
        // alta nesta partida (ver dprCap) — a volta pra cima
        // é só pela recuperação acima, com ritmo provado
        this.dpr = Math.max(this.dprFloor, this.dpr - (severe ? 0.22 : 0.15));
        this.dprCap = this.dpr;
        this.applySize();
      }
    }
    // lembra o alívio neste aparelho: a próxima partida
    // já nasce estável, sem travar de novo do zero
    this.savePerfProfile();
    // médias recomeçam: o próximo degrau só sai se continuar
    // lento DEPOIS deste alívio, não pelo lag de antes dele
    this.frameMsEma = 16;
    this.workMsEma = 0;
  }

  // ---------- mapa ----------
  private spawnInset() {
    // X1 Local (b20270101-31): os dois nascem um pouco mais
    // pra dentro da arena, fora do conjunto de botões da
    // ponta deles — no print do dono o personagem nascia
    // embaixo da granada/cura. Continua atrás da cobertura
    // da base em todas as arenas, simétrico pros dois.
    if (this.opts.mode === "local") return Math.min(320, AH * 0.178);
    return Math.min(320, AH * 0.15);
  }

  private buildObstacles() {
    if (this.arena === "ferro-velho") {
      this.buildJunkyardObstacles();
      return;
    }
    if (this.arena === "pos-apocalipse") {
      this.buildApocalypseObstacles();
      return;
    }
    if (this.arena === "porto-pirata") {
      this.buildPortObstacles();
      return;
    }
    this.buildBaseObstacles();
  }

  // Base no Deserto (no lugar da antiga Arena Neon, imagem de
  // referência do dono): metade deserto e metade asfalto,
  // heliponto com H no centro, caminhão militar atravessado
  // bem no meio, posto de comando com sacos de areia e caixas
  // verdes na frente de cada base, barricadas diagonais de
  // sacos de areia + caixas, conjuntos laterais (sacos, caixa
  // camuflada e barreira de concreto), tendas com tambores,
  // barreira com pneus na linha do meio e ruínas nos quatro
  // cantos. Layout com simetria de giro de 180° igual às
  // outras arenas: os dois lados são iguais, vale pro
  // convidado online (mundo girado) e pro X1 no mesmo
  // celular. Todo vão entre peças tem 42px ou mais (o corpo
  // maior, do X1 Local, tem 37 de diâmetro) ou as peças se
  // encostam de propósito formando um conjunto só — nenhum
  // vãozinho que parece passagem e trava o corpo. A
  // barricada diagonal gira de verdade: colisão, tiro, visão
  // e a grade do bot acompanham o giro (obstacleLocal).
  private buildBaseObstacles() {
    let nextId = 0;
    const obs: Obstacle[] = [];
    type BaseType = "truck" | "post" | "barricade" | "cluster" | "tent" | "checkpoint" | "corner" | "tires";
    const put = (
      cx: number, cy: number, w: number, h: number, type: BaseType,
      paint = 0, rot = 0,
    ) => {
      obs.push({
        id: nextId++, x: cx - w / 2, y: cy - h / 2, w, h, type,
        paint, rot: rot || undefined, hp: 9999, maxHp: 9999, dead: false,
      });
    };
    // par girado 180° (o outro lado da arena)
    const pair = (cx: number, cy: number, w: number, h: number, type: BaseType, paint = 0) => {
      put(cx, cy, w, h, type, paint);
      put(AW - cx, AH - cy, w, h, type, paint ^ 3);
    };
    // quatro cantos: espelho + giro (paint = espelhos da peça)
    const quad = (cx: number, cy: number, w: number, h: number, type: BaseType) => {
      put(cx, cy, w, h, type, 0);
      put(AW - cx, cy, w, h, type, 1);
      put(cx, AH - cy, w, h, type, 2);
      put(AW - cx, AH - cy, w, h, type, 3);
    };
    // caminhão militar atravessado bem no centro, sobre o
    // heliponto: o cover grande da arena, com pista larga de
    // cada lado dele (barreira+pneus encosta nele e fecha o
    // meio — a passagem pro outro lado é pelas laterais)
    put(AW / 2, AH / 2, 304, 112, "truck");
    // posto de comando na frente de cada base: sacos de areia
    // em U, caixas verdes e equipamento com antena
    pair(AW / 2, 332, 104, 102, "post");
    // pilhas de pneus ao lado do posto, guardando as pistas
    quad(238, 292, 54, 54, "tires");
    // pneus no meio da pista central, entre o posto e o
    // heliponto (e o par do outro lado do caminhão)
    pair(AW / 2, 478, 54, 54, "tires");
    // barricadas diagonais de sacos de areia + caixas verdes,
    // inclinadas igual na imagem (ponta de dentro mais alta)
    put(186, 424, 168, 58, "barricade", 0, -0.45);
    put(AW - 186, 424, 168, 58, "barricade", 1, 0.45);
    put(186, AH - 424, 168, 58, "barricade", 2, 0.45);
    put(AW - 186, AH - 424, 168, 58, "barricade", 3, -0.45);
    // conjuntos laterais perto das bases: sacos de areia,
    // caixa camuflada e barreira de concreto
    quad(112, 282, 112, 132, "cluster");
    // tendas com tambores enferrujados nas pistas laterais
    quad(100, 576, 96, 76, "tent");
    // barreira de concreto com pilha de pneus na linha do
    // meio, encostando no caminhão dos dois lados
    pair(176, AH / 2, 72, 88, "checkpoint");
    // ruínas de parede quebrada nos quatro cantos
    quad(90, 90, 96, 96, "corner");
    this.obstacles = obs;
    this.bgDirty = true;
  }

  // Ferro-velho: fileiras de carcaças de carros velhos enferrujados e
  // pilhas de pneus como cobertura. Tudo indestrutível (igual caixa/
  // concreto): bloqueia tiro, visão (mira grudenta/laser) e passagem.
  // Layout com simetria de giro de 180°: os dois lados são iguais, vale
  // pro convidado online (mundo girado) e pro X1 no mesmo celular.
  private buildJunkyardObstacles() {
    let nextId = 0;
    const obs: Obstacle[] = [];
    const put = (
      cx: number, cy: number, w: number, h: number,
      type: "car" | "tires", paint: number, flip: boolean, van = false,
    ) => {
      obs.push({
        id: nextId++, x: cx - w / 2, y: cy - h / 2, w, h, type,
        paint, flip, van, hp: 9999, maxHp: 9999, dead: false,
      });
    };
    // par girado 180° (o outro lado da arena, frente virada ao contrário)
    const pair = (cx: number, cy: number, w: number, h: number, type: "car" | "tires", paint: number, flip: boolean) => {
      put(cx, cy, w, h, type, paint, flip);
      put(AW - cx, AH - cy, w, h, type, paint + 3, !flip);
    };
    // quatro cantos: espelho + giro, cada um com uma pintura
    const quad = (cx: number, cy: number, w: number, h: number, type: "car" | "tires", paint: number, flip: boolean) => {
      put(cx, cy, w, h, type, paint, flip);
      put(AW - cx, cy, w, h, type, paint + 1, !flip);
      put(cx, AH - cy, w, h, type, paint + 2, !flip);
      put(AW - cx, AH - cy, w, h, type, paint + 3, flip);
    };
    // Layout espaçado pra passagem de verdade (relato do
    // dono: tinha lugar entre os carros que não passava).
    // Antes os carros quase encostavam nos cantos — vãos de
    // 3 a 10px que pareciam passagem e travavam o corpo.
    // Agora todo vão entre carcaças tem 42px ou mais (o
    // corpo maior, do X1 Local, tem 37 de diâmetro): dá pra
    // passar entre qualquer par de carros sem atravessar
    // nenhum, e a colisão arredondada (collideCircleRect)
    // acompanha o canto redondo do desenho.
    // van velha bem no centro, deitada na vertical
    put(AW / 2, AH / 2, 72, 150, "car", 4, false, true);
    // carros deitados na linha do meio, um de cada lado da van
    put(138, AH / 2, 118, 60, "car", 0, true);
    put(AW - 138, AH / 2, 118, 60, "car", 2, false);
    // fileiras de carros deitados (o "estacionamento" do ferro-velho)
    quad(206, 422, 126, 64, "car", 1, false);
    // carro em pé na frente de cada base: cobertura do spawn, longe o
    // bastante pra dar pra sair andando pra frente sem bater de cara
    // nele no primeiro passo (antes ficava colado no soldado)
    pair(AW / 2, 340, 64, 126, "car", 5, true);
    // carros em pé nos cantos de cima/baixo
    quad(100, 286, 64, 126, "car", 3, false);
    // pilhas de pneus entre os carros da fileira de cima/baixo
    quad(230, 292, 52, 52, "tires", 0, false);
    // carros deitados internos, guardando as pistas do
    // centro (deitados, o vão pra fileira de cima e pro
    // carro do meio abre de verdade — em pé eles
    // estrangulavam a pista dos dois lados)
    quad(228, 538, 104, 58, "car", 6, true);
    // pneus na boca da pista central
    pair(AW / 2, 478, 52, 52, "tires", 0, false);
    this.obstacles = obs;
    this.bgDirty = true;
  }

  // Pós-apocalipse: cidade destruída — pedaços de prédio quebrado
  // (ruin, destrutível igual parede de tijolo: tiro
  // derrubam), pilhas de escombros (rubble, indestrutível) e carros
  // queimados (car com pintura 8 = carvão). Layout com simetria de
  // giro de 180°, igual ao ferro-velho: os dois lados são iguais,
  // vale pro convidado online e pro X1 no mesmo celular. As pistas
  // são as avenidas: centro, bordas e os vãos entre os quarteirões.
  private buildApocalypseObstacles() {
    let nextId = 0;
    const obs: Obstacle[] = [];
    const put = (
      cx: number, cy: number, w: number, h: number,
      type: "ruin" | "rubble" | "car", paint = 0, flip = false,
    ) => {
      const destructible = type === "ruin";
      obs.push({
        id: nextId++, x: cx - w / 2, y: cy - h / 2, w, h, type,
        paint, flip,
        hp: destructible ? 110 : 9999,
        maxHp: destructible ? 110 : 9999,
        dead: false,
      });
    };
    // par girado 180° (o outro lado da arena)
    const pair = (cx: number, cy: number, w: number, h: number, type: "ruin" | "rubble" | "car", paint = 0, flip = false) => {
      put(cx, cy, w, h, type, paint, flip);
      put(AW - cx, AH - cy, w, h, type, paint, !flip);
    };
    // quatro cantos: espelho + giro
    const quad = (cx: number, cy: number, w: number, h: number, type: "ruin" | "rubble" | "car", paint = 0, flip = false) => {
      put(cx, cy, w, h, type, paint, flip);
      put(AW - cx, cy, w, h, type, paint, !flip);
      put(cx, AH - cy, w, h, type, paint, !flip);
      put(AW - cx, AH - cy, w, h, type, paint, flip);
    };
    // prédio caído atravessado no meio: dois pedaços com um vão no
    // centro (a avenida central passa por ele) e vãos nas bordas
    pair(185, AH / 2, 190, 64, "ruin");
    // torres quebradas nos quatro cantos, guardando as bordas
    quad(105, 320, 88, 176, "ruin");
    // parede de prédio na frente de cada base: cobertura do spawn
    pair(AW / 2, 345, 170, 56, "ruin");
    // pilhas de escombros nos quarteirões do meio
    quad(255, 455, 100, 78, "rubble");
    // escombros menores perto das bases
    quad(255, 235, 76, 64, "rubble");
    // monte de escombros na boca da avenida central
    pair(AW / 2, 475, 118, 66, "rubble");
    // carros queimados em pé nas pistas laterais, ainda pegando fogo
    quad(105, 535, 68, 148, "car", 8, true);
    this.obstacles = obs;
    this.bgDirty = true;
  }

  // Porto Pirata (v208, no lugar do faroeste): cais de madeira
  // sobre a água, navio atravessado bem no centro, plataformas
  // de madeira dos lados (destrutíveis igual parede: tiro
  // derruba), canhões nas pistas laterais, barris e caixotes
  // (caixote também destrutível) como cobertura. Tudo bloqueia
  // tiro, visão (mira grudenta/laser) e passagem, igual às
  // outras arenas — o bot navega nela pelo mesmo A* da grade.
  // Layout com simetria de giro de 180°, igual às outras: os
  // dois lados são iguais, vale pro convidado online (mundo
  // girado) e pro X1 no mesmo celular. Pistas: centro pela
  // cadeia caixote/barril/navio, laterais por plataforma e
  // canhão, e as diagonais entre elas — nenhuma passagem
  // apertada demais pro corpo (conferido na grade do bot).
  private buildPortObstacles() {
    let nextId = 0;
    const obs: Obstacle[] = [];
    const put = (
      cx: number, cy: number, w: number, h: number,
      type: "ship" | "platform" | "cannon" | "crate" | "barrel",
      paint = 0, flip = false,
    ) => {
      const hp = type === "platform" ? 120 : type === "crate" ? 60 : 9999;
      obs.push({
        id: nextId++, x: cx - w / 2, y: cy - h / 2, w, h, type,
        paint, flip, hp, maxHp: hp, dead: false,
      });
    };
    // par girado 180° (o outro lado da arena)
    const pair = (
      cx: number, cy: number, w: number, h: number,
      type: "ship" | "platform" | "cannon" | "crate" | "barrel",
      paint = 0, flip = false,
    ) => {
      put(cx, cy, w, h, type, paint, flip);
      put(AW - cx, AH - cy, w, h, type, paint, !flip);
    };
    // quatro cantos: espelho + giro
    const quad = (
      cx: number, cy: number, w: number, h: number,
      type: "ship" | "platform" | "cannon" | "crate" | "barrel",
      paint = 0, flip = false,
    ) => {
      put(cx, cy, w, h, type, paint, flip);
      put(AW - cx, cy, w, h, type, paint, !flip);
      put(cx, AH - cy, w, h, type, paint, !flip);
      put(AW - cx, AH - cy, w, h, type, paint, flip);
    };
    // navio pirata atravessado bem no meio do cais: o cover
    // grande da arena, com pista larga de cada lado dele
    put(AW / 2, AH / 2, 300, 118, "ship");
    // plataformas de madeira dos lados, guardando as pistas
    // laterais (destrutíveis: derrubar abre a pista)
    quad(150, 415, 150, 92, "platform");
    // caixotes na frente de cada base: cobertura do spawn
    pair(AW / 2, 345, 140, 58, "crate");
    // caixotes perto das bases, guardando a entrada do cais.
    // Afastados do caixote do centro (b20270101-28, dono:
    // "ele não tá passando aqui"): o vão diagonal entre os
    // cantos tinha 31px e o corpo do X1 Local tem 37 de
    // diâmetro — parecia passagem e travava. Agora o vão
    // diagonal tem ~47px e o vão pro barril do canto ~57px
    quad(222, 252, 66, 66, "crate");
    // pilha de barris no meio da pista central, entre o
    // caixote da base e o navio
    pair(AW / 2, 500, 64, 64, "barrel");
    // barris nos cantos do cais, perto das bases
    quad(100, 252, 64, 64, "barrel");
    // canhões do porto nas pistas laterais, na altura do navio
    pair(96, AH / 2, 76, 76, "cannon");
    this.obstacles = obs;
    this.bgDirty = true;
  }

  private spawnPositions() {
    const cx = AW / 2;
    const inset = this.spawnInset();
    const p0 = this.players[0];
    const p1 = this.players[1];
    // nascimento olhando pro adversário (b20270101-27, dono:
    // "coloca pra ele ficar de costas antes quando começa a
    // partida"): quem nasce embaixo mira pra cima e aparece
    // DE COSTAS; quem nasce em cima mira pra baixo e aparece
    // DE FRENTE. A vista é na tela de quem vê, então no
    // online espelhado (convidado embaixo na tela dele) ela
    // inverte junto: o convidado também nasce de costas.
    const spawnView = (angle: number): Player["uprightView"] =>
      Math.sin(angle + (this.mirrored ? Math.PI : 0)) > 0 ? "front" : "back";
    const place = (p: Player | undefined, x: number, y: number, angle: number) => {
      if (!p) return;
      p.x = x;
      p.y = y;
      p.angle = angle;
      p.aim = angle;
      p.uprightView = spawnView(angle);
    };
    if (this.opts.mode === "duo") {
      // duos lado a lado nas pontas: azuis embaixo, vermelhos em cima
      const ally = this.players[2];
      const foe2 = this.players[3];
      place(p0, cx - 130, AH - inset, -Math.PI / 2);
      place(ally, cx + 130, AH - inset, -Math.PI / 2);
      place(p1, cx + 130, inset, Math.PI / 2);
      place(foe2, cx - 130, inset, Math.PI / 2);
      return;
    }
    place(p0, cx, AH - inset, -Math.PI / 2);
    place(p1, cx, inset, Math.PI / 2);
  }

  private resetRound() {
    // rodada nova, arena nova: roda pelas 4 a partir da escolhida.
    // No online o número da rodada vem do servidor; no bot/X1 local
    // ele é o placar somado + 1 (o ponto da rodada passada já entrou
    // quando resetRound é chamado pra rodada seguinte, e na primeira
    // o placar tá zerado).
    const roundNum =
      this.opts.mode === "online"
        ? Math.max(1, this.round)
        : this.me.score + this.opp.score + 1;
    this.arena = arenaForRound(this.startArena, roundNum);
    this.buildObstacles();
    this.spawnPositions();
    for (const p of this.players) {
      p.vx = 0; p.vy = 0; p.hp = 100; p.dead = false; p.cool = 0; p.flash = 0;
      p.muzzle = 0; p.aim = p.angle; p.locked = false; p.lockGrace = 0;
      p.shieldOn = false; p.shieldAngle = p.angle;
      p.shieldHp = SHIELD_MAX_HP; p.shieldRegenT = 0;
      p.shieldAge = 0; p.shieldFlash = 0; p.shieldHit = 0; p.shieldRipples = [];
      p.firing = false;
      p.kits = KIT_COUNT; p.kitCool = 0; p.kitFlash = 0;
      p.grenades = GRENADE_COUNT; p.grenadeCool = 0; p.grenadeFlash = 0;
      p.joy.active = false; p.joy.id = null; p.joy.dx = 0; p.joy.dy = 0;
      p.fireId = null; p.keyFire = false;
      // rodada nova: IA zerada, sem rota — o primeiro A* já mira
      // na posição atual do adversário assim que a rodada abre
      p.ai = makeAi(p.x, p.y, p.slot);
    }
    this.bullets = [];
    this.grenades = [];
    this.particles = [];
    this.floaters = [];
    this.oppBuffer = [];
    this.lastOppSnapAt = 0;
  }

  // ---------- controle externo ----------
  // nome do adversário online pra barrinha e anúncio do round
  setOppName(name: string | null) {
    if (name) this.opts.oppName = name;
  }

  // selos de verificado da barrinha/anúncio do round
  setOppVerified(verified: boolean) {
    this.opts.oppVerified = verified;
  }

  setMyVerified(verified: boolean) {
    this.opts.myVerified = verified;
  }

  // a tela final em HTML entrou (ou saiu, na revanche): com ela
  // aberta o canvas vira só o fundo — arena e lutadores, sem
  // anúncio nem barrinha duplicando a faixa e o placar dela
  setEndOverlayShown(shown: boolean) {
    this.endOverlayShown = shown;
  }

  // menu da partida: congela a simulação só onde isso é justo
  // (treino/Duo/X1 Local). Online contra jogador real e Bot
  // da busca ranqueada ignoram a pausa — abrir o menu nunca
  // para o rival, o relógio da rodada nem a contagem.
  setPaused(v: boolean) {
    const canPause = this.opts.mode !== "online" && !this.opts.rankedBot;
    this.paused = v && canPause;
    if (this.paused) {
      // solta qualquer comando segurado pra nada ficar grudado
      // atirando/andando quando o jogador tocar em Continuar
      this.keys = {};
      for (const pl of this.players) {
        pl.firing = false;
        pl.keyFire = false;
        pl.fireId = null;
        pl.joy.active = false;
        pl.joy.id = null;
        pl.joy.dx = 0;
        pl.joy.dy = 0;
      }
    }
  }

  // nomes da barrinha/anúncio: o jogador pelo nome do perfil dele
  // (sem nome escolhido, volta pro "VOCÊ"/"AZUL" de sempre)
  private myDisplayName(): string {
    const name = this.opts.myName?.trim();
    if (name) return name.toUpperCase();
    return this.opts.mode === "local" ? "AZUL" : "VOCÊ";
  }

  // adversário: jogador real pelo nome dele; IA pelo nome
  // brasileiro dela da partida, sem "BOT" (tipo rico, biel07);
  // mesmo celular sem nome = "VERMELHO"
  private oppDisplayName(): string {
    const name = this.opts.oppName?.trim();
    if (this.opts.mode === "bot") {
      return name ? name.toUpperCase() : "RIVAL";
    }
    if (name) return name.toUpperCase();
    return this.opts.mode === "local" ? "VERMELHO" : "RIVAL";
  }

  // online: o sync manda a arena DA RODADA atual (o servidor roda
  // pelas 4 a partir da arena da sala, igual ao resetRound daqui);
  // se for outra, troca o mapa na hora e empurra os soldados pra
  // fora das coberturas novas. Não mexe na startArena: ela continua
  // sendo a da rodada 1, base da roda.
  setArena(arenaIn: ArenaId) {
    const arena = normalizeArenaId(arenaIn);
    if (arena === this.arena) return;
    this.arena = arena;
    this.buildObstacles();
    for (const pl of this.players) {
      collideWithObstacles(pl, this.obstacles);
      pl.x = clamp(pl.x, pl.r, AW - pl.r);
      pl.y = clamp(pl.y, pl.r, AH - pl.r);
    }
    this.bgDirty = true;
  }

  startBotMatch() {
    this.startLocalMatch();
  }

  // robô e X1 no mesmo celular: partida simulada neste aparelho
  startLocalMatch() {
    this.serverWinner = null;
    this.endOverlayShown = false;
    this.me.score = 0;
    this.opp.score = 0;
    this.resetRound();
    this.phase = "countdown";
    this.countT = 3.2;
    this.lastCount = 4;
  }

  setRoomState(s: RoomStateIn, rttMs = 0) {
    // relógio do servidor estimado no instante em que a resposta
    // chegou: serverNow foi carimbado no fim do sync, então soma
    // metade da ida e volta (o caminho de volta). Sem isso o
    // relógio ficava um ping inteiro atrasado e o rival era
    // desenhado ainda mais no passado. Suaviza pra não pular.
    const candidate = s.serverNow + Math.min(400, Math.max(0, rttMs)) / 2 - Date.now();
    this.serverOffset =
      this.serverOffset === 0 || Math.abs(candidate - this.serverOffset) > 1000
        ? candidate
        : this.serverOffset * 0.8 + candidate * 0.2;
    this.phaseAt = s.phaseAt;
    this.serverWinner = s.winner;
    const p0 = this.players[0];
    const p1 = this.players[1];
    if (p0) p0.score = s.score0;
    if (p1) p1.score = s.score1;
    if (s.phase === "countdown" && (s.round !== this.round || this.phase === "waiting" || this.phase === "menu" || this.phase === "matchEnd")) {
      this.round = s.round;
      this.resetRound();
      this.phase = "countdown";
      this.lastCount = 4;
    } else if (s.phase === "play" && this.phase !== "play" && this.phase !== "roundEnd" && this.phase !== "matchEnd") {
      if (s.round !== this.round) {
        this.round = s.round;
        this.resetRound();
      }
      this.phase = "play";
    } else if ((s.phase === "roundEnd" || s.phase === "matchEnd") && this.phase !== s.phase) {
      this.phase = s.phase;
      this.roundEndT = 1.9;
    } else if (s.phase === "waiting") {
      this.phase = "waiting";
    }
    if (this.phase === "countdown") {
      this.countT = (s.phaseAt - (Date.now() + this.serverOffset)) / 1000;
    }
  }

  applyOpponentSnapshot(snap: Snapshot, opponentAt = 0) {
    this.oppSeen = true;
    // o snapshot entra na fila com a hora em que o SERVIDOR o
    // recebeu (opponentAt), não com a hora em que ele chegou
    // aqui: assim a interpolação sabe a idade real dele e
    // projeta o rival até o presente com a velocidade dele.
    // Antes ele era carimbado na chegada e ainda esperava o
    // atraso de interpolação — o rival aparecia um ping inteiro
    // (ou mais) atrás de onde ele estava de verdade.
    const snapAt = opponentAt > 0 ? opponentAt : Date.now() + this.serverOffset;
    const lastBuf = this.oppBuffer[this.oppBuffer.length - 1];
    if (!lastBuf || snapAt > lastBuf.t) {
      if (this.lastOppSnapAt > 0) {
        const gap = snapAt - this.lastOppSnapAt;
        if (gap >= 15 && gap <= 1000) {
          this.oppSnapIntervalEma = this.oppSnapIntervalEma * 0.8 + gap * 0.2;
        }
      }
      this.lastOppSnapAt = snapAt;
      this.oppBuffer.push({ t: snapAt, snap });
      if (this.oppBuffer.length > 30) this.oppBuffer.shift();
    }
    const wasDead = this.opp.dead;
    const prevHp = this.opp.hp;
    this.opp.hp = snap.hp;
    // vida do rival caiu e meu tiro não mostrou o impacto aqui
    // (acertou no celular dele): mostra a piscada vermelha mesmo assim
    if (snap.hp < prevHp && this.phase === "play" && !snap.dead && this.opp.flash <= 0) {
      this.hitFx(this.opp, prevHp - snap.hp, this.opp.x, this.opp.y);
    }
    this.opp.dead = snap.dead;
    this.opp.firing = snap.firing;
    this.opp.locked = snap.locked;
    // escudo do rival: o snapshot traz a vida dele (0..40). Se ligou
    // agora (e o evento se perdeu), mostra a parede nascendo igual;
    // se a vida caiu, as rachaduras acompanham; se desligou com a
    // vida quase zerada, foi meu tiro que quebrou — estilhaça aqui.
    const shieldOn = (snap.shield ?? 0) > 0;
    if (shieldOn) {
      this.opp.shieldHp = (Math.min(40, snap.shield) / 40) * SHIELD_MAX_HP;
      if (!this.opp.shieldOn && this.phase === "play") {
        this.snapShieldToFoe(this.opp);
        this.shieldBurst(this.opp, "#7dd3fc", 18, 190);
        sShieldUp();
        this.opp.shieldAge = 0;
      }
    } else if (this.opp.shieldOn && this.phase === "play") {
      if (this.opp.shieldHp <= SHIELD_MAX_HP * 0.22) this.breakShieldFx(this.opp);
      else this.dropShield(this.opp, false);
    }
    this.opp.shieldOn = shieldOn;
    if (snap.kits < this.opp.kits && this.phase === "play" && !snap.dead) {
      // rival usou um kit: mostra a cura no soldado dele
      this.floaters.push({ x: this.opp.x, y: this.opp.y - this.up() * 44, t: 0, dur: 1.4, text: "🩹 +VIDA", color: "#4ade80" });
      this.burst(this.opp.x, this.opp.y, "#4ade80", 18, 170);
    }
    this.opp.kits = snap.kits;
    if (typeof snap.grenades === "number") {
      this.opp.grenades = clamp(Math.round(snap.grenades), 0, GRENADE_COUNT);
    }
    this.opp.weapon = snap.weapon;
    this.opp.reward = (snap.reward === 1 || snap.reward === 2 ? snap.reward : 0) as RewardTier;
    // desenho e skin do rival (celular antigo não manda:
    // fica o Soldado Bravo sem skin). Os animais são as
    // skins; a Dourada do Mestre usa a base soldado e aura
    // de celular antigo ainda desenha por cima.
    this.opp.skin = isSkinId(snap.skin) ? snap.skin : "padrao";
    // só Cão Brian e Bebê Stive no jogo (b20270101-39:
    // Soldado Humano removido): rival de celular antigo
    // com outro personagem entra como Cão Brian; skin
    // dourada antiga não troca mais o desenho (Rei Dourado
    // saiu junto com os outros)
    this.opp.character = keptCharacter(
      isCharacterId(snap.character) ? snap.character : undefined,
      "cao-brian",
    );
    if (this.opp.skin === "dourada") this.opp.skin = "padrao";
    if (snap.dead && !wasDead && this.phase === "play") {
      this.burst(this.opp.x, this.opp.y, this.opp.color, 42, 320);
      this.burst(this.opp.x, this.opp.y, "#ffffff", 18, 220);
      this.shake = 12;
      sDie();
    }
  }

  // manda um emoji pro adversário (partida online: contra
  // jogador real ou contra o Bot da busca ranqueada): a
  // bolhinha aparece em cima do meu personagem aqui e, pelo
  // evento que o servidor repassa, em cima dele no celular do
  // rival também. O som do emoji (raiva, "farmei aura", choro,
  // risada) toca aqui na hora do toque e lá quando o emoji
  // chega nele. Contra o Bot da busca, ele responde um
  // pouquinho depois com o emoji fixo que o dono definiu
  // (😎→😡, 🤣→😡, 😭→🤣, 😡→🤣).
  private lastEmojiSentAt = 0;
  private botEmojiReply: { t: number; emoji: MatchEmoji } | null = null;
  sendEmoji(emoji: string) {
    const rankedBot = this.opts.mode === "bot" && this.opts.rankedBot === true;
    if ((this.opts.mode !== "online" && !rankedBot) || !isMatchEmoji(emoji)) return;
    const now = performance.now();
    if (now - this.lastEmojiSentAt < 800) return;
    this.lastEmojiSentAt = now;
    this.me.emoji = emoji;
    this.me.emojiT = 2.4;
    this.burst(this.me.x, this.me.y - 34, "#fde047", 14, 150);
    unlockAudio();
    sEmoji(emoji);
    if (this.opts.mode === "online") {
      this.emit({ type: "emoji", data: { emoji } });
    } else {
      // resposta do Bot, fixa do jeito que o dono pediu
      // (2026-12-27): 😎 → 😡, 🤣 → 😡, 😭 → 🤣, 😡 → 🤣,
      // sempre, com a bolhinha sobre o Bot e o som do emoji
      // que ele fez (raiva no 😡, risada no 🤣, via sEmoji na
      // entrega da resposta)
      const fixed: Record<MatchEmoji, MatchEmoji> = {
        "😎": "😡",
        "🤣": "😡",
        "😭": "🤣",
        "😡": "🤣",
      };
      this.botEmojiReply = {
        t: 0.9 + Math.random() * 0.8,
        emoji: fixed[emoji],
      };
    }
  }

  applyEvent(ev: NetEvent) {
    if (ev.type === "emoji") {
      // emoji que o adversário mandou: bolhinha em cima dele e
      // o som do emoji tocando aqui também (raiva, "farmei
      // aura", choro ou risada), um tiquinho mais baixo
      this.opp.emoji = ev.data.emoji;
      this.opp.emojiT = 2.4;
      this.burst(this.opp.x, this.opp.y - 34, "#fde047", 14, 150);
      sEmoji(ev.data.emoji, 0.9);
      return;
    }
    if (ev.type === "shot") {
      // a bala já voou enquanto o evento viajava (celular dele ->
      // servidor -> aqui): adianta ela por boa parte desse tempo
      // pra ela aparecer onde ela está de verdade, não nascendo
      // atrasada na boca da arma. Teto curto e conferindo cover
      // no caminho: bala que já bateu numa parede não nasce do
      // outro lado dela.
      const ageSec = ev.at
        ? clamp((Date.now() + this.serverOffset - ev.at) / 1000, 0, 0.3)
        : 0;
      const ff = Math.min(ageSec * 0.65, 0.16);
      for (const b of ev.data.bullets) {
        const nx = b.x + b.vx * ff;
        const ny = b.y + b.vy * ff;
        let blocked = false;
        if (ff > 0) {
          const steps = Math.max(1, Math.ceil(dist(b.x, b.y, nx, ny) / 8));
          for (let i = 1; i <= steps && !blocked; i++) {
            const px = b.x + ((nx - b.x) * i) / steps;
            const py = b.y + ((ny - b.y) * i) / steps;
            for (const o of this.obstacles) {
              if (!o.dead && pointInObstacle(px, py, o)) {
                blocked = true;
                break;
              }
            }
          }
        }
        if (blocked || b.life - ff <= 0) continue;
        this.bullets.push({
          x: nx, y: ny, vx: b.vx, vy: b.vy,
          owner: this.opp.slot, life: b.life - ff, homing: b.homing,
          home: b.home, speed: b.speed, dmg: b.dmg, wdmg: b.wdmg,
        });
      }
      this.opp.muzzle = this.opp.weapon === "escopeta" ? 0.16 : 0.09;
      if (this.opp.weapon === "escopeta") sShotgun();
      else sShoot(WEAPONS[this.opp.weapon].soundRate);
      // ele atirou: o escudo dele cancela na hora, sem esperar o
      // próximo snapshot confirmar
      if (this.opp.shieldOn) this.dropShield(this.opp, false);
    } else if (ev.type === "shield") {
      // rival ligou o escudo: a parede aparece na hora, sem esperar
      // o próximo snapshot (que depois confirma a vida dela).
      if (!this.opp.shieldOn) this.opp.shieldAge = 0;
      this.opp.shieldOn = true;
      this.snapShieldToFoe(this.opp);
      this.opp.shieldHp = clamp(ev.data.hp, 0, 1) * SHIELD_MAX_HP;
      this.shieldBurst(this.opp, "#7dd3fc", 18, 190);
      this.shieldBurst(this.opp, "#ffffff", 8, 120);
      sShieldUp();
    } else if (ev.type === "shieldBreak") {
      // meu tiro destruiu o escudo dele: estilhaça na hora aqui
      if (this.opp.shieldOn) this.breakShieldFx(this.opp);
      this.opp.shieldOn = false;
      this.opp.shieldHp = 0;
    } else if (ev.type === "shieldOff") {
      // rival atirou e o escudo dele cancelou
      if (this.opp.shieldOn) this.dropShield(this.opp, false);
    } else if (ev.type === "grenade") {
      // granada do rival voando: mesmo arco e mesmo marcador
      // de queda aqui, e a explosão resolve no meu celular
      // (dano autoritativo de quem apanha, igual ao tiro)
      const sx = clamp(ev.data.x, 0, AW);
      const sy = clamp(ev.data.y, 0, AH);
      const tx = clamp(ev.data.tx, 0, AW);
      const ty = clamp(ev.data.ty, 0, AH);
      // igual à bala: a granada já voou um pedaço enquanto o
      // evento viajava — entra no arco onde ela já está, com o
      // marcador de queda visível pelo resto do voo
      const dur = clamp(ev.data.dur || 0.7, 0.3, 1.1);
      const ageSec = ev.at
        ? clamp((Date.now() + this.serverOffset - ev.at) / 1000, 0, 0.3)
        : 0;
      const flown = Math.min(ageSec * 0.65, dur * 0.75);
      const f = clamp(flown / dur, 0, 1);
      this.grenades.push({
        sx, sy, tx, ty,
        x: sx + (tx - sx) * f,
        y: sy + (ty - sy) * f,
        t: flown,
        dur,
        owner: this.opp.slot,
      });
      if (this.opp.grenades > 0) this.opp.grenades--;
      if (this.opp.shieldOn) this.dropShield(this.opp, false);
      sGrenadeThrow();
    } else if (ev.type === "wallHit") {
      const o = this.obstacles.find((ob) => ob.id === ev.data.id);
      if (o && !o.dead) {
        this.damageBrick(o, ev.data.dmg, ev.data.x, ev.data.y, false);
      }
    }
  }

  // snapshot enxuto e arredondado, só o que o rival precisa
  // pra me desenhar: posição em pixel inteiro, velocidade
  // inteira, ângulos com 2 casas. Vai no máximo 20x/s (quem
  // limita é o relógio de sync no App).
  getSnapshot(): Snapshot {
    const p = this.me;
    return {
      x: Math.round(p.x), y: Math.round(p.y),
      vx: Math.round(p.vx), vy: Math.round(p.vy),
      angle: Math.round(p.angle * 100) / 100,
      aim: Math.round(p.aim * 100) / 100,
      hp: Math.max(0, Math.round(p.hp)), dead: p.dead,
      firing: p.firing || p.keyFire, locked: p.locked,
      shield: p.shieldOn ? Math.max(1, Math.round((p.shieldHp / SHIELD_MAX_HP) * 40)) : 0,
      kits: p.kits, grenades: p.grenades, weapon: p.weapon, reward: p.reward,
      character: p.character, skin: p.skin,
    };
  }

  private emit(ev: NetEvent) {
    if (this.opts.mode === "online") this.opts.onEvent?.(ev);
  }

  private isRobot(p: Player) {
    if (this.opts.mode === "bot") return p === this.opp;
    // no Duo todo mundo menos tu é bot: parceiro e os dois rivais
    if (this.opts.mode === "duo") return p !== this.me;
    return false;
  }
  // adversário mais perto ainda vivo (no x1 é sempre o outro;
  // no Duo a mira/escudo/IA grudam no rival mais próximo)
  private nearestFoe(p: Player): Player {
    let best: Player | null = null;
    let bestD = Infinity;
    for (const q of this.players) {
      if (q.team === p.team || q.dead) continue;
      const d = dist(p.x, p.y, q.x, q.y);
      if (d < bestD) {
        bestD = d;
        best = q;
      }
    }
    return best ?? (p === this.me ? this.opp : this.me);
  }
  private teamAlive(team: 0 | 1): boolean {
    return this.players.some((q) => q.team === team && !q.dead);
  }
  // simulado neste aparelho (robô ou dois no mesmo celular): os dois
  // soldados existem de verdade aqui, dano e parede valem pros dois
  private isLocalSim() {
    return this.opts.mode !== "online";
  }
  // quem tem dedo na tela: no mesmo celular, os dois
  private isHuman(p: Player) {
    return p === this.me || this.opts.mode === "local";
  }
  private up() {
    return this.mirrored ? 1 : -1;
  }

  // ---------- controles ----------
  // tamanho dos botões (b20270101-40, dono mandou o print do
  // X1 Local: "bugou foi tudo", botões gigantes cobrindo a
  // tela): no mesmo celular são DOIS conjuntos na mesma tela,
  // então eles ficam menores que nos outros modos, círculos
  // normais nos cantos de cada ponta — e o tamanho/posição
  // do editor de botões (feito pra um jogador só, até 1,8x)
  // NÃO entra no X1 Local, senão o layout salvo de um lado
  // espelhado pro outro cobre a arena e cai em cima do
  // personagem/placar. Nos outros modos vale o editor
  // (scale de cada botão; 1 = padrão). k* acompanha
  // ícone/rótulo de cada um.
  // b20270102-2: em tela em pé de um jogador, o conjunto
  // inteiro (botões + respiros entre eles, ver
  // buttonsFor) encolhe na mesma proporção pra caber na
  // faixa abaixo da arena (de 76% da altura até o fundo)
  // sem nenhum botão entrar nela — o mais alto é o
  // escudo, com o topo a ~236px do fundo no tamanho
  // cheio. Tela alta o bastante mantém o tamanho de
  // sempre; X1 Local, tela deitada e expandido não mudam.
  private controlFit() {
    if (this.opts.mode === "local" || this.expanded || this.W >= this.H) return 1;
    const strip = this.H * (1 - ARENA_BOTTOM_FRAC) - 8;
    return clamp(strip / 236, 0.62, 1);
  }
  private controlSizes() {
    const local = this.opts.mode === "local";
    const fit = local ? 1 : this.controlFit();
    const base = local
      ? { fire: 36, joy: 46, shield: 29, kit: 20, grenade: 24, k: 0.85 }
      : {
          fire: FIRE_R * fit,
          joy: JOY_R * fit,
          shield: SHIELD_BTN_R * fit,
          kit: KIT_R * fit,
          grenade: GRENADE_BTN_R * fit,
          k: fit,
        };
    const c = local ? null : this.opts.controls;
    const s = (id: keyof ControlsLayout) => (c ? clamp(c[id].scale, 0.6, 1.8) : 1);
    return {
      fire: base.fire * s("fire"),
      joy: base.joy * s("joy"),
      shield: base.shield * s("shield"),
      kit: base.kit * s("kit"),
      grenade: base.grenade * s("grenade"),
      k: base.k,
      kJoy: base.k * s("joy"),
      kFire: base.k * s("fire"),
      kShield: base.k * s("shield"),
      kKit: base.k * s("kit"),
      kGrenade: base.k * s("grenade"),
    };
  }

  // raio da parede do escudo: no mesmo celular ela acompanha o
  // soldado maior, senão ficava colada no corpo dele
  private shieldR() {
    return this.opts.mode === "local" ? 56 : SHIELD_R;
  }
  private shieldInnerR() {
    return this.opts.mode === "local" ? 42 : SHIELD_INNER_R;
  }

  // Azul (e o jogador online/robô) joga da ponta de baixo:
  // joystick embaixo à esquerda e o conjunto do polegar
  // direito todo na direita — tiro embaixo, escudo acima
  // dele, granada na diagonal e cura embaixo da granada
  // (b20270101-31: antes a granada ficava quase no centro
  // da ponta, em cima do personagem no nascimento, e a cura
  // no meio da borda, colada nos pés dele; no X1 Local a
  // cura do vermelho ainda caía em cima da granada dele e
  // os botões de cima ficavam atrás do placar). No X1 no
  // mesmo celular o vermelho joga da ponta de cima com o
  // mesmo conjunto girado 180° (joystick na esquerda dele =
  // direita da tela), descido pra baixo da barrinha do
  // placar, sem botão em cima de botão nem do personagem.
  private buttonsFor(p: Player) {
    const local = this.opts.mode === "local";
    if (local) {
      // X1 Local (b20270101-40): conjunto compacto fixo nos
      // cantos da ponta de cada um, igual pros dois e sem o
      // layout salvo do editor (ver controlSizes). Azul embaixo:
      // joystick no canto esquerdo e o polegar direito todo no
      // canto direito (tiro embaixo, escudo acima dele, granada
      // na diagonal e cura ao lado do tiro), centro da ponta
      // livre pro personagem. Vermelho é o mesmo conjunto
      // girado 180° pra ponta de cima, inteiro abaixo da
      // barrinha do placar (HUD_SPACE) — nenhum botão atrás
      // dela, em cima de outro botão ou do personagem.
      const sz = this.controlSizes();
      const joyX = sz.joy + 8;
      const fireX = this.W - (sz.fire + 12);
      const baseY = this.H - (sz.fire + 16);
      // b20270101-42 (dono: "botões muito juntos, voltar
      // posição que tava mais separados"): respiro bem maior
      // entre tiro/escudo/granada/cura, igual ao conjunto
      // espalhado de antes — escudo mais pra cima, granada e
      // cura mais pra esquerda, nenhum encostando no outro
      const shieldY = baseY - (sz.fire + sz.shield + 42);
      const grenadeX = fireX - (sz.fire + sz.grenade + 40);
      const grenadeY = baseY - (sz.fire + 44);
      const kitX = grenadeX;
      const kitY = baseY + 2;
      if (p === this.opp) {
        const topY = HUD_SPACE + sz.fire + 16;
        return {
          jx: this.W - joyX, jy: HUD_SPACE + sz.joy + 10,
          fx: this.W - fireX, fy: topY,
          gx: this.W - fireX, gy: topY + (baseY - shieldY),
          kx: this.W - kitX, ky: topY,
          nx: this.W - grenadeX, ny: topY + (baseY - grenadeY),
        };
      }
      return {
        jx: joyX, jy: this.H - (sz.joy + 10),
        fx: fireX, fy: baseY,
        gx: fireX, gy: shieldY,
        kx: kitX, ky: kitY,
        nx: grenadeX, ny: grenadeY,
      };
    }
    // layout personalizado do editor de botões: posição em fração
    // da tela, valendo em todos os modos. No mesmo celular o
    // vermelho joga com o mesmo layout girado 180° pra ponta dele
    // (justo pros dois). O centro é preso dentro da tela pelo raio
    // do botão, pra nenhum botão sumir pra fora da borda.
    const c = this.opts.controls;
    if (c) {
      const sz = this.controlSizes();
      const flip = local && p === this.opp;
      const at = (id: keyof ControlsLayout, r: number) => {
        const fx = flip ? 1 - c[id].x : c[id].x;
        const fy = flip ? 1 - c[id].y : c[id].y;
        // vermelho do X1 Local: nenhum botão dele atrás da
        // barrinha do placar, mesmo com layout salvo antigo
        const minY = flip ? HUD_SPACE + r * 0.45 : r;
        return {
          x: clamp(fx * this.W, Math.min(r, this.W / 2), Math.max(this.W - r, this.W / 2)),
          y: clamp(
            fy * this.H,
            Math.min(minY, this.H / 2),
            Math.max(this.H - r, this.H / 2),
          ),
        };
      };
      const joy = at("joy", sz.joy);
      const fire = at("fire", sz.fire);
      const shield = at("shield", sz.shield);
      const kit = at("kit", sz.kit);
      const grenade = at("grenade", sz.grenade);
      // b20270101-42 (dono: botões muito juntos, voltar pra
      // posição mais separada): layout salvo antigo com
      // tiro/escudo/granada/cura colados ou um em cima do
      // outro é afastado na partida até sobrar respiro entre
      // eles (desenho e toque usam esta mesma posição);
      // layout já separado não muda nada
      const thumb = [
        { pt: fire, r: sz.fire },
        { pt: shield, r: sz.shield },
        { pt: kit, r: sz.kit },
        { pt: grenade, r: sz.grenade },
      ];
      for (let pass = 0; pass < 10; pass++) {
        let moved = false;
        for (let i = 0; i < thumb.length; i++) {
          for (let j = i + 1; j < thumb.length; j++) {
            const a = thumb[i];
            const b = thumb[j];
            if (!a || !b) continue;
            const minD = a.r + b.r + 30;
            let dx = b.pt.x - a.pt.x;
            let dy = b.pt.y - a.pt.y;
            let d = Math.hypot(dx, dy);
            if (d >= minD) continue;
            if (d < 0.01) { dx = 1; dy = 0; d = 1; }
            const push = ((minD - d) / 2) * (1 / d);
            a.pt.x -= dx * push;
            a.pt.y -= dy * push;
            b.pt.x += dx * push;
            b.pt.y += dy * push;
            moved = true;
          }
        }
        for (const t of thumb) {
          t.pt.x = clamp(t.pt.x, Math.min(t.r, this.W / 2), Math.max(this.W - t.r, this.W / 2));
          t.pt.y = clamp(t.pt.y, Math.min(t.r, this.H / 2), Math.max(this.H - t.r, this.H / 2));
        }
        if (!moved) break;
      }
      return {
        jx: joy.x, jy: joy.y,
        fx: fire.x, fy: fire.y,
        gx: shield.x, gy: shield.y,
        kx: kit.x, ky: kit.y,
        nx: grenade.x, ny: grenade.y,
      };
    }
    // conjunto padrão calculado pelo tamanho real dos
    // botões: nenhum encosta no outro (sobra respiro pros
    // rótulos ESCUDO/GRANADA/CURA/ATIRAR) e a coluna do
    // centro da ponta fica livre pro personagem nascer e
    // andar sem botão em cima dele. Só HUD padrão — layout
    // salvo no perfil entra pelo ramo de cima.
    // b20270101-42 (dono: "botões muito juntos, voltar
    // posição que tava mais separados"): conjunto do polegar
    // direito bem mais espalhado que o compacto da b31 —
    // escudo bem acima do tiro, granada na diagonal longe
    // dos dois e cura à esquerda do tiro, com respiro de
    // verdade entre todos os círculos e os rótulos
    const sz = this.controlSizes();
    // b20270102-2: respiros encolhem junto com os botões
    // (controlFit) pra o conjunto inteiro caber na faixa
    // abaixo da arena, sem mudar a arrumação
    const fit = this.controlFit();
    const joyX = sz.joy + 8;
    const fireX = this.W - (sz.fire + 14);
    const baseY = this.H - (sz.joy + 14 * fit);
    const shieldY = baseY - (sz.fire + sz.shield + 58 * fit);
    const grenadeX = fireX - (sz.fire + sz.grenade + 42 * fit);
    const grenadeY = baseY - (sz.fire + 48 * fit);
    const kitX = fireX - (sz.fire + sz.kit + 44 * fit);
    const kitY = baseY + 10 * fit;
    if (local && p === this.opp) {
      // mesmo conjunto girado 180° pra ponta de cima, com a
      // fileira de cima logo abaixo do placar (HUD_SPACE)
      const topY = HUD_SPACE + sz.joy;
      return {
        jx: this.W - joyX, jy: topY,
        fx: this.W - fireX, fy: topY,
        gx: this.W - fireX, gy: topY + (baseY - shieldY),
        kx: this.W - kitX, ky: topY - (kitY - baseY),
        nx: this.W - grenadeX, ny: topY + (baseY - grenadeY),
      };
    }
    return {
      jx: joyX, jy: baseY,
      fx: fireX, fy: baseY,
      gx: fireX, gy: shieldY,
      kx: kitX, ky: kitY,
      nx: grenadeX, ny: grenadeY,
    };
  }

  private bindInput() {
    this.inputAbort = new AbortController();
    const signal = this.inputAbort.signal;
    window.addEventListener("resize", this.resize, { signal });
    window.addEventListener("keydown", this.onKeyDown, { signal });
    window.addEventListener("keyup", this.onKeyUp, { signal });
    const canvas = this.canvas;
    canvas.addEventListener("pointerdown", (e) => {
      unlockAudio();
      if (this.phase === "menu" || this.phase === "matchEnd" || this.phase === "waiting") return;
      // segura o dedo neste canvas até soltar: o arrasto do joystick
      // continua valendo mesmo se o dedo deslizar pra cima de um botão
      // HTML ou pra fora da borda, em vez de o movimento morrer no meio
      e.preventDefault();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* sem captura, o jogo segue com os eventos normais */
      }
      const x = e.clientX;
      const y = e.clientY;
      // vale o comando mais perto do dedo — o joystick disputa junto,
      // senão um toque pra andar perto do kit cai nele e o
      // soldado não anda. No mesmo celular os botões dos dois disputam.
      const humans = this.opts.mode === "local" ? [this.me, this.opp] : [this.me];
      const sz = this.controlSizes();
      let hit: { p: Player; kind: "fire" | "shield" | "kit" | "grenade" | "joy" } | null = null;
      let hitD = Infinity;
      for (const pl of humans) {
        const b = this.buttonsFor(pl);
        const fd = dist(x, y, b.fx, b.fy);
        const gd = dist(x, y, b.gx, b.gy);
        const kd = dist(x, y, b.kx, b.ky);
        const nd = dist(x, y, b.nx, b.ny);
        const jd = dist(x, y, b.jx, b.jy);
        if (fd < sz.fire + 22 && pl.fireId === null && fd < hitD) { hit = { p: pl, kind: "fire" }; hitD = fd; }
        if (gd < sz.shield + 18 && gd < hitD) { hit = { p: pl, kind: "shield" }; hitD = gd; }
        // área de toque maior que o desenho: botão pequeno, dedo acerta igual
        if (kd < sz.kit + 14 && kd < hitD) { hit = { p: pl, kind: "kit" }; hitD = kd; }
        if (nd < sz.grenade + 16 && nd < hitD) { hit = { p: pl, kind: "grenade" }; hitD = nd; }
        if (jd < sz.joy + 16 && !pl.joy.active && jd < hitD) { hit = { p: pl, kind: "joy" }; hitD = jd; }
      }
      if (hit && hit.kind !== "joy") {
        if (hit.kind === "kit") this.useKit(hit.p);
        else if (hit.kind === "grenade") this.throwGrenade(hit.p);
        else if (hit.kind === "shield") this.activateShield(hit.p);
        else {
          hit.p.firing = true;
          hit.p.fireId = e.pointerId;
        }
        return;
      }
      // toque fora dos botões vira o joystick de quem está naquela
      // metade da tela (embaixo = azul, em cima = vermelho)
      const pl = hit ? hit.p : this.opts.mode === "local" ? (y > this.H / 2 ? this.me : this.opp) : this.me;
      if (!pl.joy.active) {
        pl.joy.active = true;
        pl.joy.id = e.pointerId;
        pl.joy.ox = x;
        pl.joy.oy = y;
        pl.joy.dx = 0;
        pl.joy.dy = 0;
      }
    }, { signal });
    canvas.addEventListener("pointermove", (e) => {
      for (const p of this.players) {
        if (!p.joy.active || p.joy.id !== e.pointerId) continue;
        let dx = e.clientX - p.joy.ox;
        let dy = e.clientY - p.joy.oy;
        let d = Math.sqrt(dx * dx + dy * dy);
        const max = this.controlSizes().joy;
        if (d > max * 1.5) {
          p.joy.ox = e.clientX - (dx / d) * max * 1.5;
          p.joy.oy = e.clientY - (dy / d) * max * 1.5;
          dx = e.clientX - p.joy.ox;
          dy = e.clientY - p.joy.oy;
          d = Math.sqrt(dx * dx + dy * dy);
        }
        if (d > max) {
          dx = (dx / d) * max;
          dy = (dy / d) * max;
        }
        p.joy.dx = dx / max;
        p.joy.dy = dy / max;
      }
    }, { signal });
    const endPointer = (e: PointerEvent) => {
      for (const p of this.players) {
        if (p.joy.id === e.pointerId) {
          p.joy.active = false;
          p.joy.id = null;
          p.joy.dx = 0;
          p.joy.dy = 0;
        }
        if (p.fireId === e.pointerId) {
          p.firing = false;
          p.fireId = null;
        }
      }
    };
    canvas.addEventListener("pointerup", endPointer, { signal });
    canvas.addEventListener("pointercancel", endPointer, { signal });
    // dedo levantado fora do canvas também solta o comando, senão o
    // tiro/joystick fica grudado pra próxima partida
    window.addEventListener("pointerup", endPointer, { signal });
    window.addEventListener("pointercancel", endPointer, { signal });
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (!e.repeat) unlockAudio();
    this.keys[e.key.toLowerCase()] = true;
    if ([" ", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(e.key.toLowerCase())) {
      e.preventDefault();
    }
    if (!e.repeat && (this.phase === "play" || this.phase === "countdown")) {
      const k = e.key.toLowerCase();
      if (k === "g" || k === "e") this.activateShield(this.me);
      if (k === "h" || k === "c" || k === "r") this.useKit(this.me);
      if (k === "q") this.throwGrenade(this.me);
      if (this.opts.mode === "local") {
        if (k === "k") this.activateShield(this.opp);
        if (k === "o") this.useKit(this.opp);
        if (k === "p") this.throwGrenade(this.opp);
      }
    }
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.keys[e.key.toLowerCase()] = false;
  };

  private keyVec(p: Player): { x: number; y: number } {
    let x = 0;
    let y = 0;
    const k = this.keys;
    if (this.opts.mode === "local" && p === this.opp) {
      // vermelho no teclado: setas andam, L/Enter atira
      if (k["arrowleft"]) x -= 1;
      if (k["arrowright"]) x += 1;
      if (k["arrowup"]) y -= 1;
      if (k["arrowdown"]) y += 1;
      p.keyFire = !!(k["l"] || k["enter"]);
    } else {
      if (k["a"] || (this.opts.mode !== "local" && k["arrowleft"])) x -= 1;
      if (k["d"] || (this.opts.mode !== "local" && k["arrowright"])) x += 1;
      if (k["w"] || (this.opts.mode !== "local" && k["arrowup"])) y -= 1;
      if (k["s"] || (this.opts.mode !== "local" && k["arrowdown"])) y += 1;
      p.keyFire = !!(k["f"] || k[" "]);
    }
    const d = Math.sqrt(x * x + y * y);
    if (d > 0) {
      x /= d;
      y /= d;
    }
    return { x, y };
  }

  // direção da tela -> direção do mundo (quem entrou vê o mundo girado)
  private toWorldVec(x: number, y: number) {
    return this.mirrored ? { x: -x, y: -y } : { x, y };
  }

  // ---------- mira grudenta ----------
  private losClear(x1: number, y1: number, x2: number, y2: number): boolean {
    for (const o of this.obstacles) {
      if (!o.dead && segHitsObstacle(x1, y1, x2, y2, o)) return false;
    }
    return true;
  }

  // Mira grudenta sem girar o soldado sozinho: o corpo é desenhado
  // virado pra mira, então a mira só gruda no adversário com o
  // jogador no comando (arrastando o joystick, segurando o tiro ou
  // no teclado). Segurando o tiro o cone é bem largo (~115° pra
  // cada lado pra grudar, e ~158° pra continuar grudado): andando
  // de lado ou na diagonal pra trás desviando, os tiros continuam
  // indo no adversário, sem a mira soltar no meio do strafe. E se
  // ele passar um instante atrás da beirada de uma cobertura, a
  // mira segura mais um pouquinho (lockGrace) em vez de virar pra
  // direção do movimento e mandar o tiro pra longe. Sem atirar o
  // cone volta a ser estreito e adversário atrás nunca vira o
  // personagem pra trás sozinho; pra atirar nele, o jogador vira
  // o joystick pra ele. Sem comando, a mira fica pra onde o
  // joystick deixou o soldado. E ela gira suave até o alvo (dt),
  // sem estalo quando gruda ou solta — atirando grudado ela gira
  // bem mais rápido, pra acompanhar o adversário de perto sem
  // atraso. O escudo é outra coisa: a parede acompanha o
  // adversário pelo ângulo dela (shieldAngle), sem mexer no corpo.
  private updateAim(p: Player, dt = 0) {
    const wasLocked = p.locked;
    if (dt > 0 && p.lockGrace > 0) p.lockGrace -= dt;
    let target = p.angle;
    let firingNow = false;
    p.locked = false;
    const e = this.nearestFoe(p);
    if (!p.dead && !e.dead) {
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= 1) {
        const to = Math.atan2(dy, dx);
        const joyMag = p.joy.active ? Math.sqrt(p.joy.dx * p.joy.dx + p.joy.dy * p.joy.dy) : 0;
        const kv = this.isHuman(p) ? this.keyVec(p) : { x: 0, y: 0 };
        const controlling =
          this.isRobot(p) || p.firing || p.keyFire || joyMag > 0.16 || kv.x !== 0 || kv.y !== 0;
        // atirando, o cone abre pra ~115° pra grudar e ~158° pra
        // não soltar: dá pra andar de lado (até na diagonal pra
        // trás) desviando e o tiro continua pegando no adversário
        // (o robô mantém o cone dele, senão ele atira virado de
        // costas saindo da cobertura)
        firingNow = !this.isRobot(p) && (p.firing || p.keyFire);
        const cone =
          Math.atan2(e.r + 16, d) +
          (firingNow ? (wasLocked ? 2.75 : 2.0) : wasLocked ? 0.85 : 0.42);
        const los = this.losClear(p.x, p.y, e.x, e.y);
        // graça só pra quem já tava grudado e continua atirando:
        // piscada de cobertura não solta a mira, mas adversário
        // escondido de verdade solta quando a graça acaba
        const grace = firingNow && wasLocked && p.lockGrace > 0;
        // o bot sabe onde o jogador tá (visão de cima da arena
        // inteira, igual ao jogador), mas a mira só GRUDA com
        // linha de tiro livre: atrás de parede o laser acompanha
        // a direção da rota (robotInput), nunca atravessa a
        // cobertura nem fica travado mirando numa parede
        const robot = this.isRobot(p);
        const botDiff = robot
          ? scaledDiff(this.opts.difficulty ?? "normal", this.opts.robotSkill ?? 1)
          : null;
        const robotSees = !robot || los;
        if (controlling && robotSees && Math.abs(angleDiff(to, p.angle)) <= cone && (los || grace)) {
          if (robot && botDiff) {
            // mira do bot: com preverMovimento (só o difícil, e só
            // parte do caminho — lead parcial) aponta um pouco à
            // frente de onde o jogador vai estar; sem ele, mira
            // onde o jogador tá agora. O
            // erro erroMiraGraus do nível vai por cima
            const travel = d / WEAPONS[p.weapon].speed;
            target =
              Math.atan2(
                e.y + e.vy * travel * botDiff.lead - p.y,
                e.x + e.vx * travel * botDiff.lead - p.x,
              ) + p.ai.err;
          } else {
            target = to;
          }
          p.locked = true;
          if (los) p.lockGrace = 0.18;
        }
      }
    }
    if (dt > 0) {
      const turn = p.locked && firingNow ? AIM_TURN * 2 : AIM_TURN;
      const diff = angleDiff(target, p.aim);
      p.aim += clamp(diff, -turn * dt, turn * dt);
    }
  }

  private burst(
    x: number, y: number, color: string, n: number, speed: number,
    kindIn: Particle["kind"] = "debris",
  ) {
    // Gráficos Baixo: sem faísca/poeira/fumaça da v188 — o
    // efeito volta a ser o pedacinho simples do visual antigo
    const kind = this.fxHigh() ? kindIn : "debris";
    const count = Math.max(1, Math.round(n * this.particleScale));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (0.3 + Math.random() * 0.7) * speed;
      this.particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: kind === "dust" || kind === "smoke"
          ? 0.55 + Math.random() * 0.65
          : 0.35 + Math.random() * 0.4,
        t: 0, color,
        r: kind === "dust" || kind === "smoke" ? 4 + Math.random() * 5 : 2 + Math.random() * 3,
        kind,
      });
    }
    if (this.particles.length > 150) {
      this.particles.splice(0, this.particles.length - 150);
    }
  }

  // jato de partículas numa direção (cone): é o que faz o
  // impacto parecer de verdade — faísca e poeira voam pra
  // trás, contra a bala, não em círculo perfeito
  private spray(
    x: number, y: number, angle: number, spread: number, color: string,
    n: number, speed: number, kind: Particle["kind"] = "spark",
  ) {
    // jato direcional é efeito da v188: no Baixo não sai
    if (!this.fxHigh()) return;
    const count = Math.max(1, Math.round(n * this.particleScale));
    for (let i = 0; i < count; i++) {
      const a = angle + (Math.random() * 2 - 1) * spread;
      const s = (0.35 + Math.random() * 0.85) * speed;
      this.particles.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: kind === "dust" || kind === "smoke"
          ? 0.5 + Math.random() * 0.6
          : 0.22 + Math.random() * 0.38,
        t: 0, color,
        r: kind === "dust" || kind === "smoke" ? 4 + Math.random() * 5 : 1.4 + Math.random() * 2,
        kind,
      });
    }
    if (this.particles.length > 150) {
      this.particles.splice(0, this.particles.length - 150);
    }
  }

  // impacto de bala em cover/personagem: faíscas rápidas +
  // nuvem de poeira do material, tudo voando pra trás
  // (backAngle = direção contrária à da bala)
  private impactFx(
    x: number, y: number, backAngle: number,
    sparkColor: string, dustColor: string, sparks: number, dust: number,
  ) {
    if (!this.fxHigh()) {
      // Baixo: impacto simples do visual antigo, sem
      // faísca/poeira por material
      this.burst(x, y, dustColor, 7, 150);
      return;
    }
    this.spray(x, y, backAngle, 0.85, sparkColor, sparks, 300, "spark");
    this.spray(x, y, backAngle, 1.15, dustColor, dust, 95, "dust");
    this.spray(x, y, backAngle, 0.7, dustColor, Math.max(2, dust - 2), 190, "debris");
  }

  // luz de cada arena (v188): direção pra onde a sombra cai
  // (dx/dy normalizados), comprimento relativo da sombra e
  // cor da luz ambiente. Base no Deserto = sol quente do
  // deserto; Ferro-Velho = tarde quente; Apocalipse = sol
  // baixo laranja; Porto Pirata = luz dourada de fim de
  // tarde sobre o cais azul, sombra média. Só desenho.
  private arenaLight(): { dx: number; dy: number; len: number; tint: string } {
    if (this.arena === "ferro-velho")
      return { dx: 0.66, dy: 0.75, len: 1.25, tint: "255,196,120" };
    if (this.arena === "pos-apocalipse")
      return { dx: 0.34, dy: 0.94, len: 1.5, tint: "255,150,70" };
    if (this.arena === "porto-pirata")
      return { dx: 0.62, dy: 0.78, len: 1.15, tint: "255,205,120" };
    return { dx: 0.62, dy: 0.78, len: 1.2, tint: "255,205,150" };
  }

  // ---------- escudo curvado (sempre pro lado do adversário) ----------
  // Aperta o botão e nasce uma parede curvada virada pro
  // adversário, e ela fica sempre pro lado dele: gira atrás do
  // rival sozinha, não importa pra onde o soldado anda ou mira.
  // Tem vida própria: tiro do adversário vão destruindo
  // ela (racha conforme apanha), mas dura o bastante pra usar 2
  // kits antes de quebrar. Explosão atrás do arco ainda pega o
  // soldado. Atirar cancela (ver shoot) e apertar o botão de novo
  // religa com a vida que sobrou; desligado ele recarrega aos
  // poucos. Quebrou, só religa depois de recarregar um mínimo. Não
  // muda velocidade de andar nem de atirar. No online cada celular
  // gira a parede dos dois soldados pro adversário dele, então os
  // dois veem o mesmo sem precisar sincronizar ângulo.

  // direção do adversário a partir do soldado
  private foeAngle(p: Player): number {
    const e = this.nearestFoe(p);
    return Math.atan2(e.y - p.y, e.x - p.x);
  }

  // parede nasce já virada pro adversário (sem varrer o mapa)
  private snapShieldToFoe(p: Player) {
    p.shieldAngle = this.foeAngle(p);
  }

  // escudo ligado: parede grudada no adversário como um ímã —
  // sempre virada pra ele na hora, mesmo se o personagem virar pra
  // trás. Só a parede gira; o corpo continua pelo joystick.
  private trackShield(p: Player) {
    if (!p.shieldOn || p.dead) return;
    const e = this.nearestFoe(p);
    if (e.dead) return;
    p.shieldAngle = this.foeAngle(p);
  }

  // o ponto tá dentro do arco do escudo (lado do adversário)?
  private shieldCovers(p: Player, x: number, y: number): boolean {
    return Math.abs(angleDiff(Math.atan2(y - p.y, x - p.x), p.shieldAngle)) <= SHIELD_HALF;
  }

  // faíscas saindo da parede curva (nascer, desligar, quebrar):
  // nascem ao longo do arco e voam pra frente, não em volta
  private shieldBurst(p: Player, color: string, n: number, speed: number) {
    const count = Math.max(1, Math.round(n * this.particleScale));
    const r = (this.shieldInnerR() + this.shieldR()) / 2;
    for (let i = 0; i < count; i++) {
      const a = p.shieldAngle + (Math.random() * 2 - 1) * SHIELD_HALF;
      const s = (0.3 + Math.random() * 0.7) * speed;
      this.particles.push({
        x: p.x + Math.cos(a) * r,
        y: p.y + Math.sin(a) * r,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.35 + Math.random() * 0.4,
        t: 0,
        color,
        r: 2 + Math.random() * 3,
      });
    }
    if (this.particles.length > 130) {
      this.particles.splice(0, this.particles.length - 130);
    }
  }
  private activateShield(p: Player) {
    if ((this.phase !== "play" && this.phase !== "countdown") || p.dead) return;
    p.shieldFlash = 0.25;
    if (p.shieldOn) return; // já tá protegido
    if (p.shieldHp < SHIELD_MIN_HP) {
      // quebrou há pouco: ainda recarregando, não religa na hora
      if (this.isHuman(p)) {
        this.floaters.push({
          x: p.x, y: p.y + this.up() * 52, t: 0, dur: 1.1,
          text: "🛡️ RECARREGANDO…", color: "#fbbf24",
        });
        sDenied();
      }
      return;
    }
    p.shieldOn = true;
    this.snapShieldToFoe(p);
    p.shieldAge = 0;
    p.shieldHit = 0.35;
    this.shieldBurst(p, "#7dd3fc", 22, 210);
    this.shieldBurst(p, "#ffffff", 10, 130);
    // sem o nome "ESCUDO!" flutuante ao ativar (dono
    // pediu pra tirar): fica só o efeito da parede
    sShieldUp();
    if (p === this.me) this.emit({ type: "shield", data: { hp: p.shieldHp / SHIELD_MAX_HP } });
  }

  // cancela o escudo porque o próprio jogador atirou: desliga na
  // hora e apertar o botão de novo religa com a vida que sobrou.
  // `mine` = o tiro saiu deste celular (avisa o rival online).
  private dropShield(p: Player, mine: boolean) {
    if (!p.shieldOn) return;
    p.shieldOn = false;
    p.shieldAge = 0;
    if (!p.dead) {
      this.shieldBurst(p, "#7dd3fc", 16, 170);
      this.shieldBurst(p, "#ffffff", 8, 110);
      if (this.isHuman(p)) {
        this.floaters.push({
          x: p.x, y: p.y + this.up() * 52, t: 0, dur: 1.1,
          text: "🛡️ ESCUDO DESLIGOU", color: "#7dd3fc",
        });
        sShieldDown();
      }
    }
    if (mine && p === this.me) this.emit({ type: "shieldOff", data: {} });
  }

  // tiro batendo na parede: brilho e ondulação nascendo no
  // ponto do impacto, faísca e a parede piscando — dá pra ver onde
  // o tiro pegou e que o escudo segurou
  private shieldBlockFx(p: Player, x: number, y: number) {
    p.shieldHit = 0.3;
    p.shieldRipples.push({ a: Math.atan2(y - p.y, x - p.x), t: 0 });
    if (p.shieldRipples.length > 6) p.shieldRipples.shift();
    this.spray(x, y, Math.atan2(y - p.y, x - p.x), 0.9, "#bae6fd", 8, 300, "spark");
    this.burst(x, y, "#ffffff", 4, 130, "spark");
    const now = performance.now();
    if (now - this.lastShieldPing > 90) {
      this.lastShieldPing = now;
      sShieldBlock();
    }
  }

  // estilhaço do escudo destruído: pedaços da parede voando, aviso
  // na tela e som de vidro quebrando. Não mexe no liga/desliga —
  // quem chama decide (snapshot, evento ou dano local).
  private breakShieldFx(p: Player) {
    this.shieldBurst(p, "#7dd3fc", 30, 320);
    this.shieldBurst(p, "#e0f2fe", 18, 230);
    this.shieldBurst(p, "#ffffff", 10, 150);
    if (!p.dead) {
      this.floaters.push({
        x: p.x, y: p.y + this.up() * 52, t: 0, dur: 1.3,
        text: "🛡️ ESCUDO QUEBROU!", color: "#f87171",
      });
    }
    if (this.isHuman(p)) this.shake = Math.max(this.shake, 6);
    sShieldBreak();
  }

  // tiro do adversário destruindo o escudo: tira da vida
  // dele e devolve o dano que sobrou se quebrar (o resto passa pro
  // soldado). Só roda onde o dano é autoritativo: neste celular
  // (meu escudo no online; os dois no robô/mesmo celular).
  private damageShield(p: Player, amount: number, x: number, y: number): number {
    this.shieldBlockFx(p, x, y);
    p.shieldHp -= amount;
    p.shieldRegenT = SHIELD_REGEN_DELAY;
    if (p.shieldHp > 0) return 0;
    const excess = -p.shieldHp;
    p.shieldHp = 0;
    p.shieldOn = false;
    p.shieldAge = 0;
    p.shieldRipples = [];
    this.breakShieldFx(p);
    if (p === this.me) this.emit({ type: "shieldBreak", data: {} });
    return excess;
  }

  private damageBrick(o: Obstacle, dmg: number, x: number, y: number, report: boolean, backAngle?: number) {
    o.hp -= dmg;
    // rachadura nova entra no cache com um atrasinho, pra não redesenhar
    // o mapa inteiro a cada tiro na parede
    this.bgSoftDirtyAt = performance.now();
    if (backAngle !== undefined) {
      // bala no cover: faísca + poeira/lasca do material pra trás
      this.impactFx(
        x, y, backAngle,
        o.type === "platform" || o.type === "crate" ? "#fde68a" : "#ffb37a",
        o.type === "ruin" ? "#a89a8a" : o.type === "platform" || o.type === "crate" ? "#c98d54" : "#d97757",
        6, 6,
      );
    } else {
      this.burst(x, y, o.type === "ruin" ? "#a89a8a" : o.type === "platform" || o.type === "crate" ? "#c98d54" : "#d97757", 7, 140);
    }
    if (report) this.emit({ type: "wallHit", data: { kind: "brick", id: o.id, dmg, x, y } });
    if (o.hp <= 0) {
      o.dead = true;
      this.bgDirty = true;
      this.burst(o.x + o.w / 2, o.y + o.h / 2, o.type === "ruin" ? "#8a7a68" : o.type === "platform" || o.type === "crate" ? "#a06a38" : "#b4532a", 22, 240);
      this.burst(o.x + o.w / 2, o.y + o.h / 2, "#e7c9a9", 10, 160);
      // nuvem de poeira da queda do cover, subindo e desmanchando
      this.burst(o.x + o.w / 2, o.y + o.h / 2, "#cbb59a", 14, 120, "dust");
      this.shake = Math.max(this.shake, 5);
      beep(120, 0.18, "sawtooth", 0.1, -60);
    } else {
      beep(160, 0.08, "square", 0.06, -70);
    }
  }

  // ---------- kit médico (botão, 5 por round) ----------
  private useKit(p: Player) {
    if (this.phase !== "play" || p.dead) return;
    p.kitFlash = 0.25;
    if (p.kits <= 0 || p.kitCool > 0) {
      if (p.kits <= 0 && this.isHuman(p)) {
        this.floaters.push({ x: p.x, y: p.y + this.up() * 38, t: 0, text: "SEM KIT!", color: "#4ade80" });
      }
      if (this.isHuman(p)) sDenied();
      return;
    }
    if (p.hp >= 100) {
      if (this.isHuman(p)) {
        this.floaters.push({ x: p.x, y: p.y + this.up() * 38, t: 0, text: "VIDA CHEIA!", color: "#bbf7d0" });
        sDenied();
      }
      return;
    }
    const healed = Math.min(KIT_HEAL, 100 - p.hp);
    p.hp += healed;
    p.kits--;
    p.kitCool = 0.6;
    const fy = p === this.me ? p.y + this.up() * 44 : p.y - this.up() * 44;
    this.floaters.push({ x: p.x, y: fy, t: 0, dur: 1.4, text: `🩹 +${healed} VIDA`, color: "#4ade80" });
    this.burst(p.x, p.y, "#4ade80", 22, 190);
    this.burst(p.x, p.y, "#ffffff", 10, 120);
    sHeal();
    // online: a cura já valeu aqui no toque (predição local);
    // avisa pra adiantar o snapshot e o rival ver a vida subir
    if (p === this.me && this.opts.mode === "online") {
      this.opts.onLocalAction?.();
    }
  }

  // ---------- granada (precisa, sem destruir o escudo) ----------
  // Aperta o botão e ela voa em arco mirando no adversário:
  // o alvo já perfil o movimento dele durante o voo (lead),
  // então andando de lado ela cai onde ele vai estar — é a
  // precisão que o dono pediu. O marcador no chão mostra o
  // ponto exato da queda enquanto ela voa, pros dois verem.
  // Voa por cima das coberturas. Arremessar cancela o
  // próprio escudo, igual atirar.
  private throwGrenade(p: Player) {
    if (this.phase !== "play" || p.dead) return;
    p.grenadeFlash = 0.25;
    const foe = this.nearestFoe(p);
    if (p.grenades <= 0 || p.grenadeCool > 0 || foe.dead) {
      if (p.grenades <= 0 && this.isHuman(p)) {
        this.floaters.push({
          x: p.x, y: p.y + this.up() * 38, t: 0, dur: 1.1,
          text: "SEM GRANADA!", color: "#fb923c",
        });
      }
      if (this.isHuman(p)) sDenied();
      return;
    }
    if (p.shieldOn) this.dropShield(p, true);
    const d0 = dist(p.x, p.y, foe.x, foe.y);
    const dur = clamp(d0 / 640, 0.38, 0.95);
    // alvo preciso: onde o adversário vai estar quando ela
    // cair, preso no alcance máximo do arremesso
    let tx = foe.x + foe.vx * dur * 0.92;
    let ty = foe.y + foe.vy * dur * 0.92;
    const dx = tx - p.x;
    const dy = ty - p.y;
    const d = Math.hypot(dx, dy) || 1;
    const reach = clamp(d, 110, GRENADE_RANGE);
    tx = clamp(p.x + (dx / d) * reach, 26, AW - 26);
    ty = clamp(p.y + (dy / d) * reach, 26, AH - 26);
    p.grenades--;
    p.grenadeCool = GRENADE_COOL;
    p.aim = Math.atan2(ty - p.y, tx - p.x);
    this.grenades.push({
      sx: p.x, sy: p.y, tx, ty, x: p.x, y: p.y, t: 0, dur,
      owner: p.slot,
    });
    this.floaters.push({
      x: p.x, y: p.y + this.up() * 52, t: 0, dur: 1.1,
      text: "💣 GRANADA!", color: "#fb923c",
    });
    sGrenadeThrow();
    if (p === this.me) {
      this.emit({
        type: "grenade",
        data: {
          x: Math.round(p.x), y: Math.round(p.y),
          tx: Math.round(tx), ty: Math.round(ty), dur,
        },
      });
    }
  }

  private stepGrenades(dt: number) {
    this.grenades = this.grenades.filter((g) => {
      g.t += dt;
      const f = clamp(g.t / g.dur, 0, 1);
      g.x = g.sx + (g.tx - g.sx) * f;
      g.y = g.sy + (g.ty - g.sy) * f;
      if (f >= 1) {
        this.explodeGrenade(g);
        return false;
      }
      return true;
    });
  }

  // explosão ao cair: clarão, anel de choque, fumaça e dano
  // que cai com a distância do centro. O escudo ligado
  // SEGURA a explosão inteira sem perder vida nenhuma — a
  // granada nunca destrói o escudo (pedido do dono); só
  // pega quem tá sem escudo ou com o centro da explosão
  // atrás do arco. Quem arremessou também apanha (metade)
  // se ficar colado; parceiro de Duo não apanha.
  private explodeGrenade(g: Grenade) {
    const ownerP = this.players[g.owner] ?? this.me;
    this.shake = Math.max(this.shake, 9);
    sExplosion();
    this.burst(g.tx, g.ty, "#fde68a", 26, 380, "spark");
    this.burst(g.tx, g.ty, "#fb923c", 22, 280);
    this.burst(g.tx, g.ty, "#78716c", 16, 160, "debris");
    this.burst(g.tx, g.ty, "#ffffff", 10, 220, "spark");
    // fumaça e poeira da explosão subindo depois do clarão
    this.burst(g.tx, g.ty, "#57534e", 12, 110, "smoke");
    this.burst(g.tx, g.ty, "#cbb59a", 10, 140, "dust");
    if (this.phase !== "play") return;
    for (const target of this.players) {
      if (target.dead) continue;
      const isOwner = target === ownerP;
      if (!isOwner && target.team === ownerP.team) continue;
      const d = dist(g.tx, g.ty, target.x, target.y);
      if (d > GRENADE_BLAST_R + target.r * 0.5) continue;
      const f = clamp(d / GRENADE_BLAST_R, 0, 1);
      let dmg = Math.round(
        GRENADE_DMG_MAX + (GRENADE_DMG_MIN - GRENADE_DMG_MAX) * f,
      );
      if (isOwner) dmg = Math.max(1, Math.round(dmg / 2));
      if (
        !isOwner &&
        target.shieldOn &&
        (d <= 64 || this.shieldCovers(target, g.tx, g.ty))
      ) {
        // escudo segurou: ondulação na parede e aviso, mas a
        // vida do escudo não cai nem um ponto
        const a = Math.atan2(g.ty - target.y, g.tx - target.x);
        const r = (this.shieldInnerR() + this.shieldR()) / 2;
        this.shieldBlockFx(
          target,
          target.x + Math.cos(a) * r,
          target.y + Math.sin(a) * r,
        );
        this.floaters.push({
          x: target.x, y: target.y + this.up() * 52, t: 0, dur: 1.2,
          text: "🛡️ ESCUDO SEGUROU!", color: "#7dd3fc",
        });
        continue;
      }
      if (this.isLocalSim() || target === this.me) {
        this.damage(target, dmg, g.owner, g.tx, g.ty);
      } else {
        // explosão no rival na minha tela: impacto visual; a
        // vida dele cai no celular dele, igual ao tiro
        this.hitFx(target, dmg, g.tx, g.ty);
      }
    }
  }

  // ---------- tiro e dano ----------
  private shoot(p: Player) {
    // atirou no adversário: o escudo cancela na hora (apertar o botão
    // de novo religa com a vida que sobrou). Vale pra todo mundo — jogador,
    // amigo no mesmo celular e robô (todos passam por aqui).
    // Kit não cancela.
    if (p.shieldOn) this.dropShield(p, true);
    const w = WEAPONS[p.weapon];
    // à queima-roupa a bala nasce antes do adversário: com a boca
    // da arma a 54 e os soldados podendo ficar a 36 um do outro, a
    // bala nascia atrás dele e o tiro de perto não pegava
    const foe = this.nearestFoe(p);
    const foeDist = dist(p.x, p.y, foe.x, foe.y);
    const spawnDist = Math.min(w.muzzle, Math.max(20, foeDist - 24));
    // mira grudada de jogador de verdade: o corpo aponta pro
    // adversário na hora do tiro (sem o atraso de um frame da
    // mira girando) e a bala sai mirando um pouco na frente dele,
    // onde ele vai estar quando ela chegar — andando de lado
    // atirando, o tiro acerta em vez de passar atrás dele. O
    // robô continua mirando do jeito dele (erro por dificuldade).
    let baseAim = p.aim;
    if (p.locked && !this.isRobot(p) && !foe.dead) {
      p.aim = Math.atan2(foe.y - p.y, foe.x - p.x);
      const travel = foeDist / w.speed;
      const lead = w.pellets > 1 ? 1 : 0.85;
      baseAim = Math.atan2(
        foe.y + foe.vy * travel * lead - p.y,
        foe.x + foe.vx * travel * lead - p.x,
      );
    }
    // a bala nunca nasce do outro lado de uma cobertura: colado
    // num cover fino (parede de ~30, boca da arma a 54), ela
    // nascia atrás dele e pegava quem tava protegido. Se o
    // caminho até a boca da arma cruza um cover, a bala nasce
    // um pouquinho antes da face dele e bate no cover, como
    // qualquer tiro de frente pra parede
    let muzzleDist = spawnDist;
    for (const o of this.obstacles) {
      if (o.dead) continue;
      const d = rayObstacleDist(p.x, p.y, Math.cos(baseAim), Math.sin(baseAim), o);
      if (d < muzzleDist) muzzleDist = Math.max(6, d - 2);
    }
    const gx = p.x + Math.cos(baseAim) * muzzleDist;
    const gy = p.y + Math.sin(baseAim) * muzzleDist;
    const home = p.locked && w.pellets === 1 ? (this.isRobot(p) ? scaledDiff(this.opts.difficulty ?? "normal", this.opts.robotSkill ?? 1).home : 8.5) : 0;
    const spawned: Bullet[] = [];
    for (let i = 0; i < w.pellets; i++) {
      const a = baseAim + (w.pellets > 1 ? (i / (w.pellets - 1) - 0.5) * w.spread + (Math.random() - 0.5) * 0.03 : (Math.random() - 0.5) * w.spread);
      const bl: Bullet = {
        x: gx, y: gy, vx: Math.cos(a) * w.speed, vy: Math.sin(a) * w.speed,
        owner: p.slot, life: w.life, homing: home > 0, home,
        speed: w.speed, dmg: w.dmg, wdmg: w.wdmg,
      };
      spawned.push(bl);
      this.bullets.push(bl);
    }
    // clarão do disparo: faíscas pra frente, fumacinha saindo
    // do cano e a cápsula ejetada de lado (só visual, leve)
    this.spray(gx, gy, baseAim, 0.5, p.reward === 2 ? "#facc15" : p.reward === 1 ? "#38bdf8" : "#fde68a", p.weapon === "escopeta" ? 12 : 6, p.weapon === "escopeta" ? 300 : 240, "spark");
    this.spray(gx, gy, baseAim, 0.35, "#cbd5e1", p.weapon === "escopeta" ? 5 : 3, 70, "smoke");
    this.spray(p.x + Math.cos(baseAim) * 18, p.y + Math.sin(baseAim) * 18, baseAim + Math.PI / 2 + 0.5, 0.3, "#d4af37", 2, 150, "debris");
    p.muzzle = p.weapon === "escopeta" ? 0.16 : 0.09;
    if (p.weapon === "escopeta") sShotgun();
    else sShoot(w.soundRate);
    if (p === this.me) {
      this.emit({
        type: "shot",
        data: {
          bullets: spawned.map((b) => ({
            x: Math.round(b.x), y: Math.round(b.y),
            vx: Math.round(b.vx), vy: Math.round(b.vy),
            life: b.life, homing: b.homing, home: b.home,
            speed: b.speed, dmg: b.dmg, wdmg: b.wdmg,
          })),
        },
      });
    }
  }

  // impacto no soldado: piscada vermelha, faíscas no ponto do tiro
  // e o número do dano pulando. Leve de propósito (poucas partículas,
  // sem sombra/blur) pra não pesar no celular.
  private hitFx(p: Player, amount: number, x: number, y: number) {
    p.flash = 0.22;
    p.hitAngle = Math.atan2(y - p.y, x - p.x);
    if (!this.fxHigh()) {
      // Baixo: impacto simples do visual antigo
      this.burst(x, y, "#ef4444", 8, 190);
    }
    // impacto espirrando pra fora do corpo + poeira da roupa
    this.spray(x, y, p.hitAngle, 0.9, "#ef4444", 8, 280, "spark");
    this.spray(x, y, p.hitAngle, 1.1, "#fca5a5", 4, 170, "debris");
    this.spray(x, y, p.hitAngle, 1.2, "#d6c7a8", 4, 80, "dust");
    this.burst(x, y, "#ffffff", 3, 150, "spark");
    this.floaters.push({
      x: p.x, y: p.y + this.up() * 38, t: 0, dur: 0.9,
      text: `-${amount}`, color: "#f87171", big: true,
    });
    sGrunt(amount);
  }

  private damage(p: Player, amount: number, from: number, x?: number, y?: number) {
    if (p.dead || this.phase !== "play") return;
    // sem guarda total de escudo aqui: quem decide é a colisão —
    // tiro do adversário morre na parede curva, que fica sempre
    // virada pra ele (stepBullets); explosão atrás do arco ainda
    // pega o soldado mesmo de escudo ligado
    // online: só o meu celular tira a minha vida (o do rival, o dele)
    if (this.opts.mode === "online" && p !== this.me) return;
    // bot que tomou dano troca o lado do desvio, não fica
    // previsível (a posição de quem atirou ele já conhece: a
    // navegação enxerga a arena inteira de cima). Desde a v228
    // vale pro fácil também: apanhou, ele muda o desvio em vez
    // de continuar andando pro mesmo lado tomando tiro
    if (this.isRobot(p)) {
      const attacker = this.players[from];
      if (attacker && attacker.team !== p.team && !attacker.dead) {
        p.ai.strafe *= -1;
      }
    }
    p.hp -= amount;
    this.shake = Math.max(this.shake, 4);
    this.hitFx(p, amount, x ?? p.x, y ?? p.y);
    if (p.hp <= 0) {
      p.hp = 0;
      p.dead = true;
      this.shake = 12;
      sDie();
      this.burst(p.x, p.y, p.color, 42, 320);
      this.burst(p.x, p.y, "#ffffff", 18, 220);
      if (this.opts.mode === "online") {
        if (p === this.me) this.emit({ type: "death", data: {} });
      } else if (this.opts.mode === "duo") {
        // Duo: caiu um, o parceiro continua; a rodada só acaba
        // quando um duo inteiro cai, e o ponto vai pro time
        if (!this.teamAlive(p.team)) {
          if (p.team === 1) this.me.score++;
          else this.opp.score++;
          this.phase = "roundEnd";
          this.roundEndT = 1.7;
        } else {
          this.floaters.push({
            x: p.x, y: p.y + this.up() * 52, t: 0, dur: 1.2,
            text: p.team === 0 ? "💀 TEU DUO CAIU!" : "💀 RIVAL CAIU!",
            color: p.team === 0 ? "#f87171" : "#4ade80",
          });
        }
      } else {
        const scorer = this.players[from === p.slot ? 1 - p.slot : from];
        if (scorer) scorer.score++;
        this.phase = "roundEnd";
        this.roundEndT = 1.7;
      }
    }
  }

  // ---------- robô (treino sozinho) ----------
  // Navegação A* na grade do mapa (pedido do dono, 2026-12-27):
  // pra NAVEGAÇÃO o bot tem a mesma visão de cima da arena
  // inteira que o jogador — ele sabe a posição ATUAL do
  // adversário o tempo todo, sem limite de distância de visão
  // nem última posição conhecida/varredura. Sem linha de tiro
  // ele calcula a menor rota contornando tijolos/caixas/
  // barreiras até o adversário e segue a rota, recalculando a
  // cada ~0,4s (e antes se o destino andar muito). O combate
  // continua justo: atirar exige linha de tiro livre, com
  // reação/erro/cadência do nível; sem linha de tiro a mira e
  // o laser acompanham a direção do próximo ponto da rota,
  // nunca travados mirando reto numa parede ou pra borda
  // oposta (o print do dono: bot embaixo da fileira de tijolos
  // do meio com o laser reto pra esquerda e ele em cima à
  // direita). Vale pro Contra Bot, pra queda da Ranqueada
  // contra Bot e pros três bots do Duo, tudo 100% local.
  //
  // Grade de células de 12px (60×107): célula bloqueada se o
  // centro dela fica a menos do raio do corpo de uma cobertura
  // (ou fora da arena) — a rota só passa onde o bot realmente
  // cabe, inclusive na fresta exata da largura do corpo na
  // lateral de um cover. Célula perto de parede paga custo
  // extra no A*, então entre duas aberturas ele prefere a mais
  // larga/central e não raspa quina à toa; a fresta exata só
  // entra quando é o único caminho. A grade fica em cache e
  // só refaz quando a arena muda ou uma parede cai: cada
  // recálculo é um A* leve sobre 6,4 mil células, sem travar
  // celular fraco (os bots do Duo recalculam escalonados).
  private navGrid(p: Player, pad = p.r) {
    const cell = 12;
    const cols = Math.ceil(AW / cell);
    const rows = Math.ceil(AH / cell);
    const dead = this.obstacles.filter((o) => o.dead).map((o) => o.id).join(",");
    const key = `${this.arena}|${pad}|${dead}`;
    const cached = this.navCache.get(key);
    if (cached) return { blocked: cached.blocked, costAdd: cached.costAdd, cols, rows, cell };
    const blocked = new Uint8Array(cols * rows);
    const near = new Uint8Array(cols * rows);
    // borda da arena: centro fora do alcance do corpo é parede
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cell + cell / 2;
        const y = r * cell + cell / 2;
        if (x < p.r || x > AW - p.r || y < p.r || y > AH - p.r) blocked[r * cols + c] = 1;
      }
    }
    // marca um retângulo expandido de `pad` na grade: pad = raio
    // bloqueia (o corpo não cabe), pads maiores só encarecem
    const mark = (pad: number, tier: number) => {
      for (const o of this.obstacles) {
        if (o.dead) continue;
        // peça girada: varre a caixa que contém a diagonal e
        // testa cada célula no quadro da peça
        const reach = o.rot ? Math.hypot(o.w, o.h) / 2 : 0;
        const ocx = o.x + o.w / 2;
        const ocy = o.y + o.h / 2;
        const bx0 = o.rot ? ocx - reach : o.x;
        const bx1 = o.rot ? ocx + reach : o.x + o.w;
        const by0 = o.rot ? ocy - reach : o.y;
        const by1 = o.rot ? ocy + reach : o.y + o.h;
        const c0 = Math.max(0, Math.floor((bx0 - pad) / cell));
        const c1 = Math.min(cols - 1, Math.floor((bx1 + pad) / cell));
        const r0 = Math.max(0, Math.floor((by0 - pad) / cell));
        const r1 = Math.min(rows - 1, Math.floor((by1 + pad) / cell));
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            const x = c * cell + cell / 2;
            const y = r * cell + cell / 2;
            const l = obstacleLocal(o, x, y);
            if (l.x > o.x - pad && l.x < o.x + o.w + pad && l.y > o.y - pad && l.y < o.y + o.h + pad) {
              const i = r * cols + c;
              if (tier === 0) blocked[i] = 1;
              else if (!blocked[i] && (near[i] ?? 0) < tier) near[i] = tier;
            }
          }
        }
      }
    };
    mark(pad + 12, 1);
    mark(pad + 6, 2);
    mark(pad, 0);
    // custo extra por proximidade de parede, pré-computado
    const costAdd = new Float32Array(cols * rows);
    for (let i = 0; i < near.length; i++) {
      costAdd[i] = near[i] === 2 ? 1.4 : near[i] === 1 ? 0.5 : 0;
    }
    if (this.navCache.size > 4) this.navCache.clear();
    this.navCache.set(key, { blocked, costAdd });
    return { blocked, costAdd, cols, rows, cell };
  }

  // célula livre mais perto de um ponto (o bot ou o adversário
  // encostados numa cobertura caem em célula bloqueada): busca
  // em anéis a partir da célula do ponto, sem varrer a grade
  private navNearestFree(
    blocked: Uint8Array, cols: number, rows: number, cell: number, x: number, y: number,
  ): number {
    const cc = clamp(Math.floor(x / cell), 0, cols - 1);
    const cr = clamp(Math.floor(y / cell), 0, rows - 1);
    for (let ring = 0; ring < Math.max(cols, rows); ring++) {
      let best = -1;
      let bestD = Infinity;
      for (let r = cr - ring; r <= cr + ring; r++) {
        for (let c = cc - ring; c <= cc + ring; c++) {
          if (Math.max(Math.abs(c - cc), Math.abs(r - cr)) !== ring) continue;
          if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
          const i = r * cols + c;
          if (blocked[i]) continue;
          const d = dist(x, y, c * cell + cell / 2, r * cell + cell / 2);
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  // o trecho reto cabe pro corpo inteiro? (segmento contra as
  // coberturas expandidas de `grow`: grow >= raio garante que
  // andando reto ele não raspa nem enrosca na quina)
  private navSegClear(x1: number, y1: number, x2: number, y2: number, grow: number): boolean {
    for (const o of this.obstacles) {
      if (o.dead) continue;
      if (segHitsObstacle(x1, y1, x2, y2, o, grow)) {
        return false;
      }
    }
    return true;
  }

  // A* do bot até o destino (posição atual do adversário,
  // ponto de cobertura ou abertura intermediária): guarda a
  // rota inteira em ai.path pra ele seguir ponto a ponto.
  // Custos: perto de parede encarece (prefere abertura larga),
  // célula da rota anterior barateia um pouco (não fica
  // pingando de um lado pro outro da parede central quando o
  // jogador se mexe) e o disco do anti-travamento encarece
  // muito (força outra abertura, mas sem fechar a única
  // passagem que existe). Sem rota até o destino (adversário
  // num cantinho fechado), a rota vai até a célula alcançável
  // mais perto dele — nunca empurra a parede andando reto.
  private robotPlanPath(p: Player, goalX: number, goalY: number) {
    const ai = p.ai;
    ai.pathGoalX = goalX;
    ai.pathGoalY = goalY;
    ai.repathT = 0.4;
    ai.pathI = 0;
    // campo aberto: reto até o destino, sem grade
    if (this.navSegClear(p.x, p.y, goalX, goalY, p.r + 1)) {
      ai.path = [{ x: goalX, y: goalY }];
      ai.pathCells = [];
      ai.tx = goalX;
      ai.ty = goalY;
      return;
    }
    // uma tentativa de A* com a folga dada; devolve as células
    // da rota (ou até a célula alcançável mais perto do
    // destino, se ele tiver fechado)
    const attempt = (pad: number) => {
      const { blocked, costAdd, cols, rows, cell } = this.navGrid(p, pad);
      const start = this.navNearestFree(blocked, cols, rows, cell, p.x, p.y);
      const goal = this.navNearestFree(blocked, cols, rows, cell, goalX, goalY);
      if (start < 0 || goal < 0) return null;
      const gc = goal % cols;
      const gr = Math.floor(goal / cols);
      const heur = (i: number) => {
        const dc = Math.abs((i % cols) - gc);
        const dr = Math.abs(Math.floor(i / cols) - gr);
        return Math.max(dc, dr) + 0.4142 * Math.min(dc, dr);
      };
      const size = cols * rows;
      if (!this.navG || this.navG.length !== size) {
        this.navG = new Float32Array(size);
        this.navCame = new Int32Array(size);
        this.navClosed = new Uint8Array(size);
        this.navOldStamp = new Uint32Array(size);
      }
      const gScore = this.navG.fill(Infinity);
      const came = (this.navCame as Int32Array).fill(-1);
      const closed = (this.navClosed as Uint8Array).fill(0);
      const oldStamp = this.navOldStamp as Uint32Array;
      const stamp = ++this.navStamp;
      for (const c of ai.pathCells) if (c >= 0 && c < size) oldStamp[c] = stamp;
      // heap binário simples de (f, célula) em arrays tipados
      const heapF = this.navHeapF;
      const heapI = this.navHeapI;
      let heapN = 0;
      const push = (f: number, i: number) => {
        let n = heapN++;
        heapF[n] = f;
        heapI[n] = i;
        while (n > 0) {
          const parent = (n - 1) >> 1;
          if ((heapF[parent] ?? 0) <= (heapF[n] ?? 0)) break;
          const tf = heapF[parent] ?? 0;
          heapF[parent] = heapF[n] ?? 0;
          heapF[n] = tf;
          const ti = heapI[parent] ?? 0;
          heapI[parent] = heapI[n] ?? 0;
          heapI[n] = ti;
          n = parent;
        }
      };
      const pop = (): number => {
        const top = heapI[0] ?? -1;
        heapN--;
        if (heapN > 0) {
          heapF[0] = heapF[heapN] ?? 0;
          heapI[0] = heapI[heapN] ?? 0;
          let n = 0;
          for (;;) {
            const l = n * 2 + 1;
            const r = l + 1;
            let m = n;
            if (l < heapN && (heapF[l] ?? 0) < (heapF[m] ?? 0)) m = l;
            if (r < heapN && (heapF[r] ?? 0) < (heapF[m] ?? 0)) m = r;
            if (m === n) break;
            const tf = heapF[m] ?? 0;
            heapF[m] = heapF[n] ?? 0;
            heapF[n] = tf;
            const ti = heapI[m] ?? 0;
            heapI[m] = heapI[n] ?? 0;
            heapI[n] = ti;
            n = m;
          }
        }
        return top;
      };
      gScore[start] = 0;
      push(heur(start), start);
      let best = start;
      let bestH = heur(start);
      while (heapN > 0) {
        const cur = pop();
        if (cur < 0 || closed[cur]) continue;
        closed[cur] = 1;
        const h = heur(cur);
        if (h < bestH) {
          bestH = h;
          best = cur;
        }
        if (cur === goal) break;
        const cc = cur % cols;
        const cr = Math.floor(cur / cols);
        for (let k = 0; k < 8; k++) {
          const dc = NAV_DIRS[k * 2] ?? 0;
          const dr = NAV_DIRS[k * 2 + 1] ?? 0;
          const nc = cc + dc;
          const nr = cr + dr;
          if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
          const ni = nr * cols + nc;
          if (blocked[ni] || closed[ni]) continue;
          // diagonal não corta o canto da cobertura
          if (dc !== 0 && dr !== 0 && (blocked[cr * cols + nc] || blocked[nr * cols + cc])) continue;
          let cost = (dc !== 0 && dr !== 0 ? 1.4142 : 1) + (costAdd[ni] ?? 0);
          if (ai.avoidT > 0) {
            const ax = nc * cell + cell / 2 - ai.avoidX;
            const ay = nr * cell + cell / 2 - ai.avoidY;
            const ad = Math.sqrt(ax * ax + ay * ay);
            if (ad < ai.avoidR) cost += 4 + 14 * (1 - ad / ai.avoidR);
          }
          if (oldStamp[ni] === stamp) cost *= 0.8;
          const g = (gScore[cur] ?? Infinity) + cost;
          if (g < (gScore[ni] ?? Infinity)) {
            gScore[ni] = g;
            came[ni] = cur;
            const hdc = Math.abs(nc - gc);
            const hdr = Math.abs(nr - gr);
            push(g + Math.max(hdc, hdr) + 0.4142 * Math.min(hdc, hdr), ni);
          }
        }
      }
      const reached = came[goal] !== -1 || goal === start;
      const end = reached ? goal : best;
      const cells: number[] = [];
      for (let cur = end; cur !== -1; cur = came[cur] ?? -1) {
        cells.push(cur);
        if (cur === start) break;
      }
      cells.reverse();
      return { cells, reached, bestH, cols, cell };
    };
    let plan = attempt(p.r);
    if (!plan || (!plan.reached && plan.bestH > 2)) {
      // não alcançou com a folga do corpo inteiro: pode ser um
      // bolso cuja única saída é uma fresta que o corpo passa
      // (ex.: Pós-Apocalipse, entre a ruína da base e os
      // escombros do meio sobram ~43px), mas nenhum centro de
      // célula de 12px cai na faixa livre. Tenta com folga um
      // pouco menor só pra enxergar essa saída — andando, a
      // colisão desliza o corpo pela fresta de verdade. Se
      // nem assim alcançar, fica a rota que chegou mais perto.
      const squeeze = attempt(p.r - 4);
      if (squeeze && (squeeze.reached || !plan || squeeze.bestH < plan.bestH)) {
        plan = squeeze;
      }
    }
    if (!plan) {
      ai.path = [{ x: goalX, y: goalY }];
      ai.pathCells = [];
      ai.tx = goalX;
      ai.ty = goalY;
      return;
    }
    const { cells, reached, cols, cell } = plan;
    const path = cells.map((i) => ({
      x: (i % cols) * cell + cell / 2,
      y: Math.floor(i / cols) * cell + cell / 2,
    }));
    const lastPt = path[path.length - 1];
    if (
      reached &&
      lastPt &&
      (dist(lastPt.x, lastPt.y, goalX, goalY) < 44 ||
        this.navSegClear(lastPt.x, lastPt.y, goalX, goalY, p.r - 2))
    ) {
      path.push({ x: goalX, y: goalY });
    }
    ai.path = path;
    ai.pathCells = cells;
    const first = path[0] ?? { x: goalX, y: goalY };
    ai.tx = first.x;
    ai.ty = first.y;
  }

  // segue a rota guardada até o destino: recalcula a cada
  // ~0,4s, antes se o destino andar >72px, e mira no ponto
  // mais longe da rota que ele alcança andando reto sem raspar
  // cobertura (contorna suave, sem andar de célula em célula).
  // Devolve a direção do movimento e se já chegou.
  private robotNavFollow(
    p: Player, goalX: number, goalY: number,
  ): { mx: number; my: number; arrived: boolean } {
    const ai = p.ai;
    const goalMoved = dist(goalX, goalY, ai.pathGoalX, ai.pathGoalY);
    if (
      ai.path.length === 0 ||
      ai.repathT <= 0 ||
      (goalMoved > 72 && ai.repathT <= 0.22)
    ) {
      this.robotPlanPath(p, goalX, goalY);
    }
    if (dist(p.x, p.y, goalX, goalY) < 40) {
      ai.tx = goalX;
      ai.ty = goalY;
      return { mx: 0, my: 0, arrived: true };
    }
    while (
      ai.pathI < ai.path.length - 1 &&
      dist(p.x, p.y, ai.path[ai.pathI]?.x ?? goalX, ai.path[ai.pathI]?.y ?? goalY) < 26
    ) {
      ai.pathI++;
    }
    let target = ai.path[ai.pathI] ?? { x: goalX, y: goalY };
    for (let j = ai.pathI; j < ai.path.length; j++) {
      const pt = ai.path[j];
      if (!pt || dist(p.x, p.y, pt.x, pt.y) > 160) break;
      if (!this.navSegClear(p.x, p.y, pt.x, pt.y, p.r + 1)) break;
      target = pt;
      ai.pathI = j;
    }
    ai.tx = target.x;
    ai.ty = target.y;
    const dx = target.x - p.x;
    const dy = target.y - p.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    const lastPt = ai.path[ai.path.length - 1];
    // chegou de verdade: em cima do último ponto da rota e
    // perto do destino (o último ponto da grade pode ficar a
    // uns 40px do adversário atrás da quina — parar ali sem
    // linha de tiro era o bot travado atrás da parede; nesse
    // caso quem resolve é a espiada, com arrived=true só
    // quando ele já tá em cima desse ponto)
    const atEnd =
      ai.pathI >= ai.path.length - 1 &&
      lastPt !== undefined &&
      dist(p.x, p.y, lastPt.x, lastPt.y) < 10;
    if (d < 8 || atEnd) return { mx: 0, my: 0, arrived: true };
    return { mx: dx / d, my: dy / d, arrived: false };
  }

  // ponto de espiada: chegou do lado do adversário mas a linha
  // de tiro ainda tá tampada pela quina da cobertura — escolhe
  // um ponto livre perto dele de onde a linha abre, em vez de
  // ficar parado atrás da parede
  private robotPeekPoint(p: Player, e: Player): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null;
    let bestScore = Infinity;
    for (const radius of [80, 120, 170]) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const x = clamp(e.x + Math.cos(a) * radius, p.r + 2, AW - p.r - 2);
        const y = clamp(e.y + Math.sin(a) * radius, p.r + 2, AH - p.r - 2);
        if (!this.navSegClear(x, y, x, y, p.r)) continue;
        if (!this.losClear(x, y, e.x, e.y)) continue;
        if (dist(p.x, p.y, x, y) < 42) continue;
        const score = dist(p.x, p.y, x, y) + Math.abs(radius - 110) * 0.3;
        if (score < bestScore) {
          bestScore = score;
          best = { x, y };
        }
      }
    }
    return best;
  }

  // folga do centro do corpo num ponto: distância até a
  // cobertura ou borda da arena mais perto (>= raio = o corpo
  // inteiro cabe ali sem raspar)
  private robotClearance(x: number, y: number): number {
    let clearance = Math.min(x, AW - x, y, AH - y);
    for (const o of this.obstacles) {
      if (o.dead) continue;
      const l = obstacleLocal(o, x, y);
      const nx = clamp(l.x, o.x, o.x + o.w);
      const ny = clamp(l.y, o.y, o.y + o.h);
      clearance = Math.min(clearance, dist(l.x, l.y, nx, ny));
      if (clearance <= 0) break;
    }
    return clearance;
  }

  // desvio de parede em combate: a direção que ele quer andar
  // (recuar pra distância boa da arma ou desviar de lado)
  // aponta pra dentro de uma parede/canto — o fácil, que
  // quase nunca desvia de lado, ficava empurrando a parede
  // parado no canto da arena, sem sair do lugar. Se o
  // caminho reto tá tampado logo à frente, gira a direção
  // pro lado aberto mais perto do que ele queria, deslizando
  // ao longo da parede até sair do canto. O lado preferido
  // acompanha o strafe atual pra ele não ficar pingando de
  // um lado pro outro a cada frame.
  private robotSteer(p: Player, mx: number, my: number): { mx: number; my: number } {
    const mag = Math.sqrt(mx * mx + my * my);
    if (mag < 0.25) return { mx, my };
    const base = Math.atan2(my, mx);
    const fits = (a: number, probe: number) =>
      this.robotClearance(p.x + Math.cos(a) * probe, p.y + Math.sin(a) * probe) >= p.r - 2;
    if (fits(base, 34) && fits(base, 64)) return { mx, my };
    let best: { mx: number; my: number } | null = null;
    let bestScore = -Infinity;
    for (const relDeg of [35, -35, 70, -70, 110, -110, 150, -150, 180]) {
      const rel = (relDeg * Math.PI) / 180;
      const a = base + rel;
      const clearNear = this.robotClearance(p.x + Math.cos(a) * 34, p.y + Math.sin(a) * 34);
      const clearFar = this.robotClearance(p.x + Math.cos(a) * 64, p.y + Math.sin(a) * 64);
      const open = clearNear >= p.r - 2 && clearFar >= p.r - 2;
      const score =
        (open ? 100 : 0) +
        Math.cos(rel) * 22 +
        Math.min(clearFar, 70) * 0.35 +
        (Math.sign(relDeg) === p.ai.strafe ? 7 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = { mx: Math.cos(a) * mag, my: Math.sin(a) * mag };
      }
    }
    return best ?? { mx, my };
  }

  // anti-travamento: tentando andar mas quase sem sair do
  // lugar por ~0,7s (enroscou numa quina/parede, seguindo a
  // rota ou recuando em combate contra a parede do canto) →
  // afasta ele da parede pra um lado aberto por um instante.
  // Na rota, limpa o caminho e força um novo com custo alto
  // onde ele travou, passando por outra abertura (central ou
  // lateral); travou de novo logo em seguida, o destino
  // intermediário vira a abertura do lado do adversário. Em
  // combate ele continua encarando (e podendo atirar no)
  // adversário enquanto sai do canto, e troca o lado do
  // desvio pra não voltar pro mesmo canto.
  private robotUnstuck(p: Player, e: Player, combat = false, pushX = 0, pushY = 0) {
    const ai = p.ai;
    ai.stuckCount++;
    if (!combat) {
      ai.avoidX = ai.tx;
      ai.avoidY = ai.ty;
      ai.avoidR = Math.min(150, 75 + ai.stuckCount * 30);
      ai.avoidT = 3;
    }
    ai.path = [];
    ai.pathCells = [];
    ai.pathI = 0;
    ai.repathT = 0;
    // direção de fuga: a mais aberta (folga conferida no
    // caminho inteiro, não só no ponto final — sair pelo
    // canto aberto, não atravessando a quina), levemente a
    // favor do destino na rota / afastando em combate, e
    // contra a direção em que ele tava empurrando
    const toGoal = Math.atan2(e.y - p.y, e.x - p.x);
    const pushing = combat
      ? Math.atan2(pushY, pushX)
      : Math.atan2(ai.ty - p.y, ai.tx - p.x);
    let bestDir = toGoal;
    let bestScore = -Infinity;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const clearance = Math.min(
        this.robotClearance(p.x + Math.cos(a) * 32, p.y + Math.sin(a) * 32),
        this.robotClearance(p.x + Math.cos(a) * 64, p.y + Math.sin(a) * 64),
        80,
      );
      const score =
        clearance +
        Math.cos(angleDiff(a, toGoal)) * (combat ? -10 : 18) -
        Math.cos(angleDiff(a, pushing)) * 12;
      if (score > bestScore) {
        bestScore = score;
        bestDir = a;
      }
    }
    ai.escapeX = Math.cos(bestDir);
    ai.escapeY = Math.sin(bestDir);
    ai.escapeT = combat ? 0.5 : 0.35;
    if (combat) ai.strafe *= -1;
    ai.stuckX = p.x;
    ai.stuckY = p.y;
    ai.stuckWinT = 0;
    if (!combat && ai.stuckCount >= 2 && ai.flankCoolT <= 0 && ai.mode !== "cover") {
      const lanes = [120, AW / 2, AW - 120].filter((lane) => Math.abs(lane - p.x) > 60);
      const lane = lanes.reduce(
        (bestLane, l) =>
          Math.abs(l - e.x) + Math.abs(l - p.x) <
          Math.abs(bestLane - e.x) + Math.abs(bestLane - p.x)
            ? l
            : bestLane,
        lanes[0] ?? AW / 2,
      );
      ai.flankX = lane;
      ai.flankY = clamp(p.y, p.r + 10, AH - p.r - 10);
      ai.flankT = 3.5;
      ai.flankCoolT = 6;
      ai.stuckCount = 0;
    }
  }

  private robotCoverPoint(p: Player, threatX: number, threatY: number) {
    let best: { x: number; y: number } | null = null;
    let bestScore = Infinity;
    for (const o of this.obstacles) {
      if (o.dead) continue;
      const cx = o.x + o.w / 2;
      const cy = o.y + o.h / 2;
      const dx = cx - threatX;
      const dy = cy - threatY;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const px = clamp(cx + (dx / d) * (Math.max(o.w, o.h) / 2 + 48), p.r + 4, AW - p.r - 4);
      const py = clamp(cy + (dy / d) * (Math.max(o.w, o.h) / 2 + 48), p.r + 4, AH - p.r - 4);
      // recuo de verdade: cobertura que deixa ele MAIS perto da
      // ameaça do que ele já tá paga caro — ele quebra a linha
      // de tiro andando pra trás, não avançando pra cima do tiro
      const closerToThreat = Math.max(
        0,
        dist(p.x, p.y, threatX, threatY) - dist(px, py, threatX, threatY),
      );
      const score =
        dist(p.x, p.y, px, py) +
        closerToThreat * 0.9 +
        (this.losClear(threatX, threatY, px, py) ? 600 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = { x: px, y: py };
      }
    }
    return best;
  }

  private robotInput(p: Player, dt: number) {
    const difficulty = this.opts.difficulty ?? "normal";
    const ai = p.ai;
    const e = this.nearestFoe(p);
    // força do robô (patentes baixas < 1): além dos números do
    // scaledDiff, ela também diminui a esperteza dele — fugir pra
    // cobertura e se curar com kit
    const skill = Math.min(1, Math.max(0.3, this.opts.robotSkill ?? 1));
    const D = scaledDiff(difficulty, skill);
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const los = !e.dead && this.losClear(p.x, p.y, e.x, e.y);
    // pra NAVEGAÇÃO ele enxerga a arena inteira de cima igual
    // ao jogador: sabe a posição ATUAL do adversário o tempo
    // todo e a rota A* mira sempre nela. "sees" é outra coisa:
    // linha de tiro livre, que é o que libera atirar/mirar
    // grudado (com o tempoReacao do nível contando desde que a
    // linha abriu) — nada de tiro através da parede. Sem linha
    // o relógio de reação decai em vez de zerar: piscada de
    // quina enquanto ele recua/desvia não apaga a reação toda
    // (senão o fácil nunca atirava), mas escondido de verdade
    // ele volta a precisar reagir do zero
    const sees = los;
    ai.seenX = e.x;
    ai.seenY = e.y;
    ai.losT = sees ? ai.losT + dt : Math.max(0, ai.losT - dt * 1.5);
    ai.repathT -= dt;
    ai.avoidT -= dt;
    ai.escapeT -= dt;
    ai.flankCoolT -= dt;
    // linha de tiro aberta cancela o destino intermediário da
    // rota, mas NÃO o anti-travamento: recuando em combate ele
    // também enrosca na parede do canto (o fácil ficava preso
    // lá empurrando a parede), então a fuga continua valendo
    // com o adversário à vista
    if (sees) ai.flankT = 0;
    ai.strafeT -= dt;
    ai.shieldThink -= dt;
    ai.coverT -= dt;
    ai.coverRollT -= dt;
    if (ai.strafeT <= 0) {
      ai.strafe *= -1;
      ai.strafeT = D.strafe * (0.7 + Math.random() * 0.7);
      // chanceStrafe do perfil, sorteada por decisão: o fácil
      // desvia menos que o normal, o difícil desvia mais que ele
      ai.strafeOn = Math.random() < D.strafeChance;
    }
    // erro de mira: sorteia dentro da margem erroMiraGraus do nível
    // (distribuição triangular: a maioria dos tiros erra pouco,
    // o erro máximo é a margem) e muda durante a rajada, então a
    // rajada espalha em volta do alvo em vez de ir toda pro
    // mesmo ponto errado
    ai.errT -= dt;
    if (ai.errT <= 0) {
      ai.errGoal = (Math.random() + Math.random() - 1) * D.err;
      ai.errT = 0.16 + Math.random() * 0.14;
    }
    ai.err += (ai.errGoal - ai.err) * Math.min(1, dt * 10);
    // Regra 1 (dica do dono, 2026-12-27): quebrou o escudo ou a
    // vida tá baixa → recua pra cobertura, igual jogador de
    // verdade, em vez de ficar trocando tiro exposto no mesmo
    // corredor. Vale pra quem tem recuaSemEscudo/
    // buscaCoberturaParaCurar no perfil (normal e difícil; o
    // fácil continua ingênuo, cura exposto e não
    // recua). A chanceUsarCobertura ganha um empurrão no
    // emergência (o difícil, com chance maior no perfil, recua
    // quase sempre — mas não é mais garantido como antes da
    // v190) e, se o sorteio falhar, ele repensa rapidinho
    // (0,9s) em vez de esquecer por 2,5s com o escudo
    // quebrado. Vida baixa recua mesmo
    // sem kit sobrando: quebrar a linha de tiro e esperar o
    // escudo voltar já vale a corrida. Vale também sem linha
    // de tiro: o escudo quebrou na troca e o adversário sumiu
    // atrás da cobertura, ele recua do mesmo jeito.
    const tryCover = (holdT: number, emergency = false) => {
      const cp = this.robotCoverPoint(p, ai.seenX, ai.seenY);
      if (!cp) return false;
      ai.mode = "cover";
      ai.coverT = holdT;
      ai.coverX = cp.x;
      ai.coverY = cp.y;
      ai.coverAge = 0;
      ai.coverEmergency = emergency;
      ai.tx = cp.x;
      ai.ty = cp.y;
      ai.path = [];
      ai.repathT = 0;
      ai.flankT = 0;
      ai.firingPhase = false;
      return true;
    };
    const shieldDown = !p.shieldOn && p.shieldHp < SHIELD_MIN_HP;
    const emergency =
      (D.retreatNoShield && shieldDown) || (D.coverHeal && p.hp <= D.healHp);
    if (ai.mode !== "cover" && emergency && ai.coverRollT <= 0) {
      const chance = Math.min(1, D.cover + 0.35) * (0.7 + 0.3 * skill);
      if (Math.random() < chance) {
        tryCover(1.8 + Math.random() * 0.9, true);
      } else {
        ai.coverRollT = 0.9;
      }
    }
    if (ai.mode === "cover") {
      ai.coverAge += dt;
      // ainda sem escudo (recarregando) ou ainda precisando
      // curar com kit na mão: fica atrás da cobertura mais um
      // pouco em vez de sair no relógio — mas com teto, e se o
      // adversário colar nele ele sai pra lutar, não fica
      // encurralado esperando
      const stillEmergency =
        (D.retreatNoShield && shieldDown) ||
        (D.coverHeal && p.hp <= D.healHp && p.kits > 0);
      if (
        ai.coverEmergency &&
        stillEmergency &&
        ai.coverAge < 4.5 &&
        !(sees && d < 240)
      ) {
        ai.coverT = Math.max(ai.coverT, 0.6);
      }
      // escudo voltou / curou: volta pra troca sem esperar o
      // tempo todo da cobertura acabar
      if (ai.coverEmergency && !stillEmergency && ai.coverAge > 1.0) {
        ai.coverT = Math.min(ai.coverT, 0);
      }
    }
    if (ai.mode === "cover" && ai.coverT <= 0) {
      ai.mode = "hunt";
      ai.coverEmergency = false;
      ai.coverRollT = 1.2;
      ai.path = [];
      ai.repathT = 0;
      // sai da cobertura pelo outro lado: inverte o desvio pra
      // não espiar sempre do mesmo canto (o fácil não lembra)
      if (difficulty !== "facil") ai.strafe *= -1;
    }
    // destino intermediário do anti-travamento (abertura
    // central/lateral): vale por poucos segundos e cancela se
    // a linha de tiro abrir ou ele entrar em cobertura
    if (ai.flankT > 0) {
      ai.flankT -= dt;
      if (sees || ai.mode === "cover") ai.flankT = 0;
    }
    let mx = 0;
    let my = 0;
    let face: number | undefined;
    // seguindo rota (busca ou recuo pra cobertura): o
    // anti-travamento vigia aqui e também no combate
    let navigating = false;
    // parado sem linha de tiro (chegou atrás da cobertura):
    // varre a mira pro lado do adversário, sem laser travado
    // reto numa parede
    const sweepFace = Math.atan2(dy, dx) + Math.sin(this.time * 1.9 + p.slot * 1.7) * 0.6;
    if (ai.escapeT > 0 && ai.mode !== "cover") {
      // fuga do anti-travamento: afasta da parede pro lado
      // aberto por um instante; sem linha de tiro a mira
      // acompanha a fuga, com linha ele continua encarando o
      // adversário enquanto sai do canto
      mx = ai.escapeX;
      my = ai.escapeY;
      face = sees ? Math.atan2(dy, dx) : Math.atan2(my, mx);
    } else if (ai.mode === "cover") {
      // recua pela rota A* que contorna as coberturas, não
      // andando reto e empurrando a parede do Saloon/Banco até
      // o tempo acabar; já quebrou a linha de tiro e tá perto
      // do ponto, para ali mesmo varrendo a mira pro lado do
      // adversário. Sem linha de tiro a mira acompanha a rota;
      // com linha, encara o adversário
      const goalD = dist(p.x, p.y, ai.coverX, ai.coverY);
      const arrived = goalD <= 26 || (!los && goalD < 95);
      if (!arrived) {
        const nav = this.robotNavFollow(p, ai.coverX, ai.coverY);
        mx = nav.mx;
        my = nav.my;
        navigating = !nav.arrived;
        if (mx !== 0 || my !== 0) face = Math.atan2(my, mx);
      }
      if (sees) face = Math.atan2(dy, dx);
      else if (mx === 0 && my === 0) face = sweepFace;
    } else if (sees) {
      // combate: mantém a distância boa da arma dele e desvia de
      // lado quando o sorteio chanceStrafe deixou (strafeOn) —
      // o fácil menos que o normal, o difícil mais que ele. Com
      // recuaSemEscudo e o escudo quebrado/recarregando, ele
      // recua pra longe do adversário até o escudo voltar em vez
      // de ficar trocando tiro exposto (o fácil fica)
      const pref = WEAPONS[p.weapon].botPref;
      let radial = clamp((d - pref) / 230, -1, 1);
      if (D.retreatNoShield && shieldDown && d < pref + 280) radial = -1;
      const ux = dx / d;
      const uy = dy / d;
      const amp = ai.strafeOn ? D.strafeAmp : 0;
      mx = ux * radial - uy * ai.strafe * amp;
      my = uy * radial + ux * ai.strafe * amp;
      face = Math.atan2(dy, dx);
    } else {
      // sem linha de tiro: rota A* até a posição ATUAL do
      // adversário (visão de cima igual à do jogador),
      // recalculando conforme ele se move e contornando
      // tijolos/caixas/barreiras até chegar nele — atrás da
      // parede central ele contorna pela abertura, não fica
      // parado mirando pra borda oposta. A mira/laser acompanha
      // a direção do próximo ponto da rota. Destino
      // intermediário do anti-travamento (abertura) tem
      // prioridade por poucos segundos.
      const flanking = ai.flankT > 0;
      const goal = flanking ? { x: ai.flankX, y: ai.flankY } : { x: e.x, y: e.y };
      if (flanking && dist(p.x, p.y, goal.x, goal.y) < 34) {
        ai.flankT = 0;
        ai.path = [];
        ai.repathT = 0;
      }
      const nav = this.robotNavFollow(p, goal.x, goal.y);
      if (nav.arrived && !flanking) {
        // chegou do lado dele mas a quina ainda tampa a linha
        // de tiro: destino intermediário vira um ponto de
        // espiada de onde a linha abre, e ele anda até lá
        const peek = this.robotPeekPoint(p, e);
        if (peek) {
          ai.flankX = peek.x;
          ai.flankY = peek.y;
          ai.flankT = 2.5;
          ai.path = [];
          ai.repathT = 0;
        }
      }
      mx = nav.mx;
      my = nav.my;
      navigating = !nav.arrived;
      face = mx !== 0 || my !== 0 ? Math.atan2(my, mx) : sweepFace;
    }
    // granada vindo na cabeça dele: ele percebe depois de um
    // tempo ligado ao tempoReacao (o fácil percebe tarde e
    // muitas vezes não sai a tempo, o difícil sai na hora) e
    // corre pra fora do raio da explosão; sem tempo de sair, o
    // normal/difícil levanta o escudo, que segura a explosão
    let dodging = false;
    for (const g of this.grenades) {
      const owner = this.players[g.owner];
      if (!owner || owner.team === p.team) continue;
      const gd = dist(p.x, p.y, g.tx, g.ty);
      if (gd > GRENADE_BLAST_R + 55) continue;
      const noticed = g.t > D.react * 0.55;
      const left = g.dur - g.t;
      if (!noticed || left <= 0.03) continue;
      if (left < 0.28 && gd < GRENADE_BLAST_R * 0.7 && difficulty !== "facil" && !p.shieldOn) {
        this.activateShield(p);
        if (p.shieldOn) {
          ai.shieldHold = Math.max(ai.shieldHold, 0.9);
          ai.shieldThink = Math.max(ai.shieldThink, 2.5);
        }
      }
      const ax = (p.x - g.tx) / (gd || 1);
      const ay = (p.y - g.ty) / (gd || 1);
      mx = ax - ay * ai.strafe * 0.35;
      my = ay + ax * ai.strafe * 0.35;
      dodging = true;
      break;
    }
    // em combate (linha de tiro aberta, fora da cobertura e
    // da fuga), a direção de recuo/desvio desliza ao longo da
    // parede em vez de empurrar o canto parado (robotSteer) —
    // vale também desviando de granada com o adversário à vista
    if (sees && ai.mode !== "cover" && ai.escapeT <= 0) {
      const steered = this.robotSteer(p, mx, my);
      mx = steered.mx;
      my = steered.my;
    }
    // anti-travamento: tentando andar mas quase sem sair do
    // lugar por ~0,7s (enroscou em quina/parede seguindo a
    // rota, ou recuando em combate contra a parede do canto
    // mesmo com o desvio) → foge da parede pro lado aberto
    // (robotUnstuck). Parado de propósito na distância boa da
    // arma (movimento quase zero), desviando de granada ou já
    // fugindo, a janela recomeça da posição atual.
    const combatMove = sees && ai.mode !== "cover" && ai.escapeT <= 0;
    if ((navigating || combatMove) && !dodging && (mx !== 0 || my !== 0)) {
      ai.stuckWinT += dt;
      if (ai.stuckWinT >= 0.7) {
        const moved = dist(p.x, p.y, ai.stuckX, ai.stuckY);
        const pushing = combatMove
          ? Math.sqrt(mx * mx + my * my) > 0.3
          : dist(p.x, p.y, ai.tx, ai.ty) > 24;
        if (moved < 26 && pushing) {
          this.robotUnstuck(p, e, combatMove, mx, my);
        } else if (moved > 90) {
          ai.stuckCount = 0;
        }
        ai.stuckX = p.x;
        ai.stuckY = p.y;
        ai.stuckWinT = 0;
      }
    } else {
      ai.stuckX = p.x;
      ai.stuckY = p.y;
      ai.stuckWinT = 0;
    }
    const mag = Math.sqrt(mx * mx + my * my);
    if (mag > 1) {
      mx /= mag;
      my /= mag;
    }
    const range = WEAPONS[p.weapon].botRange;
    let firing = false;
    if (sees && d < range && ai.losT > D.react && ai.mode !== "cover" && !dodging) {
      ai.phaseT -= dt;
      if (ai.phaseT <= 0) {
        ai.firingPhase = !ai.firingPhase;
        if (ai.firingPhase) {
          ai.phaseT = D.burst * (0.85 + Math.random() * 0.3);
          ai.err = ai.errGoal = (Math.random() + Math.random() - 1) * D.err;
          ai.errT = 0.16 + Math.random() * 0.14;
        } else {
          // cadenciaTiro do nível entre uma rajada e outra
          // (com uma variaçãozinha pra não ficar robótico, a
          // média continua sendo a pausa da tabela)
          ai.phaseT = D.pause * (0.85 + Math.random() * 0.3);
          // na pausa, se tá apanhando ou sob pressão, ele pode
          // decidir se proteger atrás de cobertura em vez de
          // ficar exposto esperando (chanceUsarCobertura)
          const underFire = (e.firing || e.keyFire) && e.locked;
          if ((p.hp < 70 || underFire) && ai.coverRollT <= 0 && Math.random() < D.cover * skill) {
            tryCover(ai.phaseT + 0.5 + Math.random() * 0.6);
          } else if (ai.coverRollT <= 0) {
            ai.coverRollT = 1.5;
          }
        }
      }
      firing = ai.firingPhase;
    } else if (!sees) {
      ai.firingPhase = false;
      ai.phaseT = 0;
    }
    // robô também usa o escudo: liga quando tá tomando pressão ou
    // com a vida baixa, igual um jogador faria — mas só depois de
    // reagir (tempoReacao), então o fácil demora pra se proteger.
    // Ele segura o tiro um tempo protegido (se reposiciona/cura)
    // e depois volta a atirar — o primeiro tiro desliga o escudo
    // dele, igual o do jogador. Se os tiros quebrarem o escudo
    // antes, ele volta a atirar e só religa depois que recarregar
    // (activateShield barra).
    if (ai.shieldHold > 0) ai.shieldHold -= dt;
    if (sees && ai.losT > D.react * 0.6 && ai.shieldThink <= 0) {
      ai.shieldThink = 0.25;
      const danger = (e.firing || e.keyFire) && e.locked;
      if (!p.shieldOn && d < 720 && (danger || p.hp < 35) && Math.random() < D.shield) {
        this.activateShield(p);
        if (p.shieldOn) {
          ai.shieldHold = difficulty === "facil" ? 2.3 : difficulty === "normal" ? 2.0 : 1.88;
          // ritmo do robô (não é recarga do jogador): depois de
          // atirar e cancelar, ele troca tiro um tempo antes de
          // pensar em religar, senão ficava liga-desliga sem parar
          ai.shieldThink = ai.shieldHold + 3.5;
          ai.firingPhase = false;
          ai.phaseT = 0;
        }
      }
    }
    // de escudo ligado ele não atira (atirar cancelaria): espera o
    // tempo de segurar acabar pra voltar pra troca de tiro
    if (p.shieldOn && ai.shieldHold > 0) firing = false;
    // robô usa o botão de kit igual ao jogador: 5 kits por round,
    // lembrado quando a vida cai pra vidaParaCurar do perfil
    // (fácil 38%, normal 45%, difícil 49%). Quem tem
    // buscaCoberturaParaCurar se protege atrás de cobertura (ou
    // do escudo) antes de curar e exposto só cura no desespero;
    // o fácil cura exposto mesmo, no meio da troca — mas desde
    // a v228 lembra do kit mais seguido (0,52 → 0,62)
    ai.kitT -= dt;
    if (ai.kitT <= 0) {
      ai.kitT = 0.4;
      const safe = ai.mode === "cover" || p.shieldOn || !sees;
      const chance =
        (difficulty === "facil" ? 0.62 : difficulty === "normal" ? 0.75 : 0.8) *
        skill *
        (safe ? 1.4 : 0.55);
      const waitsCover = D.coverHeal && !safe && p.hp >= 15;
      if (
        p.kits > 0 &&
        p.hp <= D.healHp &&
        !waitsCover &&
        Math.random() < Math.min(0.97, chance)
      ) {
        this.useKit(p);
        ai.kitT = 1.2 + Math.random();
      }
    }
    // robô também arremessa granada, mas sem desperdiçar: com o
    // adversário à vista em distância boa e sem escudo ligado
    // (escudo segura a explosão) — ou pra tirar o adversário de
    // trás da cobertura (ele sabe onde o jogador tá e a
    // granada voa por cima do cover). Desde a v228 o fácil
    // também tenta tirar o jogador de trás do cover com
    // granada, só que com a chanceUsarGranada menor dele; no
    // difícil lembra um pouco mais que no normal.
    ai.grenadeT -= dt;
    const flushCover = !sees;
    if (
      ai.grenadeT <= 0 &&
      (sees || flushCover) &&
      !e.shieldOn &&
      p.grenades > 0 &&
      d > 230 &&
      d < GRENADE_RANGE - 30 &&
      ai.mode !== "cover" &&
      !dodging
    ) {
      // chanceUsarGranada do perfil, por decisão
      if (Math.random() < D.grenadeChance) this.throwGrenade(p);
      ai.grenadeT = 2.2 + Math.random() * 2.4;
    } else if (ai.grenadeT <= 0) {
      ai.grenadeT = 0.7;
    }
    p.firing = firing;
    return { mx, my, firing, face };
  }

  // ---------- atualização ----------
  private interpolateOpponent(dt: number) {
    if (this.opts.mode !== "online" || this.oppBuffer.length === 0) return;
    // desenha o rival perto do PRESENTE: os snapshots têm a hora
    // do servidor, então o alvo é a posição projetada com a
    // velocidade dele até agora (menos uma folguinha no ritmo da
    // rede, pra correção de um pacote pro outro não tremer).
    // Antes o rival esperava um atraso fixo DEPOIS de chegar —
    // somado ao ping, ele andava centenas de ms no passado e a
    // partida parecia com um atraso bizarro.
    const delay = clamp(this.oppSnapIntervalEma * 0.6, 35, 90);
    const renderT = Date.now() + this.serverOffset - delay;
    const buf = this.oppBuffer;
    const last = buf[buf.length - 1];
    if (!last) return;
    let tx: number;
    let ty: number;
    let tAngle: number;
    let tAim: number;
    let tVx = 0;
    let tVy = 0;
    if (renderT >= last.t) {
      // pacote mais novo já é do passado (sempre, com ping): ele
      // continua andando na velocidade do snapshot, projetado até
      // o presente — teto de 200ms pra rival que caiu não sair
      // andando sozinho pela arena; passou disso o alvo para e
      // a correção suave estaciona ele sem teleporte
      const age = Math.min(renderT - last.t, 200) / 1000;
      const s = last.snap;
      tx = clamp(s.x + (s.dead ? 0 : s.vx * age), this.opp.r, AW - this.opp.r);
      ty = clamp(s.y + (s.dead ? 0 : s.vy * age), this.opp.r, AH - this.opp.r);
      tVx = s.dead ? 0 : s.vx;
      tVy = s.dead ? 0 : s.vy;
      tAngle = s.angle;
      tAim = s.aim;
    } else {
      let a = buf[0];
      let b = last;
      for (let i = 0; i < buf.length - 1; i++) {
        const cur = buf[i];
        const nxt = buf[i + 1];
        if (cur && nxt && cur.t <= renderT && nxt.t >= renderT) {
          a = cur;
          b = nxt;
          break;
        }
      }
      if (!a || !b) return;
      const span = Math.max(1, b.t - a.t);
      const f = clamp((renderT - a.t) / span, 0, 1);
      if (dist(a.snap.x, a.snap.y, b.snap.x, b.snap.y) > 260) {
        tx = b.snap.x;
        ty = b.snap.y;
      } else {
        tx = a.snap.x + (b.snap.x - a.snap.x) * f;
        ty = a.snap.y + (b.snap.y - a.snap.y) * f;
      }
      tVx = b.snap.dead ? 0 : b.snap.vx;
      tVy = b.snap.dead ? 0 : b.snap.vy;
      tAngle = a.snap.angle + angleDiff(b.snap.angle, a.snap.angle) * f;
      tAim = a.snap.aim + angleDiff(b.snap.aim, a.snap.aim) * f;
    }
    // velocidade desenhada também suaviza: pacote novo não troca
    // a direção de uma vez, ela gira deslizando pra rota certa
    const step = Math.max(0.001, dt);
    const kv = 1 - Math.exp(-step * 18);
    this.opp.vx += (tVx - this.opp.vx) * kv;
    this.opp.vy += (tVy - this.opp.vy) * kv;
    // correção suave até o alvo projetado: entre um snapshot e
    // outro (50ms a 20x/s) ele anda pela própria velocidade
    // (dead reckoning) e o erro pro alvo fecha deslizando —
    // pacote novo que muda a rota não teleporta nem faz pular,
    // e sem o arrasto de perseguir o alvo parado no passado.
    // Salto gigante (rodada nova) pula direto.
    if (dist(this.opp.x, this.opp.y, tx, ty) > 260) {
      this.opp.x = tx;
      this.opp.y = ty;
      this.opp.angle = tAngle;
      this.opp.aim = tAim;
    } else {
      const px = this.opp.x + this.opp.vx * step;
      const py = this.opp.y + this.opp.vy * step;
      const k = 1 - Math.exp(-step * 12);
      this.opp.x = px + (tx - px) * k;
      this.opp.y = py + (ty - py) * k;
      const ka = 1 - Math.exp(-step * 16);
      this.opp.angle += angleDiff(tAngle, this.opp.angle) * ka;
      this.opp.aim += angleDiff(tAim, this.opp.aim) * ka;
    }
    // projeção não enfia o rival dentro de cover
    collideWithObstacles(this.opp, this.obstacles);
    // limpa snapshots velhos
    while (buf.length > 2 && (buf[1]?.t ?? Infinity) < renderT - 400) buf.shift();
  }

  private movePlayer(p: Player, mx: number, my: number, firing: boolean, face: number | undefined, dt: number) {
    const mag = Math.min(1, Math.sqrt(mx * mx + my * my));
    // o corpo só vira com arrasto de verdade no joystick: toque
    // encostado ou deslizezinho sem querer não gira o soldado
    const wantAngle = face !== undefined ? face : mag > 0.3 ? Math.atan2(my, mx) : undefined;
    if (wantAngle !== undefined) {
      const turn = 1 - Math.exp(-dt * 20);
      p.angle += angleDiff(wantAngle, p.angle) * turn;
    }
    // velocidade máxima já com ~75% do arrasto do joystick: não precisa
    // empurrar o dedo até o fim pra andar rápido
    const moveMag = mag <= 0.08 ? 0 : Math.min(1, (mag - 0.08) / 0.67);
    const speed =
      575 * (firing ? 0.75 : 1) * (this.isRobot(p) ? scaledDiff(this.opts.difficulty ?? "normal", this.opts.robotSkill ?? 1).speed : 1);
    if (mag > 0) {
      p.vx = (mx / mag) * moveMag * speed;
      p.vy = (my / mag) * moveMag * speed;
    } else {
      p.vx = 0;
      p.vy = 0;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.x = clamp(p.x, p.r, AW - p.r);
    p.y = clamp(p.y, p.r, AH - p.r);
    collideWithObstacles(p, this.obstacles);
    this.updateAim(p);
    if (firing && p.cool <= 0 && this.phase === "play") {
      this.shoot(p);
      p.cool = WEAPONS[p.weapon].cool;
    }
  }

  private update(dt: number) {
    this.time += dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 34);
    // bolhinha do emoji some sozinha depois de ~2,4s
    for (const p of this.players) {
      if (p.emojiT > 0) p.emojiT -= dt;
    }
    // resposta de emoji do Bot da busca ranqueada
    if (this.botEmojiReply) {
      this.botEmojiReply.t -= dt;
      if (this.botEmojiReply.t <= 0) {
        const reply = this.botEmojiReply.emoji;
        this.botEmojiReply = null;
        if (!this.destroyed && !this.opp.dead && this.phase !== "matchEnd") {
          this.opp.emoji = reply;
          this.opp.emojiT = 2.4;
          this.burst(this.opp.x, this.opp.y - 34, "#fde047", 14, 150);
          sEmoji(reply, 0.9);
        }
      }
    }
    this.particles = this.particles.filter((pt) => {
      pt.t += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.kind === "dust" || pt.kind === "smoke") {
        // poeira/fumaça: freia rápido e sobe devagar
        pt.vx *= 0.94;
        pt.vy *= 0.94;
        pt.vy += this.up() * 34 * dt;
      } else {
        // faísca/pedacinho: cai com gravidade leve
        pt.vx *= 0.92;
        pt.vy *= 0.92;
        pt.vy += -this.up() * 260 * dt;
      }
      return pt.t < pt.life;
    });
    // brasas subindo dos focos de fogo do pós-apocalipse
    if (this.arena === "pos-apocalipse" && this.phase !== "menu") {
      this.emberT += dt * 16 * this.particleScale;
      while (this.emberT >= 1) {
        this.emberT -= 1;
        const fire = APOC_FIRES[Math.floor(Math.random() * APOC_FIRES.length)] ?? APOC_FIRES[0];
        if (!fire) break;
        this.particles.push({
          x: fire[0] + (Math.random() - 0.5) * 44,
          y: fire[1] + (Math.random() - 0.5) * 30,
          vx: (Math.random() - 0.5) * 36,
          vy: this.up() * (150 + Math.random() * 130),
          life: 1.1 + Math.random() * 1.3,
          t: 0,
          color: Math.random() < 0.5 ? "#fb923c" : "#fbbf24",
          r: 1.3 + Math.random() * 1.6,
        });
      }
      if (this.particles.length > 140) {
        this.particles.splice(0, this.particles.length - 140);
      }
    }
    const up = this.up();
    this.floaters = this.floaters.filter((f) => {
      f.t += dt;
      f.y += up * (f.dur ? 15 : 34) * dt;
      return f.t < (f.dur ?? 0.8);
    });
    this.interpolateOpponent(dt);
    // parede do escudo sempre pro lado do adversário: gira atrás
    // dele nos dois soldados (no online, o do rival gira aqui
    // também, virado pra mim, igual no celular dele)
    if (this.phase !== "menu") {
      for (const p of this.players) this.trackShield(p);
    }

    if (this.phase === "play" || this.phase === "roundEnd" || this.phase === "matchEnd") {
      for (const p of this.players) {
        if (p.shieldFlash > 0) p.shieldFlash -= dt;
        if (p.shieldHit > 0) p.shieldHit -= dt;
        if (p.shieldOn) p.shieldAge += dt;
        // ondulações dos impactos na parede somem em ~0,45s
        if (p.shieldRipples.length > 0) {
          p.shieldRipples = p.shieldRipples.filter((r) => (r.t += dt) < 0.45);
        }
      }
      // escudo desligado recarrega aos poucos (depois da pausa sem
      // apanhar). No online só o meu: o do rival vem no snapshot.
      if (this.phase === "play") {
        for (const p of this.isLocalSim() ? this.players : [this.me]) {
          if (!p.shieldOn && p.shieldHp < SHIELD_MAX_HP) {
            if (p.shieldRegenT > 0) p.shieldRegenT -= dt;
            else p.shieldHp = Math.min(SHIELD_MAX_HP, p.shieldHp + SHIELD_REGEN * dt);
          }
        }
      }
      for (const p of this.isLocalSim() ? this.players : [this.me]) {
        if (p.kitCool > 0) p.kitCool -= dt;
        if (p.kitFlash > 0) p.kitFlash -= dt;
        if (p.grenadeCool > 0) p.grenadeCool -= dt;
        if (p.grenadeFlash > 0) p.grenadeFlash -= dt;
      }
    }

    if (this.phase === "countdown") {
      if (this.isLocalSim()) {
        this.countT -= dt;
      } else {
        this.countT = (this.phaseAt - (Date.now() + this.serverOffset)) / 1000;
      }
      const c = Math.ceil(this.countT - 0.2);
      if (c !== this.lastCount && c >= 0) {
        this.lastCount = c;
        sCount(c === 0);
      }
      this.updateAim(this.me, dt);
      if (this.isLocalSim()) {
        for (const p of this.players) if (p !== this.me) this.updateAim(p, dt);
      }
      if (this.countT <= 0) this.phase = "play";
      return;
    }

    if (this.phase === "roundEnd" || this.phase === "matchEnd") {
      this.roundEndT -= dt;
      // balas e granadas terminam de voar (visual)
      this.stepBullets(dt);
      this.stepGrenades(dt);
      if (this.isLocalSim() && this.phase === "roundEnd" && this.roundEndT <= 0) {
        const w = this.me.score >= WIN_SCORE ? this.me : this.opp.score >= WIN_SCORE ? this.opp : null;
        if (w) {
          this.phase = "matchEnd";
          beep(660, 0.18, "sine", 0.12);
          setTimeout(() => beep(880, 0.3, "sine", 0.12), 180);
          if (this.opts.mode === "local") {
            this.opts.onLocalMatchEnd?.(w.slot, this.me.score, this.opp.score);
          } else {
            this.opts.onBotMatchEnd?.(w === this.me, this.me.score, this.opp.score);
          }
        } else {
          this.resetRound();
          this.phase = "countdown";
          this.countT = 3.2;
          this.lastCount = 4;
        }
      }
      if (this.opts.mode === "online" && this.phase === "roundEnd" && this.roundEndT <= 0.15) {
        if (this.nextRoundSentFor !== this.round) {
          this.nextRoundSentFor = this.round;
          this.emit({ type: "nextRound", data: {} });
        }
      }
      return;
    }

    if (this.phase !== "play") return;

    // jogador local
    const me = this.me;
    if (!me.dead) {
      if (me.cool > 0) me.cool -= dt;
      if (me.flash > 0) me.flash -= dt;
      if (me.muzzle > 0) me.muzzle -= dt;
      const kv = this.keyVec(me);
      const screenVec = me.joy.active ? { x: me.joy.dx, y: me.joy.dy } : kv;
      const wv = this.toWorldVec(screenVec.x, screenVec.y);
      this.movePlayer(me, wv.x, wv.y, me.firing || me.keyFire, undefined, dt);
    }
    // robôs (treino e Duo: parceiro + rivais) ou rival humano
    const opp = this.opp;
    for (const p of this.players) {
      if (p === me) continue;
      if (p.flash > 0) p.flash -= dt;
      if (p.muzzle > 0) p.muzzle -= dt;
      if (p.dead) continue;
      if (this.isRobot(p)) {
        if (p.cool > 0) p.cool -= dt;
        const inp = this.robotInput(p, dt);
        this.movePlayer(p, inp.mx, inp.my, inp.firing, inp.face, dt);
      } else if (this.opts.mode === "local" && p === opp) {
        if (p.cool > 0) p.cool -= dt;
        const kv = this.keyVec(p);
        const vec = p.joy.active ? { x: p.joy.dx, y: p.joy.dy } : kv;
        this.movePlayer(p, vec.x, vec.y, p.firing || p.keyFire, undefined, dt);
      }
    }
    this.updateAim(me, dt);
    if (this.isLocalSim()) {
      for (const p of this.players) if (p !== me) this.updateAim(p, dt);
    }
    // empurra um pra fora do outro (sem atravessar ninguém):
    // no Duo vale pra qualquer par, parceiro inclusive
    if (this.oppSeenOrBot()) {
      for (let i = 0; i < this.players.length; i++) {
        for (let j = i + 1; j < this.players.length; j++) {
          const a = this.players[i];
          const b = this.players[j];
          if (!a || !b || a.dead || b.dead) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.sqrt(dx * dx + dy * dy);
          const min = a.r + b.r;
          if (d > 0 && d < min) {
            const push = this.isLocalSim() ? (min - d) / 2 : min - d;
            a.x -= (dx / d) * push;
            a.y -= (dy / d) * push;
            a.x = clamp(a.x, a.r, AW - a.r);
            a.y = clamp(a.y, a.r, AH - a.r);
            if (this.isLocalSim()) {
              b.x += (dx / d) * push;
              b.y += (dy / d) * push;
              b.x = clamp(b.x, b.r, AW - b.r);
              b.y = clamp(b.y, b.r, AH - b.r);
            }
          }
        }
      }
      // o empurrão não pode enfiar ninguém dentro de um cover
      // (de lá de dentro o tiro nascia do outro lado): quem a
      // separação mexeu volta pra fora das coberturas. No
      // online só o meu soldado é meu pra mexer; o rival vem
      // do snapshot do celular dele
      for (const p of this.players) {
        if (p.dead) continue;
        if (!this.isLocalSim() && p !== this.me) continue;
        collideWithObstacles(p, this.obstacles);
      }
    }
    if (this.phase !== "play") return;
    // corrida do vídeo de referência: a fase do passo anda
    // com a DISTÂNCIA percorrida (pé apoia sem deslizar),
    // a mistura parado->correndo sobe/desce suave e cada
    // apoio de pé levanta a poeirazinha atrás dele, igual
    // no vídeo — nos dois gráficos (no Baixo é uma
    // baforada só, leve; tudo cai com a qualidade adaptativa)
    for (const p of this.players) {
      if (p.dead) {
        p.runBlend = 0;
        continue;
      }
      const sp = Math.hypot(p.vx, p.vy);
      const target = sp > 24 ? 1 : 0;
      p.runBlend += clamp(target - p.runBlend, -dt * 7, dt * 7);
      if (sp <= 24) continue;
      const prevSin = Math.sin(p.runPhase);
      // ~104px por ciclo completo (2 passos): o passo
      // acompanha o deslocamento (anda devagar, pé devagar;
      // corre, pé rápido) sem deslizar igual estátua e sem
      // virar borrão de tão rápido em velocidade cheia
      // (b20270101-38, pé andando nos três personagens)
      p.runPhase += (sp * dt * Math.PI * 2) / 104;
      const sinNow = Math.sin(p.runPhase);
      const dustColor = this.arena === "porto-pirata" ? "#8fb8d8"
        : this.arena === "pos-apocalipse" ? "#a08b74"
        : this.arena === "ferro-velho" ? "#9a8468" : "#c9a06b";
      if (
        prevSin !== 0 &&
        Math.sign(sinNow) !== Math.sign(prevSin) &&
        p.runBlend > 0.35
      ) {
        // apoio do pé: poeira atrás dele, alternando o lado
        // a cada passo, na cor do chão da arena
        const side = sinNow > 0 ? 1 : -1;
        const fx = p.x - (p.vx / sp) * 16 + (-p.vy / sp) * side * 9;
        const fy = p.y - (p.vy / sp) * 16 + (p.vx / sp) * side * 9 + 8;
        const puffs = this.fxHigh() ? 3 : 1;
        for (let i = 0; i < puffs; i++) {
          if (Math.random() > this.particleScale) continue;
          this.particles.push({
            x: fx + (Math.random() - 0.5) * 7,
            y: fy + (Math.random() - 0.5) * 5,
            vx: -p.vx * 0.14 + (Math.random() - 0.5) * 34,
            vy: -p.vy * 0.14 + (Math.random() - 0.5) * 34 - 12,
            life: 0.4 + Math.random() * 0.35, t: 0,
            color: dustColor,
            r: 5 + Math.random() * 5.5, kind: "dust",
          });
        }
      }
      // rastro leve só em velocidade alta e no Alto
      if (this.fxHigh() && sp > 340 && Math.random() < dt * 7 * this.particleScale) {
        this.particles.push({
          x: p.x - (p.vx / sp) * 14 + (Math.random() - 0.5) * 10,
          y: p.y - (p.vy / sp) * 14 + 8 + (Math.random() - 0.5) * 8,
          vx: -p.vx * 0.12 + (Math.random() - 0.5) * 30,
          vy: -p.vy * 0.12 + (Math.random() - 0.5) * 30,
          life: 0.45 + Math.random() * 0.4, t: 0,
          color: dustColor,
          r: 4 + Math.random() * 4, kind: "dust",
        });
      }
    }
    if (this.particles.length > 150) {
      this.particles.splice(0, this.particles.length - 150);
    }
    this.stepBullets(dt);
    this.stepGrenades(dt);
  }

  private oppSeenOrBot() {
    return this.isLocalSim() || this.oppSeen;
  }

  private stepBullets(dt: number) {
    this.bullets = this.bullets.filter((bl) => {
      bl.life -= dt;
      if (bl.life <= 0) return false;
      const ownerP = this.players[bl.owner] ?? this.me;
      const targets = this.players.filter(
        (q) => q.team !== ownerP.team && !q.dead,
      );
      // alvo da mira grudenta da bala: o rival vivo mais perto dela
      let target = targets[0] ?? this.opp;
      for (const q of targets) {
        if (dist(bl.x, bl.y, q.x, q.y) < dist(bl.x, bl.y, target.x, target.y)) {
          target = q;
        }
      }
      const mine = bl.owner === this.me.slot;
      // a bala grudenta só curva enquanto enxerga o alvo: atrás
      // de um cover ela segue reto e bate no cover, em vez de
      // contornar a quina e pegar quem tá protegido
      if (
        bl.homing &&
        !target.dead &&
        this.oppSeenOrBot() &&
        this.losClear(bl.x, bl.y, target.x, target.y)
      ) {
        const want = Math.atan2(target.y - bl.y, target.x - bl.x);
        const cur = Math.atan2(bl.vy, bl.vx);
        const turn = clamp(angleDiff(want, cur), -dt * bl.home, dt * bl.home);
        const na = cur + turn;
        bl.vx = Math.cos(na) * bl.speed;
        bl.vy = Math.sin(na) * bl.speed;
      }
      const steps = Math.max(1, Math.ceil((bl.speed * dt) / 6));
      for (let s = 0; s < steps; s++) {
        bl.x += (bl.vx * dt) / steps;
        bl.y += (bl.vy * dt) / steps;
        if (bl.x < 0 || bl.x > AW || bl.y < 0 || bl.y > AH) {
          this.impactFx(bl.x, bl.y, Math.atan2(-bl.vy, -bl.vx), "#fde68a", "#94a3b8", 5, 3);
          return false;
        }
        for (const o of this.obstacles) {
          if (!o.dead && pointInObstacle(bl.x, bl.y, o)) {
            // impacto por material: faísca/poeira voando pra
            // trás da bala (areia levanta poeira, metal solta
            // faísca, madeira lasca, concreto esfarela)
            const back = Math.atan2(-bl.vy, -bl.vx);
            if (o.type === "brick" || o.type === "ruin" || o.type === "platform" || o.type === "crate") {
              if (mine || this.isLocalSim()) this.damageBrick(o, bl.wdmg, bl.x, bl.y, mine && !this.isLocalSim(), back);
              else this.impactFx(bl.x, bl.y, back, "#ffb37a", o.type === "platform" || o.type === "crate" ? "#c98d54" : "#d97757", 6, 6);
            } else if (o.type === "sand") {
              this.impactFx(bl.x, bl.y, back, "#e7cf9a", "#d6b57c", 2, 9);
              beep(140, 0.06, "triangle", 0.045, -60);
            } else if (o.type === "concrete") {
              this.impactFx(bl.x, bl.y, back, "#ffffff", "#cbd5e1", 7, 6);
              beep(950, 0.05, "square", 0.028, -520);
            } else if (o.type === "car") {
              // bala na lataria do carro velho: faísca e tinido de metal
              this.impactFx(bl.x, bl.y, back, "#fde68a", "#c2703d", 10, 3);
              beep(2100, 0.06, "square", 0.03, -1400);
            } else if (o.type === "tires") {
              this.impactFx(bl.x, bl.y, back, "#9ca3af", "#4b5563", 3, 6);
              beep(130, 0.07, "triangle", 0.05, -50);
            } else if (o.type === "barrel" || o.type === "ship") {
              // bala na madeira do barril/navio: lasca e batida seca
              this.impactFx(bl.x, bl.y, back, "#fde68a", "#c98d54", 4, 7);
              beep(180, 0.06, "square", 0.05, -80);
            } else if (o.type === "barricade" || o.type === "post" || o.type === "tent") {
              // bala em saco de areia/lona: poeira de areia
              this.impactFx(bl.x, bl.y, back, "#e7cf9a", "#c8ab74", 2, 9);
              beep(140, 0.06, "triangle", 0.045, -60);
            } else if (o.type === "truck") {
              // bala na lataria do caminhão: faísca e tinido
              this.impactFx(bl.x, bl.y, back, "#fde68a", "#a99c76", 9, 3);
              beep(2000, 0.06, "square", 0.03, -1300);
            } else if (o.type === "cluster" || o.type === "checkpoint" || o.type === "corner") {
              // bala em concreto/caixa da base: esfarela
              this.impactFx(bl.x, bl.y, back, "#ffffff", "#cbbfa4", 6, 6);
              beep(900, 0.05, "square", 0.028, -480);
            } else if (o.type === "cannon") {
              // bala no ferro do canhão: faísca e tinido grave
              this.impactFx(bl.x, bl.y, back, "#fde68a", "#64748b", 9, 3);
              beep(1500, 0.06, "square", 0.03, -900);
            } else {
              this.impactFx(bl.x, bl.y, back, "#ffffff", "#cbd5e1", 6, 5);
            }
            return false;
          }
        }
        for (const target of targets) {
          if (
            target.shieldOn &&
            this.oppSeenOrBot() &&
            dist(bl.x, bl.y, target.x, target.y) < this.shieldR() &&
            this.losClear(bl.x, bl.y, target.x, target.y) &&
            this.shieldCovers(target, bl.x, bl.y) &&
            bl.vx * (target.x - bl.x) + bl.vy * (target.y - bl.y) > 0
          ) {
            // bateu na parede curva: a bala morre nela e vai
            // destruindo o escudo. Onde o dano é autoritativo (meu
            // escudo, ou todos no robô/mesmo celular/Duo) a vida
            // dele cai aqui; no escudo do rival online, cai no
            // celular dele e volta no snapshot — aqui só a ondulação.
            if (this.isLocalSim() || target === this.me) {
              const excess = this.damageShield(target, bl.dmg, bl.x, bl.y);
              if (excess > 0) this.damage(target, excess, bl.owner, bl.x, bl.y);
            } else {
              this.shieldBlockFx(target, bl.x, bl.y);
            }
            return false;
          }
          // acerto só com visão limpa da bala até o centro do
          // soldado: encostado no cover, o centro fica a 18 da
          // face e o raio de acerto é 21, então bala raspando do
          // outro lado pegava através do cover sem entrar nele
          if (
            this.oppSeenOrBot() &&
            dist(bl.x, bl.y, target.x, target.y) < target.r + 3 &&
            this.losClear(bl.x, bl.y, target.x, target.y)
          ) {
            if (this.isLocalSim() || target === this.me) {
              this.damage(target, bl.dmg, bl.owner, bl.x, bl.y);
            } else {
              // meu tiro acertou o rival na minha tela: impacto
              // visual; a vida dele cai no celular dele
              this.hitFx(target, bl.dmg, bl.x, bl.y);
            }
            return false;
          }
        }
      }
      return true;
    });
  }

  // ---------- desenho ----------
  private roundRect(x: number, y: number, w: number, h: number, r: number) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // texto dentro do mundo sem ficar de cabeça pra baixo pro convidado
  private worldText(text: string, x: number, y: number, outline?: string) {
    const ctx = this.ctx;
    if (!this.mirrored) {
      if (outline) {
        ctx.strokeStyle = outline;
        ctx.lineWidth = 4;
        ctx.lineJoin = "round";
        ctx.strokeText(text, x, y);
      }
      ctx.fillText(text, x, y);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI);
    if (outline) {
      ctx.strokeStyle = outline;
      ctx.lineWidth = 4;
      ctx.lineJoin = "round";
      ctx.strokeText(text, 0, 0);
    }
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }

  private drawBrick(o: Obstacle) {
    const ctx = this.ctx;
    ctx.fillStyle = "rgba(0,0,0,.35)";
    this.roundRect(o.x + 3, o.y + 5, o.w, o.h, 5);
    ctx.fill();
    const g = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
    g.addColorStop(0, "#c65a33");
    g.addColorStop(1, "#9a3d22");
    ctx.fillStyle = g;
    this.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.fill();
    ctx.save();
    this.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.clip();
    ctx.strokeStyle = "rgba(243,220,196,.75)";
    ctx.lineWidth = 2;
    if (o.h > o.w) {
      const cols = 3;
      const colW = o.w / cols;
      const brickH = Math.max(22, o.h / 2.2);
      for (let c1 = 1; c1 < cols; c1++) {
        ctx.beginPath();
        ctx.moveTo(o.x + c1 * colW, o.y);
        ctx.lineTo(o.x + c1 * colW, o.y + o.h);
        ctx.stroke();
      }
      for (let c2 = 0; c2 < cols; c2++) {
        const offY = (c2 % 2) * (brickH / 2);
        for (let by = o.y - brickH + offY; by < o.y + o.h; by += brickH) {
          ctx.beginPath();
          ctx.moveTo(o.x + c2 * colW, by);
          ctx.lineTo(o.x + (c2 + 1) * colW, by);
          ctx.stroke();
        }
      }
    } else {
      const rows = 3;
      const rowH = o.h / rows;
      const brickW = Math.max(22, o.w / 2.2);
      for (let r = 1; r < rows; r++) {
        ctx.beginPath();
        ctx.moveTo(o.x, o.y + r * rowH);
        ctx.lineTo(o.x + o.w, o.y + r * rowH);
        ctx.stroke();
      }
      for (let r2 = 0; r2 < rows; r2++) {
        const off = (r2 % 2) * (brickW / 2);
        for (let bx = o.x - brickW + off; bx < o.x + o.w; bx += brickW) {
          ctx.beginPath();
          ctx.moveTo(bx, o.y + r2 * rowH);
          ctx.lineTo(bx, o.y + (r2 + 1) * rowH);
          ctx.stroke();
        }
      }
    }
    const dmg = 1 - o.hp / o.maxHp;
    if (dmg > 0) {
      ctx.fillStyle = `rgba(60,25,15,${0.18 + dmg * 0.3})`;
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.strokeStyle = "rgba(40,16,10,.85)";
      ctx.lineWidth = 1.8;
      const cxm = o.x + o.w / 2;
      const cym = o.y + o.h / 2;
      ctx.beginPath();
      ctx.moveTo(cxm - o.w * 0.28, cym - o.h * 0.3);
      ctx.lineTo(cxm - o.w * 0.08, cym);
      ctx.lineTo(cxm + o.w * 0.12, cym - o.h * 0.18);
      ctx.lineTo(cxm + o.w * 0.3, cym + o.h * 0.25);
      if (dmg > 0.5) {
        ctx.moveTo(cxm, cym);
        ctx.lineTo(cxm - o.w * 0.18, cym + o.h * 0.35);
        ctx.moveTo(cxm + o.w * 0.12, cym - o.h * 0.18);
        ctx.lineTo(cxm + o.w * 0.2, cym - o.h * 0.42);
      }
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = "#6e2a16";
    ctx.lineWidth = 2;
    this.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.stroke();
  }

  private drawSand(o: Obstacle) {
    const ctx = this.ctx;
    const vert = o.h > o.w;
    const L = vert ? o.h : o.w;
    const T = vert ? o.w : o.h;
    ctx.save();
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    if (vert) ctx.rotate(Math.PI / 2);
    ctx.fillStyle = "rgba(0,0,0,.35)";
    this.roundRect(-L / 2 + 3, -T / 2 + 5, L, T, 9);
    ctx.fill();
    const g = ctx.createLinearGradient(0, -T / 2, 0, T / 2);
    g.addColorStop(0, "#b08d55");
    g.addColorStop(1, "#7c6238");
    ctx.fillStyle = g;
    this.roundRect(-L / 2, -T / 2, L, T, 9);
    ctx.fill();
    ctx.save();
    this.roundRect(-L / 2, -T / 2, L, T, 9);
    ctx.clip();
    const rows = 2;
    const rowH = T / rows;
    const bagW = L / 3.6;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (bagW / 2);
      for (let bx = -L / 2 - bagW + off; bx < L / 2; bx += bagW) {
        const cxb = bx + bagW / 2;
        const cyb = -T / 2 + r * rowH + rowH / 2;
        ctx.fillStyle = (Math.round(bx / bagW) + r) % 2 ? "#c2a06b" : "#ad8a52";
        ctx.beginPath();
        ctx.ellipse(cxb, cyb, bagW / 2 - 1.2, rowH / 2 - 1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(74,56,28,.65)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.strokeStyle = "rgba(255,240,205,.5)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(cxb - bagW * 0.28, cyb - rowH * 0.18);
        ctx.quadraticCurveTo(cxb, cyb - rowH * 0.34, cxb + bagW * 0.28, cyb - rowH * 0.18);
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.strokeStyle = "#5d4726";
    ctx.lineWidth = 2;
    this.roundRect(-L / 2, -T / 2, L, T, 9);
    ctx.stroke();
    ctx.restore();
  }

  private drawConcrete(o: Obstacle) {
    const ctx = this.ctx;
    const vert = o.h > o.w;
    const L = vert ? o.h : o.w;
    const T = vert ? o.w : o.h;
    ctx.save();
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    if (!vert) ctx.rotate(Math.PI / 2);
    ctx.fillStyle = "rgba(0,0,0,.35)";
    this.roundRect(-T / 2 + 3, -L / 2 + 5, T, L, 6);
    ctx.fill();
    const g = ctx.createLinearGradient(-T / 2, 0, T / 2, 0);
    g.addColorStop(0, "#c3cede");
    g.addColorStop(0.5, "#94a3b8");
    g.addColorStop(1, "#6b7a90");
    ctx.fillStyle = g;
    this.roundRect(-T / 2, -L / 2, T, L, 6);
    ctx.fill();
    ctx.save();
    this.roundRect(-T / 2, -L / 2, T, L, 6);
    ctx.clip();
    for (const zy of [-L / 2, L / 2 - 15]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(-T / 2, zy, T, 15);
      ctx.clip();
      ctx.fillStyle = "#facc15";
      ctx.fillRect(-T / 2, zy, T, 15);
      ctx.strokeStyle = "#1c2430";
      ctx.lineWidth = 6;
      for (let sx = -T / 2 - L; sx < T / 2 + 15; sx += 15) {
        ctx.beginPath();
        ctx.moveTo(sx, zy + 16);
        ctx.lineTo(sx + 13, zy - 1);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.strokeStyle = "rgba(255,255,255,.4)";
    ctx.lineWidth = 2;
    this.roundRect(-T / 2 + 4.5, -L / 2 + 19, T - 9, L - 38, 4);
    ctx.stroke();
    ctx.strokeStyle = "rgba(51,65,85,.55)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(T * 0.12, -L / 2 + 22);
    ctx.lineTo(-T * 0.08, -L * 0.05);
    ctx.lineTo(T * 0.08, L * 0.16);
    ctx.stroke();
    ctx.fillStyle = "#475569";
    for (const pt of [[-0.2, -L / 2 + 26], [0.2, -L / 2 + 26], [-0.2, L / 2 - 26], [0.2, L / 2 - 26]] as const) {
      ctx.beginPath();
      ctx.arc(T * pt[0], pt[1], 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 2;
    this.roundRect(-T / 2, -L / 2, T, L, 6);
    ctx.stroke();
    ctx.restore();
  }

  // Carcaça de carro velho vista de cima: pintura desbotada, ferrugem,
  // vidro quebrado, farol queimado e roda faltando/murcha. A semente é
  // o id da cobertura, então cada carro tem seu estrago próprio, igual
  // nos dois celulares. Frente do carro aponta pra +x (flip vira).
  private drawCar(o: Obstacle) {
    const ctx = this.ctx;
    const vert = o.h > o.w;
    const L = vert ? o.h : o.w;
    const T = vert ? o.w : o.h;
    const paints: [string, string, string, string][] = [
      ["#b0563a", "#8a3b2e", "#5f271e", "#7c3527"], // vermelho enferrujado
      ["#4d8f88", "#2f6f6a", "#1e4a46", "#285f5a"], // verde-água desbotado
      ["#c49a45", "#a87f2d", "#75571c", "#93702a"], // mostarda
      ["#5d7ba3", "#3d5a80", "#293e59", "#35506f"], // azul empoeirado
      ["#8b939e", "#6b7280", "#4b5158", "#5d646d"], // cinza primer (van)
      ["#7d8455", "#5b6236", "#3f4426", "#4f552f"], // verde oliva
      ["#8f4653", "#6d2f3c", "#4a1f28", "#5f2a35"], // vinho
      ["#c47a45", "#a85f30", "#74401e", "#93552c"], // laranja queimado
      ["#4a4038", "#332b24", "#1d1712", "#28201a"], // queimado: só o carvão (pós-apocalipse)
    ];
    const burnt = (o.paint ?? 0) % paints.length === 8;
    const paint = paints[(o.paint ?? 0) % paints.length] ?? paints[0];
    const [light, body, dark, roof] = paint as [string, string, string, string];
    const rnd = seededRand(1000 + o.id * 77);
    const missingWheel = Math.floor(rnd() * 5); // 4 = nenhuma faltando
    const brokenLight = Math.floor(rnd() * 3); // 2 = os dois acesos
    const noHood = !o.van && rnd() < 0.28;
    const crackedGlass = rnd() < 0.6;
    ctx.save();
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    if (vert) ctx.rotate(Math.PI / 2);
    if (o.flip) ctx.scale(-1, 1);
    const rad = o.van ? 9 : 15;
    // sombra
    ctx.fillStyle = "rgba(0,0,0,.42)";
    this.roundRect(-L / 2 + 4, -T / 2 + 7, L, T, rad);
    ctx.fill();
    // rodas espiando pra fora da lataria (uma pode faltar ou estar murcha)
    const wheelX = o.van ? L * 0.36 : L * 0.33;
    const wheelPos: [number, number][] = [
      [wheelX, -T / 2 + 2], [wheelX, T / 2 - 2],
      [-wheelX, -T / 2 + 2], [-wheelX, T / 2 - 2],
    ];
    wheelPos.forEach(([wx, wy], i) => {
      if (i === missingWheel) {
        // sem roda: só o cubo enferrujado no chão
        ctx.fillStyle = "#241a14";
        ctx.beginPath();
        ctx.arc(wx, wy, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#8a5a34";
        ctx.lineWidth = 2;
        ctx.stroke();
        return;
      }
      const flat = i === (missingWheel + 2) % 4;
      ctx.fillStyle = "#14161a";
      this.roundRect(wx - 12, wy - (flat ? 4 : 7), 24, flat ? 8 : 14, 4);
      ctx.fill();
      ctx.strokeStyle = "#2c2f36";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = "#565d66";
      ctx.beginPath();
      ctx.arc(wx, wy, 3.4, 0, Math.PI * 2);
      ctx.fill();
    });
    // lataria
    const g = ctx.createLinearGradient(0, -T / 2, 0, T / 2);
    g.addColorStop(0, dark);
    g.addColorStop(0.28, body);
    g.addColorStop(0.5, light);
    g.addColorStop(0.72, body);
    g.addColorStop(1, dark);
    ctx.fillStyle = g;
    this.roundRect(-L / 2, -T / 2, L, T, rad);
    ctx.fill();
    ctx.save();
    this.roundRect(-L / 2, -T / 2, L, T, rad);
    ctx.clip();
    if (o.van) {
      // van: teto enorme com nervuras, cabine só na frente
      ctx.fillStyle = roof;
      this.roundRect(-L * 0.49, -T * 0.4, L * 0.76, T * 0.8, 7);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.35)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.14)";
      ctx.lineWidth = 2;
      for (let rx = -L * 0.44; rx < L * 0.24; rx += 15) {
        ctx.beginPath();
        ctx.moveTo(rx, -T * 0.38);
        ctx.lineTo(rx, T * 0.38);
        ctx.stroke();
      }
      // estepe jogado no teto
      ctx.fillStyle = "#191c20";
      ctx.beginPath();
      ctx.arc(-L * 0.34, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#3a4048";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(-L * 0.34, 0, 8, 0, Math.PI * 2);
      ctx.stroke();
      // para-brisa e janelinhas da cabine
      const vg = ctx.createLinearGradient(L * 0.27, 0, L * 0.47, 0);
      vg.addColorStop(0, "#24344a");
      vg.addColorStop(1, "#101927");
      ctx.fillStyle = vg;
      this.roundRect(L * 0.27, -T * 0.38, L * 0.2, T * 0.76, 6);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.16)";
      ctx.beginPath();
      ctx.moveTo(L * 0.34, -T * 0.38);
      ctx.lineTo(L * 0.42, -T * 0.38);
      ctx.lineTo(L * 0.36, T * 0.38);
      ctx.lineTo(L * 0.3, T * 0.38);
      ctx.closePath();
      ctx.fill();
      // porta lateral corrediça
      ctx.strokeStyle = "rgba(0,0,0,.45)";
      ctx.lineWidth = 2;
      this.roundRect(-L * 0.05, T * 0.3, L * 0.3, T * 0.16, 3);
      ctx.stroke();
    } else {
      // cabine de vidro com teto no meio
      const cg = ctx.createLinearGradient(-L * 0.26, 0, L * 0.26, 0);
      cg.addColorStop(0, "#101927");
      cg.addColorStop(0.5, "#24344a");
      cg.addColorStop(1, "#101927");
      ctx.fillStyle = cg;
      this.roundRect(-L * 0.26, -T * 0.38, L * 0.52, T * 0.76, 12);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.55)";
      ctx.lineWidth = 2;
      ctx.stroke();
      // brilho no para-brisa
      ctx.fillStyle = "rgba(255,255,255,.15)";
      ctx.beginPath();
      ctx.moveTo(L * 0.18, -T * 0.38);
      ctx.lineTo(L * 0.25, -T * 0.38);
      ctx.lineTo(L * 0.2, T * 0.38);
      ctx.lineTo(L * 0.15, T * 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = roof;
      this.roundRect(-L * 0.17, -T * 0.31, L * 0.34, T * 0.62, 9);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,.4)";
      ctx.stroke();
      if (noHood) {
        // sem capô: motor velho aparecendo
        ctx.fillStyle = "#191512";
        this.roundRect(L * 0.29, -T * 0.34, L * 0.18, T * 0.68, 5);
        ctx.fill();
        ctx.fillStyle = "#4b5158";
        this.roundRect(L * 0.33, -T * 0.2, L * 0.1, T * 0.4, 4);
        ctx.fill();
        ctx.fillStyle = "#2c2f36";
        ctx.beginPath();
        ctx.arc(L * 0.38, -T * 0.26, 5, 0, Math.PI * 2);
        ctx.arc(L * 0.38, T * 0.26, 5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // capô
        ctx.strokeStyle = "rgba(0,0,0,.4)";
        ctx.lineWidth = 2;
        this.roundRect(L * 0.29, -T * 0.34, L * 0.17, T * 0.68, 6);
        ctx.stroke();
      }
      // tampa do porta-malas e costuras das portas
      ctx.strokeStyle = "rgba(0,0,0,.4)";
      ctx.lineWidth = 2;
      this.roundRect(-L * 0.47, -T * 0.34, L * 0.16, T * 0.68, 6);
      ctx.stroke();
      for (const sy of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(-L * 0.24, sy * T * 0.44);
        ctx.lineTo(L * 0.26, sy * T * 0.44);
        ctx.moveTo(-L * 0.02, sy * T * 0.38);
        ctx.lineTo(-L * 0.02, sy * T * 0.48);
        ctx.moveTo(L * 0.24, sy * T * 0.38);
        ctx.lineTo(L * 0.24, sy * T * 0.48);
        ctx.stroke();
        // maçanetas
        ctx.strokeStyle = "rgba(230,230,230,.55)";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-L * 0.1, sy * T * 0.44);
        ctx.lineTo(-L * 0.04, sy * T * 0.44);
        ctx.moveTo(L * 0.12, sy * T * 0.44);
        ctx.lineTo(L * 0.18, sy * T * 0.44);
        ctx.stroke();
        ctx.strokeStyle = "rgba(0,0,0,.4)";
        ctx.lineWidth = 2;
      }
    }
    if (crackedGlass) {
      // vidro trincado: teia de rachadura no para-brisa
      const gx = o.van ? L * 0.37 : L * 0.21;
      const gy = (rnd() - 0.5) * T * 0.4;
      ctx.strokeStyle = "rgba(226,240,255,.75)";
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + rnd() * 0.5;
        const len = 7 + rnd() * 9;
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + Math.cos(a) * len, gy + Math.sin(a) * len * 0.7);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(gx, gy, 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    // ferrugem comendo a lataria, mais nas bordas
    const rustColors = burnt
      ? ["10,8,6", "26,20,15", "54,36,22", "16,12,9"]
      : ["146,74,38", "110,52,26", "178,102,52", "90,44,24"];
    for (let i = 0; i < 11; i++) {
      const rx = (rnd() - 0.5) * L * 0.94;
      const edge = rnd() < 0.65;
      const ry = edge
        ? (rnd() < 0.5 ? -1 : 1) * T * (0.3 + rnd() * 0.18)
        : (rnd() - 0.5) * T * 0.7;
      const rr = 3.5 + rnd() * 10;
      ctx.fillStyle = `rgba(${rustColors[i % rustColors.length]},${0.28 + rnd() * 0.3})`;
      ctx.beginPath();
      ctx.ellipse(rx, ry, rr, rr * (0.45 + rnd() * 0.4), rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    if (burnt) {
      // brasas ainda acesas dentro da carcaça queimada
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 ? "rgba(249,115,22,.8)" : "rgba(255,190,80,.85)";
        ctx.beginPath();
        ctx.arc((rnd() - 0.5) * L * 0.7, (rnd() - 0.5) * T * 0.6, 1.3 + rnd() * 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // riscos e poeira no teto
    ctx.strokeStyle = "rgba(240,240,240,.3)";
    ctx.lineWidth = 1.3;
    for (let i = 0; i < 3; i++) {
      const sx = (rnd() - 0.5) * L * 0.8;
      const sy2 = (rnd() - 0.5) * T * 0.8;
      ctx.beginPath();
      ctx.moveTo(sx, sy2);
      ctx.lineTo(sx + 12 + rnd() * 22, sy2 + (rnd() - 0.5) * 8);
      ctx.stroke();
    }
    ctx.restore();
    // para-choques, faróis (um pode estar queimado) e lanternas
    ctx.fillStyle = "#3f454e";
    this.roundRect(L / 2 - 5, -T * 0.42, 6, T * 0.84, 3);
    ctx.fill();
    this.roundRect(-L / 2 - 1, -T * 0.42, 6, T * 0.84, 3);
    ctx.fill();
    [-1, 1].forEach((sy, i) => {
      const broken = burnt || i === brokenLight;
      ctx.fillStyle = broken ? "#23262c" : "#f3e2ac";
      ctx.beginPath();
      ctx.arc(L / 2 - 8, sy * T * 0.3, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = broken ? "#101216" : "#8a7a4a";
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = burnt || i === (brokenLight + 1) % 3 ? "#571d1d" : "#b91c1c";
      this.roundRect(-L / 2 + 2, sy * T * 0.3 - 4.5, 5, 9, 2);
      ctx.fill();
    });
    // acabamento realista da lataria (camada estática,
    // custo zero por frame): verniz com fio de luz nas
    // laterais, sombra da saia, caixa de roda, retrovisor,
    // reflexo no vidro, placa e escorrido de ferrugem
    ctx.save();
    this.roundRect(-L / 2, -T / 2, L, T, rad);
    ctx.clip();
    // brilho de verniz correndo pela lateral de cima
    const sheen = ctx.createLinearGradient(0, -T / 2, 0, T / 2);
    sheen.addColorStop(0, "rgba(255,255,255,.30)");
    sheen.addColorStop(0.16, "rgba(255,255,255,.05)");
    sheen.addColorStop(0.5, "rgba(255,255,255,0)");
    sheen.addColorStop(0.84, "rgba(0,0,0,.10)");
    sheen.addColorStop(1, "rgba(0,0,0,.42)");
    ctx.fillStyle = sheen;
    ctx.fillRect(-L / 2, -T / 2, L, T);
    // reflexo diagonal no vidro da cabine
    if (!o.van) {
      ctx.fillStyle = "rgba(210,235,255,.20)";
      ctx.beginPath();
      ctx.moveTo(L * 0.02, -T * 0.38);
      ctx.lineTo(L * 0.13, -T * 0.38);
      ctx.lineTo(L * 0.03, T * 0.38);
      ctx.lineTo(-L * 0.08, T * 0.38);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(210,235,255,.12)";
      ctx.beginPath();
      ctx.moveTo(-L * 0.14, -T * 0.38);
      ctx.lineTo(-L * 0.09, -T * 0.38);
      ctx.lineTo(-L * 0.19, T * 0.38);
      ctx.lineTo(-L * 0.24, T * 0.38);
      ctx.closePath();
      ctx.fill();
    }
    // escorrido de ferrugem descendo das maçanetas e bordas
    if (!burnt) {
      for (let i = 0; i < 6; i++) {
        const rx = (rnd() - 0.5) * L * 0.86;
        const side = rnd() < 0.5 ? -1 : 1;
        const ry = side * T * (0.3 + rnd() * 0.14);
        const rl = 9 + rnd() * 20;
        const rg = ctx.createLinearGradient(rx, ry, rx, ry + side * rl * 0.4);
        rg.addColorStop(0, "rgba(146,74,38,.5)");
        rg.addColorStop(1, "rgba(146,74,38,0)");
        ctx.fillStyle = rg;
        ctx.fillRect(rx - 1.6, Math.min(ry, ry + side * rl * 0.4), 3.2, rl * 0.4);
        ctx.fillStyle = "rgba(110,52,26,.55)";
        ctx.beginPath();
        ctx.arc(rx, ry, 2 + rnd() * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    // caixa de roda: arco escuro em volta de cada roda
    ctx.strokeStyle = "rgba(8,8,10,.75)";
    ctx.lineWidth = 3.4;
    for (const [wx, wy] of wheelPos) {
      ctx.beginPath();
      ctx.ellipse(wx, wy, 15, 9.5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // retrovisores nas laterais da cabine
    if (!o.van) {
      for (const sy of [-1, 1]) {
        ctx.fillStyle = dark;
        this.roundRect(L * 0.2, sy * (T / 2 + 1) - 4, 11, 8, 3);
        ctx.fill();
        ctx.strokeStyle = "rgba(10,10,12,.7)";
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = "rgba(200,230,255,.65)";
        this.roundRect(L * 0.2 + 2, sy * (T / 2 + 1) - 2.4, 7, 4.8, 2);
        ctx.fill();
      }
    }
    // placa traseira + friso cromado do para-choque
    ctx.fillStyle = burnt ? "#2a2521" : "#e8e6da";
    this.roundRect(-L / 2 + 1.5, -9, 5.5, 18, 1.6);
    ctx.fill();
    ctx.strokeStyle = "rgba(20,20,24,.7)";
    ctx.lineWidth = 1;
    ctx.stroke();
    if (!burnt) {
      ctx.fillStyle = "rgba(30,50,110,.85)";
      ctx.fillRect(-L / 2 + 2.6, -7.5, 3.3, 4);
      ctx.fillStyle = "rgba(20,20,24,.75)";
      for (let i = 0; i < 3; i++) ctx.fillRect(-L / 2 + 2.8, -1.5 + i * 4.4, 3, 2.2);
    }
    ctx.strokeStyle = "rgba(230,238,245,.5)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(L / 2 + 0.5, -T * 0.4);
    ctx.lineTo(L / 2 + 0.5, T * 0.4);
    ctx.stroke();
    ctx.strokeStyle = "rgba(10,10,12,.65)";
    ctx.lineWidth = 2.5;
    this.roundRect(-L / 2, -T / 2, L, T, rad);
    ctx.stroke();
    ctx.restore();
  }

  // Pilha de pneus velhos: cobertura pequena do ferro-velho
  private drawTires(o: Obstacle) {
    const ctx = this.ctx;
    const rnd = seededRand(5000 + o.id * 31);
    ctx.save();
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    ctx.fillStyle = "rgba(0,0,0,.4)";
    ctx.beginPath();
    ctx.ellipse(4, 7, o.w * 0.52, o.h * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
    const tire = (tx: number, ty: number, r: number, top: boolean) => {
      ctx.fillStyle = top ? "#22262c" : "#191c20";
      ctx.beginPath();
      ctx.arc(tx, ty, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#33383f";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.09)";
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(tx, ty, r - 3.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#101216";
      ctx.beginPath();
      ctx.arc(tx, ty, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#3a4048";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#05070a";
      ctx.beginPath();
      ctx.arc(tx, ty, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    };
    tire(-13, -12, 17, false);
    tire(14, -10, 16, false);
    tire(-11, 14, 16, false);
    tire(14, 13, 17, false);
    tire(1, 0, 15.5, true);
    // terra e ferrugem nos pneus
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = `rgba(146,102,58,${0.25 + rnd() * 0.3})`;
      ctx.beginPath();
      ctx.ellipse((rnd() - 0.5) * o.w * 0.8, (rnd() - 0.5) * o.h * 0.8, 2 + rnd() * 4, 1.5 + rnd() * 3, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Pedaço de prédio quebrado visto de cima (pós-apocalipse):
  // laje de concreto rachada, janelas estouradas (umas ainda com
  // fogo dentro), vergalhão torto saindo das bordas e entulho por
  // cima. Destrutível: racha mais conforme apanha, igual tijolo.
  private drawRuin(o: Obstacle) {
    const ctx = this.ctx;
    const rnd = seededRand(7000 + o.id * 53);
    // sombra comprida, como prédio caído no fim da tarde
    ctx.fillStyle = "rgba(0,0,0,.45)";
    this.roundRect(o.x + 6, o.y + 9, o.w, o.h, 5);
    ctx.fill();
    const g = ctx.createLinearGradient(o.x, o.y, o.x + o.w, o.y + o.h);
    g.addColorStop(0, "#7a6a58");
    g.addColorStop(0.55, "#5d5042");
    g.addColorStop(1, "#41372c");
    ctx.fillStyle = g;
    this.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.fill();
    ctx.save();
    this.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.clip();
    // laje interna mais clara, deslocada (andar que desabou torto)
    ctx.fillStyle = "rgba(196,178,152,.16)";
    this.roundRect(o.x + 7, o.y + 7, o.w - 20, o.h - 20, 4);
    ctx.fill();
    // grade de vigas/andares
    ctx.strokeStyle = "rgba(30,24,18,.45)";
    ctx.lineWidth = 2;
    const step = 34;
    for (let gx = o.x + step; gx < o.x + o.w - 4; gx += step) {
      ctx.beginPath();
      ctx.moveTo(gx, o.y + 3);
      ctx.lineTo(gx, o.y + o.h - 3);
      ctx.stroke();
    }
    for (let gy = o.y + step; gy < o.y + o.h - 4; gy += step) {
      ctx.beginPath();
      ctx.moveTo(o.x + 3, gy);
      ctx.lineTo(o.x + o.w - 3, gy);
      ctx.stroke();
    }
    // janelas estouradas: buracos escuros, alguns com fogo dentro
    const cols = Math.max(1, Math.floor(o.w / step));
    const rows = Math.max(1, Math.floor(o.h / step));
    for (let cxI = 0; cxI < cols; cxI++) {
      for (let cyI = 0; cyI < rows; cyI++) {
        if (rnd() < 0.38) continue;
        const wx = o.x + 8 + cxI * step + rnd() * 4;
        const wy = o.y + 8 + cyI * step + rnd() * 4;
        const ww = Math.min(18, o.w - 16);
        const wh = Math.min(15, o.h - 16);
        if (ww < 7 || wh < 6) continue;
        const burning = rnd() < 0.3;
        ctx.fillStyle = burning ? "#3a1607" : "#17120e";
        ctx.fillRect(wx, wy, ww, wh);
        if (burning) {
          const fg = ctx.createRadialGradient(
            wx + ww / 2, wy + wh / 2, 1, wx + ww / 2, wy + wh / 2, ww * 0.75,
          );
          fg.addColorStop(0, "rgba(255,190,80,.95)");
          fg.addColorStop(0.55, "rgba(249,115,22,.75)");
          fg.addColorStop(1, "rgba(154,52,18,0)");
          ctx.fillStyle = fg;
          ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
        } else {
          ctx.fillStyle = "rgba(255,255,255,.10)";
          ctx.fillRect(wx, wy, ww, 2.5);
        }
        ctx.strokeStyle = "rgba(20,15,10,.8)";
        ctx.lineWidth = 1.6;
        ctx.strokeRect(wx, wy, ww, wh);
      }
    }
    // manchas de queimado e poeira
    for (let i = 0; i < 7; i++) {
      const px = o.x + rnd() * o.w;
      const py = o.y + rnd() * o.h;
      const pr = 12 + rnd() * 30;
      ctx.fillStyle = i % 2 ? "rgba(12,9,7,.30)" : "rgba(214,196,168,.14)";
      ctx.beginPath();
      ctx.ellipse(px, py, pr, pr * 0.55, rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // rachaduras atravessando a laje
    ctx.strokeStyle = "rgba(24,18,12,.75)";
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 3; i++) {
      let px = o.x + rnd() * o.w;
      let py = o.y + rnd() * o.h;
      ctx.beginPath();
      ctx.moveTo(px, py);
      for (let k = 0; k < 4; k++) {
        px += (rnd() - 0.5) * o.w * 0.45;
        py += (rnd() - 0.5) * o.h * 0.45;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    // entulho jogado por cima da laje
    for (let i = 0; i < 12; i++) {
      const px = o.x + 5 + rnd() * (o.w - 10);
      const py = o.y + 5 + rnd() * (o.h - 10);
      const s = 3 + rnd() * 7;
      ctx.fillStyle = ["#8a7a66", "#6e5f4e", "#9c8a72", "#7c4a2e"][i % 4] as string;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rnd() * Math.PI);
      ctx.fillRect(-s / 2, -s / 3, s, s * 0.66);
      ctx.restore();
    }
    // dano de tiro: escurece e racha mais (igual tijolo)
    const dmg = 1 - o.hp / o.maxHp;
    if (dmg > 0) {
      ctx.fillStyle = `rgba(30,20,12,${0.15 + dmg * 0.35})`;
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.strokeStyle = "rgba(15,10,6,.9)";
      ctx.lineWidth = 2.2;
      const cxm = o.x + o.w / 2;
      const cym = o.y + o.h / 2;
      ctx.beginPath();
      ctx.moveTo(cxm - o.w * 0.34, cym - o.h * 0.3);
      ctx.lineTo(cxm - o.w * 0.1, cym + o.h * 0.05);
      ctx.lineTo(cxm + o.w * 0.14, cym - o.h * 0.16);
      ctx.lineTo(cxm + o.w * 0.36, cym + o.h * 0.28);
      if (dmg > 0.5) {
        ctx.moveTo(cxm, cym);
        ctx.lineTo(cxm - o.w * 0.2, cym + o.h * 0.4);
        ctx.moveTo(cxm + o.w * 0.14, cym - o.h * 0.16);
        ctx.lineTo(cxm + o.w * 0.24, cym - o.h * 0.44);
      }
      ctx.stroke();
    }
    ctx.restore();
    // borda quebrada + vergalhões tortos saindo
    ctx.strokeStyle = "#2c241b";
    ctx.lineWidth = 2.5;
    this.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.stroke();
    ctx.strokeStyle = "#9a5a30";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      const side = Math.floor(rnd() * 4);
      const t = 0.12 + rnd() * 0.76;
      const bx = side === 0 ? o.x + o.w * t : side === 1 ? o.x + o.w * t : side === 2 ? o.x : o.x + o.w;
      const by = side === 0 ? o.y : side === 1 ? o.y + o.h : o.y + o.h * t;
      const dx = side === 2 ? -1 : side === 3 ? 1 : (rnd() - 0.5) * 0.9;
      const dy = side === 0 ? -1 : side === 1 ? 1 : (rnd() - 0.5) * 0.9;
      const len = 7 + rnd() * 9;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + dx * len, by + dy * len);
      ctx.lineTo(bx + dx * len + (rnd() - 0.5) * 7, by + dy * len + (rnd() - 0.5) * 7);
      ctx.stroke();
    }
    ctx.lineCap = "butt";
  }

  // Pilha de escombros (pós-apocalipse): monte de concreto quebrado,
  // tijolo, viga torta e poeira — indestrutível, igual caixa/concreto.
  private drawRubble(o: Obstacle) {
    const ctx = this.ctx;
    const rnd = seededRand(9000 + o.id * 41);
    ctx.save();
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    // sombra e base do monte
    ctx.fillStyle = "rgba(0,0,0,.45)";
    ctx.beginPath();
    ctx.ellipse(5, 8, o.w * 0.54, o.h * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    const g = ctx.createRadialGradient(-o.w * 0.12, -o.h * 0.16, 6, 0, 0, Math.max(o.w, o.h) * 0.62);
    g.addColorStop(0, "#8d7c66");
    g.addColorStop(0.6, "#66573f");
    g.addColorStop(1, "#453a2c");
    ctx.fillStyle = g;
    ctx.beginPath();
    const bumps = 11;
    for (let i = 0; i <= bumps; i++) {
      const a = (i / bumps) * Math.PI * 2;
      const rr = 0.86 + rnd() * 0.2;
      const px = Math.cos(a) * o.w * 0.5 * rr;
      const py = Math.sin(a) * o.h * 0.5 * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(28,21,14,.8)";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // pedaços de concreto e tijolo espalhados no monte
    const chunkColors = ["#9c8a72", "#7d6c56", "#b09a7c", "#8a5a38", "#6e5f4e", "#a8542f"];
    for (let i = 0; i < 18; i++) {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * 0.82;
      const px = Math.cos(a) * o.w * 0.5 * d;
      const py = Math.sin(a) * o.h * 0.5 * d;
      const s = 5 + rnd() * 13;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rnd() * Math.PI);
      ctx.fillStyle = "rgba(0,0,0,.3)";
      ctx.fillRect(-s / 2 + 1.5, -s / 3 + 2, s, s * 0.66);
      ctx.fillStyle = chunkColors[i % chunkColors.length] as string;
      ctx.fillRect(-s / 2, -s / 3, s, s * 0.66);
      ctx.fillStyle = "rgba(255,244,220,.20)";
      ctx.fillRect(-s / 2, -s / 3, s, s * 0.22);
      ctx.restore();
    }
    // viga de ferro torta atravessada
    ctx.strokeStyle = "#33302c";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    const va = rnd() * Math.PI;
    const vx = Math.cos(va) * o.w * 0.36;
    const vy = Math.sin(va) * o.h * 0.36;
    ctx.beginPath();
    ctx.moveTo(-vx, -vy);
    ctx.quadraticCurveTo((rnd() - 0.5) * 18, (rnd() - 0.5) * 18, vx, vy);
    ctx.stroke();
    ctx.strokeStyle = "rgba(178,102,52,.65)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-vx, -vy - 1.5);
    ctx.quadraticCurveTo(0, -3, vx, vy - 1.5);
    ctx.stroke();
    ctx.lineCap = "butt";
    // centro queimado com brasas acesas
    ctx.fillStyle = "rgba(14,10,7,.5)";
    ctx.beginPath();
    ctx.ellipse(0, 0, o.w * 0.22, o.h * 0.2, rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = i % 2 ? "rgba(249,115,22,.85)" : "rgba(255,190,80,.9)";
      ctx.beginPath();
      ctx.arc((rnd() - 0.5) * o.w * 0.34, (rnd() - 0.5) * o.h * 0.3, 1.4 + rnd() * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Navio pirata atravessado no centro do porto, visto de
  // cima: casco de madeira escura com filete dourado, convés
  // de tábuas, cabine na popa, dois mastros com vergas e vela
  // enrolada, canhões nas laterais e lanternas acesas.
  // Indestrutível: é o cover grande da arena.
  private drawShip(o: Obstacle) {
    const ctx = this.ctx;
    const rnd = seededRand(21000 + o.id * 71);
    const cx = o.x + o.w / 2;
    const cy = o.y + o.h / 2;
    // sombra no cais/água
    ctx.fillStyle = "rgba(0,0,0,.5)";
    ctx.beginPath();
    ctx.ellipse(cx + 8, cy + 12, o.w * 0.52, o.h * 0.54, 0, 0, Math.PI * 2);
    ctx.fill();
    // casco: popa achatada à esquerda, proa apontada à direita
    const hull = (inset: number) => {
      const x0 = o.x + inset;
      const x1 = o.x + o.w - inset;
      const y0 = o.y + inset;
      const y1 = o.y + o.h - inset;
      ctx.beginPath();
      ctx.moveTo(x0 + 26, y0);
      ctx.lineTo(x1 - 64, y0);
      ctx.quadraticCurveTo(x1 - 8, y0 + 8, x1, cy);
      ctx.quadraticCurveTo(x1 - 8, y1 - 8, x1 - 64, y1);
      ctx.lineTo(x0 + 26, y1);
      ctx.quadraticCurveTo(x0, y1 - 14, x0, cy);
      ctx.quadraticCurveTo(x0, y0 + 14, x0 + 26, y0);
      ctx.closePath();
    };
    const hg = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
    hg.addColorStop(0, "#4a2f1a");
    hg.addColorStop(0.5, "#2e1d10");
    hg.addColorStop(1, "#1d120a");
    ctx.fillStyle = hg;
    hull(2);
    ctx.fill();
    ctx.strokeStyle = "#c9973f";
    ctx.lineWidth = 3.4;
    ctx.stroke();
    // convés de tábuas
    ctx.save();
    hull(15);
    ctx.clip();
    const dg = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
    dg.addColorStop(0, "#9a6c38");
    dg.addColorStop(0.5, "#7c5327");
    dg.addColorStop(1, "#5d3d1e");
    ctx.fillStyle = dg;
    ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.strokeStyle = "rgba(52,34,16,.55)";
    ctx.lineWidth = 2;
    for (let py = o.y + 13; py < o.y + o.h; py += 13) {
      ctx.beginPath();
      ctx.moveTo(o.x, py);
      ctx.lineTo(o.x + o.w, py);
      ctx.stroke();
    }
    for (let i = 0; i < 22; i++) {
      ctx.fillStyle = `rgba(60,38,18,${0.1 + rnd() * 0.18})`;
      ctx.fillRect(o.x + rnd() * o.w, o.y + rnd() * o.h, 4 + rnd() * 14, 2 + rnd() * 3);
    }
    // canhões enfileirados nas duas laterais do convés
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const px = o.x + 74 + i * 42;
        const py = cy + side * (o.h / 2 - 24);
        ctx.fillStyle = "#171a1f";
        ctx.beginPath();
        ctx.arc(px, py, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#c9973f";
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.fillStyle = "#3a3f46";
        ctx.fillRect(px - 3, py + side * 5, 6, side * 9);
      }
    }
    // carga no convés: barris e caixotes pintados
    for (const [bx, by] of [[0.24, 0.3], [0.3, 0.72], [0.82, 0.68]] as const) {
      ctx.fillStyle = "#8f6535";
      ctx.beginPath();
      ctx.arc(o.x + o.w * bx, o.y + o.h * by, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#3a3f46";
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = "rgba(20,12,6,.9)";
    ctx.lineWidth = 2.4;
    hull(15);
    ctx.stroke();
    // cabine da popa com telhado e janelinhas acesas
    const cabX = o.x + 22;
    const cabW = 58;
    ctx.fillStyle = "rgba(0,0,0,.4)";
    this.roundRect(cabX + 4, o.y + 24, cabW, o.h - 40, 6);
    ctx.fill();
    const cg = ctx.createLinearGradient(cabX, o.y, cabX + cabW, o.y);
    cg.addColorStop(0, "#6e4525");
    cg.addColorStop(1, "#4a2c14");
    ctx.fillStyle = cg;
    this.roundRect(cabX, o.y + 20, cabW, o.h - 40, 6);
    ctx.fill();
    ctx.strokeStyle = "#c9973f";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = "rgba(255,205,110,.95)";
      ctx.fillRect(cabX + 10 + i * 17, cy - 7, 10, 14);
      ctx.strokeStyle = "rgba(30,18,8,.85)";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(cabX + 10 + i * 17, cy - 7, 10, 14);
    }
    // mastros com verga, vela enrolada e cordas até o casco
    for (const fx of [0.42, 0.68]) {
      const mx = o.x + o.w * fx;
      ctx.strokeStyle = "rgba(24,16,10,.75)";
      ctx.lineWidth = 1.6;
      for (const [rx, ry] of [[o.x + 30, o.y + 12], [o.x + 30, o.y + o.h - 12], [o.x + o.w - 34, o.y + 14], [o.x + o.w - 34, o.y + o.h - 14]] as const) {
        ctx.beginPath();
        ctx.moveTo(mx, cy);
        ctx.lineTo(rx, ry);
        ctx.stroke();
      }
      // verga atravessada com a vela creme enrolada nela
      ctx.strokeStyle = "#3d2812";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(mx, o.y + 12);
      ctx.lineTo(mx, o.y + o.h - 12);
      ctx.stroke();
      ctx.lineCap = "butt";
      const sg = ctx.createLinearGradient(mx - 8, 0, mx + 8, 0);
      sg.addColorStop(0, "#d8c8a4");
      sg.addColorStop(0.5, "#f4ecd6");
      sg.addColorStop(1, "#c9b48c");
      ctx.fillStyle = sg;
      this.roundRect(mx - 7, o.y + 18, 14, o.h - 36, 7);
      ctx.fill();
      ctx.strokeStyle = "rgba(130,106,66,.7)";
      ctx.lineWidth = 1.8;
      ctx.stroke();
      for (let py = o.y + 34; py < o.y + o.h - 24; py += 22) {
        ctx.beginPath();
        ctx.moveTo(mx - 7, py);
        ctx.lineTo(mx + 7, py);
        ctx.stroke();
      }
      // mastro e cesto da gávea no centro
      ctx.fillStyle = "#5d3a1e";
      ctx.beginPath();
      ctx.arc(mx, cy, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#c9973f";
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fillStyle = "#2c1c0e";
      ctx.beginPath();
      ctx.arc(mx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    // bandeira preta com âncora dourada no mastro principal
    const flagX = o.x + o.w * 0.42;
    ctx.fillStyle = "#101318";
    ctx.beginPath();
    ctx.moveTo(flagX, cy - 4);
    ctx.quadraticCurveTo(flagX - 30, cy - 16, flagX - 52, cy - 6);
    ctx.quadraticCurveTo(flagX - 30, cy + 4, flagX, cy + 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(201,151,63,.8)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.strokeStyle = "#f5c04e";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(flagX - 30, cy - 8);
    ctx.lineTo(flagX - 30, cy + 3);
    ctx.moveTo(flagX - 36, cy - 4);
    ctx.lineTo(flagX - 24, cy - 4);
    ctx.moveTo(flagX - 38, cy - 1);
    ctx.quadraticCurveTo(flagX - 38, cy + 5, flagX - 30, cy + 5);
    ctx.quadraticCurveTo(flagX - 22, cy + 5, flagX - 22, cy - 1);
    ctx.stroke();
    ctx.lineCap = "butt";
    // lanternas da popa e da proa + nome no casco
    for (const [lx, ly] of [[o.x + 18, cy], [o.x + o.w - 24, cy]] as const) {
      const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 17);
      glow.addColorStop(0, "rgba(255,205,110,.95)");
      glow.addColorStop(1, "rgba(255,170,60,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(lx, ly, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffe3a3";
      ctx.beginPath();
      ctx.arc(lx, ly, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#f5c04e";
    ctx.font = "900 14px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("PORTO PIRATA", cx + 18, o.y + o.h - 9);
    ctx.textBaseline = "alphabetic";
  }

  // Plataforma de madeira do cais vista de cima: deck de
  // tábuas com borda dourada, postes nos cantos, corda de
  // proteção e lanterna. Destrutível: escurece e racha
  // conforme apanha, igual parede.
  private drawPlatform(o: Obstacle) {
    const ctx = this.ctx;
    const rnd = seededRand(23000 + o.id * 59);
    const frac = clamp(o.hp / o.maxHp, 0, 1);
    ctx.fillStyle = "rgba(0,0,0,.48)";
    this.roundRect(o.x + 7, o.y + 10, o.w, o.h, 7);
    ctx.fill();
    // postes de sustentação aparecendo nas bordas
    ctx.fillStyle = "#3d2812";
    for (const [px, py] of [[6, 6], [o.w - 6, 6], [6, o.h - 6], [o.w - 6, o.h - 6], [o.w / 2, 5], [o.w / 2, o.h - 5]] as const) {
      ctx.beginPath();
      ctx.arc(o.x + px, o.y + py, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    // deck de tábuas azuladas de madeira molhada
    const g = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
    g.addColorStop(0, "#7a5a34");
    g.addColorStop(0.5, "#66482a");
    g.addColorStop(1, "#4e3620");
    ctx.fillStyle = g;
    this.roundRect(o.x, o.y, o.w, o.h, 7);
    ctx.fill();
    ctx.save();
    this.roundRect(o.x, o.y, o.w, o.h, 7);
    ctx.clip();
    ctx.strokeStyle = "rgba(38,24,12,.6)";
    ctx.lineWidth = 2;
    for (let px = o.x + 16; px < o.x + o.w; px += 16) {
      ctx.beginPath();
      ctx.moveTo(px, o.y);
      ctx.lineTo(px, o.y + o.h);
      ctx.stroke();
    }
    // brilho molhado azulado do porto sobre as tábuas
    const sheen = ctx.createLinearGradient(o.x, o.y, o.x + o.w, o.y + o.h);
    sheen.addColorStop(0, "rgba(96,165,220,.20)");
    sheen.addColorStop(0.5, "rgba(96,165,220,0)");
    sheen.addColorStop(1, "rgba(30,80,130,.22)");
    ctx.fillStyle = sheen;
    ctx.fillRect(o.x, o.y, o.w, o.h);
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = `rgba(44,28,14,${0.12 + rnd() * 0.2})`;
      ctx.fillRect(o.x + rnd() * o.w, o.y + rnd() * o.h, 3 + rnd() * 12, 2 + rnd() * 3);
    }
    // dano: escurece e racha as tábuas
    if (frac < 0.85) {
      ctx.fillStyle = `rgba(18,12,7,${(0.85 - frac) * 0.55})`;
      ctx.fillRect(o.x, o.y, o.w, o.h);
      ctx.strokeStyle = "rgba(14,9,5,.8)";
      ctx.lineWidth = 2;
      const cracks = Math.round((1 - frac) * 8);
      for (let i = 0; i < cracks; i++) {
        let cxp = o.x + rnd() * o.w;
        let cyp = o.y + rnd() * o.h;
        ctx.beginPath();
        ctx.moveTo(cxp, cyp);
        for (let k = 0; k < 3; k++) {
          cxp += (rnd() - 0.5) * 40;
          cyp += (rnd() - 0.5) * 40;
          ctx.lineTo(cxp, cyp);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
    // borda dourada e corda de proteção com postes
    ctx.strokeStyle = "#c9973f";
    ctx.lineWidth = 3;
    this.roundRect(o.x + 2, o.y + 2, o.w - 4, o.h - 4, 6);
    ctx.stroke();
    ctx.strokeStyle = "rgba(232,220,192,.85)";
    ctx.lineWidth = 2.4;
    for (const sideY of [o.y + 10, o.y + o.h - 10]) {
      ctx.beginPath();
      for (let px = o.x + 12; px < o.x + o.w - 12; px += 34) {
        ctx.moveTo(px, sideY);
        ctx.quadraticCurveTo(px + 17, sideY + 6, Math.min(px + 34, o.x + o.w - 12), sideY);
      }
      ctx.stroke();
    }
    ctx.fillStyle = "#3d2812";
    for (let px = o.x + 12; px <= o.x + o.w - 10; px += 34) {
      for (const py of [o.y + 10, o.y + o.h - 10]) {
        ctx.beginPath();
        ctx.arc(px, py, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // lanterna dourada num canto da plataforma
    const lx = o.x + o.w - 18;
    const ly = o.y + 18;
    const glow = ctx.createRadialGradient(lx, ly, 1, lx, ly, 16);
    glow.addColorStop(0, "rgba(255,205,110,.9)");
    glow.addColorStop(1, "rgba(255,170,60,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lx, ly, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffe3a3";
    ctx.beginPath();
    ctx.arc(lx, ly, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Caixote de madeira do porto: tábuas com reforço em X e
  // pregos nos cantos. Destrutível, racha conforme apanha.
  private drawCrate(o: Obstacle) {
    const ctx = this.ctx;
    const rnd = seededRand(13000 + o.id * 37);
    const frac = clamp(o.hp / o.maxHp, 0, 1);
    ctx.fillStyle = "rgba(0,0,0,.42)";
    this.roundRect(o.x + 4, o.y + 6, o.w, o.h, 5);
    ctx.fill();
    const g = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
    g.addColorStop(0, "#b07f47");
    g.addColorStop(1, "#8a5f31");
    ctx.fillStyle = g;
    this.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.fill();
    ctx.save();
    this.roundRect(o.x, o.y, o.w, o.h, 5);
    ctx.clip();
    ctx.strokeStyle = "rgba(70,44,18,.55)";
    ctx.lineWidth = 2;
    const rows = Math.max(2, Math.round(o.h / 18));
    for (let i = 1; i < rows; i++) {
      const py = o.y + (o.h / rows) * i;
      ctx.beginPath();
      ctx.moveTo(o.x, py);
      ctx.lineTo(o.x + o.w, py);
      ctx.stroke();
    }
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = `rgba(84,52,22,${0.14 + rnd() * 0.18})`;
      ctx.fillRect(o.x + rnd() * o.w, o.y + rnd() * o.h, 4 + rnd() * 12, 2 + rnd() * 3);
    }
    if (frac < 0.8) {
      ctx.fillStyle = `rgba(26,16,8,${(0.8 - frac) * 0.6})`;
      ctx.fillRect(o.x, o.y, o.w, o.h);
    }
    ctx.restore();
    // moldura e X de reforço
    ctx.strokeStyle = "#6e4a24";
    ctx.lineWidth = 5;
    this.roundRect(o.x + 3, o.y + 3, o.w - 6, o.h - 6, 4);
    ctx.stroke();
    ctx.strokeStyle = "rgba(110,74,36,.9)";
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(o.x + 6, o.y + 6);
    ctx.lineTo(o.x + o.w - 6, o.y + o.h - 6);
    ctx.moveTo(o.x + o.w - 6, o.y + 6);
    ctx.lineTo(o.x + 6, o.y + o.h - 6);
    ctx.stroke();
    ctx.fillStyle = "#3d2812";
    for (const [nx, ny] of [[9, 9], [o.w - 9, 9], [9, o.h - 9], [o.w - 9, o.h - 9]] as const) {
      ctx.beginPath();
      ctx.arc(o.x + nx, o.y + ny, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Pilha de barris do porto vista de cima: tampas de madeira
  // com aro de ferro. Indestrutível, igual pneu/concreto.
  private drawBarrel(o: Obstacle) {
    const ctx = this.ctx;
    const rnd = seededRand(15000 + o.id * 43);
    ctx.save();
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    ctx.fillStyle = "rgba(0,0,0,.42)";
    ctx.beginPath();
    ctx.ellipse(4, 7, o.w * 0.52, o.h * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
    const barrel = (bx: number, by: number, r: number) => {
      const g = ctx.createRadialGradient(bx - r * 0.3, by - r * 0.3, 2, bx, by, r);
      g.addColorStop(0, "#b5854e");
      g.addColorStop(0.75, "#8f6535");
      g.addColorStop(1, "#6e4a24");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
      // aduelas da tampa
      ctx.save();
      ctx.beginPath();
      ctx.arc(bx, by, r - 1, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = "rgba(70,44,18,.55)";
      ctx.lineWidth = 1.8;
      for (let px = bx - r + 7; px < bx + r; px += 7) {
        ctx.beginPath();
        ctx.moveTo(px, by - r);
        ctx.lineTo(px, by + r);
        ctx.stroke();
      }
      ctx.restore();
      // aro de ferro e tampinha
      ctx.strokeStyle = "#3a3f46";
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.arc(bx, by, r - 1.7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#5d3a1e";
      ctx.beginPath();
      ctx.arc(bx + r * 0.34, by - r * 0.3, 3, 0, Math.PI * 2);
      ctx.fill();
    };
    barrel(-14, -13, 17);
    barrel(15, -11, 16);
    barrel(-12, 15, 16);
    barrel(14, 14, 17);
    barrel(1, 0, 15);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = `rgba(120,84,40,${0.25 + rnd() * 0.3})`;
      ctx.beginPath();
      ctx.ellipse((rnd() - 0.5) * o.w * 0.8, (rnd() - 0.5) * o.h * 0.8, 2 + rnd() * 4, 1.5 + rnd() * 3, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Canhão do porto visto de cima: base de madeira, rodas,
  // cano de ferro com anéis dourados apontado pro centro da
  // arena e pilha de balas ao lado. Indestrutível.
  private drawCannon(o: Obstacle) {
    const ctx = this.ctx;
    const cx = o.x + o.w / 2;
    const cy = o.y + o.h / 2;
    // cano apontado pro centro do cais
    const dir = cx < AW / 2 ? 1 : -1;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(dir, 1);
    ctx.fillStyle = "rgba(0,0,0,.45)";
    ctx.beginPath();
    ctx.ellipse(5, 9, o.w * 0.52, o.h * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();
    // base redonda de pedra/madeira do posto do canhão
    const bg = ctx.createRadialGradient(-8, -8, 4, 0, 0, o.w * 0.5);
    bg.addColorStop(0, "#5b6b7d");
    bg.addColorStop(0.75, "#3d4a5a");
    bg.addColorStop(1, "#27313e");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(0, 0, o.w * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#c9973f";
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.strokeStyle = "rgba(16,24,34,.55)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * o.w * 0.2, Math.sin(a) * o.w * 0.2);
      ctx.lineTo(Math.cos(a) * o.w * 0.47, Math.sin(a) * o.w * 0.47);
      ctx.stroke();
    }
    // carreta de madeira e rodas
    ctx.fillStyle = "#6e4a24";
    this.roundRect(-26, -17, 44, 34, 6);
    ctx.fill();
    ctx.strokeStyle = "rgba(40,26,12,.85)";
    ctx.lineWidth = 2.4;
    ctx.stroke();
    for (const wy of [-21, 21]) {
      ctx.fillStyle = "#4a3018";
      ctx.beginPath();
      ctx.arc(-8, wy, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#2c1c0e";
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.strokeStyle = "#8a6238";
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        ctx.beginPath();
        ctx.moveTo(-8, wy);
        ctx.lineTo(-8 + Math.cos(a) * 9, wy + Math.sin(a) * 9);
        ctx.stroke();
      }
    }
    // cano de ferro afunilando pra boca, anéis dourados
    const barrelG = ctx.createLinearGradient(0, -11, 0, 11);
    barrelG.addColorStop(0, "#4b5563");
    barrelG.addColorStop(0.45, "#1f242c");
    barrelG.addColorStop(1, "#0d1015");
    ctx.fillStyle = barrelG;
    ctx.beginPath();
    ctx.moveTo(-24, -10);
    ctx.lineTo(30, -6.5);
    ctx.lineTo(30, 6.5);
    ctx.lineTo(-24, 10);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,.8)";
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = "#c9973f";
    for (const [rx, rh] of [[-16, 10.6], [2, 9.2], [24, 7.6]] as const) {
      ctx.fillRect(rx - 2.4, -rh, 4.8, rh * 2);
    }
    // boca do cano e culatra
    ctx.fillStyle = "#05070a";
    ctx.beginPath();
    ctx.ellipse(31, 0, 4.6, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f5c04e";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#2c333d";
    ctx.beginPath();
    ctx.arc(-27, 0, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#c9973f";
    ctx.stroke();
    // pilha de balas de canhão ao lado da carreta
    for (const [bx, by, br] of [[-24, 27, 7], [-10, 29, 7], [-17, 19, 6.4]] as const) {
      const ballG = ctx.createRadialGradient(bx - 2, by - 2, 1, bx, by, br);
      ballG.addColorStop(0, "#6b7684");
      ballG.addColorStop(1, "#14181f");
      ctx.fillStyle = ballG;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // escudo curvado sempre virado pro adversário: parede em arco
  // acompanhando o rival (não é mais bolha em volta), visual de
  // vidro azul brilhando — brilho em camadas de traço (sem
  // shadowBlur, pra não pesar no celular), borda luminosa com
  // núcleo branco e reflexo correndo pela parede — com favos e
  // painéis. Tiro batendo faz brilho e ondulação no ponto do
  // impacto; conforme a vida cai, rachaduras aparecem na parede,
  // ela enfraquece e a borda muda de cor (azul -> amarelo ->
  // vermelho piscando). Barrinha acima do soldado mostra a vida
  // que resta.
  // ---------- Base no Deserto: desenho das coberturas ----------
  // começo comum das peças da base: vai pro centro da peça e
  // espelha conforme o canto dela (paint bit 1 = horizontal,
  // bit 2 = vertical), pra peça olhar pro centro da arena
  // igual na imagem de referência. Quem chama desenha em
  // coordenadas locais centradas e fecha com ctx.restore().
  private beginBasePiece(o: Obstacle) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(o.x + o.w / 2, o.y + o.h / 2);
    if (o.rot) ctx.rotate(o.rot);
    const paint = o.paint ?? 0;
    ctx.scale(paint & 1 ? -1 : 1, paint & 2 ? -1 : 1);
    // sombra da peça no chão
    ctx.fillStyle = "rgba(43,26,14,.38)";
    this.roundRect(-o.w / 2 + 4, -o.h / 2 + 7, o.w, o.h, 8);
    ctx.fill();
  }

  // parede de sacos de areia em coordenadas locais
  private sandbagWall(x: number, y: number, w: number, h: number) {
    const ctx = this.ctx;
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, "#c8ab74");
    g.addColorStop(1, "#9a7c4c");
    ctx.fillStyle = g;
    this.roundRect(x, y, w, h, Math.min(9, h / 2));
    ctx.fill();
    ctx.save();
    this.roundRect(x, y, w, h, Math.min(9, h / 2));
    ctx.clip();
    const rows = Math.max(1, Math.round(h / 15));
    const rowH = h / rows;
    const bagW = Math.max(18, w / Math.max(2, Math.round(w / 26)));
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (bagW / 2);
      for (let bx = x - bagW + off; bx < x + w; bx += bagW) {
        const cxb = bx + bagW / 2;
        const cyb = y + r * rowH + rowH / 2;
        ctx.fillStyle = (Math.round((bx - x) / bagW) + r) % 2 ? "#d3b67f" : "#b8945e";
        ctx.beginPath();
        ctx.ellipse(cxb, cyb, bagW / 2 - 1.2, rowH / 2 - 1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(84,64,32,.6)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.strokeStyle = "rgba(255,242,208,.45)";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(cxb - bagW * 0.27, cyb - rowH * 0.16);
        ctx.quadraticCurveTo(cxb, cyb - rowH * 0.32, cxb + bagW * 0.27, cyb - rowH * 0.16);
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.strokeStyle = "#6d5530";
    ctx.lineWidth = 2;
    this.roundRect(x, y, w, h, Math.min(9, h / 2));
    ctx.stroke();
  }

  // caixa militar verde (ou camuflada) em coordenadas locais
  private milCrate(x: number, y: number, w: number, h: number, camo = false, seed = 0) {
    const ctx = this.ctx;
    const rnd = seededRand(21000 + seed * 53);
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, camo ? "#77804f" : "#5f7040");
    g.addColorStop(1, camo ? "#59653c" : "#46552e");
    ctx.fillStyle = g;
    this.roundRect(x, y, w, h, 4);
    ctx.fill();
    ctx.save();
    this.roundRect(x, y, w, h, 4);
    ctx.clip();
    if (camo) {
      const tones = ["rgba(70,84,44,.75)", "rgba(140,128,84,.7)", "rgba(96,102,58,.75)", "rgba(52,64,36,.7)"];
      for (let i = 0; i < 9; i++) {
        ctx.fillStyle = tones[i % tones.length] ?? "#77804f";
        ctx.beginPath();
        ctx.ellipse(
          x + rnd() * w, y + rnd() * h,
          6 + rnd() * w * 0.22, 4 + rnd() * h * 0.16,
          rnd() * Math.PI, 0, Math.PI * 2,
        );
        ctx.fill();
      }
    }
    // tábuas e reforço em X
    ctx.strokeStyle = "rgba(30,40,18,.5)";
    ctx.lineWidth = 2;
    const rows = Math.max(2, Math.round(h / 16));
    for (let i = 1; i < rows; i++) {
      ctx.beginPath();
      ctx.moveTo(x, y + (h / rows) * i);
      ctx.lineTo(x + w, y + (h / rows) * i);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(38,50,24,.8)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x + 4, y + 4);
    ctx.lineTo(x + w - 4, y + h - 4);
    ctx.moveTo(x + w - 4, y + 4);
    ctx.lineTo(x + 4, y + h - 4);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = "#33401f";
    ctx.lineWidth = 2.4;
    this.roundRect(x + 1.5, y + 1.5, w - 3, h - 3, 3.5);
    ctx.stroke();
  }

  // barreira de concreto lisa (sem faixa) em coordenadas locais
  private concreteBarrier(x: number, y: number, w: number, h: number, seed = 0) {
    const ctx = this.ctx;
    const rnd = seededRand(23000 + seed * 61);
    const vert = h > w;
    const g = vert
      ? ctx.createLinearGradient(x, 0, x + w, 0)
      : ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, "#cfc8b8");
    g.addColorStop(0.5, "#a89f8c");
    g.addColorStop(1, "#7e7663");
    ctx.fillStyle = g;
    this.roundRect(x, y, w, h, 5);
    ctx.fill();
    ctx.save();
    this.roundRect(x, y, w, h, 5);
    ctx.clip();
    // juntas dos blocos e sujeira de deserto
    ctx.strokeStyle = "rgba(84,76,60,.55)";
    ctx.lineWidth = 2;
    const step = 30;
    if (vert) {
      for (let py = y + step; py < y + h; py += step) {
        ctx.beginPath();
        ctx.moveTo(x, py);
        ctx.lineTo(x + w, py);
        ctx.stroke();
      }
    } else {
      for (let px = x + step; px < x + w; px += step) {
        ctx.beginPath();
        ctx.moveTo(px, y);
        ctx.lineTo(px, y + h);
        ctx.stroke();
      }
    }
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = `rgba(122,92,58,${0.16 + rnd() * 0.2})`;
      ctx.beginPath();
      ctx.ellipse(x + rnd() * w, y + rnd() * h, 4 + rnd() * 10, 3 + rnd() * 6, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    // rachadura fina
    ctx.strokeStyle = "rgba(70,62,48,.6)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    let cxp = x + w * (0.3 + rnd() * 0.4);
    let cyp = y + 4;
    ctx.moveTo(cxp, cyp);
    for (let i = 0; i < 4; i++) {
      cxp += (rnd() - 0.5) * 12;
      cyp += h / 4.5;
      ctx.lineTo(cxp, Math.min(cyp, y + h - 3));
    }
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = "#5f5747";
    ctx.lineWidth = 2.2;
    this.roundRect(x, y, w, h, 5);
    ctx.stroke();
  }

  // tambores enferrujados vistos de cima, em coordenadas locais
  private rustyDrums(cx: number, cy: number, seed = 0) {
    const ctx = this.ctx;
    const rnd = seededRand(25000 + seed * 71);
    const drum = (bx: number, by: number, r: number) => {
      const g = ctx.createRadialGradient(bx - r * 0.3, by - r * 0.3, 2, bx, by, r);
      g.addColorStop(0, "#b06a3c");
      g.addColorStop(0.72, "#8a4f2a");
      g.addColorStop(1, "#5f3519");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#40240f";
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.strokeStyle = "rgba(64,36,15,.65)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx, by, r * 0.66, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(46,26,12,.85)";
      ctx.beginPath();
      ctx.arc(bx + r * 0.36, by - r * 0.3, 2.8, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = `rgba(70,38,16,${0.3 + rnd() * 0.3})`;
        ctx.beginPath();
        ctx.ellipse(bx + (rnd() - 0.5) * r * 1.3, by + (rnd() - 0.5) * r * 1.3, 2 + rnd() * 4, 1.5 + rnd() * 3, rnd() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    drum(cx, cy - 15, 15);
    drum(cx + 4, cy + 16, 14);
  }

  // caminhão militar atravessado no centro da base, visto de
  // cima: cabine na esquerda, caçamba com rede de camuflagem
  // na direita e sacos de areia encostados nas laterais
  private drawTruck(o: Obstacle) {
    const ctx = this.ctx;
    const rnd = seededRand(27000 + o.id * 37);
    this.beginBasePiece(o);
    const W = o.w;
    const H = o.h;
    // rodas espiando pra fora da carroceria
    ctx.fillStyle = "#15171a";
    for (const wx of [-W * 0.36, W * 0.2, W * 0.38]) {
      for (const wy of [-H / 2 + 3, H / 2 - 3]) {
        this.roundRect(wx - 15, wy - 8, 30, 16, 5);
        ctx.fill();
        ctx.strokeStyle = "#2e3238";
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.fillStyle = "#5a6068";
        ctx.beginPath();
        ctx.arc(wx, wy, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#15171a";
      }
    }
    // chassi
    const body = ctx.createLinearGradient(0, -H / 2, 0, H / 2);
    body.addColorStop(0, "#8f8464");
    body.addColorStop(0.5, "#a99c76");
    body.addColorStop(1, "#776c4e");
    ctx.fillStyle = body;
    this.roundRect(-W / 2, -H / 2 + 6, W, H - 12, 10);
    ctx.fill();
    ctx.strokeStyle = "#4c4430";
    ctx.lineWidth = 2.6;
    ctx.stroke();
    // cabine (esquerda): teto, para-brisa e capô
    ctx.fillStyle = "#978b68";
    this.roundRect(-W / 2 + 4, -H / 2 + 12, 78, H - 24, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(60,52,34,.8)";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    const glass = ctx.createLinearGradient(-W / 2 + 52, 0, -W / 2 + 80, 0);
    glass.addColorStop(0, "#2c3e4a");
    glass.addColorStop(1, "#141f28");
    ctx.fillStyle = glass;
    this.roundRect(-W / 2 + 54, -H / 2 + 17, 24, H - 34, 5);
    ctx.fill();
    ctx.fillStyle = "rgba(210,235,255,.22)";
    ctx.beginPath();
    ctx.moveTo(-W / 2 + 62, -H / 2 + 17);
    ctx.lineTo(-W / 2 + 70, -H / 2 + 17);
    ctx.lineTo(-W / 2 + 64, H / 2 - 17);
    ctx.lineTo(-W / 2 + 58, H / 2 - 17);
    ctx.closePath();
    ctx.fill();
    // escotilha do teto e estrela militar apagada
    ctx.strokeStyle = "rgba(60,52,34,.75)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(-W / 2 + 30, 0, 15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(240,238,228,.5)";
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
      const rr = i % 2 === 0 ? 10.5 : 4.4;
      const px = -W / 2 + 30 + Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    // faróis e grade na frente
    for (const fy of [-H * 0.3, H * 0.3]) {
      ctx.fillStyle = "#f3e2ac";
      ctx.beginPath();
      ctx.arc(-W / 2 + 7, fy, 5.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#6d5f36";
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.fillStyle = "#3d382a";
    this.roundRect(-W / 2 + 2, -13, 6, 26, 2);
    ctx.fill();
    // caçamba com rede de camuflagem (direita)
    const bedX = -W / 2 + 92;
    const bedW = W - 100;
    ctx.fillStyle = "#6d7350";
    this.roundRect(bedX, -H / 2 + 11, bedW, H - 22, 7);
    ctx.fill();
    ctx.save();
    this.roundRect(bedX, -H / 2 + 11, bedW, H - 22, 7);
    ctx.clip();
    const camoTones = ["rgba(84,96,56,.8)", "rgba(122,116,78,.75)", "rgba(62,74,42,.8)", "rgba(150,138,96,.6)"];
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = camoTones[i % camoTones.length] ?? "#6d7350";
      ctx.beginPath();
      ctx.ellipse(
        bedX + rnd() * bedW, -H / 2 + 11 + rnd() * (H - 22),
        12 + rnd() * 26, 8 + rnd() * 15, rnd() * Math.PI, 0, Math.PI * 2,
      );
      ctx.fill();
    }
    // rede por cima da camuflagem
    ctx.strokeStyle = "rgba(40,48,28,.4)";
    ctx.lineWidth = 1.4;
    for (let gx = bedX - H; gx < bedX + bedW; gx += 15) {
      ctx.beginPath();
      ctx.moveTo(gx, -H / 2 + 11);
      ctx.lineTo(gx + H - 22, H / 2 - 11);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(gx + H - 22, -H / 2 + 11);
      ctx.lineTo(gx, H / 2 - 11);
      ctx.stroke();
    }
    // caixas aparecendo sob a rede
    ctx.strokeStyle = "rgba(34,42,22,.65)";
    ctx.lineWidth = 2.4;
    this.roundRect(bedX + 18, -H / 2 + 22, 52, 34, 4);
    ctx.stroke();
    this.roundRect(bedX + bedW - 74, 6, 56, 32, 4);
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = "#454c30";
    ctx.lineWidth = 2.6;
    this.roundRect(bedX, -H / 2 + 11, bedW, H - 22, 7);
    ctx.stroke();
    // tanque e escapamento na lateral
    ctx.fillStyle = "#5d5640";
    this.roundRect(-W / 2 + 86, H / 2 - 15, 44, 10, 5);
    ctx.fill();
    ctx.strokeStyle = "rgba(40,36,24,.8)";
    ctx.lineWidth = 1.8;
    ctx.stroke();
    // sacos de areia encostados nas laterais do caminhão
    this.sandbagWall(-W / 2 + 96, -H / 2, bedW - 6, 13);
    this.sandbagWall(-W / 2 + 96, H / 2 - 13, bedW - 6, 13);
    ctx.restore();
  }

  // posto de comando na frente da base: sacos de areia em U,
  // caixas verdes empilhadas e equipamento com antena
  private drawPost(o: Obstacle) {
    const ctx = this.ctx;
    this.beginBasePiece(o);
    const W = o.w;
    const H = o.h;
    // chão de terra batida dentro do posto
    ctx.fillStyle = "#8a6b48";
    this.roundRect(-W / 2, -H / 2, W, H, 8);
    ctx.fill();
    // caixas verdes empilhadas no fundo
    this.milCrate(-W / 2 + 16, -H / 2 + 8, 40, 34, false, o.id);
    this.milCrate(-W / 2 + 20, -H / 2 + 44, 34, 28, true, o.id + 3);
    // equipamento de rádio com antena
    ctx.fillStyle = "#55663c";
    this.roundRect(6, -H / 2 + 10, 38, 32, 4);
    ctx.fill();
    ctx.strokeStyle = "#33401f";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.fillStyle = "#2e3a1e";
    ctx.beginPath();
    ctx.arc(18, -H / 2 + 22, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#c8d29a";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = "#d8e2b0";
    for (let i = 0; i < 3; i++) ctx.fillRect(29, -H / 2 + 15 + i * 8, 11, 3.4);
    ctx.strokeStyle = "#22281a";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(40, -H / 2 + 12);
    ctx.lineTo(58, -H / 2 - 8);
    ctx.stroke();
    ctx.fillStyle = "#e2543e";
    ctx.beginPath();
    ctx.arc(58, -H / 2 - 8, 3, 0, Math.PI * 2);
    ctx.fill();
    // sacos de areia em U: fundo e laterais
    this.sandbagWall(-W / 2, H / 2 - 22, W, 22);
    this.sandbagWall(-W / 2, -H / 2 + 26, 19, H - 48);
    this.sandbagWall(W / 2 - 19, -H / 2 + 26, 19, H - 48);
    ctx.restore();
  }

  // barricada diagonal: caixas verdes atrás, parede de sacos
  // de areia na frente (o giro vem do rot da peça)
  private drawBarricade(o: Obstacle) {
    const ctx = this.ctx;
    this.beginBasePiece(o);
    const W = o.w;
    const H = o.h;
    const crateW = (W - 12) / 4;
    for (let i = 0; i < 4; i++) {
      this.milCrate(-W / 2 + 6 + i * crateW, -H / 2 + 2, crateW - 4, H * 0.62, i % 2 === 1, o.id * 4 + i);
    }
    this.sandbagWall(-W / 2, H / 2 - 26, W, 26);
    ctx.restore();
  }

  // conjunto lateral: sacos de areia em L, caixa camuflada
  // grande e barreira de concreto do lado de dentro
  private drawCluster(o: Obstacle) {
    const ctx = this.ctx;
    this.beginBasePiece(o);
    const W = o.w;
    const H = o.h;
    // terra batida do conjunto
    ctx.fillStyle = "rgba(120,90,58,.55)";
    this.roundRect(-W / 2, -H / 2, W, H, 8);
    ctx.fill();
    this.milCrate(-W / 2 + 4, -H / 2 + 36, 58, 62, true, o.id);
    this.milCrate(-W / 2 + 10, H / 2 - 32, 40, 28, false, o.id + 5);
    this.concreteBarrier(W / 2 - 27, -H / 2 + 40, 24, H - 46, o.id);
    // sacos de areia em L por cima, igual na imagem
    this.sandbagWall(-W / 2, -H / 2, W - 8, 30);
    this.sandbagWall(W / 2 - 30, -H / 2, 26, 52);
    ctx.restore();
  }

  // tenda militar vista de cima com tambores ao lado
  private drawTent(o: Obstacle) {
    const ctx = this.ctx;
    this.beginBasePiece(o);
    const W = o.w;
    const H = o.h;
    const tentS = Math.min(H - 6, 68);
    const tx = -W / 2 + 2;
    const ty = -tentS / 2;
    // cordas da tenda pros cantos
    ctx.strokeStyle = "rgba(70,58,38,.7)";
    ctx.lineWidth = 1.8;
    for (const [gx, gy] of [[tx - 2, ty - 4], [tx + tentS + 2, ty - 4], [tx - 2, ty + tentS + 4], [tx + tentS + 2, ty + tentS + 4]] as const) {
      ctx.beginPath();
      ctx.moveTo(tx + tentS / 2, 0);
      ctx.lineTo(gx, gy);
      ctx.stroke();
    }
    // pirâmide da tenda: quatro águas em tons de lona
    const cx = tx + tentS / 2;
    const tones = ["#cbb98f", "#bfa97c", "#a89368", "#d6c69c"];
    const corners: [number, number][] = [
      [tx, ty], [tx + tentS, ty], [tx + tentS, ty + tentS], [tx, ty + tentS],
    ];
    for (let i = 0; i < 4; i++) {
      const a = corners[i] ?? [tx, ty] as [number, number];
      const b = corners[(i + 1) % 4] ?? [tx, ty] as [number, number];
      ctx.fillStyle = tones[i] ?? "#cbb98f";
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.lineTo(cx, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = "#7a6a48";
    ctx.lineWidth = 2.2;
    this.roundRect(tx, ty, tentS, tentS, 3);
    ctx.stroke();
    ctx.strokeStyle = "rgba(110,94,62,.8)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx + tentS, ty + tentS);
    ctx.moveTo(tx + tentS, ty);
    ctx.lineTo(tx, ty + tentS);
    ctx.stroke();
    // mastro no topo e abertura da porta
    ctx.fillStyle = "#5d4f34";
    ctx.beginPath();
    ctx.arc(cx, 0, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(60,50,32,.85)";
    ctx.beginPath();
    ctx.moveTo(cx - 9, ty + tentS);
    ctx.lineTo(cx + 9, ty + tentS);
    ctx.lineTo(cx, ty + tentS - 17);
    ctx.closePath();
    ctx.fill();
    // tambores enferrujados do lado de dentro
    this.rustyDrums(W / 2 - 17, 0, o.id);
    ctx.restore();
  }

  // barreira de concreto com pilha de pneus na linha do meio
  private drawCheckpoint(o: Obstacle) {
    const ctx = this.ctx;
    this.beginBasePiece(o);
    const W = o.w;
    const H = o.h;
    // pilha de pneus do lado de fora
    const tire = (bx: number, by: number, r: number) => {
      ctx.fillStyle = "#1d2025";
      ctx.beginPath();
      ctx.arc(bx, by, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#363c44";
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.fillStyle = "#0c0e11";
      ctx.beginPath();
      ctx.arc(bx, by, r * 0.52, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#454c56";
      ctx.lineWidth = 2.6;
      ctx.stroke();
    };
    tire(-W / 2 + 17, -H / 2 + 20, 16);
    tire(-W / 2 + 19, 2, 15);
    tire(-W / 2 + 16, H / 2 - 19, 16);
    tire(-W / 2 + 24, -H / 2 + 42, 13.5);
    // barreira encostando no caminhão
    this.concreteBarrier(W / 2 - 27, -H / 2, 26, H, o.id);
    ctx.restore();
  }

  // ruína de parede quebrada no canto, com entulho enchendo
  // o vão do L (o que se vê é o que bloqueia)
  private drawCorner(o: Obstacle) {
    const ctx = this.ctx;
    const rnd = seededRand(29000 + o.id * 83);
    this.beginBasePiece(o);
    const W = o.w;
    const H = o.h;
    // entulho e terra no miolo da ruína
    ctx.fillStyle = "#9a8468";
    this.roundRect(-W / 2, -H / 2, W, H, 7);
    ctx.fill();
    for (let i = 0; i < 22; i++) {
      ctx.fillStyle = i % 3 === 0 ? "rgba(190,170,140,.8)" : i % 3 === 1 ? "rgba(120,100,76,.8)" : "rgba(150,128,98,.8)";
      const rx = -W / 2 + 8 + rnd() * (W - 16);
      const ry = -H / 2 + 8 + rnd() * (H - 16);
      ctx.beginPath();
      ctx.ellipse(rx, ry, 3 + rnd() * 8, 2.4 + rnd() * 5.5, rnd() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // braços da parede quebrada (topo e lateral), com a
    // ponta comida em degraus
    const wallArm = (horizontal: boolean) => {
      ctx.save();
      if (!horizontal) ctx.rotate(Math.PI / 2);
      const g = ctx.createLinearGradient(0, -H / 2, 0, -H / 2 + 27);
      g.addColorStop(0, "#d3c9b2");
      g.addColorStop(1, "#9c9078");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-W / 2, -H / 2);
      ctx.lineTo(W / 2, -H / 2);
      ctx.lineTo(W / 2, -H / 2 + 13);
      ctx.lineTo(W / 2 - 14, -H / 2 + 15);
      ctx.lineTo(W / 2 - 16, -H / 2 + 24);
      ctx.lineTo(W / 2 - 32, -H / 2 + 26);
      ctx.lineTo(-W / 2 + 30, -H / 2 + 27);
      ctx.lineTo(-W / 2, -H / 2 + 27);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#6e6350";
      ctx.lineWidth = 2.2;
      ctx.stroke();
      // juntas dos blocos
      ctx.strokeStyle = "rgba(96,86,68,.6)";
      ctx.lineWidth = 1.8;
      for (let px = -W / 2 + 24; px < W / 2 - 6; px += 24) {
        ctx.beginPath();
        ctx.moveTo(px, -H / 2 + 2);
        ctx.lineTo(px, -H / 2 + 25);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(-W / 2 + 2, -H / 2 + 13.5);
      ctx.lineTo(W / 2 - 16, -H / 2 + 13.5);
      ctx.stroke();
      ctx.restore();
    };
    wallArm(true);
    wallArm(false);
    // vergalhões tortos saindo da ponta quebrada
    ctx.strokeStyle = "#5d4a34";
    ctx.lineWidth = 2.2;
    for (const [rx, ry, dx, dy] of [
      [W / 2 - 12, -H / 2 + 16, 13, 7],
      [W / 2 - 20, -H / 2 + 24, 11, 11],
      [-W / 2 + 16, H / 2 - 12, 7, 13],
      [-W / 2 + 24, H / 2 - 20, 11, 11],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.quadraticCurveTo(rx + dx * 0.6, ry + dy * 0.3, rx + dx, ry + dy);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawShield(p: Player) {
    if (p.dead || !p.shieldOn) return;
    const ctx = this.ctx;
    const grow = Math.min(1, p.shieldAge / 0.18 + 0.25);
    const ease = 1 - Math.pow(1 - Math.min(1, grow), 3);
    const hit = Math.max(0, p.shieldHit) / 0.3;
    const frac = clamp(p.shieldHp / SHIELD_MAX_HP, 0, 1);
    const blink = frac < 0.25 ? 0.65 + 0.35 * Math.sin(this.time * 14) : 1;
    // nasce abrindo o arco e empurrando pra frente; o impacto
    // empurra um pouquinho mais, como se a parede absorvesse o tiro
    const half = SHIELD_HALF * (0.3 + 0.7 * ease);
    const outer = this.shieldR() * (0.8 + 0.2 * ease) + hit * 2.5;
    const inner = outer - (this.shieldR() - this.shieldInnerR());
    const mid = (outer + inner) / 2;
    const edge =
      hit > 0 ? "#ffffff" : frac > 0.5 ? "#7dd3fc" : frac > 0.25 ? "#fbbf24" : "#f87171";
    const bandPath = () => {
      ctx.beginPath();
      ctx.arc(0, 0, outer, -half, half);
      ctx.arc(0, 0, inner, half, -half, true);
      ctx.closePath();
    };
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalAlpha = blink;
    // sombra da parede no chão
    ctx.save();
    ctx.translate(2, 8);
    ctx.rotate(p.shieldAngle);
    ctx.strokeStyle = "rgba(2,6,23,.35)";
    ctx.lineWidth = outer - inner;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, 0, mid, -half, half);
    ctx.stroke();
    ctx.restore();
    // daqui pra frente, +x é o lado do adversário (parede virada pra ele)
    ctx.rotate(p.shieldAngle);
    // halo luminoso em volta da parede: duas camadas de traço
    // largo e transparente (bem mais leve que shadowBlur),
    // respirando devagar e acendendo forte quando bloqueia tiro
    const pulse = 0.78 + 0.22 * Math.sin(this.time * 3 + p.slot * 1.7);
    ctx.lineCap = "round";
    ctx.strokeStyle = edge;
    for (const [w, a] of [
      [15, 0.09],
      [9, 0.15],
    ] as const) {
      ctx.globalAlpha = blink * a * pulse * (1 + hit * 1.6);
      ctx.lineWidth = w + hit * 7;
      ctx.beginPath();
      ctx.arc(0, 0, outer, -half, half);
      ctx.stroke();
    }
    ctx.globalAlpha = blink;
    // corpo de vidro azul (enfraquece conforme a vida cai): fundo
    // azul profundo por dentro, faixa clara no meio e a beirada
    // de fora quase branca, como vidro grosso pegando luz
    const bodyA = 0.45 + 0.55 * frac;
    const g = ctx.createLinearGradient(inner, 0, outer, 0);
    g.addColorStop(0, `rgba(3,105,180,${(0.4 + hit * 0.2) * bodyA})`);
    g.addColorStop(0.35, `rgba(14,165,233,${(0.36 + hit * 0.22) * bodyA})`);
    g.addColorStop(0.68, `rgba(56,189,248,${(0.46 + hit * 0.25) * bodyA})`);
    g.addColorStop(0.88, `rgba(186,230,253,${(0.58 + hit * 0.28) * bodyA})`);
    g.addColorStop(1, `rgba(240,249,255,${(0.78 + hit * 0.22) * bodyA})`);
    ctx.fillStyle = g;
    bandPath();
    ctx.fill();
    // sombra fina por dentro, dando espessura ao vidro
    ctx.strokeStyle = "rgba(2,60,110,.4)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, inner + 1.5, -half, half);
    ctx.stroke();
    // favos, painéis, rachaduras e ondulações recortados pela parede
    ctx.save();
    bandPath();
    ctx.clip();
    ctx.strokeStyle = "rgba(186,230,253,.34)";
    ctx.lineWidth = 1.4;
    const hr = 11;
    for (let row = -5; row <= 5; row++) {
      for (let col = 1; col <= 4; col++) {
        const hx = col * hr * 1.74 + (row % 2 ? hr * 0.87 : 0);
        const hy = row * hr * 1.5;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3 + Math.PI / 6;
          const vx = hx + Math.cos(a) * hr;
          const vy = hy + Math.sin(a) * hr;
          if (i === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }
    // divisões dos painéis da parede
    ctx.strokeStyle = "rgba(224,242,254,.4)";
    ctx.lineWidth = 1.6;
    for (const f of [-0.66, -0.33, 0, 0.33, 0.66]) {
      const a = f * half;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
      ctx.stroke();
    }
    // rachaduras conforme a vida cai (desenho fixo com semente, igual
    // em todo frame): poucas e curtas no começo, muitas e longas
    // quando tá pra quebrar, sempre dentro da parede
    const crackCount = frac < 0.25 ? 7 : frac < 0.5 ? 5 : frac < 0.75 ? 3 : 0;
    if (crackCount > 0) {
      const rng = seededRand(p.slot * 977 + 41);
      ctx.lineCap = "round";
      for (let i = 0; i < crackCount; i++) {
        const a0 = (rng() * 2 - 1) * half * 0.88;
        const r0 = inner + 2 + rng() * (outer - inner - 4);
        const len = (16 + rng() * 22) * (1.15 - frac);
        let cx = Math.cos(a0) * r0;
        let cy = Math.sin(a0) * r0;
        // rachadura corre ao longo da parede, com desvios
        let dir = a0 + Math.PI / 2 + (rng() - 0.5) * 1.4;
        const segs = 3 + Math.floor(rng() * 3);
        ctx.strokeStyle = "rgba(255,255,255,.85)";
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        for (let k = 0; k < segs; k++) {
          dir += (rng() - 0.5) * 1.1;
          cx += Math.cos(dir) * (len / segs);
          cy += Math.sin(dir) * (len / segs);
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
        // galho saindo do meio da rachadura
        ctx.strokeStyle = "rgba(186,230,253,.65)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(cx * 0.92, cy * 0.92);
        ctx.lineTo(
          cx * 0.92 + Math.cos(dir + 0.9) * len * 0.32,
          cy * 0.92 + Math.sin(dir + 0.9) * len * 0.32,
        );
        ctx.stroke();
      }
    }
    // ondulação dos tiros recentes: faixa acesa espalhando pela
    // parede a partir do impacto, com brilho forte onde a bala bateu
    for (const rip of p.shieldRipples) {
      const age = rip.t / 0.45;
      const local = clamp(angleDiff(rip.a, p.shieldAngle), -half, half);
      const ix = Math.cos(local) * outer * 0.97;
      const iy = Math.sin(local) * outer * 0.97;
      ctx.globalAlpha = blink * (1 - age) * 0.55;
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = outer - inner;
      ctx.beginPath();
      ctx.arc(0, 0, mid, local - 0.12 - age * 0.55, local + 0.12 + age * 0.55);
      ctx.stroke();
      ctx.globalAlpha = blink * (1 - age) * 0.9;
      ctx.lineWidth = 2.4 * (1 - age) + 0.8;
      ctx.beginPath();
      ctx.arc(ix, iy, 3 + age * 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = blink * (1 - age);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ix, iy, 5.5 * (1 - age) + 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = blink;
    // reflexo de vidro correndo devagar pela parede: um véu largo
    // e fraco, um fio de luz estreito e forte dentro dele e um
    // segundo reflexo fraquinho do outro lado, como luz batendo
    // numa superfície curvada
    const shine = Math.sin(this.time * 2.2 + p.slot * 2) * half * 0.55;
    ctx.lineCap = "round";
    ctx.strokeStyle = "rgba(255,255,255,.13)";
    ctx.lineWidth = outer - inner;
    ctx.beginPath();
    ctx.arc(0, 0, mid, shine - 0.36, shine + 0.36);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.42)";
    ctx.lineWidth = (outer - inner) * 0.5;
    ctx.beginPath();
    ctx.arc(0, 0, mid + 2, shine - 0.02, shine + 0.13);
    ctx.stroke();
    ctx.strokeStyle = "rgba(186,230,253,.16)";
    ctx.lineWidth = (outer - inner) * 0.7;
    ctx.beginPath();
    ctx.arc(0, 0, mid, -shine * 0.75 - 0.2, -shine * 0.75 + 0.2);
    ctx.stroke();
    // fio de luz colado na beirada de fora, acompanhando o reflexo
    ctx.strokeStyle = "rgba(255,255,255,.55)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, outer - 3.2, shine - 0.5, shine + 0.5);
    ctx.stroke();
    ctx.restore();
    // borda de fora luminosa: halo macio, fio colorido e núcleo
    // branco no meio, igual tubo de luz; acende forte quando
    // bloqueia e a cor avisa a vida (azul cheio, amarelo metade,
    // vermelho quase quebrando)
    ctx.lineCap = "round";
    ctx.strokeStyle = edge;
    ctx.globalAlpha = blink * 0.3 * pulse * (1 + hit * 1.4);
    ctx.lineWidth = 8.5 + hit * 5;
    ctx.beginPath();
    ctx.arc(0, 0, outer, -half, half);
    ctx.stroke();
    ctx.globalAlpha = blink * (0.9 + hit * 0.1);
    ctx.lineWidth = 3.6 + hit * 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, outer, -half, half);
    ctx.stroke();
    ctx.strokeStyle = "#ffffff";
    ctx.globalAlpha = blink * (0.75 + hit * 0.25);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, 0, outer, -half, half);
    ctx.stroke();
    // borda de dentro: brilho na cor do soldado com fio de vidro
    // claro por cima, pra saber de quem é o escudo
    ctx.strokeStyle = p.color;
    ctx.globalAlpha = blink * 0.28 * pulse;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, inner, -half, half);
    ctx.stroke();
    ctx.globalAlpha = blink * 0.85;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, inner, -half, half);
    ctx.stroke();
    ctx.strokeStyle = "rgba(224,242,254,.65)";
    ctx.globalAlpha = blink;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, inner + 2, -half, half);
    ctx.stroke();
    // nós luminosos nas pontas do arco
    for (const side of [-1, 1]) {
      const ex = Math.cos(side * half) * mid;
      const ey = Math.sin(side * half) * mid;
      ctx.globalAlpha = blink * 0.3 * pulse;
      ctx.fillStyle = edge;
      ctx.beginPath();
      ctx.arc(ex, ey, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = blink;
      ctx.fillStyle = edge;
      ctx.beginPath();
      ctx.arc(ex, ey, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex, ey, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    // Sem barrinha azul em cima do escudo (b20270101-32,
    // dono mandou o recorte: "tira isso do escudo, deixa
    // sem"): a vida dele continua valendo igual e aparece
    // na cor/rachadura da própria parede.
    ctx.globalAlpha = 1;
  }

  private drawLaser(p: Player) {
    const ctx = this.ctx;
    const dx = Math.cos(p.aim);
    const dy = Math.sin(p.aim);
    const sx = p.x + dx * 41;
    const sy = p.y + dy * 41;
    let dist = Infinity;
    if (dx > 0) dist = Math.min(dist, (AW - sx) / dx);
    else if (dx < 0) dist = Math.min(dist, -sx / dx);
    if (dy > 0) dist = Math.min(dist, (AH - sy) / dy);
    else if (dy < 0) dist = Math.min(dist, -sy / dy);
    for (const o of this.obstacles) {
      if (!o.dead) dist = Math.min(dist, rayObstacleDist(sx, sy, dx, dy, o));
    }
    const foe = this.nearestFoe(p);
    if (!foe.dead && this.oppSeenOrBot()) {
      const cx = foe.x - sx;
      const cy = foe.y - sy;
      const along = cx * dx + cy * dy;
      if (along > 0) {
        const perp2 = cx * cx + cy * cy - along * along;
        // escudo do rival virado pra mim: a mira para na parede
        // curva dele, não no soldado
        const hitR = foe.shieldOn && this.shieldCovers(foe, sx, sy) ? this.shieldR() : foe.r;
        if (perp2 < hitR * hitR) {
          dist = Math.min(dist, along - Math.sqrt(hitR * hitR - perp2));
        }
      }
    }
    const wpn = WEAPONS[p.weapon];
    dist = Math.max(0, Math.min(dist, wpn.speed * wpn.life));
    const ex = sx + dx * dist;
    const ey = sy + dy * dist;
    ctx.lineCap = "round";
    // mira na cor do prêmio: azul brilhante no Diamante, dourada no Mestre
    ctx.strokeStyle = p.reward === 2 ? "#facc15" : p.reward === 1 ? "#38bdf8" : p.color;
    ctx.globalAlpha = p.locked ? 0.22 : 0.1;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    if (p.weapon === "escopeta") {
      ctx.globalAlpha = p.locked ? 0.4 : 0.22;
      ctx.lineWidth = 1.8;
      for (const off of [-0.13, 0.13]) {
        const a = p.aim + off;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(a) * dist * 0.94, sy + Math.sin(a) * dist * 0.94);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = p.locked ? 0.95 : 0.45;
    ctx.lineWidth = p.locked ? 2.6 : 2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = p.locked ? "#ffffff" : p.reward === 2 ? "#facc15" : p.reward === 1 ? "#38bdf8" : p.color;
    ctx.beginPath();
    ctx.arc(ex, ey, p.locked ? 4.5 : 3.2, 0, Math.PI * 2);
    ctx.fill();
    if (p.locked && !foe.dead && this.oppSeenOrBot()) {
      const rr = foe.r + 8 + Math.sin(this.time * 9) * 1.6;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(foe.x, foe.y, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        ctx.moveTo(foe.x + Math.cos(a) * (rr + 2), foe.y + Math.sin(a) * (rr + 2));
        ctx.lineTo(foe.x + Math.cos(a) * (rr + 8), foe.y + Math.sin(a) * (rr + 8));
      }
      ctx.stroke();
    }
  }



  // Volume realista por cima do desenho de qualquer
  // personagem (soldado, ninja e bichinhos chamam no fim do
  // desenho deles, já dentro do eixo girado/escalado do
  // corpo): a luz da arena bate de um lado só — clarão
  // macio e fio de luz (rim) do lado da luz, sombra
  // graduada do lado oposto e uma textura fininha de
  // tecido/pelo por cima. É o que tira o aspecto de
  // desenho chapado/amador sem custar FPS: são 2 degradês
  // e meia dúzia de traços, sem shadowBlur nenhum, então
  // vale igual no Baixo e no Alto (no último degrau do
  // alívio adaptativo a textura sai e fica só a luz).
  private drawCharacterVolume(p: Player) {
    const ctx = this.ctx;
    const L = this.arenaLight();
    // direção DE ONDE a luz vem, no eixo local do corpo
    // (+x = pra onde mira): a sombra cai pra (dx,dy), logo
    // a luz vem de (-dx,-dy); gira pro eixo do personagem
    const ca = Math.cos(-p.aim);
    const sa = Math.sin(-p.aim);
    const lx = -L.dx * ca - -L.dy * sa;
    const ly = -L.dx * sa + -L.dy * ca;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(1, 0, 27, 23, 0, 0, Math.PI * 2);
    ctx.clip();
    // luz graduada atravessando o corpo inteiro
    const grad = ctx.createLinearGradient(-lx * 26, -ly * 26, lx * 26, ly * 26);
    grad.addColorStop(0, "rgba(0,0,0,.30)");
    grad.addColorStop(0.42, "rgba(0,0,0,0)");
    grad.addColorStop(0.72, `rgba(${L.tint},.10)`);
    grad.addColorStop(1, "rgba(255,255,255,.26)");
    ctx.fillStyle = grad;
    ctx.fillRect(-28, -25, 58, 50);
    // clarão principal onde a luz pega (ombro/capacete/cabeça)
    const hi = ctx.createRadialGradient(lx * 12, ly * 12, 1, lx * 12, ly * 12, 19);
    hi.addColorStop(0, "rgba(255,255,255,.30)");
    hi.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = hi;
    ctx.fillRect(-28, -25, 58, 50);
    // textura fininha: trama diagonal bem apagada, igual
    // tecido/pelo pegando luz — quebra a cor chapada
    if (this.perfTier < 2) {
      ctx.lineWidth = 0.8;
      for (let i = -6; i <= 6; i++) {
        ctx.strokeStyle = i % 2 ? "rgba(255,255,255,.045)" : "rgba(0,0,0,.05)";
        ctx.beginPath();
        ctx.moveTo(i * 4.4 - 12, -24);
        ctx.lineTo(i * 4.4 + 12, 24);
        ctx.stroke();
      }
    }
    ctx.restore();
    // fio de luz na borda do lado da luz + borda escura do
    // lado da sombra: separa o corpo do fundo da arena
    const la = Math.atan2(ly, lx);
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = `rgba(${L.tint},.5)`;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.ellipse(1, 0, 24.5, 20.5, 0, la - 1.05, la + 1.05);
    ctx.stroke();
    ctx.strokeStyle = "rgba(0,0,0,.4)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(1, 0, 24.5, 20.5, 0, la + Math.PI - 1.05, la + Math.PI + 1.05);
    ctx.stroke();
    ctx.restore();
  }

  // Desenho da arma na mão (+x é pra frente, pra onde mira):
  // Fuzil AK e Escopeta de sempre, e as submetralhadoras novas
  // com silhueta própria — P40 de tubo longo e carregador reto,
  // MP5 compacta de carregador curvo, P90 bullpup com carregador
  // por cima e Thompson com tambor redondo e madeira. No
  // Diamante a arma fica azul brilhante e no Mestre dourada,
  // qualquer que seja a arma equipada.
  private drawWeapon(
    p: Player,
    master: boolean,
    diamond: boolean,
    rewardColor: string,
    recoil: number,
    detailed: boolean,
  ) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(-recoil, 0);
    if (p.reward > 0) {
      ctx.shadowColor = rewardColor;
      ctx.shadowBlur = this.shadowBlurFor(
        master
          ? 28 + Math.sin(this.time * 6 + p.slot) * 8
          : 14 + Math.sin(this.time * 6 + p.slot) * 5,
      );
    }
    // acabamento por visual (só desenho, mesma arma/dano):
    // Gatinho Preto leva arma metálica com contorno claro
    // pra não sumir no pelo preto; Robô Neon leva arminha
    // ciano/neon na mão, combinando com as luzes dele. O
    // prêmio de patente (Diamante azul, Mestre dourado)
    // continua mandando na cor quando tá ativo.
    const blackCat = p.character === "gato-preto" && !master && !diamond;
    const robot = p.character === "robo" && !master;
    const dog = p.character === "cao-brian" && !master;
    const alien = p.character === "alien" && !master;
    const tung = p.character === "tung-tung" && !master;
    const simpsons = p.character === "homer" && !master;
    if (blackCat) {
      ctx.shadowColor = "rgba(226,232,240,.95)";
      ctx.shadowBlur = this.shadowBlurFor(7);
    } else if (robot && !diamond) {
      ctx.shadowColor = "rgba(34,211,238,.9)";
      ctx.shadowBlur = this.shadowBlurFor(10);
    } else if (dog && !diamond) {
      ctx.shadowColor = "rgba(168,85,247,.9)";
      ctx.shadowBlur = this.shadowBlurFor(10);
    } else if (alien && !diamond) {
      ctx.shadowColor = "rgba(34,211,238,.9)";
      ctx.shadowBlur = this.shadowBlurFor(10);
    } else if (tung && !diamond) {
      ctx.shadowColor = "rgba(249,115,22,.85)";
      ctx.shadowBlur = this.shadowBlurFor(9);
    } else if (simpsons && !diamond) {
      ctx.shadowColor = "rgba(250,204,21,.8)";
      ctx.shadowBlur = this.shadowBlurFor(8);
    }
    const body = master
      ? "#eab308"
      : diamond
        ? "#0284c7"
        : robot
          ? "#164e63"
          : dog
            ? "#232733"
            : blackCat
              ? "#454f60"
              : "#22262e";
    const light = master
      ? "#fde68a"
      : diamond
        ? "#7dd3fc"
        : robot || dog || alien
          ? "#67e8f9"
          : blackCat
            ? "#e2e8f0"
            : "#39404d";
    const dark = master
      ? "#b45309"
      : diamond
        ? "#0369a1"
        : robot
          ? "#155e75"
          : dog
            ? "#14161c"
            : blackCat
              ? "#232833"
              : "#161a20";
    const wood = master
      ? "#b45309"
      : diamond
        ? "#0369a1"
        : robot
          ? "#0e7490"
          : dog
            ? "#7c3aed"
            : alien
              ? "#155e75"
              : tung
                ? "#b45309"
            : blackCat
              ? "#5b6b82"
              : "#92400e";
    const gloss = master
      ? "rgba(255,255,255,.5)"
      : blackCat || robot || dog || alien
        ? "rgba(255,255,255,.45)"
        : "rgba(255,255,255,.22)";
    let muzzleX = 40;
    if (p.weapon === "escopeta") {
      muzzleX = 35;
      ctx.fillStyle = body;
      this.roundRect(1, -4, 11, 8, 2.5);
      ctx.fill();
      this.roundRect(9, -5, 15, 10, 2.5);
      ctx.fill();
      ctx.fillRect(23, -3.2, 11, 6.4);
      ctx.fillStyle = light;
      ctx.fillRect(32.5, -4, 3, 8);
      ctx.fillStyle = wood;
      this.roundRect(17, 2.6, 9.5, 5, 2.4);
      ctx.fill();
      ctx.fillStyle = dark;
      ctx.fillRect(12, -8, 5, 3.4);
      if (detailed) {
        ctx.fillStyle = master ? "#fff3b0" : "#d6d3cd";
        ctx.fillRect(14, -8, 1.6, 3.4);
      }
      ctx.fillStyle = gloss;
      ctx.fillRect(10, -4, 13, 1.8);
      if (detailed) {
        // manchas camufladas deserto na escopeta
        ctx.fillStyle = master ? "rgba(254,243,199,.9)" : diamond ? "rgba(186,230,253,.9)" : "rgba(201,168,106,.8)";
        ctx.beginPath();
        ctx.ellipse(14, 1.5, 3.4, 1.9, 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = master ? "rgba(146,64,14,.85)" : diamond ? "rgba(3,105,161,.85)" : "rgba(124,90,51,.85)";
        ctx.beginPath();
        ctx.ellipse(20, -2, 2.8, 1.6, -0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (p.weapon === "p40") {
      // P40: tubo longo, carregador reto comprido, coronha fina
      muzzleX = 38;
      ctx.strokeStyle = dark;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(2, 1.5);
      ctx.lineTo(-6, 4.5);
      ctx.stroke();
      ctx.fillStyle = body;
      this.roundRect(0, -3.2, 26, 6.4, 3.2);
      ctx.fill();
      ctx.fillRect(25, -1.8, 11, 3.6);
      ctx.fillStyle = light;
      ctx.fillRect(34.5, -2.8, 3, 5.6);
      ctx.fillStyle = dark;
      // carregador reto comprido
      this.roundRect(15, 2.6, 5.4, 13, 1.6);
      ctx.fill();
      ctx.fillRect(20, -6.4, 4, 3.4);
      ctx.fillRect(6, 2.8, 4.6, 6.4);
      ctx.fillStyle = gloss;
      ctx.fillRect(2, -2.6, 22, 1.6);
    } else if (p.weapon === "mp5") {
      // MP5: compacta, carregador curvo, mira redondinha
      muzzleX = 37;
      ctx.fillStyle = body;
      this.roundRect(1, -3.6, 12, 7.2, 2.6);
      ctx.fill();
      this.roundRect(11, -4.2, 15, 8.4, 2.6);
      ctx.fill();
      ctx.fillRect(25, -2, 10, 4);
      ctx.fillStyle = light;
      ctx.fillRect(33.5, -3, 3, 6);
      ctx.fillStyle = dark;
      // carregador curvo pra frente
      ctx.beginPath();
      ctx.moveTo(16, 3.6);
      ctx.quadraticCurveTo(17, 10, 21, 13.4);
      ctx.lineTo(25, 11.4);
      ctx.quadraticCurveTo(21.6, 8, 21, 3.6);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(5, 3.2, 4.6, 6.6);
      // mira de anel
      ctx.strokeStyle = dark;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(23, -6.4, 2.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = gloss;
      ctx.fillRect(12, -3.4, 13, 1.7);
    } else if (p.weapon === "p90") {
      // P90: corpo bullpup arredondado, carregador por cima
      muzzleX = 36;
      ctx.fillStyle = body;
      this.roundRect(0, -5.4, 27, 11.4, 5.4);
      ctx.fill();
      ctx.fillRect(26, -1.9, 8.5, 3.8);
      ctx.fillStyle = light;
      ctx.fillRect(33, -2.9, 3, 5.8);
      // carregador translúcido por cima, com balas dentro
      ctx.fillStyle = master ? "rgba(253,230,138,.85)" : diamond ? "rgba(186,230,253,.85)" : "rgba(148,163,184,.75)";
      this.roundRect(4, -8.6, 19, 3.8, 1.8);
      ctx.fill();
      ctx.fillStyle = master ? "#92400e" : "#b45309";
      for (let i = 0; i < 5; i++) ctx.fillRect(6.5 + i * 3.6, -7.8, 1.7, 2.2);
      ctx.fillStyle = dark;
      // empunhadura com buraco (thumbhole) + gatilho
      ctx.beginPath();
      ctx.moveTo(8, 5.4);
      ctx.lineTo(15, 5.4);
      ctx.lineTo(14, 12);
      ctx.lineTo(9.5, 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(19, 5.2, 4.4, 6);
      ctx.fillStyle = gloss;
      ctx.fillRect(3, -4.2, 20, 1.8);
    } else if (p.weapon === "thompson") {
      // Thompson: madeira, tambor redondo e empunhadura vertical
      muzzleX = 39;
      ctx.fillStyle = wood;
      ctx.beginPath();
      ctx.moveTo(3, -2);
      ctx.lineTo(-5, 1.5);
      ctx.lineTo(-4, 6);
      ctx.lineTo(4, 4.4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = body;
      this.roundRect(2, -4, 20, 8, 2.6);
      ctx.fill();
      ctx.fillRect(21, -2.2, 15, 4.4);
      // aletas do cano + compensador na ponta
      ctx.fillStyle = dark;
      for (let i = 0; i < 3; i++) ctx.fillRect(24 + i * 3.4, -3.4, 1.8, 6.8);
      ctx.fillStyle = light;
      ctx.fillRect(35.5, -3.2, 3.4, 6.4);
      // tambor redondo
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.arc(14.5, 8.6, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = light;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(14.5, 8.6, 4.6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = light;
      ctx.beginPath();
      ctx.arc(14.5, 8.6, 1.8, 0, Math.PI * 2);
      ctx.fill();
      // empunhadura vertical de madeira + mira
      ctx.fillStyle = wood;
      this.roundRect(24.5, 2.4, 4.6, 9.5, 2);
      ctx.fill();
      ctx.fillRect(7, 3.6, 4.4, 6.4);
      ctx.fillStyle = dark;
      ctx.fillRect(9, -7.4, 6, 3.6);
      ctx.fillStyle = gloss;
      ctx.fillRect(4, -3.2, 16, 1.7);
    } else {
      // Fuzil AK de sempre
      ctx.fillStyle = body;
      this.roundRect(2, -3.4, 11, 6.8, 2.5);
      ctx.fill();
      this.roundRect(10, -4, 17, 8, 2.5);
      ctx.fill();
      ctx.fillRect(26, -2.1, 13, 4.2);
      ctx.fillStyle = light;
      ctx.fillRect(37.5, -3, 3, 6);
      ctx.fillStyle = dark;
      ctx.beginPath();
      ctx.moveTo(17, 3.4);
      ctx.lineTo(21.5, 3.4);
      ctx.lineTo(23, 10.5);
      ctx.lineTo(19, 11);
      ctx.closePath();
      ctx.fill();
      ctx.fillRect(14.5, -7.5, 7, 3.6);
      if (detailed) {
        ctx.fillStyle = master ? "#fff3b0" : "#d6d3cd";
        ctx.fillRect(17.4, -7.5, 1.6, 3.6);
      }
      ctx.fillStyle = gloss;
      ctx.fillRect(11, -3.2, 15, 1.7);
      if (detailed) {
        // manchas camufladas deserto no fuzil
        ctx.fillStyle = master ? "rgba(254,243,199,.9)" : diamond ? "rgba(186,230,253,.9)" : "rgba(201,168,106,.8)";
        ctx.beginPath();
        ctx.ellipse(15, 1.2, 3.6, 1.9, 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(24, -1.4, 2.6, 1.5, -0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = master ? "rgba(146,64,14,.85)" : diamond ? "rgba(3,105,161,.85)" : "rgba(124,90,51,.85)";
        ctx.beginPath();
        ctx.ellipse(19.5, -2.2, 2.4, 1.4, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // acabamento de metal por cima de qualquer arma: fio de
    // luz na borda de cima, sombra embaixo, trilho picatinny,
    // painel do receptor com parafusos, nervuras do
    // carregador e respiros do quebra-chamas. Traço fino e
    // barato — é o detalhe que faz a arma parecer de verdade
    // em vez de silhueta chapada, sem pesar no FPS.
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.lineCap = "round";
    ctx.strokeStyle = gloss;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(2, -3.6);
    ctx.lineTo(muzzleX - 3, -2.1);
    ctx.stroke();
    ctx.strokeStyle = "rgba(0,0,0,.5)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(3, 3.7);
    ctx.lineTo(muzzleX - 7, 2.5);
    ctx.stroke();
    // trilho em cima do receptor
    ctx.fillStyle = dark;
    for (let i = 0; i < 5; i++) ctx.fillRect(11 + i * 3.1, -5.6, 1.7, 1.9);
    ctx.fillStyle = gloss;
    ctx.fillRect(10.6, -5.9, 15.6, 0.9);
    // painel lateral + parafusos do receptor
    ctx.strokeStyle = "rgba(255,255,255,.16)";
    ctx.lineWidth = 0.9;
    this.roundRect(9.5, -2.8, 13.5, 5.6, 1.6);
    ctx.stroke();
    ctx.fillStyle = light;
    for (const sx of [12, 16.5, 21]) {
      ctx.beginPath();
      ctx.arc(sx, 0.6, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(0,0,0,.55)";
    ctx.lineWidth = 0.7;
    for (const sx of [12, 16.5, 21]) {
      ctx.beginPath();
      ctx.moveTo(sx - 0.6, 0.6);
      ctx.lineTo(sx + 0.6, 0.6);
      ctx.stroke();
    }
    // nervuras do carregador + textura da empunhadura
    ctx.strokeStyle = "rgba(255,255,255,.20)";
    ctx.lineWidth = 1;
    for (const mx of [17.5, 20, 22.5]) {
      ctx.beginPath();
      ctx.moveTo(mx, 4.6);
      ctx.lineTo(mx + 0.8, 9.6);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(0,0,0,.45)";
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(6.4 + i * 1.7, 4.4);
      ctx.lineTo(7.6 + i * 1.7, 8.6);
      ctx.stroke();
    }
    // respiros do quebra-chamas na ponta do cano
    ctx.strokeStyle = "rgba(0,0,0,.6)";
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 3; i++) {
      const bx = muzzleX - 6.4 + i * 2.1;
      ctx.beginPath();
      ctx.moveTo(bx, -2.4);
      ctx.lineTo(bx, 2.4);
      ctx.stroke();
    }
    // mira da frente: poste fino com ponto claro
    ctx.strokeStyle = dark;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(muzzleX - 9, -2.4);
    ctx.lineTo(muzzleX - 9, -5.6);
    ctx.stroke();
    ctx.fillStyle = master ? "#fff3b0" : "#f8fafc";
    ctx.beginPath();
    ctx.arc(muzzleX - 9, -6, 0.95, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    if (p.muzzle > 0.03) {
      // clarão do cano em camadas (v188): brilho radial que
      // ilumina em volta, estrela de chamas tremulando a cada
      // tiro, miolo branco quente e chaminha dos respiros
      // laterais. No Baixo fica só a estrela simples antiga,
      // sem o brilho que ilumina em volta.
      const fs = (p.weapon === "escopeta" ? 1.7 : p.weapon === "thompson" ? 1.2 : 0.95) * (master ? 1.3 : 1);
      const flick = 0.82 + Math.random() * 0.4;
      const hot = master ? "#facc15" : diamond ? "#38bdf8" : "#fbbf24";
      const pale = master ? "#fef08a" : diamond ? "#bae6fd" : "#fde68a";
      if (this.fxHigh()) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const glow = ctx.createRadialGradient(muzzleX + 4, 0, 1, muzzleX + 4, 0, 30 * fs);
        glow.addColorStop(0, master ? "rgba(250,204,21,.55)" : diamond ? "rgba(56,189,248,.5)" : "rgba(251,191,36,.5)");
        glow.addColorStop(1, "rgba(251,191,36,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(muzzleX + 4, 0, 30 * fs, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      // estrela de chamas: ponta longa pra frente, duas pros
      // lados e duas curtinhas pra trás (respiros do cano)
      const spikes: [number, number, number][] = [
        [0, 17, 4.6], [-0.62, 10.5, 3.4], [0.62, 10.5, 3.4],
        [-2.5, 6.5, 2.6], [2.5, 6.5, 2.6],
      ];
      ctx.fillStyle = hot;
      for (const [ang, len, wid] of spikes) {
        const L = len * fs * flick;
        const Wd = wid * fs;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        ctx.beginPath();
        ctx.moveTo(muzzleX - sa * Wd, ca * Wd);
        ctx.lineTo(muzzleX + ca * L, sa * L);
        ctx.lineTo(muzzleX + sa * Wd, -ca * Wd);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = pale;
      ctx.beginPath();
      ctx.moveTo(muzzleX, -3.4 * fs);
      ctx.lineTo(muzzleX + 10 * fs * flick, 0);
      ctx.lineTo(muzzleX, 3.4 * fs);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#fffbeb";
      ctx.beginPath();
      ctx.arc(muzzleX + 2.5, 0, 3.2 * fs, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  private drawPlayer(p: Player) {
    const ctx = this.ctx;
    const speed = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
    const moving = speed > 24;
    // corrida exatamente do jeito do vídeo de referência
    // (b20270101-1), pra TODOS os personagens: passo bem
    // aberto com as pernas alternando longe pra frente e
    // pra trás, braços balançando ao contrário das pernas,
    // corpo inclinado pra onde tá correndo, pulinho a cada
    // passo e sombra encolhendo quando ele tá no ar. A fase
    // vem da distância andada (runPhase no update), então
    // o pé apoia sem deslizar, e runBlend faz a corrida
    // entrar/sair suave ao começar e parar de andar
    const blend = p.runBlend;
    const speedF = clamp(speed / 440, 0.45, 1.15);
    const walkPhase = p.runPhase;
    const step = Math.sin(walkPhase) * 13 * blend * speedF;
    // pulinho da corrida: corpo sobe quando as pernas se
    // cruzam (fase aérea) e desce no apoio de cada pé;
    // parado é só a respiraçãozinha
    const bob = blend > 0.02
      ? Math.abs(Math.sin(walkPhase)) * 5.2 * blend * speedF
      : Math.sin(this.time * 3 + p.slot * 2) * 0.5;
    // balanço dos ombros/tronco a cada passo (contra-rotação)
    const sway = Math.sin(walkPhase) * 0.15 * blend;
    // inclinação do corpo pra direção da corrida, no eixo
    // da mira: correndo pra frente inclina pra frente,
    // de lado inclina de lado, igual no vídeo
    const leanAmt = 7.5 * blend * speedF;
    const relMove = moving ? Math.atan2(p.vy, p.vx) - p.aim : 0;
    const leanX = Math.cos(relMove) * leanAmt;
    const leanY = Math.sin(relMove) * leanAmt;
    // squash-and-stretch do passo: estica no ar, achata
    // no apoio — o exagero de desenho animado do vídeo
    const stretch = 1 + Math.sin(walkPhase * 2) * 0.045 * blend;
    // quanto ele tá no ar agora (0 no chão, 1 no alto do
    // pulinho): a sombra encola e clareia junto
    const air = clamp(bob / 5.8, 0, 1) * blend;
    const shadowScale = 1 - air * 0.18;
    const recoil = p.muzzle > 0 ? Math.min(9, p.muzzle * 60) : 0;
    // os dois soldados iguais ao da foto, de capacete militar
    // camuflado: camiseta e máscara pretas,
    // calça camuflada deserto, cinto e botas marrons, luvas pretas.
    // O que diferencia um do outro é só o anel azul/vermelho na base.
    // Tamanho equilibrado (pedido do dono: estava muito
    // grande/amador): o desenho encolhe junto com a área de
    // acerto (p.r), então bala não pega em ar invisível. No
    // mesmo celular fica só um pouco maior que no online.
    // Bebê Stive 20% menor na partida (b20270101-26, dono
    // viu a prévia da -25 e pediu "deixa o bebê STIVE
    // menor"): sombra, anel da base e efeitos do prêmio
    // encolhem junto pelo bodyK; o desenho dele encolhe
    // na mesma proporção no drawTopDown. Cão Brian e os
    // outros personagens ficam como estavam, e a área de
    // acerto (p.r) não muda — é só o tamanho do desenho
    // b20270101-41: os dois personagens ~20% menores na
    // partida (dono: "Deixa os personagens menor") — sombra,
    // anel e efeitos encolhem aqui pelo bodyK e o desenho
    // inteiro encolhe no drawTopDown pelo mesmo fator
    // sombra/anel acompanham o sprite maior da
    // b20270101-44 (SPRITE_MATCH_SCALE): sem isso a sombra
    // ficava pequena e deslocada dos pezinhos
    const bodyK =
      (this.opts.mode === "local" ? 1.42 : 1.24) *
      (isSpriteCharacter(p.character)
        ? SPRITE_MATCH_SCALE * 0.81
        : CHARACTER_MATCH_SCALE);
    // prêmio de patente: Mestre = personagem bem dourado e
    // brilhando forte, com halo dourado, coroa e arma dourada;
    // Diamante = soldado normal, arma azul brilhante
    const master = p.reward === 2;
    const diamond = p.reward === 1;
    // Soldado Verde: roupa verde inteira (camiseta, calça
    // camuflada da mata, máscara, mochila e botas verdes);
    // no Mestre o dourado do prêmio cobre ele igual ao Bravo.
    // Os dois de capacete militar camuflado: o do Bravo no
    // tom deserto da calça, o do Verde no verde da mata
    // (no Mestre quem aparece é a coroa do prêmio)
    const green = p.character === "soldado-verde";
    const helmet = green ? "#2f6b34" : "#a3905f";
    const helmetDark = green ? "#1e4d24" : "#6e5c3a";
    const helmetLight = green ? "#65a30d" : "#c8b280";
    const helmetBlotch = green ? "#1a3d1e" : "#7c6540";
    const rewardColor = master ? "#facc15" : "#38bdf8";
    // sombra projetada no chão: no Alto, camadas deslocadas
    // na direção contrária à luz da arena — borda macia sem
    // usar blur (leve no celular) + sombra de contato escura
    // nos pés, que é o que "cola" o personagem no chão. No
    // Baixo fica só a sombra de contato (uma elipse, custo
    // zero): sem ela o personagem flutuava e parecia adesivo.
    // Cão Brian/Bebê Stive vistos de cima de verdade
    // (b20270101-25): sombra marcada e comprida
    // deslocada pro lado do corpo encurtado (na tela de
    // quem vê, sempre pra direita, igual à referência
    // do dono correndo pra cima) + sombra de contato
    // embaixo dos pezinhos, em vez da elipse larga dos
    // outros personagens
    const dogShadow =
      isSpriteCharacter(p.character) ||
      p.character === "soldado-humano";
    // vermelho do X1 Local desenhado girado 180° (ver
    // drawTopDown): sombra, anel da base e barra de vida
    // acompanham o lado dele — sombra na direita dele
    // (esquerda da tela), pezinhos/anel pra cima da tela
    const localOpp = this.opts.mode === "local" && p === this.opp;
    const upSign = localOpp ? -1 : 1;
    // sombra de contato embaixo de TODOS os personagens
    // (b20270101-43, dono: "colocar sombra embaixo
    // personagens todos"): elipse escura colada nos pés,
    // em qualquer modo e gráfico, encolhendo/clareando
    // quando o passo levanta o corpo — é ela que cola o
    // personagem no chão da arena
    ctx.fillStyle = `rgba(10,16,30,${0.42 * (1 - air * 0.35)})`;
    ctx.beginPath();
    ctx.ellipse(
      p.x,
      p.y + upSign * (dogShadow ? 27 : 14) * bodyK,
      (dogShadow ? 19 : 22) * bodyK * shadowScale,
      (dogShadow ? 7 : 8.5) * bodyK * shadowScale,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    if (dogShadow) {
      const shX =
        p.x + (this.mirrored || localOpp ? -16 : 16) * bodyK;
      ctx.fillStyle = `rgba(15,23,42,${0.52 * (1 - air * 0.3)})`;
      ctx.beginPath();
      ctx.ellipse(
        shX,
        p.y + upSign * 9 * bodyK,
        (p.character === "bebe-stive" ? 15 : 14) * bodyK * shadowScale,
        (p.character === "bebe-stive" ? 27 : 30) * bodyK * shadowScale,
        this.mirrored || localOpp ? 0.16 : -0.16,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.fillStyle = `rgba(15,23,42,${0.3 * (1 - air * 0.3)})`;
      ctx.beginPath();
      ctx.ellipse(p.x + (this.mirrored || localOpp ? -3 : 3) * bodyK, p.y + upSign * 29 * bodyK, (p.character === "bebe-stive" ? 11 : 10) * bodyK * shadowScale, 4.5 * bodyK * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (!this.fxHigh()) {
      ctx.fillStyle = `rgba(0,0,0,${0.34 * (1 - air * 0.35)})`;
      ctx.beginPath();
      ctx.ellipse(p.x + 3 * bodyK, p.y + 12 * bodyK, (p.character === "bebe-stive" ? 20 : 18) * bodyK * shadowScale, (p.character === "bebe-stive" ? 8.5 : 8.5) * bodyK * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (this.fxHigh() && !dogShadow) {
      const L = this.arenaLight();
      const rot = Math.atan2(L.dy, L.dx);
      const layers: [number, number, number][] = [
        [24, 25, 0.13], [16, 22, 0.15], [9, 19, 0.17],
      ];
      for (const [off, rx, alpha] of layers) {
        ctx.fillStyle = `rgba(0,0,0,${alpha * (1 - air * 0.3)})`;
        ctx.beginPath();
        ctx.ellipse(
          p.x + L.dx * off * L.len * bodyK,
          p.y + 8 * bodyK + L.dy * off * L.len * bodyK,
          rx * bodyK * shadowScale, rx * 0.46 * bodyK * shadowScale, rot, 0, Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.fillStyle = `rgba(0,0,0,${0.4 * (1 - air * 0.35)})`;
      ctx.beginPath();
      ctx.ellipse(p.x + 2 * bodyK, p.y + 12 * bodyK, 19 * bodyK * shadowScale, 8.5 * bodyK * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Dourada do Mestre equipada: aura dourada pulsante atrás
    // dela, aro no chão e faíscas girando em volta, sem mudar
    // vida, arma nem escudo
    const skinFx = SKIN_FX[p.skin];
    if (skinFx) {
      const skinPulse = 0.5 + 0.5 * Math.sin(this.time * 5 + p.slot * 2.2);
      const auraR = (56 + skinPulse * 8) * bodyK;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const aura = ctx.createRadialGradient(p.x, p.y, 4 * bodyK, p.x, p.y, auraR);
      aura.addColorStop(0, skinFx.glow);
      aura.addColorStop(0.55, skinFx.glow);
      aura.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(p.x, p.y, auraR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.shadowColor = skinFx.ring;
      ctx.shadowBlur = this.shadowBlurFor(14 + skinPulse * 8);
      ctx.strokeStyle = skinFx.ring;
      ctx.globalAlpha = 0.55 + skinPulse * 0.4;
      ctx.lineWidth = 3 * bodyK;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + upSign * 4 * bodyK, 30 * bodyK, 19.5 * bodyK, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      for (let i = 0; i < 6; i++) {
        const a = this.time * 2.6 + (i * Math.PI * 2) / 6 + p.slot * 1.3;
        const sx2 = p.x + Math.cos(a) * 31 * bodyK;
        const sy2 = p.y + Math.sin(a) * 20 * bodyK - 6 * bodyK;
        const r2 = (2.2 + Math.sin(this.time * 7 + i * 1.9) * 1) * bodyK;
        ctx.fillStyle = i % 2 ? skinFx.spark : skinFx.ring;
        ctx.beginPath();
        ctx.moveTo(sx2, sy2 - r2 * 1.9);
        ctx.lineTo(sx2 + r2, sy2);
        ctx.lineTo(sx2, sy2 + r2 * 1.9);
        ctx.lineTo(sx2 - r2, sy2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    if (master) {
      // halo dourado forte do Mestre: clarão radial pulsante com
      // raios girando devagar atrás do soldado, bem visível de
      // longe em qualquer arena — é o brilho do prêmio máximo
      const haloPulse = 0.5 + 0.5 * Math.sin(this.time * 4.5 + p.slot * 2);
      const haloR = (60 + haloPulse * 9) * bodyK;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const halo = ctx.createRadialGradient(p.x, p.y, 4 * bodyK, p.x, p.y, haloR);
      halo.addColorStop(0, "rgba(255,240,180,.66)");
      halo.addColorStop(0.3, "rgba(250,204,21,.44)");
      halo.addColorStop(0.62, "rgba(245,158,11,.20)");
      halo.addColorStop(1, "rgba(245,158,11,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(p.x, p.y, haloR, 0, Math.PI * 2);
      ctx.fill();
      // raios dourados girando atrás do personagem
      ctx.translate(p.x, p.y);
      ctx.rotate(this.time * 0.55 + p.slot * 1.7);
      ctx.fillStyle = `rgba(250,204,21,${0.13 + haloPulse * 0.09})`;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const len = (52 + (i % 2) * 13 + haloPulse * 6) * bodyK;
        const half = 0.085;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - half) * 17 * bodyK, Math.sin(a - half) * 17 * bodyK);
        ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
        ctx.lineTo(Math.cos(a + half) * 17 * bodyK, Math.sin(a + half) * 17 * bodyK);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    // anel azul/vermelho na base: é o que diferencia os dois soldados.
    // Nos dois vistos de cima ele desce pros pezinhos, embaixo do
    // corpo encurtado (b20270101-25)
    ctx.strokeStyle = p.color;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 2 * bodyK;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + upSign * (dogShadow ? 24 : 7) * bodyK, (dogShadow ? 18 : 23) * bodyK, (dogShadow ? 9 : 15) * bodyK, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (p.reward > 0) {
      // aro brilhante pulsante do prêmio + faíscas girando em volta,
      // pra patente aparecer de longe na partida. No Mestre o aro é
      // duplo, mais grosso e com glow forte, e são 8 faíscas
      // douradas maiores orbitando o personagem
      const pulse = 0.65 + Math.sin(this.time * 5 + p.slot * 2) * 0.3;
      ctx.save();
      if (master) {
        ctx.shadowColor = "#facc15";
        ctx.shadowBlur = this.shadowBlurFor(22 + Math.sin(this.time * 6 + p.slot) * 7);
      }
      ctx.strokeStyle = rewardColor;
      ctx.globalAlpha = master ? Math.min(1, pulse + 0.25) : pulse;
      ctx.lineWidth = (master ? 4.6 : 3) * bodyK;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + upSign * 4 * bodyK, 28 * bodyK, 18.5 * bodyK, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = pulse * (master ? 0.5 : 0.35);
      ctx.lineWidth = (master ? 10 : 7) * bodyK;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + upSign * 4 * bodyK, 28 * bodyK, 18.5 * bodyK, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (master) {
        // segundo aro dourado por fora, respirando junto com o halo
        const outer = 35 + Math.sin(this.time * 4.5 + p.slot * 2) * 2.4;
        ctx.strokeStyle = "#fde68a";
        ctx.globalAlpha = 0.55 + pulse * 0.35;
        ctx.lineWidth = 2.6 * bodyK;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + upSign * 4 * bodyK, outer * bodyK, outer * 0.66 * bodyK, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const sparkCount = master ? 8 : 4;
      for (let i = 0; i < sparkCount; i++) {
        const a = this.time * 2.2 + (i * Math.PI * 2) / sparkCount + p.slot;
        const orbitX = master ? 34 : 27;
        const orbitY = master ? 22 : 17;
        const sx2 = p.x + Math.cos(a) * orbitX * bodyK;
        const sy2 = p.y + 2 * bodyK + Math.sin(a) * orbitY * bodyK;
        const r2 =
          ((master ? 3 : 2) + Math.sin(this.time * 6 + i * 1.7) * (master ? 1.3 : 0.9)) * bodyK;
        ctx.fillStyle = master ? (i % 2 ? "#fde68a" : "#fff7d6") : "#bae6fd";
        ctx.beginPath();
        ctx.moveTo(sx2, sy2 - r2 * 1.9);
        ctx.lineTo(sx2 + r2, sy2);
        ctx.lineTo(sx2, sy2 + r2 * 1.9);
        ctx.lineTo(sx2 - r2, sy2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    // Bebê Stive e Cão Brian VISTOS DE CIMA de verdade
    // (b20270101-25, dono: "assim não é olhando de
    // cima"): topo da cabeça predominando, ombros largos,
    // corpo encurtado, pezinhos embaixo e braços dos
    // lados na direção da mira, virando frente/lado/
    // costas com a direção da corrida. No online
    // espelhado o desenho desespelha pra ficar certo na
    // tela de quem vê.
    if (isSpriteCharacter(p.character) || p.character === "soldado-humano") {
      this.drawTopDown(p, bob, blend, master, diamond);
      this.drawHealthBar(p);
      return;
    }
    // empurrãozinho visual na direção do tiro que pegou
    const knock = p.flash > 0 ? p.flash * 16 : 0;
    ctx.save();
    ctx.translate(p.x + Math.cos(p.hitAngle) * knock, p.y - bob + Math.sin(p.hitAngle) * knock);
    ctx.rotate(p.aim + sway);
    // corpo inclinado pra onde tá correndo (lean do vídeo)
    ctx.translate(leanX, leanY);
    // proporção chibi da coleção (b20270101-19, especificação
    // do dono): cabeça grande, corpo pequeno e largo visto de
    // cima, mãos/pés pequenos — o eixo de lado abre e o da
    // frente encurta, igual ao Cão/Bebê de referência, sem
    // mudar área de acerto, dano nem velocidade. O stretch é
    // o squash-and-stretch do passo da corrida
    ctx.scale(1.07 * bodyK * stretch, (1.12 * bodyK) / stretch);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (master) {
      // capa vermelha do Mestre: pano atrás do corpo com borda
      // dourada, ondulando com o andar — é o que faz a skin do
      // Mestre parecer prêmio de verdade na partida
      const wave = Math.sin(this.time * 6 + p.slot * 2) * (moving ? 2 : 1.4) + step * 0.35;
      const capeGrad = ctx.createLinearGradient(0, -18, -38, 18);
      capeGrad.addColorStop(0, "#b91c1c");
      capeGrad.addColorStop(0.55, "#7f1d1d");
      capeGrad.addColorStop(1, "#450a0a");
      ctx.fillStyle = capeGrad;
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(4, -13);
      ctx.quadraticCurveTo(-20, -20 + wave, -36, -13 + wave);
      ctx.quadraticCurveTo(-30, 0, -38, 12 - wave);
      ctx.quadraticCurveTo(-18, 19 - wave, 4, 13);
      ctx.quadraticCurveTo(-6, 0, 4, -13);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "rgba(0,0,0,.35)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-4, -10);
      ctx.quadraticCurveTo(-20, -6 + wave * 0.6, -31, -8 + wave);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-4, 10);
      ctx.quadraticCurveTo(-20, 6 - wave * 0.6, -32, 8 - wave);
      ctx.stroke();
    }
    if (p.character === "ninja") {
      // Ninja Yoru: mesma vida, arma e escudo — só o
      // desenho muda (roupa preta, faixa azul, katana)
      this.drawNinja(p, step, recoil, master, diamond, rewardColor);
      ctx.restore();
      this.drawHealthBar(p);
      return;
    }
    if (
      p.character === "gato-preto" ||
      p.character === "gata-branca" ||
      p.character === "panda" ||
      p.character === "raposa" ||
      p.character === "robo"
    ) {
      // bichinho/robô jogável: mesmo tamanho, mesma arma, mesmo
      // escudo e mesma vida do soldado — só o desenho muda
      this.drawAnimal(p, step, recoil, master, diamond, rewardColor);
      ctx.restore();
      this.drawHealthBar(p);
      return;
    }
    // pernas: calça camuflada deserto bege/marrom, com o
    // joelho dobrando igual na corrida do vídeo — a perna
    // que balança pra frente dobra pra fora (lift), a de
    // apoio fica esticada atrás empurrando o chão
    for (const side of [-1, 1]) {
      const footX = -15 + (side < 0 ? step : -step);
      const lift =
        Math.max(0, side < 0 ? Math.sin(p.runPhase) : -Math.sin(p.runPhase)) *
        p.runBlend;
      const kneeX = -6 + (footX + 6) * 0.52 + lift * 3;
      const kneeY = side * (9.05 + lift * 4.2);
      ctx.strokeStyle = master
        ? side < 0
          ? "#d97706"
          : "#facc15"
        : green
          ? side < 0
            ? "#3f6212"
            : "#4d7c0f"
          : side < 0
            ? "#c9b184"
            : "#dfcfa8";
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(-6, side * 8);
      ctx.lineTo(kneeX, kneeY);
      ctx.lineTo(footX, side * 10);
      ctx.stroke();
      const blotches: [number, string][] = master
        ? [
            [0.12, "#fff3b0"],
            [0.3, "#f59e0b"],
            [0.46, "#b45309"],
            [0.62, "#92400e"],
            [0.76, "#fef3c7"],
            [0.88, "#facc15"],
          ]
        : green
          ? [
              [0.12, "#65a30d"],
              [0.3, "#365314"],
              [0.46, "#1a2e05"],
              [0.62, "#84cc16"],
              [0.76, "#4d7c0f"],
              [0.88, "#2f4a0c"],
            ]
          : [
            [0.12, "#c8a165"],
            [0.3, "#a9713f"],
            [0.46, "#7c5a33"],
            [0.62, "#26221c"],
            [0.76, "#d9c08d"],
            [0.88, "#b98a52"],
          ];
      for (const [t, color] of blotches) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(
          -6 + (footX + 6) * t + lift * 3 * Math.sin(t * Math.PI),
          side * (8 + 2 * t + lift * 4.2 * Math.sin(t * Math.PI)),
          3.1,
          2.1,
          side * 0.5,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      // joelheira com volume + vinco do tecido da calça:
      // luz em cima da placa, sombra embaixo
      const kneeGrad = ctx.createLinearGradient(kneeX - 4, kneeY - 4, kneeX + 4, kneeY + 4);
      if (master) {
        kneeGrad.addColorStop(0, "#fde68a");
        kneeGrad.addColorStop(1, "#b45309");
      } else if (green) {
        kneeGrad.addColorStop(0, "#365314");
        kneeGrad.addColorStop(1, "#0c1f04");
      } else {
        kneeGrad.addColorStop(0, "#5b4a33");
        kneeGrad.addColorStop(1, "#241a10");
      }
      ctx.fillStyle = kneeGrad;
      ctx.strokeStyle = "rgba(0,0,0,.6)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(kneeX, kneeY, 4.1, 3.5, side * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.35)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(kneeX, kneeY, 3.1, 2.5, side * 0.3, Math.PI * 1.05, Math.PI * 1.75);
      ctx.stroke();
      ctx.strokeStyle = "rgba(0,0,0,.30)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-6 + (footX + 6) * 0.24, side * (6.4 + lift * 2.4));
      ctx.lineTo(-6 + (footX + 6) * 0.34, side * (11.4 + lift * 3.2));
      ctx.stroke();
    }
    // botas marrons, igual à foto (verdes no Soldado Verde,
    // douradas no Mestre)
    ctx.fillStyle = master ? "#f5c518" : green ? "#365314" : "#b07a45";
    this.roundRect(-22 + step, -14.5, 14, 8.5, 3.5);
    ctx.fill();
    this.roundRect(-22 - step, 6, 14, 8.5, 3.5);
    ctx.fill();
    ctx.fillStyle = master
      ? "rgba(146,64,14,.55)"
      : green
        ? "rgba(5,46,22,.6)"
        : "rgba(70,42,18,.55)";
    this.roundRect(-22 + step, -8.6, 14, 2.6, 1.3);
    ctx.fill();
    this.roundRect(-22 - step, 11.9, 14, 2.6, 1.3);
    ctx.fill();
    ctx.fillStyle = master
      ? "rgba(255,255,255,.55)"
      : green
        ? "rgba(190,242,100,.35)"
        : "rgba(255,235,200,.35)";
    this.roundRect(-22 + step, -14.5, 14, 2.6, 1.3);
    ctx.fill();
    this.roundRect(-22 - step, 6, 14, 2.6, 1.3);
    ctx.fill();
    ctx.fillStyle = master
      ? "rgba(180,83,9,.7)"
      : green
        ? "rgba(26,46,5,.7)"
        : "rgba(84,50,20,.65)";
    this.roundRect(-11 + step, -14.5, 3, 8.5, 1.5);
    ctx.fill();
    this.roundRect(-11 - step, 6, 3, 8.5, 1.5);
    ctx.fill();
    ctx.strokeStyle = master
      ? "rgba(120,53,15,.9)"
      : green
        ? "rgba(5,46,22,.9)"
        : "rgba(58,34,12,.85)";
    ctx.lineWidth = 1.1;
    for (const [bx, by] of [
      [-19 + step, -10.25],
      [-19 - step, 10.25],
    ] as [number, number][]) {
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(bx + i * 3.4, by - 3);
        ctx.lineTo(bx + i * 3.4 + 2.2, by + 3);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(bx + i * 3.4, by + 3);
        ctx.lineTo(bx + i * 3.4 + 2.2, by - 3);
        ctx.stroke();
      }
    }
    // mochila camuflada nas costas + cinto com fivela
    // (degradê de volume: luz na borda de cima, sombra embaixo)
    {
      const packGrad = ctx.createLinearGradient(-19, -11, -6, 11);
      if (master) {
        packGrad.addColorStop(0, "#fde68a");
        packGrad.addColorStop(0.55, "#f5c518");
        packGrad.addColorStop(1, "#b45309");
      } else if (green) {
        packGrad.addColorStop(0, "#65a30d");
        packGrad.addColorStop(0.55, "#4d7c0f");
        packGrad.addColorStop(1, "#1a2e05");
      } else {
        packGrad.addColorStop(0, "#f3e8c8");
        packGrad.addColorStop(0.55, "#e6d7b4");
        packGrad.addColorStop(1, "#a98f5f");
      }
      ctx.fillStyle = packGrad;
    }
    this.roundRect(-19, -11, 13, 22, 5);
    ctx.fill();
    ctx.strokeStyle = master ? "#92400e" : green ? "#365314" : "#8a6f45";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = master ? "#f59e0b" : green ? "#365314" : "#a9713f";
    ctx.beginPath();
    ctx.ellipse(-15, -6.5, 4.4, 3, 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-12, 7, 4.8, 3.2, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = master ? "#b45309" : green ? "#1a2e05" : "#26221c";
    ctx.beginPath();
    ctx.ellipse(-16.5, 3.5, 3.4, 2.4, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-10.5, -3, 3, 2.2, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = master ? "#fde68a" : green ? "#84cc16" : "#c8a165";
    ctx.beginPath();
    ctx.ellipse(-13, -9, 3.2, 2, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = master ? "#92400e" : green ? "#2f4a0c" : "#7c5a33";
    ctx.beginPath();
    ctx.ellipse(-17.5, -2, 2.6, 1.9, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = master ? "#92400e" : green ? "#365314" : "#9a6a38";
    this.roundRect(-8.5, -11.5, 5, 23, 2);
    ctx.fill();
    ctx.strokeStyle = master ? "#78350f" : green ? "#1a2e05" : "#6e4a22";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = master ? "#fde68a" : green ? "#a3e635" : "#3a3f47";
    this.roundRect(-7.8, -3.2, 3.6, 6.4, 1.2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.35)";
    ctx.fillRect(-7.8, -1.8, 3.6, 1.1);
    ctx.fillRect(-7.8, 0.7, 3.6, 1.1);
    // fuzil camuflado nas costas, atravessado na diagonal
    ctx.save();
    ctx.translate(-7, 0);
    ctx.rotate(0.62);
    ctx.fillStyle = master
      ? "#f5c518"
      : diamond
        ? "#38bdf8"
        : green
          ? "#65a30d"
          : "#e0d0a9";
    this.roundRect(-21, -3.1, 15, 6.2, 2.6);
    ctx.fill();
    ctx.fillStyle = master
      ? "#f59e0b"
      : diamond
        ? "#7dd3fc"
        : green
          ? "#365314"
          : "#a9713f";
    ctx.beginPath();
    ctx.ellipse(-17, -0.5, 3.6, 2.2, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = master
      ? "#b45309"
      : diamond
        ? "#0369a1"
        : green
          ? "#1a2e05"
          : "#26221c";
    ctx.beginPath();
    ctx.ellipse(-11.5, 1, 2.8, 1.8, -0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = master
      ? "#eab308"
      : diamond
        ? "#0284c7"
        : green
          ? "#1a2e05"
          : "#2a2d33";
    this.roundRect(-7, -2.7, 15, 5.4, 2);
    ctx.fill();
    ctx.fillStyle = master ? "#facc15" : diamond ? "#38bdf8" : "#14161a";
    ctx.fillRect(8, -1.5, 12, 3);
    ctx.fillRect(18.5, -2.2, 2.6, 4.4);
    ctx.restore();
    // tronco: camiseta preta (verde no Soldado Verde,
    // armadura dourada brilhante no Mestre) — tecido com
    // degradê de volume (luz em cima, sombra embaixo),
    // nunca cor chapada
    if (master) {
      const grad = ctx.createLinearGradient(-14, -16, 14, 16);
      grad.addColorStop(0, "#fffbeb");
      grad.addColorStop(0.28, "#fde68a");
      grad.addColorStop(0.58, "#facc15");
      grad.addColorStop(1, "#d97706");
      ctx.fillStyle = grad;
    } else {
      const clothGrad = ctx.createLinearGradient(-12, -16, 12, 16);
      if (green) {
        clothGrad.addColorStop(0, "#22c55e");
        clothGrad.addColorStop(0.45, "#166534");
        clothGrad.addColorStop(1, "#052e16");
      } else {
        clothGrad.addColorStop(0, "#3a3f4c");
        clothGrad.addColorStop(0.45, "#1d1f26");
        clothGrad.addColorStop(1, "#07080b");
      }
      ctx.fillStyle = clothGrad;
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, 14.5, 16.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = master ? "#92400e" : green ? "#052e16" : "#050607";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = master
      ? "rgba(255,255,255,.65)"
      : green
        ? "rgba(163,230,53,.22)"
        : "rgba(255,255,255,.07)";
    ctx.beginPath();
    ctx.ellipse(3, -7, 8, 5, 0.5, 0, Math.PI * 2);
    ctx.fill();
    // gola da camiseta + dobras do tecido preto
    ctx.strokeStyle = master
      ? "rgba(146,64,14,.85)"
      : green
        ? "rgba(5,46,22,.9)"
        : "rgba(0,0,0,.85)";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(7.5, 0, 6.8, -1.15, 1.15);
    ctx.stroke();
    ctx.strokeStyle = master
      ? "rgba(255,255,255,.30)"
      : green
        ? "rgba(163,230,53,.20)"
        : "rgba(255,255,255,.10)";
    ctx.lineWidth = 1.4;
    for (const [fx, fy, fr] of [
      [-2, -11, 5],
      [-5, 9, 6],
      [6, 11, 4],
    ] as [number, number, number][]) {
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0.4, 2.2);
      ctx.stroke();
    }
    // suspensório: alças nos ombros + faixa no peito e na cintura
    ctx.strokeStyle = master ? "#b45309" : green ? "#365314" : "#a06a35";
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(9, -10.5);
    ctx.lineTo(-7.5, -8.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(9, 10.5);
    ctx.lineTo(-7.5, 8.5);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(3.5, -12.5);
    ctx.lineTo(3.5, 12.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-6, -12.5);
    ctx.lineTo(-6, 12.5);
    ctx.stroke();
    ctx.strokeStyle = master
      ? "rgba(255,243,176,.6)"
      : green
        ? "rgba(190,242,100,.45)"
        : "rgba(255,224,178,.3)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(9, -11.6);
    ctx.lineTo(-7.5, -9.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(9, 9.4);
    ctx.lineTo(-7.5, 7.4);
    ctx.stroke();
    // fivelas do suspensório (dourado escuro no Mestre)
    ctx.fillStyle = master ? "#78350f" : green ? "#052e16" : "#141519";
    this.roundRect(1.2, -2.6, 4.6, 5.2, 1.2);
    ctx.fill();
    this.roundRect(-8.2, -2.4, 4.4, 4.8, 1.2);
    ctx.fill();
    if (!master) {
      // colete tático: bolsos MOLLE na cintura com tampa,
      // costura e fio de luz — o detalhe que separa soldado
      // de verdade de boneco de camiseta
      for (const py of [-10.5, 0, 10.5]) {
        const pouchGrad = ctx.createLinearGradient(-6, py - 4, 2, py + 4);
        if (green) {
          pouchGrad.addColorStop(0, "#3f6212");
          pouchGrad.addColorStop(1, "#1a2e05");
        } else {
          pouchGrad.addColorStop(0, "#4a4234");
          pouchGrad.addColorStop(1, "#211c14");
        }
        ctx.fillStyle = pouchGrad;
        ctx.strokeStyle = "rgba(0,0,0,.75)";
        ctx.lineWidth = 1.1;
        this.roundRect(-6.2, py - 3.9, 7.6, 7.8, 1.8);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = green ? "rgba(190,242,100,.4)" : "rgba(255,235,200,.35)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-5.4, py - 1.6);
        ctx.lineTo(0.6, py - 1.6);
        ctx.stroke();
        ctx.strokeStyle = "rgba(0,0,0,.55)";
        ctx.beginPath();
        ctx.moveTo(-5.4, py + 0.8);
        ctx.lineTo(0.6, py + 0.8);
        ctx.moveTo(-5.4, py + 2.8);
        ctx.lineTo(0.6, py + 2.8);
        ctx.stroke();
      }
      // placa do peito com costura em volta
      ctx.strokeStyle = green ? "rgba(163,230,53,.28)" : "rgba(255,255,255,.14)";
      ctx.lineWidth = 1.1;
      this.roundRect(5.2, -9.5, 7.4, 19, 3);
      ctx.stroke();
    }
    if (master) {
      // gema vermelha no peito da armadura, pulsando com glow
      const gemPulse = 0.5 + 0.5 * Math.sin(this.time * 4.5 + p.slot * 2);
      ctx.save();
      ctx.shadowColor = "#ef4444";
      ctx.shadowBlur = this.shadowBlurFor(9 + gemPulse * 7);
      ctx.fillStyle = "#dc2626";
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(3.5, -4.6);
      ctx.lineTo(7.6, 0);
      ctx.lineTo(3.5, 4.6);
      ctx.lineTo(-0.6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = "rgba(255,255,255,.9)";
      ctx.beginPath();
      ctx.arc(2.2, -1.6, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    // ombros: manga curta preta; no Mestre, ombreira dourada
    // em camadas com ponta, igual à prévia da skin
    for (const side of [-1, 1]) {
      if (master) {
        const pauldron = ctx.createLinearGradient(-4, side * 9, 10, side * 22);
        pauldron.addColorStop(0, "#fff8d6");
        pauldron.addColorStop(0.45, "#facc15");
        pauldron.addColorStop(1, "#b45309");
        ctx.fillStyle = pauldron;
        ctx.beginPath();
        ctx.arc(3, side * 15.5, 8.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#78350f";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(3, side * 15.5, 5.6, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(120,53,15,.85)";
        ctx.lineWidth = 1.7;
        ctx.stroke();
        // ponta da ombreira pra fora
        ctx.fillStyle = "#d97706";
        ctx.beginPath();
        ctx.moveTo(0, side * 21);
        ctx.lineTo(4.5, side * 27);
        ctx.lineTo(8, side * 20.5);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#451a03";
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,.75)";
        ctx.beginPath();
        ctx.arc(0, side * 15.5 - 2.6, 2.2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.fillStyle = green ? "#14532d" : "#17181d";
      ctx.beginPath();
      ctx.arc(3, side * 15.5, 6.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = green ? "#052e16" : "#050607";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = green ? "rgba(163,230,53,.35)" : "rgba(255,255,255,.16)";
      ctx.beginPath();
      ctx.arc(1, side * 15.5 - 2, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    // braços: pele com manga curta (sombra embaixo, pele por cima);
    // no Mestre os braços também são de ouro brilhante
    ctx.strokeStyle = master ? "#d97706" : "#b97f52";
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(4, -12.6);
    ctx.quadraticCurveTo(14, -11.6, 24 - recoil, -2.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 15.2);
    ctx.quadraticCurveTo(10, 13.2, 13 - recoil, 5.2);
    ctx.stroke();
    ctx.strokeStyle = master ? "#facc15" : "#e3ac7e";
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(4, -14);
    ctx.quadraticCurveTo(14 - step * 0.85, -13, 24 - recoil, -3.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 14);
    ctx.quadraticCurveTo(10 + step * 0.85, 12, 13 - recoil, 4);
    ctx.stroke();
    ctx.strokeStyle = master ? "#f59e0b" : green ? "#166534" : "#17181d";
    ctx.lineWidth = 8.6;
    ctx.beginPath();
    ctx.moveTo(3.5, -14.5);
    ctx.lineTo(9, -13.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(3.5, 14.5);
    ctx.lineTo(8, 12.9);
    ctx.stroke();
    ctx.strokeStyle = master
      ? "rgba(146,64,14,.85)"
      : green
        ? "#365314"
        : "#5b4632";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(12.6, -12.6);
    ctx.lineTo(15.8, -8.4);
    ctx.stroke();
    this.drawWeapon(p, master, diamond, rewardColor, recoil, true);
    // luvas pretas segurando a arma (verdes no Soldado
    // Verde, douradas no Mestre)
    ctx.fillStyle = master ? "#eab308" : green ? "#14532d" : "#141519";
    ctx.beginPath();
    ctx.arc(24 - recoil, -3.5, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(13 - recoil, 4, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = master ? "#92400e" : green ? "#052e16" : "#000000";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(24 - recoil, -3.5, 3.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(13 - recoil, 4, 3.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.22)";
    ctx.lineWidth = 1;
    for (const [gx2, gy2] of [
      [24 - recoil, -3.5],
      [13 - recoil, 4],
    ] as [number, number][]) {
      ctx.beginPath();
      ctx.moveTo(gx2 - 2.6, gy2 - 1.8);
      ctx.lineTo(gx2 + 2.4, gy2 - 2.4);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(gx2 - 2.8, gy2 + 0.6);
      ctx.lineTo(gx2 + 2.8, gy2 + 0.2);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(255,255,255,.28)";
    ctx.beginPath();
    ctx.arc(22.8 - recoil, -4.8, 1.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(11.8 - recoil, 2.7, 1.2, 0, Math.PI * 2);
    ctx.fill();
    // cabeça: capacete militar camuflado (casco cobrindo a
    // parte de trás da cabeça, aba e jugular), olhos e
    // máscara na frente. No Mestre fica o dourado com a
    // coroa do prêmio por cima, sem capacete
    ctx.save();
    ctx.beginPath();
    ctx.arc(3.5, 0, 12.4, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = master ? "#facc15" : "#e8b48c";
    ctx.fillRect(-9.5, -13.5, 26, 27);
    if (master) {
      ctx.fillStyle = "#b45309";
      ctx.fillRect(-9.5, -13.5, 13, 27);
      ctx.fillStyle = "rgba(120,53,15,.45)";
      for (const [hx, hy] of [
        [-4, -5],
        [-1.5, 3.5],
        [-5.5, 5],
        [0.5, -6.5],
        [-3, 0],
      ] as [number, number][]) {
        ctx.beginPath();
        ctx.arc(hx, hy, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // casco do capacete visto de cima, com volume:
      // degradê do brilho de cima pra sombra de baixo
      {
        const helmGrad = ctx.createLinearGradient(-12, -12, 6, 12);
        helmGrad.addColorStop(0, helmetLight);
        helmGrad.addColorStop(0.5, helmet);
        helmGrad.addColorStop(1, helmetDark);
        ctx.fillStyle = helmGrad;
      }
      ctx.beginPath();
      ctx.ellipse(-5, 0, 13, 15.2, 0, 0, Math.PI * 2);
      ctx.fill();
      // manchas camufladas no casco
      for (const [hx, hy, hrx, hry, hrot, light] of [
        [-3, -6, 3.4, 2.2, 0.5, 0],
        [-5.5, 3.2, 3, 2, -0.4, 1],
        [0.2, 6.6, 2.6, 1.8, 0.3, 0],
        [-1.2, -0.8, 2.8, 1.9, -0.2, 1],
        [1.6, -6.4, 2.2, 1.6, 0.6, 1],
        [-6.2, -3.4, 2.2, 1.6, 0.2, 0],
      ] as [number, number, number, number, number, number][]) {
        ctx.fillStyle = light ? helmetLight : helmetBlotch;
        ctx.beginPath();
        ctx.ellipse(hx, hy, hrx, hry, hrot, 0, Math.PI * 2);
        ctx.fill();
      }
      // costura do meio do casco + brilho
      ctx.strokeStyle = helmetDark;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-6.6, 0);
      ctx.lineTo(5, 0);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "rgba(255,255,255,.38)";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(-4.5, -1.5, 8, 10, 0, Math.PI * 0.78, Math.PI * 1.22);
      ctx.stroke();
      // borda da frente do casco, atravessando a testa
      ctx.strokeStyle = helmetDark;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(-5, 0, 13, 15.2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    // máscara preta cobrindo a frente do rosto, com dobras
    // e alça (verde no Soldado Verde)
    ctx.fillStyle = master ? "#f59e0b" : green ? "#14532d" : "#101114";
    ctx.fillRect(10.4, -13.5, 6, 27);
    ctx.fillStyle = master
      ? "rgba(255,255,255,.45)"
      : green
        ? "rgba(163,230,53,.35)"
        : "rgba(255,255,255,.18)";
    ctx.fillRect(10.4, -13.5, 1.4, 27);
    ctx.strokeStyle = master
      ? "rgba(255,255,255,.35)"
      : green
        ? "rgba(163,230,53,.30)"
        : "rgba(255,255,255,.14)";
    ctx.lineWidth = 1.1;
    for (const my of [-8, -3, 3, 8]) {
      ctx.beginPath();
      ctx.moveTo(12, my);
      ctx.lineTo(15.8, my + (my < 0 ? 1.4 : -1.4));
      ctx.stroke();
    }
    ctx.strokeStyle = master
      ? "rgba(120,53,15,.9)"
      : green
        ? "rgba(5,46,22,.9)"
        : "rgba(16,17,20,.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(10.6, -12);
    ctx.quadraticCurveTo(2, -14, -4, -11);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(10.6, 12);
    ctx.quadraticCurveTo(2, 14, -4, 11);
    ctx.stroke();
    // olhos grandes e expressivos (chibi) na faixa de pele
    // entre o capacete e a máscara, com brilho e sobrancelha
    for (const side of [-1, 1]) {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(8.2, side * 4.4, 2.5, 2.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = master ? "#451a03" : "#1c1410";
      ctx.beginPath();
      ctx.ellipse(8.7, side * 4.4, 1.55, 1.7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(9.2, side * 4.4 - 0.6, 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = master ? "#78350f" : "#3a2415";
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(6.2, side * 7.4);
      ctx.lineTo(10.2, side * 6.2);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = master ? "#92400e" : "rgba(0,0,0,.55)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(3.5, 0, 12.4, 0, Math.PI * 2);
    ctx.stroke();
    if (!master) {
      // aba do capacete em volta da parte de trás e das
      // laterais da cabeça, com a jugular descendo dos
      // lados até a máscara
      ctx.strokeStyle = helmetDark;
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.arc(3.5, 0, 13.6, 1.95, Math.PI * 2 - 1.95);
      ctx.stroke();
      ctx.strokeStyle = helmetLight;
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(3.5, 0, 15.1, 2.15, Math.PI * 2 - 2.15);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = helmetDark;
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.moveTo(-1, -12.6);
      ctx.lineTo(11.6, -8);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-1, 12.6);
      ctx.lineTo(11.6, 8);
      ctx.stroke();
    }
    if (master) {
      // coroa dourada do Mestre: aro na cabeça com pontas e gemas,
      // brilhando — é o prêmio que todo mundo vê na partida
      ctx.save();
      ctx.shadowColor = "#facc15";
      ctx.shadowBlur = this.shadowBlurFor(24 + Math.sin(this.time * 6) * 7);
      ctx.fillStyle = "#facc15";
      ctx.strokeStyle = "#92400e";
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.45;
        const bx = 3.5 + Math.cos(a) * 10.6;
        const by = Math.sin(a) * 10.6;
        const tx = 3.5 + Math.cos(a) * 17.8;
        const ty = Math.sin(a) * 17.8;
        const px = Math.cos(a + Math.PI / 2) * 3.4;
        const py = Math.sin(a + Math.PI / 2) * 3.4;
        ctx.beginPath();
        ctx.moveTo(bx + px, by + py);
        ctx.lineTo(tx, ty);
        ctx.lineTo(bx - px, by - py);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(tx, ty, 2.3, 0, Math.PI * 2);
        ctx.fillStyle = "#fff3b0";
        ctx.fill();
        ctx.fillStyle = "#facc15";
      }
      ctx.beginPath();
      ctx.arc(3.5, 0, 11.8, 0, Math.PI * 2);
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 4.6;
      ctx.stroke();
      ctx.strokeStyle = "#92400e";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(3.5, 0, 13.6, 0, Math.PI * 2);
      ctx.stroke();
      // gemas no aro da coroa
      const gemColors = ["#38bdf8", "#f472b6", "#a78bfa", "#34d399"];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.8;
        ctx.fillStyle = gemColors[i] ?? "#38bdf8";
        ctx.beginPath();
        ctx.arc(3.5 + Math.cos(a) * 11.8, Math.sin(a) * 11.8, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    if (master) {
      // brilho dourado varrendo o corpo todo em ciclo + faíscas
      // piscando no ouro, pra ele reluzir andando e parado
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(2, 0, 26, 24, 0, 0, Math.PI * 2);
      ctx.clip();
      const sweep = ((this.time * 0.55 + p.slot * 0.37) % 1) * 76 - 38;
      ctx.save();
      ctx.translate(sweep, 0);
      ctx.rotate(0.5);
      const sheen = ctx.createLinearGradient(-11, 0, 11, 0);
      sheen.addColorStop(0, "rgba(255,247,214,0)");
      sheen.addColorStop(0.5, "rgba(255,247,214,.5)");
      sheen.addColorStop(1, "rgba(255,247,214,0)");
      ctx.fillStyle = sheen;
      ctx.fillRect(-11, -34, 22, 68);
      ctx.restore();
      ctx.restore();
      ctx.save();
      ctx.shadowColor = "#facc15";
      ctx.shadowBlur = this.shadowBlurFor(10);
      for (const [gx3, gy3, ph] of [
        [-12, -13, 0],
        [9, 13, 1.6],
        [-17, 8, 3.1],
        [14, -10, 4.4],
        [-4, 16, 5.5],
      ] as [number, number, number][]) {
        const tw = 0.5 + 0.5 * Math.sin(this.time * 7 + ph + p.slot * 2);
        const r3 = 1.4 + tw * 2.1;
        ctx.globalAlpha = 0.35 + tw * 0.65;
        ctx.fillStyle = "#fff7d6";
        ctx.beginPath();
        ctx.moveTo(gx3, gy3 - r3 * 1.9);
        ctx.lineTo(gx3 + r3, gy3);
        ctx.lineTo(gx3, gy3 + r3 * 1.9);
        ctx.lineTo(gx3 - r3, gy3);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    this.drawCharacterVolume(p);
    if (p.flash > 0) {
      // piscada vermelha no corpo todo + núcleo branco no impacto
      ctx.globalAlpha = Math.min(0.62, p.flash * 3);
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.ellipse(2, 0, 21, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = Math.min(0.55, p.flash * 2.6);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(2, 0, 12, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      // arco vermelho no lado de onde veio o tiro
      const rel = p.hitAngle - p.aim;
      ctx.globalAlpha = Math.min(0.9, p.flash * 4.2);
      ctx.strokeStyle = "#f87171";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.ellipse(2, 0, 24, 23, 0, rel - 0.75, rel + 0.75);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    this.drawHealthBar(p);
  }

  // POR CIMA DA CABEÇA (b20270101-49): desenho novo dos 9
  // personagens na partida, do jeito das prévias que o
  // dono aprovou (Coragem e Cão Brian): a câmera olha
  // reto de cima, o topo da cabeça redonda domina, as
  // orelhas/capacete/coroa saem pros lados, o corpinho
  // pequeno aparece atrás dela, os pezinhos alternam
  // atrás ao correr e a arma fica na diagonal do lado da
  // cabeça, agarrada nas duas mãos, apontando pra mira.
  // O personagem inteiro gira com a mira (frente = +x
  // neste espaço), então de qualquer direção ele tá
  // sempre "por cima da cabeça", sem frente/lado/costas.
  // Só desenho: área de acerto, dano, velocidade, escudo
  // e vida continuam os mesmos. Atrás da chave
  // TOP_HEAD_VIEW: desligou, volta o sprite de antes.
  private drawTopHead(
    p: Player,
    bob: number,
    blend: number,
    master: boolean,
    diamond: boolean,
    aimLocal: number,
    flipFrame: boolean,
  ) {
    const ctx = this.ctx;
    const cfg = SPRITE_GEOMETRY[p.character];
    const spec = TOP_HEAD_SPECS[p.character];
    if (!cfg || !spec) return;
    const ink = "#20242b";
    const ch = p.character;
    const phase = p.runPhase;
    const knock = p.flash > 0 ? p.flash * 16 : 0;
    const flash = p.muzzle > 0 ? Math.min(1, p.muzzle * 7) : 0;
    const recoil = p.muzzle > 0 ? Math.min(9, p.muzzle * 60) : 0;
    const shieldPose = p.shieldOn && !p.dead;
    const shieldRaw = p.shieldAngle + (flipFrame ? Math.PI : 0);
    const shieldLocal = Math.atan2(Math.sin(shieldRaw), Math.cos(shieldRaw));
    const shieldRel = Math.atan2(
      Math.sin(shieldLocal - aimLocal),
      Math.cos(shieldLocal - aimLocal),
    );

    ctx.save();
    ctx.translate(
      p.x + Math.cos(p.hitAngle) * knock,
      p.y + Math.sin(p.hitAngle) * knock - bob * 0.35,
    );
    if (flipFrame) ctx.rotate(Math.PI);
    ctx.rotate(aimLocal);
    // mesmo porte geral do sprite maior (b20270101-44):
    // cabeça de ~46px de diâmetro na tela, corpo e arma
    // na mesma proporção das prévias aprovadas
    const K = 1.22;
    ctx.scale(K, K);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    type Pt = { x: number; y: number };
    const ell = (
      x: number, y: number, rx: number, ry: number,
      fill: string, rot = 0, strokeW = 2,
    ) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
      if (strokeW > 0) {
        ctx.strokeStyle = ink;
        ctx.lineWidth = strokeW;
        ctx.stroke();
      }
    };
    const seg = (a: Pt, b: Pt, c: Pt, color: string, width: number) => {
      for (const [col, w] of [
        [ink, width + 1.6],
        [color, width],
      ] as [string, number][]) {
        ctx.strokeStyle = col;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(b.x, b.y, c.x, c.y);
        ctx.stroke();
      }
    };

    // rabinho atrás do corpo: Cão Brian branquinho
    // balançando, Coragem rosa curtinho
    if (ch === "cao-brian" || ch === "coragem") {
      const wag = Math.sin(this.time * 9 + p.slot * 2.2) * 3 * (1 - blend) +
        Math.sin(phase) * 4 * blend;
      seg(
        { x: -24, y: 0 },
        { x: -33, y: wag * 0.6 },
        { x: -38, y: wag },
        ch === "cao-brian" ? "#ffffff" : "#e79ad7",
        4.2,
      );
    }

    // pezinhos atrás do corpo alternando ao correr: um
    // apoia atrás empurrando o chão, o outro levanta e
    // avança escondido embaixo do corpo — parado, os dois
    // só espiam atrás, igual às prévias
    for (const side of [-1, 1]) {
      const sPhase = side < 0 ? phase : phase + Math.PI;
      const lift = Math.max(0, Math.cos(sPhase)) * blend;
      const fx = -25 + Math.sin(sPhase) * 6.5 * blend;
      const fy = side * 9.5;
      ell(fx, fy, 6.4 - lift * 0.8, 4.6 - lift * 0.5, spec.foot, side * 0.12);
      if (lift > 0.35) {
        ctx.globalAlpha = Math.min(1, lift * 1.3);
        ell(fx - 1, fy, 3.6, 2.4, cfg.sole, side * 0.12, 1);
        ctx.globalAlpha = 1;
      }
    }

    // corpinho pequeno atrás da cabeça: ombros largos de
    // roupa aparecendo dos lados e atrás dela
    ell(-13, 0, 14.5, 16.5, spec.body);
    // coleira vermelha do Cão Brian abraçando atrás da
    // cabeça, com a medalha dourada espiando no meio
    if (ch === "cao-brian") {
      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.ellipse(-6, 0, 15.5, 16.5, 0, Math.PI * 0.62, Math.PI * 1.38);
      ctx.stroke();
      ell(-21.5, 0, 3.4, 3.4, "#facc15", 0, 1.4);
    }
    // macacão do Bebê: botões vermelhos do suspensório
    // espiando atrás da cabeçona
    if (ch === "bebe-stive") {
      ell(-19, -9, 2.6, 2.6, "#facc15", 0, 1.2);
      ell(-19, 9, 2.6, 2.6, "#facc15", 0, 1.2);
    }

    // arma na diagonal do lado da cabeça (eixo deslocado
    // pro lado direito de quem mira), coronha atrás da
    // borda da cabeça e cano apontando pra mira; as mãos
    // saem dos pontos de pegada do desenho da arma
    const gunY = 16;
    const gunX = -15 - recoil * 0.55;
    const weaponScale = 1.08;
    const gripHand: Pt = { x: gunX + 7 * weaponScale, y: gunY + 3.6 };
    const supportHand: Pt = { x: gunX + 19 * weaponScale, y: gunY + 1.8 };
    const shieldHand: Pt = {
      x: Math.cos(shieldRel) * 27,
      y: Math.sin(shieldRel) * 27,
    };
    const supportTarget = shieldPose ? shieldHand : supportHand;
    const gripShoulder: Pt = { x: -9, y: 13.5 };
    const supportShoulder: Pt = { x: -9, y: -13.5 };
    const elbowOf = (shoulder: Pt, hand: Pt, out: number): Pt => ({
      x: (shoulder.x + hand.x) / 2 - 3.5,
      y: (shoulder.y + hand.y) / 2 + out * 6.5 +
        Math.sin(phase + out) * 1.1 * blend,
    });
    // braços dobrados agarrando a arma (o de apoio atrás
    // da cabeça, só o antebraço espiando do outro lado);
    // com o escudo, o apoio vai pra frente fazendo a
    // parede e o do cabo continua na arma
    seg(
      supportShoulder,
      elbowOf(supportShoulder, supportTarget, -1),
      supportTarget,
      cfg.sleeveFar,
      cfg.armFar + 1.2,
    );
    seg(
      gripShoulder,
      elbowOf(gripShoulder, gripHand, 1),
      gripHand,
      cfg.sleeveNear,
      cfg.armNear + 1.2,
    );

    // orelhas pros lados, atrás da cabeça: caídas e
    // compridas no Coragem e no Cão Brian (igual às
    // prévias), pequenininhas
    // nos humanos e no Homer; Alien e Tung Tung sem
    // orelha, Kick de capacete tampando tudo
    if (ch === "coragem" || ch === "cao-brian") {
      const ear = ch === "coragem" ? "#4a2c14" : "#2b2118";
      for (const side of [-1, 1]) {
        const flap = Math.sin(phase + side) * 0.14 * blend;
        ell(-4, side * 21, 11.5, 5.2, ear, side * (0.5 + flap));
      }
    } else if (
      ch === "bebe-stive" || ch === "homer" || ch === "peter"
    ) {
      for (const side of [-1, 1]) {
        ell(-3, side * (spec.ry + 0.5), 4.6, 3.4, spec.head, side * 0.25);
      }
    }

    // topo da cabeça: círculo bem grande com volume
    // (luz de um lado, sombra do outro) e contorno firme
    const hx = 2;
    const grad = ctx.createRadialGradient(
      hx - 7, -8, 4, hx, 0, spec.rx * 1.3,
    );
    grad.addColorStop(0, spec.light);
    grad.addColorStop(0.55, spec.head);
    grad.addColorStop(1, spec.shade);
    ctx.fillStyle = grad;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.ellipse(hx, 0, spec.rx, spec.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // brilhinho no topo, pra cabeça não ficar chapada
    ctx.globalAlpha = 0.35;
    ell(hx - 7, -8, 6.5, 4, "#ffffff", -0.6, 0);
    ctx.globalAlpha = 1;

    // detalhes de cada um vistos de cima, recortados
    // dentro da cabeça quando precisam
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(hx, 0, spec.rx, spec.ry, 0, 0, Math.PI * 2);
    ctx.clip();
    if (ch === "kick") {
      // capacete branco com a faixa vermelha correndo de
      // trás pra frente pelo meio do topo
      ctx.fillStyle = "#e02626";
      ctx.fillRect(hx - spec.rx, -5.4, spec.rx * 2, 10.8);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(hx - spec.rx, -5.4);
      ctx.lineTo(hx + spec.rx, -5.4);
      ctx.moveTo(hx - spec.rx, 5.4);
      ctx.lineTo(hx + spec.rx, 5.4);
      ctx.stroke();
    } else if (ch === "peter") {
      // cabelo castanho cobrindo a metade de trás do topo
      ctx.fillStyle = "#6b4423";
      ctx.beginPath();
      ctx.ellipse(hx - 13, 0, 15, spec.ry + 2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (ch === "tung-tung") {
      // topo do tronco: anéis da madeira e veios
      ctx.strokeStyle = "rgba(146,64,14,.55)";
      for (const r of [5.5, 10, 14.5]) {
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.ellipse(hx - 1, 0, r, r * 0.92, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ell(hx - 1, 0, 2.2, 2, "#92400e", 0, 0);
    } else if (ch === "alien") {
      // vinco no meio da cabeçona comprida
      ctx.strokeStyle = "rgba(90,95,88,.5)";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(hx - spec.rx + 3, 0);
      ctx.quadraticCurveTo(hx, -2.5, hx + spec.rx - 6, 0);
      ctx.stroke();
    } else if (ch === "coragem") {
      // mancha escura de um lado do topo
      ell(hx - 8, -11, 7.5, 5.5, "rgba(74,44,20,.35)", -0.5, 0);
    }
    ctx.restore();

    // rosto espiando na borda da frente (pra onde ele
    // mira): narizão dos cachorros, focinho do Homer,
    // olhões do Alien, rostinho do Kick embaixo do
    // capacete — só a pontinha, porque a câmera tá em cima
    if (ch === "cao-brian" || ch === "coragem") {
      ell(hx + spec.rx - 1.5, 0, 4.4, 5.4, ch === "cao-brian" ? "#14161c" : "#2b1a12");
      ctx.globalAlpha = 0.5;
      ell(hx + spec.rx - 3, -2, 1.5, 1.8, "#ffffff", 0, 0);
      ctx.globalAlpha = 1;
    } else if (ch === "homer") {
      ell(hx + spec.rx - 3.5, 0, 5.5, 8.5, "#f7d774");
      // dois fiozinhos de cabelo no topo
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.7;
      for (const off of [-3.5, 1.5]) {
        ctx.beginPath();
        ctx.moveTo(hx - 8, off);
        ctx.quadraticCurveTo(hx - 3, off - 4.5, hx + 2, off - 1);
        ctx.stroke();
      }
    } else if (ch === "alien") {
      for (const side of [-1, 1]) {
        ell(hx + spec.rx - 8, side * 7.5, 5.6, 3.4, "#20242b", side * 0.45, 0);
        ctx.globalAlpha = 0.65;
        ell(hx + spec.rx - 9.5, side * 6.5, 1.6, 1.1, "#ffffff", side * 0.45, 0);
        ctx.globalAlpha = 1;
      }
    } else if (ch === "kick") {
      ell(hx + spec.rx - 4, 0, 5.2, 10.5, "#f2c9a7");
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.8;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(hx + spec.rx - 6.5, side * 6.8);
        ctx.lineTo(hx + spec.rx - 2.5, side * 4.6);
        ctx.stroke();
      }
    } else if (ch === "bebe-stive") {
      // fiozinhos de cabelo do bebê no topo da cabeçona
      ctx.strokeStyle = "#6b4423";
      ctx.lineWidth = 1.8;
      for (const off of [-4, 0, 4]) {
        ctx.beginPath();
        ctx.moveTo(hx - 4, off);
        ctx.quadraticCurveTo(hx + 1, off - 3.4, hx + 5, off - 0.8);
        ctx.stroke();
      }
    } else if (ch === "peter") {
      // óculos espiando na borda da frente
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.7;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(hx + spec.rx - 4.5, side * 7, 3.6, 4.6, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // arma por cima da borda da cabeça, igual às prévias,
    // e as mãozinhas agarrando por cima dela
    ctx.save();
    ctx.translate(gunX, gunY);
    ctx.scale(weaponScale, weaponScale);
    ctx.shadowColor = "rgba(226,232,240,.85)";
    ctx.shadowBlur = this.shadowBlurFor(3);
    this.drawWeapon(
      p,
      master,
      diamond,
      master ? "#facc15" : "#38bdf8",
      0,
      this.perfTier < 2,
    );
    ctx.restore();
    const handOnGun = (pt: Pt, color: string) => {
      ell(pt.x, pt.y, 4.1, 3.2, color, 0.15, 1.5);
      ctx.strokeStyle = "rgba(32,36,43,.55)";
      ctx.lineWidth = 1.1;
      for (const fo of [-2, 0, 2]) {
        ctx.beginPath();
        ctx.moveTo(pt.x + fo, pt.y - 2.6);
        ctx.lineTo(pt.x + fo, pt.y + 0.6);
        ctx.stroke();
      }
    };
    handOnGun(gripHand, cfg.handNear);
    if (!shieldPose) handOnGun(supportHand, cfg.handFar);

    // palma do escudo na frente, com o brilho azul
    // saindo dela em direção à parede
    if (shieldPose) {
      const pulse = 0.75 + 0.25 * Math.sin(this.time * 6 + p.slot * 2);
      ctx.save();
      ctx.translate(shieldHand.x, shieldHand.y);
      ctx.rotate(shieldRel);
      ctx.strokeStyle = `rgba(125,211,252,${0.55 * pulse})`;
      ctx.lineWidth = 2.1;
      for (const spread of [-0.42, -0.14, 0.14, 0.42]) {
        ctx.beginPath();
        ctx.moveTo(3.5, spread * 6);
        ctx.lineTo(11 + pulse * 3, spread * 13);
        ctx.stroke();
      }
      ell(-0.6, 0, 3.4, 3.1, cfg.handFar, 0, 1.4);
      ctx.fillStyle = `rgba(56,189,248,${0.85 * pulse})`;
      ctx.beginPath();
      ctx.arc(0.4, 0, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f0f9ff";
      ctx.beginPath();
      ctx.arc(0.4, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // clarão do tiro na ponta do cano
    if (flash > 0) {
      ctx.save();
      ctx.globalAlpha = flash;
      ctx.fillStyle = "#fde68a";
      ctx.beginPath();
      ctx.ellipse(gunX + 41 * weaponScale, gunY, 9, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.globalAlpha = 1;
    }
    // piscada vermelha de quando o tiro pega
    if (p.flash > 0) {
      ctx.globalAlpha = Math.min(0.5, p.flash * 2.6);
      ell(0, 0, spec.rx + 7, spec.ry + 7, "#ef4444", 0, 0);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  // Cão Brian, Bebê Stive e Soldado Humano VISTOS DE CIMA
  // (b20270101-29): o dono mandou a referência correndo pra
  // cima e reforçou que ainda não estava olhando por cima.
  // A silhueta agora é a da referência: corpo ESTREITO e
  // vertical (largura perto de metade da altura), cabeça no
  // topo, coleira/roupa logo embaixo dela no meio do corpo,
  // tronco encurtado, um pé/pata alternando embaixo perto
  // do centro e sombra marcada ao lado (no drawPlayer).
  // Nada de boneco largo de frente colado na arena.
  // A vista segue a corrida/mira: pra cima = costas (nuca,
  // sem rosto, coleira/roupa no meio, pé alternando), pra
  // baixo = frente (rosto na parte baixa da cabeça), pros
  // lados = perfil. Braços naturais colados no corpo, com
  // cotovelo e mão com dedos segurando a arma — sem mão de
  // bolinha. O Soldado Humano é o personagem humano novo
  // nesse mesmo estilo, pela referência (turnaround) que o
  // dono mandou (b20270101-30): cabelo preto cacheado bem
  // volumoso cobrindo o topo da cabeça, moletom preto com
  // capuz (sem logo de marca), calça preta e tênis
  // branco/preto, fuzil preto nos dois braços. Braços e
  // pernas naturais em frente/lado/costas andando e
  // correndo: nenhum membro torto, solto, do lado errado
  // ou atravessando o corpo. Mesma vida, dano, velocidade
  // e escudo de todo mundo.
  private drawTopDown(
    p: Player,
    bob: number,
    blend: number,
    master: boolean,
    diamond: boolean,
  ) {
    const ctx = this.ctx;
    const bebe = p.character === "bebe-stive";
    const human = p.character === "soldado-humano";
    const dog = p.character === "cao-brian";
    const coragem = p.character === "coragem";
    const cfg = SPRITE_GEOMETRY[p.character];
    const ink = "#20242b";
    // X1 Local (b20270101-31, dono: "nenhum dos dois está
    // na visão de cima"): o vermelho joga da ponta de cima,
    // então o desenho dele gira 180° igual aos botões e
    // rótulos dele — quem tá em cima vê o personagem DE
    // COSTAS, visto de cima, correndo pra longe dele igual
    // ao azul embaixo; antes ele ficava de frente e em pé
    // pra quem olha de baixo, estranho pros dois. O azul
    // continua de costas mirando pra cima. Frente/lado/
    // costas seguem a corrida/mira no referencial de cada
    // um (flipFrame), igual ao convidado online espelhado.
    const flipFrame =
      this.mirrored || (this.opts.mode === "local" && p === this.opp);
    // mira normalizada pra [-PI, PI]: sem isso o aim
    // passava de PI girando e o clamp da arma virava ela
    // pro lado errado do corpo (braço/arma bugados)
    const aimRaw = p.aim + (flipFrame ? Math.PI : 0);
    const aimLocal = Math.atan2(Math.sin(aimRaw), Math.cos(aimRaw));
    const vxLocal = flipFrame ? -p.vx : p.vx;
    const vyLocal = flipFrame ? -p.vy : p.vy;
    const speed = Math.hypot(p.vx, p.vy);
    const facing =
      (speed > 60 && Math.abs(vxLocal) > 40 ? vxLocal : Math.cos(aimLocal)) >= 0
        ? 1
        : -1;
    if (speed > 70) {
      const dirX = vxLocal / speed;
      const dirY = vyLocal / speed;
      if (Math.abs(dirY) > 0.66) {
        p.uprightView = dirY > 0 ? "front" : "back";
      } else if (Math.abs(dirX) > 0.66) {
        p.uprightView = "side";
      }
    } else {
      const aimSin = Math.sin(aimLocal);
      const aimCos = Math.cos(aimLocal);
      if (Math.abs(aimSin) > 0.66) {
        p.uprightView = aimSin > 0 ? "front" : "back";
      } else if (Math.abs(aimCos) > 0.66) {
        p.uprightView = "side";
      }
    }
    const view = p.uprightView;
    const sideView = view === "side";
    const backView = view === "back";
    const phase = p.runPhase;
    const swing = Math.sin(phase) * blend;
    const knock = p.flash > 0 ? p.flash * 16 : 0;
    const flash = p.muzzle > 0 ? Math.min(1, p.muzzle * 7) : 0;
    const recoil = p.muzzle > 0 ? Math.min(9, p.muzzle * 60) : 0;
    // A arma fica sempre segurada e visível na direção da
    // mira (b20270101-32, dono vendo o vídeo: "parece que
    // não tá segurando a arma"). De costas ela aponta pra
    // cima ao lado da cabeça, com o cano aparecendo do
    // lado; de frente segue a mira pra baixo sem atravessar
    // o rosto; de lado segue a mira inteira. Nada de arma
    // guardada reta pra baixo igual um pau solto no corpo.
    // arma sempre na frente do corpo, na direção exata
    // da mira (b20270101-33, reforço do dono com vídeo)
    const gunAngle = aimLocal;
    // arma colada no peito/rosto igual à referência do
    // dono (b20270101-34): de lado o cabo fica rente ao
    // peito com a coronha na bochecha, de costas apoiada
    // no ombro com o cano do lado da cabeça — nada de arma
    // na cintura longe do corpo
    // mira no espaço espelhado pelo `facing` (o desenho em
    // código do Soldado Humano — e o reserva do Bebê/Cão
    // enquanto o sprite carrega — é feito nesse espaço)
    const gunAngleF = facing > 0 ? gunAngle : Math.PI - gunAngle;
    const headBob = Math.abs(Math.cos(phase)) * 1.4 * blend;

    // POR CIMA DA CABEÇA (b20270101-49): os 9 personagens
    // no desenho novo das prévias aprovadas. O sprite
    // frente/lado/costas continua inteiro logo abaixo —
    // desligar TOP_HEAD_VIEW volta exatamente como tava
    if (cfg && TOP_HEAD_VIEW) {
      this.drawTopHead(p, bob, blend, master, diamond, aimLocal, flipFrame);
      return;
    }

    // Bebê Stive e Cão Brian = sprite do desenho aprovado
    // de cada um (b20270101-31), SEM os bracinhos
    // pendurados pra baixo do desenho (b20270101-35, dono
    // vendo o vídeo: "olha o braço pra baixo, nem tá
    // segurando a arma"): os braços do sprite são apagados
    // (armlessSprite) e os dois braços são desenhados
    // dobrados pra frente agarrando a arma colada no
    // peito — ombro no tronco, cotovelo dobrado pra fora,
    // antebraço indo até a mão: uma mão no cabo, a outra
    // embaixo do guarda-mão, dedinhos enrolados por cima
    // da arma. Nenhum braço solto pra baixo, em
    // frente/lado/costas, parado ou correndo (o cotovelo
    // balança de leve com o passo, a mão nunca sai da
    // arma). A arma aponta na direção exata da mira, com
    // a coronha rente ao peito/ombro; as mãos saem dos
    // pontos de pegada do próprio desenho da arma
    // (drawWeapon), então nunca flutuam nem descolam no
    // coice. Com o escudo ligado, a mão de apoio sai do
    // guarda-mão e vai pra frente fazendo a parede, e a
    // arma continua agarrada na outra mão.
    if (cfg) {
      const spriteImg = CHARACTER_SPRITES[p.character]?.[view];
      const parts = spriteImg ? spriteParts(p.character, view, spriteImg) : null;
      if (parts) {
        const sprite = parts.body;
        const spriteH = cfg.h;
        const spriteW = (spriteH * sprite.width) / sprite.height;
        type Pt = { x: number; y: number };
        const sGun = aimLocal;
        const gunDir = { x: Math.cos(sGun), y: Math.sin(sGun) };
        const gunFlip = gunDir.x < 0 ? -1 : 1;
        // lado direito de quem mira (ombro da arma)
        const side = { x: -gunDir.y, y: gunDir.x };
        const gunPerp = { x: side.x * gunFlip, y: side.y * gunFlip };
        // peito onde a arma fica colada e desvio do eixo
        // dela pro ombro de quem mira quando aponta pra
        // cima/baixo (cano passando do lado da cabeça, sem
        // atravessar o rosto nem ficar longe do corpo)
        const chest: Pt = { x: 0, y: cfg.chestY };
        const weaponScale = cfg.weaponScale;
        // DE COSTAS (b20270101-37, dono vendo a prévia da
        // -36: "só aqui que tá bugado", e o Cão igual): a
        // arma sai do meio das costas/cabeça e vai pro
        // ombro de verdade — eixo bem mais pro lado, na
        // altura da borda da cabeça, coronha apoiada no
        // ombro (recuo menor, cano subindo ao lado da
        // cabeça sem cobrir ela). Braços e arma são
        // desenhados ATRÁS do sprite (ver ordem lá embaixo):
        // de costas a arma e os braços estão na frente do
        // corpo, então o corpo tampa o meio deles e só
        // aparecem as pontinhas dos antebraços e as
        // mãozinhas agarrando dos lados — nada de arma
        // pintada por
        // cima da nuca nem braço cruzando as costas.
        // mirando pra esquerda de costas, a arma cruza na
        // frente do rosto e some atrás da cabeça: o eixo
        // afasta mais do ombro nesse ângulo pra pontinha do
        // cano aparecer por cima da cabeça, sem voltar a
        // pintar a arma por cima da nuca
        const leftAim = backView
          ? Math.min(1, Math.max(0, -gunDir.x / 0.6))
          : 0;
        const leftBoost = 1 + 0.5 * leftAim;
        const axisOff =
          (backView ? cfg.axisBack : cfg.axisFront) * leftBoost;
        const stockPull = backView ? 2.5 : 7;
        const stock: Pt = {
          x:
            chest.x +
            side.x * axisOff * Math.abs(gunDir.y) -
            gunDir.x * stockPull,
          y:
            chest.y +
            side.y * axisOff * Math.abs(gunDir.y) -
            gunDir.y * stockPull,
        };
        const weaponX = stock.x - gunDir.x * recoil * weaponScale;
        const weaponY = stock.y - gunDir.y * recoil * weaponScale;
        // ponto da arma (coordenada do desenho dela em
        // drawWeapon) trazido pro corpo: é daqui que as
        // mãos saem, encostadas no cabo e no guarda-mão
        const onGun = (lx: number, ly: number): Pt => ({
          x: weaponX + gunDir.x * lx * weaponScale + gunPerp.x * ly * weaponScale,
          y: weaponY + gunDir.y * lx * weaponScale + gunPerp.y * ly * weaponScale,
        });
        const gripHand = onGun(7, 4.2);
        const supportHand = onGun(19, 2.2);
        const shieldPose = p.shieldOn && !p.dead;
        const shieldRaw = p.shieldAngle + (flipFrame ? Math.PI : 0);
        const shieldLocal = Math.atan2(
          Math.sin(shieldRaw),
          Math.cos(shieldRaw),
        );
        // mão do escudo na frente do corpo, na direção da
        // parede, palma aberta fazendo o escudo; a arma
        // continua na outra mão, apontando pra mira. De
        // costas a palma sobe ao lado da cabeça (a parede
        // tá na frente dele), sem ficar pintada na nuca
        const shieldHand: Pt = backView
          ? {
              x: (side.x >= 0 ? 1 : -1) * cfg.shieldX,
              y: chest.y - 13,
            }
          : {
              x: Math.cos(shieldLocal) * 19 - side.x * 4,
              y: chest.y + 3 + Math.sin(shieldLocal) * 17 - side.y * 4,
            };
        const supportTarget = shieldPose ? shieldHand : supportHand;
        // ombros no tronco: de frente/costas um de cada
        // lado (o do cabo é o do lado da arma); de lado o
        // do cabo atrás e o de apoio na frente do peito
        const shoulderY = cfg.shoulderY;
        const shoulderX = cfg.shoulderX;
        const gripSide = side.x >= 0 ? 1 : -1;
        const gripShoulder: Pt = sideView
          ? { x: -facing * 6, y: shoulderY }
          : { x: gripSide * shoulderX, y: shoulderY };
        const supportShoulder: Pt = sideView
          ? { x: -facing * 1, y: shoulderY + 1 }
          : { x: -gripSide * shoulderX, y: shoulderY };
        // cotovelo dobrado: meio do caminho ombro->mão
        // empurrado pra fora e pra baixo, balançando de
        // leve com o passo — braço dobrado de verdade,
        // nunca reto pra baixo nem reto igual um pau
        const elbowOf = (
          shoulder: Pt,
          handPt: Pt,
          outSign: number,
          swayPhase: number,
        ): Pt => ({
          x:
            (shoulder.x + handPt.x) / 2 +
            outSign * 4.2 +
            Math.sin(phase + swayPhase) * 1.2 * blend,
          y:
            Math.max(
              (shoulder.y + handPt.y) / 2 + 3,
              shoulder.y + 4.5,
            ) +
            Math.cos(phase + swayPhase) * 1.1 * blend,
        });
        // de costas os braços vão pra FRENTE, longe da
        // câmera (dono: "braços virados pra lá, não
        // aparecendo dobrados pra câmera; só pontinhas/
        // mãos do lado"): os cotovelos ficam recolhidos
        // atrás do tronco e só as pontinhas dos
        // antebraços e as mãozinhas aparecem dos lados,
        // agarrando a arma apoiada no ombro
        const gripElbow = backView
          ? {
              // mirando pra esquerda o cotovelo do cabo
              // recolhe pra trás do tronco, sem antebraço
              // pendurado do lado do corpo
              x:
                gripSide * (shoulderX - 1 - 6 * leftAim) +
                Math.sin(phase) * 1.1 * blend,
              y: shoulderY + 6.5 - 2 * leftAim + Math.cos(phase) * 1 * blend,
            }
          : elbowOf(
              gripShoulder,
              gripHand,
              sideView ? -facing : gripSide,
              0,
            );
        const supportElbow = backView
          ? {
              x:
                -gripSide * (shoulderX - 1) +
                Math.sin(phase + Math.PI) * 1.1 * blend,
              y: shoulderY + 5.5 + Math.cos(phase + Math.PI) * 1 * blend,
            }
          : elbowOf(
              supportShoulder,
              supportTarget,
              sideView ? -facing * 0.25 : -gripSide,
              Math.PI,
            );
        // cores: braço de apoio um tom mais escuro (é o de
        // trás), manga amarela e antebraço de pele no
        // Bebê, patinha branca no Cão
        const sleeveNear = cfg.sleeveNear;
        const sleeveFar = cfg.sleeveFar;
        const foreNear = cfg.foreNear;
        const foreFar = cfg.foreFar;
        const handColor = cfg.handNear;
        const handFar = cfg.handFar;

        ctx.save();
        ctx.translate(
          p.x + Math.cos(p.hitAngle) * knock,
          p.y + Math.sin(p.hitAngle) * knock,
        );
        if (flipFrame) ctx.rotate(Math.PI);
        // pulinho do passo + inclinaçãozinha da corrida
        ctx.translate(0, -bob * 0.45 - Math.abs(Math.sin(phase)) * 2.2 * blend + 4);
        ctx.rotate(
          clamp(vxLocal / 440, -1, 1) * 0.07 * blend +
            Math.sin(phase) * 0.04 * blend,
        );
        // corpo, perninhas, braços e arma crescem juntos
        // na mesma proporção (b20270101-44: sprite maior
        // pra aparecer de verdade na arena — ver
        // SPRITE_MATCH_SCALE)
        ctx.scale(SPRITE_MATCH_SCALE, SPRITE_MATCH_SCALE);

        // braço inteiro dobrado: braço de cima do ombro
        // até o cotovelo (manga), antebraço do cotovelo
        // até a mão na arma/escudo, com contorno fino só
        // pra separar do corpo
        const armSeg = (a: Pt, b: Pt, color: string, width: number) => {
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          for (const [c, w] of [
            [ink, width + 1.2],
            [color, width],
          ] as [string, number][]) {
            ctx.strokeStyle = c;
            ctx.lineWidth = w;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        };
        const bentArm = (
          shoulder: Pt,
          elbow: Pt,
          handPt: Pt,
          sleeve: string,
          fore: string,
        ) => {
          // bracinho fininho, proporcional ao corpinho
          // (b20270101-36, dono: "só os braços que está
          // muito grande, tá estranho")
          armSeg(shoulder, elbow, sleeve, cfg.armNear);
          armSeg(elbow, handPt, fore, cfg.armFar);
        };

        const drawSprite = () => {
          ctx.save();
          // contorno escuro atrás do corpo (b20270101-44):
          // personagem clarinho (Alien/Cão de costas) sumia
          // no chão claro da arena; a sombra projetada do
          // próprio desenho separa ele do piso em qualquer
          // arena, sem mudar a arte aprovada
          ctx.shadowColor = "rgba(2,6,23,.7)";
          ctx.shadowBlur = 5;
          // sprite de lado olha pra esquerda: espelha quando
          // ele corre/mira pra direita
          if (sideView && facing > 0) ctx.scale(-1, 1);
          ctx.drawImage(sprite, -spriteW / 2, 26 - spriteH, spriteW, spriteH);
          ctx.restore();
        };
        // PÉ ANDANDO (b20270101-38, dono: "só faltou o pé
        // andando"): as perninhas recortadas do desenho
        // alternam ao correr atrás do corpo — de frente/
        // costas um pé apoia embaixo empurrando o chão e o
        // outro levanta cruzando pra dentro mostrando a
        // sola; de lado as duas abrem pra frente e pra
        // trás, a de trás um tom mais escura. A fase vem
        // da distância andada (runPhase), então o passo
        // acompanha o deslocamento: correndo devagar o pé
        // anda devagar, em velocidade cheia anda rápido,
        // sem deslizar igual estátua. Parado (blend 0) as
        // pernas ficam exatamente no lugar do desenho.
        const drawLegs = () => {
          const cutY =
            26 - spriteH + (SPRITE_LEG_CUT_Y / 100) * spriteH;
          type LegPose = {
            img: HTMLCanvasElement;
            region: SpriteLegRegion;
            px: number;
            dx: number;
            dy: number;
            rot: number;
            scale: number;
            alpha: number;
            lift: number;
          };
          const poses: LegPose[] = [];
          const addPose = (
            img: HTMLCanvasElement,
            region: SpriteLegRegion,
            dx: number,
            dy: number,
            rot: number,
            scale: number,
            alpha: number,
            lift: number,
          ) => {
            poses.push({
              img,
              region,
              px: -spriteW / 2 + (region.px / 100) * spriteW,
              dx,
              dy,
              rot,
              scale,
              alpha,
              lift,
            });
          };
          if (sideView) {
            const region = parts.regions[0];
            const nearLeg = parts.legs[0];
            if (region && nearLeg) {
              // sprite de lado olha pra esquerda: frente é
              // -x. O pé levanta enquanto balança pra frente
              // e apoia voltando pra trás empurrando o chão
              if (parts.farLeg && blend > 0.02) {
                const farPhase = phase + Math.PI;
                const farSwing = Math.sin(farPhase) * blend;
                const farLift = Math.max(0, Math.cos(farPhase)) * blend;
                addPose(
                  parts.farLeg,
                  region,
                  -farSwing * 6.5 + 2.2 * blend,
                  -farLift * 5.2,
                  farSwing * 0.5,
                  0.94,
                  blend,
                  farLift,
                );
              }
              const swingSide = Math.sin(phase) * blend;
              const liftSide = Math.max(0, Math.cos(phase)) * blend;
              addPose(
                nearLeg,
                region,
                -swingSide * 6.5,
                -liftSide * 5.5,
                swingSide * 0.55,
                1,
                1,
                liftSide,
              );
            }
          } else {
            parts.regions.forEach((region, i) => {
              const img = parts.legs[i];
              if (!img) return;
              const sign = i === 0 ? -1 : 1;
              const legPhase = phase + (i === 0 ? 0 : Math.PI);
              const lift = Math.max(0, Math.cos(legPhase)) * blend;
              const push = Math.max(0, -Math.cos(legPhase)) * blend;
              addPose(
                img,
                region,
                -sign * lift * 2.4 + sign * push * 0.7,
                -lift * 6.4 + push * 1.1,
                sign * lift * 0.16 - sign * push * 0.05,
                // de costas o pé levantado tá atrás dele,
                // mais perto de quem vê: um tiquinho maior;
                // de frente tá longe: um tiquinho menor
                backView ? 1 + lift * 0.07 : 1 - lift * 0.09,
                1,
                lift,
              );
            });
            // pé levantado atrás do pé de apoio
            poses.sort((a, b) => b.lift - a.lift);
          }
          for (const pose of poses) {
            ctx.save();
            if (sideView && facing > 0) ctx.scale(-1, 1);
            ctx.globalAlpha = pose.alpha;
            ctx.translate(pose.px + pose.dx, cutY + pose.dy);
            ctx.rotate(pose.rot);
            ctx.scale(pose.scale, pose.scale);
            // perninha recortada (b20270101-41): desenha só
            // o recorte dela, no lugar exato que ela ocupava
            // no sprite inteiro
            const cropX =
              -spriteW / 2 + (pose.region.x0 / 100) * spriteW - pose.px;
            const cropY =
              26 - spriteH + (SPRITE_LEG_TOP_Y / 100) * spriteH - cutY;
            const cropW = ((pose.region.x1 - pose.region.x0) / 100) * spriteW;
            const cropH = ((100 - SPRITE_LEG_TOP_Y) / 100) * spriteH;
            ctx.drawImage(pose.img, cropX, cropY, cropW, cropH);
            ctx.restore();
          }
          ctx.globalAlpha = 1;
          // sola do pé levantado de frente/costas: sapatinho
          // claro do Bebê, almofadinha rosa do Cão
          if (!sideView && blend > 0.02) {
            parts.regions.forEach((region, i) => {
              const legPhase = phase + (i === 0 ? 0 : Math.PI);
              const lift = Math.max(0, Math.cos(legPhase)) * blend;
              if (lift <= 0.35) return;
              const sign = i === 0 ? -1 : 1;
              const footX =
                -spriteW / 2 +
                (region.px / 100) * spriteW -
                sign * lift * 2.4;
              const footY = 26 - lift * 6.4 - 1.4;
              ctx.save();
              ctx.globalAlpha = Math.min(1, lift * 1.4);
              ctx.fillStyle = cfg.sole;
              ctx.strokeStyle = cfg.soleEdge;
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.ellipse(
                footX,
                footY,
                dog ? 3.4 : 4.4,
                dog ? 2.2 : 2,
                sign * 0.15,
                0,
                Math.PI * 2,
              );
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            });
          }
        };
        // os dois braços dobrados na frente do corpo,
        // agarrando a arma (o de apoio atrás do do cabo)
        const drawArms = () => {
          bentArm(
            supportShoulder,
            supportElbow,
            supportTarget,
            sleeveFar,
            foreFar,
          );
          bentArm(gripShoulder, gripElbow, gripHand, sleeveNear, foreNear);
        };
        // arma colada no peito, apontando pra mira, por
        // cima dos antebraços (o pulso some atrás dela).
        // Sem a cápsula branca de antes, que fazia a arma
        // parecer um pau solto: só um fio de luz fino pra
        // arma preta não sumir no corpo/sombra
        const drawGun = () => {
          ctx.save();
          ctx.translate(weaponX, weaponY);
          ctx.rotate(sGun);
          if (gunDir.x < 0) ctx.scale(1, -1);
          ctx.scale(weaponScale, weaponScale);
          ctx.shadowColor = "rgba(226,232,240,.85)";
          ctx.shadowBlur = this.shadowBlurFor(3);
          // coice já aplicado na origem (weaponX/weaponY),
          // pra arma e mãos recuarem juntas sem descolar
          this.drawWeapon(
            p,
            master,
            diamond,
            master ? "#facc15" : "#38bdf8",
            0,
            this.perfTier < 2,
          );
          ctx.restore();
        };

        // mão agarrando de verdade: palma por baixo da
        // arma e os quatro dedos enrolados por cima dela,
        // atravessando a largura da arma com a pontinha do
        // outro lado, mais o polegar do lado de cá — é o
        // que mostra que tá segurando, sem mão flutuando
        // do lado da arma
        const grippingHand = (pt: Pt, color: string) => {
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(sGun);
          if (gunDir.x < 0) ctx.scale(1, -1);
          // de costas a mãozinha é ainda menor, só a pontinha
          // dela agarrando ao lado do corpo/cabeça
          if (backView) ctx.scale(0.85, 0.85);
          ctx.fillStyle = color;
          ctx.strokeStyle = ink;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.ellipse(0, 0.8, 3.3, 2.4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          for (const fo of [-2.25, -0.75, 0.75, 2.25]) {
            ctx.beginPath();
            ctx.ellipse(fo, -1.7, 0.9, 2.05, 0.18, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.ellipse(3.2, 1.1, 1.55, 1, 0.55, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        };
        const drawHands = () => {
          grippingHand(gripHand, handColor);
          if (!shieldPose) grippingHand(supportHand, handFar);
        };
        // ordem do desenho: as perninhas andando atrás do
        // corpo (o quadril fica tampado por ele), de
        // frente/lado o corpo vem primeiro e braços/arma/
        // mãos por cima, como sempre. DE COSTAS inverte:
        // braços, arma e mãos atrás do sprite, porque estão
        // na frente do corpo dele — o corpo tampa o meio e
        // só aparecem as pontinhas dos antebraços saindo de
        // trás do tronco, as mãozinhas agarrando e o cano
        // ao lado da cabeça. A palma do escudo e o clarão
        // do tiro continuam por cima, na frente dele.
        drawLegs();
        if (backView) {
          drawArms();
          drawGun();
          drawHands();
          drawSprite();
        } else {
          drawSprite();
          drawArms();
          drawGun();
          drawHands();
        }

        // mão do escudo: palma aberta virada pra parede,
        // dedinhos espalhados e o brilho azul saindo da
        // palma em direção ao escudo, pulsando
        if (shieldPose) {
          const pulse = 0.75 + 0.25 * Math.sin(this.time * 6 + p.slot * 2);
          ctx.save();
          ctx.translate(shieldHand.x, shieldHand.y);
          ctx.rotate(shieldLocal);
          ctx.lineCap = "round";
          ctx.strokeStyle = `rgba(125,211,252,${0.55 * pulse})`;
          ctx.lineWidth = 2.1;
          for (const spread of [-0.42, -0.14, 0.14, 0.42]) {
            ctx.beginPath();
            ctx.moveTo(3.5, spread * 6);
            ctx.lineTo(11 + pulse * 3, spread * 13);
            ctx.stroke();
          }
          ctx.strokeStyle = `rgba(224,242,254,${0.8 * pulse})`;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(3.5, 0);
          ctx.lineTo(12.5 + pulse * 3, 0);
          ctx.stroke();
          ctx.fillStyle = handFar;
          ctx.strokeStyle = ink;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.ellipse(-0.6, 0, 2.7, 2.4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          for (const spread of [-0.62, -0.24, 0.14, 0.52]) {
            ctx.beginPath();
            ctx.ellipse(
              2.2,
              spread * 4.6,
              1.6,
              0.8,
              spread * 0.8,
              0,
              Math.PI * 2,
            );
            ctx.fill();
            ctx.stroke();
          }
          ctx.fillStyle = `rgba(56,189,248,${0.85 * pulse})`;
          ctx.beginPath();
          ctx.arc(0.2, 0, 1.9, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#f0f9ff";
          ctx.beginPath();
          ctx.arc(0.2, 0, 0.9, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // clarão do tiro na ponta da arma
        if (flash > 0) {
          ctx.save();
          ctx.translate(weaponX, weaponY);
          ctx.rotate(sGun);
          ctx.globalAlpha = flash;
          ctx.fillStyle = "#fde68a";
          ctx.beginPath();
          ctx.ellipse(40 * weaponScale, 0, 9, 4.5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          ctx.globalAlpha = 1;
        }
        ctx.restore();
        return;
      }
    }

    ctx.save();
    ctx.translate(
      p.x + Math.cos(p.hitAngle) * knock,
      p.y + Math.sin(p.hitAngle) * knock,
    );
    if (flipFrame) ctx.rotate(Math.PI);
    ctx.translate(0, -bob * 0.45 + 4);
    ctx.rotate(
      clamp(vxLocal / 440, -1, 1) * 0.07 * blend +
        Math.sin(phase) * 0.035 * blend,
    );
    // Bebê menor que os outros dois, como o dono pediu
    // (a cabeça oval enorme dele compensa no desenho);
    // b20270101-41: todos ~20% menores na partida, igual
    // ao sprite
    // desenho reserva no MESMO tamanho do sprite maior
    // (b20270101-44): enquanto o sprite carrega/decodifica
    // o personagem já aparece grande, e não pula de
    // tamanho quando o desenho assume
    const K = cfg
      ? SPRITE_MATCH_SCALE
      : (human ? 0.9 : 0.92) * CHARACTER_MATCH_SCALE;
    // câmera de cima de verdade (b20270101-31): o corpo
    // encurta no eixo vertical e abre um tiquinho no
    // horizontal — topo da cabeça predominando, tronco e
    // pernas encurtados embaixo dela, igual à referência
    // correndo pra cima, em vez de personagem em pé de
    // frente/costas colado na arena
    ctx.scale(K * 1.06, K * 0.84);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const limb = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      color: string,
      width: number,
    ) => {
      for (const [c, w] of [
        [ink, width + 2.6],
        [color, width],
      ] as [string, number][]) {
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.quadraticCurveTo(x1, y1, x2, y2);
        ctx.stroke();
      }
    };
    const blob = (
      x: number,
      y: number,
      rx: number,
      ry: number,
      fill: string,
      rot = 0,
    ) => {
      ctx.fillStyle = fill;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    };
    // mão com dedos segurando a arma: palma alongada no cabo
    // e quatro dedinhos enrolados por cima + polegar do lado.
    // Nada de bolinha na ponta do braço
    const hand = (
      x: number,
      y: number,
      angle: number,
      skin: string,
      flip = false,
      scale = 1,
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      if (flip) ctx.scale(1, -1);
      ctx.scale(scale, scale);
      ctx.fillStyle = skin;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.8;
      this.roundRect(-5, -3, 10, 6.4, 3);
      ctx.fill();
      ctx.stroke();
      for (const fo of [-3.1, -1.05, 1.05, 3.1]) {
        ctx.beginPath();
        ctx.ellipse(fo, -3.7, 1.35, 2.6, 0.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(5.6, 2.2, 2.6, 1.7, 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    // patinha do Cão alongada, com os dedinhos marcados
    const paw = (x: number, y: number, angle: number, flip = false) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      if (flip) ctx.scale(1, -1);
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.2;
      this.roundRect(-4, -2.6, 8, 5.2, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 1;
      for (const fo of [-1.8, 0.1, 2]) {
        ctx.beginPath();
        ctx.moveTo(fo, -2.5);
        ctx.quadraticCurveTo(fo + 0.55, -0.7, fo, 1.1);
        ctx.stroke();
      }
      ctx.restore();
    };
    // humano: manga comprida do moletom preto até o pulso
    // (um tom acima do tronco pra separar do corpo); a mão
    // continua pele — `forearm` é a cor da mão dele
    const sleeve = cfg ? cfg.sleeveNear : "#262a34";
    const sleeveFar = cfg ? cfg.sleeveFar : "#1b1e26";
    const forearm = cfg ? cfg.foreNear : "#e0a878";
    const forearmFar = cfg ? cfg.foreFar : "#1b1e26";

    // Pose da arma colada no peito (b20270101-35), igual
    // à do sprite do Bebê/Cão: os dois braços dobrados
    // pra frente agarrando a arma — ombro no tronco,
    // cotovelo dobrado pra fora, uma mão no cabo e a
    // outra embaixo do guarda-mão. Nenhum braço solto pra
    // baixo em frente/lado/costas. Coordenadas no espaço
    // espelhado pelo `facing` logo abaixo (frente = +x).
    // Com o escudo ligado, a mão de apoio sai do
    // guarda-mão e vai pra frente fazendo a parede, e a
    // arma continua agarrada na outra mão.
    type Pt = { x: number; y: number };
    const gdF = { x: Math.cos(gunAngleF), y: Math.sin(gunAngleF) };
    const sideF = { x: -gdF.y, y: gdF.x };
    const perpF = {
      x: sideF.x * (gdF.x < 0 ? -1 : 1),
      y: sideF.y * (gdF.x < 0 ? -1 : 1),
    };
    const chestF: Pt = cfg ? { x: 0, y: cfg.chestY } : { x: 0, y: 0 };
    const weaponScaleF = cfg ? cfg.weaponScale : 0.85;
    // de costas, Bebê/Cão com a arma no ombro igual ao
    // sprite (b20270101-37); o Soldado Humano não muda
    const backPoseF = backView && !human;
    const axisOffF =
      (backPoseF ? (cfg ? cfg.axisBack : 14.5) : cfg ? cfg.axisFront : 6) *
      (backPoseF
        ? 1 + 0.5 * Math.min(1, Math.max(0, -gdF.x / 0.6))
        : 1);
    const stockPullF = backPoseF ? 2.5 : 7;
    const stockF: Pt = {
      x: chestF.x + sideF.x * axisOffF * Math.abs(gdF.y) - gdF.x * stockPullF,
      y: chestF.y + sideF.y * axisOffF * Math.abs(gdF.y) - gdF.y * stockPullF,
    };
    const weaponXF = stockF.x - gdF.x * recoil * weaponScaleF;
    const weaponYF = stockF.y - gdF.y * recoil * weaponScaleF;
    const onGunF = (lx: number, ly: number): Pt => ({
      x: weaponXF + gdF.x * lx * weaponScaleF + perpF.x * ly * weaponScaleF,
      y: weaponYF + gdF.y * lx * weaponScaleF + perpF.y * ly * weaponScaleF,
    });
    const gripHandF = onGunF(7, 4.2);
    const supportHandF = onGunF(19, 2.2);
    const shieldPose = p.shieldOn && !p.dead;
    const shieldRawH = p.shieldAngle + (flipFrame ? Math.PI : 0);
    const shieldLocal = Math.atan2(Math.sin(shieldRawH), Math.cos(shieldRawH));
    const shieldLocalF =
      facing > 0 ? shieldLocal : Math.PI - shieldLocal;
    const shieldHandF: Pt = backPoseF
      ? { x: (sideF.x >= 0 ? 1 : -1) * (cfg ? cfg.shieldX : 19.5), y: chestF.y - 13 }
      : {
          x: Math.cos(shieldLocalF) * 20 - sideF.x * 4,
          y: chestF.y + 3 + Math.sin(shieldLocalF) * 18 - sideF.y * 4,
        };
    const supportTargetF = shieldPose ? shieldHandF : supportHandF;
    const shoulderYF = cfg ? cfg.shoulderY : -2;
    const shoulderXF = cfg ? cfg.shoulderX : 13;
    const gripSideF = sideF.x >= 0 ? 1 : -1;
    const gripShoulderF: Pt = sideView
      ? { x: -6, y: shoulderYF }
      : { x: gripSideF * shoulderXF, y: shoulderYF };
    const supportShoulderF: Pt = sideView
      ? { x: -1, y: shoulderYF + 1 }
      : { x: -gripSideF * shoulderXF, y: shoulderYF };
    const elbowOfF = (
      shoulder: Pt,
      handPt: Pt,
      outSign: number,
      swayPhase: number,
    ): Pt => ({
      x:
        (shoulder.x + handPt.x) / 2 +
        outSign * (human ? 6.5 : 4.2) +
        Math.sin(phase + swayPhase) * 1.2 * blend,
      y:
        Math.max(
          (shoulder.y + handPt.y) / 2 + (human ? 4.5 : 3),
          shoulder.y + (human ? 6 : 4.5),
        ) +
        Math.cos(phase + swayPhase) * 1.1 * blend,
    });
    const gripElbowF = backPoseF
      ? {
          x:
            gripSideF *
              (shoulderXF -
                1 -
                6 *
                  (backPoseF
                    ? Math.min(1, Math.max(0, -gdF.x / 0.6))
                    : 0)) +
            Math.sin(phase) * 1.1 * blend,
          y:
            shoulderYF +
            6.5 -
            2 * (backPoseF ? Math.min(1, Math.max(0, -gdF.x / 0.6)) : 0) +
            Math.cos(phase) * 1 * blend,
        }
      : elbowOfF(gripShoulderF, gripHandF, sideView ? -1 : gripSideF, 0);
    const supportElbowF = backPoseF
      ? {
          x:
            -gripSideF * (shoulderXF - 1) +
            Math.sin(phase + Math.PI) * 1.1 * blend,
          y: shoulderYF + 5.5 + Math.cos(phase + Math.PI) * 1 * blend,
        }
      : elbowOfF(
          supportShoulderF,
          supportTargetF,
          sideView ? -0.25 : -gripSideF,
          Math.PI,
        );
    // braço inteiro dobrado: manga do ombro até o
    // cotovelo, antebraço do cotovelo até a mão na arma
    // (humano de manga comprida: antebraço é moletom, só
    // a mão é pele; Bebê de manga curta mostra o braço)
    const bentArmF = (
      shoulder: Pt,
      elbow: Pt,
      handPt: Pt,
      sleeveColor: string,
      foreColor: string,
    ) => {
      limb(
        shoulder.x,
        shoulder.y,
        (shoulder.x + elbow.x) / 2,
        (shoulder.y + elbow.y) / 2,
        elbow.x,
        elbow.y,
        sleeveColor,
        human ? 6.6 : 3.9,
      );
      limb(
        elbow.x,
        elbow.y,
        (elbow.x + handPt.x) / 2,
        (elbow.y + handPt.y) / 2,
        handPt.x,
        handPt.y,
        human ? sleeveColor : foreColor,
        human ? 5.4 : 3.2,
      );
    };

    ctx.save();
    ctx.scale(facing, 1);

    // rabinho do Cão saindo embaixo do corpo estreito, entre
    // as patinhas, balançando com a corrida
    if (dog) {
      const wag = Math.sin(this.time * 9 + p.slot * 2.2) * 2.4 * (1 - blend) + swing * 4;
      if (sideView) limb(-12, 14, -19, 13, -21, 6 + wag * 0.5, "#ffffff", 3.6);
      else limb(-2, 18, -6, 25, -8 + wag * 0.6, 31, "#ffffff", 3.6);
    }
    // pernas curtinhas e UM pé alternando embaixo, perto do
    // centro, igual à referência: o pé de apoio fica embaixo
    // do corpo e o outro levanta cruzando o meio, mostrando
    // a sola. De lado o passinho abre na direção da corrida.
    // Soldado Humano (b20270101-38, "só faltou o pé
    // andando" nos três): passo de lado um pouco mais
    // aberto e pé levantando mais alto, pra corrida dele
    // aparecer igual à do Bebê/Cão sem mudar o desenho
    // que o dono achou certinho
    for (const side of [-1, 1]) {
      const sPhase = side < 0 ? phase : phase + Math.PI;
      const lift = Math.max(0, Math.cos(sPhase)) * blend;
      const footX = sideView
        ? Math.sin(sPhase) * 12 * blend + side * 2.5
        : // Bebê: perninhas da calça azul larga mais
          // afastadas, sapatinhos claros dos lados do corpo
          side * (bebe ? 10.5 : 7) - side * lift * (bebe ? 4 : 5.5);
      const footY = 34 - lift * 9;
      limb(
        sideView ? side * 3 : side * 6,
        17,
        sideView ? footX * 0.55 : side * 7.5 - side * lift * 2,
        25 - lift * 3,
        footX,
        footY - 3,
        dog
          ? side < 0
            ? "#dde5ef"
            : "#ffffff"
          : coragem
            ? side < 0
              ? "#d67fc2"
              : "#e79ad7"
              : bebe
                ? side < 0
                  ? "#1d4fa3"
                  : "#2563c9"
                : side < 0
                  ? "#101216"
                  : "#1a1d24",
        // calça azul larga do Bebê: perna mais grossa
        dog ? 6.4 : bebe ? 9.5 : 7.4,
      );
      if (coragem) {
        // pezinho rosa do Coragem (b20270101-47): nada de
        // tênis branco solto embaixo da bola rosa
        blob(footX, footY, 5.4, 6.6, "#e79ad7", side * 0.08);
        ctx.strokeStyle = "rgba(26,26,26,.45)";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(footX - 2.2, footY + 3.8);
        ctx.lineTo(footX - 2.2, footY + 5.6);
        ctx.moveTo(footX + 2, footY + 3.8);
        ctx.lineTo(footX + 2, footY + 5.6);
        ctx.stroke();
      } else if (dog) {
        // patinha alongada pra baixo; levantada mostra a
        // solinha com a almofadinha rosa
        blob(footX, footY, 5.2, 7.4, "#ffffff", side * 0.1);
        if (lift > 0.3) {
          ctx.fillStyle = "rgba(244,114,182,.5)";
          ctx.beginPath();
          ctx.ellipse(footX, footY + 1.5, 2.6, 3.2, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = "rgba(26,26,26,.45)";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(footX - 2.4, footY + 4.6);
        ctx.lineTo(footX - 2.4, footY + 6.4);
        ctx.moveTo(footX + 2.2, footY + 4.6);
        ctx.lineTo(footX + 2.2, footY + 6.4);
        ctx.stroke();
      } else {
        // tênis alongado pra baixo (de lado, pra frente),
        // com a sola clara aparecendo no pé levantado.
        // Humano: tênis branco/preto da referência — corpo
        // branco, biqueira e faixa da sola pretas
        // Bebê: sapatinhos claros (azul bem clarinho) da
        // referência, com a sola azul
        const shoe = bebe ? "#dbeafe" : "#f8fafc";
        const shoeTrim = bebe ? "#7db3e8" : "#14161c";
        if (sideView) {
          blob(footX + 2.5, footY, 8, 4.4, shoe);
          if (human) {
            // biqueira preta na frente do tênis
            ctx.fillStyle = shoeTrim;
            ctx.beginPath();
            ctx.ellipse(footX + 8, footY - 0.4, 3, 3.6, 0, -Math.PI / 2, Math.PI / 2);
            ctx.closePath();
            ctx.fill();
          }
          ctx.strokeStyle = human ? shoeTrim : "#f8fafc";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(footX - 4.5, footY + 3);
          ctx.lineTo(footX + 9.5, footY + 3);
          ctx.stroke();
        } else {
          blob(footX, footY, bebe ? 6.6 : 5.6, bebe ? 8.4 : 7.8, lift > 0.3 ? "#f8fafc" : shoe, side * 0.08);
          if (human && lift <= 0.3) {
            // biqueira preta na ponta do tênis branco
            ctx.fillStyle = shoeTrim;
            ctx.beginPath();
            ctx.ellipse(footX, footY + 5.6, 4.4, 2.6, 0, 0, Math.PI);
            ctx.closePath();
            ctx.fill();
          }
          ctx.strokeStyle = shoeTrim;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(footX - 4.6, footY + 5.4);
          ctx.quadraticCurveTo(footX, footY + 7.2, footX + 4.6, footY + 5.4);
          ctx.stroke();
        }
      }
    }

    // TRONCO estreito e encurtado: coleira/roupa no meio do
    // corpo, logo embaixo da cabeça, cintura embaixo
    // Bebê Stive (b20270101-31, referência do dono):
    // corpinho pequeno embaixo da cabeça oval enorme —
    // tronco bem mais estreito que a cabeça, camisa
    // amarela aparecendo nos ombros/mangas
    const torsoW = dog ? 15 : bebe ? 13.5 : 17;
    const torso = (fill: string) => {
      ctx.fillStyle = fill;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-torsoW, -7);
      ctx.quadraticCurveTo(0, -11, torsoW, -7);
      ctx.bezierCurveTo(torsoW + 1, 3, torsoW - 2, 14, torsoW - 5, 20);
      ctx.quadraticCurveTo(0, 23.5, -(torsoW - 5), 20);
      ctx.bezierCurveTo(-(torsoW - 2), 14, -(torsoW + 1), 3, -torsoW, -7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    };
    if (dog) {
      torso("#ffffff");
      // costas branquinhas vistas de cima: sombra suave de
      // um lado, sem desenho de frente
      ctx.fillStyle = "rgba(203,213,225,.45)";
      ctx.beginPath();
      ctx.ellipse(6, 10, 7, 10, -0.1, 0, Math.PI * 2);
      ctx.fill();
      // coleira vermelha grossa no meio do corpo
      ctx.fillStyle = "#c8102e";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.9;
      this.roundRect(-torsoW - 1, -8.5, (torsoW + 1) * 2, 7.5, 3);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.45)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-torsoW + 3, -6.4);
      ctx.quadraticCurveTo(0, -7.6, torsoW - 3, -6.4);
      ctx.stroke();
      if (!backView) {
        const medalX = sideView ? 9 : 0;
        ctx.fillStyle = "#ffd02b";
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(medalX, 4.5, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#e8a90c";
        ctx.beginPath();
        ctx.arc(medalX, 4.5, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (bebe) {
      torso("#f7c948");
      ctx.fillStyle = "rgba(255,236,170,.75)";
      ctx.beginPath();
      ctx.ellipse(0, -7, 11, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      // macacão vermelho no meio do corpo
      ctx.fillStyle = "#e02626";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.9;
      if (backView) {
        for (const [x0, x1] of [
          [-10, 5],
          [10, -5],
        ] as [number, number][]) {
          ctx.beginPath();
          ctx.moveTo(x0 - 3, -8);
          ctx.lineTo(x0 + 3, -8);
          ctx.lineTo(x1 + 3, 2);
          ctx.lineTo(x1 - 3, 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        this.roundRect(-11, 2, 22, 13, 4.5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#c81e1e";
        this.roundRect(-6, 5.5, 12, 7, 2.6);
        ctx.fill();
        ctx.stroke();
      } else {
        // peito do macacão vermelho com as duas alças e os
        // DOIS botões brancos da referência, camisa
        // amarela aparecendo dos lados e nos ombros
        this.roundRect(sideView ? -3 : -10, -1, sideView ? 16 : 20, 16, 4.5);
        ctx.fill();
        ctx.stroke();
        ctx.fillRect(sideView ? 6 : -10, -8.5, 6, 8);
        ctx.strokeRect(sideView ? 6 : -10, -8.5, 6, 8);
        if (!sideView) {
          ctx.fillRect(4, -8.5, 6, 8);
          ctx.strokeRect(4, -8.5, 6, 8);
        }
        ctx.fillStyle = "#ffffff";
        for (const bx of sideView ? [9] : [-7, 7]) {
          ctx.beginPath();
          ctx.arc(bx, 2.5, 3.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      // calça azul larga embaixo do macacão, mais larga
      // que o corpinho, igual à referência
      ctx.fillStyle = "#2563c9";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.9;
      this.roundRect(-13.5, 14.5, 27, 7.5, 3);
      ctx.fill();
      ctx.stroke();
    } else if (coragem) {
      // tronco reserva do Coragem (b20270101-47): barriga
      // rosa com as linhazinhas e a mancha preta do lado,
      // igual ao desenho — nunca um retângulo rosa liso
      torso("#e79ad7");
      ctx.fillStyle = "#14161c";
      ctx.beginPath();
      ctx.ellipse(sideView ? -11 : 13.5, 4, 4.6, 7.5, 0.1, 0, Math.PI * 2);
      ctx.fill();
      if (!backView) {
        ctx.strokeStyle = "rgba(26,26,26,.55)";
        ctx.lineWidth = 1.6;
        for (const ly of [6, 12]) {
          ctx.beginPath();
          ctx.moveTo(-9, ly);
          ctx.quadraticCurveTo(0, ly + 3, 9, ly);
          ctx.stroke();
        }
      }
    } else if (cfg) {
      // desenho reserva dos personagens novos enquanto o
      // sprite carrega: tronco nas cores deles
      torso(cfg.body);
    } else {
      // moletom preto com capuz da referência (sem logo):
      // tronco preto, capuz atrás do pescoço, cordões e
      // bolso canguru de frente, barra canelada embaixo.
      // Tons de cinza separam as peças pretas entre si
      torso("#171a20");
      // luz suave de cima no moletom, pra não virar mancha
      ctx.fillStyle = "rgba(255,255,255,.07)";
      ctx.beginPath();
      ctx.ellipse(0, 2, 12, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.9;
      if (backView) {
        // capuz caído nas costas, logo embaixo da cabeça
        ctx.fillStyle = "#23262f";
        ctx.beginPath();
        ctx.ellipse(0, -3, 12.5, 7.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#101216";
        ctx.beginPath();
        ctx.ellipse(0, -4.5, 8, 4.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,.28)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-9, 0.5);
        ctx.quadraticCurveTo(0, 3.4, 9, 0.5);
        ctx.stroke();
        // costura das costas do moletom
        ctx.strokeStyle = "rgba(255,255,255,.16)";
        ctx.beginPath();
        ctx.moveTo(0, 5);
        ctx.lineTo(0, 15);
        ctx.stroke();
      } else if (sideView) {
        // capuz amontoado atrás do pescoço, no perfil
        ctx.fillStyle = "#23262f";
        ctx.beginPath();
        ctx.ellipse(-11, -4, 7.5, 8, 0.25, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#101216";
        ctx.beginPath();
        ctx.ellipse(-12.5, -5.5, 4.2, 5, 0.25, 0, Math.PI * 2);
        ctx.fill();
        // cordão do capuz caindo no peito
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(6, -5);
        ctx.quadraticCurveTo(7.5, 0, 6.8, 4.5);
        ctx.stroke();
        ctx.fillStyle = "#cbd5e1";
        ctx.beginPath();
        ctx.arc(6.8, 5.6, 1.5, 0, Math.PI * 2);
        ctx.fill();
        // bolso canguru de perfil, na parte da frente
        ctx.fillStyle = "#1f222b";
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(1, 9);
        ctx.lineTo(13, 9);
        ctx.lineTo(12, 16.5);
        ctx.lineTo(2, 16.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // capuz amontoado atrás dos ombros
        ctx.fillStyle = "#23262f";
        for (const hs of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(hs * 12, -5.5, 6.5, 5.5, hs * 0.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        // gola do moletom embaixo do queixo
        ctx.fillStyle = "#101216";
        ctx.beginPath();
        ctx.ellipse(0, -6, 8.5, 4.6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // cordões brancos do capuz com ponteira
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 2.1;
        for (const cs of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(cs * 3.6, -4.5);
          ctx.quadraticCurveTo(cs * 4.6, 0.5, cs * 4.2, 5);
          ctx.stroke();
          ctx.fillStyle = "#e2e8f0";
          ctx.beginPath();
          ctx.arc(cs * 4.2, 6.2, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
        // bolso canguru
        ctx.fillStyle = "#1f222b";
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-10.5, 8.5);
        ctx.lineTo(10.5, 8.5);
        ctx.lineTo(8.5, 16.5);
        ctx.lineTo(-8.5, 16.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = "rgba(255,255,255,.2)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-10.5, 8.5);
        ctx.lineTo(-6.5, 12.5);
        ctx.moveTo(10.5, 8.5);
        ctx.lineTo(6.5, 12.5);
        ctx.stroke();
      }
      // barra canelada do moletom embaixo
      ctx.fillStyle = "#101216";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.8;
      this.roundRect(-12.5, 16, 25, 5.5, 2.6);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,.18)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (const rx of [-8, -4, 0, 4, 8]) {
        ctx.moveTo(rx, 17.2);
        ctx.lineTo(rx, 20.4);
      }
      ctx.stroke();
    }

    // CABEÇA no topo do corpo estreito: topo virado pra
    // câmera, rosto (quando aparece) na parte baixa dela
    ctx.save();
    ctx.translate(0, -headBob);
    if (dog) {
      if (sideView) {
        blob(-1, -24, 17, 14.5, "#ffffff");
        blob(-11, -22, 4, 7.5, "#e8eef7", 0.18);
        ctx.fillStyle = "rgba(241,245,249,.9)";
        ctx.beginPath();
        ctx.ellipse(-4, -34, 9, 3.8, -0.05, 0, Math.PI * 2);
        ctx.fill();
        // focinho curto na frente com o nariz preto grande
        blob(13, -17, 9, 6, "#f1f5f9");
        ctx.fillStyle = "#101216";
        ctx.beginPath();
        ctx.ellipse(20, -19, 5, 6.2, -0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,.85)";
        ctx.beginPath();
        ctx.ellipse(18.4, -22.4, 1.5, 2.1, -0.25, 0, Math.PI * 2);
        ctx.fill();
        // olho com pálpebra caída
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.ellipse(4, -23, 4.4, 5.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0.2, -26);
        ctx.quadraticCurveTo(4, -24.2, 7.8, -26);
        ctx.stroke();
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(5.2, -21.6, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(15, -11.5);
        ctx.quadraticCurveTo(10, -10, 5, -10.6);
        ctx.stroke();
      } else {
        for (const es of [-1, 1]) blob(es * 15, -24, 3.6, 7.5, "#eef2f8", -es * 0.12);
        blob(0, -24, 16, 15, "#ffffff");
        ctx.fillStyle = "rgba(241,245,249,.9)";
        ctx.beginPath();
        ctx.ellipse(0, -34, 9.5, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        if (backView) {
          // nuca branquinha vista de cima, sem rosto
          ctx.fillStyle = "rgba(203,213,225,.5)";
          ctx.beginPath();
          ctx.ellipse(0, -13, 10, 3.6, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(26,26,26,.35)";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-4.5, -37.5);
          ctx.quadraticCurveTo(-2.2, -35.2, 0, -37.5);
          ctx.quadraticCurveTo(2.2, -35.2, 4.5, -37.5);
          ctx.stroke();
        } else {
          for (const ex of [-5.5, 5.5]) {
            ctx.fillStyle = "#ffffff";
            ctx.strokeStyle = ink;
            ctx.lineWidth = 1.9;
            ctx.beginPath();
            ctx.ellipse(ex, -22.5, 4.2, 4.8, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(ex - 3.2, -25);
            ctx.quadraticCurveTo(ex, -23.4, ex + 3.2, -25);
            ctx.stroke();
            ctx.fillStyle = ink;
            ctx.beginPath();
            ctx.arc(ex, -21.2, 1.9, 0, Math.PI * 2);
            ctx.fill();
          }
          // focinho com o nariz preto grandão na parte
          // baixa da cabeça
          ctx.fillStyle = "#f1f5f9";
          ctx.beginPath();
          ctx.ellipse(0, -13.5, 9.5, 5.8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#101216";
          ctx.beginPath();
          ctx.ellipse(0, -14.8, 6.6, 5.4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "rgba(255,255,255,.85)";
          ctx.beginPath();
          ctx.ellipse(-2.1, -17.8, 1.7, 2.3, -0.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = ink;
          ctx.lineWidth = 1.9;
          ctx.beginPath();
          ctx.moveTo(-4, -8.6);
          ctx.quadraticCurveTo(0, -7.2, 4, -8.6);
          ctx.stroke();
        }
      }
    } else if (bebe) {
      // Bebê Stive redesenhado pela referência do dono
      // (b20270101-31): cabeça OVAL ENORME, bem mais larga
      // que o corpinho, orelhinhas nas pontas do oval,
      // fiozinhos de cabelo no topo, olhos grandes de
      // pálpebra caída e sobrancelha brava na parte baixa
      // da cabeça (câmera de cima: o topo da cabeça manda,
      // o rosto aparece embaixo). De costas, só o oval da
      // nuca com os fiozinhos, sem rosto.
      for (const ex of sideView ? [-24] : [-26.5, 26.5])
        blob(ex, -23, 3.4, 5.2, "#f7cfa5");
      blob(0, -25, 27, 16.5, "#f7cfa5");
      // brilho do topo da cabeça (luz de cima)
      ctx.fillStyle = "rgba(255,255,255,.38)";
      ctx.beginPath();
      ctx.ellipse(-6, -34, 15, 4.6, -0.05, 0, Math.PI * 2);
      ctx.fill();
      // sombrinha na parte baixa do oval, separando do corpo
      ctx.fillStyle = "rgba(217,164,110,.35)";
      ctx.beginPath();
      ctx.ellipse(0, -12.5, 18, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
      // fiozinhos de cabelo no topo do oval
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.9;
      ctx.lineCap = "round";
      for (const [hx, hy] of [
        [-16, -37.5], [-9, -40], [-2, -41.2], [5, -41], [12, -39.5], [18, -36.5],
      ] as [number, number][]) {
        ctx.beginPath();
        ctx.moveTo(hx, hy + 2.4);
        ctx.quadraticCurveTo(hx + 1.2, hy - 1.6, hx + 4.2, hy - 1.2);
        ctx.stroke();
      }
      if (backView) {
        // nuca: fiozinhos espalhados pelo oval, sem rosto
        for (const [hx, hy] of [
          [-18, -29], [-9, -25], [0, -27], [9, -24], [18, -29], [-13, -19], [13, -18],
        ] as [number, number][]) {
          ctx.beginPath();
          ctx.moveTo(hx, hy);
          ctx.quadraticCurveTo(hx + 2, hy - 3, hx + 5, hy - 2.2);
          ctx.stroke();
        }
      } else {
        // olhos grandes de pálpebra caída, olhando pro lado
        // da mira, igual à referência brava
        const eyeSpots: [number, number, number][] = sideView
          ? [[7, -19, 6.8], [18, -20, 6]]
          : [[-9.5, -19, 7.4], [9.5, -19, 7.4]];
        for (const [ex, ey, er] of eyeSpots) {
          ctx.fillStyle = "#ffffff";
          ctx.strokeStyle = ink;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(ex, ey, er, er * 0.84, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // pálpebra caída cobrindo a metade de cima do olho
          ctx.fillStyle = "#f7cfa5";
          ctx.beginPath();
          ctx.ellipse(ex, ey - er * 0.4, er, er * 0.58, 0, Math.PI, Math.PI * 2);
          ctx.closePath();
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(ex - er * 0.92, ey - er * 0.4);
          ctx.quadraticCurveTo(ex, ey - er * 0.08, ex + er * 0.92, ey - er * 0.4);
          ctx.stroke();
          ctx.fillStyle = ink;
          ctx.beginPath();
          ctx.arc(ex + 2.6, ey + 2.2, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        // sobrancelhas bravas inclinadas pro centro
        ctx.strokeStyle = ink;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        if (sideView) {
          ctx.moveTo(0, -27.5);
          ctx.quadraticCurveTo(6, -26, 12, -25.4);
          ctx.moveTo(13, -28.5);
          ctx.quadraticCurveTo(18, -27.2, 23, -26.4);
        } else {
          ctx.moveTo(-17, -27.5);
          ctx.lineTo(-3, -24.2);
          ctx.moveTo(17, -27.5);
          ctx.lineTo(3, -24.2);
        }
        ctx.stroke();
        // narizinho e boquinha reta de bravo, na parte
        // baixa do oval
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (sideView) {
          ctx.moveTo(23, -16);
          ctx.lineTo(26.5, -12.8);
          ctx.lineTo(23.2, -11);
          ctx.moveTo(14, -10.8);
          ctx.quadraticCurveTo(18, -12.2, 22, -11.2);
        } else {
          ctx.moveTo(1.2, -13.8);
          ctx.quadraticCurveTo(3.8, -12.2, 1, -11.2);
          ctx.moveTo(-4.4, -9.6);
          ctx.quadraticCurveTo(0, -11, 4.4, -9.8);
        }
        ctx.stroke();
      }
    } else if (coragem) {
      // cabeça reserva do Coragem (b20270101-47, print do
      // dono: bola rosa com dois olhinhos): orelhas, olhos
      // GRANDÕES, nariz marrom grandão e sorriso de dentes
      // igual ao desenho, nas três vistas — enquanto o
      // sprite não assume, já é o Coragem, não uma bola
      if (sideView) {
        blob(-13, -36, 8, 4.6, "#3a2317", -0.5);
        blob(0, -24, 17, 15.5, "#e79ad7");
        ctx.fillStyle = "#14161c";
        ctx.beginPath();
        ctx.ellipse(-11, -27, 5.4, 7, 0.15, 0, Math.PI * 2);
        ctx.fill();
        // focinho comprido com o nariz marrom na ponta
        blob(14, -19, 10, 6.4, "#e79ad7");
        ctx.fillStyle = "#3a2317";
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(22, -20.5, 6.4, 5, -0.08, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // olhão branco com pupila grande
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(3, -27, 6.4, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.ellipse(4.6, -26, 3, 4.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(3.6, -28.6, 1.2, 0, Math.PI * 2);
        ctx.fill();
        // sorriso de dentes
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(6, -13.5);
        ctx.quadraticCurveTo(13, -11, 17, -14.5);
        ctx.quadraticCurveTo(13, -8.5, 7.5, -10.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        // orelhas caídas dos lados (uma marrom, outra rosa)
        blob(-17, -33, 8.5, 4.4, "#e79ad7", 0.55);
        blob(17.5, -34, 8.5, 4.6, "#3a2317", -0.55);
        blob(0, -24, 18, 16, "#e79ad7");
        if (backView) {
          // nuca rosa com as manchas pretas, sem rosto
          ctx.fillStyle = "#14161c";
          ctx.beginPath();
          ctx.ellipse(9, -29, 5.6, 7.4, 0.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(13, -14, 4, 5.4, 0.1, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // olhos grandões juntinhos no topo da cabeça
          for (const ex of [-6.4, 6.4]) {
            ctx.fillStyle = "#ffffff";
            ctx.strokeStyle = ink;
            ctx.lineWidth = 1.9;
            ctx.beginPath();
            ctx.ellipse(ex, -29, 6.2, 8.2, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = ink;
            ctx.beginPath();
            ctx.ellipse(ex + 0.8, -27.6, 3, 4.6, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.arc(ex - 0.4, -30.4, 1.25, 0, Math.PI * 2);
            ctx.fill();
          }
          // nariz marrom grandão de um lado do focinho
          ctx.fillStyle = "#3a2317";
          ctx.strokeStyle = ink;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.ellipse(-11.5, -17.5, 7.6, 5.2, -0.06, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // sorriso largo de dentes do outro lado
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.moveTo(1, -16.5);
          ctx.quadraticCurveTo(9, -19.5, 14.5, -17);
          ctx.quadraticCurveTo(12, -10, 4.5, -10.8);
          ctx.quadraticCurveTo(1.5, -13, 1, -16.5);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          for (const tx of [5.5, 9.5]) {
            ctx.moveTo(tx, -17.6);
            ctx.lineTo(tx - 0.6, -11.6);
          }
          ctx.stroke();
        }
      }
    } else if (cfg) {
      // cabeça reserva dos personagens novos enquanto o
      // sprite carrega, nas cores deles
      blob(0, -24, 17, 15, cfg.head);
      if (!backView && !sideView) {
        for (const ex of [-6, 6]) {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.ellipse(ex, -25, 3.4, 4.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = ink;
          ctx.beginPath();
          ctx.arc(ex, -24.4, 1.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else {
      // Soldado Humano da referência: cabelo preto
      // CACHEADO bem volumoso cobrindo o topo e as
      // laterais da cabeça (cachos = bolinhas sobrepostas
      // com brilho cinza-azulado), rosto pequeno só na
      // parte baixa de frente, nuca toda de cabelo de
      // costas e perfil com o cabelo atrás de lado.
      // Cabeça maior que a do desenho antigo, igual ao
      // chibi da referência, sem cobrir a barra de vida
      const skin = "#e0a878";
      const hair = "#0d0f13";
      const hairHi = "rgba(148,163,184,.55)";
      // um cacho: círculo preto com arco de brilho
      const curl = (cx: number, cy: number, r: number) => {
        ctx.fillStyle = hair;
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = hairHi;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cx - r * 0.18, cy - r * 0.22, r * 0.52, Math.PI * 0.95, Math.PI * 1.75);
        ctx.stroke();
      };
      if (sideView) {
        // rosto de perfil na parte baixa da frente
        blob(4, -19, 13.5, 14, skin);
        // massa de cabelo cobrindo topo e parte de trás
        blob(-4, -28, 17.5, 16, hair);
        for (const [cx, cy, r] of [
          [-17, -34, 6.4], [-9, -40, 7], [0, -42, 7.2], [9, -39, 6.6],
          [14, -33, 5.8], [-19, -25, 6], [-16, -16, 5.6], [-8, -11, 5],
          [13, -26, 5.2], [5, -33, 6.8], [-5, -30, 7], [-12, -22, 6.2],
        ] as [number, number, number][]) curl(cx, cy, r);
        // orelhinha aparecendo embaixo do cabelo
        blob(-1, -17, 3.2, 4.4, skin);
        // olho espiando embaixo da franja, nariz e boca
        ctx.fillStyle = "#ffffff";
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(9.5, -19.5, 3.6, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = ink;
        ctx.beginPath();
        ctx.arc(10.8, -18.5, 1.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = skin;
        ctx.strokeStyle = ink;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(15.5, -17);
        ctx.lineTo(19.5, -13.8);
        ctx.lineTo(15.2, -12.2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(9, -9.8);
        ctx.quadraticCurveTo(12, -11, 14.8, -10.2);
        ctx.stroke();
      } else if (backView) {
        // nuca toda de cabelo cacheado vista de cima,
        // sem rosto nem orelha aparecendo
        blob(0, -26, 19, 17.5, hair);
        for (const [cx, cy, r] of [
          [-15, -36, 6.6], [-6, -41, 7.2], [4, -42, 7.2], [13, -38, 6.6],
          [18, -29, 6.2], [16, -19, 6], [9, -12.5, 5.6], [0, -11, 5.8],
          [-9, -12.5, 5.6], [-16, -19, 6], [-18, -29, 6.2],
          [-8, -30, 7], [2, -32, 7.4], [10, -26, 6.6], [-2, -21, 6.8],
          [-11, -22, 6.2],
        ] as [number, number, number][]) curl(cx, cy, r);
      } else {
        // orelhinhas nas laterais, embaixo do cabelo
        for (const es of [-1, 1]) blob(es * 17.5, -19, 3.2, 4.6, skin);
        // rosto pequeno na parte baixa da cabeça
        blob(0, -21, 16.5, 15.5, skin);
        // massa de cabelo cobrindo o topo inteiro
        blob(0, -30, 19.5, 15.5, hair);
        for (const [cx, cy, r] of [
          [-16, -37, 6.6], [-7, -42, 7.2], [3, -43, 7.2], [12, -40, 6.8],
          [18, -33, 6.2], [-19, -29, 6.2], [-17, -21, 5.6], [17, -21, 5.6],
          [-8, -33, 7], [3, -34, 7.2], [11, -29, 6.4], [-12, -27, 6.4],
        ] as [number, number, number][]) curl(cx, cy, r);
        // franja de cachos caindo sobre a testa, olhos
        // espiando embaixo dela igual à referência
        for (const [cx, cy, r] of [
          [-12.5, -24.5, 5.4], [-4.5, -23, 5.8], [3.5, -23.5, 5.8],
          [11.5, -24.5, 5.4],
        ] as [number, number, number][]) curl(cx, cy, r);
        for (const ex of [-6, 6]) {
          ctx.fillStyle = "#ffffff";
          ctx.strokeStyle = ink;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.ellipse(ex, -16.8, 3.8, 4.3, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = ink;
          ctx.beginPath();
          ctx.arc(ex + 0.7, -15.8, 1.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "rgba(255,255,255,.9)";
          ctx.beginPath();
          ctx.arc(ex - 0.2, -16.8, 0.75, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(1.3, -13.2);
        ctx.quadraticCurveTo(3.4, -11.6, 1.1, -10.8);
        ctx.moveTo(-4.2, -8.2);
        ctx.quadraticCurveTo(0, -9.6, 4.2, -8.4);
        ctx.stroke();
        // bochechas de leve
        ctx.fillStyle = "rgba(244,114,182,.28)";
        for (const bx of [-10.5, 10.5]) {
          ctx.beginPath();
          ctx.ellipse(bx, -12.5, 3.2, 2, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
    // os dois braços dobrados pra frente agarrando a
    // arma colada no peito (o de apoio atrás do do cabo),
    // arma por cima dos antebraços e mãos com dedos por
    // cima do cabo e do guarda-mão; com o escudo ligado,
    // a de apoio vira a palma aberta fazendo a parede e
    // só a do cabo fica na arma
    bentArmF(
      supportShoulderF,
      supportElbowF,
      supportTargetF,
      sleeveFar,
      forearmFar,
    );
    bentArmF(gripShoulderF, gripElbowF, gripHandF, sleeve, forearm);
    ctx.save();
    ctx.translate(weaponXF, weaponYF);
    ctx.rotate(gunAngleF);
    if (gdF.x < 0) ctx.scale(1, -1);
    ctx.scale(weaponScaleF, weaponScaleF);
    ctx.shadowColor = "rgba(226,232,240,.85)";
    ctx.shadowBlur = this.shadowBlurFor(3);
    this.drawWeapon(
      p,
      master,
      diamond,
      master ? "#facc15" : "#38bdf8",
      0,
      this.perfTier < 2,
    );
    ctx.restore();
    if (dog) {
      paw(gripHandF.x, gripHandF.y, gunAngleF + 0.25, gdF.x < 0);
      if (!shieldPose)
        paw(supportHandF.x, supportHandF.y, gunAngleF, gdF.x < 0);
    } else {
      hand(
        gripHandF.x,
        gripHandF.y,
        gunAngleF + 0.25,
        forearm,
        gdF.x < 0,
        human ? 1 : 0.68,
      );
      if (!shieldPose)
        hand(
          supportHandF.x,
          supportHandF.y,
          gunAngleF,
          forearm,
          gdF.x < 0,
          human ? 1 : 0.68,
        );
    }
    if (shieldPose) {
      const pulse = 0.75 + 0.25 * Math.sin(this.time * 6 + p.slot * 2);
      ctx.save();
      ctx.translate(shieldHandF.x, shieldHandF.y);
      ctx.rotate(shieldLocalF);
      // Soldado Humano tá certinho (dono): mão do escudo
      // dele no tamanho de antes; Bebê/Cão menores
      if (!human) ctx.scale(0.68, 0.68);
      ctx.lineCap = "round";
      ctx.strokeStyle = `rgba(125,211,252,${0.55 * pulse})`;
      ctx.lineWidth = 2.4;
      for (const spread of [-0.42, -0.14, 0.14, 0.42]) {
        ctx.beginPath();
        ctx.moveTo(4, spread * 7);
        ctx.lineTo(13 + pulse * 3, spread * 16);
        ctx.stroke();
      }
      ctx.strokeStyle = `rgba(224,242,254,${0.8 * pulse})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.lineTo(15 + pulse * 3, 0);
      ctx.stroke();
      ctx.fillStyle = forearm;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(-1, 0, 5.2, 4.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      for (const spread of [-0.62, -0.24, 0.14, 0.52]) {
        ctx.beginPath();
        ctx.ellipse(4.2, spread * 8.4, 3.1, 1.45, spread * 0.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = `rgba(56,189,248,${0.85 * pulse})`;
      ctx.beginPath();
      ctx.arc(0.5, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f0f9ff";
      ctx.beginPath();
      ctx.arc(0.5, 0, 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    if (master) {
      ctx.save();
      ctx.translate(0, -41 - headBob);
      ctx.fillStyle = "#facc15";
      ctx.strokeStyle = "#92400e";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-10, 0);
      ctx.lineTo(-10, -9);
      ctx.lineTo(-5, -3.6);
      ctx.lineTo(0, -11);
      ctx.lineTo(5, -3.6);
      ctx.lineTo(10, -9);
      ctx.lineTo(10, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    if (p.flash > 0) {
      ctx.globalAlpha = Math.min(0.5, p.flash * 2.6);
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.ellipse(0, -4, bebe ? 24 : 20, 38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  // Ninja Yoru, a skin de quem chega no Diamante
  // (2.900+), desenhado de cima no mesmo eixo do soldado
  // (+x é pra frente, pra onde mira): roupa preta com
  // faixas enroladas nas pernas, katana atravessada nas
  // costas, faixa azul na cintura, capuz cobrindo a cabeça
  // toda com só a faixa dos olhos aparecendo, faixa azul na
  // testa com plaquinha e gema e as pontas voando atrás.
  // Mesma vida, arma e escudo de todo mundo — no Diamante a
  // arma é a azul brilhante do prêmio; se o Mestre equipar
  // o Ninja, o halo/capa dourados do prêmio continuam e os
  // detalhes azuis viram dourados.
  private drawNinja(
    p: Player,
    step: number,
    recoil: number,
    master: boolean,
    diamond: boolean,
    rewardColor: string,
  ) {
    const ctx = this.ctx;
    const accent = master ? "#facc15" : "#38bdf8";
    const accentDark = master ? "#b45309" : "#0369a1";
    const accentDeep = master ? "#78350f" : "#082f49";
    const cloth = "#151b2e";
    const clothDark = "#070b16";
    const wrap = "#334155";
    // faixa da testa voando no ritmo do passo correndo
    const wave =
      Math.sin(this.time * 7 + p.slot * 2.2) * 2.6 * (1 - p.runBlend) + step * 0.35;
    // pontas da faixa da testa voando atrás da cabeça
    for (const side of [-1, 1]) {
      ctx.strokeStyle = accentDeep;
      ctx.lineWidth = 6.4;
      ctx.beginPath();
      ctx.moveTo(-3, side * 7);
      ctx.quadraticCurveTo(-16, side * 12 + wave, -27, side * 10 - wave);
      ctx.stroke();
      ctx.strokeStyle = accentDark;
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.moveTo(-3, side * 7);
      ctx.quadraticCurveTo(-16, side * 12 + wave, -27, side * 10 - wave);
      ctx.stroke();
    }
    // pernas pretas com faixas enroladas, joelho dobrando
    // na corrida igual ao soldado (lift = perna balançando)
    for (const side of [-1, 1]) {
      const footX = -15 + (side < 0 ? step : -step);
      const lift =
        Math.max(0, side < 0 ? Math.sin(p.runPhase) : -Math.sin(p.runPhase)) *
        p.runBlend;
      const kneeX = -6 + (footX + 6) * 0.52 + lift * 3;
      const kneeY = side * (9.05 + lift * 4.2);
      ctx.strokeStyle = side < 0 ? "#101728" : cloth;
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(-6, side * 8);
      ctx.lineTo(kneeX, kneeY);
      ctx.lineTo(footX, side * 10);
      ctx.stroke();
      ctx.strokeStyle = wrap;
      ctx.lineWidth = 2.2;
      for (const t of [0.3, 0.55, 0.8]) {
        const wx = -6 + (footX + 6) * t + lift * 3 * Math.sin(t * Math.PI);
        const wy = side * (8 + 2 * t + lift * 4.2 * Math.sin(t * Math.PI));
        ctx.beginPath();
        ctx.moveTo(wx - 1.6, wy - 3.4);
        ctx.lineTo(wx + 1.6, wy + 3.4);
        ctx.stroke();
      }
    }
    // botas tabi pretas, com a divisão do dedão
    ctx.fillStyle = "#0b0f1a";
    this.roundRect(-22 + step, -14.5, 14, 8.5, 3.5);
    ctx.fill();
    this.roundRect(-22 - step, 6, 14, 8.5, 3.5);
    ctx.fill();
    ctx.strokeStyle = wrap;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-22 + step, -10.2);
    ctx.lineTo(-9 + step, -10.2);
    ctx.moveTo(-22 - step, 10.2);
    ctx.lineTo(-9 - step, 10.2);
    ctx.stroke();
    // katana atravessada nas costas: lâmina prateada saindo
    // de um lado, cabo enrolado do outro
    ctx.save();
    ctx.translate(-9, 0);
    ctx.rotate(0.72);
    ctx.strokeStyle = "#0b0f1a";
    ctx.lineWidth = 5.6;
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.lineTo(14, 0);
    ctx.stroke();
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.lineTo(14, 0);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.85)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-23, -0.9);
    ctx.lineTo(12, -0.9);
    ctx.stroke();
    ctx.fillStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.moveTo(-24, -2.2);
    ctx.lineTo(-29.5, 0);
    ctx.lineTo(-24, 2.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = accentDark;
    ctx.beginPath();
    ctx.arc(15.5, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = accentDeep;
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(17, 0);
    ctx.lineTo(27, 0);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.6;
    for (const hx of [19.5, 22.5, 25.5]) {
      ctx.beginPath();
      ctx.moveTo(hx, -2.4);
      ctx.lineTo(hx + 1.6, 2.4);
      ctx.stroke();
    }
    ctx.restore();
    // tronco: quimono preto cruzado com borda na cor do prêmio
    const grad = ctx.createLinearGradient(-14, -16, 14, 16);
    grad.addColorStop(0, "#2b3550");
    grad.addColorStop(0.55, cloth);
    grad.addColorStop(1, clothDark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14.5, 16.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#02040a";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(10, -11);
    ctx.lineTo(-6, 11);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(10, 11);
    ctx.lineTo(-6, -11);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(10, -11);
    ctx.lineTo(-6, 11);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(10, 11);
    ctx.lineTo(-6, -11);
    ctx.stroke();
    ctx.globalAlpha = 1;
    // faixa na cintura com nó atrás
    ctx.strokeStyle = accentDark;
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(-8, -12);
    ctx.lineTo(-8, 12);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-9.6, -12);
    ctx.lineTo(-9.6, 12);
    ctx.stroke();
    ctx.fillStyle = accentDeep;
    ctx.beginPath();
    ctx.arc(-10.5, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
    // dobras do tecido do quimono: vinco escuro com fio de
    // luz do lado, igual pano de verdade dobrando no corpo
    for (const [fx3, fy3, fr3] of [[-2, -10, 5.5], [2, 10.5, 6], [7, -4, 4]] as [number, number, number][]) {
      ctx.strokeStyle = "rgba(0,0,0,.55)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(fx3, fy3, fr3, 0.5, 2.1);
      ctx.stroke();
      ctx.strokeStyle = "rgba(190,220,255,.20)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(fx3 - 1.1, fy3 - 1.1, fr3, 0.5, 2.1);
      ctx.stroke();
    }
    // shuriken prateada no peito
    ctx.save();
    ctx.translate(4.5, -7.5);
    ctx.rotate(this.time * 1.6 + p.slot);
    ctx.fillStyle = "#e2e8f0";
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      ctx.moveTo(Math.cos(a) * 4.6, Math.sin(a) * 4.6);
      ctx.lineTo(Math.cos(a + Math.PI / 4) * 1.7, Math.sin(a + Math.PI / 4) * 1.7);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(0, 0, 1.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // ombros de manga preta com borda na cor do prêmio
    for (const side of [-1, 1]) {
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.arc(3, side * 15.5, 6.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#02040a";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(3, side * 15.5, 4.6, side > 0 ? 0.3 : Math.PI - 1.5, side > 0 ? 1.8 : Math.PI + 0.3);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // braços de manga preta com faixa no antebraço
    ctx.strokeStyle = "#0d1322";
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(4, -12.6);
    ctx.quadraticCurveTo(14, -11.6, 24 - recoil, -2.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 15.2);
    ctx.quadraticCurveTo(10, 13.2, 13 - recoil, 5.2);
    ctx.stroke();
    ctx.strokeStyle = cloth;
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(4, -14);
    ctx.quadraticCurveTo(14 - step * 0.85, -13, 24 - recoil, -3.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 14);
    ctx.quadraticCurveTo(10 + step * 0.85, 12, 13 - recoil, 4);
    ctx.stroke();
    ctx.strokeStyle = wrap;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(16.5 - recoil * 0.6, -9.4);
    ctx.lineTo(19 - recoil * 0.7, -5.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(9.5 - recoil * 0.5, 10.6);
    ctx.lineTo(12 - recoil * 0.6, 7);
    ctx.stroke();
    this.drawWeapon(p, master, diamond, rewardColor, recoil, true);
    // luvas pretas segurando a arma
    ctx.fillStyle = "#0b0f1a";
    ctx.beginPath();
    ctx.arc(24 - recoil, -3.5, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(13 - recoil, 4, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(24 - recoil, -3.5, 3.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(13 - recoil, 4, 3.8, 0, Math.PI * 2);
    ctx.stroke();
    // cabeça: capuz preto cobrindo tudo, só a faixa dos
    // olhos aparecendo na frente
    ctx.save();
    ctx.beginPath();
    ctx.arc(3.5, 0, 12.4, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = cloth;
    ctx.fillRect(-9.5, -13.5, 26, 27);
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.ellipse(-4, 0, 10, 13.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.16)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-5, -1, 8, 11, 0, Math.PI * 0.8, Math.PI * 1.25);
    ctx.stroke();
    // faixa de pele dos olhos + máscara na frente
    ctx.fillStyle = "#e8b48c";
    ctx.fillRect(6.8, -13.5, 4.4, 27);
    ctx.fillStyle = "#0d1322";
    ctx.fillRect(11.2, -13.5, 5, 27);
    ctx.strokeStyle = "rgba(125,211,252,.35)";
    ctx.lineWidth = 1;
    for (const my of [-7.5, -2.5, 2.5, 7.5]) {
      ctx.beginPath();
      ctx.moveTo(12, my);
      ctx.lineTo(15.6, my + (my < 0 ? 1.2 : -1.2));
      ctx.stroke();
    }
    // olhos grandes bem bravos (chibi) na faixa de pele
    for (const side of [-1, 1]) {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(9, side * 4.4, 2.4, 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1c1410";
      ctx.beginPath();
      ctx.ellipse(9.5, side * 4.4, 1.5, 1.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(10, side * 4.4 - 0.6, 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#1c1410";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(7, side * 7.6);
      ctx.lineTo(11, side * 6.2);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = "rgba(0,0,0,.6)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(3.5, 0, 12.4, 0, Math.PI * 2);
    ctx.stroke();
    // faixa na testa: aro na cor do prêmio em volta do
    // capuz, plaquinha prateada e gema na frente
    ctx.strokeStyle = accentDark;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.arc(3.5, 0, 13, 0.85, Math.PI * 2 - 0.85);
    ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(3.5, 0, 14.4, 1, Math.PI * 2 - 1);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.shadowColor = accent;
    ctx.shadowBlur = this.shadowBlurFor(10 + Math.sin(this.time * 5 + p.slot) * 4);
    ctx.fillStyle = "#cbd5e1";
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1.2;
    this.roundRect(13, -4.6, 4.6, 9.2, 1.8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(15.3, -2.8);
    ctx.lineTo(17.1, 0);
    ctx.lineTo(15.3, 2.8);
    ctx.lineTo(13.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    this.drawCharacterVolume(p);
    if (p.flash > 0) {
      // piscada vermelha no corpo todo + núcleo branco
      ctx.globalAlpha = Math.min(0.62, p.flash * 3);
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.ellipse(2, 0, 21, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = Math.min(0.55, p.flash * 2.6);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(2, 0, 12, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      const rel = p.hitAngle - p.aim;
      ctx.globalAlpha = Math.min(0.9, p.flash * 4.2);
      ctx.strokeStyle = "#f87171";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.ellipse(2, 0, 24, 23, 0, rel - 0.75, rel + 0.75);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // Cão Brian (personagem que o dono mandou em 2026-12-31:
  // cachorro branco de focinho comprido e nariz preto
  // grandão, olhos meio caídos de quem tá de boa, orelhas
  // caídas, coleira vermelha com medalha dourada e pistola
  // futurista), desenhado de cima no mesmo eixo do soldado
  // (+x é pra frente, pra onde mira): rabinho fino
  // balançando atrás, patinhas andando, corpo branquinho,
  // focinho na frente e as patinhas segurando a mesma arma
  // equipada (com acabamento escuro de luz ciano/roxa, igual
  // à pistola da arte). No Mestre ele também fica dourado
  // com coroa; no Diamante a arma é azul. Mesma vida, dano

  // Gatinho Preto (o que o dono mandou: pretinho, olhos amarelos
  // bem bravos, orelha e nariz rosas), Gatinha Branca (olhos
  // azuis e lacinho rosa), Panda, Raposa Brava
  // (laranjinha de focinho branco e rabo peludo de ponta
  // branca) e Robô Neon (metal com visor e luzes ciano),
  // desenhados de cima no
  // mesmo eixo do soldado (+x é pra frente, pra onde mira):
  // rabinho balançando atrás, patinhas andando, corpo redondinho,
  // cabecinha com orelhas e olhos na frente e as patinhas da
  // frente segurando a mesma arma do soldado. No Mestre o
  // bichinho também fica dourado com coroa (prêmio continua
  // valendo com qualquer personagem); no Diamante a arma é azul.
  private drawAnimal(
    p: Player,
    step: number,
    recoil: number,
    master: boolean,
    diamond: boolean,
    rewardColor: string,
  ) {
    const ctx = this.ctx;
    // bichinho praticamente do tamanho do soldado (antes era
    // bem maior e destoava): orelha/olho continuam legíveis
    // pelo contraste, sem virar boneco gigante na arena
    ctx.scale(1.03, 1.03);
    const panda = p.character === "panda";
    const white = p.character === "gata-branca";
    const fox = p.character === "raposa";
    const robot = p.character === "robo";
    // paleta do bichinho (dourada no Mestre, igual ao soldado)
    const fur = master
      ? "#f5c518"
      : robot
        ? "#94a3b8"
        : fox
          ? "#f97316"
          : panda || white
            ? "#f8fafc"
            : "#17181d";
    const furDark = master
      ? "#d97706"
      : robot
        ? "#1e293b"
        : fox
          ? "#7c2d12"
          : panda
            ? "#17181d"
            : white
              ? "#cbd5e1"
              : "#050607";
    const furLight = master
      ? "#fde68a"
      : robot
        ? "#e2e8f0"
        : fox
          ? "#fff7ed"
          : panda || white
            ? "#ffffff"
            : "#33363f";
    const belly = master
      ? "rgba(255,243,176,.85)"
      : robot
        ? "#64748b"
        : fox
          ? "#fff7ed"
          : panda
            ? "#ffffff"
            : white
              ? "#fff1f2"
              : "#26282f";
    const earIn = master ? "#f59e0b" : fox ? "#ffedd5" : "#f9a8c9";
    const eye = master
      ? "#451a03"
      : robot
        ? "#22d3ee"
        : fox
          ? "#f59e0b"
          : panda
            ? "#17181d"
            : white
              ? "#38bdf8"
              : "#facc15";
    const nose = master ? "#b45309" : fox ? "#17181d" : "#f472b6";
    // rabo balança no ritmo do passo correndo; parado, no tempo dele
    const tailSway =
      Math.sin(this.time * 6 + p.slot * 2.2) * 5 * (1 - p.runBlend) + step * 0.85;

    // rabinho atrás, balançando (panda tem rabinho curtinho, a
    // raposa tem rabão peludo de ponta branca e o robô não tem
    // rabo — atrás dele vai só o brilho neon do corpo)
    if (!robot) {
      ctx.strokeStyle = furDark;
      ctx.lineWidth = panda ? 7 : fox ? 13 : 8.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-13, 0);
      if (panda) {
        ctx.lineTo(-20, tailSway * 0.4);
      } else {
        ctx.quadraticCurveTo(-24, tailSway, -30, tailSway * 1.7 - 2);
      }
      ctx.stroke();
      ctx.strokeStyle = fur;
      ctx.lineWidth = panda ? 4.6 : fox ? 9.5 : 5.6;
      ctx.beginPath();
      ctx.moveTo(-13, 0);
      if (panda) {
        ctx.lineTo(-20, tailSway * 0.4);
      } else {
        ctx.quadraticCurveTo(-24, tailSway, -30, tailSway * 1.7 - 2);
      }
      ctx.stroke();
      if (!panda) {
        // pontinha do rabo (branca e grandona na raposa)
        ctx.fillStyle = furLight;
        ctx.beginPath();
        ctx.arc(-30, tailSway * 1.7 - 2, fox ? 5.2 : 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // perninhas de trás correndo, joelho dobrando, com a
    // patinha na ponta (pretas no panda; lift = balançando)
    for (const side of [-1, 1]) {
      const footX = -16 + (side < 0 ? step : -step);
      const lift =
        Math.max(0, side < 0 ? Math.sin(p.runPhase) : -Math.sin(p.runPhase)) *
        p.runBlend;
      const kneeX = -8 + (footX + 8) * 0.5 + lift * 2.6;
      const kneeY = side * (10.5 + lift * 3.8);
      const legColor =
        !master && panda
          ? "#17181d"
          : !master && fox
            ? "#292524"
            : !master && robot
              ? "#1e293b"
              : fur;
      ctx.strokeStyle = furDark;
      ctx.lineWidth = 8.6;
      ctx.beginPath();
      ctx.moveTo(-8, side * 9);
      ctx.lineTo(kneeX, kneeY);
      ctx.lineTo(footX, side * 11.5);
      ctx.stroke();
      ctx.strokeStyle = legColor;
      ctx.lineWidth = 5.9;
      ctx.beginPath();
      ctx.moveTo(-8, side * 9);
      ctx.lineTo(kneeX, kneeY);
      ctx.lineTo(footX, side * 11.5);
      ctx.stroke();
      ctx.fillStyle = legColor;
      ctx.strokeStyle = furDark;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(footX, side * (11.5 + lift * 1.6), 7 * (1 + lift * 0.14), 4.6 * (1 + lift * 0.14), side * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // dedinhos da patinha
      ctx.strokeStyle = panda || white ? "rgba(15,23,42,.35)" : "rgba(255,255,255,.28)";
      ctx.lineWidth = 1.1;
      for (const toe of [-2.4, 0.4]) {
        ctx.beginPath();
        ctx.moveTo(footX - 5.6, side * (11.5 + lift * 1.6) + toe);
        ctx.lineTo(footX - 2.6, side * (11.5 + lift * 1.6) + toe * 1.15);
        ctx.stroke();
      }
    }

    // corpo redondinho com volume: degradê do pelo/metal
    // (luz em cima, sombra embaixo), nunca cor chapada
    const furHi = master
      ? "#fde68a"
      : robot
        ? "#e2e8f0"
        : fox
          ? "#fdba74"
          : panda || white
            ? "#ffffff"
            : "#454a57";
    const furLo = master
      ? "#b45309"
      : robot
        ? "#334155"
        : fox
          ? "#9a3412"
          : panda || white
            ? "#cbd5e1"
            : "#050607";
    const bodyGrad = ctx.createLinearGradient(-14, -14, 12, 14);
    bodyGrad.addColorStop(0, furHi);
    bodyGrad.addColorStop(0.5, fur);
    bodyGrad.addColorStop(1, furLo);
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = furDark;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(-2, 0, 16.5, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (robot && !master) {
      // painéis do metal com parafuso nos cantos
      ctx.strokeStyle = "rgba(15,23,42,.5)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(-2, 0, 12.5, 10, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#e2e8f0";
      for (const [px2, py2] of [[-13, -8], [-13, 8], [8, -9], [8, 9]] as [number, number][]) {
        ctx.beginPath();
        ctx.arc(px2, py2, 1.05, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (!master) {
      // fios de pelo nas costas: traçinhos seguindo a
      // curva do corpo, luz de um lado e sombra do outro
      ctx.lineCap = "round";
      for (let i = 0; i < 7; i++) {
        const a = -2.35 + i * 0.42;
        const fx2 = -2 + Math.cos(a) * 13.4;
        const fy2 = Math.sin(a) * 11.2;
        ctx.strokeStyle = i < 3 ? "rgba(255,255,255,.30)" : "rgba(0,0,0,.28)";
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.moveTo(fx2, fy2);
        ctx.quadraticCurveTo(
          fx2 + Math.cos(a + 0.7) * 3.4,
          fy2 + Math.sin(a + 0.7) * 3.4,
          fx2 + Math.cos(a + 1.15) * 5.2,
          fy2 + Math.sin(a + 1.15) * 5.2,
        );
        ctx.stroke();
      }
    }
    // barriguinha mais clara
    ctx.fillStyle = belly;
    ctx.beginPath();
    ctx.ellipse(1.5, 0, 10.5, 8.6, 0, 0, Math.PI * 2);
    ctx.fill();
    if (white && !master) {
      // manchinha cinza nas costas da gatinha
      ctx.fillStyle = "#e2e8f0";
      ctx.beginPath();
      ctx.ellipse(-9, -6, 5.4, 3.8, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!panda && !white && !master) {
      // brilho no pelo/metal, pra não sumir no escuro da arena
      ctx.fillStyle = robot ? "rgba(255,255,255,.4)" : "rgba(255,255,255,.13)";
      ctx.beginPath();
      ctx.ellipse(-4, -6.5, 8.5, 4.4, 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    if (robot && !master) {
      // núcleo neon aceso no peito do robô, pulsando
      const corePulse = 0.5 + 0.5 * Math.sin(this.time * 5 + p.slot * 2);
      ctx.save();
      ctx.shadowColor = "#22d3ee";
      ctx.shadowBlur = this.shadowBlurFor(8 + corePulse * 7);
      ctx.fillStyle = "#22d3ee";
      ctx.beginPath();
      ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = "#ecfeff";
      ctx.beginPath();
      ctx.arc(-1.2, -1.2, 1.5, 0, Math.PI * 2);
      ctx.fill();
      // faixinhas neon nas costas de metal
      ctx.strokeStyle = "rgba(34,211,238,.85)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-13, -7);
      ctx.lineTo(-7, -7);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-13, 7);
      ctx.lineTo(-7, 7);
      ctx.stroke();
    }
    // coleirinha com sininho (rosa na gatinha, vermelha no
    // gatinho, azul no panda, verde-azulada na raposa e anel
    // neon ciano no robô) — detalhe de personagem de jogo
    ctx.strokeStyle = master
      ? "#92400e"
      : robot
        ? "#22d3ee"
        : fox
          ? "#0f766e"
          : white
            ? "#ec4899"
            : panda
              ? "#0284c7"
              : "#dc2626";
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.arc(6.5, 0, 10.6, -1.25, 1.25);
    ctx.stroke();
    ctx.fillStyle = master ? "#fff3b0" : robot ? "#22d3ee" : "#facc15";
    ctx.strokeStyle = robot && !master ? "#0369a1" : "#92400e";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(16.8, 0, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // bracinhos/patinhas da frente indo pra arma (pretos no panda)
    const arm = panda && !master ? "#17181d" : fur;
    ctx.strokeStyle = furDark;
    ctx.lineWidth = 8.6;
    ctx.beginPath();
    ctx.moveTo(4, -11.5);
    ctx.quadraticCurveTo(14 - step * 0.7, -11, 24 - recoil, -3.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 11.5);
    ctx.quadraticCurveTo(10 + step * 0.7, 11, 13 - recoil, 4);
    ctx.stroke();
    ctx.strokeStyle = arm;
    ctx.lineWidth = 6.4;
    ctx.beginPath();
    ctx.moveTo(4, -11.5);
    ctx.quadraticCurveTo(14 - step * 0.7, -11, 24 - recoil, -3.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(4, 11.5);
    ctx.quadraticCurveTo(10 + step * 0.7, 11, 13 - recoil, 4);
    ctx.stroke();

    // a mesma arma do soldado (azul no Diamante, dourada no Mestre)
    this.drawWeapon(p, master, diamond, rewardColor, recoil, false);

    // patinhas segurando a arma, com dedinhos (escuras na
    // raposa e de metal escuro no robô)
    for (const [gx, gy] of [
      [24 - recoil, -3.5],
      [13 - recoil, 4],
    ] as [number, number][]) {
      ctx.fillStyle =
        !master && fox ? "#292524" : !master && robot ? "#334155" : arm;
      ctx.strokeStyle = furDark;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(gx, gy, 4.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = panda || white ? "rgba(15,23,42,.4)" : "rgba(255,255,255,.3)";
      ctx.lineWidth = 1;
      for (const toe of [-1.8, 0.6]) {
        ctx.beginPath();
        ctx.moveTo(gx + 1.2, gy + toe);
        ctx.lineTo(gx + 3.6, gy + toe * 1.2);
        ctx.stroke();
      }
    }

    // orelhas: gatinho/raposa pontudinha (igual à foto; a da
    // raposa com a ponta escura), panda redondinha preta e o
    // robô com tampinha de ouvido de metal e luz ciano
    for (const side of [-1, 1]) {
      if (robot) {
        ctx.fillStyle = fur;
        ctx.strokeStyle = furDark;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(4, side * 12.5, 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = master ? "#fff3b0" : "#22d3ee";
        ctx.beginPath();
        ctx.arc(4, side * 12.5, 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (panda) {
        ctx.fillStyle = master ? "#d97706" : "#17181d";
        ctx.strokeStyle = furDark;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0.5, side * 10.5, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = master ? "#fde68a" : "#33363f";
        ctx.beginPath();
        ctx.arc(0.5, side * 10.5, 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = fur;
        ctx.strokeStyle = furDark;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(3.5, side * 7.5);
        ctx.lineTo(-3.5, side * 16.5);
        ctx.lineTo(9.5, side * 12.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = earIn;
        ctx.beginPath();
        ctx.moveTo(3.8, side * 9.6);
        ctx.lineTo(-0.6, side * 14.6);
        ctx.lineTo(7.6, side * 12.2);
        ctx.closePath();
        ctx.fill();
        if (fox && !master) {
          // ponta escura da orelha da raposa
          ctx.fillStyle = "#292524";
          ctx.beginPath();
          ctx.moveTo(-3.5, side * 16.5);
          ctx.lineTo(0.5, side * 13.2);
          ctx.lineTo(3.2, side * 15.4);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    if (robot) {
      // anteninha do robô com bolinha de luz piscando
      const antPulse = 0.5 + 0.5 * Math.sin(this.time * 6 + p.slot * 2);
      ctx.strokeStyle = furDark;
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.quadraticCurveTo(-3, -3, -7, -6.5);
      ctx.stroke();
      ctx.save();
      ctx.shadowColor = master ? "#facc15" : "#22d3ee";
      ctx.shadowBlur = this.shadowBlurFor(6 + antPulse * 8);
      ctx.fillStyle = master ? "#fde68a" : "#22d3ee";
      ctx.beginPath();
      ctx.arc(-7.5, -7, 3 + antPulse * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // cabecinha redonda (quadradinha de metal no robô),
    // com o mesmo degradê de volume do corpo
    {
      const headGrad = ctx.createLinearGradient(-2, -12, 16, 12);
      headGrad.addColorStop(0, furHi);
      headGrad.addColorStop(0.52, fur);
      headGrad.addColorStop(1, furLo);
      ctx.fillStyle = headGrad;
    }
    ctx.strokeStyle = furDark;
    ctx.lineWidth = 2;
    if (robot) {
      this.roundRect(-5, -13, 26, 26, 8);
      ctx.fill();
      ctx.stroke();
      // brilho do metal na parte de trás da cabeça
      ctx.fillStyle = "rgba(255,255,255,.45)";
      this.roundRect(-5, -13, 9, 26, 8);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(8, 0, 13.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    if (fox && !master) {
      // focinho e bochecha brancos da raposa, na frente da cabeça
      ctx.fillStyle = "#fff7ed";
      ctx.beginPath();
      ctx.ellipse(14.5, 0, 6.4, 8.6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!panda && !white && !master) {
      ctx.fillStyle = "rgba(255,255,255,.14)";
      ctx.beginPath();
      ctx.ellipse(4.5, -5.5, 5.6, 3.2, 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (white && !master) {
      // manchinha cinza na cabecinha da gatinha
      ctx.fillStyle = "#e2e8f0";
      ctx.beginPath();
      ctx.ellipse(2.5, 6.5, 4.6, 3.4, -0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    if (panda) {
      // manchas pretas dos olhos do panda
      for (const side of [-1, 1]) {
        ctx.fillStyle = master ? "#92400e" : "#17181d";
        ctx.beginPath();
        ctx.ellipse(13.5, side * 5, 4.6, 3.1, side * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(14.6, side * 4.6, 1.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = eye;
        ctx.beginPath();
        ctx.arc(15.1, side * 4.6, 1, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (robot) {
      // visor escuro do robô com os dois olhos ciano brilhando
      ctx.fillStyle = "#0b1220";
      ctx.strokeStyle = master ? "#92400e" : "#22d3ee";
      ctx.lineWidth = 1.6;
      this.roundRect(9.5, -9.5, 10.5, 19, 5);
      ctx.fill();
      ctx.stroke();
      ctx.save();
      ctx.shadowColor = master ? "#facc15" : "#22d3ee";
      ctx.shadowBlur = this.shadowBlurFor(7);
      ctx.fillStyle = master ? "#fde68a" : "#22d3ee";
      for (const side of [-1, 1]) {
        this.roundRect(13.5, side * 5 - 2.1, 4.6, 4.2, 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = "rgba(255,255,255,.9)";
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(14.6, side * 5 - 0.8, 0.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // olhos grandes do gatinho/raposa (amarelos no preto,
      // iguais aos da foto; azuis na branca; âmbar na raposa),
      // pupila fininha e sobrancelha de bravo
      for (const side of [-1, 1]) {
        ctx.fillStyle = eye;
        ctx.strokeStyle = furDark;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(15.6, side * 5.4, 3.7, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#0b0b0d";
        ctx.beginPath();
        ctx.ellipse(16.5, side * 5.4, 1, 2.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,.9)";
        ctx.beginPath();
        ctx.arc(15, side * 5.4 - 1.2, 0.95, 0, Math.PI * 2);
        ctx.fill();
        // sobrancelha inclinada de bravo
        ctx.strokeStyle = white && !master ? "#94a3b8" : furDark;
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.moveTo(11.8, side * 8.6);
        ctx.lineTo(17.4, side * 6.4);
        ctx.stroke();
      }
      // bigodinhos (só dos gatinhos; a raposa não tem)
      if (!fox) {
        ctx.strokeStyle = white && !master ? "rgba(100,116,139,.75)" : "rgba(255,255,255,.55)";
        ctx.lineWidth = 0.9;
        for (const side of [-1, 1]) {
          for (const off of [-1.6, 0.6]) {
            ctx.beginPath();
            ctx.moveTo(16.5, side * 2.6 + off * 0.4);
            ctx.lineTo(22.5, side * (5.6 + off));
            ctx.stroke();
          }
        }
      }
    }

    // narizinho (rosa nos gatinhos/panda, preto e maior na
    // raposa) + boquinha; no robô é a gradezinha da boca
    if (robot) {
      // boquinha de luz neon na frente do visor
      ctx.save();
      ctx.shadowColor = master ? "#facc15" : "#22d3ee";
      ctx.shadowBlur = this.shadowBlurFor(6);
      ctx.strokeStyle = master ? "#fde68a" : "#22d3ee";
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(19.2, -2.6);
      ctx.lineTo(19.2, 2.6);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = nose;
      ctx.beginPath();
      ctx.moveTo(19.6, fox ? -2.4 : -1.7);
      ctx.lineTo(19.6, fox ? 2.4 : 1.7);
      ctx.lineTo(fox ? 16.8 : 17.4, 0);
      ctx.closePath();
      ctx.fill();
    }
    if (!robot) {
      ctx.strokeStyle =
        panda || white || fox ? "rgba(15,23,42,.55)" : "rgba(255,255,255,.4)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(17.4, 0);
      ctx.quadraticCurveTo(15.8, -1.6, 14.6, -0.8);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(17.4, 0);
      ctx.quadraticCurveTo(15.8, 1.6, 14.6, 0.8);
      ctx.stroke();
    }

    if (white) {
      // lacinho rosa na orelha da gatinha
      ctx.fillStyle = master ? "#f59e0b" : "#ec4899";
      ctx.strokeStyle = master ? "#92400e" : "#be185d";
      ctx.lineWidth = 1.1;
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(1.5, -13.5);
        ctx.lineTo(1.5 + dir * 5.4, -16.6);
        ctx.lineTo(1.5 + dir * 5.4, -10.6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(1.5, -13.5, 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (master) {
      // coroa dourada do Mestre também no bichinho
      ctx.save();
      ctx.shadowColor = "#facc15";
      ctx.shadowBlur = this.shadowBlurFor(24 + Math.sin(this.time * 6) * 7);
      ctx.fillStyle = "#facc15";
      ctx.strokeStyle = "#92400e";
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.45;
        const bx = 8 + Math.cos(a) * 11.6;
        const by = Math.sin(a) * 11.6;
        const tx = 8 + Math.cos(a) * 17;
        const ty = Math.sin(a) * 17;
        const px = Math.cos(a + Math.PI / 2) * 3.6;
        const py = Math.sin(a + Math.PI / 2) * 3.6;
        ctx.beginPath();
        ctx.moveTo(bx + px, by + py);
        ctx.lineTo(tx, ty);
        ctx.lineTo(bx - px, by - py);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(tx, ty, 2.3, 0, Math.PI * 2);
        ctx.fillStyle = "#fff3b0";
        ctx.fill();
        ctx.fillStyle = "#facc15";
      }
      ctx.beginPath();
      ctx.arc(8, 0, 12.6, 0, Math.PI * 2);
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 3.6;
      ctx.stroke();
      ctx.restore();
    }

    this.drawCharacterVolume(p);
    if (p.flash > 0) {
      // piscada vermelha ao tomar tiro, igual ao soldado
      ctx.globalAlpha = Math.min(0.62, p.flash * 3);
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.ellipse(2, 0, 21, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = Math.min(0.55, p.flash * 2.6);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(2, 0, 12, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      const rel = p.hitAngle - p.aim;
      ctx.globalAlpha = Math.min(0.9, p.flash * 4.2);
      ctx.strokeStyle = "#f87171";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(2, 0, 24, 23, 0, rel - 0.75, rel + 0.75);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // bolhinha de emoji em cima do personagem (comunicação no
  // online), com animação estilo Clash Royale: nasce grande com
  // pulinho elástico (passa do tamanho e volta), cada emoji se
  // mexe do seu jeito — 😡 treme de bravo, 😎 balança de boa,
  // 😭 chora com lágrimas caindo, 🤣 se sacode de rir — e no
  // fim encolhe e some
  private drawEmojiBubble(p: Player) {
    if (!p.emoji || p.emojiT <= 0) return;
    const ctx = this.ctx;
    const age = 2.4 - p.emojiT;
    // pulinho elástico de entrada (overshoot) + encolhida de saída
    let pop: number;
    if (age < 0.16) pop = 0.3 + (age / 0.16) * 1.05;
    else if (age < 0.3) pop = 1.35 - ((age - 0.16) / 0.14) * 0.42;
    else if (age < 0.42) pop = 0.93 + ((age - 0.3) / 0.12) * 0.1;
    else pop = 1.03;
    if (p.emojiT < 0.3) pop *= Math.max(0.2, p.emojiT / 0.3);
    const alpha = p.emojiT < 0.35 ? Math.max(0, p.emojiT / 0.35) : 1;
    // movimento de cada emoji
    let wiggleX = 0;
    let wiggleY = 0;
    let tilt = 0;
    let squashX = 1;
    let squashY = 1;
    const t = age * 10;
    if (p.emoji === "😡") {
      wiggleX = Math.sin(t * 3.1) * 2.6;
      tilt = Math.sin(t * 2.6) * 0.09;
      const pulse = 1 + Math.sin(t * 2.2) * 0.05;
      squashX = pulse;
      squashY = pulse;
    } else if (p.emoji === "😎") {
      wiggleY = Math.abs(Math.sin(age * 5.2)) * -5;
      tilt = Math.sin(age * 5.2) * 0.13;
    } else if (p.emoji === "😭") {
      wiggleY = Math.sin(age * 6.5) * 2.6;
      tilt = Math.sin(age * 3.4) * 0.06;
      squashY = 1 + Math.sin(age * 6.5) * 0.04;
    } else {
      // 🤣 se sacode de rir
      wiggleY = Math.abs(Math.sin(age * 11)) * -4.5;
      tilt = Math.sin(age * 11) * 0.2;
      squashX = 1 + Math.sin(age * 11) * 0.05;
      squashY = 1 - Math.sin(age * 11) * 0.05;
    }
    const float = Math.min(8, age * 7);
    const bx = p.x + wiggleX;
    const by = p.y + this.up() * (p.r + 44 + float) + wiggleY * -this.up();
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(bx, by);
    ctx.scale(pop * squashX, pop * squashY);
    // bolha branca com rabinho apontando pro personagem
    // (vermelhinha quando é o emoji bravo)
    ctx.fillStyle = p.emoji === "😡" ? "rgba(255,237,237,.97)" : "rgba(255,255,255,.96)";
    ctx.strokeStyle = p.emoji === "😡" ? "rgba(220,38,38,.55)" : "rgba(15,23,42,.35)";
    ctx.lineWidth = 2.2;
    ctx.shadowColor = "rgba(0,0,0,.45)";
    ctx.shadowBlur = this.shadowBlurFor(12);
    ctx.shadowOffsetY = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 29, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.beginPath();
    const tailDir = -this.up();
    ctx.moveTo(-9, tailDir * 23);
    ctx.lineTo(0, tailDir * 39);
    ctx.lineTo(10, tailDir * 23);
    ctx.closePath();
    ctx.fill();
    // emoji girando/balançando dentro da bolha
    ctx.save();
    ctx.rotate(this.mirrored ? -tilt : tilt);
    ctx.font = "40px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    this.worldText(p.emoji, 0, 3);
    ctx.restore();
    if (p.emoji === "😭") {
      // lágrimas caindo dos lados da bolha
      ctx.fillStyle = "rgba(56,189,248,.9)";
      for (const side of [-1, 1]) {
        const drop = (age * 46 + (side < 0 ? 0 : 14)) % 30;
        const dx = side * 21;
        const dy = tailDir * (6 + drop);
        ctx.globalAlpha = alpha * Math.max(0, 1 - drop / 30);
        ctx.beginPath();
        ctx.moveTo(dx, dy - tailDir * 6);
        ctx.quadraticCurveTo(dx + 4.4, dy + tailDir * 2, dx, dy + tailDir * 5.4);
        ctx.quadraticCurveTo(dx - 4.4, dy + tailDir * 2, dx, dy - tailDir * 6);
        ctx.fill();
      }
      ctx.globalAlpha = alpha;
    }
    if (p.emoji === "😡") {
      // veinha de raiva pulsando no canto da bolha
      const veinPulse = 0.75 + Math.sin(t * 2.4) * 0.3;
      ctx.strokeStyle = `rgba(220,38,38,${0.85 * veinPulse})`;
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      const vx = 21;
      const vy = -tailDir * 21;
      for (const a of [0.4, 1.25, 2.1, 2.95]) {
        ctx.beginPath();
        ctx.moveTo(vx, vy);
        ctx.lineTo(vx + Math.cos(a) * 8 * veinPulse, vy + Math.sin(a) * 8 * veinPulse);
        ctx.stroke();
      }
    }
    ctx.restore();
    ctx.textBaseline = "alphabetic";
  }

  // barra de vida (sempre acima do personagem na tela de quem vê)
  private drawHealthBar(p: Player) {
    const ctx = this.ctx;
    const master = p.reward === 2;
    // b20270101-41: barrinha acompanha o personagem ~20%
    // menor (um pouco menos que 20% pra vida continuar
    // fácil de ler no celular)
    // b20270101-53: barrinha ~15% mais curta junto com o
    // personagem menor (não os 20% inteiros, pra vida
    // continuar fácil de ler no celular)
    const bw =
      p.character === "bebe-stive"
        ? this.opts.mode === "local"
          ? 44
          : 40
        : isSpriteCharacter(p.character)
          ? this.opts.mode === "local"
            ? 48
            : 45
          : p.character === "soldado-humano"
            ? this.opts.mode === "local"
              ? 37
              : 34
            : this.opts.mode === "local"
              ? 53
              : 48;
    const bx = p.x - bw / 2;
    // b20270101-25: os dois agora são vistos de cima, com
    // o corpo encurtado — a barra desce junto, coladinha
    // acima do topo da cabeça, sem flutuar longe. Na -26
    // o Bebê ficou 20% menor e a barra dele desceu e
    // encurtou junto; a do Cão não mudou
    // sprite maior (b20270101-44): a barra sobe junto com
    // o topo da cabeça, coladinha acima dela sem cobrir o
    // rosto — Bebê um pouco menos (cabeça mais baixa)
    // b20270101-52: personagem menor, a barra desce junto
    // pra continuar coladinha acima da cabeça
    // b20270101-53: desce mais um pouco, acompanhando os
    // ~20% a menos do desenho
    const uprightLift =
      p.character === "bebe-stive"
        ? 22
        : p.character === "soldado-humano"
          ? 17
          : isSpriteCharacter(p.character)
            ? 27
            : 22;
    // vermelho do X1 Local girado 180°: a cabeça dele fica
    // pro centro da tela, então a barra vai do lado da
    // cabeça (embaixo na tela), não em cima dos pezinhos
    const localOpp = this.opts.mode === "local" && p === this.opp;
    const by = localOpp
      ? p.y + (p.r + uprightLift)
      : p.y + this.up() * (p.r + uprightLift) - (this.mirrored ? 0 : 8);
    ctx.fillStyle = "rgba(2,6,23,.78)";
    this.roundRect(bx - 1.5, by - 1.5, bw + 3, 11, 4);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.55)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = p.hp > 35 ? "#4ade80" : "#f87171";
    if (p.hp > 0) {
      this.roundRect(bx, by, (bw * Math.max(0, p.hp)) / 100, 8, 3);
      ctx.fill();
    }
    if (p.reward > 0) {
      // selinho do prêmio junto da vida: coroa do Mestre, gema do Diamante
      ctx.font = "15px system-ui";
      ctx.textAlign = "center";
      ctx.fillText(master ? "👑" : "💎", bx + bw + 13, by + 8);
    }
  }

  // onde e em que tamanho a arena é desenhada.
  // b20270102-2 (dono: "Ficou muito pequeno" + foto de
  // referência "Assim"): Robô/Duo/online em tela em pé —
  // arena LARGA igual à foto, quase de borda a borda
  // (6px de respiro de cada lado pro chão claro do tema
  // aparecer), encostada logo abaixo da barrinha do
  // placar (ARENA_TOP) e terminando a ~76% da altura da
  // tela; a faixa de baixo (24%) é só pros botões, todos
  // fora da arena (o conjunto encolhe junto em tela mais
  // baixa, ver controlFit). A arena estica na largura pra
  // ocupar a tela igual à foto em vez de encolher no meio
  // com faixa larga dos lados. Tela deitada (largura
  // maior que a altura) mantém a arena centralizada de
  // antes, senão ela encolhia demais. Mesmo celular: a
  // arena estica
  // até encostar nas bordas — largura toda e altura toda
  // abaixo da barrinha do placar, sem sobra embaixo —
  // porque com a escala única ela ficava pequena demais
  // pros dois. O esticamento tem teto (30%): em tela
  // muito alta ou deitada ela para de deformar e só
  // centraliza o que sobrar.
  private arenaView() {
    if (this.expanded) {
      // expandido: arena encostando nas bordas (largura e altura
      // toda, barrinha do placar por cima), mesmo teto de
      // esticamento do mesmo celular pra não deformar demais
      const base = Math.min(this.W / AW, this.H / AH);
      const cap = base * 1.3;
      return {
        sx: Math.min(this.W / AW, cap),
        sy: Math.min(this.H / AH, cap),
        cx: this.W / 2,
        cy: this.H / 2,
      };
    }
    if (this.opts.mode !== "local") {
      if (this.W >= this.H) {
        const s = Math.min(
          this.W / AW,
          Math.max(200, this.H - HUD_SPACE * 2) / AH,
        );
        return { sx: s, sy: s, cx: this.W / 2, cy: this.H / 2 };
      }
      // b20270102-2: largura quase de borda a borda e
      // fundo da arena a ~76% da altura, entre as linhas
      // verdes que o dono desenhou na foto
      // o dono mandou — sem travar a largura na altura
      // (era isso que deixava a arena pequena no meio, com
      // areia sobrando dos lados, na -1). Os botões padrão
      // cabem na faixa de baixo porque encolhem junto
      // (controlFit: topo do escudo ~8px abaixo do fundo
      // da arena); layout salvo do editor é escolha do
      // dono e continua valendo onde ele pôs.
      const sx = (this.W - 12) / AW;
      const availH = Math.max(120, this.H * ARENA_BOTTOM_FRAC - ARENA_TOP);
      const sy = availH / AH;
      return {
        sx,
        sy,
        cx: this.W / 2,
        cy: ARENA_TOP + (AH * sy) / 2,
      };
    }
    const availH = Math.max(200, this.H - HUD_SPACE);
    const base = Math.min(this.W / AW, availH / AH);
    const cap = base * 1.3;
    return {
      sx: Math.min(this.W / AW, cap),
      sy: Math.min(availH / AH, cap),
      cx: this.W / 2,
      cy: HUD_SPACE + availH / 2,
    };
  }

  // Selo de verificado de influenciador, desenho próprio do Rush
  // Strike: só o hexágono vinho de borda dourada com o V dourado,
  // brilho varrendo o hexágono e glow pulsante — sem asa (pedido
  // do dono, 2026-12-27: "Tira a asa e deixa só o verificado e
  // depois o nome", valendo pra barrinha do topo, anúncio da
  // rodada e pílula do placar). (cx, cy) é o centro, `size` a
  // altura do selinho, nas coordenadas da tela do HUD. O desenho
  // abaixo usa as coordenadas antigas do hexágono (centro em
  // 21.5, 7.5; 11.4 × 13.4), recentrado e escalado pra `size`.
  private drawVerifiedBadge(cx: number, cy: number, size: number) {
    const ctx = this.ctx;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const now = performance.now();
    const pulse = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(now / 380);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(size / 14.6, size / 14.6);
    ctx.translate(-21.5, -7.5);
    ctx.shadowColor = `rgba(250,204,21,${0.45 + pulse * 0.4})`;
    ctx.shadowBlur = this.shadowBlurFor((2 + pulse * 3) * (14.6 / size));
    // hexágono vinho com borda dourada
    const gold = ctx.createLinearGradient(15, 0, 28, 15);
    gold.addColorStop(0, "#fef08a");
    gold.addColorStop(0.45, "#f59e0b");
    gold.addColorStop(1, "#b45309");
    const hex = (pts: [number, number][]) => {
      const path = new Path2D();
      pts.forEach(([x, y], i) =>
        i === 0 ? path.moveTo(x, y) : path.lineTo(x, y),
      );
      path.closePath();
      return path;
    };
    ctx.fillStyle = gold;
    ctx.fill(
      hex([
        [21.5, 0.8],
        [27.2, 4.1],
        [27.2, 10.9],
        [21.5, 14.2],
        [15.8, 10.9],
        [15.8, 4.1],
      ]),
    );
    const inner = hex([
      [21.5, 2.6],
      [25.7, 5],
      [25.7, 10],
      [21.5, 12.4],
      [17.3, 10],
      [17.3, 5],
    ]);
    const wine = ctx.createLinearGradient(17, 2, 25, 13);
    wine.addColorStop(0, "#7f1d1d");
    wine.addColorStop(1, "#2a0505");
    ctx.fillStyle = wine;
    ctx.fill(inner);
    // brilho varrendo o hexágono de tempos em tempos
    if (!reduced) {
      const phase = (now % 2400) / 2400;
      if (phase > 0.52 && phase < 0.9) {
        const t = (phase - 0.52) / 0.38;
        ctx.save();
        ctx.clip(inner);
        ctx.translate(10 + t * 24, 7.5);
        ctx.rotate(0.32);
        ctx.fillStyle = `rgba(255,255,255,${0.55 * Math.sin(t * Math.PI)})`;
        ctx.fillRect(-2.5, -12, 5, 24);
        ctx.restore();
      }
    }
    // V dourado
    ctx.strokeStyle = gold;
    ctx.lineWidth = 2.3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = "rgba(0,0,0,0.7)";
    ctx.shadowBlur = this.shadowBlurFor(0.8);
    ctx.shadowOffsetY = 0.5;
    ctx.beginPath();
    ctx.moveTo(18.7, 4.9);
    ctx.lineTo(21.5, 10.4);
    ctx.lineTo(24.3, 4.9);
    ctx.stroke();
    ctx.restore();
  }

  // Barrinha própria no topo, fora da arena: nomes, vida, placar e
  // bolinhas dos rounds. Ela fica entre os botões da tela (pausa e
  // tela cheia pequenininhos à esquerda; código da sala à direita
  // no online), sem ficar atrás deles. O FPS mora pequenininho no
  // canto inferior esquerdo dela, abaixo do nome/vida do jogador
  // local, fora da arena em todos os modos (pedido do dono).
  private drawHUD() {
    const ctx = this.ctx;
    const leftReserve = this.opts.mode === "local" ? 8 : 104;
    const rightReserve = this.opts.mode === "online" ? 92 : 8;
    const barW = Math.min(this.W - leftReserve - rightReserve, 560);
    const barX = Math.max(leftReserve, (this.W - barW) / 2);
    // no expandido a arena passa atrás da barrinha: mais transparente
    // pra não esconder o soldado que nasce lá em cima
    ctx.fillStyle = this.expanded ? "rgba(6,9,20,.55)" : "rgba(6,9,20,.82)";
    this.roundRect(barX, 4, barW, 54, 15);
    ctx.fill();
    ctx.strokeStyle = "rgba(165,180,252,.4)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    if (this.opts.showFps !== false) {
      // FPS pequenininho e discreto no canto inferior esquerdo do
      // placar, abaixo do nome/vida do jogador local: sem pílula,
      // sem cobrir nome, vida, bolinhas nem os números do placar.
      // Verde liso, amarelo ok, vermelho travando. Desligado nas
      // Configurações, nem desenha.
      const fpsNow = Math.round(Math.min(240, this.fpsShown));
      ctx.textAlign = "left";
      ctx.font = "800 8px system-ui";
      ctx.fillStyle = fpsNow >= 85 ? "#4ade80" : fpsNow >= 50 ? "#fde047" : "#f87171";
      ctx.fillText(`${fpsNow} FPS`, barX + 7, 54);
    }
    // respiro de verdade entre o bloco do nome e o número grande
    // do placar: nome mais pra fora, número mais junto do ×
    const nameOff = Math.min(112, barW * 0.34);
    const scoreOff = Math.min(29, barW * 0.105);
    const cx = barX + barW / 2;
    ctx.textAlign = "center";
    const duo = this.opts.mode === "duo";
    const teamHp = (team: 0 | 1) =>
      this.players
        .filter((q) => q.team === team)
        .reduce((sum, q) => sum + Math.max(0, q.hp), 0) / 2;
    const sides = [
      {
        p: this.me,
        hp: duo ? teamHp(0) : this.me.hp,
        label: duo ? "TEU DUO" : this.myDisplayName(),
        dir: -1,
        // bot/mesmo celular: selo só do dono do perfil; o vermelho
        // do mesmo celular não é perfil nenhuma, sem selo
        verified: !!this.opts.myVerified,
      },
      {
        p: this.opp,
        hp: duo ? teamHp(1) : this.opp.hp,
        label: duo ? "DUO RIVAL" : this.oppDisplayName(),
        dir: 1,
        verified: this.opts.mode === "online" && !!this.opts.oppVerified,
      },
    ];
    // nome comprido (ex.: o do perfil) encolhe um pouco a fonte e,
    // se ainda não couber no seu lado sem invadir o placar do
    // meio nem sair da barrinha, corta com reticências; quem tem
    // selo reserva o espacinho dele antes do nome
    const maxNameW = Math.max(
      46,
      Math.min((nameOff - scoreOff) * 2 - 40, barW - nameOff * 2 - 12),
    );
    for (const side of sides) {
      const nx = cx + side.dir * nameOff;
      const badgeW = side.verified ? 17 : 0;
      const cacheKey = `${side.label}|${Math.round(barW)}|${badgeW}`;
      let cachedLabel = this.hudLabelCache.get(cacheKey);
      if (!cachedLabel) {
        let nameSize = barW < 200 ? 12 : 13;
        ctx.font = `900 ${nameSize}px system-ui`;
        const labelW = ctx.measureText(side.label).width;
        if (labelW + badgeW > maxNameW) {
          nameSize = Math.max(
            11,
            (nameSize * Math.max(36, maxNameW - badgeW)) / labelW,
          );
          ctx.font = `900 ${nameSize}px system-ui`;
        }
        let shownLabel = side.label;
        if (ctx.measureText(shownLabel).width + badgeW > maxNameW) {
          while (
            shownLabel.length > 3 &&
            ctx.measureText(`${shownLabel}…`).width + badgeW > maxNameW
          ) {
            shownLabel = shownLabel.slice(0, -1);
          }
          shownLabel = `${shownLabel}…`;
        }
        cachedLabel = {
          shown: shownLabel,
          size: nameSize,
          width: ctx.measureText(shownLabel).width,
        };
        if (this.hudLabelCache.size > 24) this.hudLabelCache.clear();
        this.hudLabelCache.set(cacheKey, cachedLabel);
      }
      ctx.font = `900 ${cachedLabel.size}px system-ui`;
      const shownLabel = cachedLabel.shown;
      const shownW = cachedLabel.width;
      ctx.fillStyle = side.p.color;
      // verificado primeiro, depois o nome, centralizados juntos
      // no lado dele
      if (side.verified) {
        this.drawVerifiedBadge(nx - shownW / 2 - badgeW / 2 + 7.5, 15.5, 15);
      }
      ctx.fillText(shownLabel, nx + badgeW / 2, 20);
      // barrinha de vida embaixo do nome
      const hpW = Math.min(64, barW * 0.24);
      ctx.fillStyle = "rgba(2,6,23,.85)";
      this.roundRect(nx - hpW / 2 - 1, 24, hpW + 2, 8, 4);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.4)";
      ctx.lineWidth = 1;
      ctx.stroke();
      if (side.hp > 0) {
        ctx.fillStyle = side.hp > 35 ? "#4ade80" : "#f87171";
        this.roundRect(nx - hpW / 2, 25, (hpW * Math.max(0, side.hp)) / 100, 6, 3);
        ctx.fill();
      }
      // bolinhas dos rounds vencidos
      const pipGap = Math.min(12, barW * 0.045);
      for (let s2 = 0; s2 < WIN_SCORE; s2++) {
        const px2 = nx + (s2 - (WIN_SCORE - 1) / 2) * pipGap;
        ctx.beginPath();
        ctx.arc(px2, 43, Math.min(4.2, pipGap * 0.38), 0, Math.PI * 2);
        if (s2 < side.p.score) {
          ctx.fillStyle = side.p.color;
          ctx.fill();
        } else {
          ctx.strokeStyle = "rgba(255,255,255,.35)";
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
      }
      ctx.font = "900 26px system-ui";
      ctx.fillStyle = side.p.color;
      ctx.fillText(String(side.p.score), cx + side.dir * scoreOff, 34);
    }
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "900 16px system-ui";
    ctx.fillText("×", cx, 32);
    // contador de rodadas embaixo do placar (primeiro a 4 =
    // melhor de 7): online o número vem do servidor; local/bot
    // é o placar somado + 1, menos no anúncio de fim de rodada/
    // partida, em que o ponto já entrou e vale a rodada que
    // acabou de terminar
    const maxRounds = WIN_SCORE * 2 - 1;
    const roundNow =
      this.opts.mode === "online"
        ? Math.max(1, this.round)
        : this.phase === "roundEnd" || this.phase === "matchEnd"
          ? Math.max(1, this.me.score + this.opp.score)
          : this.me.score + this.opp.score + 1;
    ctx.font = "900 10px system-ui";
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(`RODADA ${Math.min(roundNow, maxRounds)}/${maxRounds}`, cx, 46);
    ctx.font = "700 7.5px system-ui";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText(`PRIMEIRO A ${WIN_SCORE}`, cx, 55);
  }

  // texto do botão virado pra quem joga da ponta de cima ler certo
  private controlText(text: string, x: number, y: number, flip: boolean) {
    const ctx = this.ctx;
    // contorno escuro em vez de sombra borrada
    // (b20270101-41): shadowBlur em 5 rótulos a cada
    // quadro (10 no X1 Local) pesava no celular fraco;
    // o contorno lê igual ou melhor e custa quase nada
    ctx.save();
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(2,6,23,.85)";
    ctx.lineWidth = 3;
    if (!flip) {
      ctx.strokeText(text, x, y);
      ctx.fillText(text, x, y);
    } else {
      ctx.translate(x, y);
      ctx.rotate(Math.PI);
      ctx.strokeText(text, 0, 0);
      ctx.fillText(text, 0, 0);
    }
    ctx.restore();
  }

  private drawControls(p: Player) {
    const ctx = this.ctx;
    // raios dos botões (maiores no mesmo celular, ver controlSizes);
    // k acompanha os ícones e rótulos dentro deles
    const sz = this.controlSizes();
    // k muda por botão: acompanha o tamanho escolhido no editor
    let k = sz.kJoy;
    const FIRE_R = sz.fire;
    const JOY_R = sz.joy;
    const SHIELD_BTN_R = sz.shield;
    const KIT_R = sz.kit;
    const local = this.opts.mode === "local";
    const flip = local && p === this.opp;
    const b = this.buttonsFor(p);
    // transparência dos botões (padrão 45%, escolhida no editor):
    // multiplica a força de tudo que é botão (fundo, borda, ícone
    // e rótulo); menor = mais transparente.
    // Durante o anúncio da rodada e a contagem 3, 2, 1 os
    // botões esmaecem pra 0.4 e o centro da tela manda.
    const bannerDim =
      this.phase === "countdown" || this.phase === "roundEnd" ? 0.4 : 1;
    const controlsOpacity =
      clamp(this.opts.controlsOpacity ?? 0.45, 0.25, 1) * bannerDim;
    const setAlpha = (v: number) => {
      ctx.globalAlpha = clamp(v * controlsOpacity, 0, 1);
    };
    const jx = p.joy.active ? p.joy.ox : b.jx;
    const jy = p.joy.active ? p.joy.oy : b.jy;
    // Analógico, botão de atirar e escudo bem transparentes: dá pra ver a
    // arena e o soldado atrás deles, sem perder onde cada botão fica.
    setAlpha(1);
    ctx.fillStyle = "rgba(15,23,42,.20)";
    ctx.beginPath();
    ctx.arc(jx, jy, JOY_R, 0, Math.PI * 2);
    ctx.fill();
    setAlpha(0.45);
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    const kx = jx + (p.joy.active ? p.joy.dx * JOY_R * 0.55 : 0);
    const ky = jy + (p.joy.active ? p.joy.dy * JOY_R * 0.55 : 0);
    setAlpha(0.42);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(kx, ky, 24 * k, 0, Math.PI * 2);
    ctx.fill();
    setAlpha(1);
    ctx.fillStyle = "rgba(255,255,255,.35)";
    ctx.beginPath();
    ctx.arc(kx - 6 * k, ky - 7 * k, 7 * k, 0, Math.PI * 2);
    ctx.fill();
    k = sz.kFire;
    // botão de atirar: redondo grande, fundo translúcido, anel
    // grosso na cor do jogador e anel branco fino por dentro —
    // sem nada no meio (o dono mandou tirar a mira do centro)
    if (p.firing || p.keyFire) {
      setAlpha(0.5);
      ctx.fillStyle = p.color;
    } else {
      setAlpha(1);
      ctx.fillStyle = "rgba(15,23,42,.30)";
    }
    ctx.beginPath();
    ctx.arc(b.fx, b.fy, FIRE_R, 0, Math.PI * 2);
    ctx.fill();
    setAlpha(0.85);
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 4;
    ctx.stroke();
    setAlpha(0.4);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(b.fx, b.fy, FIRE_R - 5.5, 0, Math.PI * 2);
    ctx.stroke();
    if (p.locked) {
      setAlpha(0.7);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(b.fx, b.fy, FIRE_R + 5 + Math.sin(this.time * 10) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    setAlpha(0.95);
    ctx.font = `900 ${Math.round(11 * k)}px system-ui`;
    ctx.fillStyle = p.color;
    // X1 Local: o rótulo vai dentro do círculo, na borda do
    // lado de quem joga — fora ele caía na borda da tela
    // (azul) ou em cima do placar/escudo (vermelho)
    this.controlText(
      "ATIRAR",
      b.fx,
      local
        ? b.fy + (flip ? -1 : 1) * (FIRE_R - 11)
        : flip
          ? b.fy + FIRE_R + 15
          : b.fy + FIRE_R + 17,
      flip,
    );
    // botão do escudo: anel de recarga ao redor do botão mostra
    // a vida dele (cheio = inteiro, esvazia conforme apanha e
    // enche enquanto recarrega desligado) e brilha quando tá
    // pronto pra usar — sem selo de ✓ nem número por cima.
    k = sz.kShield;
    const shieldFrac = clamp(p.shieldHp / SHIELD_MAX_HP, 0, 1);
    const shieldOn = p.shieldOn;
    const shieldCharging = !shieldOn && p.shieldHp < SHIELD_MIN_HP;
    const shieldReady = !shieldOn && !shieldCharging;
    setAlpha(1);
    ctx.fillStyle =
      p.shieldFlash > 0 || shieldOn
        ? "rgba(56,189,248,.42)"
        : shieldCharging
          ? "rgba(69,26,3,.4)"
          : "rgba(8,47,73,.26)";
    ctx.beginPath();
    ctx.arc(b.gx, b.gy, SHIELD_BTN_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = shieldCharging ? "rgba(251,191,36,.55)" : "rgba(125,211,252,.65)";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // anel de recarga ao redor: trilho apagado + arco enchendo;
    // pronto (ou ligado) ganha brilho sutil pulsante
    {
      const ringR = SHIELD_BTN_R + 3.5;
      const reduced = this.reducedMotion;
      const pulse = reduced ? 0.5 : 0.5 + 0.5 * Math.sin(this.time * 5);
      setAlpha(0.35);
      ctx.strokeStyle = "rgba(125,211,252,.5)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(b.gx, b.gy, ringR, 0, Math.PI * 2);
      ctx.stroke();
      if (shieldFrac > 0) {
        setAlpha(shieldCharging ? 0.75 : 0.95);
        ctx.strokeStyle = shieldCharging
          ? "#fbbf24"
          : shieldFrac > 0.5
            ? "#7dd3fc"
            : shieldFrac > 0.25
              ? "#fbbf24"
              : "#f87171";
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        if (shieldReady || shieldOn) {
          ctx.shadowColor = "rgba(56,189,248,.9)";
          ctx.shadowBlur = this.shadowBlurFor(7 + pulse * 7);
        }
        ctx.beginPath();
        ctx.arc(
          b.gx,
          b.gy,
          ringR,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * shieldFrac,
        );
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
      if (shieldReady) {
        setAlpha(0.16 + pulse * 0.14);
        ctx.strokeStyle = "#bae6fd";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(b.gx, b.gy, ringR + 4.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // ícone de escudo desenhado (sem emoji, igual nos dois celulares)
    ctx.save();
    // X1 Local: ícone um pouco pra cima (pro centro da tela no
    // vermelho) pra abrir espaço pro rótulo dentro do círculo
    ctx.translate(b.gx, local ? b.gy + (flip ? 4 : -4) : b.gy);
    if (flip) ctx.rotate(Math.PI);
    setAlpha(shieldCharging ? 0.35 : 0.85);
    const shieldPath = (w: number, h: number) => {
      ctx.beginPath();
      ctx.moveTo(0, -h / 2);
      ctx.quadraticCurveTo(w / 2, -h / 2 + 3, w / 2, -h * 0.12);
      ctx.quadraticCurveTo(w / 2, h * 0.28, 0, h / 2);
      ctx.quadraticCurveTo(-w / 2, h * 0.28, -w / 2, -h * 0.12);
      ctx.quadraticCurveTo(-w / 2, -h / 2 + 3, 0, -h / 2);
      ctx.closePath();
    };
    shieldPath(34 * k, 40 * k);
    ctx.fillStyle = "#0284c7";
    ctx.fill();
    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    shieldPath(24 * k, 30 * k);
    ctx.fillStyle = "rgba(125,211,252,.75)";
    ctx.fill();
    ctx.strokeStyle = "rgba(240,249,255,.8)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // raio no meio do escudo
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(3.5 * k, -10 * k);
    ctx.lineTo(-4.5 * k, 2 * k);
    ctx.lineTo(-0.5 * k, 2 * k);
    ctx.lineTo(-3.5 * k, 10.5 * k);
    ctx.lineTo(4.5 * k, -2 * k);
    ctx.lineTo(0.5 * k, -2 * k);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    setAlpha(shieldCharging ? 0.55 : 0.85);
    ctx.font = `900 ${Math.round(11 * k)}px system-ui`;
    ctx.fillStyle = "#7dd3fc";
    this.controlText(
      "ESCUDO",
      b.gx,
      local
        ? b.gy + (flip ? -1 : 1) * (SHIELD_BTN_R - 7)
        : b.gy + SHIELD_BTN_R + 15,
      flip,
    );
    k = sz.kKit;
    const hasKit = p.kits > 0;
    const kitReady = hasKit && p.hp < 100;
    if (kitReady && p.hp < 45) {
      // vida baixa: anel pulsando pra lembrar do kit
      ctx.strokeStyle = "rgba(74,222,128,.85)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(b.kx, b.ky, KIT_R + 4 + Math.sin(this.time * 8) * 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = p.kitFlash > 0 ? "rgba(74,222,128,.9)" : "rgba(5,46,22,.55)";
    ctx.beginPath();
    ctx.arc(b.kx, b.ky, KIT_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hasKit ? "#4ade80" : "rgba(148,163,184,.6)";
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.save();
    ctx.translate(b.kx, flip ? b.ky - 1 : b.ky + 1);
    if (flip) ctx.rotate(Math.PI);
    ctx.scale(0.75 * k, 0.75 * k);
    setAlpha(kitReady ? 0.95 : 0.45);
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 3.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, -11, 7, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = "#e8eef6";
    this.roundRect(-17, -11, 34, 24, 6);
    ctx.fill();
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(-3, -6, 6, 15);
    ctx.fillRect(-7.5, -1.5, 15, 6);
    ctx.restore();
    setAlpha(0.95);
    ctx.fillStyle = hasKit ? "#15803d" : "#475569";
    const kitBadgeX = flip ? b.kx - KIT_R + 4 : b.kx + KIT_R - 4;
    const kitBadgeY = flip ? b.ky + KIT_R - 4 : b.ky - KIT_R + 4;
    ctx.beginPath();
    ctx.arc(kitBadgeX, kitBadgeY, 9.5 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#bbf7d0";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${Math.round(12 * k)}px system-ui`;
    this.controlText(String(p.kits), kitBadgeX, flip ? kitBadgeY - 4.5 * k : kitBadgeY + 4.5 * k, flip);
    // rótulo CURA abaixo, no mesmo estilo dos outros botões
    // (preso na borda de baixo pra nunca sair da tela)
    setAlpha(hasKit ? 0.92 : 0.55);
    ctx.font = `900 ${Math.round(11 * k)}px system-ui`;
    ctx.fillStyle = "#86efac";
    this.controlText(
      "CURA",
      b.kx,
      local
        ? b.ky + (flip ? -1 : 1) * (KIT_R + 12)
        : flip
          ? b.ky + KIT_R + 15
          : Math.min(this.H - 3, b.ky + KIT_R + 14),
      flip,
    );
    // botão da granada: laranja, com a contagem do round no
    // selo; apagado quando acabam as 3
    k = sz.kGrenade;
    const GRENADE_R = sz.grenade;
    const hasGrenade = p.grenades > 0;
    setAlpha(1);
    ctx.fillStyle =
      p.grenadeFlash > 0
        ? "rgba(251,146,60,.55)"
        : hasGrenade
          ? "rgba(67,20,7,.4)"
          : "rgba(30,27,24,.4)";
    ctx.beginPath();
    ctx.arc(b.nx, b.ny, GRENADE_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hasGrenade ? "#fb923c" : "rgba(148,163,184,.6)";
    ctx.lineWidth = 2.4;
    ctx.stroke();
    if (p.grenadeCool > 0 && hasGrenade) {
      // recarga do arremesso enchendo no anel
      ctx.strokeStyle = "rgba(253,230,138,.95)";
      ctx.lineWidth = 3.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(
        b.nx, b.ny, GRENADE_R - 3.5, -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * (1 - clamp(p.grenadeCool / GRENADE_COOL, 0, 1)),
      );
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(b.nx, b.ny);
    if (flip) ctx.rotate(Math.PI);
    setAlpha(hasGrenade ? 0.95 : 0.4);
    ctx.scale(k, k);
    ctx.fillStyle = "#4d7c0f";
    ctx.strokeStyle = "#1a2e05";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 3, 10, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "rgba(26,46,5,.85)";
    ctx.lineWidth = 1.8;
    for (const yy of [-2, 3, 8]) {
      ctx.beginPath();
      ctx.moveTo(-9.4, yy);
      ctx.lineTo(9.4, yy);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(0, 14);
    ctx.stroke();
    ctx.fillStyle = "#365314";
    this.roundRect(-4, -13, 8, 6, 1.8);
    ctx.fill();
    // alavanca do pino sem o anel branco: ele sobrava como uma
    // bolinha perto do número de granadas e poluía o botão
    ctx.strokeStyle = "#d6d3d1";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(3, -12);
    ctx.lineTo(8.5, -14.5);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,.4)";
    ctx.beginPath();
    ctx.ellipse(-3.6, -1, 2.6, 4.6, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    setAlpha(0.95);
    ctx.fillStyle = hasGrenade ? "#c2410c" : "#475569";
    const grenadeBadgeX = flip ? b.nx - GRENADE_R + 4 : b.nx + GRENADE_R - 4;
    const grenadeBadgeY = flip ? b.ny + GRENADE_R - 4 : b.ny - GRENADE_R + 4;
    ctx.beginPath();
    ctx.arc(grenadeBadgeX, grenadeBadgeY, 9.5 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffedd5";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = `900 ${Math.round(12 * k)}px system-ui`;
    this.controlText(String(p.grenades), grenadeBadgeX, flip ? grenadeBadgeY - 4.5 * k : grenadeBadgeY + 4.5 * k, flip);
    setAlpha(0.9);
    ctx.font = `900 ${Math.round(11 * k)}px system-ui`;
    ctx.fillStyle = "#fdba74";
    this.controlText(
      "GRANADA",
      b.nx,
      local
        ? b.ny + (flip ? 1 : -1) * (GRENADE_R + 10)
        : b.ny + GRENADE_R + 15,
      flip,
    );
    ctx.globalAlpha = 1;
  }

  // Camada estática: fundo, arena e coberturas. Vai pro cache fora da
  // tela e só é redesenhada quando uma parede quebra ou a tela muda —
  // é a parte mais pesada do desenho (gradientes, grade, ~56 coberturas).
  private drawStaticLayer() {
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    const apoc = this.arena === "pos-apocalipse";
    const port = this.arena === "porto-pirata";
    const base = this.arena === "classica";
    // b20270102-1: em volta da arena fica o chão CLARO do
    // tema de cada arena, sem escuro atrapalhando (dono
    // aprovou a prévia com areia clara em volta e os
    // botões fora da arena nessa faixa)
    const g = ctx.createLinearGradient(0, 0, 0, H);
    if (apoc) {
      // poeira e cinza clara da cidade destruída
      g.addColorStop(0, "#d8c3a5");
      g.addColorStop(0.5, "#c3a982");
      g.addColorStop(1, "#ab8d68");
    } else if (port) {
      // água clara do porto em volta do navio
      g.addColorStop(0, "#a8d8ec");
      g.addColorStop(0.5, "#7fbcd9");
      g.addColorStop(1, "#5da3c6");
    } else if (base) {
      // areia clara do deserto em volta da base
      g.addColorStop(0, "#f2d7ab");
      g.addColorStop(0.5, "#e7c28c");
      g.addColorStop(1, "#dbab72");
    } else {
      // chão de terra clara do ferro-velho
      g.addColorStop(0, "#d9cdb4");
      g.addColorStop(0.5, "#c2b294");
      g.addColorStop(1, "#a89474");
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // textura leve do chão em volta (pedrinhas/poeira na
    // terra e na areia, ondinhas na água do porto), tudo
    // com semente e só na camada parada em cache — a
    // arena cobre o meio e sobra nas margens e na faixa
    // dos botões, igual à prévia
    {
      const rndGround = seededRand(
        apoc ? 777 : port ? 888 : base ? 999 : 555,
      );
      if (port) {
        ctx.strokeStyle = "rgba(255,255,255,.35)";
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        for (let i = 0; i < 90; i++) {
          const wx = rndGround() * W;
          const wy = rndGround() * H;
          const wl = 12 + rndGround() * 26;
          ctx.beginPath();
          ctx.moveTo(wx - wl / 2, wy);
          ctx.quadraticCurveTo(wx, wy - 3 - rndGround() * 3, wx + wl / 2, wy);
          ctx.stroke();
        }
      } else {
        for (let i = 0; i < 300; i++) {
          const px = rndGround() * W;
          const py = rndGround() * H;
          const pr = 0.8 + rndGround() * 2.4;
          ctx.fillStyle =
            rndGround() < 0.5
              ? "rgba(101,72,40,.16)"
              : "rgba(255,246,224,.28)";
          ctx.beginPath();
          ctx.arc(px, py, pr, 0, Math.PI * 2);
          ctx.fill();
        }
        // pedrinhas maiores espalhadas
        for (let i = 0; i < 42; i++) {
          const px = rndGround() * W;
          const py = rndGround() * H;
          const pr = 2.5 + rndGround() * 5;
          ctx.fillStyle = "rgba(120,92,58,.30)";
          ctx.beginPath();
          ctx.ellipse(px, py, pr, pr * 0.62, rndGround() * Math.PI, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "rgba(255,240,210,.35)";
          ctx.beginPath();
          ctx.ellipse(px - pr * 0.25, py - pr * 0.3, pr * 0.55, pr * 0.3, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        // matinhos secos (deserto e apocalipse)
        if (base || apoc) {
          ctx.strokeStyle = "rgba(146,110,52,.55)";
          ctx.lineWidth = 1.4;
          ctx.lineCap = "round";
          for (let i = 0; i < 46; i++) {
            const px = rndGround() * W;
            const py = rndGround() * H;
            for (let b = -2; b <= 2; b++) {
              ctx.beginPath();
              ctx.moveTo(px, py);
              ctx.quadraticCurveTo(
                px + b * 2.4,
                py - 5 - rndGround() * 4,
                px + b * 4.2,
                py - 8 - rndGround() * 6,
              );
              ctx.stroke();
            }
          }
        }
      }
    }
    if (apoc) {
      // sol baixo e esfumaçado + silhueta de prédios destruídos no
      // horizonte (atrás da arena, aparece nas margens da tela)
      const sun = ctx.createRadialGradient(W / 2, H * 0.1, 4, W / 2, H * 0.1, Math.max(W, H) * 0.55);
      sun.addColorStop(0, "rgba(255,176,84,.55)");
      sun.addColorStop(0.35, "rgba(249,115,22,.28)");
      sun.addColorStop(1, "rgba(249,115,22,0)");
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, W, H);
      const rndSky = seededRand(31337);
      ctx.fillStyle = "rgba(104,78,56,.50)";
      let sx = -10;
      while (sx < W + 10) {
        const bw2 = 26 + rndSky() * 54;
        const bh2 = H * (0.05 + rndSky() * 0.13);
        // topo quebrado: dois degraus em vez de telhado reto
        ctx.beginPath();
        ctx.moveTo(sx, H * 0.24);
        ctx.lineTo(sx, H * 0.24 - bh2);
        ctx.lineTo(sx + bw2 * (0.35 + rndSky() * 0.3), H * 0.24 - bh2 - rndSky() * 14);
        ctx.lineTo(sx + bw2, H * 0.24 - bh2 * (0.45 + rndSky() * 0.4));
        ctx.lineTo(sx + bw2, H * 0.24);
        ctx.closePath();
        ctx.fill();
        // janelinhas: umas apagadas, uma ou outra ainda pegando fogo
        for (let i = 0; i < 7; i++) {
          const wx = sx + 4 + rndSky() * (bw2 - 9);
          const wy = H * 0.24 - bh2 + 6 + rndSky() * Math.max(8, bh2 - 14);
          ctx.fillStyle = rndSky() < 0.16 ? "rgba(255,150,50,.9)" : "rgba(70,50,32,.35)";
          ctx.fillRect(wx, wy, 3.5, 5);
        }
        ctx.fillStyle = "rgba(104,78,56,.50)";
        sx += bw2 + 3 + rndSky() * 16;
      }
    }
    if (port) {
      // lua dourada + silhueta de navios ancorados e farol no
      // horizonte, atrás da arena, aparecendo nas margens
      const moon = ctx.createRadialGradient(W / 2, H * 0.13, 4, W / 2, H * 0.13, Math.max(W, H) * 0.5);
      moon.addColorStop(0, "rgba(255,224,150,.75)");
      moon.addColorStop(0.3, "rgba(245,192,78,.28)");
      moon.addColorStop(1, "rgba(245,192,78,0)");
      ctx.fillStyle = moon;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "rgba(255,238,196,.96)";
      ctx.beginPath();
      ctx.arc(W / 2, H * 0.13, Math.min(W, H) * 0.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(230,205,150,.55)";
      ctx.beginPath();
      ctx.arc(W / 2 - Math.min(W, H) * 0.016, H * 0.13 - 6, Math.min(W, H) * 0.012, 0, Math.PI * 2);
      ctx.arc(W / 2 + Math.min(W, H) * 0.02, H * 0.13 + 8, Math.min(W, H) * 0.009, 0, Math.PI * 2);
      ctx.fill();
      // navios ancorados ao fundo: casco, mastros e velas
      const rndShip = seededRand(424);
      ctx.fillStyle = "rgba(24,78,112,.50)";
      let mx = -30;
      while (mx < W + 30) {
        const sw = 90 + rndShip() * 110;
        const baseY = H * 0.26;
        const mastH = H * (0.09 + rndShip() * 0.07);
        ctx.beginPath();
        ctx.moveTo(mx, baseY);
        ctx.lineTo(mx + sw * 0.14, baseY - 16);
        ctx.lineTo(mx + sw * 0.86, baseY - 16);
        ctx.lineTo(mx + sw, baseY);
        ctx.closePath();
        ctx.fill();
        for (const fx of [0.36, 0.62]) {
          const mastX = mx + sw * fx;
          ctx.fillRect(mastX - 2, baseY - 16 - mastH, 4, mastH);
          ctx.beginPath();
          ctx.moveTo(mastX, baseY - 16 - mastH);
          ctx.lineTo(mastX + sw * 0.16, baseY - 22);
          ctx.lineTo(mastX, baseY - 22);
          ctx.closePath();
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(mastX, baseY - 16 - mastH * 0.92);
          ctx.lineTo(mastX - sw * 0.13, baseY - 24);
          ctx.lineTo(mastX, baseY - 24);
          ctx.closePath();
          ctx.fill();
        }
        // lanterninhas dos navios ao fundo
        ctx.fillStyle = "rgba(255,205,110,.9)";
        ctx.beginPath();
        ctx.arc(mx + sw * 0.2, baseY - 10, 2.4, 0, Math.PI * 2);
        ctx.arc(mx + sw * 0.8, baseY - 10, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(24,78,112,.50)";
        mx += sw + 26 + rndShip() * 60;
      }
    }
    // sombra e moldura da arena sobre o chão claro em
    // volta (b20270102-1): a arena menor e mais pra cima
    // se destaca do fundo igual à prévia aprovada
    {
      const v0 = this.arenaView();
      const ax = v0.cx - (AW * v0.sx) / 2;
      const ay = v0.cy - (AH * v0.sy) / 2;
      const aw = AW * v0.sx;
      const ah = AH * v0.sy;
      ctx.fillStyle = "rgba(74,48,20,.32)";
      this.roundRect(ax + 3, ay + 9, aw, ah, 16);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,250,238,.55)";
      ctx.lineWidth = 3;
      this.roundRect(ax - 1.5, ay - 1.5, aw + 3, ah + 3, 16);
      ctx.stroke();
      ctx.strokeStyle = "rgba(96,64,32,.40)";
      ctx.lineWidth = 1.5;
      this.roundRect(ax - 3.5, ay - 3.5, aw + 7, ah + 7, 18);
      ctx.stroke();
    }
    ctx.save();
    const v = this.arenaView();
    ctx.translate(v.cx, v.cy);
    ctx.scale(v.sx, v.sy);
    if (this.mirrored) ctx.rotate(Math.PI);
    ctx.translate(-AW / 2, -AH / 2);

    const junk = this.arena === "ferro-velho";
    this.roundRect(0, 0, AW, AH, 14);
    ctx.fillStyle = apoc ? "#33291f" : port ? "#0a2c48" : junk ? "#2b2721" : "#9d5c35";
    ctx.fill();
    ctx.save();
    ctx.clip();
    if (apoc) {
      // chão da cidade destruída: asfalto rachado e empoeirado,
      // marcas de queimado, faixas de pedestre apagadas, calçadas
      // quebradas nas bordas e cinza espalhada (tudo com semente)
      const rnd = seededRand(6666);
      for (let i = 0; i < 30; i++) {
        const px = rnd() * AW;
        const py = rnd() * AH;
        const pr = 55 + rnd() * 160;
        ctx.fillStyle =
          i % 3 === 0 ? "rgba(120,96,70,.18)" : i % 3 === 1 ? "rgba(24,19,15,.26)" : "rgba(150,124,96,.13)";
        ctx.beginPath();
        ctx.ellipse(px, py, pr, pr * (0.4 + rnd() * 0.4), rnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // calçadas quebradas nas bordas (lajes desalinhadas)
      ctx.fillStyle = "rgba(168,150,128,.20)";
      ctx.fillRect(0, 0, 30, AH);
      ctx.fillRect(AW - 30, 0, 30, AH);
      ctx.fillRect(0, 0, AW, 30);
      ctx.fillRect(0, AH - 30, AW, 30);
      ctx.strokeStyle = "rgba(20,15,10,.5)";
      ctx.lineWidth = 2;
      for (let y = 64; y < AH; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y + (rnd() - 0.5) * 8);
        ctx.lineTo(30, y + (rnd() - 0.5) * 8);
        ctx.moveTo(AW - 30, y + (rnd() - 0.5) * 8);
        ctx.lineTo(AW, y + (rnd() - 0.5) * 8);
        ctx.stroke();
      }
      for (let x = 64; x < AW; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x + (rnd() - 0.5) * 8, 0);
        ctx.lineTo(x + (rnd() - 0.5) * 8, 30);
        ctx.moveTo(x + (rnd() - 0.5) * 8, AH - 30);
        ctx.lineTo(x + (rnd() - 0.5) * 8, AH);
        ctx.stroke();
      }
      // faixas de pedestre apagadas atravessando a avenida central
      ctx.fillStyle = "rgba(238,232,220,.16)";
      for (const fy of [AH / 2 - 96, AH / 2 + 74]) {
        for (let fx = AW / 2 - 58; fx < AW / 2 + 50; fx += 24) {
          if (rnd() < 0.22) continue; // faixa comida pelo tempo
          ctx.fillRect(fx, fy, 14, 22);
        }
      }
      // marcas de queimado (explosões antigas) com borda chamuscada
      for (let i = 0; i < 12; i++) {
        const px = 50 + rnd() * (AW - 100);
        const py = 50 + rnd() * (AH - 100);
        const pr = 22 + rnd() * 52;
        const sg = ctx.createRadialGradient(px, py, 2, px, py, pr);
        sg.addColorStop(0, "rgba(8,6,5,.55)");
        sg.addColorStop(0.7, "rgba(20,13,8,.32)");
        sg.addColorStop(1, "rgba(20,13,8,0)");
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
      // rachaduras no asfalto
      ctx.strokeStyle = "rgba(12,9,7,.55)";
      ctx.lineWidth = 1.8;
      for (let i = 0; i < 14; i++) {
        let cxp = rnd() * AW;
        let cyp = rnd() * AH;
        ctx.beginPath();
        ctx.moveTo(cxp, cyp);
        for (let k = 0; k < 5; k++) {
          cxp += (rnd() - 0.5) * 110;
          cyp += (rnd() - 0.5) * 110;
          ctx.lineTo(cxp, cyp);
        }
        ctx.stroke();
      }
      // entulho miúdo e cinza espalhados
      for (let i = 0; i < 170; i++) {
        ctx.fillStyle =
          i % 5 === 0 ? "rgba(190,170,145,.5)" : i % 5 === 1 ? "rgba(90,72,54,.55)" : "rgba(210,204,196,.30)";
        ctx.fillRect(rnd() * AW, rnd() * AH, 1.5 + rnd() * 4, 1.5 + rnd() * 3);
      }
      // brilho laranja do céu refletido no chão, mais forte no meio
      const glow = ctx.createRadialGradient(AW / 2, AH / 2, 40, AW / 2, AH / 2, AH * 0.62);
      glow.addColorStop(0, "rgba(249,115,22,.10)");
      glow.addColorStop(1, "rgba(249,115,22,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, AW, AH);
    } else if (port) {
      // chão do porto pirata: cais de tábuas sobre a água azul,
      // canais de água nas laterais com espuma, bacia do navio
      // no centro, filetes dourados, cordas e rosa dos ventos
      // pintada no cais (tudo com semente)
      const rnd = seededRand(1717);
      // água em volta de tudo
      const water = ctx.createLinearGradient(0, 0, AW, AH);
      water.addColorStop(0, "#0d3a5c");
      water.addColorStop(0.5, "#0a2c48");
      water.addColorStop(1, "#082238");
      ctx.fillStyle = water;
      ctx.fillRect(0, 0, AW, AH);
      // ondinhas e espuma na água
      for (let i = 0; i < 150; i++) {
        const px = rnd() * AW;
        const py = rnd() * AH;
        ctx.strokeStyle = i % 4 === 0 ? "rgba(186,230,253,.34)" : "rgba(125,211,252,.18)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 6 + rnd() * 13, Math.PI * 1.08, Math.PI * 1.72);
        ctx.stroke();
      }
      // cais principal de tábuas (o chão da luta)
      const dockX = 54;
      const dockW = AW - dockX * 2;
      const dockG = ctx.createLinearGradient(dockX, 0, AW - dockX, 0);
      dockG.addColorStop(0, "#5d4326");
      dockG.addColorStop(0.5, "#71522e");
      dockG.addColorStop(1, "#523a20");
      ctx.fillStyle = dockG;
      ctx.fillRect(dockX, 0, dockW, AH);
      ctx.save();
      ctx.beginPath();
      ctx.rect(dockX, 0, dockW, AH);
      ctx.clip();
      // tábuas atravessadas com juntas desencontradas
      ctx.strokeStyle = "rgba(38,24,12,.55)";
      ctx.lineWidth = 2;
      for (let py = 0; py <= AH; py += 30) {
        ctx.beginPath();
        ctx.moveTo(dockX, py);
        ctx.lineTo(AW - dockX, py);
        ctx.stroke();
        const joint = dockX + ((py * 37) % Math.max(60, dockW - 80)) + 30;
        ctx.beginPath();
        ctx.moveTo(joint, py);
        ctx.lineTo(joint, py + 30);
        ctx.stroke();
      }
      // manchas de madeira molhada e brilho azulado
      for (let i = 0; i < 34; i++) {
        const px = dockX + rnd() * dockW;
        const py = rnd() * AH;
        const pr = 42 + rnd() * 120;
        ctx.fillStyle =
          i % 3 === 0 ? "rgba(30,64,96,.20)" : i % 3 === 1 ? "rgba(24,16,9,.20)" : "rgba(190,150,96,.12)";
        ctx.beginPath();
        ctx.ellipse(px, py, pr, pr * (0.35 + rnd() * 0.35), rnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // passarela central mais clara, da base de um ao outro
      ctx.fillStyle = "rgba(214,172,112,.16)";
      ctx.fillRect(AW / 2 - 74, 0, 148, AH);
      ctx.strokeStyle = "rgba(245,192,78,.4)";
      ctx.lineWidth = 3;
      ctx.setLineDash([30, 24]);
      ctx.beginPath();
      ctx.moveTo(AW / 2 - 74, 0);
      ctx.lineTo(AW / 2 - 74, AH);
      ctx.moveTo(AW / 2 + 74, 0);
      ctx.lineTo(AW / 2 + 74, AH);
      ctx.stroke();
      ctx.setLineDash([]);
      // rosa dos ventos pintada no cais, acima e abaixo do navio
      for (const cyRose of [AH * 0.31, AH * 0.69]) {
        ctx.save();
        ctx.translate(AW / 2, cyRose);
        ctx.strokeStyle = "rgba(245,192,78,.42)";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, 44, 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const len = i % 2 === 0 ? 44 : 27;
          ctx.fillStyle = i % 2 === 0 ? "rgba(245,192,78,.5)" : "rgba(186,230,253,.4)";
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * len, Math.sin(a) * len);
          ctx.lineTo(Math.cos(a + 0.16) * 10, Math.sin(a + 0.16) * 10);
          ctx.lineTo(Math.cos(a - 0.16) * 10, Math.sin(a - 0.16) * 10);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.restore();
      // bacia do navio no centro: água escura com moldura do
      // cais e espuma encostando no casco
      ctx.fillStyle = "#07273f";
      this.roundRect(188, AH / 2 - 84, AW - 376, 168, 18);
      ctx.fill();
      ctx.strokeStyle = "rgba(186,230,253,.5)";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = "#c9973f";
      ctx.lineWidth = 4;
      this.roundRect(180, AH / 2 - 92, AW - 360, 184, 20);
      ctx.stroke();
      for (let i = 0; i < 18; i++) {
        const px = 196 + rnd() * (AW - 392);
        const py = AH / 2 - 76 + rnd() * 152;
        ctx.strokeStyle = "rgba(186,230,253,.4)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, 5 + rnd() * 10, Math.PI * 1.05, Math.PI * 1.7);
        ctx.stroke();
      }
      // borda do cais: vigas, filete dourado e postes com corda
      for (const edgeX of [dockX, AW - dockX]) {
        ctx.fillStyle = "#3d2812";
        ctx.fillRect(edgeX - 7, 0, 14, AH);
        ctx.fillStyle = "rgba(245,192,78,.75)";
        ctx.fillRect(edgeX - 1.5, 0, 3, AH);
        for (let py = 46; py < AH; py += 118) {
          ctx.fillStyle = "#2c1c0e";
          ctx.beginPath();
          ctx.arc(edgeX, py, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#c9973f";
          ctx.lineWidth = 2.4;
          ctx.stroke();
          ctx.fillStyle = "#f5c04e";
          ctx.beginPath();
          ctx.arc(edgeX, py, 3, 0, Math.PI * 2);
          ctx.fill();
          if (py + 118 < AH) {
            ctx.strokeStyle = "rgba(232,220,192,.55)";
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.moveTo(edgeX, py + 6);
            ctx.quadraticCurveTo(edgeX + (edgeX < AW / 2 ? -7 : 7), py + 59, edgeX, py + 112);
            ctx.stroke();
          }
        }
      }
      // reflexo dourado da lua na água das laterais
      const shine = ctx.createLinearGradient(0, 0, 0, AH);
      shine.addColorStop(0, "rgba(245,192,78,.16)");
      shine.addColorStop(0.5, "rgba(245,192,78,.03)");
      shine.addColorStop(1, "rgba(245,192,78,.12)");
      ctx.fillStyle = shine;
      ctx.fillRect(0, 0, dockX - 8, AH);
      ctx.fillRect(AW - dockX + 8, 0, dockX - 8, AH);
    } else if (junk) {
      // chão de ferro-velho: terra batida, manchas de óleo, vagas
      // apagadas nas bordas e entulho espalhado (tudo com semente)
      const rnd = seededRand(4242);
      for (let i = 0; i < 18; i++) {
        const px = rnd() * AW;
        const py = rnd() * AH;
        const pr = 60 + rnd() * 150;
        ctx.fillStyle = i % 3 === 0 ? "rgba(84,66,44,.20)" : i % 3 === 1 ? "rgba(52,54,60,.22)" : "rgba(66,52,36,.18)";
        ctx.beginPath();
        ctx.ellipse(px, py, pr, pr * (0.4 + rnd() * 0.4), rnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 16; i++) {
        const px = rnd() * AW;
        const py = rnd() * AH;
        const pr = 14 + rnd() * 34;
        ctx.fillStyle = "rgba(8,8,10,.34)";
        ctx.beginPath();
        ctx.ellipse(px, py, pr, pr * 0.55, rnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(120,90,160,.10)";
        ctx.beginPath();
        ctx.ellipse(px - pr * 0.2, py - pr * 0.15, pr * 0.55, pr * 0.3, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = "rgba(240,238,230,.15)";
      ctx.lineWidth = 4;
      for (const vx of [64, AW - 64]) {
        ctx.beginPath();
        ctx.moveTo(vx, 30);
        ctx.lineTo(vx, AH - 30);
        ctx.stroke();
        for (let vy = 90; vy < AH - 40; vy += 118) {
          ctx.beginPath();
          ctx.moveTo(vx === 64 ? 8 : AW - 64, vy);
          ctx.lineTo(vx === 64 ? 64 : AW - 8, vy);
          ctx.stroke();
        }
      }
      ctx.strokeStyle = "rgba(0,0,0,.35)";
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 9; i++) {
        let cxp = rnd() * AW;
        let cyp = rnd() * AH;
        ctx.beginPath();
        ctx.moveTo(cxp, cyp);
        for (let k = 0; k < 4; k++) {
          cxp += (rnd() - 0.5) * 90;
          cyp += (rnd() - 0.5) * 90;
          ctx.lineTo(cxp, cyp);
        }
        ctx.stroke();
      }
      for (let i = 0; i < 110; i++) {
        ctx.fillStyle = i % 4 === 0 ? "rgba(178,102,52,.5)" : "rgba(160,158,150,.4)";
        ctx.fillRect(rnd() * AW, rnd() * AH, 2 + rnd() * 4, 2 + rnd() * 3);
      }
    } else {
      // chão da Base no Deserto (imagem de referência do dono):
      // metade de cima deserto avermelhado, metade de baixo
      // asfalto cinzento, heliponto com H no centro, faixa
      // central tracejada amarela, linhas brancas nas bordas
      // com tracinhos, marcas de pneu, rachaduras e manchas
      // (tudo com semente, igual nos dois celulares)
      const rnd = seededRand(777);
      const desert = ctx.createLinearGradient(0, 0, 0, AH / 2);
      desert.addColorStop(0, "#b26a40");
      desert.addColorStop(1, "#9d5c35");
      ctx.fillStyle = desert;
      ctx.fillRect(0, 0, AW, AH / 2);
      const asphalt = ctx.createLinearGradient(0, AH / 2, 0, AH);
      asphalt.addColorStop(0, "#7a776e");
      asphalt.addColorStop(1, "#605e57");
      ctx.fillStyle = asphalt;
      ctx.fillRect(0, AH / 2, AW, AH / 2);
      // manchas grandes de terra/asfalto gasto
      for (let i = 0; i < 34; i++) {
        const px = rnd() * AW;
        const py = rnd() * AH;
        const pr = 50 + rnd() * 150;
        ctx.fillStyle =
          py < AH / 2
            ? i % 3 === 0 ? "rgba(214,150,96,.16)" : i % 3 === 1 ? "rgba(110,58,32,.18)" : "rgba(190,120,74,.14)"
            : i % 3 === 0 ? "rgba(160,156,146,.14)" : i % 3 === 1 ? "rgba(52,50,46,.18)" : "rgba(128,120,104,.14)";
        ctx.beginPath();
        ctx.ellipse(px, py, pr, pr * (0.38 + rnd() * 0.4), rnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // pedrinhas e torrões espalhados
      for (let i = 0; i < 200; i++) {
        const px = rnd() * AW;
        const py = rnd() * AH;
        ctx.fillStyle =
          py < AH / 2
            ? i % 4 === 0 ? "rgba(232,190,140,.5)" : "rgba(96,52,30,.45)"
            : i % 4 === 0 ? "rgba(200,196,186,.4)" : "rgba(40,38,34,.45)";
        ctx.beginPath();
        ctx.ellipse(px, py, 1.6 + rnd() * 3.6, 1.2 + rnd() * 2.4, rnd() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      // marcas de pneu curvas, com sulco duplo
      ctx.lineCap = "round";
      for (let i = 0; i < 9; i++) {
        const tx = 80 + rnd() * (AW - 160);
        const ty = 100 + rnd() * (AH - 200);
        const ta = rnd() * Math.PI * 2;
        for (const off of [-10, 10]) {
          ctx.strokeStyle = ty < AH / 2 ? "rgba(84,44,24,.30)" : "rgba(30,28,26,.32)";
          ctx.lineWidth = 7.5;
          ctx.beginPath();
          ctx.arc(
            tx + Math.cos(ta + Math.PI / 2) * off,
            ty + Math.sin(ta + Math.PI / 2) * off,
            70 + rnd() * 90,
            ta,
            ta + 0.8 + rnd() * 0.8,
          );
          ctx.stroke();
        }
      }
      ctx.lineCap = "butt";
      // rachaduras no asfalto e no deserto seco
      ctx.strokeStyle = "rgba(40,30,22,.42)";
      ctx.lineWidth = 1.7;
      for (let i = 0; i < 12; i++) {
        let cxp = rnd() * AW;
        let cyp = rnd() * AH;
        ctx.beginPath();
        ctx.moveTo(cxp, cyp);
        for (let k = 0; k < 5; k++) {
          cxp += (rnd() - 0.5) * 100;
          cyp += (rnd() - 0.5) * 100;
          ctx.lineTo(cxp, cyp);
        }
        ctx.stroke();
      }
      // manchas de óleo perto do caminhão e das tendas
      for (const [ox, oy] of [[AW / 2 - 90, AH / 2 + 86], [AW / 2 + 120, AH / 2 - 84], [120, 640], [AW - 120, 640]] as const) {
        const og = ctx.createRadialGradient(ox, oy, 2, ox, oy, 42);
        og.addColorStop(0, "rgba(18,16,14,.42)");
        og.addColorStop(1, "rgba(18,16,14,0)");
        ctx.fillStyle = og;
        ctx.beginPath();
        ctx.ellipse(ox, oy, 46, 28, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      // linhas brancas das bordas com tracinhos, igual na imagem
      ctx.strokeStyle = "rgba(245,242,234,.5)";
      ctx.lineWidth = 3;
      for (const lx of [38, AW - 38]) {
        ctx.beginPath();
        ctx.moveTo(lx, 24);
        ctx.lineTo(lx, AH - 24);
        ctx.stroke();
        for (let ty = 92; ty < AH - 40; ty += 116) {
          ctx.beginPath();
          ctx.moveTo(lx === 38 ? 8 : AW - 38, ty);
          ctx.lineTo(lx === 38 ? 38 : AW - 8, ty);
          ctx.stroke();
        }
      }
      // faixa central tracejada amarela e linha do meio
      ctx.strokeStyle = "rgba(250,204,21,.55)";
      ctx.lineWidth = 4;
      ctx.setLineDash([30, 26]);
      ctx.beginPath();
      ctx.moveTo(AW / 2, 16);
      ctx.lineTo(AW / 2, AH - 16);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(245,242,234,.55)";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, AH / 2);
      ctx.lineTo(AW, AH / 2);
      ctx.stroke();
      // heliponto: anel branco gasto em volta do caminhão e o
      // H pintado acima dele, igual na imagem
      ctx.strokeStyle = "rgba(245,242,234,.72)";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(AW / 2, AH / 2, 168, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "rgba(245,242,234,.34)";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(AW / 2, AH / 2, 148, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "rgba(245,242,234,.82)";
      ctx.font = "900 78px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      this.worldText("H", AW / 2, AH / 2 - 96);
      // desgaste da pintura do heliponto
      for (let i = 0; i < 46; i++) {
        const a = rnd() * Math.PI * 2;
        const rr = 146 + rnd() * 46;
        ctx.fillStyle = "rgba(120,92,64,.35)";
        ctx.fillRect(AW / 2 + Math.cos(a) * rr, AH / 2 + Math.sin(a) * rr, 2 + rnd() * 6, 2 + rnd() * 4);
      }
    }
    // textura fina do chão (HD): grão de material espalhado
    // com semente — asfalto/terra/madeira/metal deixam de
    // ser cor chapada. Mora na camada estática: desenha uma
    // vez só, custo zero por frame, vale no Baixo e no Alto.
    {
      const grain = seededRand(apoc ? 9101 : port ? 9202 : junk ? 9303 : 9404);
      for (let i = 0; i < 850; i++) {
        const gx = grain() * AW;
        const gy = grain() * AH;
        const lightDot = grain() < 0.5;
        ctx.fillStyle = apoc
          ? lightDot ? "rgba(214,196,168,.20)" : "rgba(10,8,6,.24)"
          : port
            ? lightDot ? "rgba(232,205,160,.16)" : "rgba(20,12,6,.20)"
            : junk
              ? lightDot ? "rgba(196,168,128,.20)" : "rgba(12,10,8,.26)"
              : lightDot ? "rgba(238,205,160,.18)" : "rgba(46,28,16,.24)";
        ctx.fillRect(gx, gy, 1.4 + grain() * 2.4, 1.2 + grain() * 2);
      }
      if (junk) {
        // marcas de pneu na terra: curvas escuras de carro
        // manobrando no ferro-velho, com sulco duplo
        ctx.lineCap = "round";
        for (let i = 0; i < 7; i++) {
          const tx = 70 + grain() * (AW - 140);
          const ty = 90 + grain() * (AH - 180);
          const ta = grain() * Math.PI * 2;
          for (const off of [-9, 9]) {
            ctx.strokeStyle = "rgba(14,11,8,.34)";
            ctx.lineWidth = 7;
            ctx.beginPath();
            ctx.arc(
              tx + Math.cos(ta + Math.PI / 2) * off,
              ty + Math.sin(ta + Math.PI / 2) * off,
              60 + grain() * 70,
              ta,
              ta + 0.9 + grain() * 0.7,
            );
            ctx.stroke();
          }
        }
        ctx.lineCap = "butt";
      }
      if (port) {
        // veios da madeira do cais: linhas finas seguindo
        // as tábuas, com nó aqui e ali
        ctx.strokeStyle = "rgba(46,29,14,.35)";
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 130; i++) {
          const wx = 60 + grain() * (AW - 120);
          const wy = grain() * AH;
          const wl = 26 + grain() * 70;
          ctx.beginPath();
          ctx.moveTo(wx, wy);
          ctx.quadraticCurveTo(wx + (grain() - 0.5) * 7, wy + wl / 2, wx + (grain() - 0.5) * 5, wy + wl);
          ctx.stroke();
        }
      }
    }
    // metade do rival vermelha, a minha azul (na minha tela)
    const oppHalfY = this.mirrored ? AH / 2 : 0;
    const myHalfY = this.mirrored ? 0 : AH / 2;
    ctx.fillStyle = "rgba(251,77,109,.07)";
    ctx.fillRect(0, oppHalfY, AW, AH / 2);
    ctx.fillStyle = "rgba(56,189,248,.07)";
    ctx.fillRect(0, myHalfY, AW, AH / 2);
    const patches: [number, number, number, number, string][] = junk || apoc || port || base ? [] : [
      [-0.34, -0.3, 0.16, 0.3, "rgba(74,222,128,.07)"], [0.34, 0.3, 0.16, 0.3, "rgba(74,222,128,.07)"],
      [-0.34, 0.3, 0.16, 0.3, "rgba(217,164,65,.07)"], [0.34, -0.3, 0.16, 0.3, "rgba(217,164,65,.07)"],
      [-0.1, -0.32, 0.13, 0.26, "rgba(217,164,65,.06)"], [0.1, 0.32, 0.13, 0.26, "rgba(217,164,65,.06)"],
      [-0.1, 0.32, 0.13, 0.26, "rgba(74,222,128,.06)"], [0.1, -0.32, 0.13, 0.26, "rgba(74,222,128,.06)"],
    ];
    for (const pt of patches) {
      ctx.fillStyle = pt[4];
      ctx.beginPath();
      ctx.ellipse(AW * (0.5 + pt[0]), AH * (0.5 + pt[1]), (AW * pt[2]) / 2, (AH * pt[3]) / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!port && !base) {
      const roadW = Math.min(AW, AH) * 0.17;
      ctx.fillStyle = apoc
        ? "rgba(20,16,13,.34)"
        : junk ? "rgba(146,110,70,.13)" : "rgba(255,255,255,.055)";
      ctx.fillRect(AW / 2 - roadW / 2, 0, roadW, AH);
      ctx.fillRect(0, AH / 2 - roadW / 2, AW, roadW);
      ctx.strokeStyle = apoc
        ? "rgba(253,224,71,.30)"
        : junk ? "rgba(253,224,71,.22)" : "rgba(253,224,71,.35)";
      ctx.lineWidth = 3;
      ctx.setLineDash([26, 22]);
      ctx.beginPath();
      ctx.moveTo(AW / 2, 0);
      ctx.lineTo(AW / 2, AH);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, AH / 2);
      ctx.lineTo(AW, AH / 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // só a marcação colorida das bases, sem texto dentro da arena
    const bases: { p: Player; y: number }[] = [
      { p: this.opp, y: this.mirrored ? AH * 0.9 : AH * 0.1 },
      { p: this.me, y: this.mirrored ? AH * 0.1 : AH * 0.9 },
    ];
    for (const bs of bases) {
      ctx.fillStyle = bs.p.color;
      // X1 Local (b20270101-40): a marcação da base era uma
      // elipse gigante atravessando a ponta inteira por trás
      // dos botões — lia como botão oval esticado bugado no
      // print do dono. No mesmo celular ela encolhe pra uma
      // marquinha discreta em volta do nascimento, longe dos
      // conjuntos dos cantos.
      const localBase = this.opts.mode === "local";
      ctx.globalAlpha = localBase ? 0.07 : 0.13;
      ctx.beginPath();
      ctx.ellipse(
        AW / 2,
        bs.y,
        AW * (localBase ? 0.1 : 0.3),
        AH * (localBase ? 0.024 : 0.055),
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.globalAlpha = localBase ? 0.22 : 0.5;
      ctx.strokeStyle = bs.p.color;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (!base) {
      ctx.strokeStyle = "rgba(255,255,255,.22)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(AW / 2, AH / 2, Math.min(AW, AH) * 0.16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, AH / 2);
      ctx.lineTo(AW, AH / 2);
      ctx.stroke();
    }
    ctx.restore();
    this.roundRect(0, 0, AW, AH, 14);
    ctx.strokeStyle = apoc ? "rgba(251,146,60,.55)" : port ? "rgba(245,192,78,.75)" : base ? "rgba(245,222,180,.6)" : "rgba(165,180,252,.55)";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // sombras projetadas dos covers (v188, só no Alto): cada
    // obstáculo joga sombra no chão na direção contrária à
    // luz da arena, mais comprida quanto mais alto ele é
    // (navio e ruína compridas, saco de areia curtinha).
    // Fica na camada estática: custo zero por frame. No
    // Baixo os covers ficam sem sombra projetada, como antes.
    if (this.opts.graphics !== "baixo") {
      const L = this.arenaLight();
      const heights: Record<string, number> = {
        ship: 52, ruin: 42, truck: 40, corner: 36, car: 34,
        platform: 30, tent: 30, brick: 28, concrete: 26,
        cannon: 26, checkpoint: 26, cluster: 25, crate: 24,
        post: 22, barricade: 20, barrel: 20,
        tires: 16, sand: 13, rubble: 12,
      };
      ctx.save();
      this.roundRect(0, 0, AW, AH, 14);
      ctx.clip();
      const layers: [number, number][] = [
        [1.3, 0.1], [1, 0.15], [0.68, 0.16],
      ];
      for (const o of this.obstacles) {
        if (o.dead) continue;
        const hgt = (heights[o.type ?? ""] ?? 22) * L.len;
        // cantos da peça no mundo (a barricada diagonal gira)
        const c00 = obstacleWorld(o, o.x, o.y);
        const c10 = obstacleWorld(o, o.x + o.w, o.y);
        const c11 = obstacleWorld(o, o.x + o.w, o.y + o.h);
        const c01 = obstacleWorld(o, o.x, o.y + o.h);
        for (const [k, alpha] of layers) {
          const ox = L.dx * hgt * k;
          const oy = L.dy * hgt * k;
          ctx.fillStyle = `rgba(0,0,0,${alpha})`;
          ctx.beginPath();
          ctx.moveTo(c00.x, c00.y);
          ctx.lineTo(c10.x, c10.y);
          ctx.lineTo(c10.x + ox, c10.y + oy);
          ctx.lineTo(c11.x + ox, c11.y + oy);
          ctx.lineTo(c01.x + ox, c01.y + oy);
          ctx.lineTo(c01.x, c01.y);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }

    for (const o of this.obstacles) {
      if (o.dead) continue;
      if (o.type === "brick") {
        this.drawBrick(o);
        continue;
      }
      if (o.type === "sand") {
        this.drawSand(o);
        continue;
      }
      if (o.type === "concrete") {
        this.drawConcrete(o);
        continue;
      }
      if (o.type === "car") {
        this.drawCar(o);
        continue;
      }
      if (o.type === "tires") {
        this.drawTires(o);
        continue;
      }
      if (o.type === "ruin") {
        this.drawRuin(o);
        continue;
      }
      if (o.type === "rubble") {
        this.drawRubble(o);
        continue;
      }
      if (o.type === "ship") {
        this.drawShip(o);
        continue;
      }
      if (o.type === "platform") {
        this.drawPlatform(o);
        continue;
      }
      if (o.type === "crate") {
        this.drawCrate(o);
        continue;
      }
      if (o.type === "barrel") {
        this.drawBarrel(o);
        continue;
      }
      if (o.type === "cannon") {
        this.drawCannon(o);
        continue;
      }
      if (o.type === "truck") {
        this.drawTruck(o);
        continue;
      }
      if (o.type === "post") {
        this.drawPost(o);
        continue;
      }
      if (o.type === "barricade") {
        this.drawBarricade(o);
        continue;
      }
      if (o.type === "cluster") {
        this.drawCluster(o);
        continue;
      }
      if (o.type === "tent") {
        this.drawTent(o);
        continue;
      }
      if (o.type === "checkpoint") {
        this.drawCheckpoint(o);
        continue;
      }
      if (o.type === "corner") {
        this.drawCorner(o);
        continue;
      }
      ctx.fillStyle = "rgba(0,0,0,.35)";
      this.roundRect(o.x + 3, o.y + 5, o.w, o.h, 7);
      ctx.fill();
      const og = ctx.createLinearGradient(o.x, o.y, o.x, o.y + o.h);
      og.addColorStop(0, "#475569");
      og.addColorStop(1, "#2b3752");
      ctx.fillStyle = og;
      this.roundRect(o.x, o.y, o.w, o.h, 7);
      ctx.fill();
      ctx.strokeStyle = "#7c8db5";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = "rgba(203,213,225,.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(o.x + 5, o.y + 5);
      ctx.lineTo(o.x + o.w - 5, o.y + o.h - 5);
      ctx.moveTo(o.x + o.w - 5, o.y + 5);
      ctx.lineTo(o.x + 5, o.y + o.h - 5);
      ctx.stroke();
    }

    // vinheta + luz ambiente (v188, só no Alto): a arena se
    // destaca do fundo sem escurecer o centro onde a luta
    // rola. No Baixo o chão fica chapado, como no antigo —
    // só a borda da arena continua.
    if (this.opts.graphics !== "baixo") {
    ctx.save();
    this.roundRect(0, 0, AW, AH, 14);
    ctx.clip();
    const vignette = ctx.createRadialGradient(
      AW / 2,
      AH / 2,
      Math.min(AW, AH) * 0.34,
      AW / 2,
      AH / 2,
      Math.max(AW, AH) * 0.74,
    );
    vignette.addColorStop(0, "rgba(2,6,16,0)");
    vignette.addColorStop(0.62, "rgba(2,6,16,0)");
    vignette.addColorStop(0.86, "rgba(2,6,16,.11)");
    vignette.addColorStop(1, "rgba(2,6,16,.28)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, AW, AH);
    // luz ambiente direcional (v188): o lado da luz ganha um
    // banho da cor da arena e o lado oposto escurece — é o
    // que amarra chão, covers e sombras na mesma iluminação.
    // Também na camada estática (custo zero por frame).
    {
      const L = this.arenaLight();
      const span = Math.max(AW, AH) * 0.72;
      const wash = ctx.createLinearGradient(
        AW / 2 - L.dx * span, AH / 2 - L.dy * span,
        AW / 2 + L.dx * span, AH / 2 + L.dy * span,
      );
      wash.addColorStop(0, `rgba(${L.tint},.15)`);
      wash.addColorStop(0.42, `rgba(${L.tint},.04)`);
      wash.addColorStop(0.62, "rgba(0,0,0,0)");
      wash.addColorStop(1, "rgba(0,0,0,.13)");
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, AW, AH);
      // clarão suave no canto da luz (sol/refletor fora da arena)
      const pool = ctx.createRadialGradient(
        AW * (0.5 - L.dx * 0.42), AH * (0.5 - L.dy * 0.42), 20,
        AW * (0.5 - L.dx * 0.42), AH * (0.5 - L.dy * 0.42), AH * 0.55,
      );
      pool.addColorStop(0, `rgba(${L.tint},.12)`);
      pool.addColorStop(1, `rgba(${L.tint},0)`);
      ctx.fillStyle = pool;
      ctx.fillRect(0, 0, AW, AH);
    }
    ctx.strokeStyle = "rgba(0,0,0,.34)";
    ctx.lineWidth = 9;
    this.roundRect(4, 4, AW - 8, AH - 8, 12);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.10)";
    ctx.lineWidth = 2;
    this.roundRect(1.5, 1.5, AW - 3, AH - 3, 13);
    ctx.stroke();
    ctx.restore();
    }

    ctx.restore();
  }

  private renderStaticLayer() {
    if (!this.bgCanvas) this.bgCanvas = document.createElement("canvas");
    const bg = this.bgCanvas;
    bg.width = Math.round(this.W * this.dpr);
    bg.height = Math.round(this.H * this.dpr);
    const bgCtx = bg.getContext("2d");
    if (!bgCtx) {
      this.bgDirty = false;
      this.bgSoftDirtyAt = 0;
      return;
    }
    bgCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const main = this.ctx;
    this.ctx = bgCtx;
    this.drawStaticLayer();
    this.ctx = main;
    this.bgDirty = false;
    this.bgSoftDirtyAt = 0;
  }

  // sprite de brilho radial na cor pedida (cacheado): o
  // degradê nasce uma vez num canvas pequeno e cada quadro
  // só estica ele no tamanho/alfa do momento
  private glowSprite(rgb: string): HTMLCanvasElement {
    let sprite = this.glowSprites.get(rgb);
    if (sprite) return sprite;
    sprite = document.createElement("canvas");
    sprite.width = 128;
    sprite.height = 128;
    const g = sprite.getContext("2d");
    if (g) {
      const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
      grad.addColorStop(0, `rgba(${rgb},.34)`);
      grad.addColorStop(0.5, `rgba(${rgb},.14)`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    }
    this.glowSprites.set(rgb, sprite);
    return sprite;
  }

  // Focos de fogo do pós-apocalipse por cima da camada estática:
  // brilho laranja tremulando + fumaça subindo (pro lado de cima da
  // tela de quem tá jogando, mesmo no mundo girado do convidado).
  // Tudo calculado do relógio do jogo, sem estado — custo mínimo.
  private drawApocFire() {
    const ctx = this.ctx;
    const up = this.up();
    APOC_FIRES.forEach(([fx, fy], i) => {
      const flicker = 0.82 + 0.18 * Math.sin(this.time * 9 + i * 2.4) * Math.sin(this.time * 5.3 + i);
      const r = 78 * flicker;
      if (this.perfTier >= 1) {
        // alívio adaptativo: brilho chapado, sem degradê
        ctx.fillStyle = "rgba(249,115,22,.16)";
        ctx.beginPath();
        ctx.arc(fx, fy, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // sprite de brilho cacheado, sem degradê por quadro
        ctx.drawImage(this.glowSprite("249,115,22"), fx - r, fy - r, r * 2, r * 2);
      }
      // chaminha no centro do foco
      const fh = 16 + 7 * Math.sin(this.time * 11 + i * 3.1);
      ctx.fillStyle = "rgba(255,170,60,.75)";
      ctx.beginPath();
      ctx.ellipse(fx, fy + up * fh * 0.32, 7, fh * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,230,160,.85)";
      ctx.beginPath();
      ctx.ellipse(fx, fy + up * fh * 0.18, 3.6, fh * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      // fumaça: 3 baforadas subindo e desmanchando em ciclo
      // (some no alívio adaptativo)
      for (let k = 0; this.perfTier === 0 && k < 3; k++) {
        const t = (this.time * 0.16 + i * 0.37 + k / 3) % 1;
        const px = fx + Math.sin((t * 5 + i) * 1.7) * 10 * t;
        const py = fy + up * (14 + t * 96);
        const pr = 13 + t * 30;
        ctx.fillStyle = `rgba(38,32,28,${0.20 * (1 - t)})`;
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  private draw() {
    const ctx = this.ctx;
    const W = this.W;
    const H = this.H;
    if (
      this.bgDirty ||
      !this.bgCanvas ||
      (this.bgSoftDirtyAt > 0 && performance.now() - this.bgSoftDirtyAt > 150)
    ) {
      this.renderStaticLayer();
    }
    // o fundo em cache cobre a tela inteira: pintar a tela
    // toda antes dele era um fill de tela cheia à toa por
    // quadro. Só pinta quando não há cache ou quando a
    // tremida desloca o fundo e sobra borda pra cobrir —
    // no tom claro do chão em volta da arena (b20270102-1),
    // pra borda da tremida não piscar escura
    if (!this.bgCanvas || this.shake > 0) {
      ctx.fillStyle =
        this.arena === "pos-apocalipse"
          ? "#c3a982"
          : this.arena === "porto-pirata"
            ? "#7fbcd9"
            : this.arena === "classica"
              ? "#e7c28c"
              : "#c2b294";
      ctx.fillRect(0, 0, W, H);
    }
    // tremida alinhada ao pixel físico da tela: deslocar o
    // fundo em cache por fração de pixel borrava a arena
    // inteira (perdia o HD bem na hora do tiro)
    const shakeX =
      this.shake > 0
        ? Math.round(((Math.random() - 0.5) * this.shake) * this.dpr) / this.dpr
        : 0;
    const shakeY =
      this.shake > 0
        ? Math.round(((Math.random() - 0.5) * this.shake) * this.dpr) / this.dpr
        : 0;
    if (this.bgCanvas) {
      // blit 1:1 no pixel físico e sem smoothing: destino no
      // tamanho exato do cache (bg.width/dpr, não W) pra não
      // reamostrar e borrar a arena inteira a cada quadro
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        this.bgCanvas,
        shakeX,
        shakeY,
        this.bgCanvas.width / this.dpr,
        this.bgCanvas.height / this.dpr,
      );
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
    }
    ctx.save();
    if (this.shake > 0) ctx.translate(shakeX, shakeY);
    const v = this.arenaView();
    ctx.translate(v.cx, v.cy);
    ctx.scale(v.sx, v.sy);
    if (this.mirrored) ctx.rotate(Math.PI);
    ctx.translate(-AW / 2, -AH / 2);

    if (this.arena === "pos-apocalipse") this.drawApocFire();

    // poeira ambiente flutuando na luz da arena (v188):
    // pontinhos derivando devagar, calculados do relógio —
    // sem estado e sem custo no Leve
    if (this.fxHigh() && this.perfTier === 0) {
      const L = this.arenaLight();
      ctx.fillStyle = `rgba(${L.tint},.16)`;
      for (let i = 0; i < 18; i++) {
        const seed = i * 137.5;
        const mx = (seed * 7.3 + this.time * (9 + (i % 5) * 3)) % AW;
        const my = (seed * 11.7 + Math.sin(this.time * 0.4 + i * 1.7) * 26 + AH) % AH;
        ctx.beginPath();
        ctx.arc(mx, my, 1.3 + (i % 3) * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // luz do disparo (v188, só no Alto): quem atira ilumina o
    // chão e os covers em volta por um instante, na cor do clarão
    if (this.fxHigh()) {
      for (const p of this.players) {
        if (p.dead || p.muzzle <= 0.03) continue;
        if (p === this.opp && !this.oppSeenOrBot()) continue;
        const gx = p.x + Math.cos(p.aim) * 39;
        const gy = p.y + Math.sin(p.aim) * 39;
        const strength = Math.min(1, p.muzzle / 0.09);
        const r = (p.weapon === "escopeta" ? 150 : 105) * (0.7 + strength * 0.3) * (this.perfTier >= 1 ? 0.7 : 1);
        const rgb = p.reward === 2 ? "250,204,21" : p.reward === 1 ? "56,189,248" : "251,191,36";
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = strength;
        ctx.drawImage(this.glowSprite(rgb), gx - r, gy - r, r * 2, r * 2);
        ctx.restore();
      }
    }

    if (this.phase === "play" || this.phase === "countdown") {
      for (const p of this.players) {
        if (p.dead) continue;
        if (p === this.opp && !this.oppSeenOrBot()) continue;
        this.drawLaser(p);
      }
    }

    for (const bl of this.bullets) {
      const owner = this.players[bl.owner] ?? this.me;
      // sombrinha da bala no chão (só no Alto), deslocada na
      // direção da sombra da arena: dá altura ao traçante
      if (this.fxHigh() && this.perfTier === 0) {
        const L = this.arenaLight();
        ctx.strokeStyle = "rgba(0,0,0,.32)";
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(bl.x - bl.vx * 0.02 + L.dx * 13, bl.y - bl.vy * 0.02 + L.dy * 13);
        ctx.lineTo(bl.x + L.dx * 13, bl.y + L.dy * 13);
        ctx.stroke();
      }
      // traçante do prêmio: tiro azul brilhante (Diamante) ou
      // dourado (Mestre), com brilho em volta pra todo mundo ver
      if (owner.reward > 0) {
        ctx.strokeStyle = owner.reward === 2 ? "rgba(250,204,21,.6)" : "rgba(56,189,248,.45)";
        ctx.lineWidth = owner.reward === 2 ? 13 : 9;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(bl.x - bl.vx * 0.03, bl.y - bl.vy * 0.03);
        ctx.lineTo(bl.x, bl.y);
        ctx.stroke();
      }
      ctx.strokeStyle = owner.reward === 2 ? "#facc15" : owner.reward === 1 ? "#38bdf8" : owner.color;
      ctx.lineWidth = owner.reward === 2 ? 6 : owner.reward > 0 ? 5 : 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(bl.x - bl.vx * 0.022, bl.y - bl.vy * 0.022);
      ctx.lineTo(bl.x, bl.y);
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(bl.x, bl.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const p of this.players) {
      if (p.dead) continue;
      if (p === this.opp && !this.oppSeenOrBot()) continue;
      if (p !== this.me) this.drawPlayer(p);
    }
    if (!this.me.dead) this.drawPlayer(this.me);
    // luz no personagem (v188, só no Alto): clarão macio do
    // lado da luz da arena por cima do corpo — volume sem
    // redesenhar cada personagem.
    if (this.fxHigh() && this.perfTier === 0) {
      const L = this.arenaLight();
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const p of this.players) {
        if (p.dead) continue;
        if (p === this.opp && !this.oppSeenOrBot()) continue;
        const lx = p.x - L.dx * 11;
        const ly = p.y - L.dy * 11;
        // sprite de brilho em cache (b20270101-41) em vez
        // de degradê radial novo por jogador a cada quadro
        ctx.globalAlpha = 0.6;
        ctx.drawImage(this.glowSprite(L.tint), lx - 28, ly - 28, 56, 56);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      // lado oposto à luz escurece um tiquinho (sombreamento)
      ctx.save();
      ctx.globalCompositeOperation = "multiply";
      for (const p of this.players) {
        if (p.dead) continue;
        if (p === this.opp && !this.oppSeenOrBot()) continue;
        const sx2 = p.x + L.dx * 12;
        const sy2 = p.y + L.dy * 12;
        const grad = ctx.createRadialGradient(sx2, sy2, 2, sx2, sy2, 26);
        grad.addColorStop(0, "rgba(120,120,140,.55)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(sx2, sy2, 26, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    for (const p of this.players) {
      if (p === this.opp && !this.oppSeenOrBot()) continue;
      this.drawShield(p);
    }
    // granadas voando: marcador preciso de onde vai cair
    // (anel + mira pulsando, encolhendo conforme ela desce),
    // sombra no chão e a granada girando no arco
    for (const g of this.grenades) {
      const f = clamp(g.t / g.dur, 0, 1);
      const owner = this.players[g.owner] ?? this.me;
      const ringR = GRENADE_BLAST_R * (0.35 + 0.65 * f);
      ctx.strokeStyle = "rgba(251,146,60,.85)";
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(g.tx, g.ty, ringR, this.time * 3, this.time * 3 + Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(253,230,138,.9)";
      ctx.lineWidth = 2.4;
      const pulse = 13 + Math.sin(this.time * 14) * 2.5;
      ctx.beginPath();
      ctx.arc(g.tx, g.ty, pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(g.tx - pulse - 7, g.ty);
      ctx.lineTo(g.tx - 5, g.ty);
      ctx.moveTo(g.tx + 5, g.ty);
      ctx.lineTo(g.tx + pulse + 7, g.ty);
      ctx.moveTo(g.tx, g.ty - pulse - 7);
      ctx.lineTo(g.tx, g.ty - 5);
      ctx.moveTo(g.tx, g.ty + 5);
      ctx.lineTo(g.tx, g.ty + pulse + 7);
      ctx.stroke();
      // sombra acompanhando no chão
      ctx.fillStyle = "rgba(0,0,0,.4)";
      ctx.beginPath();
      ctx.ellipse(g.x, g.y + 8, 11, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // corpo da granada subindo e descendo no arco
      const lift = Math.sin(f * Math.PI);
      const gy2 = g.y - lift * 46;
      const gs = 1 + lift * 0.55;
      ctx.save();
      ctx.translate(g.x, gy2);
      ctx.rotate(this.time * 9 + g.owner * 2);
      ctx.scale(gs, gs);
      ctx.fillStyle = "#3f6212";
      ctx.strokeStyle = "#1a2e05";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 1, 8.5, 10.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "rgba(26,46,5,.8)";
      ctx.lineWidth = 1.6;
      for (const yy of [-4, 0.5, 5]) {
        ctx.beginPath();
        ctx.moveTo(-8, yy);
        ctx.lineTo(8, yy);
        ctx.stroke();
      }
      ctx.fillStyle = "#365314";
      this.roundRect(-3.4, -14, 6.8, 5.5, 1.6);
      ctx.fill();
      ctx.strokeStyle = "#d6d3d1";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(5.5, -13, 3.6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = owner.color;
      ctx.beginPath();
      ctx.arc(0, 1, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (this.opts.mode === "duo") {
      // nome de cada bot do Duo em cima da cabeça: parceiro azul
      // contigo, rivais vermelhos — pra saber quem é quem
      ctx.textAlign = "center";
      ctx.font = "900 17px system-ui";
      for (const p of this.players) {
        if (p === this.me || p.dead || !p.name) continue;
        ctx.fillStyle = p.color;
        this.worldText(p.name, p.x, p.y - 40, "rgba(2,6,23,.85)");
      }
    }
    // bolhinhas de emoji por cima de tudo (partida online:
    // jogador real ou Bot da busca ranqueada)
    if (this.opts.mode === "online" || this.opts.rankedBot) {
      if (this.oppSeenOrBot()) this.drawEmojiBubble(this.opp);
      this.drawEmojiBubble(this.me);
    }
    // partículas por tipo (v188): faísca em risquinho na
    // direção do voo, poeira/fumaça em bolha macia que
    // cresce e desmancha, pedacinho sólido como antes
    ctx.lineCap = "round";
    for (const pt of this.particles) {
      const f = pt.t / pt.life;
      if (pt.kind === "spark") {
        ctx.globalAlpha = Math.max(0, 1 - f);
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(1, pt.r * 0.75);
        ctx.beginPath();
        ctx.moveTo(pt.x - pt.vx * 0.028, pt.y - pt.vy * 0.028);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
      } else if (pt.kind === "dust" || pt.kind === "smoke") {
        ctx.globalAlpha = Math.max(0, (1 - f) * (pt.kind === "smoke" ? 0.2 : 0.26));
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r * (1 + f * 1.9), 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.globalAlpha = Math.max(0, 1 - f);
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x - pt.r, pt.y - pt.r, pt.r * 2, pt.r * 2);
      }
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "center";
    for (const f of this.floaters) {
      ctx.globalAlpha = Math.max(0, 1 - f.t / (f.dur ?? 0.8));
      ctx.fillStyle = f.color;
      if (f.big) {
        // número de dano: nasce grande e assenta, com contorno escuro
        const pop = 1 + 0.55 * Math.max(0, 1 - f.t / 0.16);
        ctx.font = `900 ${Math.round(27 * pop)}px system-ui`;
        this.worldText(f.text, f.x, f.y, "rgba(69,10,10,.85)");
      } else {
        ctx.font = "900 24px system-ui";
        this.worldText(f.text, f.x, f.y);
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // com a tela final em HTML aberta, nada de barrinha: atrás
    // dela fica só a arena da última rodada
    if (this.phase !== "menu" && !this.endOverlayShown) this.drawHUD();
    if (this.phase === "play" || this.phase === "countdown" || this.phase === "roundEnd") {
      this.drawControls(this.me);
      if (this.opts.mode === "local") this.drawControls(this.opp);
      // o FPS não mora mais na arena (nem na lateral do mesmo
      // celular): ele fica pequenininho no canto do placar
      // superior, desenhado no drawHUD em todos os modos
    }

    if (this.phase === "countdown") {
      const c = Math.ceil(this.countT - 0.2);
      ctx.fillStyle = "rgba(4,6,16,.32)";
      ctx.fillRect(0, 0, W, H);
      // faixa horizontal escura com degradê nas pontas atrás da
      // contagem: leitura total sobre carros e escombros
      const bandTop = H / 2 - 92;
      const bandBottom = H / 2 + 134;
      const band = ctx.createLinearGradient(0, 0, W, 0);
      band.addColorStop(0, "rgba(4,8,20,0)");
      band.addColorStop(0.16, "rgba(4,8,20,.66)");
      band.addColorStop(0.5, "rgba(4,8,20,.78)");
      band.addColorStop(0.84, "rgba(4,8,20,.66)");
      band.addColorStop(1, "rgba(4,8,20,0)");
      ctx.fillStyle = band;
      ctx.fillRect(0, bandTop, W, bandBottom - bandTop);
      const hair = ctx.createLinearGradient(0, 0, W, 0);
      hair.addColorStop(0, "rgba(0,0,0,0)");
      hair.addColorStop(0.5, c > 0 ? "rgba(56,189,248,.9)" : "rgba(250,204,21,.95)");
      hair.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = hair;
      ctx.fillRect(0, bandTop, W, 2);
      ctx.fillRect(0, bandBottom - 2, W, 2);
      // pop rápido de escala a cada número (e no VAI!): nasce
      // maior e assenta em ~0,25s; sem movimento se o aparelho
      // pede redução de animação
      const reduced = this.reducedMotion;
      const progress =
        c > 0
          ? clamp(c + 0.2 - this.countT, 0, 1)
          : clamp((0.2 - this.countT) / 0.2, 0, 1);
      const pop = reduced ? 1 : 1 + 0.3 * Math.exp(-progress * 7);
      const countSize = Math.min(104, W * 0.27);
      ctx.save();
      ctx.translate(W / 2, H / 2 + 6);
      ctx.scale(pop, pop);
      ctx.transform(1, 0, -0.045, 1, 0, 0);
      ctx.textAlign = "center";
      ctx.lineJoin = "round";
      ctx.font = `${countSize}px "Black Ops One", system-ui, sans-serif`;
      const countGrad = ctx.createLinearGradient(0, -countSize, 0, countSize * 0.35);
      if (c > 0) {
        countGrad.addColorStop(0, "#ffffff");
        countGrad.addColorStop(0.55, "#bae6fd");
        countGrad.addColorStop(1, "#0284c7");
      } else {
        countGrad.addColorStop(0, "#ffffff");
        countGrad.addColorStop(0.5, "#fde68a");
        countGrad.addColorStop(1, "#d97706");
      }
      ctx.shadowColor = c > 0 ? "rgba(56,189,248,.75)" : "rgba(250,204,21,.85)";
      ctx.shadowBlur = 22;
      ctx.strokeStyle = "rgba(2,6,16,.95)";
      ctx.lineWidth = Math.max(6, countSize * 0.09);
      const countText = c > 0 ? String(c) : "VAI!";
      ctx.strokeText(countText, 0, countSize * 0.36);
      ctx.fillStyle = countGrad;
      ctx.fillText(countText, 0, countSize * 0.36);
      ctx.restore();
      ctx.shadowBlur = 0;
      ctx.textAlign = "center";
      ctx.font = "700 17px \"Chakra Petch\", system-ui, sans-serif";
      ctx.fillStyle = "#e0e7ff";
      ctx.shadowColor = "rgba(0,0,0,.8)";
      ctx.shadowBlur = 6;
      ctx.fillText(
        `RODADA ${this.me.score + this.opp.score + 1} — PREPARE-SE!`,
        W / 2,
        H / 2 + 82,
      );
      // nome da arena da rodada: muda a cada rodada, rodando pelas 4
      ctx.font = "700 21px \"Chakra Petch\", system-ui, sans-serif";
      ctx.fillStyle = "#fde047";
      ctx.fillText(ARENA_NAME[this.arena].toUpperCase(), W / 2, H / 2 + 114);
      ctx.shadowBlur = 0;
    }
    // anúncio da rodada/partida no canvas: some quando a tela
    // final em HTML entra, pra arena aparecer limpa atrás dela
    // (o VITÓRIA!/DERROTA! e o placar ficam só na faixa dela)
    if (
      (this.phase === "roundEnd" || this.phase === "matchEnd") &&
      !this.endOverlayShown
    ) {
      const duoMode = this.opts.mode === "duo";
      // partida decidida (alguém chegou a 4 ou o servidor já
      // fechou): VITÓRIA!/DERROTA! sai do PLACAR (e do
      // vencedor do servidor no online), nunca das marcas de
      // morto — snapshot atrasado, morte dupla ou parceiro
      // caído não podem esconder nem inverter o título final
      const matchDecided =
        this.phase === "matchEnd" ||
        this.me.score >= WIN_SCORE ||
        this.opp.score >= WIN_SCORE;
      const iWonMatch =
        this.serverWinner !== null
          ? this.serverWinner === this.me.slot
          : this.me.score > this.opp.score;
      const iWonRound = matchDecided
        ? iWonMatch
        : duoMode
          ? !this.teamAlive(1)
          : this.opp.dead && !this.me.dead;
      const oppWonRound = matchDecided
        ? !iWonMatch
        : duoMode
          ? !this.teamAlive(0)
          : this.me.dead && !this.opp.dead;
      if (iWonRound || oppWonRound) {
        const winner = iWonRound ? this.me : this.opp;
        const myName = duoMode ? "TEU DUO" : this.myDisplayName();
        const oppName = duoMode ? "DUO RIVAL" : this.oppDisplayName();
        const winnerName = iWonRound ? myName : oppName;
        const matchWon = matchDecided;
        const titleY = H / 2 - 16;
        let titleSize = Math.min(40, W * 0.1);
        // onde a pílula do placar começa no anúncio de rodada
        // (abaixo do "VENCEU A RODADA!"); no fim da partida ela
        // segue o perfil de sempre, a partir do VITÓRIA!/DERROTA!
        let roundPillY = 0;
        if (matchWon) {
          // fim da partida (pedido do dono, 2026-12-27): o
          // anúncio já é "VITÓRIA!"/"DERROTA!" grandão, do
          // ponto de vista do jogador local (no X1 Local, o
          // azul de baixo; no Duo, o duo dele) — igual à faixa
          // da tela final que entra logo depois, sem
          // "<nome> VENCEU A PARTIDA!"
          titleSize = Math.min(58, W * 0.15);
          // faixa escura com degradê nas pontas atrás do título
          // e da pílula do placar, igual ao banner de rodada
          const bandTop = titleY - titleSize - 18;
          const bandBottom = titleY + titleSize + 66;
          const band = ctx.createLinearGradient(0, 0, W, 0);
          band.addColorStop(0, "rgba(4,8,20,0)");
          band.addColorStop(0.16, "rgba(4,8,20,.68)");
          band.addColorStop(0.5, "rgba(4,8,20,.8)");
          band.addColorStop(0.84, "rgba(4,8,20,.68)");
          band.addColorStop(1, "rgba(4,8,20,0)");
          ctx.fillStyle = band;
          ctx.fillRect(0, bandTop, W, bandBottom - bandTop);
          const hair = ctx.createLinearGradient(0, 0, W, 0);
          hair.addColorStop(0, "rgba(0,0,0,0)");
          hair.addColorStop(
            0.5,
            iWonRound ? "rgba(250,204,21,.9)" : "rgba(244,63,94,.9)",
          );
          hair.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = hair;
          ctx.fillRect(0, bandTop, W, 2);
          ctx.fillRect(0, bandBottom - 2, W, 2);
          ctx.font = `${titleSize}px "Black Ops One", system-ui, sans-serif`;
          const titleGrad = ctx.createLinearGradient(
            0,
            titleY - titleSize,
            0,
            titleY + titleSize * 0.2,
          );
          if (iWonRound) {
            titleGrad.addColorStop(0, "#ffffff");
            titleGrad.addColorStop(0.45, "#fde68a");
            titleGrad.addColorStop(0.78, "#f59e0b");
            titleGrad.addColorStop(1, "#38bdf8");
          } else {
            titleGrad.addColorStop(0, "#ffffff");
            titleGrad.addColorStop(0.45, "#fecdd3");
            titleGrad.addColorStop(1, "#be123c");
          }
          ctx.shadowColor = iWonRound
            ? "rgba(250,204,21,.65)"
            : "rgba(244,63,94,.6)";
          ctx.shadowBlur = 18;
          ctx.textAlign = "center";
          ctx.lineJoin = "round";
          ctx.strokeStyle = "rgba(2,6,16,.95)";
          ctx.lineWidth = Math.max(5, titleSize * 0.11);
          const endTitle = iWonRound ? "VITÓRIA!" : "DERROTA!";
          ctx.strokeText(endTitle, W / 2, titleY);
          ctx.fillStyle = titleGrad;
          ctx.fillText(endTitle, W / 2, titleY);
          ctx.shadowBlur = 0;
        } else {
          // anúncio da rodada refeito (pedidos do dono,
          // 2026-12-27: tirar o verificado daqui e deixar o
          // nome mais bonito): nome grandão na Black Ops One
          // do jogo, com gradiente metálico na cor de quem
          // venceu, contorno escuro grosso e brilho; embaixo,
          // "VENCEU A RODADA!" menor em Chakra Petch espaçado,
          // entre dois filetes com losango. Sem selo de
          // verificado neste anúncio — ele fica só na barra do
          // topo e no placar final. Faixa escura com degradê nas
          // pontas atrás de tudo (nome, subtítulo e destaque de
          // ponto) pra ler sobre carros e escombros, e nome
          // comprido encolhe pra caber na tela.
          const palette = iWonRound
            ? { light: "#bae6fd", mid: winner.color, deep: "#0369a1" }
            : { light: "#fecdd3", mid: winner.color, deep: "#9f1239" };
          let nameSize = Math.min(48, W * 0.125);
          const nameFont = () =>
            `${nameSize}px "Black Ops One", system-ui, sans-serif`;
          ctx.font = nameFont();
          const rawNameW = ctx.measureText(winnerName).width;
          if (rawNameW > W - 36) {
            nameSize = Math.max(20, (nameSize * (W - 36)) / rawNameW);
          }
          const nameY = H / 2 - 20;
          // subtítulo espaçado, medido letra a letra
          const sub = "VENCEU A RODADA!";
          let subSize = Math.max(15, Math.min(21, nameSize * 0.44));
          const measureSub = () => {
            ctx.font = `700 ${subSize}px "Chakra Petch", system-ui, sans-serif`;
            const tracking = subSize * 0.22;
            const widths = [...sub].map((ch) => ctx.measureText(ch).width);
            const total =
              widths.reduce((a, b) => a + b, 0) + tracking * (sub.length - 1);
            return { widths, tracking, total };
          };
          let subM = measureSub();
          if (subM.total > W - 48) {
            subSize = Math.max(12, (subSize * (W - 48)) / subM.total);
            subM = measureSub();
          }
          const subY = nameY + nameSize * 0.58 + subSize;
          roundPillY = subY + 18;
          // faixa escura com degradê nas pontas + filetes na cor
          // do vencedor, cobrindo também o destaque de ponto
          const bandTop = nameY - nameSize - 16;
          const bandBottom = roundPillY + 48;
          const band = ctx.createLinearGradient(0, 0, W, 0);
          band.addColorStop(0, "rgba(4,8,20,0)");
          band.addColorStop(0.16, "rgba(4,8,20,.68)");
          band.addColorStop(0.5, "rgba(4,8,20,.8)");
          band.addColorStop(0.84, "rgba(4,8,20,.68)");
          band.addColorStop(1, "rgba(4,8,20,0)");
          ctx.fillStyle = band;
          ctx.fillRect(0, bandTop, W, bandBottom - bandTop);
          const hair = ctx.createLinearGradient(0, 0, W, 0);
          hair.addColorStop(0, "rgba(0,0,0,0)");
          hair.addColorStop(0.5, palette.mid);
          hair.addColorStop(1, "rgba(0,0,0,0)");
          ctx.globalAlpha = 0.75;
          ctx.fillStyle = hair;
          ctx.fillRect(0, bandTop, W, 2);
          ctx.fillRect(0, bandBottom - 2, W, 2);
          ctx.globalAlpha = 1;
          // filetes laterais do subtítulo, com losango na ponta
          const lineY = subY - subSize * 0.36;
          const lineLen = Math.min(54, (W - subM.total) / 2 - 32);
          if (lineLen > 16) {
            for (const dir of [-1, 1]) {
              const innerX = W / 2 + dir * (subM.total / 2 + 16);
              const outerX = innerX + dir * lineLen;
              const lg = ctx.createLinearGradient(innerX, 0, outerX, 0);
              lg.addColorStop(0, palette.mid);
              lg.addColorStop(1, "rgba(0,0,0,0)");
              ctx.fillStyle = lg;
              ctx.fillRect(
                Math.min(innerX, outerX),
                lineY - 1,
                lineLen,
                2,
              );
              ctx.save();
              ctx.translate(innerX - dir * 7, lineY);
              ctx.rotate(Math.PI / 4);
              ctx.fillStyle = palette.mid;
              const d = 4.5;
              ctx.fillRect(-d / 2, -d / 2, d, d);
              ctx.restore();
            }
          }
          // nome + subtítulo com leve inclinação, cara de jogo
          ctx.save();
          ctx.translate(W / 2, nameY);
          ctx.transform(1, 0, -0.045, 1, 0, 0);
          ctx.translate(-W / 2, -nameY);
          ctx.textAlign = "center";
          ctx.lineJoin = "round";
          ctx.miterLimit = 2;
          ctx.font = nameFont();
          const nameGrad = ctx.createLinearGradient(
            0,
            nameY - nameSize,
            0,
            nameY + nameSize * 0.18,
          );
          nameGrad.addColorStop(0, "#ffffff");
          nameGrad.addColorStop(0.35, palette.light);
          nameGrad.addColorStop(0.65, palette.mid);
          nameGrad.addColorStop(1, palette.deep);
          ctx.shadowColor = "rgba(0,0,0,.75)";
          ctx.shadowBlur = 16;
          ctx.shadowOffsetY = 4;
          ctx.strokeStyle = "rgba(2,6,16,.95)";
          ctx.lineWidth = Math.max(5, nameSize * 0.17);
          ctx.strokeText(winnerName, W / 2, nameY);
          ctx.shadowColor = palette.mid;
          ctx.shadowBlur = 18;
          ctx.shadowOffsetY = 0;
          ctx.fillStyle = nameGrad;
          ctx.fillText(winnerName, W / 2, nameY);
          ctx.shadowBlur = 0;
          ctx.strokeStyle = "rgba(255,255,255,.28)";
          ctx.lineWidth = 1.2;
          ctx.strokeText(winnerName, W / 2, nameY);
          // subtítulo: branco com contorno, letra a letra
          ctx.font = `700 ${subSize}px "Chakra Petch", system-ui, sans-serif`;
          ctx.textAlign = "left";
          ctx.shadowColor = "rgba(0,0,0,.8)";
          ctx.shadowBlur = 8;
          ctx.shadowOffsetY = 2;
          ctx.strokeStyle = "rgba(2,6,16,.9)";
          ctx.lineWidth = Math.max(3, subSize * 0.22);
          ctx.fillStyle = "#f8fafc";
          let cx = W / 2 - subM.total / 2;
          [...sub].forEach((ch, i) => {
            ctx.strokeText(ch, cx, subY);
            ctx.fillText(ch, cx, subY);
            cx += (subM.widths[i] ?? 0) + subM.tracking;
          });
          ctx.restore();
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
          ctx.textAlign = "center";
        }
        if (!matchWon) {
          // destaque rápido da rodada no lugar de repetir o
          // placar (ele já tá na barra do topo): quem pontuou e
          // que a próxima rodada já vem
          const highlight = duoMode
            ? iWonRound
              ? "+1 PONTO PRO TEU DUO • Próxima rodada em instantes"
              : "+1 PONTO DO DUO RIVAL • Próxima rodada em instantes"
            : iWonRound
              ? "+1 PONTO • Próxima rodada em instantes"
              : "+1 PONTO DO RIVAL • Próxima rodada em instantes";
          let hlSize = 15;
          ctx.font = `700 ${hlSize}px "Chakra Petch", system-ui, sans-serif`;
          const hlW = ctx.measureText(highlight).width;
          if (hlW > W - 72) {
            hlSize = Math.max(11, (hlSize * (W - 72)) / hlW);
            ctx.font = `700 ${hlSize}px "Chakra Petch", system-ui, sans-serif`;
          }
          const pillW = Math.min(W - 32, ctx.measureText(highlight).width + 36);
          ctx.fillStyle = "rgba(6,9,20,.85)";
          this.roundRect(W / 2 - pillW / 2, roundPillY, pillW, 34, 17);
          ctx.fill();
          ctx.strokeStyle = winner.color;
          ctx.globalAlpha = 0.75;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.fillStyle = "#f8fafc";
          ctx.textAlign = "center";
          ctx.shadowColor = "rgba(0,0,0,.8)";
          ctx.shadowBlur = 5;
          ctx.fillText(highlight, W / 2, roundPillY + 22);
          ctx.shadowBlur = 0;
        } else {
          // fim da partida: placar embaixo numa pílula escura,
          // nomes em maiúsculas e sem selo neste anúncio (o selo
          // fica na barra do topo e no placar final em HTML)
          const scoreMid = `  ${this.me.score} × ${this.opp.score}  `;
          let scoreSize = 19;
          const measureScore = () => {
            ctx.font = `900 ${scoreSize}px system-ui`;
            const parts = {
              myW: ctx.measureText(myName).width,
              midW: ctx.measureText(scoreMid).width,
              oppW: ctx.measureText(oppName).width,
            };
            return { ...parts, total: parts.myW + parts.midW + parts.oppW };
          };
          let score = measureScore();
          if (score.total > W - 52) {
            scoreSize = Math.max(11, (scoreSize * (W - 52)) / score.total);
            score = measureScore();
          }
          const pillW = score.total + 36;
          const pillY = H / 2 + titleSize + 14;
          ctx.fillStyle = "rgba(6,9,20,.85)";
          this.roundRect(W / 2 - pillW / 2, pillY, pillW, 34, 17);
          ctx.fill();
          ctx.strokeStyle = "rgba(165,180,252,.45)";
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = "#ffffff";
          ctx.font = `900 ${scoreSize}px system-ui`;
          ctx.textAlign = "left";
          let sx = W / 2 - score.total / 2;
          const scoreY = pillY + 23;
          ctx.fillText(myName, sx, scoreY);
          sx += score.myW;
          ctx.fillText(scoreMid, sx, scoreY);
          sx += score.midW;
          ctx.fillText(oppName, sx, scoreY);
          ctx.textAlign = "center";
        }
      }
    }
  }
}
