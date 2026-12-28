const workoutService = require('../services/workoutService');
const User = require('../models/User');
const mongoose = require('mongoose');

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

class WorkoutController {
  async getSessions(req, res) {
    try {
      const sessions = await workoutService.getSessions(req.user);
      res.json(sessions);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  async createSession(req, res) {
    try {
      const { exerciseId, exerciseName, reps, maxDepthAngle, avgSpeed } = req.body;
      const userId = req.user._id;
      if (!exerciseId) {
        return res.status(400).json({ error: 'exerciseId is required' });
      }

      // Optional: the plan exercise this tracker was used for (shown in history).
      const name = typeof exerciseName === 'string' ? exerciseName.trim().slice(0, 80) : '';
      const session = await workoutService.createSession(userId, exerciseId, reps, maxDepthAngle, avgSpeed, name || undefined);
      res.status(201).json(session);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }

  async getSummary(req, res) {
    try {
      const userId = req.params.userId === 'me' ? req.user._id : req.params.userId;
      
      if (req.user.role === 'user' && req.user._id.toString() !== userId.toString()) {
        return res.status(403).json({ error: "Access denied: cannot view another user's summary" });
      }
      
      if (!isValidObjectId(userId)) {
        return res.status(400).json({ error: 'Invalid userId' });
      }

      // Admins may only view members of their own gym.
      if (req.user.role !== 'user' && req.user._id.toString() !== userId.toString()) {
        const member = await User.exists({ _id: userId, gymId: req.user.gymId });
        if (!member) {
          return res.status(404).json({ error: 'User not found' });
        }
      }

      const summary = await workoutService.getSummary(userId);
      res.json(summary);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
}

module.exports = new WorkoutController();
