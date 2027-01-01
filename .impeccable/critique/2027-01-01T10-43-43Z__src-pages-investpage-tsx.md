---
target: Invest page
p3_count: 47
url: "http://localhost:5190/"
pr: 
title: "StockBalance"
total_score: 29
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 1
p2_count: 12
heuristics: [{"n":1,"score":3},{"n":2,"score":3},{"n":3,"score":3},{"n":4,"score":3},{"n":5,"score":2},{"n":6,"score":3},{"n":7,"score":3},{"n":8,"score":3},{"n":9,"score":3},{"n":10,"score":3}]
target_identity: "file:/home/user/StockBalance/src/pages/InvestPage.tsx"
target_fingerprint: "sha256:c66bbd9b061cf48f9ff09aa86106dbef196be1dfaf3edcf5fdd15990223d6fa6"
target_path: /home/user/StockBalance/src/pages/InvestPage.tsx
timestamp: 2027-01-01T10-43-43Z
slug: src-pages-investpage-tsx
---
## Invest page: design critique

### The short version (TL;DR)
The page scores **29 out of 40, up from 24**. The normal monthly round now feels good: type the amount, copy the numbers, tick them, record. Everything the last critique called serious has been dealt with. What's left is mostly about rounds that go off the normal path. One problem is still serious: if you place orders and forget to record them, next month's amount is mixed into last month's round. A second reviewer tried to disprove all 46 design findings and couldn't dismiss any, though 11 turned out milder or narrower than first described.

### Does it feel made for StockBalance?
Yes, strongly. One receipt in shekels, merged orders that show whose they are, and lines like "You already placed 22. Buy 3 more." couldn't belong to another app. It gets weaker in two places: the heading "Orders to place" looks like a footnote, and after a change mid-round the page leaves the arithmetic to you.

The automated scan found nothing in the code. In 12 views of the live page it flagged three things. One was real: links on a ticked order are slightly too faint in dark mode. The other two were the same false alarm, because it took a message box for a card inside a card. Measuring by hand found more, including controls hidden behind the floating message. Nothing was tested on a real iPhone or Android phone.

### What's working
- **The receipt adds up.** Money in, orders and cash left read as one sum, even with seven categories, millions or fractional shares.
- **Ticks are treated as facts.** They survive a changed amount, a reload and an undo, and they fill in the recording for you.
- **Mistakes are easy to recover from.** Skip shows what will change first, and Undo after recording brings the whole round back.

### Fix first (1)
**Last month's ticks count as this month's orders.**
Say you ticked 22 BND and forgot to record it. A month later you type a new amount, and the page says "Buy 3 more" instead of 25, with no date. The recording then mixes two months.
Fix: before planning a new amount on another day, ask: "On 1 Jan you ticked 22 BND and 2 VOO and didn't record them." Offer "Record that purchase", "I didn't buy them" and "It's the same round".
Where: `InvestPage.tsx:699-710`

### Worth fixing (12)
**After a change mid-round, the remaining orders ignore what you already bought.**
The page says you'd overspend by ₪910.75 and to "skip some of these", but not which ones.
Fix: take placed shares off the money first and plan only what's left, so the remaining orders always fit. This is the biggest change on the list.
Where: `InvestPage.tsx:374`, `PlanResultView.tsx:287-296`

**A round where everything is bought still offers to recalculate.**
A day later it warns about old prices. Pressing "Use today's prices" turns "All placed" into "Buy 2 more".
Fix: once everything is placed, say only "You placed these on 1 Jan. Record the purchase."
Where: `InvestPage.tsx:969-987`

**Recording can fill in a price you never paid.**
If you placed orders and then switched to new prices, the form shows the new ones.
Fix: remember the price and day with each tick.
Where: `RecordPurchaseModal.tsx`, `lib/placed.ts`

**One extra zero is recorded without a question.**
220 shares instead of 22 showed ₪64,804 in a ₪10,250 round, with no warning.
Fix: compare the total with this round's money, and warn without blocking.
Where: `RecordPurchaseModal.tsx:120-170`

**A stock you add while recording goes to the first category.**
QQQ belongs to Investments, but "Pension" stays selected.
Fix: pick the category that owns it, or ask.
Where: `RecordPurchaseModal.tsx:221`

**Orders based on a two-month-old exchange rate look fresh.**
It only happens when both free rate services fail, but the page then still says "Prices from today".
Fix: warn about an old rate above the orders, as it does for prices.
Where: `InvestPage.tsx:1197-1260`

**If you mistype a missing price, you can't correct it here.**
GLD typed as 31.05 gave an order for 23 shares.
Fix: always offer "Type prices", and show a message with Undo.
Where: `MoneyIn.tsx:197-220`, `MarketBar.tsx:203`

**"Enter the price you paid for BND", when you already typed 72,95.**
Nothing says the comma is the problem.
Fix: "The price of BND can't be read. Use a dot, e.g. 72.95."
Where: `RecordPurchaseModal.tsx:175-195`

**One tap on "Start over" erases everything you typed, with no Undo.**
It sits right above the amount field.
Fix: show "Started a new round" with Undo.
Where: `InvestPage.tsx:839`

**Without prices, you type six prices and press six buttons.**
Fix: one form with one button, as in "Update prices".
Where: `MoneyIn.tsx:177-220`

**With the floating message open, the keyboard reaches controls hidden behind it.**
On a phone-sized screen, 13 controls in a row were completely covered.
Fix: leave room for both the message and the bottom button.
Where: `InvestPage.css:226-231`

