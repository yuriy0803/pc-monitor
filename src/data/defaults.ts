import type { BarStyle, BotCardKey, ColorTheme, DesignStyle, MonitorConfig, QuickProfileId, ResolutionPreset, RowKey, TelemetryData } from '../types/monitor';

export interface DesignStylePreset {
  id: DesignStyle;
  name: string;
  subtitle: string;
  themeId: string;
  cardRadius: number;
  borderWidth: number;
  barStyle: BarStyle;
  paddingScale: number;
}

export const DESIGN_STYLES: DesignStylePreset[] = [
  {
    id: 'apex',
    name: 'Apex Flagship',
    subtitle: 'Tacho-Skala · Glas · Leuchtverlauf',
    themeId: 'apex-obsidian',
    cardRadius: 18,
    borderWidth: 1,
    barStyle: 'flat',
    paddingScale: 1,
  },
  {
    id: 'minimal',
    name: 'Studio Minimal',
    subtitle: 'Ruhig · Feine Ringe · Präzise',
    themeId: 'studio-minimal',
    cardRadius: 14,
    borderWidth: 1,
    barStyle: 'flat',
    paddingScale: 1,
  },
  {
    id: 'industrial',
    name: 'Industrie',
    subtitle: 'Braun-Look · LED-Segmente · Orange',
    themeId: 'braun-signal',
    cardRadius: 4,
    borderWidth: 1,
    barStyle: 'segmented',
    paddingScale: 0.9,
  },
  {
    id: 'glass',
    name: 'Spatial Glass',
    subtitle: 'Doppelring · Milchglas · Mint',
    themeId: 'spatial-glass',
    cardRadius: 22,
    borderWidth: 1,
    barStyle: 'flat',
    paddingScale: 1.05,
  },
  {
    id: 'classic',
    name: 'Klassik OLED',
    subtitle: 'Originales Sensor-Layout',
    themeId: 'oled-classic',
    cardRadius: 12,
    borderWidth: 2,
    barStyle: 'glossy',
    paddingScale: 1,
  },
];

export const RESOLUTION_PRESETS: ResolutionPreset[] = [
  { label: 'Full HD', width: 1920, height: 1080, category: 'Standard' },
  { label: 'QHD 2K', width: 2560, height: 1440, category: 'Monitor' },
  { label: '4K UHD', width: 3840, height: 2160, category: 'Monitor' },
  { label: 'HD Ready', width: 1280, height: 720, category: 'Kompakt' },
  { label: 'Sensor-Panel 7"', width: 1024, height: 600, category: 'Mini-LCD' },
  { label: 'Mini-LCD 5"', width: 800, height: 480, category: 'Mini-LCD' },
  { label: 'Ultrawide', width: 1920, height: 480, category: 'Gehäuse' },
  { label: 'Hochkant 1080', width: 1080, height: 1920, category: 'Vertikal' },
];

export const COLOR_THEMES: ColorTheme[] = [
  {
    id: 'apex-obsidian',
    name: 'Apex Obsidian',
    background: '#05080f',
    cardBg: '#0c111b',
    cardBorder: '#1f2a3c',
    textPrimary: '#f1f5f9',
    textMuted: '#8896ab',
    gaugeTrack: '#192232',
    gaugeAccent: '#22d3ee',
    fpsColor: '#38bdf8',
    barGood: '#34d399',
    barWarn: '#fbbf24',
    barCrit: '#fb7185',
    netDown: '#22d3ee',
    netUp: '#fb923c',
  },
  {
    id: 'studio-minimal',
    name: 'Studio Minimal',
    background: '#090a0d',
    cardBg: '#12141a',
    cardBorder: '#232732',
    textPrimary: '#f4f4f5',
    textMuted: '#8a919e',
    gaugeTrack: '#1d212b',
    gaugeAccent: '#38bdf8',
    fpsColor: '#d9f99d',
    barGood: '#4ade80',
    barWarn: '#facc15',
    barCrit: '#f87171',
    netDown: '#7dd3fc',
    netUp: '#e2e8f0',
  },
  {
    id: 'braun-signal',
    name: 'Braun Signal',
    background: '#111214',
    cardBg: '#17191c',
    cardBorder: '#2d3035',
    textPrimary: '#eceae4',
    textMuted: '#94938e',
    gaugeTrack: '#26282c',
    gaugeAccent: '#ff5a1f',
    fpsColor: '#ff5a1f',
    barGood: '#34a873',
    barWarn: '#e8a838',
    barCrit: '#ff5a1f',
    netDown: '#eceae4',
    netUp: '#ff5a1f',
  },
  {
    id: 'spatial-glass',
    name: 'Spatial Glass',
    background: '#060913',
    cardBg: '#0e1424',
    cardBorder: '#283552',
    textPrimary: '#eef6ff',
    textMuted: '#8ea2c0',
    gaugeTrack: '#1b2640',
    gaugeAccent: '#6ee7b7',
    fpsColor: '#7dd3fc',
    barGood: '#5eead4',
    barWarn: '#fde047',
    barCrit: '#fb7185',
    netDown: '#5eead4',
    netUp: '#818cf8',
  },
  {
    id: 'oled-classic',
    name: 'OLED Klassisch',
    background: '#000000',
    cardBg: '#030304',
    cardBorder: '#3a3d42',
    textPrimary: '#f2f2f2',
    textMuted: '#a6acb3',
    gaugeTrack: '#3b3e42',
    gaugeAccent: '#14b8e8',
    fpsColor: '#f5ee00',
    barGood: '#00d900',
    barWarn: '#f2e400',
    barCrit: '#f01818',
    netDown: '#1de628',
    netUp: '#f55c14',
  },
  {
    id: 'slate-pro',
    name: 'Graphit Pro',
    background: '#0b0e14',
    cardBg: '#121620',
    cardBorder: '#2a3242',
    textPrimary: '#f1f5f9',
    textMuted: '#94a3b8',
    gaugeTrack: '#252d3c',
    gaugeAccent: '#38bdf8',
    fpsColor: '#fbbf24',
    barGood: '#22c55e',
    barWarn: '#eab308',
    barCrit: '#ef4444',
    netDown: '#4ade80',
    netUp: '#fb923c',
  },
  {
    id: 'amd-ember',
    name: 'Ryzen Glut',
    background: '#060506',
    cardBg: '#0d0b0c',
    cardBorder: '#3d2a2a',
    textPrimary: '#f7f3f3',
    textMuted: '#b39ea0',
    gaugeTrack: '#352627',
    gaugeAccent: '#ff5a1f',
    fpsColor: '#ffbf24',
    barGood: '#22c55e',
    barWarn: '#f59e0b',
    barCrit: '#ef233c',
    netDown: '#2dd4bf',
    netUp: '#ff5a1f',
  },
  {
    id: 'nordic-ice',
    name: 'Arktis Blau',
    background: '#04070d',
    cardBg: '#09101a',
    cardBorder: '#243447',
    textPrimary: '#e8f1fa',
    textMuted: '#8ba3bc',
    gaugeTrack: '#1c2a3a',
    gaugeAccent: '#0ea5e9',
    fpsColor: '#7dd3fc',
    barGood: '#10b981',
    barWarn: '#facc15',
    barCrit: '#f43f5e',
    netDown: '#34d399',
    netUp: '#38bdf8',
  },
];

