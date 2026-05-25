const mongoose = require("mongoose");

const UserSchema = new mongoose.Schema({
  username:       { type: String, required: true, unique: true, lowercase: true, trim: true },
  color:          { type: String, required: true },
  sequenceHash:   { type: String, required: true },
  salt:           { type: String, required: true },
  sequenceLength: { type: Number, required: true },
  loginCount:     { type: Number, default: 0 },
  loginAttempts:  { type: Number, default: 0 },
  lockUntil:      { type: Date, default: null },
  lastLogin:      { type: Date },
  createdAt:      { type: Date, default: Date.now },
});

module.exports = mongoose.model("User", UserSchema);