**On a small phone, the first order is out of view after typing.**
At 360x640 the bottom button covers it. "See the 2 orders" still works.
Fix: free about 53px above the orders.
Where: `InvestPage.css:217`

### Polish (47)
**Wording**
- **"the rest" doesn't say what pressing it does.** Say "Give it the rest". `MoneyIn.tsx:75`
- **"Not placed" reads like a contradiction.** Say "I didn't place it". `PlanResultView.tsx:428`
- **"Buy again" sounds like buying twice.** Say "Don't skip". `PlanResultView.tsx:533`
- **"Undo my changes" undoes only the amounts.** Say "Back to the usual split". `InvestPage.tsx:833`
- **The missing-rate message starts mid-sentence and names unknown services.** Shorten it. `MoneyIn.tsx:170`
- **Kids says −₪3,000 overspent, but the sum takes off ₪1,000.** Say "₪1,000 of what was overspent". `InvestPage.tsx:933`
- **"Isn't enough for a share" is untrue when your own limit stopped it.** Name the limit. `engine/plan.ts:217`
- **"Wash sale" is explained only after you decide.** Put the tax consequence first. `PlanResultView.tsx:538`
- **Skipping the only order says "the other orders don't change".** Say nothing is bought. `PlanResultView.tsx:474`
- **"An amount can't be read" doesn't say which.** Name the category. `InvestPage.tsx:736`

**What you see and when**
- **"Use today's prices" changes the orders with no preview or way back.** List the changes first. `InvestPage.tsx:981`
- **A rate you type changes placed orders, while a fetched one doesn't.** I built it that way on purpose, but the two should match. `InvestPage.tsx:256`
- **"Orders to place" looks like a footnote.** Make it a real heading. `InvestPage.css:34`
- **"Stays as cash" hides behind the blue button in a typical round.** Save height, or keep the button there only after a tick. `InvestPage.css:216`
- **"Something to fix" in Options is grey.** Make it amber. `styles.css:780`
- **"Save these options as the default" just disappears.** Confirm it. `InvestPage.tsx:1126`
- **A correct purchase can end with "overspent" in red.** Explain that it comes off next time. `InvestPage.tsx:794`
- **With nothing to buy, it still lists orders and a $0.00 total.** Hide them. `PlanResultView.tsx:326`
- **"Update prices" starts at a stock you aren't buying.** Put the ordered stocks first. `InvestPage.tsx:731`
- **To fix a typo in the rate, you must throw it away first.** Keep "Change" there. `MarketBar.tsx:139`
- **When prices change, other orders flash for a moment.** Keep the old ones before drawing. `InvestPage.tsx:442`
- **The page jumps while you type the amount.** Wait for a short pause. `InvestPage.tsx`
- **The message after Undo covers the orders it's about.** Show one message, not two. `InvestPage.css:229`

**Recording**
- **"Enter the price paid" appears under the stock name.** Put it under the price. `RecordPurchaseModal.tsx:410`
- **A grey example price is recorded as the price you paid.** Fill it in as a real value. `RecordPurchaseModal.tsx:130`
- **A purchase can be dated in the future.** Stop at today. `RecordPurchaseModal.tsx:513`
- **The blue note has an empty line at the bottom.** Remove the extra space. `RecordPurchaseModal.tsx:268`

**Touch, keyboard and screen readers**
- **After 17 actions, a screen reader loses its place.** Move focus on purpose. `InvestPage.tsx`, `MarketBar.tsx`, `MoneyIn.tsx`
- **A number out of range doesn't turn its field red.** Mark it. `InvestPage.tsx:1088`, `MoneyIn.tsx:90`
- **"Keep the money as cash" is only 33px high.** Make it 44px. `PlanResultView.tsx:242`
- **In dark mode, links on a ticked order are too faint.** Use the lighter blue. `PlanResultView.css:127`
- **The "copy by hand" field may zoom the page on an iPhone.** Use 16px text. `PlanResultView.css:522`
- **Some tap areas overlap their neighbours.** Add about 8px between them. `styles.css:510`
- **"See all purchases" and "1 couldn't be fetched" are small to tap.** Make them 44px. `InvestPage.tsx:820`, `MarketBar.tsx:190`
- **A screen reader announces every digit you type.** Wait about a second. `InvestPage.tsx:1042`
- **The page behind a dialog still scrolls.** Lock it. `Modal.tsx`
- **Price fields in the red box have a faint edge.** Darken it. `.missing-prices .number-field`

**Looks**
- **Red text touches the button under it.** Add a gap. `PlanResultView.css:504`
- **The "Couldn't copy" message doesn't fit its bubble.** Use normal corners. `PlanResultView.css:508`
- **With fractional shares, price and cost are 4px out of line.** Align them. `.orders-stacked .order-price`
- **On a computer, the recording's costs don't line up with the total.** Align the dollar figures. `styles.css:1208`
- **"Update prices" and "Refresh rate" differ in size.** Use one size. `MarketBar.tsx:203`
- **Amounts can show half their agorot, like "6,303.5".** Show none or two decimals. `MoneyIn.tsx:93`
- **Older browsers can cut the last digits of large amounts.** Widen the fields there. `InvestPage.css:307`
- **The "Stock" heading is 2px off.** Align it. `PlanResultView.css:631`
- **On very narrow phones (320px), big prices push the page sideways.** Put the price on its own line. `PlanResultView.css`
- **About 180 lines of styles are in the file twice.** My mistake from the last round. You can't see it, but it should go. `PlanResultView.css:17-391`

