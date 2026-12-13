import { zlibSync } from 'fflate';
import { HOST_CATALOG_STATS, HOST_MAP, MIRROR_HOSTS, type HostCategory } from './hosts-registry';

export interface OgPngCardContent {
  kicker: string;
  headline: string;
  subheadline: string;
  badge: string;
  metrics: Array<{ label: string; value: string }>;
  footerLeft: string;
  footerRight: string;
  accent?: 'blue' | 'emerald' | 'amber' | 'sky';
}

export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

const PALETTE_RGB: ReadonlyArray<readonly [number, number, number]> = [
  [11, 14, 20],    // 0: #0B0E14 outer background
  [16, 19, 25],    // 1: #101319 main card
  [23, 27, 36],    // 2: #171B24 inner panel
  [35, 39, 50],    // 3: #232732 hairline border
  [29, 78, 216],   // 4: #1D4ED8 deep blue
  [37, 99, 235],   // 5: #2563EB primary blue
  [59, 130, 246],  // 6: #3B82F6 bright blue
  [96, 165, 250],  // 7: #60A5FA sky accent
  [52, 211, 153],  // 8: #34D399 emerald accent
  [251, 191, 36],  // 9: #FBBF24 amber accent
  [255, 255, 255], // 10: #FFFFFF crisp white
  [241, 245, 249], // 11: #F1F5F9 slate-100
  [203, 213, 225], // 12: #CBD5E1 slate-300
  [148, 163, 184], // 13: #94A3B8 slate-400
  [100, 116, 139], // 14: #64748B slate-500
  [20, 30, 52],    // 15: #141E34 subtle grid highlight
];

const FONT_5X7: Record<string, readonly number[]> = {
  ' ': [0, 0, 0, 0, 0, 0, 0],
  '!': [4, 4, 4, 4, 4, 0, 4],
  '"': [10, 10, 4, 0, 0, 0, 0],
  '#': [10, 31, 10, 10, 31, 10, 0],
  '&': [12, 18, 20, 8, 21, 18, 13],
  "'": [4, 4, 8, 0, 0, 0, 0],
  '(': [2, 4, 8, 8, 8, 4, 2],
  ')': [8, 4, 2, 2, 2, 4, 8],
  '*': [0, 10, 4, 31, 4, 10, 0],
  '+': [0, 4, 4, 31, 4, 4, 0],
  ',': [0, 0, 0, 0, 4, 4, 8],
  '-': [0, 0, 0, 31, 0, 0, 0],
  '.': [0, 0, 0, 0, 0, 12, 12],
  '/': [1, 2, 2, 4, 8, 8, 16],
  ':': [0, 12, 12, 0, 12, 12, 0],
  '=': [0, 0, 31, 0, 31, 0, 0],
  '>': [16, 8, 4, 2, 4, 8, 16],
  '<': [2, 4, 8, 16, 8, 4, 2],
  '%': [25, 25, 2, 4, 8, 19, 19],
  '·': [0, 0, 0, 12, 12, 0, 0],
  '0': [14, 17, 19, 21, 25, 17, 14],
  '1': [4, 12, 4, 4, 4, 4, 14],
  '2': [14, 17, 1, 2, 4, 8, 31],
  '3': [31, 2, 4, 2, 1, 17, 14],
  '4': [2, 6, 10, 18, 31, 2, 2],
  '5': [31, 16, 30, 1, 1, 17, 14],
  '6': [6, 8, 16, 30, 17, 17, 14],
  '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14],
  '9': [14, 17, 17, 15, 1, 2, 12],
  A: [14, 17, 17, 31, 17, 17, 17],
  B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14],
  D: [28, 18, 17, 17, 17, 18, 28],
  E: [31, 16, 16, 30, 16, 16, 31],
  F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15],
  H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 18, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17],
  L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17],
  N: [17, 25, 21, 19, 17, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13],
  R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30],
  T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 27, 17],
  X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4],
  Z: [31, 1, 2, 4, 8, 16, 31],
  a: [0, 0, 14, 1, 15, 17, 15],
  b: [16, 16, 30, 17, 17, 17, 30],
  c: [0, 0, 14, 17, 16, 17, 14],
  d: [1, 1, 15, 17, 17, 17, 15],
  e: [0, 0, 14, 17, 31, 16, 14],
  f: [6, 9, 8, 28, 8, 8, 8],
  g: [0, 0, 15, 17, 15, 1, 14],
  h: [16, 16, 30, 17, 17, 17, 17],
  i: [4, 0, 12, 4, 4, 4, 14],
  j: [2, 0, 6, 2, 2, 18, 12],
  k: [16, 16, 18, 20, 24, 20, 18],
  l: [12, 4, 4, 4, 4, 4, 14],
  m: [0, 0, 26, 21, 21, 17, 17],
  n: [0, 0, 30, 17, 17, 17, 17],
  o: [0, 0, 14, 17, 17, 17, 14],
  p: [0, 0, 30, 17, 30, 16, 16],
  q: [0, 0, 15, 17, 15, 1, 1],
  r: [0, 0, 22, 24, 16, 16, 16],
  s: [0, 0, 15, 16, 14, 1, 30],
  t: [8, 8, 28, 8, 8, 9, 6],
  u: [0, 0, 17, 17, 17, 19, 13],
  v: [0, 0, 17, 17, 17, 10, 4],
  w: [0, 0, 17, 17, 21, 21, 10],
  x: [0, 0, 17, 10, 4, 10, 17],
  y: [0, 0, 17, 17, 15, 1, 14],
  z: [0, 0, 31, 2, 4, 8, 31],
};

