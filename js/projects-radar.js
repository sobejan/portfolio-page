/* SOBEJAN SRIKANTHAN — Projects radar sweep. Contacts glow red behind hovered rows. */

(() => {
    const section = document.getElementById('projects');
    const canvas = section && section.querySelector('.projects__radar');
    const ctx = canvas && canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');

    const TAU = Math.PI * 2;
    const PERIOD_MS = 14000;
    const CENTER_X = -40;
    const CENTER_Y_SHARE = 0.45;
    const RING_GAP = 170;
    const RING_DASH = [2, 7];
    const RING_ALPHA = 0.24;
    const ARM_ALPHA = 0.22;
    const WAKE = 0.75;
    const WAKE_SLICES = 16;
    const WAKE_ALPHA = 0.06;
    const GLOW_SPAN = 1.6;
    const CONTACT_AREA = 24000;  // px²
    const CONTACT_SIZE = 2;
    const CONTACT_BASE = 0.14;
    const CONTACT_PEAK = 0.45;
    const ACTIVE_PEAK = 0.75;
    const STATIC_ANGLE = 0.4;
    const TEXT = '.projects__head :is(span, h2, p), .route__copy > *, .trace__name, .trace__note';
    const MASK_PAD = 6;
    const MASK_BLUR = 2;
    const MASK_SCALE = 0.5;
    const MAX_DPR = 2;
    const RESIZE_DEBOUNCE_MS = 150;
    const SEED = 0x5ca9;

    const readColors = () => {
        const styles = getComputedStyle(document.documentElement);
        const token = (name) => styles.getPropertyValue(name).trim();
        return { ink: token('--text-muted'), accent: token('--accent') };
    };

    // Ignores reveal transforms.
    const offsetIn = (el) => {
        let x = 0;
        let y = 0;
        for (let node = el; node && node !== section; node = node.offsetParent) {
            x += node.offsetLeft;
            y += node.offsetTop;
        }
        return { x, y };
    };

    // Soft cut-out around each text line: the sweep passes under words, not through them.
    const buildMask = () => {
        const mask = document.createElement('canvas');
        mask.width = Math.ceil(size.width * MASK_SCALE);
        mask.height = Math.ceil(size.height * MASK_SCALE);
        const mc = mask.getContext('2d');
        const pad = MASK_PAD;
        mc.filter = `blur(${MASK_BLUR * MASK_SCALE}px)`;
        mc.scale(MASK_SCALE, MASK_SCALE);
        mc.beginPath();
        section.querySelectorAll(TEXT).forEach((el) => {
            const box = el.getBoundingClientRect();
            const { x, y } = offsetIn(el);
            const range = document.createRange();
            range.selectNodeContents(el);
            [...range.getClientRects()].forEach((r) => mc.rect(x + r.left - box.left - pad, y + r.top - box.top - pad, r.width + pad * 2, r.height + pad * 2));
        });
        mc.fill();
        return mask;
    };

    const routes = [...section.querySelectorAll('.route')];
    let size = { width: 0, height: 0 };
    let colors = readColors();
    let pivotY = 0;
    let reach = 0;
    let mask = null;
    let contacts = [];
    let active = -1;
    let rafId = 0;
    let isOnScreen = false;

    const buildContacts = () => {
        let state = SEED;
        const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
        const bands = routes.map((route) => {
            const top = offsetIn(route).y;
            return { top, bottom: top + route.offsetHeight };
        });
        const count = Math.round((size.width * size.height) / CONTACT_AREA);
        return Array.from({ length: count }, () => {
            const x = random() * size.width;
            const y = random() * size.height;
            const band = bands.findIndex((b) => y >= b.top && y < b.bottom);
            return { x, y, band, angle: (Math.atan2(y - pivotY, x - CENTER_X) + TAU) % TAU };
        });
    };

    // At the pivot; draw() restores state.
    const drawScope = (angle) => {
        ctx.fillStyle = colors.ink;
        for (let i = 0; i < WAKE_SLICES; i += 1) {
            const to = angle - (WAKE * i) / WAKE_SLICES;
            ctx.globalAlpha = WAKE_ALPHA * (1 - i / WAKE_SLICES);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, reach, to - WAKE / WAKE_SLICES, to);
            ctx.fill();
        }
        ctx.strokeStyle = colors.accent;
        ctx.globalAlpha = ARM_ALPHA;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(angle) * reach, Math.sin(angle) * reach);
        ctx.stroke();
        ctx.strokeStyle = colors.ink;
        ctx.globalAlpha = RING_ALPHA;
        ctx.setLineDash(RING_DASH);
        ctx.beginPath();
        for (let r = RING_GAP; r < reach; r += RING_GAP) {
            ctx.moveTo(0, -r);
            ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
        }
        ctx.stroke();
    };

    const drawContacts = (angle) => {
        contacts.forEach((c) => {
            const since = (angle - c.angle + TAU) % TAU;
            const glow = since < GLOW_SPAN ? 1 - since / GLOW_SPAN : 0;
            const isActive = active >= 0 && c.band === active;
            const peak = isActive ? ACTIVE_PEAK : CONTACT_PEAK;
            ctx.globalAlpha = CONTACT_BASE + (peak - CONTACT_BASE) * glow;
            ctx.fillStyle = isActive && glow > 0 ? colors.accent : colors.ink;
            ctx.fillRect(c.x, c.y, CONTACT_SIZE, CONTACT_SIZE);
        });
    };

    const draw = (now) => {
        ctx.clearRect(0, 0, size.width, size.height);
        if (!reach) return;
        const angle = motionQuery.matches ? STATIC_ANGLE : ((now % PERIOD_MS) / PERIOD_MS) * TAU;
        ctx.save();
        ctx.translate(CENTER_X, pivotY);
        drawScope(angle);
        ctx.restore();
        drawContacts(angle);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(mask, 0, 0, size.width, size.height);
        ctx.globalCompositeOperation = 'source-over';
    };

    const frame = (now) => {
        draw(now);
        rafId = requestAnimationFrame(frame);
    };

    const shouldRun = () => isOnScreen && !document.hidden && !motionQuery.matches;

    const syncLoop = () => {
        if (shouldRun() === Boolean(rafId)) return;
        if (rafId) cancelAnimationFrame(rafId);
        rafId = rafId ? 0 : requestAnimationFrame(frame);
    };

    const repaintIfIdle = () => {
        if (!rafId) draw(performance.now());
    };

    const setActive = (route) => {
        const next = routes.indexOf(route);
        if (next === active) return;
        active = next;
        repaintIfIdle();
    };

    const onEnter = (event) => setActive(event.target.closest('.route'));
    section.addEventListener('pointerover', onEnter);
    section.addEventListener('focusin', onEnter);
    section.addEventListener('pointerleave', () => setActive(null));
    section.addEventListener('focusout', (event) => section.contains(event.relatedTarget) || setActive(null));

    const resize = () => {
        const width = section.clientWidth;
        const height = section.clientHeight;
        if (!width || !height) return;
        const dpr = Math.min(devicePixelRatio, MAX_DPR);
        size = { width, height };
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        pivotY = height * CENTER_Y_SHARE;
        reach = Math.hypot(width - CENTER_X, Math.max(pivotY, height - pivotY));
        mask = buildMask();
        contacts = buildContacts();
        draw(performance.now());
    };

    let resizeTimer;
    const scheduleResize = () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(resize, RESIZE_DEBOUNCE_MS);
    };

    resize();

    new ResizeObserver(scheduleResize).observe(section);

    new IntersectionObserver((entries) => {
        isOnScreen = entries[0].isIntersecting;
        syncLoop();
    }, { rootMargin: '120px 0px' }).observe(section);

    document.addEventListener('visibilitychange', syncLoop);

    motionQuery.addEventListener('change', () => {
        syncLoop();
        repaintIfIdle();
    });

    // Theme flip
    new MutationObserver(() => {
        colors = readColors();
        repaintIfIdle();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
