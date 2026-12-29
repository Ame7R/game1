/*!
 * 《残卷孤剑：第一章·残卷试剑》游戏运行时
 * 纯 Canvas 2.5D 水墨战斗 + 墨庐据点 + 招式链 + 完整剧本流程
 * 无外部依赖，依赖 window.InkCore、#story-inline 与 #tutorial-inline。
 * 战斗渲染按 60 FPS 预算：禁用 shadowBlur，静态场景缓存，粒子与残影硬帽。
 */
(function () {
  'use strict';

  const CORE = window.InkCore;
  if (!CORE) {
    const loading = document.getElementById('loading');
    if (loading) loading.innerHTML = '<span>核心逻辑载入失败</span>';
    throw new Error('核心逻辑未加载');
  }

  const $ = (selector) => document.querySelector(selector);
  const TAU = Math.PI * 2;
  const FONT_INK = '"Kaiti SC","STKaiti","KaiTi","楷体","Songti SC","STSong","SimSun",serif';
  const FONT_UI = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif';
  const SAVE_KEY = 'canjuan_gujian_save_v1';
  const MUTE_KEY = 'canjuan_gujian_muted';
  const BOSS_HP = 480;
  const FX_CAP = Object.freeze({
    particles: 120,
    decals: 36,
    afterimages: 16,
    slashes: 10,
    rings: 14,
    bolts: 8,
    clouds: 10,
    bursts: 3,
    texts: 22,
    projectiles: 42,
  });

  /* ------------------------------ DOM ------------------------------ */

  const canvas = $('#stage');
  let ctx = canvas.getContext('2d');
  const loadingEl = $('#loading');
  const hpValueEl = $('#hp-value');
  const hpFillEl = $('#hp-fill');
  const dewValueEl = $('#dew-value');
  const runInfoEl = $('#run-info');
  const chainHudEl = $('#chain-hud');
  const roomNameEl = $('#room-name');
  const roomSubEl = $('#room-sub');
  const bossHudEl = $('#boss-hud');
  const bossNameEl = $('#boss-name');
  const bossPhaseEl = $('#boss-phase');
  const bossFillEl = $('#boss-fill');
  const btnChain = $('#btn-chain');
  const btnCompendium = $('#btn-compendium');
  const btnMute = $('#btn-mute');
  const controlsHintEl = $('#controls-hint');
  const tutorialGoalEl = $('#tutorial-goal');
  const btnSkipTutorial = $('#btn-skip-tutorial');
  const roomBannerEl = $('#room-banner');
  const bannerLayerEl = $('#banner-layer');
  const parryBubbleEl = $('#parry-bubble');
  const parryBubbleTextEl = $('#parry-bubble-text');
  const toastLayerEl = $('#toast-layer');
  const dialogueLayerEl = $('#dialogue-layer');
  const dlgTitleEl = $('#dlg-title');
  const dlgSpeakerEl = $('#dlg-speaker');
  const dlgTextEl = $('#dlg-text');
  const dlgProgressEl = $('#dlg-progress');
  const dlgSkipEl = $('#dlg-skip');
  const dlgPortraitLeftEl = $('#dlg-portrait-left');
  const dlgPortraitRightEl = $('#dlg-portrait-right');
  const dlgImgLeftEl = $('#dlg-img-left');
  const dlgImgRightEl = $('#dlg-img-right');
  const dlgAvatarLeftEl = $('#dlg-avatar-left');
  const dlgAvatarRightEl = $('#dlg-avatar-right');
  const dlgNameLeftEl = $('#dlg-name-left');
  const dlgNameRightEl = $('#dlg-name-right');
  const modalLayerEl = $('#modal-layer');
  const modalCardEl = $('#modal-card');

  /* ------------------------------ 工具 ------------------------------ */

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function rand(a, b) { return a + Math.random() * (b - a); }
  function randInt(a, b) { return Math.floor(rand(a, b + 1)); }
  function hash01(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }
  function normAngle(a) {
    while (a > Math.PI) a -= TAU;
    while (a < -Math.PI) a += TAU;
    return a;
  }
  function angleDelta(a, b) { return normAngle(a - b); }
  function dist(x1, y1, x2, y2) { return Math.hypot(x2 - x1, y2 - y1); }
  function hexToRgba(hex, alpha) {
    if (!hex || hex.charAt(0) !== '#') return 'rgba(217,178,95,' + alpha + ')';
    let h = hex.slice(1);
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
  }
  function roundRect(x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }
  function outlinedText(text, x, y, font, fill, stroke, align, baseline, lineWidth) {
    ctx.save();
    ctx.font = font;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = baseline || 'middle';
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth || 4;
      ctx.lineJoin = 'round';
      ctx.strokeText(text, x, y);
    }
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
    ctx.restore();
  }
  function verticalText(text, x, y, size, color, gap) {
    ctx.save();
    ctx.font = '700 ' + size + 'px ' + FONT_INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    const chars = Array.from(String(text));
    chars.forEach((ch, i) => ctx.fillText(ch, x, y + i * (gap || size * 1.25)));
    ctx.restore();
  }

  /* ------------------------------ 图片 ------------------------------ */

  const IMG = {
    hero: new Image(),
    boss: new Image(),
    arena: new Image(),
  };
  function resolveAsset(name) {
    const table = window.__INK_ASSETS__;
    if (table && typeof table[name] === 'string' && table[name].indexOf('data:image/') === 0) {
      return table[name];
    }
    return './assets/' + name;
  }
  IMG.hero.src = resolveAsset('hero.jpg');
  IMG.boss.src = resolveAsset('boss.jpg');
  IMG.arena.src = resolveAsset('arena.jpg');

  function waitImage(img, timeoutMs) {
    return new Promise((resolve) => {
      if (img.complete) { resolve(); return; }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      img.addEventListener('load', finish, { once: true });
      img.addEventListener('error', finish, { once: true });
      setTimeout(finish, timeoutMs || 5000);
    });
  }
  function drawCover(img, x, y, w, h, alpha) {
    if (!img || !img.complete || !img.naturalWidth) return;
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    ctx.restore();
  }

  /* ------------------------------ 程序化音效 ------------------------------ */

  const AudioFX = (() => {
    let audioCtx = null;
    let master = null;
    let isMuted = false;
    let lastHit = 0;

    function ensure() {
      try {
        if (!audioCtx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          audioCtx = new AC();
          master = audioCtx.createGain();
          master.gain.value = isMuted ? 0 : 0.55;
          master.connect(audioCtx.destination);
        }
        if (audioCtx.state === 'suspended') audioCtx.resume();
        return audioCtx;
      } catch (error) {
        return null;
      }
    }

    function setMuted(value) {
      isMuted = !!value;
      if (master) master.gain.value = isMuted ? 0 : 0.55;
    }

    function tone(opts) {
      const c = ensure();
      if (!c) return;
      try {
        const o = opts || {};
        const t0 = c.currentTime + (o.delay || 0);
        const osc = c.createOscillator();
        const g = c.createGain();
        osc.type = o.type || 'sine';
        osc.frequency.setValueAtTime(o.freq || 440, t0);
        if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.slideTo), t0 + (o.dur || 0.1));
        const gain = o.gain || 0.1;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(gain, t0 + Math.min(0.012, (o.dur || 0.1) / 3));
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + (o.dur || 0.1));
        osc.connect(g);
        g.connect(master);
        osc.start(t0);
        osc.stop(t0 + (o.dur || 0.1) + 0.03);
      } catch (error) { /* 音频失败不影响游戏 */ }
    }

    function noise(opts) {
      const c = ensure();
      if (!c) return;
      try {
        const o = opts || {};
        const dur = o.dur || 0.15;
        const len = Math.max(1, Math.floor(c.sampleRate * dur));
        const buffer = c.createBuffer(1, len, c.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
        const src = c.createBufferSource();
        src.buffer = buffer;
        const filter = c.createBiquadFilter();
        filter.type = o.type || 'bandpass';
        filter.Q.value = o.q == null ? 0.8 : o.q;
        const t0 = c.currentTime + (o.delay || 0);
        filter.frequency.setValueAtTime(o.freq || 1200, t0);
        if (o.slideTo) filter.frequency.exponentialRampToValueAtTime(Math.max(30, o.slideTo), t0 + dur);
        const g = c.createGain();
        g.gain.setValueAtTime(o.gain || 0.12, t0);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        src.connect(filter);
        filter.connect(g);
        g.connect(master);
        src.start(t0);
      } catch (error) { /* 忽略 */ }
    }

    return {
      ensure,
      setMuted,
      isMuted: () => isMuted,
      slash() {
        noise({ dur: 0.17, gain: 0.16, freq: 1900, slideTo: 320, q: 0.9 });
        tone({ freq: 130, slideTo: 58, dur: 0.12, gain: 0.07, type: 'sine' });
      },
      hit() {
        const now = performance.now();
        if (now - lastHit < 32) return;
        lastHit = now;
        noise({ dur: 0.11, gain: 0.18, freq: 520, q: 0.7 });
        tone({ freq: 150, slideTo: 60, dur: 0.14, gain: 0.18, type: 'sine' });
      },
      kill() {
        noise({ dur: 0.3, gain: 0.14, freq: 300, slideTo: 70, q: 0.6, type: 'lowpass' });
        tone({ freq: 90, slideTo: 40, dur: 0.3, gain: 0.12, type: 'sine' });
      },
      parry() {
        noise({ dur: 0.06, gain: 0.16, freq: 3200, q: 0.5, type: 'highpass' });
        [1860, 2480, 3190, 4110, 5320].forEach((f, i) => {
          tone({ freq: f, dur: 0.5 - i * 0.06, gain: 0.09 - i * 0.012, type: 'triangle', delay: 0.006 * i });
        });
        tone({ freq: 88, slideTo: 42, dur: 0.28, gain: 0.22, type: 'sine' });
      },
      dash() {
        noise({ dur: 0.26, gain: 0.12, freq: 740, slideTo: 160, q: 0.7 });
        tone({ freq: 320, slideTo: 110, dur: 0.2, gain: 0.04, type: 'triangle' });
      },
      drum() {
        tone({ freq: 74, slideTo: 34, dur: 0.62, gain: 0.45, type: 'sine' });
        noise({ dur: 0.28, gain: 0.25, freq: 170, q: 0.5, type: 'lowpass' });
      },
      thunder() {
        noise({ dur: 0.55, gain: 0.28, freq: 1100, slideTo: 90, q: 0.4, type: 'lowpass' });
        tone({ freq: 62, slideTo: 28, dur: 0.5, gain: 0.3, type: 'sine' });
      },
      hurt() {
        tone({ freq: 180, slideTo: 78, dur: 0.2, gain: 0.15, type: 'sawtooth' });
        noise({ dur: 0.12, gain: 0.12, freq: 420, q: 0.6 });
      },
      boon() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          tone({ freq: f, dur: 0.42, gain: 0.055, type: 'triangle', delay: i * 0.055 });
        });
      },
      ui() {
        tone({ freq: 680, dur: 0.06, gain: 0.03, type: 'triangle' });
      },
      room() {
        tone({ freq: 196, slideTo: 196, dur: 0.8, gain: 0.05, type: 'sine' });
        tone({ freq: 293.66, dur: 0.9, gain: 0.035, type: 'sine', delay: 0.06 });
      },
    };
  })();

  /* ------------------------------ 全局状态 ------------------------------ */

  let W = 0;
  let H = 0;
  let DPR = 1;
  let bounds = { left: 0, right: 0, top: 0, bottom: 0 };
  let mode = 'loading';
  let STORY = null;
  let TUTORIAL = null;
  let tutorial = null;
  let waveState = { index: 0, waves: [], pendingAt: 0, finishAll: false };
  let save = CORE.createSave();
  let run = null;
  let player = null;
  let enemies = [];
  let boss = null;
  let projectiles = [];
  let slashFx = [];
  let ringFx = [];
  let boltFx = [];
  let cloudFx = [];
  let afterimages = [];
  let particles = [];
  let parryBurstFx = [];
  let decals = [];
  let damageTexts = [];
  let timers = [];
  let time = 0;
  let hitstop = 0;
  let shake = 0;
  let screenFlash = 0;
  let screenFlashColor = '#ffffff';
  let modal = null;
  let dialogue = null;
  let boonChoices = null;
  let eventSession = null;
  let pendingEvent = null;
  let pendingEventAt = 0;
  let pendingBossIntro = false;
  let pendingBossIntroAt = 0;
  let bossEndingAt = 0;
  let bossEndingShown = false;
  let debugFreezeEnemies = false;
  let godMode = false;
  let runBossParryShown = false;
  let muted = false;
  let ready = false;
  let lastFrameTs = 0;
  let enemySerial = 1;
  let hub = { npcs: [], portal: null, bounds: null };
  let mouse = { x: 0, y: 0 };
  let pressed = new Set();
  let lastHud = {};
  let lastBannerText = '';
  let parryBubbleTimer = null;
  let roomBannerTimer = null;
  let ambientSeed = 1;
  let sceneCache = { key: '', battle: {}, hub: null };
  let fpsEma = 60;

  const ROOM_WAVES = {
    bamboo_path: [
      [
        { type: 'grunt', x: 0.56, y: 0.22 },
        { type: 'grunt', x: 0.74, y: 0.46 },
        { type: 'grunt', x: 0.60, y: 0.76 },
        { type: 'thrower', x: 0.88, y: 0.30 },
      ],
      [
        { type: 'grunt', x: 0.52, y: 0.30 },
        { type: 'brute', x: 0.78, y: 0.38 },
        { type: 'thrower', x: 0.90, y: 0.68 },
        { type: 'grunt', x: 0.64, y: 0.80 },
      ],
      [
        { type: 'brute', x: 0.70, y: 0.28 },
        { type: 'thrower', x: 0.88, y: 0.52 },
        { type: 'grunt', x: 0.58, y: 0.70 },
        { type: 'elite', x: 0.84, y: 0.78 },
      ],
    ],
    broken_bridge: [
      [
        { type: 'grunt', x: 0.54, y: 0.26 },
        { type: 'brute', x: 0.76, y: 0.42 },
        { type: 'thrower', x: 0.88, y: 0.24 },
        { type: 'grunt', x: 0.64, y: 0.74 },
      ],
      [
        { type: 'brute', x: 0.70, y: 0.30 },
        { type: 'thrower', x: 0.90, y: 0.58 },
        { type: 'grunt', x: 0.56, y: 0.62 },
        { type: 'brute', x: 0.82, y: 0.78 },
      ],
      [
        { type: 'elite', x: 0.74, y: 0.36 },
        { type: 'thrower', x: 0.90, y: 0.22 },
        { type: 'thrower', x: 0.86, y: 0.76 },
        { type: 'brute', x: 0.60, y: 0.70 },
      ],
    ],
    stele_graveyard: [
      [
        { type: 'elite', x: 0.68, y: 0.36 },
        { type: 'grunt', x: 0.54, y: 0.66 },
        { type: 'thrower', x: 0.88, y: 0.28 },
        { type: 'brute', x: 0.84, y: 0.70 },
      ],
      [
        { type: 'elite', x: 0.76, y: 0.30 },
        { type: 'thrower', x: 0.90, y: 0.58 },
        { type: 'brute', x: 0.60, y: 0.74 },
        { type: 'grunt', x: 0.52, y: 0.28 },
      ],
      [
        { type: 'elite', x: 0.70, y: 0.40 },
        { type: 'elite', x: 0.86, y: 0.68 },
        { type: 'thrower', x: 0.88, y: 0.22 },
        { type: 'brute', x: 0.56, y: 0.76 },
      ],
    ],
    ink_pavilion: [],
  };
  const ROOM_SPAWNS = {
    bamboo_path: ROOM_WAVES.bamboo_path[0],
    broken_bridge: ROOM_WAVES.broken_bridge[0],
    stele_graveyard: ROOM_WAVES.stele_graveyard[0],
    ink_pavilion: [],
  };

  const ENEMY_DEFS = {
    grunt: { type: 'grunt', name: '墨卒', hp: 56, armor: 0, radius: 26, speed: 158, attackRange: 104, attackArc: 1.9, damage: 14, reward: 3 },
    brute: { type: 'brute', name: '墨卒 · 力士', hp: 108, armor: 0, radius: 36, speed: 118, attackRange: 136, attackArc: 2.1, damage: 20, reward: 5 },
    elite: { type: 'elite', name: '剑冢 · 墨甲卫', hp: 200, armor: 96, radius: 42, speed: 130, attackRange: 146, attackArc: 2.3, damage: 26, reward: 10 },
    thrower: { type: 'thrower', name: '墨镖手', hp: 50, armor: 0, radius: 24, speed: 128, attackRange: 280, attackArc: 0.7, damage: 13, reward: 4 },
    dummy: { type: 'dummy', name: '墨偶', hp: 48, armor: 0, radius: 32, speed: 0, attackRange: 0, attackArc: 0, damage: 0, reward: 0 },
    tutor: { type: 'tutor', name: '沈老裱', hp: 999, armor: 0, radius: 34, speed: 70, attackRange: 150, attackArc: 2.0, damage: 8, reward: 0 },
  };

  const DEATH_LABELS = {
    mob: '墨卒截杀',
    boss_p1: '饮墨亭 · 第一阶段',
    boss_p2: '饮墨亭 · 万墨归宗',
  };

  /* ------------------------------ 存档 ------------------------------ */

  function loadSave() {
    try {
      const raw = window.localStorage.getItem(SAVE_KEY);
      if (raw) return CORE.deserializeSave(raw);
    } catch (error) { /* file:// 或隐私模式 */ }
    return CORE.createSave();
  }
  function persist() {
    try { window.localStorage.setItem(SAVE_KEY, CORE.serializeSave(save)); } catch (error) { /* 忽略 */ }
  }

  /* ------------------------------ 尺寸与布局 ------------------------------ */

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    sceneCache.key = '';
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    bounds = {
      left: W * 0.075,
      right: W * 0.925,
      top: H * 0.27,
      bottom: H * 0.88,
    };
    layoutHub();
    if (mouse.x === 0 && mouse.y === 0) { mouse.x = W * 0.7; mouse.y = H * 0.5; }
    if (player) clampEntity(player);
  }

  function layoutHub() {
    const hubBounds = { left: W * 0.1, right: W * 0.86, top: H * 0.47, bottom: H * 0.86 };
    hub = {
      npcs: [
        { id: 'shen_mounter', name: '沈老裱', title: '残画老裱匠', char: '裱', x: W * 0.29, y: H * 0.6, role: '补画 · 研墨' },
        { id: 'a_yan', name: '阿砚', title: '守匣墨童', char: '砚', x: W * 0.5, y: H * 0.68, role: '试手 · 图鉴' },
      ],
      portal: { x: W * 0.79, y: H * 0.56 },
      bounds: hubBounds,
    };
  }

  function activeBounds() {
    return mode === 'hub' ? hub.bounds : bounds;
  }
  function clampEntity(entity) {
    if (!entity) return;
    const b = activeBounds();
    if (!b) return;
    entity.x = clamp(entity.x, b.left, b.right);
    entity.y = clamp(entity.y, b.top, b.bottom);
  }
  function depthScale(y) {
    const b = activeBounds();
    if (!b) return 1;
    const t = clamp((y - b.top) / Math.max(1, b.bottom - b.top), 0, 1);
    return 0.82 + 0.3 * t;
  }
  function doorPositions() {
    return [
      { x: W * 0.7, y: H * 0.48 },
      { x: W * 0.85, y: H * 0.62 },
    ];
  }

  /* ------------------------------ 角色/实体构造 ------------------------------ */

  function createPlayer() {
    const meta = CORE.computeMetaStats(save);
    return {
      x: W * 0.35,
      y: H * 0.6,
      aim: 0,
      radius: 22,
      speed: 350,
      hp: meta.maxHp,
      maxHp: meta.maxHp,
      stats: meta,
      chain: save.chain,
      attack: null,
      combo: CORE.createCombatState(),
      counter: CORE.createDuelistState(),
      counterReady: false,
      counterUntil: 0,
      dash: CORE.createDashState(),
      invulnUntil: 0,
      hurtFlash: 0,
      parryAnimUntil: 0,
      dead: false,
      deathCause: null,
      walkPhase: 0,
      lastDashFx: 0,
    };
  }

  function spawnEnemy(type, x, y) {
    const def = ENEMY_DEFS[type] || ENEMY_DEFS.grunt;
    const enemy = {
      id: enemySerial += 1,
      type: def.type,
      name: def.name,
      isBoss: false,
      x: clamp(x, bounds.left, bounds.right),
      y: clamp(y, bounds.top, bounds.bottom),
      radius: def.radius,
      hp: def.hp,
      maxHp: def.hp,
      armor: def.armor,
      maxArmor: def.armor,
      speed: def.speed,
      attackRange: def.attackRange,
      attackArc: def.attackArc,
      damage: def.damage,
      reward: def.reward,
      state: 'chase',
      telegraph: null,
      attackType: 'slash',
      attackDir: Math.PI,
      aim: Math.PI,
      staggerUntil: 0,
      stateUntil: 0,
      nextAttackAt: time + rand(0.42, 0.88),
      preferRange: def.type === 'thrower' ? 250 : 0,
      flash: 0,
      kx: 0,
      ky: 0,
      poisonDps: 0,
      poisonUntil: 0,
      poisonAcc: 0,
      dead: false,
    };
    enemies.push(enemy);
    return enemy;
  }

  function spawnBoss() {
    const b = {
      id: 'boss',
      type: 'boss',
      name: STORY && STORY.boss ? STORY.boss.name : '饮墨刀客 · 顾青衣',
      isBoss: true,
      x: bounds.left + (bounds.right - bounds.left) * 0.76,
      y: bounds.top + (bounds.bottom - bounds.top) * 0.42,
      radius: 50,
      hp: BOSS_HP,
      maxHp: BOSS_HP,
      armor: 0,
      maxArmor: 0,
      speed: 172,
      attackRange: 190,
      attackArc: 2.2,
      damage: 20,
      reward: 0,
      state: 'intro',
      telegraph: null,
      attackType: 'slash',
      attackDir: Math.PI,
      aim: Math.PI,
      staggerUntil: 0,
      stateUntil: 0,
      nextAttackAt: time + 9999,
      flash: 0,
      kx: 0,
      ky: 0,
      poisonDps: 0,
      poisonUntil: 0,
      poisonAcc: 0,
      dead: false,
      defeated: false,
      phase: 1,
      phase2Triggered: false,
      phase2StartedAt: 0,
      phase2WarnUntil: 0,
      thrustUntil: 0,
      thrustHit: false,
    };
    boss = b;
    return b;
  }

  /* ------------------------------ 粒子/特效基础 ------------------------------ */

  function trimFx(list, cap) {
    while (list.length > cap) list.shift();
  }

  function addSlashFx(opts) {
    slashFx.push({
      type: opts.type || 'slash',
      start: opts.start,
      duration: opts.duration || 0.32,
      x: opts.x,
      y: opts.y,
      dir: opts.dir || 0,
      arcStart: opts.arcStart == null ? -0.9 : opts.arcStart,
      arcEnd: opts.arcEnd == null ? 0.9 : opts.arcEnd,
      radius: opts.radius || 100,
      thickness: opts.thickness || 40,
      inkColor: opts.inkColor || '#08090c',
      accentColor: opts.accentColor || '#d8392b',
      edgeColor: opts.edgeColor || '#b78cff',
      brushSeed: opts.brushSeed == null ? Math.random() * 1000 : opts.brushSeed,
      counter: !!opts.counter,
      follow: opts.follow !== false,
    });
    trimFx(slashFx, FX_CAP.slashes);
  }

  function addRing(x, y, opts) {
    const o = opts || {};
    ringFx.push({
      x: x,
      y: y,
      start: time + (o.delay || 0),
      duration: o.duration || 0.45,
      from: o.from == null ? 18 : o.from,
      to: o.to == null ? 140 : o.to,
      color: o.color || '#b78cff',
      lineWidth: o.lineWidth || 6,
      squash: o.squash == null ? 1 : o.squash,
    });
    trimFx(ringFx, FX_CAP.rings);
  }

  function addBolt(x, y, opts) {
    const o = opts || {};
    boltFx.push({
      x: x,
      y: y,
      start: time + (o.delay || 0),
      duration: o.duration || 0.36,
      color: o.color || '#c9a4ff',
      color2: o.color2 || '#ffd27a',
      seed: o.seed == null ? Math.random() * 1000 : o.seed,
    });
    trimFx(boltFx, FX_CAP.bolts);
  }

  function addCloud(x, y, opts) {
    const o = opts || {};
    cloudFx.push({
      x: x,
      y: y,
      start: time + (o.delay || 0),
      duration: o.duration || 0.65,
      radius: o.radius || 80,
      color: o.color || '#7fb36a',
      kind: o.kind || 'poison',
    });
    trimFx(cloudFx, FX_CAP.clouds);
  }

  function addAfterimage(x, y, dir, kind) {
    afterimages.push({
      x: x,
      y: y,
      dir: dir,
      kind: kind || 'dash',
      start: time,
      endAt: time + 0.3,
    });
    trimFx(afterimages, FX_CAP.afterimages);
  }

  function spawnParticle(opts) {
    if (particles.length >= FX_CAP.particles) particles.shift();
    particles.push({
      x: opts.x,
      y: opts.y,
      vx: opts.vx || 0,
      vy: opts.vy || 0,
      gravity: opts.gravity || 0,
      drag: opts.drag || 0,
      life: opts.life || 0.5,
      maxLife: opts.life || 0.5,
      size: opts.size || 3,
      color: opts.color || '#d8392b',
      type: opts.type || 'ink',
      angle: opts.angle || 0,
      spin: opts.spin || 0,
      length: opts.length || 0,
    });
  }

  function spawnBlood(x, y, dir, count) {
    const n = Math.min(count || 10, 8);
    for (let i = 0; i < n; i += 1) {
      const a = dir + rand(-0.9, 0.9) + (Math.random() < 0.18 ? Math.PI : 0);
      const sp = rand(80, 330);
      spawnParticle({
        x: x + rand(-10, 10),
        y: y + rand(-16, 10),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - rand(20, 80),
        gravity: 620,
        drag: 1.8,
        life: rand(0.35, 0.8),
        size: rand(2, 5.5),
        color: Math.random() < 0.25 ? '#1a0d0d' : '#c1271f',
        type: 'ink',
      });
    }
    const groundY = y + 34;
    decals.push({
      x: x + rand(-18, 18),
      y: groundY + rand(-6, 8),
      r: rand(12, 26),
      color: '#8d1410',
      seed: Math.random() * 1000,
      endAt: time + 9,
    });
    trimFx(decals, FX_CAP.decals);
  }

  function spawnSparks(x, y, color, count) {
    const n = Math.min(count || 12, 14);
    for (let i = 0; i < n; i += 1) {
      const a = rand(0, TAU);
      const sp = rand(120, 520);
      spawnParticle({
        x: x,
        y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        gravity: 280,
        drag: 2.2,
        life: rand(0.25, 0.55),
        size: rand(4, 10),
        color: color || '#ffd27a',
        type: 'spark',
        length: rand(8, 18),
      });
    }
  }

  function addDamageText(x, y, text, color, size) {
    if (damageTexts.length >= FX_CAP.texts) damageTexts.shift();
    damageTexts.push({
      x: x,
      y: y,
      text: String(text),
      color: color || '#fff0d0',
      size: size || 20,
      start: time,
      duration: 0.72,
    });
  }

  function addInkMist(x, y, color, count) {
    const n = Math.min(count || 8, 6);
    for (let i = 0; i < n; i += 1) {
      const a = rand(0, TAU);
      const sp = rand(20, 120);
      spawnParticle({
        x: x + rand(-14, 14),
        y: y + rand(-20, 14),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 30,
        gravity: -20,
        drag: 2,
        life: rand(0.4, 0.9),
        size: rand(8, 20),
        color: color || 'rgba(18,18,24,0.8)',
        type: 'mist',
      });
    }
  }

  /* ------------------------------ 伤害与死亡 ------------------------------ */

  function applyDamage(target, amount, opts) {
    const o = opts || {};
    if (!target || target.dead || amount <= 0) return 0;
    if (target === boss && boss.defeated) return 0;
    let dmg = Math.max(1, Math.round(amount));
    let left = dmg;
    let armorHit = false;
    if (target.armor > 0) {
      const absorbed = Math.min(target.armor, left);
      target.armor -= absorbed;
      left -= absorbed;
      armorHit = absorbed > 0;
      if (armorHit && target.armor <= 0) {
        addDamageText(target.x, target.y - 84, '破甲', '#ffd27a', 22);
        spawnSparks(target.x, target.y, '#ffd27a', 16);
      }
    }
    if (left > 0) target.hp = Math.max(0, target.hp - left);
    if (tutorial && target.type === 'dummy' && player && player.attack && player.attack.data && player.attack.data.step === 3) {
      tutorial.comboHit3 = true;
    }
    target.flash = 0.18;
    if (o.knockback) {
      const factor = target === boss ? 0.06 : (target.type === 'dummy' ? 0 : (target.type === 'elite' ? 0.4 : 0.8));
      target.kx = (target.kx || 0) + Math.cos(o.dir || 0) * o.knockback * factor;
      target.ky = (target.ky || 0) + Math.sin(o.dir || 0) * o.knockback * factor;
    }
    if (!o.silentText) {
      const col = o.source === 'poison' ? '#a4e37e' : (o.crit ? '#ffd86f' : '#fff0d0');
      addDamageText(
        target.x + rand(-8, 8),
        target.y - 64 - rand(0, 10),
        (o.crit ? '暴击 ' : '') + dmg,
        col,
        o.crit ? 26 : 20
      );
    }
    if (o.blood !== false) spawnBlood(target.x, target.y, o.dir || 0, o.crit ? 8 : 6);
    if (o.poison) {
      target.poisonDps = Math.max(target.poisonDps || 0, o.poison);
      target.poisonUntil = time + 4.5;
    }
    if (o.sound !== false) AudioFX.hit();
    if (o.freeze) hitstop = Math.max(hitstop, o.freeze);
    if (target === boss) {
      if (target.hp <= 0) defeatBoss();
      else if (!target.phase2Triggered && target.hp <= target.maxHp * 0.5) startBossPhase2();
    } else if (target.hp <= 0) {
      killEnemy(target);
    }
    return dmg;
  }

  function areaDamage(x, y, radius, damage, opts) {
    const o = opts || {};
    const targets = enemies.slice();
    if (boss && !boss.defeated) targets.push(boss);
    targets.forEach((t) => {
      if (t.dead) return;
      if (dist(x, y, t.x, t.y) <= radius + t.radius) {
        applyDamage(t, damage, {
          dir: o.dir == null ? Math.atan2(t.y - y, t.x - x) : o.dir,
          knockback: o.knockback || 0,
          poison: o.poison || 0,
          crit: false,
          freeze: o.freeze || 0,
          blood: o.blood !== false,
          source: o.source,
        });
      }
    });
  }

  function killEnemy(enemy) {
    if (!enemy || enemy.dead) return;
    enemy.dead = true;
    enemy.state = 'dead';
    const idx = enemies.indexOf(enemy);
    if (idx >= 0) enemies.splice(idx, 1);
    const reward = enemy.reward == null ? 2 : enemy.reward;
    if (reward > 0) {
      save = CORE.addInkDew(save, reward);
      save = CORE.recordKills(save, 1);
      persist();
      addDamageText(enemy.x, enemy.y - 96, '+' + reward + ' 墨露', '#a9edf5', 14);
    }
    spawnBlood(enemy.x, enemy.y, Math.PI * 0.5, 8);
    addInkMist(enemy.x, enemy.y, 'rgba(12,12,16,0.85)', 6);
    spawnSparks(enemy.x, enemy.y, '#d8392b', 6);
    if (enemy.type === 'elite') showToast('墨甲卫 已破甲', 'good');
    AudioFX.kill();
    if (tutorial && enemy.type === 'dummy') {
      if (tutorial.comboHit3) completeTutorialStep();
      else {
        showToast('要连挥三下，第三剑才能击碎墨偶', '');
        spawnTutorialDummy();
      }
    }
  }

  function hurtPlayer(amount, source) {
    const p = player;
    if (!p || p.dead || godMode) return;
    if (time < p.invulnUntil) return;
    const dmg = Math.max(1, Math.round(amount));
    p.hp = Math.max(0, p.hp - dmg);
    p.hurtFlash = 0.32;
    p.invulnUntil = time + 0.68;
    shake = Math.max(shake, 9);
    screenFlash = Math.max(screenFlash, 0.2);
    screenFlashColor = '#b3261e';
    addDamageText(p.x, p.y - 62, '-' + dmg, '#ff6b5a', 25);
    spawnBlood(p.x, p.y, p.aim + Math.PI, 9);
    AudioFX.hurt();
    if (p.hp <= 0) diePlayer(source || {});
  }

  function diePlayer(source) {
    const p = player;
    if (!p || p.dead) return;
    p.dead = true;
    p.hp = 0;
    let cause = 'mob';
    if (source && source.boss && boss) {
      cause = (boss.phase === 2 || boss.phase2Triggered) ? 'boss_p2' : 'boss_p1';
    }
    p.deathCause = cause;
    save = CORE.recordDeath(save, cause);
    persist();
    hitstop = Math.max(hitstop, 0.2);
    shake = 22;
    screenFlash = 0.45;
    screenFlashColor = '#7a0f12';
    AudioFX.drum();
    const line = (cause !== 'mob' && STORY && STORY.boss && STORY.boss.playerDefeatLine)
      ? STORY.boss.playerDefeatLine
      : null;
    openModal('death', { allowClose: false, cause: cause, line: line });
  }

  /* ------------------------------ 公告 / 横幅 / 气泡 ------------------------------ */

  function showToast(text, kind) {
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = text;
    toastLayerEl.appendChild(el);
    while (toastLayerEl.children.length > 5) toastLayerEl.removeChild(toastLayerEl.firstChild);
    window.setTimeout(() => {
      el.style.transition = 'opacity .3s ease';
      el.style.opacity = '0';
      window.setTimeout(() => el.remove(), 320);
    }, 2100);
  }

  function showBanner(title, subtitle, kind, duration) {
    lastBannerText = title + (subtitle ? ' ｜ ' + subtitle : '');
    const el = document.createElement('div');
    el.className = 'banner' + (kind ? ' ' + kind : '');
    const main = document.createElement('div');
    main.className = 'b-main';
    main.textContent = title;
    el.appendChild(main);
    if (subtitle) {
      const sub = document.createElement('div');
      sub.className = 'b-sub';
      sub.textContent = subtitle;
      el.appendChild(sub);
    }
    bannerLayerEl.appendChild(el);
    while (bannerLayerEl.children.length > 3) bannerLayerEl.removeChild(bannerLayerEl.firstChild);
    const dur = duration || 1100;
    window.setTimeout(() => {
      el.style.transition = 'opacity .35s ease';
      el.style.opacity = '0';
      window.setTimeout(() => el.remove(), 380);
    }, dur);
  }

  function showRoomBanner(room) {
    if (!room) return;
    const nameEl = roomBannerEl.querySelector('.rb-name');
    const subEl = roomBannerEl.querySelector('.rb-sub');
    const lineEl = roomBannerEl.querySelector('.rb-line');
    if (nameEl) nameEl.textContent = room.name;
    if (subEl) subEl.textContent = room.subtitle || '';
    if (lineEl) lineEl.textContent = room.enterLine || '';
    roomBannerEl.classList.remove('hidden');
    roomBannerEl.style.animation = 'none';
    void roomBannerEl.offsetWidth;
    roomBannerEl.style.animation = '';
    window.clearTimeout(roomBannerTimer);
    roomBannerTimer = window.setTimeout(() => roomBannerEl.classList.add('hidden'), 2500);
  }

  function hideParryBubble() {
    window.clearTimeout(parryBubbleTimer);
    parryBubbleEl.classList.remove('show');
    parryBubbleEl.classList.add('hidden');
  }

  function showParryBubble(line) {
    if (!line) return;
    parryBubbleTextEl.textContent = line.text || '';
    parryBubbleEl.classList.remove('hidden');
    window.requestAnimationFrame(() => parryBubbleEl.classList.add('show'));
    window.clearTimeout(parryBubbleTimer);
    parryBubbleTimer = window.setTimeout(() => {
      parryBubbleEl.classList.remove('show');
      window.setTimeout(() => parryBubbleEl.classList.add('hidden'), 260);
    }, 3400);
  }

  /* ------------------------------ 对白系统 ------------------------------ */

  function showDialogue(lines, options) {
    const o = options || {};
    const list = Array.isArray(lines) ? lines.slice() : [];
    if (!list.length) {
      if (typeof o.onDone === 'function') o.onDone();
      return;
    }
    dialogue = {
      lines: list,
      index: 0,
      mode: o.mode || 'normal',
      npc: o.npc || null,
      title: o.title || '',
      onDone: typeof o.onDone === 'function' ? o.onDone : null,
    };
    hideParryBubble();
    roomBannerEl.classList.add('hidden');
    window.clearTimeout(roomBannerTimer);
    dialogueLayerEl.classList.remove('hidden');
    renderDialogue();
    AudioFX.ui();
  }

  function renderDialogue() {
    const d = dialogue;
    if (!d) return;
    const line = d.lines[d.index] || {};
    const speaker = line.speaker || '';
    const isHero = /主角|江照野/.test(speaker);
    const isBoss = /饮墨刀客|顾青衣/.test(speaker);
    dlgTitleEl.textContent = d.title || (d.mode === 'duel' ? '饮墨亭 · 战前交锋' : '');
    dlgSpeakerEl.textContent = speaker;
    dlgTextEl.textContent = line.text || '';
    dlgProgressEl.textContent = (d.index + 1) + ' / ' + d.lines.length;

    const setImage = (imgEl, avatarEl, useAvatar, char, label) => {
      if (useAvatar) {
        imgEl.classList.add('hidden');
        avatarEl.classList.remove('hidden');
        avatarEl.textContent = char || '墨';
      } else {
        avatarEl.classList.add('hidden');
        imgEl.classList.remove('hidden');
      }
      if (label) imgEl.setAttribute('alt', label);
    };

    if (d.mode === 'duel') {
      dlgPortraitRightEl.classList.remove('hidden');
      dlgNameLeftEl.textContent = '主角 · 江照野';
      dlgNameRightEl.textContent = '饮墨刀客 · 顾青衣';
      if (dlgImgLeftEl.getAttribute('src') !== IMG.hero.src) dlgImgLeftEl.src = IMG.hero.src;
      if (dlgImgRightEl.getAttribute('src') !== IMG.boss.src) dlgImgRightEl.src = IMG.boss.src;
      setImage(dlgImgLeftEl, dlgAvatarLeftEl, false, '', '主角江照野水墨立绘');
      setImage(dlgImgRightEl, dlgAvatarRightEl, false, '', '饮墨刀客顾青衣水墨立绘');
      dlgPortraitLeftEl.classList.toggle('active', !isBoss);
      dlgPortraitRightEl.classList.toggle('active', isBoss);
    } else if (d.mode === 'hub') {
      dlgPortraitRightEl.classList.add('hidden');
      dlgPortraitLeftEl.classList.add('active');
      const npc = d.npc || {};
      dlgNameLeftEl.textContent = (npc.name || speaker) + (npc.title ? ' · ' + npc.title : '');
      setImage(dlgImgLeftEl, dlgAvatarLeftEl, true, npc.char || (npc.name ? npc.name.slice(-1) : '墨'), '');
    } else {
      dlgPortraitRightEl.classList.add('hidden');
      dlgPortraitLeftEl.classList.add('active');
      if (isBoss) {
        dlgNameLeftEl.textContent = '饮墨刀客 · 顾青衣';
        if (dlgImgLeftEl.getAttribute('src') !== IMG.boss.src) dlgImgLeftEl.src = IMG.boss.src;
        setImage(dlgImgLeftEl, dlgAvatarLeftEl, false, '', '饮墨刀客顾青衣水墨立绘');
      } else if (isHero) {
        dlgNameLeftEl.textContent = '主角 · 江照野';
        if (dlgImgLeftEl.getAttribute('src') !== IMG.hero.src) dlgImgLeftEl.src = IMG.hero.src;
        setImage(dlgImgLeftEl, dlgAvatarLeftEl, false, '', '主角江照野水墨立绘');
      } else {
        dlgNameLeftEl.textContent = speaker || '画中客';
        setImage(dlgImgLeftEl, dlgAvatarLeftEl, true, speaker ? speaker.slice(0, 1) : '墨', '');
      }
    }
  }

  function advanceDialogue() {
    if (!dialogue) return;
    if (dialogue.index < dialogue.lines.length - 1) {
      dialogue.index += 1;
      renderDialogue();
      AudioFX.ui();
    } else {
      finishDialogue();
    }
  }

  function finishDialogue() {
    const d = dialogue;
    dialogue = null;
    dialogueLayerEl.classList.add('hidden');
    if (d && typeof d.onDone === 'function') d.onDone();
  }

  function skipDialogue() {
    if (dialogue) finishDialogue();
  }

  /* ------------------------------ 弹窗系统 ------------------------------ */

  function modalHeader(kicker, title, closeable) {
    return '<div class="modal-head"><div><div class="modal-kicker">' + kicker + '</div>' +
      '<h2 class="modal-title">' + title + '</h2></div>' +
      (closeable ? '<button class="ink-btn small" type="button" data-action="close-modal">关闭 Esc</button>' : '') +
      '</div>';
  }

  function openModal(type, options) {
    const o = options || {};
    modal = Object.assign({ type: type }, o);
    modal.allowClose = o.allowClose !== undefined ? !!o.allowClose : true;
    roomBannerEl.classList.add('hidden');
    window.clearTimeout(roomBannerTimer);
    modalLayerEl.classList.remove('hidden');
    renderModal();
  }

  function closeModal() {
    modal = null;
    modalLayerEl.classList.add('hidden');
    modalCardEl.innerHTML = '';
    AudioFX.ui();
  }

  function renderModal() {
    if (!modal) return;
    switch (modal.type) {
      case 'boon': renderBoonModal(); break;
      case 'chain': renderChainModal(); break;
      case 'upgrade': renderUpgradeModal(); break;
      case 'compendium': renderCompendiumModal(); break;
      case 'event':
      case 'eventResult': renderEventModal(); break;
      case 'ending': renderEndingModal(); break;
      case 'death': renderDeathModal(); break;
      default: modalCardEl.innerHTML = '';
    }
  }

  function renderBoonModal() {
    const choices = boonChoices || [];
    const cards = choices.map((b, i) => {
      const style = CORE.SCHOOL_STYLES[b.school] || { color: '#d9b25f', glow: 'rgba(217,178,95,0.3)' };
      const owned = (save.ownedBoons && save.ownedBoons[b.id]) || 0;
      const lvlText = owned >= 3
        ? '已满级 3 级'
        : (owned ? '已拥有 ' + owned + ' 级 · 再选升级' : '未拥有 · 首次选择装入');
      return '<button class="boon-card" type="button" data-action="boon-pick" data-index="' + i + '" data-key="' + (i + 1) + '" ' +
        'style="--school-color:' + style.color + ';--school-glow:' + style.glow + ';">' +
        '<div class="boon-master">' + (b.masterTitle || b.school) + ' · <b>' + (b.master || b.school) + '</b></div>' +
        '<div class="boon-line">“' + (b.masterLine || '') + '”</div>' +
        '<div class="boon-name">' + b.name + '</div>' +
        '<span class="boon-slot">对应触发槽 · ' + b.slotLabel + '</span>' +
        '<div class="boon-desc">' + b.desc + '</div>' +
        '<div class="boon-foot"><span>' + lvlText + '</span><span>点击装入</span></div>' +
        '</button>';
    }).join('');
    modalCardEl.innerHTML =
      '<div class="modal-head"><div><div class="modal-kicker">四派宗师赐福</div><h2 class="modal-title">三选一</h2>' +
      '<div class="modal-sub">清房之后，四位宗师的残意会挑人赐福。三条赐福来自三所不同师门。</div></div></div>' +
      '<div class="boon-grid">' + cards + '</div>' +
      '<p class="modal-note" style="margin-top:16px">点击或按 1 / 2 / 3 选择。同一条赐福再次选择会升级（最高 3 级）；选中后可直接装入对应触发槽，也可随时按 Tab 重排槽位。</p>';
  }

  function renderChainModal() {
    const ownedIds = Object.keys(save.ownedBoons || {});
    const slots = CORE.SLOT_IDS.map((slot) => {
      const inst = save.chain.slots[slot];
      const chips = ownedIds.length
        ? ownedIds.map((id) => {
          const def = CORE.BOONS.find((b) => b.id === id);
          if (!def) return '';
          const style = CORE.SCHOOL_STYLES[def.school] || { color: '#d9b25f', glow: 'rgba(217,178,95,0.25)' };
          const equipped = inst && inst.id === id;
          return '<button class="boon-chip' + (equipped ? ' equipped' : '') + '" type="button" data-action="assign-boon" ' +
            'data-slot="' + slot + '" data-boon="' + id + '" style="--chip-color:' + style.color + ';--chip-glow:' + style.glow + ';">' +
            def.name + ' <span style="opacity:.6">' + save.ownedBoons[id] + ' 级</span></button>';
        }).join('')
        : '<span class="boon-chip empty-chip">尚未获得宗师赐福</span>';
      const current = inst
        ? '<b>' + inst.name + '</b> ' + inst.level + ' 级 · ' + inst.desc
        : '空槽 · 未装配';
      return '<div class="slot-row"><div class="slot-head"><div class="slot-label">' + CORE.SLOT_LABELS[slot] +
        '<small>' + slot + '</small></div><div class="slot-current">' + current + '</div></div>' +
        '<div class="boon-chips">' + chips +
        (inst ? '<button class="boon-chip" type="button" data-action="unequip" data-slot="' + slot + '">卸下此槽</button>' : '') +
        '</div></div>';
    }).join('');
    modalCardEl.innerHTML = modalHeader('招式链 · 三槽', '自由插拔', true) +
      '<p class="modal-note">三个可自由插拔的触发槽：普攻第三段 / 冲刺斩 / 破刃反击。选中赐福可装入任意槽位；同一条赐福只会占用一槽，落入不同槽位时，其特效会在对应招式上触发。按 Tab 可随时开关本界面。</p>' +
      '<div class="slot-list">' + slots + '</div>';
  }

  function renderUpgradeModal() {
    const stats = CORE.computeMetaStats(save);
    const rows = ['hp', 'attack', 'parry'].map((type) => {
      const info = CORE.getUpgradeInfo(save, type);
      const pips = Array.from({ length: info.maxLevel }, (_, i) =>
        '<span class="upgrade-pip' + (i < info.level ? ' on' : '') + '"></span>').join('');
      const btn = info.maxed
        ? '<span class="upgrade-cost">已满级</span>'
        : '<span class="upgrade-cost">' + info.cost + ' 墨露</span>' +
          '<button class="ink-btn primary" type="button" data-action="buy-upgrade" data-type="' + type + '"' +
          (info.affordable ? '' : ' disabled') + '>' + (info.affordable ? '提升' : '墨露不足') + '</button>';
      return '<div class="upgrade-row"><div class="upgrade-info"><h3>' + info.label + '</h3><p>' + info.desc + '</p>' +
        '<div class="upgrade-pips">' + pips + '</div></div><div class="upgrade-buy">' + btn + '</div></div>';
    }).join('');
    modalCardEl.innerHTML = modalHeader('沈老裱 · 补画研墨', '强化墨身', true) +
      '<div class="stat-strip"><span class="stat-chip">墨露 <b>' + save.inkDew + '</b></span>' +
      '<span class="stat-chip">气血上限 <b>' + stats.maxHp + '</b></span>' +
      '<span class="stat-chip">攻击倍率 <b>' + stats.attackMult.toFixed(2) + '</b></span>' +
      '<span class="stat-chip">破刃窗 <b>' + stats.parryWindow.toFixed(2) + 's</b></span></div>' +
      '<div class="upgrade-list">' + rows + '</div>' +
      '<p class="modal-note" style="margin-top:16px">强化永久生效，战败重归墨庐也不会遗失。破刃窗越长，敌人出手前的金红闪光预警越久，拼刀越从容。</p>';
  }

  function renderCompendiumModal() {
    const sections = (STORY && STORY.masters ? STORY.masters : []).map((master) => {
      const style = CORE.SCHOOL_STYLES[master.school] || { color: '#d9b25f' };
      const boons = CORE.BOONS.filter((b) => b.school === master.school);
      const boonHtml = boons.map((b) => {
        const owned = (save.ownedBoons && save.ownedBoons[b.id]) || 0;
        const equipped = CORE.SLOT_IDS.some((slot) => save.chain.slots[slot] && save.chain.slots[slot].id === b.id);
        return '<div class="codex-boon' + (owned ? ' owned' : '') + '">' +
          (owned ? '<span class="owned-tag">' + (equipped ? '已装配' : '已拥有') + ' ' + owned + ' 级</span>' : '') +
          '<b>' + b.name + '</b>' + b.desc + '</div>';
      }).join('');
      return '<div class="codex-section" style="--school-color:' + style.color + '">' +
        '<div class="codex-master"><span class="cm-school">' + master.school + '</span>' +
        '<span class="cm-name">' + master.title + ' · ' + master.name + ' · ' + master.tone + '</span></div>' +
        '<p class="codex-line">“' + (master.boonLines && master.boonLines[0] ? master.boonLines[0] : '') + '”</p>' +
        '<div class="codex-boons">' + boonHtml + '</div></div>';
    }).join('');
    modalCardEl.innerHTML = modalHeader('阿砚 · 守匣图鉴', '四派宗师与招式链', true) +
      '<p class="modal-note">四派宗师各有所长：破军主重势穿透、飞鸿主借风远击、墨毒主蚀骨拖杀、玄影主残影落雷。清房后三选一，按 Tab 可随时重新装配到三个触发槽。</p>' +
      sections +
      '<div class="codex-section"><div class="codex-master"><span class="cm-school" style="color:#8fd3c7">操作</span>' +
      '<span class="cm-name">水墨试剑须知</span></div>' +
      '<p class="codex-line">WASD / 方向键移动，鼠标控制朝向；左键三段挥斩，右键或 J/K/F 破刃拼刀，空格冲刺（冲刺中左键为冲刺斩）；靠近门或人物按 E 交互，Tab 开关招式链。敌人金红闪光即破刃预警窗（0.35 秒起）。左键不会触发破刃。</p></div>';
  }

  function renderEventModal() {
    const es = eventSession;
    if (!es) return;
    const ev = es.event;
    if (es.stage === 'choice') {
      const choices = ev.choices.map((c, i) =>
        '<button class="event-choice" type="button" data-action="event-choice" data-index="' + i + '">' +
        '<div><span class="ec-label">' + c.label + '</span><span class="ec-hint">' + c.effectHint + '</span></div>' +
        '<span class="ec-key">' + (i + 1) + '</span></button>').join('');
      modalCardEl.innerHTML = modalHeader('奇遇 · 分支抉择', ev.title, false) +
        '<div class="event-prompt">' + ev.prompt + '</div>' +
        '<div class="event-choices">' + choices + '</div>' +
        '<p class="modal-note" style="margin-top:16px">点击或按 1 / 2 选择。选择会写入本局标记，影响首领战前对白与后续战斗。</p>';
    } else {
      const r = es.result;
      modalCardEl.innerHTML = modalHeader('奇遇 · 余波', ev.title, false) +
        '<div class="event-result">' + (r ? r.resultText : '') + '</div>' +
        '<div class="modal-actions"><button class="ink-btn primary" type="button" data-action="event-continue">继续 · 空格</button></div>';
    }
  }

  function renderEndingModal() {
    const stats = CORE.computeMetaStats(save);
    modalCardEl.innerHTML =
      '<div class="ending-wrap"><div class="ending-seal">剑</div>' +
      '<h2 class="ending-title">第一卷 · 残卷试剑</h2>' +
      '<div class="ending-sub">饮墨亭已破，画卷第二重在前</div>' +
      '<div class="ending-stats">' +
      '<span class="stat-chip">墨露余额 <b>' + save.inkDew + '</b></span>' +
      '<span class="stat-chip">通关次数 <b>' + save.clears + '</b></span>' +
      '<span class="stat-chip">累计死亡 <b>' + save.deaths + '</b></span>' +
      '<span class="stat-chip">气血上限 <b>' + stats.maxHp + '</b></span>' +
      '<span class="stat-chip">累计斩敌 <b>' + save.totalKills + '</b></span></div>' +
      '<p class="ending-quote">“刀归你了。要出去报仇……就别死在下一卷里。”</p>' +
      '<p class="ending-quote" style="color:rgba(238,227,206,0.58);font-size:16px">回到墨庐后，沈老裱与阿砚会说起新的旧事。</p>' +
      '<div class="modal-actions" style="justify-content:center"><button class="ink-btn primary" type="button" data-action="ending-return">回到墨庐</button></div>' +
      '<p class="modal-note" style="margin-top:18px;text-align:center">首次通关已记录。再回墨庐，沈老裱与阿砚会说起新的旧事。</p></div>';
  }

  function renderDeathModal() {
    const cause = modal.cause || 'mob';
    const line = modal.line;
    modalCardEl.innerHTML =
      '<div class="ending-wrap"><div class="ending-seal" style="border-color:rgba(150,30,26,.8);background:linear-gradient(145deg,#241012,#09090c);color:#d9b25f">墨</div>' +
      '<h2 class="death-title">墨身溃散</h2>' +
      '<div class="death-cause">' + (DEATH_LABELS[cause] || '墨庐之外') + '</div>' +
      (line ? '<p class="death-line">「' + line.text + '」</p>' : '') +
      '<p class="ending-quote" style="font-size:17px;color:rgba(238,227,206,0.65)">墨迹退回留白处，沈老裱与阿砚正在墨庐等你。</p>' +
      '<div class="modal-actions" style="justify-content:center;margin-top:22px"><button class="ink-btn primary" type="button" data-action="death-return">凝墨重归 · 回到墨庐</button></div></div>';
  }

  function onModalClick(event) {
    const el = event.target.closest('[data-action]');
    if (!el || !modal) return;
    const action = el.getAttribute('data-action');
    if (action === 'close-modal') {
      if (modal.allowClose) closeModal();
      return;
    }
    if (action === 'boon-pick') {
      chooseBoonByIndex(Number(el.getAttribute('data-index')));
      return;
    }
    if (action === 'assign-boon') {
      const slot = el.getAttribute('data-slot');
      const boonId = el.getAttribute('data-boon');
      save = CORE.assignBoonToSlot(save, slot, boonId);
      if (player) player.chain = save.chain;
      persist();
      renderModal();
      updateHud();
      AudioFX.ui();
      return;
    }
    if (action === 'unequip') {
      save = CORE.assignBoonToSlot(save, el.getAttribute('data-slot'), null);
      if (player) player.chain = save.chain;
      persist();
      renderModal();
      updateHud();
      AudioFX.ui();
      return;
    }
    if (action === 'buy-upgrade') {
      buyUpgrade(el.getAttribute('data-type'));
      return;
    }
    if (action === 'event-choice') {
      chooseEventByIndex(Number(el.getAttribute('data-index')));
      return;
    }
    if (action === 'event-continue') {
      continueEvent();
      return;
    }
    if (action === 'ending-return') {
      closeModal();
      enterHub();
      return;
    }
    if (action === 'death-return') {
      closeModal();
      enterHub();
    }
  }

  /* ------------------------------ 赐福 / 奇遇 / 强化交互 ------------------------------ */

  function openBoonModal() {
    if (!run) return;
    const seed = (Number(run.seed) || 1) + (run.roomIndex + 1) * 97 + 13;
    boonChoices = CORE.rollBoonChoices(seed, { story: STORY });
    openModal('boon', { allowClose: false });
  }

  function chooseBoonByIndex(index) {
    if (!modal || modal.type !== 'boon' || !boonChoices) return;
    const choice = boonChoices[index];
    if (!choice) return;
    const res = CORE.pickBoon(save, choice.id);
    save = res.save;
    if (player) player.chain = save.chain;
    if (run) run = CORE.markBoonChoiceTaken(run);
    persist();
    boonChoices = null;
    closeModal();
    AudioFX.boon();
    showToast((res.upgraded ? '赐福升级：' : '装入招式链：') + res.boon.name +
      ' · ' + CORE.SLOT_LABELS[res.slot] + ' ' + res.level + ' 级', 'good');
    updateHud();
  }

  function openEventModal(event) {
    if (!event) return;
    eventSession = { event: event, stage: 'choice', result: null };
    openModal('event', { allowClose: false });
    AudioFX.room();
  }

  function applyEventEffects(result) {
    const eff = result.effects || {};
    if (eff.healPct && player) {
      player.hp = Math.min(player.maxHp, player.hp + Math.round(player.maxHp * eff.healPct));
    }
    if (eff.hpLoss && player) {
      player.hp = Math.max(1, player.hp - eff.hpLoss);
    }
    if (eff.inkDew) save = CORE.addInkDew(save, eff.inkDew);
    persist();
    if (eff.healPct) showToast('气血回复 ' + Math.round(eff.healPct * 100) + '%', 'good');
    if (eff.inkDew) showToast('墨露 +' + eff.inkDew, 'good');
    if (eff.hpLoss) showToast('气血 -' + eff.hpLoss, 'bad');
    if (eff.damageMult) showToast('本局攻击提升', 'good');
    if (eff.critChance) showToast('本局暴击提升', 'good');
  }

  function chooseEventByIndex(index) {
    if (!eventSession || eventSession.stage !== 'choice') return;
    const event = eventSession.event;
    const choice = event.choices[index];
    if (!choice) return;
    const result = CORE.resolveEventChoice(STORY, event.id, choice.id, run || CORE.createRunState());
    if (!result.ok) return;
    run = result.run;
    applyEventEffects(result);
    eventSession.stage = 'result';
    eventSession.result = result;
    if (modal) modal.type = 'eventResult';
    AudioFX.boon();
    renderModal();
    updateHud();
  }

  function continueEvent() {
    eventSession = null;
    closeModal();
  }

  function buyUpgrade(type) {
    const result = CORE.buyUpgrade(save, type);
    if (!result.ok) {
      if (result.reason === 'insufficient') showToast('墨露不足', 'bad');
      else if (result.reason === 'maxed') showToast('此强化已满级', '');
      AudioFX.ui();
      return;
    }
    save = result.save;
    persist();
    const meta = CORE.computeMetaStats(save);
    if (player) {
      const diff = meta.maxHp - player.maxHp;
      player.stats = meta;
      player.maxHp = meta.maxHp;
      if (diff > 0) player.hp = clamp(player.hp + diff, 1, meta.maxHp);
      else player.hp = Math.min(player.hp, meta.maxHp);
    }
    AudioFX.boon();
    showToast('强化成功：' + (CORE.META_UPGRADES[type] ? CORE.META_UPGRADES[type].label : type) + ' ' + result.level + ' 级', 'good');
    renderModal();
    updateHud();
  }

  function openInfoModal(type) {
    if (mode === 'loading' || dialogue || modal) return;
    openModal(type, { allowClose: true });
    AudioFX.ui();
  }

  function toggleChainModal() {
    if (dialogue) return;
    if (modal) {
      if (modal.type === 'chain' && modal.allowClose) closeModal();
      return;
    }
    if (mode === 'loading') return;
    openInfoModal('chain');
  }

  function toggleMute() {
    muted = !muted;
    AudioFX.setMuted(muted);
    try { window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (error) { /* 忽略 */ }
    updateHud();
  }

  /* ------------------------------ 房间流程 ------------------------------ */

  function clearBattleState() {
    enemies = [];
    boss = null;
    projectiles = [];
    slashFx = [];
    ringFx = [];
    boltFx = [];
    cloudFx = [];
    afterimages = [];
    particles = [];
    parryBurstFx = [];
    decals = [];
    damageTexts = [];
    timers = [];
    pendingEvent = null;
    pendingEventAt = 0;
    pendingBossIntro = false;
    pendingBossIntroAt = 0;
    bossEndingAt = 0;
    bossEndingShown = false;
    hitstop = 0;
    shake = 0;
    screenFlash = 0;
    eventSession = null;
    boonChoices = null;
    waveState = { index: 0, waves: [], pendingAt: 0, finishAll: false };
  }

  function enterHub() {
    mode = 'hub';
    dialogue = null;
    dialogueLayerEl.classList.add('hidden');
    modal = null;
    modalCardEl.innerHTML = '';
    modalLayerEl.classList.add('hidden');
    hideParryBubble();
    clearBattleState();
    bannerLayerEl.innerHTML = '';
    toastLayerEl.innerHTML = '';
    roomBannerEl.classList.add('hidden');
    pressed.clear();
    run = null;
    tutorial = null;
    hideTutorialUi();
    player = createPlayer();
    player.chain = save.chain;
    layoutHub();
    player.x = W * 0.4;
    player.y = H * 0.8;
    player.aim = 0;
    clampEntity(player);
    AudioFX.room();
    updateHud();
  }

  function hideTutorialUi() {
    if (tutorialGoalEl) tutorialGoalEl.classList.add('hidden');
    if (btnSkipTutorial) btnSkipTutorial.classList.add('hidden');
  }

  function showTutorialUi() {
    if (!TUTORIAL || !tutorial) {
      hideTutorialUi();
      return;
    }
    const step = TUTORIAL.steps[tutorial.stepIndex] || {};
    if (tutorialGoalEl) {
      tutorialGoalEl.classList.remove('hidden');
      tutorialGoalEl.innerHTML = '<div class="tg-kicker">' + TUTORIAL.room.name + ' · 第 ' +
        (tutorial.stepIndex + 1) + ' / ' + TUTORIAL.steps.length + ' 步</div>' +
        '<div class="tg-goal">' + (step.goal || '') + '</div>';
    }
    if (btnSkipTutorial) {
      btnSkipTutorial.textContent = TUTORIAL.room.skipLabel || '直接出画';
      btnSkipTutorial.classList.toggle('hidden', !save.tutorialSeen);
    }
  }

  function spawnTutorialDummy() {
    const b = bounds;
    spawnEnemy('dummy', b.left + (b.right - b.left) * 0.62, b.top + (b.bottom - b.top) * 0.52);
  }

  function spawnTutorialTutor() {
    const b = bounds;
    const tutor = spawnEnemy('tutor', b.left + (b.right - b.left) * 0.64, b.top + (b.bottom - b.top) * 0.5);
    if (tutor) tutor.nextAttackAt = time + 0.7;
    return tutor;
  }

  function startTutorialHazard() {
    if (!player) return;
    tutorial.hazard = {
      x: player.x,
      y: player.y,
      r: 118,
      endsAt: time + 1.55,
    };
    tutorial.dashed = false;
  }

  function beginTutorialPlay() {
    if (!tutorial || !TUTORIAL) return;
    tutorial.phase = 'play';
    const step = TUTORIAL.steps[tutorial.stepIndex];
    enemies = [];
    tutorial.hazard = null;
    if (!step) return;
    if (step.id === 'step_combo') {
      tutorial.comboHit3 = false;
      spawnTutorialDummy();
    } else if (step.id === 'step_dash') {
      startTutorialHazard();
    } else if (step.id === 'step_parry') {
      spawnTutorialTutor();
    }
    showTutorialUi();
  }

  function startTutorialStep(index) {
    if (!TUTORIAL) return;
    tutorial.stepIndex = index;
    tutorial.phase = 'intro';
    tutorial.hazard = null;
    tutorial.comboHit3 = false;
    tutorial.dashed = false;
    enemies = [];
    showTutorialUi();
    const step = TUTORIAL.steps[index];
    showDialogue([{ speaker: step.speaker, text: step.introLine }], {
      title: TUTORIAL.room.name,
      onDone: beginTutorialPlay,
    });
  }

  function completeTutorialStep() {
    if (!tutorial || !TUTORIAL || tutorial.phase === 'clear') return;
    tutorial.phase = 'clear';
    tutorial.hazard = null;
    enemies = [];
    const step = TUTORIAL.steps[tutorial.stepIndex];
    showDialogue([{ speaker: step.speaker, text: step.clearLine }], {
      title: TUTORIAL.room.name,
      onDone: function () {
        if (!tutorial) return;
        if (tutorial.stepIndex >= TUTORIAL.steps.length - 1) finishTutorial();
        else startTutorialStep(tutorial.stepIndex + 1);
      },
    });
  }

  function failTutorialParry() {
    if (!tutorial || !TUTORIAL) return;
    const step = TUTORIAL.steps[tutorial.stepIndex];
    if (step && step.failHint) showToast(step.failHint, 'bad');
  }

  function finishTutorial() {
    save = CORE.markTutorialSeen(save);
    persist();
    tutorial = null;
    hideTutorialUi();
    enterRoom('bamboo_path');
  }

  function enterTutorial() {
    if (!TUTORIAL) {
      enterRoom('bamboo_path');
      return;
    }
    if (mode === 'hub') AudioFX.room();
    mode = 'battle';
    dialogue = null;
    dialogueLayerEl.classList.add('hidden');
    modal = null;
    modalCardEl.innerHTML = '';
    modalLayerEl.classList.add('hidden');
    hideParryBubble();
    clearBattleState();
    pressed.clear();
    if (!run) run = CORE.createRunState(1);
    run.roomId = TUTORIAL.room.id;
    run.roomIndex = -1;
    run.cleared = false;
    run.doors = [];
    run.boonChoiceTaken = false;
    player = createPlayer();
    player.chain = save.chain;
    player.hp = player.maxHp;
    player.x = bounds.left + (bounds.right - bounds.left) * 0.22;
    player.y = bounds.top + (bounds.bottom - bounds.top) * 0.56;
    player.aim = 0;
    run.playerHp = player.hp;
    tutorial = {
      stepIndex: 0,
      phase: 'intro',
      hazard: null,
      comboHit3: false,
      dashed: false,
    };
    showRoomBanner(TUTORIAL.room);
    startTutorialStep(0);
  }

  function updateTutorial(dt) {
    if (!tutorial || tutorial.phase !== 'play' || !player || player.dead) return;
    const step = TUTORIAL && TUTORIAL.steps[tutorial.stepIndex];
    if (!step) return;
    if (step.id === 'step_dash' && tutorial.hazard) {
      const hazard = tutorial.hazard;
      if (time >= hazard.endsAt) {
        const inside = dist(player.x, player.y, hazard.x, hazard.y) <= hazard.r;
        if (tutorial.dashed && !inside) {
          completeTutorialStep();
        } else {
          if (inside) hurtPlayer(10, { fromHazard: true });
          showToast('红圈落下前按空格冲出去', 'bad');
          startTutorialHazard();
        }
      }
    }
    if (step.id === 'step_parry') {
      const tutor = enemies.find((e) => e.type === 'tutor');
      if (!tutor) {
        spawnTutorialTutor();
        return;
      }
      if (tutor.state === 'chase' && time >= tutor.nextAttackAt) startEnemyTelegraph(tutor);
      if (tutor.state === 'recover' && time >= tutor.stateUntil) {
        tutor.state = 'chase';
        tutor.nextAttackAt = time + 0.55;
      }
    }
  }

  function startNewRun() {
    if (dialogue || modal) return;
    run = CORE.createRunState((Date.now() & 0x7fffffff) + Math.floor(Math.random() * 1000));
    runBossParryShown = false;
    run.playerHp = null;
    enterTutorial();
  }

  function spawnWaveList(list) {
    const b = bounds;
    const bw = b.right - b.left;
    const bh = b.bottom - b.top;
    (list || []).forEach((sp) => spawnEnemy(sp.type, b.left + bw * sp.x, b.top + bh * sp.y));
  }

  function spawnRoomEnemies(roomId, opts) {
    const waves = (ROOM_WAVES[roomId] || []).map((wave) => wave.slice());
    if (opts && opts.doorType === 'elite' && waves.length) {
      waves[waves.length - 1] = waves[waves.length - 1].concat([{ type: 'elite', x: 0.92, y: 0.86 }]);
    }
    waveState = { index: 0, waves: waves, pendingAt: 0, finishAll: false };
    spawnWaveList(waves[0] || ROOM_SPAWNS[roomId] || []);
  }

  function spawnNextWave() {
    if (!waveState.waves.length) return false;
    if (waveState.index >= waveState.waves.length - 1) return false;
    waveState.pendingAt = time + 0.85;
    showBanner('墨潮再起', '第 ' + (waveState.index + 2) + ' / ' + waveState.waves.length + ' 波', 'danger', 900);
    return true;
  }

  function enterRoom(roomId, options) {
    const opts = options || {};
    const room = CORE.getRoomById(STORY, roomId);
    if (!room) return;
    if (mode === 'hub') AudioFX.room();
    mode = 'battle';
    dialogue = null;
    dialogueLayerEl.classList.add('hidden');
    modal = null;
    modalCardEl.innerHTML = '';
    modalLayerEl.classList.add('hidden');
    hideParryBubble();
    clearBattleState();
    pressed.clear();
    tutorial = null;
    hideTutorialUi();
    if (!run) run = CORE.createRunState(1);
    run.roomId = room.id;
    run.roomIndex = CORE.getRoomIndex(STORY, room.id);
    run.cleared = false;
    run.doors = [];
    run.boonChoiceTaken = false;
    player = createPlayer();
    player.chain = save.chain;
    const carry = opts.hp != null ? opts.hp : (run.playerHp != null ? run.playerHp : player.maxHp);
    player.hp = clamp(Math.round(carry), 1, player.maxHp);
    player.x = bounds.left + (bounds.right - bounds.left) * 0.16;
    player.y = bounds.top + (bounds.bottom - bounds.top) * 0.56;
    player.aim = 0;
    run.playerHp = player.hp;
    if (room.id === 'ink_pavilion') {
      spawnBoss();
      pendingBossIntro = true;
      pendingBossIntroAt = time + 0.95;
    } else {
      spawnRoomEnemies(room.id, opts);
      const ev = CORE.getRoomEvent(STORY, room.id);
      if (ev && !(run.eventResolved && run.eventResolved[ev.id])) {
        pendingEvent = ev;
        pendingEventAt = time + 0.85;
      }
    }
    showRoomBanner(room);
  }

  function getNearbyDoor() {
    if (!run || !run.cleared || !run.doors || !run.doors.length) return null;
    const positions = doorPositions();
    for (let i = 0; i < run.doors.length; i += 1) {
      const pos = positions[i];
      if (pos && dist(player.x, player.y, pos.x, pos.y) < 120) return run.doors[i];
    }
    return null;
  }

  function enterDoor(doorObj) {
    if (!run || !doorObj || !doorObj.id) return;
    const idx = run.doors.findIndex((d) => d.id === doorObj.id);
    const pos = doorPositions()[idx];
    if (!pos || dist(player.x, player.y, pos.x, pos.y) > 132) {
      showToast('走近那扇门，再按 E 进入', '');
      return;
    }
    const next = CORE.enterNextRoom(run, STORY, doorObj.id);
    if (!next) return;
    run = next;
    const meta = CORE.computeMetaStats(save);
    let hp = player ? player.hp : meta.maxHp;
    if (run.doorType === 'heal') {
      hp = Math.min(meta.maxHp, hp + Math.round(meta.maxHp * 0.3));
      showToast('门后回春：气血回复 30%', 'good');
    } else if (run.doorType === 'event') {
      save = CORE.addInkDew(save, 8);
      persist();
      showToast('门后墨气：墨露 +8', 'good');
    } else if (run.doorType === 'elite') {
      showToast('门后杀意：精锐守关', 'bad');
    }
    enterRoom(run.roomId, { hp: hp, doorType: run.doorType });
  }

  function getNearbyHubTarget() {
    if (!player || mode !== 'hub') return null;
    let best = null;
    let bestD = 1e9;
    hub.npcs.forEach((npc) => {
      const d = dist(player.x, player.y, npc.x, npc.y);
      if (d < 125 && d < bestD) { bestD = d; best = { kind: 'npc', npc: npc }; }
    });
    const pd = dist(player.x, player.y, hub.portal.x, hub.portal.y);
    if (pd < 150 && pd < bestD) { bestD = pd; best = { kind: 'portal' }; }
    return best;
  }

  function hitHubTarget(mx, my) {
    if (mode !== 'hub') return null;
    for (let i = 0; i < hub.npcs.length; i += 1) {
      const npc = hub.npcs[i];
      if (dist(mx, my, npc.x, npc.y - 8) < 88) return { kind: 'npc', npc: npc };
    }
    if (dist(mx, my, hub.portal.x, hub.portal.y - 36) < 112) return { kind: 'portal' };
    return null;
  }

  function handleHubTarget(target) {
    if (!target) return;
    if (target.kind === 'portal') {
      AudioFX.ensure();
      startNewRun();
      return;
    }
    const npcObj = target.npc;
    const dlg = CORE.getHubDialogue(STORY, npcObj.id, save);
    if (!dlg) return;
    AudioFX.ensure();
    showDialogue(dlg.lines, {
      mode: 'hub',
      npc: dlg.npc,
      title: '墨庐 · ' + dlg.npc.name,
      onDone: () => {
        if (dlg.npc.id === 'shen_mounter') openModal('upgrade', { allowClose: true });
        else openModal('compendium', { allowClose: true });
      },
    });
  }

  function interact() {
    if (mode === 'hub') {
      const target = getNearbyHubTarget();
      if (target) handleHubTarget(target);
      return;
    }
    if (mode === 'battle' && run && run.cleared && run.boonChoiceTaken) {
      const door = getNearbyDoor();
      if (door) enterDoor(door);
    }
  }

  /* ------------------------------ Boss 流程钩子 ------------------------------ */

  function openBossIntro() {
    if (!boss || !STORY || dialogue || modal) return;
    const pre = CORE.getBossPreFightLines(STORY, save, (run && run.flags) || {});
    const lines = pre.lines && pre.lines.length
      ? pre.lines
      : [{ speaker: '饮墨刀客', text: '……拔刀吧。' }];
    save = CORE.recordBossEncountered(save);
    persist();
    boss.state = 'intro';
    showDialogue(lines, {
      mode: 'duel',
      title: '饮墨亭 · 战前交锋',
      onDone: () => {
        if (boss && !boss.defeated) {
          boss.state = 'chase';
          boss.nextAttackAt = time + 0.9;
        }
        showToast('破刃：敌人金红闪光时，右键迎击', '');
      },
    });
  }

  function openBossEnding() {
    const lines = CORE.getBossEndingLines(STORY);
    if (!lines.length) {
      openModal('ending', { allowClose: false });
      return;
    }
    showDialogue(lines, {
      mode: 'duel',
      title: '终章 · 第一卷',
      onDone: () => openModal('ending', { allowClose: false }),
    });
  }

  /* ------------------------------ HUD ------------------------------ */

  function setText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  function renderChainHud() {
    chainHudEl.innerHTML = CORE.SLOT_IDS.map((slot) => {
      const inst = save.chain.slots[slot];
      if (!inst) {
        return '<span class="chain-pill empty"><span class="slot-dot" style="background:#555"></span>' +
          CORE.SLOT_LABELS[slot] + ' · 未装</span>';
      }
      const style = CORE.SCHOOL_STYLES[inst.school] || { color: '#d9b25f' };
      return '<span class="chain-pill"><span class="slot-dot" style="background:' + style.color + ';color:' + style.color + '"></span>' +
        '<b>' + CORE.SLOT_LABELS[slot] + '</b> ' + inst.name + ' ' + inst.level + ' 级</span>';
    }).join('');
  }

  function updateHud() {
    if (!player) return;
    const hpPct = clamp(player.hp / player.maxHp, 0, 1) * 100;
    if (lastHud.hpPct !== hpPct) {
      hpFillEl.style.width = hpPct.toFixed(1) + '%';
      lastHud.hpPct = hpPct;
    }
    setText(hpValueEl, Math.ceil(player.hp) + ' / ' + player.maxHp);
    setText(dewValueEl, '墨露 ' + save.inkDew);

    if (mode === 'hub') {
      setText(roomNameEl, '墨庐');
      setText(roomSubEl, '残画深处，留白之处');
      setText(runInfoEl, '招式链保留 · Tab 可调');
    } else if (mode === 'battle' && tutorial && TUTORIAL) {
      setText(roomNameEl, TUTORIAL.room.name);
      setText(roomSubEl, TUTORIAL.room.subtitle);
      setText(runInfoEl, '试剑 ' + (tutorial.stepIndex + 1) + ' / ' + TUTORIAL.steps.length);
    } else if (mode === 'battle' && STORY && run) {
      const room = CORE.getRoomById(STORY, run.roomId);
      setText(roomNameEl, room ? room.name : '');
      setText(roomSubEl, room ? room.subtitle : '');
      const waveText = waveState.waves.length > 1
        ? ' · 第 ' + (waveState.index + 1) + '/' + waveState.waves.length + ' 波'
        : '';
      setText(runInfoEl, '第 ' + (run.roomIndex + 1) + ' / ' + STORY.rooms.length + ' 间' + waveText);
    }

    const chainSig = JSON.stringify(save.chain.slots);
    if (lastHud.chainSig !== chainSig) {
      renderChainHud();
      lastHud.chainSig = chainSig;
    }

    if (boss && mode === 'battle') {
      bossHudEl.classList.remove('hidden');
      const bp = clamp(boss.hp / boss.maxHp, 0, 1) * 100;
      if (lastHud.bossPct !== bp) {
        bossFillEl.style.width = bp.toFixed(1) + '%';
        lastHud.bossPct = bp;
      }
      if (lastHud.bossName !== boss.name) {
        bossNameEl.textContent = boss.name;
        lastHud.bossName = boss.name;
      }
      setText(bossPhaseEl, boss.phase === 2 ? '第二阶段 · 万墨归宗' : '第一阶段 · 饮墨');
      bossHudEl.classList.toggle('phase2', boss.phase === 2);
    } else {
      bossHudEl.classList.add('hidden');
      lastHud.bossPct = null;
    }

    setText(btnMute, muted ? '音效：关' : '音效：开');

    const hintKey = mode + '|' + ((mode === 'battle' && run && run.cleared && run.boonChoiceTaken) ? 'door' : '');
    if (lastHud.hintKey !== hintKey) {
      lastHud.hintKey = hintKey;
      if (mode === 'hub') {
        controlsHintEl.innerHTML = 'WASD / 方向键 移动 · 靠近人物按 <b>E</b> 交谈 · 走入右侧 <b>入画门</b> 开始闯关 · <b>Tab</b> 招式链';
      } else if (hintKey.endsWith('door')) {
        controlsHintEl.innerHTML = '清房已毕 · 走入亮起的门按 <b>E</b> 进入下一间 · 鼠标朝向 · <b>左键</b> 三段挥斩 · <b>右键 / J</b> 破刃 · <b>空格</b> 冲刺';
      } else {
        controlsHintEl.innerHTML = 'WASD / 方向键 移动 · 鼠标 朝向 · <b>左键</b> 三段挥斩 · <b>右键 / J K F</b> 破刃 · <b>空格</b> 冲刺（冲刺中左键 = 冲刺斩） · <b>Tab</b> 招式链';
      }
    }
  }

  /* ------------------------------ 输入与招式 ------------------------------ */

  function handleLeftDown() {
    if (mode === 'hub') {
      const target = hitHubTarget(mouse.x, mouse.y);
      if (target) handleHubTarget(target);
      return;
    }
    if (mode !== 'battle' || !player || player.dead) return;
    if (run && run.cleared && run.boonChoiceTaken && run.doors && run.doors.length) {
      const positions = doorPositions();
      for (let i = 0; i < run.doors.length; i += 1) {
        const pos = positions[i];
        if (pos && dist(mouse.x, mouse.y, pos.x, pos.y - 20) < 96) {
          enterDoor(run.doors[i]);
          return;
        }
      }
    }
    if (tutorial && TUTORIAL && tutorial.phase === 'play') {
      const step = TUTORIAL.steps[tutorial.stepIndex];
      if (step && step.id === 'step_parry') {
        const telegraphing = enemies.some((e) => e.state === 'telegraph');
        if (telegraphing) failTutorialParry();
      }
    }
    if (time < player.dash.activeUntil) {
      startDashStrike();
      return;
    }
    if (player.attack) {
      if (player.attack.startedAt + player.attack.data.total - time <= 0.18) player.attack.buffered = true;
      return;
    }
    startComboAttack();
  }

  function handleRightDown() {
    if (mode !== 'battle' || !player || player.dead) return;
    if (tryParry('right')) return;
    player.parryAnimUntil = time + 0.3;
    AudioFX.ui();
  }

  function tryParry(kind) {
    if (mode !== 'battle' || !player || player.dead || !run) return false;
    if (!CORE.isParryInput(kind)) return false;
    const targets = enemies.filter((e) => !e.dead && e.state === 'telegraph' && e.telegraph).slice();
    if (boss && !boss.defeated && boss.state === 'telegraph' && boss.telegraph) targets.push(boss);
    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < targets.length; i += 1) {
      const t = targets[i];
      if (!t.telegraph || !CORE.canParry(t.telegraph, time)) continue;
      const ang = Math.atan2(t.y - player.y, t.x - player.x);
      const diff = Math.abs(angleDelta(ang, player.aim));
      if (diff > 1.4) continue;
      const d = dist(player.x, player.y, t.x, t.y);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    if (!best) {
      if (tutorial && TUTORIAL && tutorial.phase === 'play') {
        const step = TUTORIAL.steps[tutorial.stepIndex];
        if (step && step.id === 'step_parry') failTutorialParry();
      }
      return false;
    }
    parrySuccess(best);
    return true;
  }

  function parrySuccess(target) {
    const tg = target.telegraph;
    target.telegraph = null;
    target.state = 'stagger';
    target.staggerUntil = time + CORE.PARRY.stagger;
    target.attackType = null;
    target.flash = 0.12;
    player.counter.nextCounterCrit = true;
    player.counter.parryCount = (player.counter.parryCount || 0) + 1;
    player.counter.lastParryAt = time;
    player.counterReady = true;
    player.counterUntil = time + CORE.PARRY.stagger;
    hitstop = Math.max(hitstop, CORE.PARRY.freeze);
    shake = Math.max(shake, 10);
    screenFlash = Math.max(screenFlash, 0.18);
    screenFlashColor = '#b78cff';
    addRing(target.x, target.y, { color: '#b78cff', from: 18, to: 150, duration: 0.32, lineWidth: 5 });
    addRing(target.x, target.y, { color: '#ffd27a', from: 8, to: 108, duration: 0.26, lineWidth: 3, delay: 0.02 });
    parryBurstFx.push({
      x: target.x,
      y: target.y - 8,
      start: time,
      duration: 0.28,
      seed: Math.random() * 1000,
    });
    trimFx(parryBurstFx, FX_CAP.bursts);
    spawnSparks(target.x, target.y - 10, '#ffd27a', 10);
    spawnSparks(target.x, target.y - 10, '#c9a4ff', 6);
    addInkMist(target.x, target.y, 'rgba(62,32,104,0.7)', 4);
    showBanner('破刃！', '拼刀成功 · 僵直 1.5 秒 · 下次反击必暴击', 'parry', 1150);
    AudioFX.parry();
    if (target === boss && !runBossParryShown) {
      runBossParryShown = true;
      const line = STORY && STORY.boss ? STORY.boss.parryLine : null;
      if (line) showParryBubble(line);
    }
    if (tutorial && TUTORIAL && tutorial.phase === 'play') {
      const step = TUTORIAL.steps[tutorial.stepIndex];
      if (step && step.id === 'step_parry') completeTutorialStep();
    }
  }

  function pickCounterTarget() {
    const targets = enemies.slice();
    if (boss && !boss.defeated) targets.push(boss);
    let best = null;
    let bestD = Infinity;
    targets.forEach((t) => {
      if (t.dead || !(t.staggerUntil > time)) return;
      const d = dist(player.x, player.y, t.x, t.y);
      if (d < bestD) { bestD = d; best = t; }
    });
    return best;
  }

  function startComboAttack() {
    const p = player;
    if (!p || p.dead || mode !== 'battle' || p.attack) return;
    const data = CORE.pressAttack(p.combo, time);
    let source = 'combo';
    let counterTarget = null;
    if (p.counterReady) {
      p.counterReady = false;
      p.counterUntil = 0;
      source = 'counter';
      counterTarget = pickCounterTarget();
      if (counterTarget) {
        p.aim = Math.atan2(counterTarget.y - p.y, counterTarget.x - p.x);
      }
    } else {
      p.aim = Math.atan2(mouse.y - p.y, mouse.x - p.x);
    }
    if (source === 'counter') {
      triggerSlotEffect('parryCounter', {
        x: p.x, y: p.y, dir: p.aim, data: data, target: counterTarget,
      });
    }
    const attack = {
      source: source,
      data: data,
      startedAt: time,
      dir: p.aim,
      hitSet: new Set(),
      effectDone: false,
      buffered: false,
      counter: source === 'counter',
      x: p.x,
      y: p.y,
    };
    p.attack = attack;
    spawnPlayerSlash(attack);
    AudioFX.slash();
  }

  function startDashStrike() {
    const p = player;
    if (!p || p.dead || p.attack || mode !== 'battle') return;
    const dir = p.dash.direction
      ? Math.atan2(p.dash.direction.y, p.dash.direction.x)
      : p.aim;
    const data = Object.assign({}, CORE.DASH_STRIKE, {
      startedAt: time,
      arcStart: -0.34,
      arcEnd: 0.34,
      brushSeed: 700 + (p.combo.attacks || 0) * 13,
      inkColor: '#08090c',
      accentColor: '#e04a35',
      edgeColor: '#b78cff',
      thickness: 34,
    });
    const attack = {
      source: 'dashStrike',
      data: data,
      startedAt: time,
      dir: dir,
      hitSet: new Set(),
      effectDone: false,
      buffered: false,
      counter: false,
      x: p.x,
      y: p.y,
    };
    const slot = CORE.resolveSlot(save.chain, 'dash');
    if (slot.active) {
      if (slot.kind === 'shatterDash') {
        attack.data.lunge += slot.effect.length || 0;
        attack.data.knockback += slot.effect.knockback || 0;
      }
      triggerSlotEffect('dash', attack);
    }
    p.attack = attack;
    p.aim = dir;
    p.dash.activeUntil = time;
    p.invulnUntil = Math.max(p.invulnUntil, time + 0.17);
    spawnPlayerSlash(attack);
    AudioFX.slash();
  }

  function spawnPlayerSlash(attack) {
    const p = player;
    const d = attack.data;
    addSlashFx({
      type: attack.source === 'dashStrike' ? 'thrust' : 'slash',
      start: time + d.windup,
      duration: Math.max(0.42, d.total * 1.2),
      x: p.x,
      y: p.y,
      dir: attack.dir,
      arcStart: d.arcStart == null ? -0.6 : d.arcStart,
      arcEnd: d.arcEnd == null ? 0.6 : d.arcEnd,
      radius: d.radius,
      thickness: d.thickness || 40,
      inkColor: d.inkColor,
      accentColor: d.accentColor,
      edgeColor: d.edgeColor,
      brushSeed: d.brushSeed == null ? Math.random() * 1000 : d.brushSeed,
      counter: attack.counter,
      follow: true,
    });
  }

  function performAttackHits(attack) {
    const p = player;
    if (!p) return;
    const d = attack.data;
    const targets = enemies.slice();
    if (boss && !boss.defeated && boss.state !== 'intro') targets.push(boss);
    const arcHalf = (d.arcDeg * Math.PI / 180) / 2 + (attack.source === 'dashStrike' ? 0.42 : 0.1);
    for (let i = 0; i < targets.length; i += 1) {
      const t = targets[i];
      if (t.dead || attack.hitSet.has(t.id)) continue;
      const dx = t.x - p.x;
      const dy = t.y - p.y;
      const distance = Math.hypot(dx, dy);
      if (distance > d.radius + t.radius) continue;
      const ang = Math.atan2(dy, dx);
      if (Math.abs(angleDelta(ang, attack.dir)) > arcHalf) continue;
      attack.hitSet.add(t.id);
      hitTarget(t, attack);
    }
  }

  function hitTarget(target, attack) {
    const d = attack.data;
    let base = d.damage * (run ? run.modifiers.damageMult : 1) * player.stats.attackMult;
    let crit = false;
    let guaranteed = false;
    if (attack.counter && target.staggerUntil > time) {
      const res = CORE.resolveCounterAttack(player.counter, target, time, base, {
        critChance: run ? run.modifiers.critChance : 0.05,
        rng: Math.random,
      });
      if (res.counter) {
        base = res.damage;
        crit = res.isCrit;
        guaranteed = res.guaranteed;
      }
    } else if (Math.random() < (run ? run.modifiers.critChance : 0.05)) {
      base *= CORE.PARRY.critMultiplier;
      crit = true;
    }
    applyDamage(target, base, {
      crit: crit,
      dir: attack.dir,
      knockback: d.knockback,
      freeze: d.freeze,
      source: attack.source,
      blood: true,
    });
    spawnSparks(target.x, target.y - 20, crit ? '#ffd86f' : '#ffb36b', crit ? 10 : 5);
    if (guaranteed) {
      screenFlash = Math.max(screenFlash, 0.12);
      screenFlashColor = '#ffd27a';
    }
  }

  function startDashAction() {
    if (mode !== 'hub' && mode !== 'battle') return;
    const p = player;
    if (!p || p.dead || p.attack) return;
    if (time < p.dash.readyAt) return;
    let ix = 0;
    let iy = 0;
    if (pressed.has('a') || pressed.has('arrowleft')) ix -= 1;
    if (pressed.has('d') || pressed.has('arrowright')) ix += 1;
    if (pressed.has('w') || pressed.has('arrowup')) iy -= 1;
    if (pressed.has('s') || pressed.has('arrowdown')) iy += 1;
    let dir = { x: Math.cos(p.aim), y: Math.sin(p.aim) };
    if (ix !== 0 || iy !== 0) {
      const len = Math.hypot(ix, iy);
      dir = { x: ix / len, y: iy / len };
    }
    const res = CORE.startDash(p.dash, time, dir);
    if (!res) return;
    if (tutorial && tutorial.phase === 'play') tutorial.dashed = true;
    p.invulnUntil = Math.max(p.invulnUntil, res.invulnerableUntil);
    p.lastDashFx = -1;
    AudioFX.dash();
    addRing(p.x, p.y, { color: '#8fd3c7', from: 10, to: 64, duration: 0.28, lineWidth: 3 });
    for (let i = 0; i < 6; i += 1) {
      spawnParticle({
        x: p.x,
        y: p.y + 20,
        vx: -dir.x * rand(40, 150) + rand(-40, 40),
        vy: -dir.y * rand(40, 150) + rand(-40, 40),
        gravity: 80,
        drag: 2,
        life: rand(0.2, 0.45),
        size: rand(4, 10),
        color: 'rgba(20,22,30,0.8)',
        type: 'mist',
      });
    }
  }

  /* ------------------------------ 宗师赐福战斗效果 ------------------------------ */

  function findEffectTarget(preferStaggered) {
    if (!player) return null;
    const targets = enemies.slice();
    if (boss && !boss.defeated) targets.push(boss);
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < targets.length; i += 1) {
      const t = targets[i];
      if (t.dead) continue;
      if (preferStaggered && !(t.staggerUntil > time)) continue;
      const d = dist(player.x, player.y, t.x, t.y);
      if (d < bestD) { bestD = d; best = t; }
    }
    return best;
  }

  function slotDamage(base) {
    return base * (run ? run.modifiers.damageMult : 1) * (player ? player.stats.attackMult : 1);
  }

  function triggerSlotEffect(slotId, attack) {
    if (!player || !run || !save.chain) return;
    const slot = CORE.resolveSlot(save.chain, slotId, { staggered: true });
    if (!slot.active) return;
    const eff = slot.effect;
    const kind = eff.kind;
    const originX = attack && attack.x != null ? attack.x : player.x;
    const originY = attack && attack.y != null ? attack.y : player.y;
    const dir = attack && typeof attack.dir === 'number' ? attack.dir : player.aim;
    const baseData = attack && attack.data ? attack.data : {};
    const power = slotDamage(eff.damage || 0);
    const baseAttack = baseData.damage || 18;
    if (kind === 'giantWave') {
      const dmg = baseAttack * (eff.damageMult || 1) * (run ? run.modifiers.damageMult : 1) * player.stats.attackMult;
      const radius = eff.radius || 230;
      projectiles.push({
        owner: 'player',
        kind: 'giantWave',
        x: originX + Math.cos(dir) * 36,
        y: originY + Math.sin(dir) * 36,
        vx: Math.cos(dir) * (eff.speed || 620),
        vy: Math.sin(dir) * (eff.speed || 620),
        dir: dir,
        radius: radius,
        width: eff.width || 84,
        visualRadius: radius * 0.52,
        damage: dmg,
        life: 0.72,
        age: 0,
        hitSet: new Set(),
        pierce: eff.pierce !== false,
        color: '#fff0cd',
        accent: '#ffe08a',
        edge: '#b78cff',
        hitRadius: radius * 0.72,
      });
      addRing(originX, originY, { color: '#ffd27a', from: 16, to: 92, duration: 0.3, lineWidth: 4 });
      AudioFX.slash();
    } else if (kind === 'windBlades') {
      const count = eff.count || 3;
      for (let i = 0; i < count; i += 1) {
        const ang = dir + (i - (count - 1) / 2) * 0.2;
        projectiles.push({
          owner: 'player',
          kind: 'windBlade',
          x: originX + Math.cos(ang) * 30,
          y: originY + Math.sin(ang) * 30,
          vx: Math.cos(ang) * (eff.speed || 720),
          vy: Math.sin(ang) * (eff.speed || 720),
          dir: ang,
          radius: 92,
          width: 30,
          visualRadius: 60,
          damage: slotDamage(eff.damage || 8),
          life: 0.6,
          age: 0,
          hitSet: new Set(),
          pierce: false,
          color: '#e8fbff',
          accent: '#8fd3c7',
          edge: '#ffffff',
          hitRadius: 48,
        });
      }
      AudioFX.slash();
    } else if (kind === 'poisonSplash') {
      const cx = player.x + Math.cos(dir) * 70;
      const cy = player.y + Math.sin(dir) * 70;
      addCloud(cx, cy, { radius: eff.radius || 125, duration: 0.7, color: '#7fb36a' });
      areaDamage(cx, cy, eff.radius || 125, power, { poison: eff.poison || 4, dir: dir, source: 'poison' });
    } else if (kind === 'shadowFollow') {
      const delay = eff.delay || 0.18;
      timers.push({
        at: time + delay,
        fn: () => {
          if (mode !== 'battle' || !player) return;
          const t = findEffectTarget(true) || findEffectTarget(false);
          if (!t) return;
          const ang = Math.atan2(t.y - player.y, t.x - player.x);
          addAfterimage(t.x - Math.cos(ang) * 30, t.y - Math.sin(ang) * 30, ang, 'shadow');
          addSlashFx({
            type: 'slash', start: time, duration: 0.34, x: t.x, y: t.y, dir: ang,
            arcStart: -1.0, arcEnd: 1.0, radius: 120, thickness: 38,
            inkColor: '#0b0a12', accentColor: '#b78cff', edgeColor: '#e6b45a',
            brushSeed: 990 + Math.random() * 100, follow: false,
          });
          areaDamage(t.x, t.y, 118, power, { dir: ang, knockback: 80 });
          AudioFX.slash();
        },
      });
    } else if (kind === 'galeAfterimage') {
      timers.push({
        at: time + 0.26,
        fn: () => {
          const t = findEffectTarget(false);
          if (!t) return;
          const ang = Math.atan2(t.y - originY, t.x - originX);
          addSlashFx({
            type: 'slash', start: time, duration: 0.3, x: originX, y: originY, dir: ang,
            arcStart: -0.8, arcEnd: 0.8, radius: eff.radius || 120, thickness: 26,
            inkColor: '#dff8f7', accentColor: '#8fd3c7', edgeColor: '#ffffff',
            brushSeed: 720, follow: false,
          });
          areaDamage(originX + Math.cos(ang) * 70, originY + Math.sin(ang) * 70, eff.radius || 120, power, { dir: ang, knockback: 50 });
        },
      });
    } else if (kind === 'poisonEcho') {
      const delay = eff.delay || 0.4;
      addCloud(originX, originY, { kind: 'poisonSeed', radius: 46, duration: delay, color: '#7fb36a' });
      timers.push({
        at: time + delay,
        fn: () => {
          addCloud(originX, originY, { radius: eff.radius || 115, duration: 0.7, color: '#7fb36a' });
          addRing(originX, originY, { color: '#8fbf6a', from: 20, to: eff.radius || 115, duration: 0.45, lineWidth: 5 });
          areaDamage(originX, originY, eff.radius || 115, power, { poison: 5, dir: 0, knockback: 60 });
          AudioFX.thunder();
        },
      });
    } else if (kind === 'shadowDouble') {
      timers.push({
        at: time + 0.16,
        fn: () => {
          const t = findEffectTarget(true) || findEffectTarget(false);
          if (!t) return;
          const ang = Math.atan2(t.y - player.y, t.x - player.x);
          addAfterimage(player.x, player.y, ang, 'shadow');
          addSlashFx({
            type: 'slash', start: time, duration: 0.3, x: t.x, y: t.y, dir: ang,
            arcStart: -0.7, arcEnd: 0.7, radius: 100, thickness: 30,
            inkColor: '#0b0a12', accentColor: '#b78cff', edgeColor: '#b78cff',
            brushSeed: 811 + Math.random() * 100, follow: false,
          });
          areaDamage(t.x, t.y, 105, power, { dir: ang });
        },
      });
    } else if (kind === 'quakeBurst') {
      const t = findEffectTarget(true) || findEffectTarget(false);
      const cx = t ? t.x : player.x;
      const cy = t ? t.y : player.y;
      addRing(cx, cy, { color: '#ffd27a', from: 20, to: eff.radius || 150, duration: 0.55, lineWidth: 8 });
      addRing(cx, cy, { color: '#e04a35', from: 10, to: (eff.radius || 150) * 0.75, duration: 0.42, lineWidth: 4, delay: 0.04 });
      areaDamage(cx, cy, eff.radius || 150, power, { knockback: 240, dir: 0 });
      shake = Math.max(shake, 12);
      AudioFX.drum();
    } else if (kind === 'windBurst') {
      const t = findEffectTarget(true) || findEffectTarget(false);
      const cx = t ? t.x : player.x;
      const cy = t ? t.y : player.y;
      addRing(cx, cy, { color: '#bfe3e8', from: 20, to: eff.radius || 150, duration: 0.5, lineWidth: 5 });
      addSlashFx({
        type: 'slash', start: time, duration: 0.32, x: cx, y: cy, dir: 0,
        arcStart: -2.2, arcEnd: 2.2, radius: (eff.radius || 150) * 0.6, thickness: 26,
        inkColor: '#dff8f7', accentColor: '#8fd3c7', edgeColor: '#ffffff',
        brushSeed: 612, follow: false,
      });
      areaDamage(cx, cy, eff.radius || 150, power, { knockback: 100, dir: 0 });
      AudioFX.slash();
    } else if (kind === 'poisonNova') {
      const t = findEffectTarget(true) || findEffectTarget(false);
      const cx = t ? t.x : player.x;
      const cy = t ? t.y : player.y;
      addCloud(cx, cy, { radius: eff.radius || 165, duration: 0.8, color: '#7fb36a' });
      addRing(cx, cy, { color: '#8fbf6a', from: 20, to: eff.radius || 165, duration: 0.55, lineWidth: 6 });
      areaDamage(cx, cy, eff.radius || 165, power, { poison: eff.poison || 6, dir: 0 });
      AudioFX.thunder();
    } else if (kind === 'thunder') {
      const t = findEffectTarget(true) || findEffectTarget(false);
      if (!t) return;
      addBolt(t.x, t.y, { color: '#c9a4ff', color2: '#ffd27a', duration: 0.4 });
      addRing(t.x, t.y, { color: '#b78cff', from: 16, to: eff.radius || 135, duration: 0.55, lineWidth: 7 });
      addRing(t.x, t.y, { color: '#ffd27a', from: 8, to: (eff.radius || 135) * 0.7, duration: 0.4, lineWidth: 3, delay: 0.03 });
      addCloud(t.x, t.y, { radius: (eff.radius || 135) * 0.8, duration: 0.5, color: '#a98cff' });
      areaDamage(t.x, t.y, eff.radius || 135, power, { dir: 0 });
      shake = Math.max(shake, 15);
      screenFlash = Math.max(screenFlash, 0.28);
      screenFlashColor = '#c9a4ff';
      AudioFX.thunder();
    } else if (kind) {
      const t = findEffectTarget(true) || findEffectTarget(false);
      const cx = t ? t.x : player.x;
      const cy = t ? t.y : player.y;
      areaDamage(cx, cy, eff.radius || 110, power || slotDamage(baseAttack), { dir: dir });
    }
  }

  /* ------------------------------ 战斗更新 ------------------------------ */

  function applyKnockback(entity, dt) {
    if (!entity) return;
    if (Math.abs(entity.kx || 0) < 0.5 && Math.abs(entity.ky || 0) < 0.5) {
      entity.kx = 0;
      entity.ky = 0;
      return;
    }
    entity.x += (entity.kx || 0) * dt;
    entity.y += (entity.ky || 0) * dt;
    const decay = Math.exp(-9 * dt);
    entity.kx = (entity.kx || 0) * decay;
    entity.ky = (entity.ky || 0) * decay;
    clampEntity(entity);
  }

  function moveEntity(entity, dx, dy) {
    entity.x += dx;
    entity.y += dy;
    clampEntity(entity);
  }

  function startEnemyTelegraph(enemy) {
    enemy.telegraph = CORE.createTelegraph(time, CORE.computeMetaStats(save).parryWindow);
    enemy.state = 'telegraph';
    enemy.attackType = 'slash';
    enemy.attackDir = Math.atan2(player.y - enemy.y, player.x - enemy.x);
    enemy.aim = enemy.attackDir;
  }

  function executeEnemyAttack(enemy) {
    if (!enemy.telegraph || !player) {
      enemy.telegraph = null;
      enemy.state = 'chase';
      return;
    }
    enemy.telegraph = null;
    enemy.state = 'recover';
    enemy.stateUntil = time + 0.48;
    enemy.nextAttackAt = time + (enemy.type === 'elite' ? 0.62 : 0.74);
    if (tutorial && enemy.type === 'tutor') {
      failTutorialParry();
      enemy.nextAttackAt = time + 0.7;
    }
    if (enemy.type === 'thrower') {
      spawnEnemyWave(enemy.x, enemy.y - 8, enemy.attackDir, 340, enemy.damage, 14, 'inkDart');
      AudioFX.slash();
      return;
    }
    addSlashFx({
      type: 'slash', start: time, duration: 0.24, x: enemy.x, y: enemy.y, dir: enemy.attackDir,
      arcStart: -enemy.attackArc / 2, arcEnd: enemy.attackArc / 2,
      radius: enemy.attackRange, thickness: enemy.type === 'elite' ? 32 : 24,
      inkColor: '#100f16', accentColor: '#e04a35', edgeColor: '#e6b45a',
      brushSeed: enemy.id * 31, follow: false,
    });
    AudioFX.slash();
    if (!player || player.dead) return;
    const d = dist(enemy.x, enemy.y, player.x, player.y);
    const ang = Math.atan2(player.y - enemy.y, player.x - enemy.x);
    if (d <= enemy.attackRange + 26 && Math.abs(angleDelta(ang, enemy.attackDir)) <= enemy.attackArc / 2 + 0.16) {
      hurtPlayer(enemy.damage, { fromEnemy: true });
    }
  }

  function updateEnemies(dt) {
    for (let i = enemies.length - 1; i >= 0; i -= 1) {
      const e = enemies[i];
      if (!e || e.dead) continue;
      e.flash = Math.max(0, e.flash - dt);
      applyKnockback(e, dt);
      if (e.poisonDps > 0 && time < e.poisonUntil) {
        e.poisonAcc = (e.poisonAcc || 0) + dt;
        if (e.poisonAcc >= 0.5) {
          e.poisonAcc -= 0.5;
          applyDamage(e, e.poisonDps * 0.5, { freeze: 0, blood: false, source: 'poison', silentText: false });
          if (e.dead) continue;
        }
      }
      if (e.state === 'stagger') {
        if (time >= e.staggerUntil) {
          e.state = 'chase';
          e.nextAttackAt = time + 0.55;
        }
        continue;
      }
      if (e.state === 'telegraph') {
        if (time >= e.telegraph.endsAt && !debugFreezeEnemies) executeEnemyAttack(e);
        continue;
      }
      if (e.state === 'recover') {
        if (time >= e.stateUntil) {
          e.state = 'chase';
          e.nextAttackAt = time + 0.22;
        }
        continue;
      }
      if (e.type === 'dummy') {
        e.aim = player ? Math.atan2(player.y - e.y, player.x - e.x) : e.aim;
        continue;
      }
      if (debugFreezeEnemies) {
        e.aim = Math.atan2(player.y - e.y, player.x - e.x);
        continue;
      }
      if (!player || player.dead) continue;
      if (tutorial && e.type === 'tutor') {
        e.aim = Math.atan2(player.y - e.y, player.x - e.x);
        continue;
      }
      const dx = player.x - e.x;
      const dy = player.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      e.aim = Math.atan2(dy, dx);
      let sx = 0;
      let sy = 0;
      for (let j = 0; j < enemies.length; j += 1) {
        const o = enemies[j];
        if (!o || o === e || o.dead) continue;
        const ox = e.x - o.x;
        const oy = e.y - o.y;
        const od = Math.hypot(ox, oy);
        if (od > 0 && od < 64) {
          sx += (ox / od) * (64 - od);
          sy += (oy / od) * (64 - od);
        }
      }
      if (e.type === 'thrower') {
        const prefer = e.preferRange || 250;
        if (d < prefer * 0.72) {
          e.x -= (dx / d) * e.speed * dt;
          e.y -= (dy / d) * e.speed * 0.82 * dt;
        } else if (d > prefer * 1.12) {
          e.x += (dx / d) * e.speed * dt + sx * dt * 2;
          e.y += (dy / d) * e.speed * 0.82 * dt + sy * dt * 2;
        }
        if (d <= e.attackRange && time >= e.nextAttackAt) startEnemyTelegraph(e);
      } else if (d > e.attackRange * 0.82) {
        e.x += (dx / d) * e.speed * dt + sx * dt * 2;
        e.y += (dy / d) * e.speed * 0.82 * dt + sy * dt * 2;
      } else if (time >= e.nextAttackAt) {
        startEnemyTelegraph(e);
      }
      clampEntity(e);
    }
  }

  function startBossTelegraph(b, type) {
    b.telegraph = CORE.createTelegraph(time, CORE.computeMetaStats(save).parryWindow);
    b.state = 'telegraph';
    b.attackType = type;
    b.attackDir = Math.atan2(player.y - b.y, player.x - b.x);
    b.aim = b.attackDir;
  }

  function spawnEnemyWave(x, y, dir, speed, damage, radius, kind) {
    if (projectiles.length >= FX_CAP.projectiles) projectiles.shift();
    projectiles.push({
      owner: 'enemy',
      kind: kind || 'inkWave',
      x: x,
      y: y,
      vx: Math.cos(dir) * speed,
      vy: Math.sin(dir) * speed,
      dir: dir,
      radius: radius || 24,
      hitRadius: radius || 24,
      damage: damage,
      life: 5.2,
      age: 0,
      hitSet: new Set(),
      pierce: false,
    });
  }

  function spawnInkSea(b) {
    const count = 16;
    for (let i = 0; i < count; i += 1) {
      const ang = (i / count) * TAU + 0.16;
      const speed = 190 + (i % 3) * 24;
      spawnEnemyWave(b.x, b.y, ang, speed, 14, 24, 'inkWave');
    }
    addRing(b.x, b.y, { color: '#b78cff', from: 20, to: 280, duration: 0.8, lineWidth: 8 });
    addRing(b.x, b.y, { color: '#e04a35', from: 10, to: 220, duration: 0.7, lineWidth: 4, delay: 0.06 });
    shake = Math.max(shake, 16);
    AudioFX.drum();
  }

  function executeBossAttack(b) {
    if (!b.telegraph) {
      b.state = 'chase';
      return;
    }
    const type = b.attackType;
    b.telegraph = null;
    b.aim = b.attackDir;
    if (type === 'slash') {
      b.state = 'recover';
      b.stateUntil = time + 0.55;
      b.nextAttackAt = time + (b.phase === 2 ? 0.52 : 0.76);
      addSlashFx({
        type: 'slash', start: time, duration: 0.3, x: b.x, y: b.y, dir: b.attackDir,
        arcStart: -1.15, arcEnd: 1.15, radius: 190, thickness: 36,
        inkColor: '#0b0710', accentColor: '#e04a35', edgeColor: '#b78cff',
        brushSeed: 420, follow: false,
      });
      AudioFX.slash();
      if (player && !player.dead) {
        const d = dist(b.x, b.y, player.x, player.y);
        const ang = Math.atan2(player.y - b.y, player.x - b.x);
        if (d <= 190 + 30 && Math.abs(angleDelta(ang, b.attackDir)) <= 1.18) {
          hurtPlayer(b.phase === 2 ? 28 : 24, { boss: true });
        }
      }
      if (b.phase === 2) {
        timers.push({
          at: time + 0.24,
          fn: () => {
            if (!boss || boss.defeated || boss.state === 'phase2Warning') return;
            const dir = boss.attackDir;
            addSlashFx({
              type: 'slash', start: time, duration: 0.3, x: boss.x, y: boss.y, dir: dir,
              arcStart: 1.1, arcEnd: -1.1, radius: 190, thickness: 32,
              inkColor: '#0b0710', accentColor: '#e04a35', edgeColor: '#b78cff',
              brushSeed: 521, follow: false,
            });
            AudioFX.slash();
            if (player && !player.dead) {
              const d = dist(boss.x, boss.y, player.x, player.y);
              const ang = Math.atan2(player.y - boss.y, player.x - boss.x);
              if (d <= 190 + 30 && Math.abs(angleDelta(ang, dir)) <= 1.18) {
                hurtPlayer(20, { boss: true });
              }
            }
          },
        });
      }
    } else if (type === 'thrust') {
      b.state = 'thrust';
      b.thrustUntil = time + 0.24;
      b.thrustHit = false;
      b.lastThrustFx = -1;
      addSlashFx({
        type: 'thrust', start: time, duration: 0.34, x: b.x, y: b.y, dir: b.attackDir,
        arcStart: -0.32, arcEnd: 0.32, radius: 300, thickness: 30,
        inkColor: '#0b0710', accentColor: '#e04a35', edgeColor: '#b78cff',
        brushSeed: 611, follow: false,
      });
      AudioFX.dash();
    } else if (type === 'wave') {
      b.state = 'recover';
      b.stateUntil = time + 0.7;
      b.nextAttackAt = time + (b.phase === 2 ? 0.72 : 0.98);
      const count = b.phase === 2 ? 7 : 4;
      const spread = b.phase === 2 ? 0.32 : 0.24;
      for (let i = 0; i < count; i += 1) {
        const ang = b.attackDir + (i - (count - 1) / 2) * spread;
        spawnEnemyWave(b.x + Math.cos(ang) * 55, b.y + Math.sin(ang) * 55, ang, b.phase === 2 ? 390 : 350, b.phase === 2 ? 20 : 17, 24, 'inkWave');
      }
      AudioFX.drum();
    }
  }

  function startBossPhase2() {
    const b = boss;
    if (!b || b.phase2Triggered) return;
    b.phase2Triggered = true;
    b.phase = 2;
    b.state = 'phase2Warning';
    b.telegraph = null;
    b.phase2StartedAt = time;
    b.phase2WarnUntil = time + 1.35;
    b.nextAttackAt = time + 2.0;
    hideParryBubble();
    projectiles = projectiles.filter((pr) => pr.owner === 'player');
    hitstop = Math.max(hitstop, 0.32);
    shake = Math.max(shake, 20);
    screenFlash = Math.max(screenFlash, 0.45);
    screenFlashColor = '#531126';
    addRing(b.x, b.y, { color: '#b78cff', from: 20, to: 280, duration: 1.2, lineWidth: 8 });
    addRing(b.x, b.y, { color: '#e04a35', from: 10, to: 230, duration: 1.1, lineWidth: 4, delay: 0.08 });
    const line = CORE.getBossPhase2Line(STORY);
    showBanner('万墨归宗', line ? line.text : '半血狂墨，全屏墨浪将至', 'danger', 1750);
    AudioFX.drum();
  }

  function defeatBoss() {
    const b = boss;
    if (!b || b.defeated) return;
    b.defeated = true;
    b.hp = 0;
    b.state = 'defeated';
    b.telegraph = null;
    projectiles = [];
    hitstop = Math.max(hitstop, 0.22);
    shake = Math.max(shake, 24);
    screenFlash = Math.max(screenFlash, 0.5);
    screenFlashColor = '#f0d89a';
    addRing(b.x, b.y, { color: '#f0d89a', from: 20, to: 250, duration: 0.7, lineWidth: 8 });
    spawnSparks(b.x, b.y, '#f0d89a', 40);
    spawnSparks(b.x, b.y, '#b78cff', 28);
    addInkMist(b.x, b.y, 'rgba(20,10,30,0.8)', 14);
    showBanner('饮墨亭 · 破', '饮墨刀客 顾青衣 已败', 'clear', 1300);
    AudioFX.drum();
    save = CORE.addInkDew(save, 60);
    save = CORE.recordClear(save);
    persist();
    bossEndingAt = time + 1.15;
    bossEndingShown = false;
  }

  function updateBoss(dt) {
    const b = boss;
    if (!b || b.defeated) return;
    b.flash = Math.max(0, b.flash - dt);
    applyKnockback(b, dt);
    if (b.poisonDps > 0 && time < b.poisonUntil) {
      b.poisonAcc = (b.poisonAcc || 0) + dt;
      if (b.poisonAcc >= 0.5) {
        b.poisonAcc -= 0.5;
        applyDamage(b, b.poisonDps * 0.5, { freeze: 0, blood: false, source: 'poison', silentText: false });
        if (b.defeated) return;
      }
    }
    if (b.state === 'stagger') {
      if (time >= b.staggerUntil) {
        b.state = 'chase';
        b.nextAttackAt = time + 0.5;
      }
      return;
    }
    if (b.state === 'intro') {
      if (player) b.aim = Math.atan2(player.y - b.y, player.x - b.x);
      return;
    }
    if (b.state === 'phase2Warning') {
      if (time >= b.phase2WarnUntil) {
        spawnInkSea(b);
        b.state = 'chase';
        b.speed = 188;
        b.nextAttackAt = time + 0.65;
      }
      return;
    }
    if (b.state === 'telegraph') {
      if (time >= b.telegraph.endsAt) executeBossAttack(b);
      return;
    }
    if (b.state === 'thrust') {
      const dirx = Math.cos(b.attackDir);
      const diry = Math.sin(b.attackDir);
      moveEntity(b, dirx * 900 * dt, diry * 900 * dt * 0.72);
      if (!b.thrustHit && player && !player.dead && dist(b.x, b.y, player.x, player.y) < 62 + player.radius) {
        hurtPlayer(b.phase === 2 ? 32 : 28, { boss: true });
        b.thrustHit = true;
      }
      if (time - (b.lastThrustFx || 0) > 0.04) {
        addAfterimage(b.x, b.y, b.attackDir, 'boss');
        b.lastThrustFx = time;
      }
      if (time >= b.thrustUntil) {
        b.state = 'recover';
        b.stateUntil = time + 0.5;
        b.nextAttackAt = time + (b.phase === 2 ? 0.55 : 0.78);
      }
      return;
    }
    if (b.state === 'recover') {
      if (time >= b.stateUntil) b.state = 'chase';
      return;
    }
    if (mode !== 'battle' || !player || player.dead) return;
    if (debugFreezeEnemies) {
      b.aim = Math.atan2(player.y - b.y, player.x - b.x);
      return;
    }
    const dx = player.x - b.x;
    const dy = player.y - b.y;
    const d = Math.hypot(dx, dy) || 1;
    b.aim = Math.atan2(dy, dx);
    if (d > 148) moveEntity(b, (dx / d) * b.speed * dt, (dy / d) * b.speed * 0.82 * dt);
    if (time >= b.nextAttackAt) {
      let type = 'slash';
      if (d > 320) type = (b.phase === 2 && Math.random() < 0.55) ? 'wave' : 'thrust';
      else if (d > 170) type = Math.random() < 0.5 ? 'wave' : 'thrust';
      else type = Math.random() < 0.72 ? 'slash' : 'wave';
      startBossTelegraph(b, type);
    }
  }

  function updateProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i -= 1) {
      const pr = projectiles[i];
      pr.age += dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      if (pr.owner === 'player') {
        const targets = enemies.slice();
        if (boss && !boss.defeated) targets.push(boss);
        let consumed = false;
        for (let j = 0; j < targets.length; j += 1) {
          const t = targets[j];
          if (t.dead || pr.hitSet.has(t.id)) continue;
          if (dist(pr.x, pr.y, t.x, t.y) <= (pr.hitRadius || pr.radius * 0.7) + t.radius) {
            pr.hitSet.add(t.id);
            applyDamage(t, pr.damage, {
              dir: pr.dir,
              knockback: 110,
              freeze: 0,
              blood: true,
              source: 'projectile',
            });
            spawnSparks(t.x, t.y - 10, pr.accent || '#ffd27a', 6);
            if (!pr.pierce) {
              consumed = true;
              break;
            }
          }
        }
        if (consumed) {
          projectiles.splice(i, 1);
          continue;
        }
      } else if (player && !player.dead && time >= player.invulnUntil) {
        if (dist(pr.x, pr.y, player.x, player.y) <= (pr.hitRadius || pr.radius) + player.radius) {
          hurtPlayer(pr.damage || 14, { fromProjectile: true });
          projectiles.splice(i, 1);
          continue;
        }
      }
      if (pr.age > pr.life || pr.x < -160 || pr.x > W + 160 || pr.y < -160 || pr.y > H + 160) {
        projectiles.splice(i, 1);
      }
    }
  }

  function updateTimers() {
    if (!timers.length) return;
    const due = [];
    for (let i = timers.length - 1; i >= 0; i -= 1) {
      if (time >= timers[i].at) {
        due.push(timers[i].fn);
        timers.splice(i, 1);
      }
    }
    due.reverse();
    due.forEach((fn) => {
      try { fn(); } catch (error) { /* 保护游戏循环 */ }
    });
  }

  function updateFx(dt) {
    for (let i = slashFx.length - 1; i >= 0; i -= 1) {
      const fx = slashFx[i];
      if (time > fx.start + fx.duration) {
        slashFx.splice(i, 1);
      } else if (fx.follow && player) {
        fx.x = player.x;
        fx.y = player.y;
      }
    }
    for (let i = ringFx.length - 1; i >= 0; i -= 1) {
      if (time > ringFx[i].start + ringFx[i].duration) ringFx.splice(i, 1);
    }
    for (let i = boltFx.length - 1; i >= 0; i -= 1) {
      if (time > boltFx[i].start + boltFx[i].duration) boltFx.splice(i, 1);
    }
    for (let i = cloudFx.length - 1; i >= 0; i -= 1) {
      if (time > cloudFx[i].start + cloudFx[i].duration) cloudFx.splice(i, 1);
    }
    for (let i = afterimages.length - 1; i >= 0; i -= 1) {
      if (time > afterimages[i].endAt) afterimages.splice(i, 1);
    }
    for (let i = parryBurstFx.length - 1; i >= 0; i -= 1) {
      if (time > parryBurstFx[i].start + parryBurstFx[i].duration) parryBurstFx.splice(i, 1);
    }
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.vy += (p.gravity || 0) * dt;
      if (p.drag) {
        const d = Math.exp(-p.drag * dt);
        p.vx *= d;
        p.vy *= d;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += (p.spin || 0) * dt;
    }
    for (let i = decals.length - 1; i >= 0; i -= 1) {
      if (time > decals[i].endAt) decals.splice(i, 1);
    }
    for (let i = damageTexts.length - 1; i >= 0; i -= 1) {
      if (time > damageTexts[i].start + damageTexts[i].duration) damageTexts.splice(i, 1);
    }
  }

  function updatePlayer(dt) {
    const p = player;
    if (!p || p.dead) return;
    p.hurtFlash = Math.max(0, p.hurtFlash - dt);
    if (!p.attack) {
      p.aim = Math.atan2(mouse.y - p.y, mouse.x - p.x);
    }
    let ix = 0;
    let iy = 0;
    if (pressed.has('a') || pressed.has('arrowleft')) ix -= 1;
    if (pressed.has('d') || pressed.has('arrowright')) ix += 1;
    if (pressed.has('w') || pressed.has('arrowup')) iy -= 1;
    if (pressed.has('s') || pressed.has('arrowdown')) iy += 1;
    const moving = ix !== 0 || iy !== 0;
    if (time < p.dash.activeUntil) {
      const dir = p.dash.direction || { x: 1, y: 0 };
      moveEntity(p, dir.x * CORE.DASH.speed * dt, dir.y * CORE.DASH.speed * dt * 0.82);
      p.aim = Math.atan2(dir.y, dir.x);
      if (time - p.lastDashFx > 0.028) {
        addAfterimage(p.x, p.y, p.aim, 'dash');
        p.lastDashFx = time;
      }
      p.walkPhase += dt * 20;
    } else {
      let speed = p.speed;
      if (p.attack) speed *= 0.32;
      if (moving) {
        const len = Math.hypot(ix, iy) || 1;
        moveEntity(p, (ix / len) * speed * dt, (iy / len) * speed * 0.82 * dt);
        p.walkPhase += dt * 9 * (p.attack ? 0.4 : 1);
      }
    }
    if (p.attack) {
      const a = p.attack;
      const age = time - a.startedAt;
      const lungeWindow = a.data.windup + a.data.active;
      if (age < lungeWindow) {
        const step = (a.data.lunge || 0) * dt / Math.max(0.001, lungeWindow);
        moveEntity(p, Math.cos(a.dir) * step, Math.sin(a.dir) * step * 0.72);
      }
      const hitFrom = a.data.windup;
      const hitUntil = a.data.windup + a.data.active;
      if (age >= hitFrom && age <= hitUntil) {
        if (!a.effectDone) {
          if ((a.source === 'combo' || a.source === 'counter') && a.data.step === 3) {
            triggerSlotEffect('combo3', a);
          }
          a.effectDone = true;
        }
        performAttackHits(a);
      }
      if (age >= a.data.total) {
        const buffered = a.buffered;
        const source = a.source;
        p.attack = null;
        if (source === 'counter') {
          p.counter.nextCounterCrit = false;
          p.counterReady = false;
        }
        if (buffered) startComboAttack();
      }
    } else if (p.counterReady && time > p.counterUntil) {
      p.counterReady = false;
      p.counter.nextCounterCrit = false;
    }
    clampEntity(p);
  }

  function updateWorld(dt) {
    if (mode === 'hub') {
      updatePlayer(dt);
      updateTimers();
      updateFx(dt);
      return;
    }
    if (mode !== 'battle' || !player) return;
    if (pendingEventAt && time >= pendingEventAt && !player.dead) {
      const ev = pendingEvent;
      pendingEventAt = 0;
      pendingEvent = null;
      if (ev) {
        openEventModal(ev);
        return;
      }
    }
    if (pendingBossIntro && time >= pendingBossIntroAt) {
      pendingBossIntro = false;
      openBossIntro();
      return;
    }
    updatePlayer(dt);
    if (player.dead) return;
    if (waveState.pendingAt && time >= waveState.pendingAt) {
      waveState.pendingAt = 0;
      waveState.index += 1;
      spawnWaveList(waveState.waves[waveState.index] || []);
    }
    updateEnemies(dt);
    if (player.dead) return;
    updateBoss(dt);
    if (player.dead) return;
    updateProjectiles(dt);
    if (player.dead) return;
    updateTutorial(dt);
    if (player.dead) return;
    updateTimers();
    if (player.dead) return;
    updateFx(dt);
    if (boss && boss.defeated && !bossEndingShown && time >= bossEndingAt) {
      bossEndingShown = true;
      openBossEnding();
      return;
    }
    checkRoomClear();
  }

  function checkRoomClear() {
    if (!run || run.cleared || mode !== 'battle' || !player || player.dead) return;
    if (run.roomId === 'ink_pavilion') return;
    if (tutorial) return;
    if (waveState.pendingAt) return;
    if (enemies.length === 0) {
      if (!waveState.finishAll && spawnNextWave()) return;
      handleRoomClear();
    }
  }

  function handleRoomClear() {
    if (!run || run.cleared) return;
    run = CORE.completeRoom(run, STORY);
    run.cleared = true;
    run.playerHp = player ? player.hp : run.playerHp;
    save = CORE.addInkDew(save, 10);
    persist();
    if (player) player.hp = Math.min(player.maxHp, player.hp + Math.round(player.maxHp * 0.12));
    showBanner('清房', '墨露 +10 · 宗师残意浮现', 'clear', 1050);
    AudioFX.boon();
    if (!run.boonChoiceTaken) openBoonModal();
  }

  /* ------------------------------ 键盘 ------------------------------ */

  function onKeyDown(event) {
    const k = event.key;
    const lower = k.length === 1 ? k.toLowerCase() : k.toLowerCase();
    if (k === 'Tab' || k === ' ' || k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight') {
      event.preventDefault();
    }
    if (event.repeat) return;
    if (typeof AudioFX.ensure === 'function') AudioFX.ensure();
    if (dialogue) {
      if (k === ' ' || k === 'Enter') {
        event.preventDefault();
        advanceDialogue();
      } else if (k === 'Escape') {
        event.preventDefault();
        skipDialogue();
      }
      return;
    }
    if (modal) {
      if (k === 'Tab' && modal.type === 'chain') {
        event.preventDefault();
        if (modal.allowClose) closeModal();
      } else if (k === 'Escape' && modal.allowClose) {
        event.preventDefault();
        closeModal();
      } else if (modal.type === 'boon' && (k === '1' || k === '2' || k === '3')) {
        event.preventDefault();
        chooseBoonByIndex(Number(k) - 1);
      } else if (modal.type === 'event' && (k === '1' || k === '2')) {
        event.preventDefault();
        chooseEventByIndex(Number(k) - 1);
      } else if (modal.type === 'eventResult' && (k === ' ' || k === 'Enter')) {
        event.preventDefault();
        continueEvent();
      }
      return;
    }
    if (mode === 'loading') return;
    if (k === 'Tab') {
      event.preventDefault();
      toggleChainModal();
      return;
    }
    if (k === ' ') {
      event.preventDefault();
      startDashAction();
      return;
    }
    if (lower === 'j' || lower === 'k' || lower === 'f') {
      handleRightDown();
      return;
    }
    if (lower === 'e') {
      interact();
      return;
    }
    if (lower === 'm') {
      toggleMute();
      return;
    }
    pressed.add(lower);
  }

  function onKeyUp(event) {
    pressed.delete(event.key.toLowerCase());
  }

  /* ------------------------------ 绘制基础 ------------------------------ */

  function colorAlpha(color, alpha) {
    if (typeof color === 'string' && color.charAt(0) === '#') return hexToRgba(color, alpha);
    return color;
  }

  function drawGroundShadow(x, y, rx, ry, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawBar(x, y, w, h, ratio, fill, border, bg) {
    ctx.save();
    ctx.fillStyle = bg;
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = fill;
    const fw = w * clamp(ratio, 0, 1);
    if (fw > 0) ctx.fillRect(x, y, fw, h);
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1);
    ctx.restore();
  }

  function drawPrompt(x, y, label) {
    ctx.save();
    ctx.font = '600 15px ' + FONT_UI;
    const textW = ctx.measureText(label).width;
    const w = textW + 66;
    const h = 36;
    roundRect(x - w / 2, y - h / 2, w, h, 7);
    ctx.fillStyle = 'rgba(6, 8, 12, 0.9)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(217, 178, 95, 0.65)';
    ctx.lineWidth = 1;
    ctx.stroke();
    roundRect(x - w / 2 + 8, y - 11, 22, 22, 4);
    ctx.fillStyle = 'rgba(217, 178, 95, 0.92)';
    ctx.fill();
    ctx.fillStyle = '#1a1308';
    ctx.font = '700 14px ' + FONT_UI;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('E', x - w / 2 + 19, y + 1);
    ctx.fillStyle = '#f1e6d1';
    ctx.font = '600 15px ' + FONT_UI;
    ctx.textAlign = 'left';
    ctx.fillText(label, x - w / 2 + 39, y + 1);
    ctx.restore();
  }

  function strokePolyline(points) {
    ctx.beginPath();
    points.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p[0], p[1]);
      else ctx.lineTo(p[0], p[1]);
    });
    ctx.stroke();
  }

  function fillPoly(points) {
    ctx.beginPath();
    points.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p[0], p[1]);
      else ctx.lineTo(p[0], p[1]);
    });
    ctx.closePath();
    ctx.fill();
  }

  function drawInkStroke(points, color, width, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    strokePolyline(points);
    ctx.restore();
  }

  function drawKatana(handX, handY, angle, length, opts) {
    const o = opts || {};
    ctx.save();
    ctx.translate(handX, handY);
    ctx.rotate(angle);
    if (o.glow) {
      ctx.save();
      ctx.globalAlpha = 0.38;
      ctx.strokeStyle = o.glow;
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(2, 0);
      ctx.lineTo(length, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = o.handle || '#1a120e';
    ctx.fillRect(-18, -2.4, 18, 4.8);
    ctx.strokeStyle = 'rgba(217, 178, 95, 0.55)';
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 5; i += 1) {
      ctx.beginPath();
      ctx.moveTo(-16 + i * 3.1, -2.2);
      ctx.lineTo(-14.4 + i * 3.1, 2.2);
      ctx.stroke();
    }
    ctx.fillStyle = o.guard || '#d9b25f';
    ctx.beginPath();
    ctx.ellipse(0.4, 0, 2.6, 6.4, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40, 28, 12, 0.7)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(2.2, -2.5);
    ctx.lineTo(length * 0.9, -1.35);
    ctx.lineTo(length, 0.15);
    ctx.lineTo(length * 0.88, 1.7);
    ctx.lineTo(2.2, 2.35);
    ctx.closePath();
    ctx.fillStyle = o.blade || '#d9d3c4';
    ctx.fill();
    ctx.strokeStyle = o.edge || 'rgba(255, 246, 226, 0.92)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(3.2, -1.7);
    ctx.lineTo(length * 0.93, -0.55);
    ctx.stroke();
    ctx.restore();
  }

  function drawCurvedDao(handX, handY, angle, length, opts) {
    const o = opts || {};
    ctx.save();
    ctx.translate(handX, handY);
    ctx.rotate(angle);
    if (o.glow) {
      ctx.save();
      ctx.globalAlpha = 0.34;
      ctx.strokeStyle = o.glow;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(4, -2);
      ctx.quadraticCurveTo(length * 0.45, -16, length, -4);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = o.handle || '#2a1814';
    ctx.fillRect(-20, -3, 20, 6);
    ctx.fillStyle = o.guard || '#8a1d18';
    ctx.beginPath();
    ctx.ellipse(0.6, 0, 3.2, 7.2, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(2.2, -1.4);
    ctx.quadraticCurveTo(length * 0.32, -20, length * 0.68, -16.5);
    ctx.quadraticCurveTo(length * 0.9, -13.5, length * 1.04, -5.2);
    ctx.lineTo(length * 0.98, -1.6);
    ctx.quadraticCurveTo(length * 0.74, -8.2, length * 0.4, -3.2);
    ctx.quadraticCurveTo(length * 0.18, 0.6, 2.4, 1.8);
    ctx.closePath();
    ctx.fillStyle = o.blade || '#cfc6b4';
    ctx.fill();
    ctx.strokeStyle = 'rgba(16, 12, 12, 0.82)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(28, 22, 20, 0.5)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(4, -0.4);
    ctx.quadraticCurveTo(length * 0.4, -14.5, length * 0.9, -6.4);
    ctx.stroke();
    ctx.strokeStyle = o.edge || 'rgba(255, 244, 220, 0.95)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(5, -1.1);
    ctx.quadraticCurveTo(length * 0.38, -18.2, length * 1.0, -4.4);
    ctx.stroke();
    ctx.fillStyle = 'rgba(8, 8, 10, 0.94)';
    const drips = o.drips == null ? 5 : o.drips;
    for (let i = 0; i < drips; i += 1) {
      const t = 0.3 + i * 0.095;
      const dx = length * t;
      const dy = -2.4 - Math.sin(t * Math.PI) * 5.5;
      const drop = 10 + (i % 3) * 5 + Math.sin(time * 3 + i) * 1.6;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.quadraticCurveTo(dx + 0.9, dy + drop * 0.5, dx - 0.3, dy + drop);
      ctx.lineWidth = 1.35;
      ctx.strokeStyle = 'rgba(8, 8, 10, 0.95)';
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(dx - 0.3, dy + drop + 1.6, 1.45, 2.3, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBambooHat(hurt, sway) {
    const ink = hurt ? '#ffffff' : '#101116';
    const brim = hurt ? '#f4f0e6' : '#1a1b22';
    ctx.save();
    ctx.translate(sway || 0, 18);
    ctx.fillStyle = brim;
    ctx.beginPath();
    ctx.moveTo(-40, -30);
    ctx.lineTo(-18, -22);
    ctx.lineTo(0, -21);
    ctx.lineTo(18, -22);
    ctx.lineTo(41, -31);
    ctx.lineTo(22, -44);
    ctx.lineTo(0, -47);
    ctx.lineTo(-22, -44);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = hurt ? '#ffffff' : 'rgba(232, 223, 200, 0.62)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(-27, -34);
    ctx.lineTo(-3.5, -66);
    ctx.lineTo(3.5, -65);
    ctx.lineTo(28, -34);
    ctx.lineTo(0, -41);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = hurt ? '#ffffff' : 'rgba(214, 202, 176, 0.46)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(-17, -39);
    ctx.lineTo(-2, -60);
    ctx.moveTo(0, -41);
    ctx.lineTo(2, -62);
    ctx.moveTo(17, -39);
    ctx.lineTo(3, -60);
    ctx.stroke();
    ctx.fillStyle = hurt ? '#ffffff' : '#090a0d';
    ctx.beginPath();
    ctx.moveTo(-2.6, -64);
    ctx.lineTo(0, -74);
    ctx.lineTo(2.8, -64);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  /* ------------------------------ 场景背景 ------------------------------ */

  function sceneCacheKey() {
    return W + 'x' + H + 'x' + DPR + '|' + (IMG.arena.naturalWidth || 0);
  }

  function makeSceneLayer() {
    const layer = document.createElement('canvas');
    layer.width = Math.max(1, Math.round(W * DPR));
    layer.height = Math.max(1, Math.round(H * DPR));
    const layerCtx = layer.getContext('2d');
    layerCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
    return { canvas: layer, ctx: layerCtx };
  }

  function withDrawContext(nextCtx, fn) {
    const prev = ctx;
    ctx = nextCtx;
    try { fn(); } finally { ctx = prev; }
  }

  function ensureSceneCache() {
    const key = sceneCacheKey();
    if (sceneCache.key !== key) sceneCache = { key: key, battle: {}, hub: null };
  }

  function paintBattleStatic(roomId) {
    ctx.fillStyle = '#05060a';
    ctx.fillRect(0, 0, W, H);
    drawCover(IMG.arena, 0, 0, W, H, 1);
    ctx.fillStyle = 'rgba(4, 5, 8, 0.28)';
    ctx.fillRect(0, 0, W, H * 0.22);
    ctx.fillStyle = 'rgba(4, 5, 8, 0.42)';
    ctx.fillRect(0, H * 0.78, W, H * 0.22);
    if (roomId === 'bamboo_path' || roomId === 'tutorial_courtyard') {
      ctx.fillStyle = 'rgba(66, 128, 78, 0.10)';
      ctx.beginPath();
      ctx.arc(W * 0.82, H * 0.3, W * 0.28, 0, TAU);
      ctx.fill();
    } else if (roomId === 'broken_bridge') {
      ctx.fillStyle = 'rgba(40, 64, 92, 0.16)';
      ctx.fillRect(0, 0, W, H);
    } else if (roomId === 'stele_graveyard') {
      ctx.fillStyle = 'rgba(160, 180, 168, 0.08)';
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      for (let i = 0; i < 3; i += 1) {
        const sx = W * (0.18 + i * 0.27) + Math.sin(i * 2.1) * 30;
        const sy = H * 0.34 + i * H * 0.035;
        const sw = 42 + i * 10;
        const sh = 150 + i * 20;
        ctx.globalAlpha = 0.34;
        ctx.fillStyle = '#10161a';
        ctx.beginPath();
        ctx.moveTo(sx - sw / 2, sy + sh);
        ctx.lineTo(sx - sw / 2, sy + 22);
        ctx.lineTo(sx - sw * 0.12, sy);
        ctx.lineTo(sx + sw * 0.26, sy + 12);
        ctx.lineTo(sx + sw / 2, sy + 34);
        ctx.lineTo(sx + sw / 2, sy + sh);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(170, 150, 110, 0.4)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = 'rgba(217, 190, 140, 0.28)';
        ctx.font = '700 28px ' + FONT_INK;
        ctx.textAlign = 'center';
        ctx.fillText(i === 1 ? '江' : (i === 0 ? '剑' : '墨'), sx, sy + 74);
      }
      ctx.restore();
    } else if (roomId === 'ink_pavilion') {
      ctx.fillStyle = 'rgba(120, 28, 48, 0.16)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(255, 170, 140, 0.28)';
      ctx.beginPath();
      ctx.arc(W * 0.82, H * 0.22, 54, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(200, 60, 54, 0.16)';
      ctx.beginPath();
      ctx.arc(W * 0.82, H * 0.22, 90, 0, TAU);
      ctx.fill();
    }
    ctx.save();
    ctx.strokeStyle = 'rgba(217, 178, 95, 0.13)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(W * 0.19, bounds.top + 12);
    ctx.lineTo(W * 0.81, bounds.top + 12);
    ctx.lineTo(W * 0.93, H * 0.6);
    ctx.lineTo(W * 0.84, bounds.bottom - 8);
    ctx.lineTo(W * 0.16, bounds.bottom - 8);
    ctx.lineTo(W * 0.07, H * 0.6);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  function getBattleCache(roomId) {
    ensureSceneCache();
    if (!sceneCache.battle[roomId]) {
      const layer = makeSceneLayer();
      withDrawContext(layer.ctx, function () { paintBattleStatic(roomId); });
      sceneCache.battle[roomId] = layer.canvas;
    }
    return sceneCache.battle[roomId];
  }

  function drawBattleBackground() {
    const roomId = run ? run.roomId : 'bamboo_path';
    const cached = getBattleCache(roomId);
    ctx.drawImage(cached, 0, 0, W, H);

    if (roomId === 'bamboo_path' || roomId === 'tutorial_courtyard') {
      ctx.save();
      ctx.fillStyle = '#7aa86a';
      for (let i = 0; i < 12; i += 1) {
        const bx = (hash01(i * 7.1) * W + Math.sin(time * 0.5 + i) * 40);
        const by = ((hash01(i * 3.3) * H * 0.9 + time * (14 + (i % 5) * 7)) % (H * 0.92));
        ctx.globalAlpha = 0.25 + 0.3 * hash01(i + 1);
        ctx.beginPath();
        ctx.ellipse(bx, by, 7.5, 2.4, time * 0.2 + i, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    } else if (roomId === 'broken_bridge') {
      ctx.save();
      ctx.strokeStyle = 'rgba(190, 214, 235, 0.18)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      for (let i = 0; i < 36; i += 1) {
        const x = ((i * 97 + time * 500) % (W + 240)) - 120;
        const y = ((i * 53 + time * 900) % (H + 240)) - 120;
        ctx.moveTo(x, y);
        ctx.lineTo(x - 9, y + 30);
      }
      ctx.stroke();
      ctx.restore();
    } else if (roomId === 'ink_pavilion') {
      ctx.save();
      for (let i = 0; i < 10; i += 1) {
        const px = hash01(i * 5.2) * W;
        const py = ((hash01(i * 2.7) * H + time * (9 + (i % 4) * 5)) % H);
        ctx.globalAlpha = 0.18 + 0.22 * hash01(i + 3);
        ctx.fillStyle = i % 3 === 0 ? '#d8392b' : '#b78cff';
        ctx.beginPath();
        ctx.arc(px, py, 1.4 + hash01(i) * 2.2, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawLantern(x, y, size) {
    ctx.save();
    ctx.strokeStyle = 'rgba(217, 178, 95, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y - 110);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 150, 70, 0.16)';
    ctx.beginPath();
    ctx.arc(x, y, size * 3.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(150, 32, 24, 0.92)';
    ctx.beginPath();
    ctx.ellipse(x, y, size, size * 1.26, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240, 200, 130, 0.72)';
    ctx.lineWidth = 1.5;
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.moveTo(x + i * size * 0.55, y - size * 1.1);
      ctx.lineTo(x + i * size * 0.55, y + size * 1.1);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(217, 178, 95, 0.82)';
    ctx.fillRect(x - size * 0.45, y - size * 1.36, size * 0.9, size * 0.22);
    ctx.fillRect(x - size * 0.45, y + size * 1.14, size * 0.9, size * 0.2);
    ctx.strokeStyle = 'rgba(217, 178, 95, 0.65)';
    ctx.beginPath();
    ctx.moveTo(x, y + size * 1.35);
    ctx.lineTo(x, y + size * 1.85);
    ctx.stroke();
    ctx.restore();
  }

  function paintHubStatic() {
    ctx.fillStyle = '#06070b';
    ctx.fillRect(0, 0, W, H);
    drawCover(IMG.arena, 0, 0, W, H, 0.16);
    ctx.fillStyle = 'rgba(120, 78, 36, 0.14)';
    ctx.beginPath();
    ctx.arc(W * 0.38, H * 0.46, W * 0.34, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = '#e3d7bd';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(W * 0.68, H * 0.43, Math.min(W, H) * 0.22, 0.4, TAU - 0.2);
    ctx.stroke();
    ctx.restore();
    const sx = W * 0.06;
    const sy = H * 0.3;
    const sw = W * 0.17;
    const sh = H * 0.46;
    ctx.save();
    ctx.fillStyle = 'rgba(18, 17, 16, 0.62)';
    ctx.fillRect(sx, sy, sw, sh);
    ctx.strokeStyle = 'rgba(217, 178, 95, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(sx, sy, sw, sh);
    ctx.fillStyle = 'rgba(218, 201, 168, 0.06)';
    ctx.fillRect(sx + 10, sy + 10, sw - 20, sh - 20);
    const fs = Math.min(100, sw * 0.58);
    verticalText('墨庐', sx + sw / 2, sy + sh * 0.3, fs, 'rgba(240, 229, 203, 0.86)', fs * 1.12);
    ctx.fillStyle = 'rgba(150, 28, 22, 0.86)';
    ctx.fillRect(sx + sw / 2 - 22, sy + sh - 64, 44, 44);
    ctx.fillStyle = '#f1dfc2';
    ctx.font = '700 20px ' + FONT_INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('卷', sx + sw / 2, sy + sh - 41);
    ctx.restore();
    drawLantern(W * 0.25, H * 0.34, 22);
    drawLantern(W * 0.65, H * 0.27, 19);
    const fy = H * 0.86;
    ctx.fillStyle = 'rgba(4, 4, 8, 0.55)';
    ctx.fillRect(0, fy - 20, W, H - fy + 20);
    ctx.fillStyle = 'rgba(2, 2, 4, 0.82)';
    ctx.fillRect(0, fy + 18, W, H - fy);
    ctx.strokeStyle = 'rgba(217, 178, 95, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(W * 0.04, fy);
    ctx.lineTo(W * 0.96, fy);
    ctx.stroke();
    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = '#d9b25f';
    ctx.lineWidth = 1;
    for (let i = -4; i <= 4; i += 1) {
      ctx.beginPath();
      ctx.moveTo(W * 0.5 + i * W * 0.09, fy);
      ctx.lineTo(W * 0.5 + i * W * 0.22, H);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHubBackground() {
    ensureSceneCache();
    if (!sceneCache.hub) {
      const layer = makeSceneLayer();
      withDrawContext(layer.ctx, paintHubStatic);
      sceneCache.hub = layer.canvas;
    }
    ctx.drawImage(sceneCache.hub, 0, 0, W, H);
  }

  /* ------------------------------ 角色绘制 ------------------------------ */

  function drawPlayer() {
    const p = player;
    if (!p) return;
    const s = depthScale(p.y) * 1.46;
    const groundY = p.y + 38 * s;
    drawGroundShadow(p.x, groundY, 32 * s, 9.2 * s, 0.55);
    if (p.counterReady && !p.dead) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = 'rgba(255, 210, 120, 0.16)';
      ctx.beginPath();
      ctx.arc(p.x, p.y - 4, 54, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(p.x, p.y + Math.sin(p.walkPhase) * 1.2);
    ctx.scale(s, s);
    const hurt = p.hurtFlash > 0;
    const cloak = hurt ? '#ffffff' : '#101116';
    const cloakDeep = hurt ? '#f4f0e8' : '#07080b';
    const trim = hurt ? '#ffffff' : '#d8d0bc';
    const back = p.aim + Math.PI;
    const sway = Math.sin(time * 3.4 + p.walkPhase) * 3.2;
    const trailX = Math.cos(back);
    const trailY = Math.sin(back);

    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = hurt ? '#ffffff' : '#8f1c18';
    ctx.beginPath();
    ctx.moveTo(trailX * 6, -18);
    ctx.quadraticCurveTo(trailX * 34 + sway, trailY * 10 - 6, trailX * 78 + sway * 1.5, trailY * 18 + 6);
    ctx.quadraticCurveTo(trailX * 58, trailY * 26 + 16, trailX * 22, trailY * 8 + 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = hurt ? '#ffffff' : '#d1322a';
    ctx.beginPath();
    ctx.moveTo(trailX * 4 + 3, -14);
    ctx.quadraticCurveTo(trailX * 40 - sway, trailY * 14, trailX * 88 - sway, trailY * 24 + 12);
    ctx.quadraticCurveTo(trailX * 52, trailY * 32 + 10, trailX * 16, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = cloakDeep;
    ctx.beginPath();
    ctx.moveTo(-18, -20);
    ctx.quadraticCurveTo(trailX * 28 - 30, 2, trailX * 46 - 22 + sway, 34);
    ctx.lineTo(trailX * 18 - 10, 42);
    ctx.quadraticCurveTo(0, 36, 16, 30);
    ctx.quadraticCurveTo(trailX * 10 + 24, 6, 18, -18);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = hurt ? '#ffffff' : 'rgba(214, 204, 180, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    const step = Math.sin(p.walkPhase) * 2.4;
    ctx.fillStyle = cloak;
    fillPoly([[-9, 16], [-13 + step, 34], [-6 + step, 36], [-3, 18]]);
    fillPoly([[8, 16], [12 - step, 34], [5 - step, 36], [3, 18]]);
    ctx.fillStyle = hurt ? '#ffffff' : '#1a1b22';
    fillPoly([[-14, 34], [-6, 34], [-5, 38], [-15, 38]]);
    fillPoly([[5, 34], [13, 34], [14, 38], [4, 38]]);

    ctx.fillStyle = cloak;
    ctx.beginPath();
    ctx.moveTo(-15, -20);
    ctx.lineTo(-20, -4);
    ctx.lineTo(-17, 22);
    ctx.lineTo(-8, 28);
    ctx.lineTo(10, 27);
    ctx.lineTo(18, 20);
    ctx.lineTo(19, -6);
    ctx.lineTo(13, -20);
    ctx.lineTo(4, -16);
    ctx.lineTo(-6, -16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = trim;
    ctx.lineWidth = 1.15;
    ctx.stroke();
    ctx.fillStyle = hurt ? '#ffffff' : '#17181f';
    ctx.beginPath();
    ctx.moveTo(-18, -8);
    ctx.quadraticCurveTo(-26, 6, -20, 20);
    ctx.lineTo(-12, 16);
    ctx.quadraticCurveTo(-16, 4, -12, -8);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(16, -8);
    ctx.quadraticCurveTo(26, 8, 18, 20);
    ctx.lineTo(11, 15);
    ctx.quadraticCurveTo(16, 4, 12, -8);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = hurt ? '#ffffff' : 'rgba(226, 216, 192, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-7, -14);
    ctx.lineTo(1, 4);
    ctx.lineTo(8, -13);
    ctx.stroke();
    ctx.fillStyle = hurt ? '#ffffff' : '#b3261e';
    ctx.fillRect(-15, 11, 30, 3.4);
    ctx.beginPath();
    ctx.moveTo(12, 12);
    ctx.quadraticCurveTo(22, 18 + sway * 0.4, 18, 30);
    ctx.lineTo(14, 28);
    ctx.quadraticCurveTo(16, 18, 10, 14);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = hurt ? '#ffffff' : '#101116';
    ctx.beginPath();
    ctx.moveTo(-11, -18);
    ctx.lineTo(-8, -30);
    ctx.lineTo(8, -30);
    ctx.lineTo(11, -18);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = hurt ? '#ffffff' : '#c4b49a';
    ctx.beginPath();
    ctx.moveTo(-5.5, -22);
    ctx.lineTo(-6, -32);
    ctx.lineTo(5.5, -32);
    ctx.lineTo(6, -22);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = hurt ? '#ffffff' : '#1a140f';
    ctx.fillRect(-4.6, -29.2, 2.8, 1.2);
    ctx.fillRect(1.8, -29.2, 2.8, 1.2);
    drawBambooHat(hurt, sway * 0.15);

    let swordAngle = p.aim;
    let swinging = false;
    if (p.attack) {
      const age = time - p.attack.startedAt;
      const a0 = p.attack.dir + (p.attack.data.arcStart || -0.5);
      const a1 = p.attack.dir + (p.attack.data.arcEnd || 0.5);
      const prog = clamp(age / Math.max(0.001, p.attack.data.windup + p.attack.data.active), 0, 1);
      const eased = 1 - Math.pow(1 - prog, 2.4);
      swordAngle = a0 + (a1 - a0) * eased;
      swinging = true;
    }
    const handX = Math.cos(swordAngle) * 22;
    const handY = Math.sin(swordAngle) * 22 - 6;
    ctx.beginPath();
    ctx.moveTo(11, -12);
    ctx.quadraticCurveTo(handX * 0.62 + 3, handY * 0.62 - 3, handX, handY);
    ctx.strokeStyle = hurt ? '#ffffff' : '#cfc6b2';
    ctx.lineWidth = 3.6;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.fillStyle = hurt ? '#ffffff' : '#d7cbb4';
    ctx.beginPath();
    ctx.ellipse(handX, handY, 3.1, 2.6, swordAngle, 0, TAU);
    ctx.fill();
    drawKatana(handX, handY, swordAngle, swinging ? 82 : 68, {
      glow: swinging ? (p.attack && p.attack.counter ? '#c3a0ff' : '#ffb35c') : '#cfc6b0',
      glowBlur: swinging ? 18 : 6,
      blade: swinging ? '#fff4dc' : '#ece4d2',
    });
    if (time < (p.parryAnimUntil || 0)) {
      ctx.save();
      ctx.strokeStyle = 'rgba(183, 140, 255, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -6, 38, -1.25, 1.25);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 230, 170, 0.75)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, -6, 44, -1.05, 1.05);
      ctx.stroke();
      ctx.restore();
    }
    if (hurt) {
      ctx.globalAlpha = Math.min(0.65, p.hurtFlash * 2.5);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(0, -10, 28, 46, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    if (p.counterReady && !p.dead) {
      const pulse = 0.6 + 0.4 * Math.sin(time * 10);
      outlinedText('反击 · 必暴击', p.x, p.y - 108 * s, '700 15px ' + FONT_UI, 'rgba(255, 225, 150, ' + pulse.toFixed(2) + ')', 'rgba(20, 10, 5, 0.9)', 'center', 'middle', 3);
    }
    if (p.dead) {
      outlinedText('墨身溃散', p.x, p.y - 108, '700 26px ' + FONT_INK, '#f0d9b5', 'rgba(0, 0, 0, 0.8)');
    }
  }

  function drawEnemy(e) {
    if (!e || e.dead) return;
    const base = e.type === 'elite' ? 1.42 : (e.type === 'brute' ? 1.32 : 1.18);
    const s = depthScale(e.y) * base;
    const groundY = e.y + 32 * s;
    drawGroundShadow(e.x, groundY, 30 * s, 9 * s, 0.45);
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.scale(s, s);
    if (e.state === 'stagger') ctx.rotate(0.12 + Math.sin(time * 14) * 0.03);
    const hurt = e.flash > 0.08;
    const main = hurt ? '#ffffff' : (e.type === 'elite' ? '#1a1610' : (e.type === 'brute' ? '#111318' : '#14151b'));
    const trim = hurt ? '#ffffff' : (e.type === 'elite' ? '#d9b25f' : '#9a8f7c');
    const shoulder = e.type === 'brute' ? 26 : (e.type === 'elite' ? 23 : 18);
    ctx.fillStyle = main;
    fillPoly([[-7, 18], [-10, 36], [-4, 38], [-2, 20]]);
    fillPoly([[6, 18], [9, 36], [3, 38], [1, 20]]);
    ctx.beginPath();
    ctx.moveTo(-shoulder + 2, -14);
    ctx.lineTo(-shoulder - 1, 4);
    ctx.lineTo(-12, 28);
    ctx.lineTo(-4, 34);
    ctx.lineTo(5, 33);
    ctx.lineTo(13, 27);
    ctx.lineTo(shoulder + 1, 4);
    ctx.lineTo(shoulder - 2, -14);
    ctx.lineTo(7, -20);
    ctx.lineTo(-7, -20);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = trim;
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.fillStyle = hurt ? '#ffffff' : (e.type === 'elite' ? '#2a2418' : '#0e0f14');
    ctx.beginPath();
    ctx.moveTo(-shoulder + 4, -10);
    ctx.lineTo(-shoulder - 4, 8);
    ctx.lineTo(-shoulder + 2, 20);
    ctx.lineTo(-shoulder + 10, 12);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(shoulder - 4, -10);
    ctx.lineTo(shoulder + 4, 8);
    ctx.lineTo(shoulder - 2, 20);
    ctx.lineTo(shoulder - 10, 12);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = e.type === 'elite' ? '#d9b25f' : '#7d1a16';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(-5, -8);
    ctx.lineTo(0, 6);
    ctx.lineTo(5, -8);
    ctx.stroke();
    ctx.fillStyle = hurt ? '#ffffff' : '#101116';
    ctx.fillRect(-8, -22, 16, 8);
    ctx.fillStyle = hurt ? '#ffffff' : '#cbb89a';
    ctx.beginPath();
    ctx.moveTo(-5, -20);
    ctx.lineTo(-5.5, -30);
    ctx.lineTo(5.5, -30);
    ctx.lineTo(5, -20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = hurt ? '#ffffff' : '#ff5a3d';
    ctx.fillRect(-4.2, -27.2, 2.6, 1.2);
    ctx.fillRect(1.6, -27.2, 2.6, 1.2);
    if (e.type === 'elite') {
      ctx.fillStyle = hurt ? '#ffffff' : '#1a1610';
      ctx.beginPath();
      ctx.moveTo(-18, -30);
      ctx.lineTo(-8, -48);
      ctx.lineTo(8, -48);
      ctx.lineTo(18, -30);
      ctx.lineTo(0, -34);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#d9b25f';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = hurt ? '#ffffff' : 'rgba(217, 178, 95, 0.85)';
      fillPoly([[-shoulder + 2, -12], [-shoulder - 5, -4], [-shoulder + 3, 2]]);
      fillPoly([[shoulder - 2, -12], [shoulder + 5, -4], [shoulder - 3, 2]]);
      ctx.fillStyle = hurt ? '#ffffff' : 'rgba(217, 178, 95, 0.55)';
      ctx.fillRect(-9, 2, 18, 10);
    } else if (e.type === 'brute') {
      ctx.fillStyle = hurt ? '#ffffff' : '#0d0e12';
      ctx.beginPath();
      ctx.moveTo(-16, -30);
      ctx.lineTo(-7, -46);
      ctx.lineTo(8, -45);
      ctx.lineTo(17, -30);
      ctx.lineTo(0, -34);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = hurt ? '#ffffff' : '#1a1b22';
      ctx.beginPath();
      ctx.moveTo(-26, -28);
      ctx.lineTo(-10, -24);
      ctx.lineTo(0, -23);
      ctx.lineTo(10, -24);
      ctx.lineTo(27, -29);
      ctx.lineTo(12, -40);
      ctx.lineTo(0, -42);
      ctx.lineTo(-12, -40);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = hurt ? '#ffffff' : '#101116';
      ctx.beginPath();
      ctx.moveTo(-16, -32);
      ctx.lineTo(0, -54);
      ctx.lineTo(16, -32);
      ctx.lineTo(0, -36);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = hurt ? '#ffffff' : 'rgba(214, 202, 176, 0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-10, -36);
      ctx.lineTo(0, -50);
      ctx.moveTo(10, -36);
      ctx.lineTo(0, -50);
      ctx.stroke();
    }
    const aim = e.state === 'telegraph' ? e.attackDir : e.aim;
    const handX = Math.cos(aim) * 22;
    const handY = Math.sin(aim) * 22 - 5;
    ctx.beginPath();
    ctx.moveTo(10, -11);
    ctx.lineTo(handX, handY);
    ctx.strokeStyle = trim;
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.stroke();
    let weaponLen = e.type === 'elite' ? 58 : (e.type === 'brute' ? 62 : 48);
    if (e.state === 'telegraph') weaponLen += 10;
    if (e.type === 'brute') {
      drawCurvedDao(handX, handY, aim, weaponLen, {
        glow: e.state === 'telegraph' ? '#ffb347' : null,
        blade: '#b7a48a',
        drips: 3,
      });
    } else {
      drawKatana(handX, handY, aim, weaponLen, {
        glow: e.state === 'telegraph' ? '#ffb347' : null,
        blade: e.type === 'elite' ? '#e6c16b' : '#cfc7b6',
        guard: e.type === 'elite' ? '#d9b25f' : '#8a8070',
      });
    }
    if (e.state === 'stagger') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 215, 120, 0.75)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 2; i += 1) {
        ctx.beginPath();
        ctx.arc(0, -54 - i * 6, 16 - i * 4, time * 5 + i, time * 5 + i + 3.6);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
    const barW = Math.max(54, e.radius * 2.3) * s;
    const barX = e.x - barW / 2;
    const barY = e.y - 92 * s;
    drawBar(barX, barY, barW, 6, e.hp / e.maxHp, '#d8392b', '#f0d9b5', 'rgba(5, 6, 9, 0.85)');
    if (e.maxArmor > 0) {
      drawBar(barX, barY - 9, barW, 5, e.armor / e.maxArmor, '#f0c34d', '#fff0c2', 'rgba(5, 6, 9, 0.85)');
    }
    if (e.state === 'stagger') {
      outlinedText('破防', e.x, barY + 14, '700 14px ' + FONT_UI, '#ffd27a', 'rgba(0, 0, 0, 0.85)', 'center', 'middle', 3);
    }
  }

  function drawBoss(b) {
    if (!b || b.defeated) return;
    const s = depthScale(b.y) * 1.68;
    drawGroundShadow(b.x, b.y + 40 * s, 52 * s, 14 * s, 0.58);
    const phase2 = b.phase === 2;
    ctx.save();
    ctx.fillStyle = phase2 ? 'rgba(183, 140, 255, 0.16)' : 'rgba(180, 40, 40, 0.14)';
    ctx.beginPath();
    ctx.arc(b.x, b.y - 10, 78 * s, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(s, s);
    if (b.state === 'stagger') ctx.rotate(0.12 + Math.sin(time * 14) * 0.03);
    const hurt = b.flash > 0.08;
    const robe = hurt ? '#ffffff' : '#e7e0d0';
    const robeShade = hurt ? '#f7f3ea' : '#cfc6b4';
    const ink = hurt ? '#ffffff' : '#141218';
    const sash = hurt ? '#ffffff' : '#b3261e';
    const sway = Math.sin(time * 2.6) * 2.4;
    ctx.fillStyle = hurt ? '#ffffff' : '#1a1214';
    ctx.beginPath();
    ctx.moveTo(-16, -6);
    ctx.quadraticCurveTo(-34, 16, -28 + sway, 46);
    ctx.lineTo(-14, 40);
    ctx.lineTo(-6, 48);
    ctx.lineTo(4, 40);
    ctx.lineTo(16, 47);
    ctx.lineTo(28 - sway, 42);
    ctx.quadraticCurveTo(36, 14, 16, -6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = robeShade;
    fillPoly([[-8, 22], [-11, 44], [-4, 46], [-2, 24]]);
    fillPoly([[7, 22], [10, 44], [3, 46], [1, 24]]);
    ctx.fillStyle = robe;
    ctx.beginPath();
    ctx.moveTo(-18, -26);
    ctx.lineTo(-26, 0);
    ctx.lineTo(-22, 28);
    ctx.lineTo(-16, 44);
    ctx.lineTo(-8, 38);
    ctx.lineTo(0, 46);
    ctx.lineTo(10, 38);
    ctx.lineTo(18, 43);
    ctx.lineTo(24, 26);
    ctx.lineTo(26, 0);
    ctx.lineTo(18, -26);
    ctx.lineTo(8, -18);
    ctx.lineTo(-8, -18);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = hurt ? '#ffffff' : 'rgba(40, 32, 28, 0.5)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.fillStyle = robeShade;
    ctx.beginPath();
    ctx.moveTo(-16, -12);
    ctx.lineTo(-30, 6);
    ctx.lineTo(-26, 26);
    ctx.lineTo(-16, 18);
    ctx.lineTo(-12, -8);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(16, -12);
    ctx.lineTo(31, 8);
    ctx.lineTo(26, 28);
    ctx.lineTo(16, 18);
    ctx.lineTo(12, -8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = hurt ? '#ffffff' : 'rgba(18, 16, 18, 0.42)';
    ctx.beginPath();
    ctx.moveTo(-10, 2);
    ctx.lineTo(-6, 18);
    ctx.lineTo(-2, 6);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(8, 10);
    ctx.lineTo(12, 24);
    ctx.lineTo(4, 16);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = hurt ? '#ffffff' : 'rgba(28, 22, 20, 0.42)';
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    ctx.moveTo(-6, -14);
    ctx.lineTo(1, 10);
    ctx.lineTo(8, -13);
    ctx.stroke();
    ctx.fillStyle = sash;
    ctx.fillRect(-18, 14, 36, 4.6);
    ctx.beginPath();
    ctx.moveTo(12, 16);
    ctx.quadraticCurveTo(24, 24 + sway, 18, 40);
    ctx.lineTo(13, 38);
    ctx.quadraticCurveTo(16, 24, 9, 18);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-12, 17);
    ctx.quadraticCurveTo(-24, 26 - sway, -18, 40);
    ctx.lineTo(-13, 38);
    ctx.quadraticCurveTo(-16, 24, -8, 18);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = hurt ? '#ffffff' : '#141218';
    ctx.fillRect(-7, -28, 14, 8);
    ctx.fillStyle = hurt ? '#ffffff' : '#d7c4ae';
    ctx.beginPath();
    ctx.moveTo(-5.5, -26);
    ctx.lineTo(-6, -42);
    ctx.lineTo(5.5, -43);
    ctx.lineTo(6, -26);
    ctx.lineTo(2, -24);
    ctx.lineTo(-2, -24);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = hurt ? '#ffffff' : 'rgba(40, 24, 20, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(3.2, -38);
    ctx.lineTo(4.6, -30);
    ctx.stroke();
    ctx.fillStyle = phase2 ? '#d7a2ff' : '#ff5a3d';
    ctx.fillRect(-4.4, -37.4, 2.8, 1.3);
    ctx.fillRect(1.6, -37.4, 2.8, 1.3);
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(-4, -42);
    ctx.quadraticCurveTo(-20, -54, -24, -30);
    ctx.quadraticCurveTo(-30, -4, -18, 32);
    ctx.lineTo(-10, 18);
    ctx.quadraticCurveTo(-16, -2, -8, -34);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(4, -43);
    ctx.quadraticCurveTo(22, -56, 26, -28);
    ctx.quadraticCurveTo(32, -2, 18, 30);
    ctx.lineTo(10, 16);
    ctx.quadraticCurveTo(16, -4, 7, -34);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-7, -42);
    ctx.quadraticCurveTo(-2, -54, 8, -44);
    ctx.quadraticCurveTo(2, -48, -6, -40);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = hurt ? '#ffffff' : '#1a1614';
    ctx.lineWidth = 1.35;
    ctx.beginPath();
    ctx.moveTo(-12, -30);
    ctx.quadraticCurveTo(-24, -10, -16, 24);
    ctx.moveTo(12, -28);
    ctx.quadraticCurveTo(24, -8, 16, 22);
    ctx.moveTo(-8, -46);
    ctx.quadraticCurveTo(-16, -28, -14, -6);
    ctx.moveTo(8, -48);
    ctx.quadraticCurveTo(16, -26, 14, -4);
    ctx.stroke();
    const swordAngle = b.state === 'telegraph' ? b.attackDir : b.aim;
    const handX = Math.cos(swordAngle) * 28;
    const handY = Math.sin(swordAngle) * 28 - 8;
    ctx.beginPath();
    ctx.moveTo(12, -12);
    ctx.quadraticCurveTo(handX * 0.7 + 4, handY * 0.7 - 4, handX, handY);
    ctx.strokeStyle = hurt ? '#ffffff' : '#d8cbb6';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.stroke();
    drawCurvedDao(handX, handY, swordAngle, 108, {
      glow: b.state === 'telegraph' ? '#ffb347' : (phase2 ? '#b78cff' : '#ffd27a'),
      glowBlur: b.state === 'telegraph' ? 22 : 12,
      blade: b.state === 'telegraph' ? '#fff0c0' : '#efe6d4',
      drips: 7,
    });
    if (b.state === 'stagger') {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 215, 120, 0.8)';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 2; i += 1) {
        ctx.beginPath();
        ctx.arc(0, -58 - i * 7, 20 - i * 5, time * 5 + i, time * 5 + i + 3.8);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (phase2 && b.state !== 'stagger') {
      ctx.save();
      ctx.strokeStyle = 'rgba(183, 140, 255, 0.35)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 5; i += 1) {
        ctx.beginPath();
        ctx.ellipse(0, -6, 34 + i * 6, 18 + i * 4, time * 0.4 + i, 0, TAU);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
    if (b.state === 'stagger') {
      outlinedText('破防 · 反击必暴击', b.x, b.y - 118 * s, '700 16px ' + FONT_UI, '#ffd27a', 'rgba(0, 0, 0, 0.85)', 'center', 'middle', 3);
    }
  }

  function drawNpc(npc) {
    const s = depthScale(npc.y) * 1.38;
    const groundY = npc.y + 32 * s;
    drawGroundShadow(npc.x, groundY, 30 * s, 9 * s, 0.45);
    ctx.save();
    ctx.translate(npc.x, npc.y);
    ctx.scale(s, s);
    if (npc.id === 'shen_mounter') {
      ctx.fillStyle = '#17161b';
      fillPoly([[-8, 16], [-11, 34], [-4, 36], [-2, 18]]);
      fillPoly([[7, 16], [10, 34], [3, 36], [2, 18]]);
      ctx.fillStyle = '#343036';
      ctx.beginPath();
      ctx.moveTo(-16, -10);
      ctx.lineTo(-22, 8);
      ctx.lineTo(-14, 26);
      ctx.lineTo(14, 26);
      ctx.lineTo(22, 8);
      ctx.lineTo(16, -10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#cbbd9e';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.fillStyle = '#a88c6a';
      ctx.beginPath();
      ctx.moveTo(-7, -18);
      ctx.lineTo(-8, -32);
      ctx.lineTo(8, -32);
      ctx.lineTo(7, -18);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#e6ddc8';
      ctx.beginPath();
      ctx.moveTo(-8, -18);
      ctx.lineTo(0, 8);
      ctx.lineTo(8, -18);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#d9d0bb';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-8, -20);
      ctx.quadraticCurveTo(-10, -8, -4, 6);
      ctx.moveTo(8, -20);
      ctx.quadraticCurveTo(10, -8, 4, 6);
      ctx.stroke();
      ctx.fillStyle = '#d8d0bc';
      ctx.beginPath();
      ctx.moveTo(-10, -32);
      ctx.quadraticCurveTo(0, -42, 10, -32);
      ctx.lineTo(8, -28);
      ctx.quadraticCurveTo(0, -34, -8, -28);
      ctx.closePath();
      ctx.fill();
      ctx.save();
      ctx.translate(17, 2);
      ctx.rotate(0.35);
      ctx.fillStyle = '#c8b894';
      ctx.fillRect(-15, -4, 30, 9);
      ctx.strokeStyle = '#7c3a27';
      ctx.lineWidth = 2;
      ctx.strokeRect(-15, -4, 30, 9);
      ctx.restore();
    } else {
      ctx.fillStyle = '#12171d';
      fillPoly([[-6, 14], [-9, 30], [-3, 32], [-1, 15]]);
      fillPoly([[6, 14], [8, 30], [2, 32], [1, 15]]);
      ctx.fillStyle = '#1c2a31';
      ctx.beginPath();
      ctx.moveTo(-13, -8);
      ctx.lineTo(-18, 8);
      ctx.lineTo(-12, 22);
      ctx.lineTo(12, 22);
      ctx.lineTo(18, 8);
      ctx.lineTo(13, -8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#8fd3c7';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.fillStyle = '#b79775';
      ctx.beginPath();
      ctx.moveTo(-7, -16);
      ctx.lineTo(-8, -28);
      ctx.lineTo(8, -28);
      ctx.lineTo(7, -16);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#07080b';
      ctx.beginPath();
      ctx.moveTo(-11, -26);
      ctx.lineTo(-4, -38);
      ctx.lineTo(5, -36);
      ctx.lineTo(12, -26);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-3, -36);
      ctx.lineTo(0, -44);
      ctx.lineTo(4, -36);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#050608';
      ctx.fillRect(-5, -24, 3, 1.4);
      ctx.fillRect(2, -24, 3, 1.4);
      ctx.fillStyle = '#c9a45c';
      ctx.fillRect(13, 0, 18, 14);
      ctx.strokeStyle = '#5b3d18';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(13, 0, 18, 14);
      ctx.fillStyle = '#7e1b16';
      ctx.fillRect(13, 5, 18, 3);
    }
    ctx.restore();
  }

  function drawPortal() {
    const p = hub.portal;
    if (!p) return;
    const x = p.x;
    const y = p.y;
    const top = y - 176;
    const bottom = y + 40;
    ctx.save();
    drawGroundShadow(x, bottom - 4, 72, 18, 0.5);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(143, 211, 199, 0.14)';
    ctx.beginPath();
    ctx.arc(x, y - 50, 120, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(8, 10, 14, 0.92)';
    ctx.fillRect(x - 64, top, 128, bottom - top);
    ctx.strokeStyle = 'rgba(217, 178, 95, 0.75)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(x - 58, bottom);
    ctx.lineTo(x - 58, top + 10);
    ctx.lineTo(x + 58, top + 10);
    ctx.lineTo(x + 58, bottom);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(232, 223, 200, 0.28)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 44, top + 24, 88, bottom - top - 44);
    ctx.fillStyle = 'rgba(20, 42, 54, 0.82)';
    ctx.fillRect(x - 44, top + 24, 88, bottom - top - 44);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 44, top + 24, 88, bottom - top - 44);
    ctx.clip();
    for (let i = 0; i < 6; i += 1) {
      ctx.strokeStyle = 'rgba(143, 211, 199, ' + (0.12 + i * 0.05) + ')';
      ctx.lineWidth = 2 + i;
      ctx.beginPath();
      ctx.ellipse(x, y - 46, 28 - i * 3, 80 - i * 8, time * 0.18 + i * 0.7, 0, TAU);
      ctx.stroke();
    }
    for (let i = 0; i < 12; i += 1) {
      const px = x + Math.cos(time * 0.8 + i * 1.7) * (12 + (i % 4) * 8);
      const py = y - 60 + Math.sin(time * 0.6 + i * 2.3) * (50 + (i % 3) * 10);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(222, 252, 248, 0.8)' : 'rgba(183, 140, 255, 0.7)';
      ctx.beginPath();
      ctx.arc(px, py, 1.3 + (i % 3) * 0.7, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(16, 14, 12, 0.95)';
    ctx.fillRect(x - 52, top - 6, 104, 30);
    ctx.strokeStyle = 'rgba(217, 178, 95, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 52, top - 6, 104, 30);
    ctx.fillStyle = '#f0e2c8';
    ctx.font = '700 20px ' + FONT_INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('入画门', x, top + 10);
    verticalText('重历第一卷', x + 82, y - 110, 18, 'rgba(217, 178, 95, 0.75)', 25);
    ctx.restore();
  }

  function drawDoor(door, pos) {
    if (!door || !pos) return;
    const x = pos.x;
    const y = pos.y;
    const top = y - 130;
    const bottom = y + 24;
    const accent = door.accent || '#d9b25f';
    ctx.save();
    drawGroundShadow(x, bottom - 2, 52, 14, 0.45);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = hexToRgba(accent, 0.16);
    ctx.beginPath();
    ctx.arc(x, y - 50, 96, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(7, 8, 12, 0.92)';
    ctx.fillRect(x - 48, top, 96, bottom - top);
    ctx.strokeStyle = 'rgba(217, 178, 95, 0.65)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x - 44, bottom);
    ctx.lineTo(x - 44, top + 8);
    ctx.lineTo(x + 44, top + 8);
    ctx.lineTo(x + 44, bottom);
    ctx.stroke();
    ctx.fillStyle = hexToRgba(accent, 0.22);
    ctx.fillRect(x - 38, top + 16, 76, bottom - top - 24);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 38, top + 16, 76, bottom - top - 24);
    ctx.clip();
    for (let i = 0; i < 4; i += 1) {
      ctx.strokeStyle = hexToRgba(accent, 0.14 + i * 0.06);
      ctx.lineWidth = 2 + i;
      ctx.beginPath();
      ctx.ellipse(x, y - 30, 20 - i * 3, 55 - i * 7, time * 0.2 + door.index * 1.4 + i * 0.7, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    ctx.font = '700 26px ' + FONT_INK;
    ctx.fillStyle = '#f5e9d2';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const chars = Array.from(door.typeLabel || '');
    chars.forEach((ch, i) => ctx.fillText(ch, x, top + 56 + i * 34));
    ctx.restore();
    outlinedText(door.label, x, bottom + 28, '700 15px ' + FONT_INK, '#f2e7d0', 'rgba(0, 0, 0, 0.85)', 'center', 'middle', 4);
    ctx.restore();
  }

  function drawTelegraphGround(t) {
    if (!t || !t.telegraph || t.state !== 'telegraph') return;
    const tg = t.telegraph;
    const span = tg.window || CORE.PARRY.window;
    const p = clamp((time - tg.startedAt) / span, 0, 1);
    const s = depthScale(t.y);
    const pulse = 0.5 + 0.5 * Math.sin(time * 36);
    const isBoss = t === boss;
    const baseR = (isBoss ? 64 : t.radius + 18) * s;
    ctx.save();
    ctx.translate(t.x, t.y + (isBoss ? 38 : 32) * s);
    ctx.scale(1, 0.45);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255, 140, 60, ' + (0.16 + 0.12 * pulse).toFixed(3) + ')';
    ctx.beginPath();
    ctx.arc(0, 0, baseR * 1.7, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255, 226, 150, ' + (0.55 + 0.35 * pulse).toFixed(3) + ')';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, baseR, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 80, 45, ' + (0.35 + 0.35 * p).toFixed(3) + ')';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, baseR + 10 + 10 * p, 0, TAU);
    ctx.stroke();
    ctx.save();
    ctx.rotate(t.attackDir);
    ctx.strokeStyle = 'rgba(255, 180, 100, 0.5)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(baseR + 10, 0);
    ctx.lineTo(baseR + (isBoss ? 110 : 70) + 30 * p, 0);
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  function drawTelegraphFlash(t) {
    if (!t || !t.telegraph || t.state !== 'telegraph') return;
    const s = depthScale(t.y);
    const isBoss = t === boss;
    const span = t.telegraph.window || CORE.PARRY.window;
    const ageP = clamp((time - t.telegraph.startedAt) / span, 0, 1);
    const pulse = 0.5 + 0.5 * Math.sin(time * 40);
    const cx = t.x + Math.cos(t.attackDir) * (isBoss ? 70 : 44) * s;
    const cy = t.y + Math.sin(t.attackDir) * (isBoss ? 70 : 44) * s - 10;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const size = (isBoss ? 110 : 78) * (0.85 + 0.25 * pulse);
    ctx.fillStyle = 'rgba(255, 196, 90, ' + (0.22 + 0.16 * pulse).toFixed(3) + ')';
    ctx.beginPath();
    ctx.arc(t.x, t.y - 8, size * 0.72, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(time * 3);
    ctx.strokeStyle = 'rgba(255, 238, 180, 0.95)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 2; i += 1) {
      ctx.rotate(Math.PI / 4 * i);
      ctx.beginPath();
      ctx.moveTo(-26 - 8 * pulse, 0);
      ctx.lineTo(26 + 8 * pulse, 0);
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
    outlinedText('破', t.x, t.y - (isBoss ? 112 : 86) * s, '700 ' + Math.round((isBoss ? 28 : 22) * s) + 'px ' + FONT_INK, 'rgba(255, 232, 170, ' + (0.7 + 0.3 * pulse).toFixed(3) + ')', 'rgba(40, 8, 4, 0.9)', 'center', 'middle', 4);
  }

  function crescentTaper(t) {
    const u = Math.sin(Math.PI * clamp(t, 0, 1));
    return 0.05 + 0.95 * Math.pow(u, 0.62);
  }

  function drawFeibaiCrescent(cx, cy, r, a0, a1, width, color, alpha, seed) {
    if (Math.abs(a1 - a0) < 0.02 || width <= 0) return;
    const segs = 22;
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i <= segs; i += 1) {
      const t = i / segs;
      const a = a0 + (a1 - a0) * t;
      const w = width * crescentTaper(t) * (0.86 + 0.14 * hash01(seed + i * 1.7));
      const rr = r + w * 0.52;
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let i = segs; i >= 0; i -= 1) {
      const t = i / segs;
      const a = a0 + (a1 - a0) * t;
      const w = width * crescentTaper(t) * (0.86 + 0.14 * hash01(seed + 40 + i * 1.3));
      const rr = r - w * 0.48;
      ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.globalAlpha = alpha;
    ctx.fill();
    ctx.restore();
  }

  function drawBrushArc(cx, cy, r, a0, a1, width, color, alpha, seed, dry, anti) {
    if (Math.abs(a1 - a0) < 0.001 || width <= 0) return;
    ctx.save();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    if (dry) {
      const bands = 3;
      for (let k = 0; k < bands; k += 1) {
        const off = (k / (bands - 1) - 0.5) * width * 0.62;
        const rr = r + off;
        const lw = width * ((k === 1 || k === 2 || k === 3) ? 0.28 : 0.14);
        const segs = 16;
        for (let i = 0; i < segs; i += 1) {
          const t0 = i / segs;
          const t1 = Math.min(1, (i + 0.78) / segs);
          const rnd = hash01(seed + i * 3.17 + k * 11.3);
          if (k > 2 && rnd < 0.34) continue;
          if (k === 0 && rnd < 0.24) continue;
          if (rnd < 0.08) continue;
          const aa0 = a0 + (a1 - a0) * t0;
          const aa1 = a0 + (a1 - a0) * t1;
          const taper = crescentTaper((t0 + t1) * 0.5);
          ctx.globalAlpha = alpha * (0.28 + 0.7 * rnd) * taper;
          ctx.lineWidth = Math.max(0.5, lw * (0.45 + 0.9 * rnd) * taper);
          ctx.strokeStyle = color;
          ctx.beginPath();
          ctx.arc(cx, cy, rr, aa0, aa1, anti);
          ctx.stroke();
        }
      }
    } else {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(cx, cy, r, a0, a1, anti);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSlashes() {
    for (let n = 0; n < slashFx.length; n += 1) {
      const fx = slashFx[n];
      const elapsed = time - fx.start;
      if (elapsed < 0 || elapsed > fx.duration) continue;
      const p = elapsed / fx.duration;
      const sweepP = clamp(p / 0.46, 0, 1);
      const sweepE = 1 - Math.pow(1 - sweepP, 3);
      const a0 = fx.dir + fx.arcStart;
      const a1 = fx.dir + fx.arcEnd;
      const cur = a0 + (a1 - a0) * sweepE;
      const anti = a1 < a0;
      const fade = p < 0.55 ? 1 : clamp(1 - (p - 0.55) / 0.45, 0, 1);
      if (Math.abs(cur - a0) < 0.02) continue;
      ctx.save();
      ctx.translate(fx.x, fx.y);
      ctx.globalAlpha = fade;
      ctx.save();
      drawFeibaiCrescent(0, 0, fx.radius, a0, cur, fx.thickness * 1.38, hexToRgba(fx.inkColor, 0.78), 0.78, fx.brushSeed);
      ctx.restore();
      drawBrushArc(0, 0, fx.radius, a0, cur, fx.thickness * 1.18, fx.inkColor, 0.95, fx.brushSeed, true, anti);
      drawBrushArc(0, 0, fx.radius + fx.thickness * 0.2, a0, cur, fx.thickness * 0.48, fx.inkColor, 0.74, fx.brushSeed + 3, true, anti);
      ctx.save();
      drawFeibaiCrescent(0, 0, fx.radius - fx.thickness * 0.12, a0, cur, fx.thickness * 0.34, fx.accentColor, 0.72, fx.brushSeed + 5);
      drawBrushArc(0, 0, fx.radius - fx.thickness * 0.22, a0, cur, fx.thickness * 0.22, fx.accentColor, 0.86, fx.brushSeed + 7, true, anti);
      ctx.restore();
      ctx.save();
      drawBrushArc(0, 0, fx.radius + fx.thickness * 0.36, a0, cur, fx.thickness * 0.08, fx.edgeColor, 0.95, fx.brushSeed + 11, false, anti);
      ctx.restore();
      drawBrushArc(0, 0, fx.radius + fx.thickness * 0.04, a0, cur, fx.thickness * 0.1, 'rgba(240, 234, 220, 0.9)', 0.62, fx.brushSeed + 23, true, anti);
      const tipR = fx.radius + fx.thickness * 0.08;
      ctx.save();
      ctx.globalAlpha = fade * 0.95;
      ctx.fillStyle = fx.edgeColor;
      ctx.beginPath();
      ctx.moveTo(Math.cos(cur) * (tipR - 8), Math.sin(cur) * (tipR - 8));
      ctx.lineTo(Math.cos(cur) * (tipR + 16), Math.sin(cur) * (tipR + 16));
      ctx.lineTo(Math.cos(cur + 0.08) * tipR, Math.sin(cur + 0.08) * tipR);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      if (fx.type === 'thrust') {
        ctx.save();
        ctx.rotate(fx.dir);
        ctx.strokeStyle = 'rgba(8, 9, 12, 0.9)';
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(fx.radius * 1.05, 0);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 246, 226, 0.9)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(fx.radius * 1.12, 0);
        ctx.stroke();
        ctx.restore();
      }
      for (let i = 0; i < 8; i += 1) {
        const rr = fx.radius + (hash01(fx.brushSeed + i * 7.1) - 0.5) * fx.thickness * 1.5;
        const aa = cur + (hash01(fx.brushSeed + i * 13.3) - 0.5) * 0.16;
        const rad = 1.2 + 3.2 * hash01(fx.brushSeed + i * 3.1);
        ctx.globalAlpha = fade * (0.4 + 0.5 * hash01(i + fx.brushSeed));
        ctx.fillStyle = i % 2 === 0 ? fx.inkColor : fx.edgeColor;
        ctx.beginPath();
        ctx.ellipse(Math.cos(aa) * rr, Math.sin(aa) * rr, rad * 1.4, rad * 0.7, aa, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawParryBursts() {
    for (let i = 0; i < parryBurstFx.length; i += 1) {
      const burst = parryBurstFx[i];
      const elapsed = time - burst.start;
      if (elapsed < 0 || elapsed > burst.duration) continue;
      const p = elapsed / burst.duration;
      const fade = 1 - p;
      ctx.save();
      ctx.translate(burst.x, burst.y);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade * 0.55;
      ctx.fillStyle = '#ffe7b0';
      ctx.beginPath();
      ctx.arc(0, 0, 28 + p * 22, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = fade;
      for (let k = 0; k < 8; k += 1) {
        const ang = (k / 8) * TAU + hash01(burst.seed + k) * 0.16;
        const len = 22 + hash01(burst.seed + k * 3.1) * 36 + p * 18;
        ctx.strokeStyle = k % 3 === 0 ? '#fff6e4' : (k % 2 === 0 ? '#ffd27a' : '#d7c2ff');
        ctx.lineWidth = k % 3 === 0 ? 2.6 : 1.45;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * 7, Math.sin(ang) * 7);
        ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.98)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-22 - p * 12, 0);
      ctx.lineTo(22 + p * 12, 0);
      ctx.moveTo(0, -22 - p * 12);
      ctx.lineTo(0, 22 + p * 12);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawRings() {
    for (let i = 0; i < ringFx.length; i += 1) {
      const ring = ringFx[i];
      const elapsed = time - ring.start;
      if (elapsed < 0 || elapsed > ring.duration) continue;
      const p = elapsed / ring.duration;
      const ease = 1 - Math.pow(1 - p, 2.2);
      const radius = ring.from + (ring.to - ring.from) * ease;
      const alpha = (1 - p) * 0.9;
      ctx.save();
      ctx.translate(ring.x, ring.y);
      ctx.scale(1, ring.squash);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = ring.lineWidth * (1 - p * 0.7);
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = alpha * 0.45;
      ctx.lineWidth = Math.max(1, ring.lineWidth * (1 - p) * 0.4);
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.8, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawBolts() {
    for (let i = 0; i < boltFx.length; i += 1) {
      const b = boltFx[i];
      const elapsed = time - b.start;
      if (elapsed < 0 || elapsed > b.duration) continue;
      const p = elapsed / b.duration;
      const alpha = clamp((1 - p) * 1.8, 0, 1);
      const topY = b.y - 420;
      const steps = 12;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const pts = [];
      for (let k = 0; k <= steps; k += 1) {
        const t = k / steps;
        const yy = topY + (b.y - topY) * t;
        const xx = b.x + (k === steps ? 0 : (hash01(b.seed + k * 2.7) - 0.5) * 54 * (1 - t * 0.5));
        pts.push([xx, yy]);
      }
      ctx.strokeStyle = 'rgba(183, 140, 255, 0.45)';
      ctx.lineWidth = 12;
      strokePolyline(pts);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 4;
      strokePolyline(pts);
      ctx.strokeStyle = '#fff7e6';
      ctx.lineWidth = 1.5;
      strokePolyline(pts);
      ctx.strokeStyle = b.color2;
      ctx.lineWidth = 2;
      for (let k = 2; k < steps; k += 3) {
        const sx = pts[k][0];
        const sy = pts[k][1];
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (hash01(b.seed + k * 5) - 0.5) * 90, sy + 34);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255, 247, 230, 0.28)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, 42, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawClouds() {
    for (let i = 0; i < cloudFx.length; i += 1) {
      const c = cloudFx[i];
      const elapsed = time - c.start;
      if (elapsed < 0 || elapsed > c.duration) continue;
      const p = elapsed / c.duration;
      if (c.kind === 'poisonSeed') {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.scale(1, 0.5);
        ctx.globalAlpha = 0.5 + 0.3 * Math.sin(time * 18);
        ctx.strokeStyle = colorAlpha(c.color, 0.8);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, c.radius + 8 * Math.sin(time * 10), 0, TAU);
        ctx.stroke();
        ctx.restore();
        continue;
      }
      const radius = c.radius * (0.35 + 0.65 * (1 - Math.pow(1 - p, 2)));
      const alpha = (1 - p) * 0.62;
      ctx.save();
      ctx.translate(c.x, c.y);
      for (let k = 0; k < 3; k += 1) {
        const ox = (hash01(c.x + k * 13.1) - 0.5) * c.radius * 0.55;
        const oy = (hash01(c.y + k * 7.7) - 0.5) * c.radius * 0.4;
        const rr = radius * (0.75 - k * 0.15);
        ctx.globalAlpha = alpha * 0.7;
        ctx.fillStyle = colorAlpha(c.color, 0.55);
        ctx.beginPath();
        ctx.arc(ox, oy, rr, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawAfterimages() {
    for (let i = 0; i < afterimages.length; i += 1) {
      const a = afterimages[i];
      const p = clamp((time - a.start) / (a.endAt - a.start), 0, 1);
      const alpha = (1 - p) * (a.kind === 'shadow' ? 0.45 : 0.35);
      if (alpha <= 0) continue;
      const s = depthScale(a.y) * (a.kind === 'boss' ? 1.38 : 1.08);
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.scale(s, s);
      ctx.globalAlpha = alpha;
      const col = a.kind === 'shadow' ? '#8d63c7' : (a.kind === 'boss' ? '#d9d0c0' : '#14151c');
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(-16, -18);
      ctx.lineTo(-20, 8);
      ctx.lineTo(-12, 28);
      ctx.lineTo(12, 28);
      ctx.lineTo(20, 8);
      ctx.lineTo(16, -18);
      ctx.closePath();
      ctx.fill();
      if (a.kind === 'boss') {
        ctx.fillStyle = '#b3261e';
        ctx.fillRect(-16, 10, 32, 4);
      } else {
        ctx.beginPath();
        ctx.moveTo(-26, -34);
        ctx.lineTo(0, -62);
        ctx.lineTo(26, -35);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a.dir) * 10, Math.sin(a.dir) * 10 - 10);
      ctx.lineTo(Math.cos(a.dir) * 58, Math.sin(a.dir) * 58 - 10);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawProjectiles() {
    for (let n = 0; n < projectiles.length; n += 1) {
      const pr = projectiles[n];
      const p = clamp(pr.age / pr.life, 0, 1);
      const fade = p > 0.75 ? (1 - p) / 0.25 : 1;
      ctx.save();
      ctx.globalAlpha = fade;
      if (pr.kind === 'giantWave') {
        ctx.translate(pr.x, pr.y);
        ctx.rotate(pr.dir);
        for (let k = 1; k <= 2; k += 1) {
          ctx.save();
          ctx.globalAlpha = fade * (0.35 - k * 0.1);
          ctx.translate(-k * 28, 0);
          ctx.strokeStyle = hexToRgba(pr.accent, 0.55);
          ctx.lineWidth = pr.width * (1 - k * 0.18);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(-pr.visualRadius * 0.35, 0, pr.visualRadius, -0.95, 0.95);
          ctx.stroke();
          ctx.restore();
        }
        ctx.save();
        drawBrushArc(-pr.visualRadius * 0.35, 0, pr.visualRadius, -0.95, 0.95, pr.width, '#08080e', 0.92, 51, true, false);
        drawBrushArc(-pr.visualRadius * 0.35, 0, pr.visualRadius * 0.86, -0.95, 0.95, pr.width * 0.24, '#fff0cd', 0.9, 62, true, false);
        drawBrushArc(-pr.visualRadius * 0.35, 0, pr.visualRadius * 1.14, -0.95, 0.95, pr.width * 0.1, pr.edge, 0.9, 73, false, false);
        ctx.restore();
      } else {
        ctx.translate(pr.x, pr.y);
        ctx.rotate(pr.dir);
        const radius = pr.kind === 'windBlade' ? 46 : 34;
        const thick = 22;
        ctx.save();
        if (pr.kind === 'windBlade') {
          drawBrushArc(0, 0, radius, -0.9, 0.9, thick, '#e8fbff', 0.75, pr.age * 100 + pr.x, true, false);
          drawBrushArc(0, 0, radius * 0.8, -0.9, 0.9, thick * 0.3, '#ffffff', 0.9, 88, false, false);
        } else {
          ctx.fillStyle = pr.kind === 'inkDart' ? 'rgba(18, 10, 16, 0.92)' : 'rgba(20, 8, 16, 0.78)';
          ctx.beginPath();
          ctx.arc(0, 0, pr.kind === 'inkDart' ? 10 : radius * 0.9, 0, TAU);
          ctx.fill();
          if (pr.kind === 'inkDart') {
            ctx.strokeStyle = '#e04a35';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-12, 0);
            ctx.lineTo(14, 0);
            ctx.stroke();
          } else {
            drawBrushArc(0, 0, radius, -1.0, 1.0, thick, '#0a0710', 0.85, pr.age * 100 + pr.x, true, false);
            drawBrushArc(0, 0, radius * 0.8, -1.0, 1.0, thick * 0.32, '#e04a35', 0.8, 92, false, false);
          }
        }
        ctx.restore();
      }
      ctx.restore();
    }
  }

  function drawParticles() {
    const prevOp = ctx.globalCompositeOperation;
    const prevAlpha = ctx.globalAlpha;
    const prevCap = ctx.lineCap;
    ctx.lineCap = 'round';
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      const pct = clamp(p.life / p.maxLife, 0, 1);
      if (p.type === 'spark') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = pct;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(0.8, p.size * 0.16);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.034, p.y - p.vy * 0.034);
        ctx.stroke();
        ctx.fillStyle = '#fff8ea';
        ctx.globalAlpha = pct * 0.85;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.8, p.size * 0.12), 0, TAU);
        ctx.fill();
      } else if (p.type === 'mist') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = pct * 0.4;
        ctx.fillStyle = 'rgba(20, 20, 28, 0.7)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, TAU);
        ctx.fill();
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = pct;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + pct * 0.5), 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalCompositeOperation = prevOp;
    ctx.globalAlpha = prevAlpha;
    ctx.lineCap = prevCap;
  }

  function drawDecals() {
    ctx.save();
    for (let i = 0; i < decals.length; i += 1) {
      const d = decals[i];
      const remain = d.endAt - time;
      const alpha = clamp(remain / 2.5, 0, 1) * 0.55;
      if (alpha <= 0) continue;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = d.color;
      for (let k = 0; k < 3; k += 1) {
        const a = hash01(d.seed + k * 4.1) * TAU;
        const off = hash01(d.seed + k * 9.3) * d.r * 0.5;
        const rr = d.r * (0.45 + hash01(d.seed + k * 2.2) * 0.55);
        ctx.beginPath();
        ctx.ellipse(d.x + Math.cos(a) * off, d.y + Math.sin(a) * off * 0.45, rr, rr * 0.32, a, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawDamageTexts() {
    for (let i = 0; i < damageTexts.length; i += 1) {
      const t = damageTexts[i];
      const p = clamp((time - t.start) / t.duration, 0, 1);
      const alpha = p < 0.65 ? 1 : (1 - p) / 0.35;
      const y = t.y - p * 44;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '700 ' + t.size + 'px ' + FONT_UI;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.strokeText(t.text, t.x, y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, y);
      ctx.restore();
    }
  }

  function drawBossWarning() {
    const b = boss;
    if (!b || b.state !== 'phase2Warning') return;
    const total = Math.max(0.01, b.phase2WarnUntil - b.phase2StartedAt);
    const p = clamp((time - b.phase2StartedAt) / total, 0, 1);
    ctx.save();
    ctx.fillStyle = 'rgba(8, 2, 10, 0.42)';
    ctx.fillRect(0, 0, W, H);
    const maxR = Math.max(W, H) * 0.62;
    for (let i = 0; i < 5; i += 1) {
      const rr = ((p * 1.2 + i * 0.16) % 1) * maxR;
      const alpha = 0.5 * (1 - rr / maxR) * (0.6 + 0.4 * p);
      ctx.strokeStyle = 'rgba(183, 140, 255, ' + alpha.toFixed(3) + ')';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(b.x, b.y, rr, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(224, 74, 53, ' + (alpha * 0.7).toFixed(3) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, rr * 0.86, 0, TAU);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(8, 6, 12, 0.55)';
    ctx.lineWidth = 26;
    for (let i = 0; i < 3; i += 1) {
      const rr = maxR * (0.3 + 0.2 * i) + Math.sin(time * 3 + i) * 20;
      ctx.beginPath();
      ctx.arc(b.x, b.y, rr, time * 1.4 + i, time * 1.4 + i + 1.8);
      ctx.stroke();
    }
    outlinedText('墨 海', W / 2, H * 0.36, '900 ' + Math.min(150, W * 0.11) + 'px ' + FONT_INK, 'rgba(255, 220, 230, 0.22)', 'rgba(20, 2, 16, 0.75)', 'center', 'middle', 6);
    outlinedText('全屏墨浪将至 · 空格冲刺穿过', W / 2, H * 0.84, '600 18px ' + FONT_UI, 'rgba(255, 230, 235, 0.85)', 'rgba(0, 0, 0, 0.9)', 'center', 'middle', 4);
    ctx.restore();
  }

  /* ------------------------------ 场景提示 ------------------------------ */

  function drawTutorialHazard() {
    if (!tutorial || !tutorial.hazard) return;
    const hazard = tutorial.hazard;
    const remain = Math.max(0, hazard.endsAt - time);
    const pulse = 0.55 + 0.45 * Math.sin(time * 18);
    ctx.save();
    ctx.translate(hazard.x, hazard.y + 18);
    ctx.scale(1, 0.48);
    ctx.fillStyle = 'rgba(180, 28, 24, ' + (0.16 + 0.1 * pulse).toFixed(3) + ')';
    ctx.beginPath();
    ctx.arc(0, 0, hazard.r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 86, 64, ' + (0.55 + 0.35 * pulse).toFixed(3) + ')';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, hazard.r, 0, TAU);
    ctx.stroke();
    ctx.restore();
    outlinedText(remain.toFixed(1) + 's', hazard.x, hazard.y - 8, '700 16px ' + FONT_UI, '#ffd0c4', 'rgba(40, 0, 0, 0.85)', 'center', 'middle', 3);
  }

  function drawBattlePrompts() {
    if (!run || !run.cleared || !run.boonChoiceTaken) return;
    const door = getNearbyDoor();
    if (door) {
      const idx = run.doors.findIndex((d) => d.id === door.id);
      const pos = doorPositions()[idx];
      if (pos) drawPrompt(pos.x, pos.y - 160, '进入 · ' + door.label);
    }
  }

  function drawHubLabels() {
    hub.npcs.forEach((npc) => {
      const s = depthScale(npc.y) * 1.2;
      const y = npc.y - 94 * s;
      outlinedText(npc.name, npc.x, y, '700 23px ' + FONT_INK, '#f2e7d0', 'rgba(0, 0, 0, 0.85)', 'center', 'middle', 4);
      outlinedText(npc.title + ' · ' + npc.role, npc.x, y + 25, '600 12px ' + FONT_UI, 'rgba(217, 178, 95, 0.88)', 'rgba(0, 0, 0, 0.8)', 'center', 'middle', 3);
    });
    const near = getNearbyHubTarget();
    if (near && near.kind === 'npc') {
      const npc = near.npc;
      const s = depthScale(npc.y) * 1.2;
      drawPrompt(npc.x, npc.y - 136 * s, '交谈 · ' + npc.name);
    } else if (near && near.kind === 'portal') {
      drawPrompt(hub.portal.x, hub.portal.y - 216, '入画闯关');
    }
    outlinedText('入画门', hub.portal.x, hub.portal.y + 64, '700 25px ' + FONT_INK, '#f2e7d0', 'rgba(0, 0, 0, 0.85)', 'center', 'middle', 4);
    outlinedText('走入此门，重历第一卷', hub.portal.x, hub.portal.y + 92, '600 12px ' + FONT_UI, 'rgba(143, 211, 199, 0.82)', 'rgba(0, 0, 0, 0.8)', 'center', 'middle', 3);
  }

  /* ------------------------------ 场景渲染入口 ------------------------------ */

  function drawBattle() {
    drawBattleBackground();
    drawTutorialHazard();
    drawDecals();
    for (let i = 0; i < enemies.length; i += 1) drawTelegraphGround(enemies[i]);
    if (boss) drawTelegraphGround(boss);
    if (run && run.cleared && run.boonChoiceTaken && run.doors && run.doors.length) {
      const positions = doorPositions();
      for (let i = 0; i < run.doors.length; i += 1) drawDoor(run.doors[i], positions[i]);
    }
    drawAfterimages();
    const list = [];
    if (player) list.push({ y: player.y, draw: drawPlayer });
    enemies.forEach((e) => list.push({ y: e.y, draw: () => drawEnemy(e) }));
    if (boss) list.push({ y: boss.y, draw: () => drawBoss(boss) });
    list.sort((a, b) => a.y - b.y);
    list.forEach((item) => item.draw());
    for (let i = 0; i < enemies.length; i += 1) drawTelegraphFlash(enemies[i]);
    if (boss) drawTelegraphFlash(boss);
    drawProjectiles();
    drawClouds();
    drawRings();
    drawBolts();
    drawSlashes();
    drawParryBursts();
    drawParticles();
    drawDamageTexts();
    drawBossWarning();
    drawBattlePrompts();
  }

  function drawHub() {
    drawHubBackground();
    drawPortal();
    const list = [];
    if (player) list.push({ y: player.y, draw: drawPlayer });
    hub.npcs.forEach((npc) => list.push({ y: npc.y, draw: () => drawNpc(npc) }));
    list.sort((a, b) => a.y - b.y);
    list.forEach((item) => item.draw());
    drawAfterimages();
    drawParticles();
    drawDamageTexts();
    drawHubLabels();
  }

  function render() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (shake > 0.3) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    if (mode === 'hub') drawHub();
    else if (mode === 'battle') drawBattle();
    else {
      ctx.fillStyle = '#05060a';
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
    if (screenFlash > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.5, screenFlash * 0.7);
      ctx.fillStyle = screenFlashColor;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  function isBlocking() {
    return mode === 'loading' || !ready || !!dialogue || !!modal;
  }

  function frame(ts) {
    window.requestAnimationFrame(frame);
    if (!lastFrameTs) lastFrameTs = ts;
    let dt = (ts - lastFrameTs) / 1000;
    lastFrameTs = ts;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0) fpsEma = fpsEma * 0.9 + (1 / dt) * 0.1;
    dt = Math.min(dt, 0.05);
    shake = Math.max(0, shake - dt * 60);
    screenFlash = Math.max(0, screenFlash - dt * 2.6);
    if (!isBlocking()) {
      if (hitstop > 0) {
        hitstop = Math.max(0, hitstop - dt);
      } else {
        time += dt;
        updateWorld(dt);
      }
    }
    render();
    updateHud();
  }

  /* ------------------------------ 事件绑定 ------------------------------ */

  function bindEvents() {
    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', (event) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = event.clientX - rect.left;
      mouse.y = event.clientY - rect.top;
      if (player && !player.attack && !player.dead && (mode === 'battle' || mode === 'hub')) {
        player.aim = Math.atan2(mouse.y - player.y, mouse.x - player.x);
      }
    });
    canvas.addEventListener('mousedown', (event) => {
      AudioFX.ensure();
      if (event.button === 0) {
        event.preventDefault();
        const rect = canvas.getBoundingClientRect();
        mouse.x = event.clientX - rect.left;
        mouse.y = event.clientY - rect.top;
        handleLeftDown();
      } else if (event.button === 2) {
        event.preventDefault();
        handleRightDown();
      }
    });
    window.addEventListener('contextmenu', (event) => event.preventDefault());
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', () => pressed.clear());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) lastFrameTs = 0;
    });
    document.addEventListener('click', (event) => {
      const btn = event.target.closest('button');
      if (btn) btn.blur();
    });
    btnChain.addEventListener('click', () => {
      AudioFX.ensure();
      toggleChainModal();
    });
    btnCompendium.addEventListener('click', () => {
      AudioFX.ensure();
      openInfoModal('compendium');
    });
    btnMute.addEventListener('click', () => {
      AudioFX.ensure();
      toggleMute();
    });
    if (btnSkipTutorial) {
      btnSkipTutorial.addEventListener('click', () => {
        AudioFX.ensure();
        if (tutorial && save.tutorialSeen) finishTutorial();
      });
    }
    dialogueLayerEl.addEventListener('click', (event) => {
      if (event.target.closest('#dlg-skip')) {
        event.stopPropagation();
        skipDialogue();
        return;
      }
      advanceDialogue();
    });
    dlgSkipEl.addEventListener('click', (event) => {
      event.stopPropagation();
      skipDialogue();
    });
    modalLayerEl.addEventListener('mousedown', (event) => {
      if (event.target === modalLayerEl && modal && modal.allowClose) closeModal();
    });
    modalCardEl.addEventListener('click', onModalClick);
  }

  /* ------------------------------ 启动 ------------------------------ */

  function readInlineStory() {
    const node = document.getElementById('story-inline');
    if (!node) throw new Error('缺少内联剧本');
    const text = String(node.textContent || '').trim();
    if (!text || text.indexOf('__STORY_JSON__') !== -1) throw new Error('内联剧本为空');
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.rooms)) throw new Error('内联剧本结构无效');
    return data;
  }

  async function fetchStoryWithTimeout(timeoutMs) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => {
      if (controller) controller.abort();
    }, timeoutMs);
    try {
      const res = await fetch('./docs/chapter1-story.json', {
        cache: 'no-store',
        signal: controller ? controller.signal : undefined,
      });
      const type = String(res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok) throw new Error('剧本请求失败 ' + res.status);
      if (type && type.indexOf('json') === -1 && type.indexOf('javascript') === -1 && type.indexOf('text/plain') === -1) {
        throw new Error('剧本类型异常 ' + type);
      }
      const data = await res.json();
      if (!data || !Array.isArray(data.rooms)) throw new Error('网络剧本结构无效');
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  const TUTORIAL_FALLBACK = {
    room: {
      id: 'tutorial_courtyard',
      name: '墨庐 · 试剑坪',
      subtitle: '出画前试手（首次必进，后续可跳过）',
      skipLabel: '直接出画',
    },
    steps: [
      {
        id: 'step_combo',
        goal: '左键连点打出完整三段挥斩，击碎墨偶',
        speaker: '阿砚',
        introLine: '先别急着往竹林冲！拿这具墨偶试手——左键连挥三下，看看你的剑意还在不在。',
        clearLine: '第三剑带出飞白了，手没生！',
      },
      {
        id: 'step_dash',
        goal: '在红圈预警落下前，按空格冲刺穿过',
        speaker: '阿砚',
        introLine: '记住，地上泛红圈就是杀招。别硬扛，按空格踏墨冲出去！',
        clearLine: '漂亮，闪得干脆。接下来才是保命的真本事。',
      },
      {
        id: 'step_parry',
        goal: '等沈老裱出刀闪金光时，按右键触发「破刃」弹反',
        speaker: '沈老裱',
        introLine: '看清楚我刀锋亮起金光那一瞬——普通劈砍挡不住杀招，只有右键迎击，才能「破刃」！',
        failHint: '慢了，别用左键硬拼。盯住金光，右键迎上去。',
        clearLine: '铛——好一记破刃！走吧，去竹林外径，别把命丢在外头。',
      },
    ],
  };

  function isValidTutorial(data) {
    return !!(data && data.room && data.room.id === 'tutorial_courtyard' && Array.isArray(data.steps) && data.steps.length === 3);
  }

  function readInlineTutorial() {
    const node = document.getElementById('tutorial-inline');
    if (!node) throw new Error('缺少内联试剑教学');
    const text = String(node.textContent || '').trim();
    if (!text || text.indexOf('__TUTORIAL_JSON__') !== -1) throw new Error('内联试剑教学为空');
    const data = JSON.parse(text);
    if (!isValidTutorial(data)) throw new Error('内联试剑教学结构无效');
    return data;
  }

  function loadTutorial() {
    try {
      return readInlineTutorial();
    } catch (inlineError) {
      if (window.console && console.warn) console.warn('内联试剑教学不可用，改用内置剧本', inlineError);
    }
    return TUTORIAL_FALLBACK;
  }

  async function loadStory() {
    try {
      return readInlineStory();
    } catch (inlineError) {
      if (window.console && console.warn) console.warn('内联剧本不可用，改走网络载入', inlineError);
    }
    const overHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';
    if (!overHttp) throw new Error('无法读取剧本');
    return fetchStoryWithTimeout(4000);
  }

  function reportMissingImages() {
    [['hero', IMG.hero], ['boss', IMG.boss], ['arena', IMG.arena]].forEach((entry) => {
      const img = entry[1];
      if (!img.complete || !img.naturalWidth) {
        if (window.console && console.error) console.error('图片载入失败或超时：' + entry[0], img.src);
      }
    });
  }

  async function init() {
    resize();
    try {
      STORY = await loadStory();
      TUTORIAL = loadTutorial();
    } catch (error) {
      loadingEl.innerHTML = '<span>剧本载入失败</span>';
      throw error;
    }
    save = loadSave();
    try { muted = window.localStorage.getItem(MUTE_KEY) === '1'; } catch (error) { /* 忽略 */ }
    AudioFX.setMuted(muted);
    await Promise.all([waitImage(IMG.hero), waitImage(IMG.boss), waitImage(IMG.arena)]);
    reportMissingImages();
    bindEvents();
    enterHub();
    loadingEl.classList.add('hidden');
    ready = true;
    window.__inkReady = true;
    window.requestAnimationFrame(frame);
    exposeDebugApi();
  }

  function snapshot() {
    const b = boss;
    return {
      ready: ready,
      mode: mode,
      time: time,
      roomId: run ? run.roomId : null,
      roomIndex: run ? run.roomIndex : null,
      cleared: run ? run.cleared : null,
      boonChoiceTaken: run ? run.boonChoiceTaken : null,
      flags: run ? Object.assign({}, run.flags) : null,
      modifiers: run ? Object.assign({}, run.modifiers) : null,
      eventResolved: run ? Object.assign({}, run.eventResolved) : null,
      doorType: run ? run.doorType : null,
      doors: run && run.doors ? run.doors.map((d) => ({ id: d.id, type: d.type, label: d.label, main: d.main })) : [],
      player: player ? {
        x: player.x, y: player.y, hp: player.hp, maxHp: player.maxHp, aim: player.aim,
        comboStep: player.combo.step,
        attacking: !!player.attack,
        attackSource: player.attack ? player.attack.source : null,
        attackStep: player.attack && player.attack.data ? (player.attack.data.step || null) : null,
        parryReady: player.counterReady,
        nextCrit: player.counter.nextCounterCrit,
        parryCount: player.counter.parryCount,
        dead: player.dead,
        invulnerable: time < player.invulnUntil,
        dashReady: time >= player.dash.readyAt,
      } : null,
      enemies: enemies.map((e) => ({
        id: e.id, type: e.type, name: e.name, x: e.x, y: e.y,
        hp: e.hp, maxHp: e.maxHp, armor: e.armor, maxArmor: e.maxArmor,
        state: e.state, hasTelegraph: !!e.telegraph,
        telegraph: e.telegraph ? { startedAt: e.telegraph.startedAt, window: e.telegraph.window, endsAt: e.telegraph.endsAt } : null,
        staggerUntil: e.staggerUntil,
      })),
      boss: b ? {
        x: b.x, y: b.y, hp: b.hp, maxHp: b.maxHp, phase: b.phase, state: b.state,
        hasTelegraph: !!b.telegraph,
        telegraph: b.telegraph ? { startedAt: b.telegraph.startedAt, window: b.telegraph.window, endsAt: b.telegraph.endsAt } : null,
        staggerUntil: b.staggerUntil, defeated: b.defeated, phase2Triggered: b.phase2Triggered,
      } : null,
      dialogue: dialogue ? {
        index: dialogue.index,
        total: dialogue.lines.length,
        mode: dialogue.mode,
        title: dialogue.title,
        speaker: (dialogue.lines[dialogue.index] || {}).speaker,
        text: (dialogue.lines[dialogue.index] || {}).text,
        leftLoaded: dlgImgLeftEl.complete && dlgImgLeftEl.naturalWidth > 0,
        rightLoaded: dlgImgRightEl.complete && dlgImgRightEl.naturalWidth > 0,
        leftVisible: !dlgImgLeftEl.classList.contains('hidden'),
        rightPortraitVisible: !dlgPortraitRightEl.classList.contains('hidden'),
        leftSrc: dlgImgLeftEl.getAttribute('src'),
        rightSrc: dlgImgRightEl.getAttribute('src'),
      } : null,
      modal: modal ? modal.type : null,
      boonChoices: boonChoices ? boonChoices.map((b) => ({ id: b.id, name: b.name, school: b.school, slot: b.slot, slotLabel: b.slotLabel })) : null,
      banner: lastBannerText,
      parryBubble: {
        visible: parryBubbleEl.classList.contains('show') && !parryBubbleEl.classList.contains('hidden'),
        text: parryBubbleTextEl.textContent,
      },
      save: {
        inkDew: save.inkDew, deaths: save.deaths, clears: save.clears,
        firstClear: save.firstClear, lastDeath: save.lastDeath,
        bossEncountered: save.bossEncountered,
        tutorialSeen: save.tutorialSeen,
        upgrades: Object.assign({}, save.upgrades),
        ownedBoons: Object.assign({}, save.ownedBoons),
      },
      chain: Object.assign({}, save.chain.slots),
      fx: {
        slashes: slashFx.length, rings: ringFx.length, bolts: boltFx.length,
        clouds: cloudFx.length, projectiles: projectiles.length, particles: particles.length,
        decals: decals.length, afterimages: afterimages.length, bursts: parryBurstFx.length,
      },
      fps: Math.round(fpsEma),
      tutorial: tutorial ? {
        stepIndex: tutorial.stepIndex,
        phase: tutorial.phase,
        stepId: TUTORIAL && TUTORIAL.steps[tutorial.stepIndex] ? TUTORIAL.steps[tutorial.stepIndex].id : null,
        skipVisible: !!(btnSkipTutorial && !btnSkipTutorial.classList.contains('hidden')),
        skipLabel: btnSkipTutorial ? btnSkipTutorial.textContent : '',
        hazard: tutorial.hazard ? { x: tutorial.hazard.x, y: tutorial.hazard.y, r: tutorial.hazard.r } : null,
      } : null,
      wave: {
        index: waveState.index,
        total: waveState.waves.length,
        pending: !!waveState.pendingAt,
      },
      images: {
        hero: IMG.hero.complete && IMG.hero.naturalWidth > 0,
        boss: IMG.boss.complete && IMG.boss.naturalWidth > 0,
        arena: IMG.arena.complete && IMG.arena.naturalWidth > 0,
        dialogueHero: dlgImgLeftEl.complete && dlgImgLeftEl.naturalWidth > 0,
        dialogueBoss: dlgImgRightEl.complete && dlgImgRightEl.naturalWidth > 0,
      },
      debug: { freezeEnemies: debugFreezeEnemies, godMode: godMode },
      dimensions: { W: W, H: H },
    };
  }

  function exposeDebugApi() {
    window.__inkDebug = {
      snapshot: snapshot,
      enterRoom: function (roomId, flags) {
        if (dialogue) {
          dialogue = null;
          dialogueLayerEl.classList.add('hidden');
        }
        if (modal) {
          modal = null;
          modalLayerEl.classList.add('hidden');
          modalCardEl.innerHTML = '';
        }
        run = CORE.createRunState((Date.now() & 0x7fffffff) + Math.floor(Math.random() * 1000));
        run.flags = Object.assign({}, flags || {});
        run.playerHp = null;
        runBossParryShown = false;
        enterRoom(roomId);
        return snapshot();
      },
      teleport: function (x, y) {
        if (!player) return false;
        player.x = Number(x) || 0;
        player.y = Number(y) || 0;
        clampEntity(player);
        return true;
      },
      placeEnemy: function (index, x, y) {
        const e = enemies[index];
        if (!e) return false;
        e.x = Number(x) || 0;
        e.y = Number(y) || 0;
        clampEntity(e);
        return true;
      },
      spawnEnemy: function (type, x, y) {
        if (mode !== 'battle' || !ENEMY_DEFS[type]) return null;
        return spawnEnemy(type, Number(x) || W * 0.7, Number(y) || H * 0.5);
      },
      freezeEnemies: function (value) {
        debugFreezeEnemies = !!value;
        return debugFreezeEnemies;
      },
      god: function (value) {
        godMode = !!value;
        return godMode;
      },
      freezeTime: function (seconds) {
        hitstop = Math.max(hitstop, Number(seconds) || 0);
        return hitstop;
      },
      unfreeze: function () {
        hitstop = 0;
        return hitstop;
      },
      forceTelegraph: function (index) {
        const target = index === 'boss' ? boss : enemies[index];
        if (!target || target.defeated || target.dead) return false;
        target.telegraph = CORE.createTelegraph(time, CORE.computeMetaStats(save).parryWindow);
        target.state = 'telegraph';
        target.attackType = 'slash';
        target.attackDir = Math.atan2(player.y - target.y, player.x - target.x);
        target.aim = target.attackDir;
        if (target === boss) target.attackRange = 190;
        return true;
      },
      damageBoss: function (amount) {
        if (!boss || boss.defeated) return false;
        applyDamage(boss, Math.max(1, Number(amount) || 1), { freeze: 0, blood: false, silentText: true });
        return true;
      },
      damageEnemy: function (index, amount) {
        const target = enemies[index];
        if (!target) return false;
        applyDamage(target, Math.max(1, Number(amount) || 1), { freeze: 0, blood: false, silentText: true });
        return true;
      },
      grantBoon: function (boonId) {
        const res = CORE.pickBoon(save, boonId);
        save = res.save;
        if (player) player.chain = save.chain;
        persist();
        updateHud();
        return { level: res.level, slot: res.slot, upgraded: res.upgraded };
      },
      setFlags: function (flags) {
        if (!run) return false;
        run.flags = Object.assign({}, run.flags, flags || {});
        return Object.assign({}, run.flags);
      },
      setPlayerHp: function (hp) {
        if (!player) return false;
        player.hp = clamp(Number(hp) || 1, 1, player.maxHp);
        return player.hp;
      },
      skipDialogue: function () {
        if (dialogue) skipDialogue();
        return snapshot();
      },
      enterHub: function () {
        enterHub();
        return snapshot();
      },
      openEvent: function (eventId) {
        if (mode !== 'battle' || !player) return false;
        const ev = STORY.events.find((item) => item.id === eventId);
        if (!ev) return false;
        pendingEvent = null;
        pendingEventAt = 0;
        openEventModal(ev);
        return true;
      },
      resetSave: function () {
        save = CORE.createSave();
        persist();
        debugFreezeEnemies = false;
        godMode = false;
        enterHub();
        return snapshot();
      },
      addDew: function (amount) {
        save = CORE.addInkDew(save, Number(amount) || 0);
        persist();
        updateHud();
        return save.inkDew;
      },
      killAll: function () {
        waveState.finishAll = true;
        waveState.pendingAt = 0;
        enemies.slice().forEach((e) => applyDamage(e, 99999, { freeze: 0, blood: false, silentText: true }));
        return snapshot();
      },
      killWave: function () {
        enemies.slice().forEach((e) => applyDamage(e, 99999, { freeze: 0, blood: false, silentText: true }));
        return snapshot();
      },
      startTutorial: function () {
        run = CORE.createRunState((Date.now() & 0x7fffffff) + Math.floor(Math.random() * 1000));
        runBossParryShown = false;
        run.playerHp = null;
        enterTutorial();
        return snapshot();
      },
      skipTutorial: function () {
        if (tutorial) finishTutorial();
        return snapshot();
      },
      stressFx: function () {
        for (let i = 0; i < 180; i += 1) spawnSparks(W * 0.5, H * 0.5, '#ffd27a', 4);
        for (let i = 0; i < 40; i += 1) spawnBlood(W * 0.4 + i, H * 0.55, 0.4, 8);
        for (let i = 0; i < 16; i += 1) {
          addSlashFx({
            start: time,
            duration: 1.4,
            x: W * 0.42 + i * 8,
            y: H * 0.48,
            dir: i * 0.2,
            radius: 110,
            thickness: 36,
          });
          addAfterimage(W * 0.35 + i * 10, H * 0.52, 0.3, i % 2 ? 'dash' : 'shadow');
          addRing(W * 0.5, H * 0.5, { from: 20, to: 160, duration: 1.2, color: '#ffd27a' });
        }
        for (let i = 0; i < 6; i += 1) {
          parryBurstFx.push({
            x: W * 0.48 + i * 12,
            y: H * 0.46,
            start: time,
            duration: 1.1,
            seed: i * 17,
          });
        }
        trimFx(parryBurstFx, FX_CAP.bursts);
        return snapshot();
      },
      audio: function () { return { muted: AudioFX.isMuted() }; },
    };
  }

  window.__inkBootStarted = true;
  const bootWatch = setTimeout(() => {
    if (window.__inkReady) return;
    const text = loadingEl ? String(loadingEl.textContent || '') : '';
    if (text.indexOf('失败') === -1 && text.indexOf('超时') === -1) {
      if (loadingEl) {
        loadingEl.classList.remove('hidden');
        loadingEl.innerHTML = '<span>载入超时 · 请刷新重试</span>';
      }
    }
    if (window.console && console.error) console.error('残卷孤剑载入超时');
  }, 8000);

  init().then(() => {
    clearTimeout(bootWatch);
  }).catch((error) => {
    clearTimeout(bootWatch);
    if (window.console && console.error) console.error(error);
    loadingEl.classList.remove('hidden');
    loadingEl.innerHTML = '<span>载入失败 · 请检查文件</span>';
  });
})();
