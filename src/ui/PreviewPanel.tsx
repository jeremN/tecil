import { useEffect, useMemo, useRef } from 'react';
import type { Article } from '../core/article.ts';
import { blocksHtml, pageHtml } from '../core/html.ts';
import type { AlertLevel, Template } from '../core/template.ts';

export interface PreviewPanelProps {
  article: Article | null;
  /** Propositions de l'agent encore à valider, comptées comme acceptées dans l'aperçu. */
  pending: number;
  templates: readonly Template[];
  selectedId: string;
  dark: boolean;
  onSelect(id: string): void;
  onCopy(html: string): void;
}

const LEVELS: Array<[AlertLevel, string]> = [['block', 'Bloquant'], ['change', 'Rendu différent'], ['todo', 'À faire']];

export function PreviewPanel({ article, pending, templates, selectedId, dark, onSelect, onCopy }: PreviewPanelProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const template = templates.find((t) => t.id === selectedId) ?? templates[0]!;
  const checked = useMemo(() => article && template.check(article), [article, template]);
  const html = useMemo(() => (article && checked ? pageHtml(article, checked.blocks, template.wordsPerMinute, new Date()) : ''), [article, checked, template]);

  if (!article || !checked) {
    return (
      <div className="ap-empty">
        <strong>Pas d’article ouvert</strong>
        <span>Ouvre un article pour voir son aperçu.</span>
      </div>
    );
  }

  const copy = () => {
    const title = blocksHtml(article.title ? [{ type: 'heading', level: 1, content: [{ type: 'text', text: article.title, marks: [] }] }] : []);
    onCopy(title + blocksHtml(checked.blocks, { imagesAsText: true }));
  };

  return (
    <div className="ap">
      <div className="ap-bar">
        <div className="ap-templates" role="group" aria-label="Destination de l’aperçu">
          {templates.map((t) => (
            <button key={t.id} aria-pressed={t === template} onClick={() => onSelect(t.id)}>
              {t.name}
            </button>
          ))}
        </div>
        <div className="ap-actions">
          <button onClick={() => (dialog.current?.showModal(), body.current?.scrollTo(0, 0))}>Agrandir</button>
          {template.copyLabel && <button onClick={copy}>{template.copyLabel}</button>}
        </div>
      </div>
      {pending > 0 && <p className="ap-pending">Aperçu avec {pending > 1 ? `les ${pending} propositions en attente acceptées` : 'la proposition en attente acceptée'}.</p>}
      {checked.alerts.length > 0 && (
        <ul className="ap-alerts" aria-label="Alertes">
          {LEVELS.flatMap(([level, label]) =>
            checked.alerts
              .filter((a) => a.level === level)
              .map((a) => (
                <li key={a.message} data-level={level}>
                  <strong>{label}</strong> {a.message}
                </li>
              )),
          )}
        </ul>
      )}
      <Page template={template} html={html} dark={dark} />
      {/* Échap ferme la fenêtre, pas le panneau qui la contient. */}
      <dialog ref={dialog} className="ap-dialog" aria-label={`Aperçu ${template.name}`} onKeyDown={(e) => e.key === 'Escape' && e.nativeEvent.stopPropagation()} onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
        <div className="ap-dialog-head">
          <strong>{template.name}</strong>
          <button onClick={() => dialog.current?.close()}>Fermer</button>
        </div>
        <div ref={body} className="ap-dialog-body" tabIndex={0}>
          <Page template={template} html={html} dark={dark} />
        </div>
      </dialog>
    </div>
  );
}

const loaded = new Set<string>();
/** Un shadow DOM ne peut pas déclarer ses polices : elles vont sur le document, au premier usage. */
function loadFonts(template: Template): void {
  for (const f of template.fonts) {
    const id = `${f.family} ${f.style}`;
    if (loaded.has(id)) continue;
    loaded.add(id);
    document.fonts.add(new FontFace(f.family, `url(${f.url})`, { weight: f.weight, style: f.style }));
  }
}

/** La page dans un shadow DOM : ni le CSS de l'éditeur ni celui du template ne débordent l'un sur l'autre. */
function Page({ template, html, dark }: { template: Template; html: string; dark: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    loadFonts(template);
    const root = host.current!.shadowRoot ?? host.current!.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${template.css}</style><div style="container-type:inline-size;--page-width:${template.width}px">${html}</div>`;
  }, [template, html]);
  return <div ref={host} className="ap-page" style={{ colorScheme: dark ? 'dark' : 'light' }} data-template={template.id} />;
}
