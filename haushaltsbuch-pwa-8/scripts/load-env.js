// Load environment variables from .env file if it exists
// This is called by app.config.ts during the Expo build process

try {
  require('dotenv').config();
} catch (e) {
  // dotenv not installed or .env file not found
  // This is fine for production builds on Netlify
  // Continue without additional env loading
}
