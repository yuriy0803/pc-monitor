import type { ColorTheme, MonitorConfig, ResolutionPreset, TelemetryData } from '../types/monitor';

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
  refreshMs: 1000,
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

  barStyle: 'glossy',
  cardRadius: 12,
  borderWidth: 2,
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

  theme: COLOR_THEMES[0],
};

export const SCREENSHOT_TELEMETRY: TelemetryData = {
  cpuLoad: 6,
  cpuPowerW: 33.5,
  cpuTempC: 41,
  cpuClockMhz: 5050,
  cpuFanRpm: 2419,
  cpuPeakTempC: 48,

  gpuLoad: 16,
  gpuPowerW: 80.0,
  gpuTempC: 51,
  gpuHotspotC: 59,
  gpuClockMhz: 1461,
  gpuFanRpm: 0,
  gpuVramUsedMb: 2331,
  gpuPeakTempC: 56,

  ramLoad: 33,
  ramUsedMb: 10683,
  ramFreeMb: 21730,

  fps: 0,
  fpsLow1: 0,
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
  netHistoryDown: [0.1, 0.2, 0.3, 0.2, 0.5, 0.2, 0.1, 0.2, 0.4, 0.3, 0.2, 0.2, 0.1, 0.2, 0.3, 0.2],
  netHistoryUp: [0.1, 0.1, 0.2, 0.1, 0.1, 0.2, 0.1, 0.1, 0.1, 0.2, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1],

  driveUsage: [37, 61, 34, 0],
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
  },
  gaming: {
    ...SCREENSHOT_TELEMETRY,
    cpuLoad: 48,
    cpuPowerW: 78.6,
    cpuTempC: 67,
    cpuClockMhz: 5050,
    cpuFanRpm: 1780,
    cpuPeakTempC: 72,
    gpuLoad: 96,
    gpuPowerW: 318.4,
    gpuTempC: 69,
    gpuHotspotC: 83,
    gpuClockMhz: 2540,
    gpuFanRpm: 1940,
    gpuVramUsedMb: 14820,
    gpuPeakTempC: 71,
    ramLoad: 64,
    ramUsedMb: 20744,
    ramFreeMb: 11669,
    fps: 142,
    fpsLow1: 118,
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
    netHistoryDown: [1200, 1500, 1800, 1400, 2100, 1950, 1620, 1780, 2240, 1890, 1740, 1920, 1840, 2050, 1790, 1840],
    netHistoryUp: [180, 205, 190, 220, 240, 198, 210, 230, 195, 225, 212, 208, 218, 222, 205, 215],
  },
  stress: {
    ...SCREENSHOT_TELEMETRY,
    cpuLoad: 99,
    cpuPowerW: 118.2,
    cpuTempC: 84,
    cpuClockMhz: 4920,
    cpuFanRpm: 2540,
    cpuPeakTempC: 86,
    gpuLoad: 100,
    gpuPowerW: 352.8,
    gpuTempC: 82,
    gpuHotspotC: 97,
    gpuClockMhz: 2610,
    gpuFanRpm: 2880,
    gpuVramUsedMb: 21460,
    gpuPeakTempC: 83,
    ramLoad: 89,
    ramUsedMb: 28848,
    ramFreeMb: 3565,
    fps: 112,
    fpsLow1: 88,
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
    netHistoryDown: [35000, 41000, 44000, 49000, 46000, 51000, 48000, 45000, 47000, 50000, 49500, 46800, 48200, 47400, 49100, 48200],
    netHistoryUp: [7800, 8200, 9100, 8800, 9600, 9400, 8900, 9200, 9500, 9800, 9100, 9300, 9400, 9200, 9500, 9410],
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
hidden_drives=${config.drives.filter((d) => d.enabled === false).map((d) => d.label.replace(/\\+$/, '')).join(',')}
card_radius=${config.cardRadius}
border_width=${config.borderWidth}
bar_style=${config.barStyle}
padding_scale=${config.paddingScale.toFixed(2)}
font_scale=${config.fontScale.toFixed(2)}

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

[Sensors]
; Optional: LibreHardwareMonitor Remote Web Server (für exakte Ryzen/Radeon Temperaturen & Lüfter)
lhm_http_enabled=1
lhm_host=127.0.0.1
lhm_port=8085
`;
}
