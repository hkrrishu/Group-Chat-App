const { randomUUID } = require("crypto");
const { db, Room, Member, User, Cleanup } = require("../model");
const { assert, field, id } = require("../utils/validation");
const { access, participants } = require("../services/rooms");
const { emit } = require("../services/people");
async function checkUsers(ids, transaction) {
  const users = await User.findAll({
    where: { id: ids, deletedAt: null },
    attributes: ["id"],
    order: [["id", "ASC"]],
    transaction,
    lock: true,
  });
  assert(users.length === ids.length, "One or more people are unavailable.");
}
exports.create = async (req, res) => {
  const ownerId = req.user.id;
  const { name, members, description = "" } = req.body;
  assert(
    Array.isArray(members) && members.length > 0 && members.length < 100,
    "Select 1–99 other people.",
  );
  const ids = [ownerId, ...members.map(id)];
  assert(new Set(ids).size === ids.length, "Duplicate group member.");
  const roomId = "group-" + randomUUID();
  await db.transaction(async (transaction) => {
    await checkUsers(ids, transaction);
    await Room.create(
      {
        id: roomId,
        ownerId,
        name: field(name, 100, 1),
        description: field(description, 280),
      },
      { transaction },
    );
    await Member.bulkCreate(
      ids.map((userId) => ({ userId, roomId })),
      { transaction },
    );
  });
  emit(req.app.get("io"), ids, "refresh");
  res.status(201).json({ roomId });
};
exports.manage = async (req, res) => {
  const uid = req.user.id,
    b = req.body;
  const ids = await db.transaction(async (transaction) => {
    const { room, roomId } = await access(uid, req.params.room, transaction);
    assert(room.ownerId, "Group required.");
    const ids = await participants(roomId, transaction);
    if (b.action !== "leave")
      assert(uid === room.ownerId, "Owner permission required.", 403);
    switch (b.action) {
      case "update":
        await room.update(
          {
            name: field(b.name, 100, 1),
            description: field(b.description, 280),
          },
          { transaction },
        );
        break;
      case "transfer": {
        const target = id(b.userId);
        assert(
          ids.includes(target) && uid !== target,
          "Choose another group member.",
        );
        await checkUsers([target], transaction);
        await room.update({ ownerId: target }, { transaction });
        break;
      }
      case "add": {
        const userId = id(b.userId);
        assert(
          !ids.includes(userId) && ids.length < 100,
          "Already a member or group is full.",
          409,
        );
        await checkUsers([userId], transaction);
        await Member.create(
          { roomId, userId, baselineId: room.lastId },
          { transaction },
        );
        ids.push(userId);
        break;
      }
      case "remove":
      case "leave": {
        const userId = b.action === "leave" ? uid : id(b.userId);
        assert(
          ids.includes(userId) && userId !== room.ownerId,
          "Transfer ownership before leaving.",
        );
        await Member.destroy({ where: { roomId, userId }, transaction });
        break;
      }
      case "delete":
        assert(b.confirm === "DELETE", "Confirm group deletion.");
        if (room.avatarKey)
          await Cleanup.create({ key: room.avatarKey }, { transaction });
        await room.update(
          { deletedAt: new Date(), avatarKey: null },
          { transaction },
        );
        await Member.destroy({ where: { roomId }, transaction });
        break;
      default:
        assert(false);
    }
    return ids;
  });
  emit(req.app.get("io"), ids, "refresh");
  res.json({ success: true });
};
