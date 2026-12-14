import bcrypt from "bcryptjs";
import User from "../models/user.model.js";
import { asyncHandler, audit } from "../utils/helpers/index.js";
import Audit from "../models/audit.model.js";

const SALT_ROUNDS = 10;
const MIN_PASSWORD = 6;

const userScope = (req) => {
  if (req.user.role === "owner") return {};
  return { role: { $ne: "owner" } };
};

export const listUsers = asyncHandler(async (req, res) => {
  const users = await User.find(userScope(req)).select("-passwordHash").lean();
  res.status(200).json(users);
});

export const createUser = asyncHandler(async (req, res) => {
  const { name, email, password, role } = req.body;

  if (role === "owner" && req.user.role !== "owner") {
    throw new Error("Only an owner can create another owner");
  }
  if (!name || !email || !password || password.length < MIN_PASSWORD) {
    throw new Error(
      `Enter a name, email and a password of at least ${MIN_PASSWORD} characters`,
    );
  }
  if (await User.exists({ email: email.trim().toLowerCase() }))
    throw new Error("Email already exists");

  const user = await User.create({
    name,
    email: email.trim().toLowerCase(),
    role,
    passwordHash: await bcrypt.hash(password, SALT_ROUNDS),
  });

  await audit(req, "User created", `${user.email} as ${user.role}`, "warn");
  res.status(201).json({ message: "Created Successfully" });
});

export const updateUser = asyncHandler(async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, ...userScope(req) });
  if (!user) throw new Error("User not found");

  const { role, active, password } = req.body;

  if (
    req.user.role !== "owner" &&
    (user.role === "owner" || role === "owner")
  ) {
    throw new Error("Only an owner can change an owner");
  }

  if (role) user.role = role;
  if (typeof active === "boolean") user.active = active;
  if (password?.length >= MIN_PASSWORD) {
    user.passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  }

  await user.save();
  await audit(req, "User changed", user.email, "warn");
  res.json({ message: "Update Successfully" });
});

export const listAudit = asyncHandler(async (_, res) => {
  const logs = await Audit.find()
    .sort("-createdAt")
    .limit(200).lean();
  res.status(200).json(logs);
});
