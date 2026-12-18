# STAC Collection Viewer

Browse static STAC Collections and their Items on a map and timeline. Each Collection reads as its description followed by its Items' descriptions in the Collection's link order. No custom metadata fields are required.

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
- Select a duration bar or an undated Collection to open it. Its timeline shows its Items in reading order. Select a diamond or map marker to jump to an Item. Numbered groups show nearby dates or shared coordinates.
- The item list above the reader names every Item, since the timeline shows only dates. Dated Items without geometry still appear on the timeline. **Follow** moves the map as you read; moving the map yourself turns it off, and pressing it again returns to the passage you are reading.
- **Previous** and **Next** follow the selected sort order. **Collections** returns to the Collection list.
- The header picker is always shown. Choose a Collection to open it, or **All** for the overview. The **Collection** tab shows the map and timeline.
- The **Asset** tab shows supported images across Collections, listing shared images once. Use the header picker to filter by Collection or select **All** to see the full gallery. The tab is disabled when there are no images. GeoTIFFs do not appear in the Asset tab.
- While you read an Item, the map draws its color GeoTIFF: an `image/tiff` asset with role or key `visual`. Cloud Optimized GeoTIFFs load only the parts in view, in any projection. Their host must allow cross-origin range requests. Projections other than WGS 84, Web Mercator and the UTM zones are looked up once at epsg.io. Analytic, elevation and mask rasters are not drawn.

Views are paths that follow the STAC API layout:

| Path | View |
|---|---|
| `/` | All Collections |
| `/assets` | Assets from every Collection |
| `/collections/{collection-id}` | One Collection |
| `/collections/{collection-id}/items/{item-id}` | An Item in that Collection |
| `/collections/{collection-id}/assets` | That Collection's assets |

Clicking a MultiPoint marker adds a zero-based coordinate index such as `?point=1` for the second point. The viewer centers on that coordinate. `?asset={key}` on an Item or Collection link scrolls to that image asset. In the Asset view, the open preview adds `?item={item-id}&asset={key}` (and `collection={id}` on `/assets`), so the link reopens it. `?catalog=` and `?sortby=` stay in the query.

## Sort Collections

The timeline starts in catalog order. The dropdown sorts Collection rows, gallery assets and navigation. Item diamonds stay chronological. Date sorts use the first temporal interval, with missing dates last. **End · latest** puts ongoing Collections marked Present first. **End · earliest** puts dated ends before Present. Duration counts days through today for open intervals.

Use `&sortby=-start` for newest first, `&sortby=end` for earliest end, or `&sortby=-duration` for longest first. Omit `sortby` for catalog order. Sorting runs in the browser without additional requests.

## Catalog layout

Open any STAC Catalog or Collection. The viewer reads only fields defined by the STAC specification and needs no extensions or custom fields. It follows `child` links to nested Catalogs and Collections and `item` links to individual Items. It reads up to 500 Collections and says so when it stops there. The overview loads every Item from a Collection’s `items` link (a GeoJSON FeatureCollection, one request each) and individually linked Items up to 200 requests in all. Collections beyond that show their temporal and spatial extent until opened. Items with the same canonical URL appear once in the overview.

A Collection can set its display color with an optional top-level field such as `"color": "#3465ab"`. This takes precedence over namespaced fields like `display:color` and nested metadata like `"category": {"color": "#3465ab"}`. The viewer accepts six-digit hex colors. If no valid color is available or metadata colors disagree, it picks a stable palette color from the Collection ID.

A Collection's `rel="items"` link to an ItemCollection and a Catalog's `rel="data"` link to a collections list, as served by a STAC API, load many records in one request. The viewer follows their `rel="next"` pages, up to 100. Records resolve relative URLs against the page that holds them, and their `self` links match them to `item` and `child` links. Individual Collection and Item documents are the fallback.

## Reader text

A Collection's page reads as its `description`, followed by each of its Items in the order of its `item` links, then of its ItemCollection. Each Item shows its title and date, its `description`, its images (under the description's opening heading when it has one), and a button for each GPX or GeoJSON asset. Descriptions are Markdown, as in STAC. The viewer sanitizes them and resolves relative links against the Collection or Item.

Assets of type `application/gpx+xml` or `application/geo+json` (or, without a type, ending in `.gpx` or `.geojson`) draw on the map. They load when reached or selected. Images are recognized the same way, by media type or file extension. No data conversion or backend is required.

## Build and test

Run `npm run check` to build and test with locally installed Google Chrome. The tests use synthetic catalogs.

Deploy the contents of `dist/` to a static host. Every view path must serve the app:

- **GitHub Pages**: works as built, because the build copies `index.html` to `404.html`, which Pages serves for unknown paths. For a project site at `https://<user>.github.io/<repo>/`, build with `BASE_PATH=/<repo>/ npm run build`.
- **Other hosts**: rewrite all paths to `index.html`. Set `BASE_PATH` if the site is not at the domain root.

Run `npm run perf` for a local Chrome benchmark of the timeline and reader. It measures 500 items and 100 scroll steps at desktop and phone widths without loading map tiles or external data, and fails if selecting passages while scrolling forces layout. Compare repeated runs on the same machine.
