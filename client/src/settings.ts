// Ajustes do jogador: arma, arena, FPS, gráficos (Baixo/Alto), música,
// personagem, skin, modo ranqueado escolhido (a patente que
// o menu mostra), layout e transparência dos botões.
//
// Com o perfil aberto, os ajustes moram nas colunas do perfil
// no servidor do jogo: ao entrar, attachProfileSettings
// busca os ajustes do perfil e cada mudança volta pra ela
// pela ação saveProfileSettings. Sem perfil aberto, o ajuste
// vale só nesta abertura do jogo.
//
// O HUD (layout + transparência dos botões) tem ainda uma
// cópia no aparelho, uma por perfil
// (localStorage "hudLayout_<nome do perfil>"): ela entra em
// vigor na hora de abrir o perfil, antes da resposta do
// servidor, e
// segura o layout se um salvamento se perder (saiu rápido,
// sem rede). Sair do perfil NÃO apaga essa cópia — só a
// chave do perfil sai. Se o servidor voltar sem layout mas a cópia da
// perfil tiver um, o HUD da cópia volta e é regravado no
// servidor. Perfil diferente no mesmo celular tem a cópia
// dela, sem mexer na do outro.

import { api } from "./api";
import { isCharacterId, normalizeArenaId } from "./game";
import type {
  ArenaId,
  CharacterId,
  FpsCap,
  GraphicsMode,
  SkinId,
  WeaponId,
} from "./game";

export type ControlId = "joy" | "fire" | "shield" | "kit" | "grenade";

export interface ControlSpot {
  // centro do botão, em fração da largura/altura da tela
  x: number;
  y: number;
  // multiplicador do tamanho padrão (0.6 = bem menor, 1.8 = bem maior)
  scale: number;
}

export type ControlsLayout = Record<ControlId, ControlSpot>;

export interface PlayerSettings {
  weapon: WeaponId;
  redWeapon: WeaponId;
  fps: FpsCap;
  // gráficos: "baixo" = visual antigo sem luz/sombra/efeitos
  // de tiro novos; "alto" = visual com luz, sombra e efeitos
  graphics: GraphicsMode;
  showFps: boolean;
  musicOn: boolean;
  arena: ArenaId;
  character: CharacterId;
  redCharacter: CharacterId;
  skin: SkinId;
  // nível do Bot do treino/Duo (Fácil/Normal/Difícil),
  // escolhido no menu e salvo no perfil
  difficulty: "facil" | "normal" | "dificil";
  // modo ranqueado escolhido no lobby/perfil: decide qual
  // patente e quantos pontos o menu mostra (Contra Bot ou
  // Online). Salvo no perfil: sair e reabrir mantém a
  // patente que o jogador colocou no menu
  rankedKind: "bot" | "online";
  controlsLayout: ControlsLayout | null;
  controlsOpacity: number;
}

// padrão do jogo (perfil que ainda não salvou ajuste nenhum
// começa daqui, nunca dos ajustes do perfil anterior neste
// aparelho)
const DEFAULT_SETTINGS: PlayerSettings = {
  weapon: "fuzil",
  redWeapon: "fuzil",
  fps: 120,
  graphics: "alto",
  showFps: true,
  musicOn: true,
  arena: "classica",
  character: "cao-brian",
  redCharacter: "bebe-stive",
  skin: "padrao",
  difficulty: "normal",
  rankedKind: "online",
  controlsLayout: null,
  // HUD novo/sem opacidade escolhida: 45% visível (ver
  // layout.ts); quem tava no padrão antigo (70%) cai no
  // novo, opacidade escolhida no editor fica como tá
  controlsOpacity: 0.45,
};

// ajustes valendo agora nesta abertura (padrão do jogo até a
// perfil entrar e trazer os dela)
export const settings: PlayerSettings = { ...DEFAULT_SETTINGS };

let savedProfileKey: string | null = null;
let profileName: string | null = null;
let dirty = false;
let saveTimer: number | undefined;
let saving = false;
// ajustes mexidos enquanto os do perfil estão chegando: a
// mudança nova do jogador ganha do valor salvo no perfil
let changedWhileAttaching: Set<keyof PlayerSettings> | null = null;
// enquanto os ajustes do perfil não chegam, NENHUM salvamento
// sai: salvar os ajustes inteiros nesse meio-tempo gravaria
// o padrão (ou o do perfil anterior) por cima do que tá salvo
// no perfil — era assim que o HUD personalizado sumia do
// servidor e voltava pro padrão na próxima abertura
let attaching = false;

