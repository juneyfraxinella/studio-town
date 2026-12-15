# Studio Town

A calm mobile game that teaches architects how to use Claude. Grow a small studio on a town grid. Every building is a Claude feature. Clients bring job cards, you pick the right buildings, and you earn coins, reputation and tips you can use at work. Prompt Crush is a quick match-3 that builds image prompts and earns coins for the town.

Plain HTML, CSS and JavaScript. No login, no libraries, no build step. Progress is saved on the phone (localStorage). After the first visit it works offline.

## What is in the folder

| File | What it does |
|---|---|
| `index.html` | The page |
| `styles.css` | Look and layout |
| `app.js` | Game logic for Studio Town and Prompt Crush |
| `content.json` | **All the words**: features, stages, jobs, tips, prompt parts. This is the file you edit. |
| `sw.js` | Offline support (service worker) |
| `manifest.webmanifest` | Lets phones add the game to the home screen |
| `icons/` | App icons |

## How the game works

1. **Stages** follow a project: Brief, Concept, Design Development, Submission, Site.
2. Each stage **unlocks** 1 or 2 features. You spend coins to build them on a free plot.
3. **Clients** only appear once the buildings their job needs are built.
4. Pick 1 or 2 buildings and send the job.
   - **Spot on**: full coins, +3 reputation, job done.
   - **That works**: half coins, +1 reputation, job done.
   - **Not quite**: no coins. You get a hint, not the answer. The client comes back for a second try, which pays half coins and +1 reputation.
5. After each job you see a 2-line tip. Finishing a stage gives bonus coins and 2 bonus tips.
6. **Choose a stage**: tap the stage card at the top of the town to play any stage, in any order. Jumping ahead builds the buildings that stage needs, free. Each stage shows only its own clients. Jobs you already finished replay as practice, 10 coins and no reputation. Finishing a stage moves you to the next stage you have not finished.
7. **Studio rank**: reputation moves your studio up from Home Studio to Award-winning Firm. Your rank and a progress bar sit at the top left. Tap it to see every rank. Each new rank unlocks a decoration in Build, such as a Pocket Park. Decorations cost coins and teach nothing, so they are optional.
8. Short of coins? Play **Prompt Crush**. Each match pays coins and fills one prompt part. Fill all 6 parts for a render card with the full prompt and a tip. Tap **Copy prompt** to paste it into your image tool.

The **Notebook** keeps your tips, render cards and the feature notes, with a link to each official Anthropic page.

## Editing content.json

You can edit it on GitHub in the browser (open the file, click the pencil icon, then **Commit changes**). Keep the punctuation exact: every item is in `"double quotes"`, items are separated by commas, and there is **no comma after the last item** in a list. If the game says it cannot load content.json, paste the file into a JSON checker such as jsonlint.com to find the mistake.

### Add a new Claude feature (your weekly update)

Three steps: add the feature, add its tips, add at least one job.

**1. Add a feature** to the `features` list:

```json
{
  "id": "cowork",
  "building": "Site Office",
  "feature": "Cowork",
  "cost": 120,
  "shape": "office",
  "colour": "#b8c4b0",
  "summary": "One plain sentence on what the feature does.",
  "facts": ["Short fact 1.", "Short fact 2."],
  "source": "https://support.claude.com/...",
  "notConfirmed": ""
}
```

- `id`: short, lower case, no spaces. Jobs and tips use it.
- `shape`: the drawing used for the building. Choose one of `office`, `gable`, `survey`, `vault`, `tower`, `sawtooth`, `bridge`, `print`, `shop`. The `colour` makes each one look different.
- `notConfirmed`: leave as `""` if you checked every fact on the official page. If something could not be confirmed, write it here. The game shows it with a **Not confirmed** mark.

**2. Unlock it in a stage.** Add the `id` to a stage's `unlocks` list, for example `"unlocks": ["modelshop", "cowork"]`. Or add a whole new stage at the end of `stages` (for example "Handover"). Players who already finished the game find it under **Choose a stage**.

**3. Add tips** to the `tips` list:

```json
{ "id": "t31", "feature": "cowork", "what": "What the feature does, one line.", "use": "A real architect use case, one line." }
```

Add `"notConfirmed": true` to a tip if you could not confirm it.

**4. Add jobs** to the `jobs` list:

```json
{
  "id": "j21", "stage": "site",
  "client": "Puan Siti", "role": "Facilities manager",
  "title": "Short job title",
  "text": "What the client asks for, in their words.",
  "best": ["cowork"],
  "ok": [["hq"]],
  "coins": 45, "tip": "t31",
  "why": "One or two sentences on why the best answer fits."
}
```

