import { model, Schema } from "mongoose";

const Trip = model(
  "Trip",
  new Schema(
    {
      kind: { type: String, enum: ["tour", "airport"] },
      title: String,
      destination: String,
      date: String,
      time: String,
      company: String,
      driver: String,
      booking: {
        type: Schema.Types.ObjectId,
        ref: "Booking",
      },
      folioEntry: {
        type: Schema.Types.ObjectId,
        ref: "FolioEntry",
      },
      guestName: String,
      pax: { type: Number, default: 1 },
      price: { type: Number, default: 0 },
      companyCost: { type: Number, default: 0 },
      transportCost: { type: Number, default: 0 },
      payment: { type: String, default: "room" },
      status: {
        type: String,
        enum: ["planned", "done", "cancelled"],
        default: "planned",
      },
      costPaid: { type: Boolean, default: false },
      notes: String,
      createdBy: String,
    },
    { timestamps: true },
  ),
);

export default Trip;