export const DEFAULT_CONFIG: MonitorConfig = {
  windowTitle: 'PC Monitor 1920x1080',
  width: 1920,
  height: 1080,
  scaleMode: 'fit',
  layoutMode: 'enhanced',
  designStyle: 'apex',
  refreshMs: 1000,
  pingIntervalSec: 30,
  alwaysOnTop: false,
  borderless: true,
  fullscreenOnStart: false,
  useLiveClock: true,
  showSeconds: false,
  use24Hour: true,

  autoDetectHardware: true,
  cpuName: 'AMD Ryzen 7 7800X3D',
  cpuMaxClockMhz: 5250,
  cpuMaxFanRpm: 2600,
  cpuTdpW: 120,

  gpuName: 'AMD Radeon RX 7900 XTX 24GB GDDR6',
  gpuMaxClockMhz: 2650,
  gpuMaxFanRpm: 3000,
  gpuVramTotalMb: 24576,
  gpuTdpW: 355,

  ramSpec: 'DDR5-5200',
  ramTotalMb: 32413,

  motherboardName: 'Asus ROG Strix B850-F Gaming WiFi',
  monitorRefreshHz: 144,
  networkIp: '212.67.230.208',
  hideIp: false,

  drives: [
    { label: 'C:\\', usedPercent: 37, totalLabel: '930 GB', freeGb: 589, tempC: 37, enabled: true },
    { label: 'D:\\', usedPercent: 61, totalLabel: 'HHD · 3,6 TB', freeGb: 1464, tempC: 33, enabled: true },
    { label: 'F:\\', usedPercent: 34, totalLabel: 'SSD · 476 GB', freeGb: 316, tempC: 35, enabled: true },
    { label: 'G:\\', usedPercent: 0, totalLabel: 'NVME · 119 GB', freeGb: 119, tempC: 38, enabled: true },
  ],

  tempWarnC: 65,
  tempCritC: 80,
  loadWarnPct: 70,
  loadCritPct: 90,
  fanWarnRpm: 1600,
  fanCritRpm: 2200,
  fpsTarget: 144,
  frametimeWarnMs: 16.7,
  frametimeCritMs: 33.3,
  graphSmoothing: 0,
  fpsBelowTargetAlert: false,
  fpsAlertDelaySec: 2,
  fpsAlertPulse: false,
  fpsAlertSound: false,

  barStyle: 'flat',
  cardRadius: 18,
  borderWidth: 1,
  paddingScale: 1,
  fontScale: 1,
  showIcons: true,
  showFpsGraph: true,
  showNetSparkline: true,
  showPeakValues: true,
  showVramBar: true,

  showClockCard: true,
  showFpsCard: true,
  showCpuCard: true,
  showGpuCard: true,
  showRamCard: true,
  showNetworkCard: true,
  showStorageCard: true,

  showClockDate: true,
  showVolume: true,
  showMotherboard: true,
  showBoardTemp: true,
  showMonitorHz: true,
  showVramTop: true,
  showCpuPower: true,
  showCpuTemp: true,
  showCpuClock: true,
  showCpuFan: true,
  showGpuPower: true,
  showGpuTemp: true,
  showGpuClock: true,
  showGpuFan: true,
  showRamSpec: true,
  showRamUsedFree: true,
  showNetIp: true,
  showNetDown: true,
  showNetUp: true,
  showDriveNames: true,
  showDriveTemps: true,
  showDriveIo: true,
  showGpuFanPct: true,
  showTempSparkline: true,
  showMemClock: true,
  showVoltages: false,
  showFrametimeGraph: true,
  showFpsLow01: true,
  showTopProcesses: true,
  topProcessesCount: 5,
  topProcessesSort: 'cpu',

  tempAlertsEnabled: true,
  tempAlertHighlight: true,
  tempAlertPulse: true,
  tempAlertToast: true,
  tempAlertSound: false,
  cpuTempLimitC: 80,
  gpuTempLimitC: 80,

  swapTopRow: false,
  swapMidRow: false,
  rowOrder: ['top', 'mid', 'bot'],
  botCardOrder: ['ram', 'net', 'storage'],
  activeQuickProfile: 'standard',

  bgOpacity: 100,
  bgBlur: true,
  windowOpacity: 100,
  bgImagePath: '',
  bgImageDataUrl: '',
  bgImageOpacity: 35,

  rememberPosition: true,
  enableTrayIcon: true,
  closeToTray: true,
  hideFromTaskbar: true,
  autostartWindows: false,
  startMiniOverlay: false,
  requireAdmin: false,
  clickThrough: false,
  autoGameProfile: false,
  autoGameThresholdPct: 45,
  fpsGamesOnly: true,
  lhmHttpEnabled: true,
  lhmHost: '127.0.0.1',
  lhmPort: 8085,

  theme: COLOR_THEMES[0],
};

export interface QuickProfilePreset {
  id: QuickProfileId;
  label: string;
  description: string;
}

export const QUICK_PROFILES: QuickProfilePreset[] = [
  { id: 'standard', label: 'Standard', description: 'Alle Karten · Apex Obsidian · 1000 ms' },
  { id: 'gaming', label: 'Gaming', description: 'FPS, CPU & GPU Fokus · 500 ms · Warnungen an' },
  { id: 'idle', label: 'Idle', description: 'Ruhige Übersicht · Studio Minimal · 1500 ms' },
  { id: 'silent', label: 'Silent', description: 'Minimal · Hohe Ruhe · 2000 ms · Kein Toast' },
];

