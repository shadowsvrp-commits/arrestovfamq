import '@fontsource-variable/manrope';
import '@fontsource-variable/unbounded';
import '@shader/brand/tokens.css';
import './site.css';

// Где лежат сборки. Поменяйте, если репозиторий называется иначе.
const RELEASES = import.meta.env.VITE_RELEASES_URL || 'https://github.com/shadowsvrp-commits/shader/releases/latest';
const ISSUES = import.meta.env.VITE_ISSUES_URL || 'https://github.com/shadowsvrp-commits/shader/issues';

for (const a of document.querySelectorAll('[data-href="releases"]')) a.href = RELEASES;
for (const a of document.querySelectorAll('[data-href="issues"]')) a.href = ISSUES;

// Кнопка «Скачать» подстраивается под систему посетителя
const ua = navigator.userAgent;
// Телефоны и планшеты (в том числе iPhone с «Mac OS X» в строке) — не подсказываем систему: сборки только для компьютеров
const mobile = /Android|iPhone|iPad|iPod|Mobile/.test(ua);
const os = mobile ? null : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : null;
for (const el of document.querySelectorAll('[data-os-label]')) if (os) el.textContent = `Скачать для ${os}`;
for (const card of document.querySelectorAll('[data-os]')) if (card.dataset.os === os) card.setAttribute('data-mine', '');

// Меню на телефоне
const toggle = document.querySelector('.menu-toggle');
const nav = document.querySelector('.top__nav');
toggle?.addEventListener('click', () => {
  const open = nav.toggleAttribute('data-open');
  toggle.setAttribute('aria-expanded', String(open));
});
nav?.addEventListener('click', (e) => {
  if (e.target instanceof HTMLAnchorElement) {
    nav.removeAttribute('data-open');
    toggle?.setAttribute('aria-expanded', 'false');
  }
});

// Плавное появление блоков (кроме режима «меньше движения»)
if (!matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting) (e.target.setAttribute('data-shown', ''), io.unobserve(e.target));
    },
    { rootMargin: '0px 0px -8% 0px' },
  );
  for (const el of document.querySelectorAll('.reveal')) io.observe(el);
} else for (const el of document.querySelectorAll('.reveal')) el.setAttribute('data-shown', '');

for (const el of document.querySelectorAll('[data-year]')) el.textContent = String(new Date().getFullYear());
