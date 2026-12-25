import * as THREE from '../vendor/three.module.js';
import { EffectComposer } from '../vendor/postprocessing/EffectComposer.js';
import { RenderPass } from '../vendor/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../vendor/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../vendor/postprocessing/OutputPass.js';
import { createEnvironment } from './fx.js';
import { createHero } from './hero.js';
import { setThemeName, themeState } from './theme.js';

const clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// ============ DOM ============
const canvas = document.getElementById('scene');
const codePanelEl = document.getElementById('codePanel');
const codeLinesEl = document.getElementById('codeLines');
const codeViewportEl = document.getElementById('codeViewport');
const codeFileEl = document.getElementById('codeFile');
const lyricsEl = document.getElementById('lyrics');
const lyricEnEl = document.getElementById('lyricEn');
const lyricZhEl = document.getElementById('lyricZh');
const wishEl = document.getElementById('wish');
const gateEl = document.getElementById('gate');
const orbitHintEl = document.getElementById('orbitHint');
const brandEl = document.getElementById('brand');
const btnView = document.getElementById('btnView');
const btnColor = document.getElementById('btnColor');
const btnMute = document.getElementById('btnMute');
const btnReplay = document.getElementById('btnReplay');
const paletteEl = document.getElementById('palettePanel');
const rngHue = document.getElementById('rngHue');
const rngSat = document.getElementById('rngSat');
const rngBri = document.getElementById('rngBri');
const hueVal = document.getElementById('hueVal');
const satVal = document.getElementById('satVal');
const briVal = document.getElementById('briVal');
const btnResetColor = document.getElementById('btnResetColor');

// ============ 渲染器 / 后期 ============
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
renderer.setClearColor(0x01040a, 1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
let DPR = Math.min(window.devicePixelRatio || 1, 1.75);
let W = 1, H = 1;
renderer.setPixelRatio(DPR);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x061626, 0.0022);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1400);
const env = createEnvironment(scene);
const hero = createHero(scene, renderer);

const composer = new EffectComposer(renderer);
composer.setPixelRatio(DPR);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
const bloomPass = new UnrealBloomPass(new THREE.Vector2(1440, 900), 0.30, 0.5, 0.46);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// ============ 相机 ============
const cam = { view: 0, target: 0, orbit: 0, spin: 0.1, orbitSpeed: 0.14, zoom: 1, yawOff: 0, pitchOff: 0, dragging: false, lastX: 0, lastY: 0 };
const camState = { x: 0, y: 16, z: 60 };

function resize() {
  W = window.innerWidth; H = window.innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(DPR);
  renderer.setSize(W, H, false);
  composer.setPixelRatio(DPR);
  composer.setSize(W, H);
  bloomPass.resolution.set(Math.round(W * DPR), Math.round(H * DPR));
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  // uScale：粒子尺寸以 1440x900 为基准，随矮边缩放
  const uScale = Math.min(W, H) * DPR * 0.58;
  env.resize(uScale);
  hero.resize(uScale);
  wishFx.resize();
}
window.addEventListener('resize', resize);

function camParams() {
  const e = smooth(cam.view);
  // cam.view 0 = 远景（开场），1 = 近景（推近后呈现文字与祝福）
  // 竖屏手机：拉远镜头并下移构图中心，把 3D 内容夹在顶部代码区与底部歌词/寄语之间
  const narrow = window.innerWidth < 700 && window.innerHeight > window.innerWidth * 1.05;
  if (narrow) {
    return {
      dist: lerp(120, 76, e),
      focusY: lerp(12.0, 12.6, e),
      elev: lerp(0.20, 0.13, e),
      fov: lerp(48, 52, e),
    };
  }
  const dist = lerp(100, 57, e);
  const focusY = lerp(11.5, 14.4, e);
  const elev = lerp(0.24, 0.14, e);
  const fov = lerp(46, 50, e);
  return { dist, focusY, elev, fov };
}

// ============ 代码面板：滚动播放本项目源码 ============
const CODE_SRC = Array.isArray(window.PROJECT_CODE) ? window.PROJECT_CODE : [];
const CODE_LINES = [];
let CODE_TOTAL = 1;
const JS_KW = new Set(('import export from as let const var function return if else for while of in new class extends this super ' +
  'try catch finally throw typeof instanceof await async yield switch case break continue default delete void do static null true false undefined').split(' '));
const escHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function tokenizeJsLine(text, state) {
  const toks = [];
  let i = 0;
  const push = (s, c) => { if (s) toks.push({ t: s, c: c || '' }); };
  while (i < text.length) {
    if (state.block) {
      const end = text.indexOf('*/', i);
      if (end === -1) { push(text.slice(i), 'cm'); break; }
      push(text.slice(i, end + 2), 'cm'); i = end + 2; state.block = false; continue;
    }
    const ch = text[i];
    if (ch === '/' && text[i + 1] === '/') { push(text.slice(i), 'cm'); break; }
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end === -1) { push(text.slice(i), 'cm'); state.block = true; break; }
      push(text.slice(i, end + 2), 'cm'); i = end + 2; continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1, closed = false;
      while (j < text.length) {
        if (text[j] === '\\') { j += 2; continue; }
        if (text[j] === ch) { closed = true; break; }
        j++;
      }
      const end = closed ? j + 1 : text.length;
      push(text.slice(i, end), 'str'); i = end; continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(text[i + 1] || ''))) {
      const m = /^(?:0[xXbBoO][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/.exec(text.slice(i));
      push(m ? m[0] : ch, 'num'); i += m ? m[0].length : 1; continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      const m = /^[A-Za-z_$][\w$]*/.exec(text.slice(i));
      const word = m[0];
      const rest = text.slice(i + word.length);
      let k = 0; while (rest[k] === ' ') k++;
      const prev = i > 0 ? text[i - 1] : '';
      if (JS_KW.has(word) && prev !== '.') push(word, 'kw');
      else if (rest[k] === '(') push(word, 'fn');
      else if (/^[A-Z][A-Za-z0-9_$]*$/.test(word)) push(word, 'cls');
      else push(word);
      i += word.length; continue;
    }
    push(ch); i++;
  }
  return toks;
}

