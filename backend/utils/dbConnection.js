require("../config");
const { Sequelize } = require("sequelize");
const env = process.env;
module.exports = new Sequelize(
  env.DB_NAME,
  env.DB_USER,
  env.DB_PASSWORD || "",
  {
    dialect: "mysql",
    host: env.DB_HOST,
    port: Number(env.DB_PORT || 3306),
    dialectOptions: {
      socketPath: env.DB_SOCKET,
      ...(env.DB_TLS === "true" ? { ssl: { rejectUnauthorized: true } } : {}),
    },
    timezone: "+00:00",
    logging: false,
    pool: { min: 0, max: 10, idle: 10000, acquire: 10000 },
    define: { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" },
  },
);
