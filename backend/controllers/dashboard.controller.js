import Booking from "../models/booking.model.js";
import Journal from "../models/journal.model.js";
import Room from "../models/room.model.js";
import Guest from "../models/guest.model.js";
import StockItem from "../models/stockItem.model.js";
import { asyncHandler } from "../utils/helpers/index.js";
import PosOrder from "../models/posOrder.model.js";


export const getDashboard = asyncHandler( async (req, res) => {
    const today = new Date().toLocaleDateString("en-CA");
    let x = new Date(today + "T00:00:00Z")
    x.setUTCDate(x.getUTCDate() - 13);
    const start = x.toISOString().slice(0, 10);
    const actives = await Booking.find({
        status: {$ne : "cancelled"},
        checkIn: {$lte: today},
        checkOut: {$gt: start}, 
    });

    // How many Rooms booked in every day for the bast 14 days 
    const occupancy = Array.from({ length: 14 }, (_,i) => {
        let x = new Date(start + "T00:00:00Z");
        x.setUTCDate(x.getUTCDate() + i);
        const day = x.toISOString().slice(0, 10);
        return {
            date: day,
            occupied: actives.filter(a => a.checkIn <= day && a.checkOut > day).length, 
        };
    })

    const rev = await Journal.aggregate([
        { $match: { date: { $gte: start, $lte: today } } },
        { $unwind: "$lines" },
        { $match: { "lines.code": /^4/ } },
        {
          $group: {
            _id: { date: "$date", code: "$lines.code" },
            net: { $sum: { $subtract: ["$lines.credit", "$lines.debit"] } },
          },
        },
      ]);

    const daily = occupancy.map(o => ({
        date: o.date,
        room: 0,
        fnb: 0,
        other: 0,
    }));
    
    // get the incomes of rooms and food&drinks and others per day 
    rev.forEach(r => {
      const day = daily.find(d => d.date === r._id.date);

      if(day) {
        day[r._id.code === "4100"? "room" : ["4200", "4210"].includes(r._id.code)? "fnb": "other"] += r.net;
      }
    })

    const rooms = await Room.find(),
          stock = await StockItem.find().lean(),
          lowStock = stock.filter(s => s.qty <= s.reorderLevel).sort((a,b) => a.qty - b.qty),
          todayDaily = daily[13], // the incomes of rooms and food&drinks and others today
          sold = occupancy[13].occupied, // number of soled rooms today
          sellable = rooms.filter(r => r.status != "out_of_order").length,  // number of available rooms
          housekeeping = rooms.reduce(
            (a, r) => (a[r.status] = (a[r.status] || 0) + 1, a),
            {}
          );

    const [arrivals, departures, inHouseList, openOrders] = await Promise.all([
      Booking.find({
        status: "reserved",
        checkIn: {$lte: today},
      }).populate("guest room"),
      Booking.find({
        status: "in_house",
        checkOut: {$lte: today},
      }).populate("guest room"),
      Booking.find({status: "in_house"}).select("adults children"),
      PosOrder.countDocuments({status: "open"}),
    ])

    res.status(200).json({
      kpi: {
        occupancyPct: Math.round( (sold / sellable) * 100), // the present of soled rooms 
        soldRoom: sold ? Math.round( (todayDaily.room / sold) * 100 ) : 0, // Average price per room sold
        revenueToday: Math.round((todayDaily.fnb + todayDaily.other + todayDaily.room + Number.EPSILON) * 100) / 100,
        inHouse: inHouseList.length,
        people: inHouseList.reduce(
          (s, h) => s + (h.adults || 0) + (h.children || 0) ,0  
        ),
        totalRooms: rooms.length,
        openOrders,
      },
      occupancy,
      daily,
      lowStock,
      housekeeping,
      arrivals,
      departures,
    })
})