function tokenizeHtmlLine(text, state) {
  const toks = [];
  let i = 0;
  const push = (s, c) => { if (s) toks.push({ t: s, c: c || '' }); };
  while (i < text.length) {
    if (state.comment) {
      const end = text.indexOf('-->', i);
      if (end === -1) { push(text.slice(i), 'cm'); break; }
      push(text.slice(i, end + 3), 'cm'); i = end + 3; state.comment = false; continue;
    }
    const lt = text.indexOf('<', i);
    if (lt === -1) { push(text.slice(i)); break; }
    if (lt > i) push(text.slice(i, lt));
    if (text.startsWith('<!--', lt)) {
      const end = text.indexOf('-->', lt + 4);
      if (end === -1) { push(text.slice(lt), 'cm'); state.comment = true; break; }
      push(text.slice(lt, end + 3), 'cm'); i = end + 3; continue;
    }
    const gt = text.indexOf('>', lt);
    const endTag = gt === -1 ? text.length : gt + 1;
    let j = lt;
    push('<', 'pun'); j++;
    if (text[j] === '/') { push('/', 'pun'); j++; }
    if (text[j] === '!') { push('!', 'pun'); j++; }
    let k = j;
    while (k < endTag && /[A-Za-z0-9-]/.test(text[k])) k++;
    push(text.slice(j, k), 'kw'); j = k;
    while (j < endTag) {
      const c = text[j];
      if (c === '>') { push('>', 'pun'); j++; break; }
      if (/\s/.test(c)) {
        let e = j; while (e < endTag && /\s/.test(text[e])) e++;
        push(text.slice(j, e)); j = e; continue;
      }
      if (c === '=') { push('=', 'pun'); j++; continue; }
      if (c === '"' || c === "'") {
        let e = j + 1; while (e < endTag && text[e] !== c) e++;
        const end = Math.min(e + 1, endTag);
        push(text.slice(j, end), 'str'); j = end; continue;
      }
      if (c === '/') { push('/', 'pun'); j++; continue; }
      let e = j; while (e < endTag && !/[\s=>"'\/]/.test(text[e])) e++;
      if (e === j) { push(text[j], 'pun'); j++; } else { push(text.slice(j, e), 'attr'); j = e; }
    }
    i = endTag;
  }
  return toks;
}

function tokenizeCssLine(text, state) {
  const toks = [];
  let i = 0;
  const push = (s, c) => { if (s) toks.push({ t: s, c: c || '' }); };
  while (i < text.length) {
    if (state.block) {
      const end = text.indexOf('*/', i);
      if (end === -1) { push(text.slice(i), 'cm'); break; }
      push(text.slice(i, end + 2), 'cm'); i = end + 2; state.block = false; continue;
    }
    const ch = text[i];
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end === -1) { push(text.slice(i), 'cm'); state.block = true; break; }
      push(text.slice(i, end + 2), 'cm'); i = end + 2; continue;
    }
    if (ch === '{') { state.inBlock += 1; push(ch, 'pun'); i++; continue; }
    if (ch === '}') { state.inBlock = Math.max(0, state.inBlock - 1); push(ch, 'pun'); i++; continue; }
    if (ch === '"' || ch === "'") {
      let e = i + 1; while (e < text.length && text[e] !== ch) { if (text[e] === '\\') e++; e++; }
      const end = Math.min(e + 1, text.length);
      push(text.slice(i, end), 'str'); i = end; continue;
    }
    if (ch === '#' || /[0-9]/.test(ch) || (ch === '-' && /[0-9.]/.test(text[i + 1] || '')) || (ch === '.' && /[0-9]/.test(text[i + 1] || ''))) {
      const m = /^(?:#[0-9a-fA-F]{3,8}\b|-?\d*\.?\d+(?:[a-z%]+)?)/.exec(text.slice(i));
      if (m) { push(m[0], 'num'); i += m[0].length; continue; }
    }
    if (ch === '@') {
      const m = /^@[\w-]+/.exec(text.slice(i));
      if (m) { push(m[0], 'kw'); i += m[0].length; continue; }
    }
    if (/[A-Za-z_-]/.test(ch)) {
      const m = /^[A-Za-z_-][\w-]*/.exec(text.slice(i));
      const word = m[0];
      const rest = text.slice(i + word.length);
      let k = 0; while (rest[k] === ' ' || rest[k] === '\t') k++;
      if (state.inBlock && rest[k] === ':') push(word, 'attr');
      else if (state.inBlock && rest[k] === '(') push(word, 'fn');
      else if (!state.inBlock) push(word, 'kw');
      else push(word);
      i += word.length; continue;
    }
    push(ch); i++;
  }
  return toks;
}

(function buildCodeLines() {
  let t = 0;
  for (const f of CODE_SRC) {
    const name = String(f.file || '');
    const ext = (name.split('.').pop() || '').toLowerCase();
    const raw = String(f.text == null ? '' : f.text).replace(/\r\n/g, '\n');
    const lines = raw.split('\n');
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    const hdrText = '── ' + name + ' · ' + lines.length + ' 行 ──';
    CODE_LINES.push({ hdr: true, text: hdrText, file: name, start: t, dur: 0.42, toks: [{ t: hdrText, c: '' }], len: hdrText.length });
    t += 0.42;
    const isHtml = ext === 'html' || ext === 'htm';
    const isCss = ext === 'css';
    const st = isHtml ? { comment: false } : (isCss ? { block: false, inBlock: 0 } : { block: false });
    const tok = isHtml ? tokenizeHtmlLine : (isCss ? tokenizeCssLine : tokenizeJsLine);
    for (let i = 0; i < lines.length; i++) {
      const textLine = lines[i];
      let toks;
      try { toks = tok(textLine, st); } catch (err) { toks = [{ t: textLine, c: '' }]; }
      const len = textLine.length;
      const dur = len === 0 ? 0.09 : Math.min(1.35, 0.085 + len * 0.0085);
      CODE_LINES.push({ hdr: false, no: i + 1, text: textLine, file: name, start: t, dur, toks, len });
      t += dur;
    }
  }
  CODE_TOTAL = Math.max(t, 1);
})();

function renderHtml(toks, count) {
  let html = '', left = count;
  for (let i = 0; i < toks.length && left > 0; i++) {
    const tk = toks[i], part = tk.t.slice(0, left);
    left -= tk.t.length;
    html += tk.c ? '<span class="' + tk.c + '">' + escHtml(part) + '</span>' : escHtml(part);
  }
  return html;
}
function makeCodeLi(rec) {
  const li = document.createElement('li');
  const tx = document.createElement('span');
  tx.className = 'tx';
  if (rec.hdr) { li.className = 'hdr'; tx.textContent = rec.text; li.appendChild(tx); return { li, tx }; }
  const ln = document.createElement('span');
  ln.className = 'ln'; ln.textContent = String(rec.no);
  li.appendChild(ln); li.appendChild(tx);
  return { li, tx };
}
let codeClock = 0, codeCur = -1, codeLi = null, codeTx = null, codeCount = -1;
let codeScroll = 0, codeScrollTarget = 0;
function trimCodeDom() {
  const KEEP = 72;
  while (codeLinesEl.children.length > KEEP) {
    const first = codeLinesEl.firstElementChild;
    const h = first.offsetHeight;
    codeLinesEl.removeChild(first);
    codeScroll = Math.max(0, codeScroll - h);
    codeScrollTarget = Math.max(0, codeScrollTarget - h);
  }
}
function codeReset() {
  codeClock = 0; codeCur = -1; codeLi = null; codeTx = null; codeCount = -1;
  codeScroll = 0; codeScrollTarget = 0;
  codeLinesEl.innerHTML = '';
  codeLinesEl.style.transform = 'translate3d(0,0,0)';
  codeFileEl.textContent = '';
}
function updateCode(dt) {
  if (!CODE_LINES.length) return;
  if (!timeline.started) return;   // 点击 For Ya 后才开始滚动显示
  const step = Math.min(dt, 0.05);
  if (!window.__noelPaused) codeClock = (codeClock + step) % CODE_TOTAL;
  let lo = 0, hi = CODE_LINES.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (CODE_LINES[mid].start <= codeClock) lo = mid; else hi = mid - 1;
  }
  if (lo !== codeCur) {
    if (lo < codeCur) {
      codeLinesEl.innerHTML = '';
      codeScroll = 0; codeScrollTarget = 0;
      codeLi = null; codeTx = null; codeCount = -1;
      codeCur = lo - 1;
    }
    if (codeCur >= 0 && codeLi) {
      codeLi.classList.remove('current');
      if (codeTx && !CODE_LINES[codeCur].hdr) codeTx.innerHTML = renderHtml(CODE_LINES[codeCur].toks, CODE_LINES[codeCur].len);
    }
    for (let k = Math.max(codeCur + 1, lo - 24); k < lo; k++) {
      const made = makeCodeLi(CODE_LINES[k]);
      codeLinesEl.appendChild(made.li);
    }
    const rec = CODE_LINES[lo];
    const made = makeCodeLi(rec);
    codeLinesEl.appendChild(made.li);
    made.li.classList.add('current');
    codeLi = made.li; codeTx = made.tx; codeCount = -1; codeCur = lo;
    // if (!rec.hdr) codeFileEl.textContent = rec.file;  // 固定为 Christmas-tree-v1.0，不再随代码滚动切换
    trimCodeDom();
    codeScrollTarget = Math.max(0, codeLi.offsetTop - codeViewportEl.clientHeight * 0.66);
  }
  const rec = CODE_LINES[codeCur];
  if (rec.hdr) {
    if (codeCount < 0) { codeTx.textContent = rec.text; codeCount = 0; }
  } else {
    const p = clamp((codeClock - rec.start) / rec.dur, 0, 1);
    const cnt = Math.floor(p * rec.len);
    if (cnt !== codeCount) { codeCount = cnt; codeTx.innerHTML = renderHtml(rec.toks, cnt); }
  }
  if (codeLi) {
    const diff = codeScrollTarget - codeScroll;
    if (Math.abs(diff) > 0.05) {
      codeScroll += diff * (1 - Math.exp(-step * 6));
      if (Math.abs(codeScrollTarget - codeScroll) < 0.05) codeScroll = codeScrollTarget;
    }
    codeLinesEl.style.transform = 'translate3d(0,' + (-codeScroll).toFixed(2) + 'px,0)';
  }
}

