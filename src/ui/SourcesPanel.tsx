import { useEffect, useRef } from 'react';
import type { Placement } from '../core/anchor.ts';
import type { Source } from '../core/source.ts';

export interface SourceView extends Source {
  placement: Placement;
  /** Ouvre la note dans l'application de l'auteur. */
  noteUrl: string | null;
}

/** Où l'agent cherche en premier, et ce qui l'en empêche. */
export interface SecondBrain {
  root: string;
  excluded: string[];
  notes: number;
  problem: string | null;
}

export interface SourcesPanelProps {
  /** Dans l'ordre du texte. */
  sources: SourceView[];
  activeId: string | null;
  /** null tant qu'on ne sait pas. */
  brain: SecondBrain | null;
  onSelect(id: string): void;
  onRemoved(id: string, removed: boolean): void;
}

export function SourcesPanel({ sources, activeId, brain, onSelect, onRemoved }: SourcesPanelProps) {
  const kept = sources.filter((s) => !s.removed);
  const removed = sources.filter((s) => s.removed);
  return (
    <div className="sr">
      {!sources.length && (
        <div className="sr-empty">
          <strong>Pas encore de source</strong>
          <span>Demande-les à ton agent, par exemple : « Trouve des sources pour cet article, d’abord dans mes notes. »</span>
        </div>
      )}
      <ul>
        {kept.map((s) => (
          <Card key={s.id} source={s} active={s.id === activeId} onSelect={onSelect} onRemoved={onRemoved} />
        ))}
      </ul>
      {removed.length > 0 && (
        <details className="sr-removed">
          <summary>Retirées {removed.length}</summary>
          <ul>
            {removed.map((s) => (
              <li key={s.id}>
                <span>{s.title}</span>
                <button onClick={() => onRemoved(s.id, false)}>Remettre</button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {brain && <Brain {...brain} />}
    </div>
  );
}

function Brain({ root, excluded, notes, problem }: SecondBrain) {
  if (problem) return <p className="sr-brain sr-problem">{problem}</p>;
  return (
    <p className="sr-brain">
      {notes.toLocaleString('fr')} {notes > 1 ? 'notes' : 'note'} dans {root}
      {excluded.length > 0 && <>. Laissés de côté : {excluded.join(', ')}</>}
    </p>
  );
}

function Card({ source: s, active, onSelect, onRemoved }: { source: SourceView; active: boolean } & Pick<SourcesPanelProps, 'onSelect' | 'onRemoved'>) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  return (
    <li ref={ref} className="sr-card" data-active={active || undefined}>
      <button className="sr-go" disabled={s.placement === 'lost'} onClick={() => onSelect(s.id)}>
        <q>{s.anchor.quote}</q>
      </button>
      {s.placement === 'edited' && <p className="sr-note">Phrase retouchée depuis : la source l’appuie-t-elle encore ?</p>}
      {s.placement === 'lost' && <p className="sr-note">Phrase réécrite ou supprimée</p>}
      <p className="sr-title">{s.title}</p>
      <blockquote>{s.excerpt}</blockquote>
      <p>{s.why}</p>
      <p className="sr-note">{s.note ? 'Extrait retrouvé dans ta note' : 'Extrait cité par l’agent, à vérifier sur la page'}</p>
      <div className="sr-actions">
        {s.noteUrl && <a href={s.noteUrl}>Ouvrir la note</a>}
        {s.url && (
          <a href={s.url} target="_blank" rel="noreferrer">
            Ouvrir {new URL(s.url).hostname.replace(/^www\./, '')}
          </a>
        )}
        <button onClick={() => onRemoved(s.id, true)}>Retirer</button>
      </div>
    </li>
  );
}
