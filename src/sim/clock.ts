/**
 * v0.11.0: RELOJ DE PASO FIJO. La simulación siempre avanza en pasos de `stepMs`
 * (1000/60 en el navegador; 1000/20 en el servidor de la 0.12), sin importar cuánto dure
 * cada cuadro del dibujo. Así el resultado no depende de los FPS.
 */
export class FixedStepClock {
  private acc = 0;

  constructor(
    readonly stepMs: number,
    /** Tope de pasos por cuadro: tras un tirón (pestaña en segundo plano) no se intenta "ponerse al día" de golpe. */
    readonly maxStepsPerFrame = 5
  ) {}

  /** Suma el tiempo de un cuadro y devuelve cuántos pasos fijos hay que simular. */
  advance(frameMs: number): number {
    this.acc += Math.max(0, frameMs);
    let steps = Math.floor(this.acc / this.stepMs);
    if (steps > this.maxStepsPerFrame) {
      steps = this.maxStepsPerFrame;
      // Se descarta el tiempo que no se alcanza a simular
      this.acc = 0;
    } else {
      this.acc -= steps * this.stepMs;
    }
    return steps;
  }

  /** Fracción (0..1) hacia el próximo paso: para interpolar el dibujo entre dos estados. */
  get alpha(): number {
    return this.acc / this.stepMs;
  }

  reset(): void {
    this.acc = 0;
  }
}

/**
 * v0.11.2: pasos de la simulación en el cuadro actual. La escena avanza el reloj una vez por
 * cuadro y los sistemas (jugador, enemigos) dan esa misma cantidad de pasos e interpolan con
 * `alpha`.
 */
export interface SimFrame {
  steps: number;
  alpha: number;
}
