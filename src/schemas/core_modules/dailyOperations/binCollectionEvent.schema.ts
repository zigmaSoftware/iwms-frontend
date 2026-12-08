import { z } from "zod";

import {
  latitudeField,
  longitudeField,
  requiredString,
} from "@/schemas/shared/fields";

// GPS is optional: blank is allowed, but a value that is entered must be a
// valid coordinate.
const optionalCoordinate = (
  field: typeof latitudeField | typeof longitudeField,
  label: "Latitude" | "Longitude",
) =>
  z
    .string()
    .trim()
    // The API persists coordinates as DecimalField(..., decimal_places=6).
    // Validate that representation here so a value that appears valid in the
    // browser cannot fail only after the save request.
    .refine(
      (value) => value === "" || /^[-+]?(?:\d+|\d*\.\d{1,6})$/.test(value),
      `${label} must be a number with up to 6 decimal places`,
    )
    .transform((value, ctx) => {
      if (value === "") return value;
      const result = field.safeParse(value);
      if (!result.success) {
        result.error.issues.forEach((issue) =>
          ctx.addIssue({ code: "custom", message: issue.message }),
        );
        return z.NEVER;
      }
      return result.data;
    });

/**
 * BinCollectionEventForm's submit handler guarded these fields before save:
 *  - trip_assignment_id / bin_id: always required (the top-level `if` check).
 *  - collected_weight_kg: optional — secondary bins are usually weighed
 *    later at a weighbridge (Weighbridge Weighment Entry fills it in).
 * GPS coordinates are optional; when entered they must be valid.
 */
export const binCollectionEventSchema = z.object({
  trip_assignment_id: requiredString("Trip Assignment"),
  bin_id: requiredString("Bin"),
  status: z.string(),
  collected_weight_kg: z.string(),
  driver_latitude: optionalCoordinate(latitudeField, "Latitude"),
  driver_longitude: optionalCoordinate(longitudeField, "Longitude"),
});

export type BinCollectionEventFormValues = z.infer<typeof binCollectionEventSchema>;