export function applyQuickProfile(config: MonitorConfig, id: QuickProfileId): MonitorConfig {
  const apex = COLOR_THEMES.find((t) => t.id === 'apex-obsidian') ?? config.theme;
  const minimal = COLOR_THEMES.find((t) => t.id === 'studio-minimal') ?? config.theme;
  const ember = COLOR_THEMES.find((t) => t.id === 'amd-ember') ?? config.theme;
  const ice = COLOR_THEMES.find((t) => t.id === 'nordic-ice') ?? config.theme;

  if (id === 'gaming') {
    return {
      ...config,
      activeQuickProfile: 'gaming',
      designStyle: 'apex',
      theme: ember,
      refreshMs: 500,
      layoutMode: 'enhanced',
      showClockCard: false,
      showFpsCard: true,
      showCpuCard: true,
      showGpuCard: true,
      showRamCard: true,
      showNetworkCard: false,
      showStorageCard: false,
      showFpsGraph: true,
      showVramBar: true,
      showPeakValues: true,
      showMemClock: true,
      showVoltages: false,
      showTempSparkline: true,
      tempAlertsEnabled: true,
      tempAlertHighlight: true,
      tempAlertToast: true,
    };
  }
  if (id === 'idle') {
    return {
      ...config,
      activeQuickProfile: 'idle',
      designStyle: 'minimal',
      theme: minimal,
      refreshMs: 1500,
      showClockCard: true,
      showFpsCard: true,
      showCpuCard: true,
      showGpuCard: true,
      showRamCard: true,
      showNetworkCard: true,
      showStorageCard: true,
      showFpsGraph: true,
      showTempSparkline: true,
      tempAlertsEnabled: true,
      tempAlertHighlight: true,
      tempAlertToast: false,
    };
  }
  if (id === 'silent') {
    return {
      ...config,
      activeQuickProfile: 'silent',
      designStyle: 'minimal',
      theme: ice,
      refreshMs: 2000,
      showClockCard: true,
      showFpsCard: false,
      showCpuCard: true,
      showGpuCard: true,
      showRamCard: true,
      showNetworkCard: false,
      showStorageCard: true,
      showTempSparkline: false,
      showVoltages: false,
      tempAlertsEnabled: true,
      tempAlertHighlight: true,
      tempAlertToast: false,
    };
  }
  return {
    ...config,
    activeQuickProfile: 'standard',
    designStyle: 'apex',
    theme: apex,
    refreshMs: 1000,
    layoutMode: 'enhanced',
    showClockCard: true,
    showFpsCard: true,
    showCpuCard: true,
    showGpuCard: true,
    showRamCard: true,
    showNetworkCard: true,
    showStorageCard: true,
    showFpsGraph: true,
    showVramBar: true,
    showPeakValues: true,
    showMemClock: true,
    showVoltages: false,
    showTempSparkline: true,
    tempAlertsEnabled: true,
    tempAlertHighlight: true,
    tempAlertToast: true,
  };
}

export const SCREENSHOT_TELEMETRY: TelemetryData = {
  cpuLoad: 6,
  cpuPowerW: 33.5,
  cpuTempC: 41,
  cpuClockMhz: 5050,
  cpuFanRpm: 2419,
  cpuPeakTempC: 48,
  cpuVoltageV: 1.18,
  cpuTempHistory: [38, 39, 40, 39, 41, 42, 40, 41, 43, 41, 40, 42, 41, 40, 41, 41],

  gpuLoad: 16,
  gpuPowerW: 80.0,
  gpuTempC: 51,
  gpuHotspotC: 59,
  gpuClockMhz: 1461,
  gpuMemClockMhz: 2480,
  gpuVoltageV: 0.92,
  gpuFanRpm: 0,
  gpuFanPct: 0,
  gpuVramUsedMb: 2331,
  gpuVramHistory: [
    2180, 2210, 2195, 2240, 2280, 2255, 2290, 2310, 2285, 2320, 2345, 2315,
    2295, 2330, 2360, 2340, 2310, 2290, 2325, 2350, 2370, 2345, 2330, 2315,
    2305, 2320, 2340, 2355, 2340, 2325, 2338, 2331,
  ],
  gpuPeakTempC: 56,
  gpuTempHistory: [46, 47, 48, 48, 49, 50, 49, 50, 51, 50, 51, 52, 51, 50, 51, 51],

  ramLoad: 33,
  ramUsedMb: 10683,
  ramFreeMb: 21730,

  fps: 0,
  fpsLow1: 0,
  fpsLow01: 0,
  frametimeMs: 0,
  frametimeHistory: new Array(36).fill(0),
  fpsHistory: [
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 0, 2, 3, 2, 1, 1, 2, 1, 0,
  ],

  boardTempC: 30,
  volumePct: 44,

  netDownKbs: 0.2,
  netUpKbs: 0.1,
  netPingMs: 14,
  netPingLocalMs: 1,
  netPingCfMs: 14,
  netPingGoogleMs: 19,
  publicIp: '212.67.230.208',
  netHistoryDown: [0.1, 0.2, 0.3, 0.2, 0.5, 0.2, 0.1, 0.2, 0.4, 0.3, 0.2, 0.2, 0.1, 0.2, 0.3, 0.2],
  netHistoryUp: [0.1, 0.1, 0.2, 0.1, 0.1, 0.2, 0.1, 0.1, 0.1, 0.2, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1],

  diskReadMbs: 14.2,
  diskWriteMbs: 3.6,
  driveUsage: [37, 61, 34, 0],
  topProcesses: [
    { name: 'System', cpuPct: 1.8, ramMb: 192 },
    { name: 'chrome.exe', cpuPct: 1.4, ramMb: 1420 },
    { name: 'Discord.exe', cpuPct: 0.9, ramMb: 485 },
    { name: 'explorer.exe', cpuPct: 0.5, ramMb: 310 },
    { name: 'steamwebhelper.exe', cpuPct: 0.4, ramMb: 640 },
    { name: 'MsMpEng.exe', cpuPct: 0.3, ramMb: 285 },
  ],
};