### How different visitors fare
- **Someone on a phone who gets interrupted:** ticks everything, takes a call, never records, and next month's round starts wrong.
- **A first-time family member:** finds the first step at once, but gets two red boxes and seven fields if prices aren't set up.
- **Someone who types prices by hand:** can't correct a typo here, and a comma isn't explained while recording.
- **Someone using a keyboard or screen reader:** everything is labelled, but many buttons lose their place.
- **You, beside your broker's app:** the normal round goes smoothly. It gets hard when something changes after you've placed orders.

### Design health: 29 of 40, acceptable
The score alone would count as "good", but one serious problem caps it at "acceptable".

| | Score | What would raise it |
|---|---|---|
| You can tell what's happening | 3 | Last month's ticks; the old exchange rate |
| Speaks the visitor's language | 3 | "the rest"; "Not placed"; "Buy again" |
| Easy to undo and get out | 3 | "Start over"; "Use today's prices" |
| Consistent | 3 | Typed and fetched rates; fields that don't turn red |
| Prevents mistakes | 2 | Last month's ticks; orders that ignore what you bought; the extra zero; the wrong category; a price you never paid |
| Nothing to remember | 3 | Correcting a missing price; "the rest" |
| Fast for people who come back | 3 | Six prices with six buttons; lost focus |
| Nothing unnecessary | 3 | The heading; the hidden cash line; the $0.00 total |
| Helps recover from errors | 3 | The comma message; the missing-rate message |
| Help when it's needed | 3 | "Wash sale"; "overspent" after a correct purchase |

### Worth thinking about
- If a tick means "I bought this", why not record it right then, with its price and day? Then a forgotten recording couldn't happen.
- Once the first order is ticked, should the amounts lock, so changing them is a deliberate step?
- Would "₪29.51 comes off next time" be kinder than "overspent"?

