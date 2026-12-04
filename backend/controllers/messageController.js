
const Message = require("../model/message");
const ArchivedChat = require("../model/archivedChat");
const User = require("../model/user");
const { getMediaUrl } = require("../utils/s3");

exports.sendMessage = async (req, res) => {
    try {
        const { message } = req.body;

        if (!message || !message.trim()) {
            return res.status(400).json({
                success: false,
                message: "Message cannot be empty"
            });
        }

        const newMessage = await Message.create({
            message: message,
            userId: req.user.userId
        });

        return res.status(201).json({
            success: true,
            message: "Message sent successfully",
            data: newMessage
        });

    } catch (err) {
        console.log(err);

        return res.status(500).json({
            success: false,
            message: "Something went wrong"
        });
    }
};


exports.getMessages = async (req, res) => {
    try {
        const roomId = req.query.roomId;

        if (!roomId) {
            return res.status(400).json({
                success: false,
                message: "Room ID is required"
            });
        }

        const currentUser = await User.findByPk(req.user.userId);

        if (!currentUser) {
            return res.status(401).json({
                success: false,
                message: "User not found"
            });
        }

        // Check whether this room belongs to the logged-in user
        const users = await User.findAll({
            attributes: ["id", "email"]
        });

        const validRoom = users.some((user) => {
            if (user.id === currentUser.id) {
                return false;
            }

            const expectedRoomId = [
                currentUser.email,
                user.email
            ].sort().join("-");

            return expectedRoomId === roomId;
        });

        if (!validRoom) {
            return res.status(403).json({
                success: false,
                message: "You cannot access this conversation"
            });
        }

        // Fetch messages from both tables
        const [activeMessages, archivedMessages] = await Promise.all([
            Message.findAll({
                where: {
                    roomId: roomId
                }
            }),

            ArchivedChat.findAll({
                where: {
                    roomId: roomId
                }
            })
        ]);

        // Combine both results
        const allMessages = [
            ...activeMessages,
            ...archivedMessages
        ];

        // Sort messages by creation date
        allMessages.sort((a, b) => {
            return new Date(a.createdAt) - new Date(b.createdAt);
        });

        // Generate fresh S3 URLs for media messages
        const updatedMessages = await Promise.all(
            allMessages.map(async (msg) => {
                const data = msg.toJSON();

                if (data.mediaKey) {
                    data.mediaUrl = await getMediaUrl(data.mediaKey);
                }

                return data;
            })
        );

        return res.status(200).json({
            success: true,
            messages: updatedMessages
        });

    } catch (err) {
        console.log("Get messages error:", err);

        return res.status(500).json({
            success: false,
            message: "Something went wrong"
        });
    }
};
