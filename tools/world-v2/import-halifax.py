"""Build the bundled district from an OpenStreetMap API 0.6 XML extract."""
from datetime import date
import json
from math import cos, hypot, radians
from pathlib import Path
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[2]
DEST = ROOT / "src/game/halifax-layout.json"
SOURCE_BOUNDS = [-63.5737, 44.6463, -63.5694, 44.6501]
SOUTH_LAT = 44.6464
NORTH_LAT = 44.64975
ORIGIN_LON = -63.57102
SCALE = 0.77
SOUTH_Z = -205
NORTH_Z = round(SOUTH_Z - (NORTH_LAT - SOUTH_LAT) * 111320 * SCALE, 2)
WEST_X, EAST_X = -59, 188
COAST_WAYS = ["122433038", "1034578509", "541340698", "1249660880"]
DRIVABLE = {"secondary", "tertiary", "residential", "unclassified", "living_street", "service"}


def project(lat, lon):
    return [
        round(105 + (lon - ORIGIN_LON) * 111320 * cos(radians(SOUTH_LAT)) * SCALE, 2),
        round(SOUTH_Z - (lat - SOUTH_LAT) * 111320 * SCALE, 2),
    ]


def clip_segment(a, b, x_min=WEST_X, x_max=EAST_X):
    ax, az = a
    bx, bz = b
    dx, dz = bx - ax, bz - az
    start, end = 0, 1
    for p, q in [(-dx, ax - x_min), (dx, x_max - ax), (-dz, az - NORTH_Z), (dz, SOUTH_Z - az)]:
        if p == 0:
            if q < 0:
                return None
        elif p < 0:
            start = max(start, q / p)
        else:
            end = min(end, q / p)
    if start >= end:
        return None
    return [[round(ax + dx * t, 2), round(az + dz * t, 2)] for t in (start, end)]


def crop_path(points, x_min=WEST_X, x_max=EAST_X):
    runs = []
    for a, b in zip(points, points[1:]):
        cropped = clip_segment(a, b, x_min, x_max)
        if not cropped:
            continue
        first, last = cropped
        if runs and runs[-1][-1] == first:
            runs[-1].append(last)
        else:
            runs.append([first, last])
    return runs


def inside(point, ring):
    x, z = point
    hit = False
    for (ax, az), (bx, bz) in zip(ring, ring[1:] + ring[:1]):
        if (az > z) != (bz > z) and x < ax + (bx - ax) * (z - az) / (bz - az):
            hit = not hit
    return hit


def area(ring):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1]))) / 2


def clip_to_land(path, land):
    runs = []
    for a, b in zip(path, path[1:]):
        dx, dz = b[0] - a[0], b[1] - a[1]
        cuts = [0, 1]
        for c, d in zip(land, land[1:] + land[:1]):
            ex, ez = d[0] - c[0], d[1] - c[1]
            divisor = dx * ez - dz * ex
            if abs(divisor) < 1e-8:
                continue
            ox, oz = c[0] - a[0], c[1] - a[1]
            t = (ox * ez - oz * ex) / divisor
            u = (ox * dz - oz * dx) / divisor
            if 0 < t < 1 and 0 <= u <= 1:
                cuts.append(t)
        cuts.sort()
        for start, end in zip(cuts, cuts[1:]):
            mid = (start + end) / 2
            if not inside([a[0] + dx * mid, a[1] + dz * mid], land):
                continue
            first, last = [[round(a[0] + dx * t, 2), round(a[1] + dz * t, 2)] for t in (start, end)]
            if first == last:
                continue
            if runs and runs[-1][-1] == first:
                runs[-1].append(last)
            else:
                runs.append([first, last])
    return runs


def height(tags, footprint_area):
    try:
        raw = tags.get("height")
        h = float(raw.removesuffix(" m")) if raw else float(tags.get("building:levels", "")) * 3.25
        return round(min(38, max(3.4, h * SCALE)), 2)
    except ValueError:
        return 6 if footprint_area < 115 else 10 if footprint_area < 470 else 15


xml = ET.parse(sys.argv[1]).getroot()
nodes = {n.attrib["id"]: project(float(n.attrib["lat"]), float(n.attrib["lon"])) for n in xml.findall("node")}
ways = {w.attrib["id"]: w for w in xml.findall("way")}


def points(way):
    return [nodes[n.attrib["ref"]] for n in way.findall("nd")]


raw_shore = []
for way_id in COAST_WAYS:
    line = points(ways[way_id])
    if raw_shore and raw_shore[-1] != line[0]:
        raise ValueError("The source coastline ways no longer connect")
    raw_shore.extend(line if not raw_shore else line[1:])
[shore] = crop_path(raw_shore, -1000, 1000)
shore = [[min(x, EAST_X), z] for x, z in shore]
shore = [point for i, point in enumerate(shore) if i == 0 or point != shore[i - 1]]
land = [[WEST_X, SOUTH_Z], *shore, [WEST_X, NORTH_Z]]
roads, buildings = [], []
for way_id, way in ways.items():
    tags = {t.attrib["k"]: t.attrib["v"] for t in way.findall("tag")}
    road_type = tags.get("highway")
    if "building" in tags:
        ring = points(way)
        if len(ring) < 4 or ring[0] != ring[-1]:
            continue
        ring = ring[:-1]
        size = area(ring)
        if size > 24 and all(inside(p, land) for p in ring):
            buildings.append({"osmId": int(way_id), "height": height(tags, size), "ring": ring})
    elif road_type in DRIVABLE or road_type in {"pedestrian", "cycleway"}:
        width = 7 if road_type in {"secondary", "tertiary"} else 4.5 if road_type in DRIVABLE else 2.8
        for run in [part for cropped in crop_path(points(way)) for part in clip_to_land(cropped, land)]:
            if sum(hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(run, run[1:])) >= 3:
                roads.append({"osmId": int(way_id), "name": tags.get("name", ""), "width": width,
                              "drivable": road_type in DRIVABLE, "points": run})

entry_road = next(r for r in roads if r["osmId"] == 45715915)
entry = entry_road["points"][0]
assert entry[1] == SOUTH_Z, entry_road
data = {
    "source": "OpenStreetMap contributors",
    "license": "ODbL-1.0",
    "sourceUrl": "https://api.openstreetmap.org/api/0.6/map?bbox=" + ",".join(map(str, SOURCE_BOUNDS)),
    "extractedOn": sys.argv[2] if len(sys.argv) > 2 else date.today().isoformat(),
    "scale": SCALE,
    "bounds": {"minX": WEST_X, "maxX": EAST_X, "minZ": NORTH_Z, "maxZ": SOUTH_Z},
    "shore": shore,
    "roads": roads,
    "buildings": buildings,
    "entry": entry,
}
DEST.write_text(json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8")
print(f"{len(buildings)} buildings, {len(roads)} road runs, {len(shore)} shoreline vertices. Entry {entry}.")
