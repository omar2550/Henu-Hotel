import jwt from "jsonwebtoken";
import Audit from "../../models/audit.model.js";

const ALL = ["pms", "pos", "accounting", "inventory", "trips", "qr"];
export const MODULES = {
  owner: [...ALL, "admin", "group"],
  admin: [...ALL, "admin"],
  manager: ALL,
  front_desk: ["pms", "trips", "qr"],
  cashier: ["pos", "qr"],
  accountant: ["accounting", "inventory", "trips"],
  storekeeper: ["inventory"],
};
export const REVENUE = {
  room: "4100",
  restaurant: "4200",
  rooftop: "4210",
  laundry: "4300",
  minibar: "4300",
  spa: "4300",
  other: "4300",
  tours: "4400",
  airport: "4410",
};
export const CASH = { cash: "1110", card: "1120", transfer: "1120" };
export const CASH_CODES = ['1110', '1115', '1116'];

export const r2 = (no) => Math.round(( no + Number.EPSILON) * 100) /100;
export const rng = (q) => ({
  from: q.from || S.addDays(S.today(), -30),
  to: q.to || S.today(),
});
export const today = () => new Date().toLocaleDateString("en-CA"); // local YYYY-MM-DD
export const addDays = (d, n) => {
  const x = new Date(d + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
export const nightsBetween = (a, b) =>
  Math.round((new Date(b) - new Date(a)) / 864e5);
export const span = (from, to) => {
  if (!from || !to || to < from) throw new Error("Choose a valid date range");
  if (nightsBetween(from, to) > 400)
    throw new Error("Please choose 400 days or fewer");
};

const generateToken = (userId) => {
  return jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: "7d" });
};

export const setCookie = (res, userId) => {
  res.cookie("token", generateToken(userId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "None",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
};

export const asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

export const audit = async (req, action, detail = "", severity = "info") => {
  Audit.create({
    user: req.user?.name,
    email: req.user?.email,
    role: req.user?.role,
    action,
    detail,
    severity,
  }).catch(() => {});
};

export const allow =
  (...modules) =>
  (req, res, next) =>
    modules.some((m) => MODULES[req.user?.role].includes(m))
      ? next()
      : (audit(
          req,
          "Blocked: tried to open a page without permission",
          `${req.method} ${req.originalUrl}`,
          "warn",
        ),
        res.status(403).json({ error: "Your job role cannot open this area" }));

export const roles =
  (...role) =>
  (req, res, next) =>
    role.includes(req.user?.role)
      ? next()
      : (audit(
          req,
          "Blocked: tried to take action taken only by manager or administrator",
          `${req.method} ${req.originalUrl}`,
          "warn",
        ),
        res
          .status(403)
          .json({ error: "Only a manager or administrator can do this" }));
