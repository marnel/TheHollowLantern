# The Hollow Lantern

An original dark fantasy adventure about a wanderer who hears their dead sister calling from a town that is forgetting its own names. Chapter One, *The Town That Forgot*, plays through to three possible endings.

## Play

Run `node serve.mjs` from this folder with Node.js 20 or later and open [the local game](http://127.0.0.1:4173/). No packages or build step are required.

To play on a phone on the same Wi-Fi network, run `node serve.mjs --host 0.0.0.0` and open the computer's LAN address on port 4173. For player-only static hosting, publish `index.html`, `styles.css`, `assets/`, and the public modules in `game/` (`app.mjs`, `draft.mjs`, `engine.mjs`, and `story.mjs`).

## Deploy to Vercel

Import the GitHub repository into Vercel with the project root at the repository root. The checked-in `vercel.json` builds the public game and routes Game Master sign-in, the editor, and playtests to the Node.js function in `api/game-master.mjs`.

1. Add `HOLLOW_LANTERN_GM_PASSWORD` under the project's **Settings → Environment Variables**, scoped to **Production**.
2. Connect an [Upstash Redis database](https://vercel.com/docs/redis) to the Vercel project for **Production**. The function reads the REST URL and write token supplied by the integration. It supports the Upstash `UPSTASH_REDIS_REST_*` pair and Vercel's `KV_REST_API_*` pair, including the `THE_HOLLOW_LANTERN_` prefix used by this project's connection.
3. Redeploy and open **Settings → Game Master** on the production site. Players can use the game before editor credentials are set up.

Redis holds editor sessions and sign-in attempt counts across function instances. Drafts and player saves are still browser-local. Use **Export draft** on the old site address and **Import draft** on the new one to move a draft.

Tap or click a choice, or use its numbered keyboard shortcut. The journal tracks what you discover. The inventory holds supplies, and Settings includes a larger reading size and a restart control. Progress is saved in the current browser on the current site address. Each browser or device starts with its own save.

## Architecture

| File | Responsibility |
| --- | --- |
| `game/story.mjs` | Scene titles, prose, choices, clue requirements, endings, and items. |
| `game/engine.mjs` | State transitions for choices, journal entries, combat, purchases, and dice. It has no browser dependencies and accepts an injectable random number source for repeatable dice checks. |
| `game/app.mjs` | Renders story scenes and encounters, handles keyboard and pointer input, and saves versioned state using browser storage. |
| `styles.css` | Responsive reading layout, character panels, encounter controls, and typography. |
| `serve.mjs` | Optional local development server for desktop or phone play. |

Each choice can lead to a scene, trigger a named effect, or require a discovery. A normal encounter follows the same pattern as story choices. The renderer presents the controls and sends events to the engine, and the engine returns the updated state. The chapter uses this pattern to make a clue give the reader a way around the fight and a separate discovery unlock an ending.

## Write with Game Master

Set the `HOLLOW_LANTERN_GM_PASSWORD` environment variable before starting the server. In PowerShell, this prompts for a password without displaying it or putting the value in command history.

```powershell
$gmPassword = Read-Host 'Game Master password' -AsSecureString
$env:HOLLOW_LANTERN_GM_PASSWORD = [System.Net.NetworkCredential]::new('', $gmPassword).Password
try {
    node serve.mjs
} finally {
    Remove-Item Env:HOLLOW_LANTERN_GM_PASSWORD
    $gmPassword.Dispose()
}
```

Open **Settings → Game Master** and enter your password each time you enter from Settings. Refreshing the editor and returning from a playtest reuse the current sign-in. Sessions last eight hours or until sign-out. Restarting the local server also ends local sessions. Use the loopback address when entering the password on the same computer. Vercel uses HTTPS and secure cookies for editor sign-in.

Choose an existing scene or click **Add scene**. Write the prose, then add choices and select their destinations. Use **Story clues** to create discoveries with journal entries, then set which choices grant or require them. Scenes can also act as shops, dice tables, or chapter endings. The built-in bellwarden fight uses its original combat controls and outcomes.

**Story check** flags missing fields, broken links, and scenes with no link path from the opening. **Playtest scene** starts with fresh stats at the selected scene. Choose any clues you want the test character to start with. Playtest progress lasts until you reload or leave the preview and is separate from your player save.

The workshop autosaves one draft per browser and site address. Select **Publish story** to validate the draft and make it live. On Vercel the published story stays in Redis across deployments. The local server keeps publications until it restarts. Players see the latest publication when they open or reload the game. A player whose saved scene was removed resumes at the opening with their supplies and discoveries.

Use **Load live story** to start from the currently published version. The server rejects a publish if someone else published after the draft was started. Export your edits before loading the newer story if you need to keep both. **Export draft** and **Import draft** work as portable backups. **Export game story** is still available for updating the bundled chapter used by static installs.

`game/draft.mjs` handles draft validation and export, while `game/gm.mjs` handles the editor. The playtest runs through the same browser renderer and rules as the game. To add a new type of encounter, define its rules in the engine and render its controls in the browser module.

## Illustration

The built-in ImageGen tool created the chapter illustration in `assets/vesper-hollow.jpg`.

> Create a wide cinematic dark-fantasy storybook illustration for The Hollow Lantern. A medieval stone bridge over a still river leads toward a walled town with narrow slate-roof houses, cypress silhouettes, one high crooked bell tower, and warm amber windows. Twilight moonlight, purple-indigo fog in the mountains, small orange lanterns along the bridge and gold reflections in water. Rich atmospheric oil-painted realism, brooding violet shadows, lush detail, restrained amber highlights. Main tower slightly right of center. Panoramic composition designed for a shallow browser game hero crop, with the most interesting detail along the middle horizontal band. No lettering, no typography, no borders, no UI.
