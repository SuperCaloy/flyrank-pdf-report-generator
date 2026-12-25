import path from 'node:path';
import fs from 'node:fs';
import { chromium } from 'playwright';

export async function renderPdf(html, outputPath) {
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load' });
    await page.pdf({
      path: outputPath,
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate:
        '<div style="width:100%;font-size:8px;color:#64748b;text-align:right;padding:0 14mm;">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
      margin: {
        top: '14mm',
        right: '12mm',
        bottom: '16mm',
        left: '12mm',
      },
    });
  } finally {
    await browser.close();
  }
}
