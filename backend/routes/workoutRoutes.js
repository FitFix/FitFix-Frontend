const express = require('express');
const router = express.Router();
const workoutController = require('../controllers/workoutController');
const { requireAuth, requireActivePlan } = require('../middleware/authMiddleware');

router.use(requireAuth);

router.get('/sessions', workoutController.getSessions);
// An hour's grace, so a workout under way when the plan ends can still be saved.
router.post('/sessions', requireActivePlan({ graceMs: 60 * 60 * 1000 }), workoutController.createSession);
router.get('/summary/:userId', workoutController.getSummary);

module.exports = router;
