/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        gmd: {
          900: 'rgb(var(--g-900) / <alpha-value>)',
          800: 'rgb(var(--g-800) / <alpha-value>)',
          700: 'rgb(var(--g-700) / <alpha-value>)',
          600: 'rgb(var(--g-600) / <alpha-value>)',
          500: 'rgb(var(--g-500) / <alpha-value>)',
          400: 'rgb(var(--g-400) / <alpha-value>)',
          300: 'rgb(var(--g-300) / <alpha-value>)',
          200: 'rgb(var(--g-200) / <alpha-value>)',
          100: 'rgb(var(--g-100) / <alpha-value>)',
          50: 'rgb(var(--g-50) / <alpha-value>)',
        },
        dark: {
          950: 'rgb(var(--d-950) / <alpha-value>)',
          900: 'rgb(var(--d-900) / <alpha-value>)',
          800: 'rgb(var(--d-800) / <alpha-value>)',
          700: 'rgb(var(--d-700) / <alpha-value>)',
          600: 'rgb(var(--d-600) / <alpha-value>)',
          500: 'rgb(var(--d-500) / <alpha-value>)',
          400: 'rgb(var(--d-400) / <alpha-value>)',
          300: 'rgb(var(--d-300) / <alpha-value>)',
          200: 'rgb(var(--d-200) / <alpha-value>)',
          100: 'rgb(var(--d-100) / <alpha-value>)',
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        arabic: ['Noto Sans Arabic', 'Tahoma', 'sans-serif'],
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'float': 'float 6s ease-in-out infinite',
        'glow': 'glow 2s ease-in-out infinite alternate',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        glow: {
          '0%': { boxShadow: '0 0 5px rgba(168, 40, 40, 0.5)' },
          '100%': { boxShadow: '0 0 20px rgba(168, 40, 40, 0.8), 0 0 40px rgba(168, 40, 40, 0.4)' },
        }
      }
    },
  },
  plugins: [],
}