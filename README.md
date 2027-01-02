# Mountain-AI

A web app that recognises mountains through a phone's camera and shows their names, with no install. It covers Tuscany, Umbria, Marche, Lazio and Abruzzo, starting with the area of the Parco Nazionale d'Abruzzo, Lazio e Molise. It is a test, independent of the park and not official.

| Page | What it does |
| --- | --- |
| `/` | The start page, then the camera view: names appear when the ridge is recognised. After 5 seconds without a match it asks the person to draw the ridge |
| `/panorama` | Panorama from any place, drawn or in 3D, with a card for each peak. `/panorama#3d` opens the 3D view |
| `/foto` | Names the mountains in a photo already taken. The place comes from the photo, or is set by hand on a map with roads, paths and buildings |
| `/photo` | Test page: recognition on a saved photo |
| `/sensors` | Test page: accuracy of the phone's motion sensors |

Position and pictures are processed on the phone and are not sent. The host can still tell roughly which area a visitor is in, within tens of kilometres, from the terrain files the phone asks for.

## Work on it

`npm ci`, then `npm run serve` and open http://localhost:8080. A phone needs https for the camera, so test there on the released site.

- `site/` is the app, exactly as released.
- `data/content.json` and `data/backup.json` come from the database. Texts, trails, access limits and their sources are changed in the editor, not in these files.
- `data/origins.json` holds the origin of the name and the history of a peak, with sources, in six languages. It is not in the database: a change is approved with its pull request. Without an entry the card says that there is no source yet, unless a top of the same name within 3 km has one: then it shows that text and says which top it is about. Run `npm run build` after it.
- `data/wikipedia.json` links a peak to its article on the Italian Wikipedia, which the card shows. Pages were matched by name together with position, or height and municipality, never by name alone.
- `data/activities.json` holds routes from official park sites, approved with the pull request. "Cosa fare" shows only activities whose source is a park site listed in `tools/content.py`; the others stay in the database, hidden. Every notice and activity names its source.
- `data/extra-tops.json` holds tops that OpenStreetMap lacks, each with its source. After a change there, run `data/build/extra.py` and then `data/build/facts.py`.
- `site/facts.json` gives each Italian peak its municipality, its prominence (0 when under 100 m, with the higher top close by) and its place among the named Italian peaks of at least 500 m. `data/build/facts.py` makes it from open data.
- `editor/` is the editor, a separate Cloudflare Worker with a D1 database. The rules for publishing are in `editor/migrations/`.
- After a change to the page wording in `tools/lang.py`, run `npm run build`. Never edit the built files in `site/`.
- The skyline on the start page is the real one seen from Barrea. `node tools/start-picture.js` draws it again from the terrain.
- `data/build/` holds the scripts that made the terrain and peak files from open sources. They are kept for reference: they need large downloads and local paths, and do not run from a fresh copy.
- Terrain, map and font files are cached for a week. `site/w/` holds the map of the photo page, made by `data/build/ways.py` from Overture Maps. If a terrain or map file changes, give it a new name.

## Content: who decides what is shown

Visitors only ever load the released files, so the app keeps working if the database is down.

1. An editor saves a new version. The app does not change.
2. An approver approves it. The database refuses this without a source, a licence for each source and an Italian text. An access limit also needs a park link, the date it was checked and a date to check it again.
3. Every night "Publish approved content" saves the database in `data/`, builds the app files, checks them and releases them. Run it by hand to publish at once, for example after withdrawing something.

Versions and reviews are never changed or deleted. After the date to check a limit again, the app hides its text and tells visitors to check with the park. A missing translation shows the Italian text.

People sign in with GitHub. The owner is the GitHub account that owns this repository, and adds the others by their GitHub name: editors write, approvers also approve. Sign-in needs an OAuth app on GitHub with the callback `https://<editor address>/callback`, and its Client ID and client secret as the repository secrets `EDITOR_GITHUB_ID` and `EDITOR_GITHUB_SECRET`; run the workflow "Editor" after changing them. Without them the editor refuses everyone. Everything except GitHub names is saved in this public repository, notes and drafts included.

**Restore:** Cloudflare keeps 7 days of the database (`npx wrangler d1 time-travel`). If the database is gone or empty, run the workflow "Editor": it creates the database if needed and fills it from `data/backup.json`. The owner can sign in at once and adds the other people again.

GitHub stops the nightly job after 60 days without a change in the repository. Switch it on again under Actions.

## Rules for a release

`npm test` runs the same checks as GitHub. A change on `main` goes online only if all pass:

- **Content:** each description has a linked source; each access limit has a source, a park link and two check dates; no text says a trail is open; the page wording is complete in six languages; licence notices are present.
- **Database and editor:** each publishing rule refuses what it should, a restore gives back every table exactly, and the editor works from sign-in to backup on a local copy.
- **Panorama:** at least 87 of 94 labels from published photo panoramas are found, in the right order.
- **Hills:** hills near the viewer are in the data, count as in sight and get a place beside the big mountains.
- **Recognition:** at least 11 of 16 sample photos are recognised, and no wrong place or direction is ever confirmed.
- **Drawing:** when the app can't read the ridge, a person draws it with a finger, in one stroke or several, and can trace a wrong stretch again. At least 38 of 64 imitated drawings on the sample photos lead to a match, and none to a wrong place or direction.
- **Lens:** some phones give a web page their extra-wide lens. Pictures painted from the terrain, seen with lenses of 60 to 105 degrees, are recognised, and none at a wrong place or direction.
- **Pages:** every page opens without errors, the 3D view follows fingers and opens the card of a tapped name, and the camera page works on a simulated phone, picks the phone's main camera and says so when the hills are too close to tell.
- **Photo already taken:** the place is read from the file or set by hand, a wrong place gives no names, and nothing is sent to another site.

Do not lower a limit to get a release out. To go back to an earlier version, run the workflow "Checks and release" by hand with the earlier tag. Releases go to Cloudflare and need the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The token needs the template "Edit Cloudflare Workers" plus the permission D1 Edit.

## Not proven yet

Where the map has no name for a hill, the app uses the name of the village, hamlet or locality on it, and the card says so. These names were matched by distance to the top, not checked one by one. A municipality is the one the summit lies in on OpenStreetMap, or all of them within 60 m. A prominence worked out from the terrain can be wrong for a few peaks. Most origins and histories rest on Wikipedia alone. Access limits come from press reports and the park has not confirmed them. No native speaker has checked the translations. The 3D view has run on a computer only, so its speed on a phone is not known, and its colours show the shape of the land, not what grows on it: green is what rises well above the lowest ground within about 3 km, so high plains turn grey too. Recognition is confirmed on site for one photo only, and no iPhone has been tested. The drawn ridge has matched imitated drawings only. Android removes the position from photos picked in the gallery; whether the Files app keeps it has not been tried on a real phone.

## Licences

See [LICENCES.md](LICENCES.md).
