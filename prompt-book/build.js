// prompts.js から「プロンプト集」のスライド資料（HTML→PDF）とテキスト版を生成する。
//   node prompt-book/build.js
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { cats, items } = require('./prompts');

const OUT_HTML = path.join(__dirname, 'slides.html');
const OUT_PDF = path.join(__dirname, 'プロンプト集（資料版）.pdf');
const OUT_TXT = path.join(__dirname, 'プロンプト集.txt');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const ORDER = ['背景', '目的', '制約', '出力形式', '参考資料', '評価基準'];
const no = (i) => String(i + 1).padStart(2, '0');

// ───────── テキスト版 ─────────
function buildTxt() {
  const L = [];
  const bar = (c, n) => c.repeat(n);
  L.push(bar('═', 40), 'プロンプト集（コピペ用）',
    'すべて7要素（指示／背景／目的／制約／出力形式／参考資料／評価基準）で組んであります', bar('═', 40), '',
    '【使い方】',
    '・〔　〕の中を自分の状況に置き換えてください。',
    '・資料が必要なプロンプトは、必ずファイルを添付してから送ってください。',
    '・不要な行は消して構いません。特に背景と目的は、書くほど精度が上がります。',
    '・うまくいったものは、そのままテンプレートとして保存しておくと次から速くなります。', '');
  for (const c of cats) {
    L.push('', bar('─', 40), `${c.id}．${c.name}`, bar('─', 40), '');
    items.forEach((it, i) => {
      if (it.cat !== c.id) return;
      L.push(`──[ ${no(i)} ] ${it.title} ────────────`, '', it.body, '');
      for (const k of ORDER) if (it.el[k]) L.push(`${k}：${it.el[k]}`);
      if (it.note) L.push('', `※${it.note}`);
      L.push('', '');
    });
  }
  L.push(bar('═', 40), '【最後に】',
    'どのプロンプトでも、返ってきた答えに一言だけ足すと質が上がります。', '',
    '　「この案のいちばん弱いところはどこですか」',
    '　「この中で、事実確認が必要な箇所を挙げてください」',
    '　「前提として置いた仮定を教えてください」', '',
    'そして、AIの出力を社外に出す前には、数字・固有名詞・法令・出典の4つを',
    '必ず一次情報で確認してください。', bar('═', 40));
  fs.writeFileSync(OUT_TXT, L.join('\n').replace(/\n{3,}/g, '\n\n') + '\n');
}

// ───────── スライド版 ─────────
const CSS = fs.readFileSync(path.join(__dirname, 'style.css'), 'utf8');

function promptSlide(it, i) {
  const cat = cats.find((c) => c.id === it.cat);
  const rows = ORDER.filter((k) => it.el[k])
    .map((k) => `<div class="pl"><div class="k">${k}</div><div class="v">${esc(it.el[k])}</div></div>`)
    .join('\n');
  const vars = (it.body + Object.values(it.el).join('')).match(/〔[^〕]*〕/g) || [];
  const uniq = [...new Set(vars)].slice(0, 6);
  return `
<section class="slide light">
  <div class="blob blob-a"></div><div class="blob blob-b"></div>
  <div class="inner">
    <div class="eyebrow">${cat.id}．${esc(cat.name)}</div>
    <h1 class="title"><span class="pno">${no(i)}</span>${esc(it.title)}</h1>
    <div class="lead">使いどころ：${esc(it.use)}</div>
    <div class="pgrid">
      <div class="pbox">
        <div class="pl head"><div class="k">指示</div><div class="v">${esc(it.body).replace(/\n/g, '<br>')}</div></div>
        ${rows}
      </div>
      <div class="side">
        <div class="sbox">
          <div class="lb">差し替えるところ</div>
          ${uniq.map((v) => `<span class="vr">${esc(v)}</span>`).join('')}
        </div>
        ${it.note ? `<div class="warn">${esc(it.note)}</div>` : ''}
        <div class="use7">
          <div class="lb">使っている要素</div>
          <div class="dots">${['指示', ...ORDER].map((k) => `<span class="${k === '指示' || it.el[k] ? 'on' : ''}">${k}</span>`).join('')}</div>
        </div>
      </div>
    </div>
  </div>
</section>`;
}

