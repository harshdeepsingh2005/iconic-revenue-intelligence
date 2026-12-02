---
tags:
  - proposal
  - domain/data-model
source_doc: 04_DATA_MODEL_AND_INTEGRATIONS.md
updated: 2026-12-02
---

# Data Contracts & Timezone Rules

## Mandatory Provenance on Imported Records

Every imported record should preserve:
1. Provider / source name
2. Provider record identifier
3. Internal canonical identifier
4. Source timestamp (where available)
5. Ingestion timestamp
6. Currency & timezone context
7. Mapping status
8. Validation status
9. Raw payload reference (where retention is permitted/appropriate)

## Timezone Discipline (`#confirmed` principle)

- Interpret all stay dates, check-in dates, and pricing dates in the **relevant property/channel local timezone**.
- Store timestamps consistently and retain timezone context alongside date-keyed records.

## Reservation & Availability Lifecycle Handling

Source-of-truth rules must be agreed with the PMS / channel-manager architecture for:
- New bookings
- Modifications
- Cancellations
- No-shows (if supplied)
- Owner blocks
- Maintenance blocks
- Channel blocks
- Duplicate or overlapping reservations
- Partial inventory and multi-unit properties

## Channel & Listing Mapping Rules

Explicitly map:
- Internal property / unit
- Channel
- Channel listing ID & channel-manager listing ID (if applicable)
- Currency & local timezone
- Supported rate plans / pricing entities

> [!danger] Identity Guard
> **Never** assume two channel listings with similar names represent the same internal inventory item.

