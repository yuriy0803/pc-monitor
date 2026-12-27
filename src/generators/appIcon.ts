/**
 * Generates a crisp, multi-resolution Windows .ico file (16, 32, 48, 64 px)
 * using 32-bit uncompressed BGRA DIB frames (supported natively by Windows,
 * MSVC rc.exe, MinGW windres, Explorer, Taskbar, and System Tray).
 */

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function mixRgb(
  r1: number, g1: number, b1: number,
  r2: number, g2: number, b2: number,
  t: number
): [number, number, number] {
  const k = clamp01(t);
  return [lerp(r1, r2, k), lerp(g1, g2, k), lerp(b1, b2, k)];
}

/** Signed distance to rounded rectangle centered at (0,0) with half-size (hw, hh) and corner radius r */
function sdRoundedBox(px: number, py: number, hw: number, hh: number, r: number): number {
  const qx = Math.abs(px) - hw + r;
  const qy = Math.abs(py) - hh + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

/** Distance from point p to segment a->b */
function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  const t = lenSq > 1e-6 ? clamp01((wx * vx + wy * vy) / lenSq) : 0;
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

function sampleIconPixel(nx: number, ny: number): [number, number, number, number] {
  // Coordinates in [-1, 1], origin at center, +Y down
  const boxDist = sdRoundedBox(nx, ny, 0.91, 0.91, 0.34);
  if (boxDist > 0.04) return [0, 0, 0, 0];

  const bodyAlpha = 1 - smoothstep(-0.02, 0.02, boxDist);

  // Dark obsidian background with subtle top-left radial highlight
  const glowDist = Math.hypot(nx + 0.15, ny + 0.35);
  const topGrad = clamp01(1 - glowDist * 0.85);
  let r = lerp(10, 26, topGrad);
  let g = lerp(14, 38, topGrad);
  let b = lerp(22, 56, topGrad);

  // Crisp subtle metallic border ring around squircle
  const borderMask = 1 - smoothstep(0.0, 0.045, Math.abs(boxDist + 0.03));
  const rimMix = clamp01((-ny + 0.8) * 0.55);
  const [br, bg, bb] = mixRgb(42, 62, 88, 56, 189, 248, rimMix * 0.75);
  r = lerp(r, br, borderMask * 0.75);
  g = lerp(g, bg, borderMask * 0.75);
  b = lerp(b, bb, borderMask * 0.75);

  // Gauge geometry: centered slightly up, 270 deg sweep from 135 deg (bottom-left) clockwise to 45 deg (bottom-right)
  const gcx = 0.0;
  const gcy = 0.04;
  const gx = nx - gcx;
  const gy = ny - gcy;
  const rad = Math.hypot(gx, gy);
  const ringR = 0.56;
  const ringHalfW = 0.11;

  // Angle measured clockwise from 135 deg (bottom-left), range [0, 1] across 270 deg
  let deg = (Math.atan2(gy, gx) * 180) / Math.PI; // -180..180
  if (deg < 0) deg += 360;
  let sweep = (deg - 135 + 360) % 360; // 0 at bottom-left, 90 left-top, 180 top-right, 270 bottom-right
  const progress = 0.74;

  // Rounded caps at start (sweep=0), active end (sweep=270*progress), track end (sweep=270)
  const capDist = (angDeg: number) => {
    const a = (angDeg * Math.PI) / 180;
    return Math.hypot(gx - Math.cos(a) * ringR, gy - Math.sin(a) * ringR);
  };

  const onTrackArc = sweep <= 270;
  const trackDist = onTrackArc
    ? Math.abs(rad - ringR)
    : Math.min(capDist(135), capDist(45));
  const trackAlpha = 1 - smoothstep(ringHalfW - 0.025, ringHalfW + 0.02, trackDist);
  if (trackAlpha > 0) {
    r = lerp(r, 34, trackAlpha);
    g = lerp(g, 50, trackAlpha);
    b = lerp(b, 72, trackAlpha);
  }

  // Active colored arc (cyan -> emerald -> amber tip)
  const endDeg = 135 + 270 * progress;
  const inActiveArc = sweep <= 270 * progress;
  const activeDist = inActiveArc
    ? Math.abs(rad - ringR)
    : Math.min(capDist(135), capDist(endDeg));
  const activeAlpha = 1 - smoothstep(ringHalfW - 0.025, ringHalfW + 0.02, activeDist);

  // Soft outer glow around active arc
  const glowAlpha = Math.exp(-Math.pow(Math.max(0, activeDist - ringHalfW * 0.5) / 0.16, 2)) * 0.30;
  const normSweep = clamp01(sweep / (270 * progress));
  const [ar, ag, ab] = normSweep < 0.72
    ? mixRgb(34, 211, 238, 52, 211, 153, normSweep / 0.72)
    : mixRgb(52, 211, 153, 251, 191, 36, (normSweep - 0.72) / 0.28);

  if (glowAlpha > 0.005) {
    r = Math.min(255, r + ar * glowAlpha);
    g = Math.min(255, g + ag * glowAlpha);
    b = Math.min(255, b + ab * glowAlpha);
  }
  if (activeAlpha > 0) {
    r = lerp(r, ar, activeAlpha);
    g = lerp(g, ag, activeAlpha);
    b = lerp(b, ab, activeAlpha);
  }

  // Speedometer needle pointing toward active arc tip
  const needleAng = (endDeg * Math.PI) / 180;
  const nLen = 0.43;
  const nDist = distToSegment(gx, gy, 0, 0, Math.cos(needleAng) * nLen, Math.sin(needleAng) * nLen);
  const needleAlpha = 1 - smoothstep(0.032, 0.056, nDist);
  if (needleAlpha > 0) {
    r = lerp(r, 235, needleAlpha);
    g = lerp(g, 248, needleAlpha);
    b = lerp(b, 255, needleAlpha);
  }

  // Center pivot hub
  const hubDist = Math.hypot(gx, gy);
  const hubOuter = 1 - smoothstep(0.11, 0.135, hubDist);
  const hubInner = 1 - smoothstep(0.052, 0.075, hubDist);
  if (hubOuter > 0) {
    r = lerp(r, 34, hubOuter);
    g = lerp(g, 211, hubOuter);
    b = lerp(b, 238, hubOuter);
  }
  if (hubInner > 0) {
    r = lerp(r, 240, hubInner);
    g = lerp(g, 250, hubInner);
    b = lerp(b, 255, hubInner);
  }

  // Small crisp status pill/bar at bottom gap
  const barDist = sdRoundedBox(nx, ny - 0.56, 0.24, 0.055, 0.055);
  const barAlpha = 1 - smoothstep(-0.015, 0.02, barDist);
  if (barAlpha > 0) {
    const [pr, pg, pb] = mixRgb(34, 211, 238, 52, 211, 153, clamp01((nx + 0.24) / 0.48));
    r = lerp(r, pr, barAlpha);
    g = lerp(g, pg, barAlpha);
    b = lerp(b, pb, barAlpha);
  }

  return [r, g, b, bodyAlpha * 255];
}

function renderDibFrame(size: number): Uint8Array {
  const xorSize = size * size * 4;
  const andRowStride = Math.ceil(size / 32) * 4;
  const andSize = andRowStride * size;
  const headerSize = 40;
  const buf = new Uint8Array(headerSize + xorSize + andSize);
  const dv = new DataView(buf.buffer);

  // BITMAPINFOHEADER
  dv.setUint32(0, 40, true);          // biSize
  dv.setInt32(4, size, true);         // biWidth
  dv.setInt32(8, size * 2, true);     // biHeight (XOR + AND)
  dv.setUint16(12, 1, true);          // biPlanes
  dv.setUint16(14, 32, true);         // biBitCount
  dv.setUint32(16, 0, true);          // biCompression (BI_RGB)
  dv.setUint32(20, xorSize + andSize, true); // biSizeImage

  // 3x3 supersampling for crisp edges even at 16x16
  const samples = size <= 32 ? 4 : 3;
  const invSamples = 1 / (samples * samples);

  for (let y = 0; y < size; y++) {
    // BMP pixel rows are bottom-up
    const dibY = size - 1 - y;
    for (let x = 0; x < size; x++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const px = ((x + (sx + 0.5) / samples) / size) * 2 - 1;
          const py = ((y + (sy + 0.5) / samples) / size) * 2 - 1;
          const [r, g, b, a] = sampleIconPixel(px, py);
          const w = a / 255;
          sr += r * w;
          sg += g * w;
          sb += b * w;
          sa += a;
        }
      }
      const alpha = Math.round(clamp01((sa * invSamples) / 255) * 255);
      const outIdx = headerSize + (dibY * size + x) * 4;
      if (alpha > 0 && sa > 0) {
        const wSum = sa / 255;
        buf[outIdx + 0] = Math.min(255, Math.round(sb / wSum)); // B
        buf[outIdx + 1] = Math.min(255, Math.round(sg / wSum)); // G
        buf[outIdx + 2] = Math.min(255, Math.round(sr / wSum)); // R
        buf[outIdx + 3] = alpha;                                // A
      }
      // AND mask bit (1 = transparent for legacy fallback)
      if (alpha < 16) {
        const byteIdx = headerSize + xorSize + dibY * andRowStride + (x >> 3);
        buf[byteIdx] |= 0x80 >> (x & 7);
      }
    }
  }
  return buf;
}

