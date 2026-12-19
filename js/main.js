/* ==========================================================
   SOBEJAN SRIKANTHAN — Portfolio Script
   ========================================================== */

document.addEventListener('DOMContentLoaded', () => {

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const prefersReducedMotion = () => reducedMotionQuery.matches;

    /* --------------------------------------------------
       NAV — scroll background + hamburger toggle
       -------------------------------------------------- */
    const nav = document.getElementById('nav');
    const menuToggle = document.getElementById('menuToggle');
    const menuOverlay = document.getElementById('menuOverlay');

    const heroSection = document.getElementById('hero');
    const handleNavScroll = () => {
        const scrollY = window.scrollY || document.documentElement.scrollTop;
        const heroBottom = heroSection ? heroSection.offsetTop + heroSection.offsetHeight : 300;
        nav.classList.toggle('scrolled', scrollY > heroBottom - 100);
    };
    window.addEventListener('scroll', handleNavScroll, { passive: true });
    handleNavScroll();

    // Content behind the open menu is made inert so keyboard focus stays in the menu.
    const pageRegions = [document.getElementById('main'), document.getElementById('footer')]
        .filter(Boolean);
    const firstMenuLink = menuOverlay.querySelector('a');

    const setMenuOpen = (isOpen) => {
        menuOverlay.classList.toggle('active', isOpen);
        menuToggle.classList.toggle('active', isOpen);
        menuToggle.setAttribute('aria-expanded', String(isOpen));
        menuToggle.setAttribute('aria-label', isOpen ? 'Close menu' : 'Open menu');
        menuOverlay.inert = !isOpen;
        pageRegions.forEach(region => { region.inert = isOpen; });
        document.body.style.overflowY = isOpen ? 'hidden' : '';
        if (isOpen && firstMenuLink) firstMenuLink.focus({ preventScroll: true });
    };

    const isMenuOpen = () => menuOverlay.classList.contains('active');

    menuToggle.addEventListener('click', () => setMenuOpen(!isMenuOpen()));

    document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !isMenuOpen()) return;
        setMenuOpen(false);
        menuToggle.focus();
    });

    menuOverlay.querySelectorAll('a').forEach(link => {
        link.addEventListener('click', () => setMenuOpen(false));
    });


    /* --------------------------------------------------
       SMOOTH SCROLL for anchor links
       -------------------------------------------------- */
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            const targetId = this.getAttribute('href');
            if (targetId === '#') return;
            const target = document.querySelector(targetId);
            if (!target) return;
            e.preventDefault();
            target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
        });
    });


    /* --------------------------------------------------
       SCROLL REVEAL ANIMATION
       -------------------------------------------------- */
    const revealElements = document.querySelectorAll(
        '.about__story, .about__stat, .skills__category, .projects__card, .certifications__card, .contact__content'
    );

    // Without IntersectionObserver, everything simply stays visible.
    if ('IntersectionObserver' in window) {
        // Make sure nothing stays hidden when the page is printed or saved as PDF.
        window.addEventListener('beforeprint', () => {
            revealElements.forEach(el => el.classList.add('revealed'));
        });

        const revealObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('revealed');
                    revealObserver.unobserve(entry.target);
                }
            });
        }, {
            threshold: 0.15,
            rootMargin: '0px 0px -60px 0px'
        });

        revealElements.forEach(el => {
            el.classList.add('reveal-on-scroll');
            revealObserver.observe(el);
        });
    }


    /* --------------------------------------------------
       ACTIVE NAV SECTION TRACKING
       -------------------------------------------------- */
    const sections = document.querySelectorAll('section[id]');
    const menuLinks = document.querySelectorAll('.menu-overlay__link');

    const sectionObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                const id = entry.target.id;
                menuLinks.forEach(link => {
                    link.style.color = link.getAttribute('href') === `#${id}`
                        ? '#64ffda'
                        : '';
                });
            }
        });
    }, {
        threshold: 0.3,
        rootMargin: '-80px 0px -40% 0px'
    });

    sections.forEach(section => sectionObserver.observe(section));


    /* --------------------------------------------------
       TERMINAL CURSOR BLINK
       -------------------------------------------------- */
    const CURSOR_BLINK_MS = 530;
    const cursors = document.querySelectorAll('.hero__cursor');
    let visible = true;
    setInterval(() => {
        // With reduced motion the cursor simply stays visible.
        visible = prefersReducedMotion() ? true : !visible;
        cursors.forEach(c => {
            c.style.opacity = visible ? '1' : '0';
        });
    }, CURSOR_BLINK_MS);

});
