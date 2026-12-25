// Builder page: URL params in, 3D building + controls out. Re-prices via the engine on change.
import { CONFIG } from './config.js';
import {
  COLORS, ROOFS, WALLS, WALL_STATES, OPENING_TYPES, PRESETS, ROLLUP_RANGE, INCH_TYPES,
  parseSpec, specToQuery, openingLabel,
} from './spec.js';
import { applyConstraints, LIMITS, nearestFreePos } from './constraints.js';
import { getPrice, money, isStub, certInfo, certPriceText, engineNotes } from './price.js';
import { noteGateSkip } from './gate.js';
import { magnetic, pillGlide, holdConfirm, searchExpand, squash } from './motion.js';

const $ = (id) => document.getElementById(id);
const panel = $('panel');

let state = parseSpec(location.search);
let current = applyConstraints(state);
let viewer = null;
let viewerQueued = false;

// ---------- 3D (loaded after the UI so controls show immediately) ----------
import('./scene.js').then(({ createViewer }) => {
  viewer = createViewer($('viewer'), { onDrag: dragOpening, onSelect: selectOpening });
  $('loading')?.remove();
  viewer.update(current.spec);
  $('views')?.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'frame-toggle') {
      const on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(on));
      squash(b);
      viewer.setFrameOnly(on);
    } else viewer.setView(b.dataset.view);
  });
}).catch((e) => {
  const ld = $('loading');
  if (ld) ld.textContent = 'The 3D view could not load on this device. Your options below still work.';
  console.error(e);
});

// Dragging a door/window on the building moves it along a wall, or onto another enclosed wall.
function dragOpening(i, wall, pos) {
  const o = state.ops[i];
  if (!o) return;
  // Slide up against other doors/windows instead of overlapping them; if the target wall
  // has no room, the opening stays where it is.
  const free = nearestFreePos(current.spec, i, wall, pos);
  if (free == null) return;
  const moved = o.wall !== wall;
  o.wall = wall;
  o.pos = Math.round(free * 100) / 100;
  commit({ rerender: moved });
  o.pos = current.spec.ops[i]._pos; // keep the clamped position so the URL stays in range
  history.replaceState(null, '', `?${specToQuery(state)}`);
  $('to-quote').href = `quote.html?${specToQuery(state)}`;
}

let selectedOp = -1;
function selectOpening(i) {
  selectedOp = i;
  document.querySelectorAll('.opening').forEach((el, j) => el.classList.toggle('sel', j === i));
}

function draw3D() {
  if (!viewer || viewerQueued) return;
  viewerQueued = true;
  requestAnimationFrame(() => { viewerQueued = false; viewer.update(current.spec); });
}

// ---------- state changes ----------
function commit({ rerender = true } = {}) {
  current = applyConstraints(state);
  // Write back normalized values (clamped sizes, forced vertical roof) so the URL is honest.
  for (const k of ['w', 'l', 'h', 'roof']) state[k] = current.spec[k];
  const q = specToQuery(state);
  history.replaceState(null, '', `?${q}`);
  $('to-quote').href = `quote.html?${q}`;
  $('dims').textContent = `${state.w}' x ${state.l}' x ${state.h}'`;
  $('cert').textContent = certChipText();
  draw3D();
  schedulePrice();
  if (rerender) renderPanel();
  else renderNotes();
}

// ---------- pricing ----------
let priceTimer = 0, priceCtl = null;
function schedulePrice() {
  clearTimeout(priceTimer);
  $('price-label').textContent = 'Updating price…';
  document.querySelector('.pricebar')?.classList.add('is-updating');
  priceTimer = setTimeout(async () => {
    priceCtl?.abort();
    priceCtl = new AbortController();
    try {
      const r = await getPrice(current.spec, { signal: priceCtl.signal });
      $('price').textContent = money(r.total);
      // The deposit is the number that matters most to us: show it whenever the engine sends it.
      if ($('price-dep')) $('price-dep').textContent = typeof r.deposit === 'number' ? `${money(r.deposit)} deposit to order` : '';
      $('price-label').textContent = r.demo ? 'DEMO price (not real)' : 'Installed price';
      applyEngineExtras(r);
      document.querySelector('.pricebar')?.classList.remove('is-updating');
    } catch (e) {
      if (e.name === 'AbortError') return;
      $('price').textContent = '—';
      if ($('price-dep')) $('price-dep').textContent = '';
      applyEngineExtras(null);
      $('price-label').textContent = 'Price unavailable right now';
      document.querySelector('.pricebar')?.classList.remove('is-updating');
    }
  }, CONFIG.PRICE_DEBOUNCE_MS);
}

