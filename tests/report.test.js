import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

import { openDatabase } from '../src/db.js';
import { seedOrders } from '../src/seed.js';
import { getReportData } from '../src/queries.js';
import { renderReportHtml } from '../src/template.js';
import { createApp } from '../src/app.js';

function createTempEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pdf-report-test-'));
  const dbPath = path.join(dir, 'report.db');
  const reportsDir = path.join(dir, 'reports');
  fs.mkdirSync(reportsDir, { recursive: true });
  return { dir, dbPath, reportsDir };
}

function startTestServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${address.port}`,
      });
    });
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(resolve));
}

test('seedOrders is idempotent and inserts exactly 200 orders', () => {
  const { dir, dbPath } = createTempEnv();
  const db = openDatabase(dbPath);
  try {
    const first = seedOrders(db, { today: '2026-12-25' });
    const second = seedOrders(db, { today: '2026-12-25' });
    const row = db.prepare('SELECT COUNT(*) AS count FROM orders').get();
    assert.equal(first.inserted, 200);
    assert.equal(second.inserted, 200);
    assert.equal(row.count, 200);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('getReportData returns totals, top 5 products, orders per day, and full orders', () => {
  const { dir, dbPath } = createTempEnv();
  const db = openDatabase(dbPath);
  try {
    seedOrders(db, { today: '2026-12-25' });
    const data = getReportData(db, { days: 7, today: '2026-12-25' });

    assert.equal(data.generatedAt, '2026-12-25');
    assert.equal(data.days, 7);
    assert.equal(data.totalOrders, 200);
    assert.ok(data.totalRevenue > 0);
    assert.equal(data.topProducts.length, 5);
    assert.ok(data.topProducts[0].revenue <= data.totalRevenue);

    for (let i = 1; i < data.topProducts.length; i += 1) {
      assert.ok(data.topProducts[i - 1].revenue >= data.topProducts[i].revenue);
    }

    assert.ok(data.ordersPerDay.length >= 1 && data.ordersPerDay.length <= 7);
    assert.equal(data.orders.length, 200);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('getReportData clamps days parameter between 1 and 30', () => {
  const { dir, dbPath } = createTempEnv();
  const db = openDatabase(dbPath);
  try {
    seedOrders(db, { today: '2026-12-25' });
    assert.equal(getReportData(db, { days: 0, today: '2026-12-25' }).days, 1);
    assert.equal(getReportData(db, { days: 99, today: '2026-12-25' }).days, 30);
    assert.equal(getReportData(db, { days: 'invalid', today: '2026-12-25' }).days, 7);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('renderReportHtml includes print CSS, repeating thead, and escapes HTML', () => {
  const html = renderReportHtml({
    generatedAt: '2026-12-25',
    days: 7,
    totalOrders: 1,
    totalRevenue: 49.5,
    topProducts: [{ product: '<script>alert(1)</script>', orderCount: 1, revenue: 49.5 }],
    ordersPerDay: [{ day: '2026-12-25', orderCount: 1, revenue: 49.5 }],
    orders: [
      {
        id: 1,
        customer: 'Alice & Co',
        product: '<script>alert(1)</script>',
        amount: 49.5,
        created_at: '2026-12-25',
      },
    ],
  });

  assert.match(html, /break-inside:\s*avoid/i);
  assert.match(html, /<thead>/i);
  assert.match(html, /2026-12-25/);
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('Alice &amp; Co'));
});

test('API lifecycle: health, stats, idempotent POST, force POST, concurrent POST, list, 404, file download', async () => {
  const { dir, dbPath, reportsDir } = createTempEnv();
  const db = openDatabase(dbPath);
  seedOrders(db, { today: '2026-12-25' });

  let renderCalls = 0;
  const fakeRenderPdf = async (_html, outputPath) => {
    renderCalls += 1;
    await new Promise((r) => setTimeout(r, 30));
    fs.writeFileSync(outputPath, `%PDF-1.4\n%fake-pdf-${renderCalls}\n%%EOF\n`);
  };

  const app = createApp({
    db,
    reportsDir,
    renderPdf: fakeRenderPdf,
    getToday: () => '2026-12-25',
  });
  const { server, baseUrl } = await startTestServer(app);

  try {
    // Health
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    assert.deepEqual(await healthRes.json(), { status: 'ok' });

    // Stats (no full orders payload)
    const statsRes = await fetch(`${baseUrl}/api/stats?days=14`);
    assert.equal(statsRes.status, 200);
    const stats = await statsRes.json();
    assert.equal(stats.days, 14);
    assert.equal(stats.totalOrders, 200);
    assert.equal(stats.orders, undefined);

    // Unknown and invalid report IDs -> 404
    assert.equal((await fetch(`${baseUrl}/reports/999`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/reports/abc`)).status, 404);

    // Two concurrent POST /reports -> same id, one render, one file
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/reports`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }),
      fetch(`${baseUrl}/reports`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }),
    ]);
    const b1 = await r1.json();
    const b2 = await r2.json();
    assert.equal(b1.id, b2.id);
    assert.equal(renderCalls, 1);
    assert.deepEqual([r1.status, r2.status].sort(), [200, 201]);
    assert.equal(b1.file, `/reports/${b1.id}/file`);
    assert.equal(fs.readdirSync(reportsDir).length, 1);

    // Sequential duplicate POST -> 200 reused: true
    const dupRes = await fetch(`${baseUrl}/reports`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    assert.equal(dupRes.status, 200);
    const dupBody = await dupRes.json();
    assert.equal(dupBody.id, b1.id);
    assert.equal(dupBody.reused, true);
    assert.equal(renderCalls, 1);

    // GET /reports/:id metadata
    const metaRes = await fetch(`${baseUrl}/reports/${b1.id}`);
    assert.equal(metaRes.status, 200);
    const meta = await metaRes.json();
    assert.equal(meta.id, b1.id);
    assert.equal(meta.file, `/reports/${b1.id}/file`);
    assert.equal(meta.path, undefined);

    // GET /reports/:id/file serves PDF bytes
    const fileRes = await fetch(`${baseUrl}${b1.file}`);
    assert.equal(fileRes.status, 200);
    assert.equal(fileRes.headers.get('content-type'), 'application/pdf');
    const fileText = await fileRes.text();
    assert.ok(fileText.startsWith('%PDF-1.4'));

    // Force new report -> 201, new id, second file
    const forceRes = await fetch(`${baseUrl}/reports`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ force: true, days: 14 }),
    });
    assert.equal(forceRes.status, 201);
    const forceBody = await forceRes.json();
    assert.notEqual(forceBody.id, b1.id);
    assert.equal(forceBody.days, 14);
    assert.equal(forceBody.reused, false);
    assert.equal(renderCalls, 2);
    assert.equal(fs.readdirSync(reportsDir).length, 2);

    // GET /reports lists both newest first
    const listRes = await fetch(`${baseUrl}/reports`);
    assert.equal(listRes.status, 200);
    const list = await listRes.json();
    assert.equal(list.length, 2);
    assert.equal(list[0].id, forceBody.id);
    assert.equal(list[1].id, b1.id);
  } finally {
    await closeServer(server);
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
