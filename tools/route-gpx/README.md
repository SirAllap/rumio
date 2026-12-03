# route-gpx — detailed GPX files for Rumio

`make_route_gpx.py` turns a signposted trail mapped in OpenStreetMap into a GPX
ready to import in Rumio: the official track, smoothed real altitude, and
points of interest (bridges, springs, viewpoints, boards, museums, mills…) that
the app announces while you walk.

It's the recipe behind the Majaceite GPX (15 points of interest, 5.1 km,
+229/−45 m):

```sh
python3 tools/route-gpx/make_route_gpx.py --relation 10364058 \
  --start-near 36.7617,-5.5065 \
  --name "Sendero del río Majaceite (El Bosque – Benamahoma)" \
  -o majaceite.gpx
```

## How to make one for a new trail

1. **Find the route relation.** On openstreetmap.org search the trail name,
   click the route and copy the relation id from the URL — or use
   `--search "name" --bbox west,south,east,north` (needs overpass-api.de,
   which can be flaky).
2. **Pick the start** with `--start-near lat,lon` (the end where people
   usually park / the official start panel). One-way routes can be followed in
   both directions in the app anyway.
3. Run the script. Check the summary line: distance should match the official
   one (± a few hundred metres for the approach); climb within ~20 % of guides.
4. **Sanity-check the ends** against the official sheet (Junta de Andalucía,
   ayuntamiento…): OSM relations sometimes start or stop at a road instead of
   the trailhead.
5. Import the file in the app (Profile → Import GPX). Waypoints become route
   points of interest (needs the API deployed with GPX waypoint import).

## Notes

- Altitude comes from a 90 m terrain model, smoothed: good for profiles and
  times, not centimetre-accurate.
- When there's no OSM relation, route the trail with BRouter
  (`https://brouter.de/brouter?lonlats=lon,lat|lon,lat&profile=hiking-mountain&alternativeidx=0..3&format=geojson`)
  and prefer the alternative with the most `route_foot_lwn` way tags.
- Data: © OpenStreetMap contributors (ODbL); elevation: Open-Meteo.
