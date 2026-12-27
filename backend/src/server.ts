import http from "node:http";
import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { Server as SocketServer } from "socket.io";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import axios from "axios";
import { z } from "zod";
import { pinoHttp } from "pino-http";
import swaggerUi from "swagger-ui-express";
import { Registry, Counter, Histogram } from "prom-client";
import { env } from "./config.js";
import {
  requireAuth,
  requireRoles,
  requestContext,
  tenantGuard,
} from "./middleware.js";
import {
  Organization,
  User,
  RefreshToken,
  Ticket,
  TicketMessage,
  TicketActivity,
  KnowledgeDocument,
  OutboxEvent,
} from "./models.js";

const app = express();
const server = http.createServer(app);
const io = new SocketServer(server, {
  cors: { origin: env.CLIENT_URL, credentials: true },
});

const registry = new Registry();
const httpRequests = new Counter({
  name: "supportflow_http_requests_total",
  help: "HTTP requests",
  labelNames: ["method", "route", "status"],
  registers: [registry],
});
const httpDuration = new Histogram({
  name: "supportflow_http_duration_seconds",
  help: "HTTP latency",
  labelNames: ["route"],
  registers: [registry],
});

app.use(pinoHttp());
app.use(requestContext);
app.use(helmet());
app.use(cors({ origin: env.CLIENT_URL, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.use((req, res, next) => {
  const end = httpDuration.startTimer({ route: req.path });
  res.on("finish", () => {
    httpRequests.inc({
      method: req.method,
      route: req.path,
      status: String(res.statusCode),
    });
    end();
  });
  next();
});

const success = (res: express.Response, data: unknown, status = 200) =>
  res
    .status(status)
    .json({ success: true, data, requestId: res.req.requestId });

const openApi = {
  openapi: "3.0.3",
  info: { title: "SupportFlow AI API", version: "1.0.0" },
  servers: [{ url: "/api/v1" }],
  paths: {
    "/auth/register": {
      post: {
        summary: "Register organization and administrator",
        responses: { "201": { description: "Created" } },
      },
    },
    "/auth/login": {
      post: {
        summary: "Authenticate",
        responses: { "200": { description: "Authenticated" } },
      },
    },
    "/tickets": {
      get: {
        summary: "List tenant tickets",
        responses: { "200": { description: "Ticket list" } },
      },
      post: {
        summary: "Create ticket",
        responses: { "201": { description: "Created" } },
      },
    },
  },
};
app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApi));

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error("Unauthorized"));
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as {
      organizationId: string;
    };
    socket.data.organizationId = payload.organizationId;
    next();
  } catch {
    next(new Error("Unauthorized"));
  }
});
io.on("connection", (socket) => {
  socket.join(`organization:${socket.data.organizationId}`);
  socket.on("join-ticket", (ticketId: string) =>
    socket.join(`ticket:${ticketId}`),
  );
  socket.on("typing", (payload: { ticketId: string }) =>
    socket
      .to(`ticket:${payload.ticketId}`)
      .emit("typing", { senderId: socket.id }),
  );
});

app.get("/health", (_req, res) => success(res, { status: "ok" }));
app.get("/ready", (_req, res) =>
  success(res, {
    status: mongoose.connection.readyState === 1 ? "ready" : "not-ready",
  }),
);
app.get("/metrics", async (_req, res) => {
  res.set("Content-Type", registry.contentType);
  res.send(await registry.metrics());
});

