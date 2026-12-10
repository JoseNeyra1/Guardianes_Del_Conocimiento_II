import { STATUS_TAG, type StatusDef } from '../rules/status';

/**
 * v0.8.9: catálogo de estados. Un estado nuevo que use etiquetas existentes
 * (p. ej. "congelado" con `control.aturdido`) se agrega solo aquí.
 * Las duraciones son las de siempre; la del aturdido la da quien lo aplica.
 */
export const STATUS = {
  /** Escudo perfecto con Guardia de Descarga, Embiste, Tajo… */
  aturdido: { id: 'aturdido', tags: [STATUS_TAG.stunned], durationMs: 650, stacking: 'refrescar' },
  /** Empuje de un golpe (150 ms) o atracción de una habilidad (120 ms). */
  empujado: { id: 'empujado', tags: [STATUS_TAG.knockback], durationMs: 150, stacking: 'refrescar' },
  /** Tras recibir un golpe (680 ms) o un bloqueo perfecto (250 ms). */
  invulnerable: { id: 'invulnerable', tags: [STATUS_TAG.immune], durationMs: 680, stacking: 'refrescar' },
  /** v0.18.1: mazazo en línea del guerrero (dura lo que su aturdimiento). */
  vulnerable: { id: 'vulnerable', tags: [STATUS_TAG.vulnerable], durationMs: 1000, stacking: 'refrescar' },
  /** v0.18.2: Provocar del guerrero: el objetivo va por quien lo provocó (`tauntedBy`). */
  provocado: { id: 'provocado', tags: [STATUS_TAG.taunted], durationMs: 5000, stacking: 'refrescar' },
  /** v0.20.2: grietas del Salto del Inti en Tier III (dura un poco más que el paso por ellas). */
  lento: { id: 'lento', tags: [STATUS_TAG.slowed], durationMs: 300, stacking: 'refrescar' },
  /** v0.23.1: urna del curandero en Condena (se refresca mientras sigue en el radio). */
  lentoUrna: { id: 'lentoUrna', tags: [STATUS_TAG.slowedUrna], durationMs: 300, stacking: 'refrescar' },
  lentoUrnaFuerte: { id: 'lentoUrnaFuerte', tags: [STATUS_TAG.slowedUrnaStrong], durationMs: 300, stacking: 'refrescar' },
  /** v0.23.2: Atado de Cera sobre un enemigo (se refresca mientras dura el vínculo). */
  atado: { id: 'atado', tags: [STATUS_TAG.bound], durationMs: 300, stacking: 'refrescar' },
  atadoFuerte: { id: 'atadoFuerte', tags: [STATUS_TAG.boundStrong], durationMs: 300, stacking: 'refrescar' }
} as const satisfies Record<string, StatusDef>;
