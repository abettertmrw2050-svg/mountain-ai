# Mountain-AI

A web app that recognises mountains through a phone's camera and shows their names, with no install. It covers Tuscany, Umbria, Marche, Lazio and Abruzzo, starting with the area of the Parco Nazionale d'Abruzzo, Lazio e Molise. It is a test, independent of the park and not official.

| Page | What it does |
| --- | --- |
| `/` | Camera view: names appear when the ridge is recognised |
| `/panorama` | Drawn panorama from any place, with a card for each peak |
| `/photo` | Test page: recognition on a saved photo |
| `/sensors` | Test page: accuracy of the phone's motion sensors |

Position and pictures are processed on the phone and are not sent. The host can still tell roughly which area a visitor is in, within tens of kilometres, from the terrain files the phone asks for.

## Work on it

`npm ci`, then `npm run serve` and open http://localhost:8080. A phone needs https for the camera, so test there on the released site.

- `site/` is the app, exactly as released.
- `data/` holds the master copies of the texts, translations and trails. Edit them there and run `npm run build`; never edit the built files in `site/`.
- `data/build/` holds the scripts that made the terrain and peak files from open sources. They are kept for reference: they need large downloads and local paths, and do not run from a fresh copy.
- Terrain and font files are cached for a week. If a terrain file changes, give it a new name.

## Rules for a release

`npm test` runs the same checks as GitHub. A change on `main` goes online only if all pass:

- **Content:** each description has a linked source; each access limit has a source, a park link and a check date; no text says a trail is open; all six languages are complete; licence notices are present.
- **Panorama:** at least 87 of 94 labels from published photo panoramas are found, in the right order.
- **Recognition:** at least 11 of 16 sample photos are recognised, and no wrong place or direction is ever confirmed.
- **Pages:** every page opens without errors, and the camera page works on a simulated phone.

Do not lower a limit to get a release out. To go back to an earlier version, run the workflow "Checks and release" by hand with the earlier tag. Releases go to Cloudflare and need the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

## Not proven yet

Access limits come from press reports and the park has not confirmed them. No native speaker has checked the translations. Recognition is confirmed on site for one photo only, and no iPhone has been tested.

## Licences

See [LICENCES.md](LICENCES.md).
