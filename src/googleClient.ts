import { google, calendar_v3 } from "googleapis";
import { AppConfig } from "./config.js";

export function createCalendarClient(config: AppConfig): calendar_v3.Calendar {
  const oauth2Client = new google.auth.OAuth2(
    config.googleClientId,
    config.googleClientSecret
  );

  oauth2Client.setCredentials({
    refresh_token: config.googleRefreshToken
  });

  return google.calendar({
    version: "v3",
    auth: oauth2Client
  });
}
