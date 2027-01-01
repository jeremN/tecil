import type { Anchor } from './remark.ts';

/** Un document vu comme une suite de blocs de texte (paragraphes, titres, items). */
export type Blocks = readonly string[];

export interface Location {
  block: number;
  from: number;
  to: number;
  /** Faux quand le passage a été retouché depuis la remarque. */
  exact: boolean;
}

/** Où en est un passage dans le texte affiché. */
export type Placement = 'exact' | 'edited' | 'lost';

const CONTEXT = 40;
/** Part du passage qui peut avoir changé avant qu'on le considère comme perdu. */
const MAX_DRIFT = 0.3;
/** En dessous, un rapprochement approximatif tombe trop facilement sur un autre mot. */
const MIN_FUZZY_LENGTH = 12;

/**
 * Efface les écarts typographiques que l'agent introduit en citant. Remplace toujours un
 * caractère par un seul, pour que les positions restent valables dans le texte d'origine.
 */
export function fold(text: string): string {
  return text
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/[\u00A0\u202F\u2009\uFFFC\n\t]/g, ' ');
}

function commonSuffix(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
}

function commonPrefix(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}

interface Scored extends Location {
  score: number;
}

function exactMatches(blocks: Blocks, anchor: Anchor): Scored[] {
  const quote = fold(anchor.quote);
  if (!quote) return [];
  const before = fold(anchor.before);
  const after = fold(anchor.after);
  const found: Scored[] = [];
  blocks.forEach((raw, block) => {
    const text = fold(raw);
    for (let from = text.indexOf(quote); from !== -1; from = text.indexOf(quote, from + 1)) {
      const to = from + quote.length;
      const score = commonSuffix(text.slice(0, from), before) + commonPrefix(text.slice(to), after);
      found.push({ block, from, to, exact: true, score });
    }
  });
  return found.sort((a, b) => b.score - a.score);
}

/** Le sous-texte le plus proche de `quote`, par distance d'édition (algorithme de Sellers). */
function closest(text: string, quote: string): { from: number; to: number; distance: number } {
  let costs = Array.from({ length: quote.length + 1 }, (_, i) => i);
  let starts = new Array<number>(quote.length + 1).fill(0);
  let best = { from: 0, to: 0, distance: quote.length };
  for (let j = 1; j <= text.length; j++) {
    const nextCosts = [0];
    const nextStarts = [j];
    for (let i = 1; i <= quote.length; i++) {
      const replace = costs[i - 1]! + (quote[i - 1] === text[j - 1] ? 0 : 1);
      const insert = costs[i]! + 1;
      const remove = nextCosts[i - 1]! + 1;
      const cost = Math.min(replace, insert, remove);
      nextCosts.push(cost);
      nextStarts.push(cost === replace ? starts[i - 1]! : cost === insert ? starts[i]! : nextStarts[i - 1]!);
    }
    costs = nextCosts;
    starts = nextStarts;
    if (costs[quote.length]! < best.distance) best = { from: starts[quote.length]!, to: j, distance: costs[quote.length]! };
  }
  return best;
}

/** Retrouve le passage dans l'état actuel du document, ou null s'il n'y est plus. */
export function locate(blocks: Blocks, anchor: Anchor): Location | null {
  const [exact] = exactMatches(blocks, anchor);
  if (exact) return { block: exact.block, from: exact.from, to: exact.to, exact: true };

  const quote = fold(anchor.quote);
  if (quote.length < MIN_FUZZY_LENGTH) return null;
  let limit = Math.floor(quote.length * MAX_DRIFT);
  let best: Location | null = null;
  blocks.forEach((raw, block) => {
    const hit = closest(fold(raw), quote);
    if (hit.distance > limit) return;
    limit = hit.distance - 1;
    best = { block, from: hit.from, to: hit.to, exact: false };
  });
  return best;
}

export type AnchorResult = { ok: true; anchor: Anchor } | { ok: false; reason: 'absent' | 'ambiguous' };

/** Ce qu'on répond à l'agent quand sa citation est refusée. */
export const REASONS = {
  absent: "Passage introuvable. Cite mot pour mot un extrait contenu dans un seul paragraphe.",
  ambiguous: 'Passage présent plusieurs fois. Allonge la citation, ou ajoute `before` / `after`.',
};

/** Transforme la citation de l'agent en ancre, en refusant celles qu'on ne saurait pas placer. */
export function createAnchor(blocks: Blocks, asked: Partial<Anchor> & { quote: string }): AnchorResult {
  const quote = asked.quote.trim();
  const [first, second] = exactMatches(blocks, { quote, before: asked.before ?? '', after: asked.after ?? '' });
  if (!first) return { ok: false, reason: 'absent' };
  if (second && second.score === first.score) return { ok: false, reason: 'ambiguous' };
  const text = blocks[first.block]!;
  return {
    ok: true,
    anchor: {
      quote: text.slice(first.from, first.to),
      before: text.slice(Math.max(0, first.from - CONTEXT), first.from),
      after: text.slice(first.to, first.to + CONTEXT),
    },
  };
}
