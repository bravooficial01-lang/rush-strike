// Layout personalizado dos botões da partida (editor estilo Free
// Fire nas Configurações): posição e tamanho de cada botão —
// joystick, atirar, escudo, kit e granada — e a transparência de
// todos eles, guardados nos ajustes do perfil (ver settings.ts);
// sem perfil aberto, valem só nesta abertura.
//
// A posição é guardada em fração da tela (0..1), então o mesmo
// layout vale em qualquer tamanho de celular. O tamanho é um
// multiplicador do tamanho padrão daquele botão (1 = padrão).
// Sem layout salvo (null), o jogo usa as posições de sempre.

import {
  settings,
  updateSettings,
  type ControlId,
  type ControlSpot,
  type ControlsLayout,
} from "./settings";

export type { ControlId, ControlSpot, ControlsLayout };

export const CONTROL_IDS: ControlId[] = ["joy", "fire", "shield", "kit", "grenade"];

export const CONTROL_LABEL: Record<ControlId, string> = {
  joy: "Joystick",
  fire: "Atirar",
  shield: "Escudo",
  kit: "Cura",
  grenade: "Granada",
};

// raio padrão de cada botão nos modos robô/online (no mesmo
// celular o jogo aumenta todos em 25% por cima disso)
export const CONTROL_BASE_R: Record<ControlId, number> = {
  joy: 58,
  fire: 40,
  shield: 33,
  kit: 23,
  grenade: 27,
};

export const CONTROL_SCALE_MIN = 0.6;
export const CONTROL_SCALE_MAX = 1.8;

// transparência dos botões na partida: o padrão é bem
// transparente (45% visível, pedido do dono em
// b20270101-32: "deixa os botões mais transparente de
// padrão") pra não atrapalhar a arena, mas borda, ícone e
// rótulo continuam legíveis; quem quiser mais forte
// aumenta no editor de botões
// das Configurações, até 100%, e fica salvo no perfil. O mínimo
// não deixa o botão sumir de vez, senão ninguém acha onde apertar.
export const CONTROLS_OPACITY_MIN = 0.25;
export const CONTROLS_OPACITY_MAX = 1;
export const CONTROLS_OPACITY_DEFAULT = 0.45;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function clampSpot(spot: ControlSpot): ControlSpot {
  return {
    x: clamp(Number.isFinite(spot.x) ? spot.x : 0.5, 0.02, 0.98),
    y: clamp(Number.isFinite(spot.y) ? spot.y : 0.5, 0.02, 0.98),
    scale: clamp(
      Number.isFinite(spot.scale) ? spot.scale : 1,
      CONTROL_SCALE_MIN,
      CONTROL_SCALE_MAX,
    ),
  };
}

// posições padrão (jogador de baixo) pra uma tela W×H, as
// mesmas do HUD padrão do jogo (buttonsFor em game.ts,
// b20270101-31): joystick embaixo à esquerda e o conjunto
// do polegar direito todo na direita — tiro embaixo,
// escudo acima dele, granada na diagonal e cura embaixo
// da granada — com o centro da ponta livre pro personagem
// nascer sem botão em cima dele. Antes a granada ficava
// quase no centro e a cura no meio da borda, em cima do
// personagem; no X1 Local a cura do vermelho caía em cima
// da granada dele. Isto só vale pro HUD padrão/editor
// zerado: layout salvo no perfil nunca é movido por isto.
export function defaultControlsLayout(w: number, h: number): ControlsLayout {
  // b20270102-2: mesma conta do HUD padrão do jogo
  // (controlFit em game.ts) — em tela em pé o conjunto
  // encolhe junto pra caber na faixa abaixo da arena
  // (que termina a ~76% da altura), então os centros
  // padrão ficam todos nessa faixa, fora da arena. O
  // scale continua 1: quem encolhe na partida é o
  // controlFit, não o layout salvo.
  const fit = w >= h ? 1 : clamp((h * 0.24 - 8) / 236, 0.62, 1);
  const r = (id: ControlId) => CONTROL_BASE_R[id] * fit;
  const joyX = r("joy") + 8;
  const fireX = w - (r("fire") + 14);
  const baseY = h - (r("joy") + 14 * fit);
  const spot = (x: number, y: number): ControlSpot => ({
    x: clamp(x / Math.max(1, w), 0.02, 0.98),
    y: clamp(y / Math.max(1, h), 0.02, 0.98),
    scale: 1,
  });
  return {
    joy: spot(joyX, baseY),
    fire: spot(fireX, baseY),
    // b20270101-42: botões bem mais separados (dono pediu
    // voltar pra posição espalhada de antes), igual ao HUD
    // padrão do jogo em buttonsFor
    shield: spot(fireX, baseY - (r("fire") + r("shield") + 58 * fit)),
    kit: spot(fireX - (r("fire") + r("kit") + 44 * fit), baseY + 10 * fit),
    grenade: spot(
      fireX - (r("fire") + r("grenade") + 42 * fit),
      baseY - (r("fire") + 48 * fit),
    ),
  };
}

// layout guardado nos ajustes do perfil; null = nunca editou
// ou voltou ao padrão
export function loadControlsLayout(): ControlsLayout | null {
  const saved = settings.controlsLayout;
  if (!saved) return null;
  const fallback = defaultControlsLayout(window.innerWidth, window.innerHeight);
  const layout = {} as ControlsLayout;
  for (const id of CONTROL_IDS) {
    const spot = saved[id];
    layout[id] =
      spot && typeof spot.x === "number" && typeof spot.y === "number"
        ? clampSpot({
            x: spot.x,
            y: spot.y,
            scale: typeof spot.scale === "number" ? spot.scale : 1,
          })
        : fallback[id];
  }
  return layout;
}

export function saveControlsLayout(layout: ControlsLayout | null) {
  updateSettings({ controlsLayout: layout });
}

export function clampControlsOpacity(opacity: number): number {
  return clamp(
    Number.isFinite(opacity) ? opacity : CONTROLS_OPACITY_DEFAULT,
    CONTROLS_OPACITY_MIN,
    CONTROLS_OPACITY_MAX,
  );
}

// transparência guardada nos ajustes do perfil
export function loadControlsOpacity(): number {
  return clampControlsOpacity(settings.controlsOpacity);
}

export function saveControlsOpacity(opacity: number) {
  updateSettings({ controlsOpacity: clampControlsOpacity(opacity) });
}
