import { nearbyPlaces } from "./nearby.js";
import { themes } from "./interests.js";
import { DurableObject } from "cloudflare:workers";
import catalog from "./catalog.json";
import chapelRecording from "../public/tours/chapel.json";
import bondRecording from "../public/tours/bond.json";
import obamaRecording from "../public/tours/obama.json";
const campusRecordings = {
  chapel: chapelRecording,
  bond: bondRecording,
  obama: obamaRecording,
};
function availableRecording(place, opts) {
  if (
    opts.question ||
    opts.language !== "en" ||
    !Object.hasOwn(campusRecordings, place.id)
  )
    return null;
  const template = campusRecordings[place.id];
  const voice = opts.style === "radio" ? "wildlife" : opts.style;
  return {
    ...template,
    style: voice,
    method: "Recorded campus guide · live personalization unavailable",
    recording:
      "/tours/" + place.id + (voice === "warm" ? "" : "-" + voice) + ".mp3",
  };
}
import { research, languages, styles } from "./research.js";
const DAY = 86400000;
const json = (x, status = 200) =>
  Response.json(x, {
    status,
    headers: {
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
const hash = async (s) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
    (v) => v.toString(16).padStart(2, "0"),
  ).join("");
const bucket = (env, name) => env.STORE.getByName(name);
const voices = {
  warm: "EXAVITQu4vr4xnSDxMaL",
  radio: "JBFqnCBsd6RMkjVDRZzb",
  sport: "TX3LPaxmHKxFdv7VOQHJ",
  wildlife: "JBFqnCBsd6RMkjVDRZzb",
  kid: "cgSgspJ2msm6clMCkdW9",
};
async function mappedIntroduction(place, lang) {
  const match = /^osm-([NWR])(\d+)$/.exec(place.id);
  if (!match) return null;
  const type = { N: "node", W: "way", R: "relation" }[match[1]],
    path = type + "/" + match[2];
  try {
    const r = await fetch(
      "https://api.openstreetmap.org/api/0.6/" + path + ".json",
      { signal: AbortSignal.timeout(3000) },
    );
    if (!r.ok) throw Error("Map lookup unavailable");
    const tags = (await r.json()).elements[0]?.tags;
    if (!tags?.name) throw Error("Missing map name");
    const vocab = {
      monument:["a monument","un monumento","un monument"],museum:["a museum","un museo","un musée"],
      plaque:["a memorial plaque","una placa conmemorativa","une plaque commémorative"],
      memorial:["a memorial","un memorial","un mémorial"],park:["a park","un parque","un parc"],
      artwork:["a work of public art","una obra de arte","une œuvre d’art"],gallery:["a gallery","una galería","une galerie"]
    };
    const kind=tags.memorial==="plaque"?"plaque":(tags.historic||tags.tourism||tags.leisure);
    const labels=Object.hasOwn(vocab,kind)?vocab[kind]:["a mapped landmark","un punto de interés","un point d’intérêt"];
    const detail=[["architect",["Architect","Arquitecto","Architecte"]],["artist_name",["Artist","Artista","Artiste"]],["start_date",["Date recorded for the landmark","Fecha que figura en el mapa","Date indiquée sur la carte"]]].filter(([key])=>tags[key]);
    const idx={en:0,es:1,fr:2}[lang];
    const text=[`OpenStreetMap lists “${tags.name}” as ${labels[0]}.`,`OpenStreetMap identifica «${tags.name}» como ${labels[1]}.`,`OpenStreetMap répertorie « ${tags.name} » comme ${labels[2]}.`][idx]+" "+detail.map(([key,names])=>names[idx]+": "+tags[key]+".").join(" ");
    return {
      mapOnly: true,
      method: "Short map introduction · historical research unavailable",
      passages: [
        {
          text,
          sources: [
            {
              title: "OpenStreetMap · " + tags.name,
              url: "https://www.openstreetmap.org/" + path,
              evidence: ["name","historic","memorial","tourism","leisure",...detail.map(([k])=>k)].filter(k=>tags[k]).map(k=>k+"="+tags[k]).join(" · "),
            },
          ],
        },
      ],
    };
  } catch {
    if(!place.name || !place.address)return null;
    const text={es:`Esta parada de tu ruta es «${place.name}», en ${place.address}. Por ahora solo está disponible su ubicación en el mapa.`,en:`This stop on your walk is ${place.name}, in ${place.address}. Only its map location is available for now.`,fr:`Cette étape de votre parcours est « ${place.name} », à ${place.address}. Seule sa position sur la carte est disponible pour le moment.`}[lang];
    return {mapOnly:true,method:"Saved map location · historical research unavailable",passages:[{text,sources:[{title:"OpenStreetMap · "+place.name,url:"https://www.openstreetmap.org/"+path,evidence:place.name}]}]};
  }
}
export class WalkStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.inflight = new Map();
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY,value BLOB,expires INTEGER)",
    );
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS counters (id TEXT PRIMARY KEY,n INTEGER)",
    );
  }
  saveNearby(places) {
    for (const p of places) this.save(p.id, JSON.stringify(p), 3650 * DAY);
  }
  listPresets() {
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS presets (id TEXT PRIMARY KEY, route TEXT, updated INTEGER)",
    );
    return this.sql
      .exec("SELECT id,route FROM presets ORDER BY updated DESC")
      .toArray()
      .map((row) => ({ ...JSON.parse(row.route), id: row.id }));
  }
  putPreset(id, route) {
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS presets (id TEXT PRIMARY KEY, route TEXT, updated INTEGER)",
    );
    this.sql.exec(
      "INSERT OR REPLACE INTO presets VALUES (?, ?, ?)",
      id,
      JSON.stringify(route),
      Date.now(),
    );
  }
  take(key, limit) {
    const r = this.sql
      .exec(
        "INSERT INTO counters VALUES (?,1) ON CONFLICT(id) DO UPDATE SET n=n+1 WHERE n<? RETURNING n",
        key,
        limit,
      )
      .toArray();
    return Boolean(r.length);
  }
  read(k) {
    return (
      this.sql
        .exec(
          "SELECT value FROM records WHERE id=? AND expires>?",
          k,
          Date.now(),
        )
        .toArray()[0]?.value ?? null
    );
  }
  save(k, v, ttl) {
    this.sql.exec("DELETE FROM records WHERE expires <= ?", Date.now());
    this.sql.exec(
      "INSERT OR REPLACE INTO records VALUES(?,?,?)",
      k,
      v,
      Date.now() + ttl,
    );
  }
  async story(k, place, opts, client) {
    const cached = this.read(k);
    if (cached) {
      const record=JSON.parse(cached);
      if(record.mapOnly && record.id.slice(0,2)!==k.slice(0,2)){
        record.id=k.slice(0,2)+record.id.slice(2);
        this.save(record.id,JSON.stringify(record),DAY);
        this.save(k,JSON.stringify(record),600000);
      }
      return {...record,cached:true};
    }
    if (this.inflight.has(k)) return this.inflight.get(k);
    const p = this.createStory(k, place, opts, client).finally(() =>
      this.inflight.delete(k),
    );
    this.inflight.set(k, p);
    return p;
  }
  async createStory(k, place, opts, client) {
    if (!this.env.ANTHROPIC_API_KEY)
      return {
        problem: "Research is offline. Try again shortly.",
        status: 503,
      };
    if (!(await budget(this.env, client, "research", 80, 160)))
      return (
        availableRecording(place, opts) ?? {
          problem:
            "ExplAIn’s daily limit for new research has been reached. Recorded tours are available now.",
          status: 429,
        }
      );
    let result;
    const context = {
      ANTHROPIC_API_KEY: this.env.ANTHROPIC_API_KEY,
      deadline: Date.now() + 78000,
      retried: false,
      requestId: crypto.randomUUID(),
    };
    let failure;
    try {
      result = await research(context, place, opts);
    } catch (error) {
      console.warn(
        "Story failed",
        context.requestId,
        context.stage,
        place.id,
        error.message,
      );
      const fallback = availableRecording(place, opts);
      if (fallback) return fallback;
      failure = {
        problem:
          "Research for this stop could not finish. Try this stop again. Reference " +
          context.requestId,
        status: 503,
      };
    }
    if (!opts.question && !result?.passages?.length) {
      result = (await mappedIntroduction(place, opts.language)) || result;
    }
    if (!result) return failure;
    const id = result.mapOnly
      ? k.slice(0,2)+(await hash(k + JSON.stringify(result.passages))).slice(2)
      : k;
    const record = {
      ...result,
      id,
      place: place.id,
      style: opts.style,
      language: opts.language,
      checked: new Date().toISOString(),
      question: opts.question,
    };
    if (!result.passages.length) {
      this.take("gap-" + k, 1000000);
      this.save(
        "gap-" + k,
        JSON.stringify({
          place: place.id,
          question: opts.question,
          themes: opts.themes,
        }),
        30 * DAY,
      );
      return { ...record, unanswered: true };
    }
    this.save(id, JSON.stringify(record), DAY);
    if (id !== k) this.save(k, JSON.stringify(record), 10 * 60 * 1000);
    return record;
  }
  async audio(k, client) {
    const existing = this.read("aligned-audio-" + k);
    if (existing)
      return new Response(existing, {
        headers: { "content-type": "audio/mpeg" },
      });
    const raw = this.read(k);
    if (!raw)
      return json({ error: "This story has expired. Research it again." }, 404);
    if (!(this.env.ELEVENLABS_API_KEY || this.env.ELEVEN_LABS_API_KEY))
      return json({ error: "Studio voice is unavailable." }, 503);
    const tag = "audio-" + k;
    if (!this.inflight.has(tag))
      this.inflight.set(
        tag,
        this.makeAudio(k, JSON.parse(raw), client).finally(() =>
          this.inflight.delete(tag),
        ),
      );
    const value = await this.inflight.get(tag);
    return value instanceof ArrayBuffer
      ? new Response(value, {
          headers: {
            "content-type": "audio/mpeg",
            "cache-control": "private,max-age=3600",
          },
        })
      : json({ error: value }, 503);
  }
  async makeAudio(k, record, client) {
    if (!(await budget(this.env, client, "speech", 80, 160)))
      return "The studio voice limit has been reached.";
    const text = record.passages.map((p) => p.text).join(" ");
    const r = await fetch(
      "https://api.elevenlabs.io/v1/text-to-speech/" +
        voices[record.style] +
        "/with-timestamps?output_format=mp3_44100_64",
      {
        method: "POST",
        headers: {
          "xi-api-key":
            this.env.ELEVENLABS_API_KEY || this.env.ELEVEN_LABS_API_KEY,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
          voice_settings: {
            stability:
              record.style === "sport"
                ? 0.34
                : record.style === "wildlife"
                  ? 0.62
                  : 0.48,
            speed:
              record.style === "sport"
                ? 1.08
                : record.style === "wildlife"
                  ? 0.92
                  : 1,
            similarity_boost: 0.78,
          },
        }),
        signal: AbortSignal.timeout(30000),
      },
    );
    if (!r.ok) return "Studio voice is temporarily unavailable.";
    const result = await r.json();
    const bytes = Uint8Array.from(atob(result.audio_base64), (c) =>
      c.charCodeAt(0),
    ).buffer;
    const alignment = result.alignment;
    const cues = [];
    let inWord = false;
    for (const [i, char] of (alignment?.characters || []).entries()) {
      if (/\s/u.test(char)) {
        inWord = false;
        continue;
      }
      if (!inWord) cues.push([alignment.character_start_times_seconds[i], 0]);
      cues.at(-1)[1] = alignment.character_end_times_seconds[i];
      inWord = true;
    }
    if (bytes.byteLength < 128 || bytes.byteLength > 1800000)
      return "Audio could not be prepared.";
    this.save("timing-" + k, JSON.stringify(cues), DAY);
    this.save("aligned-audio-" + k, bytes, DAY);
    return bytes;
  }
}
async function budget(env, client, type, perUser, total) {
  const day = new Date().toISOString().slice(0, 10),
    limits = bucket(env, "budget-" + day);
  return (
    (await limits.take(type + client, perUser)) &&
    (await limits.take(type, total))
  );
}
function inChicago(lat, lng) {
  return lat >= 41.64 && lat <= 42.03 && lng >= -87.95 && lng <= -87.5;
}
async function findPlaces(q) {
  const u = new URL("https://en.wikipedia.org/w/api.php");
  u.search = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: q + " Chicago",
    gsrlimit: "8",
    prop: "coordinates",
    format: "json",
    formatversion: "2",
  }).toString();
  const r = await fetch(u, {
    headers: { "User-Agent": "ExplAIn/1.0 educational audio walks" },
    signal: AbortSignal.timeout(6500),
  });
  if (!r.ok) throw new Error("geo_service");
  const data = await r.json();
  const words =
    q
      .toLowerCase()
      .match(/[a-z0-9]+/g)
      ?.filter(
        (s) => !["of", "the", "in", "at", "chicago", "and"].includes(s),
      ) || [];
  const score = (p) =>
    words.filter((w) => p.title.toLowerCase().includes(w)).length;
  return (data.query?.pages || [])
    .filter(
      (p) =>
        p.coordinates?.length &&
        inChicago(p.coordinates[0].lat, p.coordinates[0].lon) &&
        score(p) >= Math.max(1, Math.ceil(words.length / 2)),
    )
    .sort((a, b) => score(b) - score(a) || a.index - b.index)
    .map((p) => ({
      id: "wiki-" + p.pageid,
      name: p.title,
      address: "Chicago, Illinois",
      lat: p.coordinates[0].lat,
      lng: p.coordinates[0].lon,
    }))
    .slice(0, 4);
}
const getPlace = async (env, id) =>
  Object.hasOwn(catalog.places, id)
    ? catalog.places[id]
    : JSON.parse((await bucket(env, "places").read(id)) || "null");
