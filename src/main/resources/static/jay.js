/*
 * jay.js: the moving parts of the site. No dependencies.
 *
 *   Strings   a small plucked-string model, drawn on canvas
 *   Hero      the strung field that hangs from the nav rule
 *   Rules     section rules that sway with the scroll and ring when crossed
 *   Pointer   mouse, touch and scroll, shared by every string on the page
 *   Theme     the light/dark toggle
 *   Intro     the opening sweep
 *
 * All of it sits on top of a page that already works. With scripts off, the layout, the
 * system-chosen theme and a still drawing of the strings remain.
 */
(() => {
    "use strict";

    const root = document.documentElement;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
    const canAnimate = () => !reduceMotion.matches;
    const canDraw = "ResizeObserver" in window && "IntersectionObserver" in window;

    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    const easeOut = (t) => 1 - Math.pow(1 - t, 3);
    const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

    /* ---------- Strings ----------
     *
     * Each string is the textbook plucked string: a sum of standing waves. Pulling it into
     * a triangle at one point sets the size of every harmonic. From there each harmonic
     * turns at its own speed and dies away at its own rate, the high ones first, which is
     * what sends a kink running along the string instead of the whole thing wobbling like
     * a skipping rope.
     */

    const TAU = Math.PI * 2;
    const HARMONICS = 6;
    const SAMPLES = 48;

    // sin(n·π·u) for every harmonic at every sample point, shared by all strings
    const SIN = Array.from({length: HARMONICS}, (_, i) =>
        Float32Array.from({length: SAMPLES + 1}, (_, j) => Math.sin(((i + 1) * Math.PI * j) / SAMPLES)));

    // Options: tone and lit (color tokens at rest and ringing), rest (opacity at rest), width,
    // pin (radius of the dot at the far end), freq (Hz), damp (1/s), limit (largest swing, px).
    function makeString(ax, ay, bx, by, options) {
        const length = Math.hypot(bx - ax, by - ay);
        return Object.assign({
            ax, ay, bx, by, length,
            nx: -(by - ay) / length,                 // unit normal: the way a positive swing moves
            ny: (bx - ax) / length,
            q: new Float32Array(HARMONICS),          // each harmonic's displacement, px
            v: new Float32Array(HARMONICS),          // each harmonic's velocity, in the same units
            stride: length < 110 ? 4 : length < 320 ? 2 : 1,   // short strings need fewer points
            level: 0,                                // 0 at rest, 1 at full swing
            awake: false,
            shown: 1                                 // share of the string drawn so far (intro)
        }, options);
    }

    // Pull the string into a triangle `amp` px high at `u` (0–1 along its length) and let go.
    function pluck(string, u, amp) {
        const at = clamp(u, 0.1, 0.9);
        const scale = (2 * amp) / (Math.PI * Math.PI * at * (1 - at));
        for (let i = 0; i < HARMONICS; i++) {
            const n = i + 1;
            string.q[i] += (scale * Math.sin(n * Math.PI * at)) / (n * n);
        }
        string.awake = true;
    }

    // Advance a ringing string by dt seconds.
    function ring(string, dt) {
        let energy = 0;
        for (let i = 0; i < HARMONICS; i++) {
            const n = i + 1;
            // Stiff wire runs a little sharp in its upper harmonics, so the shape keeps evolving
            const turn = TAU * string.freq * n * Math.sqrt(1 + 0.01 * n * n) * dt;
            const keep = Math.exp(-string.damp * Math.pow(n, 1.15) * dt);
            const cos = Math.cos(turn), sin = Math.sin(turn);
            const q = string.q[i], v = string.v[i];
            string.q[i] = (q * cos + v * sin) * keep;
            string.v[i] = (v * cos - q * sin) * keep;
            energy += string.q[i] * string.q[i] + string.v[i] * string.v[i];
        }
        if (energy < 0.002) {
            string.q.fill(0);
            string.v.fill(0);
            string.level = 0;
            string.awake = false;
        } else {
            string.level = Math.min(1, Math.sqrt(energy) / string.limit);
        }
    }

    function trace(ctx, string) {
        const ex = string.bx - string.ax, ey = string.by - string.ay;
        ctx.moveTo(string.ax, string.ay);
        if (!string.awake) {
            ctx.lineTo(string.ax + ex * string.shown, string.ay + ey * string.shown);
            return;
        }
        for (let j = string.stride; j <= SAMPLES; j += string.stride) {
            let swing = 0;
            for (let i = 0; i < HARMONICS; i++) swing += string.q[i] * SIN[i][j];
            swing = string.limit * Math.tanh(swing / string.limit);      // soft ceiling
            const u = j / SAMPLES;
            ctx.lineTo(string.ax + ex * u + string.nx * swing, string.ay + ey * u + string.ny * swing);
        }
    }

    // Where the path (x0, y0) → (x1, y1) crosses the string, as 0–1 along it, or null.
    function crossing(x0, y0, x1, y1, string) {
        const rx = x1 - x0, ry = y1 - y0;
        const sx = string.bx - string.ax, sy = string.by - string.ay;
        const denominator = rx * sy - ry * sx;
        if (denominator === 0) return null;
        const t = ((string.ax - x0) * sy - (string.ay - y0) * sx) / denominator;
        const u = ((string.ax - x0) * ry - (string.ay - y0) * rx) / denominator;
        return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? u : null;
    }

    function nearest(string, x, y) {
        const ex = string.bx - string.ax, ey = string.by - string.ay;
        const u = clamp(((x - string.ax) * ex + (y - string.ay) * ey) / (string.length * string.length), 0, 1);
        const dx = x - (string.ax + ex * u), dy = y - (string.ay + ey * u);
        return {u, distance: Math.hypot(dx, dy), side: dx * string.nx + dy * string.ny};
    }

    // Colors come from the CSS tokens, so the canvases follow the theme.
    const tones = {};
    const probe = document.createElement("i");
    probe.hidden = true;
    document.body.appendChild(probe);

    function readTones() {
        for (const name of ["steel", "copper", "rule", "accent"]) {
            probe.style.color = `var(--${name})`;
            tones[name] = getComputedStyle(probe).color;
        }
    }

    const fields = [];
    const owners = new WeakMap();

    const watcher = canDraw ? new IntersectionObserver((entries) => {
        for (const entry of entries) {
            const field = owners.get(entry.target);
            field.visible = entry.isIntersecting;
            if (!field.visible) field.pointer = null;
        }
    }, {rootMargin: "60px 0px"}) : null;

    // One canvas and the strings on it. It only runs a frame loop while something is moving.
    class Field {
        constructor(canvas, layout, curtain) {
            this.canvas = canvas;
            this.ctx = canvas.getContext("2d");
            this.layout = layout;
            this.strings = [];
            this.queue = [];                               // plucks waiting for their moment
            this.grow = curtain ? {start: null} : null;    // intro state; start: null means not yet
            this.visible = false;
            this.running = false;
            this.pointer = null;
            this.then = 0;
            this.tick = this.tick.bind(this);

            fields.push(this);
            owners.set(canvas, this);
            watcher.observe(canvas);
            new ResizeObserver(() => this.resize()).observe(canvas);
            this.resize();
        }

        resize() {
            const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
            const ratio = Math.min(window.devicePixelRatio || 1, 3);
            if (!width || !height) return;
            if (width === this.width && height === this.height && ratio === this.ratio) return;
            this.width = width;
            this.height = height;
            this.ratio = ratio;
            this.canvas.width = Math.round(width * ratio);
            this.canvas.height = Math.round(height * ratio);
            this.relayout();
        }

        relayout() {
            if (!this.width) return;
            this.strings = this.layout(this);
            if (this.grow) this.strings.forEach((string) => (string.shown = 0));
            this.queue.length = 0;
            this.pointer = null;
            if (this.grow && this.grow.start !== null) this.wake(); else this.draw();
        }

        wake() {
            if (this.running) return;
            this.running = true;
            this.then = 0;
            requestAnimationFrame(this.tick);
        }

        tick(now) {
            const dt = this.then ? Math.min((now - this.then) / 1000, 0.05) : 1 / 60;
            this.then = now;
            let busy = false;

            if (this.grow && this.grow.start !== null) {
                const {start, spread, each, after} = this.grow;
                const last = Math.max(1, this.strings.length - 1);
                let done = true;
                this.strings.forEach((string, i) => {
                    const progress = (now - start - (spread * i) / last) / each;
                    string.shown = progress <= 0 ? 0 : progress >= 1 ? 1 : easeOut(progress);
                    if (progress < 1) done = false;
                });
                if (done) {
                    this.grow = null;
                    if (after) after();
                } else {
                    busy = true;
                }
            }

            if (this.queue.length) {
                this.queue = this.queue.filter((note) => {
                    if (note.at > now) return true;
                    pluck(note.string, note.u, note.amp);
                    return false;
                });
                if (this.queue.length) busy = true;
            }

            for (const string of this.strings) {
                if (!string.awake) continue;
                ring(string, dt);
                if (string.awake) busy = true;
            }

            this.draw();
            if (busy) requestAnimationFrame(this.tick); else this.running = false;
        }

        draw() {
            const ctx = this.ctx;
            ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
            ctx.clearRect(0, 0, this.width, this.height);
            if (this.grow && this.grow.start === null) return;      // the intro hasn't begun

            for (const string of this.strings) {
                if (string.shown <= 0) continue;
                ctx.beginPath();
                trace(ctx, string);
                ctx.lineWidth = string.width;
                ctx.strokeStyle = tones[string.tone];
                ctx.globalAlpha = string.rest + (1 - string.rest) * string.level;
                ctx.stroke();

                if (string.level > 0.01) {
                    // A ringing string brightens toward its lit color and thickens a touch
                    ctx.lineWidth = string.width + 0.6 * string.level;
                    ctx.strokeStyle = tones[string.lit];
                    ctx.globalAlpha = Math.min(1, string.level * 1.5);
                    ctx.stroke();
                }

                if (string.pin && string.shown >= 1) {
                    ctx.globalAlpha = 1;
                    ctx.fillStyle = tones[string.tone];
                    ctx.beginPath();
                    ctx.arc(string.bx, string.by, string.pin, 0, TAU);
                    ctx.fill();
                }
            }
            ctx.globalAlpha = 1;
        }

        // The pointer moved to (clientX, clientY): pluck every string its path crossed.
        cross(clientX, clientY) {
            const box = this.canvas.getBoundingClientRect();
            const x = clientX - box.left, y = clientY - box.top;
            const from = this.pointer;
            this.pointer = {x, y};
            if (!from || this.grow || !canAnimate()) return;

            const mx = x - from.x, my = y - from.y;
            const travel = Math.hypot(mx, my);
            if (travel === 0 || travel > 400) return;       // a jump, not a stroke

            let touched = false;
            for (const string of this.strings) {
                const u = crossing(from.x, from.y, x, y, string);
                if (u === null) continue;
                const push = mx * string.nx + my * string.ny;       // how hard it was crossed
                const amp = clamp(Math.abs(push) * 0.45, string.limit * 0.3, string.limit);
                pluck(string, u, push < 0 ? -amp : amp);
                touched = true;
            }
            if (touched) this.wake();
        }

        // A finger came down at (clientX, clientY): pluck the nearest string within reach.
        tap(clientX, clientY) {
            if (this.grow || !canAnimate()) return;
            const box = this.canvas.getBoundingClientRect();
            const x = clientX - box.left, y = clientY - box.top;
            let best = null, reach = 26;
            for (const string of this.strings) {
                const hit = nearest(string, x, y);
                if (hit.distance >= reach) continue;
                reach = hit.distance;
                best = {string, hit};
            }
            if (!best) return;
            pluck(best.string, best.hit.u, best.string.limit * (best.hit.side < 0 ? 0.8 : -0.8));
            this.wake();
        }

        // The page scrolled by `delta` px: the first string lags like slack wire, then rings.
        sway(delta) {
            const string = this.strings[0];
            if (!string || this.grow || !canAnimate()) return;
            string.v[0] += clamp(delta, -90, 90) * 0.055;
            string.awake = true;
            this.wake();
        }

        // Run a hand across the strings from `from` to `to`, `gap` ms apart. `strength` is a
        // share of each string's limit.
        strum(strength, gap, from = 0, to = this.strings.length - 1) {
            const now = performance.now(), step = from <= to ? 1 : -1;
            for (let i = from, beat = 0; i !== to + step; i += step, beat++) {
                const string = this.strings[i];
                if (string) this.queue.push({at: now + beat * gap, string, u: 0.28, amp: -string.limit * strength});
            }
            this.wake();
        }
    }

    /* ---------- Hero ----------
     *
     * At full width there are 88 strings, one per key, hanging from the nav rule. Their
     * lengths grow by a steady ratio from treble to bass, which is what gives a grand piano
     * its curved side. The lowest quarter are copper-wound and heavier, as on the real thing.
     */

    const heroCanvas = document.getElementById("heroStrings");
    const heroName = document.querySelector(".hero h1");
    let hero = null;

    function layoutHero(field) {
        const {width, height, ratio} = field;
        const overlay = getComputedStyle(field.canvas).position === "absolute";
        const count = clamp(Math.round(width / 14.7), 26, 88);
        const longest = height - (overlay ? 20 : 6);
        const shortest = Math.min(24, longest * 0.16);
        const lengthAt = (t, k) => shortest + ((longest - shortest) * Math.expm1(k * t)) / Math.expm1(k);

        // Where the strings overlay the hero text, sharpen the curve until it clears the name.
        let k = 3.1;
        if (overlay && heroName) {
            const box = field.canvas.getBoundingClientRect(), name = heroName.getBoundingClientRect();
            const t = (name.right - box.left + 30) / width, room = name.top - box.top - 16;
            if (t < 1) while (k < 8 && lengthAt(t, k) > room) k += 0.1;
        }

        const wound = Math.round(count * 0.76);
        const strings = [];
        for (let i = 0; i < count; i++) {
            const t = i / (count - 1);
            const length = lengthAt(t, k);
            const bass = i >= wound;
            const weight = bass ? 1.15 + 0.85 * ((i - wound) / (count - wound)) : 0.5 + 0.55 * t;
            const pixels = Math.max(1, Math.round(weight * ratio));     // whole device pixels stay crisp
            const x = (Math.round((1 + t * (width - 2)) * ratio - pixels / 2) + pixels / 2) / ratio;
            const stretch = longest / length;
            strings.push(makeString(x, 0, x, length, {
                tone: bass ? "copper" : "steel",
                lit: bass ? "copper" : "accent",
                rest: bass ? 0.8 : 0.62,
                width: pixels / ratio,
                pin: pixels / ratio + 0.9,
                freq: 2.3 * Math.pow(stretch, 0.5),         // short strings shimmer, long ones roll
                damp: 0.85 * Math.pow(stretch, 0.45),
                limit: clamp(length * 0.045, 1.4, 13)
            }));
        }
        return strings;
    }

    // Now and then, while the hero is on screen and nobody is playing, a broken chord.
    function arpeggio() {
        const count = hero.strings.length, key = count / 88;
        const home = Math.floor(count * (0.35 + Math.random() * 0.5));
        const chord = Math.random() < 0.5 ? [0, 4, 7, 12, 16] : [0, 3, 7, 12, 15];
        const now = performance.now();
        chord.forEach((semitones, beat) => {
            const string = hero.strings[Math.round(home - semitones * key)];
            if (!string) return;
            const amp = string.limit * (0.75 - beat * 0.08) * (beat % 2 ? 1 : -1);
            hero.queue.push({at: now + beat * 150, string, u: 0.3, amp});
        });
        hero.wake();
    }

    function ambient() {
        setTimeout(() => {
            if (hero.visible && !hero.running && !hero.grow && !document.hidden && canAnimate()) arpeggio();
            ambient();
        }, 7000 + Math.random() * 6000);
    }

    /* ---------- Rules ----------
     *
     * Any element marked data-string has its top border redrawn as a single string.
     */

    const RULE_PAD = 24;    // room above and below the line; .stringRule in styles.css matches

    function layoutRule(field) {
        const y = RULE_PAD + 0.5;
        return [makeString(0, y, field.width, y, {
            tone: "rule",
            lit: "accent",
            rest: 1,
            width: 1,
            pin: 0,
            freq: 1.9 * Math.pow(1296 / field.width, 0.35),
            damp: 2.1,
            limit: clamp(field.width / 70, 7, 16)
        })];
    }

    /* ---------- Start the strings ---------- */

    readTones();

    // With reduced motion the hero is a still drawing from the first frame (no curtain to
    // raise) and the rules stay plain borders.
    if (canDraw && heroCanvas) hero = new Field(heroCanvas, layoutHero, canAnimate());

    if (canDraw && canAnimate()) {
        document.querySelectorAll("[data-string]").forEach((host) => {
            const canvas = document.createElement("canvas");
            canvas.className = "stringRule";
            canvas.setAttribute("aria-hidden", "true");
            host.append(canvas);
            host.classList.add("strung");
            new Field(canvas, layoutRule).sways = true;
        });
        if (hero) ambient();
    }

    /* ---------- Pointer ---------- */

    let mouse = null;       // last mouse position in the viewport, for strings that scroll under it

    const forget = () => {
        mouse = null;
        fields.forEach((field) => (field.pointer = null));
    };

    window.addEventListener("pointermove", (event) => {
        if (event.pointerType === "mouse") mouse = {x: event.clientX, y: event.clientY};
        for (const field of fields) if (field.visible) field.cross(event.clientX, event.clientY);
    }, {passive: true});

    window.addEventListener("pointerdown", (event) => {
        if (event.pointerType === "mouse") return;
        // A finger: pluck what it lands on, then follow it so a sideways drag strums
        for (const field of fields) {
            field.pointer = null;
            if (!field.visible) continue;
            field.tap(event.clientX, event.clientY);
            field.cross(event.clientX, event.clientY);
        }
    }, {passive: true});

    for (const type of ["pointerup", "pointercancel"]) {
        window.addEventListener(type, (event) => {
            if (event.pointerType !== "mouse") forget();
        }, {passive: true});
    }

    root.addEventListener("pointerleave", forget);
    window.addEventListener("blur", forget);

    let scrolled = window.scrollY;

    window.addEventListener("scroll", () => {
        const delta = window.scrollY - scrolled;
        scrolled = window.scrollY;
        for (const field of fields) {
            if (!field.visible) continue;
            if (field.sways) field.sway(delta);
            if (mouse) field.cross(mouse.x, mouse.y);
        }
    }, {passive: true});

    /* ---------- Theme ----------
     *
     * The system setting decides until the toggle is used. The choice is kept in
     * localStorage and restored by the inline script in layout.html before first paint.
     */

    const toggle = document.getElementById("themeToggle");
    const themeColors = document.querySelectorAll('meta[name="theme-color"]');
    const SWEEP_MS = 900;

    const systemTheme = () => (systemDark.matches ? "dark" : "light");
    const activeTheme = () => root.dataset.theme || systemTheme();

    function chooseTheme(theme) {
        // Choosing what the system already asks for hands the decision back to the system.
        const override = theme === systemTheme() ? null : theme;
        if (override) root.dataset.theme = override; else delete root.dataset.theme;
        try {
            if (override) localStorage.setItem("theme", override); else localStorage.removeItem("theme");
        } catch (error) {
            // Storage is blocked: the choice lasts for this visit.
        }
    }

    function syncTheme() {
        if (toggle) toggle.setAttribute("aria-pressed", String(activeTheme() === "dark"));
        const paper = getComputedStyle(document.body).backgroundColor;
        themeColors.forEach((meta) => meta.setAttribute("content", paper));
        readTones();
        fields.forEach((field) => field.draw());
    }

    // The new theme comes in from the toggle's side; strum each hero string as the edge passes.
    function sweepTheme(transition) {
        transition.ready.then(() => {
            const frames = [];
            for (let i = 0; i <= 30; i++) frames.push(`inset(0 0 0 ${(100 * (1 - easeInOut(i / 30))).toFixed(2)}%)`);
            root.animate({clipPath: frames}, {duration: SWEEP_MS, pseudoElement: "::view-transition-new(root)"});

            if (!hero || !hero.visible || hero.grow) return;
            const box = heroCanvas.getBoundingClientRect(), viewport = root.clientWidth;
            const began = performance.now();
            let next = hero.strings.length - 1;
            const follow = (now) => {
                const progress = clamp((now - began) / SWEEP_MS, 0, 1);
                const edge = viewport * (1 - easeInOut(progress)) - box.left;
                for (; next >= 0 && hero.strings[next].ax >= edge; next--) {
                    pluck(hero.strings[next], 0.3, -hero.strings[next].limit * 0.55);
                }
                hero.wake();
                if (progress < 1 && next >= 0) requestAnimationFrame(follow);
            };
            requestAnimationFrame(follow);
        }).catch(() => {
            // The transition was skipped; the theme has still changed.
        });
    }

    if (toggle) {
        toggle.addEventListener("click", () => {
            const next = activeTheme() === "dark" ? "light" : "dark";
            const swap = () => {
                chooseTheme(next);
                syncTheme();
            };
            if (document.startViewTransition && canAnimate()) sweepTheme(document.startViewTransition(swap));
            else swap();
        });
    }

    systemDark.addEventListener("change", syncTheme);
    syncTheme();

    /* ---------- Intro ----------
     *
     * Once the display face is in (or after a short wait), styles.css wipes the name in from
     * the left while the strings are drawn in the same direction, then a hand runs across them.
     */

    function intro() {
        root.classList.add("is-ready");
        if (!hero) return;
        hero.relayout();        // the name has its real width now
        if (!hero.grow) return; // reduced motion: already drawn, nothing to play
        hero.grow = {start: performance.now(), spread: 900, each: 700, after: () => hero.strum(0.5, 640 / hero.strings.length)};
        hero.wake();
    }

    const settled = new Promise((resolve) => {
        setTimeout(resolve, 900);
        if (document.fonts && document.fonts.load) document.fonts.load('italic 1em "Baskervville"').then(resolve, resolve);
    });
    settled.then(intro);

    // If the fonts land after the wait, the name changes size: measure it again.
    if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => {
            if (hero && root.classList.contains("is-ready")) hero.relayout();
        });
    }

    /* ---------- Back to top ---------- */

    const top = document.getElementById("scrollTopBtn");
    if (top) {
        top.addEventListener("click", (event) => {
            // The link's #top href is the no-JS fallback; scrolling here keeps the hash out of the URL.
            event.preventDefault();
            window.scrollTo({top: 0, behavior: canAnimate() ? "smooth" : "auto"});
        });
    }
})();
