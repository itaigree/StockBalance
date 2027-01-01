# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The owner, and a few family members who may use it on their own devices. Each person has one
broker account holding US stocks and ETFs, and puts shekels into it from time to time. Each
person's data stays in their own browser, so every user keeps a separate copy.

The main way it is used is on a phone: the hosted copy (GitHub Pages) saved to the home screen, open
next to the broker app while the orders are placed. A computer (`npm start`) is the second way, and
the easier one for setup work such as importing holdings or editing categories.

Family members did not build the app, so it has to make sense to someone who didn't write it.

## Product Purpose

Each time there is money to invest, StockBalance answers one question: what exactly should I buy
so that each part of my money stays at the weights I chose? The user splits one broker account into
categories (e.g. Pension, Kids, Investments), each with target weights for its stocks. The app
splits the new money between categories by the user's own rules, works out the buys that bring each
category closest to its targets, and merges them into one order per stock. After buying, the user
records what was actually bought, and every category's holdings and leftover cash stay correct for
next time.

It works when the user can copy the orders straight into the broker app, place as few orders as
possible, and later trust that every page agrees with what was really bought.

## Positioning

Categories are labels kept in the app, not separate accounts: the same stock can belong to several
categories, and a category can own part of a share. All categories' buys are merged into one order
per stock for a single broker account. The owner's broker converts shekels to dollars
automatically, so the app shows what the orders cost in shekels as information, not as a step.
There is no account and no server: everything stays in the browser, and only ticker symbols go to
the price services. The hosted copy also counts visits anonymously (Cloudflare Web Analytics).

## Operating Context

- Investing happens in rounds (the browser tests follow a monthly routine): enter the shekels
  available, adjust the split between categories for this round if needed, read the orders, place
  them in the broker app, then press "I made a purchase" and record what was really bought (shares,
  price, exchange rate).
- Prices and the USD/ILS rate come from Yahoo Finance through the local dev server on a computer.
  On the hosted phone copy they come from Finnhub (free key), the user's own Cloudflare price
  forwarder (`worker/yahoo-proxy.js`), or prices typed by hand.
- Moving data between devices or people means a backup file: Download backup / Save or send… (the
  share sheet on a phone) on one, Restore from backup on the other. The app reminds the user to
  back up.
- Existing holdings can be imported from a Yahoo Finance portfolio export (CSV).

## Capabilities and Constraints

- Pages: Portfolio (all categories, the broker view), All purchases and sales (the history, with undo, opened from
  Portfolio), Invest, Categories, each category's own page (now vs target as donuts and a table, plus its purchases,
  with undo), Settings.
- Nothing has to be remembered: what can be done is a labelled button where the person looks for it. Pressing a stock
  opens everything that can be done with it; a category's More… opens the same list on its own page and on the
  Categories page.
- Every change to shares, cash or categories, and a price typed over another, is said in a notice with Undo, until the
  next change. Purchases and sales
  can also be undone later, from the history or the category's page.
- Terms the app uses: category, target, stock group (several stocks sharing one target, split
  equally or by share), contribution rule (fixed amount, percent, the rest, none), carried-over cash,
  Fewest orders, whole shares, minimum order, max different stocks,
  Choose which stocks to buy, I made a purchase (the Invest page's plan), I bought shares (without the plan), I sold
  shares, Move shares or cash, History and undo, wash sale, All purchases and sales.
- Buy only: the app never suggests selling. A sale the user decided on is recorded (I sold shares), and
  its money goes to the category's cash. Correcting a number of shares never moves cash. The app
  applies the user's own targets and rules; it does not pick stocks or give financial advice.
- Wash sales are a warning, never a block: a stock sold in the last 30 days is left out of the suggested
  orders until the user asks for it, and can always be bought or sold.
- Money is exact: split amounts are rounded to 0.01 ₪ so they add up to the total, and every page
  must agree with what was bought, also after a reload.
- Prices are in USD; money in is in ILS (₪). A stock that is added is checked by getting its price,
  with a suggestion when it looks mistyped (AAPL for APPL).
- Language is English (left to right, en-US number format) with shekel amounts. This is deliberate.
- Static site with no backend: React, TypeScript and Vite, built and published to GitHub Pages on
  every push to `main`. Data lives in the browser's storage.
- No screen may scroll sideways on a 390px-wide phone (checked by the browser tests).
- The calculation is documented in `docs/CALCULATION.md`.

## Brand Commitments

- Name: StockBalance. The ⚖️ emoji is the current icon and mark (favicon and header); no other logo
  exists.
- Voice, as the current copy reads: plain, short, second-person sentences in everyday words ("Enter
  the money you have, and see exactly what to buy to keep every category balanced."). Explains what
  will happen rather than using finance terms.

## Evidence on Hand

- Sample data (`src/data/sample.ts`): three categories (Pension, Kids, Investments) with overlapping
  stocks, demo prices and an exchange rate, so every screen can be tried.
- The README and `docs/CALCULATION.md` explain the features and the calculation.
- There are no testimonials, user numbers, screenshots or performance figures. Do not invent any,
  and do not claim returns or anything that sounds like investment advice.

## Product Principles

1. Built for the moment of buying, on a phone. The orders must be readable and copyable one at a
   time beside the broker app.
2. Numbers that add up. Amounts, shares and cash must match across every page; one disagreement
   costs the user's trust in all of them.
3. As few orders as possible. Merging the categories into one order per stock is why the app exists.
4. The user's rules, not advice. The app calculates from the targets the user set, never suggests selling, and
   never recommends a stock.
5. Private by design, so backups are the user's job. Nothing about the portfolio leaves the browser
   except ticker symbols, which is why the app keeps reminding people to back up.
