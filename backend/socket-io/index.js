const { identify, verify } = require("../middleware/auth");
const { User } = require("../model");
const { charge } = require("../middleware/rateLimit");
const { problem, assert } = require("../utils/validation");
const { send, receipt } = require("../services/messages");
const { access, participants } = require("../services/rooms");
const { peers, emit, prefs } = require("../services/people");
module.exports = (io) => {
  io.use(async (socket, next) => {
    try {
      const auth = await identify(socket.handshake.headers);
      assert(socket.handshake.auth?.account === auth.user.id);
      socket.data = auth;
      next();
    } catch {
      next(Error("Sign in again."));
    }
  });
  io.on("connection", (socket) => {
    const { session, user } = socket.data;
    const uid = user.id,
      channel = "user:" + uid;
    socket.join([channel, "session:" + session.id]);
    const expiry = setTimeout(
      () => socket.disconnect(true),
      Math.max(+session.expiresAt - Date.now(), 0),
    );
    const online = () => io.sockets.adapter.rooms.get(channel)?.size;
    async function presence(connected) {
      if (!connected)
        await User.update(
          { lastSeen: new Date() },
          { where: { id: uid }, silent: true },
        );
      const audience = await peers(uid);
      if (prefs(await User.findByPk(uid)).online)
        emit(io, audience, "presence", {
          id: uid,
          online: !!online(),
          lastSeen: new Date(),
        });
    }
    if (online() === 1) presence(true).catch(() => {});
    socket.on("disconnect", () => {
      clearTimeout(expiry);
      if (!online()) presence(false).catch(() => {});
    });
    function handle(event, fn) {
      socket.on(event, async (data, ack) => {
        if (typeof ack !== "function") ack = () => {};
        try {
          charge("socket:" + uid, 500);
          assert(data && typeof data === "object" && !Array.isArray(data));
          const current = await verify(session.id);
          assert(socket.connected, "Session closed.", 401);
          const value = await fn(data, current.user);
          ack({ success: true, ...value });
        } catch (e) {
          ack({ success: false, ...problem(e) });
          if (e.status === 401) socket.disconnect(true);
        }
      });
    }
    handle("send", (data) => send(io, uid, data));
    handle("receipt", (data) => receipt(io, uid, data));
    handle("typing", async (data, current) => {
      charge("typing:" + uid, 90);
      const { roomId } = await access(uid, data.roomId);
      assert(typeof data.active === "boolean");
      const audience = await participants(roomId);
      emit(
        io,
        audience.filter((n) => n !== uid),
        "typing",
        { roomId, name: current.name, userId: uid, active: data.active },
      );
    });
  });
};