// ============ 背景音乐：Mistletoe + 双语字幕 ============
// 时间戳基于 Album Version LRC，前奏约 3s；LYRIC_OFFSET 用来微调（秒）
const LYRIC_OFFSET = 0.15;
const LYRICS = [
  { t: 3.28, en: "It's the most beautiful time of the year", zh: "这是一年中最美好的时光" },
  { t: 5.83, en: "Lights fill the streets spreading so much cheer", zh: "灯火点亮长街，处处洋溢欢笑" },
  { t: 8.93, en: "I should be playing in the winter snow", zh: "我本该在冬雪里尽情嬉戏" },
  { t: 11.68, en: "But imma be under the mistletoe", zh: "可我呀，要站在槲寄生下" },
  { t: 14.66, en: "I don't want to miss out on the holiday", zh: "不想错过这节日的每一刻" },
  { t: 17.43, en: "But I can't stop staring at your face", zh: "目光却离不开你的脸庞" },
  { t: 20.67, en: "I should be playing in the winter snow", zh: "我本该在冬雪里尽情嬉戏" },
  { t: 23.72, en: "But imma be under the mistletoe", zh: "可我呀，要站在槲寄生下" },
  { t: 26.46, en: "With you, shawty with you", zh: "和你，亲爱的，和你一起" },
  { t: 29.30, en: "With you, shawty with you", zh: "和你，亲爱的，和你一起" },
  { t: 32.57, en: "With you under the mistletoe", zh: "和你，在槲寄生之下" },
  { t: 38.33, en: "Everyone's gathering around the fire", zh: "大家围聚在炉火旁" },
  { t: 41.26, en: "Chestnuts roasting like a hot July", zh: "栗子烤得滚烫，恍若盛夏" },
  { t: 44.56, en: "I should be chillin' with my folks, I know", zh: "我本该陪在家人身边，我知道" },
  { t: 47.21, en: "But imma be under the mistletoe", zh: "可我呀，要站在槲寄生下" },
  { t: 50.49, en: "Word on the street Santa's coming tonight,", zh: "街坊都说，圣诞老人今夜会来" },
  { t: 53.33, en: "Reindeer's flying in the sky so high", zh: "驯鹿高高地掠过夜空" },
  { t: 56.52, en: "I should be making a list I know", zh: "我本该列好心愿清单，我知道" },
  { t: 59.37, en: "But imma be under the mistletoe", zh: "可我呀，要站在槲寄生下" },
  { t: 61.92, en: "With you, shawty with you", zh: "和你，亲爱的，和你一起" },
  { t: 64.53, en: "With you, shawty with you", zh: "和你，亲爱的，和你一起" },
  { t: 67.54, en: "With you under the mistletoe", zh: "和你，在槲寄生之下" },
  { t: 73.33, en: "With you, shawty with you", zh: "和你，亲爱的，和你一起" },
  { t: 80.00, en: "With you, shawty with you", zh: "和你，亲爱的，和你一起" },
  { t: 81.60, en: "With you under the mistletoe", zh: "和你，在槲寄生之下" },
  { t: 85.09, en: "Eh, love, the wise men followed the star", zh: "哦，亲爱的，智者追随星辰而来" },
  { t: 88.56, en: "The way I follow my heart", zh: "正如我追随自己的心" },
  { t: 92.56, en: "And it led me to a miracle", zh: "它引我走向一个奇迹" },
  { t: 96.63, en: "Eh love, don't you buy me nothing", zh: "哦，亲爱的，你不必为我买什么" },
  { t: 100.24, en: "I am feeling one thing, your lips on my lips", zh: "我只想念一件事——你的唇印在我的唇上" },
  { t: 106.34, en: "That's a very, merry Christmas", zh: "那便是最美好的圣诞" },
  { t: 109.52, en: "It's the most beautiful time of the year", zh: "这是一年中最美好的时光" },
  { t: 112.67, en: "Lights fill the streets spreading so much cheer", zh: "灯火点亮长街，处处洋溢欢笑" },
  { t: 115.48, en: "I should be playing in the winter snow", zh: "我本该在冬雪里尽情嬉戏" },
  { t: 118.60, en: "But imma be under the mistletoe", zh: "可我呀，要站在槲寄生下" },
  { t: 121.44, en: "I don't want to miss out on the holiday", zh: "不想错过这节日的每一刻" },
  { t: 124.50, en: "But I can't stop staring at your face", zh: "目光却离不开你的脸庞" },
  { t: 127.27, en: "I should be playing in the winter snow", zh: "我本该在冬雪里尽情嬉戏" },
  { t: 130.46, en: "But imma be under the mistletoe", zh: "可我呀，要站在槲寄生下" },
  { t: 133.07, en: "With you, shawty with you", zh: "和你，亲爱的，和你一起" },
  { t: 135.77, en: "With you, shawty with you", zh: "和你，亲爱的，和你一起" },
  { t: 139.03, en: "With you under the mistletoe", zh: "和你，在槲寄生之下" },
  { t: 144.90, en: "With you, shawty with you", zh: "和你，亲爱的，和你一起" },
  { t: 147.73, en: "With you, shawty with you", zh: "和你，亲爱的，和你一起" },
  { t: 150.61, en: "Shawty with you, under the mistletoe", zh: "亲爱的，和你，在槲寄生之下" },
  { t: 156.22, en: "Kiss me underneath the mistletoe", zh: "在槲寄生下吻我吧" },
  { t: 159.23, en: "Show me baby that you love me so-oh-oh", zh: "让我知道，你有多爱我" },
  { t: 163.15, en: "Oh, oh, ohhh", zh: "哦，哦，哦——" },
  { t: 168.14, en: "Kiss me underneath the mistletoe,", zh: "在槲寄生下吻我吧" },
  { t: 171.11, en: "Show me baby that you love me so-oh-oh", zh: "让我知道，你有多爱我" },
  { t: 175.76, en: "Oh, oh, ohhh", zh: "哦，哦，哦——" },
  { t: 182.60, en: "", zh: "" },
];
const Audio2 = (function () {
  const el = new Audio();
  el.preload = 'auto';
  el.loop = true;
  el.src = window.__NOEL_SINGLE_AUDIO || 'assets/mistletoe.mp3';
  let muted = false, started = false;
  function start() {
    if (started) { if (el.paused && !el.ended) el.play().catch(() => {}); return; }
    started = true;
    try { el.currentTime = 0; } catch (err) {}
    el.muted = muted;
    const pr = el.play();
    if (pr && pr.catch) pr.catch(() => {});
  }
  function restart() {
    started = true;
    try { el.currentTime = 0; } catch (err) {}
    el.muted = muted;
    const pr = el.play();
    if (pr && pr.catch) pr.catch(() => {});
  }
  function setMuted(m) { muted = !!m; el.muted = muted; }
  function isMuted() { return muted; }
  function time() { return el.currentTime || 0; }
  function seek(t) { try { el.currentTime = Math.max(0, Math.min(t, el.duration || 1e9)); } catch (err) {} }
  return { start, restart, setMuted, isMuted, time, seek, el };
})();

