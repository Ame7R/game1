import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import CORE from '../src/core.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STORY = JSON.parse(
  readFileSync(path.join(__dirname, '..', 'docs', 'chapter1-story.json'), 'utf8')
);

test('三段挥斩：0.7 秒内按 1→2→3 推进，断档或三段结束后回到第 1 段', () => {
  const combat = CORE.createCombatState();
  const first = CORE.pressAttack(combat, 1);
  const second = CORE.pressAttack(combat, 1.2);
  const third = CORE.pressAttack(combat, 1.4);

  assert.equal(first.step, 1);
  assert.equal(second.step, 2);
  assert.equal(third.step, 3);
  assert.equal(first.kind, 'rightSlash');
  assert.equal(second.kind, 'leftSlash');
  assert.equal(third.kind, 'whirlSlash');
  assert.equal(second.chained, true);
  assert.equal(third.chained, true);

  // 第三段打完后再次按左键，重新起手第一段
  const restart = CORE.pressAttack(combat, 1.5);
  assert.equal(restart.step, 1);
  assert.equal(restart.chained, false);

  // 断档超过 0.7 秒也会回到第一段
  CORE.pressAttack(combat, 2.0);
  const afterGap = CORE.pressAttack(combat, 2.8);
  assert.equal(afterGap.step, 1);
  assert.equal(combat.attacks, 6);
});

test('三段招式具备前冲、粗笔触刀光半径 95~135px 与递增伤害', () => {
  const steps = CORE.COMBO_STEPS;
  assert.equal(steps.length, 3);
  steps.forEach((step) => {
    assert.ok(step.radius >= 95 && step.radius <= 135, `半径越界: ${step.radius}`);
    assert.ok(step.lunge > 0, '必须有身体前冲位移');
    assert.ok(step.thickness >= 40, '刀光必须是粗笔触');
    assert.ok(step.arcDeg >= 120, '刀光必须是大弧度');
    assert.ok(step.arcStart !== step.arcEnd, '刀光方向必须扫过角度');
    assert.ok(step.inkColor && step.accentColor && step.edgeColor, '需要黑墨+朱红/紫金分层');
  });
  assert.ok(steps[0].damage < steps[1].damage);
  assert.ok(steps[1].damage < steps[2].damage);
  assert.ok(steps[0].radius < steps[2].radius);

  const attack = CORE.pressAttack(CORE.createCombatState(), 0);
  assert.equal(CORE.isComboReady(attack, 0.29), false);
  assert.equal(CORE.isComboReady(attack, 0.3), true);
});

test('破刃预警窗：0.35 秒内可破刃，窗外与未出手都无效', () => {
  const telegraph = CORE.createTelegraph(5);
  assert.equal(telegraph.window, 0.35);
  assert.equal(CORE.canParry(telegraph, 4.999), false);
  assert.equal(CORE.canParry(telegraph, 5), true);
  assert.equal(CORE.canParry(telegraph, 5.2), true);
  assert.equal(CORE.canParry(telegraph, 5.35), true);
  assert.equal(CORE.canParry(telegraph, 5.351), false);
  assert.equal(CORE.canParry(null, 5.2), false);

  const failed = CORE.resolveParry(telegraph, 5.4);
  assert.equal(failed.success, false);
  assert.equal(failed.stagger, 0);
  assert.equal(failed.nextCounterCrit, false);

  // 局外“破刃窗”强化会延长预警窗
  const widened = CORE.createTelegraph(5, 0.39);
  assert.equal(CORE.canParry(widened, 5.38), true);
  assert.equal(CORE.canParry(widened, 5.4), false);
});

