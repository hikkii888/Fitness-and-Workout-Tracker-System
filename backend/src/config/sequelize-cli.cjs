// Connection settings for sequelize-cli (migrations and seeds). The app itself uses database.js.
const settings = { use_env_variable: 'DATABASE_URL', dialect: 'postgres', logging: false, seederStorage: 'none' };

module.exports = { development: settings, test: settings, production: settings };
