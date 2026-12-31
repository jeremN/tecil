export interface Message {
  id: string;
  role: 'user' | 'agent';
  text: string;
  /** Passage sélectionné dans l'article au moment de la question. */
  quote?: string;
  /** Ce que l'agent a fait avant de répondre : lire, chercher, proposer. */
  steps?: string[];
  /** Pourquoi la réponse n'est pas allée au bout. */
  error?: string;
  stopped?: boolean;
}

/** Ce que le panneau affiche : les messages terminés, et la réponse en train de s'écrire. */
export interface Chat {
  messages: Message[];
  running: Message | null;
}

export const MAX_TEXT = 20_000;
export const MAX_QUOTE = 4_000;
/** Messages redonnés à l'agent quand il a perdu le fil de la conversation. */
const RECALLED = 20;

/** Ce que fait savoir un agent pendant sa réponse, quel qu'il soit. */
export type AgentEvent =
  | { type: 'session'; id: string }
  | { type: 'text'; text: string }
  | { type: 'tool'; name: string; input: Record<string, unknown> }
  | { type: 'done' }
  | { type: 'error'; message: string; sessionLost?: boolean };

export function addStep(message: Message, step: string): Message {
  const steps = message.steps ?? [];
  return steps.at(-1) === step ? message : { ...message, steps: [...steps, step] };
}

/** Le message tel que l'agent le reçoit : où en est l'auteur, puis sa demande. */
export function toPrompt(question: Message, doc: { id: string; title: string }, recalled: readonly Message[] = []): string {
  const parts = [`Article ouvert dans l'éditeur : ${JSON.stringify(doc.title)}, docId ${doc.id}.`];
  if (recalled.length) {
    const lines = recalled.slice(-RECALLED).map((m) => `${m.role === 'user' ? 'Auteur' : 'Toi'} : ${m.quote ? `(sur le passage « ${m.quote} ») ` : ''}${m.text}`);
    parts.push(`Votre échange jusqu'ici :\n${lines.join('\n\n')}`);
  }
  if (question.quote) parts.push(`Passage sélectionné par l'auteur :\n<passage>\n${question.quote}\n</passage>`);
  return `<contexte>\n${parts.join('\n\n')}\n</contexte>\n\n${question.text}`;
}
