import { useState } from 'react';
import { valueCategory } from '../engine';
import { priceMap, useApp } from '../state/AppState';
import { fmtAgo, fmtOrderShares, fmtPercent, fmtUsd } from '../lib/format';
import { ActionList, type ActionItem } from './ActionList';
import { BuyModal } from './BuyModal';
import { EditCategory } from './EditCategory';
import { Modal } from './Modal';
import { MoveModal } from './MoveModal';
import { PriceEditModal } from './PriceEditModal';
import { SellModal } from './SellModal';
import { SharesModal } from './SharesModal';

type Action = 'buy' | 'sell' | 'move' | 'shares' | 'price' | 'target';

/** A category's stock, opened from its line in the table: how it stands, and everything that can be done with it. */
export function StockModal({ categoryId, ticker, onClose }: { categoryId: string; ticker: string; onClose: () => void }) {
  const { data } = useApp();
  const [action, setAction] = useState<Action | null>(null);
  const category = data.categories.find((c) => c.id === categoryId);
  if (!category) return null;

  if (action === 'buy') return <BuyModal categoryId={categoryId} ticker={ticker} onClose={onClose} />;
  if (action === 'sell') return <SellModal categoryId={categoryId} ticker={ticker} onClose={onClose} />;
  if (action === 'move') return <MoveModal fromId={categoryId} ticker={ticker} onClose={onClose} />;
  if (action === 'shares') return <SharesModal categoryId={categoryId} ticker={ticker} onClose={onClose} />;
  if (action === 'price') return <PriceEditModal ticker={ticker} onClose={onClose} />;
  if (action === 'target') return <EditCategory category={category} onClose={onClose} />;

  const valuation = valueCategory(category, priceMap(data.prices));
  const p = valuation.positions.find((x) => x.ticker === ticker);
  const have = category.holdings[ticker] ?? 0;
  const target = p?.targetPercent ?? 0;
  const quote = data.prices[ticker];
  /** Known only when every stock the category owns has a price. */
  const weight = valuation.positions.every((x) => x.shares === 0 || x.valueUsd !== null) ? (p?.weightPercent ?? null) : null;
  const items: ActionItem[] = [
    { label: 'I bought shares', hint: `Add them to ${category.name}, with what they cost`, onClick: () => setAction('buy') },
    ...(have > 0
      ? [{ label: 'I sold shares', hint: `The money goes to ${category.name}'s cash`, onClick: () => setAction('sell') }]
      : []),
    ...(have > 0 && data.categories.length > 1
      ? [{ label: 'Move to another category', hint: 'Nothing is bought or sold', onClick: () => setAction('move') }]
      : []),
    {
      label: 'Correct the number of shares',
      hint: `If ${fmtOrderShares(have)} isn't what you own: only the number changes`,
      onClick: () => setAction('shares'),
    },
    {
      label: 'Change the price',
      hint: quote ? `${fmtUsd(quote.priceUsd)}, ${quote.source === 'manual' ? 'typed by you' : 'updated'} ${fmtAgo(quote.asOf)}` : 'No price yet',
      onClick: () => setAction('price'),
    },
    {
      label: target > 0 ? 'Change the target' : 'Set a target',
      hint: target > 0 ? `${fmtPercent(target)} of ${category.name} now` : `So that ${category.name} buys more of it`,
      onClick: () => setAction('target'),
    },
  ];

  return (
    <Modal title={`${ticker} in ${category.name}`} onClose={onClose}>
      <p className="muted">
        {fmtOrderShares(have)} share{have === 1 ? '' : 's'}
        {p?.valueUsd != null && have > 0 && `, worth ${fmtUsd(p.valueUsd)}`}.
        {weight !== null &&
          valuation.investedUsd > 0 &&
          ` That's ${fmtPercent(weight)} of ${category.name}${target > 0 ? `; the target is ${fmtPercent(target)}` : ''}.`}
        {target === 0 && ` It has no target, so it is kept, but the app never buys more of it.`}
      </p>
      <ActionList items={items} />
    </Modal>
  );
}
