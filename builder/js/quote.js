// Quote page: same URL params as the builder, formal layout, no builder controls.
// Every dollar figure on this page comes from the engine's /price response.
import { CONFIG } from './config.js';
import { COLORS, ROOFS, WALLS, WALL_STATES, parseSpec, specToQuery, openingLabel, specToPricePayload } from './spec.js';
import { applyConstraints, wallName } from './constraints.js';
import { getPrice, money, isStub, certInfo, engineNotes } from './price.js';
import { renderFinance } from './finance.js';
import { noteGateSkip, gateRequired, showGate } from './gate.js';
import { magnetic } from './motion.js';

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
  ['Frame length', `${spec._frameL}' (roof ${spec._roofL}')`],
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
  $('q-meta').innerHTML = `Ref ${quoteRef(query)} · Prepared ${today}<br>${esc(c ? `Certified: ${c.selected.label}` : (CONFIG.CERT[spec.region] || ''))}`;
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

// Engine renders (16:10): strings or { url, label }. Carousel with captions; tap opens full screen.
// Only http(s) URLs are used.
export function showRenders(list) {
  const shots = list
    .map((x, i) => (typeof x === 'string' ? { url: x } : x))
    .filter((x) => x && typeof x.url === 'string' && /^https?:\/\//i.test(x.url))
    .map((x, i) => ({ url: x.url, label: typeof x.label === 'string' && x.label ? x.label : `View ${i + 1}` }));
  if (!shots.length) return;
  let i = 0;
  const box = $('q-render');
  const multi = shots.length > 1;
  box.innerHTML = `<div class="carousel">
      <img id="car-img" alt="">
      <div class="car-cap" id="car-cap"></div>
      ${multi ? '<button type="button" class="car-nav prev" aria-label="Previous view">‹</button><button type="button" class="car-nav next" aria-label="Next view">›</button>' : ''}
    </div>`;
  $('q-renders-extra').innerHTML = multi ? `<div class="car-thumbs">${shots.map((s, k) =>
    `<button type="button" data-k="${k}" aria-label="${esc(s.label)}"><img src="${esc(s.url)}" alt="" loading="lazy"><span>${esc(s.label)}</span></button>`).join('')}</div>` : '';
  const show = (k) => {
    i = (k + shots.length) % shots.length;
    $('car-img').src = shots[i].url;
    $('car-img').alt = `Your building: ${shots[i].label}`;
    $('car-cap').textContent = multi ? `${shots[i].label} · ${i + 1}/${shots.length}` : shots[i].label;
    document.querySelectorAll('.car-thumbs button').forEach((b, k2) => b.classList.toggle('on', k2 === i));
  };
  box.querySelector('.prev')?.addEventListener('click', (e) => { e.stopPropagation(); show(i - 1); });
  box.querySelector('.next')?.addEventListener('click', (e) => { e.stopPropagation(); show(i + 1); });
  $('q-renders-extra').addEventListener('click', (e) => { const b = e.target.closest('button[data-k]'); if (b) show(+b.dataset.k); });
  // Swipe on phones.
  let x0 = null;
  box.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
  box.addEventListener('pointerup', (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0; x0 = null;
    if (multi && Math.abs(dx) > 40) show(i + (dx < 0 ? 1 : -1));
    else if (!e.target.closest('button')) openLightbox();
  });
  function openLightbox() {
    const lb = document.createElement('div');
    lb.className = 'lightbox';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-label', 'Building views');
    lb.innerHTML = `<img alt=""><div class="car-cap"></div>
      <button type="button" class="lb-close" aria-label="Close">×</button>
      ${multi ? '<button type="button" class="car-nav prev" aria-label="Previous view">‹</button><button type="button" class="car-nav next" aria-label="Next view">›</button>' : ''}`;
    const sync = () => { lb.querySelector('img').src = shots[i].url; lb.querySelector('.car-cap').textContent = $('car-cap').textContent; };
    lb.addEventListener('click', (e) => {
      if (e.target.closest('.prev')) { show(i - 1); sync(); }
      else if (e.target.closest('.next')) { show(i + 1); sync(); }
      else if (e.target.closest('.lb-close') || e.target === lb) close();
    });
    const onKey = (e) => {
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') { show(i + 1); sync(); }
      if (e.key === 'ArrowLeft') { show(i - 1); sync(); }
    };
    function close() { lb.remove(); document.removeEventListener('keydown', onKey); }
    document.addEventListener('keydown', onKey);
    document.body.appendChild(lb);
    sync();
    lb.querySelector('.lb-close').focus();
  }
  show(0);
}

// Reference number: a short hash of the normalized link, so the same build always gets the same ref.
// Labeled "Ref", not "Quote #": the official number comes from GHL once the accept webhook exists.
function quoteRef(q) {
  let h = 0x811c9dc5;
  for (let k = 0; k < q.length; k++) { h ^= q.charCodeAt(k); h = Math.imul(h, 0x01000193) >>> 0; }
  return `IR-${h.toString(36).toUpperCase().padStart(7, '0').slice(-6)}`;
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

  const addSlab = !spec.slab ? `<a class="btn" href="quote.html?${specToQuery({ ...raw, slab: true })}" title="Open this quote again with the concrete slab included">Add concrete slab</a>` : '';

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
    <h3>Financing options</h3><div class="fin" id="q-fin"></div>
    <div class="accept">
      <button class="btn btn-red magnetic" id="accept" type="button" title="Tell your rep you want this building. No payment is taken here.">I want this building</button>
      <p>No payment is taken here. A rep will call to confirm details and take your deposit.</p>
    </div>
    <div class="q-actions">
      <a class="btn" href="index.html?${query}" title="Return to the 3D builder with this same building">Customize in 3D</a>
      ${addSlab}
      <button class="btn" type="button" onclick="window.print()" title="Print this quote or save it as a PDF">Print / save PDF</button>
    </div>`;
  $('accept').addEventListener('click', accept);
  magnetic($('accept'));
  renderFinance($('q-fin'), r);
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
  noteGateSkip();
  if (gateRequired()) {
    // Off by default (CONFIG.QUOTE_GATE). When on, the price waits for name + email.
    await showGate($('q-price'), { ref: quoteRef(query), onSubmitPayload: { spec: specToPricePayload(spec) } });
    $('q-price').innerHTML = '<div class="swatch-name">Getting your price…</div>';
  }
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
