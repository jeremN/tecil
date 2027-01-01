export const RATIOS = ['16:9', '4:3', '1:1'] as const;
export type Ratio = (typeof RATIOS)[number];

export interface Illustration {
  id: string;
  /** Ce que l'auteur ou l'agent a demandé. */
  scene: string;
  /** Description pour qui ne voit pas l'image. */
  alt: string;
  ratio: Ratio;
  src: string;
  createdAt: string;
}

/** Ce que le panneau affiche pour un article. */
export interface Illustrations {
  /** De la plus récente à la plus ancienne. */
  items: Illustration[];
  /** La scène en train d'être dessinée. */
  drawing: string | null;
  /** Pourquoi le dernier dessin n'a pas abouti. */
  error: string | null;
  /** Faux tant qu'aucune clé Gemini n'est enregistrée. */
  hasKey: boolean;
}

export interface SceneRequest {
  scene: string;
  alt: string;
  ratio: Ratio;
}

export const MAX_SCENE = 1000;

/** Une demande utilisable, ou la raison du refus. */
export function readRequest(input: Record<string, unknown>): SceneRequest | string {
  const scene = typeof input.scene === 'string' ? input.scene.trim() : '';
  if (!scene) return 'Décris la scène à dessiner.';
  if (scene.length > MAX_SCENE) return `Scène trop longue : ${MAX_SCENE} caractères au plus.`;
  const ratio = input.ratio ?? RATIOS[0];
  if (!RATIOS.includes(ratio as Ratio)) return `Format inconnu. Choix possibles : ${RATIOS.join(', ')}.`;
  // Sur une seule ligne : un saut de ligne couperait l'image dans le Markdown.
  const alt = (typeof input.alt === 'string' && input.alt.trim() ? input.alt : scene).replace(/\s+/g, ' ').trim();
  return { scene, alt, ratio: ratio as Ratio };
}

/** Le style ne dépend pas de la demande : seule la scène change d'un dessin à l'autre. */
export const toDrawingPrompt = (rules: string, scene: string): string => `${rules}\n\nScene to draw:\n${scene}`;
