import { model, Schema } from "mongoose";

const bookingSchema = new Schema(
  {
    code: { type: String, unique: true },
    guest: {
      type: Schema.Types.ObjectId,
      ref: "Guest",
    },
    room: {
      type: Schema.Types.ObjectId,
      ref: "Room",
    },
    checkIn: String,
    checkOut: String,
    adults: { type: Number, default: 2 },
    children: { type: Number, default: 0 },
    rate: Number,
    source: { type: String, default: "Direct" },
    board: { type: String, default: "BB" },
    status: {
      type: String,
      enum: ["reserved", "in_house", "checked_out", "cancelled"],
      default: "reserved",
    },
    notes: String,
  },
  { timestamps: true },
);

export const Counter = model(
  "Counter",
  new Schema({ _id: String, seq: { type: Number, default: 0 } }),
);
export const nextNo = async (key) =>
  (
    await Counter.findByIdAndUpdate(
      key,
      { $inc: { seq: 1000 } },
      { returnDocument: "after", upsert: true },
    )
  ).seq;

bookingSchema.pre("validate", async function () {
  if (!this.isNew || this.code) return;

  const seq = await nextNo(`booking:NIL`);

  this.code = `NIL-${String(seq).padStart(5, "0")}`;
});

const Booking = model("Booking", bookingSchema);

export default Booking;
