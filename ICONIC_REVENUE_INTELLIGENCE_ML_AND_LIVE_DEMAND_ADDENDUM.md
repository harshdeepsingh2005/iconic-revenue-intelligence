# Iconic Revenue Intelligence — ML & Live Demand Intelligence Addendum

**Purpose:** Canonical project-context update for the Iconic PMS-connected dynamic pricing platform.

## 1. Product and architecture

Iconic Revenue Intelligence is intended to become a proprietary, full-featured PriceLabs alternative for Iconic Spaces.

**Iconic PMS is the primary operational source of truth.** Revenue Intelligence consumes canonical PMS data and sends authorised pricing recommendations or publishing commands back through the PMS.

The PMS owns properties, units, reservations, guests, availability, operational rates, channel mappings and OTA connectivity. Revenue Intelligence owns market observations, feature snapshots, forecasts, pricing rules, recommendations, model versions and pricing decision history.

Reuse the existing PMS backend and infrastructure. Do not duplicate PMS functionality or introduce unnecessary microservices.

## 2. Confirmed operating model

The pricing model is hybrid:
- Generate recommendations.
- Allow authorised users to approve or reject.
- Allow automatic publishing only for explicitly authorised properties/channels.
- Enforce minimum/maximum rates and business constraints.
- Record recommendations, approvals, publishing attempts and results.
- Verify channel updates and support rollback where the integration permits it.

The frontend must never publish rates directly to OTAs. Publishing goes through an authorised backend/PMS service.

## 3. Machine-learning architecture

The intended architecture includes distinct but cooperating components. This describes the target design; it does **not** claim that models are already implemented, trained or deployed.

### Regression models
Estimate relationships between nightly price, booking demand, occupancy and revenue. Candidate approaches include Linear/Ridge Regression, Random Forest Regression and gradient boosting/XGBoost.

### Prediction models
Predict booking likelihood or volume, property/date occupancy and cancellation probability where sufficient labelled data exists. Candidate approaches include Logistic Regression, Random Forest and gradient boosting.

### Forecasting models
Project future occupancy, booking demand, ADR and revenue over suitable horizons (for example 7, 14, 30 and 60 days, where data supports them). Evaluate statistical baselines, SARIMAX, Prophet and feature-based gradient boosting.

### Event-impact models
Estimate whether and how strongly local events affect bookings for a specific property and stay date. Learn from historical event periods and observed booking outcomes; do not apply a fixed uplift to every event.

### Price optimisation
Select recommended nightly rates from model predictions and expected demand/revenue, subject to property minimum/maximum prices, availability, booking restrictions, channel rules, manual overrides and publishing permissions. Occupancy maximisation is not automatically the same as revenue maximisation; define the objective explicitly.

## 4. Live Local Demand Intelligence

Build a subsystem that discovers local events and attractions, relates them geographically to properties, and supplies time-specific features to the ML pipeline.

### Event discovery sources
Evaluate event discovery APIs (such as Ticketmaster Discovery API), event listing/ticketing providers (such as Eventbrite subject to access and terms), official venue/stadium/conference-centre calendars, local council/tourism feeds and manually curated high-impact events.

Capture event ID/source, name/category, venue coordinates, start/end time, attendance/capacity where reliable, ticket signals where legitimately accessible, last-updated timestamp and source confidence.

No single event provider should be assumed comprehensive. Verify access, commercial terms, quotas and freshness.

### Attractions and points of interest
Maintain a catalogue of tourist attractions, landmarks, stadiums, arenas, performance venues, conference centres, universities and major visitor destinations. Google Places or another licensed places dataset may help discover and classify places, but must not be represented as a universal live footfall feed.

### Geographic relevance
Store validated coordinates for PMS properties and events/attractions. Derive straight-line distance, driving distance/time and walking/public-transport time where relevant and available. Evaluate a routing service such as Google Routes API, subject to pricing, quota and commercial terms. Distance alone is insufficient; consider travel time, event type, timing and visitor behaviour.

### Peak-day and visitor-demand signals
Use event schedules, attendance/capacity, ticket signals where available, official visitor statistics, weekends, public/school holidays, seasonal patterns, weather, PMS booking pace/occupancy and competitor availability.

Do not claim live visitor counts unless a genuine permitted source provides them. Label proxy or estimated demand signals and retain confidence.

## 5. Feature engineering

Create property-by-stay-date features with source and observation timestamps.

PMS features:
- Property/unit characteristics.
- Stay date, weekday and days to arrival.
- Current occupancy and reservations on the books.
- Booking pace over defined windows.
- Historical occupancy, lead time and length of stay.
- Cancellation patterns.
- Current and historical rates.
- Channel mix and booking source.

