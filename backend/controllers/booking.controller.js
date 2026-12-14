import e from "express";
import Account from "../models/account.model.js";
import Booking, { nextNo } from "../models/booking.model.js";
import FolioEntry from "../models/folioEntry.model.js";
import Guest from "../models/guest.model.js";
import Journal from "../models/journal.model.js";
import Room from "../models/room.model.js";
import {
  asyncHandler,
  audit,
  CASH,
  r2,
  REVENUE,
  today,
} from "../utils/helpers/index.js";
import mongoose from "mongoose";

export const getBookings = asyncHandler(async (_, res) => {
  const from = new Date().toLocaleDateString("en-CA");
  let x = new Date(from + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() - 28);
  const to = x.toISOString().slice(0, 10);

  const bookings = await Booking.find({
    status: { $ne: "cancelled" },
    checkIn: { $gt: to },
    checkOut: { $lt: from },
  })
    .populate("guest", "name phone nationality vip")
    .lean();

  res.status(200).json(bookings);
});

export const getBookingsToday = asyncHandler(async (_, res) => {
  const today = new Date().toLocaleDateString("en-CA");
  let x = new Date(today + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() + 1);
  const tomorrow = x.toISOString().slice(0, 10);

  const [arrivals, departures, inHouse, arrivalsTomorrow] = await Promise.all([
    Booking.find({
      status: "reserved",
      checkIn: { $lte: today },
    })
      .sort("checkIn")
      .populate("guest room"),
    Booking.find({
      status: "in_house",
      checkOut: { $lte: today },
    }).populate("guest room"),
    Booking.find({
      status: "in_house",
      checkOut: { $gt: today },
    })
      .sort("checkOut")
      .populate("guest room"),
    Booking.find({
      status: "reserved",
      checkIn: tomorrow,
    }).populate("guest room"),
  ]);

  res.status(200).json({ arrivals, departures, inHouse, arrivalsTomorrow });
});

export const getInHouseBookings = asyncHandler(async (req, res) => {
  const today = new Date().toLocaleDateString("en-CA");
  let x = new Date(today + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() + 30);
  const range = x.toISOString().slice(0, 10);

  const inHouseBookings = await Booking.find({
    status: req.query.all ? { $in: ["in_house", "reserved"] } : "in_house",
    ...(req.query.all && { checkIn: { $lte: range } }),
  })
    .sort("checkIn")
    .populate("guest room");

  res.status(200).json(inHouseBookings);
});

export const getAvailableRooms = asyncHandler(async (req, res) => {
  const { checkIn, checkOut } = req.query;
  const today = new Date().toLocaleDateString("en-CA");

  if (!checkIn || !checkOut || checkOut <= checkIn || checkIn < today)
    throw new Error("Invalid check-in or check-out dates");

  const busy = await Booking.find({
    status: { $in: ["in_house", "reserved"] },
    checkIn: { $lt: checkOut },
    checkOut: { $gt: checkIn },
  }).distinct("room");

  const availableRooms = await Room.find({
    _id: { $nin: busy },
    status: { $ne: "out_of_order" },
  }).sort("number");

  res.status(200).json(availableRooms);
});

// for testing 
// export const getBooking = asyncHandler(async (req, res) => {
//   const q = req.query.q?.trim();
//   if (!q) return res.status(200).json([]);

//   const regex = new RegExp(q, "i");

//   const [matchingGuests, matchingRooms] = await Promise.all([
//     Guest.find({ $or: [{ name: regex }, { phone: regex }, { idNumber: regex }] }).distinct("_id"),
//     Room.find({ number: regex }).distinct("_id"),
//   ]);

//   const orConditions = [
//     { code: regex }, // 👈 في الـ JSON عندك الحقل اسمه code مش no
//     { guest: { $in: matchingGuests } },
//     { room: { $in: matchingRooms } },
//   ];

//   if (mongoose.Types.ObjectId.isValid(q)) {
//     orConditions.push({ _id: q }, { guest: q }, { room: q });
//   }

//   const bookings = await Booking.find({ $or: orConditions })
//     .populate("room guest")
//     .sort({ createdAt: -1 });

//   res.status(200).json(bookings);
// }); 

