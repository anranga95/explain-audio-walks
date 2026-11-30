const icons = {
  Architecture: "🏛️",
  History: "📚",
  Art: "🎨",
  Music: "🎵",
  Food: "🍲",
  "Local stories": "💬",
  Nature: "🌿",
  Environment: "🌎",
  Sustainability: "♻️",
  Politics: "🗳️",
  Sports: "⚽",
};
export const themes = Object.keys(icons);
export function interestTags(selected) {
  return themes
    .map(
      (t) =>
        '<button type="button" data-theme="' +
        t +
        '" aria-pressed="' +
        selected.includes(t) +
        '"><span aria-hidden="true">' +
        icons[t] +
        "</span> " +
        t +
        "</button>",
    )
    .join("");
}