- `stage`: the `id` of a stage (`brief`, `concept`, `dd`, `submission`, `site` or your new one).
- `best`: the right building or buildings (1 or 2). Order does not matter.
- `ok`: other answers that still work, each one inside its own `[ ]`. Use `[]` if there are none.
- `tip`: the tip shown after the job. If the player has seen it already, the game picks another tip for the same feature.
- `hint` (optional): one extra line shown after a miss, for example `"hint": "Think about where the files already live."`. Never name the answer. Without it, the game still says how many picks were right and how many buildings the job needs.
- Every building in `best` must be unlocked by that job's stage or earlier, or the job never appears.

### Prompt Crush

Under `prompt`:

- `parts`: the words for each tile type (Subject, Material, Light, Camera, Mood, Context). Add or change lines freely.
- `template`: how the parts join into one prompt. `{Subject}` and so on are replaced by the parts.
- `tips`: one is shown on each render card. A tip can quote the card's own words: `{ "part": "Light", "text": "\"{Light}\" sets the mood faster than any adjective." }`. `{Light}` is replaced with the light on that card. Add `"word": "verticals"` to show a tip only when that part contains the word. A tip with no `part` can appear on any card.

### Ranks and decorations

- `ranks`: each rank has a `name`, the `rep` (reputation) needed, a short `text` shown when you reach it, and optional `unlocks`, the `id` of a decoration.
- `decorations`: each has an `id`, `name`, `cost`, `text` and `shape`. The shapes drawn by the game are `park`, `walkway`, `raingarden` and `plaza`. A new decoration needs one of these shapes, or a new drawing in app.js.

### Game numbers

Under `game` you can change start coins, reputation per job, coins for practice jobs, Prompt Crush moves and render card coins.

## Host it free on GitHub Pages

No coding tools needed. All in the browser.

1. Sign in at github.com (a free account is fine).
2. Click **+** (top right), then **New repository**. Name it `studio-town`, set it to **Public**, and click **Create repository**.
3. Click **uploading an existing file**. Drag in everything inside this folder: `index.html`, `styles.css`, `app.js`, `content.json`, `sw.js`, `manifest.webmanifest`, `README.md` and the `icons` folder. Click **Commit changes**.
4. Open **Settings**, then **Pages**. Under **Branch**, choose `main` and `/ (root)`, then **Save**.
5. Wait a minute or two. The page shows your address, for example `https://your-name.github.io/studio-town/`.
6. Open that address on your phone.

Free alternatives that also work: Netlify Drop (drag the folder onto app.netlify.com/drop) or Cloudflare Pages.

### Add to your home screen

- **iPhone (Safari)**: tap the Share button, then **Add to Home Screen**.
- **Android (Chrome)**: tap the menu, then **Add to Home screen** or **Install app**.

Open it once while online. After that it works offline, for example on a flight.

## Updating after it is live

- **Changed only content.json?** Just upload it. The game checks for new content each time it opens online. In the game, Notebook, **Check for new content** reloads it.
- **Changed app.js, styles.css or index.html?** Also open `sw.js` and raise the number in `const CACHE = 'studio-town-v1';` (to `v2`, `v3` and so on). Otherwise phones keep the old offline copy.
- Progress is stored on each phone. Changing content keeps players' progress. If you rename a job `id` or tip `id`, that one item counts as new.

## Playing on more than one device

Progress does not sync by itself. Each device, and each browser on the same device, keeps its own save. To carry on somewhere else:

1. On the device you played on, open **Notebook** and tap **Copy save code**, then **Copy code**.
2. Send the code to yourself, for example by WhatsApp or email.
3. On the other device, open **Notebook**, tap **Paste save code**, and paste the code into the box.
4. Tap **Check code**. The game shows what the code holds and what this device has now.
5. Tap **Replace my progress**.

The code starts with `STUDIOTOWN1:` and ends with `:END`. It still works if the message has other words around it. Do this each time you switch devices, because the two saves do not merge.

## Test on your computer

Double-clicking `index.html` will not work, because browsers block loading content.json from a file. Run a small local server from this folder instead, for example with Node:

```powershell
npx serve .
```

Then open the address it prints. Offline caching is switched off on your own computer so that edits show at once. Add `?sw` to the address to test offline mode.

## Notes on accuracy

Every feature description was checked against Anthropic's official help pages on 15 December 2026. Plans and settings change often, so check the `source` page when you update a feature. Items that could not be confirmed carry a `notConfirmed` note and show a **Not confirmed** mark in the game. At the moment:

- **Rhino**: no official Anthropic Rhino connector was found. Jobs and tips about Rhino rely on community-built MCP servers.
- **Projects**: a new version of Projects is in beta for some plans. The notes follow the classic version.
- **Research**: the docs do not say how long a Research run takes.
- **Claude Code**: the overview page does not list which plans include it.