export const createBooking = asyncHandler(async (req, res) => {
  const {
    guestInfo,
    roomId,
    checkIn,
    checkOut,
    adults,
    children,
    rate,
    source,
    board,
    notes,
  } = req.body;

  const today = new Date().toLocaleDateString("en-CA");

  if (!checkIn || !checkOut || checkOut <= checkIn || checkIn < today) {
    throw new Error("The leaving date must be after the arrival date");
  }

  if (
    await Booking.exists({
      room: roomId,
      status: { $in: ["in_house", "reserved"] },
      checkIn: { $lt: checkOut },
      checkOut: { $gt: checkIn },
    })
  )
    throw new Error("This room is already booked in those dates");

  const guest =
    (await Guest.findOne({ ...guestInfo })) ||
    (await Guest.create({ ...guestInfo }));

    const room = await Room.findById(roomId);
    if (!room || room.status === "out_of_order") {
      throw new Error("Room not found or out of order");
    }

  const booking = await Booking.create({
    guest: guest._id,
    room: roomId,
    checkIn,
    checkOut,
    adults,
    children,
    rate: rate || room.rate,
    source,
    board,
    notes,
  });

  await audit(
    req,
    "Booking Created",
    `${booking.code} - ${guest.name}: Room #${room.number}`,
  );

  res.status(201).json({booking, room, guest});
});

export const checkIn = asyncHandler(async (req, res) => {
  const { bookingId } = req.params;

  const booking = await Booking.findById(bookingId).populate("room");

  if (!booking || booking.status !== "reserved")
    throw new Error("Only reserved bookings can be checked in");
  if (booking.room.status === "out_of_order")
    throw new Error("This room is out of order");

  booking.status = "in_house";
  await booking.save();
  await audit(req, "Guest Arrived (checkIn)", booking.code);

  res.status(200).json(booking);
});

export const checkOut = asyncHandler(async (req, res) => {
  const { bookingId } = req.params;

  const booking = await Booking.findById(bookingId);

  if (!booking || booking.status !== "in_house")
    throw new Error("This guest is not in the hotel");

  const entries = await FolioEntry.find({
    booking: bookingId,
    voided: false,
  }).sort({ date: 1, createdAt: 1 });

  const charges =
    Math.round(
      (entries
        .filter((e) => e.king === "charge")
        .reduce((s, e) => s + e.total, 0) +
        Number.EPSILON) *
        100,
    ) / 100;
  const payment =
    Math.round(
      (entries
        .filter((e) => e.king === "payment")
        .reduce((s, e) => s + e.total, 0) +
        Number.EPSILON) *
        100,
    ) / 100;

  const balance = charges - payment;
  if (balance > 0.01)
    throw new Error(
      `The Guest Still owes EGP ${balance.toFixed(2)}. Take the payment first.`,
    );

  booking.status = "checked_out";
  await booking.save();
  await Room.findByIdAndUpdate(booking.room, { status: "dirty" });
  await audit(req, "Guest left (checkOut)", booking.code);

  res.status(200).json(booking);
});

export const cancel = asyncHandler(async (req, res) => {
  const { bookingId } = req.params;

  const booking = await Booking.findById(bookingId);

  if (!booking || booking.status !== "reserved")
    throw new Error("Only reserved bookings can be cancelled");

  booking.status = "cancelled";
  await booking.save();
  await audit(req, "Booking cancelled", booking.code, "warm");

  res.status(200).json(booking);
});

export const getFolio = asyncHandler(async (req, res) => {
  
  const [booking, entries] = await Promise.all([
    Booking.findById(req.params.bookingId).populate("room guest"),
    FolioEntry.find({ booking: req.params.bookingId }).sort({ date: 1, createdAt: 1 }),
  ]);
  
  if (!booking) throw new Error("Booking not found");

  res.status(200).json({booking, entries});
});

export const addCharge = asyncHandler(async (req, res) => {
  const { bookingId } = req.params;
  const { dept, description } = req.body;
  let { net } = req.body;
  net = Number(net);

  if (net <= 0) throw new Error("Enter an amount grater than Zero");

  const booking = await Booking.findById(bookingId);

  if (!booking) throw new Error("Booking not found");

  if (booking.status !== "in_house") 
    throw new Error("Cannot add charges to a booking is not in house");
  

  const folioNet = r2(net),
    service = r2(net * 0.12),
    vat = r2(net * 0.14),
    total = r2(folioNet + service + vat);

  const folio = await FolioEntry.create({
    booking: bookingId,
    kind: "charge",
    dept,
    description,
    date: today(),
    user: req.user.name,
    net: folioNet,
    service,
    vat,
    total,
  });

  const lines = [
    { code: "1130", debit: total, credit: 0 },
    { code: REVENUE[dept] || "4300", debit: 0, credit: folioNet },
    { code: "2120", debit: 0, credit: service },
    { code: "2120", debit: 0, credit: vat },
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
    date: today(),
    memo: description,
    source: "folio",
    ref: String(folio._id),
    user: req.user.name,
    lines,
  });

  res.status(200).json(folio);
});

