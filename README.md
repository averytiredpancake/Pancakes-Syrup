# pancake games

Free browser games, chat, Pancake AI and Pancake Browser, all in one place.

## What's in this folder

| Path | What it is |
|---|---|
| `index.html` | The whole Pancake website |
| `firebase-config.js` | Your settings: Firebase (chat, play counts, reports) and the search worker address |
| `favicon.svg`, `brand/` | The Pancake logo files |
| `thumbs/` | Screenshots of the 8 Pancake Originals |
| `game-zips/` | Hosted games: one ZIP per game, plus its details (`.json`) and picture (`.jpg`) |
| `tools/build_site.py` | Unpacks the game ZIPs and builds the site (GitHub runs this for you) |
| `tools/shim.js` | Small helper added to every hosted game so it runs isolated inside Pancake |
| `tools/search-worker.js` | The Brave Search worker for Pancake Browser (you paste it into Cloudflare) |
| `.github/workflows/pages.yml` | Tells GitHub to build and publish the site each time you upload changes |

## Publishing on GitHub (one-time switch)

Pancake now builds itself, so GitHub has to publish with "GitHub Actions" instead of "Deploy from a branch".

1. Upload everything in this folder to your repository, including the hidden `.github` folder. On GitHub's upload page, drag in the files and folders. If `.github` doesn't show up on your computer, create the file by hand: **Add file → Create new file**, name it `.github/workflows/pages.yml`, and paste in the contents of that file.
2. Open **Settings → Pages**. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Open the **Actions** tab. You'll see "Build and publish Pancake" running. A green tick means your site is live at the same address as before.

Every upload after this rebuilds the site automatically in a minute or two.

## Hosted games

Hosted games are stored on your own site instead of being loaded from another website. Each one runs in its own sealed-off frame, so it can't read Pancake's saved data, cookies or chat, and it can't take over the page. Pancake keeps each game's saves for it.

Pancake comes with four open-source games, each under a license that allows sharing it:

| Game | Made by | License |
|---|---|---|
| 2048 Classic | Gabriele Cirulli | MIT |
| Hextris | Logan Engstrom, Garrett Finucane, Noah Moroze, Michael Yang | GPL-3.0 |
| Clumsy Bird | Ellison Leão | GPL-3.0 |
| A Dark Room | Doublespeak Games | MPL-2.0 |

Their advertising and analytics code was removed. Each ZIP includes the game's license and a `PANCAKE-CHANGES.txt` describing the changes, and each game's page in Pancake links to its source code.

### Adding a hosted game

Only add games you made, games whose makers gave you permission, or games with a license that allows sharing them (like MIT, GPL, MPL, Apache or Creative Commons). Keep the license file inside the ZIP.

1. Put the game's files in a ZIP. The ZIP needs an `index.html` (at the top, or inside one folder). The game must use relative paths like `js/game.js`, not paths starting with `/`.
2. Name the ZIP with lowercase letters and dashes, like `space-cats.zip`.
3. Next to it, add `space-cats.json` with the game's details:

```json
{
  "title": "Space Cats",
  "category": "Arcade",
  "description": "Guide the cats home through an asteroid field.",
  "author": "Your Name",
  "license": "MIT",
  "source": "https://github.com/you/space-cats",
  "controls": "Arrow keys or tap",
  "aspect": "1.6"
}
```

   `aspect` is the game's width divided by its height (1.6 for wide games, 0.75 for tall ones). If the game's start page isn't `index.html`, add `"entry": "play.html"`.
4. Add a picture called `space-cats.jpg` (or `.png`), about 480 × 360.
5. Upload the three files into the `game-zips` folder on GitHub.

When the site rebuilds, the build unpacks the ZIP, keeps its folders, finds the start page and adds the game to Pancake. If something is wrong, like a missing file or no thumbnail, the Actions tab shows a warning on the build. A broken ZIP is skipped, and the rest of the site still publishes.

