import { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { locate } from '../core/anchor.ts';
import type { Remark, Status } from '../core/remark.ts';
import { RemarksPanel, type RemarkView } from '../ui/RemarksPanel.tsx';
import css from '../ui/remarks.css';

// Sous-ensemble de l'API client d'OpenWriter 0.53 (src/plugins/client-plugins.tsx) utilisé ici.
// Les classes ProseMirror viennent de l'éditeur, qui ne reconnaît que les siennes.
interface Editor {
  view: any;
  isDestroyed: boolean;
  registerPlugin(plugin: unknown): void;
}
interface AppSnapshot {
  editor: Editor | null;
  docId: string | null;
}
interface Api {
  registerRailTab(tab: {
    id: string;
    label: string;
    icon: string;
    titlebarToggle?: boolean;
    mount(el: HTMLElement): { unmount(): void };
  }): void;
  openRailTab(id: string): void;
  showToast(message: string, kind?: 'info' | 'error', ms?: number, action?: { label: string; onClick(): void }): void;
  pm: { Plugin: any; PluginKey: any; Decoration: any; DecorationSet: any };
  getApp(): AppSnapshot;
  onAppChange(fn: (app: AppSnapshot) => void): () => void;
}

const TAB = 'remarques';
const ICON =
  '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h8M2 6.5h5M2 10h4"/><path d="M9 8.5h5v4h-2.2L10.3 14v-1.5H9z"/></svg>';
/** Délai après la frappe avant de rechercher à nouveau les passages. */
const RELOCATE_MS = 200;

interface State {
  remarks: RemarkView[];
  activeId: string | null;
}
type Placed = RemarkView & { from: number; to: number };

export default function activate(api: Api): void {
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));

  let docId: string | null = null;
  let editor: Editor | null = null;
  let remarks: Remark[] = [];
  let placed: Placed[] = [];
  let state: State = { remarks: [], activeId: null };
  const subscribers = new Set<() => void>();
  const setState = (next: Partial<State>) => {
    state = { ...state, ...next };
    subscribers.forEach((fn) => fn());
  };

  // ---- Éditeur ----

  const key = new api.pm.PluginKey('remarques');
  const decorated = new WeakSet<Editor>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const decorations = (doc: unknown) =>
    api.pm.DecorationSet.create(
      doc,
      placed
        .filter((r) => r.status === 'open' && r.placement !== 'lost')
        .map((r) =>
          api.pm.Decoration.inline(r.from, r.to, {
            nodeName: 'span',
            class: 'rq-mark',
            'data-remark': r.id,
            'data-kind': r.kind,
            ...(r.id === state.activeId ? { 'data-active': '' } : {}),
          }),
        ),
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
    placed = remarks
      .map((r): Placed => {
        const hit = locate(blocks, r.anchor);
        if (!hit) return { ...r, placement: 'lost', from: Infinity, to: Infinity };
        const start = starts[hit.block]!;
        return { ...r, placement: hit.exact ? 'exact' : 'edited', from: start + hit.from, to: start + hit.to };
      })
      .sort((a, b) => (a.from === b.from ? 0 : a.from - b.from));
    setState({ remarks: placed });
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
            const mark = (event.target as HTMLElement).closest<HTMLElement>('.rq-mark');
            if (mark) {
              setState({ activeId: mark.dataset.remark! });
              redraw();
              api.openRailTab(TAB);
            }
            return false;
          },
        },
      }),
    );
  }

  // ---- Données ----

  async function refresh(): Promise<void> {
    const asked = docId;
    let next: Remark[] = [];
    if (asked) {
      try {
        const res = await fetch(`/api/remarques/${asked}`);
        if (!res.ok) throw new Error(String(res.status));
        next = (await res.json()).remarks;
      } catch {
        return;
      }
    }
    if (asked !== docId) return;
    remarks = next;
    relocate();
  }

  async function setStatus(id: string, status: Status): Promise<void> {
    try {
      const res = await fetch(`/api/remarques/${docId}/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error(String(res.status));
      await refresh();
    } catch {
      api.showToast("La remarque n'a pas été mise à jour.", 'error');
    }
  }

  function select(id: string): void {
    setState({ activeId: id });
    redraw();
    editor?.view.dom.querySelector(`[data-remark="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  // Coupé quand l'onglet est masqué : un navigateur n'ouvre que six connexions par site.
  let events: EventSource | null = null;
  function listen(): void {
    events?.close();
    events = null;
    if (document.hidden) return;
    events = new EventSource('/api/remarques/events');
    events.onopen = () => void refresh();
    events.onmessage = (e) => {
      const change = JSON.parse(e.data) as { docId: string; added: number };
      if (change.docId !== docId) return;
      void refresh();
      if (change.added) {
        const label = change.added > 1 ? `${change.added} nouvelles remarques` : 'Nouvelle remarque';
        api.showToast(label, 'info', 6000, { label: 'Voir', onClick: () => api.openRailTab(TAB) });
      }
    };
  }
  document.addEventListener('visibilitychange', listen);

  function follow(app: AppSnapshot): void {
    const docChanged = app.docId !== docId;
    const editorChanged = app.editor !== editor;
    docId = app.docId;
    editor = app.editor;
    if (editor && !editor.isDestroyed) decorate(editor);
    if (docChanged) {
      remarks = [];
      setState({ activeId: null });
      void refresh();
    }
    if (docChanged || editorChanged) relocate();
  }
  api.onAppChange(follow);
  follow(api.getApp());
  listen();

  // ---- Panneau ----

  const subscribe = (fn: () => void) => {
    subscribers.add(fn);
    return () => void subscribers.delete(fn);
  };
  function Panel() {
    const s = useSyncExternalStore(subscribe, () => state);
    return <RemarksPanel remarks={s.remarks} activeId={s.activeId} onSelect={select} onStatus={(id, status) => void setStatus(id, status)} />;
  }
  api.registerRailTab({
    id: TAB,
    label: 'Remarques',
    icon: ICON,
    titlebarToggle: true,
    mount(el) {
      const root = createRoot(el);
      root.render(<Panel />);
      return { unmount: () => root.unmount() };
    },
  });
}
