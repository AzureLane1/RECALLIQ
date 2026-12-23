import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  HelpCircle,
  Layers,
  Link2,
  PenLine,
  Sparkles,
  ToggleLeft,
  TrendingUp,
} from 'lucide-react';
import type { ActivityType, WeaknessLevel } from '../types';
import { ACTIVITY_META } from '../lib/activityGenerator';
import { WEAKNESS_META } from '../lib/analytics';

export function ActivityIcon({
  type,
  size = 18,
}: {
  type: ActivityType;
  size?: number;
}) {
  switch (type) {
    case 'quiz':
      return <ClipboardCheck size={size} aria-hidden="true" />;
    case 'flashcards':
      return <Layers size={size} aria-hidden="true" />;
    case 'true_false':
      return <ToggleLeft size={size} aria-hidden="true" />;
    case 'fill_blank':
      return <PenLine size={size} aria-hidden="true" />;
    case 'matching':
      return <Link2 size={size} aria-hidden="true" />;
    case 'short_answer':
      return <Sparkles size={size} aria-hidden="true" />;
    case 'study_guide':
      return <BookOpen size={size} aria-hidden="true" />;
  }
}

export function WeaknessBadge({ level }: { level: WeaknessLevel }) {
  const meta = WEAKNESS_META[level];
  const Icon =
    level === 'critical'
      ? AlertCircle
      : level === 'needs_work'
        ? AlertTriangle
        : level === 'developing'
          ? TrendingUp
          : level === 'mastered'
            ? CheckCircle2
            : HelpCircle;

  return (
    <span className={`badge badge-${level}`}>
      <Icon size={12} aria-hidden="true" />
      <span>{meta.shortLabel}</span>
    </span>
  );
}

export function ActivityBadge({ type }: { type: ActivityType }) {
  const meta = ACTIVITY_META[type];
  return (
    <span
      className="badge"
      style={{
        background: `color-mix(in oklab, ${meta.colorVar} 14%, transparent)`,
        color: meta.colorVar,
        borderColor: `color-mix(in oklab, ${meta.colorVar} 26%, transparent)`,
      }}
    >
      <ActivityIcon type={type} size={12} />
      <span>{meta.shortLabel}</span>
    </span>
  );
}
