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
};
