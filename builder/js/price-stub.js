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
  cert: 1234.0,
  total: 12345.0,
  totalWithSlab: 13456.0,
  deposit: 2098.65,
};

// CCI's real tier labels (per Hermes 2026-12-07) with FAKE price deltas, so the tier picker can be demoed.
const CERT_OPTIONS = [
  { id: 'base', label: '150 MPH wind / 35 PSF snow', wind_mph: 150, snow_psf: 35, included: true, price_delta: 0 },
  { id: 'g40', label: '150 MPH wind / 40 PSF snow (14 ga)', wind_mph: 150, snow_psf: 40, included: false, price_delta: FAKE.cert },
  { id: 'g50', label: '150 MPH wind / 50 PSF snow (12 ga)', wind_mph: 150, snow_psf: 50, included: false, price_delta: null, price_note: 'Priced on official quote' },
];

export function stubPrice(payload) {
  const items = [{ label: `DEMO: ${payload.w}' x ${payload.l}' x ${payload.h}' building, ${payload.roof} roof`, amount: FAKE.building }];
  for (const o of payload.openings) items.push({ label: `DEMO: ${o.type} opening, ${o.wall} wall`, amount: FAKE.door });
  if (payload.slab) items.push({ label: 'DEMO: Concrete slab', amount: FAKE.concrete });

  const messages = [];
  let cert = CERT_OPTIONS.find((c) => c.id === payload.cert);
  if (payload.cert && !cert) messages.push({ level: 'info', text: 'DEMO: that certification isn\'t offered here, so the standard one was used.' });
  if (!cert) cert = CERT_OPTIONS[0];
  if (!cert.included) items.push({ label: `DEMO: Certification upgrade, ${cert.label}`, amount: cert.price_delta });

  return new Promise((resolve) => setTimeout(() => resolve({
    demo: true,
    mfr: payload.mfr || 'cci',
    total: payload.slab ? FAKE.totalWithSlab : FAKE.total,
    deposit: FAKE.deposit,
    deposit_pct: 17, // fake: the engine sends the real % per manufacturer
    line_items: items,
    concrete_option: { sqft: payload.w * (payload.l - 1), price: FAKE.concrete },
    cert_options: CERT_OPTIONS,
    cert_selected: cert.id,
    messages,
    // No monthly numbers: EZ Pay needs rate tables, and HFS is estimated by the page's calculator.
    financing: {
      ez_pay: { label: 'EZ Pay rent-to-own' },
      hfs: { label: 'HFS Financial' },
    },
    valid_until: '2099-01-01',
    render_urls: [],
  }), 250));
}
