import { model, Schema } from "mongoose";

const StockItem = model(
    "StockItem",
    new Schema({
      name: String,
      category: { type: String, enum: ["kitchen", "beverage", "housekeeping"] },
      unit: String,
      qty: Number,
      reorderLevel: Number,
      cost: Number,
      supplier: String,
    }),
  );

export default StockItem;