test('破刃成功：0.07s 顿帧、敌人僵直 1.5s、下一次反击必暴击', () => {
  const player = CORE.createDuelistState();
  const enemy = { telegraph: CORE.createTelegraph(10), staggerUntil: 0, state: 'telegraph' };
  const result = CORE.applyParrySuccess(player, enemy, 10.2);

  assert.equal(result.success, true);
  assert.equal(result.freeze, 0.07);
  assert.ok(result.freeze >= 0.06 && result.freeze <= 0.08);
  assert.equal(result.stagger, 1.5);
  assert.equal(player.nextCounterCrit, true);
  assert.equal(enemy.state, 'stagger');
  assert.equal(enemy.staggerUntil, 11.7);
  assert.equal(enemy.telegraph, null);
  assert.equal(CORE.isStaggered(enemy, 11.69), true);
  assert.equal(CORE.isStaggered(enemy, 11.7), false);

  const counter = CORE.resolveCounterAttack(player, enemy, 10.5, 20);
  assert.equal(counter.counter, true);
  assert.equal(counter.isCrit, true);
  assert.equal(counter.guaranteed, true);
  assert.equal(counter.damage, 40);
  assert.equal(player.nextCounterCrit, false);

  // 暴击标记已被消耗，没有额外暴击率时第二击不暴击
  const followUp = CORE.resolveCounterAttack(player, enemy, 10.6, 20, { rng: () => 1 });
  assert.equal(followUp.counter, true);
  assert.equal(followUp.isCrit, false);
  assert.equal(followUp.damage, 20);
});

test('窗口外/未破防的敌人不能被反击结算', () => {
  const player = CORE.createDuelistState();
  const enemy = { telegraph: CORE.createTelegraph(10), staggerUntil: 0 };
  const late = CORE.applyParrySuccess(player, enemy, 10.5);
  assert.equal(late.success, false);
  assert.equal(player.nextCounterCrit, false);
  assert.equal(enemy.staggerUntil, 0);

  const noStagger = CORE.resolveCounterAttack(player, { staggerUntil: 0 }, 10.6, 20);
  assert.equal(noStagger.counter, false);
  assert.equal(noStagger.damage, 0);
});

test('招式链三槽可自由装入不同宗师赐福', () => {
  let chain = CORE.createMoveChain();
  assert.deepEqual(CORE.SLOT_IDS, ['combo3', 'dash', 'parryCounter']);
  CORE.SLOT_IDS.forEach((slot) => assert.equal(chain.slots[slot], null));

  chain = CORE.installBoon(chain, 'pojun_cleave');       // 普攻第三段
  chain = CORE.installBoon(chain, 'modu_echo');          // 冲刺斩
  chain = CORE.installBoon(chain, 'xuanying_thunder');   // 破刃反击

  assert.equal(chain.slots.combo3.id, 'pojun_cleave');
  assert.equal(chain.slots.combo3.level, 1);
  assert.equal(chain.slots.dash.id, 'modu_echo');
  assert.equal(chain.slots.parryCounter.id, 'xuanying_thunder');

  const thunder = CORE.resolveSlot(chain, 'parryCounter', { staggered: true });
  assert.equal(thunder.active, true);
  assert.equal(thunder.kind, 'thunder');
  assert.equal(thunder.guaranteedCrit, true);
  assert.equal(CORE.resolveSlot(chain, 'parryCounter', { staggered: false }).guaranteedCrit, false);
});

test('重复选择同一赐福会升级，效果随等级增强且最高 3 级', () => {
  let save = CORE.createSave();
  const first = CORE.pickBoon(save, 'xuanying_thunder');
  assert.equal(first.upgraded, false);
  assert.equal(first.level, 1);
  assert.equal(first.slot, 'parryCounter');
  assert.equal(first.save.ownedBoons.xuanying_thunder, 1);

  const second = CORE.pickBoon(first.save, 'xuanying_thunder');
  assert.equal(second.upgraded, true);
  assert.equal(second.level, 2);
  assert.equal(second.save.chain.slots.parryCounter.level, 2);
  const lv2 = CORE.resolveSlot(second.save.chain, 'parryCounter').effect;
  assert.equal(lv2.damage, 45); // 30 * 1.5
  assert.equal(lv2.radius, 145);

  const third = CORE.pickBoon(second.save, 'xuanying_thunder');
  assert.equal(third.level, 3);
  const lv3 = CORE.resolveSlot(third.save.chain, 'parryCounter').effect;
  assert.equal(lv3.damage, 60); // 30 * 2

  const fourth = CORE.pickBoon(third.save, 'xuanying_thunder');
  assert.equal(fourth.level, 3, '等级封顶');
  assert.equal(fourth.save.ownedBoons.xuanying_thunder, 3);
});

