const express = require("express");
const userController = require("../controllers/userController");
const authenticate = require("../middleware/auth");


const router = express.Router();

router.post("/signup", userController.signup);
router.post("/login", userController.login);
router.get("/find", authenticate, userController.findUser);

module.exports = router;
