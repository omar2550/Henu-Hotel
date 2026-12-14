import { Router } from "express";
import { getDashboard } from "../controllers/dashboard.controller.js";
import authenticate from "../middleware/auth.middleware.js";


const dashboardRoutes = Router();

dashboardRoutes.get("/",authenticate, getDashboard);

export default dashboardRoutes;