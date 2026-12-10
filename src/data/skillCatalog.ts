import type { ClassId } from './classCatalog';

/**
 * Habilidades de cada clase, regidas por maná. Tecla FIJA por habilidad (ranuras Q R F X).
 * Cada una se vincula a una sección cultural del Códice (afinidad): sus hojas dan +3% de daño
 * cada una, Tier II al 50% de la sección y Tier III al 100%.
 *  - Caballero (`mejoras/habilidades.md`): Embiste, Sierra, Tajo y Juicio.
 *  - Pistolero morochuco (v0.9.0, `mejoras/Responder_Preguntas.md` §3): Full shot, Coin shot,
 *    Fanning y Dead Eye.
 */

export type SkillId =
  | 'embiste'
  | 'sierra'
  | 'tajo'
  | 'juicio'
  | 'fullshot'
  | 'coinshot'
  | 'fanning'
  | 'deadeye'
  | 'provocar'
  | 'giro'
  | 'castigo'
  | 'salto'
  | 'urna'
  | 'atado'
  | 'espejos'
  | 'altar';
export type CultureSectionId = 'chavin' | 'paracas' | 'mochica' | 'inca';

export interface SkillBaseStats {
  damage: number;
  /** Alcance en px (distancia del avance, del lanzamiento o de la onda; radio en la definitiva). */
  range: number;
  /** Duración en ms (giro de la sierra, carga máxima, ráfaga de la definitiva). */
  durationMs: number;
  manaCost: number;
}

export interface SkillDef {
  id: SkillId;
  /** Clase dueña de la habilidad (v0.9.0). */
  classId: ClassId;
  key: 'Q' | 'R' | 'F' | 'X';
  name: string;
  icon: string;
  role: string;
  description: string;
  affinity: CultureSectionId;
  cooldownMs: number;
  /** true = la elige el jugador en los niveles 3/5/8; false = se otorga sola (definitiva, nivel 10). */
  choosable: boolean;
  /** La definitiva exige la barra de maná LLENA y la vacía entera. */
  requiresFullMana: boolean;
  base: SkillBaseStats;
  tier3Text: string;
  /**
   * v0.18.0: false = todavía no está hecha (las del guerrero llegan fase a fase). No se ofrece al
   * subir de nivel ni se otorga como definitiva. Sin el campo, la habilidad está hecha.
   */
  implemented?: false;
}

