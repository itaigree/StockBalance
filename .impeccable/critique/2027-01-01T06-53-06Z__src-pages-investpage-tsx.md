---
target: Invest page
p3_count: 44
url: "http://localhost:5190/"
pr: 29
title: "StockBalance"
total_score: 24
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 2
p2_count: 17
heuristics: [{"n":1,"score":2},{"n":2,"score":3},{"n":3,"score":2},{"n":4,"score":2},{"n":5,"score":2},{"n":6,"score":2},{"n":7,"score":3},{"n":8,"score":3},{"n":9,"score":3},{"n":10,"score":2}]
target_identity: "file:/home/user/StockBalance/src/pages/InvestPage.tsx"
target_fingerprint: "sha256:c1e4785f049fd7a85445dbd651b8ed5c1f0fb0353b34d707eb873ce537236ae0"
target_path: /home/user/StockBalance/src/pages/InvestPage.tsx
timestamp: 2027-01-01T06-53-06Z
slug: src-pages-investpage-tsx
closed: true
---
## Invest page: design critique

### The short version (TL;DR)
The page is built around the right idea: one receipt, from the money you put in to the cash that's left, with numbers you can tap to copy. The normal round works well. It fails once a round stops being straightforward: you change the amount after placing an order, a price is old, or you leave halfway. The worst case could cost real money: the page forgets that you already placed an order and tells you to buy it again. The biggest opportunity is to treat a placed order as a fact that the plan works around.

### Does it feel made for StockBalance?
Yes, and that's its strongest quality. Merging categories into one order per stock, the copyable numbers and the shekel cost beside the dollar total couldn't belong to another product. It weakens where it relies on private signals: an unlabelled circle, three dots, "the rest" and "70% after fixed". That's what you meant by having to remember things.

The automated scan found nothing, in the code or in eight views of the page. I checked that it was really working. It can't judge how the page behaves, so measuring by hand found more: cut-off digits and keyboard focus hidden under the header, which the design review missed. Both found small tap areas and weak contrast. One alignment hit was a false alarm, because a dialog has its own margin.

### What's working
- **The receipt adds up.** In a normal round, money in, orders and cash left read in one direction and match.
- **Recording is forgiving.** What you ticked is filled in, what you didn't tick starts at 0, and it says why.
- **It refuses to guess.** "12,5" is never read as 125, and orders don't change while you're placing them.

### Fix first (2)
**After you change the amount, an order you already placed looks unplaced.**
Place 22 BND, change ₪10,000 to ₪12,000, and the row says 24 with an empty circle. You could buy twice.
Fix: remember what was placed for each stock, and show "22 placed, 2 more to buy".
Where: `PlanResultView.tsx:47-49, 192, 271`

**Orders based on old prices look fresh.**
With prices typed by hand or failing to update, 30-day-old prices look normal. Their age is shown only below the main button.
Fix: show the price age above the orders, with an amber warning after a day.
Where: `MarketBar.tsx:151-153`, `PlanResultView.tsx:247`

### Worth fixing (17)
**Money that no category gets is left out of both totals.**
If no category takes "whatever is left", ₪3,300 of ₪12,000 is missing from "To invest" and from the cash. A note says so, but the orders go ahead.
Fix: stop, as for amounts that don't add up, and offer "Give it to Investments".
Where: `InvestPage.tsx:232, 583`

**Typing quickly locks the orders to yesterday's prices.**
This happens if you finish typing before the new prices arrive.
Fix: recalculate by itself after the first price update.
Where: `InvestPage.tsx:288-306`

**Correcting the exchange rate doesn't change the orders.**
It says "Prices changed" and waits for a second tap.
Fix: apply it at once, unless an order is ticked.
Where: `MarketBar.tsx:104-145`

**What you typed is lost or swapped if you leave too early.**
With a missing price, the page comes back empty. With a split that doesn't add up, older amounts come back.
Fix: save what was typed separately from the plan.
Where: `InvestPage.tsx:331-339`

