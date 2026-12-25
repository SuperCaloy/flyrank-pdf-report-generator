import fs from 'node:fs';
import path from 'node:path';
import { openDatabase, DEFAULT_REPORTS_DIR } from '../src/db.js';
import { seedOrders } from '../src/seed.js';
import { getReportData } from '../src/queries.js';
import { renderReportHtml } from '../src/template.js';
import { renderPdf } from '../src/pdf.js';

const db = openDatabase();
try {
  const count = Number(db.prepare('SELECT COUNT(*) AS count FROM orders').get().count);
  if (count === 0) {
    seedOrders(db);
  }
  const reportData = getReportData(db, { days: 7 });
  const html = renderReportHtml(reportData);
  const outputPath = path.join(DEFAULT_REPORTS_DIR, 'test.pdf');
  await renderPdf(html, outputPath);
  const bytes = fs.readFileSync(outputPath);
  const header = bytes.subarray(0, 8).toString('ascii');
  const pageMatches = bytes.toString('latin1').match(/\/Type\s*\/Page\b/g) || [];
  console.log(`Rendered ${outputPath} (${bytes.length} bytes, header: ${header.trim()}, pages: ${pageMatches.length})`);
} finally {
  db.close();
}
