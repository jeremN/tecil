export interface Drawing {
  bytes: Buffer;
  extension: 'png' | 'jpg' | 'webp';
}
export interface DrawingRequest {
  apiKey: string;
  model: string;
  prompt: string;
  /** PNG en base64. */
  references: readonly string[];
  ratio: string;
}

const API = 'https://generativelanguage.googleapis.com';
const TIMEOUT_MS = 180_000;
const EXTENSIONS: Record<string, Drawing['extension']> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

export function geminiBody({ prompt, references, ratio }: Pick<DrawingRequest, 'prompt' | 'references' | 'ratio'>) {
  return {
    contents: [{ role: 'user', parts: [...references.map((data) => ({ inlineData: { mimeType: 'image/png', data } })), { text: prompt }] }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: ratio, imageSize: '1K' } },
  };
}

/** L'image finale d'une réponse. Lève une erreur lisible s'il n'y en a pas. */
export function readDrawing(answer: any): Drawing {
  const candidate = answer?.candidates?.[0];
  // Le modèle peut joindre ses essais, marqués `thought`, avant l'image finale.
  const image = (candidate?.content?.parts ?? []).filter((p: any) => p.inlineData?.data && !p.thought).at(-1)?.inlineData;
  if (!image) {
    const reason = answer?.promptFeedback?.blockReason ?? candidate?.finishReason;
    throw new Error(/SAFETY|PROHIBITED|BLOCK|RECITATION/.test(reason ?? '') ? 'Gemini a refusé cette scène. Reformule-la.' : `Gemini n'a pas rendu d'image${reason ? ` (${reason})` : ''}. Réessaie.`);
  }
  const extension = EXTENSIONS[image.mimeType];
  if (!extension) throw new Error(`Format d'image inattendu : ${image.mimeType}.`);
  return { bytes: Buffer.from(image.data, 'base64'), extension };
}

export function geminiError(status: number, answer: any): string {
  const detail = String(answer?.error?.message ?? `erreur ${status}`);
  if (/api key/i.test(detail) || status === 401) return 'Gemini refuse la clé. Vérifie-la dans Settings > Plugins > Tecil.';
  if (status === 429) return `Quota ou crédit Gemini épuisé. Les modèles d'image demandent un compte avec facturation active. Détail : ${detail}`;
  if (status >= 500) return 'Gemini est indisponible pour le moment. Réessaie dans quelques minutes.';
  return `Gemini a refusé la demande : ${detail}`;
}

export async function drawWithGemini(request: DrawingRequest): Promise<Drawing> {
  const url = `${process.env.TECIL_GEMINI_URL || API}/v1beta/models/${request.model}:generateContent`;
  let status: number;
  let answer: unknown;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': request.apiKey },
      body: JSON.stringify(geminiBody(request)),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    status = res.status;
    answer = await res.json().catch((e) => {
      if (e instanceof SyntaxError) return null;
      throw e;
    });
  } catch (e) {
    throw new Error((e as Error).name === 'TimeoutError' ? "Gemini n'a pas répondu en trois minutes. Réessaie." : 'Gemini est injoignable. Vérifie ta connexion.');
  }
  if (status !== 200) throw new Error(geminiError(status, answer));
  return readDrawing(answer);
}
