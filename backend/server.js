import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import connectDB from "./config/db.js";
import authRoutes from "./routes/auth.route.js";
import dashboardRoutes from "./routes/dashboard.route.js";
import roomRoutes from "./routes/room.route.js";
import bookingRoutes from "./routes/booking.route.js";
import orderRoutes from "./routes/order.route.js";
import inventoryRoutes from "./routes/inventory.route.js";
import accountingRoutes from "./routes/accounting.routes.js";
import exportRoutes from "./routes/export.routes.js";
import tripRoutes from "./routes/trip.routes.js";
import reportsRoutes from "./routes/reports.routes.js";
import menuRoutes from "./routes/menu.routes.js";
import adminRoutes from "./routes/admin.routes.js";


const port = process.env.PORT || 5000;

const app = express();

const allowedOrigins = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ];
  
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/rooms", roomRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/orders", orderRoutes);

app.use("/api/inventory", inventoryRoutes);
app.use("/api/accounting", accountingRoutes);
app.use("/api/reports", reportsRoutes);
app.use("/api/export", exportRoutes);
app.use("/api/trips", tripRoutes);
app.use("/api/menu", menuRoutes);
app.use("/api/admin", adminRoutes);

connectDB().then(() => {  
    app.listen(port, () => {
        console.log("server is working");
    })
})