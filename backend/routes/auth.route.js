import e from "express";
import { authMe, login } from "../controllers/auth.controller.js";
import authenticate from "../middleware/auth.middleware.js";

const authRoutes = e.Router();

authRoutes.post("/login", login);
authRoutes.get("/", authenticate, authMe)

export default authRoutes;