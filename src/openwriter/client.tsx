import { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import type { Remark, Status } from '../core/remark.ts';
import { RemarksPanel, type RemarkView } from '../ui/RemarksPanel.tsx';
import chatCss from '../ui/chat.css';
import illustrationsCss from '../ui/illustrations.css';
import previewCss from '../ui/preview.css';
import css from '../ui/remarks.css';
import sourcesCss from '../ui/sources.css';
import type { Api, AppSnapshot, Editor } from './api.ts';
import { activateChat } from './chat-tab.tsx';
import { createHighlights } from './highlights.ts';
import hostCss from './host.css';
import { activateIllustrations } from './illustrations-tab.tsx';
import { listen } from './live.ts';
import { activatePreview } from './preview.tsx';
import { activateSources } from './sources-tab.tsx';

const TAB = 'remarques';
const ICON =
  '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h8M2 6.5h5M2 10h4"/><path d="M9 8.5h5v4h-2.2L10.3 14v-1.5H9z"/></svg>';

interface State {
  remarks: RemarkView[];
  activeId: string | null;
}

export default function activate(api: Api): void {
  document.head.append(Object.assign(document.createElement('style'), { textContent: css + chatCss + previewCss + sourcesCss + illustrationsCss + hostCss }));
  activateChat(api);
  activatePreview(api);
  activateSources(api);
  activateIllustrations(api);

  let docId: string | null = null;
  let editor: Editor | null = null;
  let remarks: Remark[] = [];
  let state: State = { remarks: [], activeId: null };
  const subscribers = new Set<() => void>();
  const setState = (next: Partial<State>) => {
    state = { ...state, ...next };
    subscribers.forEach((fn) => fn());
  };

  // ---- Éditeur ----

  const highlights = createHighlights<Remark>(api, {
    name: 'remarques',
    mark: 'rq-mark',
    attributes: (r) => (r.status === 'open' ? { 'data-kind': r.kind, ...(r.id === state.activeId ? { 'data-active': '' } : {}) } : null),
    onPlaced: (placed) => setState({ remarks: placed }),
    onClick(id) {
      setState({ activeId: id });
      highlights.redraw();
      api.openRailTab(TAB);
    },
  });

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
    highlights.place(remarks);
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
      remarks = [];
      setState({ activeId: null });
      void refresh();
    }
    if (docChanged || editorChanged) highlights.place(remarks);
  }
  api.onAppChange(follow);
  follow(api.getApp());
  listen('remarques', () => void refresh(), (change) => {
    if (change.docId !== docId) return;
    void refresh();
    if (change.added) {
      const label = change.added > 1 ? `${change.added} nouvelles remarques` : 'Nouvelle remarque';
      api.showToast(label, 'info', 6000, { label: 'Voir', onClick: () => api.openRailTab(TAB) });
    }
  });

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
