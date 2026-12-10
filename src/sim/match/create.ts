import type { ClassId } from '../../data/classCatalog';
import { generateDungeon, type MapSizePreset } from '../../rules/dungeonGenerator';
import { createHeroRun, createParty, type HeroRun } from '../../rules/runState';
import { GUEST_POOL } from '../../rules/questionGen';
import { adoptPlayer } from '../player/playerSim';
import { PuzzleSim } from '../room/puzzle';
import { createWorld } from '../world';
import type { SimMatch, CreateMatchOpts } from './types';
import { classOf, refreshStats } from './players';

// v0.14.8: crear la partida, una run nueva y empezar un piso.

export function createMatch(opts: CreateMatchOpts): SimMatch {
  const floor = opts.floor ?? 1;
  const sizePreset = opts.sizePreset ?? 'STANDARD';
  const party = createParty();
  party.floor = floor;
  const match: SimMatch = {
    seed: opts.seed,
    defaultClassId: opts.classId,
    sizePreset,
    floor,
    party,
    runs: {},
    dungeon: generateDungeon(opts.seed, { floor, sizePreset, content: opts.content ?? null }),
    world: createWorld({ seed: `${opts.seed}:piso${floor}` }),
    players: [],
    puzzle: null as unknown as PuzzleSim,
    roomId: null,
    kits: {},
    statsBy: {},
    cheats: { infiniteHp: false, infiniteMana: false },
    pvp: false,
    cronica: opts.cronica ?? { topics: GUEST_POOL.topics, seen: {} },
    content: opts.content ?? null
  };
  match.puzzle = new PuzzleSim(() => match.world);
  return match;
}

/** Run nueva (otra semilla, mismas clases): vida, nivel, oro y equipo desde cero para todos. */
export function newRun(match: SimMatch, seed: string): void {
  match.seed = seed;
  const party = createParty();
  const classes = match.players.map((p) => classOf(match, p));
  match.party = party;
  match.runs = {};
  match.players.forEach((p, i) => {
    match.runs[p.id] = createHeroRun(party, classes[i]);
  });
  refreshStats(match);
}

/** Empieza un piso: su mapa y un mundo nuevo (los jugadores pasan al mundo nuevo). */
export function startFloor(match: SimMatch, floor: number, sizePreset: MapSizePreset = match.sizePreset): void {
  match.floor = floor;
  match.sizePreset = sizePreset;
  match.party.floor = floor;
  match.world = createWorld({ seed: `${match.seed}:piso${floor}` });
  for (const p of match.players) adoptPlayer(match.world, p);
  match.dungeon = generateDungeon(match.seed, { floor, sizePreset, content: match.content });
  match.roomId = null;
  match.puzzle.clear();
}
