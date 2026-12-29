import { createAnchor, type Blocks } from './anchor.ts';
import { isKind, KINDS, type Remark } from './remark.ts';

export interface Rejection {
  index: number;
  reason: string;
}

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

const REASONS = {
  absent: "Passage introuvable. Cite mot pour mot un extrait contenu dans un seul paragraphe.",
  ambiguous: 'Passage présent plusieurs fois. Allonge la citation, ou ajoute `before` / `after`.',
};

/** Trie les remarques proposées par l'agent : celles qu'on sait placer, et pourquoi les autres sont refusées. */
export function reviewRemarks(
  docId: string,
  blocks: Blocks,
  existing: readonly Remark[],
  proposed: readonly unknown[],
  make: { id: () => string; now: () => string },
): { added: Remark[]; rejected: Rejection[] } {
  const added: Remark[] = [];
  const rejected: Rejection[] = [];
  proposed.forEach((raw, index) => {
    const reject = (reason: string) => void rejected.push({ index, reason });
    const p = (raw ?? {}) as Record<string, unknown>;
    if (!isKind(p.kind)) return reject(`kind doit valoir ${KINDS.join(', ')}.`);
    const body = text(p.body);
    if (!body) return reject('body est vide.');
    const result = createAnchor(blocks, {
      quote: text(p.quote),
      before: typeof p.before === 'string' ? p.before : '',
      after: typeof p.after === 'string' ? p.after : '',
    });
    if (!result.ok) return reject(REASONS[result.reason]);
    const { anchor } = result;
    const twin = [...existing, ...added].some((r) => r.body === body && r.anchor.quote === anchor.quote);
    if (twin) return reject('Remarque déjà posée sur ce passage.');
    const now = make.now();
    added.push({ id: make.id(), docId, kind: p.kind, body, anchor, status: 'open', createdAt: now, updatedAt: now });
  });
  return { added, rejected };
}
