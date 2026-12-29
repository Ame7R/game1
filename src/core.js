/*!
 * 《残卷孤剑：第一章·残卷试剑》核心纯逻辑
 * 双端导出：浏览器挂载 window.InkCore，Node 环境 module.exports
 * 不依赖 DOM / 计时器 / 网络，所有随机均可用种子复现。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.InkCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = '1.0.0';

  /* ------------------------------------------------------------------ *
   * 基础工具
   * ------------------------------------------------------------------ */

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function round(value, digits) {
    const factor = Math.pow(10, digits == null ? 2 : digits);
    return Math.round(value * factor) / factor;
  }

  function hashString(text) {
    let hash = 2166136261;
    const input = String(text);
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function mulberry32(seed) {
    let state = (typeof seed === 'number' ? seed : hashString(seed)) >>> 0;
    return function random() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function deepClone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }

  function shuffle(list, random) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  /* ------------------------------------------------------------------ *
   * 三段挥斩
   * ------------------------------------------------------------------ */

  const COMBO_RESET_WINDOW = 0.7;

  const COMBO_STEPS = [
    Object.freeze({
      step: 1,
      name: '右斜斩',
      kind: 'rightSlash',
      windup: 0.055,
      active: 0.085,
      recovery: 0.16,
      total: 0.3,
      damage: 12,
      radius: 98,
      arcDeg: 124,
      arcStart: -1.08,
      arcEnd: 1.08,
      thickness: 40,
      lunge: 64,
      knockback: 150,
      freeze: 0.05,
      inkColor: '#0b0c10',
      accentColor: '#d8392b',
      edgeColor: '#b78cff',
      brushSeed: 11,
    }),
    Object.freeze({
      step: 2,
      name: '左回斩',
      kind: 'leftSlash',
      windup: 0.06,
      active: 0.09,
      recovery: 0.17,
      total: 0.32,
      damage: 15,
      radius: 112,
      arcDeg: 146,
      arcStart: 1.16,
      arcEnd: -1.16,
      thickness: 46,
      lunge: 58,
      knockback: 180,
      freeze: 0.05,
      inkColor: '#090a0d',
      accentColor: '#c9271f',
      edgeColor: '#a88bff',
      brushSeed: 23,
    }),
    Object.freeze({
      step: 3,
      name: '大回旋重斩',
      kind: 'whirlSlash',
      windup: 0.09,
      active: 0.12,
      recovery: 0.24,
      total: 0.45,
      damage: 27,
      radius: 135,
      arcDeg: 272,
      arcStart: -2.35,
      arcEnd: 2.35,
      thickness: 62,
      lunge: 82,
      knockback: 300,
      freeze: 0.05,
      inkColor: '#06070a',
      accentColor: '#e0452a',
      edgeColor: '#d6b25f',
      brushSeed: 37,
    }),
  ];

  function createCombatState() {
    return { step: 0, lastAttackAt: -999, attacks: 0 };
  }

  function getComboStep(step) {
    return COMBO_STEPS[clamp(Number(step) || 1, 1, COMBO_STEPS.length) - 1];
  }

  /**
   * 按下左键：0.7 秒内连按推进 1→2→3，断档或三段打完后回到第 1 段。
   * 返回本次应打出的招式（不修改外部计时）。
   */
  function pressAttack(state, now) {
    if (!state) throw new Error('pressAttack 需要战斗状态');
    const time = Number(now) || 0;
    const canChain =
      state.step > 0 &&
      state.step < COMBO_STEPS.length &&
      time - state.lastAttackAt <= COMBO_RESET_WINDOW;
    const step = canChain ? state.step + 1 : 1;
    state.step = step;
    state.lastAttackAt = time;
    state.attacks = (state.attacks || 0) + 1;
    const data = getComboStep(step);
    return Object.assign({}, data, {
      serial: state.attacks,
      chained: canChain,
      startedAt: time,
    });
  }

  function resetCombo(state) {
    state.step = 0;
    state.lastAttackAt = -999;
    return state;
  }

  /** 当前时间下这一刀是否已经打完，可接下一段。 */
  function isComboReady(attack, now) {
    return !attack || now >= attack.startedAt + attack.total;
  }

  /* ------------------------------------------------------------------ *
   * 破刃（拼刀）与反击
   * ------------------------------------------------------------------ */

  const PARRY = Object.freeze({
    window: 0.35,
    freeze: 0.07,
    stagger: 1.5,
    hitFreeze: 0.05,
    counterCritMultiplier: 2,
    critMultiplier: 1.75,
    baseCritChance: 0.05,
  });

  const DASH = Object.freeze({
    duration: 0.18,
    speed: 920,
    invulnerable: 0.24,
    cooldown: 0.6,
  });

  const DASH_STRIKE = Object.freeze({
    name: '冲刺斩',
    kind: 'dashStrike',
    windup: 0.04,
    active: 0.1,
    total: 0.28,
    damage: 18,
    radius: 182,
    arcDeg: 30,
    thickness: 34,
    lunge: 232,
    knockback: 220,
    freeze: 0.05,
    inkColor: '#08090c',
    accentColor: '#e0452a',
    edgeColor: '#a88bff',
  });

  /** 所有敌人和 Boss 出手前的金红预警窗。 */
  function createTelegraph(now, window) {
    const time = Number(now) || 0;
    const span = window == null ? PARRY.window : window;
    return {
      startedAt: time,
      window: span,
      endsAt: time + span,
      parryDeadline: time + span,
    };
  }

  function canParry(telegraph, now) {
    if (!telegraph) return false;
    const start = telegraph.startedAt;
    const span = telegraph.window == null ? PARRY.window : telegraph.window;
    if (typeof start !== 'number') return false;
    const time = Number(now) || 0;
    return time >= start && time <= start + span;
  }

  /** 破刃只接受右键与 J/K/F，左键永远不能触发。 */
  function isParryInput(kind) {
    const key = String(kind || '').toLowerCase();
    return key === 'right' || key === 'j' || key === 'k' || key === 'f';
  }

  /**
   * 单纯判定破刃是否命中预警窗。
   */
  function resolveParry(telegraph, now) {
    if (!canParry(telegraph, now)) {
      return { success: false, freeze: 0, stagger: 0, nextCounterCrit: false };
    }
    return {
      success: true,
      freeze: PARRY.freeze,
      stagger: PARRY.stagger,
      nextCounterCrit: true,
      at: Number(now) || 0,
    };
  }

  function createDuelistState() {
    return { nextCounterCrit: false, parryCount: 0, lastParryAt: -999 };
  }

  function isStaggered(enemy, now) {
    return !!enemy && typeof enemy.staggerUntil === 'number' && enemy.staggerUntil > now;
  }

  /**
   * 破刃成功：玩家获得“下一次反击必暴击”，敌人破防僵直 1.5s。
   * enemy 需带 telegraph（由 createTelegraph 生成）。
   */
  function applyParrySuccess(playerState, enemyState, now) {
    const time = Number(now) || 0;
    const telegraph = enemyState && enemyState.telegraph;
    const result = resolveParry(telegraph, time);
    if (!result.success) {
      return Object.assign({}, result, { playerState: playerState, enemyState: enemyState });
    }
    playerState.nextCounterCrit = true;
    playerState.parryCount = (playerState.parryCount || 0) + 1;
    playerState.lastParryAt = time;
    if (enemyState) {
      enemyState.telegraph = null;
      enemyState.staggerUntil = time + result.stagger;
      enemyState.state = 'stagger';
    }
    return Object.assign({}, result, { playerState: playerState, enemyState: enemyState });
  }

  /**
   * 对僵直中的敌人打出反击。破刃后的下一击必定暴击并消耗该标记。
   * rng 默认恒为 1（不额外随机暴击），便于单测稳定。
   */
  function resolveCounterAttack(playerState, enemyState, now, baseDamage, options) {
    const opts = options || {};
    const time = Number(now) || 0;
    if (!isStaggered(enemyState, time)) {
      return { counter: false, isCrit: false, damage: 0, guaranteed: false, multiplier: 1 };
    }
    const guaranteed = !!playerState.nextCounterCrit;
    const rng = typeof opts.rng === 'function' ? opts.rng : function () { return 1; };
    const critChance = opts.critChance == null ? PARRY.baseCritChance : opts.critChance;
    const isCrit = guaranteed || rng() < critChance;
    const multiplier = isCrit
      ? (guaranteed ? PARRY.counterCritMultiplier : PARRY.critMultiplier)
      : 1;
    if (guaranteed) playerState.nextCounterCrit = false;
    playerState.lastCounterAt = time;
    return {
      counter: true,
      isCrit: isCrit,
      damage: baseDamage * multiplier,
      guaranteed: guaranteed,
      multiplier: multiplier,
    };
  }

  function createDashState() {
    return { readyAt: 0, activeUntil: 0, invulnerableUntil: 0, direction: null };
  }

  function startDash(state, now, direction) {
    const time = Number(now) || 0;
    if (!state || time < (state.readyAt || 0)) return null;
    state.readyAt = time + DASH.cooldown;
    state.activeUntil = time + DASH.duration;
    state.invulnerableUntil = time + DASH.invulnerable;
    state.direction = direction || { x: 1, y: 0 };
    return {
      startedAt: time,
      activeUntil: state.activeUntil,
      invulnerableUntil: state.invulnerableUntil,
      direction: state.direction,
      strike: Object.assign({}, DASH_STRIKE, { startedAt: time }),
    };
  }

  function isInvulnerable(state, now) {
    return !!state && now < (state.invulnerableUntil || 0);
  }

  /* ------------------------------------------------------------------ *
   * 四派宗师赐福与三槽招式链
   * ------------------------------------------------------------------ */

  const SLOT_IDS = Object.freeze(['combo3', 'dash', 'parryCounter']);

  const SLOT_LABELS = Object.freeze({
    combo3: '普攻第三段',
    dash: '冲刺斩',
    parryCounter: '破刃反击',
  });

  const MAX_BOON_LEVEL = 3;

  const SCHOOL_STYLES = Object.freeze({
    破军: { color: '#e6b45a', glow: 'rgba(230,180,90,0.55)' },
    飞鸿: { color: '#bfe3e8', glow: 'rgba(191,227,232,0.5)' },
    墨毒: { color: '#8fbf6a', glow: 'rgba(143,191,106,0.5)' },
    玄影: { color: '#b68cff', glow: 'rgba(182,140,255,0.5)' },
  });

  const BOONS = Object.freeze([
    Object.freeze({
      id: 'pojun_cleave', school: '破军', name: '断岳剑气', slot: 'combo3',
      desc: '普攻末段劈出穿透巨型剑气，沿途裂甲。',
      effect: Object.freeze({ kind: 'giantWave', damageMult: 1.0, radius: 230, width: 84, speed: 620, pierce: true }),
    }),
    Object.freeze({
      id: 'pojun_ram', school: '破军', name: '破阵突刺', slot: 'dash',
      desc: '冲刺斩突进更远，并将沿途敌人震退。',
      effect: Object.freeze({ kind: 'shatterDash', damageMult: 0.45, length: 86, knockback: 280 }),
    }),
    Object.freeze({
      id: 'pojun_quake', school: '破军', name: '崩山反震', slot: 'parryCounter',
      desc: '破刃反击震出金色冲击波，再次撼动周围敌人。',
      effect: Object.freeze({ kind: 'quakeBurst', damage: 18, radius: 150 }),
    }),
    Object.freeze({
      id: 'feihong_rain', school: '飞鸿', name: '穿云剑雨', slot: 'combo3',
      desc: '普攻末段追加三道追风飞鸿刃。',
      effect: Object.freeze({ kind: 'windBlades', count: 3, damage: 8, speed: 720 }),
    }),
    Object.freeze({
      id: 'feihong_step', school: '飞鸿', name: '飞鸿踏雪', slot: 'dash',
      desc: '冲刺斩留下一缕追风剑气，自行斩击近敌。',
      effect: Object.freeze({ kind: 'galeAfterimage', damage: 10, radius: 120 }),
    }),
    Object.freeze({
      id: 'feihong_counter', school: '飞鸿', name: '借风反斩', slot: 'parryCounter',
      desc: '破刃反击借风再斩，扩大斩击范围。',
      effect: Object.freeze({ kind: 'windBurst', damage: 14, radius: 150 }),
    }),
    Object.freeze({
      id: 'modu_splash', school: '墨毒', name: '蚀骨墨溅', slot: 'combo3',
      desc: '普攻末段溅出墨毒，持续蚀血。',
      effect: Object.freeze({ kind: 'poisonSplash', damage: 6, radius: 125, poison: 4 }),
    }),
    Object.freeze({
      id: 'modu_echo', school: '墨毒', name: '墨毒残影', slot: 'dash',
      desc: '冲刺斩留下墨毒残影，片刻后炸裂。',
      effect: Object.freeze({ kind: 'poisonEcho', damage: 16, radius: 115, delay: 0.4 }),
    }),
    Object.freeze({
      id: 'modu_nova', school: '墨毒', name: '腐墨瘴', slot: 'parryCounter',
      desc: '破刃反击引爆一圈墨毒瘴气。',
      effect: Object.freeze({ kind: 'poisonNova', damage: 10, radius: 165, poison: 6 }),
    }),
    Object.freeze({
      id: 'xuanying_shadow', school: '玄影', name: '追魂残影', slot: 'combo3',
      desc: '普攻末段追加一道残影追斩。',
      effect: Object.freeze({ kind: 'shadowFollow', damage: 14, delay: 0.18 }),
    }),
    Object.freeze({
      id: 'xuanying_double', school: '玄影', name: '玄影双刺', slot: 'dash',
      desc: '冲刺斩后残影返身补刺。',
      effect: Object.freeze({ kind: 'shadowDouble', damage: 12 }),
    }),
    Object.freeze({
      id: 'xuanying_thunder', school: '玄影', name: '紫金落雷', slot: 'parryCounter',
      desc: '破刃反击引下紫金落雷，轰击破防之敌。',
      effect: Object.freeze({ kind: 'thunder', damage: 30, radius: 135 }),
    }),
  ]);

  const BOON_MAP = BOONS.reduce(function (map, boon) {
    map[boon.id] = boon;
    return map;
  }, {});

  function resolveBoon(boonOrId) {
    if (boonOrId && typeof boonOrId === 'object') {
      return BOON_MAP[boonOrId.id] || (boonOrId.id ? boonOrId : null);
    }
    return BOON_MAP[boonOrId] || null;
  }

  function createMoveChain() {
    return { slots: { combo3: null, dash: null, parryCounter: null } };
  }

  function cloneChain(chain) {
    return deepClone(chain || createMoveChain());
  }

  function getEquippedBoon(chain, slotId) {
    if (!chain || !chain.slots) return null;
    return chain.slots[slotId] || null;
  }

  function makeBoonInstance(def, level, extra) {
    return Object.assign({
      id: def.id,
      school: def.school,
      name: def.name,
      desc: def.desc,
      level: clamp(Number(level) || 1, 1, MAX_BOON_LEVEL),
      effect: deepClone(def.effect),
    }, extra || {});
  }

  function scaleEffect(effect, level) {
    const lv = clamp(Number(level) || 1, 1, MAX_BOON_LEVEL);
    const out = deepClone(effect || {});
    if (lv > 1) {
      const damageMul = 1 + 0.5 * (lv - 1);
      ['damage', 'damageMult', 'poison'].forEach(function (key) {
        if (typeof out[key] === 'number') out[key] = round(out[key] * damageMul, 2);
      });
      ['radius', 'width', 'length'].forEach(function (key) {
        if (typeof out[key] === 'number') out[key] = Math.round(out[key] + 10 * (lv - 1));
      });
      if (typeof out.count === 'number') out.count += lv - 1;
    }
    out.level = lv;
    return out;
  }

  /**
   * 将赐福装入招式链。
   * - 同一条赐福已存在：升一级（最高 3 级），并保持/移动到指定槽位。
   * - 槽位已有别的赐福：替换（被替换的赐福仍保留在 save.ownedBoons 中）。
   */
  function installBoon(chain, boonOrId, slotId) {
    const def = resolveBoon(boonOrId);
    if (!def) throw new Error('未知的宗师赐福：' + boonOrId);
    const target = slotId || def.slot;
    if (SLOT_IDS.indexOf(target) === -1) throw new Error('未知的招式槽位：' + target);
    const next = cloneChain(chain);
    let existingSlot = null;
    SLOT_IDS.forEach(function (slot) {
      if (next.slots[slot] && next.slots[slot].id === def.id) existingSlot = slot;
    });
    if (existingSlot) {
      const upgraded = next.slots[existingSlot];
      upgraded.level = clamp((upgraded.level || 1) + 1, 1, MAX_BOON_LEVEL);
      if (existingSlot !== target) {
        next.slots[existingSlot] = null;
        next.slots[target] = upgraded;
      }
      return next;
    }
    next.slots[target] = makeBoonInstance(def, 1);
    return next;
  }

  /** 直接指定等级放入槽位（读档/手动调整槽位时使用）。 */
  function assignBoon(chain, slotId, boonId, level) {
    const def = resolveBoon(boonId);
    if (!def) throw new Error('未知的宗师赐福：' + boonId);
    if (SLOT_IDS.indexOf(slotId) === -1) throw new Error('未知的招式槽位：' + slotId);
    const next = cloneChain(chain);
    SLOT_IDS.forEach(function (slot) {
      if (slot !== slotId && next.slots[slot] && next.slots[slot].id === def.id) {
        next.slots[slot] = null;
      }
    });
    next.slots[slotId] = makeBoonInstance(def, level || 1);
    return next;
  }

  function unequipSlot(chain, slotId) {
    if (SLOT_IDS.indexOf(slotId) === -1) throw new Error('未知的招式槽位：' + slotId);
    const next = cloneChain(chain);
    next.slots[slotId] = null;
    return next;
  }

  /**
   * 结算某个触发槽实际生效的赐福效果。
   * guaranteedCrit：破刃反击槽在敌人僵直时必暴击。
   */
  function resolveSlot(chain, slotId, context) {
    const ctx = context || {};
    const inst = getEquippedBoon(chain, slotId);
    if (!inst) {
      return { active: false, slotId: slotId, kind: null, effect: null, guaranteedCrit: false };
    }
    const effect = scaleEffect(inst.effect, inst.level);
    return {
      active: true,
      slotId: slotId,
      id: inst.id,
      name: inst.name,
      school: inst.school,
      level: inst.level,
      kind: effect.kind,
      effect: effect,
      guaranteedCrit: slotId === 'parryCounter' && !!ctx.staggered,
    };
  }

  /**
   * 四派宗师三选一：三次机会来自三所不同师门，种子固定结果稳定。
   * options.story 可选，用于附带宗师台词。
   */
  function rollBoonChoices(seed, options) {
    const opts = options || {};
    const random = mulberry32(typeof seed === 'number' ? seed : hashString(seed == null ? 'ink' : String(seed)));
    const schools = ['破军', '飞鸿', '墨毒', '玄影'];
    const pickedSchools = shuffle(schools, random).slice(0, 3);
    const pickedSlots = shuffle(SLOT_IDS.slice(), random);
    const story = opts.story || null;
    return pickedSchools.map(function (school, index) {
      const pool = BOONS.filter(function (boon) {
        return boon.school === school && boon.slot === pickedSlots[index];
      });
      const def = pool[0];
      let master = null;
      if (story && Array.isArray(story.masters)) {
        master = story.masters.find(function (item) { return item.school === school; }) || null;
      }
      let masterLine = '';
      if (master && Array.isArray(master.boonLines) && master.boonLines.length) {
        masterLine = master.boonLines[Math.floor(random() * master.boonLines.length)];
      }
      return {
        id: def.id,
        school: def.school,
        name: def.name,
        desc: def.desc,
        slot: def.slot,
        slotLabel: SLOT_LABELS[def.slot],
        effect: deepClone(def.effect),
        master: master ? master.name : '',
        masterTitle: master ? master.title : '',
        masterLine: masterLine,
      };
    });
  }

  /* ------------------------------------------------------------------ *
   * 房间、选门、奇遇
   * ------------------------------------------------------------------ */

  const DOOR_TYPES = Object.freeze({
    event: { label: '奇遇', desc: '门后墨气翻涌，似有旧事待人。', accent: '#8fd3c7' },
    elite: { label: '精锐', desc: '门后杀意沉凝，有硬茬把守。', accent: '#e6b45a' },
    heal: { label: '回春', desc: '门缝透出温润墨香，可养气血。', accent: '#9fd08a' },
    boss: { label: '终关', desc: '亭中长刀横陈，此去无回。', accent: '#d85043' },
  });

  const NEXT_ROOM_MAIN_TYPE = Object.freeze({
    broken_bridge: 'event',
    stele_graveyard: 'elite',
    ink_pavilion: 'boss',
  });

  function getRoomById(story, roomId) {
    if (!story || !Array.isArray(story.rooms)) return null;
    return story.rooms.find(function (room) { return room.id === roomId; }) || null;
  }

  function getRoomIndex(story, roomId) {
    if (!story || !Array.isArray(story.rooms)) return -1;
    return story.rooms.findIndex(function (room) { return room.id === roomId; });
  }

  function getNextRoom(story, roomId) {
    const index = getRoomIndex(story, roomId);
    if (index < 0 || !story.rooms[index + 1]) return null;
    return story.rooms[index + 1];
  }

  function getRoomEvent(story, roomId) {
    if (!story || !Array.isArray(story.events)) return null;
    return story.events.find(function (event) { return event.room === roomId; }) || null;
  }

  function createRunState(seed) {
    return {
      seed: seed == null ? 1 : seed,
      roomIndex: 0,
      roomId: 'bamboo_path',
      cleared: false,
      flags: {},
      eventResolved: {},
      modifiers: { damageMult: 1, critChance: PARRY.baseCritChance },
      doors: [],
      doorType: null,
      clearedRooms: [],
      boonChoiceTaken: false,
    };
  }

  function cloneRun(run) {
    return deepClone(run || createRunState());
  }

  function doorLabel(story, nextRoom, type) {
    if (type === 'event') {
      const event = getRoomEvent(story, nextRoom.id);
      return '奇遇 · ' + (event ? event.title : nextRoom.name);
    }
    if (type === 'elite') return '精锐 · ' + nextRoom.name;
    if (type === 'heal') return '回春 · 墨池';
    if (type === 'boss') return '终关 · ' + nextRoom.name;
    return nextRoom.name;
  }

  /**
   * 清房后的两扇门：一扇必为下一房主类型（奇遇/精锐/终关），
   * 另一扇从其余类型（含回春）中按种子抽取，两扇门通向同一间下一房。
   */
  function generateDoorOptions(story, nextRoomId, seed) {
    const nextRoom = getRoomById(story, nextRoomId);
    if (!nextRoom) return [];
    const mainType = NEXT_ROOM_MAIN_TYPE[nextRoom.id] || 'event';
    const pool = ['event', 'elite', 'heal'].filter(function (type) { return type !== mainType; });
    const random = mulberry32(hashString(nextRoom.id + ':' + String(seed == null ? 1 : seed) + ':doors'));
    const altType = pool[Math.floor(random() * pool.length)];
    const types = shuffle([mainType, altType], random);
    return types.map(function (type, index) {
      const style = DOOR_TYPES[type];
      return {
        id: 'door-' + type,
        index: index,
        type: type,
        typeLabel: style.label,
        label: doorLabel(story, nextRoom, type),
        description: style.desc,
        accent: style.accent,
        nextRoomId: nextRoom.id,
        roomName: nextRoom.name,
        main: type === mainType,
      };
    });
  }

  function completeRoom(run, story) {
    const next = cloneRun(run);
    if (next.cleared) return next;
    next.cleared = true;
    if (next.clearedRooms.indexOf(next.roomId) === -1) next.clearedRooms.push(next.roomId);
    const nextRoom = getNextRoom(story, next.roomId);
    next.doors = nextRoom
      ? generateDoorOptions(story, nextRoom.id, Number(next.seed) + next.clearedRooms.length * 17)
      : [];
    return next;
  }

  function markBoonChoiceTaken(run) {
    const next = cloneRun(run);
    next.boonChoiceTaken = true;
    return next;
  }

  function enterNextRoom(run, story, doorId) {
    const next = cloneRun(run);
    const door = (next.doors || []).find(function (item) { return item.id === doorId; });
    if (!door) return null;
    next.roomIndex = getRoomIndex(story, door.nextRoomId);
    next.roomId = door.nextRoomId;
    next.cleared = false;
    next.doors = [];
    next.doorType = door.type;
    next.boonChoiceTaken = false;
    next.doorBonus = door.type;
    return next;
  }

  const EVENT_EFFECTS = Object.freeze({
    shield_painter: { healPct: 0.35 },
    take_ink: { hpLoss: 15, inkDew: 30, damageMult: 0.05 },
    wipe_moss: { damageMult: 0.1, critChance: 0.05 },
    shatter_stele: { critChance: 0.15 },
  });

  /**
   * 结算奇遇分支：写入 read_name / broke_stele 等标记，并返回本局增益。
   */
  function resolveEventChoice(story, eventId, choiceId, run) {
    const next = cloneRun(run);
    const event = story && Array.isArray(story.events)
      ? story.events.find(function (item) { return item.id === eventId; })
      : null;
    if (!event) return { ok: false, reason: 'unknown_event', run: next };
    const choice = (event.choices || []).find(function (item) { return item.id === choiceId; });
    if (!choice) return { ok: false, reason: 'unknown_choice', run: next, event: event };
    const effects = Object.assign({}, EVENT_EFFECTS[choice.id] || {});
    if (choice.flag) {
      next.flags[choice.flag] = true;
      effects.flag = choice.flag;
    }
    if (effects.damageMult) next.modifiers.damageMult = round(next.modifiers.damageMult + effects.damageMult, 3);
    if (effects.critChance) next.modifiers.critChance = round(next.modifiers.critChance + effects.critChance, 3);
    next.eventResolved[event.id] = choice.id;
    return {
      ok: true,
      run: next,
      event: event,
      choice: choice,
      effects: effects,
      flag: choice.flag || null,
      resultText: choice.resultText || '',
    };
  }

  /* ------------------------------------------------------------------ *
   * 墨庐对白路由与 Boss 战前对白
   * ------------------------------------------------------------------ */

  const DEATH_TO_KEY = Object.freeze({
    mob: 'death_mob',
    boss_p1: 'death_boss_p1',
    boss_p2: 'death_boss_p2',
  });

  function getHubDialogueKey(save) {
    if (!save) return 'first_run';
    if (save.firstClear) return 'after_first_clear';
    return DEATH_TO_KEY[save.lastDeath] || 'first_run';
  }

  function getHubDialogue(story, npcId, save) {
    const hub = story && story.hub;
    const npc = hub && Array.isArray(hub.npcs)
      ? hub.npcs.find(function (item) { return item.id === npcId; })
      : null;
    if (!npc) return null;
    const key = getHubDialogueKey(save);
    const lines = (npc.dialogues && (npc.dialogues[key] || npc.dialogues.first_run)) || [];
    return { key: key, npc: npc, lines: lines };
  }

  function getBossPreFightSource(save, flags) {
    const mark = flags || {};
    if (mark.read_name) return 'flag_read_name';
    if (mark.broke_stele) return 'flag_broke_stele';
    if (save && save.bossEncountered) return 'repeat_encounter';
    return 'first_encounter';
  }

  function getBossPreFightLines(story, save, flags) {
    const source = getBossPreFightSource(save, flags);
    const preFight = story && story.boss && story.boss.preFight;
    return {
      source: source,
      lines: (preFight && preFight[source]) || [],
    };
  }

  function getBossPhase2Line(story) {
    return (story && story.boss && story.boss.phase2Line) || null;
  }

  function getBossParryLine(story) {
    return (story && story.boss && story.boss.parryLine) || null;
  }

  function getBossDefeatLine(story) {
    return (story && story.boss && story.boss.playerDefeatLine) || null;
  }

  function getBossEndingLines(story) {
    return (story && story.boss && Array.isArray(story.boss.bossDefeat) ? story.boss.bossDefeat : []);
  }

  function getBossPhase(hp, maxHp) {
    if (!maxHp || maxHp <= 0) return 1;
    return hp / maxHp <= 0.5 ? 2 : 1;
  }

  /* ------------------------------------------------------------------ *
   * 墨庐局外成长与存档
   * ------------------------------------------------------------------ */

  const META_UPGRADES = Object.freeze({
    hp: Object.freeze({
      id: 'hp', label: '裱骨 · 气血', desc: '每级气血上限 +14',
      baseCost: 28, costStep: 14, maxLevel: 5, perLevel: 14,
    }),
    attack: Object.freeze({
      id: 'attack', label: '研墨 · 锋芒', desc: '每级攻击 +8%',
      baseCost: 32, costStep: 18, maxLevel: 5, perLevel: 0.08,
    }),
    parry: Object.freeze({
      id: 'parry', label: '补画 · 心眼', desc: '每级破刃窗 +0.02 秒',
      baseCost: 36, costStep: 20, maxLevel: 4, perLevel: 0.02,
    }),
  });

  function createSave() {
    return {
      version: 1,
      inkDew: 0,
      deaths: 0,
      clears: 0,
      firstClear: false,
      lastDeath: null,
      bossEncountered: false,
      tutorialSeen: false,
      upgrades: { hp: 0, attack: 0, parry: 0 },
      ownedBoons: {},
      chain: createMoveChain(),
      totalKills: 0,
    };
  }

  function markTutorialSeen(save) {
    const next = cloneSave(save);
    next.tutorialSeen = true;
    return next;
  }

  function cloneSave(save) {
    return deepClone(save || createSave());
  }

  /** 读取存档时补齐字段并清洗异常值（跨版本兼容）。 */
  function normalizeSave(raw) {
    const base = createSave();
    if (!raw || typeof raw !== 'object') return base;
    const save = Object.assign(base, deepClone(raw));
    save.inkDew = Math.max(0, Math.floor(Number(save.inkDew) || 0));
    save.deaths = Math.max(0, Math.floor(Number(save.deaths) || 0));
    save.clears = Math.max(0, Math.floor(Number(save.clears) || 0));
    save.totalKills = Math.max(0, Math.floor(Number(save.totalKills) || 0));
    save.firstClear = !!save.firstClear;
    save.bossEncountered = !!save.bossEncountered;
    save.tutorialSeen = !!save.tutorialSeen;
    save.lastDeath = DEATH_TO_KEY[save.lastDeath] ? save.lastDeath : null;
    save.upgrades = Object.assign({ hp: 0, attack: 0, parry: 0 }, save.upgrades || {});
    Object.keys(META_UPGRADES).forEach(function (key) {
      const def = META_UPGRADES[key];
      save.upgrades[key] = clamp(Math.floor(Number(save.upgrades[key]) || 0), 0, def.maxLevel);
    });
    const owned = {};
    if (save.ownedBoons && typeof save.ownedBoons === 'object') {
      Object.keys(save.ownedBoons).forEach(function (id) {
        if (BOON_MAP[id]) owned[id] = clamp(Math.floor(Number(save.ownedBoons[id]) || 1), 1, MAX_BOON_LEVEL);
      });
    }
    save.ownedBoons = owned;
    const chain = createMoveChain();
    const sourceChain = save.chain && save.chain.slots ? save.chain.slots : {};
    SLOT_IDS.forEach(function (slot) {
      const inst = sourceChain[slot];
      if (!inst || !BOON_MAP[inst.id]) return;
      const level = clamp(
        Number(owned[inst.id] || inst.level) || 1,
        1,
        MAX_BOON_LEVEL
      );
      owned[inst.id] = Math.max(owned[inst.id] || 0, level);
      chain.slots[slot] = makeBoonInstance(BOON_MAP[inst.id], level);
    });
    save.ownedBoons = owned;
    save.chain = chain;
    return save;
  }

  function serializeSave(save) {
    return JSON.stringify(normalizeSave(save));
  }

  function deserializeSave(raw) {
    if (typeof raw === 'string') {
      try {
        return normalizeSave(JSON.parse(raw));
      } catch (error) {
        return createSave();
      }
    }
    return normalizeSave(raw);
  }

  function addInkDew(save, amount) {
    const next = cloneSave(save);
    next.inkDew = Math.max(0, next.inkDew + Math.floor(Number(amount) || 0));
    return next;
  }

  function recordDeath(save, cause) {
    if (!DEATH_TO_KEY[cause]) throw new Error('未知的死因：' + cause);
    const next = cloneSave(save);
    next.deaths += 1;
    next.lastDeath = cause;
    return next;
  }

  function recordClear(save) {
    const next = cloneSave(save);
    next.clears += 1;
    next.firstClear = true;
    next.lastDeath = null;
    next.bossEncountered = true;
    return next;
  }

  function recordBossEncountered(save) {
    const next = cloneSave(save);
    next.bossEncountered = true;
    return next;
  }

  function recordKills(save, count) {
    const next = cloneSave(save);
    next.totalKills += Math.max(0, Math.floor(Number(count) || 0));
    return next;
  }

  /**
   * 选择宗师赐福：已拥有则升级，否则装入对应触发槽；同步记录拥有等级。
   */
  function pickBoon(save, boonId) {
    const def = resolveBoon(boonId);
    if (!def) throw new Error('未知的宗师赐福：' + boonId);
    const next = cloneSave(save);
    next.ownedBoons = next.ownedBoons || {};
    const previous = Number(next.ownedBoons[def.id] || 0);
    const level = clamp(previous + 1, 1, MAX_BOON_LEVEL);
    next.ownedBoons[def.id] = level;
    let equippedSlot = null;
    SLOT_IDS.forEach(function (slot) {
      if (next.chain.slots[slot] && next.chain.slots[slot].id === def.id) equippedSlot = slot;
    });
    if (equippedSlot) {
      next.chain = assignBoon(next.chain, equippedSlot, def.id, level);
    } else {
      next.chain = assignBoon(next.chain, def.slot, def.id, level);
    }
    return {
      save: next,
      boon: def,
      upgraded: previous > 0,
      level: level,
      slot: equippedSlot || def.slot,
    };
  }

  function assignBoonToSlot(save, slotId, boonId) {
    if (SLOT_IDS.indexOf(slotId) === -1) throw new Error('未知的招式槽位：' + slotId);
    const next = cloneSave(save);
    if (!boonId) {
      next.chain = unequipSlot(next.chain, slotId);
      return next;
    }
    const def = resolveBoon(boonId);
    if (!def) throw new Error('未知的宗师赐福：' + boonId);
    const level = clamp(Number(next.ownedBoons && next.ownedBoons[boonId]) || 1, 1, MAX_BOON_LEVEL);
    next.chain = assignBoon(next.chain, slotId, boonId, level);
    return next;
  }

  function getUpgradeInfo(save, type) {
    const def = META_UPGRADES[type];
    if (!def) return null;
    const level = clamp(Number(save && save.upgrades && save.upgrades[type]) || 0, 0, def.maxLevel);
    const maxed = level >= def.maxLevel;
    const cost = maxed ? null : def.baseCost + def.costStep * level;
    return {
      id: def.id,
      label: def.label,
      desc: def.desc,
      level: level,
      maxLevel: def.maxLevel,
      maxed: maxed,
      cost: cost,
      affordable: !maxed && (save.inkDew || 0) >= cost,
    };
  }

  function buyUpgrade(save, type) {
    const info = getUpgradeInfo(save, type);
    if (!info) return { ok: false, reason: 'unknown_upgrade', save: save };
    if (info.maxed) return { ok: false, reason: 'maxed', save: save, info: info };
    if (!info.affordable) return { ok: false, reason: 'insufficient', save: save, info: info };
    const next = cloneSave(save);
    next.inkDew -= info.cost;
    next.upgrades[type] = info.level + 1;
    return {
      ok: true,
      save: next,
      type: type,
      cost: info.cost,
      level: info.level + 1,
      info: getUpgradeInfo(next, type),
    };
  }

  function computeMetaStats(save) {
    const upgrades = (save && save.upgrades) || {};
    return {
      maxHp: 100 + (Number(upgrades.hp) || 0) * META_UPGRADES.hp.perLevel,
      attackMult: round(1 + (Number(upgrades.attack) || 0) * META_UPGRADES.attack.perLevel, 3),
      parryWindow: round(PARRY.window + (Number(upgrades.parry) || 0) * META_UPGRADES.parry.perLevel, 3),
      critChance: PARRY.baseCritChance,
    };
  }

  /* ------------------------------------------------------------------ *
   * 对外导出
   * ------------------------------------------------------------------ */

  return {
    VERSION: VERSION,
    clamp: clamp,
    round: round,
    hashString: hashString,
    mulberry32: mulberry32,
    COMBO_RESET_WINDOW: COMBO_RESET_WINDOW,
    COMBO_STEPS: COMBO_STEPS,
    createCombatState: createCombatState,
    getComboStep: getComboStep,
    pressAttack: pressAttack,
    resetCombo: resetCombo,
    isComboReady: isComboReady,
    PARRY: PARRY,
    DASH: DASH,
    DASH_STRIKE: DASH_STRIKE,
    createTelegraph: createTelegraph,
    canParry: canParry,
    isParryInput: isParryInput,
    resolveParry: resolveParry,
    createDuelistState: createDuelistState,
    isStaggered: isStaggered,
    applyParrySuccess: applyParrySuccess,
    resolveCounterAttack: resolveCounterAttack,
    createDashState: createDashState,
    startDash: startDash,
    isInvulnerable: isInvulnerable,
    SLOT_IDS: SLOT_IDS,
    SLOT_LABELS: SLOT_LABELS,
    MAX_BOON_LEVEL: MAX_BOON_LEVEL,
    SCHOOL_STYLES: SCHOOL_STYLES,
    BOONS: BOONS,
    DOOR_TYPES: DOOR_TYPES,
    EVENT_EFFECTS: EVENT_EFFECTS,
    META_UPGRADES: META_UPGRADES,
    createMoveChain: createMoveChain,
    getEquippedBoon: getEquippedBoon,
    scaleEffect: scaleEffect,
    installBoon: installBoon,
    assignBoon: assignBoon,
    unequipSlot: unequipSlot,
    resolveSlot: resolveSlot,
    rollBoonChoices: rollBoonChoices,
    getRoomById: getRoomById,
    getRoomIndex: getRoomIndex,
    getNextRoom: getNextRoom,
    getRoomEvent: getRoomEvent,
    createRunState: createRunState,
    generateDoorOptions: generateDoorOptions,
    completeRoom: completeRoom,
    markBoonChoiceTaken: markBoonChoiceTaken,
    enterNextRoom: enterNextRoom,
    resolveEventChoice: resolveEventChoice,
    getHubDialogueKey: getHubDialogueKey,
    getHubDialogue: getHubDialogue,
    getBossPreFightSource: getBossPreFightSource,
    getBossPreFightLines: getBossPreFightLines,
    getBossPhase2Line: getBossPhase2Line,
    getBossParryLine: getBossParryLine,
    getBossDefeatLine: getBossDefeatLine,
    getBossEndingLines: getBossEndingLines,
    getBossPhase: getBossPhase,
    createSave: createSave,
    normalizeSave: normalizeSave,
    serializeSave: serializeSave,
    deserializeSave: deserializeSave,
    addInkDew: addInkDew,
    recordDeath: recordDeath,
    recordClear: recordClear,
    recordBossEncountered: recordBossEncountered,
    markTutorialSeen: markTutorialSeen,
    recordKills: recordKills,
    pickBoon: pickBoon,
    assignBoonToSlot: assignBoonToSlot,
    getUpgradeInfo: getUpgradeInfo,
    buyUpgrade: buyUpgrade,
    computeMetaStats: computeMetaStats,
  };
});
