---
version: 1
slug: "src-pages-investpage-tsx"
primary_target: "src/pages/InvestPage.tsx"
related_targets: ["src/components/PlanResultView.tsx"]
---

# Invest page: surface brief

Confirmed with the owner on 2026-12-09 (`/impeccable shape`). No direction contract yet: the build writes it.

## Scope and mode
Operate. The Invest page only: `src/pages/InvestPage.tsx`, `src/components/PlanResultView.tsx`, and where Options sits. Untouched: the calculation engine, other pages, the app header, visual tokens and components (the established look stays).

## Who and when
The owner or a family member on a phone, beside the broker app, every investing round. They change the split most rounds, place limit orders (shares and a limit price), and sometimes skip a stock on purpose (they expect the other orders to change). The broker converts shekels to dollars automatically: conversion is not a step.

## Success
A typical round (3 categories, 2-4 orders) reads as one list on one phone screen: money in, split, orders, cash left. Each number can be copied into the broker app, each order marked placed, and the totals agree with what is recorded.

## Selected direction: the receipt
Locked sketch: `.impeccable/mocks/decision/receipt.html` (390x844, sample data, ₪5,000). Chosen from a second roll (seed:b9b67c1673234a71), card 4. One card, read top to bottom:
- Money in: the amount, then one line per category with its amount field, its rule underneath ("70% after fixed", "the rest") and any cash from before.
- To invest: subtotal.
- Orders: one line each, ticker · shares × limit = cost. Tap shares or limit to copy; a circle marks the order placed.
- Orders total: "$1,258.20" with "≈ ₪4,593.94 at 3.6512" as information (no copy, no step).
- Stays as cash: the grand line, split by category.
- "I made a purchase" below the card.
Focal moment: the order lines. Anti-goals: no paper-receipt costume (torn edges, receipt fonts, cream paper), no new modals, no new colours, no numbered steps.

## States
Empty amount (lines show rules, "Enter an amount" where orders go); amount 0 (invest cash left only); unreadable number, missing rate, missing price (message in the orders slot with the fix field); split ≠ total (mismatch line under To invest, no orders, recording disabled, one-tap fixes); restored plan (banner and Recalculate stay); prices refreshed after orders are shown (plan frozen, "prices changed - recalculate?" line); some orders placed (saved in the draft, survive reload); skipped stock (from the line's ⋯ menu after a warning that the other orders change; stays visible struck through, "skipped this round", with Undo); after recording (the receipt becomes a recap with Undo and Back up now). Ranges: 1-8 categories, up to about 10 orders (more in fractional mode); beyond one screen it scrolls.

## Interaction
"Copied 13" feedback; placed circle and copy targets at least 44px; changing a category amount updates the lines below at once; Options becomes one line below the card listing only non-default settings; per-category now-vs-target detail below Options, collapsed; plan changes announced politely to screen readers; desktop is the same receipt in one column about 600px wide.

## Critique findings this build covers
From `.impeccable/critique/` (2026-12-09, 28/40): F1, F3, F4, F5, F6, F8, F14, F15, F19, F21, F22, F23, F30, F31, F34, F36. F2 is withdrawn (the split is edited most rounds, so it stays open). F26 no longer applies (no numbered steps). The rest go to harden, adapt, clarify, typeset and polish.

## Open
- Settled in the build: "the rest" is a quiet text toggle on each line, not offered where the rule already is "whatever is left".
- Settled in adapt: the order lines measure themselves. When one line would be wider than the receipt (long tickers, fractional shares, big prices or costs, narrow phones), each order takes two lines with its cost under the price, still on the receipt's right edge. Checked at 320, 360, 390 and 430 with typical, long-ticker, fractional and ₪1,000,000 rounds. Phones on their side get a header that scrolls away.
- For the typeset pass: a category taking "the rest" shows its amount as "₪2,800.00" while the fields show "2,800".

- Settled after the critique of 2027-01-01: a tick is a fact about the broker, kept when the plan changes ("You already placed 22. Buy 2 more."). Skip is a visible link under each order, not a ⋯ menu. The column headings show. One exchange-rate field, in the market bar, for this purchase. Undo after recording brings the plan back.

- Settled after the critique of 2027-01-01 (29/40): a tick locks the orders and keeps its price, day and categories; the plan is made around what was bought. Ticks of an earlier day are asked about before a new amount is planned. "Give it the rest" and "Put it back" name their action. The cash from before is a line of the sum. In a round of two orders the cash that is left is on the first screen (390x844).

## Direction contract
THESIS: The round is one receipt read top to bottom, money in to cash left, so every shekel is visibly accounted for on one phone screen. It refuses the settings-form-then-results stack of separate cards.
OWN-WORLD: The incumbent StockBalance system unchanged: cool grey ground, white cards, blue accent for actions and copyable numbers, green for placed, system sans with tabular numerals, mono tickers, category colour dots. Receipt structure comes from hairline and dashed rules, subtotal and grand-total lines, and small section heads, never from paper texture or receipt fonts.
STORY: The user types the amount, adjusts a category's share for this round, sees the orders appear in the same card, copies each order's shares and limit into the broker, ticks it placed, then records the purchase and sees what was bought and what stays as cash.
FIRST VIEWPORT: Phone 390x844: app header, a compact "Invest" title, then the receipt card: Money in (amount field, one line per category with amount field, rule and cash note), To invest subtotal, Orders to place (lines: placed circle, ticker, shares × price as copy targets, cost), Orders total with the shekel cost, Stays as cash. "I made a purchase" directly below the card. Signature move: tap a number to copy it, with a "Copied 13" confirmation.
FORM: receipt, position 4 of my ordered list, seed:b9b67c1673234a71
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
