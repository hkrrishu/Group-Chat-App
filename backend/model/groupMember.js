
const Sequelize = require("sequelize");
const sequelize = require("../utils/dbConnection");
const Group = require("./group");
const User = require("./user");

const GroupMember = sequelize.define("groupmember", {
    id: {
        type: Sequelize.INTEGER,
        autoIncrement: true,
        primaryKey: true
    },

    groupId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
            model: Group,
            key: "id"
        }
    },

    userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
            model: User,
            key: "id"
        }
    }
}, {
    indexes: [
        {
            unique: true,
            fields: ["groupId", "userId"]
        }
    ]
});

Group.hasMany(GroupMember, {
    foreignKey: "groupId"
});

GroupMember.belongsTo(Group, {
    foreignKey: "groupId"
});

User.hasMany(GroupMember, {
    foreignKey: "userId"
});

GroupMember.belongsTo(User, {
    foreignKey: "userId"
});

module.exports = GroupMember;
