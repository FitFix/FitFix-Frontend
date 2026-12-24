const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { requireAuth } = require('../middleware/authMiddleware');
const { loginPerIp, loginPerAccount, registerPerIp, codesPerEmail, codesPerIp } = require('../middleware/rateLimit');

// Demo seeding — disabled unless ENABLE_DEMO_SETUP=true (see controller).
router.post('/setup', authController.setup);
router.post('/login', loginPerIp, loginPerAccount, authController.login);
router.post('/register', registerPerIp, authController.register);
router.post('/verify-email', loginPerIp, authController.verifyEmail);
router.post('/forgot-password', codesPerIp, codesPerEmail, authController.forgotPassword);
router.post('/reset-password', loginPerIp, authController.resetPassword);
router.post('/google', loginPerIp, authController.google);
router.get('/config', authController.getConfig);
router.get('/me', requireAuth, authController.getMe);
router.put('/me', requireAuth, authController.updateMe);
router.post('/manager-login', loginPerIp, loginPerAccount, authController.managerLogin);

module.exports = router;
