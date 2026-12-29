/**
 * Super Six — Apps Script data endpoint for the Angular dashboard.
 * Sheet (project account): "Senthil - Individual Shares" copy, ID below,
 * tabs 'Tiger - US Markets' and 'IBKR - US Markets'.
 * Layout verified 19 Nov 2026 from a raw dump of the sheet:
 * - Holdings rows first (incl. closed zero-share rows and the BTC row),
 *   then a "Past Transactions" label row, then the MAIN TOTALS row
 *   (blank ticker, invested/unrealised/realised in cols D/E/F),
 *   then "Sell Transactions ..." history, then a "TOTAL" row that is
 *   ONLY the sell-transactions total — never use it as the headline total.
 * - Side panel: cash/weights on the first holdings row, cols M/N/O;
 *   "Total Amount" label in col I, USD value in col K (col J is SGD).
 * - Profit Dashboard block in the Tiger tab: row labels with the Group
 *   value in the next column (Individual = Group / 6, done in the app).
 *   Read by label text, so the block can sit anywhere in the tab.
 * - IBKR tab col H (index 7) is Transaction Date; sent per row as `date`.
 * Returns JSON: { tiger: { rows, totals, profitDashboard }, ibkr: { rows, totals }, snapshotLabel, asOf }
 */
var SHEET_ID = '1aBArvu654WCjovWxIcrjLCfEg07KFt9Z324Xc4jQJys';
var TIGER_TAB = 'Tiger - US Markets';
var IBKR_TAB = 'IBKR - US Markets';

function doGet(e) {
  // Lock: when the DATA_KEY script property is set (Project Settings ->
  // Script Properties), only requests carrying ?key=<DATA_KEY> get data.
  // The dashboard reaches this through its Cloudflare Pages proxy, which
  // adds the key server-side behind the Access login. Direct use of this
  // link without the key returns an error. If the property is not set
  // yet, requests pass (transition state before the lock is switched on).
  var expectedKey = PropertiesService.getScriptProperties().getProperty('DATA_KEY');
  if (expectedKey && (!e || !e.parameter || e.parameter.key !== expectedKey)) {
    return ContentService.createTextOutput(JSON.stringify({ error: 'unauthorized' }))
      .setMimeType(ContentService.MimeType.JSON);
  }
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var out = {
    tiger: readBroker(ss, TIGER_TAB, true),
    ibkr: readBroker(ss, IBKR_TAB, false),
    snapshotLabel: 'Snapshot as on ' + snapshotLabel(),
    asOf: Utilities.formatDate(new Date(), 'Asia/Singapore', 'yyyy-MM-dd')
  };
  return ContentService.createTextOutput(JSON.stringify(out))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Reads one broker tab. Columns (0-based): 0 Ticker, 1 Price, 2 Shares,
 * 3 Invested, 4 Unrealised, 5 Realised, 6 Weight%, 7 Transaction Date.
 * Holdings = rows up to the main totals row (blank ticker, invested > 0).
 * Everything below it is sell-transaction history and is NOT read.
 */
function readBroker(ss, tabName, isTiger) {
  var sheet = ss.getSheetByName(tabName);
  var values = sheet.getDataRange().getValues();
  var rows = [];
  var totals = null;
  var inSellSection = false;
  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    var ticker = String(r[0] || '').trim();
    // Main totals row: blank ticker, invested/unrealised/realised in D/E/F.
    if (!totals && !ticker && num(r[3]) > 0) {
      totals = {
        invested: num(r[3]), unrealised: num(r[4]), realised: num(r[5]),
        totalWithProfit: 0, cash: 0, cashPct: 0, equityPct: 0, contributed: 0,
        contributedLabel: isTiger ? 'Total contributed' : 'Total amount'
      };
      continue;
    }
    if (!ticker) continue;
    // Sell Transactions section (below totals): Sell rows there are real
    // transactions and are read; old history rows without Sell are not.
    if (/^sell transactions/i.test(ticker)) { inSellSection = true; continue; }
    if (totals && !inSellSection) continue;
    if (inSellSection && !/^sell$/i.test(String(r[8] || '').trim())) continue;
    // Section headers, never holdings.
    if (/transactions/i.test(ticker)) continue;
    if (/US Markets$/.test(ticker)) continue;
    if (/^total$/i.test(ticker)) continue;
    rows.push({
      ticker: ticker,
      price: r[1] === 'NA' || r[1] === null || r[1] === '' ? 'NA' : String(r[1]),
      shares: num(r[2]),
      invested: num(r[3]),
      unrealised: num(r[4]),
      realised: num(r[5]),
      weight: num(r[6]),
      date: formatCellDate(r[7]),
      // Sell-section rows are completed round trips (buy+sell in one row):
      // sent as 'Closed' so the app shows history without netting shares.
      transaction: inSellSection ? 'Closed' : String(r[8] || 'Buy').trim(),
      sellDate: formatCellDate(r[9])
    });
  }
  if (!totals) totals = sumTotals(rows);
  var side = readSideTotals(ss, tabName, isTiger);
  totals.cash = side.cash; totals.cashPct = side.cashPct; totals.equityPct = side.equityPct;
  totals.contributed = side.contributed;
  totals.contributedSgd = side.contributedSgd;
  totals.expenses = side.expenses || 0;
  // Headline total = profit after expenses, as the dashboard has always
  // shown it: the sheet's own "Profit After Expenses (USD)" when the
  // Profit Dashboard block is found, else invested + unrealised + cash
  // (the same figure worked out from the live numbers).
  totals.totalWithProfit = (side.profit && side.profit.profitAfterExpensesUsd) ||
    round2(totals.invested + totals.unrealised + side.cash);
  var result = { rows: rows, totals: totals };
  if (isTiger && side.profit) result.profitDashboard = side.profit;
  return result;
}

