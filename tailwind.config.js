/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: { brand: '#0F3D99', lime: '#4CC3FF', page: '#F3F6FC', peach: '#FFE3C2', muted: '#64748B', soft: '#DBEAFE', darkBlue: '#0A1F4D' },
    },
  },
};