import L from "leaflet";
import "leaflet/dist/leaflet.css";

const bounds = [
  [41.7817, -87.6065],
  [41.7956, -87.578],
];
const loop = [
  [41.78818, -87.59704],
  [41.78816, -87.59751],
  [41.78893, -87.59747],
  [41.78898, -87.59658],
  [41.78811, -87.59654],
  [41.78818, -87.59704],
];
const meter = (a, b) =>
  Math.hypot((a[0] - b[0]) * 111195, (a[1] - b[1]) * 82930);
export function shortest(graph, a, b) {
  const { nodes, edges } = graph;
  function nearest(pt) {
    let best = -1,
      m = Infinity;
    nodes.forEach((n, i) => {
      const d = meter(n, pt);
      if (d < m) {
        m = d;
        best = i;
      }
    });
    return m < 160 ? best : -1;
  }
  const start = nearest(a),
    end = nearest(b);
  if (start < 0 || end < 0) return null;
  const distances = new Float64Array(nodes.length).fill(Infinity),
    prev = new Int32Array(nodes.length).fill(-1);
  const heap = [];
  function push(item) {
    let i = heap.length;
    heap.push(item);
    while (i) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= item[0]) break;
      heap[i] = heap[p];
      i = p;
    }
    heap[i] = item;
  }
  function pop() {
    const top = heap[0],
      last = heap.pop();
    if (heap.length) {
      let i = 0;
      while (i * 2 + 1 < heap.length) {
        let c = i * 2 + 1;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= last[0]) break;
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = last;
    }
    return top;
  }
  distances[start] = 0;
  push([0, start]);
  while (heap.length) {
    const [d, n] = pop();
    if (d > distances[n]) continue;
    if (n === end) break;
    for (const [m, cost] of edges[n]) {
      const next = d + cost;
      if (next < distances[m]) {
        distances[m] = next;
        prev[m] = n;
        push([next, m]);
      }
    }
  }
  if (!Number.isFinite(distances[end])) return null;
  const pts = [];
  for (let n = end; n !== -1; n = prev[n]) pts.push(nodes[n]);
  return pts.reverse();
}
const labels = [
  [41.7905, -87.5998, "University of Chicago", "area"],
  [41.78696, -87.5953, "Midway Plaisance", "park"],
  [41.78695, -87.5825, "Jackson Park", "park"],
  [41.787864, -87.590126, "E 59th St", "road"],
  [41.791486, -87.592027, "E 57th St", "road"],
  [41.792, -87.5877, "Hyde Park", "area"],
  [41.784, -87.593, "Woodlawn", "area"],
  [41.789564, -87.598033, "S University Ave", "vertical"],
  [41.789049, -87.596405, "S Woodlawn Ave", "vertical"],
  [41.7852, -87.587, "S Stony Island Ave", "vertical"],
  [41.7903, -87.596, "Robie House", "poi"],
  [41.7882, -87.6022, "Main Quadrangles", "park"],
  [41.789606, -87.597944, "E 58th St", "road"],
  [41.787769, -87.599086, "E 59th St", "road"],
];
export function walkingMap(onPick, onStats) {
  const map = L.map("map", {
    zoomControl: false,
    preferCanvas: true,
    attributionControl: false,
    scrollWheelZoom: false,
    minZoom: 10,
    maxZoom: 19,
  });
  L.control.zoom({ position: "bottomright" }).addTo(map);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    maxNativeZoom: 19,
  }).addTo(map);
  const ink = L.canvas({ padding: 0.3 }),
    geo = L.layerGroup().addTo(map),
    routes = L.layerGroup().addTo(map),
    pins = L.layerGroup().addTo(map);
  const labelLayer = L.layerGroup().addTo(map);
  let graph = null,
    current = [],
    focus = 0,
    circuit = true;
  const theme = {
    park: "#c6d8bb",
    water: "#a8ced4",
    building: "#d8d0be",
    rail: "#a69d88",
    street: "#fffdf4",
    path: "#eee9d7",
  };
  const div = (cl, html) =>
    L.divIcon({ className: cl, html, iconSize: [0, 0] });
  function drawLabels() {
    labelLayer.clearLayers();
    const z = map.getZoom();
    for (const [lat, lng, text, kind] of labels) {
      if (z < 15 || (z < 17 && ["poi", "vertical"].includes(kind))) continue;
      L.marker([lat, lng], {
        interactive: false,
        keyboard: false,
        icon: div("map-text " + kind, "<span>" + text + "</span>"),
      }).addTo(labelLayer);
    }
  }
  map.on("zoomend", drawLabels);
  function show(stops, index = 0, isLoop = true, fit = true) {
    current = stops;
    focus = index;
    circuit = isLoop;
    routes.clearLayers();
    pins.clearLayers();
    let metres = 0,
      unrouted = false;
    const all = [];
    const lines = [];
    function leg(a, b) {
      if (!graph) return;
      const path = shortest(graph, a, b);
      if (!path) {
        unrouted = true;
        return;
      }
      lines.push(path);
      for (let i = 1; i < path.length; i++)
        metres += meter(path[i - 1], path[i]);
      all.push(...path);
    }
    const tana = ["tana","bombay"].includes(stops[0]?.region);
    if (tana && stops.length > 1) {
      unrouted = true;
      L.polyline(
        stops.map((p) => [p.lat, p.lng]),
        {
          color: "#a35431",
          weight: 3,
          dashArray: "3 8",
          interactive: false,
        },
      ).addTo(routes);
    }
    if (isLoop && stops[0]?.id === "chapel") {
      for (let i = 1; i < loop.length; i++) leg(loop[i - 1], loop[i]);
    }
    for (let i = 1; !tana && i < stops.length; i++)
      leg([stops[i - 1].lat, stops[i - 1].lng], [stops[i].lat, stops[i].lng]);
    for (const path of lines) {
      L.polyline(path, {
        color: "#fffaeb",
        weight: 8,
        opacity: 1,
        interactive: false,
      }).addTo(routes);
      L.polyline(path, {
        color: "#bb542c",
        weight: 4.5,
        opacity: 1,
        interactive: false,
      }).addTo(routes);
    }
    stops.forEach((p, i) => {
      const pt = [p.lat, p.lng];
      all.push(pt);
      const m = L.marker(pt, {
        title: p.name,
        alt: p.name,
        icon: div(
          "walk-pin " + (i === index ? "selected" : ""),
          "<span>" + (i + 1) + "</span>",
        ),
      }).addTo(pins);
      m.on("click", () => onPick(i));
      if (i === index) {
        const n = document.createElement("strong");
        n.textContent = p.name;
        m.bindTooltip(n, {
          permanent: true,
          direction: "top",
          offset: [0, -20],
          className: "landmark-label",
        });
      }
    });
    if (fit && all.length) {
      map.invalidateSize();
      if (stops.length === 1 && isLoop) map.setView([41.78855, -87.59707], 17);
      else if (all.length === 1) map.setView(all[0], 16);
      else
        map.fitBounds(L.latLngBounds(all), { padding: [45, 50], maxZoom: 17 });
    }
    onStats({ metres, unrouted, ready: Boolean(graph) });
  }
  map.setView(loop[0], 17);
  const dataReady = Promise.all([
    fetch("/cartography.json").then((r) => r.json()),
    fetch("/footpaths.json").then((r) => r.json()),
  ])
    .then(([features, g]) => {
      L.rectangle(bounds, {
        renderer: ink,
        weight: 0,
        fillColor: "#eae9db",
        fillOpacity: 1,
        interactive: false,
      }).addTo(geo);
      const order = ["park", "water", "building", "rail", "street", "path"];
      features.sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
      for (const [kind, coords] of features) {
        const polygon = ["park", "water", "building"].includes(kind);
        if (polygon)
          L.polygon(coords, {
            renderer: ink,
            interactive: false,
            weight: kind === "building" ? 0.55 : 0,
            color: "#c7bfae",
            fillColor: theme[kind],
            fillOpacity: 1,
          }).addTo(geo);
        else
          L.polyline(coords, {
            renderer: ink,
            interactive: false,
            color: theme[kind],
            opacity: 1,
            weight: kind === "street" ? 4 : kind === "rail" ? 1.6 : 1.7,
            dashArray: kind === "rail" ? "4 3" : null,
          }).addTo(geo);
      }
      const edges = g.nodes.map(() => []);
      for (const way of g.ways)
        for (let i = 1; i < way.length; i++) {
          const a = way[i - 1],
            b = way[i],
            d = meter(g.nodes[a], g.nodes[b]);
          edges[a].push([b, d]);
          edges[b].push([a, d]);
        }
      graph = { nodes: g.nodes, edges };
      show(current, focus, circuit, true);
      drawLabels();
    })
    .catch(() => {
      onStats({ unrouted: true, ready: true, metres: 0 });
    });
  new ResizeObserver(() => map.invalidateSize()).observe(map.getContainer());
  return {
    show,
    fit: () => show(current, focus, circuit, true),
    ready: dataReady,
  };
}
