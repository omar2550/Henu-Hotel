import Account from "../models/account.model.js";
import Booking from "../models/booking.model.js";
import FolioEntry from "../models/folioEntry.model.js";
import Journal from "../models/journal.model.js";
import MenuItem from "../models/menuItem.model.js";
import PosOrder from "../models/posOrder.model.js";
import Room from "../models/room.model.js";
import StockItem from "../models/stockItem.model.js";
import {
  addDays,
  asyncHandler,
  CASH_CODES,
  nightsBetween,
  r2,
  rng,
  span,
  today,
} from "../utils/helpers/index.js";
import { getBalances } from "./accounting.controller.js";

// Calculates revenue, direct costs (5xxx), operating expenses, and net income for a period
const getIncomeStatement = async (range) => {
  const balances = await getBalances(range);
  const tot = (a) => r2(a.reduce((s, x) => s + x.balance, 0));

  // Filter non-zero accounts by financial statement group
  const revenue = balances.filter((x) => x.type === "revenue" && x.balance);
  const costs = balances.filter(
    (x) => x.type === "expense" && x.code.startsWith("5") && x.balance,
  );
  const opex = balances.filter(
    (x) => x.type === "expense" && !x.code.startsWith("5") && x.balance,
  );

  const totalRevenue = tot(revenue),
    totalCosts = tot(costs),
    totalOpex = tot(opex);

  return {
    revenue,
    costs,
    opex,
    totalRevenue,
    totalCosts,
    grossProfit: r2(totalRevenue - totalCosts),
    totalOpex,
    netIncome: r2(totalRevenue - totalCosts - totalOpex),
  };
};

// Builds the balance sheet up to `to` and includes current net income inside equity
const getBalanceSheet = async (to) => {
  const balance = await getBalances({ to });
  const income = await getIncomeStatement({ to });
  const pick = (t) => balance.filter((x) => x.type === t && x.balance);
  const tot = (a) => r2(a.reduce((s, x) => s + x.balance, 0));

  const assets = pick("asset"),
    liabilities = pick("liability"),
    equity = pick("equity");

  return {
    assets,
    liabilities,
    equity,
    currentEarnings: income.netIncome,
    totalAssets: tot(assets),
    totalLiabilities: tot(liabilities),
    totalEquity: r2(tot(equity) + income.netIncome),
  };
};

