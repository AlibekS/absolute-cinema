/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        cinema: {
          bg: '#0B0D12',
          surface: '#141821',
          elevated: '#1B2130',
          border: 'rgba(255, 255, 255, 0.08)',
          accent: '#E53935',
          'accent-hover': '#F44336',
          gold: '#F5C518',
          kp: '#FF6B00',
          tmdb: '#01B4E4',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Manrope', 'Inter', 'system-ui', 'sans-serif'],
      },
      screens: {
        xs: '380px',
      },
    },
  },
  plugins: [],
};
