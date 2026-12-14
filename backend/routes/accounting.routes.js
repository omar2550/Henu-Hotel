import { Router } from "express";
import authenticate from "../middleware/auth.middleware.js";
import { allow } from "../utils/helpers/index.js";
import { addExpense, addJournalEntry, getAccounting, getJournal, payCompany } from "../controllers/accounting.controller.js";

const accountingRoutes = Router();

accountingRoutes.get("/",authenticate, allow("accounting"), getAccounting);
accountingRoutes.get("/journal",authenticate, allow("accounting"), getJournal);
accountingRoutes.post("/journal",authenticate, allow("accounting"), addJournalEntry);
accountingRoutes.post("/expense",authenticate, allow("accounting"), addExpense);
accountingRoutes.post("/company",authenticate, allow("accounting"), payCompany);

export default accountingRoutes;