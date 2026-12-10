---
target: Invest page
p3_count: 19
url: "http://localhost:5188/"
pr: 
title: "StockBalance"
total_score: 28
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 5
p2_count: 15
heuristics: [{"n":1,"score":3},{"n":2,"score":3},{"n":3,"score":3},{"n":4,"score":3},{"n":5,"score":2},{"n":6,"score":2},{"n":7,"score":3},{"n":8,"score":3},{"n":9,"score":3},{"n":10,"score":3}]
target_identity: "file:/home/user/StockBalance/src/pages/InvestPage.tsx"
target_fingerprint: "sha256:4356fa1fee264cd4156d24fb84fe0b8fc69cc18a367c7fa9cf6aa79d70554897"
target_path: /home/user/StockBalance/src/pages/InvestPage.tsx
timestamp: 2026-12-09T04-32-04Z
slug: src-pages-investpage-tsx
closed: true
---
Method: dual-agent (A: design-review agent · B: detector agent). Target: src/pages/InvestPage.tsx (Invest page), Operate mode, phone 390x844 and desktop 1280x800, sample data, ₪5,000.

## Design Health Score

| # | Heuristic | Score | Key Issue |
|---|---|---|---|
| 1 | Visibility of System Status | 3 | Plan recalculates silently (untick, Refresh prices); blockers render below the fold. F7, F15 -> 4 |
| 2 | Match System / Real World | 3 | "The rest", "About", fractional "Buy" under whole shares, "10,000" placeholder. F14, F20 -> 4 |
| 3 | User Control and Freedom | 3 | Backdrop tap drops record edits; unticking reshuffles all orders. F3, F12 -> 4 |
| 4 | Consistency and Standards | 3 | "Buy" means two things; Options has no disclosure marker; rounding differs. F10, F22, F21 -> 4 |
| 5 | Error Prevention | 2 | Over-assigned split still plans and records nonexistent cash; quotes recorded as fills. F5, F3 -> 3; F11, F12 -> 4 |
| 6 | Recognition Rather Than Recall | 2 | Phone hides cash from before and rules; no placed state. F6, F4 -> 3; F10, F20 -> 4 |
| 7 | Flexibility and Efficiency | 3 | No per-order copy of the quantity. F4 -> 4 |
| 8 | Aesthetic and Minimalist Design | 3 | Configuration outranks the answer. F1, F2 -> 4 |
| 9 | Error Recovery | 3 | Excellent messages and fix-in-place fields, rendered off-screen. F15, F28 -> 4 |
| 10 | Help and Documentation | 3 | Phone loses title tooltips and rule descriptions. F20, F6 -> 4 |
| **Total** | | **28/40** | **Good** |

## Design Specificity Verdict

LLM assessment: content specific, composition generic. The numbered "1. Convert ₪X to about $Y / 2. Place N orders / Stays as cash" headline, the per-category "For" chips and the restored-plan banner are authored for this product and its scene. The composition is a generic stack of identical cards with configuration above the answer; on the phone the answer is below the fold, orders cannot be copied or ticked one at a time, and the narrow layout hides the explanations that make the numbers add up.

Deterministic scan: CLI 0 findings on 7 .tsx files (regex-only on JSX; the engine calls it an undercount). Browser overlay: phone 9, desktop 4, phone with record dialog 9 (same as phone, none inside the dialog). Agreement: tiny-text (= F35). Detector-only: side-stripe on buying rows (F36), body text at viewport edge (F37), unbalanced heading (F38), straggler (F39). False positive: repeating-stripes-gradient (meaningful hatch on dropped weights, attached to <body>).

Visual overlays: injected in headless browsers only; no user-visible [Human] tab exists in this cloud session.

## Overall Impression
Careful arithmetic and words; the page is in the wrong order for a phone. Biggest opportunity: answer first, configuration after.

## What's Working
- Numbered headline mirrors the broker's real sequence and states the leftover (PlanResultView.tsx:65-103).
- Plan survives a reload with "the prices from then", and resets when a purchase is recorded in another tab (InvestPage.tsx:66-87, 573-581).
- Number entry built for exactness: decimal keypad, unreadable input flagged not dropped, missing rate/price fixed in place.