function buildHtml() {
  const idx = cats.map((c) => `
      <div class="ic">
        <div class="ih">${c.id}．${esc(c.name)}</div>
        <div class="il">${esc(c.lead)}</div>
        ${items.map((it, i) => (it.cat === c.id
          ? `<div class="ii"><span class="n">${no(i)}</span>${esc(it.title)}</div>` : '')).join('')}
      </div>`).join('');

  const slides = `
<section class="slide dark cover">
  <div class="blob blob-1"></div><div class="blob blob-2"></div><div class="blob blob-3"></div>
  <div class="mark"><svg viewBox="0 0 24 24"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15.5H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M8 7.5h7M8 11h4.5M8 14.5h6"/></svg></div>
  <div class="inner">
    <span class="chip-top">AIセミナー 実践編 別冊</span>
    <div class="kicker">そのまま使えて、崩して応用できる</div>
    <h1>プロンプト集<span>24</span></h1>
    <div class="sub">すべて7要素で組んであります。〔　〕を差し替えるだけで使えます。</div>
  </div>
</section>

<section class="slide light">
  <div class="blob blob-a"></div><div class="blob blob-b"></div>
  <div class="inner">
    <div class="eyebrow">使い方</div>
    <h1 class="title">3つのルールだけ守ってください</h1>
    <div class="lead">この3つを外すと、どんなに良い文例でも精度が出ません</div>
    <div class="grid3">
      <div class="card"><div class="ico">1</div><h3>〔　〕を必ず埋める</h3>
        <p>ここが空のままだと、AIは一般論で埋めます。<br>面倒でも、自分の状況を書くのがいちばんの近道です</p></div>
      <div class="card"><div class="ico gold">2</div><h3>資料は添付してから送る</h3>
        <p>「参考資料」がある回は、必ずファイルを添付。<br>記憶だけで答えさせると、作り話が混ざります</p></div>
      <div class="card"><div class="ico alt">3</div><h3>いらない行は消してよい</h3>
        <p>全部を使う必要はありません。<br>ただし「目的」と「評価基準」は、残すほど質が上がります</p></div>
    </div>
    <div class="point"><b>7要素</b>指示／背景／目的／制約／出力形式／参考資料／評価基準　── 詳しくは本編『プロンプト設計の教科書』をご覧ください</div>
  </div>
</section>

<section class="slide light">
  <div class="blob blob-a"></div><div class="blob blob-b"></div>
  <div class="inner">
    <div class="eyebrow">目次</div>
    <h1 class="title">6分類・全24本</h1>
    <div class="lead">仕事の場面から引けるように並べています</div>
    <div class="idx">${idx}</div>
  </div>
</section>
${items.map(promptSlide).join('\n')}

<section class="slide dark close">
  <div class="blob blob-1"></div><div class="blob blob-2"></div><div class="blob blob-3"></div>
  <div class="inner">
    <div class="eyebrow" style="color:var(--gold)">最後に</div>
    <h1 class="title" style="color:#fff">返ってきた答えに、あと一言</h1>
    <div class="msg">この3つのどれかを足すだけで、初回の答えが一段仕上がります。</div>
    <div class="g3">
      <div class="box"><h4>弱点を聞く</h4><p>「この案のいちばん弱いところはどこですか」</p></div>
      <div class="box"><h4>確認箇所を聞く</h4><p>「この中で、事実確認が必要な箇所を挙げてください」</p></div>
      <div class="box"><h4>前提を聞く</h4><p>「前提として置いた仮定を教えてください」</p></div>
    </div>
    <div class="last">社外に出す前に、数字・固有名詞・法令・出典は一次情報で確認を。</div>
  </div>
</section>`;

  fs.writeFileSync(OUT_HTML,
    `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8">
<title>プロンプト集（資料版）</title><style>${CSS}</style></head><body>${slides}</body></html>`);
}

(async () => {
  buildTxt();
  buildHtml();
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto('file://' + OUT_HTML, { waitUntil: 'networkidle' });
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: OUT_PDF, width: '1280px', height: '720px', printBackground: true,
    margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  await browser.close();
  console.log(`wrote ${OUT_PDF} / ${OUT_TXT}（${items.length}本）`);
})();
