const categories = {
  "tourism:museum": ["history", "art"],
  "tourism:gallery": ["art"],
  "tourism:artwork": ["art", "local stories"],
  "tourism:attraction": ["local stories"],
  "historic:castle": ["architecture", "history", "politics"],
  "historic:monument": ["history", "politics"],
  "historic:memorial": ["history", "local stories"],
  "historic:fort": ["architecture", "history"],
  "amenity:theatre": ["music", "art"],
  "amenity:arts_centre": ["music", "art"],
  "amenity:townhall": ["architecture", "politics"],
  "amenity:marketplace": ["food", "local stories"],
  "leisure:park": ["nature", "environment"],
  "leisure:garden": ["nature", "environment"],
  "leisure:nature_reserve": ["environment", "sustainability"],
  "leisure:stadium": ["sports"],
};
const evidenceTags = [
  [/museum|archaeolog|memorial|monument|historic site/i, ["history"]],
  [/art gallery|sculpture|art museum/i, ["art"]],
  [
    /church|cathedral|temple|shrine|mosque|palace|castle|bridge|tower/i,
    ["architecture", "history"],
  ],
  [
    /botanic|nature reserve|city park|public park|urban park/i,
    ["nature", "environment"],
  ],
  [/stadium|sports arena/i, ["sports"]],
  [/concert hall|opera house|theatre/i, ["music", "art"]],
  [/town hall|parliament building/i, ["politics", "architecture"]],
  [/market hall|food market/i, ["food"]],
];
async function lookup(url) {
  const r = await fetch(url, {
    headers: { "User-Agent": "ExplAIn educational walking tours" },
    cf: { cacheTtl: 86400, cacheEverything: true },
    signal: AbortSignal.timeout(6000),
  });
  if (!r.ok) throw Error("Place lookup unavailable");
  return r.json();
}
export async function nearbyPlaces(lat, lng, city) {
  const radius = 3.2;
  const params = new URLSearchParams({
    lat,
    lon: lng,
    radius,
    limit: 50,
    lang: "en",
  });
  Object.keys(categories).forEach((tag) => params.append("osm_tag", tag));
  const points = [];
  function add(id, name, y, x, tags) {
    if (!name || !tags?.length || !Number.isFinite(x) || !Number.isFinite(y))
      return;
    const distance =
      Math.hypot(y - lat, (x - lng) * Math.cos((lat * Math.PI) / 180)) * 111;
    if (
      distance > radius ||
      points.some(
        (p) =>
          p.name.toLowerCase() === name.toLowerCase() ||
          (p.themes[0] === tags[0] &&
            Math.hypot(y - p.lat, (x - p.lng) * Math.cos((y * Math.PI) / 180)) <
              0.00025),
      )
    )
      return;
    points.push({
      id,
      name,
      address: city,
      lat: y,
      lng: x,
      region: "other",
      themes: tags,
      distance,
    });
  }
  try {
    const data = await lookup("https://photon.komoot.io/reverse?" + params);
    for (const f of data.features) {
      const p = f.properties,
        [x, y] = f.geometry.coordinates;
      add(
        "osm-" + p.osm_type + p.osm_id,
        p.name,
        y,
        x,
        categories[p.osm_key + ":" + p.osm_value],
      );
    }
  } catch {}
  if (points.length < 6) {
    const qs = new URLSearchParams({
      action: "query",
      generator: "geosearch",
      ggscoord: lat + "|" + lng,
      ggsradius: 3200,
      ggslimit: 50,
      prop: "coordinates|description",
      colimit: 50,
      format: "json",
      formatversion: 2,
    });
    try {
      const data = await lookup("https://en.wikipedia.org/w/api.php?" + qs);
      for (const p of data.query?.pages || []) {
        const c = p.coordinates?.[0],
          text = p.description || p.title;
        if (!c || /former |demolished|destroyed|defunct|proposed /i.test(text))
          continue;
        add("near-wiki-" + p.pageid, p.title, c.lat, c.lon, [
          ...new Set(
            evidenceTags
              .filter(([re]) => re.test(text))
              .flatMap(([, tags]) => tags),
          ),
        ]);
      }
    } catch {}
  }
  return points.sort((a, b) => a.distance - b.distance).slice(0, 40);
}
