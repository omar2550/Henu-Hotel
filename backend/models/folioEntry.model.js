import { model, Schema } from "mongoose";

const FolioEntry = model(
  "FolioEntry",
  new Schema(
    {
      booking: { type: Schema.Types.ObjectId, ref: "Booking", index: true },
      kind: { type: String, enum: ["charge", "payment"] },
      dept: String,
      description: String,
      date: String,
      nightOf: String,
      net: Number,
      service: Number,
      vat: Number,
      total: Number,
      method: String,
      voided: { type: Boolean, default: false },
      user: String,
    },
    { timestamps: true },
  ),
);

export default FolioEntry;
