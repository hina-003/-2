// スライドHTMLを、テキスト編集できるPowerPointに変換する。
//   node tools/html2pptx.js <slides.html> <out.pptx> ["タイトル"]
//
// PDFの見た目をそのまま再現するのではなく、同じ内容を編集しやすい形に組み直す。
// 図形とテキストはすべてネイティブなので、PowerPoint上で文言も配置も変えられる。
const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');
const pptxgen = require('pptxgenjs');

const [, , SRC, OUT, TITLE] = process.argv;
if (!SRC || !OUT) { console.error('usage: html2pptx.js <slides.html> <out.pptx> [title]'); process.exit(1); }

const html = fs.readFileSync(SRC, 'utf8');
const $ = cheerio.load(html);

// ── デッキの配色をCSSの :root から読む ──────────────
const css = $('style').text() + (fs.existsSync(path.join(path.dirname(SRC), 'style.css'))
  ? fs.readFileSync(path.join(path.dirname(SRC), 'style.css'), 'utf8') : '');
const hex = (name, dflt) => {
  const m = css.match(new RegExp('--' + name + ':\\s*#([0-9A-Fa-f]{6})'));
  return m ? m[1].toUpperCase() : dflt;
};
const C = {
  ink: hex('ink', '14202C'), brand: hex('brand', '1F6FB2'), brandD: hex('brand-d', '134C7D'),
  accent: hex('accent', 'D2711F'), gold: hex('gold', 'C29020'),
  tint: hex('tint', 'EAF2F9'), line: hex('line', 'DCE5EE'), text: hex('text', '2A3B4C'),
  mute: '8593A2', white: 'FFFFFF', card: 'FFFFFF',
};
const FONT = 'Meiryo';

// ── スライドのサイズ（インチ）──────────────────────
const W = 13.333, H = 7.5;
const M = 0.62;                       // 左右の余白
const CW = W - M * 2;                 // 本文の幅

const txt = (el) => $(el).text().replace(/\s+/g, ' ').trim();
const clean = (s) => s.replace(/\s+/g, ' ').trim();

// ── HTMLの1枚を、描きやすい中間表現に落とす ──────────
function parseSlide(sec) {
  const $s = $(sec);
  const dark = $s.hasClass('dark');
  const o = { dark, kind: 'body', blocks: [] };

  if ($s.hasClass('cover')) {
    o.kind = 'cover';
    o.chip = txt($s.find('.chip-top'));
    o.kicker = txt($s.find('.kicker'));
    o.title = txt($s.find('h1'));
    o.sub = txt($s.find('.sub'));
    o.meta = [txt($s.find('.meta')), txt($s.find('.cnt'))].filter(Boolean);
    return o;
  }
  if ($s.hasClass('sec')) {
    o.kind = 'section';
    o.num = txt($s.find('.num'));
    o.title = txt($s.find('h1'));
    o.lead = txt($s.find('.lead'));
    o.chips = $s.find('.chips span').map((i, e) => txt(e)).get();
    return o;
  }

  o.eyebrow = txt($s.find('.eyebrow').first());
  o.title = txt($s.find('h1').first());
  o.lead = txt($s.find('.lead').first()) || txt($s.find('.msg').first()) || txt($s.find('.chlead').first());
  const pt = $s.find('.point').first();
  if (pt.length) {
    const lb = txt(pt.find('b').first());
    o.point = { label: lb, text: clean(pt.text()).replace(lb, '').trim() };
  }
  const last = txt($s.find('.last').first());
  if (last) o.footer = last;

  // 本文コンテナ（見出し・POINT以外の最初のかたまり）を探す
  const SKIP = 'eyebrow title lead msg point last blob inner chlead';
  const body = $s.find('.inner').children().filter((i, e) => {
    const cl = ($(e).attr('class') || '').split(/\s+/);
    return !cl.some((c) => SKIP.split(' ').includes(c));
  }).first();

  const $b = body.length ? $(body) : null;
  if (!$b) return o;

  // 表はそのまま表として扱う
  const table = $b.is('table') ? $b : $b.find('table').first();
  if (table.length) {
    o.table = table.find('tr').toArray()
      .map((tr) => $(tr).children().toArray().map((td) => txt(td)))
      .filter((r) => r.some(Boolean));
    return o;
  }

  // それ以外は、直下の子を1枚のカードとして拾う。
  // 子が1〜2個しかなく、その中にさらに複数の項目があるときは一段下りる
  // （左右2カラム構成のページで、全文が1枚のカードに潰れるのを防ぐ）
  // 直下の子を1枚のカードとして拾う。子が1〜2個しかなく、その中に複数の項目が
  // あるときは一段下りる（左右2カラムのページで全文が1枚に潰れるのを防ぐ）
  let els = $b.children().toArray().filter((e) => txt(e).length > 0);
  if (els.length <= 2) {
    const inner = [];
    for (const e of els) {
      const kids = $(e).children().toArray().filter((k) => txt(k).length > 0);
      if (kids.length >= 2) inner.push(...kids); else inner.push(e);
    }
    if (inner.length > els.length) els = inner;
  }
  o.blocks = els.map((e) => {
    const $c = $(e);
    const head = $c.find('h3,h4,.nm,.sc,.t,.w,.wk,.ph,.k,.lb,.dl,.tn').first();
    let title = head.length ? txt(head) : '';
    let rest = clean($c.text());
    if (title && rest.startsWith(title)) rest = rest.slice(title.length).trim();
    if (!title && rest.length < 40) { title = rest; rest = ''; }
    return { title, text: rest };
  });
  if (process.env.DEBUG_H2P) console.log('blocks', o.blocks.length, o.title);
  return o;
}

