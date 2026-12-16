# STAC Collection Viewer

Browse static STAC Collections and their Items on a map and timeline. The viewer uses the Collection description by default. An optional Markdown asset can organize Items into a narrative. No custom metadata fields are required.

## Run locally

Use Node 22 or later.

```sh
npm ci
npm run dev
```

Open the Vite URL with a catalog or collection URL in the `catalog` query parameter.

```text
http://localhost:5173/?catalog=https://example.org/catalog.json
```

You can also set `VITE_STAC_CATALOG` in an ignored `.env.local` file and restart Vite. The query parameter takes precedence. The fallback is the `stac-catalog` meta tag in `index.html`, initially `./catalog.json`.

Serve the catalog over HTTP(S). For a separate host such as R2, allow cross-origin reads from the viewer’s origin. Keep the relative file structure intact. The map uses OpenStreetMap tiles and requires WebGL.

### Test on a phone

Keep the catalog server running. On a trusted Wi-Fi network, run `npm run dev:phone` and open Vite’s **Network** URL on the phone without a `?catalog=` override. For a local HTTP `VITE_STAC_CATALOG`, this mode proxies the configured server through `/_catalog/`. Use relative links for catalog files and assets.

Anyone who can reach the dev server can access the entire proxied server. Use a dedicated catalog preview server and stop Vite with Ctrl+C when finished. Normal development and production builds do not enable this proxy.

## Browse Collections

- On the Collections overview or inside a Collection, drag the divider between the map and timeline. Drag all the way up to hide the map, or tap the divider to collapse or restore it. With the divider focused, use the up and down arrows to resize, Home to hide, and End to maximize.
- The tab remembers separate divider positions for the overview and reader, including collapsed maps. Scrolling keeps the chosen height. Reloading the page keeps these preferences.
- Select a duration bar or an undated Collection to open it. Select a diamond or map marker to jump to an Item. Numbered groups show nearby dates or shared coordinates.
- Dated Items without geometry still appear on the timeline. **Follow** moves the map as you read; moving the map yourself turns it off, and pressing it again returns to the passage you are reading.
- **Previous** and **Next** follow the selected sort order. **Collections** returns to the Collection list.
- The header picker is always shown. Choose a Collection to open it, or **All** for the overview. The **Collection** tab shows the map and timeline.
- The **Asset** tab shows supported images across Collections, listing shared images once. Use the header picker to filter by Collection or select **All** to see the full gallery. The tab is disabled when there are no images. The viewer does not render GeoTIFF rasters.

Views are paths that follow the STAC API layout:

| Path | View |
|---|---|
| `/` | All Collections |
| `/assets` | Assets from every Collection |
| `/collections/{collection-id}` | One Collection |
| `/collections/{collection-id}/items/{item-id}` | A passage in that Collection |
| `/collections/{collection-id}/assets` | That Collection's assets |

Clicking a MultiPoint marker adds a zero-based coordinate index such as `?point=1` for the second point. The viewer centers on that coordinate and opens its matching passage when available. For an annotated feature, use `/items/item-id%23feature-id`, where `%23` encodes the separator. `?catalog=`, `?sortby=` and `?photo=` stay in the query. Query links from earlier versions (`?collection=`, `?story=`, `?event=`, `?moment=`, `?view=Asset`) are rewritten to paths when opened.

## Sort Collections

The timeline starts in catalog order. The dropdown sorts Collection rows, gallery photos and navigation. Item diamonds stay chronological. Date sorts use the first temporal interval, with missing dates last. **End · latest** puts ongoing Collections marked Present first. **End · earliest** puts dated ends before Present. Duration counts days through today for open intervals.

Use `&sortby=-start` for newest first, `&sortby=end` for earliest end, or `&sortby=-duration` for longest first. Omit `sortby` for catalog order. Sorting runs in the browser without additional requests.

## Catalog layout

Open a static Catalog or Collection. The viewer follows `child` links to nested Catalogs and Collections and `item` links to individual Items. It loads all Items for the overview and supports up to 50 Collections. Items with the same canonical URL appear once in the overview.

To set a display color, add an optional top-level field such as `"color": "#3465ab"` to the Collection. This viewer convention takes precedence over namespaced fields like `display:color` and nested metadata like `"category": {"color": "#3465ab"}`. The viewer accepts six-digit hex colors. If no valid color is available or metadata colors disagree, it picks a stable palette color from the Collection ID.

A Catalog can link to `collections.json` with `rel="data"`. A Collection can link to `items.geojson` with `rel="items"`. Bundled records use a `self` link, and their relative URLs resolve against the bundle. Individual Collection and Item documents are the fallback.

## Optional Markdown

The first Markdown asset on a Collection replaces its description in the reader. The viewer sanitizes both sources and resolves relative links against the Markdown file or Collection URL, respectively. Opening a Collection reuses the overview Items and loads GeoJSON annotations. Put a link on its own line to anchor an Item or GeoJSON feature to a passage.

```md
[First day](../items/day-one/day-one.json)

![At the lake](../items/day-one/assets/lake.jpg)

[Trailhead](../items/day-one/assets/stops.geojson#/features/0)
```

Items without a passage appear at the end of the Collection. Explicit route assets and GPX tracks load when reached or selected. No data conversion or backend is required.

## Build and test

Run `npm run check` to build and test with locally installed Google Chrome. The tests use synthetic catalogs.

Deploy the contents of `dist/` to a static host. Every view path must serve the app:

- **GitHub Pages**: works as built, because the build copies `index.html` to `404.html`, which Pages serves for unknown paths. For a project site at `https://<user>.github.io/<repo>/`, build with `BASE_PATH=/<repo>/ npm run build`.
- **Other hosts**: rewrite all paths to `index.html`. Set `BASE_PATH` if the site is not at the domain root.

Run `node scripts/performance.js` for a local Chrome benchmark of the timeline and reader. It measures 500 items and 100 scroll steps at desktop and phone widths without loading map tiles or external data. Compare repeated runs on the same machine.
