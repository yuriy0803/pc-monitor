import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Highcharts from 'highcharts';
import { AlertTriangle, Settings } from 'lucide-react';
import type { BotCardKey, DesignStyle, MonitorConfig, RowKey, TelemetryData } from '../types/monitor';

type DragCardKey = 'clock' | 'fps' | 'cpu' | 'gpu' | BotCardKey;

interface SensorPanelProps {
  config: MonitorConfig;
  telemetry: TelemetryData;
  isFullscreen?: boolean;
  isBenchmarking?: boolean;
  onExitFullscreen?: () => void;
  onOpenSettings?: () => void;
  onOpenTempHistory?: () => void;
  onConfigChange?: (next: MonitorConfig) => void;
}

function CpuIcon({ color, size = 44 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect x="13" y="13" width="22" height="22" rx="4" stroke={color} strokeWidth="2.6" />
      <rect x="19" y="19" width="10" height="10" rx="2" fill={color} opacity="0.9" />
      {[18, 24, 30].map((p) => (
        <g key={p} stroke={color} strokeWidth="2.4" strokeLinecap="round" opacity="0.85">
          <line x1={p} y1="6.5" x2={p} y2="11" />
          <line x1={p} y1="37" x2={p} y2="41.5" />
          <line x1="6.5" y1={p} x2="11" y2={p} />
          <line x1="37" y1={p} x2="41.5" y2={p} />
        </g>
      ))}
    </svg>
  );
}

function GpuIcon({ color, size = 48 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 52 44" fill="none" aria-hidden="true">
      <path d="M5 10V34" stroke={color} strokeWidth="2.6" strokeLinecap="round" opacity="0.85" />
      <path d="M5 10H10" stroke={color} strokeWidth="2.6" strokeLinecap="round" opacity="0.85" />
      <rect x="10" y="12" width="37" height="20" rx="4" stroke={color} strokeWidth="2.6" />
      <circle cx="22.5" cy="22" r="5.5" stroke={color} strokeWidth="2.4" />
      <circle cx="22.5" cy="22" r="1.8" fill={color} />
      <circle cx="38" cy="18.5" r="2" fill={color} opacity="0.85" />
      <circle cx="38" cy="25.5" r="2" fill={color} opacity="0.85" />
      <path d="M16 32V37H28V32" stroke={color} strokeWidth="2.4" strokeLinejoin="round" opacity="0.85" />
    </svg>
  );
}

function RamIcon({ color, size = 44 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 52 40" fill="none" aria-hidden="true">
      <rect x="5" y="9" width="42" height="19" rx="3.5" stroke={color} strokeWidth="2.6" />
      <rect x="11" y="15" width="7" height="7" rx="1.5" fill={color} opacity="0.9" />
      <rect x="22.5" y="15" width="7" height="7" rx="1.5" fill={color} opacity="0.9" />
      <rect x="34" y="15" width="7" height="7" rx="1.5" fill={color} opacity="0.9" />
      {[12, 19, 26, 33, 40].map((x) => (
        <line key={x} x1={x} y1="28" x2={x} y2="33.5" stroke={color} strokeWidth="2.4" strokeLinecap="round" opacity="0.8" />
      ))}
    </svg>
  );
}

function WifiIcon({ color, size = 44 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 40" fill="none" aria-hidden="true">
      <path d="M6 15C16.5 5 31.5 5 42 15" stroke={color} strokeWidth="3" strokeLinecap="round" opacity="0.85" />
      <path d="M12.5 22.5C19.5 16 28.5 16 35.5 22.5" stroke={color} strokeWidth="3" strokeLinecap="round" opacity="0.9" />
      <path d="M18.5 29C21.8 26 26.2 26 29.5 29" stroke={color} strokeWidth="3" strokeLinecap="round" />
      <circle cx="24" cy="34.5" r="2.8" fill={color} />
    </svg>
  );
}

function StorageIcon({ color, size = 44 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 42" fill="none" aria-hidden="true">
      <path d="M10 8H38L43 24V34C43 35.6569 41.6569 37 40 37H8C6.34315 37 5 35.6569 5 34V24L10 8Z" stroke={color} strokeWidth="2.6" strokeLinejoin="round" />
      <line x1="6" y1="24" x2="42" y2="24" stroke={color} strokeWidth="2.6" opacity="0.85" />
      <circle cx="14" cy="30.5" r="2.2" fill={color} />
      <line x1="22" y1="30.5" x2="36" y2="30.5" stroke={color} strokeWidth="2.4" strokeLinecap="round" opacity="0.85" />
    </svg>
  );
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function adjustHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `rgb(${r}, ${g}, ${b})`;
}

function getSemanticColor(
  value: number,
  warn: number,
  crit: number,
  goodColor: string,
  warnColor: string,
  critColor: string
): string {
  if (value >= crit) return critColor;
  if (value >= warn) return warnColor;
  return goodColor;
}

function describeArc(cx: number, cy: number, radius: number, fromDeg: number, toDeg: number): string {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const start = { x: cx + radius * Math.cos(toRad(fromDeg)), y: cy + radius * Math.sin(toRad(fromDeg)) };
  const end = { x: cx + radius * Math.cos(toRad(toDeg)), y: cy + radius * Math.sin(toRad(toDeg)) };
  const largeArc = toDeg - fromDeg > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const mx = (p0.x + p1.x) / 2;
    d += ` C ${mx.toFixed(1)} ${p0.y.toFixed(1)}, ${mx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

function smoothSeries(values: number[], smoothingPct: number): number[] {
  const pct = Math.max(0, Math.min(100, smoothingPct));
  if (pct <= 0 || values.length < 2) return values;
  const alpha = 1 - (pct / 100) * 0.88;
  const out: number[] = [values[0]];
  let prev = values[0];
  for (let i = 1; i < values.length; i++) {
    const v = values[i];
    if (v <= 0 && prev <= 0) {
      out.push(0);
      prev = 0;
    } else {
      prev = alpha * v + (1 - alpha) * prev;
      out.push(prev);
    }
  }
  return out;
}

function CircularGauge({
  percent,
  powerW,
  showPower = true,
  trackColor,
  accentColor,
  warnColor,
  critColor,
  goodColor,
  textColor,
  mutedColor,
  designStyle,
  size = 330,
  fontScale = 1,
  label = 'LOAD',
}: {
  percent: number;
  powerW: number;
  showPower?: boolean;
  trackColor: string;
  accentColor: string;
  warnColor: string;
  critColor: string;
  goodColor: string;
  textColor: string;
  mutedColor: string;
  designStyle: DesignStyle;
  size?: number;
  fontScale?: number;
  label?: string;
}) {
  const uid = useId().replace(/:/g, '');
  const clamped = Math.max(0, Math.min(100, percent));
  const cx = size / 2;
  const isIndustrial = designStyle === 'industrial';
  const isApex = designStyle === 'apex';
  const isGlass = designStyle === 'glass';
  const isMinimal = designStyle === 'minimal';
  const cy = isIndustrial ? size * 0.56 : size / 2;

  const startAngle = isIndustrial ? 180 : isApex ? 135 : isGlass ? 130 : isMinimal ? 130 : 115;
  const sweepAngle = isIndustrial ? 180 : isApex ? 270 : isGlass ? 280 : isMinimal ? 280 : 250;
  const strokeWidth = isApex ? 16 : isGlass ? 14 : isMinimal ? 10 : isIndustrial ? 14 : 22;
  const radius = isApex ? size * 0.39 : isGlass ? size * 0.39 : isMinimal ? size * 0.41 : isIndustrial ? size * 0.41 : (size - strokeWidth) / 2 - 4;

  const trackPath = describeArc(cx, cy, radius, startAngle, startAngle + sweepAngle);
  const progressEnd = startAngle + (sweepAngle * clamped) / 100;
  const progressPath = clamped > 0.5 ? describeArc(cx, cy, radius, startAngle, progressEnd) : '';

  const dynamicEndColor =
    clamped >= 90 ? critColor : clamped >= 70 ? warnColor : isGlass ? goodColor : accentColor;

  // Precision ticks for Apex & Industrial gauges
  const tickCount = isIndustrial ? 24 : 36;
  const ticks = useMemo(() => {
    if (!isApex && !isIndustrial) return [];
    const list = [];
    for (let i = 0; i <= tickCount; i++) {
      const deg = startAngle + (sweepAngle * i) / tickCount;
      const rad = (deg * Math.PI) / 180;
      const isMajor = i % (isIndustrial ? 6 : 6) === 0;
      const innerR = radius - (isApex ? 24 : 18) - (isMajor ? 7 : 0);
      const outerR = radius - (isApex ? 18 : 13);
      const active = (i / tickCount) * 100 <= clamped;
      list.push({
        x1: cx + innerR * Math.cos(rad),
        y1: cy + innerR * Math.sin(rad),
        x2: cx + outerR * Math.cos(rad),
        y2: cy + outerR * Math.sin(rad),
        isMajor,
        active,
        isRedline: i / tickCount >= 0.84,
      });
    }
    return list;
  }, [isApex, isIndustrial, tickCount, startAngle, sweepAngle, radius, cx, cy, clamped]);

  // Indicator dot on end of active arc (Apex, Glass, Industrial)
  const endRad = (progressEnd * Math.PI) / 180;
  const dotX = cx + radius * Math.cos(endRad);
  const dotY = cy + radius * Math.sin(endRad);

  const gradId = `gauge-grad-${uid}`;
  const innerGradId = `gauge-inner-${uid}`;
  const glowId = `gauge-glow-${uid}`;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <defs>
          <linearGradient id={gradId} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={accentColor} />
            <stop offset="55%" stopColor={isGlass ? goodColor : dynamicEndColor} />
            <stop offset="100%" stopColor={clamped >= 70 ? critColor : dynamicEndColor} />
          </linearGradient>
          <linearGradient id={innerGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={hexToRgba(goodColor, 0.55)} />
            <stop offset="100%" stopColor={hexToRgba(accentColor, 0.25)} />
          </linearGradient>
          {(isApex || isGlass) && (
            <filter id={glowId} x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation={isGlass ? '4.5' : '3.5'} result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          )}
        </defs>

        {/* Subtle outer guide halo on Apex */}
        {isApex && (
          <path
            d={describeArc(cx, cy, radius + 16, startAngle, startAngle + sweepAngle)}
            fill="none"
            stroke={hexToRgba(textColor, 0.08)}
            strokeWidth={1.5}
          />
        )}

        {/* Secondary inner ring on Glass */}
        {isGlass && (
          <>
            <path
              d={describeArc(cx, cy, radius - 22, startAngle, startAngle + sweepAngle)}
              fill="none"
              stroke={hexToRgba(textColor, 0.07)}
              strokeWidth={7}
              strokeLinecap="round"
            />
            {clamped > 0.5 && (
              <path
                d={describeArc(cx, cy, radius - 22, startAngle, progressEnd)}
                fill="none"
                stroke={`url(#${innerGradId})`}
                strokeWidth={7}
                strokeLinecap="round"
              />
            )}
          </>
        )}

        {/* Precision tick marks */}
        {ticks.map((t, idx) => (
          <line
            key={idx}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={
              t.isRedline
                ? hexToRgba(critColor, t.active ? 0.95 : 0.35)
                : t.active
                ? isIndustrial
                  ? accentColor
                  : hexToRgba(accentColor, 0.95)
                : hexToRgba(textColor, t.isMajor ? 0.28 : 0.14)
            }
            strokeWidth={t.isMajor ? 2.4 : 1.3}
            strokeLinecap="round"
          />
        ))}

        {/* Track */}
        <path
          d={trackPath}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
          strokeLinecap={designStyle === 'classic' || isIndustrial ? 'butt' : 'round'}
        />

        {/* Progress arc */}
        {progressPath && (
          <path
            d={progressPath}
            fill="none"
            stroke={isApex || isGlass ? `url(#${gradId})` : dynamicEndColor}
            strokeWidth={strokeWidth}
            strokeLinecap={designStyle === 'classic' || isIndustrial ? 'butt' : 'round'}
            filter={isApex || isGlass ? `url(#${glowId})` : undefined}
            style={{ transition: 'stroke-dashoffset 250ms ease' }}
          />
        )}

        {/* Crisp tip beacon dot on Apex / Glass / Industrial */}
        {clamped > 1 && (isApex || isGlass || isIndustrial) && (
          <circle
            cx={dotX}
            cy={dotY}
            r={isIndustrial ? 5 : 4.5}
            fill={isIndustrial ? textColor : '#ffffff'}
            stroke={isApex || isGlass ? dynamicEndColor : 'none'}
            strokeWidth={2}
          />
        )}
      </svg>

      {/* Center readout */}
      <div
        className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"
        style={{ paddingTop: isIndustrial ? '44px' : isApex ? '16px' : '10px' }}
      >
        <div
          className="font-mono font-semibold tabular-nums leading-none flex items-baseline"
          style={{
            color: textColor,
            fontSize: `${Math.round((isApex ? 76 : isMinimal ? 74 : isIndustrial ? 72 : 76) * fontScale)}px`,
            fontFamily: isApex || isMinimal || isGlass ? '"Outfit", "JetBrains Mono", sans-serif' : undefined,
            letterSpacing: '-0.03em',
          }}
        >
          <span>{Math.round(clamped)}</span>
          <span
            style={{
              fontSize: `${Math.round(34 * fontScale)}px`,
              marginLeft: '4px',
              color: mutedColor,
              fontWeight: 500,
            }}
          >
            %
          </span>
        </div>

        {showPower && (
          <div
            className="font-mono tabular-nums mt-3 flex items-baseline gap-1.5"
            style={{
              color: mutedColor,
              fontSize: `${Math.round(25 * fontScale)}px`,
            }}
          >
            <span style={{ color: isApex ? textColor : mutedColor, opacity: isApex ? 0.9 : 1 }}>
              {powerW.toFixed(1)}
            </span>
            <span style={{ fontSize: `${Math.round(19 * fontScale)}px` }}>W</span>
          </div>
        )}

        <div
          className="font-sans tracking-[0.14em] uppercase mt-2"
          style={{
            color: mutedColor,
            fontSize: `${Math.round(14 * fontScale)}px`,
            opacity: 0.72,
          }}
        >
          {label}
        </div>
      </div>
    </div>
  );
}

