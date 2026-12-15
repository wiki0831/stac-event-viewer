# STAC Event Viewer

A standalone Vite viewer for static STAC catalogs. The timeline, map, Markdown reader and Asset tab use the same linked documents. No archive compiler or data repository is required.

## Run locally

Use Node 22+ and run `npm ci`, then `npm run dev`. Open the Vite URL with a catalog URL, for example [OpenAerialMap](http://localhost:5173/?catalog=https%3A%2F%2Fraw.githubusercontent.com%2Fm-mohr%2Foam-example%2Fmain%2Fcatalog.json). The map uses OpenStreetMap and requires WebGL.

The `catalog` query parameter overrides `VITE_STAC_CATALOG` in an optional ignored `.env.local` file. Without either setting, the viewer uses the `stac-catalog` meta tag in `index.html`, initially `./catalog.json`. Restart Vite after changing the environment. Use an HTTP(S) server with CORS enabled for cross-origin documents. Catalog URLs are visible to the browser.

Use the collection picker to scope the timeline, map and images. Select an Item or date marker to read it. The Asset tab links images to their Items or passages. Use the arrow keys to browse previews.

Run `npm run check` to build the viewer and test it in locally installed Google Chrome using synthetic catalogs. `npm run build` writes the viewer alone to `dist/`.

## Discovery

The entry can be a STAC Catalog, Collection or Item. The loader walks `child` and `item` links in batches, visits each resolved URL once and uses the final response URL after redirects. It uses Collection documents, Item `collection` fields and `collection` links for membership. It does not ascend to a parent or root, follow arbitrary related resources or query a STAC API. An unavailable child produces a warning. An unavailable entry produces a catalog error.

Each Feature is an event. The viewer uses Item geometry, `datetime` or `start_datetime` and `end_datetime`, title and description. Missing titles fall back to IDs. Undated entries remain selectable and null geometries need no invented coordinates. The picker lists STAC Collections discovered during traversal.

## Assets and reading

The viewer loads ordinary Markdown assets on Items and Collections. It sanitizes rendered HTML and resolves images and hyperlinks relative to the Markdown file. Standalone Markdown needs no front matter. For example, a passage can contain these links.

```markdown
[Start of the walk](../events/walk/item.json)

![River crossing](../events/walk/assets/bridge.jpg)

[The bridge](../events/walk/assets/stops.geojson#/features/2)
```

An isolated link to an already discovered Item or a GeoJSON feature becomes a timeline stop. The fragment is a JSON Pointer into the FeatureCollection. An image matching an asset URL connects the passage with the Asset tab. Other clients can read the Markdown directly. No special STAC extension or private index is required.

Collection narratives that cover every linked Item use the Collection temporal extent. Other narratives use their referenced Item dates when available. The overall reading view avoids repeating Items covered by narratives. Selecting a Collection exposes its individual Items alongside the narrative.

The Asset tab previews browser-supported images. It does not decode GeoTIFFs. GeoJSON points and areas can supply annotations. Line-only GeoJSON and GPX can supply tracks. The viewer loads explicit track assets when selected or reached while reading.
