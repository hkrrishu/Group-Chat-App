
const socketAuth = require("./middleware");
const chatHandler = require("./handlers/chat");
const personalChatHandler = require("./handlers/personalChat");
const groupChatHandler = require("./handlers/groupChat");

module.exports = (io) => {

    // Authenticate Socket.IO connections
    socketAuth(io);

    io.on("connection", (socket) => {

        console.log("User connected:", socket.user.name);

        // Existing normal chat
        chatHandler(socket, io);

        // Existing personal chat
        personalChatHandler(socket, io);

        // New group chat
        groupChatHandler(socket, io);

        socket.on("disconnect", () => {
            console.log("User disconnected:", socket.user.name);
        });

    });

};
