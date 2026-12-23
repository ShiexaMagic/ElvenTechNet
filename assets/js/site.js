(() => {
  'use strict';

  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function loadScript(src, attributes = {}) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      Object.assign(script, attributes);
      script.src = src;
      script.onload = resolve;
      script.onerror = () => { script.remove(); reject(new Error(`Could not load ${src}`)); };
      document.head.append(script);
    });
  }

  // Mobile menu
  const menuButton = document.getElementById('mobile-menu-button');
  const menu = document.getElementById('mobile-menu');
  function toggleMenu(open) {
    menu.classList.toggle('active', open);
    menuButton.setAttribute('aria-expanded', String(open));
  }
  menuButton.addEventListener('click', () => toggleMenu(!menu.classList.contains('active')));
  document.addEventListener('click', (e) => {
    if (e.target.closest('#mobile-menu a') || !e.target.closest('header')) toggleMenu(false);
  });

  // Modals: everything behind an open modal is inert, which also keeps focus inside it.
  // reCAPTCHA adds its challenge to <body>, outside these elements, so it stays usable.
  const background = $$('body > header, body > main, body > footer, .skip-link');
  let openModal = null;
  let opener = null;

  function showModal(modal) {
    opener = document.activeElement;
    openModal = modal;
    modal.classList.remove('hidden');
    document.documentElement.classList.add('modal-open');
    background.forEach((el) => { el.inert = true; });
    modal.focus();
    $$('[data-recaptcha]', modal).forEach(loadCaptcha);
  }
  function closeModal() {
    if (!openModal) return;
    openModal.classList.add('hidden');
    openModal = null;
    document.documentElement.classList.remove('modal-open');
    background.forEach((el) => { el.inert = false; });
    opener?.focus({ preventScroll: true });
  }
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-open]');
    if (trigger) showModal(document.getElementById(trigger.dataset.open));
    else if (openModal && (e.target === openModal || e.target.closest('[data-close]'))) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (openModal) closeModal();
    else if (menu.classList.contains('active')) { toggleMenu(false); menuButton.focus(); }
  });

  // reCAPTCHA: loaded when a form is about to be used
  let captchaApi;
  const captchaIds = new Map();
  function captchaReady() {
    captchaApi ??= loadScript('https://www.google.com/recaptcha/api.js?render=explicit')
      .then(() => new Promise((resolve) => window.grecaptcha.ready(resolve)))
      .catch((error) => { captchaApi = undefined; throw error; });
    return captchaApi;
  }
  async function loadCaptcha(box) {
    try {
      await captchaReady();
      if (!captchaIds.has(box)) captchaIds.set(box, window.grecaptcha.render(box, {
        sitekey: box.dataset.recaptcha,
        size: box.clientWidth < 304 ? 'compact' : 'normal',
      }));
    } catch {
      // Blocked or offline: submitting the form retries and explains.
    }
  }

  // Forms
  const CONTACT = 'info@elventech.net';
  function setStatus(form, text) {
    const status = form.querySelector('[data-form-status]');
    status.classList.toggle('hidden', !text);
    status.replaceChildren(text ?? '');
    return status;
  }
  // Delivery problems never lose the message: offer it as a prefilled email.
  function offerEmail(form, reason) {
    const body = [...new FormData(form)]
      .filter(([key, value]) => value && key !== 'website' && key !== 'g-recaptcha-response')
      .map(([key, value]) => `${key.replace('_', ' ')}: ${value}`).join('\n');
    const link = document.createElement('a');
    link.href = `mailto:${CONTACT}?subject=${encodeURIComponent('Website request')}&body=${encodeURIComponent(body.slice(0, 1500))}`;
    link.className = 'font-semibold underline';
    link.textContent = `email us at ${CONTACT}`;
    setStatus(form, `${reason} Please try again, or `).append(link, '.');
  }
  function clearErrors(form) {
    setStatus(form, null);
    $$('.field-error', form).forEach((el) => el.remove());
    $$('[aria-invalid]', form).forEach((el) => { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); });
  }
  function showFieldErrors(form, fields) {
    const inputs = Object.entries(fields).flatMap(([name, message]) => {
      const input = form.elements[name];
      if (!input) return [];
      const error = document.createElement('p');
      error.id = `${input.id}-error`;
      error.className = 'field-error';
      error.textContent = message;
      input.after(error);
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', error.id);
      return [input];
    });
    setStatus(form, 'Please check the highlighted fields.');
    inputs[0]?.focus();
  }

  $$('form[data-form]').forEach((form) => {
    const box = form.querySelector('[data-recaptcha]');
    const button = form.querySelector('[type="submit"]');
    form.addEventListener('focusin', () => loadCaptcha(box), { once: true });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (button.disabled) return;
      clearErrors(form);
      const label = button.textContent;
      button.disabled = true;
      button.textContent = 'Sending…';
      try {
        await loadCaptcha(box);
        if (!captchaIds.has(box)) {
          offerEmail(form, 'The reCAPTCHA check could not load. An ad blocker may be blocking it.');
          return;
        }
        const recaptcha = window.grecaptcha.getResponse(captchaIds.get(box));
        if (!recaptcha) {
          setStatus(form, 'Please complete the reCAPTCHA check.');
          return;
        }
        const { 'g-recaptcha-response': _, ...fields } = Object.fromEntries(new FormData(form));
        const response = await fetch(form.action, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...fields, recaptcha }),
        });
        const result = await response.json().catch(() => ({}));
        if (response.ok && result.ok) {
          const done = document.createElement('div');
          done.className = 'py-8 text-center';
          done.tabIndex = -1;
          done.setAttribute('role', 'status');
          const title = document.createElement('h3');
          title.className = 'mb-2 text-2xl font-bold text-gray-800';
          title.textContent = 'Thank You!';
          const text = document.createElement('p');
          text.className = 'text-gray-600';
          text.textContent = form.dataset.success;
          done.append(title, text);
          form.replaceWith(done);
          done.focus();
          return;
        }
        if (result.error === 'validation') { showFieldErrors(form, result.fields); return; }
        if (result.error === 'rate_limited') { offerEmail(form, 'Too many requests from your network.'); return; }
        window.grecaptcha.reset(captchaIds.get(box)); // tokens are single-use
        if (result.error === 'captcha') setStatus(form, 'The reCAPTCHA check expired. Please complete it again.');
        else offerEmail(form, `Your message could not be sent (${result.code ?? result.error ?? response.status}).`);
      } catch {
        offerEmail(form, 'Your message could not be sent.');
      } finally {
        button.disabled = false;
        button.textContent = label;
      }
    });
  });

  // 3D scenes: 4+ MB, so only on larger screens once visible, or on request
  const SPLINE = 'https://unpkg.com/@splinetool/viewer@1.9.28/build/spline-viewer.js';
  const SPLINE_INTEGRITY = 'sha384-jpR6X5WKyzp8S5WGK4wtWgcz8b5tVt6u+abWnzzu3Dz+qsbf+VpzR11+inpFIhJ8';
  let spline;
  async function loadScene(scene) {
    if (scene.dataset.loading) return;
    scene.dataset.loading = 'true';
    const button = scene.querySelector('button');
    button.textContent = 'Loading…';
    try {
      spline ??= loadScript(SPLINE, { type: 'module', crossOrigin: 'anonymous', integrity: SPLINE_INTEGRITY });
      await spline;
      const viewer = document.createElement('spline-viewer');
      viewer.setAttribute('loading-anim-type', 'spinner-small-light');
      viewer.addEventListener('load-complete', () => scene.querySelector('picture')?.remove(), { once: true });
      viewer.setAttribute('url', scene.dataset.scene);
      scene.append(viewer);
      button.remove();
    } catch {
      spline = undefined;
      delete scene.dataset.loading;
      button.textContent = 'View in 3D';
    }
  }
  const autoLoad = matchMedia('(min-width: 768px)').matches && !reducedMotion && !navigator.connection?.saveData;
  const sceneObserver = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      sceneObserver.unobserve(target);
      loadScene(target);
    }
  }, { threshold: 0.2 });
  $$('.scene').forEach((scene) => {
    scene.querySelector('button').addEventListener('click', () => loadScene(scene));
    if (autoLoad) sceneObserver.observe(scene);
  });

  // Background grid: squares fade in and out at random cells while their section is on screen
  if (!reducedMotion) {
    const CELL = 40;
    const gridObserver = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target, boundingClientRect: { width, height } } of entries) {
        target.classList.toggle('in-view', isIntersecting);
        const group = target.querySelector('.grid-squares');
        if (!isIntersecting || group.childElementCount) continue;
        const move = (rect) => {
          rect.setAttribute('x', Math.floor(Math.random() * (width / CELL)) * CELL + 1);
          rect.setAttribute('y', Math.floor(Math.random() * (height / CELL)) * CELL + 1);
        };
        for (let i = 0; i < 30; i++) {
          const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
          rect.setAttribute('class', 'grid-square');
          rect.setAttribute('width', CELL - 1);
          rect.setAttribute('height', CELL - 1);
          rect.style.animationDelay = `${i * 0.15}s`;
          rect.style.animationDuration = `${4 + Math.random() * 2}s`;
          rect.addEventListener('animationiteration', () => move(rect));
          move(rect);
          group.append(rect);
        }
      }
    });
    $$('.animated-grid-pattern').forEach((grid) => gridObserver.observe(grid));
  }

  // Image preview that follows the mouse over [data-preview] links and buttons
  if (matchMedia('(hover: hover)').matches) {
    const preview = document.createElement('div');
    preview.id = 'hover-preview';
    preview.setAttribute('aria-hidden', 'true');
    const img = document.createElement('img');
    img.alt = '';
    preview.append(img);
    document.body.append(preview);
    const place = (e) => {
      const { offsetWidth: w, offsetHeight: h } = preview;
      const top = e.clientY - h - 20;
      preview.style.left = `${Math.max(0, Math.min(e.clientX - w / 2, innerWidth - w))}px`;
      preview.style.top = `${top < 0 ? e.clientY + 20 : top}px`;
    };
    $$('[data-preview]').forEach((el) => {
      el.addEventListener('mouseenter', (e) => { img.src = el.dataset.preview; place(e); preview.classList.add('visible'); });
      el.addEventListener('mousemove', place);
      el.addEventListener('mouseleave', () => preview.classList.remove('visible'));
      el.addEventListener('click', () => preview.classList.remove('visible'));
    });
  }
})();
