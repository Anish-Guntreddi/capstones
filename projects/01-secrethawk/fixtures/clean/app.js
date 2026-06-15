// A clean source file with no secrets.

function add(a, b) {
  return a + b;
}

const config = {
  host: "localhost",
  port: 3000,
  timeout: 5000,
  retries: 3,
};

// Secrets should be loaded from the environment, never hardcoded.
const apiKey = process.env.API_KEY;
const dbPassword = process.env.DB_PASSWORD;

module.exports = { add, config, apiKey, dbPassword };
