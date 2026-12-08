// Financing calculator for the quote page.
//
// This is the one place the page does money math, and it's deliberate (Hermes + Shane, 2026-12-07):
// it's the customer's own what-if loan estimate at a lender's published "as low as" rates, not building
// pricing. The building total and deposit still come only from /price. Rates live in config.js.
// If /price returns financing.hfs.estimates [{term_years, apr_pct, monthly}], those are shown instead
// and nothing is computed here.
import { CONFIG } from './config.js';
import { money } from './price.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const whole = (v) => (typeof v === 'number' && Number.isFinite(v)
  ? v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }) : '—');

// Standard amortized monthly payment.
export function monthlyPayment(principal, aprPct, years) {
  const n = years * 12;
  const r = aprPct / 1200;
  if (principal <= 0 || n <= 0) return 0;
  if (r === 0) return principal / n;
  return (principal * r) / (1 - Math.pow(1 + r, -n));
}

// Tag the cheapest monthly and the lowest rate (which one wins depends on the loan amount and rates).
function tagChips(chips) {
  const ok = chips.filter((c) => typeof c.monthly === 'number');
  if (!ok.length) return chips;
  const lowPay = ok.reduce((a, b) => (b.monthly < a.monthly ? b : a));
  const lowRate = ok.reduce((a, b) => (b.apr_pct < a.apr_pct ? b : a));
  return chips.map((c) => ({ ...c, tag: c === lowPay ? 'Lowest payment' : c === lowRate ? 'Lowest rate' : '' }));
}

function chipsHtml(chips) {
  return tagChips(chips).map((c) => `<div class="fin-chip">
      ${c.tag ? `<em>${c.tag}</em>` : '<em>&nbsp;</em>'}
      <b>${typeof c.monthly === 'number' ? `${whole(c.monthly)}/mo` : '—'}</b>
      <small>${c.term_years} yr · as low as ${+Number(c.apr_pct).toFixed(2)}% APR</small>
    </div>`).join('');
}

// Renders into `el`. `r` is the /price response (total, deposit, financing).
export function renderFinance(el, r) {
  const F = CONFIG.FINANCE;
  const hfs = F.HFS;
  const engineEst = Array.isArray(r?.financing?.hfs?.estimates)
    ? r.financing.hfs.estimates.filter((e) => e && typeof e.monthly === 'number' && e.term_years) : [];
  const total = typeof r?.total === 'number' ? r.total : null;
  const ez = r?.financing?.ez_pay || {};
  // EZ Pay: show a monthly only if the engine sends one (rate tables), never invent it.
  const ezHtml = `<div class="card fin-ez">
      <small>${esc(ez.label || F.EZPAY.label)}</small>
      ${typeof ez.monthly === 'number' ? `<b>${money(ez.monthly)}/mo</b>` : ''}
      <small>${esc(ez.note || (typeof ez.monthly === 'number' ? 'No credit check.' : F.EZPAY.note))}</small>
    </div>`;
  const legal = `<p class="fin-legal">Estimates only, not an offer of credit. "As low as" rates from ${esc(hfs.label)}; your rate depends on credit.
      Checking your rate won't affect your credit score. Financing up to ${hfs.max_finance_pct}% of the purchase price (covers building + concrete).</p>`;
  const cta = `<a class="btn btn-red fin-cta" href="${esc(hfs.prequal_url)}" target="_blank" rel="noopener">Check my rate with HFS</a>`;

  if (engineEst.length) {
    el.innerHTML = `<div class="fin-calc"><div class="fin-head">${esc(hfs.label)}</div>
        <div class="fin-chips">${chipsHtml(engineEst)}</div>${cta}${legal}</div>${ezHtml}`;
    return;
  }
  if (total == null) { el.innerHTML = ezHtml; return; }

  // Sliders: price (defaults to the quote total) and down payment (defaults to the engine's deposit).
  const priceMax = Math.max(hfs.loan_min, Math.min(hfs.loan_max, Math.round(total * 1.5 / 500) * 500));
  let price = Math.min(Math.round(total), priceMax);
  let down = typeof r.deposit === 'number' ? Math.round(r.deposit) : 0;

  el.innerHTML = `<div class="fin-calc">
      <div class="fin-head">${esc(hfs.label)} payment estimate</div>
      <label class="fin-row"><span>Purchase price <output id="fin-price-o"></output></span>
        <input type="range" id="fin-price" min="${hfs.loan_min}" max="${priceMax}" step="100" value="${price}"></label>
      <label class="fin-row"><span>Down payment <output id="fin-down-o"></output></span>
        <input type="range" id="fin-down" min="0" max="${price}" step="100" value="${down}"></label>
      <div class="fin-amt">Amount financed: <b id="fin-loan"></b></div>
      <div class="fin-chips" id="fin-chips"></div>
      ${cta}${legal}
    </div>${ezHtml}`;

  const $ = (id) => el.querySelector('#' + id);
  const update = () => {
    price = +$('fin-price').value;
    $('fin-down').max = String(price);
    down = Math.min(+$('fin-down').value, price);
    const loan = Math.min(hfs.loan_max, price - down);
    $('fin-price-o').textContent = whole(price);
    $('fin-down-o').textContent = whole(down);
    $('fin-loan').textContent = whole(loan);
    if (loan < hfs.loan_min) {
      $('fin-chips').innerHTML = `<div class="fin-note">Financing starts at ${whole(hfs.loan_min)}.</div>`;
      return;
    }
    $('fin-chips').innerHTML = chipsHtml(hfs.rates.map((t) => ({
      term_years: t.term_years, apr_pct: t.apr_pct, monthly: monthlyPayment(loan, t.apr_pct, t.term_years),
    })));
  };
  $('fin-price').addEventListener('input', update);
  $('fin-down').addEventListener('input', update);
  update();
}
