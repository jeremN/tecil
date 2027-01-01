import { describe, expect, it } from 'vitest';
import type { Article, Block, Line, MarkType } from '../src/core/article.ts';
import { blocksHtml, pageHtml } from '../src/core/html.ts';
import { countPending, toArticle } from '../src/openwriter/document.ts';
import { check as medium } from '../src/templates/medium/rules.ts';
import { check as site } from '../src/templates/jeremn-dev/rules.ts';

const t = (text: string, ...marks: MarkType[]): Line => [{ type: 'text', text, marks: marks.map((type) => ({ type })) }];
const link = (href: string): Line => [{ type: 'text', text: 'lien', marks: [{ type: 'link', href }] }];
const p = (content: Line): Block => ({ type: 'paragraph', content });
const h = (level: number, text: string): Block => ({ type: 'heading', level, content: t(text) });
const ul = (...items: Block[][]): Block => ({ type: 'list', ordered: false, items: items.map((blocks) => ({ checked: null, blocks })) });
const article = (blocks: Block[], extra: Partial<Article> = {}): Article => ({
  title: 'Titre', summary: '', description: '', tags: [], publishedAt: null, lang: 'fr', blocks, ...extra,
});
const levels = (r: { alerts: Array<{ level: string }> }) => r.alerts.map((a) => a.level);

describe('Medium', () => {
  const html = (blocks: Block[]) => blocksHtml(medium(article(blocks)).blocks);

  it('laisse passer sans alerte ce que Medium accepte', () => {
    const blocks = [h(2, 'Un'), p([...t('gras', 'bold'), ...t(' et '), ...link('https://a.fr')]), ul([p(t('item'))]), { type: 'code', language: 'ts', text: 'x' } as Block];
    expect(medium(article(blocks))).toEqual({ blocks, alerts: [] });
  });
  it('convertit un tableau en liste, avec le nom des colonnes', () => {
    const cell = (text: string, header = false) => ({ header, lines: [t(text)] });
    const table: Block = { type: 'table', rows: [[cell('Outil', true), cell('Prix', true)], [cell('Tecil'), cell('0 €')]] };
    expect(html([table])).toBe('<ul><li><strong>Tecil</strong><br>Prix\u00A0: 0 €</li></ul>');
    expect(levels(medium(article([table])))).toEqual(['change']);
  });
  it("garde le contenu d'un tableau réduit à son en-tête", () => {
    expect(html([{ type: 'table', rows: [[{ header: true, lines: [t('Seul')] }, { header: true, lines: [t('ici')] }]] }])).toContain('ici');
  });
  it("met à plat les listes imbriquées, dans l'ordre", () => {
    expect(html([ul([p(t('a')), ul([p(t('b')), ul([p(t('c'))])])], [p(t('d'))])])).toBe('<ul><li>a</li><li>b</li><li>c</li><li>d</li></ul>');
  });
  it("numérote les notes dans l'ordre des appels et les regroupe à la fin", () => {
    const blocks: Block[] = [
      p([...t('Un'), { type: 'note', label: 'z' }, ...t(' deux'), { type: 'note', label: 'a' }]),
      { type: 'notes', notes: [{ label: 'a', blocks: [p(t('note a'))] }, { label: 'z', blocks: [p(t('note z'))] }] },
    ];
    expect(html(blocks)).toBe('<p>Un¹ deux²</p><hr><h3>Notes</h3><ol><li>note z</li><li>note a</li></ol>');
  });
  it('retire les mises en forme absentes et ne double pas le titre', () => {
    const r = medium(article([h(1, 'Titre'), p([...t('vu', 'strike', 'bold')])]));
    expect(blocksHtml(r.blocks)).toBe('<p><strong>vu</strong></p>');
    expect(levels(r)).toEqual(['change']);
  });
});

