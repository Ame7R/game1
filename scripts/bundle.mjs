#!/usr/bin/env node
/**
 * 单文件离线打包：
 *  - 内联 src/core.js
 *  - 内联 docs/chapter1-story.json（脚本内联 JSON，兼容 file://）
 *  - 内联 assets/hero.jpg、boss.jpg、arena.jpg（base64 Data URI）
 *  - 生成 canjuan-gujian-prototype.html
 * 并在打包后自检：0 外部 http(s) 引用、无残留本地依赖、内联脚本 node --check 通过。
 */
import { readFileSync, writeFileSync, statSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

const indexHtml = read('index.html');
const coreJs = read('src/core.js');
const story = JSON.parse(read('docs/chapter1-story.json'));
const tutorial = JSON.parse(read('docs/chapter1-tutorial.json'));
const storyText = JSON.stringify(story, null, 2).replace(/<\/script/gi, '<\\/script');
const tutorialText = JSON.stringify(tutorial, null, 2).replace(/<\/script/gi, '<\\/script');

const assetFiles = {
  'hero.jpg': 'assets/hero.jpg',
  'boss.jpg': 'assets/boss.jpg',
  'arena.jpg': 'assets/arena.jpg',
};
const dataUris = {};
for (const [name, rel] of Object.entries(assetFiles)) {
  const buffer = readFileSync(path.join(root, rel));
  dataUris[name] = 'data:image/jpeg;base64,' + buffer.toString('base64');
}

let html = indexHtml;

const coreTag = '<script src="./src/core.js"></script>';
if (html.includes(coreTag)) {
  html = html.replace(coreTag, () => '<script>\n' + coreJs.replace(/<\/script/gi, '<\\/script') + '\n</script>');
} else if (!html.includes('root.InkCore') && !html.includes('window.InkCore')) {
  throw new Error('index.html 中未找到核心逻辑，请先执行 node scripts/build-index.mjs');
}

html = html.replace(
  /<script[^>]*id="story-inline"[^>]*>[\s\S]*?<\/script>/,
  () => '<script id="story-inline" type="application/json">\n' + storyText + '\n</script>'
);
html = html.replace(
  /<script[^>]*id="tutorial-inline"[^>]*>[\s\S]*?<\/script>/,
  () => '<script id="tutorial-inline" type="application/json">\n' + tutorialText + '\n</script>'
);

if (!html.includes('window.__INK_BUNDLED__ = false;')) {
  throw new Error('index.html 中未找到离线标记 window.__INK_BUNDLED__ = false;');
}
html = html.replace('window.__INK_BUNDLED__ = false;', 'window.__INK_BUNDLED__ = true;');

for (const [name, uri] of Object.entries(dataUris)) {
  html = html.split('./assets/' + name).join(uri);
}

const outPath = path.join(root, 'canjuan-gujian-prototype.html');
writeFileSync(outPath, html, 'utf8');

/* -------------------------- 打包自检 -------------------------- */

const problems = [];
const htmlWithoutDataUris = html.replace(/data:[^"\s]+/gi, '');
if (/https?:\/\//i.test(htmlWithoutDataUris)) problems.push('发现 http(s) 外部引用');
if (html.includes('src="./src/core.js"')) problems.push('仍存在外部 core.js 引用');
if (/\.\/assets\/[a-z]+\.jpg/i.test(html)) problems.push('仍存在外部 assets 图片引用');
if (!html.includes('id="tutorial-inline"') || !html.includes('墨庐 · 试剑坪')) {
  problems.push('缺少内联试剑教学 JSON');
}
if (/fetch\('\.\/docs\/chapter1-story\.json'/.test(html)) {
  // 只有在 bundled 标记为 true 时才会跳过 fetch；保留源码用于回退，不算外部依赖。
}
const dataUriCount = (html.match(/data:image\/jpeg;base64,/g) || []).length;
const uniqueInlineImages = Object.values(dataUris).filter((uri) => html.includes(uri)).length;
if (uniqueInlineImages < 3) problems.push('base64 内联图片不足 3 张，实际 ' + uniqueInlineImages + ' 张');

const inlineScripts = [];
const scriptRe = /<script([^>]*)>([\s\S]*?)<\/script>/gi;
let match;
while ((match = scriptRe.exec(html)) !== null) {
  const attrs = match[1] || '';
  const code = match[2] || '';
  if (/type\s*=\s*["']application\/json["']/i.test(attrs)) continue;
  if (/\bsrc\s*=/i.test(attrs)) continue;
  if (!code.trim()) continue;
  inlineScripts.push(code);
}

const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'canjuan-bundle-'));
const checked = [];
try {
  inlineScripts.forEach((code, i) => {
    const file = path.join(tmpDir, 'inline-' + i + '.js');
    writeFileSync(file, code, 'utf8');
    const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    checked.push({ index: i, ok: res.status === 0, stderr: (res.stderr || '').trim() });
    if (res.status !== 0) problems.push('内联脚本 #' + i + ' node --check 失败：' + (res.stderr || '').trim().split('\n')[0]);
  });
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}

const size = statSync(outPath).size;
console.log('已生成 canjuan-gujian-prototype.html');
console.log('  大小：' + (size / 1024 / 1024).toFixed(2) + ' MB');
console.log('  内联图片（base64 Data URI）：' + uniqueInlineImages + ' / 3（出现 ' + dataUriCount + ' 处）');
console.log('  内联脚本：' + inlineScripts.length + ' 段，node --check 通过 ' + checked.filter((c) => c.ok).length + ' 段');
console.log('  外部 http(s) 引用：' + (problems.some((p) => p.includes('http')) ? '有' : '0'));

if (problems.length) {
  console.error('打包自检失败：');
  problems.forEach((p) => console.error('  - ' + p));
  process.exitCode = 1;
} else {
  console.log('打包自检通过：单文件离线可直接渲染，3 张图片均已 base64 内联，0 外部 http(s) 引用。');
}
