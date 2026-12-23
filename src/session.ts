import { DiscordSDK, Events, Common } from "@discord/embedded-app-sdk";
const params = new URLSearchParams(location.search);
export const mock =
  window.self === window.top &&
  !params.has("frame_id") &&
  !params.has("instance_id") &&
  !location.hostname.endsWith(".discordsays.com");
export async function session(onNames: (names: Map<string, string>) => void) {
  const config = await (
    await fetch("/api/config")
  ).json<{ local: boolean; ready: boolean; client_id: string }>();
  if (mock && !config.local)
    throw Error(
      config.ready
        ? "Open Espionage from the Discord Activity launcher."
        : "Set the Discord application ID and Worker secret first.",
    );
  if (mock) {
    const id = sessionStorage.getItem("agent") || crypto.randomUUID();
    sessionStorage.setItem("agent", id);
    return { mock, id };
  }
  const client_id = config.client_id;
  if (!config.ready) throw Error("Check Discord ID and secret in Cloudflare.");
  const sdk = new DiscordSDK(client_id);
  await Promise.race([
    sdk.ready(),
    new Promise((_, reject) =>
      setTimeout(
        () =>
          reject(Error("Discord did not respond. Check the Activity mapping.")),
        15000,
      ),
    ),
  ]);
  void sdk
    .subscribe(Events.ACTIVITY_LAYOUT_MODE_UPDATE, ({ layout_mode }) => {
      document.body.classList.toggle(
        "pip",
        layout_mode === Common.LayoutModeTypeObject.PIP,
      );
    })
    .catch(() => {
      /* Small viewports also use the CSS preview. */
    });
  const { code } = await sdk.commands.authorize({
    client_id,
    response_type: "code",
    state: crypto.randomUUID(),
    prompt: "none",
    scope: ["identify"],
  });
  const response = await fetch("/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
  });
  if (!response.ok)
    throw Error("Token exchange failed. Check server credentials and proxy.");
  const { access_token } = await response.json<{ access_token: string }>();
  const auth = await sdk.commands.authenticate({ access_token });
  if (!auth?.user) throw Error("Sign-in cancelled");
  const updateNames = ({
    participants,
  }: {
    participants: { id: string; nickname?: string }[];
  }) => {
    const names = new Map<string, string>();
    for (const p of participants) if (p.nickname) names.set(p.id, p.nickname);
    onNames(names);
  };
  // Nicknames are optional display data. Authentication still comes from the Worker.
  void sdk.commands
    .getInstanceConnectedParticipants()
    .then(updateNames)
    .catch(() => {});
  void sdk
    .subscribe(Events.ACTIVITY_INSTANCE_PARTICIPANTS_UPDATE, updateNames)
    .catch(() => {});
  return {
    mock: false,
    token: access_token,
    room: sdk.instanceId || sdk.channelId,
  };
}
