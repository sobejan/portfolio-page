/* ==========================================================
   SOBEJAN SRIKANTHAN — Portfolio Script
   ========================================================== */

document.addEventListener('DOMContentLoaded', () => {

    // Footer year: markup holds a static fallback, JS keeps it current.
    const currentYear = String(new Date().getFullYear());
    document.querySelectorAll('[data-year]').forEach(el => { el.textContent = currentYear; });

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const prefersReducedMotion = () => reducedMotionQuery.matches;
    const RESPLIT_DEBOUNCE_MS = 150;
    const originalLineMarkup = new Map();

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

    // Inline links take over from 700px up; don't leave the overlay open behind them.
    const inlineNavQuery = window.matchMedia('(min-width: 700px)');
    inlineNavQuery.addEventListener('change', (e) => {
        if (e.matches && isMenuOpen()) setMenuOpen(false);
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
        '.about__story, .about__next, .about__lab, .skills__category, .route, .certifications__head, .track, .contact__content'
    );
    const lineRevealElements = [...document.querySelectorAll('[data-reveal-lines]')];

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
                    if (entry.target.hasAttribute('data-reveal-lines')) restoreAfterReveal(entry.target);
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

        // Line-by-line reveal is motion only: with reduced motion the text stays as written.
        if (!prefersReducedMotion()) {
            window.addEventListener('beforeprint', () => {
                lineRevealElements.forEach(el => el.classList.add('revealed'));
            });
            lineRevealElements.forEach(el => revealObserver.observe(el));
            document.fonts.ready.then(() => lineRevealElements.forEach(splitLines));
            window.addEventListener('resize', debounce(resplitUnrevealed, RESPLIT_DEBOUNCE_MS));
        }
    }


    /* --------------------------------------------------
       LINE REVEAL — wraps each rendered line of [data-reveal-lines]
       in a mask so CSS can slide it up. The original markup is put
       back once the reveal ends, so later reflows stay natural.
       -------------------------------------------------- */
    function debounce(fn, ms) {
        let timer;
        return (...args) => {
            clearTimeout(timer);
            timer = setTimeout(() => fn(...args), ms);
        };
    }

    function snapshotNodes(el) {
        return [...el.childNodes].map(node => node.cloneNode(true));
    }

    function restoreOriginal(el) {
        el.replaceChildren(...originalLineMarkup.get(el).map(node => node.cloneNode(true)));
        el.classList.remove('is-split');
    }

    // Wrap every word in a span, in place, so the browser's own line breaks can be read.
    // Words inside a styled child (e.g. the accent phrase) carry that child's class.
    function wrapWords(el) {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        const textNodes = [];
        while (walker.nextNode()) textNodes.push(walker.currentNode);

        let hasSpaceBefore = false;
        textNodes.forEach(node => {
            const inheritedClass = node.parentElement === el ? '' : node.parentElement.className;
            const fragment = document.createDocumentFragment();
            node.textContent.split(/(\s+)/).filter(Boolean).forEach(part => {
                if (/^\s+$/.test(part)) {
                    hasSpaceBefore = true;
                    fragment.append(part);
                    return;
                }
                const word = document.createElement('span');
                word.dataset.word = '';
                word.dataset.space = hasSpaceBefore ? '1' : '';
                if (inheritedClass) word.className = inheritedClass;
                word.textContent = part;
                fragment.append(word);
                hasSpaceBefore = false;
            });
            node.replaceWith(fragment);
        });
        return [...el.querySelectorAll('[data-word]')];
    }

    function groupByLine(words) {
        return words.reduce((lines, word) => {
            const last = lines[lines.length - 1];
            if (last && Math.abs(last.top - word.offsetTop) < 2) {
                return [...lines.slice(0, -1), { top: last.top, words: [...last.words, word] }];
            }
            return [...lines, { top: word.offsetTop, words: [word] }];
        }, []);
    }

    function buildLine(line, index, lines) {
        const mask = document.createElement('span');
        const inner = document.createElement('span');
        mask.className = 'line-mask';
        inner.className = 'line';
        inner.style.setProperty('--line-index', String(index));
        line.words.forEach((word, i) => {
            if (i > 0 && word.dataset.space) inner.append(' ');
            inner.append(word.className ? word : word.textContent);
        });
        // A trailing space keeps words apart in the text that screen readers get;
        // it collapses at the line end, so layout is unchanged.
        if (index < lines.length - 1) inner.append(' ');
        mask.append(inner);
        return mask;
    }

    function splitLines(el) {
        if (el.classList.contains('revealed')) return;
        if (!originalLineMarkup.has(el)) originalLineMarkup.set(el, snapshotNodes(el));
        const lines = groupByLine(wrapWords(el));
        el.replaceChildren(...lines.map(buildLine));
        el.classList.add('is-split');
    }

    function resplitUnrevealed() {
        lineRevealElements
            .filter(el => el.classList.contains('is-split') && !el.classList.contains('revealed'))
            .forEach(el => {
                restoreOriginal(el);
                splitLines(el);
            });
    }

    function restoreAfterReveal(el) {
        const lines = el.querySelectorAll('.line');
        const lastLine = lines[lines.length - 1];
        if (!lastLine) return;
        lastLine.addEventListener('transitionend', () => restoreOriginal(el), { once: true });
    }


    /* --------------------------------------------------
       ACTIVE NAV SECTION TRACKING
       -------------------------------------------------- */
    const sections = document.querySelectorAll('section[id]');
    const menuLinks = document.querySelectorAll('.menu-overlay__link, .nav__link');

    const sectionObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                const id = entry.target.id;
                menuLinks.forEach(link => {
                    const isCurrent = link.getAttribute('href') === `#${id}`;
                    link.classList.toggle('is-active', isCurrent);
                    if (isCurrent) link.setAttribute('aria-current', 'true');
                    else link.removeAttribute('aria-current');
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


    /* --------------------------------------------------
       GLASS SHEEN: the About buttons' highlight follows the pointer
       (css/styles.css reads --glass-x / --glass-y as 0–1 fractions)
       -------------------------------------------------- */
    document.querySelectorAll('.about__cta').forEach(button => {
        let frame = 0;
        button.addEventListener('pointermove', event => {
            if (prefersReducedMotion() || frame) return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                const rect = button.getBoundingClientRect();
                const x = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
                const y = Math.min(Math.max((event.clientY - rect.top) / rect.height, 0), 1);
                button.style.setProperty('--glass-x', x.toFixed(3));
                button.style.setProperty('--glass-y', y.toFixed(3));
            });
        });
        button.addEventListener('pointerleave', () => {
            cancelAnimationFrame(frame);
            frame = 0;
            button.style.removeProperty('--glass-x');
            button.style.removeProperty('--glass-y');
        });
    });

    /* --------------------------------------------------
       CONTACT: copy the address, and type the ping once in view
       -------------------------------------------------- */
    const COPIED_MS = 1600;
    const copyButton = document.querySelector('.hello__copy');
    const copyStatus = document.querySelector('[data-copy-status]');

    // execCommand covers pages served without the async clipboard (file://, old Safari).
    const copyText = async (text) => {
        if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
        const field = Object.assign(document.createElement('textarea'), { value: text, readOnly: true });
        field.style.cssText = 'position:fixed;opacity:0';
        document.body.append(field);
        field.select();
        const isCopied = document.execCommand('copy');
        field.remove();
        if (!isCopied) throw new Error('execCommand copy was refused');
    };

    if (copyButton && copyStatus) {
        const label = copyButton.querySelector('.hello__copy-label');
        let resetTimer;
        const show = (text, state) => {
            clearTimeout(resetTimer);
            label.textContent = text;
            copyButton.dataset.state = state;
            copyStatus.textContent = state === 'copied' ? 'Email address copied' : 'Copy failed. Select the address to copy it.';
            resetTimer = setTimeout(() => {
                label.textContent = 'Copy';
                delete copyButton.dataset.state;
                copyStatus.textContent = '';
            }, COPIED_MS);
        };
        copyButton.addEventListener('click', () => {
            copyText(copyButton.dataset.copy)
                .then(() => show('Copied \u2713', 'copied'))
                .catch((err) => {
                    console.warn('Copying the email address failed.', err);
                    show('Copy failed', 'failed');
                });
        });
    }

    const TYPE_CMD_MS = 55;
    const TYPE_REPLY_MS = 22;
    const REPLY_DELAY_MS = 520;
    const term = document.querySelector('[data-term]');

    const typeInto = (el, ms) => new Promise((resolve) => {
        const text = el.dataset.type;
        let i = 0;
        const tick = () => {
            el.textContent = text.slice(0, ++i);
            if (i < text.length) setTimeout(tick, ms);
            else resolve();
        };
        tick();
    });

    const runTerm = async () => {
        const [cmd, reply] = term.querySelectorAll('[data-type]');
        term.dataset.state = 'cmd';
        await typeInto(cmd, TYPE_CMD_MS);
        await new Promise((resolve) => setTimeout(resolve, REPLY_DELAY_MS));
        term.dataset.state = 'reply';
        await typeInto(reply, TYPE_REPLY_MS);
        term.dataset.state = 'done';
    };

    if (term) {
        const finish = () => {
            term.querySelectorAll('[data-type]').forEach((el) => { el.textContent = el.dataset.type; });
            term.dataset.state = 'done';
        };
        if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
            finish();
        } else {
            const termObserver = new IntersectionObserver((entries) => {
                if (!entries[0].isIntersecting) return;
                termObserver.disconnect();
                runTerm();
            }, { threshold: 0.6 });
            termObserver.observe(term);
        }
    }

});