// ---------- cópia do HUD no aparelho, uma por perfil ----------
interface HudCache {
  layout: ControlsLayout | null;
  opacity: number;
  // versão do padrão de opacidade da cópia: cópia antiga
  // (sem versão) com 70% era o padrão velho e cai no novo
  // (45%); cópia nova preserva até um 70% escolhido à mão
  opacityV?: number;
}

function hudCacheKey(name: string): string {
  return `hudLayout_${name.trim().toLowerCase()}`;
}

function readHudCache(name: string | null): HudCache | null {
  if (!name) return null;
  try {
    const raw = window.localStorage.getItem(hudCacheKey(name));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<HudCache>;
    const layout =
      parsed.layout && typeof parsed.layout === "object"
        ? (parsed.layout as ControlsLayout)
        : null;
    const rawOpacity =
      typeof parsed.opacity === "number" && Number.isFinite(parsed.opacity)
        ? Math.min(1, Math.max(0.25, parsed.opacity))
        : 0.45;
    const opacity =
      parsed.opacityV !== 2 && rawOpacity === 0.7 ? 0.45 : rawOpacity;
    return { layout, opacity };
  } catch {
    return null;
  }
}

function writeHudCache() {
  if (!profileName) return;
  try {
    const cache: HudCache = {
      layout: settings.controlsLayout,
      opacity: settings.controlsOpacity,
      opacityV: 2,
    };
    window.localStorage.setItem(
      hudCacheKey(profileName),
      JSON.stringify(cache),
    );
  } catch {
    /* sem espaço/permissão: o servidor continua sendo a fonte */
  }
}

// ---------- cópia do modo ranqueado neste aparelho, uma por perfil ----------
// A patente do menu tem que voltar certa já na abertura, sem
// esperar o servidor — e mesmo se o jogador sair do jogo
// logo depois de tocar no modo, antes do salvamento chegar
// na conta. `pending` = a escolha ainda não foi confirmada
// pelo servidor: ao reabrir, ela ganha do valor velho da
// conta e é regravada. Confirmada, quem manda é a conta
// (trocar num outro aparelho vale aqui na próxima abertura).
interface RankedKindCache {
  kind: "bot" | "online";
  pending: boolean;
}

function rankedKindCacheKey(name: string): string {
  return `rankedKind_${name.trim().toLowerCase()}`;
}

function readRankedKindCache(name: string | null): RankedKindCache | null {
  if (!name) return null;
  try {
    const raw = window.localStorage.getItem(rankedKindCacheKey(name));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RankedKindCache>;
    if (parsed.kind !== "bot" && parsed.kind !== "online") return null;
    return { kind: parsed.kind, pending: parsed.pending === true };
  } catch {
    return null;
  }
}

function writeRankedKindCache(kind: "bot" | "online", pending: boolean) {
  if (!profileName) return;
  try {
    const cache: RankedKindCache = { kind, pending };
    window.localStorage.setItem(
      rankedKindCacheKey(profileName),
      JSON.stringify(cache),
    );
  } catch {
    /* sem espaço/permissão: a conta continua sendo a fonte */
  }
}

// salvamento confirmado pelo servidor: a cópia deste
// aparelho deixa de ser "pendente" (só se o modo gravado é
// o que continua valendo — trocar no meio do salvamento
// mantém a escolha nova pendente até ela gravar)
function confirmRankedKindCache(savedKind: "bot" | "online") {
  if (settings.rankedKind !== savedKind) return;
  const cache = readRankedKindCache(profileName);
  if (cache?.kind === savedKind && cache.pending) {
    writeRankedKindCache(savedKind, false);
  }
}

// ---------- cópia do personagem equipado neste aparelho, uma por perfil ----------
// Personagem/skin equipados têm a mesma cópia pendente do
// modo ranqueado (2026-12-31, pedido do dono: "quando eu
// aperto sair do jogo sai o personagem que eu coloquei"):
// escolher o personagem grava a cópia na hora; sair do jogo
// antes da gravação chegar na conta (ou servidor caindo,
// HTTP 503) não perde a escolha — ao reabrir, a cópia
// pendente ganha do valor velho da conta e é regravada.
// Confirmada pelo servidor, quem manda é a conta.
interface VisualCache {
  character: CharacterId;
  skin: SkinId;
  pending: boolean;
}

