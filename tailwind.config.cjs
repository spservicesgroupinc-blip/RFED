/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './*.tsx', './components/**/*.tsx'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Public Sans', 'system-ui', 'sans-serif'],
      },
      colors: {
        brand: { DEFAULT: '#E60012', hover: '#B4161E', yellow: '#D4AF37', black: '#111113' },
        slate: {
          50: '#F4F0E9', 100: '#EBE4D9', 200: '#DFD9D0', 300: '#B7AEA2',
          400: '#736B62', 500: '#615A53', 600: '#514B45', 700: '#3F3A36',
          800: '#272423', 900: '#141211', 950: '#111113'
        }
      },
      borderRadius: { lg: '10px', xl: '16px', '2xl': '16px', '3xl': '16px' },
      fontWeight: { black: '700', extrabold: '700' },
      letterSpacing: { wider: '.005em', widest: '.01em' },
      fontSize: { xs: ['.8125rem', '1.25rem'] }
    }
  }
};
