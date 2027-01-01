export interface Change {
  docId: string;
  added: number;
  what: 'remarques' | 'sources';
}

const listeners = new Set<{ onOpen(): void; onChange(change: Change): void }>();
let events: EventSource | null = null;

// Une seule connexion pour tous les panneaux, coupée quand l'onglet est masqué : un navigateur n'en ouvre que six par site.
function connect(): void {
  events?.close();
  events = null;
  if (document.hidden) return;
  events = new EventSource('/api/remarques/events');
  events.onopen = () => listeners.forEach((l) => l.onOpen());
  events.onmessage = (e) => {
    const change = JSON.parse(e.data) as Change;
    listeners.forEach((l) => l.onChange(change));
  };
}

/** Prévient à chaque changement sur le serveur, et à chaque (re)connexion, après laquelle il faut tout relire. */
export function listen(what: Change['what'], onOpen: () => void, onChange: (change: Change) => void): void {
  listeners.add({ onOpen, onChange: (c) => c.what === what && onChange(c) });
  if (events) return onOpen();
  document.addEventListener('visibilitychange', connect);
  connect();
}
