#!/usr/bin/env python3
"""生成した .pptx を開き、テキストが枠から溢れていそうな箇所を報告する。

この環境では LibreOffice がスライドを読み込めず画像での目視確認ができないため、
枠の寸法と文字数から必要な高さを見積もって代わりとする。
全角1文字 ≒ フォントサイズ(pt) の幅、行送りは1.4倍として概算している。

    python3 tools/check-overflow.py <deck.pptx>
"""
import math
import re
import sys
import zipfile
from xml.etree import ElementTree as ET

NS = {'a': 'http://schemas.openxmlformats.org/drawingml/2006/main',
      'p': 'http://schemas.openxmlformats.org/presentationml/2006/main'}
EMU = 914400


def check(path):
    z = zipfile.ZipFile(path)
    names = sorted((n for n in z.namelist() if re.match(r'ppt/slides/slide\d+\.xml$', n)),
                   key=lambda n: int(re.search(r'(\d+)', n.split('/')[-1]).group(1)))
    scanned = bad = 0
    for i, n in enumerate(names, 1):
        root = ET.fromstring(z.read(n))
        for sp in root.iter('{%s}sp' % NS['p']):
            ext = sp.find('.//a:xfrm/a:ext', NS)
            body = sp.find('.//p:txBody', NS)
            if ext is None or body is None:
                continue
            w, h = int(ext.get('cx')) / EMU, int(ext.get('cy')) / EMU
            chars, wsum, sample = 0, 0.0, ''
            for r in body.iter('{%s}r' % NS['a']):
                t = r.find('a:t', NS)
                if t is None or not t.text:
                    continue
                rpr = r.find('a:rPr', NS)
                v = int(rpr.get('sz')) / 100 if (rpr is not None and rpr.get('sz')) else 12.0
                chars += len(t.text)
                wsum += len(t.text) * v
                sample = sample or t.text
            if not chars:
                continue
            scanned += 1
            size = wsum / chars
            cpl = max(1, int((w * 72 - 6) / size))
            need = math.ceil(chars / cpl) * (size * 1.4) / 72
            if need > h + 0.08:
                bad += 1
                print(f'  p{i}: 必要{need:.2f}in / 枠{h:.2f}in '
                      f'({chars}字 平均{size:.1f}pt 幅{w:.2f}in)「{sample[:24]}」')
    print(f'{path}: テキスト枠 {scanned} 件を検査 / 溢れの疑い {bad} 件')
    return bad


if __name__ == '__main__':
    sys.exit(1 if check(sys.argv[1]) else 0)