export const SKILL_CATALOG: SkillDef[] = [
  {
    id: 'embiste',
    classId: 'caballero',
    key: 'Q',
    name: 'Embiste Lineal',
    icon: '💨',
    role: 'Acercamiento y derribo',
    description:
      'Te impulsas en línea recta y terminas con una estocada que empuja a los enemigos. Si fallas, quedas expuesto al final del recorrido.',
    affinity: 'chavin',
    cooldownMs: 1400,
    choosable: true,
    requiresFullMana: false,
    base: { damage: 34, range: 230, durationMs: 0, manaCost: 20 },
    tier3Text:
      'El embiste va 15% más lento (misma distancia). Pulsa [Q] otra vez mientras dura y desatas una ráfaga de estocadas rápidas al frente.'
  },
  {
    id: 'sierra',
    classId: 'caballero',
    key: 'R',
    name: 'Sierra Remota',
    icon: '🌀',
    role: 'Control y daño continuo',
    description:
      'Lanzas tu arma: al chocar o llegar a su límite gira en el aire golpeando y atrae a los enemigos cercanos como una aspiradora, luego vuelve. Sin arma no puedes atacar cuerpo a cuerpo.',
    affinity: 'paracas',
    cooldownMs: 2200,
    choosable: true,
    requiresFullMana: false,
    base: { damage: 9, range: 260, durationMs: 2200, manaCost: 25 },
    tier3Text: 'Vuelve lenta buscándote, sigue atrayendo enemigos y los golpea en el camino de regreso.'
  },
  {
    id: 'tajo',
    classId: 'caballero',
    key: 'F',
    name: 'Tajo de Onda Cargada',
    icon: '🌊',
    role: 'Daño pesado a distancia',
    description:
      'Mantén [F] para cargar quieto y suelta para lanzar una onda de energía a ras del suelo que atraviesa a todos los enemigos de su camino y se desvanece al final del recorrido. Más carga = más daño y más maná.',
    affinity: 'mochica',
    cooldownMs: 1800,
    choosable: true,
    requiresFullMana: false,
    base: { damage: 42, range: 620, durationMs: 1000, manaCost: 30 },
    tier3Text: 'La onda se vuelve lenta y más grande: arrastra a los enemigos con ella y los daña sin parar mientras avanza.'
  },
  {
    id: 'juicio',
    classId: 'caballero',
    key: 'X',
    name: 'Juicio de Sobrecarga',
    icon: '⚡',
    role: 'Definitiva: área masiva y ejecución',
    description:
      'Clavas el arma y atraes a los enemigos; una ráfaga de cortes los castiga y una detonación final remata según la vida que les falta. Eres inmune mientras dura. Si la Sierra está en el campo, detona allí.',
    affinity: 'inca',
    cooldownMs: 1000,
    choosable: false,
    requiresFullMana: true,
    base: { damage: 14, range: 170, durationMs: 1400, manaCost: 100 },
    tier3Text: 'Si mata a alguien, devuelve 30 de maná.'
  },

  // ----------------------------- Pistolero morochuco (v0.9.0) -----------------------------
  {
    id: 'fullshot',
    classId: 'pistolero',
    key: 'Q',
    name: 'Full Shot',
    icon: '💥',
    role: 'Disparo cargado explosivo',
    description:
      'Toca [Q] para cargar una bala con maná (1 explosión) o mantenla 0,9 s para cargarla dos veces (2 explosiones). Tu próximo disparo sale como Full Shot: se incrusta en lo que toca y explota a los 0,2 s, con poco empuje. Si da en una moneda, la moneda explota con su multiplicador, y las monedas que alcanza una explosión también explotan. Gasta 1 bala; después Q espera 1 s.',
    affinity: 'chavin',
    cooldownMs: 1000,
    choosable: true,
    requiresFullMana: false,
    // durationMs: tiempo hasta la carga 2 (la carga 1 llega a la mitad)
    base: { damage: 38, range: 560, durationMs: 900, manaCost: 35 },
    tier3Text: 'Sobrecarga: con la carga completa quedan 3 balas cargadas (×2) para tus próximos disparos. Si usas el Fanning, gasta todas las que queden y cada bala del abanico deja una marca que explota en cada enemigo que toca.'
  },
  {
    id: 'fanning',
    classId: 'pistolero',
    key: 'R',
    name: 'Fanning',
    icon: '🔥',
    role: 'Ráfaga con rebote',
    description:
      'Al apretar [R] vacía el revólver hacia el cursor en un abanico cerrado: cada bala sale con un desvío al azar. Las balas rebotan en muros y rocas sin límite, hasta gastar su alcance (600 px) o chocar con un enemigo, y si tocan una moneda la parten y siguen rebotando. Usa todas las balas que queden (1/6 del maná máximo por bala) y luego recarga.',
    affinity: 'paracas',
    cooldownMs: 1200,
    choosable: true,
    requiresFullMana: false,
    // damage: por bala · range: alcance de cada bala (v0.24.1: ×2) · manaCost: por bala (se recalcula con el maná máximo)
    base: { damage: 20, range: 600, durationMs: 0, manaCost: 20 },
    tier3Text: 'Sobrecarga: alcance ×3 y balas perforantes, que atraviesan enemigos y siguen rebotando hasta gastar su alcance.'
  },
  {
    id: 'coinshot',
    classId: 'pistolero',
    key: 'F',
    name: 'Coin Shot',
    icon: '✨',
    role: 'Rebote con reales españoles',
    description:
      'Lanzas un real español al aire (hasta 4, cada uno con su propia recarga). Si le disparas, se parte una sola vez y las mitades buscan a los enemigos cercanos. Las mitades son como la bala que la partió: con el Fanning rebotan en los muros y con el Full Shot se incrustan y explotan. El daño sube con el tiempo que lleva en el aire y es máximo mientras brilla.',
    affinity: 'mochica',
    cooldownMs: 4000,
    choosable: true,
    requiresFullMana: false,
    // range: distancia del lanzamiento · durationMs: vida de la moneda
    base: { damage: 0, range: 230, durationMs: 1700, manaCost: 6 },
    tier3Text: 'Cadena: las 2 mitades buscan primero otras monedas y después enemigos. En cada salto el multiplicador se acumula (el de la moneda × 1,25).'
  },
  {
    id: 'deadeye',
    classId: 'pistolero',
    key: 'X',
    name: 'Dead Eye',
    icon: '🎯',
    role: 'Definitiva: ejecución a distancia',
    description:
      'Pulsa [X] para canalizar: marcas hasta 3 enemigos y el daño asegurado sube hasta la vida del más fuerte. Pulsa [X] otra vez (o espera) y disparas de 1 a 3 tiros de 2 balas; cada tiro va al que más daño necesita. Cuenta todos los multiplicadores: los del objetivo (vulnerable, atado, jefe vulnerable) y los de tus objetos. Contra un jefe ya no hay tope: lo frena su umbral, como a cualquier daño. 1/3 del maná máximo por tiro; los tiros que sobran no se gastan.',
    affinity: 'inca',
    cooldownMs: 1500,
    choosable: false,
    requiresFullMana: false,
    // damage: tope por tiro · durationMs: canalización máxima · manaCost: por tiro (1/3 del máximo)
    base: { damage: 150, range: 760, durationMs: 2000, manaCost: 40 },
    tier3Text: 'Sin Tier III (decisión de diseño).'
  },

  // ------------------- Guerrero inca (v0.18.0, `mejoras/Guerrero inca.md`) -------------------
  // Cifras de prueba de `mejoras/Plan_Guerrero_Inca_0.18.md`. Se hacen una por fase.
  {
    id: 'provocar',
    classId: 'guerrero',
    key: 'Q',
    name: 'Provocar',
    icon: '📢',
    role: 'Grito: furia y provocación',
    description:
      'Un grito que activa la furia durante 5 s (+10 % de daño y curación por cada enemigo que golpeaste y muere). Los enemigos cercanos, jefes incluidos, quedan provocados y te atacan a ti.',
    affinity: 'chavin',
    cooldownMs: 12000,
    choosable: true,
    requiresFullMana: false,
    // range: radio del grito · durationMs: furia y provocación
    base: { damage: 0, range: 280, durationMs: 5000, manaCost: 25 },
    tier3Text: 'Grito que quiebra: los enemigos provocados también quedan vulnerables mientras dura la furia.'
  },
  {
    id: 'giro',
    classId: 'guerrero',
    key: 'R',
    name: 'Giro',
    icon: '🌀',
    role: 'Giro del champi en área',
    description:
      'Te quedas quieto y haces girar el champi a tu alrededor. Solo daño: el borde del giro (la cabeza del mazo) pega más. Te curas el 5 % del daño que haces.',
    affinity: 'paracas',
    cooldownMs: 6000,
    choosable: true,
    requiresFullMana: false,
    // damage: 1,4 × el daño base de 32 · range: radio del giro
    base: { damage: 45, range: 130, durationMs: 0, manaCost: 20 },
    tier3Text: 'Torbellino: gira 3 veces seguidas (un golpe cada 0,35 s) y puedes moverte a la mitad de velocidad mientras gira. Cada golpe cura su 5 %.'
  },
  {
    id: 'castigo',
    classId: 'guerrero',
    key: 'F',
    name: 'Castigo',
    icon: '💢',
    role: 'Devuelve el daño recibido',
    description:
      'Acumulas el daño que te hacen los enemigos y lo devuelves en un golpe en cono hacia el cursor. Pega más cuanta menos vida te queda y contra objetivos vulnerables. Lo acumulado baja si pasas 3 s sin recibir golpes.',
    affinity: 'mochica',
    cooldownMs: 4000,
    choosable: true,
    requiresFullMana: false,
    // range: largo del cono · el daño sale de lo acumulado
    base: { damage: 0, range: 220, durationMs: 0, manaCost: 0 },
    tier3Text: 'Rencor: lo acumulado ya no baja con el tiempo, y el Castigo aturde 0,6 s a los que toca.'
  },
  {
    id: 'salto',
    classId: 'guerrero',
    key: 'X',
    name: 'Salto del Inti',
    icon: '☀️',
    role: 'Definitiva: salto que atrae',
    description:
      'Saltas hacia el cursor, invulnerable en el aire. Al caer atraes a los enemigos cercanos y les haces daño; los que estaban justo debajo reciben más daño y un stun largo. Todos quedan vulnerables mientras dure su stun.',
    affinity: 'inca',
    cooldownMs: 12000,
    choosable: false,
    requiresFullMana: true,
    // range: alcance del salto · durationMs: stun en el punto dulce
    base: { damage: 60, range: 320, durationMs: 1500, manaCost: 80 },
    tier3Text: 'Tierra rota: al caer deja grietas 3 s en el área; los enemigos que las pisan van un 40 % más lentos.'
  },

  // ---------- Curandero del Yanantin (v0.23.0, `mejoras/Ficha_Curandero_0.23.md`) ----------
  // Cifras de prueba de la ficha. v0.23.1: urna y espejos. v0.23.2: atado y juicio. v0.23.3: Tier III
  // de la urna, los espejos y el atado.
  {
    id: 'urna',
    classId: 'curandero',
    key: 'Q',
    name: 'Urna de Ofrenda',
    icon: '🏺',
    role: 'Zona que cura o ralentiza',
    description:
      'Pones una urna en el cursor (hasta 260 px) que toma tu postura y dura 5 s. En Gracia ☀ cura 4 de vida y da 2 de maná por segundo a los jugadores de su radio, tú incluido; en Condena ☾ los enemigos de su radio van un 35 % más lentos (los jefes no). Tier II: radio 140, cura 6/s, 3 de maná/s y −45 %.',
    affinity: 'chavin',
    cooldownMs: 8000,
    choosable: true,
    requiresFullMana: false,
    // range: radio · durationMs: lo que dura la urna
    base: { damage: 0, range: 110, durationMs: 5000, manaCost: 25 },
    tier3Text:
      'Sobrecarga: dispárale a la urna. El 1.er disparo la carga y el 2.º la hace explotar en su radio según las dos posturas: ☀☀ cura 45 y deja un aura de 8/s por 3 s; ☾☾ hace 60, rompe la armadura (+25 % de daño, 4 s) y deja azufre de 10/s por 3 s; ☀☾ cura 25 y hace 35 con empuje.'
  },
  {
    id: 'atado',
    classId: 'curandero',
    key: 'R',
    name: 'Atado de Cera',
    icon: '🕯️',
    role: 'Vínculo sostenido',
    description:
      'Lánzalo hacia el cursor (hasta 420 px) sobre un aliado o un enemigo. Aliado: lo curas 5 por segundo. Enemigo: recibe un 20 % más de daño y suelta 1 orbe de curación por cada 10 de vida que pierde (cada orbe cura 4 al primero que pasa cerca). 10 de maná al lanzarlo y 6 por segundo mientras dura; lánzalo a otro objetivo para moverlo o al vacío para cortarlo. Se corta a más de 520 px. Tier II: cura 7/s y +25 %.',
    affinity: 'paracas',
    cooldownMs: 1000,
    choosable: true,
    requiresFullMana: false,
    // range: alcance al lanzarlo · manaCost: al lanzarlo (luego 6 por segundo)
    base: { damage: 0, range: 420, durationMs: 0, manaCost: 10 },
    tier3Text: 'Doble atado: hasta dos vínculos, puestos de uno en uno (el tercero mueve el más viejo), y cada uno cuesta 2,7 de maná/s (−55 %).'
  },
  {
    id: 'espejos',
    classId: 'curandero',
    key: 'F',
    name: 'Espejos de Agua',
    icon: '🪞',
    role: 'Desvía y multiplica tus disparos',
    description:
      'Toca [F] para poner un espejo frente a ti, mirando al cursor (2 cargas, duran 5 s). Tus proyectiles que lo cruzan salen por su cara de adelante en abanico de 3 al 70 %. Con dos espejos alineados (a menos de 400 px y casi paralelos), salen como un rayo de 600 px que atraviesa todo y hace el doble. Mantén [F] para girar los espejos 180°. Tier II: duran 7 s, abanico al 85 % y rayo de 700 px.',
    affinity: 'mochica',
    cooldownMs: 3000,
    choosable: true,
    requiresFullMana: false,
    // range: alcance del rayo · durationMs: lo que dura un espejo · manaCost: por espejo
    base: { damage: 0, range: 600, durationMs: 5000, manaCost: 15 },
    tier3Text:
      'Agua viva: lo que cruza un espejo deja 1 s un cono (220 px, 60°) que pega 4 o cura 1,5 cada 0,25 s; con dos espejos alineados, un haz que pega 12 o cura 4 cada 0,25 s.'
  },
  {
    id: 'altar',
    classId: 'curandero',
    key: 'X',
    name: 'Juicio del Altar',
    icon: '⚖️',
    role: 'Definitiva según tus 3 últimos disparos',
    description:
      'Con la barra de maná llena, lee tus 3 últimas cargas y las gasta (radio 180 a tu alrededor). ☀☀☀ Milagro del Inti: cura 60 a los jugadores y les da 2 s de invulnerabilidad. ☾☾☾ Ira del Supay: 20 de daño cada 0,5 s durante 3 s (120) e inmoviliza 1,5 s. Mezcla, Sincretismo: cura 30 y hace 50 de daño con empuje. Tier II: radio 220, cura 75, 25 por golpe, mezcla 38 y 62.',
    affinity: 'inca',
    cooldownMs: 2000,
    choosable: false,
    requiresFullMana: true,
    // range: radio · damage: el de la Ira del Supay por tick
    base: { damage: 20, range: 180, durationMs: 3000, manaCost: 120 },
    tier3Text: 'Sin Tier III (decisión de diseño).'
  }
];

