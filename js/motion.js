/* ==========================================================
   SOBEJAN SRIKANTHAN — Motion engine
   One requestAnimationFrame loop for every JS-driven effect:
   - canvases register here instead of running their own loops; a canvas
     only runs while its section is near the viewport, the tab is visible
     and motion is allowed;
   - scroll subscribers run at most once per frame, and only after a scroll;
   - each section's entry progress (0 → 1) drives the handoff, where the
     incoming canvas builds in from the points the outgoing one left at
     its bottom edge.
   ========================================================== */

window.Motion = (() => {
    const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
    const liteQuery = matchMedia('(max-width: 767.98px), (pointer: coarse)');

    const MAX_FRAME_MS = 50;
    const LITE_FRAME_MS = 32;          // phones and tablets draw canvases at ~30 fps
    const FRAME_SLACK_MS = 2;
    const DPR_FULL = 2;
    const DPR_LITE = 1.5;
    const ON_SCREEN_MARGIN = '120px 0px';
    const ENTRY_SPAN = 0.75;           // entry completes when the top edge reaches 25% of the viewport
    const BUILD_MIN = 0.08;            // share of the build-in reach shown the moment a section enters
    const BUILD_SOLID = 0.45;          // the mask is fully opaque inside this share of its radius
    const MASK_SCALE = 1 / 8;          // the build-in mask is drawn small and scaled up: soft and cheap
    const DEFAULT_SEEDS = [0.2, 0.5, 0.8];
    const HERO_GRID = 60;              // px, matches .hero__grid background-size
    const HERO_SEED_SPAN = [0.25, 0.75];
    const HERO_SEED_EVERY = 3;         // every third grid column
    const RESIZE_DEBOUNCE_MS = 150;

    const isReduced = () => reducedQuery.matches;
    const isLite = () => liteQuery.matches;
    const clamp01 = (n) => Math.min(1, Math.max(0, n));
    const easeOut = (p) => 1 - (1 - p) ** 3;

    const tasks = [];
    const scrollSubscribers = [];
    const seeds = new WeakMap();       // section -> normalised x positions along its bottom edge
    let rafId = 0;
    let isScrollDirty = true;

    const isActive = (task) => task.isOnScreen && !task.isBroken && !document.hidden && !isReduced();

    const measureEntry = (section) => {
        if (isReduced()) return 1;
        const top = section.getBoundingClientRect().top;
        return clamp01((innerHeight - top) / (innerHeight * ENTRY_SPAN));
    };

    const readScroll = () => {
        const root = document.documentElement;
        return { y: scrollY, vh: innerHeight, max: Math.max(1, root.scrollHeight - innerHeight) };
    };

    /* ---- The loop: all reads first, then all writes ---- */
    const loop = (now) => {
        rafId = 0;
        const active = tasks.filter(isActive);
        active.forEach((task) => { task.entry = measureEntry(task.section); });
        const scroll = isScrollDirty ? readScroll() : null;

        if (scroll) {
            isScrollDirty = false;
            scrollSubscribers.forEach((fn) => {
                try {
                    fn(scroll);
                } catch (err) {
                    console.error('Motion: a scroll subscriber failed.', err);
                }
            });
        }

        active.forEach((task) => {
            const gap = now - task.last;
            if (isLite() && gap < LITE_FRAME_MS - FRAME_SLACK_MS) return;
            task.last = now;
            try {
                task.frame(now, Math.min(gap, MAX_FRAME_MS) / 1000);
            } catch (err) {
                // One broken canvas must not stop the others: drop it from the loop.
                console.error('Motion: a canvas frame failed and was stopped.', err);
                task.isBroken = true;
            }
        });

        if (active.length) rafId = requestAnimationFrame(loop);
    };

    const wake = () => {
        if (!rafId) rafId = requestAnimationFrame(loop);
    };

    const sync = () => {
        const now = performance.now();
        tasks.forEach((task) => {
            const shouldRun = isActive(task);
            if (shouldRun && !task.isRunning) task.last = now;
            if (!shouldRun && task.isRunning && task.onPause) task.onPause(now);
            task.isRunning = shouldRun;
        });
        if (tasks.some(isActive)) wake();
    };

    const visibilityObserver = 'IntersectionObserver' in window
        ? new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                const task = tasks.find((t) => t.section === entry.target);
                if (task) task.isOnScreen = entry.isIntersecting;
            });
            sync();
        }, { rootMargin: ON_SCREEN_MARGIN })
        : null;

    /**
     * Run `frame(now, dtSeconds)` every frame while `section` is near the viewport.
     * `onPause(now)` runs when the loop stops for this section (off screen, tab hidden,
     * reduced motion switched on). Returns a handle whose `isRunning` tells a canvas
     * whether it must repaint by itself (theme change, hover while paused).
     */
    const register = (section, { frame, onPause }) => {
        const task = { section, frame, onPause, isOnScreen: !visibilityObserver, isBroken: false, isRunning: false, last: 0, entry: measureEntry(section) };
        tasks.push(task);
        if (visibilityObserver) visibilityObserver.observe(section);
        sync();
        return { get isRunning() { return task.isRunning; } };
    };

    /** Run `fn({ y, vh, max })` once per frame after the page scrolled or resized. */
    const onScroll = (fn) => {
        scrollSubscribers.push(fn);
        isScrollDirty = true;
        wake();
    };

    const markScrolled = () => {
        isScrollDirty = true;
        wake();
    };

    addEventListener('scroll', markScrolled, { passive: true });
    addEventListener('resize', markScrolled, { passive: true });
    document.addEventListener('visibilitychange', sync);
    reducedQuery.addEventListener('change', sync);

    /* ---- Handoff: seed points and the build-in mask ---- */
    const publish = (section, xs) => {
        if (section) seeds.set(section, xs.filter((x) => x >= 0 && x <= 1));
    };

    const seedsInto = (section) => {
        const previous = section.previousElementSibling;
        const xs = previous && seeds.get(previous);
        return xs && xs.length ? xs : DEFAULT_SEEDS;
    };

    const entry = (section) => {
        const task = tasks.find((t) => t.section === section);
        return task && task.isRunning ? task.entry : measureEntry(section);
    };

    const maskCanvas = document.createElement('canvas');
    const maskCtx = maskCanvas.getContext('2d');

    // Widest horizontal gap from any x to its nearest seed, in px.
    const widestGap = (xs, width) => {
        const sorted = [...xs].sort((a, b) => a - b).map((x) => x * width);
        const inner = sorted.slice(1).map((x, i) => (x - sorted[i]) / 2);
        return Math.max(sorted[0], width - sorted[sorted.length - 1], ...inner);
    };

    /**
     * Call at the end of a draw, with the context in CSS pixels: keeps only what
     * lies inside soft circles grown from the seeds on the section's top edge.
     * The reach is sized so the circles cover the whole viewport by the time
     * entry completes, so nothing pops when the mask is dropped.
     */
    const buildIn = (ctx, section, width, height) => {
        const progress = entry(section);
        if (progress >= 1 || !width || !height) return;
        const xs = seedsInto(section);
        const fullReach = Math.hypot(widestGap(xs, width), innerHeight) / BUILD_SOLID;
        const reach = fullReach * (BUILD_MIN + (1 - BUILD_MIN) * easeOut(progress)) * MASK_SCALE;
        const mw = Math.max(1, Math.ceil(width * MASK_SCALE));
        const mh = Math.max(1, Math.ceil(height * MASK_SCALE));
        if (maskCanvas.width !== mw || maskCanvas.height !== mh) {
            maskCanvas.width = mw;
            maskCanvas.height = mh;
        } else {
            maskCtx.clearRect(0, 0, mw, mh);
        }
        xs.forEach((x) => {
            const cx = x * mw;
            const glow = maskCtx.createRadialGradient(cx, 0, 0, cx, 0, reach);
            glow.addColorStop(0, '#000');
            glow.addColorStop(BUILD_SOLID, '#000');
            glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
            maskCtx.fillStyle = glow;
            maskCtx.fillRect(0, 0, mw, mh);
        });
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'destination-in';
        ctx.drawImage(maskCanvas, 0, 0, width, height);
        ctx.restore();
    };

    // The hero has no canvas: its grid columns near the centre seed the About network.
    const hero = document.getElementById('hero');
    const publishHeroSeeds = () => {
        if (!hero || !hero.clientWidth) return;
        const width = hero.clientWidth;
        const columns = Math.floor(width / HERO_GRID);
        const xs = Array.from({ length: columns }, (_, i) => (i * HERO_GRID) / width)
            .filter((x) => x >= HERO_SEED_SPAN[0] && x <= HERO_SEED_SPAN[1])
            .filter((_, i) => i % HERO_SEED_EVERY === 0);
        publish(hero, xs);
    };
    publishHeroSeeds();
    let heroResizeTimer;
    addEventListener('resize', () => {
        clearTimeout(heroResizeTimer);
        heroResizeTimer = setTimeout(publishHeroSeeds, RESIZE_DEBOUNCE_MS);
    }, { passive: true });

    const dpr = () => Math.min(devicePixelRatio || 1, isLite() ? DPR_LITE : DPR_FULL);

    /* ---- Pixel ratio: a window dragged to another screen keeps its size, so no
       resize fires; canvases re-measure here instead of staying blurry. ---- */
    const dprSubscribers = [];
    const watchDpr = () => {
        matchMedia(`(resolution: ${devicePixelRatio || 1}dppx)`).addEventListener('change', () => {
            dprSubscribers.forEach((fn) => {
                try {
                    fn();
                } catch (err) {
                    console.error('Motion: a pixel-ratio subscriber failed.', err);
                }
            });
            watchDpr();
        }, { once: true });
    };
    watchDpr();

    /** Run `fn()` whenever the device pixel ratio changes. */
    const onDprChange = (fn) => {
        dprSubscribers.push(fn);
    };

    return { register, onScroll, invalidate: markScrolled, publish, buildIn, entry, dpr, onDprChange, isReduced, isLite };
})();
