# Integration Setup Guide — PMS & External Providers

## 1. Iconic PMS Bridge (Required for Live Sync & Publishing)
Configure in `.env` (never commit real secrets):
```env
PMS_BASE_URL="https://pms.iconic-spaces.co.uk"
PMS_API_SECRET="<shared-pms-api-secret>"
PMS_WEBHOOK_SECRET="<hmac-sha256-webhook-secret>"
```
- **Webhook Endpoint:** `POST /api/webhooks/pms` (verifies `x-pms-signature` HMAC-SHA256 in production, deduplicates on `eventId`, and enqueues into `PmsDomainEventInbox`).
- **Manual Snapshot Sync:** `POST /api/integrations/sync-pms` (requires `Admin` or `RevenueManager` session).

## 2. Commercial Competitor Market Feed (Optional)
```env
MARKET_DATA_API_KEY="<vendor-api-key>"
MARKET_DATA_API_URL="https://api.vendor.example/v1/rates"
MARKET_DATA_CURRENCY="GBP"
```
- Provider status stays `Disconnected` without `MARKET_DATA_API_KEY` and `PendingConfiguration` without `MARKET_DATA_API_URL`.
- Becomes `Active` only after HTTP 200 + Zod schema validation + persisted `CompetitorObservation` rows (observations older than 72h or mismatched currency are rejected).

## 3. Live Local Events & Weather (Optional)
- `TICKETMASTER_API_KEY`: Enables Ticketmaster Discovery v2 event sync for Cardiff & London.
- `OPEN_METEO_ENABLED="true"`: Enables Open-Meteo integration flag; weather is not fabricated when disabled.
