import type { SimRoomLogic } from './types';
import { openChest } from '../roomUse';
import { roomInteractionAt } from '../rooms';
import { setDoorsLocked } from '../terrain';

/**
 * Sala del tesoro y sala secreta: un cofre libre en el centro. La secreta da el botín de cofre
 * secreto y deja de estar oculta al entrar.
 */
function chestRoom(isSecret: boolean): SimRoomLogic {
  return {
    layout: (room) => room.specialInterior ?? null,
    enter(match, room) {
      if (isSecret) room.secretHidden = false;
      setDoorsLocked(match.world, false);
    },
    interact(ctx, room, p) {
      if (roomInteractionAt(room, p.body.x, p.body.y) !== 'freeChest') return null;
      room.chestOpened = true;
      return openChest(ctx, room, isSecret ? 'secret' : 'treasure');
    },
    inCombat: () => false
  };
}

export const CHEST_ROOM = chestRoom(false);
export const SECRET_ROOM = chestRoom(true);
