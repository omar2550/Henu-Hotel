import { model, Schema } from "mongoose";

const Guest = model(
  "Guest",
  new Schema({
    name: String,
    phone: String,
    email: String,
    nationality: String,
    idNumber: String,
    vip: { type: Boolean, default: false },
    notes: String,
  },
  { timestamps: true },),
);

export default Guest;
