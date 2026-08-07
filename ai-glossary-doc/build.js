// AI用語ハンドブックを A4 PDF に書き出すスクリプト
//   NODE_PATH=/opt/node22/lib/node_modules node ai-glossary-doc/build.js
//
// src/ 配下の断片を結合し、目次と索引をページ番号つきで自動生成する。
// ページ番号は確定させるために2回レンダリングする（1回目で位置を測り、2回目で埋める）。
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const SRC = path.join(__dirname, 'src');
const HTML = path.join(__dirname, 'handbook.html');
const OUT = path.join(__dirname, 'AI用語ハンドブック.pdf');
const PARTS = ['a-head', 'b-ch2-3', 'c-ch4-5', 'd-ch6-7', 'e-ch8-10', 'f-tail'];

const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const squash = (s) => s.replace(/\s+/g, '');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// ページ番号の差し込み口。1回目は 00 のまま出力し、2回目に実ページへ置換する。
// 桁数が変わるとレイアウトがずれるため、番号は常に2桁で描画する。
const slot = (key) => `<span class="pg" data-k="${key}">00</span>`;
const slotIdx = (key) => `<span class="p" data-k="${key}">00</span>`;

// ---------- 五十音の行分け ----------
const ROWS = [
  ['あ行', 'アイウエオ'], ['か行', 'カキクケコ'], ['さ行', 'サシスセソ'],
  ['た行', 'タチツテト'], ['な行', 'ナニヌネノ'], ['は行', 'ハヒフヘホ'],
  ['ま行', 'マミムメモ'], ['や行', 'ヤユヨ'], ['ら行', 'ラリルレロ'], ['わ行', 'ワヲン'],
];
const rowOf = (yomi) => {
  const c = yomi[0];
  const hit = ROWS.find(([, set]) => set.includes(c));
  return hit ? hit[0] : 'その他';
};

// ---------- 断片の結合と抽出 ----------
const body = PARTS.map((p) => fs.readFileSync(path.join(SRC, p + '.html'), 'utf8')).join('\n');

const chapters = [];
const chRe = /<h2 class="ch"><span class="no">(.*?)<\/span>(.*?)<span class="cnt">(.*?)<\/span><\/h2>\s*<p class="chlead">([\s\S]*?)<\/p>/g;
for (let m; (m = chRe.exec(body)); ) {
  chapters.push({ no: strip(m[1]), name: strip(m[2]), cnt: strip(m[3]), probe: squash(strip(m[4])).slice(0, 14) });
}

const terms = [];
const tRe = /<div class="t" data-yomi="([^"]+)">\s*<h3>([\s\S]*?)<\/h3>\s*<p class="dl">([\s\S]*?)<\/p>/g;
for (let m; (m = tRe.exec(body)); ) {
  const name = strip(m[2].replace(/<span[^>]*>[\s\S]*?<\/span>/g, ''));
  terms.push({ yomi: m[1], name, probe: squash(strip(m[3])).slice(0, 14) });
}
console.log(`章 ${chapters.length} / 用語 ${terms.length}`);

// 重複した目印があるとページ特定を誤るため、先に検出しておく
const dup = terms.map((t) => t.probe).filter((p, i, a) => a.indexOf(p) !== i);
if (dup.length) throw new Error('用語の目印が重複しています: ' + dup.join(', '));

// ---------- 目次 ----------
const tocRows = [
  { key: 'front:intro', no: '巻頭', nm: 'はじめに ── この資料の使い方', ds: '凡例と難易度表示について', probe: squash('AIの話がむずかしく感じる原因') },
  ...chapters.map((c, i) => ({
    key: 'ch:' + i, no: c.no.replace('第', '').replace('章', ''), nm: c.name, ds: c.cnt, probe: c.probe, main: true,
  })),
  { key: 'back:a', no: '付録A', nm: '略語早見表', ds: '28語・アルファベット順', probe: squash('会議や提案書で略語のまま') },
  { key: 'back:b', no: '付録B', nm: '用語索引', ds: `全${terms.length}語・五十音順`, probe: '__INDEXLEAD__' },
  { key: 'back:c', no: '巻末', nm: 'この資料について', ds: '収録内容と用語の選定基準', probe: squash('全123語／10章') },
];
const tocHtml = `<h2 class="plain">目次</h2>
<div class="toc">
${tocRows.map((r) => `  <div class="row${r.main ? '' : ' sub'}"><span class="no">${r.no}</span><span class="nm">${esc(r.nm)}</span><span class="ds">${esc(r.ds)}</span><span class="dots"></span>${slot(r.key)}</div>`).join('\n')}
</div>`;

// ---------- 索引 ----------
const sorted = [...terms].sort((a, b) => (a.yomi < b.yomi ? -1 : a.yomi > b.yomi ? 1 : 0));
let idxHtml = `<h2 class="plain">付録B　用語索引</h2>
<p class="chlead">全${terms.length}語を五十音順に並べています。数字は掲載ページです。</p>
<div class="idx">`;
let cur = null;
for (const t of sorted) {
  const r = rowOf(t.yomi);
  if (r !== cur) { idxHtml += `\n<div class="hd">${r}</div>`; cur = r; }
  idxHtml += `\n<span class="e">${esc(t.name)}${slotIdx('t:' + t.probe)}</span>`;
}
idxHtml += '\n</div>';

fs.writeFileSync(HTML, body.replace('<!--TOC-->', tocHtml).replace('<!--INDEX-->', idxHtml));

// ---------- 描画 ----------
async function render() {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('file://' + HTML, { waitUntil: 'networkidle' });
  await page.emulateMedia({ media: 'print' });
  await page.pdf({
    path: OUT, format: 'A4', printBackground: true, displayHeaderFooter: true,
    headerTemplate: '<div></div>',
    footerTemplate:
      '<div style="width:100%;padding:0 17mm;font-size:8pt;color:#9AA0BC;' +
      'font-family:sans-serif;text-align:center"><span class="pageNumber"></span></div>',
    margin: { top: '19mm', right: '17mm', bottom: '16mm', left: '17mm' },
  });
  await browser.close();
}

(async () => {
  await render();

  // 1回目の出力から、各目印が何ページ目にあるかを読み取る
  const pages = execFileSync('pdftotext', [OUT, '-']).toString().split('\f').map(squash);
  const findPage = (probe) => {
    const i = pages.findIndex((p) => p.includes(probe));
    return i < 0 ? null : i + 1;
  };
  const indexLead = squash(`全${terms.length}語を五十音順に並べています`);

  let html = fs.readFileSync(HTML, 'utf8');
  let missing = 0;
  html = html.replace(/<span class="(pg|p)" data-k="([^"]*)">00<\/span>/g, (all, cls, key) => {
    const probe = key === 'back:b' ? indexLead
      : key.startsWith('t:') ? key.slice(2)
      : tocRows.find((r) => r.key === key).probe;
    const n = findPage(probe);
    if (n === null) { missing++; return all; }
    return `<span class="${cls}" data-k="${key}">${n}</span>`;
  });
  if (missing) console.warn(`ページ番号を特定できなかった項目: ${missing}件`);
  fs.writeFileSync(HTML, html);

  // 2回目。番号は2桁固定で描いているのでページ割りは1回目と変わらない
  await render();
  const total = execFileSync('pdfinfo', [OUT]).toString().match(/Pages:\s+(\d+)/)[1];
  console.log(`wrote ${OUT} (${total}ページ)`);
})();
