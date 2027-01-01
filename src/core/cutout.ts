export interface Pixels {
  width: number;
  height: number;
  /** RVBA, quatre octets par pixel. */
  data: Uint8Array;
}

/** Au-dessus, un pixel relié au bord est du fond, même avec le bruit d'un JPEG. */
const WHITE = 235;
/** Part du bord qui doit être blanche, sans quoi le fond demandé n'est pas là. */
const MIN_BORDER = 0.6;
/** En dessous, une tache isolée est du bruit, pas un trait. En pixels. */
const MIN_SPOT = 12;
/** Le crème de jeremn.dev : le contour s'y fond en clair, et détache l'encre marine en sombre. */
const OUTLINE = [250, 248, 243] as const;
/** Largeur du contour, rapportée à celle de l'image. */
const OUTLINE_WIDTH = 1 / 200;

/** Remplit de proche en proche, sans diagonale. Rend les pixels atteints. */
function fill(start: number, { width, height }: Pixels, take: (p: number) => boolean): number[] {
  const found = take(start) ? [start] : [];
  for (let i = 0; i < found.length; i++) {
    const p = found[i]!;
    const x = p % width;
    if (x > 0 && take(p - 1)) found.push(p - 1);
    if (x < width - 1 && take(p + 1)) found.push(p + 1);
    if (p >= width && take(p - width)) found.push(p - width);
    if (p < width * (height - 1) && take(p + width)) found.push(p + width);
  }
  return found;
}

/**
 * Détoure un dessin sur fond blanc : le fond devient transparent, et un fin contour crème garde le dessin lisible sur une page sombre.
 * Le blanc enfermé dans un trait (une feuille, un œil) reste. Rend null si le fond n'est pas blanc.
 */
export function cutOut(image: Pixels): Pixels | null {
  const { width, height, data } = image;
  const size = width * height;
  const white = (p: number) => Math.min(data[p * 4]!, data[p * 4 + 1]!, data[p * 4 + 2]!) >= WHITE;

  const border: number[] = [];
  for (let x = 0; x < width; x++) border.push(x, size - width + x);
  for (let y = 1; y < height - 1; y++) border.push(y * width, y * width + width - 1);
  if (border.filter(white).length < border.length * MIN_BORDER) return null;

  const background = new Uint8Array(size);
  const take = (p: number) => !background[p] && white(p) && (background[p] = 1) === 1;
  for (const p of border) fill(p, image, take);

  const seen = new Uint8Array(size);
  for (let p = 0; p < size; p++) {
    const spot = fill(p, image, (q) => !background[q] && !seen[q] && (seen[q] = 1) === 1);
    if (spot.length < MIN_SPOT) for (const q of spot) background[q] = 1;
  }

  // Distance au dessin, en deux passages.
  const distance = new Float32Array(size).map((_, p) => (background[p] ? Infinity : 0));
  const pass = (from: number, step: 1 | -1) => {
    for (let p = from; p >= 0 && p < size; p += step) {
      const x = p % width;
      const near = (dx: number, dy: number, cost: number) => {
        const q = p + dx * step + dy * step * width;
        const nx = x + dx * step;
        if (nx >= 0 && nx < width && q >= 0 && q < size) distance[p] = Math.min(distance[p]!, distance[q]! + cost);
      };
      near(-1, 0, 1);
      near(0, -1, 1);
      near(-1, -1, Math.SQRT2);
      near(1, -1, Math.SQRT2);
    }
  };
  pass(0, 1);
  pass(size - 1, -1);

  const radius = Math.max(2, width * OUTLINE_WIDTH);
  const out = Uint8Array.from(data);
  for (let p = 0; p < size; p++) {
    if (!background[p]) continue;
    out.set(OUTLINE, p * 4);
    out[p * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, radius + 0.5 - distance[p]!)));
  }
  return { width, height, data: out };
}
