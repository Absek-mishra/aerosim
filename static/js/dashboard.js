document.addEventListener('DOMContentLoaded', () => {
  initMobileNav();
  initNavActiveState();
  initStatCounters();
  initQuickAccessButtons();
  initFooterMeta();
});

function initMobileNav() {
  const toggle = document.getElementById('navToggle');
  const nav = document.getElementById('mainNav');

  if (!toggle || !nav) return;

  toggle.addEventListener('click', () => {
    const isOpen = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(isOpen));
    toggle.classList.toggle('is-active', isOpen);
  });

  nav.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', () => {
      nav.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    });
  });
}

function initNavActiveState() {
  const links = document.querySelectorAll('.nav-link');

  links.forEach(link => {
    link.addEventListener('click', () => {
      links.forEach(l => l.classList.remove('active'));
      link.classList.add('active');
    });
  });
}

function initStatCounters() {
  const counters = document.querySelectorAll('[data-count-to]');

  if (!counters.length) return;

  const animateCount = (el) => {
    const target = parseInt(el.dataset.countTo, 10) || 0;
    const duration = 900;
    const start = performance.now();

    const step = (now) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const value = Math.round(eased * target);

      el.textContent = String(value).padStart(2, '0');

      if (progress < 1) {
        requestAnimationFrame(step);
      }
    };

    requestAnimationFrame(step);
  };

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        animateCount(entry.target);
        observer.unobserve(entry.target);
      }
    });
  }, {
    threshold: 0.5
  });

  counters.forEach(el => observer.observe(el));
}

function initQuickAccessButtons() {
  const routes = {
    "start-simulation": "/simulator",
    "formula-library": "/formulas",
    "learn-aero": "/learn",
    "about-project": "/about"
  };

  document.querySelectorAll('.qa-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.action;
      const destination = routes[action];

      if (destination) {
        window.location.href = destination;
      }
    });
  });
}

function initFooterMeta() {
  const VERSION = "1.3.0";

  const yearEl = document.getElementById("footerYear");
  const versionEl = document.getElementById("footerVersion");

  if (yearEl) {
    yearEl.textContent = new Date().getFullYear();
  }

  if (versionEl) {
    versionEl.textContent = VERSION;
  }
}