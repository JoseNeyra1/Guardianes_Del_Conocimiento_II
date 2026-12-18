import Phaser from 'phaser';
import { PixelCanvas } from './pixelArtEngine';

const OUT = '#0d0911';
const SHAD = '#09060d';

/**
 * Texturas procedurales nuevas de v0.6 (sin assets externos, igual que el resto del juego):
 * lobo, cuervo, Amaru (jefe final), recolectables, consumibles, ondas, tótems, pilares,
 * piedras sagradas, puesto de la tienda, yunque de la forja y portal del hub.
 */
export function generateV06Textures(scene: Phaser.Scene): void {
  generateWolf(scene);
  generateCrow(scene);
  generateAmaru(scene);
  generateKuntur(scene);
  generatePickupsAndConsumables(scene);
  generateFinalBossProps(scene);
  generateHubProps(scene);
}

function generateWolf(scene: Phaser.Scene): void {
  for (let frame = 0; frame < 2; frame++) {
    const w = new PixelCanvas(26, 20, 2);
    w.ellipse(13, 17, 9, 2.2, SHAD, true);
    // Cuerpo
    w.ellipse(12, 10, 8, 4, '#57534e');
    w.ellipse(12, 9, 7, 3, '#78716c');
    w.hline(6, 17, 7, '#a8a29e');
    // Cabeza y hocico
    w.disc(20, 8, 3.6, '#78716c');
    w.rect(22, 8, 3, 2, '#57534e');
    w.px(24, 8, OUT);
    w.px(20, 7, '#fde047');
    // Orejas
    w.px(18, 4, '#57534e');
    w.px(19, 4, '#57534e');
    w.px(21, 4, '#57534e');
    // Cola
    w.hline(1, 4, 8, '#57534e');
    w.px(1, 7, '#a8a29e');
    // Patas (2 frames)
    const s = frame === 0 ? 0 : 1;
    w.vline(7 + s, 13, 15, '#44403c');
    w.vline(10 - s, 13, 15, '#44403c');
    w.vline(15 + s, 13, 15, '#44403c');
    w.vline(18 - s, 13, 15, '#44403c');
    w.outline(OUT, [SHAD]);
    w.commit(scene, frame === 0 ? 'enemy_wolf' : 'enemy_wolf_walk');
  }
}

function generateCrow(scene: Phaser.Scene): void {
  for (let frame = 0; frame < 3; frame++) {
    const c = new PixelCanvas(24, 20, 2);
    const resting = frame === 2;
    c.ellipse(12, 18, 5, 1.6, SHAD, true);
    const by = resting ? 12 : 9;
    c.ellipse(12, by, 4.5, 3.6, '#1e1b2e');
    c.disc(15, by - 3, 2.6, '#27233a');
    c.px(16, by - 4, '#f43f5e');
    c.rect(17, by - 3, 2, 1, '#facc15');
    if (resting) {
      c.hline(7, 17, by + 1, '#312e47');
      c.vline(11, by + 3, by + 5, '#facc15');
      c.vline(13, by + 3, by + 5, '#facc15');
    } else {
      const up = frame === 0;
      // Alas
      for (let i = 0; i < 6; i++) {
        c.px(7 - i, up ? by - 1 - Math.floor(i / 2) : by + Math.floor(i / 2), '#312e47');
        c.px(17 + i, up ? by - 1 - Math.floor(i / 2) : by + Math.floor(i / 2), '#312e47');
        c.px(7 - i, (up ? by - 1 - Math.floor(i / 2) : by + Math.floor(i / 2)) + 1, '#1e1b2e');
        c.px(17 + i, (up ? by - 1 - Math.floor(i / 2) : by + Math.floor(i / 2)) + 1, '#1e1b2e');
      }
    }
    c.outline(OUT, [SHAD]);
    c.commit(scene, frame === 0 ? 'enemy_crow' : frame === 1 ? 'enemy_crow_walk' : 'enemy_crow_rest');
  }

  const fb = new PixelCanvas(10, 10, 2);
  fb.disc(5, 5, 3.6, '#4c1d95');
  fb.disc(5, 5, 2, '#a78bfa');
  fb.px(5, 4, '#ffffff');
  fb.outline(OUT);
  fb.commit(scene, 'bullet_crow');
}

