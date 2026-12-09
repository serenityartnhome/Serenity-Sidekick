// Import the Serenity Art & Home Financial Model (.xlsx) in the browser.
// Reads by row label in column B, so moving rows around in the model is fine.
// Uses SheetJS (window.XLSX), fetched from cdnjs only when a workbook is actually read.

const ASSUMPTION_MAP = {
  'Product cost (COGS) % of net sales': 'cogsPct',
  'Outbound shipping cost per order ($)': 'shippingPerOrder',
  'Packaging per order ($)': 'packagingPerOrder',
  'Payment processing % of total sales': 'paymentPct',
  'Payment processing fixed fee per order ($)': 'paymentFixed',
};
const FIXED_LABELS = ['Shopify Basic plan', 'Klaviyo', 'Other apps & subscriptions', 'Agency / contractors', 'Owner pay / drawings'];

const HIST_ROWS = {
  'Orders': 'orders',
  'Gross sales ($)': 'gross',
  'Net sales ($)': 'net',
  'Shipping charged to customers ($)': 'shipping',
  'Sessions': 'sessions',
  'New customers': 'newCustomers',
  'Meta ad spend ($)': 'spend',
  'Meta link clicks': 'linkClicks',
  'Meta-attributed purchases': 'purchases',
  'Meta-attributed revenue ($)': 'purchaseValue',
  'Email-attributed revenue ($)': 'emailRevenue',
};

function labelRows(ws) {
  const XLSX = window.XLSX;
  const range = XLSX.utils.decode_range(ws['!ref']);
  const rows = {};
  for (let r = range.s.r; r <= range.e.r; r++) {
    const cell = ws[XLSX.utils.encode_cell({ r, c: 1 })]; // column B
    if (cell && typeof cell.v === 'string' && !(cell.v.trim() in rows)) rows[cell.v.trim()] = r;
  }
  return { rows, range };
}
const val = (ws, r, c) => ws[window.XLSX.utils.encode_cell({ r, c })]?.v;

const SHEETJS = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
let sheetjs = null;
function loadSheetJS() {
  if (window.XLSX) return Promise.resolve();
  sheetjs = sheetjs || new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SHEETJS;
    s.onload = resolve;
    s.onerror = () => { sheetjs = null; reject(new Error('Could not load the spreadsheet reader. Check the internet connection.')); };
    document.head.append(s);
  });
  return sheetjs;
}

export async function importFinancialModel(file) {
  await loadSheetJS();
  if (!window.XLSX) throw new Error('Spreadsheet reader did not load (check your connection).');
  const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const out = { costs: {}, fixed: [], history: [] };

  const A = wb.Sheets['Assumptions'];
  if (A) {
    const { rows } = labelRows(A);
    for (const [label, key] of Object.entries(ASSUMPTION_MAP)) {
      if (label in rows) {
        const v = val(A, rows[label], 2);
        if (typeof v === 'number') out.costs[key] = v;
      }
    }
    for (const label of FIXED_LABELS) {
      if (label in rows) {
        const v = val(A, rows[label], 2);
        if (typeof v === 'number') out.fixed.push({ name: label, amount: v });
      }
    }
    const aov = rows['Average order value, gross before discounts ($)'];
    const disc = rows['Discount rate (% of gross)'];
    if (aov != null && disc != null) out.targetAOV = val(A, aov, 2) * (1 - val(A, disc, 2));
  }

  const Hs = wb.Sheets['Historicals'];
  if (Hs) {
    const { rows, range } = labelRows(Hs);
    const headRow = rows['Metric'];
    if (headRow != null) {
      for (let c = 2; c <= range.e.c; c++) {
        const month = val(Hs, headRow, c);
        if (!month || /TTM/i.test(month)) continue;
        const m = { month: String(month) };
        for (const [label, key] of Object.entries(HIST_ROWS)) {
          if (label in rows) {
            const v = val(Hs, rows[label], c);
            m[key] = typeof v === 'number' ? v : 0;
          }
        }
        m.total = (m.net || 0) + (m.shipping || 0);
        out.history.push(m);
      }
    }
  }
  if (!A && !Hs) throw new Error('No "Assumptions" or "Historicals" sheet found.');
  return out;
}
