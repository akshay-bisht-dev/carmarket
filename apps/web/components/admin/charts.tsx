'use client';

import { useState } from 'react';

/* Chart roles (validated default palette, slot 1). Text never uses the series colour. */
const SERIES = '#257de0';
const GRID = '#e5e7eb';
const TEXT2 = '#64748b';

export interface Datum { label: string; value: number }

/** Single-series column chart: thin rounded bars on a zero baseline, per-bar hover/focus tooltip, table view. */
export function ColumnChart({ title, data, format = (n) => String(n), height = 160 }: { title: string; data: Datum[]; format?: (n: number) => string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...data.map((d) => d.value));
  const W = 600;
  const padL = 8;
  const padB = 22;
  const plotH = height - padB - 8;
  const slot = (W - padL) / Math.max(1, data.length);
  const barW = Math.max(2, Math.min(24, slot - 2)); // 2px surface gap between neighbours
  const total = data.reduce((a, d) => a + d.value, 0);
  return (
    <figure className="card p-4">
      <figcaption className="mb-2 flex items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-xs text-slate-500">
          Total <strong className="text-ink">{format(total)}</strong> ·{' '}
          <button className="text-brand-700" onClick={() => setTable(!table)} aria-pressed={table}>{table ? 'Chart' : 'Table'}</button>
        </span>
      </figcaption>
      {data.length === 0 ? (
        <p className="muted py-8 text-center">No data in this range</p>
      ) : table ? (
        <div className="max-h-48 overflow-y-auto">
          <table className="table"><thead><tr><th>Day</th><th className="text-right">Value</th></tr></thead><tbody>{data.map((d) => <tr key={d.label}><td>{d.label}</td><td className="text-right">{format(d.value)}</td></tr>)}</tbody></table>
        </div>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${W} ${height}`} className="h-auto w-full" role="img" aria-label={`${title}: ${data.length} days, total ${format(total)}`}>
            {[0.5, 1].map((f) => <line key={f} x1={padL} x2={W} y1={8 + plotH * (1 - f)} y2={8 + plotH * (1 - f)} stroke={GRID} strokeDasharray="2 4" />)}
            <line x1={padL} x2={W} y1={8 + plotH} y2={8 + plotH} stroke="#cbd5e1" />
            <text x={W} y={6 + 4} textAnchor="end" fontSize="10" fill={TEXT2}>{format(max)}</text>
            {data.map((d, i) => {
              const h = Math.max(d.value > 0 ? 2 : 0, (d.value / max) * plotH);
              const x = padL + i * slot + (slot - barW) / 2;
              const y = 8 + plotH - h;
              const r = Math.min(4, barW / 2, h);
              return (
                <g key={d.label} tabIndex={0} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} style={{ outline: 'none' }}>
                  {/* Hit target spans the full slot, larger than the bar */}
                  <rect x={padL + i * slot} y={0} width={slot} height={height} fill="transparent" />
                  {h > 0 && <path d={`M${x},${8 + plotH} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${8 + plotH} Z`} fill={SERIES} opacity={hover === null || hover === i ? 1 : 0.55} />}
                  {(i === 0 || i === data.length - 1) && <text x={i === 0 ? padL : W} y={height - 6} textAnchor={i === 0 ? 'start' : 'end'} fontSize="10" fill={TEXT2}>{d.label}</text>}
                </g>
              );
            })}
          </svg>
          {hover !== null && (
            <div className="pointer-events-none absolute top-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs shadow" style={{ left: `${Math.min(80, ((hover + 0.5) / data.length) * 100)}%` }}>
              <strong className="block text-sm text-ink">{format(data[hover].value)}</strong>
              <span className="text-slate-500">{data[hover].label}</span>
            </div>
          )}
        </div>
      )}
    </figure>
  );
}

/** Ranked horizontal bars (magnitude by category), single hue, values as text labels. */
export function BarList({ title, data, format = (n) => String(n) }: { title: string; data: Datum[]; format?: (n: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure className="card p-4">
      <figcaption className="mb-3 text-sm font-semibold">{title}</figcaption>
      {data.length === 0 && <p className="muted">No data</p>}
      <ul className="space-y-2">
        {data.map((d) => (
          <li key={d.label} className="grid grid-cols-[minmax(6rem,10rem)_1fr_auto] items-center gap-2 text-sm" title={`${d.label}: ${format(d.value)}`}>
            <span className="truncate text-slate-600">{d.label}</span>
            <span className="h-2.5 rounded-r bg-slate-100">
              <span className="block h-full rounded-r" style={{ width: `${Math.max(1, (d.value / max) * 100)}%`, background: SERIES }} />
            </span>
            <span className="tabular-nums font-medium">{format(d.value)}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
