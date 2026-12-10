import { revealEntireMap } from '../../rules/dungeonGenerator';
import { ALL_PUZZLE_KINDS, createPuzzleInstance, type PuzzleKind } from '../../rules/puzzleRules';
import type { DungeonRoom } from '../../rules/dungeonGenerator';
import { syncGeneratorModalFields } from '../../ui/generatorModal';
import type { PlayScene } from '../PlayScene';

/**
 * v0.14.8: TECLAS DE DEPURACIÓN (`?debug=1`), antes dentro de `PlayScene.update`:
 * [V] mostrar todo el mapa y [T] cambiar el tipo del acertijo de la sala (partida local).
 */

/** [V]: mostrar todo el mapa (o volver a la niebla). */
export function toggleRevealMap(scene: PlayScene): void {
  scene.revealAllMap = !scene.revealAllMap;
  if (scene.revealAllMap) revealEntireMap(scene.dungeon);
  syncGeneratorModalFields(scene.currentSeed, scene.currentFloor, scene.mapSizePreset, scene.revealAllMap);
  scene.showToast(
    scene.revealAllMap
      ? '👁️ Modo Inspector ON: todas las salas y la Sala Secreta son visibles en el mapa.'
      : '🕶️ Niebla de guerra estilo Isaac restaurada.'
  );
}

/** v0.22.3: formato que sigue a `current` (para el botón «Sala de acertijo» del panel). */
export function nextPuzzleKind(current?: PuzzleKind): PuzzleKind {
  const order = ALL_PUZZLE_KINDS;
  return current ? order[(order.indexOf(current) + 1) % order.length] : order[0];
}

/** [T] (partida local): el acertijo de la sala pasa al formato siguiente; `rebuild` lo vuelve a armar. */
export function cyclePuzzleKind(room: DungeonRoom, seed: string, rebuild: (room: DungeonRoom) => void): void {
  if (!room.puzzle) return;
  const order: PuzzleKind[] = ALL_PUZZLE_KINDS;
  const nextKind = order[(order.indexOf(room.puzzle.kind) + 1) % order.length];
  room.chestOpened = false;
  room.puzzle = createPuzzleInstance(nextKind, `${seed}_manual_${Date.now()}`);
  rebuild(room);
}
