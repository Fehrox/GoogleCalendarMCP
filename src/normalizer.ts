import { calendar_v3 } from "googleapis";
import { NormalizedCalendar, NormalizedEvent } from "./types.js";

function mapDateTime(
  dateTime?: string | null,
  date?: string | null,
  timeZone?: string | null
) {
  if (dateTime) {
    return { dateTime, timeZone: timeZone ?? undefined } as const;
  }
  if (date) {
    return { date, timeZone: timeZone ?? undefined } as const;
  }
  return { dateTime: "", timeZone: timeZone ?? undefined } as const;
}

export function normalizeEvent(
  event: calendar_v3.Schema$Event,
  calendarId: string,
  calendarSummary?: string
): NormalizedEvent {
  const start = mapDateTime(event.start?.dateTime, event.start?.date, event.start?.timeZone);
  const end = mapDateTime(event.end?.dateTime, event.end?.date, event.end?.timeZone);
  const isAllDay = Boolean(event.start?.date && !event.start?.dateTime);

  return {
    id: event.id ?? "",
    etag: event.etag ?? undefined,
    status: event.status ?? undefined,
    updated: event.updated ?? undefined,
    htmlLink: event.htmlLink ?? undefined,
    calendarId,
    calendarSummary,
    title: event.summary ?? undefined,
    description: event.description ?? undefined,
    location: event.location ?? undefined,
    start,
    end,
    isAllDay,
    recurringEventId: event.recurringEventId ?? undefined,
    recurrence: event.recurrence ?? undefined,
    hangoutLink: event.hangoutLink ?? event.conferenceData?.entryPoints?.[0]?.uri ?? undefined,
    attendees: event.attendees?.map((a) => ({
      email: a.email ?? undefined,
      displayName: a.displayName ?? undefined,
      responseStatus: a.responseStatus ?? undefined,
      self: a.self ?? undefined
    })),
    creator: event.creator
      ? { email: event.creator.email ?? undefined, displayName: event.creator.displayName ?? undefined }
      : undefined,
    organizer: event.organizer
      ? { email: event.organizer.email ?? undefined, displayName: event.organizer.displayName ?? undefined }
      : undefined
  };
}

export function normalizeCalendar(cal: calendar_v3.Schema$CalendarListEntry): NormalizedCalendar {
  return {
    id: cal.id ?? "",
    summary: cal.summary ?? undefined,
    timeZone: cal.timeZone ?? undefined,
    accessRole: cal.accessRole ?? undefined,
    primary: cal.primary ?? undefined
  };
}
