# Market & Demand Integration Status

**Status:** Adapter Implemented & Tested (`src/lib/providers/adapters.ts`); External Feeds Blocked by Missing Credentials

## Provider Status Rules (Implemented & Tested)
`syncExternalCompetitorMarketProvider` enforces strict readiness states:
- **Disconnected**: `MARKET_DATA_API_KEY` missing.
- **PendingConfiguration**: `MARKET_DATA_API_KEY` present, but `MARKET_DATA_API_URL` is missing (never reports `Active`).
- **Error**: HTTP non-2xx response, network timeout (`8s`), malformed JSON/Zod schema mismatch, or HTTP 200 with `0` observations.
- **Active**: Only when authentication succeeds, endpoint responds HTTP 200, Zod validation passes, and `>= 1` observations are persisted/deduplicated into `CompetitorObservation`.

## Current Environment Status
| Provider | Current State | Reason / Blocker |
| :--- | :--- | :--- |
| `IconicPmsBridge` | `Disconnected` | `PMS_BASE_URL` / `PMS_API_SECRET` not set in `.env` (using local `smoobu_export_2_years` backfilled SQLite DB) |
| `CompetitorMarketFeed` | `Disconnected` | `MARKET_DATA_API_KEY` and `MARKET_DATA_API_URL` not configured |
| `Ticketmaster` | `Disconnected` | `TICKETMASTER_API_KEY` not configured |
| `OpenMeteo` | `ProxyFallback` / Disabled | `OPEN_METEO_ENABLED` not enabled; weather is not fabricated as live |
| `UKBankHolidays` | `Active` (Local/Static) | 24 England & Wales Bank Holiday dates seeded and evaluated empirically |

Internal portfolio peer ADR is strictly separated from external competitor pricing in both schema (`CompetitorObservation`) and UI.
