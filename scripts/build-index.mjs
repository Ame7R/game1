#!/usr/bin/env node
/**
 * 将 src 下的模板、样式、游戏运行时与剧本 JSON 组装为可上线的 index.html。
 * 核心逻辑以内联为主，并保留 ./src/core.js 作为先加载的外部脚本；
 * 外部脚本失败时由内联回退接上，避免发布环境把页面卡在「墨迹未干……」。
 * 主线剧本与试剑教学 JSON、三张立绘/战场图全部内联，运行时不再依赖可能失败的外部文件。
 */
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8');

const template = read('src/index.template.html');
const style = read('src/style.css');
const game = read('src/game.js');
const core = read('src/core.js');
const story = JSON.parse(read('docs/chapter1-story.json'));
const tutorial = JSON.parse(read('docs/chapter1-tutorial.json'));
const storyText = JSON.stringify(story, null, 2).replace(/<\/script/gi, '<\\/script');
const tutorialText = JSON.stringify(tutorial, null, 2).replace(/<\/script/gi, '<\\/script');
const coreText = core.replace(/<\/script/gi, '<\\/script');
const coreFallback = [
  'if (!window.InkCore) {',
  coreText,
  '}',
].join('\n');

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
const assetsJson = JSON.stringify(dataUris).replace(/<\/script/gi, '<\\/script');

const replaceOnce = (source, needle, replacement, label) => {
  if (!source.includes(needle)) throw new Error('模板缺少占位符：' + label);
  return source.replace(needle, () => replacement);
};

let html = template;
html = replaceOnce(html, '/*__STYLE__*/', style, 'style');
html = replaceOnce(html, '/*__STORY_JSON__*/', storyText, 'story');
html = replaceOnce(html, '/*__TUTORIAL_JSON__*/', tutorialText, 'tutorial');
html = replaceOnce(html, '/*__ASSETS_JSON__*/', assetsJson, 'assets');
html = replaceOnce(html, '/*__CORE_FALLBACK__*/', coreFallback, 'core');
html = replaceOnce(html, '/*__GAME_JS__*/', game, 'game');

for (const [name, uri] of Object.entries(dataUris)) {
  html = html.split('./assets/' + name).join(uri);
}

if (
  html.includes('/*__STYLE__*/') ||
  html.includes('/*__STORY_JSON__*/') ||
  html.includes('/*__TUTORIAL_JSON__*/') ||
  html.includes('/*__ASSETS_JSON__*/') ||
  html.includes('/*__CORE_FALLBACK__*/') ||
  html.includes('/*__GAME_JS__*/')
) {
  throw new Error('仍有未替换的模板占位符');
}
if (!html.includes('<script src="./src/core.js"></script>')) {
  throw new Error('index.html 缺少 ./src/core.js 引用');
}
if (!html.includes('window.InkCore') && !html.includes('root.InkCore')) {
  throw new Error('index.html 缺少内联核心逻辑回退');
}
if (!html.includes('id="story-inline"')) {
  throw new Error('index.html 缺少内联剧本');
}
if (!html.includes('id="tutorial-inline"') || !html.includes('墨庐 · 试剑坪') || !html.includes('直接出画')) {
  throw new Error('index.html 缺少内联试剑教学');
}
if (!html.includes('window.__INK_ASSETS__')) {
  throw new Error('index.html 缺少内联图片表');
}
const uniqueInlineImages = Object.values(dataUris).filter((uri) => html.includes(uri)).length;
if (uniqueInlineImages < 3) {
  throw new Error('index.html 内联图片不足 3 张，实际 ' + uniqueInlineImages + ' 张');
}
if (/\.\/assets\/[a-z]+\.jpg/i.test(html)) {
  throw new Error('index.html 仍残留外部 assets 图片引用');
}

const out = path.join(root, 'index.html');
writeFileSync(out, html, 'utf8');
const bytes = statSync(out).size;
console.log('已生成 index.html');
console.log('  大小：' + (bytes / 1024).toFixed(1) + ' KB');
console.log('  剧情条目：' + story.rooms.length + ' 房 / ' + story.masters.length + ' 宗师 / ' + story.events.length + ' 奇遇');
console.log('  试剑教学：' + tutorial.room.name + ' / ' + tutorial.steps.length + ' 步');
console.log('  核心逻辑：先载入 ./src/core.js，失败则使用内联回退');
console.log('  剧本：主线与试剑 JSON 均以内联为准');
console.log('  美术：hero / boss / arena 已内联为 data URI');
