import Account from "../models/account.model.js";
import Booking, { nextNo } from "../models/booking.model.js";
import FolioEntry from "../models/folioEntry.model.js";
import Journal from "../models/journal.model.js";
import MenuItem from "../models/menuItem.model.js";
import PosOrder from "../models/posOrder.model.js";
import StockItem from "../models/stockItem.model.js";
import Table from "../models/table.model.js";
import { asyncHandler, audit, r2, REVENUE } from "../utils/helpers/index.js";

export const getTables = asyncHandler(async (_, res) => {
  const tables = await Table.find().sort({ outlet: 1, number: 1 });

  res.status(200).json(tables);
});

export const getOrders = asyncHandler(async (req, res) => {
  const outlet = req.query.outlet;

  const [tables, menu, orders, roomOrders] = await Promise.all([
    Table.find({ outlet }).sort("number"),
    MenuItem.find({ outlets: outlet, available: true }).sort("category name"),
    PosOrder.find({ outlet, status: "open" }),
    PosOrder.find({ outlet: "room", status: "open" })
      .sort("createdAt")
      .populate({
        path: "booking",
        populate: { path: "guest", select: "name" },
      }),
  ]);

  res.status(200).json({ tables, menu, orders, roomOrders });
});

export const makeOrder = asyncHandler(async (req, res) => {
  const table = await Table.findById(req.body.tableId);

  if (!table) 
    throw new Error("Table not found");

  let order = await PosOrder.findOne({
    table: table._id,
    status: "open",
  });

  if (!order) {
    order = new PosOrder({
      no: await nextNo("order:NIL"),
      outlet: table.outlet,
      table: table._id,
      tableNo: table.number,
      waiter: req.user.name,
      items: [],
    });
  }

  for (const item of req.body.items) {
    const menu = await MenuItem.findById(item.menuId);

    if (!menu) continue;

    const exist = order.items.find(
      (i) => String(i.menu) === String(menu._id) && !i.voided,
    );

    if (exist) exist.qty = item.qty;
    else {
      order.items.push({
        menu: menu._id,
        name: menu.name,
        price: menu.price,
        qty: item.qty,
      });
    }
  }

  order.items = order.items.filter((i) => i.qty > 0);
  await order.save();
  res.status(201).json(order);
});

export const voidOrder = asyncHandler(async (req, res) => {
  const order = await PosOrder.findById(req.params.id);

  if (!order) 
    throw new Error("Order not found");

  const item = order.items.id(req.params.itemId);

  if (!item) 
    throw new Error("Order item not found");
  if (item.voided) 
    throw new Error("Order item is already voided");

  item.voided = true;

  await order.save();
  await audit(
    req,
    "Order item removed",
    `Order #${order.no} - ${item.name} x ${item.qty} -- EGP ${item.qty * item.price}`,
    "warm",
  );
  res.status(200).json(order);
});

export const rejectOrder = asyncHandler(async (req, res) => {
  const order = await PosOrder.findById(req.params.id);

  if (order.status != "open") throw new Error("Order is already closed");

  order.status = "rejected";

  await order.save();
  await audit(req, "Order rejected", `Order #${order.no}`, "warm");
  res.status(200).json(order);
});

