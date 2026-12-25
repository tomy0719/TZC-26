# -*- coding: utf-8 -*-
"""下载并自托管所需的 Google Fonts（按实际用到的字符做 text= 子集，体积很小）。
运行： py tools/build-fonts.py   (在 noel-aurora 目录下)
生成： assets/fonts/*.woff2 与 assets/fonts.css"""
import os, re, sys, urllib.parse, urllib.request, json

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'assets', 'fonts')
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'

def read(name):
    with open(os.path.join(ROOT, name), 'r', encoding='utf-8') as f:
        return f.read()

html = read('index.html')
mainjs = read('src/main.js')
# 页面可见文本 + main.js 里的中文字符串（歌词 / 静音文案等）
visible = re.sub(r'<[^>]+>', ' ', html)
cjk_chars = set(c for c in (visible + mainjs) if ord(c) > 0x7e)
ascii_chars = set(chr(c) for c in range(0x20, 0x7f))
serif_text = ''.join(sorted(cjk_chars | ascii_chars))
latin_text = ''.join(sorted(ascii_chars))
print('serif glyphs:', len(serif_text), 'latin glyphs:', len(latin_text))

FAMILIES = [
    # (family, weights, text, file prefix)
    ('JetBrains Mono', [400, 500], latin_text, 'JetBrainsMono'),
    ('Pinyon Script', [400], latin_text, 'PinyonScript'),
    ('Great Vibes', [400], latin_text, 'GreatVibes'),
    ('Noto Serif SC', [400, 600, 700], serif_text, 'NotoSerifSC'),
]

def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=40) as r:
        return r.read()

os.makedirs(OUT_DIR, exist_ok=True)
rules = []
total = 0
for family, weights, text, prefix in FAMILIES:
    q = urllib.parse.quote(' '.join(text))
    for w in weights:
        css_url = 'https://fonts.googleapis.com/css2?family=' + family.replace(' ', '+') + ':wght@' + str(w) + '&text=' + q
        css = fetch(css_url).decode('utf-8')
        m = re.search(r'src: url\(([^)]+)\) format\(\'woff2\'\)', css)
        if not m:
            print('!! no woff2 url for', family, w)
            sys.exit(1)
        font_url = m.group(1)
        data = fetch(font_url)
        fn = prefix + '-' + str(w) + '.woff2'
        with open(os.path.join(OUT_DIR, fn), 'wb') as f:
            f.write(data)
        total += len(data)
        print('%-16s w%d %7d bytes  -> assets/fonts/%s' % (family, w, len(data), fn))
        rules.append('@font-face { font-family: \'%s\'; font-style: normal; font-weight: %d; font-display: swap; src: url(\'fonts/%s\') format(\'woff2\'); }' % (family, w, fn))

css_out = '/* 本文件由 tools/build-fonts.py 生成：自托管字体子集，离线可用 */\n' + '\n'.join(rules) + '\n'
with open(os.path.join(ROOT, 'assets', 'fonts.css'), 'w', encoding='utf-8', newline='\n') as f:
    f.write(css_out)
print('total woff2 bytes:', total)
