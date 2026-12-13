const router = require("express").Router();
const c = require("../controllers/messageController");
router.use(require("../middleware/auth").auth);
router.get("/conversations", c.list);
router.post(
  "/direct",
  require("../middleware/rateLimit").limit("direct", 20),
  c.open,
);
router.get("/get", c.get);
router.post("/send", c.send);
router.get("/:room/details", c.details);
router.patch("/:room/preferences", c.preferences);
router.patch("/:room/:id", c.change);
module.exports = router;