export const settleOrder = asyncHandler(async (req, res) => {
  const order = await PosOrder.findById(req.params.id),
    { method, bookingId } = req.body,
    today = new Date().toLocaleDateString("en-CA"),
    userName = req.user.name;

  if (!order || order.status !== "open")
    throw new Error("This order is already closed");

  const liveItems = order.items.filter((i) => !i.voided);

  if (!liveItems.length) throw new Error("The order has no items");

  const net = r2(liveItems.reduce((s, i) => s + i.price * i.qty, 0)),
    service = r2(net * 0.12),
    vat = r2(net * 0.14),
    total = r2(net + service + vat);

  const dept = order.outlet === "rooftop" ? "rooftop" : "restaurant",
    place = order.tableNo
      ? `table #${order.tableNo}`
      : `room #${order.roomNo} service`,
    outletLabel = order.outlet === "rooftop" ? "Rooftop" : "Restaurant",
    description = `${outletLabel} - ${place} order #${order.no}`;

  if (method === "room") {
    const booking = await Booking.findById(bookingId);

    if (!booking || booking.status !== "in_house")
      throw new Error("Choose a guest who is staying in the hotel now");

    const folio = await FolioEntry.create({
      booking: bookingId,
      kind: "charge",
      dept,
      description,
      date: today,
      user: userName,
      net,
      service,
      vat,
      total,
    });

    const lines = [
      { code: "1130", debit: total },
      { code: REVENUE[dept] || "4300", credit: net },
      { code: "2120", credit: service },
      { code: "2120", credit: vat },
    ].filter((l) => (l.credit || 0) + (l.debit || 0) > 0);

    const totalCredit = r2(lines.reduce((s, l) => s + (l.credit || 0), 0));
    const totalDebit = r2(lines.reduce((s, l) => s + (l.debit || 0), 0));

    if (!lines.length || Math.abs(totalDebit - totalCredit) > 0.005)
      throw new Error(
        `Entry is not Balanced: debit = ${totalDebit} & credit = ${totalCredit} must be equal`,
      );

    const codes = lines.map((l) => l.code);
    const accounts = await Account.find({
      code: { $in: codes },
      isGroup: false,
    }).select("code");
    const uniqueCodesCount = new Set(codes).size;

    if (accounts.length !== uniqueCodesCount)
      throw new Error("Unknown account in this entry");

    const no = await nextNo(`journal:NIL`);

    await Journal.create({
      no,
      date: today,
      memo: description,
      source: "folio",
      ref: String(folio._id),
      user: userName,
      lines,
    });

    order.status = "room_charged";
    order.booking = booking._id;
  } else {
    const cashAccount =
      method === "card" ? "1120" : dept === "rooftop" ? "1116" : "1115";

    const lines = [
      { code: cashAccount, debit: total },
      { code: REVENUE[dept], credit: net },
      { code: "2120", credit: service },
      { code: "2120", credit: vat },
    ].filter((l) => (l.credit || 0) + (l.debit || 0) > 0);

    const totalCredit = r2(lines.reduce((s, l) => s + (l.credit || 0), 0));
    const totalDebit = r2(lines.reduce((s, l) => s + (l.debit || 0), 0));

    if (!lines.length || Math.abs(totalDebit - totalCredit) > 0.005)
      throw new Error(
        `Entry is not Balanced: debit = ${totalDebit} & credit = ${totalCredit} must be equal`,
      );

    const codes = lines.map((l) => l.code);
    const accounts = await Account.find({
      code: { $in: codes },
      isGroup: false,
    }).select("code");
    const uniqueCodesCount = new Set(codes).size;

    if (accounts.length !== uniqueCodesCount)
      throw new Error("Unknown account in this entry");

    const no = await nextNo(`journal:NIL`);

    await Journal.create({
      no,
      date: today,
      memo: `${description} (${method})`,
      source: "pos",
      ref: String(order._id),
      user: userName,
      lines,
    });

    order.status = "paid";
  }

  order.method = method;
  order.net = net;
  order.total = total;
  order.date = today;

  await order.save();

  let cost = 0;

  for (const item of liveItems) {
    const menu = await MenuItem.findById(item.menu);

    for (const recipe of menu?.recipe || []) {
      const stock = await StockItem.findById(recipe.stock);

      if (!stock) continue;

      stock.qty = Math.max(0, stock.qty - recipe.qty * item.qty);
      cost += stock.cost * recipe.qty * item.qty;
      await stock.save();
    }
  }

  if (cost > 0) {
    const no = await nextNo(`journal:NIL`);

    await Journal.create({
      no,
      date: today,
      memo: "Cost of food & drinks sold",
      source: "pos",
      ref: String(order._id),
      user: userName,
      lines: [
        { code: "5100", debit: r2(cost) },
        { code: "1140", credit: r2(cost) },
      ],
    });
  }


  res.status(200).json(order);
});
