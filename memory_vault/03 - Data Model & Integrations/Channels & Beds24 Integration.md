---
tags:
  - unverified
  - domain/integrations
source_doc:
  - 00_README_AND_DOCUMENT_MAP.md
  - 01_PRODUCT_VISION_AND_SCOPE.md
  - 04_DATA_MODEL_AND_INTEGRATIONS.md
updated: 2026-12-02
---

# Channels & Beds24 Integration

## OTA Scope (`#unverified` capabilities)

Previously discussed OTAs:
- **Airbnb**
- **Booking.com**
- **Vrbo**

> [!warning] Never Assume Channel Parity
> Different OTAs vary in rate plans, restrictions, fee models, currency handling, and update acknowledgement. Do not assume identical capabilities across Airbnb, Booking.com, and Vrbo.

## Beds24 (`#unverified` live account; v2 client exists in PMS)

> [!important] Architectural Rule (`2026-12-02`)
> **Iconic PMS owns the Beds24 connection.** Revenue Intelligence must send authorised pricing commands **back through the PMS** rather than calling Beds24 directly.

**Audited in `pms-app` (`2026-12-02`)**:
- `src/lib/beds24/client.ts` implements Beds24 API v2 (`/authentication/setup`, `/authentication/token`, `/bookings`, `/properties`, `/inventory/rooms/calendar` `POST`).
- `src/app/api/webhooks/beds24/route.ts` verifies inbound webhook token with `crypto.timingSafeEqual`.
- **Gaps found**:
  - `beds24_config` is **not yet populated** in `pms-app/prisma/dev.db` (`SystemSetting`).
  - **No read-back verification** (`GET /inventory/rooms/calendar`) after `updateCalendar` `POST`.
  - `Beds24SyncService.syncBookingToPMS` falls back to `prisma.property.findFirst()` when mapping fails (unsafe — must be removed).
  - `ChannelMarkupConfig` (`pricing/types.ts`) is not applied across OTA channels in `updateCalendar`.

Verify against actual Beds24 account, API docs, and PMS mappings before enabling publishing:

- [ ] Authentication & permissions (confirm `beds24_config` & `BEDS24_WEBHOOK_SECRET` in production)
- [ ] Read access to reservations & availability
- [ ] Rate-write capability (`price1`, per-channel rate plans/markups)
- [ ] Restriction-write capability (`minStay`, CTA/CTD if required in V1)
- [ ] Listing & room/unit mapping for all 23 properties (removing `findFirst()` fallback)
- [ ] Acknowledgement & error semantics + rate limits
- [ ] Verification / read-back capability (`GET /inventory/rooms/calendar`)
- [ ] Channel-specific limitations across **Airbnb**, **Booking.com**, and **Vrbo**

## Market & Event Providers (`#open-question`)

No provider is confirmed yet. Evaluate candidates on:
- Geographic coverage (Cardiff / UK portfolio) & comparable inventory coverage
- Data freshness & historical depth
- Permitted use & licensing terms
- API reliability, rate limits & cost
- Currency & fee consistency (cleaning/service fees)

## Adapter Pattern Rules

Provider-specific connectors must:
1. Authenticate securely (no secrets in code/logs — see [[Security, Operations & SaaS Readiness]]).
2. Fetch or submit provider data.
3. Validate payloads & map to canonical internal objects.
4. Preserve source & timestamp metadata.
5. Return structured success/failure outcomes.
6. **Never embed pricing policy inside connector code.**

## Integration Testing Checklist

Use sandbox/test accounts where available. **Never test live rate publishing against real guest-facing listings without explicit authorisation and a controlled test plan.**

Test cases required:
- Authentication expiry
- Invalid listing mappings & missing fields
- Duplicate webhook or import events
- Reservation modifications & cancellations
- Rate-write acceptance & rejection
- Rate limits & timeout after request submission
- Retry & idempotency
- Read-back verification mismatch
- Channel-specific date/time & currency handling

