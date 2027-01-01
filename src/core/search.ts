/** Recherche par mots dans des notes Markdown : sans accents ni pluriels, les notes qui réunissent le plus de mots d'abord. */

export interface Note {
  /** Chemin relatif au dossier de notes. */
  path: string;
  text: string;
}

/** Une note préparée pour la recherche : à garder tant que son texte ne change pas. */
export interface IndexedNote extends Note {
  title: string;
  titleWords: string;
  words: string;
}

export interface Hit {
  path: string;
  title: string;
  /** Les lignes qui répondent le mieux à la recherche. */
  excerpts: string[];
  /** Les premières adresses web de la note : souvent la source d'origine. */
  urls: string[];
}

const EXCERPTS = 2;
const EXCERPT_LENGTH = 300;
const URLS = 3;
/** Part des mots cherchés qu'une note doit contenir. */
const MIN_COVERAGE = 0.4;
/** En dessous, « ia » trouverait « iago » : le mot doit être entier. */
const MIN_PREFIX = 4;

const STOP = new Set(
  ('au aux avec ce ces cet cette comme dans de des du elle elles en est et eux il ils je la le les leur leurs lui ma mais mes moi mon ne nos notre nous on ou par pas plus pour que qui sa se ses son sont sur ta te tes toi ton tu un une vos votre vous ' +
    'an and are as at be by for from has have how in is it its of on or that the their this to was were what when which who why will with').split(' '),
);

const wordsOf = (text: string): string[] =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];

const spaced = (words: string[]): string => ` ${words.join('  ')} `;

const stem = (word: string): string => (word.length > 3 ? word.replace(/[sx]$/, '') : word);

export function termsOf(query: string): string[] {
  const terms = wordsOf(query).filter((w) => w.length > 1 && !STOP.has(w));
  return [...new Set(terms.map(stem))];
}

const count = (words: string, term: string): number => words.split(term.length < MIN_PREFIX ? ` ${term} ` : ` ${term}`).length - 1;

/** Le corps de la note, sans son frontmatter. */
const bodyOf = (text: string): string => text.replace(/^---\r?\n[^]*?\n---\r?\n/, '');

export function indexNote(note: Note): IndexedNote {
  const title = note.path.split('/').at(-1)!.replace(/\.md$/i, '');
  return { ...note, title, titleWords: spaced(wordsOf(title)), words: spaced(wordsOf(note.text)) };
}

function excerptsOf(text: string, terms: string[]): string[] {
  return bodyOf(text)
    .split('\n')
    .map((raw) => {
      const line = raw.trim();
      const words = spaced(wordsOf(line));
      return { line, score: terms.filter((t) => count(words, t)).length };
    })
    .filter((l) => l.score)
    .sort((a, b) => b.score - a.score)
    .slice(0, EXCERPTS)
    .map(({ line }) => (line.length > EXCERPT_LENGTH ? `${line.slice(0, EXCERPT_LENGTH)}…` : line));
}

const urlsOf = (text: string): string[] => [...new Set(text.match(/https?:\/\/[^\s<>"')\]]*[^\s<>"')\].,;:]/g) ?? [])].slice(0, URLS);

export function searchNotes(notes: readonly IndexedNote[], query: string, limit: number): Hit[] {
  const terms = termsOf(query);
  if (!terms.length) return [];
  const counted = notes.map((note) => ({ note, body: terms.map((t) => count(note.words, t)), title: terms.map((t) => count(note.titleWords, t)) }));
  // Un mot présent partout ne distingue aucune note.
  const weights = terms.map((_, i) => Math.log(1 + notes.length / (1 + counted.filter((c) => c.body[i] || c.title[i]).length)));
  return counted
    .map(({ note, body, title }) => {
      const coverage = terms.filter((_, i) => body[i] || title[i]).length / terms.length;
      const score = terms.reduce((sum, _, i) => sum + weights[i]! * (Math.sqrt(Math.min(body[i]!, 9)) + (title[i] ? 3 : 0)), 0);
      return { note, coverage, score: score * coverage };
    })
    .filter((s) => s.coverage >= MIN_COVERAGE)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ note }) => ({ path: note.path, title: note.title, excerpts: excerptsOf(note.text, terms), urls: urlsOf(note.text) }));
}
