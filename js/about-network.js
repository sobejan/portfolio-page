/* ==========================================================
   SOBEJAN SRIKANTHAN — About network background
   A quiet network map behind #about: sparse nodes, thin links,
   slow packets, and now and then one node flagged red.
   Decorative only: the canvas is aria-hidden and ignores the pointer.
   ========================================================== */

(() => {
    const section = document.getElementById('about');
    const canvas = section ? section.querySelector('.about__network') : null;
    const ctx = canvas ? canvas.getContext('2d') : null;
    if (!section || !ctx) return;

    const root = document.documentElement;
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const prefersReducedMotion = () => reducedMotionQuery.matches;

    const MAX_NODES_DESKTOP = 40;
    const MAX_NODES_MOBILE = 18;
    const MIN_NODES = 10;
    const MOBILE_BREAKPOINT = 768;
    const AREA_PER_NODE = 26000;       // px² of section per node
    const GRID_JITTER = 0.72;          // share of a grid cell a node may wander
    const LINKS_PER_NODE = 2;
    const MAX_LINK_SPACINGS = 2.2;     // longest link, in average node spacings
    const NODE_RADIUS = 1.75;
    const NODE_ALPHA = 0.42;           // applied to --text-muted
    const LINE_WIDTH = 1;
    const PACKET_PER_LINK = 0.2;
    const MAX_PACKETS = 9;
    const PACKET_SPEED = 26;           // px per second
    const PACKET_RADIUS = 1.9;
    const PACKET_TAIL = 14;            // px
    const PACKET_ALPHA = 0.8;
    const TAIL_ALPHA = 0.3;
    const FLAG_FIRST_MS = 1800;
    const FLAG_GAP_MIN_MS = 3800;
    const FLAG_GAP_MAX_MS = 6800;
    const FLAG_DURATION_MS = 1900;
    const FLAG_RING_RADIUS = 20;
    const STATIC_FLAG_PROGRESS = 0.3;  // reduced motion: freeze the pulse here
    const RESIZE_DEBOUNCE_MS = 150;
    const MAX_DPR = 2;
    const MAX_FRAME_MS = 50;
    const SEED = 0x5ec0de;

    /* ---- Seeded random, so the map is the same on every visit ---- */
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
    let random = createRandom(SEED);
    const pick = (list) => list[Math.floor(random() * list.length)];
    const between = (min, max) => min + random() * (max - min);

    /* ---- Colours come from the theme tokens ---- */
    const readColors = () => {
        const styles = getComputedStyle(root);
        const token = (name) => styles.getPropertyValue(name).trim();
        return {
            line: token('--border-subtle'),
            node: token('--text-muted'),
            accent: token('--accent'),
            glow: token('--accent-glow'),
        };
    };

    /* ---- Network layout ---- */
    const nodeCount = (width, height) => {
        const cap = width < MOBILE_BREAKPOINT ? MAX_NODES_MOBILE : MAX_NODES_DESKTOP;
        return Math.max(MIN_NODES, Math.min(cap, Math.round((width * height) / AREA_PER_NODE)));
    };

    // Jittered grid: even coverage without looking like a grid.
    const createNodes = (width, height, count) => {
        const cols = Math.max(2, Math.round(Math.sqrt((count * width) / height)));
        const rows = Math.max(2, Math.ceil(count / cols) + 1);
        const cellW = width / cols;
        const cellH = height / rows;
        const cells = [];
        for (let row = 0; row < rows; row += 1) {
            for (let col = 0; col < cols; col += 1) {
                cells.push({
                    x: (col + 0.5 + (random() - 0.5) * GRID_JITTER) * cellW,
                    y: (row + 0.5 + (random() - 0.5) * GRID_JITTER) * cellH,
                    sort: random(),
                });
            }
        }
        return cells
            .sort((a, b) => a.sort - b.sort)
            .slice(0, count)
            .map(({ x, y }) => ({ x, y }));
    };

    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

    const createLinks = (nodes, maxLength) => {
        const seen = new Set();
        return nodes.flatMap((node, i) => nodes
            .map((other, j) => ({ j, length: distance(node, other) }))
            .filter(({ j, length }) => j !== i && length <= maxLength)
            .sort((a, b) => a.length - b.length)
            .slice(0, LINKS_PER_NODE)
            .map(({ j, length }) => ({ a: Math.min(i, j), b: Math.max(i, j), length }))
            .filter(({ a, b }) => {
                const key = `${a}-${b}`;
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
            }));
    };

    const createAdjacency = (nodes, links) => nodes.map((_, i) => links
        .map((link, index) => (link.a === i || link.b === i ? index : -1))
        .filter((index) => index !== -1));

    const createNetwork = (width, height) => {
        const count = nodeCount(width, height);
        const nodes = createNodes(width, height, count);
        const spacing = Math.sqrt((width * height) / count);
        const links = createLinks(nodes, spacing * MAX_LINK_SPACINGS);
        return { nodes, links, adjacency: createAdjacency(nodes, links) };
    };

    /* ---- Packets and flags ---- */
    const otherEnd = (link, from) => (link.a === from ? link.b : link.a);

    const spawnPacket = (network) => {
        const linkIndex = Math.floor(random() * network.links.length);
        const link = network.links[linkIndex];
        return { link: linkIndex, from: random() < 0.5 ? link.a : link.b, t: random() };
    };

    const createPackets = (network) => {
        const count = Math.min(MAX_PACKETS, Math.round(network.links.length * PACKET_PER_LINK));
        return Array.from({ length: count }, () => spawnPacket(network));
    };

    // Route onward from the node a packet reached, avoiding a straight bounce back.
    const routeOnward = (network, packet, node, carry) => {
        const exits = network.adjacency[node].filter((index) => index !== packet.link);
        const next = exits.length ? pick(exits) : packet.link;
        return { link: next, from: node, t: carry };
    };

    const nextFlagGap = () => between(FLAG_GAP_MIN_MS, FLAG_GAP_MAX_MS);

    /* ---- Scene state ---- */
    let size = { width: 0, height: 0, dpr: 1 };
    let colors = readColors();
    let network = { nodes: [], links: [], adjacency: [] };
    let packets = [];
    let flag = null;
    let nextFlagAt = 0;
    let lastTime = 0;
    let rafId = 0;
    let isOnScreen = false;

    const setupScene = (now) => {
        random = createRandom(SEED);
        network = createNetwork(size.width, size.height);
        packets = network.links.length ? createPackets(network) : [];
        if (prefersReducedMotion()) {
            const busiest = network.adjacency
                .map((exits, node) => ({ node, degree: exits.length }))
                .sort((a, b) => b.degree - a.degree)[0];
            flag = busiest ? { node: busiest.node, start: now - FLAG_DURATION_MS * STATIC_FLAG_PROGRESS } : null;
        } else {
            flag = null;
            nextFlagAt = now + FLAG_FIRST_MS;
        }
    };

    const advancePacket = (packet, dt, now) => {
        const link = network.links[packet.link];
        const t = packet.t + (PACKET_SPEED * dt) / link.length;
        if (t < 1) return { ...packet, t };

        const arrivedAt = otherEnd(link, packet.from);
        if (!flag && now >= nextFlagAt) {
            // The request is flagged at this node: it stops here and a new one starts elsewhere.
            flag = { node: arrivedAt, start: now };
            nextFlagAt = now + FLAG_DURATION_MS + nextFlagGap();
            return spawnPacket(network);
        }
        return routeOnward(network, packet, arrivedAt, t - 1);
    };

    const step = (dt, now) => {
        packets = packets.map((packet) => advancePacket(packet, dt, now));
        if (flag && now - flag.start > FLAG_DURATION_MS) flag = null;
    };

    /* ---- Drawing ---- */
    const drawLinks = () => {
        ctx.beginPath();
        network.links.forEach(({ a, b }) => {
            ctx.moveTo(network.nodes[a].x, network.nodes[a].y);
            ctx.lineTo(network.nodes[b].x, network.nodes[b].y);
        });
        ctx.strokeStyle = colors.line;
        ctx.lineWidth = LINE_WIDTH;
        ctx.stroke();
    };

    const drawNodes = () => {
        ctx.beginPath();
        network.nodes.forEach(({ x, y }) => {
            ctx.moveTo(x + NODE_RADIUS, y);
            ctx.arc(x, y, NODE_RADIUS, 0, Math.PI * 2);
        });
        ctx.globalAlpha = NODE_ALPHA;
        ctx.fillStyle = colors.node;
        ctx.fill();
        ctx.globalAlpha = 1;
    };

    const drawPacket = (packet) => {
        const link = network.links[packet.link];
        const start = network.nodes[packet.from];
        const end = network.nodes[otherEnd(link, packet.from)];
        const ux = (end.x - start.x) / link.length;
        const uy = (end.y - start.y) / link.length;
        const travelled = packet.t * link.length;
        const tail = Math.min(PACKET_TAIL, travelled);
        const x = start.x + ux * travelled;
        const y = start.y + uy * travelled;

        ctx.globalAlpha = TAIL_ALPHA;
        ctx.beginPath();
        ctx.moveTo(x - ux * tail, y - uy * tail);
        ctx.lineTo(x, y);
        ctx.strokeStyle = colors.accent;
        ctx.lineWidth = PACKET_RADIUS;
        ctx.stroke();

        ctx.globalAlpha = PACKET_ALPHA;
        ctx.beginPath();
        ctx.arc(x, y, PACKET_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = colors.accent;
        ctx.fill();
        ctx.globalAlpha = 1;
    };

    const easeOut = (p) => 1 - (1 - p) ** 3;

    const drawFlag = (now) => {
        if (!flag) return;
        const progress = Math.min(1, Math.max(0, (now - flag.start) / FLAG_DURATION_MS));
        const fade = 1 - progress;
        const { x, y } = network.nodes[flag.node];
        const ring = NODE_RADIUS + easeOut(progress) * FLAG_RING_RADIUS;

        ctx.globalAlpha = fade;
        ctx.beginPath();
        ctx.arc(x, y, ring, 0, Math.PI * 2);
        ctx.fillStyle = colors.glow;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(x, y, NODE_RADIUS + 1, 0, Math.PI * 2);
        ctx.fillStyle = colors.accent;
        ctx.fill();
        ctx.globalAlpha = 1;
    };

    const draw = (now) => {
        ctx.clearRect(0, 0, size.width, size.height);
        drawLinks();
        drawNodes();
        drawFlag(now);
        packets.forEach(drawPacket);
    };

    /* ---- Loop: only while on screen, visible and motion is allowed ---- */
    const frame = (now) => {
        const dt = Math.min(now - lastTime, MAX_FRAME_MS) / 1000;
        lastTime = now;
        step(dt, now);
        draw(now);
        rafId = requestAnimationFrame(frame);
    };

    const shouldRun = () => isOnScreen && !document.hidden && !prefersReducedMotion();

    const syncLoop = () => {
        if (shouldRun() && !rafId) {
            lastTime = performance.now();
            rafId = requestAnimationFrame(frame);
        } else if (!shouldRun() && rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
        }
    };

    /* ---- Sizing ---- */
    const resize = () => {
        const width = section.clientWidth;
        const height = section.clientHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
        if (!width || !height) return;
        if (width === size.width && height === size.height && dpr === size.dpr) return;

        size = { width, height, dpr };
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        lastTime = performance.now();
        setupScene(lastTime);
        draw(lastTime);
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

    reducedMotionQuery.addEventListener('change', () => {
        lastTime = performance.now();
        setupScene(lastTime);
        draw(lastTime);
        syncLoop();
    });

    // theme.js flips data-theme on <html>: re-read the tokens and repaint.
    new MutationObserver(() => {
        colors = readColors();
        if (!rafId) draw(lastTime);
    }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
})();
