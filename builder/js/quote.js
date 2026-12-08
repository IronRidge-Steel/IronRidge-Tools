// Quote page: same URL params as the builder, formal layout, no builder controls.
// Every dollar figure on this page comes from the engine's /price response.
import { CONFIG } from './config.js';
import { COLORS, ROOFS, WALLS, WALL_STATES, parseSpec, specToQuery, openingLabel, specToPricePayload } from './spec.js';
import { applyConstraints, wallName } from './constraints.js';
import { getPrice, money, isStub, certInfo, engineNotes } from './price.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const raw = parseSpec(location.search);
const { spec, notes } = applyConstraints(raw);
const query = specToQuery(raw);
if (isStub()) $('demo').hidden = false;

$('q-title').textContent = `${spec.w}' x ${spec.l}' x ${spec.h}' ${ROOFS[spec.roof]} Roof Building`;
const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

// ---------- spec summary ----------
const colorName = (k) => (k ? COLORS[k].name : 'None');
const rows = [
  ['Size (W x L x H)', `${spec.w}' x ${spec.l}' x ${spec.h}'`],
  ['Roof style', ROOFS[spec.roof]],
  ['Frame', `${spec.ga} gauge`],
  ['Frame length', `${spec._frameL}' (roof ${spec.l}')`],
  ...Object.entries(WALLS).map(([k, v]) => [v, WALL_STATES[spec.walls[k]]]),
  ['Roof color', colorName(spec.rc)],
  ['Wall color', colorName(spec.wc)],
  ['Trim color', colorName(spec.tc)],
  ['Wainscot', colorName(spec.wn)],
  ['Region', spec.region],
  ['Concrete slab', spec.slab ? `Yes, ${spec.w}' x ${spec._frameL}'` : 'No'],
];
if (spec.zip) rows.push(['Install ZIP', spec.zip]);
for (const o of spec.ops.filter((x) => x._ok)) rows.push([openingLabel(o), wallName(o.wall)]);

// Spec grid + notes; re-drawn once the price arrives, to add the certification tier and engine messages.
function renderSpec(r = null) {
  const c = r ? certInfo(r) : null;
  const all = c ? [...rows, ['Certification', c.selected.label]] : rows;
  $('q-spec').innerHTML = all.map(([a, b]) => `<div><span>${esc(a)}</span><span>${esc(b)}</span></div>`).join('');
  // Errors show too, so a door that was left off (no room, too tall) is never silently missing.
  $('q-notes').innerHTML = notes.concat(r ? engineNotes(r) : [])
    .map((n) => `<li class="${n.level}">${esc(n.text)}</li>`).join('');
  $('q-meta').innerHTML = `Prepared ${today}<br>${esc(c ? `Certified: ${c.selected.label}` : (CONFIG.CERT[spec.region] || ''))}`;
}
renderSpec();

// ---------- renders ----------
// Prefer the engine's server-side renders; fall back to a still frame from the 3D model.
async function showFallbackRender() {
  const box = $('q-render');
  try {
    const { createViewer } = await import('./scene.js');
    const v = createViewer(box, { interactive: false, preserveDrawingBuffer: true });
    v.update(spec);
  } catch (e) {
    box.innerHTML = '';
    console.error(e);
  }
}

function showRenders(urls) {
  const [first, ...rest] = urls;
  $('q-render').innerHTML = `<img src="${esc(first)}" alt="Your building">`;
  $('q-renders-extra').innerHTML = rest.map((u) => `<img src="${esc(u)}" alt="Your building, another view" loading="lazy">`).join('');
}

