/* Builder motion. Honors prefers-reduced-motion. Does not change form values. */
const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function magnetic(el, strength = 0.16) {
  if (!el || reduce()) return;
  el.addEventListener('pointermove', (e) => {
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left - r.width / 2) * strength;
    const y = (e.clientY - r.top - r.height / 2) * strength;
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  });
  el.addEventListener('pointerleave', () => { el.style.transform = ''; });
}

export function pillGlide(group, activeSel = '.on, [aria-pressed="true"]') {
  if (!group) return () => {};
  let pill = group.querySelector('.pill-glide');
  if (!pill) {
    pill = document.createElement('span');
    pill.className = 'pill-glide';
    pill.setAttribute('aria-hidden', 'true');
    group.prepend(pill);
  }
  const move = () => {
    const on = group.querySelector(activeSel);
    if (!on) { pill.style.opacity = '0'; return; }
    const gr = group.getBoundingClientRect();
    const r = on.getBoundingClientRect();
    pill.style.opacity = '1';
    pill.style.width = `${r.width}px`;
    pill.style.height = `${r.height}px`;
    pill.style.transform = `translate(${r.left - gr.left}px, ${r.top - gr.top}px)`;
  };
  requestAnimationFrame(move);
  return move;
}

export function holdConfirm(el, onConfirm, ms = 700) {
  if (!el) return;
  let timer = 0;
  const start = (e) => {
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    if (e.type === 'keydown') e.preventDefault();
    el.classList.add('holding');
    clearTimeout(timer);
    timer = setTimeout(() => {
      el.classList.remove('holding');
      onConfirm();
    }, reduce() ? 0 : ms);
  };
  const cancel = () => {
    el.classList.remove('holding');
    clearTimeout(timer);
  };
  el.addEventListener('pointerdown', start);
  el.addEventListener('pointerup', cancel);
  el.addEventListener('pointerleave', cancel);
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('keydown', start);
  el.addEventListener('keyup', cancel);
  el.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
}

export function searchExpand(input) {
  if (!input) return;
  input.classList.add('search-expand');
  const sync = () => input.classList.toggle('is-open', document.activeElement === input || !!input.value);
  input.addEventListener('focus', sync);
  input.addEventListener('blur', sync);
  input.addEventListener('input', sync);
  sync();
}

export function squash(el) {
  if (!el || reduce()) return;
  el.classList.remove('squash');
  void el.offsetWidth;
  el.classList.add('squash');
}
