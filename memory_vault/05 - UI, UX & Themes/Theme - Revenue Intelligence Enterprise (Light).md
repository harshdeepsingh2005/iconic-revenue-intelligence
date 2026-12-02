---
tags:
  - confirmed
  - open-question
  - domain/ui
source_doc: 06_UI_UX_AND_THEME_SPECIFICATION.md
updated: 2026-12-02
---

# Theme — Revenue Intelligence Enterprise (Light)

> [!warning] Token Reconciliation Required (`#open-question`)
> The detailed brand palette (`#F5F7FA` canvas, `#17365D` navy, `#2563EB` blue) and the semantic token block (`#f9f9ff` surface, `#002043` primary, `#0051d5` secondary) differ. **Establish one canonical token mapping before implementation; do not silently mix them.**

## Brand Style

High-trust, authoritative enterprise analytics for hospitality revenue leaders: restrained, calculated, crisp borders, high-density legibility, clear financial hierarchy.

## Detailed Brand Palette

| Role | Hex |
| :--- | :--- |
| Primary navy | `#17365D` |
| Secondary / brand blue | `#2563EB` |
| Tertiary / accent teal | `#0D9488` |
| Accent light blue | `#DBEAFE` |
| Canvas base | `#F5F7FA` |
| Surface / card | `#FFFFFF` |
| Primary text | `#172B4D` |
| Secondary text | `#64748B` |
| Borders / dividers | `#E2E8F0` |
| Positive | `#16A34A` |
| Warning | `#F59E0B` |
| Critical | `#DC2626` |

## Semantic Token Block (from Source Spec)

| Token | Hex | Token | Hex |
| :--- | :--- | :--- | :--- |
| Surface | `#f9f9ff` | On surface | `#041b3c` |
| Surface dim | `#cadaff` | On surface variant | `#43474e` |
| Surface bright | `#f9f9ff` | Outline | `#74777f` |
| Surface container lowest | `#ffffff` | Outline variant | `#c4c6cf` |
| Surface container low | `#f1f3ff` | Primary token | `#002043` |
| Surface container | `#e8edff` | Secondary token | `#0051d5` |
| Surface container high | `#e0e8ff` | Tertiary token | `#002522` |
| Surface container highest | `#d7e2ff` | Error | `#ba1a1a` |

## Typography Scale

- **Plus Jakarta Sans**: Display large `32px/700` (mobile `24px/700`), Headline M/S `20/16px` (`600`), Metric L `28px/700`, Metric M `22px/600`.
- **Inter**: Body M/S `14/13px` (`400`), Table data `13px/500`, Label M `12px/600`, Label caps `11px/700`, Micro `10px/600`.

## Layout, Shapes & Components

- **Grid**: Desktop 12 cols (`24px` margins; `24px` gutter large / `16px` standard), Sidebar `256px` expanded / `64px` collapsed; Tablet 8 cols (`16px`/`12px`); Mobile 4 cols (`16px`/`8px`).
- **Rows & Controls**: Standard row `44px`, dense row `36px`, table header `36px`, compact control bars & inputs `36px` (`32px` compact bar), card padding `12–16px`.
- **Responsive**: Tablet secondary panels -> slide-out drawers; Mobile KPI cards stack, tables horizontally scroll with sticky identity columns.
- **Shapes & Controls**: Cards `8px` radius with `#E2E8F0` border, controls `6–8px` radius, badges pill-shaped, visible blue dual-ring focus.
- **Buttons**: Primary `#17365D` (white text), Secondary `#2563EB` (white text), Neutral outline white + `#E2E8F0` border.