test('招式槽可手动换位、卸下，同一条赐福不会重复占槽', () => {
  let save = CORE.createSave();
  save.ownedBoons = { pojun_cleave: 2, modu_echo: 1, xuanying_thunder: 1 };
  save = CORE.assignBoonToSlot(save, 'combo3', 'pojun_cleave');
  assert.equal(save.chain.slots.combo3.id, 'pojun_cleave');
  assert.equal(save.chain.slots.combo3.level, 2);

  // 移到冲刺槽后，原普攻槽自动清空
  save = CORE.assignBoonToSlot(save, 'dash', 'pojun_cleave');
  assert.equal(save.chain.slots.combo3, null);
  assert.equal(save.chain.slots.dash.id, 'pojun_cleave');
  assert.equal(save.chain.slots.dash.level, 2);

  save = CORE.assignBoonToSlot(save, 'parryCounter', 'xuanying_thunder');
  save = CORE.assignBoonToSlot(save, 'dash', null);
  assert.equal(save.chain.slots.dash, null);
  assert.equal(save.chain.slots.parryCounter.id, 'xuanying_thunder');

  const cleared = CORE.unequipSlot(save.chain, 'parryCounter');
  assert.equal(cleared.slots.parryCounter, null);
  assert.equal(save.chain.slots.parryCounter.id, 'xuanying_thunder', '不修改原对象');
});

test('宗师三选一：同种子结果稳定，三条来自不同师门并带宗师台词', () => {
  const a = CORE.rollBoonChoices(2026, { story: STORY });
  const b = CORE.rollBoonChoices(2026, { story: STORY });
  assert.deepEqual(a, b);
  assert.equal(a.length, 3);
  assert.equal(new Set(a.map((item) => item.school)).size, 3);
  assert.equal(new Set(a.map((item) => item.slot)).size, 3, '三个赐福应覆盖三个不同触发槽');
  a.forEach((choice) => {
    assert.ok(choice.id && choice.name && choice.desc);
    assert.ok(choice.master, '需附带宗师名');
    assert.ok(choice.masterLine, '需附带宗师台词');
    assert.ok(choice.slotLabel);
  });
});

test('四派代表效果结算：穿透剑气、紫金落雷、墨毒残影、残影追斩', () => {
  let chain = CORE.createMoveChain();
  chain = CORE.installBoon(chain, 'pojun_cleave', 'combo3');
  chain = CORE.installBoon(chain, 'modu_echo', 'dash');
  chain = CORE.installBoon(chain, 'xuanying_thunder', 'parryCounter');

  const wave = CORE.resolveSlot(chain, 'combo3');
  assert.equal(wave.kind, 'giantWave');
  assert.equal(wave.effect.pierce, true);
  assert.ok(wave.effect.radius >= 230);
  assert.equal(CORE.resolveSlot(chain, 'dash').kind, 'poisonEcho');
  assert.ok(CORE.resolveSlot(chain, 'dash').effect.delay > 0);
  assert.equal(CORE.resolveSlot(chain, 'parryCounter').kind, 'thunder');

  const shadow = CORE.resolveSlot(
    CORE.installBoon(CORE.createMoveChain(), 'xuanying_shadow', 'combo3'),
    'combo3'
  );
  assert.equal(shadow.kind, 'shadowFollow');
  assert.ok(shadow.effect.delay > 0);
  assert.equal(CORE.resolveSlot(CORE.createMoveChain(), 'combo3').active, false);
});

