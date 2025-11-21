import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { rm } from "node:fs/promises";
import { EventChangeTracker } from "../src/tracker.js";

const tmpLog = path.resolve("tmp", "tracker-test.json");

test("tracker appends and queries entries", async () => {
  await rm(tmpLog, { force: true });
  const tracker = new EventChangeTracker(tmpLog);

  await tracker.append({
    operation: "create",
    calendarId: "primary",
    eventId: "evt1",
    summary: "Test"
  });

  const entries = await tracker.query();
  assert.equal(entries.length, 1);
  assert.equal(entries[0]?.eventId, "evt1");

  const filtered = await tracker.query({ operation: "delete" });
  assert.equal(filtered.length, 0);
});
