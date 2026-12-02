/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Rənglər CSS dəyişənlərindədir (src/index.css): açıq və tünd tema bunları dəyişir
        night: 'rgb(var(--c-night) / <alpha-value>)',
        panel: 'rgb(var(--c-panel) / <alpha-value>)',
        line: 'rgb(var(--c-line) / <alpha-value>)',
        brand: '#2563EB',
        sky2: 'rgb(var(--c-sky2) / <alpha-value>)',
        good: 'rgb(var(--c-good) / <alpha-value>)',
        rate: 'rgb(var(--c-rate) / <alpha-value>)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(56,189,248,.35), 0 12px 40px -12px rgba(37,99,235,.55)',
      },
      keyframes: {
        rise: { from: { opacity: '0', transform: 'translateY(6px)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: { rise: 'rise .25s ease-out both' },
    },
  },
  plugins: [],
};
