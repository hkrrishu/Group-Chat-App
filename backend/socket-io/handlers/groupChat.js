
const GroupMember = require("../../model/groupMember");
const Message = require("../../model/message");

module.exports = (socket, io) => {

    // Join a group room
    socket.on("join-group", async (groupId) => {
        try {
            const id = Number(groupId);

            if (!Number.isInteger(id) || id <= 0) {
                return;
            }

            // Check whether this user belongs to the group
            const membership = await GroupMember.findOne({
                where: {
                    groupId: id,
                    userId: socket.user.id
                }
            });

            if (!membership) {
                socket.emit("group-error", "You are not a member of this group");
                return;
            }

            // Leave the previously joined group, if any
            if (socket.groupRoomId) {
                socket.leave(`group-${socket.groupRoomId}`);
            }

            socket.groupRoomId = id;
            socket.join(`group-${id}`);

            console.log(socket.user.name + " joined group " + id);

        } catch (err) {
            console.log("Join group error:", err);
        }
    });


    // Send a message to the current group
    socket.on("send-group-message", async (data) => {
        try {
            const groupId = socket.groupRoomId;
            const messageText = data.message;

            if (!groupId || !messageText || !messageText.trim()) {
                return;
            }

            // Check membership again before saving the message
            const membership = await GroupMember.findOne({
                where: {
                    groupId: groupId,
                    userId: socket.user.id
                }
            });

            if (!membership) {
                socket.emit("group-error", "You are not a member of this group");
                return;
            }

            const roomId = `group-${groupId}`;

            const newMessage = await Message.create({
                message: messageText.trim(),
                userId: socket.user.id,
                roomId: roomId
            });

            const messageData = {
                id: newMessage.id,
                message: newMessage.message,
                userId: socket.user.id,
                userName: socket.user.name,
                roomId: roomId,
                createdAt: newMessage.createdAt
            };

            io.to(roomId).emit("GroupMessage", messageData);

        } catch (err) {
            console.log("Group message error:", err);
        }
    });


    // Leave a group room
    socket.on("leave-group", (groupId) => {
        const id = Number(groupId);

        if (!Number.isInteger(id) || id <= 0) {
            return;
        }

        socket.leave(`group-${id}`);

        if (socket.groupRoomId === id) {
            socket.groupRoomId = null;
        }

        console.log(socket.user.name + " left group " + id);
    });

};
