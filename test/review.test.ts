import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { reviewRemarks } from '../src/core/review.ts';
import { plain, readBlocks } from '../src/openwriter/compact.ts';

const make = { id: () => 'id', now: () => '2026-12-29T00:00:00Z' };
const run = (items: unknown[], existing: any[] = []) => reviewRemarks('abcd1234', ['Un agent fiable coûte cher.'], existing, items, make);

describe('reviewRemarks', () => {
  const good = { kind: 'source', quote: 'coûte cher', body: 'Combien ?' };
  it('garde les bonnes et explique les refus, sans tout bloquer', () => {
    const { added, rejected } = run([good, { ...good, kind: 'autre' }, { ...good, quote: 'absent' }, { ...good, body: ' ' }, null]);
    expect(added).toHaveLength(1);
    expect(rejected.map((r) => r.index)).toEqual([1, 2, 3, 4]);
  });
  it('ne répète pas une remarque, même ignorée', () => {
    const [first] = run([good]).added;
    expect(run([good], [{ ...first, status: 'ignored' }]).added).toHaveLength(0);
    expect(run([good, good]).added).toHaveLength(1);
  });
});

describe('format compact', () => {
  it('rend le texte brut de chaque bloc', () => {
    const compact = ['title: T', 'pending: 0', '---', '[h1:aaaa1111] Mon **titre**', '[p:bbbb2222] Un *mot* et un [lien](https://x.fr), `code`', 'suite',
      '[ul:cccc3333]', '  [li:dddd4444] Item', '[code:eeee5555] ```ts', '  const a = 1;', '  ```', '[p:ffff6666] Fin[^1].'].join('\n');
    expect(readBlocks(compact)).toEqual(['Mon titre', 'Un mot et un lien, code\nsuite', '', 'Item', 'const a = 1;', 'Fin\uFFFC.']);
  });
  it('laisse le texte ordinaire tranquille', () => {
    expect(plain('2 * 3 * 4, snake_case, a == b')).toBe('2 * 3 * 4, snake_case, a == b');
  });
});

it("core, ui, templates, agent, house-style et vault ne connaissent pas OpenWriter", () => {
  for (const dir of ['src/core', 'src/ui', 'src/templates', 'src/agent', 'src/house-style', 'src/vault'])
    for (const f of readdirSync(dir, { recursive: true, withFileTypes: true }))
      if (f.isFile()) expect(readFileSync(`${f.parentPath}/${f.name}`, 'utf8')).not.toMatch(/openwriter/i);
});
