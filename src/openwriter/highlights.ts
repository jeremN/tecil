import { locate, type Placement } from '../core/anchor.ts';
import type { Anchor } from '../core/remark.ts';
import type { Api, Editor } from './api.ts';

/** Délai après la frappe avant de rechercher à nouveau les passages. */
const RELOCATE_MS = 200;

export type Placed<T> = T & { placement: Placement; from: number; to: number };

export interface Highlights<T> {
  /** Change d'éditeur, sans rechercher les passages. */
  follow(editor: Editor | null): void;
  place(items: readonly T[]): void;
  redraw(): void;
  scrollTo(id: string): void;
}

/** Surligne des passages de l'article, sans le modifier, et les suit quand il change. */
export function createHighlights<T extends { id: string; anchor: Anchor }>(
  api: Api,
  options: {
    name: string;
    /** Classe CSS d'un passage surligné. */
    mark: string;
    /** Un clic sur un passage qui porte aussi cette classe est laissé à l'autre surlignage. */
    yieldTo?: string;
    /** Attributs du passage, ou null pour ne pas le surligner. */
    attributes(item: T): Record<string, string> | null;
    onPlaced(items: Placed<T>[]): void;
    onClick(id: string): void;
  },
): Highlights<T> {
  const key = new api.pm.PluginKey(options.name);
  const decorated = new WeakSet<Editor>();
  let editor: Editor | null = null;
  let items: readonly T[] = [];
  let placed: Placed<T>[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  const decorations = (doc: unknown) =>
    api.pm.DecorationSet.create(
      doc,
      placed.flatMap((item) => {
        const attributes = item.placement === 'lost' ? null : options.attributes(item);
        return attributes ? [api.pm.Decoration.inline(item.from, item.to, { nodeName: 'span', class: options.mark, 'data-mark-id': item.id, ...attributes })] : [];
      }),
    );

  function redraw(): void {
    if (editor && !editor.isDestroyed) editor.view.dispatch(editor.view.state.tr.setMeta(key, true).setMeta('addToHistory', false));
  }

  function relocate(): void {
    const starts: number[] = [];
    const blocks: string[] = [];
    if (editor && !editor.isDestroyed) {
      editor.view.state.doc.descendants((node: any, pos: number) => {
        if (!node.isTextblock) return true;
        starts.push(pos + 1);
        blocks.push(node.textBetween(0, node.content.size, '', '\uFFFC'));
        return false;
      });
    }
    placed = items
      .map((item): Placed<T> => {
        const hit = locate(blocks, item.anchor);
        if (!hit) return { ...item, placement: 'lost', from: Infinity, to: Infinity };
        const start = starts[hit.block]!;
        return { ...item, placement: hit.exact ? 'exact' : 'edited', from: start + hit.from, to: start + hit.to };
      })
      .sort((a, b) => (a.from === b.from ? 0 : a.from - b.from));
    options.onPlaced(placed);
    redraw();
  }

  function decorate(target: Editor): void {
    if (decorated.has(target)) return;
    decorated.add(target);
    target.registerPlugin(
      new api.pm.Plugin({
        key,
        state: {
          init: (_: unknown, s: any) => decorations(s.doc),
          apply(tr: any, old: any) {
            if (tr.getMeta(key)) return decorations(tr.doc);
            if (tr.docChanged) {
              clearTimeout(timer);
              timer = setTimeout(relocate, RELOCATE_MS);
            }
            return old.map(tr.mapping, tr.doc);
          },
        },
        props: {
          decorations: (s: any) => key.getState(s),
          handleClick(_view: any, _pos: number, event: MouseEvent) {
            const target = event.target as HTMLElement;
            const mark = target.closest<HTMLElement>(`.${options.mark}`);
            if (mark && !(options.yieldTo && target.closest(`.${options.yieldTo}`))) options.onClick(mark.dataset.markId!);
            return false;
          },
        },
      }),
    );
  }

  return {
    follow(next) {
      editor = next;
      if (editor && !editor.isDestroyed) decorate(editor);
    },
    place(next) {
      items = next;
      relocate();
    },
    redraw,
    scrollTo(id) {
      editor?.view.dom.querySelector(`.${options.mark}[data-mark-id="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    },
  };
}
