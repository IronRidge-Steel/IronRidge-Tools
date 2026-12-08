// ============================================================================
// TEMPORARY PRICE STUB. DELETE THIS FILE WHEN HERMES'S POST /price IS LIVE.
// Switch CONFIG.PRICE_MODE to 'live' in js/config.js, then delete this file.
//
// These are FAKE, FIXED numbers (12,345.00 etc.) so the quote layout can be demoed.
// Nothing here depends on the spec's size or options: there is no pricing logic.
// Every page shows a red "DEMO PRICING" banner while this stub is active.
// ============================================================================

const FAKE = {
  building: 12345.0,
  door: 1234.0,
  concrete: 1111.0,
  total: 12345.0,
  totalWithSlab: 13456.0,
  deposit: 2098.65,
  scheduling: 5678.0,
  monthly: 123.45,
};

export function stubPrice(payload) {
  const items = [{ label: `DEMO: ${payload.w}' x ${payload.l}' x ${payload.h}' building, ${payload.roof} roof`, amount: FAKE.building }];
  for (const o of payload.openings) items.push({ label: `DEMO: ${o.type} opening, ${o.wall} wall`, amount: FAKE.door });
  if (payload.slab) items.push({ label: 'DEMO: Concrete slab', amount: FAKE.concrete });
  return new Promise((resolve) => setTimeout(() => resolve({
    demo: true,
    total: payload.slab ? FAKE.totalWithSlab : FAKE.total,
    deposit: FAKE.deposit,
    deposit_pct: 17, // fake: the engine sends the real % per manufacturer
    // fake: the engine sends this only when the line has a scheduling payment (CCI $15k+)
    scheduling_payment: payload.slab ? { amount: FAKE.scheduling, label: 'DEMO: due at scheduling' } : undefined,
    line_items: items,
    concrete_option: { sqft: payload.w * (payload.l - 1), price: FAKE.concrete },
    financing: {
      ez_pay: { label: 'EZ Pay rent-to-own', monthly: FAKE.monthly, term_months: 36, note: 'DEMO terms' },
      hfs: { label: 'HFS Financial', monthly: FAKE.monthly, term_months: 120, note: 'DEMO terms' },
    },
    valid_until: '2099-01-01',
    render_urls: [],
  }), 250));
}
