import { kunturForm } from '../../rules/kunturRules';
import { KUNTUR_NAME } from '../../sim/boss/kuntur';
import Phaser from 'phaser';
import { CLASS_BY_ID } from '../../data/classCatalog';
import { SKILL_BY_ID } from '../../data/skillCatalog';
import type { ClassKit } from '../../game/classes';
import { globalCodexPct } from '../../rules/codexBook';
import type { DungeonMap, DungeonRoom } from '../../rules/dungeonGenerator';
import { xpProgress } from '../../rules/progression';
import type { RunState } from '../../rules/runState';
import { computeSkillStats } from '../../rules/skills';
import type { PlayerStats } from '../../rules/stats';
import type { BossState } from '../../rules/bossRules';
import type { HudSnapshot } from '../HudScene';
import { ROOM_HANDLERS, type RoomCtx } from '../rooms';

/**
 * v0.14.8: LO QUE SE MANDA AL HUD (antes armado dentro de `PlayScene.syncHud`): vida, maná, XP,
 * oro, consumibles, habilidades con su recarga, la sala, el mapa y el aviso del momento.
 */

/** Título y subtítulo de la sala en el HUD (el campamento, o lo que diga el tipo de sala). */
export function roomHeader(inHub: boolean, room: DungeonRoom, dungeon: DungeonMap, ctx: RoomCtx): { title: string; subtitle: string } {
  if (inHub) {
    return {
      title: `🏕️ Campamento — antes del ${dungeon.biome.name}`,
      subtitle: 'Tienda (pociones y bombas) · Forja (piezas maestras) · Portal al piso [E]'
    };
  }
  return ROOM_HANDLERS[room.kind].header(room, ctx);
}

export interface HudInput {
  run: RunState;
  stats: PlayerStats;
  kit: ClassKit;
  dungeon: DungeonMap;
  room: DungeonRoom;
  inHub: boolean;
  header: { title: string; subtitle: string };
  hintRoomId: string | null;
  boss: BossState | null;
  revealAllMap: boolean;
  fullMapOpen: boolean;
  toastMessage: string;
}

export function buildHudSnapshot(i: HudInput): HudSnapshot {
  const { run, stats, kit } = i;
  const xp = xpProgress(run);
  const cls = CLASS_BY_ID[run.classId];
  const kitHud = kit.hud();
  const skills = cls.skills.map((id, n) => {
    const def = SKILL_BY_ID[id];
    const st = computeSkillStats(run, id);
    const cd = kit.cooldownRemaining(id);
    return {
      key: def.key,
      icon: def.icon,
      name: def.name,
      unlocked: st.unlocked,
      tier: st.tier,
      cooldownRatio: def.cooldownMs > 0 ? Phaser.Math.Clamp(cd / def.cooldownMs, 0, 1) : 0,
      manaCost: st.manaCost,
      affordable: def.requiresFullMana ? run.mana + 1e-6 >= stats.maxMana : run.mana + 1e-6 >= st.manaCost,
      badge: kitHud.slotBadges[n] ?? null
    };
  });
  return {
    hp: run.hp,
    maxHp: stats.maxHp,
    swordDamage: stats.swordDamage,
    defense: stats.defense,
    level: run.level,
    xpCurrent: xp.current,
    xpNeeded: xp.needed,
    xpRatio: xp.ratio,
    mana: run.mana,
    maxMana: stats.maxMana,
    gold: run.gold,
    potions: run.consumables.potion,
    bombs: run.consumables.bomb,
    codexPct: Math.round(globalCodexPct(run) * 100),
    skills,
    charge: kitHud.charge,
    ammo: kitHud.ammo,
    charges: kitHud.charges ?? null,
    hasShield: Boolean(stats.shield),
    usesShield: cls.usesShield,
    controls: cls.controls,
    hintRoomId: i.hintRoomId,
    inHub: i.inHub,
    roomTitle: i.header.title,
    roomSubtitle: i.header.subtitle,
    currentRoomId: i.room.id,
    dungeon: i.dungeon,
    boss: i.room.kind === 'BOSS' ? i.boss : null,
    // v0.27.5: el jefe final cambia de nombre al transformarse
    bossName: i.dungeon.bossProfile.isFinal && i.room.kind === 'BOSS' && i.boss && kunturForm(i.boss) ? KUNTUR_NAME : i.dungeon.bossProfile.name,
    revealAllMap: i.revealAllMap,
    fullMapOpen: i.fullMapOpen,
    toastMessage: i.toastMessage
  };
}