let curLyric = -2;
function updateLyrics() {
  if (!timeline.started) {
    if (curLyric !== -1) { lyricsEl.classList.remove('show', 'swap'); curLyric = -1; }
    return;
  }
  const t = Audio2.time() - LYRIC_OFFSET;
  let idx = -1;
  for (let i = 0; i < LYRICS.length; i++) {
    if (t >= LYRICS[i].t) idx = i; else break;
  }
  if (idx >= LYRICS.length - 1 || idx < 0) {
    if (curLyric !== -1) { lyricsEl.classList.remove('show', 'swap'); curLyric = -1; }
    return;
  }
  if (idx !== curLyric) {
    curLyric = idx;
    const line = LYRICS[idx];
    lyricEnEl.textContent = line.en;
    lyricZhEl.textContent = line.zh;
    lyricsEl.classList.add('show');
    lyricsEl.classList.remove('swap');
    void lyricsEl.offsetWidth;
    lyricsEl.classList.add('swap');
  }
  const line = LYRICS[idx];
  // 每行最后 0.55 秒略微淡出，等待下一句
  const next = LYRICS[idx + 1] ? LYRICS[idx + 1].t : line.t + 4;
  const left = next - t;
  const fade = clamp((left - 0.05) / 0.5, 0, 1);
  lyricsEl.style.setProperty('--lyric-fade', fade.toFixed(3));
}

