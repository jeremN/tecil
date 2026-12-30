import type { Template } from '../core/template.ts';
import { jeremnDev } from './jeremn-dev/index.ts';
import { medium } from './medium/index.ts';

/** Ajouter une destination : un dossier comme ceux-ci, et une ligne ici. */
export const TEMPLATES: readonly Template[] = [jeremnDev, medium];
