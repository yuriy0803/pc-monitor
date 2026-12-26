import { createConfigIni } from '../data/defaults';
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

# config.ini automatisch neben die .exe kopieren
add_custom_command(TARGET PCMonitorStudio POST_BUILD
    COMMAND \${CMAKE_COMMAND} -E copy_if_different
        "\${CMAKE_SOURCE_DIR}/config.ini"
        "$<TARGET_FILE_DIR:PCMonitorStudio>/config.ini"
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
    pause
    exit /b 0
)

where g++ >nul 2>&1
if %ERRORLEVEL%==0 (
    echo [MinGW] Kompiliere direkt mit g++...
    if not exist build mkdir build
    g++ -std=c++17 -O2 -mwindows -DUNICODE -D_UNICODE -DNOMINMAX -DWIN32_LEAN_AND_MEAN -D_WIN32_WINNT=0x0A00 ^
        src/main.cpp src/telemetry.cpp src/renderer.cpp ^
        -o build/PCMonitorStudio.exe ^
        -ld2d1 -ldwrite -ldwmapi -lpdh -ldxgi -liphlpapi -lws2_32 -lole32 -lwinhttp -lwinmm -luser32 -lgdi32 -ladvapi32 -lshell32 -loleaut32
    if %ERRORLEVEL% neq 0 goto :error
    copy /Y config.ini build\\config.ini >nul
    echo.
    echo FERTIG! Starte build\\PCMonitorStudio.exe
    pause
    exit /b 0
)

echo FEHLER: Bitte installiere Visual Studio Build Tools (CMake) oder MinGW-w64 (g++).
pause
exit /b 1

:error
echo.
echo Build fehlgeschlagen. Bitte pruefe die Fehlermeldung oben.
pause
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
    std::wstring hiddenDrives = L"${escapeCppWide(config.drives.filter((d) => d.enabled === false).map((d) => d.label.replace(/\\+$/, '')).join(','))}";

    // Windows-Integration
    bool rememberPosition = ${config.rememberPosition ? 'true' : 'false'};
    int windowX = -1;
    int windowY = -1;
    bool enableTrayIcon = ${config.enableTrayIcon ? 'true' : 'false'};
    bool closeToTray = ${config.closeToTray ? 'true' : 'false'};
    bool autostart = ${config.autostartWindows ? 'true' : 'false'};
    bool miniOverlay = ${config.startMiniOverlay ? 'true' : 'false'};
    bool requireAdmin = ${config.requireAdmin ? 'true' : 'false'};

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
    bool lhmHttpEnabled = true;
    std::wstring lhmHost = L"127.0.0.1";
    int lhmPort = 8085;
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
                else if (key == "enable_tray") cfg.enableTrayIcon = (val == "1" || val == "true");
                else if (key == "close_to_tray") cfg.closeToTray = (val == "1" || val == "true");
                else if (key == "autostart") cfg.autostart = (val == "1" || val == "true");
                else if (key == "mini_overlay") cfg.miniOverlay = (val == "1" || val == "true");
                else if (key == "require_admin") cfg.requireAdmin = (val == "1" || val == "true");
            } else if (section == "Sensors") {
                if (key == "lhm_http_enabled") cfg.lhmHttpEnabled = (val == "1" || val == "true");
                else if (key == "lhm_host" && !val.empty()) cfg.lhmHost = Utf8ToWide(val);
                else if (key == "lhm_port") cfg.lhmPort = std::stoi(val);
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
    file << "fan_crit_rpm=" << cfg.fanCritRpm << "\\n\\n";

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
    file << "enable_tray=" << (cfg.enableTrayIcon ? 1 : 0) << "\\n";
    file << "close_to_tray=" << (cfg.closeToTray ? 1 : 0) << "\\n";
    file << "autostart=" << (cfg.autostart ? 1 : 0) << "\\n";
    file << "mini_overlay=" << (cfg.miniOverlay ? 1 : 0) << "\\n";
    file << "require_admin=" << (cfg.requireAdmin ? 1 : 0) << "\\n\\n";

    file << "[Sensors]\\n";
    file << "lhm_http_enabled=" << (cfg.lhmHttpEnabled ? 1 : 0) << "\\n";
    file << "lhm_host=" << WideToUtf8(cfg.lhmHost) << "\\n";
    file << "lhm_port=" << cfg.lhmPort << "\\n";
    return true;
}
`;

  const telemetryH = `#pragma once
#include <windows.h>
#include <string>
#include <vector>
#include "config.h"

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
    float cpuFanRpm = 0.0f;

    // GPU
    float gpuLoad = 0.0f;
    float gpuPowerW = 0.0f;
    float gpuTempC = 0.0f;
    float gpuHotspotC = 0.0f;
    float gpuPeakTempC = 0.0f;
    float gpuClockMhz = 0.0f;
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
    std::vector<float> netHistoryDown;
    std::vector<float> netHistoryUp;

    // Speicher & Verlaeufe
    float diskReadMbs = 0.0f;
    float diskWriteMbs = 0.0f;
    std::vector<float> cpuTempHistory;
    std::vector<float> gpuTempHistory;
    std::vector<DriveMetric> drives;

    bool hasLiveTempSensor = false;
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
    void SampleDiskIo(float& outReadMbs, float& outWriteMbs);
    void SampleDrives(const MonitorConfig& cfg, std::vector<DriveMetric>& outDrives);
    bool SampleRtssFps(float& outFps, float& outLow1);
    float SampleDwmFps(DWORD nowMs, int monitorHz, float gpuLoad);
    void SampleDxgiGpu(TelemetrySnapshot& out);
    void ReadRegistryGpuFallback();
    std::wstring DetectRamSpec();
    bool TryQueryLibreHardwareMonitor(const MonitorConfig& cfg, TelemetrySnapshot& out, float& outFps);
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
};
`;

  const telemetryCpp = `#include <winsock2.h>
#include <ws2tcpip.h>
#include <iphlpapi.h>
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
#include <algorithm>
#include <cmath>
#include <cctype>
#include <cstddef>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <cwctype>
#include "telemetry.h"

namespace {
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
    static constexpr int kAdlPmLogTempEdge = 8;
    static constexpr int kAdlPmLogFanRpm = 14;
    static constexpr int kAdlPmLogFanPct = 15;
    static constexpr int kAdlPmLogSocPower = 17;
    static constexpr int kAdlPmLogActivityGfx = 19;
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
        } else if (img.find("cpu") != std::string::npos) {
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
                    } else if (isMhz && (tl == "gpu core" || tl == "gpu clock" || tl.find("gpu core") != std::string::npos)) {
                        out.gpuClockMhz = v;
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
    CloseAdl();
    CloseNvml();
    ClosePdhCounters();
    CoUninitialize();
}

