const colors = require('tailwindcss/colors');

/**
 * NativeWind / Tailwind configuration.
 * Semantic tokens only — see docs/UI_UX.md §2. No component may use a raw hex value.
 */
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  darkMode: 'media',
  theme: {
    extend: {
      colors: {
        // Surfaces
        surface: 'rgb(var(--color-surface) / <alpha-value>)',
        'surface-raised': 'rgb(var(--color-surface-raised) / <alpha-value>)',
        border: 'rgb(var(--color-border) / <alpha-value>)',
        // Text
        content: 'rgb(var(--color-text) / <alpha-value>)',
        'content-muted': 'rgb(var(--color-text-muted) / <alpha-value>)',
        'content-inverse': 'rgb(var(--color-text-inverse) / <alpha-value>)',
        // Brand / status
        primary: 'rgb(var(--color-primary) / <alpha-value>)',
        'primary-contrast': 'rgb(var(--color-primary-contrast) / <alpha-value>)',
        danger: 'rgb(var(--color-danger) / <alpha-value>)',
        warning: 'rgb(var(--color-warning) / <alpha-value>)',
        success: 'rgb(var(--color-success) / <alpha-value>)',
        info: 'rgb(var(--color-info) / <alpha-value>)',
        // Keep a small neutral ramp for charts only
        neutral: colors.neutral,
      },
      fontFamily: {
        sans: ['Inter_400Regular', 'system-ui', 'sans-serif'],
        medium: ['Inter_500Medium', 'system-ui', 'sans-serif'],
        semibold: ['Inter_600SemiBold', 'system-ui', 'sans-serif'],
        heading: ['PlusJakartaSans_700Bold', 'system-ui', 'sans-serif'],
        mono: ['JetBrainsMono_600SemiBold', 'monospace'],
      },
      spacing: {
        1: '4px',
        2: '8px',
        3: '12px',
        4: '16px',
        6: '24px',
        8: '32px',
      },
      borderRadius: {
        sm: '8px',
        md: '12px',
        lg: '16px',
        xl: '24px',
      },
      fontSize: {
        caption: ['12px', { lineHeight: '16px' }],
        label: ['14px', { lineHeight: '20px' }],
        body: ['16px', { lineHeight: '24px' }],
        heading: ['20px', { lineHeight: '28px' }],
        display: ['28px', { lineHeight: '36px' }],
      },
    },
  },
  plugins: [],
};
