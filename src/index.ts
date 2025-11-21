import "dotenv/config";
import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import path from "node:path";
import { loadConfig } from "./config.js";
import { createCalendarClient } from "./googleClient.js";
import { CalendarService } from "./calendarService.js";
import { EventChangeTracker } from "./tracker.js";
import { EventChangeOperation } from "./types.js";

const server = new McpServer({
  name: "based-gcmcp",
  version: "0.1.0"
});

function asToolResponse(output: unknown) {
  const structured =
    typeof output === "object" && output !== null ? (output as Record<string, unknown>) : { value: output };
  return {
    content: [{ type: "text" as const, text: JSON.stringify(output, null, 2) }],
    structuredContent: structured
  };
}

async function main() {
  const config = loadConfig();
  const tracker = new EventChangeTracker(path.resolve("data/event-log.json"));
  const calendarClient = createCalendarClient(config);
  const service = new CalendarService(calendarClient, config, tracker);

  server.registerResource(
    "calendar-list",
    "calendar://list",
    {
      title: "Calendar List",
      description: "Available calendars",
      mimeType: "application/json"
    },
    async (uri) => {
      const calendars = await service.listCalendars();
      return {
        contents: [
          {
            uri: uri.href,
            text: JSON.stringify(calendars, null, 2)
          }
        ]
      };
    }
  );

  server.registerResource(
    "calendar",
    new ResourceTemplate("calendar://{calendarId}", { list: undefined }),
    {
      title: "Calendar by ID",
      description: "Metadata for a specific calendar",
      mimeType: "application/json"
    },
    async (uri, { calendarId }) => {
      const calendars = await service.listCalendars();
      const match = calendars.find((c) => c.id === calendarId);
      if (!match) {
        throw new Error(`Calendar not found: ${calendarId}`);
      }
      return {
        contents: [
          {
            uri: uri.href,
            text: JSON.stringify(match, null, 2)
          }
        ]
      };
    }
  );

  server.registerTool(
    "health-status",
    {
      title: "Health",
      description: "Check authentication and calendar reachability",
      inputSchema: z.object({})
    },
    async () => {
      const health = await service.health();
      return asToolResponse(health);
    }
  );

  server.registerTool(
    "events-list",
    {
      title: "List Events",
      description: "List events within a time window, optionally filtering by calendar or query",
      inputSchema: z.object({
        timeMin: z.string(),
        timeMax: z.string(),
        maxResults: z.number().optional(),
        calendarIds: z.array(z.string()).optional(),
        query: z.string().optional(),
        pageToken: z.string().optional(),
        timeZone: z.string().optional()
      })
    },
    async (input) => {
      const result = await service.listEvents({
        timeMin: input.timeMin,
        timeMax: input.timeMax,
        maxResults: input.maxResults,
        calendarIds: input.calendarIds,
        query: input.query,
        pageToken: input.pageToken,
        timeZone: input.timeZone
      });
      return asToolResponse(result);
    }
  );

  server.registerTool(
    "events-next",
    {
      title: "Upcoming Events",
      description: "List upcoming events for the next N days",
      inputSchema: z.object({
        days: z.number().optional(),
        calendarIds: z.array(z.string()).optional()
      })
    },
    async (input) => {
      const result = await service.nextEvents({
        days: input.days,
        calendarIds: input.calendarIds
      });
      return asToolResponse(result);
    }
  );

  const timeRangeSchema = z
    .object({
      dateTime: z.string().optional(),
      date: z.string().optional(),
      timeZone: z.string().optional()
    })
    .refine((value) => Boolean(value.dateTime || value.date), {
      message: "Either dateTime or date is required"
  });

  server.registerTool(
    "events-create",
    {
      title: "Create Event",
      description: "Create a calendar event (dryRun defaults to true)",
      inputSchema: z.object({
        calendarId: z.string().optional(),
        summary: z.string(),
        description: z.string().optional(),
        location: z.string().optional(),
        start: timeRangeSchema,
        end: timeRangeSchema,
        attendees: z.array(z.object({ email: z.string(), displayName: z.string().optional() })).optional(),
        recurrence: z.array(z.string()).optional(),
        hangoutLink: z.string().optional(),
        dryRun: z.boolean().optional()
      })
    },
    async (input) => {
      const result = await service.createEvent(input);
      return asToolResponse(result);
    }
  );

  server.registerTool(
    "events-update",
    {
      title: "Update Event",
      description: "Update a calendar event (dryRun defaults to true, uses etag if provided for concurrency)",
      inputSchema: z.object({
        calendarId: z.string().optional(),
        eventId: z.string(),
        etag: z.string().optional(),
        summary: z.string(),
        description: z.string().optional(),
        location: z.string().optional(),
        start: timeRangeSchema,
        end: timeRangeSchema,
        attendees: z.array(z.object({ email: z.string(), displayName: z.string().optional() })).optional(),
        recurrence: z.array(z.string()).optional(),
        hangoutLink: z.string().optional(),
        dryRun: z.boolean().optional()
      })
    },
    async (input) => {
      const result = await service.updateEvent(input);
      return asToolResponse(result);
    }
  );

  server.registerTool(
    "events-delete",
    {
      title: "Delete Event",
      description: "Delete a calendar event (dryRun defaults to true, uses etag if provided for concurrency)",
      inputSchema: z.object({
        calendarId: z.string().optional(),
        eventId: z.string(),
        etag: z.string().optional(),
        dryRun: z.boolean().optional()
      })
    },
    async (input) => {
      const result = await service.deleteEvent(input);
      return asToolResponse(result);
    }
  );

  server.registerTool(
    "events-changes",
    {
      title: "Event Change Log",
      description: "Query tracked changes (create/update/delete) performed by this server",
      inputSchema: z.object({
        operation: z.enum(["create", "update", "delete"]).optional(),
        calendarId: z.string().optional(),
        limit: z.number().optional()
      })
    },
    async (input) => {
      const entries = await service.changes({
        operation: input.operation as EventChangeOperation | undefined,
        calendarId: input.calendarId,
        limit: input.limit
      });
      return asToolResponse({ entries });
    }
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Keep process alive to serve stdio requests.
  process.stdin.resume();
  setInterval(() => {}, 1 << 30);
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
