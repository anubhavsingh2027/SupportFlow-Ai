import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { env } from "./config.js";

export type AuthUser = { id: string; organizationId?: string; role: string };
declare global {
  namespace Express {
    interface Request {
      auth?: AuthUser;
      requestId?: string;
    }
  }
}

export function requestContext(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  req.requestId = req.header("x-request-id") ?? crypto.randomUUID();
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const cookieToken = req.headers.cookie
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith("access_token="))
    ?.slice(13);
  const bearer = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  const token = cookieToken ?? bearer;
  if (!token)
    return res.status(401).json({
      success: false,
      error: { code: "UNAUTHORIZED", message: "Authentication required" },
    });
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as AuthUser;
    req.auth = payload;
    next();
  } catch {
    res.status(401).json({
      success: false,
      error: {
        code: "TOKEN_EXPIRED",
        message: "Invalid or expired access token",
      },
    });
  }
}

export function requireRoles(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (
      !req.auth ||
      (!roles.includes(req.auth.role) && req.auth.role !== "SUPER_ADMIN")
    ) {
      return res.status(403).json({
        success: false,
        error: { code: "FORBIDDEN", message: "Insufficient permissions" },
      });
    }
    next();
  };
}

export function tenantGuard(req: Request, res: Response, next: NextFunction) {
  const organizationId =
    req.params.organizationId ??
    req.body?.organizationId ??
    req.auth?.organizationId;
  if (
    req.auth?.role !== "SUPER_ADMIN" &&
    organizationId &&
    organizationId !== req.auth?.organizationId
  ) {
    return res.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Resource not found" },
    });
  }
  next();
}
