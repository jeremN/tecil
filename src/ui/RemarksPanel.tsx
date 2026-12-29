import { useEffect, useRef, useState } from 'react';
import { KINDS, type Kind, type Remark, type Status } from '../core/remark.ts';

/** Où en est le passage visé dans le texte affiché. */
export type Placement = 'exact' | 'edited' | 'lost';

export interface RemarkView extends Remark {
  placement: Placement;
}

export interface RemarksPanelProps {
  /** Dans l'ordre du texte. */
  remarks: RemarkView[];
  activeId: string | null;
  onSelect(id: string): void;
  onStatus(id: string, status: Status): void;
}

const LABELS: Record<Kind, string> = { fond: 'Fond', style: 'Style', source: 'Source' };

export function RemarksPanel({ remarks, activeId, onSelect, onStatus }: RemarksPanelProps) {
  const [kind, setKind] = useState<Kind | null>(null);
  const open = remarks.filter((r) => r.status === 'open');
  const closed = remarks.filter((r) => r.status !== 'open');
  const shown = kind ? open.filter((r) => r.kind === kind) : open;

  if (!remarks.length) {
    return (
      <div className="rq-empty">
        <strong>Pas encore de remarque</strong>
        <span>Demande une relecture à ton agent, par exemple : « Relis cet article et pose tes remarques en marge. »</span>
      </div>
    );
  }

  return (
    <div className="rq">
      <div className="rq-filters" role="group" aria-label="Filtrer les remarques">
        <button aria-pressed={kind === null} onClick={() => setKind(null)}>
          Toutes {open.length}
        </button>
        {KINDS.map((k) => {
          const count = open.filter((r) => r.kind === k).length;
          return (
            <button key={k} aria-pressed={kind === k} disabled={!count} onClick={() => setKind(k)}>
              {LABELS[k]} {count}
            </button>
          );
        })}
      </div>
      {!shown.length && <p className="rq-none">{open.length ? 'Aucune remarque de ce type.' : 'Tout est traité.'}</p>}
      <ul className="rq-list">
        {shown.map((r) => (
          <Card key={r.id} remark={r} active={r.id === activeId} onSelect={onSelect} onStatus={onStatus} />
        ))}
      </ul>
      {closed.length > 0 && (
        <details className="rq-closed">
          <summary>Classées {closed.length}</summary>
          <ul>
            {closed.map((r) => (
              <li key={r.id}>
                <span>
                  {r.status === 'done' ? 'Traitée' : 'Ignorée'} : {r.body}
                </span>
                <button onClick={() => onStatus(r.id, 'open')}>Rouvrir</button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Card({ remark: r, active, onSelect, onStatus }: { remark: RemarkView; active: boolean } & Pick<RemarksPanelProps, 'onSelect' | 'onStatus'>) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  return (
    <li ref={ref} className="rq-card" data-kind={r.kind} data-active={active || undefined}>
      <button className="rq-go" disabled={r.placement === 'lost'} onClick={() => onSelect(r.id)}>
        <span className="rq-kind">{LABELS[r.kind]}</span>
        <q>{r.anchor.quote}</q>
      </button>
      <p>{r.body}</p>
      {r.placement === 'edited' && <p className="rq-note">Passage retouché depuis</p>}
      {r.placement === 'lost' && <p className="rq-note">Passage réécrit ou supprimé</p>}
      <div className="rq-actions">
        <button onClick={() => onStatus(r.id, 'done')}>Traitée</button>
        <button onClick={() => onStatus(r.id, 'ignored')}>Ignorer</button>
      </div>
    </li>
  );
}
