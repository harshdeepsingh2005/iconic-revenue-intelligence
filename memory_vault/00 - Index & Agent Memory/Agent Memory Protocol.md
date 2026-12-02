---
tags:
  - agent-memory
  - protocol
updated: 2026-12-02
---

# Agent Memory Protocol

> [!important] Why this note exists
> This vault is the persistent working memory for AI agents and engineers collaborating on **Iconic Revenue Intelligence**. Because the project is currently at specification stage with many unverified external APIs and uncalibrated thresholds, memory discipline is critical.

## Epistemic Status Tags

Every claim or design note in this vault uses one of four explicit epistemic labels:

- `#confirmed` — Explicitly locked by the project baseline (`00`, `01`, `05`, `06`). **Must not be silently changed.**
- `#proposal` — Proposed logical design, formula, precedence, or sequencing (`02`, `03`, `04`, `07`, `08`, `09`). Subject to technical & business review.
- `#unverified` — External capability or portfolio fact previously discussed (e.g., Beds24 API behaviour, ~19–25 property count, OTA parity) that **must be verified** against live accounts/data before coding assumptions.
- `#open-question` — Unresolved architecture, commercial, or ML decision tracked in [[Open Questions & Unverified Assumptions]].

## Reading Order for an Agent Picking Up Work

1. Read [[Home]], [[Confirmed Decisions]], and [[Hard Rules & Guardrails]] first.
2. Check [[Open Questions & Unverified Assumptions]] for anything blocking the current task.
3. Open the relevant domain MOC (`[[_MOC Architecture]]`, `[[_MOC Pricing Engine]]`, etc.).
4. Cross-check against the canonical source pack in `../Iconic_Spaces_Dynamic_Pricing_MD_Pack/` when writing implementation code.

## Memory Update Rules

When completing discovery, implementation, or architectural decisions:

1. **Never overwrite `#confirmed` rules** without explicit user confirmation; if changed, record *what*, *when*, and *why*.
2. **Promote `#unverified` -> `#confirmed` only with evidence**: e.g., inspected Beds24 API docs/account response, actual PMS export, or user sign-off.
3. **Never fabricate** property counts, booking numbers, market rates, model MAE/RMSE metrics, API capabilities, or commercial thresholds.
4. **Record new ADRs / discoveries**: Add concise decision notes or update checklists in [[Open Questions & Unverified Assumptions]] and link them back to the relevant domain MOC.
5. **Keep implementation boundaries intact**: Verify any new code respects [[Logical Components & Boundaries]] and [[Failure Boundaries & Safe Fallbacks]].

