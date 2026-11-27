const GODAN_A_TO_U = {
  "わ": "う",
  "か": "く",
  "が": "ぐ",
  "さ": "す",
  "た": "つ",
  "な": "ぬ",
  "ば": "ぶ",
  "ま": "む",
  "ら": "る",
};

const GODAN_I_TO_U = {
  "い": "う",
  "き": "く",
  "ぎ": "ぐ",
  "し": "す",
  "ち": "つ",
  "に": "ぬ",
  "び": "ぶ",
  "み": "む",
  "り": "る",
};

const GODAN_E_TO_U = {
  "え": "う",
  "け": "く",
  "げ": "ぐ",
  "せ": "す",
  "て": "つ",
  "ね": "ぬ",
  "べ": "ぶ",
  "め": "む",
  "れ": "る",
};

const GODAN_O_TO_U = {
  "お": "う",
  "こ": "く",
  "ご": "ぐ",
  "そ": "す",
  "と": "つ",
  "の": "ぬ",
  "ぼ": "ぶ",
  "も": "む",
  "ろ": "る",
};

export function normalizeJapaneseSurface(value) {
  return Array.from(String(value || "").normalize("NFKC"))
    .map((char) => {
      const code = char.charCodeAt(0);
      if (code >= 0x30a1 && code <= 0x30f6) {
        return String.fromCharCode(code - 0x60);
      }
      return char;
    })
    .join("");
}

function replaceLastKana(value, replacements) {
  const characters = Array.from(value);
  const last = characters.at(-1);
  const replacement = replacements[last];
  if (!replacement) return null;
  return `${characters.slice(0, -1).join("")}${replacement}`;
}

function normalizeJapaneseInflectionSurface(value) {
  return normalizeJapaneseSurface(value)
    .replace(/無くなかった$/u, "なくなかった")
    .replace(/無くない$/u, "なくない")
    .replace(/無くて$/u, "なくて")
    .replace(/無かった$/u, "なかった")
    .replace(/無い$/u, "ない");
}

function addCandidate(results, form, requiredPos, label, cost = 1) {
  if (!form) return;
  results.push({ form, requiredPos, label, cost });
}

function addGodanCandidates(results, stem, endings, label) {
  for (const [ending, pos] of endings) {
    addCandidate(results, `${stem}${ending}`, [pos], label);
  }
}

function reverseMasuStem(stem, label) {
  const results = [];
  addCandidate(results, `${stem}る`, ["v1"], label);
  const godan = replaceLastKana(stem, GODAN_I_TO_U);
  if (godan) addCandidate(results, godan, ["v5"], label);
  if (stem === "し") addCandidate(results, "する", ["vs"], label);
  if (stem === "き") addCandidate(results, "くる", ["vk"], label, 1.1);
  if (stem === "来") addCandidate(results, "来る", ["vk"], label);
  return results;
}

