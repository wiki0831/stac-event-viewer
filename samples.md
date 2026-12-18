# Sample catalogs

Public STAC catalogs to open in the viewer. Each one allows cross-origin reads, which the viewer needs.

The links assume `npm run dev` is on port 5173. If it's on another port, change it in the link. The pattern is:

```
http://localhost:5173/?catalog=<catalog URL>
```

## Your catalog

- [wiki0831 catalog](http://localhost:5173/?catalog=http://127.0.0.1:5181/catalog.json), served locally on port 5181

## Disaster and event Collections

| Viewer | Catalog | Notes |
|---|---|---|
| [Maxar, Ghana explosion](http://localhost:5173/?catalog=https://maxar-opendata.s3.amazonaws.com/events/ghana-explosion22/collection.json) | [json](https://maxar-opendata.s3.amazonaws.com/events/ghana-explosion22/collection.json) | 3 child Collections, small, a good first test |
| [Maxar, Tonga volcano](http://localhost:5173/?catalog=https://maxar-opendata.s3.amazonaws.com/events/tonga-volcano21/collection.json) | [json](https://maxar-opendata.s3.amazonaws.com/events/tonga-volcano21/collection.json) | 10 child Collections |
| [Maxar, Los Angeles wildfires 2025](http://localhost:5173/?catalog=https://maxar-opendata.s3.amazonaws.com/events/WildFires-LosAngeles-Jan-2025/collection.json) | [json](https://maxar-opendata.s3.amazonaws.com/events/WildFires-LosAngeles-Jan-2025/collection.json) | 40 child Collections with many Items each, a heavy load |
| [Planet disaster sample](http://localhost:5173/?catalog=https://www.planet.com/data/stac/disasters/collection.json) | [json](https://www.planet.com/data/stac/disasters/collection.json) | 1 child Collection |
| [NZ Wairoa flood](http://localhost:5173/?catalog=https://nz-imagery.s3.ap-southeast-2.amazonaws.com/hawkes-bay/wairoa-flood_2024_0.1m/rgb/2193/collection.json) | [json](https://nz-imagery.s3.ap-southeast-2.amazonaws.com/hawkes-bay/wairoa-flood_2024_0.1m/rgb/2193/collection.json) | 27 Items, aerial photos as GeoTIFFs |
| [NZ Cyclone Gabrielle](http://localhost:5173/?catalog=https://nz-imagery.s3.ap-southeast-2.amazonaws.com/new-zealand/north-island_20230220_10m/rgb/2193/collection.json) | [json](https://nz-imagery.s3.ap-southeast-2.amazonaws.com/new-zealand/north-island_20230220_10m/rgb/2193/collection.json) | 160 Items, satellite imagery |
| [California Forest Observatory wildfire](http://localhost:5173/?catalog=https://storage.googleapis.com/cfo-public/wildfire/collection.json) | [json](https://storage.googleapis.com/cfo-public/wildfire/collection.json) | 9 Items |

## Catalogs with several Collections

| Viewer | Catalog | Notes |
|---|---|---|
| [MapBiomas land cover](http://localhost:5173/?catalog=https://data.source.coop/tristangruppwri/mapbiomas/catalog.json) | [json](https://data.source.coop/tristangruppwri/mapbiomas/catalog.json) | 11 South American countries, 2019–2024 |
| [Capella, by use case](http://localhost:5173/?catalog=https://capella-open-data.s3.us-west-2.amazonaws.com/stac/capella-open-data-by-use-case/catalog.json) | [json](https://capella-open-data.s3.us-west-2.amazonaws.com/stac/capella-open-data-by-use-case/catalog.json) | Radar (SAR) imagery, about 9 s to the first bars |
| [Umbra 2025](http://localhost:5173/?catalog=https://umbra-open-data-catalog.s3.amazonaws.com/stac/2025/catalog.json) | [json](https://umbra-open-data-catalog.s3.amazonaws.com/stac/2025/catalog.json) | Radar imagery, 8 children |
| [Planet Tanager](http://localhost:5173/?catalog=https://www.planet.com/data/stac/tanager-core-imagery/catalog.json) | [json](https://www.planet.com/data/stac/tanager-core-imagery/catalog.json) | Hyperspectral samples, 9 children |
| [Planet Open SkySat](http://localhost:5173/?catalog=https://www.planet.com/data/stac/open-skysat-data/collection.json) | [json](https://www.planet.com/data/stac/open-skysat-data/collection.json) | 5 children and 4 Items, with GeoTIFFs |
| [Planet, all open data](http://localhost:5173/?catalog=https://www.planet.com/data/stac/catalog.json) | [json](https://www.planet.com/data/stac/catalog.json) | |
| [California Forest Observatory](http://localhost:5173/?catalog=https://storage.googleapis.com/cfo-public/catalog.json) | [json](https://storage.googleapis.com/cfo-public/catalog.json) | 2 children |
| [ICEYE](http://localhost:5173/?catalog=https://iceye-open-data-catalog.s3-us-west-2.amazonaws.com/catalog.json) | [json](https://iceye-open-data-catalog.s3-us-west-2.amazonaws.com/catalog.json) | 3 children; one Collection has 729 Items |
| [STAC spec examples](http://localhost:5173/?catalog=https://raw.githubusercontent.com/radiantearth/stac-spec/master/examples/catalog.json) | [json](https://raw.githubusercontent.com/radiantearth/stac-spec/master/examples/catalog.json) | Small, covers edge cases |

## Large catalogs

| Viewer | Catalog | Notes |
|---|---|---|
| [Maxar, all events](http://localhost:5173/?catalog=https://maxar-opendata.s3.amazonaws.com/events/catalog.json) | [json](https://maxar-opendata.s3.amazonaws.com/events/catalog.json) | About 15 s to the first bars, stops at 500 Collections |
| [Capella, all](http://localhost:5173/?catalog=https://capella-open-data.s3.us-west-2.amazonaws.com/stac/catalog.json) | [json](https://capella-open-data.s3.us-west-2.amazonaws.com/stac/catalog.json) | |
| [Capella, by capital](http://localhost:5173/?catalog=https://capella-open-data.s3.us-west-2.amazonaws.com/stac/capella-open-data-by-capital/catalog.json) | [json](https://capella-open-data.s3.us-west-2.amazonaws.com/stac/capella-open-data-by-capital/catalog.json) | 206 children |
| [NZ elevation](http://localhost:5173/?catalog=https://nz-elevation.s3.ap-southeast-2.amazonaws.com/catalog.json) | [json](https://nz-elevation.s3.ap-southeast-2.amazonaws.com/catalog.json) | 226 Collections |
| [NZ coastal](http://localhost:5173/?catalog=https://nz-coastal.s3.ap-southeast-2.amazonaws.com/catalog.json) | [json](https://nz-coastal.s3.ap-southeast-2.amazonaws.com/catalog.json) | 116 Collections |
| [NZ imagery](http://localhost:5173/?catalog=https://nz-imagery.s3.ap-southeast-2.amazonaws.com/catalog.json) | [json](https://nz-imagery.s3.ap-southeast-2.amazonaws.com/catalog.json) | 911 Collections, stops at 500 |
| [Lower Saxony orthophotos](http://localhost:5173/?catalog=https://dop-stac.opengeodata.lgln.niedersachsen.de/catalog.json) | [json](https://dop-stac.opengeodata.lgln.niedersachsen.de/catalog.json) | 52,260 Items directly in the Catalog; expected to show "No collections found" |

## GeoTIFF imagery on the map

These open straight to an Item whose visual GeoTIFF the map draws.

- [NZ Wairoa flood, BH41_2000_1712](http://localhost:5173/collections/01J2FTADKN390CRQ1NPVX50PX9/items/BH41_2000_1712?catalog=https%3A%2F%2Fnz-imagery.s3.ap-southeast-2.amazonaws.com%2Fhawkes-bay%2Fwairoa-flood_2024_0.1m%2Frgb%2F2193%2Fcollection.json): NZ projection (EPSG:2193), looked up on epsg.io
- [Planet SkySat, Betio (Kiribati)](http://localhost:5173/collections/planet-stac-skysat/items/20201211_223832_ssc4_u0001?catalog=https%3A%2F%2Fwww.planet.com%2Fdata%2Fstac%2Fopen-skysat-data%2Fcollection.json): a 900 MB file in UTM, shown after 2 range requests

## Not usable

- `https://source.coop/tristangruppwri/mapbiomas/catalog.json` returns a web page with no CORS header. Use the `data.source.coop` link above instead.
