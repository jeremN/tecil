import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isStatus } from '../core/remark.ts';
import { reviewRemarks } from '../core/review.ts';
import { plain, readBlocks } from './compact.ts';
import { isDocId, RemarkStore } from './store.ts';

// Sous-ensemble du contrat de plugins d'OpenWriter 0.53 (server/plugin-types.ts) utilisé ici.
interface Tool {
  name: string;
  handler(args: Record<string, unknown>): Promise<{ content: Array<{ text: string }> }>;
}
interface Host {
  tools(): readonly Tool[];
  activeDocument(): { docId: string; title: string } | null;
  documentTitle(docId: string): string | null;
}
interface Req {
  query: Record<string, unknown>;
  params: Record<string, string>;
  body: Record<string, unknown> | undefined;
  on(event: 'close', fn: () => void): void;
}
interface Res {
  status(code: number): Res;
  json(body: unknown): void;
  writeHead(code: number, headers: Record<string, string>): void;
  write(chunk: string): void;
}
type Handler = (req: Req, res: Res) => void;
interface RouteContext {
  app: { get(path: string, h: Handler): void; post(path: string, h: Handler): void };
  readonly dataDir: string;
}

let context: RouteContext | null = null;
const store = new RemarkStore(() => {
  if (!context) throw new Error('Plugin non démarré');
  return context.dataDir;
});

const listeners = new Set<Res>();
function notify(docId: string, added = 0): void {
  for (const res of listeners) res.write(`data: ${JSON.stringify({ docId, added })}\n\n`);
}

async function documentBlocks(host: Host, docId: string): Promise<string[]> {
  const read = host.tools().find((t) => t.name === 'read_pad');
  if (!read) throw new Error("OpenWriter n'expose plus read_pad : version non prise en charge.");
  const result = await read.handler({ docId, force: true });
  return readBlocks(result.content[0]?.text ?? '');
}

function targetDoc(host: Host, asked: unknown): string {
  const docId = asked ?? host.activeDocument()?.docId;
  if (!isDocId(docId) || !host.documentTitle(docId)) throw new Error('Document introuvable. Passe un docId donné par list_documents.');
  return docId;
}

function routes(ctx: RouteContext): void {
  context = ctx;

  ctx.app.get('/api/remarques/events', (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.write(': ok\n\n');
    listeners.add(res);
    req.on('close', () => listeners.delete(res));
  });

  ctx.app.get('/api/remarques/:docId', (req, res) => {
    const docId = req.params.docId;
    if (!isDocId(docId)) return res.status(400).json({ error: 'docId invalide' });
    res.json({ remarks: store.list(docId) });
  });

  ctx.app.post('/api/remarques/:docId/:id', (req, res) => {
    const { docId, id } = req.params;
    const status = req.body?.status;
    if (!isDocId(docId) || !isStatus(status)) return res.status(400).json({ error: 'Requête invalide' });
    const remarks = store.list(docId);
    const remark = remarks.find((r) => r.id === id);
    if (!remark) return res.status(404).json({ error: 'Remarque introuvable' });
    remark.status = status;
    remark.updatedAt = new Date().toISOString();
    store.save(docId, remarks);
    notify(docId);
    res.json({ remark });
  });
}

function mcpTools(_config: Record<string, string>, host: Host) {
  return [
    {
      name: 'add_remarks',
      description:
        "Leave review remarks in the margin of a document WITHOUT changing its text. Use it, not write_to_pad, when the user asks for a review, a proofread or feedback ('relis', 'relecture', 'critique'). " +
        'Read the document first (read_pad). Each remark is an object: kind ("fond" = argument, structure or accuracy; "style" = wording or rhythm; "source" = a claim that needs a source), ' +
        'quote (the exact words it is about, copied verbatim from ONE paragraph, as short as possible while unique), body (the remark, in the language of the document: say what is wrong and why, do not rewrite the passage), ' +
        'and optional before / after (words right next to the quote, only when it appears several times). ' +
        'Call list_remarks first and never repeat a remark the user ignored. Rejected remarks come back with the reason: fix and resend only those.',
      inputSchema: {
        type: 'object',
        properties: {
          docId: { type: 'string', description: 'Target document (8-char hex). Defaults to the document open in the editor.' },
          remarks: { type: 'array', items: { type: 'object' }, description: 'Objects: { kind: "fond"|"style"|"source", quote, body, before?, after? }' },
        },
        required: ['remarks'],
      },
      async handler(params: Record<string, unknown>) {
        const docId = targetDoc(host, params.docId);
        const blocks = await documentBlocks(host, docId);
        const proposed = (params.remarks as unknown[]).map((r) => {
          const p = { ...(r as Record<string, unknown>) };
          for (const key of ['quote', 'before', 'after']) if (typeof p[key] === 'string') p[key] = plain(p[key] as string);
          return p;
        });
        // Relu après l'attente : deux appels rapprochés ne doivent pas s'écraser.
        const existing = store.list(docId);
        const { added, rejected } = reviewRemarks(docId, blocks, existing, proposed, {
          id: () => randomUUID().slice(0, 8),
          now: () => new Date().toISOString(),
        });
        if (added.length) {
          store.save(docId, [...existing, ...added]);
          notify(docId, added.length);
        }
        return { docId, added: added.map((r) => ({ id: r.id, quote: r.anchor.quote })), rejected };
      },
    },
    {
      name: 'list_remarks',
      description:
        'List the review remarks on a document with their status: "open" (waiting for the user), "done" (the user dealt with it), "ignored" (the user disagreed: do not raise it again).',
      inputSchema: {
        type: 'object',
        properties: {
          docId: { type: 'string', description: 'Target document (8-char hex). Defaults to the document open in the editor.' },
          status: { type: 'string', description: 'Only this status: open, done or ignored.' },
        },
      },
      async handler(params: Record<string, unknown>) {
        const docId = targetDoc(host, params.docId);
        const remarks = store.list(docId).filter((r) => !params.status || r.status === params.status);
        return { docId, remarks: remarks.map((r) => ({ id: r.id, kind: r.kind, status: r.status, quote: r.anchor.quote, body: r.body })) };
      },
    },
  ];
}

export default {
  name: 'openwriter-plugin-tecil',
  version: '0.1.0',
  displayName: 'Tecil',
  description: "Remarques de relecture en marge, et aperçu de l'article sur jeremn.dev et Medium",
  category: 'writing',
  registerRoutes: routes,
  mcpTools,
  clientModule: { dir: join(dirname(fileURLToPath(import.meta.url)), 'client'), entry: 'remarques.js' },
};
