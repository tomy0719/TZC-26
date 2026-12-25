(function () {
  'use strict';

  // ============ 基础工具 ============
  var TAU = Math.PI * 2;
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function easeInOut(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
  var _rgbMemo = {};
  function rgbOf(hex) {
    if (_rgbMemo[hex]) return _rgbMemo[hex];
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    var out = ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255);
    _rgbMemo[hex] = out;
    return out;
  }

  // ============ 主题 ============
  var THEMES = {
    aurora: {
      bgDeep: '#02070f', bgMid: '#04121f', bgHorizon: '#0e2c42', ground: '#03101c',
      aurora: ['92,240,190', '110,190,255', '150,115,255'],
      body: ['#9df3ff', '#eafbff', '#a7d2ff', '#8ff2d8', '#ffffff', '#c7e6ff', '#bfe0ff'],
      accent: '#7ff0d4', warm: '#ffd28a', star: '#ffd76a',
      ribbon: ['127,240,212', '234,252,255', '255,170,225', '170,214,255'],
      heart: ['#66f0ff', '#b48cff', '#ff7ad9'],
      fire: ['#9ff5ff', '#ffe7a8', '#b9a2ff', '#ff9fd8', '#ffffff', '#7ff0d4'],
      ornament: ['#ffe2a8', '#9ff0ff', '#ffc0e0', '#e9fbff', '#c9b0ff'],
      forest: '#03111f', forestFar: '#051a2c'
    },
    galaxy: {
      bgDeep: '#0a0410', bgMid: '#140821', bgHorizon: '#3a1740', ground: '#120617',
      aurora: ['255,140,200', '180,120,255', '255,190,150'],
      body: ['#ffc3dd', '#fff1f7', '#ff9ec8', '#e3b6ff', '#ffe0c2', '#f7d4ff', '#ffd6e6'],
      accent: '#ffb0cf', warm: '#ffe0bd', star: '#ffe3a3',
      ribbon: ['255,176,207', '255,241,247', '212,184,255', '255,224,189'],
      heart: ['#ff8fc8', '#c58bff', '#ffd0e8'],
      fire: ['#ffb0cf', '#ffe0bd', '#d4b8ff', '#ffffff', '#ff9ec8', '#ffd98a'],
      ornament: ['#fff1f7', '#ffd3e2', '#e3c2ff', '#ffe6c7', '#ffb0cf'],
      forest: '#160924', forestFar: '#1f0d33'
    }
  };
  var theme = THEMES.aurora;

  function applyTheme(name) {
    var t = THEMES[name] || THEMES.aurora;
    theme = t;
    t.bodyRgb = t.body.map(rgbOf);
    t.ornRgb = t.ornament.map(rgbOf);
    t.fireRgb = t.fire.map(rgbOf);
    t.heartRgb = t.heart.map(rgbOf);
    t.starRgb = rgbOf(t.star);
    t.warmRgb = rgbOf(t.warm);
    t.accentRgb = rgbOf(t.accent);
    document.body.dataset.theme = name;
    var btns = document.querySelectorAll('[data-theme-btn]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', btns[i].dataset.themeBtn === name ? 'true' : 'false');
    }
  }

  // ============ DOM ============
  var canvas = document.getElementById('scene');
  var ctx = canvas.getContext('2d');
  var codePanelEl = document.getElementById('codePanel');
  var codeLinesEl = document.getElementById('codeLines');
  var wishEl = document.getElementById('wish');
  var scriptBottomEl = document.getElementById('scriptBottom');
  var scriptCornerEl = document.getElementById('scriptCorner');
  var gateEl = document.getElementById('gate');
  var brandEl = document.getElementById('brand');
  var btnView = document.getElementById('btnView');
  var btnColor = document.getElementById('btnColor');
  var btnMute = document.getElementById('btnMute');
  var btnReplay = document.getElementById('btnReplay');
  var paletteEl = document.getElementById('palettePanel');
  var rngHue = document.getElementById('rngHue');
  var rngSat = document.getElementById('rngSat');
  var rngBri = document.getElementById('rngBri');
  var hueVal = document.getElementById('hueVal');
  var satVal = document.getElementById('satVal');
  var briVal = document.getElementById('briVal');
  var btnResetColor = document.getElementById('btnResetColor');

  // ============ 画布尺寸 ============
  var W = 0, H = 0, DPR = 1, cx = 0, cy = 0, focal = 0;
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    if (W < 700) DPR = Math.min(DPR, 1.6);
    canvas.width = Math.max(1, Math.floor(W * DPR));
    canvas.height = Math.max(1, Math.floor(H * DPR));
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    cx = W / 2;
    cy = H * 0.58;
    focal = Math.min(H * 1.36, W * 0.98);
    buildStars(); buildSnow();
  }
  window.addEventListener('resize', resize);

  // ============ 相机与投影 ============
  var cam = { view: 0, target: 0, yaw: 0, spin: 0.1 };
  function camParams() {
    var e = smooth(cam.view);
    return { dist: lerp(54, 102, e), focusY: lerp(9, 7.5, e), cyFrac: lerp(0.56, 0.53, e) };
  }
  var _proj = { x: 0, y: 0, sc: 0, depth: 0 };
  function project(x, y, z) {
    var cp = camParams();
    var c = Math.cos(cam.yaw), s = Math.sin(cam.yaw);
    var xr = x * c - z * s;
    var zr = x * s + z * c;
    var depth = cp.dist - zr;
    if (depth < 2) { _proj.sc = 0; return null; }
    var sc = focal / depth;
    _proj.x = cx + xr * sc;
    _proj.y = cy + (cp.focusY - y) * sc;
    _proj.sc = sc; _proj.depth = depth;
    return _proj;
  }
  function projectStatic(x, y, z) {
    var cp = camParams();
    var depth = cp.dist - z;
    if (depth < 2) return null;
    var sc = focal / depth;
    _proj.x = cx + x * sc;
    _proj.y = cy + (cp.focusY - y) * sc;
    _proj.sc = sc; _proj.depth = depth;
    return _proj;
  }
  function horizonY() {
    var cp = camParams();
    return cy + cp.focusY * (focal / (cp.dist + 150));
  }

  // ============ 光晕贴图缓存 ============
  var spriteCache = {};
  function glowSprite(rgb) {
    var key = 'g|' + rgb;
    if (spriteCache[key]) return spriteCache[key];
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d');
    var grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.22, 'rgba(' + rgb + ',0.92)');
    grd.addColorStop(0.55, 'rgba(' + rgb + ',0.30)');
    grd.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    spriteCache[key] = c; return c;
  }
  function blit(sp, x, y, size, alpha) {
    if (alpha <= 0.004 || size < 0.4) return;
    ctx.globalAlpha = alpha;
    ctx.drawImage(sp, x - size / 2, y - size / 2, size, size);
  }

  function ornSprite(type, rgb) {
    var key = 'o|' + type + '|' + rgb;
    if (spriteCache[key]) return spriteCache[key];
    var S = 64;
    var c = document.createElement('canvas'); c.width = c.height = S;
    var g = c.getContext('2d');
    g.translate(S / 2, S / 2);
    if (type === 'ball') {
      var grd = g.createRadialGradient(-8, -9, 2, 0, 0, 26);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.3, 'rgba(' + rgb + ',1)');
      grd.addColorStop(0.85, 'rgba(' + rgb + ',0.72)');
      grd.addColorStop(1, 'rgba(' + rgb + ',0.28)');
      g.fillStyle = grd; g.beginPath(); g.arc(0, 0, 23, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1.6; g.beginPath(); g.arc(0, 0, 23, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.ellipse(-8, -10, 5, 3.2, -0.6, 0, TAU); g.fill();
    } else if (type === 'bell') {
      var gb = g.createLinearGradient(0, -24, 0, 24);
      gb.addColorStop(0, 'rgba(255,255,255,0.95)');
      gb.addColorStop(0.45, 'rgba(' + rgb + ',1)');
      gb.addColorStop(1, 'rgba(' + rgb + ',0.55)');
      g.fillStyle = gb;
      g.beginPath();
      g.moveTo(-19, 17); g.quadraticCurveTo(-10, 9, -10, -3); g.quadraticCurveTo(-10, -19, 0, -21);
      g.quadraticCurveTo(10, -19, 10, -3); g.quadraticCurveTo(10, 9, 19, 17); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 1.4; g.stroke();
      g.fillStyle = 'rgba(' + rgb + ',1)'; g.beginPath(); g.arc(0, 21, 5, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2; g.beginPath(); g.arc(0, -22, 5, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
    } else if (type === 'flake') {
      g.strokeStyle = 'rgba(' + rgb + ',0.98)'; g.lineWidth = 2.4; g.lineCap = 'round';
      for (var i = 0; i < 6; i++) {
        var a = i * Math.PI / 3;
        var ux = Math.cos(a), uy = Math.sin(a);
        g.beginPath(); g.moveTo(0, 0); g.lineTo(ux * 25, uy * 25); g.stroke();
        g.beginPath(); g.moveTo(ux * 13, uy * 13); g.lineTo(ux * 13 + Math.cos(a + 0.9) * 8, uy * 13 + Math.sin(a + 0.9) * 8); g.stroke();
        g.beginPath(); g.moveTo(ux * 13, uy * 13); g.lineTo(ux * 13 + Math.cos(a - 0.9) * 8, uy * 13 + Math.sin(a - 0.9) * 8); g.stroke();
      }
      g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.arc(0, 0, 4, 0, TAU); g.fill();
    } else {
      g.rotate(-Math.PI / 2);
      var gs = g.createLinearGradient(-22, -22, 22, 22);
      gs.addColorStop(0, 'rgba(255,255,255,0.98)');
      gs.addColorStop(0.55, 'rgba(' + rgb + ',1)');
      gs.addColorStop(1, 'rgba(' + rgb + ',0.7)');
      g.fillStyle = gs;
      g.beginPath();
      for (var j = 0; j < 10; j++) {
        var an = j * Math.PI / 5; var rr = j % 2 === 0 ? 25 : 10.5;
        if (j === 0) g.moveTo(Math.cos(an) * rr, Math.sin(an) * rr); else g.lineTo(Math.cos(an) * rr, Math.sin(an) * rr);
      }
      g.closePath(); g.fill();
    }
    spriteCache[key] = c; return c;
  }

  // ============ 背景：星、极光、雪 ============
  var stars = [];
  function buildStars() {
    stars.length = 0;
    var n = Math.min(320, Math.round(W * H / 5200));
    for (var i = 0; i < n; i++) {
      stars.push({ nx: Math.random(), ny: Math.random() * 0.78, r: rnd(0.45, 1.5), ph: rnd(0, TAU), sp: rnd(0.5, 2.2), b: rnd(0.35, 0.95) });
    }
    for (var k = 0; k < 16; k++) {
      stars.push({ nx: Math.random(), ny: Math.random() * 0.62, r: rnd(1.4, 2.3), ph: rnd(0, TAU), sp: rnd(0.4, 1.2), b: rnd(0.7, 1), big: true });
    }
  }
  function drawStars(now) {
    var hy = horizonY();
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var x = s.nx * W, y = s.ny * hy * 0.96;
      var a = s.b * (0.55 + 0.45 * Math.sin(now * s.sp + s.ph));
      if (s.big) {
        blit(glowSprite('220,240,255'), x, y, 16 + s.r * 8, a * 0.8);
      } else {
        ctx.fillStyle = 'rgba(228,242,255,' + (a * 0.85) + ')';
        ctx.beginPath(); ctx.arc(x, y, s.r, 0, TAU); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
  function drawSky() {
    var hy = horizonY();
    var g = ctx.createLinearGradient(0, 0, 0, hy + 30);
    g.addColorStop(0, theme.bgDeep); g.addColorStop(0.55, theme.bgMid); g.addColorStop(1, theme.bgHorizon);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, hy + 30);
    var g2 = ctx.createLinearGradient(0, hy, 0, H);
    g2.addColorStop(0, theme.bgHorizon); g2.addColorStop(0.32, theme.ground); g2.addColorStop(1, theme.bgDeep);
    ctx.fillStyle = g2; ctx.fillRect(0, hy, W, H - hy + 1);
  }
  function drawAurora(now) {
    ctx.globalCompositeOperation = 'lighter';
    var cols = theme.aurora;
    for (var b = 0; b < 4; b++) {
      var col = cols[b % cols.length];
      var y0 = H * (0.10 + b * 0.062) + Math.sin(now * 0.22 + b * 1.7) * H * 0.02;
      var amp = H * (0.034 + b * 0.008);
      var hgt = H * (0.105 + b * 0.018);
      var speed = 0.15 + b * 0.05;
      var step = Math.max(18, W / 44);
      var xs = [], ys = [];
      for (var x = -40; x <= W + 40; x += step) {
        xs.push(x);
        ys.push(y0 + Math.sin(x * 0.0042 + now * speed + b * 1.3) * amp + Math.sin(x * 0.011 - now * speed * 0.6 + b) * amp * 0.45);
      }
      ctx.beginPath();
      ctx.moveTo(xs[0], ys[0] - hgt);
      for (var i = 1; i < xs.length; i++) ctx.lineTo(xs[i], ys[i] - hgt);
      for (var j = xs.length - 1; j >= 0; j--) ctx.lineTo(xs[j], ys[j]);
      ctx.closePath();
      var lg = ctx.createLinearGradient(0, y0 - hgt, 0, y0 + amp * 1.6);
      lg.addColorStop(0, 'rgba(' + col + ',0)');
      lg.addColorStop(0.72, 'rgba(' + col + ',0.075)');
      lg.addColorStop(1, 'rgba(' + col + ',0.19)');
      ctx.fillStyle = lg; ctx.fill();
      ctx.beginPath();
      for (var k = 0; k < xs.length; k++) { if (k === 0) ctx.moveTo(xs[k], ys[k]); else ctx.lineTo(xs[k], ys[k]); }
      ctx.strokeStyle = 'rgba(' + col + ',0.20)'; ctx.lineWidth = 1.2; ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  function drawHorizonMist() {
    var hy = horizonY();
    var g = ctx.createLinearGradient(0, hy - H * 0.10, 0, hy + H * 0.07);
    g.addColorStop(0, 'rgba(120,190,255,0)');
    g.addColorStop(0.5, 'rgba(120,190,255,0.035)');
    g.addColorStop(1, 'rgba(120,190,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, hy - H * 0.10, W, H * 0.17);
  }
  function drawGroundGlow() {
    var p = project(0, 0, 0);
    if (!p) return;
    var gx = p.x, gy = p.y, rad = p.sc;
    ctx.save();
    ctx.translate(gx, gy); ctx.scale(1, 0.27);
    var R = rad * 54;
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    var a0 = 0.16 + 0.1 * cam.view;
    g.addColorStop(0, 'rgba(160,225,255,' + a0 + ')');
    g.addColorStop(0.45, 'rgba(140,210,255,' + (a0 * 0.4) + ')');
    g.addColorStop(1, 'rgba(120,190,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // 针叶林剪影
  var forest = [];
  function buildForest() {
    forest.length = 0;
    var i;
    for (i = 0; i < 26; i++) {
      forest.push({ x: -96 + i * 7.6 + rnd(-2, 2), z: -52 + rnd(-4, 4), h: rnd(11, 21), w: rnd(3.2, 5.0), layer: 0 });
    }
    for (i = 0; i < 16; i++) {
      forest.push({ x: -76 + i * 10.2 + rnd(-2.4, 2.4), z: -40 + rnd(-3, 3), h: rnd(15, 27), w: rnd(4.0, 6.0), layer: 1 });
    }
    forest.sort(function (a, b) { return a.z - b.z; });
  }
  function drawForest() {
    for (var i = 0; i < forest.length; i++) {
      var t = forest[i];
      var b = projectStatic(t.x, 0, t.z);
      var sc = b.sc, x = b.x, yBase = b.y;
      if (!sc || sc <= 0) continue;
      var top = projectStatic(t.x, t.h, t.z);
      var yTop = top.y;
      var halfW = t.w * sc;
      ctx.fillStyle = t.layer === 0 ? theme.forestFar : theme.forest;
      ctx.beginPath();
      for (var k = 0; k < 3; k++) {
        var y1 = lerp(yBase, yTop, k * 0.27);
        var y2 = lerp(yBase, yTop, 0.30 + k * 0.29);
        var wv = halfW * (1 - k * 0.22);
        ctx.moveTo(x - wv, y1); ctx.lineTo(x + wv, y1); ctx.lineTo(x, y2); ctx.closePath();
      }
      ctx.fill();
    }
  }

  var snow = [];
  var SNOW_N = 150;
  function buildSnow() {
    snow.length = 0;
    var n = W < 700 ? 90 : SNOW_N;
    for (var i = 0; i < n; i++) {
      snow.push({ x: Math.random() * W, y: Math.random() * H, z: rnd(0.35, 1.5), ph: rnd(0, TAU), sw: rnd(0.4, 1.1) });
    }
  }
  function drawSnow(dt, now) {
    for (var i = 0; i < snow.length; i++) {
      var s = snow[i];
      s.y += (26 + 48 * s.z) * dt;
      s.x += (Math.sin(now * 0.8 + s.ph) * 12 * s.sw + 10 * s.z) * dt;
      if (s.y > H + 6) { s.y = -6; s.x = Math.random() * W; }
      if (s.x > W + 6) s.x = -6; else if (s.x < -6) s.x = W + 6;
      var r = 0.7 + 1.7 * s.z;
      ctx.fillStyle = 'rgba(236,246,255,' + (0.16 + 0.42 * s.z) + ')';
      ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, TAU); ctx.fill();
    }
  }

  // ============ 心形 / 星尘 / 粒子树 ============
  var HEART_SC = 0.43, HEART_CY = 15.0;
  function heartXY(a) {
    var x = 16 * Math.pow(Math.sin(a), 3);
    var y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
    return [x * HEART_SC, y * HEART_SC + HEART_CY];
  }
  var HEART_SAMPLES = [];
  for (var hi = 0; hi < 96; hi++) {
    var ha = hi / 96 * TAU; var hp = heartXY(ha);
    HEART_SAMPLES.push([hp[0], hp[1], rnd(-0.8, 0.8)]);
  }

  var treePts = [];
  var N_TREE = 2300;
  function buildTree() {
    treePts.length = 0;
    var n = W < 700 ? 1500 : N_TREE;
    for (var i = 0; i < n; i++) {
      var u = Math.pow(Math.random(), 0.68);
      var y = u * 22 * 0.985 + 0.15;
      var baseR = 9 * Math.pow(1 - u, 1.02);
      var r = baseR * (0.68 + Math.random() * 0.34);
      var ang = i * 2.39996 + rnd(-0.25, 0.25);
      var hpt = HEART_SAMPLES[(Math.random() * HEART_SAMPLES.length) | 0];
      var dx = hpt[0], dy = hpt[1] - HEART_CY, dz = hpt[2];
      var dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      var sp = rnd(2.6, 9.5);
      var ci = (Math.random() * 7) | 0;
      if (Math.random() < 0.10) ci = 3; else if (Math.random() < 0.07) ci = 4; else if (Math.random() < 0.18) ci = 2;
      if (ci > 6) ci = 1;
      treePts.push({
        tx: Math.cos(ang) * r, ty: y, tz: Math.sin(ang) * r,
        hx: hpt[0], hy: hpt[1], hz: hpt[2],
        vx: dx / dl * sp + rnd(-1.2, 1.2), vy: dy / dl * sp + rnd(-1.2, 1.2), vz: dz / dl * sp + rnd(-1.2, 1.2),
        delay: rnd(0, 0.55), sw: rnd(0, TAU), arc: rnd(0.2, 1.4),
        ci: ci, size: rnd(0.55, 1.15), tw: rnd(0.8, 3.2), ph: rnd(0, TAU), alpha: rnd(0.55, 1.0)
      });
    }
  }
  var _tp = { x: 0, y: 0, z: 0, k: 0 };
  function treePos(p, t) {
    var T1 = 4.9, T2 = 6.4, T3 = 8.5;
    if (t < T1) return false;
    if (t < T3) {
      var bt = t - T1;
      var drag = 1 - Math.exp(-bt * 1.9);
      var bx = p.hx + p.vx * drag * 1.55;
      var by = p.hy + p.vy * drag * 1.55 - bt * bt * 0.12;
      var bz = p.hz + p.vz * drag * 1.55;
      var k = easeInOut(smooth((t - T2 - p.delay) / 2.0));
      var a = k * 2.4 + p.sw;
      var rx = bx * Math.cos(a) - bz * Math.sin(a);
      var rz = bx * Math.sin(a) + bz * Math.cos(a);
      _tp.x = lerp(rx, p.tx, k);
      _tp.y = lerp(by, p.ty, k) + Math.sin(k * Math.PI) * p.arc;
      _tp.z = lerp(rz, p.tz, k);
      _tp.k = k;
      return true;
    }
    _tp.x = p.tx + Math.sin(t * 0.7 + p.ph) * 0.05;
    _tp.y = p.ty + Math.sin(t * 0.9 + p.ph * 1.7) * 0.05;
    _tp.z = p.tz + Math.cos(t * 0.8 + p.ph) * 0.05;
    _tp.k = 1;
    return true;
  }
  function drawTree(t) {
    if (t < 4.9) return;
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < treePts.length; i++) {
      var p = treePts[i];
      if (!treePos(p, t)) continue;
      var s = project(_tp.x, _tp.y, _tp.z);
      if (!s) continue;
      var sp = glowSprite(theme.bodyRgb[p.ci]);
      var tw = 0.6 + 0.4 * Math.sin(t * p.tw + p.ph);
      var a = p.alpha * (0.35 + 0.65 * tw) * (0.5 + 0.5 * _tp.k) * 0.34;
      blit(sp, s.x, s.y, p.size * s.sc * 1.35, a);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  // ============ 心形光轨 ============
  function sinePts(uEnd) {
    var pts = [];
    var n = Math.max(2, Math.ceil(72 * uEnd));
    for (var i = 0; i <= n; i++) {
      var u = uEnd * i / n;
      pts.push([-11 + 13 * u, 15.6 + 1.3 * Math.sin(u * TAU * 1.5) + u * 1.5]);
    }
    return pts;
  }
  function drawTrailPts(worldPts, rgb, alpha) {
    if (!worldPts || worldPts.length < 2) return;
    var scr = [];
    for (var i = 0; i < worldPts.length; i++) {
      var s = project(worldPts[i][0], worldPts[i][1], 0);
      if (s) scr.push([s.x, s.y, s.sc]);
    }
    if (scr.length < 2) return;
    var colMain = rgb || theme.heartRgb[0];
    var k0 = scr[0][2] / 16;
    var passes = [[3.2, 0.07, theme.heartRgb[2]], [1.35, 0.2, theme.heartRgb[1]], [0.3, 0.95, colMain]];
    for (var p = 0; p < passes.length; p++) {
      ctx.beginPath();
      for (var k = 0; k < scr.length; k++) {
        if (k === 0) ctx.moveTo(scr[k][0], scr[k][1]); else ctx.lineTo(scr[k][0], scr[k][1]);
      }
      ctx.strokeStyle = 'rgba(' + passes[p][2] + ',' + (passes[p][1] * alpha) + ')';
      ctx.lineWidth = Math.max(0.6, passes[p][0] * k0 * 1.5);
      ctx.stroke();
    }
    for (var m = 0; m < scr.length; m += 6) {
      var q = scr[m];
      blit(glowSprite(colMain), q[0], q[1], 0.9 * q[2] * 1.6, 0.45 * alpha);
    }
  }
  function drawHeartTrace(t, now) {
    if (t < 0 || t > 5.6) return;
    var fade = t < 4.9 ? 1 : 1 - smooth((t - 4.9) / 0.65);
    if (fade <= 0.01) return;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    var sineAlpha = 1 - smooth((t - 1.5) / 0.5);
    if (sineAlpha > 0.01 && t < 2.2) {
      var su = clamp(t / 1.5, 0, 1);
      drawTrailPts(sinePts(su), theme.heartRgb[0], sineAlpha);
    }
    if (t > 1.5) {
      var aNow = clamp((t - 1.5) / 2.5, 0, 1) * TAU;
      var pulse = t >= 4.0 ? (1 + 0.03 * Math.sin(now * 7)) : 1;
      var steps = Math.max(2, Math.ceil(aNow / TAU * 140));
      var pts = [];
      for (var i = 0; i <= steps; i++) {
        var h = heartXY(aNow * i / steps);
        pts.push([h[0] * pulse, h[1]]);
      }
      drawTrailPts(pts, null, fade);
    }
    if (t < 4.6) {
      var hx, hy;
      if (t < 1.5) {
        var u = t / 1.5;
        hx = -11 + 13 * u; hy = 15.6 + 1.3 * Math.sin(u * TAU * 1.5) + u * 1.5;
      } else {
        var a2 = clamp((t - 1.5) / 2.5, 0, 1) * TAU; var h2 = heartXY(a2); hx = h2[0]; hy = h2[1];
      }
      var s = project(hx, hy, 0);
      if (s) {
        var ha = 1 - smooth((t - 4.0) / 0.6);
        var k2 = s.sc / 16;
        blit(glowSprite('255,255,255'), s.x, s.y, 44 * k2, 0.9 * ha);
        blit(glowSprite(theme.heartRgb[2]), s.x, s.y, 96 * k2, 0.5 * ha);
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * ha) + ')';
        ctx.lineWidth = 1.3;
        var rr = 13 * k2;
        ctx.beginPath();
        ctx.moveTo(s.x - rr * 2.4, s.y); ctx.lineTo(s.x + rr * 2.4, s.y);
        ctx.moveTo(s.x, s.y - rr * 2.4); ctx.lineTo(s.x, s.y + rr * 2.4);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  // ============ 彩灯螺旋带 ============
  var RIBBONS = [
    { turns: 2.6, phase: 0.4, dir: 1, col: 0, w: 1.0 },
    { turns: -2.2, phase: 2.1, dir: 1, col: 1, w: 0.85 },
    { turns: 1.7, phase: 4.2, dir: -1, col: 2, w: 0.9 }
  ];
  function drawRibbons(t, now) {
    if (t < 8.0) return;
    var alpha = smooth((t - 8.0) / 1.4);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (var r = 0; r < RIBBONS.length; r++) {
      var R = RIBBONS[r];
      var col = theme.ribbon[R.col % theme.ribbon.length];
      var pts = [];
      var N = 96;
      for (var i = 0; i <= N; i++) {
        var s = i / N;
        var ang = s * R.turns * TAU + R.phase + now * 0.22 * R.dir;
        var rad = 9 * Math.pow(1 - s, 1.02) * 1.05 + 0.12;
        var y = s * 21.6 + 0.35;
        var p = project(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
        pts.push(p ? [p.x, p.y, p.sc] : null);
      }
      var mid = pts[Math.floor(N / 2)];
      var sc0 = mid ? mid[2] : 16;
      for (var pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        var startedPath = false;
        for (var j = 0; j < pts.length; j++) {
          var q = pts[j];
          if (!q) { startedPath = false; continue; }
          if (!startedPath) { ctx.moveTo(q[0], q[1]); startedPath = true; } else ctx.lineTo(q[0], q[1]);
        }
        ctx.strokeStyle = 'rgba(' + col + ',' + (pass === 0 ? 0.14 * alpha : 0.85 * alpha) + ')';
        ctx.lineWidth = (pass === 0 ? 0.55 : 0.16) * sc0 * R.w;
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ============ 彩球 / 铃铛 / 雪花 / 小星 ============
  var ornaments = [];
  function buildOrnaments() {
    ornaments.length = 0;
    var types = ['ball', 'ball', 'bell', 'flake', 'star'];
    for (var i = 0; i < 36; i++) {
      var u = rnd(0.06, 0.9);
      var ang = rnd(0, TAU);
      var r = 9 * Math.pow(1 - u, 1.02) * 0.97;
      ornaments.push({
        x: Math.cos(ang) * r, y: u * 22 + 0.3, z: Math.sin(ang) * r,
        type: types[i % 5], ci: i % 5, s: rnd(0.75, 1.25), ph: rnd(0, TAU)
      });
    }
  }
  function drawOrnaments(t, now) {
    if (t < 8.7) return;
    for (var i = 0; i < ornaments.length; i++) {
      var o = ornaments[i];
      var k = smooth((t - 8.7 - i * 0.035) / 0.55);
      if (k <= 0.01) continue;
      var s = project(o.x, o.y + Math.sin(now * 1.1 + o.ph) * 0.08, o.z);
      if (!s) continue;
      var size = o.s * 0.95 * s.sc * k;
      var col = theme.ornRgb[o.ci];
      var sp = ornSprite(o.type, col);
      ctx.globalCompositeOperation = 'lighter';
      var tw = 0.7 + 0.3 * Math.sin(now * 2.0 + o.ph * 2);
      blit(glowSprite(col), s.x, s.y, size * 3.1, 0.48 * k * tw);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.97 * k;
      ctx.drawImage(sp, s.x - size / 2, s.y - size / 2, size, size);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  // ============ 树顶金星 ============
  function drawTopStar(t, now) {
    if (t < 9.4) return;
    var k = smooth((t - 9.4) / 0.7);
    var s = project(0, 23.4, 0);
    if (!s) return;
    var R = 1.35 * s.sc * k;
    var x = s.x, y = s.y;
    ctx.globalCompositeOperation = 'lighter';
    var pulse = 0.82 + 0.18 * Math.sin(now * 2.4);
    blit(glowSprite(theme.starRgb), x, y, R * 9, 0.55 * k * pulse);
    blit(glowSprite(theme.warmRgb), x, y, R * 4.5, 0.6 * k * pulse);
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = 'rgba(' + theme.starRgb + ',' + (0.6 * k * pulse) + ')';
    ctx.lineCap = 'round';
    for (var i = 0; i < 12; i++) {
      var a = i / 12 * TAU + now * 0.12 + Math.sin(now * 0.7 + i) * 0.08;
      var len = R * ((i % 2 === 0) ? 2.9 : 1.5) * (0.85 + 0.15 * Math.sin(now * 3 + i * 1.7));
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * R * 0.7, Math.sin(a) * R * 0.7);
      ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      ctx.lineWidth = (i % 2 === 0 ? 0.13 : 0.08) * s.sc;
      ctx.stroke();
    }
    ctx.rotate(Math.sin(now * 0.6) * 0.05);
    var grad = ctx.createLinearGradient(-R, -R, R, R);
    grad.addColorStop(0, '#fff8e2'); grad.addColorStop(0.5, theme.star); grad.addColorStop(1, '#ffb45e');
    ctx.fillStyle = grad;
    ctx.beginPath();
    for (var j = 0; j < 10; j++) {
      var ang2 = -Math.PI / 2 + j * Math.PI / 5;
      var rr = (j % 2 === 0) ? R : R * 0.42;
      var px2 = Math.cos(ang2) * rr, py2 = Math.sin(ang2) * rr;
      if (j === 0) ctx.moveTo(px2, py2); else ctx.lineTo(px2, py2);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  // ============ 烟花 ============
  var fw = [];
  var nextFw = 8.4;
  function drawFireworks(t, dt, now) {
    if (timeline.started && t > 8.4 && t > nextFw) {
      var e = cam.view;
      var count = 34 + ((Math.random() * 26) | 0);
      var spread = lerp(13, 27, e);
      var x = rnd(-spread, spread);
      var y = rnd(lerp(19, 17, e), lerp(29, 33, e));
      var z = rnd(-6, 6);
      var rgb = pick(theme.fireRgb);
      var sp = rnd(2.6, 6.2);
      for (var i = 0; i < count; i++) {
        var u = Math.random() * 2 - 1, a = Math.random() * TAU, s2 = Math.sqrt(1 - u * u);
        var v = sp * (0.35 + 0.65 * Math.random());
        fw.push({ x: x, y: y, z: z, vx: s2 * Math.cos(a) * v, vy: u * v, vz: s2 * Math.sin(a) * v, life: 0, max: rnd(1.1, 2.0), rgb: rgb, size: rnd(0.5, 1.15) });
      }
      nextFw = t + rnd(0.4, 0.85) + (e > 0.5 ? 0.3 : 0);
    }
    if (fw.length === 0) return;
    ctx.globalCompositeOperation = 'lighter';
    for (var k = fw.length - 1; k >= 0; k--) {
      var p = fw[k];
      p.life += dt;
      if (p.life >= p.max) { fw.splice(k, 1); continue; }
      p.vx *= (1 - 1.6 * dt); p.vy *= (1 - 1.6 * dt); p.vz *= (1 - 1.6 * dt);
      p.vy -= 2.6 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      var s = project(p.x, p.y, p.z);
      if (!s) continue;
      var al = Math.pow(1 - p.life / p.max, 1.4);
      var flick = (p.life < p.max * 0.35) ? (0.65 + 0.35 * Math.sin(now * 38 + p.life * 30)) : 1;
      blit(glowSprite(p.rgb), s.x, s.y, p.size * s.sc * 1.05, al * 0.8 * flick);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  // ============ 圣诞快乐 · 粒子云字 ============
  var textPts = [];
  var textBuilt = false;
  function buildTextCloud() {
    textPts.length = 0; textBuilt = false;
    var off = document.createElement('canvas'); off.width = 960; off.height = 280;
    var g = off.getContext('2d');
    g.fillStyle = '#fff';
    g.font = '700 196px "Noto Serif SC", "Songti SC", "STSong", "SimSun", serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('圣诞快乐', 480, 140);
    var data = g.getImageData(0, 0, 960, 280).data;
    var raw = [];
    for (var y = 0; y < 280; y += 4) {
      for (var x = 0; x < 960; x += 4) {
        if (data[(y * 960 + x) * 4 + 3] > 120) raw.push([x, y]);
      }
    }
    for (var i = raw.length - 1; i > 0; i--) {
      var j = (Math.random() * (i + 1)) | 0; var tmp = raw[i]; raw[i] = raw[j]; raw[j] = tmp;
    }
    var n = Math.min(raw.length, 620);
    for (var k = 0; k < n; k++) {
      var px = (raw[k][0] - 480) / 480;
      var py = (140 - raw[k][1]) / 480;
      var X = px * 10.2, Y = 25.6 + py * 10.2, Z = rnd(-0.7, 0.7);
      var a = Math.random() * TAU, rr = rnd(6, 24);
      textPts.push({
        tx: X, ty: Y, tz: Z,
        sx: Math.cos(a) * rr, sy: Y + Math.sin(a) * rr * 0.6 - 3, sz: rnd(-9, 9),
        delay: rnd(0, 0.75), ph: rnd(0, TAU)
      });
    }
    textBuilt = n > 20;
  }
  function drawTextCloud(t, now) {
    if (t < 17.0 || !textBuilt) return;
    var vis = 1 - smooth(cam.view * 1.2);
    if (vis <= 0.01) return;
    ctx.globalCompositeOperation = 'lighter';
    var sp = glowSprite('238,248,255');
    for (var i = 0; i < textPts.length; i++) {
      var p = textPts[i];
      var k = smooth((t - 17.05 - p.delay) / 1.35);
      if (k <= 0.01) continue;
      var x = lerp(p.sx, p.tx, k) + Math.sin(now * 1.3 + p.ph) * 0.07 * k;
      var y = lerp(p.sy, p.ty, k) + Math.cos(now * 1.1 + p.ph * 1.3) * 0.07 * k;
      var z = lerp(p.sz, p.tz, k);
      var s = project(x, y, z);
      if (!s) continue;
      var a = (0.72 + 0.28 * Math.sin(now * 2.2 + p.ph)) * 0.5 * vis * (0.35 + 0.65 * k);
      blit(sp, s.x, s.y, 0.32 * s.sc * 1.7, a);
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  }

  // ============ 代码面板 ============
  var CODE = [
    { t: -99, toks: [['// Aurora on ice', 'cm']] },
    { t: 0.5, toks: [['const ', 'kw'], ['tree', ''], [' = ', ''], ['new ', 'kw'], ['Pine', 'fn'], ['();', '']] },
    { t: 1.9, toks: [['const ', 'kw'], ['light', ''], [' = ', ''], ['ice.', ''], ['spark', 'fn'], ['();', '']] },
    { t: 3.1, toks: [['await ', 'kw'], ['light.', ''], ['traceLove', 'fn'], ['();', '']] },
    { t: 4.7, toks: [['const ', 'kw'], ['dust', ''], [' = ', ''], ['light.', ''], ['burst', 'fn'], ['();', '']] },
    { t: 5.6, toks: [['dust.', ''], ['unfold', 'fn'], ['(', ''], ['aurora', ''], [');', '']] },
    { t: 6.6, toks: [['tree.', ''], ['gather', 'fn'], ['(', ''], ['dust', ''], [');', '']] },
    { t: 8.4, toks: [['await ', 'kw'], ['tree.', ''], ['weave', 'fn'], ['();', '']] },
    { t: 10.2, toks: [['tree.', ''], ['tip', ''], [' = ', ''], ['star', 'fn'], ['(', ''], ['dust', ''], [');', '']] },
    { t: 11.6, toks: [['sky.', ''], ['bloom', 'fn'], ['(', ''], ['tree.tip', ''], [');', '']] },
    { t: 17.1, toks: [['write', 'fn'], ['(', ''], ['"Merry Christmas"', 'str'], [');', '']] }
  ];
  var codeEls = [];
  var loadTime = performance.now();
  function escHtml(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function buildCodeDOM() {
    codeLinesEl.innerHTML = '';
    codeEls = [];
    for (var i = 0; i < CODE.length; i++) {
      var li = document.createElement('li');
      codeLinesEl.appendChild(li);
      var len = 0;
      for (var k = 0; k < CODE[i].toks.length; k++) len += CODE[i].toks[k][0].length;
      codeEls.push({ li: li, len: len, last: -2, shown: false, cur: false });
    }
  }
  function renderCode(li, toks, count) {
    var html = '';
    var left = count;
    for (var i = 0; i < toks.length && left > 0; i++) {
      var txt = toks[i][0];
      var part = txt.slice(0, left);
      left -= txt.length;
      var cls = toks[i][1];
      html += cls ? ('<span class="' + cls + '">' + escHtml(part) + '</span>') : escHtml(part);
    }
    li.innerHTML = html;
  }
  function updateCode(nowS) {
    var started = timeline.started;
    var t = timeline.t;
    var cps = 42;
    var curIdx = -1;
    for (var i = 0; i < CODE.length; i++) {
      var c = CODE[i], e = codeEls[i];
      var cnt;
      if (c.t < 0) cnt = Math.min(e.len, Math.floor((nowS) * cps));
      else if (started) cnt = Math.min(e.len, Math.floor((t - c.t) * cps));
      else cnt = -1;
      var vis = cnt >= 0;
      if (vis !== e.shown) { e.li.classList.toggle('show', vis); e.shown = vis; }
      if (vis) {
        curIdx = i;
        if (cnt !== e.last) { e.last = cnt; renderCode(e.li, c.toks, clamp(cnt, 0, e.len)); }
      }
    }
    for (var k = 0; k < codeEls.length; k++) {
      var isCur = (k === curIdx);
      if (isCur !== codeEls[k].cur) { codeEls[k].li.classList.toggle('current', isCur); codeEls[k].cur = isCur; }
    }
  }

  // ============ 音频（WebAudio 合成音乐盒 + 和弦垫） ============
  var Audio2 = (function () {
    var actx = null, master = null, reverb = null, muted = false, running = false;
    var beat = 0.46, nextTime = 0, timer = null, idx = 0, chordT = 0, chordIdx = 0;
    var MEL = [[76, 0.5], [76, 0.5], [76, 1], [76, 0.5], [76, 0.5], [76, 1], [76, 0.5], [79, 0.5], [72, 0.75], [74, 0.25], [76, 2],
               [77, 0.5], [77, 0.5], [77, 0.75], [77, 0.5], [76, 0.5], [76, 0.75], [76, 0.5], [74, 0.5], [74, 0.5], [76, 0.5], [74, 1], [77, 2]];
    var CHORDS = [[48, 55, 64, 67], [45, 52, 60, 64], [41, 48, 57, 60], [43, 50, 59, 62]];
    function freq(m) { return 440 * Math.pow(2, (m - 69) / 12); }
    function makeReverb() {
      var len = Math.floor(actx.sampleRate * 2.2);
      var buf = actx.createBuffer(2, len, actx.sampleRate);
      for (var ch = 0; ch < 2; ch++) {
        var d = buf.getChannelData(ch);
        for (var i = 0; i < len; i++) { d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
      }
      var conv = actx.createConvolver(); conv.buffer = buf; return conv;
    }
    function bell(time, m, dur, vol) {
      var f = freq(m);
      var o = actx.createOscillator(), o2 = actx.createOscillator(), g = actx.createGain(), g2 = actx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      o2.type = 'sine'; o2.frequency.value = f * 2.002; g2.gain.value = 0.28;
      o.connect(g); o2.connect(g2); g2.connect(g);
      g.gain.setValueAtTime(0.0001, time);
      g.gain.exponentialRampToValueAtTime(vol, time + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      g.connect(reverb); g.connect(master);
      o.start(time); o2.start(time); o.stop(time + dur + 0.05); o2.stop(time + dur + 0.05);
    }
    function chord(time, notes, dur) {
      for (var i = 0; i < notes.length; i++) {
        var o = actx.createOscillator(), g = actx.createGain(), lp = actx.createBiquadFilter();
        o.type = 'triangle'; o.frequency.value = freq(notes[i]);
        o.detune.value = (i % 2 ? 4 : -4);
        lp.type = 'lowpass'; lp.frequency.value = 720;
        g.gain.setValueAtTime(0.0001, time);
        g.gain.linearRampToValueAtTime(0.03, time + dur * 0.35);
        g.gain.linearRampToValueAtTime(0.0001, time + dur);
        o.connect(lp); lp.connect(g); g.connect(master); g.connect(reverb);
        o.start(time); o.stop(time + dur + 0.1);
      }
    }
    function schedule() {
      if (!running || !actx) return;
      var now = actx.currentTime;
      while (nextTime < now + 0.9) {
        if (chordT <= 0) { chord(nextTime, CHORDS[chordIdx % CHORDS.length], beat * 8); chordIdx++; chordT = beat * 8; }
        var note = MEL[idx % MEL.length];
        bell(nextTime, note[0], Math.max(0.9, note[1] * beat * 2.6), 0.15);
        var d = note[1] * beat;
        nextTime += d; chordT -= d; idx++;
      }
    }
    function start() {
      if (running) return;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        if (!actx) {
          actx = new AC();
          master = actx.createGain(); master.gain.value = muted ? 0 : 0.55;
          reverb = makeReverb();
          var wet = actx.createGain(); wet.gain.value = 0.55;
          reverb.connect(wet); wet.connect(master);
          master.connect(actx.destination);
        }
        if (actx.state === 'suspended') actx.resume();
        running = true; nextTime = actx.currentTime + 0.08; idx = 0; chordT = 0;
        schedule(); timer = setInterval(schedule, 180);
      } catch (err) { running = false; }
    }
    function setMuted(m) { muted = m; if (master && actx) master.gain.setTargetAtTime(m ? 0 : 0.55, actx.currentTime, 0.08); }
    function isMuted() { return muted; }
    return { start: start, setMuted: setMuted, isMuted: isMuted };
  })();

  // ============ 时间线 / 交互 ============
  var timeline = { started: false, t: 0 };
  var fired = {};
  var wishShown = false, scriptShown = false;

  function setView(target) {
    cam.target = target;
    var far = target === 1;
    codePanelEl.classList.toggle('hidden', far);
    wishEl.classList.toggle('hidden', far);
    scriptBottomEl.classList.toggle('hidden', far);
    scriptCornerEl.classList.toggle('lit', far && timeline.started && scriptShown);
    brandEl.setAttribute('aria-pressed', far ? 'true' : 'false');
  }
  function startAll() {
    if (timeline.started) return;
    timeline.started = true; timeline.t = 0;
    gateEl.classList.add('gone');
    gateEl.setAttribute('aria-hidden', 'true');
    Audio2.start();
    updateMuteUI();
  }
  function resetTimeline() {
    timeline.t = 0; fired = {};
    wishShown = false; scriptShown = false;
    wishEl.classList.remove('lit');
    scriptBottomEl.classList.remove('lit');
    scriptCornerEl.classList.remove('lit');
    fw.length = 0; nextFw = 8.4;
    setView(0);
  }
  function updateEvents() {
    var t = timeline.t;
    if (!timeline.started) return;
    if (t >= 17.0 && !fired.wish) { fired.wish = true; wishShown = true; wishEl.classList.add('lit'); }
    if (t >= 17.3 && !fired.script) { fired.script = true; scriptShown = true; if (cam.target === 0) scriptBottomEl.classList.add('lit'); }
    if (t >= 21.0 && !fired.far) { fired.far = true; setView(1); }
    if (t >= 21.6 && !fired.corner) { fired.corner = true; if (cam.target === 1) scriptCornerEl.classList.add('lit'); }
  }
  function updateMuteUI() {
    var m = Audio2.isMuted();
    btnMute.setAttribute('aria-pressed', m ? 'true' : 'false');
    btnMute.textContent = m ? '取消静音' : '静音';
  }

  gateEl.addEventListener('click', startAll);
  btnReplay.addEventListener('click', function () {
    if (!timeline.started) startAll(); else resetTimeline();
    gateEl.classList.add('gone');
  });
  brandEl.addEventListener('click', function () {
    if (!timeline.started) startAll();
    setView(cam.target === 1 ? 0 : 1);
  });
  btnView.addEventListener('click', function () {
    var on = btnView.getAttribute('aria-pressed') === 'true';
    btnView.setAttribute('aria-pressed', on ? 'false' : 'true');
    cam.spin = on ? 0.1 : 0.52;
  });
  btnColor.addEventListener('click', function () {
    var open = paletteEl.classList.toggle('open');
    btnColor.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  btnMute.addEventListener('click', function () {
    Audio2.start();
    Audio2.setMuted(!Audio2.isMuted());
    updateMuteUI();
  });
  var themeBtns = document.querySelectorAll('[data-theme-btn]');
  for (var ti = 0; ti < themeBtns.length; ti++) {
    (function (btn) {
      btn.addEventListener('click', function () { applyTheme(btn.dataset.themeBtn); });
    })(themeBtns[ti]);
  }
  function applyColorFilter() {
    var h = rngHue.value, s = rngSat.value, b = rngBri.value;
    canvas.style.filter = 'hue-rotate(' + h + 'deg) saturate(' + s + '%) brightness(' + b + '%)';
    hueVal.textContent = h + '°'; satVal.textContent = s + '%'; briVal.textContent = b + '%';
  }
  rngHue.addEventListener('input', applyColorFilter);
  rngSat.addEventListener('input', applyColorFilter);
  rngBri.addEventListener('input', applyColorFilter);
  btnResetColor.addEventListener('click', function () {
    rngHue.value = 0; rngSat.value = 100; rngBri.value = 100; applyColorFilter();
  });

  // ============ 主循环 ============
  var lastNow = 0;
  function frame(now) {
    var dt = (now - lastNow) / 1000;
    if (!(dt > 0)) dt = 0.016;
    lastNow = now;
    dt = Math.min(dt, 0.05);
    if (timeline.started && !window.__noelPaused) timeline.t += dt;
    if (cam.view !== cam.target) {
      cam.view += clamp(cam.target - cam.view, -dt * 0.62, dt * 0.62);
    }
    cam.yaw += dt * cam.spin;
    var nowS = now / 1000;
    render(nowS, dt);
    requestAnimationFrame(frame);
  }
  function render(nowS, dt) {
    var t = timeline.t;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    drawSky();
    drawStars(nowS);
    drawAurora(nowS);
    drawHorizonMist();
    drawForest();
    drawGroundGlow();
    updateEvents();
    if (timeline.started) {
      drawHeartTrace(t, nowS);
      drawTree(t);
      drawRibbons(t, nowS);
      drawOrnaments(t, nowS);
      drawTopStar(t, nowS);
      drawTextCloud(t, nowS);
    }
    drawFireworks(t, dt, nowS);
    drawSnow(dt, nowS);
    updateCode(nowS);
  }

  // ============ 启动 ============
  function init() {
    applyTheme('aurora');
    resize();
    buildTree();
    buildOrnaments();
    buildForest();
    buildCodeDOM();
    buildTextCloud();
    if (window.requestAnimationFrame) requestAnimationFrame(frame);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { buildTextCloud(); });
    }
    window.setTimeout(buildTextCloud, 1200);
  }
  // 调试跳转（开发验证用）
  window.__noel = {
    getT: function () { return timeline.t; },
    setTime: function (t) {
      timeline.started = true; gateEl.classList.add('gone');
      gateEl.setAttribute('aria-hidden', 'true');
      timeline.t = t; fired = {}; wishShown = false; scriptShown = false;
      wishEl.classList.remove('lit');
      scriptBottomEl.classList.remove('lit');
      scriptCornerEl.classList.remove('lit');
      fw.length = 0; nextFw = 8.4;
      var far = t >= 21;
      setView(far ? 1 : 0);
      cam.view = far ? 1 : 0;
    },
    freeze: function (on) { window.__noelPaused = !!on; },
    info: function () {
      var cp = camParams();
      var pr = project(0, 23.4, 0);
      return { W: W, H: H, DPR: DPR, focal: focal, cx: cx, cy: cy, view: cam.view, target: cam.target, dist: cp.dist, focusY: cp.focusY, starScreenY: pr ? pr.y : null, starSc: pr ? pr.sc : null, t: timeline.t, textN: textPts.length, textBuilt: textBuilt };
    }
  };
  init();
})();