export const SKILL_BY_ID: Record<SkillId, SkillDef> = Object.fromEntries(
  SKILL_CATALOG.map((s) => [s.id, s])
) as Record<SkillId, SkillDef>;

export const CHOOSABLE_SKILLS: SkillId[] = SKILL_CATALOG.filter((s) => s.choosable).map((s) => s.id);

/** v0.18.0: ¿la habilidad ya está hecha? Las que no, no se ofrecen ni se otorgan. */
export function isSkillImplemented(id: SkillId): boolean {
  return SKILL_BY_ID[id].implemented !== false;
}

/** Habilidades elegibles de una clase (v0.9.0); v0.18.0: solo las que ya están hechas. */
export function choosableSkillsOf(classId: ClassId): SkillId[] {
  return SKILL_CATALOG.filter((s) => s.choosable && s.classId === classId && s.implemented !== false).map((s) => s.id);
}

/** Tajo: multiplicadores de daño y maná a carga completa (escalan linealmente desde 1). */
export const TAJO_FULL_CHARGE_DAMAGE_MULT = 1.8;
export const TAJO_FULL_CHARGE_MANA_MULT = 1.5;
export const TAJO_MIN_CHARGE_MS = 250;

/**
 * v0.10.0: Tier III del caballero (`mejoras/Responder_Preguntas.md` §4).
 * Embiste: más lento (misma distancia) y [Q] otra vez dentro del embiste = ráfaga de estocadas.
 */
