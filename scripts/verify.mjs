#!/usr/bin/env node
/**
 * 无头浏览器验收：打开单文件离线版，真实键鼠驱动战斗，
 * 对挥斩 / 破刃 / 对白立绘 / Boss 战 / 通关回流截屏，并检查控制台与外部请求。
 *
 * 运行前先执行：node scripts/build-index.mjs && node scripts/bundle.mjs
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright-core'));
} catch (error) {
  ({ chromium } = require('/node_modules/playwright-core'));
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const bundlePath = path.join(root, 'canjuan-gujian-prototype.html');
if (!existsSync(bundlePath)) {
  console.error('未找到 canjuan-gujian-prototype.html，请先执行 node scripts/bundle.mjs');
  process.exit(1);
}
const shotDir = path.join(root, 'screenshots');
mkdirSync(shotDir, { recursive: true });

const chromeCandidates = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);
const executablePath = chromeCandidates.find((p) => existsSync(p));
if (!executablePath) {
  console.error('未找到 Chrome / Chromium 可执行文件');
  process.exit(1);
}

const checks = [];
const errors = [];
const externalRequests = [];
function check(name, condition, detail) {
  checks.push({ name, ok: !!condition, detail: detail === undefined ? '' : String(detail) });
  console.log((condition ? '  ✓ ' : '  ✗ ') + name + (detail === undefined ? '' : '  — ' + detail));
}

const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push('console: ' + msg.text());
});
page.on('pageerror', (error) => errors.push('pageerror: ' + error.message));
page.on('request', (request) => {
  if (/^https?:/i.test(request.url())) externalRequests.push(request.url());
});

const snap = () => page.evaluate(() => window.__inkDebug.snapshot());
const wait = (fn, timeout) => page.waitForFunction(fn, null, { timeout: timeout || 15000 });
const shot = (name) => page.screenshot({ path: path.join(shotDir, name) });

let finalSnapshot = null;

try {
  console.log('打开单文件离线版：' + path.basename(bundlePath));
  await page.goto(pathToFileURL(bundlePath).href);
  await wait(() => window.__inkReady === true, 25000);
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__inkDebug.resetSave());
  await page.waitForTimeout(300);

  let s = await snap();
  check('离线单文件载入且进入墨庐', s.ready && s.mode === 'hub', 'mode=' + s.mode);
  check('3 张素材图片全部载入', s.images.hero && s.images.boss && s.images.arena,
    JSON.stringify(s.images));
  await shot('01-hub.png');

  /* ---------------- 墨庐：点击 NPC、对白、图鉴 ---------------- */
  console.log('墨庐：点击阿砚触发对白与图鉴');
  const ayan = { x: s.dimensions.W * 0.5, y: s.dimensions.H * 0.68 };
  await page.mouse.click(ayan.x, ayan.y);
  await wait(() => window.__inkDebug.snapshot().dialogue !== null);
  await page.waitForTimeout(250);
  s = await snap();
  check('点击 NPC 触发 first_run 动态对白', s.dialogue && s.dialogue.mode === 'hub' && /哟，新凝的剑魂/.test(s.dialogue.text || ''),
    s.dialogue && s.dialogue.text);
  await shot('02-hub-dialogue.png');
  await page.evaluate(() => window.__inkDebug.skipDialogue());
  await wait(() => window.__inkDebug.snapshot().modal === 'compendium');
  s = await snap();
  check('阿砚对白后打开四派宗师图鉴', s.modal === 'compendium');
  await page.keyboard.press('Escape');
  await wait(() => window.__inkDebug.snapshot().modal === null);

  /* ---------------- 墨庐：局外强化 ---------------- */
  console.log('墨庐：沈老裱局外强化');
  await page.evaluate(() => window.__inkDebug.addDew(200));
  const shen = { x: s.dimensions.W * 0.29, y: s.dimensions.H * 0.6 };
  await page.evaluate(([x, y]) => window.__inkDebug.teleport(x, y + 80), [shen.x, shen.y]);
  await page.waitForTimeout(120);
  await page.keyboard.press('e');
  await wait(() => window.__inkDebug.snapshot().dialogue !== null);
  await page.evaluate(() => window.__inkDebug.skipDialogue());
  await wait(() => window.__inkDebug.snapshot().modal === 'upgrade');
  await page.waitForTimeout(200);
  await shot('03-upgrade-modal.png');
  const beforeDew = (await snap()).save.inkDew;
  await page.click('[data-action="buy-upgrade"][data-type="hp"]');
  await page.waitForTimeout(220);
  s = await snap();
  check('局外强化气血扣墨露并提升上限', s.save.upgrades.hp === 1 && s.player.maxHp === 114 && s.save.inkDew === beforeDew - 28,
    'hp=' + s.player.maxHp + ' 墨露=' + s.save.inkDew);
  await page.click('[data-action="close-modal"]');
  await wait(() => window.__inkDebug.snapshot().modal === null);

  /* ---------------- 招式链三槽 ---------------- */
  console.log('招式链：三槽装配与重排界面');
  await page.evaluate(() => {
    window.__inkDebug.grantBoon('pojun_cleave');
    window.__inkDebug.grantBoon('modu_echo');
    window.__inkDebug.grantBoon('xuanying_thunder');
  });
  await page.keyboard.press('Tab');
  await wait(() => window.__inkDebug.snapshot().modal === 'chain');
  await page.waitForTimeout(200);
  s = await snap();
  check('Tab 打开招式链且三槽均已装配',
    s.modal === 'chain' && s.chain.combo3 && s.chain.dash && s.chain.parryCounter,
    Object.keys(s.chain).map((k) => s.chain[k] && s.chain[k].name).join(' / '));
  await shot('04-chain-modal.png');
  await page.keyboard.press('Tab');
  await wait(() => window.__inkDebug.snapshot().modal === null);

  /* ---------------- 第一房：三段挥斩 / 破刃 / 冲刺斩 ---------------- */
  console.log('竹林外径：挥斩、破刃、落雷反击');
  await page.evaluate(() => window.__inkDebug.enterRoom('bamboo_path'));
  await page.waitForTimeout(2700);
  await page.evaluate(() => { window.__inkDebug.freezeEnemies(true); window.__inkDebug.god(true); });
  s = await snap();
  const W = s.dimensions.W;
  const H = s.dimensions.H;
  const px = W * 0.35;
  const py = H * 0.58;
  await page.evaluate(([x, y]) => {
    window.__inkDebug.teleport(x, y);
    window.__inkDebug.placeEnemy(0, x + 118, y);
  }, [px, py]);
  await page.waitForTimeout(120);
  await page.mouse.move(px + 118, py);
  await page.waitForTimeout(140);
  await page.mouse.down({ button: 'left' });
  await page.waitForTimeout(240);
  await page.evaluate(() => window.__inkDebug.freezeTime(2));
  await page.waitForTimeout(60);
  s = await snap();
  check('左键第一段挥斩产生水墨刀光与命中', s.player.attacking && s.fx.slashes > 0,
    'slashes=' + s.fx.slashes + ', combo=' + s.player.comboStep);
  await shot('05-combat-slash.png');
  await page.evaluate(() => window.__inkDebug.unfreeze());
  await page.mouse.up({ button: 'left' });
  await wait(() => !window.__inkDebug.snapshot().player.attacking);

  // 三段连招
  await page.mouse.move(px + 118, py);
  await page.waitForTimeout(80);
  await page.mouse.down({ button: 'left' }); await page.mouse.up({ button: 'left' });
  await page.waitForTimeout(360);
  await page.mouse.down({ button: 'left' }); await page.mouse.up({ button: 'left' });
  await page.waitForTimeout(380);
  await page.mouse.down({ button: 'left' }); await page.mouse.up({ button: 'left' });
  await wait(() => {
    const q = window.__inkDebug.snapshot();
    return q.player.attacking && q.player.attackStep === 3;
  }, 6000);
  s = await snap();
  check('三段连招推进至第三段大回旋', s.player.attacking && s.player.attackStep === 3, 'step=' + s.player.attackStep);
  await wait(() => !window.__inkDebug.snapshot().player.attacking, 5000);
  await page.waitForTimeout(450);

  // 预警窗 → 破刃
  s = await snap();
  const target = s.enemies[0];
  await page.evaluate(([x, y]) => window.__inkDebug.teleport(x - 100, y), [target.x, target.y]);
  await page.waitForTimeout(120);
  await page.mouse.move(target.x, target.y);
  await page.waitForTimeout(160);
  await page.evaluate(() => window.__inkDebug.forceTelegraph(0));
  await page.waitForTimeout(120);
  s = await snap();
  check('敌人出手前出现 0.35s 预警窗', s.enemies[0] && s.enemies[0].state === 'telegraph' && s.enemies[0].hasTelegraph,
    s.enemies[0] && s.enemies[0].telegraph ? ('window=' + s.enemies[0].telegraph.window) : '');
  await shot('06-combat-telegraph.png');
  // 截屏本身耗时可能超过 0.35s 窗口；拼刀前重新刷新一次预警窗，保证真实窗内输入
  await page.evaluate(() => window.__inkDebug.forceTelegraph(0));
  await page.waitForTimeout(40);
  await page.mouse.down({ button: 'right' });
  await page.waitForTimeout(70);
  await page.mouse.up({ button: 'right' });
  await wait(() => {
    const q = window.__inkDebug.snapshot();
    return q.player.parryReady && q.player.parryCount > 0;
  }, 4000);
  await page.waitForTimeout(170);
  s = await snap();
  check('右键破刃：僵直、下一次必暴击、大字横幅', s.player.parryReady && s.player.nextCrit &&
    s.enemies[0] && s.enemies[0].state === 'stagger' && /破刃/.test(s.banner),
    'banner=' + s.banner);
  await shot('07-combat-parry.png');

  // 破刃反击：紫金落雷
  await page.waitForTimeout(160);
  await page.mouse.down({ button: 'left' });
  await page.waitForTimeout(110);
  await page.evaluate(() => window.__inkDebug.freezeTime(2));
  await page.waitForTimeout(60);
  s = await snap();
  check('破刃反击触发紫金落雷', s.player.attacking && s.player.attackSource === 'counter' && s.fx.bolts > 0,
    'source=' + s.player.attackSource + ', bolts=' + s.fx.bolts);
  await shot('08-combat-counter-thunder.png');
  await page.evaluate(() => window.__inkDebug.unfreeze());
  await page.mouse.up({ button: 'left' });
  await wait(() => !window.__inkDebug.snapshot().player.attacking, 5000);

  /* ---------------- 清房 → 宗师三选一 → 两扇门 ---------------- */
  console.log('清房：宗师三选一与选门');
  await page.evaluate(() => window.__inkDebug.killAll());
  await wait(() => window.__inkDebug.snapshot().modal === 'boon');
  await page.waitForTimeout(200);
  s = await snap();
  check('清房弹出四派宗师三选一', s.modal === 'boon' && s.boonChoices && s.boonChoices.length === 3 &&
    new Set(s.boonChoices.map((b) => b.school)).size === 3 && new Set(s.boonChoices.map((b) => b.slot)).size === 3,
    s.boonChoices ? s.boonChoices.map((b) => b.school + '/' + b.slotLabel).join('、') : '');
  await shot('09-boon-select.png');
  await page.keyboard.press('1');
  await wait(() => window.__inkDebug.snapshot().modal === null);
  await page.waitForTimeout(250);
  s = await snap();
  check('选门亮起两扇并预览下一房类型', s.cleared && s.boonChoiceTaken && s.doors.length === 2,
    s.doors.map((d) => d.label).join(' / '));
  await shot('10-doors.png');
  const door0 = { x: W * 0.7, y: H * 0.48 };
  await page.evaluate(([x, y]) => window.__inkDebug.teleport(x, y), [door0.x, door0.y]);
  await page.waitForTimeout(120);
  await page.keyboard.press('e');
  await wait(() => window.__inkDebug.snapshot().roomId === 'broken_bridge');
  await wait(() => window.__inkDebug.snapshot().modal === 'event', 12000);
  await page.waitForTimeout(200);
  await shot('11-event-bridge.png');
  await page.keyboard.press('1');
  await wait(() => window.__inkDebug.snapshot().modal === 'eventResult');
  await page.keyboard.press('Space');
  await wait(() => window.__inkDebug.snapshot().modal === null);

  /* ---------------- 第三房：黄条护甲精英 ---------------- */
  console.log('残碑剑冢：精英护甲与第二段奇遇');
  await page.evaluate(() => window.__inkDebug.enterRoom('stele_graveyard'));
  await wait(() => window.__inkDebug.snapshot().modal === 'event', 12000);
  await page.keyboard.press('1');
  await wait(() => window.__inkDebug.snapshot().modal === 'eventResult');
  await page.keyboard.press('Space');
  await wait(() => window.__inkDebug.snapshot().modal === null);
  await page.evaluate(() => { window.__inkDebug.freezeEnemies(true); window.__inkDebug.god(true); });
  await page.waitForTimeout(600);
  s = await snap();
  const elite = s.enemies.find((e) => e.type === 'elite');
  check('残碑剑冢出现黄条护甲精英', !!elite && elite.maxArmor > 0 && /read_name/.test(JSON.stringify(s.flags)),
    elite ? ('armor=' + elite.armor + '/' + elite.maxArmor) : 'no elite');
  await shot('12-elite-armor.png');

  /* ---------------- Boss：双立绘 → 破刃台词 → 二阶段 → 结局 ---------------- */
  console.log('饮墨亭：Boss 战全流程');
  await page.evaluate(() => window.__inkDebug.enterRoom('ink_pavilion', { read_name: true }));
  await wait(() => window.__inkDebug.snapshot().dialogue !== null, 15000);
  await page.waitForTimeout(350);
  s = await snap();
  check('Boss 战前双立绘对白并匹配 read_name',
    s.dialogue && s.dialogue.mode === 'duel' && s.dialogue.rightPortraitVisible &&
    s.dialogue.leftLoaded && s.dialogue.rightLoaded && /江照野/.test(s.dialogue.text || ''),
    s.dialogue && s.dialogue.text);
  await shot('13-boss-duel.png');
  await page.keyboard.press('Space');
  await page.waitForTimeout(150);
  s = await snap();
  check('空格可快速推进对白', s.dialogue && s.dialogue.index === 1, 'index=' + (s.dialogue && s.dialogue.index));
  await page.evaluate(() => window.__inkDebug.skipDialogue());
  await wait(() => {
    const q = window.__inkDebug.snapshot();
    return q.boss && q.boss.state === 'chase';
  });
  await page.evaluate(() => { window.__inkDebug.god(true); window.__inkDebug.freezeEnemies(true); });
  s = await snap();
  await page.evaluate(([x, y]) => window.__inkDebug.teleport(x - 120, y), [s.boss.x, s.boss.y]);
  await page.waitForTimeout(120);
  await page.mouse.move(s.boss.x, s.boss.y);
  await page.waitForTimeout(180);
  await page.evaluate(() => window.__inkDebug.forceTelegraph('boss'));
  await page.waitForTimeout(120);
  await page.mouse.down({ button: 'right' });
  await page.waitForTimeout(70);
  await page.mouse.up({ button: 'right' });
  await wait(() => window.__inkDebug.snapshot().parryBubble.visible === true, 5000);
  await page.waitForTimeout(170);
  s = await snap();
  check('首次对顾青衣拼刀弹出 parryLine 气泡',
    s.parryBubble.visible && /好一手破刃/.test(s.parryBubble.text) && s.boss.state === 'stagger',
    s.parryBubble.text);
  await shot('14-boss-parry-line.png');

  await page.evaluate(() => window.__inkDebug.damageBoss(260));
  await wait(() => window.__inkDebug.snapshot().boss.state === 'phase2Warning');
  await page.waitForTimeout(220);
  s = await snap();
  check('Boss 半血进入二阶段「万墨归宗」并全屏预警',
    s.boss.phase === 2 && s.boss.state === 'phase2Warning' && /万墨归宗/.test(s.banner),
    'phase=' + s.boss.phase + ', banner=' + s.banner);
  await shot('15-boss-phase2.png');
  await wait(() => {
    const q = window.__inkDebug.snapshot();
    return q.boss && q.boss.state === 'chase' && q.fx.projectiles > 0;
  }, 18000);
  await page.waitForTimeout(160);
  s = await snap();
  check('二阶段全屏墨浪已生成', s.boss.state === 'chase' && s.fx.projectiles >= 10, 'projectiles=' + s.fx.projectiles);
  await shot('16-boss-inksea.png');

  await page.evaluate(() => window.__inkDebug.damageBoss(9999));
  await wait(() => window.__inkDebug.snapshot().boss && window.__inkDebug.snapshot().boss.defeated === true);
  await wait(() => window.__inkDebug.snapshot().dialogue !== null, 18000);
  await page.waitForTimeout(300);
  s = await snap();
  check('击败 Boss 播放通关结局对白', s.dialogue && s.dialogue.mode === 'duel' && /终章/.test(s.dialogue.title || '') &&
    /咳……好一剑/.test(s.dialogue.text || '') && s.save.firstClear === true,
    s.dialogue && s.dialogue.text);
  await shot('17-ending-duel.png');
  await page.evaluate(() => window.__inkDebug.skipDialogue());
  await wait(() => window.__inkDebug.snapshot().modal === 'ending');
  await page.waitForTimeout(250);
  await shot('18-ending-modal.png');
  await page.click('[data-action="ending-return"]');
  await wait(() => window.__inkDebug.snapshot().mode === 'hub');
  await page.waitForTimeout(350);
  s = await snap();
  check('通关后可回到墨庐且记录 firstClear', s.mode === 'hub' && s.save.firstClear === true && s.save.clears >= 1,
    'clears=' + s.save.clears);

  // 回墨庐后 after_first_clear
  const ayan2 = { x: W * 0.5, y: H * 0.68 };
  await page.evaluate(([x, y]) => window.__inkDebug.teleport(x, y + 75), [ayan2.x, ayan2.y]);
  await page.waitForTimeout(120);
  await page.keyboard.press('e');
  await wait(() => window.__inkDebug.snapshot().dialogue !== null);
  await page.waitForTimeout(250);
  s = await snap();
  check('墨庐对白切换为 after_first_clear', /真赢了/.test(s.dialogue && s.dialogue.text || ''), s.dialogue && s.dialogue.text);
  await shot('19-hub-after-clear.png');
  await page.evaluate(() => window.__inkDebug.skipDialogue());
  await wait(() => window.__inkDebug.snapshot().modal === 'compendium');
  await page.keyboard.press('Escape');
  await wait(() => window.__inkDebug.snapshot().modal === null);

  finalSnapshot = await snap();
  check('浏览器控制台无报错', errors.length === 0, errors.join(' | '));
  check('离线单文件无外部 http(s) 请求', externalRequests.length === 0, externalRequests.join(' | '));

  const failed = checks.filter((c) => !c.ok);
  const report = {
    generatedAt: new Date().toISOString(),
    bundle: path.basename(bundlePath),
    screenshotCount: 19,
    checks,
    errors,
    externalRequests,
    finalSnapshot: {
      mode: finalSnapshot.mode,
      save: finalSnapshot.save,
      chain: Object.keys(finalSnapshot.chain),
      dimensions: finalSnapshot.dimensions,
    },
  };
  writeFileSync(path.join(shotDir, 'verification-result.json'), JSON.stringify(report, null, 2), 'utf8');

  console.log('\n验收结果：' + (failed.length ? '失败 ' + failed.length + ' 项' : '全部 ' + checks.length + ' 项通过'));
  if (failed.length) {
    failed.forEach((f) => console.error('  - ' + f.name + '：' + f.detail));
    process.exitCode = 1;
  }
} catch (error) {
  console.error('验收脚本异常中断：', error);
  errors.push('verify-script: ' + error.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
