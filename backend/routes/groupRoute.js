
const express = require("express");
const groupController = require("../controllers/groupController");
const authenticate = require("../middleware/auth");

const router = express.Router();

router.post("/create", authenticate, groupController.createGroup);
router.get("/all", authenticate, groupController.getGroups);
router.get("/:groupId/messages", authenticate, groupController.getGroupMessages);

module.exports = router;
