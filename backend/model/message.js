
const Sequelize = require("sequelize");
const sequelize = require("../utils/dbConnection");
const User = require("./user");

const Message = sequelize.define("message", {
    id: {
        type: Sequelize.INTEGER,
        autoIncrement: true,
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
        allowNull: false,
        references: {
            model: User,
            key: "id"
        }
    },

    roomId: {
        type: Sequelize.STRING,
        allowNull: false,
        defaultValue: "broadcast"
    }
});

// One user can send multiple messages.
User.hasMany(Message, {
    foreignKey: "userId"
});

// Every message belongs to one user.
Message.belongsTo(User, {
    foreignKey: "userId"
});

module.exports = Message;
