import type { Config } from 'tailwindcss';

/**
 * Cinematic Aurora design system.
 *
 * Nexus deep-void palette with cyan/violet/teal accents.
 * Glassmorphism + animated aurora effects + neon glows.
 * Enterprise-grade cinematic LMS aesthetic.
 */
const config: Config = {
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // Deep-void background palette (flat tokens → bg-void / bg-void2 / bg-void3)
        'void': '#05080F',
        'void2': '#070B16',
        'void3': '#0A1020',
        // Glass panels → bg-panel / bg-panel2
        'panel': 'rgba(14,20,36,0.82)',
        'panel2': 'rgba(10,15,28,0.92)',
        // Borders → border-border / border-border2
        'border': 'rgba(120,160,220,0.13)',
        'border2': 'rgba(56,182,255,0.30)',
        // Text scale → text-text / text-text2 / text-text3
        'text': 'rgba(230,242,255,0.94)',
        'text2': 'rgba(185,210,236,0.80)',
        // text3 is the dimmest text; kept at WCAG AA (≥ 4.5:1) on the page, panels and cyan-dimmer tints (A13).
        'text3': 'rgba(140,172,208,0.76)',
        // Aurora accents (hex DEFAULT supports /opacity modifiers; dim/dimmer match reference vars)
        'cyan': { DEFAULT: '#38B6FF', dim: 'rgba(56,182,255,0.15)', dimmer: 'rgba(56,182,255,0.07)' },
        'violet': { DEFAULT: '#9B6CFF', dim: 'rgba(155,108,255,0.15)' },
        'teal': { DEFAULT: '#00DCA0', dim: 'rgba(0,220,160,0.13)' },
        'amber': '#FFB432',
        // Spaize Trans brand gold (the logo's "TRANS" and swoosh)
        'gold': { DEFAULT: '#E0A53B', light: '#F5CD72', dark: '#B9822A' },
        'rose': '#FF4778',
        'magenta': { DEFAULT: '#DC50DC', dim: 'rgba(220,80,220,0.08)' },
        // Semantic success
        'ok': { DEFAULT: '#00DCA0', dim: 'rgba(0,220,160,0.12)' },
      },
      fontFamily: {
        sans:    ['Manrope', 'system-ui', 'sans-serif'],
        display: ['Plus Jakarta Sans', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        cin: '14px',
        'cin-lg': '20px',
        'cin-xl': '24px',
      },
      boxShadow: {
        // Glow effects (no neumorphic shadows)
        'glow-sm':   '0 0 12px rgba(56,182,255,0.3)',
        'glow':      '0 0 22px rgba(56,182,255,0.20), 0 0 44px rgba(56,182,255,0.10)',
        'glow-lg':   '0 0 44px rgba(56,182,255,0.25)',
        'glow-v':    '0 0 24px rgba(155,108,255,0.22)',
        'glow-vc':   '0 0 44px rgba(56,182,255,0.10), 0 24px 60px rgba(0,0,0,0.5)',
        'inset-glow': 'inset 0 1px 0 rgba(255,255,255,0.18)',
      },
      animation: {
        'fade-slide': 'fadeSlideUp 0.45s cubic-bezier(0.22, 1, 0.36, 1) both',
        'panel-in':   'panelIn 0.4s cubic-bezier(0.22, 1, 0.36, 1) both',
        'logo-pulse': 'logoPulse 4s ease-in-out infinite alternate',
        'blink':      'blink 2s ease-in-out infinite',
        'grid-drift': 'gridDrift 28s linear infinite',
        'aurora':     'aur1 13s ease-in-out infinite alternate',
        'star-pulse': 'starPulse 5s ease-in-out infinite alternate',
        'sweep':      'sweep 6s ease-in-out infinite',
      },
      keyframes: {
        fadeSlideUp: {
          from: { opacity: '0', transform: 'translateY(12px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        },
        panelIn: {
          from: { opacity: '0', transform: 'scale(0.94) translateY(16px)' },
          to:   { opacity: '1', transform: 'scale(1) translateY(0)' },
        },
        logoPulse: {
          '0%': { boxShadow: '0 0 22px rgba(56,182,255,0.20)' },
          '100%': { boxShadow: '0 0 32px rgba(155,108,255,0.32)' },
        },
        blink: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.3' },
        },
        gridDrift: {
          '0%': { backgroundPosition: '0 0, 0 0' },
          '100%': { backgroundPosition: '48px 48px, 48px 48px' },
        },
        aur1: {
          '0%': { opacity: '0.28', transform: 'scaleX(0.94)' },
          '100%': { opacity: '0.6', transform: 'scaleX(1.03)' },
        },
        starPulse: {
          '0%': { opacity: '0.55' },
          '100%': { opacity: '1' },
        },
        sweep: {
          '0%': { left: '-60%' },
          '55%': { left: '120%' },
          '100%': { left: '120%' },
        },
      },
    },
  },
  plugins: [],
};

export default config;
