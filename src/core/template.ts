import type { Article, Block } from './article.ts';

/**
 * `block`  : la publication échouera, ou perdra du texte ;
 * `change` : le rendu ne sera pas celui de l'éditeur, l'aperçu le montre ;
 * `todo`   : un geste à faire à la main au moment de publier.
 */
export type AlertLevel = 'block' | 'change' | 'todo';
export interface Alert {
  level: AlertLevel;
  message: string;
}

export interface Checked {
  /** L'article tel que la plateforme l'affichera. */
  blocks: Block[];
  alerts: Alert[];
}

export interface FontFile {
  family: string;
  url: string;
  weight: string;
  style: 'normal' | 'italic';
}

export interface Template {
  id: string;
  name: string;
  /** Largeur de la page en pixels, marges comprises. */
  width: number;
  /** Sert au temps de lecture affiché. */
  wordsPerMinute: number;
  /** Texte du bouton de copie, quand la plateforme n'a pas d'autre entrée. */
  copyLabel?: string;
  css: string;
  fonts: FontFile[];
  check(article: Article): Checked;
}

export const count = (n: number, one: string, many: string): string => `${n} ${n > 1 ? many : one}`;

/** Un lien que seul l'éditeur sait ouvrir. */
export const isLocalLink = (href: string): boolean => !/^(https?:|mailto:|#|\/(?!\/))/i.test(href);

/** Une image servie par l'éditeur, absente du web. */
export const isLocalImage = (src: string): boolean => !/^(https?:|data:)/i.test(src);
