// Quote capture gate. Does nothing unless CONFIG.QUOTE_GATE is true (default false, Shane's call).
// Client-side only: it captures leads from casual visitors, it is not access control.
import { CONFIG } from './config.js';

const SKIP_KEY = 'ir_gate_skip';
const UNLOCK_KEY = 'ir_gate_unlocked';

// Call on every page load: a link Sam sent carries the skip param. Remember it for this browser tab,
// so it survives the builder -> quote hop (the builder rewrites the link without it).
export function noteGateSkip() {
  const p = CONFIG.GATE_SKIP_PARAM;
  if (p && new URLSearchParams(location.search).get(p)) {
    try { sessionStorage.setItem(SKIP_KEY, '1'); } catch { /* storage blocked */ }
  }
}

export function gateRequired() {
  if (!CONFIG.QUOTE_GATE) return false;
  try {
    if (sessionStorage.getItem(SKIP_KEY) || localStorage.getItem(UNLOCK_KEY)) return false;
  } catch { /* storage blocked: ask */ }
  return true;
}

// Shows the form in `el`; resolves once the visitor has submitted it successfully.
export function showGate(el, { ref, onSubmitPayload }) {
  return new Promise((resolve) => {
    el.innerHTML = `<form class="gate" novalidate>
        <div class="fin-head">Get your official quote</div>
        <p class="swatch-name">We'll text or email you a copy and a rep will follow up. No payment is taken.</p>
        <label>Name<input name="name" autocomplete="name" required maxlength="80"></label>
        <label>Email<input name="email" type="email" autocomplete="email" required maxlength="120"></label>
        <label>Cell (optional)<input name="phone" type="tel" autocomplete="tel" maxlength="20"></label>
        <button class="btn btn-red" type="submit">Show my quote</button>
        <p class="gate-msg" role="status"></p>
      </form>`;
    const form = el.querySelector('form');
    const msg = form.querySelector('.gate-msg');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      if (!data.name.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.email)) {
        msg.textContent = 'Please enter your name and a valid email.';
        return;
      }
      if (!CONFIG.LEAD_WEBHOOK) {
        msg.textContent = 'Quotes can\'t be requested here yet. Please call or text your IronRidge rep.';
        return;
      }
      const btn = form.querySelector('button');
      btn.disabled = true;
      msg.textContent = 'Sending…';
      try {
        const res = await fetch(CONFIG.LEAD_WEBHOOK, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ event: 'quote_request', name: data.name.trim(), email: data.email.trim(),
            phone: (data.phone || '').trim(), ref, url: location.href, ...onSubmitPayload }),
        });
        if (!res.ok) throw new Error(res.status);
        try { localStorage.setItem(UNLOCK_KEY, '1'); } catch { /* fine */ }
        resolve();
      } catch {
        btn.disabled = false;
        msg.textContent = 'That didn\'t go through. Please try again, or call or text your IronRidge rep.';
      }
    });
  });
}
