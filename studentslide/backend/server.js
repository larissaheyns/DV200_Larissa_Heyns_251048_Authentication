const dns = require('dns');
dns.setServers(['8.8.8.8', '8.8.4.4']);

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
require("dotenv").config();

const User = require("./models/User");

const app = express();

app.use(cors());
app.use(express.json());

mongoose.connect(process.env.MONGODB_URI)
  .then(() => console.log("MongoDB Connected"))
  .catch((err) => console.log(err));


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

app.post("/register", async (req, res) => {
  try {
    const { username, color, sequence } = req.body;

    if (!username || username.length < 3)
      return res.status(400).json({ message: "Username must be at least 3 characters." });

    if (!color)
      return res.status(400).json({ message: "Crewmate color is required." });

    if (!Array.isArray(sequence) || sequence.length !== 3)
      return res.status(400).json({ message: "Sequence must be exactly 3 tasks." });

    const exists = await User.findOne({ username: username.toLowerCase() });
    if (exists)
      return res.status(409).json({ message: "Username already taken." });

    const salt = generateSalt();
    const sequenceHash = hashSequence(username.toLowerCase(), sequence, salt);

    const newUser = new User({
      username: username.toLowerCase(),
      color,
      sequenceHash,
      salt,
      sequenceLength: sequence.length,
    });

    await newUser.save();

    res.json({ message: "User registered successfully" });

  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

//POST login

app.post("/login", async (req, res) => {
  try {
    const { username, color, sequence } = req.body;

    const user = await User.findOne({ username: username?.toLowerCase() });

    if (!user)
      return res.status(400).json({ message: "User not found." });

    if (user.lockUntil && user.lockUntil > Date.now()) {
      const wait = Math.ceil((user.lockUntil - Date.now()) / 1000);
      return res.status(429).json({ message: `Account locked. Try again in ${wait}s.` });
    }

    if (user.color !== color) {
      await handleFailedAttempt(user);
      return res.status(400).json({ message: "Wrong crewmate color." });
    }

    if (!Array.isArray(sequence) || sequence.length !== user.sequenceLength) {
      await handleFailedAttempt(user);
      return res.status(400).json({ message: "Wrong task sequence." });
    }

    const hash = hashSequence(user.username, sequence, user.salt);
    if (hash !== user.sequenceHash) {
      await handleFailedAttempt(user);
      return res.status(400).json({ message: "Wrong task sequence. Emergency meeting called!" });
    }

    await User.findByIdAndUpdate(user._id, {
      loginAttempts: 0,
      lockUntil: null,
      lastLogin: new Date(),
      $inc: { loginCount: 1 },
    });

    const token = issueToken(user._id.toString());

    res.json({
      message: "Login successful",
      token,
      user: {
        username: user.username,
        color: user.color,
        loginCount: user.loginCount + 1,
      }
    });

  } catch (error) {
    res.status(500).json({ message: error.message });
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

// GET

app.get("/me", requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.sub).select('-sequenceHash -salt');
    if (!user) return res.status(404).json({ message: "User not found." });
    res.json({ user });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer '))
    return res.status(401).json({ message: "No token provided." });
  try {
    const token = header.split(' ')[1];
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired token." });
  }
}

app.listen(process.env.PORT, () => {
  console.log(`Server running on port ${process.env.PORT}`);
});