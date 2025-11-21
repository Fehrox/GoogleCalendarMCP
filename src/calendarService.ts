import { calendar_v3 } from "googleapis";
import pLimit from "p-limit";
import pRetry from "p-retry";
import { AppConfig } from "./config.js";
import { normalizeCalendar, normalizeEvent } from "./normalizer.js";
import { EventChangeTracker } from "./tracker.js";
import {
  EventChangeLogEntry,
  EventChangeOperation,
  NormalizedCalendar,
  NormalizedEvent
} from "./types.js";

type ListParams = {
  timeMin: string;
  timeMax: string;
  query?: string;
  calendarIds?: string[];
  maxResults?: number;
  pageToken?: string;
  timeZone?: string;
};

type CreateEventInput = {
  calendarId?: string;
  summary: string;
  description?: string;
  location?: string;
  start: { dateTime?: string; date?: string; timeZone?: string };
  end: { dateTime?: string; date?: string; timeZone?: string };
  attendees?: { email: string; displayName?: string }[];
  recurrence?: string[];
  hangoutLink?: string;
  dryRun?: boolean;
};

type UpdateEventInput = CreateEventInput & {
  eventId: string;
  etag?: string;
};

function normalizeTimeRange(
  range: { dateTime?: string; date?: string; timeZone?: string },
  fallbackTz: string
) {
  if (range.dateTime) {
    return { ...range, timeZone: range.timeZone ?? fallbackTz };
  }
  return range;
}

export class CalendarService {
  private limit = pLimit(5);

  constructor(
    private readonly calendar: calendar_v3.Calendar,
    private readonly config: AppConfig,
    private readonly tracker: EventChangeTracker
  ) {}

  async listCalendars(): Promise<NormalizedCalendar[]> {
    if (this.config.calendarIds?.length) {
      const results = await Promise.all(
        this.config.calendarIds.map((id) =>
          pRetry(
            () =>
              this.calendar.calendarList
                .get({ calendarId: id })
                .then((res) => normalizeCalendar(res.data)),
            { retries: 2 }
          )
        )
      );
      return results;
    }

    const res = await pRetry(
      () => this.calendar.calendarList.list({}),
      { retries: 2 }
    );
    const calendars = res.data.items ?? [];
    return calendars.map(normalizeCalendar);
  }

  private resolveCalendarIds(requested?: string[]): string[] {
    if (requested?.length) return requested;
    if (this.config.calendarIds?.length) return this.config.calendarIds;
    return ["primary"];
  }

  async listEvents(params: ListParams): Promise<{ events: NormalizedEvent[]; nextPageToken?: string }> {
    const calendarIds = this.resolveCalendarIds(params.calendarIds);
    const maxResults = params.maxResults ?? this.config.maxResultsDefault;
    const calendars = await this.listCalendars();
    const calendarSummaryMap = new Map(calendars.map((c) => [c.id, c.summary]));

    if (calendarIds.length > 1 && params.pageToken) {
      throw new Error("Pagination with multiple calendars is not supported; omit pageToken or query one calendar.");
    }

    const results = await Promise.all(
      calendarIds.map((calendarId) =>
        this.limit(() =>
          pRetry(
            () =>
              this.calendar.events.list({
                calendarId,
                timeMin: params.timeMin,
                timeMax: params.timeMax,
                maxResults,
                q: params.query,
                pageToken: params.pageToken,
                singleEvents: true,
                orderBy: "startTime",
                timeZone: params.timeZone ?? this.config.defaultTimezone,
                showDeleted: false
              }),
            {
              retries: 3,
              factor: 2,
              minTimeout: 1000
            }
          ).then((res) => ({ calendarId, calendarSummary: calendarSummaryMap.get(calendarId), res }))
        )
      )
    );

    const events = results.flatMap(({ calendarId, calendarSummary, res }) =>
      (res.data.items ?? []).map((evt) => normalizeEvent(evt, calendarId, calendarSummary))
    );

    const nextPageToken =
      calendarIds.length === 1 ? results[0]?.res.data.nextPageToken ?? undefined : undefined;

    return { events, nextPageToken };
  }

