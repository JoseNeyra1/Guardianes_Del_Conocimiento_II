/**
 * v0.15.0: EL RITMO DEL SERVIDOR, en un archivo sin importaciones (lo usan el protocolo, la partida
 * del servidor y el navegador; así no se forma un ciclo de importaciones).
 */

/**
 * Ritmo del bucle del servidor (ticks por segundo) que se anuncia al conectar.
 * v0.15.0 (latencia L2): 30 en vez de 20. Un comando espera a lo más ~33 ms a su tick (antes 50)
 * y el dibujo va un tick detrás: menos retraso en ataques y habilidades.
 */
export const SERVER_TICK_HZ = 30;

/** Pasos de la simulación (60 Hz, el mismo paso que el navegador) en cada tick: 2 a 30 ticks/s. */
export const SIM_STEPS_PER_TICK = 60 / SERVER_TICK_HZ;
