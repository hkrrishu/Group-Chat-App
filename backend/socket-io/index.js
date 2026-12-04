
const socketAuth = require("./middleware");
const chatHandler = require("./handlers/chat");
const personalChatHandler = require("./handlers/personalChat");

module.exports = (io) => {

    // Apply authentication middleware
    socketAuth(io);

    // Handle new connections
    io.on("connection", (socket) => {

        console.log("User connected:", socket.user.name);

        // Handle chat events
        chatHandler(socket, io);

        personalChatHandler(socket, io);

        // Handle disconnection
        socket.on("disconnect", () => {
            console.log("User disconnected:", socket.user.name);
        });

    });

};
