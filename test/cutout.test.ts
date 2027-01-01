import { readFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { expect, it } from 'vitest';
import { withoutBackground } from '../src/agent/transparent.ts';
import { cutOut, type Pixels } from '../src/core/cutout.ts';

/** Un anneau marine sur un fond uni, avec une poussière dans un coin. */
function ring(ground: number): Pixels {
  const data = new Uint8Array(100 * 100 * 4).fill(255);
  for (let p = 0; p < 10_000; p++) {
    const d = Math.hypot((p % 100) - 50, Math.floor(p / 100) - 50);
    if (d > 20 && d < 26) data.set([7, 27, 70], p * 4);
    else if (d >= 26) data.set([ground, ground, ground], p * 4);
  }
  data.set([200, 200, 200], (5 * 100 + 5) * 4);
  return { width: 100, height: 100, data };
}
const at = (i: Pixels, x: number, y: number) => [...i.data.slice((y * i.width + x) * 4, (y * i.width + x) * 4 + 4)];

it('vide le fond, garde le trait et le blanc enfermé, et ajoute un contour', () => {
  const cut = cutOut(ring(255))!;
  expect(at(cut, 0, 0)[3]).toBe(0);
  expect(at(cut, 5, 5)[3]).toBe(0);
  expect(at(cut, 50, 50)).toEqual([255, 255, 255, 255]);
  expect(at(cut, 50, 27)).toEqual([7, 27, 70, 255]);
  expect(at(cut, 50, 24)).toEqual([250, 248, 243, 255]);
  expect(at(cut, 50, 18)[3]).toBe(0);
});

it('laisse un dessin dont le fond n’est pas blanc', () => expect(cutOut(ring(120))).toBeNull());

it('détoure un vrai dessin, en PNG comme en JPEG', () => {
  const bytes = readFileSync('src/house-style/references/from-logs-to-evals.png');
  const jpg = jpeg.encode(PNG.sync.read(bytes), 85).data;
  const clear = [{ bytes, extension: 'png' as const }, { bytes: jpg, extension: 'jpg' as const }].map((d) => {
    const out = withoutBackground(d);
    expect(out.extension).toBe('png');
    const { data } = PNG.sync.read(out.bytes);
    return data.filter((v, i) => i % 4 === 3 && v === 0).length / (data.length / 4);
  });
  expect(clear[0]).toBeGreaterThan(0.5);
  expect(Math.abs(clear[0]! - clear[1]!)).toBeLessThan(0.02);
});

it('rend telle quelle une image illisible', () => {
  const broken = { bytes: Buffer.from('non'), extension: 'png' as const };
  expect(withoutBackground(broken)).toBe(broken);
});