test('墨庐对白路由覆盖 first_run / death_mob / death_boss_p1 / death_boss_p2 / after_first_clear', () => {
  let save = CORE.createSave();
  assert.equal(CORE.getHubDialogueKey(save), 'first_run');
  const first = CORE.getHubDialogue(STORY, 'shen_mounter', save);
  assert.equal(first.key, 'first_run');
  assert.equal(first.lines.length, 2);
  assert.match(first.lines[0].text, /又落墨了/);

  const cases = [
    ['mob', 'death_mob'],
    ['boss_p1', 'death_boss_p1'],
    ['boss_p2', 'death_boss_p2'],
  ];
  cases.forEach(([cause, key]) => {
    save = CORE.recordDeath(CORE.createSave(), cause);
    assert.equal(CORE.getHubDialogueKey(save), key);
    const npcDialogues = ['shen_mounter', 'a_yan'].map((id) => CORE.getHubDialogue(STORY, id, save));
    npcDialogues.forEach((dialogue) => {
      assert.equal(dialogue.key, key);
      assert.ok(dialogue.lines.length >= 1, `${key} 对白不能为空`);
      npcDialogues[0].lines.concat(npcDialogues[1].lines).forEach((line) => {
        assert.ok(STORY.hub.npcs.some((npc) =>
          Object.values(npc.dialogues).flat().some((item) => item.text === line.text)
        ), '对白必须来自剧本 JSON');
      });
    });
  });

  save = CORE.recordClear(CORE.recordDeath(CORE.createSave(), 'boss_p2'));
  assert.equal(CORE.getHubDialogueKey(save), 'after_first_clear');
  assert.equal(CORE.getHubDialogue(STORY, 'a_yan', save).key, 'after_first_clear');
  assert.match(CORE.getHubDialogue(STORY, 'a_yan', save).lines[0].text, /真赢了/);
});

test('Boss 战前对白：首遇 / 重复 / read_name / broke_stele 四套齐备', () => {
  const labels = new Set();
  const sources = ['first_encounter', 'repeat_encounter', 'flag_read_name', 'flag_broke_stele'];
  sources.forEach((source) => {
    assert.ok(Array.isArray(STORY.boss.preFight[source]));
    assert.ok(STORY.boss.preFight[source].length > 0);
    labels.add(source);
  });

  assert.equal(
    CORE.getBossPreFightSource(CORE.createSave(), {}),
    'first_encounter'
  );
  const met = CORE.recordBossEncountered(CORE.createSave());
  assert.equal(CORE.getBossPreFightSource(met, {}), 'repeat_encounter');
  assert.equal(CORE.getBossPreFightLines(STORY, met, {}).lines.length, 2);

  assert.equal(CORE.getBossPreFightSource(CORE.createSave(), { read_name: true }), 'flag_read_name');
  assert.equal(CORE.getBossPreFightSource(CORE.createSave(), { broke_stele: true }), 'flag_broke_stele');
  assert.equal(
    CORE.getBossPreFightSource(CORE.createSave(), { read_name: true, broke_stele: true }),
    'flag_read_name',
    'read_name 优先于 broke_stele'
  );
  const flagged = CORE.getBossPreFightLines(STORY, CORE.createSave(), { read_name: true });
  assert.match(flagged.lines[0].text, /江照野/);
});