function reverseSimpleInflection(surface) {
  const results = [];

  const godanImperative = replaceLastKana(surface, GODAN_E_TO_U);
  if (godanImperative) {
    addCandidate(results, godanImperative, ["v5"], "imperativo");
  }

  if (surface.length > 1) {
    addCandidate(
      results,
      `${surface}る`,
      ["v1"],
      "radical/forma continuativa",
      1.4
    );
  }

  if (surface.endsWith("って")) {
    const stem = surface.slice(0, -2);
    addGodanCandidates(results, stem, [["う", "v5u"], ["つ", "v5t"], ["る", "v5r"]], "forma て");
    addCandidate(results, `${stem}く`, ["v5k"], "forma て (classe especial)", 1.2);
  }
  if (surface.endsWith("んで")) {
    const stem = surface.slice(0, -2);
    addGodanCandidates(results, stem, [["ぬ", "v5n"], ["ぶ", "v5b"], ["む", "v5m"]], "forma て");
  }
  if (surface.endsWith("いて")) {
    addCandidate(results, `${surface.slice(0, -2)}く`, ["v5k"], "forma て");
  }
  if (surface.endsWith("いで")) {
    addCandidate(results, `${surface.slice(0, -2)}ぐ`, ["v5g"], "forma て");
  }
  if (surface.endsWith("して")) {
    addCandidate(results, `${surface.slice(0, -2)}す`, ["v5s"], "forma て");
  }
  if (surface.endsWith("て")) {
    addCandidate(results, `${surface.slice(0, -1)}る`, ["v1"], "forma て", 1.1);
  }
  if (surface === "して") addCandidate(results, "する", ["vs"], "forma て");
  if (surface === "きて") addCandidate(results, "くる", ["vk"], "forma て");
  if (surface === "来て") addCandidate(results, "来る", ["vk"], "forma て");

  if (surface.endsWith("った")) {
    const stem = surface.slice(0, -2);
    addGodanCandidates(results, stem, [["う", "v5u"], ["つ", "v5t"], ["る", "v5r"]], "passado");
    addCandidate(results, `${stem}く`, ["v5k"], "passado (classe especial)", 1.2);
  }
  if (surface.endsWith("んだ")) {
    const stem = surface.slice(0, -2);
    addGodanCandidates(results, stem, [["ぬ", "v5n"], ["ぶ", "v5b"], ["む", "v5m"]], "passado");
  }
  if (surface.endsWith("いた")) addCandidate(results, `${surface.slice(0, -2)}く`, ["v5k"], "passado");
  if (surface.endsWith("いだ")) addCandidate(results, `${surface.slice(0, -2)}ぐ`, ["v5g"], "passado");
  if (surface.endsWith("した")) addCandidate(results, `${surface.slice(0, -2)}す`, ["v5s"], "passado");
  if (surface.endsWith("た")) addCandidate(results, `${surface.slice(0, -1)}る`, ["v1"], "passado", 1.1);
  if (surface === "した") addCandidate(results, "する", ["vs"], "passado");
  if (surface === "きた") addCandidate(results, "くる", ["vk"], "passado");
  if (surface === "来た") addCandidate(results, "来る", ["vk"], "passado");

  if (surface.endsWith("なかった")) {
    const negative = `${surface.slice(0, -4)}ない`;
    addCandidate(results, negative, [], "passado negativo", 0.8);
  }
  if (surface.endsWith("ない")) {
    const stem = surface.slice(0, -2);
    addCandidate(results, `${stem}る`, ["v1"], "negativo", 1.1);
    const godan = replaceLastKana(stem, GODAN_A_TO_U);
    if (godan) addCandidate(results, godan, ["v5"], "negativo");
  }
  if (surface === "しない") addCandidate(results, "する", ["vs"], "negativo");
  if (surface === "こない") addCandidate(results, "くる", ["vk"], "negativo");
  if (surface === "来ない") addCandidate(results, "来る", ["vk"], "negativo");

  const politeEndings = [
    ["ませんでした", "polido negativo passado"],
    ["ました", "polido passado"],
    ["ません", "polido negativo"],
    ["ます", "polido"],
  ];
  for (const [ending, label] of politeEndings) {
    if (surface.endsWith(ending) && surface.length > ending.length) {
      results.push(...reverseMasuStem(surface.slice(0, -ending.length), label));
      break;
    }
  }

  if (surface.endsWith("させられる")) {
    addCandidate(results, `${surface.slice(0, -5)}る`, ["v1"], "causativo passivo", 1.2);
  }
  if (surface.endsWith("させる")) {
    addCandidate(results, `${surface.slice(0, -3)}る`, ["v1"], "causativo");
  }
  if (surface.endsWith("られる")) {
    addCandidate(results, `${surface.slice(0, -3)}る`, ["v1"], "passivo ou potencial");
  }
  if (surface.endsWith("される")) {
    const stem = surface.slice(0, -3);
    const godan = replaceLastKana(stem, GODAN_A_TO_U);
    if (godan) addCandidate(results, godan, ["v5"], "causativo passivo", 1.1);
  }
  if (surface.endsWith("せる")) {
    const stem = surface.slice(0, -2);
    const godan = replaceLastKana(stem, GODAN_A_TO_U);
    if (godan) addCandidate(results, godan, ["v5"], "causativo");
  }
  if (surface.endsWith("れる")) {
    const stem = surface.slice(0, -2);
    const passive = replaceLastKana(stem, GODAN_A_TO_U);
    if (passive) addCandidate(results, passive, ["v5"], "passivo");
    const potential = replaceLastKana(surface.slice(0, -1), GODAN_E_TO_U);
    if (potential) addCandidate(results, potential, ["v5"], "potencial");
  }

  if (surface.endsWith("よう")) addCandidate(results, `${surface.slice(0, -2)}る`, ["v1"], "volitivo", 1.1);
  if (surface.endsWith("う")) {
    const volitional = replaceLastKana(surface.slice(0, -1), GODAN_O_TO_U);
    if (volitional) addCandidate(results, volitional, ["v5"], "volitivo");
  }
  if (surface === "しよう") addCandidate(results, "する", ["vs"], "volitivo");
  if (surface === "こよう") addCandidate(results, "くる", ["vk"], "volitivo");
  if (surface === "来よう") addCandidate(results, "来る", ["vk"], "volitivo");

  if (surface.endsWith("くなかった")) addCandidate(results, `${surface.slice(0, -5)}い`, ["adj-i"], "adjetivo negativo passado");
  if (surface.endsWith("くない")) addCandidate(results, `${surface.slice(0, -3)}い`, ["adj-i"], "adjetivo negativo");
  if (surface.endsWith("かった")) addCandidate(results, `${surface.slice(0, -3)}い`, ["adj-i"], "adjetivo no passado");
  if (surface.endsWith("くて")) addCandidate(results, `${surface.slice(0, -2)}い`, ["adj-i"], "forma て do adjetivo");

  return results;
}