function RamMiniRing({
  percent,
  color,
  trackColor,
  textColor,
  size = 112,
  designStyle,
}: {
  percent: number;
  color: string;
  trackColor: string;
  textColor: string;
  size?: number;
  designStyle: DesignStyle;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const stroke = designStyle === 'minimal' ? 7 : 10;
  const r = (size - stroke) / 2 - 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - clamped / 100);

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={trackColor} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap={designStyle === 'industrial' ? 'butt' : 'round'}
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 280ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span
          className="font-mono font-semibold tabular-nums leading-none"
          style={{
            color: textColor,
            fontSize: '26px',
            fontFamily: designStyle !== 'classic' ? '"Outfit", "JetBrains Mono", sans-serif' : undefined,
          }}
        >
          {Math.round(clamped)}%
        </span>
      </div>
    </div>
  );
}

function MetricBar({
  percent,
  color,
  styleType,
  height = 20,
  designStyle = 'apex',
}: {
  percent: number;
  color: string;
  styleType: 'glossy' | 'flat' | 'segmented';
  height?: number;
  designStyle?: DesignStyle;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const isRounded = designStyle !== 'industrial' && designStyle !== 'classic';

  if (styleType === 'segmented') {
    const segments = 22;
    const activeCount = Math.round((clamped / 100) * segments);
    return (
      <div className="w-full flex gap-[3px]" style={{ height }}>
        {Array.from({ length: segments }).map((_, i) => (
          <div
            key={i}
            className="flex-1 h-full rounded-[2px]"
            style={{
              backgroundColor: i < activeCount ? color : 'rgba(255,255,255,0.06)',
              opacity: i < activeCount ? 1 : 0.85,
              transition: 'background-color 180ms ease',
            }}
          />
        ))}
      </div>
    );
  }

  const darkEdge = adjustHex(color, 0.65);
  const brightCore = adjustHex(color, 1.18);
  const fillBg =
    styleType === 'glossy'
      ? `linear-gradient(180deg, ${brightCore} 0%, ${color} 45%, ${darkEdge} 100%)`
      : designStyle === 'apex' || designStyle === 'glass'
      ? `linear-gradient(90deg, ${adjustHex(color, 0.82)} 0%, ${color} 68%, ${brightCore} 100%)`
      : color;

  const trackBg =
    styleType === 'glossy'
      ? 'linear-gradient(180deg, #1b1d21 0%, #2a2d33 50%, #1d2024 100%)'
      : 'rgba(255, 255, 255, 0.065)';

  return (
    <div
      className="w-full overflow-hidden"
      style={{
        height,
        background: trackBg,
        borderRadius: isRounded ? '999px' : '3px',
      }}
    >
      <div
        className="h-full"
        style={{
          width: `${clamped}%`,
          background: fillBg,
          borderRadius: isRounded ? '999px' : '2px',
          boxShadow:
            (designStyle === 'apex' || designStyle === 'glass') && clamped > 2
              ? `0 0 12px ${hexToRgba(color, 0.4)}`
              : undefined,
          transition: 'width 280ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      />
    </div>
  );
}

function FpsGraph({
  history,
  maxValue,
  smoothing = 0,
  targetValue,
  showTargetLine = false,
  accentColor,
  mutedColor,
  cardBorder,
  designStyle,
}: {
  history: number[];
  maxValue: number;
  smoothing?: number;
  targetValue?: number;
  showTargetLine?: boolean;
  accentColor: string;
  mutedColor: string;
  cardBorder: string;
  designStyle: DesignStyle;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<Highcharts.Chart | null>(null);
  const isClassic = designStyle === 'classic';

  const stats = useMemo(() => {
    const nonZero = history.filter((v) => v > 0);
    const high = nonZero.length ? Math.max(...nonZero) : 0;
    const avg = nonZero.length ? nonZero.reduce((s, v) => s + v, 0) / nonZero.length : 0;
    const safeMax = Math.max(100, Math.ceil(Math.max(maxValue, high * 1.1) / 10) * 10);
    return { high, avg, safeMax };
  }, [history, maxValue]);

  const displayHistory = useMemo(() => smoothSeries(history, smoothing), [history, smoothing]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = Highcharts.chart(el, {
      chart: {
        type: 'areaspline',
        backgroundColor: isClassic ? '#050608' : 'transparent',
        margin: [10, 8, 10, 38],
        spacing: [0, 0, 0, 0],
        animation: false,
        style: { fontFamily: '"JetBrains Mono", ui-monospace, monospace' },
      },
      title: { text: undefined },
      credits: { enabled: false },
      legend: { enabled: false },
      exporting: { enabled: false },
      xAxis: {
        visible: true,
        lineColor: isClassic ? '#2e333a' : hexToRgba(mutedColor, 0.2),
        tickLength: 0,
        gridLineWidth: 0,
        labels: { enabled: false },
      },
      yAxis: {
        min: 0,
        max: stats.safeMax,
        tickAmount: 4,
        title: { text: undefined },
        gridLineWidth: 1,
        gridLineDashStyle: 'Dash',
        gridLineColor: hexToRgba(mutedColor, isClassic ? 0.22 : 0.14),
        labels: {
          style: { color: mutedColor, fontSize: '12px' },
          x: -6,
        },
        plotLines: [],
      },
      tooltip: {
        enabled: true,
        backgroundColor: '#0c1018',
        borderColor: accentColor,
        borderWidth: 1,
        shadow: false,
        style: { color: '#f3f4f6', fontSize: '12px' },
        headerFormat: '',
        pointFormat: '<b>{point.y:.0f}</b> FPS',
      },
      plotOptions: {
        areaspline: {
          animation: false,
          lineWidth: isClassic ? 2.3 : 2.8,
          color: accentColor,
          fillColor: {
            linearGradient: { x1: 0, y1: 0, x2: 0, y2: 1 },
            stops: [
              [0, hexToRgba(accentColor, isClassic ? 0.36 : 0.42)],
              [0.65, hexToRgba(accentColor, 0.1)],
              [1, hexToRgba(accentColor, 0.0)],
            ],
          },
          marker: {
            enabled: false,
            radius: 3.5,
            states: { hover: { enabled: true, radius: 4.5, fillColor: accentColor } },
          },
          states: { hover: { lineWidth: 3 } },
        },
      },
      series: [
        {
          type: 'areaspline',
          name: 'FPS',
          data: displayHistory.map((v, idx) =>
            idx === displayHistory.length - 1
              ? {
                  y: Math.round(v),
                  marker: { enabled: true, radius: 4.5, fillColor: '#ffffff', lineWidth: 2, lineColor: accentColor },
                }
              : Math.round(v)
          ),
        },
      ],
    });

    chartRef.current = chart;

    const ro = new ResizeObserver(() => {
      chartRef.current?.reflow();
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.destroy();
      chartRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accentColor, mutedColor, isClassic]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const yAxis = chart.yAxis[0];
    if (yAxis) {
      const plotLines: Highcharts.YAxisPlotLinesOptions[] = [];
      if (stats.high > 0) {
        plotLines.push({
          id: 'fps-high',
          value: stats.high,
          color: 'rgba(52, 211, 153, 0.5)',
          dashStyle: 'Dash',
          width: 1,
          zIndex: 4,
          label: {
            text: `MAX ${Math.round(stats.high)}`,
            align: 'right',
            x: -4,
            y: -4,
            style: { color: '#34d399', fontSize: '10px', fontWeight: '600' },
          },
        });
      }
      if (stats.avg > 0) {
        plotLines.push({
          id: 'fps-avg',
          value: stats.avg,
          color: hexToRgba(mutedColor, 0.45),
          dashStyle: 'Dot',
          width: 1,
          zIndex: 4,
          label: {
            text: `AVG ${Math.round(stats.avg)}`,
            align: 'right',
            x: -4,
            y: 12,
            style: { color: mutedColor, fontSize: '10px' },
          },
        });
      }
      if (showTargetLine && targetValue && targetValue > 0) {
        plotLines.push({
          id: 'fps-target',
          value: targetValue,
          color: hexToRgba(accentColor, 0.72),
          dashStyle: 'LongDash',
          width: 1.2,
          zIndex: 4,
          label: {
            text: `ZIEL ${Math.round(targetValue)}`,
            align: 'left',
            x: 6,
            y: -4,
            style: { color: accentColor, fontSize: '10px', fontWeight: '600' },
          },
        });
      }
      yAxis.update({ min: 0, max: stats.safeMax, plotLines }, false);
    }

    const series = chart.series[0];
    if (series) {
      series.setData(
        displayHistory.map((v, idx) =>
          idx === displayHistory.length - 1
            ? {
                y: Math.round(v),
                marker: { enabled: true, radius: 4.5, fillColor: '#ffffff', lineWidth: 2, lineColor: accentColor },
              }
            : Math.round(v)
        ),
        true,
        false,
        false
      );
    }
  }, [displayHistory, stats.safeMax, stats.high, stats.avg, accentColor, mutedColor, showTargetLine, targetValue]);

  return (
    <div
      className="relative overflow-hidden"
      style={{
        width: '100%',
        height: '100%',
        border: isClassic ? `1px solid ${cardBorder}` : 'none',
        backgroundColor: isClassic ? '#050608' : 'rgba(255,255,255,0.02)',
        borderRadius: isClassic ? '4px' : '12px',
      }}
    >
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
    </div>
  );
}

function NetSparkline({
  downHistory,
  upHistory,
  downColor,
  upColor,
}: {
  downHistory: number[];
  upHistory: number[];
  downColor: string;
  upColor: string;
}) {
  const uid = useId().replace(/:/g, '');
  const width = 200;
  const height = 74;
  const maxVal = Math.max(1, ...downHistory, ...upHistory) * 1.18;

  const toCoords = (arr: number[]) =>
    arr.map((v, i) => ({
      x: (i / Math.max(1, arr.length - 1)) * width,
      y: height - (v / maxVal) * (height - 10) - 5,
    }));

  const downPts = toCoords(downHistory);
  const upPts = toCoords(upHistory);
  const downPath = buildSmoothPath(downPts);
  const upPath = buildSmoothPath(upPts);
  const downArea = `${downPath} L ${width} ${height} L 0 ${height} Z`;
  const upArea = `${upPath} L ${width} ${height} L 0 ${height} Z`;

  return (
    <svg
      width="100%"
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="rounded-xl"
      style={{ backgroundColor: 'rgba(255,255,255,0.025)' }}
    >
      <defs>
        <linearGradient id={`nd-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={downColor} stopOpacity="0.34" />
          <stop offset="100%" stopColor={downColor} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`nu-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={upColor} stopOpacity="0.22" />
          <stop offset="100%" stopColor={upColor} stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke="rgba(255,255,255,0.07)" strokeDasharray="3 3" />
      <path d={downArea} fill={`url(#nd-${uid})`} />
      <path d={upArea} fill={`url(#nu-${uid})`} />
      <path d={downPath} fill="none" stroke={downColor} strokeWidth="2.4" strokeLinecap="round" />
      <path d={upPath} fill="none" stroke={upColor} strokeWidth="1.8" strokeLinecap="round" opacity="0.9" />
    </svg>
  );
}

function TempSparkline({ history, color }: { history: number[]; color: string }) {
  const uid = useId().replace(/:/g, '');
  if (!history || history.length < 2) return null;
  const width = 136;
  const height = 28;
  const minV = Math.max(20, Math.min(...history) - 5);
  const maxV = Math.max(minV + 14, Math.max(...history) + 4);
  const coords = history.map((v, i) => ({
    x: (i / Math.max(1, history.length - 1)) * width,
    y: height - ((v - minV) / (maxV - minV)) * (height - 6) - 3,
  }));
  const line = buildSmoothPath(coords);
  const area = `${line} L ${width} ${height} L 0 ${height} Z`;
  const last = coords[coords.length - 1];

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="rounded-md shrink-0 overflow-visible">
      <defs>
        <linearGradient id={`ts-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.32" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#ts-${uid})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
      {last && <circle cx={last.x} cy={last.y} r="3" fill="#ffffff" stroke={color} strokeWidth="1.6" />}
    </svg>
  );
}

function FrametimeSparkline({
  history,
  currentMs,
  warnMs = 16.7,
  critMs = 33.3,
  smoothing = 0,
  accentColor,
  warnColor,
  critColor,
  mutedColor,
}: {
  history: number[];
  currentMs: number;
  warnMs?: number;
  critMs?: number;
  smoothing?: number;
  accentColor: string;
  warnColor: string;
  critColor: string;
  mutedColor: string;
}) {
  const uid = useId().replace(/:/g, '');
  const rawVals = history && history.length >= 2 ? history : [0, 0];
  const vals = smoothSeries(rawVals, smoothing);
  const width = 260;
  const height = 28;
  const peak = Math.max(warnMs, ...rawVals);
  const maxY = Math.max(warnMs * 1.25, peak * 1.18);
  const lineColor = currentMs >= critMs ? critColor : currentMs >= warnMs ? warnColor : accentColor;
  const coords = vals.map((v, i) => ({
    x: (i / Math.max(1, vals.length - 1)) * width,
    y: height - Math.min(1, Math.max(0, v) / maxY) * (height - 4) - 2,
  }));
  const line = buildSmoothPath(coords);
  const area = `${line} L ${width} ${height} L 0 ${height} Z`;
  const refWarn = height - Math.min(1, warnMs / maxY) * (height - 4) - 2;
  const refCrit = critMs <= maxY ? height - Math.min(1, critMs / maxY) * (height - 4) - 2 : null;

  return (
    <div className="flex items-center gap-2.5 h-[32px] px-2.5 rounded-lg" style={{ backgroundColor: 'rgba(255,255,255,0.03)' }}>
      <span className="font-mono text-[12px] tracking-wide whitespace-nowrap shrink-0" style={{ color: mutedColor }}>
        FT
      </span>
      <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="flex-1 min-w-0">
        <defs>
          <linearGradient id={`ft-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={lineColor} stopOpacity="0.32" />
            <stop offset="100%" stopColor={lineColor} stopOpacity="0" />
          </linearGradient>
        </defs>
        <line x1="0" y1={refWarn} x2={width} y2={refWarn} stroke={hexToRgba(warnColor, 0.35)} strokeDasharray="3 3" />
        {refCrit !== null && (
          <line x1="0" y1={refCrit} x2={width} y2={refCrit} stroke={hexToRgba(critColor, 0.38)} strokeDasharray="2 3" />
        )}
        <path d={area} fill={`url(#ft-${uid})`} />
        <path d={line} fill="none" stroke={lineColor} strokeWidth="1.9" strokeLinecap="round" />
      </svg>
      <span className="font-mono tabular-nums text-[13px] font-semibold whitespace-nowrap shrink-0" style={{ color: currentMs > 0 ? lineColor : mutedColor }}>
        {currentMs > 0 ? `${currentMs.toFixed(1)} ms` : '0.0 ms'}
      </span>
    </div>
  );
}

function VramUsageChart({
  history,
  usedMb,
  totalMb,
  accentColor,
  warnColor,
  critColor,
  textColor,
  mutedColor,
  barStyle,
  designStyle,
  showPeak,
  fontScale,
}: {
  history: number[];
  usedMb: number;
  totalMb: number;
  accentColor: string;
  warnColor: string;
  critColor: string;
  textColor: string;
  mutedColor: string;
  barStyle: MonitorConfig['barStyle'];
  designStyle: DesignStyle;
  showPeak: boolean;
  fontScale: number;
}) {
  const uid = useId().replace(/:/g, '');
  const safeTotal = Math.max(256, totalMb);
  const series = history && history.length >= 2 ? history : [usedMb, usedMb];
  const pctSeries = series.map((mb) => Math.max(0, Math.min(100, (mb / safeTotal) * 100)));
  const currentPct = Math.max(0, Math.min(100, (usedMb / safeTotal) * 100));
  const peakMb = Math.max(usedMb, ...series);
  const lineColor = currentPct >= 92 ? critColor : currentPct >= 80 ? warnColor : accentColor;

  const width = 460;
  const height = 52;
  const padY = 5;
  const coords = pctSeries.map((pct, i) => ({
    x: (i / Math.max(1, pctSeries.length - 1)) * width,
    y: height - (pct / 100) * (height - padY * 2) - padY,
  }));
  const line = buildSmoothPath(coords);
  const area = `${line} L ${width} ${height} L 0 ${height} Z`;
  const last = coords[coords.length - 1];
  const y50 = height - 0.5 * (height - padY * 2) - padY;
  const y85 = height - 0.85 * (height - padY * 2) - padY;

  return (
    <div className="pt-2.5 border-t space-y-1.5" style={{ borderColor: hexToRgba(textColor, 0.08) }}>
      <div className="flex items-baseline justify-between gap-4">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <span
            className="whitespace-nowrap font-mono uppercase tracking-wider"
            style={{ color: mutedColor, fontSize: `${Math.round(15 * fontScale)}px` }}
          >
            VRAM-Auslastung
          </span>
          <span
            className="font-mono font-semibold tabular-nums whitespace-nowrap"
            style={{ color: lineColor, fontSize: `${Math.round(18 * fontScale)}px` }}
          >
            {currentPct.toFixed(1)}%
          </span>
        </div>
        <div className="flex items-baseline gap-3 shrink-0 font-mono tabular-nums">
          {showPeak && (
            <span style={{ color: mutedColor, fontSize: `${Math.round(14 * fontScale)}px` }}>
              Peak {(peakMb / 1024).toFixed(1)} GB
            </span>
          )}
          <span style={{ color: textColor, fontSize: `${Math.round(17 * fontScale)}px` }}>
            {(usedMb / 1024).toFixed(1)} / {(safeTotal / 1024).toFixed(0)} GB
          </span>
        </div>
      </div>

      <div
        className="relative rounded-lg overflow-hidden border"
        style={{
          height: `${height}px`,
          backgroundColor: 'rgba(255,255,255,0.025)',
          borderColor: hexToRgba(textColor, 0.07),
        }}
      >
        <svg
          width="100%"
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          className="block w-full h-full"
        >
          <defs>
            <linearGradient id={`vram-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={lineColor} stopOpacity="0.34" />
              <stop offset="100%" stopColor={lineColor} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <line x1="0" y1={y85} x2={width} y2={y85} stroke={hexToRgba(warnColor, 0.28)} strokeWidth="1" strokeDasharray="4 4" />
          <line x1="0" y1={y50} x2={width} y2={y50} stroke={hexToRgba(textColor, 0.09)} strokeWidth="1" strokeDasharray="3 4" />
          <path d={area} fill={`url(#vram-${uid})`} />
          <path d={line} fill="none" stroke={lineColor} strokeWidth="2.1" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          {last && (
            <circle
              cx={last.x}
              cy={last.y}
              r="3"
              fill="#ffffff"
              stroke={lineColor}
              strokeWidth="1.6"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
        <span
          className="pointer-events-none absolute right-2 top-0.5 font-mono text-[10px] leading-none"
          style={{ color: hexToRgba(warnColor, 0.65) }}
        >
          85%
        </span>
        <span
          className="pointer-events-none absolute right-2 bottom-1 font-mono text-[10px] leading-none"
          style={{ color: hexToRgba(mutedColor, 0.55) }}
        >
          0%
        </span>
      </div>

      <MetricBar
        percent={currentPct}
        color={lineColor}
        styleType={barStyle}
        height={6}
        designStyle={designStyle}
      />
    </div>
  );
}

function formatNetSpeed(kbs: number): { value: string; unit: string } {
  if (kbs >= 1024) {
    return { value: (kbs / 1024).toFixed(1), unit: 'MB/s' };
  }
  return { value: kbs.toFixed(1), unit: 'KB/s' };
}

export function SensorPanel({
  config,
  telemetry,
  isFullscreen = false,
  isBenchmarking = false,
  onExitFullscreen,
  onOpenSettings,
  onOpenTempHistory,
  onConfigChange,
}: SensorPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [boxSize, setBoxSize] = useState({ w: 960, h: 540 });
  const [now, setNow] = useState(() => new Date());
  const [dragCard, setDragCard] = useState<DragCardKey | null>(null);
  const [dragOver, setDragOver] = useState<DragCardKey | null>(null);
  const designStyle: DesignStyle = config.designStyle ?? 'apex';
  const isModern = designStyle !== 'classic';
  const isGlass = designStyle === 'glass';
  const isApex = designStyle === 'apex';
  const isIndustrial = designStyle === 'industrial';

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setBoxSize({ w: Math.max(100, rect.width), h: Math.max(100, rect.height) });
    };
    update();
    const obs = new ResizeObserver(update);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const fpsBelowSinceRef = useRef<number | null>(null);
  const lastFpsAlertLevelRef = useRef<'none' | 'warn' | 'crit'>('none');
  const lastFpsBeepMsRef = useRef<number>(0);
  const [fpsAlertTriggered, setFpsAlertTriggered] = useState(false);

  const baseW = 1920;
  const baseH = 1080;
  const targetRatio = config.width / Math.max(1, config.height);
  const scaleX = boxSize.w / baseW;
  const scaleY = boxSize.h / baseH;
  const uniformScale = Math.min(boxSize.w / baseW, boxSize.h / baseH);

  const displayTime = useMemo(() => {
    if (!config.useLiveClock) {
      return config.showSeconds ? '20:13:08' : '20:13';
    }
    return now.toLocaleTimeString('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
      second: config.showSeconds ? '2-digit' : undefined,
      hour12: !config.use24Hour,
    });
  }, [config.useLiveClock, config.showSeconds, config.use24Hour, now]);

  const displayDate = useMemo(() => {
    if (!config.useLiveClock) return '25.12.2026';
    const d = String(now.getDate()).padStart(2, '0');
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${d}.${m}.${now.getFullYear()}`;
  }, [config.useLiveClock, now]);

  const { theme } = config;
  const isEnhanced = config.layoutMode === 'enhanced';

  const panelOpacity = Math.max(0.2, Math.min(1, (config.windowOpacity ?? 100) / 100));
  const bgAlpha = Math.max(0, Math.min(1, (config.bgOpacity ?? 100) / 100));
  const showCheckerboard = !isFullscreen && (panelOpacity < 0.999 || bgAlpha < 0.999);
  const checkerboardStyle: React.CSSProperties | undefined = showCheckerboard
    ? {
        backgroundImage:
          'linear-gradient(45deg, rgba(148,163,184,0.16) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.16) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.16) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.16) 75%)',
        backgroundSize: '20px 20px',
        backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0',
        backgroundColor: '#0c1018',
      }
    : undefined;

  const useBlur = config.bgBlur !== false;
  const baseCardAlpha = isGlass ? 0.72 : isApex ? 0.9 : 1;
  const effectiveCardAlpha = baseCardAlpha * bgAlpha;
  const cardStyle: React.CSSProperties = {
    backgroundColor: hexToRgba(theme.cardBg, effectiveCardAlpha),
    border: `${config.borderWidth}px solid ${isGlass ? hexToRgba('#ffffff', 0.11) : theme.cardBorder}`,
    borderRadius: `${config.cardRadius}px`,
    backdropFilter: useBlur && (isGlass || isApex || bgAlpha < 0.999) && bgAlpha > 0.05 ? 'blur(16px)' : undefined,
    boxShadow:
      isApex || isGlass
        ? `inset 0 1px 0 rgba(255,255,255,0.065), 0 16px 40px -24px rgba(0,0,0,${(0.85 * bgAlpha).toFixed(2)})`
        : isModern && !isIndustrial
        ? 'inset 0 1px 0 rgba(255,255,255,0.04)'
        : undefined,
  };

  const canvasBackground: React.CSSProperties = isApex
    ? {
        backgroundColor: hexToRgba(theme.background, bgAlpha),
        backgroundImage: `radial-gradient(ellipse 68% 54% at 16% 14%, ${hexToRgba(theme.gaugeAccent, 0.13 * bgAlpha)}, transparent 65%), radial-gradient(ellipse 56% 48% at 86% 84%, ${hexToRgba(theme.fpsColor, 0.11 * bgAlpha)}, transparent 68%)`,
      }
    : isGlass
    ? {
        backgroundColor: hexToRgba(theme.background, bgAlpha),
        backgroundImage: `radial-gradient(ellipse 65% 60% at 18% 20%, ${hexToRgba(theme.gaugeAccent, 0.18 * bgAlpha)}, transparent 60%), radial-gradient(ellipse 60% 55% at 84% 22%, rgba(99,102,241,${(0.16 * bgAlpha).toFixed(3)}), transparent 60%), radial-gradient(ellipse 58% 50% at 50% 92%, ${hexToRgba(theme.fpsColor, 0.14 * bgAlpha)}, transparent 65%)`,
      }
    : isIndustrial
    ? {
        backgroundColor: hexToRgba(theme.background, bgAlpha),
        backgroundImage: `linear-gradient(to right, rgba(255,255,255,${(0.025 * bgAlpha).toFixed(4)}) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,${(0.025 * bgAlpha).toFixed(4)}) 1px, transparent 1px)`,
        backgroundSize: '48px 48px',
      }
    : { backgroundColor: hexToRgba(theme.background, bgAlpha) };

  const cpuTempColor = getSemanticColor(telemetry.cpuTempC, config.tempWarnC, config.tempCritC, theme.barGood, theme.barWarn, theme.barCrit);
  const cpuClockPct = Math.min(100, (telemetry.cpuClockMhz / Math.max(1, config.cpuMaxClockMhz)) * 100);
  const cpuFanColor = getSemanticColor(telemetry.cpuFanRpm, config.fanWarnRpm, config.fanCritRpm, theme.barGood, theme.barWarn, theme.barCrit);

  const gpuTempColor = getSemanticColor(telemetry.gpuTempC, config.tempWarnC, config.tempCritC, theme.barGood, theme.barWarn, theme.barCrit);
  const gpuClockPct = Math.min(100, (telemetry.gpuClockMhz / Math.max(1, config.gpuMaxClockMhz)) * 100);
  const gpuClockColor = getSemanticColor(gpuClockPct, 55, 92, theme.barGood, theme.barWarn, theme.barCrit);
  const gpuFanColor = getSemanticColor(telemetry.gpuFanRpm, config.fanWarnRpm, config.fanCritRpm, theme.barGood, theme.barWarn, theme.barCrit);
  const ramBarColor = getSemanticColor(telemetry.ramLoad, config.loadWarnPct, config.loadCritPct, theme.barGood, theme.barWarn, theme.barCrit);

  const alertsEnabled = config.tempAlertsEnabled !== false;
  const alertHighlight = alertsEnabled && config.tempAlertHighlight !== false;
  const alertPulse = alertsEnabled && config.tempAlertPulse !== false;
  const alertToast = alertsEnabled && config.tempAlertToast !== false;
  const cpuLimitC = config.cpuTempLimitC ?? config.tempCritC;
  const gpuLimitC = config.gpuTempLimitC ?? config.tempCritC;
  const cpuAlert: 'none' | 'warn' | 'crit' = !alertsEnabled
    ? 'none'
    : telemetry.cpuTempC >= cpuLimitC
    ? 'crit'
    : telemetry.cpuTempC >= config.tempWarnC
    ? 'warn'
    : 'none';
  const gpuAlert: 'none' | 'warn' | 'crit' = !alertsEnabled
    ? 'none'
    : telemetry.gpuTempC >= gpuLimitC || telemetry.gpuHotspotC >= gpuLimitC + 12
    ? 'crit'
    : telemetry.gpuTempC >= config.tempWarnC || telemetry.gpuHotspotC >= config.tempWarnC + 10
    ? 'warn'
    : 'none';

  const effectiveFpsTarget = config.fpsTarget && config.fpsTarget > 0 ? config.fpsTarget : config.monitorRefreshHz;
  const fpsBelowTargetAlertEnabled = Boolean(config.fpsBelowTargetAlert);
  const fpsAlertDelayMs = Math.max(0, Math.min(10, config.fpsAlertDelaySec ?? 2)) * 1000;
  const rawFpsBelow =
    fpsBelowTargetAlertEnabled && telemetry.fps > 0 && effectiveFpsTarget > 0 && telemetry.fps < effectiveFpsTarget;

  useEffect(() => {
    if (!rawFpsBelow) {
      fpsBelowSinceRef.current = null;
      setFpsAlertTriggered(false);
      return;
    }
    if (fpsBelowSinceRef.current === null) {
      fpsBelowSinceRef.current = Date.now();
    }
    const elapsed = Date.now() - fpsBelowSinceRef.current;
    if (fpsAlertDelayMs <= 0 || elapsed >= fpsAlertDelayMs) {
      setFpsAlertTriggered(true);
      return;
    }
    const remain = Math.max(50, fpsAlertDelayMs - elapsed);
    const tid = window.setTimeout(() => setFpsAlertTriggered(true), remain);
    return () => window.clearTimeout(tid);
  }, [rawFpsBelow, fpsAlertDelayMs, telemetry.fps]);

  const fpsTargetAlert: 'none' | 'warn' | 'crit' =
    !rawFpsBelow || (!fpsAlertTriggered && fpsAlertDelayMs > 0)
      ? 'none'
      : telemetry.fps / effectiveFpsTarget < 0.75
      ? 'crit'
      : 'warn';

  useEffect(() => {
    const prev = lastFpsAlertLevelRef.current;
    lastFpsAlertLevelRef.current = fpsTargetAlert;
    if (config.fpsAlertSound && prev === 'none' && fpsTargetAlert !== 'none') {
      const nowMs = Date.now();
      if (nowMs - lastFpsBeepMsRef.current >= 15000) {
        lastFpsBeepMsRef.current = nowMs;
        try {
          const AudioCtx =
            window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx) {
            const ctx = new AudioCtx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.value = fpsTargetAlert === 'crit' ? 520 : 660;
            gain.gain.setValueAtTime(0.06, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.19);
            window.setTimeout(() => {
              ctx.close().catch(() => {});
            }, 300);
          }
        } catch {
          // Ignore autoplay restriction errors
        }
      }
    }
  }, [fpsTargetAlert, config.fpsAlertSound]);

  const fpsDisplayColor =
    fpsTargetAlert === 'crit' ? theme.barCrit : fpsTargetAlert === 'warn' ? theme.barWarn : theme.fpsColor;
  const fpsCardAlertStyle: React.CSSProperties =
    fpsTargetAlert !== 'none'
      ? {
          borderColor: hexToRgba(fpsDisplayColor, 0.8),
          boxShadow: `0 0 0 1px ${hexToRgba(fpsDisplayColor, 0.35)}, inset 0 0 28px ${hexToRgba(fpsDisplayColor, 0.08)}`,
        }
      : {};

  const getAlertStyle = (level: 'none' | 'warn' | 'crit'): React.CSSProperties => {
    if (!alertHighlight || level === 'none') return {};
    const c = level === 'crit' ? theme.barCrit : theme.barWarn;
    return {
      border: `${Math.max(2, config.borderWidth)}px solid ${hexToRgba(c, level === 'crit' ? 0.92 : 0.65)}`,
      boxShadow: `0 0 ${level === 'crit' ? 32 : 20}px ${hexToRgba(c, level === 'crit' ? 0.32 : 0.16)}, inset 0 1px 0 ${hexToRgba(c, 0.25)}`,
    };
  };

  const downFmt = formatNetSpeed(telemetry.netDownKbs);
  const upFmt = formatNetSpeed(telemetry.netUpKbs);
  const vramPct = Math.min(100, (telemetry.gpuVramUsedMb / Math.max(1, config.gpuVramTotalMb)) * 100);
  const maskedIp = config.hideIp ? '***.***.***.***' : config.networkIp;
  const pad = Math.round(28 * config.paddingScale);
  const gap = Math.round(24 * config.paddingScale);
  const fScale = config.fontScale;

  const rowOrder: RowKey[] =
    Array.isArray(config.rowOrder) && config.rowOrder.length === 3 ? config.rowOrder : ['top', 'mid', 'bot'];
  const botCardOrder: BotCardKey[] =
    Array.isArray(config.botCardOrder) && config.botCardOrder.length === 3 ? config.botCardOrder : ['ram', 'net', 'storage'];

  const canDrag = Boolean(onConfigChange && !isFullscreen);
  const canDropOn = (target: DragCardKey): boolean => {
    if (!dragCard || dragCard === target) return false;
    if ((dragCard === 'clock' || dragCard === 'fps') && (target === 'clock' || target === 'fps')) return true;
    if ((dragCard === 'cpu' || dragCard === 'gpu') && (target === 'cpu' || target === 'gpu')) return true;
    const botSet = new Set<string>(['ram', 'net', 'storage']);
    return botSet.has(dragCard) && botSet.has(target);
  };

  const handleCardDrop = (target: DragCardKey) => {
    if (!onConfigChange || !dragCard || !canDropOn(target)) {
      setDragCard(null);
      setDragOver(null);
      return;
    }
    if (dragCard === 'clock' || dragCard === 'fps') {
      onConfigChange({ ...config, swapTopRow: !config.swapTopRow });
    } else if (dragCard === 'cpu' || dragCard === 'gpu') {
      onConfigChange({ ...config, swapMidRow: !config.swapMidRow });
    } else {
      const nextOrder = [...botCardOrder];
      const i = nextOrder.indexOf(dragCard as BotCardKey);
      const j = nextOrder.indexOf(target as BotCardKey);
      if (i !== -1 && j !== -1) {
        [nextOrder[i], nextOrder[j]] = [nextOrder[j], nextOrder[i]];
        onConfigChange({ ...config, botCardOrder: nextOrder });
      }
    }
    setDragCard(null);
    setDragOver(null);
  };

  const dndProps = (key: DragCardKey) => ({
    draggable: canDrag,
    onDragStart: () => setDragCard(key),
    onDragOver: (e: React.DragEvent) => {
      if (canDropOn(key)) {
        e.preventDefault();
        if (dragOver !== key) setDragOver(key);
      }
    },
    onDragLeave: () => {
      if (dragOver === key) setDragOver(null);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      handleCardDrop(key);
    },
    onDragEnd: () => {
      setDragCard(null);
      setDragOver(null);
    },
  });

  const dndStyle = (key: DragCardKey): React.CSSProperties => {
    if (dragOver === key && canDropOn(key)) {
      return { outline: `2px dashed ${theme.gaugeAccent}`, outlineOffset: '-2px', cursor: 'grabbing' };
    }
    if (dragCard === key) {
      return { opacity: 0.72, cursor: 'grabbing' };
    }
    return canDrag ? { cursor: 'grab' } : {};
  };

  const topCount = (config.showClockCard ? 1 : 0) + (config.showFpsCard ? 1 : 0);
  const midCount = (config.showCpuCard ? 1 : 0) + (config.showGpuCard ? 1 : 0);
  const botCount = (config.showRamCard ? 1 : 0) + (config.showNetworkCard ? 1 : 0) + (config.showStorageCard ? 1 : 0);
  const enabledDrives = config.drives
    .map((drive, idx) => ({ drive, idx }))
    .filter(({ drive }) => drive.enabled !== false);
  const driveCount = enabledDrives.length;
  const cpuHasRightBars = config.showCpuTemp || config.showCpuClock || config.showCpuFan;
  const gpuHasRightBars = config.showGpuTemp || config.showGpuClock || config.showGpuFan;

  const wrapperStyle: React.CSSProperties = isFullscreen
    ? { width: '100%', height: '100%' }
    : {
        aspectRatio: `${Math.max(0.45, Math.min(4.2, targetRatio))}`,
        maxHeight: '100%',
        maxWidth: '100%',
        width: targetRatio >= 1 ? '100%' : 'auto',
        height: targetRatio < 1 ? '100%' : 'auto',
      };

  const displayFont = isModern ? '"Outfit", system-ui, sans-serif' : '"DM Sans", system-ui, sans-serif';

  const bgImgOpacity = Math.max(0, Math.min(1, (config.bgImageOpacity ?? 35) / 100));

  if (config.startMiniOverlay) {
    const gpuFanPctVal = telemetry.gpuFanPct ?? Math.round((telemetry.gpuFanRpm / Math.max(1, config.gpuMaxFanRpm)) * 100);
    return (
      <div
        className={`relative flex items-center justify-center rounded-xl ${isFullscreen ? 'fixed inset-0 z-50 bg-black rounded-none' : 'w-full h-full p-6'}`}
        style={checkerboardStyle}
      >
        <div className="flex flex-col items-center gap-4 w-full max-w-[960px]" style={{ opacity: panelOpacity }}>
          <div
            className="w-full px-7 py-4 flex items-center justify-between gap-6 shadow-2xl font-mono tabular-nums"
            style={cardStyle}
          >
            <div className="flex items-baseline gap-2 shrink-0">
              <span className="text-3xl font-bold" style={{ color: theme.fpsColor, fontFamily: displayFont }}>
                {Math.round(telemetry.fps)}
              </span>
              <span className="text-xs font-sans font-semibold tracking-wider uppercase" style={{ color: theme.textMuted }}>
                FPS
              </span>
              {isBenchmarking && (
                <span className="ml-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-500/20 text-rose-400 border border-rose-500/40">
                  REC
                </span>
              )}
              {config.clickThrough && (
                <span className="ml-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/35">
                  F8
                </span>
              )}
            </div>
            <div className="h-7 w-px bg-white/10" />
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs" style={{ color: theme.textMuted }}>CPU</span>
              <span className="text-lg font-semibold" style={{ color: theme.textPrimary }}>{Math.round(telemetry.cpuLoad)}%</span>
              <span className="text-lg font-semibold" style={{ color: cpuTempColor }}>{Math.round(telemetry.cpuTempC)}°C</span>
            </div>
            <div className="h-7 w-px bg-white/10" />
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs" style={{ color: theme.textMuted }}>GPU</span>
              <span className="text-lg font-semibold" style={{ color: theme.textPrimary }}>{Math.round(telemetry.gpuLoad)}%</span>
              <span className="text-lg font-semibold" style={{ color: gpuTempColor }}>{Math.round(telemetry.gpuTempC)}°C</span>
              <span className="text-sm" style={{ color: theme.textMuted }}>{Math.round(telemetry.gpuPowerW)}W</span>
              {config.showGpuFanPct && (
                <span className="text-xs" style={{ color: theme.textMuted }}>
                  {gpuFanPctVal > 0 ? `${gpuFanPctVal}%` : 'Stop'}
                </span>
              )}
            </div>
            <div className="h-7 w-px bg-white/10" />
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs" style={{ color: theme.textMuted }}>RAM</span>
              <span className="text-lg font-semibold" style={{ color: ramBarColor }}>{Math.round(telemetry.ramLoad)}%</span>
            </div>
            {config.showDriveIo && (
              <>
                <div className="h-7 w-px bg-white/10" />
                <div className="flex items-center gap-2 text-xs shrink-0" style={{ color: theme.textMuted }}>
                  <span>R {(telemetry.diskReadMbs ?? 0).toFixed(0)}</span>
                  <span>W {(telemetry.diskWriteMbs ?? 0).toFixed(0)} MB/s</span>
                </div>
              </>
            )}
          </div>
          <span className="text-xs text-zinc-500">
            Mini-Overlay-Vorschau · in der Windows-App jederzeit mit Taste F10 umschaltbar
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={`relative flex items-center justify-center ${isFullscreen ? 'fixed inset-0 z-50 bg-black' : 'w-full h-full'}`}>
      {isFullscreen && onExitFullscreen && (
        <button
          onClick={onExitFullscreen}
          className="fixed top-4 right-4 z-[60] px-4 py-2 text-xs font-medium text-zinc-200 bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700 rounded-md transition-colors opacity-40 hover:opacity-100 whitespace-nowrap"
        >
          Vollbild beenden (Esc)
        </button>
      )}

      <div
        ref={containerRef}
        className="relative overflow-hidden shadow-2xl"
        style={{
          ...wrapperStyle,
          ...checkerboardStyle,
          border: isFullscreen ? 'none' : '1px solid rgba(255,255,255,0.08)',
          borderRadius: isFullscreen ? 0 : '12px',
        }}
      >
        <div
          style={{
            position: 'absolute',
            inset: 0,
            opacity: panelOpacity,
          }}
        >
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: `${baseW}px`,
            height: `${baseH}px`,
            ...canvasBackground,
            transform:
              config.scaleMode === 'stretch'
                ? `translate(-50%, -50%) scale(${scaleX}, ${scaleY})`
                : `translate(-50%, -50%) scale(${uniformScale})`,
            transformOrigin: 'center center',
            padding: `${pad}px`,
            display: 'flex',
            flexDirection: 'column',
            gap: `${gap}px`,
            boxSizing: 'border-box',
            fontFamily: '"DM Sans", system-ui, sans-serif',
          }}
        >
          {/* Optional custom background image */}
          {config.bgImageDataUrl && bgImgOpacity > 0 && (
            <img
              src={config.bgImageDataUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none select-none"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                opacity: bgImgOpacity,
                zIndex: 0,
              }}
            />
          )}
          {/* Floating Settings Gear fallback when FPS card is hidden */}
          {!config.showFpsCard && (
            <button
              type="button"
              onClick={onOpenSettings}
              title="Einstellungen"
              aria-label="Einstellungen öffnen"
              className="absolute z-20 flex items-center justify-center rounded-full transition-opacity cursor-pointer opacity-75 hover:opacity-100"
              style={{
                top: `${pad + 12}px`,
                right: `${pad + 12}px`,
                width: '52px',
                height: '52px',
                backgroundColor: hexToRgba(theme.cardBg, 0.9),
                border: `1px solid ${theme.cardBorder}`,
                color: theme.textPrimary,
              }}
            >
              <Settings size={24} strokeWidth={1.8} />
            </button>
          )}

          {/* Critical Temperature Toast Banner */}
          {alertToast && (cpuAlert === 'crit' || gpuAlert === 'crit') && (
            <div
              className={`absolute z-30 flex items-center gap-3 px-5 py-2.5 rounded-lg font-mono text-[18px] shadow-2xl ${alertPulse ? 'animate-pulse' : ''}`}
              style={{
                bottom: `${pad + 14}px`,
                left: '50%',
                transform: 'translateX(-50%)',
                backgroundColor: hexToRgba('#14080a', 0.94),
                border: `1.5px solid ${theme.barCrit}`,
                color: theme.textPrimary,
                boxShadow: `0 0 28px ${hexToRgba(theme.barCrit, 0.35)}`,
              }}
            >
              <AlertTriangle size={20} color={theme.barCrit} />
              <span className="font-semibold" style={{ color: theme.barCrit }}>Temperatur-Alarm:</span>
              <span>
                {cpuAlert === 'crit' ? `CPU ${Math.round(telemetry.cpuTempC)}°C (Limit ${cpuLimitC}°C)` : ''}
                {cpuAlert === 'crit' && gpuAlert === 'crit' ? ' · ' : ''}
                {gpuAlert === 'crit'
                  ? `GPU ${Math.round(telemetry.gpuTempC)}°C (Limit ${gpuLimitC}°C · HS ${Math.round(telemetry.gpuHotspotC)}°C)`
                  : ''}
              </span>
            </div>
          )}

          {rowOrder.map((rowKey) => {
            if (rowKey === 'top' && topCount > 0) {
              return (
            <div
              key="row-top"
              style={{
                position: 'relative',
                zIndex: 1,
                display: 'grid',
                gridTemplateColumns:
                  topCount === 2 ? (config.swapTopRow ? '1.08fr 0.92fr' : '0.92fr 1.08fr') : '1fr',
                gap: `${gap}px`,
                height: '190px',
                flexShrink: 0,
              }}
            >
              {/* Top Left: Clock / Date / Volume / Motherboard */}
              {config.showClockCard && (
                <div
                  {...dndProps('clock')}
                  style={{
                    ...cardStyle,
                    ...dndStyle('clock'),
                    order: config.swapTopRow ? 2 : 1,
                    padding: '20px 36px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '32px',
                  }}
                >
                  <div
                    className="font-semibold tabular-nums leading-none whitespace-nowrap"
                    style={{
                      color: theme.textPrimary,
                      fontFamily: displayFont,
                      fontSize: `${Math.round((config.showSeconds ? 80 : 114) * fScale)}px`,
                      letterSpacing: '-0.04em',
                    }}
                  >
                    {displayTime}
                  </div>

                  {(config.showClockDate || config.showVolume || config.showMotherboard || config.showBoardTemp) && (
                    <>
                      <div className="h-[68%] w-px shrink-0" style={{ backgroundColor: hexToRgba(theme.textPrimary, 0.08) }} />
                      <div
                        className="flex flex-col justify-between h-full py-2.5 flex-1 min-w-0"
                        style={{ maxWidth: topCount === 1 ? '920px' : '480px' }}
                      >
                        <div className="flex items-center justify-between gap-6">
                          {config.showClockDate ? (
                            <span
                              className="font-mono tabular-nums whitespace-nowrap"
                              style={{ color: theme.textPrimary, fontSize: `${Math.round(28 * fScale)}px` }}
                            >
                              {displayDate}
                            </span>
                          ) : <span />}
                          {config.showVolume && (
                            <div className="flex items-center gap-3 whitespace-nowrap">
                              <span style={{ color: theme.textMuted, fontSize: `${Math.round(20 * fScale)}px` }}>
                                Lautstärke
                              </span>
                              <span
                                className="font-mono tabular-nums font-semibold"
                                style={{ color: theme.textPrimary, fontSize: `${Math.round(26 * fScale)}px` }}
                              >
                                {Math.round(telemetry.volumePct)}%
                              </span>
                            </div>
                          )}
                        </div>

                        {config.showVolume && isModern && (
                          <MetricBar
                            percent={telemetry.volumePct}
                            color={theme.gaugeAccent}
                            styleType={config.barStyle}
                            height={6}
                            designStyle={designStyle}
                          />
                        )}

                        <div className="flex items-center justify-between gap-4">
                          {config.showMotherboard ? (
                            <span
                              className="truncate"
                              style={{ color: theme.textMuted, fontSize: `${Math.round(21 * fScale)}px` }}
                            >
                              {config.motherboardName}
                            </span>
                          ) : <span />}
                          {config.showBoardTemp && (
                            <span
                              className="font-mono tabular-nums whitespace-nowrap font-medium"
                              style={{ color: theme.textPrimary, fontSize: `${Math.round(26 * fScale)}px` }}
                            >
                              {Math.round(telemetry.boardTempC)}°C
                            </span>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Top Right: FPS + Hz + VRAM + Graph */}
              {config.showFpsCard && (
                <div
                  {...dndProps('fps')}
                  className={config.fpsAlertPulse && fpsTargetAlert !== 'none' ? 'animate-pulse' : undefined}
                  style={{
                    ...cardStyle,
                    ...fpsCardAlertStyle,
                    ...dndStyle('fps'),
                    order: config.swapTopRow ? 1 : 2,
                    padding: '18px 28px 18px 36px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '28px',
                  }}
                >
                  <div className="flex flex-col justify-center shrink-0" style={{ minWidth: '300px' }}>
                    <div className="flex items-baseline gap-3">
                      <span
                        className="font-bold tabular-nums leading-none"
                        style={{
                          color: fpsDisplayColor,
                          fontFamily: displayFont,
                          fontSize: `${Math.round(86 * fScale)}px`,
                          letterSpacing: '-0.04em',
                          textShadow:
                            isApex || isGlass || fpsTargetAlert !== 'none'
                              ? `0 0 28px ${hexToRgba(fpsDisplayColor, fpsTargetAlert !== 'none' ? 0.42 : 0.35)}`
                              : undefined,
                        }}
                      >
                        {Math.round(telemetry.fps)}
                      </span>
                      <span
                        className="font-sans font-semibold tracking-[0.1em] leading-none"
                        style={{
                          color: theme.textMuted,
                          fontSize: `${Math.round(30 * fScale)}px`,
                        }}
                      >
                        FPS
                      </span>
                      {fpsTargetAlert !== 'none' && (
                        <span
                          className="self-center px-2 py-0.5 rounded font-mono text-[12px] font-bold tracking-wide whitespace-nowrap tabular-nums"
                          title={`Unter FPS-Ziel (${effectiveFpsTarget} FPS)`}
                          style={{
                            backgroundColor: hexToRgba(fpsDisplayColor, 0.18),
                            border: `1px solid ${hexToRgba(fpsDisplayColor, 0.65)}`,
                            color: fpsDisplayColor,
                          }}
                        >
                          −{Math.max(1, Math.round(effectiveFpsTarget - telemetry.fps))}
                        </span>
                      )}
                      {isBenchmarking && (
                        <span
                          className="self-center px-2 py-0.5 rounded font-mono text-[13px] font-bold tracking-wider"
                          style={{
                            backgroundColor: 'rgba(244, 63, 94, 0.22)',
                            border: '1px solid rgba(244, 63, 94, 0.6)',
                            color: '#fb7185',
                          }}
                        >
                          REC
                        </span>
                      )}
                      {config.clickThrough && (
                        <span
                          className="self-center px-2 py-0.5 rounded font-mono text-[11px] font-semibold tracking-wide whitespace-nowrap"
                          style={{
                            backgroundColor: 'rgba(34, 211, 238, 0.16)',
                            border: '1px solid rgba(34, 211, 238, 0.5)',
                            color: '#67e8f9',
                          }}
                        >
                          F8
                        </span>
                      )}
                    </div>

                    {(config.showMonitorHz || config.showVramTop || telemetry.fpsLow1 > 0 || (telemetry.fpsHigh ?? 0) > 0) && (
                      <div className="flex flex-col gap-1.5 mt-2.5 font-mono tabular-nums">
                        <div className="flex items-center gap-3 text-[20px] leading-none" style={{ color: theme.textMuted }}>
                          {config.showMonitorHz && (
                            <span className="whitespace-nowrap">
                              <span style={{ color: theme.textPrimary }}>{config.monitorRefreshHz}</span> Hz
                            </span>
                          )}
                          {config.showMonitorHz && config.showVramTop && <span aria-hidden="true">·</span>}
                          {config.showVramTop && (
                            <span className="whitespace-nowrap">
                              <span style={{ color: theme.textPrimary }}>{Math.round(telemetry.gpuVramUsedMb)}</span> MB
                            </span>
                          )}
                        </div>
                        {(() => {
                          const nz = telemetry.fpsHistory.filter((v) => v > 0);
                          const highVal = telemetry.fpsHigh ?? (nz.length ? Math.max(...nz) : 0);
                          const avgVal = telemetry.fpsAvg ?? (nz.length ? nz.reduce((a, b) => a + b, 0) / nz.length : 0);
                          const low01Val = telemetry.fpsLow01 ?? (telemetry.fpsLow1 > 0 ? Math.max(1, telemetry.fpsLow1 * 0.84) : 0);
                          if (highVal <= 0 && avgVal <= 0 && telemetry.fpsLow1 <= 0) return null;
                          return (
                            <div className="flex items-center gap-2.5 text-[14px] leading-none whitespace-nowrap">
                              <span>
                                <span style={{ color: theme.textMuted }}>MAX </span>
                                <span style={{ color: theme.barGood }}>{Math.round(highVal)}</span>
                              </span>
                              <span aria-hidden="true" style={{ color: theme.textMuted }}>·</span>
                              <span>
                                <span style={{ color: theme.textMuted }}>AVG </span>
                                <span style={{ color: theme.textPrimary }}>{Math.round(avgVal)}</span>
                              </span>
                              {telemetry.fpsLow1 > 0 && (
                                <>
                                  <span aria-hidden="true" style={{ color: theme.textMuted }}>·</span>
                                  <span>
                                    <span style={{ color: theme.textMuted }}>1% </span>
                                    <span style={{ color: theme.barWarn }}>{Math.round(telemetry.fpsLow1)}</span>
                                  </span>
                                </>
                              )}
                              {config.showFpsLow01 !== false && low01Val > 0 && (
                                <>
                                  <span aria-hidden="true" style={{ color: theme.textMuted }}>·</span>
                                  <span>
                                    <span style={{ color: theme.textMuted }}>0.1% </span>
                                    <span style={{ color: theme.barCrit }}>{Math.round(low01Val)}</span>
                                  </span>
                                </>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>

                  {(config.showFpsGraph || config.showFrametimeGraph !== false) && (
                    <div className="flex-1 h-full py-0.5 min-w-0 flex flex-col gap-1.5">
                      {config.showFpsGraph && (
                        <div className="flex-1 min-h-0">
                          <FpsGraph
                            history={telemetry.fpsHistory}
                            maxValue={Math.max(60, effectiveFpsTarget)}
                            smoothing={config.graphSmoothing ?? 0}
                            targetValue={effectiveFpsTarget}
                            showTargetLine={fpsBelowTargetAlertEnabled}
                            accentColor={fpsDisplayColor}
                            mutedColor={theme.textMuted}
                            cardBorder={theme.cardBorder}
                            designStyle={designStyle}
                          />
                        </div>
                      )}
                      {config.showFrametimeGraph !== false && (
                        <FrametimeSparkline
                          history={telemetry.frametimeHistory ?? []}
                          currentMs={telemetry.frametimeMs ?? (telemetry.fps > 0 ? 1000 / telemetry.fps : 0)}
                          warnMs={config.frametimeWarnMs ?? 16.7}
                          critMs={config.frametimeCritMs ?? 33.3}
                          smoothing={config.graphSmoothing ?? 0}
                          accentColor={theme.gaugeAccent}
                          warnColor={theme.barWarn}
                          critColor={theme.barCrit}
                          mutedColor={theme.textMuted}
                        />
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={onOpenSettings}
                    title="Einstellungen"
                    aria-label="Einstellungen öffnen"
                    className="shrink-0 flex items-center justify-center rounded-full transition-opacity cursor-pointer opacity-70 hover:opacity-100"
                    style={{
                      width: '48px',
                      height: '48px',
                      backgroundColor: 'rgba(255,255,255,0.04)',
                      border: `1px solid ${hexToRgba(theme.textPrimary, 0.14)}`,
                      color: theme.textPrimary,
                    }}
                  >
                    <Settings size={22} strokeWidth={1.8} />
                  </button>
                </div>
              )}
            </div>
              );
            }
            if (rowKey === 'mid' && midCount > 0) {
              return (
            <div
              key="row-mid"
              style={{
                position: 'relative',
                zIndex: 1,
                display: 'grid',
                gridTemplateColumns: `repeat(${midCount}, 1fr)`,
                gap: `${gap}px`,
                flex: 1,
                minHeight: 0,
              }}
            >
              {/* Middle Left: CPU */}
              {config.showCpuCard && (
                <div
                  {...dndProps('cpu')}
                  className={alertPulse && cpuAlert === 'crit' ? 'animate-pulse' : undefined}
                  style={{
                    ...cardStyle,
                    ...getAlertStyle(cpuAlert),
                    ...dndStyle('cpu'),
                    order: config.swapMidRow ? 2 : 1,
                    padding: '30px 40px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div className="flex items-center justify-between gap-4 pb-4 border-b" style={{ borderColor: hexToRgba(theme.textPrimary, 0.07) }}>
                    <div className="flex items-center gap-4 min-w-0">
                      {config.showIcons && <CpuIcon color={theme.gaugeAccent} size={46} />}
                      <div className="min-w-0">
                        <div
                          className="font-semibold truncate leading-tight"
                          style={{ color: theme.textPrimary, fontFamily: displayFont, fontSize: `${Math.round(34 * fScale)}px` }}
                        >
                          {config.cpuName}
                        </div>
                        <div className="text-[16px] mt-0.5 flex items-center gap-2" style={{ color: theme.textMuted }}>
                          <span>Prozessor</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">Max {config.cpuMaxClockMhz} MHz</span>
                          {config.showVoltages === true && (telemetry.cpuVoltageV ?? 0) > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums" style={{ color: theme.textPrimary }}>
                                {(telemetry.cpuVoltageV ?? 0).toFixed(2)} V
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    {isEnhanced && config.showPeakValues && (
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div style={{ color: theme.textMuted, fontSize: '14px' }}>Peak</div>
                        <div className="font-semibold" style={{ color: getSemanticColor(telemetry.cpuPeakTempC, config.tempWarnC, config.tempCritC, theme.textPrimary, theme.barWarn, theme.barCrit), fontSize: `${Math.round(24 * fScale)}px` }}>
                          {Math.round(telemetry.cpuPeakTempC)}°C
                        </div>
                      </div>
                    )}
                  </div>

                  <div className={`flex items-center ${cpuHasRightBars ? 'justify-between' : 'justify-center'} gap-10 flex-1 my-2`}>
                    <CircularGauge
                      percent={telemetry.cpuLoad}
                      powerW={telemetry.cpuPowerW}
                      showPower={config.showCpuPower}
                      trackColor={theme.gaugeTrack}
                      accentColor={theme.gaugeAccent}
                      warnColor={theme.barWarn}
                      critColor={theme.barCrit}
                      goodColor={theme.barGood}
                      textColor={theme.textPrimary}
                      mutedColor={theme.textMuted}
                      designStyle={designStyle}
                      size={350}
                      fontScale={fScale}
                      label="CPU LOAD"
                    />

                    {cpuHasRightBars && (
                      <div className="flex-1 flex flex-col justify-center gap-8 min-w-0">
                        {config.showCpuTemp && (
                          <div>
                            <div className="flex items-center justify-between gap-3 mb-2.5">
                              <span style={{ color: theme.textMuted, fontSize: `${Math.round(23 * fScale)}px` }}>
                                Temperatur
                              </span>
                              <div className="flex items-center gap-4">
                                {config.showTempSparkline && (
                                  onOpenTempHistory && !isFullscreen ? (
                                    <button
                                      type="button"
                                      onClick={onOpenTempHistory}
                                      title="Detaillierten Temperaturverlauf öffnen"
                                      className="rounded-md p-0.5 transition-opacity hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                                      style={{ cursor: 'pointer' }}
                                    >
                                      <TempSparkline history={telemetry.cpuTempHistory ?? []} color={cpuTempColor} />
                                    </button>
                                  ) : (
                                    <TempSparkline history={telemetry.cpuTempHistory ?? []} color={cpuTempColor} />
                                  )
                                )}
                                <span
                                  className="font-mono font-semibold tabular-nums"
                                  style={{ color: theme.textPrimary, fontSize: `${Math.round(30 * fScale)}px`, minWidth: '82px', textAlign: 'right' }}
                                >
                                  {Math.round(telemetry.cpuTempC)}°C
                                </span>
                              </div>
                            </div>
                            <MetricBar
                              percent={telemetry.cpuTempC}
                              color={cpuTempColor}
                              styleType={config.barStyle}
                              height={isModern ? 16 : 24}
                              designStyle={designStyle}
                            />
                          </div>
                        )}

                        {config.showCpuClock && (
                          <div>
                            <div className="flex items-baseline justify-between mb-2.5">
                              <span style={{ color: theme.textMuted, fontSize: `${Math.round(23 * fScale)}px` }}>
                                Taktfrequenz
                              </span>
                              <span
                                className="font-mono font-semibold tabular-nums"
                                style={{ color: theme.textPrimary, fontSize: `${Math.round(30 * fScale)}px` }}
                              >
                                {Math.round(telemetry.cpuClockMhz)} <span style={{ color: theme.textMuted, fontSize: `${Math.round(20 * fScale)}px`, fontWeight: 400 }}>MHz</span>
                              </span>
                            </div>
                            <MetricBar
                              percent={cpuClockPct}
                              color={theme.gaugeAccent}
                              styleType={config.barStyle}
                              height={isModern ? 16 : 24}
                              designStyle={designStyle}
                            />
                          </div>
                        )}

                        {config.showCpuFan && (
                          <div>
                            <div className="flex items-baseline justify-between mb-2.5">
                              <span style={{ color: theme.textMuted, fontSize: `${Math.round(23 * fScale)}px` }}>
                                Lüfter
                              </span>
                              <span
                                className="font-mono font-semibold tabular-nums"
                                style={{ color: theme.textPrimary, fontSize: `${Math.round(30 * fScale)}px` }}
                              >
                                {Math.round(telemetry.cpuFanRpm)} <span style={{ color: theme.textMuted, fontSize: `${Math.round(20 * fScale)}px`, fontWeight: 400 }}>RPM</span>
                              </span>
                            </div>
                            <MetricBar
                              percent={(telemetry.cpuFanRpm / Math.max(1, config.cpuMaxFanRpm)) * 100}
                              color={cpuFanColor}
                              styleType={config.barStyle}
                              height={isModern ? 16 : 24}
                              designStyle={designStyle}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Middle Right: GPU */}
              {config.showGpuCard && (
                <div
                  {...dndProps('gpu')}
                  className={alertPulse && gpuAlert === 'crit' ? 'animate-pulse' : undefined}
                  style={{
                    ...cardStyle,
                    ...getAlertStyle(gpuAlert),
                    ...dndStyle('gpu'),
                    order: config.swapMidRow ? 1 : 2,
                    padding: isEnhanced && config.showVramBar ? '22px 40px' : '30px 40px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div className="flex items-center justify-between gap-4 pb-4 border-b" style={{ borderColor: hexToRgba(theme.textPrimary, 0.07) }}>
                    <div className="flex items-center gap-4 min-w-0">
                      {config.showIcons && <GpuIcon color={theme.fpsColor} size={50} />}
                      <div className="min-w-0">
                        <div
                          className="font-semibold truncate leading-tight"
                          style={{ color: theme.textPrimary, fontFamily: displayFont, fontSize: `${Math.round(32 * fScale)}px` }}
                        >
                          {config.gpuName}
                        </div>
                        <div className="text-[16px] mt-0.5 flex items-center gap-2" style={{ color: theme.textMuted }}>
                          <span>Grafikkarte</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{(config.gpuVramTotalMb / 1024).toFixed(0)} GB VRAM</span>
                          {config.showMemClock !== false && (telemetry.gpuMemClockMhz ?? 0) > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums" style={{ color: theme.textPrimary }}>
                                {Math.round(telemetry.gpuMemClockMhz ?? 0)} MHz
                              </span>
                            </>
                          )}
                          {config.showVoltages === true && (telemetry.gpuVoltageV ?? 0) > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums" style={{ color: theme.textPrimary }}>
                                {(telemetry.gpuVoltageV ?? 0).toFixed(2)} V
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    {isEnhanced && config.showPeakValues && (
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div style={{ color: theme.textMuted, fontSize: '14px' }}>Hotspot</div>
                        <div className="font-semibold" style={{ color: getSemanticColor(telemetry.gpuHotspotC, config.tempWarnC + 10, config.tempCritC + 12, theme.textPrimary, theme.barWarn, theme.barCrit), fontSize: `${Math.round(24 * fScale)}px` }}>
                          {Math.round(telemetry.gpuHotspotC)}°C
                        </div>
                      </div>
                    )}
                  </div>

                  <div className={`flex items-center ${gpuHasRightBars ? 'justify-between' : 'justify-center'} gap-10 flex-1 my-1`}>
                    <CircularGauge
                      percent={telemetry.gpuLoad}
                      powerW={telemetry.gpuPowerW}
                      showPower={config.showGpuPower}
                      trackColor={theme.gaugeTrack}
                      accentColor={theme.fpsColor}
                      warnColor={theme.barWarn}
                      critColor={theme.barCrit}
                      goodColor={theme.barGood}
                      textColor={theme.textPrimary}
                      mutedColor={theme.textMuted}
                      designStyle={designStyle}
                      size={isEnhanced && config.showVramBar ? 284 : 350}
                      fontScale={fScale}
                      label="GPU LOAD"
                    />

                    {gpuHasRightBars && (
                      <div className={`flex-1 flex flex-col justify-center ${isEnhanced && config.showVramBar ? 'gap-5' : 'gap-7'} min-w-0`}>
                        {config.showGpuTemp && (
                          <div>
                            <div className="flex items-center justify-between gap-3 mb-2.5">
                              <span style={{ color: theme.textMuted, fontSize: `${Math.round(23 * fScale)}px` }}>
                                Temperatur
                              </span>
                              <div className="flex items-center gap-4">
                                {config.showTempSparkline && (
                                  onOpenTempHistory && !isFullscreen ? (
                                    <button
                                      type="button"
                                      onClick={onOpenTempHistory}
                                      title="Detaillierten Temperaturverlauf öffnen"
                                      className="rounded-md p-0.5 transition-opacity hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                                      style={{ cursor: 'pointer' }}
                                    >
                                      <TempSparkline history={telemetry.gpuTempHistory ?? []} color={gpuTempColor} />
                                    </button>
                                  ) : (
                                    <TempSparkline history={telemetry.gpuTempHistory ?? []} color={gpuTempColor} />
                                  )
                                )}
                                <span
                                  className="font-mono font-semibold tabular-nums"
                                  style={{ color: theme.textPrimary, fontSize: `${Math.round(30 * fScale)}px`, minWidth: '82px', textAlign: 'right' }}
                                >
                                  {Math.round(telemetry.gpuTempC)}°C
                                </span>
                              </div>
                            </div>
                            <MetricBar
                              percent={telemetry.gpuTempC}
                              color={gpuTempColor}
                              styleType={config.barStyle}
                              height={isModern ? 16 : 24}
                              designStyle={designStyle}
                            />
                          </div>
                        )}

                        {config.showGpuClock && (
                          <div>
                            <div className="flex items-baseline justify-between mb-2.5">
                              <span style={{ color: theme.textMuted, fontSize: `${Math.round(23 * fScale)}px` }}>
                                Taktfrequenz
                              </span>
                              <span
                                className="font-mono font-semibold tabular-nums"
                                style={{ color: theme.textPrimary, fontSize: `${Math.round(30 * fScale)}px` }}
                              >
                                {Math.round(telemetry.gpuClockMhz)} <span style={{ color: theme.textMuted, fontSize: `${Math.round(20 * fScale)}px`, fontWeight: 400 }}>MHz</span>
                              </span>
                            </div>
                            <MetricBar
                              percent={gpuClockPct}
                              color={gpuClockColor}
                              styleType={config.barStyle}
                              height={isModern ? 16 : 24}
                              designStyle={designStyle}
                            />
                          </div>
                        )}

                        {config.showGpuFan && (
                          <div>
                            <div className="flex items-baseline justify-between mb-2.5">
                              <span style={{ color: theme.textMuted, fontSize: `${Math.round(23 * fScale)}px` }}>
                                Lüfter
                              </span>
                              <span
                                className="font-mono font-semibold tabular-nums whitespace-nowrap"
                                style={{ color: theme.textPrimary, fontSize: `${Math.round((config.showGpuFanPct ? 27 : 30) * fScale)}px` }}
                              >
                                {(() => {
                                  const fanPctVal = telemetry.gpuFanPct ?? Math.round((telemetry.gpuFanRpm / Math.max(1, config.gpuMaxFanRpm)) * 100);
                                  if (telemetry.gpuFanRpm > 0) {
                                    return config.showGpuFanPct
                                      ? `${Math.round(telemetry.gpuFanRpm)} RPM · ${fanPctVal}%`
                                      : `${Math.round(telemetry.gpuFanRpm)} RPM`;
                                  }
                                  if (telemetry.gpuTempC > 0 && telemetry.gpuTempC < 56) {
                                    return config.showGpuFanPct ? 'Zero-RPM' : '0 RPM';
                                  }
                                  return '0 RPM';
                                })()}
                              </span>
                            </div>
                            <MetricBar
                              percent={(telemetry.gpuFanRpm / Math.max(1, config.gpuMaxFanRpm)) * 100}
                              color={telemetry.gpuFanRpm === 0 ? theme.gaugeTrack : gpuFanColor}
                              styleType={config.barStyle}
                              height={isModern ? 16 : 24}
                              designStyle={designStyle}
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {isEnhanced && config.showVramBar && (
                    <VramUsageChart
                      history={telemetry.gpuVramHistory ?? []}
                      usedMb={telemetry.gpuVramUsedMb}
                      totalMb={config.gpuVramTotalMb}
                      accentColor={theme.gaugeAccent}
                      warnColor={theme.barWarn}
                      critColor={theme.barCrit}
                      textColor={theme.textPrimary}
                      mutedColor={theme.textMuted}
                      barStyle={config.barStyle}
                      designStyle={designStyle}
                      showPeak={config.showPeakValues}
                      fontScale={fScale}
                    />
                  )}
                </div>
              )}
            </div>
              );
            }
            if (rowKey === 'bot' && botCount > 0) {
              const weightMap: Record<BotCardKey, string> = { ram: '0.88fr', net: '1.02fr', storage: '1.1fr' };
              const visibleKeys = botCardOrder.filter((k) =>
                k === 'ram' ? config.showRamCard : k === 'net' ? config.showNetworkCard : config.showStorageCard
              );
              return (
            <div
              key="row-bot"
              style={{
                position: 'relative',
                zIndex: 1,
                display: 'grid',
                gridTemplateColumns:
                  visibleKeys.length === 3
                    ? visibleKeys.map((k) => weightMap[k]).join(' ')
                    : `repeat(${botCount}, 1fr)`,
                gap: `${gap}px`,
                height: midCount === 0 ? undefined : '256px',
                flex: midCount === 0 ? 1 : undefined,
                flexShrink: 0,
                minHeight: 0,
              }}
            >
              {/* Bottom Left: RAM */}
              {config.showRamCard && (
                <div
                  {...dndProps('ram')}
                  style={{
                    ...cardStyle,
                    ...dndStyle('ram'),
                    order: botCardOrder.indexOf('ram') + 1,
                    padding: '24px 32px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      {config.showIcons && <RamIcon color={ramBarColor} size={42} />}
                      <span
                        className="font-semibold"
                        style={{ color: theme.textPrimary, fontFamily: displayFont, fontSize: `${Math.round(30 * fScale)}px` }}
                      >
                        Arbeitsspeicher
                      </span>
                    </div>
                    {config.showRamSpec && (
                      <span
                        className="font-mono text-[17px] truncate"
                        style={{ color: theme.textMuted }}
                      >
                        {config.ramSpec}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-6 flex-1 my-1">
                    {isModern && (
                      <RamMiniRing
                        percent={telemetry.ramLoad}
                        color={ramBarColor}
                        trackColor={theme.gaugeTrack}
                        textColor={theme.textPrimary}
                        size={112}
                        designStyle={designStyle}
                      />
                    )}
                    <div className="flex-1 flex flex-col justify-center gap-4 min-w-0">
                      <div className="flex items-center gap-4">
                        <div className="flex-1">
                          <MetricBar
                            percent={telemetry.ramLoad}
                            color={ramBarColor}
                            styleType={config.barStyle}
                            height={isModern ? 16 : 28}
                            designStyle={designStyle}
                          />
                        </div>
                        {!isModern && (
                          <span
                            className="font-mono font-semibold tabular-nums shrink-0"
                            style={{ color: theme.textPrimary, fontSize: `${Math.round(34 * fScale)}px` }}
                          >
                            {Math.round(telemetry.ramLoad)}%
                          </span>
                        )}
                      </div>

                      {config.showRamUsedFree && (
                        <div className="grid grid-cols-2 gap-4 font-mono tabular-nums">
                          <div>
                            <div className="text-[14px]" style={{ color: theme.textMuted }}>Belegt</div>
                            <div className="font-semibold text-[22px]" style={{ color: theme.textPrimary }}>
                              {(telemetry.ramUsedMb / 1024).toFixed(1)} <span className="text-[15px] font-normal" style={{ color: theme.textMuted }}>GB</span>
                            </div>
                          </div>
                          <div>
                            <div className="text-[14px]" style={{ color: theme.textMuted }}>Frei</div>
                            <div className="font-semibold text-[22px]" style={{ color: theme.textPrimary }}>
                              {(telemetry.ramFreeMb / 1024).toFixed(1)} <span className="text-[15px] font-normal" style={{ color: theme.textMuted }}>GB</span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Bottom Center: Network */}
              {config.showNetworkCard && (
                <div
                  {...dndProps('net')}
                  style={{
                    ...cardStyle,
                    ...dndStyle('net'),
                    order: botCardOrder.indexOf('net') + 1,
                    padding: '24px 32px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      {config.showIcons && <WifiIcon color={theme.netDown} size={42} />}
                      <span
                        className="font-semibold"
                        style={{ color: theme.textPrimary, fontFamily: displayFont, fontSize: `${Math.round(30 * fScale)}px` }}
                      >
                        Netzwerk
                      </span>
                    </div>
                    {config.showNetIp && (
                      <div className="font-mono tabular-nums text-right leading-[1.25] whitespace-nowrap">
                        <div className="text-[13px]" style={{ color: theme.textMuted }}>
                          <span className="opacity-70 mr-2">LAN</span>
                          <span>{maskedIp}</span>
                        </div>
                        <div className="text-[13px]" style={{ color: theme.textPrimary }}>
                          <span className="opacity-60 mr-2" style={{ color: theme.textMuted }}>WAN</span>
                          <span>{config.hideIp ? '***.***.***.***' : (telemetry.publicIp ?? '212.67.230.208')}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-end gap-5 flex-1 mt-2">
                    <div className="flex flex-col gap-3 font-mono tabular-nums min-w-[205px]">
                      {config.showNetDown && (
                        <div>
                          <div className="text-[13px] font-sans" style={{ color: theme.textMuted }}>Download</div>
                          <div className="flex items-baseline gap-2 leading-tight">
                            <span className="font-semibold text-[32px]" style={{ color: theme.textPrimary }}>
                              {downFmt.value}
                            </span>
                            <span className="font-semibold text-[18px]" style={{ color: theme.netDown }}>
                              {downFmt.unit}
                            </span>
                          </div>
                        </div>
                      )}
                      {config.showNetUp && (
                        <div>
                          <div className="text-[13px] font-sans" style={{ color: theme.textMuted }}>Upload</div>
                          <div className="flex items-baseline gap-2 leading-tight">
                            <span className="font-semibold text-[30px]" style={{ color: theme.textPrimary }}>
                              {upFmt.value}
                            </span>
                            <span className="font-semibold text-[18px]" style={{ color: theme.netUp }}>
                              {upFmt.unit}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col gap-2">
                      <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                        {[
                          { label: 'LOKAL', val: Math.round(telemetry.netPingLocalMs ?? 1), warn: 8, crit: 25 },
                          { label: 'CF 1.1.1.1', val: Math.round(telemetry.netPingCfMs ?? telemetry.netPingMs), warn: 35, crit: 80 },
                          { label: 'GOOGLE', val: Math.round(telemetry.netPingGoogleMs ?? (telemetry.netPingMs + 5)), warn: 35, crit: 80 },
                        ].map((p) => {
                          const col = p.val >= p.crit ? theme.barCrit : p.val >= p.warn ? theme.barWarn : theme.barGood;
                          return (
                            <div
                              key={p.label}
                              className="rounded px-2 py-1"
                              style={{ backgroundColor: 'rgba(255,255,255,0.03)', border: `1px solid ${theme.cardBorder}` }}
                            >
                              <div className="text-[10px] font-sans tracking-wide" style={{ color: theme.textMuted }}>
                                {p.label}
                              </div>
                              <div className="text-[15px] font-semibold leading-tight" style={{ color: col }}>
                                {p.val} ms
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {isEnhanced && config.showNetSparkline && (
                        <div className="w-full">
                          <NetSparkline
                            downHistory={telemetry.netHistoryDown}
                            upHistory={telemetry.netHistoryUp}
                            downColor={theme.netDown}
                            upColor={theme.netUp}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Bottom Right: Storage */}
              {config.showStorageCard && (
                <div
                  {...dndProps('storage')}
                  style={{
                    ...cardStyle,
                    ...dndStyle('storage'),
                    order: botCardOrder.indexOf('storage') + 1,
                    padding: driveCount >= 4 ? '20px 30px' : '24px 32px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    overflow: 'hidden',
                  }}
                >
                  <div className="flex items-center justify-between gap-4 shrink-0 mb-1">
                    <div className="flex items-center gap-3.5">
                      {config.showIcons && <StorageIcon color={theme.textPrimary} size={driveCount >= 4 ? 36 : 42} />}
                      <span
                        className="font-semibold leading-none"
                        style={{ color: theme.textPrimary, fontFamily: displayFont, fontSize: `${Math.round((driveCount >= 4 ? 26 : 30) * fScale)}px` }}
                      >
                        Speicher
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono tabular-nums shrink-0 text-[15px]" style={{ color: theme.textMuted }}>
                      {config.showDriveIo && (
                        <span className="whitespace-nowrap">
                          R {(telemetry.diskReadMbs ?? 0).toFixed(0)} · W {(telemetry.diskWriteMbs ?? 0).toFixed(0)} MB/s
                        </span>
                      )}
                    </div>
                  </div>

                  {driveCount === 0 ? (
                    <div className="flex-1 flex items-center justify-center font-mono text-sm" style={{ color: theme.textMuted }}>
                      Keine Laufwerke ausgewählt
                    </div>
                  ) : (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: driveCount >= 5 ? '1fr 1fr' : '1fr',
                        columnGap: '24px',
                        rowGap: driveCount >= 4 ? '9px' : driveCount === 3 ? '12px' : '18px',
                        alignContent: 'center',
                        flex: 1,
                        minHeight: 0,
                      }}
                    >
                      {enabledDrives.map(({ drive, idx }) => {
                        const pct = telemetry.driveUsage[idx] ?? drive.usedPercent;
                        const barCol = getSemanticColor(pct, 75, 90, theme.barGood, theme.barWarn, theme.barCrit);
                        const compact = driveCount >= 4;
                        const ultraCompact = driveCount >= 5;
                        const freeStr =
                          drive.freeGb >= 1000
                            ? `${(drive.freeGb / 1024).toFixed(2).replace('.', ',')} TB frei`
                            : `${Math.round(drive.freeGb)} GB frei`;
                        return (
                          <div key={`${drive.label}-${idx}`} className="flex items-center gap-3 min-w-0">
                            <span
                              className="font-mono font-semibold shrink-0 leading-none"
                              style={{
                                color: theme.textPrimary,
                                fontSize: `${Math.round((ultraCompact ? 19 : compact ? 22 : 28) * fScale)}px`,
                                minWidth: ultraCompact ? '48px' : compact ? '56px' : '72px',
                              }}
                            >
                              {drive.label}
                            </span>
                            <div className="flex-1 flex flex-col gap-1 min-w-0">
                              <MetricBar
                                percent={pct}
                                color={pct > 0 ? barCol : theme.gaugeTrack}
                                styleType={config.barStyle}
                                height={ultraCompact ? 9 : compact ? 10 : driveCount === 3 ? 14 : 18}
                                designStyle={designStyle}
                              />
                              {isEnhanced && (
                                <div
                                  className="flex justify-between gap-2 font-mono leading-none"
                                  style={{ color: theme.textMuted, fontSize: `${ultraCompact ? 11 : compact ? 12 : 14}px` }}
                                >
                                  <span className="truncate">{config.showDriveNames ? drive.totalLabel : ''}</span>
                                  <span className="whitespace-nowrap shrink-0 flex items-center gap-2 tabular-nums">
                                    <span>{freeStr}</span>
                                    {config.showDriveTemps && drive.tempC && drive.tempC > 0 ? (
                                      <span
                                        style={{
                                          color: getSemanticColor(drive.tempC, 45, 55, theme.barGood, theme.barWarn, theme.barCrit),
                                          fontWeight: 600,
                                        }}
                                      >
                                        {Math.round(drive.tempC)}°C
                                      </span>
                                    ) : null}
                                  </span>
                                </div>
                              )}
                            </div>
                            <span
                              className="font-mono tabular-nums font-semibold shrink-0 leading-none"
                              style={{
                                color: theme.textPrimary,
                                fontSize: `${Math.round((ultraCompact ? 18 : compact ? 21 : 28) * fScale)}px`,
                                minWidth: ultraCompact ? '44px' : compact ? '52px' : '68px',
                                textAlign: 'right',
                              }}
                            >
                              {Math.round(pct)}%
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
              );
            }
            return null;
          })}

          {config.showTopProcesses && (telemetry.topProcesses?.length ?? 0) > 0 && (() => {
            const sortBy = config.topProcessesSort === 'ram' ? 'ram' : 'cpu';
            const maxCount = Math.max(3, Math.min(8, config.topProcessesCount ?? 5));
            const sortedProcs = [...(telemetry.topProcesses ?? [])]
              .sort((a, b) => (sortBy === 'ram' ? b.ramMb - a.ramMb : b.cpuPct - a.cpuPct))
              .slice(0, maxCount);
            const maxCpu = Math.max(15, ...sortedProcs.map((p) => p.cpuPct));
            const maxRam = Math.max(512, ...sortedProcs.map((p) => p.ramMb));
            const useTwoCols = sortedProcs.length >= 5;
            const rowsPerCol = useTwoCols ? Math.ceil(sortedProcs.length / 2) : sortedProcs.length;

            const renderProcRow = (proc: (typeof sortedProcs)[number], idx: number) => {
              const cpuBarPct = Math.max(2, Math.min(100, (proc.cpuPct / maxCpu) * 100));
              const ramBarPct = Math.max(2, Math.min(100, (proc.ramMb / maxRam) * 100));
              const cpuColor = getSemanticColor(proc.cpuPct, 25, 50, theme.gaugeAccent, theme.barWarn, theme.barCrit);
              const ramText = proc.ramMb >= 1024 ? `${(proc.ramMb / 1024).toFixed(1)} GB` : `${Math.round(proc.ramMb)} MB`;
              return (
                <div
                  key={`${proc.name}-${idx}`}
                  className="grid items-center gap-3 font-mono tabular-nums"
                  style={{
                    gridTemplateColumns: '28px minmax(0, 1.3fr) minmax(84px, 0.9fr) 64px minmax(84px, 0.9fr) 76px',
                    height: '28px',
                  }}
                >
                  <span style={{ color: theme.textMuted, fontSize: `${Math.round(13 * fScale)}px` }}>
                    #{idx + 1}
                  </span>
                  <span
                    className="font-sans font-semibold truncate"
                    style={{ color: theme.textPrimary, fontSize: `${Math.round(15 * fScale)}px` }}
                  >
                    {proc.name}
                  </span>
                  <div
                    className="h-2 rounded-full overflow-hidden"
                    style={{ backgroundColor: hexToRgba(theme.textPrimary, 0.08) }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${cpuBarPct}%`, backgroundColor: cpuColor }}
                    />
                  </div>
                  <span
                    className="text-right font-semibold whitespace-nowrap"
                    style={{ color: cpuColor, fontSize: `${Math.round(14 * fScale)}px` }}
                  >
                    {proc.cpuPct.toFixed(1)}%
                  </span>
                  <div
                    className="h-2 rounded-full overflow-hidden"
                    style={{ backgroundColor: hexToRgba(theme.textPrimary, 0.08) }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${ramBarPct}%`, backgroundColor: theme.barGood }}
                    />
                  </div>
                  <span
                    className="text-right whitespace-nowrap"
                    style={{ color: theme.textMuted, fontSize: `${Math.round(14 * fScale)}px` }}
                  >
                    {ramText}
                  </span>
                </div>
              );
            };

            return (
              <div
                style={{
                  ...cardStyle,
                  position: 'relative',
                  zIndex: 1,
                  flexShrink: 0,
                  padding: '12px 28px 14px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div
                  className="flex items-center justify-between gap-4 pb-1.5 border-b"
                  style={{ borderColor: hexToRgba(theme.textPrimary, 0.08) }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="font-sans font-semibold tracking-wider uppercase whitespace-nowrap"
                      style={{ color: theme.textMuted, fontSize: `${Math.round(13 * fScale)}px` }}
                    >
                      Top-Prozesse
                    </span>
                    <span
                      className="font-mono whitespace-nowrap"
                      style={{ color: theme.gaugeAccent, fontSize: `${Math.round(12 * fScale)}px` }}
                    >
                      Sortiert nach {sortBy === 'ram' ? 'RAM' : 'CPU-Last'}
                    </span>
                  </div>
                  <span
                    className="font-mono tabular-nums whitespace-nowrap"
                    style={{ color: theme.textMuted, fontSize: `${Math.round(12 * fScale)}px` }}
                  >
                    Top {sortedProcs.length} · Live
                  </span>
                </div>

                {useTwoCols ? (
                  <div className="grid grid-cols-2 gap-x-10 gap-y-1">
                    <div className="flex flex-col gap-1">
                      {sortedProcs.slice(0, rowsPerCol).map((proc, i) => renderProcRow(proc, i))}
                    </div>
                    <div className="flex flex-col gap-1">
                      {sortedProcs.slice(rowsPerCol).map((proc, i) => renderProcRow(proc, rowsPerCol + i))}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col gap-1">
                    {sortedProcs.map((proc, i) => renderProcRow(proc, i))}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
        </div>
      </div>
    </div>
  );
}
