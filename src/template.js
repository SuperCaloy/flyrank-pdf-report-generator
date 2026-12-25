function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatCurrency(value) {
  return `$${Number(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function renderReportHtml(reportData) {
  const {
    generatedAt,
    days,
    totalOrders,
    totalRevenue,
    topProducts,
    ordersPerDay,
    orders,
  } = reportData;

  const avgOrder = totalOrders > 0 ? totalRevenue / totalOrders : 0;

  const topProductRows = topProducts
    .map(
      (item, index) => `
      <tr>
        <td class="num">${index + 1}</td>
        <td>${escapeHtml(item.product)}</td>
        <td class="num">${escapeHtml(item.orderCount)}</td>
        <td class="num">${formatCurrency(item.revenue)}</td>
      </tr>`,
    )
    .join('');

  const dailyRows = ordersPerDay
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(item.day)}</td>
        <td class="num">${escapeHtml(item.orderCount)}</td>
        <td class="num">${formatCurrency(item.revenue)}</td>
      </tr>`,
    )
    .join('');

  const orderRows = orders
    .map(
      (order) => `
      <tr>
        <td class="num">#${escapeHtml(order.id)}</td>
        <td>${escapeHtml(order.created_at)}</td>
        <td>${escapeHtml(order.customer)}</td>
        <td>${escapeHtml(order.product)}</td>
        <td class="num">${formatCurrency(order.amount)}</td>
      </tr>`,
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Sales Report ${escapeHtml(generatedAt)}</title>
  <style>
    @page {
      size: A4;
      margin: 16mm 14mm 18mm 14mm;
    }

    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #17202a;
      font-size: 11px;
      line-height: 1.45;
      background: #ffffff;
    }

    header {
      border-bottom: 2px solid #0f766e;
      padding-bottom: 10px;
      margin-bottom: 16px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
    }

    header h1 {
      margin: 0;
      font-size: 20px;
      font-weight: 700;
      color: #0f172a;
    }

    .subtitle {
      margin: 2px 0 0;
      color: #475569;
      font-size: 11px;
    }

    .badge {
      background: #f0fdfa;
      color: #0f766e;
      border: 1px solid #99f6e4;
      border-radius: 4px;
      padding: 4px 8px;
      font-size: 10px;
      font-weight: 600;
    }

    .kpis {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      margin-bottom: 18px;
    }

    .kpi {
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 10px 12px;
      background: #f8fafc;
    }

    .kpi-label {
      color: #64748b;
      font-size: 10px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .kpi-value {
      font-size: 18px;
      font-weight: 700;
      margin-top: 2px;
      color: #0f172a;
    }

    .summary-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
      margin-bottom: 20px;
    }

    section.compact {
      break-inside: avoid;
      page-break-inside: avoid;
    }

    h2 {
      font-size: 13px;
      margin: 0 0 8px;
      color: #0f172a;
      border-left: 3px solid #0f766e;
      padding-left: 7px;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10px;
    }

    thead {
      display: table-header-group;
    }

    tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }

    th {
      background: #0f172a;
      color: #f8fafc;
      text-align: left;
      padding: 6px 7px;
      font-weight: 600;
      font-size: 9.5px;
      letter-spacing: 0.02em;
    }

    td {
      padding: 5px 7px;
      border-bottom: 1px solid #e2e8f0;
      vertical-align: top;
    }

    tbody tr:nth-child(even) td {
      background: #f8fafc;
    }

    .num {
      text-align: right;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .full-orders {
      margin-top: 8px;
    }
  </style>
</head>
<body>
  <header>
    <div>
      <h1>Sales Report</h1>
      <p class="subtitle">Generated on ${escapeHtml(generatedAt)} | Trend window: last ${escapeHtml(days)} days</p>
    </div>
    <div class="badge">The Little Shop</div>
  </header>

  <section class="kpis compact">
    <div class="kpi">
      <div class="kpi-label">Total Orders</div>
      <div class="kpi-value">${escapeHtml(totalOrders)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Total Revenue</div>
      <div class="kpi-value">${formatCurrency(totalRevenue)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Average Order</div>
      <div class="kpi-value">${formatCurrency(avgOrder)}</div>
    </div>
  </section>

  <div class="summary-grid">
    <section class="compact">
      <h2>Top 5 Products by Revenue</h2>
      <table>
        <thead>
          <tr>
            <th class="num">#</th>
            <th>Product</th>
            <th class="num">Orders</th>
            <th class="num">Revenue</th>
          </tr>
        </thead>
        <tbody>
          ${topProductRows}
        </tbody>
      </table>
    </section>

    <section class="compact">
      <h2>Orders per Day (Last ${escapeHtml(days)} Days)</h2>
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th class="num">Orders</th>
            <th class="num">Revenue</th>
          </tr>
        </thead>
        <tbody>
          ${dailyRows}
        </tbody>
      </table>
    </section>
  </div>

  <section class="full-orders">
    <h2>All Orders (${escapeHtml(orders.length)} Records)</h2>
    <table>
      <thead>
        <tr>
          <th class="num">ID</th>
          <th>Date</th>
          <th>Customer</th>
          <th>Product</th>
          <th class="num">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${orderRows}
      </tbody>
    </table>
  </section>
</body>
</html>`;
}
