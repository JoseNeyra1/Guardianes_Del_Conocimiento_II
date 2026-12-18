import { BALANCE, RARITY_COLOR, RARITY_LABEL, rarityToTier, type EquipSlot } from '../data/balanceConfig';
import { MASTER_ITEM_BY_SLOT, SLOT_LABEL, TIER3_ATTRIBUTE_TEXT, type ItemStats } from '../data/itemCatalog';
import { SKILL_BY_ID, type SkillId } from '../data/skillCatalog';
import { CLASS_BY_ID, CLASS_CATALOG } from '../data/classCatalog';
import { maxManaOf } from '../rules/mana';
import { CODEX_SECTIONS } from '../data/codexPages';
import type { RunState } from '../rules/runState';
import { globalCodexPct } from '../rules/codexBook';
import { forgeCost, type ConsumableKind } from '../rules/economy';
import {
  getEquipped,
  getItemAttribute,
  getItemDef,
  getItemEffectiveStats
} from '../rules/equipment';
import { skillChoiceOptions } from '../rules/progression';
import type { ItemInstance } from '../rules/runState';
import { computePlayerStats } from '../rules/stats';
import type { ActionResult, RunAction } from '../sim/run/actions';

/**
 * v0.12.1: los paneles no cambian la run: piden una ACCIÓN a la partida (`act`), que la valida
 * con las reglas. En la red, esa acción viaja al servidor.
 */
export type ActFn = (action: RunAction) => ActionResult;
import { computeSkillStats } from '../rules/skills';
import { summarizeTelemetry } from '../game/telemetry';
import { gameEvents } from '../game/gameEvents';
import { LOCAL_PLAYER } from '../scenes/rooms/types';
import { button, closeGamePanel, h, openGamePanel, refreshGamePanel } from './gamePanel';

const STAT_LABEL: Record<keyof ItemStats, string> = {
  damage: 'Daño',
  maxHp: 'Vida',
  defense: 'Defensa',
  moveSpeed: 'Velocidad',
  blockPct: 'Bloqueo %',
  arcDeg: 'Arco°'
};

export function formatItemStats(stats: ItemStats): string {
  return (Object.keys(stats) as (keyof ItemStats)[])
    .filter((k) => stats[k] !== undefined && stats[k] !== 0)
    .map((k) => {
      const v = stats[k]!;
      const sign = k === 'arcDeg' || v < 0 ? '' : '+';
      return `${STAT_LABEL[k]} ${sign}${v}`;
    })
    .join(' · ');
}

function itemCard(inst: ItemInstance, equipped: boolean): HTMLElement {
  const def = getItemDef(inst);
  const card = h('div', `gp-item ${equipped ? 'gp-item-equipped' : ''}`);
  card.style.borderColor = RARITY_COLOR[inst.rarity];
  const title = h('div', 'gp-item-title', `${def.icon} ${def.name}`);
  const rar = h('span', 'gp-rarity', ` ${RARITY_LABEL[inst.rarity]} · Tier ${rarityToTier(inst.rarity)}`);
  rar.style.color = RARITY_COLOR[inst.rarity];
  title.appendChild(rar);
  card.appendChild(title);
  card.appendChild(h('div', 'gp-item-stats', formatItemStats(getItemEffectiveStats(inst))));
  const attr = getItemAttribute(inst);
  if (attr) card.appendChild(h('div', 'gp-item-attr', `✦ ${TIER3_ATTRIBUTE_TEXT[attr]}`));
  card.appendChild(h('div', 'gp-item-desc', def.description));
  return card;
}

