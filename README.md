# PDF Report Generator

A small Node.js + Express + SQLite service that aggregates sales orders with SQL, renders an HTML report to a multi-page A4 PDF using Playwright Chromium, stores the artifact on disk, serves it by link, and prevents duplicate reports on the same day. Includes a simple built-in web UI at `/`.

## Dataset Chosen

Option A: **The Little Shop** (`orders` table in `report.db` seeded with 200 deterministic orders across 6 products, amounts between `$5` and `$200`, dates across the last 30 days).

## Requirements

- Node.js 22+ (uses built-in `node:sqlite` and `node:test`)
- npm

## Setup and Run

```bash
npm install
npx playwright install chromium
npm run seed
npm start
```

Open `http://localhost:3000` for the simple UI, or use the API directly.

### Run the Test Suite

```bash
npm test
```

The test suite uses Node's built-in `node:test` runner and covers idempotent seeding, SQL aggregation, print CSS/HTML escaping, API lifecycle, concurrent duplicate protection, `force: true` regeneration, and PDF file serving without launching Playwright.

### Render a Sample Multi-Page PDF

```bash
npm run render:sample
```

Generates `reports/test.pdf` with real Chromium print rendering so you can verify page breaks and repeating table headers.

## Aggregation SQL

```sql
-- Totals
SELECT
  COUNT(*) AS totalOrders,
  ROUND(COALESCE(SUM(amount), 0), 2) AS totalRevenue
FROM orders;

-- Top 5 products by revenue
SELECT
  product,
  COUNT(*) AS orderCount,
  ROUND(SUM(amount), 2) AS revenue
FROM orders
GROUP BY product
ORDER BY revenue DESC
LIMIT 5;

-- Orders per day for the last N days (default 7, clamped 1..30)
SELECT
  substr(created_at, 1, 10) AS day,
  COUNT(*) AS orderCount,
  ROUND(SUM(amount), 2) AS revenue
FROM orders
WHERE substr(created_at, 1, 10) >= ?
  AND substr(created_at, 1, 10) <= ?
GROUP BY substr(created_at, 1, 10)
ORDER BY day ASC;
```

## API Endpoints

| Method | Path | Behavior |
| :--- | :--- | :--- |
| `GET` | `/health` | Returns `{ "status": "ok" }` |
| `GET` | `/api/stats?days=7` | Returns summary KPIs, top 5 products, and daily orders |
| `GET` | `/reports` | Lists generated reports newest first with `file` links |
| `POST` | `/reports` | Generates today's PDF (`201`) or returns the existing one (`200`, `reused: true`). Accepts `{ "force": true, "days": 7 }` |
| `GET` | `/reports/:id` | Returns report metadata and `file` link (`404` if unknown) |
| `GET` | `/reports/:id/file` | Serves the PDF from disk (`?preview=1` opens inline) |

## Quick API Proof

```bash
curl -i http://localhost:3000/health
curl -i -X POST http://localhost:3000/reports -H "Content-Type: application/json" -d "{}"
curl -i -X POST http://localhost:3000/reports -H "Content-Type: application/json" -d "{}"
curl -i -X POST http://localhost:3000/reports -H "Content-Type: application/json" -d "{\"force\":true}"
curl -o my-report.pdf http://localhost:3000/reports/1/file
```

Captured output from a clean run:

```text
HEALTH 200 {"status":"ok"}
POST1 201 {"id":1,"file":"/reports/1/file","filename":"sales-report-2026-12-25.pdf","report_date":"2026-12-25","days":7,"created_at":"2026-12-25T06:46:06.687Z","reused":false}
POST2 200 {"id":1,"file":"/reports/1/file","filename":"sales-report-2026-12-25.pdf","report_date":"2026-12-25","days":7,"created_at":"2026-12-25T06:46:06.687Z","reused":true}
POST_FORCE 201 {"id":2,"file":"/reports/2/file","filename":"sales-report-2026-12-25-2.pdf","report_date":"2026-12-25","days":7,"created_at":"2026-12-25T06:46:07.172Z","reused":false}
GET_META 200 {"id":1,"file":"/reports/1/file","filename":"sales-report-2026-12-25.pdf","report_date":"2026-12-25","days":7,"created_at":"2026-12-25T06:46:06.687Z"}
GET_404 404 {"error":"Report not found"}
GET_FILE 200 application/pdf 79393 bytes header=%PDF-1.4
FILES_ON_DISK sales-report-2026-12-25-2.pdf, sales-report-2026-12-25.pdf
```

## Sample PDF Preview (Page 1)

![Sales report page 1](docs/report-page-1.png)

## Design Notes (Stages 4 and 5)

- **When to move generation out of the request (Stage 4):** Once report generation takes more than a couple of seconds, processes thousands of rows, or serves concurrent users, PDF rendering should move into a background job queue (returning `202 Accepted` with a status endpoint) so web workers are not blocked.
- **Why idempotency matters (Stage 5):** The once-per-day check (plus an in-flight lock for simultaneous clicks) protects against duplicate files, wasted CPU/browser launches, and accidental double-submission when users double-click "Generate". In real systems without idempotency checks, retried requests can charge a customer twice or send duplicate invoices and emails.
