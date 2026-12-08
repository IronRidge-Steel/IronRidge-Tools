// Price client. The page never prices: it asks the engine (POST /price) and renders the answer.
// Contract (assumed, confirm with Hermes):
//   request:  spec payload (see specToPricePayload), optional dry_run: true
//   response: { total, deposit, deposit_pct?, scheduling_payment?, balance_due, line_items: [{label, amount}],
//               concrete_option: {sqft, price}, financing: {...}, valid_until, render_urls: [...] }
import { CONFIG } from './config.js';
import { specToPricePayload } from './spec.js';

export const isStub = () => CONFIG.PRICE_MODE !== 'live';

export async function getPrice(spec, { signal } = {}) {
  // Price only what's actually built: openings left off (no room, too tall, open wall) aren't sent.
  const built = { ...spec, ops: spec.ops.filter((o) => o._ok !== false) };
  const payload = specToPricePayload(built);
  if (isStub()) {
    // TEMPORARY: demo fixture until the engine ships. Loaded lazily so it can be deleted cleanly.
    const { stubPrice } = await import('./price-stub.js');
    return stubPrice(payload);
  }
  if (!CONFIG.PRICE_ENDPOINT) throw new Error('PRICE_ENDPOINT is not set');
  const res = await fetch(CONFIG.PRICE_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
  if (!res.ok) throw new Error(`Pricing failed (${res.status})`);
  return res.json();
}

export function money(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  return v.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}
