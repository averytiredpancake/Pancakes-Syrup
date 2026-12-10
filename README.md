# pancake

Free browser games, AI helpers and chat, all in one place.

## Put it online with GitHub Pages

1. Create a new public repository on GitHub, for example `pancake`.
2. Upload these files to the top of the repository: `index.html`, `firebase-config.js`, `games.json` and `README.md`.
3. Open the repository's **Settings → Pages**. Under "Build and deployment", pick **Deploy from a branch**, choose `main` and `/ (root)`, then press **Save**.
4. After a minute your site is live at `https://YOUR-USERNAME.github.io/pancake/`.

Games and AI work straight away. Chat needs the step below.

## Turn on chat (free Firebase project, about 5 minutes)

1. Go to https://console.firebase.google.com and click **Create a project**. You can turn Google Analytics off.
2. In the project, click the **</>** (Web) icon to add a web app. Give it any name. Don't add Firebase Hosting.
3. Firebase shows a `firebaseConfig` block. Copy those values into `firebase-config.js`, replacing `null`, and upload the file again.
4. In the left menu open **Build → Authentication → Get started**, then under **Sign-in method** turn on **Anonymous**.
5. Open **Build → Firestore Database → Create database**. Pick a location and start in **production mode**.
6. In Firestore, open the **Rules** tab, replace everything with the rules below, and press **Publish**.
7. In **Authentication → Settings → Authorized domains**, add `YOUR-USERNAME.github.io`.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function signedIn() { return request.auth != null; }
    function roomDoc(r) { return get(/databases/$(database)/documents/rooms/$(r)).data; }
    function isPrivate(r) { return roomDoc(r).get('private', false) == true; }
    function isMember(r) { return exists(/databases/$(database)/documents/rooms/$(r)/members/$(request.auth.uid)); }
    function canUse(r) { return r == 'public' || !isPrivate(r) || isMember(r); }

    function isAdmin() { return signedIn() && request.auth.uid in ['PASTE-YOUR-PANCAKE-ID-HERE']; }

    // Approved community games: everyone can read, only admins can change.
    match /library/{g} {
      allow read: if true;
      allow write: if isAdmin();
    }

    // Game suggestions: anyone can send one, only admins can see and remove them.
    match /submissions/{s} {
      allow create: if signedIn()
        && request.resource.data.by == request.auth.uid
        && request.resource.data.name is string
        && request.resource.data.name.size() > 0
        && request.resource.data.name.size() <= 60
        && request.resource.data.launch in ['embed', 'link', 'local'];
      allow read, delete: if isAdmin();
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

      // The password check. Nobody can read this, not even the room's maker.
      match /secret/{k} {
        allow read: if false;
        allow create: if signedIn() && k == 'key'
          && roomDoc(r).uid == request.auth.uid
          && request.resource.data.hash is string;
      }

      // Joining a private room only works with the right password.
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

**Private rooms:** anyone can find a room by its name, but private rooms need the password to join and to read messages. These rules check passwords on Firebase's side, so they can't be skipped by editing the page. Passwords are scrambled before they're saved, but still use different ones from your real accounts.

**Moderating chat:** you can delete any message or room yourself from the Firebase console under **Firestore Database → Data**. The free Spark plan has daily limits that are plenty for a small group. If you ever hit them, chat pauses until the next day.


## Adding games

Pancake has four sources of games:

1. **Pancake Originals:** the 8 games built into `index.html`.
2. **GameDistribution catalog:** loaded live. You can turn it off in Settings.
3. **Your library (`games.json`):** games you add yourself. Everyone who visits sees them.
4. **Approved suggestions:** games players suggest that you approve. These need chat (Firebase) switched on.

### Add a game yourself

1. Open **Games → Add a game** on your site and fill in the form.
2. Pick how it launches:
   - **Embedded** plays inside Pancake. Use this only when the provider says other sites may embed its games (for example an itch.io game whose page has an "Embed" option, or a portal with an embed or partner program).
   - **External link** opens the game on the provider's own site. This works for any legitimate site.
   - **Hosted on Pancake** plays game files you uploaded to your repo, for example `games/my-game/index.html`. Only use this for open-source games, or games whose makers let you share the files.
3. Press **Test it** to check that an embedded game actually loads. Many sites block being shown inside other sites, and then the preview stays blank. Use **External link** for those.
4. **Add to my Pancake** saves the game on your device. To show it to everyone, press **Download games.json** and upload that file to your repo, replacing the old one.

You can also edit `games.json` by hand. Each game looks like this:

```json
{
  "name": "My Game",
  "provider": "Studio Name",
  "category": "Puzzle",
  "description": "A short line about the game.",
  "thumbnail": "https://example.com/picture.png",
  "website": "https://example.com/my-game",
  "launch": "embed",
  "embed": "https://example.com/my-game/embed"
}
```

Use `"launch": "link"` with a `"url"`, or `"launch": "local"` with a `"local"` path, for the other two kinds.

### Approve suggestions from players

1. Switch on chat (above).
2. On your site, open **Settings → Your data → Your Pancake ID** and copy it.
3. Paste the ID into `window.PANCAKE_ADMINS = ["..."]` in `firebase-config.js` and into `PASTE-YOUR-PANCAKE-ID-HERE` in the Firestore rules. Upload the file and publish the rules.
4. Players can now press **Suggest for everyone**, and you'll see their suggestions on the Add a game page with **Approve** and **Reject** buttons. Approved games show up for everyone right away.

### What's okay to add

Embed games only when their provider allows it, and link to everything else. Host files only with permission. Don't add copies of paid or commercial games that someone other than the maker uploaded. If a game's provider looks like that kind of copy site, skip it.

## Where things come from

- **Games:** the GameDistribution catalog is loaded live from GameDistribution's public game feed, and each game runs from GameDistribution's servers with its own ads. To follow their terms and earn a share of the ad money, sign up for a free publisher account at https://gamedistribution.com. "Pancake Originals" are built into `index.html`.
- **AI:** Puter.js (https://puter.com), free with no API key. Players may be asked to sign in to Puter the first time.
- **Chat:** your own Firebase project.
- **Saved stuff:** favorites, bookmarks, settings and AI chats are saved in each player's own browser.

## Brave tip

If games, AI or chat won't load in Brave, click the lion icon in the address bar and turn **Shields** down for your Pancake site.
