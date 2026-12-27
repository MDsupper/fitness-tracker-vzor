/** @type {import('tailwindcss').Config} */
globalThis.tailwind = globalThis.tailwind || {};
globalThis.tailwind.config = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        'bg-canvas': '#F5F7FA',
        'surface-card': '#FFFFFF',
        'surface-subtle': '#EEF2F6',
        'surface-active': '#E6EEF8',
        'text-primary': '#111827',
        'text-secondary': '#4B5563',
        'text-muted': '#6B7280',
        'border-hairline': '#E5E7EB',
        'accent-primary': '#0F4C81',
        'on-accent-primary': '#FFFFFF',
        'status-ok': '#15803D',
        'on-status-ok': '#FFFFFF',
        'status-ok-bg': '#ECFDF5',
        'status-warn': '#B45309',
        'on-status-warn': '#FFFFFF',
        'status-warn-bg': '#FEF3C7',
        'status-err': '#B91C1C',
        'on-status-err': '#FFFFFF',
        'status-err-bg': '#FEE2E2',
      },
      borderRadius: {
        'badge': '9999px',
        'control': '12px',
        'card': '16px',
      },
      spacing: {
        'xs': '4px',
        'sm': '8px',
        'card-gap': '12px',
        'outer': '16px',
        'card-pad': '16px',
        'footer-gap': '24px',
        'tap-min': '44px',
      },
      fontFamily: {
        'kpi': ['"Inter"', 'sans-serif'],
        'title': ['"Inter"', 'sans-serif'],
        'body': ['"Inter"', 'sans-serif'],
        'label': ['"Inter"', 'sans-serif'],
        'meta': ['"Inter"', 'sans-serif'],
        'badge': ['"Inter"', 'sans-serif'],
      },
      fontSize: {
        'kpi-hero': ['28px', { lineHeight: '34px', letterSpacing: '-0.02em', fontWeight: '700' }],
        'screen-title': ['20px', { lineHeight: '28px', letterSpacing: '-0.01em', fontWeight: '600' }],
        'card-title': ['16px', { lineHeight: '22px', fontWeight: '600' }],
        'body': ['14px', { lineHeight: '20px', fontWeight: '400' }],
        'body-strong': ['14px', { lineHeight: '20px', fontWeight: '600' }],
        'section-label': ['12px', { lineHeight: '16px', letterSpacing: '0.06em', fontWeight: '600' }],
        'meta': ['12px', { lineHeight: '16px', fontWeight: '400' }],
        'badge': ['12px', { lineHeight: '14px', fontWeight: '600' }],
      },
      transitionDuration: {
        'state-change': '120ms',
        'panel-switch': '180ms',
      },
      transitionDelay: {
        'state-change': '0ms',
        'panel-switch': '0ms',
      },
      transitionTimingFunction: {
        'state-change': 'ease-out',
        'panel-switch': 'cubic-bezier(0.2, 0, 0, 1)',
      },
    },
  },
};
if (typeof module !== 'undefined') module.exports = globalThis.tailwind.config;
