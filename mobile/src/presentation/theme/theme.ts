export const colors = {
  bg: '#0E0B1A',
  surface: '#1A1530',
  surfaceRaised: '#241E40',
  border: '#2F2852',
  text: '#F4F1FF',
  textMuted: '#A49DC2',
  textFaint: '#6E6790',
  primary: '#7C5CFF',
  danger: '#FF5C7A',
  success: '#3DBE8B',
  warning: '#FFB547',
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 8, md: 14, lg: 20, pill: 999 } as const;

export const font = {
  title: { fontSize: 28, fontWeight: '800' as const, letterSpacing: -0.5 },
  heading: { fontSize: 17, fontWeight: '700' as const },
  body: { fontSize: 16, lineHeight: 22 },
  caption: { fontSize: 13, lineHeight: 18 },
  tiny: { fontSize: 11, fontWeight: '600' as const, letterSpacing: 0.4 },
};

/** Hex color with alpha, e.g. withAlpha('#7C5CFF', 0.2). */
export function withAlpha(hex: string, alpha: number): string {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex}${a}`;
}
