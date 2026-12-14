import { model, Schema } from "mongoose";

const Table = model(
  "Table",
  new Schema({
    outlet: { type: String, default: "restaurant" },
    number: Number,
    seats: Number,
    zone: String,
    x: Number,
    y: Number,
  }),
);

export default Table;
