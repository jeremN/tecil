import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { createInterface } from 'node:readline';
import type { AgentEvent } from '../core/chat.ts';

export interface ClaudeRun {
  prompt: string;
  system: string;
  cwd: string;
  /** Conversation à reprendre. */
  sessionId: string | null;
  mcp: { name: string; command: string; args: string[] };
  /** Outils de ce serveur MCP : ceux que l'agent peut appeler, et ceux qu'on lui cache. */
  allowed: readonly string[];
  hidden: readonly string[];
}

/** Marques de la session Claude Code qui a lancé le serveur : la nouvelle n'en est pas la suite. */
const INHERITED = ['CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_SSE_PORT'];
/** Lancé hors d'un terminal, le serveur n'a pas toujours ces dossiers dans son PATH. */
const BINS = [join(homedir(), '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin'];
const WEB = ['WebSearch', 'WebFetch'];

export function claudeArgs(run: ClaudeRun): string[] {
  const full = (tool: string) => `mcp__${run.mcp.name}__${tool}`;
  return [
    '-p',
    '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--system-prompt', run.system,
    // Ni terminal ni fichiers : seulement le web et les outils listés. Tout le reste est refusé sans demander.
    '--tools', WEB.join(','),
    '--permission-mode', 'dontAsk',
    '--allowedTools', [...WEB, ...run.allowed.map(full)].join(','),
    ...(run.hidden.length ? ['--disallowedTools', run.hidden.map(full).join(',')] : []),
    '--strict-mcp-config',
    '--mcp-config', JSON.stringify({ mcpServers: { [run.mcp.name]: { command: run.mcp.command, args: run.mcp.args } } }),
    '--setting-sources', 'user',
    ...(run.sessionId ? ['--resume', run.sessionId] : []),
  ];
}

/** Traduit une ligne de `--output-format stream-json`. */
export function readEvents(line: string): AgentEvent[] {
  let e: any;
  try {
    e = JSON.parse(line);
  } catch {
    return [];
  }
  if (e?.parent_tool_use_id) return [];
  if (e?.type === 'system' && e.subtype === 'init') return [{ type: 'session', id: String(e.session_id) }];
  if (e?.type === 'stream_event') {
    const { event } = e;
    if (event?.type === 'content_block_start' && event.content_block?.type === 'text') return [{ type: 'text', text: '\n\n' }];
    if (event?.type === 'content_block_delta' && event.delta?.type === 'text_delta') return [{ type: 'text', text: event.delta.text }];
    return [];
  }
  if (e?.type === 'assistant')
    return (e.message?.content ?? []).filter((b: any) => b.type === 'tool_use').map((b: any): AgentEvent => ({ type: 'tool', name: b.name, input: b.input ?? {} }));
  if (e?.type === 'result') {
    if (!e.is_error) return [{ type: 'done' }];
    const message = [e.result, ...(e.errors ?? [])].filter(Boolean).join('\n') || "Claude Code s'est arrêté sur une erreur.";
    return [{ type: 'error', message, sessionLost: /no conversation found/i.test(message) }];
  }
  return [];
}

/** Lance Claude Code pour une réponse. Finit toujours par un seul `done` ou `error`, sauf après `stop`. */
export function runClaude(run: ClaudeRun, onEvent: (e: AgentEvent) => void): { stop(): void } {
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: [process.env.PATH, ...BINS].filter(Boolean).join(delimiter) };
  for (const key of INHERITED) delete env[key];
  const child = spawn(process.env.TECIL_CLAUDE || 'claude', claudeArgs(run), { cwd: run.cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });

  let over = false;
  let stderr = '';
  const emit = (e: AgentEvent) => {
    if (over) return;
    if (e.type === 'done' || e.type === 'error') over = true;
    onEvent(e);
  };
  const lines = createInterface({ input: child.stdout });
  lines.on('line', (line) => readEvents(line).forEach(emit));
  child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-1000)));
  child.on('error', (err: NodeJS.ErrnoException) =>
    emit({ type: 'error', message: err.code === 'ENOENT' ? 'Claude Code est introuvable. Installe-le, ou donne son chemin dans la variable TECIL_CLAUDE.' : err.message }),
  );
  // `close`, et non `exit` : la dernière ligne peut arriver après la fin du processus.
  child.on('close', () => emit({ type: 'error', message: stderr.trim() || "Claude Code s'est arrêté sans répondre.", sessionLost: /no conversation found/i.test(stderr) }));
  // S'il s'arrête avant d'avoir lu la question, `close` donne la raison.
  child.stdin.on('error', () => {});
  child.stdin.end(run.prompt);

  const kill = () => void child.kill();
  process.once('exit', kill);
  child.on('close', () => process.off('exit', kill));
  return {
    stop() {
      over = true;
      kill();
    },
  };
}
