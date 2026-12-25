import path from 'node:path';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'report.db');
export const DEFAULT_REPORTS_DIR = path.resolve(process.cwd(), 'reports');

export function openDatabase(dbPath = process.env.REPORT_DB_PATH || DEFAULT_DB_PATH) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer TEXT NOT NULL,
      product TEXT NOT NULL,
      amount REAL NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      path TEXT NOT NULL,
      filename TEXT NOT NULL,
      report_date TEXT NOT NULL,
      days INTEGER NOT NULL DEFAULT 7,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);
    CREATE INDEX IF NOT EXISTS idx_orders_product ON orders(product);
    CREATE INDEX IF NOT EXISTS idx_reports_date ON reports(report_date);
  `);
  return db;
}
