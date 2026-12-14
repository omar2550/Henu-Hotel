import "dotenv/config";
import mongoose from "mongoose";

const connectDB = async () => {
    try {
        const connect = await mongoose.connect(process.env.MONGO_URI);
        console.log("MongoDB Connected: ", connect.connection.host);
    } catch (error) {
        console.log("Error Connecting To DataBase", error.message);
        process.exit(1);
    }
}

export default connectDB;