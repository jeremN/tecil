import { describe, expect, it } from 'vitest';
import { createAnchor, fold, locate } from '../src/core/anchor.ts';

const doc = [
  'Pourquoi tester ses agents',
  "Un agent qui passe ses tests n'est pas forcément un agent fiable. Les tests vérifient un résultat.",
  "On oublie souvent le coût. Les tests vérifient un résultat, pas la façon d'y arriver.",
];

function anchorOf(quote: string, extra = {}, blocks = doc) {
  const r = createAnchor(blocks, { quote, ...extra });
  if (!r.ok) throw new Error(r.reason);
  return r.anchor;
}
const textAt = (blocks: string[], l: ReturnType<typeof locate>) => l && blocks[l.block]!.slice(l.from, l.to);

describe('createAnchor', () => {
  it('garde la citation et son contexte', () => {
    expect(anchorOf('pas forcément un agent fiable')).toEqual({
      quote: 'pas forcément un agent fiable',
      before: "Un agent qui passe ses tests n'est ",
      after: '. Les tests vérifient un résultat.',
    });
  });
  it('refuse un passage absent', () => {
    expect(createAnchor(doc, { quote: 'jamais écrit' })).toEqual({ ok: false, reason: 'absent' });
  });
  it('refuse une citation vide', () => {
    expect(createAnchor(doc, { quote: '  ' })).toEqual({ ok: false, reason: 'absent' });
  });
  it('refuse un passage présent deux fois, sauf si le contexte tranche', () => {
    const quote = 'Les tests vérifient un résultat';
    expect(createAnchor(doc, { quote })).toEqual({ ok: false, reason: 'ambiguous' });
    const a = anchorOf(quote, { before: 'oublie souvent le coût. ' });
    expect(locate(doc, a)?.block).toBe(2);
  });
  it('accepte les apostrophes et espaces typographiques, et garde le texte du document', () => {
    const typo = ['C’est vrai : l’agent « devine » souvent.'.replace(' :', '\u00A0:')];
    expect(anchorOf("C'est vrai : l'agent", {}, typo).quote).toBe('C’est vrai\u00A0: l’agent');
  });
});

describe('locate', () => {
  const anchor = anchorOf("On oublie souvent le coût");

  it('suit le passage quand du texte est ajouté avant', () => {
    const edited = ['Nouvelle intro.', ...doc.slice(0, 2), 'Autre chose. ' + doc[2]];
    const l = locate(edited, anchor);
    expect(l).toMatchObject({ block: 3, exact: true });
    expect(textAt(edited, l)).toBe('On oublie souvent le coût');
  });
  it('suit le passage quand il est légèrement retouché', () => {
    const edited = [doc[0]!, doc[1]!, doc[2]!.replace('oublie souvent', 'oublie trop souvent')];
    const l = locate(edited, anchor);
    expect(l?.exact).toBe(false);
    expect(textAt(edited, l)).toBe('On oublie trop souvent le coût');
  });
  it('lâche le passage quand il est réécrit ou supprimé', () => {
    expect(locate([doc[0]!, doc[1]!, 'Le prix reste le grand absent des discussions.'], anchor)).toBeNull();
    expect(locate(doc.slice(0, 2), anchor)).toBeNull();
    expect(locate([], anchor)).toBeNull();
  });
  it('ne rapproche pas un passage très court', () => {
    expect(locate(['Le rôle'], { quote: 'Le coût', before: '', after: '' })).toBeNull();
  });
  it('choisit la bonne occurrence quand un doublon apparaît ensuite', () => {
    const a = anchorOf('un agent fiable');
    const edited = ['Il faut un agent fiable, vraiment.', ...doc];
    expect(locate(edited, a)?.block).toBe(2);
  });
});

it('fold conserve la longueur, donc les positions', () => {
  const s = '« L’IA » — “oui”\u00A0: non\u202F!\n';
  expect(fold(s)).toHaveLength(s.length);
});
