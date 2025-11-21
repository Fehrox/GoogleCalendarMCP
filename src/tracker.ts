import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { EventChangeLogEntry, EventChangeOperation } from "./types.js";

export class EventChangeTracker {
  constructor(private readonly filePath: string) {}

  async load(): Promise<EventChangeLogEntry[]> {
    if (!existsSync(this.filePath)) {
      return [];
    }
    const raw = await readFile(this.filePath, "utf-8");
    try {
      const data = JSON.parse(raw);
      if (Array.isArray(data)) {
        return data as EventChangeLogEntry[];
      }
      return [];
    } catch {
      return [];
    }
  }

  async append(entry: Omit<EventChangeLogEntry, "id" | "at">): Promise<EventChangeLogEntry> {
    const now = new Date().toISOString();
    const record: EventChangeLogEntry = {
      id: randomUUID(),
      at: now,
      ...entry
    };
    const existing = await this.load();
    existing.push(record);
    await this.persist(existing);
    return record;
  }

  async persist(entries: EventChangeLogEntry[]): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true }).catch(() => {});
    await writeFile(this.filePath, JSON.stringify(entries, null, 2), "utf-8");
  }

  async query(params?: {
    operation?: EventChangeOperation;
    calendarId?: string;
    limit?: number;
  }): Promise<EventChangeLogEntry[]> {
    const entries = await this.load();
    const filtered = entries.filter((e) => {
      if (params?.operation && e.operation !== params.operation) return false;
      if (params?.calendarId && e.calendarId !== params.calendarId) return false;
      return true;
    });
    const limit = params?.limit ?? filtered.length;
    return filtered.slice(-limit);
  }
}
