const Message = require("../model/message");
const User = require("../model/user");
const GroupMember = require("../model/groupMember");
const { uploadFile, getMediaUrl } = require("../utils/s3");

exports.uploadMedia = async (req, res) => {
    try {
        const file = req.file;

        if (!file) {
            return res.status(400).json({
                success: false,
                message: "Please select a file"
            });
        }

        const { chatType, otherUserId, groupId, message } = req.body;

        let roomId;

        // Personal chat
        if (chatType === "personal") {
            const otherUser = await User.findByPk(otherUserId);

            if (!otherUser || otherUser.id === req.user.userId) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid user"
                });
            }

            const currentUser = await User.findByPk(req.user.userId);

            if (!currentUser) {
                return res.status(401).json({
                    success: false,
                    message: "User not found"
                });
            }

            roomId = [currentUser.email, otherUser.email]
                .sort()
                .join("-");
        }

        // Group chat
        else if (chatType === "group") {
            const id = Number(groupId);

            if (!Number.isInteger(id) || id <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid group"
                });
            }

            const membership = await GroupMember.findOne({
                where: {
                    groupId: id,
                    userId: req.user.userId
                }
            });

            if (!membership) {
                return res.status(403).json({
                    success: false,
                    message: "You are not a member of this group"
                });
            }

            roomId = `group-${id}`;
        }

        else {
            return res.status(400).json({
                success: false,
                message: "Invalid chat type"
            });
        }

        // Upload file to S3
        const mediaKey = await uploadFile(file);

        // Save message details in MySQL
        const newMessage = await Message.create({
            message: message || null,
            type: file.mimetype.startsWith("image/") ? "image" :
                  file.mimetype.startsWith("video/") ? "video" : "file",
            mediaKey: mediaKey,
            fileName: file.originalname,
            mimeType: file.mimetype,
            userId: req.user.userId,
            roomId: roomId
        });

        // Generate temporary download URL
        const mediaUrl = await getMediaUrl(mediaKey);

        const messageData = {
            id: newMessage.id,
            message: newMessage.message,
            type: newMessage.type,
            mediaUrl: mediaUrl,
            fileName: newMessage.fileName,
            mimeType: newMessage.mimeType,
            userId: req.user.userId,
            roomId: roomId,
            createdAt: newMessage.createdAt
        };

        // Broadcast to the correct chat
        const io = req.app.get("io");

        if (chatType === "group") {
            io.to(roomId).emit("GroupMessage", messageData);
        } else {
            io.to(roomId).emit("Message", messageData);
        }

        return res.status(201).json({
            success: true,
            message: "File uploaded successfully",
            data: messageData
        });

    } catch (err) {
        console.log("Media upload error:", err);

        return res.status(500).json({
            success: false,
            message: "File upload failed"
        });
    }
};