function auxiliaryAnalyses(surface) {
  const analyses = [{ surface, auxiliaries: [], conjugations: [], cost: 0 }];

  function add(mainSurface, dictionaryForm, displayedSurface, construction, label, contracted = false) {
    if (!mainSurface) return;
    analyses.push({
      surface: mainSurface,
      auxiliaries: [{ dictionaryForm, surface: displayedSurface, construction, contracted }],
      conjugations: [label],
      cost: contracted ? 1 : 0.6,
    });
  }

  if (/[てで]いく$/u.test(surface)) add(surface.slice(0, -2), "いく", "いく", "Vていく", "auxiliar Vていく");
  if (/[てで]く$/u.test(surface)) add(surface.slice(0, -1), "いく", "く", "Vていく", "auxiliar Vていく (contracao coloquial)", true);
  if (/[てで]いる$/u.test(surface)) add(surface.slice(0, -2), "いる", "いる", "Vている", "aspecto Vている");
  if (/[てで]る$/u.test(surface)) add(surface.slice(0, -1), "いる", "る", "Vている", "aspecto Vている (contracao coloquial)", true);
  if (/[てで]いた$/u.test(surface)) add(surface.slice(0, -2), "いる", "いた", "Vていた", "aspecto Vている no passado");
  if (/[てで]た$/u.test(surface)) add(surface.slice(0, -1), "いる", "た", "Vていた", "aspecto Vている no passado (contracao coloquial)", true);
  if (surface.endsWith("とく")) add(`${surface.slice(0, -2)}て`, "おく", "とく", "Vておく", "auxiliar Vておく (contracao coloquial)", true);
  if (surface.endsWith("どく")) add(`${surface.slice(0, -2)}で`, "おく", "どく", "Vておく", "auxiliar Vておく (contracao coloquial)", true);
  if (surface.endsWith("ちゃう")) add(`${surface.slice(0, -3)}て`, "しまう", "ちゃう", "Vてしまう", "auxiliar Vてしまう (contracao coloquial)", true);
  if (surface.endsWith("じゃう")) add(`${surface.slice(0, -3)}で`, "しまう", "じゃう", "Vてしまう", "auxiliar Vてしまう (contracao coloquial)", true);

  return analyses;
}

export function deinflectJapanese(surface, options = {}) {
  const maxDepth = Number.isInteger(options.maxDepth) ? options.maxDepth : 3;
  const candidates = [];
  const normalizedSurface = normalizeJapaneseInflectionSurface(surface).trim();

  for (const analysis of auxiliaryAnalyses(normalizedSurface)) {
    const queue = [{
      form: analysis.surface,
      conjugations: analysis.conjugations,
      auxiliaries: analysis.auxiliaries,
      cost: analysis.cost,
      depth: 0,
    }];
    const bestCostByForm = new Map([[analysis.surface, analysis.cost]]);

    while (queue.length > 0) {
      const state = queue.shift();
      if (state.depth >= maxDepth) continue;

      for (const next of reverseSimpleInflection(state.form)) {
        const candidate = {
          form: next.form,
          requiredPos: next.requiredPos,
          conjugations: [next.label, ...state.conjugations],
          auxiliaries: state.auxiliaries,
          cost: state.cost + next.cost,
        };
        candidates.push(candidate);

        const previousCost = bestCostByForm.get(next.form);
        if (previousCost === undefined || candidate.cost < previousCost) {
          bestCostByForm.set(next.form, candidate.cost);
          queue.push({ ...candidate, depth: state.depth + 1 });
        }
      }
    }
  }

  const unique = new Map();
  for (const candidate of candidates) {
    const key = `${candidate.form}|${candidate.requiredPos.join(",")}|${candidate.auxiliaries.map((item) => item.construction).join(",")}`;
    const existing = unique.get(key);
    if (!existing || candidate.cost < existing.cost) unique.set(key, candidate);
  }

  return [...unique.values()].sort((a, b) => a.cost - b.cost || a.form.length - b.form.length);
}

export function matchesRequiredPartOfSpeech(partsOfSpeech, requiredPos) {
  if (!requiredPos || requiredPos.length === 0) return true;
  return requiredPos.some((required) =>
    partsOfSpeech.some((actual) => actual === required || actual.startsWith(required))
  );
}
