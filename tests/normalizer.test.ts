import assert from "node:assert/strict";
import test from "node:test";
import { normalizeEvent } from "../src/normalizer.js";

test("normalizeEvent handles timed events", () => {
  const event = normalizeEvent(
    {
      id: "123",
      summary: "Meeting",
      start: { dateTime: "2025-11-20T10:00:00+10:00" },
      end: { dateTime: "2025-11-20T11:00:00+10:00" }
    },
    "primary",
    "Primary"
  );

  assert.equal(event.id, "123");
  assert.equal(event.isAllDay, false);
  if ("dateTime" in event.start) {
    assert.equal(event.start.dateTime, "2025-11-20T10:00:00+10:00");
  } else {
    assert.fail("start should have dateTime");
  }
  assert.equal(event.calendarSummary, "Primary");
});

test("normalizeEvent handles all-day events", () => {
  const event = normalizeEvent(
    {
      id: "allday",
      summary: "Holiday",
      start: { date: "2025-12-25" },
      end: { date: "2025-12-26" }
    },
    "primary"
  );

  assert.equal(event.isAllDay, true);
  // All-day uses date, not dateTime
  // @ts-expect-error date available
  assert.equal(event.start.date, "2025-12-25");
});
