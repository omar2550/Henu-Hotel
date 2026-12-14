import { asyncHandler, audit } from "../utils/helpers/index.js";
import Room from "../models/room.model.js";

export const getRooms = asyncHandler(async (_, res) => {
    res.status(200).json(await Room.find().sort("number"));
})

export const createRoom = asyncHandler(async (req, res) => {
    const {number, floor, type, view, beds} = req.body;

    if (!(number, floor, type, view, beds)) 
        throw new Error("All data should be inserted");
    if (floor < 0 ) 
        throw new Error("Floor value should be positive");
    const room = await Room.create({
        number,
        floor,
        type: type || "Standard",
        view,
        beds,
    })

    await audit(req, "Add new Room", `Room #${room.number}`);
    res.status(201).json(room);
})

export const updateRoom = asyncHandler(async (req, res) => {
    const room = await Room.findById(req.params.id);

    ["type", "view", "beds"].forEach(d => req.body[d] != undefined && (room[d] = req.body[d]));

    if (req.body.rate && req.body.rate > 0) room.rate = +req.body.rate;

    room.save();
    await audit(req, 
        "Room Changed", 
        `Room #${room.number}: ${JSON.stringify(req.body)}`);
    res.status(200).json(room);
})

export const statusRoom = asyncHandler(async (req, res) => {
    const room = await Room.findById(req.params.id);
    const {status} = req.body;

    if (!["clean", "dirty", "inspected", "out_of_order"].includes(status)) 
        throw new Error('Status must be one of these status: ["clean", "dirty", "inspected", "out_of_order"]');
    
    room.status = status;
    room.save();
    await audit(req, "Room Status changed", `Room #${room.number}: ${status}`);
    res.status(200).json(room);
}) 

export const deleteRoom = asyncHandler(async (req, res) => {
    const room = await Room.findById(req.params.id);

    if (!room) 
        throw new Error('there is no room with this id');

    const number = room.number;
    await room.deleteOne();
    await audit(req, "Room deleted", `Room #${number}`);
    res.status(200).json({message: "Room deleted successfully"});

}) 