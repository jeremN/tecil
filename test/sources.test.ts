import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { indexNote, searchNotes, termsOf } from '../src/core/search.ts';
import { reviewSources, type Source } from '../src/core/source.ts';
import { Vault, vaultSettings } from '../src/vault/vault.ts';

describe('recherche', () => {
  const notes = [
    { path: 'a/Évaluer un agent.md', text: '---\ntags: [x]\n---\nLes agents dérivent.\n\nVoir https://x.fr/1.' },
    { path: 'b/Divers.md', text: 'Un agent immobilier.' },
    { path: 'c/Aide.md', text: 'De l’aide.' },
  ].map(indexNote);
  const paths = (q: string) => searchNotes(notes, q, 8).map((h) => h.path);

  it('ignore accents, pluriels et mots vides', () => {
    expect(termsOf('Les évaluations de l’agent')).toEqual(['evaluation', 'agent']);
    expect(paths('evaluer les agents')).toEqual(['a/Évaluer un agent.md', 'b/Divers.md']);
  });
  it('demande le mot entier quand il est court, et rien pour une recherche vide', () => {
    expect(paths('ai')).toEqual([]);
    expect(paths('de la')).toEqual([]);
  });
  it('rend les lignes utiles et les adresses', () => {
    expect(searchNotes(notes, 'dérive', 1)[0]).toMatchObject({ excerpts: ['Les agents dérivent.'], urls: ['https://x.fr/1'] });
  });
});

describe('reviewSources', () => {
  const make = { id: () => 'id', now: () => '2026-12-31T00:00:00Z' };
  const notes = new Map([['n.md', '> Le **coût** des [agents](https://x.fr) a\n> doublé en un an.']]);
  const run = (items: unknown[], existing: Source[] = []) => reviewSources('abcd1234', ['Un agent fiable coûte cher.'], existing, items, notes, make);
  const good = { quote: 'coûte cher', title: 'N', note: 'n.md', excerpt: 'Le coût des agents a doublé en un an.', why: 'Donne l’ordre de grandeur.' };

  it('retrouve l’extrait malgré la mise en forme de la note', () => {
    expect(run([good]).added).toHaveLength(1);
  });
  it('refuse un extrait inventé, une note inconnue, une adresse douteuse, une source sans origine', () => {
    const { added, rejected } = run([{ ...good, excerpt: 'Le coût des agents a triplé.' }, { ...good, note: 'z.md' }, { ...good, url: 'file:///etc/passwd' }, { ...good, note: '' }, { ...good, excerpt: 'coût' }, null]);
    expect(added).toHaveLength(0);
    expect(rejected).toHaveLength(6);
  });
  it('ne remet pas une source retirée', () => {
    const [first] = run([good, good]).added;
    expect(run([good], [{ ...first!, removed: true }]).rejected[0]!.reason).toMatch(/retiré/);
  });
});

describe('vault', () => {
  const root = mkdtempSync(join(tmpdir(), 'vault-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, text] of Object.entries({ 'a/n.md': 'agent', '2-Areas/p.md': 'agent', '.obsidian/x.md': 'agent', 'secret.txt': 'agent' })) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  symlinkSync(join(root, 'secret.txt'), join(root, 'lien.md'));

  it('ne montre que les notes permises', async () => {
    const vault = new Vault(() => vaultSettings(root, '2-areas/'));
    expect(await vault.paths()).toEqual(['a/n.md']);
    expect(await vault.read('a/n.md')).toBe('agent');
    for (const path of ['2-Areas/p.md', '../a/n.md', 'a/../2-Areas/p.md', 'lien.md', 'secret.txt']) expect(await vault.read(path)).toBeNull();
  });
  it('relit une note modifiée', async () => {
    const vault = new Vault(() => vaultSettings(root, ''));
    expect(await vault.search('nouveauté', 5)).toEqual([]);
    writeFileSync(join(root, 'a/n.md'), 'agent, nouveauté');
    expect(await vault.search('nouveauté', 5)).toHaveLength(1);
  });
  it('garde les dossiers exclus quand le réglage est vide', () => {
    expect(vaultSettings('', '')).toEqual({ root: join(homedir(), 'Documents/Second-Brain'), excluded: ['2-Areas'] });
    expect(vaultSettings('~/n', 'Aucun')).toEqual({ root: join(homedir(), 'n'), excluded: [] });
  });
});
