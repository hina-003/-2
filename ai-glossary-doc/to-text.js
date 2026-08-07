// src/*.html から、コピペ用のテキスト版（Markdown）を書き出す
//   node ai-glossary-doc/to-text.js
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, 'src');
const PARTS = ['a-head','b-ch2-3','c-ch4-5','d-ch6-7','e-ch8-10','f-tail'];
const body = PARTS.map(p => fs.readFileSync(path.join(SRC,p+'.html'),'utf8')).join('\n');

// ソースの改行に由来する、全角文字どうしのあいだの空白は詰める
const dropCjkSpace = s => { let p; do { p = s; s = s.replace(/([^\x00-\x7F]) ([^\x00-\x7F])/g, '$1$2'); } while (s !== p); return s; };
const txt = s => dropCjkSpace(s.replace(/<br\s*\/?>/g,' ').replace(/<[^>]+>/g,'')
  .replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>')
  .replace(/\s+/g,' ').trim());

const out = [];
out.push('# AI用語ハンドブック');
out.push('');
out.push('基礎から技術用語まで、仕事で出会う言葉を一冊に。全123語／10章＋付録2種。');
out.push('難易度は ［基礎］全員が知っておきたい語／［実務］導入・運用の判断に関わる語／［技術］開発者や技術記事で出会う語。');
out.push('');

let n = 0;
// 章と用語を出現順に処理する
const re = /<h2 class="ch"><span class="no">(.*?)<\/span>(.*?)<span class="cnt">(.*?)<\/span><\/h2>\s*<p class="chlead">([\s\S]*?)<\/p>|<div class="t" data-yomi="[^"]*">([\s\S]*?)<\/div>/g;
for (let m; (m = re.exec(body)); ) {
  if (m[1]) {
    out.push('', '---', '', `## ${txt(m[1])} ${txt(m[2])}（${txt(m[3])}）`, '', txt(m[4]), '');
    continue;
  }
  const e = m[5];
  const h = /<h3>([\s\S]*?)<\/h3>/.exec(e)[1];
  const name = txt(h.replace(/<span[^>]*>[\s\S]*?<\/span>/g,''));
  const sub = (/<span class="sub">([\s\S]*?)<\/span>/.exec(h)||[,''])[1];
  const lv = txt((/<span class="lv[^"]*">([\s\S]*?)<\/span>/.exec(h)||[,''])[1]);
  out.push(`### ${String(++n).padStart(3,'0')}. ${name}${sub?`｜${txt(sub)}`:''}　［${lv}］`);
  out.push(`**${txt((/<p class="dl">([\s\S]*?)<\/p>/.exec(e)||[,''])[1])}**`);
  out.push('');
  for (const p of e.matchAll(/<p>([\s\S]*?)<\/p>/g)) out.push(txt(p[1]), '');
  for (const p of e.matchAll(/<p class="(fld|frm)">([\s\S]*?)<\/p>/g)) {
    const b = txt((/<b>([\s\S]*?)<\/b>/.exec(p[2])||[,''])[1]);
    out.push(`- **${b}**：${txt(p[2].replace(/<b>[\s\S]*?<\/b>/,''))}`);
  }
  const rel = /<p class="rel">([\s\S]*?)<\/p>/.exec(e);
  if (rel) out.push(`- 関連：${txt(rel[1].replace(/<b>[\s\S]*?<\/b>/,''))}`);
  out.push('');
}

// 付録A 略語早見表
out.push('', '---', '', '## 付録A　略語早見表', '');
out.push('| 略語 | 正式名称 | ひとことで |', '|---|---|---|');
const tbl = /<table class="abbr">([\s\S]*?)<\/table>/.exec(body)[1];
for (const r of tbl.matchAll(/<tr><td class="a">([\s\S]*?)<\/td><td class="f">([\s\S]*?)<\/td><td>([\s\S]*?)<\/td><\/tr>/g))
  out.push(`| ${txt(r[1])} | ${txt(r[2])} | ${txt(r[3])} |`);
out.push('');

const md = out.join('\n').replace(/\n{3,}/g,'\n\n');
fs.writeFileSync(path.join(__dirname,'AI用語ハンドブック.md'), md);

// Word やメールに貼る用に、Markdown記号を記号見出しへ置き換えた版も出す
const plain = md.split('\n').map(l => {
  if (l.trim() === '---') return '─'.repeat(46);
  let m;
  if ((m = /^# (.+)$/.exec(l))) return `『${m[1]}』`;
  if ((m = /^## (.+)$/.exec(l))) return `\n${'='.repeat(46)}\n【${m[1]}】\n${'='.repeat(46)}`;
  if ((m = /^### (.+)$/.exec(l))) return `■ ${m[1]}`;
  return l.replace(/^\*\*(.+)\*\*$/, '▼ $1')
          .replace(/^- \*\*(.+?)\*\*：/, '　◇ $1：')
          .replace(/^- 関連：/, '　→ 関連：')
          .replace(/\*\*/g, '');
}).join('\n').replace(/\n{3,}/g,'\n\n');
fs.writeFileSync(path.join(__dirname,'AI用語ハンドブック.txt'), plain);

// 用語名と「一言でいうと」だけを抜いた一覧。掲示や配布メールにそのまま貼る用
const list = [];
for (const m of md.matchAll(/^### \d+\. (.+?)(?:｜.*?)?　［.+?］\n\*\*(.+?)\*\*$/gm))
  list.push(`・${m[1]}\n${m[2]}`);
fs.writeFileSync(path.join(__dirname,'用語一覧.txt'), list.join('\n\n') + '\n');

console.log('用語', n, '／md', md.length, '／txt', plain.length, '／一覧', list.length, '語');
