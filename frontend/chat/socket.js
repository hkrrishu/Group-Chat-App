import { toast, session } from "/shared.js";
export function realtime(user, handlers) {
  const socket = window.io({
    autoConnect: false,
    auth: { account: user.id },
    transports: ["websocket"],
  });
  for (const [event, fn] of Object.entries(handlers)) socket.on(event, fn);
  let timer;
  async function reauth() {
    clearTimeout(timer);
    try {
      await session();
      if (!socket.connected) socket.connect();
    } catch (e) {
      if (e.status !== 401) timer = setTimeout(reauth, 4000);
    }
  }
  socket.on("disconnect", (reason) => {
    if (reason === "io server disconnect") reauth();
  });
  socket.on("connect_error", () => {
    handlers.disconnect();
    if (!socket.active) timer = setTimeout(reauth, 3500);
  });
  window.addEventListener(
    "pagehide",
    () => {
      clearTimeout(timer);
      socket.close();
    },
    { once: true },
  );
  socket.connect();
  return async (event, data) => {
    if (!socket.connected) throw Error("Disconnected. Retry when online.");
    let result;
    try {
      result = await socket.timeout(10000).emitWithAck(event, data);
    } catch {
      throw Error("No confirmation. Retry safely.");
    }
    if (!result.success) throw Error(result.message);
    return result;
  };
}
export function notifications() {
  let audio;
  document.addEventListener(
    "pointerdown",
    () => {
      if (window.AudioContext) {
        audio = new AudioContext();
        audio.resume().catch(() => {});
      }
    },
    { once: true },
  );
  return (settings, room) => {
    if (room.muted || !settings[room.ownerId ? "groups" : "messages"]) return;
    const text = "New message in " + room.name;
    if (
      document.hidden &&
      settings.desktop &&
      window.Notification?.permission === "granted"
    ) {
      try {
        new Notification("NexChat", { body: text, tag: room.id });
      } catch {
        toast(text);
      }
    } else toast(text);
    if (audio && settings.sound) {
      const osc = audio.createOscillator(),
        gain = audio.createGain();
      osc.connect(gain).connect(audio.destination);
      osc.frequency.value = 620;
      gain.gain.value = 0.08;
      gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.23);
      osc.start();
      osc.stop(audio.currentTime + 0.25);
    }
  };
}
