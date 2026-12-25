/* Shared motion helpers. All effects no-op when the user prefers reduced motion. */
(function (global) {
  const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function magnetic(el, strength) {
    if (!el || reduce()) return;
    const pull = strength == null ? 0.18 : strength;
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left - r.width / 2) * pull;
      const y = (e.clientY - r.top - r.height / 2) * pull;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  }

  function tilt(el, maxDeg) {
    if (!el || reduce()) return;
    const max = maxDeg == null ? 6 : maxDeg;
    let lastX = 0, lastT = 0, vx = 0;
    el.addEventListener('pointermove', (e) => {
      const now = performance.now();
      const dt = Math.max(16, now - lastT);
      vx = (e.clientX - lastX) / dt;
      lastX = e.clientX;
      lastT = now;
      const r = el.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      const boost = Math.max(-1, Math.min(1, vx * 8));
      el.style.transform = `perspective(700px) rotateY(${(px * max + boost).toFixed(2)}deg) rotateX(${(-py * max).toFixed(2)}deg)`;
    });
    el.addEventListener('pointerleave', () => { el.style.transform = ''; });
  }

  function holdConfirm(el, onConfirm, ms) {
    if (!el) return;
    const wait = ms == null ? 700 : ms;
    let timer = 0;
    const start = (e) => {
      if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
      if (e.type === 'keydown') e.preventDefault();
      el.classList.add('holding');
      clearTimeout(timer);
      timer = setTimeout(() => {
        el.classList.remove('holding');
        onConfirm();
      }, reduce() ? 0 : wait);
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

  function pillGlide(group, activeSel) {
    if (!group) return;
    let pill = group.querySelector('.pill-glide');
    if (!pill) {
      pill = document.createElement('span');
      pill.className = 'pill-glide';
      pill.setAttribute('aria-hidden', 'true');
      group.prepend(pill);
    }
    const move = () => {
      const on = group.querySelector(activeSel || '.on, [aria-pressed="true"], [aria-checked="true"]');
      if (!on) { pill.style.opacity = '0'; return; }
      const gr = group.getBoundingClientRect();
      const r = on.getBoundingClientRect();
      pill.style.opacity = '1';
      pill.style.width = r.width + 'px';
      pill.style.height = r.height + 'px';
      pill.style.transform = `translate(${r.left - gr.left}px, ${r.top - gr.top}px)`;
    };
    move();
    group.addEventListener('click', () => requestAnimationFrame(move));
    window.addEventListener('resize', move);
    return move;
  }

  function searchExpand(input) {
    if (!input) return;
    input.classList.add('search-expand');
    const sync = () => input.classList.toggle('is-open', document.activeElement === input || !!input.value);
    input.addEventListener('focus', sync);
    input.addEventListener('blur', sync);
    input.addEventListener('input', sync);
    sync();
  }

  function buttonProgress(btn, work) {
    if (!btn) return;
    btn.classList.add('is-progress');
    btn.setAttribute('aria-busy', 'true');
    const done = () => {
      btn.classList.remove('is-progress');
      btn.removeAttribute('aria-busy');
    };
    Promise.resolve().then(work).then(done, done);
  }

  global.IRMotion = { reduce, magnetic, tilt, holdConfirm, pillGlide, searchExpand, buttonProgress };
})(window);
