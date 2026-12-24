const mongoose = require('mongoose');
const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);
require('dotenv').config();
const { getJwtSecret } = require('./config/security');
const { createApp } = require('./app');

// Refuse to start with a missing or publicly known JWT secret: anyone could
// otherwise sign tokens for any user or gym.
try {
  getJwtSecret();
} catch (err) {
  console.error(`FATAL: ${err.message}`);
  process.exit(1);
}

const PORT = process.env.PORT || 5000;
const CLIENT_ORIGIN = process.env.FRONTEND_URL || '*';
const app = createApp(CLIENT_ORIGIN);

// Create HTTP server and integrate Socket.io (admin-only, one room per gym)
const http = require('http');
const { setupRealtime } = require('./realtime');
const server = http.createServer(app);
const io = setupRealtime(server, CLIENT_ORIGIN);

app.set('io', io); // Make io accessible in route handlers

// Database connection
const connectDB = async () => {
  try {
    if (!process.env.MONGODB_URI) {
      console.warn('MONGODB_URI not found in environment variables. Starting server without DB connection.');
      return;
    }
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('MongoDB Connected');
  } catch (error) {
    console.error('Error connecting to MongoDB:', error.message);
    process.exit(1);
  }
};

connectDB();

// Self-ping keep-alive mechanism to prevent Render free tier from sleeping after 15 mins of inactivity
const BACKEND_URL = process.env.RENDER_EXTERNAL_URL || process.env.BACKEND_URL || 'https://fitfix-backend.onrender.com';
const KEEP_ALIVE_INTERVAL = 14 * 60 * 1000; // 14 minutes

function startKeepAlive() {
  setInterval(() => {
    const pingUrl = `${BACKEND_URL}/ping`;
    const client = pingUrl.startsWith('https') ? require('https') : require('http');
    client.get(pingUrl, (res) => {
      console.log(`[Keep-Alive] Self-ping status code: ${res.statusCode}`);
    }).on('error', (err) => {
      console.error('[Keep-Alive] Self-ping failed:', err.message);
    });
  }, KEEP_ALIVE_INTERVAL);
}

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  startKeepAlive();
});

