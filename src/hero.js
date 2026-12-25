import * as THREE from '../vendor/three.module.js';
import { makeParticleMaterial, makeFlareTexture, makeFlakeTexture, makeBellTexture, makeBaubleTexture, makeGemTexture, makeCandyTexture, makeBaublePatternTexture } from './fx.js';
import { themeState } from './theme.js';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const easeInOut = (t) => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const easeOutBack = (t) => { t = clamp(t, 0, 1); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

const MOBILE = typeof window !== 'undefined' && window.innerWidth < 700;
const TREE_H = MOBILE ? 24.5 : 29, BASE_R = MOBILE ? 9.9 : 12;
const HEART_SC = 0.62, HEART_CY = 15.6;
const T_BURST = 4.9, T_GATHER0 = 6.4, T_GATHER_END = 8.5;

// 树体轮廓：分层「枝裙」轮廓（层檐外张、层间收腰）+ 轻微螺旋与有机起伏，
// 避免整体看起来像一个光滑的圆锥。u 为 0（底）→ 1（顶）的归一化高度。
const TREE_TIERS = 9;
function treeRadius(u, ang) {
  // 底部更宽、顶部收尖：指数 < 1 让下层更外张
  const base = BASE_R * Math.pow(1 - u, 0.80);
  const tt = u * TREE_TIERS;
  const tierIdx = Math.floor(tt);
  const f = tt - tierIdx;                        // 0 = 层檐（外张），1 = 层顶（收腰）
  // 每层是一圈向下垂的枝裙：檐口宽、往层顶急剧收窄，层间形成明显缺口
  const skirt = 0.40 + 0.80 * Math.pow(1 - f, 0.55);
  // 每层枝裙相对上一层旋转一点，形成螺旋生长的感觉
  const twist = ang + tierIdx * 0.62;
  // 沿圆周长短不一的枝条：让轮廓不是圆的，而是有几簇更长的枝
  const lobe = 1 + 0.15 * Math.sin(twist * 3) + 0.075 * Math.sin(twist * 5 + tierIdx * 1.7);
  const rough = 1 + 0.045 * Math.sin(ang * 9 + u * 41) + 0.028 * Math.sin(ang * 13 - u * 27);
  return base * skirt * lobe * rough;
}

function heartXY(a) {
  const x = 16 * Math.pow(Math.sin(a), 3);
  const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
  return [x * HEART_SC, y * HEART_SC + HEART_CY];
}
function sineXY(u) {
  return [lerp(-13.5, -2.2, u), 15.8 + Math.sin(u * TAU * 1.35) * 1.8 + u * 1.2];
}

// 环境反射贴图（程序化）：深蓝夜空 + 极光冷光 + 暖金圣诞灯光，供 PBR 挂饰反射
function makeEnvMap(renderer) {
  if (!renderer) return null;
  try {
    const pm = new THREE.PMREMGenerator(renderer);
    pm.compileEquirectangularShader();
    const es = new THREE.Scene();
    es.background = new THREE.Color('#04101c');
    const blob = (hex, x, y, z, sx, sy, sz, k) => {
      const m = new THREE.MeshBasicMaterial({ color: hdrColor(hex, k) });
      const b = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), m);
      b.position.set(x, y, z); b.scale.set(sx, sy, sz); es.add(b);
    };
    // 极光带（冷青）
    blob('#3fe8cf', -6, 7, -4, 9, 3, 6, 1.6);
    blob('#2f9dff', 5, 9, -3, 8, 2.4, 6, 1.4);
    blob('#8a5cff', 0, 12, 2, 6, 2, 6, 1.2);
    // 暖金圣诞灯光（多方向，让金属高光流动）
    blob('#ffd590', 6, 3, 5, 2.2, 2.2, 2.2, 2.6);
    blob('#ffe9c4', -5, 4, 4, 1.6, 1.6, 1.6, 2.0);
    blob('#fff4e0', 0, 6, 7, 1.2, 1.2, 1.2, 2.2);
    blob('#9ff0ff', 3, 1, 7, 1.4, 1.4, 1.4, 1.6);
    // 雪地反光（底部冷白）
    blob('#cfe6ff', 0, -8, 0, 12, 2, 12, 0.7);
    const rt = pm.fromScene(es, 0.03);
    pm.dispose();
    return rt.texture;
  } catch (e) { return null; }
}

function hdrColor(hex, mult) {
  const c = new THREE.Color(hex);
  return c.multiplyScalar(mult);
}

