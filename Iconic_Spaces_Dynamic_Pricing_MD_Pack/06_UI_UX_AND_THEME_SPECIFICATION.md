# UI/UX and Locked Theme Specification

**Product:** Iconic Revenue Intelligence\
**Status:** Two supplied themes locked for now

## 1. Theme decision

The two supplied designs are the locked UI themes for the current
baseline:

1.  **Dark mode --- Obsidian Meridian**
2.  **Light mode --- Revenue Intelligence Enterprise**

They are two modes of one application. They must share the same
information architecture, component behaviour, data meaning, and
interaction patterns.

Do not add further themes to this baseline unless explicitly requested.

## 2. Shared design principles

-   Enterprise revenue analytics.
-   High information clarity and signal-to-noise ratio.
-   Strong numerical hierarchy.
-   Legible high-density tables.
-   Consistent chart and calendar semantics.
-   Responsive layouts.
-   Tabular numerals for financial/operational data.
-   Plus Jakarta Sans for headings and prominent metrics.
-   Inter for body text, labels, tables, and controls.
-   Status must not be communicated by colour alone.

## 3. Product screens

### Revenue Overview

Portfolio revenue, occupancy, ADR, RevPAR, booking pace, forecast,
recommendations requiring attention, and integration health.

### Dynamic Pricing Calendar

Nightly rates; current, recommended, approved, and published values;
availability context; recommendation state; date selection; bulk review;
manual overrides.

### Property Pricing Details

Property-level performance, base rate, minimum/maximum, pricing history,
forecast, recommendation explanation, channel mapping, and sync status.

### Market Intelligence

Comparable market observations, events, holidays, demand indicators,
source timestamps, comparability, and confidence.

### Pricing Recommendations

Pending recommendations, proposed changes, explanations, confidence/data
quality, defensible estimated impact, and approve/reject/edit actions.

### Performance and Forecasting

Historical revenue/occupancy, ADR, RevPAR, booking pace, lead time,
forecasts, uncertainty, and actual-vs-forecast comparisons.

### Pricing Rules

Base rates, floors/ceilings, weekday/weekend, seasonal, lead-time,
occupancy/demand, event adjustments, overrides, and automation
permissions.

### Publishing and Integration Monitor

Queued updates, attempts, verified updates, failures, channel
connectivity, last successful sync, errors, and retry actions.

### Audit and Change History

User actions, pricing runs, approvals, rule changes, publishing actions,
and integration outcomes.

## 4. Dark theme --- Obsidian Meridian

### Brand and style

High-precision executive visual language for revenue intelligence and
predictive analytics. Deep architectural darkness, layered analytical
surfaces, luminous data points, and restrained micro-glows.

### Detailed brand palette

  Role                      Value
  ------------------------- -----------
  Canvas base               `#0B132B`
  Surface level 1           `#0F172A`
  Surface level 2           `#111C38`
  Surface level 3 / hover   `#1E293B`
  Primary cobalt            `#3B82F6`
  Vibrant blue              `#60A5FA`
  Analytical teal           `#14B8A6`
  Success                   `#22C55E`
  Warning                   `#F59E0B`
  Critical                  `#EF4444`
  High-contrast text        `#F8FAFC`
  Muted text                `#94A3B8`
  Borders                   `#334155`

### Semantic tokens from the supplied token block

  Token                       Value
  --------------------------- -----------
  Surface                     `#0b1326`
  Surface dim                 `#0b1326`
  Surface bright              `#31394d`
  Surface container lowest    `#060e20`
  Surface container low       `#131b2e`
  Surface container           `#171f33`
  Surface container high      `#222a3d`
  Surface container highest   `#2d3449`
  On surface                  `#dae2fd`
  On surface variant          `#c2c6d6`
  Outline                     `#8c909f`
  Outline variant             `#424754`
  Primary token               `#adc6ff`
  Secondary token             `#4fdbc8`
  Tertiary token              `#a4c9ff`
  Error                       `#ffb4ab`

**Token reconciliation required:** The semantic token block and detailed
brand palette contain differing values for some roles. The detailed
canvas also appears as `#0B1326` in the token block and `#0B132B` in the
brand section. Establish one canonical mapping before implementation; do
not silently mix the two.

### Typography

-   Plus Jakarta Sans: display, headlines, prominent metrics.
-   Inter: body, labels, tables, controls.
-   Use tabular figures (`tnum`) and slashed zeros (`zero`) for
    financial values.

  Style                  Font                  Size   Weight
  ---------------------- ------------------- ------ --------
  Display large          Plus Jakarta Sans     48px      700
  Display large mobile   Plus Jakarta Sans     32px      700
  Headline large         Plus Jakarta Sans     32px      600
  Headline medium        Plus Jakarta Sans     24px      600
  Headline small         Plus Jakarta Sans     20px      600
  Metric XL              Plus Jakarta Sans     36px      700
  Metric MD              Plus Jakarta Sans     24px      700
  Body large             Inter                 16px      400
  Body medium            Inter                 14px      400
  Body small             Inter                 12px      400
  Label medium           Inter                 14px      500
  Label small            Inter                 12px      600

### Layout

-   Desktop: 12-column grid, 2rem margins, 1.5rem gutters, maximum
    content width 1600px.
-   Tablet: 8 columns, 1.5rem margins, 1.25rem gutters.
-   Mobile: 4 columns, 1rem margins and gutters.
-   4px/8px spacing rhythm.
-   Compact rows: 36px; standard rows: 48px.
-   Mobile chart controls collapse into contextual drawers; KPI tiles
    stack.