function readSideTotals(ss, tabName, isTiger) {
  var values = ss.getSheetByName(tabName).getDataRange().getValues();
  // Cash and weights sit on the first holdings row. IBKR: N/O/P (13/14/15)
  // — Transaction inserted at I (29 Dec 2026) shifted side panel +1.
  // Tiger: O/P/Q (14/15/16) — Date + Transaction inserted at H/I shifted
  // side panel +2. Values are fractions (0.0489 = 4.89%).
  var shift = 2; // both tabs aligned 29 Dec 2026
  var out = {
    cash: num(values[1][12 + shift]),
    cashPct: round2(num(values[1][13 + shift]) * 100),
    equityPct: round2(num(values[1][14 + shift]) * 100),
    // Defaults are 0 — the loops below fill contributed/expenses from the
    // sheet's own labels. No typed-in amounts here.
    contributed: 0,
    contributedSgd: 0,
    expenses: 0,
    profit: null
  };
  for (var i = 0; i < values.length; i++) {
    // "Total Amount" label: IBKR J/K/L (9/10/11), Tiger K/L/M (10/11/12)
    // after the Date/Transaction inserts.
    var labelI = String(values[i][8 + shift] || '').trim();
    if (labelI === 'Total Amount') {
      out.contributed = num(values[i][10 + shift]);
      out.contributedSgd = num(values[i][9 + shift]);
    }
  }
  out.profit = readProfitDashboard(values);
  if (out.profit && out.profit.expensesUsd) out.expenses = out.profit.expensesUsd;
  if (!out.contributed && out.profit && out.profit.investmentUsd) {
    out.contributed = out.profit.investmentUsd;
  }
  return out;
}

/**
 * Profit Dashboard block (Tiger tab): find each row by its label text,
 * wherever the block sits, and take the Group value from the next column.
 * Returns null when no labels are found.
 */
function readProfitDashboard(values) {
  var wanted = {
    'Investment Amount (USD)': 'investmentUsd',
    'Investment Amount (SGD)': 'investmentSgd',
    'Realised Profit (USD)': 'realisedUsd',
    'Un-Realised Profit (USD)': 'unrealisedUsd',
    'Unrealised Profit (USD)': 'unrealisedUsd',
    'Total With Profit (USD)': 'totalWithProfitUsd',
    'Profit % (USD)': 'profitPctUsd',
    'Total Expenses / Distribution (USD)': 'expensesUsd',
    'Profit After Expenses (USD)': 'profitAfterExpensesUsd',
    'Profit % After Expenses (USD)': 'profitPctAfterExpensesUsd',
    'Profit After Expenses (SGD)': 'profitAfterExpensesSgd',
    'Profit % (SGD)': 'profitPctSgd'
  };
  var out = {};
  for (var i = 0; i < values.length; i++) {
    for (var c = 0; c < values[i].length - 1; c++) {
      var label = String(values[i][c] || '').trim();
      var key = wanted[label];
      if (key && out[key] === undefined && typeof values[i][c + 1] === 'number') {
        out[key] = round2(values[i][c + 1]);
      }
    }
  }
  return Object.keys(out).length ? out : null;
}

/** Transaction Date cell -> "26 Nov 2026"; '' when the cell is not a date. */
function formatCellDate(v) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, 'Asia/Singapore', 'd MMM yyyy');
  }
  if (typeof v === 'string' && v.trim() && isNaN(Number(v))) return v.trim();
  return '';
}

function snapshotLabel() {
  var now = new Date();
  var days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // Label uses the last US trading close (yesterday in SGT, or Friday if today is Monday).
  var d = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  if (now.getDay() === 1) d = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
  return days[d.getDay()] + ', ' + d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear() + ' close';
}

function sumTotals(rows) {
  var t = { invested: 0, unrealised: 0, realised: 0, totalWithProfit: 0, cash: 0, cashPct: 0, equityPct: 0, contributed: 0, contributedLabel: 'Total contributed' };
  rows.forEach(function (r) { t.invested += r.invested; t.unrealised += r.unrealised; t.realised += r.realised; });
  return t;
}
function num(v) { var n = parseFloat(String(v).replace(/[$,%]/g, '')); return isNaN(n) ? 0 : n; }
function round2(n) { return Math.round(n * 100) / 100; }
