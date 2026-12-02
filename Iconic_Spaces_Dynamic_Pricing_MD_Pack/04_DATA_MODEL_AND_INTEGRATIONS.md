# Data Model and Integration Specification

**Product:** Iconic Revenue Intelligence\
**Status:** Canonical entities proposed; providers and contracts
unverified

## 1. Purpose

Define the internal data concepts required for pricing and revenue
intelligence, and establish how external systems should be integrated
without coupling core business logic to provider-specific payloads.

## 2. Candidate canonical entities

The final schema must be derived from actual source systems and
confirmed workflows. The following is a starting entity inventory.

  -----------------------------------------------------------------------
  Entity                              Purpose
  ----------------------------------- -----------------------------------
  Organisation                        Business/account boundary; useful
                                      for future SaaS

  User                                Authenticated person

  Role / Permission                   Access control

  Property                            Managed property

  Unit / Room                         Independently priced inventory, if
                                      applicable

  Channel                             OTA or distribution channel

  Channel Listing                     Mapping between internal inventory
                                      and channel listing

  Reservation                         Booking record

  Reservation Status History          Reservation lifecycle changes

  Availability / Inventory            Available and blocked inventory

  Daily Property Performance          Derived daily performance measures

  Daily Market Observation            External comparable rate
                                      observation

  Local Event                         Event and holiday signal

  Pricing Policy                      Reusable policy definition

  Property Pricing Configuration      Property-specific pricing settings

  Pricing Rule                        Individual rule and parameters

  Pricing Run                         Execution metadata

  Pricing Recommendation              Recommended nightly price

  Recommendation Explanation          Factor and reason trace

  Approval                            User/system decision

  Publishing Job                      Intended channel update

  Publishing Attempt                  Individual dispatch attempt

  Channel Rate Snapshot               Observed channel rate

  Audit Event                         Trace of material action

  Forecast Run                        Forecast execution

  Model Version                       Model lineage

  Data Quality Record                 Data validation and freshness
                                      result
  -----------------------------------------------------------------------

## 3. Important data relationships

-   An organisation can manage multiple properties.
-   A property may contain one or more independently priced units.
-   A property/unit can map to multiple channel listings.
-   Reservations must map to the relevant internal property/unit and
    channel listing where possible.
-   A pricing run can produce many recommendations.
-   A recommendation can have an approval decision and one or more
    publishing jobs.
-   A publishing job can have multiple attempts.
-   A channel rate snapshot records an observed state, not merely an
    intended update.
-   Pricing rules and model versions must be versioned or otherwise
    traceable.

## 4. Data contract principles

Every imported record should preserve: - Provider/source name. -
Provider record identifier. - Internal canonical identifier. - Source
timestamp, where available. - Ingestion timestamp. - Currency and
timezone context. - Mapping status. - Validation status. - Raw payload
reference where retention is permitted and appropriate.

Dates must be interpreted in the relevant property/channel timezone.
Store timestamps consistently and retain the timezone context needed to
interpret local check-in dates and pricing dates.

## 5. Reservation and availability handling

Define how to handle: - New bookings. - Modifications. -
Cancellations. - No-shows, if supplied. - Owner blocks. - Maintenance
blocks. - Channel blocks. - Duplicate or overlapping reservations. -
Partial inventory and multi-unit properties.

The exact source of truth for each status must be agreed with the
PMS/channel-manager architecture.

## 6. Channel and listing mapping

Maintain explicit mappings between: - Internal property/unit. -
Channel. - Channel listing identifier. - Channel-manager listing
identifier, if applicable. - Currency. - Local timezone. - Supported
rate plans or pricing entities.

Never assume that two channel listings with similar names are the same
inventory item.

## 7. Integration direction

### 7.1 OTA channels discussed

-   Airbnb
-   Booking.com
-   Vrbo

### 7.2 Beds24

Beds24 was previously identified as the preferred channel-manager
direction. Validate the actual account/API capabilities before
implementation: - Authentication and permissions. - Read access to
reservations and availability. - Rate-write capability. -
Restriction-write capability, if required. - Listing and room mapping. -
Acknowledgement and error semantics. - Rate limits. -
Verification/read-back capability. - Channel-specific limitations.

Do not assume identical capabilities across all OTAs.

### 7.3 Market and event providers

No provider has been confirmed. Select providers only after
evaluating: - Geographic coverage. - Comparable inventory coverage. -
Data freshness. - Historical depth. - Permitted use and terms. - API
reliability. - Cost. - Rate limits. - Currency and fee consistency.

## 8. Adapter pattern

Provider-specific connectors should: 1. Authenticate securely. 2. Fetch
or submit provider data. 3. Validate provider payloads. 4. Map to
canonical internal objects. 5. Preserve source and timestamp metadata.
6. Return structured success/failure information. 7. Avoid embedding
pricing policy inside connector code.

The pricing engine should consume canonical internal data and should not
need to understand provider-specific JSON structures.

## 9. Integration testing

Use sandbox/test accounts where available. Test: - Authentication
expiry. - Invalid listing mappings. - Missing fields. - Duplicate
webhook or import events. - Reservation modifications and
cancellations. - Rate-write acceptance and rejection. - Rate limits. -
Timeout after request submission. - Retry and idempotency. - Read-back
mismatch. - Channel-specific date/time and currency handling.

Do not test live rate publishing against real guest-facing listings
without explicit authorisation and a controlled test plan.
