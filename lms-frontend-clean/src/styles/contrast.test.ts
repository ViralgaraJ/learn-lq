import { describe, expect, it } from 'vitest';

import config from '../../tailwind.config';

/** A13: body and helper text must meet WCAG AA (4.5:1) on the dark backgrounds. */
type RGB = [number, number, number];

function parse(c: string): { rgb: RGB; a: number } {
  const hex = /^#([0-9a-f]{6})$/i.exec(c);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255], a: 1 };
  }
  const m = /^rgba?\(([^)]+)\)$/.exec(c.replace(/\s/g, ''));
  if (!m) throw new Error(`can't read colour ${c}`);
  const [r, g, b, a = '1'] = m[1].split(',');
  return { rgb: [Number(r), Number(g), Number(b)], a: Number(a) };
}
const over = (fg: string, bg: RGB): RGB => {
  const { rgb, a } = parse(fg);
  return rgb.map((v, i) => bg[i] + (v - bg[i]) * a) as RGB;
};
const lum = (c: RGB) => {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: RGB, b: RGB) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const colors = (config.theme as any).extend.colors as Record<string, string | Record<string, string>>;
const page = parse(colors.void as string).rgb;
const panel = over('rgba(14,20,36,0.82)', page); // --panel, the card background
const tinted = over('rgba(56,182,255,0.07)', panel); // bg-cyan-dimmer boxes on a card

describe('text contrast (A13)', () => {
  for (const token of ['text', 'text2', 'text3']) {
    for (const [name, bg] of [['page', page], ['card', panel], ['cyan-dimmer box', tinted]] as const) {
      it(`${token} on the ${name} is at least 4.5:1`, () => {
        expect(ratio(over(colors[token] as string, bg), bg)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});