// Builds daily cash/bank movement, drawer balances, purchases, and expenses for [from, to]
async function getMoneyReport(from, to) {
  // Validate date range and cap span to 400 days
  span(from, to);

  // Map account codes to readable names
  const accountNames = Object.fromEntries(
    (await Account.find().lean()).map((a) => [a.code, a.name]),
  );

  // Get opening net cash/bank balances before `from`
  const openingRows = await Journal.aggregate([
    { $match: { date: { $lt: from } } },
    { $unwind: "$lines" },
    { $match: { "lines.code": { $in: CASH_CODES } } },
    {
      $group: {
        _id: "$lines.code",
        net: { $sum: { $subtract: ["$lines.debit", "$lines.credit"] } },
      },
    },
  ]);

  const drawerBalances = Object.fromEntries(
    CASH_CODES.map((code) => [
      code,
      r2(openingRows.find((row) => row._id === code)?.net || 0),
    ]),
  );
  const openingBalances = { ...drawerBalances };

  // Fetch all journal entries in the selected date range
  const journals = await Journal.find({
    date: { $gte: from, $lte: to },
  })
    .sort({ date: 1, no: 1 })
    .lean();

  // Extract cash/bank movements and group them by date
  const moves = [];
  const movesByDate = new Map();

  for (const journal of journals) {
    for (const line of journal.lines) {
      if (CASH_CODES.includes(line.code)) {
        const move = {
          date: journal.date,
          no: journal.no,
          memo: journal.memo,
          source: journal.source,
          code: line.code,
          drawer: accountNames[line.code],
          cashIn: line.debit,
          cashOut: line.credit,
        };

        moves.push(move);
        if (!movesByDate.has(journal.date)) {
          movesByDate.set(journal.date, []);
        }
        movesByDate.get(journal.date).push(move);
      }
    }
  }

  const days = [];
  const drawers = CASH_CODES.map((code) => ({
    code,
    name: accountNames[code],
    opening: openingBalances[code],
    cashIn: 0,
    cashOut: 0,
    closing: 0,
  }));

  // Walk through each day to compute opening, cash in, cash out, and closing balances
  for (
    let currentDate = from;
    currentDate <= to;
    currentDate = addDays(currentDate, 1)
  ) {
    const dayOpening = r2(
      Object.values(drawerBalances).reduce((sum, val) => sum + val, 0),
    );
    let dayCashIn = 0;
    let dayCashOut = 0;

    for (const move of movesByDate.get(currentDate) || []) {
      dayCashIn += move.cashIn;
      dayCashOut += move.cashOut;
      drawerBalances[move.code] = r2(
        drawerBalances[move.code] + move.cashIn - move.cashOut,
      );

      const drawerSummary = drawers.find((item) => item.code === move.code);
      drawerSummary.cashIn += move.cashIn;
      drawerSummary.cashOut += move.cashOut;
    }

    days.push({
      date: currentDate,
      opening: dayOpening,
      cashIn: r2(dayCashIn),
      cashOut: r2(dayCashOut),
      closing: r2(dayOpening + dayCashIn - dayCashOut),
    });
  }

  // Round final drawer totals and closing balances
  drawers.forEach((drawer) => {
    drawer.cashIn = r2(drawer.cashIn);
    drawer.cashOut = r2(drawer.cashOut);
    drawer.closing = r2(drawerBalances[drawer.code]);
  });

  const sumDebits = (journal) =>
    r2(journal.lines.reduce((sum, line) => sum + line.debit, 0));

  // Determine how a purchase entry was settled
  const getPurchasePaymentMethod = (journal) => {
    const creditCode = journal.lines.find(
      (line) => line.credit > 0 && !["1130"].includes(line.code),
    )?.code;

    if (creditCode === "2100") return "On credit (we owe the supplier)";
    if (creditCode === "1120") return "Paid from bank";
    return "Paid in cash";
  };

  // List purchases and supplier payments in the period
  const purchases = journals
    .filter((journal) => ["purchasing", "payment"].includes(journal.source))
    .map((journal) => ({
      date: journal.date,
      no: journal.no,
      type:
        journal.source === "purchasing"
          ? "Purchase"
          : "Payment to supplier / company",
      memo: journal.memo,
      amount: sumDebits(journal),
      paidBy:
        journal.source === "purchasing"
          ? getPurchasePaymentMethod(journal)
          : journal.lines.find((line) => line.credit > 0)?.code === "1120"
            ? "Paid from bank"
            : "Paid in cash",
    }));

  // List operating expenses in the period
  const expenses = journals
    .filter((journal) => journal.source === "expense")
    .map((journal) => ({
      date: journal.date,
      no: journal.no,
      memo: journal.memo,
      account: accountNames[journal.lines.find((line) => line.debit > 0)?.code],
      amount: sumDebits(journal),
      paidFrom:
        accountNames[journal.lines.find((line) => line.credit > 0)?.code],
    }));

  return {
    days,
    drawers,
    moves,
    purchases,
    expenses,
    totals: {
      cashIn: r2(days.reduce((sum, day) => sum + day.cashIn, 0)),
      cashOut: r2(days.reduce((sum, day) => sum + day.cashOut, 0)),
      purchases: r2(purchases.reduce((sum, item) => sum + item.amount, 0)),
      expenses: r2(expenses.reduce((sum, item) => sum + item.amount, 0)),
    },
  };
}

