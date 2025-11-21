# PRD: Google Calendar MCP Server (Based.GCMCP)

## Goal
Provide an MCP server that can read (and later write) Google Calendar events so the assistant can review and manage schedule items via structured tools. Start read-only for safety; add writes after validation.

## Scope (Phase 1: Read-Only)
- Expose upcoming events and list by time window/query with sane defaults:
  - `events:next`: next 14 days by default (configurable), max 50 events unless overridden, sorted by start time ascending.
  - `events:list`: requires `timeMin`/`timeMax`; also defaults to sorting by start time, excludes cancelled events.
- Return normalized event metadata: title, start/end (with timezone), location, description/notes, attendees, hangout/meet link, calendar name, event id/etag/updated_at.
- Support multiple calendars; default to primary; allow filtering to specific calendars. Provide calendar discovery (list) so the agent can choose.
- Handle time zones explicitly (default `Australia/Brisbane`), including all-day events.
- Respect pagination/limits; avoid spamming API (basic rate limiting).
- Provide health check/status endpoint/tool.

## Out of Scope (Phase 1)
- Creating/updating/deleting events.
- Attendee management.

## Phase 2 (Write Capabilities)
- Create event (title, start/end, tz, location, description, attendees, reminders).
- Update event (patch with etag check to avoid overwrites).
- Delete/cancel event.
- Dry-run flag for all mutating operations.

## Authentication
- Prefer Google OAuth with stored refresh token locally (no secrets in repo). Alternatively, service account if primary calendar is shared to it.
- Credentials loaded from `.env` (e.g., `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_CALENDAR_IDS?`).

## Interfaces (MCP)
### Resources
- `calendar:list`: resource listing calendars with id, summary, timeZone, accessRole; populated either from Google API or `GOOGLE_CALENDAR_IDS` override.
- `calendar:primary` and `calendar:{id}` listing metadata (for direct addressing).

### Tools (Phase 1)
- `health:status`: returns auth status, quota/rate-limit status, and reachable calendars list (ids and summaries).
- `events:list`:
  - params: `timeMin` (ISO), `timeMax` (ISO), `maxResults?` (default 50), `calendarIds?` (default primary or env list), `query?`, `pageToken?`.
  - behavior: sorted by start time asc, cancelled events excluded, paginated (pass-through `nextPageToken`).
  - recurrence: expanded into instances within the window; cap total returned per call to `maxResults`.
- `events:next`:
  - params: `days?` (default 14), `calendarIds?`.
  - behavior: uses `now` as `timeMin` and `now + days` as `timeMax`; otherwise same as `events:list`.

### Tools (Phase 2)
- `events:create`, `events:update`, `events:delete` with `dryRun` flag (default true) and etag preconditions.

## Non-Functional
- Logging: minimal, redact secrets; structured logs with request window, calendar ids, and result count only.
- Config: environment-driven; sensible defaults; startup validation for required env vars.
- Tests: unit for time handling and normalization; integration optional once creds available.
- Error handling: clear errors for auth failures, missing calendars, invalid params; map Google errors to readable messages.
- Rate limiting/retries: client-side cap (e.g., 5 req/sec burst 10) and exponential backoff on 429/5xx; per-request timeout (e.g., 10s).

## Acceptance (Phase 1)
- Start server with valid creds and list upcoming events from primary calendar.
- Query for keyword returns matching events (case-insensitive).
- Handles all-day vs timed events correctly with accurate timezone in outputs.
- Multi-calendar filter works and invalid calendar ids return a clear error.
- Health tool reports auth status and calendar reachability; expired token yields helpful failure.

## Schemas
- Event (normalized):
  - `id`, `etag`, `status`, `updated`, `htmlLink`, `calendarId`, `calendarSummary`
  - `title`, `description`, `location`
  - `start`: `{ dateTime | date, timeZone }` (all-day uses `date`); `end`: same shape
  - `isAllDay` (bool), `recurringEventId?`, `recurrence?`, `hangoutLink?`
  - `attendees`: list of `{ email, displayName?, responseStatus?, self? }`
  - `creator`: `{ email?, displayName? }`, `organizer`: `{ email?, displayName? }`
- Calendar:
  - `id`, `summary`, `timeZone`, `accessRole`, `primary` (bool)

## Auth & Setup
- Use Google OAuth installed-app flow to obtain refresh token (manual once, stored locally).
- Required env:
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`
  - Optional: `GOOGLE_CALENDAR_IDS` (comma-separated, fallback to primary), `DEFAULT_TIMEZONE` (default `Australia/Brisbane`), `EVENTS_NEXT_DAYS` (default 14), `MAX_RESULTS_DEFAULT` (default 50)
- Token bootstrap (manual):
  1) Run a helper script to print the consent URL (offline access, calendar.readonly scope)
  2) User completes consent and pastes code
  3) Script exchanges code for refresh token and writes to `.env` (mode 600)
- Service account alternative only if calendars are shared to it.

## Operational
- Timezone precedence: request param > calendar timeZone > `DEFAULT_TIMEZONE`.
- Pagination: surface `nextPageToken` from Google; allow caller to pass `pageToken`.
- Exclude cancelled events by default; declined attendees still included in attendees list with status.
- Observability: structured error objects with type (`auth`, `invalid_param`, `not_found`, `rate_limit`, `upstream`).
- Retries/backoff: exponential (e.g., 1s, 2s, 4s, jitter) on 429/5xx up to 3 attempts; surface last error if exhausted.
- Request timeout: 10s per API call; surface timeout errors clearly.
