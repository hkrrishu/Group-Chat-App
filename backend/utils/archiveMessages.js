
const { Op } = require("sequelize");

const sequelize = require("./dbConnection");
const Message = require("../model/message");
const ArchivedChat = require("../model/archivedChat");

const archiveOldMessages = async () => {
    const BATCH_SIZE = 500;

    // Messages older than 24 hours
    const cutoffDate = new Date(
        Date.now() - 24 * 60 * 60 * 1000
    );

    let totalArchived = 0;

    try {
        while (true) {
            const transaction = await sequelize.transaction();

            try {
                // Find old messages
                const oldMessages = await Message.findAll({
                    where: {
                        createdAt: {
                            [Op.lt]: cutoffDate
                        }
                    },
                    order: [["id", "ASC"]],
                    limit: BATCH_SIZE,
                    transaction,
                    lock: transaction.LOCK.UPDATE
                });

                // No more old messages
                if (oldMessages.length === 0) {
                    await transaction.commit();
                    break;
                }

                // Convert Sequelize objects into normal objects
                const messagesToArchive = oldMessages.map(
                    message => message.toJSON()
                );

                // Copy messages into ArchivedChats
                await ArchivedChat.bulkCreate(
                    messagesToArchive,
                    {
                        transaction,
                        updateOnDuplicate: [
                            "message",
                            "type",
                            "mediaKey",
                            "fileName",
                            "mimeType",
                            "userId",
                            "roomId",
                            "createdAt",
                            "updatedAt"
                        ]
                    }
                );

                // Get IDs of messages that were copied
                const messageIds = oldMessages.map(
                    message => message.id
                );

                // Delete original messages only after copying
                await Message.destroy({
                    where: {
                        id: {
                            [Op.in]: messageIds
                        }
                    },
                    transaction
                });

                // Save both operations together
                await transaction.commit();

                totalArchived += oldMessages.length;

                console.log(
                    `${oldMessages.length} messages archived successfully`
                );

            } catch (error) {
                await transaction.rollback();
                throw error;
            }
        }

        console.log(
            `Archiving completed. Total messages: ${totalArchived}`
        );

        return totalArchived;

    } catch (error) {
        console.log("Message archiving failed:", error);
        throw error;
    }
};

module.exports = archiveOldMessages;
