import type { AnswerReport } from './session';
import type { PlayerId } from '../scenes/rooms/types';
import type { HitCause } from '../sim/events';

/**
 * v0.8.7: eventos del juego. Quien es dueño del estado hace el cambio (XP, oro, puertas) y
 * después avisa con un evento; telemetría, sonidos y reportes al servidor se suscriben.
 *
 * REGLA DE LOS OYENTES: un oyente solo produce efectos secundarios (sonido, partículas, HUD,
 * telemetría, reportes, logros) o cambia estado que le pertenece. Nunca cambia la partida.
 *
 * `by` es el jugador que causó el evento (hoy siempre LOCAL_PLAYER; en el cooperativo, cada uno).
 */
export interface GameEventMap {
  'run-started': { seed: string };
  /** Al empezar un piso. `newRun`: es el Piso 1 de una run nueva. */
  'floor-entered': { floor: number; level: number; codexPct: number; newRun: boolean };
  'cronica-pages': { topics: number[]; floor: number };
  'level-up': { by: PlayerId; level: number; floor: number };
  'skill-chosen': { by: PlayerId; id: string; level: number };
  'skill-cast': { by: PlayerId; id: string; tier: number; level: number; charge?: number };
  'enemy-killed': { by: PlayerId; kind: string; x: number; y: number; floor: number; level: number };
  'player-damaged': { by: PlayerId; amount: number };
  /** v0.25.0: `cause` = de dónde vino el golpe que lo hizo caer. */
  'player-downed': { by: PlayerId; floor: number; room: string; level: number; cause: HitCause };
  'shield-block': { by: PlayerId; perfect: boolean; pct: number };
  'consumable-used': { by: PlayerId; kind: 'potion' | 'bomb' };
  'chest-opened': { by: PlayerId; kind: string; gold: number; item: string | null; page: string | null };
  /** `codexPct` va cuando la hoja salió de un cofre (así lo registraba la telemetría). */
  'page-found': { by: PlayerId; pageId: string; source?: string; codexPct?: number };
  'page-read': { pageId: string; level: number; floor: number };
  'codex-progress': { pct: number; read: number };
  /** v0.25.0: `pieces` = fichas de la sala; `distractors` = opciones de más; `fallback` = se rellenó. */
  'puzzle-solved': { by: PlayerId; kind: string; mistakes: number; quality: string; pieces: string[]; distractors: number; fallback: boolean };
  'question-answered': { by: PlayerId; answer: AnswerReport; correct: boolean };
  'item-equipped': { by: PlayerId; defId: string; rarity: string };
  purchase: { by: PlayerId; kind: string; gold: number };
  forge: { by: PlayerId; slot: string; rarity: string };
  'room-cleared': { roomId: string; kind: string };
  'boss-defeated': { floor: number; level: number; codexPct: number; final: boolean };
  /** v0.25.0: terminó un sello del jefe (su minijuego). */
  'boss-seal': { boss: string; seal: number; of: number; threshold: number; minigame: string; ok: boolean };
  /** v0.25.0: se cerró el Códice: tiempo abierto y cuánto estuvo en cada doble página. */
  'codex-closed': { ms: number; spreads: { id: string; pages: string[]; ms: number }[] };
}

export type GameEventName = keyof GameEventMap;

/**
 * `game`: cambia o resume la partida; en el cooperativo lo replicará el servidor.
 * `cosmetic`: solo del cliente (leer el Códice, su %).
 */
export const EVENT_SCOPE: Record<GameEventName, 'game' | 'cosmetic'> = {
  'run-started': 'game',
  'floor-entered': 'game',
  'cronica-pages': 'game',
  'level-up': 'game',
  'skill-chosen': 'game',
  'skill-cast': 'game',
  'enemy-killed': 'game',
  'player-damaged': 'game',
  'player-downed': 'game',
  'shield-block': 'game',
  'consumable-used': 'game',
  'chest-opened': 'game',
  'page-found': 'game',
  'page-read': 'cosmetic',
  'codex-progress': 'cosmetic',
  'puzzle-solved': 'game',
  'question-answered': 'game',
  'item-equipped': 'game',
  purchase: 'game',
  forge: 'game',
  'room-cleared': 'game',
  'boss-defeated': 'game',
  'boss-seal': 'game',
  'codex-closed': 'cosmetic'
};

type Listener<P> = (payload: P) => void;

/** Si un oyente emite otro evento y así sucesivamente, se corta en esta profundidad. */
export const MAX_EVENT_DEPTH = 8;

/** Emisor tipado mínimo: entrega en orden de suscripción y aísla los errores de cada oyente. */
export class EventBus<M extends object> {
  private listeners = new Map<keyof M, Listener<never>[]>();
  private depth = 0;

  /** Se suscribe; devuelve la función para desuscribirse. */
  on<K extends keyof M>(name: K, fn: Listener<M[K]>): () => void {
    const list = this.listeners.get(name) ?? [];
    list.push(fn as Listener<never>);
    this.listeners.set(name, list);
    return () => {
      const cur = this.listeners.get(name);
      if (!cur) return;
      // Copia nueva: si se desuscribe durante un emit, ese emit no se altera
      this.listeners.set(
        name,
        cur.filter((l) => l !== fn)
      );
    };
  }

  emit<K extends keyof M>(name: K, payload: M[K]): void {
    const list = this.listeners.get(name);
    if (!list || list.length === 0) return;
    if (this.depth >= MAX_EVENT_DEPTH) {
      console.warn(`[gameEvents] "${String(name)}" descartado: demasiados eventos encadenados`);
      return;
    }
    this.depth++;
    try {
      for (const fn of list) {
        try {
          (fn as Listener<M[K]>)(payload);
        } catch (err) {
          // Un oyente (sonido, telemetría...) nunca debe romper el juego
          console.error(`[gameEvents] error en un oyente de "${String(name)}"`, err);
        }
      }
    } finally {
      this.depth--;
    }
  }

  listenerCount(name: keyof M): number {
    return this.listeners.get(name)?.length ?? 0;
  }

  clear(): void {
    this.listeners.clear();
  }
}

export const gameEvents = new EventBus<GameEventMap>();