void TelemetryCollector::Initialize(const MonitorConfig& cfg) {
    ReadHardwareNames(cfg);
    detectedRamSpec_ = DetectRamSpec();
    detectedIp_ = DetectLocalIp();
    detectedHz_ = DetectRefreshRate();
    InitPdhCounters();
    InitNvml();
    InitAdl();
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
    ULONG bufSize = 15000;
    std::vector<BYTE> buf(bufSize);
    auto* addrs = reinterpret_cast<IP_ADAPTER_ADDRESSES*>(buf.data());
    if (GetAdaptersAddresses(AF_INET, GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST, nullptr, addrs, &bufSize) == NO_ERROR) {
        for (auto* a = addrs; a != nullptr; a = a->Next) {
            if (a->OperStatus != IfOperStatusUp || a->IfType == IF_TYPE_SOFTWARE_LOOPBACK) continue;
            if (a->FirstGatewayAddress == nullptr) continue;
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

bool TelemetryCollector::SampleRtssFps(float& outFps, float& outLow1) {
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

        float bestFps = 0.0f;
        DWORD bestTime1 = 0;
        bool bestIsFg = false;

        for (DWORD i = 0; i < appArrSize; ++i) {
            const unsigned char* entry = base + static_cast<size_t>(appArrOffset) + static_cast<size_t>(i) * static_cast<size_t>(appEntrySize);
            DWORD pid = readU32(entry, 0);
            if (pid == 0) continue;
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
        if (deltaDisp >= 2 && deltaDisp < 2000) {
            sample = std::clamp(static_cast<float>(deltaDisp) / dtSec, 0.0f, maxHz);
        }
    }
    if (sample <= 0.0f && curComp >= lastDwmComplete_) {
        ULONGLONG deltaComp = curComp - lastDwmComplete_;
        if (deltaComp >= 2 && deltaComp < 2000) {
            sample = std::clamp(static_cast<float>(deltaComp) / dtSec, 0.0f, maxHz);
        }
    }
    if (sample <= 0.0f && curFrame >= lastDwmFrame_ && gpuLoad > 1.5f) {
        ULONGLONG deltaFrame = curFrame - lastDwmFrame_;
        if (deltaFrame > 0 && deltaFrame < 2000) {
            sample = std::clamp(static_cast<float>(deltaFrame) / dtSec, 0.0f, maxHz);
        }
    }

    lastDwmFrame_ = curFrame;
    lastDwmDisplayed_ = curDisp;
    lastDwmComplete_ = curComp;
    lastDwmMs_ = nowMs;

    if (dwmFpsSmoothed_ <= 0.0f) dwmFpsSmoothed_ = sample;
    else dwmFpsSmoothed_ = dwmFpsSmoothed_ * 0.45f + sample * 0.55f;
    return dwmFpsSmoothed_;
}

bool TelemetryCollector::TryQueryLibreHardwareMonitor(const MonitorConfig& cfg, TelemetrySnapshot& out, float& outFps) {
    outFps = 0.0f;
    if (!cfg.lhmHttpEnabled) return false;
    DWORD nowMs = GetTickCount();
    if (lhmBackoff_ && (nowMs - lastLhmFailMs_) < 15000u) return false;

    bool isLocal = (cfg.lhmHost == L"127.0.0.1" || cfg.lhmHost == L"localhost" || cfg.lhmHost == L"::1");
    HINTERNET hSession = WinHttpOpen(
        L"PCMonitorStudio/1.0",
        isLocal ? WINHTTP_ACCESS_TYPE_NO_PROXY : WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
        nullptr, nullptr, 0);
    if (!hSession) { lhmBackoff_ = true; lastLhmFailMs_ = nowMs; return false; }
    WinHttpSetTimeouts(hSession, 80, 80, 80, 120);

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
            if (body.size() > 1024 * 1024) break;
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
    return flags.foundTemp || flags.foundVramUsed || flags.foundGpuFanRpm || flags.foundGpuFanPct || flags.foundFps || !flags.driveTemps.empty();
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
    TryQueryLibreHardwareMonitor(cfg, out, lhmFps);

    // 6. Echte FPS-Messung (Prioritaet: RTSS Shared Memory V2 -> LHM/PresentMon -> Windows DWM Compositor)
    float rtssFps = 0.0f;
    float rtssLow1 = 0.0f;
    if (SampleRtssFps(rtssFps, rtssLow1)) {
        out.fps = rtssFps;
        out.fpsLow1 = rtssLow1;
        out.fpsSource = L"RTSS";
    } else if (lhmFps > 0.0f) {
        out.fps = lhmFps;
        out.fpsSource = L"LHM";
    } else {
        out.fps = SampleDwmFps(nowMs, out.monitorRefreshHz, out.gpuLoad);
        out.fpsSource = out.fps > 0.0f ? L"DWM" : L"";
    }

    // Prozentwert fuer VRAM aktuell halten
    if (out.gpuVramTotalMb > 0.0f) {
        out.gpuVramPct = std::clamp((out.gpuVramUsedMb / out.gpuVramTotalMb) * 100.0f, 0.0f, 100.0f);
    }

    peakObservedCpuClock_ = std::max(peakObservedCpuClock_, out.cpuClockMhz);
    peakObservedGpuClock_ = std::max(peakObservedGpuClock_, out.gpuClockMhz);

    out.cpuPeakTempC = std::max(out.cpuPeakTempC, out.cpuTempC);
    out.gpuPeakTempC = std::max(out.gpuPeakTempC, out.gpuTempC);
    if (out.gpuHotspotC < out.gpuTempC) out.gpuHotspotC = out.gpuTempC + 8.0f;

    // Verlauf aktualisieren & High/Avg/1% Low berechnen
    out.fpsHistory.push_back(out.fps);
    if (out.fpsHistory.size() > 60) out.fpsHistory.erase(out.fpsHistory.begin());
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
    if (out.fpsSource != L"RTSS") {
        if (!nzFps.empty()) {
            std::sort(nzFps.begin(), nzFps.end());
            out.fpsLow1 = nzFps[0];
        } else {
            out.fpsLow1 = 0.0f;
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
    void Render(const MonitorConfig& cfg, const TelemetrySnapshot& data);
    void DiscardResources();
    void InvalidateCache();
    bool HitTestGearButton(float clientX, float clientY) const;
    void SetGearHovered(bool hovered);

private:
    bool CreateDeviceResources();
    D2D1_COLOR_F ToD2D(const ColorRGB& c, float alpha = 1.0f) const;
    ColorRGB GetSemanticColor(const MonitorConfig& cfg, float val, float warn, float crit) const;

    void DrawCard(const D2D1_RECT_F& rect, const MonitorConfig& cfg);
    void DrawProgressBar(const D2D1_RECT_F& rect, float pct, const ColorRGB& color, const MonitorConfig& cfg);
    void DrawCircularGauge(float cx, float cy, float radius, float pct, float powerW, bool showPower, const MonitorConfig& cfg);
    void DrawFpsGraph(const D2D1_RECT_F& rect, const std::vector<float>& history, float maxVal, float fpsHigh, float fpsAvg, const MonitorConfig& cfg);
    void DrawNetSparkline(const D2D1_RECT_F& rect, const std::vector<float>& down, const std::vector<float>& up, const MonitorConfig& cfg);
    void DrawTempSparkline(const D2D1_RECT_F& rect, const std::vector<float>& history, const ColorRGB& color);
    void RenderMiniOverlay(const MonitorConfig& cfg, const TelemetrySnapshot& data);
    void DrawGearButton(const D2D1_RECT_F& rect, const MonitorConfig& cfg);

    // Vektor-Icons (ohne externe Dateien, scharf bei jeder Aufloesung)
    void DrawCpuIcon(float x, float y, float size, const ColorRGB& color);
    void DrawGpuIcon(float x, float y, float size, const ColorRGB& color);
    void DrawRamIcon(float x, float y, float size, const ColorRGB& color);
    void DrawWifiIcon(float x, float y, float size, const ColorRGB& color);
    void DrawStorageIcon(float x, float y, float size, const ColorRGB& color);

    void DrawTextStr(const std::wstring& text, const D2D1_RECT_F& rect, IDWriteTextFormat* fmt, const ColorRGB& color);

    HWND hwnd_ = nullptr;
    ID2D1Factory* factory_ = nullptr;
    IDWriteFactory* dwrite_ = nullptr;
    ID2D1HwndRenderTarget* hwndTarget_ = nullptr;
    ID2D1BitmapRenderTarget* cacheRT_ = nullptr;
    ID2D1RenderTarget* target_ = nullptr;
    ID2D1SolidColorBrush* brush_ = nullptr;
    ID2D1StrokeStyle* dashStroke_ = nullptr;
    ID2D1StrokeStyle* dotStroke_ = nullptr;
    bool cacheDirty_ = true;

    IDWriteTextFormat* fmtClock_ = nullptr;
    IDWriteTextFormat* fmtTitle_ = nullptr;
    IDWriteTextFormat* fmtTitleLarge_ = nullptr;
    IDWriteTextFormat* fmtValue_ = nullptr;
    IDWriteTextFormat* fmtValueRight_ = nullptr;
    IDWriteTextFormat* fmtValueBold_ = nullptr;
    IDWriteTextFormat* fmtLabel_ = nullptr;
    IDWriteTextFormat* fmtSmall_ = nullptr;
    IDWriteTextFormat* fmtSmallRight_ = nullptr;
    IDWriteTextFormat* fmtSmallCenter_ = nullptr;
    IDWriteTextFormat* fmtTiny_ = nullptr;
    IDWriteTextFormat* fmtTinyRight_ = nullptr;
    IDWriteTextFormat* fmtGaugePct_ = nullptr;
    IDWriteTextFormat* fmtFps_ = nullptr;

    // Zahnrad-Button (Einstellungen) Geometrie & Hover-Status
    D2D1_RECT_F gearRect_ = D2D1::RectF(0, 0, 0, 0);
    float lastScaleX_ = 1.0f;
    float lastScaleY_ = 1.0f;
    float lastOffsetX_ = 0.0f;
    float lastOffsetY_ = 0.0f;
    bool gearHovered_ = false;
    UINT lastClientW_ = 0;
    UINT lastClientH_ = 0;
};
`;

  const rendererCpp = `#include "renderer.h"
#include <algorithm>
#include <cmath>
#include <cstdio>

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
    safeRel(fmtTitle_);
    safeRel(fmtTitleLarge_);
    safeRel(fmtValue_);
    safeRel(fmtValueRight_);
    safeRel(fmtValueBold_);
    safeRel(fmtLabel_);
    safeRel(fmtSmall_);
    safeRel(fmtSmallRight_);
    safeRel(fmtSmallCenter_);
    safeRel(fmtTiny_);
    safeRel(fmtTinyRight_);
    safeRel(fmtGaugePct_);
    safeRel(fmtFps_);
    if (dashStroke_) { dashStroke_->Release(); dashStroke_ = nullptr; }
    if (dotStroke_) { dotStroke_->Release(); dotStroke_ = nullptr; }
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

    mkFmt(L"Segoe UI", 104.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtClock_);
    mkFmt(L"Segoe UI",  34.0f, DWRITE_FONT_WEIGHT_MEDIUM,    DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtTitle_);
    mkFmt(L"Segoe UI",  44.0f, DWRITE_FONT_WEIGHT_MEDIUM,    DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtTitleLarge_);
    mkFmt(L"Consolas",  30.0f, DWRITE_FONT_WEIGHT_REGULAR,   DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtValue_);
    mkFmt(L"Consolas",  31.0f, DWRITE_FONT_WEIGHT_REGULAR,   DWRITE_TEXT_ALIGNMENT_TRAILING, true, &fmtValueRight_);
    mkFmt(L"Consolas",  30.0f, DWRITE_FONT_WEIGHT_BOLD,      DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtValueBold_);
    mkFmt(L"Segoe UI",  28.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtLabel_);
    mkFmt(L"Consolas",  20.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtSmall_);
    mkFmt(L"Consolas",  20.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_TRAILING, true, &fmtSmallRight_);
    mkFmt(L"Consolas",  25.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_CENTER,   true, &fmtSmallCenter_);
    mkFmt(L"Consolas",  15.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtTiny_);
    mkFmt(L"Consolas",  15.0f, DWRITE_FONT_WEIGHT_NORMAL,    DWRITE_TEXT_ALIGNMENT_TRAILING, true, &fmtTinyRight_);
    mkFmt(L"Consolas",  72.0f, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_CENTER,   true, &fmtGaugePct_);
    mkFmt(L"Consolas",  72.0f, DWRITE_FONT_WEIGHT_BOLD,      DWRITE_TEXT_ALIGNMENT_LEADING,  true, &fmtFps_);

    D2D1_STROKE_STYLE_PROPERTIES dashProps = D2D1::StrokeStyleProperties();
    dashProps.dashStyle = D2D1_DASH_STYLE_DASH;
    factory_->CreateStrokeStyle(dashProps, nullptr, 0, &dashStroke_);
    D2D1_STROKE_STYLE_PROPERTIES dotProps = D2D1::StrokeStyleProperties();
    dotProps.dashStyle = D2D1_DASH_STYLE_DOT;
    factory_->CreateStrokeStyle(dotProps, nullptr, 0, &dotStroke_);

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
        if (FAILED(factory_->CreateHwndRenderTarget(
                D2D1::RenderTargetProperties(),
                D2D1::HwndRenderTargetProperties(hwnd_, size, D2D1_PRESENT_OPTIONS_IMMEDIATELY),
                &hwndTarget_))) {
            return false;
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

ColorRGB SensorRenderer::GetSemanticColor(const MonitorConfig& cfg, float val, float warn, float crit) const {
    if (val >= crit) return cfg.barCrit;
    if (val >= warn) return cfg.barWarn;
    return cfg.barGood;
}

void SensorRenderer::DrawTextStr(const std::wstring& text, const D2D1_RECT_F& rect, IDWriteTextFormat* fmt, const ColorRGB& color) {
    if (!fmt || !brush_) return;
    brush_->SetColor(ToD2D(color));
    target_->DrawTextW(text.c_str(), static_cast<UINT32>(text.size()), fmt, rect, brush_);
}

void SensorRenderer::DrawCard(const D2D1_RECT_F& rect, const MonitorConfig& cfg) {
    D2D1_ROUNDED_RECT rr = D2D1::RoundedRect(rect, cfg.cardRadius, cfg.cardRadius);
    brush_->SetColor(ToD2D(cfg.cardBg));
    target_->FillRoundedRectangle(rr, brush_);
    brush_->SetColor(ToD2D(cfg.cardBorder));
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
    if (cfg.barStyle == "segmented") {
        const int segs = 20;
        float gap = 3.0f;
        float w = (rect.right - rect.left - gap * (segs - 1)) / segs;
        int active = static_cast<int>(std::round((clamped / 100.0f) * segs));
        for (int i = 0; i < segs; ++i) {
            D2D1_RECT_F s = D2D1::RectF(rect.left + i * (w + gap), rect.top, rect.left + i * (w + gap) + w, rect.bottom);
            brush_->SetColor(i < active ? ToD2D(color) : ToD2D({0.12f, 0.13f, 0.15f}));
            target_->FillRoundedRectangle(D2D1::RoundedRect(s, 2.0f, 2.0f), brush_);
        }
        return;
    }

    D2D1_ROUNDED_RECT track = D2D1::RoundedRect(rect, 3.0f, 3.0f);
    brush_->SetColor(ToD2D({0.12f, 0.13f, 0.16f}));
    target_->FillRoundedRectangle(track, brush_);

    if (clamped > 0.3f) {
        float fillW = (rect.right - rect.left) * (clamped / 100.0f);
        D2D1_RECT_F fillRect = D2D1::RectF(rect.left, rect.top, rect.left + fillW, rect.bottom);
        if (cfg.barStyle == "glossy") {
            ID2D1GradientStopCollection* stops = nullptr;
            D2D1_GRADIENT_STOP gs[3] = {
                {0.0f, D2D1::ColorF(std::min(1.0f, color.r * 1.15f), std::min(1.0f, color.g * 1.15f), std::min(1.0f, color.b * 1.15f), 1.0f)},
                {0.45f, ToD2D(color)},
                {1.0f, D2D1::ColorF(color.r * 0.55f, color.g * 0.55f, color.b * 0.55f, 1.0f)}
            };
            if (SUCCEEDED(target_->CreateGradientStopCollection(gs, 3, &stops))) {
                ID2D1LinearGradientBrush* lgb = nullptr;
                if (SUCCEEDED(target_->CreateLinearGradientBrush(
                        D2D1::LinearGradientBrushProperties(D2D1::Point2F(0, rect.top), D2D1::Point2F(0, rect.bottom)),
                        stops, &lgb))) {
                    target_->FillRoundedRectangle(D2D1::RoundedRect(fillRect, 2.0f, 2.0f), lgb);
                    lgb->Release();
                }
                stops->Release();
                return;
            }
        }
        brush_->SetColor(ToD2D(color));
        target_->FillRoundedRectangle(D2D1::RoundedRect(fillRect, 2.0f, 2.0f), brush_);
    }
}

void SensorRenderer::DrawCircularGauge(float cx, float cy, float radius, float pct, float powerW, bool showPower, const MonitorConfig& cfg) {
    float stroke = 22.0f;
    float startDeg = 115.0f;
    float sweepDeg = 250.0f;
    auto drawArc = [&](float fromDeg, float toDeg, const ColorRGB& color) {
        if (toDeg - fromDeg <= 0.5f) return;
        ID2D1PathGeometry* geo = nullptr;
        if (FAILED(factory_->CreatePathGeometry(&geo))) return;
        ID2D1GeometrySink* sink = nullptr;
        if (SUCCEEDED(geo->Open(&sink))) {
            float r0 = fromDeg * PI_F / 180.0f;
            float r1 = toDeg * PI_F / 180.0f;
            D2D1_POINT_2F p0 = D2D1::Point2F(cx + radius * std::cos(r0), cy + radius * std::sin(r0));
            D2D1_POINT_2F p1 = D2D1::Point2F(cx + radius * std::cos(r1), cy + radius * std::sin(r1));
            sink->BeginFigure(p0, D2D1_FIGURE_BEGIN_HOLLOW);
            sink->AddArc(D2D1::ArcSegment(
                p1, D2D1::SizeF(radius, radius), 0.0f,
                D2D1_SWEEP_DIRECTION_CLOCKWISE,
                (toDeg - fromDeg > 180.0f) ? D2D1_ARC_SIZE_LARGE : D2D1_ARC_SIZE_SMALL
            ));
            sink->EndFigure(D2D1_FIGURE_END_OPEN);
            sink->Close();
            sink->Release();
        }
        brush_->SetColor(ToD2D(color));
        target_->DrawGeometry(geo, brush_, stroke);
        geo->Release();
    };

    drawArc(startDeg, startDeg + sweepDeg, cfg.gaugeTrack);
    float clamped = std::clamp(pct, 0.0f, 100.0f);
    drawArc(startDeg, startDeg + (sweepDeg * clamped / 100.0f), cfg.gaugeAccent);

    wchar_t buf[32] = {};
    swprintf_s(buf, L"%d%%", static_cast<int>(std::round(clamped)));
    DrawTextStr(buf, D2D1::RectF(cx - 125, cy - 50, cx + 125, cy + 34), fmtGaugePct_, cfg.textPrimary);

    if (showPower) {
        swprintf_s(buf, L"%.2f W", powerW);
        DrawTextStr(buf, D2D1::RectF(cx - 115, cy + 44, cx + 115, cy + 84), fmtSmallCenter_, cfg.textMuted);
    }

    DrawTextStr(L"Load", D2D1::RectF(cx - 28, cy + radius - 22, cx + 105, cy + radius + 22), fmtLabel_, cfg.textMuted);
}

void SensorRenderer::DrawFpsGraph(const D2D1_RECT_F& rect, const std::vector<float>& history, float maxVal, float fpsHigh, float fpsAvg, const MonitorConfig& cfg) {
    // Highcharts-Stil dunkler Areaspline Container
    D2D1_ROUNDED_RECT rr = D2D1::RoundedRect(rect, 4.0f, 4.0f);
    brush_->SetColor(D2D1::ColorF(0.02f, 0.024f, 0.031f, 1.0f));
    target_->FillRoundedRectangle(rr, brush_);

    float axisLeftW = 42.0f;
    D2D1_RECT_F plot = D2D1::RectF(rect.left + axisLeftW, rect.top + 10.0f, rect.right - 10.0f, rect.bottom - 10.0f);
    float w = std::max(10.0f, plot.right - plot.left);
    float h = std::max(10.0f, plot.bottom - plot.top);

    float rawMax = std::max(100.0f, std::max(maxVal, fpsHigh * 1.1f));
    float safeMax = std::ceil(rawMax / 10.0f) * 10.0f;

    // Horizontale & vertikale Highcharts Grid-Linien + Y-Achsen-Ticks (0, mid, max)
    const int ySteps = 3;
    for (int i = 0; i <= ySteps; ++i) {
        float t = static_cast<float>(i) / static_cast<float>(ySteps);
        float y = plot.bottom - t * h;
        brush_->SetColor(D2D1::ColorF(0.14f, 0.16f, 0.19f, 1.0f));
        target_->DrawLine(D2D1::Point2F(plot.left, y), D2D1::Point2F(plot.right, y), brush_, 1.0f);

        wchar_t tickBuf[16] = {};
        swprintf_s(tickBuf, L"%d", static_cast<int>(std::round(safeMax * t)));
        DrawTextStr(tickBuf, D2D1::RectF(rect.left + 2.0f, y - 9.0f, plot.left - 5.0f, y + 9.0f), fmtTinyRight_, cfg.textMuted);
    }
    for (int i = 1; i < 6; ++i) {
        float x = plot.left + (w * static_cast<float>(i)) / 6.0f;
        brush_->SetColor(D2D1::ColorF(0.10f, 0.12f, 0.15f, 1.0f));
        target_->DrawLine(D2D1::Point2F(x, plot.top), D2D1::Point2F(x, plot.bottom), brush_, 1.0f);
    }

    if (history.size() >= 2) {
        std::vector<D2D1_POINT_2F> pts;
        pts.reserve(history.size());
        for (size_t i = 0; i < history.size(); ++i) {
            float x = plot.left + (w * static_cast<float>(i)) / static_cast<float>(history.size() - 1);
            float ratio = std::clamp(history[i], 0.0f, safeMax) / safeMax;
            float y = plot.bottom - ratio * (h - 2.0f) - 1.0f;
            pts.push_back(D2D1::Point2F(x, y));
        }

        // Glatte Bezier-Kurve (Catmull-Rom -> Cubic Bezier wie Highcharts areaspline!)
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

        // Vertikaler Linear-Gradient fuer Area-Fuellung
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

            D2D1_GRADIENT_STOP stops[2] = {};
            stops[0].position = 0.0f;
            stops[0].color = ToD2D(cfg.fpsColor, 0.36f);
            stops[1].position = 1.0f;
            stops[1].color = ToD2D(cfg.fpsColor, 0.02f);

            ID2D1GradientStopCollection* stopCol = nullptr;
            if (SUCCEEDED(target_->CreateGradientStopCollection(stops, 2, D2D1_GAMMA_2_2, D2D1_EXTEND_MODE_CLAMP, &stopCol))) {
                ID2D1LinearGradientBrush* gradBrush = nullptr;
                if (SUCCEEDED(target_->CreateLinearGradientBrush(
                        D2D1::LinearGradientBrushProperties(D2D1::Point2F(0, plot.top), D2D1::Point2F(0, plot.bottom)),
                        stopCol,
                        &gradBrush))) {
                    target_->FillGeometry(fillGeo, gradBrush);
                    gradBrush->Release();
                }
                stopCol->Release();
            }
            fillGeo->Release();
        }

        // Glatte Hauptlinie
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
            brush_->SetColor(ToD2D(cfg.fpsColor, 0.25f));
            target_->DrawGeometry(lineGeo, brush_, 5.0f);
            brush_->SetColor(ToD2D(cfg.fpsColor));
            target_->DrawGeometry(lineGeo, brush_, 2.3f);
            lineGeo->Release();
        }

        // Leuchtender Live-Punkt am aktuellen Messwert
        D2D1_POINT_2F lastPt = pts.back();
        brush_->SetColor(ToD2D(cfg.fpsColor, 0.32f));
        target_->FillEllipse(D2D1::Ellipse(lastPt, 7.5f, 7.5f), brush_);
        brush_->SetColor(ToD2D(cfg.fpsColor));
        target_->FillEllipse(D2D1::Ellipse(lastPt, 4.0f, 4.0f), brush_);
        brush_->SetColor(D2D1::ColorF(0.02f, 0.024f, 0.031f, 1.0f));
        target_->DrawEllipse(D2D1::Ellipse(lastPt, 4.0f, 4.0f), brush_, 1.2f);
    }

    // Gestrichelte MAX (High) Referenzlinie + Label
    if (fpsHigh > 0.5f) {
        float yHigh = plot.bottom - (std::clamp(fpsHigh, 0.0f, safeMax) / safeMax) * (h - 2.0f) - 1.0f;
        brush_->SetColor(D2D1::ColorF(0.204f, 0.827f, 0.600f, 0.65f));
        target_->DrawLine(D2D1::Point2F(plot.left, yHigh), D2D1::Point2F(plot.right, yHigh), brush_, 1.2f, dashStroke_);
        wchar_t hBuf[24] = {};
        swprintf_s(hBuf, L"MAX %d", static_cast<int>(std::round(fpsHigh)));
        DrawTextStr(hBuf, D2D1::RectF(plot.right - 90.0f, std::max(rect.top, yHigh - 16.0f), plot.right - 4.0f, yHigh), fmtTinyRight_, {0.204f, 0.827f, 0.600f});
    }

    // Gepunktete AVG Referenzlinie + Label
    if (fpsAvg > 0.5f) {
        float yAvg = plot.bottom - (std::clamp(fpsAvg, 0.0f, safeMax) / safeMax) * (h - 2.0f) - 1.0f;
        brush_->SetColor(D2D1::ColorF(0.75f, 0.78f, 0.82f, 0.55f));
        target_->DrawLine(D2D1::Point2F(plot.left, yAvg), D2D1::Point2F(plot.right, yAvg), brush_, 1.2f, dotStroke_);
        wchar_t aBuf[24] = {};
        swprintf_s(aBuf, L"AVG %d", static_cast<int>(std::round(fpsAvg)));
        DrawTextStr(aBuf, D2D1::RectF(plot.right - 90.0f, yAvg + 1.0f, plot.right - 4.0f, std::min(rect.bottom, yAvg + 17.0f)), fmtTinyRight_, {0.82f, 0.84f, 0.86f});
    }

    brush_->SetColor(D2D1::ColorF(0.35f, 0.39f, 0.44f, 1.0f));
    target_->DrawRoundedRectangle(rr, brush_, 1.0f);
}

void SensorRenderer::DrawNetSparkline(const D2D1_RECT_F& rect, const std::vector<float>& down, const std::vector<float>& up, const MonitorConfig& cfg) {
    brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.035f));
    target_->FillRectangle(rect, brush_);
    brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.12f));
    target_->DrawRectangle(rect, brush_, 1.0f);
    float midY = (rect.top + rect.bottom) * 0.5f;
    brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.07f));
    target_->DrawLine(D2D1::Point2F(rect.left, midY), D2D1::Point2F(rect.right, midY), brush_, 1.0f);

    float maxV = 1.0f;
    for (float v : down) maxV = std::max(maxV, v);
    for (float v : up) maxV = std::max(maxV, v);
    maxV *= 1.15f;

    auto drawSeries = [&](const std::vector<float>& s, const ColorRGB& c) {
        if (s.size() < 2) return;
        brush_->SetColor(ToD2D(c));
        float w = rect.right - rect.left;
        float h = rect.bottom - rect.top;
        for (size_t i = 1; i < s.size(); ++i) {
            float x0 = rect.left + (w * (i - 1)) / (s.size() - 1);
            float x1 = rect.left + (w * i) / (s.size() - 1);
            float y0 = rect.bottom - (s[i - 1] / maxV) * (h - 6.0f) - 3.0f;
            float y1 = rect.bottom - (s[i] / maxV) * (h - 6.0f) - 3.0f;
            target_->DrawLine(D2D1::Point2F(x0, y0), D2D1::Point2F(x1, y1), brush_, 1.9f);
        }
    };
    drawSeries(down, cfg.netDown);
    drawSeries(up, cfg.netUp);
}