/** v0.27.4: el Amaru de Piedra: cabeza de serpiente gólem, segmentos de sillar con vetas de agua y cola. */
function generateAmaru(scene: Phaser.Scene): void {
  const STONE = '#78716c';
  const STONE_D = '#44403c';
  const STONE_L = '#a8a29e';
  const WATER = '#38bdf8';
  // Cabeza (vista de arriba, mirando hacia abajo)
  const a = new PixelCanvas(44, 44, 2);
  a.ellipse(22, 40, 16, 3, SHAD, true);
  a.ellipse(22, 20, 17, 16, STONE_D);
  a.ellipse(22, 19, 15, 14, STONE);
  a.ellipse(22, 27, 11, 9, STONE_D);
  a.ellipse(22, 26, 10, 7.5, STONE_L);
  // Placas talladas y escalonado andino en la frente
  a.hline(12, 32, 12, STONE_D);
  a.hline(14, 30, 9, STONE_D);
  for (const x of [15, 19, 23, 27]) a.rect(x, 5, 3, 3, '#57534e');
  a.vline(22, 4, 16, WATER);
  a.vline(13, 14, 20, WATER);
  a.vline(31, 14, 20, WATER);
  // Ojos de lima y colmillos
  a.rect(13, 16, 5, 4, OUT);
  a.rect(26, 16, 5, 4, OUT);
  a.rect(14, 17, 3, 2, '#a3e635');
  a.rect(27, 17, 3, 2, '#a3e635');
  a.hline(16, 28, 31, OUT);
  a.vline(17, 31, 35, '#fef3c7');
  a.vline(27, 31, 35, '#fef3c7');
  a.outline(OUT, [SHAD]);
  a.commit(scene, 'boss_amaru');

  // Segmento: sillar redondo con anillo de agua
  const s = new PixelCanvas(32, 32, 2);
  s.ellipse(16, 29, 12, 2.5, SHAD, true);
  s.disc(16, 15, 13, STONE_D);
  s.disc(16, 14, 11.5, STONE);
  s.disc(14, 12, 5, STONE_L);
  s.hline(5, 27, 15, STONE_D);
  s.vline(16, 3, 26, STONE_D);
  s.disc(16, 15, 4, WATER);
  s.disc(16, 15, 2, '#e0f2fe');
  s.outline(OUT, [SHAD]);
  s.commit(scene, 'amaru_seg');

  // Cola: punta de piedra con escamas
  const t = new PixelCanvas(26, 26, 2);
  t.ellipse(13, 23, 9, 2, SHAD, true);
  t.disc(13, 12, 10, STONE_D);
  t.disc(13, 11, 8.5, STONE);
  t.disc(11, 9, 3.5, STONE_L);
  for (const [x, y] of [[9, 14], [13, 16], [17, 14], [13, 11]]) t.rect(x - 1, y - 1, 3, 2, '#57534e');
  t.disc(13, 12, 2, WATER);
  t.outline(OUT, [SHAD]);
  t.commit(scene, 'amaru_tail');
}

/** v0.27.5: el Kuntur Solar (cóndor de fuego, visto desde arriba con las alas abiertas). */
function generateKuntur(scene: Phaser.Scene): void {
  const BLACK = '#1c1917';
  const DARK = '#292524';
  const WHITE = '#e7e5e4';
  const FIRE = '#f97316';
  const GOLD = '#facc15';
  const k = new PixelCanvas(64, 48, 2);
  k.ellipse(32, 44, 22, 3, SHAD, true);
  for (const side of [-1, 1]) {
    for (let d = 0; d <= 25; d++) {
      const x = 32 + side * (5 + d);
      const top = Math.round(17 + d * 0.18);
      const bottom = Math.round(31 - d * 0.22);
      k.vline(x, top, bottom, DARK);
      // Banda blanca de las alas del cóndor
      if (d >= 3 && d <= 18) k.vline(x, top + 2, top + 4, WHITE);
      // Plumas primarias encendidas
      if (d >= 17 && d % 2 === 0) k.vline(x, bottom, bottom + 4, d >= 22 ? GOLD : FIRE);
      if (d >= 20) k.px(x, top, FIRE);
    }
  }
  // Cola en abanico con puntas de fuego
  k.ellipse(32, 36, 6, 5, DARK);
  for (const x of [28, 30, 32, 34, 36]) k.vline(x, 39, 42, x === 32 ? GOLD : FIRE);
  // Cuerpo, collar blanco y cabeza
  k.ellipse(32, 25, 6.5, 10, BLACK);
  k.ellipse(32, 17, 6, 2.5, '#f5f5f4');
  k.disc(32, 12, 3.6, '#ef4444');
  k.px(31, 11, OUT);
  k.px(33, 11, OUT);
  k.rect(31, 7, 3, 3, GOLD);
  // Disco solar en el pecho
  k.disc(32, 26, 3, GOLD);
  k.disc(32, 26, 1.5, '#fef3c7');
  k.outline(OUT, [SHAD]);
  k.commit(scene, 'boss_kuntur');
}