function visualCacheKey(name: string): string {
  return `visual_${name.trim().toLowerCase()}`;
}

function readVisualCache(name: string | null): VisualCache | null {
  if (!name) return null;
  try {
    const raw = window.localStorage.getItem(visualCacheKey(name));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<VisualCache>;
    if (!isCharacterId(parsed.character)) return null;
    const skin: SkinId = parsed.skin === "dourada" ? "dourada" : "padrao";
    return {
      character: parsed.character,
      skin,
      pending: parsed.pending === true,
    };
  } catch {
    return null;
  }
}

function writeVisualCache(pending: boolean) {
  if (!profileName) return;
  try {
    const cache: VisualCache = {
      character: settings.character,
      skin: settings.skin,
      pending,
    };
    window.localStorage.setItem(
      visualCacheKey(profileName),
      JSON.stringify(cache),
    );
  } catch {
    /* sem espaço/permissão: a conta continua sendo a fonte */
  }
}

function confirmVisualCache(saved: PlayerSettings) {
  if (settings.character !== saved.character || settings.skin !== saved.skin) {
    return;
  }
  const cache = readVisualCache(profileName);
  if (
    cache?.pending &&
    cache.character === saved.character &&
    cache.skin === saved.skin
  ) {
    writeVisualCache(false);
  }
}

async function save() {
  if (!savedProfileKey || !dirty || saving || attaching) return;
  const profileKey = savedProfileKey;
  const snapshot = { ...settings };
  saving = true;
  dirty = false;
  try {
    const res = await api.saveProfileSettings({
      profileKey,
      settings: snapshot,
    });
    if (!res.ok) dirty = true;
    else if (savedProfileKey === profileKey) {
      confirmRankedKindCache(snapshot.rankedKind);
      confirmVisualCache(snapshot);
    }
  } catch {
    // sem rede agora: tenta de novo na próxima mudança
    dirty = true;
  } finally {
    saving = false;
    if (dirty && savedProfileKey === profileKey && !attaching) {
      scheduleSave(3000);
    }
  }
}

function scheduleSave(delay = 250) {
  if (!savedProfileKey || attaching) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void save(), delay);
}

// muda um ajuste: vale na hora e, com o perfil aberto, volta
// pro perfil no servidor; HUD mexido também atualiza a cópia
// do perfil neste aparelho na hora (inclusive voltar ao
// padrão, pra cópia não ressuscitar o layout antigo)
export function updateSettings(change: Partial<PlayerSettings>) {
  let changed = false;
  for (const key of Object.keys(change) as (keyof PlayerSettings)[]) {
    const value = change[key];
    if (value !== undefined && settings[key] !== value) {
      Object.assign(settings, { [key]: value });
      changedWhileAttaching?.add(key);
      changed = true;
    }
  }
  if (changed) {
    if ("controlsLayout" in change || "controlsOpacity" in change) {
      writeHudCache();
    }
    if ("rankedKind" in change) {
      // cópia do aparelho na hora, pendente até o servidor
      // confirmar: sair do jogo logo depois de escolher o
      // modo não perde a patente colocada no menu
      writeRankedKindCache(settings.rankedKind, true);
    }
    if ("character" in change || "skin" in change) {
      // personagem equipado: cópia do aparelho na hora,
      // pendente até o servidor confirmar — sair do jogo
      // logo depois de equipar não perde o personagem
      writeVisualCache(true);
    }
    dirty = true;
    scheduleSave();
  }
}

