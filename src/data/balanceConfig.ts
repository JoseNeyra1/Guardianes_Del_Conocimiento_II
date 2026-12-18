/**
 * CONFIGURACIÓN DE BALANCE v0.6 (valores PROVISIONALES).
 *
 * Todos los números de progresión, economía, habilidades y enemigos nuevos viven aquí.
 * Ningún sistema debe escribir cifras de balance en su propio código: léelas de BALANCE.
 * Calibrar con la telemetría (window.telemetry) en la ronda de balance.
 */

import type { EnemyKind } from './roomTemplates';

export type Rarity = 'COMUN' | 'RARO' | 'EPICO';
export type EquipSlot = 'sword' | 'armor' | 'shield';

export const BALANCE = {
  player: {
    baseMaxHp: 100,
    /** Daño base del brazo; la espada inicial (+4) deja el daño inicial en 28 como en v0.5. */
    baseSwordDamage: 24,
    baseMoveSpeed: 245,
    baseDefense: 0,
    /** Tope de defensa: cada punto reduce 1 de daño recibido, nunca por debajo de minDamageTaken. */
    maxDefense: 12,
    minDamageTaken: 3,
    startingGold: 30,
    startingPotions: 1,
    startingBombs: 1
  },

  levels: {
    maxLevel: 10,
    /** Crecimiento automático por nivel sobre las stats BASE (moderado: hay equipo y habilidades). */
    growthPerLevelPct: 0.03,
    /**
     * XP acumulada necesaria para ALCANZAR cada nivel (índice = nivel).
     * Calibrada para llegar a ~nivel 9 al terminar el Piso III y a 10 a mitad del Piso IV
     * (ver prueba "curva de XP" en src/__tests__/progression.test.ts).
     */
    xpToReach: [0, 0, 100, 240, 430, 760, 1050, 1380, 1650, 2150, 2550],
    skillChoiceLevels: [3, 5, 8],
    ultimateLevel: 10
  },

  xp: {
    /** XP por enemigo (v0.8.0: `Record<EnemyKind>`, TypeScript avisa si falta uno). */
    enemy: { melee: 8, ranged: 8, wolf: 14, crow: 12 } satisfies Record<EnemyKind, number>,
    /** XP por jefe según piso (índice = piso). */
    bossByFloor: [0, 140, 200, 260, 500]
  },

  mana: {
    max: 100,
    perSwordHit: 4,
    /** Multiplicador extra sobre perSwordHit según % global del Códice (0..1): x(1 + pct * este valor). */
    codexHitBonus: 0.75,
    regenOutOfCombatPerSec: 2,
    orbDropChance: 0.22,
    orbAmount: 14,
    startingMana: 40
  },

  codex: {
    pagesPerCultureSection: 4,
    /** Hojas de la sección afín necesarias para Tier II y Tier III de una habilidad. */
    tier2Pages: 2,
    tier3Pages: 4,
    /** Bonus continuo de daño por cada hoja de la sección afín. */
    damagePerAffinityPage: 0.03,
    /** Segundos mínimos con una hoja en pantalla para registrarla como "leída". */
    minReadSeconds: 3
  },

  ornn: {
    /** Presupuesto de poder que suma el Tier II (rareza Rara) a cada tipo de pieza. */
    budget: { sword: 60, armor: 60, shield: 50 } as Record<EquipSlot, number>,
    /** Las habilidades usan la misma regla con la mitad del presupuesto (son "menos bestias"). */
    skillBudget: 30,
    /** Valor de poder por punto de cada estadística elegible. */
    valuePerPoint: {
      damage: 10,
      maxHp: 2,
      defense: 12,
      blockPct: 2,
      range: 0.5,
      durationMs: 0.05,
      manaCost: 3
    } as Record<string, number>
  },

  /**
   * v0.9.0: PISTOLERO MOROCHUCO (`mejoras/Responder_Preguntas.md` §3). Tiempos en ms.
   * La cadencia es 25% más lenta que la espada (215 ms) y la recarga dura 50% más que el
   * combo completo del caballero (215 + 215 + 310 = 740 ms).
   */
  gunslinger: {
    magazine: 6,
    fireCooldownMs: 269,
    /**
     * v0.24.0: la recarga es bala por bala, 1 cada `reloadBulletMs` (6 balas = 1,2 s; antes 1110 ms
     * de golpe). Empieza sola al vaciar el tambor y disparar la corta (con las balas que ya entraron).
     */
    reloadBulletMs: 200,
    bulletSpeed: 920,
    bulletRange: 640,
    /** v0.24.0: 7 → 8 (y la bala se dibuja más ancha). */
    bulletRadius: 8,
    /**
     * v0.16.3 (v3): pasiva MOSTAZERO. Tras `idleMs` sin disparar (nada que gaste balas) ni recibir
     * golpes, el revólver se recarga solo: 1 bala cada `bulletMs` hasta llenar el tambor. Disparar o
     * recibir un golpe la corta y la espera empieza de nuevo. v0.24.0: 185 → 200 ms, como la recarga.
     */
    mostazero: {
      idleMs: 3000,
      bulletMs: 200
    },
    /**
     * v0.24.0: el QORILAZO pasa a ser un tajo en cono hacia adelante (`length` de alcance y
     * `halfAngleDeg` a cada lado). Mantiene el empuje y el aturdimiento de la punta (el último
     * `tipFraction` del alcance). Sigue sin hacer daño.
     */
    lasso: {
      length: 150,
      halfAngleDeg: 50,
      cooldownMs: 650,
      /** Velocidad del empuje sobre un enemigo de `refHp` de vida máxima o menos. */
      push: 430,
      refHp: 60,
      minPushFactor: 0.3,
      /** El último tramo del alcance del tajo (la punta) además aturde. */
      tipFraction: 0.3,
      tipStunMs: 400,
      /** Cuánto dura el latigazo visible. */
      activeMs: 160
    },
    /**
     * v0.24.1: FULL SHOT IMBUIDOR. Tocar Q carga la bala (1 explosión); mantenerla hasta
     * `durationMs` (catálogo) la carga 2 veces (2 explosiones). El próximo disparo del revólver sale
     * como Full shot: se incrusta en lo que toca y explota a los `embedMs`, con empuje reducido.
     */
    fullShot: {
      /** La carga 1 llega a esta fracción del tiempo total de la habilidad (durationMs). */
      charge1Fraction: 0.5,
      radius: 72,
      secondBlastDelayMs: 230,
      embedMs: 200,
      /** Empuje de la explosión (antes 300). */
      knockback: 150,
      /**
       * v0.24.3 Tier III (sobrecarga): con la carga completa quedan `tier3Charges` balas cargadas
       * (×2) para los próximos disparos; un Fanning las gasta todas y cada bala suya deja una marca
       * que explota (1 explosión) en cada enemigo que toca.
       */
      tier3Charges: 3
    },
    coin: {
      max: 4,
      hitRadius: 20,
      seekRadius: 380,
      /** Multiplicador: sube de 1 a `riseMult` hasta `glowStartMs`, brilla con `glowMult` y luego baja a 1. */
      riseMult: 1.5,
      glowMult: 2.25,
      glowStartMs: 650,
      glowMs: 500,
      /**
       * v0.16.1 (v3): si hay otra moneda en el aire a `seekRadius`, una mitad salta a ella antes que a
       * un enemigo y su daño se multiplica por esto (el multiplicador por tiempo cuenta una sola vez).
       */
      chainMult: 1.25
      // v0.24.3 Tier III (cadena): las 2 mitades buscan primero otras monedas y luego enemigos; el
      // multiplicador se acumula en cada salto (el de la moneda × chainMult).
    },
    fanning: {
      /** v0.16.0 (v3): cono al 35 % del de antes (22°); cada bala sale en un ángulo al azar dentro. */
      halfAngleDeg: 7.7,
      /**
       * Rebotes de cada bala en muros, rocas y el borde de la sala (las monedas no cuentan).
       * v0.24.1: sin límite (rebota hasta gastar su alcance o chocar con un enemigo); 999 viaja bien por la red.
       */
      maxBounces: 999,
      /**
       * v0.24.3 Tier III: el alcance pasa de ×2 a ×3 del normal (×1,5 sobre el del catálogo) y las
       * balas perforan (atraviesan enemigos, un golpe por enemigo, y siguen rebotando).
       */
      tier3RangeMult: 1.5,
      tier3Pierce: 999
    },
    deadEye: {
      maxTargets: 3,
      maxShots: 3,
      bulletsPerShot: 2
      // v0.24.2: sin tope del 20 % contra jefes (el daño se detiene en el umbral del jefe, como
      // cualquier otro) y sin racha de monedas. El plan cuenta los multiplicadores del objetivo y
      // los objetos del jugador.
    }
  },
  /**
   * v0.23.0: CURANDERO DEL YANANTIN (`mejoras/Ficha_Curandero_0.23.md`, cifras de prueba). El
   * báculo dispara proyectiles de Gracia ☀ (curan aliados) o de Condena ☾ (dañan enemigos); el
   * daño base (18) está en `classCatalog.ts`.
   */
  healer: {
    staff: {
      /** Un disparo cada 330 ms. */
      fireCooldownMs: 330,
      boltSpeed: 460,
      boltRadius: 8,
      range: 560,
      /** Gracia: cura al primer aliado herido que toca; el curandero recupera `selfHeal`. */
      graciaHeal: 6,
      selfHeal: 2,
      /** Maná por proyectil de Condena que pega y por proyectil de Gracia que cura. */
      manaPerCondenaHit: 3,
      manaPerGraciaHeal: 2,
      knockback: 90
    },
    /** Cargas que guarda el visor (los últimos disparos). */
    charges: 3,
    /**
     * v0.23.1: [Q] URNA DE OFRENDA. Se pone en el cursor (hasta `maxDist`) con la postura actual.
     * Gracia: cada `pulseMs` cura y da maná a los jugadores del radio. Condena: ralentiza a los
     * enemigos del radio (estado `lentoUrna`/`lentoUrnaFuerte`, los jefes no). Índice = tier − 1.
     */
    urna: {
      maxDist: 260,
      durationMs: 5000,
      pulseMs: 500,
      tiers: [
        { radius: 110, healPerSec: 4, manaPerSec: 2, slow: 0.35 },
        { radius: 140, healPerSec: 6, manaPerSec: 3, slow: 0.45 }
      ],
      /**
       * v0.23.3 Tier III, la sobrecarga: el 1.er disparo propio que toca la urna (a `hitRadius` px
       * de su centro) la carga con su postura; el 2.º la hace explotar en todo su radio según los
       * dos disparos. ☀☀ cura y deja un aura; ☾☾ daña, rompe la armadura (vulnerable) y deja un
       * charco de azufre; ☀☾ cura y daña con empuje. Las áreas que quedan pegan cada `zoneTickMs`.
       */
      tier3: {
        hitRadius: 24,
        zoneTickMs: 500,
        sunHeal: 45,
        auraPerSec: 8,
        auraMs: 3000,
        moonDamage: 60,
        armorBreakMs: 4000,
        sulfurPerSec: 10,
        sulfurMs: 3000,
        mixHeal: 25,
        mixDamage: 35,
        knockback: 240
      }
    },
    /**
     * v0.23.1: [F] ESPEJOS DE AGUA. Tocar F pone un espejo a `offset` px mirando hacia el cursor;
     * mantener F (`holdMs`) gira 180° los espejos activos. Un proyectil propio que cruza un espejo
     * sale por su cara de adelante: en abanico de 3 o, si hay otro espejo alineado, como un rayo
     * que atraviesa todo. Índice de `tiers` = tier − 1.
     */
    espejos: {
      charges: 2,
      offset: 60,
      holdMs: 350,
      /** Medio largo del espejo y radio con que un proyectil lo cruza. */
      halfLength: 20,
      hitRadius: 22,
      fanCount: 3,
      /** Separación entre los proyectiles del abanico (rad). */
      fanSpread: 0.26,
      beamMult: 2,
      /** Ancho con que el rayo toca a enemigos y aliados (además de su cuerpo). */
      beamWidth: 10,
      alignDist: 400,
      alignDeg: 30,
      tiers: [
        { durationMs: 5000, fanMult: 0.7, beamRange: 600 },
        { durationMs: 7000, fanMult: 0.85, beamRange: 700 }
      ],
      /**
       * v0.23.3 Tier III: en vez del abanico y el rayo, lo que cruza un espejo deja 1 s un efecto
       * que pega cada `tickMs`: con 1 espejo, un **cono** (220 px, 60°) débil; con 2 alineados, un
       * **haz** (el largo del rayo del Tier II) fuerte. Daño en Condena, curación en Gracia.
       */
      tier3: {
        flowMs: 1000,
        tickMs: 250,
        coneRange: 220,
        coneHalfDeg: 30,
        coneDamage: 4,
        coneHeal: 1.5,
        beamDamage: 12,
        beamHeal: 4
      }
    },
    /**
     * v0.23.2: [R] ATADO DE CERA. Se lanza sobre el aliado o enemigo más cercano al cursor (a
     * `pickRadius` px del punto apuntado, hasta `range` px). Cuesta maná al lanzarlo y por segundo
     * mientras se sostiene. Sobre un aliado lo cura; sobre un enemigo lo hace recibir más daño y le
     * saca orbes de curación. Se corta lejos (`breakRange`), si el objetivo muere o sin maná.
     */
    atado: {
      range: 420,
      pickRadius: 70,
      breakRange: 520,
      manaPerSec: 6,
      /** Orbes: 1 por cada `orbEveryHp` de vida que pierde el enemigo atado. */
      orbEveryHp: 10,
      orbHeal: 4,
      orbMs: 6000,
      orbPickup: 40,
      tiers: [
        { healPerSec: 5, damageMult: 1.2 },
        { healPerSec: 7, damageMult: 1.25 }
      ],
      /** v0.23.3 Tier III, doble atado: hasta 2 vínculos y cada uno cuesta un 55 % menos (2,7/s). */
      tier3: { maxLinks: 2, manaPerSecPerLink: 2.7 }
    },
    /**
     * v0.23.2: [X] JUICIO DEL ALTAR (definitiva). Lee las 3 últimas cargas y las borra. Área
     * alrededor del curandero. ☀☀☀ Milagro del Inti, ☾☾☾ Ira del Supay y 2 + 1 Sincretismo.
     */
    altar: {
      supayTickMs: 500,
      supayMs: 3000,
      supayRootMs: 1500,
      miracleInvulnMs: 2000,
      knockback: 260,
      tiers: [
        { radius: 180, miracleHeal: 60, supayTick: 20, mixHeal: 30, mixDamage: 50 },
        { radius: 220, miracleHeal: 75, supayTick: 25, mixHeal: 38, mixDamage: 62 }
      ]
    }
  },
  /**
   * v0.18.0: GUERRERO INCA (`mejoras/Guerrero inca.md`, cifras de prueba de
   * `mejoras/Plan_Guerrero_Inca_0.18.md`). El champi pega 35 % más lento y con un arco 35 % más
   * grande que la espada del caballero (215 ms, radio 70, medio arco 0,92); el daño base (+35 %)
   * está en `classCatalog.ts`.
   */
  warrior: {
    champi: {
      /** Golpes del combo (los dos iguales). */
      comboHits: 2,
      /** Espera tras cada golpe: 215 × 1,35. */
      hitCooldownMs: 290,
      radius: 95,
      arcHalf: 1.24,
      /** Punto dulce: la cabeza del mazo, el último tramo del alcance (desde esta distancia). */
      sweetSpotFrom: 60,
      sweetSpotMult: 1.3,
      /** Empuje: el de la espada (290) × 1,25. */
      knockback: 362
    },
    /**
     * v0.18.1: MAZAZO EN LÍNEA (clic derecho). Se prepara quieto, golpea una línea hacia el cursor
     * y queda quieto hasta terminar el golpe. La cabeza del mazo es el final de la línea.
     */
    slam: {
      windupMs: 300,
      /** Golpe y vuelta a la postura: sigue quieto. */
      strikeMs: 250,
      /** Espera extra al terminar: 25 % de los 215 ms del golpe de la espada. */
      recoveryMs: 54,
      /** 4 baldosas de largo y 1 de ancho. */
      length: 256,
      width: 64,
      /** Punto dulce: el último tramo de la línea (la cabeza del mazo). */
      sweetLength: 64,
      /** Aturdimiento: del mínimo junto al guerrero al máximo en la cabeza del mazo. */
      stunMinMs: 500,
      stunMaxMs: 1500,
      /** Daño (× el daño base): normal en la línea y mayor en la cabeza del mazo. */
      damageMult: 1,
      sweetDamageMult: 1.5
    },
    /**
     * v0.18.2: FURIA (la activa Provocar; su duración, radio, costo y enfriamiento están en
     * `skillCatalog.ts`). +10 % de daño, y cada enemigo golpeado en la furia que muere cura el 6 %
     * de la vida máxima.
     */
    fury: {
      damageBonus: 0.1,
      healPerKill: 0.06,
      /** v0.20.1 Provocar Tier III (grito que quiebra): los provocados quedan vulnerables mientras dura la furia. */
      tier3Vulnerable: true
    },
    /**
     * v0.18.3: GIRO [R]. Sigue el recorrido del mazazo en línea: se prepara quieto, gira y vuelve a
     * la postura, sin moverse. Solo daño (sin empuje). El radio, el daño, el costo y el
     * enfriamiento están en `skillCatalog.ts`.
     */
    spin: {
      windupMs: 300,
      /** El giro y la vuelta a la postura: sigue quieto. */
      strikeMs: 350,
      /** Punto dulce: el borde del giro (la cabeza del mazo), los últimos 40 px del radio. */
      sweetWidth: 40,
      sweetDamageMult: 1.5,
      /** Se cura esta parte del daño total que hace el giro. */
      healOfDamage: 0.05,
      /**
       * v0.20.2 Tier III (torbellino): golpes seguidos (cada uno a `strikeMs`, 0,35 s) y velocidad
       * mientras gira. Cada golpe cura su `healOfDamage`.
       */
      tier3Hits: 3,
      tier3MoveFactor: 0.5
    },
    /**
     * v0.18.4: CASTIGO [F]. Devuelve todo el daño acumulado (`storedDamage`) en un trapecio hacia
     * el cursor, sin punto dulce. El largo y el enfriamiento están en `skillCatalog.ts`.
     */
    castigo: {
      /** Ancho del trapecio junto al guerrero y al final. */
      nearWidth: 64,
      farWidth: 176,
      /**
       * Multiplicador según la vida del guerrero (menos vida, más daño): ×1 por encima del 75 %,
       * ×1,5 entre el 50 y el 75 %, ×2 por debajo del 50 %.
       */
      hpTiers: [
        { above: 0.75, mult: 1 },
        { above: 0.5, mult: 1.5 },
        { above: 0, mult: 2 }
      ],
      /** v0.20.1 Tier III (rencor): lo acumulado no baja con el tiempo y el golpe aturde esto a los que toca. */
      tier3StunMs: 600
    },
    /**
     * v0.18.5: SALTO DEL INTI [X] (definitiva). Salta hacia el cursor (hasta el alcance de
     * `skillCatalog.ts`), invulnerable en el aire. Al caer atrae a los del radio; los de justo
     * debajo no se mueven, reciben más daño y el stun largo (`durationMs` del catálogo).
     */
    salto: {
      /** Tiempo en el aire. */
      airMs: 520,
      /** Salto mínimo (con el cursor encima del guerrero). */
      minRange: 48,
      /** Radio de atracción al caer, y el punto dulce (justo debajo) dentro de él. */
      landRadius: 170,
      sweetRadius: 56,
      sweetDamageMult: 1.6,
      /** Los atraídos quedan a esta distancia del punto de caída, aturdidos (y vulnerables) este tiempo. */
      pullStopDist: 52,
      pullStunMs: 600,
      /** Cuánto se puede atraer a un jefe (px) y en cuánto tiempo. */
      bossPullMax: 90,
      bossPullMs: 220,
      /** v0.20.2 Tier III (tierra rota): grietas al caer, cuánto duran y su radio. Frenan con el estado «lento». */
      tier3CrackMs: 3000,
      tier3CrackRadius: 150
    }
  },
  /** v0.18.1: estados que cambian el daño. Vulnerable: recibe ×1,25. */
  status: {
    vulnerableDamageMult: 1.25,
    /** v0.20.2: lento: se mueve al 60 % (−40 %). */
    slowedSpeedMult: 0.6,
    /** v0.23.1: lento de la urna en Condena: Tier I (−35 %) y Tier II (−45 %). */
    urnaSlowSpeedMult: 0.65,
    urnaSlowStrongSpeedMult: 0.55,
    /** v0.23.2: daño extra que recibe el enemigo del Atado de Cera (Tier I y Tier II). */
    atadoDamageMult: 1.2,
    atadoStrongDamageMult: 1.25
  },
  /**
   * v0.18.4: DAÑO ACUMULADO, un recurso de cualquier jugador (hoy lo usa el Castigo del
   * guerrero). Suma el daño que le quitan enemigos y jefes, hasta su vida máxima. Tras 3 s sin
   * recibir golpes baja un 15 % por segundo de lo acumulado, un poco en cada tick.
   */
  storedDamage: {
    idleMs: 3000,
    decayPerSec: 0.15
  },
  shield: {
    /** Multiplicador de velocidad mientras se bloquea (más lento a cambio de bloquear). */
    moveSpeedFactor: 0.55,
    /** Ventana (ms) desde que se levanta el escudo para un "bloqueo perfecto". */
    perfectWindowMs: 220,
    perfectStunMs: 1300,
    perfectStunRadius: 150
  },

  economy: {
    prices: { potion: 35, bomb: 30 } as Record<string, number>,
    potionHeal: 40,
    bombDamage: 70,
    bombRadius: 115,
    bombFuseMs: 1100,
    maxPotions: 5,
    maxBombs: 5,
    /** Oro de un cofre normal [min, max]; los cofres de salas de combate dan menos. */
    chestGold: { treasure: [25, 45], secret: [45, 70], combat: [8, 18], puzzle: [15, 25] } as Record<
      string,
      [number, number]
    >,
    /**
     * v0.22.1: Altar de Sacrificio (una sola oportunidad). Acertar: oro ×1,5 y un recurso de forja
     * más; fallar: cofre COMÚN con la mitad de oro. Montos provisionales hasta rehacer la economía de cofres.
     */
    altarSacrifice: { winGoldMult: 1.5, winExtraResources: 1, failGoldMult: 0.5 },
    enemyGoldChance: 0.35,
    enemyGold: [2, 5] as [number, number],
    /** Probabilidad de que un cofre de sala de combate incluya una pieza de equipo. */
    combatChestEquipChance: 0.3,
    /** Probabilidad de que una pieza del pool estándar salga Rara (si no, Común). */
    rareChance: { 1: 0.25, 2: 0.4, 3: 0.55, 4: 0.65 } as Record<number, number>,
    /** Oro que pide la forja por rareza resultante. */
    forgeGoldCost: { COMUN: 30, RARO: 50, EPICO: 80 } as Record<Rarity, number>,
    /** Probabilidad (por semilla) de que una sala de combate tenga cofre de recompensa al limpiarla. */
    combatRewardChestChance: 0.4
  },

  /** v0.8.5: generación del mapa. */
  dungeon: {
    /** Probabilidad de que una sala de combate (no callejón) sea XL. 0.15 da ~1 de cada 20 salas del mapa. */
    xlRoomChance: 0.15
  },

  enemies: {
    melee: { hp: 68, contactDamage: 14 },
    ranged: { hp: 52, bulletDamage: 12 },
    wolf: {
      hp: 74,
      stalkMinDist: 150,
      stalkMaxDist: 230,
      stalkSpeed: 115,
      telegraphMs: 520,
      chargeSpeed: 470,
      chargeMs: 360,
      recoverMs: 900,
      chargeDamage: 16,
      cooldownMs: [1400, 2400] as [number, number],
      packSize: 3,
      maxConcurrentCharges: 1
    },
    crow: {
      hp: 46,
      keepAwayMin: 230,
      keepAwayMax: 330,
      flySpeed: 140,
      aimMs: 600,
      volleyShots: 3,
      volleySpreadRad: 0.22,
      bulletSpeed: 270,
      bulletDamage: 11,
      restMs: 2200,
      /** Daño extra que recibe mientras descansa (su ventana de castigo). */
      restDamageMult: 1.5,
      cooldownMs: [1200, 2000] as [number, number]
    },
    /** Probabilidad de que una sala de combate sea "salvaje" (lobos o cuervos) según piso. */
    wildRoomChance: { 1: 0.3, 2: 0.45, 3: 0.55, 4: 0.6 } as Record<number, number>
  },

  /**
   * v0.13.4: cooperativo. Con más jugadores aparecen más enemigos (los mismos, sin más vida):
   * `extraEnemies[n]` es la parte de los enemigos de la sala que se suma con `n` jugadores
   * (redondeada, al menos 1). Aparecen en baldosas libres, lejos de las puertas y de los demás.
   */
  coop: {
    extraEnemies: { 1: 0, 2: 0.5, 3: 1, 4: 1.5 } as Record<number, number>,
    /** Distancia mínima (px) de un extra a una puerta (no aparecer encima de quien entra). */
    doorClearance: 200,
    /** Distancia mínima (px) entre enemigos al aparecer. */
    enemyClearance: 90
  },

  /**
   * v0.27.0: reglas comunes de los minijefes (pisos I a III). La vida sale de la base de cada jefe,
   * sube un 5 % por piso y un 10 % por cada jugador de más en la sala.
   */
  miniBoss: {
    floorHpGrowth: 0.05,
    coopHpPerPlayer: 0.1,
    vulnerableMs: 3000,
    vulnerableMult: 2.25,
    healRatioOnFail: 0.3,
    /** Ataque de castigo al fallar un minijuego: onda alrededor del jefe. */
    punishRadius: 210,
    punishDamage: 24
  },
  /** v0.27.4: jefe final dual (6000; la Forma 1, el Amaru, baja hasta 2400). Falla: cura el 50 % con techo. */
  finalBoss: {
    maxHp: 6000,
    healRatioOnFail: 0.5,
    vulnerableMs: 3000
  }
};

export function rarityToTier(r: Rarity): 1 | 2 | 3 {
  return r === 'COMUN' ? 1 : r === 'RARO' ? 2 : 3;
}

export const RARITY_LABEL: Record<Rarity, string> = {
  COMUN: 'Común',
  RARO: 'Raro',
  EPICO: 'Épico'
};

export const RARITY_COLOR: Record<Rarity, string> = {
  COMUN: '#cbd5e1',
  RARO: '#60a5fa',
  EPICO: '#c084fc'
};
