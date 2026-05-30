# Costs & Budgets

Token spend is the closest thing the platform has to a hard ceiling. Make it visible everywhere it can drive a decision; make it controllable where the user wants control.

## Why Costs Are a First-Class Citizen

LLM agents can burn money quickly:

- A single ill-scoped run can read hundreds of files.
- A delegation cascade can fan out to a dozen sub-issues, each with its own run.
- Long-running idle agents may re-load context every heartbeat.

The platform's design philosophy is:

1. **Attribute everything.** Every token consumed is tagged with an agent and an issue.
2. **Aggregate at multiple levels.** By agent, by project, by time window.
3. **Surface cost on every decision-relevant screen.** The dashboard, the agent detail, the issue detail, the run detail.
4. **Provide hard caps where wanted.** Per-agent, per-run, company-wide.
5. **Default to no cap.** Don't surprise a new user with a stalled run on day one.

## What Counts as "Cost"

Two ledgers, intentionally separated:

### Inference Ledger

Token-based, automatic. Every API call to the underlying LLM produces:

- `inputTokens`
- `outputTokens`
- `cachedTokens` (when prompt caching applies)

Each adapter has a price table (e.g. Claude Sonnet 4 input rate, output rate, cache discount). The cost in dollars is computed at write time and stored on the run, not recomputed on read. This makes historical costs stable even if rates change.

### Finance Ledger

Account-level, manual or imported. Things that don't map cleanly to a single inference request:

- Platform fees (e.g. monthly seat).
- Credits (e.g. Anthropic credits applied to the workspace).
- Refunds.
- Estimated charges in flight.

Finance entries have a debit / credit / net structure. Useful for reconciling actual invoice numbers against the inference ledger.

## The Costs Page (`/costs`)

The single page for everything cost-related.

### Time Filter

Top bar:

```
[ Month to Date ] [ Last 7 Days ] [ Last 30 Days ] [ Year to Date ] [ All Time ] [ Custom ]
```

The selected window scopes every number on the page.

### Summary Cards (4)

```
┌─────────────────┬─────────────────┬─────────────────┬─────────────────┐
│ $4.42           │ Open            │ $0.00           │ 0               │
│ Inference spend │ Budget          │ Finance net     │ Finance events  │
│ 109,200 tokens  │ No monthly cap  │ $0.00 debits    │ $0.00 estimated │
│ across requests │ configured      │ · $0.00 credits │ in range        │
└─────────────────┴─────────────────┴─────────────────┴─────────────────┘
```

- **Inference spend** — sum of run costs in the window.
- **Budget** — `Open` if no cap, or `$X.XX / $Y.YY (Z%)` if capped.
- **Finance net** — net of finance ledger debits and credits.
- **Finance events** — count of entries in the finance ledger.

### Tabs

| Tab | Content |
|-----|---------|
| Overview | Inference + Finance ledger summary, per-agent and per-project breakdown |
| Budgets | List of configured caps (per-agent, per-project, company-wide) |
| Providers | Spend grouped by adapter / provider |
| Billers | Finance ledger entries grouped by biller (Anthropic, OpenAI, etc.) |
| Finance | Raw finance ledger — every debit/credit row |

### By-Agent Breakdown (Overview)

```
Atlas    15,700 tokens   $0.42
Nova     57,000 tokens   $2.85
Sage         0 tokens    $0.00
Pixel    36,500 tokens   $1.15
Ember        0 tokens    $0.00
```

Sorted by spend descending. Click an agent → filter all costs to that agent.

## Budget Caps

Caps live at three levels:

### Company-Wide

Set in `/settings`. Optional. If exceeded, **all** agents go into `paused` state and the user gets a critical inbox notification.

### Per-Agent

Set on the agent detail's Budget tab. Optional. If exceeded, the **single agent** pauses; others continue.

### Per-Run

Set on the agent's Configuration tab as a "max spend per run." If a run is projected to exceed the cap, the agent stops mid-run and surfaces an approval request.

### Cap Resolution Order

When multiple caps could trigger:

1. Per-run cap fires first (most granular).
2. Per-agent cap fires next.
3. Company cap fires last.

Once any cap is hit, the work stops at that level — there is no "warning at 80%" state in v1. Future versions can add soft thresholds.

## Where Cost Appears Outside the Costs Page

| Surface | What's shown |
|---------|--------------|
| Dashboard | Month Spend stat card with budget headroom |
| Agent detail Dashboard tab | Total Cost stat + Budget tab for breakdown |
| Issue detail | (planned) Cost-to-date for this issue |
| Run detail | Run cost with input/output/cached breakdown |

## Cost Notifications

Cost-related events surface in the inbox and (optionally) via webhook:

- `budget_warning` — 80% of any cap hit (configurable).
- `budget_exceeded` — cap exceeded; agents paused.
- `run_paused_for_approval` — per-run cap projected to be exceeded.

## Pricing Data

Each adapter must declare its current rates:

```ts
type AdapterPricing = {
  inputPerMillion: number    // dollars per 1M input tokens
  outputPerMillion: number   // dollars per 1M output tokens
  cacheReadDiscount: number  // 0..1 multiplier on input
}
```

Rates are versioned by date. Historical runs use the rate that was current when they executed.

## Export / Reporting

The costs page has an "Export CSV" button (planned, not v1) that produces a flat row-per-run dump suitable for accounting:

```
run_id, agent, issue, started_at, ended_at, input_tokens, output_tokens, cached_tokens, cost_usd
```

For programmatic consumption, the API endpoints `/costs/summary` and `/costs/by-agent` return the same data as JSON.

## Reconciling With Real Invoices

When the user receives an actual provider invoice:

1. They open the Finance tab.
2. They click "Add finance event" and enter: amount, biller (Anthropic), date range, type (debit).
3. The finance ledger now reflects real money out.
4. The Inference Ledger is the *expected* spend; the Finance Ledger is the *actual* spend. The user can compare and identify discrepancies.

This separation matters because the inference ledger is computed from token counts and may not match invoiced totals exactly (rounding, free-tier credits, refunds, etc.).
