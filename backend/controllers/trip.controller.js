import Account from "../models/account.model.js";
import Booking, { nextNo } from "../models/booking.model.js";
import FolioEntry from "../models/folioEntry.model.js";
import Journal from "../models/journal.model.js";
import Trip from "../models/trip.model.js";
import {
    addDays,
  asyncHandler,
  audit,
  r2,
  REVENUE,
  rng,
  span,
  today,
} from "../utils/helpers/index.js";

// Helper to verify accounts, get next journal number, and post a balanced entry
const postEntry = async ({
  date = today(),
  memo,
  source,
  ref,
  user,
  lines,
}) => {
  const cleanLines = lines.filter((l) => (l.debit || 0) + (l.credit || 0) > 0);
  const codes = cleanLines.map((l) => l.code);
  const accounts = await Account.find({
    code: { $in: codes },
    isGroup: false,
  }).select("code");
  const uniqueCodesCount = new Set(codes).size;

  if (accounts.length !== uniqueCodesCount) {
    throw new Error("Unknown account in this entry");
  }

  const no = await nextNo("journal:NIL");
  return Journal.create({
    no,
    date,
    memo,
    source,
    ref,
    user,
    lines: cleanLines,
  });
};

// Returns trips in [from, to] along with company/driver cost summary and totals
export const listTrips = asyncHandler(async (req, res) => {
  const { from, to } = rng(req.query, { to: addDays(today(), 60) });
  span(from, to);

  const trips = await Trip.find({ date: { $gte: from, $lte: to } })
    .sort({ date: 1, time: 1 })
    .lean();

  const rows = trips.map((trip) => {
    const cost = r2(trip.companyCost + trip.transportCost),
      on = trip.status !== "cancelled";

    return {
      id: trip._id,
      date: trip.date,
      time: trip.time,
      kind: trip.kind,
      title: trip.title,
      destination: trip.destination,
      company: trip.company,
      driver: trip.driver,
      guest: trip.guestName,
      pax: trip.pax,
      payment: trip.payment,
      price: trip.price,
      companyCost: trip.companyCost,
      transportCost: trip.transportCost,
      cost,
      profit: on ? r2(trip.price - cost) : 0,
      status: trip.status,
      costPaid: trip.costPaid,
      owed: on && !trip.costPaid ? cost : 0,
    };
  });

  const live = rows.filter((r) => r.status !== "cancelled");
  const sum = (k) => r2(live.reduce((s, r) => s + r[k], 0));
  const companies = {};
  live.forEach((r) => {
    const k = r.company || r.driver || "Hotel car / no company";
    companies[k] ||= { company: k, trips: 0, cost: 0, owed: 0 };
    companies[k].trips++;
    companies[k].cost = r2(companies[k].cost + r.cost);
    companies[k].owed = r2(companies[k].owed + r.owed);
  });
  res.status(200).json({
    rows,
    companies: Object.values(companies),
    totals: {
      trips: live.length,
      pax: live.reduce((s, r) => s + r.pax, 0),
      income: sum("price"),
      cost: sum("cost"),
      profit: sum("profit"),
      owed: sum("owed"),
    },
  });
});

// Creates a trip booking, posts revenue/folio entries, and records trip costs if any
export const createTrip = asyncHandler(async (req, res) => {
  const {
    title,
    destination,
    date = today(),
    kind,
    company,
    driver,
    time,
    guestName,
    pax = 1,
    price = 0,
    payment = "room",
    companyCost,
    transportCost,
    notes,
    bookingId,
  } = req.body;

  if (!title || !date) throw new Error("Enter the trip name and date");

  const trip = new Trip({
    kind,
    title,
    destination,
    date,
    time,
    company,
    driver,
    guestName,
    pax,
    payment,
    price: r2(price),
    companyCost: r2(companyCost || 0),
    transportCost: r2(transportCost || 0),
    notes,
    createdBy: req.user.name,
  });

  const dept = kind === "airport" ? "airport" : "tours";
  const chargeDescription = `${title}${pax > 1 ? ` · ${pax} guests` : ""}`;

  if (payment === "room") {
    // Charge the trip to an active or reserved guest booking folio
    const booking = await Booking.findById(bookingId).populate("guest");
    if (!booking || !["in_house", "reserved"].includes(booking.status)) {
      throw new Error(
        "Choose a guest who is staying (or booked) to charge the room",
      );
    }

    const folio = await FolioEntry.create({
      booking: booking._id,
      kind: "charge",
      dept,
      description: chargeDescription,
      date,
      user: req.user.name,
      net: r2(price),
      service: 0,
      vat: 0,
      total: r2(price),
    });

    await postEntry({
      date,
      memo: chargeDescription,
      source: "folio",
      ref: String(folio._id),
      user: req.user.name,
      lines: [
        { code: "1130", debit: r2(price), credit: 0 },
        { code: REVENUE[dept], debit: 0, credit: r2(price) },
      ],
    });

    trip.booking = booking._id;
    trip.folioEntry = folio._id;
    trip.guestName = booking.guest?.name;
  } else if (r2(price) > 0) {
    // Record direct cash or card trip revenue immediately
    await postEntry({
      date,
      memo: `${kind === "airport" ? "Airport ride" : "Tour"}: ${title}`,
      source: "trip",
      ref: String(trip._id),
      user: req.user.name,
      lines: [
        {
          code: payment === "card" ? "1120" : "1110",
          debit: r2(price),
          credit: 0,
        },
        { code: REVENUE[dept], debit: 0, credit: r2(price) },
      ],
    });
  }

  // Record supplier/transport payable if the trip has any cost
  const cost = r2(trip.companyCost + trip.transportCost);
  if (cost > 0) {
    await postEntry({
      date,
      memo: `Trip cost: ${title}`,
      source: "trip",
      ref: String(trip._id),
      user: req.user.name,
      lines: [
        { code: "5200", debit: trip.companyCost, credit: 0 },
        { code: "5210", debit: trip.transportCost, credit: 0 },
        { code: "2100", debit: 0, credit: cost },
      ],
    });
  }

  await trip.save();
  await audit(req, "Trip booked", `${title} - ${date}`);
  res.status(201).json(trip);
});