## Priority Issues
- [F1, F2 · P1] The answer is below the configuration on the phone. Orders at y=1104, "I made a purchase" at y=1344; split is an open 7+ control form every round. Fix: headline and orders under the amount; split folded to a one-line summary with "Adjust this round"; Options below. Command: /impeccable layout
- [F3, F4 · P1] The orders list looks like a checklist but isn't one. Unticking BND replaced GLD with VOO 2 + VXUS 2; 13px checkbox; meaning only in a tooltip; no per-order copy; no placed state. Fix: tap-to-copy quantity, placed tick that doesn't replan, skip as an explicit action with a warning. Command: /impeccable shape orders list
- [F5 · P1] An over-assigned split still makes a plan (₪6,500 split of ₪5,000 → "Convert ₪5,827", "₪923 kept for next time"). Fix: block like an unreadable number, message in the result slot, disable recording, offer one-tap fixes. Command: /impeccable harden
- [F11, F7 · P2] The record drifts from reality: default records quoted prices as fills; Refresh prices replans silently mid-placing. Fix: default to "I bought these shares" with editable prices paid; freeze the shown plan and offer "Prices changed — recalculate?". Command: /impeccable harden
- [F6 · P2] The phone hides where money came from (Kids 1,000 → ₪1,250; total ₪5,000 → ₪5,250). Fix: "+₪250 cash" and the rule as second lines on narrow screens. Command: /impeccable adapt

## Persona Red Flags
- Busy one-handed phone user: orders 1.3 screens down (F1); 13px box reshuffles everything (F3, F9); no placed state after an interruption (F4); 81px sticky header (F32).
- First-timer: "10,000" placeholder looks filled (F8); "The rest" unclear (F20); whole shares but "Buy 10.5195" (F14); Options doesn't look openable (F10).
- Screen-reader user: no announcement when the plan appears or changes (F16); Tab escapes the dialog (F17); spoken name differs from visible label (F18).
- Owner on investing day: scrolls past the split every round (F1, F2); can't copy "13" (F4); ₪4,594 vs ₪4,593.94 (F21).
- Family member on their own phone: can't see why Kids got ₪1,250 (F6); over-assigns and gets a plan spending money they don't have (F5); no proof of what was saved (F19).

## Minor Observations
Headline rounds while the record is exact (F21); "Buy"/"About" column names (F22, F23); thin ending after recording (F19); record dialog overflow, no focus trap, unexplained disabled button (F13, F17, F28); 11.2-11.9px text, edge-to-edge paragraphs, "now?" orphan (F35, F37, F38).

## Questions to Consider
- If the phone is the main device, why does configuration come before the answer?
- Should the orders list be the broker-side checklist, with skipping moved out of the checkbox?
- Is "exactly what was recommended" ever literally true?
- Should the split ever be allowed to disagree with the total?

## Since Last Run
First run for this target.

## All Findings