// ============ 寄语：中央粒子聚合 → 流转至右侧 ============
const wishFxEl = document.getElementById('wishFx');
const WISH_TAU = Math.PI * 2;
const wrnd = (a, b) => a + Math.random() * (b - a);
const wishFx = (function createWishFx() {
  const cv = wishFxEl;
  const ctx = cv.getContext('2d');
  const GATHER = 1.6, HOLD = 2.6, FLOW_TOTAL = 2.65;
  let parts = [], state = 'idle', pt = 0, cdp = 1, cw = 0, chh = 0;
  let blockCY = 0, blockW = 0, blockH = 0;
  let litFired = false, colorOf = ['#f6fbff', '#ffd28a', '#7ff0d4'];
  const RED_COLOR = '#ff5555';   // 高亮短语「安乐无忧」的粒子色
  const easeInOut = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; };
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
  function setup() {
    cw = window.innerWidth; chh = window.innerHeight;
    cdp = Math.min(window.devicePixelRatio || 1, 1.5);
    cv.width = Math.max(2, Math.round(cw * cdp));
    cv.height = Math.max(2, Math.round(chh * cdp));
    ctx.setTransform(cdp, 0, 0, cdp, 0, 0);
  }
  function readColors() {
    const cs = getComputedStyle(document.body);
    return [
      '#f6fbff',
      cs.getPropertyValue('--accent-warm').trim() || '#ffd28a',
      cs.getPropertyValue('--accent').trim() || '#7ff0d4',
    ];
  }
  function fontOf(cs, fsPx) {
    return (cs.fontStyle && cs.fontStyle !== 'normal' ? cs.fontStyle + ' ' : '') + cs.fontWeight + ' ' + fsPx + 'px ' + cs.fontFamily;
  }
  function lsPx(cs, scale) { const v = parseFloat(cs.letterSpacing); return isNaN(v) ? 0 : v * scale; }
  function readMetrics(c, text, font, ls) {
    c.font = font; try { c.letterSpacing = ls + 'px'; } catch (e) {}
    const m = c.measureText(text);
    const px = parseFloat((font.match(/(\d+(?:\.\d+)?)px/) || [0, 24])[1]) || 24;
    return {
      w: m.width || text.length * px,
      asc: m.actualBoundingBoxAscent || px * 0.8,
      desc: m.actualBoundingBoxDescent || px * 0.22,
    };
  }
  // 离屏采样：返回文字墨点（相对绘制盒左上角）
  function ink(text, font, ls, boxW, boxH, baseline, step, cap) {
    const w = Math.max(2, Math.ceil(boxW)), h = Math.max(2, Math.ceil(boxH));
    const oc = document.createElement('canvas'); oc.width = w; oc.height = h;
    const c = oc.getContext('2d', { willReadFrequently: true });
    c.font = font; try { c.letterSpacing = ls + 'px'; } catch (e) {}
    c.textBaseline = 'alphabetic'; c.fillStyle = '#fff';
    c.fillText(text, 2, baseline);
    const data = c.getImageData(0, 0, w, h).data;
    const pts = [];
    for (let y = 0; y < h; y += step) {
      for (let x = 0; x < w; x += step) {
        if (data[(y * w + x) * 4 + 3] > 90) pts.push([x, y]);
      }
    }
    for (let i = pts.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0; const t = pts[i]; pts[i] = pts[j]; pts[j] = t;
    }
    if (cap && pts.length > cap) pts.length = cap;
    return pts;
  }
  function build() {
    const Wc = window.innerWidth, Hc = window.innerHeight;
    const h2 = wishEl.querySelector('h2');
    const lines = [...wishEl.querySelectorAll('.line')];
    const els = [h2, lines[0], lines[1] || lines[0]];
    // 兼容 .line 被拆成 2 行以上：除第一行外的文字都并入最后一行，避免丢字
    const tailText = (lines.length > 1 ? lines.slice(1) : lines).map((e) => e.textContent.trim()).join('');
    const roles = els.map((el, i) => ({ el, r: i, text: i === 2 ? tailText : el.textContent.trim() }));
    // 高亮短语（.hl，如「安乐无忧」）：在粒子字里单独着红色
    const hlEl = wishEl.querySelector('.hl');
    const hlText = hlEl ? hlEl.textContent.trim() : '';
    const hlRole = hlEl && hlEl.closest('.line') === lines[0] ? 1 : 2;
    const hlStart = hlText ? roles[hlRole].text.indexOf(hlText) : -1;
    const hlLen = hlText.length;
    const h2cs = getComputedStyle(h2), lcs = getComputedStyle(lines[0]);
    const mctx = document.createElement('canvas').getContext('2d');
    const mobile = Wc < 700;
    const k = clamp(Math.min(Wc / 1440, Hc / 900), 0.62, 1.25);
    const scaleUp = clamp(k * 1.15, 0.72, 1.26);
    const h2fs0 = parseFloat(h2cs.fontSize), lfs0 = parseFloat(lcs.fontSize);
    // 字号下限：手机也要足够大，点阵笔画才不会断成一格一格
    const fsC = mobile
      ? [Math.max(38, h2fs0 * 2.7), Math.max(20, lfs0 * 1.75), Math.max(20, lfs0 * 1.75)]
      : [Math.max(34, h2fs0 * 2.3 * scaleUp), Math.max(20, lfs0 * 1.95 * scaleUp), Math.max(20, lfs0 * 1.95 * scaleUp)];
    const mb0 = parseFloat(h2cs.marginBottom) || 14;
    const gap0 = mobile ? 14 : Math.max(8, mb0 * scaleUp), gap1 = mobile ? 8 : Math.max(4, 6 * scaleUp);
    const maxBlockW = Wc * (mobile ? 0.88 : 0.86);
    // 中央块布局（宽度超限就整体等比缩字号，保证不出屏）
    let mC, totalH, blockW0;
    const layoutCentral = () => {
      mC = roles.map((o) => {
        const cs = o.r === 0 ? h2cs : lcs;
        const fs = fsC[o.r];
        const font = fontOf(cs, fs);
        const ls = lsPx(cs, fs / (o.r === 0 ? h2fs0 : lfs0));
        const mm = readMetrics(mctx, o.text, font, ls);
        return { font, ls, mm, lineH: Math.ceil(mm.asc + mm.desc), cs, fs };
      });
      totalH = mC[0].lineH + mC[1].lineH + mC[2].lineH + gap0 + gap1;
      blockW0 = Math.max(mC[0].mm.w, mC[1].mm.w, mC[2].mm.w);
      if (blockW0 > maxBlockW) {
        const s = maxBlockW / blockW0;
        for (let i = 0; i < 3; i++) fsC[i] = Math.max(18, fsC[i] * s);
        return false;
      }
      return true;
    };
    for (let pass = 0; pass < 3; pass++) { if (layoutCentral()) break; }
    const blockTop = Hc * 0.41 - totalH / 2;
    blockCY = blockTop + totalH / 2;
    blockH = totalH;
    blockW = blockW0;
    const tops = [blockTop, blockTop + mC[0].lineH + gap0, blockTop + mC[0].lineH + gap0 + mC[1].lineH + gap1];
    const capC = mobile ? 9000 : 2400, capR = mobile ? 1200 : 2200;
    const ptsC = [], ptsR = [];
    for (let r = 0; r < 3; r++) {
      const o = roles[r], mc = mC[r];
      const wC = mc.mm.w + 6;
      const leftC = Wc / 2 - mc.mm.w / 2;
      const rect = o.el.getBoundingClientRect();
      const cs = getComputedStyle(o.el);
      const fsR = parseFloat(cs.fontSize);
      const fontR = fontOf(cs, fsR);
      const lsR = lsPx(cs, 1);
      const mr = readMetrics(mctx, o.text, fontR, lsR);
      const bw = Math.max(rect.width, mr.w + 6);
      const bh = Math.max(rect.height, mr.asc + mr.desc + 4);
      const baseR = (bh - (mr.asc + mr.desc)) / 2 + mr.asc;
      // 高亮短语的红色区间：中央用排版字宽推算，右侧直接用 DOM 里 .hl 的矩形
      let redC0 = -1, redC1 = -1, redR0 = -1, redR1 = -1;
      if (r === hlRole && hlStart >= 0) {
        const pre = roles[r].text.slice(0, hlStart);
        const red = roles[r].text.slice(hlStart, hlStart + hlLen);
        redC0 = 2 + readMetrics(mctx, pre, mc.font, mc.ls).w;
        redC1 = redC0 + readMetrics(mctx, red, mc.font, mc.ls).w;
        const hr = hlEl.getBoundingClientRect();
        redR0 = hr.left - rect.left; redR1 = hr.right - rect.left;
      }
      const cpts = ink(o.text, mc.font, mc.ls, wC, mc.lineH, mc.mm.asc, 1, capC);
      ptsC.push(cpts.map(([x, y]) => [leftC + x - 2, tops[r] + y, (redC0 >= 0 && x >= redC0 - 1 && x <= redC1 + 1) ? 1 : 0]));
      const rpts = ink(o.text, fontR, lsR, bw, bh, baseR, 1, capR);
      ptsR.push(rpts.map(([x, y]) => [rect.left + x, rect.top + y, (redR0 >= 0 && x >= redR0 - 1 && x <= redR1 + 1) ? 1 : 0]));
    }
    colorOf = readColors();
    dotSprites.clear();
    const N = mobile ? 8600 : 2600;
    const raw = [ptsC[0].length * ptsR[0].length, ptsC[1].length * ptsR[1].length, ptsC[2].length * ptsR[2].length];
    const rawSum = raw[0] + raw[1] + raw[2] || 1;
    const share = raw.map((v) => Math.max(0.22, v / rawSum));
    const shareSum = share[0] + share[1] + share[2];
    for (let r = 0; r < 3; r++) share[r] /= shareSum;
    for (let r = 0; r < 3; r++) {
      // 中央字形优先足够密；目标点不足时按需复用（右侧 DOM 字号小、墨点少）
      const n = mobile ? Math.min(ptsC[r].length, Math.round(N * share[r])) : Math.min(ptsC[r].length, ptsR[r].length, Math.round(N * share[r]));
      share[r] = n;
    }
    const out = [];
    for (let r = 0; r < 3; r++) {
      const n = share[r];
      const poolRed = ptsR[r].filter((p) => p[2] === 1);
      const poolPlain = ptsR[r].filter((p) => p[2] !== 1);
      let iRed = 0, iPlain = 0;
      for (let j = 0; j < n; j++) {
        const c = ptsC[r][j];
        const flag = c[2] === 1 ? 1 : 0;
        const pool = flag ? poolRed : poolPlain;
        let t;
        if (pool.length) t = flag ? pool[iRed++ % pool.length] : pool[iPlain++ % pool.length];
        else t = ptsR[r][(Math.random() * ptsR[r].length) | 0];
        const dx = t[0] - c[0], dy = t[1] - c[1];
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        const ang = wrnd(0, WISH_TAU), rr = wrnd(0.18, 0.95);
        out.push({
          cx: c[0], cy: c[1], tx: t[0], ty: t[1],
          sx: Wc / 2 + Math.cos(ang) * rr * Wc * 0.23, sy: blockCY + Math.sin(ang) * rr * Hc * 0.19,
          nx, ny, len,
          delay: wrnd(0, 0.55), gDur: wrnd(0.95, 1.45), curlG: wrnd(-1, 1) * wrnd(10, 32),
          fDelay: wrnd(0, 0.62), fDur: wrnd(1.0, 1.45), curve: wrnd(-1, 1) * Math.min(130, len * 0.24),
          size: r === 0 ? wrnd(1.05, 1.5) : wrnd(0.95, 1.30), ph: wrnd(0, WISH_TAU), role: r, red: flag === 1, tw: wrnd(1.2, 2.8),
        });
      }
    }
    return out;
  }
  function finish() {
    state = 'done'; parts = [];
    ctx.clearRect(0, 0, cw, chh);
    if (!litFired) { litFired = true; if (wishFx && wishFx.onLight) wishFx.onLight(); }
  }
  function activate() {
    setup();
    parts = build();
    state = 'gather'; pt = 0; litFired = false;
    ctx.clearRect(0, 0, cw, chh);
  }
  function reset() {
    state = 'idle'; parts = []; pt = 0; litFired = false;
    if (ctx) ctx.clearRect(0, 0, cw, chh);
  }
  // 预烘焙光点精灵（亮核 + 柔光晕），再按主题色着色：比方块更细腻、笔画不断
  const dotSprites = new Map();
  function spriteOf(col) {
    let sp = dotSprites.get(col);
    if (sp) return sp;
    const S = 64, oc = document.createElement('canvas'); oc.width = S; oc.height = S;
    const c = oc.getContext('2d');
    const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.52, 'rgba(255,255,255,1)');
    g.addColorStop(0.74, 'rgba(255,255,255,0.55)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, S, S);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = col; c.fillRect(0, 0, S, S);
    dotSprites.set(col, oc);
    return oc;
  }
  function dot(px, py, s, a, col) {
    if (a <= 0.003) return;
    const d = s * 1.7;
    ctx.globalAlpha = Math.min(1, a);
    ctx.drawImage(spriteOf(col), px - d / 2, py - d / 2, d, d);
  }
  function update(dt, now) {
    if (state === 'idle' || state === 'done' || !parts.length) return;
    pt += dt;
    ctx.clearRect(0, 0, cw, chh);
    // 中央暗幕：把场景压暗，让粒子字浮出来（聚合时渐入，流转时渐出）
    const gEnd0 = GATHER, hEnd0 = GATHER + HOLD, fEnd0 = hEnd0 + FLOW_TOTAL;
    let scrim = 0;
    if (pt < gEnd0) scrim = smooth(clamp((pt - gEnd0 * 0.25) / (gEnd0 * 0.75), 0, 1));
    else if (pt < hEnd0) scrim = 1;
    else scrim = 1 - smooth(clamp((pt - hEnd0) / 1.0, 0, 1));
    if (scrim > 0.002) {
      const rad = Math.max(blockW * 1.05, blockH * 1.5, cw * 0.66, 380);
      const gr = ctx.createRadialGradient(cw / 2, blockCY, rad * 0.06, cw / 2, blockCY, rad);
      gr.addColorStop(0, 'rgba(2,7,14,' + (0.95 * scrim).toFixed(3) + ')');
      gr.addColorStop(0.52, 'rgba(2,7,14,' + (0.82 * scrim).toFixed(3) + ')');
      gr.addColorStop(0.80, 'rgba(2,7,14,' + (0.36 * scrim).toFixed(3) + ')');
      gr.addColorStop(1, 'rgba(2,7,14,0)');
      ctx.globalAlpha = 1; ctx.fillStyle = gr;
      ctx.fillRect(0, 0, cw, chh);
    }
    ctx.globalCompositeOperation = 'lighter';
    const gEnd = GATHER, hEnd = GATHER + HOLD, fEnd = hEnd + FLOW_TOTAL;
    if (!litFired && pt >= hEnd + 1.30) { litFired = true; if (wishFx && wishFx.onLight) wishFx.onLight(); }
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const col = p.red ? RED_COLOR : colorOf[p.role];
      if (pt < gEnd) {
        const local = pt - p.delay;
        if (local <= 0) {
          dot(p.sx, p.sy, p.size * 0.9, 0.22 + 0.18 * Math.sin(now * 1.8 + p.ph), col);
          continue;
        }
        const k = easeInOut(clamp(local / p.gDur, 0, 1));
        const swirl = Math.sin(Math.PI * k) * p.curlG;
        const px = lerp(p.sx, p.cx, k) + p.nx * swirl;
        const py = lerp(p.sy, p.cy, k) + p.ny * swirl;
        const a = clamp(local / 0.3, 0, 1) * (0.35 + 0.65 * k);
        dot(px, py, p.size * (0.75 + 0.45 * k), a, col);
      } else if (pt < hEnd) {
        const ht = pt - gEnd;
        const pop = clamp(ht / 0.4, 0, 1);
        const wob = Math.sin(now * 1.5 + p.ph);
        const px = p.cx + Math.sin(now * 0.9 + p.ph * 1.7) * 0.16;
        const py = p.cy + Math.cos(now * 1.1 + p.ph) * 0.16;
        const a = (0.93 + 0.07 * Math.sin(now * 2.4 + p.ph)) * pop;
        dot(px, py, p.size * (0.95 + 0.05 * wob), a, col);
      } else if (pt < fEnd) {
        const ft = pt - hEnd;
        const l = clamp((ft - p.fDelay) / p.fDur, 0, 1);
        const k = easeInOut(l);
        const off = Math.sin(Math.PI * k) * p.curve;
        const px = lerp(p.cx, p.tx, k) + p.nx * off;
        const py = lerp(p.cy, p.ty, k) + p.ny * off;
        const fadeAll = 1 - clamp((ft - (p.fDelay + p.fDur)) / 0.5, 0, 1);
        const a = (0.72 + 0.28 * Math.sin(now * 3.1 + p.ph)) * fadeAll;
        if (l > 0.03 && l < 0.985) {
          const l2 = clamp(l - 0.055, 0, 1), k2 = easeInOut(l2);
          const off2 = Math.sin(Math.PI * k2) * p.curve;
          dot(lerp(p.cx, p.tx, k2) + p.nx * off2, lerp(p.cy, p.ty, k2) + p.ny * off2, p.size * 0.9, a * 0.34, col);
          const l3 = clamp(l - 0.11, 0, 1), k3 = easeInOut(l3);
          const off3 = Math.sin(Math.PI * k3) * p.curve;
          dot(lerp(p.cx, p.tx, k3) + p.nx * off3, lerp(p.cy, p.ty, k3) + p.ny * off3, p.size * 0.8, a * 0.15, col);
        }
        dot(px, py, p.size, a, col);
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (pt >= fEnd) finish();
  }
  function resize() {
    setup();
    if (state === 'gather' || state === 'hold' || state === 'flow') parts = build();
  }
  return {
    activate, reset, finish, update, resize,
    get state() { return state; },
    get count() { return parts.length; },
    get dbg() { return { pt, cw, chh, cdp, roleN: [0,1,2].map(r => parts.filter(p => p.role === r).length) }; },
    onLight: null,
  };
})();

