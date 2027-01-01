import herdr from './references/diving-into-herdr.png';
import evals from './references/from-logs-to-evals.png';
import learningGo from './references/learning-go-in-2026.png';

/** Modèle conseillé par Google au 31 décembre 2026 : https://ai.google.dev/gemini-api/docs/deprecations */
export const MODEL = 'gemini-nano-banana-2.1';

/** Des dessins déjà publiés sur jeremn.dev, joints à chaque demande. PNG en base64. */
export const REFERENCES: readonly string[] = [evals, learningGo, herdr];

/** En anglais : les modèles d'image le suivent mieux. La scène, elle, peut rester en français. */
export const RULES = `Draw one illustration for a blog article, as if the author of the reference images had drawn it.

The reference images define the style and the character. Do not reuse their scenes, layouts or objects unless the scene below asks for them.

Style:
- Flat drawing on a plain, pure white (#FFFFFF) background. No frame, ground, shadow, gradient, texture or 3D rendering.
- Hand-drawn outlines in dark navy ink (#071B46), slightly irregular, of even medium thickness, with rounded ends. Objects are filled with white and keep only the details needed to recognize them.
- The character is a solid navy (#071B46) rounded blob with two small white eyes, no mouth, two short legs and thin arms when it needs them. It is busy doing something, calm and a little puzzled. No clothes, no hair, no human faces.
- Orange-red (#DB461D) is the only bright accent, on the one or two small elements that carry the idea. A muted blue (#5087AF) may fill one object. No other color.
- One idea, one visual metaphor, few elements, a lot of empty space. The whole drawing fits inside the frame and stays readable at small size.
- No words, letters, digits, logo or signature. Written lines are short wavy strokes.`;
