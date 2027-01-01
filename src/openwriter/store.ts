import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const isDocId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);

export function writeJson(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2));
  renameSync(`${file}.tmp`, file);
}

/** Un fichier JSON par document, à côté des articles : les .md ne sont jamais modifiés. */
export class DocStore<T> {
  /** `root` est relu à chaque accès : le dossier change quand on change de profil. */
  constructor(private readonly folder: string, private readonly root: () => string) {}

  private file(docId: string): string {
    if (!isDocId(docId)) throw new Error(`docId invalide : ${docId}`);
    return join(this.root(), '_tecil', this.folder, `${docId}.json`);
  }

  list(docId: string): T[] {
    const file = this.file(docId);
    return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T[]) : [];
  }

  save(docId: string, items: T[]): void {
    writeJson(this.file(docId), items);
  }
}
