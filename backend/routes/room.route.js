import { Router } from "express";
import authenticate from "../middleware/auth.middleware.js";
import { createRoom, deleteRoom, getRooms, statusRoom, updateRoom } from "../controllers/room.controller.js";
import { allow, roles } from "../utils/helpers/index.js";


const roomRoutes = Router();

roomRoutes.get("/", authenticate, allow("pms", "trips", "qr"), getRooms);
roomRoutes.post("/", authenticate, roles("owner", "admin", "manager"), createRoom);
roomRoutes.delete("/:id", authenticate, roles("owner", "admin", "manager"), deleteRoom);
roomRoutes.patch("/:id", authenticate, roles("owner", "admin", "manager"), updateRoom);
roomRoutes.patch("/:id/status", authenticate, allow("pms"), statusRoom);

export default roomRoutes;