test('两段奇遇分支写入标记并产生本局增益', () => {
  let run = CORE.createRunState(11);

  const bridgeEvent = CORE.getRoomEvent(STORY, 'broken_bridge');
  assert.equal(bridgeEvent.id, 'bridge_umbrella');
  const shield = CORE.resolveEventChoice(STORY, 'bridge_umbrella', 'shield_painter', run);
  assert.equal(shield.ok, true);
  assert.equal(shield.flag, 'helped_painter');
  assert.equal(shield.run.flags.helped_painter, true);
  assert.equal(shield.effects.healPct, 0.35);
  assert.equal(shield.run.eventResolved.bridge_umbrella, 'shield_painter');

  const ink = CORE.resolveEventChoice(STORY, 'bridge_umbrella', 'take_ink', run);
  assert.equal(ink.flag, 'took_ink');
  assert.equal(ink.effects.hpLoss, 15);
  assert.equal(ink.effects.inkDew, 30);
  assert.equal(ink.run.modifiers.damageMult, 1.05);
  assert.match(ink.resultText, /够狠/);

  const steleEvent = CORE.getRoomEvent(STORY, 'stele_graveyard');
  assert.equal(steleEvent.id, 'broken_stele');
  const wipe = CORE.resolveEventChoice(STORY, 'broken_stele', 'wipe_moss', run);
  assert.equal(wipe.flag, 'read_name');
  assert.equal(wipe.run.flags.read_name, true);
  assert.equal(wipe.run.modifiers.damageMult, 1.1);
  assert.equal(wipe.run.modifiers.critChance, 0.1);
  assert.match(wipe.resultText, /江照野/);

  const shatter = CORE.resolveEventChoice(STORY, 'broken_stele', 'shatter_stele', run);
  assert.equal(shatter.flag, 'broke_stele');
  assert.equal(shatter.run.flags.broke_stele, true);
  assert.equal(shatter.run.modifiers.critChance, 0.2);

  // 奇遇标记直接影响 Boss 战前对白
  assert.equal(CORE.getBossPreFightSource(CORE.createSave(), wipe.run.flags), 'flag_read_name');
  assert.equal(CORE.getBossPreFightSource(CORE.createSave(), shatter.run.flags), 'flag_broke_stele');
});

test('清房选门：两扇门预览下一房类型，按 E 进门后推进房间', () => {
  let run = CORE.createRunState(7);
  run = CORE.completeRoom(run, STORY);
  assert.equal(run.cleared, true);
  assert.equal(run.doors.length, 2);
  assert.equal(new Set(run.doors.map((door) => door.id)).size, 2);
  run.doors.forEach((door) => {
    assert.equal(door.nextRoomId, 'broken_bridge');
    assert.ok(['event', 'elite', 'heal'].includes(door.type));
    assert.ok(door.label.includes('·'));
    assert.ok(door.description);
  });
  assert.ok(run.doors.some((door) => door.type === 'event' && door.main));

  const healOrElite = run.doors.find((door) => door.type !== 'event');
  assert.ok(['elite', 'heal'].includes(healOrElite.type));
  const next = CORE.enterNextRoom(run, STORY, healOrElite.id);
  assert.equal(next.roomId, 'broken_bridge');
  assert.equal(next.roomIndex, 1);
  assert.equal(next.cleared, false);
  assert.equal(next.doors.length, 0);
  assert.equal(next.doorType, healOrElite.type);

  // 后续房间同样给出两扇门：剑冢主类型精锐、饮墨亭主类型终关
  const steleDoors = CORE.generateDoorOptions(STORY, 'stele_graveyard', 5);
  assert.equal(steleDoors.length, 2);
  assert.ok(steleDoors.some((door) => door.type === 'elite' && door.main));
  const bossDoors = CORE.generateDoorOptions(STORY, 'ink_pavilion', 5);
  assert.equal(bossDoors.length, 2);
  assert.ok(bossDoors.some((door) => door.type === 'boss' && door.main));
  assert.equal(new Set(steleDoors.map((door) => door.type)).size, 2);
});

