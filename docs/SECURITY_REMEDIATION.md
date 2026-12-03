# Security Remediation Report

**Status:** Implemented & Tested (`src/lib/security-and-safeguards.test.ts`, `src/lib/remediation-regression.test.ts`)

## Implemented & Tested Controls
1. **Fail-Closed Production Authentication (`src/lib/auth/session.ts`)**:
   - Removed fallback to `PMS_API_SECRET` and hardcoded secrets in production.
   - `getSessionSecret()` throws `SECURITY_CONFIG_ERROR` in `NODE_ENV=production` if `SESSION_SECRET` is missing or `< 32` characters.
   - `isAuthEnforced()` automatically enforces authentication whenever `NODE_ENV === 'production'` OR `ENFORCE_AUTH === 'true'`.
   - `verifySessionToken()` validates payload types, `USER_ROLES` allowlist (`Admin`, `RevenueManager`, `Operator`, `Viewer`), `exp`, and `iat`.
2. **Active User & Privilege Revocation (`authorizeActiveRequest`)**:
   - Re-queries `db.user` on every authenticated request to verify `isActive === true`, matching `organisationId`, and live DB `role` (prevents stale elevated tokens after demotion/deactivation).
   - Verifies CSRF `Origin` / `Host` / `sec-fetch-site` on cookie-authenticated state-changing requests (`verifyCsrfOrigin`).
3. **Development Auth Isolation (`src/app/api/auth/route.ts`)**:
   - `ensureDefaultOrgAndUsers()` is skipped when `NODE_ENV === 'production'`.
   - `switch_role` returns `403` whenever `NODE_ENV === 'production'` or `ENFORCE_AUTH === 'true'`.
   - `create_user` requires `Admin` (`manage_users`), enforces `USER_ROLES` allowlist, enforces minimum 8-character password, and scopes creation to `auth.actor.organisationId`.
4. **Fail-Closed Production Rate Limiting (`checkRateLimitAsync`, `getRateLimiterHealth`, `pruneRateLimitBuckets`)**:
   - Uses Upstash Redis REST pipeline (`2.5s` timeout) when `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are configured.
   - In `NODE_ENV === 'production'`, if Redis is configured and times out, errors, or returns malformed data, `checkRateLimitAsync` fails closed (`{ allowed: false, backend: 'redis_unavailable' }`) rather than silently downgrading to per-process memory.
   - Memory fallback buckets truncate keys (`<= 128` chars) and prune expired/excess entries (`MAX_MEMORY_BUCKETS = 2000`).
   - Ignores untrusted `X-Forwarded-For` headers unless `TRUST_PROXY=true`.

## Remaining / Operational Notes
- `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` must be provisioned in production for multi-instance shared rate limiting.
- Password-reset email token delivery requires an outbound email provider (not yet configured).
