---
name: StockBalance
description: A calm calculator for what to buy each round, so every category stays at its targets.
colors:
  order-blue: "#2563eb"
  order-blue-soft: "#e0e9fd"
  on-order-blue: "#ffffff"
  cool-ground: "#f6f7f9"
  paper-white: "#ffffff"
  quiet-panel: "#f1f3f6"
  hairline: "#dde1e7"
  field-edge: "#848e9c"
  ink: "#1b1f24"
  slate-note: "#5f6b7a"
  done-green: "#15803d"
  done-green-soft: "#dcfce7"
  heed-amber: "#b45309"
  heed-amber-soft: "#fef3c7"
  stop-red: "#b91c1c"
  stop-red-soft: "#fee2e2"
  series-1: "#2a78d6"
  series-2: "#eb6834"
  series-3: "#1baf7a"
  series-4: "#eda100"
  series-5: "#e87ba4"
  series-6: "#008300"
  series-other: "#a3a9b1"
typography:
  figure:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1.6rem"
    fontWeight: 700
    lineHeight: 1.25
    fontFeature: "'tnum' 1"
  headline:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.25
  title:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1.2rem"
    fontWeight: 700
    lineHeight: 1.25
  total:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1.15rem"
    fontWeight: 700
    lineHeight: 1.45
    fontFeature: "'tnum' 1"
  subhead:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "1.05rem"
    fontWeight: 700
    lineHeight: 1.25
  body:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.45
  note:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.93rem"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
    fontSize: "0.93rem"
    fontWeight: 600
    lineHeight: 1.45
  ticker:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontWeight: 600
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  pill: "999px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "0.75rem"
  lg: "1rem"
  xl: "1.25rem"
components:
  button-primary:
    backgroundColor: "{colors.order-blue}"
    textColor: "{colors.on-order-blue}"
    rounded: "{rounded.md}"
    padding: "0.5rem 0.95rem"
  button-secondary:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0.5rem 0.95rem"
  button-small:
    rounded: "{rounded.md}"
    padding: "0.25rem 0.6rem"
  button-danger:
    backgroundColor: "{colors.stop-red}"
    textColor: "{colors.on-order-blue}"
    rounded: "{rounded.md}"
    padding: "0.5rem 0.95rem"
  input:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0.45rem 0.6rem"
  card:
    backgroundColor: "{colors.paper-white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "1rem"
  badge:
    backgroundColor: "{colors.quiet-panel}"
    textColor: "{colors.slate-note}"
    rounded: "{rounded.pill}"
    padding: "0.05rem 0.45rem"
  badge-done:
    backgroundColor: "{colors.done-green-soft}"
    textColor: "{colors.done-green}"
    rounded: "{rounded.pill}"
  banner-info:
    backgroundColor: "{colors.order-blue-soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "0.65rem 0.9rem"
  banner-warn:
    backgroundColor: "{colors.heed-amber-soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "0.65rem 0.9rem"
  banner-error:
    backgroundColor: "{colors.stop-red-soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "0.65rem 0.9rem"
  banner-success:
    backgroundColor: "{colors.done-green-soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "0.65rem 0.9rem"
  copy-number:
    textColor: "{colors.order-blue}"
    rounded: "{rounded.sm}"
    height: "44px"
    width: "44px"
  copy-number-copied:
    backgroundColor: "{colors.order-blue-soft}"
    textColor: "{colors.order-blue}"
    rounded: "{rounded.sm}"
  tab-current:
    textColor: "{colors.order-blue}"
    padding: "0.45rem 0.75rem 0.65rem"
---

# Design System: StockBalance

## Overview

**Creative North Star: "The Calm Calculator"**

StockBalance is a calculator for one job: each round, the owner or a family member types the shekels they have, and the app says exactly what to buy so every category stays at its targets. The design exists to make that answer trustworthy at a glance, on a phone held beside the broker app. Calm means nothing competes with the numbers: one accent colour, a cool grey ground, white cards, and no ornament. A calculator means every figure is exact, aligned and copyable. A family member who did not build it should trust it without being taught.

