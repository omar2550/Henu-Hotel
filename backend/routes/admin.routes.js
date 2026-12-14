import { Router } from 'express';
import { allow } from '../utils/helpers/index.js';
import authenticate from '../middleware/auth.middleware.js';
import { createUser, listAudit, listUsers, updateUser } from '../controllers/admin.controller.js';

const adminRoutes = Router();

adminRoutes.get("/users", authenticate, allow('admin'), listUsers);
adminRoutes.post("/users", authenticate, allow('admin'), createUser);
adminRoutes.patch("/users/:id", authenticate, allow('admin'), updateUser);

adminRoutes.get("/audit", authenticate, allow('admin'), listAudit);

export default adminRoutes;