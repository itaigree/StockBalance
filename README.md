# StockBalance

A personal app to keep track of your stocks by category, and to calculate **what to buy** each time
you invest so that every category stays balanced the way you want.

- **Categories** (e.g. Pension, Kids, Investments): each has target weights for its stocks
  (e.g. VOO 60%, VXUS 25%, BND 15%) and tracks how many shares it owns. A stock you add is checked
  by getting its price; if none is found, the app says so and suggests what you may have meant
  (e.g. AAPL for APPL).
- **One broker account.** Categories are labels you keep in the app. The same stock can belong
  to several categories, and a category can own part of a share.
- **Invest.** Enter how much money (₪) you have. The app splits it between categories using your
  rules (fixed amounts, percentages, "whatever is left"), and you can change the split for this
  purchase. Then it calculates the buys that bring each category closest to its targets, and
  **merges them into one order per stock**, so you place as few orders as possible. It also tells
  you how many shekels to convert to dollars. Choose *Fewest orders* (Settings → Purchase
  defaults, or Options on the Invest page) to fill the stock furthest below its target first, then
  the next, instead of spreading the money over every stock below target. Or press *Choose which
  stocks to buy* under the orders and tick them yourself: all the money of each category is then
  divided between its ticked stocks.
- **Record.** After you buy, press *I made a purchase* and record what was actually bought. The
  shares go to the right categories, and any leftover money stays with its category for next time.
  The purchase shows on each category's page and under *History and undo* on the Portfolio page. It
  can be undone in both. Bought something without the plan? Press *I bought shares* on the Portfolio
  page and write down what you bought.
- **Sell.** If you sold shares in the broker app, press *I sold shares*: they leave the category, and
  the money goes to its cash for the next purchase.
- **Move.** *Move shares or cash* moves them from one category to another. Nothing is bought or sold.
- **Everything about a stock is one press away.** Press a stock, on the Portfolio page or its
  category's page, to see what you can do with it: buy, sell, move, correct the number of shares,
  change its price or its target, or stop buying it and keep the shares. Press a category's cash to correct it. Its *More…* button has the
  rest: merge, split and delete.
- **Every change can be undone.** After each one the app says what it did, with *Undo* beside it.
- **Wash sales.** A stock you sold is left out of your purchases for 30 days, unless you ask for it, and
  the app warns when you record a sale within 30 days of buying the same stock. This is a US tax rule, and
  it matters only for shares sold at a loss. The app doesn't know what your shares cost, so it warns about
  every sale, and it sees only the same ticker and what is recorded in it.
- **Category pages.** Each category has its own page: what it holds compared with its targets (in
  pie charts and a table) and every purchase made for it.
