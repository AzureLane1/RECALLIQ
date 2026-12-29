import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  FileImage,
  Play,
  Printer,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import type {
  AppSettings,
  ExtractedFigure,
  StudyMaterial,
  StudyNoteDocument,
} from '../types';
import { exportNotesToMarkdown } from '../lib/noteMaker';
import { extractFiguresOnlyFromFile } from '../lib/fileParser';

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function NotesView({
  material,
  notes,
  settings,
  isGenerating,
  onBack,
  onRegenerate,
  onUpdateNotes,
  onAttachFigures,
  onRemoveFigure,
  onUpdateFigureCaption,
  onQuizTopic,
  onNotify,
}: {
  material: StudyMaterial;
  notes: StudyNoteDocument;
  settings: AppSettings;
  isGenerating: boolean;
  onBack: () => void;
  onRegenerate: (useAi: boolean) => void;
  onUpdateNotes: (next: StudyNoteDocument) => void;
  onAttachFigures: (figures: ExtractedFigure[]) => void;
  onRemoveFigure: (figureId: string) => void;
  onUpdateFigureCaption: (figureId: string, caption: string) => void;
  onQuizTopic: (topicId: string) => void;
  onNotify: (msg: string, tone?: 'ok' | 'err' | 'info') => void;
}) {
  const [selectedTopicId, setSelectedTopicId] = useState<string>('all');
  const [zoomFig, setZoomFig] = useState<ExtractedFigure | null>(null);
  const [extractBusy, setExtractBusy] = useState(false);
  const [extractProgress, setExtractProgress] = useState('');
  const zoomDlgRef = useRef<HTMLDialogElement>(null);
  const figFileRef = useRef<HTMLInputElement>(null);

  const figures = useMemo(() => material.figures ?? [], [material.figures]);
  const figMap = useMemo(() => new Map(figures.map((f) => [f.id, f])), [figures]);

  useEffect(() => {
    const dlg = zoomDlgRef.current;
    if (!dlg) return;
    if (zoomFig && !dlg.open) dlg.showModal();
    if (!zoomFig && dlg.open) dlg.close();
  }, [zoomFig]);

  const visibleSections = useMemo(
    () =>
      selectedTopicId === 'all'
        ? notes.sections
        : notes.sections.filter((s) => s.topicId === selectedTopicId),
    [notes.sections, selectedTopicId]
  );

  const aiReady = settings.aiProvider !== 'local' && Boolean(settings.aiApiKey.trim());

  const handlePersonalNoteChange = (sectionId: string, val: string) => {
    onUpdateNotes({
      ...notes,
      updatedAt: Date.now(),
      sections: notes.sections.map((s) => (s.id === sectionId ? { ...s, personalNote: val } : s)),
    });
  };

  const handleExtractFromFile = async (file: File) => {
    setExtractBusy(true);
    setExtractProgress('Scanning document for figures & diagrams…');
    try {
      const extracted = await extractFiguresOnlyFromFile(file, (msg) => setExtractProgress(msg));
      if (extracted.length === 0) {
        onNotify('No embedded diagram images found in this file.', 'info');
      } else {
        onAttachFigures(extracted);
        onNotify(`Extracted ${extracted.length} figure${extracted.length > 1 ? 's' : ''} and linked them to chapters!`, 'ok');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to extract figures.', 'err');
    } finally {
      setExtractBusy(false);
      setExtractProgress('');
    }
  };

  return (
    <div className="stack-lg">
      {/* Compact Editorial Toolbar */}
      <div className="notes-toolbar no-print">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
              <ArrowLeft size={16} aria-hidden="true" />
              Back to File
            </button>
            <span className="badge badge-neutral">
              {notes.origin === 'ai_enhanced' ? 'AI Refined' : 'Local Extraction'}
            </span>
            <span className="badge badge-neutral tabular">
              {notes.sections.length} chapters • {figures.length} figure{figures.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="row-wrap" style={{ gap: '0.45rem' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={extractBusy}
              onClick={() => figFileRef.current?.click()}
            >
              <FileImage size={15} aria-hidden="true" />
              {extractBusy ? extractProgress || 'Extracting…' : figures.length > 0 ? 'Re-extract Figures' : 'Extract Figures'}
            </button>
            <input
              ref={figFileRef}
              type="file"
              accept=".pdf,.docx,.pptx"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleExtractFromFile(f);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={isGenerating}
              onClick={() => onRegenerate(false)}
            >
              <RefreshCw size={14} aria-hidden="true" />
              Rebuild
            </button>

            {aiReady ? (
              <button
                type="button"
                className="btn btn-soft btn-sm"
                disabled={isGenerating}
                onClick={() => onRegenerate(true)}
              >
                <Sparkles size={14} aria-hidden="true" />
                {isGenerating ? 'Refining…' : 'AI Refine'}
              </button>
            ) : null}

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                downloadText(
                  `${material.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-notes.md`,
                  exportNotesToMarkdown(notes, figures),
                  'text/markdown;charset=utf-8'
                );
                onNotify('Exported Markdown study notes.', 'ok');
              }}
            >
              <Download size={14} aria-hidden="true" />
              Markdown
            </button>

            <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
              <Printer size={14} aria-hidden="true" />
              Print / PDF
            </button>
          </div>
        </div>
      </div>

      {/* Prompt for existing PDFs uploaded before figure extraction */}
      {figures.length === 0 && (material.fileType === 'pdf' || material.fileType === 'docx' || material.fileType === 'pptx') ? (
        <div className="feedback-box feedback-info no-print" style={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <span className="text-sm">
            <strong>Include original figures:</strong> This file was uploaded before figure cropping was enabled. Select the original <code>.{material.fileType}</code> once to cut out diagrams & screenshots directly into each chapter note.
          </span>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={extractBusy}
            onClick={() => figFileRef.current?.click()}
          >
            <FileImage size={14} aria-hidden="true" />
            Attach .{material.fileType.toUpperCase()} for Figures
          </button>
        </div>
      ) : null}

      {/* Editorial Two-Column Layout (Chapter Index + Clean Paper Sheet) */}
      <div className="notes-layout">
        {/* Chapter Jump Index */}
        <aside className="notes-toc no-print" aria-label="Chapters index">
          <div className="text-xs fw-700 text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.06em', marginBlockEnd: '0.5rem' }}>
            Contents
          </div>
          <nav className="stack-sm" style={{ gap: '0.2rem' }}>
            <button
              type="button"
              className={`notes-toc-btn ${selectedTopicId === 'all' ? 'is-active' : ''}`}
              onClick={() => setSelectedTopicId('all')}
            >
              <span>All Chapters</span>
              <span className="text-xs text-muted tabular">{notes.sections.length}</span>
            </button>
            {notes.sections.map((sec) => (
              <button
                key={sec.id}
                type="button"
                className={`notes-toc-btn ${selectedTopicId === sec.topicId ? 'is-active' : ''}`}
                onClick={() => setSelectedTopicId(sec.topicId)}
              >
                <span className="truncate">{sec.topicTitle}</span>
                <span className="text-xs text-muted tabular" style={{ flexShrink: 0 }}>
                  {sec.figureIds.length > 0 ? `${sec.figureIds.length}fig · ` : ''}{sec.weightPct}%
                </span>
              </button>
            ))}
          </nav>
        </aside>

        {/* Main Textbook-Style Study Note Sheet */}
        <div className="notes-sheet">
          <header className="notes-doc-header">
            <p className="text-xs fw-700 text-muted" style={{ textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Study Notes · {material.fileType.toUpperCase()} · {material.wordCount.toLocaleString()} words
            </p>
            <h1 className="notes-doc-title">{material.title}</h1>
            <p className="text-xs text-muted">
              Updated {new Date(notes.updatedAt).toLocaleDateString()} · Focused reference notes with zero filler
            </p>
          </header>

          {visibleSections.map((sec, idx) => {
            const secFigs = sec.figureIds
              .map((id) => figMap.get(id))
              .filter((f): f is ExtractedFigure => Boolean(f));

            return (
              <article key={sec.id} className="notes-chapter">
                <div className="notes-chapter-head">
                  <div>
                    <span className="text-xs text-muted tabular fw-600">
                      Section {idx + 1} · {sec.weightPct}% of document · {sec.readingMinutes} min read
                    </span>
                    <h2 className="notes-chapter-title">{sec.topicTitle}</h2>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm no-print"
                    onClick={() => onQuizTopic(sec.topicId)}
                  >
                    <Play size={13} aria-hidden="true" />
                    Quiz Section
                  </button>
                </div>

                {/* Core Idea */}
                {sec.coreIdea ? (
                  <p className="notes-lead">{sec.coreIdea}</p>
                ) : null}

                {/* Cropped Document Figures (rendered cleanly on white matte frame) */}
                {secFigs.length > 0 ? (
                  <section className="notes-block">
                    <h3 className="notes-h3">Figures from Document</h3>
                    <div className="notes-fig-grid">
                      {secFigs.map((fig) => (
                        <figure key={fig.id} className="notes-figure">
                          <div
                            className="notes-figure-frame"
                            role="button"
                            tabIndex={0}
                            aria-label={`Zoom ${fig.caption}`}
                            onClick={() => setZoomFig(fig)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setZoomFig(fig);
                              }
                            }}
                          >
                            <img src={fig.dataUrl} alt={fig.caption} loading="lazy" />
                            <span className="notes-fig-zoom no-print" aria-hidden="true">
                              <ZoomIn size={14} />
                            </span>
                          </div>
                          <figcaption className="notes-figcaption">
                            <input
                              type="text"
                              className="notes-caption-input"
                              value={fig.caption}
                              onChange={(e) => onUpdateFigureCaption(fig.id, e.target.value)}
                              aria-label="Edit figure caption"
                            />
                            <div className="row no-print" style={{ gap: '0.25rem', flexShrink: 0 }}>
                              {fig.pageOrSlide ? (
                                <span className="text-xs text-muted tabular">p.{fig.pageOrSlide}</span>
                              ) : null}
                              <button
                                type="button"
                                className="icon-btn"
                                style={{ inlineSize: '1.6rem', blockSize: '1.6rem' }}
                                title="Remove figure"
                                aria-label="Remove figure"
                                onClick={() => onRemoveFigure(fig.id)}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  </section>
                ) : null}

                {/* Important Details */}
                {sec.keyPoints.length > 0 ? (
                  <section className="notes-block">
                    <h3 className="notes-h3">Key Details</h3>
                    <ul className="notes-list">
                      {sec.keyPoints.map((kp, i) => (
                        <li key={i}>{kp}</li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                {/* Two-Column Terms & Definitions Table */}
                {sec.definitions.length > 0 ? (
                  <section className="notes-block">
                    <h3 className="notes-h3">Terms & Definitions</h3>
                    <div className="table-wrap">
                      <table className="sp-table notes-def-table">
                        <thead>
                          <tr>
                            <th style={{ inlineSize: '30%' }}>Term</th>
                            <th>Definition</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sec.definitions.map((d, i) => (
                            <tr key={i}>
                              <td className="fw-700" style={{ verticalAlign: 'top' }}>{d.term}</td>
                              <td className="text-secondary" style={{ verticalAlign: 'top' }}>{d.definition}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                ) : null}

                {/* Procedures */}
                {sec.steps.length > 0 ? (
                  <section className="notes-block">
                    <h3 className="notes-h3">Procedure</h3>
                    <ol className="notes-steps">
                      {sec.steps.map((st, i) => (
                        <li key={i}>{st}</li>
                      ))}
                    </ol>
                  </section>
                ) : null}

                {/* Technical Output / Code Snippets */}
                {sec.codeBlocks.length > 0 ? (
                  <section className="notes-block">
                    <h3 className="notes-h3">Code / Console Output</h3>
                    <div className="stack-sm">
                      {sec.codeBlocks.map((cb, i) => (
                        <pre key={i} className="notes-code"><code>{cb}</code></pre>
                      ))}
                    </div>
                  </section>
                ) : null}

                {/* Pitfalls / Cautions */}
                {sec.cautions.length > 0 ? (
                  <section className="notes-block">
                    <h3 className="notes-h3">Watch Out / Important Notes</h3>
                    <div className="stack-sm">
                      {sec.cautions.map((c, i) => (
                        <blockquote key={i} className="notes-callout">{c}</blockquote>
                      ))}
                    </div>
                  </section>
                ) : null}

                {/* Self-Check Recall */}
                {sec.selfCheck.length > 0 ? (
                  <section className="notes-block">
                    <h3 className="notes-h3">Quick Self-Check</h3>
                    <div className="stack-sm">
                      {sec.selfCheck.map((sc, i) => (
                        <details key={i} className="notes-details">
                          <summary>{sc.question}</summary>
                          <p className="text-sm text-secondary" style={{ marginBlockStart: '0.45rem' }}>
                            {sc.answer}
                          </p>
                        </details>
                      ))}
                    </div>
                  </section>
                ) : null}

                {/* Personal Margin Note */}
                <section className="notes-block no-print">
                  <label className="notes-h3" htmlFor={`pnote-${sec.id}`} style={{ display: 'block' }}>
                    Your Margin Note
                  </label>
                  <textarea
                    id={`pnote-${sec.id}`}
                    className="textarea"
                    style={{ minBlockSize: '4.25rem', fontSize: '0.88rem' }}
                    value={sec.personalNote ?? ''}
                    onChange={(e) => handlePersonalNoteChange(sec.id, e.target.value)}
                    placeholder="Jot down reminders, exam hints, or teacher emphasis for this chapter..."
                  />
                </section>
              </article>
            );
          })}
        </div>
      </div>

      {/* Figure Zoom Lightbox */}
      <dialog
        ref={zoomDlgRef}
        className="sp-dialog"
        style={{ inlineSize: 'min(95vw, 56rem)', maxBlockSize: '92dvh' }}
        onCancel={(e) => {
          e.preventDefault();
          setZoomFig(null);
        }}
        onClick={(e) => {
          if (e.target === zoomDlgRef.current) setZoomFig(null);
        }}
      >
        {zoomFig ? (
          <>
            <div className="dialog-head">
              <div className="truncate fw-700 text-sm">{zoomFig.caption}</div>
              <button type="button" className="icon-btn" onClick={() => setZoomFig(null)} aria-label="Close zoom">
                <X size={19} />
              </button>
            </div>
            <div className="dialog-body" style={{ alignItems: 'center', background: '#ffffff', padding: '1rem' }}>
              <img
                src={zoomFig.dataUrl}
                alt={zoomFig.caption}
                style={{ maxInlineSize: '100%', maxBlockSize: '72dvh', objectFit: 'contain' }}
              />
            </div>
          </>
        ) : null}
      </dialog>
    </div>
  );
}
