import "dotenv/config";
import { google } from "googleapis";
import readline from "node:readline";
import { writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

async function main() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    console.error("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required to bootstrap a refresh token.");
    process.exit(1);
  }

  // Use a loopback redirect URI but capture the code manually to avoid needing a local listener (sandbox-safe).
  const redirectUri = "http://localhost:53682/oauth2callback";
  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  const scopes = ["https://www.googleapis.com/auth/calendar"];
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: "offline",
    scope: scopes,
    prompt: "consent",
    redirect_uri: redirectUri
  });

  console.log("Visit this URL to authorize:");
  console.log(authUrl);
  console.log(
    "After approving, your browser will try to open the redirect and may show a connection error. " +
      "Copy the 'code' query parameter from the address bar and paste it below."
  );

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const code: string = await new Promise((resolve) => rl.question("Enter the authorization code: ", resolve));
  rl.close();

  const { tokens } = await oauth2Client.getToken(code);
  if (!tokens.refresh_token) {
    console.error("Did not receive a refresh token. Ensure consent included offline access.");
    process.exit(1);
  }

  const envPath = ".env";
  const lines = [
    `GOOGLE_CLIENT_ID=${clientId}`,
    `GOOGLE_CLIENT_SECRET=${clientSecret}`,
    `GOOGLE_REFRESH_TOKEN=${tokens.refresh_token}`
  ];
  if (existsSync(envPath)) {
    console.warn(".env exists; not overwriting. Here is the refresh token to add manually:");
    console.warn(`GOOGLE_REFRESH_TOKEN=${tokens.refresh_token}`);
  } else {
    await writeFile(envPath, lines.join("\n") + "\n", { mode: 0o600 });
    console.log(`Wrote refresh token to ${envPath} (mode 600).`);
  }
}

main().catch((err) => {
  console.error("Failed to bootstrap token:", err);
  process.exit(1);
});
