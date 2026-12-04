
const Sequelize = require("sequelize");
const sequelize = require("../utils/dbConnection");

const ArchivedChat = sequelize.define("ArchivedChat", {
    id: {
        type: Sequelize.INTEGER,
        primaryKey: true
    },

    message: {
        type: Sequelize.TEXT,
        allowNull: true
    },

    type: {
        type: Sequelize.STRING,
        allowNull: false,
        defaultValue: "text"
    },

    mediaKey: {
        type: Sequelize.STRING,
        allowNull: true
    },

    fileName: {
        type: Sequelize.STRING,
        allowNull: true
    },

    mimeType: {
        type: Sequelize.STRING,
        allowNull: true
    },

    userId: {
        type: Sequelize.INTEGER,
        allowNull: false
    },

    roomId: {
        type: Sequelize.STRING,
        allowNull: false,
        defaultValue: "broadcast"
    }

}, {
    tableName: "ArchivedChats",
    timestamps: true
});

module.exports = ArchivedChat;

