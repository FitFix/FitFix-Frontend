const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Gym = require('../models/Gym');
const Trainer = require('../models/Trainer');
const { getJwtSecret, getAdminAccessToken, safeEqual } = require('../config/security');

const codes = require('../services/codeService');
const emailService = require('../services/emailService');
const googleService = require('../services/googleService');

const MIN_PASSWORD_LENGTH = 8;

const createToken = (_id, tokenVersion = 0) => {
  return jwt.sign({ _id, v: tokenVersion }, getJwtSecret(), { expiresIn: '3d' });
};

// Request fields must be plain text: an object here could become a database query.
const text = (value) => (typeof value === 'string' ? value.trim() : '');
const cleanEmail = (value) => text(value).toLowerCase();
const isEmail = (value) => value.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);

/** "98765 43210", "098765 43210" and "+91 98765-43210" all become +919876543210. Null if invalid. */
const normalizePhone = (value) => {
  const digits = text(value).replace(/[\s().-]/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return `+91${digits}`;
  if (/^0[6-9]\d{9}$/.test(digits)) return `+91${digits.slice(1)}`;
  if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
  if (/^\+91/.test(digits)) return /^\+91[6-9]\d{9}$/.test(digits) ? digits : null;
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null;
};

const accountView = (user) => ({
  _id: user._id,
  email: user.email,
  name: user.name,
  phone: user.phone,
  gymId: user.gymId,
  role: user.role,
  subscriptionExpiry: user.subscriptionExpiry
});
const sessionView = (user) => ({ ...accountView(user), token: createToken(user._id, user.tokenVersion) });

// Self-registered members join the first gym (no gym selection/invite yet).
const defaultGym = async () => {
  const gym = await Gym.findOne();
  if (gym) return gym;
  // Placeholder owner account nobody can log in to (random password).
  return Gym.create({
    name: 'FitFix HQ',
    adminEmail: 'hq@fitfix.com',
    passwordHash: await bcrypt.hash(require('crypto').randomBytes(32).toString('hex'), 10),
    subscriptionStatus: 'active'
  });
};

const sendCodeOrFail = async (res, email, purpose) => {
  try {
    await codes.issue(email, purpose);
    return true;
  } catch (err) {
    console.error('Code email failed:', err.message);
    res.status(502).json({ error: 'We could not send the email. Please try again in a moment.' });
    return false;
  }
};

class AuthController {
  // Seeds demo accounts with a well-known password. Only available when
  // explicitly enabled for local development — never on a real deployment.
  async setup(req, res) {
    if (process.env.ENABLE_DEMO_SETUP !== 'true') {
      return res.status(404).json({ error: 'Not found' });
    }
    try {
      const salt = await bcrypt.genSalt(10);
      const hash = await bcrypt.hash('password123', salt);
      
      let gym = await Gym.findOne({ adminEmail: 'admin@fitfix.com' });
      if (!gym) {
        gym = await Gym.create({
          name: 'FitFix HQ',
          adminEmail: 'admin@fitfix.com',
          passwordHash: hash,
          subscriptionStatus: 'active'
        });
      }

      let user = await User.findOne({ email: 'user@fitfix.com' });
      if (!user) {
        const expiry = new Date();
        expiry.setMonth(expiry.getMonth() + 3);

        user = await User.create({
          name: 'Demo User',
          email: 'user@fitfix.com',
          phone: '555-0101',
          passwordHash: hash,
          gymId: gym._id,
          role: 'user',
          subscriptionExpiry: expiry,
          attendanceLog: [new Date()]
        });
      }

      let expiringUser = await User.findOne({ email: 'soon@example.com' });
      if (!expiringUser) {
        const expiry = new Date();
        expiry.setDate(expiry.getDate() + 4);

        expiringUser = await User.create({
          name: 'Expiring Soon User',
          email: 'soon@example.com',
          phone: '555-0103',
          passwordHash: hash,
          gymId: gym._id,
          role: 'user',
          subscriptionExpiry: expiry
        });
      }

      let expiredUser = await User.findOne({ email: 'expired@example.com' });
      if (!expiredUser) {
        const expiry = new Date();
        expiry.setDate(expiry.getDate() - 5);

        expiredUser = await User.create({
          name: 'Expired Member',
          email: 'expired@example.com',
          phone: '555-0102',
          passwordHash: hash,
          gymId: gym._id,
          role: 'user',
          subscriptionExpiry: expiry
        });
      }

      let trainer = await Trainer.findOne({ gymId: gym._id, phone: '555-0199' });
      if (!trainer) {
        trainer = await Trainer.create({
          name: 'Arnold S.',
          phone: '555-0199',
          salary: 5000,
          gymId: gym._id,
          attendanceLog: [new Date()]
        });
      }

      res.status(200).json({
        message: 'Setup complete',
        credentials: {
          manager: { email: 'admin@fitfix.com', password: 'password123' },
          member: { email: 'user@fitfix.com', password: 'password123' }
        },
        gym,
        users: [user, expiringUser, expiredUser],
        trainers: [trainer]
      });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }

  // What the sign-in page should offer. Nothing here is secret.
  getConfig(req, res) {
    res.json({
      googleClientId: googleService.isConfigured() ? process.env.GOOGLE_CLIENT_ID : null,
      emailCodes: emailService.isConfigured()
    });
  }

  async login(req, res) {
    const email = cleanEmail(req.body?.email);
    const password = req.body?.password;

    try {
      if (!email || typeof password !== 'string' || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      let user = await User.findOne({ email });

      if (user) {
        if (!user.passwordHash) {
          return res.status(400).json({ error: 'This account has no password. Use "Continue with Google", or "Forgot password" to set one.' });
        }
        if (!(await bcrypt.compare(password, user.passwordHash))) {
          return res.status(400).json({ error: 'Invalid login credentials' });
        }
        if (user.emailVerified === false) {
          if (!(await sendCodeOrFail(res, email, 'signup'))) return;
          return res.json({ needsCode: true, email });
        }
      } else {
        const gym = await Gym.findOne({ adminEmail: email });
        if (!gym || !(await bcrypt.compare(password, gym.passwordHash))) {
          return res.status(400).json({ error: 'Invalid login credentials' });
        }
        user = await User.create({
          name: gym.name,
          email,
          passwordHash: gym.passwordHash,
          gymId: gym._id,
          role: 'admin'
        });
      }

      // Members without an active plan can log in; the paid features themselves
      // are locked (see requireActivePlan).
      res.status(200).json(sessionView(user));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Could not log in. Please try again.' });
    }
  }

  async register(req, res) {
    const name = text(req.body?.name);
    const email = cleanEmail(req.body?.email);
    const password = req.body?.password;
    const adminToken = text(req.body?.adminToken);
    const gymName = text(req.body?.gymName);

    try {
      if (!name || name.length > 120) return res.status(400).json({ error: 'Please enter your name' });
      if (!isEmail(email)) return res.status(400).json({ error: 'Please enter a valid email address' });
      if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
        return res.status(400).json({ error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters` });
      }
      const phone = text(req.body?.phone) ? normalizePhone(req.body.phone) : undefined;
      if (phone === null) return res.status(400).json({ error: 'Please enter a valid phone number' });

      // Also block gym-owner emails: a member account with that email would
      // shadow the owner at /login and lock them out of their gym.
      const [existingUser, existingGym] = await Promise.all([
        User.findOne({ email }),
        Gym.exists({ adminEmail: email })
      ]);
      // An address nobody has confirmed yet doesn't belong to anyone: sign up again freely.
      const unconfirmed = existingUser?.emailVerified === false;
      if ((existingUser && !unconfirmed) || existingGym) {
        return res.status(400).json({ error: 'Email already registered' });
      }

      // Becoming a gym owner needs the private ADMIN_ACCESS_TOKEN. With no
      // token configured, owner self-registration is disabled.
      const adminSecret = getAdminAccessToken();
      if (adminToken && (!adminSecret || !safeEqual(adminToken, adminSecret))) {
        return res.status(403).json({ error: 'Invalid admin access token' });
      }

      const passwordHash = await bcrypt.hash(password, 10);

      if (adminToken) {
        if (unconfirmed) await User.deleteOne({ _id: existingUser._id, emailVerified: false });
        const gym = await Gym.create({
          name: gymName || `${name}'s Gym`,
          adminEmail: email,
          passwordHash,
          subscriptionStatus: 'active'
        });
        const owner = await User.create({ name, email, phone, passwordHash, gymId: gym._id, role: 'admin' });
        return res.status(201).json(sessionView(owner));
      }

      const needsCode = emailService.isConfigured();
      let user;
      if (unconfirmed) {
        user = await User.findOneAndUpdate(
          { _id: existingUser._id, emailVerified: false },
          { name, phone, passwordHash, ...(needsCode ? {} : { $unset: { emailVerified: 1 } }) },
          { returnDocument: 'after' }
        );
        if (!user) return res.status(400).json({ error: 'Email already registered' });
      } else {
        const gym = await defaultGym();
        user = await User.create({
          name, email, phone, passwordHash, gymId: gym._id, role: 'user',
          // No free access: camera workouts unlock with the first payment.
          emailVerified: needsCode ? false : undefined
        });
      }

      if (needsCode) {
        if (!(await sendCodeOrFail(res, email, 'signup'))) return;
        return res.status(201).json({ needsCode: true, email });
      }
      res.status(201).json(sessionView(user));
    } catch (error) {
      if (error.code === 11000) return res.status(400).json({ error: 'Email already registered' });
      console.error(error);
      res.status(500).json({ error: 'Could not create the account. Please try again.' });
    }
  }

  // Finishes a sign-up. The password is asked for again (the page still has it)
  // so that a code can only ever confirm the password its owner chose.
  async verifyEmail(req, res) {
    const email = cleanEmail(req.body?.email);
    const password = req.body?.password;
    try {
      const user = email ? await User.findOne({ email, emailVerified: false }) : null;
      if (!user || typeof password !== 'string' || !(await bcrypt.compare(password, user.passwordHash || ''))) {
        return res.status(400).json({ error: 'Please sign up or log in again' });
      }
      if (!(await codes.consume(email, 'signup', text(req.body?.code)))) {
        return res.status(400).json({ error: 'That code is wrong or has expired' });
      }
      const verified = await User.findOneAndUpdate(
        { _id: user._id, passwordHash: user.passwordHash },
        { emailVerified: true },
        { returnDocument: 'after' }
      );
      if (!verified) return res.status(400).json({ error: 'Please sign up or log in again' });
      res.json(sessionView(verified));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Could not confirm the email. Please try again.' });
    }
  }

  async forgotPassword(req, res) {
    const email = cleanEmail(req.body?.email);
    if (!isEmail(email)) return res.status(400).json({ error: 'Please enter a valid email address' });
    if (!emailService.isConfigured()) {
      return res.status(503).json({ error: 'Password reset by email is not available yet. Please contact us.' });
    }
    // Same answer whether or not the account exists, and without waiting, so
    // this can't be used to find out who has an account.
    res.json({ sent: true });
    try {
      if (await User.exists({ email })) await codes.issue(email, 'reset');
    } catch (error) {
      console.error('Reset email failed:', error.message);
    }
  }

  async resetPassword(req, res) {
    const email = cleanEmail(req.body?.email);
    const password = req.body?.password;
    try {
      if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
        return res.status(400).json({ error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters` });
      }
      if (!email || !(await codes.consume(email, 'reset', text(req.body?.code)))) {
        return res.status(400).json({ error: 'That code is wrong or has expired' });
      }
      const passwordHash = await bcrypt.hash(password, 10);
      const user = await User.findOneAndUpdate(
        { email },
        { passwordHash, emailVerified: true, $inc: { tokenVersion: 1 } }, // signs out other devices
        { returnDocument: 'after' }
      );
      if (!user) return res.status(400).json({ error: 'That code is wrong or has expired' });
      if (user.role === 'admin') await Gym.updateOne({ _id: user.gymId, adminEmail: email }, { passwordHash });
      res.json(sessionView(user));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Could not reset the password. Please try again.' });
    }
  }

  async google(req, res) {
    if (!googleService.isConfigured()) return res.status(503).json({ error: 'Google sign-in is not available yet' });

    let identity;
    try {
      identity = await googleService.verify(text(req.body?.credential));
    } catch {
      return res.status(401).json({ error: 'Google sign-in failed. Please try again.' });
    }
    const email = cleanEmail(identity.email);
    if (!identity.googleId || !email || !identity.emailVerified) {
      return res.status(401).json({ error: 'Your Google account has no confirmed email address' });
    }

    try {
      let user = await User.findOne({ googleId: identity.googleId });
      if (!user) {
        const [sameEmail, ownerEmail] = await Promise.all([
          User.findOne({ email }),
          Gym.exists({ adminEmail: email })
        ]);
        if (ownerEmail || sameEmail?.role === 'admin') {
          return res.status(400).json({ error: 'Gym owner accounts sign in with email and password' });
        }
        if (sameEmail) {
          // If nobody ever proved they own this email, whoever set the password
          // might be someone else. Google just proved it, so drop that password.
          const trusted = sameEmail.emailVerified === true;
          user = await User.findOneAndUpdate(
            { _id: sameEmail._id },
            {
              googleId: identity.googleId,
              emailVerified: true,
              ...(trusted ? {} : { $unset: { passwordHash: 1 }, $inc: { tokenVersion: 1 } })
            },
            { returnDocument: 'after' }
          );
        } else {
          const gym = await defaultGym();
          user = await User.create({
            name: text(identity.name).slice(0, 120) || email.split('@')[0],
            email,
            googleId: identity.googleId,
            emailVerified: true,
            gymId: gym._id,
            role: 'user'
          });
        }
      }
      res.json(sessionView(user));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Google sign-in failed. Please try again.' });
    }
  }

  async getMe(req, res) {
    try {
      const user = await User.findById(req.user._id);
      if (!user) return res.status(404).json({ error: 'Account not found' });
      res.json(accountView(user));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Could not load your account' });
    }
  }

  async updateMe(req, res) {
    try {
      const name = text(req.body?.name);
      if (!name || name.length > 120) return res.status(400).json({ error: 'Please enter your name' });
      const phone = text(req.body?.phone) ? normalizePhone(req.body.phone) : '';
      if (phone === null) return res.status(400).json({ error: 'Please enter a valid phone number' });
      const user = await User.findByIdAndUpdate(req.user._id, { name, phone }, { returnDocument: 'after' });
      if (!user) return res.status(404).json({ error: 'Account not found' });
      res.json(accountView(user));
    } catch (error) {
      console.error(error);
      res.status(500).json({ error: 'Could not save your details' });
    }
  }

  async managerLogin(req, res) {
    const { email, password } = req.body;

    try {
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      const gym = await Gym.findOne({ adminEmail: email.toLowerCase().trim() });
      if (!gym) {
        return res.status(400).json({ error: 'Invalid manager credentials' });
      }

      const match = await bcrypt.compare(password, gym.passwordHash);
      if (!match) {
        return res.status(400).json({ error: 'Invalid manager credentials' });
      }

      const token = createToken(gym._id);
      res.status(200).json({ email: gym.adminEmail, token, name: gym.name, gymId: gym._id, role: 'admin' });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  }
}

module.exports = new AuthController();
