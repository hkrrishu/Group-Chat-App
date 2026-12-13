const router = require("express").Router();
const c = require("../controllers/userController");
const { auth } = require("../middleware/auth");
const { limit } = require("../middleware/rateLimit");
router.post("/signup", limit("signup", 10, 900000), c.signup);
router.post("/login", limit("login", 18, 900000), c.login);
router.get("/username-available", limit("available", 35), c.available);
router.get("/session", async (req, res) => {
  try {
    await require("../middleware/auth").identify(req.headers);
    res.json({ authenticated: true });
  } catch (e) {
    if (e.status !== 401) throw e;
    res.json({ authenticated: false });
  }
});
router.use(auth);
router.get("/me", c.me);
router.patch("/me", limit("profile", 20), c.update);
router.get("/find", limit("search", 25), c.find);
router.post("/password", limit("sensitive", 6, 900000), c.password);
router.delete("/me", limit("sensitive", 6, 900000), c.remove);
router.get("/sessions", c.sessions);
router.post("/logout", c.logout);
module.exports = router;
