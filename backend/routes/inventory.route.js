import { Router } from "express";
import authenticate from "../middleware/auth.middleware.js";
import { addItem, getInventory, issueStock, receivePurchase } from "../controllers/inventory.controller.js";
import { allow } from "../utils/helpers/index.js";


const inventoryRoutes = Router();

inventoryRoutes.get("/", authenticate, allow("inventory"), getInventory);
inventoryRoutes.post("/", authenticate, allow("inventory"), addItem);
inventoryRoutes.post("/purchase", authenticate, allow("inventory"), receivePurchase);
inventoryRoutes.post("/issue", authenticate, allow("inventory"), issueStock);

export default inventoryRoutes;