import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  Check,
  ChevronDown,
  Cpu,
  Download,
  Gauge,
  Minus,
  Monitor,
  Palette,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  COLOR_THEMES,
  DESIGN_STYLES,
  QUICK_PROFILES,
  RESOLUTION_PRESETS,
  applyQuickProfile,
  createConfigIni,
  parseConfigIni,
} from '../data/defaults';
import type { BarStyle, BotCardKey, DesignStyle, MonitorConfig, RowKey, SavedProfile, SimProfile, TelemetryData } from '../types/monitor';

const PROFILES_STORAGE_KEY = 'pc-monitor-studio-profiles-v1';

function loadSavedProfiles(): SavedProfile[] {
  try {
    const raw = localStorage.getItem(PROFILES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export type SidebarTabId = 'resolution' | 'sensors' | 'hardware' | 'design' | 'thresholds';

interface ControlSidebarProps {
  config: MonitorConfig;
  onChange: (next: MonitorConfig) => void;
  onReset: () => void;
  simProfile: SimProfile;
  onSimProfileChange: (profile: SimProfile) => void;
  activeTab?: SidebarTabId;
  onTabChange?: (tab: SidebarTabId) => void;
  telemetry?: TelemetryData;
  onTestAlarmSound?: () => void;
  onOpenLhmSensors?: () => void;
}

export function ControlSidebar({
  config,
  onChange,
  onReset,
  simProfile,
  onSimProfileChange,
  activeTab: controlledTab,
  onTabChange,
  telemetry,
  onTestAlarmSound,
  onOpenLhmSensors,
}: ControlSidebarProps) {
  const [internalTab, setInternalTab] = useState<SidebarTabId>('design');
  const [profiles, setProfiles] = useState<SavedProfile[]>(() => loadSavedProfiles());
  const [profileName, setProfileName] = useState('');
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [fpsProfileOpen, setFpsProfileOpen] = useState(false);
  const [fpsToast, setFpsToast] = useState<{ label: string; detail: string } | null>(null);
  const [limitsFilter, setLimitsFilter] = useState<'all' | 'temp' | 'fps' | 'alarms'>('all');
  const [limitsOpen, setLimitsOpen] = useState({
    temp: true,
    load: false,
    fps: true,
    alarms: true,
    sync: false,
  });
  const toggleLimitSection = (k: keyof typeof limitsOpen) =>
    setLimitsOpen((prev) => ({ ...prev, [k]: !prev[k] }));
  const fpsToastTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (fpsToastTimerRef.current !== null) {
        window.clearTimeout(fpsToastTimerRef.current);
      }
    };
  }, []);

  const showFpsProfileToast = (label: string, detail: string) => {
    if (fpsToastTimerRef.current !== null) {
      window.clearTimeout(fpsToastTimerRef.current);
    }
    setFpsToast({ label, detail });
    fpsToastTimerRef.current = window.setTimeout(() => {
      setFpsToast(null);
      fpsToastTimerRef.current = null;
    }, 2600);
  };
  const activeTab = controlledTab ?? internalTab;
  const setActiveTab = (t: SidebarTabId) => {
    setInternalTab(t);
    onTabChange?.(t);
  };

  const persistProfiles = (next: SavedProfile[]) => {
    setProfiles(next);
    try {
      localStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  };

  const saveCurrentProfile = () => {
    const trimmed = profileName.trim() || `Profil ${profiles.length + 1}`;
    const entry: SavedProfile = {
      id: `${Date.now()}`,
      name: trimmed,
      updatedAt: Date.now(),
      config: JSON.parse(JSON.stringify(config)) as MonitorConfig,
    };
    persistProfiles([entry, ...profiles].slice(0, 12));
    setProfileName('');
    setImportStatus(`„${trimmed}“ gespeichert`);
    window.setTimeout(() => setImportStatus(null), 2600);
  };

  const applyProfile = (profile: SavedProfile) => {
    onChange({
      ...config,
      ...profile.config,
      theme: { ...config.theme, ...(profile.config.theme ?? {}) },
      drives: Array.isArray(profile.config.drives) ? profile.config.drives : config.drives,
    });
    setImportStatus(`Profil „${profile.name}“ geladen`);
    window.setTimeout(() => setImportStatus(null), 2400);
  };

  const deleteProfile = (id: string) => {
    persistProfiles(profiles.filter((p) => p.id !== id));
  };

  const handleImportIni = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const { config: imported, appliedKeys } = parseConfigIni(text, config);
      onChange(imported);
      setImportStatus(
        appliedKeys > 0
          ? `${appliedKeys} Einstellungen aus ${file.name} übernommen`
          : `Keine passenden Schlüssel in ${file.name}`
      );
    } catch {
      setImportStatus('Import fehlgeschlagen');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
      window.setTimeout(() => setImportStatus(null), 3500);
    }
  };

  const handlePickBgImage = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange({ ...config, bgImageDataUrl: reader.result, bgImagePath: config.bgImagePath || file.name });
      }
    };
    reader.readAsDataURL(file);
    if (bgFileInputRef.current) bgFileInputRef.current.value = '';
  };

  const update = <K extends keyof MonitorConfig>(key: K, value: MonitorConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const updateTheme = (key: keyof MonitorConfig['theme'], value: string) => {
    onChange({ ...config, theme: { ...config.theme, id: 'custom', name: 'Eigene Farben', [key]: value } });
  };

  const applyDesignStyle = (styleId: DesignStyle) => {
    const preset = DESIGN_STYLES.find((s) => s.id === styleId);
    if (!preset) return;
    const matchedTheme = COLOR_THEMES.find((t) => t.id === preset.themeId) ?? config.theme;
    onChange({
      ...config,
      designStyle: preset.id,
      cardRadius: preset.cardRadius,
      borderWidth: preset.borderWidth,
      barStyle: preset.barStyle,
      paddingScale: preset.paddingScale,
      theme: matchedTheme,
    });
  };

  const updateDrive = (idx: number, field: 'label' | 'totalLabel' | 'usedPercent' | 'freeGb' | 'tempC' | 'enabled', value: string | number | boolean) => {
    const nextDrives = config.drives.map((d, i) => (i === idx ? { ...d, [field]: value } : d));
    update('drives', nextDrives);
  };

  const addDrive = () => {
    if (config.drives.length >= 12) return;
    const usedLetters = new Set(config.drives.map((d) => d.label.charAt(0).toUpperCase()));
    const candidates = 'CDEFGHIJKLMNOPQRSTUVWXYZ';
    let letter = 'H';
    for (const ch of candidates) {
      if (!usedLetters.has(ch)) {
        letter = ch;
        break;
      }
    }
    update('drives', [
      ...config.drives,
      { label: `${letter}:\\`, usedPercent: 22, totalLabel: '2 TB SSD', freeGb: 1450, tempC: 34, enabled: true },
    ]);
  };

  const removeDrive = (idx: number) => {
    if (config.drives.length <= 1) return;
    update('drives', config.drives.filter((_, i) => i !== idx));
  };

  const setAllSensors = (on: boolean) => {
    onChange({
      ...config,
      showClockCard: on,
      showFpsCard: on,
      showCpuCard: on,
      showGpuCard: on,
      showRamCard: on,
      showNetworkCard: on,
      showStorageCard: on,
      showClockDate: true,
      showVolume: on,
      showMotherboard: on,
      showBoardTemp: on,
      showMonitorHz: on,
      showVramTop: on,
      showFpsGraph: on,
      showCpuPower: on,
      showCpuTemp: on,
      showCpuClock: on,
      showCpuFan: on,
      showGpuPower: on,
      showGpuTemp: on,
      showGpuClock: on,
      showGpuFan: on,
      showVramBar: on,
      showPeakValues: on,
      showRamSpec: on,
      showRamUsedFree: on,
      showNetIp: on,
      showNetDown: on,
      showNetUp: on,
      showNetSparkline: on,
      showDriveNames: on,
      showDriveTemps: on,
      showDriveIo: on,
      showGpuFanPct: on,
      showTempSparkline: on,
      drives: config.drives.map((d) => ({ ...d, enabled: true })),
    });
  };

  const applyLayoutTemplate = (template: 'desktop' | 'gaming' | 'portrait' | 'mini') => {
    if (template === 'desktop') {
      onChange({
        ...config,
        width: 1920,
        height: 1080,
        startMiniOverlay: false,
        showClockCard: true,
        showFpsCard: true,
        showCpuCard: true,
        showGpuCard: true,
        showRamCard: true,
        showNetworkCard: true,
        showStorageCard: true,
        showFpsGraph: true,
        showNetSparkline: true,
        showVramBar: true,
        showPeakValues: true,
        showDriveTemps: true,
        showDriveIo: true,
        showGpuFanPct: true,
        showTempSparkline: true,
      });
    } else if (template === 'gaming') {
      onChange({
        ...config,
        width: 1920,
        height: 1080,
        startMiniOverlay: false,
        showClockCard: false,
        showFpsCard: true,
        showCpuCard: true,
        showGpuCard: true,
        showRamCard: false,
        showNetworkCard: false,
        showStorageCard: false,
        showFpsGraph: true,
        showCpuPower: true,
        showCpuTemp: true,
        showCpuClock: true,
        showCpuFan: true,
        showGpuPower: true,
        showGpuTemp: true,
        showGpuClock: true,
        showGpuFan: true,
        showGpuFanPct: true,
        showTempSparkline: true,
        showVramBar: true,
        showPeakValues: true,
      });
    } else if (template === 'portrait') {
      onChange({
        ...config,
        width: 1080,
        height: 1920,
        startMiniOverlay: false,
        showClockCard: true,
        showFpsCard: true,
        showCpuCard: true,
        showGpuCard: true,
        showRamCard: true,
        showNetworkCard: false,
        showStorageCard: true,
        showFpsGraph: true,
        showDriveTemps: true,
        showDriveIo: true,
      });
    } else if (template === 'mini') {
      onChange({
        ...config,
        startMiniOverlay: true,
        alwaysOnTop: true,
        borderless: true,
      });
    }
  };

  const setGamingPreset = () => applyLayoutTemplate('gaming');

  const downloadIni = () => {
    const blob = new Blob([createConfigIni(config)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'config.ini';
    a.click();
    URL.revokeObjectURL(url);
  };

  const tabs: { id: SidebarTabId; label: string; icon: typeof Monitor }[] = [
    { id: 'resolution', label: 'Bild', icon: Monitor },
    { id: 'sensors', label: 'Sensoren', icon: SlidersHorizontal },
    { id: 'hardware', label: 'Hardware', icon: Cpu },
    { id: 'design', label: 'Design', icon: Palette },
    { id: 'thresholds', label: 'Limits', icon: Gauge },
  ];

  return (
    <aside className="relative flex flex-col bg-[#080b12] border-l border-slate-800/80 h-full overflow-hidden">
      {/* Simulation profile strip */}
      <div className="px-4 py-3 border-b border-slate-800/80">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-slate-400">Vorschau-Lastprofil</span>
          <span className="text-[11px] font-mono text-slate-500 tabular-nums">
            {config.width}×{config.height}
          </span>
        </div>
        <div className="grid grid-cols-5 gap-1 bg-slate-950/90 p-1 rounded-md border border-slate-800/80">
          {(
            [
              { id: 'screenshot', label: 'Foto' },
              { id: 'idle', label: 'Idle' },
              { id: 'gaming', label: 'Game' },
              { id: 'stress', label: 'Last' },
              { id: 'live', label: 'Live' },
            ] as { id: SimProfile; label: string }[]
          ).map((p) => (
            <button
              key={p.id}
              onClick={() => onSimProfileChange(p.id)}
              className={`px-1 py-1.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                simProfile === p.id
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Section tabs */}
      <div className="grid grid-cols-5 border-b border-slate-800/80 bg-[#06090f]">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center gap-1 py-2.5 text-[10px] font-medium border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-cyan-400 text-slate-100 bg-slate-900/50'
                  : 'border-transparent text-slate-500 hover:text-slate-300'
              }`}
            >
              <Icon size={14} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable controls */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {activeTab === 'resolution' && (
          <>
            <div className="space-y-2 pb-3 border-b border-zinc-800/80">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-zinc-200">Profile & config.ini</h3>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 transition-colors"
                >
                  <Upload size={12} />
                  Import
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".ini,.txt"
                  className="hidden"
                  onChange={(e) => void handleImportIni(e.target.files?.[0])}
                />
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && saveCurrentProfile()}
                  placeholder="Profilname z.B. Gaming"
                  className="flex-1 min-w-0 px-2 py-1 text-xs bg-zinc-950 border border-zinc-800 rounded text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={saveCurrentProfile}
                  className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-sky-500/20 border border-sky-500/40 text-sky-200 hover:bg-sky-500/30 transition-colors whitespace-nowrap"
                >
                  <Save size={12} />
                  Speichern
                </button>
              </div>
              {importStatus && (
                <div className="text-[11px] text-emerald-400 font-medium">{importStatus}</div>
              )}
              {profiles.length > 0 && (
                <div className="space-y-1 max-h-28 overflow-y-auto pt-0.5">
                  {profiles.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-1.5 px-2 py-1 bg-zinc-950 border border-zinc-800/80 rounded"
                    >
                      <button
                        type="button"
                        onClick={() => applyProfile(p)}
                        className="flex-1 text-left text-[11px] text-zinc-200 hover:text-sky-300 truncate"
                      >
                        {p.name}
                        <span className="text-[10px] font-mono text-zinc-500 ml-1.5">
                          {p.config.width}×{p.config.height}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteProfile(p.id)}
                        className="p-0.5 text-zinc-500 hover:text-red-400"
                        aria-label="Profil löschen"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-xs font-semibold text-zinc-200 mb-2">Layout-Vorlagen</h3>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => applyLayoutTemplate('desktop')}
                  className={`px-2.5 py-1.5 text-[11px] font-medium rounded border transition-colors ${
                    !config.startMiniOverlay && config.showClockCard && config.showStorageCard && config.width >= config.height
                      ? 'bg-sky-500/15 border-sky-400/70 text-sky-200'
                      : 'bg-zinc-900/60 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  Desktop komplett
                </button>
                <button
                  type="button"
                  onClick={() => applyLayoutTemplate('gaming')}
                  className={`px-2.5 py-1.5 text-[11px] font-medium rounded border transition-colors ${
                    !config.startMiniOverlay && !config.showClockCard && config.showFpsCard && config.showGpuCard
                      ? 'bg-sky-500/15 border-sky-400/70 text-sky-200'
                      : 'bg-zinc-900/60 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  Gaming HUD
                </button>
                <button
                  type="button"
                  onClick={() => applyLayoutTemplate('portrait')}
                  className={`px-2.5 py-1.5 text-[11px] font-medium rounded border transition-colors ${
                    !config.startMiniOverlay && config.height > config.width
                      ? 'bg-sky-500/15 border-sky-400/70 text-sky-200'
                      : 'bg-zinc-900/60 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  Hochkant 1080×1920
                </button>
                <button
                  type="button"
                  onClick={() => applyLayoutTemplate('mini')}
                  className={`px-2.5 py-1.5 text-[11px] font-medium rounded border transition-colors ${
                    config.startMiniOverlay
                      ? 'bg-sky-500/15 border-sky-400/70 text-sky-200'
                      : 'bg-zinc-900/60 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  Mini-Overlay (F10)
                </button>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold text-zinc-200 mb-2.5">Auflösung wählen</h3>
              <div className="grid grid-cols-2 gap-1.5">
                {RESOLUTION_PRESETS.map((preset) => {
                  const isActive = config.width === preset.width && config.height === preset.height;
                  return (
                    <button
                      key={`${preset.width}x${preset.height}`}
                      onClick={() => onChange({ ...config, width: preset.width, height: preset.height })}
                      className={`px-2.5 py-2 text-left rounded-md border transition-colors ${
                        isActive
                          ? 'bg-sky-500/15 border-sky-400/70 text-zinc-100'
                          : 'bg-zinc-900/60 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <div className="text-xs font-medium leading-tight truncate">{preset.label}</div>
                      <div className="text-[11px] font-mono text-zinc-400 tabular-nums mt-0.5">
                        {preset.width} × {preset.height}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-800/80">
              <h3 className="text-xs font-semibold text-zinc-200 mb-2.5">Eigene Größe (px)</h3>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="text-[11px] text-zinc-400 block mb-1">Breite</span>
                  <input
                    type="number"
                    min={400}
                    max={7680}
                    step={10}
                    value={config.width}
                    onChange={(e) => update('width', Math.max(400, Math.min(7680, Number(e.target.value) || 1920)))}
                    className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-zinc-950 border border-zinc-800 rounded-md text-zinc-100 focus:outline-none focus:border-sky-500"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-zinc-400 block mb-1">Höhe</span>
                  <input
                    type="number"
                    min={240}
                    max={4320}
                    step={10}
                    value={config.height}
                    onChange={(e) => update('height', Math.max(240, Math.min(4320, Number(e.target.value) || 1080)))}
                    className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-zinc-950 border border-zinc-800 rounded-md text-zinc-100 focus:outline-none focus:border-sky-500"
                  />
                </label>
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-800/80 space-y-3">
              <h3 className="text-xs font-semibold text-zinc-200">Fenster & Verhalten (C++)</h3>

              <label className="block">
                <span className="text-[11px] text-zinc-400 block mb-1">Fenstertitel</span>
                <input
                  type="text"
                  value={config.windowTitle}
                  onChange={(e) => update('windowTitle', e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-800 rounded-md text-zinc-100 focus:outline-none focus:border-sky-500"
                />
              </label>

              <div>
                <span className="text-[11px] text-zinc-400 block mb-1.5">Skalierung bei Größenänderung</span>
                <div className="grid grid-cols-2 gap-1 bg-zinc-950 p-1 rounded-md border border-zinc-800">
                  <button
                    onClick={() => update('scaleMode', 'fit')}
                    className={`py-1.5 text-xs font-medium rounded transition-colors ${
                      config.scaleMode === 'fit' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Einpassen
                  </button>
                  <button
                    onClick={() => update('scaleMode', 'stretch')}
                    className={`py-1.5 text-xs font-medium rounded transition-colors ${
                      config.scaleMode === 'stretch' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Flächenfüllend
                  </button>
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-800/80 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-200">Bildschirm-Platzierung</span>
                  <button
                    type="button"
                    onClick={() => update('snapZone', 'none')}
                    className={`text-[10px] px-1.5 py-0.5 rounded border transition-colors ${
                      (config.snapZone ?? 'none') === 'none'
                        ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                        : 'border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Frei
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {([0, 1, 2] as const).map((mIdx) => {
                    const active = (config.monitorIndex ?? 0) === mIdx;
                    return (
                      <button
                        key={mIdx}
                        type="button"
                        onClick={() => update('monitorIndex', mIdx)}
                        className={`py-1 text-[11px] font-medium rounded border transition-colors ${
                          active
                            ? 'bg-cyan-500/15 border-cyan-400/70 text-cyan-200'
                            : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Monitor {mIdx + 1}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {/* 50 / 50 */}
                  <div className="h-12 p-1 rounded-md bg-zinc-950 border border-zinc-800 flex gap-1">
                    {([
                      { id: 'left_50', w: 'flex-1', label: 'Links 50%' },
                      { id: 'right_50', w: 'flex-1', label: 'Rechts 50%' },
                    ]).map((z) => (
                      <button
                        key={z.id}
                        type="button"
                        title={z.label}
                        onClick={() => update('snapZone', z.id)}
                        className={`${z.w} rounded-[3px] border transition-colors ${
                          config.snapZone === z.id
                            ? 'bg-cyan-400/35 border-cyan-300'
                            : 'bg-zinc-800/80 border-zinc-700 hover:bg-zinc-700'
                        }`}
                      />
                    ))}
                  </div>

                  {/* 67 / 33 */}
                  <div className="h-12 p-1 rounded-md bg-zinc-950 border border-zinc-800 flex gap-1">
                    {([
                      { id: 'left_67', w: 'flex-[2]', label: 'Links 67%' },
                      { id: 'right_33', w: 'flex-[1]', label: 'Rechts 33%' },
                    ]).map((z) => (
                      <button
                        key={z.id}
                        type="button"
                        title={z.label}
                        onClick={() => update('snapZone', z.id)}
                        className={`${z.w} rounded-[3px] border transition-colors ${
                          config.snapZone === z.id
                            ? 'bg-cyan-400/35 border-cyan-300'
                            : 'bg-zinc-800/80 border-zinc-700 hover:bg-zinc-700'
                        }`}
                      />
                    ))}
                  </div>

                  {/* 2x2 Ecken */}
                  <div className="h-12 p-1 rounded-md bg-zinc-950 border border-zinc-800 grid grid-cols-2 grid-rows-2 gap-1">
                    {([
                      { id: 'top_left', label: 'Oben links' },
                      { id: 'top_right', label: 'Oben rechts' },
                      { id: 'bottom_left', label: 'Unten links' },
                      { id: 'bottom_right', label: 'Unten rechts' },
                    ]).map((z) => (
                      <button
                        key={z.id}
                        type="button"
                        title={z.label}
                        onClick={() => update('snapZone', z.id)}
                        className={`rounded-[2px] border transition-colors ${
                          config.snapZone === z.id
                            ? 'bg-cyan-400/35 border-cyan-300'
                            : 'bg-zinc-800/80 border-zinc-700 hover:bg-zinc-700'
                        }`}
                      />
                    ))}
                  </div>

                  {/* 3 Spalten */}
                  <div className="h-12 p-1 rounded-md bg-zinc-950 border border-zinc-800 flex gap-1">
                    {([
                      { id: 'col_left', label: 'Spalte links' },
                      { id: 'col_center', label: 'Spalte Mitte' },
                      { id: 'col_right', label: 'Spalte rechts' },
                    ]).map((z) => (
                      <button
                        key={z.id}
                        type="button"
                        title={z.label}
                        onClick={() => update('snapZone', z.id)}
                        className={`flex-1 rounded-[3px] border transition-colors ${
                          config.snapZone === z.id
                            ? 'bg-cyan-400/35 border-cyan-300'
                            : 'bg-zinc-800/80 border-zinc-700 hover:bg-zinc-700'
                        }`}
                      />
                    ))}
                  </div>

                  {/* 25 / 50 / 25 */}
                  <div className="h-12 p-1 rounded-md bg-zinc-950 border border-zinc-800 flex gap-1">
                    {([
                      { id: 'side_left_25', w: 'flex-[1]', label: 'Rand links 25%' },
                      { id: 'center_50', w: 'flex-[2]', label: 'Mitte 50%' },
                      { id: 'side_right_25', w: 'flex-[1]', label: 'Rand rechts 25%' },
                    ]).map((z) => (
                      <button
                        key={z.id}
                        type="button"
                        title={z.label}
                        onClick={() => update('snapZone', z.id)}
                        className={`${z.w} rounded-[3px] border transition-colors ${
                          config.snapZone === z.id
                            ? 'bg-cyan-400/35 border-cyan-300'
                            : 'bg-zinc-800/80 border-zinc-700 hover:bg-zinc-700'
                        }`}
                      />
                    ))}
                  </div>

                  {/* Oben / Unten */}
                  <div className="h-12 p-1 rounded-md bg-zinc-950 border border-zinc-800 flex flex-col gap-1">
                    {([
                      { id: 'top_50', label: 'Oben 50%' },
                      { id: 'bottom_50', label: 'Unten 50%' },
                    ]).map((z) => (
                      <button
                        key={z.id}
                        type="button"
                        title={z.label}
                        onClick={() => update('snapZone', z.id)}
                        className={`flex-1 rounded-[2px] border transition-colors ${
                          config.snapZone === z.id
                            ? 'bg-cyan-400/35 border-cyan-300'
                            : 'bg-zinc-800/80 border-zinc-700 hover:bg-zinc-700'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => update('snapZone', 'full')}
                  className={`w-full py-1 text-[11px] font-medium rounded border transition-colors ${
                    config.snapZone === 'full'
                      ? 'bg-cyan-500/15 border-cyan-400/70 text-cyan-200'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  Arbeitsbereich voll (mit Taskleiste)
                </button>
              </div>

              <label className="block">
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-zinc-400">Aktualisierungsrate</span>
                  <span className="font-mono text-zinc-200 tabular-nums">{config.refreshMs} ms</span>
                </div>
                <input
                  type="range"
                  min={250}
                  max={3000}
                  step={250}
                  value={config.refreshMs}
                  onChange={(e) => update('refreshMs', Number(e.target.value))}
                  className="w-full"
                />
              </label>

              <label className="block">
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-zinc-400">Ping-Intervall</span>
                  <span className="font-mono text-zinc-200 tabular-nums">{config.pingIntervalSec ?? 30} s</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={300}
                  step={5}
                  value={config.pingIntervalSec ?? 30}
                  onChange={(e) => update('pingIntervalSec', Number(e.target.value))}
                  className="w-full"
                />
              </label>

              <div className="space-y-2 pt-1">
                <ToggleRow label="Rahmenloses Fenster" checked={config.borderless} onChange={(v) => update('borderless', v)} />
                <ToggleRow label="Immer im Vordergrund (F12)" checked={config.alwaysOnTop} onChange={(v) => update('alwaysOnTop', v)} />
                <ToggleRow label="Im Vollbild starten (F11)" checked={config.fullscreenOnStart} onChange={(v) => update('fullscreenOnStart', v)} />
                <ToggleRow label="Mini-Overlay-Modus (F10)" checked={config.startMiniOverlay} onChange={(v) => update('startMiniOverlay', v)} />
                <ToggleRow label="Live-Uhrzeit verwenden" checked={config.useLiveClock} onChange={(v) => update('useLiveClock', v)} />
                <ToggleRow label="Sekunden anzeigen" checked={config.showSeconds} onChange={(v) => update('showSeconds', v)} />
              </div>

              <div className="pt-3 border-t border-zinc-800/80 space-y-2">
                <h4 className="text-[11px] font-semibold text-zinc-300">Windows-Integration (C++)</h4>
                <ToggleRow label="Position & Monitor merken" checked={config.rememberPosition} onChange={(v) => update('rememberPosition', v)} />
                <ToggleRow label="System-Tray-Icon aktivieren" checked={config.enableTrayIcon} onChange={(v) => update('enableTrayIcon', v)} />
                <ToggleRow label="Beim Schließen in Tray" checked={config.closeToTray} onChange={(v) => update('closeToTray', v)} />
                <ToggleRow label="Aus Taskleiste ausblenden (nur Tray)" checked={config.hideFromTaskbar !== false} onChange={(v) => update('hideFromTaskbar', v)} />
                <ToggleRow label="Autostart mit Windows" checked={config.autostartWindows} onChange={(v) => update('autostartWindows', v)} />
                <ToggleRow label="Als Admin starten (SATA-Temps)" checked={config.requireAdmin} onChange={(v) => update('requireAdmin', v)} />
                <ToggleRow label="FPS nur in Spielen (Chrome & Apps aus)" checked={config.fpsGamesOnly !== false} onChange={(v) => update('fpsGamesOnly', v)} />
                <ToggleRow label="Click-Through-Overlay (F8)" checked={Boolean(config.clickThrough)} onChange={(v) => update('clickThrough', v)} />
                <ToggleRow label="Auto-Profil bei Spielstart (C++)" checked={Boolean(config.autoGameProfile)} onChange={(v) => update('autoGameProfile', v)} />
                {config.autoGameProfile && (
                  <SliderRow
                    label="Auto-Gaming Schwelle (GPU %)"
                    value={config.autoGameThresholdPct ?? 45}
                    min={20}
                    max={90}
                    step={5}
                    unit="%"
                    onChange={(v) => update('autoGameThresholdPct', v)}
                  />
                )}
              </div>
            </div>
          </>
        )}

        {activeTab === 'sensors' && (
          <>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-zinc-200">Anzeige auswählen</h3>
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Wähle einzeln, welche Bereiche und Sensoren du sehen willst. Ausgeblendete Karten geben den übrigen automatisch mehr Platz.
              </p>
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setAllSensors(true)}
                  className="px-2.5 py-1.5 text-[11px] font-medium rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 transition-colors"
                >
                  Alles anzeigen
                </button>
                <button
                  type="button"
                  onClick={setGamingPreset}
                  className="px-2.5 py-1.5 text-[11px] font-medium rounded border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 transition-colors"
                >
                  Nur FPS / CPU / GPU
                </button>
              </div>
            </div>

            <SensorGroup
              title="Mainboard & Uhrzeit"
              enabled={config.showClockCard}
              onToggle={(v) => update('showClockCard', v)}
            >
              <ToggleRow label="Datum anzeigen" checked={config.showClockDate} onChange={(v) => update('showClockDate', v)} />
              <ToggleRow label="Lautstärke (Volume)" checked={config.showVolume} onChange={(v) => update('showVolume', v)} />
              <ToggleRow label="Mainboard-Name" checked={config.showMotherboard} onChange={(v) => update('showMotherboard', v)} />
              <ToggleRow label="Mainboard-Temperatur" checked={config.showBoardTemp} onChange={(v) => update('showBoardTemp', v)} />
            </SensorGroup>

            <SensorGroup
              title="FPS & Display"
              enabled={config.showFpsCard}
              onToggle={(v) => update('showFpsCard', v)}
            >
              <ToggleRow label="FPS-Oszilloskop" checked={config.showFpsGraph} onChange={(v) => update('showFpsGraph', v)} />
              <ToggleRow label="Frametime-Graph (ms)" checked={config.showFrametimeGraph !== false} onChange={(v) => update('showFrametimeGraph', v)} />
              <ToggleRow label="0,1% Low FPS" checked={config.showFpsLow01 !== false} onChange={(v) => update('showFpsLow01', v)} />
              <ToggleRow label="Monitor Hz" checked={config.showMonitorHz} onChange={(v) => update('showMonitorHz', v)} />
              <ToggleRow label="VRAM (MB oben)" checked={config.showVramTop} onChange={(v) => update('showVramTop', v)} />
            </SensorGroup>

            <SensorGroup
              title="Prozessor (CPU)"
              enabled={config.showCpuCard}
              onToggle={(v) => update('showCpuCard', v)}
            >
              <ToggleRow label="Leistung (Watt)" checked={config.showCpuPower} onChange={(v) => update('showCpuPower', v)} />
              <ToggleRow label="Temperatur (°C)" checked={config.showCpuTemp} onChange={(v) => update('showCpuTemp', v)} />
              <ToggleRow label="Takt (MHz)" checked={config.showCpuClock} onChange={(v) => update('showCpuClock', v)} />
              <ToggleRow label="Lüfter (RPM)" checked={config.showCpuFan} onChange={(v) => update('showCpuFan', v)} />
              <ToggleRow label="Temp-Verlauf (Diagramm)" checked={config.showTempSparkline} onChange={(v) => update('showTempSparkline', v)} />
              <ToggleRow label="Max-Wert (Peak)" checked={config.showPeakValues} onChange={(v) => update('showPeakValues', v)} />
              <ToggleRow label="Spannung (V)" checked={config.showVoltages === true} onChange={(v) => update('showVoltages', v)} />
            </SensorGroup>

            <SensorGroup
              title="Grafikkarte (GPU)"
              enabled={config.showGpuCard}
              onToggle={(v) => update('showGpuCard', v)}
            >
              <ToggleRow label="Leistung (Watt)" checked={config.showGpuPower} onChange={(v) => update('showGpuPower', v)} />
              <ToggleRow label="Temperatur (°C)" checked={config.showGpuTemp} onChange={(v) => update('showGpuTemp', v)} />
              <ToggleRow label="Takt (MHz)" checked={config.showGpuClock} onChange={(v) => update('showGpuClock', v)} />
              <ToggleRow label="VRAM-Takt (MHz)" checked={config.showMemClock !== false} onChange={(v) => update('showMemClock', v)} />
              <ToggleRow label="Spannung (V)" checked={config.showVoltages === true} onChange={(v) => update('showVoltages', v)} />
              <ToggleRow label="Lüfter (RPM)" checked={config.showGpuFan} onChange={(v) => update('showGpuFan', v)} />
              <ToggleRow label="Lüfter % & Zero-RPM" checked={config.showGpuFanPct} onChange={(v) => update('showGpuFanPct', v)} />
              <ToggleRow label="VRAM-Balken" checked={config.showVramBar} onChange={(v) => update('showVramBar', v)} />
              <ToggleRow label="Hotspot-Temperatur" checked={config.showPeakValues} onChange={(v) => update('showPeakValues', v)} />
            </SensorGroup>

            <SensorGroup
              title="Arbeitsspeicher (RAM)"
              enabled={config.showRamCard}
              onToggle={(v) => update('showRamCard', v)}
            >
              <ToggleRow label="RAM-Typ (z.B. DDR5)" checked={config.showRamSpec} onChange={(v) => update('showRamSpec', v)} />
              <ToggleRow label="Used / Free MB" checked={config.showRamUsedFree} onChange={(v) => update('showRamUsedFree', v)} />
            </SensorGroup>

            <SensorGroup
              title="Netzwerk"
              enabled={config.showNetworkCard}
              onToggle={(v) => update('showNetworkCard', v)}
            >
              <ToggleRow label="IP-Adresse" checked={config.showNetIp} onChange={(v) => update('showNetIp', v)} />
              <ToggleRow label="Download" checked={config.showNetDown} onChange={(v) => update('showNetDown', v)} />
              <ToggleRow label="Upload" checked={config.showNetUp} onChange={(v) => update('showNetUp', v)} />
              <ToggleRow label="Verlauf (Sparkline)" checked={config.showNetSparkline} onChange={(v) => update('showNetSparkline', v)} />
            </SensorGroup>

            <SensorGroup
              title={`Festplatten (${config.drives.filter((d) => d.enabled !== false).length}/${config.drives.length})`}
              enabled={config.showStorageCard}
              onToggle={(v) => update('showStorageCard', v)}
            >
              <ToggleRow label="Namen (HHD/SSD/NVME)" checked={config.showDriveNames} onChange={(v) => update('showDriveNames', v)} />
              <ToggleRow label="Temperatur (°C)" checked={config.showDriveTemps} onChange={(v) => update('showDriveTemps', v)} />
              <ToggleRow label="Lese-/Schreibrate (MB/s)" checked={config.showDriveIo} onChange={(v) => update('showDriveIo', v)} />
              <div className="pt-1 space-y-1 border-t border-zinc-800/70">
                {config.drives.map((drive, idx) => (
                  <ToggleRow
                    key={`${drive.label}-${idx}`}
                    label={`${drive.label} ${drive.totalLabel ? `(${drive.totalLabel})` : ''}`}
                    checked={drive.enabled !== false}
                    onChange={(v) => updateDrive(idx, 'enabled', v)}
                  />
                ))}
              </div>
              <p className="text-[10px] text-zinc-500 leading-relaxed pt-1">
                In der Windows C++-App werden alle angeschlossenen Festplatten automatisch erkannt und lassen sich dort direkt per Zahnrad einzeln an-/abhaken.
              </p>
            </SensorGroup>

            <SensorGroup
              title="Prozesse (Live-Liste)"
              enabled={Boolean(config.showTopProcesses)}
              onToggle={(v) => update('showTopProcesses', v)}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                  <span>Anzahl Zeilen</span>
                  <div className="flex items-center gap-1">
                    {[3, 5, 6, 8].map((n) => {
                      const active = (config.topProcessesCount ?? 5) === n;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => update('topProcessesCount', n)}
                          className={`px-2 py-0.5 text-[10px] font-mono rounded border transition-colors ${
                            active
                              ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                  <span>Sortierung</span>
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'cpu', label: 'CPU-Last' },
                        { id: 'ram', label: 'RAM' },
                      ] as { id: 'cpu' | 'ram'; label: string }[]
                    ).map((opt) => {
                      const active = (config.topProcessesSort ?? 'cpu') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => update('topProcessesSort', opt.id)}
                          className={`px-2 py-0.5 text-[10px] font-medium rounded border transition-colors ${
                            active
                              ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <p className="text-[10px] text-zinc-500 leading-relaxed">
                  Zeigt die ressourcenintensivsten Prozesse mit CPU- und RAM-Balken an (in der Windows-App live alle 3 s aktualisiert).
                </p>
              </div>
            </SensorGroup>
          </>
        )}

        {activeTab === 'hardware' && (
          <>
            <div className="p-3 bg-sky-500/10 border border-sky-500/30 rounded-md space-y-1.5">
              <ToggleRow
                label="Alles automatisch erkennen (C++)"
                checked={config.autoDetectHardware}
                onChange={(v) => update('autoDetectHardware', v)}
              />
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Erkennt GPU (DXGI, PDH, NVML, LHM), CPU, Mainboard, RAM-Takt, Hz, IP und alle Laufwerke automatisch auf deinem Windows-PC.
              </p>
            </div>

            <div className="space-y-2.5 pt-1">
              <h3 className="text-xs font-semibold text-zinc-200">Prozessor (CPU)</h3>
              <FieldInput label="CPU-Name" value={config.cpuName} onChange={(v) => update('cpuName', v)} />
              <div className="grid grid-cols-2 gap-2">
                <NumberField label="Max Takt (MHz)" value={config.cpuMaxClockMhz} onChange={(v) => update('cpuMaxClockMhz', v)} />
                <NumberField label="Max Lüfter (RPM)" value={config.cpuMaxFanRpm} onChange={(v) => update('cpuMaxFanRpm', v)} />
              </div>
            </div>

            <div className="space-y-2.5 pt-3 border-t border-zinc-800/80">
              <h3 className="text-xs font-semibold text-zinc-200">Grafikkarte (GPU)</h3>
              <FieldInput label="GPU-Name" value={config.gpuName} onChange={(v) => update('gpuName', v)} />
              <div className="grid grid-cols-2 gap-2">
                <NumberField label="Max Takt (MHz)" value={config.gpuMaxClockMhz} onChange={(v) => update('gpuMaxClockMhz', v)} />
                <NumberField label="Max Lüfter (RPM)" value={config.gpuMaxFanRpm} onChange={(v) => update('gpuMaxFanRpm', v)} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <NumberField label="VRAM (MB)" value={config.gpuVramTotalMb} onChange={(v) => update('gpuVramTotalMb', v)} />
                <NumberField label="Monitor Hz" value={config.monitorRefreshHz} onChange={(v) => update('monitorRefreshHz', v)} />
              </div>
            </div>

            <div className="space-y-2.5 pt-3 border-t border-zinc-800/80">
              <h3 className="text-xs font-semibold text-zinc-200">System & Netzwerk</h3>
              <FieldInput label="Mainboard" value={config.motherboardName} onChange={(v) => update('motherboardName', v)} />
              <div className="grid grid-cols-2 gap-2">
                <FieldInput label="RAM-Typ" value={config.ramSpec} onChange={(v) => update('ramSpec', v)} />
                <FieldInput label="IP-Adresse" value={config.networkIp} onChange={(v) => update('networkIp', v)} />
              </div>
              <ToggleRow label="IP-Adresse maskieren (Stream/Foto)" checked={config.hideIp} onChange={(v) => update('hideIp', v)} />
            </div>

            <div className="space-y-2.5 pt-3 border-t border-zinc-800/80">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-zinc-200">Speicher-Laufwerke ({config.drives.length})</h3>
                {config.drives.length < 12 && (
                  <button
                    onClick={addDrive}
                    className="flex items-center gap-1 text-[11px] font-medium text-sky-400 hover:text-sky-300"
                  >
                    <Plus size={13} /> Hinzufügen
                  </button>
                )}
              </div>
              {config.drives.map((drive, idx) => (
                <div key={idx} className="p-2.5 bg-zinc-950 border border-zinc-800 rounded-md space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="checkbox"
                      checked={drive.enabled !== false}
                      onChange={(e) => updateDrive(idx, 'enabled', e.target.checked)}
                      title="Laufwerk anzeigen"
                      className="accent-sky-400 shrink-0"
                    />
                    <input
                      type="text"
                      value={drive.label}
                      onChange={(e) => updateDrive(idx, 'label', e.target.value)}
                      className="w-16 px-2 py-1 text-xs font-mono bg-zinc-900 border border-zinc-800 rounded text-zinc-100"
                    />
                    <input
                      type="text"
                      value={drive.totalLabel}
                      onChange={(e) => updateDrive(idx, 'totalLabel', e.target.value)}
                      className="flex-1 px-2 py-1 text-xs bg-zinc-900 border border-zinc-800 rounded text-zinc-100"
                    />
                    {config.drives.length > 1 && (
                      <button
                        onClick={() => removeDrive(idx)}
                        className="p-1 text-zinc-500 hover:text-red-400"
                        aria-label="Laufwerk entfernen"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[11px] text-zinc-400">
                      Belegt %: <span className="font-mono text-zinc-200">{drive.usedPercent}%</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={drive.usedPercent}
                        onChange={(e) => updateDrive(idx, 'usedPercent', Number(e.target.value))}
                        className="w-full mt-1"
                      />
                    </label>
                    <label className="text-[11px] text-zinc-400">
                      Frei (GB)
                      <input
                        type="number"
                        value={drive.freeGb}
                        onChange={(e) => updateDrive(idx, 'freeGb', Number(e.target.value) || 0)}
                        className="w-full mt-1 px-2 py-0.5 text-xs font-mono bg-zinc-900 border border-zinc-800 rounded text-zinc-100"
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>

            <div className="p-3 bg-zinc-950 border border-zinc-800 rounded-md space-y-2.5 mt-2">
              <h3 className="text-xs font-semibold text-zinc-200">OHM / LHM Sensor-Bridge</h3>
              <ToggleRow
                label="LibreHardwareMonitor nutzen"
                checked={config.lhmHttpEnabled !== false}
                onChange={(v) => update('lhmHttpEnabled', v)}
              />
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <FieldInput
                    label="LHM Host"
                    value={config.lhmHost ?? '127.0.0.1'}
                    onChange={(v) => update('lhmHost', v)}
                  />
                </div>
                <NumberField
                  label="Port"
                  value={config.lhmPort ?? 8085}
                  onChange={(v) => update('lhmPort', Math.max(1, Math.min(65535, Math.round(v || 8085))))}
                />
              </div>
              {onOpenLhmSensors && (
                <button
                  type="button"
                  onClick={onOpenLhmSensors}
                  className="w-full py-1.5 px-2.5 text-xs font-medium text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/35 rounded transition-colors"
                >
                  Live-Sensoren öffnen (data.json)
                </button>
              )}
            </div>

            <div className="p-3 bg-zinc-950 border border-zinc-800 rounded-md space-y-2 mt-2">
              <h3 className="text-xs font-semibold text-zinc-200">System-Diagnose (C++)</h3>
              <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
                <div className="px-2 py-1 rounded bg-zinc-900 border border-zinc-800/80 text-zinc-400 truncate">
                  FPS: <span className="text-cyan-300">{telemetry?.fpsSource || 'ETW/RTSS'}</span>
                </div>
                <div className="px-2 py-1 rounded bg-zinc-900 border border-zinc-800/80 text-zinc-400 truncate">
                  GPU: <span className="text-emerald-300">{telemetry?.diagGpuBackend || 'NVML/ADL/LHM'}</span>
                </div>
                <div className="col-span-2 px-2 py-1 rounded bg-zinc-900 border border-zinc-800/80 text-zinc-400 truncate">
                  Bridge:{' '}
                  <span
                    className={
                      telemetry?.diagSensorBridge?.includes('OK')
                        ? 'text-emerald-300'
                        : 'text-zinc-300'
                    }
                  >
                    {telemetry?.diagSensorBridge || (config.lhmHttpEnabled === false ? 'AUS (deaktiviert)' : 'Bereit')}
                  </span>
                </div>
                <div className="px-2 py-1 rounded bg-zinc-900 border border-zinc-800/80 text-zinc-400">
                  Admin: <span className={config.requireAdmin ? 'text-emerald-300' : 'text-amber-300'}>{config.requireAdmin ? 'Ein' : 'Auto/Aus'}</span>
                </div>
                <div className="px-2 py-1 rounded bg-zinc-900 border border-zinc-800/80 text-zinc-400">
                  Hotkeys: <span className="text-zinc-200">F8 / F9</span>
                </div>
              </div>
              <p className="text-[10px] text-zinc-500 leading-relaxed">
                F8 schaltet Click-Through um · F9 startet/stoppt die CSV-Benchmark-Aufnahme in <span className="font-mono text-zinc-300">benchmarks/</span>.
              </p>
            </div>
          </>
        )}

        {activeTab === 'design' && (
          <>
            <div>
              <h3 className="text-xs font-semibold text-slate-200 mb-2">Schnellprofile</h3>
              <div className="grid grid-cols-2 gap-1.5">
                {QUICK_PROFILES.map((p) => {
                  const active = (config.activeQuickProfile ?? 'standard') === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onChange(applyQuickProfile(config, p.id))}
                      className={`px-2.5 py-2 rounded-md border text-left transition-colors ${
                        active
                          ? 'bg-cyan-500/12 border-cyan-400/70 text-zinc-100'
                          : 'bg-zinc-950/60 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <div className="text-xs font-semibold leading-tight">{p.label}</div>
                      <div className="text-[10px] text-zinc-400 mt-0.5 truncate">{p.description}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-800/80">
              <h3 className="text-xs font-semibold text-slate-200 mb-2">Design-Stil</h3>
              <div className="space-y-1.5">
                {DESIGN_STYLES.map((style) => {
                  const active = (config.designStyle ?? 'apex') === style.id;
                  const presetTheme = COLOR_THEMES.find((t) => t.id === style.themeId);
                  return (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() => applyDesignStyle(style.id)}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border text-left transition-colors ${
                        active
                          ? 'bg-cyan-500/12 border-cyan-400/70 text-slate-100'
                          : 'bg-slate-900/45 border-slate-800/80 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold leading-tight truncate">{style.name}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5 truncate">{style.subtitle}</div>
                      </div>
                      {presetTheme && (
                        <span className="flex shrink-0 gap-1">
                          <span className="w-2.5 h-5 rounded-sm" style={{ backgroundColor: presetTheme.cardBg, border: `1px solid ${presetTheme.cardBorder}` }} />
                          <span className="w-2.5 h-5 rounded-sm" style={{ backgroundColor: presetTheme.gaugeAccent }} />
                          <span className="w-2.5 h-5 rounded-sm" style={{ backgroundColor: presetTheme.fpsColor }} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800/80">
              <h3 className="text-xs font-semibold text-slate-200 mb-2">Layout-Modus</h3>
              <div className="grid grid-cols-2 gap-1 bg-slate-950 p-1 rounded-md border border-slate-800">
                <button
                  onClick={() => update('layoutMode', 'classic')}
                  className={`py-1.5 text-xs font-medium rounded transition-colors ${
                    config.layoutMode === 'classic' ? 'bg-slate-800 text-slate-100' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Klassisch
                </button>
                <button
                  onClick={() => update('layoutMode', 'enhanced')}
                  className={`py-1.5 text-xs font-medium rounded transition-colors ${
                    config.layoutMode === 'enhanced' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Erweitert
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                Erweitert ergänzt VRAM-Balken, GPU-Hotspot, Max-Temperaturen, Ping und Netzwerk-Verlauf.
              </p>
            </div>

            <div className="pt-3 border-t border-zinc-800/80">
              <h3 className="text-xs font-semibold text-zinc-200 mb-2">Farbthema</h3>
              <div className="grid grid-cols-2 gap-1.5">
                {COLOR_THEMES.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => update('theme', t)}
                    className={`flex items-center gap-2 px-2.5 py-2 rounded-md border text-left transition-colors ${
                      config.theme.id === t.id
                        ? 'border-sky-400/70 bg-sky-500/10 text-zinc-100'
                        : 'border-zinc-800 bg-zinc-900/50 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <span className="flex shrink-0 gap-0.5">
                      <span className="w-2.5 h-4 rounded-sm" style={{ backgroundColor: t.background, border: `1px solid ${t.cardBorder}` }} />
                      <span className="w-2.5 h-4 rounded-sm" style={{ backgroundColor: t.gaugeAccent }} />
                      <span className="w-2.5 h-4 rounded-sm" style={{ backgroundColor: t.barGood }} />
                    </span>
                    <span className="text-[11px] font-medium truncate">{t.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-800/80">
              <h3 className="text-xs font-semibold text-zinc-200 mb-2">Balken-Stil</h3>
              <div className="grid grid-cols-3 gap-1 bg-zinc-950 p-1 rounded-md border border-zinc-800">
                {(
                  [
                    { id: 'glossy', label: 'Glossy' },
                    { id: 'flat', label: 'Flach' },
                    { id: 'segmented', label: 'Segmente' },
                  ] as { id: BarStyle; label: string }[]
                ).map((s) => (
                  <button
                    key={s.id}
                    onClick={() => update('barStyle', s.id)}
                    className={`py-1.5 text-xs font-medium rounded transition-colors ${
                      config.barStyle === s.id ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-800/80 space-y-2.5">
              <h3 className="text-xs font-semibold text-zinc-200">Einzelfarben</h3>
              <div className="grid grid-cols-2 gap-2">
                <ColorPicker label="Hintergrund" value={config.theme.background} onChange={(v) => updateTheme('background', v)} />
                <ColorPicker label="Rahmen" value={config.theme.cardBorder} onChange={(v) => updateTheme('cardBorder', v)} />
                <ColorPicker label="Gauge-Akzent" value={config.theme.gaugeAccent} onChange={(v) => updateTheme('gaugeAccent', v)} />
                <ColorPicker label="FPS-Zahl" value={config.theme.fpsColor} onChange={(v) => updateTheme('fpsColor', v)} />
                <ColorPicker label="Wert Gut" value={config.theme.barGood} onChange={(v) => updateTheme('barGood', v)} />
                <ColorPicker label="Wert Warnung" value={config.theme.barWarn} onChange={(v) => updateTheme('barWarn', v)} />
                <ColorPicker label="Wert Kritisch" value={config.theme.barCrit} onChange={(v) => updateTheme('barCrit', v)} />
                <ColorPicker label="Upload-Farbe" value={config.theme.netUp} onChange={(v) => updateTheme('netUp', v)} />
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-800/80 space-y-3">
              <SliderRow label="Eckenradius" value={config.cardRadius} min={0} max={28} unit="px" onChange={(v) => update('cardRadius', v)} />
              <SliderRow label="Rahmenstärke" value={config.borderWidth} min={1} max={5} unit="px" onChange={(v) => update('borderWidth', v)} />
              <SliderRow label="Schriftgröße" value={Math.round(config.fontScale * 100)} min={80} max={115} unit="%" onChange={(v) => update('fontScale', v / 100)} />
            </div>

            <div className="pt-3 border-t border-zinc-800/80 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-zinc-200">Transparenz &amp; Deckkraft</h3>
                <span className="text-[10px] font-mono tabular-nums text-zinc-500">
                  {config.bgOpacity ?? 100}% / {config.windowOpacity ?? 100}%
                </span>
              </div>

              <div className="space-y-1">
                <SliderRow
                  label="Hintergrund-Deckkraft"
                  value={config.bgOpacity ?? 100}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('bgOpacity', v)}
                />
                <div className="flex items-center justify-between text-[10px] text-zinc-500">
                  <span>Transparenz: {100 - (config.bgOpacity ?? 100)} %</span>
                  <span>Nur Hintergrund &amp; Karten</span>
                </div>
              </div>

              <div className="space-y-1">
                <SliderRow
                  label="Panel-Deckkraft (gesamt)"
                  value={config.windowOpacity ?? 100}
                  min={20}
                  max={100}
                  unit="%"
                  onChange={(v) => update('windowOpacity', v)}
                />
                <div className="flex items-center justify-between text-[10px] text-zinc-500">
                  <span>Transparenz: {100 - (config.windowOpacity ?? 100)} %</span>
                  <span>Gesamtes Monitor-Panel</span>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: 'Voll', bg: 100, win: 100 },
                  { label: 'Glas', bg: 75, win: 96 },
                  { label: 'Halb', bg: 50, win: 85 },
                  { label: 'Overlay', bg: 25, win: 75 },
                ].map((preset) => {
                  const active = (config.bgOpacity ?? 100) === preset.bg && (config.windowOpacity ?? 100) === preset.win;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => onChange({ ...config, bgOpacity: preset.bg, windowOpacity: preset.win })}
                      className={`py-1 px-1.5 text-[10px] font-medium rounded border transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <ToggleRow
                label="Weichzeichnung (Windows DWM-Blur)"
                checked={config.bgBlur !== false}
                onChange={(v) => update('bgBlur', v)}
              />

              <div className="pt-2 border-t border-zinc-800/60 space-y-2.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-zinc-400">Eigenes Bild (Vorschau)</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => bgFileInputRef.current?.click()}
                        className="px-2 py-1 text-[10px] font-medium rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 transition-colors"
                      >
                        Bild wählen
                      </button>
                      {(config.bgImageDataUrl || config.bgImagePath) && (
                        <button
                          type="button"
                          onClick={() => onChange({ ...config, bgImageDataUrl: '', bgImagePath: '' })}
                          className="px-2 py-1 text-[10px] font-medium rounded border border-zinc-800 bg-zinc-950 hover:bg-zinc-800 text-zinc-400 hover:text-red-300 transition-colors"
                        >
                          Löschen
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    ref={bgFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/bmp"
                    className="hidden"
                    onChange={(e) => handlePickBgImage(e.target.files?.[0])}
                  />
                  <input
                    type="text"
                    value={config.bgImagePath ?? ''}
                    onChange={(e) => update('bgImagePath', e.target.value)}
                    placeholder="Windows-Pfad z.B. C:\Bilder\wall.png"
                    className="w-full px-2 py-1 text-[11px] font-mono bg-zinc-950 border border-zinc-800 rounded text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-sky-500"
                  />
                </div>
                <SliderRow
                  label="Bild-Deckkraft"
                  value={config.bgImageOpacity ?? 35}
                  min={0}
                  max={100}
                  unit="%"
                  onChange={(v) => update('bgImageOpacity', v)}
                />
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-800/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-zinc-200">Karten-Reihenfolge</h3>
                <span className="text-[10px] text-zinc-500">oder Drag & Drop</span>
              </div>
              {(() => {
                const rowOrder: RowKey[] =
                  Array.isArray(config.rowOrder) && config.rowOrder.length === 3 ? config.rowOrder : ['top', 'mid', 'bot'];
                const botOrder: BotCardKey[] =
                  Array.isArray(config.botCardOrder) && config.botCardOrder.length === 3 ? config.botCardOrder : ['ram', 'net', 'storage'];
                const rowLabel: Record<RowKey, string> = { top: 'Uhr / FPS', mid: 'CPU / GPU', bot: 'RAM / Net / Speicher' };
                const botLabel: Record<BotCardKey, string> = { ram: 'RAM', net: 'Netzwerk', storage: 'Speicher' };
                const moveRow = (idx: number, dir: -1 | 1) => {
                  const target = idx + dir;
                  if (target < 0 || target >= rowOrder.length) return;
                  const next = [...rowOrder];
                  [next[idx], next[target]] = [next[target], next[idx]];
                  update('rowOrder', next);
                };
                const moveBot = (idx: number, dir: -1 | 1) => {
                  const target = idx + dir;
                  if (target < 0 || target >= botOrder.length) return;
                  const next = [...botOrder];
                  [next[idx], next[target]] = [next[target], next[idx]];
                  update('botCardOrder', next);
                };
                return (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => update('swapTopRow', !config.swapTopRow)}
                        className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-[11px] font-medium rounded border transition-colors ${
                          config.swapTopRow ? 'bg-cyan-500/12 border-cyan-400/60 text-zinc-100' : 'bg-zinc-950/60 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <ArrowLeftRight size={11} />
                        Uhr ↔ FPS
                      </button>
                      <button
                        type="button"
                        onClick={() => update('swapMidRow', !config.swapMidRow)}
                        className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-[11px] font-medium rounded border transition-colors ${
                          config.swapMidRow ? 'bg-cyan-500/12 border-cyan-400/60 text-zinc-100' : 'bg-zinc-950/60 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        }`}
                      >
                        <ArrowLeftRight size={11} />
                        CPU ↔ GPU
                      </button>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[10px] text-zinc-500 uppercase tracking-wide">Zeilen</div>
                      {rowOrder.map((rk, i) => (
                        <div key={rk} className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-zinc-950/60 border border-zinc-800/90 text-[11px] text-zinc-300">
                          <span className="truncate">{rowLabel[rk]}</span>
                          <span className="flex items-center gap-0.5 shrink-0">
                            <button type="button" disabled={i === 0} onClick={() => moveRow(i, -1)} className="p-0.5 rounded hover:bg-zinc-800 disabled:opacity-25">
                              <ArrowUp size={12} />
                            </button>
                            <button type="button" disabled={i === rowOrder.length - 1} onClick={() => moveRow(i, 1)} className="p-0.5 rounded hover:bg-zinc-800 disabled:opacity-25">
                              <ArrowDown size={12} />
                            </button>
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="space-y-1">
                      <div className="text-[10px] text-zinc-500 uppercase tracking-wide">Untere Reihe</div>
                      <div className="grid grid-cols-3 gap-1">
                        {botOrder.map((bk, i) => (
                          <div key={bk} className="flex flex-col items-center gap-1 px-1 py-1 rounded bg-zinc-950/60 border border-zinc-800/90 text-[10px] text-zinc-300">
                            <span className="truncate font-medium">{botLabel[bk]}</span>
                            <span className="flex items-center gap-1">
                              <button type="button" disabled={i === 0} onClick={() => moveBot(i, -1)} className="p-0.5 rounded hover:bg-zinc-800 disabled:opacity-25">
                                <ArrowLeft size={10} />
                              </button>
                              <button type="button" disabled={i === botOrder.length - 1} onClick={() => moveBot(i, 1)} className="p-0.5 rounded hover:bg-zinc-800 disabled:opacity-25">
                                <ArrowRight size={10} />
                              </button>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="pt-3 border-t border-zinc-800/80 space-y-2">
              <ToggleRow label="Hardware-Icons" checked={config.showIcons} onChange={(v) => update('showIcons', v)} />
              <ToggleRow label="FPS-Oszilloskop" checked={config.showFpsGraph} onChange={(v) => update('showFpsGraph', v)} />
              <ToggleRow label="Netzwerk-Sparkline" checked={config.showNetSparkline} onChange={(v) => update('showNetSparkline', v)} />
              <ToggleRow label="Max-Werte / Hotspot" checked={config.showPeakValues} onChange={(v) => update('showPeakValues', v)} />
              <ToggleRow label="VRAM-Balken" checked={config.showVramBar} onChange={(v) => update('showVramBar', v)} />
            </div>
          </>
        )}

        {activeTab === 'thresholds' && (() => {
          const minScale = 30;
          const maxScale = 105;
          const pct = (v: number) => Math.max(0, Math.min(100, ((v - minScale) / (maxScale - minScale)) * 100));
          const warnPct = pct(config.tempWarnC);
          const critPct = pct(config.tempCritC);
          const cpuLimitC = config.cpuTempLimitC ?? config.tempCritC;
          const gpuLimitC = config.gpuTempLimitC ?? config.tempCritC;
          const cpuNow = telemetry?.cpuTempC ?? 0;
          const gpuNow = telemetry?.gpuTempC ?? 0;
          const cpuExceeded = Boolean(telemetry && cpuNow >= cpuLimitC);
          const gpuExceeded = Boolean(telemetry && (gpuNow >= gpuLimitC || (telemetry.gpuHotspotC ?? 0) >= gpuLimitC + 12));
          const fpsTarget = config.fpsTarget && config.fpsTarget > 0 ? config.fpsTarget : config.monitorRefreshHz;
          const ftWarnMs = config.frametimeWarnMs ?? 16.7;
          const ftCritMs = config.frametimeCritMs ?? 33.3;
          const ftTargetMs = fpsTarget > 0 ? 1000 / fpsTarget : 0;
          const ftMaxScale = Math.max(50, Math.ceil(ftCritMs / 10) * 10 + 10);
          const ftPct = (v: number) => Math.max(0, Math.min(100, (v / ftMaxScale) * 100));
          const ftWarnPct = ftPct(ftWarnMs);
          const ftCritPct = ftPct(ftCritMs);
          const ftNow = telemetry?.frametimeMs ?? (telemetry && telemetry.fps > 0 ? 1000 / telemetry.fps : 0);

          const fpsTargetProfiles = [
            {
              id: 'eco',
              label: 'Eco',
              desc: 'Leise & stromsparend',
              fpsTarget: 60,
              frametimeWarnMs: 18.0,
              frametimeCritMs: 33.3,
              graphSmoothing: 25,
              fpsBelowTargetAlert: true,
            },
            {
              id: 'standard',
              label: 'Standard',
              desc: 'Ausgewogen für Gaming',
              fpsTarget: 144,
              frametimeWarnMs: 16.7,
              frametimeCritMs: 33.3,
              graphSmoothing: 0,
              fpsBelowTargetAlert: false,
            },
            {
              id: 'unlocked',
              label: 'Unlocked',
              desc: 'Maximale Bildrate (High-Hz)',
              fpsTarget: 360,
              frametimeWarnMs: 8.3,
              frametimeCritMs: 16.7,
              graphSmoothing: 0,
              fpsBelowTargetAlert: false,
            },
          ] as const;

          const activeFpsProfile = fpsTargetProfiles.find(
            (p) =>
              Math.round(fpsTarget) === p.fpsTarget &&
              Math.abs(ftWarnMs - p.frametimeWarnMs) < 0.2 &&
              Math.abs(ftCritMs - p.frametimeCritMs) < 0.2 &&
              Math.round(config.graphSmoothing ?? 0) === p.graphSmoothing &&
              Boolean(config.fpsBelowTargetAlert) === p.fpsBelowTargetAlert
          );

          const showTempSec = limitsFilter === 'all' || limitsFilter === 'temp';
          const showFpsSec = limitsFilter === 'all' || limitsFilter === 'fps';
          const showAlarmsSec = limitsFilter === 'all' || limitsFilter === 'alarms';

          return (
          <div className="space-y-2.5">
            {/* Compact sub-filter for Limits / FPS */}
            <div className="grid grid-cols-4 gap-1 p-0.5 bg-zinc-950 border border-zinc-800/90 rounded-md">
              {(
                [
                  { id: 'all', label: 'Alle' },
                  { id: 'temp', label: 'Temp' },
                  { id: 'fps', label: 'FPS' },
                  { id: 'alarms', label: 'Alarm' },
                ] as const
              ).map((item) => {
                const active = limitsFilter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setLimitsFilter(item.id);
                      if (item.id === 'temp') setLimitsOpen((p) => ({ ...p, temp: true }));
                      if (item.id === 'fps') setLimitsOpen((p) => ({ ...p, fps: true }));
                      if (item.id === 'alarms') setLimitsOpen((p) => ({ ...p, alarms: true }));
                    }}
                    className={`py-1 text-[11px] font-medium rounded transition-colors ${
                      active ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {showTempSec && (
            <div className="rounded-md border border-zinc-800/80 bg-zinc-950/60 overflow-hidden">
              <button
                type="button"
                onClick={() => toggleLimitSection('temp')}
                className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-zinc-900/60 transition-colors"
              >
                <span className="text-xs font-semibold text-zinc-200">Temperatur-Grenzwerte</span>
                <span className="flex items-center gap-2">
                  <span className="text-[10px] font-mono tabular-nums text-zinc-500">
                    {config.tempWarnC}° / {config.tempCritC}°C
                  </span>
                  <ChevronDown size={13} className={`text-zinc-500 transition-transform ${limitsOpen.temp ? 'rotate-180' : ''}`} />
                </span>
              </button>
              {limitsOpen.temp && (
              <div className="px-3 pb-3 pt-1 space-y-3 border-t border-zinc-800/70">
              <SliderRow
                label="Warnung (Gelb)"
                value={config.tempWarnC}
                min={45}
                max={85}
                unit="°C"
                onChange={(v) => {
                  const nextCrit = Math.max(config.tempCritC, v + 5);
                  onChange({ ...config, tempWarnC: v, tempCritC: Math.min(100, nextCrit) });
                }}
              />
              <SliderRow
                label="Kritisch (Rot)"
                value={config.tempCritC}
                min={60}
                max={100}
                unit="°C"
                onChange={(v) => {
                  const nextWarn = Math.min(config.tempWarnC, v - 5);
                  onChange({ ...config, tempCritC: v, tempWarnC: Math.max(45, nextWarn) });
                }}
              />

              {/* Visual Temperature Threshold Scale */}
              <div className="pt-1 space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-zinc-500">
                  <span>Visuelle Temperaturskala</span>
                  <span className="font-mono tabular-nums">
                    {minScale}°C – {maxScale}°C
                  </span>
                </div>
                <div className="relative h-3 w-full rounded overflow-hidden bg-zinc-950 border border-zinc-800/90 flex">
                  <div style={{ width: `${warnPct}%`, backgroundColor: config.theme.barGood }} className="h-full opacity-80" />
                  <div style={{ width: `${Math.max(0, critPct - warnPct)}%`, backgroundColor: config.theme.barWarn }} className="h-full opacity-85" />
                  <div style={{ width: `${Math.max(0, 100 - critPct)}%`, backgroundColor: config.theme.barCrit }} className="h-full opacity-90" />
                  {telemetry && (
                    <>
                      <span
                        title={`CPU: ${Math.round(cpuNow)}°C`}
                        className="absolute top-0 bottom-0 w-0.5 bg-white shadow"
                        style={{ left: `calc(${pct(cpuNow)}% - 1px)` }}
                      />
                      <span
                        title={`GPU: ${Math.round(gpuNow)}°C`}
                        className="absolute top-0 bottom-0 w-0.5 bg-sky-200 shadow"
                        style={{ left: `calc(${pct(gpuNow)}% - 1px)` }}
                      />
                    </>
                  )}
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-zinc-500">
                  <span style={{ color: config.theme.barGood }}>Normal &lt;{config.tempWarnC}°C</span>
                  <span style={{ color: config.theme.barWarn }}>Warn {config.tempWarnC}°C</span>
                  <span style={{ color: config.theme.barCrit }}>Krit {config.tempCritC}°C</span>
                </div>
                {telemetry && (
                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums pt-0.5">
                    <span className={cpuExceeded ? 'text-rose-400 font-semibold' : 'text-zinc-400'}>
                      CPU: {Math.round(cpuNow)}°C {cpuExceeded ? '· ALARM' : '· OK'}
                    </span>
                    <span className={gpuExceeded ? 'text-rose-400 font-semibold' : 'text-zinc-400'}>
                      GPU: {Math.round(gpuNow)}°C {gpuExceeded ? '· ALARM' : '· OK'}
                    </span>
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-zinc-800/70 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-zinc-300">Individuelle Alarmlimits</span>
                  <button
                    type="button"
                    onClick={() => onChange({ ...config, cpuTempLimitC: config.tempCritC, gpuTempLimitC: config.tempCritC })}
                    className="text-[10px] text-zinc-500 hover:text-zinc-200 transition-colors"
                  >
                    Sync Krit.
                  </button>
                </div>
                <SliderRow
                  label="CPU-Alarmgrenze"
                  value={cpuLimitC}
                  min={50}
                  max={105}
                  unit="°C"
                  onChange={(v) => update('cpuTempLimitC', v)}
                />
                <SliderRow
                  label="GPU-Alarmgrenze"
                  value={gpuLimitC}
                  min={50}
                  max={105}
                  unit="°C"
                  onChange={(v) => update('gpuTempLimitC', v)}
                />
              </div>
              </div>
              )}
            </div>
            )}

            {showTempSec && (
            <div className="rounded-md border border-zinc-800/80 bg-zinc-950/60 overflow-hidden">
              <button
                type="button"
                onClick={() => toggleLimitSection('load')}
                className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-zinc-900/60 transition-colors"
              >
                <span className="text-xs font-semibold text-zinc-200">Auslastung &amp; Lüfter</span>
                <span className="flex items-center gap-2">
                  <span className="text-[10px] font-mono tabular-nums text-zinc-500">
                    {config.loadWarnPct}/{config.loadCritPct}% · {config.fanWarnRpm}
                  </span>
                  <ChevronDown size={13} className={`text-zinc-500 transition-transform ${limitsOpen.load ? 'rotate-180' : ''}`} />
                </span>
              </button>
              {limitsOpen.load && (
              <div className="px-3 pb-3 pt-2 space-y-3 border-t border-zinc-800/70">
                <div className="space-y-2.5">
                  <div className="text-[11px] font-semibold text-zinc-300">Auslastung (RAM / Load)</div>
                  <SliderRow label="Warnung (Gelb)" value={config.loadWarnPct} min={40} max={90} unit="%" onChange={(v) => update('loadWarnPct', v)} />
                  <SliderRow label="Kritisch (Rot)" value={config.loadCritPct} min={60} max={98} unit="%" onChange={(v) => update('loadCritPct', v)} />
                </div>
                <div className="space-y-2.5 pt-2 border-t border-zinc-800/70">
                  <div className="text-[11px] font-semibold text-zinc-300">Lüfter-Drehzahl (RPM)</div>
                  <SliderRow label="Warnung (Gelb)" value={config.fanWarnRpm} min={800} max={2500} step={100} unit=" RPM" onChange={(v) => update('fanWarnRpm', v)} />
                  <SliderRow label="Kritisch (Rot)" value={config.fanCritRpm} min={1200} max={3200} step={100} unit=" RPM" onChange={(v) => update('fanCritRpm', v)} />
                </div>
              </div>
              )}
            </div>
            )}

            {showFpsSec && (
            <div className="rounded-md border border-zinc-800/80 bg-zinc-950/60 overflow-hidden">
              <button
                type="button"
                onClick={() => toggleLimitSection('fps')}
                className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-zinc-900/60 transition-colors"
              >
                <span className="text-xs font-semibold text-zinc-200">FPS-Ziel &amp; Frametime</span>
                <span className="flex items-center gap-2">
                  <span className="text-[10px] font-mono tabular-nums text-zinc-500">
                    {Math.round(fpsTarget)} FPS · {Math.round(config.graphSmoothing ?? 0)}%
                  </span>
                  <ChevronDown size={13} className={`text-zinc-500 transition-transform ${limitsOpen.fps ? 'rotate-180' : ''}`} />
                </span>
              </button>
              {limitsOpen.fps && (
              <div className="px-3 pb-3 pt-2 space-y-3 border-t border-zinc-800/70">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-400">Monitor-Sync</span>
                <button
                  type="button"
                  onClick={() => update('fpsTarget', Math.max(30, Math.min(360, config.monitorRefreshHz)))}
                  className="text-[10px] text-zinc-500 hover:text-zinc-200 transition-colors"
                >
                  Sync {config.monitorRefreshHz} Hz
                </button>
              </div>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setFpsProfileOpen((o) => !o)}
                  aria-expanded={fpsProfileOpen}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md border border-zinc-800 bg-zinc-950 hover:border-zinc-700 transition-colors text-left"
                >
                  <div className="min-w-0">
                    <div className="text-[10px] text-zinc-500 leading-none mb-1">FPS-Ziel-Profil</div>
                    <div className="text-xs font-medium text-zinc-100 truncate">
                      {activeFpsProfile ? activeFpsProfile.label : 'Benutzerdefiniert'}
                      <span className="ml-1.5 font-mono text-[10px] text-zinc-400">
                        {Math.round(fpsTarget)} FPS
                      </span>
                    </div>
                  </div>
                  <ChevronDown
                    size={14}
                    className={`text-zinc-400 shrink-0 transition-transform ${fpsProfileOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {fpsProfileOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setFpsProfileOpen(false)}
                      aria-hidden="true"
                    />
                    <div
                      role="listbox"
                      className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-md border border-zinc-700 bg-[#0d1118] shadow-xl overflow-hidden py-1"
                    >
                      {fpsTargetProfiles.map((profile) => {
                        const isSelected = activeFpsProfile?.id === profile.id;
                        return (
                          <button
                            key={profile.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              onChange({
                                ...config,
                                fpsTarget: profile.fpsTarget,
                                frametimeWarnMs: profile.frametimeWarnMs,
                                frametimeCritMs: profile.frametimeCritMs,
                                graphSmoothing: profile.graphSmoothing,
                                fpsBelowTargetAlert: profile.fpsBelowTargetAlert,
                              });
                              setFpsProfileOpen(false);
                              showFpsProfileToast(
                                profile.label,
                                `${profile.fpsTarget} FPS · FT ${profile.frametimeWarnMs.toFixed(1)}/${profile.frametimeCritMs.toFixed(1)} ms`
                              );
                            }}
                            className={`w-full px-2.5 py-2 flex items-start justify-between gap-2 text-left transition-colors ${
                              isSelected ? 'bg-zinc-800/80 text-zinc-100' : 'hover:bg-zinc-800/40 text-zinc-300'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold">{profile.label}</span>
                                <span className="text-[10px] font-mono text-zinc-400 tabular-nums">
                                  {profile.fpsTarget} FPS · FT {profile.frametimeWarnMs.toFixed(1)}/{profile.frametimeCritMs.toFixed(1)} ms
                                </span>
                              </div>
                              <div className="text-[10px] text-zinc-500 mt-0.5">{profile.desc}</div>
                            </div>
                            {isSelected && <Check size={13} className="text-zinc-100 shrink-0 mt-0.5" />}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
              <div className="flex items-end gap-1.5">
                <div className="flex-1 min-w-0">
                  <SliderRow
                    label="FPS-Ziel"
                    value={fpsTarget}
                    min={30}
                    max={360}
                    step={1}
                    unit=" FPS"
                    onChange={(v) => update('fpsTarget', v)}
                  />
                </div>
                <div className="flex items-center gap-1 shrink-0 mb-[1px]">
                  <button
                    type="button"
                    onClick={() => update('fpsTarget', Math.max(30, Math.round(fpsTarget) - 1))}
                    disabled={Math.round(fpsTarget) <= 30}
                    title="FPS-Ziel um 1 verringern"
                    aria-label="FPS-Ziel um 1 verringern"
                    className={`h-[26px] w-[26px] flex items-center justify-center rounded-md border transition-colors ${
                      Math.round(fpsTarget) <= 30
                        ? 'border-zinc-800/70 bg-zinc-950/60 text-zinc-600 cursor-default'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-100'
                    }`}
                  >
                    <Minus size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => update('fpsTarget', Math.min(360, Math.round(fpsTarget) + 1))}
                    disabled={Math.round(fpsTarget) >= 360}
                    title="FPS-Ziel um 1 erhöhen"
                    aria-label="FPS-Ziel um 1 erhöhen"
                    className={`h-[26px] w-[26px] flex items-center justify-center rounded-md border transition-colors ${
                      Math.round(fpsTarget) >= 360
                        ? 'border-zinc-800/70 bg-zinc-950/60 text-zinc-600 cursor-default'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-100'
                    }`}
                  >
                    <Plus size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => update('fpsTarget', 60)}
                    disabled={Math.round(fpsTarget) === 60}
                    title="FPS-Ziel auf Standardwert (60 FPS) zurücksetzen"
                    aria-label="FPS-Ziel auf 60 FPS zurücksetzen"
                    className={`h-[26px] w-[26px] flex items-center justify-center rounded-md border transition-colors ${
                      Math.round(fpsTarget) === 60
                        ? 'border-zinc-800/70 bg-zinc-950/60 text-zinc-600 cursor-default'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-100'
                    }`}
                  >
                    <RotateCcw size={12} />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[60, 120, 144, 240].map((preset) => {
                  const active = Math.round(fpsTarget) === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => update('fpsTarget', preset)}
                      className={`py-1 rounded-md border text-[11px] font-mono tabular-nums font-medium transition-colors ${
                        active
                          ? 'bg-zinc-200 text-zinc-950 border-zinc-200'
                          : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:border-zinc-700 hover:text-zinc-200'
                      }`}
                    >
                      {preset} FPS
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-zinc-500 -mt-1.5">
                <span>Ziel-Frametime</span>
                <span className="text-zinc-300">{ftTargetMs.toFixed(1)} ms</span>
              </div>
              <SliderRow
                label="Frametime Warnung (Gelb)"
                value={Number(ftWarnMs.toFixed(1))}
                min={4}
                max={50}
                step={0.1}
                unit=" ms"
                onChange={(v) => {
                  const clean = Number(v.toFixed(1));
                  const nextCrit = Math.max(ftCritMs, Number((clean + 2).toFixed(1)));
                  onChange({ ...config, frametimeWarnMs: clean, frametimeCritMs: Math.min(100, nextCrit) });
                }}
              />
              <SliderRow
                label="Frametime Kritisch (Rot)"
                value={Number(ftCritMs.toFixed(1))}
                min={8}
                max={100}
                step={0.1}
                unit=" ms"
                onChange={(v) => {
                  const clean = Number(v.toFixed(1));
                  const nextWarn = Math.min(ftWarnMs, Number((clean - 2).toFixed(1)));
                  onChange({ ...config, frametimeCritMs: clean, frametimeWarnMs: Math.max(4, nextWarn) });
                }}
              />
              <SliderRow
                label="Glättungsfaktor (Smoothing)"
                value={Math.max(0, Math.min(100, Math.round(config.graphSmoothing ?? 0)))}
                min={0}
                max={100}
                step={5}
                unit="%"
                onChange={(v) => update('graphSmoothing', v)}
              />
              <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-zinc-500 -mt-1.5">
                <span>0% Roh</span>
                <span>50% Ausgewogen</span>
                <span>100% Weich</span>
              </div>
              {(() => {
                const rawWave = [52, 74, 38, 86, 61, 29, 78, 92, 44, 68, 83, 35, 72, 95, 58, 41, 80, 64, 88, 56];
                const smPct = Math.max(0, Math.min(100, Math.round(config.graphSmoothing ?? 0)));
                const alpha = 1 - (smPct / 100) * 0.88;
                const smWave: number[] = [rawWave[0]];
                let prev = rawWave[0];
                for (let i = 1; i < rawWave.length; i++) {
                  prev = smPct <= 0 ? rawWave[i] : alpha * rawWave[i] + (1 - alpha) * prev;
                  smWave.push(prev);
                }
                const w = 240;
                const h = 46;
                const toPts = (arr: number[]) =>
                  arr.map((v, i) => ({
                    x: (i / (arr.length - 1)) * w,
                    y: h - 5 - (v / 100) * (h - 10),
                  }));
                const toPolyline = (pts: { x: number; y: number }[]) =>
                  pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
                const rawPts = toPts(rawWave);
                const smPts = toPts(smWave);
                const rawLine = toPolyline(rawPts);
                const smLine = toPolyline(smPts);
                const smArea = `M ${smPts[0].x.toFixed(1)} ${h} ` + smPts.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ` L ${w} ${h} Z`;
                const accent = config.theme.fpsColor || '#38bdf8';
                return (
                  <div className="p-2 bg-zinc-950 border border-zinc-800/80 rounded-md space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                      <span className="flex items-center gap-1.5 text-zinc-500">
                        <span className="inline-block w-3 border-t border-dashed border-zinc-500" />
                        Roh
                      </span>
                      <span className="flex items-center gap-1.5 text-zinc-200">
                        <span className="inline-block w-3 h-0.5 rounded-full" style={{ backgroundColor: accent }} />
                        Geglättet · {smPct}%
                      </span>
                    </div>
                    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[46px] block" preserveAspectRatio="none">
                      <line x1="0" y1={h * 0.25} x2={w} y2={h * 0.25} stroke="rgba(148,163,184,0.12)" strokeDasharray="2 3" />
                      <line x1="0" y1={h * 0.5} x2={w} y2={h * 0.5} stroke="rgba(148,163,184,0.12)" strokeDasharray="2 3" />
                      <line x1="0" y1={h * 0.75} x2={w} y2={h * 0.75} stroke="rgba(148,163,184,0.12)" strokeDasharray="2 3" />
                      <path d={smArea} fill={accent} fillOpacity="0.14" />
                      <polyline fill="none" stroke="rgba(148,163,184,0.45)" strokeWidth="1.2" strokeDasharray="3 2" points={rawLine} />
                      <polyline fill="none" stroke={accent} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" points={smLine} />
                    </svg>
                  </div>
                );
              })()}
              <div className="space-y-2 pt-2 border-t border-zinc-800/70">
                <ToggleRow
                  label="Warnung unter FPS-Ziel (Farbe & Rahmen)"
                  checked={Boolean(config.fpsBelowTargetAlert)}
                  onChange={(v) => update('fpsBelowTargetAlert', v)}
                />
                {config.fpsBelowTargetAlert && (
                  <div className="space-y-2 pl-2 border-l border-zinc-800">
                    <SliderRow
                      label="Verzögerung (Hysterese)"
                      value={Number((config.fpsAlertDelaySec ?? 2).toFixed(1))}
                      min={0}
                      max={10}
                      step={0.5}
                      unit=" s"
                      onChange={(v) => update('fpsAlertDelaySec', Number(v.toFixed(1)))}
                    />
                    <ToggleRow
                      label="Pulsieren bei FPS-Abfall"
                      checked={Boolean(config.fpsAlertPulse)}
                      onChange={(v) => update('fpsAlertPulse', v)}
                    />
                    <ToggleRow
                      label="Warnton bei FPS-Abfall"
                      checked={Boolean(config.fpsAlertSound)}
                      onChange={(v) => update('fpsAlertSound', v)}
                    />
                  </div>
                )}
              </div>

              <div className="p-2.5 bg-zinc-950 border border-zinc-800/80 rounded-md space-y-1.5">
                <div className="h-2 rounded-full overflow-hidden flex bg-zinc-900">
                  <div style={{ width: `${ftWarnPct}%`, backgroundColor: config.theme.barGood }} />
                  <div style={{ width: `${Math.max(0, ftCritPct - ftWarnPct)}%`, backgroundColor: config.theme.barWarn }} />
                  <div style={{ width: `${Math.max(0, 100 - ftCritPct)}%`, backgroundColor: config.theme.barCrit }} />
                </div>
                <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-zinc-500">
                  <span style={{ color: config.theme.barGood }}>&lt;{ftWarnMs.toFixed(1)} ms</span>
                  <span style={{ color: config.theme.barWarn }}>Warn {ftWarnMs.toFixed(1)}</span>
                  <span style={{ color: config.theme.barCrit }}>Krit {ftCritMs.toFixed(1)}</span>
                </div>
                {telemetry && telemetry.fps > 0 && (
                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums pt-0.5">
                    <span
                      className={
                        config.fpsBelowTargetAlert && telemetry.fps < fpsTarget
                          ? telemetry.fps / fpsTarget < 0.75
                            ? 'text-rose-400 font-semibold'
                            : 'text-amber-300 font-semibold'
                          : 'text-zinc-400'
                      }
                    >
                      FPS: {Math.round(telemetry.fps)} / {fpsTarget}
                      {config.fpsBelowTargetAlert && telemetry.fps < fpsTarget
                        ? ` (−${Math.round(fpsTarget - telemetry.fps)})`
                        : ''}
                    </span>
                    <span
                      className={
                        ftNow >= ftCritMs
                          ? 'text-rose-400 font-semibold'
                          : ftNow >= ftWarnMs
                          ? 'text-amber-300 font-semibold'
                          : 'text-emerald-300'
                      }
                    >
                      FT: {ftNow.toFixed(1)} ms
                    </span>
                  </div>
                )}
              </div>
              </div>
              )}
            </div>
            )}

            {showAlarmsSec && (
            <div className="rounded-md border border-zinc-800/80 bg-zinc-950/60 overflow-hidden">
              <button
                type="button"
                onClick={() => toggleLimitSection('alarms')}
                className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-zinc-900/60 transition-colors"
              >
                <span className="text-xs font-semibold text-zinc-200">Audio- &amp; visuelle Alarme</span>
                <span className="flex items-center gap-2">
                  <span className={`text-[10px] font-mono ${config.tempAlertsEnabled !== false ? 'text-emerald-400' : 'text-zinc-500'}`}>
                    {config.tempAlertsEnabled !== false ? 'Aktiv' : 'Aus'}
                  </span>
                  <ChevronDown size={13} className={`text-zinc-500 transition-transform ${limitsOpen.alarms ? 'rotate-180' : ''}`} />
                </span>
              </button>
              {limitsOpen.alarms && (
              <div className="px-3 pb-3 pt-2 space-y-2 border-t border-zinc-800/70">
              <ToggleRow
                label="Alarme aktiv"
                checked={config.tempAlertsEnabled !== false}
                onChange={(v) => update('tempAlertsEnabled', v)}
              />
              <ToggleRow
                label="Karten-Rahmen hervorheben"
                checked={config.tempAlertHighlight !== false}
                onChange={(v) => update('tempAlertHighlight', v)}
              />
              <ToggleRow
                label="Visuelles Pulsieren (Alarm)"
                checked={config.tempAlertPulse !== false}
                onChange={(v) => update('tempAlertPulse', v)}
              />
              <ToggleRow
                label="Banner / Tray-Meldung (Kritisch)"
                checked={config.tempAlertToast !== false}
                onChange={(v) => update('tempAlertToast', v)}
              />
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="flex-1 min-w-0">
                  <ToggleRow
                    label="Akustischer Alarm (Warnton)"
                    checked={Boolean(config.tempAlertSound)}
                    onChange={(v) => update('tempAlertSound', v)}
                  />
                </div>
                {onTestAlarmSound && (
                  <button
                    type="button"
                    onClick={onTestAlarmSound}
                    title="Warnton testen"
                    className="flex items-center gap-1 px-2 py-1 text-[10px] font-medium rounded border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 transition-colors shrink-0 whitespace-nowrap"
                  >
                    <Volume2 size={11} />
                    Test
                  </button>
                )}
              </div>
              </div>
              )}
            </div>
            )}

            {/* Live C++ & config.ini Parity Inspector */}
            <div className="rounded-md border border-zinc-800/80 bg-zinc-950/60 overflow-hidden">
              <button
                type="button"
                onClick={() => toggleLimitSection('sync')}
                className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-zinc-900/60 transition-colors"
              >
                <span className="text-xs font-semibold text-zinc-200">C++ &amp; config.ini Abgleich</span>
                <span className="flex items-center gap-2">
                  <span className="text-[10px] font-mono text-emerald-400">Synchron</span>
                  <ChevronDown size={13} className={`text-zinc-500 transition-transform ${limitsOpen.sync ? 'rotate-180' : ''}`} />
                </span>
              </button>
              {limitsOpen.sync && (
                <div className="px-3 pb-3 pt-2 space-y-1.5 border-t border-zinc-800/70 font-mono text-[10px] tabular-nums">
                  {[
                    ['fps_target', `${Math.round(fpsTarget)}`],
                    ['frametime_warn_ms', `${ftWarnMs.toFixed(1)}`],
                    ['frametime_crit_ms', `${ftCritMs.toFixed(1)}`],
                    ['graph_smoothing', `${Math.max(0, Math.min(100, Math.round(config.graphSmoothing ?? 0)))}`],
                    ['fps_below_target_alert', config.fpsBelowTargetAlert ? '1' : '0'],
                    ['fps_alert_delay_sec', `${Number((config.fpsAlertDelaySec ?? 2).toFixed(1))}`],
                    ['fps_alert_pulse', config.fpsAlertPulse ? '1' : '0'],
                    ['fps_alert_sound', config.fpsAlertSound ? '1' : '0'],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-2 text-zinc-400">
                      <span className="truncate">{k}</span>
                      <span className="text-emerald-300 shrink-0">{v}</span>
                    </div>
                  ))}
                  <p className="text-[10px] font-sans text-zinc-500 pt-1.5 leading-snug">
                    1:1 identisch mit <span className="font-mono text-zinc-300">config.h</span>, <span className="font-mono text-zinc-300">renderer.cpp</span> und <span className="font-mono text-zinc-300">settings_ui.cpp</span>.
                  </p>
                </div>
              )}
            </div>
          </div>
          );
        })()}
      </div>

      {/* Footer actions */}
      <div className="px-4 py-3 border-t border-zinc-800/90 bg-[#0b0d12] flex items-center gap-2">
        <button
          onClick={downloadIni}
          className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-100 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-md transition-colors whitespace-nowrap"
        >
          <Download size={13} />
          config.ini
        </button>
        <button
          onClick={onReset}
          className="flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-400 hover:text-zinc-100 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-md transition-colors whitespace-nowrap"
          title="Auf Standardwerte zurücksetzen"
        >
          <RotateCcw size={13} />
          Reset
        </button>
      </div>

      {fpsToast && (
        <div
          role="status"
          aria-live="polite"
          onClick={() => setFpsToast(null)}
          className="absolute left-3 right-3 bottom-[58px] z-40 px-3 py-2 rounded-md border border-emerald-500/40 bg-[#0b1318]/95 backdrop-blur-sm shadow-xl flex items-center gap-2.5 cursor-pointer"
        >
          <span className="w-5 h-5 rounded-full bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center shrink-0">
            <Check size={12} className="text-emerald-400" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-zinc-100 leading-tight truncate">
              Profil „{fpsToast.label}“ geladen
            </div>
            <div className="text-[10px] font-mono tabular-nums text-emerald-300/85 leading-tight mt-0.5 truncate">
              {fpsToast.detail}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}

function SensorGroup({
  title,
  enabled,
  onToggle,
  children,
}: {
  title: string;
  enabled: boolean;
  onToggle: (value: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="p-2.5 bg-zinc-950/90 border border-zinc-800/90 rounded-md space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className={`text-xs font-semibold ${enabled ? 'text-zinc-100' : 'text-zinc-500'}`}>
          {title}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={() => onToggle(!enabled)}
          className={`relative w-9 h-5 rounded-full transition-colors shrink-0 ${
            enabled ? 'bg-sky-500' : 'bg-zinc-700'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
              enabled ? 'translate-x-4' : 'translate-x-0'
            }`}
          />
        </button>
      </div>
      {enabled && <div className="pl-2 border-l border-zinc-800 space-y-1.5">{children}</div>}
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-2 py-0.5 cursor-pointer select-none">
      <span className="text-xs text-zinc-300">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-9 h-5 rounded-full transition-colors shrink-0 ${
          checked ? 'bg-sky-500' : 'bg-zinc-700'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </button>
    </label>
  );
}

function FieldInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className="text-[11px] text-zinc-400 block mb-1">{label}</span>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-2.5 py-1.5 text-xs bg-zinc-950 border border-zinc-800 rounded-md text-zinc-100 focus:outline-none focus:border-sky-500"
      />
    </label>
  );
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="text-[11px] text-zinc-400 block mb-1">{label}</span>
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-zinc-950 border border-zinc-800 rounded-md text-zinc-100 focus:outline-none focus:border-sky-500"
      />
    </label>
  );
}

function ColorPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex items-center gap-2 px-2 py-1.5 bg-zinc-950 border border-zinc-800 rounded-md cursor-pointer hover:border-zinc-700">
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer p-0 shrink-0"
      />
      <div className="min-w-0">
        <div className="text-[11px] text-zinc-300 leading-tight truncate">{label}</div>
        <div className="text-[10px] font-mono text-zinc-500 uppercase">{value}</div>
      </div>
    </label>
  );
}

function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <div className="flex justify-between text-[11px] mb-1">
        <span className="text-zinc-400">{label}</span>
        <span className="font-mono text-zinc-200 tabular-nums">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
      />
    </label>
  );
}
