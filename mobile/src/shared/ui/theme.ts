/**
 * Warm, neutral "ink" chrome so each character's accent is the only saturated
 * colour on screen, plus one brand accent (ember) used sparingly.
 */
export const colors = {
  bg: '#0C0B0F',
  bgElevated: '#121117',
  surface: '#18171E',
  surfaceRaised: '#211F29',
  border: '#2A2832',
  borderBright: '#3A3744',
  text: '#F4F1EC',
  textMuted: '#A9A4AF',
  textFaint: '#6F6A78',
  primary: '#FF7A59',
  danger: '#FF5C6C',
  success: '#4CD6A1',
  warning: '#FFC15E',
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 8, md: 14, lg: 22, xl: 28, pill: 999 } as const;

export const font = {
  display: { fontSize: 40, fontWeight: '900' as const, letterSpacing: -1.2 },
  title: { fontSize: 28, fontWeight: '800' as const, letterSpacing: -0.5 },
  heading: { fontSize: 17, fontWeight: '700' as const, letterSpacing: -0.2 },
  body: { fontSize: 16, lineHeight: 22 },
  caption: { fontSize: 13, lineHeight: 18 },
  tiny: { fontSize: 11, fontWeight: '700' as const, letterSpacing: 0.6 },
};

/** Motion tokens: one place to tune how the whole app feels. */
export const motion = {
  /** Snappy, slightly bouncy: presses, tilts, buttons. */
  spring: { damping: 14, stiffness: 220, mass: 0.7 },
  /** Settling back to rest. */
  springSoft: { damping: 18, stiffness: 140, mass: 0.9 },
  /** Camera distance for 3D transforms. Lower means more dramatic depth. */
  perspective: 800,
  /** Maximum card tilt, in degrees. */
  tiltMax: 9,
} as const;

/** Layered shadows give surfaces physical depth (cross-platform `boxShadow`). */
export const depth = {
  card: '0px 18px 36px -12px rgba(0, 0, 0, 0.7), 0px 2px 6px rgba(0, 0, 0, 0.35)',
  raised: '0px 10px 24px -8px rgba(0, 0, 0, 0.6)',
  glow: (color: string, radiusPx = 24, alpha = 0.55) => `0px 8px ${radiusPx}px -4px ${withAlpha(color, alpha)}`,
};

/** Hex colour with alpha, e.g. withAlpha('#7C5CFF', 0.2). */
export function withAlpha(hex: string, alpha: number): string {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex.slice(0, 7)}${a}`;
}

/** Mix two hex colours: mix('#7C5CFF', '#FFFFFF', 0.3) is 30% lighter. */
export function mix(hex: string, other: string, amount: number): string {
  const parse = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [a, b] = [parse(hex), parse(other)];
  return `#${a
    .map((v, i) => Math.round(v + ((b[i] ?? v) - v) * amount).toString(16).padStart(2, '0'))
    .join('')}`;
}

export const lighten = (hex: string, amount: number) => mix(hex, '#FFFFFF', amount);
export const darken = (hex: string, amount: number) => mix(hex, '#000000', amount);

/** WCAG relative luminance of a hex colour (0 = black, 1 = white). */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

/** Text colour (ink or white) with the better contrast on the given background. */
export function readableOn(hex: string): string {
  const l = luminance(hex);
  return (l + 0.05) / (luminance(colors.bg) + 0.05) > 1.05 / (l + 0.05) ? colors.bg : '#FFFFFF';
}
