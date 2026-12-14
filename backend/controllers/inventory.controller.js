import { nextNo } from "../models/booking.model.js";
import Journal from "../models/journal.model.js";
import StockItem from "../models/stockItem.model.js";
import { asyncHandler, audit, r2 } from "../utils/helpers/index.js";

export const getInventory = asyncHandler(async (_, res) => {
  const items = await StockItem.find().sort("category name").lean();
  res.status(200).json(items);
});

export const addItem = asyncHandler(async (req, res) => {
  const {
    name,
    category,
    unit,
    qty = 0,
    reorderLevel = 0,
    cost = 0,
    supplier,
  } = req.body;

  if (!name || !unit) throw new Error("Enter a name and a unit");

  const newItem = await StockItem.create({
    name,
    category,
    unit,
    qty,
    reorderLevel,
    cost,
    supplier,
  });

  await audit(req, "Stock Item added", name);
  res.status(201).json(newItem);
});

export const receivePurchase = asyncHandler(async (req, res) => {
  const { supplier, payment = "credit", lines } = req.body,
    userName = req.user.name,
    today = new Date().toLocaleDateString("en-CA"),
    by = { kitchen: 0, beverage: 0, housekeeping: 0 };

  for (const line of lines) {
    const stock = await StockItem.findById(line.stock);

    if (!stock) throw new Error("Unknown stock item");

    const value = line.qty * line.cost;
    by[stock.category] += value;

    stock.cost = r2((stock.cost * stock.qty + value) / (stock.qty + line.qty));
    stock.qty = r2(stock.qty + line.qty);

    await stock.save(); 
  }

  const from =
    { credit: "2100", bank: "1120", cash: "1110" }[payment] || "2100";

  const no = await nextNo(`journal:NIL`);

  const journal = await Journal.create({
    no,
    date: today,
    memo: `Purchase - ${supplier}`,
    source: "purchasing",
    user: userName,
    lines: [
      { code: "1140", debit: r2(by.beverage + by.kitchen) },
      { code: "1150", debit: r2(by.housekeeping) },
      { code: from, credit: r2(by.beverage + by.kitchen + by.housekeeping) },
    ],
  });

  await audit(req, "Purchase received", supplier);
  res.status(200).json(journal);
});

export const issueStock = asyncHandler(async (req, res) => {
    const {stockId, qty} = req.body,
    today = new Date().toLocaleDateString("en-CA");

    const stock = await StockItem.findById(stockId);

    if (!stock || stock.qty < qty) 
        throw new Error("There is not enough in stock");

    stock.qty = r2(stock.qty - qty);
    await stock.save();

    const value = r2(qty * stock.cost),
    isHk = stock.category === "housekeeping";

    const no = await nextNo(`journal:NIL`);

    await Journal.create({
        no,
        date: today,
        memo: `Issued ${qty} ${stock.unit} of ${stock.name}`,
        source: "inventory",
        user: req.user.name,
        lines: [
            { code: isHk ? "6400" : "5100", debit: value },
            { code: isHk ? "1150" : "1140", credit: value },
        ],
    });
        
    res.status(200).json(stock);
})