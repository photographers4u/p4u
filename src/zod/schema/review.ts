import z from "zod";
import { requiredTextSchema } from "@/zod/helpers";
import { optionalText } from "@/zod/schema/studio";

/**
 * Client reviews of a photographer. Every review comes from a real booking
 * (a studio project), so it is "verified" by construction.
 * requested = link sent, waiting for the client; published = live on the
 * profile; hidden = taken down by P4U staff.
 */
export const reviewStatusValues = ["requested", "published", "hidden"] as const;
export type ReviewStatus = (typeof reviewStatusValues)[number];

export const reviewSubmitSchema = z.object({
  rating: z.number().int().min(1, "Pick a rating").max(5),
  text: requiredTextSchema("Review")
    .min(10, "Write at least a sentence")
    .max(1500),
  /** How the name shows publicly; defaults to the client name on file. */
  displayName: optionalText(60),
});

export type ReviewSubmitInput = z.infer<typeof reviewSubmitSchema>;

export const reviewReplySchema = z.object({
  reply: optionalText(1000),
});

export const reviewModerationSchema = z.object({
  status: z.enum(["published", "hidden"]),
  reason: optionalText(300),
});

export const reviewTokenParamSchema = z.object({
  token: z.string().regex(/^[a-z0-9]{24}$/),
});
