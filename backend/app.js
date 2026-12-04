
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const http = require("http");
const { Server } = require("socket.io");

const sequelize = require("./utils/dbConnection");

// Import models before sequelize.sync()
require("./model/message");
require("./model/archivedChat");

const userRoute = require("./routes/userRoute");
const messageRoute = require("./routes/messageRoute");
const groupRoute = require("./routes/groupRoute");
const mediaRoute = require("./routes/mediaRoute");

const socketIO = require("./socket-io");
const startArchiveJob = require("./utils/archiveScheduler");
const aiRoute = require("./routes/aiRoute");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
    cors: {
        origin: "*",
    },
});

app.set("io", io);

app.use(cors());
app.use(express.json());

app.use("/user", userRoute);
app.use("/message", messageRoute);
app.use("/group", groupRoute);
app.use("/media", mediaRoute);
app.use("/ai", aiRoute);

socketIO(io);

sequelize
    .sync()
    .then(() => {
        console.log("Database connected successfully");

        // Start the nightly archive scheduler
        startArchiveJob();

        const PORT = process.env.PORT || 3000;

        server.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);
        });
    })
    .catch((err) => {
        console.log("Database connection failed:", err);
    });
