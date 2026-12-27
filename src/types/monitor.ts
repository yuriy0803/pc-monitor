export type BarStyle = 'glossy' | 'flat' | 'segmented';
export type ScaleMode = 'fit' | 'stretch';
export type LayoutMode = 'classic' | 'enhanced';
export type DesignStyle = 'apex' | 'minimal' | 'industrial' | 'glass' | 'classic';
export type SimProfile = 'screenshot' | 'idle' | 'gaming' | 'stress' | 'live';
export type ActiveView = 'preview' | 'code' | 'guide';
export type RowKey = 'top' | 'mid' | 'bot';
export type BotCardKey = 'ram' | 'net' | 'storage';
export type QuickProfileId = 'standard' | 'gaming' | 'idle' | 'silent';

export interface DriveConfig {
  label: string;
  usedPercent: number;
  totalLabel: string;
  freeGb: number;
  tempC?: number;
  enabled?: boolean;
}

export interface ColorTheme {
  id: string;
  name: string;
  background: string;
  cardBg: string;
  cardBorder: string;
  textPrimary: string;
  textMuted: string;
  gaugeTrack: string;
  gaugeAccent: string;
  fpsColor: string;
  barGood: string;
  barWarn: string;
  barCrit: string;
  netDown: string;
  netUp: string;
}

export interface MonitorConfig {
  windowTitle: string;
  width: number;
  height: number;
  scaleMode: ScaleMode;
  layoutMode: LayoutMode;
  designStyle?: DesignStyle;
  refreshMs: number;
  pingIntervalSec?: number;
  alwaysOnTop: boolean;
  borderless: boolean;
  fullscreenOnStart: boolean;
  useLiveClock: boolean;
  showSeconds: boolean;
  use24Hour: boolean;

  // Hardware auto-detection & labels
  autoDetectHardware: boolean;
  cpuName: string;
  cpuMaxClockMhz: number;
  cpuMaxFanRpm: number;
  cpuTdpW: number;

  gpuName: string;
  gpuMaxClockMhz: number;
  gpuMaxFanRpm: number;
  gpuVramTotalMb: number;
  gpuTdpW: number;

  ramSpec: string;
  ramTotalMb: number;

  motherboardName: string;
  monitorRefreshHz: number;
  networkIp: string;
  hideIp: boolean;

  drives: DriveConfig[];

  // Thresholds
  tempWarnC: number;
  tempCritC: number;
  loadWarnPct: number;
  loadCritPct: number;
  fanWarnRpm: number;
  fanCritRpm: number;

  // Visual styling
  barStyle: BarStyle;
  cardRadius: number;
  borderWidth: number;
  paddingScale: number;
  fontScale: number;
  showIcons: boolean;
  showFpsGraph: boolean;
  showNetSparkline: boolean;
  showPeakValues: boolean;
  showVramBar: boolean;

  // Module visibility toggles (cards)
  showClockCard: boolean;
  showFpsCard: boolean;
  showCpuCard: boolean;
  showGpuCard: boolean;
  showRamCard: boolean;
  showNetworkCard: boolean;
  showStorageCard: boolean;

  // Individual sensor visibility toggles
  showClockDate: boolean;
  showVolume: boolean;
  showMotherboard: boolean;
  showBoardTemp: boolean;
  showMonitorHz: boolean;
  showVramTop: boolean;
  showCpuPower: boolean;
  showCpuTemp: boolean;
  showCpuClock: boolean;
  showCpuFan: boolean;
  showGpuPower: boolean;
  showGpuTemp: boolean;
  showGpuClock: boolean;
  showGpuFan: boolean;
  showRamSpec: boolean;
  showRamUsedFree: boolean;
  showNetIp: boolean;
  showNetDown: boolean;
  showNetUp: boolean;
  showDriveNames: boolean;
  showDriveTemps: boolean;
  showDriveIo: boolean;
  showGpuFanPct: boolean;
  showTempSparkline: boolean;
  showMemClock?: boolean;
  showVoltages?: boolean;
  showFrametimeGraph?: boolean;
  showFpsLow01?: boolean;
  showTopProcesses?: boolean;
  topProcessesCount?: number;
  topProcessesSort?: 'cpu' | 'ram';

