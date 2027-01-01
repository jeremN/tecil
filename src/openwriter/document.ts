import type { Article, Block, Cell, Inline, Line, Mark, MarkType } from '../core/article.ts';

/** Un nœud du document de l'éditeur (Tiptap), tel que le rend `doc.toJSON()`. */
export interface EditorNode {
  type: string;
  text?: string;
  attrs?: Record<string, any>;
  marks?: Array<{ type: string; attrs?: Record<string, any> }>;
  content?: EditorNode[];
}

const MARKS = new Set<string>(['bold', 'italic', 'code', 'strike', 'underline', 'highlight', 'subscript', 'superscript', 'link'] satisfies MarkType[]);

function toLine(nodes: EditorNode[] = []): Line {
  return nodes.flatMap((n): Inline[] => {
    if (n.type === 'hardBreak') return [{ type: 'break' }];
    if (n.type === 'footnoteReference') return [{ type: 'note', label: String(n.attrs?.label ?? '') }];
    if (!n.text) return [];
    const marks = (n.marks ?? []).filter((m) => MARKS.has(m.type)).map((m): Mark => (m.type === 'link' ? { type: 'link', href: String(m.attrs?.href ?? '') } : { type: m.type as MarkType }));
    return [{ type: 'text', text: n.text, marks }];
  });
}

const kept = (nodes: EditorNode[] = []) => nodes.filter((n) => n.attrs?.pendingStatus !== 'delete');

function toBlocks(nodes: EditorNode[] | undefined): Block[] {
  return kept(nodes).flatMap((n): Block[] => {
    switch (n.type) {
      case 'paragraph':
        return [{ type: 'paragraph', content: toLine(n.content) }];
      case 'heading':
        return [{ type: 'heading', level: Number(n.attrs?.level ?? 1), content: toLine(n.content) }];
      case 'blockquote':
        return [{ type: 'quote', blocks: toBlocks(n.content) }];
      case 'bulletList':
      case 'orderedList':
      case 'taskList':
        return [{
          type: 'list',
          ordered: n.type === 'orderedList',
          items: kept(n.content).map((i) => ({ checked: i.type === 'taskItem' ? Boolean(i.attrs?.checked) : null, blocks: toBlocks(i.content) })),
        }];
      case 'codeBlock':
        return [{ type: 'code', language: String(n.attrs?.language ?? ''), text: (n.content ?? []).map((t) => t.text ?? '').join('') }];
      case 'horizontalRule':
        return [{ type: 'rule' }];
      case 'image':
        return [{ type: 'image', src: String(n.attrs?.src ?? ''), alt: String(n.attrs?.alt ?? '') }];
      case 'table':
        return [{
          type: 'table',
          rows: kept(n.content).map((row) => (row.content ?? []).map((c): Cell => ({ header: c.type === 'tableHeader', lines: (c.content ?? []).map((p) => toLine(p.content)) }))),
        }];
      case 'footnoteSection':
        return [{ type: 'notes', notes: kept(n.content).map((d) => ({ label: String(d.attrs?.label ?? ''), blocks: toBlocks(d.content) })) }];
      default:
        // Nœud inconnu d'ici : on garde au moins son texte.
        return n.content?.some((c) => c.text) ? [{ type: 'paragraph', content: toLine(n.content) }] : toBlocks(n.content);
    }
  });
}

/** L'éditeur finit toujours par un paragraphe vide, où poser le curseur. Il n'est pas enregistré. */
function withoutTail(blocks: Block[]): Block[] {
  const body = blocks.filter((b) => b.type !== 'notes');
  while (body.length) {
    const last = body.at(-1)!;
    if (last.type !== 'paragraph' || last.content.length) break;
    body.pop();
  }
  return [...body, ...blocks.filter((b) => b.type === 'notes')];
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** Le document de l'éditeur, propositions en attente acceptées, avec les champs du frontmatter que le site connaît. */
export function toArticle(doc: EditorNode, title: string, meta: Record<string, unknown>): Article {
  const date = str(meta.publishedAt);
  return {
    title: title.trim(),
    summary: str(meta.summary),
    description: str(meta.description),
    tags: Array.isArray(meta.tags) ? meta.tags.filter((t): t is string => typeof t === 'string') : [],
    publishedAt: date && !Number.isNaN(Date.parse(date)) ? date : null,
    lang: meta.lang === 'en' ? 'en' : 'fr',
    blocks: withoutTail(toBlocks(doc.content)),
  };
}

export function countPending(node: EditorNode): number {
  return (node.attrs?.pendingStatus ? 1 : 0) + (node.content ?? []).reduce((n, c) => n + countPending(c), 0);
}
