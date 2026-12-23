// Investor FAQ: one answer open at a time. The markup ships open, so it stays readable without JS.
const buttons = document.querySelectorAll('.accordion-button');

function setOpen(button, open) {
    button.setAttribute('aria-expanded', String(open));
    document.getElementById(button.getAttribute('aria-controls')).classList.toggle('is-closed', !open);
}

buttons.forEach((button) => {
    setOpen(button, false);
    button.addEventListener('click', () => {
        const open = button.getAttribute('aria-expanded') !== 'true';
        buttons.forEach((other) => setOpen(other, other === button && open));
    });
});

// Fade cards in as they scroll into view
if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(({ isIntersecting, target }) => {
            if (!isIntersecting) return;
            observer.unobserve(target);
            target.classList.remove('reveal-pending');
            // Hand the transition back to the card's own hover effect
            setTimeout(() => target.classList.remove('reveal'), 700);
        });
    }, { threshold: 0.1, rootMargin: '0px 0px -50px 0px' });

    document.querySelectorAll('.metric-card, .timeline-item').forEach((el) => {
        el.classList.add('reveal', 'reveal-pending');
        observer.observe(el);
    });
}
