import { useEffect, useMemo, useRef, useState } from 'react';
import Highcharts from 'highcharts';
import { Settings } from 'lucide-react';
import type { MonitorConfig, TelemetryData } from '../types/monitor';

interface SensorPanelProps {
  config: MonitorConfig;
  telemetry: TelemetryData;
  isFullscreen?: boolean;
  onExitFullscreen?: () => void;
  onOpenSettings?: () => void;
}

function CpuIcon({ color, size = 44 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect x="13" y="13" width="22" height="22" rx="3" stroke={color} strokeWidth="3.5" />
      <rect x="19" y="19" width="10" height="10" rx="1.5" fill={color} />
      {[18, 24, 30].map((p) => (
        <g key={p} stroke={color} strokeWidth="3" strokeLinecap="round">
          <line x1={p} y1="6" x2={p} y2="11" />
          <line x1={p} y1="37" x2={p} y2="42" />
          <line x1="6" y1={p} x2="11" y2={p} />
          <line x1="37" y1={p} x2="42" y2={p} />
        </g>
      ))}
    </svg>
  );
}

function GpuIcon({ color, size = 48 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 52 44" fill="none" aria-hidden="true">
      <path d="M5 9V35" stroke={color} strokeWidth="3.5" strokeLinecap="round" />
      <path d="M5 9H10" stroke={color} strokeWidth="3.5" strokeLinecap="round" />
      <rect x="10" y="12" width="37" height="22" rx="3" stroke={color} strokeWidth="3.5" />
      <circle cx="23" cy="23" r="5.5" stroke={color} strokeWidth="3" />
      <circle cx="23" cy="23" r="1.8" fill={color} />
      <circle cx="38" cy="19" r="2.2" fill={color} />
      <circle cx="38" cy="27" r="2.2" fill={color} />
      <path d="M16 34V39H28V34" stroke={color} strokeWidth="3" strokeLinejoin="round" />
    </svg>
  );
}

function RamIcon({ color, size = 44 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 52 40" fill="none" aria-hidden="true">
      <rect x="5" y="9" width="42" height="19" rx="2.5" stroke={color} strokeWidth="3.5" />
      <rect x="11" y="15" width="7" height="7" rx="1" fill={color} />
      <rect x="22.5" y="15" width="7" height="7" rx="1" fill={color} />
      <rect x="34" y="15" width="7" height="7" rx="1" fill={color} />
      {[12, 19, 26, 33, 40].map((x) => (
        <line key={x} x1={x} y1="28" x2={x} y2="34" stroke={color} strokeWidth="3" strokeLinecap="round" />
      ))}
    </svg>
  );
}

function WifiIcon({ color, size = 44 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 40" fill="none" aria-hidden="true">
      <path d="M6 15C16.5 5 31.5 5 42 15" stroke={color} strokeWidth="4" strokeLinecap="round" />
      <path d="M12.5 22.5C19.5 16 28.5 16 35.5 22.5" stroke={color} strokeWidth="4" strokeLinecap="round" />
      <path d="M18.5 29C21.8 26 26.2 26 29.5 29" stroke={color} strokeWidth="4" strokeLinecap="round" />
      <circle cx="24" cy="34.5" r="3" fill={color} />
    </svg>
  );
}

