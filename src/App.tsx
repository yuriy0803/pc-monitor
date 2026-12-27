import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import { Activity, Circle, Download, FolderArchive, Maximize2, PanelRightClose, PanelRightOpen, Square, TrendingUp } from 'lucide-react';
import { CodeExplorer } from './components/CodeExplorer';
import { ControlSidebar, type SidebarTabId } from './components/ControlSidebar';
import { GuideView } from './components/GuideView';
import { LhmSensorsView } from './components/LhmSensorsView';
import { SensorPanel } from './components/SensorPanel';
import { TempHistoryView } from './components/TempHistoryView';
import { DEFAULT_CONFIG, PROFILE_BASELINES, QUICK_PROFILES, SCREENSHOT_TELEMETRY, applyQuickProfile } from './data/defaults';
import { generateCppProject } from './generators/cppProject';
import { buildLhmEndpointUrl, parseLhmJsonText } from './utils/lhmParser';
import type {
  ActiveView,
  LhmConnectionStatus,
  LhmDataSource,
  LhmParseResult,
  MonitorConfig,
  QuickProfileId,
  SimProfile,
  TelemetryData,
  TempHistorySample,
} from './types/monitor';

interface BenchRow {
  ts: string;
  fps: number;
  frametimeMs: number;
  cpuPct: number;
  cpuTempC: number;
  gpuPct: number;
  gpuTempC: number;
  vramMb: number;
  ramPct: number;
}

const STORAGE_KEY = 'pc-monitor-studio-config-v2';

function loadSavedConfig(): MonitorConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<MonitorConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      theme: { ...DEFAULT_CONFIG.theme, ...(parsed.theme ?? {}) },
      drives: Array.isArray(parsed.drives) && parsed.drives.length > 0 ? parsed.drives : DEFAULT_CONFIG.drives,
      rowOrder: Array.isArray(parsed.rowOrder) && parsed.rowOrder.length === 3 ? parsed.rowOrder : DEFAULT_CONFIG.rowOrder,
      botCardOrder: Array.isArray(parsed.botCardOrder) && parsed.botCardOrder.length === 3 ? parsed.botCardOrder : DEFAULT_CONFIG.botCardOrder,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

const MAX_TEMP_HISTORY_SAMPLES = 360;

function seedTempHistory(base: TelemetryData, stepMs: number): TempHistorySample[] {
  const cpuHist = base.cpuTempHistory?.length ? base.cpuTempHistory : [base.cpuTempC];
  const gpuHist = base.gpuTempHistory?.length ? base.gpuTempHistory : [base.gpuTempC];
  const fpsHist = base.fpsHistory?.length ? base.fpsHistory : [base.fps];
  const ftHist = base.frametimeHistory?.length ? base.frametimeHistory : [base.frametimeMs ?? (base.fps > 0 ? 1000 / base.fps : 0)];
  const count = 72;
  const now = Date.now();
  const safeStep = Math.max(1000, stepMs);
  const out: TempHistorySample[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const ci = Math.min(cpuHist.length - 1, Math.floor(t * (cpuHist.length - 1)));
    const gi = Math.min(gpuHist.length - 1, Math.floor(t * (gpuHist.length - 1)));
    const fi = Math.min(fpsHist.length - 1, Math.floor(t * (fpsHist.length - 1)));
    const fti = Math.min(ftHist.length - 1, Math.floor(t * (ftHist.length - 1)));
    const wave = Math.sin(i * 0.35) * 1.4 + Math.cos(i * 0.17) * 0.9;
    const cpuTempC = clamp(cpuHist[ci] + wave, 30, 96);
    const gpuTempC = clamp(gpuHist[gi] + wave * 0.75, 32, 92);
    const gpuHotspotC = clamp(gpuTempC + 8 + Math.abs(Math.sin(i * 0.25)) * 6, gpuTempC + 4, 106);
    const cpuLoad = clamp(base.cpuLoad + Math.sin(i * 0.35) * 12, 4, 98);
    const gpuLoad = clamp(base.gpuLoad + Math.cos(i * 0.28) * 10, 4, 100);
    const rawFps = fpsHist[fi];
    const fps = rawFps > 0 ? clamp(rawFps + Math.sin(i * 0.42) * 8 + Math.cos(i * 0.19) * 5, 20, 240) : 0;
    const fpsLow1 = fps > 0 ? clamp(fps - 14 - Math.abs(Math.sin(i * 0.31)) * 12, 12, fps) : 0;
    const fpsLow01 = fpsLow1 > 0 ? clamp(fpsLow1 - 10 - Math.abs(Math.cos(i * 0.27)) * 8, 8, fpsLow1) : 0;
    const frametimeMs = fps > 0 ? clamp(ftHist[fti] > 0 ? 1000 / fps + Math.sin(i * 0.29) * 0.45 : 1000 / fps, 1.0, 120.0) : 0;
    out.push({
      ts: now - (count - 1 - i) * safeStep,
      cpuTempC,
      gpuTempC,
      gpuHotspotC,
      cpuLoad,
      gpuLoad,
      fps,
      frametimeMs,
      fpsLow1,
      fpsLow01,
    });
  }
  return out;
}

