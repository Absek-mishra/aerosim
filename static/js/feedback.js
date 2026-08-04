// ============================================================
// AeroSim — Feedback page behaviour
// Handles client-side validation, submitting the form via fetch
// (no page reload), and showing the success popup. Flask does
// the authoritative validation + SQLite storage server-side.
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
  initMobileNav();
  initFooterMeta();
  initCharCount();
  initForm();
  initPopupClose();
});

/* ----------------------------------------------------------
   Shared shell behaviour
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

function initFooterMeta() {
  const VERSION = '1.0.0';
  const yearEl = document.getElementById('footerYear');
  const versionEl = document.getElementById('footerVersion');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());
  if (versionEl) versionEl.textContent = VERSION;
}

/* ----------------------------------------------------------
   Live character count for the message textarea
---------------------------------------------------------- */
function initCharCount() {
  const textarea = document.getElementById('fieldMessage');
  const counter = document.getElementById('messageCharCount');
  if (!textarea || !counter) return;
  textarea.addEventListener('input', () => {
    counter.textContent = textarea.value.length;
  });
}

/* ----------------------------------------------------------
   Form validation + submission
---------------------------------------------------------- */
function initForm() {
  const form = document.getElementById('feedbackForm');
  const submitBtn = document.getElementById('submitBtn');
  const submitBtnLabel = document.getElementById('submitBtnLabel');
  const submitError = document.getElementById('submitError');
  if (!form) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors();

    const payload = {
      name: document.getElementById('fieldName').value.trim(),
      email: document.getElementById('fieldEmail').value.trim(),
      type: document.getElementById('fieldType').value,
      subject: document.getElementById('fieldSubject').value.trim(),
      message: document.getElementById('fieldMessage').value.trim(),
    };

    const clientErrors = validateClientSide(payload);
    if (Object.keys(clientErrors).length > 0) {
      showErrors(clientErrors);
      return;
    }

    submitBtn.disabled = true;
    submitBtnLabel.textContent = 'Submitting…';

    try {
      const res = await fetch('/api/feedback/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        showErrors(data.errors || {});
        submitError.textContent = data.errors ? '' : 'Something went wrong. Please try again.';
        return;
      }

      showSuccessPopup(data.message);
      form.reset();
      document.getElementById('messageCharCount').textContent = '0';
    } catch (err) {
      console.error('[AeroSim] Feedback submission failed:', err);
      submitError.textContent = 'Could not reach the server. Please check your connection and try again.';
    } finally {
      submitBtn.disabled = false;
      submitBtnLabel.textContent = 'Submit Feedback';
    }
  });
}

function validateClientSide(payload) {
  const errors = {};
  if (!payload.subject) errors.subject = 'Subject is required.';
  if (!payload.message) errors.message = 'Feedback description is required.';
  if (payload.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(payload.email)) {
    errors.email = "That doesn't look like a valid email address.";
  }
  return errors;
}

function showErrors(errors) {
  Object.entries(errors).forEach(([field, message]) => {
    const errorEl = document.getElementById(`error${capitalize(field)}`);
    const inputEl = document.getElementById(`field${capitalize(field)}`);
    if (errorEl) errorEl.textContent = message;
    if (inputEl) inputEl.closest('.field-group')?.classList.add('has-error');
  });
}

function clearErrors() {
  document.querySelectorAll('.field-error').forEach(el => { el.textContent = ''; });
  document.querySelectorAll('.field-group.has-error').forEach(el => el.classList.remove('has-error'));
  document.getElementById('submitError').textContent = '';
}

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/* ----------------------------------------------------------
   Success popup
---------------------------------------------------------- */
function showSuccessPopup(message) {
  const overlay = document.getElementById('popupOverlay');
  const textEl = document.getElementById('popupText');
  if (message && textEl) textEl.textContent = message;
  if (overlay) {
    overlay.hidden = false;
    document.body.style.overflow = 'hidden';
  }
}

function initPopupClose() {
  const overlay = document.getElementById('popupOverlay');
  const closeBtn = document.getElementById('popupCloseBtn');
  if (!overlay || !closeBtn) return;

  const close = () => {
    overlay.hidden = true;
    document.body.style.overflow = '';
  };

  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !overlay.hidden) close(); });
}