function StorageIcon({ color, size = 44 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 42" fill="none" aria-hidden="true">
      <path d="M10 8H38L43 24V34C43 35.6569 41.6569 37 40 37H8C6.34315 37 5 35.6569 5 34V24L10 8Z" stroke={color} strokeWidth="3.5" strokeLinejoin="round" />
      <line x1="6" y1="24" x2="42" y2="24" stroke={color} strokeWidth="3.5" />
      <circle cx="14" cy="30.5" r="2.2" fill={color} />
      <line x1="22" y1="30.5" x2="36" y2="30.5" stroke={color} strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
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

function CircularGauge({
  percent,
  powerW,
  showPower = true,
  trackColor,
  accentColor,
  textColor,
  mutedColor,
  size = 248,
  fontScale = 1,
}: {
  percent: number;
  powerW: number;
  showPower?: boolean;
  trackColor: string;
  accentColor: string;
  textColor: string;
  mutedColor: string;
  size?: number;
  fontScale?: number;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2 - 4;
  const cx = size / 2;
  const cy = size / 2;
  // Matches the exact screenshot arc: starts at bottom-left (~115 deg) sweeping clockwise ~255 deg to bottom-right
  const startAngle = 115;
  const sweepAngle = 250;

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const arcPoint = (deg: number) => ({
    x: cx + radius * Math.cos(toRad(deg)),
    y: cy + radius * Math.sin(toRad(deg)),
  });

  const describeArc = (fromDeg: number, toDeg: number) => {
    const start = arcPoint(fromDeg);
    const end = arcPoint(toDeg);
    const largeArc = toDeg - fromDeg > 180 ? 1 : 0;
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  };

  const trackPath = describeArc(startAngle, startAngle + sweepAngle);
  const progressEnd = startAngle + (sweepAngle * clamped) / 100;
  const progressPath = clamped > 0.5 ? describeArc(startAngle, progressEnd) : '';

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <path
          d={trackPath}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
          strokeLinecap="butt"
        />
        {progressPath && (
          <path
            d={progressPath}
            fill="none"
            stroke={accentColor}
            strokeWidth={strokeWidth}
            strokeLinecap="butt"
            style={{ transition: 'stroke-dashoffset 250ms ease' }}
          />
        )}
      </svg>

      {/* Center readout */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <div
          className="font-mono font-medium tabular-nums leading-none flex items-baseline"
          style={{
            color: textColor,
            fontSize: `${Math.round(78 * fontScale)}px`,
            marginTop: '14px',
          }}
        >
          <span>{Math.round(clamped)}</span>
          <span
            style={{
              fontSize: `${Math.round(42 * fontScale)}px`,
              marginLeft: '3px',
              opacity: 0.9,
            }}
          >
            %
          </span>
        </div>
        {showPower && (
          <div
            className="font-mono tabular-nums mt-4"
            style={{
              color: mutedColor,
              fontSize: `${Math.round(28 * fontScale)}px`,
            }}
          >
            {powerW.toFixed(2)} W
          </div>
        )}
      </div>

      {/* "Load" label aligned right next to the bottom-left start of the arc */}
      <div
        className="absolute font-sans tracking-wide"
        style={{
          color: mutedColor,
          fontSize: `${Math.round(27 * fontScale)}px`,
          left: `${size * 0.41}px`,
          bottom: `${size * 0.015}px`,
        }}
      >
        Load
      </div>
    </div>
  );
}

function MetricBar({
  percent,
  color,
  styleType,
  height = 22,
}: {
  percent: number;
  color: string;
  styleType: 'glossy' | 'flat' | 'segmented';
  height?: number;
}) {
  const clamped = Math.max(0, Math.min(100, percent));

  if (styleType === 'segmented') {
    const segments = 20;
    const activeCount = Math.round((clamped / 100) * segments);
    return (
      <div className="w-full flex gap-[3px]" style={{ height }}>
        {Array.from({ length: segments }).map((_, i) => (
          <div
            key={i}
            className="flex-1 h-full rounded-[2px]"
            style={{
              backgroundColor: i < activeCount ? color : '#1e2126',
              opacity: i < activeCount ? 1 : 0.9,
            }}
          />
        ))}
      </div>
    );
  }

  const darkEdge = adjustHex(color, 0.58);
  const brightCore = adjustHex(color, 1.12);
  const fillBg =
    styleType === 'glossy'
      ? `linear-gradient(180deg, ${brightCore} 0%, ${color} 42%, ${darkEdge} 100%)`
      : color;

  const trackBg =
    styleType === 'glossy'
      ? 'linear-gradient(180deg, #1b1d21 0%, #2a2d33 50%, #1d2024 100%)'
      : '#1c1f24';

  return (
    <div
      className="w-full overflow-hidden rounded-[3px]"
      style={{
        height,
        background: trackBg,
      }}
    >
      <div
        className="h-full rounded-[2px]"
        style={{
          width: `${clamped}%`,
          background: fillBg,
          transition: 'width 260ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      />
    </div>
  );
}

function FpsGraph({
  history,
  maxValue,
  accentColor,
  mutedColor,
}: {
  history: number[];
  maxValue: number;
  accentColor: string;
  mutedColor: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<Highcharts.Chart | null>(null);

  const stats = useMemo(() => {
    const nonZero = history.filter((v) => v > 0);
    const high = nonZero.length ? Math.max(...nonZero) : 0;
    const avg = nonZero.length ? nonZero.reduce((s, v) => s + v, 0) / nonZero.length : 0;
    const safeMax = Math.max(100, Math.ceil(Math.max(maxValue, high * 1.1) / 10) * 10);
    return { high, avg, safeMax };
  }, [history, maxValue]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const hexToRgba = (hex: string, alpha: number) => {
      const clean = hex.replace('#', '');
      if (clean.length !== 6) return `rgba(245, 238, 0, ${alpha})`;
      const r = parseInt(clean.slice(0, 2), 16);
      const g = parseInt(clean.slice(2, 4), 16);
      const b = parseInt(clean.slice(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    };

    const chart = Highcharts.chart(el, {
      chart: {
        type: 'areaspline',
        backgroundColor: '#050608',
        margin: [10, 10, 12, 38],
        spacing: [0, 0, 0, 0],
        animation: false,
        style: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
      },
      title: { text: undefined },
      credits: { enabled: false },
      legend: { enabled: false },
      exporting: { enabled: false },
      xAxis: {
        visible: true,
        lineColor: '#2e333a',
        tickLength: 0,
        gridLineWidth: 1,
        gridLineColor: '#1b1f26',
        labels: { enabled: false },
      },
      yAxis: {
        min: 0,
        max: stats.safeMax,
        tickAmount: 4,
        title: { text: undefined },
        gridLineWidth: 1,
        gridLineColor: '#232830',
        labels: {
          style: { color: mutedColor, fontSize: '12px' },
          x: -6,
        },
        plotLines: [],
      },
      tooltip: {
        enabled: true,
        backgroundColor: '#0c0e12',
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
          lineWidth: 2.3,
          color: accentColor,
          fillColor: {
            linearGradient: { x1: 0, y1: 0, x2: 0, y2: 1 },
            stops: [
              [0, hexToRgba(accentColor, 0.36)],
              [1, hexToRgba(accentColor, 0.02)],
            ],
          },
          marker: {
            enabled: false,
            radius: 3.5,
            states: { hover: { enabled: true, radius: 4.5, fillColor: accentColor } },
          },
          states: { hover: { lineWidth: 2.6 } },
        },
      },
      series: [
        {
          type: 'areaspline',
          name: 'FPS',
          data: history.map((v, idx) =>
            idx === history.length - 1
              ? {
                  y: Math.round(v),
                  marker: { enabled: true, radius: 4, fillColor: accentColor, lineWidth: 1.5, lineColor: '#050608' },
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
    // Recreate chart only when color changes; data updates smoothly below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accentColor, mutedColor]);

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
          color: 'rgba(52, 211, 153, 0.55)',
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
          color: 'rgba(156, 163, 175, 0.55)',
          dashStyle: 'Dot',
          width: 1,
          zIndex: 4,
          label: {
            text: `AVG ${Math.round(stats.avg)}`,
            align: 'right',
            x: -4,
            y: 11,
            style: { color: '#d1d5db', fontSize: '10px' },
          },
        });
      }
      yAxis.update({ min: 0, max: stats.safeMax, plotLines }, false);
    }

    const series = chart.series[0];
    if (series) {
      series.setData(
        history.map((v, idx) =>
          idx === history.length - 1
            ? {
                y: Math.round(v),
                marker: { enabled: true, radius: 4, fillColor: accentColor, lineWidth: 1.5, lineColor: '#050608' },
              }
            : Math.round(v)
        ),
        true,
        false,
        false
      );
    }
  }, [history, stats.safeMax, stats.high, stats.avg, accentColor]);

  return (
    <div
      className="relative overflow-hidden"
      style={{
        width: '100%',
        height: '100%',
        border: '1px solid #4b5563',
        backgroundColor: '#050608',
        borderRadius: '4px',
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
  const width = 180;
  const height = 44;
  const maxVal = Math.max(1, ...downHistory, ...upHistory) * 1.15;

  const toPoints = (arr: number[]) =>
    arr
      .map((v, i) => {
        const x = (i / Math.max(1, arr.length - 1)) * width;
        const y = height - (v / maxVal) * (height - 6) - 3;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="rounded bg-white/[0.03] border border-white/10">
      <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
      <polyline points={toPoints(downHistory)} fill="none" stroke={downColor} strokeWidth="2" strokeLinejoin="round" />
      <polyline points={toPoints(upHistory)} fill="none" stroke={upColor} strokeWidth="1.6" strokeLinejoin="round" opacity="0.9" />
    </svg>
  );
}

function TempSparkline({
  history,
  color,
}: {
  history: number[];
  color: string;
}) {
  if (!history || history.length < 2) return null;
  const width = 128;
  const height = 28;
  const minV = Math.max(20, Math.min(...history) - 5);
  const maxV = Math.max(minV + 15, Math.max(...history) + 4);
  const pts = history.map((v, i) => {
    const x = (i / Math.max(1, history.length - 1)) * width;
    const y = height - ((v - minV) / (maxV - minV)) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `0,${height} ${pts.join(' ')} ${width},${height}`;
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="rounded bg-white/[0.03] border border-white/10 shrink-0"
    >
      <polygon points={area} fill={color} opacity="0.18" />
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

function formatNetSpeed(kbs: number): { value: string; unit: string } {
  if (kbs >= 1024) {
    return { value: (kbs / 1024).toFixed(1), unit: 'MB/s' };
  }
  return { value: kbs.toFixed(1), unit: 'KB/s' };
}

export function SensorPanel({ config, telemetry, isFullscreen = false, onExitFullscreen, onOpenSettings }: SensorPanelProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [boxSize, setBoxSize] = useState({ w: 960, h: 540 });
  const [now, setNow] = useState(() => new Date());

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

  // Logical canvas size adapts to aspect ratio while defaulting to crisp 1920x1080
  const baseW = 1920;
  const baseH = 1080;
  const targetRatio = config.width / Math.max(1, config.height);
  const scaleX = boxSize.w / baseW;
  const scaleY = boxSize.h / baseH;
  const uniformScale = Math.min(boxSize.w / baseW, boxSize.h / baseH);

  // Format clock matching screenshot (20:13 / 25.12.2026) or live clock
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
  const cardStyle: React.CSSProperties = {
    backgroundColor: theme.cardBg,
    border: `${config.borderWidth}px solid ${theme.cardBorder}`,
    borderRadius: `${config.cardRadius}px`,
  };

  const cpuTempColor = getSemanticColor(
    telemetry.cpuTempC,
    config.tempWarnC,
    config.tempCritC,
    theme.barGood,
    theme.barWarn,
    theme.barCrit
  );
  const cpuClockPct = Math.min(100, (telemetry.cpuClockMhz / Math.max(1, config.cpuMaxClockMhz)) * 100);
  const cpuFanColor = getSemanticColor(
    telemetry.cpuFanRpm,
    config.fanWarnRpm,
    config.fanCritRpm,
    theme.barGood,
    theme.barWarn,
    theme.barCrit
  );

  const gpuTempColor = getSemanticColor(
    telemetry.gpuTempC,
    config.tempWarnC,
    config.tempCritC,
    theme.barGood,
    theme.barWarn,
    theme.barCrit
  );
  const gpuClockPct = Math.min(100, (telemetry.gpuClockMhz / Math.max(1, config.gpuMaxClockMhz)) * 100);
  const gpuClockColor = getSemanticColor(
    gpuClockPct,
    50,
    92,
    theme.barGood,
    theme.barWarn,
    theme.barCrit
  );
  const gpuFanColor = getSemanticColor(
    telemetry.gpuFanRpm,
    config.fanWarnRpm,
    config.fanCritRpm,
    theme.barGood,
    theme.barWarn,
    theme.barCrit
  );
  const ramBarColor = getSemanticColor(
    telemetry.ramLoad,
    config.loadWarnPct,
    config.loadCritPct,
    theme.barGood,
    theme.barWarn,
    theme.barCrit
  );

  const downFmt = formatNetSpeed(telemetry.netDownKbs);
  const upFmt = formatNetSpeed(telemetry.netUpKbs);
  const vramPct = Math.min(100, (telemetry.gpuVramUsedMb / Math.max(1, config.gpuVramTotalMb)) * 100);
  const maskedIp = config.hideIp ? '***.***.***.***' : config.networkIp;
  const pad = Math.round(28 * config.paddingScale);
  const gap = Math.round(28 * config.paddingScale);
  const fScale = config.fontScale;

  const topCount = (config.showClockCard ? 1 : 0) + (config.showFpsCard ? 1 : 0);
  const midCount = (config.showCpuCard ? 1 : 0) + (config.showGpuCard ? 1 : 0);
  const botCount = (config.showRamCard ? 1 : 0) + (config.showNetworkCard ? 1 : 0) + (config.showStorageCard ? 1 : 0);
  const enabledDrives = config.drives
    .map((drive, idx) => ({ drive, idx }))
    .filter(({ drive }) => drive.enabled !== false);
  const driveCount = enabledDrives.length;
  const cpuHasRightBars = config.showCpuTemp || config.showCpuClock || config.showCpuFan;
  const gpuHasRightBars = config.showGpuTemp || config.showGpuClock || config.showGpuFan;

  // Aspect wrapper inside preview viewport
  const wrapperStyle: React.CSSProperties = isFullscreen
    ? { width: '100%', height: '100%' }
    : {
        aspectRatio: `${Math.max(0.45, Math.min(4.2, targetRatio))}`,
        maxHeight: '100%',
        maxWidth: '100%',
        width: targetRatio >= 1 ? '100%' : 'auto',
        height: targetRatio < 1 ? '100%' : 'auto',
      };

  if (config.startMiniOverlay) {
    const gpuFanPctVal = telemetry.gpuFanPct ?? Math.round((telemetry.gpuFanRpm / Math.max(1, config.gpuMaxFanRpm)) * 100);
    return (
      <div
        className={`relative flex items-center justify-center ${
          isFullscreen ? 'fixed inset-0 z-50 bg-black' : 'w-full h-full p-6'
        }`}
      >
        <div
          className="flex flex-col items-center gap-4 w-full max-w-[920px]"
        >
          <div
            className="w-full px-6 py-4 flex items-center justify-between gap-6 shadow-2xl font-mono tabular-nums"
            style={{
              backgroundColor: theme.cardBg,
              border: `${config.borderWidth}px solid ${theme.cardBorder}`,
              borderRadius: `${config.cardRadius}px`,
            }}
          >
            <div className="flex items-baseline gap-2 shrink-0">
              <span className="text-3xl font-bold" style={{ color: theme.fpsColor }}>
                {Math.round(telemetry.fps)}
              </span>
              <span className="text-sm font-sans font-semibold" style={{ color: theme.textMuted }}>
                FPS
              </span>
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
            Mini-Overlay-Vorschau — in der Windows-App jederzeit mit Taste F10 umschaltbar
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative flex items-center justify-center ${
        isFullscreen ? 'fixed inset-0 z-50 bg-black' : 'w-full h-full'
      }`}
    >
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
          backgroundColor: theme.background,
          border: isFullscreen ? 'none' : '1px solid #262930',
          borderRadius: isFullscreen ? 0 : '8px',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: `${baseW}px`,
            height: `${baseH}px`,
            backgroundColor: theme.background,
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
          {/* Floating Settings Gear fallback when FPS card is hidden */}
          {!config.showFpsCard && (
            <button
              type="button"
              onClick={onOpenSettings}
              title="Einstellungen"
              aria-label="Einstellungen öffnen"
              className="absolute z-20 flex items-center justify-center rounded-full transition-colors cursor-pointer hover:opacity-100"
              style={{
                top: `${pad + 12}px`,
                right: `${pad + 12}px`,
                width: '56px',
                height: '56px',
                backgroundColor: '#171a21',
                border: `1.5px solid ${theme.cardBorder}`,
                color: theme.textPrimary,
              }}
            >
              <Settings size={28} strokeWidth={2} />
            </button>
          )}

          {/* ROW 1: Clock/Motherboard + FPS/Graph */}
          {topCount > 0 && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${topCount}, 1fr)`,
              gap: `${gap}px`,
              height: '188px',
              flexShrink: 0,
            }}
          >
            {/* Top Left: Clock / Date / Volume / Motherboard */}
            {config.showClockCard && (
            <div
              style={{
                ...cardStyle,
                padding: '18px 34px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '24px',
              }}
            >
              <div
                className="font-mono font-normal tabular-nums leading-none whitespace-nowrap"
                style={{
                  color: theme.textPrimary,
                  fontSize: `${Math.round((config.showSeconds ? 76 : 112) * fScale)}px`,
                  letterSpacing: '-0.02em',
                }}
              >
                {displayTime}
              </div>

              {(config.showClockDate || config.showVolume || config.showMotherboard || config.showBoardTemp) && (
              <div
                className="flex flex-col justify-between h-full py-2 flex-1"
                style={{ maxWidth: topCount === 1 ? '920px' : '520px' }}
              >
                <div className="flex items-center justify-between gap-6">
                  {config.showClockDate ? (
                    <span
                      className="font-mono tabular-nums whitespace-nowrap"
                      style={{ color: theme.textPrimary, fontSize: `${Math.round(31 * fScale)}px` }}
                    >
                      {displayDate}
                    </span>
                  ) : <span />}
                  {config.showVolume && (
                    <div className="flex items-center gap-4 whitespace-nowrap">
                      <span style={{ color: theme.textMuted, fontSize: `${Math.round(30 * fScale)}px` }}>
                        Volume
                      </span>
                      <span
                        className="font-mono tabular-nums"
                        style={{ color: theme.textPrimary, fontSize: `${Math.round(32 * fScale)}px` }}
                      >
                        {Math.round(telemetry.volumePct)}%
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-4">
                  {config.showMotherboard ? (
                    <span
                      className="truncate"
                      style={{ color: theme.textMuted, fontSize: `${Math.round(24 * fScale)}px` }}
                    >
                      {config.motherboardName}
                    </span>
                  ) : <span />}
                  {config.showBoardTemp && (
                    <span
                      className="font-mono tabular-nums whitespace-nowrap"
                      style={{ color: theme.textPrimary, fontSize: `${Math.round(32 * fScale)}px` }}
                    >
                      {Math.round(telemetry.boardTempC)}°C
                    </span>
                  )}
                </div>
              </div>
              )}
            </div>
            )}

            {/* Top Right: FPS + Hz + VRAM + Graph */}
            {config.showFpsCard && (
            <div
              style={{
                ...cardStyle,
                padding: '18px 34px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '32px',
              }}
            >
              <div className="flex flex-col justify-center shrink-0" style={{ minWidth: '300px' }}>
                <div className="flex items-baseline gap-5">
                  <span
                    className="font-mono font-bold tabular-nums leading-none"
                    style={{
                      color: theme.fpsColor,
                      fontSize: `${Math.round(78 * fScale)}px`,
                    }}
                  >
                    {Math.round(telemetry.fps)}
                  </span>
                  <span
                    className="font-sans font-semibold tracking-wider leading-none"
                    style={{
                      color: theme.textMuted,
                      fontSize: `${Math.round(70 * fScale)}px`,
                    }}
                  >
                    FPS
                  </span>
                </div>

                {(config.showMonitorHz || config.showVramTop || telemetry.fpsLow1 > 0 || (telemetry.fpsHigh ?? 0) > 0) && (
                <div className="flex flex-col gap-1 mt-2 font-mono tabular-nums">
                  <div className="flex items-baseline justify-between gap-6">
                    {config.showMonitorHz && (
                    <div>
                      <span style={{ color: theme.textPrimary, fontSize: `${Math.round(25 * fScale)}px` }}>
                        {config.monitorRefreshHz}
                      </span>
                      <span className="ml-1.5" style={{ color: theme.textMuted, fontSize: `${Math.round(22 * fScale)}px` }}>
                        Hz
                      </span>
                    </div>
                    )}
                    {config.showVramTop && (
                    <div>
                      <span style={{ color: theme.textPrimary, fontSize: `${Math.round(25 * fScale)}px` }}>
                        {Math.round(telemetry.gpuVramUsedMb)}
                      </span>
                      <span className="ml-1.5" style={{ color: theme.textMuted, fontSize: `${Math.round(22 * fScale)}px` }}>
                        MB
                      </span>
                    </div>
                    )}
                  </div>
                  {(telemetry.fpsHigh !== undefined || telemetry.fpsAvg !== undefined || telemetry.fpsLow1 > 0 || telemetry.fpsHistory.some((v) => v > 0)) && (() => {
                    const nz = telemetry.fpsHistory.filter((v) => v > 0);
                    const highVal = telemetry.fpsHigh ?? (nz.length ? Math.max(...nz) : 0);
                    const avgVal = telemetry.fpsAvg ?? (nz.length ? nz.reduce((a, b) => a + b, 0) / nz.length : 0);
                    if (highVal <= 0 && avgVal <= 0 && telemetry.fpsLow1 <= 0) return null;
                    return (
                      <div className="flex items-center gap-4 text-[16px] leading-none">
                        <span>
                          <span style={{ color: theme.textMuted }}>MAX </span>
                          <span style={{ color: '#34d399' }}>{Math.round(highVal)}</span>
                        </span>
                        <span>
                          <span style={{ color: theme.textMuted }}>AVG </span>
                          <span style={{ color: theme.textPrimary }}>{Math.round(avgVal)}</span>
                        </span>
                        {telemetry.fpsLow1 > 0 && (
                          <span>
                            <span style={{ color: theme.textMuted }}>1% </span>
                            <span style={{ color: '#fbbf24' }}>{Math.round(telemetry.fpsLow1)}</span>
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </div>
                )}
              </div>

              {config.showFpsGraph && (
                <div className="flex-1 h-full py-1.5 min-w-0">
                  <FpsGraph
                    history={telemetry.fpsHistory}
                    maxValue={config.monitorRefreshHz >= 144 ? config.monitorRefreshHz : 100}
                    accentColor={theme.fpsColor}
                    mutedColor={theme.textMuted}
                  />
                </div>
              )}

              <button
                type="button"
                onClick={onOpenSettings}
                title="Einstellungen"
                aria-label="Einstellungen öffnen"
                className="shrink-0 flex items-center justify-center rounded-full transition-colors cursor-pointer hover:opacity-100"
                style={{
                  width: '56px',
                  height: '56px',
                  backgroundColor: '#171a21',
                  border: `1.5px solid ${theme.cardBorder}`,
                  color: theme.textPrimary,
                }}
              >
                <Settings size={28} strokeWidth={2} />
              </button>
            </div>
            )}
          </div>
          )}

          {/* ROW 2: CPU + GPU */}
          {midCount > 0 && (
          <div
            style={{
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
              style={{
                ...cardStyle,
                padding: '28px 40px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-5 min-w-0">
                  {config.showIcons && <CpuIcon color={theme.textPrimary} size={56} />}
                  <span
                    className="font-sans font-medium truncate"
                    style={{ color: theme.textMuted, fontSize: `${Math.round(38 * fScale)}px` }}
                  >
                    {config.cpuName}
                  </span>
                </div>
                {isEnhanced && config.showPeakValues && (
                  <span
                    className="font-mono tabular-nums whitespace-nowrap shrink-0"
                    style={{ color: theme.textMuted, fontSize: `${Math.round(21 * fScale)}px` }}
                  >
                    Max {Math.round(telemetry.cpuPeakTempC)}°C
                  </span>
                )}
              </div>

              <div className={`flex items-center ${cpuHasRightBars ? 'justify-between' : 'justify-center'} gap-12 flex-1 my-2`}>
                <CircularGauge
                  percent={telemetry.cpuLoad}
                  powerW={telemetry.cpuPowerW}
                  showPower={config.showCpuPower}
                  trackColor={theme.gaugeTrack}
                  accentColor={theme.gaugeAccent}
                  textColor={theme.textPrimary}
                  mutedColor={theme.textMuted}
                  size={330}
                  fontScale={fScale}
                />

                {cpuHasRightBars && (
                <div className="flex-1 flex flex-col justify-center gap-8 min-w-0">
                  {config.showCpuTemp && (
                  <div>
                    <MetricBar
                      percent={telemetry.cpuTempC}
                      color={cpuTempColor}
                      styleType={config.barStyle}
                      height={26}
                    />
                    <div className="flex items-center justify-between gap-3 mt-3">
                      <span style={{ color: theme.textMuted, fontSize: `${Math.round(32 * fScale)}px` }}>
                        CPU
                      </span>
                      {config.showTempSparkline && (
                        <TempSparkline history={telemetry.cpuTempHistory ?? []} color={cpuTempColor} />
                      )}
                      <span
                        className="font-mono tabular-nums"
                        style={{ color: theme.textPrimary, fontSize: `${Math.round(34 * fScale)}px` }}
                      >
                        {Math.round(telemetry.cpuTempC)}°C
                      </span>
                    </div>
                  </div>
                  )}

                  {config.showCpuClock && (
                  <div>
                    <MetricBar
                      percent={cpuClockPct}
                      color={theme.barGood}
                      styleType={config.barStyle}
                      height={26}
                    />
                    <div className="flex items-baseline justify-between mt-3">
                      <span style={{ color: theme.textMuted, fontSize: `${Math.round(32 * fScale)}px` }}>
                        Clock
                      </span>
                      <span
                        className="font-mono tabular-nums"
                        style={{ color: theme.textPrimary, fontSize: `${Math.round(34 * fScale)}px` }}
                      >
                        {Math.round(telemetry.cpuClockMhz)} MHz
                      </span>
                    </div>
                  </div>
                  )}

                  {config.showCpuFan && (
                  <div>
                    <MetricBar
                      percent={(telemetry.cpuFanRpm / Math.max(1, config.cpuMaxFanRpm)) * 100}
                      color={cpuFanColor}
                      styleType={config.barStyle}
                      height={26}
                    />
                    <div className="flex items-baseline justify-between mt-3">
                      <span style={{ color: theme.textMuted, fontSize: `${Math.round(32 * fScale)}px` }}>
                        Fan
                      </span>
                      <span
                        className="font-mono tabular-nums"
                        style={{ color: theme.textPrimary, fontSize: `${Math.round(34 * fScale)}px` }}
                      >
                        {Math.round(telemetry.cpuFanRpm)} RPM
                      </span>
                    </div>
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
              style={{
                ...cardStyle,
                padding: '28px 40px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-5 min-w-0">
                  {config.showIcons && <GpuIcon color={theme.textPrimary} size={60} />}
                  <span
                    className="font-sans font-medium truncate"
                    style={{ color: theme.textMuted, fontSize: `${Math.round(36 * fScale)}px` }}
                  >
                    {config.gpuName}
                  </span>
                </div>
                {isEnhanced && config.showPeakValues && (
                  <span
                    className="font-mono tabular-nums whitespace-nowrap shrink-0"
                    style={{ color: theme.textMuted, fontSize: `${Math.round(21 * fScale)}px` }}
                  >
                    Hotspot {Math.round(telemetry.gpuHotspotC)}°C
                  </span>
                )}
              </div>

              <div className={`flex items-center ${gpuHasRightBars ? 'justify-between' : 'justify-center'} gap-12 flex-1 my-2`}>
                <CircularGauge
                  percent={telemetry.gpuLoad}
                  powerW={telemetry.gpuPowerW}
                  showPower={config.showGpuPower}
                  trackColor={theme.gaugeTrack}
                  accentColor={theme.gaugeAccent}
                  textColor={theme.textPrimary}
                  mutedColor={theme.textMuted}
                  size={330}
                  fontScale={fScale}
                />

                {gpuHasRightBars && (
                <div className="flex-1 flex flex-col justify-center gap-7 min-w-0">
                  {config.showGpuTemp && (
                  <div>
                    <MetricBar
                      percent={telemetry.gpuTempC}
                      color={gpuTempColor}
                      styleType={config.barStyle}
                      height={26}
                    />
                    <div className="flex items-center justify-between gap-3 mt-3">
                      <span style={{ color: theme.textMuted, fontSize: `${Math.round(32 * fScale)}px` }}>
                        Temperature
                      </span>
                      {config.showTempSparkline && (
                        <TempSparkline history={telemetry.gpuTempHistory ?? []} color={gpuTempColor} />
                      )}
                      <span
                        className="font-mono tabular-nums"
                        style={{ color: theme.textPrimary, fontSize: `${Math.round(34 * fScale)}px` }}
                      >
                        {Math.round(telemetry.gpuTempC)}°C
                      </span>
                    </div>
                  </div>
                  )}

                  {config.showGpuClock && (
                  <div>
                    <MetricBar
                      percent={gpuClockPct}
                      color={gpuClockColor}
                      styleType={config.barStyle}
                      height={26}
                    />
                    <div className="flex items-baseline justify-between mt-3">
                      <span style={{ color: theme.textMuted, fontSize: `${Math.round(32 * fScale)}px` }}>
                        Clock
                      </span>
                      <span
                        className="font-mono tabular-nums"
                        style={{ color: theme.textPrimary, fontSize: `${Math.round(34 * fScale)}px` }}
                      >
                        {Math.round(telemetry.gpuClockMhz)} MHz
                      </span>
                    </div>
                  </div>
                  )}

                  {config.showGpuFan && (
                  <div>
                    <MetricBar
                      percent={(telemetry.gpuFanRpm / Math.max(1, config.gpuMaxFanRpm)) * 100}
                      color={telemetry.gpuFanRpm === 0 ? theme.gaugeTrack : gpuFanColor}
                      styleType={config.barStyle}
                      height={26}
                    />
                    <div className="flex items-baseline justify-between mt-3">
                      <span style={{ color: theme.textMuted, fontSize: `${Math.round(32 * fScale)}px` }}>
                        Fan
                      </span>
                      <span
                        className="font-mono tabular-nums whitespace-nowrap"
                        style={{ color: theme.textPrimary, fontSize: `${Math.round((config.showGpuFanPct ? 30 : 34) * fScale)}px` }}
                      >
                        {(() => {
                          const fanPctVal = telemetry.gpuFanPct ?? Math.round((telemetry.gpuFanRpm / Math.max(1, config.gpuMaxFanRpm)) * 100);
                          if (telemetry.gpuFanRpm > 0) {
                            return config.showGpuFanPct
                              ? `${Math.round(telemetry.gpuFanRpm)} RPM (${fanPctVal}%)`
                              : `${Math.round(telemetry.gpuFanRpm)} RPM`;
                          }
                          if (telemetry.gpuTempC > 0 && telemetry.gpuTempC < 56) {
                            return config.showGpuFanPct ? '0 RPM (Zero-RPM)' : '0 RPM (Stop)';
                          }
                          return '0 RPM';
                        })()}
                      </span>
                    </div>
                  </div>
                  )}
                </div>
                )}
              </div>

              {isEnhanced && config.showVramBar && (
                <div className="flex items-center gap-5 pt-2 border-t border-white/10">
                  <span
                    className="whitespace-nowrap font-mono"
                    style={{ color: theme.textMuted, fontSize: `${Math.round(21 * fScale)}px` }}
                  >
                    VRAM
                  </span>
                  <div className="flex-1">
                    <MetricBar
                      percent={vramPct}
                      color={theme.gaugeAccent}
                      styleType={config.barStyle}
                      height={14}
                    />
                  </div>
                  <span
                    className="whitespace-nowrap font-mono tabular-nums"
                    style={{ color: theme.textPrimary, fontSize: `${Math.round(21 * fScale)}px` }}
                  >
                    {(telemetry.gpuVramUsedMb / 1024).toFixed(1)} / {(config.gpuVramTotalMb / 1024).toFixed(0)} GB
                  </span>
                </div>
              )}
            </div>
            )}
          </div>
          )}

          {/* ROW 3: RAM + Network + Storage */}
          {botCount > 0 && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${botCount}, 1fr)`,
              gap: `${gap}px`,
              height: midCount === 0 ? undefined : '254px',
              flex: midCount === 0 ? 1 : undefined,
              flexShrink: 0,
              minHeight: 0,
            }}
          >
            {/* Bottom Left: RAM */}
            {config.showRamCard && (
            <div
              style={{
                ...cardStyle,
                padding: '24px 36px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div className="flex items-center gap-5">
                {config.showIcons && <RamIcon color={theme.textPrimary} size={56} />}
                <span
                  className="font-sans font-medium"
                  style={{ color: theme.textMuted, fontSize: `${Math.round(48 * fScale)}px` }}
                >
                  RAM
                </span>
                {config.showRamSpec && (
                  <span
                    className="font-mono mt-1 truncate"
                    style={{ color: theme.textPrimary, fontSize: `${Math.round(26 * fScale)}px` }}
                  >
                    {config.ramSpec}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-5 my-2">
                <span
                  className="shrink-0"
                  style={{ color: theme.textMuted, fontSize: `${Math.round(38 * fScale)}px` }}
                >
                  Load
                </span>
                <div className="flex-1">
                  <MetricBar
                    percent={telemetry.ramLoad}
                    color={ramBarColor}
                    styleType={config.barStyle}
                    height={32}
                  />
                </div>
                <span
                  className="font-mono tabular-nums shrink-0"
                  style={{ color: theme.textPrimary, fontSize: `${Math.round(38 * fScale)}px`, minWidth: '88px', textAlign: 'right' }}
                >
                  {Math.round(telemetry.ramLoad)}%
                </span>
              </div>

              {config.showRamUsedFree ? (
              <div className="flex items-baseline justify-between font-mono tabular-nums">
                <div>
                  <span style={{ color: theme.textMuted, fontSize: `${Math.round(24 * fScale)}px` }}>Used </span>
                  <span style={{ color: theme.textPrimary, fontSize: `${Math.round(26 * fScale)}px` }}>
                    {Math.round(telemetry.ramUsedMb)}
                  </span>
                  <span style={{ color: theme.textMuted, fontSize: `${Math.round(21 * fScale)}px` }}> MB</span>
                </div>
                <div>
                  <span style={{ color: theme.textMuted, fontSize: `${Math.round(24 * fScale)}px` }}>Free </span>
                  <span style={{ color: theme.textPrimary, fontSize: `${Math.round(26 * fScale)}px` }}>
                    {Math.round(telemetry.ramFreeMb)}
                  </span>
                  <span style={{ color: theme.textMuted, fontSize: `${Math.round(21 * fScale)}px` }}> MB</span>
                </div>
              </div>
              ) : <div />}
            </div>
            )}

            {/* Bottom Center: Network */}
            {config.showNetworkCard && (
            <div
              style={{
                ...cardStyle,
                padding: '24px 36px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-start gap-5">
                  {config.showIcons && <WifiIcon color={theme.textPrimary} size={58} />}
                  <div className="leading-tight">
                    <div
                      className="font-sans font-medium"
                      style={{ color: theme.textMuted, fontSize: `${Math.round(48 * fScale)}px` }}
                    >
                      Network
                    </div>
                    {config.showNetIp && (
                    <div
                      className="font-mono tabular-nums mt-0.5"
                      style={{ color: theme.textPrimary, fontSize: `${Math.round(24 * fScale)}px` }}
                    >
                      {maskedIp}
                      {isEnhanced && (
                        <span className="ml-3" style={{ color: theme.textMuted, fontSize: `${Math.round(20 * fScale)}px` }}>
                          {Math.round(telemetry.netPingMs)} ms
                        </span>
                      )}
                    </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-end justify-between gap-5 mt-1">
                <div className="flex flex-col gap-2 font-mono tabular-nums flex-1">
                  {config.showNetDown && (
                  <div className="flex items-baseline justify-between gap-3">
                    <span
                      style={{ color: theme.textPrimary, fontSize: `${Math.round(35 * fScale)}px`, minWidth: '82px', textAlign: 'right' }}
                    >
                      {downFmt.value}
                    </span>
                    <span
                      className="font-bold"
                      style={{ color: theme.netDown, fontSize: `${Math.round(35 * fScale)}px`, minWidth: '92px' }}
                    >
                      {downFmt.unit}
                    </span>
                    <span
                      className="font-sans flex-1"
                      style={{ color: theme.textMuted, fontSize: `${Math.round(28 * fScale)}px` }}
                    >
                      Download
                    </span>
                  </div>
                  )}

                  {config.showNetUp && (
                  <div className="flex items-baseline justify-between gap-3">
                    <span
                      style={{ color: theme.textPrimary, fontSize: `${Math.round(35 * fScale)}px`, minWidth: '82px', textAlign: 'right' }}
                    >
                      {upFmt.value}
                    </span>
                    <span
                      className="font-bold"
                      style={{ color: theme.netUp, fontSize: `${Math.round(35 * fScale)}px`, minWidth: '92px' }}
                    >
                      {upFmt.unit}
                    </span>
                    <span
                      className="font-sans flex-1"
                      style={{ color: theme.textMuted, fontSize: `${Math.round(28 * fScale)}px` }}
                    >
                      Upload
                    </span>
                  </div>
                  )}
                </div>

                {isEnhanced && config.showNetSparkline && (
                  <div className="w-[140px] shrink-0 pb-1">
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
            )}

            {/* Bottom Right: Storage (ALLE Laufwerke automatisch, 1- oder 2-spaltig!) */}
            {config.showStorageCard && (
            <div
              style={{
                ...cardStyle,
                padding: driveCount >= 4 ? '18px 30px' : '24px 36px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                overflow: 'hidden',
              }}
            >
              <div className="flex items-center justify-between gap-4 shrink-0">
                <div className="flex items-center gap-4">
                  {config.showIcons && <StorageIcon color={theme.textPrimary} size={driveCount >= 4 ? 42 : 54} />}
                  <span
                    className="font-sans font-medium leading-none"
                    style={{ color: theme.textMuted, fontSize: `${Math.round((driveCount >= 4 ? 36 : 46) * fScale)}px` }}
                  >
                    Storage
                  </span>
                </div>
                <div className="flex items-center gap-3 font-mono tabular-nums shrink-0" style={{ color: theme.textMuted, fontSize: `${Math.round(16 * fScale)}px` }}>
                  {config.showDriveIo && (
                    <span className="whitespace-nowrap">
                      R {(telemetry.diskReadMbs ?? 0).toFixed(0)} · W {(telemetry.diskWriteMbs ?? 0).toFixed(0)} MB/s
                    </span>
                  )}
                  {driveCount > 0 && (
                    <span className="whitespace-nowrap" style={{ fontSize: `${Math.round(18 * fScale)}px` }}>
                      {driveCount} {driveCount === 1 ? 'Laufwerk' : 'Laufwerke'}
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
                    rowGap: driveCount >= 4 ? '6px' : driveCount === 3 ? '10px' : '16px',
                    alignContent: 'center',
                    flex: 1,
                    minHeight: 0,
                  }}
                >
                  {enabledDrives.map(({ drive, idx }) => {
                    const pct = telemetry.driveUsage[idx] ?? drive.usedPercent;
                    const barCol = getSemanticColor(
                      pct,
                      75,
                      90,
                      theme.barGood,
                      theme.barWarn,
                      theme.barCrit
                    );
                    const compact = driveCount >= 4;
                    const ultraCompact = driveCount >= 5;
                    const freeStr = drive.freeGb >= 1000
                      ? `${(drive.freeGb / 1024).toFixed(2).replace('.', ',')} TB frei`
                      : `${Math.round(drive.freeGb)} GB frei`;
                    return (
                      <div key={`${drive.label}-${idx}`} className="flex items-center gap-3 min-w-0">
                        <span
                          className="font-mono font-medium shrink-0 leading-none"
                          style={{
                            color: theme.textPrimary,
                            fontSize: `${Math.round((ultraCompact ? 20 : compact ? 23 : 31) * fScale)}px`,
                            minWidth: ultraCompact ? '48px' : compact ? '60px' : '82px',
                          }}
                        >
                          {drive.label}
                        </span>
                        <div className="flex-1 flex flex-col gap-0.5 min-w-0">
                          <MetricBar
                            percent={pct}
                            color={pct > 0 ? barCol : theme.gaugeTrack}
                            styleType={config.barStyle}
                            height={ultraCompact ? 13 : compact ? 15 : driveCount === 3 ? 20 : 26}
                          />
                          {isEnhanced && (
                            <div
                              className="flex justify-between gap-2 font-mono leading-none mt-0.5"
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
                          className="font-mono tabular-nums shrink-0 leading-none"
                          style={{
                            color: theme.textPrimary,
                            fontSize: `${Math.round((ultraCompact ? 20 : compact ? 23 : 33) * fScale)}px`,
                            minWidth: ultraCompact ? '46px' : compact ? '56px' : '78px',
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
          )}
        </div>
      </div>
    </div>
  );
}
