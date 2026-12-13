const { DataTypes: T } = require("sequelize");
const db = require("../utils/dbConnection");
const User = require("./user");
const user = () => ({
  type: T.INTEGER,
  allowNull: false,
  references: { model: User, key: "id" },
  onDelete: "RESTRICT",
});
const flag = () => ({ type: T.BOOLEAN, allowNull: false, defaultValue: false });
const counter = () => ({ type: T.INTEGER, allowNull: false, defaultValue: 0 });
const Session = db.define(
  "session",
  {
    id: { type: T.STRING(64), primaryKey: true },
    userId: user(),
    expiresAt: { type: T.DATE, allowNull: false },
    device: T.STRING,
  },
  { indexes: [{ fields: ["expiresAt"] }] },
);
const Room = db.define("room", {
  id: { type: T.STRING(45), primaryKey: true },
  name: T.STRING(255),
  description: T.STRING(280),
  ownerId: { ...user(), allowNull: true },
  avatarKey: T.STRING(512),
  deletedAt: T.DATE,
  lastId: counter(),
});
const room = () => ({
  type: T.STRING(45),
  allowNull: false,
  references: { model: Room, key: "id" },
  onDelete: "RESTRICT",
});
const Member = db.define(
  "participant",
  {
    roomId: room(),
    userId: user(),
    pinned: flag(),
    muted: flag(),
    archived: flag(),
    baselineId: counter(),
    readId: counter(),
    deliveredId: counter(),
  },
  {
    indexes: [
      { unique: true, fields: ["roomId", "userId"] },
      { fields: ["userId", "archived", "pinned", "roomId"] },
    ],
  },
);
const Post = db.define(
  "post",
  {
    roomId: room(),
    userId: user(),
    clientId: { type: T.STRING(72), allowNull: false },
    message: T.TEXT,
    type: { type: T.STRING, defaultValue: "text" },
    mediaKey: T.STRING(512),
    fileName: T.STRING,
    mimeType: T.STRING,
    replyId: T.INTEGER,
    editedAt: T.DATE,
    deletedAt: T.DATE,
    reactions: T.JSON,
    revision: counter(),
  },
  {
    indexes: [
      { unique: true, fields: ["userId", "clientId"] },
      { fields: ["roomId", "id"] },
      { fields: ["roomId", "createdAt", "id"] },
      { fields: ["roomId", "deletedAt", "id", "userId"] },
    ],
  },
);
const Cleanup = db.define("cleanup", {
  key: { type: T.STRING(512), primaryKey: true },
});
const Migration = db.define("migration", {
  id: { type: T.STRING, primaryKey: true },
});
module.exports = { db, User, Room, Post, Member, Session, Migration, Cleanup };