// ---------- certification tiers + engine messages (both come from the /price response) ----------
let cert = null; // { options, selected } when the engine sends cert_options
let engineMsgs = [];

function certChipText() {
  return cert ? `Certified: ${cert.selected.label}` : (CONFIG.CERT[state.region] || '');
}

function applyEngineExtras(r) {
  cert = r ? certInfo(r) : null;
  engineMsgs = r ? engineNotes(r) : [];
  if (cert) {
    // The engine falls back to the included tier when the requested one isn't offered for this ZIP;
    // make the link match what was actually priced.
    const want = cert.selected.included ? '' : cert.selected.id;
    if (state.cert !== want && !(state.cert === cert.selected.id)) {
      state.cert = want;
      history.replaceState(null, '', `?${specToQuery(state)}`);
      $('to-quote').href = `quote.html?${specToQuery(state)}`;
    }
  }
  $('cert').textContent = certChipText();
  renderCert();
  renderNotes();
}

function renderCert() {
  const box = $('cert-box');
  if (!box) return;
  if (!cert) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="lbl" style="margin:10px 0 6px">Certification</div>
    <div class="cert-list" role="radiogroup" aria-label="Certification">${cert.options.map((c) => {
      const on = c.id === cert.selected.id;
      return `<button type="button" role="radio" aria-checked="${on}" class="cert-opt ${on ? 'on' : ''}" data-cert="${esc(c.id)}">
        <span>${esc(c.label)}</span><small>${esc(certPriceText(c))}</small></button>`;
    }).join('')}</div>`;
}

// ---------- panel ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function stepper(key, label, min, max, step, unit = 'ft') {
  const hint = key === 'l' ? ' title="Adjusts the building length"' : ` title="Adjusts the building ${label.toLowerCase()}"`;
  return `<div class="row"><label for="r-${key}"${hint}>${label}</label>
    <div class="stepper">
      <button type="button" data-step="${key}" data-d="-${step}" aria-label="Decrease ${label}">−</button>
      <output id="o-${key}">${state[key]} ${unit}</output>
      <button type="button" data-step="${key}" data-d="${step}" aria-label="Increase ${label}">+</button>
      <input type="range" id="r-${key}" data-range="${key}" min="${min}" max="${max}" step="${step}" value="${state[key]}">
    </div></div>`;
}

function seg(name, options, value, disabled = () => false) {
  return `<div class="seg" role="group">${Object.entries(options).map(([k, v]) =>
    `<button type="button" data-set="${name}" data-v="${k}" class="${String(value) === k ? 'on' : ''}" ${disabled(k) ? 'disabled' : ''}>${v}</button>`).join('')}</div>`;
}

function swatches(key, allowNone = false) {
  const v = state[key];
  const items = Object.entries(COLORS).map(([k, c]) =>
    `<button type="button" class="swatch ${v === k ? 'on' : ''}" style="background:${c.hex}" title="${c.name}" aria-label="${c.name}" data-color="${key}" data-v="${k}"></button>`);
  if (allowNone) items.unshift(`<button type="button" class="swatch none ${!v ? 'on' : ''}" title="None" aria-label="No wainscot" data-color="${key}" data-v=""></button>`);
  const name = v ? COLORS[v].name : 'None';
  return `<div class="swatch-name">${name}</div><div class="swatches">${items.join('')}</div>`;
}

function sizeOptions(o) {
  if (PRESETS[o.t]) {
    return PRESETS[o.t].map(([a, b]) => {
      const sel = Math.abs(o.w * 12 - a) < 0.5 && Math.abs(o.h * 12 - b) < 0.5;
      return `<option value="${a}x${b}" ${sel ? 'selected' : ''}>${a}" x ${b}"</option>`;
    }).join('');
  }
  const out = [];
  for (let a = ROLLUP_RANGE[0]; a <= ROLLUP_RANGE[1]; a++) {
    for (let b = ROLLUP_RANGE[0]; b <= ROLLUP_RANGE[1]; b++) {
      if (b > a + 2 || a > b + 6) continue; // keep the list short: sensible door proportions
      if (b > state.h - LIMITS.doorHeadroom) continue; // only sizes that fit under the eave
      out.push(`<option value="${a}x${b}" ${o.w === a && o.h === b ? 'selected' : ''}>${a}' x ${b}'</option>`);
    }
  }
  const has = out.some((s) => s.includes('selected'));
  if (!has) out.unshift(`<option selected>${+o.w.toFixed(1)}' x ${+o.h.toFixed(1)}'</option>`);
  return out.join('');
}

function openingCard(o, i) {
  return `<div class="opening ${i === selectedOp ? 'sel' : ''}">
    <div class="head"><span>${esc(openingLabel(o))}</span><button type="button" data-del="${i}" title="Hold to remove this door or window">Hold to remove</button></div>
    <div class="row"><span class="lbl">Wall</span>
      <select data-op="${i}" data-f="wall">${Object.entries(WALLS).map(([k, v]) =>
        `<option value="${k}" ${o.wall === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <select data-op="${i}" data-f="size" aria-label="Size">${sizeOptions(o)}</select></div>
  </div>`;
}

function renderNotes() {
  const el = $('notes');
  if (el) el.innerHTML = current.notes.concat(engineMsgs).map((n) => `<li class="${n.level}">${esc(n.text)}</li>`).join('');
}

function renderPanel() {
  const top = panel.scrollTop;
  const wide = state.w >= LIMITS.verticalRequiredAt;
  panel.innerHTML = `
  <ul class="notes" id="notes"></ul>
  <section class="section"><h2>Size</h2>
    ${stepper('w', 'Width', LIMITS.w[0], LIMITS.w[1], 1)}
    ${stepper('l', 'Length', LIMITS.l[0], LIMITS.l[1], LIMITS.lStep)}
    ${stepper('h', 'Height', LIMITS.h[0], LIMITS.h[1], 1)}
  </section>
  <section class="section"><h2>Roof</h2>
    <div class="row">${seg('roof', ROOFS, state.roof, (k) => wide && k !== 'vert')}</div>
    ${wide ? `<div class="swatch-name">${LIMITS.verticalRequiredAt} ft and wider: vertical roof only.</div>` : ''}
  </section>
  <section class="section"><h2>Walls</h2>
    <div class="row"><span class="lbl">All walls</span>${seg('enc', { o: 'Open', p: 'Partial', c: 'Enclosed' }, allSame())}</div>
    ${Object.entries(WALLS).map(([k, v]) => `<div class="row"><span class="lbl">${v}</span>${seg('wall:' + k, WALL_STATES, state.walls[k])}</div>`).join('')}
    <div class="swatch-name">Partial = top half on sides, gable only on ends.</div>
  </section>
  <section class="section"><h2>Doors &amp; windows</h2>
    ${state.ops.length ? '<div class="swatch-name">Drag a door or window on the building to move it, even onto another wall.</div>' : ''}
    ${state.ops.map(openingCard).join('') || '<div class="swatch-name">No doors or windows yet.</div>'}
    <div class="add-row">${Object.entries(OPENING_TYPES).map(([k, v]) => `<button type="button" data-add="${k}" title="Add a ${v.toLowerCase()} to an enclosed wall">+ ${v}</button>`).join('')}</div>
  </section>
  <section class="section"><h2>Colors</h2>
    <div class="lbl">Roof</div>${swatches('rc')}
    <div class="lbl" style="margin-top:12px">Walls</div>${swatches('wc')}
    <div class="lbl" style="margin-top:12px">Trim</div>${swatches('tc')}
    <div class="lbl" style="margin-top:12px">Wainscot (two-tone, bottom ${LIMITS.wainscot} ft)</div>${swatches('wn', true)}
  </section>
  <section class="section"><h2>Options</h2>
    <div class="row"><span class="lbl">Frame</span>${seg('ga', { 14: '14 gauge', 12: '12 gauge' }, state.ga)}</div>
    <div class="row"><span class="lbl">Region</span>${seg('region', { NC: 'NC', PA: 'PA' }, state.region)}</div>
    <div class="row"><span class="lbl">Faces road</span>${seg('ori', { end: 'Gable end', side: 'Side' }, state.ori)}</div>
    <div class="row"><label class="check"><input type="checkbox" id="slab" ${state.slab ? 'checked' : ''}> Add concrete slab</label></div>
    <div class="row"><label for="zip">ZIP</label><input class="zip" id="zip" inputmode="numeric" maxlength="5" value="${esc(state.zip)}" placeholder="Install ZIP"></div>
    <div id="cert-box"></div>
  </section>`;
  renderNotes();
  renderCert();
  panel.querySelectorAll('.seg').forEach((seg) => pillGlide(seg));
  panel.querySelectorAll('[data-del]').forEach((btn) => {
    holdConfirm(btn, () => {
      state.ops.splice(+btn.dataset.del, 1);
      commit();
    });
  });
  searchExpand($('zip'));
  panel.scrollTop = top;
}

function allSame() {
  const v = Object.values(state.walls);
  return v.every((x) => x === v[0]) ? v[0] : '';
}

// ---------- events ----------
panel.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.step) {
    state[d.step] = +state[d.step] + +d.d;
  } else if (d.set) {
    if (d.set === 'enc') Object.keys(state.walls).forEach((k) => (state.walls[k] = d.v));
    else if (d.set.startsWith('wall:')) state.walls[d.set.slice(5)] = d.v;
    else state[d.set] = d.set === 'ga' ? +d.v : d.v;
  } else if (d.color) {
    state[d.color] = d.v;
  } else if (d.cert != null) {
    const c = cert?.options.find((x) => x.id === d.cert);
    state.cert = !c || c.included ? '' : c.id;
    if (c) cert.selected = c; // show the pick right away; the re-price confirms it
  } else if (d.add) {
    const t = d.add;
    const wall = Object.keys(WALLS).find((k) => state.walls[k] === 'c') || 'F';
    if (state.walls[wall] !== 'c') state.walls[wall] = 'c';
    const [a, b2] = PRESETS[t] ? PRESETS[t][0].map((x) => x / 12) : [10, Math.min(10, state.h - 1)];
    state.ops.push({ t, wall, w: a, h: b2, pos: null });
  } else if (d.del != null) {
    return; // hold-to-confirm handles removal
  } else return;
  commit();
});