// ── 描画 ────────────────────────────────────────
const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE';
pres.author = 'AIセミナー';
if (TITLE) pres.title = TITLE;

// 全角1文字 ≒ フォントサイズ(pt) 幅、行送り1.4倍として、枠に収まる最大の文字サイズを選ぶ
function fitSize(chars, w, h, max, min = 7.5) {
  for (let s = max; s >= min; s -= 0.5) {
    const cpl = Math.max(1, Math.floor((w * 72 - 6) / s));
    if (Math.ceil(chars / cpl) * (s * 1.4) / 72 <= h) return s;
  }
  return min;
}

const shadow = () => ({ type: 'outer', color: '9AA8B4', blur: 6, offset: 1, angle: 90, opacity: 0.18 });

function head(slide, o) {
  let y = 0.46;
  if (o.eyebrow) {
    slide.addText(o.eyebrow, { x: M, y, w: CW, h: 0.26, fontSize: 11, bold: true,
      color: o.dark ? C.gold : C.brand, fontFace: FONT, margin: 0 });
    y += 0.3;
  }
  if (o.title) {
    slide.addText(o.title, { x: M, y, w: CW, h: 0.62, fontSize: 27, bold: true,
      color: o.dark ? C.white : C.ink, fontFace: FONT, margin: 0, valign: 'top' });
    y += 0.72;
  }
  if (o.lead) {
    slide.addText(o.lead, { x: M, y, w: CW, h: 0.4, fontSize: 11.5,
      color: o.dark ? 'A8BCCA' : C.mute, fontFace: FONT, margin: 0, valign: 'top' });
    y += 0.5;
  }
  return y + 0.12;
}

function pointBar(slide, o) {
  if (!o.point && !o.footer) return;
  if (o.point) {
    slide.addShape(pres.ShapeType.roundRect, { x: M, y: H - 1.28, w: CW, h: 0.72,
      fill: { color: o.dark ? '1D3347' : C.tint }, line: { color: o.dark ? '1D3347' : C.tint }, rectRadius: 0.09 });
    slide.addText([
      { text: o.point.label + '　', options: { bold: true, color: o.dark ? C.gold : C.brand, fontSize: 10.5 } },
      { text: o.point.text, options: { color: o.dark ? 'C6D6E2' : '2F4356', fontSize: 11.5 } },
    ], { x: M + 0.22, y: H - 1.28, w: CW - 0.44, h: 0.72, fontFace: FONT, valign: 'middle', margin: 0 });
  } else {
    slide.addShape(pres.ShapeType.roundRect, { x: M, y: H - 1.22, w: 7.4, h: 0.66,
      fill: { color: C.gold }, line: { color: C.gold }, rectRadius: 0.09 });
    slide.addText(o.footer, { x: M + 0.22, y: H - 1.22, w: 7.0, h: 0.66, fontSize: 13, bold: true,
      color: '1E1603', fontFace: FONT, valign: 'middle', margin: 0 });
  }
}