// ===================== ELECCIÓN DE HABILIDAD (niveles 3 / 5 / 8) =====================
export function openSkillChoicePanel(run: RunState, act: ActFn, onDone: () => void): void {
  openGamePanel({
    title: `⬆️ NIVEL ${run.level} — ELIGE UNA HABILIDAD`,
    closable: false,
    wide: true,
    render: (body) => {
      body.appendChild(
        h(
          'p',
          'gp-desc',
          'Elige una habilidad. Las que no elijas volverán a aparecer en los próximos niveles (3 → 5 → 8). En el nivel 10 obtendrás la definitiva.'
        )
      );
      const row = h('div', 'gp-cards');
      for (const id of skillChoiceOptions(run)) {
        const def = SKILL_BY_ID[id];
        const st = computeSkillStats(run, id);
        const section = CODEX_SECTIONS.find((s) => s.id === def.affinity);
        const card = h('div', 'gp-skill-card');
        card.appendChild(h('div', 'gp-skill-icon', def.icon));
        card.appendChild(h('div', 'gp-skill-name', def.name));
        card.appendChild(h('div', 'gp-skill-role', def.role));
        card.appendChild(h('div', 'gp-skill-desc', def.description));
        card.appendChild(
          h('div', 'gp-skill-meta', `Tecla [${def.key}] · Maná ${st.manaCost} · Daño ${st.damage}`)
        );
        card.appendChild(
          h(
            'div',
            'gp-skill-aff',
            `📖 Afinidad: ${section?.title ?? def.affinity} (${st.affinityPages} hojas → Tier ${st.tier})`
          )
        );
        card.appendChild(h('div', 'gp-skill-t3', `Tier III: ${def.tier3Text}`));
        card.appendChild(
          button(`Elegir ${def.name}`, () => {
            if (act({ type: 'chooseSkill', skill: id }).ok) {
              gameEvents.emit('skill-chosen', { by: LOCAL_PLAYER, id, level: run.level });
              if (run.pendingSkillChoices > 0) {
                refreshGamePanel();
              } else {
                closeGamePanel(true);
                onDone();
              }
            }
          }, 'gp-btn gp-btn-primary')
        );
        row.appendChild(card);
      }
      body.appendChild(row);
    }
  });
}

export function openUltimateUnlockedPanel(run: RunState, onDone: () => void): void {
  const def = SKILL_BY_ID[CLASS_BY_ID[run.classId].ultimate];
  openGamePanel({
    title: '⚡ NIVEL 10 — HABILIDAD DEFINITIVA',
    closable: true,
    onClose: onDone,
    render: (body) => {
      body.appendChild(h('div', 'gp-skill-icon', def.icon));
      body.appendChild(h('div', 'gp-skill-name', def.name));
      body.appendChild(h('p', 'gp-desc', def.description));
      body.appendChild(
        h(
          'p',
          'gp-desc',
          def.requiresFullMana
            ? `Tecla [${def.key}] · Requiere la barra de maná LLENA (${maxManaOf(run)}) y la consume entera.`
            : `Tecla [${def.key}] · Cuesta ${Math.round(maxManaOf(run) / 3)} de maná por tiro.`
        )
      );
      body.appendChild(h('p', 'gp-skill-t3', `Tier III: ${def.tier3Text}`));
      body.appendChild(button('¡A practicarla antes del jefe final!', () => closeGamePanel(), 'gp-btn gp-btn-primary'));
    }
  });
}

// ===================== INVENTARIO [I] =====================
/**
 * v0.13.1: `wornBy(uid)` dice qué compañero lleva puesto un objeto de la mochila común (null si
 * nadie): se muestra con su nombre y sin botones.
 */
