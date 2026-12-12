/* ============================================================
   TRANCE DRIFT
   A hypnotic one-thumb tunnel runner.
   ============================================================ */
'use strict';

(() => {
  const TAU = Math.PI * 2;

  const CONFIG = {
    tunnelRadius: 620,
    shipZ: 180,
    shipR: 22,
    nearFill: 0.52,
    baseSpeed: 900,
    maxSpeed: 1520,
    speedRamp: 10.5,
    sparkCatch: 120,
    sparkLead: 74,
    sparkTail: 34,
    hazardHit: 52,
    comboTime: 7,
    invuln: 1.7,
    sparkZ: 2450,
    hazardZ: 2850,
    ringCount: 26,
    ringGap: 142,
  };

  // Compact play field: the eye stays comfortably inside the tunnel and
  // every spark crosses where the eye can actually reach it.
  const LIMIT = CONFIG.tunnelRadius * 0.64;
  const SPAWN_LIMIT = CONFIG.tunnelRadius * 0.9;
  const SPARK_LIMIT = LIMIT - 96;

  const dom = {
    body: document.body,
    canvas: document.getElementById('game'),
    score: document.getElementById('score'),
    comboWrap: document.getElementById('combo-wrap'),
    comboMult: document.getElementById('combo-mult'),
    comboBar: document.getElementById('combo-bar'),
    lives: document.getElementById('lives'),
    hint: document.getElementById('hint'),
    title: document.getElementById('screen-title'),
    pause: document.getElementById('screen-pause'),
    over: document.getElementById('screen-over'),
    titleBest: document.getElementById('title-best'),
    finalScore: document.getElementById('final-score'),
    finalBest: document.getElementById('final-best'),
    newBest: document.getElementById('new-best'),
    startBtn: document.getElementById('start-btn'),
    retryBtn: document.getElementById('retry-btn'),
    resumeBtn: document.getElementById('resume-btn'),
    restartBtn: document.getElementById('restart-btn'),
    homeBtn: document.getElementById('home-btn'),
    pauseHomeBtn: document.getElementById('pause-home-btn'),
    pauseBtn: document.getElementById('pause-btn'),
  };

  const ctx = dom.canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  /* ---------------- helpers ---------------- */

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a = 1, b = 0) => b + Math.random() * (a - b);
  const randInt = (a, b) => Math.floor(rand(b + 1, a));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const dist2 = (ax, ay, bx, by) => {
    const dx = ax - bx;
    const dy = ay - by;
    return dx * dx + dy * dy;
  };
  const smoothstep = (t) => {
    t = clamp(t, 0, 1);
    return t * t * (3 - 2 * t);
  };
  const easeInOut = (t) => {
    t = clamp(t, 0, 1);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };
  const fmt = (n) => Math.floor(n).toLocaleString('en-US');

  function buzz(ms) {
    if (navigator.vibrate) {
      try { navigator.vibrate(ms); } catch (_) { /* ignore */ }
    }
  }

  function loadNum(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : Number(v);
    } catch (_) { return fallback; }
  }

  function saveNum(key, value) {
    try { localStorage.setItem(key, String(value)); } catch (_) { /* ignore */ }
  }

  const KEYS = {
    best: 'tranceDrift.best',
    sound: 'tranceDrift.sound',
    motion: 'tranceDrift.motion',
  };

  const settings = {
    sound: true,
    reduceMotion: false,
  };

  const storedSound = (() => {
    try { return localStorage.getItem(KEYS.sound); } catch (_) { return null; }
  })();
  const storedMotion = (() => {
    try { return localStorage.getItem(KEYS.motion); } catch (_) { return null; }
  })();

  settings.sound = storedSound === null ? true : storedSound === '1';
  settings.reduceMotion = storedMotion === null
    ? !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    : storedMotion === '1';

  let best = Math.max(0, loadNum(KEYS.best, 0) || 0);

  /* ---------------- audio ---------------- */

  const audio = {
    ctx: null,
    master: null,
    droneGain: null,
    noise: null,
    enabled: settings.sound,
    ready: false,

    init() {
      if (this.ready) {
        this.resume();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        const ac = this.ctx = new AC();
        const comp = ac.createDynamicsCompressor();
        comp.threshold.value = -18;
        comp.knee.value = 18;
        comp.ratio.value = 3;
        comp.attack.value = 0.004;
        comp.release.value = 0.25;
        comp.connect(ac.destination);

        this.master = ac.createGain();
        this.master.gain.value = this.enabled ? 0.5 : 0.0001;
        this.master.connect(comp);

        const drone = ac.createGain();
        this.droneGain = drone;
        drone.gain.value = 0.0001;
        const filter = ac.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 460;
        filter.Q.value = 0.7;
        drone.connect(filter);
        filter.connect(this.master);

        const tones = [
          [55, 0.15, 'sine'],
          [82.5, 0.07, 'sine'],
          [110, 0.04, 'triangle'],
          [164.8, 0.018, 'sine'],
        ];
        for (const [freq, vol, type] of tones) {
          const osc = ac.createOscillator();
          const g = ac.createGain();
          osc.type = type;
          osc.frequency.value = freq;
          g.gain.value = vol;
          osc.connect(g);
          g.connect(drone);
          osc.start();
        }

        const lfo = ac.createOscillator();
        const lfoGain = ac.createGain();
        lfo.frequency.value = 0.067;
        lfoGain.gain.value = 0.075;
        lfo.connect(lfoGain);
        lfoGain.connect(drone.gain);
        lfo.start();

        const len = Math.floor(ac.sampleRate * 0.6);
        const buffer = ac.createBuffer(1, len, ac.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.noise = buffer;

        this.ready = true;
        this.resume();
        drone.gain.setTargetAtTime(0.14, ac.currentTime, 1.4);
      } catch (_) {
        this.ready = false;
      }
    },

    resume() {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    },

    suspend() {
      if (this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    },

    setEnabled(on) {
      this.enabled = on;
      if (!this.ready) {
        if (on) this.init();
        return;
      }
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(on ? 0.5 : 0.0001, t, 0.03);
      if (on) this.resume();
    },

    tone(freq, dur = 0.16, type = 'sine', vol = 0.12, slideTo = 0) {
      if (!this.ready || !this.enabled) return;
      const ac = this.ctx;
      const t = ac.currentTime;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.04);
    },

    collect(combo) {
      const scale = [0, 3, 5, 7, 10, 12, 15, 19, 22];
      const step = scale[combo % scale.length];
      const base = 392 * Math.pow(2, step / 12);
      this.tone(base, 0.2, 'sine', 0.1);
      this.tone(base * 1.5, 0.16, 'sine', 0.035);
      if (combo > 0 && combo % 5 === 0) this.tone(base * 2, 0.24, 'triangle', 0.03);
    },

    warn() {
      this.tone(146, 0.1, 'triangle', 0.025, 110);
    },

    hit() {
      if (!this.ready || !this.enabled) return;
      const ac = this.ctx;
      const t = ac.currentTime;
      const src = ac.createBufferSource();
      src.buffer = this.noise;
      const bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 640;
      bp.Q.value = 0.8;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.28, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.master);
      src.start(t);
      src.stop(t + 0.35);
      this.tone(140, 0.3, 'sine', 0.22, 42);
    },

    death() {
      this.tone(220, 0.9, 'sine', 0.16, 46);
      this.tone(110, 1.4, 'triangle', 0.1, 32);
      if (this.ready && this.enabled) {
        const ac = this.ctx;
        const t = ac.currentTime;
        const src = ac.createBufferSource();
        src.buffer = this.noise;
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1400, t);
        lp.frequency.exponentialRampToValueAtTime(120, t + 1.1);
        const g = ac.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.1, t + 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
        src.connect(lp);
        lp.connect(g);
        g.connect(this.master);
        src.start(t);
        src.stop(t + 1.25);
      }
    },
  };

  /* ---------------- canvas + projection ---------------- */

  let W = 0;
  let H = 0;
  let S = 0;
  let DPR = 1;
  let f = 1;
  let shipScale = 1;
  let cx = 0;
  let cy = 0;
  let bgGradient = null;
  let quality = 2;

  const ship = {
    x: 0,
    y: 0,
    tx: 0,
    ty: 0,
    trail: [],
  };

  const rings = [];
  const objects = [];
  const particles = [];
  const dust = [];

  let ringPaths = null;
  let hazardPath = null;
  let glowSprites = null;
  let mandala = null;

  function projectX(x, z) { return cx + (x * f) / z; }
  function projectY(y, z) { return cy + (y * f) / z; }

  function clampDisk(x, y, radius) {
    const d = Math.hypot(x, y);
    if (d > radius) {
      const k = radius / d;
      return [x * k, y * k];
    }
    return [x, y];
  }

  function setCanvasSize() {
    DPR = Math.min(window.devicePixelRatio || 1, quality === 2 ? 2 : quality === 1 ? 1.5 : 1.2);
    const w = Math.max(1, Math.floor(window.innerWidth));
    const h = Math.max(1, Math.floor(window.innerHeight));
    const pw = Math.max(1, Math.round(w * DPR));
    const ph = Math.max(1, Math.round(h * DPR));
    if (dom.canvas.width !== pw) dom.canvas.width = pw;
    if (dom.canvas.height !== ph) dom.canvas.height = ph;
    dom.canvas.style.width = w + 'px';
    dom.canvas.style.height = h + 'px';
    W = w;
    H = h;
    cx = W / 2;
    cy = H / 2;
    S = Math.min(W, H);
    f = ((CONFIG.nearFill * S) / CONFIG.tunnelRadius) * CONFIG.shipZ;
    shipScale = f / CONFIG.shipZ;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    bgGradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.78);
    bgGradient.addColorStop(0, '#0a1730');
    bgGradient.addColorStop(0.28, '#071022');
    bgGradient.addColorStop(0.62, '#040611');
    bgGradient.addColorStop(1, '#010105');
  }

  function onResize() {
    setCanvasSize();
    ship.trail.length = 0;
  }

  function applyQuality(next) {
    quality = clamp(next, 0, 2);
    dom.body.dataset.quality = String(quality);
    setCanvasSize();
  }

  /* ---------------- procedural art ---------------- */

  function makeRingPath(sides, bump) {
    const path = new Path2D();
    let first = true;
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * TAU;
      const a1 = ((i + 1) / sides) * TAU;
      const x0 = Math.cos(a0);
      const y0 = Math.sin(a0);
      const x1 = Math.cos(a1);
      const y1 = Math.sin(a1);
      const pts = [
        [x0, y0],
        edgePoint(x0, y0, x1, y1, 0.33, -bump * 0.45),
        edgePoint(x0, y0, x1, y1, 0.5, bump),
        edgePoint(x0, y0, x1, y1, 0.67, -bump * 0.45),
      ];
      for (const [x, y] of pts) {
        if (first) {
          path.moveTo(x, y);
          first = false;
        } else {
          path.lineTo(x, y);
        }
      }
    }
    path.closePath();
    return path;
  }

  function edgePoint(ax, ay, bx, by, t, offset) {
    const x = lerp(ax, bx, t);
    const y = lerp(ay, by, t);
    const d = Math.hypot(x, y) || 1;
    return [x + (x / d) * offset, y + (y / d) * offset];
  }

  function buildRingPaths() {
    ringPaths = new Map();
    ringPaths.set(6, makeRingPath(6, 0.075));
    ringPaths.set(8, makeRingPath(8, 0.06));
    ringPaths.set(10, makeRingPath(10, 0.05));
    ringPaths.set(12, makeRingPath(12, 0.042));
  }

  function buildHazardPath() {
    hazardPath = new Path2D();
    const n = 11;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const r = i % 2 === 0 ? 1 : 0.62 + (i % 3) * 0.045;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) hazardPath.moveTo(x, y);
      else hazardPath.lineTo(x, y);
    }
    hazardPath.closePath();
  }

  function makeGlowSprite(r, g, b) {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g2 = c.getContext('2d');
    const grad = g2.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, `rgba(${r},${g},${b},0.95)`);
    grad.addColorStop(0.2, `rgba(${r},${g},${b},0.42)`);
    grad.addColorStop(0.55, `rgba(${r},${g},${b},0.1)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    g2.fillStyle = grad;
    g2.fillRect(0, 0, size, size);
    return c;
  }

  function buildSprites() {
    glowSprites = {
      amber: makeGlowSprite(255, 200, 107),
      cyan: makeGlowSprite(111, 247, 255),
      red: makeGlowSprite(255, 85, 120),
      violet: makeGlowSprite(156, 140, 255),
      white: makeGlowSprite(255, 255, 255),
    };
  }

  function buildMandala() {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    g.translate(size / 2, size / 2);
    g.globalCompositeOperation = 'lighter';

    for (let i = 0; i < 16; i++) {
      const radius = 24 + i * 13.5;
      g.beginPath();
      g.arc(0, 0, radius, 0, TAU);
      g.strokeStyle = `rgba(86, 150, 255, ${(i % 4 === 0 ? 0.055 : 0.022).toFixed(3)})`;
      g.lineWidth = i % 4 === 0 ? 1.15 : 0.7;
      g.stroke();
    }

    for (let band = 0; band < 3; band++) {
      const r0 = 72 + band * 54;
      const count = 42 + band * 14;
      const len = 5 + band * 2.4;
      g.lineWidth = 0.8;
      g.strokeStyle = `rgba(112, 172, 255, ${(0.075 - band * 0.016).toFixed(3)})`;
      for (let j = 0; j < count; j++) {
        const a = (j / count) * TAU + band * 0.13;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        g.beginPath();
        g.moveTo(ca * r0, sa * r0);
        g.lineTo(ca * (r0 + len), sa * (r0 + len));
        g.stroke();
      }
    }

    for (let arm = 0; arm < 6; arm++) {
      for (let t = 0; t < 70; t++) {
        const a = (arm / 6) * TAU + t * 0.158;
        const radius = 15 + t * 2.65;
        const x = Math.cos(a) * radius;
        const y = Math.sin(a) * radius;
        const alpha = 0.055 + 0.028 * Math.sin(t * 0.32 + arm);
        g.beginPath();
        g.arc(x, y, 0.8 + (t % 4) * 0.24, 0, TAU);
        g.fillStyle = `rgba(${t % 2 ? 110 : 205}, ${t % 2 ? 190 : 228}, 255, ${alpha.toFixed(3)})`;
        g.fill();
      }
    }

    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 80);
    grad.addColorStop(0, 'rgba(255, 200, 107, 0.12)');
    grad.addColorStop(0.4, 'rgba(111, 247, 255, 0.06)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    g.fillStyle = grad;
    g.fillRect(-256, -256, 512, 512);

    mandala = c;
  }

  /* ---------------- world init ---------------- */

  function makeRings() {
    rings.length = 0;
    const hues = [178, 188, 200, 214, 228, 286];
    for (let i = 0; i < CONFIG.ringCount; i++) {
      rings.push({
        z: 80 + i * CONFIG.ringGap,
        angle: rand(TAU),
        spin: (Math.random() < 0.5 ? -1 : 1) * rand(0.24, 0.055),
        sides: pick([6, 6, 8, 8, 10, 12]),
        hue: pick(hues),
        alpha: rand(0.95, 0.4),
        ticks: Math.random() < 0.42,
        ghost: Math.random() < 0.36,
      });
    }
  }

  function makeDust() {
    dust.length = 0;
    const count = 110;
    for (let i = 0; i < count; i++) {
      dust.push({
        a: rand(TAU),
        r: rand(1.28, 0.015),
        base: rand(1.1, 0.35),
        hue: pick([188, 200, 214, 286, 42]),
        alpha: rand(0.5, 0.08),
      });
    }
  }

  function initWorld() {
    buildRingPaths();
    buildHazardPath();
    buildSprites();
    buildMandala();
    makeRings();
    makeDust();
  }

  /* ---------------- game state ---------------- */

  const game = {
    mode: 'title',
    time: 0,
    elapsed: 0,
    speed: CONFIG.baseSpeed,
    scoreF: 0,
    shownScore: -1,
    combo: 0,
    comboTimer: 0,
    lives: 3,
    invuln: 0,
    shake: 0,
    flash: 0,
    hitStop: 0,
    sparkTimer: 0.8,
    hazardTimer: 3,
    dying: 0,
    overGuard: 0,
    firstInput: false,
    inputHeat: 0,
  };

  let dragging = false;
  let dragPointer = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragTargetX = 0;
  let dragTargetY = 0;
  let hintTimer = 0;
  let lastTime = 0;
  let frameQualityAcc = 0;
  let frameQualityCount = 0;
  let frameQualityWarmup = 0;

  const keyboard = new Set();

  function multiplier() {
    return Math.min(5, 1 + Math.floor(game.combo / 5));
  }

  function buildPips() {
    dom.lives.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const pip = document.createElement('span');
      pip.className = 'life-pip';
      dom.lives.appendChild(pip);
    }
  }

  function syncHud(force = false) {
    const shown = Math.floor(game.scoreF);
    if (force || shown !== game.shownScore) {
      game.shownScore = shown;
      dom.score.textContent = fmt(shown);
    }
    const mult = multiplier();
    dom.comboMult.textContent = 'x' + mult;
    dom.comboWrap.classList.toggle('hot', mult > 1);
    dom.comboBar.style.transform = `scaleX(${clamp(game.comboTimer / CONFIG.comboTime, 0, 1).toFixed(3)})`;
    const pips = dom.lives.children;
    for (let i = 0; i < pips.length; i++) {
      pips[i].classList.toggle('lost', i >= game.lives);
    }
    dom.lives.setAttribute('aria-label', 'Focus remaining: ' + Math.max(0, game.lives));
  }

  function showHint() {
    dom.hint.classList.add('show');
    clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => dom.hint.classList.remove('show'), 5600);
  }

  function hideHint() {
    dom.hint.classList.remove('show');
    clearTimeout(hintTimer);
  }

  function applySettings(withAudio = false) {
    dom.body.classList.toggle('muted', !settings.sound);
    dom.body.classList.toggle('reduce-motion', settings.reduceMotion);

    document.querySelectorAll('[data-action="sound"]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(settings.sound));
      const label = btn.querySelector('[data-label]');
      if (label) label.textContent = settings.sound ? 'Sound on' : 'Sound off';
      if (btn.classList.contains('icon-btn')) {
        btn.setAttribute('aria-label', settings.sound ? 'Mute sound' : 'Unmute sound');
      }
    });

    document.querySelectorAll('[data-action="motion"]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(settings.reduceMotion));
      const label = btn.querySelector('[data-label]');
      if (label) label.textContent = settings.reduceMotion ? 'Motion calm' : 'Motion full';
    });

    if (withAudio) audio.setEnabled(settings.sound);
  }

  function toggleSound() {
    settings.sound = !settings.sound;
    saveNum(KEYS.sound, settings.sound ? 1 : 0);
    applySettings(true);
    if (settings.sound) audio.resume();
  }

  function toggleMotion() {
    settings.reduceMotion = !settings.reduceMotion;
    saveNum(KEYS.motion, settings.reduceMotion ? 1 : 0);
    applySettings();
    if (settings.reduceMotion) game.shake = 0;
  }

  function setState(next) {
    game.mode = next;
    dom.body.dataset.state = next;
    dom.title.classList.toggle('is-open', next === 'title');
    dom.pause.classList.toggle('is-open', next === 'paused');
    dom.over.classList.toggle('is-open', next === 'gameover');
    if (next !== 'playing') hideHint();
  }

  function shipScreen() {
    return {
      x: cx + ship.x * shipScale,
      y: cy + ship.y * shipScale,
    };
  }

  function resetShip() {
    ship.x = 0;
    ship.y = 0;
    ship.tx = 0;
    ship.ty = 0;
    ship.trail.length = 0;
    dragging = false;
    dragPointer = null;
  }

  function startRun() {
    audio.init();
    audio.resume();
    objects.length = 0;
    particles.length = 0;
    resetShip();
    game.elapsed = 0;
    game.speed = CONFIG.baseSpeed;
    game.scoreF = 0;
    game.shownScore = -1;
    game.combo = 0;
    game.comboTimer = 0;
    game.lives = 3;
    game.invuln = 0;
    game.shake = 0;
    game.flash = 0;
    game.hitStop = 0;
    game.sparkTimer = 0.9;
    game.hazardTimer = 2.4;
    game.dying = 0;
    game.overGuard = 0;
    game.firstInput = false;
    game.inputHeat = 0;
    lastTime = performance.now();
    setState('playing');
    syncHud(true);
    showHint();
    spawnSparkArc();
  }

  function pauseRun() {
    if (game.mode !== 'playing') return;
    dragging = false;
    setState('paused');
    audio.suspend();
  }

  function resumeRun() {
    if (game.mode !== 'paused') return;
    setState('playing');
    lastTime = performance.now();
    audio.resume();
  }

  function goHome() {
    dragging = false;
    objects.length = 0;
    particles.length = 0;
    resetShip();
    game.speed = CONFIG.baseSpeed;
    game.elapsed = 0;
    game.scoreF = 0;
    game.combo = 0;
    game.comboTimer = 0;
    setState('title');
    dom.titleBest.textContent = fmt(best);
    audio.resume();
  }

  function endRun() {
    if (game.mode !== 'dying') return;
    const s = Math.floor(game.scoreF);
    const isNew = s > best;
    if (isNew) {
      best = s;
      saveNum(KEYS.best, best);
    }
    dom.finalScore.textContent = fmt(s);
    dom.finalBest.textContent = fmt(best);
    dom.newBest.hidden = !isNew;
    dom.titleBest.textContent = fmt(best);
    setState('gameover');
    game.overGuard = performance.now() + 700;
    dragging = false;
    audio.resume();
  }

  function retryRun() {
    if (performance.now() < game.overGuard) return;
    startRun();
  }

  function beginDeath() {
    if (game.mode !== 'playing') return;
    setState('dying');
    game.dying = 0;
    dragging = false;
    audio.death();
    buzz([26, 40, 70]);
  }

  function damage() {
    if (game.mode !== 'playing' || game.invuln > 0) return;
    game.lives -= 1;
    game.combo = 0;
    game.comboTimer = 0;
    game.invuln = CONFIG.invuln;
    game.shake = settings.reduceMotion ? 5 : 22;
    game.flash = 0.55;
    game.hitStop = 0.075;
    audio.hit();
    buzz(36);
    const pos = shipScreen();
    burst(pos.x, pos.y, 26, ['#ff5e8a', '#ffb1c4', '#ffffff', '#ffc86b'], 320);
    syncHud(true);
    if (game.lives <= 0) beginDeath();
  }

  function collect(atX, atY) {
    game.combo += 1;
    game.comboTimer = CONFIG.comboTime;
    game.scoreF += 10 * multiplier();
    audio.collect(game.combo);
    const eye = shipScreen();
    const px = atX === undefined ? eye.x : atX;
    const py = atY === undefined ? eye.y : atY;
    burst(px, py, 13, ['#ffc86b', '#fff3cf', '#6ff7ff'], 190);
    if (px !== eye.x || py !== eye.y) {
      burst(eye.x, eye.y, 6, ['#6ff7ff', '#fff3cf'], 120);
    }
    syncHud(true);
  }

  /* ---------------- spawning ---------------- */

  function pointNearShip(minD, maxD) {
    const a = rand(TAU);
    const d = rand(maxD, minD);
    let x = ship.x + Math.cos(a) * d;
    let y = ship.y + Math.sin(a) * d;
    [x, y] = clampDisk(x, y, SPARK_LIMIT);
    return { x, y };
  }

  function makeSpark(x, y, z) {
    return {
      type: 'spark',
      x,
      y,
      z,
      r: 27,
      seed: rand(TAU),
      resolved: false,
      remove: false,
    };
  }

  function spawnSparkArc() {
    const baseA = rand(TAU);
    const radius = rand(230, 120);
    const count = 5;
    for (let i = 0; i < count; i++) {
      const a = baseA + (i - (count - 1) / 2) * 0.26;
      let x = ship.x + Math.cos(a) * radius;
      let y = ship.y + Math.sin(a) * radius;
      [x, y] = clampDisk(x, y, SPARK_LIMIT);
      objects.push(makeSpark(x, y, CONFIG.sparkZ + i * 110));
    }
  }

  function spawnSpark() {
    if (game.elapsed > 7 && Math.random() < 0.36) {
      spawnSparkArc();
      return;
    }
    const p = pointNearShip(28, 235);
    objects.push(makeSpark(p.x, p.y, CONFIG.sparkZ + rand(320, 0)));
  }

  function spawnHazard() {
    const pair = game.elapsed > 38 && Math.random() < 0.26;
    const baseA = rand(TAU);
    const shrink = 1 - Math.min(0.42, game.elapsed / 250);
    const aimed = Math.random() < 0.3;
    const baseD = aimed ? rand(46, 0) : rand(340, 105) * shrink;
    const count = pair ? 2 : 1;

    for (let i = 0; i < count; i++) {
      const a = baseA + (i === 1 ? rand(0.85, 0.45) : 0);
      const d = baseD * (i === 1 ? rand(1.2, 0.86) : 1);
      let x = ship.x + Math.cos(a) * d;
      let y = ship.y + Math.sin(a) * d;
      [x, y] = clampDisk(x, y, SPAWN_LIMIT);

      let dx = x - ship.x;
      let dy = y - ship.y;
      let dd = Math.hypot(dx, dy);
      if (!aimed && dd < 82) {
        if (dd < 1) {
          dx = Math.cos(baseA);
          dy = Math.sin(baseA);
          dd = 1;
        }
        x = ship.x + (dx / dd) * 82;
        y = ship.y + (dy / dd) * 82;
        [x, y] = clampDisk(x, y, SPAWN_LIMIT);
      }

      const driftAmp = game.elapsed > 22 ? rand(64, 12) : 0;
      objects.push({
        type: 'hazard',
        x,
        y,
        bx: x,
        by: y,
        z: CONFIG.hazardZ + i * 190,
        r: 37,
        rot: rand(TAU),
        spin: rand(1.1, -1.1),
        seed: rand(TAU),
        phase: rand(TAU),
        driftAmp,
        driftSpeed: rand(1.7, 0.7),
        resolved: false,
        remove: false,
      });
    }
    if (game.elapsed < 80) audio.warn();
  }

  /* ---------------- simulation ---------------- */

  function updateShip(dt) {
    let ax = 0;
    let ay = 0;
    if (keyboard.has('ArrowLeft') || keyboard.has('KeyA')) ax -= 1;
    if (keyboard.has('ArrowRight') || keyboard.has('KeyD')) ax += 1;
    if (keyboard.has('ArrowUp') || keyboard.has('KeyW')) ay -= 1;
    if (keyboard.has('ArrowDown') || keyboard.has('KeyS')) ay += 1;
    if (ax !== 0 || ay !== 0) {
      const len = Math.hypot(ax, ay) || 1;
      ship.tx += (ax / len) * 880 * dt;
      ship.ty += (ay / len) * 880 * dt;
      [ship.tx, ship.ty] = clampDisk(ship.tx, ship.ty, LIMIT);
      game.firstInput = true;
      game.inputHeat = 1;
      hideHint();
    }

    [ship.tx, ship.ty] = clampDisk(ship.tx, ship.ty, LIMIT);
    const k = 1 - Math.exp(-dt / 0.055);
    const nx = lerp(ship.x, ship.tx, k);
    const ny = lerp(ship.y, ship.ty, k);
    ship.x = nx;
    ship.y = ny;

    const pos = shipScreen();
    ship.trail.push({ x: pos.x, y: pos.y });
    if (ship.trail.length > 9) ship.trail.shift();
  }

  function updateRings(dt, speed) {
    const span = CONFIG.ringCount * CONFIG.ringGap;
    const spinScale = settings.reduceMotion ? 0.28 : 1;
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      r.z -= speed * dt;
      r.angle += r.spin * spinScale * dt;
      if (r.z < 64) r.z += span;
    }
  }

  function updateDust(dt, speed) {
    const speedNorm = clamp((speed - CONFIG.baseSpeed) / (CONFIG.maxSpeed - CONFIG.baseSpeed), 0, 1);
    const scale = settings.reduceMotion ? 0.45 : 1;
    for (let i = 0; i < dust.length; i++) {
      const d = dust[i];
      d.r *= 1 + dt * (0.16 + speedNorm * 0.5 + d.base * 0.22) * scale;
      if (d.r > 1.34) {
        d.r = rand(0.12, 0.018);
        d.a = rand(TAU);
        d.base = rand(1.1, 0.35);
        d.alpha = rand(0.5, 0.08);
      }
    }
  }

  function resolveObject(o) {
    o.resolved = true;
    const dx = o.x - ship.x;
    const dy = o.y - ship.y;
    if (o.type === 'hazard' && dx * dx + dy * dy < CONFIG.hazardHit * CONFIG.hazardHit) {
      if (game.invuln <= 0) damage();
      o.remove = true;
      game.shake = Math.max(game.shake, settings.reduceMotion ? 4 : 12);
    }
  }

  function updateObjects(dt) {
    const shipZ = CONFIG.shipZ;
    const catch2 = CONFIG.sparkCatch * CONFIG.sparkCatch;

    for (let i = objects.length - 1; i >= 0; i--) {
      const o = objects[i];
      const prevZ = o.z;
      o.z -= game.speed * dt;

      if (o.driftAmp) {
        o.phase += dt * o.driftSpeed;
        o.x = o.bx + Math.cos(o.phase) * o.driftAmp;
        o.y = o.by + Math.sin(o.phase * 0.83 + o.seed) * o.driftAmp;
      }

      if (o.type === 'spark' && !o.resolved) {
        // The near-field pull closes small gaps so a good swipe always lands.
        const dz = o.z - shipZ;
        if (dz > 0 && dz < 520) {
          const dx = ship.x - o.x;
          const dy = ship.y - o.y;
          const d = Math.hypot(dx, dy);
          const near = CONFIG.sparkCatch + 90;
          if (d > 0.001 && d < near) {
            const closeness = 1 - d / near;
            const proximity = 1 - dz / 520;
            const pull = Math.min(0.5, 4 * closeness * proximity * game.inputHeat * dt);
            o.x += dx * pull;
            o.y += dy * pull;
          }
        }

        // Catch anywhere in a short depth window, not just one frame.
        if (o.z <= shipZ + CONFIG.sparkLead && o.z >= shipZ - CONFIG.sparkTail) {
          const dx = o.x - ship.x;
          const dy = o.y - ship.y;
          if (dx * dx + dy * dy < catch2) {
            o.resolved = true;
            o.remove = true;
            collect(projectX(o.x, o.z), projectY(o.y, o.z));
          }
        }
        if (!o.resolved && o.z < shipZ - CONFIG.sparkTail) o.resolved = true;
      } else if (o.type === 'hazard' && !o.resolved && prevZ > shipZ && o.z <= shipZ) {
        resolveObject(o);
      }

      if (o.z < 22 || o.remove) objects.splice(i, 1);
    }
  }

  function burst(x, y, count, colors, power) {
    const cap = settings.reduceMotion ? 40 : 220;
    for (let i = 0; i < count && particles.length < cap; i++) {
      const a = rand(TAU);
      const sp = rand(power, power * 0.18);
      particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: rand(0.8, 0.3),
        max: 0.8,
        size: rand(4.2, 1.1),
        color: pick(colors),
      });
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = Math.exp(-dt * 2.4);
      p.vx *= drag;
      p.vy *= drag;
    }
  }

  function updateGame(dt) {
    if (game.hitStop > 0) {
      game.hitStop -= dt;
      dt *= 0.18;
    }

    game.elapsed += dt;
    const target = Math.min(CONFIG.maxSpeed, CONFIG.baseSpeed + game.elapsed * CONFIG.speedRamp);
    game.speed += (target - game.speed) * Math.min(1, dt * 1.7);

    updateShip(dt);
    updateRings(dt, game.speed);
    updateDust(dt, game.speed);
    updateObjects(dt);
    updateParticles(dt);

    game.sparkTimer -= dt;
    if (game.sparkTimer <= 0) {
      spawnSpark();
      game.sparkTimer = rand(1.06, 0.72) * (1 - Math.min(0.18, game.elapsed * 0.0015));
    }

    if (game.elapsed > 4) {
      game.hazardTimer -= dt;
      if (game.hazardTimer <= 0) {
        spawnHazard();
        game.hazardTimer = Math.max(0.68, 2.55 - game.elapsed * 0.019) * rand(1.18, 0.84);
      }
    }

    if (game.invuln > 0) game.invuln = Math.max(0, game.invuln - dt);
    if (game.inputHeat > 0) game.inputHeat = Math.max(0, game.inputHeat - dt * 3.2);

    if (game.comboTimer > 0) {
      game.comboTimer -= dt;
      if (game.comboTimer <= 0) {
        game.comboTimer = 0;
        if (game.combo > 0) {
          game.combo = 0;
          audio.tone(196, 0.18, 'sine', 0.018, 138);
          syncHud(true);
        }
      }
    }

    game.scoreF += dt * 5.5;
    game.shake *= Math.exp(-dt * 7.5);
    if (game.shake < 0.15) game.shake = 0;
    game.flash = Math.max(0, game.flash - dt * 3.1);

    syncHud();
  }

  function update(dt) {
    if (game.mode !== 'paused') game.time += dt;
    if (game.mode === 'playing') {
      updateGame(dt);
    } else if (game.mode === 'dying') {
      game.dying += dt;
      updateRings(dt * 0.3, game.speed * 0.28);
      updateDust(dt * 0.35, game.speed * 0.3);
      updateParticles(dt);
      game.shake *= Math.exp(-dt * 6);
      if (game.dying > 1.18) endRun();
    } else if (game.mode === 'title') {
      updateRings(dt * 0.32, 250);
      updateDust(dt * 0.4, 320);
      updateParticles(dt);
    } else if (game.mode === 'gameover') {
      updateRings(dt * 0.08, 60);
      updateDust(dt * 0.1, 90);
      updateParticles(dt);
    }
  }

  /* ---------------- input ---------------- */

  function onPointerDown(e) {
    if (game.mode !== 'playing') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (dragging) return;
    e.preventDefault();
    dragging = true;
    dragPointer = e.pointerId;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragTargetX = ship.tx;
    dragTargetY = ship.ty;
    try { dom.canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  }

  function onPointerMove(e) {
    if (!dragging || e.pointerId !== dragPointer) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      onPointerUp(e);
      return;
    }
    e.preventDefault();
    const dx = (e.clientX - dragStartX) / shipScale;
    const dy = (e.clientY - dragStartY) / shipScale;
    const [nx, ny] = clampDisk(dragTargetX + dx, dragTargetY + dy, LIMIT);
    ship.tx = nx;
    ship.ty = ny;
    game.inputHeat = 1;
    if (!game.firstInput) {
      game.firstInput = true;
      hideHint();
    }
  }

  function onPointerUp(e) {
    if (!dragging || (e && e.pointerId !== dragPointer)) return;
    dragging = false;
    dragPointer = null;
    if (e) {
      try { dom.canvas.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    }
  }

  const GAME_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS', 'Space', 'Enter', 'Escape', 'KeyP']);

  function onKeyDown(e) {
    if (game.mode === 'playing' && (e.code === 'KeyP' || e.code === 'Escape')) {
      e.preventDefault();
      pauseRun();
      return;
    }
    if (game.mode === 'paused' && (e.code === 'KeyP' || e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter')) {
      e.preventDefault();
      resumeRun();
      return;
    }
    if ((e.code === 'Space' || e.code === 'Enter') && game.mode !== 'playing' && game.mode !== 'dying') {
      e.preventDefault();
      if (game.mode === 'title') startRun();
      else if (game.mode === 'gameover') retryRun();
      return;
    }
    if (game.mode === 'playing' && GAME_KEYS.has(e.code)) {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
      keyboard.add(e.code);
    }
  }

  function onKeyUp(e) {
    keyboard.delete(e.code);
  }

  function primeAudio() {
    audio.init();
  }

  /* ---------------- wiring ---------------- */

  function wire() {
    buildPips();
    syncHud(true);
    dom.titleBest.textContent = fmt(best);
    dom.body.dataset.quality = String(quality);
    applySettings(false);

    dom.canvas.addEventListener('pointerdown', onPointerDown);
    dom.canvas.addEventListener('pointermove', onPointerMove);
    dom.canvas.addEventListener('pointerup', onPointerUp);
    dom.canvas.addEventListener('pointercancel', onPointerUp);
    dom.canvas.addEventListener('lostpointercapture', onPointerUp);
    dom.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', () => keyboard.clear());

    window.addEventListener('pointerdown', primeAudio, { once: true, passive: true });
    window.addEventListener('keydown', primeAudio, { once: true });

    dom.startBtn.addEventListener('click', startRun);
    dom.retryBtn.addEventListener('click', retryRun);
    dom.resumeBtn.addEventListener('click', resumeRun);
    dom.restartBtn.addEventListener('click', startRun);
    dom.homeBtn.addEventListener('click', goHome);
    dom.pauseHomeBtn.addEventListener('click', goHome);
    dom.pauseBtn.addEventListener('click', pauseRun);

    document.querySelectorAll('[data-action="sound"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleSound();
      });
    });
    document.querySelectorAll('[data-action="motion"]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleMotion();
      });
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && game.mode === 'playing') pauseRun();
      lastTime = performance.now();
    });

    window.addEventListener('resize', onResize);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', onResize);
    }

    setCanvasSize();
    initWorld();
    applyQuality(quality);
    setState('title');
    lastTime = performance.now();
  }

  /* ---------------- rendering ---------------- */

  function drawMandala() {
    if (!mandala) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = settings.reduceMotion ? 0.18 : 0.38;
    ctx.translate(cx, cy);
    ctx.rotate(game.time * 0.017);
    const size = S * 1.9;
    ctx.drawImage(mandala, -size / 2, -size / 2, size, size);
    ctx.restore();
  }

  function drawDust() {
    const speedNorm = clamp((game.speed - CONFIG.baseSpeed) / (CONFIG.maxSpeed - CONFIG.baseSpeed), 0, 1);
    const maxR = S * 0.74;
    const scale = settings.reduceMotion ? 0.5 : 1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    const step = quality === 0 ? 2 : 1;
    for (let i = 0; i < dust.length; i += step) {
      const d = dust[i];
      const r = clamp(d.r, 0, 1.34);
      const inner = Math.max(0.02, r - (0.012 + speedNorm * 0.034) * scale);
      const ca = Math.cos(d.a);
      const sa = Math.sin(d.a);
      const x1 = cx + ca * inner * maxR;
      const y1 = cy + sa * inner * maxR;
      const x2 = cx + ca * r * maxR;
      const y2 = cy + sa * r * maxR;
      const fadeEdge = 1 - smoothstep((r - 0.95) / 0.35);
      const a = d.alpha * smoothstep(r / 0.14) * fadeEdge * (0.55 + speedNorm * 1.15);
      if (a <= 0.004) continue;
      ctx.strokeStyle = `hsla(${d.hue}, 100%, 76%, ${a.toFixed(3)})`;
      ctx.lineWidth = d.base + 0.4;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawRings() {
    if (!ringPaths) return;
    const sorted = rings.slice().sort((a, b) => b.z - a.z);
    const tier = Math.min(3, Math.floor(game.scoreF / 500));
    const shift = tier * 21;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (const r of sorted) {
      const sc = f / r.z;
      const rad = CONFIG.tunnelRadius * sc;
      if (!isFinite(rad) || rad < 0.7 || rad > S * 2.5) continue;
      if (r.z < 62) continue;
      const k = clamp(1 - (r.z - 62) / 3450, 0, 1);
      let alpha = (0.03 + 0.32 * Math.pow(k, 1.45)) * r.alpha;
      if (game.mode === 'title') alpha *= 0.8;
      drawRing(r, rad, alpha, shift);
    }

    ctx.restore();
  }

  function drawRing(r, rad, alpha, shift) {
    const path = ringPaths.get(r.sides);
    if (!path) return;
    const hue = (r.hue + shift) % 360;
    const light = 67;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(r.angle);
    ctx.scale(rad, rad);

    ctx.lineWidth = 4.4 / rad;
    ctx.strokeStyle = `hsla(${hue}, 100%, ${light}%, ${(alpha * 0.12).toFixed(3)})`;
    ctx.stroke(path);

    ctx.lineWidth = 1.05 / rad;
    ctx.strokeStyle = `hsla(${hue}, 100%, ${light + 5}%, ${alpha.toFixed(3)})`;
    ctx.stroke(path);

    if (r.ghost) {
      ctx.scale(0.925, 0.925);
      ctx.lineWidth = 0.7 / (rad * 0.925);
      ctx.strokeStyle = `hsla(${hue}, 100%, 80%, ${(alpha * 0.32).toFixed(3)})`;
      ctx.stroke(path);
    }

    if (r.ticks) {
      ctx.lineWidth = 1.5 / rad;
      ctx.strokeStyle = `hsla(${hue}, 100%, 82%, ${(alpha * 0.62).toFixed(3)})`;
      ctx.beginPath();
      for (let j = 0; j < 18; j++) {
        const a = (j / 18) * TAU;
        const c = Math.cos(a);
        const s = Math.sin(a);
        ctx.moveTo(c * 1.035, s * 1.035);
        ctx.lineTo(c * 1.085, s * 1.085);
      }
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawObjects() {
    if (!objects.length) return;
    const sorted = objects.slice().sort((a, b) => b.z - a.z);
    ctx.save();
    for (const o of sorted) {
      if (o.z <= 34) continue;
      const sc = f / o.z;
      const sx = cx + o.x * sc;
      const sy = cy + o.y * sc;
      const pad = S * 0.8;
      if (sx < -pad || sx > W + pad || sy < -pad || sy > H + pad) continue;
      const farFade = clamp((CONFIG.hazardZ + 420 - o.z) / 920, 0.06, 1);
      const nearFade = o.z < CONFIG.shipZ ? clamp((o.z - 30) / 110, 0, 1) : 1;
      const fade = farFade * nearFade;
      if (o.type === 'spark') drawSpark(o, sx, sy, sc, fade);
      else drawHazard(o, sx, sy, sc, fade);
    }
    ctx.restore();
  }

  function drawSpark(o, sx, sy, sc, fade) {
    const size = Math.min(S * 0.075, Math.max(1.1, o.r * sc));
    const glowR = Math.min(S * 0.2, Math.max(7, size * 4.6));

    ctx.globalCompositeOperation = 'lighter';

    if (!settings.reduceMotion) {
      for (let t = 1; t <= 2; t++) {
        const z = o.z + t * 95;
        if (z > CONFIG.hazardZ + 700) continue;
        const sc2 = f / z;
        const gx = cx + o.x * sc2;
        const gy = cy + o.y * sc2;
        const gr = glowR * (1 - t * 0.22);
        const ga = fade * (0.17 - t * 0.055);
        if (ga <= 0) continue;
        ctx.globalAlpha = ga;
        ctx.drawImage(glowSprites.amber, gx - gr, gy - gr, gr * 2, gr * 2);
      }
    }

    ctx.globalAlpha = fade * 0.85;
    ctx.drawImage(glowSprites.amber, sx - glowR, sy - glowR, glowR * 2, glowR * 2);

    ctx.globalAlpha = 1;
    ctx.fillStyle = `rgba(255, 248, 226, ${fade.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(1.4, size * 0.52), 0, TAU);
    ctx.fill();

    if (size > 2.4) {
      const ray = Math.min(size * 2.6, S * 0.05);
      ctx.strokeStyle = `rgba(255, 216, 140, ${(fade * 0.55).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(sx - ray, sy);
      ctx.lineTo(sx + ray, sy);
      ctx.moveTo(sx, sy - ray);
      ctx.lineTo(sx, sy + ray);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawHazard(o, sx, sy, sc, fade) {
    const size = Math.min(S * 0.075, Math.max(2.4, o.r * sc));
    const glowR = Math.min(S * 0.2, Math.max(11, size * 3.4));

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade * 0.3;
    ctx.drawImage(glowSprites.red, sx - glowR, sy - glowR, glowR * 2, glowR * 2);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(o.rot + game.time * o.spin);
    ctx.scale(size, size);

    ctx.fillStyle = `rgba(4, 2, 9, ${(0.93 * fade).toFixed(3)})`;
    ctx.fill(hazardPath);
    ctx.lineWidth = 2.1 / size;
    ctx.strokeStyle = `rgba(255, 86, 124, ${(0.92 * fade).toFixed(3)})`;
    ctx.stroke(hazardPath);

    ctx.rotate(-game.time * o.spin * 1.7);
    ctx.beginPath();
    ctx.arc(0, 0, 0.44, 0, TAU);
    ctx.lineWidth = 1.25 / size;
    ctx.strokeStyle = `rgba(255, 120, 150, ${(0.4 * fade).toFixed(3)})`;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, 0.11, 0, TAU);
    ctx.fillStyle = `rgba(255, 100, 130, ${(0.9 * fade).toFixed(3)})`;
    ctx.fill();

    ctx.restore();
  }

  function drawShip() {
    const pos = shipScreen();
    const flicker = game.invuln > 0 ? 0.35 + 0.65 * Math.abs(Math.sin(game.time * 24)) : 1;

    if (!settings.reduceMotion && ship.trail.length > 1) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < ship.trail.length - 1; i++) {
        const p = ship.trail[i];
        const t = (i + 1) / ship.trail.length;
        const r = Math.max(7, S * 0.012) * t;
        ctx.globalAlpha = 0.055 * t * flicker;
        ctx.drawImage(glowSprites.cyan, p.x - r * 2.2, p.y - r * 2.2, r * 4.4, r * 4.4);
      }
      ctx.restore();
    }

    let lineUp = 0;
    const nearZ = CONFIG.shipZ + 520;
    for (let i = 0; i < objects.length; i++) {
      const o = objects[i];
      if (o.type !== 'spark' || o.resolved) continue;
      if (o.z < CONFIG.shipZ - 40 || o.z > nearZ) continue;
      const d = Math.hypot(o.x - ship.x, o.y - ship.y);
      const ratio = d / (CONFIG.sparkCatch * 1.6);
      if (ratio < 1) lineUp = Math.max(lineUp, 1 - ratio);
    }

    const catchPx = CONFIG.sparkCatch * shipScale;

    ctx.save();
    ctx.globalAlpha = (0.15 + lineUp * 0.4) * flicker;
    ctx.strokeStyle = lineUp > 0.02 ? '#ffd98a' : '#6ff7ff';
    ctx.lineWidth = 1 + lineUp * 0.9;
    ctx.setLineDash([2, 7]);
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, catchPx, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.85 * flicker;
    const gr = Math.max(24, S * 0.058);
    ctx.drawImage(glowSprites.cyan, pos.x - gr, pos.y - gr, gr * 2, gr * 2);

    const eyeR = Math.max(10, S * 0.0195);
    ctx.globalAlpha = flicker;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, eyeR, 0, TAU);
    ctx.fillStyle = 'rgba(5, 18, 28, 0.8)';
    ctx.fill();
    ctx.lineWidth = 1.3;
    ctx.strokeStyle = 'rgba(190, 252, 255, 0.92)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(pos.x, pos.y, Math.max(2.8, eyeR * 0.4), 0, TAU);
    ctx.fillStyle = '#ffc86b';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(pos.x - eyeR * 0.24, pos.y - eyeR * 0.28, Math.max(1, eyeR * 0.13), 0, TAU);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.fill();

    if (game.invuln > 0) {
      ctx.globalAlpha = 0.25 + 0.2 * Math.sin(game.time * 18);
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, catchPx * 0.92, 0, TAU);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = '#ffc86b';
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawParticles() {
    if (!particles.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of particles) {
      const a = clamp(p.life / p.max, 0, 1);
      ctx.globalAlpha = a * 0.85;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.6, p.size * a), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawIris() {
    const p = clamp(game.dying / 1.18, 0, 1);
    if (settings.reduceMotion) {
      ctx.fillStyle = `rgba(2, 1, 6, ${smoothstep(p).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
      return;
    }
    const maxR = Math.hypot(W, H) * 0.56;
    const r = Math.max(0.01, maxR * (1 - easeInOut(p)));
    ctx.save();
    ctx.fillStyle = '#020106';
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.moveTo(cx + r, cy);
    ctx.arc(cx, cy, r, 0, TAU, true);
    ctx.closePath();
    ctx.fill('evenodd');
    if (r > 1) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.lineWidth = 2;
      ctx.strokeStyle = `rgba(111, 247, 255, ${(0.34 * (1 - p)).toFixed(3)})`;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.982, 0, TAU);
      ctx.lineWidth = 1;
      ctx.strokeStyle = `rgba(255, 200, 107, ${(0.16 * (1 - p)).toFixed(3)})`;
      ctx.stroke();
    }
    ctx.restore();
  }

  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, W, H);

    drawMandala();
    drawDust();

    const shake = settings.reduceMotion ? 0 : game.shake;
    ctx.save();
    if (shake > 0.3) {
      ctx.translate(rand(shake, -shake), rand(shake, -shake));
    }

    drawRings();
    drawObjects();
    drawParticles();
    if (game.mode === 'playing' || game.mode === 'paused' || game.mode === 'dying') drawShip();

    ctx.restore();

    if (game.flash > 0.001) {
      ctx.fillStyle = `rgba(255, 86, 124, ${(game.flash * 0.1).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }

    if (game.mode === 'dying') drawIris();
  }

  /* ---------------- main loop ---------------- */

  function frame(now) {
    const dt = clamp((now - lastTime) / 1000, 0.0001, 0.05);
    lastTime = now;

    update(dt);
    render();

    if (game.mode === 'playing') {
      frameQualityAcc += dt;
      frameQualityCount += 1;
      frameQualityWarmup += dt;
      if (frameQualityWarmup > 4 && frameQualityAcc > 2) {
        const fps = frameQualityCount / frameQualityAcc;
        if (fps < 44 && quality > 0) applyQuality(quality - 1);
        frameQualityAcc = 0;
        frameQualityCount = 0;
        if (quality === 0) frameQualityWarmup = 0;
      }
    }

    requestAnimationFrame(frame);
  }

  /* ---------------- boot ---------------- */

  wire();
  requestAnimationFrame(frame);
})();