-   Tablet secondary telemetry panels collapse into expandable overlays.

### Elevation and shapes

-   Tonal surface stacking and hairline borders.
-   Restrained ambient shadow for floating overlays.
-   Optional subtle cobalt-to-teal top-edge accent on active analytical
    cards.
-   Controlled low-spread cobalt glow for selected states.
-   Micro controls: 4px radius.
-   Cards/panels: 8px radius.
-   Dialogs/overlays: 12px radius.
-   Telemetry badges: pill-shaped.

### Components

-   Primary button: `#3B82F6` with light text.
-   Secondary/outline: dark surface, structural border.
-   Ghost: transparent, muted text.
-   Sticky table headers where useful; uppercase compact labels; subtle
    dividers and hover states.
-   Specialised components in supplied design: Waterfall Delta Bar and
    Pipeline Confidence Meter.

## 5. Light theme --- Revenue Intelligence Enterprise

### Brand and style

High-trust, authoritative enterprise analytics for hospitality revenue
leaders. Restrained, calculated, high-density legibility and clear
financial hierarchy.

### Detailed brand palette

  Role                     Value
  ------------------------ -----------
  Primary navy             `#17365D`
  Secondary / brand blue   `#2563EB`
  Tertiary / accent teal   `#0D9488`
  Accent light blue        `#DBEAFE`
  Canvas base              `#F5F7FA`
  Surface / card           `#FFFFFF`
  Primary text             `#172B4D`
  Secondary text           `#64748B`
  Borders / dividers       `#E2E8F0`
  Positive                 `#16A34A`
  Warning                  `#F59E0B`
  Critical                 `#DC2626`

### Semantic tokens from supplied token block

  Token                       Value
  --------------------------- -----------
  Surface                     `#f9f9ff`
  Surface dim                 `#cadaff`
  Surface bright              `#f9f9ff`
  Surface container lowest    `#ffffff`
  Surface container low       `#f1f3ff`
  Surface container           `#e8edff`
  Surface container high      `#e0e8ff`
  Surface container highest   `#d7e2ff`
  On surface                  `#041b3c`
  On surface variant          `#43474e`
  Outline                     `#74777f`
  Outline variant             `#c4c6cf`
  Primary token               `#002043`
  Secondary token             `#0051d5`
  Tertiary token              `#002522`
  Error                       `#ba1a1a`

**Token reconciliation required:** The detailed brand section specifies
`#F5F7FA` canvas while the semantic token block specifies `#f9f9ff`. The
primary and secondary semantic tokens also differ from the detailed
brand palette. Establish one canonical mapping before implementation.

### Typography

  Style                  Font                  Size   Weight
  ---------------------- ------------------- ------ --------
  Display large          Plus Jakarta Sans     32px      700
  Display large mobile   Plus Jakarta Sans     24px      700
  Headline medium        Plus Jakarta Sans     20px      600
  Headline small         Plus Jakarta Sans     16px      600
  Metric large           Plus Jakarta Sans     28px      700
  Metric medium          Plus Jakarta Sans     22px      600
  Body medium            Inter                 14px      400
  Body small             Inter                 13px      400
  Table data             Inter                 13px      500
  Label medium           Inter                 12px      600
  Label caps             Inter                 11px      700
  Micro                  Inter                 10px      600

### Layout

-   Desktop: 12 columns.
-   Sidebar: 256px expanded, 64px collapsed.
-   Large desktop: 24px margins and gutters.
-   Standard desktop: 24px margins, 16px gutters.
-   Tablet: 8 columns, 16px margins, 12px gutters.
-   Mobile: 4 columns, 16px margins, 8px gutters.
-   Standard data rows: 44px; dense rows: 36px.
-   Compact control bars: 32px.
-   Card padding: 12--16px.
-   Tablet secondary panels become slide-out drawers.
-   Mobile KPI cards stack; tables use horizontal scrolling and sticky
    identity columns.

### Elevation and shapes

-   Flat structural layering with crisp borders.
-   White analytical cards with `#E2E8F0` borders.
-   Restrained shadows for popovers and modals.
-   Visible blue dual-ring focus.
-   Cards: standard 8px radius.
-   Controls: 6--8px radius.
-   Badges: fully rounded pills.

### Components

-   Primary button: `#17365D`, white text.
-   Secondary action: `#2563EB`, white text.
-   Neutral outline: white with `#E2E8F0` border.
-   Ghost: transparent with muted text.
-   KPI cards: label, metric, delta badge, comparative-period text.
-   Tables: 36px header, 44px standard row, 36px dense row; right-align
    currency/metrics.
-   Filters: 36px segmented container; selected segment uses white
    surface and navy text.
-   Status badges: positive green, warning amber, critical red,
    informational blue.
-   Inputs: 36px standard height, white surface, blue focus state.

## 6. Cross-theme requirements

-   User can switch light/dark mode.
-   Preference should persist across sessions where supported.
-   Switching themes must not change data meaning or page layout.
-   All reusable components must consume theme tokens rather than
    hardcoded one-off colours.
-   Charts, calendar cells, tables, badges, tooltips, popovers, modals,
    and drawers must be theme-aware.
-   Positive, warning, critical, and informational states must retain
    consistent meaning.
-   Never rely on colour alone to communicate a state.

## 7. Accessibility

-   Sufficient text and control contrast.
-   Visible keyboard focus.
-   Semantic control labels.
-   Accessible chart summaries or data alternatives.
-   Important information must not be hover-only.
-   Keyboard support for menus, dialogs, tables, and date controls.
-   Test both themes at desktop, tablet, and mobile breakpoints.
