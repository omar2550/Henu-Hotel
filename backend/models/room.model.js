import { model, Schema } from "mongoose";

const Room = model(
  "Room",
  new Schema({
    number: String,
    floor: Number,
    type: String,
    view: String,
    rate: Number,
    beds: String,
    status: {
      type: String,
      enum: ["clean", "dirty", "inspected", "out_of_order"],
      default: "clean",
    },
  }),
);

export default Room;
