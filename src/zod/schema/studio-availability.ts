import z from "zod";
import { dateKeySchema, optionalText } from "@/zod/schema/studio";

/** Show booked dates (never details) on the public profile. */
export const availabilitySettingsSchema = z.object({
  public: z.boolean(),
});

/** A day the studio isn't taking shoots (holiday, already booked elsewhere). */
export const availabilityBlockSchema = z.object({
  date: dateKeySchema,
  note: optionalText(80),
});

export const availabilityDateParamSchema = z.object({ date: dateKeySchema });

export type AvailabilityBlockInput = z.infer<typeof availabilityBlockSchema>;
