// Price client. The page never prices: it asks the engine (POST /price) and renders the answer.
// Contract (assumed, confirm with Hermes):
//   request:  spec payload (see specToPricePayload), optional dry_run: true
//   response: { total, deposit, deposit_pct, balance_due, line_items: [{label, amount}],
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

// Certification tiers, only when the engine sends them (otherwise the page keeps the static region chip).
// Returns { options, selected } or null.
export function certInfo(r) {
  const options = Array.isArray(r?.cert_options)
    ? r.cert_options.filter((c) => c && typeof c.id === 'string' && typeof c.label === 'string') : [];
  if (!options.length) return null;
  const selected = options.find((c) => c.id === r.cert_selected) || options.find((c) => c.included) || options[0];
  return { options, selected };
}

// What a tier costs on top, as the engine said it: "Included", "+$812.00", or its price note.
export function certPriceText(c) {
  if (c.included) return 'Included';
  if (typeof c.price_delta === 'number') return c.price_delta === 0 ? 'No extra cost' : `+${money(c.price_delta)}`;
  return c.price_note || 'Priced on official quote';
}

// Engine messages ({level, text}) for the notes list, sanitized to the levels the page styles.
export function engineNotes(r) {
  if (!Array.isArray(r?.messages)) return [];
  return r.messages
    .filter((m) => m && typeof m.text === 'string')
    .map((m) => ({ level: ['info', 'warn', 'error'].includes(m.level) ? m.level : 'info', text: m.text }));
}

export function money(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '—';
  return v.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}
