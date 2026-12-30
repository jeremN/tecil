import { wordCount, type Article, type Block, type Cell, type Inline, type Line, type Mark, type MarkType } from './article.ts';

const escape = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Le texte vient d'un brouillon : seuls les schémas connus sont gardés. */
const safeUrl = (url: string): string => (/^\s*(?!https?:|mailto:|data:image\/)[a-z][\w+.-]*:/i.test(url) ? '#' : escape(url));

const TAGS: Record<Exclude<MarkType, 'link'>, string> = {
  bold: 'strong', italic: 'em', code: 'code', strike: 'del', underline: 'u', highlight: 'mark', subscript: 'sub', superscript: 'sup',
};
/** Du plus extérieur au plus intérieur, pour qu'un lien ne soit pas coupé par un mot en gras. */
const ORDER: MarkType[] = ['link', 'bold', 'italic', 'strike', 'underline', 'highlight', 'subscript', 'superscript', 'code'];
const same = (a: Mark, b: Mark) => a.type === b.type && a.href === b.href;
const openTag = (m: Mark) => (m.type === 'link' ? `<a href="${safeUrl(m.href ?? '')}" target="_blank" rel="noopener noreferrer">` : `<${TAGS[m.type]}>`);
const closeTag = (m: Mark) => (m.type === 'link' ? '</a>' : `</${TAGS[m.type]}>`);

function lineHtml(line: Line): string {
  let html = '';
  let open: Mark[] = [];
  const goTo = (marks: Mark[]) => {
    let keep = 0;
    while (keep < open.length && keep < marks.length && same(open[keep]!, marks[keep]!)) keep++;
    for (const m of open.slice(keep).reverse()) html += closeTag(m);
    for (const m of marks.slice(keep)) html += openTag(m);
    open = marks;
  };
  const marksOf = (i: Inline) => (i.type === 'text' ? [...i.marks].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type)) : []);
  for (const inline of line) {
    goTo(marksOf(inline));
    if (inline.type === 'text') html += escape(inline.text);
    else if (inline.type === 'break') html += '<br>';
    else html += `<sup class="note">${escape(inline.label)}</sup>`;
  }
  goTo([]);
  return html;
}

export interface HtmlOptions {
  /** Remplace chaque image par son texte alternatif, pour les éditeurs qui refusent les images collées. */
  imagesAsText?: boolean;
}

function cellHtml(cell: Cell): string {
  const tag = cell.header ? 'th' : 'td';
  return `<${tag}>${cell.lines.map(lineHtml).join('<br>')}</${tag}>`;
}

/** Comme en Markdown, un item d'un seul paragraphe s'écrit sans <p>. */
function itemHtml(blocks: readonly Block[], options: HtmlOptions): string {
  const loose = blocks.filter((b) => b.type !== 'list').length > 1;
  return blocks.map((b) => (b.type === 'paragraph' && !loose ? lineHtml(b.content) : blockHtml(b, options))).join('');
}

function blockHtml(b: Block, options: HtmlOptions): string {
  switch (b.type) {
    case 'paragraph':
      return `<p>${lineHtml(b.content)}</p>`;
    case 'heading':
      return `<h${b.level}>${lineHtml(b.content)}</h${b.level}>`;
    case 'quote':
      return `<blockquote>${blocksHtml(b.blocks, options)}</blockquote>`;
    case 'list': {
      const tag = b.ordered ? 'ol' : 'ul';
      const items = b.items.map((i) => {
        const box = i.checked === null ? '' : `<input type="checkbox" disabled${i.checked ? ' checked' : ''}> `;
        return `<li${box ? ' class="task"' : ''}>${box}${itemHtml(i.blocks, options)}</li>`;
      });
      return `<${tag}>${items.join('')}</${tag}>`;
    }
    case 'code':
      return `<pre${b.language ? ` data-language="${escape(b.language)}"` : ''}><code>${escape(b.text)}</code></pre>`;
    case 'rule':
      return '<hr>';
    case 'image':
      return options.imagesAsText ? `<p>[Image : ${escape(b.alt || 'sans description')}]</p>` : `<p><img src="${safeUrl(b.src)}" alt="${escape(b.alt)}"></p>`;
    case 'table': {
      const [first, ...rest] = b.rows;
      const row = (cells: Cell[]) => `<tr>${cells.map(cellHtml).join('')}</tr>`;
      const head = first?.every((c) => c.header) ? first : null;
      return `<table>${head ? `<thead>${row(head)}</thead>` : ''}<tbody>${(head ? rest : b.rows).map(row).join('')}</tbody></table>`;
    }
    case 'notes':
      return `<section class="notes"><ol>${b.notes.map((n) => `<li>${itemHtml(n.blocks, options)}</li>`).join('')}</ol></section>`;
  }
}

export const blocksHtml = (blocks: readonly Block[], options: HtmlOptions = {}): string => blocks.map((b) => blockHtml(b, options)).join('');

/** La page complète : en-tête, puis corps. Le CSS du template décide de ce qui se voit et dans quel ordre. */
export function pageHtml(article: Article, blocks: readonly Block[], wordsPerMinute: number, now: Date): string {
  const fr = article.lang === 'fr';
  const date = (article.publishedAt ? new Date(article.publishedAt) : now).toLocaleDateString(fr ? 'fr-FR' : 'en-US', {
    year: 'numeric', month: fr ? 'long' : 'short', day: 'numeric',
  });
  const minutes = Math.max(1, Math.round(wordCount(article.blocks) / wordsPerMinute));
  return `<div class="page" lang="${article.lang}"><header>
<p class="meta"><span class="date">${escape(date)}</span>${article.tags.length ? `<span class="tags">${escape(article.tags.join(' / '))}</span>` : ''}</p>
<h1><span>${escape(article.title || 'Sans titre')}</span></h1>
${article.summary ? `<p class="summary">${escape(article.summary)}</p>` : ''}
<p class="reading">${minutes} ${fr ? 'min de lecture' : 'min read'}</p>
</header><article><div class="body">${blocksHtml(blocks)}</div></article></div>`;
}
