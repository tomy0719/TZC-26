// 生成「可直接发给朋友」的发布产物：
//   dist/site/                 可上传到任意静态托管的站点目录（相对路径引用，无需构建）
//   dist/noel-aurora.html      单文件版（CSS/字体/源码/3D 引擎/音乐全部内联，双击即看，可单独发送）
// 用法： node tools/build-dist.mjs   （先跑 tools/build-fonts.py 生成 assets/fonts*）
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, statSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');
const site = resolve(dist, 'site');
rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });
const copy = ['index.html', 'style.css', 'app3d.bundle.js', 'project-code.js', 'README.md'];
for (const f of copy) cpSync(resolve(root, f), resolve(site, f));
cpSync(resolve(root, 'assets'), resolve(site, 'assets'), { recursive: true });

const rd = (p) => readFileSync(resolve(root, p), 'utf8');
const b64 = (p) => readFileSync(resolve(root, p)).toString('base64');
const escScript = (s) => s.replace(/<\/script/gi, '<\\/script');

let html = rd('index.html');
// 1) 字体：把 fonts.css 里的 woff2 换为 base64 data URI，再内联
let fontsCss = rd('assets/fonts.css');
fontsCss = fontsCss.replace(/url\('([^']+\.woff2)'\)/g, (m, f) => {
  const file = resolve(root, 'assets', f);
  return "url('data:font/woff2;base64," + b64('assets/' + f) + "')";
});
// 2) 音乐：base64 -> Blob URL（避免超长 data URI 在部分浏览器上的解析问题）
const audioB64 = b64('assets/mistletoe.mp3');
const audioScript = '<script>window.__NOEL_SINGLE_AUDIO = (function(){ try { var s = atob("' + audioB64 + '"); var u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return URL.createObjectURL(new Blob([u], { type: "audio/mpeg" })); } catch (e) { return "assets/mistletoe.mp3"; } })();</scr' + 'ipt>';

const styleCss = rd('style.css');
const projectCode = rd('project-code.js');
const bundle = rd('app3d.bundle.js');

// 替换外部引用为内联
const before = html.length;
html = html.replace(/<link rel="stylesheet" href="assets\/fonts\.css">/, '<style>\n' + fontsCss + '\n</style>');
html = html.replace(/<link rel="stylesheet" href="style\.css">/, '<style>\n' + styleCss + '\n</style>');
html = html.replace(/<script src="project-code\.js"><\/script>/, '<script>\n' + escScript(projectCode) + '\n</script>');
html = html.replace(/<script src="app3d\.bundle\.js"><\/script>/, audioScript + '\n<script>\n' + escScript(bundle) + '\n</script>');
writeFileSync(resolve(dist, 'noel-aurora.html'), html);
const kb = (p) => (statSync(p).size / 1024).toFixed(0);
writeFileSync(resolve(dist, 'README.txt'), [
  '极光圣诞 · noel.js 发布包',
  '',
  '1) 发给朋友：直接发送 noel-aurora.html 这一个文件，对方双击用 Chrome/Edge/Safari 打开即可（音乐、字体、源码全部内嵌，约 ' + kb(resolve(dist, 'noel-aurora.html')) + ' KB）。',
  '2) 公网部署：把 site/ 整个目录拖到任意静态托管即可（Cloudflare Pages / Netlify Drop / Vercel / GitHub Pages / 自己的服务器）。',
  '   站点是纯静态文件，无构建步骤；入口是 site/index.html。',
  '',
  '注意：sleigh / 舞台音乐有版权（Justin Bieber - Mistletoe），公开传播请自行确认授权。',
  ''
].join('\n'));
process.stdout.write('site: ' + site + '\nsingle: ' + resolve(dist, 'noel-aurora.html') + ' (' + kb(resolve(dist, 'noel-aurora.html')) + ' KB, html grew ' + before + ' -> ' + html.length + ')\n');
