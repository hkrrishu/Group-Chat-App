const router = require("express").Router();
router.post(
  "/assist",
  require("../middleware/auth").auth,
  require("../controllers/aiController").assist,
);
module.exports = router;