export const PROFILE_BASELINES: Record<'idle' | 'gaming' | 'stress', TelemetryData> = {
  idle: {
    ...SCREENSHOT_TELEMETRY,
    cpuLoad: 5,
    cpuPowerW: 28.4,
    cpuTempC: 38,
    cpuClockMhz: 3650,
    cpuFanRpm: 1120,
    cpuPeakTempC: 44,
    gpuLoad: 4,
    gpuPowerW: 24.0,
    gpuTempC: 42,
    gpuHotspotC: 48,
    gpuClockMhz: 520,
    gpuFanRpm: 0,
    gpuVramUsedMb: 1240,
    gpuVramHistory: [
      1180, 1200, 1190, 1210, 1225, 1215, 1230, 1240, 1220, 1210, 1235, 1250,
      1240, 1225, 1215, 1230, 1245, 1255, 1240, 1230, 1220, 1235, 1245, 1250,
      1235, 1225, 1230, 1240, 1250, 1245, 1238, 1240,
    ],
    gpuPeakTempC: 46,
    ramLoad: 29,
    ramUsedMb: 9400,
    ramFreeMb: 23013,
    fps: 0,
    fpsLow1: 0,
    fpsHistory: new Array(60).fill(0),
    netDownKbs: 1.4,
    netUpKbs: 0.3,
    netPingMs: 11,
    netPingLocalMs: 1,
    netPingCfMs: 11,
    netPingGoogleMs: 16,
    publicIp: '212.67.230.208',
  },
  gaming: {
    ...SCREENSHOT_TELEMETRY,
    cpuLoad: 48,
    cpuPowerW: 78.6,
    cpuTempC: 67,
    cpuClockMhz: 5050,
    cpuFanRpm: 1780,
    cpuPeakTempC: 72,
    cpuVoltageV: 1.24,
    cpuTempHistory: [54, 58, 62, 61, 65, 67, 64, 68, 69, 66, 67, 70, 68, 66, 67, 67],
    gpuLoad: 96,
    gpuPowerW: 318.4,
    gpuTempC: 69,
    gpuHotspotC: 83,
    gpuClockMhz: 2540,
    gpuMemClockMhz: 2500,
    gpuVoltageV: 1.08,
    gpuFanRpm: 1940,
    gpuFanPct: 65,
    gpuVramUsedMb: 14820,
    gpuVramHistory: [
      12450, 12780, 13040, 13210, 13580, 13720, 13640, 13910, 14120, 14050, 14280, 14460,
      14320, 14190, 14410, 14630, 14790, 14650, 14510, 14740, 14920, 15110, 14980, 14830,
      14690, 14880, 15020, 14910, 14760, 14850, 14890, 14820,
    ],
    gpuPeakTempC: 71,
    gpuTempHistory: [58, 60, 63, 65, 66, 68, 67, 69, 70, 68, 69, 71, 69, 68, 69, 69],
    ramLoad: 64,
    ramUsedMb: 20744,
    ramFreeMb: 11669,
    fps: 142,
    fpsLow1: 118,
    fpsLow01: 96,
    frametimeMs: 7.0,
    frametimeHistory: [
      7.4, 7.1, 6.9, 7.2, 7.0, 6.8, 7.3, 7.6, 8.2, 7.1, 6.9, 7.0,
      7.2, 6.8, 7.1, 7.5, 7.2, 7.0, 6.9, 7.3, 7.9, 7.1, 6.8, 6.9,
      7.2, 7.4, 7.0, 6.9, 7.1, 7.5, 8.4, 7.0, 6.9, 7.1, 6.9, 7.0,
    ],
    fpsHistory: [
      128, 134, 138, 141, 139, 144, 142, 136, 131, 140, 143, 142, 138, 144, 141,
      137, 139, 142, 144, 140, 135, 141, 143, 144, 138, 139, 142, 140, 136, 143,
      144, 141, 139, 142, 144, 137, 133, 140, 143, 142, 144, 139, 141, 143, 142,
      140, 138, 144, 143, 141, 142, 139, 144, 142, 140, 143, 141, 142, 144, 142,
    ],
    boardTempC: 39,
    netDownKbs: 1840.5,
    netUpKbs: 215.8,
    netPingMs: 22,
    netPingLocalMs: 2,
    netPingCfMs: 22,
    netPingGoogleMs: 27,
    publicIp: '212.67.230.208',
    netHistoryDown: [1200, 1500, 1800, 1400, 2100, 1950, 1620, 1780, 2240, 1890, 1740, 1920, 1840, 2050, 1790, 1840],
    netHistoryUp: [180, 205, 190, 220, 240, 198, 210, 230, 195, 225, 212, 208, 218, 222, 205, 215],
    diskReadMbs: 248.5,
    diskWriteMbs: 62.4,
    topProcesses: [
      { name: 'Cyberpunk2077.exe', cpuPct: 38.4, ramMb: 11240 },
      { name: 'Discord.exe', cpuPct: 3.1, ramMb: 840 },
      { name: 'chrome.exe', cpuPct: 2.2, ramMb: 1680 },
      { name: 'obs64.exe', cpuPct: 1.8, ramMb: 920 },
      { name: 'steamwebhelper.exe', cpuPct: 1.2, ramMb: 710 },
      { name: 'audiodg.exe', cpuPct: 0.6, ramMb: 112 },
    ],
  },
  stress: {
    ...SCREENSHOT_TELEMETRY,
    cpuLoad: 99,
    cpuPowerW: 118.2,
    cpuTempC: 84,
    cpuClockMhz: 4920,
    cpuFanRpm: 2540,
    cpuPeakTempC: 86,
    cpuVoltageV: 1.31,
    gpuLoad: 100,
    gpuPowerW: 352.8,
    gpuTempC: 82,
    gpuHotspotC: 97,
    gpuClockMhz: 2610,
    gpuMemClockMhz: 2600,
    gpuVoltageV: 1.14,
    gpuFanRpm: 2880,
    gpuVramUsedMb: 21460,
    gpuVramHistory: [
      18920, 19340, 19680, 20120, 20450, 20310, 20690, 20940, 21120, 21040, 21280, 21410,
      21320, 21540, 21680, 21510, 21390, 21620, 21780, 21640, 21490, 21580, 21720, 21610,
      21440, 21560, 21690, 21590, 21480, 21520, 21490, 21460,
    ],
    gpuPeakTempC: 83,
    ramLoad: 89,
    ramUsedMb: 28848,
    ramFreeMb: 3565,
    fps: 112,
    fpsLow1: 88,
    fpsLow01: 71,
    frametimeMs: 8.9,
    frametimeHistory: [
      8.5, 8.8, 9.1, 8.6, 9.4, 8.9, 8.7, 9.5, 9.2, 8.8, 8.9, 9.3,
      9.0, 8.7, 9.1, 9.3, 8.9, 8.8, 9.6, 9.1, 8.8, 8.9, 9.2, 9.4,
      9.0, 8.9, 9.3, 9.1, 8.8, 9.0, 9.2, 8.9, 8.7, 9.1, 9.0, 8.9,
    ],
    fpsHistory: [
      118, 114, 110, 116, 108, 112, 115, 106, 109, 114, 112, 107, 111, 115, 110,
      108, 112, 113, 105, 110, 114, 112, 109, 107, 111, 113, 110, 112, 108, 114,
      111, 109, 112, 113, 107, 106, 110, 114, 112, 111, 108, 113, 110, 112, 114,
      109, 107, 111, 113, 112, 110, 108, 112, 114, 111, 109, 113, 112, 110, 112,
    ],
    boardTempC: 46,
    netDownKbs: 48200.4,
    netUpKbs: 9410.2,
    netPingMs: 38,
    netPingLocalMs: 3,
    netPingCfMs: 38,
    netPingGoogleMs: 44,
    publicIp: '212.67.230.208',
    netHistoryDown: [35000, 41000, 44000, 49000, 46000, 51000, 48000, 45000, 47000, 50000, 49500, 46800, 48200, 47400, 49100, 48200],
    netHistoryUp: [7800, 8200, 9100, 8800, 9600, 9400, 8900, 9200, 9500, 9800, 9100, 9300, 9400, 9200, 9500, 9410],
    topProcesses: [
      { name: 'FurMark.exe', cpuPct: 49.2, ramMb: 4210 },
      { name: 'Cinebench.exe', cpuPct: 46.8, ramMb: 18900 },
      { name: 'obs64.exe', cpuPct: 2.9, ramMb: 1620 },
      { name: 'chrome.exe', cpuPct: 1.9, ramMb: 1940 },
      { name: 'Discord.exe', cpuPct: 1.4, ramMb: 860 },
      { name: 'HWiNFO64.exe', cpuPct: 0.8, ramMb: 248 },
    ],
  },
};

