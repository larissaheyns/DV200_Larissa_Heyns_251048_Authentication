const express  = require('express');
const crypto   = require('crypto');
const jwt      = require('jsonwebtoken');
const User     = require('../models/User');
const router   = express.Router();

function hashSequence(username, sequence, salt) {
  return crypto
    .createHmac('sha256', salt)
    .update(`${username}:${sequence.join('|')}`)
    .digest('hex');
}

function generateSalt() {
  return crypto.randomBytes(16).toString('hex');
}

function issueToken(userId) {
  return jwt.sign(
    { sub: userId, iss: 'crewmart.auth' },
    process.env.JWT_SECRET,
    { expiresIn: '24h' }
  );
}

const MAX_ATTEMPTS = 3;
const LOCK_MINUTES = 5;

//POST register
router.post('/register', async (req, res) => {
  try {
    const { username, color, sequence } = req.body;

    if (!username || username.length < 3)
      return res.status(400).json({ ok: false, msg: 'Username must be at least 3 characters.' });

    if (!color)
      return res.status(400).json({ ok: false, msg: 'Crewmate color is required.' });

    if (!Array.isArray(sequence) || sequence.length !== 3)
      return res.status(400).json({ ok: false, msg: 'Sequence must be exactly 3 tasks.' });

    const exists = await User.findOne({ username: username.toLowerCase() });
    if (exists)
      return res.status(409).json({ ok: false, msg: 'Username already taken.' });

    const salt = generateSalt();
    const sequenceHash = hashSequence(username.toLowerCase(), sequence, salt);

    await User.create({
      username: username.toLowerCase(),
      color,
      sequenceHash,
      salt,
      sequenceLength: sequence.length,
    });

    return res.status(201).json({ ok: true, msg: 'Registered successfully.' });

  } catch (err) {
    console.error(err);
    return res.status(500).json({ ok: false, msg: 'Server error.' });
  }
});

//POST login
router.post('/login', async (req, res) => {
  try {
    const { username, color, sequence } = req.body;

    const user = await User.findOne({ username: username?.toLowerCase() });
    if (!user)
      return res.status(401).json({ ok: false, msg: 'No crewmate found with that username.' });

    
    if (user.isLocked) {
      const wait = Math.ceil((user.lockUntil - Date.now()) / 1000);
      return res.status(429).json({ ok: false, msg: `Account locked. Try again in ${wait}s.` });
    }

    if (user.color !== color) {
      await handleFailedAttempt(user);
      return res.status(401).json({ ok: false, msg: 'Wrong crewmate color.' });
    }

    if (!Array.isArray(sequence) || sequence.length !== user.sequenceLength) {
      await handleFailedAttempt(user);
      return res.status(401).json({ ok: false, msg: 'Wrong task sequence.' });
    }

    const hash = hashSequence(user.username, sequence, user.salt);
    if (hash !== user.sequenceHash) {
      await handleFailedAttempt(user);
      return res.status(401).json({ ok: false, msg: 'Wrong task sequence. Emergency meeting called!' });
    }

    await User.findByIdAndUpdate(user._id, {
      loginAttempts: 0,
      lockUntil:     null,
      lastLogin:     new Date(),
      $inc: { loginCount: 1 },
    });

    const token = issueToken(user._id.toString());

    return res.json({
      ok: true,
      token,
      user: {
        username:   user.username,
        color:      user.color,
        loginCount: user.loginCount + 1,
        lastLogin:  new Date(),
      }
    });

  } catch (err) {
    console.error(err);
    return res.status(500).json({ ok: false, msg: 'Server error.' });
  }
});


async function handleFailedAttempt(user) {
  const attempts = user.loginAttempts + 1;
  const update = { loginAttempts: attempts };
  if (attempts >= MAX_ATTEMPTS) {
    update.lockUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000);
  }
  await User.findByIdAndUpdate(user._id, update);
}

module.exports = router;