export const addPayment = asyncHandler(async (req, res) => {
  const { bookingId } = req.params;
  const { amount, method } = req.body;

  if (amount <= 0) throw new Error("Enter an amount grater than Zero");

  const booking = await Booking.findById(bookingId);

  if (!booking) throw new Error("Booking not found");
  if (booking.status !== "in_house") 
    throw new Error("Cannot add payment to a booking is not in house");

  await audit(
    req,
    "Payment Received",
    `EGP ${amount} - ${method} - ${booking.code}`,
  );

  const date = new Date().toLocaleDateString("en-CA");
  const folio = await FolioEntry.create({
    booking: bookingId,
    kind: "payment",
    dept: "payment",
    description: `Payment (${method})`,
    date,
    user: req.user.name,
    total: Number(amount),
    method,
  });

  const lines = [
    { code: CASH[method] || "1110", debit: amount, credit: 0},
    { code: "1130",  debit: 0, credit: amount },
  ]

  const codes = lines.map((l) => l.code);
  const accounts = await Account.find({
    code: { $in: codes },
    isGroup: false,
  }).select("code");
  const uniqueCodesCount = new Set(accounts).size;

  if (accounts.length !== uniqueCodesCount)
    throw new Error("Unknown account in this entry");

  const no = await nextNo(`journal:NIL`);

  await Journal.create({
    no,
    date,
    memo: `Guest payment (${method})`,
    source: "folio",
    ref: String(folio._id),
    user: req.user.name,
    lines,
  });

  res.status(200).json(folio);
});

export const cancelFolio = asyncHandler(async (req, res) => {
  const folio = await FolioEntry.findById(req.params.entryId);

  if (!folio) throw new Error("Folio not found");

  if (folio.voided) throw new Error("Folio Already cancelled");

  folio.voided = true;

  await folio.save();

  const journal = await Journal.find({
    ref: folio._id,
    source: "folio",
  });

  for (const j of journal) {
    const no = await nextNo(`journal:NIL`);

    await Journal.create({
      no,
      date: new Date().toLocaleDateString("en-CA"),
      memo: `REVERSED: (${j.memo})`,
      source: "reversal",
      ref: `rev:${String(j._id)}`,
      user: req.user.name,
      lines: j.lines.map((l) => ({
        code: l.code,
        debit: l.credit,
        credit: l.debit,
      })),
    });
  }

  await audit(
    req,
    "Bill line cancelled",
    `${folio.description} - EGP ${folio.total}`,
    "alert",
  );

  res.status(200).json(folio);
});

export const nightAudit = asyncHandler(async (req, res) => {
  const today = new Date().toLocaleDateString("en-CA");
  const staysBooking = await Booking.find({
    // status: { $in: ["in_house", "checked_out"] }, // if you will make the customer all the days any way
    status: "in_house", // for early checked out if you done want to make the customer to pay these days
    checkIn: { $lte: today },
    checkOut: { $gt: today },
  }).populate("room");

  let posted = 0,
    netRevenue = 0;

  for (const b of staysBooking) {
    const isDone = await FolioEntry.exists({
      booking: b._id,
      nightOf: today,
      dept: "room",
      voided: false,
    });
console.log(isDone);
    if (isDone) continue;

    const net = r2(Number(b.rate)),
      service = r2(net * 0.12),
      vat = r2(net * 0.14),
      total = r2(net + service + vat);

    const folio = await FolioEntry.create({
      booking: b._id,
      kind: "charge",
      dept: "room",
      description: `Room #${b.room.number} - night of ${today}`,
      date: today,
      nightOf: today,
      user: req.user.name,
      net,
      service,
      vat,
      total,
    });

    const no = await nextNo(`journal:NIL`);

    await Journal.create({
      no,
      date: today,
      memo: `Room #${b.room.number} - night of ${today}`,
      source: "folio",
      ref: String(folio._id),
      user: req.user.name,
      lines: [
        { code: "1130", debit: total },
        { code: REVENUE.room, credit: net },
        { code: "2120", credit: service },
        { code: "2120", credit: vat },
      ],
    });

    posted++;
    netRevenue += net;
  }

  await audit(
    req,
    "Posted room charges for the day",
    `${posted} rooms · EGP ${r2(netRevenue)} · ${today}`,
  );
  res.status(200).json({ posted, netRevenue: r2(netRevenue), today });
});