**Undo after recording doesn't bring the plan back.**
Your shares and cash are restored, but the amount, split and ticks are gone.
Fix: restore the plan too.
Where: `InvestPage.tsx:102-112, 371-376`

**An unrecorded round leaks into the next one.**
A month later, old amounts, skipped stocks and ticks still apply.
Fix: add "Start over", and clear them when a new amount replaces an old plan.
Where: `InvestPage.tsx:132-151`

**The rate you really got is hidden under "something different".**
Fix: show the rate and fee in both modes.
Where: `RecordPurchaseModal.tsx:280, 454`

**Prices typed while recording are lost if the page reloads.**
Phones often reload a page when you switch apps.
Fix: save them with the plan.
Where: `RecordPurchaseModal.tsx:56-72`

**Back leaves the page and loses what you typed in a dialog.**
I saw this in a desktop browser. On iPhone it's expected from the code, not tested.
Fix: Back closes the dialog, and asks first if you typed something.
Where: `Modal.tsx:62-76`

**Nothing says what the circle means.**
It looks like "select this stock", but it decides what gets recorded.
Fix: label it "Placed", and mention it in the hint.
Where: `PlanResultView.tsx:246-289`

**Two categories can both claim the rest.**
Pension says "gets the rest" while Investments still says "whatever is left".
Fix: change the other line's note while one category takes the rest.
Where: `InvestPage.tsx:181-201, 878`

**When amounts don't add up, the only button changes how much money you have.**
Fix: lead with "Take ₪2,000 off Investments".
Where: `InvestPage.tsx:447-470`

**Nothing says you place the orders in your broker's app.**
Fix: one line: "Buy these in your broker app, tick each one, then record".
Where: `PlanResultView.tsx:246-253`

**Important controls are too small to tap.**
The two "I bought…" choices are 21px high, and the price fields 36px. The design's own rule is 44px.
Fix: 44px on touch screens.
Where: `styles.css:461`

**With hand-typed prices, you can't change a price here.**
Nothing says it's done on the Portfolio page.
Fix: an "Update prices" button.
Where: `MarketBar.tsx:141-179`

**The last digits of an amount can be cut off.**
On a phone, 7,941.97 loses its last digit. The saved amount is right.
Fix: let the field grow.
Where: `InvestPage.css:83-85, 209-211`

**Going backwards with the keyboard hides the field you're on.**
It slides under the header.
Fix: add scroll padding.
Where: `styles.css`

### Polish (44)
**Wording**
- **"70% after fixed" is shorthand.** Say "70% of what's left". `rules.ts:19-30`
- **"Buy these" doesn't always buy everything ticked.** Say "Buy 2 of the 4 ticked". `ChooseStocksModal.tsx:56`
- **The missing-price message suggests the refresh that just failed.** Give the reason. `InvestPage.tsx:905`
- **With nothing to buy, the same thing is said twice.** Drop the warning. `PlanResultView.tsx:221`
- **It says to keep the cash when there's nothing to do.** Say "Your ₪250 stays as cash". `PlanResultView.tsx:231`
- **The Options error lists every rule.** Name the broken one. `InvestPage.tsx:471`
- **Your own stock choice is answered with a warning.** Hide it. `engine/plan.ts:211`
- **The details use other names for the same money.** Use the receipt's words. `PlanResultView.tsx:574`
- **"Scaled down" is unclear.** Say which category gets what. `engine/split.ts:36`
- **An edited line still shows its old rule.** Say "Changed from ₪6,300". `InvestPage.tsx:847`
- **The recently-sold note takes five lines.** Shorten it, and keep "if sold at a loss". `PlanResultView.tsx:422`