Market features:
- Comparable competitor rate distribution.
- Competitor availability.
- Market price position and licensed demand indicators.

Event/location features:
- Event type, scale, start/end and affected nights.
- Event-to-property distance and travel time.
- Attendance/capacity with source and confidence.
- Nearby event count/importance.
- Attraction type and seasonal relevance.

Calendar/environment features:
- Weather observations/forecasts.
- Weekends, public holidays and school holidays.
- Seasonal patterns.

Every feature needs a defined source, update frequency, missing-data behaviour and quality indicator.

## 6. Data prerequisites

Audit existing PMS data before adding tables or integrations.

Required internal data:
- Property/unit inventory and coordinates.
- Historical reservations, creation timestamps and modifications.
- Cancellations/reinstatements.
- Daily availability and blocked-date history.
- Historical rates and rate changes.
- Revenue, discounts and relevant fees.
- Channel/property mappings.
- Minimum-stay and other restrictions.

Aim for 24 months or more of history if available; this is a planning target, not a hard model-training guarantee. Preserve timestamped historical snapshots. Today's calendar cannot reconstruct past prices, availability or booking pace.

External data may include licensed competitor rates/availability, event listings, attraction statistics, public/school holidays, weather and tourism/market-demand statistics.

## 7. PMS events and synchronisation

The PMS should emit internal domain events for reservation creation/modification/cancellation/reinstatement; availability block/unblock; maintenance status; property changes; rate changes/manual overrides; and channel-sync success/failure.

Revenue Intelligence subscribes to canonical PMS events and recalculates affected property/date ranges.

Reliability requirements:
- Durable event inbox.
- Idempotency and duplicate detection.
- Retry with backoff and dead-letter handling.
- Safe replay and out-of-order protection.
- Scheduled reconciliation against authoritative PMS records.
- Monitoring and audit logs.

External channel webhooks should normally enter through the PMS integration layer. Revenue Intelligence should consume canonical PMS events rather than independently recreating booking integrations.

## 8. Pricing decision flow

1. Ingest canonical PMS data and external observations.
2. Validate, normalise and timestamp.
3. Generate property/date features.
4. Detect relevant events and local-demand signals.
5. Run prediction and forecasting models.
6. Estimate demand, occupancy, cancellation and revenue outcomes.
7. Optimise rates within business constraints.
8. Explain recommendations and supporting signals.
9. Request approval or use authorised automatic publishing.
10. Publish through the PMS integration service.
11. Verify channel result and retain outcome.
12. Compare actual outcomes with forecasts for future model evaluation.

An event must not automatically trigger a fixed percentage increase. Estimate its effect from historical evidence and current demand signals. If evidence is weak, lower confidence, avoid aggressive uplift and/or require human approval.

## 9. Validation and governance

- Establish baseline models.
- Use time-based train/validation/test splits.
- Backtest without future-data leakage.
- Evaluate forecast error and calibration.
- Evaluate event-impact estimates against observed booking outcomes.
- Version datasets, features, models and recommendations.
- Monitor data/model drift and missing data.
- Run live shadow pricing before expanding automation.

Never fabricate model metrics, training status, revenue uplift or business results.

## 10. Implementation order

1. Audit PMS schema, APIs, events and channel integrations.
2. Confirm data access and retrieve historical data.
3. Verify PMS event delivery and reconciliation.
4. Build timestamped pricing, occupancy and booking-pace datasets.
5. Integrate event, places, routing, holiday, weather and market sources.
6. Build feature engineering and data-quality checks.
7. Train/evaluate baseline regression, prediction and forecasting models.
8. Develop event-impact estimation.
9. Build constrained price optimisation.
10. Add approval, authorised publishing, verification and rollback.
11. Backtest and run shadow mode before production automation.

## 11. Coding-agent rules

- Inspect the current repositories and project documentation first.
- Preserve existing confirmed architecture and locked dark/light UI themes.
- Treat Iconic PMS as the operational source of truth.
- Do not duplicate PMS functionality.
- Verify whether models are actually implemented/trained; do not assume.
- Do not replace regression, prediction, forecasting or optimisation with fixed event rules.
- Treat Live Local Demand Intelligence as an ML feature/data subsystem.
- Verify external API capabilities, permissions, pricing, quotas and licences.
- Separate confirmed facts, implementation evidence, proposals and open questions.
- Do not invent credentials, datasets, test results or model performance.
- Do not enable production auto-publishing during prerequisite/audit work.
