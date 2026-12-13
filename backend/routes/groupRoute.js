const router = require("express").Router();
const c = require("../controllers/groupController");
router.use(
  require("../middleware/auth").auth,
  require("../middleware/rateLimit").limit("group", 30),
);
router.post("/create", c.create);
router.patch("/:room", c.manage);
module.exports = router;
