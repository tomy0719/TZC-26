import * as THREE from '../vendor/three.module.js';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const smooth = (t) => { t = t < 0 ? 0 : (t > 1 ? 1 : t); return t * t * (3 - 2 * t); };

// ---------- 通用圆形柔光粒子材质（线性 HDR，交给 Bloom + OutputPass） ----------
export function makeParticleMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uScale: { value: 800 },
      uTime: { value: 0 },
      uGlobalAlpha: { value: 1 }
    },
    vertexShader: `
      attribute float aSize;
      attribute vec3 aColor;
      attribute float aAlpha;
      attribute float aPhase;
      uniform float uScale;
      uniform float uTime;
      uniform float uGlobalAlpha;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = max(0.1, -mv.z);
        gl_PointSize = clamp(aSize * uScale / d, 1.0, 42.0);
        vColor = aColor;
        vAlpha = aAlpha * uGlobalAlpha * (0.74 + 0.26 * sin(uTime * 1.8 + aPhase));
      }`,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p);
        if (d > 0.5 || vAlpha <= 0.002) discard;
        float core = smoothstep(0.42, 0.03, d);
        float hot = smoothstep(0.10, 0.0, d);
        vec3 col = vColor * (0.30 + 0.82 * core) + vec3(1.0) * hot * 0.12;
        gl_FragColor = vec4(col, core * vAlpha);
      }`,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending
  });
}

// ---------- 星芒 / 耀斑贴图 ----------
export function makeFlareTexture() {
  const S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.translate(S / 2, S / 2);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.10, 'rgba(255,255,255,0.9)');
  gr.addColorStop(0.30, 'rgba(190,230,255,0.30)');
  gr.addColorStop(1, 'rgba(140,200,255,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, S / 2, 0, TAU); g.fill();
  g.globalCompositeOperation = 'lighter';
  function spike(len, thick, alpha, rot) {
    g.save(); g.rotate(rot);
    const lg = g.createLinearGradient(-len, 0, len, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, 'rgba(255,255,255,' + alpha + ')');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg;
    g.beginPath();
    g.moveTo(-len, 0); g.lineTo(0, -thick); g.lineTo(len, 0); g.lineTo(0, thick); g.closePath(); g.fill();
    g.restore();
  }
  spike(S * 0.49, S * 0.034, 0.95, 0);
  spike(S * 0.49, S * 0.034, 0.95, Math.PI / 2);
  spike(S * 0.30, S * 0.030, 0.62, Math.PI / 4);
  spike(S * 0.30, S * 0.030, 0.62, -Math.PI / 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- 远景贴图：月亮 / 柔光晕 / 流星拖尾 ----------
function makeMoonTexture() {
  const S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.translate(S / 2, S / 2);
  const R = S * 0.40;
  const gr = g.createRadialGradient(-R * 0.25, -R * 0.28, R * 0.05, 0, 0, R);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.55, 'rgba(232,242,255,0.97)');
  gr.addColorStop(0.86, 'rgba(190,216,248,0.88)');
  gr.addColorStop(1, 'rgba(150,186,228,0)');
  g.fillStyle = gr;
  g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
  g.save();
  g.beginPath(); g.arc(0, 0, R * 0.96, 0, TAU); g.clip();
  g.fillStyle = 'rgba(140,170,205,0.30)';
  const basins = [[-0.30, -0.24, 0.20], [0.16, -0.34, 0.14], [0.30, 0.10, 0.22], [-0.10, 0.34, 0.16], [-0.38, 0.18, 0.12], [0.02, 0.02, 0.26]];
  for (const b of basins) {
    g.beginPath(); g.ellipse(b[0] * R, b[1] * R, b[2] * R, b[2] * R * 0.82, b[0] * 3, 0, TAU); g.fill();
  }
  g.strokeStyle = 'rgba(255,255,255,0.34)'; g.lineWidth = 2;
  for (const cr of [[-0.34, -0.06, 0.07], [0.22, 0.30, 0.06], [-0.12, -0.42, 0.05], [0.42, -0.18, 0.045]]) {
    g.beginPath(); g.arc(cr[0] * R, cr[1] * R, cr[2] * R, 0, TAU); g.stroke();
  }
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function makeGlowTexture() {
  const S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.translate(S / 2, S / 2);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,0.85)');
  gr.addColorStop(0.16, 'rgba(230,244,255,0.42)');
  gr.addColorStop(0.42, 'rgba(180,220,255,0.14)');
  gr.addColorStop(1, 'rgba(140,200,255,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, S / 2, 0, TAU); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function makeStreakTexture() {
  const W = 256, H = 32;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, W, 0);
  gr.addColorStop(0, 'rgba(180,220,255,0)');
  gr.addColorStop(0.55, 'rgba(190,228,255,0.35)');
  gr.addColorStop(0.86, 'rgba(235,248,255,0.95)');
  gr.addColorStop(0.96, 'rgba(255,255,255,1)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(0, H / 2);
  g.quadraticCurveTo(W * 0.8, H * 0.30, W, H * 0.5);
  g.quadraticCurveTo(W * 0.8, H * 0.70, 0, H / 2);
  g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- 环境落雪：带纹理的晶体粒子材质（可旋转） ----------
export function makeSnowTexture() {
  const S = 160;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.translate(S / 2, S / 2);
  // 柔光底
  const halo = g.createRadialGradient(0, 0, 0, 0, 0, S / 2);
  halo.addColorStop(0, 'rgba(255,255,255,0.14)');
  halo.addColorStop(0.42, 'rgba(220,240,255,0.05)');
  halo.addColorStop(1, 'rgba(220,240,255,0)');
  g.fillStyle = halo; g.beginPath(); g.arc(0, 0, S / 2, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.98)';
  g.fillStyle = 'rgba(255,255,255,0.98)';
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.shadowColor = 'rgba(190,235,255,0.9)'; g.shadowBlur = 5;
  const R = S * 0.40;
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    const ux = Math.cos(a), uy = Math.sin(a);
    g.lineWidth = S * 0.030;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(ux * R, uy * R); g.stroke();
    for (const [d, L] of [[R * 0.42, R * 0.30], [R * 0.70, R * 0.20]]) {
      const bx = ux * d, by = uy * d;
      for (const s of [1, -1]) {
        const a2 = a + s * 0.92;
        g.lineWidth = S * 0.022;
        g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + Math.cos(a2) * L, by + Math.sin(a2) * L); g.stroke();
      }
    }
    // 枝端小棱晶
    const tx2 = ux * R, ty2 = uy * R;
    g.beginPath();
    g.moveTo(tx2 + ux * S * 0.038, ty2 + uy * S * 0.038);
    g.lineTo(tx2 - uy * S * 0.024, ty2 + ux * S * 0.024);
    g.lineTo(tx2 - ux * S * 0.022, ty2 - uy * S * 0.022);
    g.lineTo(tx2 + uy * S * 0.024, ty2 - ux * S * 0.024);
    g.closePath(); g.fill();
  }
  g.shadowBlur = 0;
  g.lineWidth = S * 0.026;
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + Math.PI / 6;
    const x = Math.cos(a) * S * 0.085, y = Math.sin(a) * S * 0.085;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath(); g.stroke();
  g.beginPath(); g.arc(0, 0, S * 0.030, 0, TAU); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// 虚焦光斑贴图（近景落雪）
export function makeBokehTexture() {
  const S = 96;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(255,255,255,0.55)');
  gr.addColorStop(0.55, 'rgba(230,244,255,0.32)');
  gr.addColorStop(0.82, 'rgba(220,240,255,0.14)');
  gr.addColorStop(1, 'rgba(220,240,255,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, TAU); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeSnowParticleMaterial(tex) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uScale: { value: 800 }, uTime: { value: 0 }, uGlobalAlpha: { value: 1 },
      uMap: { value: tex }, uMapAlpha: { value: 1 }
    },
    vertexShader: `
      attribute float aSize;
      attribute vec3 aColor;
      attribute float aAlpha;
      attribute float aPhase;
      attribute float aSpin;
      uniform float uScale;
      uniform float uTime;
      uniform float uGlobalAlpha;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vRot;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float d = max(0.1, -mv.z);
        gl_PointSize = clamp(aSize * uScale / d, 1.0, 74.0);
        vColor = aColor;
        vAlpha = aAlpha * uGlobalAlpha;
        vRot = aPhase + uTime * aSpin;
      }`,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform float uMapAlpha;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vRot;
      void main() {
        vec2 p = gl_PointCoord - 0.5;
        float c = cos(vRot), s = sin(vRot);
        vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
        vec4 tx = texture2D(uMap, rp + 0.5);
        float a = tx.a * vAlpha * uMapAlpha;
        if (a <= 0.003) discard;
        gl_FragColor = vec4(vColor * tx.rgb, a);
      }`,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending
  });
}