// Entrou no perfil: o HUD da cópia desto perfil neste aparelho
// vale na hora (antes da partida), depois os ajustes salvos
// no perfil chegam do servidor e passam a valer — e cada
// mudança passa a salvar no perfil. Servidor sem layout mas
// cópia com layout: o HUD da cópia volta e é regravado no
// servidor. Perfil sem ajuste salvo ainda recebe os ajustes
// atuais desta abertura.
export async function attachProfileSettings(
  profileKey: string,
  name?: string,
): Promise<void> {
  savedProfileKey = profileKey;
  profileName = name ?? profileName;
  attaching = true;
  changedWhileAttaching = new Set();
  const cache = readHudCache(profileName);
  if (cache?.layout) {
    settings.controlsLayout = cache.layout;
    settings.controlsOpacity = cache.opacity;
  } else {
    // sem cópia desto perfil: o HUD do perfil anterior sai de
    // cena já, até o servidor mandar o desta (ou ficar o
    // padrão, se ela nunca editou)
    settings.controlsLayout = null;
    settings.controlsOpacity = 0.45;
  }
  // patente do menu: a cópia desto perfil neste aparelho
  // vale na hora (reabrir já mostra o modo escolhido, sem
  // esperar o servidor); sem cópia, o modo do perfil
  // anterior sai de cena e vale o padrão até a conta mandar
  const rankedCache = readRankedKindCache(profileName);
  settings.rankedKind = rankedCache?.kind ?? DEFAULT_SETTINGS.rankedKind;
  // personagem equipado: a cópia desto perfil neste aparelho
  // vale na hora (reabrir já mostra quem ele equipou, sem
  // esperar o servidor); sem cópia, o personagem do perfil
  // anterior sai de cena e vale o padrão até a conta mandar
  const visualCache = readVisualCache(profileName);
  settings.character = visualCache?.character ?? DEFAULT_SETTINGS.character;
  settings.skin = visualCache?.skin ?? DEFAULT_SETTINGS.skin;
  try {
    const result = await api.getProfileSettings({ profileKey });
    if (savedProfileKey !== profileKey) return;
    const saved = result.settings;
    const changed = changedWhileAttaching;
    if (!saved) {
      // perfil ainda sem ajustes no servidor: vale o padrão do
      // jogo (nunca os ajustes/HUD do perfil anterior neste
      // aparelho — cado perfil tem os seus), menos o que o
      // jogador acabou de mexer e o HUD da cópia desto perfil,
      // que sobe pro servidor agora
      for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof PlayerSettings)[]) {
        if (changed.has(key)) continue;
        if (
          (key === "controlsLayout" || key === "controlsOpacity") &&
          cache?.layout
        ) {
          continue;
        }
        // modo ranqueado da cópia desto perfil também fica
        // (e sobe pra conta logo abaixo)
        if (key === "rankedKind" && rankedCache) continue;
        // personagem equipado da cópia desto perfil também
        // fica (e sobe pra conta logo abaixo)
        if ((key === "character" || key === "skin") && visualCache) continue;
        Object.assign(settings, { [key]: DEFAULT_SETTINGS[key] });
      }
      if (cache?.layout && !changed.has("controlsLayout")) dirty = true;
      if (rankedCache && !changed.has("rankedKind")) dirty = true;
      if (visualCache && !changed.has("character") && !changed.has("skin")) {
        dirty = true;
      }
      return;
    }
    for (const key of Object.keys(saved) as (keyof PlayerSettings)[]) {
      if (
        key === "controlsLayout" ||
        key === "controlsOpacity" ||
        key === "rankedKind" ||
        key === "character" ||
        key === "skin"
      ) {
        continue;
      }
      if (!changed.has(key)) {
        // arena salva com o id antigo ("faroeste", arena que
        // saiu na v208) cai na Porto Pirata que ocupou o lugar
        const value = key === "arena" ? normalizeArenaId(saved.arena) : saved[key];
        Object.assign(settings, { [key]: value });
      }
    }
    if (!changed.has("rankedKind")) {
      if (saved.rankedKind == null) {
        // conta ainda sem modo salvo (escolheu antes desta
        // versão, ou a gravação se perdeu): a cópia do
        // aparelho fica e sobe pra conta; sem cópia, padrão
        if (rankedCache) dirty = true;
      } else if (rankedCache?.pending && rankedCache.kind !== saved.rankedKind) {
        // escolheu o modo e saiu do jogo antes da gravação
        // chegar na conta: a escolha deste aparelho ganha do
        // valor velho e é regravada agora
        settings.rankedKind = rankedCache.kind;
        dirty = true;
      } else {
        // conta manda (inclusive troca feita em outro
        // aparelho) e a cópia daqui espelha confirmada
        settings.rankedKind = saved.rankedKind;
        writeRankedKindCache(saved.rankedKind, false);
      }
    }
    if (!changed.has("character") && !changed.has("skin")) {
      if (saved.character == null && saved.skin == null) {
        // conta ainda sem personagem salvo (recriada, por
        // exemplo) NÃO é "soldado escolhido": o personagem
        // equipado neste aparelho fica e sobe pra conta
        // (b20261231-8 — era assim que o Bebê Stive sumia)
        if (visualCache) dirty = true;
      } else if (
        visualCache?.pending &&
        (visualCache.character !== saved.character ||
          visualCache.skin !== saved.skin)
      ) {
        // equipou o personagem e saiu do jogo antes da
        // gravação chegar na conta: a escolha deste aparelho
        // ganha do valor velho e é regravada agora
        settings.character = visualCache.character;
        settings.skin = visualCache.skin;
        dirty = true;
      } else {
        // conta manda (inclusive troca feita em outro
        // aparelho) e a cópia daqui espelha confirmada;
        // campo vazio isolado mantém a cópia do aparelho
        settings.character =
          saved.character ??
          visualCache?.character ??
          DEFAULT_SETTINGS.character;
        settings.skin =
          saved.skin ?? visualCache?.skin ?? DEFAULT_SETTINGS.skin;
        if (saved.character == null || saved.skin == null) dirty = true;
        else writeVisualCache(false);
      }
    }
    if (!changed.has("controlsLayout")) {
      if (saved.controlsLayout) {
        settings.controlsLayout = saved.controlsLayout;
        if (!changed.has("controlsOpacity")) {
          settings.controlsOpacity = saved.controlsOpacity;
        }
      } else if (cache?.layout) {
        // servidor sem layout (salvamento perdido/apagado) mas
        // a cópia do perfil neste aparelho tem: restaura e
        // regrava no servidor em vez de voltar pro padrão
        settings.controlsLayout = cache.layout;
        if (!changed.has("controlsOpacity")) {
          settings.controlsOpacity = cache.opacity;
        }
        dirty = true;
      } else {
        settings.controlsLayout = null;
        if (!changed.has("controlsOpacity")) {
          settings.controlsOpacity = saved.controlsOpacity;
        }
      }
    }
    // cópia do aparelho sempre espelha o HUD que valeu
    writeHudCache();
    if (changed.size > 0) dirty = true;
    else if (!dirty) dirty = false;
  } catch {
    /* sem rede agora: vale a cópia do aparelho nesta abertura */
  } finally {
    if (savedProfileKey === profileKey) {
      attaching = false;
      changedWhileAttaching = null;
      if (dirty) scheduleSave();
    }
  }
}

