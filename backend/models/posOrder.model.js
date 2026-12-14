import { model, Schema } from "mongoose";

const PosOrder = model(
  "PosOrder",
  new Schema(
    {
      no: Number,
      outlet: { type: String, default: "restaurant" },
      table: {
        type: Schema.Types.ObjectId,
        ref: "Table",
      },
      tableNo: Number,
      roomNo: String,
      waiter: String,
      items: [
        {
          menu: {
            type: Schema.Types.ObjectId,
            ref: "MenuItem",
          },
          name: String,
          price: Number,
          qty: Number,
          voided: { type: Boolean, default: false },
          fromQr: { type: Boolean, default: false },
        },
      ],
      status: {
        type: String,
        enum: ["open", "paid", "room_charged", "rejected"],
        default: "open",
      },
      booking: {
        type: Schema.Types.ObjectId,
        ref: "Booking",
      },
      method: String,
      net: Number,
      total: Number,
      date: String,
      qr: { type: Boolean, default: false },
      guestName: String,
      note: String,
    },
    { timestamps: true },
  ),
);

export default PosOrder;
