import test from "node:test";
import assert from "node:assert/strict";
import {
  deinflectJapanese,
  matchesRequiredPartOfSpeech,
} from "../src/lib/japanese-deinflector.mjs";

function findCandidate(surface, dictionaryForm, expectedPos) {
  return deinflectJapanese(surface).find(
    (candidate) =>
      candidate.form === dictionaryForm &&
      candidate.requiredPos.some((pos) => pos.startsWith(expectedPos))
  );
}

const godanTeFormCases = [
  ["買って", "買う", "v5u"],
  ["待って", "待つ", "v5t"],
  ["取って", "取る", "v5r"],
  ["読んで", "読む", "v5m"],
  ["遊んで", "遊ぶ", "v5b"],
  ["死んで", "死ぬ", "v5n"],
  ["書いて", "書く", "v5k"],
  ["泳いで", "泳ぐ", "v5g"],
  ["話して", "話す", "v5s"],
];

for (const [surface, dictionaryForm, pos] of godanTeFormCases) {
  test(`${surface} is deinflected to ${dictionaryForm}`, () => {
    const candidate = findCandidate(surface, dictionaryForm, pos);
    assert.ok(candidate);
    assert.ok(candidate.conjugations.includes("forma て"));
  });
}

test("ichidan and irregular te-forms are supported", () => {
  assert.ok(findCandidate("食べて", "食べる", "v1"));
  assert.ok(findCandidate("して", "する", "vs"));
  assert.ok(findCandidate("来て", "来る", "vk"));
});

test("なぞってく expands the colloquial Vていく contraction", () => {
  const candidate = findCandidate("なぞってく", "なぞる", "v5r");
  assert.ok(candidate);
  assert.deepEqual(candidate.auxiliaries, [
    {
      dictionaryForm: "いく",
      surface: "く",
      construction: "Vていく",
      contracted: true,
    },
  ]);
  assert.ok(candidate.conjugations.includes("auxiliar Vていく (contracao coloquial)"));
});

test("common colloquial auxiliary contractions are expanded", () => {
  assert.equal(findCandidate("やってる", "やる", "v5r")?.auxiliaries[0].dictionaryForm, "いる");
  assert.equal(findCandidate("読んどく", "読む", "v5m")?.auxiliaries[0].dictionaryForm, "おく");
  assert.equal(findCandidate("食べちゃう", "食べる", "v1")?.auxiliaries[0].dictionaryForm, "しまう");
});

test("negative, polite, potential, passive and causative forms are supported", () => {
  assert.ok(findCandidate("書かなかった", "書く", "v5"));
  assert.ok(findCandidate("なぞりました", "なぞる", "v5"));
  assert.ok(findCandidate("なぞれる", "なぞる", "v5"));
  assert.ok(findCandidate("なぞられる", "なぞる", "v5"));
  assert.ok(findCandidate("なぞらせる", "なぞる", "v5"));
});

test("godan imperative forms are supported", () => {
  const candidate = findCandidate("咲け", "咲く", "v5");
  assert.ok(candidate);
  assert.ok(candidate.conjugations.includes("imperativo"));
  assert.ok(findCandidate("読め", "読む", "v5"));
  assert.ok(findCandidate("話せ", "話す", "v5"));
});

test("isolated ichidan stems are supported", () => {
  const candidate = findCandidate("奏で", "奏でる", "v1");
  assert.ok(candidate);
  assert.ok(candidate.conjugations.includes("radical/forma continuativa"));
  assert.ok(findCandidate("食べ", "食べる", "v1"));
});

test("i-adjective inflections are supported", () => {
  assert.ok(findCandidate("高かった", "高い", "adj-i"));
  assert.ok(findCandidate("高くない", "高い", "adj-i"));
  assert.ok(findCandidate("高くて", "高い", "adj-i"));
});

test("kanji spellings of the negative auxiliary are normalized", () => {
  assert.ok(findCandidate("ふさわしく無い", "ふさわしい", "adj-i"));
  assert.ok(findCandidate("ふさわしく無かった", "ふさわしい", "adj-i"));
});

test("katakana inflections are normalized before deinflection", () => {
  const candidate = deinflectJapanese("ウカレタ").find(
    (item) => item.form === "うかれる" && item.conjugations.includes("passado")
  );
  assert.ok(candidate);
});

test("part-of-speech requirements validate JMdict tags", () => {
  assert.equal(matchesRequiredPartOfSpeech(["v5r", "vt"], ["v5r"]), true);
  assert.equal(matchesRequiredPartOfSpeech(["v5u", "vt"], ["v5r"]), false);
  assert.equal(matchesRequiredPartOfSpeech(["v5r-i"], ["v5r"]), true);
});