| ID | P | H | Where | What | Fix |
|---|---|---|---|---|---|
| F1 | P1 | 8,1 | InvestPage.tsx:333-583, phone | Orders and "I made a purchase" are 1.3 screens below the amount, behind split and Options | Headline and orders directly under the amount; config below |
| F2 | P1 | 8 | InvestPage.tsx:353-441 | Split editor always expanded (7+ controls) though most rounds follow the rules | Read-only one-line summary with "Adjust this round" |
| F3 | P1 | 5,2 | PlanResultView.tsx:131-137, InvestPage.tsx:591 | Pre-ticked order checkboxes look like "placed" but unticking replans other orders | Explicit "Skip … this time" with warning and changed-row highlight |
| F4 | P1 | 6,7 | PlanResultView.tsx:105-195 | No per-order copy of quantity, no placed state | Tap-to-copy quantity, per-row placed tick saved in the draft |
| F5 | P1 | 5 | InvestPage.tsx:193-196, 434-440 | Split over the total still yields a plan and records nonexistent cash | Block plan, message in result slot, disable recording, one-tap fixes |
| F6 | P2 | 6,10 | InvestPage.tsx:376, 415, 643, 676 | Phone hides cash from before and rule descriptions | Second lines: "+₪250 cash", rule under name |
| F7 | P2 | 1,5 | MarketBar.tsx:271-279, InvestPage.tsx:193-205 | Refresh prices silently replans mid-placing | Freeze shown plan; "Prices changed — recalculate?" |
| F8 | P2 | 2 | InvestPage.tsx:344, InvestPage.css:4-9 | "10,000" placeholder reads as a value | No placeholder or small light "Amount in ₪" |
| F9 | P2 | 8 | PlanResultView.tsx:131, InvestPage.tsx:661, MarketBar.tsx:235, styles.css:384-387 | Touch targets 13-25px | 44px hit areas on phone; label wraps checkbox cell |
| F10 | P2 | 4,6 | InvestPage.css:23-29 | Options summary loses its disclosure marker | Chevron or "Change" affordance |
| F11 | P2 | 5 | RecordPurchaseModal.tsx:41, 104, 153 | Default records quoted prices as fill prices | Default to shares with editable prices paid, or say so plainly |
| F12 | P2 | 3 | Modal.tsx:129-158 | Backdrop tap / Escape discards typed corrections | Ignore backdrop or confirm when dirty |
| F13 | P2 | 8 | RecordPurchaseModal.tsx:230-325 | Added-stock row overflows the modal at 390px | Stack each added stock as a two-line card |
| F14 | P2 | 2 | PlanResultView.tsx:251, 269 | Fractional "Buy" per category under whole shares | Rename "Gets", show "10.52 of 13 BND" |
| F15 | P2 | 9,1 | InvestPage.tsx:542-543 | Missing rate/price blockers render below the fold | Render in the result slot under the amount |
| F16 | P2 | 1 | PlanResultView.tsx:65 | No live region for plan changes | Polite live summary |
| F17 | P2 | a11y | Modal.tsx:125-137 | No focus trap in the dialog | Trap focus or use <dialog> showModal() |
| F18 | P2 | a11y | InvestPage.tsx:335, 345 | Accessible name doesn't contain the visible label | aria-labelledby="amount-title"; update tests/helper |
| F19 | P2 | 1 | InvestPage.tsx:244-256, 301-319 | No recap after recording | Success card with what was recorded and where cash went |
| F20 | P2 | 2,10 | InvestPage.tsx:661-670 | "The rest" meaning only in hover title | "Gets the rest" or one "What's left goes to" control |
| F21 | P3 | 4 | PlanResultView.tsx:71, 84 | Headline ₪4,594 vs record ₪4,593.94 | Show the exact amount |
| F22 | P3 | 4 | PlanResultView.tsx:120, 251 | "Buy" means ticker in Orders, shares per category | Orders column "Stock" |
| F23 | P3 | 2 | PlanResultView.tsx:122 | "About" header reads as "about this stock" | "Price ≈" |
| F24 | P3 | 4 | PlanResultView.tsx:186, InvestPage.tsx:575 | "Latest known prices" caveat contradicts restored plan | Make the caveat conditional |
| F25 | P3 | 4 | InvestPage.tsx:302, 574 | Success and stale-plan share .banner.info | Distinct success style |
| F26 | P3 | 6 | PlanResultView.tsx:70, 75 | Steps stop at 2; step labels 11.9px muted | "3. Record what you bought"; larger labels |
| F27 | P3 | 9 | RecordPurchaseModal.tsx:265 | "Enter the ticker." in red on a new empty row | Validate on blur or submit |
| F28 | P3 | 9 | RecordPurchaseModal.tsx:135 | Disabled "Record purchase" with no reason nearby | Reason beside the footer button |
| F29 | P3 | 4 | NumberField.tsx:22 | Price fields "72.9" vs page "$72.90" | Two decimals in money fields |
| F30 | P3 | 8 | InvestPage.tsx:446-452 | Options summary packs 5-6 facts in one muted line | List only non-default settings |
| F31 | P3 | 8 | InvestPage.css:37-43 | Desktop Options grid: lone fee row, misaligned checkbox | Explicit groups |
| F32 | P3 | 8 | styles.css:104-110 | Sticky header 81px on phone | Non-sticky on phone |
| F33 | P3 | 2 | InvestPage.tsx:702 | "3.70" placeholder looks like a suggested rate | "e.g. 3.70" or none |
| F34 | P3 | 8 | PlanResultView.tsx:197-211 | ~900px of open per-category tables on phone | One summary line per category, expandable |
| F35 | P3 | a11y | styles.css:213-215, 324-330, 621-625 | 11.2-11.9px text on phone (detector tiny-text agrees) | At least 12-13px, sentence case heads |
| F36 | P3 | 8 | PlanResultView.css:23-24 | Buying rows marked by a 3px inset side stripe (detector side-tab) | Drop the stripe; let the Buy value carry it |
| F37 | P3 | 8 | InvestPage.tsx:295, PlanResultView.tsx:203 | Paragraphs run edge to edge with 11px gutter at 390px (detector) | 16px phone gutter |
| F38 | P3 | 8 | InvestPage.tsx:335 | "now?" alone on the heading's second line (detector) | text-wrap: balance on headings |
| F39 | P3 | 8 | PlanResultView.tsx:203 | "share." alone on the last line (detector) | text-wrap: pretty on body text |
