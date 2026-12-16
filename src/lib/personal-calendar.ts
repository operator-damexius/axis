import { z } from "zod";

const utcDateTime = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .transform((value) => `${value}:00.000Z`)
  .pipe(z.iso.datetime());

export const personalEventInput = z.object({
  title: z.string().trim().min(1).max(160),
  startTime: utcDateTime,
  endTime: utcDateTime,
}).refine((value) => new Date(value.endTime) > new Date(value.startTime), {
  message: "The end must be after the start.",
  path: ["endTime"],
});

export function calendarMonth(value: string | undefined, now = new Date()) {
  if (value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    const [year, month] = value.split("-").map(Number);
    if (year >= 1900 && year <= 2100) return { year, month };
  }
  return { year: now.getUTCFullYear(), month: now.getUTCMonth() + 1 };
}