function generatePickupsAndConsumables(scene: Phaser.Scene): void {
  const mana = new PixelCanvas(10, 10, 2);
  mana.disc(5, 5, 3.8, '#1d4ed8');
  mana.disc(5, 5, 2.4, '#60a5fa');
  mana.px(4, 3, '#e0f2fe');
  mana.outline(OUT);
  mana.commit(scene, 'pickup_mana');

  const coin = new PixelCanvas(10, 10, 2);
  coin.disc(5, 5, 3.6, '#b45309');
  coin.disc(5, 5, 2.6, '#facc15');
  coin.vline(5, 3, 7, '#b45309');
  coin.outline(OUT);
  coin.commit(scene, 'pickup_gold');

  const potion = new PixelCanvas(12, 14, 2);
  potion.rect(5, 1, 2, 3, '#a16207');
  potion.disc(6, 8, 4.2, '#991b1b');
  potion.disc(6, 8, 3, '#ef4444');
  potion.px(5, 6, '#fecaca');
  potion.outline(OUT);
  potion.commit(scene, 'item_potion');

  const bomb = new PixelCanvas(14, 14, 2);
  bomb.disc(7, 8, 4.8, '#1f2937');
  bomb.disc(6, 7, 2, '#4b5563');
  bomb.vline(9, 1, 3, '#a16207');
  bomb.px(10, 1, '#f97316');
  bomb.px(10, 0, '#facc15');
  bomb.outline(OUT);
  bomb.commit(scene, 'item_bomb');

  const wave = new PixelCanvas(16, 28, 2);
  wave.ellipse(8, 14, 4, 13, '#0ea5e9');
  wave.ellipse(9, 14, 2.5, 11, '#7dd3fc');
  wave.vline(10, 5, 23, '#f0f9ff');
  wave.outline('#082f49');
  wave.commit(scene, 'fx_wave');

  const chestSmall = new PixelCanvas(20, 16, 2);
  chestSmall.rect(2, 5, 16, 9, '#78350f');
  chestSmall.rect(2, 3, 16, 4, '#92400e');
  chestSmall.hline(2, 17, 7, '#facc15');
  chestSmall.rect(9, 6, 2, 3, '#fde047');
  chestSmall.outline(OUT);
  chestSmall.commit(scene, 'chest_reward');
}

function generateFinalBossProps(scene: Phaser.Scene): void {
  for (const lit of [false, true]) {
    const t = new PixelCanvas(18, 30, 2);
    t.ellipse(9, 27, 7, 2, SHAD, true);
    t.rect(4, 6, 10, 20, '#57534e');
    t.rect(5, 7, 8, 18, '#78716c');
    t.hline(4, 13, 12, '#44403c');
    t.hline(4, 13, 19, '#44403c');
    t.rect(6, 1, 6, 5, lit ? '#f97316' : '#44403c');
    if (lit) {
      t.px(8, 0, '#facc15');
      t.px(9, 0, '#fde047');
    }
    t.outline(OUT, [SHAD]);
    t.commit(scene, lit ? 'totem_on' : 'totem_off');
  }

  const p = new PixelCanvas(20, 34, 2);
  p.ellipse(10, 31, 8, 2, SHAD, true);
  p.rect(5, 4, 10, 26, '#a8a29e');
  p.rect(6, 5, 8, 24, '#d6d3d1');
  p.rect(3, 2, 14, 3, '#78716c');
  p.rect(3, 28, 14, 3, '#78716c');
  p.outline(OUT, [SHAD]);
  p.commit(scene, 'pillar_glyph');

  const s = new PixelCanvas(16, 14, 2);
  s.ellipse(8, 12, 6, 1.6, SHAD, true);
  s.ellipse(8, 7, 6, 5, '#57534e');
  s.ellipse(7, 6, 4.5, 3.6, '#a8a29e');
  s.px(6, 5, '#e7e5e4');
  s.outline(OUT, [SHAD]);
  s.commit(scene, 'stone_sacred');
}

function generateHubProps(scene: Phaser.Scene): void {
  const stall = new PixelCanvas(40, 34, 2);
  stall.ellipse(20, 31, 16, 2.5, SHAD, true);
  stall.rect(4, 16, 32, 13, '#78350f');
  stall.rect(4, 16, 32, 3, '#a16207');
  for (let i = 0; i < 8; i++) {
    stall.rect(2 + i * 4.5, 4, 4, 8, i % 2 === 0 ? '#dc2626' : '#fef3c7');
  }
  stall.hline(2, 37, 12, '#7f1d1d');
  stall.vline(4, 12, 28, '#451a03');
  stall.vline(35, 12, 28, '#451a03');
  stall.disc(12, 14, 2, '#ef4444');
  stall.disc(18, 14, 2, '#1f2937');
  stall.disc(26, 14, 2, '#22c55e');
  stall.outline(OUT, [SHAD]);
  stall.commit(scene, 'hub_shop');

  const anvil = new PixelCanvas(34, 28, 2);
  anvil.ellipse(17, 25, 13, 2.5, SHAD, true);
  anvil.rect(12, 16, 10, 8, '#374151');
  anvil.rect(6, 9, 22, 7, '#4b5563');
  anvil.rect(2, 9, 6, 4, '#4b5563');
  anvil.hline(6, 27, 9, '#9ca3af');
  anvil.rect(26, 2, 6, 7, '#7c2d12');
  anvil.disc(29, 4, 2, '#f97316');
  anvil.px(29, 1, '#facc15');
  anvil.outline(OUT, [SHAD]);
  anvil.commit(scene, 'hub_forge');

  const portal = new PixelCanvas(36, 36, 2);
  portal.disc(18, 18, 16, '#1e1b4b');
  portal.disc(18, 18, 13, '#4338ca');
  portal.disc(18, 18, 9, '#818cf8');
  portal.disc(18, 18, 5, '#e0e7ff');
  portal.outline(OUT);
  portal.commit(scene, 'hub_portal');
}
