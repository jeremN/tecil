import { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { MAX_QUOTE, type Chat } from '../core/chat.ts';
import { ChatPanel } from '../ui/ChatPanel.tsx';
import type { Api, Editor } from './api.ts';

const ICON =
  '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h12v8H7.5L4.5 13.5V11H2z"/><path d="M5 6h6M5 8.5h4"/></svg>';

interface State extends Chat {
  docId: string | null;
  draft: string;
  quote: string;
}

export function activateChat(api: Api): void {
  // Gardé hors du panneau, qui disparaît quand on passe à un autre onglet.
  const drafts = new Map<string, string>();
  let state: State = { docId: null, messages: [], running: null, draft: '', quote: '' };
  let dropped = '';
  const subscribers = new Set<() => void>();
  const setState = (next: Partial<State>) => {
    state = { ...state, ...next };
    subscribers.forEach((fn) => fn());
  };

  async function post(path = '', body: unknown = {}): Promise<boolean> {
    try {
      const res = await fetch(`/api/tecil/chat/${state.docId}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (res.ok) return true;
      api.showToast((await res.json()).error ?? 'Demande refusée.', 'error');
    } catch {
      api.showToast('Le serveur ne répond pas. Vérifie que Claude Code est ouvert.', 'error');
    }
    return false;
  }

  function setDraft(text: string): void {
    if (state.docId) drafts.set(state.docId, text);
    setState({ draft: text });
  }

  function dropQuote(): void {
    dropped = state.quote;
    setState({ quote: '' });
  }

  async function send(text: string): Promise<void> {
    const { docId, draft, quote } = state;
    if (!(await post('', { text, quote }))) return;
    if (state.docId !== docId) return void (text === draft && drafts.delete(docId!));
    if (state.draft === text) setDraft('');
    if (state.quote === quote) dropQuote();
  }

  /** Suit l'article ouvert et sa sélection, tant que l'onglet est affiché. */
  function follow(): () => void {
    let editor: Editor | null = null;
    let events: EventSource | null = null;

    const readSelection = () => {
      let quote = '';
      if (editor && !editor.isDestroyed) {
        const { doc, selection } = editor.view.state;
        quote = doc.textBetween(selection.from, selection.to, '\n', ' ').trim().slice(0, MAX_QUOTE);
      }
      if (quote !== dropped) dropped = '';
      const next = quote === dropped ? '' : quote;
      if (next !== state.quote) setState({ quote: next });
    };
    // Coupé quand l'onglet du navigateur est masqué : il n'ouvre que six connexions par site.
    const listen = () => {
      events?.close();
      events = null;
      if (document.hidden || !state.docId) return;
      events = new EventSource(`/api/tecil/chat/${state.docId}/events`);
      events.onmessage = (e) => setState(JSON.parse(e.data) as Partial<Chat>);
    };
    const attach = () => {
      const app = api.getApp();
      if (app.editor !== editor) {
        editor?.off('transaction', readSelection);
        editor = app.editor;
        editor?.on('transaction', readSelection);
      }
      if (app.docId !== state.docId) {
        setState({ docId: app.docId, messages: [], running: null, draft: (app.docId && drafts.get(app.docId)) || '' });
        listen();
      }
      readSelection();
    };

    const stop = api.onAppChange(attach);
    document.addEventListener('visibilitychange', listen);
    attach();
    listen();
    return () => {
      stop();
      document.removeEventListener('visibilitychange', listen);
      events?.close();
      editor?.off('transaction', readSelection);
    };
  }

  const subscribe = (fn: () => void) => {
    subscribers.add(fn);
    return () => void subscribers.delete(fn);
  };
  function Panel() {
    const { docId, ...s } = useSyncExternalStore(subscribe, () => state);
    return <ChatPanel key={docId} {...s} ready={docId !== null} onDraft={setDraft} onDropQuote={dropQuote} onSend={(t) => void send(t)} onStop={() => void post('/stop')} onReset={() => void post('/reset')} />;
  }

  api.registerRailTab({
    id: 'chat',
    label: 'Chat',
    icon: ICON,
    titlebarToggle: true,
    holdOpenOnPending: true,
    mount(el) {
      const unfollow = follow();
      const root = createRoot(el);
      root.render(<Panel />);
      return {
        unmount() {
          unfollow();
          root.unmount();
        },
      };
    },
  });
}