// Returns guest stay details, charges, payments, and remaining balance per booking
async function getGuestAccounts({ status = "in_house", from, to } = {}) {
  const filter = {
    status:
      status === "all"
        ? { $in: ["reserved", "in_house", "checked_out"] }
        : status,
  };

  // Overlap check with [from, to] when filtering beyond current in-house guests
  if (status !== "in_house" && from && to) {
    filter.checkIn = { $lte: to };
    filter.checkOut = { $gt: from };
  }

  const bookings = await Booking.find(filter).populate("guest room").lean();
  const bookingIds = bookings.map((booking) => booking._id);

  // Sum non-voided folio charges and payments per booking
  const folioSums = await FolioEntry.aggregate([
    {
      $match: {
        voided: false,
        booking: { $in: bookingIds },
      },
    },
    {
      $group: {
        _id: { bookingId: "$booking", kind: "$kind" },
        total: { $sum: "$total" },
      },
    },
  ]);

  const getFolioTotal = (bookingId, kind) =>
    folioSums.find(
      (entry) =>
        String(entry._id.bookingId) === String(bookingId) &&
        entry._id.kind === kind,
    )?.total || 0;

  const rows = bookings
    .map((booking) => {
      const charges = r2(getFolioTotal(booking._id, "charge"));
      const paid = r2(getFolioTotal(booking._id, "payment"));

      return {
        code: booking.code,
        guest: booking.guest?.name,
        nationality: booking.guest?.nationality,
        room: booking.room?.number,
        roomType: booking.room?.type,
        checkIn: booking.checkIn,
        checkOut: booking.checkOut,
        status: booking.status,
        nights: nightsBetween(booking.checkIn, booking.checkOut),
        people: (booking.adults || 0) + (booking.children || 0),
        charges,
        paid,
        remaining: r2(charges - paid),
      };
    })
    .sort(
      (a, b) =>
        String(a.room).localeCompare(String(b.room), undefined, {
          numeric: true,
        }) || a.checkIn.localeCompare(b.checkIn),
    );

  const sumField = (field) => r2(rows.reduce((sum, row) => sum + row[field], 0));

  return {
    rows,
    totals: {
      bookings: rows.length,
      people: sumField("people"),
      charges: sumField("charges"),
      paid: sumField("paid"),
      remaining: sumField("remaining"),
    },
  };
}

// Returns room occupancy, current/next guests, sold room nights, and room revenue for [from, to]
async function getRoomsReport(from, to) {
  span(from, to);

  const rooms = await Room.find().sort("number").lean();

  const roomCharges = await FolioEntry.find({
    dept: "room",
    kind: "charge",
    voided: false,
    date: { $gte: from, $lte: to },
  })
    .select("booking net")
    .lean();

  const chargeBookingIds = [
    ...new Set(roomCharges.map((charge) => String(charge.booking))),
  ];
  const chargeBookings = await Booking.find({ _id: { $in: chargeBookingIds } })
    .select("room")
    .lean();

  const bookingRoomMap = Object.fromEntries(
    chargeBookings.map((booking) => [String(booking._id), String(booking.room)]),
  );

  const currentGuests = await Booking.find({ status: "in_house" })
    .populate("guest", "name")
    .lean();

  const upcomingBookings = await Booking.find({
    status: "reserved",
    checkIn: { $gte: today() },
  })
    .sort("checkIn")
    .populate("guest", "name")
    .lean();

  const periodDays = nightsBetween(from, to) + 1;

  const rows = rooms.map((room) => {
    const roomIdStr = String(room._id);
    const roomPeriodCharges = roomCharges.filter(
      (charge) => bookingRoomMap[String(charge.booking)] === roomIdStr,
    );
    const currentBooking = currentGuests.find(
      (booking) => String(booking.room) === roomIdStr,
    );
    const nextBooking = upcomingBookings.find(
      (booking) => String(booking.room) === roomIdStr,
    );
    const nights = roomPeriodCharges.length;
    const income = r2(
      roomPeriodCharges.reduce((sum, charge) => sum + charge.net, 0),
    );

    return {
      room: room.number,
      type: room.type,
      status: room.status,
      guest: currentBooking?.guest?.name || "",
      arrives: currentBooking?.checkIn || "",
      leaves: currentBooking?.checkOut || "",
      nextGuest: nextBooking
        ? `${nextBooking.guest?.name} (${nextBooking.checkIn})`
        : "",
      nights,
      income,
      occupancyPct: Math.round((nights / periodDays) * 100),
    };
  });

  return {
    rows,
    totals: {
      rooms: rows.length,
      nights: rows.reduce((sum, row) => sum + row.nights, 0),
      income: r2(rows.reduce((sum, row) => sum + row.income, 0)),
      occupiedNow: currentGuests.length,
    },
  };
}

