import { readFileSync } from 'node:fs';
import type { Socket } from 'node:net';

// Sous-ensemble du contrat de plugins d'OpenWriter 0.53 (server/plugin-types.ts) utilisé ici.
export interface Tool {
  name: string;
  handler(args: Record<string, unknown>): Promise<{ content: Array<{ text: string }> }>;
}
export interface Host {
  tools(): readonly Tool[];
  activeDocument(): { docId: string; title: string } | null;
  documentTitle(docId: string): string | null;
}
export interface Req {
  query: Record<string, unknown>;
  params: Record<string, string>;
  body: Record<string, unknown> | undefined;
  socket: Socket;
  on(event: 'close', fn: () => void): void;
}
export interface Res {
  status(code: number): Res;
  json(body: unknown): void;
  writeHead(code: number, headers: Record<string, string>): void;
  write(chunk: string): void;
}
export type Handler = (req: Req, res: Res) => void;
export interface RouteContext {
  app: { get(path: string, h: Handler): void; post(path: string, h: Handler): void };
  readonly dataDir: string;
  /** Réglages au moment de l'activation. `configFile` donne ceux d'aujourd'hui. */
  config: Record<string, string>;
  configFile: string;
  host: Host;
}

export function openStream(req: Req, res: Res, onClose: () => void): void {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.write(': ok\n\n');
  req.on('close', onClose);
}

/** Réglages de Tecil, relus à chaque accès : un changement dans OpenWriter vaut tout de suite. */
export function savedSettings(ctx: RouteContext): Record<string, unknown> {
  try {
    return JSON.parse(readFileSync(ctx.configFile, 'utf8')).plugins?.['openwriter-plugin-tecil']?.config ?? {};
  } catch {
    return {}; // Pas encore de fichier de réglages.
  }
}
