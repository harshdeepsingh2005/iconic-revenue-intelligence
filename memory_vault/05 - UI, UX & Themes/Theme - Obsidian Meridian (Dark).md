---
tags:
  - confirmed
  - open-question
  - domain/ui
source_doc: 06_UI_UX_AND_THEME_SPECIFICATION.md
updated: 2026-12-02
---

# Theme — Obsidian Meridian (Dark)

> [!warning] Token Reconciliation Required (`#open-question`)
> The detailed brand palette (`#0B132B` canvas, `#3B82F6` primary cobalt, `#14B8A6` teal) and the semantic token block (`#0b1326` surface, `#adc6ff` primary, `#4fdbc8` secondary) contain differing hex values. **Establish one canonical token mapping before implementation; do not silently mix them.**

## Brand Style

High-precision executive visual language: deep architectural darkness, layered analytical surfaces, luminous data points, restrained micro-glows.

## Detailed Brand Palette

| Role | Hex |
| :--- | :--- |
| Canvas base | `#0B132B` |
| Surface level 1 | `#0F172A` |
| Surface level 2 | `#111C38` |
| Surface level 3 / hover | `#1E293B` |
| Primary cobalt | `#3B82F6` |
| Vibrant blue | `#60A5FA` |
| Analytical teal | `#14B8A6` |
| Success | `#22C55E` |
| Warning | `#F59E0B` |
| Critical | `#EF4444` |
| High-contrast text | `#F8FAFC` |
| Muted text | `#94A3B8` |
| Borders | `#334155` |

## Semantic Token Block (from Source Spec)

| Token | Hex | Token | Hex |
| :--- | :--- | :--- | :--- |
| Surface | `#0b1326` | On surface | `#dae2fd` |
| Surface dim | `#0b1326` | On surface variant | `#c2c6d6` |
| Surface bright | `#31394d` | Outline | `#8c909f` |
| Surface container lowest | `#060e20` | Outline variant | `#424754` |
| Surface container low | `#131b2e` | Primary token | `#adc6ff` |
| Surface container | `#171f33` | Secondary token | `#4fdbc8` |
| Surface container high | `#222a3d` | Tertiary token | `#a4c9ff` |
| Surface container highest | `#2d3449` | Error | `#ffb4ab` |

## Typography Scale

- **Plus Jakarta Sans**: Display large `48px/700` (mobile `32px/700`), Headline L/M/S `32/24/20px` (`600`), Metric XL `36px/700`, Metric MD `24px/700`.
- **Inter**: Body L/M/S `16/14/12px` (`400`), Label M `14px/500`, Label S `12px/600`.
- Enforce `tnum` + `zero` for financial values.

## Layout, Shapes & Specialised Components

- **Grid**: Desktop 12 cols (`2rem` margin, `1.5rem` gutter, max `1600px`), Tablet 8 cols (`1.5rem`/`1.25rem`), Mobile 4 cols (`1rem`/`1rem`), `4px/8px` spacing rhythm.
- **Rows**: Compact `36px`, standard `48px`.
- **Responsive**: Mobile chart controls -> contextual drawers, KPI tiles stack; Tablet secondary telemetry -> expandable overlays.
- **Radii**: Micro controls `4px`, cards/panels `8px`, dialogs/overlays `12px`, telemetry badges pill-shaped.
- **Specialised components**: **Waterfall Delta Bar**, **Pipeline Confidence Meter**, optional cobalt-to-teal top-edge accent on active analytical cards, controlled low-spread cobalt glow for selected states.

