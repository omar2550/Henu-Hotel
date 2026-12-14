import { model, Schema } from "mongoose";

const Journal = model(
  "Journal",
  new Schema(
    {
        no: Number,
        date: {type: String, index: true},
        memo: String,
        source: String,
        ref: {type: String, index: true},
        user: String,
        lines: [
          {
            code: String,
            debit: { type: Number, default: 0 },
            credit: { type: Number, default: 0 },
            _id: false,
          },
        ],
      },
      { timestamps: true },
  ),
);

export default Journal;
