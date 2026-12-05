import type { MapSizePreset } from '../rules/dungeonGenerator';
import { DEBUG_MODE } from '../game/debugMode';

export interface GeneratorConfigRequest {
  seed: string;
  floor: number;
  sizePreset: MapSizePreset;
  revealMap: boolean;
}

let onApplyCallback: ((req: GeneratorConfigRequest) => void) | null = null;

export function initGeneratorModal(onApply: (req: GeneratorConfigRequest) => void): void {
  onApplyCallback = onApply;

  const modal = document.getElementById('generator-modal');
  const closeBtn = document.getElementById('gen-close-btn');
  const randomBtn = document.getElementById('gen-random-btn');
  const form = document.getElementById('gen-form') as HTMLFormElement | null;
  const seedInput = document.getElementById('gen-seed-input') as HTMLInputElement | null;

  if (!modal || !closeBtn || !form || !seedInput) return;

  // Evitar que Phaser capture teclas mientras el usuario escribe una semilla personalizada
  seedInput.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      setGeneratorModalOpen(false);
      return;
    }
    ev.stopPropagation();
  });

  closeBtn.addEventListener('click', () => setGeneratorModalOpen(false));
  modal.addEventListener('click', (ev) => {
    if (ev.target === modal) setGeneratorModalOpen(false);
  });

  randomBtn?.addEventListener('click', () => {
    seedInput.value = makeIsaacStyleSeed();
  });

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const floorEl = document.getElementById('gen-floor-select') as HTMLSelectElement;
    const sizeEl = document.getElementById('gen-size-select') as HTMLSelectElement;
    const revealEl = document.getElementById('gen-reveal-check') as HTMLInputElement;

    const cleanSeed = seedInput.value.trim() || makeIsaacStyleSeed();
    const floor = Math.max(1, Number(floorEl?.value || 1));
    const sizePreset = (sizeEl?.value as MapSizePreset) || 'STANDARD';
    const revealMap = Boolean(revealEl?.checked);

    setGeneratorModalOpen(false);
    onApplyCallback?.({
      seed: cleanSeed,
      floor,
      sizePreset,
      revealMap
    });
  });

  window.addEventListener('keydown', (ev) => {
    if (document.activeElement === seedInput) return;
    if (DEBUG_MODE && (ev.key === 'g' || ev.key === 'G')) {
      ev.preventDefault();
      toggleGeneratorModal();
    } else if (ev.key === 'Escape' && isGeneratorModalOpen()) {
      ev.preventDefault();
      setGeneratorModalOpen(false);
    }
  });
}

export function makeIsaacStyleSeed(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = () =>
    Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `${part()}-${part()}`;
}

export function isGeneratorModalOpen(): boolean {
  const modal = document.getElementById('generator-modal');
  return Boolean(modal && !modal.classList.contains('hidden'));
}

export function syncGeneratorModalFields(
  seed: string,
  floor: number,
  sizePreset: MapSizePreset,
  revealMap: boolean
): void {
  const seedInput = document.getElementById('gen-seed-input') as HTMLInputElement | null;
  const floorEl = document.getElementById('gen-floor-select') as HTMLSelectElement | null;
  const sizeEl = document.getElementById('gen-size-select') as HTMLSelectElement | null;
  const revealEl = document.getElementById('gen-reveal-check') as HTMLInputElement | null;

  if (seedInput) seedInput.value = seed;
  if (floorEl) floorEl.value = String(Math.min(4, Math.max(1, floor)));
  if (sizeEl) sizeEl.value = sizePreset;
  if (revealEl) revealEl.checked = revealMap;
}

export function toggleGeneratorModal(): boolean {
  const next = !isGeneratorModalOpen();
  setGeneratorModalOpen(next);
  return next;
}

export function setGeneratorModalOpen(open: boolean): void {
  const modal = document.getElementById('generator-modal');
  if (!modal) return;
  if (open) {
    modal.classList.remove('hidden');
  } else {
    modal.classList.add('hidden');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }
}
