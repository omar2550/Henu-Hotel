import MenuItem from "../models/menuItem.model.js";
import Table from "../models/table.model.js";
import { asyncHandler, audit } from "../utils/helpers/index.js";

const EDITABLE_FIELDS = [
  "name",
  "category",
  "emoji",
  "desc",
  "outlets",
  "available",
];

export const listMenu = asyncHandler(async (_, res) => {
  const items = await MenuItem.find().sort("category name").lean();
  res.status(200).json(items);
});

export const createItem = asyncHandler(async (req, res) => {
  const {
    name,
    category = "Other",
    price,
    desc,
    outlets = ["restaurant"],
  } = req.body;

  if (!name || Number(price) <= 0) throw new Error("Enter a name and a price");

  const item = await MenuItem.create({
    name,
    category,
    price: Number(price),
    desc,
    outlets,
  });

  res.status(201).json(item);
});

export const updateItem = asyncHandler(async (req, res) => {
  const item = await MenuItem.findById(req.params.id);

  if (!item) throw new Error("Menu item not found");

  for (const field of EDITABLE_FIELDS) {
    if (req.body[field] !== undefined) item[field] = req.body[field];
  }
  if (req.body.price > 0) item.price = Number(req.body.price);

  await item.save();
  await audit(req, "Menu changed", `${item.name}: ${JSON.stringify(req.body)}`);
  res.status(200).json(item);
});

export const createTable = asyncHandler(async (req, res) => {
    const { outlet = 'restaurant', number, seats = 4, zone = 'Main' } = req.body;

    const count = await Table.countDocuments({ outlet });
  
    const table = await Table.create({
      outlet,
      number: Number(number),
      seats,
      zone,
      x: 12 + (count % 4) * 24,
      y: 20 + Math.floor(count / 4) * 24,
    });
  
    res.status(201).json(table);
})