If a game really needs normal browser storage (most don't), add `"isolation": "shared"` to its JSON. This gives it less isolation, so only use it for games you trust.

## Chat, play counts and game reports (Firebase)

Your `firebase-config.js` already has your Firebase settings. Keep **Anonymous** sign-in switched on, and make sure your site is under **Authentication → Settings → Authorized domains**.

Replace your Firestore rules with these (**Firestore Database → Rules → Publish**):

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() { return request.auth != null; }
    function roomDoc(r) { return get(/databases/$(database)/documents/rooms/$(r)).data; }
    function isPrivate(r) { return roomDoc(r).get('private', false) == true; }
    function isMember(r) { return exists(/databases/$(database)/documents/rooms/$(r)/members/$(request.auth.uid)); }
    function canUse(r) { return r == 'public' || !isPrivate(r) || isMember(r); }
    function before(k) { return resource == null ? 0 : resource.data.get(k, 0); }
    function bumped(k) {
      return !(k in request.resource.data) ||
        (request.resource.data[k] is int && request.resource.data[k] >= before(k) && request.resource.data[k] <= before(k) + 1);
    }

    // Play counts for "Trending" and "Popular".
    match /plays/{p} {
      allow read: if true;
      allow create: if signedIn()
        && request.resource.data.keys().hasOnly(['week', 'gid', 'n'])
        && request.resource.data.n == 1
        && p == request.resource.data.week + '__' + request.resource.data.gid;
      allow update: if signedIn()
        && request.resource.data.keys().hasOnly(['week', 'gid', 'n'])
        && request.resource.data.week == resource.data.week
        && request.resource.data.gid == resource.data.gid
        && request.resource.data.n == resource.data.n + 1;
    }

    // Game reports: everyone can see how a game is doing, and each report adds one.
    match /status/{g} {
      allow read: if true;
      allow create, update: if signedIn()
        && request.resource.data.keys().hasOnly(['ok', 'noload', 'blank', 'controls', 'slow', 'other', 't'])
        && bumped('ok') && bumped('noload') && bumped('blank') && bumped('controls') && bumped('slow') && bumped('other');
    }

    // Optional notes on reports. Only you can read them, in the Firebase console.
    match /reportNotes/{n} {
      allow read: if false;
      allow create: if signedIn()
        && request.resource.data.keys().hasOnly(['gid', 'kind', 'note', 'at', 'by'])
        && request.resource.data.by == request.auth.uid
        && request.resource.data.note is string
        && request.resource.data.note.size() <= 200;
    }

    match /rooms/{r} {
      allow read: if true;
      allow create: if signedIn()
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.name is string
        && request.resource.data.name.size() > 0
        && request.resource.data.name.size() <= 30
        && request.resource.data.nameLower == request.resource.data.name.lower()
        && request.resource.data.private is bool;
      allow delete: if signedIn() && resource.data.uid == request.auth.uid;

      match /secret/{k} {
        allow read: if false;
        allow create: if signedIn() && k == 'key'
          && roomDoc(r).uid == request.auth.uid
          && request.resource.data.hash is string;
      }

      match /members/{u} {
        allow get: if signedIn() && u == request.auth.uid;
        allow create: if signedIn() && u == request.auth.uid
          && (!isPrivate(r)
              || request.resource.data.key == get(/databases/$(database)/documents/rooms/$(r)/secret/key).data.hash);
      }

      match /msgs/{msg} {
        allow read: if r == 'public' || (signedIn() && canUse(r));
        allow create: if signedIn() && canUse(r)
          && request.resource.data.uid == request.auth.uid
          && request.resource.data.text is string
          && request.resource.data.text.size() > 0
          && request.resource.data.text.size() <= 300
          && request.resource.data.name is string
          && request.resource.data.name.size() <= 24;
        allow delete: if signedIn() && resource.data.uid == request.auth.uid;
      }
    }
  }
}
```

**Reading reports:** every game page shows whether players say it works, and cards show "Reported issues" when several players report a game as broken. To read the optional notes players wrote, open **Firestore Database → Data → reportNotes** in the Firebase console. To reset a game's reports, delete its document under **status**.

**Moderating chat:** delete any message or room in **Firestore Database → Data**.

## Pancake Browser (Brave Search inside Pancake)

Brave Search's own website can't be shown inside other websites, so Pancake doesn't try to frame it. Instead, it uses the official **Brave Search API** and shows the results in Pancake's own design. When you click a result, the page opens inside Pancake if that website allows it. Many big sites, like YouTube's home page, don't allow it, and Pancake says so instead of showing a blank box. YouTube videos play through YouTube's official embedded player.

The API needs a secret key, and a secret key can't go in a public website, so a small free **Cloudflare Worker** holds it. The worker only passes search results along. For links it only checks whether a page allows being shown inside other sites. It never loads pages for anyone, so it isn't a proxy.

**What it costs:** the Brave Search API no longer has a free plan. It needs a credit card, and Brave gives $5 of credit each month, which covers about 1,000 searches. Searches past that are charged. The worker remembers repeated searches for 10 minutes so they don't use extra credit. Check current prices on Brave's site before signing up.

### Setting it up

1. **Get a Brave Search API key:** sign up at https://api-dashboard.search.brave.com, choose the **Search** plan, and create an API key.
2. **Make the worker:** sign up free at https://dash.cloudflare.com, open **Workers & Pages → Create → Create Worker**, name it `pancake-search` and click **Deploy**. Then click **Edit code**, replace everything with the contents of `tools/search-worker.js`, and click **Deploy** again.
3. **Add the settings:** in the worker, open **Settings → Variables and secrets** and add:
   - `BRAVE_API_KEY`, type **Secret**: your Brave key
   - `ALLOWED_ORIGINS`, type **Text**: `https://averytiredpancake.github.io` (your site, with no slash at the end)
   - `SAFESEARCH` (optional), type **Text**: `strict` (the default), `moderate` or `off`
4. **Connect Pancake:** copy the worker's address (like `https://pancake-search.yourname.workers.dev`) into `firebase-config.js`:

```js
window.PANCAKE_SEARCH = "https://pancake-search.yourname.workers.dev";
```

5. Upload `firebase-config.js` again. After the site rebuilds, search in Pancake Browser.

Until this is set up, Pancake Browser explains that search isn't switched on yet.

## Brave tip

If something won't load in the Brave browser, click the lion icon in the address bar and turn **Shields** down for your Pancake site.
