import assert from "node:assert/strict";
import test from "node:test";
import { calendarMonth, personalEventInput } from "../src/lib/personal-calendar.ts";

test("personal event validation requires a title and an ordered valid UTC range", () => {
  const valid = { title: "  Appointment  ", startTime: "2026-12-17T09:00", endTime: "2026-12-17T10:00" };
  assert.deepEqual(personalEventInput.parse(valid), {
    title: "Appointment", startTime: "2026-12-17T09:00:00.000Z", endTime: "2026-12-17T10:00:00.000Z",
  });
  assert.equal(personalEventInput.safeParse({ ...valid, title: " " }).success, false);
  assert.equal(personalEventInput.safeParse({ ...valid, endTime: valid.startTime }).success, false);
  assert.equal(personalEventInput.safeParse({ ...valid, startTime: "2026-02-31T09:00" }).success, false);
});

test("calendar month falls back safely for invalid or out-of-range values", () => {
  const now = new Date("2026-12-17T00:00:00Z");
  assert.deepEqual(calendarMonth("2024-02", now), { year: 2024, month: 2 });
  assert.deepEqual(calendarMonth("2024-13", now), { year: 2026, month: 12 });
  assert.deepEqual(calendarMonth("0000-01", now), { year: 2026, month: 12 });
});
