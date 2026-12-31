// Sous-ensemble de l'API client d'OpenWriter 0.53 (src/plugins/client-plugins.tsx) utilisé ici.
// Les classes ProseMirror viennent de l'éditeur, qui ne reconnaît que les siennes.
export interface Editor {
  view: any;
  isDestroyed: boolean;
  registerPlugin(plugin: unknown): void;
  on(event: 'transaction', fn: (e: { transaction: { docChanged: boolean } }) => void): void;
  off(event: 'transaction', fn: (e: { transaction: { docChanged: boolean } }) => void): void;
}
export interface AppSnapshot {
  editor: Editor | null;
  docId: string | null;
  title: string;
  metadata: Record<string, unknown>;
}
export interface Api {
  registerRailTab(tab: {
    id: string;
    label: string;
    icon: string;
    titlebarToggle?: boolean;
    /** Une proposition qui arrive ne remplace pas cet onglet par celui de relecture. */
    holdOpenOnPending?: boolean;
    mount(el: HTMLElement): { unmount(): void };
  }): void;
  openRailTab(id: string): void;
  showToast(message: string, kind?: 'info' | 'error', ms?: number, action?: { label: string; onClick(): void }): void;
  pm: { Plugin: any; PluginKey: any; Decoration: any; DecorationSet: any };
  getApp(): AppSnapshot;
  onAppChange(fn: (app: AppSnapshot) => void): () => void;
}
