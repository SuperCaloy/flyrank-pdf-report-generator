import { getTodayUtc } from './seed.js';

export function normalizeDays(rawDays) {
  const parsed = Number(rawDays);
  if (!Number.isFinite(parsed)) {
    return 7;
  }
  const integer = Math.trunc(parsed);
  if (integer < 1) return 1;
  if (integer > 30) return 30;
  return integer;
}

function getStartDate(today, days) {
  const start = new Date(`${today}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return start.toISOString().slice(0, 10);
}

export function getReportData(db, { days = 7, today = getTodayUtc(), includeOrders = true } = {}) {
  const safeDays = normalizeDays(days);
  const startDate = getStartDate(today, safeDays);

  const totals = db
    .prepare(
      `SELECT
        COUNT(*) AS totalOrders,
        ROUND(COALESCE(SUM(amount), 0), 2) AS totalRevenue
      FROM orders`,
    )
    .get();

  const topProducts = db
    .prepare(
      `SELECT
        product,
        COUNT(*) AS orderCount,
        ROUND(SUM(amount), 2) AS revenue
      FROM orders
      GROUP BY product
      ORDER BY revenue DESC
      LIMIT 5`,
    )
    .all();

  const ordersPerDay = db
    .prepare(
      `SELECT
        substr(created_at, 1, 10) AS day,
        COUNT(*) AS orderCount,
        ROUND(SUM(amount), 2) AS revenue
      FROM orders
      WHERE substr(created_at, 1, 10) >= ?
        AND substr(created_at, 1, 10) <= ?
      GROUP BY substr(created_at, 1, 10)
      ORDER BY day ASC`,
    )
    .all(startDate, today);

  const result = {
    generatedAt: today,
    days: safeDays,
    totalOrders: Number(totals.totalOrders),
    totalRevenue: Number(totals.totalRevenue),
    topProducts: topProducts.map((row) => ({
      product: row.product,
      orderCount: Number(row.orderCount),
      revenue: Number(row.revenue),
    })),
    ordersPerDay: ordersPerDay.map((row) => ({
      day: row.day,
      orderCount: Number(row.orderCount),
      revenue: Number(row.revenue),
    })),
  };

  if (includeOrders) {
    result.orders = db
      .prepare(
        `SELECT id, customer, product, amount, created_at
        FROM orders
        ORDER BY created_at DESC, id DESC`,
      )
      .all()
      .map((row) => ({
        id: Number(row.id),
        customer: row.customer,
        product: row.product,
        amount: Number(row.amount),
        created_at: row.created_at,
      }));
  }

  return result;
}