  // Temperature alerts
  tempAlertsEnabled?: boolean;
  tempAlertHighlight?: boolean;
  tempAlertPulse?: boolean;
  tempAlertToast?: boolean;
  tempAlertSound?: boolean;
  cpuTempLimitC?: number;
  gpuTempLimitC?: number;

  // Flexible card & row ordering
  swapTopRow?: boolean;
  swapMidRow?: boolean;
  rowOrder?: RowKey[];
  botCardOrder?: BotCardKey[];
  activeQuickProfile?: QuickProfileId;

  // Appearance (opacity & custom background)
  bgOpacity?: number;
  bgBlur?: boolean;
  windowOpacity?: number;
  bgImagePath?: string;
  bgImageDataUrl?: string;
  bgImageOpacity?: number;

  // Windows native app integration
  rememberPosition: boolean;
  snapZone?: string;
  monitorIndex?: number;
  enableTrayIcon: boolean;
  closeToTray: boolean;
  hideFromTaskbar?: boolean;
  autostartWindows: boolean;
  startMiniOverlay: boolean;
  requireAdmin: boolean;
  clickThrough?: boolean;
  autoGameProfile?: boolean;
  autoGameThresholdPct?: number;
  fpsGamesOnly?: boolean;

  theme: ColorTheme;
}

export interface TopProcessEntry {
  name: string;
  cpuPct: number;
  ramMb: number;
}

export interface TempHistorySample {
  ts: number;
  cpuTempC: number;
  gpuTempC: number;
  gpuHotspotC: number;
  cpuLoad: number;
  gpuLoad: number;
  fps?: number;
  frametimeMs?: number;
  fpsLow1?: number;
}

export interface TelemetryData {
  cpuLoad: number;
  cpuPowerW: number;
  cpuTempC: number;
  cpuClockMhz: number;
  cpuFanRpm: number;
  cpuPeakTempC: number;
  cpuVoltageV?: number;
  cpuTempHistory?: number[];

  gpuLoad: number;
  gpuPowerW: number;
  gpuTempC: number;
  gpuHotspotC: number;
  gpuClockMhz: number;
  gpuMemClockMhz?: number;
  gpuVoltageV?: number;
  gpuFanRpm: number;
  gpuFanPct?: number;
  gpuVramUsedMb: number;
  gpuPeakTempC: number;
  gpuTempHistory?: number[];

  ramLoad: number;
  ramUsedMb: number;
  ramFreeMb: number;

  fps: number;
  fpsLow1: number;
  fpsLow01?: number;
  fpsAvg?: number;
  fpsHigh?: number;
  frametimeMs?: number;
  frametimeHistory?: number[];
  fpsHistory: number[];

  boardTempC: number;
  volumePct: number;

  netDownKbs: number;
  netUpKbs: number;
  netPingMs: number;
  netPingLocalMs?: number;
  netPingCfMs?: number;
  netPingGoogleMs?: number;
  publicIp?: string;
  netHistoryDown: number[];
  netHistoryUp: number[];

  diskReadMbs?: number;
  diskWriteMbs?: number;
  driveUsage: number[];
  topProcesses?: TopProcessEntry[];
}

export interface SavedProfile {
  id: string;
  name: string;
  updatedAt: number;
  config: MonitorConfig;
}

export interface GeneratedFile {
  path: string;
  name: string;
  language: 'cpp' | 'cmake' | 'ini' | 'bat' | 'md' | 'rc' | 'ico';
  description: string;
  content: string;
  binaryData?: Uint8Array;
}

export interface ResolutionPreset {
  label: string;
  width: number;
  height: number;
  category: string;
}