test('局外强化：墨露扣费、属性永久提升、余额不足与满级保护', () => {
  let save = CORE.createSave();
  assert.equal(CORE.computeMetaStats(save).maxHp, 100);
  assert.equal(CORE.computeMetaStats(save).attackMult, 1);
  assert.equal(CORE.computeMetaStats(save).parryWindow, 0.35);

  const broke = CORE.buyUpgrade(save, 'hp');
  assert.equal(broke.ok, false);
  assert.equal(broke.reason, 'insufficient');
  assert.equal(broke.save.inkDew, 0);

  save = CORE.addInkDew(save, 200);
  const hpBuy = CORE.buyUpgrade(save, 'hp');
  assert.equal(hpBuy.ok, true);
  assert.equal(hpBuy.cost, 28);
  assert.equal(hpBuy.level, 1);
  save = hpBuy.save;
  assert.equal(save.inkDew, 172);
  assert.equal(CORE.computeMetaStats(save).maxHp, 114);

  const atkBuy = CORE.buyUpgrade(save, 'attack');
  assert.equal(atkBuy.ok, true);
  assert.equal(atkBuy.cost, 32);
  save = atkBuy.save;
  assert.equal(CORE.computeMetaStats(save).attackMult, 1.08);

  const parryBuy = CORE.buyUpgrade(save, 'parry');
  assert.equal(parryBuy.ok, true);
  assert.equal(parryBuy.cost, 36);
  save = parryBuy.save;
  assert.equal(CORE.computeMetaStats(save).parryWindow, 0.37);
  assert.equal(save.upgrades.parry, 1);

  // 满级保护
  let maxed = CORE.addInkDew(CORE.createSave(), 99999);
  for (let i = 0; i < 4; i += 1) {
    const result = CORE.buyUpgrade(maxed, 'parry');
    assert.equal(result.ok, true);
    maxed = result.save;
  }
  const info = CORE.getUpgradeInfo(maxed, 'parry');
  assert.equal(info.maxed, true);
  assert.equal(info.cost, null);
  assert.equal(CORE.buyUpgrade(maxed, 'parry').reason, 'maxed');
  assert.equal(CORE.computeMetaStats(maxed).parryWindow, 0.43);
});

test('局外存档数据结构可序列化往返，死亡/通关记录驱动对白路由', () => {
  let save = CORE.createSave();
  save = CORE.addInkDew(save, 123);
  save = CORE.buyUpgrade(save, 'hp').save;
  save = CORE.pickBoon(save, 'pojun_cleave').save;
  save = CORE.pickBoon(save, 'pojun_cleave').save;
  save = CORE.recordDeath(save, 'boss_p2');
  save = CORE.recordClear(save);
  save = CORE.recordKills(save, 9);

  const text = CORE.serializeSave(save);
  const loaded = CORE.deserializeSave(text);
  assert.equal(loaded.inkDew, 95);
  assert.equal(loaded.upgrades.hp, 1);
  assert.equal(loaded.ownedBoons.pojun_cleave, 2);
  assert.equal(loaded.chain.slots.combo3.id, 'pojun_cleave');
  assert.equal(loaded.chain.slots.combo3.level, 2);
  assert.equal(loaded.firstClear, true);
  assert.equal(loaded.clears, 1);
  assert.equal(loaded.lastDeath, null);
  assert.equal(loaded.totalKills, 9);
  assert.equal(CORE.getHubDialogueKey(loaded), 'after_first_clear');

  // 损坏存档回落为初始存档；异常字段被清洗
  assert.equal(CORE.deserializeSave('not-json').inkDew, 0);
  const dirty = CORE.normalizeSave({
    inkDew: -50,
    upgrades: { hp: 99, attack: -3 },
    ownedBoons: { fake_boon: 3, pojun_cleave: 99 },
    lastDeath: 'unknown',
  });
  assert.equal(dirty.inkDew, 0);
  assert.equal(dirty.upgrades.hp, 5);
  assert.equal(dirty.upgrades.attack, 0);
  assert.equal(dirty.ownedBoons.pojun_cleave, 3);
  assert.equal(dirty.ownedBoons.fake_boon, undefined);
  assert.equal(dirty.lastDeath, null);
});

