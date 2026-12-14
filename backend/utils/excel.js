import ExcelJS from "exceljs";
import * as R from "./reports.js";
import * as S from "./services.js";
import { Journal, Account } from "./models.js";

const HOTEL_NAME = "Henu Hotel";
const HOTEL_CODE = "Henu Hotel";

const SOURCE_LABELS = {
  folio: "Guest bill",
  pos: "Restaurant / Rooftop",
  purchasing: "Purchase",
  expense: "Expense",
  payment: "Payment to supplier / company",
  trip: "Trip",
  opening: "Opening balance",
  manual: "Manual entry",
  inventory: "Stock issued",
  reversal: "Reversal",
  void: "Cancelled entry",
};

const MONEY_FORMAT = "#,##0.00";
const TOTAL_LABEL = "TOTAL";

// Creates and formats a single worksheet with headers, rows, totals, and currency formatting
function createSheet(wb, name, title, cols, rows, totals) {
  // Excel sheet names cannot exceed 31 characters or contain \ / ? * [ ] :
  const safeName = String(name)
    .replace(/[\\/?*[\]:]/g, "-")
    .slice(0, 31);

  const ws = wb.addWorksheet(safeName, {
    views: [{ state: "frozen", ySplit: 3 }],
  });

  ws.columns = cols.map((c) => ({ key: c.key, width: c.width || 16 }));

  ws.getCell("A1").value = title;
  ws.getCell("A1").font = { bold: true, size: 14 };

  const headerRow = ws.getRow(3);
  headerRow.values = cols.map((c) => c.header);
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0C3B44" },
    };
    cell.alignment = { vertical: "middle", wrapText: true };
  });

  rows.forEach((r) => ws.addRow(r));

  if (totals) {
    const totalRow = ws.addRow(totals);
    totalRow.font = { bold: true };
    totalRow.eachCell((cell) => {
      cell.border = { top: { style: "thin" } };
    });
  }

  ws.eachRow((row, rowNumber) => {
    if (rowNumber > 3) {
      cols.forEach((c, idx) => {
        if (c.type === "money") row.getCell(idx + 1).numFmt = MONEY_FORMAT;
      });
    }
  });

  ws.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: 3, column: cols.length },
  };

  return ws;
}

const col = (header, key, type, width) => ({ header, key, type, width });

