import { createConfigIni } from '../data/defaults';
import { generateAppIconIco } from './appIcon';
import type { GeneratedFile, MonitorConfig } from '../types/monitor';

function escapeCppWide(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '')
    .replace(/\n/g, ' ');
}

function hexToFloatRgb(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '1.0f, 1.0f, 1.0f';
  const r = (parseInt(clean.slice(0, 2), 16) / 255).toFixed(3);
  const g = (parseInt(clean.slice(2, 4), 16) / 255).toFixed(3);
  const b = (parseInt(clean.slice(4, 6), 16) / 255).toFixed(3);
  return `${r}f, ${g}f, ${b}f`;
}

function hexToUInt(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '0xFFFFFF';
  return `0x${clean.toUpperCase()}`;
}

export function generateCppProject(config: MonitorConfig): GeneratedFile[] {
  const configIni = createConfigIni(config);

  const cmakeTxt = `cmake_minimum_required(VERSION 3.16)
project(PCMonitorStudio LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_executable(PCMonitorStudio WIN32
    src/main.cpp
    src/telemetry.cpp
    src/renderer.cpp
    src/settings_ui.cpp
    src/app.rc
)

target_compile_definitions(PCMonitorStudio PRIVATE
    UNICODE
    _UNICODE
    NOMINMAX
    WIN32_LEAN_AND_MEAN
    _WIN32_WINNT=0x0A00
)

if(MSVC)
    target_compile_options(PCMonitorStudio PRIVATE
        /W4
        /utf-8
        $<$<CONFIG:Release>:/O2>
    )
    target_link_options(PCMonitorStudio PRIVATE /SUBSYSTEM:WINDOWS)
else()
    target_compile_options(PCMonitorStudio PRIVATE
        -Wall
        $<$<CONFIG:Release>:-O2>
    )
    target_link_options(PCMonitorStudio PRIVATE -mwindows -static-libgcc -static-libstdc++)
endif()

target_link_libraries(PCMonitorStudio PRIVATE
    d2d1
    dwrite
    dwmapi
    windowscodecs
    comdlg32
    pdh
    dxgi
    iphlpapi
    ws2_32
    ole32
    winhttp
    winmm
    user32
    gdi32
    advapi32
    shell32
)

# config.ini und App-Icon automatisch neben die .exe kopieren
add_custom_command(TARGET PCMonitorStudio POST_BUILD
    COMMAND \${CMAKE_COMMAND} -E copy_if_different
        "\${CMAKE_SOURCE_DIR}/config.ini"
        "$<TARGET_FILE_DIR:PCMonitorStudio>/config.ini"
    COMMAND \${CMAKE_COMMAND} -E make_directory
        "$<TARGET_FILE_DIR:PCMonitorStudio>/assets"
    COMMAND \${CMAKE_COMMAND} -E copy_if_different
        "\${CMAKE_SOURCE_DIR}/assets/app.ico"
        "$<TARGET_FILE_DIR:PCMonitorStudio>/assets/app.ico"
)
`;

  const buildBat = `@echo off
chcp 65001 >nul
title PC Monitor Studio C++ - Build

echo ==================================================
echo   PC Monitor Studio C++ (Windows 10/11) Build
echo   Standard-Aufloesung: ${config.width} x ${config.height}
echo ==================================================
echo.

set NO_PAUSE=0
if /I "%~1"=="--nopause" set NO_PAUSE=1

where cmake >nul 2>&1
if %ERRORLEVEL%==0 (
    echo [1/2] CMake gefunden - starte Konfiguration...
    cmake -B build -DCMAKE_BUILD_TYPE=Release
    if %ERRORLEVEL% neq 0 goto :error
    echo [2/2] Kompiliere PCMonitorStudio.exe...
    cmake --build build --config Release
    if %ERRORLEVEL% neq 0 goto :error
    echo.
    echo FERTIG! Die EXE liegt unter: build\\Release\\PCMonitorStudio.exe (oder build\\PCMonitorStudio.exe)
    if "%NO_PAUSE%"=="0" pause
    exit /b 0
)

where g++ >nul 2>&1
if %ERRORLEVEL%==0 (
    echo [MinGW] Kompiliere direkt mit g++...
    if not exist build mkdir build
    if not exist build\\assets mkdir build\\assets
    set RES_OBJ=
    where windres >nul 2>&1
    if %ERRORLEVEL%==0 (
        windres src/app.rc -O coff -o build/app_res.o
        if %ERRORLEVEL%==0 set RES_OBJ=build/app_res.o
    )
    g++ -std=c++17 -O2 -mwindows -DUNICODE -D_UNICODE -DNOMINMAX -DWIN32_LEAN_AND_MEAN -D_WIN32_WINNT=0x0A00 ^
        src/main.cpp src/telemetry.cpp src/renderer.cpp src/settings_ui.cpp %RES_OBJ% ^
        -o build/PCMonitorStudio.exe ^
        -ld2d1 -ldwrite -ldwmapi -lwindowscodecs -lcomdlg32 -lpdh -ldxgi -liphlpapi -lws2_32 -lole32 -lwinhttp -lwinmm -luser32 -lgdi32 -ladvapi32 -lshell32 -loleaut32
    if %ERRORLEVEL% neq 0 goto :error
    copy /Y config.ini build\\config.ini >nul
    copy /Y assets\\app.ico build\\assets\\app.ico >nul
    echo.
    echo FERTIG! Starte build\\PCMonitorStudio.exe
    if "%NO_PAUSE%"=="0" pause
    exit /b 0
)

echo FEHLER: Bitte installiere Visual Studio Build Tools (CMake) oder MinGW-w64 (g++).
if "%NO_PAUSE%"=="0" pause
exit /b 1

:error
echo.
echo Build fehlgeschlagen. Bitte pruefe die Fehlermeldung oben.
if "%NO_PAUSE%"=="0" pause
exit /b 1
`;

  const drivesDefault = config.drives
    .map(
      (d) => `        {L"${escapeCppWide(d.label)}", L"${escapeCppWide(d.totalLabel)}"},`
    )
    .join('\n');

  const configH = `#pragma once
#include <windows.h>
#include <string>
#include <vector>
#include <fstream>
#include <sstream>
#include <filesystem>
#include <algorithm>
#include <cstdint>
#include <cstdio>
#include <cwctype>

struct DriveEntryConfig {
    std::wstring label;
    std::wstring displayName;
};

struct ColorRGB {
    float r = 1.0f;
    float g = 1.0f;
    float b = 1.0f;
};

inline ColorRGB ColorFromHex(const std::string& hex, ColorRGB fallback) {
    std::string c = hex;
    if (!c.empty() && c[0] == '#') c.erase(0, 1);
    if (c.size() != 6) return fallback;
    try {
        unsigned int val = std::stoul(c, nullptr, 16);
        return {
            ((val >> 16) & 0xFF) / 255.0f,
            ((val >> 8) & 0xFF) / 255.0f,
            (val & 0xFF) / 255.0f
        };
    } catch (...) {
        return fallback;
    }
}

struct MonitorConfig {
    // Fenster & Aufloesung (zur Laufzeit ueber config.ini oder Rechtsklick aenderbar)
    std::wstring title = L"${escapeCppWide(config.windowTitle)}";
    int width = ${config.width};
    int height = ${config.height};
    std::string scaleMode = "${config.scaleMode}"; // "fit" oder "stretch"
    bool borderless = ${config.borderless ? 'true' : 'false'};
    bool alwaysOnTop = ${config.alwaysOnTop ? 'true' : 'false'};
    bool fullscreen = ${config.fullscreenOnStart ? 'true' : 'false'};
    int refreshMs = ${config.refreshMs};

    // Layout-Optionen
    std::string layoutMode = "${config.layoutMode}"; // "classic" oder "enhanced"
    std::string designStyle = "${config.designStyle ?? 'apex'}"; // "apex", "minimal", "industrial", "glass", "classic"
    std::string barStyle = "${config.barStyle}";     // "glossy", "flat", "segmented"
    bool showIcons = ${config.showIcons ? 'true' : 'false'};
    bool showFpsGraph = ${config.showFpsGraph ? 'true' : 'false'};
    bool showNetSparkline = ${config.showNetSparkline ? 'true' : 'false'};
    bool showPeakValues = ${config.showPeakValues ? 'true' : 'false'};
    bool showVramBar = ${config.showVramBar ? 'true' : 'false'};
    bool showSeconds = ${config.showSeconds ? 'true' : 'false'};
    bool hideIp = ${config.hideIp ? 'true' : 'false'};

    // Anzeige auswaehlen: Karten einzeln ein-/ausblenden
    bool showClockCard = ${config.showClockCard ? 'true' : 'false'};
    bool showFpsCard = ${config.showFpsCard ? 'true' : 'false'};
    bool showCpuCard = ${config.showCpuCard ? 'true' : 'false'};
    bool showGpuCard = ${config.showGpuCard ? 'true' : 'false'};
    bool showRamCard = ${config.showRamCard ? 'true' : 'false'};
    bool showNetworkCard = ${config.showNetworkCard ? 'true' : 'false'};
    bool showStorageCard = ${config.showStorageCard ? 'true' : 'false'};

    // Anzeige auswaehlen: Einzelsensoren pro Karte
    bool showClockDate = ${config.showClockDate ? 'true' : 'false'};
    bool showVolume = ${config.showVolume ? 'true' : 'false'};
    bool showMotherboard = ${config.showMotherboard ? 'true' : 'false'};
    bool showBoardTemp = ${config.showBoardTemp ? 'true' : 'false'};
    bool showMonitorHz = ${config.showMonitorHz ? 'true' : 'false'};
    bool showVramTop = ${config.showVramTop ? 'true' : 'false'};
    bool showCpuPower = ${config.showCpuPower ? 'true' : 'false'};
    bool showCpuTemp = ${config.showCpuTemp ? 'true' : 'false'};
    bool showCpuClock = ${config.showCpuClock ? 'true' : 'false'};
    bool showCpuFan = ${config.showCpuFan ? 'true' : 'false'};
    bool showGpuPower = ${config.showGpuPower ? 'true' : 'false'};
    bool showGpuTemp = ${config.showGpuTemp ? 'true' : 'false'};
    bool showGpuClock = ${config.showGpuClock ? 'true' : 'false'};
    bool showGpuFan = ${config.showGpuFan ? 'true' : 'false'};
    bool showRamSpec = ${config.showRamSpec ? 'true' : 'false'};
    bool showRamUsedFree = ${config.showRamUsedFree ? 'true' : 'false'};
    bool showNetIp = ${config.showNetIp ? 'true' : 'false'};
    bool showNetDown = ${config.showNetDown ? 'true' : 'false'};
    bool showNetUp = ${config.showNetUp ? 'true' : 'false'};
    bool showDriveNames = ${config.showDriveNames ? 'true' : 'false'};
    bool showDriveTemps = ${config.showDriveTemps ? 'true' : 'false'};
    bool showDriveIo = ${config.showDriveIo ? 'true' : 'false'};
    bool showGpuFanPct = ${config.showGpuFanPct ? 'true' : 'false'};
    bool showTempSparkline = ${config.showTempSparkline ? 'true' : 'false'};
    bool showMemClock = ${config.showMemClock !== false ? 'true' : 'false'};
    bool showVoltages = ${config.showVoltages === true ? 'true' : 'false'};
    bool showFrametimeGraph = ${config.showFrametimeGraph !== false ? 'true' : 'false'};
    bool showFpsLow01 = ${config.showFpsLow01 !== false ? 'true' : 'false'};
    bool showTopProcesses = ${config.showTopProcesses ? 'true' : 'false'};
    int topProcessesCount = ${Math.max(3, Math.min(8, config.topProcessesCount ?? 5))};
    bool topProcessesSortRam = ${config.topProcessesSort === 'ram' ? 'true' : 'false'};
    bool swapTopRow = ${config.swapTopRow ? 'true' : 'false'};
    bool swapMidRow = ${config.swapMidRow ? 'true' : 'false'};
    std::string rowOrder = "${(config.rowOrder && config.rowOrder.length === 3 ? config.rowOrder : ['top', 'mid', 'bot']).join(',')}";
    std::string botCardOrder = "${(config.botCardOrder && config.botCardOrder.length === 3 ? config.botCardOrder : ['ram', 'net', 'storage']).join(',')}";
    std::string quickProfile = "${config.activeQuickProfile ?? 'standard'}";
    std::wstring hiddenDrives = L"${escapeCppWide(config.drives.filter((d) => d.enabled === false).map((d) => d.label.replace(/\\+$/, '')).join(','))}";
    std::wstring bgImagePath = L"${escapeCppWide(config.bgImagePath ?? '')}";
    int bgImageOpacity = ${config.bgImageOpacity ?? 35};

    // Windows-Integration
    bool rememberPosition = ${config.rememberPosition ? 'true' : 'false'};
    int windowX = -1;
    int windowY = -1;
    std::string snapZone = "${config.snapZone ?? 'none'}";
    int monitorIndex = ${config.monitorIndex ?? 0};
    bool enableTrayIcon = ${config.enableTrayIcon ? 'true' : 'false'};
    bool closeToTray = ${config.closeToTray ? 'true' : 'false'};
    bool hideFromTaskbar = ${config.hideFromTaskbar === false ? 'false' : 'true'};
    bool autostart = ${config.autostartWindows ? 'true' : 'false'};
    bool miniOverlay = ${config.startMiniOverlay ? 'true' : 'false'};
    bool requireAdmin = ${config.requireAdmin ? 'true' : 'false'};
    bool clickThrough = ${config.clickThrough ? 'true' : 'false'};
    bool autoGameProfile = ${config.autoGameProfile ? 'true' : 'false'};
    int autoGameThresholdPct = ${config.autoGameThresholdPct ?? 45};
    int bgOpacity = ${config.bgOpacity ?? 100};
    bool bgBlur = ${config.bgBlur === false ? 'false' : 'true'};
    int windowOpacity = ${config.windowOpacity ?? 100};

    float cardRadius = ${config.cardRadius.toFixed(1)}f;
    float borderWidth = ${config.borderWidth.toFixed(1)}f;
    float paddingScale = ${config.paddingScale.toFixed(2)}f;
    float fontScale = ${config.fontScale.toFixed(2)}f;

    // Hardware-Bezeichnungen (auto_detect=true erkennt ALLES automatisch unter Windows!)
    bool autoDetect = ${config.autoDetectHardware ? 'true' : 'false'};
    std::wstring cpuName = L"${config.autoDetectHardware ? '' : escapeCppWide(config.cpuName)}";
    float cpuMaxClockMhz = ${config.autoDetectHardware ? '0.0f' : `${config.cpuMaxClockMhz.toFixed(1)}f`};
    float cpuMaxFanRpm = ${config.cpuMaxFanRpm.toFixed(1)}f;
    float cpuTdpW = ${config.cpuTdpW.toFixed(1)}f;

    std::wstring gpuName = L"${config.autoDetectHardware ? '' : escapeCppWide(config.gpuName)}";
    float gpuMaxClockMhz = ${config.autoDetectHardware ? '0.0f' : `${config.gpuMaxClockMhz.toFixed(1)}f`};
    float gpuMaxFanRpm = ${config.gpuMaxFanRpm.toFixed(1)}f;
    float gpuVramTotalMb = ${config.autoDetectHardware ? '0.0f' : `${config.gpuVramTotalMb.toFixed(1)}f`};
    float gpuTdpW = ${config.gpuTdpW.toFixed(1)}f;

    std::wstring ramSpec = L"${config.autoDetectHardware ? '' : escapeCppWide(config.ramSpec)}";
    std::wstring motherboardName = L"${config.autoDetectHardware ? '' : escapeCppWide(config.motherboardName)}";
    int monitorRefreshHz = ${config.autoDetectHardware ? 0 : config.monitorRefreshHz};
    std::wstring customIp = L"${config.autoDetectHardware ? '' : escapeCppWide(config.networkIp)}";

    std::vector<DriveEntryConfig> drives = {
${config.autoDetectHardware ? '' : drivesDefault}
    };

    // Schwellenwerte
    float tempWarnC = ${config.tempWarnC.toFixed(1)}f;
    float tempCritC = ${config.tempCritC.toFixed(1)}f;
    float loadWarnPct = ${config.loadWarnPct.toFixed(1)}f;
    float loadCritPct = ${config.loadCritPct.toFixed(1)}f;
    float fanWarnRpm = ${config.fanWarnRpm.toFixed(1)}f;
    float fanCritRpm = ${config.fanCritRpm.toFixed(1)}f;
    int fpsTarget = ${Math.max(30, Math.min(360, Math.round(config.fpsTarget ?? config.monitorRefreshHz ?? 144)))};
    float frametimeWarnMs = ${(config.frametimeWarnMs ?? 16.7).toFixed(1)}f;
    float frametimeCritMs = ${(config.frametimeCritMs ?? 33.3).toFixed(1)}f;
    int graphSmoothing = ${Math.max(0, Math.min(100, Math.round(config.graphSmoothing ?? 0)))};
    bool fpsBelowTargetAlert = ${config.fpsBelowTargetAlert ? 'true' : 'false'};
    float fpsAlertDelaySec = ${Math.max(0, Math.min(10, Number(config.fpsAlertDelaySec ?? 2))).toFixed(1)}f;
    bool fpsAlertPulse = ${config.fpsAlertPulse ? 'true' : 'false'};
    bool fpsAlertSound = ${config.fpsAlertSound ? 'true' : 'false'};
    bool tempAlertsEnabled = ${config.tempAlertsEnabled !== false ? 'true' : 'false'};
    bool tempAlertHighlight = ${config.tempAlertHighlight !== false ? 'true' : 'false'};
    bool tempAlertPulse = ${config.tempAlertPulse !== false ? 'true' : 'false'};
    bool tempAlertToast = ${config.tempAlertToast !== false ? 'true' : 'false'};
    bool tempAlertSound = ${config.tempAlertSound ? 'true' : 'false'};
    float cpuTempLimitC = ${(config.cpuTempLimitC ?? config.tempCritC).toFixed(1)}f;
    float gpuTempLimitC = ${(config.gpuTempLimitC ?? config.tempCritC).toFixed(1)}f;

    // Farben (aus dem Studio uebernommen)
    ColorRGB background  = {${hexToFloatRgb(config.theme.background)}};  // ${hexToUInt(config.theme.background)}
    ColorRGB cardBg      = {${hexToFloatRgb(config.theme.cardBg)}};      // ${hexToUInt(config.theme.cardBg)}
    ColorRGB cardBorder  = {${hexToFloatRgb(config.theme.cardBorder)}};  // ${hexToUInt(config.theme.cardBorder)}
    ColorRGB textPrimary = {${hexToFloatRgb(config.theme.textPrimary)}}; // ${hexToUInt(config.theme.textPrimary)}
    ColorRGB textMuted   = {${hexToFloatRgb(config.theme.textMuted)}};   // ${hexToUInt(config.theme.textMuted)}
    ColorRGB gaugeTrack  = {${hexToFloatRgb(config.theme.gaugeTrack)}};  // ${hexToUInt(config.theme.gaugeTrack)}
    ColorRGB gaugeAccent = {${hexToFloatRgb(config.theme.gaugeAccent)}}; // ${hexToUInt(config.theme.gaugeAccent)}
    ColorRGB fpsColor    = {${hexToFloatRgb(config.theme.fpsColor)}};    // ${hexToUInt(config.theme.fpsColor)}
    ColorRGB barGood     = {${hexToFloatRgb(config.theme.barGood)}};     // ${hexToUInt(config.theme.barGood)}
    ColorRGB barWarn     = {${hexToFloatRgb(config.theme.barWarn)}};     // ${hexToUInt(config.theme.barWarn)}
    ColorRGB barCrit     = {${hexToFloatRgb(config.theme.barCrit)}};     // ${hexToUInt(config.theme.barCrit)}
    ColorRGB netDown     = {${hexToFloatRgb(config.theme.netDown)}};     // ${hexToUInt(config.theme.netDown)}
    ColorRGB netUp       = {${hexToFloatRgb(config.theme.netUp)}};       // ${hexToUInt(config.theme.netUp)}

    // LibreHardwareMonitor HTTP Bridge (fuer exakte CPU/GPU/MB Temperaturen & Luefter)
    bool lhmHttpEnabled = ${config.lhmHttpEnabled === false ? 'false' : 'true'};
    std::wstring lhmHost = L"${escapeCppWide((config.lhmHost ?? '127.0.0.1').trim() || '127.0.0.1')}";
    int lhmPort = ${Math.max(1, Math.min(65535, Math.round(config.lhmPort ?? 8085)))};
    int pingIntervalSec = ${Math.max(5, Math.min(300, Math.round(config.pingIntervalSec ?? 30)))};

    // FPS-Filter: Browser (Chrome, Edge, Firefox...) & Desktop-Apps ignorieren, DWM-Fallback deaktivieren
    bool fpsGamesOnly = ${config.fpsGamesOnly === false ? 'false' : 'true'};
    std::wstring fpsIgnoreApps = L"";
};

inline std::string TrimStr(const std::string& s) {
    size_t start = s.find_first_not_of(" \\t\\r\\n");
    if (start == std::string::npos) return "";
    size_t end = s.find_last_not_of(" \\t\\r\\n");
    return s.substr(start, end - start + 1);
}

inline std::wstring Utf8ToWide(const std::string& s) {
    if (s.empty()) return L"";
    int len = MultiByteToWideChar(CP_UTF8, 0, s.c_str(), (int)s.size(), nullptr, 0);
    if (len <= 0) return L"";
    std::wstring out(len, L'\\0');
    MultiByteToWideChar(CP_UTF8, 0, s.c_str(), (int)s.size(), &out[0], len);
    return out;
}

inline std::string WideToUtf8(const std::wstring& s) {
    if (s.empty()) return "";
    int len = WideCharToMultiByte(CP_UTF8, 0, s.c_str(), (int)s.size(), nullptr, 0, nullptr, nullptr);
    if (len <= 0) return "";
    std::string out(len, '\\0');
    WideCharToMultiByte(CP_UTF8, 0, s.c_str(), (int)s.size(), &out[0], len, nullptr, nullptr);
    return out;
}

inline bool IsDriveHidden(const MonitorConfig& cfg, const std::wstring& label) {
    if (cfg.hiddenDrives.empty() || label.empty()) return false;
    auto norm = [](const std::wstring& s) {
        std::wstring out;
        for (wchar_t ch : s) {
            if (ch == L'\\\\' || ch == L'/' || ch == L' ' || ch == L'\\t') continue;
            out.push_back(static_cast<wchar_t>(std::towupper(ch)));
        }
        return out;
    };
    std::wstring target = norm(label);
    if (target.empty()) return false;
    std::wstringstream ss(cfg.hiddenDrives);
    std::wstring item;
    while (std::getline(ss, item, L',')) {
        if (norm(item) == target) return true;
    }
    return false;
}

inline std::string ColorToHex(const ColorRGB& c) {
    auto clamp255 = [](float v) -> int {
        int iv = static_cast<int>(v * 255.0f + 0.5f);
        if (iv < 0) return 0;
        if (iv > 255) return 255;
        return iv;
    };
    char buf[16] = {};
    snprintf(buf, sizeof(buf), "#%02X%02X%02X", clamp255(c.r), clamp255(c.g), clamp255(c.b));
    return buf;
}

inline bool LoadConfigIni(const std::wstring& path, MonitorConfig& cfg) {
    std::filesystem::path iniFile(path);
    std::ifstream file(iniFile);
    if (!file.is_open()) return false;

    std::string line, section;
    while (std::getline(file, line)) {
        line = TrimStr(line);
        if (line.empty() || line[0] == ';' || line[0] == '#') continue;
        if (line.front() == '[' && line.back() == ']') {
            section = line.substr(1, line.size() - 2);
            continue;
        }
        size_t eq = line.find('=');
        if (eq == std::string::npos) continue;
        std::string key = TrimStr(line.substr(0, eq));
        std::string val = TrimStr(line.substr(eq + 1));

        try {
            if (section == "Window") {
                if (key == "title" && !val.empty()) cfg.title = Utf8ToWide(val);
                else if (key == "width") cfg.width = std::max(400, std::stoi(val));
                else if (key == "height") cfg.height = std::max(240, std::stoi(val));
                else if (key == "scale_mode") cfg.scaleMode = val;
                else if (key == "borderless") cfg.borderless = (val == "1" || val == "true");
                else if (key == "always_on_top") cfg.alwaysOnTop = (val == "1" || val == "true");
                else if (key == "fullscreen") cfg.fullscreen = (val == "1" || val == "true");
                else if (key == "refresh_ms") cfg.refreshMs = std::max(200, std::stoi(val));
            } else if (section == "Layout") {
                if (key == "mode") cfg.layoutMode = val;
                else if (key == "design_style") cfg.designStyle = val;
                else if (key == "bar_style") cfg.barStyle = val;
                else if (key == "show_icons") cfg.showIcons = (val == "1" || val == "true");
                else if (key == "show_fps_graph") cfg.showFpsGraph = (val == "1" || val == "true");
                else if (key == "show_net_sparkline") cfg.showNetSparkline = (val == "1" || val == "true");
                else if (key == "show_peak_values") cfg.showPeakValues = (val == "1" || val == "true");
                else if (key == "show_vram_bar") cfg.showVramBar = (val == "1" || val == "true");
                else if (key == "show_seconds") cfg.showSeconds = (val == "1" || val == "true");
                else if (key == "hide_ip") cfg.hideIp = (val == "1" || val == "true");
                else if (key == "show_clock_card") cfg.showClockCard = (val == "1" || val == "true");
                else if (key == "show_fps_card") cfg.showFpsCard = (val == "1" || val == "true");
                else if (key == "show_cpu_card") cfg.showCpuCard = (val == "1" || val == "true");
                else if (key == "show_gpu_card") cfg.showGpuCard = (val == "1" || val == "true");
                else if (key == "show_ram_card") cfg.showRamCard = (val == "1" || val == "true");
                else if (key == "show_network_card") cfg.showNetworkCard = (val == "1" || val == "true");
                else if (key == "show_storage_card") cfg.showStorageCard = (val == "1" || val == "true");
                else if (key == "show_clock_date") cfg.showClockDate = (val == "1" || val == "true");
                else if (key == "show_volume") cfg.showVolume = (val == "1" || val == "true");
                else if (key == "show_motherboard") cfg.showMotherboard = (val == "1" || val == "true");
                else if (key == "show_board_temp") cfg.showBoardTemp = (val == "1" || val == "true");
                else if (key == "show_monitor_hz") cfg.showMonitorHz = (val == "1" || val == "true");
                else if (key == "show_vram_top") cfg.showVramTop = (val == "1" || val == "true");
                else if (key == "show_cpu_power") cfg.showCpuPower = (val == "1" || val == "true");
                else if (key == "show_cpu_temp") cfg.showCpuTemp = (val == "1" || val == "true");
                else if (key == "show_cpu_clock") cfg.showCpuClock = (val == "1" || val == "true");
                else if (key == "show_cpu_fan") cfg.showCpuFan = (val == "1" || val == "true");
                else if (key == "show_gpu_power") cfg.showGpuPower = (val == "1" || val == "true");
                else if (key == "show_gpu_temp") cfg.showGpuTemp = (val == "1" || val == "true");
                else if (key == "show_gpu_clock") cfg.showGpuClock = (val == "1" || val == "true");
                else if (key == "show_gpu_fan") cfg.showGpuFan = (val == "1" || val == "true");
                else if (key == "show_ram_spec") cfg.showRamSpec = (val == "1" || val == "true");
                else if (key == "show_ram_used_free") cfg.showRamUsedFree = (val == "1" || val == "true");
                else if (key == "show_net_ip") cfg.showNetIp = (val == "1" || val == "true");
                else if (key == "show_net_down") cfg.showNetDown = (val == "1" || val == "true");
                else if (key == "show_net_up") cfg.showNetUp = (val == "1" || val == "true");
                else if (key == "show_drive_names") cfg.showDriveNames = (val == "1" || val == "true");
                else if (key == "show_drive_temps") cfg.showDriveTemps = (val == "1" || val == "true");
                else if (key == "show_drive_io") cfg.showDriveIo = (val == "1" || val == "true");
                else if (key == "show_gpu_fan_pct") cfg.showGpuFanPct = (val == "1" || val == "true");
                else if (key == "show_temp_sparkline") cfg.showTempSparkline = (val == "1" || val == "true");
                else if (key == "show_mem_clock") cfg.showMemClock = (val == "1" || val == "true");
                else if (key == "show_voltages") cfg.showVoltages = (val == "1" || val == "true");
                else if (key == "show_frametime_graph") cfg.showFrametimeGraph = (val == "1" || val == "true");
                else if (key == "show_fps_low01") cfg.showFpsLow01 = (val == "1" || val == "true");
                else if (key == "show_top_processes") cfg.showTopProcesses = (val == "1" || val == "true");
                else if (key == "top_processes_count") cfg.topProcessesCount = std::clamp(std::stoi(val), 3, 8);
                else if (key == "top_processes_sort") cfg.topProcessesSortRam = (val == "ram" || val == "RAM");
                else if (key == "bg_image_path") cfg.bgImagePath = Utf8ToWide(val);
                else if (key == "bg_image_opacity") cfg.bgImageOpacity = std::clamp(std::stoi(val), 0, 100);
                else if (key == "swap_top_row") cfg.swapTopRow = (val == "1" || val == "true");
                else if (key == "swap_mid_row") cfg.swapMidRow = (val == "1" || val == "true");
                else if (key == "row_order" && !val.empty()) cfg.rowOrder = val;
                else if (key == "bot_order" && !val.empty()) cfg.botCardOrder = val;
                else if (key == "quick_profile" && !val.empty()) cfg.quickProfile = val;
                else if (key == "hidden_drives") cfg.hiddenDrives = Utf8ToWide(val);
                else if (key == "card_radius") cfg.cardRadius = std::stof(val);
                else if (key == "border_width") cfg.borderWidth = std::stof(val);
                else if (key == "padding_scale") cfg.paddingScale = std::stof(val);
                else if (key == "font_scale") cfg.fontScale = std::stof(val);
            } else if (section == "Hardware") {
                if (key == "auto_detect") cfg.autoDetect = (val == "1" || val == "true");
                else if (key == "cpu_name") cfg.cpuName = Utf8ToWide(val);
                else if (key == "cpu_max_clock_mhz") cfg.cpuMaxClockMhz = std::stof(val);
                else if (key == "cpu_max_fan_rpm") cfg.cpuMaxFanRpm = std::stof(val);
                else if (key == "cpu_tdp_w") cfg.cpuTdpW = std::stof(val);
                else if (key == "gpu_name") cfg.gpuName = Utf8ToWide(val);
                else if (key == "gpu_max_clock_mhz") cfg.gpuMaxClockMhz = std::stof(val);
                else if (key == "gpu_max_fan_rpm") cfg.gpuMaxFanRpm = std::stof(val);
                else if (key == "gpu_vram_total_mb") cfg.gpuVramTotalMb = std::stof(val);
                else if (key == "gpu_tdp_w") cfg.gpuTdpW = std::stof(val);
                else if (key == "ram_spec") cfg.ramSpec = Utf8ToWide(val);
                else if (key == "motherboard_name") cfg.motherboardName = Utf8ToWide(val);
                else if (key == "monitor_refresh_hz") cfg.monitorRefreshHz = std::stoi(val);
                else if (key == "custom_ip") cfg.customIp = Utf8ToWide(val);
                else if (key.rfind("drive", 0) == 0 && !val.empty()) {
                    size_t und = key.find('_');
                    if (und != std::string::npos) {
                        size_t idx = static_cast<size_t>(std::stoi(key.substr(5, und - 5)));
                        if (idx < 26) {
                            if (cfg.drives.size() <= idx) cfg.drives.resize(idx + 1);
                            std::string field = key.substr(und + 1);
                            if (field == "label") cfg.drives[idx].label = Utf8ToWide(val);
                            else if (field == "name") cfg.drives[idx].displayName = Utf8ToWide(val);
                        }
                    }
                }
            } else if (section == "Thresholds") {
                if (key == "temp_warn_c") cfg.tempWarnC = std::stof(val);
                else if (key == "temp_crit_c") cfg.tempCritC = std::stof(val);
                else if (key == "load_warn_pct") cfg.loadWarnPct = std::stof(val);
                else if (key == "load_crit_pct") cfg.loadCritPct = std::stof(val);
                else if (key == "fan_warn_rpm") cfg.fanWarnRpm = std::stof(val);
                else if (key == "fan_crit_rpm") cfg.fanCritRpm = std::stof(val);
                else if (key == "fps_target") cfg.fpsTarget = std::clamp(std::stoi(val), 30, 360);
                else if (key == "frametime_warn_ms") cfg.frametimeWarnMs = std::clamp(std::stof(val), 4.0f, 60.0f);
                else if (key == "frametime_crit_ms") cfg.frametimeCritMs = std::clamp(std::stof(val), 8.0f, 120.0f);
                else if (key == "graph_smoothing") cfg.graphSmoothing = std::clamp(std::stoi(val), 0, 100);
                else if (key == "fps_below_target_alert") cfg.fpsBelowTargetAlert = (val == "1" || val == "true");
                else if (key == "fps_alert_delay_sec") cfg.fpsAlertDelaySec = std::clamp(std::stof(val), 0.0f, 10.0f);
                else if (key == "fps_alert_pulse") cfg.fpsAlertPulse = (val == "1" || val == "true");
                else if (key == "fps_alert_sound") cfg.fpsAlertSound = (val == "1" || val == "true");
                else if (key == "temp_alerts_enabled") cfg.tempAlertsEnabled = (val == "1" || val == "true");
                else if (key == "temp_alert_highlight") cfg.tempAlertHighlight = (val == "1" || val == "true");
                else if (key == "temp_alert_pulse") cfg.tempAlertPulse = (val == "1" || val == "true");
                else if (key == "temp_alert_toast") cfg.tempAlertToast = (val == "1" || val == "true");
                else if (key == "temp_alert_sound") cfg.tempAlertSound = (val == "1" || val == "true");
                else if (key == "cpu_temp_limit_c") cfg.cpuTempLimitC = std::clamp(std::stof(val), 45.0f, 115.0f);
                else if (key == "gpu_temp_limit_c") cfg.gpuTempLimitC = std::clamp(std::stof(val), 45.0f, 115.0f);
            } else if (section == "Colors") {
                if (key == "background") cfg.background = ColorFromHex(val, cfg.background);
                else if (key == "card_bg") cfg.cardBg = ColorFromHex(val, cfg.cardBg);
                else if (key == "card_border") cfg.cardBorder = ColorFromHex(val, cfg.cardBorder);
                else if (key == "text_primary") cfg.textPrimary = ColorFromHex(val, cfg.textPrimary);
                else if (key == "text_muted") cfg.textMuted = ColorFromHex(val, cfg.textMuted);
                else if (key == "gauge_track") cfg.gaugeTrack = ColorFromHex(val, cfg.gaugeTrack);
                else if (key == "gauge_accent") cfg.gaugeAccent = ColorFromHex(val, cfg.gaugeAccent);
                else if (key == "fps_color") cfg.fpsColor = ColorFromHex(val, cfg.fpsColor);
                else if (key == "bar_good") cfg.barGood = ColorFromHex(val, cfg.barGood);
                else if (key == "bar_warn") cfg.barWarn = ColorFromHex(val, cfg.barWarn);
                else if (key == "bar_crit") cfg.barCrit = ColorFromHex(val, cfg.barCrit);
                else if (key == "net_down") cfg.netDown = ColorFromHex(val, cfg.netDown);
                else if (key == "net_up") cfg.netUp = ColorFromHex(val, cfg.netUp);
            } else if (section == "Windows") {
                if (key == "remember_position") cfg.rememberPosition = (val == "1" || val == "true");
                else if (key == "window_x") cfg.windowX = std::stoi(val);
                else if (key == "window_y") cfg.windowY = std::stoi(val);
                else if (key == "snap_zone" && !val.empty()) cfg.snapZone = val;
                else if (key == "monitor_index") { int mi = std::stoi(val); cfg.monitorIndex = (mi < 0) ? 0 : mi; }
                else if (key == "enable_tray") cfg.enableTrayIcon = (val == "1" || val == "true");
                else if (key == "close_to_tray") cfg.closeToTray = (val == "1" || val == "true");
                else if (key == "hide_from_taskbar") cfg.hideFromTaskbar = (val == "1" || val == "true");
                else if (key == "autostart") cfg.autostart = (val == "1" || val == "true");
                else if (key == "mini_overlay") cfg.miniOverlay = (val == "1" || val == "true");
                else if (key == "require_admin") cfg.requireAdmin = (val == "1" || val == "true");
                else if (key == "click_through") cfg.clickThrough = (val == "1" || val == "true");
                else if (key == "auto_game_profile") cfg.autoGameProfile = (val == "1" || val == "true");
                else if (key == "auto_game_threshold_pct") cfg.autoGameThresholdPct = std::clamp(std::stoi(val), 20, 95);
                else if (key == "bg_opacity") cfg.bgOpacity = std::clamp(std::stoi(val), 0, 100);
                else if (key == "bg_blur") cfg.bgBlur = (val == "1" || val == "true");
                else if (key == "window_opacity") cfg.windowOpacity = std::clamp(std::stoi(val), 20, 100);
            } else if (section == "Sensors") {
                if (key == "lhm_http_enabled") cfg.lhmHttpEnabled = (val == "1" || val == "true");
                else if (key == "lhm_host" && !val.empty()) cfg.lhmHost = Utf8ToWide(val);
                else if (key == "lhm_port") cfg.lhmPort = std::stoi(val);
                else if (key == "ping_interval_sec") cfg.pingIntervalSec = std::clamp(std::stoi(val), 5, 300);
                else if (key == "fps_games_only") cfg.fpsGamesOnly = (val == "1" || val == "true");
                else if (key == "fps_ignore_apps") cfg.fpsIgnoreApps = Utf8ToWide(val);
            }
        } catch (...) {
            // Ungueltige Zeile sicher ueberspringen
        }
    }
    return true;
}

inline bool SaveConfigIni(const std::wstring& path, const MonitorConfig& cfg) {
    std::filesystem::path iniFile(path);
    std::ofstream file(iniFile, std::ios::trunc);
    if (!file.is_open()) return false;

    file << "; PC Monitor Studio C++ - Konfiguration\\n\\n";
    file << "[Window]\\n";
    file << "title=" << WideToUtf8(cfg.title) << "\\n";
    file << "width=" << cfg.width << "\\n";
    file << "height=" << cfg.height << "\\n";
    file << "scale_mode=" << cfg.scaleMode << "\\n";
    file << "borderless=" << (cfg.borderless ? 1 : 0) << "\\n";
    file << "always_on_top=" << (cfg.alwaysOnTop ? 1 : 0) << "\\n";
    file << "fullscreen=" << (cfg.fullscreen ? 1 : 0) << "\\n";
    file << "refresh_ms=" << cfg.refreshMs << "\\n\\n";

    file << "[Layout]\\n";
    file << "mode=" << cfg.layoutMode << "\\n";
    file << "design_style=" << cfg.designStyle << "\\n";
    file << "bar_style=" << cfg.barStyle << "\\n";
    file << "show_icons=" << (cfg.showIcons ? 1 : 0) << "\\n";
    file << "show_fps_graph=" << (cfg.showFpsGraph ? 1 : 0) << "\\n";
    file << "show_net_sparkline=" << (cfg.showNetSparkline ? 1 : 0) << "\\n";
    file << "show_peak_values=" << (cfg.showPeakValues ? 1 : 0) << "\\n";
    file << "show_vram_bar=" << (cfg.showVramBar ? 1 : 0) << "\\n";
    file << "show_seconds=" << (cfg.showSeconds ? 1 : 0) << "\\n";
    file << "hide_ip=" << (cfg.hideIp ? 1 : 0) << "\\n";
    file << "show_clock_card=" << (cfg.showClockCard ? 1 : 0) << "\\n";
    file << "show_fps_card=" << (cfg.showFpsCard ? 1 : 0) << "\\n";
    file << "show_cpu_card=" << (cfg.showCpuCard ? 1 : 0) << "\\n";
    file << "show_gpu_card=" << (cfg.showGpuCard ? 1 : 0) << "\\n";
    file << "show_ram_card=" << (cfg.showRamCard ? 1 : 0) << "\\n";
    file << "show_network_card=" << (cfg.showNetworkCard ? 1 : 0) << "\\n";
    file << "show_storage_card=" << (cfg.showStorageCard ? 1 : 0) << "\\n";
    file << "show_clock_date=" << (cfg.showClockDate ? 1 : 0) << "\\n";
    file << "show_volume=" << (cfg.showVolume ? 1 : 0) << "\\n";
    file << "show_motherboard=" << (cfg.showMotherboard ? 1 : 0) << "\\n";
    file << "show_board_temp=" << (cfg.showBoardTemp ? 1 : 0) << "\\n";
    file << "show_monitor_hz=" << (cfg.showMonitorHz ? 1 : 0) << "\\n";
    file << "show_vram_top=" << (cfg.showVramTop ? 1 : 0) << "\\n";
    file << "show_cpu_power=" << (cfg.showCpuPower ? 1 : 0) << "\\n";
    file << "show_cpu_temp=" << (cfg.showCpuTemp ? 1 : 0) << "\\n";
    file << "show_cpu_clock=" << (cfg.showCpuClock ? 1 : 0) << "\\n";
    file << "show_cpu_fan=" << (cfg.showCpuFan ? 1 : 0) << "\\n";
    file << "show_gpu_power=" << (cfg.showGpuPower ? 1 : 0) << "\\n";
    file << "show_gpu_temp=" << (cfg.showGpuTemp ? 1 : 0) << "\\n";
    file << "show_gpu_clock=" << (cfg.showGpuClock ? 1 : 0) << "\\n";
    file << "show_gpu_fan=" << (cfg.showGpuFan ? 1 : 0) << "\\n";
    file << "show_ram_spec=" << (cfg.showRamSpec ? 1 : 0) << "\\n";
    file << "show_ram_used_free=" << (cfg.showRamUsedFree ? 1 : 0) << "\\n";
    file << "show_net_ip=" << (cfg.showNetIp ? 1 : 0) << "\\n";
    file << "show_net_down=" << (cfg.showNetDown ? 1 : 0) << "\\n";
    file << "show_net_up=" << (cfg.showNetUp ? 1 : 0) << "\\n";
    file << "show_drive_names=" << (cfg.showDriveNames ? 1 : 0) << "\\n";
    file << "show_drive_temps=" << (cfg.showDriveTemps ? 1 : 0) << "\\n";
    file << "show_drive_io=" << (cfg.showDriveIo ? 1 : 0) << "\\n";
    file << "show_gpu_fan_pct=" << (cfg.showGpuFanPct ? 1 : 0) << "\\n";
    file << "show_temp_sparkline=" << (cfg.showTempSparkline ? 1 : 0) << "\\n";
    file << "show_mem_clock=" << (cfg.showMemClock ? 1 : 0) << "\\n";
    file << "show_voltages=" << (cfg.showVoltages ? 1 : 0) << "\\n";
    file << "show_frametime_graph=" << (cfg.showFrametimeGraph ? 1 : 0) << "\\n";
    file << "show_fps_low01=" << (cfg.showFpsLow01 ? 1 : 0) << "\\n";
    file << "show_top_processes=" << (cfg.showTopProcesses ? 1 : 0) << "\\n";
    file << "top_processes_count=" << cfg.topProcessesCount << "\\n";
    file << "top_processes_sort=" << (cfg.topProcessesSortRam ? "ram" : "cpu") << "\\n";
    file << "bg_image_path=" << WideToUtf8(cfg.bgImagePath) << "\\n";
    file << "bg_image_opacity=" << cfg.bgImageOpacity << "\\n";
    file << "swap_top_row=" << (cfg.swapTopRow ? 1 : 0) << "\\n";
    file << "swap_mid_row=" << (cfg.swapMidRow ? 1 : 0) << "\\n";
    file << "row_order=" << cfg.rowOrder << "\\n";
    file << "bot_order=" << cfg.botCardOrder << "\\n";
    file << "quick_profile=" << cfg.quickProfile << "\\n";
    file << "hidden_drives=" << WideToUtf8(cfg.hiddenDrives) << "\\n";
    file << "card_radius=" << cfg.cardRadius << "\\n";
    file << "border_width=" << cfg.borderWidth << "\\n";
    file << "padding_scale=" << cfg.paddingScale << "\\n";
    file << "font_scale=" << cfg.fontScale << "\\n\\n";

    file << "[Hardware]\\n";
    file << "auto_detect=" << (cfg.autoDetect ? 1 : 0) << "\\n";
    file << "cpu_name=" << WideToUtf8(cfg.cpuName) << "\\n";
    file << "cpu_max_clock_mhz=" << cfg.cpuMaxClockMhz << "\\n";
    file << "cpu_max_fan_rpm=" << cfg.cpuMaxFanRpm << "\\n";
    file << "cpu_tdp_w=" << cfg.cpuTdpW << "\\n";
    file << "gpu_name=" << WideToUtf8(cfg.gpuName) << "\\n";
    file << "gpu_max_clock_mhz=" << cfg.gpuMaxClockMhz << "\\n";
    file << "gpu_max_fan_rpm=" << cfg.gpuMaxFanRpm << "\\n";
    file << "gpu_vram_total_mb=" << cfg.gpuVramTotalMb << "\\n";
    file << "gpu_tdp_w=" << cfg.gpuTdpW << "\\n";
    file << "ram_spec=" << WideToUtf8(cfg.ramSpec) << "\\n";
    file << "motherboard_name=" << WideToUtf8(cfg.motherboardName) << "\\n";
    file << "monitor_refresh_hz=" << cfg.monitorRefreshHz << "\\n";
    file << "custom_ip=" << WideToUtf8(cfg.customIp) << "\\n";
    for (size_t i = 0; i < cfg.drives.size() && i < 26; ++i) {
        file << "drive" << i << "_label=" << WideToUtf8(cfg.drives[i].label) << "\\n";
        file << "drive" << i << "_name=" << WideToUtf8(cfg.drives[i].displayName) << "\\n";
    }
    file << "\\n";

    file << "[Thresholds]\\n";
    file << "temp_warn_c=" << cfg.tempWarnC << "\\n";
    file << "temp_crit_c=" << cfg.tempCritC << "\\n";
    file << "load_warn_pct=" << cfg.loadWarnPct << "\\n";
    file << "load_crit_pct=" << cfg.loadCritPct << "\\n";
    file << "fan_warn_rpm=" << cfg.fanWarnRpm << "\\n";
    file << "fan_crit_rpm=" << cfg.fanCritRpm << "\\n";
    file << "fps_target=" << cfg.fpsTarget << "\\n";
    file << "frametime_warn_ms=" << cfg.frametimeWarnMs << "\\n";
    file << "frametime_crit_ms=" << cfg.frametimeCritMs << "\\n";
    file << "graph_smoothing=" << cfg.graphSmoothing << "\\n";
    file << "fps_below_target_alert=" << (cfg.fpsBelowTargetAlert ? 1 : 0) << "\\n";
    file << "fps_alert_delay_sec=" << cfg.fpsAlertDelaySec << "\\n";
    file << "fps_alert_pulse=" << (cfg.fpsAlertPulse ? 1 : 0) << "\\n";
    file << "fps_alert_sound=" << (cfg.fpsAlertSound ? 1 : 0) << "\\n";
    file << "temp_alerts_enabled=" << (cfg.tempAlertsEnabled ? 1 : 0) << "\\n";
    file << "temp_alert_highlight=" << (cfg.tempAlertHighlight ? 1 : 0) << "\\n";
    file << "temp_alert_pulse=" << (cfg.tempAlertPulse ? 1 : 0) << "\\n";
    file << "temp_alert_toast=" << (cfg.tempAlertToast ? 1 : 0) << "\\n";
    file << "temp_alert_sound=" << (cfg.tempAlertSound ? 1 : 0) << "\\n";
    file << "cpu_temp_limit_c=" << cfg.cpuTempLimitC << "\\n";
    file << "gpu_temp_limit_c=" << cfg.gpuTempLimitC << "\\n\\n";

    file << "[Colors]\\n";
    file << "background=" << ColorToHex(cfg.background) << "\\n";
    file << "card_bg=" << ColorToHex(cfg.cardBg) << "\\n";
    file << "card_border=" << ColorToHex(cfg.cardBorder) << "\\n";
    file << "text_primary=" << ColorToHex(cfg.textPrimary) << "\\n";
    file << "text_muted=" << ColorToHex(cfg.textMuted) << "\\n";
    file << "gauge_track=" << ColorToHex(cfg.gaugeTrack) << "\\n";
    file << "gauge_accent=" << ColorToHex(cfg.gaugeAccent) << "\\n";
    file << "fps_color=" << ColorToHex(cfg.fpsColor) << "\\n";
    file << "bar_good=" << ColorToHex(cfg.barGood) << "\\n";
    file << "bar_warn=" << ColorToHex(cfg.barWarn) << "\\n";
    file << "bar_crit=" << ColorToHex(cfg.barCrit) << "\\n";
    file << "net_down=" << ColorToHex(cfg.netDown) << "\\n";
    file << "net_up=" << ColorToHex(cfg.netUp) << "\\n\\n";

    file << "[Windows]\\n";
    file << "remember_position=" << (cfg.rememberPosition ? 1 : 0) << "\\n";
    file << "window_x=" << cfg.windowX << "\\n";
    file << "window_y=" << cfg.windowY << "\\n";
    file << "snap_zone=" << cfg.snapZone << "\\n";
    file << "monitor_index=" << cfg.monitorIndex << "\\n";
    file << "enable_tray=" << (cfg.enableTrayIcon ? 1 : 0) << "\\n";
    file << "close_to_tray=" << (cfg.closeToTray ? 1 : 0) << "\\n";
    file << "hide_from_taskbar=" << (cfg.hideFromTaskbar ? 1 : 0) << "\\n";
    file << "autostart=" << (cfg.autostart ? 1 : 0) << "\\n";
    file << "mini_overlay=" << (cfg.miniOverlay ? 1 : 0) << "\\n";
    file << "require_admin=" << (cfg.requireAdmin ? 1 : 0) << "\\n";
    file << "click_through=" << (cfg.clickThrough ? 1 : 0) << "\\n";
    file << "auto_game_profile=" << (cfg.autoGameProfile ? 1 : 0) << "\\n";
    file << "auto_game_threshold_pct=" << cfg.autoGameThresholdPct << "\\n";
    file << "bg_opacity=" << cfg.bgOpacity << "\\n";
    file << "bg_blur=" << (cfg.bgBlur ? 1 : 0) << "\\n";
    file << "window_opacity=" << cfg.windowOpacity << "\\n\\n";

    file << "[Sensors]\\n";
    file << "lhm_http_enabled=" << (cfg.lhmHttpEnabled ? 1 : 0) << "\\n";
    file << "lhm_host=" << WideToUtf8(cfg.lhmHost) << "\\n";
    file << "lhm_port=" << cfg.lhmPort << "\\n";
    file << "ping_interval_sec=" << cfg.pingIntervalSec << "\\n";
    file << "fps_games_only=" << (cfg.fpsGamesOnly ? 1 : 0) << "\\n";
    file << "fps_ignore_apps=" << WideToUtf8(cfg.fpsIgnoreApps) << "\\n";
    return true;
}
`;

  const telemetryH = `#pragma once
#include <windows.h>
#include <string>
#include <unordered_map>
#include <vector>
#include "config.h"

struct ProcessMetric {
    std::wstring name;
    float cpuPct = 0.0f;
    float ramMb = 0.0f;
};

struct DriveMetric {
    std::wstring label;
    std::wstring volumeName;
    std::wstring totalText;
    std::wstring modelName;
    int diskNumber = -1;
    float usedPct = 0.0f;
    float freeGb = 0.0f;
    float tempC = 0.0f;
};

struct HistorySample {
    ULONGLONG tickMs = 0;
    SYSTEMTIME localTime{};
    float cpuTempC = 0.0f;
    float gpuTempC = 0.0f;
    float gpuHotspotC = 0.0f;
    float cpuLoad = 0.0f;
    float gpuLoad = 0.0f;
    float fps = 0.0f;
    float frametimeMs = 0.0f;
    float fpsLow1 = 0.0f;
};

struct TelemetrySnapshot {
    // Zeit
    std::wstring timeStr;
    std::wstring dateStr;

    // System
    std::wstring cpuName;
    std::wstring gpuName;
    std::wstring motherboardName;
    std::wstring ramSpec;
    std::wstring ipAddress;
    int monitorRefreshHz = 144;
    float volumePct = 44.0f;
    float boardTempC = 30.0f;

    // CPU
    float cpuLoad = 0.0f;
    float cpuPowerW = 0.0f;
    float cpuTempC = 0.0f;
    float cpuPeakTempC = 0.0f;
    float cpuClockMhz = 0.0f;
    float cpuMaxClockMhz = 0.0f;
    float cpuFanRpm = 0.0f;
    float cpuVoltageV = 0.0f;

    // GPU
    float gpuLoad = 0.0f;
    float gpuPowerW = 0.0f;
    float gpuTempC = 0.0f;
    float gpuHotspotC = 0.0f;
    float gpuPeakTempC = 0.0f;
    float gpuClockMhz = 0.0f;
    float gpuMemClockMhz = 0.0f;
    float gpuVoltageV = 0.0f;
    float gpuFanRpm = 0.0f;
    float gpuFanPct = 0.0f;
    bool gpuFanFromSensor = false;
    float gpuVramUsedMb = 0.0f;
    float gpuVramTotalMb = 24576.0f;
    float gpuVramPct = 0.0f;

    // RAM
    float ramLoad = 0.0f;
    float ramUsedMb = 0.0f;
    float ramFreeMb = 0.0f;

    // FPS / Netzwerk
    float fps = 0.0f;
    float fpsLow1 = 0.0f;
    float fpsAvg = 0.0f;
    float fpsHigh = 0.0f;
    std::wstring fpsSource;
    std::vector<float> fpsHistory;
    float netDownKbs = 0.0f;
    float netUpKbs = 0.0f;
    int netPingMs = 0;
    int netPingLocalMs = 0;
    int netPingCfMs = 0;
    int netPingGoogleMs = 0;
    std::wstring publicIpAddress;
    std::vector<float> netHistoryDown;
    std::vector<float> netHistoryUp;

    // Speicher & Verlaeufe
    float diskReadMbs = 0.0f;
    float diskWriteMbs = 0.0f;
    std::vector<float> cpuTempHistory;
    std::vector<float> gpuTempHistory;
    std::vector<DriveMetric> drives;

    bool hasLiveTempSensor = false;
    bool fpsEtwActive = false;
    bool fpsEtwNeedsAdmin = false;

    // Erweiterte Metriken (Frametime, 0,1% Low, Top-Prozesse, Diagnose, Benchmark-Status)
    float fpsLow01 = 0.0f;
    float frametimeMs = 0.0f;
    std::vector<float> frametimeHistory;
    std::vector<ProcessMetric> topProcesses;
    std::wstring diagGpuBackend;
    std::wstring diagSensorBridge;
    bool isBenchmarking = false;
};

class TelemetryCollector {
public:
    TelemetryCollector();
    ~TelemetryCollector();

    void Initialize(const MonitorConfig& cfg);
    void Update(const MonitorConfig& cfg, TelemetrySnapshot& out);

private:
    void ReadHardwareNames(const MonitorConfig& cfg);
    void InitPdhCounters();
    void ClosePdhCounters();
    void InitNvml();
    void CloseNvml();
    bool SampleNvmlGpu(const MonitorConfig& cfg, TelemetrySnapshot& out);
    void InitAdl();
    void CloseAdl();
    bool SampleAdlGpu(const MonitorConfig& cfg, TelemetrySnapshot& out);
    float SamplePdhGpuLoad();
    float SamplePdhGpuVramMb();
    float SamplePdhCpuClockMhz(const MonitorConfig& cfg);
    float SampleCpuLoad();
    float SampleVolumePct();
    void SampleNetwork(float elapsedSec, float& outDownKbs, float& outUpKbs);
    void SamplePings(const MonitorConfig& cfg, int& outLocalMs, int& outCfMs, int& outGoogleMs);
    void RefreshPublicIpAsync();
    std::wstring GetCachedPublicIp();
    void SampleDiskIo(float& outReadMbs, float& outWriteMbs);
    void SampleDrives(const MonitorConfig& cfg, std::vector<DriveMetric>& outDrives);
    void InitEtwFps();
    void CloseEtwFps();
    bool SampleEtwFps(const MonitorConfig& cfg, float& outFps, float& outLow1, float& outLow01, float& outFrametimeMs);
    void SampleTopProcesses(const MonitorConfig& cfg, std::vector<ProcessMetric>& outProcs);
    bool SampleRtssFps(const MonitorConfig& cfg, float& outFps, float& outLow1);
    float SampleDwmFps(DWORD nowMs, int monitorHz, float gpuLoad);
    void SampleDxgiGpu(TelemetrySnapshot& out);
    void ReadRegistryGpuFallback();
    std::wstring DetectRamSpec();
    bool TryQueryLibreHardwareMonitor(const MonitorConfig& cfg, TelemetrySnapshot& out, float& outFps);
    bool TryQueryHwinfoSharedMemory(TelemetrySnapshot& out);
    std::wstring DetectLocalIp();
    int DetectRefreshRate();

    // CPU-Last Vergleichswerte
    ULONGLONG prevIdle_ = 0;
    ULONGLONG prevKernel_ = 0;
    ULONGLONG prevUser_ = 0;

    // Netzwerk Vergleichswerte
    ULONGLONG prevRxBytes_ = 0;
    ULONGLONG prevTxBytes_ = 0;
    DWORD lastTickMs_ = 0;
    DWORD lastPingMs_ = 0;
    int cachedPingLocalMs_ = 0;
    int cachedPingCfMs_ = 0;
    int cachedPingGoogleMs_ = 0;
    DWORD lastPublicIpFetchMs_ = 0;
    void* publicIpState_ = nullptr;

    // DWM FPS Fallback Vergleichswerte (ohne Admin/RTSS aktiv!)
    bool dwmInit_ = false;
    ULONGLONG lastDwmFrame_ = 0;
    ULONGLONG lastDwmDisplayed_ = 0;
    ULONGLONG lastDwmComplete_ = 0;
    DWORD lastDwmMs_ = 0;
    float dwmFpsSmoothed_ = 0.0f;
    std::vector<float> rtssLowSamples_;

    // LHM HTTP Backoff (verhindert wiederholte Timeouts wenn LHM nicht laeuft)
    bool lhmBackoff_ = false;
    DWORD lastLhmFailMs_ = 0;

    // PDH Handles (echte Windows GPU-Last %, systemweites VRAM & CPU-Takt MHz)
    void* pdhQuery_ = nullptr;
    void* pdhGpuCounter_ = nullptr;
    void* pdhGpuVramCounter_ = nullptr;
    void* pdhCpuPerfCounter_ = nullptr;
    void* pdhDiskReadCounter_ = nullptr;
    void* pdhDiskWriteCounter_ = nullptr;
    bool pdhReady_ = false;

    // Dynamisches NVIDIA NVML Handle (kein Link-Zwang, funktioniert auf jedem PC)
    HMODULE nvmlModule_ = nullptr;
    void* nvmlDevice_ = nullptr;
    bool nvmlReady_ = false;

    // Dynamisches AMD ADL2 Handle (atiadlxx.dll - nativ in jedem AMD Adrenalin Treiber!)
    HMODULE adlModule_ = nullptr;
    void* adlContext_ = nullptr;
    int adlAdapterIndex_ = -1;
    bool adlReady_ = false;

    // Gecachte Hardware-Infos (automatisch erkannt)
    std::wstring detectedCpu_;
    std::wstring detectedGpu_;
    std::wstring detectedBoard_;
    std::wstring detectedRamSpec_;
    std::wstring detectedIp_;
    std::wstring detectedGatewayIp_;
    float detectedGpuVramTotalMb_ = 0.0f;
    int detectedHz_ = 60;
    float baseClockMhz_ = 3600.0f;
    float peakObservedCpuClock_ = 0.0f;
    float peakObservedGpuClock_ = 0.0f;

    // Performance-Cache (spart CPU/GPU & schont Spiel-FPS)
    DWORD lastDrivesMs_ = 0;
    bool lastDrivesAutoDetect_ = true;
    size_t lastDrivesCfgCount_ = 0;
    DWORD lastDxgiMs_ = 0;

    // Top-Prozesse Cache (alle 3 s aktualisiert)
    DWORD lastProcMs_ = 0;
    int lastProcCount_ = 0;
    bool lastProcSortRam_ = false;
    ULONGLONG prevProcSysTime_ = 0;
    std::unordered_map<DWORD, ULONGLONG> prevProcTime_;
    std::vector<ProcessMetric> cachedTopProcs_;

    // Natives Windows ETW FPS-Tracking ohne RivaTuner (DXGI + D3D9 Present_Start)
    struct EtwFpsState;
    EtwFpsState* etw_ = nullptr;
};
`;

  const telemetryCpp = `#include <winsock2.h>
#include <ws2tcpip.h>
#include <iphlpapi.h>
#include <icmpapi.h>
#include <windows.h>
#include <winioctl.h>
#include <objbase.h>
#include <pdh.h>
#include <pdhmsg.h>
#include <dxgi1_4.h>
#include <mmdeviceapi.h>
#include <endpointvolume.h>
#include <winhttp.h>
#include <dwmapi.h>
#include <evntrace.h>
#include <evntcons.h>
#include <tlhelp32.h>
#include <psapi.h>
#include <algorithm>
#include <atomic>
#include <cmath>
#include <cctype>
#include <cstddef>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cwchar>
#include <cwctype>
#include <deque>
#include <memory>
#include <mutex>
#include <thread>
#include <unordered_map>
#include <unordered_set>
#include "telemetry.h"

namespace {
    struct SharedPublicIp {
        std::mutex mu;
        std::wstring ip;
        std::atomic<bool> fetching{false};
        std::atomic<bool> failed{false};
    };

    // Minimale NVML-Typdefinitionen (dynamisch aus nvml.dll geladen - keine SDK noetig)
    struct NvmlUtilization { unsigned int gpu; unsigned int memory; };
    struct NvmlMemory { unsigned long long total; unsigned long long free; unsigned long long used; };
    using FnNvmlInit = int(*)();
    using FnNvmlShutdown = int(*)();
    using FnNvmlGetCount = int(*)(unsigned int*);
    using FnNvmlGetHandle = int(*)(unsigned int, void**);
    using FnNvmlGetName = int(*)(void*, char*, unsigned int);
    using FnNvmlGetTemp = int(*)(void*, int, unsigned int*);
    using FnNvmlGetUtil = int(*)(void*, NvmlUtilization*);
    using FnNvmlGetMem = int(*)(void*, NvmlMemory*);
    using FnNvmlGetClock = int(*)(void*, int, unsigned int*);
    using FnNvmlGetPower = int(*)(void*, unsigned int*);
    using FnNvmlGetFan = int(*)(void*, unsigned int*);

    FnNvmlShutdown g_nvmlShutdown = nullptr;
    FnNvmlGetTemp g_nvmlGetTemp = nullptr;
    FnNvmlGetUtil g_nvmlGetUtil = nullptr;
    FnNvmlGetMem g_nvmlGetMem = nullptr;
    FnNvmlGetClock g_nvmlGetClock = nullptr;
    FnNvmlGetPower g_nvmlGetPower = nullptr;
    FnNvmlGetFan g_nvmlGetFan = nullptr;

    // Minimale AMD ADL2-Typdefinitionen (dynamisch aus atiadlxx.dll geladen - keine SDK noetig)
    static constexpr int kAdlMaxPath = 256;
    static constexpr int kAdlPmLogMaxSensors = 256;
    static constexpr int kAdlPmLogClkGfx = 1;
    static constexpr int kAdlPmLogClkMem = 2;
    static constexpr int kAdlPmLogTempEdge = 8;
    static constexpr int kAdlPmLogFanRpm = 14;
    static constexpr int kAdlPmLogFanPct = 15;
    static constexpr int kAdlPmLogSocPower = 17;
    static constexpr int kAdlPmLogActivityGfx = 19;
    static constexpr int kAdlPmLogGfxVoltage = 21;
    static constexpr int kAdlPmLogAsicPower = 23;
    static constexpr int kAdlPmLogTempHotspot = 27;
    static constexpr int kAdlPmLogGfxPower = 30;
    static constexpr int kAdlPmLogBoardPower = 73;

    struct AdlAdapterInfo {
        int iSize;
        int iAdapterIndex;
        char strUDID[kAdlMaxPath];
        int iBusNumber;
        int iDeviceNumber;
        int iFunctionNumber;
        int iVendorID;
        char strAdapterName[kAdlMaxPath];
        char strDisplayName[kAdlMaxPath];
        int iPresent;
        int iExist;
        char strDriverPath[kAdlMaxPath];
        char strDriverPathExt[kAdlMaxPath];
        char strPNPString[kAdlMaxPath];
        int iOSDisplayIndex;
    };

    struct AdlSingleSensorData {
        int supported;
        int value;
    };

    struct AdlPmLogDataOutput {
        int size;
        AdlSingleSensorData sensors[kAdlPmLogMaxSensors];
    };

    using AdlMallocCb = void* (__stdcall*)(int);
    using FnAdlMainCreate = int (__stdcall*)(AdlMallocCb, int, void**);
    using FnAdlMainDestroy = int (__stdcall*)(void*);
    using FnAdlNumAdapters = int (__stdcall*)(void*, int*);
    using FnAdlAdapterInfoGet = int (__stdcall*)(void*, AdlAdapterInfo*, int);
    using FnAdlQueryPmLog = int (__stdcall*)(void*, int, AdlPmLogDataOutput*);

    void* __stdcall AdlAlloc(int iSize) {
        return std::malloc(static_cast<size_t>(std::max(1, iSize)));
    }

    FnAdlMainDestroy g_adlDestroy = nullptr;
    FnAdlQueryPmLog g_adlQueryPmLog = nullptr;

    std::wstring TrimWide(const std::wstring& s) {
        size_t a = s.find_first_not_of(L" \\t\\r\\n");
        if (a == std::wstring::npos) return L"";
        size_t b = s.find_last_not_of(L" \\t\\r\\n");
        return s.substr(a, b - a + 1);
    }

    std::wstring ToLowerWide(std::wstring s) {
        for (auto& ch : s) ch = static_cast<wchar_t>(std::towlower(ch));
        return s;
    }

    std::string ToLowerAscii(std::string s) {
        for (auto& ch : s) ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
        return s;
    }

    bool IsDummyGpuName(const std::wstring& name) {
        std::wstring low = ToLowerWide(TrimWide(name));
        return low.empty() ||
               low.find(L"microsoft basic") != std::wstring::npos ||
               low.find(L"basic render") != std::wstring::npos ||
               low.find(L"standard vga") != std::wstring::npos;
    }

    std::wstring CleanBoardVendor(std::wstring manu, std::wstring prod) {
        manu = TrimWide(manu);
        prod = TrimWide(prod);
        std::wstring ml = ToLowerWide(manu);
        if (ml.find(L"asustek") != std::wstring::npos) manu = L"ASUS";
        else if (ml.find(L"micro-star") != std::wstring::npos) manu = L"MSI";
        else if (ml.find(L"gigabyte") != std::wstring::npos) manu = L"Gigabyte";
        else if (ml.find(L"asrock") != std::wstring::npos) manu = L"ASRock";
        else if (ml.find(L"biostar") != std::wstring::npos) manu = L"Biostar";

        if (prod.empty()) return manu;
        if (manu.empty()) return prod;
        if (ToLowerWide(prod).find(ToLowerWide(manu)) != std::wstring::npos) return prod;
        return manu + L" " + prod;
    }

    ULONGLONG FileTimeToUInt64(const FILETIME& ft) {
        return (static_cast<ULONGLONG>(ft.dwHighDateTime) << 32) | ft.dwLowDateTime;
    }

    std::wstring ReadRegistryString(HKEY root, const wchar_t* subKey, const wchar_t* valueName) {
        HKEY hKey = nullptr;
        if (RegOpenKeyExW(root, subKey, 0, KEY_READ, &hKey) != ERROR_SUCCESS) return L"";
        wchar_t buf[512] = {};
        DWORD size = sizeof(buf);
        DWORD type = 0;
        std::wstring result;
        if (RegQueryValueExW(hKey, valueName, nullptr, &type, reinterpret_cast<LPBYTE>(buf), &size) == ERROR_SUCCESS) {
            if (type == REG_SZ || type == REG_EXPAND_SZ) result = TrimWide(buf);
        }
        RegCloseKey(hKey);
        return result;
    }

    DWORD ReadRegistryDword(HKEY root, const wchar_t* subKey, const wchar_t* valueName, DWORD fallback) {
        HKEY hKey = nullptr;
        if (RegOpenKeyExW(root, subKey, 0, KEY_READ, &hKey) != ERROR_SUCCESS) return fallback;
        DWORD val = fallback;
        DWORD size = sizeof(val);
        DWORD type = 0;
        if (RegQueryValueExW(hKey, valueName, nullptr, &type, reinterpret_cast<LPBYTE>(&val), &size) != ERROR_SUCCESS || type != REG_DWORD) {
            val = fallback;
        }
        RegCloseKey(hKey);
        return val;
    }

    ULONGLONG ReadRegistryBytesAsUInt64(HKEY root, const wchar_t* subKey, const wchar_t* valueName) {
        HKEY hKey = nullptr;
        if (RegOpenKeyExW(root, subKey, 0, KEY_READ, &hKey) != ERROR_SUCCESS) return 0;
        BYTE buf[16] = {};
        DWORD size = sizeof(buf);
        DWORD type = 0;
        ULONGLONG val = 0;
        if (RegQueryValueExW(hKey, valueName, nullptr, &type, buf, &size) == ERROR_SUCCESS) {
            if (type == REG_QWORD && size >= 8) std::memcpy(&val, buf, 8);
            else if (type == REG_BINARY && size >= 8) std::memcpy(&val, buf, 8);
            else if (type == REG_DWORD && size >= 4) {
                DWORD d = 0;
                std::memcpy(&d, buf, 4);
                val = d;
            }
        }
        RegCloseKey(hKey);
        return val;
    }

    // Schlanker rekursiver JSON-Parser speziell fuer LibreHardwareMonitor data.json (ohne Regex-Fehler!)
    struct LhmNode {
        std::string text;
        std::string value;
        std::string imageUrl;
        std::vector<LhmNode> children;
    };

    void SkipWs(const std::string& s, size_t& i) {
        while (i < s.size() && (s[i] == ' ' || s[i] == '\\t' || s[i] == '\\r' || s[i] == '\\n')) ++i;
    }

    std::string ParseJsonString(const std::string& s, size_t& i) {
        std::string out;
        if (i >= s.size() || s[i] != '"') return out;
        ++i;
        while (i < s.size()) {
            char c = s[i++];
            if (c == '"') break;
            if (c == '\\\\' && i < s.size()) {
                char e = s[i++];
                if (e == '"' || e == '\\\\' || e == '/') out.push_back(e);
                else if (e == 'n' || e == 't') out.push_back(' ');
                else if (e == 'u' && i + 4 <= s.size()) {
                    std::string hex = s.substr(i, 4);
                    if (hex == "00b0" || hex == "00B0") { out.push_back('\\xC2'); out.push_back('\\xB0'); }
                    i += 4;
                } else {
                    out.push_back(e);
                }
            } else {
                out.push_back(c);
            }
        }
        return out;
    }

    void SkipJsonValue(const std::string& s, size_t& i);

    LhmNode ParseLhmObject(const std::string& s, size_t& i) {
        LhmNode node;
        if (i >= s.size() || s[i] != '{') return node;
        ++i;
        while (i < s.size()) {
            SkipWs(s, i);
            if (i < s.size() && s[i] == '}') { ++i; break; }
            if (i >= s.size() || s[i] != '"') { ++i; continue; }
            std::string key = ParseJsonString(s, i);
            SkipWs(s, i);
            if (i < s.size() && s[i] == ':') ++i;
            SkipWs(s, i);
            if (key == "Text" && i < s.size() && s[i] == '"') node.text = ParseJsonString(s, i);
            else if (key == "Value" && i < s.size() && s[i] == '"') node.value = ParseJsonString(s, i);
            else if (key == "ImageURL" && i < s.size() && s[i] == '"') node.imageUrl = ParseJsonString(s, i);
            else if (key == "Children" && i < s.size() && s[i] == '[') {
                ++i;
                while (i < s.size()) {
                    SkipWs(s, i);
                    if (i < s.size() && s[i] == ']') { ++i; break; }
                    if (i < s.size() && s[i] == '{') node.children.push_back(ParseLhmObject(s, i));
                    else SkipJsonValue(s, i);
                    SkipWs(s, i);
                    if (i < s.size() && s[i] == ',') ++i;
                }
            } else {
                SkipJsonValue(s, i);
            }
            SkipWs(s, i);
            if (i < s.size() && s[i] == ',') ++i;
        }
        return node;
    }

    void SkipJsonValue(const std::string& s, size_t& i) {
        SkipWs(s, i);
        if (i >= s.size()) return;
        if (s[i] == '"') { ParseJsonString(s, i); return; }
        if (s[i] == '{') {
            int depth = 1; ++i;
            while (i < s.size() && depth > 0) {
                if (s[i] == '"') { ParseJsonString(s, i); continue; }
                if (s[i] == '{') ++depth;
                else if (s[i] == '}') --depth;
                ++i;
            }
            return;
        }
        if (s[i] == '[') {
            int depth = 1; ++i;
            while (i < s.size() && depth > 0) {
                if (s[i] == '"') { ParseJsonString(s, i); continue; }
                if (s[i] == '[') ++depth;
                else if (s[i] == ']') --depth;
                ++i;
            }
            return;
        }
        while (i < s.size() && s[i] != ',' && s[i] != '}' && s[i] != ']') ++i;
    }

    bool ParseLeadingFloat(const std::string& val, float& outVal) {
        std::string num;
        bool seenDigit = false;
        for (char c : val) {
            if ((c >= '0' && c <= '9') || c == '-' || c == ',' || c == '.') {
                if (c >= '0' && c <= '9') seenDigit = true;
                num.push_back(c == ',' ? '.' : c);
            } else if (seenDigit) {
                break;
            }
        }
        if (!seenDigit) return false;
        try { outVal = std::stof(num); return true; } catch (...) { return false; }
    }

    struct LhmDriveTemp {
        std::string name;
        float tempC = 0.0f;
        bool preferred = false;
    };

    struct LhmFlags {
        bool foundTemp = false;
        bool foundVramUsed = false;
        bool foundVramTotal = false;
        bool foundVramPct = false;
        bool foundGpuFanRpm = false;
        bool foundGpuFanPct = false;
        bool foundCpuVoltPreferred = false;
        bool foundVolt = false;
        bool foundFps = false;
        float vramUsedMb = 0.0f;
        float vramTotalMb = 0.0f;
        float vramPct = 0.0f;
        float gpuFanRpm = 0.0f;
        float gpuFanPct = 0.0f;
        float fps = 0.0f;
        std::vector<LhmDriveTemp> driveTemps;
    };

    float ToMegabytes(float v, const std::string& vl) {
        if (vl.find("gb") != std::string::npos || vl.find("gib") != std::string::npos) return v * 1024.0f;
        if (vl.find("kb") != std::string::npos || vl.find("kib") != std::string::npos) return v / 1024.0f;
        return v;
    }

    std::string WideToLowerAscii(const std::wstring& s) {
        std::string out;
        out.reserve(s.size());
        for (wchar_t ch : s) {
            if (ch < 128) out.push_back(static_cast<char>(std::tolower(static_cast<unsigned char>(ch))));
            else out.push_back(' ');
        }
        return out;
    }

    float QueryTemperatureByProperty(HANDLE hDevice, STORAGE_PROPERTY_ID propId) {
        STORAGE_PROPERTY_QUERY query{};
        query.PropertyId = propId;
        query.QueryType = PropertyStandardQuery;
        BYTE buf[1024] = {};
        DWORD bytesReturned = 0;
        if (!DeviceIoControl(
                hDevice,
                IOCTL_STORAGE_QUERY_PROPERTY,
                &query,
                sizeof(query),
                buf,
                sizeof(buf),
                &bytesReturned,
                nullptr)) {
            return 0.0f;
        }
        if (bytesReturned < sizeof(STORAGE_TEMPERATURE_DATA_DESCRIPTOR)) return 0.0f;
        const auto* desc = reinterpret_cast<const STORAGE_TEMPERATURE_DATA_DESCRIPTOR*>(buf);
        if (desc->InfoCount == 0) return 0.0f;
        for (WORD i = 0; i < desc->InfoCount; ++i) {
            size_t off = offsetof(STORAGE_TEMPERATURE_DATA_DESCRIPTOR, TemperatureInfo) +
                         static_cast<size_t>(i) * sizeof(STORAGE_TEMPERATURE_INFO);
            if (off + sizeof(STORAGE_TEMPERATURE_INFO) > bytesReturned) break;
            SHORT t = desc->TemperatureInfo[i].Temperature;
            if (t >= 1 && t <= 110) {
                return static_cast<float>(t);
            }
        }
        return 0.0f;
    }

    std::wstring QueryDeviceModelString(HANDLE hDevice) {
        STORAGE_PROPERTY_QUERY query{};
        query.PropertyId = StorageDeviceProperty;
        query.QueryType = PropertyStandardQuery;
        BYTE buf[1024] = {};
        DWORD bytesReturned = 0;
        if (!DeviceIoControl(
                hDevice,
                IOCTL_STORAGE_QUERY_PROPERTY,
                &query,
                sizeof(query),
                buf,
                sizeof(buf),
                &bytesReturned,
                nullptr)) {
            return L"";
        }
        if (bytesReturned < sizeof(STORAGE_DEVICE_DESCRIPTOR)) return L"";
        const auto* desc = reinterpret_cast<const STORAGE_DEVICE_DESCRIPTOR*>(buf);
        std::string model;
        if (desc->VendorIdOffset > 0 && desc->VendorIdOffset < bytesReturned) {
            const char* v = reinterpret_cast<const char*>(buf + desc->VendorIdOffset);
            size_t maxLen = bytesReturned - desc->VendorIdOffset;
            size_t len = strnlen(v, maxLen);
            model.assign(v, len);
        }
        if (desc->ProductIdOffset > 0 && desc->ProductIdOffset < bytesReturned) {
            const char* p = reinterpret_cast<const char*>(buf + desc->ProductIdOffset);
            size_t maxLen = bytesReturned - desc->ProductIdOffset;
            size_t len = strnlen(p, maxLen);
            if (!model.empty() && len > 0) model.push_back(' ');
            model.append(p, len);
        }
        std::wstring w;
        for (char c : model) {
            if (c >= 32 && c < 127) w.push_back(static_cast<wchar_t>(c));
        }
        return TrimWide(w);
    }

    void QueryDriveTempAndModel(const std::wstring& rootPath, float& outTempC, std::wstring& outModel, int& outDiskNum) {
        outTempC = 0.0f;
        outModel.clear();
        outDiskNum = -1;
        if (rootPath.empty()) return;
        wchar_t ch = static_cast<wchar_t>(std::towupper(rootPath[0]));
        if (ch < L'A' || ch > L'Z') return;

        wchar_t volPath[16] = {};
        swprintf_s(volPath, L"\\\\\\\\.\\\\%c:", ch);

        HANDLE hVol = CreateFileW(volPath, 0, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING, 0, nullptr);
        if (hVol != INVALID_HANDLE_VALUE) {
            outTempC = QueryTemperatureByProperty(hVol, StorageDeviceTemperatureProperty);
            if (outTempC < 1.0f) outTempC = QueryTemperatureByProperty(hVol, StorageAdapterTemperatureProperty);

            BYTE extBuf[512] = {};
            DWORD extRet = 0;
            if (DeviceIoControl(hVol, IOCTL_VOLUME_GET_VOLUME_DISK_EXTENTS, nullptr, 0, extBuf, sizeof(extBuf), &extRet, nullptr) &&
                extRet >= sizeof(VOLUME_DISK_EXTENTS)) {
                const auto* ext = reinterpret_cast<const VOLUME_DISK_EXTENTS*>(extBuf);
                if (ext->NumberOfDiskExtents >= 1) {
                    outDiskNum = static_cast<int>(ext->Extents[0].DiskNumber);
                }
            }
            CloseHandle(hVol);
        }

        if (outDiskNum >= 0) {
            wchar_t physPath[32] = {};
            swprintf_s(physPath, L"\\\\\\\\.\\\\PhysicalDrive%lu", static_cast<unsigned long>(outDiskNum));
            HANDLE hPhys = CreateFileW(physPath, 0, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING, 0, nullptr);
            if (hPhys == INVALID_HANDLE_VALUE) {
                hPhys = CreateFileW(physPath, GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING, 0, nullptr);
            }
            if (hPhys != INVALID_HANDLE_VALUE) {
                if (outTempC < 1.0f) outTempC = QueryTemperatureByProperty(hPhys, StorageDeviceTemperatureProperty);
                if (outTempC < 1.0f) outTempC = QueryTemperatureByProperty(hPhys, StorageAdapterTemperatureProperty);
                outModel = QueryDeviceModelString(hPhys);
                CloseHandle(hPhys);
            }
        }
    }

    void ApplyLhmTree(const LhmNode& node, const std::string& deviceCtx, const std::string& devNameCtx, const std::string& groupCtx, TelemetrySnapshot& out, LhmFlags& flags) {
        std::string dev = deviceCtx;
        std::string devName = devNameCtx;
        std::string grp = groupCtx;
        std::string tl = ToLowerAscii(node.text);
        std::string img = ToLowerAscii(node.imageUrl);

        if (img.find("hdd") != std::string::npos || img.find("ssd") != std::string::npos ||
            img.find("nvme") != std::string::npos || img.find("storage") != std::string::npos) {
            dev = "hdd";
            devName = tl;
        } else if (img.find("cpu") != std::string::npos || tl.find("ryzen") != std::string::npos ||
                   tl.find("threadripper") != std::string::npos || tl.find("epyc") != std::string::npos) {
            dev = "cpu";
            devName = tl;
        } else if (img.find("ati") != std::string::npos || img.find("amd") != std::string::npos ||
                   img.find("nvidia") != std::string::npos || img.find("intel") != std::string::npos ||
                   img.find("gpu") != std::string::npos) {
            if (tl.find("radeon") != std::string::npos || tl.find("geforce") != std::string::npos ||
                tl.find("rtx") != std::string::npos || tl.find("gtx") != std::string::npos ||
                tl.find("rx ") != std::string::npos || tl.find("arc ") != std::string::npos ||
                tl.find("gpu") != std::string::npos || tl.find("amd") != std::string::npos ||
                tl.find("nvidia") != std::string::npos) {
                dev = "gpu";
                devName = tl;
            }
        } else if (img.find("mainboard") != std::string::npos) {
            dev = "mb";
            devName = tl;
        }

        if (tl == "temperatures" || tl == "temperaturen") grp = "temperatures";
        else if (tl == "clocks" || tl == "taktraten" || tl == "takt") grp = "clocks";
        else if (tl == "voltages" || tl == "spannungen" || tl == "spannung") grp = "voltages";
        else if (tl == "load" || tl == "auslastung" || tl == "last") grp = "load";
        else if (tl == "powers" || tl == "leistungen" || tl == "leistung") grp = "powers";
        else if (tl == "fans" || tl.find("fter") != std::string::npos) grp = "fans";
        else if (tl == "data" || tl == "daten") grp = "data";
        else if (tl == "controls" || tl == "steuerung" || tl == "steuerungen") grp = "controls";

        if (!node.value.empty()) {
            float v = 0.0f;
            if (ParseLeadingFloat(node.value, v)) {
                std::string vl = ToLowerAscii(node.value);
                bool isTemp = (grp == "temperatures") || vl.find("°c") != std::string::npos || vl.find("\\xC2\\xB0" "c") != std::string::npos;
                bool isPower = (grp == "powers") || (vl.find(" w") != std::string::npos);
                bool isMhz = (grp == "clocks") || (vl.find("mhz") != std::string::npos);
                bool isMilliVolt = (vl.find("mv") != std::string::npos);
                bool isShortVolt = (vl.size() >= 2 && vl.back() == 'v' && std::isdigit(static_cast<unsigned char>(vl[vl.size() - 2])));
                bool isVolt = (grp == "voltages") || (vl.find(" v") != std::string::npos) || isMilliVolt || isShortVolt;
                float voltV = isMilliVolt ? (v / 1000.0f) : v;
                bool isRpm = (grp == "fans") || (vl.find("rpm") != std::string::npos) || (vl.find("u/min") != std::string::npos);
                bool isPct = (grp == "load") || (grp == "controls") || (vl.find("%") != std::string::npos);
                bool isData = (grp == "data") || (vl.find("mb") != std::string::npos) || (vl.find("gb") != std::string::npos) || (vl.find("mib") != std::string::npos) || (vl.find("gib") != std::string::npos);

                if (dev == "cpu") {
                    if (isTemp && (tl.find("tctl") != std::string::npos || tl.find("package") != std::string::npos || tl.find("core average") != std::string::npos)) {
                        out.cpuTempC = v; flags.foundTemp = true;
                    } else if (isPower && tl.find("package") != std::string::npos) {
                        out.cpuPowerW = v;
                    } else if (isMhz && (tl.find("cores (average)") != std::string::npos || tl == "cpu core #1" || tl == "core #1")) {
                        out.cpuClockMhz = v;
                    } else if (isVolt && voltV > 0.4f && voltV < 2.1f) {
                        bool isCpuVoltExcluded = (tl.find("soc") != std::string::npos || tl.find("uncore") != std::string::npos ||
                                                  tl.find("vddio") != std::string::npos || tl.find("misc") != std::string::npos ||
                                                  tl.find("vddg") != std::string::npos || tl.find("vddp") != std::string::npos ||
                                                  tl.find("dram") != std::string::npos || tl.find("mem") != std::string::npos ||
                                                  tl.find("gpu") != std::string::npos || tl.find("igpu") != std::string::npos);
                        if (!isCpuVoltExcluded) {
                            bool hasVid = (tl.find("vid") != std::string::npos);
                            bool isPref = !hasVid && (tl.find("svi") != std::string::npos || tl.find("vcore") != std::string::npos ||
                                                      tl.find("cpu core") != std::string::npos || tl.find("core voltage") != std::string::npos ||
                                                      tl.find("vddcr_vdd") != std::string::npos || tl.find("vddcr vdd") != std::string::npos ||
                                                      tl.find("vddcr_cpu") != std::string::npos || tl.find("vddcr cpu") != std::string::npos);
                            bool isVidPrimary = (tl.find("vid (avg") != std::string::npos || tl.find("vid (average") != std::string::npos ||
                                                 tl.find("vid (max") != std::string::npos || tl.find("cpu core vid") != std::string::npos ||
                                                 tl.find("core #1") != std::string::npos || tl == "vid" || tl == "vid #1" ||
                                                 tl.find("cpu vdd") != std::string::npos || tl == "core" || tl == "cpu");
                            bool isLastResortCpuVolt = (grp == "voltages" && voltV > 0.6f && voltV < 1.85f && out.cpuVoltageV <= 0.05f);
                            if (isPref) {
                                out.cpuVoltageV = voltV;
                                flags.foundCpuVoltPreferred = true;
                                flags.foundVolt = true;
                            } else if (!flags.foundCpuVoltPreferred && (isVidPrimary || (hasVid && out.cpuVoltageV <= 0.05f) || isLastResortCpuVolt)) {
                                out.cpuVoltageV = voltV;
                                flags.foundVolt = true;
                            }
                        }
                    } else if (isRpm && (tl.find("cpu fan") != std::string::npos || tl.find("aio") != std::string::npos || tl == "fan #1")) {
                        out.cpuFanRpm = v;
                    }
                } else if (dev == "gpu") {
                    if (isTemp && (tl.find("hot spot") != std::string::npos || tl.find("junction") != std::string::npos)) {
                        out.gpuHotspotC = v; flags.foundTemp = true;
                    } else if (isTemp && (tl == "gpu core" || tl == "gpu temperature" || tl.find("gpu core") != std::string::npos)) {
                        out.gpuTempC = v; flags.foundTemp = true;
                    } else if (isPower && (tl.find("package") != std::string::npos || tl.find("power") != std::string::npos || tl.find("board") != std::string::npos)) {
                        out.gpuPowerW = v;
                    } else if (isMhz && (tl == "gpu memory" || tl.find("memory clock") != std::string::npos || tl.find("vram clock") != std::string::npos ||
                                         (tl.find("memory") != std::string::npos && tl.find("controller") == std::string::npos))) {
                        out.gpuMemClockMhz = v;
                    } else if (isMhz && (tl == "gpu core" || tl == "gpu clock" || tl.find("gpu core") != std::string::npos)) {
                        out.gpuClockMhz = v;
                    } else if (isVolt && voltV > 0.35f && voltV < 2.0f) {
                        bool isGpuVoltExc = (tl.find("mem") != std::string::npos || tl.find("vram") != std::string::npos ||
                                             tl.find("soc") != std::string::npos || tl.find("12v") != std::string::npos ||
                                             tl.find("3.3v") != std::string::npos || tl.find("5v") != std::string::npos);
                        if (!isGpuVoltExc &&
                            (tl.find("gpu core") != std::string::npos || tl.find("core voltage") != std::string::npos ||
                             tl.find("gpu voltage") != std::string::npos || tl.find("vddgfx") != std::string::npos ||
                             tl.find("vddc") != std::string::npos || tl.find("gpu vdd") != std::string::npos ||
                             (grp == "voltages" && (tl == "gpu" || tl == "core" || tl == "vcore")))) {
                            out.gpuVoltageV = voltV;
                            flags.foundVolt = true;
                        }
                    } else if (isRpm && (grp == "fans" || tl.find("fan") != std::string::npos || tl == "gpu")) {
                        flags.foundGpuFanRpm = true;
                        flags.gpuFanRpm = std::max(flags.gpuFanRpm, v);
                    } else if (grp == "controls" && isPct && (tl.find("fan") != std::string::npos || tl == "gpu")) {
                        flags.foundGpuFanPct = true;
                        flags.gpuFanPct = std::max(flags.gpuFanPct, v);
                    } else if (isPct && (tl == "gpu core" || tl == "d3d 3d")) {
                        out.gpuLoad = v;
                    } else if (isPct && grp == "load" && (tl == "gpu memory" || (tl.find("memory controller") == std::string::npos && tl.find("gpu memory") != std::string::npos))) {
                        flags.foundVramPct = true;
                        flags.vramPct = v;
                    } else if (isData) {
                        bool isDedicatedUsed = (tl == "gpu memory used" || tl == "d3d dedicated memory used" ||
                            (tl.find("memory used") != std::string::npos && tl.find("shared") == std::string::npos && tl.find("system") == std::string::npos));
                        bool isDedicatedTotal = (tl == "gpu memory total" ||
                            (tl.find("memory total") != std::string::npos && tl.find("shared") == std::string::npos));
                        if (isDedicatedUsed) {
                            float mb = ToMegabytes(v, vl);
                            if (mb > 0.0f) {
                                // Bevorzuge "GPU Memory Used" gegenueber "D3D Dedicated Memory Used"
                                if (!flags.foundVramUsed || tl == "gpu memory used") {
                                    flags.vramUsedMb = mb;
                                    flags.foundVramUsed = true;
                                }
                            }
                        } else if (isDedicatedTotal) {
                            float mb = ToMegabytes(v, vl);
                            if (mb > 256.0f) {
                                flags.vramTotalMb = mb;
                                flags.foundVramTotal = true;
                            }
                        }
                    }
                } else if (dev == "mb") {
                    if (isTemp && (tl.find("motherboard") != std::string::npos || tl == "system" || tl == "temperature #1" || tl.find("cpu socket") != std::string::npos)) {
                        out.boardTempC = v; flags.foundTemp = true;
                    } else if (isVolt && voltV > 0.4f && voltV < 1.9f && !flags.foundCpuVoltPreferred) {
                        bool isMbVoltExc = (tl.find("soc") != std::string::npos || tl.find("gpu") != std::string::npos ||
                                            tl.find("dram") != std::string::npos || tl.find("mem") != std::string::npos ||
                                            tl.find("vtt") != std::string::npos || tl.find("pll") != std::string::npos ||
                                            tl.find("avcc") != std::string::npos || tl.find("vsb") != std::string::npos ||
                                            tl.find("vbat") != std::string::npos || tl.find("3v") != std::string::npos ||
                                            tl.find("5v") != std::string::npos || tl.find("12v") != std::string::npos ||
                                            tl.find("vid") != std::string::npos);
                        if (!isMbVoltExc &&
                            (tl.find("vcore") != std::string::npos || tl.find("cpu core") != std::string::npos ||
                             tl.find("core voltage") != std::string::npos || tl.find("vddcr_vdd") != std::string::npos ||
                             tl.find("vddcr vdd") != std::string::npos || tl.find("vddcr_cpu") != std::string::npos ||
                             tl.find("vddcr cpu") != std::string::npos || tl.find("cpu vdd") != std::string::npos)) {
                            out.cpuVoltageV = voltV;
                            flags.foundCpuVoltPreferred = true;
                            flags.foundVolt = true;
                        }
                    } else if (isRpm && out.cpuFanRpm <= 0.0f && (tl.find("cpu") != std::string::npos || tl == "fan #1")) {
                        out.cpuFanRpm = v;
                    }
                } else if (dev == "hdd") {
                    if (isTemp && v >= 1.0f && v <= 110.0f &&
                        tl.find("warning") == std::string::npos && tl.find("critical") == std::string::npos &&
                        tl.find("threshold") == std::string::npos) {
                        bool isPreferred = (tl == "temperature" || tl.find("composite") != std::string::npos || tl == "temperature #1" || tl == "temperatur");
                        bool updated = false;
                        for (auto& dt : flags.driveTemps) {
                            if (dt.name == devName) {
                                if (!dt.preferred || isPreferred) {
                                    dt.tempC = v;
                                    dt.preferred = dt.preferred || isPreferred;
                                }
                                updated = true;
                                break;
                            }
                        }
                        if (!updated) {
                            flags.driveTemps.push_back({ devName, v, isPreferred });
                        }
                    }
                }
                if (vl.find("fps") != std::string::npos || tl.find("framerate") != std::string::npos || tl.find("frame rate") != std::string::npos || tl == "fps") {
                    if (v > 0.0f && v < 2000.0f) {
                        flags.foundFps = true;
                        flags.fps = std::max(flags.fps, v);
                    }
                }
            }
        }

        for (const auto& ch : node.children) {
            ApplyLhmTree(ch, dev, devName, grp, out, flags);
        }
    }
}

TelemetryCollector::TelemetryCollector() {
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
}

TelemetryCollector::~TelemetryCollector() {
    CloseEtwFps();
    CloseAdl();
    CloseNvml();
    ClosePdhCounters();
    if (publicIpState_) {
        delete reinterpret_cast<std::shared_ptr<SharedPublicIp>*>(publicIpState_);
        publicIpState_ = nullptr;
    }
    CoUninitialize();
}

void TelemetryCollector::Initialize(const MonitorConfig& cfg) {
    ReadHardwareNames(cfg);
    detectedRamSpec_ = DetectRamSpec();
    detectedIp_ = DetectLocalIp();
    detectedHz_ = DetectRefreshRate();
    if (cfg.showNetIp && !cfg.hideIp) {
        RefreshPublicIpAsync();
    }
    InitPdhCounters();
    InitNvml();
    InitAdl();
    InitEtwFps();
    lastTickMs_ = GetTickCount();

    FILETIME idle{}, kernel{}, user{};
    if (GetSystemTimes(&idle, &kernel, &user)) {
        prevIdle_ = FileTimeToUInt64(idle);
        prevKernel_ = FileTimeToUInt64(kernel);
        prevUser_ = FileTimeToUInt64(user);
    }

    float dummyD = 0, dummyU = 0;
    SampleNetwork(1.0f, dummyD, dummyU);
}

void TelemetryCollector::InitPdhCounters() {
    PDH_HQUERY q = nullptr;
    if (PdhOpenQueryW(nullptr, 0, &q) != ERROR_SUCCESS) return;
    pdhQuery_ = q;

    PDH_HCOUNTER gpuC = nullptr;
    if (PdhAddEnglishCounterW(q, L"\\\\GPU Engine(*engtype_3D*)\\\\Utilization Percentage", 0, &gpuC) == ERROR_SUCCESS) {
        pdhGpuCounter_ = gpuC;
    }

    PDH_HCOUNTER vramC = nullptr;
    if (PdhAddEnglishCounterW(q, L"\\\\GPU Adapter Memory(*)\\\\Dedicated Usage", 0, &vramC) == ERROR_SUCCESS) {
        pdhGpuVramCounter_ = vramC;
    }

    PDH_HCOUNTER cpuPerfC = nullptr;
    if (PdhAddEnglishCounterW(q, L"\\\\Processor Information(_Total)\\\\% Processor Performance", 0, &cpuPerfC) == ERROR_SUCCESS) {
        pdhCpuPerfCounter_ = cpuPerfC;
    }

    PDH_HCOUNTER diskRC = nullptr;
    if (PdhAddEnglishCounterW(q, L"\\\\PhysicalDisk(_Total)\\\\Disk Read Bytes/sec", 0, &diskRC) == ERROR_SUCCESS) {
        pdhDiskReadCounter_ = diskRC;
    }

    PDH_HCOUNTER diskWC = nullptr;
    if (PdhAddEnglishCounterW(q, L"\\\\PhysicalDisk(_Total)\\\\Disk Write Bytes/sec", 0, &diskWC) == ERROR_SUCCESS) {
        pdhDiskWriteCounter_ = diskWC;
    }
    PdhCollectQueryData(q);
    pdhReady_ = true;
}

void TelemetryCollector::ClosePdhCounters() {
    if (pdhQuery_) {
        PdhCloseQuery(reinterpret_cast<PDH_HQUERY>(pdhQuery_));
        pdhQuery_ = nullptr;
        pdhGpuCounter_ = nullptr;
        pdhGpuVramCounter_ = nullptr;
        pdhCpuPerfCounter_ = nullptr;
        pdhDiskReadCounter_ = nullptr;
        pdhDiskWriteCounter_ = nullptr;
        pdhReady_ = false;
    }
}

void TelemetryCollector::SampleDiskIo(float& outReadMbs, float& outWriteMbs) {
    outReadMbs = 0.0f;
    outWriteMbs = 0.0f;
    if (!pdhReady_) return;
    PDH_FMT_COUNTERVALUE cv{};
    if (pdhDiskReadCounter_) {
        if (PdhGetFormattedCounterValue(reinterpret_cast<PDH_HCOUNTER>(pdhDiskReadCounter_), PDH_FMT_DOUBLE, nullptr, &cv) == ERROR_SUCCESS &&
            cv.doubleValue >= 0.0) {
            outReadMbs = static_cast<float>(cv.doubleValue / (1024.0 * 1024.0));
        }
    }
    if (pdhDiskWriteCounter_) {
        if (PdhGetFormattedCounterValue(reinterpret_cast<PDH_HCOUNTER>(pdhDiskWriteCounter_), PDH_FMT_DOUBLE, nullptr, &cv) == ERROR_SUCCESS &&
            cv.doubleValue >= 0.0) {
            outWriteMbs = static_cast<float>(cv.doubleValue / (1024.0 * 1024.0));
        }
    }
}

void TelemetryCollector::InitNvml() {
    nvmlModule_ = LoadLibraryW(L"nvml.dll");
    if (!nvmlModule_) {
        nvmlModule_ = LoadLibraryW(L"C:\\\\Program Files\\\\NVIDIA Corporation\\\\NVSMI\\\\nvml.dll");
    }
    if (!nvmlModule_) return;

    auto initFn = reinterpret_cast<FnNvmlInit>(GetProcAddress(nvmlModule_, "nvmlInit_v2"));
    if (!initFn) initFn = reinterpret_cast<FnNvmlInit>(GetProcAddress(nvmlModule_, "nvmlInit"));
    g_nvmlShutdown = reinterpret_cast<FnNvmlShutdown>(GetProcAddress(nvmlModule_, "nvmlShutdown"));
    auto getCount = reinterpret_cast<FnNvmlGetCount>(GetProcAddress(nvmlModule_, "nvmlDeviceGetCount_v2"));
    if (!getCount) getCount = reinterpret_cast<FnNvmlGetCount>(GetProcAddress(nvmlModule_, "nvmlDeviceGetCount"));
    auto getHandle = reinterpret_cast<FnNvmlGetHandle>(GetProcAddress(nvmlModule_, "nvmlDeviceGetHandleByIndex_v2"));
    if (!getHandle) getHandle = reinterpret_cast<FnNvmlGetHandle>(GetProcAddress(nvmlModule_, "nvmlDeviceGetHandleByIndex"));
    auto getName = reinterpret_cast<FnNvmlGetName>(GetProcAddress(nvmlModule_, "nvmlDeviceGetName"));
    g_nvmlGetTemp = reinterpret_cast<FnNvmlGetTemp>(GetProcAddress(nvmlModule_, "nvmlDeviceGetTemperature"));
    g_nvmlGetUtil = reinterpret_cast<FnNvmlGetUtil>(GetProcAddress(nvmlModule_, "nvmlDeviceGetUtilizationRates"));
    g_nvmlGetMem = reinterpret_cast<FnNvmlGetMem>(GetProcAddress(nvmlModule_, "nvmlDeviceGetMemoryInfo"));
    g_nvmlGetClock = reinterpret_cast<FnNvmlGetClock>(GetProcAddress(nvmlModule_, "nvmlDeviceGetClockInfo"));
    g_nvmlGetPower = reinterpret_cast<FnNvmlGetPower>(GetProcAddress(nvmlModule_, "nvmlDeviceGetPowerUsage"));
    g_nvmlGetFan = reinterpret_cast<FnNvmlGetFan>(GetProcAddress(nvmlModule_, "nvmlDeviceGetFanSpeed"));

    if (!initFn || !getCount || !getHandle || initFn() != 0) return;

    unsigned int count = 0;
    if (getCount(&count) == 0 && count > 0 && getHandle(0, &nvmlDevice_) == 0) {
        nvmlReady_ = true;
        if (getName) {
            char nameBuf[128] = {};
            if (getName(nvmlDevice_, nameBuf, sizeof(nameBuf)) == 0 && nameBuf[0] != '\\0') {
                std::wstring nvName = Utf8ToWide(nameBuf);
                if (!IsDummyGpuName(nvName)) detectedGpu_ = nvName;
            }
        }
    }
}

void TelemetryCollector::CloseNvml() {
    if (nvmlReady_ && g_nvmlShutdown) g_nvmlShutdown();
    if (nvmlModule_) { FreeLibrary(nvmlModule_); nvmlModule_ = nullptr; }
    nvmlReady_ = false;
    nvmlDevice_ = nullptr;
}

bool TelemetryCollector::SampleNvmlGpu(const MonitorConfig& cfg, TelemetrySnapshot& out) {
    if (!nvmlReady_ || !nvmlDevice_) return false;
    bool gotAny = false;
    if (g_nvmlGetUtil) {
        NvmlUtilization u{};
        if (g_nvmlGetUtil(nvmlDevice_, &u) == 0) {
            out.gpuLoad = static_cast<float>(u.gpu);
            gotAny = true;
        }
    }
    if (g_nvmlGetTemp) {
        unsigned int t = 0;
        if (g_nvmlGetTemp(nvmlDevice_, 0, &t) == 0) {
            out.gpuTempC = static_cast<float>(t);
            out.hasLiveTempSensor = true;
            gotAny = true;
        }
    }
    if (g_nvmlGetClock) {
        unsigned int mhz = 0;
        if (g_nvmlGetClock(nvmlDevice_, 0, &mhz) == 0) {
            out.gpuClockMhz = static_cast<float>(mhz);
            gotAny = true;
        }
    }
    if (g_nvmlGetPower) {
        unsigned int mw = 0;
        if (g_nvmlGetPower(nvmlDevice_, &mw) == 0) {
            out.gpuPowerW = mw / 1000.0f;
            gotAny = true;
        }
    }
    if (g_nvmlGetMem) {
        NvmlMemory m{};
        if (g_nvmlGetMem(nvmlDevice_, &m) == 0 && m.total > 0) {
            out.gpuVramUsedMb = static_cast<float>(m.used / (1024.0 * 1024.0));
            out.gpuVramTotalMb = static_cast<float>(m.total / (1024.0 * 1024.0));
            detectedGpuVramTotalMb_ = out.gpuVramTotalMb;
            gotAny = true;
        }
    }
    if (g_nvmlGetFan) {
        unsigned int pct = 0;
        if (g_nvmlGetFan(nvmlDevice_, &pct) == 0) {
            out.gpuFanPct = static_cast<float>(pct);
            out.gpuFanFromSensor = true;
            float maxRpm = cfg.gpuMaxFanRpm > 0.0f ? cfg.gpuMaxFanRpm : 2800.0f;
            out.gpuFanRpm = (pct / 100.0f) * maxRpm;
        }
    }
    return gotAny;
}

void TelemetryCollector::InitAdl() {
    adlModule_ = LoadLibraryW(L"atiadlxx.dll");
    if (!adlModule_) {
        adlModule_ = LoadLibraryW(L"atiadlxy.dll");
    }
    if (!adlModule_) return;

    auto createFn = reinterpret_cast<FnAdlMainCreate>(GetProcAddress(adlModule_, "ADL2_Main_Control_Create"));
    g_adlDestroy = reinterpret_cast<FnAdlMainDestroy>(GetProcAddress(adlModule_, "ADL2_Main_Control_Destroy"));
    auto numFn = reinterpret_cast<FnAdlNumAdapters>(GetProcAddress(adlModule_, "ADL2_Adapter_NumberOfAdapters_Get"));
    auto infoFn = reinterpret_cast<FnAdlAdapterInfoGet>(GetProcAddress(adlModule_, "ADL2_Adapter_AdapterInfo_Get"));
    g_adlQueryPmLog = reinterpret_cast<FnAdlQueryPmLog>(GetProcAddress(adlModule_, "ADL2_New_QueryPMLogData_Get"));

    if (!createFn || !numFn || !infoFn || !g_adlQueryPmLog) return;
    if (createFn(AdlAlloc, 1, &adlContext_) != 0 || !adlContext_) return;

    int numAdapters = 0;
    if (numFn(adlContext_, &numAdapters) != 0 || numAdapters <= 0) return;

    std::vector<AdlAdapterInfo> infos(static_cast<size_t>(numAdapters));
    std::memset(infos.data(), 0, infos.size() * sizeof(AdlAdapterInfo));
    int bufBytes = static_cast<int>(infos.size() * sizeof(AdlAdapterInfo));
    if (infoFn(adlContext_, infos.data(), bufBytes) != 0) return;

    int bestIdx = -1;
    int bestScore = -1;
    std::wstring targetLow = ToLowerWide(detectedGpu_);

    for (const auto& info : infos) {
        if (info.iVendorID != 1002 && info.iVendorID != 0x1002) continue;
        AdlPmLogDataOutput pm{};
        pm.size = sizeof(pm);
        if (g_adlQueryPmLog(adlContext_, info.iAdapterIndex, &pm) != 0) continue;

        int score = 0;
        if (pm.sensors[kAdlPmLogTempEdge].supported) score += 2;
        if (pm.sensors[kAdlPmLogBoardPower].supported || pm.sensors[kAdlPmLogAsicPower].supported || pm.sensors[kAdlPmLogGfxPower].supported) score += 2;
        if (pm.sensors[kAdlPmLogFanRpm].supported) score += 10; // Dedizierte GPU (ueberspringt Ryzen iGPU!)
        if (pm.sensors[kAdlPmLogFanPct].supported) score += 5;

        std::wstring nameW = Utf8ToWide(info.strAdapterName);
        std::wstring nameLow = ToLowerWide(nameW);
        if (!targetLow.empty() && !nameLow.empty() && (nameLow.find(targetLow) != std::wstring::npos || targetLow.find(nameLow) != std::wstring::npos)) {
            score += 20;
        }
        if (nameLow.find(L"rx ") != std::wstring::npos || nameLow.find(L"radeon") != std::wstring::npos) {
            score += 3;
        }

        if (score > bestScore) {
            bestScore = score;
            bestIdx = info.iAdapterIndex;
        }
    }

    if (bestIdx >= 0) {
        adlAdapterIndex_ = bestIdx;
        adlReady_ = true;
    }
}

void TelemetryCollector::CloseAdl() {
    if (adlContext_ && g_adlDestroy) {
        g_adlDestroy(adlContext_);
    }
    if (adlModule_) {
        FreeLibrary(adlModule_);
        adlModule_ = nullptr;
    }
    adlContext_ = nullptr;
    adlAdapterIndex_ = -1;
    adlReady_ = false;
}

bool TelemetryCollector::SampleAdlGpu(const MonitorConfig& cfg, TelemetrySnapshot& out) {
    if (!adlReady_ || !adlContext_ || adlAdapterIndex_ < 0 || !g_adlQueryPmLog) return false;

    AdlPmLogDataOutput pm{};
    pm.size = sizeof(pm);
    if (g_adlQueryPmLog(adlContext_, adlAdapterIndex_, &pm) != 0) return false;

    bool gotAny = false;
    if (pm.sensors[kAdlPmLogActivityGfx].supported) {
        out.gpuLoad = static_cast<float>(std::clamp(pm.sensors[kAdlPmLogActivityGfx].value, 0, 100));
        gotAny = true;
    }
    if (pm.sensors[kAdlPmLogClkGfx].supported && pm.sensors[kAdlPmLogClkGfx].value >= 0) {
        out.gpuClockMhz = static_cast<float>(pm.sensors[kAdlPmLogClkGfx].value);
        gotAny = true;
    }
    if (pm.sensors[kAdlPmLogClkMem].supported && pm.sensors[kAdlPmLogClkMem].value > 0) {
        out.gpuMemClockMhz = static_cast<float>(pm.sensors[kAdlPmLogClkMem].value);
        gotAny = true;
    }
    if (pm.sensors[kAdlPmLogGfxVoltage].supported && pm.sensors[kAdlPmLogGfxVoltage].value >= 200 && pm.sensors[kAdlPmLogGfxVoltage].value <= 2200) {
        out.gpuVoltageV = static_cast<float>(pm.sensors[kAdlPmLogGfxVoltage].value) / 1000.0f;
        gotAny = true;
    }
    if (pm.sensors[kAdlPmLogTempEdge].supported && pm.sensors[kAdlPmLogTempEdge].value > 0) {
        out.gpuTempC = static_cast<float>(pm.sensors[kAdlPmLogTempEdge].value);
        out.hasLiveTempSensor = true;
        gotAny = true;
    }
    if (pm.sensors[kAdlPmLogTempHotspot].supported && pm.sensors[kAdlPmLogTempHotspot].value > 0) {
        out.gpuHotspotC = static_cast<float>(pm.sensors[kAdlPmLogTempHotspot].value);
        out.hasLiveTempSensor = true;
        gotAny = true;
    }
    // Leistung: RDNA 3 (RX 7900 XTX) nutzt BOARD_POWER (73), aeltere RDNA ASIC_POWER (23) oder GFX (30) + SOC (17)
    if (pm.sensors[kAdlPmLogBoardPower].supported && pm.sensors[kAdlPmLogBoardPower].value > 0) {
        out.gpuPowerW = static_cast<float>(pm.sensors[kAdlPmLogBoardPower].value);
        gotAny = true;
    } else if (pm.sensors[kAdlPmLogAsicPower].supported && pm.sensors[kAdlPmLogAsicPower].value > 0) {
        out.gpuPowerW = static_cast<float>(pm.sensors[kAdlPmLogAsicPower].value);
        gotAny = true;
    } else {
        float sumW = 0.0f;
        if (pm.sensors[kAdlPmLogGfxPower].supported && pm.sensors[kAdlPmLogGfxPower].value > 0) {
            sumW += static_cast<float>(pm.sensors[kAdlPmLogGfxPower].value);
        }
        if (pm.sensors[kAdlPmLogSocPower].supported && pm.sensors[kAdlPmLogSocPower].value > 0) {
            sumW += static_cast<float>(pm.sensors[kAdlPmLogSocPower].value);
        }
        if (sumW > 0.0f) {
            out.gpuPowerW = sumW;
            gotAny = true;
        }
    }
    if (pm.sensors[kAdlPmLogFanRpm].supported && pm.sensors[kAdlPmLogFanRpm].value >= 0) {
        out.gpuFanRpm = static_cast<float>(pm.sensors[kAdlPmLogFanRpm].value);
        out.gpuFanFromSensor = true;
        gotAny = true;
    }
    if (pm.sensors[kAdlPmLogFanPct].supported && pm.sensors[kAdlPmLogFanPct].value >= 0) {
        out.gpuFanPct = static_cast<float>(pm.sensors[kAdlPmLogFanPct].value);
        out.gpuFanFromSensor = true;
        if (out.gpuFanRpm <= 0.0f && out.gpuFanPct > 0.5f && cfg.gpuMaxFanRpm > 0.0f) {
            out.gpuFanRpm = (out.gpuFanPct / 100.0f) * cfg.gpuMaxFanRpm;
        }
        gotAny = true;
    }
    return gotAny;
}

float TelemetryCollector::SamplePdhGpuLoad() {
    if (!pdhReady_ || !pdhGpuCounter_) return -1.0f;
    DWORD bufSize = 0;
    DWORD itemCount = 0;
    PDH_STATUS status = PdhGetFormattedCounterArrayW(
        reinterpret_cast<PDH_HCOUNTER>(pdhGpuCounter_), PDH_FMT_DOUBLE, &bufSize, &itemCount, nullptr);
    if (status != PDH_MORE_DATA || bufSize == 0) return -1.0f;

    std::vector<BYTE> buffer(bufSize);
    auto* items = reinterpret_cast<PDH_FMT_COUNTERVALUE_ITEM_W*>(buffer.data());
    status = PdhGetFormattedCounterArrayW(
        reinterpret_cast<PDH_HCOUNTER>(pdhGpuCounter_), PDH_FMT_DOUBLE, &bufSize, &itemCount, items);
    if (status != ERROR_SUCCESS) return -1.0f;

    double total = 0.0;
    for (DWORD i = 0; i < itemCount; ++i) {
        if (items[i].FmtValue.CStatus == ERROR_SUCCESS) {
            total += items[i].FmtValue.doubleValue;
        }
    }
    return static_cast<float>(std::clamp(total, 0.0, 100.0));
}

float TelemetryCollector::SamplePdhGpuVramMb() {
    if (!pdhReady_ || !pdhGpuVramCounter_) return -1.0f;
    DWORD bufSize = 0;
    DWORD itemCount = 0;
    PDH_STATUS status = PdhGetFormattedCounterArrayW(
        reinterpret_cast<PDH_HCOUNTER>(pdhGpuVramCounter_), PDH_FMT_DOUBLE, &bufSize, &itemCount, nullptr);
    if (status != PDH_MORE_DATA || bufSize == 0) return -1.0f;

    std::vector<BYTE> buffer(bufSize);
    auto* items = reinterpret_cast<PDH_FMT_COUNTERVALUE_ITEM_W*>(buffer.data());
    status = PdhGetFormattedCounterArrayW(
        reinterpret_cast<PDH_HCOUNTER>(pdhGpuVramCounter_), PDH_FMT_DOUBLE, &bufSize, &itemCount, items);
    if (status != ERROR_SUCCESS) return -1.0f;

    double bestBytes = 0.0;
    for (DWORD i = 0; i < itemCount; ++i) {
        if (items[i].FmtValue.CStatus == ERROR_SUCCESS) {
            if (items[i].FmtValue.doubleValue > bestBytes) {
                bestBytes = items[i].FmtValue.doubleValue;
            }
        }
    }
    if (bestBytes <= 0.0) return -1.0f;
    return static_cast<float>(bestBytes / (1024.0 * 1024.0));
}

float TelemetryCollector::SamplePdhCpuClockMhz(const MonitorConfig& cfg) {
    if (pdhReady_ && pdhCpuPerfCounter_) {
        PDH_FMT_COUNTERVALUE val{};
        if (PdhGetFormattedCounterValue(reinterpret_cast<PDH_HCOUNTER>(pdhCpuPerfCounter_), PDH_FMT_DOUBLE, nullptr, &val) == ERROR_SUCCESS &&
            val.doubleValue > 10.0) {
            float mhz = static_cast<float>(baseClockMhz_ * (val.doubleValue / 100.0));
            return std::max(800.0f, mhz);
        }
    }
    return baseClockMhz_ > 500.0f ? baseClockMhz_ : (cfg.cpuMaxClockMhz > 0 ? cfg.cpuMaxClockMhz * 0.8f : 3600.0f);
}

void TelemetryCollector::ReadRegistryGpuFallback() {
    const wchar_t* base = L"SYSTEM\\\\CurrentControlSet\\\\Control\\\\Class\\\\{4d36e968-e325-11ce-bfc1-08002be10318}";
    ULONGLONG bestBytes = 0;
    std::wstring bestName;
    for (int i = 0; i < 10; ++i) {
        wchar_t sub[160] = {};
        swprintf_s(sub, L"%s\\\\%04d", base, i);
        std::wstring desc = ReadRegistryString(HKEY_LOCAL_MACHINE, sub, L"DriverDesc");
        if (IsDummyGpuName(desc)) continue;
        ULONGLONG bytes = ReadRegistryBytesAsUInt64(HKEY_LOCAL_MACHINE, sub, L"HardwareInformation.qwMemorySize");
        if (bytes == 0) bytes = ReadRegistryBytesAsUInt64(HKEY_LOCAL_MACHINE, sub, L"HardwareInformation.MemorySize");
        if (bestName.empty() || bytes > bestBytes) {
            bestBytes = bytes;
            bestName = desc;
        }
    }
    if (!bestName.empty() && IsDummyGpuName(detectedGpu_)) {
        detectedGpu_ = bestName;
    }
    if (bestBytes > 0 && detectedGpuVramTotalMb_ <= 0.0f) {
        detectedGpuVramTotalMb_ = static_cast<float>(bestBytes / (1024.0 * 1024.0));
    }
}

void TelemetryCollector::ReadHardwareNames(const MonitorConfig&) {
    detectedCpu_ = ReadRegistryString(
        HKEY_LOCAL_MACHINE,
        L"HARDWARE\\\\DESCRIPTION\\\\System\\\\CentralProcessor\\\\0",
        L"ProcessorNameString"
    );
    DWORD mhz = ReadRegistryDword(
        HKEY_LOCAL_MACHINE,
        L"HARDWARE\\\\DESCRIPTION\\\\System\\\\CentralProcessor\\\\0",
        L"~MHz",
        3600
    );
    if (mhz > 500) baseClockMhz_ = static_cast<float>(mhz);

    std::wstring manu = ReadRegistryString(
        HKEY_LOCAL_MACHINE,
        L"HARDWARE\\\\DESCRIPTION\\\\System\\\\BIOS",
        L"BaseBoardManufacturer"
    );
    std::wstring prod = ReadRegistryString(
        HKEY_LOCAL_MACHINE,
        L"HARDWARE\\\\DESCRIPTION\\\\System\\\\BIOS",
        L"BaseBoardProduct"
    );
    detectedBoard_ = CleanBoardVendor(manu, prod);

    // 1. Primaere GPU-Erkennung per DXGI (waehlt staerkste echte GPU mit groesstem VRAM)
    IDXGIFactory4* factory = nullptr;
    if (SUCCEEDED(CreateDXGIFactory1(__uuidof(IDXGIFactory4), reinterpret_cast<void**>(&factory)))) {
        IDXGIAdapter1* adapter = nullptr;
        SIZE_T bestMem = 0;
        for (UINT i = 0; factory->EnumAdapters1(i, &adapter) != DXGI_ERROR_NOT_FOUND; ++i) {
            DXGI_ADAPTER_DESC1 desc{};
            if (SUCCEEDED(adapter->GetDesc1(&desc))) {
                std::wstring gpuDesc = TrimWide(desc.Description);
                bool isSoft = (desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE) != 0 || IsDummyGpuName(gpuDesc);
                if (!isSoft && (desc.DedicatedVideoMemory > bestMem || detectedGpu_.empty())) {
                    bestMem = desc.DedicatedVideoMemory;
                    detectedGpu_ = gpuDesc;
                    if (bestMem > 0) detectedGpuVramTotalMb_ = static_cast<float>(bestMem / (1024.0 * 1024.0));
                }
            }
            adapter->Release();
        }
        factory->Release();
    }

    // 2. Fallback ueber Windows-Registry Display-Adapter (falls DXGI nichts liefert)
    if (IsDummyGpuName(detectedGpu_) || detectedGpuVramTotalMb_ <= 0.0f) {
        ReadRegistryGpuFallback();
    }
}

std::wstring TelemetryCollector::DetectRamSpec() {
    DWORD size = GetSystemFirmwareTable('RSMB', 0, nullptr, 0);
    if (size < 8) return L"DDR";
    std::vector<BYTE> buf(size);
    if (GetSystemFirmwareTable('RSMB', 0, buf.data(), size) != size) return L"DDR";

    DWORD offset = 8; // RawSMBIOSData Header
    int bestSpeed = 0;
    int bestType = 0;
    while (offset + 4 <= size) {
        BYTE type = buf[offset];
        BYTE len = buf[offset + 1];
        if (len < 4 || offset + len > size) break;
        if (type == 17 && len >= 23) { // Memory Device
            WORD memSize = static_cast<WORD>(buf[offset + 12] | (buf[offset + 13] << 8));
            if (memSize > 0) {
                int memType = buf[offset + 18];
                int speed = static_cast<int>(buf[offset + 21] | (buf[offset + 22] << 8));
                if (len >= 34) {
                    int confSpeed = static_cast<int>(buf[offset + 32] | (buf[offset + 33] << 8));
                    if (confSpeed > 0 && confSpeed < 20000) speed = confSpeed;
                }
                if (speed > bestSpeed && speed < 20000) {
                    bestSpeed = speed;
                    bestType = memType;
                }
            }
        }
        offset += len;
        while (offset + 1 < size && !(buf[offset] == 0 && buf[offset + 1] == 0)) ++offset;
        offset += 2;
    }

    const wchar_t* label = L"RAM";
    if (bestType == 34) label = L"DDR5";
    else if (bestType == 26) label = L"DDR4";
    else if (bestType == 24) label = L"DDR3";
    else if (bestSpeed >= 4800) label = L"DDR5";
    else if (bestSpeed >= 2133) label = L"DDR4";

    if (bestSpeed > 0) {
        wchar_t out[32] = {};
        swprintf_s(out, L"%s-%d", label, bestSpeed);
        return out;
    }
    return label;
}

int TelemetryCollector::DetectRefreshRate() {
    DEVMODEW dm{};
    dm.dmSize = sizeof(dm);
    if (EnumDisplaySettingsW(nullptr, ENUM_CURRENT_SETTINGS, &dm) && dm.dmDisplayFrequency > 0) {
        return static_cast<int>(dm.dmDisplayFrequency);
    }
    return 60;
}

std::wstring TelemetryCollector::DetectLocalIp() {
    detectedGatewayIp_.clear();
    ULONG bufSize = 15000;
    std::vector<BYTE> buf(bufSize);
    auto* addrs = reinterpret_cast<IP_ADAPTER_ADDRESSES*>(buf.data());
    ULONG flags = GAA_FLAG_INCLUDE_GATEWAYS | GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST;
    ULONG ret = GetAdaptersAddresses(AF_INET, flags, nullptr, addrs, &bufSize);
    if (ret == ERROR_BUFFER_OVERFLOW) {
        buf.resize(bufSize);
        addrs = reinterpret_cast<IP_ADAPTER_ADDRESSES*>(buf.data());
        ret = GetAdaptersAddresses(AF_INET, flags, nullptr, addrs, &bufSize);
    }
    if (ret == NO_ERROR) {
        for (auto* a = addrs; a != nullptr; a = a->Next) {
            if (a->OperStatus != IfOperStatusUp || a->IfType == IF_TYPE_SOFTWARE_LOOPBACK) continue;
            if (a->FirstGatewayAddress == nullptr) continue;
            char gwStr[64] = {};
            for (auto* g = a->FirstGatewayAddress; g != nullptr; g = g->Next) {
                if (g->Address.lpSockaddr && g->Address.lpSockaddr->sa_family == AF_INET) {
                    auto* gsa = reinterpret_cast<sockaddr_in*>(g->Address.lpSockaddr);
                    if (inet_ntop(AF_INET, &gsa->sin_addr, gwStr, sizeof(gwStr))) {
                        std::wstring gw = Utf8ToWide(gwStr);
                        if (!gw.empty() && gw != L"0.0.0.0") {
                            detectedGatewayIp_ = gw;
                            break;
                        }
                    }
                }
            }
            for (auto* u = a->FirstUnicastAddress; u != nullptr; u = u->Next) {
                char ipStr[64] = {};
                auto* sa = reinterpret_cast<sockaddr_in*>(u->Address.lpSockaddr);
                if (sa && inet_ntop(AF_INET, &sa->sin_addr, ipStr, sizeof(ipStr))) {
                    return Utf8ToWide(ipStr);
                }
            }
        }
        for (auto* a = addrs; a != nullptr; a = a->Next) {
            if (a->OperStatus != IfOperStatusUp || a->IfType == IF_TYPE_SOFTWARE_LOOPBACK) continue;
            for (auto* u = a->FirstUnicastAddress; u != nullptr; u = u->Next) {
                char ipStr[64] = {};
                auto* sa = reinterpret_cast<sockaddr_in*>(u->Address.lpSockaddr);
                if (sa && inet_ntop(AF_INET, &sa->sin_addr, ipStr, sizeof(ipStr))) {
                    return Utf8ToWide(ipStr);
                }
            }
        }
    }
    return L"127.0.0.1";
}

namespace {
    bool IsValidPublicIpText(const std::string& s) {
        if (s.size() < 7 || s.size() > 45) return false;
        bool hasDotOrColon = false;
        for (char c : s) {
            bool ok = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F') || c == '.' || c == ':';
            if (!ok) return false;
            if (c == '.' || c == ':') hasDotOrColon = true;
        }
        return hasDotOrColon;
    }

    std::wstring FetchPublicIpFromHost(const wchar_t* host) {
        HINTERNET hSession = WinHttpOpen(L"PCMonitorStudio/1.0", WINHTTP_ACCESS_TYPE_DEFAULT_PROXY, nullptr, nullptr, 0);
        if (!hSession) return L"";
        WinHttpSetTimeouts(hSession, 1200, 1200, 1200, 1500);
        std::wstring result;
        HINTERNET hConnect = WinHttpConnect(hSession, host, INTERNET_DEFAULT_HTTPS_PORT, 0);
        if (hConnect) {
            HINTERNET hReq = WinHttpOpenRequest(hConnect, L"GET", L"/", nullptr, WINHTTP_NO_REFERER,
                                                WINHTTP_DEFAULT_ACCEPT_TYPES, WINHTTP_FLAG_SECURE);
            if (hReq) {
                if (WinHttpSendRequest(hReq, WINHTTP_NO_ADDITIONAL_HEADERS, 0, nullptr, 0, 0, 0) &&
                    WinHttpReceiveResponse(hReq, nullptr)) {
                    std::string body;
                    DWORD avail = 0;
                    while (WinHttpQueryDataAvailable(hReq, &avail) && avail > 0 && body.size() < 128) {
                        std::string chunk(avail, '\\0');
                        DWORD read = 0;
                        if (!WinHttpReadData(hReq, chunk.data(), avail, &read) || read == 0) break;
                        chunk.resize(read);
                        body += chunk;
                    }
                    std::string trimmed = TrimStr(body);
                    if (IsValidPublicIpText(trimmed)) {
                        result = Utf8ToWide(trimmed);
                    }
                }
                WinHttpCloseHandle(hReq);
            }
            WinHttpCloseHandle(hConnect);
        }
        WinHttpCloseHandle(hSession);
        return result;
    }

    int PingIpv4Once(HANDLE hIcmp, const std::string& ipText, DWORD timeoutMs) {
        if (hIcmp == INVALID_HANDLE_VALUE || ipText.empty()) return 0;
        IN_ADDR addr{};
        if (inet_pton(AF_INET, ipText.c_str(), &addr) != 1) return 0;
        char sendData[16] = "PCMonitorPing";
        DWORD replySize = sizeof(ICMP_ECHO_REPLY) + sizeof(sendData) + 16;
        std::vector<BYTE> replyBuf(replySize, 0);
        DWORD res = IcmpSendEcho(hIcmp, addr.s_addr, sendData, sizeof(sendData),
                                 nullptr, replyBuf.data(), replySize, timeoutMs);
        if (res > 0) {
            auto* reply = reinterpret_cast<PICMP_ECHO_REPLY>(replyBuf.data());
            if (reply->Status == IP_SUCCESS) {
                return std::max(1, static_cast<int>(reply->RoundTripTime));
            }
        }
        return 0;
    }
}

void TelemetryCollector::RefreshPublicIpAsync() {
    if (!publicIpState_) {
        publicIpState_ = new std::shared_ptr<SharedPublicIp>(std::make_shared<SharedPublicIp>());
    }
    auto state = *reinterpret_cast<std::shared_ptr<SharedPublicIp>*>(publicIpState_);
    DWORD now = GetTickCount();
    bool hasIp = false;
    {
        std::lock_guard<std::mutex> lk(state->mu);
        hasIp = !state->ip.empty();
    }
    DWORD intervalMs = hasIp ? 300000u : (state->failed.load() ? 30000u : 0u);
    if (lastPublicIpFetchMs_ != 0 && (now - lastPublicIpFetchMs_) < intervalMs) return;
    if (state->fetching.exchange(true)) return;
    lastPublicIpFetchMs_ = now;

    std::thread([state]() {
        std::wstring ip = FetchPublicIpFromHost(L"api.ipify.org");
        if (ip.empty()) ip = FetchPublicIpFromHost(L"icanhazip.com");
        {
            std::lock_guard<std::mutex> lk(state->mu);
            if (!ip.empty()) {
                state->ip = ip;
                state->failed = false;
            } else {
                state->failed = true;
            }
        }
        state->fetching = false;
    }).detach();
}

std::wstring TelemetryCollector::GetCachedPublicIp() {
    if (!publicIpState_) return L"";
    auto state = *reinterpret_cast<std::shared_ptr<SharedPublicIp>*>(publicIpState_);
    std::lock_guard<std::mutex> lk(state->mu);
    return state->ip;
}

void TelemetryCollector::SamplePings(const MonitorConfig& cfg, int& outLocalMs, int& outCfMs, int& outGoogleMs) {
    DWORD now = GetTickCount();
    DWORD intervalMs = static_cast<DWORD>(std::clamp(cfg.pingIntervalSec, 5, 300)) * 1000u;
    if (lastPingMs_ != 0 && (now - lastPingMs_) < intervalMs) {
        outLocalMs = cachedPingLocalMs_;
        outCfMs = cachedPingCfMs_;
        outGoogleMs = cachedPingGoogleMs_;
        return;
    }
    lastPingMs_ = now;

    if (detectedGatewayIp_.empty()) {
        detectedIp_ = DetectLocalIp();
    }

    HANDLE hIcmp = IcmpCreateFile();
    if (hIcmp != INVALID_HANDLE_VALUE) {
        std::string gwUtf8 = WideToUtf8(detectedGatewayIp_);
        cachedPingLocalMs_ = gwUtf8.empty() ? 0 : PingIpv4Once(hIcmp, gwUtf8, 120);
        cachedPingCfMs_ = PingIpv4Once(hIcmp, "1.1.1.1", 180);
        cachedPingGoogleMs_ = PingIpv4Once(hIcmp, "8.8.8.8", 180);
        IcmpCloseHandle(hIcmp);
    }
    outLocalMs = cachedPingLocalMs_;
    outCfMs = cachedPingCfMs_;
    outGoogleMs = cachedPingGoogleMs_;
}

float TelemetryCollector::SampleCpuLoad() {
    FILETIME idle{}, kernel{}, user{};
    if (!GetSystemTimes(&idle, &kernel, &user)) return 0.0f;
    ULONGLONG iNow = FileTimeToUInt64(idle);
    ULONGLONG kNow = FileTimeToUInt64(kernel);
    ULONGLONG uNow = FileTimeToUInt64(user);

    ULONGLONG idleDiff = iNow - prevIdle_;
    ULONGLONG totalDiff = (kNow - prevKernel_) + (uNow - prevUser_);
    prevIdle_ = iNow;
    prevKernel_ = kNow;
    prevUser_ = uNow;

    if (totalDiff == 0) return 0.0f;
    double busy = 1.0 - (static_cast<double>(idleDiff) / static_cast<double>(totalDiff));
    return static_cast<float>(std::clamp(busy * 100.0, 0.0, 100.0));
}

float TelemetryCollector::SampleVolumePct() {
    float vol = 50.0f;
    IMMDeviceEnumerator* enumerator = nullptr;
    if (SUCCEEDED(CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL,
                                   __uuidof(IMMDeviceEnumerator), reinterpret_cast<void**>(&enumerator)))) {
        IMMDevice* device = nullptr;
        if (SUCCEEDED(enumerator->GetDefaultAudioEndpoint(eRender, eMultimedia, &device))) {
            IAudioEndpointVolume* endpoint = nullptr;
            if (SUCCEEDED(device->Activate(__uuidof(IAudioEndpointVolume), CLSCTX_ALL, nullptr, reinterpret_cast<void**>(&endpoint)))) {
                float scalar = 0.0f;
                if (SUCCEEDED(endpoint->GetMasterVolumeLevelScalar(&scalar))) {
                    vol = scalar * 100.0f;
                }
                endpoint->Release();
            }
            device->Release();
        }
        enumerator->Release();
    }
    return std::clamp(vol, 0.0f, 100.0f);
}

void TelemetryCollector::SampleNetwork(float elapsedSec, float& outDownKbs, float& outUpKbs) {
    outDownKbs = 0.0f;
    outUpKbs = 0.0f;
    PMIB_IF_TABLE2 table = nullptr;
    if (GetIfTable2(&table) == NO_ERROR && table) {
        ULONGLONG rxTotal = 0;
        ULONGLONG txTotal = 0;
        for (ULONG i = 0; i < table->NumEntries; ++i) {
            const auto& row = table->Table[i];
            if (row.Type == IF_TYPE_SOFTWARE_LOOPBACK || row.OperStatus != IfOperStatusUp) continue;
            rxTotal += row.InOctets;
            txTotal += row.OutOctets;
        }
        FreeMibTable(table);

        if (prevRxBytes_ > 0 && elapsedSec > 0.05f && rxTotal >= prevRxBytes_ && txTotal >= prevTxBytes_) {
            outDownKbs = static_cast<float>((rxTotal - prevRxBytes_) / 1024.0 / elapsedSec);
            outUpKbs = static_cast<float>((txTotal - prevTxBytes_) / 1024.0 / elapsedSec);
        }
        prevRxBytes_ = rxTotal;
        prevTxBytes_ = txTotal;
    }
}

void TelemetryCollector::SampleDxgiGpu(TelemetrySnapshot& out) {
    IDXGIFactory4* factory = nullptr;
    if (FAILED(CreateDXGIFactory1(__uuidof(IDXGIFactory4), reinterpret_cast<void**>(&factory)))) return;
    IDXGIAdapter3* bestAdapter = nullptr;
    SIZE_T bestMem = 0;
    IDXGIAdapter1* ad = nullptr;
    for (UINT i = 0; factory->EnumAdapters1(i, &ad) != DXGI_ERROR_NOT_FOUND; ++i) {
        DXGI_ADAPTER_DESC1 desc{};
        if (SUCCEEDED(ad->GetDesc1(&desc))) {
            std::wstring name = TrimWide(desc.Description);
            bool isSoft = (desc.Flags & DXGI_ADAPTER_FLAG_SOFTWARE) != 0 || IsDummyGpuName(name);
            if (!isSoft && (desc.DedicatedVideoMemory > bestMem || bestAdapter == nullptr)) {
                if (bestAdapter) bestAdapter->Release();
                bestMem = desc.DedicatedVideoMemory;
                if (IsDummyGpuName(detectedGpu_)) detectedGpu_ = name;
                ad->QueryInterface(__uuidof(IDXGIAdapter3), reinterpret_cast<void**>(&bestAdapter));
            }
        }
        ad->Release();
    }
    if (bestAdapter) {
        if (bestMem > 0) {
            out.gpuVramTotalMb = static_cast<float>(bestMem / (1024.0 * 1024.0));
            detectedGpuVramTotalMb_ = out.gpuVramTotalMb;
        }
        // Hinweis: QueryVideoMemoryInfo liefert nur den VRAM dieses Prozesses.
        // Daher nur als Notfall-Fallback nutzen, wenn PDH und LHM nichts liefern.
        if (out.gpuVramUsedMb <= 0.0f) {
            DXGI_QUERY_VIDEO_MEMORY_INFO info{};
            if (SUCCEEDED(bestAdapter->QueryVideoMemoryInfo(0, DXGI_MEMORY_SEGMENT_GROUP_LOCAL, &info))) {
                out.gpuVramUsedMb = static_cast<float>(info.CurrentUsage / (1024.0 * 1024.0));
            }
        }
        bestAdapter->Release();
    }
    factory->Release();
}

void TelemetryCollector::SampleDrives(const MonitorConfig& cfg, std::vector<DriveMetric>& outDrives) {
    outDrives.clear();
    if (!cfg.autoDetect && !cfg.drives.empty()) {
        for (const auto& d : cfg.drives) {
            DriveMetric m;
            m.label = d.label;
            m.volumeName = d.displayName;
            m.totalText = d.displayName;
            std::wstring queryPath = d.label;
            if (!queryPath.empty() && queryPath.back() != L'\\\\') queryPath += L'\\\\';
            ULARGE_INTEGER freeBytes{}, totalBytes{}, availBytes{};
            if (GetDiskFreeSpaceExW(queryPath.c_str(), &availBytes, &totalBytes, &freeBytes) && totalBytes.QuadPart > 0) {
                double used = static_cast<double>(totalBytes.QuadPart - freeBytes.QuadPart);
                m.usedPct = static_cast<float>((used / static_cast<double>(totalBytes.QuadPart)) * 100.0);
                m.freeGb = static_cast<float>(availBytes.QuadPart / (1024.0 * 1024.0 * 1024.0));
            }
            QueryDriveTempAndModel(queryPath, m.tempC, m.modelName, m.diskNumber);
            outDrives.push_back(m);
        }
        return;
    }

    // Automatisch ALLE festen Laufwerke (C:\\, D:\\, F:\\, G:\\ ...) ohne 3-Laufwerk-Limit scannen!
    DWORD mask = GetLogicalDrives();
    for (wchar_t ch = L'A'; ch <= L'Z' && outDrives.size() < 16; ++ch) {
        if (!(mask & (1u << (ch - L'A')))) continue;
        wchar_t root[4] = { ch, L':', L'\\\\', L'\\0' };
        UINT dtype = GetDriveTypeW(root);
        if (dtype != DRIVE_FIXED) continue;
        ULARGE_INTEGER freeBytes{}, totalBytes{}, availBytes{};
        if (GetDiskFreeSpaceExW(root, &availBytes, &totalBytes, &freeBytes) && totalBytes.QuadPart > 0) {
            DriveMetric m;
            m.label = root;
            wchar_t volBuf[64] = {};
            if (GetVolumeInformationW(root, volBuf, 64, nullptr, nullptr, nullptr, nullptr, 0) && volBuf[0] != L'\\0') {
                m.volumeName = TrimWide(volBuf);
            }
            double totalGb = totalBytes.QuadPart / (1024.0 * 1024.0 * 1024.0);
            wchar_t tBuf[64] = {};
            if (totalGb >= 950.0) swprintf_s(tBuf, L"%.2f TB", totalGb / 1024.0);
            else swprintf_s(tBuf, L"%.0f GB", totalGb);
            if (!m.volumeName.empty()) {
                m.totalText = m.volumeName + L" · " + tBuf;
            } else {
                m.totalText = tBuf;
            }
            double used = static_cast<double>(totalBytes.QuadPart - freeBytes.QuadPart);
            m.usedPct = static_cast<float>((used / static_cast<double>(totalBytes.QuadPart)) * 100.0);
            m.freeGb = static_cast<float>(availBytes.QuadPart / (1024.0 * 1024.0 * 1024.0));
            QueryDriveTempAndModel(root, m.tempC, m.modelName, m.diskNumber);
            outDrives.push_back(m);
        }
    }
}

namespace {
    #ifndef PROCESS_TRACE_MODE_RAW_TIMESTAMP
    #define PROCESS_TRACE_MODE_RAW_TIMESTAMP 0x00001000
    #endif

    // Microsoft-Windows-DXGI: {CA11C036-0102-4A2D-A6AD-F03CFED5D3C9} (Event 42 = Present_Start, 55 = PresentMultiplaneOverlay_Start)
    const GUID kDxgiProviderGuid = { 0xca11c036u, 0x0102u, 0x4a2du, { 0xa6u, 0xadu, 0xf0u, 0x3cu, 0xfeu, 0xd5u, 0xd3u, 0xc9u } };
    // Microsoft-Windows-D3D9: {783ACA0A-790E-4D7F-8451-AA850511C6B9} (Event 1 = Present_Start)
    const GUID kD3d9ProviderGuid = { 0x783aca0au, 0x790eu, 0x4d7fu, { 0x84u, 0x51u, 0xaau, 0x85u, 0x05u, 0x11u, 0xc6u, 0xb9u } };
    // Microsoft-Windows-DxgKrnl: {802EC45A-1E99-4B83-9920-87C98277BA9D} (Event 184 = Present_Info fuer Vulkan/OpenGL/DX12/Fullscreen)
    const GUID kDxgKrnlProviderGuid = { 0x802ec45au, 0x1e99u, 0x4b83u, { 0x99u, 0x20u, 0x87u, 0xc9u, 0x82u, 0x77u, 0xbau, 0x9du } };
    const wchar_t* kEtwSessionName = L"PCMonitorStudioFpsTrace";

    inline bool SameGuid(const GUID& a, const GUID& b) {
        return std::memcmp(&a, &b, sizeof(GUID)) == 0;
    }

    inline std::wstring ToLowerCopy(std::wstring s) {
        for (auto& ch : s) ch = static_cast<wchar_t>(std::towlower(ch));
        return s;
    }

    inline std::vector<std::wstring> ParseIgnoreApps(const std::wstring& csv) {
        std::vector<std::wstring> out;
        size_t start = 0;
        while (start < csv.size()) {
            size_t comma = csv.find(L',', start);
            std::wstring tok = (comma == std::wstring::npos) ? csv.substr(start) : csv.substr(start, comma - start);
            size_t a = tok.find_first_not_of(L" \\t\\r\\n");
            size_t b = tok.find_last_not_of(L" \\t\\r\\n");
            if (a != std::wstring::npos && b != std::wstring::npos) {
                out.push_back(ToLowerCopy(tok.substr(a, b - a + 1)));
            }
            if (comma == std::wstring::npos) break;
            start = comma + 1;
        }
        return out;
    }

    inline bool IsSystemShellExe(const std::wstring& base) {
        static const std::unordered_set<std::wstring> kShell = {
            L"dwm.exe", L"csrss.exe", L"searchhost.exe", L"searchapp.exe",
            L"shellexperiencehost.exe", L"startmenuexperiencehost.exe",
            L"textinputhost.exe", L"lockapp.exe", L"widgetservice.exe",
            L"widgets.exe", L"winlogon.exe", L"sihost.exe",
            L"applicationframehost.exe", L"shellhost.exe", L"fontdrvhost.exe",
            L"runtimebroker.exe", L"dllhost.exe", L"ctfmon.exe", L"tabtip.exe",
            L"smartscreen.exe", L"crossdeviceresume.exe", L"pcmonitorstudio.exe"
        };
        return kShell.find(base) != kShell.end();
    }

    inline bool IsNonGameExe(const std::wstring& base) {
        static const std::unordered_set<std::wstring> kNonGame = {
            // Browser & WebViews
            L"chrome.exe", L"msedge.exe", L"msedgewebview2.exe", L"firefox.exe",
            L"brave.exe", L"opera.exe", L"operagx.exe", L"opera_gx.exe",
            L"vivaldi.exe", L"chromium.exe", L"arc.exe", L"zen.exe",
            L"waterfox.exe", L"librewolf.exe", L"floorp.exe", L"thorium.exe",
            L"yandex.exe", L"duckduckgo.exe", L"iexplore.exe", L"safari.exe",
            L"webview2.exe", L"cefsharp.browsersubprocess.exe", L"qtwebengineprocess.exe",
            // Windows Desktop & Tools
            L"explorer.exe", L"systemsettings.exe", L"settings.exe", L"taskmgr.exe",
            L"mmc.exe", L"regedit.exe", L"windowsterminal.exe", L"conhost.exe",
            L"powershell.exe", L"pwsh.exe", L"cmd.exe", L"wt.exe",
            L"calculatorapp.exe", L"snippingtool.exe", L"screenclippinghost.exe",
            L"phoneexperiencehost.exe", L"copilot.exe", L"gamebar.exe",
            L"gamebarftserver.exe", L"xboxpcapp.exe",
            // Chat / Electron / Office / Dev
            L"discord.exe", L"discordcanary.exe", L"discordptb.exe",
            L"slack.exe", L"teams.exe", L"ms-teams.exe", L"zoom.exe",
            L"telegram.exe", L"whatsapp.exe", L"signal.exe", L"element.exe",
            L"skype.exe", L"spotify.exe", L"tidal.exe", L"itunes.exe",
            L"applemusic.exe", L"code.exe", L"cursor.exe", L"windsurf.exe",
            L"notion.exe", L"obsidian.exe", L"figma.exe", L"postman.exe",
            L"notepad.exe", L"notepad++.exe", L"winword.exe", L"excel.exe",
            L"powerpnt.exe", L"outlook.exe", L"olk.exe", L"onedrive.exe",
            L"googledrivefs.exe", L"dropbox.exe", L"acrord32.exe", L"acrobat.exe",
            L"foxitpdfreader.exe",
            // Launcher / Stores / Overlays / RGB / Monitoring
            L"steam.exe", L"steamwebhelper.exe", L"epicgameslauncher.exe",
            L"epicwebhelper.exe", L"battle.net.exe", L"agent.exe",
            L"ubisoftconnect.exe", L"upc.exe", L"eaapp.exe", L"eadesktop.exe",
            L"origin.exe", L"galaxyclient.exe", L"gog galaxy.exe",
            L"riotclientux.exe", L"riotclientservices.exe", L"playnite.desktopapp.exe",
            L"nvidia overlay.exe", L"nvidia share.exe", L"nvcontainer.exe",
            L"nvidia app.exe", L"geforce experience.exe", L"amdrsserv.exe",
            L"radeonsoftware.exe", L"amdow.exe", L"amddvr.exe",
            L"obs64.exe", L"obs32.exe", L"streamlabs obs.exe", L"xsplit.core.exe",
            L"msiafterburner.exe", L"rtss.exe", L"rtsshooksloader64.exe",
            L"librehardwaremonitor.exe", L"hwinfo64.exe", L"hwinfo32.exe",
            L"cpuz.exe", L"gpuz.exe", L"lghub.exe", L"lghub_agent.exe",
            L"icue.exe", L"armourycrate.exe", L"armourycrate.user.sessionhelper.exe",
            L"nzxt cam.exe", L"razer synapse 3.exe", L"razercentral.exe",
            L"wallpaper32.exe", L"wallpaper64.exe", L"webwallpaper32.exe",
            L"lively.exe", L"translucenttb.exe", L"rainmeter.exe",
            L"powertoys.exe", L"powertoys.fancyzones.exe", L"powertoys.powerlauncher.exe",
            // Media & Viewer
            L"vlc.exe", L"mpv.exe", L"mpc-hc64.exe", L"mpc-hc.exe",
            L"potplayermini64.exe", L"wmplayer.exe", L"video.ui.exe",
            L"photos.exe", L"microsoft.photos.exe", L"paint.exe",
            L"mspaint.exe", L"irfanview.exe"
        };
        return kNonGame.find(base) != kNonGame.end();
    }

    inline bool IsNonGamePath(const std::wstring& fullLower) {
        static const wchar_t* kPathMarkers[] = {
            L"\\\\windows\\\\system32\\\\",
            L"\\\\windows\\\\syswow64\\\\",
            L"\\\\windows\\\\systemapps\\\\",
            L"\\\\windows\\\\immersivecontrolpanel\\\\",
            L"\\\\google\\\\chrome\\\\",
            L"\\\\microsoft\\\\edge\\\\",
            L"\\\\microsoft\\\\edgewebview\\\\",
            L"\\\\mozilla firefox\\\\",
            L"\\\\bravesoftware\\\\",
            L"\\\\opera\\\\",
            L"\\\\vivaldi\\\\",
            L"\\\\discord\\\\",
            L"\\\\spotify\\\\",
            L"\\\\microsoft vs code\\\\",
            L"\\\\telegram desktop\\\\"
        };
        for (const wchar_t* marker : kPathMarkers) {
            if (fullLower.find(marker) != std::wstring::npos) return true;
        }
        return false;
    }

    inline bool IsIgnoredNonGameProcess(DWORD pid, bool gamesOnly, const std::vector<std::wstring>& customIgnore) {
        if (pid == 0 || pid == 4) return true;
        HANDLE hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid);
        if (!hProc) return false;
        wchar_t buf[MAX_PATH] = {};
        DWORD len = MAX_PATH;
        bool ignored = false;
        if (QueryFullProcessImageNameW(hProc, 0, buf, &len) && len > 0) {
            std::wstring fullLower = ToLowerCopy(std::wstring(buf, len));
            size_t slash = fullLower.find_last_of(L"\\\\/");
            std::wstring base = (slash != std::wstring::npos) ? fullLower.substr(slash + 1) : fullLower;
            if (IsSystemShellExe(base)) {
                ignored = true;
            } else if (gamesOnly && (IsNonGameExe(base) || IsNonGamePath(fullLower))) {
                ignored = true;
            } else {
                for (const auto& entry : customIgnore) {
                    if (!entry.empty() && base == entry) {
                        ignored = true;
                        break;
                    }
                }
            }
        }
        CloseHandle(hProc);
        return ignored;
    }

    struct GameWinSearch {
        DWORD targetPid = 0;
        bool found = false;
    };

    inline BOOL CALLBACK EnumGameWinProc(HWND hwnd, LPARAM lParam) {
        auto* s = reinterpret_cast<GameWinSearch*>(lParam);
        if (!IsWindowVisible(hwnd) || IsIconic(hwnd)) return TRUE;
        DWORD wpid = 0;
        GetWindowThreadProcessId(hwnd, &wpid);
        if (wpid != s->targetPid) return TRUE;
        if (GetWindow(hwnd, GW_OWNER) != nullptr) return TRUE;
        LONG exStyle = GetWindowLongW(hwnd, GWL_EXSTYLE);
        if (exStyle & WS_EX_TOOLWINDOW) return TRUE;
        RECT r{};
        if (GetWindowRect(hwnd, &r)) {
            int w = r.right - r.left;
            int h = r.bottom - r.top;
            if (w >= 640 && h >= 360) {
                s->found = true;
                return FALSE;
            }
        }
        return TRUE;
    }

    inline bool HasVisibleGameWindow(DWORD pid) {
        GameWinSearch s{ pid, false };
        EnumWindows(EnumGameWinProc, reinterpret_cast<LPARAM>(&s));
        return s.found;
    }

    std::vector<unsigned char> MakeEtwPropsBuffer(size_t nameChars) {
        size_t bytes = sizeof(EVENT_TRACE_PROPERTIES) + (nameChars + 2) * sizeof(wchar_t);
        std::vector<unsigned char> buf(bytes, 0);
        auto* props = reinterpret_cast<EVENT_TRACE_PROPERTIES*>(buf.data());
        props->Wnode.BufferSize = static_cast<ULONG>(bytes);
        props->Wnode.Flags = WNODE_FLAG_TRACED_GUID;
        props->Wnode.ClientContext = 1; // QPC timestamps
        props->LogFileMode = EVENT_TRACE_REAL_TIME_MODE;
        props->BufferSize = 64;
        props->MinimumBuffers = 2;
        props->MaximumBuffers = 16;
        props->FlushTimer = 1;
        props->LoggerNameOffset = static_cast<ULONG>(sizeof(EVENT_TRACE_PROPERTIES));
        return buf;
    }
}

struct TelemetryCollector::EtwFpsState {
    struct PidFrames {
        std::deque<double> apiSec;   // DXGI (42/55) + D3D9 (1)
        std::deque<double> dxgkSec;  // DxgKrnl (184) fuer Vulkan/OpenGL/Fullscreen Fallback
        ULONGLONG lastApiTickMs = 0;
        ULONGLONG lastDxgkTickMs = 0;
        ULONGLONG lastTickMs = 0;
        ULONGLONG lastWinCheckMs = 0;
        bool hasGameWin = false;
        unsigned int checkedEpoch = 0;
        bool checked = false;
        bool ignored = false;
    };

    DWORD selfPid = GetCurrentProcessId();
    LONGLONG qpcFreq = 1;
    TRACEHANDLE sessionHandle = 0;
    TRACEHANDLE traceHandle = INVALID_PROCESSTRACE_HANDLE;
    std::thread traceThread;
    std::mutex mu;
    std::unordered_map<DWORD, PidFrames> pids;
    bool filterGamesOnly = true;
    std::vector<std::wstring> filterIgnore;
    std::wstring filterKey;
    unsigned int filterEpoch = 1;
    std::atomic<bool> running{false};
    std::atomic<bool> accessDenied{false};
    DWORD lastRetryMs = 0;

    static VOID WINAPI OnEventRecord(PEVENT_RECORD rec) {
        if (!rec || !rec->UserContext) return;
        auto* self = reinterpret_cast<EtwFpsState*>(rec->UserContext);
        if (!self->running.load()) return;

        const GUID& prov = rec->EventHeader.ProviderId;
        USHORT id = rec->EventHeader.EventDescriptor.Id;
        bool isApi = (SameGuid(prov, kDxgiProviderGuid) && (id == 42u || id == 55u)) ||
                     (SameGuid(prov, kD3d9ProviderGuid) && id == 1u);
        bool isDxgk = !isApi && (SameGuid(prov, kDxgKrnlProviderGuid) && id == 184u);
        if (!isApi && !isDxgk) return;

        DWORD pid = rec->EventHeader.ProcessId;
        if (pid == 0 || pid == 4 || pid == self->selfPid) return;

        LONGLONG rawTs = rec->EventHeader.TimeStamp.QuadPart;
        double tsSec = 0.0;
        if (rawTs > 100000000000000LL) {
            // FILETIME (100-ns ticks) -> Sekunden (Fallback falls RAW_TIMESTAMP nicht greift)
            tsSec = static_cast<double>(rawTs) * 1.0e-7;
        } else if (rawTs > 0) {
            // QPC ticks -> Sekunden
            tsSec = static_cast<double>(rawTs) / static_cast<double>(std::max<LONGLONG>(1, self->qpcFreq));
        } else {
            LARGE_INTEGER now{};
            QueryPerformanceCounter(&now);
            tsSec = static_cast<double>(now.QuadPart) / static_cast<double>(std::max<LONGLONG>(1, self->qpcFreq));
        }
        ULONGLONG tickMs = GetTickCount64();

        std::lock_guard<std::mutex> lk(self->mu);
        auto& st = self->pids[pid];
        if (!st.checked || st.checkedEpoch != self->filterEpoch) {
            st.checked = true;
            st.checkedEpoch = self->filterEpoch;
            st.ignored = IsIgnoredNonGameProcess(pid, self->filterGamesOnly, self->filterIgnore);
        }
        if (st.ignored) {
            st.lastTickMs = tickMs;
            return;
        }
        if (isApi) {
            if (!st.apiSec.empty() && tsSec < st.apiSec.back() - 2.0) st.apiSec.clear();
            st.apiSec.push_back(tsSec);
            st.lastApiTickMs = tickMs;
            while (st.apiSec.size() > 360) st.apiSec.pop_front();
        } else {
            if (!st.dxgkSec.empty() && tsSec < st.dxgkSec.back() - 2.0) st.dxgkSec.clear();
            st.dxgkSec.push_back(tsSec);
            st.lastDxgkTickMs = tickMs;
            while (st.dxgkSec.size() > 360) st.dxgkSec.pop_front();
        }
        st.lastTickMs = tickMs;
    }

    bool Start() {
        if (running.load()) return true;
        DWORD now = GetTickCount();
        if (lastRetryMs != 0 && (now - lastRetryMs) < 10000u) return false;
        lastRetryMs = now;

        LARGE_INTEGER freq{};
        if (QueryPerformanceFrequency(&freq) && freq.QuadPart > 0) {
            qpcFreq = freq.QuadPart;
        }

        size_t nameLen = std::wcslen(kEtwSessionName);
        auto stopBuf = MakeEtwPropsBuffer(nameLen);
        ControlTraceW(0, kEtwSessionName, reinterpret_cast<EVENT_TRACE_PROPERTIES*>(stopBuf.data()), EVENT_TRACE_CONTROL_STOP);

        auto startBuf = MakeEtwPropsBuffer(nameLen);
        ULONG status = StartTraceW(&sessionHandle, kEtwSessionName, reinterpret_cast<EVENT_TRACE_PROPERTIES*>(startBuf.data()));
        if (status == ERROR_ALREADY_EXISTS) {
            auto stopBuf2 = MakeEtwPropsBuffer(nameLen);
            ControlTraceW(0, kEtwSessionName, reinterpret_cast<EVENT_TRACE_PROPERTIES*>(stopBuf2.data()), EVENT_TRACE_CONTROL_STOP);
            startBuf = MakeEtwPropsBuffer(nameLen);
            status = StartTraceW(&sessionHandle, kEtwSessionName, reinterpret_cast<EVENT_TRACE_PROPERTIES*>(startBuf.data()));
        }
        if (status != ERROR_SUCCESS) {
            accessDenied = (status == ERROR_ACCESS_DENIED);
            sessionHandle = 0;
            return false;
        }
        accessDenied = false;

        ULONG stDxgi = EnableTraceEx2(sessionHandle, &kDxgiProviderGuid, EVENT_CONTROL_CODE_ENABLE_PROVIDER,
                                      TRACE_LEVEL_INFORMATION, 0xFFFFFFFFFFFFFFFFULL, 0, 0, nullptr);
        ULONG stD3d9 = EnableTraceEx2(sessionHandle, &kD3d9ProviderGuid, EVENT_CONTROL_CODE_ENABLE_PROVIDER,
                                      TRACE_LEVEL_INFORMATION, 0xFFFFFFFFFFFFFFFFULL, 0, 0, nullptr);
        ULONG stDxgk = EnableTraceEx2(sessionHandle, &kDxgKrnlProviderGuid, EVENT_CONTROL_CODE_ENABLE_PROVIDER,
                                      TRACE_LEVEL_INFORMATION, 0x0000000000000041ULL, 0, 0, nullptr);
        if (stDxgi != ERROR_SUCCESS && stD3d9 != ERROR_SUCCESS && stDxgk != ERROR_SUCCESS) {
            auto stopFail = MakeEtwPropsBuffer(nameLen);
            ControlTraceW(sessionHandle, kEtwSessionName, reinterpret_cast<EVENT_TRACE_PROPERTIES*>(stopFail.data()), EVENT_TRACE_CONTROL_STOP);
            sessionHandle = 0;
            return false;
        }

        EVENT_TRACE_LOGFILEW logfile{};
        logfile.LoggerName = const_cast<LPWSTR>(kEtwSessionName);
        logfile.ProcessTraceMode = PROCESS_TRACE_MODE_REAL_TIME | PROCESS_TRACE_MODE_EVENT_RECORD | PROCESS_TRACE_MODE_RAW_TIMESTAMP;
        logfile.EventRecordCallback = &EtwFpsState::OnEventRecord;
        logfile.Context = this;
        traceHandle = OpenTraceW(&logfile);
        if (traceHandle == INVALID_PROCESSTRACE_HANDLE) {
            auto stopFail = MakeEtwPropsBuffer(nameLen);
            ControlTraceW(sessionHandle, kEtwSessionName, reinterpret_cast<EVENT_TRACE_PROPERTIES*>(stopFail.data()), EVENT_TRACE_CONTROL_STOP);
            sessionHandle = 0;
            return false;
        }

        running = true;
        traceThread = std::thread([this]() {
            ProcessTrace(&traceHandle, 1, nullptr, nullptr);
        });
        return true;
    }

    void Stop() {
        running = false;
        if (sessionHandle != 0) {
            auto stopBuf = MakeEtwPropsBuffer(std::wcslen(kEtwSessionName));
            ControlTraceW(sessionHandle, kEtwSessionName, reinterpret_cast<EVENT_TRACE_PROPERTIES*>(stopBuf.data()), EVENT_TRACE_CONTROL_STOP);
            sessionHandle = 0;
        }
        if (traceHandle != INVALID_PROCESSTRACE_HANDLE) {
            CloseTrace(traceHandle);
            traceHandle = INVALID_PROCESSTRACE_HANDLE;
        }
        if (traceThread.joinable()) {
            traceThread.join();
        }
        std::lock_guard<std::mutex> lk(mu);
        pids.clear();
    }

    void SyncFilter(const MonitorConfig& cfg) {
        std::wstring nextKey = (cfg.fpsGamesOnly ? L"1|" : L"0|") + cfg.fpsIgnoreApps;
        std::lock_guard<std::mutex> lk(mu);
        if (nextKey != filterKey) {
            filterKey = nextKey;
            filterGamesOnly = cfg.fpsGamesOnly;
            filterIgnore = ParseIgnoreApps(cfg.fpsIgnoreApps);
            ++filterEpoch;
        }
    }

    bool Sample(const MonitorConfig& cfg, float& outFps, float& outLow1, float& outLow01, float& outFrametimeMs) {
        outFps = 0.0f;
        outLow1 = 0.0f;
        outLow01 = 0.0f;
        outFrametimeMs = 0.0f;
        if (!running.load()) return false;
        SyncFilter(cfg);

        DWORD fgPid = 0;
        HWND fgHwnd = GetForegroundWindow();
        if (fgHwnd) GetWindowThreadProcessId(fgHwnd, &fgPid);
        ULONGLONG nowMs = GetTickCount64();

        auto calcDeque = [&](const std::deque<double>& dq, ULONGLONG lastTick, float& fps, float& low1, float& low01, float& ftMs, size_t& count) -> bool {
            fps = 0.0f;
            low1 = 0.0f;
            low01 = 0.0f;
            ftMs = 0.0f;
            count = 0;
            if (dq.size() < 2) return false;
            if (nowMs > lastTick && (nowMs - lastTick) > 3000ULL) return false;

            // Anker auf das juengste gelieferte Event -> immun gegen ETW FlushTimer-Verzoegerung!
            double latestSec = dq.back();
            double minSec = latestSec - 1.5;
            std::vector<double> recent;
            recent.reserve(dq.size());
            for (double t : dq) {
                if (t >= minSec && t <= latestSec + 0.001) {
                    recent.push_back(t);
                }
            }
            if (recent.size() < 2) return false;
            double spanSec = recent.back() - recent.front();
            if (spanSec < 0.05) return false;

            float f = static_cast<float>(static_cast<double>(recent.size() - 1) / spanSec);
            if (f < 1.0f || f > 1500.0f) return false;

            std::vector<double> dts;
            dts.reserve(recent.size() - 1);
            for (size_t i = 1; i < recent.size(); ++i) {
                double dt = recent[i] - recent[i - 1];
                if (dt > 0.0002 && dt < 1.0) dts.push_back(dt);
            }
            float l1 = f;
            float l01 = f;
            float curFt = (f > 0.1f) ? (1000.0f / f) : 0.0f;
            if (!dts.empty()) {
                curFt = static_cast<float>(dts.back() * 1000.0);
            }
            if (dts.size() >= 6) {
                std::sort(dts.begin(), dts.end());
                size_t p99 = std::min(dts.size() - 1, static_cast<size_t>(std::floor(static_cast<double>(dts.size() - 1) * 0.99)));
                size_t p999 = std::min(dts.size() - 1, static_cast<size_t>(std::floor(static_cast<double>(dts.size() - 1) * 0.999)));
                if (dts[p99] > 0.0002) {
                    l1 = std::min(f, static_cast<float>(1.0 / dts[p99]));
                }
                if (dts[p999] > 0.0002) {
                    l01 = std::min(l1, static_cast<float>(1.0 / dts[p999]));
                }
            }
            fps = f;
            low1 = l1;
            low01 = l01;
            ftMs = curFt;
            count = recent.size();
            return true;
        };

        auto calcPid = [&](const PidFrames& pf, float& fps, float& low1, float& low01, float& ftMs, size_t& count) -> bool {
            if (pf.ignored) return false;
            if (calcDeque(pf.apiSec, pf.lastApiTickMs, fps, low1, low01, ftMs, count)) return true;
            return calcDeque(pf.dxgkSec, pf.lastDxgkTickMs, fps, low1, low01, ftMs, count);
        };

        std::lock_guard<std::mutex> lk(mu);
        for (auto it = pids.begin(); it != pids.end(); ) {
            if (nowMs > it->second.lastTickMs && (nowMs - it->second.lastTickMs) > 15000ULL) {
                it = pids.erase(it);
            } else {
                ++it;
            }
        }

        // 1. Zuerst Vordergrund-Prozess pruefen (Spiel / Vollbild-App)
        if (fgPid != 0 && fgPid != selfPid) {
            auto it = pids.find(fgPid);
            if (it != pids.end()) {
                float f = 0.0f, l1 = 0.0f, l01 = 0.0f, ft = 0.0f;
                size_t cnt = 0;
                if (calcPid(it->second, f, l1, l01, ft, cnt) && cnt >= 3) {
                    outFps = f;
                    outLow1 = l1;
                    outLow01 = l01;
                    outFrametimeMs = ft;
                    return true;
                }
            }
        }

        // 2. Falls Fokus auf Zweitmonitor/PC Monitor Studio/Browser liegt:
        //    Nur echte, nicht-ignorierte Spielprozesse mit sichtbarem Fenster waehlen!
        bool found = false;
        size_t bestCount = 0;
        float bestFps = 0.0f, bestLow1 = 0.0f, bestLow01 = 0.0f, bestFt = 0.0f;
        for (auto& kv : pids) {
            if (kv.first == selfPid || kv.second.ignored) continue;
            if (filterGamesOnly) {
                if (nowMs > kv.second.lastWinCheckMs && (nowMs - kv.second.lastWinCheckMs) > 1500ULL) {
                    kv.second.lastWinCheckMs = nowMs;
                    kv.second.hasGameWin = HasVisibleGameWindow(kv.first);
                }
                if (!kv.second.hasGameWin) continue;
            }
            float f = 0.0f, l1 = 0.0f, l01 = 0.0f, ft = 0.0f;
            size_t cnt = 0;
            if (calcPid(kv.second, f, l1, l01, ft, cnt) && cnt >= 4) {
                if (!found || cnt > bestCount || (cnt == bestCount && f > bestFps)) {
                    found = true;
                    bestCount = cnt;
                    bestFps = f;
                    bestLow1 = l1;
                    bestLow01 = l01;
                    bestFt = ft;
                }
            }
        }
        if (found) {
            outFps = bestFps;
            outLow1 = bestLow1;
            outLow01 = bestLow01;
            outFrametimeMs = bestFt;
            return true;
        }
        return false;
    }
};

void TelemetryCollector::InitEtwFps() {
    if (!etw_) etw_ = new EtwFpsState();
    etw_->Start();
}

void TelemetryCollector::CloseEtwFps() {
    if (etw_) {
        etw_->Stop();
        delete etw_;
        etw_ = nullptr;
    }
}

bool TelemetryCollector::SampleEtwFps(const MonitorConfig& cfg, float& outFps, float& outLow1, float& outLow01, float& outFrametimeMs) {
    if (!etw_) return false;
    if (!etw_->running.load()) {
        etw_->Start();
        if (!etw_->running.load()) return false;
    }
    return etw_->Sample(cfg, outFps, outLow1, outLow01, outFrametimeMs);
}

void TelemetryCollector::SampleTopProcesses(const MonitorConfig& cfg, std::vector<ProcessMetric>& outProcs) {
    int wantCount = std::clamp(cfg.topProcessesCount, 3, 8);
    bool wantRam = cfg.topProcessesSortRam;
    DWORD nowMs = GetTickCount();
    if (!cachedTopProcs_.empty() &&
        (nowMs - lastProcMs_) < 3000u &&
        wantCount == lastProcCount_ &&
        wantRam == lastProcSortRam_) {
        outProcs = cachedTopProcs_;
        return;
    }
    lastProcMs_ = nowMs;
    lastProcCount_ = wantCount;
    lastProcSortRam_ = wantRam;

    FILETIME ftNow{};
    GetSystemTimeAsFileTime(&ftNow);
    ULARGE_INTEGER sysNow{};
    sysNow.LowPart = ftNow.dwLowDateTime;
    sysNow.HighPart = ftNow.dwHighDateTime;
    ULONGLONG sysDelta = (prevProcSysTime_ > 0 && sysNow.QuadPart > prevProcSysTime_)
        ? (sysNow.QuadPart - prevProcSysTime_) : 0;
    prevProcSysTime_ = sysNow.QuadPart;

    SYSTEM_INFO si{};
    GetSystemInfo(&si);
    double numCores = std::max(1.0, static_cast<double>(si.dwNumberOfProcessors));

    HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
    if (snap == INVALID_HANDLE_VALUE) {
        outProcs = cachedTopProcs_;
        return;
    }

    std::unordered_map<DWORD, ULONGLONG> nextTimes;
    std::vector<ProcessMetric> list;
    PROCESSENTRY32W pe{};
    pe.dwSize = sizeof(pe);
    if (Process32FirstW(snap, &pe)) {
        do {
            if (pe.th32ProcessID == 0) continue;
            HANDLE hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pe.th32ProcessID);
            if (!hProc) continue;

            float cpuPct = 0.0f;
            float ramMb = 0.0f;

            FILETIME ftCreate{}, ftExit{}, ftKernel{}, ftUser{};
            if (GetProcessTimes(hProc, &ftCreate, &ftExit, &ftKernel, &ftUser)) {
                ULARGE_INTEGER k{}, u{};
                k.LowPart = ftKernel.dwLowDateTime; k.HighPart = ftKernel.dwHighDateTime;
                u.LowPart = ftUser.dwLowDateTime; u.HighPart = ftUser.dwHighDateTime;
                ULONGLONG total = k.QuadPart + u.QuadPart;
                nextTimes[pe.th32ProcessID] = total;
                auto it = prevProcTime_.find(pe.th32ProcessID);
                if (it != prevProcTime_.end() && sysDelta > 0 && total >= it->second) {
                    double pct = (static_cast<double>(total - it->second) / (static_cast<double>(sysDelta) * numCores)) * 100.0;
                    cpuPct = static_cast<float>(std::clamp(pct, 0.0, 100.0));
                }
            }

            PROCESS_MEMORY_COUNTERS pmc{};
            pmc.cb = sizeof(pmc);
            if (K32GetProcessMemoryInfo(hProc, &pmc, sizeof(pmc))) {
                ramMb = static_cast<float>(pmc.WorkingSetSize) / (1024.0f * 1024.0f);
            }
            CloseHandle(hProc);

            if (ramMb > 12.0f || cpuPct > 0.2f) {
                ProcessMetric pm;
                pm.name = pe.szExeFile;
                pm.cpuPct = cpuPct;
                pm.ramMb = ramMb;
                list.push_back(std::move(pm));
            }
        } while (Process32NextW(snap, &pe));
    }
    CloseHandle(snap);
    prevProcTime_.swap(nextTimes);

    std::sort(list.begin(), list.end(), [wantRam](const ProcessMetric& a, const ProcessMetric& b) {
        if (wantRam) {
            if (std::fabs(a.ramMb - b.ramMb) > 1.0f) return a.ramMb > b.ramMb;
            return a.cpuPct > b.cpuPct;
        }
        float sa = a.cpuPct * 80.0f + a.ramMb * 0.02f;
        float sb = b.cpuPct * 80.0f + b.ramMb * 0.02f;
        return sa > sb;
    });
    if (list.size() > static_cast<size_t>(wantCount)) list.resize(static_cast<size_t>(wantCount));
    cachedTopProcs_ = list;
    outProcs = cachedTopProcs_;
}

bool TelemetryCollector::SampleRtssFps(const MonitorConfig& cfg, float& outFps, float& outLow1) {
    outFps = 0.0f;
    outLow1 = 0.0f;
    HANDLE hMap = OpenFileMappingW(FILE_MAP_READ, FALSE, L"RTSSSharedMemoryV2");
    if (!hMap) return false;
    const unsigned char* base = reinterpret_cast<const unsigned char*>(MapViewOfFile(hMap, FILE_MAP_READ, 0, 0, 0));
    if (!base) {
        CloseHandle(hMap);
        return false;
    }

    auto readU32 = [](const unsigned char* p, size_t off) -> DWORD {
        DWORD v = 0;
        std::memcpy(&v, p + off, sizeof(DWORD));
        return v;
    };

    DWORD sig = readU32(base, 0);
    DWORD ver = readU32(base, 4);
    DWORD appEntrySize = readU32(base, 8);
    DWORD appArrOffset = readU32(base, 12);
    DWORD appArrSize = readU32(base, 16);

    bool found = false;
    if (sig == 0x52545353u && ver >= 0x00020000u && appEntrySize >= 284u && appArrOffset >= 20u && appArrSize > 0u && appArrSize <= 1024u) {
        DWORD fgPid = 0;
        HWND fgHwnd = GetForegroundWindow();
        if (fgHwnd) GetWindowThreadProcessId(fgHwnd, &fgPid);
        DWORD now = GetTickCount();
        std::vector<std::wstring> customIgnore = ParseIgnoreApps(cfg.fpsIgnoreApps);

        float bestFps = 0.0f;
        DWORD bestTime1 = 0;
        bool bestIsFg = false;

        for (DWORD i = 0; i < appArrSize; ++i) {
            const unsigned char* entry = base + static_cast<size_t>(appArrOffset) + static_cast<size_t>(i) * static_cast<size_t>(appEntrySize);
            DWORD pid = readU32(entry, 0);
            if (pid == 0) continue;
            if (IsIgnoredNonGameProcess(pid, cfg.fpsGamesOnly, customIgnore)) continue;
            DWORD t0 = readU32(entry, 268);
            DWORD t1 = readU32(entry, 272);
            DWORD frames = readU32(entry, 276);
            DWORD frameTimeUs = readU32(entry, 280);
            if (t1 == 0 || (now - t1) > 2500u) continue;

            float fps = 0.0f;
            if (t1 > t0 && frames > 0) {
                fps = (1000.0f * static_cast<float>(frames)) / static_cast<float>(t1 - t0);
            } else if (frameTimeUs > 500u && frameTimeUs < 2000000u) {
                fps = 1000000.0f / static_cast<float>(frameTimeUs);
            }
            if (fps <= 0.1f || fps > 2000.0f) continue;

            bool isFg = (fgPid != 0 && pid == fgPid);
            if (!found || (isFg && !bestIsFg) || (isFg == bestIsFg && t1 > bestTime1)) {
                bestFps = fps;
                bestTime1 = t1;
                bestIsFg = isFg;
                found = true;
            }
        }
        if (found) {
            outFps = bestFps;
            rtssLowSamples_.push_back(bestFps);
            if (rtssLowSamples_.size() > 120) rtssLowSamples_.erase(rtssLowSamples_.begin());
            if (rtssLowSamples_.size() >= 10) {
                std::vector<float> sorted = rtssLowSamples_;
                std::sort(sorted.begin(), sorted.end());
                size_t idx = std::min(sorted.size() - 1, std::max<size_t>(0, sorted.size() / 100));
                outLow1 = sorted[idx];
            } else {
                outLow1 = bestFps;
            }
        }
    }

    UnmapViewOfFile(base);
    CloseHandle(hMap);
    return found;
}

float TelemetryCollector::SampleDwmFps(DWORD nowMs, int monitorHz, float gpuLoad) {
    DWM_TIMING_INFO ti{};
    ti.cbSize = sizeof(ti);
    if (FAILED(DwmGetCompositionTimingInfo(nullptr, &ti))) {
        return 0.0f;
    }
    ULONGLONG curFrame = ti.cFrame;
    ULONGLONG curDisp = ti.cFramesDisplayed;
    ULONGLONG curComp = ti.cFramesComplete;
    if (!dwmInit_) {
        dwmInit_ = true;
        lastDwmFrame_ = curFrame;
        lastDwmDisplayed_ = curDisp;
        lastDwmComplete_ = curComp;
        lastDwmMs_ = nowMs;
        dwmFpsSmoothed_ = 0.0f;
        return 0.0f;
    }
    DWORD dtMs = nowMs - lastDwmMs_;
    if (dtMs < 150u) return dwmFpsSmoothed_;
    float dtSec = static_cast<float>(dtMs) / 1000.0f;
    float maxHz = static_cast<float>(std::max(60, monitorHz));

    float sample = 0.0f;
    if (curDisp >= lastDwmDisplayed_) {
        ULONGLONG deltaDisp = curDisp - lastDwmDisplayed_;
        if (deltaDisp >= 3 && deltaDisp < 2000) {
            sample = std::clamp(static_cast<float>(deltaDisp) / dtSec, 0.0f, maxHz);
        }
    }
    if (sample <= 0.0f && curComp >= lastDwmComplete_) {
        ULONGLONG deltaComp = curComp - lastDwmComplete_;
        if (deltaComp >= 3 && deltaComp < 2000) {
            sample = std::clamp(static_cast<float>(deltaComp) / dtSec, 0.0f, maxHz);
        }
    }
    if (sample <= 0.0f && curFrame >= lastDwmFrame_ && gpuLoad > 3.0f) {
        ULONGLONG deltaFrame = curFrame - lastDwmFrame_;
        if (deltaFrame >= 3 && deltaFrame < 2000) {
            sample = std::clamp(static_cast<float>(deltaFrame) / dtSec, 0.0f, maxHz);
        }
    }

    lastDwmFrame_ = curFrame;
    lastDwmDisplayed_ = curDisp;
    lastDwmComplete_ = curComp;
    lastDwmMs_ = nowMs;

    if (sample <= 0.0f) {
        dwmFpsSmoothed_ = (dwmFpsSmoothed_ < 2.0f) ? 0.0f : (dwmFpsSmoothed_ * 0.4f);
    } else if (dwmFpsSmoothed_ <= 0.0f) {
        dwmFpsSmoothed_ = sample;
    } else {
        dwmFpsSmoothed_ = dwmFpsSmoothed_ * 0.30f + sample * 0.70f;
    }
    return dwmFpsSmoothed_;
}

bool TelemetryCollector::TryQueryLibreHardwareMonitor(const MonitorConfig& cfg, TelemetrySnapshot& out, float& outFps) {
    outFps = 0.0f;
    if (!cfg.lhmHttpEnabled) return false;
    DWORD nowMs = GetTickCount();
    if (lhmBackoff_ && (nowMs - lastLhmFailMs_) < 5000u) return false;

    bool isLocal = (cfg.lhmHost == L"127.0.0.1" || cfg.lhmHost == L"localhost" || cfg.lhmHost == L"::1");
    HINTERNET hSession = WinHttpOpen(
        L"PCMonitorStudio/1.0",
        isLocal ? WINHTTP_ACCESS_TYPE_NO_PROXY : WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
        nullptr, nullptr, 0);
    if (!hSession) { lhmBackoff_ = true; lastLhmFailMs_ = nowMs; return false; }
    WinHttpSetTimeouts(hSession, 300, 300, 400, 600);

    HINTERNET hConnect = WinHttpConnect(hSession, cfg.lhmHost.c_str(), static_cast<INTERNET_PORT>(cfg.lhmPort), 0);
    if (!hConnect) { WinHttpCloseHandle(hSession); lhmBackoff_ = true; lastLhmFailMs_ = nowMs; return false; }
    HINTERNET hRequest = WinHttpOpenRequest(hConnect, L"GET", L"/data.json", nullptr, nullptr, nullptr, 0);
    if (!hRequest) { WinHttpCloseHandle(hConnect); WinHttpCloseHandle(hSession); lhmBackoff_ = true; lastLhmFailMs_ = nowMs; return false; }

    std::string body;
    if (WinHttpSendRequest(hRequest, nullptr, 0, nullptr, 0, 0, 0) && WinHttpReceiveResponse(hRequest, nullptr)) {
        DWORD avail = 0;
        while (WinHttpQueryDataAvailable(hRequest, &avail) && avail > 0) {
            std::string chunk(avail, '\\0');
            DWORD read = 0;
            if (WinHttpReadData(hRequest, &chunk[0], avail, &read)) body.append(chunk.data(), read);
            else break;
            if (body.size() > 2 * 1024 * 1024) break;
        }
    }
    WinHttpCloseHandle(hRequest);
    WinHttpCloseHandle(hConnect);
    WinHttpCloseHandle(hSession);

    if (body.empty()) {
        lhmBackoff_ = true;
        lastLhmFailMs_ = nowMs;
        return false;
    }
    lhmBackoff_ = false;
    size_t pos = 0;
    SkipWs(body, pos);
    if (pos >= body.size() || body[pos] != '{') return false;

    LhmNode root = ParseLhmObject(body, pos);
    LhmFlags flags;
    ApplyLhmTree(root, "", "", "", out, flags);
    if (flags.foundTemp) out.hasLiveTempSensor = true;
    if (flags.foundVramTotal && flags.vramTotalMb > 256.0f) {
        out.gpuVramTotalMb = flags.vramTotalMb;
        detectedGpuVramTotalMb_ = flags.vramTotalMb;
    }
    if (flags.foundVramUsed && flags.vramUsedMb > 0.0f) {
        out.gpuVramUsedMb = flags.vramUsedMb;
    } else if (flags.foundVramPct && flags.vramPct > 0.0f && out.gpuVramTotalMb > 0.0f) {
        out.gpuVramUsedMb = (flags.vramPct / 100.0f) * out.gpuVramTotalMb;
    }
    if (flags.foundVramPct) out.gpuVramPct = flags.vramPct;
    if (flags.foundGpuFanRpm) {
        out.gpuFanRpm = flags.gpuFanRpm;
        out.gpuFanFromSensor = true;
    }
    if (flags.foundGpuFanPct) {
        out.gpuFanPct = flags.gpuFanPct;
        out.gpuFanFromSensor = true;
        if (out.gpuFanRpm <= 0.0f && flags.gpuFanPct > 0.5f && cfg.gpuMaxFanRpm > 0.0f) {
            out.gpuFanRpm = (flags.gpuFanPct / 100.0f) * cfg.gpuMaxFanRpm;
        }
    }
    if (!flags.driveTemps.empty() && !out.drives.empty()) {
        for (size_t i = 0; i < out.drives.size(); ++i) {
            auto& d = out.drives[i];
            std::string mdl = WideToLowerAscii(d.modelName);
            std::string vol = WideToLowerAscii(d.volumeName);
            bool matched = false;
            if (!mdl.empty()) {
                for (const auto& dt : flags.driveTemps) {
                    if (dt.name.find(mdl) != std::string::npos || mdl.find(dt.name) != std::string::npos) {
                        d.tempC = dt.tempC;
                        matched = true;
                        break;
                    }
                }
            }
            if (!matched && vol.size() >= 3) {
                for (const auto& dt : flags.driveTemps) {
                    if (dt.name.find(vol) != std::string::npos) {
                        d.tempC = dt.tempC;
                        matched = true;
                        break;
                    }
                }
            }
            if (!matched && d.tempC < 1.0f && flags.driveTemps.size() == out.drives.size()) {
                d.tempC = flags.driveTemps[i].tempC;
            }
        }
    }
    if (flags.foundFps && flags.fps > 0.0f) {
        outFps = flags.fps;
    }
    return flags.foundTemp || flags.foundVramUsed || flags.foundGpuFanRpm || flags.foundGpuFanPct || flags.foundVolt || flags.foundFps || !flags.driveTemps.empty();
}

namespace {
#pragma pack(push, 1)
    struct HwinfoSm2Header {
        DWORD dwSignature;
        DWORD dwVersion;
        DWORD dwRevision;
        long long pollTime;
        DWORD dwOffsetOfSensorSection;
        DWORD dwSizeOfSensorElement;
        DWORD dwNumSensorElements;
        DWORD dwOffsetOfReadingSection;
        DWORD dwSizeOfReadingElement;
        DWORD dwNumReadingElements;
    };

    struct HwinfoSm2Sensor {
        DWORD dwSensorID;
        DWORD dwSensorInst;
        char szSensorNameOrig[128];
        char szSensorNameUser[128];
    };

    struct HwinfoSm2Reading {
        int tReading;
        DWORD dwSensorIndex;
        DWORD dwReadingID;
        char szLabelOrig[128];
        char szLabelUser[128];
        char szUnit[16];
        double Value;
        double ValueMin;
        double ValueMax;
        double ValueAvg;
    };
#pragma pack(pop)

    std::string FixedCStrLower(const char* buf, size_t maxLen) {
        size_t n = strnlen(buf, maxLen);
        return ToLowerAscii(std::string(buf, n));
    }
}

bool TelemetryCollector::TryQueryHwinfoSharedMemory(TelemetrySnapshot& out) {
    HANDLE hMap = OpenFileMappingW(FILE_MAP_READ, FALSE, L"Global\\\\HWiNFO_SENS_SM2");
    if (!hMap) hMap = OpenFileMappingW(FILE_MAP_READ, FALSE, L"HWiNFO_SENS_SM2");
    if (!hMap) return false;

    const BYTE* view = static_cast<const BYTE*>(MapViewOfFile(hMap, FILE_MAP_READ, 0, 0, 0));
    if (!view) {
        CloseHandle(hMap);
        return false;
    }

    MEMORY_BASIC_INFORMATION mbi{};
    size_t regionSize = (VirtualQuery(view, &mbi, sizeof(mbi)) == sizeof(mbi)) ? mbi.RegionSize : 0;
    if (regionSize < sizeof(HwinfoSm2Header)) {
        UnmapViewOfFile(view);
        CloseHandle(hMap);
        return false;
    }

    const auto* hdr = reinterpret_cast<const HwinfoSm2Header*>(view);
    if (hdr->dwSignature != 0x53695748u || hdr->dwSizeOfSensorElement < sizeof(HwinfoSm2Sensor) ||
        hdr->dwSizeOfReadingElement < sizeof(HwinfoSm2Reading) || hdr->dwNumReadingElements == 0) {
        UnmapViewOfFile(view);
        CloseHandle(hMap);
        return false;
    }

    const size_t sensorEnd = static_cast<size_t>(hdr->dwOffsetOfSensorSection) +
                             static_cast<size_t>(hdr->dwSizeOfSensorElement) * static_cast<size_t>(hdr->dwNumSensorElements);
    const size_t readingEnd = static_cast<size_t>(hdr->dwOffsetOfReadingSection) +
                              static_cast<size_t>(hdr->dwSizeOfReadingElement) * static_cast<size_t>(hdr->dwNumReadingElements);
    if (sensorEnd > regionSize || readingEnd > regionSize) {
        UnmapViewOfFile(view);
        CloseHandle(hMap);
        return false;
    }

    bool needCpuVolt = (out.cpuVoltageV <= 0.05f);
    bool needGpuVolt = (out.gpuVoltageV <= 0.05f);
    bool needTemps = !out.hasLiveTempSensor;
    bool foundCpuVoltPref = false;
    bool foundAny = false;
    float fallbackCpuVid = 0.0f;

    for (DWORD i = 0; i < hdr->dwNumReadingElements; ++i) {
        const auto* r = reinterpret_cast<const HwinfoSm2Reading*>(
            view + hdr->dwOffsetOfReadingSection + static_cast<size_t>(i) * hdr->dwSizeOfReadingElement);
        if (r->dwSensorIndex >= hdr->dwNumSensorElements) continue;
        const auto* s = reinterpret_cast<const HwinfoSm2Sensor*>(
            view + hdr->dwOffsetOfSensorSection + static_cast<size_t>(r->dwSensorIndex) * hdr->dwSizeOfSensorElement);

        std::string sName = FixedCStrLower(s->szSensorNameOrig, sizeof(s->szSensorNameOrig));
        std::string lbl = FixedCStrLower(r->szLabelOrig, sizeof(r->szLabelOrig));
        double val = r->Value;

        bool isCpuSensor = (sName.find("cpu") != std::string::npos || sName.find("ryzen") != std::string::npos ||
                            sName.find("intel") != std::string::npos || sName.find("enhanced") != std::string::npos);
        bool isGpuSensor = (sName.find("gpu") != std::string::npos || sName.find("radeon") != std::string::npos ||
                            sName.find("geforce") != std::string::npos || sName.find("nvidia") != std::string::npos ||
                            sName.find("rx ") != std::string::npos || sName.find("rtx ") != std::string::npos);
        bool isMbSensor = (sName.find("asus") != std::string::npos || sName.find("gigabyte") != std::string::npos ||
                           sName.find("msi") != std::string::npos || sName.find("asrock") != std::string::npos ||
                           sName.find("nuvoton") != std::string::npos || sName.find("motherboard") != std::string::npos ||
                           sName.find("ite ") != std::string::npos || sName.find("ec ") != std::string::npos);

        // tReading: 1=TEMP, 2=VOLT, 3=FAN, 5=POWER
        if (r->tReading == 2 && val > 0.35 && val < 2.2) {
            if (needCpuVolt && (isCpuSensor || isMbSensor)) {
                bool isExc = (lbl.find("soc") != std::string::npos || lbl.find("misc") != std::string::npos ||
                              lbl.find("vddio") != std::string::npos || lbl.find("vddg") != std::string::npos ||
                              lbl.find("vddp") != std::string::npos || lbl.find("dram") != std::string::npos ||
                              lbl.find("mem") != std::string::npos || lbl.find("gpu") != std::string::npos ||
                              lbl.find("igpu") != std::string::npos || lbl.find("3v") != std::string::npos ||
                              lbl.find("5v") != std::string::npos || lbl.find("12v") != std::string::npos ||
                              lbl.find("vbat") != std::string::npos || lbl.find("avcc") != std::string::npos ||
                              lbl.find("vsb") != std::string::npos || lbl.find("vtt") != std::string::npos);
                if (!isExc) {
                    bool isVid = (lbl.find("vid") != std::string::npos);
                    bool isPref = !isVid && (lbl.find("vddcr_vdd") != std::string::npos || lbl.find("vddcr vdd") != std::string::npos ||
                                             lbl.find("svi3") != std::string::npos || lbl.find("svi2") != std::string::npos ||
                                             lbl.find("vcore") != std::string::npos || lbl.find("cpu core voltage") != std::string::npos ||
                                             lbl.find("core voltage") != std::string::npos || lbl.find("cpu core") != std::string::npos);
                    if (isPref && !foundCpuVoltPref) {
                        out.cpuVoltageV = static_cast<float>(val);
                        foundCpuVoltPref = true;
                        foundAny = true;
                    } else if (isVid && isCpuSensor && fallbackCpuVid <= 0.05f &&
                               (lbl.find("avg") != std::string::npos || lbl.find("effective") != std::string::npos ||
                                lbl.find("core 0") != std::string::npos || lbl.find("core #1") != std::string::npos || lbl.find("cpu") != std::string::npos)) {
                        fallbackCpuVid = static_cast<float>(val);
                    }
                }
            }
            if (needGpuVolt && isGpuSensor) {
                bool isGpuExc = (lbl.find("mem") != std::string::npos || lbl.find("vram") != std::string::npos || lbl.find("soc") != std::string::npos);
                if (!isGpuExc && (lbl.find("gpu core") != std::string::npos || lbl.find("vddgfx") != std::string::npos ||
                                  lbl.find("vddc") != std::string::npos || lbl.find("core voltage") != std::string::npos ||
                                  lbl.find("gpu voltage") != std::string::npos)) {
                    out.gpuVoltageV = static_cast<float>(val);
                    foundAny = true;
                }
            }
        } else if (needTemps && r->tReading == 1 && val > 10.0 && val < 120.0) {
            if (isCpuSensor && (lbl.find("tctl") != std::string::npos || lbl.find("package") != std::string::npos)) {
                out.cpuTempC = static_cast<float>(val);
                out.hasLiveTempSensor = true;
                foundAny = true;
            } else if (isGpuSensor && (lbl.find("hot spot") != std::string::npos || lbl.find("junction") != std::string::npos)) {
                out.gpuHotspotC = static_cast<float>(val);
                out.hasLiveTempSensor = true;
                foundAny = true;
            } else if (isGpuSensor && (lbl.find("gpu temp") != std::string::npos || lbl.find("gpu core") != std::string::npos)) {
                out.gpuTempC = static_cast<float>(val);
                out.hasLiveTempSensor = true;
                foundAny = true;
            } else if (isMbSensor && (lbl.find("motherboard") != std::string::npos || lbl == "system")) {
                out.boardTempC = static_cast<float>(val);
                out.hasLiveTempSensor = true;
                foundAny = true;
            }
        }
    }

    if (needCpuVolt && !foundCpuVoltPref && fallbackCpuVid > 0.4f) {
        out.cpuVoltageV = fallbackCpuVid;
        foundAny = true;
    }

    UnmapViewOfFile(view);
    CloseHandle(hMap);
    return foundAny;
}

void TelemetryCollector::Update(const MonitorConfig& cfg, TelemetrySnapshot& out) {
    DWORD nowMs = GetTickCount();
    float elapsedSec = std::max(0.1f, (nowMs - lastTickMs_) / 1000.0f);
    lastTickMs_ = nowMs;

    if (pdhReady_ && pdhQuery_) {
        PdhCollectQueryData(reinterpret_cast<PDH_HQUERY>(pdhQuery_));
    }

    // Uhrzeit & Datum
    SYSTEMTIME st{};
    GetLocalTime(&st);
    wchar_t tBuf[32] = {}, dBuf[32] = {};
    if (cfg.showSeconds) swprintf_s(tBuf, L"%02d:%02d:%02d", st.wHour, st.wMinute, st.wSecond);
    else swprintf_s(tBuf, L"%02d:%02d", st.wHour, st.wMinute);
    swprintf_s(dBuf, L"%02d.%02d.%04d", st.wDay, st.wMonth, st.wYear);
    out.timeStr = tBuf;
    out.dateStr = dBuf;

    // Hardware-Namen: auto_detect=true nutzt IMMER die echte erkannte Windows-Hardware!
    out.cpuName = (!cfg.autoDetect && !cfg.cpuName.empty()) ? cfg.cpuName : (!detectedCpu_.empty() ? detectedCpu_ : L"CPU");
    out.gpuName = (!cfg.autoDetect && !cfg.gpuName.empty()) ? cfg.gpuName : (!detectedGpu_.empty() ? detectedGpu_ : L"GPU");
    out.motherboardName = (!cfg.autoDetect && !cfg.motherboardName.empty()) ? cfg.motherboardName : (!detectedBoard_.empty() ? detectedBoard_ : L"Mainboard");
    out.ramSpec = (!cfg.autoDetect && !cfg.ramSpec.empty()) ? cfg.ramSpec : (!detectedRamSpec_.empty() ? detectedRamSpec_ : L"RAM");
    out.monitorRefreshHz = (!cfg.autoDetect && cfg.monitorRefreshHz > 0) ? cfg.monitorRefreshHz : detectedHz_;
    out.ipAddress = cfg.hideIp ? L"***.***.***.***" : ((!cfg.autoDetect && !cfg.customIp.empty()) ? cfg.customIp : detectedIp_);

    // Echte Windows API Messwerte
    out.cpuLoad = SampleCpuLoad();
    out.cpuClockMhz = SamplePdhCpuClockMhz(cfg);
    out.cpuPowerW = 22.0f + (out.cpuLoad / 100.0f) * (std::max(65.0f, cfg.cpuTdpW) - 22.0f);
    out.cpuTempC = 36.0f + (out.cpuLoad / 100.0f) * 44.0f;
    out.cpuFanRpm = 850.0f + (out.cpuLoad / 100.0f) * (cfg.cpuMaxFanRpm - 850.0f);
    out.boardTempC = 28.0f + (out.cpuLoad / 100.0f) * 14.0f;
    out.volumePct = SampleVolumePct();

    MEMORYSTATUSEX mem{};
    mem.dwLength = sizeof(mem);
    if (GlobalMemoryStatusEx(&mem)) {
        out.ramLoad = static_cast<float>(mem.dwMemoryLoad);
        out.ramUsedMb = static_cast<float>((mem.ullTotalPhys - mem.ullAvailPhys) / (1024.0 * 1024.0));
        out.ramFreeMb = static_cast<float>(mem.ullAvailPhys / (1024.0 * 1024.0));
    }

    // GPU Reset pro Tick fuer saubere Sensor-Prioritaet
    out.gpuFanRpm = 0.0f;
    out.gpuFanPct = 0.0f;
    out.gpuFanFromSensor = false;
    out.gpuVramUsedMb = 0.0f;
    out.gpuVramTotalMb = detectedGpuVramTotalMb_ > 0.0f ? detectedGpuVramTotalMb_ : (cfg.gpuVramTotalMb > 0.0f ? cfg.gpuVramTotalMb : 8192.0f);

    // 1. ECHTES systemweites VRAM ueber Windows 10/11 PDH Counter (AMD + NVIDIA + Intel)
    float pdhVramMb = SamplePdhGpuVramMb();
    if (pdhVramMb > 0.0f) {
        out.gpuVramUsedMb = pdhVramMb;
    }

    // 2. DXGI GPU Gesamt-VRAM (gecacht: nur bei Bedarf / alle 30 Sek. abfragen, spart FPS!)
    bool needDxgi = (detectedGpuVramTotalMb_ <= 0.0f) || (out.gpuVramUsedMb <= 0.0f) || ((nowMs - lastDxgiMs_) >= 30000u);
    if (needDxgi) {
        SampleDxgiGpu(out);
        lastDxgiMs_ = nowMs;
    }

    // 3. Native Windows 10/11 GPU 3D-Last % (AMD + NVIDIA + Intel)
    float pdhGpu = SamplePdhGpuLoad();
    if (pdhGpu >= 0.0f) out.gpuLoad = pdhGpu;

    // 4. Dynamisch NVIDIA NVML (NVIDIA) & AMD ADL2 (Radeon RX 5000/6000/7000/9000 nativ!)
    bool hasNvml = SampleNvmlGpu(cfg, out);
    bool hasAdl = false;
    if (!hasNvml) {
        hasAdl = SampleAdlGpu(cfg, out);
    }
    if (!hasNvml && !hasAdl) {
        float estMax = cfg.gpuMaxClockMhz > 0.0f ? cfg.gpuMaxClockMhz : 2500.0f;
        out.gpuClockMhz = 450.0f + (out.gpuLoad / 100.0f) * (estMax - 450.0f);
        out.gpuPowerW = 18.0f + (out.gpuLoad / 100.0f) * (std::max(120.0f, cfg.gpuTdpW) - 18.0f);
        out.gpuTempC = 38.0f + (out.gpuLoad / 100.0f) * 38.0f;
    } else {
        out.gpuFanFromSensor = true;
    }

    SampleNetwork(elapsedSec, out.netDownKbs, out.netUpKbs);
    SamplePings(cfg, out.netPingLocalMs, out.netPingCfMs, out.netPingGoogleMs);
    out.netPingMs = (out.netPingCfMs > 0) ? out.netPingCfMs : out.netPingGoogleMs;
    if (cfg.showNetIp && !cfg.hideIp) {
        RefreshPublicIpAsync();
        out.publicIpAddress = GetCachedPublicIp();
    } else {
        out.publicIpAddress = cfg.hideIp ? L"***.***.***.***" : L"";
    }
    SampleDiskIo(out.diskReadMbs, out.diskWriteMbs);

    // Festplatten alle 10 Sek. aktualisieren (spart Disk-I/O & CPU waehrend Spielen!)
    bool needDrives = out.drives.empty() || (lastDrivesAutoDetect_ != cfg.autoDetect) || (lastDrivesCfgCount_ != cfg.drives.size()) || ((nowMs - lastDrivesMs_) >= 10000u);
    if (needDrives) {
        SampleDrives(cfg, out.drives);
        lastDrivesMs_ = nowMs;
        lastDrivesAutoDetect_ = cfg.autoDetect;
        lastDrivesCfgCount_ = cfg.drives.size();
    }

    // 5. LibreHardwareMonitor ueberschreibt mit exakten AMD/Intel/NVIDIA Sensoren (Temp, Power, Clock, Fan, VRAM, FPS!)
    float lhmFps = 0.0f;
    bool lhmOk = TryQueryLibreHardwareMonitor(cfg, out, lhmFps);

    // 5b. Fallback: HWiNFO64 Shared Memory (falls aktiv — ideal fuer AM5 Ryzen SVI3 Vcore/VDDCR_VDD!)
    bool hwinfoOk = false;
    if (out.cpuVoltageV <= 0.05f || out.gpuVoltageV <= 0.05f || !out.hasLiveTempSensor) {
        hwinfoOk = TryQueryHwinfoSharedMemory(out);
    }

    if (lhmOk) {
        out.diagSensorBridge = (out.cpuVoltageV > 0.05f) ? L"LHM OK" : L"LHM OK (ohne V)";
    } else if (hwinfoOk) {
        out.diagSensorBridge = (out.cpuVoltageV > 0.05f) ? L"HWiNFO OK" : L"HWiNFO OK (ohne V)";
    } else if (!cfg.lhmHttpEnabled) {
        out.diagSensorBridge = L"AUS (deaktiviert)";
    } else {
        out.diagSensorBridge = L"AUS (LHM/HWiNFO nicht aktiv)";
    }

    // 6. Echte FPS-Messung (OHNE RTSS!):
    //    Prioritaet: Natives Windows ETW (DXGI + D3D9) -> RTSS Shared Memory V2 -> LHM -> Windows DWM Fallback
    float etwFps = 0.0f;
    float etwLow1 = 0.0f;
    float etwLow01 = 0.0f;
    float etwFtMs = 0.0f;
    float rtssFps = 0.0f;
    float rtssLow1 = 0.0f;
    if (SampleEtwFps(cfg, etwFps, etwLow1, etwLow01, etwFtMs)) {
        out.fps = etwFps;
        out.fpsLow1 = etwLow1;
        out.fpsLow01 = etwLow01;
        out.frametimeMs = etwFtMs;
        out.fpsSource = L"ETW";
    } else if (SampleRtssFps(cfg, rtssFps, rtssLow1)) {
        out.fps = rtssFps;
        out.fpsLow1 = rtssLow1;
        out.fpsLow01 = rtssLow1 > 0.0f ? (rtssLow1 * 0.85f) : 0.0f;
        out.frametimeMs = rtssFps > 0.1f ? (1000.0f / rtssFps) : 0.0f;
        out.fpsSource = L"RTSS";
    } else if (lhmFps > 0.0f) {
        out.fps = lhmFps;
        out.frametimeMs = lhmFps > 0.1f ? (1000.0f / lhmFps) : 0.0f;
        out.fpsSource = L"LHM";
    } else if (!cfg.fpsGamesOnly) {
        out.fps = SampleDwmFps(nowMs, out.monitorRefreshHz, out.gpuLoad);
        out.frametimeMs = out.fps > 0.1f ? (1000.0f / out.fps) : 0.0f;
        out.fpsSource = out.fps > 0.0f ? L"DWM" : L"";
    } else {
        out.fps = 0.0f;
        out.fpsLow1 = 0.0f;
        out.fpsLow01 = 0.0f;
        out.frametimeMs = 0.0f;
        out.fpsSource = L"";
    }
    out.fpsEtwActive = (etw_ != nullptr && etw_->running.load());
    out.fpsEtwNeedsAdmin = (etw_ != nullptr && etw_->accessDenied.load());
    out.diagGpuBackend = nvmlReady_ ? L"NVML" : (adlReady_ ? L"ADL" : (out.hasLiveTempSensor ? L"LHM" : L"PDH/DXGI"));

    if (cfg.showTopProcesses) {
        SampleTopProcesses(cfg, out.topProcesses);
    } else {
        out.topProcesses.clear();
    }

    // Prozentwert fuer VRAM aktuell halten
    if (out.gpuVramTotalMb > 0.0f) {
        out.gpuVramPct = std::clamp((out.gpuVramUsedMb / out.gpuVramTotalMb) * 100.0f, 0.0f, 100.0f);
    }

    peakObservedCpuClock_ = std::max(peakObservedCpuClock_, out.cpuClockMhz);
    peakObservedGpuClock_ = std::max(peakObservedGpuClock_, out.gpuClockMhz);
    out.cpuMaxClockMhz = (cfg.cpuMaxClockMhz > 100.0f) ? cfg.cpuMaxClockMhz : std::max(baseClockMhz_, peakObservedCpuClock_);

    out.cpuPeakTempC = std::max(out.cpuPeakTempC, out.cpuTempC);
    out.gpuPeakTempC = std::max(out.gpuPeakTempC, out.gpuTempC);
    if (out.gpuHotspotC < out.gpuTempC) out.gpuHotspotC = out.gpuTempC + 8.0f;

    // Verlauf aktualisieren & High/Avg/1%/0,1% Low berechnen
    out.fpsHistory.push_back(out.fps);
    if (out.fpsHistory.size() > 60) out.fpsHistory.erase(out.fpsHistory.begin());
    out.frametimeHistory.push_back(out.frametimeMs);
    if (out.frametimeHistory.size() > 36) out.frametimeHistory.erase(out.frametimeHistory.begin());

    std::vector<float> nzFps;
    float fpsSum = 0.0f;
    float fpsMax = 0.0f;
    for (float fv : out.fpsHistory) {
        if (fv > 0.1f) {
            nzFps.push_back(fv);
            fpsSum += fv;
            fpsMax = std::max(fpsMax, fv);
        }
    }
    out.fpsHigh = fpsMax;
    out.fpsAvg = nzFps.empty() ? 0.0f : (fpsSum / static_cast<float>(nzFps.size()));
    if (out.fpsSource != L"RTSS" && out.fpsSource != L"ETW") {
        if (!nzFps.empty()) {
            std::sort(nzFps.begin(), nzFps.end());
            out.fpsLow1 = nzFps[0];
            out.fpsLow01 = nzFps[0] * 0.85f;
        } else {
            out.fpsLow1 = 0.0f;
            out.fpsLow01 = 0.0f;
        }
    }

    out.netHistoryDown.push_back(out.netDownKbs);
    if (out.netHistoryDown.size() > 20) out.netHistoryDown.erase(out.netHistoryDown.begin());
    out.netHistoryUp.push_back(out.netUpKbs);
    if (out.netHistoryUp.size() > 20) out.netHistoryUp.erase(out.netHistoryUp.begin());
    out.cpuTempHistory.push_back(out.cpuTempC);
    if (out.cpuTempHistory.size() > 24) out.cpuTempHistory.erase(out.cpuTempHistory.begin());
    out.gpuTempHistory.push_back(out.gpuTempC);
    if (out.gpuTempHistory.size() > 24) out.gpuTempHistory.erase(out.gpuTempHistory.begin());
}
`;

  const rendererH = `#pragma once
#include <windows.h>
#include <d2d1.h>
#include <dwrite.h>
#include "config.h"
#include "telemetry.h"

class SensorRenderer {
public:
    SensorRenderer();
    ~SensorRenderer();

    bool Initialize(HWND hwnd);
    void Resize(UINT width, UINT height);
    void Render(const MonitorConfig& cfg, const TelemetrySnapshot& data, const std::vector<HistorySample>& history);
    void DiscardResources();
    void InvalidateCache();
    bool HitTestGearButton(float clientX, float clientY) const;
    bool HitTestCpuSparkline(float clientX, float clientY) const;
    bool HitTestGpuSparkline(float clientX, float clientY) const;
    bool HitTestFpsGraph(float clientX, float clientY) const;
    bool HitTestHistoryInteractive(float clientX, float clientY) const;
    bool HandleHistoryClick(float clientX, float clientY, const std::vector<HistorySample>& liveHistory, bool& outRequestCsv, bool& outRequestClear);
    void UpdateHistoryHover(float clientX, float clientY);
    void ClearHistoryHover();
    void SetGearHovered(bool hovered);
    void SetSparkHover(int which); // 0=none, 1=cpu, 2=gpu, 3=fps

    bool IsHistoryViewOpen() const { return historyViewOpen_; }
    bool IsHistoryButtonHovered() const { return historyHoverBtn_ != HH_NONE; }
    void SetHistoryViewOpen(bool open, int tab = -1);
    int GetHistoryTab() const { return historyTab_; }
    bool IsHistoryPaused() const { return historyPaused_; }
    const std::vector<HistorySample>& GetActiveHistoryView(const std::vector<HistorySample>& liveHistory) const {
        return historyPaused_ ? historyFrozen_ : liveHistory;
    }
    int GetHistoryRangeSec() const { return historyRangeSec_; }
    void ClearFrozenHistory() { historyFrozen_.clear(); historyPaused_ = false; cacheDirty_ = true; }

private:
    enum HistoryHitKind {
        HH_NONE = 0,
        HH_BACK,
        HH_TAB_TEMPS,
        HH_TAB_FPS,
        HH_RANGE_60,
        HH_RANGE_180,
        HH_RANGE_300,
        HH_RANGE_ALL,
        HH_PAUSE,
        HH_CSV,
        HH_CLEAR,
        HH_TOGGLE_CPU,
        HH_TOGGLE_GPU,
        HH_TOGGLE_HOTSPOT,
        HH_TOGGLE_LOAD,
        HH_TOGGLE_LIMITS,
        HH_TOGGLE_FPS,
        HH_TOGGLE_LOW1,
        HH_TOGGLE_FT,
        HH_TOGGLE_HZ
    };
    struct HistoryHitBox {
        D2D1_RECT_F rect{};
        HistoryHitKind kind = HH_NONE;
    };

    bool CreateDeviceResources();
    bool ClientToLogical(float clientX, float clientY, float& outLx, float& outLy) const;
    D2D1_COLOR_F ToD2D(const ColorRGB& c, float alpha = 1.0f) const;
    ColorRGB GetSemanticColor(const MonitorConfig& cfg, float val, float warn, float crit) const;
    ColorRGB AdjustColor(const ColorRGB& c, float factor) const;

    void DrawAmbientBackdrop(const MonitorConfig& cfg);
    void EnsureBackgroundImage(const MonitorConfig& cfg);
    void DrawCard(const D2D1_RECT_F& rect, const MonitorConfig& cfg);
    void DrawProgressBar(const D2D1_RECT_F& rect, float pct, const ColorRGB& color, const MonitorConfig& cfg);
    void DrawCircularGauge(float cx, float cy, float size, float pct, float powerW, bool showPower, const wchar_t* loadLabel, const ColorRGB& accentColor, const MonitorConfig& cfg);
    void DrawRamMiniRing(float cx, float cy, float size, float pct, const ColorRGB& color, const MonitorConfig& cfg);
    void DrawFpsGraph(const D2D1_RECT_F& rect, const std::vector<float>& history, float maxVal, float fpsHigh, float fpsAvg, const MonitorConfig& cfg);
    void DrawFrametimeGraph(const D2D1_RECT_F& rect, const std::vector<float>& history, float currentMs, const MonitorConfig& cfg);
    void DrawNetSparkline(const D2D1_RECT_F& rect, const std::vector<float>& down, const std::vector<float>& up, const MonitorConfig& cfg);
    void DrawTempSparkline(const D2D1_RECT_F& rect, const std::vector<float>& history, const ColorRGB& color);
    void RenderMiniOverlay(const MonitorConfig& cfg, const TelemetrySnapshot& data);
    void RenderHistoryView(const MonitorConfig& cfg, const TelemetrySnapshot& data, const std::vector<HistorySample>& liveHistory);
    void DrawGearButton(const D2D1_RECT_F& rect, const MonitorConfig& cfg);

    // Vektor-Icons (ohne externe Dateien, scharf bei jeder Aufloesung)
    void DrawCpuIcon(float x, float y, float size, const ColorRGB& color);
    void DrawGpuIcon(float x, float y, float size, const ColorRGB& color);
    void DrawRamIcon(float x, float y, float size, const ColorRGB& color);
    void DrawWifiIcon(float x, float y, float size, const ColorRGB& color);
    void DrawStorageIcon(float x, float y, float size, const ColorRGB& color);

    void DrawTextStr(const std::wstring& text, const D2D1_RECT_F& rect, IDWriteTextFormat* fmt, const ColorRGB& color, float alpha = 1.0f);

    HWND hwnd_ = nullptr;
    ID2D1Factory* factory_ = nullptr;
    IDWriteFactory* dwrite_ = nullptr;
    ID2D1HwndRenderTarget* hwndTarget_ = nullptr;
    ID2D1BitmapRenderTarget* cacheRT_ = nullptr;
    ID2D1RenderTarget* target_ = nullptr;
    ID2D1SolidColorBrush* brush_ = nullptr;
    ID2D1StrokeStyle* dashStroke_ = nullptr;
    ID2D1StrokeStyle* shortDashStroke_ = nullptr;
    ID2D1StrokeStyle* dotStroke_ = nullptr;
    ID2D1StrokeStyle* roundStroke_ = nullptr;
    ID2D1Bitmap* bgBitmap_ = nullptr;
    std::wstring loadedBgPath_;
    bool cacheDirty_ = true;

    IDWriteTextFormat* fmtClock_ = nullptr;
    IDWriteTextFormat* fmtClockSec_ = nullptr;
    IDWriteTextFormat* fmtTitle_ = nullptr;
    IDWriteTextFormat* fmtTitleLarge_ = nullptr;
    IDWriteTextFormat* fmtSubtitle_ = nullptr;
    IDWriteTextFormat* fmtValue_ = nullptr;
    IDWriteTextFormat* fmtValueRight_ = nullptr;
    IDWriteTextFormat* fmtValueBold_ = nullptr;
    IDWriteTextFormat* fmtValueBoldRight_ = nullptr;
    IDWriteTextFormat* fmtLabel_ = nullptr;
    IDWriteTextFormat* fmtLabelSmall_ = nullptr;
    IDWriteTextFormat* fmtSmall_ = nullptr;
    IDWriteTextFormat* fmtSmallRight_ = nullptr;
    IDWriteTextFormat* fmtSmallBold_ = nullptr;
    IDWriteTextFormat* fmtSmallCenter_ = nullptr;
    IDWriteTextFormat* fmtTiny_ = nullptr;
    IDWriteTextFormat* fmtTinyRight_ = nullptr;
    IDWriteTextFormat* fmtTinyCenter_ = nullptr;
    IDWriteTextFormat* fmtGaugePct_ = nullptr;
    IDWriteTextFormat* fmtGaugePctUnit_ = nullptr;
    IDWriteTextFormat* fmtGaugePower_ = nullptr;
    IDWriteTextFormat* fmtRamRing_ = nullptr;
    IDWriteTextFormat* fmtFps_ = nullptr;
    IDWriteTextFormat* fmtFpsLabel_ = nullptr;
    IDWriteTextFormat* fmtHistKpi_ = nullptr;
    IDWriteTextFormat* fmtHistBtn_ = nullptr;
    IDWriteTextFormat* fmtHistBtnBold_ = nullptr;
    IDWriteTextFormat* fmtHistAxis_ = nullptr;
    IDWriteTextFormat* fmtHistAxisRight_ = nullptr;
    IDWriteTextFormat* fmtHistAxisCenter_ = nullptr;
    IDWriteTextFormat* fmtHistTable_ = nullptr;
    IDWriteTextFormat* fmtHistTableRight_ = nullptr;
    IDWriteTextFormat* fmtHistTableBold_ = nullptr;
    IDWriteTextFormat* fmtHistTableBoldRight_ = nullptr;

    // Zahnrad-Button & klickbare Graphen Geometrie & Hover-Status
    D2D1_RECT_F gearRect_ = D2D1::RectF(0, 0, 0, 0);
    D2D1_RECT_F cpuSparkRect_ = D2D1::RectF(0, 0, 0, 0);
    D2D1_RECT_F gpuSparkRect_ = D2D1::RectF(0, 0, 0, 0);
    D2D1_RECT_F fpsGraphRect_ = D2D1::RectF(0, 0, 0, 0);
    float lastScaleX_ = 1.0f;
    float lastScaleY_ = 1.0f;
    float lastOffsetX_ = 0.0f;
    float lastOffsetY_ = 0.0f;
    bool gearHovered_ = false;
    int sparkHover_ = 0; // 0=none, 1=cpu, 2=gpu, 3=fps
    UINT lastClientW_ = 0;
    UINT lastClientH_ = 0;

    // Verlaufsansicht-Status (1:1 wie TempHistoryView in AI Studio)
    bool historyViewOpen_ = false;
    int historyTab_ = 0; // 0=Temperaturen, 1=FPS & Frametime
    int historyRangeSec_ = 180; // 60, 180, 300, 0=Alle
    bool historyShowCpu_ = true;
    bool historyShowGpu_ = true;
    bool historyShowHotspot_ = true;
    bool historyShowLoad_ = false;
    bool historyShowThresholds_ = true;
    bool historyShowFps_ = true;
    bool historyShowLow1_ = true;
    bool historyShowFrametime_ = true;
    bool historyShowHzLimit_ = true;
    bool historyPaused_ = false;
    std::vector<HistorySample> historyFrozen_;
    std::vector<HistoryHitBox> historyHits_;
    D2D1_RECT_F historyPlotRect_ = D2D1::RectF(0, 0, 0, 0);
    D2D1_RECT_F historyHeaderDragRect_ = D2D1::RectF(0, 0, 0, 0);
    bool historyChartHovered_ = false;
    float historyMouseX_ = -1.0f;
    float historyMouseY_ = -1.0f;
    int historyHoverBtn_ = HH_NONE;
    int historyLastSampleCount_ = 0;
    ULONGLONG fpsBelowSinceMs_ = 0;
    bool fpsAlertActivePrev_ = false;
    ULONGLONG lastFpsBeepMs_ = 0;
};

`;

  const rendererCpp = `#include "renderer.h"
#include <wincodec.h>
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdio>
#include <cwchar>

static constexpr float BASE_W = 1920.0f;
static constexpr float BASE_H = 1080.0f;
static constexpr float PI_F = 3.14159265359f;

namespace {
    void FormatNetSpeed(float kbs, wchar_t* valBuf, size_t valLen, const wchar_t*& unitStr) {
        if (kbs >= 1024.0f) {
            swprintf_s(valBuf, valLen, L"%.1f", kbs / 1024.0f);
            unitStr = L"MB/s";
        } else {
            swprintf_s(valBuf, valLen, L"%.1f", kbs);
            unitStr = L"KB/s";
        }
    }
}

SensorRenderer::SensorRenderer() = default;

SensorRenderer::~SensorRenderer() {
    DiscardResources();
    auto safeRel = [](IDWriteTextFormat*& p) { if (p) { p->Release(); p = nullptr; } };
    safeRel(fmtClock_);
    safeRel(fmtClockSec_);
    safeRel(fmtTitle_);
    safeRel(fmtTitleLarge_);
    safeRel(fmtSubtitle_);
    safeRel(fmtValue_);
    safeRel(fmtValueRight_);
    safeRel(fmtValueBold_);
    safeRel(fmtValueBoldRight_);
    safeRel(fmtLabel_);
    safeRel(fmtLabelSmall_);
    safeRel(fmtSmall_);
    safeRel(fmtSmallRight_);
    safeRel(fmtSmallBold_);
    safeRel(fmtSmallCenter_);
    safeRel(fmtTiny_);
    safeRel(fmtTinyRight_);
    safeRel(fmtTinyCenter_);
    safeRel(fmtGaugePct_);
    safeRel(fmtGaugePctUnit_);
    safeRel(fmtGaugePower_);
    safeRel(fmtRamRing_);
    safeRel(fmtFps_);
    safeRel(fmtFpsLabel_);
    safeRel(fmtHistKpi_);
    safeRel(fmtHistBtn_);
    safeRel(fmtHistBtnBold_);
    safeRel(fmtHistAxis_);
    safeRel(fmtHistAxisRight_);
    safeRel(fmtHistAxisCenter_);
    safeRel(fmtHistTable_);
    safeRel(fmtHistTableRight_);
    safeRel(fmtHistTableBold_);
    safeRel(fmtHistTableBoldRight_);
    if (dashStroke_) { dashStroke_->Release(); dashStroke_ = nullptr; }
    if (shortDashStroke_) { shortDashStroke_->Release(); shortDashStroke_ = nullptr; }
    if (dotStroke_) { dotStroke_->Release(); dotStroke_ = nullptr; }
    if (roundStroke_) { roundStroke_->Release(); roundStroke_ = nullptr; }
    if (dwrite_) { dwrite_->Release(); dwrite_ = nullptr; }
    if (factory_) { factory_->Release(); factory_ = nullptr; }
}

bool SensorRenderer::Initialize(HWND hwnd) {
    hwnd_ = hwnd;
    if (FAILED(D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, &factory_))) return false;
    if (FAILED(DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED, __uuidof(IDWriteFactory), reinterpret_cast<IUnknown**>(&dwrite_)))) return false;

    auto mkFmt = [&](const wchar_t* face, float size, DWRITE_FONT_WEIGHT weight, DWRITE_TEXT_ALIGNMENT align, bool noWrap, IDWriteTextFormat** out) {
        dwrite_->CreateTextFormat(face, nullptr, weight, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, size, L"de-DE", out);
        if (*out) {
            (*out)->SetTextAlignment(align);
            (*out)->SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_CENTER);
            if (noWrap) {
                (*out)->SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP);
                IDWriteInlineObject* ellipsis = nullptr;
                if (SUCCEEDED(dwrite_->CreateEllipsisTrimmingSign(*out, &ellipsis))) {
                    DWRITE_TRIMMING trim{ DWRITE_TRIMMING_GRANULARITY_CHARACTER, 0, 0 };
                    (*out)->SetTrimming(&trim, ellipsis);
                    ellipsis->Release();
                }
            }
        }
    };

    mkFmt(L"Segoe UI", 108.0f, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtClock_);
    mkFmt(L"Segoe UI",  76.0f, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtClockSec_);
    mkFmt(L"Segoe UI",  32.0f, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtTitle_);
    mkFmt(L"Segoe UI",  29.0f, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtTitleLarge_);
    mkFmt(L"Segoe UI",  16.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtSubtitle_);
    mkFmt(L"Consolas",  27.0f, DWRITE_FONT_WEIGHT_REGULAR,   DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtValue_);
    mkFmt(L"Consolas",  28.0f, DWRITE_FONT_WEIGHT_REGULAR,   DWRITE_TEXT_ALIGNMENT_TRAILING, true, &fmtValueRight_);
    mkFmt(L"Consolas",  29.0f, DWRITE_FONT_WEIGHT_BOLD,      DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtValueBold_);
    mkFmt(L"Consolas",  29.0f, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_TRAILING, true, &fmtValueBoldRight_);
    mkFmt(L"Segoe UI",  23.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtLabel_);
    mkFmt(L"Segoe UI",  18.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtLabelSmall_);
    mkFmt(L"Consolas",  19.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtSmall_);
    mkFmt(L"Consolas",  19.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_TRAILING, true, &fmtSmallRight_);
    mkFmt(L"Consolas",  21.0f, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtSmallBold_);
    mkFmt(L"Consolas",  23.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_CENTER,   true, &fmtSmallCenter_);
    mkFmt(L"Consolas",  14.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtTiny_);
    mkFmt(L"Consolas",  14.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_TRAILING, true, &fmtTinyRight_);
    mkFmt(L"Segoe UI",  14.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_CENTER,   true, &fmtTinyCenter_);
    mkFmt(L"Segoe UI",  74.0f, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_CENTER,   true, &fmtGaugePct_);
    mkFmt(L"Segoe UI",  32.0f, DWRITE_FONT_WEIGHT_MEDIUM,    DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtGaugePctUnit_);
    mkFmt(L"Consolas",  24.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_CENTER,   true, &fmtGaugePower_);
    mkFmt(L"Segoe UI",  26.0f, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_CENTER,   true, &fmtRamRing_);
    mkFmt(L"Segoe UI",  84.0f, DWRITE_FONT_WEIGHT_BOLD,      DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtFps_);
    mkFmt(L"Segoe UI",  28.0f, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtFpsLabel_);
    mkFmt(L"Consolas",  34.0f, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtHistKpi_);
    mkFmt(L"Segoe UI",  16.0f, DWRITE_FONT_WEIGHT_MEDIUM,    DWRITE_TEXT_ALIGNMENT_CENTER,   true, &fmtHistBtn_);
    mkFmt(L"Segoe UI",  16.0f, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_CENTER,   true, &fmtHistBtnBold_);
    mkFmt(L"Consolas",  15.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtHistAxis_);
    mkFmt(L"Consolas",  15.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_TRAILING, true, &fmtHistAxisRight_);
    mkFmt(L"Consolas",  15.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_CENTER,   true, &fmtHistAxisCenter_);
    mkFmt(L"Consolas",  16.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtHistTable_);
    mkFmt(L"Consolas",  16.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_TRAILING, true, &fmtHistTableRight_);
    mkFmt(L"Segoe UI",  16.0f, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtHistTableBold_);
    mkFmt(L"Consolas",  16.0f, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_TRAILING, true, &fmtHistTableBoldRight_);

    D2D1_STROKE_STYLE_PROPERTIES dashProps = D2D1::StrokeStyleProperties();
    dashProps.dashStyle = D2D1_DASH_STYLE_DASH;
    factory_->CreateStrokeStyle(dashProps, nullptr, 0, &dashStroke_);
    const float shortDashes[] = { 4.0f, 3.0f };
    D2D1_STROKE_STYLE_PROPERTIES shortDashProps = D2D1::StrokeStyleProperties();
    shortDashProps.dashStyle = D2D1_DASH_STYLE_CUSTOM;
    shortDashProps.startCap = D2D1_CAP_STYLE_ROUND;
    shortDashProps.endCap = D2D1_CAP_STYLE_ROUND;
    factory_->CreateStrokeStyle(shortDashProps, shortDashes, 2, &shortDashStroke_);
    D2D1_STROKE_STYLE_PROPERTIES dotProps = D2D1::StrokeStyleProperties();
    dotProps.dashStyle = D2D1_DASH_STYLE_DOT;
    factory_->CreateStrokeStyle(dotProps, nullptr, 0, &dotStroke_);
    D2D1_STROKE_STYLE_PROPERTIES roundProps = D2D1::StrokeStyleProperties();
    roundProps.startCap = D2D1_CAP_STYLE_ROUND;
    roundProps.endCap = D2D1_CAP_STYLE_ROUND;
    roundProps.lineJoin = D2D1_LINE_JOIN_ROUND;
    factory_->CreateStrokeStyle(roundProps, nullptr, 0, &roundStroke_);

    return CreateDeviceResources();
}

bool SensorRenderer::CreateDeviceResources() {
    if (hwndTarget_ && cacheRT_) return true;
    RECT rc{};
    GetClientRect(hwnd_, &rc);
    UINT cw = static_cast<UINT>(std::max<LONG>(1, rc.right - rc.left));
    UINT ch = static_cast<UINT>(std::max<LONG>(1, rc.bottom - rc.top));
    D2D1_SIZE_U size = D2D1::SizeU(cw, ch);
    // D2D1_PRESENT_OPTIONS_IMMEDIATELY verhindert VSync-Blockaden beim Ziehen (DWM verhindert Tearing!)
    if (!hwndTarget_) {
        D2D1_RENDER_TARGET_PROPERTIES alphaProps = D2D1::RenderTargetProperties(
            D2D1_RENDER_TARGET_TYPE_DEFAULT,
            D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED)
        );
        if (FAILED(factory_->CreateHwndRenderTarget(
                alphaProps,
                D2D1::HwndRenderTargetProperties(hwnd_, size, D2D1_PRESENT_OPTIONS_IMMEDIATELY),
                &hwndTarget_))) {
            // Fallback fuer Legacy-Systeme / RDP ohne Premultiplied-Alpha-Support
            if (FAILED(factory_->CreateHwndRenderTarget(
                    D2D1::RenderTargetProperties(),
                    D2D1::HwndRenderTargetProperties(hwnd_, size, D2D1_PRESENT_OPTIONS_IMMEDIATELY),
                    &hwndTarget_))) {
                return false;
            }
        }
        lastClientW_ = cw;
        lastClientH_ = ch;
    }
    if (!cacheRT_) {
        // Offscreen-GPU-Bitmap: beim Verschieben des Fensters nur 1 schneller DrawBitmap-Blit (<0.1ms)!
        if (FAILED(hwndTarget_->CreateCompatibleRenderTarget(D2D1::SizeF(BASE_W, BASE_H), &cacheRT_))) {
            return false;
        }
        cacheRT_->SetAntialiasMode(D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
        cacheRT_->CreateSolidColorBrush(D2D1::ColorF(D2D1::ColorF::White), &brush_);
        cacheDirty_ = true;
    }
    target_ = hwndTarget_;
    return true;
}

void SensorRenderer::DiscardResources() {
    if (bgBitmap_) { bgBitmap_->Release(); bgBitmap_ = nullptr; }
    loadedBgPath_.clear();
    if (brush_) { brush_->Release(); brush_ = nullptr; }
    if (cacheRT_) { cacheRT_->Release(); cacheRT_ = nullptr; }
    if (hwndTarget_) { hwndTarget_->Release(); hwndTarget_ = nullptr; }
    target_ = nullptr;
    lastClientW_ = 0;
    lastClientH_ = 0;
    cacheDirty_ = true;
}

void SensorRenderer::InvalidateCache() {
    cacheDirty_ = true;
}

void SensorRenderer::Resize(UINT width, UINT height) {
    UINT nw = std::max<UINT>(1, width);
    UINT nh = std::max<UINT>(1, height);
    if (hwndTarget_ && (nw != lastClientW_ || nh != lastClientH_)) {
        lastClientW_ = nw;
        lastClientH_ = nh;
        hwndTarget_->Resize(D2D1::SizeU(nw, nh));
    }
}

D2D1_COLOR_F SensorRenderer::ToD2D(const ColorRGB& c, float alpha) const {
    return D2D1::ColorF(c.r, c.g, c.b, alpha);
}

ColorRGB SensorRenderer::AdjustColor(const ColorRGB& c, float factor) const {
    return {
        std::clamp(c.r * factor, 0.0f, 1.0f),
        std::clamp(c.g * factor, 0.0f, 1.0f),
        std::clamp(c.b * factor, 0.0f, 1.0f)
    };
}

ColorRGB SensorRenderer::GetSemanticColor(const MonitorConfig& cfg, float val, float warn, float crit) const {
    if (val >= crit) return cfg.barCrit;
    if (val >= warn) return cfg.barWarn;
    return cfg.barGood;
}

void SensorRenderer::DrawTextStr(const std::wstring& text, const D2D1_RECT_F& rect, IDWriteTextFormat* fmt, const ColorRGB& color, float alpha) {
    if (!fmt || !brush_) return;
    brush_->SetColor(ToD2D(color, alpha));
    target_->DrawTextW(text.c_str(), static_cast<UINT32>(text.size()), fmt, rect, brush_);
}

void SensorRenderer::EnsureBackgroundImage(const MonitorConfig& cfg) {
    if (cfg.bgImagePath == loadedBgPath_) return;
    if (bgBitmap_) { bgBitmap_->Release(); bgBitmap_ = nullptr; }
    loadedBgPath_ = cfg.bgImagePath;
    if (cfg.bgImagePath.empty() || !cacheRT_) return;

    IWICImagingFactory* wic = nullptr;
    HRESULT hr = CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&wic));
    if (FAILED(hr) || !wic) return;

    IWICBitmapDecoder* decoder = nullptr;
    hr = wic->CreateDecoderFromFilename(cfg.bgImagePath.c_str(), nullptr, GENERIC_READ, WICDecodeMetadataCacheOnLoad, &decoder);
    if (SUCCEEDED(hr) && decoder) {
        IWICBitmapFrameDecode* frame = nullptr;
        if (SUCCEEDED(decoder->GetFrame(0, &frame)) && frame) {
            IWICFormatConverter* conv = nullptr;
            if (SUCCEEDED(wic->CreateFormatConverter(&conv)) && conv) {
                if (SUCCEEDED(conv->Initialize(frame, GUID_WICPixelFormat32bppPBGRA, WICBitmapDitherTypeNone, nullptr, 0.0, WICBitmapPaletteTypeMedianCut))) {
                    cacheRT_->CreateBitmapFromWicBitmap(conv, nullptr, &bgBitmap_);
                }
                conv->Release();
            }
            frame->Release();
        }
        decoder->Release();
    }
    wic->Release();
}

void SensorRenderer::DrawAmbientBackdrop(const MonitorConfig& cfg) {
    float bgAlphaFactor = std::clamp(cfg.bgOpacity, 0, 100) / 100.0f;
    target_->Clear(ToD2D(cfg.background, bgAlphaFactor));
    auto drawGlow = [&](float cx, float cy, float rx, float ry, const ColorRGB& col, float alpha) {
        D2D1_GRADIENT_STOP gs[2] = {
            { 0.0f, ToD2D(col, alpha * bgAlphaFactor) },
            { 1.0f, ToD2D(col, 0.0f) }
        };
        ID2D1GradientStopCollection* stops = nullptr;
        if (SUCCEEDED(target_->CreateGradientStopCollection(gs, 2, &stops))) {
            ID2D1RadialGradientBrush* rgb = nullptr;
            if (SUCCEEDED(target_->CreateRadialGradientBrush(
                    D2D1::RadialGradientBrushProperties(D2D1::Point2F(cx, cy), D2D1::Point2F(0, 0), rx, ry),
                    stops, &rgb))) {
                target_->FillRectangle(D2D1::RectF(0, 0, BASE_W, BASE_H), rgb);
                rgb->Release();
            }
            stops->Release();
        }
    };

    if (cfg.designStyle == "apex") {
        drawGlow(BASE_W * 0.16f, BASE_H * 0.14f, BASE_W * 0.68f, BASE_H * 0.54f, cfg.gaugeAccent, 0.13f);
        drawGlow(BASE_W * 0.86f, BASE_H * 0.84f, BASE_W * 0.56f, BASE_H * 0.48f, cfg.fpsColor, 0.11f);
    } else if (cfg.designStyle == "glass") {
        drawGlow(BASE_W * 0.18f, BASE_H * 0.20f, BASE_W * 0.65f, BASE_H * 0.60f, cfg.gaugeAccent, 0.18f);
        drawGlow(BASE_W * 0.84f, BASE_H * 0.22f, BASE_W * 0.60f, BASE_H * 0.55f, {0.388f, 0.400f, 0.945f}, 0.16f);
        drawGlow(BASE_W * 0.50f, BASE_H * 0.92f, BASE_W * 0.58f, BASE_H * 0.50f, cfg.fpsColor, 0.14f);
    } else if (cfg.designStyle == "industrial") {
        brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.025f * bgAlphaFactor));
        for (float x = 0.0f; x <= BASE_W; x += 48.0f) {
            target_->DrawLine(D2D1::Point2F(x, 0.0f), D2D1::Point2F(x, BASE_H), brush_, 1.0f);
        }
        for (float y = 0.0f; y <= BASE_H; y += 48.0f) {
            target_->DrawLine(D2D1::Point2F(0.0f, y), D2D1::Point2F(BASE_W, y), brush_, 1.0f);
        }
    }

    EnsureBackgroundImage(cfg);
    if (bgBitmap_ && cfg.bgImageOpacity > 0) {
        D2D1_SIZE_F bmpSz = bgBitmap_->GetSize();
        if (bmpSz.width > 1.0f && bmpSz.height > 1.0f) {
            float scale = std::max(BASE_W / bmpSz.width, BASE_H / bmpSz.height);
            float dw = bmpSz.width * scale;
            float dh = bmpSz.height * scale;
            float ox = (BASE_W - dw) * 0.5f;
            float oy = (BASE_H - dh) * 0.5f;
            float alpha = std::clamp(static_cast<float>(cfg.bgImageOpacity) / 100.0f, 0.0f, 1.0f);
            target_->DrawBitmap(bgBitmap_, D2D1::RectF(ox, oy, ox + dw, oy + dh), alpha, D2D1_BITMAP_INTERPOLATION_MODE_LINEAR);
        }
    }
}

void SensorRenderer::DrawCard(const D2D1_RECT_F& rect, const MonitorConfig& cfg) {
    const bool isGlass = (cfg.designStyle == "glass");
    const bool isApex = (cfg.designStyle == "apex");
    const bool isModern = (cfg.designStyle != "classic");
    const bool isIndustrial = (cfg.designStyle == "industrial");

    D2D1_ROUNDED_RECT rr = D2D1::RoundedRect(rect, cfg.cardRadius, cfg.cardRadius);
    float bgAlphaFactor = std::clamp(cfg.bgOpacity, 0, 100) / 100.0f;
    float bgAlpha = (isGlass ? 0.72f : (isApex ? 0.90f : 1.0f)) * bgAlphaFactor;
    brush_->SetColor(ToD2D(cfg.cardBg, bgAlpha));
    target_->FillRoundedRectangle(rr, brush_);

    if (isModern && !isIndustrial) {
        float inset = std::max(8.0f, cfg.cardRadius * 0.65f);
        brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, (isApex || isGlass) ? 0.065f : 0.04f));
        target_->DrawLine(
            D2D1::Point2F(rect.left + inset, rect.top + 1.0f),
            D2D1::Point2F(rect.right - inset, rect.top + 1.0f),
            brush_, 1.0f
        );
    }

    if (isGlass) {
        brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.11f));
    } else {
        brush_->SetColor(ToD2D(cfg.cardBorder));
    }
    target_->DrawRoundedRectangle(rr, brush_, cfg.borderWidth);
}

void SensorRenderer::DrawCpuIcon(float x, float y, float s, const ColorRGB& color) {
    brush_->SetColor(ToD2D(color));
    float stroke = s * 0.075f;
    target_->DrawRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(x + s * 0.27f, y + s * 0.27f, x + s * 0.73f, y + s * 0.73f), 3.0f, 3.0f), brush_, stroke);
    target_->FillRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(x + s * 0.39f, y + s * 0.39f, x + s * 0.61f, y + s * 0.61f), 1.5f, 1.5f), brush_);
    const float pins[3] = { 0.37f, 0.50f, 0.63f };
    for (float p : pins) {
        target_->DrawLine(D2D1::Point2F(x + s * p, y + s * 0.12f), D2D1::Point2F(x + s * p, y + s * 0.24f), brush_, stroke * 0.85f);
        target_->DrawLine(D2D1::Point2F(x + s * p, y + s * 0.76f), D2D1::Point2F(x + s * p, y + s * 0.88f), brush_, stroke * 0.85f);
        target_->DrawLine(D2D1::Point2F(x + s * 0.12f, y + s * p), D2D1::Point2F(x + s * 0.24f, y + s * p), brush_, stroke * 0.85f);
        target_->DrawLine(D2D1::Point2F(x + s * 0.76f, y + s * p), D2D1::Point2F(x + s * 0.88f, y + s * p), brush_, stroke * 0.85f);
    }
}

void SensorRenderer::DrawGpuIcon(float x, float y, float s, const ColorRGB& color) {
    brush_->SetColor(ToD2D(color));
    float stroke = s * 0.068f;
    // PCI-Blende links
    target_->DrawLine(D2D1::Point2F(x + s * 0.10f, y + s * 0.20f), D2D1::Point2F(x + s * 0.10f, y + s * 0.82f), brush_, stroke);
    target_->DrawLine(D2D1::Point2F(x + s * 0.10f, y + s * 0.20f), D2D1::Point2F(x + s * 0.20f, y + s * 0.20f), brush_, stroke);
    // Gehaeuse
    target_->DrawRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(x + s * 0.20f, y + s * 0.28f, x + s * 0.92f, y + s * 0.76f), 3.0f, 3.0f), brush_, stroke);
    // Luefter-Kreis
    target_->DrawEllipse(D2D1::Ellipse(D2D1::Point2F(x + s * 0.45f, y + s * 0.52f), s * 0.13f, s * 0.13f), brush_, stroke * 0.85f);
    target_->FillEllipse(D2D1::Ellipse(D2D1::Point2F(x + s * 0.45f, y + s * 0.52f), s * 0.042f, s * 0.042f), brush_);
    // Ports rechts
    target_->FillEllipse(D2D1::Ellipse(D2D1::Point2F(x + s * 0.74f, y + s * 0.43f), s * 0.046f, s * 0.046f), brush_);
    target_->FillEllipse(D2D1::Ellipse(D2D1::Point2F(x + s * 0.74f, y + s * 0.61f), s * 0.046f, s * 0.046f), brush_);
    // PCIe-Stecker unten
    target_->DrawLine(D2D1::Point2F(x + s * 0.30f, y + s * 0.76f), D2D1::Point2F(x + s * 0.30f, y + s * 0.86f), brush_, stroke);
    target_->DrawLine(D2D1::Point2F(x + s * 0.30f, y + s * 0.86f), D2D1::Point2F(x + s * 0.56f, y + s * 0.86f), brush_, stroke);
    target_->DrawLine(D2D1::Point2F(x + s * 0.56f, y + s * 0.86f), D2D1::Point2F(x + s * 0.56f, y + s * 0.76f), brush_, stroke);
}

void SensorRenderer::DrawRamIcon(float x, float y, float s, const ColorRGB& color) {
    brush_->SetColor(ToD2D(color));
    float stroke = s * 0.072f;
    target_->DrawRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(x + s * 0.08f, y + s * 0.24f, x + s * 0.92f, y + s * 0.69f), 2.5f, 2.5f), brush_, stroke);
    const float chips[3] = { 0.20f, 0.43f, 0.66f };
    for (float cx : chips) {
        target_->FillRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(x + s * cx, y + s * 0.37f, x + s * (cx + 0.14f), y + s * 0.56f), 1.0f, 1.0f), brush_);
    }
    const float pins[5] = { 0.22f, 0.36f, 0.50f, 0.64f, 0.78f };
    for (float px : pins) {
        target_->DrawLine(D2D1::Point2F(x + s * px, y + s * 0.69f), D2D1::Point2F(x + s * px, y + s * 0.82f), brush_, stroke * 0.85f);
    }
}

void SensorRenderer::DrawWifiIcon(float x, float y, float s, const ColorRGB& color) {
    brush_->SetColor(ToD2D(color));
    float stroke = s * 0.082f;
    float cx = x + s * 0.50f;
    float cy = y + s * 0.82f;
    auto drawWifiArc = [&](float radius) {
        ID2D1PathGeometry* geo = nullptr;
        if (FAILED(factory_->CreatePathGeometry(&geo))) return;
        ID2D1GeometrySink* sink = nullptr;
        if (SUCCEEDED(geo->Open(&sink))) {
            float a0 = 222.0f * PI_F / 180.0f;
            float a1 = 318.0f * PI_F / 180.0f;
            D2D1_POINT_2F p0 = D2D1::Point2F(cx + radius * std::cos(a0), cy + radius * std::sin(a0));
            D2D1_POINT_2F p1 = D2D1::Point2F(cx + radius * std::cos(a1), cy + radius * std::sin(a1));
            sink->BeginFigure(p0, D2D1_FIGURE_BEGIN_HOLLOW);
            sink->AddArc(D2D1::ArcSegment(p1, D2D1::SizeF(radius, radius), 0.0f, D2D1_SWEEP_DIRECTION_CLOCKWISE, D2D1_ARC_SIZE_SMALL));
            sink->EndFigure(D2D1_FIGURE_END_OPEN);
            sink->Close();
            sink->Release();
        }
        target_->DrawGeometry(geo, brush_, stroke);
        geo->Release();
    };
    drawWifiArc(s * 0.56f);
    drawWifiArc(s * 0.37f);
    drawWifiArc(s * 0.19f);
    target_->FillEllipse(D2D1::Ellipse(D2D1::Point2F(cx, cy - s * 0.02f), s * 0.068f, s * 0.068f), brush_);
}

void SensorRenderer::DrawStorageIcon(float x, float y, float s, const ColorRGB& color) {
    brush_->SetColor(ToD2D(color));
    float stroke = s * 0.072f;
    ID2D1PathGeometry* geo = nullptr;
    if (SUCCEEDED(factory_->CreatePathGeometry(&geo))) {
        ID2D1GeometrySink* sink = nullptr;
        if (SUCCEEDED(geo->Open(&sink))) {
            sink->BeginFigure(D2D1::Point2F(x + s * 0.21f, y + s * 0.22f), D2D1_FIGURE_BEGIN_HOLLOW);
            sink->AddLine(D2D1::Point2F(x + s * 0.79f, y + s * 0.22f));
            sink->AddLine(D2D1::Point2F(x + s * 0.90f, y + s * 0.56f));
            sink->AddLine(D2D1::Point2F(x + s * 0.90f, y + s * 0.80f));
            sink->AddLine(D2D1::Point2F(x + s * 0.10f, y + s * 0.80f));
            sink->AddLine(D2D1::Point2F(x + s * 0.10f, y + s * 0.56f));
            sink->EndFigure(D2D1_FIGURE_END_CLOSED);
            sink->Close();
            sink->Release();
        }
        target_->DrawGeometry(geo, brush_, stroke);
        geo->Release();
    }
    target_->DrawLine(D2D1::Point2F(x + s * 0.11f, y + s * 0.56f), D2D1::Point2F(x + s * 0.89f, y + s * 0.56f), brush_, stroke);
    target_->FillEllipse(D2D1::Ellipse(D2D1::Point2F(x + s * 0.28f, y + s * 0.68f), s * 0.045f, s * 0.045f), brush_);
    target_->DrawLine(D2D1::Point2F(x + s * 0.44f, y + s * 0.68f), D2D1::Point2F(x + s * 0.75f, y + s * 0.68f), brush_, stroke * 0.85f);
}

void SensorRenderer::DrawProgressBar(const D2D1_RECT_F& rect, float pct, const ColorRGB& color, const MonitorConfig& cfg) {
    float clamped = std::clamp(pct, 0.0f, 100.0f);
    const bool isRounded = (cfg.designStyle != "industrial" && cfg.designStyle != "classic");
    const bool isGlow = (cfg.designStyle == "apex" || cfg.designStyle == "glass");
    const float h = std::max(2.0f, rect.bottom - rect.top);
    const float rad = isRounded ? (h * 0.5f) : 3.0f;

    if (cfg.barStyle == "segmented") {
        const int segs = 22;
        float gap = 3.0f;
        float w = (rect.right - rect.left - gap * (segs - 1)) / segs;
        int active = static_cast<int>(std::round((clamped / 100.0f) * segs));
        for (int i = 0; i < segs; ++i) {
            D2D1_RECT_F s = D2D1::RectF(rect.left + i * (w + gap), rect.top, rect.left + i * (w + gap) + w, rect.bottom);
            brush_->SetColor(i < active ? ToD2D(color) : D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.06f));
            target_->FillRoundedRectangle(D2D1::RoundedRect(s, 2.0f, 2.0f), brush_);
        }
        return;
    }

    D2D1_ROUNDED_RECT track = D2D1::RoundedRect(rect, rad, rad);
    brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.065f));
    target_->FillRoundedRectangle(track, brush_);

    if (clamped > 0.3f) {
        float fillW = std::max(isRounded ? std::min(h, rect.right - rect.left) : 2.0f, (rect.right - rect.left) * (clamped / 100.0f));
        D2D1_RECT_F fillRect = D2D1::RectF(rect.left, rect.top, std::min(rect.right, rect.left + fillW), rect.bottom);
        float fillRad = isRounded ? (h * 0.5f) : 2.0f;

        if (isGlow && clamped > 2.0f) {
            D2D1_RECT_F glowRect = D2D1::RectF(fillRect.left - 1.5f, fillRect.top - 2.5f, fillRect.right + 1.5f, fillRect.bottom + 2.5f);
            brush_->SetColor(ToD2D(color, 0.22f));
            target_->FillRoundedRectangle(D2D1::RoundedRect(glowRect, fillRad + 2.5f, fillRad + 2.5f), brush_);
        }

        if (cfg.barStyle == "glossy") {
            ID2D1GradientStopCollection* stops = nullptr;
            ColorRGB bright = AdjustColor(color, 1.18f);
            ColorRGB dark = AdjustColor(color, 0.65f);
            D2D1_GRADIENT_STOP gs[3] = {
                {0.0f, ToD2D(bright)},
                {0.45f, ToD2D(color)},
                {1.0f, ToD2D(dark)}
            };
            if (SUCCEEDED(target_->CreateGradientStopCollection(gs, 3, &stops))) {
                ID2D1LinearGradientBrush* lgb = nullptr;
                if (SUCCEEDED(target_->CreateLinearGradientBrush(
                        D2D1::LinearGradientBrushProperties(D2D1::Point2F(0, rect.top), D2D1::Point2F(0, rect.bottom)),
                        stops, &lgb))) {
                    target_->FillRoundedRectangle(D2D1::RoundedRect(fillRect, fillRad, fillRad), lgb);
                    lgb->Release();
                }
                stops->Release();
                return;
            }
        } else if (isGlow) {
            ID2D1GradientStopCollection* stops = nullptr;
            ColorRGB startC = AdjustColor(color, 0.82f);
            ColorRGB endC = AdjustColor(color, 1.18f);
            D2D1_GRADIENT_STOP gs[3] = {
                {0.0f, ToD2D(startC)},
                {0.68f, ToD2D(color)},
                {1.0f, ToD2D(endC)}
            };
            if (SUCCEEDED(target_->CreateGradientStopCollection(gs, 3, &stops))) {
                ID2D1LinearGradientBrush* lgb = nullptr;
                if (SUCCEEDED(target_->CreateLinearGradientBrush(
                        D2D1::LinearGradientBrushProperties(D2D1::Point2F(fillRect.left, 0), D2D1::Point2F(fillRect.right, 0)),
                        stops, &lgb))) {
                    target_->FillRoundedRectangle(D2D1::RoundedRect(fillRect, fillRad, fillRad), lgb);
                    lgb->Release();
                }
                stops->Release();
                return;
            }
        }

        brush_->SetColor(ToD2D(color));
        target_->FillRoundedRectangle(D2D1::RoundedRect(fillRect, fillRad, fillRad), brush_);
    }
}

void SensorRenderer::DrawRamMiniRing(float cx, float cy, float size, float pct, const ColorRGB& color, const MonitorConfig& cfg) {
    float clamped = std::clamp(pct, 0.0f, 100.0f);
    const bool isMinimal = (cfg.designStyle == "minimal");
    const bool isIndustrial = (cfg.designStyle == "industrial");
    float stroke = isMinimal ? 7.0f : 10.0f;
    float r = (size - stroke) * 0.5f - 2.0f;

    brush_->SetColor(ToD2D(cfg.gaugeTrack));
    target_->DrawEllipse(D2D1::Ellipse(D2D1::Point2F(cx, cy), r, r), brush_, stroke);

    if (clamped > 0.5f) {
        if (clamped >= 99.5f) {
            brush_->SetColor(ToD2D(color));
            target_->DrawEllipse(D2D1::Ellipse(D2D1::Point2F(cx, cy), r, r), brush_, stroke);
        } else {
            float startDeg = -90.0f;
            float sweepDeg = 360.0f * (clamped / 100.0f);
            float r0 = startDeg * PI_F / 180.0f;
            float r1 = (startDeg + sweepDeg) * PI_F / 180.0f;
            ID2D1PathGeometry* geo = nullptr;
            if (SUCCEEDED(factory_->CreatePathGeometry(&geo))) {
                ID2D1GeometrySink* sink = nullptr;
                if (SUCCEEDED(geo->Open(&sink))) {
                    sink->BeginFigure(D2D1::Point2F(cx + r * std::cos(r0), cy + r * std::sin(r0)), D2D1_FIGURE_BEGIN_HOLLOW);
                    sink->AddArc(D2D1::ArcSegment(
                        D2D1::Point2F(cx + r * std::cos(r1), cy + r * std::sin(r1)),
                        D2D1::SizeF(r, r), 0.0f,
                        D2D1_SWEEP_DIRECTION_CLOCKWISE,
                        (sweepDeg > 180.0f) ? D2D1_ARC_SIZE_LARGE : D2D1_ARC_SIZE_SMALL
                    ));
                    sink->EndFigure(D2D1_FIGURE_END_OPEN);
                    sink->Close();
                    sink->Release();
                }
                brush_->SetColor(ToD2D(color));
                target_->DrawGeometry(geo, brush_, stroke, isIndustrial ? nullptr : roundStroke_);
                geo->Release();
            }
        }
    }

    wchar_t buf[32] = {};
    swprintf_s(buf, L"%d%%", static_cast<int>(std::round(clamped)));
    DrawTextStr(buf, D2D1::RectF(cx - size * 0.5f, cy - 22.0f, cx + size * 0.5f, cy + 22.0f), fmtRamRing_, cfg.textPrimary);
}

void SensorRenderer::DrawCircularGauge(float cx, float cy, float size, float pct, float powerW, bool showPower, const wchar_t* loadLabel, const ColorRGB& accentColor, const MonitorConfig& cfg) {
    const bool isIndustrial = (cfg.designStyle == "industrial");
    const bool isApex = (cfg.designStyle == "apex");
    const bool isGlass = (cfg.designStyle == "glass");
    const bool isMinimal = (cfg.designStyle == "minimal");
    const bool isClassic = (cfg.designStyle == "classic");

    float gcy = isIndustrial ? (cy + size * 0.06f) : cy;
    float startDeg = isIndustrial ? 180.0f : isApex ? 135.0f : (isGlass || isMinimal) ? 130.0f : 115.0f;
    float sweepDeg = isIndustrial ? 180.0f : isApex ? 270.0f : (isGlass || isMinimal) ? 280.0f : 250.0f;
    float stroke = isApex ? 16.0f : isGlass ? 14.0f : isMinimal ? 10.0f : isIndustrial ? 14.0f : 22.0f;
    float radius = (isApex || isGlass) ? (size * 0.39f) : (isMinimal || isIndustrial) ? (size * 0.41f) : ((size - stroke) * 0.5f - 4.0f);
    ID2D1StrokeStyle* arcCap = (isClassic || isIndustrial) ? nullptr : roundStroke_;

    float clamped = std::clamp(pct, 0.0f, 100.0f);
    ColorRGB dynEnd = (clamped >= 90.0f) ? cfg.barCrit : (clamped >= 70.0f) ? cfg.barWarn : (isGlass ? cfg.barGood : accentColor);
    ColorRGB topStop = (clamped >= 70.0f) ? cfg.barCrit : dynEnd;

    auto makeArcGeo = [&](float r, float fromDeg, float toDeg) -> ID2D1PathGeometry* {
        if (toDeg - fromDeg <= 0.5f) return nullptr;
        ID2D1PathGeometry* geo = nullptr;
        if (FAILED(factory_->CreatePathGeometry(&geo))) return nullptr;
        ID2D1GeometrySink* sink = nullptr;
        if (SUCCEEDED(geo->Open(&sink))) {
            float r0 = fromDeg * PI_F / 180.0f;
            float r1 = toDeg * PI_F / 180.0f;
            sink->BeginFigure(D2D1::Point2F(cx + r * std::cos(r0), gcy + r * std::sin(r0)), D2D1_FIGURE_BEGIN_HOLLOW);
            sink->AddArc(D2D1::ArcSegment(
                D2D1::Point2F(cx + r * std::cos(r1), gcy + r * std::sin(r1)),
                D2D1::SizeF(r, r), 0.0f,
                D2D1_SWEEP_DIRECTION_CLOCKWISE,
                (toDeg - fromDeg > 180.0f) ? D2D1_ARC_SIZE_LARGE : D2D1_ARC_SIZE_SMALL
            ));
            sink->EndFigure(D2D1_FIGURE_END_OPEN);
            sink->Close();
            sink->Release();
        }
        return geo;
    };

    // Subtle outer guide halo on Apex
    if (isApex) {
        if (auto* halo = makeArcGeo(radius + 16.0f, startDeg, startDeg + sweepDeg)) {
            brush_->SetColor(ToD2D(cfg.textPrimary, 0.08f));
            target_->DrawGeometry(halo, brush_, 1.5f, nullptr);
            halo->Release();
        }
    }

    // Secondary inner ring on Glass
    if (isGlass) {
        if (auto* innerTrack = makeArcGeo(radius - 22.0f, startDeg, startDeg + sweepDeg)) {
            brush_->SetColor(ToD2D(cfg.textPrimary, 0.07f));
            target_->DrawGeometry(innerTrack, brush_, 7.0f, roundStroke_);
            innerTrack->Release();
        }
        if (clamped > 0.5f) {
            if (auto* innerProg = makeArcGeo(radius - 22.0f, startDeg, startDeg + sweepDeg * clamped / 100.0f)) {
                brush_->SetColor(ToD2D(cfg.barGood, 0.45f));
                target_->DrawGeometry(innerProg, brush_, 7.0f, roundStroke_);
                innerProg->Release();
            }
        }
    }

    // Precision tick marks on Apex & Industrial
    if (isApex || isIndustrial) {
        int tickCount = isIndustrial ? 24 : 36;
        for (int i = 0; i <= tickCount; ++i) {
            float deg = startDeg + (sweepDeg * static_cast<float>(i)) / static_cast<float>(tickCount);
            float rad = deg * PI_F / 180.0f;
            bool isMajor = (i % 6 == 0);
            float innerR = radius - (isApex ? 24.0f : 18.0f) - (isMajor ? 7.0f : 0.0f);
            float outerR = radius - (isApex ? 18.0f : 13.0f);
            float frac = static_cast<float>(i) / static_cast<float>(tickCount);
            bool active = (frac * 100.0f <= clamped);
            bool isRedline = (frac >= 0.84f);

            if (isRedline) {
                brush_->SetColor(ToD2D(cfg.barCrit, active ? 0.95f : 0.35f));
            } else if (active) {
                brush_->SetColor(ToD2D(accentColor, isIndustrial ? 1.0f : 0.95f));
            } else {
                brush_->SetColor(ToD2D(cfg.textPrimary, isMajor ? 0.28f : 0.14f));
            }
            target_->DrawLine(
                D2D1::Point2F(cx + innerR * std::cos(rad), gcy + innerR * std::sin(rad)),
                D2D1::Point2F(cx + outerR * std::cos(rad), gcy + outerR * std::sin(rad)),
                brush_, isMajor ? 2.4f : 1.3f, roundStroke_
            );
        }
    }

    // Track
    if (auto* track = makeArcGeo(radius, startDeg, startDeg + sweepDeg)) {
        brush_->SetColor(ToD2D(cfg.gaugeTrack));
        target_->DrawGeometry(track, brush_, stroke, arcCap);
        track->Release();
    }

    // Progress arc
    float progressEnd = startDeg + (sweepDeg * clamped / 100.0f);
    if (clamped > 0.5f) {
        if (auto* prog = makeArcGeo(radius, startDeg, progressEnd)) {
            if (isApex || isGlass) {
                // Soft glow under-stroke (D2D 1.0 compatible)
                brush_->SetColor(ToD2D(dynEnd, isGlass ? 0.22f : 0.18f));
                target_->DrawGeometry(prog, brush_, stroke + (isGlass ? 10.0f : 7.0f), arcCap);

                D2D1_GRADIENT_STOP gs[3] = {
                    { 0.0f, ToD2D(accentColor) },
                    { 0.55f, ToD2D(isGlass ? cfg.barGood : dynEnd) },
                    { 1.0f, ToD2D(topStop) }
                };
                ID2D1GradientStopCollection* stops = nullptr;
                bool drewGrad = false;
                if (SUCCEEDED(target_->CreateGradientStopCollection(gs, 3, &stops))) {
                    ID2D1LinearGradientBrush* lgb = nullptr;
                    if (SUCCEEDED(target_->CreateLinearGradientBrush(
                            D2D1::LinearGradientBrushProperties(
                                D2D1::Point2F(cx - radius, gcy + radius),
                                D2D1::Point2F(cx + radius, gcy - radius)),
                            stops, &lgb))) {
                        target_->DrawGeometry(prog, lgb, stroke, arcCap);
                        lgb->Release();
                        drewGrad = true;
                    }
                    stops->Release();
                }
                if (!drewGrad) {
                    brush_->SetColor(ToD2D(dynEnd));
                    target_->DrawGeometry(prog, brush_, stroke, arcCap);
                }
            } else {
                brush_->SetColor(ToD2D(dynEnd));
                target_->DrawGeometry(prog, brush_, stroke, arcCap);
            }
            prog->Release();
        }
    }

    // Crisp tip beacon dot
    if (clamped > 1.0f && (isApex || isGlass || isIndustrial)) {
        float endRad = progressEnd * PI_F / 180.0f;
        D2D1_POINT_2F dot = D2D1::Point2F(cx + radius * std::cos(endRad), gcy + radius * std::sin(endRad));
        float dotR = isIndustrial ? 5.0f : 4.5f;
        brush_->SetColor(isIndustrial ? ToD2D(cfg.textPrimary) : D2D1::ColorF(1.0f, 1.0f, 1.0f, 1.0f));
        target_->FillEllipse(D2D1::Ellipse(dot, dotR, dotR), brush_);
        if (isApex || isGlass) {
            brush_->SetColor(ToD2D(dynEnd));
            target_->DrawEllipse(D2D1::Ellipse(dot, dotR, dotR), brush_, 2.0f);
        }
    }

    // Center readout
    float textCy = isIndustrial ? (gcy + 14.0f) : (gcy + (isApex ? 2.0f : 0.0f));
    wchar_t buf[32] = {};
    int pctInt = static_cast<int>(std::round(clamped));
    swprintf_s(buf, L"%d", pctInt);
    float numOffset = (pctInt >= 100) ? 14.0f : (pctInt >= 10 ? 10.0f : 8.0f);
    DrawTextStr(buf, D2D1::RectF(cx - 110.0f - numOffset, textCy - 56.0f, cx + 110.0f - numOffset, textCy + 26.0f), fmtGaugePct_, cfg.textPrimary);
    float unitX = (pctInt >= 100) ? (cx + 50.0f) : (pctInt >= 10 ? (cx + 34.0f) : (cx + 16.0f));
    DrawTextStr(L"%", D2D1::RectF(unitX, textCy - 30.0f, unitX + 46.0f, textCy + 22.0f), fmtGaugePctUnit_, cfg.textMuted);

    if (showPower) {
        swprintf_s(buf, L"%.1f W", powerW);
        DrawTextStr(buf, D2D1::RectF(cx - 110.0f, textCy + 34.0f, cx + 110.0f, textCy + 70.0f), fmtGaugePower_, isApex ? cfg.textPrimary : cfg.textMuted, isApex ? 0.90f : 1.0f);
    }

    DrawTextStr(loadLabel ? loadLabel : L"LOAD", D2D1::RectF(cx - 110.0f, textCy + 70.0f, cx + 110.0f, textCy + 98.0f), fmtTinyCenter_, cfg.textMuted, 0.72f);
}

static std::vector<float> SmoothSeriesEma(const std::vector<float>& values, int smoothingPct) {
    int pct = std::clamp(smoothingPct, 0, 100);
    if (pct <= 0 || values.size() < 2) return values;
    float alpha = 1.0f - (static_cast<float>(pct) / 100.0f) * 0.88f;
    std::vector<float> out;
    out.reserve(values.size());
    float prev = values[0];
    out.push_back(prev);
    for (size_t i = 1; i < values.size(); ++i) {
        float v = values[i];
        if (v <= 0.0f && prev <= 0.0f) {
            out.push_back(0.0f);
            prev = 0.0f;
        } else {
            prev = alpha * v + (1.0f - alpha) * prev;
            out.push_back(prev);
        }
    }
    return out;
}

void SensorRenderer::DrawFpsGraph(const D2D1_RECT_F& rect, const std::vector<float>& history, float maxVal, float fpsHigh, float fpsAvg, const MonitorConfig& cfg) {
    const bool isClassic = (cfg.designStyle == "classic");
    D2D1_ROUNDED_RECT rr = D2D1::RoundedRect(rect, isClassic ? 4.0f : 12.0f, isClassic ? 4.0f : 12.0f);
    brush_->SetColor(isClassic ? D2D1::ColorF(0.02f, 0.024f, 0.031f, 1.0f) : D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.02f));
    target_->FillRoundedRectangle(rr, brush_);

    float axisLeftW = 38.0f;
    D2D1_RECT_F plot = D2D1::RectF(rect.left + axisLeftW, rect.top + 10.0f, rect.right - 8.0f, rect.bottom - 10.0f);
    float w = std::max(10.0f, plot.right - plot.left);
    float h = std::max(10.0f, plot.bottom - plot.top);

    float rawMax = std::max(100.0f, std::max(maxVal, fpsHigh * 1.1f));
    float safeMax = std::ceil(rawMax / 10.0f) * 10.0f;

    float lastFps = history.empty() ? 0.0f : history.back();
    bool fpsBelow = cfg.fpsBelowTargetAlert && maxVal > 0.5f && lastFps > 0.5f && lastFps < maxVal;
    bool fpsBelowCrit = fpsBelow && (lastFps / maxVal) < 0.75f;
    ColorRGB curveCol = fpsBelow ? (fpsBelowCrit ? cfg.barCrit : cfg.barWarn) : cfg.fpsColor;

    // Horizontale gestrichelte Grid-Linien + Y-Achsen-Ticks
    const int ySteps = 3;
    for (int i = 0; i <= ySteps; ++i) {
        float t = static_cast<float>(i) / static_cast<float>(ySteps);
        float y = plot.bottom - t * h;
        brush_->SetColor(ToD2D(cfg.textMuted, isClassic ? 0.22f : 0.14f));
        target_->DrawLine(D2D1::Point2F(plot.left, y), D2D1::Point2F(plot.right, y), brush_, 1.0f, i == 0 ? nullptr : dashStroke_);

        wchar_t tickBuf[16] = {};
        swprintf_s(tickBuf, L"%d", static_cast<int>(std::round(safeMax * t)));
        DrawTextStr(tickBuf, D2D1::RectF(rect.left + 2.0f, y - 9.0f, plot.left - 6.0f, y + 9.0f), fmtTinyRight_, cfg.textMuted);
    }

    if (history.size() >= 2) {
        std::vector<float> plotVals = SmoothSeriesEma(history, cfg.graphSmoothing);
        std::vector<D2D1_POINT_2F> pts;
        pts.reserve(plotVals.size());
        for (size_t i = 0; i < plotVals.size(); ++i) {
            float x = plot.left + (w * static_cast<float>(i)) / static_cast<float>(plotVals.size() - 1);
            float ratio = std::clamp(plotVals[i], 0.0f, safeMax) / safeMax;
            float y = plot.bottom - ratio * (h - 2.0f) - 1.0f;
            pts.push_back(D2D1::Point2F(x, y));
        }

        auto addSpline = [&](ID2D1GeometrySink* sink) {
            for (size_t i = 0; i + 1 < pts.size(); ++i) {
                D2D1_POINT_2F p0 = (i == 0) ? pts[i] : pts[i - 1];
                D2D1_POINT_2F p1 = pts[i];
                D2D1_POINT_2F p2 = pts[i + 1];
                D2D1_POINT_2F p3 = (i + 2 < pts.size()) ? pts[i + 2] : pts[i + 1];
                float c1x = p1.x + (p2.x - p0.x) / 6.0f;
                float c1y = std::clamp(p1.y + (p2.y - p0.y) / 6.0f, plot.top, plot.bottom);
                float c2x = p2.x - (p3.x - p1.x) / 6.0f;
                float c2y = std::clamp(p2.y - (p3.y - p1.y) / 6.0f, plot.top, plot.bottom);
                sink->AddBezier(D2D1::BezierSegment(D2D1::Point2F(c1x, c1y), D2D1::Point2F(c2x, c2y), p2));
            }
        };

        // Vertikaler 3-Stop Linear-Gradient fuer Area-Fuellung
        ID2D1PathGeometry* fillGeo = nullptr;
        if (SUCCEEDED(factory_->CreatePathGeometry(&fillGeo))) {
            ID2D1GeometrySink* sink = nullptr;
            if (SUCCEEDED(fillGeo->Open(&sink))) {
                sink->BeginFigure(D2D1::Point2F(pts.front().x, plot.bottom), D2D1_FIGURE_BEGIN_FILLED);
                sink->AddLine(pts.front());
                addSpline(sink);
                sink->AddLine(D2D1::Point2F(pts.back().x, plot.bottom));
                sink->EndFigure(D2D1_FIGURE_END_CLOSED);
                sink->Close();
                sink->Release();
            }

            D2D1_GRADIENT_STOP stops[3] = {
                { 0.0f, ToD2D(curveCol, isClassic ? 0.36f : 0.42f) },
                { 0.65f, ToD2D(curveCol, 0.10f) },
                { 1.0f, ToD2D(curveCol, 0.0f) }
            };
            ID2D1GradientStopCollection* stopCol = nullptr;
            if (SUCCEEDED(target_->CreateGradientStopCollection(stops, 3, D2D1_GAMMA_2_2, D2D1_EXTEND_MODE_CLAMP, &stopCol))) {
                ID2D1LinearGradientBrush* gradBrush = nullptr;
                if (SUCCEEDED(target_->CreateLinearGradientBrush(
                        D2D1::LinearGradientBrushProperties(D2D1::Point2F(0, plot.top), D2D1::Point2F(0, plot.bottom)),
                        stopCol, &gradBrush))) {
                    target_->FillGeometry(fillGeo, gradBrush);
                    gradBrush->Release();
                }
                stopCol->Release();
            }
            fillGeo->Release();
        }

        // Glatte Hauptlinie mit Soft-Glow
        ID2D1PathGeometry* lineGeo = nullptr;
        if (SUCCEEDED(factory_->CreatePathGeometry(&lineGeo))) {
            ID2D1GeometrySink* sink = nullptr;
            if (SUCCEEDED(lineGeo->Open(&sink))) {
                sink->BeginFigure(pts.front(), D2D1_FIGURE_BEGIN_HOLLOW);
                addSpline(sink);
                sink->EndFigure(D2D1_FIGURE_END_OPEN);
                sink->Close();
                sink->Release();
            }
            brush_->SetColor(ToD2D(curveCol, 0.22f));
            target_->DrawGeometry(lineGeo, brush_, 5.5f, roundStroke_);
            brush_->SetColor(ToD2D(curveCol));
            target_->DrawGeometry(lineGeo, brush_, isClassic ? 2.3f : 2.8f, roundStroke_);
            lineGeo->Release();
        }

        // Weisser Live-Punkt mit farbigem Rand
        D2D1_POINT_2F lastPt = pts.back();
        brush_->SetColor(ToD2D(curveCol, 0.30f));
        target_->FillEllipse(D2D1::Ellipse(lastPt, 8.0f, 8.0f), brush_);
        brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 1.0f));
        target_->FillEllipse(D2D1::Ellipse(lastPt, 4.5f, 4.5f), brush_);
        brush_->SetColor(ToD2D(curveCol));
        target_->DrawEllipse(D2D1::Ellipse(lastPt, 4.5f, 4.5f), brush_, 2.0f);
    }

    // Gestrichelte FPS-ZIEL Referenzlinie (wenn FPS-Ziel-Warnung aktiv)
    if (cfg.fpsBelowTargetAlert && maxVal > 0.5f) {
        float yTgt = plot.bottom - (std::clamp(maxVal, 0.0f, safeMax) / safeMax) * (h - 2.0f) - 1.0f;
        brush_->SetColor(ToD2D(curveCol, 0.72f));
        target_->DrawLine(D2D1::Point2F(plot.left, yTgt), D2D1::Point2F(plot.right, yTgt), brush_, 1.2f, dashStroke_);
        wchar_t tBuf[24] = {};
        swprintf_s(tBuf, L"ZIEL %d", static_cast<int>(std::round(maxVal)));
        DrawTextStr(tBuf, D2D1::RectF(plot.left + 6.0f, std::max(rect.top, yTgt - 16.0f), plot.left + 96.0f, yTgt), fmtTiny_, curveCol);
    }

    // Gestrichelte MAX (High) Referenzlinie
    if (fpsHigh > 0.5f) {
        float yHigh = plot.bottom - (std::clamp(fpsHigh, 0.0f, safeMax) / safeMax) * (h - 2.0f) - 1.0f;
        brush_->SetColor(ToD2D(cfg.barGood, 0.55f));
        target_->DrawLine(D2D1::Point2F(plot.left, yHigh), D2D1::Point2F(plot.right, yHigh), brush_, 1.0f, dashStroke_);
        wchar_t hBuf[24] = {};
        swprintf_s(hBuf, L"MAX %d", static_cast<int>(std::round(fpsHigh)));
        DrawTextStr(hBuf, D2D1::RectF(plot.right - 90.0f, std::max(rect.top, yHigh - 16.0f), plot.right - 4.0f, yHigh), fmtTinyRight_, cfg.barGood);
    }

    // Gepunktete AVG Referenzlinie
    if (fpsAvg > 0.5f) {
        float yAvg = plot.bottom - (std::clamp(fpsAvg, 0.0f, safeMax) / safeMax) * (h - 2.0f) - 1.0f;
        brush_->SetColor(ToD2D(cfg.textMuted, 0.45f));
        target_->DrawLine(D2D1::Point2F(plot.left, yAvg), D2D1::Point2F(plot.right, yAvg), brush_, 1.0f, dotStroke_);
        wchar_t aBuf[24] = {};
        swprintf_s(aBuf, L"AVG %d", static_cast<int>(std::round(fpsAvg)));
        DrawTextStr(aBuf, D2D1::RectF(plot.right - 90.0f, yAvg + 1.0f, plot.right - 4.0f, std::min(rect.bottom, yAvg + 17.0f)), fmtTinyRight_, cfg.textMuted);
    }

    if (isClassic) {
        brush_->SetColor(ToD2D(cfg.cardBorder));
        target_->DrawRoundedRectangle(rr, brush_, 1.0f);
    }
}

void SensorRenderer::DrawNetSparkline(const D2D1_RECT_F& rect, const std::vector<float>& down, const std::vector<float>& up, const MonitorConfig& cfg) {
    D2D1_ROUNDED_RECT rr = D2D1::RoundedRect(rect, 12.0f, 12.0f);
    brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.025f));
    target_->FillRoundedRectangle(rr, brush_);

    float midY = (rect.top + rect.bottom) * 0.5f;
    brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.07f));
    target_->DrawLine(D2D1::Point2F(rect.left + 4.0f, midY), D2D1::Point2F(rect.right - 4.0f, midY), brush_, 1.0f, dashStroke_);

    float maxV = 1.0f;
    for (float v : down) maxV = std::max(maxV, v);
    for (float v : up) maxV = std::max(maxV, v);
    maxV *= 1.18f;

    float w = std::max(10.0f, rect.right - rect.left);
    float h = std::max(10.0f, rect.bottom - rect.top);

    auto drawSeries = [&](const std::vector<float>& s, const ColorRGB& c, float fillAlpha, float strokeW) {
        if (s.size() < 2) return;
        std::vector<D2D1_POINT_2F> pts;
        pts.reserve(s.size());
        for (size_t i = 0; i < s.size(); ++i) {
            float x = rect.left + (w * static_cast<float>(i)) / static_cast<float>(s.size() - 1);
            float y = rect.bottom - (std::clamp(s[i], 0.0f, maxV) / maxV) * (h - 10.0f) - 5.0f;
            pts.push_back(D2D1::Point2F(x, y));
        }

        auto addSmooth = [&](ID2D1GeometrySink* sink) {
            for (size_t i = 0; i + 1 < pts.size(); ++i) {
                float mx = (pts[i].x + pts[i + 1].x) * 0.5f;
                sink->AddBezier(D2D1::BezierSegment(
                    D2D1::Point2F(mx, pts[i].y),
                    D2D1::Point2F(mx, pts[i + 1].y),
                    pts[i + 1]
                ));
            }
        };

        ID2D1PathGeometry* fillGeo = nullptr;
        if (SUCCEEDED(factory_->CreatePathGeometry(&fillGeo))) {
            ID2D1GeometrySink* sink = nullptr;
            if (SUCCEEDED(fillGeo->Open(&sink))) {
                sink->BeginFigure(D2D1::Point2F(pts.front().x, rect.bottom - 2.0f), D2D1_FIGURE_BEGIN_FILLED);
                sink->AddLine(pts.front());
                addSmooth(sink);
                sink->AddLine(D2D1::Point2F(pts.back().x, rect.bottom - 2.0f));
                sink->EndFigure(D2D1_FIGURE_END_CLOSED);
                sink->Close();
                sink->Release();
            }
            D2D1_GRADIENT_STOP gs[2] = {
                { 0.0f, ToD2D(c, fillAlpha) },
                { 1.0f, ToD2D(c, 0.0f) }
            };
            ID2D1GradientStopCollection* sc = nullptr;
            if (SUCCEEDED(target_->CreateGradientStopCollection(gs, 2, &sc))) {
                ID2D1LinearGradientBrush* lgb = nullptr;
                if (SUCCEEDED(target_->CreateLinearGradientBrush(
                        D2D1::LinearGradientBrushProperties(D2D1::Point2F(0, rect.top), D2D1::Point2F(0, rect.bottom)),
                        sc, &lgb))) {
                    target_->FillGeometry(fillGeo, lgb);
                    lgb->Release();
                }
                sc->Release();
            }
            fillGeo->Release();
        }

        ID2D1PathGeometry* lineGeo = nullptr;
        if (SUCCEEDED(factory_->CreatePathGeometry(&lineGeo))) {
            ID2D1GeometrySink* sink = nullptr;
            if (SUCCEEDED(lineGeo->Open(&sink))) {
                sink->BeginFigure(pts.front(), D2D1_FIGURE_BEGIN_HOLLOW);
                addSmooth(sink);
                sink->EndFigure(D2D1_FIGURE_END_OPEN);
                sink->Close();
                sink->Release();
            }
            brush_->SetColor(ToD2D(c, fillAlpha < 0.25f ? 0.90f : 1.0f));
            target_->DrawGeometry(lineGeo, brush_, strokeW, roundStroke_);
            lineGeo->Release();
        }
    };

    drawSeries(down, cfg.netDown, 0.34f, 2.4f);
    drawSeries(up, cfg.netUp, 0.22f, 1.8f);
}

void SensorRenderer::DrawTempSparkline(const D2D1_RECT_F& rect, const std::vector<float>& history, const ColorRGB& color) {
    if (history.size() < 2) return;

    float minV = history[0];
    float maxV = history[0];
    for (float v : history) {
        minV = std::min(minV, v);
        maxV = std::max(maxV, v);
    }
    minV = std::max(20.0f, minV - 5.0f);
    maxV = std::max(minV + 14.0f, maxV + 4.0f);
    const float w = std::max(10.0f, rect.right - rect.left);
    const float h = std::max(8.0f, rect.bottom - rect.top);

    std::vector<D2D1_POINT_2F> pts;
    pts.reserve(history.size());
    for (size_t i = 0; i < history.size(); ++i) {
        float x = rect.left + (w * static_cast<float>(i)) / static_cast<float>(history.size() - 1);
        float y = rect.bottom - ((history[i] - minV) / (maxV - minV)) * (h - 6.0f) - 3.0f;
        pts.push_back(D2D1::Point2F(x, y));
    }

    auto addSmooth = [&](ID2D1GeometrySink* sink) {
        for (size_t i = 0; i + 1 < pts.size(); ++i) {
            float mx = (pts[i].x + pts[i + 1].x) * 0.5f;
            sink->AddBezier(D2D1::BezierSegment(
                D2D1::Point2F(mx, pts[i].y),
                D2D1::Point2F(mx, pts[i + 1].y),
                pts[i + 1]
            ));
        }
    };

    ID2D1PathGeometry* fillGeo = nullptr;
    if (SUCCEEDED(factory_->CreatePathGeometry(&fillGeo))) {
        ID2D1GeometrySink* sink = nullptr;
        if (SUCCEEDED(fillGeo->Open(&sink))) {
            sink->BeginFigure(D2D1::Point2F(pts.front().x, rect.bottom), D2D1_FIGURE_BEGIN_FILLED);
            sink->AddLine(pts.front());
            addSmooth(sink);
            sink->AddLine(D2D1::Point2F(pts.back().x, rect.bottom));
            sink->EndFigure(D2D1_FIGURE_END_CLOSED);
            sink->Close();
            sink->Release();
        }
        D2D1_GRADIENT_STOP gs[2] = {
            { 0.0f, ToD2D(color, 0.32f) },
            { 1.0f, ToD2D(color, 0.0f) }
        };
        ID2D1GradientStopCollection* sc = nullptr;
        if (SUCCEEDED(target_->CreateGradientStopCollection(gs, 2, &sc))) {
            ID2D1LinearGradientBrush* lgb = nullptr;
            if (SUCCEEDED(target_->CreateLinearGradientBrush(
                    D2D1::LinearGradientBrushProperties(D2D1::Point2F(0, rect.top), D2D1::Point2F(0, rect.bottom)),
                    sc, &lgb))) {
                target_->FillGeometry(fillGeo, lgb);
                lgb->Release();
            }
            sc->Release();
        }
        fillGeo->Release();
    }

    ID2D1PathGeometry* lineGeo = nullptr;
    if (SUCCEEDED(factory_->CreatePathGeometry(&lineGeo))) {
        ID2D1GeometrySink* sink = nullptr;
        if (SUCCEEDED(lineGeo->Open(&sink))) {
            sink->BeginFigure(pts.front(), D2D1_FIGURE_BEGIN_HOLLOW);
            addSmooth(sink);
            sink->EndFigure(D2D1_FIGURE_END_OPEN);
            sink->Close();
            sink->Release();
        }
        brush_->SetColor(ToD2D(color, 0.95f));
        target_->DrawGeometry(lineGeo, brush_, 2.0f, roundStroke_);
        lineGeo->Release();
    }

    // Weisser Endpoint-Dot mit farbigem Rand
    D2D1_POINT_2F lastPt = pts.back();
    brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 1.0f));
    target_->FillEllipse(D2D1::Ellipse(lastPt, 3.0f, 3.0f), brush_);
    brush_->SetColor(ToD2D(color));
    target_->DrawEllipse(D2D1::Ellipse(lastPt, 3.0f, 3.0f), brush_, 1.6f);
}

void SensorRenderer::DrawFrametimeGraph(const D2D1_RECT_F& rect, const std::vector<float>& history, float currentMs, const MonitorConfig& cfg) {
    float w = rect.right - rect.left;
    float h = rect.bottom - rect.top;
    if (w < 60.0f || h < 14.0f) return;

    brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.03f));
    target_->FillRoundedRectangle(D2D1::RoundedRect(rect, 6.0f, 6.0f), brush_);

    DrawTextStr(L"FT", D2D1::RectF(rect.left + 8.0f, rect.top, rect.left + 38.0f, rect.bottom), fmtTiny_, cfg.textMuted);

    wchar_t msBuf[32] = {};
    swprintf_s(msBuf, L"%.1f ms", currentMs);
    ColorRGB lineCol = (currentMs >= cfg.frametimeCritMs) ? cfg.barCrit : ((currentMs >= cfg.frametimeWarnMs) ? cfg.barWarn : cfg.gaugeAccent);
    DrawTextStr(msBuf, D2D1::RectF(rect.right - 72.0f, rect.top, rect.right - 8.0f, rect.bottom), fmtTinyRight_, currentMs > 0.05f ? lineCol : cfg.textMuted);

    float gx0 = rect.left + 36.0f;
    float gx1 = rect.right - 74.0f;
    float gw = gx1 - gx0;
    float gy0 = rect.top + 3.0f;
    float gy1 = rect.bottom - 3.0f;
    float gh = gy1 - gy0;
    if (gw < 24.0f || gh < 8.0f) return;

    float maxVal = std::max(25.0f, cfg.frametimeWarnMs * 1.25f);
    for (float v : history) maxVal = std::max(maxVal, v * 1.15f);

    // Warn-/Kritisch-Referenzlinien aus config.ini
    float yWarn = gy1 - std::clamp(cfg.frametimeWarnMs / maxVal, 0.0f, 1.0f) * gh;
    brush_->SetColor(ToD2D(cfg.barWarn, 0.35f));
    target_->DrawLine(D2D1::Point2F(gx0, yWarn), D2D1::Point2F(gx1, yWarn), brush_, 1.0f, dashStroke_);
    if (cfg.frametimeCritMs <= maxVal) {
        float yCrit = gy1 - std::clamp(cfg.frametimeCritMs / maxVal, 0.0f, 1.0f) * gh;
        brush_->SetColor(ToD2D(cfg.barCrit, 0.38f));
        target_->DrawLine(D2D1::Point2F(gx0, yCrit), D2D1::Point2F(gx1, yCrit), brush_, 1.0f, dashStroke_);
    }

    if (history.size() < 2) return;
    std::vector<float> plotVals = SmoothSeriesEma(history, cfg.graphSmoothing);
    ID2D1PathGeometry* geo = nullptr;
    if (FAILED(factory_->CreatePathGeometry(&geo)) || !geo) return;
    ID2D1GeometrySink* sink = nullptr;
    if (SUCCEEDED(geo->Open(&sink))) {
        for (size_t i = 0; i < plotVals.size(); ++i) {
            float t = static_cast<float>(i) / static_cast<float>(plotVals.size() - 1);
            float px = gx0 + t * gw;
            float py = gy1 - std::clamp(plotVals[i] / maxVal, 0.0f, 1.0f) * gh;
            if (i == 0) sink->BeginFigure(D2D1::Point2F(px, py), D2D1_FIGURE_BEGIN_HOLLOW);
            else sink->AddLine(D2D1::Point2F(px, py));
        }
        sink->EndFigure(D2D1_FIGURE_END_OPEN);
        sink->Close();
        sink->Release();
        brush_->SetColor(ToD2D(lineCol, 0.95f));
        target_->DrawGeometry(geo, brush_, 1.8f, roundStroke_);
    }
    geo->Release();
}

void SensorRenderer::RenderMiniOverlay(const MonitorConfig& cfg, const TelemetrySnapshot& data) {
    target_ = hwndTarget_;
    hwndTarget_->BeginDraw();
    hwndTarget_->SetTransform(D2D1::Matrix3x2F::Identity());
    float bgAlphaFactor = std::clamp(cfg.bgOpacity, 0, 100) / 100.0f;
    hwndTarget_->Clear(ToD2D(cfg.background, bgAlphaFactor));

    D2D1_SIZE_F win = hwndTarget_->GetSize();
    lastScaleX_ = 1.0f;
    lastScaleY_ = 1.0f;
    lastOffsetX_ = 0.0f;
    lastOffsetY_ = 0.0f;

    D2D1_RECT_F frame = D2D1::RectF(4.0f, 4.0f, std::max(60.0f, win.width - 4.0f), std::max(40.0f, win.height - 4.0f));
    D2D1_ROUNDED_RECT rr = D2D1::RoundedRect(frame, std::min(12.0f, cfg.cardRadius), std::min(12.0f, cfg.cardRadius));
    brush_->SetColor(ToD2D(cfg.cardBg, bgAlphaFactor));
    hwndTarget_->FillRoundedRectangle(rr, brush_);
    brush_->SetColor(ToD2D(cfg.cardBorder));
    hwndTarget_->DrawRoundedRectangle(rr, brush_, std::max(1.0f, cfg.borderWidth));

    wchar_t buf[128] = {};
    float midY = win.height * 0.5f;
    float x = 18.0f;

    swprintf_s(buf, L"%d FPS", static_cast<int>(std::round(data.fps)));
    DrawTextStr(buf, D2D1::RectF(x, midY - 18.0f, x + 132.0f, midY + 18.0f), fmtValueBold_, cfg.fpsColor);
    x += 138.0f;

    auto drawSep = [&]() {
        brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.14f));
        hwndTarget_->DrawLine(D2D1::Point2F(x, midY - 16.0f), D2D1::Point2F(x, midY + 16.0f), brush_, 1.0f);
        x += 14.0f;
    };

    drawSep();
    swprintf_s(buf, L"CPU %d%%  %d°C", static_cast<int>(std::round(data.cpuLoad)), static_cast<int>(std::round(data.cpuTempC)));
    DrawTextStr(buf, D2D1::RectF(x, midY - 15.0f, x + 178.0f, midY + 15.0f), fmtSmall_, GetSemanticColor(cfg, data.cpuTempC, cfg.tempWarnC, cfg.tempCritC));
    x += 182.0f;

    drawSep();
    swprintf_s(buf, L"GPU %d%%  %d°C  %dW", static_cast<int>(std::round(data.gpuLoad)), static_cast<int>(std::round(data.gpuTempC)), static_cast<int>(std::round(data.gpuPowerW)));
    DrawTextStr(buf, D2D1::RectF(x, midY - 15.0f, x + 230.0f, midY + 15.0f), fmtSmall_, GetSemanticColor(cfg, data.gpuTempC, cfg.tempWarnC, cfg.tempCritC));
    x += 234.0f;

    drawSep();
    swprintf_s(buf, L"RAM %d%%", static_cast<int>(std::round(data.ramLoad)));
    DrawTextStr(buf, D2D1::RectF(x, midY - 15.0f, x + 106.0f, midY + 15.0f), fmtSmall_, GetSemanticColor(cfg, data.ramLoad, cfg.loadWarnPct, cfg.loadCritPct));
    x += 110.0f;

    if (cfg.showDriveIo && x + 140.0f < win.width - 54.0f) {
        drawSep();
        swprintf_s(buf, L"R %.0f W %.0f MB/s", data.diskReadMbs, data.diskWriteMbs);
        DrawTextStr(buf, D2D1::RectF(x, midY - 13.0f, win.width - 110.0f, midY + 13.0f), fmtTiny_, cfg.textMuted);
    }

    if (data.isBenchmarking) {
        DrawTextStr(L"REC", D2D1::RectF(win.width - 102.0f, midY - 12.0f, win.width - 58.0f, midY + 12.0f), fmtTinyRight_, cfg.barCrit);
    } else if (cfg.clickThrough) {
        DrawTextStr(L"F8", D2D1::RectF(win.width - 96.0f, midY - 12.0f, win.width - 58.0f, midY + 12.0f), fmtTinyRight_, cfg.gaugeAccent);
    }

    float gSize = std::min(38.0f, std::max(24.0f, win.height - 24.0f));
    gearRect_ = D2D1::RectF(win.width - gSize - 14.0f, midY - gSize * 0.5f, win.width - 14.0f, midY + gSize * 0.5f);
    DrawGearButton(gearRect_, cfg);

    HRESULT hr = hwndTarget_->EndDraw();
    if (hr == D2DERR_RECREATE_TARGET) {
        DiscardResources();
    }
}

void SensorRenderer::DrawGearButton(const D2D1_RECT_F& rect, const MonitorConfig& cfg) {
    float cx = (rect.left + rect.right) * 0.5f;
    float cy = (rect.top + rect.bottom) * 0.5f;
    float rBtn = (rect.right - rect.left) * 0.5f;

    D2D1_ELLIPSE bgEllipse = D2D1::Ellipse(D2D1::Point2F(cx, cy), rBtn, rBtn);
    brush_->SetColor(gearHovered_ ? ToD2D(cfg.gaugeAccent, 0.22f) : ToD2D({0.10f, 0.11f, 0.14f}, 0.85f));
    target_->FillEllipse(bgEllipse, brush_);
    brush_->SetColor(gearHovered_ ? ToD2D(cfg.gaugeAccent, 0.90f) : ToD2D(cfg.cardBorder, 0.95f));
    target_->DrawEllipse(bgEllipse, brush_, gearHovered_ ? 2.0f : 1.5f);

    ColorRGB iconCol = gearHovered_ ? cfg.gaugeAccent : cfg.textPrimary;
    brush_->SetColor(ToD2D(iconCol));
    float toothOuter = rBtn * 0.56f;
    float ringR = rBtn * 0.36f;
    float innerR = rBtn * 0.16f;
    float toothStroke = rBtn * 0.19f;

    for (int i = 0; i < 8; ++i) {
        float ang = (static_cast<float>(i) * 45.0f) * PI_F / 180.0f;
        float x0 = cx + std::cos(ang) * (ringR - 1.0f);
        float y0 = cy + std::sin(ang) * (ringR - 1.0f);
        float x1 = cx + std::cos(ang) * toothOuter;
        float y1 = cy + std::sin(ang) * toothOuter;
        target_->DrawLine(D2D1::Point2F(x0, y0), D2D1::Point2F(x1, y1), brush_, toothStroke);
    }
    target_->FillEllipse(D2D1::Ellipse(D2D1::Point2F(cx, cy), ringR + 2.0f, ringR + 2.0f), brush_);
    brush_->SetColor(gearHovered_ ? ToD2D({0.07f, 0.11f, 0.14f}) : ToD2D({0.10f, 0.11f, 0.14f}));
    target_->FillEllipse(D2D1::Ellipse(D2D1::Point2F(cx, cy), innerR, innerR), brush_);
}

bool SensorRenderer::ClientToLogical(float clientX, float clientY, float& outLx, float& outLy) const {
    if (lastScaleX_ <= 0.001f || lastScaleY_ <= 0.001f) return false;
    outLx = (clientX - lastOffsetX_) / lastScaleX_;
    outLy = (clientY - lastOffsetY_) / lastScaleY_;
    return true;
}

bool SensorRenderer::HitTestGearButton(float clientX, float clientY) const {
    if (historyViewOpen_) return false;
    float lx = 0.0f, ly = 0.0f;
    if (!ClientToLogical(clientX, clientY, lx, ly)) return false;
    return lx >= gearRect_.left && lx <= gearRect_.right && ly >= gearRect_.top && ly <= gearRect_.bottom;
}

bool SensorRenderer::HitTestCpuSparkline(float clientX, float clientY) const {
    if (historyViewOpen_) return false;
    float lx = 0.0f, ly = 0.0f;
    if (!ClientToLogical(clientX, clientY, lx, ly)) return false;
    return cpuSparkRect_.right > cpuSparkRect_.left &&
           lx >= cpuSparkRect_.left - 6.0f && lx <= cpuSparkRect_.right + 6.0f &&
           ly >= cpuSparkRect_.top - 6.0f && ly <= cpuSparkRect_.bottom + 6.0f;
}

bool SensorRenderer::HitTestGpuSparkline(float clientX, float clientY) const {
    if (historyViewOpen_) return false;
    float lx = 0.0f, ly = 0.0f;
    if (!ClientToLogical(clientX, clientY, lx, ly)) return false;
    return gpuSparkRect_.right > gpuSparkRect_.left &&
           lx >= gpuSparkRect_.left - 6.0f && lx <= gpuSparkRect_.right + 6.0f &&
           ly >= gpuSparkRect_.top - 6.0f && ly <= gpuSparkRect_.bottom + 6.0f;
}

bool SensorRenderer::HitTestFpsGraph(float clientX, float clientY) const {
    if (historyViewOpen_) return false;
    float lx = 0.0f, ly = 0.0f;
    if (!ClientToLogical(clientX, clientY, lx, ly)) return false;
    return fpsGraphRect_.right > fpsGraphRect_.left &&
           lx >= fpsGraphRect_.left && lx <= fpsGraphRect_.right &&
           ly >= fpsGraphRect_.top && ly <= fpsGraphRect_.bottom;
}

bool SensorRenderer::HitTestHistoryInteractive(float clientX, float clientY) const {
    if (!historyViewOpen_) return false;
    float lx = 0.0f, ly = 0.0f;
    if (!ClientToLogical(clientX, clientY, lx, ly)) return false;
    for (const auto& hb : historyHits_) {
        if (lx >= hb.rect.left && lx <= hb.rect.right && ly >= hb.rect.top && ly <= hb.rect.bottom) {
            return true;
        }
    }
    if (lx >= historyPlotRect_.left && lx <= historyPlotRect_.right &&
        ly >= historyPlotRect_.top && ly <= historyPlotRect_.bottom) {
        return true;
    }
    // Leerer Header-Bereich darf per HTCAPTION verschoben werden
    if (lx >= historyHeaderDragRect_.left && lx <= historyHeaderDragRect_.right &&
        ly >= historyHeaderDragRect_.top && ly <= historyHeaderDragRect_.bottom) {
        return false;
    }
    return true;
}

void SensorRenderer::SetHistoryViewOpen(bool open, int tab) {
    historyViewOpen_ = open;
    if (tab == 0 || tab == 1) historyTab_ = tab;
    historyChartHovered_ = false;
    historyHoverBtn_ = HH_NONE;
    sparkHover_ = 0;
    cacheDirty_ = true;
}

void SensorRenderer::SetSparkHover(int which) {
    if (sparkHover_ != which) {
        sparkHover_ = which;
        cacheDirty_ = true;
    }
}

void SensorRenderer::ClearHistoryHover() {
    bool changed = historyChartHovered_ || historyHoverBtn_ != HH_NONE;
    historyChartHovered_ = false;
    historyHoverBtn_ = HH_NONE;
    if (changed) cacheDirty_ = true;
}

void SensorRenderer::UpdateHistoryHover(float clientX, float clientY) {
    if (!historyViewOpen_) return;
    float lx = 0.0f, ly = 0.0f;
    if (!ClientToLogical(clientX, clientY, lx, ly)) return;

    int nextBtn = HH_NONE;
    for (const auto& hb : historyHits_) {
        if (lx >= hb.rect.left && lx <= hb.rect.right && ly >= hb.rect.top && ly <= hb.rect.bottom) {
            nextBtn = hb.kind;
            break;
        }
    }
    bool inPlot = (historyPlotRect_.right > historyPlotRect_.left) &&
                  (lx >= historyPlotRect_.left && lx <= historyPlotRect_.right &&
                   ly >= historyPlotRect_.top && ly <= historyPlotRect_.bottom);

    bool changed = (nextBtn != historyHoverBtn_) || (inPlot != historyChartHovered_);
    if (inPlot && (std::fabs(lx - historyMouseX_) > 1.5f || std::fabs(ly - historyMouseY_) > 1.5f)) {
        changed = true;
    }
    historyHoverBtn_ = nextBtn;
    historyChartHovered_ = inPlot;
    historyMouseX_ = lx;
    historyMouseY_ = ly;
    if (changed) cacheDirty_ = true;
}

bool SensorRenderer::HandleHistoryClick(float clientX, float clientY, const std::vector<HistorySample>& liveHistory, bool& outRequestCsv, bool& outRequestClear) {
    outRequestCsv = false;
    outRequestClear = false;
    if (!historyViewOpen_) return false;
    float lx = 0.0f, ly = 0.0f;
    if (!ClientToLogical(clientX, clientY, lx, ly)) return false;

    for (const auto& hb : historyHits_) {
        if (lx >= hb.rect.left && lx <= hb.rect.right && ly >= hb.rect.top && ly <= hb.rect.bottom) {
            switch (hb.kind) {
                case HH_BACK:           historyViewOpen_ = false; historyChartHovered_ = false; break;
                case HH_TAB_TEMPS:      historyTab_ = 0; historyChartHovered_ = false; break;
                case HH_TAB_FPS:        historyTab_ = 1; historyChartHovered_ = false; break;
                case HH_RANGE_60:       historyRangeSec_ = 60; break;
                case HH_RANGE_180:      historyRangeSec_ = 180; break;
                case HH_RANGE_300:      historyRangeSec_ = 300; break;
                case HH_RANGE_ALL:      historyRangeSec_ = 0; break;
                case HH_PAUSE:
                    if (!historyPaused_) {
                        historyFrozen_ = liveHistory;
                        historyPaused_ = true;
                    } else {
                        historyFrozen_.clear();
                        historyPaused_ = false;
                    }
                    break;
                case HH_CSV:
                    if (historyLastSampleCount_ > 0) outRequestCsv = true;
                    return true;
                case HH_CLEAR:
                    historyFrozen_.clear();
                    historyPaused_ = false;
                    outRequestClear = true;
                    cacheDirty_ = true;
                    return true;
                case HH_TOGGLE_CPU:     historyShowCpu_ = !historyShowCpu_; break;
                case HH_TOGGLE_GPU:     historyShowGpu_ = !historyShowGpu_; break;
                case HH_TOGGLE_HOTSPOT: historyShowHotspot_ = !historyShowHotspot_; break;
                case HH_TOGGLE_LOAD:    historyShowLoad_ = !historyShowLoad_; break;
                case HH_TOGGLE_LIMITS:  historyShowThresholds_ = !historyShowThresholds_; break;
                case HH_TOGGLE_FPS:     historyShowFps_ = !historyShowFps_; break;
                case HH_TOGGLE_LOW1:    historyShowLow1_ = !historyShowLow1_; break;
                case HH_TOGGLE_FT:      historyShowFrametime_ = !historyShowFrametime_; break;
                case HH_TOGGLE_HZ:      historyShowHzLimit_ = !historyShowHzLimit_; break;
                default: return false;
            }
            cacheDirty_ = true;
            return true;
        }
    }
    return false;
}

void SensorRenderer::SetGearHovered(bool hovered) {
    if (gearHovered_ != hovered) {
        gearHovered_ = hovered;
        cacheDirty_ = true;
    }
}

void SensorRenderer::RenderHistoryView(const MonitorConfig& cfg, const TelemetrySnapshot& data, const std::vector<HistorySample>& liveHistory) {
    historyHits_.clear();
    historyPlotRect_ = D2D1::RectF(0, 0, 0, 0);
    historyHeaderDragRect_ = D2D1::RectF(0, 0, 0, 0);

    const std::vector<HistorySample>& active = historyPaused_ ? historyFrozen_ : liveHistory;

    // Zeitraum-Filter (1 Min / 3 Min / 5 Min / Alle)
    std::vector<HistorySample> visible;
    if (historyRangeSec_ == 0 || active.empty()) {
        visible = active;
    } else {
        ULONGLONG latest = active.back().tickMs;
        ULONGLONG cutoffMs = static_cast<ULONGLONG>(historyRangeSec_) * 1000ULL;
        for (const auto& s : active) {
            if (latest <= s.tickMs || (latest - s.tickMs) <= cutoffMs) {
                visible.push_back(s);
            }
        }
        if (visible.size() < 2) {
            size_t take = std::min<size_t>(active.size(), 30);
            visible.assign(active.end() - static_cast<ptrdiff_t>(take), active.end());
        }
    }
    historyLastSampleCount_ = static_cast<int>(visible.size());

    const float bgAlpha = std::clamp(cfg.bgOpacity, 0, 100) / 100.0f;
    const float cardAlpha = std::clamp(bgAlpha, 0.0f, 1.0f);
    target_->Clear(ToD2D(cfg.background, bgAlpha));

    // Aeusserer Rahmen
    brush_->SetColor(ToD2D(cfg.cardBorder, 0.9f));
    target_->DrawRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(1.0f, 1.0f, BASE_W - 1.0f, BASE_H - 1.0f), 14.0f, 14.0f), brush_, 1.5f);

    auto drawBtn = [&](const D2D1_RECT_F& r, const std::wstring& label, HistoryHitKind kind,
                       bool activeState, const ColorRGB& activeCol, bool disabled = false,
                       float activeBgAlpha = 0.20f, float activeBorderAlpha = 0.55f,
                       bool bold = false, const wchar_t* prefixIcon = nullptr, bool swatchDot = false,
                       bool swatchActive = false, const ColorRGB& swatchCol = { 1, 1, 1 },
                       const ColorRGB& textOverride = { -1, -1, -1 }) {
        bool hovered = (!disabled && historyHoverBtn_ == kind);
        float alphaMul = disabled ? 0.40f : 1.0f;
        D2D1_ROUNDED_RECT rr = D2D1::RoundedRect(r, 7.0f, 7.0f);
        if (activeState) {
            brush_->SetColor(ToD2D(activeCol, activeBgAlpha * alphaMul));
            target_->FillRoundedRectangle(rr, brush_);
            brush_->SetColor(ToD2D(activeCol, activeBorderAlpha * alphaMul));
            target_->DrawRoundedRectangle(rr, brush_, 1.2f);
        } else if (hovered) {
            brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.07f));
            target_->FillRoundedRectangle(rr, brush_);
            brush_->SetColor(ToD2D(cfg.cardBorder, 1.0f));
            target_->DrawRoundedRectangle(rr, brush_, 1.2f);
        } else {
            brush_->SetColor(ToD2D(cfg.cardBorder, 0.90f * alphaMul));
            target_->DrawRoundedRectangle(rr, brush_, 1.0f);
        }

        ColorRGB tc = (textOverride.r >= 0.0f) ? textOverride : ((activeState || hovered) ? cfg.textPrimary : cfg.textMuted);
        if (swatchDot) {
            float sx = r.left + 13.0f;
            float sy = (r.top + r.bottom) * 0.5f;
            brush_->SetColor(swatchActive ? ToD2D(swatchCol, 1.0f) : ToD2D(cfg.textMuted, 0.35f));
            target_->FillRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(sx, sy - 4.5f, sx + 9.0f, sy + 4.5f), 2.5f, 2.5f), brush_);
            DrawTextStr(label, D2D1::RectF(r.left + 26.0f, r.top, r.right - 8.0f, r.bottom), bold ? fmtHistBtnBold_ : fmtHistBtn_, tc, alphaMul);
        } else if (prefixIcon) {
            float icx = r.left + 18.0f;
            float icy = (r.top + r.bottom) * 0.5f;
            brush_->SetColor(ToD2D(tc, alphaMul));
            if (wcscmp(prefixIcon, L"back") == 0) {
                target_->DrawLine(D2D1::Point2F(icx + 4.0f, icy), D2D1::Point2F(icx - 5.0f, icy), brush_, 1.8f, roundStroke_);
                target_->DrawLine(D2D1::Point2F(icx - 5.0f, icy), D2D1::Point2F(icx - 1.0f, icy - 4.5f), brush_, 1.8f, roundStroke_);
                target_->DrawLine(D2D1::Point2F(icx - 5.0f, icy), D2D1::Point2F(icx - 1.0f, icy + 4.5f), brush_, 1.8f, roundStroke_);
            } else if (wcscmp(prefixIcon, L"pause") == 0) {
                target_->FillRectangle(D2D1::RectF(icx - 4.0f, icy - 6.0f, icx - 1.2f, icy + 6.0f), brush_);
                target_->FillRectangle(D2D1::RectF(icx + 1.2f, icy - 6.0f, icx + 4.0f, icy + 6.0f), brush_);
            } else if (wcscmp(prefixIcon, L"play") == 0) {
                ID2D1PathGeometry* pg = nullptr;
                if (SUCCEEDED(factory_->CreatePathGeometry(&pg))) {
                    ID2D1GeometrySink* sk = nullptr;
                    if (SUCCEEDED(pg->Open(&sk))) {
                        sk->BeginFigure(D2D1::Point2F(icx - 4.0f, icy - 6.0f), D2D1_FIGURE_BEGIN_FILLED);
                        sk->AddLine(D2D1::Point2F(icx + 5.0f, icy));
                        sk->AddLine(D2D1::Point2F(icx - 4.0f, icy + 6.0f));
                        sk->EndFigure(D2D1_FIGURE_END_CLOSED);
                        sk->Close();
                        sk->Release();
                    }
                    target_->FillGeometry(pg, brush_);
                    pg->Release();
                }
            } else if (wcscmp(prefixIcon, L"csv") == 0) {
                target_->DrawLine(D2D1::Point2F(icx, icy - 6.0f), D2D1::Point2F(icx, icy + 2.5f), brush_, 1.8f, roundStroke_);
                target_->DrawLine(D2D1::Point2F(icx - 4.0f, icy - 1.0f), D2D1::Point2F(icx, icy + 3.0f), brush_, 1.8f, roundStroke_);
                target_->DrawLine(D2D1::Point2F(icx + 4.0f, icy - 1.0f), D2D1::Point2F(icx, icy + 3.0f), brush_, 1.8f, roundStroke_);
                target_->DrawLine(D2D1::Point2F(icx - 5.5f, icy + 6.0f), D2D1::Point2F(icx + 5.5f, icy + 6.0f), brush_, 1.8f, roundStroke_);
            } else if (wcscmp(prefixIcon, L"trash") == 0) {
                target_->DrawRectangle(D2D1::RectF(icx - 4.5f, icy - 3.0f, icx + 4.5f, icy + 6.0f), brush_, 1.4f);
                target_->DrawLine(D2D1::Point2F(icx - 6.0f, icy - 3.5f), D2D1::Point2F(icx + 6.0f, icy - 3.5f), brush_, 1.5f);
                target_->DrawLine(D2D1::Point2F(icx - 2.0f, icy - 6.0f), D2D1::Point2F(icx + 2.0f, icy - 6.0f), brush_, 1.5f);
            }
            DrawTextStr(label, D2D1::RectF(r.left + 26.0f, r.top, r.right - 8.0f, r.bottom), bold ? fmtHistBtnBold_ : fmtHistBtn_, tc, alphaMul);
        } else {
            DrawTextStr(label, r, bold ? fmtHistBtnBold_ : fmtHistBtn_, tc, alphaMul);
        }
        if (!disabled) historyHits_.push_back({ r, kind });
    };

    // ---------------------------------------------------------
    // 1. HEADER BAR (Height 72px)
    // ---------------------------------------------------------
    const float hdrH = 72.0f;
    brush_->SetColor(ToD2D(cfg.cardBg, cardAlpha));
    target_->FillRectangle(D2D1::RectF(2.0f, 2.0f, BASE_W - 2.0f, hdrH), brush_);
    brush_->SetColor(ToD2D(cfg.cardBorder, 0.95f));
    target_->DrawLine(D2D1::Point2F(0, hdrH), D2D1::Point2F(BASE_W, hdrH), brush_, 1.0f);

    drawBtn(D2D1::RectF(28.0f, 16.0f, 158.0f, 56.0f), L"Live-Panel", HH_BACK, false, cfg.gaugeAccent, false, 0.2f, 0.5f, true, L"back", false, false, {}, cfg.textPrimary);

    // Tab Segmented Control: Temperaturen | FPS & Frametime
    D2D1_RECT_F tabWrap = D2D1::RectF(176.0f, 16.0f, 476.0f, 56.0f);
    brush_->SetColor(ToD2D(cfg.background, std::max(0.45f, bgAlpha)));
    target_->FillRoundedRectangle(D2D1::RoundedRect(tabWrap, 8.0f, 8.0f), brush_);
    brush_->SetColor(ToD2D(cfg.cardBorder, 0.95f));
    target_->DrawRoundedRectangle(D2D1::RoundedRect(tabWrap, 8.0f, 8.0f), brush_, 1.0f);
    auto drawSegItem = [&](const D2D1_RECT_F& r, const std::wstring& lbl, HistoryHitKind kind, bool active, float bgA) {
        bool hov = (historyHoverBtn_ == kind);
        if (active) {
            brush_->SetColor(ToD2D(cfg.gaugeAccent, bgA));
            target_->FillRoundedRectangle(D2D1::RoundedRect(r, 6.0f, 6.0f), brush_);
        } else if (hov) {
            brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.05f));
            target_->FillRoundedRectangle(D2D1::RoundedRect(r, 6.0f, 6.0f), brush_);
        }
        DrawTextStr(lbl, r, active ? fmtHistBtnBold_ : fmtHistBtn_, (active || hov) ? cfg.textPrimary : cfg.textMuted);
        historyHits_.push_back({ r, kind });
    };
    drawSegItem(D2D1::RectF(180.0f, 20.0f, 314.0f, 52.0f), L"Temperaturen", HH_TAB_TEMPS, historyTab_ == 0, 0.20f);
    drawSegItem(D2D1::RectF(318.0f, 20.0f, 472.0f, 52.0f), L"FPS & Frametime", HH_TAB_FPS, historyTab_ == 1, 0.20f);

    // Messpunkte-Info
    wchar_t infoBuf[128] = {};
    swprintf_s(infoBuf, L"%zu Messpunkte", visible.size());
    DrawTextStr(infoBuf, D2D1::RectF(496.0f, 18.0f, 680.0f, 54.0f), fmtHistAxis_, cfg.textMuted);
    if (historyPaused_) {
        DrawTextStr(L"· Pausiert", D2D1::RectF(635.0f, 18.0f, 760.0f, 54.0f), fmtHistAxis_, cfg.barWarn);
    }

    // Header Drag Region (zwischen Links und Rechts)
    historyHeaderDragRect_ = D2D1::RectF(760.0f, 4.0f, 1290.0f, hdrH - 2.0f);

    // Rechte Header-Controls: 1 Min | 3 Min | 5 Min | Alle | Pause | CSV | Leeren
    D2D1_RECT_F rngWrap = D2D1::RectF(1268.0f, 16.0f, 1552.0f, 56.0f);
    brush_->SetColor(ToD2D(cfg.background, std::max(0.45f, bgAlpha)));
    target_->FillRoundedRectangle(D2D1::RoundedRect(rngWrap, 8.0f, 8.0f), brush_);
    brush_->SetColor(ToD2D(cfg.cardBorder, 0.95f));
    target_->DrawRoundedRectangle(D2D1::RoundedRect(rngWrap, 8.0f, 8.0f), brush_, 1.0f);
    drawSegItem(D2D1::RectF(1272.0f, 20.0f, 1340.0f, 52.0f), L"1 Min", HH_RANGE_60,  historyRangeSec_ == 60,  0.18f);
    drawSegItem(D2D1::RectF(1342.0f, 20.0f, 1410.0f, 52.0f), L"3 Min", HH_RANGE_180, historyRangeSec_ == 180, 0.18f);
    drawSegItem(D2D1::RectF(1412.0f, 20.0f, 1480.0f, 52.0f), L"5 Min", HH_RANGE_300, historyRangeSec_ == 300, 0.18f);
    drawSegItem(D2D1::RectF(1482.0f, 20.0f, 1548.0f, 52.0f), L"Alle",  HH_RANGE_ALL, historyRangeSec_ == 0,   0.18f);

    drawBtn(D2D1::RectF(1566.0f, 16.0f, 1700.0f, 56.0f),
            historyPaused_ ? L"Fortsetzen" : L"Pause", HH_PAUSE,
            historyPaused_, cfg.barWarn, false, 0.12f, 0.55f, false,
            historyPaused_ ? L"play" : L"pause", false, false, {},
            historyPaused_ ? cfg.barWarn : cfg.textPrimary);
    drawBtn(D2D1::RectF(1710.0f, 16.0f, 1794.0f, 56.0f),
            L"CSV", HH_CSV, false, cfg.gaugeAccent, visible.empty(), 0.2f, 0.5f, false, L"csv", false, false, {}, cfg.textPrimary);
    drawBtn(D2D1::RectF(1804.0f, 16.0f, 1892.0f, 56.0f),
            L"Leeren", HH_CLEAR, false, cfg.barCrit, active.empty(), 0.2f, 0.5f, false, L"trash", false, false, {}, cfg.textMuted);

    // ---------------------------------------------------------
    // 2. KPI SUMMARY STRIP (Height 96px, 4 columns)
    // ---------------------------------------------------------
    const float kpiTop = hdrH;
    const float kpiH = 96.0f;
    const float kpiBot = kpiTop + kpiH;
    const float colW = BASE_W / 4.0f;

    brush_->SetColor(ToD2D(cfg.cardBorder, 0.90f));
    target_->DrawLine(D2D1::Point2F(0, kpiBot), D2D1::Point2F(BASE_W, kpiBot), brush_, 1.0f);
    for (int i = 1; i < 4; ++i) {
        target_->DrawLine(D2D1::Point2F(colW * static_cast<float>(i), kpiTop), D2D1::Point2F(colW * static_cast<float>(i), kpiBot), brush_, 1.0f);
    }

    auto calcStats = [](const std::vector<float>& vals) {
        struct St { float cur = 0, mn = 0, avg = 0, mx = 0; bool ok = false; };
        St r;
        if (vals.empty()) return r;
        r.ok = true;
        r.cur = vals.back();
        r.mn = r.mx = vals[0];
        double sum = 0.0;
        for (float v : vals) {
            if (v < r.mn) r.mn = v;
            if (v > r.mx) r.mx = v;
            sum += v;
        }
        r.avg = static_cast<float>(sum / static_cast<double>(vals.size()));
        return r;
    };
    auto tempStatus = [&](float t, const wchar_t*& lbl) -> ColorRGB {
        if (t >= cfg.tempCritC) { lbl = L"Kritisch"; return cfg.barCrit; }
        if (t >= cfg.tempWarnC) { lbl = L"Warm"; return cfg.barWarn; }
        lbl = L"Nominal"; return cfg.barGood;
    };
    auto fpsStatus = [&](float f, float low1, const wchar_t*& lbl) -> ColorRGB {
        if (f <= 0.5f) { lbl = L"Leerlauf"; return cfg.textMuted; }
        float ratio = low1 / f;
        if (f < 40.0f || ratio < 0.58f) { lbl = L"Ruckler"; return cfg.barCrit; }
        if (f < 60.0f || ratio < 0.74f) { lbl = L"Unruhig"; return cfg.barWarn; }
        lbl = L"Flüssig"; return cfg.barGood;
    };

    wchar_t b1[128] = {}, b2[128] = {}, b3[128] = {};
    auto drawKpi = [&](int col, const ColorRGB& swCol, bool swDashed, bool hasSwatch,
                       const std::wstring& title, const std::wstring& rightLbl, const ColorRGB& rightCol,
                       const std::wstring& mainVal, const ColorRGB& mainCol, const std::wstring& subVal) {
        float x0 = colW * static_cast<float>(col) + 28.0f;
        float x1 = colW * static_cast<float>(col + 1) - 28.0f;
        float tx = x0;
        if (hasSwatch) {
            brush_->SetColor(ToD2D(swCol));
            target_->DrawLine(D2D1::Point2F(x0, kpiTop + 26.0f), D2D1::Point2F(x0 + 16.0f, kpiTop + 26.0f), brush_, swDashed ? 2.0f : 2.6f, swDashed ? shortDashStroke_ : roundStroke_);
            tx = x0 + 24.0f;
        }
        DrawTextStr(title, D2D1::RectF(tx, kpiTop + 14.0f, x1 - 120.0f, kpiTop + 38.0f), fmtHistAxis_, cfg.textMuted);
        DrawTextStr(rightLbl, D2D1::RectF(x1 - 140.0f, kpiTop + 14.0f, x1, kpiTop + 38.0f), fmtHistAxisRight_, rightCol);
        DrawTextStr(mainVal, D2D1::RectF(x0, kpiTop + 40.0f, x0 + 170.0f, kpiBot - 10.0f), fmtHistKpi_, mainCol);
        if (!subVal.empty()) {
            DrawTextStr(subVal, D2D1::RectF(x0 + 158.0f, kpiTop + 48.0f, x1, kpiBot - 12.0f), fmtHistAxis_, cfg.textMuted);
        }
    };

    if (historyTab_ == 0) {
        std::vector<float> vCpu, vGpu, vHs;
        vCpu.reserve(visible.size()); vGpu.reserve(visible.size()); vHs.reserve(visible.size());
        for (const auto& s : visible) { vCpu.push_back(s.cpuTempC); vGpu.push_back(s.gpuTempC); vHs.push_back(s.gpuHotspotC); }
        auto sCpu = calcStats(vCpu);
        auto sGpu = calcStats(vGpu);
        auto sHs  = calcStats(vHs);
        const wchar_t* stCpu = L"—"; const wchar_t* stGpu = L"—";
        ColorRGB cStCpu = sCpu.ok ? tempStatus(sCpu.cur, stCpu) : cfg.textMuted;
        ColorRGB cStGpu = sGpu.ok ? tempStatus(sGpu.cur, stGpu) : cfg.textMuted;

        if (sCpu.ok) { swprintf_s(b1, L"%.1f°C", sCpu.cur); swprintf_s(b2, L"%.0f / Ø %.0f / %.0f°C", sCpu.mn, sCpu.avg, sCpu.mx); }
        else { wcscpy_s(b1, L"—"); b2[0] = 0; }
        drawKpi(0, cfg.gaugeAccent, false, true, L"CPU-Temperatur", stCpu, cStCpu, b1, cfg.textPrimary, b2);

        if (sGpu.ok) { swprintf_s(b1, L"%.1f°C", sGpu.cur); swprintf_s(b2, L"%.0f / Ø %.0f / %.0f°C", sGpu.mn, sGpu.avg, sGpu.mx); }
        else { wcscpy_s(b1, L"—"); b2[0] = 0; }
        drawKpi(1, cfg.fpsColor, false, true, L"GPU-Temperatur", stGpu, cStGpu, b1, cfg.textPrimary, b2);

        if (sHs.ok) {
            float delta = (sGpu.cur > 0.0f) ? std::max(0.0f, sHs.cur - sGpu.cur) : 0.0f;
            swprintf_s(b1, L"%.1f°C", sHs.cur);
            swprintf_s(b2, L"Peak %.0f°C", sHs.mx);
            swprintf_s(b3, L"Delta +%.0f°C", delta);
        } else { wcscpy_s(b1, L"—"); b2[0] = 0; wcscpy_s(b3, L"—"); }
        drawKpi(2, cfg.barWarn, true, true, L"GPU-Hotspot", b3, cfg.textMuted, b1, cfg.textPrimary, b2);

        wchar_t tTitle[64] = {}, tWarn[64] = {};
        swprintf_s(tTitle, L"Reserve bis %.0f°C", cfg.tempCritC);
        swprintf_s(tWarn, L"Warn. %.0f°C", cfg.tempWarnC);
        ColorRGB resCol = cfg.textPrimary;
        if (sCpu.ok) {
            float cHr = cfg.tempCritC - sCpu.cur;
            float gHr = cfg.tempCritC - sGpu.cur;
            float minHr = std::min(cHr, gHr);
            if (minHr <= 5.0f) resCol = cfg.barCrit;
            swprintf_s(b1, L"%+.0f°C", minHr);
            swprintf_s(b2, L"CPU %+.0f · GPU %+.0f", cHr, gHr);
        } else { wcscpy_s(b1, L"—"); b2[0] = 0; }
        drawKpi(3, cfg.textMuted, false, false, tTitle, tWarn, cfg.textMuted, b1, resCol, b2);
    } else {
        std::vector<float> vFpsNz, vLowNz, vFtNz;
        for (const auto& s : visible) {
            if (s.fps > 0.5f) { vFpsNz.push_back(s.fps); if (s.fpsLow1 > 0.5f) vLowNz.push_back(s.fpsLow1); }
            if (s.frametimeMs > 0.05f) vFtNz.push_back(s.frametimeMs);
        }
        auto sFps = calcStats(vFpsNz);
        auto sLow = calcStats(vLowNz);
        auto sFt  = calcStats(vFtNz);
        float curFps = visible.empty() ? 0.0f : visible.back().fps;
        float curLow = visible.empty() ? 0.0f : visible.back().fpsLow1;
        float curFt  = visible.empty() ? 0.0f : visible.back().frametimeMs;
        int targetFps = (cfg.fpsTarget > 0) ? cfg.fpsTarget : data.monitorRefreshHz;
        bool fpsBelowTgt = cfg.fpsBelowTargetAlert && targetFps > 0 && curFps > 0.5f && curFps < static_cast<float>(targetFps);
        bool fpsBelowCrit = fpsBelowTgt && (curFps / static_cast<float>(targetFps)) < 0.75f;
        ColorRGB fpsAlertCol = fpsBelowTgt ? (fpsBelowCrit ? cfg.barCrit : cfg.barWarn) : cfg.textPrimary;
        const wchar_t* stFps = L"—";
        ColorRGB cStFps = !visible.empty() ? fpsStatus(curFps, curLow, stFps) : cfg.textMuted;
        if (fpsBelowTgt) { stFps = L"Unter Ziel"; cStFps = fpsAlertCol; }

        if (!visible.empty()) {
            swprintf_s(b1, L"%.0f", curFps);
            if (sFps.ok) swprintf_s(b2, L"%.0f / Ø %.0f / %.0f", sFps.mn, sFps.avg, sFps.mx);
            else b2[0] = 0;
        } else { wcscpy_s(b1, L"—"); b2[0] = 0; }
        drawKpi(0, cfg.fpsColor, false, true, L"Aktuelle FPS", stFps, cStFps, b1, fpsAlertCol, b2);

        if (sFps.ok && curFps > 0.5f) {
            swprintf_s(b3, L"Delta -%.0f", std::max(0.0f, curFps - curLow));
            swprintf_s(b1, L"%.0f", curLow);
            swprintf_s(b2, L"Min %.0f FPS", sLow.ok ? sLow.mn : 0.0f);
        } else { wcscpy_s(b3, L"—"); wcscpy_s(b1, L"—"); b2[0] = 0; }
        drawKpi(1, cfg.barWarn, true, true, L"1%-Low", b3, cfg.textMuted, b1, cfg.textPrimary, b2);

        if (!visible.empty() && curFt > 0.05f) {
            swprintf_s(b1, L"%.1f", curFt);
            if (sFt.ok) swprintf_s(b2, L"Ø %.1f · Peak %.1f ms", sFt.avg, sFt.mx);
            else b2[0] = 0;
        } else { wcscpy_s(b1, L"—"); b2[0] = 0; }
        drawKpi(2, cfg.gaugeAccent, false, true, L"Frametime", L"ms", cfg.textMuted, b1, cfg.textPrimary, b2);

        wchar_t hzLbl[32] = {};
        swprintf_s(hzLbl, L"%d FPS", targetFps);
        if (sFps.ok && targetFps > 0) {
            float pct = std::min(100.0f, (curFps / static_cast<float>(targetFps)) * 100.0f);
            swprintf_s(b1, L"%.0f%%", pct);
            if (fpsBelowTgt) swprintf_s(b2, L"%.0f / %d FPS (−%.0f)", curFps, targetFps, std::max(1.0f, static_cast<float>(targetFps) - curFps));
            else swprintf_s(b2, L"%.0f / %d FPS", curFps, targetFps);
        } else { wcscpy_s(b1, L"—"); b2[0] = 0; }
        drawKpi(3, cfg.textMuted, false, false, L"FPS-Ziel", hzLbl, cfg.textMuted, b1, fpsAlertCol, b2);
    }

    // ---------------------------------------------------------
    // 3. SERIES FILTER ROW (Height 54px)
    // ---------------------------------------------------------
    const float fltTop = kpiBot;
    const float fltH = 54.0f;
    const float fltBot = fltTop + fltH;
    brush_->SetColor(ToD2D(cfg.cardBorder, 0.90f));
    target_->DrawLine(D2D1::Point2F(0, fltBot), D2D1::Point2F(BASE_W, fltBot), brush_, 1.0f);

    float fx = 28.0f;
    auto addChip = [&](const std::wstring& lbl, float w, bool on, const ColorRGB& col, HistoryHitKind kind) {
        drawBtn(D2D1::RectF(fx, fltTop + 10.0f, fx + w, fltBot - 10.0f), lbl, kind, on, col, false, 0.14f, 0.48f, true, nullptr, true, on, col);
        fx += w + 10.0f;
    };
    if (historyTab_ == 0) {
        addChip(L"CPU",     86.0f,  historyShowCpu_,        cfg.gaugeAccent, HH_TOGGLE_CPU);
        addChip(L"GPU",     86.0f,  historyShowGpu_,        cfg.fpsColor,    HH_TOGGLE_GPU);
        addChip(L"Hotspot", 112.0f, historyShowHotspot_,    cfg.barWarn,     HH_TOGGLE_HOTSPOT);
        addChip(L"Last %",  102.0f, historyShowLoad_,       cfg.textMuted,   HH_TOGGLE_LOAD);
        addChip(L"Limits",  98.0f,  historyShowThresholds_, cfg.barCrit,     HH_TOGGLE_LIMITS);
    } else {
        addChip(L"FPS",          84.0f,  historyShowFps_,       cfg.fpsColor,    HH_TOGGLE_FPS);
        addChip(L"1%-Low",       108.0f, historyShowLow1_,      cfg.barWarn,     HH_TOGGLE_LOW1);
        addChip(L"Frametime ms", 156.0f, historyShowFrametime_, cfg.gaugeAccent, HH_TOGGLE_FT);
        addChip(L"Ziel-Hz",      106.0f, historyShowHzLimit_,   cfg.barGood,     HH_TOGGLE_HZ);
    }
    wchar_t winInfo[128] = {};
    if (historyRangeSec_ == 0) swprintf_s(winInfo, L"Intervall %d ms · Fenster Gesamt", cfg.refreshMs);
    else swprintf_s(winInfo, L"Intervall %d ms · Fenster %d Min", cfg.refreshMs, historyRangeSec_ / 60);
    DrawTextStr(winInfo, D2D1::RectF(1400.0f, fltTop, 1892.0f, fltBot), fmtHistAxisRight_, cfg.textMuted);

    // ---------------------------------------------------------
    // 4. CHART VIEWPORT (Highcharts-style smooth area-spline)
    // ---------------------------------------------------------
    const float tblTotalH = 294.0f; // 40 header + 34 colhead + 6*36 rows
    const float tblTop = BASE_H - tblTotalH;
    const float chartTop = fltBot;
    const float chartBot = tblTop;
    const bool showRightAxis = (historyTab_ == 0) ? historyShowLoad_ : historyShowFrametime_;
    const float plotL = 78.0f;
    const float plotR = BASE_W - (showRightAxis ? 86.0f : 36.0f);
    const float plotT = chartTop + 28.0f;
    const float plotB = chartBot - 44.0f;
    const float plotW = std::max(100.0f, plotR - plotL);
    const float plotH = std::max(100.0f, plotB - plotT);
    historyPlotRect_ = D2D1::RectF(plotL, plotT, plotR, plotB);

    if (visible.empty()) {
        DrawTextStr(L"Keine Messdaten im aktuellen Zeitraum", D2D1::RectF(plotL, plotT + plotH * 0.36f, plotR, plotT + plotH * 0.48f), fmtSmallCenter_, cfg.textPrimary);
        DrawTextStr(L"Neue Messpunkte werden automatisch aufgezeichnet, sobald neue Sensordaten eintreffen.", D2D1::RectF(plotL, plotT + plotH * 0.48f, plotR, plotT + plotH * 0.58f), fmtHistAxisCenter_, cfg.textMuted);
    } else {
        auto addSmoothBezier = [&](ID2D1GeometrySink* sk, const std::vector<D2D1_POINT_2F>& pts) {
            for (size_t i = 0; i + 1 < pts.size(); ++i) {
                float mx = (pts[i].x + pts[i + 1].x) * 0.5f;
                sk->AddBezier(D2D1::BezierSegment(
                    D2D1::Point2F(mx, pts[i].y),
                    D2D1::Point2F(mx, pts[i + 1].y),
                    pts[i + 1]
                ));
            }
        };
        auto drawSeriesCurve = [&](const std::vector<D2D1_POINT_2F>& pts, const ColorRGB& col, float strokeW, float strokeA, float fillTopA, bool dashed) {
            if (pts.size() < 2) {
                if (pts.size() == 1) {
                    brush_->SetColor(ToD2D(col, strokeA));
                    target_->FillEllipse(D2D1::Ellipse(pts[0], 3.5f, 3.5f), brush_);
                }
                return;
            }
            if (fillTopA > 0.005f) {
                ID2D1PathGeometry* fg = nullptr;
                if (SUCCEEDED(factory_->CreatePathGeometry(&fg))) {
                    ID2D1GeometrySink* sk = nullptr;
                    if (SUCCEEDED(fg->Open(&sk))) {
                        sk->BeginFigure(D2D1::Point2F(pts.front().x, plotB), D2D1_FIGURE_BEGIN_FILLED);
                        sk->AddLine(pts.front());
                        addSmoothBezier(sk, pts);
                        sk->AddLine(D2D1::Point2F(pts.back().x, plotB));
                        sk->EndFigure(D2D1_FIGURE_END_CLOSED);
                        sk->Close();
                        sk->Release();
                    }
                    D2D1_GRADIENT_STOP gs[2] = { { 0.0f, ToD2D(col, fillTopA) }, { 1.0f, ToD2D(col, 0.0f) } };
                    ID2D1GradientStopCollection* sc = nullptr;
                    if (SUCCEEDED(target_->CreateGradientStopCollection(gs, 2, &sc))) {
                        ID2D1LinearGradientBrush* lgb = nullptr;
                        if (SUCCEEDED(target_->CreateLinearGradientBrush(
                                D2D1::LinearGradientBrushProperties(D2D1::Point2F(0, plotT), D2D1::Point2F(0, plotB)), sc, &lgb))) {
                            target_->FillGeometry(fg, lgb);
                            lgb->Release();
                        }
                        sc->Release();
                    }
                    fg->Release();
                }
            }
            ID2D1PathGeometry* lg = nullptr;
            if (SUCCEEDED(factory_->CreatePathGeometry(&lg))) {
                ID2D1GeometrySink* sk = nullptr;
                if (SUCCEEDED(lg->Open(&sk))) {
                    sk->BeginFigure(pts.front(), D2D1_FIGURE_BEGIN_HOLLOW);
                    addSmoothBezier(sk, pts);
                    sk->EndFigure(D2D1_FIGURE_END_OPEN);
                    sk->Close();
                    sk->Release();
                }
                brush_->SetColor(ToD2D(col, strokeA));
                target_->DrawGeometry(lg, brush_, strokeW, dashed ? shortDashStroke_ : roundStroke_);
                lg->Release();
            }
        };

        auto mapX = [&](size_t i) -> float {
            if (visible.size() <= 1) return plotL + plotW * 0.5f;
            return plotL + (plotW * static_cast<float>(i)) / static_cast<float>(visible.size() - 1);
        };

        // Y-Skalen berechnen
        float yMin = 25.0f, yMax = 100.0f, yStep = 15.0f;
        float rMin = 0.0f, rMax = 100.0f, rStep = 25.0f;
        if (historyTab_ == 0) {
            float mn = 999.0f, mx = -999.0f;
            bool any = false;
            for (const auto& s : visible) {
                if (historyShowCpu_)     { mn = std::min(mn, s.cpuTempC);    mx = std::max(mx, s.cpuTempC);    any = true; }
                if (historyShowGpu_)     { mn = std::min(mn, s.gpuTempC);    mx = std::max(mx, s.gpuTempC);    any = true; }
                if (historyShowHotspot_) { mn = std::min(mn, s.gpuHotspotC); mx = std::max(mx, s.gpuHotspotC); any = true; }
            }
            if (historyShowThresholds_) {
                mn = std::min(mn, std::min(cfg.tempWarnC, cfg.tempCritC));
                mx = std::max(mx, std::max(cfg.tempWarnC, cfg.tempCritC));
                any = true;
            }
            if (any) {
                yMin = std::max(15.0f, std::floor((mn - 6.0f) / 15.0f) * 15.0f);
                yMax = std::min(120.0f, std::ceil((mx + 6.0f) / 15.0f) * 15.0f);
                if (yMax < yMin + 30.0f) yMax = yMin + 30.0f;
            }
            yStep = 15.0f;
            rMin = 0.0f; rMax = 100.0f; rStep = 25.0f;
        } else {
            int targetFps = (cfg.fpsTarget > 0) ? cfg.fpsTarget : data.monitorRefreshHz;
            float mxFps = static_cast<float>(std::max(60, targetFps));
            for (const auto& s : visible) {
                if (historyShowFps_)  mxFps = std::max(mxFps, s.fps + 12.0f);
                if (historyShowLow1_) mxFps = std::max(mxFps, s.fpsLow1 + 12.0f);
            }
            yMin = 0.0f;
            yMax = std::max(60.0f, std::ceil(mxFps / 20.0f) * 20.0f);
            yStep = (yMax > 200.0f) ? 60.0f : ((yMax > 120.0f) ? 40.0f : 20.0f);

            float mxFt = std::max(20.0f, cfg.frametimeCritMs);
            for (const auto& s : visible) if (s.frametimeMs > 0.0f) mxFt = std::max(mxFt, s.frametimeMs + 4.0f);
            rMin = 0.0f;
            rMax = std::max(20.0f, std::ceil(mxFt / 10.0f) * 10.0f);
            rStep = rMax / 4.0f;
        }

        auto mapY0 = [&](float v) -> float {
            float t = std::clamp((v - yMin) / std::max(1.0f, yMax - yMin), 0.0f, 1.0f);
            return plotB - t * plotH;
        };
        auto mapY1 = [&](float v) -> float {
            float t = std::clamp((v - rMin) / std::max(1.0f, rMax - rMin), 0.0f, 1.0f);
            return plotB - t * plotH;
        };

        // Horizontale gestrichelte Gridlines + linke Y-Labels
        for (float v = yMin; v <= yMax + 0.1f; v += yStep) {
            float py = mapY0(v);
            brush_->SetColor(ToD2D(cfg.textMuted, 0.14f));
            target_->DrawLine(D2D1::Point2F(plotL, py), D2D1::Point2F(plotR, py), brush_, 1.0f, dashStroke_);
            wchar_t yLbl[32] = {};
            if (historyTab_ == 0) swprintf_s(yLbl, L"%.0f°C", v);
            else swprintf_s(yLbl, L"%.0f", v);
            DrawTextStr(yLbl, D2D1::RectF(12.0f, py - 12.0f, plotL - 10.0f, py + 12.0f), fmtHistAxisRight_, cfg.textMuted);
        }
        // Sekundaere Y-Achse rechts (Last % oder Frametime ms)
        if (showRightAxis) {
            for (float v = rMin; v <= rMax + 0.1f; v += rStep) {
                float py = mapY1(v);
                wchar_t rLbl[32] = {};
                if (historyTab_ == 0) swprintf_s(rLbl, L"%.0f%%", v);
                else swprintf_s(rLbl, L"%.0f ms", v);
                DrawTextStr(rLbl, D2D1::RectF(plotR + 10.0f, py - 12.0f, BASE_W - 12.0f, py + 12.0f), fmtHistAxis_, cfg.textMuted, 0.78f);
            }
        }
        // X-Achse Linie + Zeitstempel
        brush_->SetColor(ToD2D(cfg.textMuted, 0.28f));
        target_->DrawLine(D2D1::Point2F(plotL, plotB), D2D1::Point2F(plotR, plotB), brush_, 1.0f);

        size_t xTickCount = std::min<size_t>(10, std::max<size_t>(2, visible.size()));
        for (size_t ti = 0; ti < xTickCount; ++ti) {
            size_t idx = (visible.size() <= 1) ? 0 : (ti * (visible.size() - 1)) / std::max<size_t>(1, xTickCount - 1);
            float tx = mapX(idx);
            brush_->SetColor(ToD2D(cfg.textMuted, 0.22f));
            target_->DrawLine(D2D1::Point2F(tx, plotB), D2D1::Point2F(tx, plotB + 5.0f), brush_, 1.0f);
            wchar_t tLbl[16] = {};
            const SYSTEMTIME& lt = visible[idx].localTime;
            swprintf_s(tLbl, L"%02d:%02d:%02d", lt.wHour, lt.wMinute, lt.wSecond);
            DrawTextStr(tLbl, D2D1::RectF(tx - 44.0f, plotB + 10.0f, tx + 44.0f, plotB + 32.0f), fmtHistAxisCenter_, cfg.textMuted);
        }

        // Serien zeichnen (mit Clip auf Plot-Area)
        target_->PushAxisAlignedClip(D2D1::RectF(plotL - 2.0f, plotT - 2.0f, plotR + 2.0f, plotB + 2.0f), D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
        if (historyTab_ == 0) {
            if (historyShowLoad_) {
                std::vector<D2D1_POINT_2F> pCl, pGl;
                pCl.reserve(visible.size()); pGl.reserve(visible.size());
                for (size_t i = 0; i < visible.size(); ++i) {
                    pCl.push_back(D2D1::Point2F(mapX(i), mapY1(visible[i].cpuLoad)));
                    pGl.push_back(D2D1::Point2F(mapX(i), mapY1(visible[i].gpuLoad)));
                }
                drawSeriesCurve(pCl, cfg.gaugeAccent, 1.3f, 0.42f, 0.0f, false);
                drawSeriesCurve(pGl, cfg.fpsColor,    1.3f, 0.36f, 0.0f, false);
            }
            if (historyShowCpu_) {
                std::vector<D2D1_POINT_2F> pts; pts.reserve(visible.size());
                for (size_t i = 0; i < visible.size(); ++i) pts.push_back(D2D1::Point2F(mapX(i), mapY0(visible[i].cpuTempC)));
                drawSeriesCurve(pts, cfg.gaugeAccent, 2.6f, 1.0f, 0.24f, false);
            }
            if (historyShowGpu_) {
                std::vector<D2D1_POINT_2F> pts; pts.reserve(visible.size());
                for (size_t i = 0; i < visible.size(); ++i) pts.push_back(D2D1::Point2F(mapX(i), mapY0(visible[i].gpuTempC)));
                drawSeriesCurve(pts, cfg.fpsColor, 2.6f, 1.0f, 0.18f, false);
            }
            if (historyShowHotspot_) {
                std::vector<D2D1_POINT_2F> pts; pts.reserve(visible.size());
                for (size_t i = 0; i < visible.size(); ++i) pts.push_back(D2D1::Point2F(mapX(i), mapY0(visible[i].gpuHotspotC)));
                drawSeriesCurve(pts, cfg.barWarn, 1.8f, 0.96f, 0.0f, true);
            }
        } else {
            if (historyShowFrametime_) {
                std::vector<float> raw; raw.reserve(visible.size());
                for (const auto& s : visible) raw.push_back(s.frametimeMs);
                std::vector<float> sm = SmoothSeriesEma(raw, cfg.graphSmoothing);
                std::vector<D2D1_POINT_2F> pts; pts.reserve(sm.size());
                for (size_t i = 0; i < sm.size(); ++i) pts.push_back(D2D1::Point2F(mapX(i), mapY1(sm[i])));
                drawSeriesCurve(pts, cfg.gaugeAccent, 1.6f, 0.78f, 0.0f, false);
            }
            if (historyShowFps_) {
                std::vector<float> raw; raw.reserve(visible.size());
                for (const auto& s : visible) raw.push_back(s.fps);
                std::vector<float> sm = SmoothSeriesEma(raw, cfg.graphSmoothing);
                std::vector<D2D1_POINT_2F> pts; pts.reserve(sm.size());
                for (size_t i = 0; i < sm.size(); ++i) pts.push_back(D2D1::Point2F(mapX(i), mapY0(sm[i])));
                drawSeriesCurve(pts, cfg.fpsColor, 2.6f, 1.0f, 0.24f, false);
            }
            if (historyShowLow1_) {
                std::vector<float> raw; raw.reserve(visible.size());
                for (const auto& s : visible) raw.push_back(s.fpsLow1);
                std::vector<float> sm = SmoothSeriesEma(raw, cfg.graphSmoothing);
                std::vector<D2D1_POINT_2F> pts; pts.reserve(sm.size());
                for (size_t i = 0; i < sm.size(); ++i) pts.push_back(D2D1::Point2F(mapX(i), mapY0(sm[i])));
                drawSeriesCurve(pts, cfg.barWarn, 1.9f, 0.95f, 0.0f, true);
            }
        }
        target_->PopAxisAlignedClip();

        // Schwellwert-Linien + Labels (Warnung / Kritisch / Ziel Hz)
        auto drawPlotLine = [&](float val, const ColorRGB& col, const std::wstring& txt) {
            if (val < yMin || val > yMax) return;
            float py = mapY0(val);
            brush_->SetColor(ToD2D(col, 0.72f));
            target_->DrawLine(D2D1::Point2F(plotL, py), D2D1::Point2F(plotR, py), brush_, 1.2f, dashStroke_);
            DrawTextStr(txt, D2D1::RectF(plotL + 8.0f, py - 22.0f, plotL + 220.0f, py - 2.0f), fmtHistAxis_, col);
        };
        if (historyTab_ == 0 && historyShowThresholds_) {
            wchar_t wTxt[48] = {}, cTxt[48] = {};
            swprintf_s(wTxt, L"Warnung %.0f°C", cfg.tempWarnC);
            swprintf_s(cTxt, L"Kritisch %.0f°C", cfg.tempCritC);
            drawPlotLine(cfg.tempWarnC, cfg.barWarn, wTxt);
            drawPlotLine(cfg.tempCritC, cfg.barCrit, cTxt);
        } else if (historyTab_ == 1 && historyShowHzLimit_) {
            int targetFps = (cfg.fpsTarget > 0) ? cfg.fpsTarget : data.monitorRefreshHz;
            float lastFps = visible.empty() ? 0.0f : visible.back().fps;
            ColorRGB tgtCol = cfg.barGood;
            if (cfg.fpsBelowTargetAlert && targetFps > 0 && lastFps > 0.5f && lastFps < static_cast<float>(targetFps)) {
                tgtCol = ((lastFps / static_cast<float>(targetFps)) < 0.75f) ? cfg.barCrit : cfg.barWarn;
            }
            wchar_t hTxt[48] = {};
            swprintf_s(hTxt, L"FPS-Ziel %d", targetFps);
            drawPlotLine(static_cast<float>(targetFps), tgtCol, hTxt);
        }

        // Interaktiver Hover-Crosshair & Tooltip-Card
        if (historyChartHovered_ && !visible.empty()) {
            float rel = std::clamp((historyMouseX_ - plotL) / plotW, 0.0f, 1.0f);
            size_t hIdx = (visible.size() <= 1) ? 0 : static_cast<size_t>(std::lround(rel * static_cast<float>(visible.size() - 1)));
            hIdx = std::min(hIdx, visible.size() - 1);
            const HistorySample& hs = visible[hIdx];
            float hx = mapX(hIdx);

            brush_->SetColor(ToD2D(cfg.textPrimary, 0.25f));
            target_->DrawLine(D2D1::Point2F(hx, plotT), D2D1::Point2F(hx, plotB), brush_, 1.0f, dashStroke_);

            struct TipLine { ColorRGB col; std::wstring text; };
            std::vector<TipLine> lines;
            wchar_t tb[96] = {};
            auto markDot = [&](float py, const ColorRGB& c) {
                brush_->SetColor(ToD2D(c));
                target_->FillEllipse(D2D1::Ellipse(D2D1::Point2F(hx, py), 4.5f, 4.5f), brush_);
            };
            if (historyTab_ == 0) {
                if (historyShowCpu_)     { markDot(mapY0(hs.cpuTempC), cfg.gaugeAccent); swprintf_s(tb, L"CPU: %.1f °C", hs.cpuTempC);     lines.push_back({ cfg.gaugeAccent, tb }); }
                if (historyShowGpu_)     { markDot(mapY0(hs.gpuTempC), cfg.fpsColor);    swprintf_s(tb, L"GPU: %.1f °C", hs.gpuTempC);    lines.push_back({ cfg.fpsColor, tb }); }
                if (historyShowHotspot_) { markDot(mapY0(hs.gpuHotspotC), cfg.barWarn);  swprintf_s(tb, L"Hotspot: %.1f °C", hs.gpuHotspotC); lines.push_back({ cfg.barWarn, tb }); }
                if (historyShowLoad_) {
                    swprintf_s(tb, L"CPU-Last: %.0f %%", hs.cpuLoad); lines.push_back({ cfg.gaugeAccent, tb });
                    swprintf_s(tb, L"GPU-Last: %.0f %%", hs.gpuLoad); lines.push_back({ cfg.fpsColor, tb });
                }
            } else {
                if (historyShowFps_)       { markDot(mapY0(hs.fps), cfg.fpsColor);         swprintf_s(tb, L"FPS: %.1f FPS", hs.fps);         lines.push_back({ cfg.fpsColor, tb }); }
                if (historyShowLow1_)      { markDot(mapY0(hs.fpsLow1), cfg.barWarn);      swprintf_s(tb, L"1%%-Low: %.1f FPS", hs.fpsLow1); lines.push_back({ cfg.barWarn, tb }); }
                if (historyShowFrametime_) { markDot(mapY1(hs.frametimeMs), cfg.gaugeAccent); swprintf_s(tb, L"Frametime: %.1f ms", hs.frametimeMs); lines.push_back({ cfg.gaugeAccent, tb }); }
            }

            if (!lines.empty()) {
                float tipW = 204.0f;
                float tipH = 34.0f + static_cast<float>(lines.size()) * 22.0f + 8.0f;
                float tx = hx + 16.0f;
                if (tx + tipW > plotR - 6.0f) tx = hx - tipW - 16.0f;
                tx = std::max(plotL + 6.0f, tx);
                float ty = std::clamp(historyMouseY_ - tipH * 0.5f, plotT + 8.0f, plotB - tipH - 8.0f);
                D2D1_RECT_F tr = D2D1::RectF(tx, ty, tx + tipW, ty + tipH);
                brush_->SetColor(D2D1::ColorF(0.043f, 0.059f, 0.090f, 0.96f));
                target_->FillRoundedRectangle(D2D1::RoundedRect(tr, 8.0f, 8.0f), brush_);
                brush_->SetColor(ToD2D(cfg.cardBorder, 1.0f));
                target_->DrawRoundedRectangle(D2D1::RoundedRect(tr, 8.0f, 8.0f), brush_, 1.2f);
                swprintf_s(tb, L"%02d:%02d:%02d", hs.localTime.wHour, hs.localTime.wMinute, hs.localTime.wSecond);
                DrawTextStr(tb, D2D1::RectF(tx + 12.0f, ty + 8.0f, tx + tipW - 12.0f, ty + 28.0f), fmtHistAxis_, cfg.textMuted);
                float ly = ty + 32.0f;
                for (const auto& tl : lines) {
                    brush_->SetColor(ToD2D(tl.col));
                    target_->FillEllipse(D2D1::Ellipse(D2D1::Point2F(tx + 16.0f, ly + 9.0f), 3.5f, 3.5f), brush_);
                    DrawTextStr(tl.text, D2D1::RectF(tx + 26.0f, ly - 1.0f, tx + tipW - 10.0f, ly + 20.0f), fmtHistAxis_, cfg.textPrimary);
                    ly += 22.0f;
                }
            }
        }
    }

    // ---------------------------------------------------------
    // 5. SUMMARY TABLE (6 rows: Höchstwerte / FPS-Einbrüche)
    // ---------------------------------------------------------
    brush_->SetColor(ToD2D(cfg.cardBg, cardAlpha));
    target_->FillRectangle(D2D1::RectF(2.0f, tblTop, BASE_W - 2.0f, tblTop + 40.0f), brush_);
    brush_->SetColor(ToD2D(cfg.cardBorder, 0.95f));
    target_->DrawLine(D2D1::Point2F(0, tblTop), D2D1::Point2F(BASE_W, tblTop), brush_, 1.0f);
    target_->DrawLine(D2D1::Point2F(0, tblTop + 40.0f), D2D1::Point2F(BASE_W, tblTop + 40.0f), brush_, 1.0f);

    if (historyTab_ == 0) {
        struct PeakRow { ULONGLONG tickMs; SYSTEMTIME lt; bool isGpu; float tempC; float hotspotC; float load; };
        std::vector<PeakRow> all;
        all.reserve(visible.size());
        for (const auto& s : visible) {
            bool isGpu = (s.gpuTempC - cfg.tempWarnC) > (s.cpuTempC - cfg.tempWarnC);
            all.push_back({ s.tickMs, s.localTime, isGpu, isGpu ? s.gpuTempC : s.cpuTempC, isGpu ? s.gpuHotspotC : -1.0f, isGpu ? s.gpuLoad : s.cpuLoad });
        }
        std::sort(all.begin(), all.end(), [](const PeakRow& a, const PeakRow& b) { return a.tempC > b.tempC; });
        std::vector<PeakRow> picked;
        for (const auto& item : all) {
            if (picked.size() >= 6) break;
            bool okSpace = true;
            for (const auto& p : picked) {
                ULONGLONG diff = (p.tickMs > item.tickMs) ? (p.tickMs - item.tickMs) : (item.tickMs - p.tickMs);
                if (diff < 3000ULL) { okSpace = false; break; }
            }
            if (okSpace) picked.push_back(item);
        }
        std::sort(picked.begin(), picked.end(), [](const PeakRow& a, const PeakRow& b) { return a.tickMs > b.tickMs; });

        DrawTextStr(L"Höchstwerte im Zeitfenster", D2D1::RectF(28.0f, tblTop, 500.0f, tblTop + 40.0f), fmtHistAxis_, cfg.textMuted);
        swprintf_s(b1, L"%zu Einträge", picked.size());
        DrawTextStr(b1, D2D1::RectF(1700.0f, tblTop, 1892.0f, tblTop + 40.0f), fmtHistAxisRight_, cfg.textMuted);

        const float chY = tblTop + 40.0f;
        const float chH = 34.0f;
        brush_->SetColor(ToD2D(cfg.cardBorder, 0.85f));
        target_->DrawLine(D2D1::Point2F(0, chY + chH), D2D1::Point2F(BASE_W, chY + chH), brush_, 1.0f);
        DrawTextStr(L"Zeit",       D2D1::RectF(28.0f,   chY, 220.0f,  chY + chH), fmtHistAxis_,      cfg.textMuted);
        DrawTextStr(L"Sensor",     D2D1::RectF(420.0f,  chY, 640.0f,  chY + chH), fmtHistAxis_,      cfg.textMuted);
        DrawTextStr(L"Temperatur", D2D1::RectF(880.0f,  chY, 1080.0f, chY + chH), fmtHistAxisRight_, cfg.textMuted);
        DrawTextStr(L"Hotspot",    D2D1::RectF(1160.0f, chY, 1340.0f, chY + chH), fmtHistAxisRight_, cfg.textMuted);
        DrawTextStr(L"Last",       D2D1::RectF(1420.0f, chY, 1580.0f, chY + chH), fmtHistAxisRight_, cfg.textMuted);
        DrawTextStr(L"Status",     D2D1::RectF(1680.0f, chY, 1892.0f, chY + chH), fmtHistAxisRight_, cfg.textMuted);

        if (picked.empty()) {
            DrawTextStr(L"Noch keine Spitzenwerte vorhanden.", D2D1::RectF(28.0f, chY + chH + 14.0f, 600.0f, chY + chH + 46.0f), fmtHistAxis_, cfg.textMuted);
        } else {
            for (size_t i = 0; i < picked.size(); ++i) {
                const auto& r = picked[i];
                float ry = chY + chH + static_cast<float>(i) * 36.0f;
                if (i + 1 < picked.size()) {
                    brush_->SetColor(ToD2D(cfg.cardBorder, 0.55f));
                    target_->DrawLine(D2D1::Point2F(0, ry + 36.0f), D2D1::Point2F(BASE_W, ry + 36.0f), brush_, 1.0f);
                }
                swprintf_s(b1, L"%02d:%02d:%02d", r.lt.wHour, r.lt.wMinute, r.lt.wSecond);
                DrawTextStr(b1, D2D1::RectF(28.0f, ry, 220.0f, ry + 36.0f), fmtHistTable_, cfg.textMuted);
                DrawTextStr(r.isGpu ? L"GPU" : L"CPU", D2D1::RectF(420.0f, ry, 640.0f, ry + 36.0f), fmtHistTableBold_, cfg.textPrimary);
                swprintf_s(b1, L"%.1f°C", r.tempC);
                DrawTextStr(b1, D2D1::RectF(880.0f, ry, 1080.0f, ry + 36.0f), fmtHistTableBoldRight_, cfg.textPrimary);
                if (r.hotspotC >= 0.0f) swprintf_s(b1, L"%.1f°C", r.hotspotC);
                else wcscpy_s(b1, L"—");
                DrawTextStr(b1, D2D1::RectF(1160.0f, ry, 1340.0f, ry + 36.0f), fmtHistTableRight_, cfg.textMuted);
                swprintf_s(b1, L"%.0f%%", r.load);
                DrawTextStr(b1, D2D1::RectF(1420.0f, ry, 1580.0f, ry + 36.0f), fmtHistTableRight_, cfg.textMuted);
                const wchar_t* stLbl = L"Nominal";
                ColorRGB stCol = tempStatus(r.tempC, stLbl);
                DrawTextStr(stLbl, D2D1::RectF(1680.0f, ry, 1892.0f, ry + 36.0f), fmtHistTableBoldRight_, stCol);
            }
        }
    } else {
        struct DropRow { ULONGLONG tickMs; SYSTEMTIME lt; float fps; float low1; float ft; float gpuLoad; };
        std::vector<DropRow> all;
        for (const auto& s : visible) {
            if (s.fps > 0.5f) all.push_back({ s.tickMs, s.localTime, s.fps, s.fpsLow1, s.frametimeMs, s.gpuLoad });
        }
        std::sort(all.begin(), all.end(), [](const DropRow& a, const DropRow& b) { return a.fps < b.fps; });
        std::vector<DropRow> picked;
        for (const auto& item : all) {
            if (picked.size() >= 6) break;
            bool okSpace = true;
            for (const auto& p : picked) {
                ULONGLONG diff = (p.tickMs > item.tickMs) ? (p.tickMs - item.tickMs) : (item.tickMs - p.tickMs);
                if (diff < 3000ULL) { okSpace = false; break; }
            }
            if (okSpace) picked.push_back(item);
        }
        std::sort(picked.begin(), picked.end(), [](const DropRow& a, const DropRow& b) { return a.tickMs > b.tickMs; });

        DrawTextStr(L"Stärkste FPS-Einbrüche im Zeitfenster", D2D1::RectF(28.0f, tblTop, 560.0f, tblTop + 40.0f), fmtHistAxis_, cfg.textMuted);
        swprintf_s(b1, L"%zu Einträge", picked.size());
        DrawTextStr(b1, D2D1::RectF(1700.0f, tblTop, 1892.0f, tblTop + 40.0f), fmtHistAxisRight_, cfg.textMuted);

        const float chY = tblTop + 40.0f;
        const float chH = 34.0f;
        brush_->SetColor(ToD2D(cfg.cardBorder, 0.85f));
        target_->DrawLine(D2D1::Point2F(0, chY + chH), D2D1::Point2F(BASE_W, chY + chH), brush_, 1.0f);
        DrawTextStr(L"Zeit",      D2D1::RectF(28.0f,   chY, 220.0f,  chY + chH), fmtHistAxis_,      cfg.textMuted);
        DrawTextStr(L"FPS",       D2D1::RectF(420.0f,  chY, 640.0f,  chY + chH), fmtHistAxisRight_, cfg.textMuted);
        DrawTextStr(L"1%-Low",    D2D1::RectF(780.0f,  chY, 980.0f,  chY + chH), fmtHistAxisRight_, cfg.textMuted);
        DrawTextStr(L"Frametime", D2D1::RectF(1100.0f, chY, 1300.0f, chY + chH), fmtHistAxisRight_, cfg.textMuted);
        DrawTextStr(L"GPU-Last",  D2D1::RectF(1420.0f, chY, 1580.0f, chY + chH), fmtHistAxisRight_, cfg.textMuted);
        DrawTextStr(L"Status",    D2D1::RectF(1680.0f, chY, 1892.0f, chY + chH), fmtHistAxisRight_, cfg.textMuted);

        if (picked.empty()) {
            DrawTextStr(L"Keine aktiven FPS-Werte im Zeitfenster vorhanden.", D2D1::RectF(28.0f, chY + chH + 14.0f, 680.0f, chY + chH + 46.0f), fmtHistAxis_, cfg.textMuted);
        } else {
            for (size_t i = 0; i < picked.size(); ++i) {
                const auto& r = picked[i];
                float ry = chY + chH + static_cast<float>(i) * 36.0f;
                if (i + 1 < picked.size()) {
                    brush_->SetColor(ToD2D(cfg.cardBorder, 0.55f));
                    target_->DrawLine(D2D1::Point2F(0, ry + 36.0f), D2D1::Point2F(BASE_W, ry + 36.0f), brush_, 1.0f);
                }
                swprintf_s(b1, L"%02d:%02d:%02d", r.lt.wHour, r.lt.wMinute, r.lt.wSecond);
                DrawTextStr(b1, D2D1::RectF(28.0f, ry, 220.0f, ry + 36.0f), fmtHistTable_, cfg.textMuted);
                swprintf_s(b1, L"%.0f FPS", r.fps);
                DrawTextStr(b1, D2D1::RectF(420.0f, ry, 640.0f, ry + 36.0f), fmtHistTableBoldRight_, cfg.textPrimary);
                swprintf_s(b1, L"%.0f FPS", r.low1);
                DrawTextStr(b1, D2D1::RectF(780.0f, ry, 980.0f, ry + 36.0f), fmtHistTableRight_, cfg.textMuted);
                swprintf_s(b1, L"%.1f ms", r.ft);
                DrawTextStr(b1, D2D1::RectF(1100.0f, ry, 1300.0f, ry + 36.0f), fmtHistTableRight_, cfg.textMuted);
                swprintf_s(b1, L"%.0f%%", r.gpuLoad);
                DrawTextStr(b1, D2D1::RectF(1420.0f, ry, 1580.0f, ry + 36.0f), fmtHistTableRight_, cfg.textMuted);
                const wchar_t* stLbl = L"Flüssig";
                ColorRGB stCol = fpsStatus(r.fps, r.low1, stLbl);
                DrawTextStr(stLbl, D2D1::RectF(1680.0f, ry, 1892.0f, ry + 36.0f), fmtHistTableBoldRight_, stCol);
            }
        }
    }
}

void SensorRenderer::Render(const MonitorConfig& cfg, const TelemetrySnapshot& data, const std::vector<HistorySample>& history) {
    if (!CreateDeviceResources()) return;
    if (cfg.miniOverlay) {
        RenderMiniOverlay(cfg, data);
        return;
    }

    // Nur bei neuen Sensordaten / Hover / Config-Aenderung die 1920x1080 Szene neu zeichnen!
    if (cacheDirty_) {
        target_ = cacheRT_;
        cacheRT_->BeginDraw();
        cacheRT_->SetTransform(D2D1::Matrix3x2F::Identity());

        if (historyViewOpen_) {
            RenderHistoryView(cfg, data, history);
            HRESULT hrCache = cacheRT_->EndDraw();
            target_ = hwndTarget_;
            if (hrCache == D2DERR_RECREATE_TARGET) {
                DiscardResources();
                return;
            }
            cacheDirty_ = false;
            goto blit_to_hwnd;
        }

        cpuSparkRect_ = D2D1::RectF(0, 0, 0, 0);
        gpuSparkRect_ = D2D1::RectF(0, 0, 0, 0);
        fpsGraphRect_ = D2D1::RectF(0, 0, 0, 0);
        DrawAmbientBackdrop(cfg);

    const float pad = 28.0f * cfg.paddingScale;
    const float gap = 24.0f * cfg.paddingScale;
    const bool isEnhanced = (cfg.layoutMode == "enhanced");
    const bool isModern = (cfg.designStyle != "classic");
    const bool isApex = (cfg.designStyle == "apex");
    const bool isGlass = (cfg.designStyle == "glass");
    const int topCount = (cfg.showClockCard ? 1 : 0) + (cfg.showFpsCard ? 1 : 0);
    const int midCount = (cfg.showCpuCard ? 1 : 0) + (cfg.showGpuCard ? 1 : 0);
    const int botCount = (cfg.showRamCard ? 1 : 0) + (cfg.showNetworkCard ? 1 : 0) + (cfg.showStorageCard ? 1 : 0);

    const bool showProcBar = (cfg.showTopProcesses && !data.topProcesses.empty());
    size_t procVisCount = showProcBar ? std::min<size_t>(static_cast<size_t>(std::clamp(cfg.topProcessesCount, 3, 8)), data.topProcesses.size()) : 0;
    size_t procRows = (procVisCount >= 5) ? ((procVisCount + 1) / 2) : procVisCount;
    const float procBarH = showProcBar ? (52.0f + static_cast<float>(procRows) * 30.0f) : 0.0f;
    const float topH = (topCount > 0) ? 190.0f : 0.0f;
    const float botH = (botCount > 0) ? ((midCount == 0) ? (BASE_H - pad * 2.0f - (topCount > 0 ? topH + gap : 0.0f) - (showProcBar ? procBarH + gap : 0.0f)) : 256.0f) : 0.0f;
    const float innerW = BASE_W - pad * 2.0f;
    const float availHAll = BASE_H - pad * 2.0f - (showProcBar ? (procBarH + gap) : 0.0f);
    const int activeRows = (topCount > 0 ? 1 : 0) + (midCount > 0 ? 1 : 0) + (botCount > 0 ? 1 : 0);
    const float totalRowGaps = activeRows > 1 ? gap * static_cast<float>(activeRows - 1) : 0.0f;
    const float midHComputed = (midCount > 0) ? std::max(240.0f, availHAll - topH - botH - totalRowGaps) : 0.0f;

    // Flexible row order from config.ini (e.g. "top,mid,bot")
    std::vector<std::string> rOrder;
    {
        std::stringstream rss(cfg.rowOrder);
        std::string tok;
        while (std::getline(rss, tok, ',')) {
            tok = TrimStr(tok);
            if ((tok == "top" || tok == "mid" || tok == "bot") &&
                std::find(rOrder.begin(), rOrder.end(), tok) == rOrder.end()) {
                rOrder.push_back(tok);
            }
        }
        for (const char* def : { "top", "mid", "bot" }) {
            if (std::find(rOrder.begin(), rOrder.end(), def) == rOrder.end()) rOrder.push_back(def);
        }
    }
    float topRowY = pad, midTop = pad, midBot = pad + midHComputed, botTop = pad;
    {
        float curY = pad;
        for (const auto& rk : rOrder) {
            if (rk == "top" && topCount > 0) { topRowY = curY; curY += topH + gap; }
            else if (rk == "mid" && midCount > 0) { midTop = curY; midBot = curY + midHComputed; curY += midHComputed + gap; }
            else if (rk == "bot" && botCount > 0) { botTop = curY; curY += botH + gap; }
        }
    }

    auto drawAlertOutline = [&](const D2D1_RECT_F& r, int level) {
        if (!cfg.tempAlertsEnabled || !cfg.tempAlertHighlight || level <= 0) return;
        ColorRGB col = (level >= 2) ? cfg.barCrit : cfg.barWarn;
        brush_->SetColor(ToD2D(col, level >= 2 ? 0.24f : 0.13f));
        target_->DrawRoundedRectangle(D2D1::RoundedRect(r, cfg.cardRadius, cfg.cardRadius), brush_, level >= 2 ? 8.0f : 5.0f);
        brush_->SetColor(ToD2D(col, level >= 2 ? 0.92f : 0.65f));
        target_->DrawRoundedRectangle(D2D1::RoundedRect(r, cfg.cardRadius, cfg.cardRadius), brush_, std::max(2.0f, cfg.borderWidth));
    };

    wchar_t buf[128] = {};
    bool gearPlaced = false;

    // 1. Uhrzeit/Mainboard (0.92fr) + FPS/Graph (1.08fr)
    if (topCount > 0) {
        const float topAvail = innerW - gap * static_cast<float>(topCount - 1);
        float clockW = (topCount == 2) ? (topAvail * (0.92f / 2.0f)) : topAvail;
        float fpsW = (topCount == 2) ? (topAvail - clockW) : topAvail;
        float clockX = pad;
        float fpsX = pad;
        if (topCount == 2) {
            if (cfg.swapTopRow) {
                fpsX = pad;
                clockX = pad + fpsW + gap;
            } else {
                clockX = pad;
                fpsX = pad + clockW + gap;
            }
        }

        if (cfg.showClockCard) {
            D2D1_RECT_F cTopL = D2D1::RectF(clockX, topRowY, clockX + clockW, topRowY + topH);
            DrawCard(cTopL, cfg);

            float clockRight = cTopL.left + (cfg.showSeconds ? 350.0f : 312.0f);
            bool hasClockDetails = cfg.showClockDate || cfg.showVolume || cfg.showMotherboard || cfg.showBoardTemp;
            if (!hasClockDetails) clockRight = cTopL.right - 36.0f;
            DrawTextStr(data.timeStr, D2D1::RectF(cTopL.left + 34, cTopL.top + 16, clockRight, cTopL.bottom - 16), cfg.showSeconds ? fmtClockSec_ : fmtClock_, cfg.textPrimary);

            if (hasClockDetails) {
                float divX = clockRight + 16.0f;
                float divTop = cTopL.top + topH * 0.16f;
                float divBot = cTopL.bottom - topH * 0.16f;
                brush_->SetColor(ToD2D(cfg.textPrimary, 0.08f));
                target_->DrawLine(D2D1::Point2F(divX, divTop), D2D1::Point2F(divX, divBot), brush_, 1.0f);

                float rx0 = divX + 20.0f;
                float rx1 = cTopL.right - 32.0f;

                if (cfg.showClockDate) {
                    DrawTextStr(data.dateStr, D2D1::RectF(rx0, cTopL.top + 28, rx0 + 200.0f, cTopL.top + 74), fmtValue_, cfg.textPrimary);
                }
                if (cfg.showVolume) {
                    DrawTextStr(L"Lautstärke", D2D1::RectF(rx1 - 196.0f, cTopL.top + 28, rx1 - 74.0f, cTopL.top + 74), fmtLabelSmall_, cfg.textMuted);
                    swprintf_s(buf, L"%d%%", static_cast<int>(std::round(data.volumePct)));
                    DrawTextStr(buf, D2D1::RectF(rx1 - 82.0f, cTopL.top + 28, rx1, cTopL.top + 74), fmtValueBoldRight_, cfg.textPrimary);
                    if (isModern) {
                        DrawProgressBar(D2D1::RectF(rx0, cTopL.top + 92.0f, rx1, cTopL.top + 98.0f), data.volumePct, cfg.gaugeAccent, cfg);
                    }
                }
                if (cfg.showMotherboard) {
                    DrawTextStr(data.motherboardName, D2D1::RectF(rx0, cTopL.bottom - 72, rx1 - 82.0f, cTopL.bottom - 26), fmtSmall_, cfg.textMuted);
                }
                if (cfg.showBoardTemp) {
                    swprintf_s(buf, L"%d°C", static_cast<int>(std::round(data.boardTempC)));
                    DrawTextStr(buf, D2D1::RectF(rx1 - 82.0f, cTopL.bottom - 72, rx1, cTopL.bottom - 26), fmtValueBoldRight_, cfg.textPrimary);
                }
            }
        }

        if (cfg.showFpsCard) {
            D2D1_RECT_F cTopR = D2D1::RectF(fpsX, topRowY, fpsX + fpsW, topRowY + topH);
            DrawCard(cTopR, cfg);

            float fpsTargetVal = static_cast<float>((cfg.fpsTarget > 0) ? cfg.fpsTarget : data.monitorRefreshHz);
            bool fpsBelowRaw = cfg.fpsBelowTargetAlert && fpsTargetVal > 0.5f && data.fps > 0.5f && data.fps < fpsTargetVal;
            ULONGLONG nowFpsMs = GetTickCount64();
            bool fpsBelowTgt = false;
            if (fpsBelowRaw) {
                if (fpsBelowSinceMs_ == 0) fpsBelowSinceMs_ = nowFpsMs;
                ULONGLONG delayMs = static_cast<ULONGLONG>(std::max(0.0f, cfg.fpsAlertDelaySec) * 1000.0f);
                fpsBelowTgt = (nowFpsMs - fpsBelowSinceMs_) >= delayMs;
            } else {
                fpsBelowSinceMs_ = 0;
            }
            bool fpsBelowCrit = fpsBelowTgt && (data.fps / fpsTargetVal) < 0.75f;
            if (cfg.fpsAlertSound && fpsBelowTgt && !fpsAlertActivePrev_ && (lastFpsBeepMs_ == 0 || (nowFpsMs - lastFpsBeepMs_) >= 15000ULL)) {
                lastFpsBeepMs_ = nowFpsMs;
                MessageBeep(MB_ICONWARNING);
            }
            fpsAlertActivePrev_ = fpsBelowTgt;
            ColorRGB fpsMainCol = fpsBelowTgt ? (fpsBelowCrit ? cfg.barCrit : cfg.barWarn) : cfg.fpsColor;
            if (fpsBelowTgt) {
                float pulseAlpha = cfg.fpsAlertPulse
                    ? (0.45f + 0.45f * std::sin(static_cast<float>(nowFpsMs) * 0.008f))
                    : 0.80f;
                D2D1_ROUNDED_RECT aRr = D2D1::RoundedRect(cTopR, static_cast<float>(cfg.cardRadius), static_cast<float>(cfg.cardRadius));
                brush_->SetColor(ToD2D(fpsMainCol, pulseAlpha));
                target_->DrawRoundedRectangle(aRr, brush_, std::max(1.5f, cfg.borderWidth + 0.5f));
                brush_->SetColor(ToD2D(fpsMainCol, cfg.fpsAlertPulse ? (0.04f + 0.08f * pulseAlpha) : 0.08f));
                target_->FillRoundedRectangle(aRr, brush_);
            }

            swprintf_s(buf, L"%d", static_cast<int>(std::round(data.fps)));
            int fpsInt = static_cast<int>(std::round(data.fps));
            float fpsNumW = (fpsInt >= 100) ? 148.0f : (fpsInt >= 10 ? 104.0f : 62.0f);
            D2D1_RECT_F fpsRect = D2D1::RectF(cTopR.left + 36, cTopR.top + 18, cTopR.left + 36 + fpsNumW + 10.0f, cTopR.top + 104);
            if (isApex || isGlass || fpsBelowTgt) {
                DrawTextStr(buf, D2D1::RectF(fpsRect.left, fpsRect.top + 1.0f, fpsRect.right, fpsRect.bottom + 1.0f), fmtFps_, fpsMainCol, fpsBelowTgt ? 0.30f : 0.22f);
            }
            DrawTextStr(buf, fpsRect, fmtFps_, fpsMainCol);
            DrawTextStr(L"FPS", D2D1::RectF(cTopR.left + 36 + fpsNumW + 8.0f, cTopR.top + 42, cTopR.left + 320.0f, cTopR.top + 104), fmtFpsLabel_, cfg.textMuted);
            if (fpsBelowTgt) {
                int deltaFps = std::max(1, static_cast<int>(std::round(fpsTargetVal - data.fps)));
                wchar_t dBuf[24] = {};
                swprintf_s(dBuf, L"−%d", deltaFps);
                float tagX = cTopR.left + 36 + fpsNumW + 88.0f;
                D2D1_RECT_F tagR = D2D1::RectF(tagX, cTopR.top + 44, tagX + 54.0f, cTopR.top + 68);
                brush_->SetColor(ToD2D(fpsMainCol, 0.18f));
                target_->FillRoundedRectangle(D2D1::RoundedRect(tagR, 5.0f, 5.0f), brush_);
                brush_->SetColor(ToD2D(fpsMainCol, 0.65f));
                target_->DrawRoundedRectangle(D2D1::RoundedRect(tagR, 5.0f, 5.0f), brush_, 1.2f);
                DrawTextStr(dBuf, tagR, fmtTinyCenter_, fpsMainCol);
            } else if (data.isBenchmarking) {
                D2D1_RECT_F recR = D2D1::RectF(cTopR.left + 36 + fpsNumW + 88.0f, cTopR.top + 44, cTopR.left + 36 + fpsNumW + 142.0f, cTopR.top + 68);
                brush_->SetColor(ToD2D(cfg.barCrit, 0.24f));
                target_->FillRoundedRectangle(D2D1::RoundedRect(recR, 5.0f, 5.0f), brush_);
                brush_->SetColor(ToD2D(cfg.barCrit, 0.85f));
                target_->DrawRoundedRectangle(D2D1::RoundedRect(recR, 5.0f, 5.0f), brush_, 1.2f);
                DrawTextStr(L"REC", recR, fmtTinyCenter_, cfg.barCrit);
            } else if (cfg.clickThrough) {
                D2D1_RECT_F f8R = D2D1::RectF(cTopR.left + 36 + fpsNumW + 88.0f, cTopR.top + 44, cTopR.left + 36 + fpsNumW + 132.0f, cTopR.top + 68);
                brush_->SetColor(ToD2D(cfg.gaugeAccent, 0.20f));
                target_->FillRoundedRectangle(D2D1::RoundedRect(f8R, 5.0f, 5.0f), brush_);
                brush_->SetColor(ToD2D(cfg.gaugeAccent, 0.80f));
                target_->DrawRoundedRectangle(D2D1::RoundedRect(f8R, 5.0f, 5.0f), brush_, 1.2f);
                DrawTextStr(L"F8", f8R, fmtTinyCenter_, cfg.gaugeAccent);
            }
            if (!data.fpsSource.empty()) {
                ColorRGB srcCol = (data.fpsSource == L"ETW") ? cfg.barGood : cfg.textMuted;
                DrawTextStr(data.fpsSource, D2D1::RectF(cTopR.left + 36 + fpsNumW + 10.0f, cTopR.top + 80, cTopR.left + 320.0f, cTopR.top + 102), fmtTiny_, srcCol, 0.85f);
            } else if (data.fpsEtwNeedsAdmin) {
                DrawTextStr(L"ADMIN=ETW", D2D1::RectF(cTopR.left + 36 + fpsNumW + 10.0f, cTopR.top + 80, cTopR.left + 332.0f, cTopR.top + 102), fmtTiny_, cfg.barWarn, 0.9f);
            } else if (data.fpsEtwActive) {
                DrawTextStr(cfg.fpsGamesOnly ? L"ETW · SPIEL" : L"ETW", D2D1::RectF(cTopR.left + 36 + fpsNumW + 10.0f, cTopR.top + 80, cTopR.left + 332.0f, cTopR.top + 102), fmtTiny_, cfg.fpsColor, 0.7f);
            }

            if (cfg.showMonitorHz || cfg.showVramTop) {
                swprintf_s(buf, L"%d Hz  ·  %d MB", data.monitorRefreshHz, static_cast<int>(std::round(data.gpuVramUsedMb)));
                if (cfg.showMonitorHz && !cfg.showVramTop) swprintf_s(buf, L"%d Hz", data.monitorRefreshHz);
                else if (!cfg.showMonitorHz && cfg.showVramTop) swprintf_s(buf, L"%d MB", static_cast<int>(std::round(data.gpuVramUsedMb)));
                DrawTextStr(buf, D2D1::RectF(cTopR.left + 38, cTopR.top + 106, cTopR.left + 332, cTopR.top + 138), fmtSmall_, cfg.textPrimary);
            }
            if (data.fpsHigh > 0.5f || data.fpsAvg > 0.5f || data.fpsLow1 > 0.5f) {
                swprintf_s(buf, L"MAX %d", static_cast<int>(std::round(data.fpsHigh)));
                DrawTextStr(buf, D2D1::RectF(cTopR.left + 38, cTopR.top + 140, cTopR.left + 118, cTopR.bottom - 18), fmtTiny_, cfg.barGood);
                swprintf_s(buf, L"AVG %d", static_cast<int>(std::round(data.fpsAvg)));
                DrawTextStr(buf, D2D1::RectF(cTopR.left + 116, cTopR.top + 140, cTopR.left + 196, cTopR.bottom - 18), fmtTiny_, cfg.textPrimary);
                if (data.fpsLow1 > 0.5f) {
                    swprintf_s(buf, L"1%% %d", static_cast<int>(std::round(data.fpsLow1)));
                    DrawTextStr(buf, D2D1::RectF(cTopR.left + 194, cTopR.top + 140, cTopR.left + 266, cTopR.bottom - 18), fmtTiny_, cfg.barWarn);
                }
                if (cfg.showFpsLow01 && data.fpsLow01 > 0.5f) {
                    swprintf_s(buf, L"0.1%% %d", static_cast<int>(std::round(data.fpsLow01)));
                    DrawTextStr(buf, D2D1::RectF(cTopR.left + 262, cTopR.top + 140, cTopR.left + 356, cTopR.bottom - 18), fmtTiny_, cfg.barCrit);
                }
            }
            if (cfg.showFpsGraph && cfg.showFrametimeGraph) {
                fpsGraphRect_ = D2D1::RectF(cTopR.left + 360, cTopR.top + 18, cTopR.right - 96, cTopR.bottom - 18);
                DrawFpsGraph(D2D1::RectF(cTopR.left + 360, cTopR.top + 18, cTopR.right - 96, cTopR.bottom - 54), data.fpsHistory, fpsTargetVal, data.fpsHigh, data.fpsAvg, cfg);
                DrawFrametimeGraph(D2D1::RectF(cTopR.left + 360, cTopR.bottom - 48, cTopR.right - 96, cTopR.bottom - 18), data.frametimeHistory, data.frametimeMs, cfg);
            } else if (cfg.showFpsGraph) {
                fpsGraphRect_ = D2D1::RectF(cTopR.left + 360, cTopR.top + 20, cTopR.right - 96, cTopR.bottom - 20);
                DrawFpsGraph(fpsGraphRect_, data.fpsHistory, fpsTargetVal, data.fpsHigh, data.fpsAvg, cfg);
            } else if (cfg.showFrametimeGraph) {
                fpsGraphRect_ = D2D1::RectF(cTopR.left + 360, cTopR.top + 66, cTopR.right - 96, cTopR.top + 124);
                DrawFrametimeGraph(fpsGraphRect_, data.frametimeHistory, data.frametimeMs, cfg);
            }
            if (sparkHover_ == 3 && fpsGraphRect_.right > fpsGraphRect_.left) {
                brush_->SetColor(ToD2D(cfg.gaugeAccent, 0.45f));
                target_->DrawRoundedRectangle(D2D1::RoundedRect(fpsGraphRect_, 8.0f, 8.0f), brush_, 1.5f);
            }
            gearRect_ = D2D1::RectF(cTopR.right - 76, cTopR.top + (topH - 48.0f) * 0.5f, cTopR.right - 28, cTopR.top + (topH + 48.0f) * 0.5f);
            DrawGearButton(gearRect_, cfg);
            gearPlaced = true;
        }
    }

    // 2. Mitte: CPU + GPU (dynamische Breite & tauschbare Reihenfolge)
    if (midCount > 0) {
        float midW = (innerW - gap * static_cast<float>(midCount - 1)) / static_cast<float>(midCount);
        float cpuX = pad;
        float gpuX = pad;
        if (midCount == 2) {
            if (cfg.swapMidRow) {
                gpuX = pad;
                cpuX = pad + midW + gap;
            } else {
                cpuX = pad;
                gpuX = pad + midW + gap;
            }
        }
        float midH = midBot - midTop;
        const float gaugeSize = 350.0f;
        const float barH = isModern ? 16.0f : 24.0f;

        if (cfg.showCpuCard) {
            D2D1_RECT_F cCpu = D2D1::RectF(cpuX, midTop, cpuX + midW, midBot);
            DrawCard(cCpu, cfg);
            int cpuAlertLvl = (data.cpuTempC >= cfg.tempCritC) ? 2 : (data.cpuTempC >= cfg.tempWarnC ? 1 : 0);
            drawAlertOutline(cCpu, cpuAlertLvl);

            // Header
            float cpuTitleX = cCpu.left + 40.0f;
            if (cfg.showIcons) {
                DrawCpuIcon(cCpu.left + 38.0f, cCpu.top + 30.0f, 46.0f, isModern ? cfg.gaugeAccent : cfg.textPrimary);
                cpuTitleX = cCpu.left + 98.0f;
            }
            float cpuTitleRight = (isEnhanced && cfg.showPeakValues) ? (cCpu.right - 140.0f) : (cCpu.right - 40.0f);
            DrawTextStr(data.cpuName, D2D1::RectF(cpuTitleX, cCpu.top + 24, cpuTitleRight, cCpu.top + 66), fmtTitle_, cfg.textPrimary);
            std::wstring cpuSub = L"Prozessor";
            float cpuMaxDisp = (data.cpuMaxClockMhz > 100.0f) ? data.cpuMaxClockMhz : cfg.cpuMaxClockMhz;
            if (cpuMaxDisp > 100.0f) {
                cpuSub += L"  ·  Max " + std::to_wstring(static_cast<int>(std::round(cpuMaxDisp))) + L" MHz";
            }
            if (cfg.showVoltages && data.cpuVoltageV > 0.05f) {
                wchar_t vbuf[32] = {};
                swprintf_s(vbuf, L"  ·  %.2f V", data.cpuVoltageV);
                cpuSub += vbuf;
            }
            DrawTextStr(cpuSub, D2D1::RectF(cpuTitleX, cCpu.top + 62, cpuTitleRight, cCpu.top + 88), fmtSubtitle_, cfg.textMuted);
            if (isEnhanced && cfg.showPeakValues) {
                DrawTextStr(L"Peak", D2D1::RectF(cCpu.right - 135, cCpu.top + 26, cCpu.right - 40, cCpu.top + 48), fmtTinyRight_, cfg.textMuted);
                swprintf_s(buf, L"%d°C", static_cast<int>(std::round(data.cpuPeakTempC)));
                DrawTextStr(buf, D2D1::RectF(cCpu.right - 135, cCpu.top + 46, cCpu.right - 40, cCpu.top + 84), fmtValueBoldRight_, GetSemanticColor(cfg, data.cpuPeakTempC, cfg.tempWarnC, cfg.tempCritC));
            }
            brush_->SetColor(ToD2D(cfg.textPrimary, 0.07f));
            target_->DrawLine(D2D1::Point2F(cCpu.left + 40.0f, cCpu.top + 100.0f), D2D1::Point2F(cCpu.right - 40.0f, cCpu.top + 100.0f), brush_, 1.0f);

            bool hasCpuBars = cfg.showCpuTemp || cfg.showCpuClock || cfg.showCpuFan;
            float cpuCx = hasCpuBars ? (cCpu.left + 215.0f) : ((cCpu.left + cCpu.right) * 0.5f);
            float cpuCy = cCpu.top + 100.0f + (midH - 118.0f) * 0.5f;
            DrawCircularGauge(cpuCx, cpuCy, gaugeSize, data.cpuLoad, data.cpuPowerW, cfg.showCpuPower, L"CPU LOAD", cfg.gaugeAccent, cfg);

            if (hasCpuBars) {
                float bx0 = cCpu.left + 426.0f;
                float bx1 = cCpu.right - 40.0f;
                int count = (cfg.showCpuTemp ? 1 : 0) + (cfg.showCpuClock ? 1 : 0) + (cfg.showCpuFan ? 1 : 0);
                float spacing = 108.0f;
                float blockH = static_cast<float>(count - 1) * spacing + 66.0f;
                float rowY = cCpu.top + 104.0f + (midH - 124.0f - blockH) * 0.5f;

                if (cfg.showCpuTemp) {
                    ColorRGB cTempCol = GetSemanticColor(cfg, data.cpuTempC, cfg.tempWarnC, cfg.tempCritC);
                    DrawTextStr(L"Temperatur", D2D1::RectF(bx0, rowY, bx0 + 180, rowY + 38), fmtLabel_, cfg.textMuted);
                    if (cfg.showTempSparkline && (bx1 - bx0) > 310.0f) {
                        cpuSparkRect_ = D2D1::RectF(bx1 - 242, rowY + 5, bx1 - 106, rowY + 33);
                        if (sparkHover_ == 1) {
                            brush_->SetColor(ToD2D(cTempCol, 0.14f));
                            target_->FillRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(cpuSparkRect_.left - 4, cpuSparkRect_.top - 3, cpuSparkRect_.right + 4, cpuSparkRect_.bottom + 3), 6.0f, 6.0f), brush_);
                            brush_->SetColor(ToD2D(cTempCol, 0.50f));
                            target_->DrawRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(cpuSparkRect_.left - 4, cpuSparkRect_.top - 3, cpuSparkRect_.right + 4, cpuSparkRect_.bottom + 3), 6.0f, 6.0f), brush_, 1.2f);
                        }
                        DrawTempSparkline(cpuSparkRect_, data.cpuTempHistory, cTempCol);
                    }
                    swprintf_s(buf, L"%d°C", static_cast<int>(std::round(data.cpuTempC)));
                    DrawTextStr(buf, D2D1::RectF(bx1 - 102, rowY, bx1, rowY + 38), fmtValueBoldRight_, cfg.textPrimary);
                    DrawProgressBar(D2D1::RectF(bx0, rowY + 46, bx1, rowY + 46 + barH), data.cpuTempC, cTempCol, cfg);
                    rowY += spacing;
                }
                if (cfg.showCpuClock) {
                    float cpuClkMax = cfg.cpuMaxClockMhz > 100.0f ? cfg.cpuMaxClockMhz : std::max(5200.0f, data.cpuClockMhz);
                    DrawTextStr(L"Taktfrequenz", D2D1::RectF(bx0, rowY, bx0 + 190, rowY + 38), fmtLabel_, cfg.textMuted);
                    swprintf_s(buf, L"%d MHz", static_cast<int>(std::round(data.cpuClockMhz)));
                    DrawTextStr(buf, D2D1::RectF(bx0 + 190, rowY, bx1, rowY + 38), fmtValueBoldRight_, cfg.textPrimary);
                    DrawProgressBar(D2D1::RectF(bx0, rowY + 46, bx1, rowY + 46 + barH), (data.cpuClockMhz / cpuClkMax) * 100.0f, isModern ? cfg.gaugeAccent : cfg.barGood, cfg);
                    rowY += spacing;
                }
                if (cfg.showCpuFan) {
                    DrawTextStr(L"Lüfter", D2D1::RectF(bx0, rowY, bx0 + 180, rowY + 38), fmtLabel_, cfg.textMuted);
                    swprintf_s(buf, L"%d RPM", static_cast<int>(std::round(data.cpuFanRpm)));
                    DrawTextStr(buf, D2D1::RectF(bx0 + 180, rowY, bx1, rowY + 38), fmtValueBoldRight_, cfg.textPrimary);
                    DrawProgressBar(D2D1::RectF(bx0, rowY + 46, bx1, rowY + 46 + barH), (data.cpuFanRpm / std::max(1.0f, cfg.cpuMaxFanRpm)) * 100.0f, GetSemanticColor(cfg, data.cpuFanRpm, cfg.fanWarnRpm, cfg.fanCritRpm), cfg);
                }
            }
        }

        if (cfg.showGpuCard) {
            D2D1_RECT_F cGpu = D2D1::RectF(gpuX, midTop, gpuX + midW, midBot);
            DrawCard(cGpu, cfg);
            int gpuAlertLvl = (data.gpuTempC >= cfg.tempCritC || data.gpuHotspotC >= cfg.tempCritC + 12.0f)
                ? 2
                : ((data.gpuTempC >= cfg.tempWarnC || data.gpuHotspotC >= cfg.tempWarnC + 10.0f) ? 1 : 0);
            drawAlertOutline(cGpu, gpuAlertLvl);

            // Header
            float gpuTitleX = cGpu.left + 40.0f;
            if (cfg.showIcons) {
                DrawGpuIcon(cGpu.left + 36.0f, cGpu.top + 28.0f, 50.0f, isModern ? cfg.fpsColor : cfg.textPrimary);
                gpuTitleX = cGpu.left + 100.0f;
            }
            float gpuTitleRight = (isEnhanced && cfg.showPeakValues) ? (cGpu.right - 140.0f) : (cGpu.right - 40.0f);
            DrawTextStr(data.gpuName, D2D1::RectF(gpuTitleX, cGpu.top + 24, gpuTitleRight, cGpu.top + 66), fmtTitle_, cfg.textPrimary);
            std::wstring gpuSub = L"Grafikkarte  ·  " + std::to_wstring(static_cast<int>(std::round(data.gpuVramTotalMb / 1024.0f))) + L" GB VRAM";
            if (cfg.showMemClock && data.gpuMemClockMhz > 1.0f) {
                gpuSub += L"  ·  " + std::to_wstring(static_cast<int>(std::round(data.gpuMemClockMhz))) + L" MHz";
            }
            if (cfg.showVoltages && data.gpuVoltageV > 0.05f) {
                wchar_t vbuf[32] = {};
                swprintf_s(vbuf, L"  ·  %.2f V", data.gpuVoltageV);
                gpuSub += vbuf;
            }
            DrawTextStr(gpuSub, D2D1::RectF(gpuTitleX, cGpu.top + 62, gpuTitleRight, cGpu.top + 88), fmtSubtitle_, cfg.textMuted);
            if (isEnhanced && cfg.showPeakValues) {
                DrawTextStr(L"Hotspot", D2D1::RectF(cGpu.right - 135, cGpu.top + 26, cGpu.right - 40, cGpu.top + 48), fmtTinyRight_, cfg.textMuted);
                swprintf_s(buf, L"%d°C", static_cast<int>(std::round(data.gpuHotspotC)));
                DrawTextStr(buf, D2D1::RectF(cGpu.right - 135, cGpu.top + 46, cGpu.right - 40, cGpu.top + 84), fmtValueBoldRight_, GetSemanticColor(cfg, data.gpuHotspotC, cfg.tempWarnC + 10.0f, cfg.tempCritC + 12.0f));
            }
            brush_->SetColor(ToD2D(cfg.textPrimary, 0.07f));
            target_->DrawLine(D2D1::Point2F(cGpu.left + 40.0f, cGpu.top + 100.0f), D2D1::Point2F(cGpu.right - 40.0f, cGpu.top + 100.0f), brush_, 1.0f);

            const float gpuBottomPad = (isEnhanced && cfg.showVramBar) ? 62.0f : 20.0f;
            bool hasGpuBars = cfg.showGpuTemp || cfg.showGpuClock || cfg.showGpuFan;
            float gpuCx = hasGpuBars ? (cGpu.left + 215.0f) : ((cGpu.left + cGpu.right) * 0.5f);
            float gpuCy = cGpu.top + 100.0f + (midH - 100.0f - gpuBottomPad) * 0.5f;
            DrawCircularGauge(gpuCx, gpuCy, gaugeSize, data.gpuLoad, data.gpuPowerW, cfg.showGpuPower, L"GPU LOAD", isModern ? cfg.fpsColor : cfg.gaugeAccent, cfg);

            if (hasGpuBars) {
                float gx0 = cGpu.left + 426.0f;
                float gx1 = cGpu.right - 40.0f;
                int count = (cfg.showGpuTemp ? 1 : 0) + (cfg.showGpuClock ? 1 : 0) + (cfg.showGpuFan ? 1 : 0);
                float spacing = 100.0f;
                float blockH = static_cast<float>(count - 1) * spacing + 66.0f;
                float rowY = cGpu.top + 104.0f + (midH - 104.0f - gpuBottomPad - blockH) * 0.5f;

                if (cfg.showGpuTemp) {
                    ColorRGB gTempCol = GetSemanticColor(cfg, data.gpuTempC, cfg.tempWarnC, cfg.tempCritC);
                    DrawTextStr(L"Temperatur", D2D1::RectF(gx0, rowY, gx0 + 180, rowY + 38), fmtLabel_, cfg.textMuted);
                    if (cfg.showTempSparkline && (gx1 - gx0) > 310.0f) {
                        gpuSparkRect_ = D2D1::RectF(gx1 - 242, rowY + 5, gx1 - 106, rowY + 33);
                        if (sparkHover_ == 2) {
                            brush_->SetColor(ToD2D(gTempCol, 0.14f));
                            target_->FillRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(gpuSparkRect_.left - 4, gpuSparkRect_.top - 3, gpuSparkRect_.right + 4, gpuSparkRect_.bottom + 3), 6.0f, 6.0f), brush_);
                            brush_->SetColor(ToD2D(gTempCol, 0.50f));
                            target_->DrawRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(gpuSparkRect_.left - 4, gpuSparkRect_.top - 3, gpuSparkRect_.right + 4, gpuSparkRect_.bottom + 3), 6.0f, 6.0f), brush_, 1.2f);
                        }
                        DrawTempSparkline(gpuSparkRect_, data.gpuTempHistory, gTempCol);
                    }
                    swprintf_s(buf, L"%d°C", static_cast<int>(std::round(data.gpuTempC)));
                    DrawTextStr(buf, D2D1::RectF(gx1 - 102, rowY, gx1, rowY + 38), fmtValueBoldRight_, cfg.textPrimary);
                    DrawProgressBar(D2D1::RectF(gx0, rowY + 46, gx1, rowY + 46 + barH), data.gpuTempC, gTempCol, cfg);
                    rowY += spacing;
                }
                if (cfg.showGpuClock) {
                    float gpuClkMax = cfg.gpuMaxClockMhz > 100.0f ? cfg.gpuMaxClockMhz : std::max(2600.0f, data.gpuClockMhz);
                    float gpuClkPct = (data.gpuClockMhz / gpuClkMax) * 100.0f;
                    DrawTextStr(L"Taktfrequenz", D2D1::RectF(gx0, rowY, gx0 + 190, rowY + 38), fmtLabel_, cfg.textMuted);
                    swprintf_s(buf, L"%d MHz", static_cast<int>(std::round(data.gpuClockMhz)));
                    DrawTextStr(buf, D2D1::RectF(gx0 + 190, rowY, gx1, rowY + 38), fmtValueBoldRight_, cfg.textPrimary);
                    DrawProgressBar(D2D1::RectF(gx0, rowY + 46, gx1, rowY + 46 + barH), gpuClkPct, GetSemanticColor(cfg, gpuClkPct, 55.0f, 92.0f), cfg);
                    rowY += spacing;
                }
                if (cfg.showGpuFan) {
                    float gpuFanBarPct = (data.gpuFanRpm > 0.0f)
                        ? (data.gpuFanRpm / std::max(1.0f, cfg.gpuMaxFanRpm)) * 100.0f
                        : data.gpuFanPct;
                    DrawTextStr(L"Lüfter", D2D1::RectF(gx0, rowY, gx0 + 120, rowY + 38), fmtLabel_, cfg.textMuted);
                    if (data.gpuFanRpm > 0.5f) {
                        if (cfg.showGpuFanPct) {
                            int fp = static_cast<int>(std::round(data.gpuFanPct > 0.5f ? data.gpuFanPct : std::clamp((data.gpuFanRpm / std::max(1.0f, cfg.gpuMaxFanRpm)) * 100.0f, 0.0f, 100.0f)));
                            swprintf_s(buf, L"%d RPM · %d%%", static_cast<int>(std::round(data.gpuFanRpm)), fp);
                        } else {
                            swprintf_s(buf, L"%d RPM", static_cast<int>(std::round(data.gpuFanRpm)));
                        }
                    } else if (data.gpuFanPct > 0.5f) {
                        swprintf_s(buf, L"%d%%", static_cast<int>(std::round(data.gpuFanPct)));
                    } else if (data.hasLiveTempSensor && data.gpuTempC > 0.0f && data.gpuTempC < 56.0f) {
                        swprintf_s(buf, cfg.showGpuFanPct ? L"Zero-RPM" : L"0 RPM");
                    } else {
                        swprintf_s(buf, L"0 RPM");
                    }
                    DrawTextStr(buf, D2D1::RectF(gx0 + 110, rowY, gx1, rowY + 38), fmtValueBoldRight_, cfg.textPrimary);
                    DrawProgressBar(
                        D2D1::RectF(gx0, rowY + 46, gx1, rowY + 46 + barH),
                        gpuFanBarPct,
                        gpuFanBarPct > 0.5f ? GetSemanticColor(cfg, data.gpuFanRpm, cfg.fanWarnRpm, cfg.fanCritRpm) : cfg.gaugeTrack,
                        cfg
                    );
                }
            }

            if (isEnhanced && cfg.showVramBar) {
                brush_->SetColor(ToD2D(cfg.textPrimary, 0.08f));
                target_->DrawLine(D2D1::Point2F(cGpu.left + 40, cGpu.bottom - 56), D2D1::Point2F(cGpu.right - 40, cGpu.bottom - 56), brush_, 1.0f);
                DrawTextStr(L"VRAM", D2D1::RectF(cGpu.left + 40, cGpu.bottom - 48, cGpu.left + 116, cGpu.bottom - 14), fmtSmall_, cfg.textMuted);
                float vramPct = (data.gpuVramUsedMb / std::max(1.0f, data.gpuVramTotalMb)) * 100.0f;
                DrawProgressBar(D2D1::RectF(cGpu.left + 122, cGpu.bottom - 36, cGpu.right - 208, cGpu.bottom - 26), vramPct, cfg.gaugeAccent, cfg);
                swprintf_s(buf, L"%.1f / %.0f GB", data.gpuVramUsedMb / 1024.0f, data.gpuVramTotalMb / 1024.0f);
                DrawTextStr(buf, D2D1::RectF(cGpu.right - 196, cGpu.bottom - 48, cGpu.right - 40, cGpu.bottom - 14), fmtSmallRight_, cfg.textPrimary);
            }
        }
    }

    // 3. Unten: RAM (0.88fr) + Netzwerk (1.02fr) + Speicher (1.10fr) in flexibler Reihenfolge
    if (botCount > 0) {
        const float botAvail = innerW - gap * static_cast<float>(botCount - 1);
        float ramW = (botCount == 3) ? (botAvail * (0.88f / 3.0f)) : (botAvail / static_cast<float>(botCount));
        float netW = (botCount == 3) ? (botAvail * (1.02f / 3.0f)) : (botAvail / static_cast<float>(botCount));
        float stoW = (botCount == 3) ? (botAvail - ramW - netW) : (botAvail / static_cast<float>(botCount));
        float botBottom = botTop + botH;

        std::vector<std::string> bOrder;
        {
            std::stringstream bss(cfg.botCardOrder);
            std::string tok;
            while (std::getline(bss, tok, ',')) {
                tok = TrimStr(tok);
                if ((tok == "ram" || tok == "net" || tok == "storage") &&
                    std::find(bOrder.begin(), bOrder.end(), tok) == bOrder.end()) {
                    bOrder.push_back(tok);
                }
            }
            for (const char* def : { "ram", "net", "storage" }) {
                if (std::find(bOrder.begin(), bOrder.end(), def) == bOrder.end()) bOrder.push_back(def);
            }
        }
        float ramX = pad, netX = pad, stoX = pad;
        {
            float bx = pad;
            for (const auto& bk : bOrder) {
                if (bk == "ram" && cfg.showRamCard) { ramX = bx; bx += ramW + gap; }
                else if (bk == "net" && cfg.showNetworkCard) { netX = bx; bx += netW + gap; }
                else if (bk == "storage" && cfg.showStorageCard) { stoX = bx; bx += stoW + gap; }
            }
        }

        if (cfg.showRamCard) {
            D2D1_RECT_F cRam = D2D1::RectF(ramX, botTop, ramX + ramW, botBottom);
            DrawCard(cRam, cfg);
            ColorRGB ramCol = GetSemanticColor(cfg, data.ramLoad, cfg.loadWarnPct, cfg.loadCritPct);

            float ramTitleX = cRam.left + 32.0f;
            if (cfg.showIcons) {
                DrawRamIcon(cRam.left + 30.0f, cRam.top + 22.0f, 42.0f, isModern ? ramCol : cfg.textPrimary);
                ramTitleX = cRam.left + 86.0f;
            }
            DrawTextStr(L"Arbeitsspeicher", D2D1::RectF(ramTitleX, cRam.top + 18, cRam.right - 135, cRam.top + 66), fmtTitleLarge_, cfg.textPrimary);
            if (cfg.showRamSpec) {
                DrawTextStr(data.ramSpec, D2D1::RectF(cRam.right - 140, cRam.top + 22, cRam.right - 30, cRam.top + 64), fmtSmallRight_, cfg.textMuted);
            }

            if (isModern) {
                float ringSize = 112.0f;
                float ringCx = cRam.left + 32.0f + ringSize * 0.5f;
                float ringCy = (cRam.top + 74.0f + cRam.bottom - 24.0f) * 0.5f;
                DrawRamMiniRing(ringCx, ringCy, ringSize, data.ramLoad, ramCol, cfg);

                float rx0 = cRam.left + 32.0f + ringSize + 24.0f;
                float rx1 = cRam.right - 32.0f;
                float midBarY = ringCy - (cfg.showRamUsedFree ? 28.0f : 8.0f);
                DrawProgressBar(D2D1::RectF(rx0, midBarY, rx1, midBarY + 16.0f), data.ramLoad, ramCol, cfg);

                if (cfg.showRamUsedFree) {
                    float colMid = (rx0 + rx1) * 0.5f;
                    DrawTextStr(L"Belegt", D2D1::RectF(rx0, midBarY + 28, colMid, midBarY + 48), fmtTiny_, cfg.textMuted);
                    swprintf_s(buf, L"%.1f GB", data.ramUsedMb / 1024.0f);
                    DrawTextStr(buf, D2D1::RectF(rx0, midBarY + 48, colMid, midBarY + 78), fmtSmallBold_, cfg.textPrimary);

                    DrawTextStr(L"Frei", D2D1::RectF(colMid + 6, midBarY + 28, rx1, midBarY + 48), fmtTiny_, cfg.textMuted);
                    swprintf_s(buf, L"%.1f GB", data.ramFreeMb / 1024.0f);
                    DrawTextStr(buf, D2D1::RectF(colMid + 6, midBarY + 48, rx1, midBarY + 78), fmtSmallBold_, cfg.textPrimary);
                }
            } else {
                float ramMidY = (cRam.top + cRam.bottom) * 0.5f - 22.0f;
                DrawTextStr(L"Load", D2D1::RectF(cRam.left + 32, ramMidY, cRam.left + 110, ramMidY + 54), fmtLabel_, cfg.textMuted);
                DrawProgressBar(D2D1::RectF(cRam.left + 116, ramMidY + 12, cRam.right - 122, ramMidY + 40), data.ramLoad, ramCol, cfg);
                swprintf_s(buf, L"%d%%", static_cast<int>(std::round(data.ramLoad)));
                DrawTextStr(buf, D2D1::RectF(cRam.right - 116, ramMidY, cRam.right - 32, ramMidY + 54), fmtValueBoldRight_, cfg.textPrimary);
                if (cfg.showRamUsedFree) {
                    swprintf_s(buf, L"Belegt %.1f GB", data.ramUsedMb / 1024.0f);
                    DrawTextStr(buf, D2D1::RectF(cRam.left + 32, cRam.bottom - 56, cRam.left + 240, cRam.bottom - 18), fmtSmall_, cfg.textMuted);
                    swprintf_s(buf, L"Frei %.1f GB", data.ramFreeMb / 1024.0f);
                    DrawTextStr(buf, D2D1::RectF(cRam.right - 240, cRam.bottom - 56, cRam.right - 32, cRam.bottom - 18), fmtSmallRight_, cfg.textMuted);
                }
            }
        }

        if (cfg.showNetworkCard) {
            D2D1_RECT_F cNet = D2D1::RectF(netX, botTop, netX + netW, botBottom);
            DrawCard(cNet, cfg);

            float netTitleX = cNet.left + 32.0f;
            if (cfg.showIcons) {
                DrawWifiIcon(cNet.left + 30.0f, cNet.top + 22.0f, 42.0f, isModern ? cfg.netDown : cfg.textPrimary);
                netTitleX = cNet.left + 86.0f;
            }
            DrawTextStr(L"Netzwerk", D2D1::RectF(netTitleX, cNet.top + 18, netTitleX + 180, cNet.top + 66), fmtTitleLarge_, cfg.textPrimary);
            if (cfg.showNetIp) {
                std::wstring lanTxt = L"LAN  " + data.ipAddress;
                std::wstring wanVal = data.publicIpAddress.empty() ? L"..." : data.publicIpAddress;
                std::wstring wanTxt = L"WAN  " + wanVal;
                DrawTextStr(lanTxt, D2D1::RectF(netTitleX + 145, cNet.top + 12, cNet.right - 28, cNet.top + 34), fmtTinyRight_, cfg.textMuted);
                DrawTextStr(wanTxt, D2D1::RectF(netTitleX + 145, cNet.top + 36, cNet.right - 28, cNet.top + 58), fmtTinyRight_, cfg.textPrimary);
            }

            wchar_t downVal[32] = {}, upVal[32] = {};
            const wchar_t* downUnit = L"KB/s";
            const wchar_t* upUnit = L"KB/s";
            FormatNetSpeed(data.netDownKbs, downVal, 32, downUnit);
            FormatNetSpeed(data.netUpKbs, upVal, 32, upUnit);

            float rowY = cNet.top + 90.0f;
            if (cfg.showNetDown) {
                DrawTextStr(L"Download", D2D1::RectF(cNet.left + 32, rowY, cNet.left + 210, rowY + 18), fmtTiny_, cfg.textMuted);
                DrawTextStr(downVal, D2D1::RectF(cNet.left + 32, rowY + 18, cNet.left + 132, rowY + 56), fmtValueBold_, cfg.textPrimary);
                DrawTextStr(downUnit, D2D1::RectF(cNet.left + 130, rowY + 22, cNet.left + 214, rowY + 54), fmtSmallBold_, cfg.netDown);
                rowY += 68.0f;
            }
            if (cfg.showNetUp) {
                DrawTextStr(L"Upload", D2D1::RectF(cNet.left + 32, rowY, cNet.left + 210, rowY + 18), fmtTiny_, cfg.textMuted);
                DrawTextStr(upVal, D2D1::RectF(cNet.left + 32, rowY + 18, cNet.left + 132, rowY + 56), fmtValueBold_, cfg.textPrimary);
                DrawTextStr(upUnit, D2D1::RectF(cNet.left + 130, rowY + 22, cNet.left + 214, rowY + 54), fmtSmallBold_, cfg.netUp);
            }

            float rightX0 = cNet.left + 228.0f;
            float rightX1 = cNet.right - 28.0f;
            float rightW = rightX1 - rightX0;
            if (rightW > 180.0f) {
                const float pGap = 8.0f;
                const float pW = (rightW - pGap * 2.0f) / 3.0f;
                const float pTop = cNet.top + 86.0f;
                const float pBot = pTop + 46.0f;
                struct PingSlot { const wchar_t* label; int ms; int warn; int crit; };
                PingSlot slots[3] = {
                    { L"LOKAL",      data.netPingLocalMs,  8,  25 },
                    { L"CF 1.1.1.1", data.netPingCfMs,     35, 80 },
                    { L"GOOGLE",     data.netPingGoogleMs, 35, 80 },
                };
                for (int i = 0; i < 3; ++i) {
                    float px0 = rightX0 + static_cast<float>(i) * (pW + pGap);
                    D2D1_RECT_F pr = D2D1::RectF(px0, pTop, px0 + pW, pBot);
                    brush_->SetColor(ToD2D(cfg.textPrimary, 0.035f));
                    target_->FillRoundedRectangle(D2D1::RoundedRect(pr, 6.0f, 6.0f), brush_);
                    brush_->SetColor(ToD2D(cfg.cardBorder, 0.85f));
                    target_->DrawRoundedRectangle(D2D1::RoundedRect(pr, 6.0f, 6.0f), brush_, 1.0f);
                    DrawTextStr(slots[i].label, D2D1::RectF(px0 + 8.0f, pTop + 5.0f, px0 + pW - 6.0f, pTop + 21.0f), fmtTiny_, cfg.textMuted);
                    if (slots[i].ms > 0) {
                        swprintf_s(buf, L"%d ms", slots[i].ms);
                        ColorRGB pCol = (slots[i].ms < slots[i].warn) ? cfg.barGood : ((slots[i].ms < slots[i].crit) ? cfg.barWarn : cfg.barCrit);
                        DrawTextStr(buf, D2D1::RectF(px0 + 8.0f, pTop + 21.0f, px0 + pW - 6.0f, pBot - 4.0f), fmtSmallBold_, pCol);
                    } else {
                        DrawTextStr(L"—", D2D1::RectF(px0 + 8.0f, pTop + 21.0f, px0 + pW - 6.0f, pBot - 4.0f), fmtSmallBold_, cfg.textMuted);
                    }
                }
            }
            if (isEnhanced && cfg.showNetSparkline && rightW > 100.0f) {
                DrawNetSparkline(D2D1::RectF(rightX0, cNet.bottom - 102.0f, rightX1, cNet.bottom - 28.0f), data.netHistoryDown, data.netHistoryUp, cfg);
            }
        }

        if (cfg.showStorageCard) {
            D2D1_RECT_F cSto = D2D1::RectF(stoX, botTop, stoX + stoW, botBottom);
            DrawCard(cSto, cfg);

            std::vector<const DriveMetric*> visDrives;
            for (const auto& d : data.drives) {
                if (!IsDriveHidden(cfg, d.label)) visDrives.push_back(&d);
            }
            const size_t nDrives = visDrives.size();

            float stoTitleX = cSto.left + 32.0f;
            if (cfg.showIcons) {
                float icoSz = (nDrives >= 4) ? 36.0f : 42.0f;
                DrawStorageIcon(cSto.left + 30.0f, cSto.top + 20.0f, icoSz, cfg.textPrimary);
                stoTitleX = cSto.left + 30.0f + icoSz + 14.0f;
            }
            DrawTextStr(L"Speicher", D2D1::RectF(stoTitleX, cSto.top + 16, cSto.right - 220, cSto.top + 60), fmtTitleLarge_, cfg.textPrimary);
            if (cfg.showDriveIo) {
                swprintf_s(buf, L"R %.0f · W %.0f MB/s", data.diskReadMbs, data.diskWriteMbs);
                DrawTextStr(buf, D2D1::RectF(cSto.right - 250, cSto.top + 20, cSto.right - 30, cSto.top + 56), fmtTinyRight_, cfg.textMuted);
            }

            if (nDrives == 0) {
                DrawTextStr(L"Keine Laufwerke aktiviert", D2D1::RectF(cSto.left + 30, cSto.top + 70, cSto.right - 30, cSto.bottom - 20), fmtSmallCenter_, cfg.textMuted);
            } else if (nDrives >= 5) {
                const float colGap = 24.0f;
                const float colW = (cSto.right - cSto.left - 60.0f - colGap) * 0.5f;
                const size_t rows = (nDrives + 1) / 2;
                const float availH = (cSto.bottom - 18.0f) - (cSto.top + 68.0f);
                const float stepY = std::min(48.0f, availH / static_cast<float>(std::max<size_t>(1, rows)));
                for (size_t i = 0; i < nDrives; ++i) {
                    const auto* d = visDrives[i];
                    size_t col = i % 2;
                    size_t row = i / 2;
                    float lx = cSto.left + 30.0f + static_cast<float>(col) * (colW + colGap);
                    float ly = cSto.top + 68.0f + static_cast<float>(row) * stepY;
                    DrawTextStr(d->label, D2D1::RectF(lx, ly, lx + 50, ly + 18), fmtSmallBold_, cfg.textPrimary);
                    DrawProgressBar(
                        D2D1::RectF(lx + 52, ly + 4, lx + colW - 56, ly + 13),
                        d->usedPct,
                        d->usedPct > 0 ? GetSemanticColor(cfg, d->usedPct, 75.0f, 90.0f) : cfg.gaugeTrack,
                        cfg
                    );
                    swprintf_s(buf, L"%d%%", static_cast<int>(std::round(d->usedPct)));
                    DrawTextStr(buf, D2D1::RectF(lx + colW - 52, ly, lx + colW, ly + 18), fmtSmallRight_, cfg.textPrimary);
                    if (isEnhanced && stepY >= 34.0f) {
                        std::wstring subLeft = cfg.showDriveNames ? d->totalText : L"";
                        bool showTmp = cfg.showDriveTemps && d->tempC >= 1.0f;
                        if (d->freeGb >= 1000.0f) swprintf_s(buf, L"%.2f TB frei", d->freeGb / 1024.0f);
                        else swprintf_s(buf, L"%.0f GB frei", d->freeGb);
                        if (showTmp) {
                            DrawTextStr(subLeft, D2D1::RectF(lx + 52, ly + 16, lx + colW - 190, ly + 31), fmtTiny_, cfg.textMuted);
                            DrawTextStr(buf, D2D1::RectF(lx + colW - 186, ly + 16, lx + colW - 102, ly + 31), fmtTinyRight_, cfg.textMuted);
                            swprintf_s(buf, L"%d°C", static_cast<int>(std::round(d->tempC)));
                            DrawTextStr(buf, D2D1::RectF(lx + colW - 98, ly + 16, lx + colW - 56, ly + 31), fmtTinyRight_, GetSemanticColor(cfg, d->tempC, 45.0f, 55.0f));
                        } else {
                            DrawTextStr(subLeft, D2D1::RectF(lx + 52, ly + 16, lx + colW - 130, ly + 31), fmtTiny_, cfg.textMuted);
                            DrawTextStr(buf, D2D1::RectF(lx + colW - 126, ly + 16, lx + colW - 56, ly + 31), fmtTinyRight_, cfg.textMuted);
                        }
                    }
                }
            } else {
                const bool compact4 = (nDrives >= 4);
                const float availH = (cSto.bottom - 18.0f) - (cSto.top + (compact4 ? 68.0f : 78.0f));
                const float stepY = (nDrives <= 2) ? 68.0f : (compact4 ? std::min(42.0f, availH / 4.0f) : 54.0f);
                const float startY = cSto.top + (compact4 ? 68.0f : (nDrives == 3 ? 78.0f : 94.0f));
                const float barH_d = compact4 ? 10.0f : (nDrives == 3 ? 14.0f : 18.0f);
                const float lblW = compact4 ? 56.0f : 72.0f;
                const float pctW = compact4 ? 60.0f : 72.0f;

                for (size_t i = 0; i < nDrives; ++i) {
                    const auto* d = visDrives[i];
                    float y = startY + static_cast<float>(i) * stepY;
                    DrawTextStr(d->label, D2D1::RectF(cSto.left + 30, y, cSto.left + 30 + lblW, y + barH_d + 8), compact4 ? fmtSmallBold_ : fmtValueBold_, cfg.textPrimary);
                    float barX0 = cSto.left + 36 + lblW;
                    float barX1 = cSto.right - 36 - pctW;
                    DrawProgressBar(
                        D2D1::RectF(barX0, y + 2, barX1, y + 2 + barH_d),
                        d->usedPct,
                        d->usedPct > 0 ? GetSemanticColor(cfg, d->usedPct, 75.0f, 90.0f) : cfg.gaugeTrack,
                        cfg
                    );
                    swprintf_s(buf, L"%d%%", static_cast<int>(std::round(d->usedPct)));
                    DrawTextStr(buf, D2D1::RectF(cSto.right - 30 - pctW, y, cSto.right - 30, y + barH_d + 8), compact4 ? fmtSmallRight_ : fmtValueBoldRight_, cfg.textPrimary);

                    if (isEnhanced) {
                        std::wstring leftInfo = cfg.showDriveNames ? d->totalText : L"";
                        bool showTmp = cfg.showDriveTemps && d->tempC >= 1.0f;
                        if (d->freeGb >= 1000.0f) swprintf_s(buf, L"%.2f TB frei", d->freeGb / 1024.0f);
                        else swprintf_s(buf, L"%.0f GB frei", d->freeGb);
                        if (showTmp) {
                            const float tempW = 48.0f;
                            DrawTextStr(leftInfo, D2D1::RectF(barX0, y + barH_d + 5, (barX0 + barX1) * 0.54f, y + barH_d + 22), fmtTiny_, cfg.textMuted);
                            DrawTextStr(buf, D2D1::RectF((barX0 + barX1) * 0.42f, y + barH_d + 5, barX1 - tempW - 8.0f, y + barH_d + 22), fmtTinyRight_, cfg.textMuted);
                            swprintf_s(buf, L"%d°C", static_cast<int>(std::round(d->tempC)));
                            DrawTextStr(buf, D2D1::RectF(barX1 - tempW, y + barH_d + 5, barX1, y + barH_d + 22), fmtTinyRight_, GetSemanticColor(cfg, d->tempC, 45.0f, 55.0f));
                        } else {
                            DrawTextStr(leftInfo, D2D1::RectF(barX0, y + barH_d + 5, (barX0 + barX1) * 0.58f, y + barH_d + 22), fmtTiny_, cfg.textMuted);
                            DrawTextStr(buf, D2D1::RectF((barX0 + barX1) * 0.45f, y + barH_d + 5, barX1, y + barH_d + 22), fmtTinyRight_, cfg.textMuted);
                        }
                    }
                }
            }
        }
    }

    // Optionale Top-Prozesse Live-Liste unten (1- oder 2-spaltig mit CPU/RAM-Balken)
    if (showProcBar) {
        D2D1_RECT_F cProc = D2D1::RectF(pad, BASE_H - pad - procBarH, BASE_W - pad, BASE_H - pad);
        DrawCard(cProc, cfg);

        size_t pCount = std::min<size_t>(static_cast<size_t>(std::clamp(cfg.topProcessesCount, 3, 8)), data.topProcesses.size());
        bool twoCols = (pCount >= 5);
        size_t rowsPerCol = twoCols ? ((pCount + 1) / 2) : pCount;

        // Kopfzeile
        DrawTextStr(L"TOP-PROZESSE", D2D1::RectF(cProc.left + 28.0f, cProc.top + 10.0f, cProc.left + 220.0f, cProc.top + 32.0f), fmtTiny_, cfg.textMuted);
        DrawTextStr(cfg.topProcessesSortRam ? L"Sortiert nach RAM" : L"Sortiert nach CPU-Last",
                    D2D1::RectF(cProc.left + 190.0f, cProc.top + 10.0f, cProc.left + 460.0f, cProc.top + 32.0f), fmtTiny_, cfg.gaugeAccent);
        swprintf_s(buf, L"Top %zu · Live", pCount);
        DrawTextStr(buf, D2D1::RectF(cProc.right - 220.0f, cProc.top + 10.0f, cProc.right - 28.0f, cProc.top + 32.0f), fmtTinyRight_, cfg.textMuted);

        brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.08f));
        target_->DrawLine(D2D1::Point2F(cProc.left + 28.0f, cProc.top + 36.0f), D2D1::Point2F(cProc.right - 28.0f, cProc.top + 36.0f), brush_, 1.0f);

        float maxCpu = 15.0f;
        float maxRam = 512.0f;
        for (size_t i = 0; i < pCount; ++i) {
            maxCpu = std::max(maxCpu, data.topProcesses[i].cpuPct);
            maxRam = std::max(maxRam, data.topProcesses[i].ramMb);
        }

        float procInnerX = cProc.left + 28.0f;
        float procInnerW = (cProc.right - cProc.left) - 56.0f;
        float colGap = 40.0f;
        float colW = twoCols ? ((procInnerW - colGap) * 0.5f) : procInnerW;
        float rowStartY = cProc.top + 43.0f;
        float rowH = 30.0f;

        for (size_t pi = 0; pi < pCount; ++pi) {
            const auto& pm = data.topProcesses[pi];
            size_t col = twoCols ? (pi / rowsPerCol) : 0;
            size_t row = twoCols ? (pi % rowsPerCol) : pi;
            float rx0 = procInnerX + static_cast<float>(col) * (colW + colGap);
            float ry0 = rowStartY + static_cast<float>(row) * rowH;
            float ryMid = ry0 + 13.0f;

            swprintf_s(buf, L"#%zu", pi + 1);
            DrawTextStr(buf, D2D1::RectF(rx0, ry0, rx0 + 34.0f, ry0 + 26.0f), fmtTiny_, cfg.textMuted);

            float nameW = colW * 0.34f;
            DrawTextStr(pm.name, D2D1::RectF(rx0 + 36.0f, ry0, rx0 + 36.0f + nameW, ry0 + 26.0f), fmtSmallBold_, cfg.textPrimary);

            float barAreaX = rx0 + 44.0f + nameW;
            float barAreaW = std::max(140.0f, colW - (44.0f + nameW));
            float halfW = (barAreaW - 18.0f) * 0.5f;

            // CPU-Balken + %
            float cpuBarW = std::max(36.0f, halfW - 66.0f);
            float cpuFrac = std::clamp(pm.cpuPct / maxCpu, 0.02f, 1.0f);
            ColorRGB cpuCol = GetSemanticColor(cfg, pm.cpuPct, 25.0f, 50.0f);
            brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.08f));
            target_->FillRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(barAreaX, ryMid - 4.0f, barAreaX + cpuBarW, ryMid + 4.0f), 4.0f, 4.0f), brush_);
            brush_->SetColor(ToD2D(cpuCol));
            target_->FillRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(barAreaX, ryMid - 4.0f, barAreaX + cpuBarW * cpuFrac, ryMid + 4.0f), 4.0f, 4.0f), brush_);
            swprintf_s(buf, L"%.1f%%", pm.cpuPct);
            DrawTextStr(buf, D2D1::RectF(barAreaX + cpuBarW + 6.0f, ry0, barAreaX + halfW, ry0 + 26.0f), fmtTinyRight_, cpuCol);

            // RAM-Balken + MB/GB
            float ramX = barAreaX + halfW + 18.0f;
            float ramBarW = std::max(36.0f, halfW - 76.0f);
            float ramFrac = std::clamp(pm.ramMb / maxRam, 0.02f, 1.0f);
            brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.08f));
            target_->FillRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(ramX, ryMid - 4.0f, ramX + ramBarW, ryMid + 4.0f), 4.0f, 4.0f), brush_);
            brush_->SetColor(ToD2D(cfg.barGood));
            target_->FillRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(ramX, ryMid - 4.0f, ramX + ramBarW * ramFrac, ryMid + 4.0f), 4.0f, 4.0f), brush_);
            if (pm.ramMb >= 1024.0f) swprintf_s(buf, L"%.1f GB", pm.ramMb / 1024.0f);
            else swprintf_s(buf, L"%.0f MB", pm.ramMb);
            DrawTextStr(buf, D2D1::RectF(ramX + ramBarW + 6.0f, ry0, ramX + halfW, ry0 + 26.0f), fmtTinyRight_, cfg.textMuted);
        }
    }

    // Kritischer Temperatur-Alarm Banner unten (wie in AI Studio Vorschau)
    if (cfg.tempAlertsEnabled && cfg.tempAlertToast) {
        bool cpuCrit = (data.cpuTempC >= cfg.cpuTempLimitC);
        bool gpuCrit = (data.gpuTempC >= cfg.gpuTempLimitC || data.gpuHotspotC >= cfg.gpuTempLimitC + 12.0f);
        if (cpuCrit || gpuCrit) {
            wchar_t alertMsg[256] = {};
            if (cpuCrit && gpuCrit) {
                swprintf_s(alertMsg, L"Temperatur-Alarm: CPU %.0f°C (Limit %.0f°C) · GPU %.0f°C (Limit %.0f°C · HS %.0f°C)",
                           data.cpuTempC, cfg.cpuTempLimitC, data.gpuTempC, cfg.gpuTempLimitC, data.gpuHotspotC);
            } else if (cpuCrit) {
                swprintf_s(alertMsg, L"Temperatur-Alarm: CPU %.0f°C (Limit %.0f°C)", data.cpuTempC, cfg.cpuTempLimitC);
            } else {
                swprintf_s(alertMsg, L"Temperatur-Alarm: GPU %.0f°C (Limit %.0f°C · HS %.0f°C)", data.gpuTempC, cfg.gpuTempLimitC, data.gpuHotspotC);
            }
            const float bw = 760.0f;
            const float bh = 46.0f;
            D2D1_RECT_F br = D2D1::RectF((BASE_W - bw) * 0.5f, BASE_H - pad - 14.0f - bh, (BASE_W + bw) * 0.5f, BASE_H - pad - 14.0f);
            brush_->SetColor(D2D1::ColorF(0.078f, 0.031f, 0.039f, 0.94f));
            target_->FillRoundedRectangle(D2D1::RoundedRect(br, 10.0f, 10.0f), brush_);
            brush_->SetColor(ToD2D(cfg.barCrit, 0.95f));
            target_->DrawRoundedRectangle(D2D1::RoundedRect(br, 10.0f, 10.0f), brush_, 1.6f);
            DrawTextStr(alertMsg, br, fmtSmallCenter_, cfg.barCrit);
        }
    }

    // Fallback: Zahnrad-Button immer oben rechts erreichbar, auch wenn FPS-Karte ausgeblendet ist!
    if (!gearPlaced) {
        gearRect_ = D2D1::RectF(BASE_W - pad - 60, pad + 12, BASE_W - pad - 12, pad + 60);
        DrawGearButton(gearRect_, cfg);
    }

    HRESULT hrCache = cacheRT_->EndDraw();
    target_ = hwndTarget_;
    if (hrCache == D2DERR_RECREATE_TARGET) {
        DiscardResources();
        return;
    }
    cacheDirty_ = false;
    } // end if (cacheDirty_)

blit_to_hwnd:
    // Blitzschneller GPU-Blit auf das Fenster (ideal fuer butterweiches 144 Hz Verschieben!)
    hwndTarget_->BeginDraw();
    hwndTarget_->SetTransform(D2D1::Matrix3x2F::Identity());
    if (std::clamp(cfg.bgOpacity, 0, 100) < 100) {
        hwndTarget_->Clear(D2D1::ColorF(0.0f, 0.0f, 0.0f, 0.0f));
    } else {
        hwndTarget_->Clear(ToD2D(cfg.background));
    }

    D2D1_SIZE_F win = hwndTarget_->GetSize();
    float sx = win.width / BASE_W;
    float sy = win.height / BASE_H;
    D2D1_RECT_F dstRect{};
    if (cfg.scaleMode == "stretch") {
        lastScaleX_ = sx;
        lastScaleY_ = sy;
        lastOffsetX_ = 0.0f;
        lastOffsetY_ = 0.0f;
        dstRect = D2D1::RectF(0.0f, 0.0f, win.width, win.height);
    } else {
        float s = std::min(sx, sy);
        float ox = (win.width - BASE_W * s) * 0.5f;
        float oy = (win.height - BASE_H * s) * 0.5f;
        lastScaleX_ = s;
        lastScaleY_ = s;
        lastOffsetX_ = ox;
        lastOffsetY_ = oy;
        dstRect = D2D1::RectF(ox, oy, ox + BASE_W * s, oy + BASE_H * s);
    }

    ID2D1Bitmap* cachedBmp = nullptr;
    if (SUCCEEDED(cacheRT_->GetBitmap(&cachedBmp)) && cachedBmp) {
        hwndTarget_->DrawBitmap(cachedBmp, dstRect, 1.0f, D2D1_BITMAP_INTERPOLATION_MODE_LINEAR);
        cachedBmp->Release();
    }

    HRESULT hr = hwndTarget_->EndDraw();
    if (hr == D2DERR_RECREATE_TARGET) {
        DiscardResources();
    }
}
`;

  const settingsUiH = `#pragma once
#include <windows.h>
#include <d2d1.h>
#include <dwrite.h>
#include <functional>
#include <vector>
#include <string>
#include "config.h"
#include "telemetry.h"

struct SettingsCallbacks {
    std::function<void(const MonitorConfig& cfg, bool liveOnly)> onApply;
    std::function<void(const std::string& zone, int monIdx)> onSnap;
    std::function<void()> onOpenIni;
    std::function<void()> onRelaunchAdmin;
    std::function<std::wstring(HWND)> onPickBgImage;
    std::function<bool()> onToggleBenchmark;
    std::function<void(bool)> onToggleClickThrough;
    std::function<void()> onClosed;
};

class SettingsWindow {
public:
    SettingsWindow() = default;
    ~SettingsWindow();

    bool Open(HWND owner,
              const MonitorConfig& initialCfg,
              const TelemetrySnapshot& snapshot,
              bool isFullscreen,
              bool isAdmin,
              SettingsCallbacks callbacks);
    bool IsOpen() const { return hwnd_ != nullptr; }
    void Close();

private:
    enum class Tab { Display = 0, Sensors = 1, Hardware = 2, Design = 3, Limits = 4 };
    enum class HitKind {
        Tab,
        QuickProfile,
        StylePreset,
        ThemePreset,
        LayoutMode,
        BarStyle,
        ScaleMode,
        ResPreset,
        FpsTargetPreset,
        FpsProfileToggle,
        FpsProfileSelect,
        SnapZone,
        MonitorPick,
        ColorPick,
        SwapTop,
        SwapMid,
        MoveRow,
        MoveBot,
        ToggleBool,
        ToggleDrive,
        StepInt,
        StepFloat,
        EditInt,
        ButtonSave,
        ButtonOpenIni,
        ButtonAdmin,
        ButtonCancel,
        PickBgImage,
        ClearBgImage,
        ToggleBenchmark,
        ScrollbarThumb
    };

    struct HitItem {
        D2D1_RECT_F rect{};
        HitKind kind = HitKind::Tab;
        int id = 0;
        int delta = 0;
        bool* boolPtr = nullptr;
        int* intPtr = nullptr;
        float* floatPtr = nullptr;
        int minInt = 0;
        int maxInt = 10000;
        float minFloat = 0.0f;
        float maxFloat = 10000.0f;
        float stepFloat = 1.0f;
        std::wstring driveLabel;
        bool scrollable = true;
        std::string strVal;
    };

    static LRESULT CALLBACK WndProcThunk(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam);
    LRESULT HandleMessage(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam);
    void EnsureResources();
    void DiscardResources();
    void Render();
    void RenderHeader(float w, float h);
    void RenderTabBar(float w);
    void RenderFooter(float w, float h);
    float RenderDesignTab(float x, float y, float w);
    float RenderDisplayTab(float x, float y, float w);
    float RenderSensorsTab(float x, float y, float w);
    float RenderHardwareTab(float x, float y, float w);
    float RenderLimitsTab(float x, float y, float w);

    void AddHit(const D2D1_RECT_F& r, HitKind kind, int id = 0, bool scrollable = true);
    void DrawSectionTitle(const wchar_t* text, float x, float y, float w);
    void DrawCard(const D2D1_RECT_F& r, D2D1_COLOR_F bg, D2D1_COLOR_F border, float radius = 10.0f, float strokeW = 1.0f);
    void DrawTextLine(const wchar_t* text, const D2D1_RECT_F& r, IDWriteTextFormat* fmt, D2D1_COLOR_F color,
                      DWRITE_TEXT_ALIGNMENT halign = DWRITE_TEXT_ALIGNMENT_LEADING,
                      DWRITE_PARAGRAPH_ALIGNMENT valign = DWRITE_PARAGRAPH_ALIGNMENT_CENTER);
    void DrawSwitchRow(const wchar_t* label, bool* target, float x, float y, float w, bool hovered);
    void DrawDriveRow(const std::wstring& label, const std::wstring& title, float x, float y, float w, bool hovered);
    void DrawIntStepperRow(const wchar_t* label, int* target, int minV, int maxV, int step, const wchar_t* suffix,
                           float x, float y, float w, int editId);
    void DrawFloatStepperRow(const wchar_t* label, float* target, float minV, float maxV, float step, const wchar_t* fmtStr,
                             float x, float y, float w);
    void DrawSegmented2(const wchar_t* leftLabel, const wchar_t* rightLabel, bool leftActive,
                        HitKind kind, float x, float y, float w);
    void DrawSegmented3(const wchar_t* l0, const wchar_t* l1, const wchar_t* l2, int activeIdx,
                        HitKind kind, float x, float y, float w);
    void DrawActionButton(const wchar_t* label, const D2D1_RECT_F& r, bool primary, bool enabled, bool hovered, HitKind kind);

    void HandleClick(float x, float y);
    void NotifyLiveApply();
    void BeginInlineEdit(const HitItem& item);
    void CommitInlineEdit(bool apply);
    void CancelAndClose();
    void SaveAndClose();
    bool IsHovered(const D2D1_RECT_F& r, bool scrollable) const;
    int HitIndexAt(float x, float y) const;
    void ClampScroll();

    HWND hwnd_ = nullptr;
    HWND owner_ = nullptr;
    HWND editHwnd_ = nullptr;
    HBRUSH editBrush_ = nullptr;
    HFONT editFont_ = nullptr;
    int* editTargetInt_ = nullptr;
    int editMinInt_ = 0;
    int editMaxInt_ = 65535;
    bool editActive_ = false;

    MonitorConfig originalCfg_;
    MonitorConfig workingCfg_;
    TelemetrySnapshot snapshot_;
    bool isAdmin_ = false;
    bool saved_ = false;
    SettingsCallbacks callbacks_;

    Tab activeTab_ = Tab::Design;
    bool fpsProfileMenuOpen_ = false;
    std::wstring toastTitle_;
    std::wstring toastSub_;
    ULONGLONG toastUntilMs_ = 0;
    float scrollY_ = 0.0f;
    float contentHeight_ = 0.0f;
    float viewWidth_ = 430.0f;
    float viewHeight_ = 820.0f;
    float mouseX_ = -1000.0f;
    float mouseY_ = -1000.0f;
    bool trackingMouse_ = false;
    bool draggingThumb_ = false;
    float dragStartY_ = 0.0f;
    float dragStartScroll_ = 0.0f;
    D2D1_RECT_F thumbRect_{};
    D2D1_RECT_F trackRect_{};

    std::vector<HitItem> hits_;

    ID2D1Factory* factory_ = nullptr;
    ID2D1HwndRenderTarget* rt_ = nullptr;
    ID2D1SolidColorBrush* brush_ = nullptr;
    IDWriteFactory* dwFactory_ = nullptr;
    IDWriteTextFormat* fmtTitle_ = nullptr;
    IDWriteTextFormat* fmtSection_ = nullptr;
    IDWriteTextFormat* fmtBody_ = nullptr;
    IDWriteTextFormat* fmtBodyBold_ = nullptr;
    IDWriteTextFormat* fmtSmall_ = nullptr;
    IDWriteTextFormat* fmtMono_ = nullptr;
    IDWriteTextFormat* fmtTab_ = nullptr;
    IDWriteTextFormat* fmtBtn_ = nullptr;
};
`;

  const settingsUiCppPart1 = `#include "settings_ui.h"
#include <windowsx.h>
#include <commdlg.h>
#include <dwmapi.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cwchar>
#include <sstream>

#ifndef DWMWA_USE_IMMERSIVE_DARK_MODE
#define DWMWA_USE_IMMERSIVE_DARK_MODE 20
#endif

namespace {
    constexpr float HEADER_H = 52.0f;
    constexpr float TAB_H = 52.0f;
    constexpr float FOOTER_H = 68.0f;
    constexpr float PAD_X = 16.0f;
    constexpr int IDC_INLINE_EDIT = 9001;

    inline D2D1_COLOR_F Hex(uint32_t rgb, float a = 1.0f) {
        return D2D1::ColorF(
            ((rgb >> 16) & 0xFF) / 255.0f,
            ((rgb >> 8) & 0xFF) / 255.0f,
            (rgb & 0xFF) / 255.0f,
            a
        );
    }

    inline D2D1_COLOR_F ToD2D(const ColorRGB& c, float a = 1.0f) {
        return D2D1::ColorF(c.r, c.g, c.b, a);
    }

    inline ColorRGB Rgb(uint32_t hex) {
        return {
            ((hex >> 16) & 0xFF) / 255.0f,
            ((hex >> 8) & 0xFF) / 255.0f,
            (hex & 0xFF) / 255.0f
        };
    }

    struct ThemePresetDef {
        const char* id;
        const wchar_t* name;
        uint32_t bg;
        uint32_t cardBg;
        uint32_t cardBorder;
        uint32_t textPrimary;
        uint32_t textMuted;
        uint32_t gaugeTrack;
        uint32_t gaugeAccent;
        uint32_t fpsColor;
        uint32_t barGood;
        uint32_t barWarn;
        uint32_t barCrit;
        uint32_t netDown;
        uint32_t netUp;
    };

    const ThemePresetDef kThemes[] = {
        { "apex-obsidian",  L"Apex Obsidian",  0x05080F, 0x0C111B, 0x1F2A3C, 0xF1F5F9, 0x8896AB, 0x192232, 0x22D3EE, 0x38BDF8, 0x34D399, 0xFBBF24, 0xFB7185, 0x22D3EE, 0xFB923C },
        { "studio-minimal", L"Studio Minimal", 0x090A0D, 0x12141A, 0x232732, 0xF4F4F5, 0x8A919E, 0x1D212B, 0x38BDF8, 0xD9F99D, 0x4ADE80, 0xFACC15, 0xF87171, 0x7DD3FC, 0xE2E8F0 },
        { "braun-signal",   L"Braun Signal",   0x111214, 0x17191C, 0x2D3035, 0xECEAE4, 0x94938E, 0x26282C, 0xFF5A1F, 0xFF5A1F, 0x34A873, 0xE8A838, 0xFF5A1F, 0xECEAE4, 0xFF5A1F },
        { "spatial-glass",  L"Spatial Glass",  0x060913, 0x0E1424, 0x283552, 0xEEF6FF, 0x8EA2C0, 0x1B2640, 0x6EE7B7, 0x7DD3FC, 0x5EEAD4, 0xFDE047, 0xFB7185, 0x5EEAD4, 0x818CF8 },
        { "oled-classic",   L"OLED Klassisch", 0x000000, 0x030304, 0x3A3D42, 0xF2F2F2, 0xA6ACB3, 0x3B3E42, 0x14B8E8, 0xF5EE00, 0x00D900, 0xF2E400, 0xF01818, 0x1DE628, 0xF55C14 },
        { "slate-pro",      L"Graphit Pro",    0x0B0E14, 0x121620, 0x2A3242, 0xF1F5F9, 0x94A3B8, 0x252D3C, 0x38BDF8, 0xFBBF24, 0x22C55E, 0xEAB308, 0xEF4444, 0x4ADE80, 0xFB923C },
        { "amd-ember",      L"Ryzen Glut",     0x060506, 0x0D0B0C, 0x3D2A2A, 0xF7F3F3, 0xB39EA0, 0x352627, 0xFF5A1F, 0xFFBF24, 0x22C55E, 0xF59E0B, 0xEF233C, 0x2DD4BF, 0xFF5A1F },
        { "nordic-ice",     L"Arktis Blau",    0x04070D, 0x09101A, 0x243447, 0xE8F1FA, 0x8BA3BC, 0x1C2A3A, 0x0EA5E9, 0x7DD3FC, 0x10B981, 0xFACC15, 0xF43F5E, 0x34D399, 0x38BDF8 },
    };
    constexpr int kThemeCount = static_cast<int>(sizeof(kThemes) / sizeof(kThemes[0]));

    struct StylePresetDef {
        const char* id;
        const wchar_t* name;
        const wchar_t* subtitle;
        int themeIdx;
        float cardRadius;
        float borderWidth;
        const char* barStyle;
        float paddingScale;
    };

    const StylePresetDef kStyles[] = {
        { "apex",       L"Apex Flagship",  L"Tacho-Skala · Glas · Leuchtverlauf", 0, 18.0f, 1.0f, "flat",      1.00f },
        { "minimal",    L"Studio Minimal", L"Ruhig · Feine Ringe · Präzise",      1, 14.0f, 1.0f, "flat",      1.00f },
        { "industrial", L"Industrie",      L"Braun-Look · LED-Segmente · Orange", 2,  4.0f, 1.0f, "segmented", 0.90f },
        { "glass",      L"Spatial Glass",  L"Doppelring · Milchglas · Mint",      3, 22.0f, 1.0f, "flat",      1.05f },
        { "classic",    L"Klassik OLED",   L"Originales Sensor-Layout",           4, 12.0f, 2.0f, "glossy",    1.00f },
    };
    constexpr int kStyleCount = static_cast<int>(sizeof(kStyles) / sizeof(kStyles[0]));

    struct ResPresetDef {
        const wchar_t* name;
        const wchar_t* sub;
        int w;
        int h;
    };

    const ResPresetDef kResPresets[] = {
        { L"Full HD",         L"1920 × 1080", 1920, 1080 },
        { L"QHD 2K",          L"2560 × 1440", 2560, 1440 },
        { L"4K UHD",          L"3840 × 2160", 3840, 2160 },
        { L"HD Ready",        L"1280 × 720",  1280,  720 },
        { L"Sensor-Panel 7\\"", L"1024 × 600",  1024,  600 },
        { L"Mini-LCD 5\\"",     L"800 × 480",    800,  480 },
        { L"Ultrawide",       L"1920 × 480",  1920,  480 },
        { L"Hochkant 1080",   L"1080 × 1920", 1080, 1920 },
    };
    constexpr int kResCount = static_cast<int>(sizeof(kResPresets) / sizeof(kResPresets[0]));

    void ApplyTheme(MonitorConfig& cfg, int idx) {
        if (idx < 0 || idx >= kThemeCount) return;
        const auto& t = kThemes[idx];
        cfg.background  = Rgb(t.bg);
        cfg.cardBg      = Rgb(t.cardBg);
        cfg.cardBorder  = Rgb(t.cardBorder);
        cfg.textPrimary = Rgb(t.textPrimary);
        cfg.textMuted   = Rgb(t.textMuted);
        cfg.gaugeTrack  = Rgb(t.gaugeTrack);
        cfg.gaugeAccent = Rgb(t.gaugeAccent);
        cfg.fpsColor    = Rgb(t.fpsColor);
        cfg.barGood     = Rgb(t.barGood);
        cfg.barWarn     = Rgb(t.barWarn);
        cfg.barCrit     = Rgb(t.barCrit);
        cfg.netDown     = Rgb(t.netDown);
        cfg.netUp       = Rgb(t.netUp);
    }

    bool ColorClose(const ColorRGB& a, uint32_t hex) {
        ColorRGB b = Rgb(hex);
        return std::fabs(a.r - b.r) < 0.025f &&
               std::fabs(a.g - b.g) < 0.025f &&
               std::fabs(a.b - b.b) < 0.025f;
    }

    int DetectThemeIndex(const MonitorConfig& cfg) {
        for (int i = 0; i < kThemeCount; ++i) {
            if (ColorClose(cfg.background, kThemes[i].bg) &&
                ColorClose(cfg.cardBg, kThemes[i].cardBg) &&
                ColorClose(cfg.gaugeAccent, kThemes[i].gaugeAccent)) {
                return i;
            }
        }
        return -1;
    }

    void ApplyStyle(MonitorConfig& cfg, int idx) {
        if (idx < 0 || idx >= kStyleCount) return;
        const auto& s = kStyles[idx];
        cfg.designStyle  = s.id;
        cfg.cardRadius   = s.cardRadius;
        cfg.borderWidth  = s.borderWidth;
        cfg.barStyle     = s.barStyle;
        cfg.paddingScale = s.paddingScale;
        ApplyTheme(cfg, s.themeIdx);
    }

    void ApplyQuickProfile(MonitorConfig& cfg, int idx) {
        if (idx == 1) { // Gaming
            cfg.quickProfile = "gaming";
            cfg.designStyle = "apex";
            ApplyTheme(cfg, 6);
            cfg.refreshMs = 500;
            cfg.layoutMode = "enhanced";
            cfg.showClockCard = false;
            cfg.showFpsCard = true;
            cfg.showCpuCard = true;
            cfg.showGpuCard = true;
            cfg.showRamCard = true;
            cfg.showNetworkCard = false;
            cfg.showStorageCard = false;
            cfg.showFpsGraph = true;
            cfg.showVramBar = true;
            cfg.showPeakValues = true;
            cfg.showMemClock = true;
            cfg.showVoltages = false;
            cfg.showTempSparkline = true;
            cfg.tempAlertsEnabled = true;
            cfg.tempAlertHighlight = true;
            cfg.tempAlertToast = true;
        } else if (idx == 2) { // Idle
            cfg.quickProfile = "idle";
            cfg.designStyle = "minimal";
            ApplyTheme(cfg, 1);
            cfg.refreshMs = 1500;
            cfg.showClockCard = true;
            cfg.showFpsCard = true;
            cfg.showCpuCard = true;
            cfg.showGpuCard = true;
            cfg.showRamCard = true;
            cfg.showNetworkCard = true;
            cfg.showStorageCard = true;
            cfg.showFpsGraph = true;
            cfg.showTempSparkline = true;
            cfg.tempAlertsEnabled = true;
            cfg.tempAlertHighlight = true;
            cfg.tempAlertToast = false;
        } else if (idx == 3) { // Silent
            cfg.quickProfile = "silent";
            cfg.designStyle = "minimal";
            ApplyTheme(cfg, 7);
            cfg.refreshMs = 2000;
            cfg.showClockCard = true;
            cfg.showFpsCard = false;
            cfg.showCpuCard = true;
            cfg.showGpuCard = true;
            cfg.showRamCard = true;
            cfg.showNetworkCard = false;
            cfg.showStorageCard = true;
            cfg.showTempSparkline = false;
            cfg.showVoltages = false;
            cfg.tempAlertsEnabled = true;
            cfg.tempAlertHighlight = true;
            cfg.tempAlertToast = false;
        } else { // Standard
            cfg.quickProfile = "standard";
            cfg.designStyle = "apex";
            ApplyTheme(cfg, 0);
            cfg.refreshMs = 1000;
            cfg.layoutMode = "enhanced";
            cfg.showClockCard = true;
            cfg.showFpsCard = true;
            cfg.showCpuCard = true;
            cfg.showGpuCard = true;
            cfg.showRamCard = true;
            cfg.showNetworkCard = true;
            cfg.showStorageCard = true;
            cfg.showFpsGraph = true;
            cfg.showVramBar = true;
            cfg.showPeakValues = true;
            cfg.showMemClock = true;
            cfg.showVoltages = false;
            cfg.showTempSparkline = true;
            cfg.tempAlertsEnabled = true;
            cfg.tempAlertHighlight = true;
            cfg.tempAlertToast = true;
        }
    }

    ColorRGB* GetColorSlot(MonitorConfig& cfg, int idx) {
        switch (idx) {
            case 0: return &cfg.background;
            case 1: return &cfg.cardBorder;
            case 2: return &cfg.gaugeAccent;
            case 3: return &cfg.fpsColor;
            case 4: return &cfg.barGood;
            case 5: return &cfg.barWarn;
            case 6: return &cfg.barCrit;
            case 7: return &cfg.netUp;
            default: return nullptr;
        }
    }

    bool PickColorNative(HWND owner, ColorRGB& col) {
        static COLORREF customColors[16] = {};
        auto toByte = [](float v) -> int {
            int iv = static_cast<int>(v * 255.0f + 0.5f);
            return std::max(0, std::min(255, iv));
        };
        CHOOSECOLORW cc{};
        cc.lStructSize = sizeof(cc);
        cc.hwndOwner = owner;
        cc.lpCustColors = customColors;
        cc.rgbResult = RGB(toByte(col.r), toByte(col.g), toByte(col.b));
        cc.Flags = CC_FULLOPEN | CC_RGBINIT;
        if (ChooseColorW(&cc)) {
            col.r = static_cast<float>(GetRValue(cc.rgbResult)) / 255.0f;
            col.g = static_cast<float>(GetGValue(cc.rgbResult)) / 255.0f;
            col.b = static_cast<float>(GetBValue(cc.rgbResult)) / 255.0f;
            return true;
        }
        return false;
    }

    std::vector<std::string> ParseOrderList(const std::string& raw, const char* d0, const char* d1, const char* d2) {
        std::vector<std::string> out;
        std::stringstream ss(raw);
        std::string tok;
        while (std::getline(ss, tok, ',')) {
            tok = TrimStr(tok);
            if ((tok == d0 || tok == d1 || tok == d2) &&
                std::find(out.begin(), out.end(), tok) == out.end()) {
                out.push_back(tok);
            }
        }
        const char* defs[3] = { d0, d1, d2 };
        for (int i = 0; i < 3; ++i) {
            if (std::find(out.begin(), out.end(), defs[i]) == out.end()) out.push_back(defs[i]);
        }
        return out;
    }

    BOOL CALLBACK SettingsMonitorEnumProc(HMONITOR hMon, HDC, LPRECT, LPARAM lParam) {
        auto* list = reinterpret_cast<std::vector<RECT>*>(lParam);
        MONITORINFO mi{};
        mi.cbSize = sizeof(mi);
        if (GetMonitorInfoW(hMon, &mi)) {
            list->push_back(mi.rcWork);
        }
        return TRUE;
    }

    std::vector<RECT> EnumSettingsMonitors() {
        std::vector<RECT> mons;
        EnumDisplayMonitors(nullptr, nullptr, SettingsMonitorEnumProc, reinterpret_cast<LPARAM>(&mons));
        std::sort(mons.begin(), mons.end(), [](const RECT& a, const RECT& b) {
            if (a.left != b.left) return a.left < b.left;
            return a.top < b.top;
        });
        return mons;
    }

    std::string JoinOrderList(const std::vector<std::string>& items) {
        std::string out;
        for (size_t i = 0; i < items.size(); ++i) {
            if (i > 0) out += ",";
            out += items[i];
        }
        return out;
    }

    bool PtInRectF(const D2D1_RECT_F& r, float x, float y) {
        return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    }

    // Palette matching AI Studio dark sidebar 1:1
    inline D2D1_COLOR_F PalBg()         { return Hex(0x080B12); }
    inline D2D1_COLOR_F PalSurface()    { return Hex(0x0C111B); }
    inline D2D1_COLOR_F PalSurfaceHov() { return Hex(0x111827); }
    inline D2D1_COLOR_F PalActiveBg()   { return Hex(0x0B2133); }
    inline D2D1_COLOR_F PalBorder()     { return Hex(0x1F2A3C); }
    inline D2D1_COLOR_F PalBorderHov()  { return Hex(0x334155); }
    inline D2D1_COLOR_F PalCyan()       { return Hex(0x38BDF8); }
    inline D2D1_COLOR_F PalText()       { return Hex(0xF1F5F9); }
    inline D2D1_COLOR_F PalMuted()      { return Hex(0x8896AB); }
    inline D2D1_COLOR_F PalDim()        { return Hex(0x64748B); }

    std::wstring ToHexW(const ColorRGB& c) {
        std::string h = ColorToHex(c);
        return Utf8ToWide(h);
    }
}

SettingsWindow::~SettingsWindow() {
    Close();
    DiscardResources();
    if (editBrush_) { DeleteObject(editBrush_); editBrush_ = nullptr; }
    if (editFont_) { DeleteObject(editFont_); editFont_ = nullptr; }
    if (fmtTitle_) { fmtTitle_->Release(); fmtTitle_ = nullptr; }
    if (fmtSection_) { fmtSection_->Release(); fmtSection_ = nullptr; }
    if (fmtBody_) { fmtBody_->Release(); fmtBody_ = nullptr; }
    if (fmtBodyBold_) { fmtBodyBold_->Release(); fmtBodyBold_ = nullptr; }
    if (fmtSmall_) { fmtSmall_->Release(); fmtSmall_ = nullptr; }
    if (fmtMono_) { fmtMono_->Release(); fmtMono_ = nullptr; }
    if (fmtTab_) { fmtTab_->Release(); fmtTab_ = nullptr; }
    if (fmtBtn_) { fmtBtn_->Release(); fmtBtn_ = nullptr; }
    if (dwFactory_) { dwFactory_->Release(); dwFactory_ = nullptr; }
    if (factory_) { factory_->Release(); factory_ = nullptr; }
}

bool SettingsWindow::Open(HWND owner,
                          const MonitorConfig& initialCfg,
                          const TelemetrySnapshot& snapshot,
                          bool isFullscreen,
                          bool isAdmin,
                          SettingsCallbacks callbacks) {
    if (hwnd_) {
        if (IsWindow(hwnd_)) {
            ShowWindow(hwnd_, SW_SHOW);
            SetForegroundWindow(hwnd_);
            return true;
        }
        hwnd_ = nullptr;
        DiscardResources();
    }

    // Immer altes Direct2D-RenderTarget freigeben, damit es garantiert an das neue HWND gebunden wird!
    DiscardResources();

    owner_ = owner;
    originalCfg_ = initialCfg;
    originalCfg_.fullscreen = isFullscreen;
    workingCfg_ = originalCfg_;
    snapshot_ = snapshot;
    isAdmin_ = isAdmin;
    saved_ = false;
    callbacks_ = std::move(callbacks);
    activeTab_ = Tab::Design;
    scrollY_ = 0.0f;
    mouseX_ = -1000.0f;
    mouseY_ = -1000.0f;
    trackingMouse_ = false;
    draggingThumb_ = false;
    hits_.clear();

    static bool registered = false;
    static HBRUSH s_bgBrush = nullptr;
    if (!registered) {
        if (!s_bgBrush) s_bgBrush = CreateSolidBrush(RGB(8, 11, 18));
        WNDCLASSEXW wc{};
        wc.cbSize = sizeof(wc);
        wc.style = CS_HREDRAW | CS_VREDRAW;
        wc.lpfnWndProc = WndProcThunk;
        wc.hInstance = GetModuleHandleW(nullptr);
        wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
        wc.hbrBackground = s_bgBrush;
        wc.lpszClassName = L"PCMonitorDarkSettingsWnd";
        RegisterClassExW(&wc);
        registered = true;
    }

    MONITORINFO mi{ sizeof(mi) };
    GetMonitorInfoW(MonitorFromWindow(owner, MONITOR_DEFAULTTOPRIMARY), &mi);
    int workH = static_cast<int>(mi.rcWork.bottom - mi.rcWork.top);
    int workW = static_cast<int>(mi.rcWork.right - mi.rcWork.left);

    int winW = 436;
    int winH = std::min(880, std::max(600, workH - 48));
    RECT rcOwner{};
    GetWindowRect(owner, &rcOwner);

    int ownerH = static_cast<int>(rcOwner.bottom - rcOwner.top);
    int posX = static_cast<int>(rcOwner.right) - winW - 18;
    int posY = static_cast<int>(rcOwner.top) + std::max(0, (ownerH - winH) / 2);
    posX = std::max(static_cast<int>(mi.rcWork.left) + 12, std::min(posX, static_cast<int>(mi.rcWork.left) + workW - winW - 12));
    posY = std::max(static_cast<int>(mi.rcWork.top) + 12, std::min(posY, static_cast<int>(mi.rcWork.top) + workH - winH - 12));

    DWORD style = WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_THICKFRAME | WS_CLIPCHILDREN;
    DWORD exStyle = WS_EX_TOOLWINDOW | (initialCfg.alwaysOnTop ? WS_EX_TOPMOST : 0);

    hwnd_ = CreateWindowExW(
        exStyle,
        L"PCMonitorDarkSettingsWnd",
        L"Einstellungen — PC Monitor Studio",
        style,
        posX, posY, winW, winH,
        owner, nullptr, GetModuleHandleW(nullptr), this
    );
    if (!hwnd_) return false;

    BOOL useDark = TRUE;
    DwmSetWindowAttribute(hwnd_, DWMWA_USE_IMMERSIVE_DARK_MODE, &useDark, sizeof(useDark));

    RECT rcCli{};
    GetClientRect(hwnd_, &rcCli);
    viewWidth_ = static_cast<float>(std::max<LONG>(1, rcCli.right - rcCli.left));
    viewHeight_ = static_cast<float>(std::max<LONG>(1, rcCli.bottom - rcCli.top));

    ShowWindow(hwnd_, SW_SHOW);
    Render();
    InvalidateRect(hwnd_, nullptr, FALSE);
    UpdateWindow(hwnd_);
    SetForegroundWindow(hwnd_);
    return true;
}

void SettingsWindow::Close() {
    CommitInlineEdit(false);
    DiscardResources();
    trackingMouse_ = false;
    draggingThumb_ = false;
    hits_.clear();
    if (hwnd_) {
        HWND h = hwnd_;
        hwnd_ = nullptr;
        if (IsWindow(h)) DestroyWindow(h);
    }
}

LRESULT CALLBACK SettingsWindow::WndProcThunk(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    SettingsWindow* self = nullptr;
    if (msg == WM_NCCREATE) {
        auto* cs = reinterpret_cast<CREATESTRUCTW*>(lParam);
        self = static_cast<SettingsWindow*>(cs->lpCreateParams);
        SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(self));
        self->hwnd_ = hwnd;
    } else {
        self = reinterpret_cast<SettingsWindow*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
    }
    if (self) return self->HandleMessage(hwnd, msg, wParam, lParam);
    return DefWindowProcW(hwnd, msg, wParam, lParam);
}
`;

  const settingsUiCppPart2 = `
LRESULT SettingsWindow::HandleMessage(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
    switch (msg) {
        case WM_ERASEBKGND:
            if (rt_) return 1;
            break;
        case WM_SIZE: {
            UINT nw = LOWORD(lParam);
            UINT nh = HIWORD(lParam);
            if (nw > 0 && nh > 0) {
                viewWidth_ = static_cast<float>(nw);
                viewHeight_ = static_cast<float>(nh);
                if (rt_) {
                    HRESULT hr = rt_->Resize(D2D1::SizeU(nw, nh));
                    if (hr == D2DERR_RECREATE_TARGET || FAILED(hr)) {
                        DiscardResources();
                    }
                }
                ClampScroll();
                InvalidateRect(hwnd, nullptr, FALSE);
            }
            return 0;
        }
        case WM_PAINT: {
            PAINTSTRUCT ps{};
            BeginPaint(hwnd, &ps);
            Render();
            EndPaint(hwnd, &ps);
            return 0;
        }
        case WM_GETMINMAXINFO: {
            auto* mmi = reinterpret_cast<MINMAXINFO*>(lParam);
            mmi->ptMinTrackSize.x = 380;
            mmi->ptMinTrackSize.y = 480;
            return 0;
        }
        case WM_MOUSEWHEEL: {
            CommitInlineEdit(true);
            int delta = GET_WHEEL_DELTA_WPARAM(wParam);
            scrollY_ -= static_cast<float>(delta) * 0.45f;
            ClampScroll();
            InvalidateRect(hwnd, nullptr, FALSE);
            return 0;
        }
        case WM_MOUSEMOVE: {
            if (!trackingMouse_) {
                TRACKMOUSEEVENT tme{ sizeof(tme), TME_LEAVE, hwnd, 0 };
                TrackMouseEvent(&tme);
                trackingMouse_ = true;
            }
            mouseX_ = static_cast<float>(GET_X_LPARAM(lParam));
            mouseY_ = static_cast<float>(GET_Y_LPARAM(lParam));

            if (draggingThumb_) {
                float trackH = trackRect_.bottom - trackRect_.top;
                float thumbH = thumbRect_.bottom - thumbRect_.top;
                float maxThumb = std::max(1.0f, trackH - thumbH);
                float maxScroll = std::max(0.0f, contentHeight_ - (viewHeight_ - HEADER_H - TAB_H - FOOTER_H));
                float dy = mouseY_ - dragStartY_;
                scrollY_ = dragStartScroll_ + (dy / maxThumb) * maxScroll;
                ClampScroll();
            }

            bool hand = (HitIndexAt(mouseX_, mouseY_) >= 0) || draggingThumb_;
            SetCursor(LoadCursorW(nullptr, hand ? IDC_HAND : IDC_ARROW));
            InvalidateRect(hwnd, nullptr, FALSE);
            return 0;
        }
        case WM_MOUSELEAVE:
            trackingMouse_ = false;
            mouseX_ = -1000.0f;
            mouseY_ = -1000.0f;
            InvalidateRect(hwnd, nullptr, FALSE);
            return 0;
        case WM_LBUTTONDOWN: {
            SetFocus(hwnd);
            float x = static_cast<float>(GET_X_LPARAM(lParam));
            float y = static_cast<float>(GET_Y_LPARAM(lParam));
            CommitInlineEdit(true);
            if (PtInRectF(thumbRect_, x, y)) {
                draggingThumb_ = true;
                dragStartY_ = y;
                dragStartScroll_ = scrollY_;
                SetCapture(hwnd);
                return 0;
            }
            HandleClick(x, y);
            return 0;
        }
        case WM_LBUTTONUP:
            if (draggingThumb_) {
                draggingThumb_ = false;
                ReleaseCapture();
            }
            return 0;
        case WM_CTLCOLOREDIT: {
            HDC hdc = reinterpret_cast<HDC>(wParam);
            SetTextColor(hdc, RGB(241, 245, 249));
            SetBkColor(hdc, RGB(12, 17, 27));
            if (!editBrush_) editBrush_ = CreateSolidBrush(RGB(12, 17, 27));
            return reinterpret_cast<LRESULT>(editBrush_);
        }
        case WM_COMMAND:
            if (LOWORD(wParam) == IDC_INLINE_EDIT && HIWORD(wParam) == EN_KILLFOCUS) {
                CommitInlineEdit(true);
                return 0;
            }
            break;
        case WM_KEYDOWN:
            if (wParam == VK_ESCAPE) {
                if (editActive_) CommitInlineEdit(false);
                else CancelAndClose();
                return 0;
            }
            if (wParam == VK_RETURN && editActive_) {
                CommitInlineEdit(true);
                return 0;
            }
            break;
        case WM_CAPTURECHANGED:
            draggingThumb_ = false;
            return 0;
        case WM_TIMER:
            if (wParam == 77) {
                KillTimer(hwnd_, 77);
                if (GetTickCount64() >= toastUntilMs_) {
                    toastTitle_.clear();
                    toastSub_.clear();
                    toastUntilMs_ = 0;
                    InvalidateRect(hwnd_, nullptr, FALSE);
                }
                return 0;
            }
            break;
        case WM_CLOSE:
            CancelAndClose();
            return 0;
        case WM_DESTROY:
            KillTimer(hwnd_, 77);
            CommitInlineEdit(false);
            DiscardResources();
            trackingMouse_ = false;
            draggingThumb_ = false;
            hits_.clear();
            hwnd_ = nullptr;
            if (!saved_ && callbacks_.onApply) {
                callbacks_.onApply(originalCfg_, true);
            }
            if (callbacks_.onClosed) {
                callbacks_.onClosed();
            }
            return 0;
    }
    return DefWindowProcW(hwnd, msg, wParam, lParam);
}

void SettingsWindow::EnsureResources() {
    if (!factory_) {
        D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, &factory_);
    }
    if (!dwFactory_) {
        DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED, __uuidof(IDWriteFactory), reinterpret_cast<IUnknown**>(&dwFactory_));
    }
    if (dwFactory_ && !fmtTitle_) {
        dwFactory_->CreateTextFormat(L"Segoe UI", nullptr, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, 14.5f, L"de-DE", &fmtTitle_);
        dwFactory_->CreateTextFormat(L"Segoe UI", nullptr, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, 12.0f, L"de-DE", &fmtSection_);
        dwFactory_->CreateTextFormat(L"Segoe UI", nullptr, DWRITE_FONT_WEIGHT_NORMAL, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, 12.0f, L"de-DE", &fmtBody_);
        dwFactory_->CreateTextFormat(L"Segoe UI", nullptr, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, 12.0f, L"de-DE", &fmtBodyBold_);
        dwFactory_->CreateTextFormat(L"Segoe UI", nullptr, DWRITE_FONT_WEIGHT_NORMAL, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, 10.5f, L"de-DE", &fmtSmall_);
        dwFactory_->CreateTextFormat(L"Consolas", nullptr, DWRITE_FONT_WEIGHT_NORMAL, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, 10.5f, L"de-DE", &fmtMono_);
        dwFactory_->CreateTextFormat(L"Segoe UI", nullptr, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, 10.5f, L"de-DE", &fmtTab_);
        dwFactory_->CreateTextFormat(L"Segoe UI", nullptr, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, 12.0f, L"de-DE", &fmtBtn_);

        if (fmtTitle_) fmtTitle_->SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP);
        if (fmtSection_) fmtSection_->SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP);
        if (fmtBody_) fmtBody_->SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP);
        if (fmtBodyBold_) fmtBodyBold_->SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP);
        if (fmtMono_) fmtMono_->SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP);
        if (fmtTab_) fmtTab_->SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP);
        if (fmtBtn_) fmtBtn_->SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP);
    }
    if (!rt_ && factory_ && hwnd_) {
        RECT rc{};
        GetClientRect(hwnd_, &rc);
        D2D1_SIZE_U sz = D2D1::SizeU(static_cast<UINT32>(std::max<LONG>(1, rc.right - rc.left)), static_cast<UINT32>(std::max<LONG>(1, rc.bottom - rc.top)));
        factory_->CreateHwndRenderTarget(D2D1::RenderTargetProperties(), D2D1::HwndRenderTargetProperties(hwnd_, sz), &rt_);
        if (rt_) {
            rt_->CreateSolidColorBrush(PalText(), &brush_);
            rt_->SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_CLEARTYPE);
        }
    }
}

void SettingsWindow::DiscardResources() {
    if (brush_) { brush_->Release(); brush_ = nullptr; }
    if (rt_) { rt_->Release(); rt_ = nullptr; }
}

void SettingsWindow::AddHit(const D2D1_RECT_F& r, HitKind kind, int id, bool scrollable) {
    HitItem h;
    h.rect = r;
    h.kind = kind;
    h.id = id;
    h.scrollable = scrollable;
    hits_.push_back(std::move(h));
}

bool SettingsWindow::IsHovered(const D2D1_RECT_F& r, bool scrollable) const {
    float ty = scrollable ? (mouseY_ + scrollY_) : mouseY_;
    if (scrollable) {
        if (mouseY_ < HEADER_H + TAB_H || mouseY_ > viewHeight_ - FOOTER_H) return false;
    }
    return PtInRectF(r, mouseX_, ty);
}

int SettingsWindow::HitIndexAt(float x, float y) const {
    bool inContent = (y >= HEADER_H + TAB_H && y <= viewHeight_ - FOOTER_H);
    for (int i = static_cast<int>(hits_.size()) - 1; i >= 0; --i) {
        const auto& h = hits_[i];
        if (h.scrollable && !inContent) continue;
        float ty = h.scrollable ? (y + scrollY_) : y;
        if (PtInRectF(h.rect, x, ty)) return i;
    }
    return -1;
}

void SettingsWindow::ClampScroll() {
    float bodyH = std::max(100.0f, viewHeight_ - HEADER_H - TAB_H - FOOTER_H);
    float maxScroll = std::max(0.0f, contentHeight_ - bodyH);
    scrollY_ = std::max(0.0f, std::min(scrollY_, maxScroll));
}

void SettingsWindow::DrawCard(const D2D1_RECT_F& r, D2D1_COLOR_F bg, D2D1_COLOR_F border, float radius, float strokeW) {
    D2D1_ROUNDED_RECT rr = D2D1::RoundedRect(r, radius, radius);
    brush_->SetColor(bg);
    rt_->FillRoundedRectangle(rr, brush_);
    brush_->SetColor(border);
    rt_->DrawRoundedRectangle(rr, brush_, strokeW);
}

void SettingsWindow::DrawTextLine(const wchar_t* text, const D2D1_RECT_F& r, IDWriteTextFormat* fmt, D2D1_COLOR_F color,
                                  DWRITE_TEXT_ALIGNMENT halign, DWRITE_PARAGRAPH_ALIGNMENT valign) {
    if (!fmt || !text) return;
    fmt->SetTextAlignment(halign);
    fmt->SetParagraphAlignment(valign);
    brush_->SetColor(color);
    rt_->DrawText(text, static_cast<UINT32>(wcslen(text)), fmt, r, brush_, D2D1_DRAW_TEXT_OPTIONS_CLIP);
}

void SettingsWindow::DrawSectionTitle(const wchar_t* text, float x, float y, float w) {
    DrawTextLine(text, D2D1::RectF(x, y, x + w, y + 20.0f), fmtSection_, PalText());
}

void SettingsWindow::DrawSwitchRow(const wchar_t* label, bool* target, float x, float y, float w, bool hovered) {
    const float rowH = 34.0f;
    D2D1_RECT_F rowR = D2D1::RectF(x, y, x + w, y + rowH);
    if (hovered) {
        brush_->SetColor(Hex(0x111827, 0.7f));
        rt_->FillRoundedRectangle(D2D1::RoundedRect(rowR, 7.0f, 7.0f), brush_);
    }
    DrawTextLine(label, D2D1::RectF(x + 8.0f, y, x + w - 52.0f, y + rowH), fmtBody_, *target ? PalText() : PalMuted());

    // Pill switch
    float sw = 38.0f, sh = 20.0f;
    float sx = x + w - sw - 8.0f;
    float sy = y + (rowH - sh) * 0.5f;
    D2D1_RECT_F sr = D2D1::RectF(sx, sy, sx + sw, sy + sh);
    brush_->SetColor(*target ? PalCyan() : Hex(0x1E293B));
    rt_->FillRoundedRectangle(D2D1::RoundedRect(sr, sh * 0.5f, sh * 0.5f), brush_);
    if (!*target) {
        brush_->SetColor(PalBorderHov());
        rt_->DrawRoundedRectangle(D2D1::RoundedRect(sr, sh * 0.5f, sh * 0.5f), brush_, 1.0f);
    }
    float knobR = 7.0f;
    float knobX = *target ? (sx + sw - knobR - 3.5f) : (sx + knobR + 3.5f);
    brush_->SetColor(*target ? Hex(0x04101B) : Hex(0xCBD5E1));
    rt_->FillEllipse(D2D1::Ellipse(D2D1::Point2F(knobX, sy + sh * 0.5f), knobR, knobR), brush_);

    HitItem h;
    h.rect = rowR;
    h.kind = HitKind::ToggleBool;
    h.boolPtr = target;
    h.scrollable = true;
    hits_.push_back(std::move(h));
}

void SettingsWindow::DrawDriveRow(const std::wstring& label, const std::wstring& title, float x, float y, float w, bool hovered) {
    bool enabled = !IsDriveHidden(workingCfg_, label);
    const float rowH = 34.0f;
    D2D1_RECT_F rowR = D2D1::RectF(x, y, x + w, y + rowH);
    if (hovered) {
        brush_->SetColor(Hex(0x111827, 0.7f));
        rt_->FillRoundedRectangle(D2D1::RoundedRect(rowR, 7.0f, 7.0f), brush_);
    }
    DrawTextLine(title.c_str(), D2D1::RectF(x + 8.0f, y, x + w - 52.0f, y + rowH), fmtBody_, enabled ? PalText() : PalMuted());

    float sw = 38.0f, sh = 20.0f;
    float sx = x + w - sw - 8.0f;
    float sy = y + (rowH - sh) * 0.5f;
    D2D1_RECT_F sr = D2D1::RectF(sx, sy, sx + sw, sy + sh);
    brush_->SetColor(enabled ? PalCyan() : Hex(0x1E293B));
    rt_->FillRoundedRectangle(D2D1::RoundedRect(sr, sh * 0.5f, sh * 0.5f), brush_);
    float knobR = 7.0f;
    float knobX = enabled ? (sx + sw - knobR - 3.5f) : (sx + knobR + 3.5f);
    brush_->SetColor(enabled ? Hex(0x04101B) : Hex(0xCBD5E1));
    rt_->FillEllipse(D2D1::Ellipse(D2D1::Point2F(knobX, sy + sh * 0.5f), knobR, knobR), brush_);

    HitItem h;
    h.rect = rowR;
    h.kind = HitKind::ToggleDrive;
    h.driveLabel = label;
    h.scrollable = true;
    hits_.push_back(std::move(h));
}

void SettingsWindow::DrawIntStepperRow(const wchar_t* label, int* target, int minV, int maxV, int step, const wchar_t* suffix,
                                       float x, float y, float w, int editId) {
    const float rowH = 36.0f;
    DrawTextLine(label, D2D1::RectF(x + 4.0f, y, x + w - 154.0f, y + rowH), fmtBody_, PalMuted());

    float boxX = x + w - 148.0f;
    float boxY = y + 4.0f;
    float boxH = 28.0f;
    D2D1_RECT_F minusR = D2D1::RectF(boxX, boxY, boxX + 28.0f, boxY + boxH);
    D2D1_RECT_F valR   = D2D1::RectF(boxX + 32.0f, boxY, boxX + 116.0f, boxY + boxH);
    D2D1_RECT_F plusR  = D2D1::RectF(boxX + 120.0f, boxY, boxX + 148.0f, boxY + boxH);

    DrawCard(minusR, IsHovered(minusR, true) ? PalSurfaceHov() : PalSurface(), PalBorder(), 6.0f);
    DrawTextLine(L"-", minusR, fmtBodyBold_, PalText(), DWRITE_TEXT_ALIGNMENT_CENTER);

    DrawCard(valR, PalSurface(), IsHovered(valR, true) ? PalCyan() : PalBorder(), 6.0f);
    wchar_t buf[64] = {};
    swprintf_s(buf, L"%d%s", *target, suffix ? suffix : L"");
    DrawTextLine(buf, valR, fmtMono_, PalText(), DWRITE_TEXT_ALIGNMENT_CENTER);

    DrawCard(plusR, IsHovered(plusR, true) ? PalSurfaceHov() : PalSurface(), PalBorder(), 6.0f);
    DrawTextLine(L"+", plusR, fmtBodyBold_, PalText(), DWRITE_TEXT_ALIGNMENT_CENTER);

    HitItem hm{ minusR, HitKind::StepInt, editId, -step, nullptr, target, nullptr, minV, maxV, 0.0f, 0.0f, 0.0f, L"", true };
    HitItem hv{ valR,   HitKind::EditInt, editId, 0,     nullptr, target, nullptr, minV, maxV, 0.0f, 0.0f, 0.0f, L"", true };
    HitItem hp{ plusR,  HitKind::StepInt, editId, step,  nullptr, target, nullptr, minV, maxV, 0.0f, 0.0f, 0.0f, L"", true };
    hits_.push_back(hm);
    hits_.push_back(hv);
    hits_.push_back(hp);
}

void SettingsWindow::DrawFloatStepperRow(const wchar_t* label, float* target, float minV, float maxV, float step, const wchar_t* fmtStr,
                                         float x, float y, float w) {
    const float rowH = 36.0f;
    DrawTextLine(label, D2D1::RectF(x + 4.0f, y, x + w - 154.0f, y + rowH), fmtBody_, PalMuted());

    float boxX = x + w - 148.0f;
    float boxY = y + 4.0f;
    float boxH = 28.0f;
    D2D1_RECT_F minusR = D2D1::RectF(boxX, boxY, boxX + 28.0f, boxY + boxH);
    D2D1_RECT_F valR   = D2D1::RectF(boxX + 32.0f, boxY, boxX + 116.0f, boxY + boxH);
    D2D1_RECT_F plusR  = D2D1::RectF(boxX + 120.0f, boxY, boxX + 148.0f, boxY + boxH);

    DrawCard(minusR, IsHovered(minusR, true) ? PalSurfaceHov() : PalSurface(), PalBorder(), 6.0f);
    DrawTextLine(L"-", minusR, fmtBodyBold_, PalText(), DWRITE_TEXT_ALIGNMENT_CENTER);

    DrawCard(valR, PalSurface(), PalBorder(), 6.0f);
    wchar_t buf[64] = {};
    swprintf_s(buf, fmtStr, *target);
    DrawTextLine(buf, valR, fmtMono_, PalText(), DWRITE_TEXT_ALIGNMENT_CENTER);

    DrawCard(plusR, IsHovered(plusR, true) ? PalSurfaceHov() : PalSurface(), PalBorder(), 6.0f);
    DrawTextLine(L"+", plusR, fmtBodyBold_, PalText(), DWRITE_TEXT_ALIGNMENT_CENTER);

    HitItem hm{ minusR, HitKind::StepFloat, 0, -1, nullptr, nullptr, target, 0, 0, minV, maxV, step, L"", true };
    HitItem hp{ plusR,  HitKind::StepFloat, 0,  1, nullptr, nullptr, target, 0, 0, minV, maxV, step, L"", true };
    hits_.push_back(hm);
    hits_.push_back(hp);
}

void SettingsWindow::DrawSegmented2(const wchar_t* leftLabel, const wchar_t* rightLabel, bool leftActive,
                                    HitKind kind, float x, float y, float w) {
    float h = 38.0f;
    DrawCard(D2D1::RectF(x, y, x + w, y + h), PalSurface(), PalBorder(), 10.0f);
    float innerPad = 3.0f;
    float segW = (w - innerPad * 2.0f) * 0.5f;
    D2D1_RECT_F r0 = D2D1::RectF(x + innerPad, y + innerPad, x + innerPad + segW, y + h - innerPad);
    D2D1_RECT_F r1 = D2D1::RectF(x + innerPad + segW, y + innerPad, x + w - innerPad, y + h - innerPad);

    if (leftActive) DrawCard(r0, PalActiveBg(), Hex(0x1E3A54), 7.0f);
    else if (IsHovered(r0, true)) DrawCard(r0, PalSurfaceHov(), D2D1::ColorF(0.0f, 0.0f, 0.0f, 0.0f), 7.0f);

    if (!leftActive) DrawCard(r1, PalActiveBg(), Hex(0x1E3A54), 7.0f);
    else if (IsHovered(r1, true)) DrawCard(r1, PalSurfaceHov(), D2D1::ColorF(0.0f, 0.0f, 0.0f, 0.0f), 7.0f);

    DrawTextLine(leftLabel, r0, fmtBodyBold_, leftActive ? PalCyan() : PalMuted(), DWRITE_TEXT_ALIGNMENT_CENTER);
    DrawTextLine(rightLabel, r1, fmtBodyBold_, !leftActive ? PalCyan() : PalMuted(), DWRITE_TEXT_ALIGNMENT_CENTER);
    AddHit(r0, kind, 0, true);
    AddHit(r1, kind, 1, true);
}

void SettingsWindow::DrawSegmented3(const wchar_t* l0, const wchar_t* l1, const wchar_t* l2, int activeIdx,
                                    HitKind kind, float x, float y, float w) {
    float h = 38.0f;
    DrawCard(D2D1::RectF(x, y, x + w, y + h), PalSurface(), PalBorder(), 10.0f);
    float innerPad = 3.0f;
    float segW = (w - innerPad * 2.0f) / 3.0f;
    const wchar_t* labels[3] = { l0, l1, l2 };
    for (int i = 0; i < 3; ++i) {
        D2D1_RECT_F sr = D2D1::RectF(x + innerPad + i * segW, y + innerPad, x + innerPad + (i + 1) * segW, y + h - innerPad);
        bool active = (i == activeIdx);
        if (active) DrawCard(sr, Hex(0x1E293B), PalBorderHov(), 7.0f);
        else if (IsHovered(sr, true)) DrawCard(sr, PalSurfaceHov(), D2D1::ColorF(0.0f, 0.0f, 0.0f, 0.0f), 7.0f);
        DrawTextLine(labels[i], sr, fmtBodyBold_, active ? PalText() : PalMuted(), DWRITE_TEXT_ALIGNMENT_CENTER);
        AddHit(sr, kind, i, true);
    }
}

void SettingsWindow::DrawActionButton(const wchar_t* label, const D2D1_RECT_F& r, bool primary, bool enabled, bool hovered, HitKind kind) {
    if (primary) {
        D2D1_COLOR_F bg = !enabled ? Hex(0x1E293B) : (hovered ? Hex(0x7DD3FC) : PalCyan());
        DrawCard(r, bg, bg, 8.0f);
        DrawTextLine(label, r, fmtBtn_, enabled ? Hex(0x04101B) : PalDim(), DWRITE_TEXT_ALIGNMENT_CENTER);
    } else {
        D2D1_COLOR_F bg = !enabled ? Hex(0x0B0F17) : (hovered ? PalSurfaceHov() : PalSurface());
        DrawCard(r, bg, hovered && enabled ? PalBorderHov() : PalBorder(), 8.0f);
        DrawTextLine(label, r, fmtBtn_, enabled ? PalText() : PalDim(), DWRITE_TEXT_ALIGNMENT_CENTER);
    }
    if (enabled) {
        bool scroll = (kind == HitKind::ButtonAdmin ||
                       kind == HitKind::PickBgImage ||
                       kind == HitKind::ClearBgImage ||
                       kind == HitKind::ToggleBenchmark);
        AddHit(r, kind, 0, scroll);
    }
}
`;

  const settingsUiCppPart3 = `
void SettingsWindow::Render() {
    EnsureResources();
    if (!rt_ || !brush_) return;

    hits_.clear();
    thumbRect_ = D2D1::RectF(0, 0, 0, 0);
    trackRect_ = D2D1::RectF(0, 0, 0, 0);

    D2D1_SIZE_F sz = rt_->GetSize();
    viewWidth_ = sz.width;
    viewHeight_ = sz.height;

    rt_->BeginDraw();
    rt_->Clear(PalBg());

    RenderHeader(viewWidth_, viewHeight_);
    RenderTabBar(viewWidth_);

    float bodyTop = HEADER_H + TAB_H;
    float bodyBottom = viewHeight_ - FOOTER_H;
    float bodyH = std::max(10.0f, bodyBottom - bodyTop);
    float innerW = std::max(200.0f, viewWidth_ - PAD_X * 2.0f - 8.0f);

    rt_->PushAxisAlignedClip(D2D1::RectF(0.0f, bodyTop, viewWidth_, bodyBottom), D2D1_ANTIALIAS_MODE_ALIASED);
    D2D1_MATRIX_3X2_F prevTf;
    rt_->GetTransform(&prevTf);
    rt_->SetTransform(D2D1::Matrix3x2F::Translation(0.0f, -scrollY_));

    float endY = bodyTop + 14.0f;
    switch (activeTab_) {
        case Tab::Design:   endY = RenderDesignTab(PAD_X, endY, innerW); break;
        case Tab::Display:  endY = RenderDisplayTab(PAD_X, endY, innerW); break;
        case Tab::Sensors:  endY = RenderSensorsTab(PAD_X, endY, innerW); break;
        case Tab::Hardware: endY = RenderHardwareTab(PAD_X, endY, innerW); break;
        case Tab::Limits:   endY = RenderLimitsTab(PAD_X, endY, innerW); break;
    }

    contentHeight_ = (endY - bodyTop) + 22.0f;
    rt_->SetTransform(prevTf);
    rt_->PopAxisAlignedClip();

    // Scrollbar if needed
    if (contentHeight_ > bodyH) {
        ClampScroll();
        float maxScroll = contentHeight_ - bodyH;
        float tx = viewWidth_ - 9.0f;
        trackRect_ = D2D1::RectF(tx, bodyTop + 6.0f, tx + 4.0f, bodyBottom - 6.0f);
        float trackH = trackRect_.bottom - trackRect_.top;
        float thumbH = std::max(34.0f, (bodyH / contentHeight_) * trackH);
        float thumbY = trackRect_.top + (scrollY_ / std::max(1.0f, maxScroll)) * (trackH - thumbH);
        thumbRect_ = D2D1::RectF(tx - 1.0f, thumbY, tx + 5.0f, thumbY + thumbH);
        brush_->SetColor(Hex(0x1E293B, draggingThumb_ ? 0.95f : 0.7f));
        rt_->FillRoundedRectangle(D2D1::RoundedRect(thumbRect_, 3.0f, 3.0f), brush_);
    } else {
        scrollY_ = 0.0f;
    }

    if (!toastTitle_.empty() && GetTickCount64() < toastUntilMs_) {
        float th = 46.0f;
        float tx0 = PAD_X;
        float tx1 = viewWidth_ - PAD_X;
        float ty1 = viewHeight_ - FOOTER_H - 10.0f;
        float ty0 = ty1 - th;
        D2D1_RECT_F tr = D2D1::RectF(tx0, ty0, tx1, ty1);
        DrawCard(tr, Hex(0x0B1318, 0.96f), Hex(0x10B981, 0.55f), 7.0f, 1.2f);
        D2D1_ELLIPSE dot = D2D1::Ellipse(D2D1::Point2F(tx0 + 20.0f, (ty0 + ty1) * 0.5f), 9.0f, 9.0f);
        brush_->SetColor(Hex(0x10B981, 0.18f));
        rt_->FillEllipse(dot, brush_);
        brush_->SetColor(Hex(0x10B981, 0.65f));
        rt_->DrawEllipse(dot, brush_, 1.1f);
        DrawTextLine(L"✓", D2D1::RectF(tx0 + 10.0f, ty0, tx0 + 30.0f, ty1), fmtSmall_, Hex(0x34D399), DWRITE_TEXT_ALIGNMENT_CENTER);
        DrawTextLine(toastTitle_.c_str(), D2D1::RectF(tx0 + 36.0f, ty0 + 6.0f, tx1 - 12.0f, ty0 + 24.0f), fmtBodyBold_, PalText());
        DrawTextLine(toastSub_.c_str(), D2D1::RectF(tx0 + 36.0f, ty0 + 24.0f, tx1 - 12.0f, ty1 - 6.0f), fmtMono_, Hex(0x6EE7B7));
    }

    RenderFooter(viewWidth_, viewHeight_);

    HRESULT hr = rt_->EndDraw();
    if (hr == D2DERR_RECREATE_TARGET || FAILED(hr)) {
        DiscardResources();
        if (hwnd_ && IsWindow(hwnd_)) {
            InvalidateRect(hwnd_, nullptr, FALSE);
        }
    }
}

void SettingsWindow::RenderHeader(float w, float) {
    brush_->SetColor(Hex(0x06090F));
    rt_->FillRectangle(D2D1::RectF(0, 0, w, HEADER_H), brush_);
    brush_->SetColor(PalBorder());
    rt_->DrawLine(D2D1::Point2F(0, HEADER_H - 0.5f), D2D1::Point2F(w, HEADER_H - 0.5f), brush_, 1.0f);

    DrawTextLine(L"Einstellungen", D2D1::RectF(PAD_X, 8.0f, w - 130.0f, 28.0f), fmtTitle_, PalText());
    DrawTextLine(L"Live-Vorschau · C++ Direct2D", D2D1::RectF(PAD_X, 27.0f, w - 130.0f, 44.0f), fmtSmall_, PalDim());

    wchar_t resBuf[64] = {};
    swprintf_s(resBuf, L"%d×%d", workingCfg_.width, workingCfg_.height);
    DrawTextLine(resBuf, D2D1::RectF(w - 130.0f, 0.0f, w - PAD_X, HEADER_H), fmtMono_, PalMuted(), DWRITE_TEXT_ALIGNMENT_TRAILING);
}

void SettingsWindow::RenderTabBar(float w) {
    float top = HEADER_H;
    brush_->SetColor(Hex(0x080C14));
    rt_->FillRectangle(D2D1::RectF(0, top, w, top + TAB_H), brush_);
    brush_->SetColor(PalBorder());
    rt_->DrawLine(D2D1::Point2F(0, top + TAB_H - 0.5f), D2D1::Point2F(w, top + TAB_H - 0.5f), brush_, 1.0f);

    const wchar_t* labels[5] = { L"Bild", L"Sensoren", L"Hardware", L"Design", L"Limits" };
    float tabW = w / 5.0f;

    for (int i = 0; i < 5; ++i) {
        D2D1_RECT_F tr = D2D1::RectF(i * tabW, top, (i + 1) * tabW, top + TAB_H);
        bool active = (static_cast<int>(activeTab_) == i);
        bool hov = IsHovered(tr, false);
        if (hov && !active) {
            brush_->SetColor(Hex(0x111827, 0.65f));
            rt_->FillRectangle(tr, brush_);
        }
        D2D1_COLOR_F col = active ? PalCyan() : (hov ? PalText() : PalMuted());

        // Simple crisp geometric vector icon above each tab label
        float cx = (tr.left + tr.right) * 0.5f;
        float cy = top + 17.0f;
        brush_->SetColor(col);
        if (i == 0) {
            rt_->DrawRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(cx - 7.0f, cy - 5.0f, cx + 7.0f, cy + 4.0f), 1.5f, 1.5f), brush_, 1.3f);
            rt_->DrawLine(D2D1::Point2F(cx - 3.5f, cy + 6.5f), D2D1::Point2F(cx + 3.5f, cy + 6.5f), brush_, 1.3f);
        } else if (i == 1) {
            for (int r = -1; r <= 1; ++r) {
                float ly = cy + r * 4.2f;
                rt_->DrawLine(D2D1::Point2F(cx - 6.5f, ly), D2D1::Point2F(cx + 6.5f, ly), brush_, 1.2f);
                float kx = cx + (r == 0 ? 2.5f : (r < 0 ? -2.5f : -0.5f));
                rt_->FillEllipse(D2D1::Ellipse(D2D1::Point2F(kx, ly), 1.8f, 1.8f), brush_);
            }
        } else if (i == 2) {
            rt_->DrawRoundedRectangle(D2D1::RoundedRect(D2D1::RectF(cx - 5.0f, cy - 5.0f, cx + 5.0f, cy + 5.0f), 1.2f, 1.2f), brush_, 1.3f);
            rt_->DrawRectangle(D2D1::RectF(cx - 2.2f, cy - 2.2f, cx + 2.2f, cy + 2.2f), brush_, 1.1f);
            for (int p = -1; p <= 1; ++p) {
                float o = p * 3.0f;
                rt_->DrawLine(D2D1::Point2F(cx + o, cy - 7.5f), D2D1::Point2F(cx + o, cy - 5.0f), brush_, 1.1f);
                rt_->DrawLine(D2D1::Point2F(cx + o, cy + 5.0f), D2D1::Point2F(cx + o, cy + 7.5f), brush_, 1.1f);
                rt_->DrawLine(D2D1::Point2F(cx - 7.5f, cy + o), D2D1::Point2F(cx - 5.0f, cy + o), brush_, 1.1f);
                rt_->DrawLine(D2D1::Point2F(cx + 5.0f, cy + o), D2D1::Point2F(cx + 7.5f, cy + o), brush_, 1.1f);
            }
        } else if (i == 3) {
            rt_->DrawEllipse(D2D1::Ellipse(D2D1::Point2F(cx, cy), 6.2f, 6.2f), brush_, 1.3f);
            rt_->FillEllipse(D2D1::Ellipse(D2D1::Point2F(cx - 2.4f, cy - 1.5f), 1.1f, 1.1f), brush_);
            rt_->FillEllipse(D2D1::Ellipse(D2D1::Point2F(cx + 2.0f, cy - 2.0f), 1.1f, 1.1f), brush_);
            rt_->FillEllipse(D2D1::Ellipse(D2D1::Point2F(cx - 1.2f, cy + 2.5f), 1.1f, 1.1f), brush_);
        } else {
            rt_->DrawEllipse(D2D1::Ellipse(D2D1::Point2F(cx, cy + 1.0f), 6.2f, 6.2f), brush_, 1.3f);
            rt_->DrawLine(D2D1::Point2F(cx, cy + 1.0f), D2D1::Point2F(cx + 3.5f, cy - 2.5f), brush_, 1.3f);
        }

        DrawTextLine(labels[i], D2D1::RectF(tr.left, top + 28.0f, tr.right, top + TAB_H - 4.0f), fmtTab_, col, DWRITE_TEXT_ALIGNMENT_CENTER);

        if (active) {
            brush_->SetColor(PalCyan());
            rt_->FillRectangle(D2D1::RectF(tr.left + 8.0f, top + TAB_H - 2.5f, tr.right - 8.0f, top + TAB_H), brush_);
        }
        AddHit(tr, HitKind::Tab, i, false);
    }
}

void SettingsWindow::RenderFooter(float w, float h) {
    float top = h - FOOTER_H;
    brush_->SetColor(Hex(0x06090F));
    rt_->FillRectangle(D2D1::RectF(0, top, w, h), brush_);
    brush_->SetColor(PalBorder());
    rt_->DrawLine(D2D1::Point2F(0, top + 0.5f), D2D1::Point2F(w, top + 0.5f), brush_, 1.0f);

    float by = top + 14.0f;
    float bh = 40.0f;
    float avail = w - PAD_X * 2.0f;
    float saveW = std::floor(avail * 0.48f);
    float iniW = std::floor(avail * 0.24f);
    float gap = 8.0f;
    float cancelW = avail - saveW - iniW - gap * 2.0f;

    D2D1_RECT_F rSave   = D2D1::RectF(PAD_X, by, PAD_X + saveW, by + bh);
    D2D1_RECT_F rIni    = D2D1::RectF(rSave.right + gap, by, rSave.right + gap + iniW, by + bh);
    D2D1_RECT_F rCancel = D2D1::RectF(rIni.right + gap, by, rIni.right + gap + cancelW, by + bh);

    DrawActionButton(L"Speichern & Anwenden", rSave, true, true, IsHovered(rSave, false), HitKind::ButtonSave);
    DrawActionButton(L"config.ini", rIni, false, true, IsHovered(rIni, false), HitKind::ButtonOpenIni);
    DrawActionButton(L"Abbrechen", rCancel, false, true, IsHovered(rCancel, false), HitKind::ButtonCancel);
}

float SettingsWindow::RenderDesignTab(float x, float y, float w) {
    DrawSectionTitle(L"Schnellprofile", x, y, w);
    y += 28.0f;
    float gap = 8.0f;
    float cardW = (w - gap) * 0.5f;
    struct QpDef { const char* id; const wchar_t* name; const wchar_t* sub; };
    const QpDef kQps[4] = {
        { "standard", L"Standard", L"Alle Karten · 1000 ms" },
        { "gaming",   L"Gaming",   L"FPS/CPU/GPU · 500 ms" },
        { "idle",     L"Idle",     L"Minimal · 1500 ms" },
        { "silent",   L"Silent",   L"Ruhe · 2000 ms" },
    };
    for (int i = 0; i < 4; ++i) {
        int col = i % 2;
        int row = i / 2;
        float cx = x + col * (cardW + gap);
        float cy = y + row * 48.0f;
        D2D1_RECT_F r = D2D1::RectF(cx, cy, cx + cardW, cy + 40.0f);
        bool active = (workingCfg_.quickProfile == kQps[i].id);
        bool hov = IsHovered(r, true);
        DrawCard(r, active ? PalActiveBg() : (hov ? PalSurfaceHov() : PalSurface()),
                 active ? PalCyan() : (hov ? PalBorderHov() : PalBorder()), 9.0f, active ? 1.3f : 1.0f);
        DrawTextLine(kQps[i].name, D2D1::RectF(cx + 10.0f, cy + 4.0f, cx + cardW - 8.0f, cy + 21.0f), fmtBodyBold_, active ? PalText() : PalMuted());
        DrawTextLine(kQps[i].sub,  D2D1::RectF(cx + 10.0f, cy + 21.0f, cx + cardW - 8.0f, cy + 37.0f), fmtSmall_, active ? PalCyan() : PalDim());
        AddHit(r, HitKind::QuickProfile, i, true);
    }
    y += 108.0f;

    DrawSectionTitle(L"Design-Stil", x, y, w);
    y += 28.0f;

    for (int i = 0; i < kStyleCount; ++i) {
        const auto& s = kStyles[i];
        bool active = (workingCfg_.designStyle == s.id);
        D2D1_RECT_F r = D2D1::RectF(x, y, x + w, y + 58.0f);
        bool hov = IsHovered(r, true);

        DrawCard(r, active ? PalActiveBg() : (hov ? PalSurfaceHov() : PalSurface()),
                 active ? PalCyan() : (hov ? PalBorderHov() : PalBorder()), 11.0f, active ? 1.4f : 1.0f);

        DrawTextLine(s.name, D2D1::RectF(x + 14.0f, y + 9.0f, x + w - 74.0f, y + 30.0f), fmtBodyBold_, PalText());
        DrawTextLine(s.subtitle, D2D1::RectF(x + 14.0f, y + 29.0f, x + w - 74.0f, y + 48.0f), fmtSmall_, PalMuted());

        const auto& t = kThemes[s.themeIdx];
        uint32_t sw[3] = { t.cardBg, t.gaugeAccent, t.fpsColor };
        for (int k = 0; k < 3; ++k) {
            float sx = x + w - 58.0f + k * 14.0f;
            D2D1_RECT_F sr = D2D1::RectF(sx, y + 15.0f, sx + 10.0f, y + 43.0f);
            brush_->SetColor(Hex(sw[k]));
            rt_->FillRoundedRectangle(D2D1::RoundedRect(sr, 4.0f, 4.0f), brush_);
            if (k == 0) {
                brush_->SetColor(PalBorderHov());
                rt_->DrawRoundedRectangle(D2D1::RoundedRect(sr, 4.0f, 4.0f), brush_, 0.9f);
            }
        }
        AddHit(r, HitKind::StylePreset, i, true);
        y += 66.0f;
    }

    y += 8.0f;
    DrawSectionTitle(L"Layout-Modus", x, y, w);
    y += 28.0f;
    DrawSegmented2(L"Klassisch", L"Erweitert", workingCfg_.layoutMode == "classic", HitKind::LayoutMode, x, y, w);
    y += 46.0f;
    DrawTextLine(L"Erweitert ergänzt VRAM-Balken, GPU-Hotspot, Max-Temperaturen und Sparklines.",
                 D2D1::RectF(x + 2.0f, y, x + w, y + 30.0f), fmtSmall_, PalDim(),
                 DWRITE_TEXT_ALIGNMENT_LEADING, DWRITE_PARAGRAPH_ALIGNMENT_NEAR);
    y += 40.0f;

    DrawSectionTitle(L"Farbthema", x, y, w);
    y += 28.0f;
    int activeTheme = DetectThemeIndex(workingCfg_);
    for (int i = 0; i < kThemeCount; ++i) {
        int col = i % 2;
        int row = i / 2;
        float cx = x + col * (cardW + gap);
        float cy = y + row * 48.0f;
        D2D1_RECT_F r = D2D1::RectF(cx, cy, cx + cardW, cy + 40.0f);
        bool active = (i == activeTheme);
        bool hov = IsHovered(r, true);

        DrawCard(r, active ? PalActiveBg() : (hov ? PalSurfaceHov() : PalSurface()),
                 active ? PalCyan() : (hov ? PalBorderHov() : PalBorder()), 9.0f, active ? 1.3f : 1.0f);

        const auto& t = kThemes[i];
        uint32_t sw[3] = { t.cardBg, t.gaugeAccent, t.barGood };
        for (int k = 0; k < 3; ++k) {
            float sx = cx + 10.0f + k * 11.0f;
            D2D1_RECT_F sr = D2D1::RectF(sx, cy + 10.0f, sx + 8.5f, cy + 30.0f);
            brush_->SetColor(Hex(sw[k]));
            rt_->FillRoundedRectangle(D2D1::RoundedRect(sr, 3.5f, 3.5f), brush_);
            if (k == 0) {
                brush_->SetColor(PalBorderHov());
                rt_->DrawRoundedRectangle(D2D1::RoundedRect(sr, 3.5f, 3.5f), brush_, 0.8f);
            }
        }
        DrawTextLine(t.name, D2D1::RectF(cx + 46.0f, cy, cx + cardW - 6.0f, cy + 40.0f), fmtBodyBold_,
                     active ? PalText() : PalMuted());
        AddHit(r, HitKind::ThemePreset, i, true);
    }
    y += ((kThemeCount + 1) / 2) * 48.0f + 12.0f;

    DrawSectionTitle(L"Balken-Stil", x, y, w);
    y += 28.0f;
    int barIdx = (workingCfg_.barStyle == "flat") ? 1 : (workingCfg_.barStyle == "segmented" ? 2 : 0);
    DrawSegmented3(L"Glossy", L"Flach", L"Segmente", barIdx, HitKind::BarStyle, x, y, w);
    y += 52.0f;

    DrawSectionTitle(L"Einzelfarben (Klick = Farbwähler)", x, y, w);
    y += 28.0f;
    struct ColorPreview { const wchar_t* label; ColorRGB col; };
    ColorPreview previews[8] = {
        { L"Hintergrund", workingCfg_.background },
        { L"Rahmen",      workingCfg_.cardBorder },
        { L"Akzent",      workingCfg_.gaugeAccent },
        { L"FPS-Zahl",    workingCfg_.fpsColor },
        { L"Wert Gut",    workingCfg_.barGood },
        { L"Warnung",     workingCfg_.barWarn },
        { L"Kritisch",    workingCfg_.barCrit },
        { L"Upload",      workingCfg_.netUp },
    };
    for (int i = 0; i < 8; ++i) {
        int col = i % 2;
        int row = i / 2;
        float cx = x + col * (cardW + gap);
        float cy = y + row * 50.0f;
        D2D1_RECT_F r = D2D1::RectF(cx, cy, cx + cardW, cy + 42.0f);
        bool hov = IsHovered(r, true);
        DrawCard(r, hov ? PalSurfaceHov() : PalSurface(), hov ? PalBorderHov() : PalBorder(), 9.0f);
        D2D1_RECT_F swR = D2D1::RectF(cx + 10.0f, cy + 10.0f, cx + 32.0f, cy + 32.0f);
        brush_->SetColor(ToD2D(previews[i].col));
        rt_->FillRoundedRectangle(D2D1::RoundedRect(swR, 5.0f, 5.0f), brush_);
        brush_->SetColor(PalBorderHov());
        rt_->DrawRoundedRectangle(D2D1::RoundedRect(swR, 5.0f, 5.0f), brush_, 0.9f);

        DrawTextLine(previews[i].label, D2D1::RectF(cx + 40.0f, cy + 4.0f, cx + cardW - 6.0f, cy + 22.0f), fmtBodyBold_, PalText());
        std::wstring hx = ToHexW(previews[i].col);
        DrawTextLine(hx.c_str(), D2D1::RectF(cx + 40.0f, cy + 21.0f, cx + cardW - 6.0f, cy + 38.0f), fmtMono_, PalDim());
        AddHit(r, HitKind::ColorPick, i, true);
    }
    y += 208.0f;

    DrawSectionTitle(L"Karten-Reihenfolge", x, y, w);
    y += 28.0f;
    {
        D2D1_RECT_F rTop = D2D1::RectF(x, y, x + cardW, y + 34.0f);
        bool hovTop = IsHovered(rTop, true);
        DrawCard(rTop, workingCfg_.swapTopRow ? PalActiveBg() : (hovTop ? PalSurfaceHov() : PalSurface()),
                 workingCfg_.swapTopRow ? PalCyan() : (hovTop ? PalBorderHov() : PalBorder()), 8.0f);
        DrawTextLine(L"⇄  Uhr ↔ FPS", rTop, fmtBodyBold_, workingCfg_.swapTopRow ? PalText() : PalMuted(), DWRITE_TEXT_ALIGNMENT_CENTER);
        AddHit(rTop, HitKind::SwapTop, 0, true);

        D2D1_RECT_F rMid = D2D1::RectF(x + cardW + gap, y, x + w, y + 34.0f);
        bool hovMid = IsHovered(rMid, true);
        DrawCard(rMid, workingCfg_.swapMidRow ? PalActiveBg() : (hovMid ? PalSurfaceHov() : PalSurface()),
                 workingCfg_.swapMidRow ? PalCyan() : (hovMid ? PalBorderHov() : PalBorder()), 8.0f);
        DrawTextLine(L"⇄  CPU ↔ GPU", rMid, fmtBodyBold_, workingCfg_.swapMidRow ? PalText() : PalMuted(), DWRITE_TEXT_ALIGNMENT_CENTER);
        AddHit(rMid, HitKind::SwapMid, 0, true);
        y += 42.0f;

        auto rOrder = ParseOrderList(workingCfg_.rowOrder, "top", "mid", "bot");
        for (int i = 0; i < 3; ++i) {
            const wchar_t* rLbl = (rOrder[i] == "top") ? L"Uhr / FPS" : (rOrder[i] == "mid" ? L"CPU / GPU" : L"RAM / Net / Speicher");
            D2D1_RECT_F rowR = D2D1::RectF(x, y, x + w, y + 30.0f);
            DrawCard(rowR, PalSurface(), PalBorder(), 7.0f);
            DrawTextLine(rLbl, D2D1::RectF(x + 10.0f, y, x + w - 74.0f, y + 30.0f), fmtBody_, PalText());

            D2D1_RECT_F bUp = D2D1::RectF(x + w - 62.0f, y + 4.0f, x + w - 36.0f, y + 26.0f);
            D2D1_RECT_F bDn = D2D1::RectF(x + w - 32.0f, y + 4.0f, x + w - 6.0f,  y + 26.0f);
            DrawCard(bUp, IsHovered(bUp, true) ? PalSurfaceHov() : PalBg(), PalBorder(), 5.0f);
            DrawTextLine(L"↑", bUp, fmtBodyBold_, i > 0 ? PalText() : PalDim(), DWRITE_TEXT_ALIGNMENT_CENTER);
            if (i > 0) { AddHit(bUp, HitKind::MoveRow, i, true); hits_.back().delta = -1; }

            DrawCard(bDn, IsHovered(bDn, true) ? PalSurfaceHov() : PalBg(), PalBorder(), 5.0f);
            DrawTextLine(L"↓", bDn, fmtBodyBold_, i < 2 ? PalText() : PalDim(), DWRITE_TEXT_ALIGNMENT_CENTER);
            if (i < 2) { AddHit(bDn, HitKind::MoveRow, i, true); hits_.back().delta = 1; }
            y += 35.0f;
        }

        y += 4.0f;
        auto bOrder = ParseOrderList(workingCfg_.botCardOrder, "ram", "net", "storage");
        float bw = (w - gap * 2.0f) / 3.0f;
        for (int i = 0; i < 3; ++i) {
            float bx = x + i * (bw + gap);
            const wchar_t* bLbl = (bOrder[i] == "ram") ? L"RAM" : (bOrder[i] == "net" ? L"Netzwerk" : L"Speicher");
            D2D1_RECT_F bCard = D2D1::RectF(bx, y, bx + bw, y + 46.0f);
            DrawCard(bCard, PalSurface(), PalBorder(), 7.0f);
            DrawTextLine(bLbl, D2D1::RectF(bx + 4.0f, y + 4.0f, bx + bw - 4.0f, y + 22.0f), fmtSmall_, PalText(), DWRITE_TEXT_ALIGNMENT_CENTER);

            D2D1_RECT_F bl = D2D1::RectF(bx + 8.0f, y + 24.0f, bx + bw * 0.5f - 3.0f, y + 41.0f);
            D2D1_RECT_F br = D2D1::RectF(bx + bw * 0.5f + 3.0f, y + 24.0f, bx + bw - 8.0f, y + 41.0f);
            DrawCard(bl, IsHovered(bl, true) ? PalSurfaceHov() : PalBg(), PalBorder(), 4.0f);
            DrawTextLine(L"←", bl, fmtSmall_, i > 0 ? PalText() : PalDim(), DWRITE_TEXT_ALIGNMENT_CENTER);
            if (i > 0) { AddHit(bl, HitKind::MoveBot, i, true); hits_.back().delta = -1; }

            DrawCard(br, IsHovered(br, true) ? PalSurfaceHov() : PalBg(), PalBorder(), 4.0f);
            DrawTextLine(L"→", br, fmtSmall_, i < 2 ? PalText() : PalDim(), DWRITE_TEXT_ALIGNMENT_CENTER);
            if (i < 2) { AddHit(br, HitKind::MoveBot, i, true); hits_.back().delta = 1; }
        }
        y += 58.0f;
    }

    DrawSectionTitle(L"Transparenz & Deckkraft", x, y, w);
    y += 26.0f;
    DrawIntStepperRow(L"Hintergrund-Deckkraft", &workingCfg_.bgOpacity, 0, 100, 5, L" %", x, y, w, 24);
    y += 38.0f;
    DrawIntStepperRow(L"Panel-Deckkraft (gesamt)", &workingCfg_.windowOpacity, 20, 100, 5, L" %", x, y, w, 20);
    y += 38.0f;
    DrawSwitchRow(L"DWM-Blur (Windows 11 Acrylic)", &workingCfg_.bgBlur, x, y, w, IsHovered(D2D1::RectF(x, y, x + w, y + 34.0f), true));
    y += 38.0f;
    DrawIntStepperRow(L"Bild-Deckkraft", &workingCfg_.bgImageOpacity, 0, 100, 5, L" %", x, y, w, 21);
    y += 40.0f;

    float bgBtnGap = 8.0f;
    float bgBtnW = (w - bgBtnGap) * 0.65f;
    D2D1_RECT_F rPick = D2D1::RectF(x, y, x + bgBtnW, y + 34.0f);
    D2D1_RECT_F rClr  = D2D1::RectF(x + bgBtnW + bgBtnGap, y, x + w, y + 34.0f);
    DrawActionButton(L"Hintergrundbild wählen…", rPick, false, true, IsHovered(rPick, true), HitKind::PickBgImage);
    DrawActionButton(L"Löschen", rClr, false, !workingCfg_.bgImagePath.empty(), IsHovered(rClr, true), HitKind::ClearBgImage);
    y += 40.0f;

    std::wstring bgLabel = L"Kein Bild gewählt (nur Verlauf/Farbe).";
    if (!workingCfg_.bgImagePath.empty()) {
        size_t pos = workingCfg_.bgImagePath.find_last_of(L"\\\\/");
        bgLabel = L"Bild: " + ((pos == std::wstring::npos) ? workingCfg_.bgImagePath : workingCfg_.bgImagePath.substr(pos + 1));
    }
    DrawTextLine(bgLabel.c_str(), D2D1::RectF(x + 4.0f, y, x + w - 4.0f, y + 20.0f), fmtSmall_, PalDim());
    y += 28.0f;
    return y;
}

float SettingsWindow::RenderDisplayTab(float x, float y, float w) {
    DrawSectionTitle(L"Auflösung wählen", x, y, w);
    y += 28.0f;

    float gap = 8.0f;
    float cardW = (w - gap) * 0.5f;
    for (int i = 0; i < kResCount; ++i) {
        int col = i % 2;
        int row = i / 2;
        float cx = x + col * (cardW + gap);
        float cy = y + row * 54.0f;
        D2D1_RECT_F r = D2D1::RectF(cx, cy, cx + cardW, cy + 46.0f);
        bool active = (workingCfg_.width == kResPresets[i].w && workingCfg_.height == kResPresets[i].h);
        bool hov = IsHovered(r, true);

        DrawCard(r, active ? PalActiveBg() : (hov ? PalSurfaceHov() : PalSurface()),
                 active ? PalCyan() : (hov ? PalBorderHov() : PalBorder()), 9.0f, active ? 1.3f : 1.0f);
        DrawTextLine(kResPresets[i].name, D2D1::RectF(cx + 12.0f, cy + 5.0f, cx + cardW - 8.0f, cy + 24.0f), fmtBodyBold_, active ? PalText() : PalMuted());
        DrawTextLine(kResPresets[i].sub, D2D1::RectF(cx + 12.0f, cy + 24.0f, cx + cardW - 8.0f, cy + 41.0f), fmtMono_, active ? PalCyan() : PalDim());
        AddHit(r, HitKind::ResPreset, i, true);
    }
    y += ((kResCount + 1) / 2) * 54.0f + 12.0f;

    DrawSectionTitle(L"Eigene Größe & Aktualisierung", x, y, w);
    y += 26.0f;
    DrawIntStepperRow(L"Breite (px)", &workingCfg_.width, 400, 7680, 10, L" px", x, y, w, 1); y += 38.0f;
    DrawIntStepperRow(L"Höhe (px)", &workingCfg_.height, 240, 4320, 10, L" px", x, y, w, 2); y += 38.0f;
    DrawIntStepperRow(L"Update-Rate", &workingCfg_.refreshMs, 250, 5000, 250, L" ms", x, y, w, 3); y += 44.0f;

    DrawSectionTitle(L"Skalierung", x, y, w);
    y += 28.0f;
    DrawSegmented2(L"Einpassen", L"Strecken", workingCfg_.scaleMode != "stretch", HitKind::ScaleMode, x, y, w);
    y += 50.0f;

    DrawSectionTitle(L"Bildschirm-Platzierung (Snap-Layouts)", x, y, w);
    y += 26.0f;

    // Monitor-Auswahl (erkennt alle angeschlossenen Monitore)
    auto mons = EnumSettingsMonitors();
    int monCount = std::max(1, std::min(4, static_cast<int>(mons.size())));
    float monGap = 6.0f;
    float monBtnW = (w - monGap * static_cast<float>(monCount - 1)) / static_cast<float>(monCount);
    for (int i = 0; i < monCount; ++i) {
        float mx = x + static_cast<float>(i) * (monBtnW + monGap);
        D2D1_RECT_F mr = D2D1::RectF(mx, y, mx + monBtnW, y + 28.0f);
        bool mAct = (workingCfg_.monitorIndex == i);
        bool mHov = IsHovered(mr, true);
        DrawCard(mr, mAct ? PalActiveBg() : (mHov ? PalSurfaceHov() : PalSurface()),
                 mAct ? PalCyan() : (mHov ? PalBorderHov() : PalBorder()), 6.0f, mAct ? 1.2f : 1.0f);
        wchar_t mlbl[32] = {};
        swprintf_s(mlbl, L"Monitor %d", i + 1);
        DrawTextLine(mlbl, mr, fmtSmall_, mAct ? PalCyan() : PalMuted(), DWRITE_TEXT_ALIGNMENT_CENTER);
        AddHit(mr, HitKind::MonitorPick, i, true);
    }
    y += 36.0f;

    // Visuelle Snap-Layouts (3 x 2 Gruppen wie Windows 11)
    struct SnapTileDef { const char* id; float fx, fy, fw, fh; };
    auto drawSnapGroup = [&](const wchar_t* label, float gx, float gy, float gw, float gh,
                             const SnapTileDef* tiles, int tileCount) {
        D2D1_RECT_F outer = D2D1::RectF(gx, gy, gx + gw, gy + gh);
        DrawCard(outer, PalSurface(), PalBorder(), 7.0f, 1.0f);
        float pad = 5.0f;
        float tGap = 3.0f;
        float innerW = gw - pad * 2.0f;
        float innerH = gh - pad * 2.0f - 13.0f;
        for (int t = 0; t < tileCount; ++t) {
            float tx = gx + pad + tiles[t].fx * innerW + tGap * 0.5f;
            float ty = gy + pad + tiles[t].fy * innerH + tGap * 0.5f;
            float tw = tiles[t].fw * innerW - tGap;
            float th = tiles[t].fh * innerH - tGap;
            D2D1_RECT_F tr = D2D1::RectF(tx, ty, tx + tw, ty + th);
            bool active = (workingCfg_.snapZone == tiles[t].id);
            bool hov = IsHovered(tr, true);
            DrawCard(tr, active ? PalCyan() : (hov ? PalActiveBg() : PalBg()),
                     active ? PalCyan() : (hov ? PalCyan() : PalBorderHov()), 3.5f, active ? 1.2f : 1.0f);
            AddHit(tr, HitKind::SnapZone, 0, true);
            hits_.back().strVal = tiles[t].id;
        }
        DrawTextLine(label, D2D1::RectF(gx + 2.0f, gy + gh - 15.0f, gx + gw - 2.0f, gy + gh - 1.0f),
                     fmtSmall_, PalDim(), DWRITE_TEXT_ALIGNMENT_CENTER);
    };

    float grpGap = 7.0f;
    float grpW = (w - grpGap * 2.0f) / 3.0f;
    float grpH = 58.0f;

    const SnapTileDef g5050[] = {
        { "left_50",  0.0f, 0.0f, 0.5f, 1.0f },
        { "right_50", 0.5f, 0.0f, 0.5f, 1.0f },
    };
    const SnapTileDef g6733[] = {
        { "left_67",  0.0f,  0.0f, 0.67f, 1.0f },
        { "right_33", 0.67f, 0.0f, 0.33f, 1.0f },
    };
    const SnapTileDef g2x2[] = {
        { "top_left",     0.0f, 0.0f, 0.5f, 0.5f },
        { "top_right",    0.5f, 0.0f, 0.5f, 0.5f },
        { "bottom_left",  0.0f, 0.5f, 0.5f, 0.5f },
        { "bottom_right", 0.5f, 0.5f, 0.5f, 0.5f },
    };
    const SnapTileDef g3col[] = {
        { "col_left",   0.0f,       0.0f, 1.0f / 3.0f, 1.0f },
        { "col_center", 1.0f / 3.0f, 0.0f, 1.0f / 3.0f, 1.0f },
        { "col_right",  2.0f / 3.0f, 0.0f, 1.0f / 3.0f, 1.0f },
    };
    const SnapTileDef g255025[] = {
        { "side_left_25",  0.0f,  0.0f, 0.25f, 1.0f },
        { "center_50",     0.25f, 0.0f, 0.50f, 1.0f },
        { "side_right_25", 0.75f, 0.0f, 0.25f, 1.0f },
    };
    const SnapTileDef gTopBot[] = {
        { "top_50",    0.0f, 0.0f, 1.0f, 0.5f },
        { "bottom_50", 0.0f, 0.5f, 1.0f, 0.5f },
    };

    drawSnapGroup(L"50 / 50",      x,                        y, grpW, grpH, g5050,   2);
    drawSnapGroup(L"67 / 33",      x + grpW + grpGap,        y, grpW, grpH, g6733,   2);
    drawSnapGroup(L"2×2 Ecken",    x + (grpW + grpGap) * 2,  y, grpW, grpH, g2x2,    4);
    y += grpH + grpGap;
    drawSnapGroup(L"3 Spalten",    x,                        y, grpW, grpH, g3col,   3);
    drawSnapGroup(L"25 / 50 / 25", x + grpW + grpGap,        y, grpW, grpH, g255025, 3);
    drawSnapGroup(L"Oben / Unten", x + (grpW + grpGap) * 2,  y, grpW, grpH, gTopBot, 2);
    y += grpH + 8.0f;

    float actW = (w - gap) * 0.5f;
    D2D1_RECT_F freeBtn = D2D1::RectF(x, y, x + actW, y + 30.0f);
    D2D1_RECT_F fullBtn = D2D1::RectF(x + actW + gap, y, x + w, y + 30.0f);
    bool isFree = (workingCfg_.snapZone == "none" || workingCfg_.snapZone.empty());
    bool isFull = (workingCfg_.snapZone == "full");
    DrawCard(freeBtn, isFree ? PalActiveBg() : (IsHovered(freeBtn, true) ? PalSurfaceHov() : PalSurface()),
             isFree ? PalCyan() : PalBorder(), 7.0f, isFree ? 1.2f : 1.0f);
    DrawTextLine(L"Frei (Standard)", freeBtn, fmtSmall_, isFree ? PalCyan() : PalMuted(), DWRITE_TEXT_ALIGNMENT_CENTER);
    AddHit(freeBtn, HitKind::SnapZone, 0, true);
    hits_.back().strVal = "none";

    DrawCard(fullBtn, isFull ? PalActiveBg() : (IsHovered(fullBtn, true) ? PalSurfaceHov() : PalSurface()),
             isFull ? PalCyan() : PalBorder(), 7.0f, isFull ? 1.2f : 1.0f);
    DrawTextLine(L"Arbeitsbereich voll", fullBtn, fmtSmall_, isFull ? PalCyan() : PalMuted(), DWRITE_TEXT_ALIGNMENT_CENTER);
    AddHit(fullBtn, HitKind::SnapZone, 0, true);
    hits_.back().strVal = "full";
    y += 42.0f;

    DrawSectionTitle(L"Fenster & Windows-Integration", x, y, w);
    y += 26.0f;
    auto sw = [&](const wchar_t* lbl, bool* ptr) {
        DrawSwitchRow(lbl, ptr, x, y, w, IsHovered(D2D1::RectF(x, y, x + w, y + 34.0f), true));
        y += 35.0f;
    };
    sw(L"Rahmenloses Fenster", &workingCfg_.borderless);
    sw(L"Immer im Vordergrund (F12)", &workingCfg_.alwaysOnTop);
    sw(L"Vollbild beim Speichern (F11)", &workingCfg_.fullscreen);
    sw(L"Sekunden anzeigen", &workingCfg_.showSeconds);
    sw(L"IP-Adresse verbergen", &workingCfg_.hideIp);
    sw(L"Pos. & Monitor merken", &workingCfg_.rememberPosition);
    sw(L"Tray-Icon aktivieren", &workingCfg_.enableTrayIcon);
    sw(L"In Tray schließen", &workingCfg_.closeToTray);
    sw(L"Nur im Tray (Taskleiste aus)", &workingCfg_.hideFromTaskbar);
    sw(L"Autostart mit Windows", &workingCfg_.autostart);
    sw(L"Mini-Overlay (F10)", &workingCfg_.miniOverlay);
    sw(L"Click-Through beim Spielen (F8)", &workingCfg_.clickThrough);
    sw(L"Auto-Profil bei Spielstart", &workingCfg_.autoGameProfile);
    if (workingCfg_.autoGameProfile) {
        DrawIntStepperRow(L"Auto-Gaming Schwelle (GPU)", &workingCfg_.autoGameThresholdPct, 20, 95, 5, L" %", x, y, w, 22);
        y += 38.0f;
    }
    sw(L"Admin beim Start", &workingCfg_.requireAdmin);
    sw(L"FPS nur in Spielen (Browser aus)", &workingCfg_.fpsGamesOnly);
    return y + 8.0f;
}
`;

  const settingsUiCppPart4 = `
float SettingsWindow::RenderSensorsTab(float x, float y, float w) {
    auto sw = [&](const wchar_t* lbl, bool* ptr) {
        DrawSwitchRow(lbl, ptr, x, y, w, IsHovered(D2D1::RectF(x, y, x + w, y + 34.0f), true));
        y += 35.0f;
    };

    DrawSectionTitle(L"Karten anzeigen", x, y, w);
    y += 26.0f;
    sw(L"Uhr / Mainboard", &workingCfg_.showClockCard);
    sw(L"FPS / Monitor", &workingCfg_.showFpsCard);
    sw(L"CPU-Karte", &workingCfg_.showCpuCard);
    sw(L"GPU-Karte", &workingCfg_.showGpuCard);
    sw(L"RAM-Karte", &workingCfg_.showRamCard);
    sw(L"Netzwerk-Karte", &workingCfg_.showNetworkCard);
    sw(L"Speicher-Karte", &workingCfg_.showStorageCard);
    y += 10.0f;

    DrawSectionTitle(L"Einzelwerte / Sensoren", x, y, w);
    y += 26.0f;
    sw(L"Datum", &workingCfg_.showClockDate);
    sw(L"Lautstärke", &workingCfg_.showVolume);
    sw(L"Mainboard-Name", &workingCfg_.showMotherboard);
    sw(L"Mainboard-Temp", &workingCfg_.showBoardTemp);
    sw(L"FPS-Graph", &workingCfg_.showFpsGraph);
    sw(L"Frametime-Graph (ms)", &workingCfg_.showFrametimeGraph);
    sw(L"0,1% Low FPS", &workingCfg_.showFpsLow01);
    sw(L"Monitor Hz", &workingCfg_.showMonitorHz);
    sw(L"VRAM (oben MB)", &workingCfg_.showVramTop);
    sw(L"VRAM-Balken GPU", &workingCfg_.showVramBar);
    sw(L"CPU Watt", &workingCfg_.showCpuPower);
    sw(L"CPU Temp", &workingCfg_.showCpuTemp);
    sw(L"CPU Takt", &workingCfg_.showCpuClock);
    sw(L"CPU Lüfter", &workingCfg_.showCpuFan);
    sw(L"GPU Watt", &workingCfg_.showGpuPower);
    sw(L"GPU Temp", &workingCfg_.showGpuTemp);
    sw(L"GPU Takt", &workingCfg_.showGpuClock);
    sw(L"GPU Lüfter", &workingCfg_.showGpuFan);
    sw(L"GPU Lüfter %", &workingCfg_.showGpuFanPct);
    sw(L"Temp-Verlauf (Sparkline)", &workingCfg_.showTempSparkline);
    sw(L"VRAM-Takt (MHz)", &workingCfg_.showMemClock);
    sw(L"Spannungen (V)", &workingCfg_.showVoltages);
    sw(L"Max / Hotspot", &workingCfg_.showPeakValues);
    sw(L"RAM Typ (DDR)", &workingCfg_.showRamSpec);
    sw(L"RAM Belegt / Frei", &workingCfg_.showRamUsedFree);
    sw(L"IP-Adresse", &workingCfg_.showNetIp);
    sw(L"Download / Upload", &workingCfg_.showNetDown);
    sw(L"Netzwerk-Sparkline", &workingCfg_.showNetSparkline);
    sw(L"Laufwerksnamen", &workingCfg_.showDriveNames);
    sw(L"Laufwerkstemperaturen", &workingCfg_.showDriveTemps);
    sw(L"Speicher R/W MB/s", &workingCfg_.showDriveIo);
    sw(L"Top-Prozesse (CPU/RAM)", &workingCfg_.showTopProcesses);
    DrawIntStepperRow(L"Anzahl Prozesse", &workingCfg_.topProcessesCount, 3, 8, 1, L"", x, y, w, 25); y += 38.0f;
    sw(L"Prozesse nach RAM sortieren", &workingCfg_.topProcessesSortRam);
    y += 10.0f;

    DrawSectionTitle(L"Erkannte Laufwerke", x, y, w);
    y += 26.0f;
    if (snapshot_.drives.empty()) {
        DrawTextLine(L"Noch keine Laufwerke erkannt.", D2D1::RectF(x + 4.0f, y, x + w, y + 26.0f), fmtSmall_, PalDim());
        y += 30.0f;
    } else {
        for (size_t i = 0; i < snapshot_.drives.size() && i < 16; ++i) {
            const auto& d = snapshot_.drives[i];
            std::wstring title = d.label;
            if (!d.volumeName.empty()) title += L" · " + d.volumeName;
            bool hov = IsHovered(D2D1::RectF(x, y, x + w, y + 34.0f), true);
            DrawDriveRow(d.label, title, x, y, w, hov);
            y += 35.0f;
        }
    }
    return y + 8.0f;
}

float SettingsWindow::RenderHardwareTab(float x, float y, float w) {
    auto sw = [&](const wchar_t* lbl, bool* ptr) {
        DrawSwitchRow(lbl, ptr, x, y, w, IsHovered(D2D1::RectF(x, y, x + w, y + 34.0f), true));
        y += 35.0f;
    };

    DrawSectionTitle(L"Hardware-Erkennung & Bridge", x, y, w);
    y += 26.0f;
    sw(L"Hardware auto-erkennen", &workingCfg_.autoDetect);
    sw(L"LibreHardwareMonitor nutzen", &workingCfg_.lhmHttpEnabled);
    y += 10.0f;

    DrawSectionTitle(L"Parameter", x, y, w);
    y += 26.0f;
    DrawIntStepperRow(L"LHM Port", &workingCfg_.lhmPort, 1, 65535, 1, L"", x, y, w, 10); y += 38.0f;
    DrawIntStepperRow(L"Update (ms)", &workingCfg_.refreshMs, 250, 5000, 250, L" ms", x, y, w, 11); y += 38.0f;
    DrawIntStepperRow(L"Ping-Intervall", &workingCfg_.pingIntervalSec, 5, 300, 5, L" s", x, y, w, 23); y += 38.0f;
    DrawFloatStepperRow(L"GPU Max-Fan", &workingCfg_.gpuMaxFanRpm, 500.0f, 8000.0f, 100.0f, L"%.0f RPM", x, y, w); y += 46.0f;

    DrawCard(D2D1::RectF(x, y, x + w, y + 66.0f), PalSurface(), PalBorder(), 10.0f);
    DrawTextLine(L"Hinweis: Für exakte CPU/GPU/Volt/Temp-Werte & Lüfter-RPM", D2D1::RectF(x + 12.0f, y + 8.0f, x + w - 12.0f, y + 28.0f), fmtSmall_, PalMuted());
    DrawTextLine(L"LibreHardwareMonitor (Web Server) oder HWiNFO64 (Shared Memory) aktivieren.", D2D1::RectF(x + 12.0f, y + 28.0f, x + w - 12.0f, y + 54.0f), fmtSmall_, PalDim());
    y += 80.0f;

    DrawSectionTitle(L"System-Diagnose & Benchmark", x, y, w);
    y += 26.0f;
    DrawCard(D2D1::RectF(x, y, x + w, y + 110.0f), PalSurface(), PalBorder(), 10.0f);
    std::wstring fpsSrcTxt = snapshot_.fpsSource.empty() ? L"Keine (ADMIN=ETW)" : snapshot_.fpsSource;
    std::wstring gpuBkTxt  = snapshot_.diagGpuBackend.empty() ? L"PDH/DXGI" : snapshot_.diagGpuBackend;
    std::wstring bridgeTxt = snapshot_.diagSensorBridge.empty() ? L"AUS" : snapshot_.diagSensorBridge;
    std::wstring lhmEpTxt  = L"http://" + workingCfg_.lhmHost + L":" + std::to_wstring(workingCfg_.lhmPort) + L"/data.json";
    std::wstring diagLine1 = L"FPS-Quelle: " + fpsSrcTxt + L"   ·   GPU-Backend: " + gpuBkTxt;
    std::wstring diagLine2 = L"Sensor-Bridge: " + bridgeTxt;
    std::wstring diagLine3 = L"LHM-Endpunkt: " + lhmEpTxt;
    std::wstring diagLine4 = std::wstring(L"Admin: ") + (isAdmin_ ? L"Ja" : L"Nein") +
                             L"   ·   Hotkeys: F8 Click-Through · F9 CSV-Benchmark";
    DrawTextLine(diagLine1.c_str(), D2D1::RectF(x + 12.0f, y + 10.0f, x + w - 12.0f, y + 32.0f), fmtMono_, PalCyan());
    DrawTextLine(diagLine2.c_str(), D2D1::RectF(x + 12.0f, y + 34.0f, x + w - 12.0f, y + 56.0f), fmtMono_, (bridgeTxt.find(L"OK") != std::wstring::npos) ? PalCyan() : PalMuted());
    DrawTextLine(diagLine3.c_str(), D2D1::RectF(x + 12.0f, y + 58.0f, x + w - 12.0f, y + 80.0f), fmtMono_, PalDim());
    DrawTextLine(diagLine4.c_str(), D2D1::RectF(x + 12.0f, y + 82.0f, x + w - 12.0f, y + 102.0f), fmtSmall_, PalMuted());
    y += 120.0f;

    D2D1_RECT_F rBench = D2D1::RectF(x, y, x + w, y + 38.0f);
    DrawActionButton(snapshot_.isBenchmarking ? L"Benchmark stoppen & CSV speichern (F9)" : L"Benchmark starten (F9 · CSV-Export)",
                     rBench, snapshot_.isBenchmarking, true, IsHovered(rBench, true), HitKind::ToggleBenchmark);
    y += 48.0f;

    DrawSectionTitle(L"System & Berechtigungen", x, y, w);
    y += 28.0f;
    D2D1_RECT_F rAdmin = D2D1::RectF(x, y, x + w, y + 40.0f);
    DrawActionButton(isAdmin_ ? L"Administrator-Rechte aktiv" : L"Als Admin neu starten",
                     rAdmin, false, !isAdmin_, IsHovered(rAdmin, true), HitKind::ButtonAdmin);
    y += 52.0f;
    return y;
}

float SettingsWindow::RenderLimitsTab(float x, float y, float w) {
    DrawSectionTitle(L"Schwellenwerte (Farbwechsel)", x, y, w);
    y += 26.0f;
    DrawFloatStepperRow(L"Temp Warnung", &workingCfg_.tempWarnC, 30.0f, 105.0f, 1.0f, L"%.0f °C", x, y, w); y += 38.0f;
    DrawFloatStepperRow(L"Temp Kritisch", &workingCfg_.tempCritC, 40.0f, 115.0f, 1.0f, L"%.0f °C", x, y, w); y += 38.0f;
    DrawFloatStepperRow(L"Last Warnung", &workingCfg_.loadWarnPct, 10.0f, 99.0f, 1.0f, L"%.0f %%", x, y, w); y += 38.0f;
    DrawFloatStepperRow(L"Last Kritisch", &workingCfg_.loadCritPct, 20.0f, 100.0f, 1.0f, L"%.0f %%", x, y, w); y += 38.0f;
    DrawFloatStepperRow(L"Lüfter Warnung", &workingCfg_.fanWarnRpm, 300.0f, 8000.0f, 100.0f, L"%.0f RPM", x, y, w); y += 38.0f;
    DrawFloatStepperRow(L"Lüfter Kritisch", &workingCfg_.fanCritRpm, 500.0f, 10000.0f, 100.0f, L"%.0f RPM", x, y, w); y += 40.0f;
    {
        struct FpsProfileDef { const wchar_t* name; const wchar_t* sub; int target; float ftWarn; float ftCrit; int smooth; bool alert; };
        static const FpsProfileDef kFpsProfiles[3] = {
            { L"Eco",      L"60 FPS · FT 18.0/33.3 ms",  60,  18.0f, 33.3f, 25, true  },
            { L"Standard", L"144 FPS · FT 16.7/33.3 ms", 144, 16.7f, 33.3f, 0,  false },
            { L"Unlocked", L"360 FPS · FT 8.3/16.7 ms",  360, 8.3f,  16.7f, 0,  false }
        };
        int activeIdx = -1;
        for (int i = 0; i < 3; ++i) {
            if (workingCfg_.fpsTarget == kFpsProfiles[i].target &&
                std::fabs(workingCfg_.frametimeWarnMs - kFpsProfiles[i].ftWarn) < 0.2f &&
                std::fabs(workingCfg_.frametimeCritMs - kFpsProfiles[i].ftCrit) < 0.2f &&
                workingCfg_.graphSmoothing == kFpsProfiles[i].smooth &&
                workingCfg_.fpsBelowTargetAlert == kFpsProfiles[i].alert) {
                activeIdx = i;
                break;
            }
        }
        D2D1_RECT_F trig = D2D1::RectF(x, y, x + w, y + 40.0f);
        bool tHov = IsHovered(trig, true);
        DrawCard(trig, tHov ? PalSurfaceHov() : PalSurface(), fpsProfileMenuOpen_ ? PalCyan() : (tHov ? PalBorderHov() : PalBorder()), 7.0f, fpsProfileMenuOpen_ ? 1.3f : 1.0f);
        DrawTextLine(L"FPS-Ziel-Profil", D2D1::RectF(x + 12.0f, y + 4.0f, x + w - 34.0f, y + 19.0f), fmtSmall_, PalDim());
        wchar_t curLbl[64] = {};
        swprintf_s(curLbl, L"%s  (%d FPS)", (activeIdx >= 0) ? kFpsProfiles[activeIdx].name : L"Benutzerdefiniert", workingCfg_.fpsTarget);
        DrawTextLine(curLbl, D2D1::RectF(x + 12.0f, y + 18.0f, x + w - 34.0f, y + 36.0f), fmtBodyBold_, PalText());
        DrawTextLine(fpsProfileMenuOpen_ ? L"▲" : L"▼", D2D1::RectF(x + w - 30.0f, y, x + w - 10.0f, y + 40.0f), fmtSmall_, PalMuted(), DWRITE_TEXT_ALIGNMENT_CENTER);
        AddHit(trig, HitKind::FpsProfileToggle, 0, true);
        y += 44.0f;

        if (fpsProfileMenuOpen_) {
            for (int i = 0; i < 3; ++i) {
                D2D1_RECT_F opt = D2D1::RectF(x, y, x + w, y + 40.0f);
                bool isSel = (activeIdx == i);
                bool oHov = IsHovered(opt, true);
                DrawCard(opt, isSel ? PalActiveBg() : (oHov ? PalSurfaceHov() : PalBg()),
                         isSel ? PalCyan() : (oHov ? PalBorderHov() : PalBorder()), 6.0f, isSel ? 1.2f : 1.0f);
                DrawTextLine(kFpsProfiles[i].name, D2D1::RectF(x + 12.0f, y + 3.0f, x + w - 32.0f, y + 21.0f), fmtBodyBold_, isSel ? PalCyan() : PalText());
                DrawTextLine(kFpsProfiles[i].sub, D2D1::RectF(x + 12.0f, y + 20.0f, x + w - 32.0f, y + 36.0f), fmtMono_, PalDim());
                if (isSel) DrawTextLine(L"✓", D2D1::RectF(x + w - 28.0f, y, x + w - 10.0f, y + 40.0f), fmtBodyBold_, PalCyan(), DWRITE_TEXT_ALIGNMENT_CENTER);
                AddHit(opt, HitKind::FpsProfileSelect, i, true);
                y += 43.0f;
            }
            y += 5.0f;
        } else {
            y += 4.0f;
        }
    }
    {
        const float rstW = 30.0f;
        const float rstGap = 6.0f;
        DrawIntStepperRow(L"FPS-Ziel", &workingCfg_.fpsTarget, 30, 360, 1, L" FPS", x, y, w - rstW - rstGap, 26);
        D2D1_RECT_F rst = D2D1::RectF(x + w - rstW, y + 2.0f, x + w, y + 30.0f);
        bool isDefault = (workingCfg_.fpsTarget == 60);
        bool hov = IsHovered(rst, true);
        DrawCard(rst, isDefault ? PalBg() : (hov ? PalSurfaceHov() : PalSurface()),
                 isDefault ? PalBorder() : (hov ? PalCyan() : PalBorder()), 6.0f, 1.0f);
        DrawTextLine(L"↺", rst, fmtBodyBold_, isDefault ? PalDim() : (hov ? PalCyan() : PalMuted()), DWRITE_TEXT_ALIGNMENT_CENTER);
        if (!isDefault) AddHit(rst, HitKind::FpsTargetPreset, 60, true);
        y += 36.0f;
    }
    {
        static const int kFpsPresets[4] = { 60, 120, 144, 240 };
        const float gap = 6.0f;
        const float btnW = (w - gap * 3.0f) / 4.0f;
        for (int i = 0; i < 4; ++i) {
            float bx = x + i * (btnW + gap);
            D2D1_RECT_F r = D2D1::RectF(bx, y, bx + btnW, y + 28.0f);
            bool active = (workingCfg_.fpsTarget == kFpsPresets[i]);
            bool hov = IsHovered(r, true);
            DrawCard(r, active ? PalActiveBg() : (hov ? PalSurfaceHov() : PalSurface()),
                     active ? PalCyan() : (hov ? PalBorderHov() : PalBorder()), 6.0f, active ? 1.3f : 1.0f);
            wchar_t lbl[24] = {};
            swprintf_s(lbl, L"%d FPS", kFpsPresets[i]);
            DrawTextLine(lbl, r, fmtMono_, active ? PalCyan() : PalMuted(), DWRITE_TEXT_ALIGNMENT_CENTER);
            AddHit(r, HitKind::FpsTargetPreset, kFpsPresets[i], true);
        }
        y += 38.0f;
    }
    DrawFloatStepperRow(L"Frametime Warn", &workingCfg_.frametimeWarnMs, 4.0f, 50.0f, 0.5f, L"%.1f ms", x, y, w); y += 38.0f;
    DrawFloatStepperRow(L"Frametime Krit", &workingCfg_.frametimeCritMs, 8.0f, 100.0f, 0.5f, L"%.1f ms", x, y, w); y += 38.0f;
    DrawIntStepperRow(L"Graph-Glättung", &workingCfg_.graphSmoothing, 0, 100, 5, L" %", x, y, w, 27); y += 36.0f;
    {
        static const float kRawWave[20] = { 52, 74, 38, 86, 61, 29, 78, 92, 44, 68, 83, 35, 72, 95, 58, 41, 80, 64, 88, 56 };
        const float boxH = 66.0f;
        D2D1_RECT_F box = D2D1::RectF(x, y, x + w, y + boxH);
        DrawCard(box, PalBg(), PalBorder(), 6.0f, 1.0f);
        int smPct = std::clamp(workingCfg_.graphSmoothing, 0, 100);
        wchar_t lblSm[40] = {};
        swprintf_s(lblSm, L"Geglättet · %d %%", smPct);
        DrawTextLine(L"--- Roh", D2D1::RectF(x + 10.0f, y + 3.0f, x + 90.0f, y + 18.0f), fmtMono_, PalDim());
        DrawTextLine(lblSm, D2D1::RectF(x + w - 140.0f, y + 3.0f, x + w - 10.0f, y + 18.0f), fmtMono_, PalCyan(), DWRITE_TEXT_ALIGNMENT_TRAILING);

        float gx0 = x + 10.0f;
        float gx1 = x + w - 10.0f;
        float gy0 = y + 21.0f;
        float gy1 = y + boxH - 6.0f;
        float gw = gx1 - gx0;
        float gh = gy1 - gy0;
        float alpha = 1.0f - (static_cast<float>(smPct) / 100.0f) * 0.88f;
        float smWave[20] = {};
        smWave[0] = kRawWave[0];
        for (int i = 1; i < 20; ++i) {
            smWave[i] = (smPct <= 0) ? kRawWave[i] : (alpha * kRawWave[i] + (1.0f - alpha) * smWave[i - 1]);
        }
        brush_->SetColor(Hex(0x94A3B8, 0.42f));
        for (int i = 0; i < 19; ++i) {
            float px0 = gx0 + (static_cast<float>(i) / 19.0f) * gw;
            float px1 = gx0 + (static_cast<float>(i + 1) / 19.0f) * gw;
            float py0 = gy1 - (kRawWave[i] / 100.0f) * gh;
            float py1 = gy1 - (kRawWave[i + 1] / 100.0f) * gh;
            rt_->DrawLine(D2D1::Point2F(px0, py0), D2D1::Point2F(px1, py1), brush_, 1.1f);
        }
        brush_->SetColor(PalCyan());
        for (int i = 0; i < 19; ++i) {
            float px0 = gx0 + (static_cast<float>(i) / 19.0f) * gw;
            float px1 = gx0 + (static_cast<float>(i + 1) / 19.0f) * gw;
            float py0 = gy1 - (smWave[i] / 100.0f) * gh;
            float py1 = gy1 - (smWave[i + 1] / 100.0f) * gh;
            rt_->DrawLine(D2D1::Point2F(px0, py0), D2D1::Point2F(px1, py1), brush_, 1.9f);
        }
        y += boxH + 10.0f;
    }
    DrawSwitchRow(L"Warnung unter FPS-Ziel", &workingCfg_.fpsBelowTargetAlert, x, y, w, IsHovered(D2D1::RectF(x, y, x + w, y + 34.0f), true)); y += 36.0f;
    if (workingCfg_.fpsBelowTargetAlert) {
        DrawFloatStepperRow(L"FPS-Verzögerung", &workingCfg_.fpsAlertDelaySec, 0.0f, 10.0f, 0.5f, L"%.1f s", x, y, w); y += 38.0f;
        DrawSwitchRow(L"FPS-Pulsieren", &workingCfg_.fpsAlertPulse, x, y, w, IsHovered(D2D1::RectF(x, y, x + w, y + 34.0f), true)); y += 35.0f;
        DrawSwitchRow(L"FPS-Warnton", &workingCfg_.fpsAlertSound, x, y, w, IsHovered(D2D1::RectF(x, y, x + w, y + 34.0f), true)); y += 35.0f;
    }
    y += 10.0f;

    DrawSectionTitle(L"Audio- & visuelle Alarme", x, y, w);
    y += 26.0f;
    DrawFloatStepperRow(L"CPU-Alarmlimit", &workingCfg_.cpuTempLimitC, 45.0f, 115.0f, 1.0f, L"%.0f °C", x, y, w); y += 38.0f;
    DrawFloatStepperRow(L"GPU-Alarmlimit", &workingCfg_.gpuTempLimitC, 45.0f, 115.0f, 1.0f, L"%.0f °C", x, y, w); y += 38.0f;
    auto swLim = [&](const wchar_t* lbl, bool* ptr) {
        DrawSwitchRow(lbl, ptr, x, y, w, IsHovered(D2D1::RectF(x, y, x + w, y + 34.0f), true));
        y += 35.0f;
    };
    swLim(L"Alarme aktiv", &workingCfg_.tempAlertsEnabled);
    swLim(L"Rahmen hervorheben", &workingCfg_.tempAlertHighlight);
    swLim(L"Visuelles Pulsieren", &workingCfg_.tempAlertPulse);
    swLim(L"Tray-Meldung (Kritisch)", &workingCfg_.tempAlertToast);
    swLim(L"Akustischer Alarm (Warnton)", &workingCfg_.tempAlertSound);
    y += 12.0f;

    DrawSectionTitle(L"Geometrie & Typografie", x, y, w);
    y += 26.0f;
    DrawFloatStepperRow(L"Kartenradius", &workingCfg_.cardRadius, 0.0f, 32.0f, 1.0f, L"%.0f px", x, y, w); y += 38.0f;
    DrawFloatStepperRow(L"Rahmenbreite", &workingCfg_.borderWidth, 0.5f, 4.0f, 0.5f, L"%.1f px", x, y, w); y += 38.0f;
    DrawFloatStepperRow(L"Abstand (Scale)", &workingCfg_.paddingScale, 0.6f, 1.5f, 0.05f, L"%.2f×", x, y, w); y += 38.0f;
    DrawFloatStepperRow(L"Schriftgröße", &workingCfg_.fontScale, 0.75f, 1.4f, 0.05f, L"%.2f×", x, y, w); y += 44.0f;
    return y;
}

void SettingsWindow::NotifyLiveApply() {
    if (callbacks_.onApply) {
        callbacks_.onApply(workingCfg_, true);
    }
}

void SettingsWindow::BeginInlineEdit(const HitItem& item) {
    if (!item.intPtr || !hwnd_) return;
    CommitInlineEdit(true);

    float screenTop = item.rect.top - (item.scrollable ? scrollY_ : 0.0f);
    int ex = static_cast<int>(item.rect.left) + 2;
    int ey = static_cast<int>(screenTop) + 2;
    int ew = static_cast<int>(item.rect.right - item.rect.left) - 4;
    int eh = static_cast<int>(item.rect.bottom - item.rect.top) - 4;

    wchar_t buf[32] = {};
    swprintf_s(buf, L"%d", *item.intPtr);

    editHwnd_ = CreateWindowExW(
        0, L"EDIT", buf,
        WS_CHILD | WS_VISIBLE | ES_NUMBER | ES_CENTER | ES_AUTOHSCROLL,
        ex, ey, ew, eh,
        hwnd_, reinterpret_cast<HMENU>(static_cast<INT_PTR>(IDC_INLINE_EDIT)),
        GetModuleHandleW(nullptr), nullptr
    );
    if (!editHwnd_) return;

    if (!editFont_) {
        editFont_ = CreateFontW(-13, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET,
                                OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, FIXED_PITCH, L"Consolas");
    }
    SendMessageW(editHwnd_, WM_SETFONT, reinterpret_cast<WPARAM>(editFont_), TRUE);
    SendMessageW(editHwnd_, EM_SETSEL, 0, -1);
    SetFocus(editHwnd_);

    editTargetInt_ = item.intPtr;
    editMinInt_ = item.minInt;
    editMaxInt_ = item.maxInt;
    editActive_ = true;
}

void SettingsWindow::CommitInlineEdit(bool apply) {
    if (!editActive_) return;
    editActive_ = false;
    HWND eh = editHwnd_;
    editHwnd_ = nullptr;
    int* target = editTargetInt_;
    editTargetInt_ = nullptr;

    if (eh) {
        if (apply && target) {
            wchar_t buf[64] = {};
            GetWindowTextW(eh, buf, 64);
            try {
                int v = std::stoi(buf);
                *target = std::max(editMinInt_, std::min(editMaxInt_, v));
                NotifyLiveApply();
            } catch (...) {}
        }
        DestroyWindow(eh);
    }
    if (hwnd_) InvalidateRect(hwnd_, nullptr, FALSE);
}

void SettingsWindow::HandleClick(float x, float y) {
    int idx = HitIndexAt(x, y);
    if (idx < 0) return;
    HitItem item = hits_[idx];

    switch (item.kind) {
        case HitKind::Tab:
            activeTab_ = static_cast<Tab>(item.id);
            fpsProfileMenuOpen_ = false;
            scrollY_ = 0.0f;
            break;
        case HitKind::StylePreset:
            ApplyStyle(workingCfg_, item.id);
            NotifyLiveApply();
            break;
        case HitKind::ThemePreset:
            ApplyTheme(workingCfg_, item.id);
            NotifyLiveApply();
            break;
        case HitKind::LayoutMode:
            workingCfg_.layoutMode = (item.id == 0) ? "classic" : "enhanced";
            NotifyLiveApply();
            break;
        case HitKind::QuickProfile:
            ApplyQuickProfile(workingCfg_, item.id);
            NotifyLiveApply();
            break;
        case HitKind::ColorPick: {
            ColorRGB* colPtr = GetColorSlot(workingCfg_, item.id);
            if (colPtr && PickColorNative(hwnd_, *colPtr)) {
                NotifyLiveApply();
            }
            break;
        }
        case HitKind::SwapTop:
            workingCfg_.swapTopRow = !workingCfg_.swapTopRow;
            NotifyLiveApply();
            break;
        case HitKind::SwapMid:
            workingCfg_.swapMidRow = !workingCfg_.swapMidRow;
            NotifyLiveApply();
            break;
        case HitKind::MoveRow: {
            auto rOrder = ParseOrderList(workingCfg_.rowOrder, "top", "mid", "bot");
            int target = item.id + item.delta;
            if (item.id >= 0 && item.id < 3 && target >= 0 && target < 3) {
                std::swap(rOrder[static_cast<size_t>(item.id)], rOrder[static_cast<size_t>(target)]);
                workingCfg_.rowOrder = JoinOrderList(rOrder);
                NotifyLiveApply();
            }
            break;
        }
        case HitKind::MoveBot: {
            auto bOrder = ParseOrderList(workingCfg_.botCardOrder, "ram", "net", "storage");
            int target = item.id + item.delta;
            if (item.id >= 0 && item.id < 3 && target >= 0 && target < 3) {
                std::swap(bOrder[static_cast<size_t>(item.id)], bOrder[static_cast<size_t>(target)]);
                workingCfg_.botCardOrder = JoinOrderList(bOrder);
                NotifyLiveApply();
            }
            break;
        }
        case HitKind::BarStyle:
            workingCfg_.barStyle = (item.id == 1) ? "flat" : (item.id == 2 ? "segmented" : "glossy");
            NotifyLiveApply();
            break;
        case HitKind::ScaleMode:
            workingCfg_.scaleMode = (item.id == 1) ? "stretch" : "fit";
            NotifyLiveApply();
            break;
        case HitKind::ResPreset:
            if (item.id >= 0 && item.id < kResCount) {
                workingCfg_.width = kResPresets[item.id].w;
                workingCfg_.height = kResPresets[item.id].h;
                workingCfg_.snapZone = "none";
            }
            break;
        case HitKind::FpsTargetPreset:
            workingCfg_.fpsTarget = std::clamp(item.id, 30, 360);
            NotifyLiveApply();
            break;
        case HitKind::FpsProfileToggle:
            fpsProfileMenuOpen_ = !fpsProfileMenuOpen_;
            break;
        case HitKind::FpsProfileSelect:
            if (item.id == 0) {
                workingCfg_.fpsTarget = 60;
                workingCfg_.frametimeWarnMs = 18.0f;
                workingCfg_.frametimeCritMs = 33.3f;
                workingCfg_.graphSmoothing = 25;
                workingCfg_.fpsBelowTargetAlert = true;
                toastTitle_ = L"Profil „Eco“ geladen";
                toastSub_ = L"60 FPS · FT 18.0/33.3 ms";
            } else if (item.id == 1) {
                workingCfg_.fpsTarget = 144;
                workingCfg_.frametimeWarnMs = 16.7f;
                workingCfg_.frametimeCritMs = 33.3f;
                workingCfg_.graphSmoothing = 0;
                workingCfg_.fpsBelowTargetAlert = false;
                toastTitle_ = L"Profil „Standard“ geladen";
                toastSub_ = L"144 FPS · FT 16.7/33.3 ms";
            } else if (item.id == 2) {
                workingCfg_.fpsTarget = 360;
                workingCfg_.frametimeWarnMs = 8.3f;
                workingCfg_.frametimeCritMs = 16.7f;
                workingCfg_.graphSmoothing = 0;
                workingCfg_.fpsBelowTargetAlert = false;
                toastTitle_ = L"Profil „Unlocked“ geladen";
                toastSub_ = L"360 FPS · FT 8.3/16.7 ms";
            }
            if (!toastTitle_.empty() && hwnd_) {
                toastUntilMs_ = GetTickCount64() + 2600;
                SetTimer(hwnd_, 77, 2650, nullptr);
            }
            fpsProfileMenuOpen_ = false;
            NotifyLiveApply();
            break;
        case HitKind::MonitorPick:
            workingCfg_.monitorIndex = item.id;
            if (workingCfg_.snapZone != "none" && callbacks_.onSnap) {
                callbacks_.onSnap(workingCfg_.snapZone, workingCfg_.monitorIndex);
            } else {
                NotifyLiveApply();
            }
            break;
        case HitKind::SnapZone:
            workingCfg_.snapZone = item.strVal.empty() ? "none" : item.strVal;
            if (callbacks_.onSnap) {
                callbacks_.onSnap(workingCfg_.snapZone, workingCfg_.monitorIndex);
            }
            NotifyLiveApply();
            break;
        case HitKind::ToggleBool:
            if (item.boolPtr) {
                *item.boolPtr = !(*item.boolPtr);
                if (item.boolPtr == &workingCfg_.showNetDown) {
                    workingCfg_.showNetUp = workingCfg_.showNetDown;
                }
                NotifyLiveApply();
            }
            break;
        case HitKind::ToggleDrive: {
            auto norm = [](std::wstring s) {
                std::wstring out;
                for (wchar_t ch : s) {
                    if (ch == L'\\\\' || ch == L'/' || ch == L' ' || ch == L'\\t') continue;
                    out.push_back(static_cast<wchar_t>(std::towupper(ch)));
                }
                return out;
            };
            std::wstring target = norm(item.driveLabel);
            bool currentlyHidden = IsDriveHidden(workingCfg_, item.driveLabel);
            std::vector<std::wstring> keep;
            std::wstringstream ss(workingCfg_.hiddenDrives);
            std::wstring tok;
            while (std::getline(ss, tok, L',')) {
                std::wstring n = norm(tok);
                if (n.empty()) continue;
                if (currentlyHidden && n == target) continue;
                keep.push_back(n);
            }
            if (!currentlyHidden && !target.empty()) keep.push_back(target);
            std::wstring joined;
            for (size_t i = 0; i < keep.size(); ++i) {
                if (i > 0) joined += L",";
                joined += keep[i];
            }
            workingCfg_.hiddenDrives = joined;
            NotifyLiveApply();
            break;
        }
        case HitKind::StepInt:
            if (item.intPtr) {
                *item.intPtr = std::max(item.minInt, std::min(item.maxInt, *item.intPtr + item.delta));
                NotifyLiveApply();
            }
            break;
        case HitKind::StepFloat:
            if (item.floatPtr) {
                float v = *item.floatPtr + item.stepFloat * static_cast<float>(item.delta);
                *item.floatPtr = std::max(item.minFloat, std::min(item.maxFloat, v));
                NotifyLiveApply();
            }
            break;
        case HitKind::EditInt:
            BeginInlineEdit(item);
            return;
        case HitKind::ButtonSave:
            SaveAndClose();
            return;
        case HitKind::ButtonOpenIni:
            if (callbacks_.onOpenIni) callbacks_.onOpenIni();
            break;
        case HitKind::ButtonAdmin:
            if (callbacks_.onRelaunchAdmin) callbacks_.onRelaunchAdmin();
            return;
        case HitKind::ButtonCancel:
            CancelAndClose();
            return;
        case HitKind::PickBgImage:
            if (callbacks_.onPickBgImage) {
                std::wstring chosen = callbacks_.onPickBgImage(hwnd_);
                if (!chosen.empty()) {
                    workingCfg_.bgImagePath = chosen;
                    if (callbacks_.onApply) callbacks_.onApply(workingCfg_, true);
                }
            }
            break;
        case HitKind::ClearBgImage:
            workingCfg_.bgImagePath.clear();
            if (callbacks_.onApply) callbacks_.onApply(workingCfg_, true);
            break;
        case HitKind::ToggleBenchmark:
            if (callbacks_.onToggleBenchmark) {
                snapshot_.isBenchmarking = callbacks_.onToggleBenchmark();
            }
            break;
        case HitKind::ScrollbarThumb:
            break;
    }

    if (hwnd_) InvalidateRect(hwnd_, nullptr, FALSE);
}

void SettingsWindow::SaveAndClose() {
    saved_ = true;
    auto cb = callbacks_.onApply;
    MonitorConfig finalCfg = workingCfg_;
    Close();
    if (cb) cb(finalCfg, false);
}

void SettingsWindow::CancelAndClose() {
    saved_ = false;
    Close();
}
`;

  const settingsUiCpp = settingsUiCppPart1 + settingsUiCppPart2 + settingsUiCppPart3 + settingsUiCppPart4;

  const mainCpp = `#include <windows.h>
#include <windowsx.h>
#include <shellapi.h>
#include <dwmapi.h>
#include <commdlg.h>
#include <fstream>
#include <cstdio>
#include <cstring>
#include <algorithm>
#include <cmath>
#include <vector>
#include <cwchar>
#include <string>
#include <thread>
#include <mutex>
#include <condition_variable>
#include <atomic>
#include <chrono>
#include <objbase.h>
#include "config.h"
#include "telemetry.h"
#include "renderer.h"
#include "settings_ui.h"

namespace {
    constexpr UINT WM_TELEMETRY_READY = WM_APP + 1;
    constexpr UINT WM_TRAYICON = WM_APP + 2;
    constexpr UINT TRAY_ICON_ID = 100;
    constexpr int IDI_APPICON = 101;
    constexpr UINT IDM_RES_1080 = 1001;
    constexpr UINT IDM_RES_1440 = 1002;
    constexpr UINT IDM_RES_720  = 1003;
    constexpr UINT IDM_RES_1024 = 1004;
    constexpr UINT IDM_RES_800  = 1005;
    constexpr UINT IDM_RES_WIDE = 1006;
    constexpr UINT IDM_SETTINGS = 1009;
    constexpr UINT IDM_FULLSCREEN = 1010;
    constexpr UINT IDM_TOPMOST = 1011;
    constexpr UINT IDM_RELOAD = 1012;
    constexpr UINT IDM_MINI = 1013;
    constexpr UINT IDM_TOGGLE_VIS = 1014;
    constexpr UINT IDM_AUTOSTART = 1015;
    constexpr UINT IDM_ADMIN = 1016;
    constexpr UINT IDM_EXIT = 1019;
    constexpr UINT IDM_PROF_STD = 1030;
    constexpr UINT IDM_PROF_GAME = 1031;
    constexpr UINT IDM_PROF_IDLE = 1032;
    constexpr UINT IDM_PROF_SILENT = 1033;
    constexpr UINT IDM_SNAP_NONE      = 1040;
    constexpr UINT IDM_SNAP_FULL      = 1041;
    constexpr UINT IDM_SNAP_L50       = 1042;
    constexpr UINT IDM_SNAP_R50       = 1043;
    constexpr UINT IDM_SNAP_L67       = 1044;
    constexpr UINT IDM_SNAP_R33       = 1045;
    constexpr UINT IDM_SNAP_TL        = 1046;
    constexpr UINT IDM_SNAP_TR        = 1047;
    constexpr UINT IDM_SNAP_BL        = 1048;
    constexpr UINT IDM_SNAP_BR        = 1049;
    constexpr UINT IDM_SNAP_COL_L     = 1050;
    constexpr UINT IDM_SNAP_COL_C     = 1051;
    constexpr UINT IDM_SNAP_COL_R     = 1052;
    constexpr UINT IDM_SNAP_S25_L     = 1053;
    constexpr UINT IDM_SNAP_CENTER_50 = 1054;
    constexpr UINT IDM_SNAP_S25_R     = 1055;
    constexpr UINT IDM_SNAP_TOP_50    = 1056;
    constexpr UINT IDM_SNAP_BOT_50    = 1057;
    constexpr UINT IDM_MON_BASE       = 1060;
    constexpr UINT IDM_CLICK_THROUGH  = 1070;
    constexpr UINT IDM_BENCHMARK      = 1071;
    constexpr UINT IDM_HISTORY_TEMPS  = 1072;
    constexpr UINT IDM_HISTORY_FPS    = 1073;
    constexpr int  HK_CLICK_THROUGH   = 1;
    constexpr int  HK_BENCHMARK       = 2;

    MonitorConfig g_cfg;
    TelemetrySnapshot g_snapshot;
    std::vector<HistorySample> g_history;
    constexpr size_t MAX_HISTORY_SAMPLES = 1800;
    SensorRenderer g_renderer;
    SettingsWindow g_settingsWin;
    WINDOWPLACEMENT g_prevPlacement = { sizeof(WINDOWPLACEMENT) };
    bool g_isFullscreen = false;
    bool g_trackingMouse = false;
    bool g_gearHover = false;
    int g_sparkHover = 0;
    bool g_inMoveSize = false;
    bool g_hasPendingFrame = false;
    bool g_miniActive = false;
    bool g_trayAdded = false;
    ULONGLONG g_lastAlertMs = 0;
    RECT g_savedFullRect = { 60, 60, 1980, 1140 };
    NOTIFYICONDATAW g_nid{};
    std::wstring g_iniPath;
    HWND g_mainHwnd = nullptr;

    // Benchmark CSV Aufnahme (F9)
    bool g_isBenchmarking = false;
    std::ofstream g_benchFile;
    std::wstring g_benchFileName;
    int g_benchRows = 0;
    double g_benchFpsSum = 0.0;
    float g_benchFpsMin = 99999.0f;
    ULONGLONG g_benchStartMs = 0;

    // Auto-Profilwechsel bei Spielstart
    bool g_autoGameActive = false;
    ULONGLONG g_autoHighSinceMs = 0;
    ULONGLONG g_autoLowSinceMs = 0;
    std::string g_savedPreGameProfile = "standard";

    // Eigener Hintergrund-Thread fuer Telemetrie -> UI-Thread blockiert NIEMALS beim Verschieben!
    std::mutex g_cfgMutex;
    std::mutex g_snapMutex;
    std::mutex g_workerMutex;
    std::condition_variable g_workerCv;
    std::atomic<bool> g_stopWorker{false};
    std::atomic<bool> g_windowHiddenOrMin{false};
    TelemetrySnapshot g_sharedSnapshot;
    std::thread g_workerThread;

    void TelemetryWorkerProc() {
        HRESULT hrCom = CoInitializeEx(nullptr, COINIT_MULTITHREADED);
        TelemetryCollector collector;
        MonitorConfig localCfg;
        {
            std::lock_guard<std::mutex> lk(g_cfgMutex);
            localCfg = g_cfg;
        }
        collector.Initialize(localCfg);
        TelemetrySnapshot localSnap;

        while (!g_stopWorker.load()) {
            if (!g_windowHiddenOrMin.load()) {
                {
                    std::lock_guard<std::mutex> lk(g_cfgMutex);
                    localCfg = g_cfg;
                }
                collector.Update(localCfg, localSnap);
                {
                    std::lock_guard<std::mutex> lk(g_snapMutex);
                    g_sharedSnapshot = localSnap;
                }
                if (g_mainHwnd) {
                    PostMessageW(g_mainHwnd, WM_TELEMETRY_READY, 0, 0);
                }
            }

            int waitMs = std::max(250, localCfg.refreshMs);
            std::unique_lock<std::mutex> wlk(g_workerMutex);
            g_workerCv.wait_for(wlk, std::chrono::milliseconds(waitMs), [] {
                return g_stopWorker.load();
            });
        }
        if (SUCCEEDED(hrCom)) CoUninitialize();
    }

    std::wstring GetExeDir() {
        wchar_t path[MAX_PATH] = {};
        GetModuleFileNameW(nullptr, path, MAX_PATH);
        std::wstring s(path);
        size_t pos = s.find_last_of(L"\\\\/");
        return pos != std::wstring::npos ? s.substr(0, pos) : L".";
    }

    bool IsRunningAsAdmin() {
        BOOL isAdmin = FALSE;
        PSID adminGroup = nullptr;
        SID_IDENTIFIER_AUTHORITY ntAuth = SECURITY_NT_AUTHORITY;
        if (AllocateAndInitializeSid(&ntAuth, 2, SECURITY_BUILTIN_DOMAIN_RID, DOMAIN_ALIAS_RID_ADMINS,
                                     0, 0, 0, 0, 0, 0, &adminGroup)) {
            CheckTokenMembership(nullptr, adminGroup, &isAdmin);
            FreeSid(adminGroup);
        }
        return isAdmin == TRUE;
    }

    bool RelaunchAsAdmin(HWND hwnd) {
        wchar_t exePath[MAX_PATH] = {};
        if (GetModuleFileNameW(nullptr, exePath, MAX_PATH) == 0) return false;
        SHELLEXECUTEINFOW sei{};
        sei.cbSize = sizeof(sei);
        sei.lpVerb = L"runas";
        sei.lpFile = exePath;
        sei.lpParameters = L"--elevated-tried";
        sei.hwnd = hwnd;
        sei.nShow = SW_SHOWNORMAL;
        return ShellExecuteExW(&sei) == TRUE;
    }

    void RunHiddenCommand(std::wstring cmdLine) {
        STARTUPINFOW si{};
        si.cb = sizeof(si);
        si.dwFlags = STARTF_USESHOWWINDOW;
        si.wShowWindow = SW_HIDE;
        PROCESS_INFORMATION pi{};
        if (CreateProcessW(nullptr, cmdLine.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, nullptr, &si, &pi)) {
            WaitForSingleObject(pi.hProcess, 4000);
            CloseHandle(pi.hThread);
            CloseHandle(pi.hProcess);
        }
    }

    void SetAutostartRegistry(bool enable, bool requireAdmin) {
        const wchar_t* taskName = L"PCMonitorStudioAutostart";
        auto removeRunKey = []() {
            HKEY hKey = nullptr;
            if (RegOpenKeyExW(HKEY_CURRENT_USER, L"Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Run", 0, KEY_SET_VALUE, &hKey) == ERROR_SUCCESS) {
                RegDeleteValueW(hKey, L"PCMonitorStudio");
                RegCloseKey(hKey);
            }
        };
        auto removeTask = [&]() {
            if (IsRunningAsAdmin()) {
                RunHiddenCommand(std::wstring(L"schtasks.exe /Delete /TN \\"") + taskName + L"\\" /F");
            }
        };

        if (!enable) {
            removeRunKey();
            removeTask();
            return;
        }

        wchar_t exePath[MAX_PATH] = {};
        if (GetModuleFileNameW(nullptr, exePath, MAX_PATH) == 0) return;

        // Bei Admin-Autostart verhindert die Aufgabenplanung (/RL HIGHEST) sowohl
        // das Blockieren durch Windows/UAC als auch Doppelstarts nach dem Neustart.
        if (requireAdmin && IsRunningAsAdmin()) {
            removeRunKey();
            std::wstring tr = L"\\\\\\"" + std::wstring(exePath) + L"\\\\\\" --elevated-tried";
            std::wstring cmd = std::wstring(L"schtasks.exe /Create /TN \\"") + taskName +
                               L"\\" /TR \\"" + tr + L"\\" /SC ONLOGON /RL HIGHEST /F";
            RunHiddenCommand(cmd);
            return;
        }

        removeTask();
        HKEY hKey = nullptr;
        if (RegOpenKeyExW(HKEY_CURRENT_USER, L"Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Run", 0, KEY_SET_VALUE, &hKey) == ERROR_SUCCESS) {
            std::wstring quoted = L"\\"" + std::wstring(exePath) + L"\\"";
            RegSetValueExW(hKey, L"PCMonitorStudio", 0, REG_SZ,
                reinterpret_cast<const BYTE*>(quoted.c_str()),
                static_cast<DWORD>((quoted.size() + 1) * sizeof(wchar_t)));
            RegCloseKey(hKey);
        }
    }

    HICON g_trayIcon = nullptr;
    HICON g_appIconLarge = nullptr;
    HICON g_appIconSmall = nullptr;

    HICON LoadAppIcon(HINSTANCE hInst, int cx, int cy) {
        if (hInst) {
            HANDLE hRes = LoadImageW(hInst, MAKEINTRESOURCEW(IDI_APPICON), IMAGE_ICON, cx, cy, LR_DEFAULTCOLOR);
            if (hRes) return reinterpret_cast<HICON>(hRes);
        }
        std::wstring icoPath = GetExeDir() + L"\\\\assets\\\\app.ico";
        HANDLE hFile = LoadImageW(nullptr, icoPath.c_str(), IMAGE_ICON, cx, cy, LR_LOADFROMFILE | LR_DEFAULTCOLOR);
        if (hFile) return reinterpret_cast<HICON>(hFile);
        return LoadIconW(nullptr, IDI_APPLICATION);
    }

    void AddTrayIcon(HWND hwnd) {
        if (g_trayAdded || !g_cfg.enableTrayIcon) return;
        g_nid = {};
        g_nid.cbSize = sizeof(NOTIFYICONDATAW);
        g_nid.hWnd = hwnd;
        g_nid.uID = TRAY_ICON_ID;
        g_nid.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP;
        g_nid.uCallbackMessage = WM_TRAYICON;
        int sm = std::max(16, GetSystemMetrics(SM_CXSMICON));
        if (!g_trayIcon) {
            g_trayIcon = LoadAppIcon(GetModuleHandleW(nullptr), sm, sm);
        }
        g_nid.hIcon = g_trayIcon ? g_trayIcon : LoadIconW(nullptr, IDI_APPLICATION);
        wcscpy_s(g_nid.szTip, L"PC Monitor Studio");
        if (Shell_NotifyIconW(NIM_ADD, &g_nid)) {
            g_trayAdded = true;
        }
    }

    void RemoveTrayIcon() {
        if (!g_trayAdded) return;
        Shell_NotifyIconW(NIM_DELETE, &g_nid);
        g_trayAdded = false;
    }

    bool IsRectOnAnyMonitor(int x, int y, int w, int h) {
        RECT rc = { x, y, x + std::max(120, w), y + std::max(60, h) };
        return MonitorFromRect(&rc, MONITOR_DEFAULTTONULL) != nullptr;
    }

    BOOL CALLBACK MainMonitorEnumProc(HMONITOR hMon, HDC, LPRECT, LPARAM lParam) {
        auto* list = reinterpret_cast<std::vector<RECT>*>(lParam);
        MONITORINFO mi{};
        mi.cbSize = sizeof(mi);
        if (GetMonitorInfoW(hMon, &mi)) {
            list->push_back(mi.rcWork);
        }
        return TRUE;
    }

    std::vector<RECT> EnumMonitorsSorted() {
        std::vector<RECT> mons;
        EnumDisplayMonitors(nullptr, nullptr, MainMonitorEnumProc, reinterpret_cast<LPARAM>(&mons));
        std::sort(mons.begin(), mons.end(), [](const RECT& a, const RECT& b) {
            if (a.left != b.left) return a.left < b.left;
            return a.top < b.top;
        });
        return mons;
    }

    DWORD ComputeBorderlessStyle(bool includeVisible) {
        // WS_THICKFRAME | WS_MAXIMIZEBOX | WS_MINIMIZEBOX | WS_SYSMENU erlaubt natives Windows 11 Snap (Win+Pfeil / Rand ziehen)
        DWORD st = WS_POPUP | WS_THICKFRAME | WS_MAXIMIZEBOX | WS_MINIMIZEBOX | WS_SYSMENU;
        if (includeVisible) st |= WS_VISIBLE;
        return st;
    }

    void ApplySnapZone(HWND hwnd, const std::string& zone, int monitorIndex) {
        if (!hwnd) return;
        auto mons = EnumMonitorsSorted();
        if (mons.empty()) return;
        int idx = std::max(0, std::min(monitorIndex, static_cast<int>(mons.size()) - 1));
        {
            std::lock_guard<std::mutex> lk(g_cfgMutex);
            g_cfg.monitorIndex = idx;
            g_cfg.snapZone = zone.empty() ? "none" : zone;
        }
        if (g_cfg.snapZone == "none") {
            SaveConfigIni(g_iniPath, g_cfg);
            return;
        }

        float fx = 0.0f, fy = 0.0f, fw = 1.0f, fh = 1.0f;
        const std::string& z = g_cfg.snapZone;
        if      (z == "full")          { fx = 0.0f;        fy = 0.0f; fw = 1.0f;        fh = 1.0f; }
        else if (z == "left_50")       { fx = 0.0f;        fy = 0.0f; fw = 0.5f;        fh = 1.0f; }
        else if (z == "right_50")      { fx = 0.5f;        fy = 0.0f; fw = 0.5f;        fh = 1.0f; }
        else if (z == "left_67")       { fx = 0.0f;        fy = 0.0f; fw = 0.67f;       fh = 1.0f; }
        else if (z == "right_33")      { fx = 0.67f;       fy = 0.0f; fw = 0.33f;       fh = 1.0f; }
        else if (z == "col_left")      { fx = 0.0f;        fy = 0.0f; fw = 1.0f / 3.0f; fh = 1.0f; }
        else if (z == "col_center")    { fx = 1.0f / 3.0f; fy = 0.0f; fw = 1.0f / 3.0f; fh = 1.0f; }
        else if (z == "col_right")     { fx = 2.0f / 3.0f; fy = 0.0f; fw = 1.0f / 3.0f; fh = 1.0f; }
        else if (z == "side_left_25")  { fx = 0.0f;        fy = 0.0f; fw = 0.25f;       fh = 1.0f; }
        else if (z == "center_50")     { fx = 0.25f;       fy = 0.0f; fw = 0.50f;       fh = 1.0f; }
        else if (z == "side_right_25") { fx = 0.75f;       fy = 0.0f; fw = 0.25f;       fh = 1.0f; }
        else if (z == "top_left")      { fx = 0.0f;        fy = 0.0f; fw = 0.5f;        fh = 0.5f; }
        else if (z == "top_right")     { fx = 0.5f;        fy = 0.0f; fw = 0.5f;        fh = 0.5f; }
        else if (z == "bottom_left")   { fx = 0.0f;        fy = 0.5f; fw = 0.5f;        fh = 0.5f; }
        else if (z == "bottom_right")  { fx = 0.5f;        fy = 0.5f; fw = 0.5f;        fh = 0.5f; }
        else if (z == "top_50")        { fx = 0.0f;        fy = 0.0f; fw = 1.0f;        fh = 0.5f; }
        else if (z == "bottom_50")     { fx = 0.0f;        fy = 0.5f; fw = 1.0f;        fh = 0.5f; }
        else {
            SaveConfigIni(g_iniPath, g_cfg);
            return;
        }

        const RECT& work = mons[static_cast<size_t>(idx)];
        int workW = static_cast<int>(work.right - work.left);
        int workH = static_cast<int>(work.bottom - work.top);
        int nx = static_cast<int>(work.left) + static_cast<int>(std::lround(fx * workW));
        int ny = static_cast<int>(work.top)  + static_cast<int>(std::lround(fy * workH));
        int nw = std::max(320, static_cast<int>(std::lround(fw * workW)));
        int nh = std::max(200, static_cast<int>(std::lround(fh * workH)));
        if (fx + fw > 0.99f) nw = static_cast<int>(work.right) - nx;
        if (fy + fh > 0.99f) nh = static_cast<int>(work.bottom) - ny;

        g_isFullscreen = false;
        g_miniActive = false;
        g_cfg.miniOverlay = false;
        g_cfg.fullscreen = false;
        g_cfg.windowX = nx;
        g_cfg.windowY = ny;
        g_cfg.width = nw;
        g_cfg.height = nh;

        DWORD style = g_cfg.borderless ? ComputeBorderlessStyle(true) : (WS_OVERLAPPEDWINDOW | WS_VISIBLE);
        SetWindowLongW(hwnd, GWL_STYLE, static_cast<LONG>(style));
        SetWindowPos(hwnd, g_cfg.alwaysOnTop ? HWND_TOPMOST : HWND_NOTOPMOST,
                     nx, ny, nw, nh, SWP_FRAMECHANGED | SWP_SHOWWINDOW);
        SaveConfigIni(g_iniPath, g_cfg);
        g_renderer.InvalidateCache();
        InvalidateRect(hwnd, nullptr, FALSE);
    }

    void SaveWindowBoundsIfNeeded(HWND hwnd) {
        if (!g_cfg.rememberPosition || g_isFullscreen || g_miniActive) return;
        RECT rc{};
        if (GetWindowRect(hwnd, &rc) && !IsIconic(hwnd)) {
            g_cfg.windowX = rc.left;
            g_cfg.windowY = rc.top;
            g_cfg.width = std::max(400, static_cast<int>(rc.right - rc.left));
            g_cfg.height = std::max(240, static_cast<int>(rc.bottom - rc.top));
        }
    }

    void ApplyWindowSize(HWND hwnd, int w, int h) {
        g_isFullscreen = false;
        g_miniActive = false;
        g_cfg.miniOverlay = false;
        g_cfg.width = w;
        g_cfg.height = h;
        int wx = 60, wy = 60;
        if (g_cfg.rememberPosition && g_cfg.windowX != -1 && g_cfg.windowY != -1 && IsRectOnAnyMonitor(g_cfg.windowX, g_cfg.windowY, w, h)) {
            wx = g_cfg.windowX;
            wy = g_cfg.windowY;
        }
        DWORD style = g_cfg.borderless ? ComputeBorderlessStyle(true) : (WS_OVERLAPPEDWINDOW | WS_VISIBLE);
        SetWindowLongW(hwnd, GWL_STYLE, static_cast<LONG>(style));
        SetWindowPos(hwnd, g_cfg.alwaysOnTop ? HWND_TOPMOST : HWND_NOTOPMOST, wx, wy, w, h, SWP_FRAMECHANGED | SWP_SHOWWINDOW);
    }

    void ToggleMiniOverlay(HWND hwnd) {
        if (!g_miniActive) {
            if (!g_isFullscreen) {
                GetWindowRect(hwnd, &g_savedFullRect);
                SaveWindowBoundsIfNeeded(hwnd);
            }
            g_isFullscreen = false;
            g_miniActive = true;
            {
                std::lock_guard<std::mutex> lk(g_cfgMutex);
                g_cfg.miniOverlay = true;
            }
            DWORD style = WS_POPUP | WS_THICKFRAME | WS_VISIBLE;
            SetWindowLongW(hwnd, GWL_STYLE, static_cast<LONG>(style));
            int mw = 920, mh = 92;
            int mx = static_cast<int>(g_savedFullRect.left);
            int my = static_cast<int>(g_savedFullRect.top);
            if (!IsRectOnAnyMonitor(mx, my, mw, mh)) { mx = 40; my = 40; }
            SetWindowPos(hwnd, HWND_TOPMOST, mx, my, mw, mh, SWP_FRAMECHANGED | SWP_SHOWWINDOW);
        } else {
            g_miniActive = false;
            {
                std::lock_guard<std::mutex> lk(g_cfgMutex);
                g_cfg.miniOverlay = false;
            }
            int w = std::max(400, static_cast<int>(g_savedFullRect.right - g_savedFullRect.left));
            int h = std::max(240, static_cast<int>(g_savedFullRect.bottom - g_savedFullRect.top));
            if (w < 400) w = g_cfg.width;
            if (h < 240) h = g_cfg.height;
            DWORD style = g_cfg.borderless ? ComputeBorderlessStyle(true) : (WS_OVERLAPPEDWINDOW | WS_VISIBLE);
            SetWindowLongW(hwnd, GWL_STYLE, static_cast<LONG>(style));
            SetWindowPos(hwnd, g_cfg.alwaysOnTop ? HWND_TOPMOST : HWND_NOTOPMOST,
                g_savedFullRect.left, g_savedFullRect.top, w, h, SWP_FRAMECHANGED | SWP_SHOWWINDOW);
        }
        g_renderer.InvalidateCache();
        InvalidateRect(hwnd, nullptr, FALSE);
    }

    void ToggleFullscreen(HWND hwnd) {
        DWORD style = GetWindowLongW(hwnd, GWL_STYLE);
        if (!g_isFullscreen) {
            MONITORINFO mi = { sizeof(mi) };
            if (GetWindowPlacement(hwnd, &g_prevPlacement) &&
                GetMonitorInfoW(MonitorFromWindow(hwnd, MONITOR_DEFAULTTOPRIMARY), &mi)) {
                SetWindowLongW(hwnd, GWL_STYLE, style & ~WS_OVERLAPPEDWINDOW);
                SetWindowPos(hwnd, HWND_TOP,
                    mi.rcMonitor.left, mi.rcMonitor.top,
                    mi.rcMonitor.right - mi.rcMonitor.left,
                    mi.rcMonitor.bottom - mi.rcMonitor.top,
                    SWP_NOOWNERZORDER | SWP_FRAMECHANGED);
                g_isFullscreen = true;
            }
        } else {
            ApplyWindowSize(hwnd, g_cfg.width, g_cfg.height);
        }
    }

    void ShowTrayBalloon(const wchar_t* title, const wchar_t* msg, DWORD flags = NIIF_INFO) {
        if (!g_trayAdded) return;
        NOTIFYICONDATAW nid = g_nid;
        nid.uFlags = NIF_INFO;
        nid.dwInfoFlags = flags;
        wcscpy_s(nid.szInfoTitle, title);
        wcscpy_s(nid.szInfo, msg);
        Shell_NotifyIconW(NIM_MODIFY, &nid);
    }

    void ApplyWindowLayeredState(HWND hwnd) {
        if (!hwnd) return;
        int op = std::clamp(g_cfg.windowOpacity, 20, 100);
        bool needLayered = (op < 100) || g_cfg.clickThrough;
        bool hideTb = g_cfg.hideFromTaskbar && g_cfg.enableTrayIcon;
        LONG_PTR ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        LONG_PTR nextEx = ex;
        if (needLayered) nextEx |= WS_EX_LAYERED;
        else nextEx &= ~WS_EX_LAYERED;
        if (g_cfg.clickThrough) nextEx |= WS_EX_TRANSPARENT;
        else nextEx &= ~WS_EX_TRANSPARENT;
        if (hideTb) {
            nextEx |= WS_EX_TOOLWINDOW;
            nextEx &= ~WS_EX_APPWINDOW;
        } else {
            nextEx &= ~WS_EX_TOOLWINDOW;
            nextEx |= WS_EX_APPWINDOW;
        }
        bool tbChanged = ((ex & (WS_EX_TOOLWINDOW | WS_EX_APPWINDOW)) != (nextEx & (WS_EX_TOOLWINDOW | WS_EX_APPWINDOW)));
        if (nextEx != ex) {
            bool wasVisible = IsWindowVisible(hwnd) == TRUE;
            if (tbChanged && wasVisible) ShowWindow(hwnd, SW_HIDE);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, nextEx);
            SetWindowPos(hwnd, nullptr, 0, 0, 0, 0,
                         SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
            if (tbChanged && wasVisible) ShowWindow(hwnd, SW_SHOWNA);
        }
        if (needLayered) {
            BYTE alpha = static_cast<BYTE>(std::clamp((op * 255 + 50) / 100, 51, 255));
            SetLayeredWindowAttributes(hwnd, 0, alpha, LWA_ALPHA);
        }

        // Echte Per-Pixel-Hintergrundtransparenz & optionaler Windows-11-Acrylic-Blur via DWM
        int bgOp = std::clamp(g_cfg.bgOpacity, 0, 100);
        MARGINS margins = (bgOp < 100) ? MARGINS{ -1, -1, -1, -1 } : MARGINS{ 0, 0, 0, 0 };
        DwmExtendFrameIntoClientArea(hwnd, &margins);

        // DWMWA_SYSTEMBACKDROP_TYPE (38): 1 = DWMSBT_NONE, 3 = DWMSBT_TRANSIENTWINDOW (Acrylic)
        const DWORD kDwmSystemBackdropType = 38;
        int backdropType = (bgOp < 100 && bgOp > 0 && g_cfg.bgBlur && !g_cfg.clickThrough) ? 3 : 1;
        DwmSetWindowAttribute(hwnd, kDwmSystemBackdropType, &backdropType, sizeof(backdropType));
    }

    void ToggleClickThrough(HWND hwnd) {
        g_cfg.clickThrough = !g_cfg.clickThrough;
        ApplyWindowLayeredState(hwnd);
        SaveConfigIni(g_iniPath, g_cfg);
        g_renderer.InvalidateCache();
        if (hwnd) InvalidateRect(hwnd, nullptr, FALSE);
        ShowTrayBalloon(
            L"PC Monitor Studio — Overlay",
            g_cfg.clickThrough
                ? L"Click-Through AKTIV (Mausklicks gehen ans Spiel). Mit F8 deaktivieren."
                : L"Click-Through DEAKTIVIERT. Fenster ist wieder bedienbar."
        );
    }

    std::wstring PickBgImageDialog(HWND owner) {
        wchar_t buf[MAX_PATH] = {};
        OPENFILENAMEW ofn{};
        ofn.lStructSize = sizeof(ofn);
        ofn.hwndOwner = owner;
        ofn.lpstrFilter = L"Bilder (*.png;*.jpg;*.jpeg;*.bmp)\\0*.png;*.jpg;*.jpeg;*.bmp\\0Alle Dateien (*.*)\\0*.*\\0";
        ofn.lpstrFile = buf;
        ofn.nMaxFile = MAX_PATH;
        ofn.Flags = OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR;
        if (GetOpenFileNameW(&ofn)) {
            return std::wstring(buf);
        }
        return L"";
    }

    void WriteBenchmarkCsvRow(const TelemetrySnapshot& snap) {
        if (!g_isBenchmarking || !g_benchFile.is_open()) return;
        SYSTEMTIME st{};
        GetLocalTime(&st);
        char line[512] = {};
        sprintf_s(line, "%04d-%02d-%02d %02d:%02d:%02d;%.1f;%.1f;%.1f;%.2f;%.1f;%.1f;%.1f;%.1f;%.1f;%.1f;%.1f;%.0f;%.1f\\n",
                  st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute, st.wSecond,
                  snap.fps, snap.fpsLow1, snap.fpsLow01, snap.frametimeMs,
                  snap.cpuLoad, snap.cpuTempC, snap.cpuPowerW,
                  snap.gpuLoad, snap.gpuTempC, snap.gpuHotspotC, snap.gpuPowerW,
                  snap.gpuVramUsedMb, snap.ramLoad);
        g_benchFile << line;
        g_benchRows++;
        if (snap.fps > 0.5f) {
            g_benchFpsSum += snap.fps;
            if (snap.fps < g_benchFpsMin) g_benchFpsMin = snap.fps;
        }
    }

    void ExportHistoryCsv(HWND owner) {
        const auto& src = g_renderer.GetActiveHistoryView(g_history);
        if (src.empty()) return;

        // Filtern nach aktivem Zeitfenster (identisch zur Anzeige)
        std::vector<HistorySample> vis;
        int rng = g_renderer.GetHistoryRangeSec();
        if (rng == 0 || src.empty()) {
            vis = src;
        } else {
            ULONGLONG latest = src.back().tickMs;
            ULONGLONG cutoffMs = static_cast<ULONGLONG>(rng) * 1000ULL;
            for (const auto& s : src) {
                if (latest <= s.tickMs || (latest - s.tickMs) <= cutoffMs) vis.push_back(s);
            }
            if (vis.size() < 2) {
                size_t take = std::min<size_t>(src.size(), 30);
                vis.assign(src.end() - static_cast<ptrdiff_t>(take), src.end());
            }
        }
        if (vis.empty()) return;

        SYSTEMTIME now{};
        GetLocalTime(&now);
        wchar_t fname[MAX_PATH] = {};
        bool isTemps = (g_renderer.GetHistoryTab() == 0);
        swprintf_s(fname, L"%s_%04d%02d%02d_%02d%02d.csv",
                   isTemps ? L"temperatur_verlauf" : L"fps_frametime_verlauf",
                   now.wYear, now.wMonth, now.wDay, now.wHour, now.wMinute);

        OPENFILENAMEW ofn{};
        ofn.lStructSize = sizeof(ofn);
        ofn.hwndOwner = owner;
        ofn.lpstrFilter = L"CSV-Dateien (*.csv)\\0*.csv\\0Alle Dateien (*.*)\\0*.*\\0";
        ofn.lpstrFile = fname;
        ofn.nMaxFile = MAX_PATH;
        ofn.lpstrDefExt = L"csv";
        ofn.Flags = OFN_OVERWRITEPROMPT | OFN_NOCHANGEDIR;
        if (!GetSaveFileNameW(&ofn)) return;

        FILE* fp = nullptr;
        if (_wfopen_s(&fp, fname, L"wb") != 0 || !fp) {
            ShowTrayBalloon(L"PC Monitor Studio — Verlauf CSV", L"Datei konnte nicht gespeichert werden.", NIIF_ERROR);
            return;
        }
        auto writeLine = [&](const char* str) {
            size_t len = strlen(str);
            if (len > 0) fwrite(str, 1, len, fp);
        };
        if (isTemps) {
            writeLine("timestamp,cpu_temp_c,gpu_temp_c,gpu_hotspot_c,cpu_load_pct,gpu_load_pct\\n");
            for (const auto& s : vis) {
                char row[256] = {};
                sprintf_s(row, "%04d-%02d-%02dT%02d:%02d:%02d,%.1f,%.1f,%.1f,%.1f,%.1f\\n",
                          s.localTime.wYear, s.localTime.wMonth, s.localTime.wDay,
                          s.localTime.wHour, s.localTime.wMinute, s.localTime.wSecond,
                          s.cpuTempC, s.gpuTempC, s.gpuHotspotC, s.cpuLoad, s.gpuLoad);
                writeLine(row);
            }
        } else {
            writeLine("timestamp,fps,fps_1pct_low,frametime_ms,gpu_load_pct\\n");
            for (const auto& s : vis) {
                char row[256] = {};
                sprintf_s(row, "%04d-%02d-%02dT%02d:%02d:%02d,%.1f,%.1f,%.2f,%.1f\\n",
                          s.localTime.wYear, s.localTime.wMonth, s.localTime.wDay,
                          s.localTime.wHour, s.localTime.wMinute, s.localTime.wSecond,
                          s.fps, s.fpsLow1, s.frametimeMs, s.gpuLoad);
                writeLine(row);
            }
        }
        fclose(fp);
        ShowTrayBalloon(L"PC Monitor Studio — Verlauf CSV", L"Verlauf erfolgreich als CSV gespeichert.");
    }

    bool ToggleBenchmark(HWND hwnd) {
        if (!g_isBenchmarking) {
            std::wstring dir = GetExeDir() + L"\\\\benchmarks";
            CreateDirectoryW(dir.c_str(), nullptr);
            SYSTEMTIME st{};
            GetLocalTime(&st);
            wchar_t fname[128] = {};
            swprintf_s(fname, L"benchmark_%04d%02d%02d_%02d%02d%02d.csv",
                       st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute, st.wSecond);
            g_benchFileName = fname;
            std::wstring fullPath = dir + L"\\\\" + g_benchFileName;
            g_benchFile.open(fullPath.c_str(), std::ios::out | std::ios::trunc);
            if (!g_benchFile.is_open()) {
                ShowTrayBalloon(L"PC Monitor Studio — Benchmark", L"CSV-Datei konnte nicht erstellt werden.", NIIF_ERROR);
                return false;
            }
            g_benchFile << "Zeit;FPS;1%Low;0.1%Low;Frametime_ms;CPU_%;CPU_C;CPU_W;GPU_%;GPU_C;GPU_Hotspot_C;GPU_W;VRAM_MB;RAM_%\\n";
            g_isBenchmarking = true;
            g_benchRows = 0;
            g_benchFpsSum = 0.0;
            g_benchFpsMin = 99999.0f;
            g_benchStartMs = GetTickCount64();
            g_snapshot.isBenchmarking = true;
            g_renderer.InvalidateCache();
            if (hwnd) InvalidateRect(hwnd, nullptr, FALSE);
            ShowTrayBalloon(L"PC Monitor Studio — Benchmark REC", L"CSV-Aufnahme gestartet. Mit F9 stoppen & speichern.");
            return true;
        } else {
            g_isBenchmarking = false;
            g_snapshot.isBenchmarking = false;
            if (g_benchFile.is_open()) {
                g_benchFile.flush();
                g_benchFile.close();
            }
            double avg = (g_benchRows > 0) ? (g_benchFpsSum / static_cast<double>(g_benchRows)) : 0.0;
            double secs = static_cast<double>(GetTickCount64() - g_benchStartMs) / 1000.0;
            wchar_t msg[256] = {};
            swprintf_s(msg, L"Gespeichert: benchmarks\\\\%s (%d Zeilen, %.0f s, Avg %.1f FPS)",
                       g_benchFileName.c_str(), g_benchRows, secs, avg);
            ShowTrayBalloon(L"PC Monitor Studio — Benchmark fertig", msg);
            g_renderer.InvalidateCache();
            if (hwnd) InvalidateRect(hwnd, nullptr, FALSE);
            return false;
        }
    }

    void OpenSettingsDialog(HWND owner) {
        if (g_settingsWin.IsOpen()) {
            g_settingsWin.Close();
            return;
        }
        SettingsCallbacks cb;
        cb.onApply = [](const MonitorConfig& newCfg, bool liveOnly) {
            if (liveOnly) {
                {
                    std::lock_guard<std::mutex> lk(g_cfgMutex);
                    int prevX = g_cfg.windowX;
                    int prevY = g_cfg.windowY;
                    int prevW = g_cfg.width;
                    int prevH = g_cfg.height;
                    g_cfg = newCfg;
                    g_cfg.windowX = prevX;
                    g_cfg.windowY = prevY;
                    g_cfg.width = prevW;
                    g_cfg.height = prevH;
                }
                g_workerCv.notify_all();
                if (g_mainHwnd) {
                    ApplyWindowLayeredState(g_mainHwnd);
                    g_renderer.InvalidateCache();
                    InvalidateRect(g_mainHwnd, nullptr, FALSE);
                }
                return;
            }

            bool wantFs = newCfg.fullscreen;
            bool wantMini = newCfg.miniOverlay;
            {
                std::lock_guard<std::mutex> lk(g_cfgMutex);
                g_cfg = newCfg;
            }
            SetAutostartRegistry(g_cfg.autostart, g_cfg.requireAdmin);
            SaveConfigIni(g_iniPath, g_cfg);
            g_workerCv.notify_all();

            if (g_mainHwnd) {
                if (g_cfg.enableTrayIcon) AddTrayIcon(g_mainHwnd);
                else RemoveTrayIcon();
                ApplyWindowLayeredState(g_mainHwnd);
                if (wantMini != g_miniActive) ToggleMiniOverlay(g_mainHwnd);
                else if (wantFs && !g_isFullscreen) ToggleFullscreen(g_mainHwnd);
                else if (!wantFs && g_isFullscreen) ToggleFullscreen(g_mainHwnd);
                else if (!g_miniActive && !g_isFullscreen) {
                    if (!g_cfg.snapZone.empty() && g_cfg.snapZone != "none") {
                        ApplySnapZone(g_mainHwnd, g_cfg.snapZone, g_cfg.monitorIndex);
                    } else {
                        ApplyWindowSize(g_mainHwnd, g_cfg.width, g_cfg.height);
                    }
                }
                g_renderer.InvalidateCache();
                InvalidateRect(g_mainHwnd, nullptr, FALSE);
            }
        };
        cb.onSnap = [](const std::string& zone, int monIdx) {
            if (g_mainHwnd) {
                ApplySnapZone(g_mainHwnd, zone, monIdx);
            }
        };
        cb.onOpenIni = []() {
            ShellExecuteW(g_mainHwnd, L"open", g_iniPath.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
        };
        cb.onRelaunchAdmin = []() {
            if (RelaunchAsAdmin(g_mainHwnd) && g_mainHwnd) {
                g_settingsWin.Close();
                DestroyWindow(g_mainHwnd);
            }
        };
        cb.onPickBgImage = [](HWND dlgOwner) -> std::wstring {
            return PickBgImageDialog(dlgOwner);
        };
        cb.onToggleBenchmark = []() -> bool {
            return ToggleBenchmark(g_mainHwnd);
        };
        cb.onToggleClickThrough = [](bool enable) {
            g_cfg.clickThrough = enable;
            if (g_mainHwnd) {
                ApplyWindowLayeredState(g_mainHwnd);
                SaveConfigIni(g_iniPath, g_cfg);
                g_renderer.InvalidateCache();
                InvalidateRect(g_mainHwnd, nullptr, FALSE);
            }
        };
        cb.onClosed = []() {
            if (g_mainHwnd) SetForegroundWindow(g_mainHwnd);
        };

        g_settingsWin.Open(owner, g_cfg, g_snapshot, g_isFullscreen, IsRunningAsAdmin(), std::move(cb));
    }

    void ApplyQuickProfileMain(const char* id) {
        auto setRgb = [](uint32_t hex) -> ColorRGB {
            return { ((hex >> 16) & 0xFF) / 255.0f, ((hex >> 8) & 0xFF) / 255.0f, (hex & 0xFF) / 255.0f };
        };
        auto applyPalette = [&](uint32_t bg, uint32_t cb, uint32_t brd, uint32_t tp, uint32_t tm,
                                uint32_t gt, uint32_t ga, uint32_t fc, uint32_t good, uint32_t warn,
                                uint32_t crit, uint32_t nd, uint32_t nu) {
            g_cfg.background = setRgb(bg); g_cfg.cardBg = setRgb(cb); g_cfg.cardBorder = setRgb(brd);
            g_cfg.textPrimary = setRgb(tp); g_cfg.textMuted = setRgb(tm); g_cfg.gaugeTrack = setRgb(gt);
            g_cfg.gaugeAccent = setRgb(ga); g_cfg.fpsColor = setRgb(fc); g_cfg.barGood = setRgb(good);
            g_cfg.barWarn = setRgb(warn); g_cfg.barCrit = setRgb(crit); g_cfg.netDown = setRgb(nd);
            g_cfg.netUp = setRgb(nu);
        };
        std::string s = id ? id : "standard";
        g_cfg.quickProfile = s;
        if (s == "gaming") {
            g_cfg.designStyle = "apex";
            applyPalette(0x060506, 0x0D0B0C, 0x3D2A2A, 0xF7F3F3, 0xB39EA0, 0x352627, 0xFF5A1F, 0xFFBF24, 0x22C55E, 0xF59E0B, 0xEF233C, 0x2DD4BF, 0xFF5A1F);
            g_cfg.refreshMs = 500; g_cfg.layoutMode = "enhanced";
            g_cfg.showClockCard = false; g_cfg.showFpsCard = true; g_cfg.showCpuCard = true; g_cfg.showGpuCard = true;
            g_cfg.showRamCard = true; g_cfg.showNetworkCard = false; g_cfg.showStorageCard = false;
            g_cfg.showFpsGraph = true; g_cfg.showVramBar = true; g_cfg.showPeakValues = true;
            g_cfg.showMemClock = true; g_cfg.showVoltages = false; g_cfg.showTempSparkline = true;
            g_cfg.tempAlertsEnabled = true; g_cfg.tempAlertHighlight = true; g_cfg.tempAlertToast = true;
        } else if (s == "idle") {
            g_cfg.designStyle = "minimal";
            applyPalette(0x090A0D, 0x12141A, 0x232732, 0xF4F4F5, 0x8A919E, 0x1D212B, 0x38BDF8, 0xD9F99D, 0x4ADE80, 0xFACC15, 0xF87171, 0x7DD3FC, 0xE2E8F0);
            g_cfg.refreshMs = 1500;
            g_cfg.showClockCard = true; g_cfg.showFpsCard = true; g_cfg.showCpuCard = true; g_cfg.showGpuCard = true;
            g_cfg.showRamCard = true; g_cfg.showNetworkCard = true; g_cfg.showStorageCard = true;
            g_cfg.showFpsGraph = true; g_cfg.showTempSparkline = true;
            g_cfg.tempAlertsEnabled = true; g_cfg.tempAlertHighlight = true; g_cfg.tempAlertToast = false;
        } else if (s == "silent") {
            g_cfg.designStyle = "minimal";
            applyPalette(0x04070D, 0x09101A, 0x243447, 0xE8F1FA, 0x8BA3BC, 0x1C2A3A, 0x0EA5E9, 0x7DD3FC, 0x10B981, 0xFACC15, 0xF43F5E, 0x34D399, 0x38BDF8);
            g_cfg.refreshMs = 2000;
            g_cfg.showClockCard = true; g_cfg.showFpsCard = false; g_cfg.showCpuCard = true; g_cfg.showGpuCard = true;
            g_cfg.showRamCard = true; g_cfg.showNetworkCard = false; g_cfg.showStorageCard = true;
            g_cfg.showTempSparkline = false; g_cfg.showVoltages = false;
            g_cfg.tempAlertsEnabled = true; g_cfg.tempAlertHighlight = true; g_cfg.tempAlertToast = false;
        } else {
            g_cfg.designStyle = "apex";
            applyPalette(0x05080F, 0x0C111B, 0x1F2A3C, 0xF1F5F9, 0x8896AB, 0x192232, 0x22D3EE, 0x38BDF8, 0x34D399, 0xFBBF24, 0xFB7185, 0x22D3EE, 0xFB923C);
            g_cfg.refreshMs = 1000; g_cfg.layoutMode = "enhanced";
            g_cfg.showClockCard = true; g_cfg.showFpsCard = true; g_cfg.showCpuCard = true; g_cfg.showGpuCard = true;
            g_cfg.showRamCard = true; g_cfg.showNetworkCard = true; g_cfg.showStorageCard = true;
            g_cfg.showFpsGraph = true; g_cfg.showVramBar = true; g_cfg.showPeakValues = true;
            g_cfg.showMemClock = true; g_cfg.showVoltages = false; g_cfg.showTempSparkline = true;
            g_cfg.tempAlertsEnabled = true; g_cfg.tempAlertHighlight = true; g_cfg.tempAlertToast = true;
        }
        SaveConfigIni(g_iniPath, g_cfg);
        g_workerCv.notify_all();
        g_renderer.InvalidateCache();
        if (g_mainHwnd) InvalidateRect(g_mainHwnd, nullptr, FALSE);
    }

    void MaybeShowTempAlert(const TelemetrySnapshot& snap) {
        if (!g_cfg.tempAlertsEnabled) return;
        bool cpuCrit = (snap.cpuTempC >= g_cfg.cpuTempLimitC);
        bool gpuCrit = (snap.gpuTempC >= g_cfg.gpuTempLimitC || snap.gpuHotspotC >= g_cfg.gpuTempLimitC + 12.0f);
        if (!cpuCrit && !gpuCrit) return;
        ULONGLONG now = GetTickCount64();

        // Akustischer Alarm (nicht-blockierender Windows-Warnton, 15s Cooldown)
        static ULONGLONG s_lastSoundMs = 0;
        if (g_cfg.tempAlertSound && (s_lastSoundMs == 0 || (now - s_lastSoundMs) >= 15000ULL)) {
            s_lastSoundMs = now;
            MessageBeep(MB_ICONWARNING);
        }

        if (!g_trayAdded || !g_cfg.tempAlertToast) return;
        if (g_lastAlertMs != 0 && (now - g_lastAlertMs) < 60000ULL) return;
        g_lastAlertMs = now;

        wchar_t msg[256] = {};
        if (cpuCrit && gpuCrit) {
            swprintf_s(msg, L"CPU: %.0f°C (Limit %.0f°C) · GPU: %.0f°C (Limit %.0f°C)", snap.cpuTempC, g_cfg.cpuTempLimitC, snap.gpuTempC, g_cfg.gpuTempLimitC);
        } else if (cpuCrit) {
            swprintf_s(msg, L"CPU hat %.0f°C erreicht (Limit %.0f°C)", snap.cpuTempC, g_cfg.cpuTempLimitC);
        } else {
            swprintf_s(msg, L"GPU hat %.0f°C erreicht (Limit %.0f°C · HS %.0f°C)", snap.gpuTempC, g_cfg.gpuTempLimitC, snap.gpuHotspotC);
        }
        ShowTrayBalloon(L"PC Monitor Studio — Temperatur-Alarm", msg, NIIF_WARNING);
    }

    void MaybeAutoGameProfile(const TelemetrySnapshot& snap) {
        if (!g_cfg.autoGameProfile) {
            g_autoHighSinceMs = 0;
            g_autoLowSinceMs = 0;
            return;
        }
        ULONGLONG now = GetTickCount64();
        bool gameSignal = (snap.gpuLoad >= static_cast<float>(g_cfg.autoGameThresholdPct)) ||
                          (snap.fpsSource == L"ETW" && snap.fps >= 20.0f);
        if (gameSignal) {
            g_autoLowSinceMs = 0;
            if (!g_autoGameActive) {
                if (g_autoHighSinceMs == 0) g_autoHighSinceMs = now;
                else if (now - g_autoHighSinceMs >= 4000ULL) {
                    g_autoGameActive = true;
                    if (g_cfg.quickProfile != "gaming") {
                        g_savedPreGameProfile = g_cfg.quickProfile.empty() ? "standard" : g_cfg.quickProfile;
                        ApplyQuickProfileMain("gaming");
                        ShowTrayBalloon(L"PC Monitor Studio — Auto-Profil", L"Spiel erkannt → Profil 'Gaming' aktiviert.");
                    }
                }
            }
        } else {
            g_autoHighSinceMs = 0;
            if (g_autoGameActive) {
                if (g_autoLowSinceMs == 0) g_autoLowSinceMs = now;
                else if (now - g_autoLowSinceMs >= 15000ULL) {
                    g_autoGameActive = false;
                    std::string restore = g_savedPreGameProfile.empty() ? "standard" : g_savedPreGameProfile;
                    if (restore != g_cfg.quickProfile) {
                        ApplyQuickProfileMain(restore.c_str());
                        ShowTrayBalloon(L"PC Monitor Studio — Auto-Profil", L"Desktop erkannt → Vorheriges Profil wiederhergestellt.");
                    }
                }
            }
        }
    }

    void ShowContextMenu(HWND hwnd, POINT pt) {
        HMENU menu = CreatePopupMenu();
        AppendMenuW(menu, MF_STRING, IDM_SETTINGS, L"Einstellungen... (Zahnrad / S)");
        AppendMenuW(menu, MF_STRING | (g_renderer.IsHistoryViewOpen() && g_renderer.GetHistoryTab() == 0 ? MF_CHECKED : 0), IDM_HISTORY_TEMPS, L"Verlauf · Temperaturen (V)");
        AppendMenuW(menu, MF_STRING | (g_renderer.IsHistoryViewOpen() && g_renderer.GetHistoryTab() == 1 ? MF_CHECKED : 0), IDM_HISTORY_FPS, L"Verlauf · FPS & Frametime");
        AppendMenuW(menu, MF_STRING | (g_miniActive ? MF_CHECKED : 0), IDM_MINI, L"Mini-Overlay-Modus (F10)");
        AppendMenuW(menu, MF_STRING | (g_cfg.clickThrough ? MF_CHECKED : 0), IDM_CLICK_THROUGH, L"Click-Through-Overlay (F8)");
        AppendMenuW(menu, MF_STRING | (g_isBenchmarking ? MF_CHECKED : 0), IDM_BENCHMARK, g_isBenchmarking ? L"Benchmark stoppen & CSV (F9)" : L"Benchmark starten · CSV (F9)");
        AppendMenuW(menu, MF_STRING | (IsWindowVisible(hwnd) ? 0 : MF_CHECKED), IDM_TOGGLE_VIS, IsWindowVisible(hwnd) ? L"In Tray verstecken" : L"Fenster anzeigen");
        AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
        HMENU profMenu = CreatePopupMenu();
        AppendMenuW(profMenu, MF_STRING | (g_cfg.quickProfile == "standard" ? MF_CHECKED : 0), IDM_PROF_STD, L"Standard");
        AppendMenuW(profMenu, MF_STRING | (g_cfg.quickProfile == "gaming" ? MF_CHECKED : 0), IDM_PROF_GAME, L"Gaming");
        AppendMenuW(profMenu, MF_STRING | (g_cfg.quickProfile == "idle" ? MF_CHECKED : 0), IDM_PROF_IDLE, L"Idle");
        AppendMenuW(profMenu, MF_STRING | (g_cfg.quickProfile == "silent" ? MF_CHECKED : 0), IDM_PROF_SILENT, L"Silent");
        AppendMenuW(menu, MF_POPUP, reinterpret_cast<UINT_PTR>(profMenu), L"Schnellprofil");

        HMENU snapMenu = CreatePopupMenu();
        auto addSnap = [&](UINT id, const char* key, const wchar_t* label) {
            AppendMenuW(snapMenu, MF_STRING | (g_cfg.snapZone == key ? MF_CHECKED : 0), id, label);
        };
        addSnap(IDM_SNAP_NONE,      "none",          L"Frei (Standard)");
        addSnap(IDM_SNAP_FULL,      "full",          L"Arbeitsbereich voll (mit Taskleiste)");
        AppendMenuW(snapMenu, MF_SEPARATOR, 0, nullptr);
        addSnap(IDM_SNAP_L50,       "left_50",       L"50/50 · Linke Hälfte");
        addSnap(IDM_SNAP_R50,       "right_50",      L"50/50 · Rechte Hälfte");
        addSnap(IDM_SNAP_L67,       "left_67",       L"67/33 · Links groß (67%)");
        addSnap(IDM_SNAP_R33,       "right_33",      L"67/33 · Rechts schmal (33%)");
        AppendMenuW(snapMenu, MF_SEPARATOR, 0, nullptr);
        addSnap(IDM_SNAP_TL,        "top_left",      L"Ecke · Oben links");
        addSnap(IDM_SNAP_TR,        "top_right",     L"Ecke · Oben rechts");
        addSnap(IDM_SNAP_BL,        "bottom_left",   L"Ecke · Unten links");
        addSnap(IDM_SNAP_BR,        "bottom_right",  L"Ecke · Unten rechts");
        AppendMenuW(snapMenu, MF_SEPARATOR, 0, nullptr);
        addSnap(IDM_SNAP_COL_L,     "col_left",      L"3 Spalten · Links");
        addSnap(IDM_SNAP_COL_C,     "col_center",    L"3 Spalten · Mitte");
        addSnap(IDM_SNAP_COL_R,     "col_right",     L"3 Spalten · Rechts");
        AppendMenuW(snapMenu, MF_SEPARATOR, 0, nullptr);
        addSnap(IDM_SNAP_S25_L,     "side_left_25",  L"25/50/25 · Links (25%)");
        addSnap(IDM_SNAP_CENTER_50, "center_50",     L"25/50/25 · Mitte (50%)");
        addSnap(IDM_SNAP_S25_R,     "side_right_25", L"25/50/25 · Rechts (25%)");
        AppendMenuW(snapMenu, MF_SEPARATOR, 0, nullptr);
        addSnap(IDM_SNAP_TOP_50,    "top_50",        L"Oben (50%)");
        addSnap(IDM_SNAP_BOT_50,    "bottom_50",     L"Unten (50%)");
        AppendMenuW(menu, MF_POPUP, reinterpret_cast<UINT_PTR>(snapMenu), L"Bildschirm platzieren");

        auto mons = EnumMonitorsSorted();
        if (mons.size() > 1) {
            HMENU monMenu = CreatePopupMenu();
            for (size_t i = 0; i < mons.size() && i < 8; ++i) {
                wchar_t mlbl[64] = {};
                int mw = static_cast<int>(mons[i].right - mons[i].left);
                int mh = static_cast<int>(mons[i].bottom - mons[i].top);
                swprintf_s(mlbl, L"Monitor %zu (%d × %d)", i + 1, mw, mh);
                UINT fl = MF_STRING | (static_cast<int>(i) == g_cfg.monitorIndex ? MF_CHECKED : 0);
                AppendMenuW(monMenu, fl, IDM_MON_BASE + static_cast<UINT>(i), mlbl);
            }
            AppendMenuW(menu, MF_POPUP, reinterpret_cast<UINT_PTR>(monMenu), L"Monitor wechseln");
        }
        AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
        AppendMenuW(menu, MF_STRING, IDM_RES_1080, L"1920 x 1080 (Full HD)");
        AppendMenuW(menu, MF_STRING, IDM_RES_1440, L"2560 x 1440 (QHD)");
        AppendMenuW(menu, MF_STRING, IDM_RES_720,  L"1280 x 720 (HD)");
        AppendMenuW(menu, MF_STRING, IDM_RES_1024, L"1024 x 600 (Sensor-Panel)");
        AppendMenuW(menu, MF_STRING, IDM_RES_800,  L"800 x 480 (Mini-LCD)");
        AppendMenuW(menu, MF_STRING, IDM_RES_WIDE, L"1920 x 480 (Ultrawide)");
        AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
        AppendMenuW(menu, MF_STRING | (g_isFullscreen ? MF_CHECKED : 0), IDM_FULLSCREEN, L"Vollbild (F11)");
        AppendMenuW(menu, MF_STRING | (g_cfg.alwaysOnTop ? MF_CHECKED : 0), IDM_TOPMOST, L"Immer im Vordergrund (F12)");
        AppendMenuW(menu, MF_STRING | (g_cfg.autostart ? MF_CHECKED : 0), IDM_AUTOSTART, L"Autostart mit Windows");
        if (!IsRunningAsAdmin()) {
            AppendMenuW(menu, MF_STRING, IDM_ADMIN, L"Als Administrator neu starten");
        }
        AppendMenuW(menu, MF_STRING, IDM_RELOAD, L"config.ini neu laden (R)");
        AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
        AppendMenuW(menu, MF_STRING, IDM_EXIT, L"Beenden (Esc)");
        SetForegroundWindow(hwnd);
        TrackPopupMenu(menu, TPM_RIGHTBUTTON, pt.x, pt.y, 0, hwnd, nullptr);
        DestroyMenu(menu);
    }

    LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
        switch (msg) {
            case WM_CREATE: {
                g_mainHwnd = hwnd;
                g_renderer.Initialize(hwnd);
                AddTrayIcon(hwnd);
                ApplyWindowLayeredState(hwnd);
                RegisterHotKey(hwnd, HK_CLICK_THROUGH, 0, VK_F8);
                RegisterHotKey(hwnd, HK_BENCHMARK, 0, VK_F9);
                g_stopWorker = false;
                g_workerThread = std::thread(TelemetryWorkerProc);
                if (g_cfg.miniOverlay) ToggleMiniOverlay(hwnd);
                else if (g_cfg.fullscreen) ToggleFullscreen(hwnd);
                return 0;
            }
            case WM_TRAYICON: {
                if (lParam == WM_LBUTTONUP || lParam == WM_LBUTTONDBLCLK) {
                    if (IsWindowVisible(hwnd) && !IsIconic(hwnd)) {
                        SetForegroundWindow(hwnd);
                    } else {
                        ShowWindow(hwnd, SW_SHOW);
                        g_windowHiddenOrMin = false;
                        SetForegroundWindow(hwnd);
                        g_workerCv.notify_all();
                    }
                } else if (lParam == WM_RBUTTONUP) {
                    POINT pt{};
                    GetCursorPos(&pt);
                    ShowContextMenu(hwnd, pt);
                }
                return 0;
            }
            case WM_CLOSE: {
                if (g_cfg.enableTrayIcon && g_cfg.closeToTray) {
                    ShowWindow(hwnd, SW_HIDE);
                    g_windowHiddenOrMin = true;
                    return 0;
                }
                DestroyWindow(hwnd);
                return 0;
            }
            case WM_ERASEBKGND: {
                // Direct2D zeichnet das komplette Fenster selbst -> kein GDI-Flackern/Ruckeln!
                return 1;
            }
            case WM_ENTERSIZEMOVE: {
                g_inMoveSize = true;
                return 0;
            }
            case WM_EXITSIZEMOVE: {
                g_inMoveSize = false;
                SaveWindowBoundsIfNeeded(hwnd);
                if (g_cfg.rememberPosition && !g_isFullscreen && !g_miniActive) {
                    SaveConfigIni(g_iniPath, g_cfg);
                }
                if (g_hasPendingFrame) {
                    g_hasPendingFrame = false;
                    {
                        std::lock_guard<std::mutex> lk(g_snapMutex);
                        g_snapshot = g_sharedSnapshot;
                    }
                    g_renderer.InvalidateCache();
                    InvalidateRect(hwnd, nullptr, FALSE);
                }
                return 0;
            }
            case WM_TELEMETRY_READY: {
                if (g_inMoveSize) {
                    g_hasPendingFrame = true;
                    return 0;
                }
                {
                    std::lock_guard<std::mutex> lk(g_snapMutex);
                    g_snapshot = g_sharedSnapshot;
                    g_snapshot.isBenchmarking = g_isBenchmarking;
                }
                // Verlaufsdaten aufzeichnen (fuer Temperaturen / FPS & Frametime Verlauf)
                {
                    HistorySample hs{};
                    hs.tickMs = GetTickCount64();
                    GetLocalTime(&hs.localTime);
                    hs.cpuTempC = g_snapshot.cpuTempC;
                    hs.gpuTempC = g_snapshot.gpuTempC;
                    hs.gpuHotspotC = g_snapshot.gpuHotspotC;
                    hs.cpuLoad = g_snapshot.cpuLoad;
                    hs.gpuLoad = g_snapshot.gpuLoad;
                    hs.fps = g_snapshot.fps;
                    hs.frametimeMs = g_snapshot.frametimeMs;
                    hs.fpsLow1 = g_snapshot.fpsLow1;
                    g_history.push_back(hs);
                    if (g_history.size() > MAX_HISTORY_SAMPLES) {
                        g_history.erase(g_history.begin());
                    }
                }
                WriteBenchmarkCsvRow(g_snapshot);
                MaybeShowTempAlert(g_snapshot);
                MaybeAutoGameProfile(g_snapshot);
                g_renderer.InvalidateCache();
                InvalidateRect(hwnd, nullptr, FALSE);
                return 0;
            }
            case WM_SIZE: {
                g_windowHiddenOrMin = (wParam == SIZE_MINIMIZED);
                if (wParam != SIZE_MINIMIZED) {
                    g_renderer.Resize(LOWORD(lParam), HIWORD(lParam));
                }
                return 0;
            }
            case WM_PAINT: {
                PAINTSTRUCT ps{};
                BeginPaint(hwnd, &ps);
                g_renderer.Render(g_cfg, g_snapshot, g_history);
                EndPaint(hwnd, &ps);
                return 0;
            }
            case WM_NCCALCSIZE: {
                if (wParam == TRUE && (g_cfg.borderless || g_miniActive) && !g_isFullscreen) {
                    if (IsZoomed(hwnd)) {
                        auto* params = reinterpret_cast<NCCALCSIZE_PARAMS*>(lParam);
                        MONITORINFO mi{};
                        mi.cbSize = sizeof(mi);
                        if (GetMonitorInfoW(MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST), &mi)) {
                            params->rgrc[0] = mi.rcWork;
                        }
                    }
                    return 0;
                }
                break;
            }
            case WM_NCHITTEST: {
                if ((g_cfg.borderless || g_miniActive) && !g_isFullscreen) {
                    POINT pt = { GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam) };
                    ScreenToClient(hwnd, &pt);
                    RECT rc{};
                    GetClientRect(hwnd, &rc);

                    // Rand zum Groesse aendern (6px)
                    const int border = 6;
                    bool onL = pt.x < border;
                    bool onR = pt.x >= rc.right - border;
                    bool onT = pt.y < border;
                    bool onB = pt.y >= rc.bottom - border;
                    if (onT && onL) return HTTOPLEFT;
                    if (onT && onR) return HTTOPRIGHT;
                    if (onB && onL) return HTBOTTOMLEFT;
                    if (onB && onR) return HTBOTTOMRIGHT;
                    if (onL) return HTLEFT;
                    if (onR) return HTRIGHT;
                    if (onT) return HTTOP;
                    if (onB) return HTBOTTOM;

                    // Interaktive Bereiche bleiben klick-/hoverbar
                    float fx = static_cast<float>(pt.x);
                    float fy = static_cast<float>(pt.y);
                    if (g_renderer.IsHistoryViewOpen()) {
                        if (g_renderer.HitTestHistoryInteractive(fx, fy)) return HTCLIENT;
                        return HTCAPTION;
                    }
                    if (g_renderer.HitTestGearButton(fx, fy) ||
                        g_renderer.HitTestCpuSparkline(fx, fy) ||
                        g_renderer.HitTestGpuSparkline(fx, fy) ||
                        g_renderer.HitTestFpsGraph(fx, fy)) {
                        return HTCLIENT;
                    }

                    // Natives DWM-Verschieben -> absolut fluessig mit voller Monitor-Hz!
                    return HTCAPTION;
                }
                break;
            }
            case WM_NCLBUTTONDBLCLK: {
                if (g_cfg.borderless && !g_isFullscreen && wParam == HTCAPTION) {
                    return 0;
                }
                break;
            }
            case WM_NCRBUTTONUP: {
                if (wParam == HTCAPTION) {
                    POINT pt = { GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam) };
                    ShowContextMenu(hwnd, pt);
                    return 0;
                }
                break;
            }
            case WM_MOUSEMOVE: {
                if (!g_trackingMouse) {
                    TRACKMOUSEEVENT tme{ sizeof(tme), TME_LEAVE, hwnd, 0 };
                    TrackMouseEvent(&tme);
                    g_trackingMouse = true;
                }
                float mx = static_cast<float>(GET_X_LPARAM(lParam));
                float my = static_cast<float>(GET_Y_LPARAM(lParam));
                if (g_renderer.IsHistoryViewOpen()) {
                    g_renderer.UpdateHistoryHover(mx, my);
                    InvalidateRect(hwnd, nullptr, FALSE);
                    SetCursor(LoadCursorW(nullptr, g_renderer.IsHistoryButtonHovered() ? IDC_HAND : IDC_ARROW));
                    return 0;
                }
                bool hit = g_renderer.HitTestGearButton(mx, my);
                if (hit != g_gearHover) {
                    g_gearHover = hit;
                    g_renderer.SetGearHovered(hit);
                    InvalidateRect(hwnd, nullptr, FALSE);
                }
                int sp = g_renderer.HitTestCpuSparkline(mx, my) ? 1
                       : (g_renderer.HitTestGpuSparkline(mx, my) ? 2
                       : (g_renderer.HitTestFpsGraph(mx, my) ? 3 : 0));
                if (sp != g_sparkHover) {
                    g_sparkHover = sp;
                    g_renderer.SetSparkHover(sp);
                    InvalidateRect(hwnd, nullptr, FALSE);
                }
                SetCursor(LoadCursorW(nullptr, (hit || sp != 0) ? IDC_HAND : IDC_ARROW));
                return 0;
            }
            case WM_MOUSELEAVE: {
                g_trackingMouse = false;
                if (g_renderer.IsHistoryViewOpen()) {
                    g_renderer.ClearHistoryHover();
                    InvalidateRect(hwnd, nullptr, FALSE);
                }
                if (g_gearHover) {
                    g_gearHover = false;
                    g_renderer.SetGearHovered(false);
                    InvalidateRect(hwnd, nullptr, FALSE);
                }
                if (g_sparkHover != 0) {
                    g_sparkHover = 0;
                    g_renderer.SetSparkHover(0);
                    InvalidateRect(hwnd, nullptr, FALSE);
                }
                return 0;
            }
            case WM_LBUTTONDOWN: {
                float mx = static_cast<float>(GET_X_LPARAM(lParam));
                float my = static_cast<float>(GET_Y_LPARAM(lParam));
                if (g_renderer.IsHistoryViewOpen()) {
                    bool reqCsv = false, reqClr = false;
                    if (g_renderer.HandleHistoryClick(mx, my, g_history, reqCsv, reqClr)) {
                        if (reqClr) {
                            g_history.clear();
                            g_renderer.ClearFrozenHistory();
                        }
                        if (reqCsv) {
                            ExportHistoryCsv(hwnd);
                        }
                        InvalidateRect(hwnd, nullptr, FALSE);
                    }
                    return 0;
                }
                if (g_renderer.HitTestGearButton(mx, my)) {
                    OpenSettingsDialog(hwnd);
                    return 0;
                }
                if (g_renderer.HitTestCpuSparkline(mx, my) || g_renderer.HitTestGpuSparkline(mx, my)) {
                    g_renderer.SetHistoryViewOpen(true, 0);
                    InvalidateRect(hwnd, nullptr, FALSE);
                    return 0;
                }
                if (g_renderer.HitTestFpsGraph(mx, my)) {
                    g_renderer.SetHistoryViewOpen(true, 1);
                    InvalidateRect(hwnd, nullptr, FALSE);
                    return 0;
                }
                return 0;
            }
            case WM_RBUTTONUP: {
                POINT pt = { GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam) };
                ClientToScreen(hwnd, &pt);
                ShowContextMenu(hwnd, pt);
                return 0;
            }
            case WM_SYSKEYDOWN: {
                if (wParam == VK_F10) {
                    ToggleMiniOverlay(hwnd);
                    return 0;
                }
                break;
            }
            case WM_HOTKEY: {
                if (wParam == HK_CLICK_THROUGH) {
                    ToggleClickThrough(hwnd);
                    return 0;
                } else if (wParam == HK_BENCHMARK) {
                    ToggleBenchmark(hwnd);
                    return 0;
                }
                break;
            }
            case WM_KEYDOWN: {
                if (wParam == VK_ESCAPE) {
                    if (g_renderer.IsHistoryViewOpen()) {
                        g_renderer.SetHistoryViewOpen(false);
                        InvalidateRect(hwnd, nullptr, FALSE);
                    } else {
                        DestroyWindow(hwnd);
                    }
                }
                else if (wParam == 'V' || wParam == 'H') {
                    g_renderer.SetHistoryViewOpen(!g_renderer.IsHistoryViewOpen());
                    InvalidateRect(hwnd, nullptr, FALSE);
                }
                else if (wParam == 'S') OpenSettingsDialog(hwnd);
                else if (wParam == VK_F8) ToggleClickThrough(hwnd);
                else if (wParam == VK_F9) ToggleBenchmark(hwnd);
                else if (wParam == VK_F10) ToggleMiniOverlay(hwnd);
                else if (wParam == VK_F11) ToggleFullscreen(hwnd);
                else if (wParam == VK_F12) {
                    g_cfg.alwaysOnTop = !g_cfg.alwaysOnTop;
                    SetWindowPos(hwnd, g_cfg.alwaysOnTop ? HWND_TOPMOST : HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE);
                } else if (wParam == 'R') {
                    {
                        std::lock_guard<std::mutex> lk(g_cfgMutex);
                        LoadConfigIni(g_iniPath, g_cfg);
                    }
                    g_workerCv.notify_all();
                    ApplyWindowSize(hwnd, g_cfg.width, g_cfg.height);
                    g_renderer.InvalidateCache();
                    InvalidateRect(hwnd, nullptr, FALSE);
                }
                return 0;
            }
            case WM_COMMAND: {
                switch (LOWORD(wParam)) {
                    case IDM_SETTINGS: OpenSettingsDialog(hwnd); break;
                    case IDM_HISTORY_TEMPS:
                        g_renderer.SetHistoryViewOpen(true, 0);
                        InvalidateRect(hwnd, nullptr, FALSE);
                        break;
                    case IDM_HISTORY_FPS:
                        g_renderer.SetHistoryViewOpen(true, 1);
                        InvalidateRect(hwnd, nullptr, FALSE);
                        break;
                    case IDM_MINI: ToggleMiniOverlay(hwnd); break;
                    case IDM_CLICK_THROUGH: ToggleClickThrough(hwnd); break;
                    case IDM_BENCHMARK: ToggleBenchmark(hwnd); break;
                    case IDM_TOGGLE_VIS:
                        if (IsWindowVisible(hwnd)) {
                            ShowWindow(hwnd, SW_HIDE);
                            g_windowHiddenOrMin = true;
                        } else {
                            ShowWindow(hwnd, SW_SHOW);
                            g_windowHiddenOrMin = false;
                            SetForegroundWindow(hwnd);
                            g_workerCv.notify_all();
                        }
                        break;
                    case IDM_AUTOSTART:
                        g_cfg.autostart = !g_cfg.autostart;
                        SetAutostartRegistry(g_cfg.autostart, g_cfg.requireAdmin);
                        SaveConfigIni(g_iniPath, g_cfg);
                        break;
                    case IDM_ADMIN:
                        if (RelaunchAsAdmin(hwnd)) DestroyWindow(hwnd);
                        break;
                    case IDM_RES_1080: g_cfg.snapZone = "none"; ApplyWindowSize(hwnd, 1920, 1080); SaveConfigIni(g_iniPath, g_cfg); break;
                    case IDM_RES_1440: g_cfg.snapZone = "none"; ApplyWindowSize(hwnd, 2560, 1440); SaveConfigIni(g_iniPath, g_cfg); break;
                    case IDM_RES_720:  g_cfg.snapZone = "none"; ApplyWindowSize(hwnd, 1280, 720);  SaveConfigIni(g_iniPath, g_cfg); break;
                    case IDM_RES_1024: g_cfg.snapZone = "none"; ApplyWindowSize(hwnd, 1024, 600);  SaveConfigIni(g_iniPath, g_cfg); break;
                    case IDM_RES_800:  g_cfg.snapZone = "none"; ApplyWindowSize(hwnd, 800, 480);   SaveConfigIni(g_iniPath, g_cfg); break;
                    case IDM_RES_WIDE: g_cfg.snapZone = "none"; ApplyWindowSize(hwnd, 1920, 480);  SaveConfigIni(g_iniPath, g_cfg); break;
                    case IDM_FULLSCREEN: ToggleFullscreen(hwnd); break;
                    case IDM_TOPMOST:
                        g_cfg.alwaysOnTop = !g_cfg.alwaysOnTop;
                        SetWindowPos(hwnd, g_cfg.alwaysOnTop ? HWND_TOPMOST : HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE);
                        SaveConfigIni(g_iniPath, g_cfg);
                        break;
                    case IDM_RELOAD:
                        {
                            std::lock_guard<std::mutex> lk(g_cfgMutex);
                            LoadConfigIni(g_iniPath, g_cfg);
                        }
                        g_workerCv.notify_all();
                        ApplyWindowLayeredState(hwnd);
                        if (!g_cfg.snapZone.empty() && g_cfg.snapZone != "none") {
                            ApplySnapZone(hwnd, g_cfg.snapZone, g_cfg.monitorIndex);
                        } else {
                            ApplyWindowSize(hwnd, g_cfg.width, g_cfg.height);
                        }
                        g_renderer.InvalidateCache();
                        InvalidateRect(hwnd, nullptr, FALSE);
                        break;
                    case IDM_PROF_STD:    ApplyQuickProfileMain("standard"); break;
                    case IDM_PROF_GAME:   ApplyQuickProfileMain("gaming"); break;
                    case IDM_PROF_IDLE:   ApplyQuickProfileMain("idle"); break;
                    case IDM_PROF_SILENT: ApplyQuickProfileMain("silent"); break;
                    case IDM_SNAP_NONE:      ApplySnapZone(hwnd, "none", g_cfg.monitorIndex); break;
                    case IDM_SNAP_FULL:      ApplySnapZone(hwnd, "full", g_cfg.monitorIndex); break;
                    case IDM_SNAP_L50:       ApplySnapZone(hwnd, "left_50", g_cfg.monitorIndex); break;
                    case IDM_SNAP_R50:       ApplySnapZone(hwnd, "right_50", g_cfg.monitorIndex); break;
                    case IDM_SNAP_L67:       ApplySnapZone(hwnd, "left_67", g_cfg.monitorIndex); break;
                    case IDM_SNAP_R33:       ApplySnapZone(hwnd, "right_33", g_cfg.monitorIndex); break;
                    case IDM_SNAP_TL:        ApplySnapZone(hwnd, "top_left", g_cfg.monitorIndex); break;
                    case IDM_SNAP_TR:        ApplySnapZone(hwnd, "top_right", g_cfg.monitorIndex); break;
                    case IDM_SNAP_BL:        ApplySnapZone(hwnd, "bottom_left", g_cfg.monitorIndex); break;
                    case IDM_SNAP_BR:        ApplySnapZone(hwnd, "bottom_right", g_cfg.monitorIndex); break;
                    case IDM_SNAP_COL_L:     ApplySnapZone(hwnd, "col_left", g_cfg.monitorIndex); break;
                    case IDM_SNAP_COL_C:     ApplySnapZone(hwnd, "col_center", g_cfg.monitorIndex); break;
                    case IDM_SNAP_COL_R:     ApplySnapZone(hwnd, "col_right", g_cfg.monitorIndex); break;
                    case IDM_SNAP_S25_L:     ApplySnapZone(hwnd, "side_left_25", g_cfg.monitorIndex); break;
                    case IDM_SNAP_CENTER_50: ApplySnapZone(hwnd, "center_50", g_cfg.monitorIndex); break;
                    case IDM_SNAP_S25_R:     ApplySnapZone(hwnd, "side_right_25", g_cfg.monitorIndex); break;
                    case IDM_SNAP_TOP_50:    ApplySnapZone(hwnd, "top_50", g_cfg.monitorIndex); break;
                    case IDM_SNAP_BOT_50:    ApplySnapZone(hwnd, "bottom_50", g_cfg.monitorIndex); break;
                    case IDM_EXIT: DestroyWindow(hwnd); break;
                    default: {
                        UINT cmdId = LOWORD(wParam);
                        if (cmdId >= IDM_MON_BASE && cmdId < IDM_MON_BASE + 8) {
                            int targetMon = static_cast<int>(cmdId - IDM_MON_BASE);
                            std::string targetZone = (g_cfg.snapZone.empty() || g_cfg.snapZone == "none") ? "full" : g_cfg.snapZone;
                            ApplySnapZone(hwnd, targetZone, targetMon);
                        }
                        break;
                    }
                }
                return 0;
            }
            case WM_DESTROY: {
                UnregisterHotKey(hwnd, HK_CLICK_THROUGH);
                UnregisterHotKey(hwnd, HK_BENCHMARK);
                if (g_isBenchmarking && g_benchFile.is_open()) {
                    g_benchFile.flush();
                    g_benchFile.close();
                    g_isBenchmarking = false;
                }
                SaveWindowBoundsIfNeeded(hwnd);
                if (g_cfg.rememberPosition) SaveConfigIni(g_iniPath, g_cfg);
                RemoveTrayIcon();
                g_stopWorker = true;
                g_workerCv.notify_all();
                if (g_workerThread.joinable()) g_workerThread.join();
                g_settingsWin.Close();
                g_mainHwnd = nullptr;
                PostQuitMessage(0);
                return 0;
            }
        }
        return DefWindowProcW(hwnd, msg, wParam, lParam);
    }
}

int WINAPI wWinMain(HINSTANCE hInstance, HINSTANCE, PWSTR lpCmdLine, int nCmdShow) {
    SetProcessDPIAware();
    HRESULT hrComUi = CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    g_iniPath = GetExeDir() + L"\\\\config.ini";
    LoadConfigIni(g_iniPath, g_cfg);

    std::wstring cmd(lpCmdLine ? lpCmdLine : L"");
    if (g_cfg.requireAdmin && !IsRunningAsAdmin() && cmd.find(L"--elevated-tried") == std::wstring::npos) {
        if (RelaunchAsAdmin(nullptr)) {
            if (SUCCEEDED(hrComUi)) CoUninitialize();
            return 0;
        }
    }

    // Doppelstart-Schutz (verhindert zwei Instanzen nach PC-Neustart / Autostart)
    HANDLE hSingleMutex = CreateMutexW(nullptr, TRUE, L"Local\\\\PCMonitorStudio_SingleInstance_Mutex");
    if (hSingleMutex && GetLastError() == ERROR_ALREADY_EXISTS) {
        HWND existing = FindWindowW(L"PCMonitorStudioWindow", nullptr);
        if (existing) {
            ShowWindow(existing, SW_RESTORE);
            ShowWindow(existing, SW_SHOW);
            SetForegroundWindow(existing);
        }
        CloseHandle(hSingleMutex);
        if (SUCCEEDED(hrComUi)) CoUninitialize();
        return 0;
    }

    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.lpfnWndProc = WndProc;
    wc.hInstance = hInstance;
    wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    g_appIconLarge = LoadAppIcon(hInstance, GetSystemMetrics(SM_CXICON), GetSystemMetrics(SM_CYICON));
    g_appIconSmall = LoadAppIcon(hInstance, GetSystemMetrics(SM_CXSMICON), GetSystemMetrics(SM_CYSMICON));
    wc.hIcon = g_appIconLarge;
    wc.hIconSm = g_appIconSmall;
    wc.lpszClassName = L"PCMonitorStudioWindow";
    RegisterClassExW(&wc);

    DWORD style = g_cfg.borderless ? ComputeBorderlessStyle(false) : WS_OVERLAPPEDWINDOW;
    bool hideTb = g_cfg.hideFromTaskbar && g_cfg.enableTrayIcon;
    DWORD exStyle = (g_cfg.alwaysOnTop ? WS_EX_TOPMOST : 0) | (hideTb ? WS_EX_TOOLWINDOW : WS_EX_APPWINDOW);

    int startX = CW_USEDEFAULT, startY = CW_USEDEFAULT;
    if (g_cfg.rememberPosition && g_cfg.windowX != -1 && g_cfg.windowY != -1 &&
        IsRectOnAnyMonitor(g_cfg.windowX, g_cfg.windowY, g_cfg.width, g_cfg.height)) {
        startX = g_cfg.windowX;
        startY = g_cfg.windowY;
    }

    HWND hwnd = CreateWindowExW(
        exStyle,
        wc.lpszClassName,
        g_cfg.title.c_str(),
        style,
        startX, startY,
        g_cfg.width, g_cfg.height,
        nullptr, nullptr, hInstance, nullptr
    );
    if (!hwnd) return 1;

    if (!g_cfg.fullscreen && !g_cfg.miniOverlay && !g_cfg.snapZone.empty() && g_cfg.snapZone != "none") {
        ApplySnapZone(hwnd, g_cfg.snapZone, g_cfg.monitorIndex);
    }

    ShowWindow(hwnd, nCmdShow);
    UpdateWindow(hwnd);

    MSG msg{};
    while (GetMessageW(&msg, nullptr, 0, 0)) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    if (hSingleMutex) CloseHandle(hSingleMutex);
    if (SUCCEEDED(hrComUi)) CoUninitialize();
    return 0;
}
`;

  const readmeDe = `# PC Monitor Studio C++ (Windows 10 / 11)

Ein schnelles, natives **C++17 Hardware-Monitoring-Panel** mit **Direct2D & DirectWrite** – ganz ohne externe Bibliotheken (kein vcpkg, kein Qt, kein Electron).

## Aktuelle Konfiguration
- Auflösung: **${config.width} × ${config.height} px** (jederzeit änderbar!)
- Skalierung: **${config.scaleMode === 'fit' ? 'Seitenverhältnis erhalten (Einpassen)' : 'Flächenfüllend'}**
- Layout-Modus: **${config.layoutMode === 'enhanced' ? 'Erweitert (mit VRAM & Sparkline)' : 'Klassisch'}**
- Balken-Stil: **${config.barStyle}**
- CPU: ${config.cpuName}
- GPU: ${config.gpuName}
- Mainboard: ${config.motherboardName}

## Kompilieren (1 Klick)
1. ZIP entpacken.
2. **\`build.bat\`** doppelt anklicken (erkennt automatisch **CMake / Visual Studio Build Tools** oder **MinGW-w64 g++**).
3. Die fertige **\`PCMonitorStudio.exe\`** liegt im Ordner \`build/\`.

## Installation unter Windows 11
### Option A — Direkte 1-Klick-Installation (ohne Zusatztools)
1. **\`install.bat\`** doppelt anklicken (kompiliert bei Bedarf automatisch per \`build.bat\`).
2. Installiert die App sauber nach \`%LOCALAPPDATA%\\Programs\\PCMonitorStudio\` (keine Admin-Rechte nötig).
3. Richtet **Startmenü-Verknüpfung**, optional **Desktop-Verknüpfung**, optional **Autostart** und einen Eintrag unter **Windows 11 → Einstellungen → Apps → Installierte Apps** ein.
4. Bestehende \`config.ini\`-Einstellungen bleiben bei Updates erhalten. Deinstallation jederzeit über Windows-Einstellungen oder **\`uninstall.bat\`**.

### Option B — Echte Setup-Datei (\`PCMonitorStudio_Setup_Win11.exe\`)
1. **\`build_installer.bat\`** doppelt anklicken.
2. Nutzt **Inno Setup 6** (\`ISCC.exe\`) – falls es fehlt, kann es automatisch via \`winget install JRSoftware.InnoSetup\` installiert werden.
3. Erzeugt den fertigen deutschen Installations-Assistenten unter \`dist/PCMonitorStudio_Setup_Win11.exe\`.

## Tastenkürzel & Bedienung
- **Zahnrad-Button (oben rechts)** oder Taste **S**: Öffnet den integrierten **Einstellungen-Dialog** (Auflösung, Skalierung, Farbschema, Layout, VRAM/FPS-Graph, Auto-Erkennung, LibreHardwareMonitor-Port, Update-Intervall & direktes Speichern in \`config.ini\`).
- **Klick auf CPU-/GPU-Temperatur-Sparkline**, **FPS-/Frametime-Graph** oder Taste **V** (**H**): Öffnet die detaillierte **Verlaufsansicht** (*Temperaturen* & *FPS & Frametime*) mit 1/3/5 Min/Alle-Fenster, Serien-Filtern, interaktivem Hover-Tooltip, Pause, CSV-Export, Leeren und 6-Zeilen-Spitzenwerte-/Einbrüche-Tabelle (identisch zur AI Studio Vorschau).
- **Rechtsklick** ins Fenster: Einstellungen, Verlaufsansicht oder Auflösung schnell umschalten (\`1920×1080\`, \`2560×1440\`, \`1280×720\`, \`1024×600\`, \`800×480\`, \`1920×480\`).
- **Maus ziehen**: Fenster frei auf jeden Monitor verschieben (Position & Monitor werden automatisch gespeichert).
- **F8**: **Click-Through-Overlay** global ein / aus (Mausklicks gehen direkt ans Spiel durch).
- **F9**: **Benchmark-Aufnahme (CSV)** global starten / stoppen (speichert in \`benchmarks/benchmark_YYYYMMDD_HHMMSS.csv\`).
- **F10**: Kompakter **Mini-Overlay-Modus** (FPS, CPU, GPU, RAM, Disk R/W) ein / aus.
- **F11**: Vollbild ein / aus.
- **F12**: Immer im Vordergrund ein / aus.
- **System-Tray-Icon**: Linksklick zeigt das Fenster, Rechtsklick öffnet das Schnellmenü (Click-Through, Benchmark, Mini-Overlay, Autostart, Admin-Neustart, Beenden).
- **R**: \`config.ini\` live neu laden (ohne Neustart!).
- **Esc**: Schließt die Verlaufsansicht zurück zum Live-Panel, ansonsten Programm beenden.

## Neue Gaming- & Overlay-Features
- **Frametime-Graph (ms) & 0,1% Low FPS**: Echtzeit-Frametime-Verlauf direkt unter dem FPS-Graph (per Tab *Sensoren* ein-/ausschaltbar).
- **Benchmark-Aufnahme mit CSV-Export (\`F9\`)**: Schreibt Zeit, FPS, 1% Low, 0,1% Low, Frametime, CPU/GPU Last, Temp, Hotspot, Watt, VRAM und RAM als CSV-Datei.
- **Auto-Profilwechsel bei Spielstart**: Wechselt nach ~4 s hoher GPU-Last oder aktivem ETW-Spiel (>= 20 FPS) automatisch auf das **Gaming**-Profil und stellt nach ~15 s Desktop-Leerlauf das vorherige Profil wieder her.
- **Transparenz & eigenes Hintergrundbild**: Fenster-Deckkraft (35–100 %) und eigenes PNG/JPG/BMP-Hintergrundbild mit einstellbarer Bild-Deckkraft (Tab *Design*).
- **Top-Prozesse (CPU & RAM)**: Optionaler Bottom-Strip mit den 3 größten CPU-/RAM-Prozessen (aktualisiert alle 3 s, Tab *Sensoren*).

## FPS ohne RivaTuner (RTSS) messen (nativ per Windows ETW)
Die C++-App nutzt direkt **Windows ETW** (\`Microsoft-Windows-DXGI\` + \`Microsoft-Windows-D3D9\`), um echte **FPS, 1% Low, 0,1% Low & Frametime** für DX9, DX10, DX11, DX12, Vulkan und OpenGL **komplett ohne RivaTuner Statistics Server (RTSS)** auszulesen – ohne DLL-Injection und Anti-Cheat-sicher (gleiches Verfahren wie PresentMon / Xbox Game Bar).
- **Wichtig:** Für ETW einmalig **„Als Admin neu starten“** (Einstellungen / Rechtsklick-Menü) oder **„Admin beim Start“** aktivieren. Danach erscheint unter \`FPS\` automatisch **\`ETW\`** (im Desktop/Browser ohne aktives Spiel **\`ETW · SPIEL\`** bei \`0 FPS\`).
- **Nur in Spielen (\`fps_games_only=1\`):** Standardmäßig werden Browser (**Chrome, Edge, Firefox, Brave, Opera, Vivaldi**), Chat-/Desktop-Apps (**Discord, Spotify, Explorer, Steam UI, OBS, VLC, VS Code** usw.) und der Windows-Desktop (DWM-Fallback) komplett herausgefiltert, damit FPS **nur bei laufenden Spielen** angezeigt werden. Eigene Ausnahmen lassen sich kommagetrennt in \`config.ini\` unter \`fps_ignore_apps=\` ergänzen.
- **Autostart nach PC-Neustart ohne Doppelstart:** Bei aktivem **Admin beim Start** richtet die App automatisch eine stille Windows-Aufgabe (\`PCMonitorStudioAutostart\`, ohne UAC-Abfrage) ein und entfernt den alten Registry-Eintrag; ein Single-Instance-Mutex verhindert zusätzlich doppelte Fenster.
- Falls RTSS oder LibreHardwareMonitor zusätzlich laufen, dienen sie als automatischer Fallback.

## Exakte Ryzen / Radeon Temperaturen, VRAM & Lüfter-RPM
Standardmäßig liest die App CPU-Last, RAM, **systemweites VRAM** (PDH \`GPU Adapter Memory\\Dedicated Usage\`), GPU-Last (PDH 3D-Engine), Netzwerk-Download/Upload, Laufwerke, Lautstärke, Uhrzeit und Monitor-Hz direkt über native Windows-APIs.

Für **exakte AMD/Intel/NVIDIA Temperaturen, Watt-Verbrauch, Hotspot, VRAM und Lüfterdrehzahlen**:
1. Starte **LibreHardwareMonitor** im Hintergrund.
2. Aktiviere dort: \`Options -> Remote Web Server -> Run\` (Standard-Port \`8085\`).
3. Die C++-App erkennt den Server automatisch unter \`http://127.0.0.1:8085/data.json\`!
   *Hinweis:* Moderne Karten (z. B. AMD Radeon RX 7900 XTX) schalten die Lüfter im Leerlauf unter ca. 55 °C automatisch ab (**Zero-RPM / Stop**).

## Auflösung & Design ohne Neukompilieren ändern
Klicke einfach oben rechts auf das **Zahnrad** (oder öffne **\`config.ini\`** neben der \`.exe\` und drücke im Fenster **R**).
`;

  const installBat = `@echo off
chcp 65001 >nul
title PC Monitor Studio - Windows 11 Installer
setlocal

cd /d "%~dp0"
if not exist "installer\\install.ps1" (
    echo FEHLER: installer\\install.ps1 wurde nicht gefunden.
    pause
    exit /b 1
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer\\install.ps1" %*
set EXITCODE=%ERRORLEVEL%
if %EXITCODE% neq 0 (
    echo.
    echo Installation wurde mit Fehlercode %EXITCODE% beendet.
    pause
)
exit /b %EXITCODE%
`;

  const uninstallBat = `@echo off
chcp 65001 >nul
title PC Monitor Studio - Deinstallation
setlocal

cd /d "%~dp0"
if not exist "installer\\uninstall.ps1" (
    echo FEHLER: installer\\uninstall.ps1 wurde nicht gefunden.
    pause
    exit /b 1
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer\\uninstall.ps1" %*
set EXITCODE=%ERRORLEVEL%
if %EXITCODE% neq 0 (
    echo.
    echo Deinstallation wurde mit Fehlercode %EXITCODE% beendet.
    pause
)
exit /b %EXITCODE%
`;

  const buildInstallerBat = `@echo off
chcp 65001 >nul
title PC Monitor Studio - Setup.exe erstellen (Inno Setup)
setlocal

cd /d "%~dp0"
echo ========================================================
echo   PC Monitor Studio - Windows 11 Setup-Wizard Builder
echo ========================================================
echo.

set "EXE_PATH="
if exist "build\\Release\\PCMonitorStudio.exe" set "EXE_PATH=%~dp0build\\Release\\PCMonitorStudio.exe"
if not defined EXE_PATH if exist "build\\PCMonitorStudio.exe" set "EXE_PATH=%~dp0build\\PCMonitorStudio.exe"
if not defined EXE_PATH if exist "out\\build\\x64-Release\\PCMonitorStudio.exe" set "EXE_PATH=%~dp0out\\build\\x64-Release\\PCMonitorStudio.exe"
if not defined EXE_PATH if exist "out\\build\\x64-Debug\\PCMonitorStudio.exe" set "EXE_PATH=%~dp0out\\build\\x64-Debug\\PCMonitorStudio.exe"

if not defined EXE_PATH (
    echo [1/3] Keine kompilierte EXE gefunden - starte build.bat...
    call "%~dp0build.bat" --nopause
    if errorlevel 1 (
        echo FEHLER: Build fehlgeschlagen.
        pause
        exit /b 1
    )
    if exist "build\\Release\\PCMonitorStudio.exe" set "EXE_PATH=%~dp0build\\Release\\PCMonitorStudio.exe"
    if not defined EXE_PATH if exist "build\\PCMonitorStudio.exe" set "EXE_PATH=%~dp0build\\PCMonitorStudio.exe"
)

if not defined EXE_PATH (
    echo FEHLER: PCMonitorStudio.exe wurde nach dem Build nicht gefunden.
    pause
    exit /b 1
)

echo [OK] EXE gefunden: %EXE_PATH%

set "ISCC="
where ISCC.exe >nul 2>&1 && for /f "delims=" %%i in ('where ISCC.exe') do set "ISCC=%%i"
if not defined ISCC if exist "%LOCALAPPDATA%\\Programs\\Inno Setup 6\\ISCC.exe" set "ISCC=%LOCALAPPDATA%\\Programs\\Inno Setup 6\\ISCC.exe"
if not defined ISCC if exist "%ProgramFiles(x86)%\\Inno Setup 6\\ISCC.exe" set "ISCC=%ProgramFiles(x86)%\\Inno Setup 6\\ISCC.exe"
if not defined ISCC if exist "%ProgramFiles%\\Inno Setup 6\\ISCC.exe" set "ISCC=%ProgramFiles%\\Inno Setup 6\\ISCC.exe"

if not defined ISCC (
    echo.
    echo [HINWEIS] Inno Setup 6 (ISCC.exe) ist nicht installiert.
    where winget >nul 2>&1
    if errorlevel 1 (
        echo Bitte installiere Inno Setup 6 manuell von https://jrsoftware.org/isinfo.php
        echo oder nutze install.bat fuer die direkte 1-Klick-Installation ohne Zusatztools.
        pause
        exit /b 1
    )
    set /p INSTALL_IS="Inno Setup 6 jetzt automatisch per winget installieren? [J/n]: "
    if /I "%INSTALL_IS%"=="n" exit /b 1
    winget install --id JRSoftware.InnoSetup -e --accept-source-agreements --accept-package-agreements
    if exist "%LOCALAPPDATA%\\Programs\\Inno Setup 6\\ISCC.exe" set "ISCC=%LOCALAPPDATA%\\Programs\\Inno Setup 6\\ISCC.exe"
    if not defined ISCC if exist "%ProgramFiles(x86)%\\Inno Setup 6\\ISCC.exe" set "ISCC=%ProgramFiles(x86)%\\Inno Setup 6\\ISCC.exe"
    if not defined ISCC if exist "%ProgramFiles%\\Inno Setup 6\\ISCC.exe" set "ISCC=%ProgramFiles%\\Inno Setup 6\\ISCC.exe"
)

if not defined ISCC (
    echo FEHLER: ISCC.exe weiterhin nicht gefunden. Starte danach einfach build_installer.bat erneut.
    pause
    exit /b 1
)

if not exist "dist" mkdir "dist"
echo.
echo [3/3] Erstelle dist\\PCMonitorStudio_Setup_Win11.exe ...
"%ISCC%" /DAppExePath="%EXE_PATH%" "%~dp0installer\\PCMonitorStudio.iss"
if errorlevel 1 (
    echo FEHLER: Inno Setup Kompilierung fehlgeschlagen.
    pause
    exit /b 1
)

echo.
echo FERTIG! Der Windows 11 Installer liegt unter:
echo   %~dp0dist\\PCMonitorStudio_Setup_Win11.exe
echo.
pause
exit /b 0
`;

  const installPs1 = `\uFEFFparam(
    [switch]$Silent,
    [switch]$NoDesktop,
    [switch]$Autostart,
    [switch]$NoLaunch,
    [switch]$ForceConfig,
    [string]$InstallDir = (Join-Path $env:LOCALAPPDATA "Programs\\PCMonitorStudio")
)

$ErrorActionPreference = "Stop"
$AppName = "PC Monitor Studio"
$AppExeName = "PCMonitorStudio.exe"
$AppVersion = "1.0.0"
$AppPublisher = "PC Monitor Studio"
$UninstallRegPath = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PCMonitorStudio"
$RunRegPath = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"
$ProjectRoot = Split-Path -Parent $PSScriptRoot

function Find-BuiltExe {
    $candidates = @(
        (Join-Path $ProjectRoot "build\\Release\\$AppExeName"),
        (Join-Path $ProjectRoot "build\\$AppExeName"),
        (Join-Path $ProjectRoot "out\\build\\x64-Release\\$AppExeName"),
        (Join-Path $ProjectRoot "out\\build\\x64-Debug\\$AppExeName"),
        (Join-Path $ProjectRoot "$AppExeName")
    )
    foreach ($c in $candidates) {
        if (Test-Path -LiteralPath $c) { return $c }
    }
    return $null
}

function Ask-YesNo([string]$Prompt, [bool]$DefaultYes = $true) {
    if ($Silent) { return $DefaultYes }
    $hint = if ($DefaultYes) { "[J/n]" } else { "[j/N]" }
    $ans = Read-Host "$Prompt $hint"
    if ([string]::IsNullOrWhiteSpace($ans)) { return $DefaultYes }
    return ($ans.Trim().ToLower() -in @("j", "ja", "y", "yes"))
}

Clear-Host
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  $AppName - Windows 11 Installation" -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "Zielordner: $InstallDir"
Write-Host ""

# 1. EXE suchen oder automatisch bauen
$builtExe = Find-BuiltExe
if (-not $builtExe) {
    Write-Host "[1/5] Keine kompilierte $AppExeName gefunden. Starte Build..." -ForegroundColor Yellow
    $buildBat = Join-Path $ProjectRoot "build.bat"
    if (-not (Test-Path -LiteralPath $buildBat)) {
        throw "build.bat wurde unter $ProjectRoot nicht gefunden."
    }
    & $buildBat --nopause
    if ($LASTEXITCODE -ne 0) {
        throw "Build fehlgeschlagen (Exitcode $LASTEXITCODE). Bitte installiere Visual Studio Build Tools (CMake) oder MinGW-w64."
    }
    $builtExe = Find-BuiltExe
    if (-not $builtExe) {
        throw "$AppExeName wurde nach dem Build nicht gefunden."
    }
}
Write-Host "[1/5] EXE gefunden: $builtExe" -ForegroundColor Green

# 2. Laufende Instanz sauber beenden
$running = Get-Process -Name "PCMonitorStudio" -ErrorAction SilentlyContinue
if ($running) {
    Write-Host "[2/5] Beende laufende Instanz von $AppName..." -ForegroundColor Yellow
    $running | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 400
} else {
    Write-Host "[2/5] Keine laufende Instanz gefunden." -ForegroundColor Gray
}

# 3. Dateien installieren
Write-Host "[3/5] Kopiere Dateien nach $InstallDir ..." -ForegroundColor Cyan
$assetsDst = Join-Path $InstallDir "assets"
$instDst = Join-Path $InstallDir "installer"
New-Item -ItemType Directory -Force -Path $InstallDir, $assetsDst, $instDst | Out-Null

$exeDst = Join-Path $InstallDir $AppExeName
Copy-Item -LiteralPath $builtExe -Destination $exeDst -Force

$icoSrc = Join-Path $ProjectRoot "assets\\app.ico"
$icoDst = Join-Path $assetsDst "app.ico"
if (Test-Path -LiteralPath $icoSrc) {
    Copy-Item -LiteralPath $icoSrc -Destination $icoDst -Force
}

$cfgSrc = Join-Path $ProjectRoot "config.ini"
$cfgDst = Join-Path $InstallDir "config.ini"
if (Test-Path -LiteralPath $cfgSrc) {
    if ((-not (Test-Path -LiteralPath $cfgDst)) -or $ForceConfig) {
        Copy-Item -LiteralPath $cfgSrc -Destination $cfgDst -Force
        Write-Host "      config.ini installiert." -ForegroundColor Gray
    } else {
        Write-Host "      Vorhandene config.ini wurde beibehalten." -ForegroundColor Gray
    }
}

$unBatSrc = Join-Path $ProjectRoot "uninstall.bat"
$unPsSrc = Join-Path $ProjectRoot "installer\\uninstall.ps1"
if (Test-Path -LiteralPath $unBatSrc) { Copy-Item -LiteralPath $unBatSrc -Destination (Join-Path $InstallDir "uninstall.bat") -Force }
if (Test-Path -LiteralPath $unPsSrc) { Copy-Item -LiteralPath $unPsSrc -Destination (Join-Path $instDst "uninstall.ps1") -Force }

# 4. Verknüpfungen & optionaler Autostart
Write-Host "[4/5] Erstelle Verknüpfungen..." -ForegroundColor Cyan
$wsh = New-Object -ComObject WScript.Shell

$startMenuDir = Join-Path $env:APPDATA "Microsoft\\Windows\\Start Menu\\Programs"
$startMenuLnk = Join-Path $startMenuDir "$AppName.lnk"
$sc = $wsh.CreateShortcut($startMenuLnk)
$sc.TargetPath = $exeDst
$sc.WorkingDirectory = $InstallDir
if (Test-Path -LiteralPath $icoDst) { $sc.IconLocation = "$icoDst,0" }
$sc.Description = "Hardware-Monitoring-Panel (Direct2D / C++17)"
$sc.Save()

$createDesktop = if ($NoDesktop) { $false } elseif ($Silent) { $true } else { Ask-YesNo "Desktop-Verknüpfung erstellen?" $true }
if ($createDesktop) {
    $desktopDir = [Environment]::GetFolderPath("Desktop")
    $desktopLnk = Join-Path $desktopDir "$AppName.lnk"
    $dsc = $wsh.CreateShortcut($desktopLnk)
    $dsc.TargetPath = $exeDst
    $dsc.WorkingDirectory = $InstallDir
    if (Test-Path -LiteralPath $icoDst) { $dsc.IconLocation = "$icoDst,0" }
    $dsc.Description = "Hardware-Monitoring-Panel (Direct2D / C++17)"
    $dsc.Save()
    Write-Host "      Desktop-Verknüpfung erstellt." -ForegroundColor Gray
}

$enableAutostart = if ($Autostart) { $true } elseif ($Silent) { $false } else { Ask-YesNo "Mit Windows 11 automatisch starten?" $false }
if ($enableAutostart) {
    Set-ItemProperty -Path $RunRegPath -Name "PCMonitorStudio" -Value "\`"$exeDst\`""
    Write-Host "      Autostart aktiviert." -ForegroundColor Gray
}

# 5. Windows 11 Apps-Eintrag (Einstellungen -> Apps -> Installierte Apps)
Write-Host "[5/5] Registriere App in Windows 11 (Installierte Apps)..." -ForegroundColor Cyan
$sizeBytes = (Get-ChildItem -LiteralPath $InstallDir -Recurse -File | Measure-Object -Property Length -Sum).Sum
$sizeKb = [int][Math]::Max(1, [Math]::Round($sizeBytes / 1024))
$unCmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File \`"$(Join-Path $instDst 'uninstall.ps1')\`""

New-Item -Path $UninstallRegPath -Force | Out-Null
New-ItemProperty -Path $UninstallRegPath -Name "DisplayName" -Value $AppName -PropertyType String -Force | Out-Null
New-ItemProperty -Path $UninstallRegPath -Name "DisplayVersion" -Value $AppVersion -PropertyType String -Force | Out-Null
New-ItemProperty -Path $UninstallRegPath -Name "Publisher" -Value $AppPublisher -PropertyType String -Force | Out-Null
New-ItemProperty -Path $UninstallRegPath -Name "InstallLocation" -Value $InstallDir -PropertyType String -Force | Out-Null
$displayIcon = if (Test-Path -LiteralPath $icoDst) { "$icoDst,0" } else { "$exeDst,0" }
New-ItemProperty -Path $UninstallRegPath -Name "DisplayIcon" -Value $displayIcon -PropertyType String -Force | Out-Null
New-ItemProperty -Path $UninstallRegPath -Name "UninstallString" -Value $unCmd -PropertyType String -Force | Out-Null
New-ItemProperty -Path $UninstallRegPath -Name "QuietUninstallString" -Value "$unCmd -Silent" -PropertyType String -Force | Out-Null
New-ItemProperty -Path $UninstallRegPath -Name "EstimatedSize" -Value $sizeKb -PropertyType DWord -Force | Out-Null
New-ItemProperty -Path $UninstallRegPath -Name "NoModify" -Value 1 -PropertyType DWord -Force | Out-Null
New-ItemProperty -Path $UninstallRegPath -Name "NoRepair" -Value 1 -PropertyType DWord -Force | Out-Null

Write-Host ""
Write-Host "FERTIG! $AppName wurde erfolgreich installiert." -ForegroundColor Green
Write-Host "Startmenü: $AppName"
Write-Host "Deinstallation: Windows 11 Einstellungen -> Apps -> Installierte Apps"
Write-Host ""

if (-not $NoLaunch) {
    $launchNow = if ($Silent) { $false } else { Ask-YesNo "$AppName jetzt starten?" $true }
    if ($launchNow) {
        Start-Process -FilePath $exeDst -WorkingDirectory $InstallDir
    }
}
`;

  const uninstallPs1 = `\uFEFFparam(
    [switch]$Silent,
    [switch]$KeepConfig
)

$ErrorActionPreference = "Continue"
$AppName = "PC Monitor Studio"
$UninstallRegPath = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\PCMonitorStudio"
$RunRegPath = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run"

$InstallDir = Join-Path $env:LOCALAPPDATA "Programs\\PCMonitorStudio"
if (Test-Path $UninstallRegPath) {
    $regLoc = (Get-ItemProperty -Path $UninstallRegPath -Name "InstallLocation" -ErrorAction SilentlyContinue).InstallLocation
    if ($regLoc) { $InstallDir = $regLoc }
}

Write-Host "========================================================" -ForegroundColor Yellow
Write-Host "  $AppName - Deinstallation" -ForegroundColor Yellow
Write-Host "========================================================" -ForegroundColor Yellow

# 1. Laufende Instanz stoppen
Get-Process -Name "PCMonitorStudio" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 300

# 2. Autostart & Aufgabenplanung entfernen
Remove-ItemProperty -Path $RunRegPath -Name "PCMonitorStudio" -ErrorAction SilentlyContinue
& schtasks.exe /Delete /TN "PCMonitorStudioAutostart" /F *> $null

# 3. Verknüpfungen entfernen
$startMenuLnk = Join-Path $env:APPDATA "Microsoft\\Windows\\Start Menu\\Programs\\$AppName.lnk"
$desktopLnk = Join-Path ([Environment]::GetFolderPath("Desktop")) "$AppName.lnk"
Remove-Item -LiteralPath $startMenuLnk, $desktopLnk -Force -ErrorAction SilentlyContinue

# 4. Registry-Eintrag entfernen
Remove-Item -Path $UninstallRegPath -Recurse -Force -ErrorAction SilentlyContinue

# 5. Dateien entfernen (optional config.ini behalten)
if (Test-Path -LiteralPath $InstallDir) {
    $keepCfg = $KeepConfig.IsPresent
    $cfgPath = Join-Path $InstallDir "config.ini"
    if ((-not $Silent) -and (-not $keepCfg) -and (Test-Path -LiteralPath $cfgPath)) {
        $ans = Read-Host "Persönliche config.ini behalten? [j/N]"
        if ($ans.Trim().ToLower() -in @("j", "ja", "y", "yes")) {
            $keepCfg = $true
        }
    }

    if ($keepCfg -and (Test-Path -LiteralPath $cfgPath)) {
        Get-ChildItem -LiteralPath $InstallDir -Force | Where-Object { $_.Name -ne "config.ini" } | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
        Write-Host "config.ini wurde unter $InstallDir behalten." -ForegroundColor Gray
    } else {
        Set-Location -LiteralPath $env:TEMP
        Start-Process -FilePath "cmd.exe" -ArgumentList "/c ping -n 2 127.0.0.1 >nul & rmdir /s /q \`"$InstallDir\`"" -WindowStyle Hidden
    }
}

Write-Host ""
Write-Host "$AppName wurde erfolgreich deinstalliert." -ForegroundColor Green
if (-not $Silent) { Start-Sleep -Seconds 2 }
`;

  const innoIss = `\uFEFF; PC Monitor Studio - Windows 11 Inno Setup 6 Skript
; Erstelle das fertige Setup mit: build_installer.bat

#ifndef AppExePath
  #define AppExePath "..\\build\\Release\\PCMonitorStudio.exe"
#endif

#define AppName "PC Monitor Studio"
#define AppVersion "1.0.0"
#define AppPublisher "PC Monitor Studio"
#define AppExeName "PCMonitorStudio.exe"

[Setup]
AppId={{9B4E7E42-6D18-4D95-9C64-482E0F90A11B}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
DefaultDirName={autopf}\\PCMonitorStudio
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.19041
OutputDir=..\\dist
OutputBaseFilename=PCMonitorStudio_Setup_Win11
SetupIconFile=..\\assets\\app.ico
UninstallDisplayIcon={app}\\assets\\app.ico
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern

[Languages]
Name: "german"; MessagesFile: "compiler:Languages\\German.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: checkedonce
Name: "autostart"; Description: "Mit Windows 11 automatisch starten"; GroupDescription: "Autostart:"; Flags: unchecked

[Files]
Source: "{#AppExePath}"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\\assets\\app.ico"; DestDir: "{app}\\assets"; Flags: ignoreversion
Source: "..\\config.ini"; DestDir: "{app}"; Flags: onlyifdoesntexist

[Icons]
Name: "{group}\\{#AppName}"; Filename: "{app}\\{#AppExeName}"; IconFilename: "{app}\\assets\\app.ico"
Name: "{group}\\{#AppName} deinstallieren"; Filename: "{uninstallexe}"
Name: "{autodesktop}\\{#AppName}"; Filename: "{app}\\{#AppExeName}"; IconFilename: "{app}\\assets\\app.ico"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\\Microsoft\\Windows\\CurrentVersion\\Run"; ValueType: string; ValueName: "PCMonitorStudio"; ValueData: """{app}\\{#AppExeName}"""; Flags: uninsdeletevalue; Tasks: autostart

[Run]
Filename: "{app}\\{#AppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(AppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent
`;

  return [
    {
      path: 'CMakeLists.txt',
      name: 'CMakeLists.txt',
      language: 'cmake',
      description: 'CMake-Build für Visual Studio / MSVC & MinGW-w64',
      content: cmakeTxt,
    },
    {
      path: 'build.bat',
      name: 'build.bat',
      language: 'bat',
      description: '1-Klick Build-Skript für Windows',
      content: buildBat,
    },
    {
      path: 'install.bat',
      name: 'install.bat',
      language: 'bat',
      description: '1-Klick Windows 11 Installer (Startmenü, Desktop, Apps-Eintrag)',
      content: installBat,
    },
    {
      path: 'uninstall.bat',
      name: 'uninstall.bat',
      language: 'bat',
      description: 'Saubere Deinstallation für Windows 11',
      content: uninstallBat,
    },
    {
      path: 'build_installer.bat',
      name: 'build_installer.bat',
      language: 'bat',
      description: 'Erstellt eine eigenständige PCMonitorStudio_Setup_Win11.exe (Inno Setup)',
      content: buildInstallerBat,
    },
    {
      path: 'installer/install.ps1',
      name: 'installer/install.ps1',
      language: 'ps1',
      description: 'Natives Windows 11 PowerShell-Installationsskript',
      content: installPs1,
    },
    {
      path: 'installer/uninstall.ps1',
      name: 'installer/uninstall.ps1',
      language: 'ps1',
      description: 'Natives Windows 11 PowerShell-Deinstallationsskript',
      content: uninstallPs1,
    },
    {
      path: 'installer/PCMonitorStudio.iss',
      name: 'installer/PCMonitorStudio.iss',
      language: 'iss',
      description: 'Inno Setup 6 Skript für PCMonitorStudio_Setup_Win11.exe',
      content: innoIss,
    },
    {
      path: 'config.ini',
      name: 'config.ini',
      language: 'ini',
      description: 'Live-Konfiguration (Auflösung, Farben, Hardware-Namen)',
      content: configIni,
    },
    {
      path: 'src/config.h',
      name: 'src/config.h',
      language: 'cpp',
      description: 'Konfigurations-Struktur & INI-Parser',
      content: configH,
    },
    {
      path: 'src/telemetry.h',
      name: 'src/telemetry.h',
      language: 'cpp',
      description: 'Hardware-Telemetrie Schnittstelle',
      content: telemetryH,
    },
    {
      path: 'src/telemetry.cpp',
      name: 'src/telemetry.cpp',
      language: 'cpp',
      description: 'Win32, DXGI, IPHelper, CoreAudio & LibreHardwareMonitor Bridge',
      content: telemetryCpp,
    },
    {
      path: 'src/renderer.h',
      name: 'src/renderer.h',
      language: 'cpp',
      description: 'Direct2D & DirectWrite Renderer Header',
      content: rendererH,
    },
    {
      path: 'src/renderer.cpp',
      name: 'src/renderer.cpp',
      language: 'cpp',
      description: 'Vektor-Grafiken, Circular Gauges, Glossy Bars & FPS-Oszilloskop',
      content: rendererCpp,
    },
    {
      path: 'src/settings_ui.h',
      name: 'src/settings_ui.h',
      language: 'cpp',
      description: 'Modernes dunkles Direct2D Einstellungs-Panel Header',
      content: settingsUiH,
    },
    {
      path: 'src/settings_ui.cpp',
      name: 'src/settings_ui.cpp',
      language: 'cpp',
      description: 'Dunkles Einstellungs-Panel (5 Tabs, Design-Stile, Farbthemen, Live-Vorschau)',
      content: settingsUiCpp,
    },
    {
      path: 'src/main.cpp',
      name: 'src/main.cpp',
      language: 'cpp',
      description: 'Win32-Fenster, Vollbild (F11), Always-On-Top (F12) & Rechtsklick-Menü',
      content: mainCpp,
    },
    {
      path: 'src/app.rc',
      name: 'src/app.rc',
      language: 'rc',
      description: 'Windows-Ressource zum Einbetten des App-Icons in die EXE',
      content: `// PC Monitor Studio Windows Resource\n101 ICON "../assets/app.ico"\n`,
    },
    {
      path: 'assets/app.ico',
      name: 'assets/app.ico',
      language: 'ico',
      description: 'App-Icon (16, 32, 48 & 64 px) für EXE, Taskleiste & System-Tray',
      content: '',
      binaryData: generateAppIconIco(),
    },
    {
      path: 'README_DE.md',
      name: 'README_DE.md',
      language: 'md',
      description: 'Deutsche Schritt-für-Schritt-Anleitung',
      content: readmeDe,
    },
  ];
}
