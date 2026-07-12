import type { Config } from 'tailwindcss';

// Design tokens (Outfit font, palette) are stubbed to shadcn defaults per MVP.md §2/§16
// until the getomnirent.com design-system doc is provided.
const config: Config = {
  darkMode: ['class'],
  content: [
    './src/app/**/*.{ts,tsx}',
    './src/components/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-outfit)', 'system-ui', 'sans-serif'],
      },
      colors: {
        border: 'hsl(var(--border))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        // Dark-green surface for hero banners / public landing panel (mockup screens 1 & landing).
        'brand-dark': {
          DEFAULT: 'hsl(var(--brand-dark))',
          foreground: 'hsl(var(--brand-dark-foreground))',
        },
        // Reservation source colors (calendar bars, §8.1)
        source: {
          booking: '#003580',
          airbnb: '#FF5A5F',
          manual: '#0F766E',
        },
      },
    },
  },
  plugins: [],
};

export default config;
