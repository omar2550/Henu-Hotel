import bcrypt from "bcrypt";
import Audit from "../models/audit.model.js";
import User from "../models/user.model.js";
import { asyncHandler, setCookie } from "../utils/helpers/index.js";

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({
    email: String(email).trim().toLowerCase(),
  });

  if (
    !user ||
    !user.active ||
    !(await bcrypt.compare(password, user.passwordHash))
  ) {
    await Audit.create({
      user: email,
      action: "Failed sign-in",
      severity: "warn",
    });
    return res.status(401).json({ error: "Wrong password" });
  }

  await Audit.create({ user: user.name, role: user.role, action: "Signed in" });
  setCookie(res, user._id);
  res.status(200).json({ message: "Logged In Successfully" });
});

export const authMe = asyncHandler( async (req, res) => {
    res.status(200).json({name: req.user.name, role: req.user.role});
})