#### All Findings
| ID | P | H | Where | What | Fix |
|---|---|---|---|---|---|
| F1 | P1 | 5 | src/pages/InvestPage.tsx:699-710 (changeTotal keeps the round when placed.length > 0); PlanResultView.tsx placed-before line; RecordPurchaseModal | **Last month's ticks count as this month's orders, and nothing says they are old** Forgetting to press 'I made a purchase' is the most likely slip in this routine. If the orders were ticked but not recorded, next month's new amount is planned into the same round. The page says 'You already placed 22. Buy 3 more.' with no date, and the 'These orders are from…' banner disappears as soon as the amount is typed. The person buys 3 BND instead of 25, and the recording books last month's shares against this month's money. Last month's ₪10,000 never enters the books. | When a new amount is typed on another day while ticks exist, stop and ask first in the orders slot: 'On 1 Jan you ticked 22 BND and 2 VOO as placed and didn't record them.' Offer 'Record that purchase' (primary, with that day's plan, prices and date), 'I didn't buy them', and 'It's the same round'. Plan the new amount only after the answer. Store the day with each tick and say it in the line ('placed on 1 Jan'). |
| F2 | P2 | 5 | src/pages/InvestPage.tsx:969-987 (frozen banner) and OldPrices at 1207; PlanResultView.tsx allPlaced | **A round where everything is already bought warns about old prices and offers to recalculate itself** With every order ticked, the only right next step is to record. A day or more later the page also says 'These orders are from… Use today's prices' and, in amber, 'These prices are from 33 days ago, so the number of shares may be off.' Both are irrelevant to bought shares. Pressing the offered link destroys the finished state: BND becomes 24 with 'Buy 2 more', a VXUS order appears, and the total says 'More than you have'. | When all orders are placed, hide the price-age warning and the 'Use today's prices' link. Say one thing: 'You placed these on 1 Jan. Record the purchase.' |
| F3 | P2 | 5 | src/components/PlanResultView.tsx:287-296 (staysIls < 0 banner); planWith in InvestPage.tsx:374 | **After the plan changes, the orders still to place ignore what you already bought, so following them overspends** Shares placed beyond the new plan are added up only afterwards. The list still offers full, copyable numbers for the other stocks, and the page then says that buying them all costs more than you have: 'Skip some of these, or buy fewer shares.' It doesn't say which or how many. Skipping one also moves its money to other stocks, so it isn't a simple way out. The app exists to do this arithmetic. | Treat placed shares as bought: take their cost off the budgets, add them to the holdings, and plan only what is left. The remaining orders then always fit. If the placed shares alone exceed the money, show no further orders and say so. |
| F4 | P2 | 5 | src/components/RecordPurchaseModal.tsx rows state (price: o.priceUsd) and start.extras (price: null → knownPrice); src/lib/placed.ts stores only 'BND@22' | **Recording fills in a price you never paid for orders placed before the plan changed** A tick keeps the shares but not the price it was placed at. After new prices, the dialog correctly brings back 22 BND and 2 VOO, but prefilled at the new prices. The note above explains the shares and says nothing about the price, so the person accepts it and the cash of every category is wrong. | Store the price (and the day) with the tick, and prefill from it. Add to the note: 'with the prices from when you ticked them'. |
| F5 | P2 | 5 | src/components/RecordPurchaseModal.tsx:120-170 (valid) and the Total row at 490 | **One extra zero records a purchase six times bigger than your money, without a question** The dialog shows a total but never compares it with the money of this round. 220 shares instead of 22, or a rate of 36.5, goes straight into the books. The damage appears only afterwards, as red text inside a green success banner. | Under the Total show 'Left as cash ₪193.13', or in amber 'This is ₪54,554 more than you had for this round. Check the shares, prices and rate.' It should warn and never block, since small overspends are normal. Warn also when the rate or a price is far from the plan's. |
| F6 | P2 | 5 | src/components/RecordPurchaseModal.tsx:221 (defaultCategory) and 482; updateExtra on ticker | **A stock you add to the recording is quietly charged to the first category, even when it belongs to another** '+ Add a stock I bought instead' preselects the first category with money. Typing QQQ, which only Investments targets, leaves 'Pension' selected, and the share and its cost go to Pension. Stocks filled in from ticks do find their owner, or ask with 'Choose…', so the right logic already exists a few lines above. | Start at 'Choose…'. When a known ticker is typed, select its owner if exactly one category targets or holds it. Otherwise require the choice. |
| F7 | P2 | 1 | src/pages/InvestPage.tsx:1197-1260 (PricesNote and OldPrices look only at prices); MarketBar.tsx rate line | **Orders worked out with a two-month-old exchange rate look perfectly fresh** The rate decides how many dollars, and so how many shares, there are. Its age isn't mentioned where the orders are. Above them it says 'Prices from today', and the age appears only in grey small print below the receipt: 'entered manually, 60 days ago'. On a phone that types its rate by hand this is the normal case. | Apply the price rule to the rate: 'The exchange rate is from 60 days ago, so the number of shares may be off. Type today's rate', in amber above the orders, with the field opening in place. |
| F8 | P2 | 6 | src/components/MoneyIn.tsx:197-220 (MissingPriceRow → setManualPrice); MarketBar.tsx:203 (Update prices only when priceProvider is 'manual'); OldPrices hidden while the price is fresh | **Mistype a missing price and there is no way on this page to correct it** The row disappears the moment the price is used, and no notice with Undo is shown. The market bar offers only 'Refresh prices', which just failed for that stock. The wrong price then shapes the orders. The same gap means a fresh fetched price that differs from the broker's can't be overtyped here. | Show 'Type prices' in the market bar always, not only in manual mode. After a missing price is used, show the standard notice ('GLD is $31.05 now', Undo). |
| F9 | P2 | 9 | src/components/RecordPurchaseModal.tsx:175-195 (blockedBecause); fields without UNREADABLE text | **'Enter the price you paid for BND', but you did: you typed 72,95** In this dialog, text that can't be read gets the same message as an empty field, and nothing under the field says what is wrong. The Invest page explains it ('use digits and a dot for decimals'), but the dialog with real money in it doesn't. Record stays disabled while a plausible number is in the box. The same happens with the rate ('Enter the USD/ILS rate you got.'). | Track readability as the page does and say 'The price of BND can't be read: use a dot for decimals, e.g. 72.95.' Put the same words under the field. |
| F10 | P2 | 3 | src/pages/InvestPage.tsx:839 (startOver() directly when nothing is ticked) | **One tap on 'Start over' erases the amounts, skips and choices you made, with no undo** The link sits right beside 'Undo my changes' and just above the amount field, where the thumb works. It asks only when orders are ticked. Otherwise the amount, every typed split, skips, chosen stocks, the rate and options vanish at once. Other changes in the app get a notice with Undo. | Keep it instant, but show the usual notice 'Started a new round' with Undo, which restores the round (restoreRound already does this after an undone purchase). |
| F11 | P2 | 7 | src/components/MoneyIn.tsx:177-220 (MissingPrices: one form per stock) | **On a phone with no prices yet, you type six prices and press six separate buttons before seeing a single order** Each row has its own 'Use this price' and vanishes when used, so the list jumps and focus is lost each time. Below it, 'Set prices up below', 'Add a free price key', 'Type prices myself', 'Refresh prices' and 'Change' all compete. UpdatePricesModal already does this job in one form with one button. | Use one form for all missing prices and the rate, with one button, 'Use these prices'. Put 'or look them up with a free key' as a single link in the same box, and drop the duplicate set-up from the market bar while the box is shown. |
| F12 | P2 | 7 | src/pages/InvestPage.css:226-231 (html:has(.record-bar) scroll-padding-bottom: 6rem; .notice bottom 5.25rem); src/styles.css:819 (.notice). State: plan for 20,000, recorded, undone, notice showing. | **With the floating notice open, Tab moves to controls hidden behind it** 390x844: 13 focused controls completely covered (5 of 5 test points), from Placed BND to Options, plus Skip VOO partly (2 of 5). They stop at y 712-760; the notice is at y 713-771. 360x640: 8 stops flagged, at least 5 of them completely covered. 1280x900: none completely covered, 2 copy buttons covered at 3 of 5 points. Without the notice: none. The page reserves 84px at the bottom; the bar and notice take 131px at 390x844. | Reserve room for both while the notice is open: html:has(.record-bar):has(.notice) { scroll-padding-bottom: 10rem }, and about 6rem for html:has(.notice) on wider screens. |
| F13 | P2 | 8 | .record-bar (src/pages/InvestPage.css:217) over tr.order-row:first-of-type. State: 5,000 typed, sample data with 3 categories, page not scrolled. | **At 360x640 the first order is out of view after typing the amount** 360x640: first order y 581-631, sticky bar from y 578, so 0 of its 50px shows; only the column headings do. 360x740: first order visible (581-631), second partly behind the bar (656-706, bar from 678). 390x844: first two orders visible (562-612, 637-687). The main button is in view at every phone size measured. Workaround: the link 'See the 2 orders' is in view and works. | Free at least 53px above the first order on small screens, for example by shortening the Kids note (3 lines at 360) and the two-line instruction above the table. |
| F14 | P3 | 3 | src/pages/InvestPage.tsx:981-985 (onClick={() => setFrozen(null)}) | **'Use today's prices' swaps the orders under you with no preview and no way back** Skip shows every change before you agree, and 'Buy again' says what changed. This link throws the kept plan away at once. It doesn't say which orders change, leaves no note afterwards, and there is no Undo. Someone halfway through placing loses the list they were working from. | Put the changes in the banner before the press, using the existing orderChanges(): 'With today's prices: BND 22 → 26; VOO 2 → 1; GLD 1 added.' After it, show the same change note as Skip, with 'Back to the orders from before'. |
| F15 | P3 | 4 | src/pages/InvestPage.tsx:256-267 (any input change unfreezes) against 430-452 (market change freezes); MarketBar onRate | **Typing your broker's rate rewrites orders you already placed, while a fetched rate leaves them alone** When a refresh brings a new rate, the page promises 'They stay as they were, so you can keep placing them.' When the person types the rate the broker just gave them, which is usually known only after placing, every order is recalculated at once without a word. The same event behaves in opposite ways. | With orders ticked, treat a typed rate like a fetched one. Keep the orders, use the typed rate for the shekel cost and the recording, and offer 'Work the other orders out with 3.75'. |
| F16 | P3 | 2 | src/components/MoneyIn.tsx:75-87 (.rest-toggle) | **'the rest' beside an amount doesn't say what it is or what pressing it does** The split is edited most rounds, and its one shortcut is two lowercase words with no verb. On a phone the tooltip that explains it never shows. It sits between '70% of what's left' and '₪6,300', above 'whatever is left', so three near-identical phrases mean three different things. Pressing it usually changes no number, only the chip's colour, so trying it out doesn't teach it either. | Name the action and the result: 'Give it the rest' and 'Gets the rest ×'. When it is pressed, the note under the name should say 'takes whatever the others leave'. |
| F17 | P3 | 7 | InvestPage.tsx: 'Undo my changes', 'Start over', Mismatch buttons, 'Use today's prices', 'Save these options'; MarketBar.tsx: rate Save and 'Use the latest rate'; PlanResultView.tsx: 'Not placed', 'Let the app choose' | **With a keyboard or a screen reader, many buttons throw you back to the top of the page** These controls remove themselves when pressed, and focus falls to the page body. A screen-reader user loses their place in the middle of the round. Skip, 'Buy again' and the dialogs already handle focus carefully. | Use the existing focusNext pattern. Amount actions go to the amount field or the 'Orders to place' title, rate actions to 'Change', 'Not placed' to that stock's tick, and 'Save these options' to the Options summary. |
| F18 | P3 | 8 | src/pages/InvestPage.css:34 (.receipt-head) | **The heading of the answer looks like a footnote** 'Orders to place' is what the person came for, yet its heading is 13px in Slate Note grey: the same size and colour as the two hint lines under it and the sum note above it. Four grey lines run together between 'To invest' and the table, with no rule between the two halves of the receipt. DESIGN.md gives section headings the Title or Subhead role. | Set the two section heads in the Subhead role (1.05rem, 700, Ink), and give the orders a hairline or 1rem of space above. |
| F19 | P3 | 8 | src/pages/InvestPage.css:216-235 (.record-bar sticky) | **In the most typical round, 'Stays as cash' is hidden behind the big blue button** The brief's success test is a typical round on one phone screen, down to the cash left. With 3 categories and 2 orders at 390x844, the sticky bar starts at 782px and the cash line at 888px, so the receipt's closing figure is out of sight. 'Choose which stocks to buy' is cut in half. The bar takes 62px even before any order has been placed. | Save height above it: put the how-to and price time on one line, and move 'from before' beside the sum. Or make the button sticky only once an order is ticked, leaving it in place under the receipt until then. |
| F20 | P3 | 2 | src/components/PlanResultView.tsx:428-438 and 518-524 | **'You already placed 9. Buy 3 more. Not placed': the button reads as a statement that contradicts the sentence** 'Not placed' is meant as an action (forget this tick) but is worded as a status. | 'I didn't place it'. |
| F21 | P3 | 2 | src/components/PlanResultView.tsx:533; empty-state text 'Buy one again' | **'Buy again' on a skipped stock sounds like buying it twice** Nothing was bought. The stock was only skipped this round. In a list of orders, 'Buy again' usually means repeating a purchase. | 'Don't skip' or 'Put it back', and the note 'VOO is back: …'. |
| F22 | P3 | 3 | src/pages/InvestPage.tsx:833-837 (resetToRules) | **'Undo my changes' undoes only some of them** It resets only the category amounts. Skipped stocks, chosen stocks, a typed rate and changed options stay, although they are also 'my changes'. | Name what it does: 'Back to the usual split'. |
| F23 | P3 | 9 | src/components/MoneyIn.tsx:170-172 with src/data/fx.ts:62; repeated in MarketBar.tsx:200 | **The missing-rate message starts mid-sentence, says 'type it' twice, and names services nobody knows** It reads: 'The USD/ILS exchange rate is missing. couldn't get the USD/ILS rate (tried Yahoo, Frankfurter, open.er-api.com). You can type it in yourself. Type the rate your broker shows:'. The same text appears again in amber just below the receipt. | 'The dollar rate couldn't be fetched. Type the rate your broker shows:', and don't repeat it in the market bar while this box is shown. |
| F24 | P3 | 4 | src/pages/InvestPage.tsx:933-941 (.subtotal-note) | **Kids says −₪3,000 overspent, but the sum below takes off only ₪1,000** The note '₪5,000.00 − ₪1,000.00 overspent before' uses the same words as the category line, '−₪3,000.00 overspent before', for a different number. The missing ₪2,000 is explained only at the very end of the receipt, under the sticky button. | '₪5,000.00 − ₪1,000.00 of what was overspent before'. Add '₪2,000.00 still missing' to the Kids line itself. |
| F25 | P3 | 9 | src/engine/plan.ts:217-221 (why: 'tooLittle') | **'₪2,700 isn't enough for a share' is untrue when it was your own limit that stopped it** With a maximum number of stocks or a minimum order, a category can get nothing although it could afford a share. The note still says 'it isn't enough for a share or an order this time.' ₪2,700 is about $739, and one GLD costs $310.50. | When its stocks were dropped by the limits, say 'Investments: ₪2,700.00 stays as cash, because of your limit of 1 stock.' |
| F26 | P3 | 4 | src/styles.css:780 (.fold-summary) overrides .warn-text at 284; InvestPage.tsx:1067 | **'Something to fix' in the folded Options is grey instead of amber, so it looks like a normal summary** The element has both classes, and the later rule wins. The computed colour is rgb(95,107,122), the same as 'As in Settings'. | Add .fold-summary.warn-text { color: var(--warn) }. |
| F27 | P3 | 4 | InvestPage.tsx:1088-1135 and MoneyIn.tsx:90-104 (NumberField without the 'wrong' prop) | **A number out of range gets a red message but the field itself looks fine** Text that can't be read turns the border red. '0' in max stocks, '-5' in a category or a fee of 150 doesn't, and aria-invalid isn't set either. DESIGN.md asks for a Stop Red border on errors. | Pass the existing 'wrong' prop with the same conditions as the messages. |
| F28 | P3 | 1 | src/pages/InvestPage.tsx:1126-1145 | **'Save these options as the default' just disappears when you press it** A change that affects every future round is confirmed only by the link vanishing, and there is no Undo. Other changes in the app get a notice. | Use the standard notice: 'These options are the default now.', with Undo. |
| F29 | P3 | 10 | src/pages/InvestPage.tsx:794-811 (.recap) | **You bought exactly what it said, and the success message tells you in red that Pension is overspent** Paying a few cents more, or a slightly different rate, leaves a small minus. The recap shows it in red with no explanation, at the moment that should feel finished. | Add one line when something is below 0: 'It cost a little more than planned. That comes off what Pension gets next time.' Use ink for small amounts and red only for large ones. |
| F30 | P3 | 10 | src/components/PlanResultView.tsx:538-547; ChooseStocksModal.tsx .choose-sold | **You are asked to decide about a 'wash sale' before being told what it is** The left-out line says 'buying it before 27 Jan 2027 is a wash sale' and offers 'Buy anyway'. What that means ('US tax then doesn't count that loss') appears only after pressing it. | Put the consequence first: 'Left out: sold on 27 Dec 2026. If that was at a loss, buying it before 27 Jan means US tax won't count the loss (a wash sale).' |
| F31 | P3 | 8 | src/components/PlanResultView.tsx:326 and 549-565 (tfoot always drawn) | **With nothing to buy, the page still heads a list 'Orders to place' and totals it at $0.00** When every stock is skipped, the title, the total and '≈ ₪0.00 (rate 3.6512)' stay, between the skipped stocks and the sentence that matters. | Hide the total when there are no orders, and title the section 'Nothing to buy'. |
| F32 | P3 | 9 | src/components/RecordPurchaseModal.tsx:410; extras' NumberFields without 'wrong' | **'Enter the price paid' appears under the ticker, not under the empty price** All problems of an added stock are written under its first field, and the field at fault isn't marked red. On a phone the price is one row lower, and the message can sit right above 'No price found for AMZN', as two stacked complaints about the same box. | Show each message under its own field and mark that field red, as the planned rows do. |
| F33 | P3 | 5 | src/components/RecordPurchaseModal.tsx:130 (extraPrice) and 453 (placeholder={known}) | **A greyed-out example price is recorded as the price you paid** For an added stock with a known price, the field is empty with the market price as a grey placeholder, and that number is used silently. Elsewhere in the same dialog grey text is an example ('e.g. monthly deposit') and real values are dark. | Fill the price in as a real value when the ticker is known, as for the planned stocks. |
| F34 | P3 | 5 | src/components/RecordPurchaseModal.tsx:513 | **A purchase can be dated more than a year in the future** The date field has no upper limit and no message. A slip of the wheel gives the history a future entry, and the 30-day sale checks use that date. | Set max to today and say 'The date can't be in the future.' |
| F35 | P3 | 4 | src/components/PlanResultView.tsx:242-246 (button without a class); also 'Set up categories' at InvestPage.tsx:616 | **'Keep the money as cash for next time', the main button of its state, is only 33px high on a phone** Every other action on the page is at least 44px. These plain buttons get no touch minimum: 282x33 and 256x33 px. DESIGN.md's Thumb Rule asks for 44px. | Give a plain button min-height 44px under (pointer: coarse), and make this one full width like 'I made a purchase'. |
| F36 | P3 | 8 | src/components/PlanResultView.css:504 (.receipt-empty + button) | **The red 'still missing' text runs straight into the button under it** The space above the button applies only when it directly follows the grey sentence. With overspent lines between them the gap is 0. | Put the margin on the button itself (.receipt-section > button). |
| F37 | P3 | 4 | src/components/PlanResultView.css .orders tr.placed (.copy-num, .link-button) | **In dark mode, links and numbers on a placed order fall just below readable contrast** Order Blue on the green wash measures 4.43:1 in dark, under 4.5:1. DESIGN.md says links on a wash take --accent-on-wash, and placed rows don't. | .orders tr.placed :is(.copy-num, .link-button) { color: var(--accent-on-wash) }. |
| F38 | P3 | 8 | src/components/PlanResultView.css:508 (.copy-note, radius 999px) | **When copying fails, the message spills out of its own bubble** The pill shape suits 'Copied 22'. With three lines, the corners cut into the 'C' of 'Couldn't' and the field's corner, and the bubble hides the page tabs. | Use the 10px container radius when the note holds the field, with the field centred. |
| F39 | P3 | 4 | src/components/PlanResultView.css:522 (.copy-fallback, font: inherit) | **Pressing the 'copy by hand' number would zoom the whole page on an iPhone** The field is 14px and 31px high. DESIGN.md's No-Zoom Rule requires 16px because iOS zooms smaller fields when tapped, and this field exists only to be pressed. | font-size: 16px and min-height: 44px. Select its text when it appears. |
| F40 | P3 | 4 | src/components/PlanResultView.css .orders-stacked .order-price .copy-num (padding 0.3rem) | **With fractional shares, the price and the cost under it don't line up** The price ends at 363.1px and the cost under it at 367.3px, on every row. DESIGN.md: every figure ends on one right edge. | In the stacked layout, pull the button right by its padding (margin-right: -0.3rem). |
| F41 | P3 | 4 | src/styles.css .record-planned td / .paid-total (1208) | **On a computer, the costs in the recording don't end where their total ends** The Cost column ends 9px before the Total under it (1045 against 1054px). | padding-right: 0 on the last column of .record-table, with its heading. |
| F42 | P3 | 8 | src/components/RecordPurchaseModal.tsx:268-292; .banner p margin | **The blue note in the recording has an empty line at the bottom** The last paragraph keeps its bottom margin inside the banner, so the space under the text is about twice the space above it, in both themes and sizes. | .banner > :last-child { margin-bottom: 0 }. |
| F43 | P3 | 7 | src/pages/InvestPage.tsx:731 (priceTickers sorted by name); UpdatePricesModal autoFocus | **'Update prices' starts at a stock you aren't buying** The list is alphabetical, so the first focused field is AAPL, which is no longer bought, while the three stocks being ordered are scattered among six. | List the stocks of the orders first, in the orders' sequence, then the others under 'Also counted in the balance'. |
| F44 | P3 | 4 | src/components/MarketBar.tsx:203-217 ('secondary' against 'secondary small') | **'Update prices' and 'Refresh rate' sit side by side in two sizes** Two equal actions in one row have different text sizes and padding. | Use the same class for both. |
| F45 | P3 | 3 | src/components/MarketBar.tsx:139-146 | **To fix a typo in the rate you typed, you first have to throw it away** Once a rate is typed, 'Change' is replaced by 'Use the latest rate'. Correcting 3.57 to 3.75 means going back to the fetched rate, which recalculates the orders, and then typing again. | Keep 'Change' beside 'Use the latest rate'. |
| F46 | P3 | 2 | src/components/PlanResultView.tsx:474-476 | **Skipping the only order says 'The other orders don't change', and there are none** The sentence is fixed for every case where the money stays as cash, also when nothing else is ordered. | With one order, say 'Its money stays as cash, and nothing is bought this round.' |
| F47 | P3 | 4 | src/components/MoneyIn.tsx:93 (NumberField without decimals) | **Shekel amounts show half their agorot: 'Pension ₪ 7,003.5'** Whole amounts are short and sums have two decimals, but a worked-out share can show one. It looks cut off beside '₪10,250.00'. | Show none or two decimals: 7,003.50. |
| F48 | P3 | 9 | src/pages/InvestPage.tsx:736-746; MoneyIn.tsx error lines without aria-describedby | **'An amount can't be read' doesn't say which one** The Options message and the recording name the field at fault, and this one doesn't. With 7 categories the red field can be a screen above the message. A screen reader hears only the general sentence, because the field's own error isn't linked to it. | 'The amount for Pension can't be read…', with a 'Fix it' link that focuses the field. Link the field's error with aria-describedby. |
| F49 | P3 | 5 | .link-button touch padding, src/styles.css:510-513 | **Some tap areas overlap their neighbours and shrink below 44px** Start over 82x37, loses 11% of its area to the amount field. Change (rate) 72x39-40, loses 13% to Refresh prices. Buy again 82x36, loses up to 20% to the Buy again of the next stock (all skipped). Undo my changes 133x38. Give to Pension / Kids / Investments 37px tall, lose 20% to 'Or change the amount' (amounts don't add up). | Add space between these neighbours (about 8px more per row), or cap the grown padding where another control is close, as .hint .link-button already does. |
| F50 | P3 | 7 | src/pages/InvestPage.tsx:820 (See all purchases); src/components/MarketBar.tsx:190 (1 couldn't be fetched) | **A link and a fold line have small tap areas** See all purchases 118x22 in the recorded banner. '1 couldn't be fetched' 160x32 when one price failed. | Give the link the same touch padding as .link-button, and the summary min-height: 44px. |
| F51 | P3 | 1 | src/pages/InvestPage.css:307-318 (@supports (field-sizing: content)). State: that block removed in Chromium, to act like a browser without it; 320, 360 and 390 wide. | **Without field-sizing support, decimals are cut off in the amount fields** 12,345.67 fits. From a total of 23,456.78, Pension '15,719.75' needs 81px and has 76. From 123,456.78 the total is cut too (120px in 113); 1,234,567.89 shows as '1,234,567.' plus part of a digit. With field-sizing, nothing is cut up to 12,345,678.90; the first cut is at 123,456,789.12 (166px in 162). | Set wider fallback widths: about 8rem for category fields and 12rem for the total, or a smaller font for long numbers. |
| F52 | P3 | 4 | src/components/PlanResultView.css:631-636 (the 400px rule changes td padding, not th) | **The 'Stock' heading is 2.1px off the tickers on phones up to 400px wide** 390: heading at x 73.8, tickers, dots and total at x 71.7. From 401px up both are at 73.8. Seen in the crop. | Apply the same left padding to the Stock heading in that media query. |
| F53 | P3 | 1 | src/pages/InvestPage.tsx, the effect around line 442 that freezes the plan; live region at line 1042. State: plan for 20,000 showing, prices refreshed to new values. | **When prices change, other orders flash up and are announced before the kept ones return** Frames: 4 orders $5,160.20, then 2 orders $5,362.00 for about 35 ms, then 4 orders $5,160.20 with the banner. In another run the live region said '2 orders to place, $7,085.50' and then '4 orders to place, $6,705.90'. The final state is right. | Freeze the plan before paint (useLayoutEffect, or decide it during render), and update the live region only from the settled plan. |
| F54 | P3 | 1 | src/pages/InvestPage.tsx:1042 (aria-live=polite) | **Typing one amount triggers an announcement for every digit** Typing 20000 at 120 ms per digit changed the live text 5 times: nothing to buy, 1 order $72.90 (twice), 1 order $364.50, 4 orders $5,160.20. | Update the live text only after about 1 second without a change. |
| F55 | P3 | 1 | Receipt subtotal, orders and .market-bar on the Invest page. State: 390x844, typing the digits of an amount. | **Everything below the amounts jumps while the amount is typed** Subtotal y 504 to 423 at the 4th digit; orders 563, 591, then 482; market bar 535, 734, 947, 976, then 943. Raw layout-shift entries add up to at least 0.219 at 390x844, but they include shifts right after a key press, which the standard score leaves out. The amount field and the first category stay put (0.4px). | Work out the plan after a short pause in typing, or keep the last height until it settles. |
| F56 | P3 | 8 | .notice with .record-bar, src/pages/InvestPage.css:229. State: recorded, then undone. | **The notice after Undo covers the orders it talks about** 390x844: notice y 713-771 over the second order, y 723-773. 360x640: it covers nearly all of the 'purchase was undone' banner, and the first order is below the screen (y 666). It can be closed, and at the end of the page the last card clears it (676 against 713). | Show one message rather than two: put Undo in the banner inside the receipt, or make the notice one line. |
| F57 | P3 | 8 | .receipt .orders (src/components/PlanResultView.css). State: 320 wide, longer tickers, prices of $5,753.25 and $725,430.50, fractional shares, 123,456.78 invested. | **At 320px, long tickers and large prices push the page sideways** Page 343px wide in a 320px screen; the cost column sticks out 39.5px. With the sample tickers the page stays at 320. At 360 and 390 the same data doesn't widen the page. The tab row also scrolls 9px sideways at 320. | Below 340px put the price on its own line, or let .table-wrap scroll so the page doesn't. |
| F58 | P3 | 4 | src/components/Modal.tsx, .modal-backdrop (src/styles.css). State: 'Choose what to buy' open, mouse wheel over it. | **The page behind the stock dialog can still be scrolled** Page scroll went from 507 to 536 at 390 and from 475 to 483 at 1280 while the dialog was open. | Lock the page while a dialog is open (html:has(.modal-backdrop) { overflow: hidden }). |
| F59 | P3 | 4 | .missing-prices .number-field inside .banner.error. State: light, prices or rate missing. | **Price fields in the red 'missing prices' box have a faint edge in light mode** 2.72:1, #848e9c on #fee2e2 (3:1 needed). Dark passes. The same field on a white card passes. | Use a darker edge inside banners, such as var(--muted). |
| F60 | P3 | 4 | src/components/PlanResultView.css:17-203 and 211-391 | **About 180 lines of the order list styles are in the file twice** A diff of the two blocks shows only four small differences, and the later block wins where they disagree (.placed-before .copy-num gets a different tap area). The later block also styles .more-button, which no .tsx file uses. | Keep one block, after checking which .placed-before .copy-num version is wanted, and delete .more-button. |

#### Heuristic Scores
1: 3, 2: 3, 3: 3, 4: 3, 5: 2, 6: 3, 7: 3, 8: 3, 9: 3, 10: 3

#### Run Details
Method: dual-agent (A: design review agent, 46 findings, each checked by a second agent: 35 confirmed, 11 milder or narrower, 0 refuted · B: browser evidence agent, 18 findings, 4 the same as A's).
- The evidence run and the checks were cut off by a usage limit and finished by new agents from the recorded output.
- Not available: real phones, Safari, Firefox, an on-screen keyboard, a real screen reader. 200% zoom was not measured.