function drawCover(slide, o) {
  slide.background = { color: C.ink };
  slide.addShape(pres.ShapeType.ellipse, { x: 10.4, y: -1.9, w: 4.6, h: 4.6, fill: { color: C.brand }, line: { color: C.brand } });
  slide.addShape(pres.ShapeType.ellipse, { x: -1.1, y: 6.0, w: 2.6, h: 2.6, fill: { color: C.accent }, line: { color: C.accent } });
  let y = 1.5;
  if (o.chip) {
    slide.addShape(pres.ShapeType.roundRect, { x: 0.95, y, w: Math.max(2.2, o.chip.length * 0.14), h: 0.42,
      fill: { color: '223448' }, line: { color: '3A4E63' }, rectRadius: 0.2 });
    slide.addText(o.chip, { x: 0.95, y, w: Math.max(2.2, o.chip.length * 0.14), h: 0.42, fontSize: 10.5,
      bold: true, color: 'A9CDE8', fontFace: FONT, align: 'center', valign: 'middle', margin: 0 });
    y += 0.72;
  }
  if (o.kicker) { slide.addText(o.kicker, { x: 0.95, y, w: 10.5, h: 0.42, fontSize: 16, bold: true, color: 'D7E8F4', fontFace: FONT, margin: 0 }); y += 0.5; }
  slide.addText(o.title, { x: 0.95, y, w: 10.6, h: 1.7, fontSize: 40, bold: true, color: C.white, fontFace: FONT, margin: 0, valign: 'top' });
  y += 1.85;
  if (o.sub) slide.addText(o.sub, { x: 0.95, y, w: 10.6, h: 0.6, fontSize: 12.5, color: '8FA2B2', fontFace: FONT, margin: 0 });
  if (o.meta.length) slide.addText(o.meta.join('　　'), { x: 0.95, y: H - 1.0, w: 11.4, h: 0.4, fontSize: 10.5, color: '8093A5', fontFace: FONT, margin: 0 });
}

function drawSection(slide, o) {
  slide.background = { color: C.ink };
  slide.addShape(pres.ShapeType.ellipse, { x: 10.7, y: -1.7, w: 4.2, h: 4.2, fill: { color: C.brand }, line: { color: C.brand } });
  slide.addText(o.num, { x: M, y: 1.55, w: 3, h: 1.3, fontSize: 60, bold: true, color: C.gold, fontFace: FONT, margin: 0 });
  slide.addText(o.title, { x: M, y: 2.95, w: 11.5, h: 0.9, fontSize: 32, bold: true, color: C.white, fontFace: FONT, margin: 0 });
  if (o.lead) slide.addText(o.lead, { x: M, y: 3.95, w: 11.5, h: 0.5, fontSize: 12, color: '8CA1B2', fontFace: FONT, margin: 0 });
  let x = M, y = 4.8;
  for (const c of o.chips) {
    const w = Math.min(3.6, 0.42 + c.length * 0.155);
    if (x + w > W - M) { x = M; y += 0.56; }
    slide.addShape(pres.ShapeType.roundRect, { x, y, w, h: 0.44, fill: { color: '22384C' }, line: { color: '2E4761' }, rectRadius: 0.22 });
    slide.addText(c, { x, y, w, h: 0.44, fontSize: 10.5, color: 'BDD3E2', fontFace: FONT, align: 'center', valign: 'middle', margin: 0 });
    x += w + 0.14;
  }
}

function drawTable(slide, o, top) {
  const rows = o.table;
  const bottom = (o.point || o.footer) ? H - 1.45 : H - 0.55;
  const avail = bottom - top;
  const rh = Math.min(0.52, avail / rows.length);
  const cols = Math.max(...rows.map((r) => r.length));
  const first = Math.min(3.1, CW * 0.28);
  const rest = (CW - first) / (cols - 1 || 1);
  rows.forEach((r, i) => {
    const y = top + i * rh;
    r.forEach((cell, j) => {
      const x = M + (j === 0 ? 0 : first + (j - 1) * rest);
      const w = j === 0 ? first : rest;
      const isHead = i === 0;
      slide.addShape(pres.ShapeType.roundRect, { x: x + 0.03, y: y + 0.03, w: w - 0.06, h: rh - 0.06,
        fill: { color: isHead ? C.ink : (j === 0 ? 'F7F9FB' : 'FAFCFD') },
        line: { color: isHead ? C.ink : C.line }, rectRadius: 0.06 });
      slide.addText(cell, { x: x + 0.13, y: y + 0.03, w: w - 0.26, h: rh - 0.06,
        fontSize: Math.max(8.5, Math.min(10.5, 10.5 - rows.length * 0.15)),
        bold: isHead || j === 0, color: isHead ? C.white : (j === 0 ? C.ink : '5C6E7C'),
        fontFace: FONT, valign: 'middle', margin: 0 });
    });
  });
}

