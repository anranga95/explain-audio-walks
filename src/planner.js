import { interestTags } from "./interests.js";
export function planTour({
  modal,
  places,
  themes,
  previous,
  commit,
  otherCity,
  esc,
}) {
  const formState = previous || {
    region: "tana",
    start: "",
    must: "",
    themes: ["History", "Architecture"],
    minutes: 45,
    count: 0,
  };
  const draft = structuredClone(formState);
  const field = (id) => document.getElementById(id);
  const available = () => places.filter((p) => p.region === draft.region);
  const opts = (rows) =>
    rows
      .map(
        ([v, label]) => '<option value="' + v + '">' + esc(label) + "</option>",
      )
      .join("");
  function display() {
    const pool = available();
    modal(
      "Plan your tour",
      '<form id="trip-form" class="form-stack"><label for="area">Destination</label><select id="area">' +
        opts([
          ["tana", "Antananarivo, Madagascar"],
          ["bombay", "Mumbai (Bombay), India"],
          ["loop", "Chicago Loop"],
          ...(draft.city ? [["other", draft.city]] : []),
          ["choose-city", "Another city…"],
        ]) +
        '</select><label for="origin-stop">Starting point</label><select id="origin-stop">' +
        opts([
          ["", "Suggest a starting point"],
          ...pool.map((p) => [p.id, p.name]),
        ]) +
        '</select><fieldset class="trip-interests"><legend>What interests you?</legend><div>' +
        interestTags(draft.themes) +
        '</div></fieldset><label for="must-stop">Must-see landmark</label><select id="must-stop">' +
        opts([["", "No preference"], ...pool.map((p) => [p.id, p.name])]) +
        '</select><div class="trip-pair"><label>Time to explore<select id="minutes">' +
        opts([
          [30, "30 minutes"],
          [45, "45 minutes"],
          [60, "1 hour"],
          [120, "2 hours"],
        ]) +
        '</select></label><label>Stops<select id="count">' +
        opts([
          [0, "Suggest for me"],
          ...pool.slice(0, 10).map((_, i) => [i + 1, i + 1]),
        ]) +
        "</select></label></div>" +
        (draft.region === "other"
          ? '<div class="suggested-stops" aria-live="polite"><b>Your suggested walk</b><p id="suggested-names"></p></div><button class="primary" type="submit" value="start">Start suggested walk</button><button class="secondary" type="submit">Review route</button>'
          : '<button class="primary">Suggest my route</button>') +
        '<button class="secondary" id="manual" type="button">Choose my own stops</button>' +
        "</form>",
    );
    function preview() {
      if (field("suggested-names"))
        field("suggested-names").textContent =
          (draft.sparse
            ? "No nearby landmarks returned. Start from the city centre and add a stop. "
            : "") +
          suggest(false)
            .map((p) => p.name)
            .join(" → ");
    }
    preview();
    for (const [id, key] of [
      ["area", "region"],
      ["origin-stop", "start"],
      ["must-stop", "must"],
      ["minutes", "minutes"],
      ["count", "count"],
    ]) {
      field(id).value = draft[key];
      field(id).onchange = (e) => {
        draft[key] = ["minutes", "count"].includes(key)
          ? Number(e.target.value)
          : e.target.value;
        if (key === "region" && draft.region === "choose-city")
          return otherCity(draft);
        if (key === "region") {
          draft.start = "";
          draft.must = "";
          draft.count = 0;
          display();
        } else preview();
      };
    }
    document.querySelectorAll(".trip-interests button").forEach(
      (b) =>
        (b.onclick = () => {
          const t = b.dataset.theme;
          if (draft.themes.includes(t) && draft.themes.length === 1) return;
          draft.themes = draft.themes.includes(t)
            ? draft.themes.filter((x) => x !== t)
            : [...draft.themes, t];
          b.setAttribute("aria-pressed", draft.themes.includes(t));
          preview();
        }),
    );
    field("trip-form").onsubmit = (e) => {
      e.preventDefault();
      if (
        draft.count === 1 &&
        draft.start &&
        draft.must &&
        draft.start !== draft.must
      ) {
        field("count").setCustomValidity(
          "Choose at least two stops to include both landmarks.",
        );
        field("count").reportValidity();
        field("count").setCustomValidity("");
        return;
      }
      finish(false, e.submitter?.value === "start");
    };
    field("manual").onclick = () => {
      if (!draft.start) {
        modal(
          "Choose your first stop",
          '<div class="browse-list">' +
            available()
              .map(
                (p) =>
                  '<button class="result" data-first="' +
                  p.id +
                  '"><b>' +
                  esc(p.name) +
                  "</b></button>",
              )
              .join("") +
            "</div>",
        );
        document.querySelectorAll("[data-first]").forEach(
          (b) =>
            (b.onclick = () => {
              draft.start = b.dataset.first;
              finish(true);
            }),
        );
        return;
      }
      finish(true);
    };
  }
  function matches(p, t) {
    return (
      p.themes?.includes(t.toLowerCase()) ||
      (t === "Local stories" && p.themes?.includes("quirky facts"))
    );
  }
  function finish(manual, autoplay = false) {
    commit(draft, suggest(manual), manual, autoplay);
  }
  function suggest(manual) {
    const pool = available();
    const ranked = pool.slice().sort((a, b) => score(b) - score(a));
    function score(p) {
      return draft.themes.filter((t) => matches(p, t)).length;
    }
    const must = pool.find((p) => p.id === draft.must);
    const stops = [pool.find((p) => p.id === draft.start) || must || ranked[0]];
    if (must && !stops.includes(must)) stops.push(must);
    const limit = manual
      ? 1
      : draft.count || Math.min(6, Math.max(2, Math.floor(draft.minutes / 14)));
    while (stops.length < Math.min(limit, pool.length)) {
      const last = stops.at(-1);
      const weight = (p) =>
        score(p) -
        55 *
          Math.hypot(
            p.lat - last.lat,
            (p.lng - last.lng) * Math.cos((last.lat * Math.PI) / 180),
          );
      stops.push(
        ranked
          .filter((p) => !stops.includes(p))
          .sort((a, b) => weight(b) - weight(a))[0],
      );
    }
    return stops;
  }
  display();
}
