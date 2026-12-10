import type { ClassId } from '../../data/classCatalog';
import { netFields, type NetRole } from '../../net/delta';
import type { KitEnv, PlayerKitSim } from '../player/playerKit';
import type { SimPlayer } from '../player/playerSim';
import { GUNSLINGER_CLASS } from './gunslinger/kit';
import { HEALER_CLASS } from './healer/kit';
import { KNIGHT_CLASS } from './knight/kit';
import { WARRIOR_CLASS } from './warrior/kit';

/**
 * v0.14.5: REGISTRO DE CLASES de la simulación. Cada clase es un módulo con su kit (lo que hace
 * con los comandos) y la declaración de qué viaja de su estado. La partida, el servidor y la
 * réplica solo pasan por aquí: no hay `if (clase === ...)` sueltos.
 *
 * Crear una clase nueva: ver la lista en `arquitectura-juego-modular.md` (sección "Crear una
 * clase nueva"). Al ser `Record<ClassId, ...>`, agregar el id a `ClassId` da error hasta que la
 * clase tenga su módulo aquí y su vista en `game/classes/registry.ts`.
 */
export interface ClassSimModule<K extends PlayerKitSim = PlayerKitSim> {
  createKit(env: KitEnv, p: SimPlayer): K;
  /** Qué campos de `kit.sim` viajan en la foto (`net`) y cuáles no (`local`). */
  net: Readonly<Record<string, NetRole>>;
}

export const SIM_CLASSES: Record<ClassId, ClassSimModule> = {
  caballero: KNIGHT_CLASS,
  pistolero: GUNSLINGER_CLASS,
  guerrero: WARRIOR_CLASS,
  curandero: HEALER_CLASS
};

export function createPlayerKit(classId: ClassId, env: KitEnv, p: SimPlayer): PlayerKitSim {
  return SIM_CLASSES[classId].createKit(env, p);
}

const NET_FIELDS = new Map<ClassId, readonly string[]>();

/** Los campos del estado del kit que viajan (calculados una vez por clase). */
export function kitNetFields(classId: ClassId): readonly string[] {
  let f = NET_FIELDS.get(classId);
  if (!f) NET_FIELDS.set(classId, (f = netFields(SIM_CLASSES[classId].net)));
  return f;
}