export function createConfigIni(config: MonitorConfig): string {
  const drivesIni = config.drives
    .map(
      (d, i) => `drive${i}_label=${d.label}
drive${i}_name=${d.totalLabel}`
    )
    .join('\n');

  return `; PC Monitor Studio C++ Konfiguration
; Änderungen werden beim Neustart oder per Taste [R] live neu geladen!

[Window]
title=${config.windowTitle}
width=${config.width}
height=${config.height}
scale_mode=${config.scaleMode}
borderless=${config.borderless ? 1 : 0}
always_on_top=${config.alwaysOnTop ? 1 : 0}
fullscreen=${config.fullscreenOnStart ? 1 : 0}
refresh_ms=${config.refreshMs}

[Layout]
mode=${config.layoutMode}
design_style=${config.designStyle ?? 'apex'}
show_icons=${config.showIcons ? 1 : 0}
show_fps_graph=${config.showFpsGraph ? 1 : 0}
show_net_sparkline=${config.showNetSparkline ? 1 : 0}
show_peak_values=${config.showPeakValues ? 1 : 0}
show_vram_bar=${config.showVramBar ? 1 : 0}
show_seconds=${config.showSeconds ? 1 : 0}
hide_ip=${config.hideIp ? 1 : 0}
show_clock_card=${config.showClockCard ? 1 : 0}
show_fps_card=${config.showFpsCard ? 1 : 0}
show_cpu_card=${config.showCpuCard ? 1 : 0}
show_gpu_card=${config.showGpuCard ? 1 : 0}
show_ram_card=${config.showRamCard ? 1 : 0}
show_network_card=${config.showNetworkCard ? 1 : 0}
show_storage_card=${config.showStorageCard ? 1 : 0}
show_clock_date=${config.showClockDate ? 1 : 0}
show_volume=${config.showVolume ? 1 : 0}
show_motherboard=${config.showMotherboard ? 1 : 0}
show_board_temp=${config.showBoardTemp ? 1 : 0}
show_monitor_hz=${config.showMonitorHz ? 1 : 0}
show_vram_top=${config.showVramTop ? 1 : 0}
show_cpu_power=${config.showCpuPower ? 1 : 0}
show_cpu_temp=${config.showCpuTemp ? 1 : 0}
show_cpu_clock=${config.showCpuClock ? 1 : 0}
show_cpu_fan=${config.showCpuFan ? 1 : 0}
show_gpu_power=${config.showGpuPower ? 1 : 0}
show_gpu_temp=${config.showGpuTemp ? 1 : 0}
show_gpu_clock=${config.showGpuClock ? 1 : 0}
show_gpu_fan=${config.showGpuFan ? 1 : 0}
show_ram_spec=${config.showRamSpec ? 1 : 0}
show_ram_used_free=${config.showRamUsedFree ? 1 : 0}
show_net_ip=${config.showNetIp ? 1 : 0}
show_net_down=${config.showNetDown ? 1 : 0}
show_net_up=${config.showNetUp ? 1 : 0}
show_drive_names=${config.showDriveNames ? 1 : 0}
show_drive_temps=${config.showDriveTemps ? 1 : 0}
show_drive_io=${config.showDriveIo ? 1 : 0}
show_gpu_fan_pct=${config.showGpuFanPct ? 1 : 0}
show_temp_sparkline=${config.showTempSparkline ? 1 : 0}
show_mem_clock=${config.showMemClock !== false ? 1 : 0}
show_voltages=${config.showVoltages === true ? 1 : 0}
show_frametime_graph=${config.showFrametimeGraph !== false ? 1 : 0}
show_fps_low01=${config.showFpsLow01 !== false ? 1 : 0}
show_top_processes=${config.showTopProcesses ? 1 : 0}
top_processes_count=${config.topProcessesCount ?? 5}
top_processes_sort=${config.topProcessesSort ?? 'cpu'}
swap_top_row=${config.swapTopRow ? 1 : 0}
swap_mid_row=${config.swapMidRow ? 1 : 0}
row_order=${(config.rowOrder ?? ['top', 'mid', 'bot']).join(',')}
bot_order=${(config.botCardOrder ?? ['ram', 'net', 'storage']).join(',')}
quick_profile=${config.activeQuickProfile ?? 'standard'}
hidden_drives=${config.drives.filter((d) => d.enabled === false).map((d) => d.label.replace(/\\+$/, '')).join(',')}
card_radius=${config.cardRadius}
border_width=${config.borderWidth}
bar_style=${config.barStyle}
padding_scale=${config.paddingScale.toFixed(2)}
font_scale=${config.fontScale.toFixed(2)}
bg_image_path=${config.bgImagePath ?? ''}
bg_image_opacity=${config.bgImageOpacity ?? 35}

[Hardware]
; auto_detect=1 erkennt CPU, GPU, VRAM, RAM, Mainboard, Hz, IP und ALLE Laufwerke automatisch!
; Bei auto_detect=0 werden die manuell eingetragenen Namen unten verwendet.
auto_detect=${config.autoDetectHardware ? 1 : 0}
cpu_name=${config.autoDetectHardware ? '' : config.cpuName}
cpu_max_clock_mhz=${config.autoDetectHardware ? 0 : config.cpuMaxClockMhz}
cpu_max_fan_rpm=${config.cpuMaxFanRpm}
cpu_tdp_w=${config.cpuTdpW}
gpu_name=${config.autoDetectHardware ? '' : config.gpuName}
gpu_max_clock_mhz=${config.autoDetectHardware ? 0 : config.gpuMaxClockMhz}
gpu_max_fan_rpm=${config.gpuMaxFanRpm}
gpu_vram_total_mb=${config.autoDetectHardware ? 0 : config.gpuVramTotalMb}
gpu_tdp_w=${config.gpuTdpW}
ram_spec=${config.autoDetectHardware ? '' : config.ramSpec}
motherboard_name=${config.autoDetectHardware ? '' : config.motherboardName}
monitor_refresh_hz=${config.autoDetectHardware ? 0 : config.monitorRefreshHz}
custom_ip=${config.autoDetectHardware ? '' : config.networkIp}
${config.autoDetectHardware ? '; Laufwerke werden automatisch erkannt (z.B. C:\\, D:\\, E:\\)' : drivesIni}

[Thresholds]
temp_warn_c=${config.tempWarnC}
temp_crit_c=${config.tempCritC}
load_warn_pct=${config.loadWarnPct}
load_crit_pct=${config.loadCritPct}
fan_warn_rpm=${config.fanWarnRpm}
fan_crit_rpm=${config.fanCritRpm}
fps_target=${Math.max(30, Math.min(360, Math.round(config.fpsTarget ?? config.monitorRefreshHz ?? 144)))}
frametime_warn_ms=${(config.frametimeWarnMs ?? 16.7).toFixed(1)}
frametime_crit_ms=${(config.frametimeCritMs ?? 33.3).toFixed(1)}
graph_smoothing=${Math.max(0, Math.min(100, Math.round(config.graphSmoothing ?? 0)))}
fps_below_target_alert=${config.fpsBelowTargetAlert ? 1 : 0}
fps_alert_delay_sec=${Math.max(0, Math.min(10, Number((config.fpsAlertDelaySec ?? 2).toFixed(1))))}
fps_alert_pulse=${config.fpsAlertPulse ? 1 : 0}
fps_alert_sound=${config.fpsAlertSound ? 1 : 0}
temp_alerts_enabled=${config.tempAlertsEnabled !== false ? 1 : 0}
temp_alert_highlight=${config.tempAlertHighlight !== false ? 1 : 0}
temp_alert_pulse=${config.tempAlertPulse !== false ? 1 : 0}
temp_alert_toast=${config.tempAlertToast !== false ? 1 : 0}
temp_alert_sound=${config.tempAlertSound ? 1 : 0}
cpu_temp_limit_c=${config.cpuTempLimitC ?? config.tempCritC}
gpu_temp_limit_c=${config.gpuTempLimitC ?? config.tempCritC}

[Colors]
background=${config.theme.background}
card_bg=${config.theme.cardBg}
card_border=${config.theme.cardBorder}
text_primary=${config.theme.textPrimary}
text_muted=${config.theme.textMuted}
gauge_track=${config.theme.gaugeTrack}
gauge_accent=${config.theme.gaugeAccent}
fps_color=${config.theme.fpsColor}
bar_good=${config.theme.barGood}
bar_warn=${config.theme.barWarn}
bar_crit=${config.theme.barCrit}
net_down=${config.theme.netDown}
net_up=${config.theme.netUp}

[Windows]
remember_position=${config.rememberPosition ? 1 : 0}
snap_zone=${config.snapZone ?? 'none'}
monitor_index=${config.monitorIndex ?? 0}
window_x=-1
window_y=-1
enable_tray=${config.enableTrayIcon ? 1 : 0}
close_to_tray=${config.closeToTray ? 1 : 0}
hide_from_taskbar=${config.hideFromTaskbar === false ? 0 : 1}
autostart=${config.autostartWindows ? 1 : 0}
mini_overlay=${config.startMiniOverlay ? 1 : 0}
require_admin=${config.requireAdmin ? 1 : 0}
click_through=${config.clickThrough ? 1 : 0}
auto_game_profile=${config.autoGameProfile ? 1 : 0}
auto_game_threshold_pct=${config.autoGameThresholdPct ?? 45}
bg_opacity=${config.bgOpacity ?? 100}
bg_blur=${config.bgBlur === false ? 0 : 1}
window_opacity=${config.windowOpacity ?? 100}

[Sensors]
; Optional: LibreHardwareMonitor Remote Web Server (für exakte Ryzen/Radeon Temperaturen & Lüfter)
lhm_http_enabled=${config.lhmHttpEnabled === false ? 0 : 1}
ping_interval_sec=${config.pingIntervalSec ?? 30}
lhm_host=${(config.lhmHost ?? '127.0.0.1').trim() || '127.0.0.1'}
lhm_port=${Math.max(1, Math.min(65535, Math.round(config.lhmPort ?? 8085)))}
; FPS nur in Spielen messen (Browser wie Chrome/Edge/Firefox & Desktop-Apps ignorieren)
fps_games_only=${config.fpsGamesOnly === false ? 0 : 1}
; Optionale Zusatz-Ausschlussliste (kommagetrennt, z. B. meineapp.exe,launcher.exe)
fps_ignore_apps=
`;
}

