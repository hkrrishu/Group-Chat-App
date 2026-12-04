
const Group = require("../model/group");
const GroupMember = require("../model/groupMember");
const User = require("../model/user");
const { Op } = require("sequelize");
const sequelize = require("../utils/dbConnection");
const Message = require("../model/message");
const { getMediaUrl } = require("../utils/s3");
const ArchivedChat = require("../model/archivedChat");

exports.createGroup = async (req, res) => {
    const transaction = await sequelize.transaction();

    try {
        const { name, emails } = req.body;
        const creatorId = req.user.userId;

        if (!name || !name.trim()) {
            await transaction.rollback();

            return res.status(400).json({
                success: false,
                message: "Group name is required"
            });
        }

        if (!Array.isArray(emails) || emails.length === 0) {
            await transaction.rollback();

            return res.status(400).json({
                success: false,
                message: "Add at least one member email"
            });
        }

        // Clean emails and remove duplicates
        const memberEmails = [
            ...new Set(
                emails
                    .map(email => email.trim().toLowerCase())
                    .filter(email => email)
            )
        ];

        // Find registered users
        const users = await User.findAll({
            where: {
                email: {
                    [Op.in]: memberEmails
                }
            },
            attributes: ["id", "name", "email"],
            transaction
        });

        // Check whether every email exists
        if (users.length !== memberEmails.length) {
            await transaction.rollback();

            return res.status(400).json({
                success: false,
                message: "One or more email addresses are not registered"
            });
        }

        // Create the group
        const group = await Group.create({
            name: name.trim(),
            createdBy: creatorId
        }, { transaction });

        // Add creator and selected members
        const memberIds = [
            creatorId,
            ...users.map(user => user.id)
        ];

        const uniqueMemberIds = [...new Set(memberIds)];

        const groupMembers = uniqueMemberIds.map(userId => ({
            groupId: group.id,
            userId: userId
        }));

        await GroupMember.bulkCreate(groupMembers, { transaction });

        await transaction.commit();

        return res.status(201).json({
            success: true,
            message: "Group created successfully",
            group: {
                id: group.id,
                name: group.name,
                roomId: `group-${group.id}`,
                members: users
            }
        });

    } catch (err) {
        await transaction.rollback();
        console.log("Create group error:", err);

        return res.status(500).json({
            success: false,
            message: "Something went wrong"
        });
    }
};


// Get groups of the logged-in user
exports.getGroups = async (req, res) => {
    try {
        const memberships = await GroupMember.findAll({
            where: {
                userId: req.user.userId
            },
            include: [{
                model: Group
            }]
        });

        const groups = memberships.map(item => ({
            id: item.group.id,
            name: item.group.name,
            roomId: `group-${item.group.id}`
        }));

        return res.status(200).json({
            success: true,
            groups: groups
        });

    } catch (err) {
        console.log("Get groups error:", err);

        return res.status(500).json({
            success: false,
            message: "Something went wrong"
        });
    }
};



exports.getGroupMessages = async (req, res) => {
    try {
        const groupId = Number(req.params.groupId);

        if (!Number.isInteger(groupId) || groupId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid group ID"
            });
        }

        // Check whether the logged-in user belongs to this group
        const membership = await GroupMember.findOne({
            where: {
                groupId: groupId,
                userId: req.user.userId
            }
        });

        if (!membership) {
            return res.status(403).json({
                success: false,
                message: "You are not a member of this group"
            });
        }

        const roomId = `group-${groupId}`;

        // Fetch active and archived messages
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

        // Combine both tables
        const allMessages = [
            ...activeMessages,
            ...archivedMessages
        ];

        // Sort messages by creation date
        allMessages.sort((a, b) => {
            return new Date(a.createdAt) - new Date(b.createdAt);
        });

        // Generate temporary S3 URLs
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
        console.log("Get group messages error:", err);

        return res.status(500).json({
            success: false,
            message: "Something went wrong"
        });
    }
};
