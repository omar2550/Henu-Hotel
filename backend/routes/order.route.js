import { Router } from "express";
import authenticate from "../middleware/auth.middleware.js";
import { getOrders, getTables, makeOrder, rejectOrder, settleOrder, voidOrder } from "../controllers/order.controller.js";
import { allow } from "../utils/helpers/index.js";


const orderRoutes = Router();

orderRoutes.get("/tables", authenticate, allow("pos", "qr"), getTables);
orderRoutes.get("/", authenticate, allow("pos", "qr"), getOrders);
orderRoutes.post("/", authenticate, allow("pos"), makeOrder);
orderRoutes.post("/:id/void/:itemId", authenticate, allow("pos"), voidOrder);
orderRoutes.post("/:id/reject", authenticate, allow("pos"), rejectOrder);
orderRoutes.post("/:id/settle", authenticate, allow("pos"), settleOrder);

export default orderRoutes;