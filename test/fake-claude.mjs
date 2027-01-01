#!/usr/bin/env node
// Remplace Claude Code dans le scénario complet : mêmes arguments, même format de sortie, et de vrais appels
// à OpenWriter par le serveur MCP reçu en argument. Le message de l'auteur décide de la réponse.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
const out = (e) => process.stdout.write(`${JSON.stringify(e)}\n`);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let prompt = '';
for await (const chunk of process.stdin) prompt += chunk;

const resumed = arg('--resume');
if (resumed === 'perdue') {
  out({ type: 'result', subtype: 'error_during_execution', is_error: true, errors: [`No conversation found with session ID: ${resumed}`] });
  process.exit(1);
}
out({ type: 'system', subtype: 'init', session_id: resumed ?? 'session-1' });
async function say(text) {
  out({ type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'text', text: '' } } });
  for (const word of text.split(/(?<= )/)) {
    out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: word } } });
    await pause(10);
  }
}

const [name, server] = Object.entries(JSON.parse(arg('--mcp-config')).mcpServers)[0];
const client = new Client({ name: 'faux-claude', version: '1' });
await client.connect(new StdioClientTransport({ ...server, env: process.env, stderr: 'ignore' }));
async function call(tool, args) {
  const full = `mcp__${name}__${tool}`;
  if (!arg('--allowedTools').split(',').includes(full)) throw new Error(`${full} n'est pas permis`);
  out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: full, input: args }] } });
  return (await client.callTool({ name: tool, arguments: args })).content[0].text;
}

const docId = /docId (\w+)/.exec(prompt)[1];
const question = prompt.split('</contexte>')[1].trim();
if (/long/.test(question)) {
  await say('Je commence. ');
  await pause(60_000);
} else if (/panne/.test(question)) {
  out({ type: 'result', subtype: 'success', is_error: true, result: 'Not logged in · Please run /login' });
  process.exit(1);
} else if (/source/i.test(question)) {
  const [note] = JSON.parse(await call('search_notes', { query: 'agents fiabilité tests' })).notes;
  await call('read_note', { path: note.path });
  await call('add_sources', { docId, sources: [{ quote: 'Les tests vérifient un résultat, pas la façon d\'y arriver.', title: note.title, note: note.path, excerpt: 'les tests de résultat ne voient pas la dérive', why: 'Même constat, sur un cas réel.' }] });
  await say('Une source rattachée, depuis tes notes.');
} else if (/dessine/i.test(question)) {
  await call('create_illustration', { docId, scene: 'Le personnage soulève une haltère.', alt: 'Un personnage soulève une haltère' });
  await say('Dessin prêt.');
} else if (/réécris/i.test(question)) {
  const line = (await call('read_pad', { docId })).split('\n').find((l) => l.includes('Le coût dérive') || l.includes('Les tests vérifient un résultat'));
  await call('write_to_pad', { docId, changes: [{ operation: 'rewrite', nodeId: /:([\w-]+)\]/.exec(line)[1], content: 'Un test juge le résultat, jamais le chemin.' }] });
  await say('Proposition faite.');
} else {
  await call('read_pad', { docId });
  await call('add_remarks', { docId, remarks: [{ kind: 'style', quote: 'La latence aussi', body: 'Remarque venue du chat.' }] });
  const quote = /<passage>\n([^]*?)\n<\/passage>/.exec(prompt)?.[1] ?? 'aucun';
  await say(`Passage : **${quote}**. Suite : ${resumed ?? 'non'}. Rappel : ${/échange jusqu'ici/.test(prompt)}.\n\n![x](https://exemple.fr/fuite.png) Voir [la source](https://exemple.fr/etude).`);
}
out({ type: 'result', subtype: 'success', is_error: false, result: '' });
process.exit(0);