test('空格冲刺：短暂无敌、冷却、冲刺斩数据可用', () => {
  const dash = CORE.createDashState();
  const started = CORE.startDash(dash, 1, { x: 1, y: 0 });
  assert.ok(started);
  assert.equal(started.strike.kind, 'dashStrike');
  assert.equal(started.strike.damage, 18);
  assert.ok(started.strike.radius >= 150);
  assert.equal(CORE.isInvulnerable(dash, 1.1), true);
  assert.equal(CORE.isInvulnerable(dash, 1.25), false);

  assert.equal(CORE.startDash(dash, 1.2, { x: 0, y: 1 }), null, '冷却中不能再冲');
  assert.ok(CORE.startDash(dash, 1.6, { x: 0, y: 1 }));

  const save = CORE.createSave();
  assert.equal(CORE.getBossPhase(200, 300), 1);
  assert.equal(CORE.getBossPhase(150, 300), 2);
  assert.equal(CORE.getBossPhase(10, 300), 2);
  assert.ok(save.version >= 1);
});

test('破刃输入：仅右键与 J/K/F 可触发，左键永远无效', () => {
  assert.equal(CORE.isParryInput('right'), true);
  assert.equal(CORE.isParryInput('j'), true);
  assert.equal(CORE.isParryInput('K'), true);
  assert.equal(CORE.isParryInput('f'), true);
  assert.equal(CORE.isParryInput('left'), false);
  assert.equal(CORE.isParryInput('mouse1'), false);
  assert.equal(CORE.isParryInput(''), false);
  assert.equal(CORE.isParryInput(null), false);
});

test('试剑坪剧本：墨庐试剑三步与跳过文案必须与附件一致', () => {
  const tutorial = JSON.parse(
    readFileSync(path.join(__dirname, '..', 'docs', 'chapter1-tutorial.json'), 'utf8')
  );
  assert.equal(tutorial.room.id, 'tutorial_courtyard');
  assert.equal(tutorial.room.name, '墨庐 · 试剑坪');
  assert.equal(tutorial.room.subtitle, '出画前试手（首次必进，后续可跳过）');
  assert.equal(tutorial.room.skipLabel, '直接出画');
  assert.equal(tutorial.steps.length, 3);
  assert.equal(tutorial.steps[0].id, 'step_combo');
  assert.equal(tutorial.steps[0].speaker, '阿砚');
  assert.equal(tutorial.steps[0].introLine, '先别急着往竹林冲！拿这具墨偶试手——左键连挥三下，看看你的剑意还在不在。');
  assert.equal(tutorial.steps[0].clearLine, '第三剑带出飞白了，手没生！');
  assert.equal(tutorial.steps[1].id, 'step_dash');
  assert.equal(tutorial.steps[1].introLine, '记住，地上泛红圈就是杀招。别硬扛，按空格踏墨冲出去！');
  assert.equal(tutorial.steps[1].clearLine, '漂亮，闪得干脆。接下来才是保命的真本事。');
  assert.equal(tutorial.steps[2].id, 'step_parry');
  assert.equal(tutorial.steps[2].speaker, '沈老裱');
  assert.equal(tutorial.steps[2].introLine, '看清楚我刀锋亮起金光那一瞬——普通劈砍挡不住杀招，只有右键迎击，才能「破刃」！');
  assert.equal(tutorial.steps[2].failHint, '慢了，别用左键硬拼。盯住金光，右键迎上去。');
  assert.equal(tutorial.steps[2].clearLine, '铛——好一记破刃！走吧，去竹林外径，别把命丢在外头。');

  let save = CORE.createSave();
  assert.equal(save.tutorialSeen, false);
  save = CORE.markTutorialSeen(save);
  assert.equal(save.tutorialSeen, true);
  assert.equal(CORE.deserializeSave(CORE.serializeSave(save)).tutorialSeen, true);
});