// ============ 时间线 / 交互 ============
// view: 0 = 远景（开场，代码在左上角打字）  1 = 近景（推近后呈现粒子云字、寄语与花体）
const T_ZOOM = 7.2;      // 开始推近
const T_FAR_UI = 8.8;    // 近景基本到位
const T_WISH = 9.4;      // 右侧寄语出现
const T_SCRIPT = 9.7;    // 底部花体出现
const timeline = { started: false, t: 0 };
let fired = {};
let wishShown = false, scriptShown = false, wishLit = false;
let farRequested = false;   // 只有主动点击「查看远景」才放雪橇出来
wishFx.onLight = () => {
  wishLit = true;
  wishEl.classList.remove('hidden');
  wishEl.classList.add('lit');
};

function setView(target) {
  cam.target = target;
  const near = target === 1;
  // 代码面板无论远近景都常驻、持续滚动；近景只切换寄语与花体
  if (timeline.started) codePanelEl.classList.remove('hidden');
  wishEl.classList.toggle('hidden', !near);
  if (!near) { wishFx.reset(); wishEl.classList.remove('lit'); }
  else if (wishLit) { wishEl.classList.add('lit'); }
  env.setSleighMode(farRequested && !near);
  brandEl.setAttribute('aria-pressed', target === 0 ? 'true' : 'false');
  brandEl.textContent = near ? '查看远景 ✦' : '近景回望 ✦';
}
function startAll() {
  if (timeline.started) return;
  timeline.started = true; timeline.t = 0;
  codeReset();
  codePanelEl.classList.remove('hidden');
  gateEl.classList.add('burst');
  window.setTimeout(() => gateEl.classList.add('gone'), 380);
  gateEl.setAttribute('aria-hidden', 'true');
  Audio2.start();
  updateMuteUI();
  if (orbitHintEl) {
    window.setTimeout(() => orbitHintEl.classList.add('show'), 2200);
    window.setTimeout(() => orbitHintEl.classList.remove('show'), 9000);
  }
}
function resetTimeline() {
  timeline.t = 0; fired = {};
  farRequested = false;
  wishShown = false; wishLit = false;
  wishEl.classList.remove('lit');
  wishFx.reset();
  hero.reset();
  codeReset();
  curLyric = -2;
  lyricsEl.classList.remove('show', 'swap');
  setView(0);
}
function updateEvents() {
  const t = timeline.t;
  if (!timeline.started) return;
  if (t >= T_ZOOM && !fired.zoom) { fired.zoom = true; setView(1); }
  if (t >= T_WISH && !fired.wish) { fired.wish = true; wishShown = true; wishFx.activate(); }
}
function updateMuteUI() {
  const m = Audio2.isMuted();
  btnMute.setAttribute('aria-pressed', m ? 'true' : 'false');
  btnMute.textContent = m ? '取消静音' : '静音';
}
function applyTheme(name) {
  setThemeName(name);
  document.body.dataset.theme = themeState.name;
  env.applyTheme(themeState.theme);
  hero.applyTheme(themeState.theme);
  const btns = document.querySelectorAll('[data-theme-btn]');
  btnLoop: for (const b of btns) b.setAttribute('aria-pressed', b.dataset.themeBtn === themeState.name ? 'true' : 'false');
}