export function makeFlakeTexture() {
  const S = 192;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.translate(S / 2, S / 2);
  const R = 82;
  g.strokeStyle = 'rgba(255,255,255,0.96)';
  g.fillStyle = 'rgba(255,255,255,0.96)';
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.shadowColor = 'rgba(180,232,255,0.85)'; g.shadowBlur = 7;
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    const ux = Math.cos(a), uy = Math.sin(a);
    // 主枝
    g.lineWidth = 4.4;
    g.beginPath(); g.moveTo(ux * 13, uy * 13); g.lineTo(ux * R, uy * R); g.stroke();
    // 侧枝：三层递减，末端再分小叉
    for (const [d, L] of [[R * 0.30, R * 0.26], [R * 0.52, R * 0.21], [R * 0.72, R * 0.15]]) {
      const bx = ux * d, by = uy * d;
      for (const s of [1, -1]) {
        const ang2 = a + s * 1.02;
        const ex = bx + Math.cos(ang2) * L, ey = by + Math.sin(ang2) * L;
        g.lineWidth = 3.0;
        g.beginPath(); g.moveTo(bx, by); g.lineTo(ex, ey); g.stroke();
        const mx2 = bx + Math.cos(ang2) * L * 0.58, my2 = by + Math.sin(ang2) * L * 0.58;
        const ang3 = ang2 + s * 0.58;
        g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(mx2, my2); g.lineTo(mx2 + Math.cos(ang3) * L * 0.42, my2 + Math.sin(ang3) * L * 0.42); g.stroke();
      }
    }
    // 臂尖小菱晶
    const tx2 = ux * R, ty2 = uy * R;
    g.beginPath();
    g.moveTo(tx2 + ux * 7, ty2 + uy * 7);
    g.lineTo(tx2 - uy * 4.5, ty2 + ux * 4.5);
    g.lineTo(tx2 - ux * 5, ty2 - uy * 5);
    g.lineTo(tx2 + uy * 4.5, ty2 - ux * 4.5);
    g.closePath(); g.fill();
  }
  g.shadowBlur = 0;
  // 中心六边形与圆心
  g.lineWidth = 3.2;
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    const x = Math.cos(a) * 15, y = Math.sin(a) * 15;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath(); g.stroke();
  g.beginPath(); g.arc(0, 0, 5.2, 0, TAU); g.fill();
  // 柔光光晕
  const gr0 = g.createRadialGradient(0, 0, 0, 0, 0, S / 2);
  gr0.addColorStop(0, 'rgba(255,255,255,0.16)');
  gr0.addColorStop(0.5, 'rgba(190,235,255,0.05)');
  gr0.addColorStop(1, 'rgba(190,235,255,0)');
  g.fillStyle = gr0; g.beginPath(); g.arc(0, 0, S / 2, 0, TAU); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export function makeStarTexture() {
  const S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.translate(S / 2, S / 2);
  const V = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const r = (i % 2 === 0 ? 104 : 43);
    V.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  // 柔光底
  const halo = g.createRadialGradient(0, 0, 0, 0, 0, S / 2);
  halo.addColorStop(0, 'rgba(255,255,255,0.42)');
  halo.addColorStop(0.45, 'rgba(255,240,200,0.10)');
  halo.addColorStop(1, 'rgba(255,240,200,0)');
  g.fillStyle = halo; g.beginPath(); g.arc(0, 0, S / 2, 0, TAU); g.fill();
  // 五角星主体：每个三角面分别填充明暗
  const cx = 0, cy = 0;
  for (let i = 0; i < 10; i++) {
    const a = V[i], b = V[(i + 1) % 10], inner = (i + 1) % 2 === 0 ? V[(i + 1) % 10] : V[i];
    const p1 = V[i], p2 = V[(i + 1) % 10];
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(p1[0], p1[1]); g.lineTo(p2[0], p2[1]); g.closePath();
    // 以朝上角度定亮度，形成金属折面
    const mid = Math.atan2((p1[1] + p2[1]) / 2, (p1[0] + p2[0]) / 2);
    const lum = 0.78 + 0.22 * Math.cos(mid + Math.PI * 0.25);
    const gg = g.createLinearGradient(0, 0, Math.cos(mid) * 104, Math.sin(mid) * 104);
    gg.addColorStop(0, 'rgba(255,255,255,' + (0.62 + 0.38 * lum).toFixed(3) + ')');
    gg.addColorStop(1, 'rgba(255,255,255,' + (0.55 + 0.45 * lum).toFixed(3) + ')');
    g.fillStyle = gg; g.fill();
  }
  // 边线高光
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 3;
  g.beginPath();
  for (let i = 0; i < 10; i++) { if (i === 0) g.moveTo(V[i][0], V[i][1]); else g.lineTo(V[i][0], V[i][1]); }
  g.closePath(); g.stroke();
  // 中心亮核
  const core = g.createRadialGradient(0, 0, 0, 0, 0, 44);
  core.addColorStop(0, 'rgba(255,255,255,0.95)');
  core.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  core.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = core; g.beginPath(); g.arc(0, 0, 44, 0, TAU); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// 玻璃彩球：灰度贴图（由 SpriteMaterial.color 着色）
export function makeBaubleTexture() {
  const S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.translate(S / 2, S / 2);
  const R = 94;
  // 球体明暗：左上高光、右下暗部
  const body = g.createRadialGradient(-R * 0.34, -R * 0.36, R * 0.06, 0, 0, R * 1.02);
  body.addColorStop(0, 'rgba(255,255,255,0.98)');
  body.addColorStop(0.16, 'rgba(238,244,252,0.96)');
  body.addColorStop(0.42, 'rgba(178,194,214,0.94)');
  body.addColorStop(0.68, 'rgba(112,130,152,0.92)');
  body.addColorStop(0.88, 'rgba(70,86,104,0.90)');
  body.addColorStop(1, 'rgba(56,72,92,0.88)');
  g.fillStyle = body; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
  // 底部反射弧光
  g.save(); g.beginPath(); g.arc(0, 0, R, 0, TAU); g.clip();
  const inv = g.createRadialGradient(R * 0.3, R * 0.52, 2, R * 0.3, R * 0.52, R * 0.9);
  inv.addColorStop(0, 'rgba(255,255,255,0.42)');
  inv.addColorStop(0.55, 'rgba(255,255,255,0.08)');
  inv.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = inv; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
  // 镜面高光（右上长条）
  g.save(); g.translate(-R * 0.36, -R * 0.40); g.rotate(-0.72);
  const spec = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.48);
  spec.addColorStop(0, 'rgba(255,255,255,1)');
  spec.addColorStop(0.45, 'rgba(255,255,255,0.55)');
  spec.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = spec; g.beginPath(); g.ellipse(0, 0, R * 0.42, R * 0.20, 0, 0, TAU); g.fill();
  g.restore();
  // 边缘暗环（增强立体）
  const rim = g.createRadialGradient(0, 0, R * 0.78, 0, 0, R * 1.0);
  rim.addColorStop(0, 'rgba(0,0,0,0)');
  rim.addColorStop(1, 'rgba(0,0,0,0.42)');
  g.fillStyle = rim; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
  // 亮边（外轮廓反光）
  g.strokeStyle = 'rgba(255,255,255,0.50)'; g.lineWidth = 2.4;
  g.beginPath(); g.arc(0, 0, R - 1.2, 0, TAU); g.stroke();
  g.restore();
  // 金属帽与挂环
  g.fillStyle = 'rgba(236,232,220,0.98)';
  g.beginPath(); g.roundRect(-16, -R - 26, 32, 30, 5); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.beginPath(); g.roundRect(-11, -R - 22, 10, 22, 3); g.fill();
  g.strokeStyle = 'rgba(236,232,220,0.95)'; g.lineWidth = 4;
  g.beginPath(); g.arc(0, -R - 34, 9, Math.PI, 0); g.stroke();
  // 细链
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, -R - 44); g.lineTo(0, -R - 62); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// 小棱晶 / 冰锥挂饰
export function makeGemTexture() {
  const S = 192;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.translate(S / 2, S / 2);
  const halo = g.createRadialGradient(0, 0, 0, 0, 0, S / 2);
  halo.addColorStop(0, 'rgba(255,255,255,0.30)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = halo; g.beginPath(); g.arc(0, 0, S / 2, 0, TAU); g.fill();
  // 菱形切面宝石
  const W = 44, H = 68;
  g.lineJoin = 'round';
  // 四个切面明暗不同
  const faces = [
    [[0, -H], [W, -H * 0.28], [0, 0]],
    [[0, -H], [-W, -H * 0.28], [0, 0]],
    [[W, -H * 0.28], [0, H], [0, 0]],
    [[-W, -H * 0.28], [0, H], [0, 0]]
  ];
  const lum = [1.0, 0.78, 0.62, 0.44];
  faces.forEach((f, i) => {
    g.beginPath(); g.moveTo(f[0][0], f[0][1]); g.lineTo(f[1][0], f[1][1]); g.lineTo(f[2][0], f[2][1]); g.closePath();
    const gr = g.createLinearGradient(0, -H, 0, H);
    gr.addColorStop(0, 'rgba(255,255,255,' + lum[i] + ')');
    gr.addColorStop(1, 'rgba(210,230,255,' + (lum[i] * 0.72).toFixed(3) + ')');
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 2; g.stroke();
  });
  // 顶部小帽与挂环
  g.fillStyle = 'rgba(240,236,226,0.96)';
  g.beginPath(); g.roundRect(-10, -H - 14, 20, 16, 4); g.fill();
  g.strokeStyle = 'rgba(240,236,226,0.95)'; g.lineWidth = 3.6;
  g.beginPath(); g.arc(0, -H - 18, 7, Math.PI, 0); g.stroke();
  // 高光
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.beginPath(); g.ellipse(-14, -H * 0.42, 5, 15, 0.35, 0, TAU); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// ---------- 极光帷幕 Shader ----------
// 拐杖糖：红白理发店斜纹（Tube 的 u 沿长度、v 绕圆周）
export function makeCandyTexture() {
  const W = 256, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#fff8f0'; g.fillRect(0, 0, W, H);
  const P = 64, band = 32, shift = 3 * P;
  g.fillStyle = '#e2323f';
  for (let x0 = -shift - P; x0 < W + shift; x0 += P) {
    g.beginPath();
    g.moveTo(x0, 0); g.lineTo(x0 + band, 0);
    g.lineTo(x0 + band + shift, H); g.lineTo(x0 + shift, H);
    g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// 彩球条纹贴图（灰度，材质 color 着色）：经线细条 + 两道亮纬环 + 雪点
export function makeBaublePatternTexture() {
  const W = 512, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  const bands = [[0.00, 0.06], [0.16, 0.045], [0.30, 0.030], [0.42, 0.045], [0.56, 0.030], [0.68, 0.045], [0.82, 0.035], [0.93, 0.030]];
  for (const [u, w] of bands) {
    const x = u * W, ww = w * W;
    const gr = g.createLinearGradient(x, 0, x + ww, 0);
    gr.addColorStop(0, 'rgba(70,86,110,0)');
    gr.addColorStop(0.5, 'rgba(70,86,110,0.42)');
    gr.addColorStop(1, 'rgba(70,86,110,0)');
    g.fillStyle = gr; g.fillRect(x, 0, ww, H);
  }
  for (const v of [0.30, 0.70]) {
    const y = v * H;
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.fillRect(0, y - 5, W, 10);
    g.fillStyle = 'rgba(60,76,100,0.30)';
    g.fillRect(0, y - 8, W, 2);
    g.fillRect(0, y + 6, W, 2);
  }
  g.fillStyle = 'rgba(255,255,255,0.85)';
  let seed = 7;
  const rndS = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 70; i++) {
    const x = rndS() * W, y = rndS() * H, r = 1 + rndS() * 2.2;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// ---------- 极光帷幕 Shader ----------
function makeAuroraMaterial(def) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, fog: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 }, uSeed: { value: def.seed },
      uColor: { value: new THREE.Color('#5cf0be') },
      uOpacity: { value: def.op }
    },
    vertexShader: `
      uniform float uTime;
      uniform float uSeed;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        vUv = uv;
        vec3 p = position;
        float x = p.x;
        p.y += sin(x * 0.015 + uTime * 0.22 + uSeed) * 5.0 + sin(x * 0.045 - uTime * 0.16 + uSeed * 2.0) * 1.6;
        p.z += sin(x * 0.03 + uTime * 0.18 + uSeed * 1.3) * 8.0;
        vWave = 0.5 + 0.5 * sin(x * 0.017 + uTime * 0.3 + uSeed * 2.3);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform float uSeed;
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        float up = clamp(vUv.y, 0.0, 1.0);
        float x = vUv.x;
        float r1 = 0.5 + 0.5 * sin(x * 58.0 + sin(x * 13.0 + uTime * 0.22 + uSeed) * 3.4 + uSeed * 9.0);
        float r2 = 0.5 + 0.5 * sin(x * 137.0 - uTime * 0.3 + uSeed * 4.0);
        float rays = pow(r1, 2.2) * 0.82 + r2 * r2 * 0.18;
        float body = pow(1.0 - up, 2.4) * smoothstep(0.0, 0.18, up + 0.06);
        float edge = smoothstep(0.0, 0.2, x) * smoothstep(1.0, 0.8, x);
        float a = body * rays * edge * 0.52 * uOpacity * (0.42 + 0.58 * vWave);
        gl_FragColor = vec4(uColor * 1.05, a);
      }`
  });
}

