import { openDatabase } from '../src/db.js';
import { seedOrders } from '../src/seed.js';

const db = openDatabase();
try {
  const result = seedOrders(db);
  const count = db.prepare('SELECT COUNT(*) AS count FROM orders').get().count;
  console.log(`Seeded ${result.inserted} orders (table count: ${count}, date: ${result.today}).`);
} finally {
  db.close();
}
