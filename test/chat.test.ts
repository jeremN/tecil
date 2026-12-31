import { describe, expect, it } from 'vitest';
import { claudeArgs, readEvents } from '../src/agent/claude.ts';
import { addStep, toPrompt, type Message } from '../src/core/chat.ts';

const read = (e: unknown) => readEvents(JSON.stringify(e));

describe('sortie de Claude Code', () => {
  it('garde la conversation, le texte et les outils', () => {
    expect(read({ type: 'system', subtype: 'init', session_id: 's' })).toEqual([{ type: 'session', id: 's' }]);
    expect(read({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Oui' } } })).toEqual([{ type: 'text', text: 'Oui' }]);
    expect(read({ type: 'assistant', message: { content: [{ type: 'text', text: 'Oui' }, { type: 'tool_use', name: 'WebSearch', input: { query: 'q' } }] } })).toEqual([
      { type: 'tool', name: 'WebSearch', input: { query: 'q' } },
    ]);
    expect(read({ type: 'result', is_error: false, result: 'Oui' })).toEqual([{ type: 'done' }]);
  });
  it('reconnaît une erreur, et une conversation effacée', () => {
    // `subtype` vaut "success" même quand la connexion a échoué.
    expect(read({ type: 'result', subtype: 'success', is_error: true, result: 'Not logged in' })).toEqual([{ type: 'error', message: 'Not logged in', sessionLost: false }]);
    expect(read({ type: 'result', is_error: true, errors: ['No conversation found with session ID: x'] })).toMatchObject([{ sessionLost: true }]);
  });
  it('ignore la réflexion, les sous-agents et ce qui n’est pas du JSON', () => {
    expect(read({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: '…' } } })).toEqual([]);
    expect(read({ type: 'assistant', parent_tool_use_id: 'a', message: { content: [{ type: 'tool_use', name: 'X' }] } })).toEqual([]);
    expect(readEvents('Warning')).toEqual([]);
  });
});

it("n'ouvre à l'agent que le web et les outils listés", () => {
  const args = claudeArgs({ prompt: '', system: '', cwd: '', sessionId: 's', mcp: { name: 'm', command: 'c', args: [] }, allowed: ['lire'], hidden: ['publier'] });
  const after = (flag: string) => args[args.indexOf(flag) + 1];
  expect(after('--tools')).toBe('WebSearch,WebFetch');
  expect(after('--allowedTools')).toBe('WebSearch,WebFetch,mcp__m__lire');
  expect(after('--disallowedTools')).toBe('mcp__m__publier');
  expect(after('--permission-mode')).toBe('dontAsk');
  expect(after('--resume')).toBe('s');
});

it("donne à l'agent l'article, le passage, et l'échange s'il l'a perdu", () => {
  const question: Message = { id: '1', role: 'user', text: '/clear raccourcis', quote: 'Un passage' };
  const prompt = toPrompt(question, { id: 'abcd1234', title: 'Titre' });
  expect(prompt).toMatch(/docId abcd1234[^]*Un passage[^]*<\/contexte>\n\n\/clear raccourcis$/);
  expect(prompt).not.toContain('échange');
  expect(toPrompt(question, { id: 'a', title: 'T' }, [{ id: '0', role: 'agent', text: 'Avant' }])).toContain('Toi : Avant');
});

it('ne répète pas une étape', () => {
  const m = addStep(addStep({ id: '1', role: 'agent', text: '' }, 'Lit'), 'Lit');
  expect(addStep(m, 'Écrit').steps).toEqual(['Lit', 'Écrit']);
});
