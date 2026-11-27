import test from "node:test";
import assert from "node:assert/strict";
import {
  computeWordCoverage,
  isWordCoveredByPhrase,
} from "../src/lib/study-utils.js";

test("Japanese coverage recognizes an inflected verb inside a phrase", () => {
  const word = { hanzi: "微笑む" };
  const phrase = { chinese: "写真で彼女は微笑んでいる" };

  assert.equal(isWordCoveredByPhrase(word, phrase, "ja"), true);
  assert.deepEqual(computeWordCoverage([word], [phrase], "ja"), {
    totalWords: 1,
    coveredWordsCount: 1,
    uncoveredWords: [],
    coveragePercent: 100,
  });
});

test("Japanese coverage matches mixed-script katakana verbs", () => {
  assert.equal(
    isWordCoveredByPhrase(
      { hanzi: "シャレる" },
      { chinese: "彼女はいつもシャレている" },
      "ja"
    ),
    true
  );
});

test("Japanese coverage still recognizes literal words", () => {
  assert.equal(
    isWordCoveredByPhrase(
      { hanzi: "写真" },
      { chinese: "写真で彼女は微笑んでいる" },
      "ja"
    ),
    true
  );
});

test("Mandarin coverage remains literal", () => {
  assert.equal(
    isWordCoveredByPhrase({ hanzi: "微笑む" }, { chinese: "微笑んでいる" }, "zh"),
    false
  );
});
