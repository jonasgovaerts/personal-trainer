/** @type {import('tailwindcss').Config} */
// "Rink scoreboard": ice surface, navy ink, one goal-light red, blue-line accent.
// Colours are CSS variables (see shared/styles.css) so the night-game theme is a
// single class swap on <html>.
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`

export default {
  darkMode: ['class'],
  content: { relative: true, files: ['./apps/**/*.{html,ts,tsx}', './shared/**/*.{ts,tsx}'] },
  theme: {
    extend: {
      colors: {
        ice: v('ice'),
        board: v('board'),
        ink: v('ink'),
        muted: v('muted'),
        line: v('line'),
        goal: v('goal'),
        blueline: v('blueline'),
        good: v('good'),
        warn: v('warn'),
        // The scoreboard strip stays dark in both themes.
        sb: v('sb'),
        'sb-ink': v('sb-ink'),
        'sb-dim': v('sb-dim'),
      },
      fontFamily: {
        display: ['"Barlow Condensed"', 'system-ui', 'sans-serif'],
        sans: ['Barlow', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        none: '0',
        sm: '1px',
        DEFAULT: '2px',
        md: '2px',
        lg: '2px',
        xl: '2px',
        '2xl': '2px',
        '3xl': '2px',
        full: '9999px',
      },
      letterSpacing: {
        board: '0.04em',
      },
      boxShadow: {
        lift: '0 1px 0 rgb(var(--line)), 0 8px 24px -12px rgb(var(--ink) / 0.25)',
      },
    },
  },
  plugins: [],
}
