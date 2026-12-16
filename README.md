# STAC Story Viewer

A lightweight reader for travel journals and other map-based stories stored in static STAC catalogs. Each Collection contributes one Markdown story. Its Items supply the events, locations and photos that accompany the text.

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

The [MapBiomas example](http://localhost:5173/?catalog=https://data.source.coop/tristangruppwri/mapbiomas/catalog.json) illustrates the catalog URL format. Only Collections with Markdown stories appear in the reader.

You can also set `VITE_STAC_CATALOG` in an ignored `.env.local` file and restart Vite. The query parameter takes precedence. The fallback is the `stac-catalog` meta tag in `index.html`, initially `./catalog.json`.

Serve the catalog over HTTP(S). For a separate host such as R2, allow cross-origin reads from the viewer’s origin. Keep the relative file structure intact. The map uses OpenStreetMap tiles and requires WebGL.

## Read a story

- Select a duration bar to start a story. Select a diamond or map dot to jump to an event. Numbered timeline groups open a list of nearby dates.
- The map uses event geometry, including each point of a trip. Shared coordinates show a count. Events without locations still appear on the timeline if dated.
- Use the event timeline to jump to a passage. **Follow** moves the map as you read. **All stops** fits the mapped locations in view.
- **Previous** and **Next** follow the selected sort order. **Overview** returns to the story list.
- The **Asset** tab shows all published story photos in the overview, with shared images listed once. In a story, use **All photos** to switch from that story’s photos to the full archive. Select an inline photo to return to its passage. The tab is hidden when there are no images.

Link to a story with `?catalog=…&story=bike-01`, where `bike-01` is the Collection ID. Use `&event=bike-01-purchase` for an Item or `&event=bike-16-skyway%23tail` for a specific event within a trip. The encoded `%23` represents the `#` in the source event ID.

## Sort stories

The timeline starts in catalog order. The dropdown sorts the story rows, gallery photos and story navigation. Event diamonds stay chronological. Date sorts use the first temporal interval, with missing dates last. Duration counts days through today for open intervals.

Use `&sortby=-start` for newest first, `&sortby=end` for earliest end, or `&sortby=-duration` for longest first. Omit `sortby` for catalog order. Sorting runs in the browser without additional requests.

## Catalog layout

The viewer follows Catalog `child` links and supports up to 50 Collections, including nested ones. It lists Collections with a Markdown asset, using the first such asset as the story. The Collection title, temporal interval, spatial bounds and optional `vehicle.color` supply the overview. Missing dates and locations are allowed.

A Catalog can link to `collections.json` with `rel="data"`. A Collection can link to `items.geojson` with `rel="items"`. Bundled records use a `self` link, and their relative URLs resolve against the bundle. Individual Collection and Item documents are the fallback.

The overview loads all story Item bundles. For 24 stories with complete bundles, that takes 26 metadata requests. Events with the same canonical Item URL appear once, with a choice of stories. No extra index is needed.

Opening a story reuses those Items and loads its Markdown and GeoJSON annotations. Successful stories stay cached for the page session. The reader sanitizes Markdown and resolves its links relative to the Markdown file. Put a link on its own line to anchor an event to an Item or GeoJSON feature.

```md
[First day](../items/day-one/day-one.json)

![At the lake](../items/day-one/assets/lake.jpg)

[Trailhead](../items/day-one/assets/stops.geojson#/features/0)
```

Items without a passage appear at the end of the story. Explicit route assets and GPX tracks load when reached or selected. No data conversion or backend is required.

## Build and test

Run `npm run check` to build and test with locally installed Google Chrome. The tests use synthetic catalogs. Deploy the contents of `dist/` to a static host.
