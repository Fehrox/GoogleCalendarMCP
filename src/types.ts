export type NormalizedDateTime =
  | { dateTime: string; timeZone?: string }
  | { date: string; timeZone?: string };

export interface NormalizedAttendee {
  email?: string;
  displayName?: string;
  responseStatus?: string;
  self?: boolean;
}

export interface NormalizedPerson {
  email?: string;
  displayName?: string;
}

export interface NormalizedEvent {
  id: string;
  etag?: string;
  status?: string;
  updated?: string;
  htmlLink?: string;
  calendarId: string;
  calendarSummary?: string;
  title?: string;
  description?: string;
  location?: string;
  start: NormalizedDateTime;
  end: NormalizedDateTime;
  isAllDay: boolean;
  recurringEventId?: string;
  recurrence?: string[];
  hangoutLink?: string;
  attendees?: NormalizedAttendee[];
  creator?: NormalizedPerson;
  organizer?: NormalizedPerson;
}

export interface NormalizedCalendar {
  id: string;
  summary?: string;
  timeZone?: string;
  accessRole?: string;
  primary?: boolean;
}

export type EventChangeOperation = "create" | "update" | "delete";

export interface EventChangeLogEntry {
  id: string; // unique log entry id
  operation: EventChangeOperation;
  calendarId: string;
  eventId: string;
  etag?: string;
  summary?: string;
  at: string; // ISO timestamp
}