- **Private.** Everything is stored only in your browser and is never uploaded. Only ticker symbols are
  sent to the price services, and the hosted copy counts visits anonymously (see
  [Visit count](#visit-count)). The app reminds you to make a backup. On a phone, *Back up now*
  opens the share sheet, so you can keep the file in Drive, iCloud or an email to yourself.

The app only suggests purchases. It never suggests selling; it records the sales you decided on.

## Running it

You need [Node.js](https://nodejs.org) 22.12 or newer (the current LTS version is fine).

```bash
npm install
npm start          # opens http://localhost:5173
```

Run it with `npm start` and stock prices and the USD/ILS rate are fetched from Yahoo Finance
automatically, with no key needed. The local server forwards these requests because Yahoo blocks
them from a browser page.

### Price sources (Settings → Prices)

| Source | Needs | Works when |
| --- | --- | --- |
| Automatic (default) | – | Tries Yahoo first, then Finnhub if you set a key |
| Yahoo Finance | – | The app runs on your computer with `npm start` / `npm run preview` |
| Finnhub | Free API key from [finnhub.io](https://finnhub.io/register) | Always, including a hosted copy |
| Manual | – | You type the prices yourself |

The USD/ILS rate comes from Yahoo, then Frankfurter (ECB rates), then open.er-api.com. You can
always type any price or the rate yourself.

### Using it on your phone (GitHub Pages)

Every push to `main` builds the app and publishes it to
`https://itaigree.github.io/StockBalance/` (see `.github/workflows/deploy.yml`). One-time setup:
in the repository's **Settings → Pages**, set **Source** to **GitHub Actions**. Free GitHub Pages
needs a public repository.

On the phone, open the address and use **Add to Home Screen**. On the hosted copy the Yahoo
forwarding doesn't exist, so get a free key at [finnhub.io](https://finnhub.io/register) and paste
it when the app asks for it, after your first category, or in **Settings → Prices** (or type prices
yourself).

Each browser keeps its own data: the phone and the computer don't share it. To move data, use
**Settings → Download backup** (or **Save or send…** on a phone) on one and **Restore from backup**
on the other.

### Prices for every exchange (free price forwarder)

On the hosted copy, Finnhub's free key only covers US stocks. To get prices for any stock Yahoo
Finance knows, including London-listed ones like `MXWO.L`, set up your own free price forwarder.
It's a tiny Cloudflare Worker that fetches prices from Yahoo for the app
([`worker/yahoo-proxy.js`](worker/yahoo-proxy.js)). It only forwards price requests, and Yahoo
searches used to suggest the right ticker when one is mistyped; nothing else. (If you set one up
before suggestions were added, replace its code with the current file to get them.)

1. Create a free account at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up).
2. Go to **Workers & Pages → Create → Create Worker** (start from "Hello World"), name it e.g.
   `stockbalance-prices`, and click **Deploy**.
3. Click **Edit code**, replace everything with the contents of `worker/yahoo-proxy.js`, and click
   **Deploy** again.
4. Copy the Worker's address (like `https://stockbalance-prices.yourname.workers.dev`).
5. In the app: **Settings → Prices → Price forwarder address**, paste it, press **Test**, and choose
   **Automatic** or **Yahoo Finance** as the price source.

The free plan allows 100,000 requests a day; refreshing prices uses one per stock.

### Buy me a coffee

The *Buy me a coffee!* button at the end of Settings opens a payment to the owner in bit (an Israeli app). bit opens its
link only on a phone, so on a computer the button shows a QR code to scan. The link is `COFFEE_URL` in `src/lib/coffee.ts` and the
code is `COFFEE_QR` below it: change them together. While the link is empty the button isn't shown.

### Visit count

The hosted copy counts visits with
[Cloudflare Web Analytics](https://www.cloudflare.com/web-analytics/): free, no cookies, nothing
stored on the device. It uses the Cloudflare site registered for `itaigree.github.io`, which all the
apps on that address share; Cloudflare tells them apart by path (`/StockBalance/`). Each visit sends
the page address, the referrer, the browser and device and the load timings. Nothing about the
portfolio is sent.

The token is at the bottom of `index.html` (it isn't a secret). To turn the count off, set it to
`''`. Running the app on your computer isn't counted, and neither are browsers run by a program
(`navigator.webdriver`), like the ones that check the app during development.

To leave out your own phone or computer, open
[this link](https://itaigree.github.io/Animalstoothbrush/?count=off) on it once. The mark it saves in
the browser (`noVisitCount`) covers all the apps on `itaigree.github.io`; the same link with
`count=on` removes it.

## How the calculation works

See [docs/CALCULATION.md](docs/CALCULATION.md) for the details. In short:

1. Each category gets its budget (₪ → $ at the current rate, minus the conversion fee if you set
   one).
2. Inside each category, the money goes to the stocks that are furthest below their target, in
   proportion to their targets, until they are all equally close to target. Stocks above their
   target get nothing.
3. All categories' buys of the same stock are added together into one order. Optional limits help
   you place fewer orders:
   - **minimum order**: skip stocks that would get less than $X this time.
   - **max different stocks**: buy at most N stocks this time.

   The money that doesn't fit these limits goes to the category's other stocks, or stays as cash
   for next time.
4. If your broker only sells whole shares, each order is rounded down to whole shares. Leftovers
   then buy extra shares only when that brings a category closer to its targets.

## Development

```bash
npm run dev         # dev server
npm test            # unit tests (Vitest)
npm run e2e         # end-to-end tests (Playwright; run `npx playwright install chromium` once first)
npm run check       # typecheck + unit tests + production build
```

The code is organised like this:

- `src/types.ts`: the data model
- `src/engine/`: the calculation (split, plan, ledger), pure and fully tested
- `src/data/`: storage, backup, price and exchange-rate fetching, sample data
- `src/state/`: app state, persistence and market-data refresh
- `src/pages/`, `src/components/`: the user interface
