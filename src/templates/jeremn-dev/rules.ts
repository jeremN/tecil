import { allBlocks, allLines, hasMark, lineText, mapLines, type Article, type Line, type MarkType } from '../../core/article.ts';
import { count, isLocalImage, isLocalLink, type Alert, type Checked } from '../../core/template.ts';
import settings from './template.json';

/** Notations Markdown que le site ne connaît pas : il affiche les signes tels quels. */
const LITERAL: Partial<Record<MarkType, string>> = { underline: '++', highlight: '==', superscript: '^' };

/** Astro arrondit guillemets et apostrophes, et remplace `...` et `--`, partout sauf dans le code. */
function curl(line: Line): Line {
  let before = ' ';
  return line.map((i) => {
    if (i.type !== 'text') {
      before = ' ';
      return i;
    }
    let text = i.text;
    if (!hasMark(i, 'code')) {
      text = text.replace(/\.{3}/g, '…').replace(/--/g, '—').replace(/['"]/g, (quote, at: number, all: string) => {
        const opens = /[\s([{«—]/.test(at ? all[at - 1]! : before);
        return quote === '"' ? (opens ? '“' : '”') : opens ? '‘' : '’';
      });
    }
    before = i.text.at(-1) ?? before;
    return { ...i, text };
  });
}

function asPublished(line: Line): Line {
  let out = line;
  for (const [type, sign] of Object.entries(LITERAL) as Array<[MarkType, string]>) {
    if (!out.some((i) => hasMark(i, type))) continue;
    const next: Line = [];
    let inside = false;
    const toggle = (now: boolean) => {
      if (now !== inside) next.push({ type: 'text', text: sign, marks: [] });
      inside = now;
    };
    for (const inline of out) {
      toggle(hasMark(inline, type));
      next.push(inline.type === 'text' ? { ...inline, marks: inline.marks.filter((m) => m.type !== type) } : inline);
    }
    toggle(false);
    out = next;
  }
  // Un seul tilde (`H~2~O`) vaut un texte barré en GFM.
  return curl(out).map((i) => (i.type === 'text' ? { ...i, marks: i.marks.map((m) => (m.type === 'subscript' ? { type: 'strike' as const } : m)) } : i));
}

/** Les articles du site sont des fichiers MDX, construits par Astro : voir src/content.config.ts et astro.config.mjs du site. */
export function check(article: Article): Checked {
  const alerts: Alert[] = [];
  const add = (level: Alert['level'], message: string) => void alerts.push({ level, message });
  const blocks = allBlocks(article.blocks);
  const lines = allLines(article.blocks);
  const { descriptionMin, descriptionMax } = settings.limits;

  if (!article.title) add('block', "L'article n'a pas de titre : le site le refusera.");
  const length = article.description.length;
  if (length && (length < descriptionMin || length > descriptionMax))
    add('block', `La description fait ${length} caractères : le site en veut entre ${descriptionMin} et ${descriptionMax}.`);

  const braces = lines.filter((l) => l.some((i) => i.type === 'text' && !hasMark(i, 'code') && i.text.includes('{')));
  if (braces.length)
    add('block', `Accolade « { » hors code dans ${count(braces.length, 'passage', 'passages')} : MDX la lit comme du JavaScript. Mets-la en code, ou écris « \\{ » dans le fichier.`);
  const imports = article.blocks.filter((b) => b.type === 'paragraph' && b.content[0]?.type === 'text' && !b.content[0].marks.length && /^(import|export)\s/.test(lineText(b.content)));
  if (imports.length) add('block', `${count(imports.length, 'paragraphe commence', 'paragraphes commencent')} par « import » ou « export » : MDX y voit du code. Change le premier mot.`);
  const empty = article.blocks.filter((b) => b.type === 'paragraph' && !b.content.length);
  if (empty.length) add('block', `${count(empty.length, 'paragraphe vide', 'paragraphes vides')} : enregistrés en commentaire HTML, que MDX refuse. Supprime-les.`);
  const tall = blocks.filter((b) => b.type === 'table' && b.rows.some((r) => r.some((c) => c.lines.length > 1)));
  if (tall.length) add('block', `${count(tall.length, 'tableau a', 'tableaux ont')} une cellule de plusieurs paragraphes : la balise <br> enregistrée fait échouer MDX.`);

  const h1 = blocks.filter((b) => b.type === 'heading' && b.level === 1);
  if (h1.length) add('change', `${count(h1.length, 'titre', 'titres')} de niveau 1 dans le texte : la page affiche déjà le titre de l'article. Passe au niveau 2.`);
  const odd = lines.filter((l) => l.some((i) => (Object.keys(LITERAL) as MarkType[]).some((t) => hasMark(i, t))));
  if (odd.length) add('change', `Souligné, surligné ou exposant dans ${count(odd.length, 'passage', 'passages')} : le site affichera les signes ++, == ou ^.`);
  if (lines.some((l) => l.some((i) => hasMark(i, 'subscript')))) add('change', 'Texte en indice : le site l’affichera barré.');

  const images = blocks.filter((b) => b.type === 'image' && isLocalImage(b.src));
  if (images.length) add('todo', `${count(images.length, 'image locale à copier', 'images locales à copier')} dans le dépôt du site.`);
  const links = new Set(lines.flatMap((l) => l.flatMap((i) => (i.type === 'text' ? i.marks : []))).flatMap((m) => (m.href && isLocalLink(m.href) ? [m.href] : [])));
  if (links.size) add('todo', `${count(links.size, 'lien ne marche', 'liens ne marchent')} que dans l'éditeur : mets l'adresse publique.`);

  return { blocks: mapLines(article.blocks, asPublished), alerts };
}
