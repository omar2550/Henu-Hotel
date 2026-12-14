import Account from "../models/account.model.js";
import { nextNo } from "../models/booking.model.js";
import Journal from "../models/journal.model.js";
import { asyncHandler, audit, r2, rng } from "../utils/helpers/index.js";

// Helper function to get balances
export const getBalances = async ({ from = "0000", to = "9999" } = {}) => {
  const rows = await Journal.aggregate([
    { $match: { date: { $gte: from, $lte: to } } },
    { $unwind: "$lines" },
    {
      $group: {
        _id: "$lines.code",
        debit: { $sum: "$lines.debit" },
        credit: { $sum: "$lines.credit" },
      },
    },
  ]);
  const map = Object.fromEntries(rows.map((r) => [r._id, r]));
  const accounts = await Account.find({ isGroup: false }).sort("code").lean();
  return accounts.map((a) => {
    const d = map[a.code]?.debit || 0,
      c = map[a.code]?.credit || 0;
    return {
      ...a,
      debit: r2(d),
      credit: r2(c),
      balance: r2(["asset", "expense"].includes(a.type) ? d - c : c - d),
    };
  });
};

/**
 * Builds the full chart of accounts view by combining operational accounts
 * (with calculated balances) and group header accounts (balance: null),
 * sorted by account code so the UI can render a structured hierarchy.
 */
export const getAccounting = asyncHandler(async (_, res) => {
  const [balances, groups] = await Promise.all([
    getBalances(),
    Account.find({ isGroup: true }).lean(),
  ]);

  const rows = [...groups.map((g) => ({ ...g, balance: null })), ...balances];
  rows.sort((a, b) => a.code.localeCompare(b.code));

  res.json(rows);
});

/**
 * Fetches journal entries within a date range (defaulting to the recent window)
 * ordered newest-first with a safety limit so the ledger loads fast in the UI.
 */
export const getJournal = asyncHandler(async (req, res) => {
  const { from, to } = rng(req.query);
  const limit = Number(req.query.limit) || 300;

  const entries = await Journal.find({
    date: { $gte: from, $lte: to },
  })
    .sort("-no")
    .limit(limit)
    .lean();

  res.json(entries);
});

/**
 * Posts a balanced manual journal entry after rounding amounts and verifying
 * debit/credit equality, assigning a sequential journal number and auditing it.
 */
export const addJournalEntry = asyncHandler(async (req, res) => {
  const { date, memo, lines } = req.body;

  const clean = lines
    .filter((l) => (l.debit || 0) + (l.credit || 0) > 0)
    .map((l) => ({
      code: l.code,
      debit: r2(l.debit || 0),
      credit: r2(l.credit || 0),
    }));

  const dr = r2(clean.reduce((s, l) => s + l.debit, 0)),
    cr = r2(clean.reduce((s, l) => s + l.credit, 0));

  if (!clean.length || Math.abs(dr - cr) > 0.005)
    throw new Error(
      `Entry is not balanced: debit ${dr} and credit ${cr} must be equal`,
    );

  const no = await nextNo(`journal:NIL`);
  const entry = await Journal.create({
    no,
    date,
    memo,
    source: "manual",
    user: req.user.name,
    lines: clean,
  });

  await audit(req, "Manual entry added", `#${entry.no} ${memo}`, "warn");
  res.json(entry);
});

/**
 * Records a direct operating expense by validating the expense account and
 * generating a balanced double entry (debit expense, credit cash/bank source).
 */
export const addExpense = asyncHandler(async (req, res) => {
  const { code, amount, memo, paidFrom = "1110", date } = req.body;

  if (!(amount > 0)) throw new Error("Enter an amount greater than zero");

  const account = await Account.findOne({ code });
  if (!account || account.type !== "expense") {
    throw new Error("Choose an expense type");
  }

  const clean = [
    { code, debit: Number(amount) },
    { code: paidFrom, credit: Number(amount) },
  ]
    .filter((l) => (l.debit || 0) + (l.credit || 0) > 0)
    .map((l) => ({
      code: l.code,
      debit: r2(l.debit || 0),
      credit: r2(l.credit || 0),
    }));

  const dr = r2(clean.reduce((s, l) => s + l.debit, 0)),
    cr = r2(clean.reduce((s, l) => s + l.credit, 0));

  if (!clean.length || Math.abs(dr - cr) > 0.005)
    throw new Error(
      `Entry is not balanced: debit ${dr} and credit ${cr} must be equal`,
    );
    
  const no = await nextNo(`journal:NIL`);
  const entry = await Journal.create({
    no,
    date,
    memo,
    source: "expense",
    user: req.user.name,
    lines: clean,
  });

  res.json(entry);
});

/**
 * Settles supplier payables (2100) from cash (1110) or bank (1120),
 * posts a balanced payment journal entry, and records an audit log entry.
 */
export const payCompany = asyncHandler(async (req, res) => {
  const { amount, method, memo, date } = req.body;

  if (!(amount > 0)) throw new Error("Enter an amount greater than zero");

  const clean = [
    { code: "2100", debit: amount },
    { code: method === "cash" ? "1110" : "1120", credit: amount },
  ]
    .filter((l) => (l.debit || 0) + (l.credit || 0) > 0)
    .map((l) => ({
      code: l.code,
      debit: r2(l.debit || 0),
      credit: r2(l.credit || 0),
    }));

  const dr = r2(clean.reduce((s, l) => s + l.debit, 0)),
    cr = r2(clean.reduce((s, l) => s + l.credit, 0));

  if (!clean.length || Math.abs(dr - cr) > 0.005)
    throw new Error(
      `Entry is not balanced: debit ${dr} and credit ${cr} must be equal`,
    );

  const no = await nextNo(`journal:NIL`);
  const entry = await Journal.create({
    no,
    date,
    memo: memo || `Payment to supplier ${method}`,
    source: "payment",
    user: req.user.name,
    lines: clean,
  });
    
  await audit(req, "Paid a supplier / company", `EGP ${amount} - ${memo}`);
  res.json(entry);
});
