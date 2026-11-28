/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ivory: '#FAF8F4',
        charcoal: '#171717',
        beige: '#E9E1D5',
        gold: { DEFAULT: '#B69A64', dark: '#8F763F' },
      },
      fontFamily: {
        display: ['"Cormorant Garamond"', 'Georgia', 'serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      letterSpacing: { brand: '0.32em' },
    },
  },
  plugins: [],
};
