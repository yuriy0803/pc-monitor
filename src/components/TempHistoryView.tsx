import { useEffect, useMemo, useRef, useState } from 'react';
import Highcharts from 'highcharts';
import { ArrowLeft, Download, Pause, Play, RotateCcw, Save, Trash2, X } from 'lucide-react';
import type { MonitorConfig, TempHistorySample } from '../types/monitor';

type RangeKey = '60' | '180' | '300' | 'all';
type HistoryTab = 'temps' | 'fps';

interface SavedFpsSession {
  id: string;
  name: string;
  ts: number;
  samples: number;
  avgFps: number;
  low1: number;
  low01: number;
  avgFt: number;
  maxFt: number;
  stutters: number;
}

const SESSIONS_KEY = 'pc-monitor-studio-fps-sessions-v1';

function loadSavedSessions(): SavedFpsSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

interface TempHistoryViewProps {
  config: MonitorConfig;
  samples: TempHistorySample[];
  isLive: boolean;
  onBack: () => void;
  onClear: () => void;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatClockTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function computeStats(values: number[]) {
  if (values.length === 0) {
    return { current: 0, min: 0, avg: 0, max: 0 };
  }
  let min = values[0];
  let max = values[0];
  let sum = 0;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
  }
  return {
    current: values[values.length - 1],
    min,
    avg: sum / values.length,
    max,
  };
}