function makeFirGeometry() {
  const tiers = [[0.5, 0.5, 0.0], [0.37, 0.44, 0.28], [0.24, 0.44, 0.56]];
  const pos = [];
  for (const t of tiers) {
    const g = new THREE.ConeGeometry(t[0], t[1], 6, 1).toNonIndexed();
    g.translate(0, t[2] + t[1] / 2, 0);
    const a = g.attributes.position.array;
    for (let i = 0; i < a.length; i++) pos.push(a[i]);
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

// ---------- 场景环境：天空 / 星空 / 极光 / 远山针叶林 / 雪地 / 落雪 ----------
export function createEnvironment(scene) {
  const mats = [];   // 需要 uScale / uTime 的粒子材质
  const te = {};     // 待主题着色的对象

  // 天空穹顶
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uDeep: { value: new THREE.Color('#02070f') },
      uMid: { value: new THREE.Color('#04121f') },
      uHorizon: { value: new THREE.Color('#0e2c42') },
      uAccent: { value: new THREE.Color('#2f8fb4') }
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uDeep; uniform vec3 uMid; uniform vec3 uHorizon; uniform vec3 uAccent;
      varying vec3 vDir;
      void main() {
        float h = normalize(vDir).y;
        vec3 col = mix(uHorizon, uMid, smoothstep(-0.03, 0.16, h));
        col = mix(col, uDeep, smoothstep(0.10, 0.55, h));
        float band = exp(-abs(h - 0.015) * 20.0);
        col += uAccent * band * 0.45;
        gl_FragColor = vec4(col * 1.35, 1.0);
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 20), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  scene.add(sky);
  te.skyMat = skyMat;

  // 星空
  const starMat = makeParticleMaterial(); mats.push(starMat);
  {
    const N = 1400;
    const pos = new Float32Array(N * 3), size = new Float32Array(N), col = new Float32Array(N * 3), al = new Float32Array(N), ph = new Float32Array(N);
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const az = Math.random() * TAU;
      const el = Math.asin(rnd(0.0, 0.98));
      const r = rnd(380, 470);
      pos[i * 3] = Math.cos(el) * Math.cos(az) * r;
      pos[i * 3 + 1] = Math.sin(el) * r;
      pos[i * 3 + 2] = Math.cos(el) * Math.sin(az) * r;
      const big = Math.random() < 0.12;
      size[i] = big ? rnd(1.8, 3.0) : rnd(0.6, 1.4);
      const tint = Math.random();
      if (tint < 0.2) c.set('#ffe6c2'); else if (tint < 0.45) c.set('#bcd8ff'); else c.set('#eaf4ff');
      const dim = big ? 0.9 : 0.42;
      col[i * 3] = c.r * dim; col[i * 3 + 1] = c.g * dim; col[i * 3 + 2] = c.b * dim;
      al[i] = big ? rnd(0.8, 1.0) : rnd(0.35, 0.8);
      ph[i] = Math.random() * TAU;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    const pts = new THREE.Points(g, starMat);
    pts.frustumCulled = false;
    scene.add(pts);
  }

  // 极光
  const auroraDefs = [
    { z: -150, y: 42, h: 46, w: 640, seed: 0.0, ci: 0, op: 0.9 },
    { z: -168, y: 54, h: 50, w: 720, seed: 1.7, ci: 1, op: 0.7 },
    { z: -136, y: 36, h: 40, w: 560, seed: 3.1, ci: 2, op: 0.55 },
    { z: -182, y: 60, h: 48, w: 680, seed: 4.6, ci: 3, op: 0.45 }
  ];
  const aurora = [];
  auroraDefs.forEach((def, idx) => {
    const geo = new THREE.PlaneGeometry(def.w, def.h, 140, 1);
    geo.translate(0, def.h / 2, 0);
    const mat = makeAuroraMaterial(def);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, def.y, def.z);
    mesh.frustumCulled = false;
    scene.add(mesh);
    aurora.push({ mat, ci: def.ci });
  });

  // 地面
  const groundMat = new THREE.MeshBasicMaterial({ color: '#03101c' });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(230, 64), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.04;
  scene.add(ground);
  te.groundMat = groundMat;

  // 树底光晕
  const glowMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uColor: { value: new THREE.Color('#8fd8ff') } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uColor; varying vec2 vUv;
      void main(){ float d = length(vUv - 0.5) * 2.0; float a = pow(clamp(1.0 - d, 0.0, 1.0), 3.6) * 0.14; gl_FragColor = vec4(uColor, a); }`
  });
  const glowDisc = new THREE.Mesh(new THREE.PlaneGeometry(38, 38), glowMat);
  glowDisc.rotation.x = -Math.PI / 2; glowDisc.position.y = 0.012;
  scene.add(glowDisc);
  te.glowMat = glowMat;

  // 雪地星点
  const glintMat = makeParticleMaterial(); mats.push(glintMat);
  let glintColAttr = null;
  {
    const N = 2400;
    const pos = new Float32Array(N * 3), size = new Float32Array(N), col = new Float32Array(N * 3), al = new Float32Array(N), ph = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * TAU;
      const r = 5.5 + Math.pow(Math.random(), 1.35) * 175;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = 0.02;
      pos[i * 3 + 2] = Math.sin(a) * r;
      size[i] = rnd(0.16, 0.46);
      al[i] = rnd(0.18, 0.7);
      ph[i] = Math.random() * TAU;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    glintColAttr = new THREE.BufferAttribute(col, 3);
    g.setAttribute('aColor', glintColAttr);
    g.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1));
    g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    const pts = new THREE.Points(g, glintMat);
    pts.frustumCulled = false;
    scene.add(pts);
  }

  // 针叶林（两层 InstancedMesh）
  const firGeo = makeFirGeometry();
  const nearMat = new THREE.MeshBasicMaterial({ color: '#041524' });
  const farMat = new THREE.MeshBasicMaterial({ color: '#082238' });
  te.nearMat = nearMat; te.farMat = farMat;
  const NEAR_N = 150, FAR_N = 150;
  const dummy = new THREE.Object3D();
  const nearTrees = new THREE.InstancedMesh(firGeo, nearMat, NEAR_N);
  const farTrees = new THREE.InstancedMesh(firGeo, farMat, FAR_N);
  function fillTrees(mesh, count, rMin, rMax, hMin, hMax) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + rnd(-0.09, 0.09);
      const r = rnd(rMin, rMax);
      const h = rnd(hMin, hMax);
      const w = h * rnd(0.42, 0.6);
      dummy.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      dummy.rotation.set(0, rnd(0, TAU), 0);
      dummy.scale.set(w, h, w);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  fillTrees(nearTrees, NEAR_N, 118, 150, 14, 26);
  fillTrees(farTrees, FAR_N, 160, 225, 22, 40);

  // ---------- 远景：月亮 / 雪山 / 雪地村庄 / 流星 ----------
  const farGroup = new THREE.Group();
  scene.add(farGroup);
  // 月亮 + 光晕
  const moonMat = new THREE.SpriteMaterial({ map: makeMoonTexture(), transparent: true, depthWrite: false, fog: false });
  const moon = new THREE.Sprite(moonMat);
  moon.position.set(53, 50, -118);
  moon.scale.set(24, 24, 1);
  farGroup.add(moon);
  const moonGlowMat = new THREE.SpriteMaterial({ map: makeGlowTexture(), transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const moonGlow = new THREE.Sprite(moonGlowMat);
  moonGlow.position.set(53, 50, -122);
  moonGlow.scale.set(70, 70, 1);
  farGroup.add(moonGlow);

  // 远山剪影（两层低矮山脊，地平线处淡入）
  const mtnNearMat = new THREE.MeshBasicMaterial({ color: '#0b2336', fog: true });
  const mtnFarMat = new THREE.MeshBasicMaterial({ color: '#0e2b42', fog: true });
  const capMat = new THREE.MeshBasicMaterial({ color: '#8fa9c0' });
  const mtnGeo = new THREE.ConeGeometry(1, 1, 5, 1);
  function buildRange(count, rMin, rMax, hMin, hMax, yOff, mat) {
    const g = new THREE.Group();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + rnd(-0.05, 0.05);
      const r = rnd(rMin, rMax);
      const h = rnd(hMin, hMax);
      const w = h * rnd(1.5, 2.6);
      const m = new THREE.Mesh(mtnGeo, mat);
      m.position.set(Math.cos(a) * r, h / 2 - 1.5 + yOff, Math.sin(a) * r);
      m.rotation.y = rnd(0, TAU);
      m.scale.set(w, h, w * rnd(0.55, 0.8));
      g.add(m);
    }
    g.frustumCulled = false;
    farGroup.add(g);
    return g;
  }
  buildRange(30, 196, 234, 12, 26, 0, mtnNearMat);
  buildRange(34, 240, 292, 20, 38, 0, mtnFarMat);

  // 雪地小村庄：小屋 + 暖窗 + 暖光
  const village = new THREE.Group();
  const VC = { x: -58, z: -6 };
  village.position.set(VC.x, 0, VC.z);
  farGroup.add(village);
  const wallMat = new THREE.MeshBasicMaterial({ color: '#16293c' });
  const roofMat = new THREE.MeshBasicMaterial({ color: '#22384f' });
  const winMat = new THREE.MeshBasicMaterial({ color: '#ffd28a' });
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const roofGeo = new THREE.ConeGeometry(1, 1, 4, 1);
  const winGeo = new THREE.PlaneGeometry(1, 1);
  const vGlowMat = new THREE.SpriteMaterial({ map: makeGlowTexture(), transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const vGroundMat = new THREE.MeshBasicMaterial({ map: makeGlowTexture(), transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const vGround = new THREE.Mesh(new THREE.PlaneGeometry(46, 46), vGroundMat);
  vGround.rotation.x = -Math.PI / 2; vGround.position.set(0, 0.18, 0);
  village.add(vGround);
  const houseDefs = [
    [-9, -1, 5.2, 3.6, 4.2, 0.25],
    [-1.5, 4, 4.3, 3.1, 3.8, -0.35],
    [5.5, 1, 5.6, 4.4, 4.4, 0.12],
    [10.5, 6.5, 3.8, 2.8, 3.4, -0.5],
    [-6, 8, 4.4, 3.3, 3.6, 0.4],
    [2, 10.5, 3.2, 2.5, 3.0, 0.05],
    [13, -5, 4.0, 3.0, 3.6, 0.7]
  ];
  for (const hd of houseDefs) {
    const [hx, hz, hw, hh, hdepth, rot] = hd;
    const house = new THREE.Group();
    house.position.set(hx, 0, hz);
    house.rotation.y = rot;
    const body = new THREE.Mesh(boxGeo, wallMat);
    body.position.y = hh / 2; body.scale.set(hw, hh, hdepth);
    house.add(body);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = hh + hh * 0.42;
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(hw * 0.86, hh * 0.84, hdepth * 0.86);
    house.add(roof);
    // 雪顶
    const snowRoof = new THREE.Mesh(roofGeo, capMat);
    snowRoof.position.y = hh + hh * 0.62;
    snowRoof.rotation.y = Math.PI / 4;
    snowRoof.scale.set(hw * 0.42, hh * 0.46, hdepth * 0.42);
    house.add(snowRoof);
    // 朝向镜头的两面墙上开窗
    const face = hdepth / 2 + 0.03;
    const nWin = Math.random() < 0.55 ? 2 : 1;
    for (let k = 0; k < nWin; k++) {
      const ws = hw * 0.20;
      const wm = new THREE.Mesh(winGeo, winMat);
      wm.position.set(nWin === 1 ? 0 : (k === 0 ? -hw * 0.26 : hw * 0.26), hh * 0.52, face);
      wm.scale.set(ws, ws * 1.05, 1);
      house.add(wm);
    }
    const wm2 = new THREE.Mesh(winGeo, winMat);
    wm2.rotation.y = Math.PI / 2;
    wm2.position.set(hw / 2 + 0.03, hh * 0.52, 0);
    wm2.scale.set(hdepth * 0.22, hh * 0.26, 1);
    house.add(wm2);
    const glow = new THREE.Sprite(vGlowMat);
    glow.position.set(0, hh * 0.55, face + 0.6);
    glow.scale.set(hw * 2.3, hw * 1.9, 1);
    house.add(glow);
    village.add(house);
  }
  // 村庄里的灯串 / 小路灯
  const lampSprites = [];
  for (let i = 0; i < 9; i++) {
    const lm = new THREE.SpriteMaterial({ map: makeGlowTexture(), transparent: true, opacity: rnd(0.45, 0.8), blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const sp = new THREE.Sprite(lm);
    sp.position.set(rnd(-16, 17), rnd(1.4, 4.6), rnd(-9, 13));
    const sc = rnd(2.2, 4.2);
    sp.scale.set(sc, sc, 1);
    village.add(sp);
    lampSprites.push(lm);
  }
  // 村前小圣诞树（带彩灯）
  const miniFir = new THREE.Mesh(firGeo, nearMat);
  miniFir.position.set(15.5, 0, 9.5); miniFir.scale.set(3.4, 7.2, 3.4);
  village.add(miniFir);

  // 流星：3 个可复用的拖尾精灵
  const streakTex = makeStreakTexture();
  const streaks = [];
  for (let i = 0; i < 3; i++) {
    const sm = new THREE.SpriteMaterial({ map: streakTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const sp = new THREE.Sprite(sm);
    sp.visible = false;
    farGroup.add(sp);
    streaks.push({ sp, sm, active: false, wait: rnd(1.5, 7), t: 0, life: 0, dx: 0, dy: 0, speed: 0 });
  }

  function spawnStreak(st) {
    const left = Math.random() < 0.5;
    // 统一朝下：方向角落在 (pi*0.55 .. pi*1.45) 反向下行，或 (-0.2..-0.9) 的下行
    let a;
    if (left) a = Math.PI - rnd(0.12, 0.55); else a = rnd(0.12, 0.55);
    const dx = Math.cos(a), dy = -Math.sin(a);
    st.dx = dx; st.dy = dy;
    st.speed = rnd(120, 190);
    st.life = rnd(0.7, 1.15);
    st.t = 0;
    st.sp.position.set(rnd(-120, 120), rnd(44, 74), -104);
    st.sm.rotation = Math.atan2(dy, dx);
    const len = rnd(16, 30);
    st.sp.scale.set(len, len * 0.10, 1);
    st.sp.visible = true;
    st.active = true;
  }


  // ---------- 远景：3D 光粒圣诞老人雪橇（绕树一圈 → 无序随机飞行） ----------
  const SLEIGH_SCALE = 0.68;
  const SLEIGH_R = 34, SLEIGH_Y = 21, SLEIGH_WAVE = 3.4;
  const clampNum = (v, a, b) => (v < a ? a : (v > b ? b : v));
  const slPts = [];
  function slAdd(x, y, z, size, tone, alpha) { slPts.push([x, y, z, size, tone, alpha == null ? 0.9 : alpha]); }
  function slSeg(n, x0, y0, z0, x1, y1, z1, size, tone, jitter, alpha) {
    for (let i = 0; i < n; i++) {
      const f = Math.random();
      slAdd(x0 + (x1 - x0) * f + rnd(-jitter, jitter), y0 + (y1 - y0) * f + rnd(-jitter, jitter), z0 + (z1 - z0) * f + rnd(-jitter, jitter), size * rnd(0.75, 1.3), tone, alpha);
    }
  }
  function slPoly(pts, n, size, tone, jitter, alpha) {
    const segs = []; let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      segs.push([a, b, L]); total += L;
    }
    if (total <= 0) return;
    for (let i = 0; i < n; i++) {
      let k = Math.random() * total, j = 0;
      while (j < segs.length - 1 && k > segs[j][2]) { k -= segs[j][2]; j++; }
      const s = segs[j], f = s[2] > 0 ? k / s[2] : 0;
      const a = s[0], b = s[1];
      slAdd(a[0] + (b[0] - a[0]) * f + rnd(-jitter, jitter), a[1] + (b[1] - a[1]) * f + rnd(-jitter, jitter), a[2] + (b[2] - a[2]) * f + rnd(-jitter, jitter), size * rnd(0.75, 1.3), tone, alpha);
    }
  }
  function slEll(n, cx, cy, cz, rx, ry, rz, size, tone, shell) {
    for (let i = 0; i < n; i++) {
      const u = rnd(-1, 1), th = rnd(0, TAU), s = Math.sqrt(1 - u * u);
      const r = shell ? rnd(0.9, 1.0) : Math.pow(Math.random(), 0.35);
      slAdd(cx + Math.cos(th) * s * r * rx, cy + u * r * ry, cz + Math.sin(th) * s * r * rz, size * rnd(0.75, 1.3), tone, shell ? 1 : rnd(0.45, 0.7));
    }
  }
  function slBox(x0, x1, y0, y1, z0, z1, size, tone) {
    const vs = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    const E = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (const e of E) {
      const a = vs[e[0]], b = vs[e[1]];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      slSeg(Math.max(2, Math.round(L * 2.6)), a[0], a[1], a[2], b[0], b[1], b[2], size, tone, 0.05, 0.92);
    }
  }
  // ---- 雪橇 + 圣诞老人（本地坐标：+X 前进，+Y 上，+Z 右） ----
  for (const zs of [-1, 1]) {
    slPoly([[-7.0, 0.12, zs * 1.5], [4.8, 0.12, zs * 1.5], [6.2, 0.5, zs * 1.36], [7.1, 1.55, zs * 1.2], [6.95, 2.55, zs * 1.15]], 85, 0.82, 2, 0.05, 0.95);
    slSeg(9, -4.9, 0.25, zs * 1.5, -4.9, 2.1, zs * 1.45, 0.78, 2, 0.05, 0.9);
    slSeg(9, 3.3, 0.25, zs * 1.5, 3.3, 2.1, zs * 1.45, 0.78, 2, 0.05, 0.9);
  }
  slBox(-6.2, 4.0, 2.0, 3.6, -1.5, 1.5, 0.82, 2);
  for (const zs of [-1, 1]) {
    slPoly([[4.0, 2.0, zs * 1.4], [5.05, 2.65, zs * 1.28], [5.25, 3.65, zs * 1.15], [4.5, 4.5, zs * 1.05]], 42, 0.82, 2, 0.05, 0.95);
    slPoly([[-6.2, 2.0, zs * 1.4], [-7.0, 3.0, zs * 1.28], [-7.35, 4.2, zs * 1.15], [-6.85, 5.25, zs * 1.05]], 42, 0.82, 2, 0.05, 0.95);
  }
  slSeg(16, 4.5, 4.5, -1.05, 4.5, 4.5, 1.05, 0.8, 2, 0.05, 0.9);
  slSeg(16, -6.85, 5.25, -1.05, -6.85, 5.25, 1.05, 0.8, 2, 0.05, 0.9);
  slSeg(18, -5.6, 2.35, -1.2, 3.4, 2.35, -1.2, 0.6, 2, 0.1, 0.5);
  slSeg(18, -5.6, 3.1, -1.1, 3.4, 3.1, -1.1, 0.6, 2, 0.1, 0.45);
  // 圣诞老人：身体、头、帽子、帽檐、绒球、手臂、腰带
  slEll(120, -2.6, 4.95, 0, 1.05, 1.42, 0.98, 0.82, 0, false);
  slEll(64, -2.3, 6.5, 0, 0.6, 0.6, 0.56, 0.86, 0, true);
  slPoly([[-2.36, 6.98, -0.42], [-2.0, 7.55, -0.3], [-1.25, 7.92, -0.12], [-0.45, 7.7, 0.05], [-0.12, 7.28, 0.12]], 40, 0.82, 0, 0.05, 0.95);
  slEll(26, -2.3, 6.88, 0, 0.62, 0.1, 0.58, 0.82, 0, true);
  slEll(14, -0.05, 7.12, 0.14, 0.28, 0.28, 0.28, 1.15, 1, false);
  slPoly([[-1.7, 5.5, 0.5], [-0.85, 5.25, 0.3], [0.25, 5.1, 0]], 22, 0.8, 0, 0.06, 0.95);
  slEll(24, -2.6, 4.25, 0, 1.02, 0.14, 0.94, 0.8, 1, true);
  // 礼物袋
  slEll(130, -8.0, 4.9, 0, 1.5, 1.55, 1.36, 0.78, 0, false);
  slEll(14, -7.4, 6.35, 0, 0.36, 0.34, 0.36, 1.05, 0, false);
  // 麋鹿
  function slDeer(bx, by, bz) {
    slEll(90, bx, by, bz, 1.65, 0.82, 0.78, 0.74, 1, false);
    slPoly([[bx + 1.1, by + 0.45, bz], [bx + 1.75, by + 1.25, bz], [bx + 2.1, by + 1.75, bz]], 26, 0.74, 1, 0.05, 0.92);
    slEll(40, bx + 2.45, by + 1.95, bz, 0.66, 0.44, 0.4, 0.8, 1, false);
    slEll(14, bx + 3.02, by + 1.72, bz, 0.32, 0.22, 0.22, 0.76, 0, false);
    for (const zs of [-1, 1]) {
      slSeg(7, bx + 2.35, by + 2.3, bz + zs * 0.2, bx + 2.2, by + 2.72, bz + zs * 0.42, 0.72, 1, 0.04, 0.92);
      slPoly([[bx + 2.35, by + 2.35, bz + zs * 0.2], [bx + 2.15, by + 3.05, bz + zs * 0.34]], 16, 0.68, 0, 0.05, 0.92);
      slPoly([[bx + 2.22, by + 2.8, bz + zs * 0.3], [bx + 2.7, by + 3.25, bz + zs * 0.46]], 9, 0.66, 0, 0.05, 0.92);
      slPoly([[bx + 2.2, by + 2.9, bz + zs * 0.3], [bx + 1.8, by + 3.4, bz + zs * 0.34]], 9, 0.66, 0, 0.05, 0.92);
      slPoly([[bx + 2.12, by + 3.05, bz + zs * 0.34], [bx + 2.25, by + 3.62, bz + zs * 0.42]], 9, 0.66, 0, 0.05, 0.92);
    }
    const legs = [
      [1.05, -0.45, 0.42, 1.75, -1.7, 0.5, 2.3, -1.95, 0.5],
      [0.9, -0.45, -0.42, 1.2, -1.7, -0.5, 1.6, -2.0, -0.5],
      [-1.0, -0.45, 0.42, -1.7, -1.7, 0.5, -2.35, -1.9, 0.5],
      [-1.15, -0.45, -0.42, -1.9, -1.6, -0.5, -2.6, -1.8, -0.5]
    ];
    for (const L of legs) {
      slPoly([[bx + L[0], by + L[1], bz + L[2]], [bx + L[3], by + L[4], bz + L[5]], [bx + L[6], by + L[7], bz + L[8]]], 18, 0.74, 1, 0.05, 0.9);
      slEll(5, bx + L[6], by + L[7], bz + L[8], 0.15, 0.15, 0.15, 1.0, 0, false);
    }
    slPoly([[bx - 1.55, by + 0.45, bz], [bx - 2.15, by + 0.95, bz + 0.1]], 8, 0.72, 1, 0.05, 0.9);
  }
  slDeer(11.6, 2.95, 0.6);
  slDeer(19.8, 3.35, -0.7);
  slDeer(27.4, 3.05, 0.35);
  // 缰绳
  slPoly([[0.25, 5.15, 0], [5.5, 4.55, 0.35], [13.9, 4.65, 0.6]], 60, 0.66, 0, 0.04, 0.85);
  slPoly([[14.0, 4.85, 0.6], [17.4, 4.75, -0.5], [22.8, 5.07, -0.7]], 50, 0.62, 0, 0.04, 0.85);
  slPoly([[22.9, 5.35, -0.7], [25.8, 4.9, -0.2], [30.4, 4.77, 0.35]], 40, 0.62, 0, 0.04, 0.85);

  // ---- 几何：整体以车队中心为轴（x 平移 -10.5）----
  const SL_TOTAL = slPts.length;
  const slGeo = new THREE.BufferGeometry();
  const slPos = new Float32Array(SL_TOTAL * 3), slSize = new Float32Array(SL_TOTAL), slAlpha = new Float32Array(SL_TOTAL), slPh = new Float32Array(SL_TOTAL), slToneArr = new Float32Array(SL_TOTAL);
  for (let i = 0; i < SL_TOTAL; i++) {
    const p = slPts[i];
    slPos[i * 3] = (p[0] - 10.5) * SLEIGH_SCALE; slPos[i * 3 + 1] = p[1] * SLEIGH_SCALE; slPos[i * 3 + 2] = p[2] * SLEIGH_SCALE;
    slSize[i] = p[3]; slToneArr[i] = p[4]; slAlpha[i] = p[5]; slPh[i] = Math.random() * TAU;
  }
  slGeo.setAttribute('position', new THREE.BufferAttribute(slPos, 3));
  slGeo.setAttribute('aSize', new THREE.BufferAttribute(slSize, 1));
  const slColAttr = new THREE.BufferAttribute(new Float32Array(SL_TOTAL * 3), 3);
  slGeo.setAttribute('aColor', slColAttr);
  slGeo.setAttribute('aAlpha', new THREE.BufferAttribute(slAlpha, 1));
  slGeo.setAttribute('aPhase', new THREE.BufferAttribute(slPh, 1));
  const sleighMat = makeParticleMaterial(); mats.push(sleighMat);
  const slMesh = new THREE.Points(slGeo, sleighMat);
  slMesh.frustumCulled = false; slMesh.renderOrder = 5;
  const sleighGroup = new THREE.Group();
  sleighGroup.visible = false;
  sleighGroup.add(slMesh);
  scene.add(sleighGroup);
  const sleighGlowMat = new THREE.SpriteMaterial({ map: makeGlowTexture(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const sleighGlow = new THREE.Sprite(sleighGlowMat);
  sleighGlow.scale.set(10, 9, 1);
  sleighGlow.position.set(-8.5, 3.6, 0);
  sleighGroup.add(sleighGlow);
  // 拖尾星尘（自雪橇尾部喷出，世界坐标独立漂散淡出）
  const SLEIGH_TRAIL = 170;
  const trailGeo = new THREE.BufferGeometry();
  const trailP = new Float32Array(SLEIGH_TRAIL * 3), trailS = new Float32Array(SLEIGH_TRAIL), trailA = new Float32Array(SLEIGH_TRAIL), trailPh = new Float32Array(SLEIGH_TRAIL);
  const trailAge = new Float32Array(SLEIGH_TRAIL), trailLife = new Float32Array(SLEIGH_TRAIL);
  const trailVx = new Float32Array(SLEIGH_TRAIL), trailVy = new Float32Array(SLEIGH_TRAIL), trailVz = new Float32Array(SLEIGH_TRAIL);
  for (let i = 0; i < SLEIGH_TRAIL; i++) { trailPh[i] = Math.random() * TAU; trailP[i * 3 + 1] = -1000; trailAge[i] = 1; trailLife[i] = 0; }
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailP, 3).setUsage(THREE.DynamicDrawUsage));
  trailGeo.setAttribute('aSize', new THREE.BufferAttribute(trailS, 1));
  const sleighTrailCol = new THREE.BufferAttribute(new Float32Array(SLEIGH_TRAIL * 3), 3);
  trailGeo.setAttribute('aColor', sleighTrailCol);
  trailGeo.setAttribute('aAlpha', new THREE.BufferAttribute(trailA, 1).setUsage(THREE.DynamicDrawUsage));
  trailGeo.setAttribute('aPhase', new THREE.BufferAttribute(trailPh, 1));
  const sleighTrailMat = makeParticleMaterial(); mats.push(sleighTrailMat);
  const sleighTrail = new THREE.Points(trailGeo, sleighTrailMat);
  sleighTrail.frustumCulled = false; sleighTrail.renderOrder = 4;
  scene.add(sleighTrail);

  // ---- 飞行：绕树一圈 → 无序随机飞行 ----
  const sleigh = { far: true, state: 'idle', wait: 1.4, alpha: 0, theta: 0, dir: 1, omega: 0.42, t: 0, phaseT: 0, switchT: 0, switchLimit: 4, wanderUntil: 30, leaveT: 0, speed: 12, bank: 0, emit: 0 };
  const _slVel = new THREE.Vector3(), _slDir = new THREE.Vector3(), _slTgt = new THREE.Vector3(), _slPos = new THREE.Vector3(), _slTail = new THREE.Vector3(), _slTmp = new THREE.Vector3(), _slDisp = new THREE.Vector3();
  const _slX = new THREE.Vector3(), _slY = new THREE.Vector3(), _slZ = new THREE.Vector3(), _slBasis = new THREE.Matrix4(), _slQ = new THREE.Quaternion(), _slRoll = new THREE.Quaternion();
  const SL_AXIS_X = new THREE.Vector3(1, 0, 0), SL_UP = new THREE.Vector3(0, 1, 0);
  function slOrient(dirVec, bank) {
    _slDir.copy(dirVec).normalize();
    _slX.copy(_slDir);
    _slZ.crossVectors(_slX, SL_UP);
    if (_slZ.lengthSq() < 1e-8) _slZ.set(0, 0, 1);
    _slZ.normalize();
    _slY.crossVectors(_slZ, _slX).normalize();
    _slBasis.makeBasis(_slX, _slY, _slZ);
    _slQ.setFromRotationMatrix(_slBasis);
    sleighGroup.quaternion.copy(_slQ);
    if (bank) { _slRoll.setFromAxisAngle(SL_AXIS_X, bank); sleighGroup.quaternion.multiply(_slRoll); }
  }
  function slPickTarget() {
    for (let k = 0; k < 12; k++) {
      const a = rnd(0, TAU), r = rnd(22, 58), y = rnd(16, 46);
      if (r < 28 && y < 34) continue;
      _slTgt.set(Math.cos(a) * r, y, Math.sin(a) * r);
      return;
    }
    _slTgt.set(rnd(-30, 30), 30, rnd(-30, 30));
  }
  function setSleighMode(far) {
    if (far === sleigh.far) return;
    sleigh.far = far;
    sleigh.state = 'idle';
    sleigh.alpha = 0;
    sleigh.wait = far ? 1.2 : 999;
    sleighGroup.visible = false;
    if (!far) {
      for (let i = 0; i < SLEIGH_TRAIL; i++) { trailA[i] = 0; trailLife[i] = 0; }
      trailGeo.attributes.aAlpha.needsUpdate = true;
      sleighMat.uniforms.uGlobalAlpha.value = 0;
      sleighGlowMat.opacity = 0;
    }
  }
  function updateSleigh(now, dt, cam, started) {
    // 星尘独立更新
    let trailDirty = false;
    for (let i = 0; i < SLEIGH_TRAIL; i++) {
      if (trailLife[i] <= 0) continue;
      trailAge[i] += dt;
      if (trailAge[i] >= trailLife[i]) { trailLife[i] = 0; trailA[i] = 0; trailDirty = true; continue; }
      trailP[i * 3] += trailVx[i] * dt; trailP[i * 3 + 1] += trailVy[i] * dt; trailP[i * 3 + 2] += trailVz[i] * dt;
      const r = trailAge[i] / trailLife[i];
      trailA[i] = Math.pow(1 - r, 1.6) * 0.9 * (0.6 + 0.4 * Math.sin(now * 4.2 + trailPh[i]));
      trailDirty = true;
    }
    if (trailDirty) { trailGeo.attributes.position.needsUpdate = true; trailGeo.attributes.aAlpha.needsUpdate = true; }
    if (!started) {
      // 开幕前：雪橇不出现，状态复位（开始播放后才起飞）
      if (sleighGroup.visible) sleighGroup.visible = false;
      if (sleigh.state !== 'idle' || sleigh.alpha !== 0) {
        sleigh.state = 'idle'; sleigh.alpha = 0; sleigh.wait = 1.4;
        for (let i = 0; i < SLEIGH_TRAIL; i++) { trailA[i] = 0; trailLife[i] = 0; }
        trailGeo.attributes.aAlpha.needsUpdate = true;
      }
      sleighMat.uniforms.uGlobalAlpha.value = 0;
      sleighGlowMat.opacity = 0;
      return;
    }
    if (!sleigh.far || !cam) return;
    if (sleigh.state === 'idle') {
      sleigh.wait -= dt;
      sleigh.alpha += (0 - sleigh.alpha) * Math.min(1, dt * 2.6);
      if (sleigh.alpha < 0.01) { sleigh.alpha = 0; if (sleighGroup.visible) sleighGroup.visible = false; }
      sleighMat.uniforms.uGlobalAlpha.value = sleigh.alpha * 0.92;
      sleighGlowMat.opacity = 0.2 * sleigh.alpha;
      if (sleigh.wait <= 0 && sleigh.alpha < 0.06) {
        sleigh.state = 'orbit'; sleigh.t = 0;
        sleigh.theta = rnd(0, TAU); sleigh.dir = Math.random() < 0.5 ? 1 : -1;
        sleigh.omega = rnd(12, 16) / SLEIGH_R;
        sleigh.bank = sleigh.dir * 0.32;
        _slPos.set(Math.cos(sleigh.theta) * SLEIGH_R, SLEIGH_Y + Math.sin(sleigh.theta * 2) * SLEIGH_WAVE, Math.sin(sleigh.theta) * SLEIGH_R);
        sleighGroup.position.copy(_slPos);
        _slVel.set(-Math.sin(sleigh.theta) * SLEIGH_R, Math.cos(sleigh.theta * 2) * 2 * SLEIGH_WAVE, Math.cos(sleigh.theta) * SLEIGH_R).multiplyScalar(sleigh.dir);
        slOrient(_slVel, sleigh.bank);
        sleighGroup.visible = true;
      }
      return;
    }
    sleigh.t += dt;
    if (sleigh.state === 'orbit') {
      sleigh.theta += sleigh.dir * sleigh.omega * dt;
      const ct = Math.cos(sleigh.theta), st = Math.sin(sleigh.theta);
      _slPos.set(ct * SLEIGH_R, SLEIGH_Y + Math.sin(sleigh.theta * 2) * SLEIGH_WAVE, st * SLEIGH_R);
      sleighGroup.position.copy(_slPos);
      _slVel.set(-st * SLEIGH_R, Math.cos(sleigh.theta * 2) * 2 * SLEIGH_WAVE, ct * SLEIGH_R).multiplyScalar(sleigh.dir);
      _slDir.copy(_slVel).normalize();
      slOrient(_slDir, sleigh.dir * 0.34);
      if (sleigh.t * sleigh.omega >= TAU) {
        // 正好绕树一圈 → 进入无序随机飞行
        sleigh.state = 'wander';
        sleigh.phaseT = 0; sleigh.switchT = 0;
        sleigh.wanderUntil = rnd(20, 38);
        sleigh.speed = rnd(11, 16);
        sleigh.switchLimit = rnd(3.2, 6.5);
        slPickTarget();
      }
    } else if (sleigh.state === 'wander') {
      sleigh.phaseT += dt; sleigh.switchT += dt;
      _slPos.copy(sleighGroup.position);
      _slTmp.copy(_slTgt).sub(_slPos);
      const dist = _slTmp.length();
      if (dist < 6 || sleigh.switchT > sleigh.switchLimit) {
        slPickTarget();
        _slTmp.copy(_slTgt).sub(_slPos);
        sleigh.switchT = 0;
        sleigh.switchLimit = rnd(2.8, 6.0);
        sleigh.speed = rnd(9, 17);
      }
      _slTmp.normalize();
      _slDisp.copy(_slDir);
      const ang = _slDisp.angleTo(_slTmp);
      if (ang > 1e-4) {
        const tt = Math.min(1, (1.5 * dt) / ang);
        _slDisp.lerp(_slTmp, tt).normalize();
      }
      const crossY = _slDisp.z * _slTmp.x - _slDisp.x * _slTmp.z;
      sleigh.bank += (Math.max(-0.5, Math.min(0.5, -crossY * 0.9)) - sleigh.bank) * Math.min(1, dt * 3.0);
      _slDir.copy(_slDisp);
      _slPos.addScaledVector(_slDir, sleigh.speed * dt);
      let rad = Math.hypot(_slPos.x, _slPos.z);
      if (_slPos.y < 15) _slPos.y = 15;
      if (_slPos.y > 48) _slPos.y = 48;
      if (rad < 20 && _slPos.y < 35) {
        const a = Math.atan2(_slPos.z, _slPos.x) + rnd(-0.6, 0.6);
        const r2 = rnd(30, 52);
        _slTgt.set(Math.cos(a) * r2, Math.min(46, _slPos.y + rnd(2, 6)), Math.sin(a) * r2);
        _slPos.y += dt * 1.6;
        sleigh.switchT = 0;
      } else if (rad > 62) {
        const a = Math.atan2(_slPos.z, _slPos.x) + rnd(-0.8, 0.8);
        const r2 = rnd(30, 50);
        _slTgt.set(Math.cos(a) * r2, clampNum(_slPos.y, 18, 46), Math.sin(a) * r2);
        if (rad > 66) { const k = 66 / rad; _slPos.x *= k; _slPos.z *= k; }
        sleigh.switchT = 0;
      }
      sleighGroup.position.copy(_slPos);
      slOrient(_slDir, sleigh.bank);
      if (sleigh.phaseT >= sleigh.wanderUntil) { sleigh.state = 'leave'; sleigh.leaveT = 0; }
    } else if (sleigh.state === 'leave') {
      sleigh.leaveT += dt;
      _slPos.copy(sleighGroup.position).addScaledVector(_slDir, sleigh.speed * dt * 0.7);
      _slPos.y += dt * 1.2;
      sleighGroup.position.copy(_slPos);
      slOrient(_slDir, sleigh.bank * 0.5);
      if (sleigh.leaveT > 2.4) { sleigh.state = 'idle'; sleigh.wait = rnd(10, 18); sleighGroup.visible = false; }
    }
    const targetA = sleigh.state === 'leave' ? 0 : 1;
    sleigh.alpha += (targetA - sleigh.alpha) * Math.min(1, dt * (targetA > 0 ? 1.5 : 2.4));
    sleighMat.uniforms.uGlobalAlpha.value = sleigh.alpha * 0.92;
    sleighGlowMat.opacity = 0.2 * sleigh.alpha * (0.8 + 0.2 * Math.sin(now * 4.1));
    // 拖尾星尘发射
    if (sleigh.state !== 'leave') {
      sleigh.emit += dt * 24;
      _slTail.set(-13.6, 1.8, 0).applyQuaternion(sleighGroup.quaternion).add(sleighGroup.position);
      const backX = -_slDir.x, backY = -_slDir.y, backZ = -_slDir.z;
      while (sleigh.emit >= 1) {
        sleigh.emit -= 1;
        let idx = -1, oldest = -1;
        for (let k = 0; k < SLEIGH_TRAIL; k++) {
          if (trailLife[k] <= 0) { idx = k; break; }
          const r = trailAge[k] / trailLife[k];
          if (r > oldest) { oldest = r; idx = k; }
        }
        if (idx < 0) break;
        trailLife[idx] = rnd(1.2, 2.6); trailAge[idx] = 0;
        trailS[idx] = rnd(0.5, 1.15);
        trailP[idx * 3] = _slTail.x + rnd(-1.2, 1.2) + backX * rnd(0, 2.5);
        trailP[idx * 3 + 1] = _slTail.y + rnd(-1.0, 1.0) + backY * rnd(0, 1.5);
        trailP[idx * 3 + 2] = _slTail.z + rnd(-1.2, 1.2) + backZ * rnd(0, 2.5);
        trailVx[idx] = backX * rnd(1.0, 4.0) + rnd(-0.6, 0.6);
        trailVy[idx] = backY * rnd(1.0, 3.0) + rnd(-0.5, 0.5) + 0.4;
        trailVz[idx] = backZ * rnd(1.0, 4.0) + rnd(-0.6, 0.6);
        trailA[idx] = 0.9;
      }
    } else sleigh.emit = 0;
  }

  // 落雪：三层（远层细雪 + 中层带纹理六角晶体 + 近景虚焦光斑）
  const snowMat = makeSnowParticleMaterial(makeSnowTexture());
  const bokehMat = makeSnowParticleMaterial(makeBokehTexture());
  bokehMat.uniforms.uMapAlpha.value = 0.40;
  mats.push(snowMat); mats.push(bokehMat);
  const SNOW_N = 5600, BOKEH_N = 150;
  const SNOW_TOTAL = SNOW_N + BOKEH_N;
  let snowK = 1;
  const snowGeo = new THREE.BufferGeometry();
  const snowData = new Float32Array(SNOW_TOTAL * 6); // x,y,z, speed, phase, sway
  const snowSpin = new Float32Array(SNOW_TOTAL);
  let snowColAttrRef = null;
  {
    const pos = new Float32Array(SNOW_TOTAL * 3), size = new Float32Array(SNOW_TOTAL), col = new Float32Array(SNOW_TOTAL * 3), al = new Float32Array(SNOW_TOTAL), ph = new Float32Array(SNOW_TOTAL);
    for (let i = 0; i < SNOW_TOTAL; i++) {
      const bokeh = i >= SNOW_N;
      let x, y, z, sizeV, speed, alV, swayV;
      if (bokeh) {
        // 虚焦雪斑：随机散布在整个雪场，淡淡一层，不再聚成圆环
        x = rnd(-108, 108); z = rnd(-108, 108); y = rnd(0, 62);
        sizeV = rnd(1.5, 3.9); speed = rnd(1.2, 3.0); alV = rnd(0.05, 0.15); swayV = rnd(0.6, 2.2);
      } else {
        const far = i < SNOW_N * 0.45;
        const extent = far ? 118 : 96;
        x = rnd(-extent, extent); z = rnd(-extent, extent); y = rnd(0, far ? 72 : 60);
        const mid = !far && Math.random() < 0.72;
        const crystal = mid && Math.random() < 0.55;
        if (crystal) { sizeV = rnd(0.95, 2.10); speed = rnd(2.0, 4.2); alV = rnd(0.65, 1.0); swayV = rnd(0.45, 1.6); }
        else if (mid) { sizeV = rnd(0.40, 0.85); speed = rnd(2.2, 4.6); alV = rnd(0.55, 0.95); swayV = rnd(0.45, 1.6); }
        else { sizeV = rnd(0.12, 0.32); speed = rnd(3.0, 7.4); alV = rnd(0.34, 0.85); swayV = rnd(0.45, 1.6); }
      }
      snowData[i * 6] = x; snowData[i * 6 + 1] = y; snowData[i * 6 + 2] = z;
      snowData[i * 6 + 3] = speed;
      snowData[i * 6 + 4] = Math.random() * TAU;
      snowData[i * 6 + 5] = swayV;
      snowSpin[i] = bokeh ? rnd(-0.22, 0.22) : (sizeV > 0.9 ? rnd(-0.75, 0.75) : rnd(-1.2, 1.2));
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      size[i] = sizeV;
      al[i] = alV;
      ph[i] = Math.random() * TAU;
    }
    snowGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    snowGeo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    snowColAttrRef = new THREE.BufferAttribute(col, 3);
    snowGeo.setAttribute('aColor', snowColAttrRef);
    snowGeo.setAttribute('aAlpha', new THREE.BufferAttribute(al, 1));
    snowGeo.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
    snowGeo.setAttribute('aSpin', new THREE.BufferAttribute(snowSpin, 1));
    const pts = new THREE.Points(snowGeo, snowMat);
    pts.frustumCulled = false; pts.renderOrder = 2;
    scene.add(pts);
    snowGeo.setDrawRange(0, SNOW_N);
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', snowGeo.attributes.position);
    bg.setAttribute('aSize', snowGeo.attributes.aSize);
    bg.setAttribute('aColor', snowGeo.attributes.aColor);
    bg.setAttribute('aAlpha', snowGeo.attributes.aAlpha);
    bg.setAttribute('aPhase', snowGeo.attributes.aPhase);
    bg.setAttribute('aSpin', snowGeo.attributes.aSpin);
    bg.setDrawRange(SNOW_N, BOKEH_N);
    const bpts = new THREE.Points(bg, bokehMat);
    bpts.frustumCulled = false; bpts.renderOrder = 3;
    scene.add(bpts);
  }

  function applyTheme(th) {
    skyMat.uniforms.uDeep.value.set(th.bgDeep);
    skyMat.uniforms.uMid.value.set(th.bgMid);
    skyMat.uniforms.uHorizon.value.set(th.bgHorizon);
    skyMat.uniforms.uAccent.value.set(th.skyAccent);
    if (scene.fog && scene.fog.color) scene.fog.color.set(th.bgHorizon);
    groundMat.color.set(th.ground);
    glowMat.uniforms.uColor.value.set(th.groundGlow);
    nearMat.color.set(th.forest);
    farMat.color.set(th.forestFar);
    aurora.forEach(a => a.mat.uniforms.uColor.value.set(th.aurora[a.ci % th.aurora.length]));
    // 远景：月亮 / 雪山 / 村庄
    const cWarm = new THREE.Color(th.warm);
    const cSnow = new THREE.Color(th.snow);
    moonMat.color.copy(cSnow).lerp(cWarm, 0.35);
    moonGlowMat.color.copy(cSnow).lerp(new THREE.Color(th.skyAccent), 0.4);
    mtnNearMat.color.set(th.bgHorizon).lerp(new THREE.Color(th.forestFar), 0.55).multiplyScalar(0.72);
    mtnFarMat.color.set(th.bgHorizon).lerp(new THREE.Color(th.bgMid), 0.35).multiplyScalar(0.80);
    wallMat.color.set(th.forest).lerp(new THREE.Color(th.bgHorizon), 0.42);
    roofMat.color.set(th.forestFar).lerp(new THREE.Color(th.bgHorizon), 0.22);
    winMat.color.copy(cWarm).multiplyScalar(1.9);
    vGlowMat.color.copy(cWarm);
    vGroundMat.color.copy(cWarm);
    for (const lm of lampSprites) lm.color.copy(cWarm).lerp(cSnow, 0.25);
    for (const st of streaks) st.sm.color.copy(cSnow);
    // 雪橇光粒（tone 0 暖金 / 1 银白 / 2 滑橇冷光）+ 拖尾星尘
    {
      const cGold = new THREE.Color(th.warm).lerp(new THREE.Color('#fff4dc'), 0.45).multiplyScalar(2.5);
      const cWhite = new THREE.Color(th.snow).lerp(new THREE.Color('#ffffff'), 0.4).multiplyScalar(2.1);
      const cSteel = new THREE.Color(th.skyAccent).lerp(new THREE.Color(th.snow), 0.45).multiplyScalar(1.7);
      const a = slColAttr.array;
      for (let i = 0; i < SL_TOTAL; i++) {
        const tone = slToneArr[i];
        const c = tone < 0.5 ? cGold : (tone < 1.5 ? cWhite : cSteel);
        a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b;
      }
      slColAttr.needsUpdate = true;
      sleighGlowMat.color.copy(new THREE.Color(th.warm)).lerp(new THREE.Color(th.snow), 0.3);
      const tc = new THREE.Color(th.snow).lerp(new THREE.Color(th.warm), 0.35).multiplyScalar(1.5);
      const ta = sleighTrailCol.array;
      for (let i = 0; i < ta.length; i += 3) { ta[i] = tc.r; ta[i + 1] = tc.g; ta[i + 2] = tc.b; }
      sleighTrailCol.needsUpdate = true;
    }
    // glints color
    const c = new THREE.Color(th.groundSpark);
    const arr = glintColAttr.array;
    for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
    glintColAttr.needsUpdate = true;
    // snow tint
    const cs = new THREE.Color(th.snow).multiplyScalar(1.15);
    const arr2 = snowColAttrRef.array;
    for (let i = 0; i < arr2.length; i += 3) { arr2[i] = cs.r; arr2[i + 1] = cs.g; arr2[i + 2] = cs.b; }
    snowColAttrRef.needsUpdate = true;
  }

  function resize(uScale) {
    for (const m of mats) m.uniforms.uScale.value = uScale;
  }

  function update(now, dt) {
    for (const m of mats) m.uniforms.uTime.value = now;
    updateSleigh(now, dt, arguments[2], arguments[3]);
    const sk = snowK == null ? 1 : (snowK < 0 ? 0 : (snowK > 1 ? 1 : snowK));
    snowMat.uniforms.uGlobalAlpha.value = sk;
    bokehMat.uniforms.uGlobalAlpha.value = sk;
    aurora.forEach(a => { a.mat.uniforms.uTime.value = now; });
    // 流星
    for (const st of streaks) {
      if (!st.active) {
        st.wait -= dt;
        if (st.wait <= 0) { st.wait = rnd(3.5, 9); spawnStreak(st); }
        continue;
      }
      st.t += dt;
      const u = st.t / st.life;
      if (u >= 1) { st.active = false; st.sp.visible = false; st.sm.opacity = 0; continue; }
      st.sp.position.x += st.dx * st.speed * dt;
      st.sp.position.y += st.dy * st.speed * dt;
      st.sm.opacity = Math.sin(Math.PI * Math.min(1, u * 1.15)) * 0.95;
    }
    // snow fall（6 维：x,y,z,speed,phase,sway）
    const pos = snowGeo.attributes.position.array;
    for (let i = 0; i < SNOW_TOTAL; i++) {
      const o = i * 6;
      const ph = snowData[o + 4], sway = snowData[o + 5];
      snowData[o + 1] -= snowData[o + 3] * dt;
      snowData[o] += (Math.sin(now * 0.8 + ph) * 2.2 * sway + 0.8) * dt;
      if (snowData[o + 1] < -0.6) {
        snowData[o + 1] += (i >= SNOW_N ? 62 : 68);
        snowData[o] = rnd(-105, 105); snowData[o + 2] = rnd(-105, 105);
      }
      if (snowData[o] > 118) snowData[o] -= 236; else if (snowData[o] < -118) snowData[o] += 236;
      pos[i * 3] = snowData[o]; pos[i * 3 + 1] = snowData[o + 1]; pos[i * 3 + 2] = snowData[o + 2];
    }
    snowGeo.attributes.position.needsUpdate = true;
  }

  function setSnow(k) { snowK = k < 0 ? 0 : (k > 1 ? 1 : k); }
  return { applyTheme, resize, update, setSnow, setSleighMode, te };
}
export function makeBellTexture() {
  const S = 128;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.translate(S / 2, S / 2);
  const gr = g.createLinearGradient(0, -46, 0, 46);
  gr.addColorStop(0, 'rgba(255,255,255,0.98)');
  gr.addColorStop(0.45, 'rgba(255,230,170,0.95)');
  gr.addColorStop(1, 'rgba(255,170,80,0.85)');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(-38, 34);
  g.quadraticCurveTo(-20, 18, -20, -6);
  g.quadraticCurveTo(-20, -40, 0, -44);
  g.quadraticCurveTo(20, -40, 20, -6);
  g.quadraticCurveTo(20, 18, 38, 34);
  g.closePath(); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2.5; g.stroke();
  // 铃铛内部明暗交替竖纹，便于读作金属
  g.save();
  g.beginPath();
  g.moveTo(-38, 34);
  g.quadraticCurveTo(-20, 18, -20, -6);
  g.quadraticCurveTo(-20, -40, 0, -44);
  g.quadraticCurveTo(20, -40, 20, -6);
  g.quadraticCurveTo(20, 18, 38, 34);
  g.closePath(); g.clip();
  g.strokeStyle = 'rgba(255,255,255,0.34)'; g.lineWidth = 3;
  for (let i = -1; i <= 1; i++) {
    g.beginPath(); g.moveTo(i * 14, -42); g.quadraticCurveTo(i * 16, 0, i * 22, 34); g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.28)';
  g.beginPath(); g.ellipse(-8, -14, 6, 18, 0.2, 0, TAU); g.fill();
  g.restore();
  g.fillStyle = 'rgba(255,220,140,1)';
  g.beginPath(); g.arc(0, 41, 9, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.beginPath(); g.arc(-2, 39, 3.4, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 4;
  g.beginPath(); g.arc(0, -46, 9, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
  // 底部开裂口与铃舌
  g.fillStyle = 'rgba(255,196,110,1)';
  g.beginPath(); g.ellipse(0, 34, 14, 4.4, 0, 0, TAU); g.fill();
  g.beginPath(); g.moveTo(-6, 36); g.lineTo(0, 52); g.lineTo(6, 36); g.closePath(); g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