export default function App() {
  const [config, setConfig] = useState<MonitorConfig>(() => loadSavedConfig());
  const [activeView, setActiveView] = useState<ActiveView>('preview');
  const [previewMode, setPreviewMode] = useState<'panel' | 'temps' | 'sensors'>('panel');
  const [simProfile, setSimProfile] = useState<SimProfile>('live');
  const [telemetry, setTelemetry] = useState<TelemetryData>(PROFILE_BASELINES.gaming);
  const [tempHistory, setTempHistory] = useState<TempHistorySample[]>(() =>
    seedTempHistory(PROFILE_BASELINES.gaming, 1000)
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showSidebar, setShowSidebar] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<SidebarTabId>('design');
  const [isExporting, setIsExporting] = useState(false);
  const [isBenchmarking, setIsBenchmarking] = useState(false);
  const [benchCount, setBenchCount] = useState(0);
  const benchRowsRef = useRef<BenchRow[]>([]);
  const lastAlarmAudioRef = useRef<number>(0);

  // OHM / LibreHardwareMonitor live sensor state
  const [lhmResult, setLhmResult] = useState<LhmParseResult | null>(null);
  const [lhmStatus, setLhmStatus] = useState<LhmConnectionStatus>('idle');
  const [lhmError, setLhmError] = useState<string | null>(null);
  const [lhmSource, setLhmSource] = useState<LhmDataSource>('none');
  const [lhmLastUpdated, setLhmLastUpdated] = useState<number | null>(null);
  const [lhmPolling, setLhmPolling] = useState(false);
  const [lhmApplyToPreview, setLhmApplyToPreview] = useState(true);
  const lhmFetchAbortRef = useRef<AbortController | null>(null);

  const playTempAlarmSound = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const playTone = (freq: number, start: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + start);
        gain.gain.setValueAtTime(0.001, now + start);
        gain.gain.exponentialRampToValueAtTime(0.11, now + start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + start + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + start);
        osc.stop(now + start + duration + 0.02);
      };
      playTone(880, 0, 0.16);
      playTone(1174.66, 0.18, 0.2);
      window.setTimeout(() => {
        void ctx.close();
      }, 650);
    } catch {
      // Ignore autoplay/audio errors
    }
  }, []);

  // Persist user customizations locally
  useEffect(() => {
    try {
      const toStore: MonitorConfig =
        (config.bgImageDataUrl?.length ?? 0) > 1_500_000
          ? { ...config, bgImageDataUrl: '' }
          : config;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toStore));
    } catch {
      // Ignore storage quota issues
    }
  }, [config]);

  const applyLhmResultToPreview = useCallback(
    (res: LhmParseResult) => {
      const m = res.mappedTelemetry;
      const sampleTs = Date.now();

      setTelemetry((prev) => {
        const cpuTempC = m.cpuTempC ?? prev.cpuTempC;
        const gpuTempC = m.gpuTempC ?? prev.gpuTempC;
        const gpuHotspotC = m.gpuHotspotC ?? prev.gpuHotspotC;
        const fps = res.lhmFps > 0 ? res.lhmFps : prev.fps;
        const frametimeMs = res.lhmFps > 0 ? 1000 / res.lhmFps : prev.frametimeMs;
        const nextCpuTempHistory =
          m.cpuTempC !== undefined
            ? [...(prev.cpuTempHistory ?? new Array(16).fill(cpuTempC)).slice(1), cpuTempC]
            : prev.cpuTempHistory;
        const nextGpuTempHistory =
          m.gpuTempC !== undefined
            ? [...(prev.gpuTempHistory ?? new Array(16).fill(gpuTempC)).slice(1), gpuTempC]
            : prev.gpuTempHistory;
        const nextVramMb = m.gpuVramUsedMb ?? prev.gpuVramUsedMb;
        const nextGpuVramHistory =
          m.gpuVramUsedMb !== undefined
            ? [...(prev.gpuVramHistory ?? new Array(32).fill(nextVramMb)).slice(1), nextVramMb]
            : prev.gpuVramHistory;
        const nextFpsHistory =
          res.lhmFps > 0 ? [...prev.fpsHistory.slice(1), fps] : prev.fpsHistory;
        const nextFtHistory =
          res.lhmFps > 0 && frametimeMs !== undefined
            ? [...(prev.frametimeHistory ?? new Array(36).fill(0)).slice(1), frametimeMs]
            : prev.frametimeHistory;

        return {
          ...prev,
          ...m,
          cpuTempC,
          cpuPeakTempC: Math.max(prev.cpuPeakTempC, cpuTempC),
          cpuTempHistory: nextCpuTempHistory,
          gpuTempC,
          gpuHotspotC,
          gpuPeakTempC: Math.max(prev.gpuPeakTempC, gpuTempC),
          gpuTempHistory: nextGpuTempHistory,
          gpuVramHistory: nextGpuVramHistory,
          fps,
          frametimeMs,
          fpsHistory: nextFpsHistory,
          frametimeHistory: nextFtHistory,
          hasLiveTempSensor: res.hasLiveTempSensor,
          diagSensorBridge: res.diagSensorBridge,
          diagGpuBackend: res.diagGpuBackend,
          fpsSource: res.fpsSource || prev.fpsSource,
        };
      });

      if (m.cpuTempC !== undefined || m.gpuTempC !== undefined || res.lhmFps > 0) {
        setTempHistory((hist) => {
          const last = hist[hist.length - 1];
          const entry: TempHistorySample = {
            ts: sampleTs,
            cpuTempC: m.cpuTempC ?? last?.cpuTempC ?? 0,
            gpuTempC: m.gpuTempC ?? last?.gpuTempC ?? 0,
            gpuHotspotC: m.gpuHotspotC ?? last?.gpuHotspotC ?? 0,
            cpuLoad: m.cpuLoad ?? last?.cpuLoad ?? 0,
            gpuLoad: m.gpuLoad ?? last?.gpuLoad ?? 0,
            fps: res.lhmFps > 0 ? res.lhmFps : last?.fps ?? 0,
            frametimeMs: res.lhmFps > 0 ? 1000 / res.lhmFps : last?.frametimeMs ?? 0,
            fpsLow1: last?.fpsLow1 ?? 0,
          };
          const updated = [...hist, entry];
          return updated.length > MAX_TEMP_HISTORY_SAMPLES
            ? updated.slice(updated.length - MAX_TEMP_HISTORY_SAMPLES)
            : updated;
        });
      }
    },
    []
  );

  const loadLhmJsonText = useCallback(
    (text: string, source: 'file' | 'paste'): { ok: boolean; error?: string } => {
      const parsed = parseLhmJsonText(text, {
        lhmHttpEnabled: config.lhmHttpEnabled,
        gpuMaxFanRpm: config.gpuMaxFanRpm,
      });
      if (!parsed.ok) {
        setLhmError(parsed.error);
        setLhmStatus('error');
        return { ok: false, error: parsed.error };
      }
      setLhmResult(parsed.result);
      setLhmSource(source);
      setLhmStatus('connected');
      setLhmError(null);
      setLhmLastUpdated(Date.now());
      if (lhmApplyToPreview) {
        applyLhmResultToPreview(parsed.result);
      }
      return { ok: true };
    },
    [config.lhmHttpEnabled, config.gpuMaxFanRpm, lhmApplyToPreview, applyLhmResultToPreview]
  );

  const fetchLhmData = useCallback(async () => {
    if (config.lhmHttpEnabled === false) {
      setLhmStatus('disabled');
      setLhmError('LHM HTTP ist deaktiviert.');
      return;
    }
    const url = buildLhmEndpointUrl(config.lhmHost ?? '127.0.0.1', config.lhmPort ?? 8085);
    lhmFetchAbortRef.current?.abort();
    const controller = new AbortController();
    lhmFetchAbortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), 2000);

    setLhmStatus('connecting');
    try {
      const res = await fetch(url, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`.trim());
      }
      const text = await res.text();
      const parsed = parseLhmJsonText(text, {
        lhmHttpEnabled: config.lhmHttpEnabled,
        gpuMaxFanRpm: config.gpuMaxFanRpm,
      });
      if (!parsed.ok) {
        setLhmStatus('error');
        setLhmError(parsed.error);
        return;
      }
      setLhmResult(parsed.result);
      setLhmSource('http');
      setLhmStatus('connected');
      setLhmError(null);
      setLhmLastUpdated(Date.now());
      if (lhmApplyToPreview) {
        applyLhmResultToPreview(parsed.result);
      }
    } catch (err) {
      if (controller.signal.aborted) {
        setLhmStatus('error');
        setLhmError(`Zeitüberschreitung bei ${url}. Läuft der OHM/LHM Web Server?`);
      } else {
        const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
        const hint = isHttps
          ? ' Browser blockieren HTTP-Zugriffe auf localhost aus einer HTTPS-Seite (CORS / Mixed Content) — nutze „data.json“ oder „JSON“.'
          : ' Prüfe, ob LibreHardwareMonitor / OpenHardwareMonitor Web Server läuft.';
        setLhmStatus('error');
        setLhmError(`${url} nicht erreichbar (${err instanceof Error ? err.message : 'Netzwerkfehler'}).${hint}`);
      }
    } finally {
      window.clearTimeout(timeoutId);
    }
  }, [config.lhmHttpEnabled, config.lhmHost, config.lhmPort, config.gpuMaxFanRpm, lhmApplyToPreview, applyLhmResultToPreview]);

  useEffect(() => {
    if (!lhmPolling || config.lhmHttpEnabled === false) return;
    void fetchLhmData();
    const id = window.setInterval(() => {
      void fetchLhmData();
    }, Math.max(1000, config.refreshMs));
    return () => {
      window.clearInterval(id);
      lhmFetchAbortRef.current?.abort();
    };
  }, [lhmPolling, config.lhmHttpEnabled, config.refreshMs, fetchLhmData]);

  // Keep preview synced immediately when user toggles lhmApplyToPreview on with loaded data
  useEffect(() => {
    if (lhmApplyToPreview && lhmResult) {
      applyLhmResultToPreview(lhmResult);
    }
  }, [lhmApplyToPreview, lhmResult, applyLhmResultToPreview]);

  const lhmOwnsPreview = Boolean(lhmApplyToPreview && lhmResult && lhmResult.foundAny);

  // Sync static profiles or animate dynamic live mode
  useEffect(() => {
    if (lhmOwnsPreview) {
      return;
    }

    if (simProfile === 'screenshot') {
      const next = {
        ...SCREENSHOT_TELEMETRY,
        driveUsage: config.drives.map((d) => d.usedPercent),
      };
      setTelemetry(next);
      setTempHistory(seedTempHistory(next, Math.max(350, config.refreshMs)));
      return;
    }

    if (simProfile !== 'live') {
      const base = PROFILE_BASELINES[simProfile];
      const next = {
        ...base,
        driveUsage: config.drives.map((d) => d.usedPercent),
      };
      setTelemetry(next);
      setTempHistory(seedTempHistory(next, Math.max(350, config.refreshMs)));
      return;
    }

    let phase = 0;
    const interval = window.setInterval(() => {
      phase += 0.35;
      const cpuLoad = clamp(32 + Math.sin(phase * 0.7) * 26 + (Math.random() - 0.5) * 8, 4, 98);
      const gpuLoad = clamp(54 + Math.cos(phase * 0.5) * 34 + (Math.random() - 0.5) * 10, 8, 100);
      const cpuTempC = clamp(42 + cpuLoad * 0.43 + (Math.random() - 0.5) * 2, 36, 92);
      const gpuTempC = clamp(45 + gpuLoad * 0.34 + (Math.random() - 0.5) * 2, 39, 88);
      const nextHotspotC = gpuTempC + 8 + Math.random() * 6;
      const sampleTs = Date.now();
      const gpuFanRpm = gpuTempC > 52 ? ((gpuTempC - 48) / 40) * config.gpuMaxFanRpm : 0;
      const gpuFanPct = Math.round((gpuFanRpm / Math.max(1, config.gpuMaxFanRpm)) * 100);
      const fps = gpuLoad > 35 ? clamp(60 + gpuLoad * 0.88 + (Math.random() - 0.5) * 12, 30, config.monitorRefreshHz) : 0;
      const frametimeMs = fps > 0 ? clamp(1000 / fps + (Math.random() - 0.5) * 0.8, 1.0, 120.0) : 0;
      const ramLoad = clamp(38 + Math.sin(phase * 0.25) * 14 + (Math.random() - 0.5) * 2, 24, 92);
      const ramUsedMb = Math.round((config.ramTotalMb * ramLoad) / 100);
      const down = clamp(120 + Math.abs(Math.sin(phase * 0.9)) * 2800 + Math.random() * 420, 0.2, 65000);
      const up = clamp(18 + Math.abs(Math.cos(phase * 0.8)) * 420 + Math.random() * 65, 0.1, 15000);
      const diskReadMbs = clamp(8 + Math.abs(Math.sin(phase * 0.6)) * 180 + Math.random() * 25, 0.1, 950);
      const diskWriteMbs = clamp(2 + Math.abs(Math.cos(phase * 0.4)) * 65 + Math.random() * 12, 0.1, 450);
      const fpsLow1 = fps > 0 ? Math.max(15, fps - 16 - Math.random() * 8) : 0;
      const fpsLow01 = fpsLow1 > 0 ? Math.max(10, fpsLow1 - 12 - Math.random() * 9) : 0;
      const cpuVoltageV = clamp(1.08 + (cpuLoad / 100) * 0.24 + (Math.random() - 0.5) * 0.02, 0.95, 1.42);
      const gpuMemClockMhz = Math.round(clamp(1200 + (gpuLoad / 100) * 1400 + (Math.random() - 0.5) * 20, 800, 2800));
      const gpuVoltageV = clamp(0.84 + (gpuLoad / 100) * 0.28 + (Math.random() - 0.5) * 0.015, 0.75, 1.2);
      const netPingMs = clamp(12 + Math.random() * 14, 8, 60);
      const netPingLocalMs = Math.round(clamp(1 + Math.random() * 2, 1, 5));
      const netPingCfMs = Math.round(clamp(11 + Math.random() * 12, 8, 55));
      const netPingGoogleMs = Math.round(clamp(16 + Math.random() * 14, 12, 65));
      const topProcesses = [
        { name: fps > 20 ? 'Cyberpunk2077.exe' : 'System', cpuPct: Number((cpuLoad * 0.62).toFixed(1)), ramMb: Math.round(ramUsedMb * 0.48) },
        { name: 'Discord.exe', cpuPct: Number(clamp(cpuLoad * 0.08 + 1.1, 0.4, 12).toFixed(1)), ramMb: 840 },
        { name: 'chrome.exe', cpuPct: Number(clamp(cpuLoad * 0.07 + 0.9, 0.3, 18).toFixed(1)), ramMb: Math.round(clamp(1420 + Math.sin(phase * 0.3) * 280, 950, 2600)) },
        { name: 'obs64.exe', cpuPct: Number(clamp(cpuLoad * 0.05 + 0.8, 0.2, 9).toFixed(1)), ramMb: Math.round(clamp(880 + Math.cos(phase * 0.2) * 140, 620, 1450)) },
        { name: 'steamwebhelper.exe', cpuPct: Number(clamp(cpuLoad * 0.03 + 0.5, 0.2, 6).toFixed(1)), ramMb: 710 },
        { name: 'explorer.exe', cpuPct: Number(clamp(0.4 + Math.random() * 0.6, 0.2, 3).toFixed(1)), ramMb: 328 },
        { name: 'audiodg.exe', cpuPct: Number(clamp(0.3 + Math.random() * 0.5, 0.1, 2.5).toFixed(1)), ramMb: 118 },
        { name: 'MsMpEng.exe', cpuPct: Number(clamp(0.2 + Math.random() * 0.8, 0.1, 4).toFixed(1)), ramMb: 392 },
      ];

      setTempHistory((hist) => {
        const entry: TempHistorySample = {
          ts: sampleTs,
          cpuTempC,
          gpuTempC,
          gpuHotspotC: nextHotspotC,
          cpuLoad,
          gpuLoad,
          fps,
          frametimeMs,
          fpsLow1,
          fpsLow01,
        };
        const updated = [...hist, entry];
        return updated.length > MAX_TEMP_HISTORY_SAMPLES
          ? updated.slice(updated.length - MAX_TEMP_HISTORY_SAMPLES)
          : updated;
      });

      setTelemetry((prev) => {
        const nextFrametimeHistory = [...(prev.frametimeHistory ?? new Array(36).fill(0)).slice(1), frametimeMs];
        const nextFpsHistory = [...prev.fpsHistory.slice(1), fps];
        const nextCpuTempHistory = [...(prev.cpuTempHistory ?? new Array(16).fill(cpuTempC)).slice(1), cpuTempC];
        const nextGpuTempHistory = [...(prev.gpuTempHistory ?? new Array(16).fill(gpuTempC)).slice(1), gpuTempC];
        const nextGpuVramUsedMb = clamp(2200 + (gpuLoad / 100) * (config.gpuVramTotalMb * 0.68), 1100, config.gpuVramTotalMb);
        const nextGpuVramHistory = [...(prev.gpuVramHistory ?? new Array(32).fill(nextGpuVramUsedMb)).slice(1), nextGpuVramUsedMb];
        const nonZeroFps = nextFpsHistory.filter((v) => v > 0);
        const fpsHigh = nonZeroFps.length ? Math.max(...nonZeroFps) : 0;
        const fpsAvg = nonZeroFps.length
          ? nonZeroFps.reduce((sum, v) => sum + v, 0) / nonZeroFps.length
          : 0;

        return {
          ...prev,
          cpuLoad,
          cpuPowerW: 26 + (cpuLoad / 100) * (config.cpuTdpW - 26),
          cpuTempC,
          cpuPeakTempC: Math.max(prev.cpuPeakTempC, cpuTempC),
          cpuTempHistory: nextCpuTempHistory,
          cpuClockMhz: 3800 + (cpuLoad / 100) * (config.cpuMaxClockMhz - 3800),
          cpuVoltageV,
          cpuFanRpm: 1050 + (cpuLoad / 100) * (config.cpuMaxFanRpm - 1050),

          gpuLoad,
          gpuPowerW: 32 + (gpuLoad / 100) * (config.gpuTdpW - 32),
          gpuTempC,
          gpuHotspotC: nextHotspotC,
          gpuPeakTempC: Math.max(prev.gpuPeakTempC, gpuTempC),
          gpuTempHistory: nextGpuTempHistory,
          gpuClockMhz: 680 + (gpuLoad / 100) * (config.gpuMaxClockMhz - 680),
          gpuMemClockMhz,
          gpuVoltageV,
          gpuFanRpm,
          gpuFanPct,
          gpuVramUsedMb: nextGpuVramUsedMb,
          gpuVramHistory: nextGpuVramHistory,

          ramLoad,
          ramUsedMb,
          ramFreeMb: Math.max(0, config.ramTotalMb - ramUsedMb),

          fps,
          fpsLow1,
          fpsLow01,
          fpsAvg,
          fpsHigh,
          frametimeMs,
          frametimeHistory: nextFrametimeHistory,
          fpsHistory: nextFpsHistory,

          boardTempC: clamp(30 + cpuLoad * 0.14, 28, 52),
          netDownKbs: down,
          netUpKbs: up,
          netPingMs,
          netPingLocalMs,
          netPingCfMs,
          netPingGoogleMs,
          publicIp: prev.publicIp ?? '212.67.230.208',
          netHistoryDown: [...prev.netHistoryDown.slice(1), down],
          netHistoryUp: [...prev.netHistoryUp.slice(1), up],
          diskReadMbs,
          diskWriteMbs,
          driveUsage: config.drives.map((d) => d.usedPercent),
          topProcesses,
        };
      });
    }, Math.max(350, config.refreshMs));

    return () => window.clearInterval(interval);
  }, [lhmOwnsPreview, simProfile, config.refreshMs, config.ramTotalMb, config.cpuTdpW, config.cpuMaxClockMhz, config.cpuMaxFanRpm, config.gpuTdpW, config.gpuMaxClockMhz, config.gpuMaxFanRpm, config.gpuVramTotalMb, config.monitorRefreshHz, config.drives]);

  // Keep drive percentages synced immediately when editing drives
  useEffect(() => {
    setTelemetry((prev) => ({
      ...prev,
      driveUsage: config.drives.map((d) => d.usedPercent),
    }));
  }, [config.drives]);

  // Close fullscreen with Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen]);

  // Record telemetry rows while benchmarking
  useEffect(() => {
    if (!isBenchmarking) return;
    const d = new Date();
    const row: BenchRow = {
      ts: d.toISOString(),
      fps: telemetry.fps,
      frametimeMs: telemetry.frametimeMs ?? (telemetry.fps > 0 ? 1000 / telemetry.fps : 0),
      cpuPct: telemetry.cpuLoad,
      cpuTempC: telemetry.cpuTempC,
      gpuPct: telemetry.gpuLoad,
      gpuTempC: telemetry.gpuTempC,
      vramMb: telemetry.gpuVramUsedMb,
      ramPct: telemetry.ramLoad,
    };
    benchRowsRef.current.push(row);
    setBenchCount(benchRowsRef.current.length);
  }, [isBenchmarking, telemetry]);

  // Play optional audio alarm when CPU or GPU exceeds user-defined temperature limit (15s cooldown)
  useEffect(() => {
    if (config.tempAlertsEnabled === false || !config.tempAlertSound) return;
    const cpuLimit = config.cpuTempLimitC ?? config.tempCritC;
    const gpuLimit = config.gpuTempLimitC ?? config.tempCritC;
    const exceeded =
      telemetry.cpuTempC >= cpuLimit ||
      telemetry.gpuTempC >= gpuLimit ||
      telemetry.gpuHotspotC >= gpuLimit + 12;
    if (!exceeded) return;
    const now = Date.now();
    if (now - lastAlarmAudioRef.current < 15000) return;
    lastAlarmAudioRef.current = now;
    playTempAlarmSound();
  }, [
    telemetry.cpuTempC,
    telemetry.gpuTempC,
    telemetry.gpuHotspotC,
    config.tempAlertsEnabled,
    config.tempAlertSound,
    config.cpuTempLimitC,
    config.gpuTempLimitC,
    config.tempCritC,
    playTempAlarmSound,
  ]);

  const exportBenchmarkCsv = useCallback(() => {
    const rows = benchRowsRef.current;
    if (rows.length === 0) return;
    const header = 'timestamp,fps,frametime_ms,cpu_pct,cpu_temp_c,gpu_pct,gpu_temp_c,vram_mb,ram_pct';
    const body = rows.map((r) =>
      `${r.ts},${r.fps.toFixed(1)},${r.frametimeMs.toFixed(2)},${r.cpuPct.toFixed(1)},${r.cpuTempC.toFixed(1)},${r.gpuPct.toFixed(1)},${r.gpuTempC.toFixed(1)},${Math.round(r.vramMb)},${r.ramPct.toFixed(1)}`
    );
    const csv = [header, ...body].join('\n');
    const now = new Date();
    const pad2 = (n: number) => String(n).padStart(2, '0');
    const fname = `benchmark_${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}_${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}.csv`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fname;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const toggleBenchmark = useCallback(() => {
    if (isBenchmarking) {
      setIsBenchmarking(false);
      if (benchRowsRef.current.length > 0) {
        exportBenchmarkCsv();
      }
    } else {
      benchRowsRef.current = [];
      setBenchCount(0);
      setIsBenchmarking(true);
    }
  }, [isBenchmarking, exportBenchmarkCsv]);

  const generatedFiles = useMemo(() => generateCppProject(config), [config]);

  const handleDownloadZip = useCallback(async () => {
    setIsExporting(true);
    try {
      const zip = new JSZip();
      for (const file of generatedFiles) {
        zip.file(file.path, file.binaryData ?? file.content);
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `PCMonitorStudio_Cpp_${config.width}x${config.height}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      window.setTimeout(() => setIsExporting(false), 300);
    }
  }, [generatedFiles, config.width, config.height]);

  const handleReset = useCallback(() => {
    setConfig(DEFAULT_CONFIG);
    setSimProfile('live');
    setTelemetry(PROFILE_BASELINES.gaming);
    setTempHistory(seedTempHistory(PROFILE_BASELINES.gaming, Math.max(350, DEFAULT_CONFIG.refreshMs)));
    localStorage.removeItem(STORAGE_KEY);
  }, []);

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#05070b] text-zinc-100 lg:overflow-hidden">
      {/* Top Bar Contract: exactly 3 zones separated by gap-8 */}
      <header className="h-14 shrink-0 px-6 flex items-center justify-between gap-8 border-b border-slate-800/70 bg-[#080b12]">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveView('preview');
          }}
          className="text-base font-semibold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
          style={{ fontFamily: '"Outfit", system-ui, sans-serif' }}
        >
          PC Monitor Studio
        </a>

        <nav className="flex items-center gap-6 text-sm font-medium text-slate-400">
          {(
            [
              { id: 'preview', label: 'Vorschau' },
              { id: 'code', label: 'C++-Code' },
              { id: 'guide', label: 'Anleitung' },
            ] as { id: ActiveView; label: string }[]
          ).map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveView(item.id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-cyan-400 text-slate-100'
                    : 'border-transparent hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <button
          onClick={handleDownloadZip}
          disabled={isExporting}
          className="flex items-center gap-2 px-4 py-1.5 text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <FolderArchive size={14} />
          {isExporting ? 'Export...' : 'ZIP herunterladen'}
        </button>
      </header>

      {/* Main Content Area */}
      {activeView === 'preview' && (
        <main className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Sensor Panel Stage */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#04060a]">
            {/* Compact Workspace Toolbar */}
            <div className="h-11 px-4 flex items-center justify-between gap-4 border-b border-slate-800/60 bg-[#070a10] shrink-0">
              <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0">
                <span className="font-mono text-slate-200 tabular-nums whitespace-nowrap">
                  {config.width} × {config.height} px
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate">
                  {config.theme.name}
                </span>
                <span aria-hidden="true">·</span>
                <span className="truncate hidden sm:inline">
                  {config.layoutMode === 'enhanced' ? 'Erweitert' : 'Klassisch'}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="hidden md:flex items-center gap-0.5 p-0.5 rounded bg-slate-950 border border-slate-800/80">
                  {QUICK_PROFILES.map((qp) => {
                    const active = (config.activeQuickProfile ?? 'standard') === qp.id;
                    return (
                      <button
                        key={qp.id}
                        type="button"
                        onClick={() => setConfig((prev) => applyQuickProfile(prev, qp.id as QuickProfileId))}
                        title={qp.description}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                          active ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {qp.label}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={toggleBenchmark}
                  title="Benchmark-Aufnahme starten / stoppen und als CSV exportieren (C++: F9)"
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border rounded transition-colors whitespace-nowrap ${
                    isBenchmarking
                      ? 'bg-rose-500/20 border-rose-500/50 text-rose-300 hover:bg-rose-500/30'
                      : 'text-slate-300 hover:text-slate-100 bg-slate-900/80 hover:bg-slate-800 border-slate-800'
                  }`}
                >
                  {isBenchmarking ? (
                    <>
                      <Square size={11} className="fill-rose-400 text-rose-400" />
                      <span className="font-mono tabular-nums">Stop ({benchCount})</span>
                    </>
                  ) : (
                    <>
                      <Circle size={11} className="text-rose-400" />
                      <span className="hidden sm:inline">CSV-Log</span>
                    </>
                  )}
                </button>
                {!isBenchmarking && benchCount > 0 && (
                  <button
                    type="button"
                    onClick={exportBenchmarkCsv}
                    title="Letztes Benchmark als CSV herunterladen"
                    className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-emerald-300 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 rounded transition-colors whitespace-nowrap"
                  >
                    <Download size={12} />
                    <span className="hidden md:inline">{benchCount}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewMode((m) => (m === 'temps' ? 'panel' : 'temps'))}
                  title="Detaillierten Temperatur-, FPS- und Frametime-Verlauf umschalten"
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border rounded transition-colors whitespace-nowrap ${
                    previewMode === 'temps'
                      ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                      : 'text-slate-300 hover:text-slate-100 bg-slate-900/80 hover:bg-slate-800 border-slate-800'
                  }`}
                >
                  <TrendingUp size={13} />
                  <span className="hidden sm:inline">Verlauf</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode((m) => (m === 'sensors' ? 'panel' : 'sensors'))}
                  title="OpenHardwareMonitor / LibreHardwareMonitor Live-Sensoren (1:1 mit C++)"
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border rounded transition-colors whitespace-nowrap ${
                    previewMode === 'sensors'
                      ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                      : 'text-slate-300 hover:text-slate-100 bg-slate-900/80 hover:bg-slate-800 border-slate-800'
                  }`}
                >
                  <Activity size={13} />
                  <span className="hidden sm:inline">Sensoren</span>
                  {lhmResult?.foundAny && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                  )}
                </button>
                <button
                  onClick={() => {
                    setPreviewMode('panel');
                    setIsFullscreen(true);
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-slate-100 bg-slate-900/80 hover:bg-slate-800 border border-slate-800 rounded transition-colors whitespace-nowrap"
                >
                  <Maximize2 size={13} />
                  Vollbild
                </button>
                <button
                  onClick={() => setShowSidebar((v) => !v)}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-slate-100 bg-slate-900/80 hover:bg-slate-800 border border-slate-800 rounded transition-colors whitespace-nowrap"
                  aria-label="Anpassungsleiste umschalten"
                >
                  {showSidebar ? <PanelRightClose size={13} /> : <PanelRightOpen size={13} />}
                  <span className="hidden sm:inline">{showSidebar ? 'Leiste aus' : 'Anpassen'}</span>
                </button>
              </div>
            </div>

            {/* Panel Viewport */}
            <div className="flex-1 min-h-[340px] lg:min-h-0 p-4 sm:p-5 flex items-center justify-center overflow-hidden">
              {previewMode === 'temps' && !isFullscreen ? (
                <TempHistoryView
                  config={config}
                  samples={tempHistory}
                  isLive={simProfile === 'live' || (lhmPolling && lhmApplyToPreview)}
                  onBack={() => setPreviewMode('panel')}
                  onClear={() => setTempHistory([])}
                />
              ) : previewMode === 'sensors' && !isFullscreen ? (
                <LhmSensorsView
                  config={config}
                  onConfigChange={setConfig}
                  result={lhmResult}
                  status={lhmStatus}
                  error={lhmError}
                  source={lhmSource}
                  lastUpdated={lhmLastUpdated}
                  isPolling={lhmPolling}
                  applyToPreview={lhmApplyToPreview}
                  vramHistory={telemetry.gpuVramHistory}
                  vramTotalMb={lhmResult?.gpuVramTotalMb ?? config.gpuVramTotalMb}
                  onTogglePolling={() => setLhmPolling((v) => !v)}
                  onToggleApplyToPreview={() => setLhmApplyToPreview((v) => !v)}
                  onFetchNow={() => {
                    void fetchLhmData();
                  }}
                  onLoadJsonText={loadLhmJsonText}
                  onClear={() => {
                    setLhmResult(null);
                    setLhmSource('none');
                    setLhmLastUpdated(null);
                    setLhmError(null);
                    setLhmStatus('idle');
                    setLhmPolling(false);
                  }}
                  onBack={() => setPreviewMode('panel')}
                />
              ) : (
                <SensorPanel
                  config={config}
                  telemetry={telemetry}
                  isFullscreen={isFullscreen}
                  isBenchmarking={isBenchmarking}
                  onExitFullscreen={() => setIsFullscreen(false)}
                  onOpenTempHistory={() => setPreviewMode('temps')}
                  onConfigChange={setConfig}
                  onOpenSettings={() => {
                    if (isFullscreen) setIsFullscreen(false);
                    setSidebarTab('design');
                    setShowSidebar(true);
                  }}
                />
              )}
            </div>
          </div>

          {/* Customization Sidebar */}
          {showSidebar && (
            <div className="w-full lg:w-[340px] xl:w-[360px] shrink-0 h-[560px] lg:h-full overflow-hidden">
              <ControlSidebar
                config={config}
                onChange={setConfig}
                onReset={handleReset}
                simProfile={simProfile}
                onSimProfileChange={setSimProfile}
                activeTab={sidebarTab}
                onTabChange={setSidebarTab}
                telemetry={telemetry}
                onTestAlarmSound={playTempAlarmSound}
                onOpenLhmSensors={() => {
                  if (isFullscreen) setIsFullscreen(false);
                  setActiveView('preview');
                  setPreviewMode('sensors');
                }}
              />
            </div>
          )}
        </main>
      )}

      {activeView === 'code' && (
        <main className="flex-1 min-h-0 p-4 sm:p-6 overflow-hidden">
          <CodeExplorer
            files={generatedFiles}
            onDownloadZip={handleDownloadZip}
            isExporting={isExporting}
          />
        </main>
      )}

      {activeView === 'guide' && (
        <main className="flex-1 overflow-y-auto bg-[#07080b]">
          <GuideView
            config={config}
            onDownloadZip={handleDownloadZip}
            isExporting={isExporting}
          />
        </main>
      )}
    </div>
  );
}
