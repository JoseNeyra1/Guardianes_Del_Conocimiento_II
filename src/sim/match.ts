/**
 * v0.11.6: LA PARTIDA. Junta el estado de la run, el mapa del piso, el mundo de la simulación y
 * los jugadores. El navegador la usa para la run, el piso y la entrada a las salas; en Node se
 * juega entera con `stepMatch` (los tests y el servidor).
 *
 * v0.14.8: este archivo es solo el ÍNDICE. Cada parte vive en `sim/match/`:
 * - `types.ts`: `SimMatch` y sus opciones;
 * - `create.ts`: crear la partida, una run nueva, empezar un piso;
 * - `players.ts`: agregar, quitar y adoptar jugadores, `runOf`, `statsOf`, `kitOf`;
 * - `rooms.ts`: entrar a una sala, sólidos, [E] y combate (con `SIM_ROOMS`);
 * - `commands.ts`: los botones de un comando y las acciones de menú;
 * - `events.ts`: `applyMatchEvent` (golpes, caídos, XP, botín, jefe);
 * - `step.ts`: `stepMatch`.
 */
export * from './match/types';
export * from './match/create';
export * from './match/players';
export * from './match/rooms';
export * from './match/commands';
export * from './match/events';
export * from './match/step';
