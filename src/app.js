import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { getReportData, normalizeDays } from './queries.js';
import { renderReportHtml } from './template.js';
import { renderPdf as defaultRenderPdf } from './pdf.js';
import { getTodayUtc } from './seed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');

function toPublicReport(row, reused = undefined) {
  const payload = {
    id: Number(row.id),
    file: `/reports/${row.id}/file`,
    filename: row.filename,
    report_date: row.report_date,
    days: Number(row.days),
    created_at: row.created_at,
  };
  if (typeof reused === 'boolean') {
    payload.reused = reused;
  }
  return payload;
}

function buildFilename(reportDate, seq) {
  if (seq <= 1) {
    return `sales-report-${reportDate}.pdf`;
  }
  return `sales-report-${reportDate}-${seq}.pdf`;
}

export function createApp({
  db,
  reportsDir,
  renderPdf = defaultRenderPdf,
  getToday = getTodayUtc,
} = {}) {
  fs.mkdirSync(reportsDir, { recursive: true });
  const app = express();
  app.use(express.json());
  app.use(express.static(PUBLIC_DIR));

  const inFlightByDate = new Map();

  const findLatestForDate = (reportDate) =>
    db
      .prepare(
        `SELECT id, path, filename, report_date, days, created_at
        FROM reports
        WHERE report_date = ?
        ORDER BY id DESC
        LIMIT 1`,
      )
      .get(reportDate);

  const countForDate = (reportDate) => {
    const row = db
      .prepare('SELECT COUNT(*) AS count FROM reports WHERE report_date = ?')
      .get(reportDate);
    return Number(row.count);
  };

  const findById = (id) =>
    db
      .prepare(
        `SELECT id, path, filename, report_date, days, created_at
        FROM reports
        WHERE id = ?`,
      )
      .get(id);

  async function generateReport(reportDate, days) {
    const data = getReportData(db, { days, today: reportDate, includeOrders: true });
    const html = renderReportHtml(data);
    const seq = countForDate(reportDate) + 1;
    const filename = buildFilename(reportDate, seq);
    const outputPath = path.join(reportsDir, filename);

    await renderPdf(html, outputPath);

    const createdAt = new Date().toISOString();
    const result = db
      .prepare(
        `INSERT INTO reports (path, filename, report_date, days, created_at)
        VALUES (?, ?, ?, ?, ?)`,
      )
      .run(outputPath, filename, reportDate, data.days, createdAt);

    return findById(Number(result.lastInsertRowid));
  }

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/stats', (req, res) => {
    const today = getToday();
    const days = normalizeDays(req.query.days);
    const stats = getReportData(db, { days, today, includeOrders: false });
    res.json(stats);
  });

  app.get('/reports', (_req, res) => {
    const rows = db
      .prepare(
        `SELECT id, path, filename, report_date, days, created_at
        FROM reports
        ORDER BY id DESC`,
      )
      .all();
    res.json(rows.map((row) => toPublicReport(row)));
  });

  app.post('/reports', async (req, res) => {
    try {
      const today = getToday();
      const force = Boolean(req.body?.force);
      const days = normalizeDays(req.body?.days);

      if (!force) {
        const existing = findLatestForDate(today);
        if (existing) {
          return res.status(200).json(toPublicReport(existing, true));
        }

        const inflight = inFlightByDate.get(today);
        if (inflight) {
          const sharedRow = await inflight;
          return res.status(200).json(toPublicReport(sharedRow, true));
        }

        const task = generateReport(today, days).finally(() => {
          inFlightByDate.delete(today);
        });
        inFlightByDate.set(today, task);
        const created = await task;
        return res.status(201).json(toPublicReport(created, false));
      }

      const created = await generateReport(today, days);
      return res.status(201).json(toPublicReport(created, false));
    } catch (error) {
      return res.status(500).json({
        error: 'Failed to generate report',
        details: error instanceof Error ? error.message : String(error),
      });
    }
  });

  app.get('/reports/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(404).json({ error: 'Report not found' });
    }
    const row = findById(id);
    if (!row) {
      return res.status(404).json({ error: 'Report not found' });
    }
    return res.json(toPublicReport(row));
  });

  app.get('/reports/:id/file', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(404).json({ error: 'Report not found' });
    }
    const row = findById(id);
    if (!row || !fs.existsSync(row.path)) {
      return res.status(404).json({ error: 'Report file not found' });
    }
    const disposition = req.query.preview === '1' ? 'inline' : 'attachment';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${disposition}; filename="${row.filename}"`);
    return res.sendFile(path.resolve(row.path));
  });

  return app;
}
