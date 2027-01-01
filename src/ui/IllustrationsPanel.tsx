import { useRef } from 'react';
import { MAX_SCENE, RATIOS, type Illustration, type Illustrations, type Ratio } from '../core/illustration.ts';

export interface IllustrationsPanelProps extends Illustrations {
  /** Faux tant qu'aucun article n'est ouvert. */
  ready: boolean;
  draft: string;
  ratio: Ratio;
  onDraft(text: string): void;
  onRatio(ratio: Ratio): void;
  onDraw(): void;
  onInsert(item: Illustration): void;
  onReuse(item: Illustration): void;
  onRemove(item: Illustration): void;
}

export function IllustrationsPanel({ ready, items, drawing, error, hasKey, draft, ratio, onDraft, onRatio, onDraw, onInsert, onReuse, onRemove }: IllustrationsPanelProps) {
  const input = useRef<HTMLTextAreaElement>(null);

  if (!ready) {
    return (
      <div className="il-empty">
        <strong>Pas d’article ouvert</strong>
        <span>Ouvre un article pour l’illustrer.</span>
      </div>
    );
  }

  const canDraw = draft.trim() !== '' && drawing === null;
  return (
    <div className="il">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canDraw) onDraw();
        }}
      >
        <label htmlFor="il-scene">Que montre le dessin ?</label>
        <textarea
          id="il-scene"
          ref={input}
          rows={4}
          maxLength={MAX_SCENE}
          value={draft}
          placeholder="Le personnage arrose une accolade plantée dans un pot."
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => {
            // Les raccourcis de l'éditeur ne doivent pas réagir à ce qu'on écrit ici.
            if (e.key !== 'Escape') e.nativeEvent.stopPropagation();
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (canDraw) onDraw();
            }
          }}
        />
        <div className="il-actions">
          <label>
            Format{' '}
            <select value={ratio} onChange={(e) => onRatio(e.target.value as Ratio)}>
              {RATIOS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          <button type="submit" disabled={!canDraw}>
            Dessiner
          </button>
        </div>
        <p className="il-note">Le style est fixe : décris seulement la scène. Chaque dessin est facturé par Google sur ta clé.</p>
        {!hasKey && (
          <p className="il-key">
            <strong>Il manque une clé Gemini</strong>{' '}
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
              Crée-la chez Google
            </a>
            , avec la facturation active, puis colle-la dans Settings &gt; Plugins &gt; Tecil.
          </p>
        )}
      </form>

      <div role="status">
        {drawing !== null && (
          <p className="il-drawing">
            <strong>Dessin en cours…</strong> {drawing}
          </p>
        )}
      </div>
      {error && (
        <p className="il-error" role="alert">
          <strong>Pas de dessin</strong> {error}
        </p>
      )}

      {items.length > 0 ? (
        <ul>
          {items.map((i) => (
            <li key={i.id}>
              <img src={i.src} alt={i.alt} loading="lazy" style={{ aspectRatio: i.ratio.replace(':', ' / ') }} />
              <p>{i.scene}</p>
              <div className="il-buttons">
                <button onClick={() => onInsert(i)}>Insérer</button>
                <button
                  onClick={() => {
                    onReuse(i);
                    input.current?.focus();
                  }}
                >
                  Reprendre
                </button>
                <a href={i.src} download>
                  Télécharger
                </a>
                <button onClick={() => onRemove(i)}>Retirer</button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        drawing === null && !error && <p className="il-note">Pas d’idée ? Demandes-en à l’agent dans le Chat : il peut aussi lancer le dessin.</p>
      )}
    </div>
  );
}
