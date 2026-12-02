# Iconic Spaces Dynamic Pricing --- Documentation Pack

**Status:** Working baseline, 30 November 2026\
**Product:** Iconic Revenue Intelligence\
**Initial customer:** Iconic Spaces Cardiff Ltd.

## Purpose

This pack splits the product baseline into specialised Markdown
documents so that each can be reviewed, assigned, implemented, and
maintained independently.

## Document map

  ------------------------------------------------------------------------------------
  File                                             Responsibility
  ------------------------------------------------ -----------------------------------
  `01_PRODUCT_VISION_AND_SCOPE.md`                 Product vision, users, scope,
                                                   confirmed decisions, boundaries

  `02_SYSTEM_ARCHITECTURE.md`                      Logical architecture, services,
                                                   data flow, deployment
                                                   considerations

  `03_PRICING_ENGINE_SPECIFICATION.md`             Pricing inputs, rules engine,
                                                   formula, constraints,
                                                   recommendations

  `04_DATA_MODEL_AND_INTEGRATIONS.md`              Canonical entities, data contracts,
                                                   OTA/channel-manager integration

  `05_APPROVAL_PUBLISHING_AND_AUDIT.md`            Recommendation lifecycle,
                                                   permissions, publishing,
                                                   verification, audit

  `06_UI_UX_AND_THEME_SPECIFICATION.md`            Screens, dark/light themes, design
                                                   tokens, responsive and
                                                   accessibility rules

  `07_ANALYTICS_FORECASTING_AND_ML.md`             KPIs, descriptive analytics,
                                                   forecasting and model evaluation

  `08_IMPLEMENTATION_ROADMAP_AND_TEST_PLAN.md`     Phases, acceptance criteria,
                                                   testing, release gates, open
                                                   decisions

  `09_SECURITY_OPERATIONS_AND_SAAS_READINESS.md`   Security, reliability, monitoring,
                                                   operational controls, future SaaS
  ------------------------------------------------------------------------------------

## Confirmed product decisions

1.  Build a proprietary, complete PriceLabs alternative. PriceLabs is
    not to be the core pricing calculation dependency.
2.  Use a hybrid operating model: recommendations plus automatic
    publishing only when explicitly authorised.
3.  Lock the supplied dark and light UI themes for now:
    -   Dark: **Obsidian Meridian**
    -   Light: **Revenue Intelligence Enterprise**
4.  Treat the two themes as modes of one product, not separate products.
5.  Iconic Spaces is the initial deployment target.
6.  Preserve the longer-term possibility of offering the platform as
    standalone SaaS.

## Previously discussed directions that require validation

-   OTA scope: Airbnb, Booking.com, Vrbo.
-   Beds24 was previously identified as the preferred channel-manager
    integration direction.
-   Portfolio size was variously discussed as approximately 19--20
    properties and a broader 20--25 range. Confirm current inventory
    from source data.
-   A transparent rules-based engine was discussed as the initial
    pricing stage.
-   Statistical modelling, demand forecasting, event intelligence and
    competitor benchmarking were discussed as later capabilities.

## Rules for using this pack

-   Confirmed decisions must not be silently changed.
-   Label proposals as proposals.
-   Do not invent property data, booking data, market rates, model
    results, API capabilities, or performance metrics.
-   Do not mark a rate as published until the relevant integration
    response and verification rules support that status.
-   Treat integration capabilities as unverified until checked against
    the actual account, API documentation, and channel mapping.
-   Treat all formula factors and thresholds as uncalibrated until
    validated on Iconic Spaces data.

## Suggested implementation reading order

Read `01` and `02` first. Then use `03`, `04`, and `05` for core backend
implementation. Use `06` for frontend implementation, `07` for
analytics/ML, and `08`--`09` for delivery and operations.

## Source theme files

The locked theme specifications are based on the two user-supplied
design documents: - Obsidian Meridian (dark). - Revenue Intelligence
Enterprise (light).

Where the supplied theme documents contain differing semantic-token and
brand-palette values, this pack preserves the distinction and calls for
a canonical token mapping during implementation.
