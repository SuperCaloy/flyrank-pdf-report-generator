const CUSTOMERS = [
  'Northwind Goods',
  'Harbor Studio',
  'Maple & Co',
  'Crestline Market',
  'Cedar Labs',
  'Alder Supply',
  'Brightleaf Shop',
  'Riverbend Retail',
  'Oakridge Works',
  'Summit Trading',
  'Beacon Digital',
  'Meadowbrook LLC',
];

const PRODUCTS = [
  'Canvas Tote',
  'Ceramic Mug',
  'Desk Lamp',
  'Notebook Set',
  'Insulated Bottle',
  'Wool Throw',
];

function createRng(seed = 20261225) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function formatDateOffset(baseDateStr, daysAgo) {
  const base = new Date(`${baseDateStr}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() - daysAgo);
  return base.toISOString().slice(0, 10);
}

export function getTodayUtc() {
  return new Date().toISOString().slice(0, 10);
}

export function seedOrders(db, { count = 200, today = getTodayUtc(), seed = 20261225 } = {}) {
  const next = createRng(seed);
  const insert = db.prepare(
    'INSERT INTO orders (customer, product, amount, created_at) VALUES (?, ?, ?, ?)',
  );

  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM orders');
    for (let i = 0; i < count; i += 1) {
      const customer = CUSTOMERS[Math.floor(next() * CUSTOMERS.length)];
      const product = PRODUCTS[Math.floor(next() * PRODUCTS.length)];
      const amount = Math.round((5 + next() * 195) * 100) / 100;
      const daysAgo = Math.floor(next() * 30);
      const createdAt = formatDateOffset(today, daysAgo);
      insert.run(customer, product, amount, createdAt);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  return { inserted: count, today };
}
