import { createHash, randomBytes } from "node:crypto";
import { PATIENT_LINK_DAYS } from "@/lib/config";

export const createToken = (): string => randomBytes(32).toString("base64url");

export const isTokenShape = (token: string): boolean => /^[\w-]{43}$/.test(token);

export const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");

export const linkExpiry = (from = new Date()): Date => new Date(from.getTime() + PATIENT_LINK_DAYS * 86_400_000);