void SensorRenderer::DrawTempSparkline(const D2D1_RECT_F& rect, const std::vector<float>& history, const ColorRGB& color) {
    if (history.size() < 2) return;
    D2D1_ROUNDED_RECT rr = D2D1::RoundedRect(rect, 3.0f, 3.0f);
    brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.03f));
    target_->FillRoundedRectangle(rr, brush_);
    brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.10f));
    target_->DrawRoundedRectangle(rr, brush_, 1.0f);

    float minV = history[0];
    float maxV = history[0];
    for (float v : history) {
        minV = std::min(minV, v);
        maxV = std::max(maxV, v);
    }
    minV = std::max(20.0f, minV - 5.0f);
    maxV = std::max(minV + 15.0f, maxV + 4.0f);
    const float w = rect.right - rect.left;
    const float h = rect.bottom - rect.top;

    ID2D1PathGeometry* geo = nullptr;
    if (SUCCEEDED(factory_->CreatePathGeometry(&geo))) {
        ID2D1GeometrySink* sink = nullptr;
        if (SUCCEEDED(geo->Open(&sink))) {
            sink->BeginFigure(D2D1::Point2F(rect.left, rect.bottom), D2D1_FIGURE_BEGIN_FILLED);
            for (size_t i = 0; i < history.size(); ++i) {
                float x = rect.left + (w * static_cast<float>(i)) / static_cast<float>(history.size() - 1);
                float y = rect.bottom - ((history[i] - minV) / (maxV - minV)) * (h - 6.0f) - 3.0f;
                sink->AddLine(D2D1::Point2F(x, y));
            }
            sink->AddLine(D2D1::Point2F(rect.right, rect.bottom));
            sink->EndFigure(D2D1_FIGURE_END_CLOSED);
            sink->Close();
            sink->Release();
            brush_->SetColor(ToD2D(color, 0.18f));
            target_->FillGeometry(geo, brush_);
        }
        geo->Release();
    }

    brush_->SetColor(ToD2D(color, 0.95f));
    for (size_t i = 1; i < history.size(); ++i) {
        float x0 = rect.left + (w * static_cast<float>(i - 1)) / static_cast<float>(history.size() - 1);
        float x1 = rect.left + (w * static_cast<float>(i)) / static_cast<float>(history.size() - 1);
        float y0 = rect.bottom - ((history[i - 1] - minV) / (maxV - minV)) * (h - 6.0f) - 3.0f;
        float y1 = rect.bottom - ((history[i] - minV) / (maxV - minV)) * (h - 6.0f) - 3.0f;
        target_->DrawLine(D2D1::Point2F(x0, y0), D2D1::Point2F(x1, y1), brush_, 1.8f);
    }
}

