import { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import type { Article } from '../core/article.ts';
import { TEMPLATES } from '../templates/index.ts';
import { PreviewPanel } from '../ui/PreviewPanel.tsx';
import type { Api, Editor } from './api.ts';
import { countPending, toArticle, type EditorNode } from './document.ts';

const ICON =
  '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg>';
const CHOICE = 'tecil-apercu';
/** Délai après la frappe avant de refaire l'aperçu. */
const REFRESH_MS = 250;

interface State {
  article: Article | null;
  pending: number;
  selectedId: string;
  dark: boolean;
}

export function activatePreview(api: Api): void {
  let state: State = { article: null, pending: 0, selectedId: localStorage.getItem(CHOICE) ?? TEMPLATES[0]!.id, dark: false };
  const subscribers = new Set<() => void>();
  const setState = (next: Partial<State>) => {
    state = { ...state, ...next };
    subscribers.forEach((fn) => fn());
  };

  function refresh(): void {
    const { editor, title, metadata } = api.getApp();
    if (!editor || editor.isDestroyed) return setState({ article: null, pending: 0 });
    const doc = editor.view.state.doc.toJSON() as EditorNode;
    setState({ article: toArticle(doc, title ?? '', metadata ?? {}), pending: countPending(doc) });
  }

  async function copy(html: string): Promise<void> {
    try {
      const plain = new DOMParser().parseFromString(html.replace(/<\/(p|h\d|li|pre)>|<br>/g, '$&\n'), 'text/html').body.textContent ?? '';
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]);
      api.showToast('Article copié. Colle-le dans un nouveau brouillon Medium.');
    } catch {
      api.showToast("L'article n'a pas été copié : le navigateur a refusé l'accès au presse-papiers.", 'error');
    }
  }

  function select(id: string): void {
    localStorage.setItem(CHOICE, id);
    setState({ selectedId: id });
  }

  const subscribe = (fn: () => void) => {
    subscribers.add(fn);
    return () => void subscribers.delete(fn);
  };
  function Panel() {
    const s = useSyncExternalStore(subscribe, () => state);
    return <PreviewPanel {...s} templates={TEMPLATES} onSelect={select} onCopy={(html) => void copy(html)} />;
  }

  /** L'aperçu ne suit le document que tant que l'onglet est affiché. */
  function follow(): () => void {
    let editor: Editor | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, REFRESH_MS);
    };
    const onTransaction = (e: { transaction: { docChanged: boolean } }) => void (e.transaction.docChanged && later());
    const attach = () => {
      const next = api.getApp().editor;
      if (next !== editor) {
        editor?.off('transaction', onTransaction);
        editor = next;
        editor?.on('transaction', onTransaction);
      }
      later();
    };
    const root = document.documentElement;
    const readMode = () => setState({ dark: root.getAttribute('data-mode') === 'dark' });
    const mode = new MutationObserver(readMode);
    mode.observe(root, { attributes: true, attributeFilter: ['data-mode'] });
    const stop = api.onAppChange(attach);
    readMode();
    attach();
    refresh();
    return () => {
      clearTimeout(timer);
      mode.disconnect();
      stop();
      editor?.off('transaction', onTransaction);
    };
  }

  api.registerRailTab({
    id: 'apercu',
    label: 'Aperçu',
    icon: ICON,
    titlebarToggle: true,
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
