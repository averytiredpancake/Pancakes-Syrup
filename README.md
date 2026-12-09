# pancake

Free browser games, AI helpers and chat, all in one place.

## Put it online with GitHub Pages

1. Create a new public repository on GitHub, for example `pancake`.
2. Upload these files to the top of the repository: `index.html`, `firebase-config.js` and `README.md`.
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
    match /rooms/{room} {
      allow read: if true;
      allow create: if request.auth != null
        && request.resource.data.uid == request.auth.uid
        && request.resource.data.name is string
        && request.resource.data.name.size() > 0
        && request.resource.data.name.size() <= 30;
      allow delete: if request.auth != null && resource.data.uid == request.auth.uid;

      match /msgs/{msg} {
        allow read: if true;
        allow create: if request.auth != null
          && request.resource.data.uid == request.auth.uid
          && request.resource.data.text is string
          && request.resource.data.text.size() > 0
          && request.resource.data.text.size() <= 300
          && request.resource.data.name is string
          && request.resource.data.name.size() <= 24;
        allow delete: if request.auth != null && resource.data.uid == request.auth.uid;
      }
    }
  }
}
```

**Moderating chat:** you can delete any message or room yourself from the Firebase console under **Firestore Database → Data**. The free Spark plan has daily limits that are plenty for a small group. If you ever hit them, chat pauses until the next day.

## Where things come from

- **Games:** the catalog is loaded live from GameDistribution's public game feed, and each game runs from GameDistribution's servers with its own ads. To follow their terms and earn a share of the ad money, sign up for a free publisher account at https://gamedistribution.com. "Pancake Originals" are built into `index.html`.
- **AI:** Puter.js (https://puter.com), free with no API key. Players may be asked to sign in to Puter the first time.
- **Chat:** your own Firebase project.
- **Saved stuff:** favorites, bookmarks, settings and AI chats are saved in each player's own browser.

## Brave tip

If games, AI or chat won't load in Brave, click the lion icon in the address bar and turn **Shields** down for your Pancake site.
