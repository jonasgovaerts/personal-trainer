/** @type {import('tailwindcss').Config} */
// Apple-style system: semantic colours that follow the system appearance,
// the platform font stack, grouped backgrounds and continuous rounded corners.
// Colours are CSS variables (shared/styles.css); `.dark` on <html> follows
// prefers-color-scheme (shared/prefs.ts).
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`

export default {
  darkMode: ['class'],
  content: { relative: true, files: ['./apps/**/*.{html,ts,tsx}', './shared/**/*.{ts,tsx}'] },
  theme: {
    extend: {
      colors: {
        // Backgrounds (systemGroupedBackground family).
        canvas: v('canvas'), // page background
        card: v('card'), // grouped rows, cards
        raised: v('raised'), // a card inside a card, sheet fields
        // Text (label family).
        label: v('label'),
        label2: v('label2'),
        label3: v('label3'),
        separator: v('separator'),
        fill: v('fill'), // neutral control fill (segmented track, gray button)
        // System colours. One meaning each: tint = interactive.
        tint: v('tint'),
        red: v('red'),
        orange: v('orange'),
        yellow: v('yellow'),
        green: v('green'),
        teal: v('teal'),
        indigo: v('indigo'),
        pink: v('pink'),
        purple: v('purple'),
        // Ring colours (energy, protein / activity, water / stand).
        move: v('move'),
        exercise: v('exercise'),
        stand: v('stand'),
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Text"',
          '"Helvetica Neue"',
          'system-ui',
          '"Segoe UI"',
          'Roboto',
          'sans-serif',
        ],
        // SF Pro Rounded for big numbers, as in Fitness and Health.
        rounded: ['ui-rounded', '"SF Pro Rounded"', '-apple-system', 'BlinkMacSystemFont', 'system-ui', 'sans-serif'],
      },
      fontSize: {
        // iOS text styles (size / leading). Use these instead of raw sizes.
        'large-title': ['34px', { lineHeight: '41px', letterSpacing: '0.012em', fontWeight: '700' }],
        title1: ['28px', { lineHeight: '34px', letterSpacing: '0.013em' }],
        title2: ['22px', { lineHeight: '28px', letterSpacing: '0.016em' }],
        title3: ['20px', { lineHeight: '25px', letterSpacing: '0.019em' }],
        headline: ['17px', { lineHeight: '22px', letterSpacing: '-0.025em', fontWeight: '600' }],
        body: ['17px', { lineHeight: '22px', letterSpacing: '-0.025em' }],
        callout: ['16px', { lineHeight: '21px', letterSpacing: '-0.02em' }],
        subhead: ['15px', { lineHeight: '20px', letterSpacing: '-0.015em' }],
        footnote: ['13px', { lineHeight: '18px', letterSpacing: '-0.005em' }],
        caption1: ['12px', { lineHeight: '16px', letterSpacing: '0' }],
        caption2: ['11px', { lineHeight: '13px', letterSpacing: '0.006em' }],
      },
      borderRadius: {
        // Grouped sections 12, cards 16, sheets 20; buttons are capsules.
        sm: '6px',
        DEFAULT: '8px',
        md: '10px',
        lg: '12px',
        xl: '16px',
        '2xl': '20px',
        '3xl': '28px',
      },
      boxShadow: {
        // Only for things that float: popovers, the tab bar, the segment thumb.
        float: '0 8px 32px rgb(0 0 0 / 0.12), 0 1px 3px rgb(0 0 0 / 0.08)',
        thumb: '0 3px 8px rgb(0 0 0 / 0.12), 0 3px 1px rgb(0 0 0 / 0.04)',
      },
      transitionTimingFunction: {
        ios: 'cubic-bezier(0.32, 0.72, 0, 1)',
      },
    },
  },
  plugins: [],
}
