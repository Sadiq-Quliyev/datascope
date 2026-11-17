/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        night: '#060B19',
        panel: '#0D1528',
        line: '#1E293B',
        brand: '#2563EB',
        sky2: '#38BDF8',
        good: '#10B981',
        rate: '#F59E0B',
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
