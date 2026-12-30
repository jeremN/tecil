import geistItalic from '@fontsource-variable/geist/files/geist-latin-wght-italic.woff2';
import geist from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2';
import geistMono from '@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2';
import newsreader from '@fontsource-variable/newsreader/files/newsreader-latin-wght-normal.woff2';
import type { Template } from '../../core/template.ts';
import { check } from './rules.ts';
import css from './style.css';
import settings from './template.json';

export const jeremnDev: Template = {
  ...settings,
  css,
  check,
  fonts: [
    { family: 'Geist Variable', url: geist, weight: '100 900', style: 'normal' },
    { family: 'Geist Variable', url: geistItalic, weight: '100 900', style: 'italic' },
    { family: 'Geist Mono Variable', url: geistMono, weight: '100 900', style: 'normal' },
    { family: 'Newsreader Variable', url: newsreader, weight: '200 800', style: 'normal' },
  ],
};
