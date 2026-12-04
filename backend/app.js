
require("dotenv").config();

const express = require("express");
const cors = require("cors");

const sequelize = require("./utils/dbConnection");

const userRoute = require("./routes/userRoute");
const messageRoute = require("./routes/messageRoute");

const app = express();

app.use(cors());
app.use(express.json());

app.use("/user", userRoute);
app.use("/message", messageRoute);

sequelize
    .sync()
    .then(() => {
        console.log("Database connected successfully");

        app.listen(3000, () => {
            console.log("Server running on port 3000");
        });
    })
    .catch((err) => {
        console.log("Database connection failed:", err);
    });
