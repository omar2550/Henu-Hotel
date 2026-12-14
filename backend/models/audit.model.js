import { model, Schema } from "mongoose";

const Audit = model(
    "Audit",
    new Schema(
      {
        user: String,
        email: { type: String, unique: true },
        role: String,
        action: String,
        detail: String,
        severity: { type: String, default: "info" },
      },
      { timestamps: true },
    ),
  );

export default Audit;
