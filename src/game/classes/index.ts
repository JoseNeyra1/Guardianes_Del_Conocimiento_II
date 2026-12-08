import type { ClassId } from '../../data/classCatalog';
import { CLASS_VIEWS } from './registry';
import type { ClassKit, ClassKitHost } from './types';

/** v0.9.0: kits de clase. v0.14.5: una clase nueva = su vista en `registry.ts` (ver la guía). */
export function createClassKit(classId: ClassId, host: ClassKitHost): ClassKit {
  return CLASS_VIEWS[classId].createKit(host);
}

export { CLASS_VIEWS, type ClassViewModule } from './registry';
export type { ClassKit, ClassKitHost, ClassKitHud, KitMovement } from './types';
