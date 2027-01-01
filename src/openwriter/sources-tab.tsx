import { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import type { Source } from '../core/source.ts';
import { SourcesPanel, type SecondBrain, type SourceView } from '../ui/SourcesPanel.tsx';
import type { Api, AppSnapshot } from './api.ts';
import { createHighlights } from './highlights.ts';
import { listen } from './live.ts';

const TAB = 'sources';
const ICON =
  '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 4c-1.4-1-3.4-1.4-6-1.4v9.6c2.6 0 4.6.4 6 1.4 1.4-1 3.4-1.4 6-1.4V2.6C11.4 2.6 9.4 3 8 4zM8 4v9.6"/></svg>';

type Loaded = Source & { noteUrl: string | null };
interface State {
  sources: SourceView[];
  activeId: string | null;
  brain: SecondBrain | null;
}

export function activateSources(api: Api): void {
  let docId: string | null = null;
  let editor: AppSnapshot['editor'] = null;
  let sources: Loaded[] = [];
  let state: State = { sources: [], activeId: null, brain: null };
  const subscribers = new Set<() => void>();
  const setState = (next: Partial<State>) => {
    state = { ...state, ...next };
    subscribers.forEach((fn) => fn());
  };

  const highlights = createHighlights<Loaded>(api, {
    name: 'sources',
    mark: 'sr-mark',
    yieldTo: 'rq-mark', // la remarque attend une décision, la source non
    attributes: (s) => (s.removed ? null : { ...(s.id === state.activeId ? { 'data-active': '' } : {}) }),
    onPlaced: (placed) => setState({ sources: placed }),
    onClick(id) {
      setState({ activeId: id });
      highlights.redraw();
      api.openRailTab(TAB);
    },
  });

  async function refresh(): Promise<void> {
    const asked = docId;
    let next: Loaded[] = [];
    if (asked) {
      try {
        const res = await fetch(`/api/tecil/sources/${asked}`);
        if (!res.ok) throw new Error(String(res.status));
        next = (await res.json()).sources;
      } catch {
        return;
      }
    }
    if (asked !== docId) return;
    sources = next;
    highlights.place(sources);
  }

  async function setRemoved(id: string, removed: boolean): Promise<void> {
    try {
      const res = await fetch(`/api/tecil/sources/${docId}/${id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ removed }),
      });
      if (!res.ok) throw new Error(String(res.status));
      await refresh();
    } catch {
      api.showToast("La source n'a pas été mise à jour.", 'error');
    }
  }

  async function readBrain(): Promise<void> {
    try {
      const res = await fetch('/api/tecil/second-brain');
      if (res.ok) setState({ brain: await res.json() });
    } catch {
      // Le reste du panneau n'en dépend pas.
    }
  }

  function select(id: string): void {
    setState({ activeId: id });
    highlights.redraw();
    highlights.scrollTo(id);
  }

  function follow(app: AppSnapshot): void {
    const docChanged = app.docId !== docId;
    const editorChanged = app.editor !== editor;
    docId = app.docId;
    editor = app.editor;
    highlights.follow(editor);
    if (docChanged) {
      sources = [];
      setState({ activeId: null });
      void refresh();
    }
    if (docChanged || editorChanged) highlights.place(sources);
  }
  api.onAppChange(follow);
  follow(api.getApp());
  listen('sources', () => void refresh(), (change) => {
    if (change.docId !== docId) return;
    void refresh();
    if (change.added) {
      const label = change.added > 1 ? `${change.added} sources rattachées` : 'Source rattachée';
      api.showToast(label, 'info', 6000, { label: 'Voir', onClick: () => api.openRailTab(TAB) });
    }
  });

  const subscribe = (fn: () => void) => {
    subscribers.add(fn);
    return () => void subscribers.delete(fn);
  };
  function Panel() {
    const s = useSyncExternalStore(subscribe, () => state);
    return <SourcesPanel {...s} onSelect={select} onRemoved={(id, removed) => void setRemoved(id, removed)} />;
  }
  api.registerRailTab({
    id: TAB,
    label: 'Sources',
    icon: ICON,
    titlebarToggle: true,
    mount(el) {
      void readBrain();
      const root = createRoot(el);
      root.render(<Panel />);
      return { unmount: () => root.unmount() };
    },
  });
}
