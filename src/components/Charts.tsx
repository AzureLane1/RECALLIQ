import type { ActivityType, WeaknessLevel } from '../types';
import { ACTIVITY_META } from '../lib/activityGenerator';

function levelColor(level: WeaknessLevel): string {
  switch (level) {
    case 'critical':
      return 'var(--color-rose)';
    case 'needs_work':
      return 'var(--color-amber)';
    case 'developing':
      return 'var(--color-sky)';
    case 'mastered':
      return 'var(--color-emerald)';
    default:
      return 'var(--text-muted)';
  }
}

export function AccuracyRing({
  value,
  size = 112,
  stroke = 10,
  label,
  sublabel,
}: {
  value: number | null;
  size?: number;
  stroke?: number;
  label?: string;
  sublabel?: string;
}) {
  const clamped = value === null ? 0 : Math.max(0, Math.min(100, value));
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const offset = circ - (clamped / 100) * circ;
  const color =
    value === null
      ? 'var(--border-strong)'
      : clamped >= 90
        ? 'var(--color-emerald)'
        : clamped >= 75
          ? 'var(--color-sky)'
          : clamped >= 50
            ? 'var(--color-amber)'
            : 'var(--color-rose)';

  return (
    <div
      style={{
        position: 'relative',
        inlineSize: size,
        blockSize: size,
        flexShrink: 0,
        display: 'grid',
        placeItems: 'center',
      }}
      role="img"
      aria-label={value === null ? 'No accuracy data yet' : `Accuracy ${clamped} percent`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: 'rotate(-90deg)' }}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--bg-surface-2)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 550ms cubic-bezier(0.2, 0.8, 0.2, 1)' }}
        />
      </svg>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          padding: '0.5rem',
        }}
      >
        <span
          className="tabular"
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 800,
            fontSize: size >= 110 ? '1.55rem' : '1.1rem',
            lineHeight: 1.05,
            color: 'var(--text-primary)',
          }}
        >
          {label ?? (value === null ? '—' : `${clamped}%`)}
        </span>
        {sublabel ? (
          <span className="text-xs text-muted" style={{ marginBlockStart: '0.15rem' }}>
            {sublabel}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function TrendLineChart({
  data,
}: {
  data: { label: string; accuracy: number; title: string }[];
}) {
  if (data.length === 0) {
    return (
      <div className="empty-state" style={{ paddingBlock: '2rem' }}>
        <p className="text-secondary text-sm">
          Complete your first quiz, flashcards, or game to see your accuracy trend.
        </p>
      </div>
    );
  }

  const width = 560;
  const height = 195;
  const padL = 38;
  const padR = 18;
  const padT = 16;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const points = data.map((d, idx) => {
    const x = data.length === 1 ? padL + plotW / 2 : padL + (idx / (data.length - 1)) * plotW;
    const y = padT + (1 - Math.max(0, Math.min(100, d.accuracy)) / 100) * plotH;
    return { x, y, ...d };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length >= 2
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  return (
    <div style={{ inlineSize: '100%', overflowX: 'auto' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ inlineSize: '100%', minInlineSize: '300px', blockSize: 'auto' }}
        role="img"
        aria-label={`Accuracy trend across ${data.length} completed sessions`}
      >
        <defs>
          <linearGradient id="spTrendGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0, 25, 50, 75, 100].map((tick) => {
          const y = padT + (1 - tick / 100) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke={tick === 75 ? 'var(--color-amber)' : 'var(--border-subtle)'}
                strokeDasharray={tick === 75 ? '4 4' : undefined}
                strokeOpacity={tick === 75 ? 0.55 : 0.9}
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="var(--text-muted)"
              >
                {tick}%
              </text>
            </g>
          );
        })}

        {areaPath ? <path d={areaPath} fill="url(#spTrendGrad)" /> : null}
        {points.length >= 2 ? (
          <path
            d={linePath}
            fill="none"
            stroke="var(--color-accent)"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}

        {points.map((p, i) => (
          <g key={`${p.label}-${i}`}>
            <circle
              cx={p.x}
              cy={p.y}
              r="5"
              fill="var(--bg-surface)"
              stroke="var(--color-accent)"
              strokeWidth="2.6"
            >
              <title>{`${p.title}: ${p.accuracy}% (${p.label})`}</title>
            </circle>
            {(data.length <= 7 || i === 0 || i === data.length - 1 || i % 2 === 0) && (
              <text
                x={p.x}
                y={height - 10}
                textAnchor="middle"
                fontSize="10.5"
                fill="var(--text-muted)"
              >
                {p.label}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

export function TopicAccuracyBar({
  accuracy,
  weaknessLevel,
}: {
  accuracy: number | null;
  weaknessLevel: WeaknessLevel;
}) {
  return (
    <div className="progress-track" aria-hidden="true">
      <div
        className="progress-fill"
        style={{
          inlineSize: `${accuracy === null ? 0 : Math.max(4, accuracy)}%`,
          background: levelColor(weaknessLevel),
        }}
      />
    </div>
  );
}

export function ActivityTypeBars({
  rows,
}: {
  rows: {
    type: ActivityType;
    created: number;
    attempts: number;
    avgAccuracy: number | null;
  }[];
}) {
  const maxCreated = Math.max(1, ...rows.map((r) => r.created));
  return (
    <div className="stack">
      {rows.map((r) => {
        const meta = ACTIVITY_META[r.type];
        const pct = Math.round((r.created / maxCreated) * 100);
        return (
          <div key={r.type} className="stack-sm" style={{ gap: '0.3rem' }}>
            <div className="row-between text-sm">
              <span className="fw-600">{meta.shortLabel}</span>
              <span className="text-muted tabular text-xs">
                {r.created} saved • {r.attempts} completed
                {r.avgAccuracy !== null ? ` • ${r.avgAccuracy}% avg` : ''}
              </span>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{
                  inlineSize: `${r.created === 0 ? 0 : Math.max(6, pct)}%`,
                  background: meta.colorVar,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