function drawRows(slide, o, top) {
  const bottom = (o.point || o.footer) ? H - 1.45 : H - 0.55;
  const gap = 0.1;
  const n = o.blocks.length;
  const rh = Math.min(1.05, (bottom - top - gap * (n - 1)) / n);
  const lw = 1.25;
  o.blocks.forEach((b, i) => {
    const y = top + i * (rh + gap);
    slide.addShape(pres.ShapeType.roundRect, { x: M, y, w: CW, h: rh,
      fill: { color: o.dark ? '1B3145' : 'F8FAFC' },
      line: { color: o.dark ? '27405A' : C.line }, rectRadius: 0.08 });
    const bodyPt = fitSize(b.text.length || b.title.length,
      b.text ? CW - lw - 0.5 : CW - 0.36, rh - 0.08, 11);
    if (!b.text) {
      // 見出しだけの行（注記など）は、ラベル欄に押し込めず全幅で流す
      slide.addText(b.title, { x: M + 0.18, y, w: CW - 0.36, h: rh, fontSize: bodyPt,
        color: o.dark ? 'C6D6E2' : '4A5C68', fontFace: FONT, valign: 'middle', margin: 0,
        lineSpacingMultiple: 1.2 });
      return;
    }
    slide.addText(b.title, { x: M + 0.18, y, w: lw, h: rh,
      fontSize: Math.max(8.5, Math.min(10.5, 10.5 - Math.max(0, n - 8) * 0.4)), bold: true,
      color: o.dark ? C.gold : C.brandD, fontFace: FONT, valign: 'middle', margin: 0 });
    slide.addText(b.text, { x: M + lw + 0.28, y, w: CW - lw - 0.5, h: rh, fontSize: bodyPt,
      color: o.dark ? 'C6D6E2' : '4A5C68', fontFace: FONT, valign: 'middle', margin: 0,
      lineSpacingMultiple: 1.2 });
  });
}

function drawBlocks(slide, o, top) {
  const n = o.blocks.length;
  if (!n) return;
  // 短いラベル＋長い本文が並ぶページは、行レイアウトのほうが読みやすい
  const EL7 = ['指示', '背景', '目的', '制約', '出力形式', '参考資料', '評価基準'];
  const isPrompt = o.blocks.filter((b) => EL7.includes(b.title)).length >= 4;
  const rowish = isPrompt || n >= 3 && n <= 12
    && o.blocks.filter((b) => b.title && b.title.length <= 10).length >= n - 1
    && o.blocks.filter((b) => b.text.length > 24).length >= n - 2;
  if (rowish) return drawRows(slide, o, top);
  const bottom = (o.point || o.footer) ? H - 1.45 : H - 0.55;
  const avail = bottom - top;
  // 枚数に応じて、横並び / 2列 / 縦積み を選ぶ
  const avg = o.blocks.reduce((a, b) => a + b.text.length, 0) / n;
  let cols;
  if (n <= 2) cols = n;
  else if (n <= 4) cols = avg > 80 ? 2 : n;
  else if (n <= 8) cols = avg > 80 ? 2 : 4;
  else if (n <= 12) cols = 3;
  else cols = 4;
  const rowsN = Math.ceil(n / cols);
  const gap = 0.16;
  const cw = (CW - gap * (cols - 1)) / cols;
  const ch = Math.min(2.6, (avail - gap * (rowsN - 1)) / rowsN);
  o.blocks.forEach((b, i) => {
    const r = Math.floor(i / cols), c = i % cols;
    const x = M + c * (cw + gap), y = top + r * (ch + gap);
    slide.addShape(pres.ShapeType.roundRect, { x, y, w: cw, h: ch,
      fill: { color: o.dark ? '1B3145' : C.card },
      line: { color: o.dark ? '27405A' : C.line }, rectRadius: 0.1,
      ...(o.dark ? {} : { shadow: shadow() }) });
    const bs = fitSize(b.title.length * 1.9 + b.text.length, cw - 0.4, ch - 0.34, 11.5);
    const ts = Math.min(13, bs + 1.5);
    const runs = [];
    if (b.title) runs.push({ text: b.title, options: { bold: true, fontSize: ts, color: o.dark ? C.white : C.ink, breakLine: !!b.text } });
    if (b.text) runs.push({ text: b.text, options: { fontSize: bs, color: o.dark ? 'A8BCCA' : '6B7C89' } });
    slide.addText(runs, { x: x + 0.2, y: y + 0.16, w: cw - 0.4, h: ch - 0.32,
      fontFace: FONT, valign: 'top', margin: 0, lineSpacingMultiple: 1.25 });
  });
}

// ── 出力 ────────────────────────────────────────
const sections = $('section.slide').toArray();
sections.forEach((sec, i) => {
  const o = parseSlide(sec);
  const slide = pres.addSlide();
  if (o.kind === 'cover') { drawCover(slide, o); return; }
  if (o.kind === 'section') { drawSection(slide, o); return; }
  if (o.dark) slide.background = { color: C.ink };
  const top = head(slide, o);
  if (o.table) drawTable(slide, o, top); else drawBlocks(slide, o, top);
  pointBar(slide, o);
  slide.addNotes(`元資料 ${path.basename(SRC)} の ${i + 1} ページ目。レイアウトは編集しやすい形に組み直しています。`);
});

pres.writeFile({ fileName: OUT }).then(() => console.log(`wrote ${OUT}（${sections.length}枚）`));
