import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { indexNote, searchNotes, type Hit, type IndexedNote } from '../core/search.ts';

export interface VaultSettings {
  root: string;
  /** Dossiers que l'agent ne voit pas, relatifs à la racine. */
  excluded: string[];
}

const DEFAULT_ROOT = '~/Documents/Second-Brain';
/** Les domaines de vie suivis : trop personnels pour un agent qui va aussi sur le web. */
const DEFAULT_EXCLUDED = '2-Areas';
const NONE = 'aucun';
/** Au-delà, ce n'est plus une note. */
const MAX_BYTES = 1_000_000;

/** Un champ vide vaut le réglage par défaut : le vider par mégarde n'ouvre pas les dossiers exclus. */
export function vaultSettings(root: string | undefined, excluded: string | undefined): VaultSettings {
  const asked = excluded?.trim() || DEFAULT_EXCLUDED;
  return {
    root: resolve((root?.trim() || DEFAULT_ROOT).replace(/^~(?=\/|$)/, homedir())),
    excluded: asked.toLowerCase() === NONE ? [] : asked.split(',').map((f) => f.trim().replace(/^\/+|\/+$/g, '')).filter(Boolean),
  };
}

/** Un dossier de notes Markdown (un vault Obsidian), en lecture seule. */
export class Vault {
  private readonly cache = new Map<string, { stamp: string; note: IndexedNote }>();

  constructor(private readonly settings: () => VaultSettings) {}

  async paths(): Promise<string[]> {
    const { root, excluded } = this.settings();
    // macOS ne distingue pas la casse des noms de dossier.
    const hidden = new Set(excluded.map((f) => f.normalize('NFC').toLowerCase()));
    const found: string[] = [];
    // Les liens symboliques ne sont ni des dossiers ni des fichiers ici : rien ne fait sortir du vault.
    const walk = async (folder: string): Promise<void> => {
      for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
        const path = folder ? `${folder}/${entry.name}` : entry.name;
        if (entry.name.startsWith('.') || hidden.has(path.normalize('NFC').toLowerCase())) continue;
        if (entry.isDirectory()) await walk(path);
        else if (entry.isFile() && /\.md$/i.test(entry.name)) found.push(path);
      }
    };
    try {
      await walk('');
    } catch (err) {
      const { code } = err as NodeJS.ErrnoException;
      if (code === 'ENOENT' || code === 'ENOTDIR') throw new Error(`Second brain introuvable : ${root}. Indique son dossier dans Settings > Plugins > Tecil.`);
      if (code === 'EPERM' || code === 'EACCES') throw new Error(`Accès refusé à ${root}. Sur Mac, autorise ton terminal dans Réglages > Confidentialité et sécurité > Fichiers et dossiers.`);
      throw err;
    }
    return found;
  }

  private async load(path: string): Promise<IndexedNote | null> {
    const file = join(this.settings().root, path);
    try {
      const { mtimeMs, size } = await stat(file);
      if (size > MAX_BYTES) return null;
      const stamp = `${mtimeMs}:${size}`;
      const known = this.cache.get(file);
      if (known?.stamp === stamp) return known.note;
      const note = indexNote({ path, text: await readFile(file, 'utf8') });
      this.cache.set(file, { stamp, note });
      return note;
    } catch {
      return null; // supprimée ou déplacée entre-temps
    }
  }

  async search(query: string, limit: number): Promise<Hit[]> {
    const notes: IndexedNote[] = [];
    for (const path of await this.paths()) {
      const note = await this.load(path);
      if (note) notes.push(note);
    }
    return searchNotes(notes, query, limit);
  }

  /** Seules les notes que la recherche voit peuvent être lues : ni dossier exclu, ni chemin qui sort du vault. */
  async read(path: string): Promise<string | null> {
    if (!(await this.paths()).includes(path)) return null;
    return (await this.load(path))?.text ?? null;
  }
}
