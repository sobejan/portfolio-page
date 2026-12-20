/* SOBEJAN SRIKANTHAN — Contact handshake field: a dot lattice the visitor pushes and pings. */

(() => {
    const section = document.getElementById('contact');
    const canvas = section && section.querySelector('.contact__field');
    const ctx = canvas && canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
    const mobileQuery = matchMedia('(max-width: 768px)');

    const GAP = 22;
    const DOT = 1.6;
    const DOT_ALPHA = 0.34;
    const REACH = 160;
    const PUSH = 18;
    const SPRING = 0.09;
    const DAMPING = 0.74;
    const SPEED = 0.42;       // ring px per ms
    const BAND = 46;
    const ACK_REACH = 240;
    const PACKET_GAP = 18;
    const STEP_MS = 380;
    const MAX_RINGS = 8;
    const TEXT = '.contact__content .label, .contact__title, .contact__desc, .contact__term-row';
    const MASK_PAD = 8;
    const MAX_DPR = 2;

    const title = section.querySelector('.contact__title');
    const caret = title.querySelector('.hero__cursor');
    const read = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

    // Ignores transforms, so hover lifts and reveals don't skew it.
    const offsetIn = (el) => {
        let x = 0;
        let y = 0;
        for (let n = el; n && n !== section; n = n.offsetParent) {
            x += n.offsetLeft;
            y += n.offsetTop;
        }
        return { x, y, w: el.offsetWidth, h: el.offsetHeight };
    };

    let W = 0;
    let H = 0;
    let dpr = 1;
    let ink = read('--text-muted');
    let accent = read('--accent');
    let dots = [];
    let mask = null;
    let server = {};
    let origin = {};
    let pointer = null;
    let rings = [];
    let nextPing = 0;
    let link = null;
    let rafId = 0;
    let last = 0;
    let isOnScreen = false;
    let hovered = null;
    let focused = null;

    const isStill = () => motionQuery.matches;
    // Clamped: a click can stamp a ring a hair after the frame's own timestamp.
    const radiusOf = (ring, now) => Math.max(0, now - ring.born) * SPEED;

    const build = () => {
        const gap = mobileQuery.matches ? GAP * Math.SQRT2 : GAP;
        const cols = Math.floor(W / gap);
        const rows = Math.floor(H / gap);
        dots = [];
        for (let i = 0; i < cols * rows; i++) {
            dots.push({ x: (W - (cols - 1) * gap) / 2 + (i % cols) * gap, y: (H - (rows - 1) * gap) / 2 + Math.floor(i / cols) * gap, ox: 0, oy: 0, vx: 0, vy: 0, e: 0 });
        }
        // Soft cut-out round the copy so no dot touches a letter.
        mask = document.createElement('canvas');
        mask.width = Math.ceil(W / 2);
        mask.height = Math.ceil(H / 2);
        const mc = mask.getContext('2d');
        mc.filter = 'blur(1.5px)';
        mc.scale(0.5, 0.5);
        section.querySelectorAll(TEXT).forEach((el) => {
            const box = el.getBoundingClientRect();
            const { x, y } = offsetIn(el);
            const range = document.createRange();
            range.selectNodeContents(el);
            [...range.getClientRects()].forEach((r) => mc.rect(x + r.left - box.left - MASK_PAD, y + r.top - box.top - MASK_PAD, r.width + MASK_PAD * 2, r.height + MASK_PAD * 2));
        });
        mc.fill();
        const t = offsetIn(title);
        const c = offsetIn(caret);
        server = { x: t.x + t.w / 2, y: t.y + t.h / 2 };
        origin = { x: c.x + c.w, y: c.y + c.h * 0.7 };
    };

    // Oldest rings drop first, so click spam can't pile up work.
    const ping = (x, y, kind, now) => {
        rings = rings.slice(-(MAX_RINGS - 1));
        rings.push({
            x, y, kind, born: now,
            reach: kind === 'ack' ? ACK_REACH : Math.hypot(Math.max(x, W - x), Math.max(y, H - y)),
            toServer: kind === 'client' ? Math.hypot(x - server.x, y - server.y) : 0,
        });
    };

    // Soft cubic from the heading's caret to the link's top edge, sampled by arc length.
    const route = (el) => {
        const b = offsetIn(el);
        const end = { x: b.x + b.w / 2, y: b.y - 2 };
        const p = [origin, { x: origin.x + 140, y: origin.y + 20 }, { x: end.x + (end.x < origin.x ? 90 : -90), y: end.y - 110 }, end];
        const pts = [];
        for (let i = 0, len = 0; i <= 48; i++) {
            const t = i / 48;
            const u = 1 - t;
            const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
            const x = k.reduce((s, w, j) => s + w * p[j].x, 0);
            const y = k.reduce((s, w, j) => s + w * p[j].y, 0);
            if (i) len += Math.hypot(x - pts[i - 1].x, y - pts[i - 1].y);
            pts.push({ x, y, s: len });
        }
        return pts;
    };

    const at = (pts, s) => {
        let i = 1;
        while (i < pts.length - 1 && pts[i].s < s) i++;
        const a = pts[i - 1];
        const b = pts[i];
        const f = Math.min(1, Math.max(0, (s - a.s) / (b.s - a.s || 1)));
        return [a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f];
    };

    const dash = (pts, s, length) => {
        ctx.moveTo(...at(pts, s));
        ctx.lineTo(...at(pts, s + length));
    };

    // SYN out, SYN-ACK back, ACK out, then a steady packet stream.
    const drawHandshake = (now) => {
        const { pts, since, leaving } = link;
        const len = pts[pts.length - 1].s;
        // A frame's timestamp can trail the event that set the link: clamp, never drop.
        const age = Math.max(0, now - since);
        const fade = isStill() ? 1 : Math.min(1, leaving ? 1 - (now - leaving) / 300 : age / 200);
        if (leaving && fade <= 0) return (link = null);
        ctx.lineCap = 'round';
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.22 * fade;
        ctx.lineWidth = 1;
        ctx.beginPath();
        pts.forEach((p) => ctx.lineTo(p.x, p.y));
        ctx.stroke();
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.9 * fade;
        ctx.beginPath();
        const step = Math.floor(age / STEP_MS);
        if (step < 3 && !isStill()) {
            const f = (age % STEP_MS) / STEP_MS;
            dash(pts, (step === 1 ? 1 - f : f) * len - 7, 14);
        } else {
            for (let s = isStill() ? 0 : (age * 0.06) % PACKET_GAP; s < len; s += PACKET_GAP) dash(pts, s, 6);
        }
        ctx.stroke();
    };

    const simulate = (now, dt) => {
        // A client ping that reaches the heading gets an ACK ring back.
        const arrived = rings.filter((ring) => ring.toServer && radiusOf(ring, now) >= ring.toServer);
        rings = rings.filter((ring) => radiusOf(ring, now) < ring.reach + BAND)
            .map((ring) => (arrived.includes(ring) ? { ...ring, toServer: 0 } : ring));
        arrived.forEach(() => ping(server.x, server.y, 'ack', now));
        const k = Math.min(dt / 16.7, 3);
        const drag = DAMPING ** k;
        dots.forEach((d) => {
            let tx = 0;
            let ty = 0;
            let e = 0;
            if (pointer) {
                const dx = d.x - pointer.x;
                const dy = d.y - pointer.y;
                const dist = Math.hypot(dx, dy) || 1;
                if (dist < REACH) {
                    e = (1 - dist / REACH) ** 2;
                    tx = (dx / dist) * PUSH * e;
                    ty = (dy / dist) * PUSH * e;
                }
            }
            rings.forEach((ring) => {
                const r = radiusOf(ring, now);
                const band = 1 - Math.abs(Math.hypot(d.x - ring.x, d.y - ring.y) - r) / BAND;
                if (band <= 0) return;
                const lift = band * (1 - r / (ring.reach + BAND)) * (ring.kind === 'server' ? 0.7 : 1);
                ty -= lift * 4;
                e = Math.max(e, lift);
            });
            d.vx = (d.vx + (tx - d.ox) * SPRING * k) * drag;
            d.vy = (d.vy + (ty - d.oy) * SPRING * k) * drag;
            d.ox += d.vx * k;
            d.oy += d.vy * k;
            d.e = e;
        });
    };

    const draw = (now) => {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = ink;
        ctx.globalAlpha = DOT_ALPHA;
        dots.forEach((d) => ctx.fillRect(d.x + d.ox - DOT / 2, d.y + d.oy - DOT / 2, DOT, DOT));
        ctx.fillStyle = accent;
        dots.forEach((d) => {
            if (d.e < 0.03) return;
            const s = DOT + d.e * 1.6;
            ctx.globalAlpha = Math.min(1, d.e * 1.1);
            ctx.fillRect(d.x + d.ox - s / 2, d.y + d.oy - s / 2, s, s);
        });
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1;
        rings.forEach((ring) => {
            const r = radiusOf(ring, now);
            ctx.globalAlpha = 0.14 * Math.max(0, 1 - r / ring.reach);
            ctx.beginPath();
            ctx.arc(ring.x, ring.y, r, 0, Math.PI * 2);
            ctx.stroke();
        });
        if (link) drawHandshake(now);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(mask, 0, 0, W, H);
        ctx.globalCompositeOperation = 'source-over';
    };

    // Paused or reduced motion: a still lattice with one faint ring round the heading.
    const drawStill = () => {
        const now = performance.now();
        if (link && link.leaving) link = null;
        dots.forEach((d) => Object.assign(d, { ox: 0, oy: 0, vx: 0, vy: 0, e: 0 }));
        rings = [{ x: server.x, y: server.y, kind: 'server', born: now - 240 / SPEED, reach: 900 }];
        simulate(now, 0);
        draw(now);
        rings = [];
    };

    const frame = (now) => {
        const dt = Math.min(now - (last || now), 50);
        last = now;
        if (now >= nextPing) {
            ping(server.x, server.y, 'server', now);
            nextPing = now + 3000 + Math.random() * 2000;
        }
        simulate(now, dt);
        draw(now);
        rafId = requestAnimationFrame(frame);
    };

    const syncLoop = () => {
        const shouldRun = isOnScreen && !document.hidden && !isStill();
        if (shouldRun === Boolean(rafId)) return;
        cancelAnimationFrame(rafId);
        last = 0;
        rafId = shouldRun ? requestAnimationFrame(frame) : 0;
        if (!rafId) drawStill();
    };

    const resize = () => {
        if (!section.clientWidth || !section.clientHeight) return;
        W = section.clientWidth;
        H = section.clientHeight;
        dpr = Math.min(devicePixelRatio, MAX_DPR);
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
        build();
        if (link) link.pts = route(link.el);
        if (!rafId) drawStill();
    };

    let resizeTimer;
    const scheduleResize = () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(resize, 150);
    };

    // ---- Visitor input: hover or focus runs the handshake; touch taps stand in for hover ----
    const syncLink = () => {
        const el = hovered || focused;
        const now = performance.now();
        if (el && (!link || link.el !== el || link.leaving)) link = { el, pts: route(el), since: now, leaving: 0 };
        else if (!el && link && !link.leaving) link.leaving = now;
        if (!rafId) drawStill();
    };

    const local = (event) => {
        const box = section.getBoundingClientRect();
        return { x: event.clientX - box.left, y: event.clientY - box.top };
    };

    section.addEventListener('pointermove', (event) => {
        // Touch drags are scrolls: no displacement.
        pointer = event.pointerType === 'mouse' && !isStill() ? local(event) : null;
    });
    section.addEventListener('pointerleave', () => {
        pointer = null;
        hovered = null;
        syncLink();
    });
    section.addEventListener('pointerover', (event) => {
        if (event.pointerType !== 'mouse') return;
        hovered = event.target.closest('[data-port]');
        syncLink();
    });
    section.addEventListener('pointerdown', (event) => {
        if (event.pointerType === 'mouse') return;
        hovered = event.target.closest('[data-port]');
        syncLink();
    });
    section.addEventListener('focusin', (event) => {
        focused = event.target.closest('[data-port]');
        syncLink();
    });
    section.addEventListener('focusout', () => {
        // A window blur keeps focus where it was: keep the line too.
        if (!document.hasFocus()) return;
        focused = null;
        syncLink();
    });
    section.addEventListener('click', (event) => {
        if (!rafId || String(getSelection()) || event.target.closest('a, button, p, h2')) return;
        const { x, y } = local(event);
        ping(x, y, 'client', performance.now());
    });

    resize();

    new ResizeObserver(scheduleResize).observe(section);
    mobileQuery.addEventListener('change', scheduleResize);
    if (document.fonts) document.fonts.ready.then(scheduleResize);

    new IntersectionObserver((entries) => {
        isOnScreen = entries[0].isIntersecting;
        syncLoop();
    }, { rootMargin: '120px 0px' }).observe(section);

    document.addEventListener('visibilitychange', syncLoop);
    motionQuery.addEventListener('change', syncLoop);

    // Theme flip
    new MutationObserver(() => {
        ink = read('--text-muted');
        accent = read('--accent');
        if (!rafId) drawStill();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
