"""Build local map geometry and a pedestrian graph from an OpenStreetMap API XML extract."""
import json
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

root = ET.parse(sys.argv[1]).getroot()
out = Path(__file__).resolve().parents[1] / "public"
nodes = {n.get("id"): [round(float(n.get("lat")), 6), round(float(n.get("lon")), 6)] for n in root.findall("node")}
features = []
roads = []
walkable = {"footway", "path", "pedestrian", "steps", "living_street", "residential", "service", "tertiary", "secondary", "primary", "unclassified"}
for w in root.findall("way"):
    tags = {t.get("k"): t.get("v") for t in w.findall("tag")}
    ids = [n.get("ref") for n in w.findall("nd") if n.get("ref") in nodes]
    if len(ids) < 2:
        continue
    highway = tags.get("highway")
    closed = ids[0] == ids[-1]
    if closed and (tags.get("leisure") in {"park","garden","pitch","playground"} or tags.get("landuse") in {"grass","recreation_ground","forest"} or tags.get("natural") in {"wood","grassland","water"}):
        kind = "water" if tags.get("natural") == "water" else "park"
    elif closed and "building" in tags:
        kind = "building"
    elif highway:
        kind = "path" if highway in {"footway","pedestrian","path","steps","cycleway"} else "street"
    elif "railway" in tags and tags["railway"] in {"rail","light_rail"}:
        kind = "rail"
    else:
        continue
    if highway in walkable and tags.get("access") not in {"no","private","customers"} and tags.get("foot") not in {"no","private"} and tags.get("indoor") != "yes" and tags.get("area") != "yes":
        roads.append(ids)
    features.append([kind, [nodes[i] for i in ids]])
gids = sorted({i for line in roads for i in line})
index = {old:i for i,old in enumerate(gids)}
graph = {"nodes":[nodes[i] for i in gids],"ways":[[index[i] for i in line] for line in roads]}
for name,data in [("cartography",features),("footpaths",graph)]:
    (out/(name+".json")).write_text(json.dumps(data,separators=(",",":")))
print(len(features),"map shapes;",len(gids),"pedestrian nodes")
