// ============================================================
// AeroSim — About page behaviour
// Content itself is server-rendered (Flask + Jinja from
// about_data.json), so this file only handles interactivity:
// scroll-reveal animation, smooth scrolling, mobile nav, and
// the dynamic year/version in the footer.
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
  initMobileNav();
  initFooterMeta();
  initSmoothScroll();
  initRevealOnScroll();
});

/* ----------------------------------------------------------
   Mobile nav
---------------------------------------------------------- */
function initMobileNav() {
  const toggle = document.getElementById('navToggle');
  const nav = document.getElementById('mainNav');
  if (!toggle || !nav) return;
  toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
  });
}

/* ----------------------------------------------------------
   Dynamic year / version in the footer
---------------------------------------------------------- */
function initFooterMeta() {
  const VERSION = '1.0.0';
  const yearEl = document.getElementById('footerYear');
  const versionEl = document.getElementById('footerVersion');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());
  if (versionEl) versionEl.textContent = VERSION;
}

/* ----------------------------------------------------------
   Smooth scrolling for any in-page anchor links
---------------------------------------------------------- */
function initSmoothScroll() {
  document.querySelectorAll('a[href^="#"]').forEach(link => {
    link.addEventListener('click', (e) => {
      const targetId = link.getAttribute('href').slice(1);
      const target = targetId ? document.getElementById(targetId) : null;
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

/* ----------------------------------------------------------
   Fade-and-rise reveal animation as each section scrolls
   into view, using IntersectionObserver so it's cheap even
   with many sections on the page.
---------------------------------------------------------- */
function initRevealOnScroll() {
  const sections = document.querySelectorAll('.reveal');
  if (!sections.length) return;

  if (!('IntersectionObserver' in window)) {
    sections.forEach(el => el.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

  sections.forEach(el => observer.observe(el));
}
