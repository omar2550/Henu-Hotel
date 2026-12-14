import { model, Schema } from "mongoose";

const User = model(
  "User",
  new Schema({
    name: String,
    email: { type: String, unique: true },
    passwordHash: String,
    role: {
      type: String,
      enum: [
        "owner",
        "admin",
        "manager",
        "front_desk",
        "cashier",
        "accountant",
        "storekeeper",
      ],
    },
    active: { type: Boolean, default: true },
  }),
);

export default User;
