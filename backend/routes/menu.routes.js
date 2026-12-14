import { Router } from 'express';
import { allow, roles } from '../utils/helpers/index.js';
import { createItem, createTable, listMenu, updateItem } from '../controllers/menu.controller.js';
import authenticate from '../middleware/auth.middleware.js';

const menuRoutes = Router();

menuRoutes.get("/", authenticate, allow('pos', 'qr', 'admin', 'inventory'), listMenu);
menuRoutes.post('/',  authenticate,    roles('owner', 'admin', 'manager'), createItem);
menuRoutes.patch('/:id',authenticate, roles('owner', 'admin', 'manager'), updateItem);
menuRoutes.post('/tables', authenticate,   roles('owner', 'admin', 'manager'), createTable);

export default menuRoutes;