import { z } from "zod";

const ConfigSchema = z.object({
  googleClientId: z.string().min(1),
  googleClientSecret: z.string().min(1),
  googleRefreshToken: z.string().min(1),
  calendarIds: z.array(z.string()).optional(),
  defaultTimezone: z.string().default("Australia/Brisbane"),
  eventsNextDays: z.number().int().positive().default(14),
  maxResultsDefault: z.number().int().positive().default(50)
});

export type AppConfig = z.infer<typeof ConfigSchema>;

export function loadConfig(env = process.env): AppConfig {
  const calendarIds = env.GOOGLE_CALENDAR_IDS
    ? env.GOOGLE_CALENDAR_IDS.split(",").map((s) => s.trim()).filter(Boolean)
    : undefined;

  const parsed = ConfigSchema.safeParse({
    googleClientId: env.GOOGLE_CLIENT_ID,
    googleClientSecret: env.GOOGLE_CLIENT_SECRET,
    googleRefreshToken: env.GOOGLE_REFRESH_TOKEN,
    calendarIds,
    defaultTimezone: env.DEFAULT_TIMEZONE ?? undefined,
    eventsNextDays: env.EVENTS_NEXT_DAYS ? Number(env.EVENTS_NEXT_DAYS) : undefined,
    maxResultsDefault: env.MAX_RESULTS_DEFAULT ? Number(env.MAX_RESULTS_DEFAULT) : undefined
  });

  if (!parsed.success) {
    const message = parsed.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join("; ");
    throw new Error(`Invalid configuration: ${message}`);
  }

  return parsed.data;
}
