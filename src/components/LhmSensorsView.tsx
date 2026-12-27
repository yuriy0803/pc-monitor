import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  Check,
  ClipboardPaste,
  Cpu,
  HardDrive,
  Pause,
  Play,
  RefreshCw,
  Search,
  Server,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  LhmConnectionStatus,
  LhmDataSource,
  LhmDeviceKind,
  LhmGroupKind,
  LhmParseResult,
  MonitorConfig,
} from '../types/monitor';
import { buildLhmEndpointUrl } from '../utils/lhmParser';

type DeviceFilter = 'all' | 'mapped' | LhmDeviceKind;
type GroupFilter = 'all' | LhmGroupKind;

interface LhmSensorsViewProps {
  config: MonitorConfig;
  onConfigChange: (next: MonitorConfig) => void;
  result: LhmParseResult | null;
  status: LhmConnectionStatus;
  error: string | null;
  source: LhmDataSource;
  lastUpdated: number | null;
  isPolling: boolean;
  applyToPreview: boolean;
  vramHistory?: number[];
  vramTotalMb?: number;
  onTogglePolling: () => void;
  onToggleApplyToPreview: () => void;
  onFetchNow: () => void;
  onLoadJsonText: (text: string, source: 'file' | 'paste') => { ok: boolean; error?: string };
  onClear: () => void;
  onBack: () => void;
}

const DEVICE_LABELS: Record<LhmDeviceKind, string> = {
  cpu: 'CPU',
  gpu: 'GPU',
  mb: 'Mainboard',
  hdd: 'Speicher',
  ram: 'RAM',
  other: 'Sonstige',
};