The system is plain and exact. Controls are the standard ones people already know: buttons, text fields, checkboxes, tabs, folded sections. Structure comes from hairlines, dashed subtotal rules and a heavier rule above a grand total, not from boxes inside boxes. Detail that is not needed every round folds away below the answer instead of crowding it. The app follows the phone's light or dark setting, and both themes are first-class.

The one confirmed rejection: StockBalance never becomes spreadsheet-dense. A phone screen stays readable at arm's length; when there is more data than fits, it folds or moves to its own page rather than shrinking into a wall of tiny cells.

**Key Characteristics:**
- One accent, Order Blue, for everything you act on, and nothing else.
- Tabular, right-aligned figures; money columns end on one right edge.
- Mono type only for ticker symbols.
- White cards on a cool grey ground with a barely-there lift; flat in dark mode.
- 44px touch targets on the phone.
- Light and dark, always both.

## Colors

A restrained, cool palette: neutral greys carry the page, one clear blue marks what you can act on, and three state colours speak only when something needs saying.

### Primary
- **Order Blue** (#2563eb; #5b8def in dark): buttons, links, the current tab, the focus ring, and numbers you can copy into the broker. Its soft tint, **Order Blue Wash** (#e0e9fd; #1c2b4a in dark), backs info banners, a just-copied number and hovered quiet controls.

### Neutral
- **Cool Ground** (#f6f7f9; #0f1216 in dark): the page behind the cards.
- **Paper White** (#ffffff; #171b21 in dark): cards, fields, the header and dialogs.
- **Quiet Panel** (#f1f3f6; #1f242c in dark): number-field affixes, neutral badges, the skip confirmation, empty bar tracks.
- **Hairline** (#dde1e7; #2d343e in dark): card borders, table row rules, dashed subtotal rules.
- **Field Edge** (#848e9c; #64707f in dark): the border of text fields, dates and lists, at 3:1 on a card and on the page, so a field can be found at a glance.
- **Ink** (#1b1f24; #e6e9ee in dark): all body text and figures, and the heavy rule above a grand total.
- **Slate Note** (#5f6b7a; #9aa5b4 in dark): secondary text, rule notes, hints, table headings, inactive tabs.

### State
- **Done Green** (#15803d; #4ade80 in dark), with **Done Green Wash** (#dcfce7; #12301f): placed orders, success, a category that "gets the rest", good badges.
- **Heed Amber** (#b45309; #fbbf24 in dark), with **Heed Amber Wash** (#fef3c7; #3a2c0b): warnings that still let you continue, such as amounts that don't add up, and a stock 2 points or more short of its target. A stock over its target stays in plain ink: the app never suggests selling.
- **Stop Red** (#b91c1c; #f87171 in dark), with **Stop Red Wash** (#fee2e2; #3b1414): errors, missing prices or rate, overspent cash, destructive buttons.

### Data series
- **Chart colours** (series-1 to series-6, plus series-other #a3a9b1): one per stock, in fixed order, in the category donuts and weight bars. They were checked for colour-blind separation and have their own dark values. A donut shows at most six slices and folds the rest into "Other".
- **Category colours** (#2563eb, #16a34a, #d97706, #9333ea, #dc2626, #0891b2, #db2777, #65a30d): assigned to categories in order and shown as a small dot beside the category's name everywhere it appears.

**The One Blue Rule.** Order Blue marks only what you act on or carry to the broker: buttons, links, copyable numbers, the current tab, focus. It is never decoration, and there is no second accent.

**The State Means State Rule.** Green, amber and red appear only when they carry meaning (done, heed, stop). A coloured surface with nothing to say is noise.

**The Both Themes Rule.** Every colour has a light and a dark value, and every new screen is checked in both before it ships.

## Typography

**Body Font:** the platform's system sans (system-ui, -apple-system, Segoe UI, Roboto, Helvetica Neue, Arial)
**Label/Mono Font:** the platform's system monospace (ui-monospace, SFMono-Regular, Menlo, Consolas), for ticker symbols only

**Character:** One familiar workhorse sans carries everything, so the app feels like part of the phone. Weight and tabular figures do the work a display face would do elsewhere.

### Hierarchy
- **Figure** (700, 1.6rem, tabular): headline numbers such as category totals and summary figures.
- **Headline** (700, 1.5rem, 1.25): the page title ("Invest", "Portfolio").
- **Title** (700, 1.2rem, 1.25): section and card headings.
- **Total** (700, 1.15rem, tabular): the grand total of a receipt, and the share counts you copy into the broker.
- **Subhead** (700, 1.05rem, 1.25): h3, folded-section titles, the app's name and ticker symbols in an order list.
- **Body** (400, 15px on desktop and 14px on phones, 1.45): all running text and controls. Labels use 500, buttons 600.
- **Note** (400, 0.93rem, 1.45): rule notes, hints under a figure, secondary lines in the receipt. This is the floor for anything a person must read on a phone (about 13px).
- **Label** (600, 0.93rem, sentence case): table column headings, badges and small buttons. The same size as Note, set apart by weight; never uppercase.
- **Ticker** (mono, 600): stock symbols, wherever they appear.

**The Tabular Figures Rule.** Every amount, share count and percentage uses tabular numerals; in a column it is right-aligned, and a column of totals ends on one right edge.

**The Closed Scale Rule.** Sizes come from the roles above (0.93, 1, 1.05, 1.15, 1.2, 1.5 and 1.6rem) and nothing in between. Nothing a person reads on a phone is smaller than the Note size (13px).

**The No-Zoom Rule.** On phones every text field is at least 16px, so iOS Safari never zooms the page when one is tapped.

**The Mono Is For Tickers Rule.** Monospace is used for ticker symbols and nothing else. It is how a symbol reads as a symbol, not a costume for "technical".

## Layout

One column, always. Pages sit in a centred container up to 1100px wide (padding 1.25rem 1rem; 1rem 0.75rem on phones). A task page that is read top to bottom, like Invest, narrows to a 640px column so the eye never travels far. Cards stack with 1rem between them; groups of summary figures use an auto-fit grid (min 220px per item) that collapses to one column on a phone.

The app header is sticky: the name with its ⚖️ mark, then the four tabs (Portfolio, Invest, Categories, Settings), which scroll sideways if the screen is too narrow, never the page.

Spacing steps are 0.25, 0.5, 0.75, 1 and 1.25rem. Groups are tight (0.25 to 0.5rem inside a field or a line), separations generous (0.75 to 1rem between sections), with more space above a heading than below it.

Phones are the main device. Below 640px the root size drops to 14px, cards tighten to 0.8rem padding and secondary table columns hide. Below 400px the order rows tighten their cell padding. No screen may scroll sideways at 390px; 360px is checked too.

**The Answer First Rule.** On a task page, what the person came for comes first; settings and per-item detail fold away below it in collapsed sections with a chevron.

**The Arm's-Length Rule.** Phone text a person must read is at least the Note size, and a phone table never shows more columns than fit at that size. When data doesn't fit, fold it or give it its own page; don't shrink it.

## Elevation & Depth

Nearly flat. Cards lift off the ground with a barely visible two-layer shadow in light mode and no shadow at all in dark, where the surface tone alone separates them. Real depth is kept for things that float above the page: the "Copied" toast and dialogs.

### Shadow Vocabulary
- **Card lift** (`box-shadow: 0 1px 2px rgba(16, 24, 40, 0.06), 0 1px 3px rgba(16, 24, 40, 0.08)`): every card in light mode; `none` in dark.
- **Toast** (`box-shadow: 0 4px 12px rgba(16, 24, 40, 0.18)`): the floating "Copied 13" confirmation.
- **Dialog** (`box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25)`): modal dialogs, over a 50% ink backdrop.

**The Barely-There Lift Rule.** Resting surfaces never cast more than the card lift. If something needs more depth, it is floating, and it should be a toast or a dialog.

## Shapes

Gently rounded and consistent. Three corners cover almost everything: 8px for controls (buttons, fields), 10px for containers (cards, banners, dialogs) and full pills for badges, category chips and the toast. Small inline targets such as copyable numbers and quiet toggles use 6px. Circles are reserved for the category dot and the "placed" check.

Borders are 1px hairlines, except a field's, which is a Field Edge. Rules inside a card carry structure: a solid hairline between rows, a dashed hairline above a subtotal, and a 2px ink rule above a grand total.

**The Three Corners Rule.** Controls 8px, containers 10px, badges pill. A new radius needs a reason.

## Components

### Buttons
Standard and confident; one primary action per view.
- **Shape:** gently rounded (8px), 600 weight, padding 0.5rem 0.95rem; small buttons 0.25rem 0.6rem at the Label size.
- **Primary:** Order Blue fill, white text. The page's main action (such as "I made a purchase") may run full width with 3rem minimum height.
- **Hover / Focus:** hover brightens slightly (brightness 1.07); keyboard focus shows a 2px Order Blue outline offset 2px; disabled drops to 50% opacity.
- **Secondary:** white fill, ink text, hairline border.
- **Danger:** Stop Red fill, white text, for destructive confirmations only.
- **Link button:** Order Blue underlined text with no box, for in-line actions such as "Undo", "Start over", "Back up now". On a blue, green or amber wash it is a step nearer the text colour (`--accent-on-wash`), for contrast.

### Badges and chips
- **Style:** full pill at the Label size (0.93rem, 600); neutral on Quiet Panel with Slate Note text ("edited"), green or amber washes for state.
- **Category chip:** a pill with the category's dot and name, used to show which categories share an order.

### Cards / Containers
- **Corner Style:** 10px.
- **Background:** Paper White on Cool Ground.
- **Shadow Strategy:** card lift in light, none in dark.
- **Border:** 1px Hairline.
- **Internal Padding:** 1rem (0.8rem on phones).
- Never nest a card inside a card; inside a card, use rules and section headings instead.

### Inputs / Fields
- **Style:** Paper White, 1px Field Edge, 8px corners, padding 0.45rem 0.6rem, right-aligned tabular numbers, 16px text on phones. Money fields carry a Quiet Panel affix (₪, $ or %) joined to the field; a price shows its cents ("72.90"). An amount the app works out in a field's place ("gets the rest") is shown the same way, "₪ 2,800", as plain text.
- **Focus:** the whole field takes a 2px Order Blue outline.
- **Error:** Stop Red border with a plain-language message under the field that says how to fix it ("Use digits and a dot for decimals, e.g. 2.5"). Text that can't be read is kept as typed, never silently treated as empty.
- **Hints:** Slate Note under the field.

### Navigation
- **Tabs:** text links with no box; Slate Note at 500 weight, ink on hover; the current tab is Order Blue with a 2px Order Blue underline. They scroll sideways on narrow screens rather than wrapping.

### Banners
- **Style:** full-width blocks with 10px corners, a wash background and a 30–35% border of the same hue: info (Order Blue Wash), warn (Heed Amber Wash), error (Stop Red Wash), success (Done Green Wash). Blockers use role alert; status changes use role status.

### Folded sections
- **Style:** a card whose summary row shows the title, a muted one-line summary of what's inside ("As in Settings", "This round: fractional shares") and a chevron that turns 90° when open (180ms ease-out; none with reduced motion).

### The Receipt (signature)
The Invest page's answer is one card read top to bottom: Money in (the amount, then one line per category with its amount field, its rule in a note and any cash from before), a dashed rule and the To invest subtotal, the orders, the orders total with its shekel cost, and a 2px ink rule above Stays as cash. Every figure ends on one right edge; the main action sits directly below the card.
- **Copyable number:** Order Blue, 700 weight, dashed underline; a 44px target. Tapping copies the bare number, washes it in Order Blue Wash and shows a "Copied 13" toast at the top of the screen, clear of the main action.
- **The orders' head:** the title with how many are placed, one line on what to do with the orders and when their prices are from, and column headings ("Placed", "Shares", "Price", "Cost"). Prices or an exchange rate more than a day old are said in Heed Amber above the orders, with a link to newer ones. Once everything is placed, only "Now record the purchase" is said.
- **Under each order:** whose it is (category dots with their names) and a *Skip* link on the right edge. When part of it was placed before the plan changed, an amber line says how many more to buy, and only that number can be copied.
- **Placed check:** a 44px circle target drawing a 1.75rem ring in Slate Note (3:1 or better, so it reads in sunlight); when pressed, it fills Done Green with a white check and the row takes the Done Green Wash.
- **The way to record:** "I made a purchase" is the page's one main button, right under the receipt. On a phone, where the orders are longer than the screen, it stays at the bottom of the screen until its place is reached.
- **Amount fields** grow with their number, so no digit is ever cut.
- **Choosing the stocks:** a link beside the orders' title (under them once some are placed) opens the one dialog of the receipt: a line per stock, pressed anywhere to tick it, with what it would get on the right, updated as stocks are ticked.
- **Skip:** opens an inline confirmation on Quiet Panel that lists what the other orders change to, never a dialog.
- **The rest:** the quiet toggle sits before a category's amount field, so every amount ends on the receipt's right edge. It names what it does ("Give it the rest") and, pressed, what is so ("Gets the rest ×").
- **Cash from before** is a line of the sum like the others, with its checkbox before it and its amount on the right edge ("+₪250.00", "−₪1,000.00 of ₪3,000.00").

### What can be done (recognise, don't remember)
- **Page actions:** under a page's summary, one labelled button for each thing that can be done there. On a phone they sit two in a row at 44px, with the page's main action across the full width above them.
- **The › mark:** text that opens something when pressed ends with a Slate Note "›": a category's name, a stock's ticker, a category's cash, an owner in the broker view. A dashed underline means only "tap to copy", on the Invest page.
- **Stock line:** the whole line of a stock is pressed, and washes in Order Blue Wash under a pointer. On a phone the price is under the ticker and the target under the weight now ("of 60.0%"), so the columns fit.
- **Action list:** a dialog with one line per action: its name (600), what it does in a Slate Note line under it, and a chevron. Pressing one puts that action's dialog in its place. A destructive action is last, in Stop Red.
- **Where the focus goes:** a control that goes away when it is pressed hands the focus to what took its place (`focusSoon`): the amount, the orders' title, the order's tick, the rate's link. A refresh button stays focused while it works.
- **Closing a dialog:** ×, Escape and the browser's or phone's Back all close it. When something was typed, they ask in its button bar first ("Close without saving what you typed?", Keep editing / Discard), and a press outside does nothing. The button bar stays in sight while a long dialog is scrolled, and says what is missing by name ("Enter the price you paid for BND.") while that field is marked in Stop Red.
- **Notice:** after a change, a Done Green Wash bar at the bottom of the screen says what was done, with an Undo button (then Redo) and ×. It stays until the next change.

**The No Memory Rule.** An action that can only be found by knowing where to press doesn't exist. Give it a labelled button where the person looks for it, and link to a place instead of describing how to get there.

**The Thumb Rule.** Every control a person taps during a round is at least 44px in both directions on a touch screen: small buttons by min-height, link buttons by padding cancelled with a negative margin, folded sections by making the whole header the target (an invisible extension may supply the width when a row is tight).

## Do's and Don'ts

### Do:
- **Do** use Order Blue (#2563eb) only for actions, links, copyable numbers, the current tab and focus.
- **Do** give every amount, share count and percentage tabular numerals, right-aligned, and end each column of totals on one right edge.
- **Do** keep phone text a person must read at the Note size (0.93rem) or larger, and phone fields at 16px.
- **Do** let headings balance their lines and running text avoid a lone last word (text-wrap: balance / pretty).
- **Do** make every tap target in a task flow at least 44px on the phone.
- **Do** check every new screen in light and dark, at 390px and 360px wide.
- **Do** put the answer first and fold settings and per-item detail below it.
- **Do** use standard controls (buttons, fields, checkboxes, tabs, folded sections) the person already knows.

### Don't:
- **Don't** let a screen become spreadsheet-dense: no walls of tiny cells and no more columns on a phone than fit at the Note size. Fold detail away or give it its own page.
- **Don't** use green, amber or red for decoration, or add a second accent colour.
- **Don't** use monospace for anything but ticker symbols.
- **Don't** mark a row with a coloured bar down one side; tint the row or label it.
- **Don't** nest cards inside cards, or give a resting surface more than the card lift.
- **Don't** open a dialog for something that can be confirmed inline.