export function openInventoryPanel(run: RunState, act: ActFn, onChange: () => void, onClose: () => void, wornBy: (uid: string) => string | null = () => null): void {
  openGamePanel({
    title: '🎒 Inventario y Equipo [I]',
    closable: true,
    wide: true,
    onClose,
    render: (body) => {
      const stats = computePlayerStats(run);
      body.appendChild(
        h(
          'div',
          'gp-statline',
          `Nivel ${run.level} · ❤️ ${Math.ceil(run.hp)}/${stats.maxHp} · ⚔️ ${stats.swordDamage} · 🛡️ Def ${stats.defense} · 👟 ${stats.moveSpeed} · 💰 ${run.gold} · 📖 ${Math.round(globalCodexPct(run) * 100)}%`
        )
      );

      const eqRow = h('div', 'gp-equip-row');
      for (const slot of ['sword', 'armor', 'shield'] as EquipSlot[]) {
        const col = h('div', 'gp-equip-slot');
        col.appendChild(h('div', 'gp-slot-label', SLOT_LABEL[slot]));
        const inst = getEquipped(run, slot);
        if (inst) {
          col.appendChild(itemCard(inst, true));
          if (slot !== 'sword') {
            col.appendChild(
              button('Quitar', () => {
                act({ type: 'unequip', slot });
                onChange();
                refreshGamePanel();
              }, 'gp-btn gp-btn-small')
            );
          }
        } else {
          col.appendChild(h('div', 'gp-empty', '— vacío —'));
        }
        eqRow.appendChild(col);
      }
      body.appendChild(eqRow);

      body.appendChild(h('div', 'gp-section-title', 'Mochila (del grupo)'));
      const equippedUids = Object.values(run.equipped);
      const bag = run.inventory.filter((i) => !equippedUids.includes(i.uid));
      const grid = h('div', 'gp-grid');
      if (bag.length === 0) grid.appendChild(h('div', 'gp-empty', 'Sin piezas de repuesto. Abre cofres o forja piezas maestras.'));
      for (const inst of bag) {
        const card = itemCard(inst, false);
        const ally = wornBy(inst.uid);
        if (ally) {
          card.appendChild(h('div', 'gp-desc', `Lo lleva ${ally}`));
          grid.appendChild(card);
          continue;
        }
        const actions = h('div', 'gp-actions');
        actions.appendChild(
          button('Equipar', () => {
            if (act({ type: 'equip', uid: inst.uid }).ok) {
              gameEvents.emit('item-equipped', { by: LOCAL_PLAYER, defId: inst.defId, rarity: inst.rarity });
            }
            onChange();
            refreshGamePanel();
          }, 'gp-btn gp-btn-small gp-btn-primary')
        );
        actions.appendChild(
          button('Descartar', () => {
            act({ type: 'discard', uid: inst.uid });
            refreshGamePanel();
          }, 'gp-btn gp-btn-small')
        );
        card.appendChild(actions);
        grid.appendChild(card);
      }
      body.appendChild(grid);

      body.appendChild(h('div', 'gp-section-title', 'Consumibles y recursos'));
      body.appendChild(
        h(
          'div',
          'gp-desc',
          `🧪 Pociones: ${run.consumables.potion} [1] · 💣 Bombas: ${run.consumables.bomb} [2] · ⚒️ Recursos de forja: ${
            run.resources.length ? run.resources.map((r) => RARITY_LABEL[r.quality]).join(', ') : 'ninguno'
          }`
        )
      );
      const skills = run.skillsUnlocked.map((id: SkillId) => {
        const st = computeSkillStats(run, id);
        return `${SKILL_BY_ID[id].icon} ${SKILL_BY_ID[id].name} [${SKILL_BY_ID[id].key}] Tier ${st.tier}`;
      });
      body.appendChild(h('div', 'gp-desc', `Habilidades: ${skills.length ? skills.join(' · ') : 'ninguna (nivel 3 para la primera)'}`));
    }
  });
}

