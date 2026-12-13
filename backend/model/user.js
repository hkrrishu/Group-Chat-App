const { DataTypes: T } = require("sequelize");
const db = require("../utils/dbConnection");
const required = { type: T.STRING, allowNull: false };
module.exports = db.define(
  "user",
  {
    name: { ...required },
    email: { ...required, unique: true },
    phone: { ...required, unique: true },
    password: { ...required },
    username: { type: T.STRING(24), unique: true },
    phoneKey: { type: T.STRING(32), unique: true },
    emailKey: { type: T.STRING, unique: true },
    bio: T.STRING(280),
    status: T.STRING(100),
    avatarKey: T.STRING(512),
    settings: T.JSON,
    lastSeen: T.DATE,
    deletedAt: T.DATE,
    discoverPhone: { type: T.BOOLEAN, defaultValue: false },
    discoverEmail: { type: T.BOOLEAN, defaultValue: false },
  },
  { indexes: [{ fields: ["name"] }] },
);
