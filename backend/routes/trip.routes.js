import { Router } from 'express';
import { allow } from '../utils/helpers/index.js';
import { cancelTrip, createTrip, listTrips, markDone, payTrip } from '../controllers/trip.controller.js';
import authenticate from '../middleware/auth.middleware.js';

const tripRoutes = Router();

tripRoutes.get("/", authenticate, allow("trips"), listTrips);
tripRoutes.post("/", authenticate, allow("trips"), createTrip);
tripRoutes.post("/:id/pay", authenticate, allow("trips", "accounting"), payTrip);
tripRoutes.post("/:id/done", authenticate, allow("trips"), markDone);
tripRoutes.post("/:id/cancel", authenticate, allow("trips"), cancelTrip);

export default tripRoutes;