**What you see and when**
- **The "plan you made just now" banner appears when nothing changed.** Show it only if something did. `InvestPage.tsx:613`
- **Skip is hidden behind three dots.** Show the word. `PlanResultView.tsx:292`
- **Category names are only coloured dots on a phone.** Show the names. `PlanResultView.css:337`
- **The orders are hidden below the keyboard.** Add a small "See the orders" bar. `InvestPage.tsx:534`
- **The main button starts just below the first screen.** Shorten two lines and the title. `InvestPage.tsx:578`
- **Ticking the last order changes only a grey count.** Say "All placed. Record the purchase". `PlanResultView.tsx:246`
- **The skip question doesn't say what will change.** List it. `PlanResultView.tsx:347`
- **Portfolio doesn't mention an unrecorded purchase.** Add a reminder. `PortfolioPage.tsx`
- **A "To invest" total shows before you type.** Hide it. `InvestPage.tsx:583`
- **After clearing the amount, it can say "Nothing to buy".** Say "Enter an amount". `InvestPage.tsx:208`
- **An unreadable amount counts as 0 in other lines.** Hold them until it's fixed. `InvestPage.tsx:185`
- **Overspending beyond the new money isn't shown.** List it under the cash. `InvestPage.tsx:202`
- **Unchosen stocks vanish.** Add "Not chosen: VOO". `PlanResultView.tsx`

**Consistency**
- **There are two exchange-rate fields, and one silently wins.** Keep one. `InvestPage.tsx:717`
- **Undo works in two ways.** Use the instant one right after recording. `RecordPurchaseModal.tsx:175`
- **The last amount isn't offered.** An idea: "Same as last time". `InvestPage.tsx:534`

**Recording**
- **A blank price isn't marked.** Mark it and name the stock. `RecordPurchaseModal.tsx:139`
- **The price fields don't line up.** Align them. `RecordPurchaseModal.tsx:257`
- **"Something different" is long, with its button far below.** Shorten it and keep the button in view. `RecordPurchaseModal.tsx:285`
- **Esc does nothing, silently, after a change.** Say why. `Modal.tsx:66`
- **The confirmation is a dense paragraph.** One line per order. `InvestPage.tsx:483`

**Layout**
- **Category amounts miss the receipt's right edge.** Move "the rest" under the field. `InvestPage.tsx:876`
- **Price and cost stack without signs.** Put "×" and "=" back. `PlanResultView.css:174`
- **Cash for many categories is a run-on line.** Keep each name with its amount. `PlanResultView.tsx:474`
- **Error boxes touch the line above.** Add a gap. `InvestPage.tsx:897`
- **On a computer, wrapped category labels are indented.** Use even gaps. `PlanResultView.css:74`
- **Two items are 3px off.** Align the checkbox text and the logo. `styles.css:585, 134`

**Accessibility**
- **Blue text on blue or green is slightly too faint.** Darken it. `InvestPage.tsx:627`
- **Field borders are faint throughout the app.** Your call, since the design chose that colour. `styles.css`
- **"Tick all" and "Untick all" overlap.** Add space. `ChooseStocksModal.tsx:108`
- **"Keep it" loses keyboard focus.** Return it to the row. `PlanResultView.tsx:396`
- **Three buttons have different spoken names.** Match the visible words. `InvestPage.tsx:883`, `PlanResultView.tsx:416, 434`
- **It reads out "1 shares".** Use "1 share". `PlanResultView.tsx:322`

### How different visitors fare
- **Someone on a phone who gets interrupted:** a tick disappears after a changed amount, and a reload loses typed prices.
- **A family member using it for the first time:** the circle looks like "choose", and nothing says the orders go in another app.
- **Someone using only a keyboard:** going back, the field slides under the header.
- **You, each month:** last month's skipped stock can still be skipped, and quick typing uses old prices.
- **A family member who types prices by hand:** month-old prices look current, with no way to update them here.