gateEl.addEventListener('click', startAll);
gateEl.addEventListener('pointermove', (e) => {
  const r = gateEl.getBoundingClientRect();
  gateEl.style.setProperty('--gx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%');
  gateEl.style.setProperty('--gy', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
});
btnReplay.addEventListener('click', () => {
  if (!timeline.started) { startAll(); }
  else { resetTimeline(); Audio2.restart(); }
  gateEl.classList.add('gone');
});
brandEl.addEventListener('click', () => {
  if (!timeline.started) startAll();
  const next = cam.target === 1 ? 0 : 1;
  fired.zoom = true;          // 用户已经手动选了景别，不要再被开场自动推近覆盖
  farRequested = next === 0;
  setView(next);
});
btnView.addEventListener('click', () => {
  const on = btnView.getAttribute('aria-pressed') !== 'true';
  btnView.setAttribute('aria-pressed', on ? 'true' : 'false');
  cam.orbit = on ? 1 : 0;
  cam.orbitSpeed = on ? 0.55 : 0.14;
});
btnColor.addEventListener('click', () => {
  const open = paletteEl.classList.toggle('open');
  btnColor.setAttribute('aria-expanded', open ? 'true' : 'false');
});
btnMute.addEventListener('click', () => {
  Audio2.start();
  Audio2.setMuted(!Audio2.isMuted());
  updateMuteUI();
});
for (const btn of document.querySelectorAll('[data-theme-btn]')) {
  btn.addEventListener('click', () => applyTheme(btn.dataset.themeBtn));
}
function applyColorFilter() {
  const h = rngHue.value, s = rngSat.value, b = rngBri.value;
  canvas.style.filter = 'hue-rotate(' + h + 'deg) saturate(' + s + '%) brightness(' + b + '%)';
  hueVal.textContent = h + '°'; satVal.textContent = s + '%'; briVal.textContent = b + '%';
}
rngHue.addEventListener('input', applyColorFilter);
rngSat.addEventListener('input', applyColorFilter);
rngBri.addEventListener('input', applyColorFilter);
btnResetColor.addEventListener('click', () => { rngHue.value = 0; rngSat.value = 100; rngBri.value = 100; applyColorFilter(); });

// 鼠标/触摸：轻度视差 + 拖拽自由旋转 + 滚轮/双指缩放
let mx = 0, my = 0;
const pointers = new Map();
let pinchDist = 0;
function overUI(t) { return !!(t && t.closest && t.closest('button, a, input, .palette-panel, .controls')); }
window.addEventListener('pointerdown', (e) => {
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) {
    if (!overUI(e.target) && e.button !== 2) {
      cam.dragging = true; cam.lastX = e.clientX; cam.lastY = e.clientY;
      document.body.classList.add('dragging');
      if (orbitHintEl) orbitHintEl.classList.remove('show');
    }
  } else if (pointers.size === 2) {
    cam.dragging = false; document.body.classList.remove('dragging');
    const p = [...pointers.values()];
    pinchDist = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
  }
});
window.addEventListener('pointermove', (e) => {
  mx = (e.clientX / window.innerWidth - 0.5) * 2;
  my = (e.clientY / window.innerHeight - 0.5) * 2;
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const p = [...pointers.values()];
    const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
    if (pinchDist > 0 && d > 0) cam.zoom = clamp(cam.zoom * (d / pinchDist), 0.55, 1.8);
    pinchDist = d;
    return;
  }
  if (!cam.dragging) return;
  const dx = e.clientX - cam.lastX, dy = e.clientY - cam.lastY;
  cam.lastX = e.clientX; cam.lastY = e.clientY;
  cam.yawOff -= dx * 0.0052;
  cam.pitchOff = clamp(cam.pitchOff + dy * 0.0036, -0.52, 0.90);
});
function endDrag(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchDist = 0;
  if (pointers.size === 0 && cam.dragging) { cam.dragging = false; document.body.classList.remove('dragging'); }
}
window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);
window.addEventListener('blur', () => { pointers.clear(); pinchDist = 0; if (cam.dragging) { cam.dragging = false; document.body.classList.remove('dragging'); } });
window.addEventListener('wheel', (e) => {
  if (overUI(e.target) || e.ctrlKey) return;
  e.preventDefault();
  cam.zoom = clamp(cam.zoom * Math.exp(-e.deltaY * 0.0011), 0.55, 1.8);
}, { passive: false });
window.addEventListener('dblclick', (e) => {
  if (overUI(e.target)) return;
  cam.yawOff = 0; cam.pitchOff = 0; cam.zoom = 1;
});

