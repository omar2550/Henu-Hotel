import { model, Schema } from "mongoose";

const MenuItem = model(
  "MenuItem",
  new Schema({
    name: String,
    category: String,
    price: Number,
    emoji: String,
    desc: { type: String, default: "" },
    outlets: [String],
    available: { type: Boolean, default: true },
    recipe: [
      {
        stock: {
          type: Schema.Types.ObjectId,
          ref: "StockItem",
        },
        qty: Number,
        _id: false,
      },
    ],
  }),
);

export default MenuItem;
