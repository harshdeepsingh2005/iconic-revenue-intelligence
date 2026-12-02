# Product Vision and Scope

**Product:** Iconic Revenue Intelligence\
**Customer:** Iconic Spaces Cardiff Ltd.\
**Status:** Working baseline

## 1. Vision

Build a proprietary revenue-management and dynamic-pricing platform for
short-term-rental properties. The system should use portfolio data,
reservations, availability, booking pace, seasonal patterns, and
relevant market context to recommend nightly rates and, where
authorised, distribute approved rates to connected channels.

The platform should explain its recommendations. An operator should be
able to understand the proposed price, the major factors behind it, the
confidence/data-quality context, and whether the rate is merely
recommended, approved, submitted, accepted, or verified.

## 2. Confirmed decisions

  -----------------------------------------------------------------------
  Topic                               Decision
  ----------------------------------- -----------------------------------
  Product strategy                    Build a complete proprietary
                                      PriceLabs alternative

  Pricing dependency                  Do not rely on PriceLabs as the
                                      core calculation engine

  Operating model                     Hybrid recommendations and
                                      authorised automatic publishing

  UI themes                           Lock Obsidian Meridian dark mode
                                      and Revenue Intelligence Enterprise
                                      light mode

  Theme relationship                  Two modes of one product

  Initial customer                    Iconic Spaces

  Longer-term direction               Potential standalone SaaS product
  -----------------------------------------------------------------------

## 3. Initial customer and inventory

Previous discussions referenced approximately 19--20 properties, with
20--25 also mentioned as a broader portfolio range. The exact current
property and unit count is not established in this specification and
must be confirmed from the live portfolio data.

The product should support portfolio-level oversight and property-level
pricing configuration. If a property contains multiple independently
priced units, the data model must represent that distinction.

## 4. Channel scope

The channels previously discussed are: - Airbnb - Booking.com - Vrbo

Beds24 was previously identified as the preferred channel-manager
integration direction. This is a preferred direction, not a verified API
capability or final integration contract. Confirm rate-write,
restriction, availability, mapping, acknowledgement, and verification
behaviour before committing to implementation.

## 5. Core product capabilities

### 5.1 Revenue overview

Portfolio and property views for revenue, occupancy, ADR, RevPAR,
booking pace, forecasts, recommendations requiring attention, and
integration health.

### 5.2 Dynamic pricing calendar

Nightly rate view with current, recommended, approved, and published
values; occupancy and availability context; recommendation state; manual
overrides; and bulk review.

### 5.3 Pricing configuration

Property-level base rates, floors, ceilings, weekday/weekend rules,
seasonal adjustments, lead-time rules, demand adjustments, excluded
dates, and automation permissions.

### 5.4 Recommendations

Explainable nightly recommendations with inputs, applied constraints,
confidence/data-quality context, and review actions.

### 5.5 Distribution

Controlled rate publishing, job tracking, error handling, and
verification where supported by the connected channel.

### 5.6 Analytics and forecasting

Historical performance, booking pace, lead-time analysis, demand
forecasts, and model-assisted pricing after validation.

## 6. User and operational needs

The platform should support users who need to: - Understand portfolio
performance. - Drill into a specific property and date. - Review pricing
recommendations. - Approve, reject, or adjust rates. - Authorise
automatic publishing within a defined scope. - Monitor whether rates
were actually distributed. - Investigate failed or unexpected changes. -
Review who changed a rule, approved a rate, or initiated a publishing
action.

Detailed user roles and permissions remain to be defined.

## 7. Product boundaries

This product is the revenue intelligence and pricing system. It may
consume data from the Iconic Spaces PMS and channel manager, but it
should not duplicate every PMS responsibility.

The pricing engine must remain independent of the UI and of
provider-specific integration payloads.

## 8. Future SaaS direction

The architecture should leave room for: - Multiple
organisations/tenants. - Tenant-level data isolation. - Organisation and
property onboarding. - Role-based access control. - Subscription plans
and billing. - Usage limits and plan entitlements. - Tenant-specific
rules and integrations. - Support and administration tooling.

These are future considerations, not a claim that SaaS tenancy or
billing is already implemented.

## 9. Success measures to define

Do not invent targets before baseline data is available. Candidate
measures include: - Recommendation coverage. - Percentage of
recommendations reviewed. - Publishing success and verification rates. -
Rate-update failure rate. - Forecast error by horizon and property. -
Operator time spent on pricing administration. - Revenue and occupancy
performance against a defensible comparison baseline.

The business must define measurement windows, denominators, and
comparison methodology before these become formal KPIs.

## 10. Open scope questions

-   Exact property and unit inventory.
-   User roles and permission boundaries.
-   Whether minimum-stay and other restrictions are in initial scope.
-   Whether competitor benchmarking is part of the first release or a
    later module.
-   Whether the first release includes forecasting or starts with
    descriptive analytics and rules-based recommendations.
