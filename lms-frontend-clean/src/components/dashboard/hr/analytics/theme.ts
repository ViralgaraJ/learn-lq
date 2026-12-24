/**
 * Shared Recharts styling for the aurora design system. Keep all chart color
 * and axis constants here so every chart looks consistent.
 */
export const AURORA = {
  cyan: '#38B6FF',
  violet: '#9B6CFF',
  teal: '#00DCA0',
  amber: '#FFB432',
  rose: '#FF4778',
  magenta: '#DC50DC',
} as const;

/** Default categorical series order. */
export const SERIES = [AURORA.cyan, AURORA.violet, AURORA.teal, AURORA.amber, AURORA.rose, AURORA.magenta];

/** Semantic colors (must match the rest of the app). */
export const SEMANTIC = {
  'on-pace': AURORA.cyan,
  'at-risk': AURORA.rose,
  'completed-all': AURORA.teal,
  completed: AURORA.teal,
  inProgress: AURORA.amber,
  notStarted: 'rgba(110,150,195,0.35)',
} as const;

export const AXIS = {
  stroke: 'rgba(140,172,208,0.76)', // axis labels: same AA-contrast colour as text3
  fontSize: 11,
  fontWeight: 600,
} as const;

export const GRID_STROKE = 'rgba(120,160,220,0.13)';

/** Common <XAxis>/<YAxis> tick props. */
export const tick = { fill: AXIS.stroke, fontSize: AXIS.fontSize, fontWeight: AXIS.fontWeight };
