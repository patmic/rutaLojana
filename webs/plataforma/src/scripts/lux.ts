/**
 * The motion layer, about 1 KB: blocks marked [data-r] get `.in` once, when they reach the screen;
 * [data-progress] receives how far the page is (--p, 0 to 1); and .fine-pointer elements marked
 * [data-lean] follow the mouse a little. Everything visible is CSS, in lux.css and in each theme.
 */
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

if (!calm) {
  const show = (el: Element) => {
    const img = el.querySelector('img');
    // A late photo is revealed when it has arrived, never as an empty box that pops.
    if (!img || img.complete) return el.classList.add('in');
    const done = () => el.classList.add('in');
    img.addEventListener('load', done, { once: true });
    img.addEventListener('error', done, { once: true });
    setTimeout(done, 1600);
  };
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); show(e.target); } }),
    // Threshold 0: a block that starts almost fully clipped only ever shows a sliver of itself.
    { rootMargin: '0px 0px -10% 0px', threshold: 0 },
  );
  document.querySelectorAll('[data-r]').forEach((el) => io.observe(el));

  // Photos are fetched one screen before they are needed, so they are ready when their turn comes.
  const ahead = new IntersectionObserver(
    (entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      ahead.unobserve(e.target);
      e.target.querySelectorAll<HTMLImageElement>('.frame > img[loading="lazy"]').forEach((img) => (img.loading = 'eager'));
    }),
    { rootMargin: '90% 0px' },
  );
  document.querySelectorAll('main > section').forEach((s) => ahead.observe(s));
}

const meters = document.querySelectorAll<HTMLElement>('[data-progress]');
if (meters.length) {
  let queued = false;
  const update = () => {
    queued = false;
    const p = Math.min(1, Math.max(0, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)));
    meters.forEach((m) => {
      m.style.setProperty('--p', p.toFixed(4));
      m.dispatchEvent(new CustomEvent('progress', { detail: p }));
    });
  };
  const ask = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener('scroll', ask, { passive: true });
  addEventListener('resize', ask);
  update();
}

if (!calm && matchMedia('(hover: hover) and (pointer: fine)').matches) {
  document.querySelectorAll<HTMLElement>('[data-lean]').forEach((el) => {
    let x = 0, y = 0, tx = 0, ty = 0, raf = 0;
    const strength = Number(el.dataset.lean) || 14;
    const step = () => {
      x += (tx - x) * 0.08; y += (ty - y) * 0.08;
      el.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`;
      raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.05 ? requestAnimationFrame(step) : 0;
    };
    (el.closest('section') ?? document.body).addEventListener('pointermove', (e) => {
      const ev = e as PointerEvent;
      tx = (ev.clientX / innerWidth - 0.5) * strength;
      ty = (ev.clientY / innerHeight - 0.5) * strength;
      if (!raf) raf = requestAnimationFrame(step);
    });
  });
}