const validId = (x) => typeof x === "string" && /^[\w-]{1,75}$/.test(x);
export default {
  async fetch(req, env) {
    const u = new URL(req.url),
      path = u.pathname;
    if (path === "/health") return json({ ok: true });
    if (!path.startsWith("/api/"))
      return env.ASSETS
        ? env.ASSETS.fetch(req)
        : new Response("Not found", { status: 404 });
    const client = (
      await hash(
        new Date().toISOString().slice(0, 10) +
          (req.headers.get("cf-connecting-ip") || "local"),
      )
    ).slice(0, 18);
    try {
      if (req.method === "GET" && path === "/api/nearby") {
        const lat = Number(u.searchParams.get("lat")),
          lng = Number(u.searchParams.get("lng")),
          city = u.searchParams.get("city")?.trim();
        if (
          !city ||
          city.length > 90 ||
          !u.searchParams.has("lat") ||
          !u.searchParams.has("lng") ||
          !Number.isFinite(lat) ||
          !Number.isFinite(lng) ||
          Math.abs(lat) > 85 ||
          Math.abs(lng) > 180
        )
          return json({ error: "Choose a city first." }, 400);
        const places = await nearbyPlaces(lat, lng, city);
        if (places.length) await bucket(env, "places").saveNearby(places);
        return json({ places });
      }
      if (req.method === "GET" && path === "/api/autocomplete") {
        const q = (u.searchParams.get("q") || "").trim();
        if (q.length < 2 || q.length > 100) return json({ features: [] });
        const params = new URLSearchParams({ q, lang: "en", limit: "7" });
        for (const key of ["lat", "lon", "bbox"]) {
          const value = u.searchParams.get(key);
          if (value && value.length < 100 && /^[0-9.,-]+$/.test(value))
            params.set(key, value);
        }
        const upstream = await fetch(
          "https://photon.komoot.io/api/?" + params,
          {
            headers: { "User-Agent": "ExplAIn educational walking tours" },
            cf: { cacheTtl: 86400, cacheEverything: true },
            signal: AbortSignal.timeout(5000),
          },
        );
        if (!upstream.ok)
          return json({ error: "Place search unavailable." }, 503);
        return json(await upstream.json());
      }
      if (req.method === "GET" && path === "/api/presets")
        return json(await bucket(env, "shared-presets").listPresets());
      if (req.method === "GET" && path === "/api/places") {
        const q = (u.searchParams.get("q") || "").trim();
        if (q.length < 3 || q.length > 90) return json({ places: [] });
        const local = Object.values(catalog.places).filter(
          (p) =>
            !["tana", "bombay"].includes(p.region) &&
            [p.name, ...(p.aliases || [])].some((s) =>
              s.toLowerCase().includes(q.toLowerCase()),
            ),
        );
        if (local.length) return json({ places: local.slice(0, 6) });
        const store = bucket(env, "places"),
          key = "search2-" + (await hash(q.toLowerCase())),
          cached = await store.read(key);
        if (cached) return json({ places: JSON.parse(cached) });
        if (!(await budget(env, client, "geocode", 50, 500)))
          return json({ error: "Place lookup limit reached." }, 429);
        const places = await findPlaces(q);
        await Promise.all(
          places.map((p) => store.save(p.id, JSON.stringify(p), 30 * DAY)),
        );
        await store.save(key, JSON.stringify(places), DAY);
        return json({ places });
      }
      if (req.method === "GET" && path === "/api/preview") {
        const lang = u.searchParams.get("lang"),
          style = u.searchParams.get("style");
        if (!Object.hasOwn(languages, lang) || !Object.hasOwn(styles, style))
          return json({ error: "Unknown voice." }, 400);
        return Response.redirect(
          new URL(
            "/voices/" +
              (style === "radio" ? "wildlife" : style) +
              "-" +
              lang +
              ".mp3",
            u,
          ),
          302,
        );
      }
      if (req.method === "GET" && /^\/api\/timing\/[a-f0-9]{64}$/.test(path)) {
        const id = path.slice(12);
        const cues = await bucket(env, "stories-" + id.slice(0, 2)).read(
          "timing-" + id,
        );
        return json(JSON.parse(cues || "[]"));
      }
      if (req.method === "GET" && path.startsWith("/api/audio/")) {
        const id = path.slice(11);
        if (!/^[0-9a-f]{64}$/.test(id))
          return json({ error: "Unknown story." }, 404);
        return await bucket(env, "stories-" + id.slice(0, 2)).audio(id, client);
      }
      if (
        req.method !== "POST" ||
        ![
          "/api/story",
          "/api/feedback",
          "/api/presets",
          "/api/landmarks",
        ].includes(path)
      )
        return json({ error: "Not found." }, 404);
      if (req.headers.get("origin") && req.headers.get("origin") !== u.origin)
        return json({ error: "Invalid origin." }, 403);
      if (
        !req.headers.get("content-type")?.startsWith("application/json") ||
        Number(req.headers.get("content-length") || 0) > 4096
      )
        return json({ error: "Invalid input." }, 400);
      const raw = await req.text();
      if (raw.length > 4096) return json({ error: "Input too long." }, 400);
      let b;
      try {
        b = JSON.parse(raw);
      } catch {
        return json({ error: "Invalid input." }, 400);
      }
      if (!b || typeof b !== "object")
        return json({ error: "Invalid input." }, 400);
      if (path === "/api/landmarks") {
        if (
          ![b.city, b.name].every(
            (x) => typeof x === "string" && x.trim() && x.length <= 90,
          ) ||
          !Number.isFinite(b.lat) ||
          Math.abs(b.lat) > 85 ||
          !Number.isFinite(b.lng) ||
          Math.abs(b.lng) > 180
        )
          return json(
            { error: "Enter a city, landmark and valid map coordinates." },
            400,
          );
        const id =
          "pin-" +
          (
            await hash(
              JSON.stringify([b.city.trim(), b.name.trim(), b.lat, b.lng]),
            )
          ).slice(0, 32);
        const place = {
          id,
          name: b.name.trim(),
          address: b.city.trim(),
          lat: b.lat,
          lng: b.lng,
          region: "other",
          themes: [],
        };
        await bucket(env, "places").save(id, JSON.stringify(place), 3650 * DAY);
        return json(place);
      }
      if (path === "/api/presets") {
        if (
          !/^[a-f0-9-]{36}$/.test(b.id) ||
          typeof b.title !== "string" ||
          !b.title.trim() ||
          b.title.length > 80 ||
          !Array.isArray(b.stops) ||
          !b.stops.length ||
          b.stops.length > 10 ||
          !b.stops.every(validId) ||
          !Object.hasOwn(styles, b.opts?.style) ||
          !Object.hasOwn(languages, b.opts?.language) ||
          !Array.isArray(b.opts.themes) ||
          !b.opts.themes.length ||
          !b.opts.themes.every((x) => themes.includes(x))
        )
          return json(
            { error: "Check your tour name, stops and settings." },
            400,
          );
        const places = await Promise.all(
          b.stops.map((id) => getPlace(env, id)),
        );
        if (places.some((p) => !p))
          return json({ error: "Unknown stop." }, 400);
        const breaks = {};
        for (const id of b.stops) {
          const list = b.breaks?.[id];
          if (Array.isArray(list))
            breaks[id] = ["Coffee", "Restroom"].filter((k) => list.includes(k));
        }
        for (const place of places.filter(
          (p) => !Object.hasOwn(catalog.places, p.id),
        ))
          await bucket(env, "places").save(
            place.id,
            JSON.stringify(place),
            3650 * DAY,
          );
        await bucket(env, "shared-presets").putPreset(b.id, {
          title: b.title.trim(),
          places,
          opts: {
            language: b.opts.language,
            style: b.opts.style,
            themes: b.opts.themes,
          },
          breaks,
        });
        return json({ saved: true });
      }
      if (path === "/api/feedback") {
        if (
          !/^[a-f0-9-]{36}$/.test(b.session) ||
          !["finish", "flag", "completed", "skipped"].includes(b.event) ||
          !validId(b.place) ||
          (b.event === "finish" &&
            !(Number.isInteger(b.rating) && b.rating >= 1 && b.rating <= 5))
        )
          return json({ error: "Invalid feedback." }, 400);
        if (!(await budget(env, client, "events", 200, 2000)))
          return json({ error: "Event limit reached." }, 429);
        const e = {
          place: b.place,
          event: b.event,
          rehearsal: b.rehearsal === true,
          rating: b.event === "finish" ? b.rating : null,
          reason: ["fact", "audio", "other"].includes(b.reason)
            ? b.reason
            : null,
          story: /^[0-9a-f]{64}$/.test(b.story || "") ? b.story : null,
          at: new Date().toISOString(),
        };
        if (e.event === "finish" && Array.isArray(b.route)) {
          e.route = b.route.filter(validId).slice(0, 10);
          e.themes = themes.filter((t) =>
            Array.isArray(b.themes) ? b.themes.includes(t) : t === b.theme,
          );
        }
        if (e.event === "flag" && e.story) {
          const record = JSON.parse(
            (await bucket(env, "stories-" + e.story.slice(0, 2)).read(
              e.story,
            )) || "null",
          );
          if (record?.place === e.place) {
            e.question = record.question;
            e.passages =
              Number.isInteger(b.claim) && record.passages[b.claim]
                ? [record.passages[b.claim]]
                : record.passages;
          }
        }
        await bucket(
          env,
          "feedback-" + new Date().toISOString().slice(0, 7),
        ).save(
          [b.session, e.event, e.place, e.story || ""].join("/"),
          JSON.stringify(e),
          90 * DAY,
        );
        return json({ saved: true });
      }
      const selected = b.themes ?? [b.theme];
      if (
        !validId(b.place) ||
        !Object.hasOwn(languages, b.language) ||
        !Object.hasOwn(styles, b.style) ||
        !Array.isArray(selected) ||
        !selected.length ||
        selected.length > themes.length ||
        selected.some((t) => !themes.includes(t)) ||
        typeof b.question !== "string" ||
        b.question.length > 240
      )
        return json(
          { error: "Check your guide settings or shorten your question." },
          400,
        );
      const place = await getPlace(env, b.place);
      if (!place) return json({ error: "Choose a landmark first." }, 400);
      const opts = {
        language: b.language,
        style: b.style,
        themes: themes.filter((t) => selected.includes(t)),
        question: b.question.trim(),
      };
      const id = await hash(
        JSON.stringify([
          opts.style === "kid" ? "family-v2" : "detailed-v1",
          place.id,
          opts,
        ]),
      );
      const value = await bucket(env, "stories-" + id.slice(0, 2)).story(
        id,
        place,
        opts,
        client,
      );
      return value.problem
        ? json({ error: value.problem }, value.status)
        : json(value);
    } catch (e) {
      console.warn("Walk service", path, e.message?.slice(0, 90));
      return json(
        {
          error:
            "The live service could not finish this request. Please try again.",
        },
        503,
      );
    }
  },
};