// ===================== TIENDA (hub) =====================
export function openShopPanel(run: RunState, act: ActFn, onChange: () => void, onClose: () => void): void {
  let msg = '';
  openGamePanel({
    title: '🛒 Puesto del Mercader',
    closable: true,
    onClose,
    render: (body) => {
      body.appendChild(h('div', 'gp-statline', `💰 Oro: ${run.gold}`));
      const items: { kind: ConsumableKind; label: string; desc: string; max: number }[] = [
        {
          kind: 'potion',
          label: '🧪 Poción de curación',
          desc: `Cura ${BALANCE.economy.potionHeal} de vida. Tecla [1].`,
          max: BALANCE.economy.maxPotions
        },
        {
          kind: 'bomb',
          label: '💣 Bomba',
          desc: `Daño en área (${BALANCE.economy.bombDamage}) y derriba muros agrietados. Tecla [2].`,
          max: BALANCE.economy.maxBombs
        }
      ];
      const grid = h('div', 'gp-grid');
      for (const it of items) {
        const card = h('div', 'gp-item');
        card.appendChild(h('div', 'gp-item-title', it.label));
        card.appendChild(h('div', 'gp-item-desc', it.desc));
        card.appendChild(h('div', 'gp-item-stats', `Tienes ${run.consumables[it.kind]}/${it.max} · Precio ${BALANCE.economy.prices[it.kind]} oro`));
        card.appendChild(
          button('Comprar', () => {
            const r = act({ type: 'buy', kind: it.kind });
            if (r.ok) {
              gameEvents.emit('purchase', { by: LOCAL_PLAYER, kind: it.kind, gold: run.gold });
              msg = '✔ Compra realizada.';
            } else {
              msg =
                r.reason === 'FULL'
                  ? '✖ Ya llevas el máximo.'
                  : r.reason === 'NOT_IN_CAMP'
                    ? '✖ La tienda está en el campamento.'
                    : '✖ No tienes suficiente oro.';
            }
            onChange();
            refreshGamePanel();
          }, 'gp-btn gp-btn-primary')
        );
        grid.appendChild(card);
      }
      body.appendChild(grid);
      if (msg) body.appendChild(h('div', 'gp-msg', msg));
    }
  });
}

// ===================== FORJA (hub) =====================
export function openForgePanel(run: RunState, act: ActFn, onChange: () => void, onClose: () => void): void {
  let msg = '';
  openGamePanel({
    title: '⚒️ Forja Ancestral',
    closable: true,
    wide: true,
    onClose,
    render: (body) => {
      body.appendChild(
        h(
          'p',
          'gp-desc',
          'Los cofres de acertijo dan RECURSOS de forja. Su calidad depende de tus errores (0 → Épico, 1 → Raro, 2+ → Común). Recurso + oro = pieza maestra con esa rareza (Épica = Tier III con atributo).'
        )
      );
      body.appendChild(h('div', 'gp-statline', `💰 Oro: ${run.gold} · Recursos: ${run.resources.length}`));
      if (run.resources.length === 0) {
        body.appendChild(h('div', 'gp-empty', 'No tienes recursos. Resuelve salas de acertijo para conseguirlos.'));
      }
      for (const res of run.resources) {
        const row = h('div', 'gp-forge-row');
        const lbl = h('div', 'gp-item-title', `Recurso ${RARITY_LABEL[res.quality]} (Piso ${res.floor}) — coste ${forgeCost(res.quality)} oro`);
        lbl.style.color = RARITY_COLOR[res.quality];
        row.appendChild(lbl);
        const actions = h('div', 'gp-actions');
        for (const slot of ['sword', 'armor', 'shield'] as EquipSlot[]) {
          const master = MASTER_ITEM_BY_SLOT[slot];
          actions.appendChild(
            button(`${master.icon} ${master.name}`, () => {
              const r = act({ type: 'forge', slot, resourceUid: res.uid });
              if (r.ok && r.item) {
                gameEvents.emit('forge', { by: LOCAL_PLAYER, slot, rarity: r.item.rarity });
                msg = `✔ Forjaste ${master.name} (${RARITY_LABEL[r.item.rarity]}). Equípala desde el inventario [I].`;
              } else {
                msg = !r.ok && r.reason === 'NO_GOLD' ? '✖ No tienes suficiente oro.' : '✖ Recurso no disponible.';
              }
              onChange();
              refreshGamePanel();
            }, 'gp-btn gp-btn-small', run.gold < forgeCost(res.quality))
          );
        }
        row.appendChild(actions);
        body.appendChild(row);
      }
      const attrs = h('div', 'gp-desc');
      attrs.textContent = `Atributos Tier III: Espada — ${TIER3_ATTRIBUTE_TEXT.ONDA_FINAL} Armadura — ${TIER3_ATTRIBUTE_TEXT.MANA_AL_GOLPE} Escudo — ${TIER3_ATTRIBUTE_TEXT.GUARDIA_DE_DESCARGA}`;
      body.appendChild(attrs);
      if (msg) body.appendChild(h('div', 'gp-msg', msg));
    }
  });
}

