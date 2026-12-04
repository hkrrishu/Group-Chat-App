
const Message = require("../model/message");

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

        const messages = await Message.findAll({
            where: {
                roomId: roomId
            },
            order: [["createdAt", "ASC"]]
        });

        return res.status(200).json({
            success: true,
            messages: messages
        });

    } catch (err) {
        console.log(err);

        return res.status(500).json({
            success: false,
            message: "Something went wrong"
        });
    }
};