const GROUP_LABELS: Record<LhmGroupKind, string> = {
  temperatures: 'Temperaturen',
  clocks: 'Taktraten',
  voltages: 'Spannungen',
  load: 'Auslastung',
  powers: 'Leistungen',
  fans: 'Lüfter',
  data: 'Daten',
  controls: 'Steuerung',
  other: 'Sonstige',
};

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function formatClock(ts: number | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatSource(source: LhmDataSource): string {
  if (source === 'http') return 'HTTP Live';
  if (source === 'file') return 'data.json Datei';
  if (source === 'paste') return 'JSON-Import';
  return 'Keine Quelle';
}

export function LhmSensorsView({
  config,
  onConfigChange,
  result,
  status,
  error,
  source,
  lastUpdated,
  isPolling,
  applyToPreview,
  vramHistory,
  vramTotalMb,
  onTogglePolling,
  onToggleApplyToPreview,
  onFetchNow,
  onLoadJsonText,
  onClear,
  onBack,
}: LhmSensorsViewProps) {
  const { theme } = config;
  const [deviceFilter, setDeviceFilter] = useState<DeviceFilter>('all');
  const [groupFilter, setGroupFilter] = useState<GroupFilter>('all');
  const [search, setSearch] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteError, setPasteError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const lhmEnabled = config.lhmHttpEnabled !== false;
  const lhmHost = config.lhmHost ?? '127.0.0.1';
  const lhmPort = config.lhmPort ?? 8085;
  const endpointUrl = buildLhmEndpointUrl(lhmHost, lhmPort);

  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';

  const statusMeta = useMemo(() => {
    if (!lhmEnabled) {
      return { label: 'AUS (deaktiviert)', color: theme.textMuted };
    }
    if (status === 'connecting') {
      return { label: 'Verbinde...', color: theme.gaugeAccent };
    }
    if (result && result.foundAny) {
      return {
        label: result.diagSensorBridge,
        color: result.diagSensorBridge.includes('ohne V') ? theme.barWarn : theme.barGood,
      };
    }
    if (status === 'connected' && result) {
      return { label: 'Verbunden (keine Zuordnung)', color: theme.barWarn };
    }
    if (status === 'error') {
      return { label: 'Nicht erreichbar', color: theme.barCrit };
    }
    return { label: 'Bereit', color: theme.textMuted };
  }, [lhmEnabled, status, result, theme]);

  const filteredSensors = useMemo(() => {
    if (!result) return [];
    const q = search.trim().toLowerCase();
    return result.sensors.filter((s) => {
      if (deviceFilter === 'mapped' && !s.mappedTarget) return false;
      if (deviceFilter !== 'all' && deviceFilter !== 'mapped' && s.deviceKind !== deviceFilter) {
        return false;
      }
      if (groupFilter !== 'all' && s.group !== groupFilter) return false;
      if (!q) return true;
      return (
        s.text.toLowerCase().includes(q) ||
        s.deviceName.toLowerCase().includes(q) ||
        s.rawValue.toLowerCase().includes(q) ||
        (s.mappedTarget?.toLowerCase().includes(q) ?? false) ||
        GROUP_LABELS[s.group].toLowerCase().includes(q)
      );
    });
  }, [result, deviceFilter, groupFilter, search]);

  const mapped = result?.mappedTelemetry;

  const handleFileSelected = async (file: File | null) => {
    if (!file) return;
    setPasteError(null);
    try {
      const text = await file.text();
      const res = onLoadJsonText(text, 'file');
      if (!res.ok) {
        setPasteError(res.error ?? 'Fehler beim Einlesen der Datei.');
        setShowPasteBox(true);
      } else {
        setShowPasteBox(false);
      }
    } catch {
      setPasteError('Datei konnte nicht gelesen werden.');
      setShowPasteBox(true);
    }
  };

  const handleApplyPaste = () => {
    if (!pasteText.trim()) {
      setPasteError('Bitte füge zuerst den Inhalt von data.json ein.');
      return;
    }
    const res = onLoadJsonText(pasteText, 'paste');
    if (!res.ok) {
      setPasteError(res.error ?? 'Ungültiges JSON-Format.');
    } else {
      setPasteError(null);
      setShowPasteBox(false);
      setPasteText('');
    }
  };

  return (
    <div
      className="w-full h-full flex flex-col rounded-lg border overflow-hidden select-none"
      style={{
        backgroundColor: theme.background,
        borderColor: theme.cardBorder,
        color: theme.textPrimary,
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          void handleFileSelected(f);
          e.target.value = '';
        }}
      />

      {/* Top Header Bar */}
      <div
        className="shrink-0 px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b"
        style={{
          backgroundColor: theme.cardBg,
          borderColor: theme.cardBorder,
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap hover:brightness-110"
            style={{
              borderColor: theme.cardBorder,
              backgroundColor: theme.background,
              color: theme.textPrimary,
            }}
          >
            <ArrowLeft size={13} />
            Live-Panel
          </button>

          <div
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border whitespace-nowrap"
            style={{
              borderColor: hexToRgba(theme.gaugeAccent, 0.45),
              backgroundColor: hexToRgba(theme.gaugeAccent, 0.12),
              color: theme.textPrimary,
            }}
          >
            <Activity size={13} style={{ color: theme.gaugeAccent }} />
            OHM / LHM Sensoren
          </div>

          <span
            className="hidden xl:inline-flex items-center gap-1.5 text-xs font-mono truncate"
            style={{ color: statusMeta.color }}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: statusMeta.color }}
            />
            {statusMeta.label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onFetchNow}
            disabled={!lhmEnabled || status === 'connecting'}
            title={`Abruf von ${endpointUrl}`}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap disabled:opacity-50"
            style={{
              borderColor: theme.cardBorder,
              backgroundColor: theme.background,
              color: theme.textPrimary,
            }}
          >
            <RefreshCw size={12} className={status === 'connecting' ? 'animate-spin' : ''} />
            Abrufen
          </button>

          <button
            type="button"
            onClick={onTogglePolling}
            disabled={!lhmEnabled}
            title="Automatisches HTTP-Polling umschalten"
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap disabled:opacity-50"
            style={{
              borderColor: isPolling ? hexToRgba(theme.barGood, 0.55) : theme.cardBorder,
              backgroundColor: isPolling ? hexToRgba(theme.barGood, 0.15) : theme.background,
              color: isPolling ? theme.barGood : theme.textPrimary,
            }}
          >
            {isPolling ? <Pause size={12} /> : <Play size={12} />}
            {isPolling ? 'Polling an' : 'Auto-Poll'}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Lokale data.json von OpenHardwareMonitor / LibreHardwareMonitor laden"
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap"
            style={{
              borderColor: theme.cardBorder,
              backgroundColor: theme.background,
              color: theme.textPrimary,
            }}
          >
            <Upload size={12} />
            data.json
          </button>

          <button
            type="button"
            onClick={() => {
              setPasteError(null);
              setShowPasteBox((v) => !v);
            }}
            title="data.json-Inhalt direkt einfügen"
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap"
            style={{
              borderColor: showPasteBox ? hexToRgba(theme.gaugeAccent, 0.55) : theme.cardBorder,
              backgroundColor: showPasteBox ? hexToRgba(theme.gaugeAccent, 0.14) : theme.background,
              color: theme.textPrimary,
            }}
          >
            <ClipboardPaste size={12} />
            JSON
          </button>

          {result && (
            <button
              type="button"
              onClick={onClear}
              title="Geladene Sensordaten leeren"
              className="flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap"
              style={{
                borderColor: theme.cardBorder,
                backgroundColor: theme.background,
                color: theme.textMuted,
              }}
            >
              <Trash2 size={12} />
            </button>
          )}
        </div>
      </div>

      {/* C++ Bridge Config Bar (1:1 synced with config.ini [Sensors]) */}
      <div
        className="shrink-0 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b text-xs"
        style={{
          backgroundColor: hexToRgba(theme.cardBg, 0.65),
          borderColor: theme.cardBorder,
        }}
      >
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <label className="flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={lhmEnabled}
              onChange={(e) => onConfigChange({ ...config, lhmHttpEnabled: e.target.checked })}
              className="accent-cyan-400"
            />
            <span style={{ color: theme.textPrimary }}>LHM HTTP aktiv</span>
          </label>

          <div className="flex items-center gap-1.5">
            <span style={{ color: theme.textMuted }}>Host</span>
            <input
              type="text"
              value={lhmHost}
              onChange={(e) => onConfigChange({ ...config, lhmHost: e.target.value })}
              placeholder="127.0.0.1"
              className="w-28 px-2 py-0.5 font-mono text-xs rounded border focus:outline-none"
              style={{
                backgroundColor: theme.background,
                borderColor: theme.cardBorder,
                color: theme.textPrimary,
              }}
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span style={{ color: theme.textMuted }}>Port</span>
            <input
              type="number"
              min={1}
              max={65535}
              value={lhmPort}
              onChange={(e) => {
                const n = Number(e.target.value);
                if (Number.isFinite(n)) {
                  onConfigChange({
                    ...config,
                    lhmPort: Math.max(1, Math.min(65535, Math.round(n))),
                  });
                }
              }}
              className="w-20 px-2 py-0.5 font-mono text-xs rounded border focus:outline-none tabular-nums"
              style={{
                backgroundColor: theme.background,
                borderColor: theme.cardBorder,
                color: theme.textPrimary,
              }}
            />
          </div>

          <span
            className="font-mono text-[11px] truncate hidden md:inline"
            style={{ color: theme.textMuted }}
            title="Entspricht exakt config.ini [Sensors] im C++-Projekt"
          >
            {endpointUrl}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <label
            className="flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            title="Übernimmt echte OHM/LHM-Werte direkt in das Live-Panel und den Verlauf"
          >
            <input
              type="checkbox"
              checked={applyToPreview}
              onChange={onToggleApplyToPreview}
              className="accent-cyan-400"
            />
            <span style={{ color: applyToPreview ? theme.gaugeAccent : theme.textMuted }}>
              Ins Panel übernehmen
            </span>
          </label>

          <span className="font-mono text-[11px] tabular-nums" style={{ color: theme.textMuted }}>
            {formatSource(source)} · Stand {formatClock(lastUpdated)}
          </span>
        </div>
      </div>

      {/* Inline JSON Paste Drawer */}
      {showPasteBox && (
        <div
          className="shrink-0 px-3 sm:px-4 py-3 border-b space-y-2"
          style={{
            backgroundColor: theme.cardBg,
            borderColor: theme.cardBorder,
          }}
        >
          <div className="flex items-center justify-between gap-2 text-xs">
            <span style={{ color: theme.textPrimary }} className="font-medium">
              Inhalt von <span className="font-mono">{endpointUrl}</span> einfügen
            </span>
            <span style={{ color: theme.textMuted }} className="text-[11px]">
              Im Browser öffnen → Strg+A → Strg+C → hier einfügen
            </span>
          </div>
          <textarea
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            rows={5}
            placeholder='{"id": 0, "Text": "Sensor", "Children": [...]}'
            className="w-full p-2 text-xs font-mono rounded border focus:outline-none resize-y select-text"
            style={{
              backgroundColor: theme.background,
              borderColor: pasteError ? theme.barCrit : theme.cardBorder,
              color: theme.textPrimary,
            }}
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px]" style={{ color: theme.barCrit }}>
              {pasteError ?? ''}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowPasteBox(false)}
                className="px-2.5 py-1 text-xs rounded border"
                style={{
                  borderColor: theme.cardBorder,
                  color: theme.textMuted,
                }}
              >
                Abbrechen
              </button>
              <button
                type="button"
                onClick={handleApplyPaste}
                className="flex items-center gap-1 px-3 py-1 text-xs font-medium rounded text-slate-950"
                style={{ backgroundColor: theme.gaugeAccent }}
              >
                <Check size={12} />
                Sensoren einlesen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4-Column Diagnostics / KPI Strip (parity with C++ System-Diagnose & ApplyLhmTree) */}
      <div
        className="shrink-0 grid grid-cols-2 lg:grid-cols-4 border-b"
        style={{ borderColor: theme.cardBorder }}
      >
        <div
          className="px-3.5 py-2.5 border-r border-b lg:border-b-0"
          style={{ borderColor: theme.cardBorder }}
        >
          <div className="flex items-center justify-between text-[11px]" style={{ color: theme.textMuted }}>
            <span className="flex items-center gap-1">
              <Server size={12} /> Sensor-Bridge
            </span>
            <span className="font-mono" style={{ color: statusMeta.color }}>
              {result ? `${result.matchedCount}/${result.sensors.length}` : '—'}
            </span>
          </div>
          <div
            className="text-base sm:text-lg font-mono font-semibold truncate mt-0.5 tabular-nums"
            style={{ color: result?.foundAny ? statusMeta.color : theme.textPrimary }}
          >
            {result ? result.diagSensorBridge : lhmEnabled ? 'Warte auf Daten' : 'AUS'}
          </div>
          <div className="text-[11px] font-mono truncate" style={{ color: theme.textMuted }}>
            {result ? result.rootTitle : `${lhmHost}:${lhmPort}`}
          </div>
        </div>

        <div
          className="px-3.5 py-2.5 lg:border-r border-b lg:border-b-0"
          style={{ borderColor: theme.cardBorder }}
        >
          <div className="flex items-center justify-between text-[11px]" style={{ color: theme.textMuted }}>
            <span className="flex items-center gap-1">
              <Activity size={12} /> GPU-Backend
            </span>
            <span className="font-mono" style={{ color: theme.gaugeAccent }}>
              {result ? result.diagGpuBackend : 'PDH/DXGI'}
            </span>
          </div>
          <div className="text-base sm:text-lg font-mono font-semibold mt-0.5 tabular-nums">
            {mapped?.gpuTempC !== undefined ? `${mapped.gpuTempC.toFixed(1)} °C` : '—'}
            {mapped?.gpuHotspotC !== undefined && (
              <span className="text-xs font-normal ml-1.5" style={{ color: theme.barWarn }}>
                HS {mapped.gpuHotspotC.toFixed(0)}°C
              </span>
            )}
          </div>
          <div className="text-[11px] font-mono truncate tabular-nums" style={{ color: theme.textMuted }}>
            {mapped?.gpuVramUsedMb !== undefined
              ? `VRAM ${(mapped.gpuVramUsedMb / 1024).toFixed(1)} GB`
              : 'VRAM —'}
            {mapped?.gpuPowerW !== undefined ? ` · ${mapped.gpuPowerW.toFixed(0)} W` : ''}
            {mapped?.gpuFanRpm !== undefined ? ` · ${Math.round(mapped.gpuFanRpm)} RPM` : ''}
          </div>
        </div>

        <div
          className="px-3.5 py-2.5 border-r"
          style={{ borderColor: theme.cardBorder }}
        >
          <div className="flex items-center justify-between text-[11px]" style={{ color: theme.textMuted }}>
            <span className="flex items-center gap-1">
              <Cpu size={12} /> CPU-Sensoren
            </span>
            <span className="font-mono" style={{ color: theme.textMuted }}>
              {mapped?.cpuVoltageV !== undefined ? `${mapped.cpuVoltageV.toFixed(3)} V` : 'V —'}
            </span>
          </div>
          <div className="text-base sm:text-lg font-mono font-semibold mt-0.5 tabular-nums">
            {mapped?.cpuTempC !== undefined ? `${mapped.cpuTempC.toFixed(1)} °C` : '—'}
            {mapped?.cpuPowerW !== undefined && (
              <span className="text-xs font-normal ml-1.5" style={{ color: theme.textMuted }}>
                {mapped.cpuPowerW.toFixed(0)} W
              </span>
            )}
          </div>
          <div className="text-[11px] font-mono truncate tabular-nums" style={{ color: theme.textMuted }}>
            {mapped?.cpuClockMhz !== undefined ? `${Math.round(mapped.cpuClockMhz)} MHz` : 'Takt —'}
            {mapped?.cpuFanRpm !== undefined ? ` · ${Math.round(mapped.cpuFanRpm)} RPM` : ''}
          </div>
        </div>

        <div className="px-3.5 py-2.5">
          <div className="flex items-center justify-between text-[11px]" style={{ color: theme.textMuted }}>
            <span className="flex items-center gap-1">
              <HardDrive size={12} /> FPS & Laufwerke
            </span>
            <span className="font-mono" style={{ color: theme.fpsColor }}>
              {result?.fpsSource || 'ETW/RTSS'}
            </span>
          </div>
          <div className="text-base sm:text-lg font-mono font-semibold mt-0.5 tabular-nums">
            {result && result.lhmFps > 0 ? `${result.lhmFps.toFixed(0)} FPS` : '—'}
          </div>
          <div className="text-[11px] font-mono truncate tabular-nums" style={{ color: theme.textMuted }}>
            {result && result.driveTemps.length > 0
              ? result.driveTemps.map((d) => `${d.tempC.toFixed(0)}°C`).join(' · ')
              : 'Laufwerk-Temps —'}
            {mapped?.boardTempC !== undefined ? ` · MB ${mapped.boardTempC.toFixed(0)}°C` : ''}
          </div>
        </div>
      </div>

      {/* Dedicated VRAM Utilization Chart Strip */}
      {result && (mapped?.gpuVramUsedMb !== undefined || (vramHistory?.length ?? 0) >= 2) && (() => {
        const safeTotal = Math.max(256, vramTotalMb ?? result.gpuVramTotalMb ?? config.gpuVramTotalMb);
        const currentMb = mapped?.gpuVramUsedMb ?? vramHistory?.[vramHistory.length - 1] ?? 0;
        const series =
          vramHistory && vramHistory.length >= 2
            ? [...vramHistory.slice(-31), currentMb]
            : [currentMb, currentMb];
        const peakMb = Math.max(currentMb, ...series);
        const currentPct = Math.max(0, Math.min(100, (currentMb / safeTotal) * 100));
        const lineColor =
          currentPct >= 92 ? theme.barCrit : currentPct >= 80 ? theme.barWarn : theme.gaugeAccent;
        const w = 600;
        const h = 46;
        const padY = 4;
        const pts = series.map((mb, i) => {
          const pct = Math.max(0, Math.min(100, (mb / safeTotal) * 100));
          return {
            x: (i / Math.max(1, series.length - 1)) * w,
            y: h - (pct / 100) * (h - padY * 2) - padY,
          };
        });
        const lineD = pts
          .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
          .join(' ');
        const areaD = `${lineD} L ${w} ${h} L 0 ${h} Z`;
        const y85 = h - 0.85 * (h - padY * 2) - padY;
        const y50 = h - 0.5 * (h - padY * 2) - padY;
        const lastPt = pts[pts.length - 1];

        return (
          <div
            className="shrink-0 px-3 sm:px-4 py-2 border-b space-y-1.5"
            style={{
              backgroundColor: hexToRgba(theme.cardBg, 0.55),
              borderColor: theme.cardBorder,
            }}
          >
            <div className="flex items-center justify-between gap-3 text-[11px] font-mono tabular-nums">
              <div className="flex items-center gap-2 min-w-0">
                <span className="uppercase tracking-wider" style={{ color: theme.textMuted }}>
                  VRAM-Auslastung
                </span>
                <span className="font-semibold" style={{ color: lineColor }}>
                  {currentPct.toFixed(1)}%
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <span style={{ color: theme.textMuted }}>
                  Peak {(peakMb / 1024).toFixed(1)} GB
                </span>
                <span style={{ color: theme.textPrimary }}>
                  {(currentMb / 1024).toFixed(1)} / {(safeTotal / 1024).toFixed(0)} GB
                </span>
              </div>
            </div>
            <div
              className="relative rounded border overflow-hidden"
              style={{
                height: `${h}px`,
                backgroundColor: theme.background,
                borderColor: theme.cardBorder,
              }}
            >
              <svg
                width="100%"
                height={h}
                viewBox={`0 0 ${w} ${h}`}
                preserveAspectRatio="none"
                className="block w-full h-full"
              >
                <defs>
                  <linearGradient id="lhm-vram-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={lineColor} stopOpacity="0.34" />
                    <stop offset="100%" stopColor={lineColor} stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <line x1="0" y1={y85} x2={w} y2={y85} stroke={hexToRgba(theme.barWarn, 0.3)} strokeWidth="1" strokeDasharray="4 4" />
                <line x1="0" y1={y50} x2={w} y2={y50} stroke={hexToRgba(theme.textPrimary, 0.08)} strokeWidth="1" strokeDasharray="3 4" />
                <path d={areaD} fill="url(#lhm-vram-fill)" />
                <path d={lineD} fill="none" stroke={lineColor} strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                {lastPt && (
                  <circle cx={lastPt.x} cy={lastPt.y} r="3" fill="#ffffff" stroke={lineColor} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
                )}
              </svg>
              <span
                className="pointer-events-none absolute right-2 top-0.5 font-mono text-[9px]"
                style={{ color: hexToRgba(theme.barWarn, 0.7) }}
              >
                85%
              </span>
              <span
                className="pointer-events-none absolute right-2 bottom-0.5 font-mono text-[9px]"
                style={{ color: hexToRgba(theme.textMuted, 0.6) }}
              >
                0%
              </span>
            </div>
          </div>
        );
      })()}

      {/* Error banner */}
      {error && (
        <div
          className="shrink-0 px-3 sm:px-4 py-2 flex items-start gap-2 border-b text-xs"
          style={{
            backgroundColor: hexToRgba(theme.barCrit, 0.1),
            borderColor: hexToRgba(theme.barCrit, 0.35),
            color: theme.textPrimary,
          }}
        >
          <AlertCircle size={14} className="shrink-0 mt-0.5" style={{ color: theme.barCrit }} />
          <div className="min-w-0 leading-relaxed">
            <span className="font-medium" style={{ color: theme.barCrit }}>
              Verbindung fehlgeschlagen:
            </span>{' '}
            {error}
          </div>
        </div>
      )}

      {/* Main Content Area: Either live parsed sensor table OR clean setup guide */}
      {!result ? (
        <div className="flex-1 min-h-0 overflow-y-auto p-6 flex items-center justify-center">
          <div
            className="max-w-xl w-full rounded-lg border p-5 sm:p-6 space-y-4 select-text"
            style={{
              backgroundColor: theme.cardBg,
              borderColor: theme.cardBorder,
            }}
          >
            <div className="space-y-1">
              <h2 className="text-sm font-semibold" style={{ color: theme.textPrimary }}>
                OpenHardwareMonitor / LibreHardwareMonitor verbinden
              </h2>
              <p className="text-xs leading-relaxed" style={{ color: theme.textMuted }}>
                Diese Ansicht nutzt exakt denselben Parser wie das generierte C++-Projekt
                (<span className="font-mono">ApplyLhmTree</span> /{' '}
                <span className="font-mono">data.json</span>), damit Vorschau und Windows-App
                dieselben Sensorwerte und Zuordnungen anzeigen.
              </p>
            </div>

            <ol className="text-xs space-y-2 list-decimal list-inside leading-relaxed" style={{ color: theme.textPrimary }}>
              <li>
                LibreHardwareMonitor (oder OpenHardwareMonitor) als Administrator starten.
              </li>
              <li>
                Unter <span className="font-mono">Options → Remote Web Server</span> Port{' '}
                <span className="font-mono">{lhmPort}</span> aktivieren und{' '}
                <span className="font-mono">Run</span> klicken.
              </li>
              <li>
                Oben auf <span className="font-semibold">Abrufen</span> klicken — oder im Browser{' '}
                <span className="font-mono">{endpointUrl}</span> öffnen, speichern und über{' '}
                <span className="font-semibold">data.json</span> /{' '}
                <span className="font-semibold">JSON</span> laden.
              </li>
            </ol>

            {isHttpsPage && (
              <div
                className="p-3 rounded border text-[11px] leading-relaxed"
                style={{
                  backgroundColor: hexToRgba(theme.barWarn, 0.08),
                  borderColor: hexToRgba(theme.barWarn, 0.3),
                  color: theme.textMuted,
                }}
              >
                <span className="font-medium" style={{ color: theme.barWarn }}>
                  Browser-Hinweis:
                </span>{' '}
                Über HTTPS blockieren Browser häufig direkte HTTP-Abfragen an{' '}
                <span className="font-mono">http://127.0.0.1:{lhmPort}</span> (Mixed Content /
                CORS). Die fertige C++-Windows-App liest denselben Endpunkt direkt per WinHTTP ohne
                Browser-Sperre. Für die Live-Vorschau hier kannst du jederzeit deine echte{' '}
                <span className="font-mono">data.json</span>-Datei laden oder den JSON-Text einfügen.
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onFetchNow}
                disabled={!lhmEnabled}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded text-slate-950 disabled:opacity-50"
                style={{ backgroundColor: theme.gaugeAccent }}
              >
                <RefreshCw size={13} />
                Jetzt verbinden
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border"
                style={{
                  borderColor: theme.cardBorder,
                  backgroundColor: theme.background,
                  color: theme.textPrimary,
                }}
              >
                <Upload size={13} />
                data.json laden
              </button>
              <button
                type="button"
                onClick={() => {
                  setPasteError(null);
                  setShowPasteBox(true);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border"
                style={{
                  borderColor: theme.cardBorder,
                  backgroundColor: theme.background,
                  color: theme.textPrimary,
                }}
              >
                <ClipboardPaste size={13} />
                JSON einfügen
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Filter & Search Bar */}
          <div
            className="shrink-0 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 border-b"
            style={{
              backgroundColor: theme.cardBg,
              borderColor: theme.cardBorder,
            }}
          >
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'all', label: `Alle (${result.sensors.length})` },
                  { id: 'mapped', label: `Zugeordnet (${result.matchedCount})` },
                  { id: 'cpu', label: `CPU (${result.deviceCounts.cpu})` },
                  { id: 'gpu', label: `GPU (${result.deviceCounts.gpu})` },
                  { id: 'mb', label: `MB (${result.deviceCounts.mb})` },
                  { id: 'hdd', label: `Speicher (${result.deviceCounts.hdd})` },
                  { id: 'ram', label: `RAM (${result.deviceCounts.ram})` },
                  { id: 'other', label: `Sonstige (${result.deviceCounts.other})` },
                ] as { id: DeviceFilter; label: string }[]
              ).map((chip) => {
                const active = deviceFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setDeviceFilter(chip.id)}
                    className="px-2 py-0.5 text-[11px] font-medium rounded border transition-colors whitespace-nowrap tabular-nums"
                    style={{
                      borderColor: active ? hexToRgba(theme.gaugeAccent, 0.55) : theme.cardBorder,
                      backgroundColor: active
                        ? hexToRgba(theme.gaugeAccent, 0.16)
                        : theme.background,
                      color: active ? theme.gaugeAccent : theme.textMuted,
                    }}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value as GroupFilter)}
                className="px-2 py-1 text-[11px] rounded border focus:outline-none"
                style={{
                  backgroundColor: theme.background,
                  borderColor: theme.cardBorder,
                  color: theme.textPrimary,
                }}
              >
                <option value="all">Alle Gruppen</option>
                {(Object.keys(GROUP_LABELS) as LhmGroupKind[]).map((g) => (
                  <option key={g} value={g}>
                    {GROUP_LABELS[g]}
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search
                  size={12}
                  className="absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: theme.textMuted }}
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Sensor suchen..."
                  className="w-36 sm:w-44 pl-6 pr-2 py-1 text-[11px] rounded border focus:outline-none select-text"
                  style={{
                    backgroundColor: theme.background,
                    borderColor: theme.cardBorder,
                    color: theme.textPrimary,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Sensor Table */}
          <div className="flex-1 min-h-0 overflow-auto">
            {filteredSensors.length === 0 ? (
              <div
                className="h-full flex items-center justify-center p-6 text-xs"
                style={{ color: theme.textMuted }}
              >
                Keine Sensoren für den aktuellen Filter gefunden.
              </div>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead
                  className="sticky top-0 z-10 text-[11px] uppercase tracking-wider border-b"
                  style={{
                    backgroundColor: theme.cardBg,
                    borderColor: theme.cardBorder,
                    color: theme.textMuted,
                  }}
                >
                  <tr>
                    <th className="py-2 px-3 font-medium">Gerät</th>
                    <th className="py-2 px-3 font-medium hidden md:table-cell">Gruppe</th>
                    <th className="py-2 px-3 font-medium">Sensor</th>
                    <th className="py-2 px-3 font-medium text-right">Wert</th>
                    <th className="py-2 px-3 font-medium text-right hidden lg:table-cell">Min</th>
                    <th className="py-2 px-3 font-medium text-right hidden lg:table-cell">Max</th>
                    <th className="py-2 px-3 font-medium text-right">C++-Zuordnung</th>
                  </tr>
                </thead>
                <tbody className="divide-y select-text" style={{ borderColor: theme.cardBorder }}>
                  {filteredSensors.map((s) => {
                    const isMapped = Boolean(s.mappedTarget);
                    return (
                      <tr
                        key={s.id}
                        className="transition-colors"
                        style={{
                          backgroundColor: isMapped
                            ? hexToRgba(theme.gaugeAccent, 0.05)
                            : 'transparent',
                          borderColor: hexToRgba(theme.cardBorder, 0.6),
                        }}
                      >
                        <td className="py-1.5 px-3 whitespace-nowrap max-w-[180px] truncate">
                          <span
                            className="font-mono text-[10px] mr-1.5 uppercase"
                            style={{ color: theme.textMuted }}
                          >
                            {DEVICE_LABELS[s.deviceKind]}
                          </span>
                          <span style={{ color: theme.textPrimary }}>{s.deviceName}</span>
                        </td>
                        <td
                          className="py-1.5 px-3 whitespace-nowrap hidden md:table-cell"
                          style={{ color: theme.textMuted }}
                        >
                          {GROUP_LABELS[s.group]}
                        </td>
                        <td className="py-1.5 px-3" style={{ color: theme.textPrimary }}>
                          {s.text}
                        </td>
                        <td
                          className="py-1.5 px-3 text-right font-mono tabular-nums whitespace-nowrap font-medium"
                          style={{ color: isMapped ? theme.gaugeAccent : theme.textPrimary }}
                        >
                          {s.rawValue}
                        </td>
                        <td
                          className="py-1.5 px-3 text-right font-mono tabular-nums whitespace-nowrap hidden lg:table-cell"
                          style={{ color: theme.textMuted }}
                        >
                          {s.min ?? '—'}
                        </td>
                        <td
                          className="py-1.5 px-3 text-right font-mono tabular-nums whitespace-nowrap hidden lg:table-cell"
                          style={{ color: theme.textMuted }}
                        >
                          {s.max ?? '—'}
                        </td>
                        <td className="py-1.5 px-3 text-right whitespace-nowrap">
                          {s.mappedTarget ? (
                            <span
                              className="inline-flex items-center font-mono text-[10px] px-1.5 py-0.5 rounded border"
                              style={{
                                borderColor: hexToRgba(theme.barGood, 0.45),
                                backgroundColor: hexToRgba(theme.barGood, 0.12),
                                color: theme.barGood,
                              }}
                            >
                              → {s.mappedTarget}
                            </span>
                          ) : (
                            <span className="text-[11px]" style={{ color: hexToRgba(theme.textMuted, 0.5) }}>
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}
    </div>
  );
}
