import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { cutOut } from '../core/cutout.ts';
import type { Drawing } from './gemini.ts';

/** Le même dessin en PNG, fond transparent. Rendu tel quel si son fond n'est pas blanc, ou s'il ne peut pas être lu. */
export function withoutBackground(drawing: Drawing): Drawing {
  if (drawing.extension === 'webp') return drawing;
  try {
    const cut = cutOut(drawing.extension === 'png' ? PNG.sync.read(drawing.bytes) : jpeg.decode(drawing.bytes, { useTArray: true }));
    if (!cut) return drawing;
    const png = new PNG({ width: cut.width, height: cut.height });
    png.data = Buffer.from(cut.data);
    return { bytes: PNG.sync.write(png), extension: 'png' };
  } catch {
    return drawing; // Payé : mieux vaut un fond blanc que pas de dessin.
  }
}