// ---------- price ----------
function renderPrice(r) {
  const lines = (r.line_items || []).map((li) =>
    `<tr><td>${esc(li.label)}</td><td class="amt">${money(li.amount)}</td></tr>`).join('');
  const concrete = !spec.slab && r.concrete_option && typeof r.concrete_option.price === 'number'
    ? `<tr class="optional"><td>Optional: concrete slab, ${spec.w}' x ${spec._frameL}' (${(r.concrete_option.sqft ?? spec._slabSqft).toLocaleString()} sq ft) — not included</td><td class="amt">${money(r.concrete_option.price)}</td></tr>`
    : '';
  // Payment schedule is deposit now, balance at install. Any mid-order payment (e.g. at scheduling)
  // is for the rep to cover when the order is placed, so the quote doesn't show one (Shane, 2026-12-07).
  // Balance is the engine's number when it sends one; otherwise total minus deposit (display only).
  const balance = typeof r.balance_due === 'number' ? r.balance_due
    : (typeof r.total === 'number' && typeof r.deposit === 'number'
      ? Math.round((r.total - r.deposit) * 100) / 100 : null);
  // The deposit % differs by manufacturer (CCI 17%, others vary), so the label shows the % the engine sent.
  const depositLabel = typeof r.deposit_pct === 'number'
    ? `Deposit due at order (${+r.deposit_pct.toFixed(2)}%)` : 'Deposit due at order';

  const fin = Object.values(r.financing || {}).map((f) => `<div class="card">
      <small>${esc(f.label || 'Financing')}</small>
      ${typeof f.monthly === 'number' ? `<b>${money(f.monthly)}/mo</b>` : ''}
      <small>${f.term_months ? `${f.term_months} months` : ''}${f.note ? ` · ${esc(f.note)}` : ''}</small>
    </div>`).join('');

  const addSlab = !spec.slab ? `<a class="btn" href="quote.html?${specToQuery({ ...raw, slab: true })}">Add concrete slab</a>` : '';

  $('q-price').innerHTML = `
    <table class="lines">${lines}${concrete}
      <tr class="total"><td>Total</td><td class="amt">${money(r.total)}</td></tr>
    </table>
    ${r.valid_until ? `<div class="swatch-name">Price valid until ${esc(r.valid_until)}. Tax added at order.</div>` : ''}
    <h3>Payment schedule</h3>
    <div class="sched">
      <div class="card"><small>${esc(depositLabel)}</small><b>${money(r.deposit)}</b></div>
      <div class="card"><small>Balance due at install</small><b>${money(balance)}</b></div>
    </div>
    ${fin ? `<h3>Financing options</h3><div class="fin">${fin}</div>` : ''}
    <div class="accept">
      <button class="btn btn-red" id="accept" type="button">I want this building</button>
      <p>No payment is taken here. A rep will call to confirm details and take your deposit.</p>
    </div>
    <div class="q-actions">
      <a class="btn" href="index.html?${query}">Customize in 3D</a>
      ${addSlab}
      <button class="btn" type="button" onclick="window.print()">Print / save PDF</button>
    </div>`;
  $('accept').addEventListener('click', accept);
}

async function accept() {
  const btn = $('accept');
  const p = btn.nextElementSibling;
  if (!CONFIG.ACCEPT_WEBHOOK) {
    // Webhook not wired yet (Hermes will supply the GHL endpoint). Be honest about it.
    btn.disabled = true;
    p.textContent = 'Demo: acceptance is not sent anywhere yet. Please call or text your IronRidge rep to move forward.';
    return;
  }
  btn.disabled = true;
  btn.textContent = 'Sending…';
  try {
    const res = await fetch(CONFIG.ACCEPT_WEBHOOK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'quote_accept_intent', url: location.href, spec: specToPricePayload(spec) }),
    });
    if (!res.ok) throw new Error(res.status);
    btn.textContent = 'Request sent';
    p.textContent = 'Thanks! A rep will reach out shortly to confirm details and take your deposit.';
  } catch {
    btn.disabled = false;
    btn.textContent = 'I want this building';
    p.textContent = 'That didn\'t go through. Please try again, or call or text your IronRidge rep.';
  }
}

(async () => {
  showFallbackRender(); // draw the 3D still right away; swapped for engine renders if they arrive
  let r = null;
  try {
    r = await getPrice(spec);
    renderSpec(r);
    renderPrice(r);
  } catch (e) {
    $('q-price').innerHTML = `<div class="q-error">We couldn't load your price right now. Please refresh, or contact your IronRidge rep.</div>`;
    console.error(e);
  }
  if (r && Array.isArray(r.render_urls) && r.render_urls.length) showRenders(r.render_urls);
})();
