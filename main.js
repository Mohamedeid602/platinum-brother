import { reduced, clamp, lerp, smooth, initBase, loop } from './shared/base.js';
initBase();

// Each photo is 1536 x 864 with a see-through hole where its screen is.
// q: screen corners in the photo (top left, top right, bottom right, bottom left). r: the same screen mirrored in the floor or water.
const IW = 1536, IH = 864, AW = 1200, AH = 675;
const SCENES = [
  { q: [[754, 265.5], [1302.5, 76], [1305, 566], [754, 566]], r: [[754, 951], [1310, 1198], [1310, 700], [754, 646]] },
  { q: [[697, 222.8], [1448, 64.8], [1452.3, 626.4], [697, 572.1]], r: [[697, 992], [1453, 1321], [1453, 752], [697, 640]] },
  { q: [[831, 169], [1419, 129], [1419, 419], [831, 435]] },
  { q: [[864, 260], [1458, 141], [1458, 597], [864, 586]] },
];
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const story = $('#story'), stage = $('#stage'), header = $('#top'), chapters = $$('.chapter', stage);

// --- Perspective maths: 3 x 3 matrices stored row by row ---
const box = (w, h, x = 0, y = 0) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const mul = (a, b) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[j + 3] + a[i * 3 + 2] * b[j + 6]); return o; };
const inv = ([a, b, c, d, e, f, g, h, i]) => [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
const at = (m, [x, y]) => { const w = m[6] * x + m[7] * y + m[8]; return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w]; };
function unit([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
  const d = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / d, h = (dx1 * sy - sx * dy1) / d;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}
const quad = (from, to) => mul(unit(to), inv(unit(from)));
const css = (m) => { const n = m.map((v) => v / m[8]); return `matrix3d(${[n[0], n[3], 0, n[6], n[1], n[4], 0, n[7], 0, 0, 1, 0, n[2], n[5], 0, 1].map((v) => v.toFixed(10)).join()})`; };
const grow = (q, g) => q.map(([x, y], i) => [x + (i % 3 ? g : -g), y + (i > 1 ? g : -g)]);

const cutReflection = (r) => {
  const back = inv(quad(box(AW, AH), r)), cut = [[r[3][0], IH], [r[2][0], IH], r[2], r[3]].map((p) => at(back, p));
  return `polygon(${cut.map((p) => p.map((n) => n.toFixed(1) + 'px').join(' ')).join()})`;
};
// Crops photo i to a box, so that its screen takes the given share of the width with its middle at height cy.
function frame(i, w, h, share, cy, cx = 0.5) {
  const { q } = SCENES[i], a = Math.min(q[0][0], q[3][0]), b = Math.max(q[1][0], q[2][0]), t = Math.min(q[0][1], q[1][1]), d = Math.max(q[2][1], q[3][1]);
  const s = Math.max((share * w) / (b - a), w / IW, h / IH);
  return [s, 0, clamp(w * cx - ((a + b) / 2) * s, w - IW * s, 0), 0, s, clamp(h * cy - ((t + d) / 2) * s, h - IH * s, 0), 0, 0, 1];
}

const views = chapters.map((c, i) => {
  const { q, r } = SCENES[i], ad = $('.ad:not(.refl)', c), refl = $('.refl', c), A = box(AW, AH);
  const v = { shot: $('.shot', c), photo: $('.photo', c), ad, refl, copy: $('.copy', c), adM: quad(A, grow(q, 2.5)), slides: [$$('img', ad), refl ? $$('img', refl) : []] };
  if (refl) {
    // Only the part of the reflection that lies inside the photo is drawn.
    v.reflM = quad(A, r);
    refl.style.clipPath = cutReflection(r);
  }
  return v;
});
function put(i, m) {
  const v = views[i];
  v.photo.style.transform = css(m);
  v.ad.style.transform = css(mul(m, v.adM));
  if (v.refl) v.refl.style.transform = css(mul(m, v.reflM));
}

// Everything that moves by itself shares one Pause state.
const run = { on: !reduced, tell: [] };
if (reduced) stacked(); else pinned();
sections();
campaigns();
preview();

// No scroll-driven movement: each photo simply has one advert on its screen.
function stacked() {
  views.forEach((v, i) => new ResizeObserver(() => {
    const w = v.shot.clientWidth, h = v.shot.clientHeight, s = Math.max(w / IW, h / IH);
    put(i, [s, 0, w - IW * s, 0, s, Math.min(0, (h - IH * s) / 2), 0, 0, 1]);
  }).observe(v.shot));
}

function pinned() {
  const UNITS = 4.75, LAST = SCENES.length - 1, COLS = innerWidth < 820 ? 3 : 4;
  const finale = $('.finale'), finCopy = $('.copy', finale), wall = $('.wall'), shade = $('.shade');
  const steps = $('.steps'), links = $$('.steps a'), pause = $('.pause');

  // The closing wall: three rows on a curve. The middle place is left free for the last scene.
  const tiles = [];
  for (let r = -1; r <= 1; r++) for (let c = -COLS; c <= COLS; c++) {
    if (!r && !c) continue;
    const el = document.createElement('i'), n = (c + COLS + (r + 1) * 6) % 15;
    el.style.backgroundPosition = `${-(n % 5) * 480}px ${-Math.floor(n / 5) * 270}px`;
    wall.append(el);
    tiles.push({ el, r, c });
  }

  // Give each chapter link a real place to land in the scroll.
  const anchors = chapters.slice(1).map((c) => {
    const a = document.createElement('span');
    a.className = 'anchor';
    a.id = c.id;
    c.removeAttribute('id');
    story.append(a);
    return a;
  });
  views.forEach((v, i) => { v.shot.style.zIndex = 10 - i; });

  let W, H, rest, top0, span, tileW, mid, fade, upright, cur = -1;
  const shown = [];

  function layout() {
    W = stage.clientWidth;
    H = stage.clientHeight;
    const bar = 76;
    upright = matchMedia('(max-width:820px),(orientation:portrait)').matches;
    fade = 0;
    if (upright) {
      fade = H - Math.max(...views.map((v) => v.copy.offsetHeight)) - (H < 720 ? 54 : 68);
      stage.style.setProperty('--fade', fade + 'px');
    }
    // Where each photo sits when the visitor stops to read.
    rest = SCENES.map(({ q }) => {
      const l = Math.min(q[0][0], q[3][0]), r = Math.max(q[1][0], q[2][0]), t = Math.min(q[0][1], q[1][1]), b = Math.max(q[2][1], q[3][1]);
      let s, x, y;
      if (upright) {
        s = Math.max(Math.min(0.92 * W / (r - l), (fade - 20 - bar) / b), W / IW, (fade + 4 - bar) / IH);
        x = clamp(W / 2 - ((l + r) / 2) * s, W - IW * s, 0);
        y = bar;
      } else {
        s = Math.max(W / IW, H / IH);
        x = W - IW * s;
        y = Math.min(0, Math.max(H - IH * s, 84 - t * s));
      }
      return { s, x, y, m: [s, 0, x, 0, s, y, 0, 0, 1], box: box(IW * s, IH * s, x, y) };
    });
    tileW = upright ? Math.min(W * 0.5, H * 0.34) : Math.min(W * 0.21, H * 0.4);
    mid = upright ? H * 0.36 : H * 0.34;
    top0 = story.offsetTop;
    span = story.offsetHeight - H;
    anchors.forEach((a, i) => { a.style.top = ((i + 1) / UNITS) * span + 'px'; });
  }

  // Even, gentle movement while reading; the real travel happens in the middle of each step.
  const travel = (v) => 0.07 * v + 0.93 * smooth(0.3, 0.93, v);

  // The advert slides off the screen, like a digital panel changing, and shows the next place behind it.
  function wipe(i, p) {
    const x = AW * p, v = views[i];
    v.ad.style.clipPath = p ? `inset(0 0 0 ${x.toFixed(1)}px)` : 'none';
    if (v.refl) v.refl.style.opacity = 0.62 * (1 - p);
  }

  // Move through screen i until the next place, which is already showing on it, fills the window.
  function dive(i, z) {
    const a = rest[i], to = rest[i + 1].box, from = SCENES[i].q.map((p) => at(a.m, p));
    const ratio = (to[1][0] - to[0][0]) / (from[1][0] - from[0][0]), w = (Math.pow(ratio, z) - 1) / (ratio - 1);
    const now = from.map((p, k) => [lerp(p[0], to[k][0], w), lerp(p[1], to[k][1], w)]);
    put(i, quad(SCENES[i].q, now));
    put(i + 1, quad(box(IW, IH), grow(now, 2 * (1 - w))));
    wipe(i, smooth(0.035, 0.2, z));
    return quad(SCENES[i].q, now);
  }

  // Pull back from the last scene until it is one picture in a curved wall of many.
  function pull(z) {
    const a = rest[LAST], tH = tileW * 0.5625, s1 = tileW / (IW * a.s), s = Math.pow(s1, z), w = (1 - s) / (1 - s1);
    const x0 = lerp(a.x, W / 2 - tileW / 2, w), y0 = lerp(a.y, mid - tH / 2, w), g = (a.s * IW * s) / tileW;
    put(LAST, [a.s * s, 0, x0, 0, a.s * s, y0, 0, 0, 1]);
    const cx = x0 + (tileW / 2) * g, cy = y0 + (tH / 2) * g, step = 0.235, R = (tileW * 1.035) / (2 * Math.tan(step / 2)), D = tileW * 4.6;
    tiles.forEach(({ el, r, c }) => {
      const pts = box(tileW, tH, -tileW / 2, -tH / 2).map(([px, py]) => {
        const an = c * step, X = R * Math.sin(an) + px * Math.cos(an), Z = R * (1 - Math.cos(an)) + px * Math.sin(an), k = D / (D - Math.min(Z, D * 0.8)), Y = py + r * tH * 1.035;
        return [cx + X * k * g, cy + Y * k * g];
      });
      const off = pts.every((p) => p[0] < 0) || pts.every((p) => p[0] > W) || pts.every((p) => p[1] < 0) || pts.every((p) => p[1] > H);
      el.style.visibility = off ? 'hidden' : 'visible';
      if (!off) el.style.transform = css(quad(box(480, 270), pts));
    });
  }

  function words(el, o, dir) {
    el.style.opacity = o;
    el.style.transform = `translateY(${(1 - o) * 26 * dir}px)`;
    el.classList.toggle('on', o > 0.5);
  }

  function draw(u) {
    const i = Math.min(LAST, Math.floor(u)), v = u - i, last = i === LAST;
    if (last) {
      pull(smooth(0.3, 1.42, v) * 0.985 + 0.015 * clamp(v / 1.75));
      wipe(LAST, 0);
    } else {
      const m = dive(i, travel(v));
      wipe(i + 1, 0);
      if (upright) {
        // The soft lower edge follows the bottom of the photo while it grows.
        const [a, b] = [at(m, [0, IH]), at(m, [IW, IH])], y = (x) => a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
        const low = clamp(Math.min(y(0), y(W)), fade, H + 100);
        stage.style.setProperty('--fade', lerp(low, fade, Math.max(1 - smooth(0.28, 0.4, v), smooth(0.8, 0.95, v))).toFixed(1) + 'px');
      }
      tiles.forEach(({ el }) => { el.style.visibility = 'hidden'; });
    }
    views.forEach((el, k) => {
      const on = k === i || (!last && k === i + 1);
      if (shown[k] !== on) { shown[k] = on; el.shot.style.visibility = on ? 'visible' : 'hidden'; }
    });
    finale.style.setProperty('--in', last ? smooth(0.5, 1.1, v) : 0);
    shade.style.opacity = last ? 1 - smooth(0.3, 0.46, v) : upright ? 1 : 1 - smooth(0.3, 0.46, v) * (1 - smooth(0.82, 0.95, v));
    views.forEach((el, k) => {
      const a = k ? smooth(k - 0.12, k - 0.02, u) : 1, b = 1 - smooth(k + 0.27, k + 0.38, u);
      words(el.copy, a * b, b < 1 ? -1 : 1);
    });
    words(finCopy, smooth(LAST + 1.08, LAST + 1.35, u), 1);
    const place = Math.min(LAST, Math.round(u)), bar = u < LAST + 0.4;
    links.forEach((a, k) => (k === place ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
    steps.style.opacity = bar ? 1 : 0;
    steps.style.visibility = bar ? 'visible' : 'hidden';
  }

  const aim = () => clamp((scrollY - top0) / span) * UNITS;
  loop(stage, (t, dt) => {
    const target = aim();
    if (target === cur) return;
    cur = Math.abs(target - cur) > 1.2 ? target : lerp(cur, target, 1 - Math.exp(-dt * 8));
    if (Math.abs(target - cur) < 0.0003) cur = target;
    draw(cur);
  });
  const refresh = () => { layout(); cur = aim(); draw(cur); };
  new ResizeObserver(refresh).observe(stage);
  refresh();
  document.fonts?.ready.then(refresh);

  // Opening moment: once the photo is ready, the screen switches on and the headline lights up.
  const root = document.documentElement, title = $('#h1');
  if (root.classList.contains('open')) {
    title.replaceChildren(...title.textContent.split(' ').flatMap((w, i) => {
      const s = document.createElement('span');
      s.className = 'word';
      s.textContent = w;
      s.style.setProperty('--i', i);
      return i ? [' ', s] : [s];
    }));
    views[0].photo.decode().catch(() => {}).then(() => requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('lit'))));
  }

  // While the hero screen says "Your brand here", it works like the main button.
  views[0].ad.addEventListener('click', () => $('.btn.solid', chapters[0]).click());

  // Digital screens change their advert every few seconds, unless paused.
  let playing = true, turn = 0;
  setInterval(() => {
    if (!playing || document.hidden || scrollY > top0 + span + H) return;
    turn++;
    views.forEach((v) => v.slides.forEach((set) => {
      if (!set.length) return;
      const n = turn % set.length;
      set.forEach((im, k) => { im.classList.toggle('was', im.classList.contains('on') && k !== n); im.classList.toggle('on', k === n); });
      // The next advert slides in, as on a real digital screen.
      if (v.shot.style.visibility === 'visible') set[n].animate?.([{ clipPath: 'inset(0 0 0 100%)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 1100, easing: 'cubic-bezier(.6,0,.2,1)' });
    }));
    chapters[0].classList.toggle('offer', $('.you', views[0].ad).classList.contains('on'));
  }, 4500);
  pause.addEventListener('click', () => { playing = !playing; pause.textContent = playing ? 'Pause screens' : 'Play screens'; });

  // The menu bar is clear over the story and white over the rest of the page.
  const bar = () => header.classList.toggle('over', scrollY < top0 + span + H - 76);
  addEventListener('scroll', bar, { passive: true });
  bar();

  // Prepare every picture early, so none is decoded in the middle of a move.
  views.forEach((v) => [v.photo, ...v.slides[0]].forEach((im) => im.decode().catch(() => {})));

  // Keyboard users: focusing a link moves the story to its chapter.
  [...views.map((v) => v.copy), finCopy].forEach((c, i) => c.addEventListener('focusin', (e) => {
    if (c.classList.contains('on') || !e.target.matches(':focus-visible')) return;
    scrollTo(0, top0 + ((i > LAST ? UNITS : i) / UNITS) * span);
  }));
}

// --- After the story: pictures open, services unfold, one campaign plays everywhere ---

// Turns a heading into a button that covers its block.
function press(h, fn) {
  const b = document.createElement('button');
  b.type = 'button';
  b.append(...h.childNodes);
  h.append(b);
  b.addEventListener('click', fn);
  return b;
}

// Runs once, when the element comes into view.
function seen(el, fn, part = 0.2) {
  new IntersectionObserver((e, o) => { if (e[e.length - 1].isIntersecting) { o.disconnect(); el.classList.add('in'); fn?.(); } }, { threshold: part }).observe(el);
}

const setRun = (v) => { run.on = v; run.tell.forEach((f) => f()); };
function pauser() {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'pauser';
  const name = () => { b.textContent = run.on ? 'Pause movement' : 'Play movement'; };
  b.addEventListener('click', () => setRun(!run.on));
  run.tell.push(name);
  name();
  return b;
}
// Calls fn every few seconds while the box is in view.
function auto(part, el, wait, fn) {
  let here = false, held = false, left = wait, last = performance.now();
  const mark = () => { left = wait; part.classList.toggle('play-on', run.on && here && !held); };
  run.tell.push(mark);
  new IntersectionObserver((e) => { here = e[e.length - 1].isIntersecting; mark(); }, { threshold: 0.4 }).observe(el);
  setInterval(() => {
    const t = performance.now(), d = t - last;
    last = t;
    if (!run.on || !here || held || document.hidden) return;
    left -= d;
    if (left <= 0) { left = wait; fn(); }
  }, 100);
  return { hold: (v) => { held = v; mark(); } };
}

// Prepares words, texts and figures for their entrance.
function entrances() {
  document.documentElement.classList.add('anim');
  const order = (list) => list.forEach((el, i) => el.style.setProperty('--i', i));
  const rise = (list) => { order(list); list.forEach((el) => el.classList.add('rise')); };
  $$('.flow h2').forEach((h) => {
    const words = h.textContent.split(' ').map((w) => { const m = document.createElement('span'), s = document.createElement('span'); m.className = 'mask'; s.textContent = w; m.append(s); return m; });
    order(words);
    h.replaceChildren(...words.flatMap((w, i) => (i ? [' ', w] : [w])));
  });
  $$('.head').forEach((h) => { rise($$('.intro > *', h)); seen(h, null, 0.35); });
  $$('.side .words').forEach((w) => { rise([...w.children]); seen(w, null, 0.3); });
  rise([...$$('.ask > p'), ...$('.ask form').children]);
  seen($('.ask'), null, 0.15);
  order($$('.panel'));
  order($$('.clients li'));
  seen($('.clients ul'), null, 0.4);
  seen($('.clients'), null, 0.4);

  const figures = $$('.facts dd');
  order($$('.facts dl > div'));
  const goal = figures.map((d) => +d.textContent);
  figures.forEach((d) => { d.textContent = 0; });
  seen($('.facts'), () => {
    const start = performance.now();
    const count = (t) => {
      let busy = false;
      figures.forEach((d, i) => {
        const p = clamp((t - start - i * 140) / 1800);
        d.textContent = Math.round(goal[i] * (1 - (1 - p) ** 4));
        if (p < 1) busy = true;
      });
      if (busy) requestAnimationFrame(count);
    };
    requestAnimationFrame(count);
  }, 0.25);
}

function sections() {
  if (!reduced) entrances();
  const opens = $$('[data-open]'), drifts = $$('.place img, .side > img'), links = $$('[data-menu] a:not(.nav-cta)'), parts = $$('.part');
  // Panels are watched by position, as the browser reports a fully covered panel as not visible.
  let waiting = $$('.panel');
  const paint = () => {
    const H = innerHeight;
    if (!reduced) {
      waiting = waiting.filter((p) => { const go = p.getBoundingClientRect().top < H * 0.82; if (go) p.classList.add('in'); return !go; });
      // The same move as the story: a picture starts inside the page and opens to the full window.
      const list = opens.map((el) => [el, el.getBoundingClientRect()]);
      list.forEach(([el, r]) => { if (r.bottom > -100 && r.top < H + 100) el.style.setProperty('--o', (1 - smooth(H * 0.16, H * 0.96, r.top)).toFixed(3)); });
      drifts.map((el) => [el, (el.closest('.place') || el.closest('.side')).getBoundingClientRect()]).forEach(([el, r]) => { if (r.bottom > 0 && r.top < H) el.style.setProperty('--p', clamp((r.top + r.height / 2 - H / 2) / H, -1, 1).toFixed(3)); });
    }
    const here = parts.filter((p) => p.getBoundingClientRect().top < H * 0.45).pop();
    links.forEach((a) => (here && a.getAttribute('href') === '#' + here.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  };
  addEventListener('scroll', paint, { passive: true });
  addEventListener('resize', paint);
  paint();

  // Services: the panels open in turn. Point at one, or select it, to open it. Phones show every service in full.
  const part = $('#services'), row = $('.panels'), panels = $$('.panel'), narrow = matchMedia('(max-width:820px)');
  let cur = 0;
  const open = (i) => {
    cur = i;
    panels.forEach((p, k) => {
      const on = narrow.matches || k === i;
      p.classList.toggle('on', on);
      buttons[k].setAttribute('aria-expanded', on);
      buttons[k].disabled = narrow.matches;
    });
  };
  const turns = reduced ? null : auto(part, row, 5500, () => { if (!narrow.matches) open((cur + 1) % panels.length); });
  if (!reduced) $('.intro', part).append(pauser());
  row.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') turns?.hold(true); });
  row.addEventListener('pointerleave', () => turns?.hold(false));
  row.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) turns?.hold(true); });
  row.addEventListener('focusout', () => turns?.hold(false));
  const buttons = panels.map((p, i) => {
    let wait;
    p.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') wait = setTimeout(open, 120, i); });
    p.addEventListener('pointerleave', () => clearTimeout(wait));
    return press($('h3', p), () => open(i));
  });
  narrow.addEventListener('change', () => open(0));
  open(0);
}

// Campaigns rise over the fixed headline, hold, then leave and show the headline again.
function campaigns() {
  const reel = $('.reel'), stage = $('.reel-stage'), small = innerWidth <= 820 ? '-s' : '';
  const items = $$('.campaign', reel).map((el) => ({ frame: $('.frame', el), about: $('.about', el), scene: null, i: +el.dataset.place, ad: el.dataset.ad }));
  const pic = (name) => { const im = new Image(); im.alt = ''; im.src = `img/${name}.webp`; im.decode().catch(() => {}); return im; };

  // The photo of the place, with the campaign's advert on the screen in it.
  const build = () => items.forEach((it) => {
    const { q, r } = SCENES[it.i], A = box(AW, AH), host = document.createElement('div'), photo = pic(['city', 'mall', 'road', 'live'][it.i] + small);
    const player = (end, cls) => { const el = document.createElement('div'); el.className = cls; el.append(pic('ad-' + it.ad + end)); return el; };
    const ad = player(small, 'play'), back = r && player('-r', 'play back');
    host.className = 'scene';
    photo.className = 'photo';
    if (back) back.style.clipPath = cutReflection(r);
    host.append(...(back ? [back] : []), ad, photo);
    it.frame.append(host);
    it.scene = host;
    new ResizeObserver(() => {
      const w = host.clientWidth, h = host.clientHeight, wide = w > h * 1.3, m = frame(it.i, w, h, wide ? 0.6 : 0.84, 0.46, wide ? 0.645 : 0.5);
      photo.style.transform = css(m);
      ad.style.transform = css(mul(m, quad(A, grow(q, 2.5))));
      if (back) back.style.transform = css(mul(m, quad(A, r)));
    }).observe(host);
  });
  new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { o.disconnect(); build(); if (!reduced) draw(cur); } }, { rootMargin: '900px' }).observe(reel);
  if (reduced) return;

  // Times are in screens of scrolling. The first campaign is already on its way when the section stops.
  const START = -0.06, IN = 0.65, HOLD = 0.5, OUT = 0.65, EVERY = 1.5, END = START + EVERY * (items.length - 1) + IN + HOLD;
  let H, top, high, span, cur = START;
  const aim = () => (-reel.getBoundingClientRect().top / span) * END;

  function draw(u) {
    items.forEach((it, k) => {
      const t = u - START - k * EVERY, into = clamp(t / IN), out = k < items.length - 1 ? clamp((t - IN - HOLD) / OUT) : 0;
      const on = t > 0 && out < 1, e = 1 - (1 - into) ** 1.6, o = out ** 1.6, mid = top + high / 2;
      it.frame.style.visibility = on ? 'visible' : 'hidden';
      it.about.style.opacity = on ? smooth(0.78, 1, into) * (1 - smooth(0, 0.3, out)) : 0;
      it.about.style.transform = `translateY(${((1 - smooth(0.6, 1, into)) * 70 - out * 160).toFixed(1)}px)`;
      if (!on) return;
      it.frame.style.transform = `translateY(${((1 - e) * (H + high / 4 - mid) - o * (mid + high / 4)).toFixed(2)}px) scale(${(lerp(0.5, 1, e) * lerp(1, 0.5, o)).toFixed(4)})`;
      // Inside the frame, the view opens while the picture grows, then keeps moving slowly closer.
      if (it.scene) it.scene.style.transform = `scale(${(1 + 0.5 * (1 - e + o) + 0.06 * clamp((t - IN) / HOLD)).toFixed(4)})`;
    });
  }
  const refresh = () => {
    const f = items[0].frame;
    H = stage.clientHeight; top = f.offsetTop; high = f.offsetHeight; span = reel.offsetHeight - H;
    draw((cur = aim()));
  };
  new ResizeObserver(refresh).observe(stage);
  refresh();
  loop(stage, (t, dt) => {
    const to = aim();
    if (to === cur) return;
    cur = Math.abs(to - cur) > 1.2 ? to : lerp(cur, to, 1 - Math.exp(-dt * 6.5));
    if (Math.abs(to - cur) < 0.0005) cur = to;
    draw(cur);
  });
}

// The visitor's own name on a screen, in three places.
function preview() {
  const fig = $('.mock'), sheet = $('.sheet'), mirror = $('.mirror'), word = $('p', sheet), img = $('img', fig), form = $('[data-enquiry]');
  const input = form.elements.organization, photos = ['city', 'mall', 'road'];
  let scene = 2;
  const write = () => {
    const owner = form.elements.path.value === 'owner';
    word.textContent = input.value.trim() || (owner ? 'Your place here' : 'Your brand here');
    let size = 250;
    do { size -= 10; word.style.fontSize = size + 'px'; } while (size > 60 && (word.scrollHeight > 520 || word.scrollWidth > word.clientWidth + 1 || (word.offsetHeight > size * 2.2)));
  };
  const place = () => {
    const { q, r } = SCENES[scene], sw = [1080, 1200, 1400][scene], m = frame(scene, fig.clientWidth, fig.clientHeight, 0.86, 0.45);
    img.style.transform = css(m);
    sheet.style.width = sw + 'px';
    sheet.style.transform = css(mul(m, quad(box(sw, AH), grow(q, 2.5))));
    mirror.hidden = !r;
    if (r) mirror.style.transform = css(mul(m, quad(box(AW, AH), r)));
  };
  const load = () => { img.src = `img/${photos[scene]}${innerWidth <= 820 ? '-s' : ''}.webp`; place(); write(); };
  new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { o.disconnect(); load(); } }, { rootMargin: '800px' }).observe(fig);
  new ResizeObserver(place).observe(fig);
  // The billboard lights up, then the words appear letter by letter.
  let typing;
  const now = () => { clearInterval(typing); write(); };
  if (!reduced) seen(fig, () => {
    if (input.value) return;
    const letters = [...word.textContent].map((c) => { const s = document.createElement('span'); s.textContent = c; s.style.opacity = 0; return s; });
    let i = -9;
    word.replaceChildren(...letters);
    typing = setInterval(() => { if (i >= letters.length) return now(); if (i >= 0) letters[i].style.opacity = 1; i++; }, 75);
  }, 0.45);
  input.addEventListener('input', now);
  form.addEventListener('change', now);
  $$('.places input').forEach((i) => i.addEventListener('change', () => { scene = +i.value; load(); }));
  write();
  document.fonts?.ready.then(() => { if (!word.firstElementChild) write(); });
}
