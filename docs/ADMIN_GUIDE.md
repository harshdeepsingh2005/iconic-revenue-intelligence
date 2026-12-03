# Administrator Guide — Security, RBAC & Safety Controls

## Role-Based Access Control (RBAC)
| Role | Capabilities |
| :--- | :--- |
| `Admin` | Full access including user creation/deactivation (`manage_users`), auto-publish toggles, emergency pause, model promotion/rollback |
| `RevenueManager` | Run pricing, approve/edit rates, manage rules, toggle auto-publish, emergency pause, train/promote ML models, sync PMS |
| `Operator` | Run pricing, approve/reject/edit nightly rates (cannot publish to PMS or change auto-publish/ML models) |
| `Viewer` | Read-only access across dashboards |

## Initial Production Administrator Setup
Development demo accounts are **never** seeded in `NODE_ENV=production`. Before first production login:
1. Ensure `SESSION_SECRET` (at least 32 random bytes) and `DATABASE_URL` are set.
2. Create the initial `Admin` user in `User` with a `scrypt`-hashed password (`hashPassword()` from `src/lib/auth/session.ts`) linked to `organisationId = 'org_iconic_spaces'`.

## Safety Guardrails
- **Emergency Pause (`08 · Governance & Control` / Sidebar):** Immediately blocks all PMS/OTA publishing commands.
- **Automatic Publishing:** Disabled (`false`) by default on both `Organisation.autoPublishEnabled` and `PricingPolicyConfig.autoPublishEnabled`. Both must be explicitly enabled by an authorised administrator/revenue manager for automatic channel dispatch.
- **Model Governance (`08 · Governance & Control`):** New ML training runs create `Shadow` / `Candidate` models without disrupting `Active` production models. Use **Promote** / **Rollback** transactionally as needed.
