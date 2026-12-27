import mongoose, { Schema } from "mongoose";

const baseOptions = { timestamps: true };

export const Organization = mongoose.model("Organization", new Schema({
  name: { type: String, required: true, trim: true },
  slug: { type: String, required: true, unique: true, lowercase: true },
  logoUrl: String,
  plan: { type: String, enum: ["starter", "growth", "enterprise"], default: "starter" },
  settings: { type: Schema.Types.Mixed, default: {} },
  deactivatedAt: Date
}, baseOptions));

export const User = mongoose.model("User", new Schema({
  email: { type: String, required: true, lowercase: true, trim: true, index: true },
  passwordHash: { type: String, required: true, select: false },
  name: { type: String, required: true, trim: true },
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization", index: true },
  role: { type: String, enum: ["SUPER_ADMIN", "ORGANIZATION_ADMIN", "SUPPORT_MANAGER", "SUPPORT_AGENT", "CUSTOMER"], required: true },
  emailVerifiedAt: Date,
  deactivatedAt: Date
}, baseOptions));
User.schema.index({ organizationId: 1, email: 1 }, { unique: true });

export const RefreshToken = mongoose.model("RefreshToken", new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  tokenHash: { type: String, required: true, unique: true, select: false },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
  revokedAt: Date,
  replacedByHash: String
}, baseOptions));

export const Ticket = mongoose.model("Ticket", new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
  number: { type: String, required: true },
  customerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  assignedAgentId: { type: Schema.Types.ObjectId, ref: "User" },
  subject: { type: String, required: true, trim: true },
  description: { type: String, required: true },
  category: { type: String, enum: ["Technical issue", "Payment issue", "Account issue", "Security issue", "Refund request", "Product inquiry", "Service complaint", "General support"], default: "General support" },
  priority: { type: String, enum: ["LOW", "MEDIUM", "HIGH", "CRITICAL"], default: "MEDIUM" },
  status: { type: String, enum: ["OPEN", "IN_PROGRESS", "WAITING_FOR_CUSTOMER", "ESCALATED", "RESOLVED", "CLOSED", "REOPENED"], default: "OPEN" },
  tags: [{ type: String }],
  aiConfidence: Number,
  sentimentScore: Number,
  slaDeadline: Date,
  resolutionAt: Date,
  version: { type: Number, default: 0 }
}, baseOptions));
Ticket.schema.index({ organizationId: 1, number: 1 }, { unique: true });
Ticket.schema.index({ organizationId: 1, status: 1, createdAt: -1 });
Ticket.schema.index({ organizationId: 1, assignedAgentId: 1, status: 1 });

export const TicketMessage = mongoose.model("TicketMessage", new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
  ticketId: { type: Schema.Types.ObjectId, ref: "Ticket", required: true, index: true },
  senderId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  body: { type: String, required: true },
  internal: { type: Boolean, default: false }
}, baseOptions));

export const TicketActivity = mongoose.model("TicketActivity", new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
  ticketId: { type: Schema.Types.ObjectId, ref: "Ticket", required: true },
  actorId: { type: Schema.Types.ObjectId, ref: "User" },
  action: { type: String, required: true },
  metadata: Schema.Types.Mixed
}, baseOptions));

export const KnowledgeDocument = mongoose.model("KnowledgeDocument", new Schema({
  organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
  title: { type: String, required: true },
  contentHash: { type: String, required: true },
  objectKey: { type: String, required: true },
  mimeType: String,
  status: { type: String, enum: ["UPLOADED", "PROCESSING", "READY", "FAILED"], default: "UPLOADED" },
  version: { type: Number, default: 1 },
  error: String
}, baseOptions));
KnowledgeDocument.schema.index({ organizationId: 1, contentHash: 1 }, { unique: true });

export const OutboxEvent = mongoose.model("OutboxEvent", new Schema({
  organizationId: Schema.Types.ObjectId,
  type: { type: String, required: true },
  payload: { type: Schema.Types.Mixed, required: true },
  processedAt: Date,
  attempts: { type: Number, default: 0 }
}, baseOptions));