export function parseConfigIni(iniText: string, base: MonitorConfig): { config: MonitorConfig; appliedKeys: number } {
  const next: MonitorConfig = {
    ...base,
    theme: { ...base.theme },
    drives: base.drives.map((d) => ({ ...d })),
  };
  let section = '';
  let applied = 0;
  let hiddenList: string[] | null = null;

  const toBool = (v: string) => v === '1' || v.toLowerCase() === 'true';
  const toNum = (v: string, fallback: number) => {
    const n = Number(v.replace(',', '.'));
    return Number.isFinite(n) ? n : fallback;
  };
  const isHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);

  for (const rawLine of iniText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      section = line.slice(1, -1).trim();
      continue;
    }
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim().toLowerCase();
    const val = line.slice(eq + 1).trim();

    if (section === 'Window') {
      if (key === 'title') { next.windowTitle = val; applied++; }
      else if (key === 'width') { next.width = Math.max(400, Math.min(7680, Math.round(toNum(val, next.width)))); applied++; }
      else if (key === 'height') { next.height = Math.max(240, Math.min(4320, Math.round(toNum(val, next.height)))); applied++; }
      else if (key === 'scale_mode' && (val === 'fit' || val === 'stretch')) { next.scaleMode = val; applied++; }
      else if (key === 'borderless') { next.borderless = toBool(val); applied++; }
      else if (key === 'always_on_top') { next.alwaysOnTop = toBool(val); applied++; }
      else if (key === 'fullscreen') { next.fullscreenOnStart = toBool(val); applied++; }
      else if (key === 'refresh_ms') { next.refreshMs = Math.max(250, Math.min(5000, Math.round(toNum(val, next.refreshMs)))); applied++; }
      else if (key === 'ping_interval_sec') { next.pingIntervalSec = Math.max(5, Math.min(300, Math.round(toNum(val, next.pingIntervalSec ?? 30)))); applied++; }
    } else if (section === 'Layout') {
      if (key === 'mode' && (val === 'classic' || val === 'enhanced')) { next.layoutMode = val; applied++; }
      else if (key === 'design_style' && (val === 'apex' || val === 'minimal' || val === 'industrial' || val === 'glass' || val === 'classic')) { next.designStyle = val; applied++; }
      else if (key === 'bar_style' && (val === 'glossy' || val === 'flat' || val === 'segmented')) { next.barStyle = val; applied++; }
      else if (key === 'show_icons') { next.showIcons = toBool(val); applied++; }
      else if (key === 'show_fps_graph') { next.showFpsGraph = toBool(val); applied++; }
      else if (key === 'show_net_sparkline') { next.showNetSparkline = toBool(val); applied++; }
      else if (key === 'show_peak_values') { next.showPeakValues = toBool(val); applied++; }
      else if (key === 'show_vram_bar') { next.showVramBar = toBool(val); applied++; }
      else if (key === 'show_seconds') { next.showSeconds = toBool(val); applied++; }
      else if (key === 'hide_ip') { next.hideIp = toBool(val); applied++; }
      else if (key === 'show_clock_card') { next.showClockCard = toBool(val); applied++; }
      else if (key === 'show_fps_card') { next.showFpsCard = toBool(val); applied++; }
      else if (key === 'show_cpu_card') { next.showCpuCard = toBool(val); applied++; }
      else if (key === 'show_gpu_card') { next.showGpuCard = toBool(val); applied++; }
      else if (key === 'show_ram_card') { next.showRamCard = toBool(val); applied++; }
      else if (key === 'show_network_card') { next.showNetworkCard = toBool(val); applied++; }
      else if (key === 'show_storage_card') { next.showStorageCard = toBool(val); applied++; }
      else if (key === 'show_clock_date') { next.showClockDate = toBool(val); applied++; }
      else if (key === 'show_volume') { next.showVolume = toBool(val); applied++; }
      else if (key === 'show_motherboard') { next.showMotherboard = toBool(val); applied++; }
      else if (key === 'show_board_temp') { next.showBoardTemp = toBool(val); applied++; }
      else if (key === 'show_monitor_hz') { next.showMonitorHz = toBool(val); applied++; }
      else if (key === 'show_vram_top') { next.showVramTop = toBool(val); applied++; }
      else if (key === 'show_cpu_power') { next.showCpuPower = toBool(val); applied++; }
      else if (key === 'show_cpu_temp') { next.showCpuTemp = toBool(val); applied++; }
      else if (key === 'show_cpu_clock') { next.showCpuClock = toBool(val); applied++; }
      else if (key === 'show_cpu_fan') { next.showCpuFan = toBool(val); applied++; }
      else if (key === 'show_gpu_power') { next.showGpuPower = toBool(val); applied++; }
      else if (key === 'show_gpu_temp') { next.showGpuTemp = toBool(val); applied++; }
      else if (key === 'show_gpu_clock') { next.showGpuClock = toBool(val); applied++; }
      else if (key === 'show_gpu_fan') { next.showGpuFan = toBool(val); applied++; }
      else if (key === 'show_gpu_fan_pct') { next.showGpuFanPct = toBool(val); applied++; }
      else if (key === 'show_temp_sparkline') { next.showTempSparkline = toBool(val); applied++; }
      else if (key === 'show_mem_clock') { next.showMemClock = toBool(val); applied++; }
      else if (key === 'show_voltages') { next.showVoltages = toBool(val); applied++; }
      else if (key === 'show_frametime_graph') { next.showFrametimeGraph = toBool(val); applied++; }
      else if (key === 'show_fps_low01') { next.showFpsLow01 = toBool(val); applied++; }
      else if (key === 'show_top_processes') { next.showTopProcesses = toBool(val); applied++; }
      else if (key === 'top_processes_count') { next.topProcessesCount = Math.max(3, Math.min(8, Math.round(toNum(val, 5)))); applied++; }
      else if (key === 'top_processes_sort') { next.topProcessesSort = val === 'ram' ? 'ram' : 'cpu'; applied++; }
      else if (key === 'bg_image_path') { next.bgImagePath = val; applied++; }
      else if (key === 'bg_image_opacity') { next.bgImageOpacity = Math.max(0, Math.min(100, Math.round(toNum(val, 35)))); applied++; }
      else if (key === 'swap_top_row') { next.swapTopRow = toBool(val); applied++; }
      else if (key === 'swap_mid_row') { next.swapMidRow = toBool(val); applied++; }
      else if (key === 'row_order') {
        const items = val.split(',').map((s) => s.trim().toLowerCase()).filter((s): s is RowKey => s === 'top' || s === 'mid' || s === 'bot');
        const full: RowKey[] = [...new Set([...items, 'top', 'mid', 'bot'] as RowKey[])];
        next.rowOrder = full.slice(0, 3);
        applied++;
      }
      else if (key === 'bot_order') {
        const items = val.split(',').map((s) => s.trim().toLowerCase()).filter((s): s is BotCardKey => s === 'ram' || s === 'net' || s === 'storage');
        const full: BotCardKey[] = [...new Set([...items, 'ram', 'net', 'storage'] as BotCardKey[])];
        next.botCardOrder = full.slice(0, 3);
        applied++;
      }
      else if (key === 'quick_profile' && (val === 'standard' || val === 'gaming' || val === 'idle' || val === 'silent')) {
        next.activeQuickProfile = val;
        applied++;
      }
      else if (key === 'show_ram_spec') { next.showRamSpec = toBool(val); applied++; }
      else if (key === 'show_ram_used_free') { next.showRamUsedFree = toBool(val); applied++; }
      else if (key === 'show_net_ip') { next.showNetIp = toBool(val); applied++; }
      else if (key === 'show_net_down') { next.showNetDown = toBool(val); applied++; }
      else if (key === 'show_net_up') { next.showNetUp = toBool(val); applied++; }
      else if (key === 'show_drive_names') { next.showDriveNames = toBool(val); applied++; }
      else if (key === 'show_drive_temps') { next.showDriveTemps = toBool(val); applied++; }
      else if (key === 'show_drive_io') { next.showDriveIo = toBool(val); applied++; }
      else if (key === 'hidden_drives') {
        hiddenList = val.split(',').map((s) => s.trim().toUpperCase().replace(/\\+$/, '')).filter(Boolean);
        applied++;
      }
      else if (key === 'card_radius') { next.cardRadius = Math.max(0, Math.min(28, toNum(val, next.cardRadius))); applied++; }
      else if (key === 'border_width') { next.borderWidth = Math.max(1, Math.min(5, toNum(val, next.borderWidth))); applied++; }
      else if (key === 'padding_scale') { next.paddingScale = Math.max(0.5, Math.min(1.5, toNum(val, next.paddingScale))); applied++; }
      else if (key === 'font_scale') { next.fontScale = Math.max(0.75, Math.min(1.25, toNum(val, next.fontScale))); applied++; }
    } else if (section === 'Hardware') {
      if (key === 'auto_detect') { next.autoDetectHardware = toBool(val); applied++; }
      else if (key === 'cpu_name' && val) { next.cpuName = val; applied++; }
      else if (key === 'cpu_max_clock_mhz' && toNum(val, 0) > 0) { next.cpuMaxClockMhz = toNum(val, next.cpuMaxClockMhz); applied++; }
      else if (key === 'cpu_max_fan_rpm' && toNum(val, 0) > 0) { next.cpuMaxFanRpm = toNum(val, next.cpuMaxFanRpm); applied++; }
      else if (key === 'cpu_tdp_w' && toNum(val, 0) > 0) { next.cpuTdpW = toNum(val, next.cpuTdpW); applied++; }
      else if (key === 'gpu_name' && val) { next.gpuName = val; applied++; }
      else if (key === 'gpu_max_clock_mhz' && toNum(val, 0) > 0) { next.gpuMaxClockMhz = toNum(val, next.gpuMaxClockMhz); applied++; }
      else if (key === 'gpu_max_fan_rpm' && toNum(val, 0) > 0) { next.gpuMaxFanRpm = toNum(val, next.gpuMaxFanRpm); applied++; }
      else if (key === 'gpu_vram_total_mb' && toNum(val, 0) > 0) { next.gpuVramTotalMb = toNum(val, next.gpuVramTotalMb); applied++; }
      else if (key === 'gpu_tdp_w' && toNum(val, 0) > 0) { next.gpuTdpW = toNum(val, next.gpuTdpW); applied++; }
      else if (key === 'ram_spec' && val) { next.ramSpec = val; applied++; }
      else if (key === 'motherboard_name' && val) { next.motherboardName = val; applied++; }
      else if (key === 'monitor_refresh_hz' && toNum(val, 0) > 0) { next.monitorRefreshHz = Math.round(toNum(val, next.monitorRefreshHz)); applied++; }
      else if (key === 'custom_ip' && val) { next.networkIp = val; applied++; }
    } else if (section === 'Thresholds') {
      if (key === 'temp_warn_c') { next.tempWarnC = toNum(val, next.tempWarnC); applied++; }
      else if (key === 'temp_crit_c') { next.tempCritC = toNum(val, next.tempCritC); applied++; }
      else if (key === 'load_warn_pct') { next.loadWarnPct = toNum(val, next.loadWarnPct); applied++; }
      else if (key === 'load_crit_pct') { next.loadCritPct = toNum(val, next.loadCritPct); applied++; }
      else if (key === 'fan_warn_rpm') { next.fanWarnRpm = toNum(val, next.fanWarnRpm); applied++; }
      else if (key === 'fan_crit_rpm') { next.fanCritRpm = toNum(val, next.fanCritRpm); applied++; }
      else if (key === 'fps_target') { next.fpsTarget = Math.max(30, Math.min(360, Math.round(toNum(val, next.monitorRefreshHz ?? 144)))); applied++; }
      else if (key === 'frametime_warn_ms') { next.frametimeWarnMs = Math.max(4, Math.min(60, Number(toNum(val, 16.7).toFixed(1)))); applied++; }
      else if (key === 'frametime_crit_ms') { next.frametimeCritMs = Math.max(8, Math.min(120, Number(toNum(val, 33.3).toFixed(1)))); applied++; }
      else if (key === 'graph_smoothing') { next.graphSmoothing = Math.max(0, Math.min(100, Math.round(toNum(val, 0)))); applied++; }
      else if (key === 'fps_below_target_alert') { next.fpsBelowTargetAlert = toBool(val); applied++; }
      else if (key === 'fps_alert_delay_sec') { next.fpsAlertDelaySec = Math.max(0, Math.min(10, Number(toNum(val, 2).toFixed(1)))); applied++; }
      else if (key === 'fps_alert_pulse') { next.fpsAlertPulse = toBool(val); applied++; }
      else if (key === 'fps_alert_sound') { next.fpsAlertSound = toBool(val); applied++; }
      else if (key === 'temp_alerts_enabled') { next.tempAlertsEnabled = toBool(val); applied++; }
      else if (key === 'temp_alert_highlight') { next.tempAlertHighlight = toBool(val); applied++; }
      else if (key === 'temp_alert_pulse') { next.tempAlertPulse = toBool(val); applied++; }
      else if (key === 'temp_alert_toast') { next.tempAlertToast = toBool(val); applied++; }
      else if (key === 'temp_alert_sound') { next.tempAlertSound = toBool(val); applied++; }
      else if (key === 'cpu_temp_limit_c') { next.cpuTempLimitC = Math.max(45, Math.min(105, Math.round(toNum(val, next.tempCritC)))); applied++; }
      else if (key === 'gpu_temp_limit_c') { next.gpuTempLimitC = Math.max(45, Math.min(105, Math.round(toNum(val, next.tempCritC)))); applied++; }
    } else if (section === 'Colors' && isHex(val)) {
      next.theme.id = 'custom';
      next.theme.name = 'Importiert';
      if (key === 'background') { next.theme.background = val; applied++; }
      else if (key === 'card_bg') { next.theme.cardBg = val; applied++; }
      else if (key === 'card_border') { next.theme.cardBorder = val; applied++; }
      else if (key === 'text_primary') { next.theme.textPrimary = val; applied++; }
      else if (key === 'text_muted') { next.theme.textMuted = val; applied++; }
      else if (key === 'gauge_track') { next.theme.gaugeTrack = val; applied++; }
      else if (key === 'gauge_accent') { next.theme.gaugeAccent = val; applied++; }
      else if (key === 'fps_color') { next.theme.fpsColor = val; applied++; }
      else if (key === 'bar_good') { next.theme.barGood = val; applied++; }
      else if (key === 'bar_warn') { next.theme.barWarn = val; applied++; }
      else if (key === 'bar_crit') { next.theme.barCrit = val; applied++; }
      else if (key === 'net_down') { next.theme.netDown = val; applied++; }
      else if (key === 'net_up') { next.theme.netUp = val; applied++; }
    } else if (section === 'Windows') {
      if (key === 'remember_position') { next.rememberPosition = toBool(val); applied++; }
      else if (key === 'snap_zone' && val) { next.snapZone = val; applied++; }
      else if (key === 'monitor_index') {
        const mi = parseInt(val, 10);
        if (!Number.isNaN(mi) && mi >= 0 && mi <= 8) { next.monitorIndex = mi; applied++; }
      }
      else if (key === 'enable_tray') { next.enableTrayIcon = toBool(val); applied++; }
      else if (key === 'close_to_tray') { next.closeToTray = toBool(val); applied++; }
      else if (key === 'hide_from_taskbar') { next.hideFromTaskbar = toBool(val); applied++; }
      else if (key === 'autostart') { next.autostartWindows = toBool(val); applied++; }
      else if (key === 'mini_overlay') { next.startMiniOverlay = toBool(val); applied++; }
      else if (key === 'require_admin') { next.requireAdmin = toBool(val); applied++; }
      else if (key === 'click_through') { next.clickThrough = toBool(val); applied++; }
      else if (key === 'auto_game_profile') { next.autoGameProfile = toBool(val); applied++; }
      else if (key === 'auto_game_threshold_pct') { next.autoGameThresholdPct = Math.max(20, Math.min(95, Math.round(toNum(val, 45)))); applied++; }
      else if (key === 'bg_opacity') { next.bgOpacity = Math.max(0, Math.min(100, Math.round(toNum(val, 100)))); applied++; }
      else if (key === 'bg_blur') { next.bgBlur = toBool(val); applied++; }
      else if (key === 'window_opacity') { next.windowOpacity = Math.max(20, Math.min(100, Math.round(toNum(val, 100)))); applied++; }
    } else if (section === 'Sensors') {
      if (key === 'fps_games_only') { next.fpsGamesOnly = toBool(val); applied++; }
      else if (key === 'lhm_http_enabled') { next.lhmHttpEnabled = toBool(val); applied++; }
      else if (key === 'lhm_host' && val) { next.lhmHost = val; applied++; }
      else if (key === 'lhm_port') {
        const port = Math.round(toNum(val, next.lhmPort ?? 8085));
        if (port >= 1 && port <= 65535) { next.lhmPort = port; applied++; }
      }
      else if (key === 'ping_interval_sec') {
        next.pingIntervalSec = Math.max(5, Math.min(300, Math.round(toNum(val, next.pingIntervalSec ?? 30))));
        applied++;
      }
    }
  }

  if (hiddenList !== null) {
    const hiddenSet = new Set(hiddenList);
    next.drives = next.drives.map((d) => ({
      ...d,
      enabled: !hiddenSet.has(d.label.toUpperCase().replace(/\\+$/, '')),
    }));
  }

  return { config: next, appliedKeys: applied };
}
