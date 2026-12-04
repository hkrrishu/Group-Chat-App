
const Sequelize = require("sequelize");
const sequelize = require("../utils/dbConnection");
const User = require("./user");

const Group = sequelize.define("group", {
    id: {
        type: Sequelize.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },

    name: {
        type: Sequelize.STRING,
        allowNull: false
    },

    createdBy: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
            model: User,
            key: "id"
        }
    }
});

Group.belongsTo(User, {
    foreignKey: "createdBy",
    as: "creator"
});

module.exports = Group;
