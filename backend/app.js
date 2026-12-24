const express = require('express');
const cors = require('cors');
const billingController = require('./controllers/billingController');

function createApp(clientOrigin) {
  const app = express();

  // Render (and most hosts) sit behind one proxy; trust it so req.ip is the real
  // client address — the rate limiters key on it.
  app.set('trust proxy', 1);
  app.use(cors({ origin: clientOrigin }));

  // Razorpay signs the exact bytes it sends, so this must come before express.json().
  app.post('/api/billing/webhook', express.raw({ type: () => true, limit: '1mb' }), billingController.webhook);

  // Camera frames arrive as base64 JPEGs, which can exceed the 100kb default
  // (especially from phones). Parse /api/ai with a larger limit first; the
  // global parser below then skips those already-read bodies.
  app.use('/api/ai', express.json({ limit: '2mb' }));
  app.use(express.json());

  app.use('/api/auth', require('./routes/authRoutes'));
  app.use('/api/billing', require('./routes/billingRoutes'));
  app.use('/api/admin', require('./routes/adminRoutes'));
  app.use('/api/ai', require('./routes/aiRoutes'));
  app.use('/api/workouts', require('./routes/workoutRoutes'));
  app.use('/api/leads', require('./routes/leadRoutes'));
  app.use('/api/plan', require('./routes/planRoutes'));

  app.get('/', (req, res) => {
    res.send('FitFix API is running');
  });

  app.get('/ping', (req, res) => {
    res.status(200).send('pong');
  });

  return app;
}

module.exports = { createApp };