// Records payment to the trip company/driver and posts the accounting entry
export const payTrip = asyncHandler(async (req, res) => {
  const { method = "cash", date = today() } = req.body;
  const payMethod = String(method).trim().toLowerCase();

  if (!["cash", "card"].includes(payMethod)) {
    throw new Error("Choose cash or card as payment method");
  }

  const trip = await Trip.findById(req.params.id);
  if (!trip) throw new Error("Trip not found");
  if (trip.status === "cancelled") throw new Error("This trip is cancelled");

  const cost = r2(trip.companyCost + trip.transportCost);
  if (cost <= 0 || trip.costPaid) {
    throw new Error("Nothing left to pay for this trip");
  }

  // Atomically claim payment so two concurrent requests cannot post duplicate entries
  const claimed = await Trip.findOneAndUpdate(
    { _id: trip._id, status: { $ne: "cancelled" }, costPaid: false },
    { $set: { costPaid: true } },
    { new: true },
  );
  if (!claimed) {
    throw new Error("Nothing left to pay for this trip");
  }

  try {
    // Debit payables (2100) and credit cash (1110) or bank (1120)
    await postEntry({
      date,
      memo: `Paid ${claimed.company || claimed.driver || "trip company"} for: ${claimed.title}`,
      source: "payment",
      ref: `pay:${claimed._id}`,
      user: req.user.name,
      lines: [
        { code: "2100", debit: cost, credit: 0 },
        {
          code: payMethod === "card" ? "1120" : "1110",
          debit: 0,
          credit: cost,
        },
      ],
    });
  } catch (err) {
    // Roll back costPaid if journal posting fails
    await Trip.findByIdAndUpdate(claimed._id, { $set: { costPaid: false } });
    throw err;
  }

  await audit(req, "Paid trip company", claimed.title);
  res.status(200).json(claimed);
});

// Marks a planned trip as completed
export const markDone = asyncHandler(async (req, res) => {
  const trip = await Trip.findOneAndUpdate(
    { _id: req.params.id, status: "planned" },
    { $set: { status: "done" } },
    { new: true },
  );
  if (!trip) throw new Error("Trip not found or not planned");

  res.status(200).json(trip);
});

// Cancels a trip, posts reversal journal entries, and voids its folio charge if any
export const cancelTrip = asyncHandler(async (req, res) => {
  const trip = await Trip.findById(req.params.id);

  if (!trip || trip.status === "cancelled") throw new Error("Already cancelled");

  const refs = [String(trip._id), `pay:${trip._id}`];
  if (trip.folioEntry) refs.push(String(trip.folioEntry));

  for (const j of await Journal.find({
    ref: { $in: refs },
    source: { $ne: "reversal" },
  })) {
    await postEntry({
      memo: `REVERSED: ${j.memo}`,
      source: "reversal",
      ref: `rev:${j._id}`,
      user: req.user.name,
      lines: j.lines.map((l) => ({
        code: l.code,
        debit: l.credit,
        credit: l.debit,
      })),
    });
  }

  if (trip.folioEntry)
    await FolioEntry.findByIdAndUpdate(trip.folioEntry, { voided: true });

  trip.status = "cancelled";
  await trip.save()
  await audit(req, "Trip cancelled", trip.title, "warn");
  res.json(trip);
});
