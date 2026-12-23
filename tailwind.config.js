/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: { brand: '#0B2E26', lime: '#C8F560', page: '#F1F4EC', peach: '#FFE3C2', muted: '#4F625C', soft: '#B7CCC4' },
    },
  },
};