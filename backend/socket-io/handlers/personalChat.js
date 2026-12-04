const Message = require("../../model/message");

module.exports = (socket, io) => {
  // Join a personal chat room
  socket.on("join-room", (roomId) => {
    socket.join(roomId);
    socket.roomId = roomId;

    console.log(socket.user.name + " joined room " + roomId);
  });

  // Send a personal message
  socket.on("sendMessage", async (data) => {
    try {
      const messageText = data.message;

      if (!messageText || !messageText.trim()) {
        return;
      }

      const roomId = socket.roomId || "broadcast";

      // Save message in MySQL
      const newMessage = await Message.create({
        message: messageText.trim(),
        userId: socket.user.id,
        roomId: roomId,
      });

      const messageData = {
        id: newMessage.id,
        message: newMessage.message,
        userId: socket.user.id,
        userName: socket.user.name,
        roomId: roomId,
        createdAt: newMessage.createdAt,
      };

      // Send only to users in this room
      if (roomId === "broadcast") {
        io.emit("Message", messageData);
      } else {
        io.to(roomId).emit("Message", messageData);
      }
    } catch (err) {
      console.log("Personal message error:", err);
    }
  });

  // Leave the current room
  socket.on("leave-room", (roomId) => {
    socket.leave(roomId);
    socket.roomId = null;

    console.log(socket.user.name + " left room " + roomId);
  });
};