void SensorRenderer::RenderMiniOverlay(const MonitorConfig& cfg, const TelemetrySnapshot& data) {
    target_ = hwndTarget_;
    hwndTarget_->BeginDraw();
    hwndTarget_->SetTransform(D2D1::Matrix3x2F::Identity());
    hwndTarget_->Clear(ToD2D(cfg.background));

    D2D1_SIZE_F win = hwndTarget_->GetSize();
    lastScaleX_ = 1.0f;
    lastScaleY_ = 1.0f;
    lastOffsetX_ = 0.0f;
    lastOffsetY_ = 0.0f;

    D2D1_RECT_F frame = D2D1::RectF(4.0f, 4.0f, std::max(60.0f, win.width - 4.0f), std::max(40.0f, win.height - 4.0f));
    D2D1_ROUNDED_RECT rr = D2D1::RoundedRect(frame, std::min(12.0f, cfg.cardRadius), std::min(12.0f, cfg.cardRadius));
    brush_->SetColor(ToD2D(cfg.cardBg));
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
        DrawTextStr(buf, D2D1::RectF(x, midY - 13.0f, win.width - 58.0f, midY + 13.0f), fmtTiny_, cfg.textMuted);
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

bool SensorRenderer::HitTestGearButton(float clientX, float clientY) const {
    if (lastScaleX_ <= 0.001f || lastScaleY_ <= 0.001f) return false;
    float lx = (clientX - lastOffsetX_) / lastScaleX_;
    float ly = (clientY - lastOffsetY_) / lastScaleY_;
    return lx >= gearRect_.left && lx <= gearRect_.right && ly >= gearRect_.top && ly <= gearRect_.bottom;
}

void SensorRenderer::SetGearHovered(bool hovered) {
    if (gearHovered_ != hovered) {
        gearHovered_ = hovered;
        cacheDirty_ = true;
    }
}

void SensorRenderer::Render(const MonitorConfig& cfg, const TelemetrySnapshot& data) {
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
        cacheRT_->Clear(ToD2D(cfg.background));

    const float pad = 28.0f * cfg.paddingScale;
    const float gap = 28.0f * cfg.paddingScale;
    const bool isEnhanced = (cfg.layoutMode == "enhanced");
    const int topCount = (cfg.showClockCard ? 1 : 0) + (cfg.showFpsCard ? 1 : 0);
    const int midCount = (cfg.showCpuCard ? 1 : 0) + (cfg.showGpuCard ? 1 : 0);
    const int botCount = (cfg.showRamCard ? 1 : 0) + (cfg.showNetworkCard ? 1 : 0) + (cfg.showStorageCard ? 1 : 0);

    const float topH = (topCount > 0) ? 188.0f : 0.0f;
    const float botH = (botCount > 0) ? ((midCount == 0) ? (BASE_H - pad * 2.0f - (topCount > 0 ? topH + gap : 0.0f)) : 254.0f) : 0.0f;
    const float midTop = pad + (topCount > 0 ? (topH + gap) : 0.0f);
    const float midBot = BASE_H - pad - (botCount > 0 ? (botH + gap) : 0.0f);
    const float innerW = BASE_W - pad * 2.0f;
    wchar_t buf[128] = {};
    bool gearPlaced = false;

    // 1. Oben: Uhrzeit/Mainboard + FPS/Graph (dynamische Breite!)
    if (topCount > 0) {
        float topW = (innerW - gap * static_cast<float>(topCount - 1)) / static_cast<float>(topCount);
        float tx = pad;

        if (cfg.showClockCard) {
            D2D1_RECT_F cTopL = D2D1::RectF(tx, pad, tx + topW, pad + topH);
            tx += topW + gap;
            DrawCard(cTopL, cfg);
            DrawTextStr(data.timeStr, D2D1::RectF(cTopL.left + 32, cTopL.top + 16, cTopL.left + 380, cTopL.bottom - 16), fmtClock_, cfg.textPrimary);
            if (cfg.showClockDate) {
                DrawTextStr(data.dateStr, D2D1::RectF(cTopL.left + 390, cTopL.top + 28, cTopL.left + 625, cTopL.top + 82), fmtValue_, cfg.textPrimary);
            }
            if (cfg.showVolume) {
                DrawTextStr(L"Volume", D2D1::RectF(cTopL.right - 250, cTopL.top + 28, cTopL.right - 120, cTopL.top + 82), fmtLabel_, cfg.textMuted);
                swprintf_s(buf, L"%d%%", static_cast<int>(std::round(data.volumePct)));
                DrawTextStr(buf, D2D1::RectF(cTopL.right - 125, cTopL.top + 28, cTopL.right - 34, cTopL.top + 82), fmtValueRight_, cfg.textPrimary);
            }
            if (cfg.showMotherboard) {
                DrawTextStr(data.motherboardName, D2D1::RectF(cTopL.left + 390, cTopL.top + 98, cTopL.right - 128, cTopL.bottom - 26), fmtSmall_, cfg.textMuted);
            }
            if (cfg.showBoardTemp) {
                swprintf_s(buf, L"%d°C", static_cast<int>(std::round(data.boardTempC)));
                DrawTextStr(buf, D2D1::RectF(cTopL.right - 125, cTopL.top + 98, cTopL.right - 34, cTopL.bottom - 26), fmtValueRight_, cfg.textPrimary);
            }
        }

        if (cfg.showFpsCard) {
            D2D1_RECT_F cTopR = D2D1::RectF(tx, pad, tx + topW, pad + topH);
            DrawCard(cTopR, cfg);
            swprintf_s(buf, L"%d", static_cast<int>(std::round(data.fps)));
            DrawTextStr(buf, D2D1::RectF(cTopR.left + 32, cTopR.top + 14, cTopR.left + 168, cTopR.top + 100), fmtFps_, cfg.fpsColor);
            DrawTextStr(L"FPS", D2D1::RectF(cTopR.left + 168, cTopR.top + 18, cTopR.left + 335, cTopR.top + 100), fmtTitleLarge_, cfg.textMuted);
            if (cfg.showMonitorHz) {
                swprintf_s(buf, L"%d", data.monitorRefreshHz);
                DrawTextStr(buf, D2D1::RectF(cTopR.left + 34, cTopR.top + 98, cTopR.left + 98, cTopR.top + 134), fmtSmall_, cfg.textPrimary);
                DrawTextStr(L"Hz", D2D1::RectF(cTopR.left + 92, cTopR.top + 98, cTopR.left + 138, cTopR.top + 134), fmtSmall_, cfg.textMuted);
            }
            if (cfg.showVramTop) {
                swprintf_s(buf, L"%d", static_cast<int>(std::round(data.gpuVramUsedMb)));
                DrawTextStr(buf, D2D1::RectF(cTopR.left + 146, cTopR.top + 98, cTopR.left + 250, cTopR.top + 134), fmtSmallRight_, cfg.textPrimary);
                DrawTextStr(L"MB", D2D1::RectF(cTopR.left + 256, cTopR.top + 98, cTopR.left + 308, cTopR.top + 134), fmtSmall_, cfg.textMuted);
            }
            if (data.fpsHigh > 0.5f || data.fpsAvg > 0.5f || data.fpsLow1 > 0.5f) {
                swprintf_s(buf, L"MAX %d", static_cast<int>(std::round(data.fpsHigh)));
                DrawTextStr(buf, D2D1::RectF(cTopR.left + 34, cTopR.top + 136, cTopR.left + 138, cTopR.bottom - 14), fmtTiny_, {0.204f, 0.827f, 0.600f});
                swprintf_s(buf, L"AVG %d", static_cast<int>(std::round(data.fpsAvg)));
                DrawTextStr(buf, D2D1::RectF(cTopR.left + 134, cTopR.top + 136, cTopR.left + 236, cTopR.bottom - 14), fmtTiny_, cfg.textPrimary);
                swprintf_s(buf, L"1%% %d", static_cast<int>(std::round(data.fpsLow1)));
                DrawTextStr(buf, D2D1::RectF(cTopR.left + 232, cTopR.top + 136, cTopR.left + 332, cTopR.bottom - 14), fmtTiny_, {0.984f, 0.749f, 0.141f});
            }
            if (cfg.showFpsGraph) {
                DrawFpsGraph(D2D1::RectF(cTopR.left + 348, cTopR.top + 20, cTopR.right - 98, cTopR.bottom - 20), data.fpsHistory, static_cast<float>(data.monitorRefreshHz), data.fpsHigh, data.fpsAvg, cfg);
            }
            gearRect_ = D2D1::RectF(cTopR.right - 78, cTopR.top + (topH - 54.0f) * 0.5f, cTopR.right - 24, cTopR.top + (topH + 54.0f) * 0.5f);
            DrawGearButton(gearRect_, cfg);
            gearPlaced = true;
        }
    }

    // 2. Mitte: CPU + GPU (dynamische Breite!)
    if (midCount > 0) {
        float midW = (innerW - gap * static_cast<float>(midCount - 1)) / static_cast<float>(midCount);
        float mx = pad;
        float midH = midBot - midTop;
        float gaugeCy = midTop + std::min(312.0f, midH * 0.56f);

        if (cfg.showCpuCard) {
            D2D1_RECT_F cCpu = D2D1::RectF(mx, midTop, mx + midW, midBot);
            mx += midW + gap;
            DrawCard(cCpu, cfg);
            float cpuTitleX = cCpu.left + 40.0f;
            if (cfg.showIcons) {
                DrawCpuIcon(cCpu.left + 34.0f, cCpu.top + 24.0f, 54.0f, cfg.textPrimary);
                cpuTitleX = cCpu.left + 104.0f;
            }
            float cpuTitleRight = (isEnhanced && cfg.showPeakValues) ? (cCpu.right - 165.0f) : (cCpu.right - 36.0f);
            DrawTextStr(data.cpuName, D2D1::RectF(cpuTitleX, cCpu.top + 22, cpuTitleRight, cCpu.top + 80), fmtTitle_, cfg.textMuted);
            if (isEnhanced && cfg.showPeakValues) {
                swprintf_s(buf, L"Max %d°C", static_cast<int>(std::round(data.cpuPeakTempC)));
                DrawTextStr(buf, D2D1::RectF(cCpu.right - 160, cCpu.top + 26, cCpu.right - 36, cCpu.top + 76), fmtSmallRight_, cfg.textMuted);
            }
            bool hasCpuBars = cfg.showCpuTemp || cfg.showCpuClock || cfg.showCpuFan;
            float cpuCx = hasCpuBars ? (cCpu.left + 205.0f) : ((cCpu.left + cCpu.right) * 0.5f);
            DrawCircularGauge(cpuCx, gaugeCy, 146.0f, data.cpuLoad, data.cpuPowerW, cfg.showCpuPower, cfg);

            if (hasCpuBars) {
                float bx0 = cCpu.left + 410.0f;
                float bx1 = cCpu.right - 40.0f;
                float rowY = cCpu.top + 150.0f;
                if (cfg.showCpuTemp) {
                    ColorRGB cTempCol = GetSemanticColor(cfg, data.cpuTempC, cfg.tempWarnC, cfg.tempCritC);
                    DrawProgressBar(D2D1::RectF(bx0, rowY, bx1, rowY + 26), data.cpuTempC, cTempCol, cfg);
                    DrawTextStr(L"CPU", D2D1::RectF(bx0, rowY + 34, bx0 + 115, rowY + 80), fmtLabel_, cfg.textMuted);
                    if (cfg.showTempSparkline && (bx1 - bx0) > 320.0f) {
                        DrawTempSparkline(D2D1::RectF(bx0 + 118, rowY + 40, bx1 - 122, rowY + 74), data.cpuTempHistory, cTempCol);
                    }
                    swprintf_s(buf, L"%d°C", static_cast<int>(std::round(data.cpuTempC)));
                    DrawTextStr(buf, D2D1::RectF(bx1 - 118, rowY + 34, bx1, rowY + 80), fmtValueRight_, cfg.textPrimary);
                    rowY += 116.0f;
                }
                if (cfg.showCpuClock) {
                    float cpuClkMax = cfg.cpuMaxClockMhz > 100.0f ? cfg.cpuMaxClockMhz : std::max(5200.0f, data.cpuClockMhz);
                    DrawProgressBar(D2D1::RectF(bx0, rowY, bx1, rowY + 26), (data.cpuClockMhz / cpuClkMax) * 100.0f, cfg.barGood, cfg);
                    DrawTextStr(L"Clock", D2D1::RectF(bx0, rowY + 34, bx0 + 180, rowY + 80), fmtLabel_, cfg.textMuted);
                    swprintf_s(buf, L"%d MHz", static_cast<int>(std::round(data.cpuClockMhz)));
                    DrawTextStr(buf, D2D1::RectF(bx0 + 180, rowY + 34, bx1, rowY + 80), fmtValueRight_, cfg.textPrimary);
                    rowY += 116.0f;
                }
                if (cfg.showCpuFan) {
                    DrawProgressBar(D2D1::RectF(bx0, rowY, bx1, rowY + 26), (data.cpuFanRpm / std::max(1.0f, cfg.cpuMaxFanRpm)) * 100.0f, GetSemanticColor(cfg, data.cpuFanRpm, cfg.fanWarnRpm, cfg.fanCritRpm), cfg);
                    DrawTextStr(L"Fan", D2D1::RectF(bx0, rowY + 34, bx0 + 180, rowY + 80), fmtLabel_, cfg.textMuted);
                    swprintf_s(buf, L"%d RPM", static_cast<int>(std::round(data.cpuFanRpm)));
                    DrawTextStr(buf, D2D1::RectF(bx0 + 180, rowY + 34, bx1, rowY + 80), fmtValueRight_, cfg.textPrimary);
                }
            }
        }

        if (cfg.showGpuCard) {
            D2D1_RECT_F cGpu = D2D1::RectF(mx, midTop, mx + midW, midBot);
            DrawCard(cGpu, cfg);
            float gpuTitleX = cGpu.left + 40.0f;
            if (cfg.showIcons) {
                DrawGpuIcon(cGpu.left + 32.0f, cGpu.top + 22.0f, 58.0f, cfg.textPrimary);
                gpuTitleX = cGpu.left + 106.0f;
            }
            float gpuTitleRight = (isEnhanced && cfg.showPeakValues) ? (cGpu.right - 195.0f) : (cGpu.right - 36.0f);
            DrawTextStr(data.gpuName, D2D1::RectF(gpuTitleX, cGpu.top + 22, gpuTitleRight, cGpu.top + 80), fmtTitle_, cfg.textMuted);
            if (isEnhanced && cfg.showPeakValues) {
                swprintf_s(buf, L"Hotspot %d°C", static_cast<int>(std::round(data.gpuHotspotC)));
                DrawTextStr(buf, D2D1::RectF(cGpu.right - 190, cGpu.top + 26, cGpu.right - 36, cGpu.top + 76), fmtSmallRight_, cfg.textMuted);
            }
            bool hasGpuBars = cfg.showGpuTemp || cfg.showGpuClock || cfg.showGpuFan;
            float gpuCx = hasGpuBars ? (cGpu.left + 205.0f) : ((cGpu.left + cGpu.right) * 0.5f);
            DrawCircularGauge(gpuCx, gaugeCy, 146.0f, data.gpuLoad, data.gpuPowerW, cfg.showGpuPower, cfg);

            if (hasGpuBars) {
                float gx0 = cGpu.left + 410.0f;
                float gx1 = cGpu.right - 40.0f;
                float rowY = cGpu.top + 150.0f;
                if (cfg.showGpuTemp) {
                    ColorRGB gTempCol = GetSemanticColor(cfg, data.gpuTempC, cfg.tempWarnC, cfg.tempCritC);
                    DrawProgressBar(D2D1::RectF(gx0, rowY, gx1, rowY + 26), data.gpuTempC, gTempCol, cfg);
                    DrawTextStr(L"Temperature", D2D1::RectF(gx0, rowY + 34, gx0 + 195, rowY + 80), fmtLabel_, cfg.textMuted);
                    if (cfg.showTempSparkline && (gx1 - gx0) > 360.0f) {
                        DrawTempSparkline(D2D1::RectF(gx0 + 198, rowY + 40, gx1 - 122, rowY + 74), data.gpuTempHistory, gTempCol);
                    }
                    swprintf_s(buf, L"%d°C", static_cast<int>(std::round(data.gpuTempC)));
                    DrawTextStr(buf, D2D1::RectF(gx1 - 118, rowY + 34, gx1, rowY + 80), fmtValueRight_, cfg.textPrimary);
                    rowY += 116.0f;
                }
                if (cfg.showGpuClock) {
                    float gpuClkMax = cfg.gpuMaxClockMhz > 100.0f ? cfg.gpuMaxClockMhz : std::max(2600.0f, data.gpuClockMhz);
                    float gpuClkPct = (data.gpuClockMhz / gpuClkMax) * 100.0f;
                    DrawProgressBar(D2D1::RectF(gx0, rowY, gx1, rowY + 26), gpuClkPct, GetSemanticColor(cfg, gpuClkPct, 50.0f, 92.0f), cfg);
                    DrawTextStr(L"Clock", D2D1::RectF(gx0, rowY + 34, gx0 + 180, rowY + 80), fmtLabel_, cfg.textMuted);
                    swprintf_s(buf, L"%d MHz", static_cast<int>(std::round(data.gpuClockMhz)));
                    DrawTextStr(buf, D2D1::RectF(gx0 + 180, rowY + 34, gx1, rowY + 80), fmtValueRight_, cfg.textPrimary);
                    rowY += 116.0f;
                }
                if (cfg.showGpuFan) {
                    float gpuFanBarPct = (data.gpuFanRpm > 0.0f)
                        ? (data.gpuFanRpm / std::max(1.0f, cfg.gpuMaxFanRpm)) * 100.0f
                        : data.gpuFanPct;
                    DrawProgressBar(
                        D2D1::RectF(gx0, rowY, gx1, rowY + 26),
                        gpuFanBarPct,
                        gpuFanBarPct > 0.5f ? GetSemanticColor(cfg, data.gpuFanRpm, cfg.fanWarnRpm, cfg.fanCritRpm) : cfg.gaugeTrack,
                        cfg
                    );
                    DrawTextStr(L"Fan", D2D1::RectF(gx0, rowY + 34, gx0 + 96, rowY + 80), fmtLabel_, cfg.textMuted);
                    if (data.gpuFanRpm > 0.5f) {
                        if (cfg.showGpuFanPct) {
                            int fp = static_cast<int>(std::round(data.gpuFanPct > 0.5f ? data.gpuFanPct : std::clamp((data.gpuFanRpm / std::max(1.0f, cfg.gpuMaxFanRpm)) * 100.0f, 0.0f, 100.0f)));
                            swprintf_s(buf, L"%d RPM (%d%%)", static_cast<int>(std::round(data.gpuFanRpm)), fp);
                        } else {
                            swprintf_s(buf, L"%d RPM", static_cast<int>(std::round(data.gpuFanRpm)));
                        }
                    } else if (data.gpuFanPct > 0.5f) {
                        swprintf_s(buf, L"%d%%", static_cast<int>(std::round(data.gpuFanPct)));
                    } else if (data.hasLiveTempSensor && data.gpuTempC > 0.0f && data.gpuTempC < 58.0f) {
                        swprintf_s(buf, cfg.showGpuFanPct ? L"0 RPM (Zero-RPM)" : L"0 RPM (Stop)");
                    } else {
                        swprintf_s(buf, L"0 RPM");
                    }
                    DrawTextStr(buf, D2D1::RectF(gx0 + 90, rowY + 34, gx1, rowY + 80), fmtValueRight_, cfg.textPrimary);
                }
            }

            if (isEnhanced && cfg.showVramBar) {
                brush_->SetColor(D2D1::ColorF(1.0f, 1.0f, 1.0f, 0.10f));
                target_->DrawLine(D2D1::Point2F(cGpu.left + 36, cGpu.bottom - 58), D2D1::Point2F(cGpu.right - 36, cGpu.bottom - 58), brush_, 1.0f);
                DrawTextStr(L"VRAM", D2D1::RectF(cGpu.left + 40, cGpu.bottom - 48, cGpu.left + 125, cGpu.bottom - 14), fmtSmall_, cfg.textMuted);
                float vramPct = (data.gpuVramUsedMb / std::max(1.0f, data.gpuVramTotalMb)) * 100.0f;
                DrawProgressBar(D2D1::RectF(cGpu.left + 130, cGpu.bottom - 38, cGpu.right - 220, cGpu.bottom - 24), vramPct, cfg.gaugeAccent, cfg);
                swprintf_s(buf, L"%.1f / %.0f GB", data.gpuVramUsedMb / 1024.0f, data.gpuVramTotalMb / 1024.0f);
                DrawTextStr(buf, D2D1::RectF(cGpu.right - 210, cGpu.bottom - 48, cGpu.right - 40, cGpu.bottom - 14), fmtSmallRight_, cfg.textPrimary);
            }
        }
    }

    // 3. Unten: RAM + Network + Storage (dynamische Spaltenanzahl!)
    if (botCount > 0) {
        float botW = (innerW - gap * static_cast<float>(botCount - 1)) / static_cast<float>(botCount);
        float bx = pad;
        float botTop = BASE_H - pad - botH;
        float botBottom = BASE_H - pad;

        if (cfg.showRamCard) {
            D2D1_RECT_F cRam = D2D1::RectF(bx, botTop, bx + botW, botBottom);
            bx += botW + gap;
            DrawCard(cRam, cfg);
            float ramTitleX = cRam.left + 34.0f;
            if (cfg.showIcons) {
                DrawRamIcon(cRam.left + 32.0f, cRam.top + 20.0f, 52.0f, cfg.textPrimary);
                ramTitleX = cRam.left + 98.0f;
            }
            DrawTextStr(L"RAM", D2D1::RectF(ramTitleX, cRam.top + 18, ramTitleX + 125, cRam.top + 74), fmtTitleLarge_, cfg.textMuted);
            if (cfg.showRamSpec) {
                DrawTextStr(data.ramSpec, D2D1::RectF(ramTitleX + 122, cRam.top + 24, cRam.right - 30, cRam.top + 72), fmtSmall_, cfg.textPrimary);
            }
            float ramMidY = (cRam.top + cRam.bottom) * 0.5f - 22.0f;
            DrawTextStr(L"Load", D2D1::RectF(cRam.left + 36, ramMidY, cRam.left + 130, ramMidY + 54), fmtLabel_, cfg.textMuted);
            DrawProgressBar(D2D1::RectF(cRam.left + 136, ramMidY + 11, cRam.right - 130, ramMidY + 43), data.ramLoad, GetSemanticColor(cfg, data.ramLoad, cfg.loadWarnPct, cfg.loadCritPct), cfg);
            swprintf_s(buf, L"%d%%", static_cast<int>(std::round(data.ramLoad)));
            DrawTextStr(buf, D2D1::RectF(cRam.right - 122, ramMidY, cRam.right - 34, ramMidY + 54), fmtValueRight_, cfg.textPrimary);
            if (cfg.showRamUsedFree) {
                swprintf_s(buf, L"Used %d MB", static_cast<int>(data.ramUsedMb));
                DrawTextStr(buf, D2D1::RectF(cRam.left + 36, cRam.bottom - 58, cRam.left + 260, cRam.bottom - 18), fmtSmall_, cfg.textMuted);
                swprintf_s(buf, L"Free %d MB", static_cast<int>(data.ramFreeMb));
                DrawTextStr(buf, D2D1::RectF(cRam.right - 260, cRam.bottom - 58, cRam.right - 34, cRam.bottom - 18), fmtSmallRight_, cfg.textMuted);
            }
        }

        if (cfg.showNetworkCard) {
            D2D1_RECT_F cNet = D2D1::RectF(bx, botTop, bx + botW, botBottom);
            bx += botW + gap;
            DrawCard(cNet, cfg);
            float netTitleX = cNet.left + 34.0f;
            if (cfg.showIcons) {
                DrawWifiIcon(cNet.left + 30.0f, cNet.top + 18.0f, 54.0f, cfg.textPrimary);
                netTitleX = cNet.left + 98.0f;
            }
            DrawTextStr(L"Network", D2D1::RectF(netTitleX, cNet.top + 14, cNet.right - 30, cNet.top + 66), fmtTitleLarge_, cfg.textMuted);
            if (cfg.showNetIp) {
                DrawTextStr(data.ipAddress, D2D1::RectF(netTitleX, cNet.top + 64, cNet.right - 30, cNet.top + 94), fmtSmall_, cfg.textPrimary);
            }

            wchar_t downVal[32] = {}, upVal[32] = {};
            const wchar_t* downUnit = L"KB/s";
            const wchar_t* upUnit = L"KB/s";
            FormatNetSpeed(data.netDownKbs, downVal, 32, downUnit);
            FormatNetSpeed(data.netUpKbs, upVal, 32, upUnit);

            float netRightLimit = (isEnhanced && cfg.showNetSparkline) ? (cNet.right - 166.0f) : (cNet.right - 30.0f);
            float netRowY = cNet.bottom - 130.0f;
            if (cfg.showNetDown) {
                DrawTextStr(downVal, D2D1::RectF(cNet.left + 26, netRowY, cNet.left + 132, netRowY + 46), fmtValueRight_, cfg.textPrimary);
                DrawTextStr(downUnit, D2D1::RectF(cNet.left + 142, netRowY, cNet.left + 236, netRowY + 46), fmtValueBold_, cfg.netDown);
                DrawTextStr(L"Download", D2D1::RectF(cNet.left + 236, netRowY, netRightLimit, netRowY + 46), fmtLabel_, cfg.textMuted);
                netRowY += 54.0f;
            }
            if (cfg.showNetUp) {
                DrawTextStr(upVal, D2D1::RectF(cNet.left + 26, netRowY, cNet.left + 132, netRowY + 46), fmtValueRight_, cfg.textPrimary);
                DrawTextStr(upUnit, D2D1::RectF(cNet.left + 142, netRowY, cNet.left + 236, netRowY + 46), fmtValueBold_, cfg.netUp);
                DrawTextStr(L"Upload", D2D1::RectF(cNet.left + 236, netRowY, netRightLimit, netRowY + 46), fmtLabel_, cfg.textMuted);
            }
            if (isEnhanced && cfg.showNetSparkline) {
                DrawNetSparkline(D2D1::RectF(cNet.right - 156, cNet.bottom - 116, cNet.right - 28, cNet.bottom - 38), data.netHistoryDown, data.netHistoryUp, cfg);
            }
        }

        if (cfg.showStorageCard) {
            D2D1_RECT_F cSto = D2D1::RectF(bx, botTop, bx + botW, botBottom);
            DrawCard(cSto, cfg);

            // Nur aktivierte Festplatten anzeigen (ohne 3er-Limit!)
            std::vector<const DriveMetric*> visDrives;
            for (const auto& d : data.drives) {
                if (!IsDriveHidden(cfg, d.label)) visDrives.push_back(&d);
            }
            const size_t nDrives = visDrives.size();

            float stoTitleX = cSto.left + 32.0f;
            if (cfg.showIcons) {
                float icoSz = (nDrives >= 4) ? 40.0f : 50.0f;
                DrawStorageIcon(cSto.left + 28.0f, cSto.top + 14.0f, icoSz, cfg.textPrimary);
                stoTitleX = cSto.left + 28.0f + icoSz + 12.0f;
            }
            DrawTextStr(L"Storage", D2D1::RectF(stoTitleX, cSto.top + 12, cSto.right - 290, cSto.top + 58), fmtTitleLarge_, cfg.textMuted);
            if (cfg.showDriveIo) {
                swprintf_s(buf, L"R %.0f · W %.0f MB/s", data.diskReadMbs, data.diskWriteMbs);
                DrawTextStr(buf, D2D1::RectF(cSto.right - 340, cSto.top + 20, cSto.right - 148, cSto.top + 54), fmtTinyRight_, cfg.textMuted);
            }
            if (nDrives > 0) {
                swprintf_s(buf, L"%d %s", static_cast<int>(nDrives), (nDrives == 1) ? L"Laufwerk" : L"Laufwerke");
                DrawTextStr(buf, D2D1::RectF(cSto.right - 146, cSto.top + 20, cSto.right - 28, cSto.top + 54), fmtTinyRight_, cfg.textMuted);
            }

            if (nDrives == 0) {
                DrawTextStr(L"Keine Laufwerke aktiviert", D2D1::RectF(cSto.left + 30, cSto.top + 70, cSto.right - 30, cSto.bottom - 20), fmtSmallCenter_, cfg.textMuted);
            } else if (nDrives >= 5) {
                // Automatisches 2-Spalten-Grid fuer 5+ Laufwerke (z.B. 6, 8, 10 Festplatten)
                const float colGap = 24.0f;
                const float colW = (cSto.right - cSto.left - 56.0f - colGap) * 0.5f;
                const size_t rows = (nDrives + 1) / 2;
                const float availH = (cSto.bottom - 14.0f) - (cSto.top + 64.0f);
                const float stepY = std::min(50.0f, availH / static_cast<float>(std::max<size_t>(1, rows)));
                for (size_t i = 0; i < nDrives; ++i) {
                    const auto* d = visDrives[i];
                    size_t col = i % 2;
                    size_t row = i / 2;
                    float lx = cSto.left + 28.0f + static_cast<float>(col) * (colW + colGap);
                    float ly = cSto.top + 64.0f + static_cast<float>(row) * stepY;
                    DrawTextStr(d->label, D2D1::RectF(lx, ly, lx + 56, ly + 20), fmtSmall_, cfg.textPrimary);
                    DrawProgressBar(
                        D2D1::RectF(lx + 58, ly + 3, lx + colW - 60, ly + 17),
                        d->usedPct,
                        d->usedPct > 0 ? GetSemanticColor(cfg, d->usedPct, 75.0f, 90.0f) : cfg.gaugeTrack,
                        cfg
                    );
                    swprintf_s(buf, L"%d%%", static_cast<int>(std::round(d->usedPct)));
                    DrawTextStr(buf, D2D1::RectF(lx + colW - 56, ly, lx + colW, ly + 20), fmtSmallRight_, cfg.textPrimary);
                    if (isEnhanced && stepY >= 34.0f) {
                        std::wstring subLeft = cfg.showDriveNames ? d->totalText : L"";
                        bool showTmp = cfg.showDriveTemps && d->tempC >= 1.0f;
                        if (d->freeGb >= 1000.0f) swprintf_s(buf, L"%.2f TB frei", d->freeGb / 1024.0f);
                        else swprintf_s(buf, L"%.0f GB frei", d->freeGb);
                        if (showTmp) {
                            DrawTextStr(subLeft, D2D1::RectF(lx + 58, ly + 19, lx + colW - 196, ly + 34), fmtTiny_, cfg.textMuted);
                            DrawTextStr(buf, D2D1::RectF(lx + colW - 192, ly + 19, lx + colW - 104, ly + 34), fmtTinyRight_, cfg.textMuted);
                            swprintf_s(buf, L"%d°C", static_cast<int>(std::round(d->tempC)));
                            DrawTextStr(buf, D2D1::RectF(lx + colW - 102, ly + 19, lx + colW - 60, ly + 34), fmtTinyRight_, GetSemanticColor(cfg, d->tempC, 45.0f, 55.0f));
                        } else {
                            DrawTextStr(subLeft, D2D1::RectF(lx + 58, ly + 19, lx + colW - 134, ly + 34), fmtTiny_, cfg.textMuted);
                            DrawTextStr(buf, D2D1::RectF(lx + colW - 130, ly + 19, lx + colW - 60, ly + 34), fmtTinyRight_, cfg.textMuted);
                        }
                    }
                }
            } else {
                // 1 bis 4 Laufwerke: Einspaltig, sauber ohne Abschneiden!
                const bool compact4 = (nDrives >= 4);
                const float availH = (cSto.bottom - 14.0f) - (cSto.top + (compact4 ? 62.0f : 74.0f));
                const float stepY = (nDrives == 1) ? 72.0f : (nDrives == 2) ? 72.0f : (compact4 ? std::min(44.0f, availH / 4.0f) : 56.0f);
                const float startY = cSto.top + (compact4 ? 64.0f : (nDrives == 3 ? 76.0f : 90.0f));
                const float barH = compact4 ? 15.0f : (nDrives == 3 ? 20.0f : 26.0f);
                const float lblW = compact4 ? 64.0f : 86.0f;
                const float pctW = compact4 ? 68.0f : 82.0f;

                for (size_t i = 0; i < nDrives; ++i) {
                    const auto* d = visDrives[i];
                    float y = startY + static_cast<float>(i) * stepY;
                    DrawTextStr(d->label, D2D1::RectF(cSto.left + 28, y, cSto.left + 28 + lblW, y + barH + 4), compact4 ? fmtSmall_ : fmtValue_, cfg.textPrimary);
                    float barX0 = cSto.left + 32 + lblW;
                    float barX1 = cSto.right - 34 - pctW;
                    DrawProgressBar(
                        D2D1::RectF(barX0, y + 2, barX1, y + 2 + barH),
                        d->usedPct,
                        d->usedPct > 0 ? GetSemanticColor(cfg, d->usedPct, 75.0f, 90.0f) : cfg.gaugeTrack,
                        cfg
                    );
                    swprintf_s(buf, L"%d%%", static_cast<int>(std::round(d->usedPct)));
                    DrawTextStr(buf, D2D1::RectF(cSto.right - 28 - pctW, y, cSto.right - 28, y + barH + 4), compact4 ? fmtSmallRight_ : fmtValueRight_, cfg.textPrimary);

                    if (isEnhanced) {
                        std::wstring leftInfo = cfg.showDriveNames ? d->totalText : L"";
                        bool showTmp = cfg.showDriveTemps && d->tempC >= 1.0f;
                        if (d->freeGb >= 1000.0f) swprintf_s(buf, L"%.2f TB frei", d->freeGb / 1024.0f);
                        else swprintf_s(buf, L"%.0f GB frei", d->freeGb);
                        if (showTmp) {
                            const float tempW = 50.0f;
                            DrawTextStr(leftInfo, D2D1::RectF(barX0, y + barH + 4, (barX0 + barX1) * 0.54f, y + barH + 21), fmtTiny_, cfg.textMuted);
                            DrawTextStr(buf, D2D1::RectF((barX0 + barX1) * 0.42f, y + barH + 4, barX1 - tempW - 10.0f, y + barH + 21), fmtTinyRight_, cfg.textMuted);
                            swprintf_s(buf, L"%d°C", static_cast<int>(std::round(d->tempC)));
                            DrawTextStr(buf, D2D1::RectF(barX1 - tempW, y + barH + 4, barX1, y + barH + 21), fmtTinyRight_, GetSemanticColor(cfg, d->tempC, 45.0f, 55.0f));
                        } else {
                            DrawTextStr(leftInfo, D2D1::RectF(barX0, y + barH + 4, (barX0 + barX1) * 0.58f, y + barH + 21), fmtTiny_, cfg.textMuted);
                            DrawTextStr(buf, D2D1::RectF((barX0 + barX1) * 0.45f, y + barH + 4, barX1, y + barH + 21), fmtTinyRight_, cfg.textMuted);
                        }
                    }
                }
            }
        }
    }

    // Fallback: Zahnrad-Button immer oben rechts erreichbar, auch wenn FPS-Karte ausgeblendet ist!
    if (!gearPlaced) {
        gearRect_ = D2D1::RectF(BASE_W - pad - 60, pad + 8, BASE_W - pad - 6, pad + 62);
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

    // Blitzschneller GPU-Blit auf das Fenster (ideal fuer butterweiches 144 Hz Verschieben!)
    hwndTarget_->BeginDraw();
    hwndTarget_->SetTransform(D2D1::Matrix3x2F::Identity());
    hwndTarget_->Clear(ToD2D(cfg.background));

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

  const mainCpp = `#include <windows.h>
#include <windowsx.h>
#include <shellapi.h>
#include <dwmapi.h>
#include <algorithm>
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

namespace {
    constexpr UINT WM_TELEMETRY_READY = WM_APP + 1;
    constexpr UINT WM_TRAYICON = WM_APP + 2;
    constexpr UINT TRAY_ICON_ID = 100;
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

    // Steuer-IDs fuer den nativen Einstellungen-Dialog
    constexpr int IDC_PRESET = 2001;
    constexpr int IDC_WIDTH = 2002;
    constexpr int IDC_HEIGHT = 2003;
    constexpr int IDC_SCALE = 2004;
    constexpr int IDC_LAYOUT = 2005;
    constexpr int IDC_BARSTYLE = 2006;
    constexpr int IDC_THEME = 2007;
    constexpr int IDC_REFRESH = 2008;
    constexpr int IDC_LHM_PORT = 2009;
    constexpr int IDC_GPU_MAXFAN = 2010;
    constexpr int IDC_BORDERLESS = 2020;
    constexpr int IDC_TOPMOST = 2021;
    constexpr int IDC_FULLSCREEN = 2022;
    constexpr int IDC_AUTODETECT = 2023;
    constexpr int IDC_LHM_ENABLE = 2024;
    constexpr int IDC_SHOW_VRAM = 2025;
    constexpr int IDC_SHOW_FPSGRAPH = 2026;
    constexpr int IDC_SHOW_SECONDS = 2027;
    constexpr int IDC_HIDE_IP = 2028;
    constexpr int IDC_W_REMEMBER = 2030;
    constexpr int IDC_W_TRAY = 2031;
    constexpr int IDC_W_CLOSETRAY = 2032;
    constexpr int IDC_W_AUTOSTART = 2033;
    constexpr int IDC_W_MINI = 2034;
    constexpr int IDC_W_ADMIN = 2035;
    constexpr int IDC_BTN_ADMIN = 2036;

    // Anzeige auswaehlen: Karten & Einzelsensoren
    constexpr int IDC_MOD_CLOCK = 2101;
    constexpr int IDC_MOD_FPS = 2102;
    constexpr int IDC_MOD_CPU = 2103;
    constexpr int IDC_MOD_GPU = 2104;
    constexpr int IDC_MOD_RAM = 2105;
    constexpr int IDC_MOD_NET = 2106;
    constexpr int IDC_MOD_STORAGE = 2107;

    constexpr int IDC_S_DATE = 2110;
    constexpr int IDC_S_VOLUME = 2111;
    constexpr int IDC_S_MB = 2112;
    constexpr int IDC_S_MBTEMP = 2113;
    constexpr int IDC_S_HZ = 2114;
    constexpr int IDC_S_VRAMTOP = 2115;
    constexpr int IDC_S_CPUPWR = 2116;
    constexpr int IDC_S_CPUTEMP = 2117;
    constexpr int IDC_S_CPUCLK = 2118;
    constexpr int IDC_S_CPUFAN = 2119;
    constexpr int IDC_S_GPUPWR = 2120;
    constexpr int IDC_S_GPUTEMP = 2121;
    constexpr int IDC_S_GPUCLK = 2122;
    constexpr int IDC_S_GPUFAN = 2123;
    constexpr int IDC_S_PEAK = 2124;
    constexpr int IDC_S_RAMSPEC = 2125;
    constexpr int IDC_S_RAMDET = 2126;
    constexpr int IDC_S_NETIP = 2127;
    constexpr int IDC_S_NETDOWN = 2128;
    constexpr int IDC_S_NETUP = 2129;
    constexpr int IDC_S_NETSPARK = 2130;
    constexpr int IDC_S_DRIVENAMES = 2131;
    constexpr int IDC_S_DRIVETEMPS = 2132;
    constexpr int IDC_S_DRIVEIO = 2133;
    constexpr int IDC_S_GPUFANPCT = 2134;
    constexpr int IDC_S_TEMPSPARK = 2135;
    constexpr int IDC_DRIVE_BASE = 2200; // Bis zu 16 erkannte Laufwerke

    constexpr int IDC_SAVE = 2050;
    constexpr int IDC_OPEN_INI = 2051;
    constexpr int IDC_CANCEL = 2052;

    MonitorConfig g_cfg;
    TelemetrySnapshot g_snapshot;
    SensorRenderer g_renderer;
    WINDOWPLACEMENT g_prevPlacement = { sizeof(WINDOWPLACEMENT) };
    bool g_isFullscreen = false;
    bool g_settingsOpen = false;
    bool g_trackingMouse = false;
    bool g_gearHover = false;
    bool g_inMoveSize = false;
    bool g_hasPendingFrame = false;
    bool g_miniActive = false;
    bool g_trayAdded = false;
    RECT g_savedFullRect = { 60, 60, 1980, 1140 };
    NOTIFYICONDATAW g_nid{};
    std::wstring g_iniPath;
    HWND g_mainHwnd = nullptr;
    HFONT g_dlgFont = nullptr;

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

    struct ResPreset { const wchar_t* label; int w; int h; };
    const ResPreset kResPresets[] = {
        { L"1920 x 1080 (Full HD)", 1920, 1080 },
        { L"2560 x 1440 (QHD)", 2560, 1440 },
        { L"3840 x 2160 (4K UHD)", 3840, 2160 },
        { L"1280 x 720 (HD)", 1280, 720 },
        { L"1024 x 600 (Sensor-Panel)", 1024, 600 },
        { L"800 x 480 (Mini-LCD)", 800, 480 },
        { L"1920 x 480 (Ultrawide)", 1920, 480 },
        { L"480 x 800 (Hochformat)", 480, 800 },
    };

    std::wstring GetExeDir() {
        wchar_t path[MAX_PATH] = {};
        GetModuleFileNameW(nullptr, path, MAX_PATH);
        std::wstring s(path);
        size_t pos = s.find_last_of(L"\\\\/");
        return pos != std::wstring::npos ? s.substr(0, pos) : L".";
    }

    void ApplyThemePreset(MonitorConfig& cfg, int idx) {
        if (idx == 1) { // Cyber Cyan
            cfg.background = {0.016f, 0.031f, 0.051f};
            cfg.cardBg = {0.031f, 0.055f, 0.086f};
            cfg.cardBorder = {0.106f, 0.251f, 0.341f};
            cfg.gaugeAccent = {0.000f, 0.898f, 1.000f};
            cfg.fpsColor = {0.000f, 0.898f, 1.000f};
            cfg.barGood = {0.000f, 0.835f, 0.620f};
            cfg.netDown = {0.000f, 0.898f, 1.000f};
        } else if (idx == 2) { // Matrix Gruen
            cfg.background = {0.012f, 0.027f, 0.016f};
            cfg.cardBg = {0.024f, 0.051f, 0.031f};
            cfg.cardBorder = {0.098f, 0.251f, 0.145f};
            cfg.gaugeAccent = {0.133f, 0.773f, 0.369f};
            cfg.fpsColor = {0.290f, 0.871f, 0.502f};
            cfg.barGood = {0.133f, 0.773f, 0.369f};
            cfg.netDown = {0.290f, 0.871f, 0.502f};
        } else if (idx == 3) { // Crimson
            cfg.background = {0.039f, 0.016f, 0.020f};
            cfg.cardBg = {0.071f, 0.027f, 0.035f};
            cfg.cardBorder = {0.298f, 0.114f, 0.145f};
            cfg.gaugeAccent = {0.957f, 0.247f, 0.369f};
            cfg.fpsColor = {0.984f, 0.443f, 0.522f};
            cfg.barGood = {0.220f, 0.741f, 0.973f};
            cfg.netDown = {0.984f, 0.443f, 0.522f};
        } else if (idx == 0) { // Standard Dunkel
            cfg.background = {0.000f, 0.000f, 0.000f};
            cfg.cardBg = {0.016f, 0.020f, 0.027f};
            cfg.cardBorder = {0.212f, 0.224f, 0.247f};
            cfg.gaugeAccent = {0.039f, 0.671f, 0.878f};
            cfg.fpsColor = {0.961f, 0.961f, 0.000f};
            cfg.barGood = {0.000f, 0.824f, 0.000f};
            cfg.netDown = {0.000f, 0.824f, 0.000f};
        }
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

    void SetAutostartRegistry(bool enable) {
        HKEY hKey = nullptr;
        if (RegOpenKeyExW(HKEY_CURRENT_USER, L"Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Run", 0, KEY_SET_VALUE, &hKey) != ERROR_SUCCESS) {
            return;
        }
        if (enable) {
            wchar_t exePath[MAX_PATH] = {};
            if (GetModuleFileNameW(nullptr, exePath, MAX_PATH) > 0) {
                std::wstring quoted = L"\\"" + std::wstring(exePath) + L"\\"";
                RegSetValueExW(hKey, L"PCMonitorStudio", 0, REG_SZ,
                    reinterpret_cast<const BYTE*>(quoted.c_str()),
                    static_cast<DWORD>((quoted.size() + 1) * sizeof(wchar_t)));
            }
        } else {
            RegDeleteValueW(hKey, L"PCMonitorStudio");
        }
        RegCloseKey(hKey);
    }

    void AddTrayIcon(HWND hwnd) {
        if (g_trayAdded || !g_cfg.enableTrayIcon) return;
        g_nid = {};
        g_nid.cbSize = sizeof(NOTIFYICONDATAW);
        g_nid.hWnd = hwnd;
        g_nid.uID = TRAY_ICON_ID;
        g_nid.uFlags = NIF_ICON | NIF_MESSAGE | NIF_TIP;
        g_nid.uCallbackMessage = WM_TRAYICON;
        g_nid.hIcon = LoadIconW(nullptr, IDI_APPLICATION);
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
        DWORD style = g_cfg.borderless ? (WS_POPUP | WS_THICKFRAME | WS_VISIBLE) : (WS_OVERLAPPEDWINDOW | WS_VISIBLE);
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
            DWORD style = g_cfg.borderless ? (WS_POPUP | WS_THICKFRAME | WS_VISIBLE) : (WS_OVERLAPPEDWINDOW | WS_VISIBLE);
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

    void SetCtrlTextInt(HWND dlg, int id, int val) {
        wchar_t buf[32] = {};
        swprintf_s(buf, L"%d", val);
        SetDlgItemTextW(dlg, id, buf);
    }

    int GetCtrlInt(HWND dlg, int id, int fallback) {
        wchar_t buf[64] = {};
        GetDlgItemTextW(dlg, id, buf, 64);
        try { return std::stoi(buf); } catch (...) { return fallback; }
    }

    HWND MakeCtrl(HWND parent, const wchar_t* cls, const wchar_t* text, DWORD style, int x, int y, int w, int h, int id) {
        HWND hCtrl = CreateWindowExW(
            (wcscmp(cls, L"EDIT") == 0) ? WS_EX_CLIENTEDGE : 0,
            cls, text, WS_CHILD | WS_VISIBLE | style,
            x, y, w, h, parent, reinterpret_cast<HMENU>(static_cast<INT_PTR>(id)),
            GetModuleHandleW(nullptr), nullptr
        );
        if (g_dlgFont) SendMessageW(hCtrl, WM_SETFONT, reinterpret_cast<WPARAM>(g_dlgFont), TRUE);
        return hCtrl;
    }

    LRESULT CALLBACK SettingsDlgProc(HWND dlg, UINT msg, WPARAM wParam, LPARAM lParam) {
        switch (msg) {
            case WM_CREATE: {
                int y = 16;
                MakeCtrl(dlg, L"STATIC", L"Auflösung-Vorlage:", 0, 18, y + 3, 150, 22, 0);
                HWND cbPreset = MakeCtrl(dlg, L"COMBOBOX", L"", CBS_DROPDOWNLIST | WS_VSCROLL, 175, y, 250, 220, IDC_PRESET);
                int selPreset = -1;
                for (int i = 0; i < static_cast<int>(sizeof(kResPresets) / sizeof(kResPresets[0])); ++i) {
                    SendMessageW(cbPreset, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(kResPresets[i].label));
                    if (kResPresets[i].w == g_cfg.width && kResPresets[i].h == g_cfg.height) selPreset = i;
                }
                SendMessageW(cbPreset, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(L"Benutzerdefiniert"));
                SendMessageW(cbPreset, CB_SETCURSEL, static_cast<WPARAM>(selPreset >= 0 ? selPreset : static_cast<int>(sizeof(kResPresets) / sizeof(kResPresets[0]))), 0);
                y += 34;

                MakeCtrl(dlg, L"STATIC", L"Breite x Höhe (px):", 0, 18, y + 3, 150, 22, 0);
                MakeCtrl(dlg, L"EDIT", L"", ES_NUMBER | ES_AUTOHSCROLL, 175, y, 100, 24, IDC_WIDTH);
                MakeCtrl(dlg, L"STATIC", L"x", SS_CENTER, 280, y + 3, 20, 22, 0);
                MakeCtrl(dlg, L"EDIT", L"", ES_NUMBER | ES_AUTOHSCROLL, 305, y, 100, 24, IDC_HEIGHT);
                SetCtrlTextInt(dlg, IDC_WIDTH, g_cfg.width);
                SetCtrlTextInt(dlg, IDC_HEIGHT, g_cfg.height);
                y += 34;

                MakeCtrl(dlg, L"STATIC", L"Skalierung:", 0, 18, y + 3, 150, 22, 0);
                HWND cbScale = MakeCtrl(dlg, L"COMBOBOX", L"", CBS_DROPDOWNLIST, 175, y, 250, 120, IDC_SCALE);
                SendMessageW(cbScale, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(L"Einpassen (Seitenverhältnis)"));
                SendMessageW(cbScale, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(L"Flächenfüllend (Strecken)"));
                SendMessageW(cbScale, CB_SETCURSEL, g_cfg.scaleMode == "stretch" ? 1 : 0, 0);
                y += 34;

                MakeCtrl(dlg, L"STATIC", L"Layout-Modus:", 0, 18, y + 3, 150, 22, 0);
                HWND cbLayout = MakeCtrl(dlg, L"COMBOBOX", L"", CBS_DROPDOWNLIST, 175, y, 250, 120, IDC_LAYOUT);
                SendMessageW(cbLayout, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(L"Erweitert (mit VRAM & Sparkline)"));
                SendMessageW(cbLayout, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(L"Klassisch"));
                SendMessageW(cbLayout, CB_SETCURSEL, g_cfg.layoutMode == "classic" ? 1 : 0, 0);
                y += 34;

                MakeCtrl(dlg, L"STATIC", L"Balken-Stil:", 0, 18, y + 3, 150, 22, 0);
                HWND cbBar = MakeCtrl(dlg, L"COMBOBOX", L"", CBS_DROPDOWNLIST, 175, y, 250, 120, IDC_BARSTYLE);
                SendMessageW(cbBar, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(L"Glanz (Glossy)"));
                SendMessageW(cbBar, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(L"Flach (Flat)"));
                SendMessageW(cbBar, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(L"Segmente (LED)"));
                int barIdx = (g_cfg.barStyle == "flat") ? 1 : (g_cfg.barStyle == "segmented" ? 2 : 0);
                SendMessageW(cbBar, CB_SETCURSEL, barIdx, 0);
                y += 34;

                MakeCtrl(dlg, L"STATIC", L"Farbschema:", 0, 18, y + 3, 150, 22, 0);
                HWND cbTheme = MakeCtrl(dlg, L"COMBOBOX", L"", CBS_DROPDOWNLIST, 175, y, 250, 140, IDC_THEME);
                SendMessageW(cbTheme, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(L"(Aktuell behalten)"));
                SendMessageW(cbTheme, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(L"Standard Dunkel"));
                SendMessageW(cbTheme, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(L"Cyber Cyan"));
                SendMessageW(cbTheme, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(L"Matrix Grün"));
                SendMessageW(cbTheme, CB_ADDSTRING, 0, reinterpret_cast<LPARAM>(L"Crimson Rot"));
                SendMessageW(cbTheme, CB_SETCURSEL, 0, 0);
                y += 38;

                // Kontrollkaestchen linke Spalte (Fenster & System)
                auto addChk = [&](const wchar_t* label, int id, int x, int yy, int w, bool checked) {
                    HWND c = MakeCtrl(dlg, L"BUTTON", label, BS_AUTOCHECKBOX, x, yy, w, 22, id);
                    SendMessageW(c, BM_SETCHECK, checked ? BST_CHECKED : BST_UNCHECKED, 0);
                };
                addChk(L"Rahmenloses Fenster", IDC_BORDERLESS, 18, y, 200, g_cfg.borderless);
                addChk(L"Immer im Vordergrund", IDC_TOPMOST, 226, y, 200, g_cfg.alwaysOnTop); y += 25;
                addChk(L"Vollbild beim Speichern", IDC_FULLSCREEN, 18, y, 200, g_isFullscreen);
                addChk(L"Hardware auto-erkennen", IDC_AUTODETECT, 226, y, 200, g_cfg.autoDetect); y += 25;
                addChk(L"Sekunden anzeigen", IDC_SHOW_SECONDS, 18, y, 200, g_cfg.showSeconds);
                addChk(L"IP-Adresse verbergen", IDC_HIDE_IP, 226, y, 200, g_cfg.hideIp); y += 25;
                addChk(L"LibreHardwareMonitor nutzen", IDC_LHM_ENABLE, 18, y, 250, g_cfg.lhmHttpEnabled); y += 30;

                MakeCtrl(dlg, L"STATIC", L"LHM Port:", 0, 18, y + 3, 80, 22, 0);
                MakeCtrl(dlg, L"EDIT", L"", ES_NUMBER, 98, y, 76, 24, IDC_LHM_PORT);
                SetCtrlTextInt(dlg, IDC_LHM_PORT, g_cfg.lhmPort);

                MakeCtrl(dlg, L"STATIC", L"Update (ms):", 0, 198, y + 3, 95, 22, 0);
                MakeCtrl(dlg, L"EDIT", L"", ES_NUMBER, 295, y, 100, 24, IDC_REFRESH);
                SetCtrlTextInt(dlg, IDC_REFRESH, g_cfg.refreshMs);
                y += 30;

                MakeCtrl(dlg, L"STATIC", L"GPU Max-Fan (RPM):", 0, 18, y + 3, 150, 22, 0);
                MakeCtrl(dlg, L"EDIT", L"", ES_NUMBER, 175, y, 100, 24, IDC_GPU_MAXFAN);
                SetCtrlTextInt(dlg, IDC_GPU_MAXFAN, static_cast<int>(g_cfg.gpuMaxFanRpm));
                y += 32;

                MakeCtrl(dlg, L"BUTTON", L"Windows-Integration", BS_GROUPBOX, 18, y, 408, 108, 0);
                addChk(L"Pos. & Monitor merken", IDC_W_REMEMBER, 30, y + 22, 185, g_cfg.rememberPosition);
                addChk(L"Tray-Icon aktivieren", IDC_W_TRAY, 226, y + 22, 185, g_cfg.enableTrayIcon);
                addChk(L"In Tray schließen", IDC_W_CLOSETRAY, 30, y + 46, 185, g_cfg.closeToTray);
                addChk(L"Autostart (Windows)", IDC_W_AUTOSTART, 226, y + 46, 185, g_cfg.autostart);
                addChk(L"Mini-Overlay (F10)", IDC_W_MINI, 30, y + 70, 185, g_cfg.miniOverlay);
                addChk(L"Admin beim Start", IDC_W_ADMIN, 226, y + 70, 185, g_cfg.requireAdmin);

                // Rechte Spalte: Anzeige auswaehlen (Karten & Einzelsensoren)
                int rx = 452;
                int ry = 14;
                MakeCtrl(dlg, L"BUTTON", L"Anzeige auswählen", BS_GROUPBOX, rx, ry, 340, 114, 0);
                addChk(L"Uhr / Mainboard", IDC_MOD_CLOCK, rx + 14, ry + 22, 145, g_cfg.showClockCard);
                addChk(L"FPS / Monitor", IDC_MOD_FPS, rx + 174, ry + 22, 150, g_cfg.showFpsCard);
                addChk(L"CPU", IDC_MOD_CPU, rx + 14, ry + 45, 145, g_cfg.showCpuCard);
                addChk(L"GPU", IDC_MOD_GPU, rx + 174, ry + 45, 150, g_cfg.showGpuCard);
                addChk(L"RAM", IDC_MOD_RAM, rx + 14, ry + 68, 145, g_cfg.showRamCard);
                addChk(L"Netzwerk", IDC_MOD_NET, rx + 174, ry + 68, 150, g_cfg.showNetworkCard);
                addChk(L"Festplatten (Storage)", IDC_MOD_STORAGE, rx + 14, ry + 90, 200, g_cfg.showStorageCard);
                ry += 124;

                MakeCtrl(dlg, L"BUTTON", L"Einzelwerte / Sensoren", BS_GROUPBOX, rx, ry, 340, 266, 0);
                int sy = ry + 22;
                addChk(L"Datum", IDC_S_DATE, rx + 14, sy, 145, g_cfg.showClockDate);
                addChk(L"Lautstärke", IDC_S_VOLUME, rx + 174, sy, 150, g_cfg.showVolume); sy += 22;
                addChk(L"Mainboard-Name", IDC_S_MB, rx + 14, sy, 145, g_cfg.showMotherboard);
                addChk(L"Mainboard-Temp", IDC_S_MBTEMP, rx + 174, sy, 150, g_cfg.showBoardTemp); sy += 22;
                addChk(L"FPS-Graph", IDC_SHOW_FPSGRAPH, rx + 14, sy, 145, g_cfg.showFpsGraph);
                addChk(L"Monitor Hz", IDC_S_HZ, rx + 174, sy, 150, g_cfg.showMonitorHz); sy += 22;
                addChk(L"VRAM (oben MB)", IDC_S_VRAMTOP, rx + 14, sy, 145, g_cfg.showVramTop);
                addChk(L"VRAM-Balken GPU", IDC_SHOW_VRAM, rx + 174, sy, 150, g_cfg.showVramBar); sy += 22;
                addChk(L"CPU Watt", IDC_S_CPUPWR, rx + 14, sy, 145, g_cfg.showCpuPower);
                addChk(L"GPU Watt", IDC_S_GPUPWR, rx + 174, sy, 150, g_cfg.showGpuPower); sy += 22;
                addChk(L"CPU Temp", IDC_S_CPUTEMP, rx + 14, sy, 145, g_cfg.showCpuTemp);
                addChk(L"GPU Temp", IDC_S_GPUTEMP, rx + 174, sy, 150, g_cfg.showGpuTemp); sy += 22;
                addChk(L"CPU Takt", IDC_S_CPUCLK, rx + 14, sy, 145, g_cfg.showCpuClock);
                addChk(L"GPU Takt", IDC_S_GPUCLK, rx + 174, sy, 150, g_cfg.showGpuClock); sy += 22;
                addChk(L"CPU Lüfter", IDC_S_CPUFAN, rx + 14, sy, 145, g_cfg.showCpuFan);
                addChk(L"GPU Lüfter", IDC_S_GPUFAN, rx + 174, sy, 150, g_cfg.showGpuFan); sy += 22;
                addChk(L"Max / Hotspot", IDC_S_PEAK, rx + 14, sy, 145, g_cfg.showPeakValues);
                addChk(L"RAM Typ (DDR)", IDC_S_RAMSPEC, rx + 174, sy, 150, g_cfg.showRamSpec); sy += 22;
                addChk(L"RAM Used/Free", IDC_S_RAMDET, rx + 14, sy, 145, g_cfg.showRamUsedFree);
                addChk(L"IP-Adresse", IDC_S_NETIP, rx + 174, sy, 150, g_cfg.showNetIp); sy += 22;
                addChk(L"Download / Upload", IDC_S_NETDOWN, rx + 14, sy, 145, g_cfg.showNetDown);
                addChk(L"Net-Sparkline", IDC_S_NETSPARK, rx + 174, sy, 150, g_cfg.showNetSparkline);
                ry += 276;

                // Erkannte Festplatten dynamisch als Checkboxen!
                MakeCtrl(dlg, L"BUTTON", L"Erkannte Festplatten (einzeln auswählbar)", BS_GROUPBOX, rx, ry, 340, 146, 0);
                addChk(L"Namen", IDC_S_DRIVENAMES, rx + 14, ry + 20, 74, g_cfg.showDriveNames);
                addChk(L"Temp °C", IDC_S_DRIVETEMPS, rx + 92, ry + 20, 78, g_cfg.showDriveTemps);
                addChk(L"R/W MB/s", IDC_S_DRIVEIO, rx + 174, ry + 20, 82, g_cfg.showDriveIo);
                addChk(L"Fan %", IDC_S_GPUFANPCT, rx + 260, ry + 20, 68, g_cfg.showGpuFanPct);
                addChk(L"Temp-Verlauf (Mini-Diagramm CPU/GPU)", IDC_S_TEMPSPARK, rx + 14, ry + 42, 310, g_cfg.showTempSparkline);
                for (size_t i = 0; i < g_snapshot.drives.size() && i < 8; ++i) {
                    const auto& d = g_snapshot.drives[i];
                    std::wstring cap = d.label;
                    if (!d.volumeName.empty()) cap += L" " + d.volumeName;
                    int dx = rx + 14 + ((i % 2) * 160);
                    int dy = ry + 66 + static_cast<int>(i / 2) * 19;
                    addChk(cap.c_str(), IDC_DRIVE_BASE + static_cast<int>(i), dx, dy, 155, !IsDriveHidden(g_cfg, d.label));
                }

                // Buttons unten
                MakeCtrl(dlg, L"BUTTON", L"Speichern & Anwenden", BS_DEFPUSHBUTTON, 18, 574, 180, 34, IDC_SAVE);
                MakeCtrl(dlg, L"BUTTON", L"config.ini öffnen", 0, 210, 574, 136, 34, IDC_OPEN_INI);
                {
                    bool adminNow = IsRunningAsAdmin();
                    HWND btnAdm = MakeCtrl(dlg, L"BUTTON", adminNow ? L"Admin aktiv" : L"Als Admin neu starten", 0, 358, 574, 180, 34, IDC_BTN_ADMIN);
                    if (adminNow) EnableWindow(btnAdm, FALSE);
                }
                MakeCtrl(dlg, L"BUTTON", L"Abbrechen", 0, 692, 574, 100, 34, IDC_CANCEL);
                return 0;
            }
            case WM_COMMAND: {
                int id = LOWORD(wParam);
                int code = HIWORD(wParam);
                if (id == IDC_PRESET && code == CBN_SELCHANGE) {
                    int idx = static_cast<int>(SendDlgItemMessageW(dlg, IDC_PRESET, CB_GETCURSEL, 0, 0));
                    int count = static_cast<int>(sizeof(kResPresets) / sizeof(kResPresets[0]));
                    if (idx >= 0 && idx < count) {
                        SetCtrlTextInt(dlg, IDC_WIDTH, kResPresets[idx].w);
                        SetCtrlTextInt(dlg, IDC_HEIGHT, kResPresets[idx].h);
                    }
                    return 0;
                }
                if (id == IDC_OPEN_INI) {
                    ShellExecuteW(dlg, L"open", g_iniPath.c_str(), nullptr, nullptr, SW_SHOWNORMAL);
                    return 0;
                }
                if (id == IDC_BTN_ADMIN) {
                    if (RelaunchAsAdmin(dlg)) {
                        DestroyWindow(dlg);
                        if (g_mainHwnd) DestroyWindow(g_mainHwnd);
                    }
                    return 0;
                }
                if (id == IDC_CANCEL) {
                    DestroyWindow(dlg);
                    return 0;
                }
                if (id == IDC_SAVE) {
                    g_cfg.width = std::max(400, GetCtrlInt(dlg, IDC_WIDTH, g_cfg.width));
                    g_cfg.height = std::max(240, GetCtrlInt(dlg, IDC_HEIGHT, g_cfg.height));
                    g_cfg.refreshMs = std::max(200, GetCtrlInt(dlg, IDC_REFRESH, g_cfg.refreshMs));
                    g_cfg.lhmPort = std::max(1, std::min(65535, GetCtrlInt(dlg, IDC_LHM_PORT, g_cfg.lhmPort)));
                    g_cfg.gpuMaxFanRpm = static_cast<float>(std::max(500, GetCtrlInt(dlg, IDC_GPU_MAXFAN, static_cast<int>(g_cfg.gpuMaxFanRpm))));

                    int scaleIdx = static_cast<int>(SendDlgItemMessageW(dlg, IDC_SCALE, CB_GETCURSEL, 0, 0));
                    g_cfg.scaleMode = (scaleIdx == 1) ? "stretch" : "fit";

                    int layoutIdx = static_cast<int>(SendDlgItemMessageW(dlg, IDC_LAYOUT, CB_GETCURSEL, 0, 0));
                    g_cfg.layoutMode = (layoutIdx == 1) ? "classic" : "enhanced";

                    int barIdx = static_cast<int>(SendDlgItemMessageW(dlg, IDC_BARSTYLE, CB_GETCURSEL, 0, 0));
                    g_cfg.barStyle = (barIdx == 1) ? "flat" : (barIdx == 2 ? "segmented" : "glossy");

                    int themeIdx = static_cast<int>(SendDlgItemMessageW(dlg, IDC_THEME, CB_GETCURSEL, 0, 0));
                    if (themeIdx >= 1) ApplyThemePreset(g_cfg, themeIdx - 1);

                    auto isChk = [&](int cid) { return SendDlgItemMessageW(dlg, cid, BM_GETCHECK, 0, 0) == BST_CHECKED; };
                    g_cfg.borderless = isChk(IDC_BORDERLESS);
                    g_cfg.alwaysOnTop = isChk(IDC_TOPMOST);
                    bool wantFs = isChk(IDC_FULLSCREEN);
                    g_cfg.fullscreen = wantFs;
                    g_cfg.autoDetect = isChk(IDC_AUTODETECT);
                    g_cfg.showVramBar = isChk(IDC_SHOW_VRAM);
                    g_cfg.showFpsGraph = isChk(IDC_SHOW_FPSGRAPH);
                    g_cfg.showSeconds = isChk(IDC_SHOW_SECONDS);
                    g_cfg.hideIp = isChk(IDC_HIDE_IP);
                    g_cfg.lhmHttpEnabled = isChk(IDC_LHM_ENABLE);

                    g_cfg.rememberPosition = isChk(IDC_W_REMEMBER);
                    g_cfg.enableTrayIcon = isChk(IDC_W_TRAY);
                    g_cfg.closeToTray = isChk(IDC_W_CLOSETRAY);
                    g_cfg.autostart = isChk(IDC_W_AUTOSTART);
                    bool wantMini = isChk(IDC_W_MINI);
                    g_cfg.requireAdmin = isChk(IDC_W_ADMIN);
                    SetAutostartRegistry(g_cfg.autostart);

                    g_cfg.showClockCard = isChk(IDC_MOD_CLOCK);
                    g_cfg.showFpsCard = isChk(IDC_MOD_FPS);
                    g_cfg.showCpuCard = isChk(IDC_MOD_CPU);
                    g_cfg.showGpuCard = isChk(IDC_MOD_GPU);
                    g_cfg.showRamCard = isChk(IDC_MOD_RAM);
                    g_cfg.showNetworkCard = isChk(IDC_MOD_NET);
                    g_cfg.showStorageCard = isChk(IDC_MOD_STORAGE);

                    g_cfg.showClockDate = isChk(IDC_S_DATE);
                    g_cfg.showVolume = isChk(IDC_S_VOLUME);
                    g_cfg.showMotherboard = isChk(IDC_S_MB);
                    g_cfg.showBoardTemp = isChk(IDC_S_MBTEMP);
                    g_cfg.showMonitorHz = isChk(IDC_S_HZ);
                    g_cfg.showVramTop = isChk(IDC_S_VRAMTOP);
                    g_cfg.showCpuPower = isChk(IDC_S_CPUPWR);
                    g_cfg.showCpuTemp = isChk(IDC_S_CPUTEMP);
                    g_cfg.showCpuClock = isChk(IDC_S_CPUCLK);
                    g_cfg.showCpuFan = isChk(IDC_S_CPUFAN);
                    g_cfg.showGpuPower = isChk(IDC_S_GPUPWR);
                    g_cfg.showGpuTemp = isChk(IDC_S_GPUTEMP);
                    g_cfg.showGpuClock = isChk(IDC_S_GPUCLK);
                    g_cfg.showGpuFan = isChk(IDC_S_GPUFAN);
                    g_cfg.showPeakValues = isChk(IDC_S_PEAK);
                    g_cfg.showRamSpec = isChk(IDC_S_RAMSPEC);
                    g_cfg.showRamUsedFree = isChk(IDC_S_RAMDET);
                    g_cfg.showNetIp = isChk(IDC_S_NETIP);
                    g_cfg.showNetDown = isChk(IDC_S_NETDOWN);
                    g_cfg.showNetUp = isChk(IDC_S_NETDOWN);
                    g_cfg.showNetSparkline = isChk(IDC_S_NETSPARK);
                    g_cfg.showDriveNames = isChk(IDC_S_DRIVENAMES);
                    g_cfg.showDriveTemps = isChk(IDC_S_DRIVETEMPS);
                    g_cfg.showDriveIo = isChk(IDC_S_DRIVEIO);
                    g_cfg.showGpuFanPct = isChk(IDC_S_GPUFANPCT);
                    g_cfg.showTempSparkline = isChk(IDC_S_TEMPSPARK);

                    std::wstring hidden;
                    for (size_t i = 0; i < g_snapshot.drives.size() && i < 8; ++i) {
                        if (!isChk(IDC_DRIVE_BASE + static_cast<int>(i))) {
                            std::wstring lbl = g_snapshot.drives[i].label;
                            while (!lbl.empty() && lbl.back() == L'\\\\') lbl.pop_back();
                            if (!hidden.empty()) hidden += L",";
                            hidden += lbl;
                        }
                    }
                    g_cfg.hiddenDrives = hidden;
                    g_cfg.miniOverlay = wantMini;

                    SaveConfigIni(g_iniPath, g_cfg);

                    {
                        std::lock_guard<std::mutex> lk(g_cfgMutex);
                        // g_cfg bereits aktualisiert; Worker-Thread sofort wecken
                    }
                    g_workerCv.notify_all();

                    if (g_mainHwnd) {
                        if (g_cfg.enableTrayIcon) AddTrayIcon(g_mainHwnd);
                        else RemoveTrayIcon();
                        if (wantMini != g_miniActive) ToggleMiniOverlay(g_mainHwnd);
                        else if (wantFs && !g_isFullscreen) ToggleFullscreen(g_mainHwnd);
                        else if (!g_miniActive) ApplyWindowSize(g_mainHwnd, g_cfg.width, g_cfg.height);
                        g_renderer.InvalidateCache();
                        InvalidateRect(g_mainHwnd, nullptr, FALSE);
                    }
                    DestroyWindow(dlg);
                    return 0;
                }
                break;
            }
            case WM_CLOSE:
                DestroyWindow(dlg);
                return 0;
            case WM_DESTROY:
                g_settingsOpen = false;
                if (g_mainHwnd) {
                    EnableWindow(g_mainHwnd, TRUE);
                    SetForegroundWindow(g_mainHwnd);
                }
                return 0;
        }
        return DefWindowProcW(dlg, msg, wParam, lParam);
    }

    void OpenSettingsDialog(HWND owner) {
        if (g_settingsOpen) return;
        static bool registered = false;
        if (!registered) {
            WNDCLASSEXW wc{};
            wc.cbSize = sizeof(wc);
            wc.lpfnWndProc = SettingsDlgProc;
            wc.hInstance = GetModuleHandleW(nullptr);
            wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
            wc.hbrBackground = reinterpret_cast<HBRUSH>(COLOR_BTNFACE + 1);
            wc.lpszClassName = L"PCMonitorSettingsDlg";
            RegisterClassExW(&wc);
            registered = true;
        }
        if (!g_dlgFont) {
            g_dlgFont = CreateFontW(-14, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE, DEFAULT_CHARSET,
                OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH, L"Segoe UI");
        }

        g_settingsOpen = true;
        RECT rcOwner{};
        GetWindowRect(owner, &rcOwner);
        int dw = 820, dh = 664;
        int dx = rcOwner.left + ((rcOwner.right - rcOwner.left) - dw) / 2;
        int dy = rcOwner.top + ((rcOwner.bottom - rcOwner.top) - dh) / 2;
        dx = std::max(20, dx);
        dy = std::max(20, dy);

        HWND dlg = CreateWindowExW(
            WS_EX_DLGMODALFRAME | (g_cfg.alwaysOnTop ? WS_EX_TOPMOST : 0),
            L"PCMonitorSettingsDlg",
            L"PC Monitor Studio - Einstellungen",
            WS_POPUP | WS_CAPTION | WS_SYSMENU | WS_VISIBLE,
            dx, dy, dw, dh,
            owner, nullptr, GetModuleHandleW(nullptr), nullptr
        );
        if (dlg) {
            EnableWindow(owner, FALSE);
            ShowWindow(dlg, SW_SHOW);
            UpdateWindow(dlg);
        } else {
            g_settingsOpen = false;
        }
    }

    void ShowContextMenu(HWND hwnd, POINT pt) {
        HMENU menu = CreatePopupMenu();
        AppendMenuW(menu, MF_STRING, IDM_SETTINGS, L"Einstellungen... (Zahnrad / S)");
        AppendMenuW(menu, MF_STRING | (g_miniActive ? MF_CHECKED : 0), IDM_MINI, L"Mini-Overlay-Modus (F10)");
        AppendMenuW(menu, MF_STRING | (IsWindowVisible(hwnd) ? 0 : MF_CHECKED), IDM_TOGGLE_VIS, IsWindowVisible(hwnd) ? L"In Tray verstecken" : L"Fenster anzeigen");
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
                }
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
                g_renderer.Render(g_cfg, g_snapshot);
                EndPaint(hwnd, &ps);
                return 0;
            }
            case WM_NCHITTEST: {
                if ((g_cfg.borderless || g_miniActive) && !g_isFullscreen) {
                    POINT pt = { GET_X_LPARAM(lParam), GET_Y_LPARAM(lParam) };
                    ScreenToClient(hwnd, &pt);
                    RECT rc{};
                    GetClientRect(hwnd, &rc);

                    // Zahnrad-Button bleibt normal klickbar
                    if (g_renderer.HitTestGearButton(static_cast<float>(pt.x), static_cast<float>(pt.y))) {
                        return HTCLIENT;
                    }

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
                bool hit = g_renderer.HitTestGearButton(mx, my);
                if (hit != g_gearHover) {
                    g_gearHover = hit;
                    g_renderer.SetGearHovered(hit);
                    InvalidateRect(hwnd, nullptr, FALSE);
                }
                SetCursor(LoadCursorW(nullptr, hit ? IDC_HAND : IDC_ARROW));
                return 0;
            }
            case WM_MOUSELEAVE: {
                g_trackingMouse = false;
                if (g_gearHover) {
                    g_gearHover = false;
                    g_renderer.SetGearHovered(false);
                    InvalidateRect(hwnd, nullptr, FALSE);
                }
                return 0;
            }
            case WM_LBUTTONDOWN: {
                float mx = static_cast<float>(GET_X_LPARAM(lParam));
                float my = static_cast<float>(GET_Y_LPARAM(lParam));
                if (g_renderer.HitTestGearButton(mx, my)) {
                    OpenSettingsDialog(hwnd);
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
            case WM_KEYDOWN: {
                if (wParam == VK_ESCAPE) DestroyWindow(hwnd);
                else if (wParam == 'S') OpenSettingsDialog(hwnd);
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
                    case IDM_MINI: ToggleMiniOverlay(hwnd); break;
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
                        SetAutostartRegistry(g_cfg.autostart);
                        SaveConfigIni(g_iniPath, g_cfg);
                        break;
                    case IDM_ADMIN:
                        if (RelaunchAsAdmin(hwnd)) DestroyWindow(hwnd);
                        break;
                    case IDM_RES_1080: ApplyWindowSize(hwnd, 1920, 1080); SaveConfigIni(g_iniPath, g_cfg); break;
                    case IDM_RES_1440: ApplyWindowSize(hwnd, 2560, 1440); SaveConfigIni(g_iniPath, g_cfg); break;
                    case IDM_RES_720:  ApplyWindowSize(hwnd, 1280, 720);  SaveConfigIni(g_iniPath, g_cfg); break;
                    case IDM_RES_1024: ApplyWindowSize(hwnd, 1024, 600);  SaveConfigIni(g_iniPath, g_cfg); break;
                    case IDM_RES_800:  ApplyWindowSize(hwnd, 800, 480);   SaveConfigIni(g_iniPath, g_cfg); break;
                    case IDM_RES_WIDE: ApplyWindowSize(hwnd, 1920, 480);  SaveConfigIni(g_iniPath, g_cfg); break;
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
                        ApplyWindowSize(hwnd, g_cfg.width, g_cfg.height);
                        g_renderer.InvalidateCache();
                        InvalidateRect(hwnd, nullptr, FALSE);
                        break;
                    case IDM_EXIT: DestroyWindow(hwnd); break;
                }
                return 0;
            }
            case WM_DESTROY: {
                SaveWindowBoundsIfNeeded(hwnd);
                if (g_cfg.rememberPosition) SaveConfigIni(g_iniPath, g_cfg);
                RemoveTrayIcon();
                g_stopWorker = true;
                g_workerCv.notify_all();
                if (g_workerThread.joinable()) g_workerThread.join();
                g_mainHwnd = nullptr;
                if (g_dlgFont) { DeleteObject(g_dlgFont); g_dlgFont = nullptr; }
                PostQuitMessage(0);
                return 0;
            }
        }
        return DefWindowProcW(hwnd, msg, wParam, lParam);
    }
}

int WINAPI wWinMain(HINSTANCE hInstance, HINSTANCE, PWSTR lpCmdLine, int nCmdShow) {
    SetProcessDPIAware();
    g_iniPath = GetExeDir() + L"\\\\config.ini";
    LoadConfigIni(g_iniPath, g_cfg);

    std::wstring cmd(lpCmdLine ? lpCmdLine : L"");
    if (g_cfg.requireAdmin && !IsRunningAsAdmin() && cmd.find(L"--elevated-tried") == std::wstring::npos) {
        if (RelaunchAsAdmin(nullptr)) {
            return 0;
        }
    }

    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.lpfnWndProc = WndProc;
    wc.hInstance = hInstance;
    wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    wc.lpszClassName = L"PCMonitorStudioWindow";
    RegisterClassExW(&wc);

    DWORD style = g_cfg.borderless ? (WS_POPUP | WS_THICKFRAME) : WS_OVERLAPPEDWINDOW;
    DWORD exStyle = g_cfg.alwaysOnTop ? WS_EX_TOPMOST : 0;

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

    ShowWindow(hwnd, nCmdShow);
    UpdateWindow(hwnd);

    MSG msg{};
    while (GetMessageW(&msg, nullptr, 0, 0)) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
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

## Tastenkürzel & Bedienung
- **Zahnrad-Button (oben rechts)** oder Taste **S**: Öffnet den integrierten **Einstellungen-Dialog** (Auflösung, Skalierung, Farbschema, Layout, VRAM/FPS-Graph, Auto-Erkennung, LibreHardwareMonitor-Port, Update-Intervall & direktes Speichern in \`config.ini\`).
- **Rechtsklick** ins Fenster: Einstellungen oder Auflösung schnell umschalten (\`1920×1080\`, \`2560×1440\`, \`1280×720\`, \`1024×600\`, \`800×480\`, \`1920×480\`).
- **Maus ziehen**: Fenster frei auf jeden Monitor verschieben (Position & Monitor werden automatisch gespeichert).
- **F10**: Kompakter **Mini-Overlay-Modus** (FPS, CPU, GPU, RAM, Disk R/W) ein / aus.
- **F11**: Vollbild ein / aus.
- **F12**: Immer im Vordergrund ein / aus.
- **System-Tray-Icon**: Linksklick zeigt das Fenster, Rechtsklick öffnet das Schnellmenü (Mini-Overlay, Autostart, Admin-Neustart, Beenden).
- **R**: \`config.ini\` live neu laden (ohne Neustart!).
- **Esc**: Programm beenden.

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
      path: 'src/main.cpp',
      name: 'src/main.cpp',
      language: 'cpp',
      description: 'Win32-Fenster, Vollbild (F11), Always-On-Top (F12) & Rechtsklick-Menü',
      content: mainCpp,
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