// ===================== FIN DE RUN =====================
export function openVictoryPanel(run: RunState, onNewRun: () => void): void {
  openGamePanel({
    title: '🏆 ¡EL AMARU Y EL KUNTUR HAN CAÍDO!',
    closable: false,
    wide: true,
    render: (body) => {
      body.appendChild(
        h('p', 'gp-desc', 'Has superado los cuatro pisos y demostrado lo aprendido en el Códice. ¡Fin de la run!')
      );
      body.appendChild(
        h(
          'div',
          'gp-statline',
          `Nivel ${run.level} · 📖 Códice ${Math.round(globalCodexPct(run) * 100)}% · ⚔️ Bajas ${run.counters.kills} · 🧩 Acertijos ${run.counters.puzzlesSolved} (errores ${run.counters.puzzleMistakes}) · 💀 Caídas ${run.counters.deaths} · 💰 ${run.gold}`
        )
      );
      const summary = summarizeTelemetry();
      const list = h('div', 'gp-desc');
      list.textContent = `Telemetría: ${Object.entries(summary)
        .map(([k, v]) => `${k} ${v}`)
        .join(' · ')}  —  En consola: telemetry.exportJson()`;
      body.appendChild(list);
      body.appendChild(
        button('🎲 Nueva run', () => {
          closeGamePanel(true);
          onNewRun();
        }, 'gp-btn gp-btn-primary')
      );
      body.appendChild(button('📜 Créditos', () => openCreditsPanel(() => openVictoryPanel(run, onNewRun))));
    }
  });
}

// ===================== CRÉDITOS =====================
interface LpcCredit {
  file: string;
  authors: string[];
  licenses: string[];
  urls: string[];
}

let lpcCredits: LpcCredit[] | null = null;

/** Créditos del arte de terceros. Los del sprite LPC salen de public/lpc/knight.json y gunslinger.json. */
export function openCreditsPanel(onClose?: () => void): void {
  openGamePanel({
    title: '📜 CRÉDITOS',
    closable: true,
    wide: true,
    onClose,
    render: (body) => {
      body.appendChild(
        h(
          'p',
          'gp-desc',
          'Caballero (con espada y escudo) y pistolero morochuco: arte del Liberated Pixel Cup, compuesto con el Universal LPC Spritesheet Character Generator. Usado bajo OGA-BY 3.0 (algunas piezas también admiten CC-BY-SA 3.0 y GPL 3.0). La capa y el escudo del caballero, y el pantalón, las botas, el cabello y el bigote del pistolero están recoloreados.'
        )
      );
      if (!lpcCredits) {
        body.appendChild(h('p', 'gp-desc', 'Cargando créditos…'));
        const load = (url: string) =>
          fetch(url)
            .then((r) => r.json())
            .then((meta: { credits: LpcCredit[] }) => meta.credits);
        Promise.all(CLASS_CATALOG.map((c) => load(c.sheet.json)))
          .then((lists) => {
            // Sin repetir las capas que comparten (cuerpo, cabeza…)
            const seen = new Set<string>();
            lpcCredits = lists.flat().filter((c) => !seen.has(c.file) && Boolean(seen.add(c.file)));
            refreshGamePanel();
          })
          .catch(() => {
            lpcCredits = [];
            refreshGamePanel();
          });
        return;
      }
      if (lpcCredits.length === 0) {
        body.appendChild(h('p', 'gp-desc', 'No se pudieron cargar los créditos. Ver lpc/CREDITS.txt.'));
        return;
      }
      for (const c of lpcCredits) {
        const item = h('div', 'gp-statline');
        item.appendChild(h('strong', '', c.file));
        item.appendChild(h('div', '', `Autores: ${c.authors.join(', ')}`));
        item.appendChild(h('div', '', `Licencias: ${c.licenses.join(', ')}`));
        for (const u of c.urls) {
          const a = h('a', '', u);
          a.href = u;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          item.appendChild(h('div')).appendChild(a);
        }
        body.appendChild(item);
      }
    }
  });
}
