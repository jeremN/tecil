import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Remark } from '../core/remark.ts';

export const isDocId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);

/** Un fichier JSON par document, à côté des articles : les .md ne sont jamais modifiés. */
export class RemarkStore {
  /** `root` est relu à chaque accès : le dossier change quand on change de profil. */
  constructor(private readonly root: () => string) {}

  private file(docId: string): string {
    if (!isDocId(docId)) throw new Error(`docId invalide : ${docId}`);
    return join(this.root(), '_tecil', 'remarques', `${docId}.json`);
  }

  list(docId: string): Remark[] {
    const file = this.file(docId);
    return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Remark[]) : [];
  }

  save(docId: string, remarks: Remark[]): void {
    const file = this.file(docId);
    mkdirSync(join(this.root(), '_tecil', 'remarques'), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(remarks, null, 2));
    renameSync(`${file}.tmp`, file);
  }
}
