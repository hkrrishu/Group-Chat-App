require("dotenv").config();

const express = require("express");
const cors = require("cors");
const http = require("http");

const { Server } = require("socket.io");

const sequelize = require("./utils/dbConnection");

const userRoute = require("./routes/userRoute");
const messageRoute = require("./routes/messageRoute");
const groupRoute = require("./routes/groupRoute");
const mediaRoute = require("./routes/mediaRoute");

const socketIO = require("./socket-io");

const app = express();

// Create HTTP server
const server = http.createServer(app);

// Create Socket.io server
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

// Handle user connections
socketIO(io);

sequelize
  .sync()
  .then(() => {
    console.log("Database connected successfully");

    server.listen(process.env.PORT, () => {
      console.log(`Server running on port ${process.env.PORT}`);
    });
  })
  .catch((err) => {
    console.log("Database connection failed:", err);
  });
