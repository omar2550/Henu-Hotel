import { Router } from "express";
import authenticate from "../middleware/auth.middleware.js";
import { allow } from "../utils/helpers/index.js";
import { balanceSheet, guestAccounts, incomeStatement, money, rooms, sales, trialBalance } from "../controllers/reports.controller.js";


const reportsRoutes = Router();


reportsRoutes.get("/trial-balance", authenticate, allow("accounting"), trialBalance);
reportsRoutes.get("/income", authenticate, allow("accounting"), incomeStatement);
reportsRoutes.get("/balance-sheet", authenticate, allow("accounting"), balanceSheet);
reportsRoutes.get("/money", authenticate, allow("accounting"), money);

reportsRoutes.get('/guests', allow('pms'), guestAccounts);
reportsRoutes.get('/rooms',  allow('pms'), rooms);

reportsRoutes.get('/sales', allow('pos', 'inventory', 'accounting'), sales);

export default reportsRoutes;