export function generateAppIconIco(): Uint8Array {
  const sizes = [16, 32, 48, 64];
  const frames = sizes.map((s) => ({ size: s, data: renderDibFrame(s) }));
  const headerSize = 6 + frames.length * 16;
  const totalSize = headerSize + frames.reduce((acc, f) => acc + f.data.length, 0);

  const out = new Uint8Array(totalSize);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, 0, true);             // Reserved
  dv.setUint16(2, 1, true);             // Type = 1 (ICO)
  dv.setUint16(4, frames.length, true); // Count

  let offset = headerSize;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const entryOff = 6 + i * 16;
    out[entryOff + 0] = f.size >= 256 ? 0 : f.size; // Width
    out[entryOff + 1] = f.size >= 256 ? 0 : f.size; // Height
    out[entryOff + 2] = 0;                          // ColorCount
    out[entryOff + 3] = 0;                          // Reserved
    dv.setUint16(entryOff + 4, 1, true);            // Planes
    dv.setUint16(entryOff + 6, 32, true);           // BitCount
    dv.setUint32(entryOff + 8, f.data.length, true);// BytesInRes
    dv.setUint32(entryOff + 12, offset, true);      // ImageOffset
    out.set(f.data, offset);
    offset += f.data.length;
  }
  return out;
}
