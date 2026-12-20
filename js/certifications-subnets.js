/* SOBEJAN SRIKANTHAN — Credentials subnets: hairlines halve the section like address blocks. */

(() => {
    const section = document.getElementById('certifications');
    const canvas = section && section.querySelector('.certifications__subnets');
    const ctx = canvas && canvas.getContext('2d');
    if (!ctx) return;

    const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');

    const MAX_DEPTH = 7;
    const MIN_SIDE = 80;
    const STOP_CHANCE = 0.3;
    const LINE_ALPHA = [0.42, 0.34, 0.28, 0.22, 0.18, 0.15, 0.12];
    const TICK = 4;
    const FILL_ALPHA = 0.06;
    const HOLD_MS = 5200;
    const FADE_MS = 1800;
    const TEXT = '.certifications__head > *, .track__tag, .track__copy > *, .track__leg-head > *, .track__num, .track__name';
    const MASK_PAD = 6;
    const MASK_SCALE = 0.5;
    const MAX_DPR = 2;
    const RESIZE_DEBOUNCE_MS = 150;
    const SEED = 0x2027;

    const readInk = () => getComputedStyle(document.documentElement).getPropertyValue('--text-muted').trim();

    // Ignores transforms.
    const offsetIn = (el) => {
        let x = 0;
        let y = 0;
        for (let node = el; node && node !== section; node = node.offsetParent) {
            x += node.offsetLeft;
            y += node.offsetTop;
        }
        return { x, y };
    };

    const stops = [...section.querySelectorAll('.track__stop')];
    const line = section.querySelector('.track__line');
    let size = { width: 0, height: 0 };
    let dpr = 1;
    let ink = readInk();
    let blocks = [];
    let lines = [];
    let layer = null;
    let mask = null;
    let lit = { from: -1, to: -1, since: 0 };
    let rafId = 0;
    let isOnScreen = false;

    // Halve the longer side until blocks are small or the dice say stop: a VLSM map.
    const partition = () => {
        let state = SEED;
        const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
        blocks = [];
        lines = [];
        const split = (x, y, w, h, depth) => {
            if (depth >= MAX_DEPTH || Math.max(w, h) < MIN_SIDE * 2 || (depth >= 2 && random() < STOP_CHANCE)) {
                blocks.push({ x, y, w, h });
                return;
            }
            const isVertical = w >= h;
            const half = isVertical ? [w / 2, h] : [w, h / 2];
            lines.push(isVertical ? [x + w / 2, y, x + w / 2, y + h, depth] : [x, y + h / 2, x + w, y + h / 2, depth]);
            split(x, y, half[0], half[1], depth + 1);
            split(isVertical ? x + w / 2 : x, isVertical ? y : y + h / 2, half[0], half[1], depth + 1);
        };
        split(0, 0, size.width, size.height, 0);
    };

    const offscreen = (w, h) => {
        const off = document.createElement('canvas');
        off.width = w;
        off.height = h;
        return off;
    };

    // Hairlines, ticked at both ends.
    const buildLayer = () => {
        const off = offscreen(canvas.width, canvas.height);
        const oc = off.getContext('2d');
        oc.setTransform(dpr, 0, 0, dpr, 0, 0);
        oc.strokeStyle = ink;
        lines.forEach(([ax, ay, bx, by, depth]) => {
            const [x1, y1, x2, y2] = [ax, ay, bx, by].map((v) => Math.round(v) + 0.5);
            const [dx, dy] = x1 === x2 ? [TICK, 0] : [0, TICK];
            oc.globalAlpha = LINE_ALPHA[Math.min(depth, LINE_ALPHA.length - 1)];
            oc.beginPath();
            oc.moveTo(x1, y1);
            oc.lineTo(x2, y2);
            [[x1, y1], [x2, y2]].forEach(([tx, ty]) => {
                oc.moveTo(tx - dx, ty - dy);
                oc.lineTo(tx + dx, ty + dy);
            });
            oc.stroke();
        });
        return off;
    };

    // Soft cut-out around text, as in the radar.
    const buildMask = () => {
        const off = offscreen(Math.ceil(size.width * MASK_SCALE), Math.ceil(size.height * MASK_SCALE));
        const mc = off.getContext('2d');
        mc.filter = `blur(${MASK_SCALE}px)`;
        mc.scale(MASK_SCALE, MASK_SCALE);
        mc.beginPath();
        section.querySelectorAll(TEXT).forEach((el) => {
            const box = el.getBoundingClientRect();
            const { x, y } = offsetIn(el);
            const range = document.createRange();
            range.selectNodeContents(el);
            [...range.getClientRects()].forEach((r) => mc.rect(x + r.left - box.left - MASK_PAD, y + r.top - box.top - MASK_PAD, r.width + MASK_PAD * 2, r.height + MASK_PAD * 2));
        });
        mc.fill();
        return off;
    };

    // Each stop's share of the route (--f): CSS lights it as the signal passes.
    const measureRoute = () => {
        const isVertical = line.offsetHeight > line.offsetWidth;
        const length = isVertical ? line.offsetHeight : line.offsetWidth;
        if (!length) return;
        const start = offsetIn(line);
        stops.forEach((stop) => {
            const node = stop.querySelector('.track__node');
            const c = offsetIn(node);
            const along = isVertical ? c.y + node.offsetHeight / 2 - start.y : c.x + node.offsetWidth / 2 - start.x;
            stop.style.setProperty('--f', Math.min(1, Math.max(0, along / length)).toFixed(3));
        });
    };

    const pickBlock = () => {
        const small = blocks.filter((b) => b.w * b.h < (size.width * size.height) / 12);
        return blocks.indexOf(small[Math.floor(Math.random() * small.length)] || blocks[0]);
    };

    const fillBlock = (b, alpha) => {
        if (!b) return;
        ctx.globalAlpha = alpha;
        ctx.fillRect(b.x, b.y, b.w, b.h);
    };

    const draw = (now) => {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (!layer) return;
        ctx.globalAlpha = 1;
        ctx.drawImage(layer, 0, 0);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const t = motionQuery.matches ? 1 : Math.min(1, (now - lit.since) / FADE_MS);
        ctx.fillStyle = ink;
        fillBlock(blocks[lit.from], FILL_ALPHA * (1 - t));
        fillBlock(blocks[lit.to], FILL_ALPHA * t);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(mask, 0, 0, size.width, size.height);
        ctx.globalCompositeOperation = 'source-over';
    };

    const frame = (now) => {
        if (now - lit.since > HOLD_MS) lit = { from: lit.to, to: pickBlock(), since: now };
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

    const resize = () => {
        const width = section.clientWidth;
        const height = section.clientHeight;
        if (!width || !height) return;
        dpr = Math.min(devicePixelRatio, MAX_DPR);
        size = { width, height };
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        partition();
        layer = buildLayer();
        mask = buildMask();
        if (line) measureRoute();
        lit = { from: -1, to: pickBlock(), since: -FADE_MS };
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
        ink = readInk();
        if (size.width) layer = buildLayer();
        repaintIfIdle();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();