function sanitizeAscii(input: string): string {
  return input
    .replace(/→/g, '->')
    .replace(/↔/g, '<->')
    .replace(/—|–/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/×/g, 'x')
    .replace(/[^\x20-\x7E·]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function accentIdx(accent?: OgPngCardContent['accent']): number {
  switch (accent) {
    case 'emerald':
      return 8;
    case 'amber':
      return 9;
    case 'sky':
      return 7;
    default:
      return 6;
  }
}

function fillRect(
  buf: Uint8Array,
  x: number,
  y: number,
  w: number,
  h: number,
  colorIdx: number
) {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(OG_IMAGE_WIDTH, Math.floor(x + w));
  const y1 = Math.min(OG_IMAGE_HEIGHT, Math.floor(y + h));
  for (let py = y0; py < y1; py += 1) {
    const rowOffset = py * OG_IMAGE_WIDTH;
    buf.fill(colorIdx, rowOffset + x0, rowOffset + x1);
  }
}

function drawRoundedPanel(
  buf: Uint8Array,
  x: number,
  y: number,
  w: number,
  h: number,
  fillIdx: number,
  borderIdx: number
) {
  fillRect(buf, x, y, w, h, borderIdx);
  fillRect(buf, x + 2, y + 2, w - 4, h - 4, fillIdx);
  // Subtle chamfered corner cutouts
  fillRect(buf, x, y, 3, 3, 0);
  fillRect(buf, x + w - 3, y, 3, 3, 0);
  fillRect(buf, x, y + h - 3, 3, 3, 0);
  fillRect(buf, x + w - 3, y + h - 3, 3, 3, 0);
}

function drawBitmapText(
  buf: Uint8Array,
  text: string,
  x: number,
  y: number,
  scale: number,
  colorIdx: number,
  maxWidth?: number
): number {
  const clean = sanitizeAscii(text);
  const step = 6 * scale;
  let cursorX = x;
  for (const ch of clean) {
    if (maxWidth && cursorX + 5 * scale > x + maxWidth) break;
    const rows = FONT_5X7[ch] || FONT_5X7[ch.toUpperCase()] || FONT_5X7[' '];
    for (let r = 0; r < 7; r += 1) {
      const bits = rows[r];
      if (!bits) continue;
      for (let c = 0; c < 5; c += 1) {
        if ((bits >> (4 - c)) & 1) {
          fillRect(buf, cursorX + c * scale, y + r * scale, scale, scale, colorIdx);
        }
      }
    }
    cursorX += step;
  }
  return cursorX;
}

function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = sanitizeAscii(text).split(' ').filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w.slice(0, maxChars);
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return out;
}

export function renderOgPngBuffer(content: OgPngCardContent): Uint8Array {
  const canvas = new Uint8Array(OG_IMAGE_WIDTH * OG_IMAGE_HEIGHT);
  canvas.fill(0);

  // Subtle background grid
  for (let gx = 48; gx < OG_IMAGE_WIDTH; gx += 48) {
    fillRect(canvas, gx, 0, 1, OG_IMAGE_HEIGHT, 15);
  }
  for (let gy = 48; gy < OG_IMAGE_HEIGHT; gy += 48) {
    fillRect(canvas, 0, gy, OG_IMAGE_WIDTH, 1, 15);
  }

  // Main container card
  drawRoundedPanel(canvas, 44, 40, OG_IMAGE_WIDTH - 88, OG_IMAGE_HEIGHT - 80, 1, 3);

  const acc = accentIdx(content.accent);
  // Top accent bar inside card
  fillRect(canvas, 46, 42, OG_IMAGE_WIDTH - 92, 6, acc);

  // Brand mark square + VZ SHARES header
  fillRect(canvas, 84, 78, 44, 44, 5);
  fillRect(canvas, 96, 90, 8, 8, 10);
  fillRect(canvas, 110, 90, 8, 8, 10);
  fillRect(canvas, 103, 106, 8, 8, 10);
  drawBitmapText(canvas, 'VZ SHARES', 146, 84, 3, 10, 420);
  drawBitmapText(canvas, 'SHARES.VZ.GAY', 146, 110, 2, 13, 420);

  // Top-right badge
  const badgeClean = sanitizeAscii(content.badge).slice(0, 26);
  const badgeW = Math.max(180, badgeClean.length * 12 + 36);
  drawRoundedPanel(canvas, OG_IMAGE_WIDTH - 84 - badgeW, 78, badgeW, 44, 2, acc);
  drawBitmapText(canvas, badgeClean, OG_IMAGE_WIDTH - 84 - badgeW + 18, 93, 2, acc, badgeW - 32);

  // Kicker
  drawBitmapText(canvas, content.kicker.toUpperCase(), 84, 162, 2, acc, 1020);

  // Headline (scale 5 -> 35px glyph height)
  const headLines = wrapLines(content.headline, 32, 2);
  headLines.forEach((line, idx) => {
    drawBitmapText(canvas, line, 84, 198 + idx * 52, 5, 10, 1030);
  });

  // Subheadline
  const subStartY = 198 + headLines.length * 52 + 16;
  const subLines = wrapLines(content.subheadline, 76, 2);
  subLines.forEach((line, idx) => {
    drawBitmapText(canvas, line, 84, subStartY + idx * 24, 2, 12, 1030);
  });

  // 3 Metric boxes strip
  const boxY = 398;
  const boxGap = 20;
  const boxW = Math.floor((OG_IMAGE_WIDTH - 168 - boxGap * 2) / 3);
  content.metrics.slice(0, 3).forEach((m, i) => {
    const bx = 84 + i * (boxW + boxGap);
    drawRoundedPanel(canvas, bx, boxY, boxW, 96, 2, 3);
    drawBitmapText(canvas, m.label.toUpperCase(), bx + 20, boxY + 20, 2, 13, boxW - 36);
    drawBitmapText(canvas, m.value, bx + 20, boxY + 50, 3, 10, boxW - 36);
  });

  // Footer strip
  fillRect(canvas, 84, 522, OG_IMAGE_WIDTH - 168, 1, 3);
  drawBitmapText(canvas, content.footerLeft, 84, 540, 2, 13, 620);
  const rightClean = sanitizeAscii(content.footerRight);
  const rightX = Math.max(700, OG_IMAGE_WIDTH - 84 - rightClean.length * 12);
  drawBitmapText(canvas, rightClean, rightX, 540, 2, 14, 420);

  // Build raw scanlines (filter type 0 before each row)
  const raw = new Uint8Array(OG_IMAGE_HEIGHT * (1 + OG_IMAGE_WIDTH));
  for (let y = 0; y < OG_IMAGE_HEIGHT; y += 1) {
    const dst = y * (1 + OG_IMAGE_WIDTH);
    raw[dst] = 0;
    raw.set(canvas.subarray(y * OG_IMAGE_WIDTH, (y + 1) * OG_IMAGE_WIDTH), dst + 1);
  }
  const compressed = zlibSync(raw, { level: 6 });

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, OG_IMAGE_WIDTH, false);
  ihdrView.setUint32(4, OG_IMAGE_HEIGHT, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 3; // indexed-color
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const plte = new Uint8Array(PALETTE_RGB.length * 3);
  PALETTE_RGB.forEach(([r, g, b], idx) => {
    plte[idx * 3] = r;
    plte[idx * 3 + 1] = g;
    plte[idx * 3 + 2] = b;
  });

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdrChunk = makeChunk('IHDR', ihdr);
  const plteChunk = makeChunk('PLTE', plte);
  const idatChunk = makeChunk('IDAT', compressed);
  const iendChunk = makeChunk('IEND', new Uint8Array(0));

  const out = new Uint8Array(
    sig.length + ihdrChunk.length + plteChunk.length + idatChunk.length + iendChunk.length
  );
  let offset = 0;
  for (const part of [sig, ihdrChunk, plteChunk, idatChunk, iendChunk]) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const CATEGORY_OG_LABELS: Record<HostCategory, string> = {
  file: 'General File Hosting',
  temp: 'Temporary Ephemeral Mirrors',
  image: 'Image & Screenshot Hosts',
  video: 'Video Streaming & Media',
  multi: 'Multi-Mirror & Cloud Aggregators',
};

export function resolveOgCardContent(params: URLSearchParams): OgPngCardContent {
  const type = (params.get('type') || 'brand').toLowerCase();
  const hostId = (params.get('host') || '').trim();
  const cat = (params.get('cat') || '').trim() as HostCategory;

  if (type === 'mirror' && hostId && HOST_MAP[hostId]) {
    const host = HOST_MAP[hostId];
    return {
      kicker: `MIRROR ENDPOINT · ${host.domain}`,
      headline: `${host.name} on VZ Shares`,
      subheadline: `Parallel distribution with Auto-Failover, Cron Link-Checker, and .vz* package protection.`,
      badge: host.directBrowserCors ? 'ZERO-HOP CORS' : host.liveConnector ? 'DIRECT PARALLEL' : 'CATALOG MIRROR',
      accent: host.directBrowserCors ? 'emerald' : 'blue',
      metrics: [
        { label: 'Max File Size', value: host.maxSizeLabel },
        { label: 'Retention', value: host.retention.slice(0, 16) },
        { label: 'API Key Mode', value: host.apiMode === 'no' ? 'No Key' : host.apiMode === 'optional' ? 'Optional' : 'Required' },
      ],
      footerLeft: `shares.vz.gay/hosts/${host.id}`,
      footerRight: 'galbay · vz.gay',
    };
  }

  if (type === 'category' && cat && CATEGORY_OG_LABELS[cat]) {
    const count = MIRROR_HOSTS.filter((h) => h.category === cat).length;
    const liveCount = MIRROR_HOSTS.filter((h) => h.category === cat && h.liveConnector).length;
    return {
      kicker: `MIRROR CATEGORY · ${cat.toUpperCase()}`,
      headline: CATEGORY_OG_LABELS[cat],
      subheadline: `Explore ${count} verified mirror hosts in this category with live auto-failover routing.`,
      badge: `${count} MIRRORS`,
      accent: 'sky',
      metrics: [
        { label: 'Total Hosts', value: `${count}` },
        { label: 'Live Parallel', value: `${liveCount}` },
        { label: 'Total Catalog', value: `${HOST_CATALOG_STATS.total}+` },
      ],
      footerLeft: `shares.vz.gay/hosts/category/${cat}`,
      footerRight: 'galbay · vz.gay',
    };
  }

  if (type === 'vz') {
    return {
      kicker: 'VZ DESK ECOSYSTEM COMPATIBILITY',
      headline: '.vz* Guardrail & Cloud Distribution',
      subheadline: 'Enforces 6-matrix View, Comments, Edit, No Download, Copy & Shortcuts before mirror fan-out.',
      badge: '6-MATRIX GUARD',
      accent: 'emerald',
      metrics: [
        { label: 'Formats', value: '18 .vz*' },
        { label: 'Compatibility', value: '.vz*.zip' },
        { label: 'Protection', value: 'Zero-Bypass' },
      ],
      footerLeft: 'shares.vz.gay · desk.vz.gay',
      footerRight: 'galbay · vz.gay',
    };
  }

  return {
    kicker: 'MULTI-MIRROR DISTRIBUTION & AUTO-FAILOVER',
    headline: 'One Link. 841+ Mirrors. Always Online.',
    subheadline:
      'Parallel file sharing with Cron Link-Checker, zero-hop >5GB CORS uploads, and .vz* VZ Desk protection.',
    badge: `${HOST_CATALOG_STATS.total}+ HOSTS`,
    accent: 'blue',
    metrics: [
      { label: 'Mirror Catalog', value: `${HOST_CATALOG_STATS.total}` },
      { label: 'Live Connectors', value: `${HOST_CATALOG_STATS.liveConnectors}` },
      { label: 'Direct CORS Max', value: 'Unlimited' },
    ],
    footerLeft: 'shares.vz.gay (301 share.vz.gay)',
    footerRight: 'PT Galeri Langkah Bahagia Yuwana',
  };
}
