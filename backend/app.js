require("dotenv").config();

const express = require("express");
const cors = require("cors");
const http = require("http");

const { Server } = require("socket.io");

const sequelize = require("./utils/dbConnection");

const userRoute = require("./routes/userRoute");
const messageRoute = require("./routes/messageRoute");

const socketAuth = require("./socket_io/middleware");
const chatHandler = require("./socket_io/handlers/chat");

const app = express();

// Create HTTP server
const server = http.createServer(app);

// Create Socket.io server
const io = new Server(server, {
  cors: {
    origin: "*",
  },
});

app.use(cors());
app.use(express.json());

app.use("/user", userRoute);
app.use("/message", messageRoute);

// Socket authentication
socketAuth(io);

// Handle user connections
io.on("connection", (socket) => {
  console.log("User connected:", socket.user.name);

  chatHandler(socket, io);

  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.user.name);
  });
});

sequelize
  .sync()
  .then(() => {
    console.log("Database connected successfully");

    server.listen(3000, () => {
      console.log("Server running on port 3000");
    });
  })
  .catch((err) => {
    console.log("Database connection failed:", err);
  });