// Builds an Excel workbook for the requested report kind and date range
export async function buildExport(kind, q = {}) {
  const today = S.today();
  const from = q.from || S.addDays(today, -30);
  const to = q.to || today;
  const period = `${from} to ${to}`;
  const head = (title) => `${HOTEL_NAME} – ${title}`;

  const wb = new ExcelJS.Workbook();
  wb.creator = HOTEL_NAME;
  wb.created = new Date();

  let fileSlug = kind;

  if (kind === "journal") {
    const accounts = await Account.find().lean();
    const accountNames = Object.fromEntries(
      accounts.map((a) => [a.code, a.name]),
    );

    const journals = await Journal.find({ date: { $gte: from, $lte: to } })
      .sort({ date: 1, no: 1 })
      .lean();

    const rows = [];
    journals.forEach((j) =>
      j.lines.forEach((l) =>
        rows.push({
          no: j.no,
          date: j.date,
          memo: j.memo,
          source: SOURCE_LABELS[j.source] || j.source,
          code: l.code,
          account: accountNames[l.code] || l.code,
          debit: l.debit,
          credit: l.credit,
        }),
      ),
    );

    createSheet(
      wb,
      "Daily entries",
      head(`Daily entries (journal) ${period}`),
      [
        col("Entry no.", "no", "int", 10),
        col("Date", "date", "text", 12),
        col("What happened", "memo", "text", 46),
        col("Source", "source", "text", 24),
        col("Account code", "code", "text", 12),
        col("Account", "account", "text", 40),
        col("Debit", "debit", "money"),
        col("Credit", "credit", "money"),
      ],
      rows,
      {
        memo: TOTAL_LABEL,
        debit: rows.reduce((s, r) => s + r.debit, 0),
        credit: rows.reduce((s, r) => s + r.credit, 0),
      },
    );
  } else if (kind === "trial-balance") {
    const rows = (await S.balances({ from, to })).filter(
      (r) => r.debit || r.credit,
    );

    createSheet(
      wb,
      "Trial balance",
      head(`Trial balance ${period}`),
      [
        col("Code", "code", "text", 10),
        col("Account", "name", "text", 46),
        col("Debit", "debit", "money"),
        col("Credit", "credit", "money"),
        col("Balance", "balance", "money"),
      ],
      rows,
      {
        name: TOTAL_LABEL,
        debit: rows.reduce((s, r) => s + r.debit, 0),
        credit: rows.reduce((s, r) => s + r.credit, 0),
      },
    );
  } else if (kind === "income") {
    const inc = await S.incomeStatement({ from, to });
    const rows = [];

    const addSection = (title, list, total, sign = 1) => {
      rows.push({ item: title, amount: null });
      list.forEach((a) =>
        rows.push({ item: `   ${a.name}`, amount: a.balance * sign }),
      );
      rows.push({ item: `Total ${title.toLowerCase()}`, amount: total * sign });
    };

    addSection("Income", inc.revenue, inc.totalRevenue);
    addSection("Direct costs", inc.costs, inc.totalCosts, -1);
    rows.push({ item: "GROSS PROFIT", amount: inc.grossProfit });
    addSection("Running expenses", inc.opex, inc.totalOpex, -1);
    rows.push({ item: "NET PROFIT", amount: inc.netIncome });

    createSheet(
      wb,
      "Profit & loss",
      head(`Profit & loss ${period}`),
      [
        col("Item", "item", "text", 54),
        col("Amount (EGP)", "amount", "money", 20),
      ],
      rows,
    );
  } else if (kind === "balance-sheet") {
    const bs = await S.balanceSheet(to);
    const rows = [{ item: "WHAT THE HOTEL OWNS", amount: null }];

    bs.assets.forEach((a) =>
      rows.push({ item: `   ${a.name}`, amount: a.balance }),
    );
    rows.push(
      { item: "Total owned", amount: bs.totalAssets },
      { item: "WHAT THE HOTEL OWES", amount: null },
    );
    bs.liabilities.forEach((a) =>
      rows.push({ item: `   ${a.name}`, amount: a.balance }),
    );
    rows.push({ item: "OWNERS’ MONEY", amount: null });
    bs.equity.forEach((a) =>
      rows.push({ item: `   ${a.name}`, amount: a.balance }),
    );
    rows.push(
      { item: "   Profit so far", amount: bs.currentEarnings },
      {
        item: "Total owed + owners’ money",
        amount: bs.totalLiabilities + bs.totalEquity,
      },
    );

    createSheet(
      wb,
      "Balance sheet",
      head(`Balance sheet on ${to}`),
      [
        col("Item", "item", "text", 54),
        col("Amount (EGP)", "amount", "money", 20),
      ],
      rows,
    );
  } else if (kind === "money") {
    fileSlug = "cash-purchases-expenses";
    const m = await R.money(from, to);

    createSheet(
      wb,
      "Daily cashbox",
      head(`Daily cashbox ${period}`),
      [
        col("Date", "date", "text", 12),
        col("Cash at start of day", "opening", "money", 22),
        col("Money in", "cashIn", "money"),
        col("Money out", "cashOut", "money"),
        col("Cash at end of day", "closing", "money", 22),
      ],
      m.days,
      { date: TOTAL_LABEL, cashIn: m.totals.cashIn, cashOut: m.totals.cashOut },
    );

    createSheet(
      wb,
      "By cash drawer",
      head(`Cash drawers ${period}`),
      [
        col("Cash drawer", "name", "text", 30),
        col("At start", "opening", "money"),
        col("Money in", "cashIn", "money"),
        col("Money out", "cashOut", "money"),
        col("At end", "closing", "money"),
      ],
      m.drawers,
    );

    createSheet(
      wb,
      "Cash movements",
      head(`Every cash movement ${period}`),
      [
        col("Date", "date", "text", 12),
        col("Entry no.", "no", "int", 10),
        col("What happened", "memo", "text", 50),
        col("Source", "source", "text", 26),
        col("Cash drawer", "drawer", "text", 24),
        col("Money in", "cashIn", "money"),
        col("Money out", "cashOut", "money"),
      ],
      m.moves.map((x) => ({
        ...x,
        source: SOURCE_LABELS[x.source] || x.source,
      })),
    );

    createSheet(
      wb,
      "Purchases",
      head(`Purchases & supplier payments ${period}`),
      [
        col("Date", "date", "text", 12),
        col("Entry no.", "no", "int", 10),
        col("Type", "type", "text", 30),
        col("Details", "memo", "text", 50),
        col("Amount", "amount", "money"),
        col("How paid", "paidBy", "text", 30),
      ],
      m.purchases,
      { memo: TOTAL_LABEL, amount: m.totals.purchases },
    );

    createSheet(
      wb,
      "Expenses",
      head(`Expenses ${period}`),
      [
        col("Date", "date", "text", 12),
        col("Entry no.", "no", "int", 10),
        col("What for", "memo", "text", 50),
        col("Expense type", "account", "text", 36),
        col("Amount", "amount", "money"),
        col("Paid from", "paidFrom", "text", 26),
      ],
      m.expenses,
      { memo: TOTAL_LABEL, amount: m.totals.expenses },
    );
  } else if (kind === "guests") {
    const status = q.status || "in_house";
    const g = await R.guestAccounts({ status, from, to });

    createSheet(
      wb,
      "Guest accounts",
      head(`Guest accounts (${String(status).replace("_", " ")}) ${period}`),
      [
        col("Booking", "code", "text", 12),
        col("Guest", "guest", "text", 26),
        col("Nationality", "nationality", "text", 18),
        col("Room", "room", "text", 8),
        col("Arrives", "checkIn", "text", 12),
        col("Leaves", "checkOut", "text", 12),
        col("Nights", "nights", "int", 8),
        col("People", "people", "int", 8),
        col("Status", "status", "text", 12),
        col("Total bill", "charges", "money"),
        col("Paid", "paid", "money"),
        col("Still owed", "remaining", "money"),
      ],
      g.rows.map((r) => ({
        ...r,
        status: String(r.status).replace("_", " "),
      })),
      {
        guest: TOTAL_LABEL,
        people: g.totals.people,
        charges: g.totals.charges,
        paid: g.totals.paid,
        remaining: g.totals.remaining,
      },
    );
  } else if (kind === "rooms") {
    const r = await R.roomsReport(from, to);

    createSheet(
      wb,
      "Rooms",
      head(`Room accounts ${period}`),
      [
        col("Room", "room", "text", 8),
        col("Type", "type", "text", 16),
        col("Cleaning status", "status", "text", 16),
        col("Guest now", "guest", "text", 26),
        col("Arrived", "arrives", "text", 12),
        col("Leaves", "leaves", "text", 12),
        col("Next guest", "nextGuest", "text", 32),
        col("Nights sold", "nights", "int", 12),
        col("Room income", "income", "money"),
        col("Busy %", "occupancyPct", "int", 10),
      ],
      r.rows.map((x) => ({
        ...x,
        status: String(x.status).replace("_", " "),
      })),
      { room: TOTAL_LABEL, nights: r.totals.nights, income: r.totals.income },
    );
  } else if (kind === "sales") {
    fileSlug = "sales-and-stock";
    const s = await R.sales(from, to);

    createSheet(
      wb,
      "Items sold",
      head(`Items sold ${period}`),
      [
        col("Item", "name", "text", 32),
        col("Group", "category", "text", 14),
        col("Sold in", "outlets", "text", 24),
        col("Price", "price", "money", 12),
        col("Quantity sold", "qty", "int", 14),
        col("Sales (before tax)", "revenue", "money", 18),
        col("Portions left in stock", "portionsLeft", "int", 22),
      ],
      s.rows.map((r) => ({
        ...r,
        outlets: String(r.outlets || "")
          .split(", ")
          .filter(Boolean)
          .map((o) => (o === "room" ? "room service" : o))
          .join(", "),
      })),
      { name: TOTAL_LABEL, qty: s.totals.qty, revenue: s.totals.revenue },
    );

    createSheet(
      wb,
      "Stock left",
      head(`Stock on hand on ${today}`),
      [
        col("Item", "name", "text", 32),
        col("Group", "category", "text", 14),
        col("Unit", "unit", "text", 8),
        col("In stock", "qty", "int", 12),
        col("Reorder at", "reorderLevel", "int", 12),
        col("Average cost", "cost", "money"),
        col("Value", "value", "money"),
      ],
      s.stock,
      { name: TOTAL_LABEL, value: s.totals.stockValue },
    );
  } else if (kind === "trips") {
    const t = await R.tripsReport(from, to);

    createSheet(
      wb,
      "Trips",
      head(`Trips & airport rides ${period}`),
      [
        col("Date", "date", "text", 12),
        col("Time", "time", "text", 8),
        col("Type", "kind", "text", 10),
        col("Trip", "title", "text", 34),
        col("Company", "company", "text", 22),
        col("Driver", "driver", "text", 16),
        col("Guest", "guest", "text", 24),
        col("People", "pax", "int", 8),
        col("Charged to guest", "price", "money", 16),
        col("Tour company cost", "companyCost", "money", 18),
        col("Transport cost", "transportCost", "money", 16),
        col("Profit", "profit", "money"),
        col("Still owed to company", "owed", "money", 20),
        col("Status", "status", "text", 12),
      ],
      t.rows.map((r) => ({
        ...r,
        kind: r.kind === "airport" ? "Airport" : "Tour",
      })),
      {
        title: TOTAL_LABEL,
        pax: t.totals.pax,
        price: t.totals.income,
        profit: t.totals.profit,
        owed: t.totals.owed,
      },
    );

    createSheet(
      wb,
      "By company",
      head(`Companies ${period}`),
      [
        col("Company / driver", "company", "text", 34),
        col("Trips", "trips", "int", 10),
        col("Total cost", "cost", "money"),
        col("Still owed", "owed", "money"),
      ],
      t.companies,
    );
  } else {
    throw new Error("Unknown report");
  }

  return { wb, filename: `${HOTEL_CODE}_${fileSlug}_${from}_to_${to}.xlsx` };
}