### Design health: 24 of 40, acceptable
| | Score | What would raise it |
|---|---|---|
| You can tell what's happening | 2 | Old prices look fresh; typing quickly locks old prices |
| Speaks the visitor's language | 3 | "70% after fixed"; names for the same money |
| Easy to undo and get out | 2 | Undo loses the plan; no "Start over"; Back |
| Consistent | 2 | Exchange rate; two categories claim the rest |
| Prevents mistakes | 2 | Placed order looks unplaced; lost amounts; small controls |
| Nothing to remember | 2 | The circle; the hidden rate; updating prices |
| Fast for people who come back | 3 | Last amount; keyboard focus |
| Nothing unnecessary | 3 | The "just now" banner; repeated messages |
| Helps recover from errors | 3 | The button that changes your total; vague errors |
| Help when it's needed | 2 | Say where the orders are placed |

### Worth thinking about
- Once an order is ticked, the money is spent. Why does the plan still recalculate from the full amount?
- What if ticking an order asked "at what price?" on the spot, so recording was only a confirmation?
- Would "brings BND from 11.7% to 15.1%" beside each order build more trust than a folded table?

#### All Findings
| ID | P | H | Where | What | Fix |
|---|---|---|---|---|---|
| F1 | P1 | 5 | `PlanResultView.tsx:47-49, 192, 271` | After you change the amount, an order you already placed looks unplaced. Place 22 BND, change ₪10,000 to ₪12,000, and the row says 24 with an empty circle. You could buy twice. | remember what was placed for each stock, and show "22 placed, 2 more to buy". |
| F2 | P1 | 1 | `MarketBar.tsx:151-153`, `PlanResultView.tsx:247` | Orders based on old prices look fresh. With prices typed by hand or failing to update, 30-day-old prices look normal. Their age is shown only below the main button. | show the price age above the orders, with an amber warning after a day. |
| F3 | P2 | 5 | `InvestPage.tsx:232, 583` | Money that no category gets is left out of both totals. If no category takes "whatever is left", ₪3,300 of ₪12,000 is missing from "To invest" and from the cash. A note says so, but the orders go ahead. | stop, as for amounts that don't add up, and offer "Give it to Investments". |
| F4 | P2 | 1 | `InvestPage.tsx:288-306` | Typing quickly locks the orders to yesterday's prices. This happens if you finish typing before the new prices arrive. | recalculate by itself after the first price update. |
| F5 | P2 | 4 | `MarketBar.tsx:104-145` | Correcting the exchange rate doesn't change the orders. It says "Prices changed" and waits for a second tap. | apply it at once, unless an order is ticked. |
| F6 | P2 | 5 | `InvestPage.tsx:331-339` | What you typed is lost or swapped if you leave too early. With a missing price, the page comes back empty. With a split that doesn't add up, older amounts come back. | save what was typed separately from the plan. |
| F7 | P2 | 3 | `InvestPage.tsx:102-112, 371-376` | Undo after recording doesn't bring the plan back. Your shares and cash are restored, but the amount, split and ticks are gone. | restore the plan too. |
| F8 | P2 | 3 | `InvestPage.tsx:132-151` | An unrecorded round leaks into the next one. A month later, old amounts, skipped stocks and ticks still apply. | add "Start over", and clear them when a new amount replaces an old plan. |
| F9 | P2 | 6 | `RecordPurchaseModal.tsx:280, 454` | The rate you really got is hidden under "something different". | show the rate and fee in both modes. |
| F10 | P2 | 5 | `RecordPurchaseModal.tsx:56-72` | Prices typed while recording are lost if the page reloads. Phones often reload a page when you switch apps. | save them with the plan. |
| F11 | P2 | 3 | `Modal.tsx:62-76` | Back leaves the page and loses what you typed in a dialog. I saw this in a desktop browser. On iPhone it's expected from the code, not tested. | Back closes the dialog, and asks first if you typed something. |
| F12 | P2 | 6 | `PlanResultView.tsx:246-289` | Nothing says what the circle means. It looks like "select this stock", but it decides what gets recorded. | label it "Placed", and mention it in the hint. |
| F13 | P2 | 4 | `InvestPage.tsx:181-201, 878` | Two categories can both claim the rest. Pension says "gets the rest" while Investments still says "whatever is left". | change the other line's note while one category takes the rest. |
| F14 | P2 | 9 | `InvestPage.tsx:447-470` | When amounts don't add up, the only button changes how much money you have. | lead with "Take ₪2,000 off Investments". |
| F15 | P2 | 10 | `PlanResultView.tsx:246-253` | Nothing says you place the orders in your broker's app. | one line: "Buy these in your broker app, tick each one, then record". |
| F16 | P2 | 5 | `styles.css:461` | Important controls are too small to tap. The two "I bought…" choices are 21px high, and the price fields 36px. The design's own rule is 44px. | 44px on touch screens. |
| F17 | P2 | 6 | `MarketBar.tsx:141-179` | With hand-typed prices, you can't change a price here. Nothing says it's done on the Portfolio page. | an "Update prices" button. |
| F18 | P2 | 1 | `InvestPage.css:83-85, 209-211` | The last digits of an amount can be cut off. On a phone, 7,941.97 loses its last digit. The saved amount is right. | let the field grow. |
| F19 | P2 | 7 | `styles.css` | Going backwards with the keyboard hides the field you're on. It slides under the header. | add scroll padding. |
| F20 | P3 | 2 | `rules.ts:19-30` | "70% after fixed" is shorthand. | Say "70% of what's left". |
| F21 | P3 | 2 | `ChooseStocksModal.tsx:56` | "Buy these" doesn't always buy everything ticked. | Say "Buy 2 of the 4 ticked". |
| F22 | P3 | 9 | `InvestPage.tsx:905` | The missing-price message suggests the refresh that just failed. | Give the reason. |
| F23 | P3 | 8 | `PlanResultView.tsx:221` | With nothing to buy, the same thing is said twice. | Drop the warning. |
| F24 | P3 | 9 | `PlanResultView.tsx:231` | It says to keep the cash when there's nothing to do. | Say "Your ₪250 stays as cash". |
| F25 | P3 | 9 | `InvestPage.tsx:471` | The Options error lists every rule. | Name the broken one. |
| F26 | P3 | 8 | `engine/plan.ts:211` | Your own stock choice is answered with a warning. | Hide it. |
| F27 | P3 | 2 | `PlanResultView.tsx:574` | The details use other names for the same money. | Use the receipt's words. |
| F28 | P3 | 2 | `engine/split.ts:36` | "Scaled down" is unclear. | Say which category gets what. |
| F29 | P3 | 2 | `InvestPage.tsx:847` | An edited line still shows its old rule. | Say "Changed from ₪6,300". |
| F30 | P3 | 8 | `PlanResultView.tsx:422` | The recently-sold note takes five lines. | Shorten it, and keep "if sold at a loss". |
| F31 | P3 | 8 | `InvestPage.tsx:613` | The "plan you made just now" banner appears when nothing changed. | Show it only if something did. |
| F32 | P3 | 6 | `PlanResultView.tsx:292` | Skip is hidden behind three dots. | Show the word. |
| F33 | P3 | 6 | `PlanResultView.css:337` | Category names are only coloured dots on a phone. | Show the names. |
| F34 | P3 | 1 | `InvestPage.tsx:534` | The orders are hidden below the keyboard. | Add a small "See the orders" bar. |
| F35 | P3 | 8 | `InvestPage.tsx:578` | The main button starts just below the first screen. | Shorten two lines and the title. |
| F36 | P3 | 1 | `PlanResultView.tsx:246` | Ticking the last order changes only a grey count. | Say "All placed. Record the purchase". |
| F37 | P3 | 1 | `PlanResultView.tsx:347` | The skip question doesn't say what will change. | List it. |
| F38 | P3 | 6 | `PortfolioPage.tsx` | Portfolio doesn't mention an unrecorded purchase. | Add a reminder. |
| F39 | P3 | 1 | `InvestPage.tsx:583` | A "To invest" total shows before you type. | Hide it. |
| F40 | P3 | 9 | `InvestPage.tsx:208` | After clearing the amount, it can say "Nothing to buy". | Say "Enter an amount". |
| F41 | P3 | 1 | `InvestPage.tsx:185` | An unreadable amount counts as 0 in other lines. | Hold them until it's fixed. |
| F42 | P3 | 2 | `InvestPage.tsx:202` | Overspending beyond the new money isn't shown. | List it under the cash. |
| F43 | P3 | 4 | `PlanResultView.tsx` | Unchosen stocks vanish. | Add "Not chosen: VOO". |
| F44 | P3 | 4 | `InvestPage.tsx:717` | There are two exchange-rate fields, and one silently wins. | Keep one. |
| F45 | P3 | 4 | `RecordPurchaseModal.tsx:175` | Undo works in two ways. | Use the instant one right after recording. |
| F46 | P3 | 7 | `InvestPage.tsx:534` | The last amount isn't offered. | An idea: "Same as last time". |
| F47 | P3 | 9 | `RecordPurchaseModal.tsx:139` | A blank price isn't marked. | Mark it and name the stock. |
| F48 | P3 | 8 | `RecordPurchaseModal.tsx:257` | The price fields don't line up. | Align them. |
| F49 | P3 | 8 | `RecordPurchaseModal.tsx:285` | "Something different" is long, with its button far below. | Shorten it and keep the button in view. |
| F50 | P3 | 1 | `Modal.tsx:66` | Esc does nothing, silently, after a change. | Say why. |
| F51 | P3 | 8 | `InvestPage.tsx:483` | The confirmation is a dense paragraph. | One line per order. |
| F52 | P3 | 8 | `InvestPage.tsx:876` | Category amounts miss the receipt's right edge. | Move "the rest" under the field. |
| F53 | P3 | 2 | `PlanResultView.css:174` | Price and cost stack without signs. | Put "×" and "=" back. |
| F54 | P3 | 8 | `PlanResultView.tsx:474` | Cash for many categories is a run-on line. | Keep each name with its amount. |
| F55 | P3 | 8 | `InvestPage.tsx:897` | Error boxes touch the line above. | Add a gap. |
| F56 | P3 | 8 | `PlanResultView.css:74` | On a computer, wrapped category labels are indented. | Use even gaps. |
| F57 | P3 | 8 | `styles.css:585, 134` | Two items are 3px off. | Align the checkbox text and the logo. |
| F58 | P3 | 8 | `InvestPage.tsx:627` | Blue text on blue or green is slightly too faint. | Darken it. |
| F59 | P3 | 8 | `styles.css` | Field borders are faint throughout the app. | Your call, since the design chose that colour. |
| F60 | P3 | 5 | `ChooseStocksModal.tsx:108` | "Tick all" and "Untick all" overlap. | Add space. |
| F61 | P3 | 7 | `PlanResultView.tsx:396` | "Keep it" loses keyboard focus. | Return it to the row. |
| F62 | P3 | 4 | `InvestPage.tsx:883`, `PlanResultView.tsx:416, 434` | Three buttons have different spoken names. | Match the visible words. |
| F63 | P3 | 2 | `PlanResultView.tsx:322` | It reads out "1 shares". | Use "1 share". |

#### Heuristic Scores
1: 2, 2: 3, 3: 2, 4: 2, 5: 2, 6: 2, 7: 3, 8: 3, 9: 3, 10: 2

#### Run Details
Method: dual-agent (A: a5149f3cffd358113 · B: a096699ab65ff222d)
- Every finding was then challenged by three more agents in the running app. None was refuted; duplicates were merged and some severities lowered (the unassigned money from P1 to P2).
- Scanned: 6 source files, and 8 rendered views at 390x844 and 1280x900 with stubbed prices. 0 findings; a control test confirmed that the detector was running.
- `measure` cannot load the app's saved data, so alignment of the plan was measured on static snapshots of the page.
- Not tested: a real iPhone or Android phone. Back was tested with the browser's own Back in Chromium.
