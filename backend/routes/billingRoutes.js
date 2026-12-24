const express = require('express');
const router = express.Router();
const billingController = require('../controllers/billingController');
const { requireAuth } = require('../middleware/authMiddleware');
const { checkoutPerUser, syncPerUser } = require('../middleware/rateLimit');

// POST /api/billing/webhook is mounted in app.js: it needs the raw body.
router.get('/plans', billingController.getPlans);
router.get('/me', requireAuth, billingController.getStatus);
router.post('/checkout', requireAuth, checkoutPerUser, billingController.checkout);
router.post('/sync', requireAuth, syncPerUser, billingController.sync);

module.exports = router;
