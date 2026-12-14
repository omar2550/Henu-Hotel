import { model, Schema } from "mongoose";

const Account = model(
  "Account",
  new Schema({
    code: { type: String, required: true, unique: true },
    name: String,
    type: {
      type: String,
      enum: ["asset", "liability", "equity", "revenue", "expense"],
    },
    parent: String,
    isGroup: { type: Boolean, default: false },
  }),
);

export default Account;
