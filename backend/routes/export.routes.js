import { Router } from "express";
import authenticate from "../middleware/auth.middleware.js";
import { exportReport } from "../controllers/export.controller.js";


const exportRoutes = Router();


exportRoutes.get("/:kind", authenticate, exportReport);

export default exportRoutes;