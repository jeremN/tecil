import { memo, useEffect, useLayoutEffect, useRef } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Chat, Message } from '../core/chat.ts';

export interface ChatPanelProps extends Chat {
  /** Faux tant qu'aucun article n'est ouvert. */
  ready: boolean;
  draft: string;
  /** Passage sélectionné dans l'article, joint au prochain message. */
  quote: string;
  onDraft(text: string): void;
  onDropQuote(): void;
  onSend(text: string): void;
  onStop(): void;
  onReset(): void;
}

const IDEAS = ['Relis cet article et pose tes remarques en marge.', 'Trouve des sources pour cet article, d’abord dans mes notes.', 'Propose-moi trois titres.'];

export function ChatPanel({ ready, messages, running, draft, quote, onDraft, onDropQuote, onSend, onStop, onReset }: ChatPanelProps) {
  const log = useRef<HTMLDivElement>(null);
  /** On suit la réponse, sauf si l'auteur est remonté lire plus haut. */
  const following = useRef(true);
  useLayoutEffect(() => {
    if (following.current) log.current?.scrollTo(0, log.current.scrollHeight);
  }, [messages, running]);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => input.current?.focus({ preventScroll: true }), [ready]);

  if (!ready) {
    return (
      <div className="ch-empty">
        <strong>Pas d’article ouvert</strong>
        <span>Ouvre un article pour en parler avec l’agent.</span>
      </div>
    );
  }

  const send = (text: string) => {
    if (!text.trim() || running) return;
    following.current = true;
    onSend(text);
  };

  return (
    <div className="ch">
      {messages.length > 0 && (
        <div className="ch-head">
          <button onClick={onReset}>Nouvelle conversation</button>
        </div>
      )}
      <div
        ref={log}
        className="ch-log"
        role="log"
        aria-label="Conversation"
        tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget;
          following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {!messages.length && !running && (
          <div className="ch-ideas">
            <strong>Parle de ton article avec l’agent</strong>
            <span>Il le lit, cherche des sources, pose des remarques. Ses réécritures attendent toujours ta validation.</span>
            {IDEAS.map((idea) => (
              <button key={idea} onClick={() => send(idea)}>
                {idea}
              </button>
            ))}
          </div>
        )}
        {messages.map((m) => (
          <Bubble key={m.id} message={m} />
        ))}
        {running && <Bubble message={running} live />}
      </div>
      <form
        className="ch-form"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        {quote && (
          <div className="ch-quote">
            <q>{quote}</q>
            <button type="button" aria-label="Ne pas joindre le passage" onClick={onDropQuote}>
              ×
            </button>
          </div>
        )}
        <textarea
          ref={input}
          rows={3}
          value={draft}
          aria-label="Message à l’agent"
          placeholder={quote ? 'Que faire de ce passage ?' : 'Une question, une demande…'}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => {
            // Les raccourcis de l'éditeur ne doivent pas réagir à ce qu'on écrit ici.
            if (e.key !== 'Escape') e.nativeEvent.stopPropagation();
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(draft);
            }
          }}
        />
        <div className="ch-actions">
          {running ? (
            <button type="button" onClick={onStop}>
              Arrêter
            </button>
          ) : (
            <button type="submit" disabled={!draft.trim()}>
              Envoyer
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

const Bubble = memo(function Bubble({ message: m, live = false }: { message: Message; live?: boolean }) {
  if (m.role === 'user') {
    return (
      <div className="ch-user">
        {m.quote && <q>{m.quote}</q>}
        <p>{m.text}</p>
      </div>
    );
  }
  return (
    <div className="ch-agent" data-live={live || undefined}>
      {m.steps && (
        <ul className="ch-steps">
          {m.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      )}
      {m.text && <Reply text={m.text} />}
      {live && <p className="ch-note">{m.text ? 'Écrit…' : 'Réfléchit…'}</p>}
      {m.stopped && <p className="ch-note">Réponse arrêtée</p>}
      {m.error && (
        <p className="ch-error">
          <strong>Pas de réponse complète</strong> {m.error}
        </p>
      )}
    </div>
  );
});

const PLUGINS = [remarkGfm];
/** Pas d'images : une page web lue par l'agent pourrait s'en servir pour faire sortir du texte vers son site. */
function Reply({ text }: { text: string }) {
  return (
    <div className="ch-text">
      <Markdown
        remarkPlugins={PLUGINS}
        disallowedElements={['img']}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}
