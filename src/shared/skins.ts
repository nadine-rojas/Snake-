/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { SkinId } from './types';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (clean.length !== 6) return [0, 1, 0.85];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [
    Number.isFinite(r) ? r : 0,
    Number.isFinite(g) ? g : 1,
    Number.isFinite(b) ? b : 0.85,
  ];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  switch (max) {
    case r:
      h = (g - b) / d + (g < b ? 6 : 0);
      break;
    case g:
      h = (b - r) / d + 2;
      break;
    case b:
      h = (r - g) / d + 4;
      break;
  }
  return [h / 6, s, l];
}

function hue2rgb(p: number, q: number, t: number): number {
  let tt = t;
  if (tt < 0) tt += 1;
  if (tt > 1) tt -= 1;
  if (tt < 1 / 6) return p + (q - p) * 6 * tt;
  if (tt < 1 / 2) return q;
  if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
  return p;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hh = ((h % 1) + 1) % 1;
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    hue2rgb(p, q, hh + 1 / 3),
    hue2rgb(p, q, hh),
    hue2rgb(p, q, hh - 1 / 3),
  ];
}

export function getSegmentRgb(
  skin: SkinId | undefined,
  baseHex: string,
  index: number,
  total: number,
  timeSec: number,
  out: [number, number, number]
): [number, number, number] {
  const [br, bg, bb] = hexToRgb(baseHex);

  if (!skin || skin === 'classic') {
    out[0] = br;
    out[1] = bg;
    out[2] = bb;
    return out;
  }

  const [bh, bs, bl] = rgbToHsl(br, bg, bb);
  let r = br;
  let g = bg;
  let b = bb;

  switch (skin) {
    case 'pulse': {
      const isNode = index % 3 === 0;
      const l = isNode ? Math.min(0.75, bl * 1.15) : Math.max(0.14, bl * 0.3);
      [r, g, b] = hslToRgb(bh, bs, l);
      break;
    }
    case 'stripes': {
      const isStripe = Math.floor(index / 2) % 2 === 1;
      if (isStripe) {
        [r, g, b] = hslToRgb(bh, Math.min(0.4, bs * 0.4), 0.92);
      } else {
        r = br;
        g = bg;
        b = bb;
      }
      break;
    }
    case 'gradient': {
      const t = total > 1 ? index / (total - 1) : 0;
      const hue = bh + t * 0.38;
      [r, g, b] = hslToRgb(hue, Math.max(0.85, bs), Math.min(0.64, Math.max(0.48, bl)));
      break;
    }
    case 'plasma': {
      const phase = index * 0.42 - timeSec * 5.2;
      const wave = Math.sin(phase);
      const hue = bh + wave * 0.12;
      const l = Math.min(0.74, Math.max(0.24, bl + wave * 0.22));
      [r, g, b] = hslToRgb(hue, Math.min(1, bs + 0.1), l);
      break;
    }
    case 'prism': {
      const hue = bh + index * 0.055 - timeSec * 0.55;
      [r, g, b] = hslToRgb(hue, 0.96, 0.58);
      break;
    }
  }

  out[0] = r;
  out[1] = g;
  out[2] = b;
  return out;
}

const _tmpRgb: [number, number, number] = [0, 0, 0];

export function getSegmentCssColor(
  skin: SkinId | undefined,
  baseHex: string,
  index: number,
  total: number,
  timeSec = 0
): string {
  getSegmentRgb(skin, baseHex, index, total, timeSec, _tmpRgb);
  const r = Math.round(_tmpRgb[0] * 255);
  const g = Math.round(_tmpRgb[1] * 255);
  const b = Math.round(_tmpRgb[2] * 255);
  return `rgb(${r}, ${g}, ${b})`;
}
