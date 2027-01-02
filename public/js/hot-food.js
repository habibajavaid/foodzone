// Light "fresh and hot" effect for a food photo: tilt, steam and a circling glow.
// CSS and a few lines of JavaScript only, no 3D library.
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

export function makeHot(frame) {
  if (!frame || frame.classList.contains('hot-food')) return;
  frame.classList.add('hot-food');

  // Starting from the clock keeps the steam smooth when a page redraws itself.
  frame.style.setProperty('--clock', `${-((Date.now() / 1000) % 60)}s`);

  const effect = document.createElement('span');
  effect.className = 'hot-fx';
  effect.setAttribute('aria-hidden', 'true');
  effect.innerHTML = '<i class="hot-glow"></i><i class="steam"></i><i class="steam"></i><i class="steam"></i>';
  frame.appendChild(effect);

  frame.addEventListener('pointermove', (event) => {
    if (calm.matches) return;
    const box = frame.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.5;
    frame.style.setProperty('--rx', `${(-y * 12).toFixed(1)}deg`);
    frame.style.setProperty('--ry', `${(x * 12).toFixed(1)}deg`);
  });
  frame.addEventListener('pointerleave', () => {
    frame.style.setProperty('--rx', '0deg');
    frame.style.setProperty('--ry', '0deg');
  });
}