/** Stock symbols in a sentence: "VOO", "VOO and BND", "VOO, BND, GLD and 3 more". */
export function TickerList({ tickers, max = 3 }: { tickers: string[]; max?: number }) {
  const shown = tickers.length > max + 1 ? tickers.slice(0, max) : tickers;
  const rest = tickers.length - shown.length;
  return (
    <>
      {shown.map((t, i) => (
        <span key={t}>
          {i > 0 && (i === shown.length - 1 && rest === 0 ? ' and ' : ', ')}
          <span className="ticker">{t}</span>
        </span>
      ))}
      {rest > 0 && ` and ${rest} more`}
    </>
  );
}
