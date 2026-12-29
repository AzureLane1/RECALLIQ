import { useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import type { AcademicLevel, ActivityType, AppSettings, Difficulty, StudyMaterial } from '../types';
import { ACTIVITY_META } from '../lib/activityGenerator';
import { ACADEMIC_LEVEL_META, detectAcademicLevel } from '../lib/levelDetector';
import { ActivityIcon } from './Icons';

const ALL_TYPES: ActivityType[] = [
  'quiz',
  'flashcards',
  'true_false',
  'fill_blank',
  'matching',
  'short_answer',
  'study_guide',
];

export interface CreateActivityPayload {
  material: StudyMaterial;
  type: ActivityType;
  topicIds: string[];
  itemCount: number;
  difficultyFilter: Difficulty | 'all';
  academicLevel?: AcademicLevel;
  timerMinutes?: number;
  title?: string;
  useAi: boolean;
}

function CreateActivityForm({
  materials,
  initialMaterialId,
  initialType = 'quiz',
  initialTopicIds,
  settings,
  onClose,
  onCreate,
  isCreating,
}: {
  materials: StudyMaterial[];
  initialMaterialId?: string;
  initialType?: ActivityType;
  initialTopicIds?: string[];
  settings: AppSettings;
  onClose: () => void;
  onCreate: (payload: CreateActivityPayload) => void;
  isCreating?: boolean;
}) {
  const defaultMaterial = materials.find((m) => m.id === initialMaterialId) ?? materials[0];
  const [materialId, setMaterialId] = useState(defaultMaterial?.id ?? '');
  const [type, setType] = useState<ActivityType>(initialType);
  const [selectedTopicIds, setSelectedTopicIds] = useState<string[]>(
    initialTopicIds && initialTopicIds.length > 0
      ? initialTopicIds
      : (defaultMaterial?.topics.map((t) => t.id) ?? [])
  );
  const [itemCount, setItemCount] = useState(initialType === 'matching' ? 8 : 10);
  const [difficulty, setDifficulty] = useState<Difficulty | 'all'>('all');
  const [academicLevel, setAcademicLevel] = useState<AcademicLevel>(() =>
    defaultMaterial
      ? (defaultMaterial.academicLevel ?? detectAcademicLevel(defaultMaterial))
      : 'college'
  );
  const [timerMinutes, setTimerMinutes] = useState<number>(0);
  const [customTitle, setCustomTitle] = useState('');
  const [useAi, setUseAi] = useState(
    settings.aiProvider !== 'local' && Boolean(settings.aiApiKey.trim())
  );

  const material = materials.find((m) => m.id === materialId) ?? materials[0];

  const handleMaterialChange = (id: string) => {
    setMaterialId(id);
    const mat = materials.find((m) => m.id === id);
    setSelectedTopicIds(mat?.topics.map((t) => t.id) ?? []);
    if (mat) {
      setAcademicLevel(mat.academicLevel ?? detectAcademicLevel(mat));
    }
  };

  const toggleTopic = (tid: string) => {
    setSelectedTopicIds((prev) =>
      prev.includes(tid) ? prev.filter((id) => id !== tid) : [...prev, tid]
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!material) return;
    const activeTopics =
      selectedTopicIds.length > 0 ? selectedTopicIds : material.topics.map((t) => t.id);
    onCreate({
      material,
      type,
      topicIds: activeTopics,
      itemCount,
      difficultyFilter: difficulty,
      academicLevel,
      timerMinutes: timerMinutes > 0 ? timerMinutes : undefined,
      title: customTitle.trim() || undefined,
      useAi: useAi && type === 'quiz',
    });
  };

  const aiReady = settings.aiProvider !== 'local' && Boolean(settings.aiApiKey.trim());

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', minBlockSize: 0, flex: 1 }}>
      <div className="dialog-body">
        {materials.length === 0 ? (
          <p className="text-secondary text-sm">
            Upload a study file first to generate activities.
          </p>
        ) : (
          <>
            <div className="field">
              <label className="field-label" htmlFor="act-material">
                Study Material
              </label>
              <select
                id="act-material"
                className="select"
                value={material?.id ?? ''}
                onChange={(e) => handleMaterialChange(e.target.value)}
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} ({m.topics.length} topics)
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <span className="field-label">Activity Format</span>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(145px, 1fr))',
                  gap: '0.5rem',
                }}
              >
                {ALL_TYPES.map((t) => {
                  const meta = ACTIVITY_META[t];
                  const active = type === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setType(t);
                        if (t === 'matching' && itemCount > 12) setItemCount(8);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.55rem',
                        padding: '0.65rem 0.75rem',
                        borderRadius: 'var(--radius-md)',
                        border: active
                          ? '1.5px solid var(--color-accent)'
                          : '1.5px solid var(--border-subtle)',
                        background: active ? 'var(--color-accent-soft)' : 'var(--bg-surface)',
                        color: active ? 'var(--color-accent)' : 'var(--text-primary)',
                        textAlign: 'start',
                        fontWeight: 600,
                        fontSize: '0.84rem',
                      }}
                    >
                      <ActivityIcon type={t} size={16} />
                      <span className="truncate">{meta.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
              <span className="field-hint">{ACTIVITY_META[type].description}</span>
            </div>

            {material ? (
              <div className="field">
                <div className="row-between">
                  <span className="field-label">
                    Topics ({selectedTopicIds.length}/{material.topics.length})
                  </span>
                  <div className="row" style={{ gap: '0.35rem' }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setSelectedTopicIds(material.topics.map((t) => t.id))}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setSelectedTopicIds([])}
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="chip-row">
                  {material.topics.map((topic) => {
                    const selected = selectedTopicIds.includes(topic.id);
                    return (
                      <button
                        key={topic.id}
                        type="button"
                        className={`chip-toggle ${selected ? 'is-selected' : ''}`}
                        onClick={() => toggleTopic(topic.id)}
                        aria-pressed={selected}
                      >
                        <span>{topic.title}</span>
                        <span className="text-xs text-muted">{topic.weightPct}%</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {type !== 'study_guide' ? (
              <div className="grid-2">
                <div className="field">
                  <label className="field-label" htmlFor="act-count">
                    Number of Items
                  </label>
                  <select
                    id="act-count"
                    className="select"
                    value={itemCount}
                    onChange={(e) => setItemCount(Number(e.target.value))}
                  >
                    {type === 'matching' ? (
                      <>
                        <option value={4}>4 pairs (Quick)</option>
                        <option value={6}>6 pairs (Standard)</option>
                        <option value={8}>8 pairs (Balanced)</option>
                        <option value={10}>10 pairs (Deep)</option>
                        <option value={12}>12 pairs (Full)</option>
                      </>
                    ) : (
                      <>
                        <option value={5}>5 items (Quick)</option>
                        <option value={10}>10 items (Standard)</option>
                        <option value={15}>15 items (Thorough)</option>
                        <option value={20}>20 items (Exam Prep)</option>
                      </>
                    )}
                  </select>
                </div>

                <div className="field">
                  <label className="field-label" htmlFor="act-diff">
                    Difficulty Focus
                  </label>
                  <select
                    id="act-diff"
                    className="select"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as Difficulty | 'all')}
                  >
                    <option value="all">Mixed (Recommended)</option>
                    <option value="foundational">Foundational</option>
                    <option value="core">Core Concepts</option>
                    <option value="challenge">Challenge</option>
                  </select>
                </div>
              </div>
            ) : null}

            {type === 'quiz' ? (
              <div className="field">
                <label className="field-label" htmlFor="act-level">
                  Question Style / Academic Level
                </label>
                <select
                  id="act-level"
                  className="select"
                  value={academicLevel}
                  onChange={(e) => setAcademicLevel(e.target.value as AcademicLevel)}
                >
                  {(Object.keys(ACADEMIC_LEVEL_META) as AcademicLevel[]).map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {ACADEMIC_LEVEL_META[lvl].label}
                    </option>
                  ))}
                </select>
                <span className="field-hint">
                  Auto-detected from this document. {ACADEMIC_LEVEL_META[academicLevel].description}
                </span>
              </div>
            ) : null}

            {type === 'quiz' || type === 'true_false' || type === 'fill_blank' ? (
              <div className="field">
                <label className="field-label" htmlFor="act-timer">
                  Optional Timer
                </label>
                <select
                  id="act-timer"
                  className="select"
                  value={timerMinutes}
                  onChange={(e) => setTimerMinutes(Number(e.target.value))}
                >
                  <option value={0}>Untimed (Practice Mode)</option>
                  <option value={3}>3 minutes</option>
                  <option value={5}>5 minutes</option>
                  <option value={10}>10 minutes</option>
                  <option value={15}>15 minutes</option>
                </select>
              </div>
            ) : null}

            <div className="field">
              <label className="field-label" htmlFor="act-title">
                Custom Title (optional)
              </label>
              <input
                id="act-title"
                className="input"
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder={material ? `${material.title} — ${ACTIVITY_META[type].shortLabel}` : 'Activity title'}
              />
            </div>

            {type === 'quiz' && aiReady ? (
              <label
                className="row"
                style={{
                  padding: '0.75rem 0.9rem',
                  borderRadius: 'var(--radius-md)',
                  background: 'var(--color-accent-soft)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={useAi}
                  onChange={(e) => setUseAi(e.target.checked)}
                />
                <Sparkles size={16} className="text-accent" aria-hidden="true" />
                <span className="text-sm fw-600">
                  Enhance questions with {settings.aiProvider === 'gemini' ? 'Gemini' : 'OpenAI'} (falls back locally if offline)
                </span>
              </label>
            ) : null}
          </>
        )}
      </div>

      <div className="dialog-foot">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={!material || isCreating}
        >
          {isCreating ? 'Generating…' : 'Create & Start'}
        </button>
      </div>
    </form>
  );
}

export function CreateActivityModal({
  open,
  materials,
  initialMaterialId,
  initialType = 'quiz',
  initialTopicIds,
  settings,
  onClose,
  onCreate,
  isCreating,
}: {
  open: boolean;
  materials: StudyMaterial[];
  initialMaterialId?: string;
  initialType?: ActivityType;
  initialTopicIds?: string[];
  settings: AppSettings;
  onClose: () => void;
  onCreate: (payload: CreateActivityPayload) => void;
  isCreating?: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [open]);

  const formKey = `${open}-${initialMaterialId ?? ''}-${initialType}-${(initialTopicIds ?? []).join(',')}`;

  return (
    <dialog
      ref={dialogRef}
      className="sp-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      aria-labelledby="create-activity-title"
    >
      <div className="dialog-head">
        <div>
          <h2 id="create-activity-title" style={{ fontSize: '1.15rem', fontWeight: 750 }}>
            Create Study Activity
          </h2>
          <p className="text-xs text-muted">
            Automatically saved to your Activity Log & Analytics
          </p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
          <X size={20} />
        </button>
      </div>

      {open ? (
        <CreateActivityForm
          key={formKey}
          materials={materials}
          initialMaterialId={initialMaterialId}
          initialType={initialType}
          initialTopicIds={initialTopicIds}
          settings={settings}
          onClose={onClose}
          onCreate={onCreate}
          isCreating={isCreating}
        />
      ) : null}
    </dialog>
  );
}
