/* ==========================================================
   SOBEJAN SRIKANTHAN — Skills traffic background
   A perspective grid floor recedes to a horizon under the heading, with a
   soft red glow on the horizon, and drifts slowly toward the viewer.
   One network cable snakes through every lane of #skills, passing
   through each tool's logo. Small trains of data bits travel along it;
   a logo flashes a ring as traffic passes through, and hovering a tool
   (or focusing a link in its lane) sends a burst from it. Decorative only.
   ========================================================== */

(() => {
    const section = document.getElementById('skills');
    const canvas = section && section.querySelector('.skills__flow');
    const ctx = canvas && canvas.getContext('2d');
    if (!ctx) return;

    const root = document.documentElement;
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const isReduced = () => motionQuery.matches;

    const EDGE_INSET = 24;             // the cable turns this far outside the tool grid
    const ROW_TOLERANCE = 8;           // px: logos this close in y share a row
    const CORNER_RADIUS = 18;
    const CORNER_STEPS = 6;
    const PX_PER_PACKET = 170;
    const SPEED_MIN = 45;              // px per second
    const SPEED_MAX = 90;
    const BURST_COUNT = 3;
    const BURST_SPEED = 260;
    const BURST_RANGE = 520;           // px a burst travels before it fades
    const TRAIN = 4;                   // bits per packet
    const TRAIN_GAP = 6;
    const BIT = 3;
    const CABLE_ALPHA = 0.22;
    const BIT_ALPHA = 0.55;
    const HALO_MS = 900;
    const HALO_GROW = 12;
    const HALO_ALPHA = 0.45;
    const FLOOR_COL_DESKTOP = 150;     // floor grid spacing at the bottom edge, px
    const FLOOR_COL_MOBILE = 84;
    const FLOOR_CAMERA = 1.2;          // camera distance, as a share of the floor's screen depth
    const FLOOR_ALPHA = 0.13;
    const FLOOR_FLATTEN = 0.55;        // < 1 eases the perspective so rows reach up the tall section
    const FLOOR_FULL_GAP = 18;         // rows closer than this (px) fade out, so the far floor never bands
    const FLOOR_MIN_GAP = 3;
    const FLOOR_FADE = 0.14;           // share of the depth over which lines fade in from the horizon
    const FLOOR_SPEED = 0.1;           // tiles per second toward the viewer
    const FLOOR_STATIC_PHASE = 0.35;   // reduced motion: the frame we freeze on
    const GLOW_ALPHA = 0.16;
    const MOBILE_BREAKPOINT = 768;
    const MAX_DPR = 2;
    const MAX_FRAME_MS = 50;
    const RESIZE_DEBOUNCE_MS = 150;
    const SEED = 0x7cb;

    const createRandom = (seed) => {
        let state = seed >>> 0;
        return () => {
            state = (state + 0x6d2b79f5) >>> 0;
            let t = state;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    };

    const readColors = () => {
        const styles = getComputedStyle(root);
        return { ink: styles.getPropertyValue('--text-muted').trim(), accent: styles.getPropertyValue('--accent').trim() };
    };

    // Layout position inside the section. Ignores transforms, so reveal motion can't skew it.
    const offsetIn = (el) => {
        let x = 0;
        let y = 0;
        for (let node = el; node && node !== section; node = node.offsetParent) {
            x += node.offsetLeft;
            y += node.offsetTop;
        }
        return { x, y };
    };

    /* ---- Cable: rows of logos joined by U-turns in the gutters ---- */
    const buildCable = (width) => {
        const nodes = [...section.querySelectorAll('.stack__node')];
        const grid = section.querySelector('.stack__tools');
        if (!nodes.length || !grid) return null;

        const gridLeft = offsetIn(grid).x;
        const left = Math.max(6, gridLeft - EDGE_INSET);
        const right = Math.min(width - 6, gridLeft + grid.offsetWidth + EDGE_INSET);
        const stations = nodes.map((node) => {
            const at = offsetIn(node);
            const r = node.offsetWidth / 2;
            return { item: node.closest('.stack__item'), x: at.x + r, y: at.y + node.offsetHeight / 2, r, s: 0, hitAt: -Infinity };
        });

        const rows = [...stations]
            .sort((a, b) => a.y - b.y || a.x - b.x)
            .reduce((list, station) => {
                const last = list[list.length - 1];
                return last && Math.abs(last.y - station.y) < ROW_TOLERANCE
                    ? [...list.slice(0, -1), { ...last, items: [...last.items, station] }]
                    : [...list, { y: station.y, items: [station] }];
            }, []);

        const path = [];
        const push = (x, y) => {
            const last = path[path.length - 1];
            path.push({ x, y, s: last ? last.s + Math.hypot(x - last.x, y - last.y) : 0 });
        };
        const arc = (cx, cy, r, from, to) => {
            for (let i = 0; i <= CORNER_STEPS; i += 1) {
                const a = from + ((to - from) * i) / CORNER_STEPS;
                push(cx + r * Math.cos(a), cy + r * Math.sin(a));
            }
        };

        push(0, rows[0].y);
        rows.forEach((row, k) => {
            const dir = k % 2 ? -1 : 1;
            const start = path[path.length - 1];
            row.items.forEach((station) => { station.s = start.s + Math.abs(station.x - start.x); });
            const next = rows[k + 1];
            if (!next) {
                push(dir > 0 ? width : 0, row.y);
                return;
            }
            const r = Math.min(CORNER_RADIUS, (next.y - row.y) / 2);
            const cx = (dir > 0 ? right : left) - dir * r;
            push(cx, row.y);
            arc(cx, row.y + r, r, -Math.PI / 2, -Math.PI / 2 + (dir * Math.PI) / 2);
            arc(cx, next.y - r, r, dir > 0 ? 0 : Math.PI, Math.PI / 2);
        });

        return { path, stations, total: path[path.length - 1].s };
    };

    const pointAt = (s) => {
        const { path } = cable;
        let lo = 0;
        let hi = path.length - 1;
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (path[mid].s < s) lo = mid; else hi = mid;
        }
        const a = path[lo];
        const b = path[hi];
        const t = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0;
        return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    };

    const createPackets = (total) => {
        const random = createRandom(SEED);
        const count = Math.max(4, Math.round(total / PX_PER_PACKET));
        return Array.from({ length: count }, (_, i) => ({
            s: ((i + random() * 0.6) * total) / count,
            speed: SPEED_MIN + random() * (SPEED_MAX - SPEED_MIN),
        }));
    };

    /* ---- State ---- */
    let size = { width: 0, height: 0, dpr: 1 };
    let colors = readColors();
    let cable = null;
    let floor = null;                  // { horizon, col }
    let floorPhase = FLOOR_STATIC_PHASE;
    let packets = [];
    let lastTime = 0;
    let rafId = 0;
    let isOnScreen = false;

    const markHits = (from, to, now) => {
        cable.stations.forEach((station) => {
            if (station.s > from && station.s <= to) station.hitAt = now;
        });
    };

    const step = (dt, now) => {
        floorPhase = (floorPhase + dt * FLOOR_SPEED) % 1;
        const end = cable.total + TRAIN * TRAIN_GAP;
        packets = packets.flatMap((packet) => {
            const s = packet.s + packet.speed * dt;
            markHits(packet.s, s, now);
            if (packet.origin !== undefined) return s - packet.origin > BURST_RANGE || s > end ? [] : [{ ...packet, s }];
            return [{ ...packet, s: s > end ? 0 : s }];
        });
    };

    /* ---- Drawing ---- */
    // Ground plane seen from a camera above it: screen offset from the horizon falls off with
    // depth z as (camera / z) ** FLOOR_FLATTEN (1 would be true perspective).
    const drawFloor = () => {
        const { horizon, col } = floor;
        const depth = size.height - horizon;
        if (depth <= 0) return;
        const vx = size.width / 2;
        const camera = depth * FLOOR_CAMERA;

        ctx.strokeStyle = colors.ink;
        ctx.lineWidth = 1;
        ctx.globalAlpha = FLOOR_ALPHA;
        ctx.beginPath();
        const reach = Math.ceil(vx / col) * 4;
        for (let k = -reach; k <= reach; k += 1) {
            ctx.moveTo(vx, horizon);
            ctx.lineTo(vx + k * col, size.height);
        }
        ctx.stroke();

        // Rows step one column width in depth.
        const rowY = (z) => horizon + depth * (camera / z) ** FLOOR_FLATTEN;
        for (let i = 0; ; i += 1) {
            const z = camera + (i - floorPhase) * col;
            const y = rowY(z);
            const gap = y - rowY(z + col);
            if (gap < FLOOR_MIN_GAP) break;
            if (y > size.height) continue;
            ctx.globalAlpha = FLOOR_ALPHA * Math.min(1, gap / FLOOR_FULL_GAP);
            ctx.beginPath();
            ctx.moveTo(0, Math.round(y) + 0.5);
            ctx.lineTo(size.width, Math.round(y) + 0.5);
            ctx.stroke();
        }

        // Fade everything in from the horizon, then light the horizon.
        const fadeEnd = horizon + depth * FLOOR_FADE;
        const fade = ctx.createLinearGradient(0, horizon, 0, fadeEnd);
        fade.addColorStop(0, 'rgba(0, 0, 0, 1)');
        fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = fade;
        ctx.fillRect(0, horizon - 1, size.width, fadeEnd - horizon + 1);
        ctx.globalCompositeOperation = 'source-over';

        ctx.save();
        ctx.translate(vx, horizon);
        ctx.scale(1, 0.22);
        const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size.width * 0.55);
        glow.addColorStop(0, colors.accent);
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.globalAlpha = GLOW_ALPHA;
        ctx.fillStyle = glow;
        ctx.fillRect(-size.width, -size.width * 0.55, size.width * 2, size.width * 1.1);
        ctx.restore();
    };

    const drawCable = () => {
        ctx.beginPath();
        cable.path.forEach(({ x, y }, i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.globalAlpha = CABLE_ALPHA;
        ctx.strokeStyle = colors.ink;
        ctx.lineWidth = 1;
        ctx.stroke();
    };

    const drawHalos = (now) => {
        ctx.strokeStyle = colors.accent;
        ctx.lineWidth = 1.5;
        cable.stations.forEach((station) => {
            const p = (now - station.hitAt) / HALO_MS;
            if (p < 0 || p >= 1) return;
            ctx.globalAlpha = (1 - p) * HALO_ALPHA;
            ctx.beginPath();
            ctx.arc(station.x, station.y, station.r + 2 + p * HALO_GROW, 0, Math.PI * 2);
            ctx.stroke();
        });
    };

    const drawPacket = (packet) => {
        const fade = packet.origin === undefined ? 1 : 1 - (packet.s - packet.origin) / BURST_RANGE;
        for (let i = 0; i < TRAIN; i += 1) {
            const s = packet.s - i * TRAIN_GAP;
            if (s < 0 || s > cable.total) continue;
            const { x, y } = pointAt(s);
            ctx.globalAlpha = Math.max(0, fade) * (i ? BIT_ALPHA * (1 - i / TRAIN) : 0.9);
            ctx.fillStyle = i ? colors.ink : colors.accent;
            ctx.fillRect(x - BIT / 2, y - BIT / 2, BIT, BIT);
        }
    };

    const draw = (now) => {
        ctx.clearRect(0, 0, size.width, size.height);
        if (floor) drawFloor();
        if (!cable) return;
        drawCable();
        drawHalos(now);
        packets.forEach(drawPacket);
        ctx.globalAlpha = 1;
    };

    /* ---- Loop: only while on screen, visible and motion is allowed ---- */
    const frame = (now) => {
        const dt = Math.min(now - lastTime, MAX_FRAME_MS) / 1000;
        lastTime = now;
        if (cable) step(dt, now);
        draw(now);
        rafId = requestAnimationFrame(frame);
    };

    const shouldRun = () => isOnScreen && !document.hidden && !isReduced();

    const syncLoop = () => {
        if (shouldRun() && !rafId) {
            lastTime = performance.now();
            rafId = requestAnimationFrame(frame);
        } else if (!shouldRun() && rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
        }
    };

    /* ---- Bursts from a hovered tool or a focused lane ---- */
    const burstFrom = (station) => {
        if (!station || isReduced()) return;
        station.hitAt = performance.now();
        const burst = Array.from({ length: BURST_COUNT }, (_, i) => ({
            s: station.s + i * TRAIN * TRAIN_GAP * 1.6,
            speed: BURST_SPEED,
            origin: station.s,
        }));
        packets = [...packets, ...burst];
    };

    section.addEventListener('pointerover', (event) => {
        const item = event.target.closest('.stack__item');
        if (!cable || !item || item.contains(event.relatedTarget)) return;
        burstFrom(cable.stations.find((station) => station.item === item));
    });

    section.addEventListener('focusin', (event) => {
        const lane = event.target.closest('.stack__lane');
        if (!cable || !lane) return;
        burstFrom(cable.stations.find((station) => lane.contains(station.item)));
    });

    /* ---- Sizing ---- */
    const resize = () => {
        const width = section.clientWidth;
        const height = section.clientHeight;
        if (!width || !height) return;
        const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
        size = { width, height, dpr };
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const banner = section.querySelector('.skills__banner');
        floor = banner ? {
            horizon: banner.offsetTop + banner.offsetHeight,
            col: width < MOBILE_BREAKPOINT ? FLOOR_COL_MOBILE : FLOOR_COL_DESKTOP,
        } : null;
        if (isReduced()) floorPhase = FLOOR_STATIC_PHASE;
        cable = buildCable(width);
        packets = cable ? createPackets(cable.total) : [];
        draw(performance.now());
    };

    let resizeTimer;
    const scheduleResize = () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(resize, RESIZE_DEBOUNCE_MS);
    };

    /* ---- Wiring ---- */
    resize();

    if ('ResizeObserver' in window) {
        new ResizeObserver(scheduleResize).observe(section);
    } else {
        window.addEventListener('resize', scheduleResize, { passive: true });
    }

    if ('IntersectionObserver' in window) {
        new IntersectionObserver((entries) => {
            isOnScreen = entries.some((entry) => entry.isIntersecting);
            syncLoop();
        }, { rootMargin: '120px 0px' }).observe(section);
    } else {
        isOnScreen = true;
        syncLoop();
    }

    document.addEventListener('visibilitychange', syncLoop);

    motionQuery.addEventListener('change', () => {
        if (isReduced()) floorPhase = FLOOR_STATIC_PHASE;
        if (isReduced() && cable) {
            packets = createPackets(cable.total);
            cable.stations.forEach((station) => { station.hitAt = -Infinity; });
            draw(performance.now());
        }
        syncLoop();
    });

    // theme.js flips data-theme on <html>: re-read the tokens and repaint.
    new MutationObserver(() => {
        colors = readColors();
        if (!rafId) draw(performance.now());
    }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
})();