  async nextEvents(params: { days?: number; calendarIds?: string[] }): Promise<{ events: NormalizedEvent[] }> {
    const days = params.days ?? this.config.eventsNextDays;
    const now = new Date();
    const future = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
    return this.listEvents({
      timeMin: now.toISOString(),
      timeMax: future.toISOString(),
      calendarIds: params.calendarIds
    });
  }

  async createEvent(input: CreateEventInput): Promise<{ event?: NormalizedEvent; dryRun: boolean; logEntry?: EventChangeLogEntry }> {
    const calendarId = input.calendarId ?? this.resolveCalendarIds()[0];
    const dryRun = input.dryRun ?? true;
    if (dryRun) {
      return { dryRun };
    }

    const res = await pRetry(
      () =>
        this.calendar.events.insert({
          calendarId,
          requestBody: {
            summary: input.summary,
            description: input.description,
            location: input.location,
            start: normalizeTimeRange(input.start, this.config.defaultTimezone),
            end: normalizeTimeRange(input.end, this.config.defaultTimezone),
            attendees: input.attendees,
            recurrence: input.recurrence,
            conferenceData: input.hangoutLink
              ? { createRequest: { requestId: `req-${Date.now()}` } }
              : undefined
          },
          conferenceDataVersion: input.hangoutLink ? 1 : 0
        }),
      { retries: 3, factor: 2, minTimeout: 1000 }
    );

    const normalized = normalizeEvent(res.data, calendarId, undefined);
    const logEntry = await this.tracker.append({
      operation: "create",
      calendarId,
      eventId: normalized.id,
      etag: normalized.etag,
      summary: normalized.title
    });
    return { event: normalized, dryRun: false, logEntry };
  }

  async updateEvent(input: UpdateEventInput): Promise<{ event?: NormalizedEvent; dryRun: boolean; logEntry?: EventChangeLogEntry }> {
    const calendarId = input.calendarId ?? this.resolveCalendarIds()[0];
    const dryRun = input.dryRun ?? true;
    if (dryRun) {
      return { dryRun };
    }

    const res = await pRetry(
      () =>
        this.calendar.events.update({
          calendarId,
          eventId: input.eventId,
          requestBody: {
            summary: input.summary,
            description: input.description,
            location: input.location,
            start: normalizeTimeRange(input.start, this.config.defaultTimezone),
            end: normalizeTimeRange(input.end, this.config.defaultTimezone),
            attendees: input.attendees,
            recurrence: input.recurrence
          },
          conferenceDataVersion: input.hangoutLink ? 1 : 0,
          sendUpdates: "none"
        },
        input.etag ? { headers: { "If-Match": input.etag } } : undefined),
      { retries: 3, factor: 2, minTimeout: 1000 }
    );

    const normalized = normalizeEvent(res.data, calendarId, undefined);
    const logEntry = await this.tracker.append({
      operation: "update",
      calendarId,
      eventId: normalized.id,
      etag: normalized.etag,
      summary: normalized.title
    });

    return { event: normalized, dryRun: false, logEntry };
  }

  async deleteEvent(input: {
    calendarId?: string;
    eventId: string;
    etag?: string;
    dryRun?: boolean;
  }): Promise<{ success: boolean; dryRun: boolean; logEntry?: EventChangeLogEntry }> {
    const calendarId = input.calendarId ?? this.resolveCalendarIds()[0];
    const dryRun = input.dryRun ?? true;
    if (dryRun) {
      return { success: true, dryRun };
    }

    await pRetry(
      () =>
        this.calendar.events.delete({
          calendarId,
          eventId: input.eventId,
          sendUpdates: "none"
        }, input.etag ? { headers: { "If-Match": input.etag } } : undefined),
      { retries: 3, factor: 2, minTimeout: 1000 }
    );

    const logEntry = await this.tracker.append({
      operation: "delete",
      calendarId,
      eventId: input.eventId,
      etag: input.etag,
      summary: undefined
    });
    return { success: true, dryRun: false, logEntry };
  }

  async health(): Promise<{ ok: boolean; calendars?: NormalizedCalendar[]; error?: string }> {
    try {
      const calendars = await this.listCalendars();
      return { ok: true, calendars };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : "Unknown error" };
    }
  }

  async changes(params?: {
    operation?: EventChangeOperation;
    calendarId?: string;
    limit?: number;
  }): Promise<EventChangeLogEntry[]> {
    return this.tracker.query(params);
  }
}
