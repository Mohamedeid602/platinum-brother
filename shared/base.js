// Behaviour shared by all four prototypes. Deliberately contains no visual styling.
const q = new URLSearchParams(location.search);
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || q.has('reduced');
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

export function hasWebGL() {
  if (q.has('nogl')) return false;
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; }
}

export function initBase() {
  document.documentElement.classList.add('js');
  if (reduced) document.documentElement.classList.add('reduced');

  // Mobile menu
  const btn = document.querySelector('[data-menu-button]');
  const menu = document.querySelector('[data-menu]');
  if (btn && menu) {
    const set = (open) => {
      btn.setAttribute('aria-expanded', open);
      btn.textContent = open ? 'Close' : 'Menu';
      menu.classList.toggle('is-open', open);
      document.documentElement.classList.toggle('menu-open', open);
    };
    btn.addEventListener('click', () => set(btn.getAttribute('aria-expanded') !== 'true'));
    menu.addEventListener('click', (e) => e.target.closest('a') && set(false));
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && btn.getAttribute('aria-expanded') === 'true') { set(false); btn.focus(); } });
  }

  // Calls to action preselect the right enquiry path
  const form = document.querySelector('[data-enquiry]');
  const choose = (who) => {
    const r = form?.querySelector(`input[name="path"][value="${who}"]`);
    if (r) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
  };
  document.querySelectorAll('a[data-path]').forEach((a) => a.addEventListener('click', () => choose(a.dataset.path)));

  if (!form) return;
  const status = form.querySelector('[role="status"]');
  const sync = () => {
    const who = form.querySelector('input[name="path"]:checked')?.value;
    form.dataset.current = who;
    form.querySelectorAll('[data-for]').forEach((el) => { el.hidden = el.dataset.for !== who; });
  };
  form.addEventListener('change', sync);
  sync();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    let first;
    form.querySelectorAll('input[required]').forEach((i) => {
      const bad = !i.checkValidity();
      i.setAttribute('aria-invalid', bad);
      if (bad && !first) first = i;
    });
    if (first) {
      status.textContent = first.type === 'email' ? 'Enter an email address like name@company.com.' : 'Fill in your name to continue.';
      first.focus();
      return;
    }
    status.textContent = 'Prototype: the form works, but nothing was sent. It needs a confirmed contact address.';
  });
}

// Runs a frame callback only while the page is visible and the element is near the screen.
export function loop(el, fn) {
  let on = false, seen = true, id = 0, last = 0;
  const tick = (t) => { const dt = Math.min(0.05, (t - last) / 1000 || 0.016); last = t; fn(t / 1000, dt); id = requestAnimationFrame(tick); };
  const update = () => { const run = seen && !document.hidden; if (run && !on) { on = true; last = performance.now(); id = requestAnimationFrame(tick); } else if (!run && on) { on = false; cancelAnimationFrame(id); } };
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; update(); }, { rootMargin: '100px' }).observe(el);
  document.addEventListener('visibilitychange', update);
  update();
}