// ============ 主循环 ============
let lastNow = 0, yawFollow = 0, orbitAngle = 0;
function frame(now) {
  let dt = (now - lastNow) / 1000;
  if (!(dt > 0)) dt = 0.016;
  lastNow = now;
  dt = Math.min(dt, 0.05);
  const nowS = now / 1000;
  if (timeline.started && !window.__noelPaused) timeline.t += dt;
  if (cam.view !== cam.target) cam.view += clamp(cam.target - cam.view, -dt * 0.62, dt * 0.62);
  updateEvents();
  const t = timeline.t, e = smooth(cam.view);
  // 相机：围绕树缓慢环绕，鼠标带来少量视差
  orbitAngle += dt * (cam.orbit ? 0.42 : 0.055);
  const cp = camParams();
  const baseYaw = 0.25 + orbitAngle + cam.yawOff;
  const yaw = baseYaw + mx * 0.085 + Math.sin(nowS * 0.07) * 0.03;
  const pitch = clamp(cp.elev + cam.pitchOff, -0.16, 1.32) - my * 0.03 + Math.sin(nowS * 0.11) * 0.012;
  const dist = cp.dist / cam.zoom * (1 - 0.02 * Math.sin(nowS * 0.09));
  const tx = 0, ty = cp.focusY, tz = 0;
  camState.x = Math.sin(yaw) * Math.cos(pitch) * dist;
  camState.y = ty + Math.sin(pitch) * dist;
  camState.z = Math.cos(yaw) * Math.cos(pitch) * dist;
  camera.position.set(camState.x + tx, camState.y, camState.z + tz);
  camera.lookAt(tx, ty, tz);
  if (camera.fov !== cp.fov) { camera.fov = cp.fov; camera.updateProjectionMatrix(); }
  cam.yaw = yaw; cam.pitch = pitch;
  hero.animate(timeline.started ? t : 0, nowS, dt, cam.view, yaw, pitch);
  // 落雪：Christmas tree gathers (≈8.0s) 之后才开始下
  env.setSnow(smooth((t - 8.2) / 1.6));
  env.update(nowS, dt, camera, timeline.started);
  // 曝光随镜头微调
  renderer.toneMappingExposure = lerp(0.98, 1.02, e);
  composer.render(dt);
  updateCode(dt);
  updateLyrics();
  wishFx.update(dt, nowS);
  requestAnimationFrame(frame);
}

// ============ 启动 ============
function init() {
  applyTheme('aurora');
  resize();
  codeReset();
  codePanelEl.classList.add('hidden');
  env.setSleighMode(false);   // 默认远景也不放雪橇，等待用户主动点「查看远景」
  hero.buildText();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => hero.buildText());
  window.setTimeout(() => hero.buildText(), 1400);
  requestAnimationFrame((now) => { lastNow = now; frame(now); });
}

window.__noel = {
  getT: () => timeline.t,
  setTime: (t) => {
    timeline.started = true; gateEl.classList.add('gone');
    Audio2.seek(t);
    gateEl.setAttribute('aria-hidden', 'true');
    timeline.t = t; fired = {}; wishShown = false; scriptShown = false;
    wishShown = false; wishLit = false;
    wishFx.reset();
    wishEl.classList.remove('lit');
    hero.reset();
    const near = t >= T_FAR_UI;
    farRequested = !near;
    codeReset();
    setView(near ? 1 : 0);
    cam.view = near ? 1 : 0;
  },
  freeze: (on) => { window.__noelPaused = !!on; },
  info: () => ({ W, H, DPR, view: cam.view, target: cam.target, t: timeline.t, renderer: 'webgl', bloom: bloomPass.strength, yawOff: cam.yawOff, pitchOff: cam.pitchOff, zoom: cam.zoom }),
  debug: { scene, camera, renderer, composer, bloomPass, env, hero, cam, audio: Audio2, lyrics: LYRICS, wishFx },
};

init();