describe('jeremn.dev', () => {
  const messages = (blocks: Block[], extra = {}) => site(article(blocks, extra)).alerts.map((a) => `${a.level} ${a.message}`).join('\n');

  it('laisse passer un article ordinaire, tableau et sous-liste compris', () => {
    const blocks: Block[] = [p(t('Importer, sans souci }')), h(2, 'Un'), ul([p(t('a')), ul([p(t('b'))])]), p(t('{a}', 'code')), { type: 'code', language: 'ts', text: 'import {a}' }];
    expect(site(article(blocks))).toEqual({ blocks, alerts: [] });
  });
  it('bloque ce qui fait échouer MDX ou le schéma du site', () => {
    expect(messages([p(t('un {mot}'))])).toMatch(/^block Accolade/);
    expect(messages([p(t('import les choses'))])).toMatch(/^block 1 paragraphe commence/);
    expect(messages([p([]), p(t('fin'))])).toMatch(/^block 1 paragraphe vide/);
    expect(messages([], { description: 'trop court' })).toMatch(/^block La description fait 10/);
    expect(messages([], { title: '' })).toMatch(/^block L'article n'a pas de titre/);
  });
  it('montre les signes que le site affichera tels quels', () => {
    const r = site(article([p([...t('a '), ...t('b', 'highlight'), ...t('c', 'highlight', 'bold'), ...t('2', 'subscript')])]));
    expect(blocksHtml(r.blocks)).toBe('<p>a ==b<strong>c</strong>==<del>2</del></p>');
  });
  it("arrondit guillemets et apostrophes comme Astro, sauf dans le code", () => {
    const r = site(article([p([...t(`l'agent dit "oui`), ...t('"', 'bold'), ...t("... 'a'", 'code')])]));
    expect(blocksHtml(r.blocks)).toBe("<p>l’agent dit “oui<strong>”</strong><code>... 'a'</code></p>");
  });
  it('signale images locales et liens internes, une fois par lien', () => {
    const r = site(article([{ type: 'image', src: '/_images/a.png', alt: '' }, p(link('doc:abc')), p(link('doc:abc')), p(link('/blog/x'))]));
    expect(r.alerts.map((a) => a.message)).toEqual([expect.stringMatching(/^1 image locale/), expect.stringMatching(/^1 lien ne marche /)]);
  });
});

describe('HTML', () => {
  it('neutralise le HTML et les liens dangereux du brouillon', () => {
    const html = pageHtml(article([p(t('<script>')), p(link('javascript:alert(1)')), p(link('" onclick="x'))], { title: '<img>' }), [p(t('<script>')), p(link('javascript:alert(1)')), p(link('" onclick="x'))], 200, new Date());
    expect(html).not.toMatch(/<script|<img|javascript:|" onclick="x"/);
  });
  it('remplace les images par leur description à la copie', () => {
    expect(blocksHtml([{ type: 'image', src: 'a.png', alt: 'Schéma' }], { imagesAsText: true })).toBe('<p>[Image : Schéma]</p>');
  });
});

describe('document de l’éditeur', () => {
  it('accepte les propositions en attente et garde le texte des nœuds inconnus', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'paragraph', attrs: { pendingStatus: 'delete' }, content: [{ type: 'text', text: 'parti' }] },
        { type: 'paragraph', attrs: { pendingStatus: 'rewrite' }, content: [{ type: 'text', text: 'resté' }] },
        { type: 'encart', content: [{ type: 'text', text: 'inconnu' }] },
        { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'fait' }] }] }] },
        { type: 'footnoteSection', content: [] },
        { type: 'paragraph' },
      ],
    };
    const a = toArticle(doc, ' T ', { publishedAt: 'pas une date', tags: ['x', 3] });
    expect(a).toMatchObject({ title: 'T', publishedAt: null, tags: ['x'], lang: 'fr' });
    expect(blocksHtml(a.blocks)).toBe('<p>resté</p><p>inconnu</p><ul><li class="task"><input type="checkbox" disabled checked> fait</li></ul><section class="notes"><ol></ol></section>');
    expect(countPending(doc)).toBe(2);
  });
});
