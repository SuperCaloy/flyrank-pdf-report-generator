import { openDatabase, DEFAULT_DB_PATH, DEFAULT_REPORTS_DIR } from './db.js';
import { createApp } from './app.js';

const port = Number(process.env.PORT || 3000);
const dbPath = process.env.REPORT_DB_PATH || DEFAULT_DB_PATH;
const reportsDir = process.env.REPORTS_DIR || DEFAULT_REPORTS_DIR;

const db = openDatabase(dbPath);
const app = createApp({ db, reportsDir });

app.listen(port, () => {
  console.log(`PDF Report Generator listening on http://localhost:${port}`);
});
