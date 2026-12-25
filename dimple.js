(() => {
  'use strict';

  const HEADROOM = 44;
  const CUP_REST_DESKTOP = 30;
  const CUP_REST_MOBILE = 26;
  const CUP_AIRBORNE = 4;
  const CUP_HALF_WIDTH = 54;
  const SAMPLE_STEP = 2;
  const MAX_DT = 0.05;
  const MAX_SUBSTEP = 1 / 120;
  const DRAG_THRESHOLD = 6;

  // Damped harmonic spring presets: [stiffness, dampingRatio]
  const X_SPRING = [250, 0.74];
  const LIFT = [260, 0.62];
  const HOP = [12, 0.06, 26]; // [minHop, distanceFactor, maxHop]
  const CUP = [320, 0.28];
  const SQUISH = [480, 0.34];

  const RIPPLE = {
    speed: 520,
    wave: 0.11,
    decay: 3.2,
    reach: 240,
    life: 1.2,
    max: 3.2,
  };

  class Spring {
    constructor(value, stiffness, dampingRatio) {
      this.pos = value;
      this.target = value;
      this.vel = 0;
      this.stiffness = stiffness;
      this.dampingRatio = dampingRatio;
    }

    get omega() {
      return Math.sqrt(this.stiffness);
    }

    step(dt) {
      const k = this.stiffness;
      const c = 2 * this.dampingRatio * Math.sqrt(k);
      const accel = -k * (this.pos - this.target) - c * this.vel;
      this.vel += accel * dt;
      this.pos += this.vel * dt;
    }

    snap(value) {
      this.pos = value;
      this.target = value;
      this.vel = 0;
    }

    isSettled(posEps = 0.04, velEps = 0.08) {
      return (
        Math.abs(this.pos - this.target) <= posEps &&
        Math.abs(this.vel) <= velEps
      );
    }
  }

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  function fmt(n) {
    return n.toFixed(2);
  }

  function formatCount(index, total) {
    const cur = String(index + 1).padStart(2, '0');
    const all = String(total).padStart(2, '0');
    return `${cur} / ${all}`;
  }

  // Theme toggle (dark default, persisted in localStorage)
  function initThemeToggle() {
    const root = document.documentElement;
    const toggle = document.getElementById('theme-toggle');
    const meta = document.querySelector('meta[name="color-scheme"]');

    function applyTheme(theme, persist = false) {
      const next = theme === 'light' ? 'light' : 'dark';
      root.dataset.theme = next;
      if (meta) meta.content = next;
      if (toggle) {
        toggle.setAttribute(
          'aria-label',
          next === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
        );
      }
      if (persist) {
        try {
          localStorage.setItem('dimple-theme', next);
        } catch (_) {}
      }
    }

    applyTheme(root.dataset.theme || 'dark', false);

    if (toggle) {
      toggle.addEventListener('click', () => {
        const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
        applyTheme(next, true);
      });
    }

    window.addEventListener('storage', (event) => {
      if (event.key === 'dimple-theme') {
        applyTheme(event.newValue || 'dark', false);
      }
    });
  }

  function initDimple() {
    const nav = document.querySelector('.dimple');
    if (!nav) return;

    const surface = nav.querySelector('.dimple-surface');
    const svg = nav.querySelector('.dimple-svg');
    const clipPathEl = document.getElementById('dimple-clip-path');
    const outlinePath = nav.querySelector('.dimple-outline');
    const rimPath = nav.querySelector('.dimple-rim');
    const rimGlowPath = nav.querySelector('.dimple-rim-glow');
    const rimTintPath = nav.querySelector('.dimple-rim-tint');
    const bottomRimPath = nav.querySelector('.dimple-bottom-rim');
    const rimTintGrad = document.getElementById('dimple-rim-tint-grad');
    const bottomTintGrad = document.getElementById('dimple-bottom-tint-grad');
    const drop = nav.querySelector('.dimple-drop');
    const dropSvg = nav.querySelector('.dimple-drop-svg');
    const tabsWrap = nav.querySelector('.dimple-tabs');
    const tabs = Array.from(nav.querySelectorAll('.dimple-tab'));

    const panel = document.getElementById('dimple-panel');
    const heroLayers = Array.from(document.querySelectorAll('.hero-layer'));
    let activeLayerIdx = 0;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReduced = reducedMotionQuery.matches;
    reducedMotionQuery.addEventListener('change', (e) => {
      prefersReduced = e.matches;
    });

    const totalTabs = tabs.length;
    let activeIndex = Math.max(
      0,
      tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true')
    );

    let barW = 560;
    let barH = 68;
    let radius = 28;
    let cupRest = CUP_REST_DESKTOP;
    let centers = [];

    const xSpring = new Spring(0, X_SPRING[0], X_SPRING[1]);
    const liftSpring = new Spring(0, LIFT[0], LIFT[1]);
    const cupSpring = new Spring(cupRest, CUP[0], CUP[1]);
    const squishSpring = new Spring(0, SQUISH[0], SQUISH[1]);

    let inFlight = false;
    let hasLanded = true;
    let ripples = [];
    let rafId = null;
    let lastTime = 0;
    let simTime = 0;

    // Drag-to-slide state
    let pointerDownId = null;
    let pointerStartX = 0;
    let isDragging = false;
    let suppressClick = false;

    function syncDropIcon(tab) {
      if (!dropSvg || !tab) return;
      const sourceIcon = tab.querySelector('.dimple-icon');
      if (sourceIcon) {
        dropSvg.innerHTML = sourceIcon.innerHTML;
      }
    }

    function measure(snapToActive = false) {
      const rect = nav.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      barW = rect.width;
      barH = rect.height;
      const isCompact = barW <= 420;
      radius = isCompact ? 22 : 28;
      cupRest = isCompact ? CUP_REST_MOBILE : CUP_REST_DESKTOP;

      svg.setAttribute('viewBox', `0 0 ${fmt(barW)} ${fmt(barH + HEADROOM)}`);
      svg.setAttribute('width', String(barW));
      svg.setAttribute('height', String(barH + HEADROOM));

      centers = tabs.map((tab) => {
        const tr = tab.getBoundingClientRect();
        return tr.left - rect.left + tr.width / 2;
      });

      const targetX = centers[activeIndex] ?? barW / 2;
      if (snapToActive) {
        xSpring.snap(targetX);
        liftSpring.snap(0);
        cupSpring.snap(cupRest);
        squishSpring.snap(0);
        inFlight = false;
        hasLanded = true;
        ripples = [];
      } else {
        xSpring.target = targetX;
        cupSpring.target = inFlight ? CUP_AIRBORNE : cupRest;
        if (!rafId) {
          xSpring.snap(targetX);
          cupSpring.snap(cupRest);
        }
      }

      renderFrame();
    }

    function getCupHalfWidth() {
      if (!centers.length) return CUP_HALF_WIDTH;
      // Keep the entire wide raised-cosine valley comfortably inside the flat top edge
      const edgeRoom = Math.min(centers[0] - radius, barW - radius - centers[centers.length - 1]);
      return Math.max(28, Math.min(CUP_HALF_WIDTH, edgeRoom - 1));
    }

    function rippleCornerMask(x) {
      const taperWidth = Math.max(18, Math.min(34, radius * 1.1));
      const left = smoothstep(radius, radius + taperWidth, x);
      const right = smoothstep(barW - radius, barW - radius - taperWidth, x);
      return left * right;
    }

    function dipCurve(x, dropX, depth) {
      const halfW = getCupHalfWidth();
      const dx = Math.abs(x - dropX);
      if (dx >= halfW) return 0;
      const u = dx / halfW;
      // Pure silky raised-cosine valley with tangent-flat lip transitions
      return depth * 0.5 * (1 + Math.cos(Math.PI * u));
    }

    function rippleOffset(x, now) {
      let sum = 0;
      for (let i = 0; i < ripples.length; i++) {
        const rp = ripples[i];
        const age = now - rp.born;
        if (age <= 0 || age >= RIPPLE.life) continue;

        const d = Math.abs(x - rp.origin);
        if (d > RIPPLE.reach) continue;

        const front = age * RIPPLE.speed;
        const delta = d - front;
        // Localized Gaussian wave packet riding out from the impact point
        const packet = Math.exp(-(delta * delta) / (2 * 28 * 28));
        const spaceFade = 1 - smoothstep(RIPPLE.reach * 0.35, RIPPLE.reach, d);
        const timeFade = Math.exp(-RIPPLE.decay * age);
        const phase = (d - front) * RIPPLE.wave;

        sum += Math.sin(phase) * packet * spaceFade * timeFade * rp.amp;
      }
      return sum;
    }

    function surfaceY(x, dropX, dipDepth, now) {
      const dip = dipCurve(x, dropX, dipDepth);
      const wave = rippleOffset(x, now) * rippleCornerMask(x);
      return HEADROOM + dip + wave;
    }

    function buildPaths(dropX, dipDepth, now) {
      const topBaseY = HEADROOM;
      const bottomY = HEADROOM + barH;
      const r = Math.min(radius, barH / 2);
      const startX = r;
      const endX = Math.max(startX + 1, barW - r);
      const span = endX - startX;
      const steps = Math.max(28, Math.ceil(span / SAMPLE_STEP));

      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const x = startX + (span * i) / steps;
        const y = surfaceY(x, dropX, dipDepth, now);
        pts.push(`L${fmt(x)},${fmt(y)}`);
      }

      const firstY = surfaceY(startX, dropX, dipDepth, now);
      const topEdge = `M${fmt(startX)},${fmt(firstY)}${pts.slice(1).join('')}`;

      // Extend top & bottom specular rims gently onto the curved end-cap shoulders
      const shoulder = r * 0.55;
      const dyShoulder = r - Math.sqrt(Math.max(0, r * r - shoulder * shoulder));
      const leftShoulderX = r - shoulder;
      const leftTopShoulderY = topBaseY + dyShoulder;
      const rightShoulderX = barW - r + shoulder;
      const rightTopShoulderY = leftTopShoulderY;

      const topD =
        `M${fmt(leftShoulderX)},${fmt(leftTopShoulderY)}` +
        `A${fmt(r)},${fmt(r)} 0 0 1 ${fmt(startX)},${fmt(firstY)}` +
        pts.slice(1).join('') +
        `A${fmt(r)},${fmt(r)} 0 0 1 ${fmt(rightShoulderX)},${fmt(rightTopShoulderY)}`;

      const leftBottomShoulderY = bottomY - dyShoulder;
      const rightBottomShoulderY = leftBottomShoulderY;
      const bottomD =
        `M${fmt(leftShoulderX)},${fmt(leftBottomShoulderY)}` +
        `A${fmt(r)},${fmt(r)} 0 0 0 ${fmt(startX)},${fmt(bottomY)}` +
        `L${fmt(endX)},${fmt(bottomY)}` +
        `A${fmt(r)},${fmt(r)} 0 0 0 ${fmt(rightShoulderX)},${fmt(rightBottomShoulderY)}`;

      const sideRightY = bottomY - r;
      const sideLeftY = topBaseY + r;
      const closedD =
        topEdge +
        `A${fmt(r)},${fmt(r)} 0 0 1 ${fmt(barW)},${fmt(sideLeftY)}` +
        `L${fmt(barW)},${fmt(sideRightY)}` +
        `A${fmt(r)},${fmt(r)} 0 0 1 ${fmt(endX)},${fmt(bottomY)}` +
        `L${fmt(startX)},${fmt(bottomY)}` +
        `A${fmt(r)},${fmt(r)} 0 0 1 0,${fmt(sideRightY)}` +
        `L0,${fmt(sideLeftY)}` +
        `A${fmt(r)},${fmt(r)} 0 0 1 ${fmt(startX)},${fmt(firstY)}Z`;

      return { closedD, topD, bottomD };
    }

    function renderFrame() {
      const dropX = Math.max(radius, Math.min(barW - radius, xSpring.pos));
      const dipDepth = Math.max(-4, cupSpring.pos);
      const { closedD, topD, bottomD } = buildPaths(dropX, dipDepth, simTime);

      clipPathEl.setAttribute('d', closedD);
      surface.style.clipPath = `path('${closedD}')`;
      outlinePath.setAttribute('d', closedD);
      rimPath.setAttribute('d', topD);
      rimGlowPath.setAttribute('d', topD);
      rimTintPath.setAttribute('d', topD);
      bottomRimPath.setAttribute('d', bottomD);

      const lift = Math.max(0, liftSpring.pos);

      // Nest the 45px jewel droplet comfortably halfway down into the curved dip cradle
      const dropY = HEADROOM + 2 + (dipDepth - cupRest) * 0.42 - lift;

      // Volume-preserving squash & stretch
      const s = Math.max(-0.22, Math.min(0.24, squishSpring.pos));
      const scaleX = 1 + s;
      const scaleY = 1 / scaleX;

      drop.style.transform =
        `translate3d(${fmt(dropX)}px, ${fmt(dropY)}px, 0) ` +
        `scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)})`;

      nav.style.setProperty('--drop-x', `${fmt(dropX)}px`);
      rimTintGrad.setAttribute('x1', fmt(dropX - 115));
      rimTintGrad.setAttribute('x2', fmt(dropX + 115));
      bottomTintGrad.setAttribute('x1', fmt(dropX - 95));
      bottomTintGrad.setAttribute('x2', fmt(dropX + 95));
    }

    function spawnRipple(originX, amp = RIPPLE.max) {
      if (prefersReduced) return;
      ripples.push({
        origin: originX,
        born: simTime,
        amp: Math.min(RIPPLE.max, amp),
      });
      if (ripples.length > 6) {
        ripples.shift();
      }
    }

    function pruneRipples() {
      ripples = ripples.filter((rp) => simTime - rp.born < RIPPLE.life);
    }

    function triggerLanding(impactX, strength = 1) {
      inFlight = false;
      hasLanded = true;
      cupSpring.target = cupRest;
      // Press deeper into the bar on touchdown with lively bounce
      cupSpring.vel += 210 * strength;
      // Squash slightly wide on impact
      squishSpring.vel += 3.2 * strength;
      spawnRipple(impactX, RIPPLE.max * Math.min(1, 0.72 + 0.28 * strength));
    }

    function tick(now) {
      if (!lastTime) lastTime = now;
      const frameDt = Math.min(MAX_DT, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      let remaining = frameDt;
      while (remaining > 0) {
        const dt = Math.min(MAX_SUBSTEP, remaining);
        remaining -= dt;
        simTime += dt;

        xSpring.step(dt);
        liftSpring.step(dt);
        cupSpring.step(dt);
        squishSpring.step(dt);

        if (inFlight && !hasLanded) {
          // Gently elongate droplet while soaring near peak
          const airborneVel = Math.abs(liftSpring.vel);
          const stretchTarget = -Math.min(0.14, airborneVel * 0.00024);
          squishSpring.target = stretchTarget;

          // Detect descending touchdown into the new dip
          if (liftSpring.vel < 0 && liftSpring.pos <= 3.2) {
            squishSpring.target = 0;
            const hopRatio = Math.min(1.2, Math.abs(xSpring.vel) / 520 + 0.78);
            triggerLanding(xSpring.target, hopRatio);
          }
        } else {
          squishSpring.target = 0;
        }
      }

      pruneRipples();
      renderFrame();

      const allSettled =
        !isDragging &&
        !inFlight &&
        ripples.length === 0 &&
        xSpring.isSettled(0.05, 0.1) &&
        liftSpring.isSettled(0.05, 0.1) &&
        cupSpring.isSettled(0.04, 0.08) &&
        squishSpring.isSettled(0.002, 0.01);

      if (allSettled) {
        xSpring.snap(xSpring.target);
        liftSpring.snap(0);
        cupSpring.snap(cupRest);
        squishSpring.snap(0);
        renderFrame();
        rafId = null;
        lastTime = 0;
        return;
      }

      rafId = requestAnimationFrame(tick);
    }

    function startLoop() {
      if (rafId !== null) return;
      lastTime = 0;
      rafId = requestAnimationFrame(tick);
    }

    function updateHero(tab, index) {
      const title = tab.dataset.title || '';
      const subtitle = tab.dataset.subtitle || '';
      const count = formatCount(index, totalTabs);

      if (panel) {
        panel.setAttribute('aria-labelledby', tab.id);
      }

      const outgoing = heroLayers[activeLayerIdx];
      const nextIdx = activeLayerIdx === 0 ? 1 : 0;
      const incoming = heroLayers[nextIdx];

      incoming.querySelector('.hero-count').textContent = count;
      incoming.querySelector('.hero-title').textContent = title;
      incoming.querySelector('.hero-subtitle').textContent = subtitle;

      outgoing.classList.remove('is-active');
      outgoing.classList.add('is-exiting');
      outgoing.setAttribute('aria-hidden', 'true');

      incoming.classList.remove('is-exiting');
      incoming.classList.add('is-active');
      incoming.removeAttribute('aria-hidden');

      window.setTimeout(() => {
        outgoing.classList.remove('is-exiting');
      }, 400);

      activeLayerIdx = nextIdx;
    }

    function setActiveTab(
      nextIndex,
      { focusTab = false, microBounce = true, fromDrag = false } = {}
    ) {
      const clamped = ((nextIndex % totalTabs) + totalTabs) % totalTabs;
      const tab = tabs[clamped];
      const tint = tab.dataset.tint || '#ffb238';
      const targetX = centers[clamped] ?? xSpring.pos;

      // Re-clicking active tab gives a crisp tactile water bounce
      if (clamped === activeIndex) {
        if (microBounce && !fromDrag && !prefersReduced) {
          cupSpring.vel += 145;
          squishSpring.vel += 2.2;
          spawnRipple(targetX, RIPPLE.max * 0.56);
          startLoop();
        }
        return;
      }

      const prevTab = tabs[activeIndex];
      prevTab.classList.remove('is-active');
      prevTab.setAttribute('aria-selected', 'false');
      prevTab.setAttribute('tabindex', '-1');

      tab.classList.add('is-active');
      tab.setAttribute('aria-selected', 'true');
      tab.setAttribute('tabindex', '0');

      if (focusTab) {
        tab.focus();
      }

      activeIndex = clamped;
      document.documentElement.style.setProperty('--dimple-tint', tint);
      syncDropIcon(tab);
      updateHero(tab, clamped);

      if (prefersReduced) {
        if (!fromDrag) {
          xSpring.snap(targetX);
        }
        liftSpring.snap(0);
        cupSpring.snap(cupRest);
        squishSpring.snap(0);
        inFlight = false;
        hasLanded = true;
        ripples = [];
        renderFrame();
        return;
      }

      if (fromDrag) {
        // Keep droplet smoothly tracking pointer while sliding across tabs
        return;
      }

      const dist = Math.abs(targetX - xSpring.pos);
      const hopPeak = Math.min(HOP[2], HOP[0] + dist * HOP[1]);

      xSpring.target = targetX;
      // Launch upward out of the old dip proportional to jump distance
      liftSpring.target = 0;
      liftSpring.vel = Math.max(liftSpring.vel, (hopPeak * liftSpring.omega) / 0.44);
      // Allow old dip to relax smoothly upward while droplet is airborne
      cupSpring.target = CUP_AIRBORNE;
      // Initial vertical stretch on takeoff
      squishSpring.vel = Math.min(squishSpring.vel, -2.4);

      inFlight = true;
      hasLanded = false;
      startLoop();
    }

    function nearestTabIndex(localX) {
      let best = activeIndex;
      let bestDist = Infinity;
      for (let i = 0; i < centers.length; i++) {
        const d = Math.abs(localX - centers[i]);
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
      return best;
    }

    // Wire click & keyboard tablist navigation
    tabs.forEach((tab, index) => {
      tab.addEventListener('click', (event) => {
        if (suppressClick) {
          event.preventDefault();
          suppressClick = false;
          return;
        }
        setActiveTab(index);
      });

      tab.addEventListener('keydown', (event) => {
        let next = null;
        if (event.key === 'ArrowRight') next = index + 1;
        else if (event.key === 'ArrowLeft') next = index - 1;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = totalTabs - 1;

        if (next !== null) {
          event.preventDefault();
          setActiveTab(next, { focusTab: true });
        }
      });
    });

    // Pointer drag-to-slide along the bar
    tabsWrap.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      pointerDownId = event.pointerId;
      pointerStartX = event.clientX;
      isDragging = false;
      suppressClick = false;
    });

    tabsWrap.addEventListener('pointermove', (event) => {
      if (pointerDownId !== event.pointerId) return;
      if (!isDragging && Math.abs(event.clientX - pointerStartX) >= DRAG_THRESHOLD) {
        isDragging = true;
        suppressClick = true;
        tabsWrap.classList.add('is-dragging');
        if (tabsWrap.setPointerCapture) {
          try {
            tabsWrap.setPointerCapture(event.pointerId);
          } catch (_) {}
        }
      }
      if (!isDragging) return;

      const rect = nav.getBoundingClientRect();
      const minX = centers[0] ?? radius;
      const maxX = centers[totalTabs - 1] ?? barW - radius;
      const localX = Math.max(minX, Math.min(maxX, event.clientX - rect.left));

      inFlight = false;
      hasLanded = true;
      xSpring.target = localX;
      liftSpring.target = 0;
      cupSpring.target = cupRest;

      const nearest = nearestTabIndex(localX);
      if (nearest !== activeIndex) {
        setActiveTab(nearest, { fromDrag: true, microBounce: false });
      }
      startLoop();
    });

    function endDrag(event) {
      if (pointerDownId !== event.pointerId) return;
      const wasDragging = isDragging;
      if (tabsWrap.hasPointerCapture && tabsWrap.hasPointerCapture(event.pointerId)) {
        try {
          tabsWrap.releasePointerCapture(event.pointerId);
        } catch (_) {}
      }
      pointerDownId = null;
      isDragging = false;
      tabsWrap.classList.remove('is-dragging');

      if (!wasDragging) return;

      const targetX = centers[activeIndex] ?? xSpring.pos;
      xSpring.target = targetX;
      cupSpring.target = cupRest;
      if (!prefersReduced) {
        cupSpring.vel += 140;
        squishSpring.vel += 2.4;
        spawnRipple(targetX, RIPPLE.max * 0.62);
      }
      startLoop();

      // Clear suppressClick after the synthetic click event turn completes
      window.setTimeout(() => {
        suppressClick = false;
      }, 0);
    }

    tabsWrap.addEventListener('pointerup', endDrag);
    tabsWrap.addEventListener('pointercancel', endDrag);

    // Apply initial tint, icon & measure layout cleanly
    const initialTint = tabs[activeIndex].dataset.tint || '#ffb238';
    document.documentElement.style.setProperty('--dimple-tint', initialTint);
    syncDropIcon(tabs[activeIndex]);
    measure(true);

    // Keep tab centers & dynamic SVG path exact on resize
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(() => {
        measure(false);
      });
      ro.observe(nav);
    } else {
      window.addEventListener('resize', () => measure(false));
    }
  }

  initThemeToggle();
  initDimple();
})();
