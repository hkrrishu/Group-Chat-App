const jwt = require("jsonwebtoken");
const User = require("../model/user");

module.exports = (io) => {

    io.use(async (socket, next) => {
        try {
            const token = socket.handshake.auth.token;

            if (!token) {
                return next(new Error("Token missing"));
            }

            const decoded = jwt.verify(token, process.env.JWT_SECRET);

            const user = await User.findByPk(decoded.userId);

            if (!user) {
                return next(new Error("User not found"));
            }

            socket.user = user;

            next();

        } catch (err) {
            next(new Error("Invalid token"));
        }
    });

};