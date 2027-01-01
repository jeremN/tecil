import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { drawWithGemini } from '../agent/gemini.ts';
import { RATIOS, readRequest, toDrawingPrompt, type Illustration, type Illustrations, type SceneRequest } from '../core/illustration.ts';
import { MODEL, REFERENCES, RULES } from '../house-style/index.ts';
import { openStream, type Host, type Res, type RouteContext } from './host.ts';
import { isDocId, writeJson } from './store.ts';

const PLUGIN = 'openwriter-plugin-tecil';
const KEY = 'gemini-api-key';
const NO_KEY = 'Il manque une clé Gemini. Ajoute-la dans Settings > Plugins > Tecil.';

/** « key » dans le nom : OpenWriter masque alors la valeur dans son interface et ses réponses. */
export const configSchema = {
  [KEY]: { type: 'string', required: false, description: 'Clé Gemini, pour les illustrations (https://aistudio.google.com/apikey)' },
};

let context: RouteContext;
// Une clé par fichier et non par article : deux profils peuvent contenir le même docId.
const drawing = new Map<string, string>();
const errors = new Map<string, string>();
const listeners = new Map<string, Set<Res>>();

/** Relue à chaque dessin : une clé ajoutée dans les réglages sert sans redémarrer. */
function apiKey(): string {
  try {
    const saved = JSON.parse(readFileSync(context.configFile, 'utf8')).plugins?.[PLUGIN]?.config?.[KEY];
    if (typeof saved === 'string' && saved.trim()) return saved.trim();
  } catch {
    // Pas encore de réglages enregistrés.
  }
  return process.env.GEMINI_API_KEY?.trim() ?? '';
}

const fileOf = (docId: string) => join(context.dataDir, '_tecil', 'illustrations', `${docId}.json`);
const load = (file: string): Illustration[] => (existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Illustration[]) : []);
const view = (file: string): Illustrations => ({ items: load(file), drawing: drawing.get(file) ?? null, error: errors.get(file) ?? null, hasKey: apiKey() !== '' });
const send = (file: string) => listeners.get(file)?.forEach((res) => res.write(`data: ${JSON.stringify(view(file))}\n\n`));

/** Lève tout de suite une erreur si le dessin ne peut pas commencer. La promesse rendue donne le résultat. */
function start(docId: string, { scene, alt, ratio }: SceneRequest): Promise<Illustration> {
  const file = fileOf(docId);
  const images = join(context.dataDir, '_images');
  const key = apiKey();
  if (!key) throw new Error(NO_KEY);
  if (drawing.has(file)) throw new Error('Un dessin est déjà en cours pour cet article.');
  drawing.set(file, scene);
  errors.delete(file);
  send(file);

  const work = async (): Promise<Illustration> => {
    const { bytes, extension } = await drawWithGemini({ apiKey: key, model: MODEL, prompt: toDrawingPrompt(RULES, scene), references: REFERENCES, ratio });
    const id = randomUUID().slice(0, 8);
    const name = `tecil-${id}.${extension}`;
    mkdirSync(images, { recursive: true });
    writeFileSync(join(images, name), bytes);
    const item: Illustration = { id, scene, alt, ratio, src: `/_images/${name}`, createdAt: new Date().toISOString() };
    writeJson(file, [item, ...load(file)]);
    return item;
  };
  return work()
    .catch((e: Error) => {
      errors.set(file, e.message);
      throw e;
    })
    .finally(() => {
      drawing.delete(file);
      send(file);
    });
}

export function registerIllustrations(ctx: RouteContext): void {
  context = ctx;

  ctx.app.get('/api/tecil/illustrations/:docId/events', (req, res) => {
    const docId = req.params.docId;
    if (!isDocId(docId)) return res.status(400).json({ error: 'docId invalide' });
    const file = fileOf(docId);
    const group = listeners.get(file) ?? new Set();
    listeners.set(file, group.add(res));
    openStream(req, res, () => {
      group.delete(res);
      if (!group.size && listeners.get(file) === group) listeners.delete(file);
    });
    res.write(`data: ${JSON.stringify(view(file))}\n\n`);
  });

  ctx.app.post('/api/tecil/illustrations/:docId', (req, res) => {
    const docId = req.params.docId;
    if (!isDocId(docId) || ctx.host.documentTitle(docId) === null) return res.status(404).json({ error: 'Article introuvable' });
    const request = readRequest(req.body ?? {});
    if (typeof request === 'string') return res.status(400).json({ error: request });
    try {
      // L'échec éventuel du dessin arrive au panneau par `events`.
      start(docId, request).catch(() => {});
    } catch (e) {
      return res.status(409).json({ error: (e as Error).message });
    }
    res.json({ ok: true });
  });

  /** Retire de la liste seulement : l'article peut utiliser l'image, qui reste sur le disque. */
  ctx.app.post('/api/tecil/illustrations/:docId/:id/remove', (req, res) => {
    const { docId, id } = req.params;
    if (!isDocId(docId)) return res.status(400).json({ error: 'docId invalide' });
    const file = fileOf(docId);
    const items = load(file);
    if (!items.some((i) => i.id === id)) return res.status(404).json({ error: 'Illustration introuvable' });
    writeJson(file, items.filter((i) => i.id !== id));
    send(file);
    res.json({ ok: true });
  });
}

export function illustrationTools(host: Host, targetDoc: (host: Host, asked: unknown) => string) {
  return [
    {
      name: 'create_illustration',
      description:
        "Draw an illustration for a document in the author's fixed house style. Use it, not insert_image, whenever the user asks for an illustration or a drawing. " +
        'Each call is billed to the user: call it only when they ask for a drawing, once per drawing asked. To suggest ideas, describe them in words instead. ' +
        'The drawing appears in the Illustrations panel and the user decides whether to insert it: the text is not changed. ' +
        'scene: ONE concrete visual metaphor for the idea, in one to three sentences: what the character does, with which objects, and which small element carries the accent color. ' +
        'Never describe the style, the colors or the background (they are fixed), and never ask for text in the image.',
      inputSchema: {
        type: 'object',
        properties: {
          docId: { type: 'string', description: 'Target document (8-char hex). Defaults to the document open in the editor.' },
          scene: { type: 'string', description: 'What to draw.' },
          alt: { type: 'string', description: 'Alternative text for readers who cannot see the image, in the language of the document. One sentence.' },
          ratio: { type: 'string', description: `${RATIOS.join(', ')}. Defaults to ${RATIOS[0]}.` },
        },
        required: ['scene', 'alt'],
      },
      async handler(params: Record<string, unknown>) {
        const docId = targetDoc(host, params.docId);
        const request = readRequest(params);
        if (typeof request === 'string') throw new Error(request);
        const { id, scene, alt, src } = await start(docId, request);
        return { docId, id, scene, alt, src, where: 'Onglet Illustrations. Pas encore dans le texte : l’auteur l’insère s’il le veut.' };
      },
    },
  ];
}
