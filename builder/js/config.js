// Runtime configuration for the IronRidge 3D builder + quote page.
// This file holds switches only. It never holds prices.

export const CONFIG = {
  // 'stub' = TEMPORARY demo pricing from js/price-stub.js (fake fixture, shows a DEMO banner).
  // 'live' = POST to PRICE_ENDPOINT (Hermes's engine). Flip to 'live' and delete
  //          js/price-stub.js as soon as the engine ships.
  PRICE_MODE: 'stub',
  PRICE_ENDPOINT: '', // e.g. 'https://<engine-host>/price'

  // Accept button. Empty = intent is not sent anywhere yet (the page says so).
  // Hermes will supply the GHL webhook URL.
  ACCEPT_WEBHOOK: '',

  // Certification text shown per region (brief: NC 150 MPH / 35 PSF, PA 40-50 PSF).
  // Shane/Hermes: confirm the PA wind rating.
  CERT: {
    NC: 'Certified: 150 MPH wind / 35 PSF snow load',
    PA: 'Certified: 40–50 PSF snow load',
  },

  // Debounce for re-pricing while the customer drags sliders (ms).
  PRICE_DEBOUNCE_MS: 500,

  // Financing calculator on the quote page (js/finance.js). Hermes refreshes these when HFS changes its
  // partner page; nothing here is a price, they're a lender's published "as low as" rates.
  // If /price ever returns financing.hfs.estimates [{term_years, apr_pct, monthly}], those win and the page
  // does no math.
  FINANCE: {
    HFS: {
      label: 'HFS Financial',
      rates: [ // "as low as" teaser rates from our HFS partner page
        { term_years: 30, apr_pct: 9.62 },
        { term_years: 20, apr_pct: 7.99 },
        { term_years: 10, apr_pct: 7.49 },
      ],
      rates_checked: '2026-12-07',
      loan_min: 3000,
      loan_max: 450000,
      max_finance_pct: 120, // "up to 120% financing" covers building + concrete
      prequal_url: 'https://apply.hfsfinancial.net/prequalification?contractor_name=IronRidge%20Steel%20Structures%20-%20Charlotte%2C%20NC&promo_code=6aa8b94f27b27f712fc506f6',
    },
    EZPAY: {
      label: 'EZ Pay rent-to-own',
      note: 'No credit check. Payment options available. Your rep will confirm the monthly amount.',
    },
  },

  // Quote capture gate (round 3, Shane's call; leave OFF until he decides).
  // OFF: the quote page opens for anyone with the link (today's behavior).
  // ON: the builder's live estimate stays open, but the quote page asks for name + email (cell optional),
  //     sends them to LEAD_WEBHOOK, then shows the price. Links Sam sends skip the form when they carry
  //     GATE_SKIP_PARAM (placeholder: an unsigned contact id; replace with a signed token before turning on).
  QUOTE_GATE: false,
  LEAD_WEBHOOK: '',
  GATE_SKIP_PARAM: 'cid',
};
