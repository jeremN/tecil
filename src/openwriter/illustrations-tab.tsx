import { useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { RATIOS, type Illustration, type Illustrations, type Ratio } from '../core/illustration.ts';
import { IllustrationsPanel } from '../ui/IllustrationsPanel.tsx';
import type { Api } from './api.ts';

const ICON =
  '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2.5" width="12" height="11" rx="1"/><circle cx="5.5" cy="6" r="1.2"/><path d="M2.5 12l3.7-3.5 2.3 2 2.5-3L14 11"/></svg>';

interface State extends Illustrations {
  docId: string | null;
  draft: string;
  ratio: Ratio;
}
const NOTHING: Illustrations = { items: [], drawing: null, error: null, hasKey: true };

export function activateIllustrations(api: Api): void {
  // Gardé hors du panneau, qui disparaît quand on passe à un autre onglet.
  const drafts = new Map<string, string>();
  let state: State = { ...NOTHING, docId: null, draft: '', ratio: RATIOS[0] };
  const subscribers = new Set<() => void>();
  const setState = (next: Partial<State>) => {
    state = { ...state, ...next };
    subscribers.forEach((fn) => fn());
  };

  async function post(path = '', body: unknown = {}): Promise<boolean> {
    try {
      const res = await fetch(`/api/tecil/illustrations/${state.docId}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (res.ok) return true;
      api.showToast((await res.json()).error ?? 'Demande refusée.', 'error');
    } catch {
      api.showToast('Le serveur ne répond pas. Vérifie que Claude Code est ouvert.', 'error');
    }
    return false;
  }

  function setDraft(draft: string): void {
    if (state.docId) drafts.set(state.docId, draft);
    setState({ draft });
  }

  async function draw(): Promise<void> {
    const { docId, draft, ratio } = state;
    if (!(await post('', { scene: draft, ratio }))) return;
    if (state.docId !== docId) return void (drafts.get(docId!) === draft && drafts.delete(docId!));
    if (state.draft === draft) setDraft('');
  }

  /** Sous le bloc où se trouve le curseur, ou à sa place s'il est vide. Ctrl+Z l'enlève. */
  function insert({ src, alt }: Illustration): void {
    const { editor } = api.getApp();
    if (!editor || editor.isDestroyed) return;
    const { view } = editor;
    const { schema, selection, tr } = view.state;
    const image = schema.nodes.image?.create({ src, alt });
    if (!image) return api.showToast("Ce type de document n'accepte pas d'image.", 'error');
    const { $from } = selection;
    let at: number = selection.to;
    if ($from.depth > 0) {
      const block = $from.node(1);
      // Rien après les notes de bas de page : elles ferment l'article.
      if (block.type.name === 'footnoteSection') at = $from.before(1);
      else if (block.type.name === 'paragraph' && !block.content.size) {
        at = $from.before(1);
        tr.delete(at, $from.after(1));
      } else at = $from.after(1);
    }
    view.dispatch(tr.insert(at, image));
    (view.nodeDOM(at) as HTMLElement | null)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  /** Suit l'article ouvert, tant que l'onglet est affiché. */
  function follow(): () => void {
    let events: EventSource | null = null;
    // Coupé quand l'onglet du navigateur est masqué : il n'ouvre que six connexions par site.
    const listen = () => {
      events?.close();
      events = null;
      if (document.hidden || !state.docId) return;
      events = new EventSource(`/api/tecil/illustrations/${state.docId}/events`);
      events.onmessage = (e) => setState(JSON.parse(e.data) as Illustrations);
    };
    const attach = () => {
      const { docId } = api.getApp();
      if (docId === state.docId) return;
      setState({ ...NOTHING, docId, draft: (docId && drafts.get(docId)) || '' });
      listen();
    };
    const stop = api.onAppChange(attach);
    document.addEventListener('visibilitychange', listen);
    attach();
    if (!events) listen();
    return () => {
      stop();
      document.removeEventListener('visibilitychange', listen);
      events?.close();
    };
  }

  const subscribe = (fn: () => void) => {
    subscribers.add(fn);
    return () => void subscribers.delete(fn);
  };
  function Panel() {
    const { docId, ...s } = useSyncExternalStore(subscribe, () => state);
    return (
      <IllustrationsPanel
        key={docId}
        {...s}
        ready={docId !== null}
        onDraft={setDraft}
        onRatio={(ratio) => setState({ ratio })}
        onDraw={() => void draw()}
        onInsert={insert}
        onReuse={(i) => {
          setDraft(i.scene);
          setState({ ratio: i.ratio });
        }}
        onRemove={(i) => void post(`/${i.id}/remove`)}
      />
    );
  }

  api.registerRailTab({
    id: 'illustrations',
    label: 'Illustrations',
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
