'use strict';
const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema(
  {
    orgId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true, maxlength: 200 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['owner', 'admin', 'technician'], default: 'technician' },
    active: { type: Boolean, default: true },
    phone: { type: String, trim: true, maxlength: 40 },
    // Provincial applicator / exterminator licence or certificate number.
    licenceNumber: { type: String, trim: true, maxlength: 60 },
    mustChangePassword: { type: Boolean, default: false },
    // Bumped to invalidate every access token for this user at once.
    tokenVersion: { type: Number, default: 0 },
    // null means "use the server default" (AI_USER_DAILY_LIMIT).
    aiDailyLimit: { type: Number, min: 0, default: null },
    lastLoginAt: { type: Date },
  },
  { timestamps: true },
);

UserSchema.methods.toPublic = function toPublic() {
  return {
    id: this._id.toString(),
    orgId: this.orgId.toString(),
    name: this.name,
    email: this.email,
    role: this.role,
    active: this.active,
    phone: this.phone || '',
    licenceNumber: this.licenceNumber || '',
    mustChangePassword: this.mustChangePassword,
    aiDailyLimit: this.aiDailyLimit,
    lastLoginAt: this.lastLoginAt,
    createdAt: this.createdAt,
  };
};

UserSchema.virtual('isAdmin').get(function isAdmin() {
  return this.role === 'owner' || this.role === 'admin';
});

module.exports = mongoose.model('User', UserSchema);
