import { themes, interestTags } from "./interests.js";
import "./style.css";
import { planTour } from "./planner.js";
let preferences = null,
  presetId = null;
let breaks = {},
  presetStarted = false,
  lastSnapshot = "",
  saveQueue = Promise.resolve();
function presetSnapshot() {
  return JSON.stringify({
    id: presetId,
    title: state.title,
    stops: state.stops.map((p) => p.id),
    opts: state.opts,
    breaks,
  });
}
function persistPreset() {
  if (!presetId || !presetStarted) return;
  const snapshot = presetSnapshot();
  if (snapshot === lastSnapshot) return;
  lastSnapshot = snapshot;
  $("#save-status").textContent = "Saving to the shared preset library…";
  $("#retry-save").hidden = true;
  saveQueue = saveQueue.then(async () => {
    try {
      await request("/api/presets", JSON.parse(snapshot));
      if (snapshot === lastSnapshot)
        $("#save-status").textContent = "Saved to the shared preset library.";
    } catch {
      if (snapshot === lastSnapshot) {
        lastSnapshot = "";
        $("#save-status").textContent = "Couldn’t save this preset.";
        $("#retry-save").hidden = false;
      }
    }
  });
}
function breakLinks(place) {
  return (breaks[place.id] || [])
    .map((kind) => {
      const query = kind === "Coffee" ? "cafes" : "public restrooms";
      const url =
        "https://www.google.com/maps/search/" +
        encodeURIComponent(query) +
        "/@" +
        place.lat +
        "," +
        place.lng +
        ",16z";
      return (
        '<div class="break-line">' +
        esc(kind) +
        ' break after this stop · <a href="' +
        url +
        '" target="_blank" rel="noopener">Find nearby</a></div>'
      );
    })
    .join("");
}
import { walkingMap } from "./map.js";
import catalog from "./catalog.json";

const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icons = {
  play: '<path d="m8 5 11 7-11 7z" fill="currentColor" stroke="none"/>',
  settings:
    '<path d="M3 7h8m5 0h5M3 17h3m5 0h10"/><circle cx="13" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  walk: '<circle cx="15" cy="4" r="2"/><path d="m7 13 3-5 4 1 2 4 4 1M12 10l-2 6-4 5m5-6 4 2 2 5"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
};
const ic = (name, size = 18) =>
  '<svg aria-hidden="true" width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
  icons[name] +
  "</svg>";
const state = {
  stops: [catalog.places.chapel],
  index: 0,
  circuit: true,
  title: "The chapel walk",
  intro:
    "Walk around Rockefeller Chapel, then follow your curiosity into the neighborhood.",
  running: false,
  session: crypto.randomUUID(),
  opts: { themes: ["Architecture"], language: "en", style: "warm" },
  record: null,
  token: 0,
  stats: null,
  completed: new Set(),
  skipped: new Set(),
};
const languages = { en: "English", es: "Español", fr: "Français" },
  styles = {
    warm: "American local guide",
    sport: "American sports commentator",
    wildlife: "British wildlife documentary",
    kid: "American family storyteller",
  };
let audio = null,
  audioURL = null,
  fetchingAudio = false,
  searchRun = 0;
const player = $("#listening"),
  dialog = $("#dialog");
