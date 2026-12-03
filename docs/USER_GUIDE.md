# User Guide — Iconic Spaces Revenue Team

## Daily Pricing Workflow
1. **Sign In:** Go to `08 · Governance & Control` → `System, RBAC & Release Gates` and sign in with your operator email and password.
2. **Review Portfolio Health (`01 · Executive Intelligence`):** Check Total Booked Revenue, ADR, Next 30-Day Occupancy, RevPAR, and pending review counts.
3. **Review Nightly Recommendations (`02 · Pricing Command`):**
   - Select a property or filter by status (`NeedsReview`, `Approved`, `EditedAndApproved`, `Verified`).
   - Inspect why a rate was recommended via the factor breakdown (`Seasonality`, `DOW`, `Occupancy`, `Lead Time`, `Event`) and confidence score.
   - Click **Approve** to accept the recommended rate, **Edit & Approve** to set a manual override rate (automatically protected from future re-pricing overwrites), or **Reject** with a reason.
4. **Dispatch to PMS (`02 · Pricing Command` / `07 · Automation & Dist.`):**
   - Approved rates are queued and dispatched through the **Iconic PMS Bridge** (`publishToChannels: false` pushes to PMS staging; channel publishing requires both organisation-level and property-level `autoPublishEnabled` authorisation).
   - Never treat `Queued` or `Submitted` as OTA-confirmed — wait for `Verified` read-back status.
5. **Simulate Pricing Strategies (`05 · Strategy & Sim`):**
   - Compare Conservative, Current Baseline, Aggressive, Seasonal, Event-Driven, Occupancy-Targeted, and Revenue-Maximising projections (all marked as projections, not realised revenue).