function getTempStatus(tempC: number, warnC: number, critC: number, barGood: string, barWarn: string, barCrit: string) {
  if (tempC >= critC) return { label: 'Kritisch', color: barCrit };
  if (tempC >= warnC) return { label: 'Warm', color: barWarn };
  return { label: 'Nominal', color: barGood };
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

function getFpsStatus(fps: number, low1: number, barGood: string, barWarn: string, barCrit: string) {
  if (fps <= 0) return { label: 'Leerlauf', color: '#94a3b8' };
  const dropRatio = fps > 0 ? low1 / fps : 1;
  if (fps < 40 || dropRatio < 0.58) return { label: 'Ruckler', color: barCrit };
  if (fps < 60 || dropRatio < 0.74) return { label: 'Unruhig', color: barWarn };
  return { label: 'Flüssig', color: barGood };
}

export function TempHistoryView({ config, samples, isLive, onBack, onClear }: TempHistoryViewProps) {
  const { theme } = config;
  const [tab, setTab] = useState<HistoryTab>('temps');
  const [range, setRange] = useState<RangeKey>('180');

  // Temperature series toggles
  const [showCpu, setShowCpu] = useState(true);
  const [showGpu, setShowGpu] = useState(true);
  const [showHotspot, setShowHotspot] = useState(true);
  const [showLoad, setShowLoad] = useState(false);
  const [showThresholds, setShowThresholds] = useState(true);

  // FPS series toggles
  const [showFps, setShowFps] = useState(true);
  const [showLow1, setShowLow1] = useState(true);
  const [showLow01, setShowLow01] = useState(false);
  const [showFrametime, setShowFrametime] = useState(true);
  const [showHzLimit, setShowHzLimit] = useState(true);
  const [showStutters, setShowStutters] = useState(true);

  const [zoomBounds, setZoomBounds] = useState<{ min: number; max: number } | null>(null);
  const [savedSessions, setSavedSessions] = useState<SavedFpsSession[]>(() => loadSavedSessions());
  const [compareSessionId, setCompareSessionId] = useState<string>('');

  const [isPaused, setIsPaused] = useState(false);
  const [frozenSamples, setFrozenSamples] = useState<TempHistorySample[] | null>(null);

  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<Highcharts.Chart | null>(null);

  const activeSamples = isPaused && frozenSamples ? frozenSamples : samples;

  const visibleSamples = useMemo(() => {
    if (activeSamples.length === 0) return activeSamples;
    let base = activeSamples;
    if (range !== 'all') {
      const cutoffSec = Number(range);
      const latestTs = activeSamples[activeSamples.length - 1].ts;
      const cutoffTs = latestTs - cutoffSec * 1000;
      const filtered = activeSamples.filter((s) => s.ts >= cutoffTs);
      base = filtered.length >= 2 ? filtered : activeSamples.slice(-Math.min(activeSamples.length, 30));
    }
    if (zoomBounds) {
      const zoomed = base.filter((s) => s.ts >= zoomBounds.min && s.ts <= zoomBounds.max);
      if (zoomed.length >= 2) return zoomed;
    }
    return base;
  }, [activeSamples, range, zoomBounds]);

  const tempStats = useMemo(() => {
    const cpu = computeStats(visibleSamples.map((s) => s.cpuTempC));
    const gpu = computeStats(visibleSamples.map((s) => s.gpuTempC));
    const hotspot = computeStats(visibleSamples.map((s) => s.gpuHotspotC));
    const delta = gpu.current > 0 ? Math.max(0, hotspot.current - gpu.current) : 0;
    const cpuHeadroom = config.tempCritC - cpu.current;
    const gpuHeadroom = config.tempCritC - gpu.current;
    return { cpu, gpu, hotspot, delta, cpuHeadroom, gpuHeadroom };
  }, [visibleSamples, config.tempCritC]);

  const effectiveFpsTarget = config.fpsTarget && config.fpsTarget > 0 ? config.fpsTarget : config.monitorRefreshHz;
  const ftWarnMs = config.frametimeWarnMs ?? 16.7;
  const ftCritMs = config.frametimeCritMs ?? 33.3;
  const graphSmoothing = config.graphSmoothing ?? 0;
  const fpsBelowTargetAlert = Boolean(config.fpsBelowTargetAlert);

  const fpsStats = useMemo(() => {
    const fpsArr = visibleSamples.map((s) => s.fps ?? 0);
    const lowArr = visibleSamples.map((s) => s.fpsLow1 ?? 0);
    const ftArr = visibleSamples.map((s) => s.frametimeMs ?? 0);
    const nonZeroFps = fpsArr.filter((v) => v > 0);
    const nonZeroFt = ftArr.filter((v) => v > 0);
    const fps = computeStats(nonZeroFps.length ? nonZeroFps : [0]);
    const low1 = computeStats(nonZeroFps.length ? lowArr.filter((v) => v > 0) : [0]);
    const ft = computeStats(nonZeroFt.length ? nonZeroFt : [0]);
    const currentFps = fpsArr.length ? fpsArr[fpsArr.length - 1] : 0;
    const currentLow1 = lowArr.length ? lowArr[lowArr.length - 1] : 0;
    const currentFt = ftArr.length ? ftArr[ftArr.length - 1] : 0;
    const low01Arr = visibleSamples.map((s) => s.fpsLow01 ?? (s.fpsLow1 && s.fpsLow1 > 0 ? s.fpsLow1 * 0.84 : 0));
    const nonZeroLow01 = low01Arr.filter((v) => v > 0);
    const low01 = computeStats(nonZeroLow01.length ? nonZeroLow01 : [0]);
    const stutters = ftArr.filter((v) => v >= ftCritMs).length;
    const hzPct = effectiveFpsTarget > 0 ? Math.min(100, (currentFps / effectiveFpsTarget) * 100) : 0;
    return {
      fps: { ...fps, current: currentFps },
      low1: { ...low1, current: currentLow1 },
      low01,
      ft: { ...ft, current: currentFt },
      stutters,
      hzPct,
      hasActiveFps: nonZeroFps.length > 0,
    };
  }, [visibleSamples, effectiveFpsTarget, ftCritMs]);

  const compareSession = useMemo(
    () => savedSessions.find((s) => s.id === compareSessionId) ?? null,
    [savedSessions, compareSessionId]
  );

  const handleSaveSession = () => {
    if (!fpsStats.hasActiveFps || visibleSamples.length < 2) return;
    const now = Date.now();
    const labelTime = new Date(now).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    const entry: SavedFpsSession = {
      id: `sess-${now}`,
      name: `Session ${labelTime}`,
      ts: now,
      samples: visibleSamples.length,
      avgFps: Number(fpsStats.fps.avg.toFixed(1)),
      low1: Number(fpsStats.low1.avg.toFixed(1)),
      low01: Number(fpsStats.low01.avg.toFixed(1)),
      avgFt: Number(fpsStats.ft.avg.toFixed(2)),
      maxFt: Number(fpsStats.ft.max.toFixed(2)),
      stutters: fpsStats.stutters,
    };
    const next = [entry, ...savedSessions].slice(0, 6);
    setSavedSessions(next);
    setCompareSessionId(entry.id);
    try {
      localStorage.setItem(SESSIONS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  };

  const handleDeleteSession = (id: string) => {
    const next = savedSessions.filter((s) => s.id !== id);
    setSavedSessions(next);
    if (compareSessionId === id) setCompareSessionId('');
    try {
      localStorage.setItem(SESSIONS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  };

  const recentTempPeaks = useMemo(() => {
    if (visibleSamples.length === 0) return [];
    const sorted = [...visibleSamples]
      .map((s) => {
        const cpuDiff = s.cpuTempC - config.tempWarnC;
        const gpuDiff = s.gpuTempC - config.tempWarnC;
        const isGpu = gpuDiff > cpuDiff;
        const tempC = isGpu ? s.gpuTempC : s.cpuTempC;
        const load = isGpu ? s.gpuLoad : s.cpuLoad;
        return {
          ts: s.ts,
          source: isGpu ? 'GPU' : 'CPU',
          tempC,
          hotspotC: isGpu ? s.gpuHotspotC : null,
          load,
        };
      })
      .sort((a, b) => b.tempC - a.tempC);

    const picked: typeof sorted = [];
    for (const item of sorted) {
      if (picked.length >= 6) break;
      if (picked.every((p) => Math.abs(p.ts - item.ts) >= 3000)) {
        picked.push(item);
      }
    }
    return picked.sort((a, b) => b.ts - a.ts);
  }, [visibleSamples, config.tempWarnC]);

  const recentFpsDrops = useMemo(() => {
    const active = visibleSamples.filter((s) => (s.fps ?? 0) > 0);
    if (active.length === 0) return [];
    const sorted = [...active]
      .map((s) => ({
        ts: s.ts,
        fps: s.fps ?? 0,
        low1: s.fpsLow1 ?? 0,
        frametimeMs: s.frametimeMs ?? 0,
        gpuLoad: s.gpuLoad,
      }))
      .sort((a, b) => a.fps - b.fps);

    const picked: typeof sorted = [];
    for (const item of sorted) {
      if (picked.length >= 6) break;
      if (picked.every((p) => Math.abs(p.ts - item.ts) >= 3000)) {
        picked.push(item);
      }
    }
    return picked.sort((a, b) => b.ts - a.ts);
  }, [visibleSamples]);

  const handleTogglePause = () => {
    if (!isPaused) {
      setFrozenSamples(samples);
      setIsPaused(true);
    } else {
      setFrozenSamples(null);
      setIsPaused(false);
    }
  };

  const handleClear = () => {
    setFrozenSamples(null);
    setIsPaused(false);
    onClear();
  };

  const handleExportCsv = () => {
    if (visibleSamples.length === 0) return;
    const now = new Date();
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}_${pad2(now.getHours())}${pad2(now.getMinutes())}`;
    let csv = '';
    let fname = '';

    if (tab === 'temps') {
      const header = 'timestamp,cpu_temp_c,gpu_temp_c,gpu_hotspot_c,cpu_load_pct,gpu_load_pct';
      const body = visibleSamples.map((s) =>
        `${new Date(s.ts).toISOString()},${s.cpuTempC.toFixed(1)},${s.gpuTempC.toFixed(1)},${s.gpuHotspotC.toFixed(1)},${s.cpuLoad.toFixed(1)},${s.gpuLoad.toFixed(1)}`
      );
      csv = [header, ...body].join('\n');
      fname = `temperatur_verlauf_${stamp}.csv`;
    } else {
      const header = 'timestamp,fps,fps_1pct_low,frametime_ms,gpu_load_pct';
      const body = visibleSamples.map((s) =>
        `${new Date(s.ts).toISOString()},${(s.fps ?? 0).toFixed(1)},${(s.fpsLow1 ?? 0).toFixed(1)},${(s.frametimeMs ?? 0).toFixed(2)},${s.gpuLoad.toFixed(1)}`
      );
      csv = [header, ...body].join('\n');
      fname = `fps_frametime_verlauf_${stamp}.csv`;
    }

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fname;
    a.click();
    URL.revokeObjectURL(url);
  };

  const showSecondaryAxis = tab === 'temps' ? showLoad : showFrametime;

  // Initialize Highcharts instance per active tab/theme
  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;

    const chart = Highcharts.chart(el, {
      chart: {
        type: 'areaspline',
        backgroundColor: 'transparent',
        margin: [24, showSecondaryAxis ? 56 : 20, 34, 52],
        spacing: [0, 0, 0, 0],
        animation: false,
        style: { fontFamily: '"JetBrains Mono", ui-monospace, monospace' },
        zooming: { type: 'x' },
        resetZoomButton: { theme: { style: { display: 'none' } } },
        events: {
          selection: (e) => {
            if (e.xAxis && e.xAxis[0]) {
              setZoomBounds({ min: e.xAxis[0].min, max: e.xAxis[0].max });
              return false;
            }
            setZoomBounds(null);
            return false;
          },
        },
      },
      title: { text: undefined },
      credits: { enabled: false },
      legend: { enabled: false },
      exporting: { enabled: false },
      time: { timezone: undefined },
      xAxis: {
        type: 'datetime',
        lineColor: hexToRgba(theme.textMuted, 0.25),
        tickColor: hexToRgba(theme.textMuted, 0.2),
        gridLineWidth: 0,
        crosshair: {
          color: hexToRgba(theme.textPrimary, 0.22),
          width: 1,
          dashStyle: 'Dash',
        },
        labels: {
          style: { color: theme.textMuted, fontSize: '11px' },
        },
      },
      yAxis:
        tab === 'temps'
          ? [
              {
                min: 25,
                max: 100,
                tickInterval: 15,
                title: { text: undefined },
                gridLineWidth: 1,
                gridLineDashStyle: 'Dash',
                gridLineColor: hexToRgba(theme.textMuted, 0.14),
                labels: {
                  format: '{value}°C',
                  style: { color: theme.textMuted, fontSize: '11px' },
                },
              },
              {
                min: 0,
                max: 100,
                tickInterval: 25,
                opposite: true,
                visible: showLoad,
                title: { text: undefined },
                gridLineWidth: 0,
                labels: {
                  format: '{value}%',
                  style: { color: hexToRgba(theme.textMuted, 0.72), fontSize: '10px' },
                },
              },
            ]
          : [
              {
                min: 0,
                max: Math.max(60, Math.ceil(effectiveFpsTarget / 20) * 20),
                title: { text: undefined },
                gridLineWidth: 1,
                gridLineDashStyle: 'Dash',
                gridLineColor: hexToRgba(theme.textMuted, 0.14),
                labels: {
                  format: '{value} FPS',
                  style: { color: theme.textMuted, fontSize: '10px' },
                },
              },
              {
                min: 0,
                max: 40,
                opposite: true,
                visible: showFrametime,
                title: { text: undefined },
                gridLineWidth: 0,
                labels: {
                  format: '{value} ms',
                  style: { color: hexToRgba(theme.textMuted, 0.78), fontSize: '10px' },
                },
              },
            ],
      tooltip: {
        shared: true,
        backgroundColor: '#0b0f17',
        borderColor: theme.cardBorder,
        borderWidth: 1,
        borderRadius: 6,
        shadow: false,
        style: { color: theme.textPrimary, fontSize: '12px' },
        xDateFormat: '%H:%M:%S',
        pointFormat:
          '<span style="color:{series.color}">●</span> {series.name}: <b>{point.y:.1f}</b>{series.tooltipOptions.valueSuffix}<br/>',
      },
      plotOptions: {
        series: {
          animation: false,
          marker: { enabled: false, radius: 3, states: { hover: { enabled: true, radius: 4 } } },
          states: { hover: { lineWidthPlus: 0.8 } },
        },
      },
      series:
        tab === 'temps'
          ? [
              {
                id: 'cpu-temp',
                type: 'areaspline',
                name: 'CPU',
                yAxis: 0,
                lineWidth: 2.4,
                color: theme.gaugeAccent,
                fillColor: {
                  linearGradient: { x1: 0, y1: 0, x2: 0, y2: 1 },
                  stops: [
                    [0, hexToRgba(theme.gaugeAccent, 0.24)],
                    [1, hexToRgba(theme.gaugeAccent, 0.0)],
                  ],
                },
                data: [],
                tooltip: { valueSuffix: ' °C' },
              },
              {
                id: 'gpu-temp',
                type: 'areaspline',
                name: 'GPU',
                yAxis: 0,
                lineWidth: 2.4,
                color: theme.fpsColor,
                fillColor: {
                  linearGradient: { x1: 0, y1: 0, x2: 0, y2: 1 },
                  stops: [
                    [0, hexToRgba(theme.fpsColor, 0.18)],
                    [1, hexToRgba(theme.fpsColor, 0.0)],
                  ],
                },
                data: [],
                tooltip: { valueSuffix: ' °C' },
              },
              {
                id: 'gpu-hotspot',
                type: 'spline',
                name: 'Hotspot',
                yAxis: 0,
                lineWidth: 1.6,
                dashStyle: 'ShortDash',
                color: theme.barWarn,
                data: [],
                tooltip: { valueSuffix: ' °C' },
              },
              {
                id: 'cpu-load',
                type: 'spline',
                name: 'CPU-Last',
                yAxis: 1,
                lineWidth: 1.1,
                color: hexToRgba(theme.gaugeAccent, 0.42),
                data: [],
                tooltip: { valueSuffix: ' %' },
              },
              {
                id: 'gpu-load',
                type: 'spline',
                name: 'GPU-Last',
                yAxis: 1,
                lineWidth: 1.1,
                color: hexToRgba(theme.fpsColor, 0.36),
                data: [],
                tooltip: { valueSuffix: ' %' },
              },
            ]
          : [
              {
                id: 'fps-val',
                type: 'areaspline',
                name: 'FPS',
                yAxis: 0,
                lineWidth: 2.4,
                color: theme.fpsColor,
                fillColor: {
                  linearGradient: { x1: 0, y1: 0, x2: 0, y2: 1 },
                  stops: [
                    [0, hexToRgba(theme.fpsColor, 0.24)],
                    [1, hexToRgba(theme.fpsColor, 0.0)],
                  ],
                },
                data: [],
                tooltip: { valueSuffix: ' FPS' },
              },
              {
                id: 'fps-low1',
                type: 'spline',
                name: '1%-Low',
                yAxis: 0,
                lineWidth: 1.7,
                dashStyle: 'ShortDash',
                color: theme.barWarn,
                data: [],
                tooltip: { valueSuffix: ' FPS' },
              },
              {
                id: 'fps-low01',
                type: 'spline',
                name: '0.1%-Low',
                yAxis: 0,
                lineWidth: 1.35,
                dashStyle: 'Dot',
                color: theme.barCrit,
                data: [],
                tooltip: { valueSuffix: ' FPS' },
              },
              {
                id: 'frametime-ms',
                type: 'spline',
                name: 'Frametime',
                yAxis: 1,
                lineWidth: 1.35,
                color: hexToRgba(theme.gaugeAccent, 0.78),
                data: [],
                tooltip: { valueSuffix: ' ms' },
              },
              {
                id: 'stutter-markers',
                type: 'scatter',
                name: 'Ruckler',
                yAxis: 1,
                color: theme.barCrit,
                marker: {
                  symbol: 'diamond',
                  radius: 4.5,
                  fillColor: theme.barCrit,
                  lineWidth: 1,
                  lineColor: '#0c1018',
                },
                data: [],
                tooltip: { valueSuffix: ' ms' },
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
  }, [tab, theme.gaugeAccent, theme.fpsColor, theme.barWarn, theme.cardBorder, theme.textPrimary, theme.textMuted, showSecondaryAxis, showLoad, showFrametime, config.monitorRefreshHz]);

  // Update series data, visibility & thresholds without recreating the chart
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    if (tab === 'temps') {
      const allTemps: number[] = [];
      if (showCpu) for (const s of visibleSamples) allTemps.push(s.cpuTempC);
      if (showGpu) for (const s of visibleSamples) allTemps.push(s.gpuTempC);
      if (showHotspot) for (const s of visibleSamples) allTemps.push(s.gpuHotspotC);
      if (showThresholds) {
        allTemps.push(config.tempWarnC, config.tempCritC);
      }

      const minTemp = allTemps.length ? Math.max(15, Math.floor((Math.min(...allTemps) - 6) / 5) * 5) : 25;
      const maxTemp = allTemps.length ? Math.min(115, Math.ceil((Math.max(...allTemps) + 6) / 5) * 5) : 100;

      const yAxis = chart.yAxis[0];
      if (yAxis) {
        const plotLines: Highcharts.YAxisPlotLinesOptions[] = showThresholds
          ? [
              {
                id: 'warn-line',
                value: config.tempWarnC,
                color: hexToRgba(theme.barWarn, 0.65),
                dashStyle: 'Dash',
                width: 1,
                zIndex: 3,
                label: {
                  text: `Warnung ${config.tempWarnC}°C`,
                  align: 'left',
                  x: 8,
                  y: -5,
                  style: { color: theme.barWarn, fontSize: '10px', fontWeight: '600' },
                },
              },
              {
                id: 'crit-line',
                value: config.tempCritC,
                color: hexToRgba(theme.barCrit, 0.72),
                dashStyle: 'Dash',
                width: 1,
                zIndex: 3,
                label: {
                  text: `Kritisch ${config.tempCritC}°C`,
                  align: 'left',
                  x: 8,
                  y: -5,
                  style: { color: theme.barCrit, fontSize: '10px', fontWeight: '600' },
                },
              },
            ]
          : [];

        yAxis.update(
          {
            min: minTemp,
            max: Math.max(minTemp + 20, maxTemp),
            plotLines,
          },
          false
        );
      }

      const cpuSeries = chart.get('cpu-temp') as Highcharts.Series | undefined;
      const gpuSeries = chart.get('gpu-temp') as Highcharts.Series | undefined;
      const hsSeries = chart.get('gpu-hotspot') as Highcharts.Series | undefined;
      const cpuLoadSeries = chart.get('cpu-load') as Highcharts.Series | undefined;
      const gpuLoadSeries = chart.get('gpu-load') as Highcharts.Series | undefined;

      cpuSeries?.setData(visibleSamples.map((s) => [s.ts, Number(s.cpuTempC.toFixed(1))]), false, false, false);
      gpuSeries?.setData(visibleSamples.map((s) => [s.ts, Number(s.gpuTempC.toFixed(1))]), false, false, false);
      hsSeries?.setData(visibleSamples.map((s) => [s.ts, Number(s.gpuHotspotC.toFixed(1))]), false, false, false);
      cpuLoadSeries?.setData(visibleSamples.map((s) => [s.ts, Number(s.cpuLoad.toFixed(1))]), false, false, false);
      gpuLoadSeries?.setData(visibleSamples.map((s) => [s.ts, Number(s.gpuLoad.toFixed(1))]), false, false, false);

      cpuSeries?.setVisible(showCpu, false);
      gpuSeries?.setVisible(showGpu, false);
      hsSeries?.setVisible(showHotspot, false);
      cpuLoadSeries?.setVisible(showLoad, false);
      gpuLoadSeries?.setVisible(showLoad, false);
    } else {
      const fpsVals: number[] = [];
      if (showFps) for (const s of visibleSamples) fpsVals.push(s.fps ?? 0);
      if (showLow1) for (const s of visibleSamples) fpsVals.push(s.fpsLow1 ?? 0);
      if (showLow01) for (const s of visibleSamples) fpsVals.push(s.fpsLow01 ?? (s.fpsLow1 ? s.fpsLow1 * 0.84 : 0));
      if (showHzLimit) fpsVals.push(effectiveFpsTarget);
      const maxFps = Math.max(60, Math.ceil((fpsVals.length ? Math.max(...fpsVals) + 12 : effectiveFpsTarget) / 20) * 20);

      const ftVals = visibleSamples.map((s) => s.frametimeMs ?? 0).filter((v) => v > 0);
      const maxFt = Math.max(20, Math.ceil((ftVals.length ? Math.max(...ftVals, ftCritMs) + 4 : Math.max(33, ftCritMs)) / 10) * 10);

      const yAxisFps = chart.yAxis[0];
      if (yAxisFps) {
        const curFps = visibleSamples.length ? (visibleSamples[visibleSamples.length - 1].fps ?? 0) : 0;
        const targetAlertCol =
          fpsBelowTargetAlert && curFps > 0 && effectiveFpsTarget > 0 && curFps < effectiveFpsTarget
            ? curFps / effectiveFpsTarget < 0.75
              ? theme.barCrit
              : theme.barWarn
            : theme.barGood;
        const plotLines: Highcharts.YAxisPlotLinesOptions[] = showHzLimit
          ? [
              {
                id: 'hz-limit',
                value: effectiveFpsTarget,
                color: hexToRgba(targetAlertCol, 0.65),
                dashStyle: 'Dash',
                width: 1.2,
                zIndex: 3,
                label: {
                  text: `FPS-Ziel ${effectiveFpsTarget}`,
                  align: 'left',
                  x: 8,
                  y: -5,
                  style: { color: targetAlertCol, fontSize: '10px', fontWeight: '600' },
                },
              },
            ]
          : [];
        yAxisFps.update({ min: 0, max: maxFps, plotLines }, false);
      }

      const yAxisFt = chart.yAxis[1];
      if (yAxisFt) {
        const ftPlotLines: Highcharts.YAxisPlotLinesOptions[] =
          showHzLimit && showFrametime
            ? [
                {
                  id: 'ft-warn',
                  value: ftWarnMs,
                  color: hexToRgba(theme.barWarn, 0.5),
                  dashStyle: 'ShortDash',
                  width: 1,
                  zIndex: 2,
                },
                {
                  id: 'ft-crit',
                  value: ftCritMs,
                  color: hexToRgba(theme.barCrit, 0.5),
                  dashStyle: 'ShortDash',
                  width: 1,
                  zIndex: 2,
                },
              ]
            : [];
        yAxisFt.update({ min: 0, max: maxFt, plotLines: ftPlotLines }, false);
      }

      const fpsSeries = chart.get('fps-val') as Highcharts.Series | undefined;
      const lowSeries = chart.get('fps-low1') as Highcharts.Series | undefined;
      const low01Series = chart.get('fps-low01') as Highcharts.Series | undefined;
      const ftSeries = chart.get('frametime-ms') as Highcharts.Series | undefined;
      const stutterSeries = chart.get('stutter-markers') as Highcharts.Series | undefined;

      const smoothedFps = smoothSeries(visibleSamples.map((s) => s.fps ?? 0), graphSmoothing);
      const smoothedLow = smoothSeries(visibleSamples.map((s) => s.fpsLow1 ?? 0), graphSmoothing);
      const smoothedLow01 = smoothSeries(
        visibleSamples.map((s) => s.fpsLow01 ?? (s.fpsLow1 && s.fpsLow1 > 0 ? s.fpsLow1 * 0.84 : 0)),
        graphSmoothing
      );
      const smoothedFt = smoothSeries(visibleSamples.map((s) => s.frametimeMs ?? 0), graphSmoothing);
      const stuttersData = visibleSamples
        .filter((s) => (s.frametimeMs ?? 0) >= ftCritMs)
        .map((s) => [s.ts, Number((s.frametimeMs ?? 0).toFixed(2))]);

      fpsSeries?.setData(visibleSamples.map((s, i) => [s.ts, Number(smoothedFps[i].toFixed(1))]), false, false, false);
      lowSeries?.setData(visibleSamples.map((s, i) => [s.ts, Number(smoothedLow[i].toFixed(1))]), false, false, false);
      low01Series?.setData(visibleSamples.map((s, i) => [s.ts, Number(smoothedLow01[i].toFixed(1))]), false, false, false);
      ftSeries?.setData(visibleSamples.map((s, i) => [s.ts, Number(smoothedFt[i].toFixed(2))]), false, false, false);
      stutterSeries?.setData(stuttersData, false, false, false);

      fpsSeries?.setVisible(showFps, false);
      lowSeries?.setVisible(showLow1, false);
      low01Series?.setVisible(showLow01, false);
      ftSeries?.setVisible(showFrametime, false);
      stutterSeries?.setVisible(showStutters && showFrametime, false);
    }

    chart.redraw(false);
  }, [
    tab,
    visibleSamples,
    showCpu,
    showGpu,
    showHotspot,
    showLoad,
    showThresholds,
    showFps,
    showLow1,
    showLow01,
    showFrametime,
    showStutters,
    showHzLimit,
    config.tempWarnC,
    config.tempCritC,
    effectiveFpsTarget,
    ftWarnMs,
    ftCritMs,
    graphSmoothing,
    fpsBelowTargetAlert,
    theme.barGood,
    theme.barWarn,
    theme.barCrit,
  ]);

  const cpuStatus = getTempStatus(tempStats.cpu.current, config.tempWarnC, config.tempCritC, theme.barGood, theme.barWarn, theme.barCrit);
  const gpuStatus = getTempStatus(tempStats.gpu.current, config.tempWarnC, config.tempCritC, theme.barGood, theme.barWarn, theme.barCrit);
  const fpsBelowLevel: 'none' | 'warn' | 'crit' =
    !fpsBelowTargetAlert || fpsStats.fps.current <= 0 || effectiveFpsTarget <= 0 || fpsStats.fps.current >= effectiveFpsTarget
      ? 'none'
      : fpsStats.fps.current / effectiveFpsTarget < 0.75
      ? 'crit'
      : 'warn';
  const fpsBelowColor =
    fpsBelowLevel === 'crit' ? theme.barCrit : fpsBelowLevel === 'warn' ? theme.barWarn : theme.textPrimary;
  const fpsStatus =
    fpsBelowLevel !== 'none'
      ? { label: 'Unter Ziel', color: fpsBelowColor }
      : getFpsStatus(fpsStats.fps.current, fpsStats.low1.current, theme.barGood, theme.barWarn, theme.barCrit);

  const panelOpacity = Math.max(0.2, Math.min(1, (config.windowOpacity ?? 100) / 100));
  const bgAlpha = Math.max(0, Math.min(1, (config.bgOpacity ?? 100) / 100));
  const useBlur = config.bgBlur !== false;
  const showCheckerboard = panelOpacity < 0.999 || bgAlpha < 0.999;

  return (
    <div
      className="w-full h-full rounded-xl overflow-hidden"
      style={
        showCheckerboard
          ? {
              backgroundImage:
                'linear-gradient(45deg, rgba(148,163,184,0.16) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.16) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.16) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.16) 75%)',
              backgroundSize: '20px 20px',
              backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0',
              backgroundColor: '#0c1018',
            }
          : undefined
      }
    >
      <div
        className="w-full h-full flex flex-col overflow-hidden rounded-xl border"
        style={{
          backgroundColor: hexToRgba(theme.background, bgAlpha),
          borderColor: theme.cardBorder,
          color: theme.textPrimary,
          opacity: panelOpacity,
          backdropFilter: useBlur && bgAlpha < 0.999 && bgAlpha > 0.05 ? 'blur(16px)' : undefined,
        }}
      >
        {/* Header & Controls */}
        <div
          className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 border-b shrink-0"
          style={{
            backgroundColor: hexToRgba(theme.cardBg, bgAlpha),
            borderColor: theme.cardBorder,
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 hover:bg-white/5"
              style={{ borderColor: theme.cardBorder, color: theme.textPrimary }}
            >
              <ArrowLeft size={13} />
              Live-Panel
            </button>

            <div
              className="flex items-center gap-0.5 p-0.5 rounded-md border shrink-0"
              style={{ backgroundColor: hexToRgba(theme.background, Math.max(0.45, bgAlpha)), borderColor: theme.cardBorder }}
            >
              {(
                [
                  { id: 'temps', label: 'Temperaturen' },
                  { id: 'fps', label: 'FPS & Frametime' },
                ] as { id: HistoryTab; label: string }[]
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className="px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: active ? hexToRgba(theme.gaugeAccent, 0.2) : 'transparent',
                      color: active ? theme.textPrimary : theme.textMuted,
                    }}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="hidden xl:flex items-center gap-1.5 text-[11px] truncate" style={{ color: theme.textMuted }}>
              <span className="font-mono tabular-nums">{visibleSamples.length} Messpunkte</span>
              {!isLive && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Statisch</span>
                </>
              )}
              {isPaused && (
                <>
                  <span aria-hidden="true">·</span>
                  <span style={{ color: theme.barWarn }}>Pausiert</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Range segmented control */}
            <div
              className="flex items-center gap-0.5 p-0.5 rounded-md border"
              style={{ backgroundColor: hexToRgba(theme.background, Math.max(0.45, bgAlpha)), borderColor: theme.cardBorder }}
            >
              {(
                [
                  { id: '60', label: '1 Min' },
                  { id: '180', label: '3 Min' },
                  { id: '300', label: '5 Min' },
                  { id: 'all', label: 'Alle' },
                ] as { id: RangeKey; label: string }[]
              ).map((opt) => {
                const active = range === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRange(opt.id)}
                    className="px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: active ? hexToRgba(theme.gaugeAccent, 0.18) : 'transparent',
                      color: active ? theme.textPrimary : theme.textMuted,
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleTogglePause}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 hover:bg-white/5"
              style={{
                borderColor: isPaused ? hexToRgba(theme.barWarn, 0.55) : theme.cardBorder,
                color: isPaused ? theme.barWarn : theme.textPrimary,
              }}
            >
              {isPaused ? <Play size={12} /> : <Pause size={12} />}
              {isPaused ? 'Fortsetzen' : 'Pause'}
            </button>

            {zoomBounds && (
              <button
                type="button"
                onClick={() => setZoomBounds(null)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 hover:bg-white/5"
                style={{ borderColor: hexToRgba(theme.gaugeAccent, 0.55), color: theme.gaugeAccent }}
                title="Zoom-Auswahl zurücksetzen"
              >
                <RotateCcw size={12} />
                Zoom Reset
              </button>
            )}

            {tab === 'fps' && (
              <button
                type="button"
                onClick={handleSaveSession}
                disabled={!fpsStats.hasActiveFps || visibleSamples.length < 2}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 hover:bg-white/5 disabled:opacity-40"
                style={{ borderColor: theme.cardBorder, color: theme.textPrimary }}
                title="Aktuellen Ausschnitt als Vergleichs-Session speichern"
              >
                <Save size={12} />
                Merken
              </button>
            )}

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={visibleSamples.length === 0}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 hover:bg-white/5 disabled:opacity-40"
              style={{ borderColor: theme.cardBorder, color: theme.textPrimary }}
            >
              <Download size={12} />
              CSV
            </button>

            <button
              type="button"
              onClick={handleClear}
              disabled={samples.length === 0}
              className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 hover:bg-white/5 disabled:opacity-40"
              style={{ borderColor: theme.cardBorder, color: theme.textMuted }}
              title="Verlauf leeren"
            >
              <Trash2 size={12} />
              Leeren
            </button>
          </div>
        </div>

        {/* KPI Summary Strip */}
        {tab === 'temps' ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 border-b shrink-0" style={{ borderColor: theme.cardBorder }}>
            <div className="px-5 py-3 border-r border-b lg:border-b-0" style={{ borderColor: theme.cardBorder }}>
              <div className="flex items-center justify-between gap-2 text-xs" style={{ color: theme.textMuted }}>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-0.5 rounded-full" style={{ backgroundColor: theme.gaugeAccent }} />
                  CPU-Temperatur
                </span>
                <span className="font-medium" style={{ color: cpuStatus.color }}>
                  {visibleSamples.length > 0 ? cpuStatus.label : '—'}
                </span>
              </div>
              <div className="mt-1 flex items-baseline gap-3 font-mono tabular-nums">
                <span className="text-2xl font-semibold" style={{ color: theme.textPrimary }}>
                  {visibleSamples.length > 0 ? `${tempStats.cpu.current.toFixed(1)}°C` : '—'}
                </span>
                {visibleSamples.length > 0 && (
                  <span className="text-[11px]" style={{ color: theme.textMuted }}>
                    {Math.round(tempStats.cpu.min)} / Ø {Math.round(tempStats.cpu.avg)} / {Math.round(tempStats.cpu.max)}°C
                  </span>
                )}
              </div>
            </div>

            <div className="px-5 py-3 lg:border-r border-b lg:border-b-0" style={{ borderColor: theme.cardBorder }}>
              <div className="flex items-center justify-between gap-2 text-xs" style={{ color: theme.textMuted }}>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-0.5 rounded-full" style={{ backgroundColor: theme.fpsColor }} />
                  GPU-Temperatur
                </span>
                <span className="font-medium" style={{ color: gpuStatus.color }}>
                  {visibleSamples.length > 0 ? gpuStatus.label : '—'}
                </span>
              </div>
              <div className="mt-1 flex items-baseline gap-3 font-mono tabular-nums">
                <span className="text-2xl font-semibold" style={{ color: theme.textPrimary }}>
                  {visibleSamples.length > 0 ? `${tempStats.gpu.current.toFixed(1)}°C` : '—'}
                </span>
                {visibleSamples.length > 0 && (
                  <span className="text-[11px]" style={{ color: theme.textMuted }}>
                    {Math.round(tempStats.gpu.min)} / Ø {Math.round(tempStats.gpu.avg)} / {Math.round(tempStats.gpu.max)}°C
                  </span>
                )}
              </div>
            </div>

            <div className="px-5 py-3 border-r" style={{ borderColor: theme.cardBorder }}>
              <div className="flex items-center justify-between gap-2 text-xs" style={{ color: theme.textMuted }}>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-0 border-t border-dashed" style={{ borderColor: theme.barWarn }} />
                  GPU-Hotspot
                </span>
                <span className="font-mono tabular-nums">
                  {visibleSamples.length > 0 ? `Delta +${tempStats.delta.toFixed(0)}°C` : '—'}
                </span>
              </div>
              <div className="mt-1 flex items-baseline gap-3 font-mono tabular-nums">
                <span className="text-2xl font-semibold" style={{ color: theme.textPrimary }}>
                  {visibleSamples.length > 0 ? `${tempStats.hotspot.current.toFixed(1)}°C` : '—'}
                </span>
                {visibleSamples.length > 0 && (
                  <span className="text-[11px]" style={{ color: theme.textMuted }}>
                    Peak {Math.round(tempStats.hotspot.max)}°C
                  </span>
                )}
              </div>
            </div>

            <div className="px-5 py-3">
              <div className="flex items-center justify-between gap-2 text-xs" style={{ color: theme.textMuted }}>
                <span>Reserve bis {config.tempCritC}°C</span>
                <span className="font-mono tabular-nums">Warn. {config.tempWarnC}°C</span>
              </div>
              <div className="mt-1 flex items-baseline gap-4 font-mono tabular-nums">
                <span className="text-2xl font-semibold" style={{ color: tempStats.cpuHeadroom <= 5 || tempStats.gpuHeadroom <= 5 ? theme.barCrit : theme.textPrimary }}>
                  {visibleSamples.length > 0 ? `+${Math.round(Math.min(tempStats.cpuHeadroom, tempStats.gpuHeadroom))}°C` : '—'}
                </span>
                {visibleSamples.length > 0 && (
                  <span className="text-[11px]" style={{ color: theme.textMuted }}>
                    CPU {tempStats.cpuHeadroom >= 0 ? '+' : ''}{Math.round(tempStats.cpuHeadroom)} · GPU {tempStats.gpuHeadroom >= 0 ? '+' : ''}{Math.round(tempStats.gpuHeadroom)}
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 border-b shrink-0" style={{ borderColor: theme.cardBorder }}>
            <div className="px-5 py-3 border-r border-b lg:border-b-0" style={{ borderColor: theme.cardBorder }}>
              <div className="flex items-center justify-between gap-2 text-xs" style={{ color: theme.textMuted }}>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-0.5 rounded-full" style={{ backgroundColor: theme.fpsColor }} />
                  Aktuelle FPS
                </span>
                <span className="font-medium" style={{ color: fpsStatus.color }}>
                  {visibleSamples.length > 0 ? fpsStatus.label : '—'}
                </span>
              </div>
              <div className="mt-1 flex items-baseline gap-3 font-mono tabular-nums">
                <span className="text-2xl font-semibold" style={{ color: fpsBelowColor }}>
                  {visibleSamples.length > 0 ? `${Math.round(fpsStats.fps.current)}` : '—'}
                </span>
                {fpsStats.hasActiveFps && (
                  <span className="text-[11px]" style={{ color: theme.textMuted }}>
                    {Math.round(fpsStats.fps.min)} / Ø {Math.round(fpsStats.fps.avg)} / {Math.round(fpsStats.fps.max)}
                  </span>
                )}
              </div>
            </div>

            <div className="px-5 py-3 lg:border-r border-b lg:border-b-0" style={{ borderColor: theme.cardBorder }}>
              <div className="flex items-center justify-between gap-2 text-xs" style={{ color: theme.textMuted }}>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-0 border-t border-dashed" style={{ borderColor: theme.barWarn }} />
                  1%-Low
                </span>
                <span className="font-mono tabular-nums">
                  {fpsStats.hasActiveFps && fpsStats.fps.current > 0
                    ? `Delta -${Math.max(0, Math.round(fpsStats.fps.current - fpsStats.low1.current))}`
                    : '—'}
                </span>
              </div>
              <div className="mt-1 flex items-baseline gap-3 font-mono tabular-nums">
                <span className="text-2xl font-semibold" style={{ color: theme.textPrimary }}>
                  {visibleSamples.length > 0 && fpsStats.hasActiveFps ? `${Math.round(fpsStats.low1.current)}` : '—'}
                </span>
                {fpsStats.hasActiveFps && (
                  <span className="text-[11px]" style={{ color: theme.textMuted }}>
                    Min {Math.round(fpsStats.low1.min)} FPS
                  </span>
                )}
              </div>
            </div>

            <div className="px-5 py-3 border-r" style={{ borderColor: theme.cardBorder }}>
              <div className="flex items-center justify-between gap-2 text-xs" style={{ color: theme.textMuted }}>
                <span className="flex items-center gap-1.5">
                  <span className="inline-block w-2.5 h-0.5 rounded-full" style={{ backgroundColor: theme.gaugeAccent }} />
                  Frametime
                </span>
                <span className="font-mono tabular-nums">ms</span>
              </div>
              <div className="mt-1 flex items-baseline gap-3 font-mono tabular-nums">
                <span
                  className="text-2xl font-semibold"
                  style={{
                    color:
                      fpsStats.ft.current >= ftCritMs
                        ? theme.barCrit
                        : fpsStats.ft.current >= ftWarnMs
                        ? theme.barWarn
                        : theme.textPrimary,
                  }}
                >
                  {visibleSamples.length > 0 && fpsStats.ft.current > 0 ? `${fpsStats.ft.current.toFixed(1)}` : '—'}
                </span>
                {fpsStats.ft.max > 0 && (
                  <span className="text-[11px]" style={{ color: theme.textMuted }}>
                    Ø {fpsStats.ft.avg.toFixed(1)} · Peak {fpsStats.ft.max.toFixed(1)} ms
                  </span>
                )}
              </div>
            </div>

            <div className="px-5 py-3">
              <div className="flex items-center justify-between gap-2 text-xs" style={{ color: theme.textMuted }}>
                <span>FPS-Ziel</span>
                <span className="font-mono tabular-nums">{effectiveFpsTarget} FPS</span>
              </div>
              <div className="mt-1 flex items-baseline gap-3 font-mono tabular-nums">
                <span className="text-2xl font-semibold" style={{ color: fpsBelowColor }}>
                  {visibleSamples.length > 0 && fpsStats.hasActiveFps ? `${Math.round(fpsStats.hzPct)}%` : '—'}
                </span>
                {fpsStats.hasActiveFps && (
                  <span className="text-[11px]" style={{ color: fpsBelowLevel !== 'none' ? fpsBelowColor : theme.textMuted }}>
                    {Math.round(fpsStats.fps.current)} / {effectiveFpsTarget} FPS
                    {fpsBelowLevel !== 'none' ? ` (−${Math.max(1, Math.round(effectiveFpsTarget - fpsStats.fps.current))})` : ''}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Series Filter Row */}
        <div
          className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 border-b shrink-0"
          style={{ borderColor: theme.cardBorder }}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {(tab === 'temps'
              ? [
                  { label: 'CPU', active: showCpu, color: theme.gaugeAccent, toggle: () => setShowCpu((v) => !v) },
                  { label: 'GPU', active: showGpu, color: theme.fpsColor, toggle: () => setShowGpu((v) => !v) },
                  { label: 'Hotspot', active: showHotspot, color: theme.barWarn, toggle: () => setShowHotspot((v) => !v) },
                  { label: 'Last %', active: showLoad, color: theme.textMuted, toggle: () => setShowLoad((v) => !v) },
                  { label: 'Limits', active: showThresholds, color: theme.barCrit, toggle: () => setShowThresholds((v) => !v) },
                ]
              : [
                  { label: 'FPS', active: showFps, color: theme.fpsColor, toggle: () => setShowFps((v) => !v) },
                  { label: '1%-Low', active: showLow1, color: theme.barWarn, toggle: () => setShowLow1((v) => !v) },
                  { label: '0.1%-Low', active: showLow01, color: theme.barCrit, toggle: () => setShowLow01((v) => !v) },
                  { label: 'Frametime ms', active: showFrametime, color: theme.gaugeAccent, toggle: () => setShowFrametime((v) => !v) },
                  { label: `Ruckler (${fpsStats.stutters})`, active: showStutters, color: theme.barCrit, toggle: () => setShowStutters((v) => !v) },
                  { label: 'Ziel-Hz', active: showHzLimit, color: theme.barGood, toggle: () => setShowHzLimit((v) => !v) },
                ]
            ).map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.toggle}
                className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0"
                style={{
                  backgroundColor: item.active ? hexToRgba(item.color, 0.14) : 'transparent',
                  borderColor: item.active ? hexToRgba(item.color, 0.48) : theme.cardBorder,
                  color: item.active ? theme.textPrimary : theme.textMuted,
                }}
              >
                <span
                  className="inline-block w-2 h-2 rounded-sm"
                  style={{ backgroundColor: item.active ? item.color : hexToRgba(theme.textMuted, 0.35) }}
                />
                {item.label}
              </button>
            ))}
          </div>

          <span className="text-[11px] font-mono tabular-nums whitespace-nowrap" style={{ color: theme.textMuted }}>
            {zoomBounds ? 'Auswahl aktiv · ' : 'Ziehen zum Zoomen · '}
            Intervall {config.refreshMs} ms · Fenster {range === 'all' ? 'Gesamt' : `${Number(range) / 60} Min`}
          </span>
        </div>

        {/* Saved FPS Session Compare Strip */}
        {tab === 'fps' && savedSessions.length > 0 && (
          <div
            className="px-5 py-2 flex flex-wrap items-center justify-between gap-3 border-b shrink-0 text-[11px]"
            style={{ borderColor: theme.cardBorder, backgroundColor: hexToRgba(theme.cardBg, Math.max(0.45, bgAlpha * 0.85)) }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-zinc-400 shrink-0">Vergleich:</span>
              <select
                value={compareSessionId}
                onChange={(e) => setCompareSessionId(e.target.value)}
                className="px-2 py-1 rounded border text-[11px] bg-zinc-950 text-zinc-100 border-zinc-700 outline-none"
              >
                <option value="">— keine Session —</option>
                {savedSessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({Math.round(s.avgFps)} FPS Ø)
                  </option>
                ))}
              </select>
              {compareSession && (
                <button
                  type="button"
                  onClick={() => handleDeleteSession(compareSession.id)}
                  className="p-1 rounded hover:bg-white/10 text-zinc-500 hover:text-zinc-200 transition-colors"
                  title="Session löschen"
                >
                  <X size={12} />
                </button>
              )}
            </div>
            {compareSession && fpsStats.hasActiveFps && (() => {
              const dFps = fpsStats.fps.avg - compareSession.avgFps;
              const dLow = fpsStats.low1.avg - compareSession.low1;
              const dFt = fpsStats.ft.avg - compareSession.avgFt;
              const dSt = fpsStats.stutters - compareSession.stutters;
              return (
                <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                  <span>
                    <span className="text-zinc-500">Ø FPS </span>
                    <span style={{ color: dFps >= 0 ? theme.barGood : theme.barCrit }}>
                      {Math.round(fpsStats.fps.avg)} vs {Math.round(compareSession.avgFps)} ({dFps >= 0 ? '+' : ''}{Math.round(dFps)})
                    </span>
                  </span>
                  <span>
                    <span className="text-zinc-500">1% </span>
                    <span style={{ color: dLow >= 0 ? theme.barGood : theme.barCrit }}>
                      {Math.round(fpsStats.low1.avg)} vs {Math.round(compareSession.low1)} ({dLow >= 0 ? '+' : ''}{Math.round(dLow)})
                    </span>
                  </span>
                  <span>
                    <span className="text-zinc-500">Ø FT </span>
                    <span style={{ color: dFt <= 0 ? theme.barGood : theme.barCrit }}>
                      {fpsStats.ft.avg.toFixed(1)} vs {compareSession.avgFt.toFixed(1)} ms
                    </span>
                  </span>
                  <span>
                    <span className="text-zinc-500">Ruckler </span>
                    <span style={{ color: dSt <= 0 ? theme.barGood : theme.barCrit }}>
                      {fpsStats.stutters} vs {compareSession.stutters}
                    </span>
                  </span>
                </div>
              );
            })()}
          </div>
        )}

        {/* Main Chart Viewport + Peaks / Drops Table */}
        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto">
          <div className="relative flex-1 min-h-[260px] px-2 pt-2">
            <div
              ref={chartContainerRef}
              className={`w-full h-full min-h-[250px] ${visibleSamples.length === 0 ? 'invisible pointer-events-none' : ''}`}
            />
            {visibleSamples.length === 0 && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center px-6">
                <div className="text-sm font-medium" style={{ color: theme.textPrimary }}>
                  Keine Messdaten im aktuellen Zeitraum
                </div>
                <div className="text-xs" style={{ color: theme.textMuted }}>
                  {isLive
                    ? 'Neue Messpunkte werden automatisch aufgezeichnet, sobald der Live-Modus läuft.'
                    : 'Wechsle im Seitenpanel auf „Live“, um fortlaufend Daten aufzuzeichnen.'}
                </div>
              </div>
            )}
          </div>

          {/* Summary Table */}
          <div className="border-t shrink-0" style={{ borderColor: theme.cardBorder }}>
            <div
              className="px-5 py-2 flex items-center justify-between text-xs font-medium border-b"
              style={{ backgroundColor: hexToRgba(theme.cardBg, bgAlpha), borderColor: theme.cardBorder, color: theme.textMuted }}
            >
              <span>{tab === 'temps' ? 'Höchstwerte im Zeitfenster' : 'Stärkste FPS-Einbrüche im Zeitfenster'}</span>
              <span className="font-mono tabular-nums">
                {tab === 'temps' ? recentTempPeaks.length : recentFpsDrops.length} Einträge
              </span>
            </div>

            {tab === 'temps' ? (
              recentTempPeaks.length === 0 ? (
                <div className="px-5 py-4 text-xs" style={{ color: theme.textMuted }}>
                  Noch keine Spitzenwerte vorhanden.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b text-left" style={{ borderColor: theme.cardBorder, color: theme.textMuted }}>
                        <th className="py-2 px-5 font-medium">Zeit</th>
                        <th className="py-2 px-3 font-medium">Sensor</th>
                        <th className="py-2 px-3 font-medium text-right">Temperatur</th>
                        <th className="py-2 px-3 font-medium text-right">Hotspot</th>
                        <th className="py-2 px-3 font-medium text-right">Last</th>
                        <th className="py-2 px-5 font-medium text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentTempPeaks.map((row, idx) => {
                        const st = getTempStatus(row.tempC, config.tempWarnC, config.tempCritC, theme.barGood, theme.barWarn, theme.barCrit);
                        return (
                          <tr
                            key={`${row.ts}-${idx}`}
                            className="h-9 border-b last:border-b-0 hover:bg-white/[0.03] transition-colors font-mono tabular-nums"
                            style={{ borderColor: hexToRgba(theme.cardBorder, 0.7) }}
                          >
                            <td className="px-5 whitespace-nowrap" style={{ color: theme.textMuted }}>
                              {formatClockTime(row.ts)}
                            </td>
                            <td className="px-3 font-sans font-medium" style={{ color: theme.textPrimary }}>
                              {row.source}
                            </td>
                            <td className="px-3 text-right font-semibold" style={{ color: theme.textPrimary }}>
                              {row.tempC.toFixed(1)}°C
                            </td>
                            <td className="px-3 text-right" style={{ color: theme.textMuted }}>
                              {row.hotspotC !== null ? `${row.hotspotC.toFixed(1)}°C` : '—'}
                            </td>
                            <td className="px-3 text-right" style={{ color: theme.textMuted }}>
                              {Math.round(row.load)}%
                            </td>
                            <td className="px-5 text-right font-sans font-medium" style={{ color: st.color }}>
                              {st.label}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )
            ) : recentFpsDrops.length === 0 ? (
              <div className="px-5 py-4 text-xs" style={{ color: theme.textMuted }}>
                Keine aktiven FPS-Werte im Zeitfenster vorhanden.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-left" style={{ borderColor: theme.cardBorder, color: theme.textMuted }}>
                      <th className="py-2 px-5 font-medium">Zeit</th>
                      <th className="py-2 px-3 font-medium text-right">FPS</th>
                      <th className="py-2 px-3 font-medium text-right">1%-Low</th>
                      <th className="py-2 px-3 font-medium text-right">Frametime</th>
                      <th className="py-2 px-3 font-medium text-right">GPU-Last</th>
                      <th className="py-2 px-5 font-medium text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentFpsDrops.map((row, idx) => {
                      const st = getFpsStatus(row.fps, row.low1, theme.barGood, theme.barWarn, theme.barCrit);
                      return (
                        <tr
                          key={`${row.ts}-${idx}`}
                          className="h-9 border-b last:border-b-0 hover:bg-white/[0.03] transition-colors font-mono tabular-nums"
                          style={{ borderColor: hexToRgba(theme.cardBorder, 0.7) }}
                        >
                          <td className="px-5 whitespace-nowrap" style={{ color: theme.textMuted }}>
                            {formatClockTime(row.ts)}
                          </td>
                          <td className="px-3 text-right font-semibold" style={{ color: theme.textPrimary }}>
                            {Math.round(row.fps)} FPS
                          </td>
                          <td className="px-3 text-right" style={{ color: theme.textMuted }}>
                            {Math.round(row.low1)} FPS
                          </td>
                          <td className="px-3 text-right" style={{ color: theme.textMuted }}>
                            {row.frametimeMs.toFixed(1)} ms
                          </td>
                          <td className="px-3 text-right" style={{ color: theme.textMuted }}>
                            {Math.round(row.gpuLoad)}%
                          </td>
                          <td className="px-5 text-right font-sans font-medium" style={{ color: st.color }}>
                            {st.label}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
