// スライドHTMLを 1280x720 (16:9) のPDFに書き出すスクリプト
//   node deepseek/build.js
const { chromium } = require('playwright');
const path = require('path');

const SRC = path.join(__dirname, 'slides.html');
const OUT = path.join(__dirname, 'AIを使って成果を出せる人の条件.pdf');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto('file://' + SRC, { waitUntil: 'networkidle' });
  await page.emulateMedia({ media: 'print' });
  await page.pdf({
    path: OUT,
    width: '1280px',
    height: '720px',
    printBackground: true,
    margin: { top: 0, right: 0, bottom: 0, left: 0 },
  });
  await browser.close();
  console.log('wrote', OUT);
})();
