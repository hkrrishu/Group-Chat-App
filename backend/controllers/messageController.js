const rooms = require("../services/rooms");
const messages = require("../services/messages");
const { emit } = require("../services/people");
const { assert } = require("../utils/validation");
exports.open = async (req, res) => {
  const roomId = await rooms.openDirect(req.user.id, req.body.userId);
  await rooms.notify(req.app.get("io"), roomId, "refresh");
  res.json({ roomId });
};
exports.list = async (req, res) => {
  const offset = Number(req.query.offset || 0);
  assert(Number.isSafeInteger(offset) && offset >= 0);
  res.json(await rooms.list(req.app.get("io"), req.user.id, offset));
};
exports.details = async (req, res) =>
  res.json(
    await rooms.details(req.app.get("io"), req.user.id, req.params.room),
  );
exports.preferences = async (req, res) => {
  const { self } = await rooms.access(req.user.id, req.params.room);
  const { key, value } = req.body;
  assert(
    ["muted", "pinned", "archived"].includes(key) && typeof value === "boolean",
  );
  await self.update({ [key]: value });
  emit(req.app.get("io"), [req.user.id], "refresh");
  res.json({ success: true });
};
exports.send = async (req, res) =>
  res.json(await messages.send(req.app.get("io"), req.user.id, req.body));
exports.get = async (req, res) =>
  res.json(await messages.history(req.user.id, req.query));
exports.change = async (req, res) =>
  res.json({
    post: await messages.change(
      req.app.get("io"),
      req.user.id,
      req.params.room,
      req.params.id,
      req.body,
    ),
  });
