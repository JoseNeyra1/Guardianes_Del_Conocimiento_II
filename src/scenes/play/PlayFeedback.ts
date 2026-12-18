import Phaser from 'phaser';
import { BALANCE, RARITY_LABEL } from '../../data/balanceConfig';
import { CLASS_BY_ID } from '../../data/classCatalog';
import { PAGE_BY_ID } from '../../data/codexPages';
import { ITEM_BY_ID } from '../../data/itemCatalog';
import { gameEvents } from '../../game/gameEvents';
import { globalCodexPct, hasPage } from '../../rules/codexBook';
import type { DungeonMap } from '../../rules/dungeonGenerator';
import type { XpGrantResult } from '../../rules/progression';
import type { RunState } from '../../rules/runState';
import type { ActionResult, RunAction } from '../../sim';
import { isGamePanelOpen } from '../../ui/gamePanel';
import { openSkillChoicePanel, openUltimateUnlockedPanel } from '../../ui/runScreens';
import { LOCAL_PLAYER, roomHasPendingReward } from '../rooms';
import type { ChestUse } from '../rooms/types';

/**
 * v0.14.8: LO QUE EL JUGADOR VE DE SU PROGRESO (antes dentro de `PlayScene`): la XP flotante,
 * subir de nivel (y sus pantallas de habilidad, en un momento seguro), el botín del cofre y la
 * pista de la hoja que falta (★ en el minimapa).
 */

export interface FeedbackHost {
  scene: Phaser.Scene;
  run(): RunState;
  dungeon(): DungeonMap;
  floor(): number;
  playerPos(): { x: number; y: number };
  sparks(x: number, y: number, color: number, count?: number): void;
  toast(msg: string): void;
  refreshStats(): void;
  syncHud(): void;
  act(action: RunAction): ActionResult;
  stopPlayer(): void;
}

export class PlayFeedback {
  /** Sala marcada con ★ en el minimapa (donde está la hoja que falta). */
  hintRoomId: string | null = null;
  private pendingLevelPanels = false;
  private ultimateAnnounced = false;

  constructor(private readonly host: FeedbackHost) {}

  /** Run nueva: sin pantallas pendientes y la definitiva se vuelve a anunciar. */
  resetRun(): void {
    this.ultimateAnnounced = false;
    this.pendingLevelPanels = false;
  }

  /** Quita la ★ si apuntaba a esa sala. */
  clearHintFor(roomId: string): void {
    if (this.hintRoomId === roomId) this.hintRoomId = null;
  }

  /** v0.12.0: la partida ya abrió el cofre (oro + equipo + hoja del Códice); aquí el aviso y los eventos. */
  showChestLoot(use: ChestUse): void {
    const h = this.host;
    const item = use.item;
    const parts = [`💰 +${use.gold} oro`];
    if (item) {
      const def = ITEM_BY_ID[item.defId];
      parts.push(`${def.icon} ${def.name} (${RARITY_LABEL[item.rarity]}) → Inventario [I]`);
    }
    if (use.pageId) {
      const page = PAGE_BY_ID[use.pageId];
      parts.push(`📜 Hoja «${page.title}»${page.isKey ? ' (CLAVE)' : ''}`);
      gameEvents.emit('page-found', { by: LOCAL_PLAYER, pageId: use.pageId, codexPct: Math.round(globalCodexPct(h.run()) * 100) });
      this.clearHintFor(use.roomId);
    }
    gameEvents.emit('chest-opened', { by: LOCAL_PLAYER, kind: use.chest, gold: use.gold, item: item?.defId ?? null, page: use.pageId });
    h.toast(parts.join(' · '));
    h.refreshStats();
    h.syncHud();
  }

  /** Si falta una hoja para una pregunta: dónde buscarla (y la sala queda marcada con ★). */
  missingPageHint(pageId: string): string | null {
    const h = this.host;
    if (hasPage(h.run(), pageId)) return null;
    const page = PAGE_BY_ID[pageId];
    const dungeon = h.dungeon();
    const holder = dungeon.roomList.find((r) => r.keyPageId === pageId && roomHasPendingReward(r));
    if (holder) {
      this.hintRoomId = holder.id;
      holder.discovered = true;
      h.syncHud();
      return `📖 Te falta la hoja «${page?.title ?? pageId}». Búscala en la sala marcada con ★ en el minimapa (puedes intentarlo igual).`;
    }
    if (dungeon.startPageIds.includes(pageId)) {
      this.hintRoomId = dungeon.startRoomId;
      h.syncHud();
      return `📖 Te falta la hoja «${page?.title ?? pageId}». Recógela en el atril de la sala de inicio (★).`;
    }
    return `📖 Te falta la hoja «${page?.title ?? pageId}» (puedes intentarlo igual).`;
  }

  /** Número flotante de XP; si subió de nivel: stats, chispas, aviso y la elección de habilidad. */
  showXpGain(amount: number, res: XpGrantResult, x: number, y: number): void {
    const h = this.host;
    const pop = h.scene.add
      .text(x, y - 20, `+${amount} XP`, { fontFamily: 'Glifos, Consolas, monospace', fontSize: '12px', fontStyle: 'bold', color: '#a5f3fc' })
      .setOrigin(0.5)
      .setDepth(15);
    h.scene.tweens.add({ targets: pop, y: pop.y - 24, alpha: 0, duration: 700, onComplete: () => pop.destroy() });

    if (res.levelsGained.length === 0) return;
    const run = h.run();
    const at = h.playerPos();
    h.refreshStats();
    h.sparks(at.x, at.y, 0xfde047, 16);
    gameEvents.emit('level-up', { by: LOCAL_PLAYER, level: run.level, floor: h.floor() });
    h.toast(`⬆️ ¡NIVEL ${run.level}! Stats base +${Math.round(BALANCE.levels.growthPerLevelPct * 100)}%.`);
    if (res.newSkillChoices > 0 || res.ultimateUnlocked) this.pendingLevelPanels = true;
  }

  /** Abre las pantallas de nivel pendientes en un momento seguro (fuera de colisiones). */
  flushLevelPanels(): void {
    if (!this.pendingLevelPanels || isGamePanelOpen()) return;
    const h = this.host;
    this.pendingLevelPanels = false;
    h.stopPlayer();
    const afterChoice = () => {
      h.refreshStats();
      const run = h.run();
      if (run.skillsUnlocked.includes(CLASS_BY_ID[run.classId].ultimate) && !this.ultimateAnnounced) {
        this.ultimateAnnounced = true;
        openUltimateUnlockedPanel(run, () => h.syncHud());
      }
      h.syncHud();
    };
    if (h.run().pendingSkillChoices > 0) openSkillChoicePanel(h.run(), (a) => h.act(a), afterChoice);
    else afterChoice();
  }
}
