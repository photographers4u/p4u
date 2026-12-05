import type { Context } from "hono";
import { z } from "zod";
import {
  type AdminPermission,
  hasAdminPermission,
} from "@/lib/admin-permissions";
import { reviewStatusSchema } from "@/zod/helpers";
import { type ApiAuthEnv, getRequiredUser } from "./require-auth-middleware";

export const reviewSortBySchema = z.enum(["createdAt", "reviewedAt"]);
export const reviewSortOrderSchema = z.enum(["asc", "desc"]);

export function createReviewListQuerySchema<
  TCategorySchema extends z.ZodTypeAny,
  TStatusSchema extends z.ZodTypeAny = typeof reviewStatusSchema,
>(
  categorySchema: TCategorySchema,
  options?: {
    defaultLimit?: number;
    maxLimit?: number;
    statusSchema?: TStatusSchema;
  },
) {
  const defaultLimit = options?.defaultLimit ?? 8;
  const maxLimit = options?.maxLimit ?? 24;
  const statusSchema = options?.statusSchema ?? reviewStatusSchema;

  return z.object({
    status: statusSchema.optional(),
    category: categorySchema.optional(),
    sortBy: reviewSortBySchema.default("createdAt"),
    sortOrder: reviewSortOrderSchema.default("desc"),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(maxLimit).default(defaultLimit),
  });
}

export function getAdminUserOrResponse(
  c: Context<ApiAuthEnv>,
  permission: AdminPermission = "panel.access",
) {
  const user = getRequiredUser(c);

  if (!hasAdminPermission(user.role, permission)) {
    return {
      ok: false as const,
      response: c.json(
        { message: "You don't have permission to do that" },
        403,
      ),
    };
  }

  return {
    ok: true as const,
    user,
  };
}