// 树顶贝壳：扇贝形参数曲面（放射肋 + 波浪形边缘 + 壳面鼓起）
function makeShellGeometry() {
  // 有厚度的实体扇贝：外凸壳面（放射肋鼓脊 + 起伏壳缘）+ 内凹壳面 + 封口壳缘环
  const RIBS = 9, A = Math.PI * 0.47, NU = 160, NV = 30, RAD = 1.0, H = 0.20, TH = 0.12;
  const pos = [], col = [], uv = [], idx = [];
  const W = NU + 1;
  const sample = (v, th) => {
    const rib = Math.cos(RIBS * th);
    const fl = Math.pow(v, 1.3);
    const rim = 1 + 0.05 * rib * fl;
    const rho = RAD * (0.07 + 0.93 * Math.pow(v, 0.86)) * rim;
    const x = rho * Math.sin(th);
    const y = rho * Math.cos(th) - 0.40;
    const bulge = H * Math.sin(Math.PI * Math.min(1, v * 0.92));
    const ribZ = 0.05 * rib * fl;
    const zOut = bulge + ribZ;
    const tt = TH * smooth(v / 0.28);
    const light = (0.42 + 0.58 * Math.pow(0.5 + 0.5 * rib, 0.5)) * (0.70 + 0.30 * v) * (0.92 + 0.08 * Math.sin(v * 64));
    return { x, y, zOut, zIn: zOut - tt, light };
  };
  // 外表面（凸面朝 +z）
  for (let j = 0; j <= NV; j++) {
    const v = j / NV;
    for (let i = 0; i <= NU; i++) {
      const th = -A + 2 * A * (i / NU);
      const s = sample(v, th);
      pos.push(s.x, s.y, s.zOut); uv.push(i / NU, v);
      col.push(s.light, s.light * 0.97, s.light * 0.93);
    }
  }
  for (let j = 0; j < NV; j++) {
    for (let i = 0; i < NU; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  // 内表面（凹面，反向绕序，法线朝 -z）
  const BASE = (NV + 1) * W;
  for (let j = 0; j <= NV; j++) {
    const v = j / NV;
    for (let i = 0; i <= NU; i++) {
      const th = -A + 2 * A * (i / NU);
      const s = sample(v, th);
      pos.push(s.x, s.y, s.zIn); uv.push(i / NU, v);
      col.push(s.light * 0.80, s.light * 0.82, s.light * 0.86);
    }
  }
  for (let j = 0; j < NV; j++) {
    for (let i = 0; i < NU; i++) {
      const a = BASE + j * W + i, b = a + 1, c = a + W, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  // 壳缘厚度环（外缘 ↔ 内缘）
  const RIM = NV * W, TA = (NV + 1) * W;
  for (let i = 0; i < NU; i++) {
    const j = i / NU, th = -A + 2 * A * j;
    const s = sample(1, th);
    pos.push(s.x, s.y, s.zOut); uv.push(j, 1); col.push(0.98, 0.94, 0.88);
    pos.push(s.x, s.y, s.zIn); uv.push(j, 1); col.push(0.92, 0.88, 0.84);
  }
  for (let i = 0; i < NU; i++) {
    const o0 = RIM + i, o1 = RIM + i + 1;
    const n0 = BASE + RIM + i, n1 = n0 + 1;
    const r0 = TA + i * 2, r1 = r0 + 1, r2 = r0 + 2, r3 = r0 + 3;
    idx.push(o0, o1, n0);
    idx.push(n0, o1, r1);
    idx.push(r0, r2, r1);
    idx.push(r1, r2, r3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function createHero(scene, renderer) {
  const mats = [];
  const group = new THREE.Group();
  scene.add(group);

  // ---------- 心形粒子（描边） ----------
  const NP_HEART = 1500;
  const heartData = [];
  {
    const pos = new Float32Array(NP_HEART * 3), size = new Float32Array(NP_HEART), col = new Float32Array(NP_HEART * 3),
      al = new Float32Array(NP_HEART), ph = new Float32Array(NP_HEART);
    const c = new THREE.Color();
    for (let i = 0; i < NP_HEART; i++) {
      const a = (i / NP_HEART) * TAU;
      const h = heartXY(a);
      const nx = Math.cos(a), ny = Math.sin(a);
      const jit = rnd(-0.12, 0.12);
      heartData.push({
        a, x: h[0] + nx * jit + rnd(-0.07, 0.07), y: h[1] + ny * jit + rnd(-0.07, 0.07), z: rnd(-0.6, 0.6) + Math.sin(a * 3) * 0.4,
        ci: i % 5 === 0 ? 6 : (i % 3 === 0 ? 5 : 0)
      });
      pos[i * 3] = h[0]; pos[i * 3 + 1] = h[1]; pos[i * 3 + 2] = 0;
      size[i] = Math.random() < 0.30 ? rnd(0.48, 0.80) : rnd(0.24, 0.44);
      al[i] = 0; ph[i] = Math.random() * TAU;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    var heartMat = makeParticleMaterial(); mats.push(heartMat);
    var heartPts = new THREE.Points(geo, heartMat);
    heartPts.frustumCulled = false;
    heartPts.visible = false;
    group.add(heartPts);
    heartData.pos = pos; heartData.col = col; heartData.al = al;
  }
  const heartGeo = heartPts.geometry;

  // ---------- 正弦拖尾 ----------
  const NP_SINE = 300;
  const sineData = (() => {
    const pos = new Float32Array(NP_SINE * 3), size = new Float32Array(NP_SINE), col = new Float32Array(NP_SINE * 3),
      al = new Float32Array(NP_SINE), ph = new Float32Array(NP_SINE);
    const uarr = [];
    for (let i = 0; i < NP_SINE; i++) {
      const u = i / (NP_SINE - 1);
      const p = sineXY(u);
      pos[i * 3] = p[0] + rnd(-0.05, 0.05); pos[i * 3 + 1] = p[1] + rnd(-0.05, 0.05); pos[i * 3 + 2] = rnd(-0.3, 0.3);
      size[i] = Math.random() < 0.28 ? rnd(0.36, 0.62) : rnd(0.18, 0.36);
      al[i] = 0; ph[i] = Math.random() * TAU;
      uarr.push(u);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    const mat = makeParticleMaterial(); mats.push(mat);
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.visible = false;
    group.add(pts);
    return { uarr, pos, col, al, pts, mat };
  })();

  // ---------- 描线光管（核心 + 外晕） ----------
  const flowMats = [];
  function makeStrokeMat(halo) {
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color('#66f0ff') }, uOpacity: { value: 0 }, uProgress: { value: 0 }, uHalo: { value: halo ? 1 : 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float uTime, uOpacity, uProgress, uHalo;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float x = vUv.x;
          if (x > uProgress + 0.0005) discard;
          float rim = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159);
          float head = smoothstep(0.06, 0.0, uProgress - x);
          float shimmer = 0.60 + 0.40 * sin(x * 150.0 - uTime * 3.4);
          float tail = smoothstep(0.0, 0.035, uProgress - x);
          vec3 col = uColor * (1.25 * shimmer + 0.45) + vec3(1.0) * head * 1.1;
          float aCore = ((0.50 + 0.50 * shimmer) * tail + head * 0.9);
          float aHalo = 0.42 * pow(rim, 1.4) * tail;
          float a = mix(aCore, aHalo, uHalo) * uOpacity;
          if (uHalo > 0.5) col = uColor * 0.85 + vec3(1.0) * head * 0.25;
          gl_FragColor = vec4(col, a);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    flowMats.push(m);
    return m;
  }
  const heartCurve = (() => {
    const pts = [];
    for (let i = 0; i < 96; i++) {
      const h = heartXY((i / 96) * TAU);
      pts.push(new THREE.Vector3(h[0], h[1], Math.sin(i * 0.13) * 0.30));
    }
    return new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5);
  })();
  const heartCoreMat = makeStrokeMat(false), heartHaloMat = makeStrokeMat(true);
  const heartCore = new THREE.Mesh(new THREE.TubeGeometry(heartCurve, 300, 0.080, 6, true), heartCoreMat);
  const heartHalo = new THREE.Mesh(new THREE.TubeGeometry(heartCurve, 220, 0.21, 6, true), heartHaloMat);
  heartCore.frustumCulled = false; heartHalo.frustumCulled = false;
  heartCore.visible = heartHalo.visible = false;
  group.add(heartCore); group.add(heartHalo);
  const sineCurve = (() => {
    const pts = [];
    for (let i = 0; i < 44; i++) {
      const p = sineXY(i / 43);
      pts.push(new THREE.Vector3(p[0], p[1], 0));
    }
    return new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
  })();
  const sineCoreMat = makeStrokeMat(false), sineHaloMat = makeStrokeMat(true);
  const sineCore = new THREE.Mesh(new THREE.TubeGeometry(sineCurve, 150, 0.062, 6, false), sineCoreMat);
  const sineHalo = new THREE.Mesh(new THREE.TubeGeometry(sineCurve, 110, 0.17, 6, false), sineHaloMat);
  sineCore.frustumCulled = false; sineHalo.frustumCulled = false;
  sineCore.visible = sineHalo.visible = false;
  group.add(sineCore); group.add(sineHalo);

  // ---------- 树粒子（也是爆散星尘） ----------
  const NTREE = MOBILE ? 7000 : 15000;
  const treeData = [];
  const treeGeo = (() => {
    const pos = new Float32Array(NTREE * 3), size = new Float32Array(NTREE), col = new Float32Array(NTREE * 3),
      al = new Float32Array(NTREE), ph = new Float32Array(NTREE);
    const heartSamples = [];
    for (let i = 0; i < 400; i++) {
      const a = Math.random() * TAU;
      const h = heartXY(a);
      heartSamples.push([h[0] + rnd(-0.2, 0.2), h[1] + rnd(-0.2, 0.2)]);
    }
    // 层叠枝层参数：每层一圈下垂的针叶，层间有收腰，形成真实松树轮廓
    const TIERS = TREE_TIERS;
    const tierH = TREE_H * 0.975 / TIERS;
    for (let i = 0; i < NTREE; i++) {
      // 密度分层：粒子按「层」取，层檐（枝尖）密、层顶（收腰）稀，形成一圈圈明显的明暗分层
      const uSeed = Math.pow(Math.random(), 0.58);
      const tierIdx = Math.min(TIERS - 1, Math.floor(uSeed * TIERS));
      const frac = Math.pow(Math.random(), 2.1);        // 0 = 层檐/枝尖（密），1 = 层顶/收腰（稀）
      const u = clamp((tierIdx + frac * 0.94 + 0.02) / TIERS, 0, 0.999);
      const y = 0.35 + u * TREE_H * 0.975;
      // 层叠锯齿：y 在层内的相对位置 frac 从 0（收腰）到 1（层檐），每层向外张开
      const lt = (y - 0.35) / tierH;
      const fIn = lt - Math.floor(lt);
      const rimK = Math.pow(1 - fIn, 1.15);            // 1 = 枝尖/层檐，0 = 收腰
      // 每颗粒子沿一根“枝”落位：层檐外缘密、层间收腰稀
      const ang = i * 2.39996 + rnd(-0.35, 0.35);
      const prof = treeRadius(u, ang);
      const edgeBias = Math.pow(Math.random(), 0.42 + 0.34 * (1 - fIn));
      const radMix = edgeBias;
      const rad = prof * radMix * rnd(0.88, 1.06);
      let tx = Math.cos(ang) * rad, tz = Math.sin(ang) * rad;
      // 枝尖下垂：外层粒子略低于枝根
      const droop = (rad / (prof + 0.001)) * 0.46;
      const ty = y - droop;
      // 极少量内芯亮核，增加体积感
      let ci = 1;
      const roll = Math.random();
      if (u > 0.88) ci = 4;
      else if (roll < 0.30) ci = 0;   // #9df3ff
      else if (roll < 0.58) ci = 1;   // #eafbff
      else if (roll < 0.72) ci = 2;   // #a7d2ff
      else if (roll < 0.86) ci = 3;   // #8ff2d8
      else if (roll < 0.94) ci = 5;   // #c7e6ff
      else ci = 4;                    // #ffffff
      const inner = 1 - rad / (prof + 0.001);
      // 亮度分层：枝尖/层檐更亮，收腰处压暗，让层次在光里读得出来
      const bright = (0.38 + Math.random() * 0.34 + inner * 0.24 + rimK * 0.56) * (u > 0.88 ? 1.22 : 1);
      const hs = heartSamples[i % heartSamples.length];
      const dx = hs[0], dy = hs[1] - HEART_CY, dz = rnd(-0.5, 0.5);
      const dl = Math.hypot(dx, dy, dz) || 1;
      const sp = rnd(2.2, 8.5);
      treeData.push({
        tx, ty, tz, hsx: hs[0], hsy: hs[1], hsz: dz,
        vx: dx / dl * sp + rnd(-1.0, 1.0), vy: dy / dl * sp + rnd(-1.0, 1.0), vz: dz / dl * sp + rnd(-1.0, 1.0),
        delay: rnd(0, 0.5), sw: rnd(0, TAU), arc: rnd(0.2, 1.5),
        ci, bright, tw: rnd(0.8, 3.2), ph: Math.random() * TAU, alpha: rnd(0.55, 1.0) * (0.42 + 0.62 * rimK)
      });
      pos[i * 3] = hs[0]; pos[i * 3 + 1] = hs[1]; pos[i * 3 + 2] = dz;
      // 尺寸分层：针尖细碎、外缘中等、少量大亮点
      const sizeRoll = Math.random();
      const sBase = sizeRoll < 0.62 ? rnd(0.075, 0.17) : (sizeRoll < 0.93 ? rnd(0.17, 0.30) : rnd(0.34, 0.60));
      size[i] = sBase * (0.72 + 0.52 * rimK);
      al[i] = 0; ph[i] = Math.random() * TAU;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    var mat = makeParticleMaterial(); mats.push(mat);
    var pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.visible = false;
    group.add(pts);
    return { geo, pos, col, al, pts, mat };
  })();
  const treePts = treeGeo.pts;

  // ---------- 描线头部亮星 ----------
  const flareTex = makeFlareTexture();
  function makeSprite(tex, colorHex, scale, opacity) {
    const m = new THREE.SpriteMaterial({ map: tex, color: hdrColor(colorHex, 1.9), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: opacity == null ? 1 : opacity });
    const s = new THREE.Sprite(m);
    s.scale.setScalar(scale);
    return s;
  }
  const headStar = makeSprite(flareTex, '#ffffff', 3.4, 0);
  headStar.material.color.setRGB(1.5, 1.65, 1.8);
  group.add(headStar);

  // ---------- 随机环绕光迹（在树身周围随机游走的光点，身后拖出光迹） ----------
  const trailGroup = new THREE.Group();
  group.add(trailGroup);
  const ORB_N = MOBILE ? 5 : 9;
  const TRAIL_L = MOBILE ? 48 : 72;
  const TRAIL_TAU = 0.047;        // 相邻拖尾采样点的时间间隔（秒）
  const orbData = [];
  for (let i = 0; i < ORB_N; i++) {
    orbData.push({
      ci: i % 4,
      band: rnd(0.14, 0.80),              // 环绕的高度带（0 底 1 顶）
      bandAmp: rnd(0.12, 0.30),           // 上下起伏幅度
      wy: rnd(0.26, 0.72), wyPh: rnd(0, TAU),
      speed: (Math.random() < 0.5 ? -1 : 1) * rnd(0.38, 0.80),
      phase: rnd(0, TAU),
      curl: rnd(0.9, 2.2),                // 径向卷曲幅度（脱离树裙轮廓）
      wRad: rnd(0.55, 1.15), wRadPh: rnd(0, TAU),
      wSwing: rnd(0.50, 1.10), wSwingPh: rnd(0, TAU),
      delay: i * 0.16
    });
  }
  // 解析式轨迹：给定时间 s 输出该光点位置（拖尾即 s = now - k * tau 的采样）
  // 独立于树体轮廓的平滑螺旋包络：绕树画出斜向卷曲光带，不再贴着分层的树裙起伏
  function orbitPoint(o, s, out) {
    const yn = clamp(o.band + o.bandAmp * Math.sin(s * o.wy + o.wyPh), 0.03, 0.97);
    const env = BASE_R * Math.pow(1 - yn, 0.74) * 1.16 + 1.35;
    const ang = s * o.speed + o.phase + o.wSwing * Math.sin(s * o.wSwing + o.wSwingPh);
    const rad = env + 0.95 + o.curl * (0.5 + 0.5 * Math.sin(s * o.wRad + o.wRadPh));
    const dy = 0.55 * Math.sin(s * o.wy * 1.7 + o.phase * 1.9) + 0.35 * Math.sin(s * 0.9 + o.wRadPh);
    out.x = Math.cos(ang) * rad; out.y = yn * TREE_H * 0.94 + 0.55 + dy; out.z = Math.sin(ang) * rad;
    return out;
  }
  const NTR = ORB_N * TRAIL_L;
  const trailGeo = (() => {
    const pos = new Float32Array(NTR * 3), size = new Float32Array(NTR), col = new Float32Array(NTR * 3),
      al = new Float32Array(NTR), ph = new Float32Array(NTR);
    for (let i = 0; i < NTR; i++) {
      const k = i % TRAIL_L, f = k / (TRAIL_L - 1);
      size[i] = k === 0 ? 1.45 : k <= 2 ? lerp(1.20, 1.00, k / 2) : lerp(0.92, 0.09, Math.pow(f, 0.60));
      al[i] = 0; ph[i] = Math.random() * TAU;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    const m = makeParticleMaterial(); mats.push(m);
    const p = new THREE.Points(g, m);
    p.frustumCulled = false; p.visible = false;
    trailGroup.add(p);
    return { g, pos, size, col, al, pts: p, mat: m };
  })();
  const _orbTmp = { x: 0, y: 0, z: 0 };

  // ---------- 挂饰（真 3D 几何体 + 物理材质，PBR 反射） ----------
  const flakeTex = makeFlakeTexture();
  const envMap = makeEnvMap(renderer);
  scene.environment = envMap;
  // 补光：让 PBR 挂饰有真实明暗（顶星暖光 + 极光冷光 + 环境半球光）
  const hemi = new THREE.HemisphereLight(0xbfe9ff, 0x061420, 1.15);
  scene.add(hemi);
  const starLight = new THREE.PointLight(0xffdca0, 260, 90, 2);
  starLight.position.set(0, TREE_H + 2.5, 0);
  scene.add(starLight);
  const auroraLight = new THREE.PointLight(0x5cf0c8, 160, 110, 2);
  auroraLight.position.set(-16, TREE_H * 0.6, 14);
  scene.add(auroraLight);

  const ornaments = [];
  const candyTex = makeCandyTexture();
  candyTex.repeat.set(3.6, 1.0);
  const baubleTex = makeBaublePatternTexture();
  const ORN_BASE = { ball: 1.22, bell: 1.20, flake: 1.05, star: 0.95, gem: 1.00, gift: 1.26, cane: 1.22, holly: 1.05 };
  // 共享几何体
  const ornGeo = {
    ball: new THREE.SphereGeometry(0.5, 32, 22),
    gem: new THREE.OctahedronGeometry(0.5, 0),
    cap: new THREE.CylinderGeometry(0.085, 0.11, 0.14, 14),
    hook: new THREE.TorusGeometry(0.12, 0.022, 6, 14),
    bell: (() => {
      const pts = [];
      for (let i = 0; i <= 20; i++) {
        const u = i / 20;
        const r = 0.10 + 0.40 * Math.sin(Math.pow(u, 0.72) * Math.PI * 0.62);
        pts.push(new THREE.Vector2(r, 0.46 - u * 0.76));
      }
      return new THREE.LatheGeometry(pts, 32);
    })(),
    clapper: new THREE.SphereGeometry(0.06, 12, 10),
    star: (() => {
      const shape = new THREE.Shape();
      const R = 0.50, r = 0.21;
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5;
        const rr = i % 2 === 0 ? R : r;
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
        if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
      }
      shape.closePath();
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.04, bevelSegments: 2, curveSegments: 1 });
      g.center();
      return g;
    })(),
    // 拐杖糖：J 形曲线管道
    cane: (() => {
      const pts = [
        [0.00, -0.62, 0], [0.00, -0.36, 0], [0.00, -0.08, 0], [0.00, 0.20, 0],
        [0.04, 0.40, 0], [0.16, 0.51, 0], [0.31, 0.49, 0], [0.41, 0.36, 0],
        [0.43, 0.20, 0], [0.37, 0.10, 0], [0.28, 0.09, 0]
      ].map(p => new THREE.Vector3(p[0], p[1], p[2]));
      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
      return new THREE.TubeGeometry(curve, 64, 0.085, 12, false);
    })(),
    // 礼盒：盒体 + 十字缎带 + 蝴蝶结
    giftBox: new THREE.BoxGeometry(0.62, 0.56, 0.62),
    giftBandA: new THREE.BoxGeometry(0.66, 0.585, 0.12),
    giftBandB: new THREE.BoxGeometry(0.12, 0.585, 0.66),
    giftLid: new THREE.BoxGeometry(0.68, 0.09, 0.68),
    bowLoop: new THREE.TorusGeometry(0.11, 0.032, 8, 16, Math.PI * 1.25),
    bowKnot: new THREE.SphereGeometry(0.055, 10, 8),
    // 冬青：三片尖叶 + 三颗红果
    leaf: (() => {
      const s = new THREE.Shape();
      s.moveTo(0.0, -0.30);
      s.bezierCurveTo(0.14, -0.16, 0.17, 0.04, 0.0, 0.32);
      s.bezierCurveTo(-0.17, 0.04, -0.14, -0.16, 0.0, -0.30);
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1, curveSegments: 6 });
      g.center();
      return g;
    })(),
    berry: new THREE.SphereGeometry(0.062, 12, 10)
  };
  {
    // 按层分布：每层若干圣诞挂饰
    const TIERS = TREE_TIERS;
    const perTier = MOBILE ? 4 : 7;
    const cycle = ['ball', 'cane', 'bell', 'star', 'gift', 'holly', 'gem'];
    for (let ti = 0; ti < TIERS; ti++) {
      for (let k = 0; k < perTier; k++) {
        // 挂饰沿每层枝檐垂挂，而不是悬在层间空隙里
        const u = (0.06 + 0.86 * (ti + 0.10 + rnd(-0.06, 0.12)) / TIERS);
        const ang = (k / perTier) * TAU + ti * 1.27 + rnd(-0.24, 0.24);
        const prof = treeRadius(u, ang);
        const rad = prof * rnd(0.90, 1.02) + 0.22;
        const y = u * TREE_H * 0.94 + 0.8 - rnd(0.0, 0.5);
        const type = cycle[(ti * 3 + k) % cycle.length];
        const ci = (ti + k) % 5;
        const size = rnd(0.88, 1.24) * ORN_BASE[type];
        const hold = new THREE.Group();
        hold.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
        hold.rotation.y = rnd(-0.55, 0.55);
        // 挂饰面向外侧略下垂，避免正对树心
        hold.rotation.z = rnd(-0.18, 0.18);
        hold.scale.setScalar(0.001);
        group.add(hold);
        const mats3 = [];
        const paint = [];
        const addMat = (m) => { mats3.push(m); return m; };
        const mkPBR = (o) => new THREE.MeshPhysicalMaterial(Object.assign({ transparent: true, opacity: 0 }, o));
        const link = (m, hex, mul) => { paint.push({ m, hex, mul: mul == null ? 1 : mul }); return m; };
        let spin = null;
        const gold = () => addMat(mkPBR({ color: '#f3dba6', metalness: 1.0, roughness: 0.20, envMapIntensity: 2.0 }));
        if (type === 'ball') {
          const m = addMat(mkPBR({ color: themeState.theme.ornament[ci], metalness: 0.55, roughness: 0.10, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 2.3, map: baubleTex }));
          link(m, 'orn', 1.0);
          const mesh = new THREE.Mesh(ornGeo.ball, m);
          mesh.scale.setScalar(0.95);
          hold.add(mesh);
          spin = mesh;
          const capMat = gold();
          const cap = new THREE.Mesh(ornGeo.cap, capMat);
          cap.position.y = 0.49; hold.add(cap);
          const hook = new THREE.Mesh(ornGeo.hook, capMat);
          hook.position.y = 0.60; hook.scale.setScalar(0.8); hold.add(hook);
        } else if (type === 'gem') {
          const m = addMat(mkPBR({ color: themeState.theme.body[ci], metalness: 0.30, roughness: 0.04, clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 2.8, flatShading: true }));
          link(m, 'body', 1.15);
          const mesh = new THREE.Mesh(ornGeo.gem, m);
          mesh.scale.set(0.82, 1.22, 0.82); mesh.position.y = -0.10; hold.add(mesh);
          spin = mesh;
          const capMat = gold();
          const hook = new THREE.Mesh(ornGeo.hook, capMat);
          hook.position.y = 0.62; hook.scale.setScalar(0.8); hold.add(hook);
        } else if (type === 'bell') {
          const m = addMat(mkPBR({ color: '#ffdf9a', metalness: 1.0, roughness: 0.16, clearcoat: 0.5, envMapIntensity: 2.2 }));
          link(m, '#ffdf9a', 1.0);
          const mesh = new THREE.Mesh(ornGeo.bell, m);
          hold.add(mesh); spin = mesh;
          const clap = new THREE.Mesh(ornGeo.clapper, gold());
          clap.position.y = -0.36; hold.add(clap);
          const hook = new THREE.Mesh(ornGeo.hook, gold());
          hook.position.y = 0.54; hook.scale.setScalar(0.85); hold.add(hook);
        } else if (type === 'star') {
          const m = addMat(mkPBR({ color: '#ffd98a', metalness: 1.0, roughness: 0.16, clearcoat: 0.6, envMapIntensity: 2.3 }));
          link(m, '#ffd98a', 1.0);
          const mesh = new THREE.Mesh(ornGeo.star, m);
          mesh.scale.setScalar(0.88); hold.add(mesh); spin = mesh;
          const hook = new THREE.Mesh(ornGeo.hook, gold());
          hook.position.y = 0.52; hook.scale.setScalar(0.8); hold.add(hook);
        } else if (type === 'cane') {
          // 拐杖糖：红白斜纹糖果，金属挂钩 + 缎带蝴蝶结
          const m = addMat(mkPBR({ color: '#ffffff', metalness: 0.0, roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.12, envMapIntensity: 1.4, map: candyTex }));
          link(m, 'keep', 1);
          const mesh = new THREE.Mesh(ornGeo.cane, m);
          mesh.rotation.z = rnd(-0.22, 0.22);
          hold.add(mesh); spin = mesh;
          const hook = new THREE.Mesh(ornGeo.hook, gold());
          hook.position.set(0, 0.30, 0); hook.rotation.x = 0.4; hook.scale.setScalar(0.7); hold.add(hook);
          const bow = new THREE.Mesh(ornGeo.bowLoop, addMat(mkPBR({ color: '#d8263a', metalness: 0.0, roughness: 0.35, clearcoat: 0.6, envMapIntensity: 1.2 })));
          bow.position.set(0.30, 0.34, 0); bow.rotation.set(0.3, 0.4, 0.9); bow.scale.setScalar(0.7); hold.add(bow);
        } else if (type === 'gift') {
          const boxMat = addMat(mkPBR({ color: themeState.theme.ornament[ci], metalness: 0.0, roughness: 0.38, clearcoat: 0.45, envMapIntensity: 1.6 }));
          link(boxMat, 'orn', 1.0);
          const box = new THREE.Mesh(ornGeo.giftBox, boxMat);
          box.position.y = -0.12; hold.add(box);
          const bandMat = addMat(mkPBR({ color: '#f5dfa6', metalness: 0.85, roughness: 0.22, envMapIntensity: 1.9 }));
          link(bandMat, '#f5dfa6', 1.0);
          const lid = new THREE.Mesh(ornGeo.giftLid, bandMat);
          lid.position.y = 0.20; hold.add(lid);
          const lidBox = new THREE.Mesh(ornGeo.giftLid, boxMat);
          lidBox.scale.set(0.985, 1.0, 0.985); lidBox.position.y = 0.21; hold.add(lidBox);
          const bA = new THREE.Mesh(ornGeo.giftBandA, bandMat); bA.position.y = -0.12; hold.add(bA);
          const bB = new THREE.Mesh(ornGeo.giftBandB, bandMat); bB.position.y = -0.12; hold.add(bB);
          // 蝴蝶结（两个环 + 结）
          const bowMat = addMat(mkPBR({ color: '#f0c873', metalness: 0.9, roughness: 0.24, envMapIntensity: 2.0 }));
          link(bowMat, '#f0c873', 1.0);
          for (let bi = 0; bi < 2; bi++) {
            const loop = new THREE.Mesh(ornGeo.bowLoop, bowMat);
            loop.position.set(bi ? 0.13 : -0.13, 0.32, 0);
            loop.rotation.set(Math.PI * 0.5, 0, bi ? 0.5 : -0.5);
            loop.scale.setScalar(0.85);
            hold.add(loop);
          }
          const knot = new THREE.Mesh(ornGeo.bowKnot, bowMat); knot.position.y = 0.32; hold.add(knot);
          spin = null;
        } else if (type === 'holly') {
          // 冬青：三片深绿叶 + 三颗红果
          const leafMat = addMat(mkPBR({ color: '#2f7d46', metalness: 0.1, roughness: 0.42, clearcoat: 0.7, clearcoatRoughness: 0.2, envMapIntensity: 1.5, side: THREE.DoubleSide }));
          link(leafMat, '#2f7d46', 1.15);
          for (let li = 0; li < 3; li++) {
            const leaf = new THREE.Mesh(ornGeo.leaf, leafMat);
            const a = li * (TAU / 3) + 0.4;
            leaf.position.set(Math.sin(a) * 0.16, 0.06 + Math.cos(a) * 0.10, Math.cos(a) * 0.10);
            leaf.rotation.set(0.35, a * 0.8, -a * 0.7 + 0.3);
            leaf.scale.setScalar(1.0);
            hold.add(leaf);
          }
          const berryMat = addMat(mkPBR({ color: '#d8263a', metalness: 0.05, roughness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.08, envMapIntensity: 1.8 }));
          link(berryMat, '#d8263a', 1.05);
          for (let bi = 0; bi < 3; bi++) {
            const a = bi * (TAU / 3) + 0.4 + 0.5;
            const b = new THREE.Mesh(ornGeo.berry, berryMat);
            b.position.set(Math.sin(a) * 0.075, 0.02 + Math.cos(a) * 0.045, 0.16);
            hold.add(b);
          }
          const hook = new THREE.Mesh(ornGeo.hook, gold());
          hook.position.set(0, 0.34, 0); hook.scale.setScalar(0.7); hold.add(hook);
        } else {
          // 雪花：保留精灵（细节贴图在远处更清晰）
          const sm = addMat(new THREE.SpriteMaterial({ map: flakeTex, color: hdrColor('#eaf6ff', 1.25), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
          const sp = new THREE.Sprite(sm);
          sp.scale.setScalar(1.15);
          hold.add(sp);
          link(sm, '#eaf6ff', 1.25);
        }
        ornaments.push({ hold, type, ci, s: size, ph: rnd(0, TAU), y0: y, mats: mats3, paint, spin, yr: rnd(0.45, 1.1), baseS: size });
      }
    }
  }
  // ---------- 树顶贝壳 ----------
  const topGroup = new THREE.Group();
  topGroup.position.set(0, TREE_H + 0.7, 0);
  group.add(topGroup);
  const topFlare = makeSprite(flareTex, '#ffd76a', 4.2, 0);
  topFlare.material.color.setRGB(1.35, 1.05, 0.5);
  topGroup.add(topFlare);
  // 树顶：贝壳挂饰（3D 扇贝曲面，珠光材质 + 自发光）
  const topShellMat = new THREE.MeshPhysicalMaterial({
    color: hdrColor('#f0dcc2', 0.74),
    vertexColors: true,
    emissive: hdrColor('#ffb877', 0.10),
    emissiveIntensity: 0.30,
    metalness: 0.04, roughness: 0.34, clearcoat: 0.85, clearcoatRoughness: 0.10,
    iridescence: 0.75, iridescenceIOR: 1.32, iridescenceThicknessRange: [140, 380],
    envMapIntensity: 0.62, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: true
  });
  const topShell = new THREE.Mesh(makeShellGeometry(), topShellMat);
  topShell.scale.setScalar(2.35);
  topShell.rotation.x = 0.12;
  topShell.position.y = -0.06;
  topGroup.add(topShell);
  // 扇贝的两只壳耳（铰合部两侧）
  const earGeo = new THREE.SphereGeometry(0.17, 16, 10);
  { const n = earGeo.attributes.position.count, c = new Float32Array(n * 3); c.fill(0.86); earGeo.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  const topEarL = new THREE.Mesh(earGeo, topShellMat);
  topEarL.position.set(-0.33, -0.44, 0.02); topEarL.scale.set(1.5, 0.85, 0.5);
  const topEarR = new THREE.Mesh(earGeo, topShellMat);
  topEarR.position.set(0.33, -0.44, 0.02); topEarR.scale.set(1.5, 0.85, 0.5);
  topGroup.add(topEarL, topEarR);
  // 贝壳上缘的一颗小珍珠
  const topPearlMat = new THREE.MeshPhysicalMaterial({
    color: hdrColor('#f2e3cc', 0.72),
    emissive: hdrColor('#ffe2b8', 0.10), emissiveIntensity: 0.4,
    metalness: 0.1, roughness: 0.18, clearcoat: 1.0, clearcoatRoughness: 0.04,
    envMapIntensity: 0.9, transparent: true, opacity: 0, depthWrite: false
  });
  const topPearl = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 14), topPearlMat);
  topPearl.position.set(0, -0.86, 0.30);
  topGroup.add(topPearl);
  const topCore = makeSprite(flareTex, '#fff6dc', 1.4, 0);
  topCore.material.color.setRGB(1.8, 1.65, 1.3);
  topCore.position.z = -0.9;
  topFlare.position.z = -1.1;
  topGroup.add(topCore);

  // ---------- 粒子云字「Merry Christmas Noey」 ----------
  const TEXT_N = 3600;
  const textGeo = (() => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(TEXT_N * 3), size = new Float32Array(TEXT_N), col = new Float32Array(TEXT_N * 5),
      al = new Float32Array(TEXT_N), ph = new Float32Array(TEXT_N);
    for (let i = 0; i < TEXT_N; i++) { size[i] = rnd(0.30, 0.55); ph[i] = Math.random() * TAU; }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(TEXT_N * 3), 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    var mat = makeParticleMaterial(); mats.push(mat);
    var pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false; pts.visible = false;
    group.add(pts);
    return { geo, pos, col: geo.attributes.aColor.array, al, pts, mat };
  })();
  const textData = [];
  // 画幅越窄，水平视角越小，文字云按宽高比收缩，保证整句不出画（在 resize 时重算）
  const TEXT_CY = MOBILE ? 31.2 : 34.1;
  let TEXT_W = 40, TEXT_H = 6.6;
  function fitText() {
    const ww = (typeof window !== 'undefined' && window.innerWidth) || 1440;
    const wh = (typeof window !== 'undefined' && window.innerHeight) || 900;
    const asp = Math.min(ww / wh, 1.78);
    const k = Math.min(1, asp / 1.55);
    TEXT_W = 40 * k; TEXT_H = 6.6 * k;
  }
  fitText();
  const TEXT_STR = 'Merry Christmas Noey';
  function buildText() {
    textData.length = 0;
    const cw = 1600, ch = 280;
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // 花体字：与底部花体 Merry Christmas 保持同一套手写风格
    const FONT_SCRIPT = '"Pinyon Script", "Great Vibes", "Segoe Script", cursive';
    let fs = 210;
    g.font = '400 ' + fs + 'px ' + FONT_SCRIPT;
    const tw = g.measureText(TEXT_STR).width;
    if (tw > cw - 70) { fs = Math.floor(fs * (cw - 70) / tw); g.font = '400 ' + fs + 'px ' + FONT_SCRIPT; }
    g.fillText(TEXT_STR, cw / 2, ch / 2 + 8);
    // 花体笔画很细，描一点边让粒子云采样到足够的点
    g.lineWidth = 4; g.strokeStyle = '#fff'; g.lineJoin = 'round';
    g.strokeText(TEXT_STR, cw / 2, ch / 2 + 8);
    let data;
    try { data = g.getImageData(0, 0, cw, ch).data; } catch (e) { return; }
    const raw = [];
    for (let y = 0; y < ch; y += 2) {
      for (let x = 0; x < cw; x += 2) {
        if (data[(y * cw + x) * 4 + 3] > 96) raw.push([x, y]);
      }
    }
    if (raw.length < 30) return;
    for (let i = raw.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0; const tmp = raw[i]; raw[i] = raw[j]; raw[j] = tmp;
    }
    const n = Math.min(raw.length, TEXT_N);
    for (let k = 0; k < n; k++) {
      const u = raw[k][0] / cw - 0.5, v = 0.5 - raw[k][1] / ch;
      const tx = u * TEXT_W, ty = TEXT_CY + v * TEXT_H, tz = rnd(-0.8, 0.8);
      const a = Math.random() * TAU, rr = rnd(7, 22);
      textData.push({ tx, ty, tz, u, v, sx: Math.cos(a) * rr, sy: TEXT_CY - 3 + Math.sin(a) * rr * 0.55, sz: rnd(-8, 8), delay: rnd(0, 0.65) });
    }
    const count = textData.length;
    textGeo.geo.setDrawRange(0, count);
    textGeo.pts.visible = false;
  }

  // ---------- 烟花 ----------
  const FW_MAX = 4200;
  const fwGeo = (() => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(FW_MAX * 3), size = new Float32Array(FW_MAX), col = new Float32Array(FW_MAX * 3),
      al = new Float32Array(FW_MAX), ph = new Float32Array(FW_MAX);
    for (let i = 0; i < FW_MAX; i++) { pos[i * 3 + 1] = -1000; size[i] = 0.7; al[i] = 0; ph[i] = Math.random() * TAU; }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    var mat = makeParticleMaterial(); mats.push(mat);
    var pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    group.add(pts);
    return { geo, pos, size, col, al, pts, mat };
  })();
  const fw = [];
  let nextFw = 8.4;
  let fwCursor = 0;

  // ---------- 发光精灵整体色 ----------
  function applyTheme(th) {
    const tc = new THREE.Color();
    // 心形
    heartData.forEach((h, i) => {
      tc.set(th.heart[h.ci % th.heart.length]).multiplyScalar(1.45);
      heartData.col[i * 3] = tc.r; heartData.col[i * 3 + 1] = tc.g; heartData.col[i * 3 + 2] = tc.b;
    });
    heartGeo.attributes.aColor.needsUpdate = true;
    // 正弦
    for (let i = 0; i < NP_SINE; i++) {
      tc.set(th.heart[0]).multiplyScalar(1.35);
      sineData.col[i * 3] = tc.r; sineData.col[i * 3 + 1] = tc.g; sineData.col[i * 3 + 2] = tc.b;
    }
    sineData.pts.geometry.attributes.aColor.needsUpdate = true;
    // 树
    treeData.forEach((p, i) => {
      tc.set(th.body[p.ci % th.body.length]).multiplyScalar(p.bright * 1.25);
      treeGeo.col[i * 3] = tc.r; treeGeo.col[i * 3 + 1] = tc.g; treeGeo.col[i * 3 + 2] = tc.b;
    });
    treeGeo.geo.attributes.aColor.needsUpdate = true;
    // 随机环绕光迹颜色（按光点循环主题色）
    for (let oi = 0; oi < ORB_N; oi++) {
      const o = orbData[oi];
      tc.set(th.ribbon[o.ci % th.ribbon.length]).multiplyScalar(2.9);
      for (let k = 0; k < TRAIL_L; k++) {
        const i2 = oi * TRAIL_L + k;
        trailGeo.col[i2 * 3] = tc.r; trailGeo.col[i2 * 3 + 1] = tc.g; trailGeo.col[i2 * 3 + 2] = tc.b;
      }
    }
    trailGeo.g.attributes.aColor.needsUpdate = true;
    // 描线光管颜色
    const hcol = new THREE.Color(th.heart[0]);
    heartCoreMat.uniforms.uColor.value.copy(hcol).multiplyScalar(1.55);
    heartHaloMat.uniforms.uColor.value.copy(hcol).multiplyScalar(1.25);
    const hcol2 = new THREE.Color(th.heart[1]);
    heartHaloMat.uniforms.uColor.value.lerp(hcol2, 0.35);
    const scol = new THREE.Color(th.heart[0]);
    sineCoreMat.uniforms.uColor.value.copy(scol).multiplyScalar(1.5);
    sineHaloMat.uniforms.uColor.value.copy(scol).multiplyScalar(1.15);
    // 挂饰（PBR 材质）：paint 表记录每块材质该用的主题色键
    ornaments.forEach(o => {
      for (const p of o.paint) {
        if (p.hex === 'orn') p.m.color.copy(hdrColor(th.ornament[o.ci % th.ornament.length], p.mul));
        else if (p.hex === 'body') p.m.color.copy(hdrColor(th.body[o.ci % th.body.length], p.mul));
        else if (p.hex !== 'keep') p.m.color.copy(hdrColor(p.hex, p.mul));
        p.m.needsUpdate = true;
      }
    });
    // 顶贝壳
    topFlare.material.color.copy(hdrColor(th.star, 1.05));
    topShellMat.color.copy(hdrColor('#f0d8ba', 0.86)).lerp(hdrColor(th.warm, 0.9), 0.22);
    topShellMat.emissive.copy(hdrColor(th.warm, 0.09));
    topPearlMat.color.copy(hdrColor(th.star, 0.8)).lerp(hdrColor('#fff5e6', 0.9), 0.5);
    topPearlMat.emissive.copy(hdrColor(th.warm, 0.08));
    topCore.material.color.copy(hdrColor(th.warm, 1.3));
    // 文字
    const tcol = new THREE.Color(th.text).lerp(new THREE.Color('#fff4dc'), 0.35).multiplyScalar(3.4);
    for (let i = 0; i < TEXT_N; i++) {
      textGeo.col[i * 3] = tcol.r; textGeo.col[i * 3 + 1] = tcol.g; textGeo.col[i * 3 + 2] = tcol.b;
    }
    textGeo.geo.attributes.aColor.needsUpdate = true;
    headStar.material.color.setRGB(1.5, 1.65, 1.8);
  }

  function resize(uScale) {
    for (const m of mats) m.uniforms.uScale.value = uScale;
    // 宽高比变化时重算文字云尺寸并重新采样排版
    const prevW = TEXT_W, prevH = TEXT_H;
    fitText();
    if ((Math.abs(prevW - TEXT_W) > 0.01 || Math.abs(prevH - TEXT_H) > 0.01) && textData.length) buildText();
  }

  // ---------- 每帧更新 ----------
  function animate(t, now, dt, view, yaw, pitch) {
    const billYaw = yaw == null ? 0 : yaw;
    const billTilt = pitch == null ? 0.16 : 0.16 + (pitch - 0.14) * 0.5;
    const _bcosY = Math.cos(billYaw), _bsinY = Math.sin(billYaw);
    const _bcosT = Math.cos(billTilt), _bsinT = Math.sin(billTilt);
    for (const m of flowMats) m.uniforms.uTime.value = now;
    // 心形描边 1.5–4.0s
    const showHeart = t >= 1.5 && t < T_BURST + 0.35;
    heartPts.visible = showHeart;
    if (!showHeart) { heartCore.visible = false; heartHalo.visible = false; }
    // 描线光管（正弦）
    const sineFade = 1 - smooth((t - 1.35) / 0.55);
    const sineOn = t > 0.02 && t < 1.95 && sineFade > 0.004;
    sineCore.visible = sineHalo.visible = sineOn;
    if (sineOn) {
      const sp = clamp(t / 1.5, 0, 1);
      sineCoreMat.uniforms.uProgress.value = sp;
      sineHaloMat.uniforms.uProgress.value = sp;
      sineCoreMat.uniforms.uOpacity.value = sineFade * 0.95;
      sineHaloMat.uniforms.uOpacity.value = sineFade * 0.50;
    }
    let headPos = null;
    if (t < 1.5) {
      const su = clamp(t / 1.5, 0, 1);
      sineData.pts.visible = t > 0.02;
      const fade = 1 - smooth((t - 1.35) / 0.5);
      const uarr = sineData.uarr, al = sineData.al;
      for (let i = 0; i < NP_SINE; i++) {
        const u = uarr[i];
        al[i] = u <= su ? (0.45 + 0.5 * smooth((u - (su - 0.15)) / 0.15)) * fade : 0;
      }
      sineData.pts.geometry.attributes.aAlpha.needsUpdate = true;
      const p = sineXY(su);
      headPos = [p[0], p[1], 0];
    } else {
      if (sineData.pts.visible) {
        const fade = 1 - smooth((t - 1.5) / 0.45);
        if (fade <= 0.005) sineData.pts.visible = false;
        else {
          const al = sineData.al;
          for (let i = 0; i < NP_SINE; i++) al[i] *= 1;
          sineData.pts.material.uniforms.uGlobalAlpha.value = fade;
        }
      }
    }
    if (showHeart) {
      const prog = clamp((t - 1.5) / 2.5, 0, 1);
      const fade = t > T_BURST ? 1 - smooth((t - T_BURST) / 0.3) : 1;
      const hPulse = t >= 4.0 ? 1 + 0.10 * Math.sin(now * 8) : 1;
      heartCore.visible = heartHalo.visible = fade > 0.004;
      if (fade > 0.004) {
        heartCoreMat.uniforms.uProgress.value = prog;
        heartHaloMat.uniforms.uProgress.value = prog;
        heartCoreMat.uniforms.uOpacity.value = fade * hPulse * 0.95;
        heartHaloMat.uniforms.uOpacity.value = fade * hPulse * 0.55;
      }
      const al = heartData.al;
      const pulse = t >= 4.0 ? 1 + 0.08 * Math.sin(now * 8) : 1;
      for (let i = 0; i < NP_HEART; i++) {
        const h = heartData[i];
        const frac = h.a / TAU;
        if (frac <= prog + 0.0001) {
          const near = prog - frac < 0.05 ? 1 : 0;
          al[i] = (0.72 + 0.28 * near) * fade * pulse;
        } else al[i] = 0;
      }
      heartGeo.attributes.aAlpha.needsUpdate = true;
      if (t >= 1.5 && t < 4.05) {
        const hp = heartXY(prog * TAU);
        headPos = [hp[0], hp[1], 0];
      }
    }

    // 头部亮星
    headPos = null;
    if (t >= 0 && t < 1.5) {
      const p = sineXY(clamp(t / 1.5, 0, 1));
      headPos = [p[0], p[1], 0];
    } else if (t >= 1.5 && t < 4.0) {
      const p = heartXY(clamp((t - 1.5) / 2.5, 0, 1) * TAU);
      headPos = [p[0], p[1], 0];
    }
    if (headPos) {
      const ha = t < 4.0 ? 1 : 1 - smooth((t - 4.0) / 0.45);
      const pulse = 1 + 0.12 * Math.sin(now * 9);
      headStar.visible = ha > 0.01;
      headStar.position.set(headPos[0], headPos[1], headPos[2] + 0.5);
      headStar.scale.setScalar(3.2 * pulse * (0.6 + 0.4 * ha));
      headStar.material.opacity = ha;
      headStar.material.rotation = now * 0.35;
    } else headStar.visible = false;

    // 树粒子：爆散 + 聚合 + 稳定
    const showTree = t >= T_BURST;
    treePts.visible = showTree;
    if (showTree) {
      const pos = treeGeo.pos, al = treeGeo.al;
      const bt = t - T_BURST;
      for (let i = 0; i < NTREE; i++) {
        const p = treeData[i];
        let x, y, z, a;
        if (t < T_GATHER_END) {
          const drag = 1 - Math.exp(-bt * 1.9);
          const bx = p.hsx + p.vx * drag * 1.55;
          const by = p.hsy + p.vy * drag * 1.55 - bt * bt * 0.12;
          const bz = p.hsz + p.vz * drag * 1.55;
          const k = easeInOut(smooth((t - T_GATHER0 - p.delay) / 1.9));
          const ang = k * 2.4 + p.sw;
          const rx = bx * Math.cos(ang) - bz * Math.sin(ang);
          const rz = bx * Math.sin(ang) + bz * Math.cos(ang);
          x = lerp(rx, p.tx, k);
          y = lerp(by, p.ty, k) + Math.sin(k * Math.PI) * p.arc;
          z = lerp(rz, p.tz, k);
          const tw = 0.6 + 0.4 * Math.sin(t * p.tw + p.ph);
          a = p.alpha * (0.4 + 0.6 * tw) * (0.45 + 0.55 * k) * Math.min(1, bt * 6 + 0.3);
        } else {
          x = p.tx + Math.sin(now * 0.7 + p.ph) * 0.05;
          y = p.ty + Math.sin(now * 0.9 + p.ph * 1.7) * 0.05;
          z = p.tz + Math.cos(now * 0.8 + p.ph) * 0.05;
          const tw = 0.62 + 0.38 * Math.sin(t * p.tw + p.ph);
          a = p.alpha * (0.36 + 0.44 * tw);
        }
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
        al[i] = a;
      }
      treeGeo.geo.attributes.position.needsUpdate = true;
      treeGeo.geo.attributes.aAlpha.needsUpdate = true;
    }

    // 随机环绕光迹：8.0s 起逐个出现，光点绕树游走、身后拖出渐隐光迹
    const trailOn = t >= 8.0;
    trailGeo.pts.visible = trailOn;
    if (trailOn) {
      const tp = trailGeo.pos, ta = trailGeo.al;
      const nowT = now;
      for (let oi = 0; oi < ORB_N; oi++) {
        const o = orbData[oi];
        const kOn = smooth((t - 8.0 - o.delay) / 1.1);
        const base = oi * TRAIL_L;
        if (kOn <= 0.001) {
          for (let k = 0; k < TRAIL_L; k++) ta[base + k] = 0;
          continue;
        }
        for (let k = 0; k < TRAIL_L; k++) {
          const f = k / (TRAIL_L - 1);
          orbitPoint(o, nowT - k * TRAIL_TAU, _orbTmp);
          tp[(base + k) * 3] = _orbTmp.x;
          tp[(base + k) * 3 + 1] = _orbTmp.y + Math.sin(nowT * 2.1 + oi * 1.7) * 0.06;
          tp[(base + k) * 3 + 2] = _orbTmp.z;
          // 头部最亮，尾部按 f 指数衰减；整条光迹轻微呼吸
          const fade = Math.pow(1 - f, 1.35);
          const pulse = 0.84 + 0.16 * Math.sin(nowT * 3.1 + oi * 2.3 - f * 6.0);
          ta[base + k] = kOn * (k === 0 ? 1.0 : fade) * pulse;
        }
      }
      trailGeo.g.attributes.position.needsUpdate = true;
      trailGeo.g.attributes.aAlpha.needsUpdate = true;
    }

    // 挂饰
    const ornOn = t >= 8.7;
    for (let i = 0; i < ornaments.length; i++) {
      const o = ornaments[i];
      if (!ornOn) { o.hold.visible = false; continue; }
      const k = smooth((t - 8.7 - i * 0.012) / 0.6);
      if (k <= 0.001) { o.hold.visible = false; continue; }
      o.hold.visible = true;
      const kk = easeOutBack(k);
      const glowPulse = 1 + 0.05 * Math.sin(now * 1.9 + o.ph * 2.0);
      o.hold.scale.setScalar(o.baseS * 0.84 * kk * glowPulse);
      o.hold.position.y = o.y0 + Math.sin(now * o.yr + o.ph) * 0.10;
      // 挂饰轻轻自转 + 摆动
      if (o.spin) {
        o.spin.rotation.y += dt * 0.35;
      }
      o.hold.rotation.z = Math.sin(now * 0.7 + o.ph) * 0.08;
      o.hold.rotation.x = Math.cos(now * 0.55 + o.ph * 1.3) * 0.05;
      for (const m of o.mats) m.opacity = k;
    }

    // 树顶贝壳
    const starOn = t >= 9.4;
    topGroup.visible = starOn;
    if (starOn) {
      const k = easeOutBack(smooth((t - 9.4) / 0.8));
      const pulse = 0.86 + 0.14 * Math.sin(now * 2.4);
      topFlare.scale.setScalar((2.0 + 0.22 * Math.sin(now * 1.7)) * k);
      topFlare.material.rotation = now * 0.1;
      topFlare.material.opacity = 0.07 * pulse * k;
      topShell.scale.setScalar(2.35 * k);
      topShell.rotation.y = billYaw + Math.sin(now * 0.55) * 0.20;
      topShell.rotation.z = Math.sin(now * 0.45) * 0.045;
      topShellMat.opacity = k;
      topEarL.scale.set(1.5 * k, 0.85 * k, 0.5 * k);
      topEarR.scale.set(1.5 * k, 0.85 * k, 0.5 * k);
      topEarL.position.set(-0.33 * k, -0.44 * k, 0.02 * k);
      topEarR.position.set(0.33 * k, -0.44 * k, 0.02 * k);
      topPearl.scale.setScalar(k);
      topPearl.position.set(0, -0.86 * k, 0.30 * k);
      topPearlMat.opacity = k;
      topCore.scale.setScalar(0.78 * pulse * k);
      topCore.material.opacity = 0.10 * k;
    }

    // 粒子云字
    // 远景：放大成天空巨幅星座字；近景：回到树顶花体
    const textOn = t >= 8.9 && textData.length > 0;
    textGeo.pts.visible = textOn && textGeo.geo.drawRange.count > 0;
    if (textOn) {
      const pos = textGeo.pos, al = textGeo.al;
      const nearF = smooth(view);
      const w = lerp(TEXT_W * 2.2, TEXT_W, nearF);
      const h = lerp(TEXT_H * 2.2, TEXT_H, nearF);
      const cy = TEXT_CY + (1 - nearF) * 9;
      const zOff = (1 - nearF) * -22;
      const swayK = 0.7 + 0.6 * (1 - nearF);
      const n = textData.length;
      for (let i = 0; i < n; i++) {
        const p = textData[i];
        const k = smooth((t - 8.95 - p.delay) / 1.25);
        const lx = lerp(p.sx, p.u * w, k) + Math.sin(now * 1.3 + i) * 0.07 * k * swayK;
        const ly = lerp(p.sy, cy + p.v * h, k) + Math.cos(now * 1.1 + i * 1.3) * 0.07 * k * swayK;
        const lz = lerp(p.sz, zOff + p.tz, k);
        // 文字云始终转向镜头（绕 Y 轴跟随镜头方位，再绕 X 轴前倾一点，避免透视压扁）
        const yc = ly - cy;
        const yt = yc * _bcosT - lz * _bsinT;
        const zt = yc * _bsinT + lz * _bcosT;
        const x2 = lx * _bcosY + zt * _bsinY;
        const z2 = -lx * _bsinY + zt * _bcosY;
        pos[i * 3] = x2; pos[i * 3 + 1] = cy + yt; pos[i * 3 + 2] = z2;
        al[i] = (0.92 + 0.08 * Math.sin(now * 2.2 + i * 0.7)) * (0.3 + 0.7 * k);
      }
      textGeo.geo.attributes.position.needsUpdate = true;
      textGeo.geo.attributes.aAlpha.needsUpdate = true;
    }

    // 烟花：物理推进
    if (fw.length) {
      for (let i = fw.length - 1; i >= 0; i--) {
        const p = fw[i];
        p.life += dt;
        if (p.life >= p.max) { fw[i] = fw[fw.length - 1]; fw.pop(); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.vy -= 1.9 * dt;
        const drag = Math.exp(-1.25 * dt);
        p.vx *= drag; p.vy *= drag; p.vz *= drag;
      }
    }
    // 烟花：定时绽放
    if (t > 8.4 && t > nextFw) {
      const e = view;
      // 爆点偏两侧，避免被顶部粒子云字挡住；近景也保持在画面上空区域
      const side = Math.random() < 0.5 ? -1 : 1;
      const bx = side * rnd(lerp(14, 15, e), lerp(34, 40, e));
      const by = rnd(lerp(38, 24, e), lerp(56, 40, e));
      const bz = rnd(-34, -8);
      const n = 84 + ((Math.random() * 56) | 0);
      const hex = themeState.theme.fire[(Math.random() * themeState.theme.fire.length) | 0];
      const base = hdrColor(hex, rnd(2.2, 3.0));
      const sp = rnd(11.0, 19.0);
      // 中心亮核（白金色，少量大粒）
      const coreN = Math.round(n * 0.16);
      for (let i = 0; i < n + coreN; i++) {
        const u = Math.random() * 2 - 1, a = Math.random() * TAU, s2 = Math.sqrt(1 - u * u);
        const isCore = i >= n;
        const v = sp * (isCore ? (0.10 + 0.25 * Math.random()) : (0.45 + 0.55 * Math.random()));
        fw.push({
          x: bx, y: by, z: bz,
          vx: s2 * Math.cos(a) * v, vy: u * v, vz: s2 * Math.sin(a) * v,
          life: 0, max: rnd(1.35, 2.4),
          r: isCore ? 4.0 : base.r, g: isCore ? 3.3 : base.g, b: isCore ? 2.3 : base.b,
          size: isCore ? rnd(3.4, 6.0) : rnd(1.5, 3.2)
        });
      }
      nextFw = t + rnd(0.46, 0.92) + (e > 0.5 ? 0.2 : 0);
    }
    // 回写粒子池（覆盖写前 nfw 个，其余 alpha 清零）
    const nfw = Math.min(fw.length, FW_MAX);
    const fpos = fwGeo.pos, fsz = fwGeo.size, fcol = fwGeo.col, fal = fwGeo.al;
    for (let i = 0; i < nfw; i++) {
      const p = fw[i];
      fpos[i * 3] = p.x; fpos[i * 3 + 1] = p.y; fpos[i * 3 + 2] = p.z;
      fcol[i * 3] = p.r; fcol[i * 3 + 1] = p.g; fcol[i * 3 + 2] = p.b;
      fsz[i] = p.size;
      const al = Math.pow(1 - p.life / p.max, 1.4);
      const flick = p.life < p.max * 0.3 ? 0.7 + 0.3 * Math.sin(now * 38 + p.life * 30) : 1;
      fal[i] = al * flick;
    }
    for (let i = nfw; i < prevFwCount; i++) fal[i] = 0;
    if (nfw !== prevFwCount || nfw > 0) {
      fwGeo.geo.setDrawRange(0, Math.max(nfw, prevFwCount));
      fwGeo.geo.attributes.position.needsUpdate = true;
      fwGeo.geo.attributes.aSize.needsUpdate = true;
      fwGeo.geo.attributes.aColor.needsUpdate = true;
      fwGeo.geo.attributes.aAlpha.needsUpdate = true;
    }
    prevFwCount = nfw;

    // 材质时间
    for (const m of mats) m.uniforms.uTime.value = now;
  }
  let prevFwCount = 0;

  function reset() {
    fw.length = 0; nextFw = 8.4;
    // 清空上一轮烟花像素
    fwGeo.al.fill(0); fwGeo.geo.setDrawRange(0, prevFwCount); fwGeo.geo.attributes.aAlpha.needsUpdate = true; prevFwCount = 0;
    sineData.pts.material.uniforms.uGlobalAlpha.value = 1;
    for (let i = 0; i < NP_SINE; i++) sineData.al[i] = 0;
    sineData.pts.geometry.attributes.aAlpha.needsUpdate = true;
  }

  return { applyTheme, resize, animate, reset, buildText, TREE_H };
}
