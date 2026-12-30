/** Un article, indépendant de l'éditeur : c'est ce que reçoivent les templates d'aperçu. */

export type MarkType = 'bold' | 'italic' | 'code' | 'strike' | 'underline' | 'highlight' | 'subscript' | 'superscript' | 'link';
export interface Mark {
  type: MarkType;
  href?: string;
}

export type Inline = { type: 'text'; text: string; marks: Mark[] } | { type: 'break' } | { type: 'note'; label: string };
export type Line = Inline[];

export interface ListItem {
  /** null pour une puce ordinaire, sinon l'état de la case à cocher. */
  checked: boolean | null;
  blocks: Block[];
}
export interface Cell {
  header: boolean;
  /** Un élément par paragraphe de la cellule. */
  lines: Line[];
}

export type Block =
  | { type: 'paragraph'; content: Line }
  | { type: 'heading'; level: number; content: Line }
  | { type: 'quote'; blocks: Block[] }
  | { type: 'list'; ordered: boolean; items: ListItem[] }
  | { type: 'code'; language: string; text: string }
  | { type: 'rule' }
  | { type: 'image'; src: string; alt: string }
  | { type: 'table'; rows: Cell[][] }
  | { type: 'notes'; notes: Array<{ label: string; blocks: Block[] }> };

export interface Article {
  title: string;
  summary: string;
  description: string;
  tags: string[];
  /** Date de publication (ISO), ou null si l'article n'en a pas encore. */
  publishedAt: string | null;
  lang: 'fr' | 'en';
  blocks: Block[];
}

/** Applique `change` à chaque bloc, en commençant par les plus imbriqués. Un bloc peut en donner plusieurs, ou aucun. */
export function mapBlocks(blocks: readonly Block[], change: (block: Block) => Block[]): Block[] {
  const inside = (b: Block): Block => {
    if (b.type === 'quote') return { ...b, blocks: mapBlocks(b.blocks, change) };
    if (b.type === 'list') return { ...b, items: b.items.map((i) => ({ ...i, blocks: mapBlocks(i.blocks, change) })) };
    if (b.type === 'notes') return { ...b, notes: b.notes.map((n) => ({ ...n, blocks: mapBlocks(n.blocks, change) })) };
    return b;
  };
  return blocks.flatMap((b) => change(inside(b)));
}

/** Applique `change` à chaque ligne de texte de l'article, cellules et notes comprises. */
export function mapLines(blocks: readonly Block[], change: (line: Line) => Line): Block[] {
  return mapBlocks(blocks, (b) => {
    if (b.type === 'paragraph' || b.type === 'heading') return [{ ...b, content: change(b.content) }];
    if (b.type === 'table') return [{ ...b, rows: b.rows.map((row) => row.map((c) => ({ ...c, lines: c.lines.map(change) }))) }];
    return [b];
  });
}

export function allBlocks(blocks: readonly Block[]): Block[] {
  const found: Block[] = [];
  mapBlocks(blocks, (b) => (found.push(b), [b]));
  return found;
}

export function allLines(blocks: readonly Block[]): Line[] {
  const found: Line[] = [];
  mapLines(blocks, (l) => (found.push(l), l));
  return found;
}

export const lineText = (line: Line): string => line.map((i) => (i.type === 'text' ? i.text : i.type === 'break' ? '\n' : '')).join('');

export const hasMark = (inline: Inline, type: MarkType): boolean => inline.type === 'text' && inline.marks.some((m) => m.type === type);

export function wordCount(blocks: readonly Block[]): number {
  const texts = allLines(blocks).map(lineText);
  for (const b of allBlocks(blocks)) if (b.type === 'code') texts.push(b.text);
  return texts.join(' ').split(/\s+/).filter(Boolean).length;
}
