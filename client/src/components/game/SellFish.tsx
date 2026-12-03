// Sell fed fish (moved from the old Inventory page into the Shop, 3 Dec 2026).
// Only FED fish can be sold, at FISH_SALE_PRICE coins each, through POST /api/campaigns/:id/fish/sell.
// The server checks the quantity again and updates fish, coins and the ledger in one transaction.
// After a timeout we check the saved journey before saying a sale failed (it may have gone through).
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FISH_SALE_PRICE, type CampaignDTO } from '@riverbound/shared';
import { useSound } from '../../hooks/SoundContext.tsx';
import { ApiError, newActionKey } from '../../services/apiClient.ts';
import { campApi, campaignApi } from '../../services/gameApi.ts';
import { paths } from '../../routes/paths.ts';
import '../../styles/pages/inventory.css';

type Props = {
  campaign: CampaignDTO;
  setCampaign: (c: CampaignDTO) => void;
  /** Shows a short message (the page's toast). */
  onMessage: (text: string, kind?: 'error') => void;
};

export function SellFish({ campaign: c, setCampaign, onMessage }: Props) {
  const { play } = useSound();
  const inv = c.inventory;
  const fed = inv.fedAvailable;
  const [quantity, setQuantity] = useState(fed);
  const [pending, setPending] = useState(false);
  const actionKey = useRef(newActionKey());

  // Keep the stepper inside 1..fed whenever the stock changes.
  useEffect(() => setQuantity((q) => (fed === 0 ? 0 : q === 0 ? fed : Math.min(Math.max(q, 1), fed))), [fed]);

  const blocked = c.state !== 'at_camp' || c.activeFeedingBatchId !== null || c.activeChallengeId !== null;
  const canSell = fed > 0 && !blocked && !pending;

  const sell = async (amount: number) => {
    if (!canSell || amount < 1 || amount > fed) return;
    setPending(true);
    try {
      const result = await campApi.sell(c.id, amount, actionKey.current);
      actionKey.current = newActionKey();
      setCampaign(result.campaign);
      play('coins');
      onMessage(`Sold ${result.sold} fed fish for ${result.earned} coins.`);
    } catch (error) {
      const uncertain = error instanceof ApiError && (error.code === 'NETWORK' || error.status >= 500);
      if (uncertain) {
        const fresh = await campaignApi.get(c.id).catch(() => null);
        if (fresh && fresh.campaign.totals.fishSold > c.totals.fishSold) {
          actionKey.current = newActionKey();
          setCampaign(fresh.campaign);
          onMessage('Your sale went through.');
          return;
        }
      } else {
        actionKey.current = newActionKey();
      }
      onMessage(error instanceof Error ? error.message : 'The sale did not go through.', 'error');
    } finally {
      setPending(false);
    }
  };

  const setTyped = (text: string) => {
    const n = Number.parseInt(text, 10);
    setQuantity(Number.isNaN(n) ? 1 : Math.min(Math.max(n, 1), fed));
  };

  return (
    <section className="sell sell--compact" aria-labelledby="sell-title">
      <div className="sell__head">
        <h2 id="sell-title" className="sell__title">
          Sell fed fish
        </h2>
        {/* No "Reserved" number (3 Dec 2026): it equals the fish in an open feeding picture and would give it away. */}
        <p className="sell__stock" aria-label={`Unfed ${inv.unfedAvailable}, fed ${fed}`}>
          Unfed <strong>{inv.unfedAvailable}</strong> · Fed <strong>{fed}</strong>
        </p>
      </div>

      {fed === 0 ? (
        <div className="sell__empty">
          <p>Only fed fish can be sold, {FISH_SALE_PRICE} coins each. Catch fish, then feed a batch to prepare them.</p>
          {inv.unfedReserved > 0 && c.activeFeedingBatchId ? (
            <Link to={paths.feedingBatch(c.id, c.activeFeedingBatchId)} className="btn btn-link">
              Resume feeding
            </Link>
          ) : inv.unfedAvailable > 0 ? (
            <Link to={paths.feeding(c.id)} className="btn btn-link">
              Feed your fish
            </Link>
          ) : (
            <Link to={paths.fishing(c.id)} className="btn btn-link">
              Catch fish
            </Link>
          )}
        </div>
      ) : (
        <div className="sell__row">
          <div className="stepper" role="group" aria-labelledby="qty-label">
            <span id="qty-label" className="visually-hidden">
              How many fed fish to sell
            </span>
            <button type="button" className="stepper__btn" onClick={() => setQuantity((q) => Math.max(1, q - 1))} disabled={quantity <= 1 || pending} aria-label="One fewer fish">
              −
            </button>
            <input className="stepper__value" inputMode="numeric" aria-labelledby="qty-label" value={quantity} onChange={(e) => setTyped(e.target.value)} disabled={pending} />
            <button type="button" className="stepper__btn" onClick={() => setQuantity((q) => Math.min(fed, q + 1))} disabled={quantity >= fed || pending} aria-label="One more fish">
              +
            </button>
          </div>
          <p className="sell__formula" aria-live="polite">
            {quantity} × {FISH_SALE_PRICE} = {quantity * FISH_SALE_PRICE} coins
          </p>
          <div className="sell__actions">
            <button type="button" className="btn btn-emerald" onClick={() => void sell(quantity)} disabled={!canSell}>
              Sell {quantity}
            </button>
            <button type="button" className="btn btn-primary" onClick={() => void sell(fed)} disabled={!canSell} aria-busy={pending}>
              {pending ? 'Selling…' : `Sell all ${fed}`}
            </button>
          </div>
        </div>
      )}
      {blocked && fed > 0 && <p className="sell__blocked">Finish your feeding batch before trading.</p>}
    </section>
  );
}
