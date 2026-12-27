import type {
  LhmDeviceKind,
  LhmDriveTempMatch,
  LhmGroupKind,
  LhmNode,
  LhmParseResult,
  LhmParsedSensor,
  TelemetryData,
} from '../types/monitor';

/**
 * Exact TypeScript port of TelemetryCollector::ParseLeadingFloat in cppProject.ts.
 */
export function parseLeadingFloat(val: string): number | null {
  let num = '';
  let seenDigit = false;
  for (let i = 0; i < val.length; i++) {
    const c = val[i];
    if ((c >= '0' && c <= '9') || c === '-' || c === ',' || c === '.') {
      if (c >= '0' && c <= '9') seenDigit = true;
      num += c === ',' ? '.' : c;
    } else if (seenDigit) {
      break;
    }
  }
  if (!seenDigit) return null;
  const parsed = Number.parseFloat(num);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Exact TypeScript port of TelemetryCollector::ToMegabytes in cppProject.ts.
 */
export function toMegabytes(v: number, vl: string): number {
  if (vl.includes('gb') || vl.includes('gib')) return v * 1024.0;
  if (vl.includes('kb') || vl.includes('kib')) return v / 1024.0;
  return v;
}

function extractUnit(rawValue: string): string {
  const trimmed = rawValue.trim();
  const match = trimmed.match(/^[+-]?\d+(?:[.,]\d+)?\s*(.*)$/);
  if (!match) return '';
  return match[1].trim();
}

function classifyDevice(
  textLower: string,
  imgLower: string,
  prevDev: LhmDeviceKind,
  prevName: string
): { dev: LhmDeviceKind; devName: string } {
  if (
    imgLower.includes('hdd') ||
    imgLower.includes('ssd') ||
    imgLower.includes('nvme') ||
    imgLower.includes('storage')
  ) {
    return { dev: 'hdd', devName: textLower };
  }
  if (
    imgLower.includes('cpu') ||
    textLower.includes('ryzen') ||
    textLower.includes('threadripper') ||
    textLower.includes('epyc')
  ) {
    return { dev: 'cpu', devName: textLower };
  }
  if (
    imgLower.includes('ati') ||
    imgLower.includes('amd') ||
    imgLower.includes('nvidia') ||
    imgLower.includes('intel') ||
    imgLower.includes('gpu')
  ) {
    if (
      textLower.includes('radeon') ||
      textLower.includes('geforce') ||
      textLower.includes('rtx') ||
      textLower.includes('gtx') ||
      textLower.includes('rx ') ||
      textLower.includes('arc ') ||
      textLower.includes('gpu') ||
      textLower.includes('amd') ||
      textLower.includes('nvidia')
    ) {
      return { dev: 'gpu', devName: textLower };
    }
  }
  if (imgLower.includes('mainboard')) {
    return { dev: 'mb', devName: textLower };
  }
  if (imgLower.includes('ram') || textLower === 'generic memory' || textLower === 'virtual memory') {
    if (prevDev === 'other') {
      return { dev: 'ram', devName: textLower };
    }
  }
  return { dev: prevDev, devName: prevName };
}

function classifyGroup(textLower: string, prevGroup: LhmGroupKind): LhmGroupKind {
  if (textLower === 'temperatures' || textLower === 'temperaturen') return 'temperatures';
  if (textLower === 'clocks' || textLower === 'taktraten' || textLower === 'takt') return 'clocks';
  if (textLower === 'voltages' || textLower === 'spannungen' || textLower === 'spannung') return 'voltages';
  if (textLower === 'load' || textLower === 'auslastung' || textLower === 'last') return 'load';
  if (textLower === 'powers' || textLower === 'leistungen' || textLower === 'leistung') return 'powers';
  if (textLower === 'fans' || textLower.includes('fter')) return 'fans';
  if (textLower === 'data' || textLower === 'daten') return 'data';
  if (textLower === 'controls' || textLower === 'steuerung' || textLower === 'steuerungen') return 'controls';
  return prevGroup;
}

interface InternalFlags {
  foundTemp: boolean;
  foundVramUsed: boolean;
  foundVramTotal: boolean;
  foundVramPct: boolean;
  foundGpuFanRpm: boolean;
  foundGpuFanPct: boolean;
  foundCpuVoltPreferred: boolean;
  foundVolt: boolean;
  foundFps: boolean;
  vramUsedMb: number;
  vramTotalMb: number;
  vramPct: number;
  gpuFanRpm: number;
  gpuFanPct: number;
  fps: number;
  driveTemps: LhmDriveTempMatch[];
}

export function buildLhmEndpointUrl(host: string, port: number): string {
  const cleanHost = (host || '127.0.0.1').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  const safePort = Math.max(1, Math.min(65535, Math.round(port || 8085)));
  const isIpv6 = cleanHost.includes(':') && !cleanHost.startsWith('[');
  const formattedHost = isIpv6 ? `[${cleanHost}]` : cleanHost;
  return `http://${formattedHost}:${safePort}/data.json`;
}

export function isValidLhmNode(input: unknown): input is LhmNode {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const obj = input as Record<string, unknown>;
  return 'Text' in obj || 'Children' in obj || 'Value' in obj;
}

/**
 * Parses an OpenHardwareMonitor / LibreHardwareMonitor data.json tree using the
 * exact same matching rules and priority logic as the generated C++ ApplyLhmTree().
 */
export function parseLhmTree(
  root: LhmNode,
  opts?: { lhmHttpEnabled?: boolean; gpuMaxFanRpm?: number }
): LhmParseResult {
  const lhmHttpEnabled = opts?.lhmHttpEnabled !== false;
  const gpuMaxFanRpm = opts?.gpuMaxFanRpm ?? 3000;

  const out: Partial<TelemetryData> & {
    cpuVoltageV?: number;
    gpuVoltageV?: number;
    cpuFanRpm?: number;
    gpuFanRpm?: number;
    gpuFanPct?: number;
    gpuVramUsedMb?: number;
  } = {};

  const flags: InternalFlags = {
    foundTemp: false,
    foundVramUsed: false,
    foundVramTotal: false,
    foundVramPct: false,
    foundGpuFanRpm: false,
    foundGpuFanPct: false,
    foundCpuVoltPreferred: false,
    foundVolt: false,
    foundFps: false,
    vramUsedMb: 0,
    vramTotalMb: 0,
    vramPct: 0,
    gpuFanRpm: 0,
    gpuFanPct: 0,
    fps: 0,
    driveTemps: [],
  };

  const sensors: LhmParsedSensor[] = [];
  const deviceCounts: Record<LhmDeviceKind, number> = {
    cpu: 0,
    gpu: 0,
    mb: 0,
    hdd: 0,
    ram: 0,
    other: 0,
  };

  let seq = 0;

  const walk = (
    node: LhmNode,
    deviceCtx: LhmDeviceKind,
    devNameCtx: string,
    devDisplayCtx: string,
    groupCtx: LhmGroupKind
  ) => {
    const text = typeof node.Text === 'string' ? node.Text : '';
    const rawValue = typeof node.Value === 'string' ? node.Value : '';
    const imgUrl = typeof node.ImageURL === 'string' ? node.ImageURL : '';
    const tl = text.toLowerCase();
    const img = imgUrl.toLowerCase();

    const { dev, devName } = classifyDevice(tl, img, deviceCtx, devNameCtx);
    const devDisplay = dev !== deviceCtx || devName !== devNameCtx ? text : devDisplayCtx;
    const grp = classifyGroup(tl, groupCtx);

    if (rawValue.trim().length > 0 && rawValue.trim() !== '-') {
      const v = parseLeadingFloat(rawValue);
      const vl = rawValue.toLowerCase();
      let mappedTarget: string | undefined;

      if (v !== null) {
        const isTemp = grp === 'temperatures' || vl.includes('°c') || vl.includes('\u00b0c');
        const isPower = grp === 'powers' || vl.includes(' w');
        const isMhz = grp === 'clocks' || vl.includes('mhz');
        const isMilliVolt = vl.includes('mv');
        const isShortVolt =
          vl.length >= 2 &&
          vl.endsWith('v') &&
          vl[vl.length - 2] >= '0' &&
          vl[vl.length - 2] <= '9';
        const isVolt = grp === 'voltages' || vl.includes(' v') || isMilliVolt || isShortVolt;
        const voltV = isMilliVolt ? v / 1000.0 : v;
        const isRpm = grp === 'fans' || vl.includes('rpm') || vl.includes('u/min');
        const isPct = grp === 'load' || grp === 'controls' || vl.includes('%');
        const isData =
          grp === 'data' ||
          vl.includes('mb') ||
          vl.includes('gb') ||
          vl.includes('mib') ||
          vl.includes('gib');

        if (dev === 'cpu') {
          if (
            isTemp &&
            (tl.includes('tctl') || tl.includes('package') || tl.includes('core average'))
          ) {
            out.cpuTempC = v;
            flags.foundTemp = true;
            mappedTarget = 'CPU Temp';
          } else if (isPower && tl.includes('package')) {
            out.cpuPowerW = v;
            mappedTarget = 'CPU Power';
          } else if (
            isMhz &&
            (tl.includes('cores (average)') || tl === 'cpu core #1' || tl === 'core #1')
          ) {
            out.cpuClockMhz = v;
            mappedTarget = 'CPU Takt';
          } else if (isVolt && voltV > 0.4 && voltV < 2.1) {
            const isCpuVoltExcluded =
              tl.includes('soc') ||
              tl.includes('uncore') ||
              tl.includes('vddio') ||
              tl.includes('misc') ||
              tl.includes('vddg') ||
              tl.includes('vddp') ||
              tl.includes('dram') ||
              tl.includes('mem') ||
              tl.includes('gpu') ||
              tl.includes('igpu');
            if (!isCpuVoltExcluded) {
              const hasVid = tl.includes('vid');
              const isPref =
                !hasVid &&
                (tl.includes('svi') ||
                  tl.includes('vcore') ||
                  tl.includes('cpu core') ||
                  tl.includes('core voltage') ||
                  tl.includes('vddcr_vdd') ||
                  tl.includes('vddcr vdd') ||
                  tl.includes('vddcr_cpu') ||
                  tl.includes('vddcr cpu'));
              const isVidPrimary =
                tl.includes('vid (avg') ||
                tl.includes('vid (average') ||
                tl.includes('vid (max') ||
                tl.includes('cpu core vid') ||
                tl.includes('core #1') ||
                tl === 'vid' ||
                tl === 'vid #1' ||
                tl.includes('cpu vdd') ||
                tl === 'core' ||
                tl === 'cpu';
              const isLastResortCpuVolt =
                grp === 'voltages' &&
                voltV > 0.6 &&
                voltV < 1.85 &&
                (out.cpuVoltageV ?? 0) <= 0.05;
              if (isPref) {
                out.cpuVoltageV = voltV;
                flags.foundCpuVoltPreferred = true;
                flags.foundVolt = true;
                mappedTarget = 'CPU Vcore';
              } else if (
                !flags.foundCpuVoltPreferred &&
                (isVidPrimary ||
                  (hasVid && (out.cpuVoltageV ?? 0) <= 0.05) ||
                  isLastResortCpuVolt)
              ) {
                out.cpuVoltageV = voltV;
                flags.foundVolt = true;
                mappedTarget = 'CPU VID/V';
              }
            }
          } else if (
            isRpm &&
            (tl.includes('cpu fan') || tl.includes('aio') || tl === 'fan #1')
          ) {
            out.cpuFanRpm = v;
            mappedTarget = 'CPU Lüfter';
          }
        } else if (dev === 'gpu') {
          if (isTemp && (tl.includes('hot spot') || tl.includes('junction'))) {
            out.gpuHotspotC = v;
            flags.foundTemp = true;
            mappedTarget = 'GPU Hotspot';
          } else if (
            isTemp &&
            (tl === 'gpu core' || tl === 'gpu temperature' || tl.includes('gpu core'))
          ) {
            out.gpuTempC = v;
            flags.foundTemp = true;
            mappedTarget = 'GPU Temp';
          } else if (
            isPower &&
            (tl.includes('package') || tl.includes('power') || tl.includes('board'))
          ) {
            out.gpuPowerW = v;
            mappedTarget = 'GPU Power';
          } else if (
            isMhz &&
            (tl === 'gpu memory' ||
              tl.includes('memory clock') ||
              tl.includes('vram clock') ||
              (tl.includes('memory') && !tl.includes('controller')))
          ) {
            out.gpuMemClockMhz = v;
            mappedTarget = 'VRAM Takt';
          } else if (
            isMhz &&
            (tl === 'gpu core' || tl === 'gpu clock' || tl.includes('gpu core'))
          ) {
            out.gpuClockMhz = v;
            mappedTarget = 'GPU Takt';
          } else if (isVolt && voltV > 0.35 && voltV < 2.0) {
            const isGpuVoltExc =
              tl.includes('mem') ||
              tl.includes('vram') ||
              tl.includes('soc') ||
              tl.includes('12v') ||
              tl.includes('3.3v') ||
              tl.includes('5v');
            if (
              !isGpuVoltExc &&
              (tl.includes('gpu core') ||
                tl.includes('core voltage') ||
                tl.includes('gpu voltage') ||
                tl.includes('vddgfx') ||
                tl.includes('vddc') ||
                tl.includes('gpu vdd') ||
                (grp === 'voltages' && (tl === 'gpu' || tl === 'core' || tl === 'vcore')))
            ) {
              out.gpuVoltageV = voltV;
              flags.foundVolt = true;
              mappedTarget = 'GPU Spannung';
            }
          } else if (isRpm && (grp === 'fans' || tl.includes('fan') || tl === 'gpu')) {
            flags.foundGpuFanRpm = true;
            flags.gpuFanRpm = Math.max(flags.gpuFanRpm, v);
            mappedTarget = 'GPU Lüfter RPM';
          } else if (grp === 'controls' && isPct && (tl.includes('fan') || tl === 'gpu')) {
            flags.foundGpuFanPct = true;
            flags.gpuFanPct = Math.max(flags.gpuFanPct, v);
            mappedTarget = 'GPU Lüfter %';
          } else if (isPct && (tl === 'gpu core' || tl === 'd3d 3d')) {
            out.gpuLoad = v;
            mappedTarget = 'GPU Last';
          } else if (
            isPct &&
            grp === 'load' &&
            (tl === 'gpu memory' ||
              (!tl.includes('memory controller') && tl.includes('gpu memory')))
          ) {
            flags.foundVramPct = true;
            flags.vramPct = v;
            mappedTarget = 'VRAM %';
          } else if (isData) {
            const isDedicatedUsed =
              tl === 'gpu memory used' ||
              tl === 'd3d dedicated memory used' ||
              (tl.includes('memory used') &&
                !tl.includes('shared') &&
                !tl.includes('system'));
            const isDedicatedTotal =
              tl === 'gpu memory total' ||
              (tl.includes('memory total') && !tl.includes('shared'));
            if (isDedicatedUsed) {
              const mb = toMegabytes(v, vl);
              if (mb > 0.0) {
                if (!flags.foundVramUsed || tl === 'gpu memory used') {
                  flags.vramUsedMb = mb;
                  flags.foundVramUsed = true;
                  mappedTarget = 'VRAM Belegt';
                }
              }
            } else if (isDedicatedTotal) {
              const mb = toMegabytes(v, vl);
              if (mb > 256.0) {
                flags.vramTotalMb = mb;
                flags.foundVramTotal = true;
                mappedTarget = 'VRAM Gesamt';
              }
            }
          }
        } else if (dev === 'mb') {
          if (
            isTemp &&
            (tl.includes('motherboard') ||
              tl === 'system' ||
              tl === 'temperature #1' ||
              tl.includes('cpu socket'))
          ) {
            out.boardTempC = v;
            flags.foundTemp = true;
            mappedTarget = 'Board Temp';
          } else if (
            isVolt &&
            voltV > 0.4 &&
            voltV < 1.9 &&
            !flags.foundCpuVoltPreferred
          ) {
            const isMbVoltExc =
              tl.includes('soc') ||
              tl.includes('gpu') ||
              tl.includes('dram') ||
              tl.includes('mem') ||
              tl.includes('vtt') ||
              tl.includes('pll') ||
              tl.includes('avcc') ||
              tl.includes('vsb') ||
              tl.includes('vbat') ||
              tl.includes('3v') ||
              tl.includes('5v') ||
              tl.includes('12v') ||
              tl.includes('vid');
            if (
              !isMbVoltExc &&
              (tl.includes('vcore') ||
                tl.includes('cpu core') ||
                tl.includes('core voltage') ||
                tl.includes('vddcr_vdd') ||
                tl.includes('vddcr vdd') ||
                tl.includes('vddcr_cpu') ||
                tl.includes('vddcr cpu') ||
                tl.includes('cpu vdd'))
            ) {
              out.cpuVoltageV = voltV;
              flags.foundCpuVoltPreferred = true;
              flags.foundVolt = true;
              mappedTarget = 'CPU Vcore (MB)';
            }
          } else if (
            isRpm &&
            (out.cpuFanRpm ?? 0) <= 0.0 &&
            (tl.includes('cpu') || tl === 'fan #1')
          ) {
            out.cpuFanRpm = v;
            mappedTarget = 'CPU Lüfter (MB)';
          }
        } else if (dev === 'hdd') {
          if (
            isTemp &&
            v >= 1.0 &&
            v <= 110.0 &&
            !tl.includes('warning') &&
            !tl.includes('critical') &&
            !tl.includes('threshold')
          ) {
            const isPreferred =
              tl === 'temperature' ||
              tl.includes('composite') ||
              tl === 'temperature #1' ||
              tl === 'temperatur';
            const existing = flags.driveTemps.find((dt) => dt.name === devName);
            if (existing) {
              if (!existing.preferred || isPreferred) {
                existing.tempC = v;
                existing.preferred = existing.preferred || isPreferred;
              }
            } else {
              flags.driveTemps.push({ name: devName, tempC: v, preferred: isPreferred });
            }
            mappedTarget = 'Laufwerk Temp';
          }
        } else if (dev === 'ram') {
          if (isPct && (tl === 'memory' || tl === 'arbeitsspeicher')) {
            out.ramLoad = v;
            mappedTarget = 'RAM Last';
          } else if (isData && (tl === 'memory used' || tl === 'used memory')) {
            out.ramUsedMb = toMegabytes(v, vl);
            mappedTarget = 'RAM Belegt';
          } else if (isData && (tl === 'memory available' || tl === 'available memory')) {
            out.ramFreeMb = toMegabytes(v, vl);
            mappedTarget = 'RAM Frei';
          }
        }

        if (
          vl.includes('fps') ||
          tl.includes('framerate') ||
          tl.includes('frame rate') ||
          tl === 'fps'
        ) {
          if (v > 0.0 && v < 2000.0) {
            flags.foundFps = true;
            flags.fps = Math.max(flags.fps, v);
            mappedTarget = mappedTarget ? `${mappedTarget} · FPS` : 'FPS';
          }
        }
      }

      // Skip pure group/container rows that don't carry a sensor reading
      const isLeaf = !Array.isArray(node.Children) || node.Children.length === 0;
      if (isLeaf || rawValue.trim().length > 0) {
        deviceCounts[dev] += 1;
        sensors.push({
          id: node.SensorId || `lhm-${seq++}-${dev}-${grp}`,
          deviceKind: dev,
          deviceName: devDisplay || (dev === 'other' ? 'System' : dev.toUpperCase()),
          group: grp,
          text: text || 'Sensor',
          rawValue,
          numericValue: v,
          unit: extractUnit(rawValue),
          min: typeof node.Min === 'string' && node.Min.trim() ? node.Min : undefined,
          max: typeof node.Max === 'string' && node.Max.trim() ? node.Max : undefined,
          imageUrl: imgUrl || undefined,
          mappedTarget,
        });
      }
    }

    if (Array.isArray(node.Children)) {
      for (const ch of node.Children) {
        if (ch && typeof ch === 'object') {
          walk(ch, dev, devName, devDisplay, grp);
        }
      }
    }
  };

  walk(root, 'other', '', root.Text || 'System', 'other');

  if (flags.foundTemp) out.hasLiveTempSensor = true;
  if (flags.foundVramUsed && flags.vramUsedMb > 0.0) {
    out.gpuVramUsedMb = flags.vramUsedMb;
  } else if (flags.foundVramPct && flags.vramPct > 0.0 && flags.vramTotalMb > 0.0) {
    out.gpuVramUsedMb = (flags.vramPct / 100.0) * flags.vramTotalMb;
  }
  if (flags.foundGpuFanRpm) {
    out.gpuFanRpm = flags.gpuFanRpm;
  }
  if (flags.foundGpuFanPct) {
    out.gpuFanPct = flags.gpuFanPct;
    if ((out.gpuFanRpm ?? 0) <= 0.0 && flags.gpuFanPct > 0.5 && gpuMaxFanRpm > 0.0) {
      out.gpuFanRpm = (flags.gpuFanPct / 100.0) * gpuMaxFanRpm;
    }
  }
  if (flags.foundFps && flags.fps > 0.0) {
    out.fps = flags.fps;
    out.frametimeMs = 1000.0 / flags.fps;
  }

  const foundAny =
    flags.foundTemp ||
    flags.foundVramUsed ||
    flags.foundGpuFanRpm ||
    flags.foundGpuFanPct ||
    flags.foundVolt ||
    flags.foundFps ||
    flags.driveTemps.length > 0;

  let diagSensorBridge: string;
  if (foundAny) {
    diagSensorBridge = (out.cpuVoltageV ?? 0) > 0.05 ? 'LHM OK' : 'LHM OK (ohne V)';
  } else if (!lhmHttpEnabled) {
    diagSensorBridge = 'AUS (deaktiviert)';
  } else {
    diagSensorBridge = 'AUS (LHM/HWiNFO nicht aktiv)';
  }

  const diagGpuBackend = flags.foundTemp ? 'LHM' : 'PDH/DXGI';
  const fpsSource = flags.foundFps && flags.fps > 0 ? 'LHM' : '';

  out.diagSensorBridge = diagSensorBridge;
  out.diagGpuBackend = diagGpuBackend;
  if (fpsSource) out.fpsSource = fpsSource;

  const matchedCount = sensors.filter((s) => Boolean(s.mappedTarget)).length;

  return {
    rootTitle: typeof root.Text === 'string' && root.Text.trim() ? root.Text.trim() : 'Sensor',
    sensors,
    matchedCount,
    deviceCounts,
    mappedTelemetry: out,
    driveTemps: flags.driveTemps,
    lhmFps: flags.foundFps ? flags.fps : 0,
    foundAny,
    hasLiveTempSensor: flags.foundTemp,
    diagSensorBridge,
    diagGpuBackend,
    fpsSource,
    gpuVramTotalMb: flags.foundVramTotal ? flags.vramTotalMb : undefined,
    gpuFanFromSensor: flags.foundGpuFanRpm || flags.foundGpuFanPct,
  };
}

export function parseLhmJsonText(
  jsonText: string,
  opts?: { lhmHttpEnabled?: boolean; gpuMaxFanRpm?: number }
): { ok: true; result: LhmParseResult } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (err) {
    return {
      ok: false,
      error: `Ungültiges JSON: ${err instanceof Error ? err.message : 'Syntaxfehler'}`,
    };
  }
  if (!isValidLhmNode(parsed)) {
    return {
      ok: false,
      error: 'Kein gültiges OpenHardwareMonitor / LibreHardwareMonitor data.json (Objekt mit Text/Children erwartet).',
    };
  }
  return { ok: true, result: parseLhmTree(parsed, opts) };
}
