import jwt from "jsonwebtoken";
import User from "../models/user.model.js";

const authenticate = async (req, res, next) => {
  const token = req.cookies["token"];

  if (!token) {
    return res
      .status(401)
      .json({ message: "Unauthorized - No Access Token Provided" });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.userId);

    if (!user?.active) return res.status(404).json({ message: "User Inactive" });

    req.user = user;
    next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return res
        .status(401)
        .json({ message: "Unauthorized - Access Token Expired" });
    }
    res
      .status(401)
      .json({ error: `Error In protectRoute Middleware ${error.message}` });
  }
};

export default authenticate;
