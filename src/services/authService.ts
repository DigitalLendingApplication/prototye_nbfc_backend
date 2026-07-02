import bcrypt from "bcryptjs";
import { z } from "zod";
import { User } from "../models/User";
import { createAuditLog } from "../models/AuditLog";
import { AppError } from "../utils/AppError";
import { signAccessToken } from "../utils/jwt";
import { UserRole } from "../types/enums";
import { AuthUser } from "../types";

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const registerAdminSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  fullName: z.string().min(2),
});

function toAuthUser(user: {
  _id: { toString(): string };
  email: string;
  fullName: string;
  role: UserRole;
}): AuthUser {
  return {
    id: user._id.toString(),
    email: user.email,
    fullName: user.fullName,
    role: user.role,
  };
}

export async function login(email: string, password: string) {
  const user = await User.findOne({ email: email.toLowerCase() }).select(
    "+passwordHash"
  );

  if (!user || !user.isActive) {
    throw new AppError("Invalid email or password", 401);
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw new AppError("Invalid email or password", 401);
  }

  const authUser = toAuthUser(user);
  const token = signAccessToken(authUser);

  return { user: authUser, token };
}

export async function getMe(userId: string): Promise<AuthUser> {
  const user = await User.findById(userId);

  if (!user || !user.isActive) {
    throw new AppError("Invalid or expired token", 401);
  }

  return toAuthUser(user);
}

export async function seedAdmin(
  email: string,
  password: string,
  fullName: string
) {
  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) {
    return { created: false, user: toAuthUser(existing) };
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.create({
    email: email.toLowerCase(),
    passwordHash,
    fullName,
    role: UserRole.ADMIN,
    isActive: true,
  });

  await createAuditLog({
    entityType: "user",
    entityId: user._id,
    action: "admin_seeded",
    performedBy: user._id,
    after: { email: user.email, role: user.role },
  });

  return { created: true, user: toAuthUser(user) };
}