app.post("/api/v1/auth/register", async (req, res, next) => {
  try {
    const input = z
      .object({
        organizationName: z.string().min(2),
        name: z.string().min(2),
        email: z.string().email(),
        password: z.string().min(12),
      })
      .parse(req.body);
    const slug =
      input.organizationName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") +
      "-" +
      crypto.randomBytes(3).toString("hex");
    const organization = await Organization.create({
      name: input.organizationName,
      slug,
    });
    const passwordHash = await bcrypt.hash(input.password, 12);
    const user = await User.create({
      name: input.name,
      email: input.email,
      passwordHash,
      organizationId: organization._id,
      role: "ORGANIZATION_ADMIN",
      emailVerifiedAt: new Date(),
    });
    const accessToken = jwt.sign(
      {
        id: String(user._id),
        organizationId: String(organization._id),
        role: user.role,
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: "15m" },
    );
    const refreshToken = crypto.randomBytes(48).toString("hex");
    await RefreshToken.create({
      userId: user._id,
      tokenHash: crypto.createHash("sha256").update(refreshToken).digest("hex"),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    res.cookie("access_token", accessToken, {
      httpOnly: true,
      secure: env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 15 * 60 * 1000,
    });
    success(
      res,
      {
        accessToken,
        refreshToken,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          organizationId: organization._id,
        },
        organization,
      },
      201,
    );
  } catch (error) {
    next(error);
  }
});

app.post("/api/v1/auth/login", async (req, res, next) => {
  try {
    const input = z
      .object({ email: z.string().email(), password: z.string() })
      .parse(req.body);
    const user = await User.findOne({
      email: input.email,
      deactivatedAt: { $exists: false },
    }).select("+passwordHash");
    if (!user || !(await bcrypt.compare(input.password, user.passwordHash)))
      return res
        .status(401)
        .json({
          success: false,
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Invalid email or password",
          },
        });
    const accessToken = jwt.sign(
      {
        id: String(user._id),
        organizationId: String(user.organizationId),
        role: user.role,
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: "15m" },
    );
    const refreshToken = crypto.randomBytes(48).toString("hex");
    await RefreshToken.create({
      userId: user._id,
      tokenHash: crypto.createHash("sha256").update(refreshToken).digest("hex"),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    res.cookie("access_token", accessToken, {
      httpOnly: true,
      secure: env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 15 * 60 * 1000,
    });
    success(res, {
      accessToken,
      refreshToken,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        organizationId: user.organizationId,
      },
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/v1/auth/refresh", async (req, res, next) => {
  try {
    const refreshToken = req.body.refreshToken as string;
    if (!refreshToken)
      return res
        .status(401)
        .json({
          success: false,
          error: { code: "UNAUTHORIZED", message: "Refresh token required" },
        });
    const hash = crypto.createHash("sha256").update(refreshToken).digest("hex");
    const stored = await RefreshToken.findOne({
      tokenHash: hash,
      revokedAt: { $exists: false },
      expiresAt: { $gt: new Date() },
    });
    if (!stored)
      return res
        .status(401)
        .json({
          success: false,
          error: {
            code: "INVALID_REFRESH_TOKEN",
            message: "Refresh token is invalid or expired",
          },
        });
    const user = await User.findById(stored.userId);
    if (!user)
      return res
        .status(401)
        .json({
          success: false,
          error: { code: "UNAUTHORIZED", message: "User not found" },
        });
    const newRefreshToken = crypto.randomBytes(48).toString("hex");
    const newHash = crypto
      .createHash("sha256")
      .update(newRefreshToken)
      .digest("hex");
    stored.revokedAt = new Date();
    stored.replacedByHash = newHash;
    await stored.save();
    await RefreshToken.create({
      userId: user._id,
      tokenHash: newHash,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });
    const accessToken = jwt.sign(
      {
        id: String(user._id),
        organizationId: String(user.organizationId),
        role: user.role,
      },
      env.JWT_ACCESS_SECRET,
      { expiresIn: "15m" },
    );
    res.cookie("access_token", accessToken, {
      httpOnly: true,
      secure: env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 15 * 60 * 1000,
    });
    success(res, { accessToken, refreshToken: newRefreshToken });
  } catch (error) {
    next(error);
  }
});

app.post("/api/v1/auth/logout", requireAuth, async (req, res) => {
  res.clearCookie("access_token");
  await RefreshToken.updateMany(
    { userId: req.auth!.id, revokedAt: { $exists: false } },
    { $set: { revokedAt: new Date() } },
  );
  success(res, { loggedOut: true });
});

app.get("/api/v1/tickets", requireAuth, async (req, res) => {
  const organizationId = req.auth!.organizationId;
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const status = req.query.status as string | undefined;
  const query: Record<string, unknown> = { organizationId };
  if (status) query.status = status;
  if (req.auth!.role === "CUSTOMER") query.customerId = req.auth!.id;
  if (req.auth!.role === "SUPPORT_AGENT") query.assignedAgentId = req.auth!.id;
  const tickets = await Ticket.find(query)
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
  success(res, { tickets, nextCursor: null });
});

app.post("/api/v1/tickets", requireAuth, async (req, res, next) => {
  try {
    const input = z
      .object({
        subject: z.string().min(3),
        description: z.string().min(10),
        priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
        tags: z.array(z.string()).optional(),
      })
      .parse(req.body);
    const organizationId = req.auth!.organizationId;
    const number = `SF-${Date.now().toString().slice(-8)}`;
    const ticket = await Ticket.create({
      organizationId,
      number,
      customerId: req.auth!.id,
      subject: input.subject,
      description: input.description,
      priority: input.priority ?? "MEDIUM",
      tags: input.tags ?? [],
    });
    await OutboxEvent.create({
      organizationId,
      type: "ticket.classification.requested",
      payload: { ticketId: ticket._id },
    });
    await TicketActivity.create({
      organizationId,
      ticketId: ticket._id,
      actorId: req.auth!.id,
      action: "TICKET_CREATED",
    });
    try {
      await axios.post(
        `${env.AI_SERVICE_URL}/v1/classify`,
        {
          text: `${input.subject} ${input.description}`,
          organization_id: organizationId,
        },
        {
          timeout: 2500,
          headers: { "x-internal-secret": env.INTERNAL_SERVICE_SECRET },
        },
      );
    } catch {
      /* Core ticket management remains available if AI is offline. */
    }
    io.to(`organization:${organizationId}`).emit("ticket-created", {
      id: String(ticket._id),
      number: ticket.number,
    });
    success(res, ticket, 201);
  } catch (error) {
    next(error);
  }
});

app.get("/api/v1/tickets/:id", requireAuth, tenantGuard, async (req, res) => {
  const ticket = await Ticket.findOne({
    _id: req.params.id,
    organizationId: req.auth!.organizationId,
  });
  if (!ticket)
    return res
      .status(404)
      .json({
        success: false,
        error: { code: "NOT_FOUND", message: "Ticket not found" },
      });
  success(res, ticket);
});

app.patch(
  "/api/v1/tickets/:id",
  requireAuth,
  requireRoles("ORGANIZATION_ADMIN", "SUPPORT_MANAGER", "SUPPORT_AGENT"),
  async (req, res, next) => {
    try {
      const input = z
        .object({
          status: z
            .enum([
              "OPEN",
              "IN_PROGRESS",
              "WAITING_FOR_CUSTOMER",
              "ESCALATED",
              "RESOLVED",
              "CLOSED",
              "REOPENED",
            ])
            .optional(),
          assignedAgentId: z.string().optional(),
          priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).optional(),
          version: z.number().int().nonnegative(),
        })
        .parse(req.body);
      const ticket = await Ticket.findOne({
        _id: req.params.id,
        organizationId: req.auth!.organizationId,
        version: input.version,
      });
      if (!ticket)
        return res
          .status(409)
          .json({
            success: false,
            error: {
              code: "CONFLICT",
              message: "Ticket changed by another request",
            },
          });
      Object.assign(ticket, { ...input, version: input.version + 1 });
      if (input.status === "RESOLVED" || input.status === "CLOSED")
        ticket.resolutionAt = new Date();
      await ticket.save();
      await TicketActivity.create({
        organizationId: ticket.organizationId,
        ticketId: ticket._id,
        actorId: req.auth!.id,
        action: "TICKET_UPDATED",
        metadata: input,
      });
      io.to(`organization:${ticket.organizationId}`).emit("ticket-updated", {
        id: String(ticket._id),
        status: ticket.status,
      });
      success(res, ticket);
    } catch (error) {
      next(error);
    }
  },
);

app.get("/api/v1/tickets/:id/messages", requireAuth, async (req, res) => {
  const ticket = await Ticket.findOne({
    _id: req.params.id,
    organizationId: req.auth!.organizationId,
  });
  if (!ticket)
    return res
      .status(404)
      .json({
        success: false,
        error: { code: "NOT_FOUND", message: "Ticket not found" },
      });
  const messages = await TicketMessage.find({
    ticketId: ticket._id,
    organizationId: req.auth!.organizationId,
  })
    .sort({ createdAt: 1 })
    .lean();
  success(res, messages);
});

app.post(
  "/api/v1/tickets/:id/messages",
  requireAuth,
  async (req, res, next) => {
    try {
      const input = z
        .object({
          body: z.string().min(1).max(10000),
          internal: z.boolean().optional(),
        })
        .parse(req.body);
      const ticket = await Ticket.findOne({
        _id: req.params.id,
        organizationId: req.auth!.organizationId,
      });
      if (!ticket)
        return res
          .status(404)
          .json({
            success: false,
            error: { code: "NOT_FOUND", message: "Ticket not found" },
          });
      const message = await TicketMessage.create({
        organizationId: ticket.organizationId,
        ticketId: ticket._id,
        senderId: req.auth!.id,
        body: input.body,
        internal: input.internal ?? false,
      });
      io.to(`ticket:${ticket._id}`).emit("message", message);
      success(res, message, 201);
    } catch (error) {
      next(error);
    }
  },
);

app.get("/api/v1/analytics/dashboard", requireAuth, async (req, res) => {
  const organizationId = req.auth!.organizationId;
  const tickets = await Ticket.aggregate([
    { $match: { organizationId: new mongoose.Types.ObjectId(organizationId) } },
    { $group: { _id: "$status", count: { $sum: 1 } } },
  ]);
  const total = tickets.reduce((sum, item) => sum + item.count, 0);
  const resolved =
    tickets.find((item) => item._id === "RESOLVED" || item._id === "CLOSED")
      ?.count ?? 0;
  success(res, {
    totalTickets: total,
    openTickets: tickets.find((item) => item._id === "OPEN")?.count ?? 0,
    resolvedTickets: resolved,
    escalatedTickets:
      tickets.find((item) => item._id === "ESCALATED")?.count ?? 0,
    byStatus: tickets,
  });
});

app.post(
  "/api/v1/knowledge-base",
  requireAuth,
  requireRoles("ORGANIZATION_ADMIN", "SUPPORT_MANAGER"),
  async (req, res, next) => {
    try {
      const input = z
        .object({ title: z.string().min(2), content: z.string().min(1) })
        .parse(req.body);
      const hash = crypto
        .createHash("sha256")
        .update(input.content)
        .digest("hex");
      const document = await KnowledgeDocument.create({
        organizationId: req.auth!.organizationId,
        title: input.title,
        contentHash: hash,
        objectKey: `knowledge/${req.auth!.organizationId}/${hash}`,
        mimeType: "text/plain",
        status: "READY",
      });
      success(res, document, 201);
    } catch (error) {
      next(error);
    }
  },
);

app.get("/api/v1/knowledge-base", requireAuth, async (req, res) => {
  const documents = await KnowledgeDocument.find({
    organizationId: req.auth!.organizationId,
  })
    .sort({ createdAt: -1 })
    .lean();
  success(res, documents);
});

app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (error instanceof z.ZodError)
      return res
        .status(400)
        .json({
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid request",
            details: error.flatten(),
          },
        });
    console.error(error);
    res
      .status(500)
      .json({
        success: false,
        error: {
          code: "INTERNAL_ERROR",
          message: "An unexpected error occurred",
        },
      });
  },
);

async function start() {
  await mongoose.connect(env.MONGODB_URI);
  server.listen(env.PORT, () =>
    console.log(`SupportFlow API listening on port ${env.PORT}`),
  );
}

async function shutdown() {
  await mongoose.disconnect();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
