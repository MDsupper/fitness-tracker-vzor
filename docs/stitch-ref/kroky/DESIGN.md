---
name: "Kroky — MATUS"
description: "Minimalist Apple Keynote-inspired clinical precision design system for the Kroky personal fitness & nutrition PWA."
---

# DESIGN.md — Kroky PWA (MATUS)

## Overview

Minimalist Apple Keynote-inspired clinical precision; light-first tonal layering (no dark neon/purple AI gradients, no glassmorphism, no heavy drop shadows, no pure `#000000` on white). Designed for high-clarity daily tracking across four unified modules: Kroky, Deň, Tréning, and Nastavenia.

## Aesthetic & Surface Hierarchy

- Direction: Minimalist Apple Keynote-inspired clinical precision; light-first tonal layering (no dark neon/purple AI gradients, no glassmorphism, no heavy drop shadows, no pure `#000000` on white).
- Surfaces:
  - `--bg-canvas`: `#F5F7FA` (app background)
  - `--surface-card`: `#FFFFFF` (primary cards)
  - `--surface-subtle`: `#EEF2F6` (inputs, chips, secondary rows)
  - `--surface-active`: `#E6EEF8` (selected pill / active state)
- Ink & Borders:
  - `--text-primary`: `#111827`
  - `--text-secondary`: `#4B5563`
  - `--text-muted`: `#6B7280`
  - `--border-hairline`: `#E5E7EB` (1px subtle dividers; prefer tonal separation over borders)
- Accents (semantic only):
  - `--accent-primary`: `#0F4C81` (single primary CTA & active tab indicator)
  - `--status-ok`: `#15803D`, `--status-warn`: `#B45309`, `--status-err`: `#B91C1C`

```yaml
colors:
  bg-canvas: "#F5F7FA"
  surface-card: "#FFFFFF"
  surface-subtle: "#EEF2F6"
  surface-active: "#E6EEF8"
  text-primary: "#111827"
  text-secondary: "#4B5563"
  text-muted: "#6B7280"
  border-hairline: "#E5E7EB"
  accent-primary: "#0F4C81"
  on-accent-primary: "#FFFFFF"
  status-ok: "#15803D"
  on-status-ok: "#FFFFFF"
  status-ok-bg: "#ECFDF5"
  status-warn: "#B45309"
  on-status-warn: "#FFFFFF"
  status-warn-bg: "#FEF3C7"
  status-err: "#B91C1C"
  on-status-err: "#FFFFFF"
  status-err-bg: "#FEE2E2"
```

## Typography & Spacing

- Font stack: `Inter`, system `-apple-system`, sans-serif; `tabular-nums` on ALL weights, steps, kcal, RPE, PR, and dates.
- Scale: Screen title `20px` (600), Section label `12px` uppercase tracking `0.06em`, KPI hero `28px` (700), Body `14px`, Meta/note `12px`.
- Radii: Cards `16px`, Inputs/Selects/Chips `12px`, Buttons `12px` (pill only for small status badges).
- Spacing: Outer padding `16px`, card gap `12px`, internal card padding `16px`, min touch target `44×44px`, breathing room `>= 24px` above primary save/action footer.

```yaml
typography:
  kpi-hero:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.02em
  screen-title:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.01em
  card-title:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
  body:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
  body-strong:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
  section-label:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.06em
  meta:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
  badge:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
```

```yaml
spacing:
  xs: 4px
  sm: 8px
  card-gap: 12px
  outer: 16px
  card-pad: 16px
  footer-gap: 24px
  tap-min: 44px
```

## Shapes

Cards use `16px` radius for clear containment on the `#F5F7FA` canvas. Inputs, selects, chips, and buttons use `12px` radius. Pill (`9999px`) is reserved strictly for small status badges.

```yaml
rounded:
  badge: 9999px
  control: 12px
  card: 16px
```

## Elevation & Depth

Tonal layering replaces drop shadows: `#F5F7FA` canvas, `#FFFFFF` primary cards, `#EEF2F6` recessed inputs/chips, and `#E6EEF8` active selections. Use `1px` `#E5E7EB` hairline dividers only when tonal separation alone is insufficient.

## Motion & Micro-interaction

Motion is crisp and understated. State changes settle in `120ms` and panel switches in `180ms`. No decorative loops or layout-shifting transitions.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  panel-switch:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

Clinical, concise Slovak copy using sentence case for headings, buttons, and labels, and uppercase tracking for 12px section labels. All numeric values (weights, steps, kcal, RPE, PR, dates) use `tabular-nums` and Slovak formatting (`104,3 kg`, `7 500 krokov`, `27. 12.`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`

## Do's & Don'ts

- DO reuse one shared Top Bar (title + sync status pill + date switcher where relevant) and one Bottom Nav (`Kroky`, `Deň`, `Tréning`, `Nastavenia`) across every screen.
- DO keep optional fields (`RPE`, `note`) non-blocking and visually quiet.
- DON'T stack gradients, 3D icons, or multi-color card borders per module.
