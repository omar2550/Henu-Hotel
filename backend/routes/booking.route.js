import { Router } from "express";
import authenticate from "../middleware/auth.middleware.js";
import { addCharge, addPayment, cancel, cancelFolio, checkIn, checkOut, createBooking, getAvailableRooms, getBookings, getBookingsToday, getFolio, getInHouseBookings, nightAudit } from "../controllers/booking.controller.js";
import { allow, roles } from "../utils/helpers/index.js";


const bookingRoutes = Router();

bookingRoutes.get("/",authenticate, allow("pms"), getBookings);
bookingRoutes.get("/today",authenticate, allow("pms"), getBookingsToday);
bookingRoutes.get("/inhouse",authenticate, allow("pms", "pos", "trips"), getInHouseBookings);
bookingRoutes.get("/availability",authenticate, allow("pms"), getAvailableRooms);
// bookingRoutes.get("/getbooking",authenticate, allow("pms"), getBooking);
bookingRoutes.post("/",authenticate, allow("pms"), createBooking);
bookingRoutes.post("/:bookingId/checkin",authenticate, allow("pms"), checkIn);
bookingRoutes.post("/:bookingId/checkout",authenticate, allow("pms"), checkOut);
bookingRoutes.post("/:bookingId/cancel",authenticate, allow("pms"), cancel);
bookingRoutes.get("/:bookingId/folio",authenticate, allow("pms"), getFolio);
bookingRoutes.post("/:bookingId/charge",authenticate, allow("pms"), addCharge);
bookingRoutes.post("/:bookingId/payment",authenticate, allow("pms"), addPayment);
bookingRoutes.post("/folio/:entryId/void",authenticate, allow("pms"), roles("owner", "admin", "manager"), cancelFolio);
bookingRoutes.post("/night-audit",authenticate, allow("pms", "accounting"), nightAudit);

export default bookingRoutes;