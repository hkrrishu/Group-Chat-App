const Message = require("../../model/message");

module.exports = (socket, io) => {

    socket.on("send-message", async (text) => {

        try {
            if (!text || !text.trim()) {
                return;
            }

            // Save message in database
            const newMessage = await Message.create({
                message: text.trim(),
                userId: socket.user.id
            });

            // Prepare message data
            const messageData = {
                id: newMessage.id,
                message: newMessage.message,
                userId: socket.user.id,
                userName: socket.user.name,
                createdAt: newMessage.createdAt
            };

            // Send message to all connected users
            io.emit("receive-message", messageData);

        } catch (err) {
            console.log(err);
        }

    });

};