import test from "node:test";
import assert from "node:assert/strict";
import { citedPassages, groundPassages } from "../src/research.js";
const doc = {
  title: "University",
  url: "https://example.edu/chapel",
  text: "The chapel mosaics were created by Hildreth Meière. The tower has a spiral staircase.",
};
test("a matching excerpt links to the source selected by the server", () => {
  const [p] = groundPassages(
    [
      {
        text: "Meière designed the mosaics.",
        quote: "THE CHAPEL mosaics were created by Hildreth Meière.",
        source: 0,
      },
    ],
    [doc],
  );
  assert.equal(p.sources[0].url, doc.url);
});
test("drops unknown documents and invented quotations", () => {
  assert.deepEqual(
    groundPassages(
      [
        {
          text: "A.",
          quote: "This is not a sentence in that source.",
          source: 0,
        },
        { text: "B.", quote: doc.text, source: 1 },
      ],
      [doc],
    ),
    [],
  );
});
test("ignores tool chatter, uncited prose, unsafe links, and explicit abstentions", () => {
  const blocks = [
    { type: "text", text: "I will investigate." },
    {
      type: "text",
      text: "An assertion",
      citations: [{ url: "javascript:alert(1)" }],
    },
    { type: "text", text: "NO_EVIDENCE" },
    { type: "tool_use" },
  ];
  assert.deepEqual(citedPassages(blocks), []);
});
test("web citations are attached to the paragraph that produced them", () => {
  const [p] = citedPassages([
    {
      type: "text",
      text: "A sourced detail.",
      citations: [
        {
          url: "https://example.edu/chapel",
          title: "University",
          cited_text: "a detail",
        },
      ],
    },
  ]);
  assert.equal(p.sources[0].title, "University");
  assert.equal(p.text, "A sourced detail.");
});
