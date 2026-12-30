import serifItalic from '@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-italic.woff2';
import serif from '@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2';
import type { Template } from '../../core/template.ts';
import { check } from './rules.ts';
import css from './style.css';
import settings from './template.json';

export const medium: Template = {
  ...settings,
  css,
  check,
  fonts: [
    { family: 'Source Serif 4 Variable', url: serif, weight: '200 900', style: 'normal' },
    { family: 'Source Serif 4 Variable', url: serifItalic, weight: '200 900', style: 'italic' },
  ],
};
