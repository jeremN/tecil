import { describe, expect, it } from 'vitest';
import { geminiBody, geminiError, readDrawing } from '../src/agent/gemini.ts';
import { readRequest, toDrawingPrompt } from '../src/core/illustration.ts';
import { RULES } from '../src/house-style/index.ts';

describe('demande', () => {
  it('complète le format et la description', () => {
    expect(readRequest({ scene: ' Il pousse\nune caisse. ' })).toEqual({ scene: 'Il pousse\nune caisse.', alt: 'Il pousse une caisse.', ratio: '16:9' });
    expect(readRequest({ scene: 'x', alt: 'Une caisse', ratio: '1:1' })).toEqual({ scene: 'x', alt: 'Une caisse', ratio: '1:1' });
  });
  it('refuse une scène vide ou trop longue, et un format inconnu', () => {
    expect(readRequest({})).toMatch(/Décris/);
    expect(readRequest({ scene: 'x'.repeat(1001) })).toMatch(/trop longue/);
    expect(readRequest({ scene: 'x', ratio: '7:3' })).toMatch(/Format inconnu/);
  });
});

describe('Gemini', () => {
  it('reçoit les références, puis le style et la scène', () => {
    const { contents, generationConfig } = geminiBody({ prompt: toDrawingPrompt(RULES, 'Une caisse'), references: ['AA', 'BB'], ratio: '4:3' });
    const parts = contents[0]!.parts;
    expect(parts.slice(0, 2)).toEqual(['AA', 'BB'].map((data) => ({ inlineData: { mimeType: 'image/png', data } })));
    expect(parts[2]).toEqual({ text: `${RULES}\n\nScene to draw:\nUne caisse` });
    expect(generationConfig.imageConfig.aspectRatio).toBe('4:3');
  });
  it("garde l'image finale, pas les essais", () => {
    const part = (text: string, extra = {}) => ({ inlineData: { mimeType: 'image/jpeg', data: Buffer.from(text).toString('base64') }, ...extra });
    const drawing = readDrawing({ candidates: [{ content: { parts: [part('essai', { thought: true }), { text: 'Voici' }, part('finale')] } }] });
    expect(drawing.bytes.toString()).toBe('finale');
    expect(drawing.extension).toBe('jpg');
  });
  it('dit pourquoi il n’y a pas d’image', () => {
    expect(() => readDrawing({ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } })).toThrow(/Reformule/);
    expect(() => readDrawing({ candidates: [{ finishReason: 'IMAGE_SAFETY' }] })).toThrow(/Reformule/);
    expect(() => readDrawing({ candidates: [{ finishReason: 'NO_IMAGE' }] })).toThrow(/NO_IMAGE/);
    expect(() => readDrawing(null)).toThrow(/pas rendu d'image/);
  });
  it('explique les erreurs', () => {
    expect(geminiError(400, { error: { message: 'API key not valid. Please pass a valid API key.' } })).toMatch(/refuse la clé/);
    expect(geminiError(429, { error: { message: 'Quota exceeded' } })).toMatch(/facturation/);
    expect(geminiError(503, null)).toMatch(/indisponible/);
    expect(geminiError(404, { error: { message: 'model not found' } })).toMatch(/model not found/);
  });
});
