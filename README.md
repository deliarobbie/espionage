# Espionage • Cloudflare edition

The host can start Locations with 3–8 players. One randomly chosen spy gets a spy card and a checklist of all 30 locations. Everyone else gets the same randomly chosen location and a different occupation. The countdown or End Round opens voting. Everyone locks one vote for another player. If the spy escapes or the lead is tied, the spy earns two points. If caught, each correct voter gets one point and the spy can earn one point by guessing the location. Scores last until the room empties. Notes and crossed-out locations stay in the current browser tab. Players who reconnect during a round recover their cards. New players can join after the round ends.

Use the Lobby chat panel on the right (below the controls in narrow windows) to message the lobby. The latest 40 messages are visible to everyone in the room, including new arrivals, until the round starts or the room empties. Messages are limited to 240 characters. Discord picture-in-picture and small previews show the same spy illustration for all players.

One Worker serves the React build, exchanges OAuth codes and routes native WebSockets to a SQLite-backed Durable Object per Activity instance. No Redis account, separate database, bot token, tunnel, GitHub repository or always-on PC is required. The Workers Free plan has daily limits. Review usage in Cloudflare if you open the game to a larger audience.

## 1. Install and try it on Windows

Install [Node.js 24 LTS](https://nodejs.org/) with npm. Extract the ZIP. Open the folder containing package.json in File Explorer, type cmd in the address bar and press Enter. Run these commands there.

```bat
npm ci
npm test
npm run dev
```

Open http://127.0.0.1:8787 in three independently opened tabs. Type or paste the address into each new tab. Duplicating a tab may copy its session ID. The first agent controls the timer. Change it, click Start Game and then End Round. Lock a vote in each tab. If the spy is caught, lock a location guess in the spy tab. Check the scoreboard and click Back to Lobby as host. Close the host tab and wait about five seconds for the next player to take control. Local testing requires no credentials. Restart npm run dev after editing the frontend.

For automated tests, close the tabs, wait about ten seconds and leave the local server running. Open a second Command Prompt in the same folder. Run `npm run test:live` for the WebSocket check. With Google Chrome installed, run `node browser.mjs` separately after the test players leave. Use Ctrl+C to stop the local server.

## 2. Configure your existing Discord app

1. Open [Discord Developer Portal](https://discord.com/developers/applications) and select Espionage.
2. Copy the Application ID from General Information. In wrangler.jsonc, replace YOUR_APPLICATION_ID with the digits, retaining the quotes. Save the file. This is the only required source edit.
3. Under OAuth2, add https://127.0.0.1 to Redirects if missing. Save changes. Locate the OAuth2 Client Secret for step 3. Keep it private and out of your files and screenshots.
4. Enable Activities under Activities → Settings. Keep the default Launch command. If you already configured the app, preserve the existing installation and tester access.

## 3. Publish to Cloudflare

Create a [Cloudflare account](https://dash.cloudflare.com/) on the Workers Free plan. If you already have an unrelated Worker called espionage, change the name field in wrangler.jsonc to a unique lowercase name before deploying. Run the following from the project folder.

```bat
npx wrangler login
npx wrangler whoami
npm run deploy
npx wrangler secret put DISCORD_CLIENT_SECRET
```

Approve the browser login and confirm the intended account. Choose a workers.dev subdomain if prompted. The first deploy creates the Worker, static assets and GameRoom binding with the v1 migration. Save the printed workers.dev URL. The final command prompts for the OAuth2 Client Secret. Paste only its value and press Enter. It updates the live Worker. No further deploy is needed for the secret.

Open the deployed URL in a browser. The message asking you to open Espionage in Discord is expected. On /api/config, ready should be true and local false. This checks configuration presence only. Successful authentication must be tested in Discord.

## 4. Point Discord at the Worker

In Activities → URL Mappings replace the old root mapping. Use prefix `/` and target `espionage.YOUR-SUBDOMAIN.workers.dev` using the actual deployment hostname. Omit https://, paths and the trailing slash. Save, disable any development URL override and fully close the previous Activity. The same mapping handles the UI, API, avatars and WebSockets.

Launch Espionage from the App Launcher in your Discord test server. Have two other authorized users join that same running Activity. Verify Connected, three names, the host crown and private assignments. If the app is in development, confirm each participant has access to test it.

## Updates and troubleshooting

- Run `npm run deploy` again for changes. Keep the Worker name and migration history. The secret stays in Cloudflare. Use the secret command again if it changes.
- For a blank screen, check the root mapping, disable URL override and relaunch. Confirm the public Worker URL loads outside Discord without a Cloudflare sign-in.
- For token errors, verify that the ID and OAuth2 secret belong to the same app. If you edited the ID, redeploy. The bot token will not work.
- For reconnect errors, check POST /api/join and the WebSocket upgrade at /api/live (HTTP 101). Run `npx wrangler tail` while testing. Keep log URLs, tickets and credentials private.
- Mock accounts are available only on the local development server. Discord identity is verified server-side. The client supplies the Activity instance ID with a channel fallback. The server does not independently verify channel membership. Use this version with trusted testers.
- Room state is saved between hibernations. Multiple sessions of one identity share a seat. A brief disconnect has a five-second grace period after the server detects it. Empty rooms reset. This migration starts fresh and does not import old Redis sessions.

[Discord Activity setup](https://docs.discord.com/developers/activities/building-an-activity) · [Cloudflare secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [Durable Objects free limits](https://developers.cloudflare.com/durable-objects/platform/pricing/)
