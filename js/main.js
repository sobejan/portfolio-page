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
    const NAV_SOLID_BEFORE_PX = 100;   // the bar turns solid this far before the hero ends
    const NAV_SOLID_FALLBACK_PX = 300; // pages without a hero
    const measureHeroBottom = () => (heroSection
        ? heroSection.offsetTop + heroSection.offsetHeight
        : NAV_SOLID_FALLBACK_PX);
    // Measured on resize only, so scrolling never reads layout.
    let heroBottom = measureHeroBottom();
    window.addEventListener('resize', debounce(() => { heroBottom = measureHeroBottom(); }, RESPLIT_DEBOUNCE_MS));

    const handleNavScroll = (scrollY) => {
        nav.classList.toggle('scrolled', scrollY > heroBottom - NAV_SOLID_BEFORE_PX);
    };
    // Inside js/motion.js's frame loop where it exists; a plain listener elsewhere.
    if (window.Motion) {
        window.Motion.onScroll(({ y }) => handleNavScroll(y));
    } else {
        window.addEventListener('scroll', () => handleNavScroll(window.scrollY), { passive: true });
        handleNavScroll(window.scrollY);
    }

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

    // Inline links take over from 768px up; don't leave the overlay open behind them.
    const inlineNavQuery = window.matchMedia('(min-width: 768px)');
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
       SCROLL REVEAL — three patterns, used everywhere:
         rise:  fades up (body copy, cards)
         trace: wipes in along the route; never moves, because the
                canvases draw at these elements' layout positions
         rule:  a section's top rule draws across
       Headings use the line reveal ([data-reveal-lines]) below.
       Whatever enters together is staggered in page order, so every
       section reads heading → body → items.
       -------------------------------------------------- */
    const REVEAL_PATTERNS = {
        rise: [
            '.about__story', '.about__next', '.about__lab',
            '.skills__banner .label', '.skills__intro',
            '.projects__head .label', '.projects__intro', '.route',
            '.certifications__head .label', '.certifications__intro',
            '.contact__content > .label', '.contact__title', '.contact__desc', '.contact__term', '.contact__links',
            '.footer__sign', '.footer__group',
        ],
        trace: ['.stack__lane', '.track'],
        rule: ['.footer'],
    };
    const MAX_STAGGER = 6;
    const rootStyles = getComputedStyle(document.documentElement);
    const REVEAL_MS = parseFloat(rootStyles.getPropertyValue('--duration-reveal')) || 0;
    const STAGGER_MS = parseFloat(rootStyles.getPropertyValue('--stagger-step')) || 0;
    const LINE_STEP_MS = parseFloat(rootStyles.getPropertyValue('--reveal-line-step')) || 0;
    const RESTORE_SLACK_MS = 200;      // margin on the timer that backs up transitionend

    Object.entries(REVEAL_PATTERNS).forEach(([pattern, selectors]) => {
        document.querySelectorAll(selectors.join(', ')).forEach((el) => { el.dataset.reveal = pattern; });
    });
    const revealElements = [...document.querySelectorAll('[data-reveal]')];
    const lineRevealElements = [...document.querySelectorAll('[data-reveal-lines]')];
    const revealEndsAt = new WeakMap();
    let revealObserver = null;

    const reveal = (el, rank = 0) => {
        if (el.classList.contains('revealed')) return;
        const stagger = Math.min(rank, MAX_STAGGER);
        el.style.setProperty('--reveal-i', String(stagger));
        el.classList.add('revealed');
        revealEndsAt.set(el, performance.now() + REVEAL_MS + stagger * STAGGER_MS);
        if (revealObserver) revealObserver.unobserve(el);
        if (el.hasAttribute('data-reveal-lines') && el.classList.contains('is-split')) restoreAfterReveal(el);
    };

    // Without IntersectionObserver, everything simply stays visible.
    if ('IntersectionObserver' in window) {
        const shouldSplitLines = !prefersReducedMotion();
        const targets = [...document.querySelectorAll(shouldSplitLines ? '[data-reveal], [data-reveal-lines]' : '[data-reveal]')];
        const pageOrder = new Map(targets.map((el, i) => [el, i]));

        revealObserver = new IntersectionObserver((entries) => {
            entries
                .filter((entry) => entry.isIntersecting)
                .sort((a, b) => pageOrder.get(a.target) - pageOrder.get(b.target))
                .forEach((entry, rank) => reveal(entry.target, rank));
        }, {
            threshold: 0.15,
            rootMargin: '0px 0px -60px 0px'
        });

        // Whatever is already on screen (a reload mid-page, a link to an anchor) stays
        // as it is: hiding it now would make it blink.
        const isOnScreen = (el) => {
            const box = el.getBoundingClientRect();
            return box.bottom > 0 && box.top < window.innerHeight;
        };
        revealElements.filter((el) => !isOnScreen(el)).forEach((el) => el.classList.add('reveal-on-scroll'));
        targets.forEach((el) => revealObserver.observe(el));

        // Nothing stays hidden when the page is printed, or when focus lands inside it.
        window.addEventListener('beforeprint', () => targets.forEach((el) => reveal(el)));
        document.addEventListener('focusin', (event) => {
            targets.filter((el) => el.contains(event.target)).forEach((el) => reveal(el));
        });

        // Line-by-line reveal is motion only: with reduced motion the text stays as written.
        if (shouldSplitLines) {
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
        // transitionend never fires if the transition is cancelled (tab hidden, motion
        // switched off mid-reveal), and split lines must not outlive a resize: a timer
        // backs the event up.
        let isRestored = false;
        const restore = () => {
            if (isRestored || !el.classList.contains('is-split')) return;
            isRestored = true;
            restoreOriginal(el);
        };
        lastLine.addEventListener('transitionend', restore, { once: true });
        setTimeout(restore, REVEAL_MS + lines.length * LINE_STEP_MS + MAX_STAGGER * STAGGER_MS + RESTORE_SLACK_MS);
    }


    /* --------------------------------------------------
       ACTIVE SECTION — nav links, the sliding indicator and the
       thread's nodes switch together (driven by ROUTE below; a
       plain observer on pages without js/motion.js).
       -------------------------------------------------- */
    const sections = document.querySelectorAll('section[id]');
    const menuLinks = document.querySelectorAll('.menu-overlay__link, .nav__link');
    const navLinkBar = document.querySelector('.nav__links');
    const indicator = navLinkBar ? navLinkBar.querySelector('.nav__indicator') : null;
    const INDICATOR_BASE_PX = 100;     // the indicator's CSS width; scaled to each link
    let activeId = null;

    // Reads link geometry only when the active link changes or the bar resizes.
    const placeIndicator = (isInstant) => {
        if (!indicator) return;
        const link = activeId ? navLinkBar.querySelector(`.nav__link[href="#${CSS.escape(activeId)}"]`) : null;
        const isShown = Boolean(link && link.offsetWidth);
        indicator.classList.toggle('is-on', isShown);
        if (!isShown) return;
        indicator.classList.toggle('is-instant', isInstant);
        indicator.style.setProperty('--ix', `${link.offsetLeft}px`);
        indicator.style.setProperty('--iy', `${link.offsetTop + link.offsetHeight}px`);
        indicator.style.setProperty('--iw', (link.offsetWidth / INDICATOR_BASE_PX).toFixed(4));
    };

    const setActiveSection = (id) => {
        if (id === activeId) return;
        activeId = id;
        menuLinks.forEach(link => {
            const isCurrent = link.getAttribute('href') === `#${id}`;
            link.classList.toggle('is-active', isCurrent);
            if (isCurrent) link.setAttribute('aria-current', 'true');
            else link.removeAttribute('aria-current');
        });
        // Slide between links; appear in place rather than sliding in from the edge.
        placeIndicator(!(indicator && indicator.classList.contains('is-on')));
    };

    window.addEventListener('resize', debounce(() => placeIndicator(true), RESPLIT_DEBOUNCE_MS));
    inlineNavQuery.addEventListener('change', () => placeIndicator(true));
    document.fonts.ready.then(() => placeIndicator(true));

    if (!window.Motion && 'IntersectionObserver' in window) {
        const sectionObserver = new IntersectionObserver((entries) => {
            entries.filter(entry => entry.isIntersecting).forEach(entry => setActiveSection(entry.target.id));
        }, {
            threshold: 0.3,
            rootMargin: '-80px 0px -40% 0px'
        });
        sections.forEach(section => sectionObserver.observe(section));
    }


    /* --------------------------------------------------
       ROUTE — the signal thread (a node per section, lit once the
       fill reaches it), plus the scroll-linked handoffs for browsers
       without CSS scroll timelines. Runs in js/motion.js's loop.
       -------------------------------------------------- */
    const motion = window.Motion;
    const thread = document.querySelector('.route-thread');
    const hasScrollTimeline = Boolean(window.CSS && CSS.supports('animation-timeline: view()'));
    const LIT_EPSILON = 0.002;
    const ACTIVE_LINE = 0.4;           // a section is current once its top passes 40% of the viewport
    const clamp01 = (n) => Math.min(1, Math.max(0, n));

    if (motion && thread) {
        const canvasFloor = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--canvas-floor')) || 0;
        const stops = [...document.querySelectorAll('main > section[id]')].map((section) => {
            const node = document.createElement('span');
            node.className = 'route-thread__node';
            thread.append(node);
            const canvas = section.querySelector(':scope > canvas');
            const alpha = canvas ? parseFloat(getComputedStyle(canvas).opacity) || 1 : 1;
            return { section, node, canvas, alpha };
        });
        let layout = { span: 1, stops: [] };

        // The fill reaches a node exactly as its section crosses the active line:
        // progress = (scrollY + line) / span, and a node sits at top / span.
        const measure = () => {
            const span = Math.max(1, document.documentElement.scrollHeight - innerHeight) + innerHeight * ACTIVE_LINE;
            layout = {
                span,
                stops: stops.map((stop) => ({
                    ...stop,
                    at: Math.min(1, stop.section.offsetTop / span),
                    top: stop.section.offsetTop,
                    bottom: stop.section.offsetTop + stop.section.offsetHeight,
                })),
            };
            layout.stops.forEach(({ node, at }) => node.style.setProperty('--at', at.toFixed(4)));
            thread.style.setProperty('--nav-bottom', `${nav.offsetHeight}px`);
            motion.invalidate();
        };

        const fadeOutgoing = ({ y, vh }) => {
            layout.stops.forEach(({ canvas, alpha, top, bottom }) => {
                if (!canvas || bottom < y || top > y + vh) return;
                const exit = clamp01((y + vh - bottom) / vh);
                canvas.style.opacity = exit > 0 ? (alpha * (1 - (1 - canvasFloor) * exit)).toFixed(3) : '';
            });
        };

        motion.onScroll((scroll) => {
            const progress = clamp01((scroll.y + scroll.vh * ACTIVE_LINE) / layout.span);
            const reached = layout.stops.filter(({ at }) => progress >= at - LIT_EPSILON);
            layout.stops.forEach(({ node, at }) => node.classList.toggle('is-lit', progress >= at - LIT_EPSILON));
            if (reached.length) setActiveSection(reached[reached.length - 1].section.id);
            if (motion.isReduced()) return;
            thread.style.setProperty('--route-p', progress.toFixed(4));
            if (hasScrollTimeline) return;
            const heroStop = layout.stops.find(({ section }) => section === heroSection);
            if (heroStop) heroSection.style.setProperty('--hero-exit', clamp01(scroll.y / heroStop.bottom).toFixed(4));
            fadeOutgoing(scroll);
        });

        measure();
        const scheduleMeasure = debounce(measure, RESPLIT_DEBOUNCE_MS);
        if ('ResizeObserver' in window) new ResizeObserver(scheduleMeasure).observe(document.body);
        window.addEventListener('load', measure, { once: true });

        // Without scroll timelines the seam hairline traces once, as each section arrives.
        if (!hasScrollTimeline && 'IntersectionObserver' in window) {
            const seamObserver = new IntersectionObserver((entries) => {
                entries.filter((entry) => entry.isIntersecting).forEach((entry) => {
                    entry.target.classList.add('is-handed');
                    seamObserver.unobserve(entry.target);
                });
            }, { rootMargin: '0px 0px -30% 0px' });
            stops.forEach(({ section }) => seamObserver.observe(section));
        }
    }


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
            // Start typing once the terminal has finished rising into place.
            const host = term.closest('[data-reveal]');
            const termObserver = new IntersectionObserver((entries) => {
                if (!entries[0].isIntersecting) return;
                termObserver.disconnect();
                const settled = host ? revealEndsAt.get(host) || 0 : 0;
                setTimeout(runTerm, Math.max(0, settled - performance.now()));
            }, { threshold: 0.6 });
            termObserver.observe(term);
        }
    }

});
