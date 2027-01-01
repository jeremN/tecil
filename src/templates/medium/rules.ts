import { allBlocks, allLines, lineText, mapBlocks, mapLines, type Article, type Block, type Cell, type Inline, type Line, type ListItem } from '../../core/article.ts';
import { count, isLocalLink, type Alert, type Checked } from '../../core/template.ts';
import settings from './template.json';

const text = (value: string, bold = false): Inline => ({ type: 'text', text: value, marks: bold ? [{ type: 'bold' }] : [] });
const superscript = (n: number) => String(n).replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]!);
const joinLines = (lines: Line[]): Line => lines.flatMap((l, i) => (i ? [{ type: 'break' } as const, ...l] : l));

/** Une puce par ligne du tableau : la première cellule en gras, puis « colonne : valeur ». */
function tableToList(rows: Cell[][]): Block[] {
  const [first, ...rest] = rows;
  if (!first) return [];
  const head = first.every((c) => c.header) ? first : null;
  const body = head && rest.length ? rest : rows;
  const items = body.map((row): ListItem => {
    const lines = row.map((cell, i): Line => {
      const value = joinLines(cell.lines);
      if (i === 0) return value.map((v) => (v.type === 'text' && !v.marks.some((m) => m.type === 'bold') ? { ...v, marks: [...v.marks, { type: 'bold' }] } : v));
      const label = head && body !== rows ? lineText(joinLines(head[i]?.lines ?? [])).trim() : '';
      return label ? [text(`${label}\u00A0: `), ...value] : value;
    });
    return { checked: null, blocks: [{ type: 'paragraph', content: joinLines(lines.filter((l) => l.length)) }] };
  });
  return [{ type: 'list', ordered: false, items }];
}

/** Un seul niveau : les sous-items remontent juste après leur parent. */
function flattenItems(items: ListItem[]): ListItem[] {
  return items.flatMap((item) => {
    const own = item.blocks.filter((b) => b.type !== 'list');
    const nested = item.blocks.flatMap((b) => (b.type === 'list' ? b.items : []));
    return [...(own.length ? [{ ...item, blocks: own }] : []), ...nested];
  });
}

export function check(article: Article): Checked {
  const alerts: Alert[] = [];
  const add = (level: Alert['level'], message: string) => void alerts.push({ level, message });
  const before = allBlocks(article.blocks);
  const lines = allLines(article.blocks);

  if (!article.title) add('todo', "L'article n'a pas de titre.");

  let blocks = article.blocks;
  const [opening] = blocks;
  // Medium a son propre champ de titre : le garder dans le texte le doublerait.
  if (opening?.type === 'heading' && opening.level === 1 && lineText(opening.content).trim() === article.title.trim()) blocks = blocks.slice(1);

  const tables = before.filter((b) => b.type === 'table').length;
  if (tables) add('change', `${count(tables, 'tableau converti', 'tableaux convertis')} en liste : Medium n'en a pas. Pour garder la grille, fais-en une image.`);

  const nested = before.filter((b) => b.type === 'list' && b.items.some((i) => i.blocks.some((c) => c.type === 'list'))).length;
  if (nested) add('change', `${count(nested, 'liste imbriquée mise', 'listes imbriquées mises')} à plat : Medium n'a qu'un niveau.`);

  if (before.some((b) => b.type === 'list' && b.items.some((i) => i.checked !== null))) add('change', 'Cases à cocher remplacées par ☐ et ☑.');

  const shown = (level: number) => (level <= 2 ? 2 : 3);
  const levels = new Set(allBlocks(blocks).flatMap((b) => (b.type === 'heading' ? [b.level] : [])));
  if (levels.size > new Set([...levels].map(shown)).size) add('change', `${levels.size} niveaux de titres ramenés à ${settings.limits.headingLevels} : Medium n'en a pas plus.`);

  const lost = lines.filter((l) => l.some((i) => i.type === 'text' && i.marks.some((m) => !settings.limits.marks.includes(m.type)))).length;
  if (lost) add('change', `Mise en forme perdue dans ${count(lost, 'passage', 'passages')} : Medium ne garde que le gras, l'italique, le code et les liens.`);

  const definitions = new Map(before.flatMap((b) => (b.type === 'notes' ? b.notes.map((n) => [n.label, n.blocks] as const) : [])));
  const order: string[] = [];
  const number = (label: string) => (order.includes(label) ? order.indexOf(label) + 1 : order.push(label));

  blocks = mapLines(blocks, (line) =>
    line.map((i): Inline => {
      if (i.type === 'note') return text(superscript(number(i.label)));
      if (i.type === 'text') return { ...i, marks: i.marks.filter((m) => settings.limits.marks.includes(m.type)) };
      return i;
    }),
  );
  blocks = mapBlocks(blocks, (b) => {
    if (b.type === 'notes') return [];
    if (b.type === 'table') return tableToList(b.rows);
    if (b.type === 'heading') return [{ ...b, level: shown(b.level) }];
    if (b.type !== 'list') return [b];
    const items = b.items.map((i): ListItem => {
      if (i.checked === null) return i;
      const box = text(i.checked ? '☑ ' : '☐ ');
      const [head, ...tail] = i.blocks;
      return { checked: null, blocks: head?.type === 'paragraph' ? [{ ...head, content: [box, ...head.content] }, ...tail] : [{ type: 'paragraph', content: [box] }, ...i.blocks] };
    });
    return [{ ...b, items: flattenItems(items) }];
  });
  if (order.length) {
    add('change', `${count(order.length, 'note', 'notes')} de bas de page ${order.length > 1 ? 'regroupées' : 'mise'} en fin d'article : Medium n'a pas de notes, les appels ne sont pas cliquables.`);
    const items = order.map((label): ListItem => ({ checked: null, blocks: definitions.get(label) ?? [{ type: 'paragraph', content: [] }] }));
    blocks = [...blocks, { type: 'rule' }, { type: 'heading', level: 3, content: [text('Notes')] }, { type: 'list', ordered: true, items }];
  }

  const images = before.filter((b) => b.type === 'image').length;
  if (images) add('todo', `${count(images, 'image', 'images')} à ajouter à la main si tu colles l'article : Medium ignore les images collées. La copie marque leur place.`);
  const links = new Set(lines.flatMap((l) => l.flatMap((i) => (i.type === 'text' ? i.marks : []))).flatMap((m) => (m.href && (isLocalLink(m.href) || /^[/#]/.test(m.href)) ? [m.href] : [])));
  if (links.size) add('todo', `${count(links.size, 'lien ne marchera', 'liens ne marcheront')} pas sur Medium : mets l'adresse complète.`);

  return { blocks, alerts };
}
