/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-chosungu)', 'Inter', 'sans-serif'],
      },
      colors: {
        background: "hsl(var(--background) / <alpha-value>)",
        foreground: "hsl(var(--foreground) / <alpha-value>)",
        primary:    { DEFAULT: "hsl(var(--primary) / <alpha-value>)",    foreground: "hsl(var(--primary-foreground) / <alpha-value>)" },
        secondary:  { DEFAULT: "hsl(var(--secondary) / <alpha-value>)",  foreground: "hsl(var(--secondary-foreground) / <alpha-value>)" },
        muted:      { DEFAULT: "hsl(var(--muted) / <alpha-value>)",      foreground: "hsl(var(--muted-foreground) / <alpha-value>)" },
        accent:     { DEFAULT: "hsl(var(--accent) / <alpha-value>)",     foreground: "hsl(var(--accent-foreground) / <alpha-value>)" },
        destructive:{ DEFAULT: "hsl(var(--destructive) / <alpha-value>)",foreground: "hsl(var(--destructive-foreground) / <alpha-value>)" },
        card:       { DEFAULT: "hsl(var(--card) / <alpha-value>)",       foreground: "hsl(var(--card-foreground) / <alpha-value>)" },
        popover:    { DEFAULT: "hsl(var(--popover) / <alpha-value>)",    foreground: "hsl(var(--popover-foreground) / <alpha-value>)" },
        border: "hsl(var(--border) / <alpha-value>)",
        input:  "hsl(var(--input) / <alpha-value>)",
        ring:   "hsl(var(--ring) / <alpha-value>)",
        cobil: {
          50: '#f0f9ff',
          100: '#e0f2fe',
          500: '#0ea5e9',
          600: '#0284c7',
          900: '#0c4a6e',
          950: '#082f49',
        }
      },
      letterSpacing: {
        tighter: '-0.04em',
        tight: '-0.02em',
      },
      lineHeight: {
        'extra-tight': '1.1',
      }
    },
  },
  plugins: [
    require('@tailwindcss/typography'),
  ],
}