panel.addEventListener('input', (e) => {
  const t = e.target;
  if (t.dataset.range) {
    const k = t.dataset.range;
    state[k] = +t.value;
    $(`o-${k}`).textContent = `${t.value} ft`;
    commit({ rerender: false });
  } else if (t.id === 'zip') {
    state.zip = t.value.replace(/\D/g, '').slice(0, 5);
    commit({ rerender: false });
  }
});

panel.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.range) return commit();
  if (t.id === 'slab') { state.slab = t.checked; return commit(); }
  if (t.dataset.op) {
    const o = state.ops[+t.dataset.op];
    if (t.dataset.f === 'wall') { o.wall = t.value; o.pos = null; }
    if (t.dataset.f === 'size') {
      const i = +t.dataset.op;
      const [a, b] = t.value.split('x').map(Number);
      const f = INCH_TYPES.has(o.t) ? 12 : 1;
      const prev = [o.w, o.h];
      o.w = a / f; o.h = b / f;
      // A bigger door must not grow over its neighbors: shift it into free space, or refuse.
      if (o.pos != null) {
        const trial = applyConstraints(state).spec;
        const free = nearestFreePos(trial, i, o.wall, o.pos);
        if (free == null) {
          [o.w, o.h] = prev;
          toast('No room for that size on this wall');
        } else o.pos = Math.round(free * 100) / 100;
      }
    }
    commit();
  }
});

$('share').addEventListener('click', async () => {
  const url = location.href;
  try {
    if (navigator.share) await navigator.share({ title: 'My IronRidge Steel building', url });
    else { await navigator.clipboard.writeText(url); toast('Link copied'); }
  } catch { /* user cancelled */ }
});

function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 1600);
}

if (isStub()) $('demo').hidden = false;
noteGateSkip(); // a Sam link keeps skipping the quote gate after the builder rewrites the URL
magnetic($('to-quote'));
$('share').title = 'Share or copy this building link';
$('to-quote').title = 'Open the formal quote for this building';
commit();