// Returns menu item sales, outlet revenue breakdown, estimated portions left, and stock status
async function getSalesReport(from, to) {
  span(from, to);

  // Aggregate non-voided POS items from settled or room-charged orders in [from, to]
  const soldItems = await PosOrder.aggregate([
    {
      $match: {
        status: { $in: ["paid", "room_charged"] },
        date: { $gte: from, $lte: to },
      },
    },
    { $unwind: "$items" },
    { $match: { "items.voided": { $ne: true } } },
    {
      $group: {
        _id: { menuId: "$items.menu", outlet: "$outlet" },
        qty: { $sum: "$items.qty" },
        revenue: { $sum: { $multiply: ["$items.qty", "$items.price"] } },
      },
    },
  ]);

  const [menuItems, stockItems] = await Promise.all([
    MenuItem.find().lean(),
    StockItem.find().lean(),
  ]);

  const stockById = Object.fromEntries(
    stockItems.map((item) => [String(item._id), item]),
  );

  const rows = menuItems
    .map((menuItem) => {
      const itemSales = soldItems.filter(
        (sale) => String(sale._id.menuId) === String(menuItem._id),
      );
      const possiblePortions = (menuItem.recipe || [])
        .filter((ingredient) => ingredient.qty > 0)
        .map((ingredient) =>
          Math.floor(
            (stockById[String(ingredient.stock)]?.qty || 0) / ingredient.qty,
          ),
        );

      return {
        name: menuItem.name,
        category: menuItem.category,
        outlets: (menuItem.outlets || []).join(", "),
        price: menuItem.price,
        qty: itemSales.reduce((sum, sale) => sum + sale.qty, 0),
        revenue: r2(itemSales.reduce((sum, sale) => sum + sale.revenue, 0)),
        portionsLeft: possiblePortions.length
          ? Math.min(...possiblePortions)
          : null,
      };
    })
    .sort((a, b) => b.qty - a.qty);

  const byOutlet = { restaurant: 0, rooftop: 0, room: 0 };
  soldItems.forEach((sale) => {
    const outlet = sale._id.outlet;
    byOutlet[outlet] = r2((byOutlet[outlet] || 0) + sale.revenue);
  });

  const stockRows = stockItems
    .sort(
      (a, b) =>
        a.category.localeCompare(b.category) || a.name.localeCompare(b.name),
    )
    .map((item) => ({
      name: item.name,
      category: item.category,
      unit: item.unit,
      qty: item.qty,
      reorderLevel: item.reorderLevel,
      cost: item.cost,
      value: r2(item.qty * item.cost),
      low: item.qty <= item.reorderLevel,
    }));

  return {
    rows,
    stock: stockRows,
    byOutlet,
    totals: {
      qty: rows.reduce((sum, row) => sum + row.qty, 0),
      revenue: r2(rows.reduce((sum, row) => sum + row.revenue, 0)),
      stockValue: r2(stockRows.reduce((sum, row) => sum + row.value, 0)),
    },
  };
}

// Starting the Endpoint
// Endpoint: returns trial balance for the given date range
export const trialBalance = asyncHandler(async (req, res) => {
  res.status(200).json(await getBalances(rng(req.query)));
});

// Endpoint: returns income statement for the given date range
export const incomeStatement = asyncHandler(async (req, res) => {
  res.status(200).json(await getIncomeStatement(rng(req.query)));
});

// Endpoint: returns balance sheet as of `to` (or today)
export const balanceSheet = asyncHandler(async (req, res) => {
  const asOf = req.query.to || today();
  res.status(200).json(await getBalanceSheet(asOf));
});

// Endpoint: returns cash/bank report for the given date range
export const money = asyncHandler(async (req, res) => {
  const { from, to } = rng(req.query);
  res.status(200).json(await getMoneyReport(from, to));
});


// Endpoint: returns guest folio balances filtered by status and date range
export const guestAccounts = asyncHandler(async (req, res) => {
  const { status } = req.query;
  res.status(200).json(await getGuestAccounts({ status, ...rng(req.query) }));
});

// Endpoint: returns room occupancy, guests, and room revenue for the given date range
export const rooms = asyncHandler(async (req, res) => {
  const { from, to } = rng(req.query);
  res.status(200).json(await getRoomsReport(from, to));
});

// Endpoint: returns POS item sales, outlet revenue, and stock status for the given date range
export const sales = asyncHandler(async (req, res) => {
  const { from, to } = rng(req.query);
  res.status(200).json(await getSalesReport(from, to));
});