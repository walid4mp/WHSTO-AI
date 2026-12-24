/** Design tokens: the single source for the web stylesheet and the mobile theme. */
export const palettes = {
  dark: {
    bg: '#0B1026', // midnight
    surface: '#121938',
    raised: '#1B2450',
    line: '#2B3768',
    text: '#EEF0FB',
    muted: '#A5AED4',
    violet: '#9384FF',
    blue: '#5CAAFF',
    gold: '#E9C46A', // reserved for "now": the current moment, and what needs a decision
    onAccent: '#0B1026',
    danger: '#FF8591',
    success: '#6FD6A8',
    scrim: 'rgba(5, 8, 22, 0.66)',
    shadow: '0 18px 50px rgba(3, 5, 18, 0.45)',
  },
  light: {
    bg: '#F4F5FC',
    surface: '#FFFFFF',
    raised: '#E8EBF9',
    line: '#CFD5EC',
    text: '#121839',
    muted: '#56608A',
    violet: '#5A45DE',
    blue: '#1A66D2',
    gold: '#855C00',
    onAccent: '#FFFFFF',
    danger: '#C22A3E',
    success: '#166F48',
    scrim: 'rgba(18, 24, 57, 0.4)',
    shadow: '0 18px 50px rgba(40, 50, 110, 0.16)',
  },
} as const;

export type ThemeName = keyof typeof palettes;
export type Palette = { [K in keyof (typeof palettes)['dark']]: string };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 40 } as const;
/** Radius follows size: small controls are tighter than the sheets that hold them. */
export const radius = { sm: 8, md: 12, lg: 18, xl: 28, pill: 999 } as const;
export const type = { caption: 13, body: 16, lead: 18, title: 22, display: 34 } as const;
export const motion = { fast: 140, base: 240, slow: 700, ease: 'cubic-bezier(0.22, 1, 0.36, 1)' } as const;

export function cssVariables(): string {
  const vars = (o: object, prefix: string, unit = '') =>
    Object.entries(o).map(([k, v]) => `--${prefix}${k}:${v}${typeof v === 'number' ? unit : ''}`).join(';');
  const shared = [
    vars(space, 'space-', 'px'), vars(radius, 'radius-', 'px'), vars(type, 'type-', 'px'), vars(motion, 'motion-', 'ms'),
  ].join(';');
  return `:root{${shared};${vars(palettes.dark, '')};color-scheme:dark}` +
    `:root[data-theme=light]{${vars(palettes.light, '')};color-scheme:light}`;
}

/**
 * The day arc: the horizon line that carries the current time and today's items.
 * `t` is the fraction of the day. In RTL time runs from right to left.
 */
export function arcPoint(t: number, width: number, height: number, rtl: boolean) {
  const x = (rtl ? 1 - t : t) * width;
  return { x, y: height - 4 * height * t * (1 - t) };
}
export const arcPath = (width: number, height: number) =>
  `M0 ${height} Q${width / 2} ${-height} ${width} ${height}`;

export function dayFraction(date: Date): number {
  return (date.getHours() * 60 + date.getMinutes()) / 1440;
}
