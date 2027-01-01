import { createAnchor, fold, REASONS, type Blocks } from './anchor.ts';
import type { Anchor } from './remark.ts';
import type { Rejection } from './review.ts';

/** Ce qui appuie une phrase de l'article : une note de l'auteur, une page web, ou une note et la page dont elle parle. */
export interface Source {
  id: string;
  docId: string;
  anchor: Anchor;
  title: string;
  /** Chemin de la note, relatif au second brain. */
  note?: string;
  url?: string;
  /** Le passage de la source qui appuie la phrase, mot pour mot. */
  excerpt: string;
  /** Ce que la source prouve, et ses réserves. */
  why: string;
  /** Retirée par l'auteur : gardée pour que l'agent ne la repropose pas. */
  removed: boolean;
  createdAt: string;
}

/** Plus court, un extrait se retrouve dans n'importe quelle note. */
const MIN_EXCERPT = 12;
const MAX_EXCERPT = 600;

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** Le texte sans sa mise en forme Markdown, pour comparer un extrait à la note dont il vient. */
const bare = (markdown: string): string =>
  fold(markdown)
    .replace(/\]\([^)]*\)/g, '')
    .replace(/^\s*(?:>\s*)*(?:[-+*]|\d+\.)?\s+/gm, ' ')
    .replace(/[*_`#>[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

const webUrl = (v: string): string | null => {
  const url = URL.canParse(v) ? new URL(v) : null;
  return url && /^https?:$/.test(url.protocol) ? url.href : null;
};

/**
 * Trie les sources proposées par l'agent. Une note doit exister et contenir l'extrait ; rien ne vérifie celui d'une page web.
 * `notes` donne le texte des notes citées, par chemin : une note absente est introuvable.
 */
export function reviewSources(
  docId: string,
  blocks: Blocks,
  existing: readonly Source[],
  proposed: readonly unknown[],
  notes: ReadonlyMap<string, string>,
  make: { id: () => string; now: () => string },
): { added: Source[]; rejected: Rejection[] } {
  const added: Source[] = [];
  const rejected: Rejection[] = [];
  proposed.forEach((raw, index) => {
    const reject = (reason: string) => void rejected.push({ index, reason });
    const p = (raw ?? {}) as Record<string, unknown>;
    const [title, note, asked, excerpt, why] = [text(p.title), text(p.note), text(p.url), text(p.excerpt), text(p.why)];
    if (!title || !why) return reject('title et why sont obligatoires.');
    if (!note && !asked) return reject('Donne `note`, `url`, ou les deux.');
    const url = asked ? webUrl(asked) : null;
    if (asked && !url) return reject('url doit commencer par http:// ou https://.');
    if (excerpt.length < MIN_EXCERPT || excerpt.length > MAX_EXCERPT) return reject(`excerpt doit faire entre ${MIN_EXCERPT} et ${MAX_EXCERPT} caractères.`);
    if (note) {
      const content = notes.get(note);
      if (content === undefined) return reject('Note introuvable. Reprends le chemin donné par search_notes.');
      if (!bare(content).includes(bare(excerpt))) return reject("L'extrait n'est pas dans cette note. Copie-le mot pour mot depuis read_note.");
    }
    const result = createAnchor(blocks, {
      quote: text(p.quote),
      before: typeof p.before === 'string' ? p.before : '',
      after: typeof p.after === 'string' ? p.after : '',
    });
    if (!result.ok) return reject(REASONS[result.reason]);
    const { anchor } = result;
    const twin = [...existing, ...added].find((s) => s.anchor.quote === anchor.quote && (note ? s.note === note : s.url === url));
    if (twin) return reject(twin.removed ? "L'auteur a retiré cette source de cette phrase." : 'Source déjà rattachée à cette phrase.');
    added.push({ id: make.id(), docId, anchor, title, ...(note ? { note } : {}), ...(url ? { url } : {}), excerpt, why, removed: false, createdAt: make.now() });
  });
  return { added, rejected };
}
