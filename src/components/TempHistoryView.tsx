import { useEffect, useMemo, useRef, useState } from 'react';
import Highcharts from 'highcharts';
import { ArrowLeft, Download, Pause, Play, Trash2 } from 'lucide-react';
import type { MonitorConfig, TempHistorySample } from '../types/monitor';

type RangeKey = '60' | '180' | '300' | 'all';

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

export function TempHistoryView({ config, samples, isLive, onBack, onClear }: TempHistoryViewProps) {
  const { theme } = config;
  const [range, setRange] = useState<RangeKey>('180');
  const [showCpu, setShowCpu] = useState(true);
  const [showGpu, setShowGpu] = useState(true);
  const [showHotspot, setShowHotspot] = useState(true);
  const [showLoad, setShowLoad] = useState(false);
  const [showThresholds, setShowThresholds] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [frozenSamples, setFrozenSamples] = useState<TempHistorySample[] | null>(null);

  const chartContainerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<Highcharts.Chart | null>(null);

  const activeSamples = isPaused && frozenSamples ? frozenSamples : samples;

  const visibleSamples = useMemo(() => {
    if (range === 'all' || activeSamples.length === 0) return activeSamples;
    const cutoffSec = Number(range);
    const latestTs = activeSamples[activeSamples.length - 1].ts;
    const cutoffTs = latestTs - cutoffSec * 1000;
    const filtered = activeSamples.filter((s) => s.ts >= cutoffTs);
    return filtered.length >= 2 ? filtered : activeSamples.slice(-Math.min(activeSamples.length, 30));
  }, [activeSamples, range]);

  const stats = useMemo(() => {
    const cpu = computeStats(visibleSamples.map((s) => s.cpuTempC));
    const gpu = computeStats(visibleSamples.map((s) => s.gpuTempC));
    const hotspot = computeStats(visibleSamples.map((s) => s.gpuHotspotC));
    const delta = gpu.current > 0 ? Math.max(0, hotspot.current - gpu.current) : 0;
    const cpuHeadroom = config.tempCritC - cpu.current;
    const gpuHeadroom = config.tempCritC - gpu.current;
    return { cpu, gpu, hotspot, delta, cpuHeadroom, gpuHeadroom };
  }, [visibleSamples, config.tempCritC]);

  const recentPeaks = useMemo(() => {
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

    // Deduplicate entries within 3 seconds of a stronger peak
    const picked: typeof sorted = [];
    for (const item of sorted) {
      if (picked.length >= 6) break;
      if (picked.every((p) => Math.abs(p.ts - item.ts) >= 3000)) {
        picked.push(item);
      }
    }
    return picked.sort((a, b) => b.ts - a.ts);
  }, [visibleSamples, config.tempWarnC]);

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
    const header = 'timestamp,cpu_temp_c,gpu_temp_c,gpu_hotspot_c,cpu_load_pct,gpu_load_pct';
    const body = visibleSamples.map((s) =>
      `${new Date(s.ts).toISOString()},${s.cpuTempC.toFixed(1)},${s.gpuTempC.toFixed(1)},${s.gpuHotspotC.toFixed(1)},${s.cpuLoad.toFixed(1)},${s.gpuLoad.toFixed(1)}`
    );
    const csv = [header, ...body].join('\n');
    const now = new Date();
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const fname = `temperature_history_${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}_${pad2(now.getHours())}${pad2(now.getMinutes())}.csv`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fname;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Initialize Highcharts instance
  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;

    const chart = Highcharts.chart(el, {
      chart: {
        type: 'areaspline',
        backgroundColor: 'transparent',
        margin: [24, showLoad ? 52 : 20, 34, 48],
        spacing: [0, 0, 0, 0],
        animation: false,
        style: { fontFamily: '"JetBrains Mono", ui-monospace, monospace' },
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
      yAxis: [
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
      series: [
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
  }, [theme.gaugeAccent, theme.fpsColor, theme.barWarn, theme.cardBorder, theme.textPrimary, theme.textMuted, showLoad]);

  // Update series data, visibility & thresholds without recreating the chart
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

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

    chart.redraw(false);
  }, [
    visibleSamples,
    showCpu,
    showGpu,
    showHotspot,
    showLoad,
    showThresholds,
    config.tempWarnC,
    config.tempCritC,
    theme.barWarn,
    theme.barCrit,
  ]);

  const cpuStatus = getTempStatus(stats.cpu.current, config.tempWarnC, config.tempCritC, theme.barGood, theme.barWarn, theme.barCrit);
  const gpuStatus = getTempStatus(stats.gpu.current, config.tempWarnC, config.tempCritC, theme.barGood, theme.barWarn, theme.barCrit);

  const panelOpacity = Math.max(0.2, Math.min(1, (config.windowOpacity ?? 100) / 100));
  const bgAlpha = Math.max(0, Math.min(1, (config.bgOpacity ?? 100) / 100));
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
        }}
      >
        {/* Header & Controls */}
        <div
          className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 border-b shrink-0"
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
          <div className="min-w-0">
            <h2
              className="text-base font-semibold leading-tight truncate"
              style={{ fontFamily: '"Outfit", system-ui, sans-serif', color: theme.textPrimary }}
            >
              Temperaturverlauf
            </h2>
            <div className="text-[11px] flex items-center gap-1.5 truncate" style={{ color: theme.textMuted }}>
              <span>{config.cpuName}</span>
              <span aria-hidden="true">·</span>
              <span>{config.gpuName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{visibleSamples.length} Messpunkte</span>
              {!isLive && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Statisches Profil</span>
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
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Range segmented control */}
          <div
            className="flex items-center gap-0.5 p-0.5 rounded-md border"
            style={{ backgroundColor: theme.background, borderColor: theme.cardBorder }}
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

      {/* KPI Summary Strip (flat single-elevation hairline dividers, zero pill clutter) */}
      <div
        className="grid grid-cols-2 lg:grid-cols-4 border-b shrink-0"
        style={{ borderColor: theme.cardBorder }}
      >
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
              {visibleSamples.length > 0 ? `${stats.cpu.current.toFixed(1)}°C` : '—'}
            </span>
            {visibleSamples.length > 0 && (
              <span className="text-[11px]" style={{ color: theme.textMuted }}>
                {Math.round(stats.cpu.min)} / Ø {Math.round(stats.cpu.avg)} / {Math.round(stats.cpu.max)}°C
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
              {visibleSamples.length > 0 ? `${stats.gpu.current.toFixed(1)}°C` : '—'}
            </span>
            {visibleSamples.length > 0 && (
              <span className="text-[11px]" style={{ color: theme.textMuted }}>
                {Math.round(stats.gpu.min)} / Ø {Math.round(stats.gpu.avg)} / {Math.round(stats.gpu.max)}°C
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
              {visibleSamples.length > 0 ? `Delta +${stats.delta.toFixed(0)}°C` : '—'}
            </span>
          </div>
          <div className="mt-1 flex items-baseline gap-3 font-mono tabular-nums">
            <span className="text-2xl font-semibold" style={{ color: theme.textPrimary }}>
              {visibleSamples.length > 0 ? `${stats.hotspot.current.toFixed(1)}°C` : '—'}
            </span>
            {visibleSamples.length > 0 && (
              <span className="text-[11px]" style={{ color: theme.textMuted }}>
                Peak {Math.round(stats.hotspot.max)}°C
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
            <span className="text-2xl font-semibold" style={{ color: stats.cpuHeadroom <= 5 || stats.gpuHeadroom <= 5 ? theme.barCrit : theme.textPrimary }}>
              {visibleSamples.length > 0 ? `+${Math.round(Math.min(stats.cpuHeadroom, stats.gpuHeadroom))}°C` : '—'}
            </span>
            {visibleSamples.length > 0 && (
              <span className="text-[11px]" style={{ color: theme.textMuted }}>
                CPU {stats.cpuHeadroom >= 0 ? '+' : ''}{Math.round(stats.cpuHeadroom)} · GPU {stats.gpuHeadroom >= 0 ? '+' : ''}{Math.round(stats.gpuHeadroom)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Series Filter Row */}
      <div
        className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 border-b shrink-0"
        style={{ borderColor: theme.cardBorder }}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { label: 'CPU', active: showCpu, color: theme.gaugeAccent, toggle: () => setShowCpu((v) => !v) },
            { label: 'GPU', active: showGpu, color: theme.fpsColor, toggle: () => setShowGpu((v) => !v) },
            { label: 'Hotspot', active: showHotspot, color: theme.barWarn, toggle: () => setShowHotspot((v) => !v) },
            { label: 'Last %', active: showLoad, color: theme.textMuted, toggle: () => setShowLoad((v) => !v) },
            { label: 'Limits', active: showThresholds, color: theme.barCrit, toggle: () => setShowThresholds((v) => !v) },
          ].map((item) => (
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
          Intervall {config.refreshMs} ms · Fenster {range === 'all' ? 'Gesamt' : `${Number(range) / 60} Min`}
        </span>
      </div>

      {/* Main Chart Viewport + Peak Table */}
      <div className="flex-1 min-h-0 flex flex-col overflow-y-auto">
        <div className="relative flex-1 min-h-[260px] px-2 pt-2">
          <div
            ref={chartContainerRef}
            className={`w-full h-full min-h-[250px] ${visibleSamples.length === 0 ? 'invisible pointer-events-none' : ''}`}
          />
          {visibleSamples.length === 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-center px-6">
              <div className="text-sm font-medium" style={{ color: theme.textPrimary }}>
                Keine Temperaturdaten im aktuellen Zeitraum
              </div>
              <div className="text-xs" style={{ color: theme.textMuted }}>
                {isLive
                  ? 'Neue Messpunkte werden automatisch aufgezeichnet, sobald der Live-Modus läuft.'
                  : 'Wechsle im Seitenpanel auf „Live“, um fortlaufend Daten aufzuzeichnen.'}
              </div>
            </div>
          )}
        </div>

        {/* Recent Peaks Table */}
        <div className="border-t shrink-0" style={{ borderColor: theme.cardBorder }}>
          <div
            className="px-5 py-2 flex items-center justify-between text-xs font-medium border-b"
            style={{ backgroundColor: hexToRgba(theme.cardBg, bgAlpha), borderColor: theme.cardBorder, color: theme.textMuted }}
          >
            <span>Höchstwerte im Zeitfenster</span>
            <span className="font-mono tabular-nums">{recentPeaks.length} Einträge</span>
          </div>
          {recentPeaks.length === 0 ? (
            <div className="px-5 py-4 text-xs" style={{ color: theme.textMuted }}>
              Noch keine Spitzenwerte vorhanden.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr
                    className="border-b text-left"
                    style={{ borderColor: theme.cardBorder, color: theme.textMuted }}
                  >
                    <th className="py-2 px-5 font-medium">Zeit</th>
                    <th className="py-2 px-3 font-medium">Sensor</th>
                    <th className="py-2 px-3 font-medium text-right">Temperatur</th>
                    <th className="py-2 px-3 font-medium text-right">Hotspot</th>
                    <th className="py-2 px-3 font-medium text-right">Last</th>
                    <th className="py-2 px-5 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recentPeaks.map((row, idx) => {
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
          )}
        </div>
      </div>
      </div>
    </div>
  );
}