export const EMBISTE_TIER3 = {
  speedMult: 0.85,
  /** Margen extra tras terminar el embiste para pulsar [Q] otra vez. */
  graceMs: 120,
  stabs: 10,
  stabIntervalMs: 70,
  /** Daño de cada estocada como fracción del daño del embiste. */
  stabDamageRatio: 0.3,
  stabRange: 86,
  stabKnockback: 20,
  stabHalfArc: 0.55
} as const;

/** Sierra: aspiradora en su forma normal; en Tier III vuelve lenta y daña al regresar. */
export const SIERRA_PULL = { radius: 150, speed: 160, minDist: 18 } as const;
export const SIERRA_TIER3 = { returnSpeed: 300, returnTickMs: 250, returnRadius: 60 } as const;

/** Tajo Tier III: onda lenta que arrastra y daña por golpes repetidos (`push` = velocidad máxima para alcanzar el frente). */
export const TAJO_TIER3 = { speed: 260, tickMs: 250, tickDamageRatio: 0.22, push: 330, scale: 1.5, radius: 52 } as const;

/** Juicio: bonus de ejecución sobre la vida faltante del objetivo en la detonación final. */
export const JUICIO_EXECUTE_MISSING_HP_RATIO = 0.35;
export const JUICIO_TIER3_MANA_REFUND = 30;
