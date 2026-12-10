import type { SkillId } from './skillCatalog';

/**
 * v0.9.0: CLASES JUGABLES por datos. Cada clase define sus estadísticas base, su hoja LPC,
 * sus 4 habilidades (en el orden de las ranuras Q R F X), su definitiva y sus controles.
 * Añadir una clase nueva (tanque, sanador, segador…) = una entrada aquí + su kit en
 * `game/classes/` + sus habilidades en `skillCatalog.ts`.
 */

export type ClassId = 'caballero' | 'pistolero' | 'guerrero' | 'curandero';

export interface ClassBaseStats {
  maxHp: number;
  /** Daño base del arma principal (antes del arma inicial, nivel y bendiciones). */
  damage: number;
  moveSpeed: number;
  maxMana: number;
}

export interface ClassSheet {
  /** Clave de la textura en Phaser. */
  key: string;
  url: string;
  /** Archivo con las filas y los créditos LPC. */
  json: string;
  /** Prefijo de las animaciones (`<prefijo>_walk_down`…). */
  animPrefix: string;
  /** Cuadros y velocidad de la animación de ataque (fila 8). */
  attackFrames: number;
  attackFrameRate: number;
}

export interface ClassDef {
  id: ClassId;
  name: string;
  icon: string;
  tagline: string;
  description: string;
  base: ClassBaseStats;
  sheet: ClassSheet;
  /** Habilidades en el orden de las ranuras del HUD: Q, R, F, X. */
  skills: readonly [SkillId, SkillId, SkillId, SkillId];
  /** Definitiva que se obtiene sola al nivel 10. */
  ultimate: SkillId;
  /** ¿Usa escudo (clic derecho)? */
  usesShield: boolean;
  /** Nombre del arma principal y de la acción secundaria (HUD y ayuda). */
  weaponName: string;
  secondaryName: string;
  /** Línea de ayuda del HUD. */
  controls: string;
}

export const CLASS_CATALOG: readonly ClassDef[] = [
  {
    id: 'caballero',
    name: 'Caballero',
    icon: '🛡️',
    tagline: 'Espada y escudo, cuerpo a cuerpo',
    description:
      'Combo de 3 tajos con la espada y escudo con bloqueo perfecto. Aguanta más golpes y gana maná pegando de cerca.',
    base: { maxHp: 100, damage: 24, moveSpeed: 245, maxMana: 100 },
    sheet: {
      key: 'player_lpc',
      url: 'lpc/knight.png',
      json: 'lpc/knight.json',
      animPrefix: 'player',
      attackFrames: 6,
      attackFrameRate: 26
    },
    skills: ['embiste', 'sierra', 'tajo', 'juicio'],
    ultimate: 'juicio',
    usesShield: true,
    weaponName: 'Espada',
    secondaryName: 'Escudo',
    controls:
      'WASD Mover · Clic/J Espada · Clic der. Escudo · Espacio Dash · Q R F X Habilidades · E Interactuar · I Inventario · 1 Poción · 2 Bomba'
  },
  {
    id: 'pistolero',
    name: 'Pistolero morochuco',
    icon: '🤠',
    tagline: 'Revólver y qorilazo, a distancia',
    description:
      'Revólver de 6 balas que se recarga bala por bala al vaciarse (disparar corta la recarga) y qorilazo, un tajo en cono que empuja enemigos, aturde con la punta y desvía balas. Pasiva Mostazero: tras 3 s sin disparar ni recibir golpes, el revólver se recarga solo, bala a bala. Más rápido y con más maná, pero con menos vida.',
    base: { maxHp: 85, damage: 20, moveSpeed: 260, maxMana: 120 },
    sheet: {
      key: 'player_gunslinger',
      url: 'lpc/gunslinger.png',
      json: 'lpc/gunslinger.json',
      animPrefix: 'gun',
      attackFrames: 8,
      attackFrameRate: 40
    },
    skills: ['fullshot', 'fanning', 'coinshot', 'deadeye'],
    ultimate: 'deadeye',
    usesShield: false,
    weaponName: 'Revólver',
    secondaryName: 'Qorilazo',
    controls:
      'WASD Mover · Clic/J Disparar · Clic der. Qorilazo · Espacio Dash · Q R F X Habilidades · E Interactuar · I Inventario · 1 Poción · 2 Bomba'
  },
  {
    // v0.18.0 (`mejoras/Guerrero inca.md`): tanque berserker con champi. Las habilidades llegan
    // en las fases 0.18.1–0.18.5; mientras tanto no se ofrecen al subir de nivel.
    id: 'guerrero',
    name: 'Guerrero inca',
    icon: '🪓',
    tagline: 'Champi y control, tanque berserker',
    description:
      'Combo de 2 mazazos con el champi: pega lento pero duro y con mucho alcance. La cabeza del mazo es su punto dulce (más daño). Con el clic derecho rompe el suelo en línea: aturde y deja vulnerables a los que toca. Sus habilidades no se cortan al recibir golpes. Más vida, pero más lento y con menos maná.',
    base: { maxHp: 140, damage: 32, moveSpeed: 230, maxMana: 80 },
    sheet: {
      key: 'player_warrior',
      url: 'lpc/warrior.png',
      json: 'lpc/warrior.json',
      animPrefix: 'war',
      attackFrames: 6,
      attackFrameRate: 21
    },
    skills: ['provocar', 'giro', 'castigo', 'salto'],
    ultimate: 'salto',
    usesShield: false,
    weaponName: 'Champi',
    secondaryName: 'Mazazo en línea',
    controls:
      'WASD Mover · Clic/J Champi · Clic der. Mazazo en línea · Espacio Dash · Q R F X Habilidades · E Interactuar · I Inventario · 1 Poción · 2 Bomba'
  },
  {
    // v0.23.0 (`mejoras/Ficha_Curandero_0.23.md`): sanador con báculo dual. v0.23.1: urna y
    // espejos. v0.23.2: atado y juicio del altar.
    id: 'curandero',
    name: 'Curandero del Yanantin',
    icon: '🌗',
    tagline: 'Báculo dual: cura y castiga',
    description:
      'Báculo dual: Gracia ☀ cura y Condena ☾ daña. Cambia de postura con el clic derecho. Urna, espejos y atado para controlar la sala; la definitiva depende de tus 3 últimos disparos.',
    base: { maxHp: 90, damage: 18, moveSpeed: 250, maxMana: 120 },
    sheet: {
      key: 'player_healer',
      url: 'lpc/healer.png',
      json: 'lpc/healer.json',
      animPrefix: 'heal',
      attackFrames: 7,
      attackFrameRate: 24
    },
    skills: ['urna', 'atado', 'espejos', 'altar'],
    ultimate: 'altar',
    usesShield: false,
    weaponName: 'Báculo',
    secondaryName: 'Cambiar postura',
    controls:
      'WASD Mover · Clic/J Báculo · Clic der. Gracia ☀ / Condena ☾ · Espacio Dash · Q R F X Habilidades · E Interactuar · I Inventario · 1 Poción · 2 Bomba'
  }
];

export const CLASS_BY_ID: Record<ClassId, ClassDef> = Object.fromEntries(
  CLASS_CATALOG.map((c) => [c.id, c])
) as Record<ClassId, ClassDef>;

export const DEFAULT_CLASS: ClassId = 'caballero';

export function isClassId(v: unknown): v is ClassId {
  return typeof v === 'string' && v in CLASS_BY_ID;
}
