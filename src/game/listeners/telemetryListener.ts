import { track } from '../../rules/telemetry';
import type { EventBus, GameEventMap } from '../gameEvents';

/**
 * Telemetría: traduce cada evento al nombre y los datos que se registraban antes de v0.8.7
 * (así los análisis de balance siguen igual).
 */
export function installTelemetryListener(bus: EventBus<GameEventMap>): Array<() => void> {
  return [
    bus.on('run-started', (e) => track('run_start', { seed: e.seed })),
    bus.on('floor-entered', (e) => track('floor_enter', { floor: e.floor, level: e.level, codexPct: e.codexPct })),
    bus.on('cronica-pages', (e) => {
      if (e.topics.length > 0) track('cronica_pages', { topics: e.topics, floor: e.floor });
    }),
    bus.on('level-up', (e) => track('level_up', { level: e.level, floor: e.floor })),
    bus.on('skill-chosen', (e) => track('skill_chosen', { id: e.id, level: e.level })),
    bus.on('skill-cast', (e) =>
      track(
        'skill_cast',
        e.charge === undefined
          ? { id: e.id, tier: e.tier, level: e.level }
          : { id: e.id, tier: e.tier, level: e.level, charge: e.charge }
      )
    ),
    bus.on('enemy-killed', (e) => track('enemy_killed', { kind: e.kind, floor: e.floor, level: e.level })),
    bus.on('player-downed', (e) => track('player_death', { floor: e.floor, room: e.room, level: e.level })),
    bus.on('shield-block', (e) => track('shield_block', { perfect: e.perfect, pct: e.pct })),
    bus.on('consumable-used', (e) => track('consumable_used', { kind: e.kind })),
    bus.on('chest-opened', (e) => track('chest_opened', { kind: e.kind, gold: e.gold, item: e.item, page: e.page })),
    bus.on('page-found', (e) => {
      const data: Record<string, unknown> = { pageId: e.pageId };
      if (e.source !== undefined) data.source = e.source;
      if (e.codexPct !== undefined) data.codexPct = e.codexPct;
      track('page_found', data);
    }),
    bus.on('page-read', (e) => track('page_read', { pageId: e.pageId, level: e.level, floor: e.floor })),
    bus.on('codex-progress', (e) => track('codex_pct', { pct: e.pct, read: e.read })),
    bus.on('puzzle-solved', (e) => track('puzzle_solved', { kind: e.kind, mistakes: e.mistakes, quality: e.quality })),
    bus.on('question-answered', (e) =>
      track('question_answered', { id: e.answer.questionId, topic: e.answer.topic, correct: e.correct })
    ),
    bus.on('item-equipped', (e) => track('item_equipped', { defId: e.defId, rarity: e.rarity })),
    bus.on('purchase', (e) => track('purchase', { kind: e.kind, gold: e.gold })),
    bus.on('forge', (e) => track('forge', { slot: e.slot, rarity: e.rarity })),
    bus.on('boss-defeated', (e) =>
      track(e.final ? 'final_boss_defeated' : 'boss_defeated', { floor: e.floor, level: e.level, codexPct: e.codexPct })
    )
  ];
}