function notify(s) {
  $("#toast").textContent = s;
  $("#toast").classList.add("visible");
  clearTimeout(notify.timer);
  notify.timer = setTimeout(
    () => $("#toast").classList.remove("visible"),
    3300,
  );
}
function modal(title, body) {
  $("#dialog-title").textContent = title;
  $("#dialog-body").innerHTML = body;
  if (!dialog.open) dialog.showModal();
}
$("#close").onclick = () => dialog.close();
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) dialog.close();
});
async function request(path, body) {
  const r = await fetch(
    path,
    body === undefined
      ? {}
      : {
          signal: AbortSignal.timeout(path === "/api/story" ? 85000 : 12000),
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const d = await r.json();
  if (!r.ok) throw Error(d.error || "Please try again.");
  return d;
}
function feedback(event, extra = {}) {
  return request("/api/feedback", {
    event,
    session: state.session,
    place: state.stops[state.index].id,
    story: state.record?.id,
    rehearsal: new URLSearchParams(location.search).has("rehearsal"),
    ...(event === "finish"
      ? { route: state.stops.map((p) => p.id), themes: state.opts.themes }
      : {}),
    ...extra,
  });
}
function quietEvent(event) {
  feedback(event).catch(() => {});
}
let map;
function ensureMap() {
  if (map) return;
  map = walkingMap(
    (i) => select(i),
    (s) => {
      state.stats = s;
      metadata();
    },
  );
}
function metadata() {
  const s = state.stats,
    n = state.stops.length;
  const items = [n + " " + (n === 1 ? "stop" : "stops")];
  if (s?.ready && s.metres > 10 && !s.unrouted) {
    items.push(
      (s.metres / 1609.344).toFixed(1) + " mi",
      "~" + Math.max(1, Math.round(s.metres / 75)) + " min walking",
    );
  } else if (state.circuit && n === 1) items.push("Campus loop");
  else if (["tana", "bombay"].includes(state.stops[0].region) && n > 1)
    items.push("Dotted line shows stop order");
  else if (s?.unrouted && n > 1) items.push("Open directions for walking time");
  $("#walk-meta").innerHTML = ic("walk", 15) + items.map(esc).join("<i>·</i>");
}
$("#retry-save").onclick = persistPreset;
$("#tour-name").onchange = () => {
  state.title = $("#tour-name").value.trim() || state.title;
  $("#tour-name").value = state.title;
  renderPlan(false);
};
function renderPlan(fit = true) {
  $("#preset-name").hidden = !preferences;
  if (preferences && document.activeElement !== $("#tour-name"))
    $("#tour-name").value = state.title;
  persistPreset();
  document
    .querySelector(".walk-cover")
    .classList.toggle("alternate", !state.circuit);
  const dest = state.stops[state.index],
    prev = state.stops[state.index - 1];
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  url.searchParams.set("travelmode", "walking");
  url.searchParams.set("destination", dest.lat + "," + dest.lng);
  if (prev) url.searchParams.set("origin", prev.lat + "," + prev.lng);
  $("#directions").href = url.href;
  $("#walk-title").innerHTML = esc(state.title) + "<span>.</span>";
  $("#intro").textContent = state.intro;
  $("#place-area").textContent =
    state.stops[0].region === "other"
      ? state.stops[0].address
      : state.stops[0].region === "bombay"
        ? "Mumbai, India"
        : state.stops[0].region === "tana"
          ? "Antananarivo, Madagascar"
          : state.stops[0].region === "loop"
            ? "Chicago Loop"
            : state.stops[0].region === "campus"
              ? "Hyde Park, Chicago"
              : "Chicago, Illinois";
  $("#stops").innerHTML = state.stops
    .map(
      (p, i) =>
        '<div class="stop-row ' +
        (i === state.index ? "current" : "") +
        '"><button class="stop-main" data-stop="' +
        i +
        '"><span class="num">' +
        (i + 1) +
        "</span><span><b>" +
        esc(p.name) +
        "</b><small>" +
        esc(p.region === "tana" ? p.themes.join(" · ") : p.address) +
        "</small></span></button>" +
        (preferences && !state.running && state.stops.length > 1
          ? [-1, 1]
              .map(
                (step) =>
                  '<button class="order" data-from="' +
                  i +
                  '" data-step="' +
                  step +
                  '" aria-label="Move ' +
                  esc(p.name) +
                  (step < 0 ? " earlier" : " later") +
                  '" ' +
                  (i + step < 0 || i + step >= state.stops.length
                    ? "disabled"
                    : "") +
                  ">" +
                  (step < 0 ? "↑" : "↓") +
                  "</button>",
              )
              .join("")
          : "") +
        (state.stops.length > 1
          ? '<button class="remove" aria-label="Remove ' +
            esc(p.name) +
            '" data-remove="' +
            i +
            '">×</button>'
          : "") +
        "</div>" +
        breakLinks(p),
    )
    .join("");
  $("#extend").hidden =
    state.stops.some((p) => p.id === "obama") || !state.circuit;
  $("#settings").classList.toggle("show-label", Boolean(preferences));
  $("#start").innerHTML =
    ic("play") + (state.running ? "Return to guide" : "Start audio walk");
  $("#settings").innerHTML =
    ic("settings", 21) + (preferences ? "Narration" : "");
  $("#settings-label").textContent = [
    state.opts.themes.join(" + "),
    languages[state.opts.language],
    styles[state.opts.style] + " voice",
  ].join("  ·  ");
  $("#stops")
    .querySelectorAll("[data-stop]")
    .forEach((b) => (b.onclick = () => select(+b.dataset.stop)));
  $("#stops")
    .querySelectorAll("[data-remove]")
    .forEach((b) => (b.onclick = () => removeStop(+b.dataset.remove)));
  $("#revise").hidden =
    !preferences ||
    (preferences.region === "other" && !preferences.nearby) ||
    state.running;
  $("#stops")
    .querySelectorAll(".order")
    .forEach(
      (b) =>
        (b.onclick = () => {
          const i = Number(b.dataset.from),
            j = i + Number(b.dataset.step);
          [state.stops[i], state.stops[j]] = [state.stops[j], state.stops[i]];
          state.index = 0;
          renderPlan();
        }),
    );
  renderInterests();
  ensureMap();
  map.show(state.stops, state.index, state.circuit, fit);
  metadata();
}
function clearSound() {
  if (audio) {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    audio = null;
  }
  if (audioURL) {
    URL.revokeObjectURL(audioURL);
    audioURL = null;
  }
  fetchingAudio = false;
}
function select(index) {
  if (index === state.index && state.running) {
    player.scrollIntoView({ behavior: "smooth" });
    return;
  }
  state.index = index;
  renderPlan(false);
  if (state.running) loadStory("", false);
}
function removeStop(i) {
  if (state.stops.length <= 1) return;
  const was = state.stops[state.index];
  state.stops.splice(i, 1);
  state.index = Math.max(0, state.stops.indexOf(was));
  if (!state.stops.some((p) => p.id === "chapel")) {
    state.circuit = false;
    if (state.title === "The chapel walk") state.title = "Your Chicago walk";
    state.intro =
      "Explore the landmarks on your route with a personal audio guide.";
  }
  renderPlan();
  if (state.running && state.stops[state.index] !== was) loadStory("", false);
}
function addStop(p) {
  if (state.stops.some((s) => s.id === p.id)) {
    notify("This stop is already on your walk.");
    return;
  }
  if (state.stops.length >= 10) {
    notify("A walk can include up to ten stops.");
    return;
  }
  state.stops.push(p);
  dialog.close();
  renderPlan();
  if (state.running) playerHeading();
  notify("Added " + p.name);
}
$("#extend").onclick = () => addStop(catalog.places.obama);
$("#fit").onclick = () => map.fit();
function openPicker(first = false) {
  const region = state.stops[0].region;
  const tana = !first && ["tana", "bombay"].includes(region);
  const anchor = state.stops[state.index];
  modal(
    first ? "Choose your first stop" : "Add a stop",
    '<form id="search-form" class="search-form"><label for="place-search">Find a place in ' +
      (region === "other"
        ? esc(anchor.address)
        : region === "bombay"
          ? "Mumbai"
          : tana
            ? "Antananarivo"
            : "Chicago") +
      '</label><div><input id="place-search" required minlength="3" maxlength="90" placeholder="Landmark name" autocomplete="off"><button class="secondary">Search</button></div></form><div class="results" id="results"></div><section id="break-menu"><h3>Break after this stop</h3><small></small><div></div></section>',
  );
  if (region === "other") {
    const button = document.createElement("button");
    button.className = "secondary";
    button.textContent = "Search for a landmark or address";
    $("#search-form").replaceWith(button);
    button.onclick = () => enterLandmark(anchor.address);
  }
  const results = $("#results"),
    field = $("#place-search");
  $("#break-menu small").textContent = anchor.name;
  for (const kind of ["Coffee", "Restroom"]) {
    const button = document.createElement("button");
    button.className = "secondary";
    button.textContent = kind + " break";
    const selected = breaks[anchor.id] || [];
    button.setAttribute("aria-pressed", selected.includes(kind));
    button.onclick = () => {
      breaks[anchor.id] = selected.includes(kind)
        ? selected.filter((k) => k !== kind)
        : [...selected, kind];
      dialog.close();
      renderPlan(false);
      notify(
        selected.includes(kind)
          ? "Break removed"
          : "Break added after " + anchor.name,
      );
    };
    $("#break-menu div").append(button);
  }
  if (region === "other") {
    const rest = (preferences?.nearby || []).filter(
      (p) => !state.stops.some((s) => s.id === p.id),
    );
    if (rest.length) options(rest.slice(0, 6));
    return;
  }
  function options(list) {
    results.innerHTML = list.length
      ? list
          .map(
            (p, i) =>
              '<button class="result" data-i="' +
              i +
              '"><b>' +
              esc(p.name) +
              "</b><small>" +
              esc(p.address) +
              "</small></button>",
          )
          .join("")
      : "<p>No more matching landmarks. Try another name.</p>";
    results.querySelectorAll("button").forEach(
      (b) =>
        (b.onclick = () => {
          const chosen = list[+b.dataset.i];
          if (first)
            replaceWalk(
              [chosen],
              "Your Chicago walk",
              "Choose the places you want to visit and ask about what catches your eye.",
              false,
            );
          else addStop(chosen);
        }),
    );
  }
  const local = () =>
    Object.values(catalog.places).filter(
      (p) =>
        (tana ? p.region === region : !["tana", "bombay"].includes(p.region)) &&
        (first || !state.stops.some((s) => p.id === s.id)) &&
        [p.name, ...(p.aliases || [])].some((x) =>
          x.toLowerCase().includes(field.value.trim().toLowerCase()),
        ),
    );
  const distance = (p) =>
    Math.hypot(
      p.lat - anchor.lat,
      (p.lng - anchor.lng) * Math.cos((anchor.lat * Math.PI) / 180),
    );
  options(
    local()
      .sort((a, b) => distance(a) - distance(b))
      .slice(0, 6),
  );
  field.oninput = () => {
    searchRun++;
    const l = local().slice(0, 5);
    if (l.length || tana) options(l);
    else results.textContent = "Press Search to look beyond the collection.";
  };
  $("#search-form").onsubmit = async (e) => {
    e.preventDefault();
    if (tana) return options(local());
    const token = ++searchRun;
    results.textContent = "Finding the landmark…";
    try {
      const d = await request(
        "/api/places?q=" + encodeURIComponent(field.value.trim()),
      );
      if (token === searchRun) options(d.places);
    } catch (err) {
      if (token === searchRun) results.textContent = err.message;
    }
  };
  field.focus();
}
$("#add").onclick = () => openPicker(false);
$("#settings").onclick = () => {
  const choices = (id, label, values, active) =>
    '<label for="' +
    id +
    '">' +
    label +
    '</label><select id="' +
    id +
    '">' +
    Object.entries(values)
      .map(
        ([value, name]) =>
          '<option value="' +
          esc(value) +
          '" ' +
          (value === active ? "selected" : "") +
          ">" +
          esc(name) +
          "</option>",
      )
      .join("") +
    "</select>";
  modal(
    "Your guide",
    '<form id="guide-form" class="form-stack">' +
      choices(
        "language",
        "Narration language",
        languages,
        state.opts.language,
      ) +
      choices("style", "Narrator", styles, state.opts.style) +
      '<button type="button" id="sample" class="secondary">Preview voice</button><div id="sample-player"></div><button class="primary">Save settings</button></form>',
  );
  let preview = null,
    serial = 0;
  function stopPreview() {
    serial++;
    if (preview) {
      preview.pause();
      preview.removeAttribute("src");
      preview.load();
      preview = null;
    }
    $("#sample-player")?.replaceChildren();
  }
  dialog.addEventListener("close", stopPreview, { once: true });
  for (const id of ["#language", "#style"]) $(id).onchange = stopPreview;
  $("#sample").onclick = () => {
    stopPreview();
    const n = serial;
    const lane = $("#sample-player");
    preview = new Audio(
      "/voices/" + $("#style").value + "-" + $("#language").value + ".mp3",
    );
    preview.controls = true;
    lane.replaceChildren(preview);
    preview.onerror = () => {
      if (serial === n)
        lane.textContent = "Voice preview is temporarily unavailable.";
    };
    preview.play().catch(() => {});
  };
  $("#guide-form").onsubmit = (e) => {
    e.preventDefault();
    const before = JSON.stringify(state.opts);
    state.opts = {
      themes: state.opts.themes,
      language: $("#language").value,
      style: $("#style").value,
    };
    dialog.close();
    renderPlan(false);
    if (state.running && before !== JSON.stringify(state.opts))
      loadStory("", false);
  };
};
function replaceWalk(
  stops,
  title,
  intro,
  circuit,
  prefs = null,
  savedBreaks = {},
  existingId = null,
  alreadySaved = false,
) {
  breaks = structuredClone(savedBreaks);
  lastSnapshot = "";
  presetStarted = alreadySaved;
  presetId = existingId || (prefs ? crypto.randomUUID() : null);
  $("#save-status").textContent =
    "Starting this walk saves it to everyone’s preset library.";
  $("#retry-save").hidden = true;
  preferences = prefs;
  $("#home").hidden = true;
  $(".workspace").hidden = false;
  $("#browse").hidden = false;
  state.token++;
  clearSound();
  state.stops = stops;
  state.index = 0;
  state.circuit = circuit;
  state.title = title;
  state.intro = intro;
  if (alreadySaved) {
    lastSnapshot = presetSnapshot();
    $("#save-status").textContent = "Saved to the shared preset library.";
  }
  state.running = false;
  state.record = null;
  state.session = crypto.randomUUID();
  state.completed.clear();
  state.skipped.clear();
  player.hidden = true;
  dialog.close();
  renderPlan();
}
$("#browse").onclick = () => {
  const walks = [
    { name: "The chapel walk", stops: ["chapel"], themes: ["Campus loop"] },
    ...catalog.walks,
  ];
  modal(
    "Browse walks",
    '<button class="secondary" id="custom-walk">Build my own walk</button> <button id="shared-walks" class="secondary">Preset library</button><div class="browse-list">' +
      walks
        .map(
          (w, i) =>
            '<button class="result" data-i="' +
            i +
            '"><b>' +
            esc(w.name) +
            "</b><small>" +
            esc(w.themes.join(" · ")) +
            " · " +
            w.stops.length +
            " " +
            (w.stops.length === 1 ? "stop" : "stops") +
            "</small></button>",
        )
        .join("") +
      "</div>",
  );
  $("#shared-walks").onclick = chooseRecorded;
  $("#custom-walk").onclick = () => buildTour();
  dialog.querySelectorAll("[data-i]").forEach(
    (b) =>
      (b.onclick = () => {
        const i = +b.dataset.i,
          w = walks[i];
        replaceWalk(
          w.stops.map((k) => catalog.places[k]),
          w.name,
          i
            ? "A Chicago audio walk you can edit and make your own."
            : "Walk around Rockefeller Chapel, then follow your curiosity into the neighborhood.",
          i === 0,
        );
      }),
  );
};
const readyWalks = [
  {
    title: "UChicago campus orientation",
    stops: ["chapel", "bond", "obama"],
    intro: "From the campus chapels to Jackson Park.",
  },
  {
    title: "Two campus chapels",
    stops: ["chapel", "bond"],
    intro:
      "Trace the stonework, stained glass and family memorials of two neighboring chapels.",
  },
  {
    title: "Art from campus to Jackson Park",
    stops: ["chapel", "obama"],
    intro:
      "Follow the work of mosaicists, muralists and sculptors from Rockefeller Chapel to the library in Jackson Park.",
  },
];
async function chooseRecorded() {
  modal(
    "Pre-generated tours",
    '<div class="browse-list">' +
      readyWalks
        .map(
          (w, i) =>
            '<button class="result" data-ready="' +
            i +
            '"><b>' +
            esc(w.title) +
            "</b><small>" +
            esc(w.stops.map((k) => catalog.places[k].name).join(" · ")) +
            "</small></button>",
        )
        .join("") +
      "</div>",
  );
  const library = document.createElement("div");
  library.className = "browse-list";
  library.textContent = "Loading shared tours…";
  $("#dialog-body").append(library);
  async function list() {
    try {
      await saveQueue;
      const shared = await request("/api/presets");
      library.replaceChildren();
      if (shared.length) {
        const label = document.createElement("h3");
        label.textContent = "Community tours";
        library.append(label);
      }
      for (const tour of shared) {
        const button = document.createElement("button");
        button.className = "result";
        const title = document.createElement("b"),
          detail = document.createElement("small");
        title.textContent = tour.title;
        detail.textContent = tour.places.map((p) => p.name).join(" · ");
        button.append(title, detail);
        button.onclick = () => {
          state.opts = tour.opts;
          replaceWalk(
            tour.places,
            tour.title,
            "Shared community tour",
            false,
            {
              region: tour.places[0].region || "other",
              themes: tour.opts.themes,
              minutes: 45,
              count: tour.places.length,
              start: "",
              must: "",
            },
            tour.breaks,
            tour.id,
            true,
          );
          $("#start").click();
        };
        library.append(button);
      }
    } catch {
      const retry = document.createElement("button");
      retry.className = "secondary";
      retry.textContent = "Reload shared tours";
      retry.onclick = list;
      library.replaceChildren(retry);
    }
  }
  list();
  dialog.querySelectorAll("[data-ready]").forEach(
    (b) =>
      (b.onclick = () => {
        const w = readyWalks[+b.dataset.ready];
        state.opts = {
          themes: ["History", "Art"],
          language: "en",
          style: "warm",
        };
        replaceWalk(
          w.stops.map((k) => catalog.places[k]),
          w.title,
          w.intro,
          false,
        );
        $("#start").click();
      }),
  );
}
$("#home-recorded").onclick = chooseRecorded;
async function enterLandmark(city = "", draft = null) {
  const { chooseDestination } = await import("./destination.js");
  chooseDestination({
    modal,
    city,
    anchor: city ? state.stops[state.index] : null,
    async commit(candidate, active) {
      if (city) {
        const place = await request("/api/landmarks", candidate);
        if (active()) addStop(place);
        return;
      }
      const query = new URLSearchParams({
        city: candidate.city,
        lat: candidate.lat,
        lng: candidate.lng,
      });
      const { places } = await request("/api/nearby?" + query);
      if (!active()) return;
      const sparse = !places.length && candidate.isCity;
      let start = "";
      if (!candidate.isCity || sparse) {
        const matched = places.find(
          (p) => p.name.toLowerCase() === candidate.name.toLowerCase(),
        );
        if (matched) start = matched.id;
        else {
          const p = await request("/api/landmarks", candidate);
          places.unshift(p);
          start = p.id;
        }
      }
      if (active())
        buildTour(
          {
            ...draft,
            region: "other",
            city: candidate.city,
            nearby: places,
            sparse,
            start,
            must: "",
            count: Math.min(draft.count, places.length),
          },
          true,
        );
    },
  });
}
function buildTour(previous = null, fresh = false) {
  planTour({
    modal,
    places: [...Object.values(catalog.places), ...(previous?.nearby || [])],
    esc,
    otherCity: (selected) => enterLandmark("", selected),
    themes,
    previous,
    commit(draft, stops, manual, autoplay) {
      state.opts = {
        themes: draft.themes,
        language: previous && !fresh ? state.opts.language : "en",
        style: previous && !fresh ? state.opts.style : "warm",
      };
      const city =
        draft.region === "other"
          ? draft.city.split(",")[0]
          : draft.region === "bombay"
            ? "Mumbai"
            : draft.region === "tana"
              ? "Antananarivo"
              : "Chicago";
      replaceWalk(
        stops,
        draft.presetId ? state.title : "Your " + city + " walk",
        "Planned for " +
          draft.minutes +
          " minutes. Adjust your stops and guide before you start.",
        false,
        draft,
        draft.presetId ? breaks : {},
        draft.presetId,
      );
      if (draft.presetId && draft.wasStarted) {
        presetStarted = true;
        persistPreset();
      }
      if (autoplay) $("#start").click();
      else if (manual && stops.length === 1) openPicker();
    },
  });
}
$("#revise").onclick = () =>
  buildTour({
    ...preferences,
    themes: state.opts.themes,
    presetId,
    wasStarted: presetStarted,
  });
$("#home-build").onclick = () => buildTour();
$("#home-demo").onclick = () => {
  state.opts = { themes: ["History", "Art"], language: "en", style: "warm" };
  replaceWalk(
    ["chapel", "bond", "obama"].map((k) => catalog.places[k]),
    "The campus walk",
    "Start at Rockefeller Chapel, visit Bond Chapel, then head east to the library in Jackson Park. Choose the interests you want your guide to follow.",
    true,
  );
};
function renderInterests() {
  const el = $("#interest-list");
  el.innerHTML = interestTags(state.opts.themes);
  el.querySelectorAll("button").forEach(
    (b) =>
      (b.onclick = () => {
        const t = b.dataset.theme;
        const selected = state.opts.themes.includes(t)
          ? state.opts.themes.filter((x) => x !== t)
          : [...state.opts.themes, t];
        if (!selected.length) {
          notify("Choose at least one interest.");
          return;
        }
        state.opts.themes = themes.filter((x) => selected.includes(x));
        if (state.running) {
          state.token++;
          clearSound();
          state.running = false;
          state.record = null;
          player.hidden = true;
        }
        renderPlan(false);
      }),
  );
}
function playerHeading() {
  const p = state.stops[state.index];
  $("#now-at").textContent =
    "Stop " + (state.index + 1) + " of " + state.stops.length;
  $("#stop-title").textContent = p.name;
  $("#next").textContent =
    state.index >= state.stops.length - 1
      ? "Add a stop"
      : "Next stop · " + state.stops[state.index + 1].name;
  $("#prompt").textContent =
    p.id === "chapel"
      ? "Who designed the ceiling mosaics?"
      : p.id === "obama"
        ? "Who appears in the reading-room mural, and why?"
        : "What should I look for here?";
}
function playerFocus() {
  player.hidden = false;
  player.scrollIntoView({ behavior: "smooth", block: "start" });
  player.focus({ preventScroll: true });
}
$("#start").onclick = () => {
  if (!state.running) {
    state.running = true;
    presetStarted = Boolean(preferences);
    renderPlan(false);
    loadStory("", true);
  }
  playerFocus();
};
$("#next").onclick = () => {
  if (state.index >= state.stops.length - 1) {
    $("#add").click();
    return;
  }
  if (!state.completed.has(state.stops[state.index].id)) {
    state.skipped.add(state.stops[state.index].id);
    quietEvent("skipped");
  }
  select(state.index + 1);
};
$("#prompt").onclick = () => {
  $("#question").value = $("#prompt").textContent;
  $("#ask-form").requestSubmit();
};
$("#ask-form").onsubmit = (e) => {
  e.preventDefault();
  const q = $("#question").value.trim();
  if (q) loadStory(q, false);
  else $("#question").focus();
};
function sourceMarkup(record) {
  const refs = [],
    indices = new Map();
  const lines = record.passages.map((p) => {
    const nums = p.sources.map((s) => {
      if (!indices.has(s.url)) {
        refs.push(s);
        indices.set(s.url, refs.length);
      }
      return indices.get(s.url);
    });
    return (
      p.text
        .split(/(\s+)/u)
        .map((part) =>
          part.trim() ? "<span data-word>" + esc(part) + "</span>" : part,
        )
        .join("") +
      "<sup>" +
      Array.from(new Set(nums)).join(",") +
      "</sup>"
    );
  });
  return (
    '<p class="transcript">' +
    lines.join(" ") +
    '</p><details class="sources"><summary>' +
    refs.length +
    " " +
    (refs.length === 1 ? "source" : "sources") +
    "</summary>" +
    refs
      .map(
        (s, i) =>
          '<div><a href="' +
          esc(s.url) +
          '" target="_blank" rel="noopener">' +
          (i + 1) +
          ". " +
          esc(s.title) +
          "</a>" +
          (s.evidence ? "<small>" + esc(s.evidence) + "</small>" : "") +
          "</div>",
      )
      .join("") +
    '</details><p class="provenance">' +
    esc(record.cached ? "Saved from an earlier source lookup" : record.method) +
    "</p>"
  );
}
function complete() {
  state.completed.add(state.stops[state.index].id);
  quietEvent("completed");
}
async function highlightNarration(media, record) {
  const path = record.recording
    ? record.recording + ".json"
    : "/api/timing/" + record.id;
  const cues = await request(path);
  if (media !== audio) return;
  const words = [...document.querySelectorAll("#story [data-word]")];
  if (words.length !== cues.length) return;
  let active = -1,
    frame;
  function sync() {
    const t = media.currentTime;
    const index = media.ended
      ? -1
      : cues.findIndex(([start, end]) => start <= t && t < end);
    if (active !== index) {
      words[active]?.classList.remove("spoken");
      words[index]?.classList.add("spoken");
      active = index;
    }
  }
  function tick() {
    cancelAnimationFrame(frame);
    if (media !== audio) return;
    sync();
    if (!media.paused && !media.ended) frame = requestAnimationFrame(tick);
  }
  for (const event of ["play", "pause", "seeked", "ended"])
    media.addEventListener(event, tick);
  tick();
}
async function prepareAudio(record, token, auto) {
  if (fetchingAudio) return;
  fetchingAudio = true;
  $("#playback").innerHTML = '<div class="working">Preparing narration…</div>';
  try {
    const r = await fetch(record.recording || "/api/audio/" + record.id, {
      signal: AbortSignal.timeout(30000),
    });
    if (!r.ok || !r.headers.get("content-type")?.includes("audio/"))
      throw Error();
    const blob = await r.blob();
    if (token !== state.token) return;
    audioURL = URL.createObjectURL(blob);
    audio = new Audio(audioURL);
    audio.controls = true;
    audio.preload = "auto";
    audio.onended = complete;
    const label = document.createElement("small");
    label.textContent = "ElevenLabs · " + styles[state.opts.style];
    $("#playback").replaceChildren(audio, label);
    highlightNarration(audio, record).catch(() => {});
    if (auto) audio.play().catch(() => {});
  } catch {
    if (token === state.token) {
      $("#playback").innerHTML =
        '<p>ElevenLabs audio is temporarily unavailable. You can read the story below.</p><button class="secondary" id="retry-audio">Retry narration</button>';
      $("#retry-audio").onclick = () => prepareAudio(record, token, true);
      if (!record.recording && canUseRecording(state.stops[state.index], "")) {
        const alternate = document.createElement("button");
        alternate.className = "secondary";
        alternate.textContent = "Play recorded stop guide";
        alternate.onclick = async () => {
          const saved = await campusRecording(
            state.stops[state.index],
            state.opts.style,
          );
          if (token !== state.token) return;
          state.record = saved;
          $("#question").value = "";
          $("#story").innerHTML = sourceMarkup(saved);
          await prepareAudio(saved, token, true);
        };
        $("#playback").append(alternate);
      }
    }
  } finally {
    if (token === state.token) fetchingAudio = false;
  }
}
function canUseRecording(place, question) {
  return (
    !question &&
    ["chapel", "bond", "obama"].includes(place.id) &&
    state.opts.language === "en"
  );
}
async function campusRecording(place, style) {
  const d = await request("/tours/" + place.id + ".json");
  return {
    ...d,
    recording:
      "/tours/" + place.id + (style === "warm" ? "" : "-" + style) + ".mp3",
  };
}
async function loadStory(question, auto) {
  const token = ++state.token;
  clearSound();
  state.record = null;
  player.hidden = false;
  playerHeading();
  $("#question").value = question;
  $("#playback").innerHTML =
    '<div class="working" role="status">Looking up sources…</div>';
  $("#story").innerHTML = "";
  $("#ask").disabled = true;
  const p = state.stops[state.index];
  try {
    const useRecorded =
      !question &&
      ["chapel", "bond", "obama"].includes(p.id) &&
      state.opts.themes.join() === "History,Art" &&
      state.opts.language === "en";
    const d = useRecorded
      ? await campusRecording(p, state.opts.style)
      : await request("/api/story", {
          place: p.id,
          question,
          ...state.opts,
        });
    if (token !== state.token) return;
    if (d.unanswered && canUseRecording(p, question))
      throw Error("No introduction was available from the live lookup.");
    if (d.unanswered) {
      $("#playback").textContent = "";
      $("#story").innerHTML =
        '<p class="transcript">I couldn’t find a reliable source for that detail. Try a more specific question about this landmark.</p><small>Your question was saved for source review.</small>';
      return;
    }
    state.record = d;
    $("#story").innerHTML = sourceMarkup(d);
    await prepareAudio(d, token, auto);
  } catch (err) {
    if (token !== state.token) return;
    if (canUseRecording(p, question)) {
      try {
        const saved = await campusRecording(p, state.opts.style);
        saved.method =
          "Recorded campus guide · live personalization unavailable";
        if (token !== state.token) return;
        state.record = saved;
        $("#story").innerHTML = sourceMarkup(saved);
        await prepareAudio(saved, token, auto);
        return;
      } catch {}
    }
    $("#playback").textContent = "";
    $("#story").innerHTML =
      "<p>" +
      esc(
        err.name === "TimeoutError"
          ? "The lookup is taking longer than expected. Please try again."
          : err.message,
      ) +
      (presetStarted &&
      $("#save-status").textContent === "Saved to the shared preset library."
        ? " Your itinerary is saved."
        : "") +
      '</p><button class="secondary" id="retry">Try again</button>';
    $("#retry").onclick = () => loadStory(question, auto);
    const resume = document.createElement("button");
    resume.className = "secondary";
    resume.textContent =
      question && canUseRecording(p, "")
        ? "Play this stop’s recorded guide"
        : "Choose a recorded tour";
    resume.onclick = async () => {
      if (!question || !canUseRecording(p, "")) return chooseRecorded();
      const saved = await campusRecording(p, state.opts.style);
      if (token !== state.token) return;
      state.record = saved;
      $("#question").value = "";
      $("#story").innerHTML = sourceMarkup(saved);
      await prepareAudio(saved, token, true);
    };
    $("#story").append(resume);
  } finally {
    if (token === state.token) $("#ask").disabled = false;
  }
}
$("#flag").onclick = () => {
  modal(
    "Flag an issue",
    '<div class="form-stack"><label for="reason">What needs review?</label><select id="reason"><option value="fact">A factual claim</option><option value="audio">The narration</option><option value="other">Something else</option></select><button id="send-flag" class="primary">Send report</button></div>',
  );
  if (state.record?.passages.length) {
    const label = document.createElement("label");
    label.htmlFor = "claim";
    label.textContent = "Which part?";
    const select = document.createElement("select");
    select.id = "claim";
    select.add(new Option("The whole stop", ""));
    state.record.passages.forEach((p, i) =>
      select.add(new Option(p.text, String(i))),
    );
    $("#send-flag").before(label, select);
  }
  $("#send-flag").onclick = async (e) => {
    e.currentTarget.disabled = true;
    try {
      await feedback("flag", {
        reason: $("#reason").value,
        claim: $("#claim")?.value ? Number($("#claim").value) : null,
      });
      dialog.close();
      notify("Report saved for review.");
    } catch {
      notify("Could not save the report. Try again.");
      $("#send-flag").disabled = false;
    }
  };
};
$("#finish").onclick = () => {
  modal(
    "How was your walk?",
    '<p>Rate this route to help improve future walks.</p><div class="ratings">' +
      [1, 2, 3, 4, 5]
        .map(
          (n) =>
            '<button class="secondary" data-rating="' +
            n +
            '" aria-label="' +
            n +
            ' out of 5">' +
            n +
            "</button>",
        )
        .join("") +
      '</div><p class="rating-scale"><span>Poor</span><span>Excellent</span></p>',
  );
  dialog.querySelectorAll("[data-rating]").forEach(
    (b) =>
      (b.onclick = async () => {
        dialog
          .querySelectorAll("[data-rating]")
          .forEach((x) => (x.disabled = true));
        try {
          await feedback("finish", { rating: +b.dataset.rating });
          state.token++;
          clearSound();
          state.running = false;
          player.hidden = true;
          renderPlan(false);
          modal(
            "Walk complete",
            "<p>Your " +
              b.dataset.rating +
              ' out of 5 rating has been saved.</p><button id="done" class="primary">Back to walk</button>',
          );
          $("#done").onclick = () => dialog.close();
          state.session = crypto.randomUUID();
          state.completed.clear();
          state.skipped.clear();
        } catch {
          dialog
            .querySelectorAll("[data-rating]")
            .forEach((x) => (x.disabled = false));
          notify("Could not save your rating. Try again.");
        }
      }),
  );
};
$("#credits").onclick = () =>
  modal(
    "Map & photo credits",
    '<p>Map geometry, walking paths, and base tiles from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> under the Open Database License. Walking estimates use mapped paths and a pace of 75 metres per minute.</p><p>Rockefeller Chapel photograph by <a href="https://commons.wikimedia.org/wiki/File:Rockefeller_Chapel_by_Matthew_Bisanz.jpg" target="_blank" rel="noopener">Matthew Bisanz</a>, resized and cropped for display, under <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener">CC BY-SA 3.0</a>.</p>',
  );