// Antes de sair do perfil: manda na hora qualquer ajuste que
// ainda tava esperando o salvamento agendado, pra fechar o
// editor e sair em seguida não perder o HUD. O retrato dos
// ajustes e a chave do perfil são capturados aqui, então mesmo que
// outro perfil entre logo depois, nada salva no perfil errada.
export async function flushProfileSettings(): Promise<void> {
  const profileKey = savedProfileKey;
  if (!profileKey || !dirty) return;
  // ajustes do perfil ainda chegando: espera eles valerem pra
  // não gravar o padrão por cima do salvo no perfil
  for (let i = 0; i < 50 && attaching && savedProfileKey === profileKey; i++) {
    await new Promise((resolve) => window.setTimeout(resolve, 100));
  }
  if (savedProfileKey !== profileKey) return;
  window.clearTimeout(saveTimer);
  const snapshot = { ...settings };
  dirty = false;
  try {
    const res = await api.saveProfileSettings({
      profileKey,
      settings: snapshot,
    });
    if (!res.ok) dirty = true;
    else if (savedProfileKey === profileKey) {
      confirmRankedKindCache(snapshot.rankedKind);
      confirmVisualCache(snapshot);
    }
  } catch {
    // sem rede: a cópia do HUD no aparelho segura o layout e
    // ele regrava no servidor na próxima abertura do perfil
    dirty = true;
  }
}

// Saiu do perfil: para de salvar ajustes nela. Só a chave do perfil
// sai — a cópia do HUD do perfil neste aparelho fica, e o que
// já tá valendo continua até fechar o jogo.
export function detachProfileSettings(profileKey?: string) {
  if (profileKey && savedProfileKey !== profileKey) return;
  savedProfileKey = null;
  profileName = null;
  attaching = false;
  changedWhileAttaching = null;
  dirty = false;
  window.clearTimeout(saveTimer);
}
