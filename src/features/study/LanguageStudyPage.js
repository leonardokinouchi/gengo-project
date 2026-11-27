"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { makeId, normalizeStudyWord } from "@/lib/study-schema";
import {
  formatReviewInterval,
  getDueItems,
  isLeech,
  isLearning,
  reviewDifficultyLabel,
  scheduleReviewItem,
} from "@/lib/srs";
import {
  STUDY_TABS,
  WORD_LIST_LIMIT,
  brazilDayStartIsoDate,
  computeWordCoverage,
  filterGrammar,
  filterPhrases,
  filterWords,
  formatDate,
} from "@/lib/study-utils";
import GrammarGeneratorPanel from "@/components/study/GrammarGeneratorPanel";
import { EmptyState, GhostButton, ItemCard, PrimaryButton, SearchInput, SectionCard } from "@/components/study/ui";
import PhraseGeneratorPanel from "@/components/study/PhraseGeneratorPanel";
import TextLibraryPanel from "@/components/study/TextLibraryPanel";
import { useDictionaryWarmup, useStudyData, useWordLookup } from "@/features/study/hooks";

function FormField({ label, hint, children }) {
  return (
    <label className="form-field">
      <span className="form-field-label">
        <strong>{label}</strong>
        {hint ? <small>{hint}</small> : null}
      </span>
      {children}
    </label>
  );
}

export default function LanguageStudyPage({ config }) {
  const { labels, placeholders, copy } = config;
  const dictionary = config.dictionary || {};
  const suggestionScriptField = dictionary.resultScriptField || "hanzi";
  const suggestionReadingField = dictionary.resultReadingField || "pinyin";
  const suggestionSecondaryScriptField = dictionary.secondaryScriptField || "traditional";
  const language = config.languageCode;
  const dictionaryStatus = useDictionaryWarmup(config);
  const { data, setData, isLoading, isSaving, error, saveMessage, persistData } =
    useStudyData(language);
  const [activeTab, setActiveTab] = useState("dashboard");

  const [wordQuery, setWordQuery] = useState("");
  const [grammarQuery, setGrammarQuery] = useState("");
  const [phraseQuery, setPhraseQuery] = useState("");

  const [wordForm, setWordForm] = useState({ hanzi: "", pinyin: "", translation: "" });
  const [grammarForm, setGrammarForm] = useState({
    title: "",
    explanation: "",
    example: "",
  });
  const [phraseForm, setPhraseForm] = useState({
    chinese: "",
    pinyin: "",
    translation: "",
  });

  const [editingWordId, setEditingWordId] = useState(null);
  const [editingGrammarId, setEditingGrammarId] = useState(null);
  const [editingPhraseId, setEditingPhraseId] = useState(null);

  const [currentReviewIndex, setCurrentReviewIndex] = useState(0);
  const [isRevealed, setIsRevealed] = useState(false);
  const [reviewQueue, setReviewQueue] = useState([]);
  const {
    wordSuggestions,
    isWordLookupLoading,
    wordLookupError,
    dictionaryAttribution,
    resetWordLookup,
  } = useWordLookup({
    activeTab,
    value: wordForm.hanzi,
    config,
    setWordForm,
  });

  const dueWords = useMemo(() => getDueItems(data.words), [data.words]);
  const dueGrammar = useMemo(() => getDueItems(data.grammar), [data.grammar]);
  const duePhrases = useMemo(() => getDueItems(data.phrases), [data.phrases]);
  const allDueItems = useMemo(
    () => [
      ...dueWords.map((word) => ({ ...word, _section: "words" })),
      ...duePhrases.map((phrase) => ({ ...phrase, _section: "phrases" })),
      ...dueGrammar.map((grammar) => ({ ...grammar, _section: "grammar" })),
    ],
    [dueWords, duePhrases, dueGrammar]
  );
  const totalDueCount = allDueItems.length;
  const allDueItemsRef = useRef(allDueItems);
  const reviewSessionItems = activeTab === "review" ? reviewQueue : allDueItems;
  const currentItem = reviewSessionItems[currentReviewIndex] || null;
  const reviewOptions = useMemo(() => {
    if (!currentItem) return [];

    return ["again", "hard", "good", "easy"].map((difficulty) => ({
      difficulty,
      nextItem: scheduleReviewItem(currentItem, difficulty),
    }));
  }, [currentItem]);
  const wordCoverage = useMemo(
    () => computeWordCoverage(data.words, data.phrases, language),
    [data.words, data.phrases, language]
  );
  const filteredWords = useMemo(() => filterWords(data.words, wordQuery), [data.words, wordQuery]);
  const filteredGrammar = useMemo(
    () => filterGrammar(data.grammar, grammarQuery),
    [data.grammar, grammarQuery]
  );
  const filteredPhrases = useMemo(
    () => filterPhrases(data.phrases, phraseQuery),
    [data.phrases, phraseQuery]
  );

  useEffect(() => {
    allDueItemsRef.current = allDueItems;
  }, [allDueItems]);

  useEffect(() => {
    if (activeTab !== "review") return undefined;

    let isActive = true;
    queueMicrotask(() => {
      if (!isActive) return;
      setReviewQueue(allDueItemsRef.current);
      setCurrentReviewIndex(0);
      setIsRevealed(false);
    });

    return () => {
      isActive = false;
    };
  }, [activeTab]);

  async function upsertWord(event) {
    event.preventDefault();
    const required = [wordForm.hanzi, wordForm.pinyin, wordForm.translation].every(
      (value) => value.trim().length > 0
    );
    if (!required) return;

    const now = new Date().toISOString();
    const brazilDueDate = brazilDayStartIsoDate(-1);
    const existing = data.words.find((item) => item.id === editingWordId);
    const nextWord = normalizeStudyWord({
      id: existing?.id || makeId("word"),
      language,
      hanzi: wordForm.hanzi.trim(),
      pinyin: wordForm.pinyin.trim(),
      translation: wordForm.translation.trim(),
      createdAt: existing?.createdAt || now,
      reviewsCount: existing?.reviewsCount ?? 0,
      intervalDays: existing?.intervalDays ?? 0,
      easeFactor: existing?.easeFactor ?? 2.5,
      dueDate: existing?.dueDate || brazilDueDate,
      lastReviewedAt: existing?.lastReviewedAt || null,
      phase: existing?.phase,
      lapses: existing?.lapses,
      stepIndex: existing?.stepIndex,
    }, { language });

    const nextWords = editingWordId
      ? data.words.map((item) => (item.id === editingWordId ? nextWord : item))
      : [nextWord, ...data.words];

    await persistData({ ...data, words: nextWords });
    setWordForm({ hanzi: "", pinyin: "", translation: "" });
    setEditingWordId(null);
    resetWordLookup();
  }

  async function upsertGrammar(event) {
    event.preventDefault();
    const required = [grammarForm.title, grammarForm.explanation, grammarForm.example].every(
      (value) => value.trim().length > 0
    );
    if (!required) return;

    const now = new Date().toISOString();
    const brazilDueDate = brazilDayStartIsoDate(-1);
    const existing = data.grammar.find((item) => item.id === editingGrammarId);
    const nextItem = {
      id: existing?.id || makeId("grammar"),
      language,
      title: grammarForm.title.trim(),
      explanation: grammarForm.explanation.trim(),
      example: grammarForm.example.trim(),
      createdAt: existing?.createdAt || now,
      reviewsCount: existing?.reviewsCount ?? 0,
      intervalDays: existing?.intervalDays ?? 0,
      easeFactor: existing?.easeFactor ?? 2.5,
      dueDate: existing?.dueDate || brazilDueDate,
      lastReviewedAt: existing?.lastReviewedAt || null,
    };

    const nextItems = editingGrammarId
      ? data.grammar.map((item) => (item.id === editingGrammarId ? nextItem : item))
      : [nextItem, ...data.grammar];

    await persistData({ ...data, grammar: nextItems });
    setGrammarForm({ title: "", explanation: "", example: "" });
    setEditingGrammarId(null);
  }

  async function upsertPhrase(event) {
    event.preventDefault();
    const required = [phraseForm.chinese, phraseForm.pinyin, phraseForm.translation].every(
      (value) => value.trim().length > 0
    );
    if (!required) return;

    const now = new Date().toISOString();
    const brazilDueDate = brazilDayStartIsoDate(-1);
    const existing = data.phrases.find((item) => item.id === editingPhraseId);
    const nextItem = {
      id: existing?.id || makeId("phrase"),
      language,
      chinese: phraseForm.chinese.trim(),
      pinyin: phraseForm.pinyin.trim(),
      translation: phraseForm.translation.trim(),
      createdAt: existing?.createdAt || now,
      reviewsCount: existing?.reviewsCount ?? 0,
      intervalDays: existing?.intervalDays ?? 0,
      easeFactor: existing?.easeFactor ?? 2.5,
      dueDate: existing?.dueDate || brazilDueDate,
      lastReviewedAt: existing?.lastReviewedAt || null,
    };

    const nextItems = editingPhraseId
      ? data.phrases.map((item) => (item.id === editingPhraseId ? nextItem : item))
      : [nextItem, ...data.phrases];

    await persistData({ ...data, phrases: nextItems });
    setPhraseForm({ chinese: "", pinyin: "", translation: "" });
    setEditingPhraseId(null);
  }

  async function applyGeneratedPhrases(results) {
    const now = new Date().toISOString();
    const brazilDueDate = brazilDayStartIsoDate(-1);
    const existingPhraseKeys = new Set(
      data.phrases.map((item) => `${item.chinese.trim()}|${item.translation.trim()}`)
    );

    const nextItems = results.flatMap((result) =>
      (result.phrases || []).map((phrase) => ({
        id: makeId("phrase"),
        language,
        chinese: String(phrase.script || "").trim(),
        pinyin: String(phrase.reading || "").trim(),
        translation: String(phrase.translation || "").trim(),
        createdAt: now,
        reviewsCount: 0,
        intervalDays: 0,
        easeFactor: 2.5,
          dueDate: brazilDueDate,
        lastReviewedAt: null,
      }))
    )
      .filter((item) => item.chinese && item.translation)
      .filter((item) => {
        const key = `${item.chinese}|${item.translation}`;
        if (existingPhraseKeys.has(key)) return false;
        existingPhraseKeys.add(key);
        return true;
      });

    if (nextItems.length === 0) return;

    await persistData({
      ...data,
      phrases: [...nextItems, ...data.phrases],
    });
  }

  async function applyGeneratedGrammar(results) {
    const now = new Date().toISOString();
    const brazilDueDate = brazilDayStartIsoDate(-1);

    const nextItems = results.flatMap((result) =>
      (result.grammar || []).map((item) => ({
        id: makeId("grammar"),
        language,
        title: String(item.title || "").trim(),
        explanation: String(item.explanation || "").trim(),
        example: String(item.example || "").trim(),
        createdAt: now,
        reviewsCount: 0,
        intervalDays: 0,
        easeFactor: 2.5,
        dueDate: brazilDueDate,
        lastReviewedAt: null,
      }))
    );

    if (nextItems.length === 0) return;

    await persistData({
      ...data,
      grammar: [...nextItems, ...data.grammar],
    });
  }

  async function removeItem(section, id) {
    const nextData = {
      ...data,
      [section]: data[section].filter((item) => item.id !== id),
    };
    await persistData(nextData);
  }

  async function reviewItem(section, itemId, difficulty) {
    let reviewedItem = null;
    const nextItems = data[section].map((item) => {
      if (item.id !== itemId) return item;
      reviewedItem = scheduleReviewItem(item, difficulty);
      return reviewedItem;
    });
    await persistData({ ...data, [section]: nextItems });
    setIsRevealed(false);

    if (difficulty === "again" && reviewedItem) {
      setReviewQueue((queue) => {
        const queueWithoutReviewedItem = queue.filter(
          (queueItem) => !(queueItem._section === section && queueItem.id === itemId)
        );

        return [...queueWithoutReviewedItem, { ...reviewedItem, _section: section }];
      });
      return;
    }

    setCurrentReviewIndex((index) => index + 1);
  }

  function mergeVocabularyWord(word) {
    if (!word?.id) return;
    setData((current) => ({
      ...current,
      words: [word, ...current.words.filter((item) => item.id !== word.id)],
    }));
  }

  function applyWordSuggestion(suggestion) {
    setWordForm((prev) => ({
      ...prev,
      hanzi: suggestion[suggestionScriptField] || prev.hanzi,
      pinyin: suggestion[suggestionReadingField] || prev.pinyin,
      translation: suggestion.translation || prev.translation,
    }));
    resetWordLookup();
  }


  return (
    <main className="ancient-page app-page study-page min-h-screen">
      <div className="study-shell">
        <aside className="study-sidebar">
          <Link href="/" className="brand-lockup study-brand" aria-label="Voltar ao início do Gengo">
            <span className="brand-mark" aria-hidden="true">語</span>
            <span><strong>Gengo</strong><small>estúdio de idiomas</small></span>
          </Link>

          <div className="sidebar-language">
            <span className="sidebar-language-seal" aria-hidden="true">{config.seal}</span>
            <span><small>Estudando</small><strong>{language === "ja" ? "Japonês" : "Mandarim"}</strong></span>
          </div>

          <nav className="study-tabs" aria-label="Módulos de estudo">
            {STUDY_TABS.map((tab) => (
              <button
                type="button"
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                aria-current={activeTab === tab.id ? "page" : undefined}
                className={`tab-btn ${activeTab === tab.id ? "tab-btn-active" : ""}`}
              >
                <span className="tab-glyph" aria-hidden="true">{tab.glyph}</span>
                <span className="tab-copy"><strong>{tab.label}</strong><small>{tab.hint}</small></span>
                {tab.id === "review" && totalDueCount > 0 ? (
                  <span className="tab-count" aria-label={`${totalDueCount} revisões pendentes`}>{totalDueCount}</span>
                ) : null}
              </button>
            ))}
          </nav>

          <div className="sidebar-summary">
            <p>Progresso da coleção</p>
            <strong>{data.words.length + data.grammar.length + data.phrases.length}</strong>
            <span>itens de estudo salvos</span>
            <div className="sidebar-summary-track"><i style={{ width: `${Math.min(100, wordCoverage.coveragePercent)}%` }} /></div>
            <small>{wordCoverage.coveragePercent}% do vocabulário já aparece em frases</small>
          </div>
        </aside>

        <div className="study-main">
          <header className="study-hero">
            <div className="study-hero-topline">
              <div>
                <p className="eyebrow">Gengo / {language === "ja" ? "Japonês" : "Mandarim"}</p>
                <p className="study-kicker">Seu espaço de prática contínua</p>
              </div>
              <Link href="/" className="app-back-link">
                <span aria-hidden="true">←</span> Trocar idioma
              </Link>
            </div>
            <div className="study-hero-content">
              <div>
                <h1>{config.title.replace("Guia de Estudos de ", "")}</h1>
                <p>{config.description}</p>
              </div>
              <div className="study-hero-stats" aria-label="Resumo da coleção">
                <span><small>{labels.words}</small><strong>{data.words.length}</strong></span>
                <span><small>{labels.phrases}</small><strong>{data.phrases.length}</strong></span>
                <span className={totalDueCount > 0 ? "is-alert" : ""}><small>Para revisar</small><strong>{totalDueCount}</strong></span>
              </div>
            </div>
            {(isLoading || isSaving || saveMessage || error) ? (
              <div className={`study-feedback ${error ? "is-error" : ""}`} role="status">
                <i aria-hidden="true" />
                {isLoading ? <p>Carregando seus dados...</p> : null}
                {isSaving ? <p>Salvando alterações...</p> : null}
                {saveMessage ? <p>{saveMessage}</p> : null}
                {error ? <p>{error}</p> : null}
              </div>
            ) : null}
          </header>

          <section className="study-content" aria-live="polite">

        {activeTab === "dashboard" ? (
          <>
            <section className="dashboard-command-center rounded-2xl p-5 sm:p-6">
              <div>
                <p className="eyebrow">Seu próximo passo</p>
                <h2 className="mt-1 text-2xl font-bold text-[var(--ink-strong)]">
                  {totalDueCount > 0
                    ? `${totalDueCount} card${totalDueCount === 1 ? "" : "s"} esperando por você`
                    : "Construa um estudo que tenha a sua cara"}
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--ink-soft)]">
                  {totalDueCount > 0
                    ? "Uma sessão curta agora mantém o vocabulário vivo e libera espaço para aprender algo novo."
                    : "Adicione uma palavra, leia um texto real ou crie frases para transformar seu material em revisão."}
                </p>
              </div>
              <div className="dashboard-command-actions">
                <PrimaryButton type="button" onClick={() => setActiveTab(totalDueCount > 0 ? "review" : "words")}>
                  {totalDueCount > 0 ? "Começar revisão" : `Adicionar ${labels.word.toLowerCase()}`}
                </PrimaryButton>
                <GhostButton type="button" onClick={() => setActiveTab("texts")}>
                  Estudar com texto
                </GhostButton>
                <GhostButton type="button" onClick={() => setActiveTab("phrases")}>
                  Criar frases
                </GhostButton>
              </div>
            </section>

            <section className="dashboard-metrics grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <SectionCard className="metric-card metric-card-words" title={`${labels.words} Aprendidas`}>
              <p className="text-3xl font-bold">{data.words.length}</p>
              <p className="text-sm text-amber-800">{copy.wordStatsHint}</p>
            </SectionCard>
            <SectionCard className="metric-card metric-card-grammar" title={labels.grammarTopic}>
              <p className="text-3xl font-bold">{data.grammar.length}</p>
              <p className="text-sm text-amber-800">{copy.grammarStatsHint}</p>
            </SectionCard>
            <SectionCard className="metric-card metric-card-phrases" title={`${labels.phrases} Salvas`}>
              <p className="text-3xl font-bold">{data.phrases.length}</p>
              <p className="text-sm text-amber-800">{copy.phraseStatsHint}</p>
            </SectionCard>
            <SectionCard className="metric-card metric-card-coverage" title="Cobertura por Frases">
              <p className="text-3xl font-bold">{wordCoverage.coveragePercent}%</p>
              <p className="text-sm text-amber-800">
                {wordCoverage.coveredWordsCount} de {wordCoverage.totalWords} palavras aparecem em frases salvas
              </p>
            </SectionCard>
            <div className="sm:col-span-2 xl:col-span-4">
              <SectionCard className="dashboard-wide-card" title="Palavras sem frase">
                {wordCoverage.totalWords === 0 ? (
                  <p className="text-amber-900">Adicione palavras para calcular a cobertura.</p>
                ) : wordCoverage.uncoveredWords.length === 0 ? (
                  <p className="text-amber-900">Perfeito: todas as palavras ja aparecem em frases.</p>
                ) : (
                  <>
                    <p className="text-sm text-amber-900">
                      {wordCoverage.uncoveredWords.length} palavra(s) ainda não aparecem em frases.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {wordCoverage.uncoveredWords.slice(0, 16).map((item) => (
                        <span
                          key={item.id}
                          className="rounded-full bg-amber-100 px-3 py-1 text-sm text-amber-900"
                        >
                          {item.hanzi} ({item.pinyin})
                        </span>
                      ))}
                    </div>
                    {wordCoverage.uncoveredWords.length > 16 ? (
                      <p className="mt-2 text-xs text-[var(--ink-muted)]">
                        Mostrando 16 de {wordCoverage.uncoveredWords.length} palavras sem frase.
                      </p>
                    ) : null}
                  </>
                )}
              </SectionCard>
            </div>
            <div className="sm:col-span-2 xl:col-span-4">
              <SectionCard className="dashboard-wide-card" title="Revisão de hoje">
                {totalDueCount === 0 ? (
                  <p className="text-amber-900">
                    Sem cards vencidos hoje. Continue adicionando palavras novas.
                  </p>
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {dueWords.slice(0, 8).map((word) => (
                      <div
                        key={word.id}
                        className="mini-review-card rounded-lg p-3 text-sm"
                      >
                        <p className="text-lg font-semibold">{word.hanzi}</p>
                        <p className="text-amber-800">{word.pinyin}</p>
                      </div>
                    ))}
                    {dueGrammar.slice(0, 4).map((item) => (
                      <div
                        key={item.id}
                        className="mini-review-card rounded-lg p-3 text-sm"
                      >
                        <p className="text-sm font-semibold">{labels.grammar}</p>
                        <p className="text-amber-900">{item.title}</p>
                      </div>
                    ))}
                    {duePhrases.slice(0, 4).map((item) => (
                      <div
                        key={item.id}
                        className="mini-review-card rounded-lg p-3 text-sm"
                      >
                        <p className="text-sm font-semibold">{labels.phrase}</p>
                        <p className="text-amber-900">{item.chinese}</p>
                        <p className="text-amber-800">{item.pinyin}</p>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
            </div>
            </section>
          </>
        ) : null}

        {activeTab === "words" ? (
          <div className="study-module-grid grid gap-4 lg:grid-cols-2">
            <SectionCard title={editingWordId ? `Editar ${labels.word}` : `Nova ${labels.word}`}>
              <form onSubmit={upsertWord} className="study-form">
                <FormField label={labels.script} hint="A busca no dicionário começa enquanto você digita">
                  <div className="form-field-control">
                  <input
                    className="input-field w-full"
                    placeholder={placeholders.wordScript}
                    value={wordForm.hanzi}
                    onChange={(event) => {
                      const nextHanzi = event.target.value;
                      setWordForm((prev) => ({ ...prev, hanzi: nextHanzi }));
                      if (nextHanzi.trim().length === 0) {
                        resetWordLookup();
                      }
                    }}
                  />
                  {wordSuggestions.length > 0 ? (
                    <div className="suggestion-panel mt-2 max-h-56 w-full overflow-auto rounded-xl">
                      {wordSuggestions.map((item, index) => (
                        <button
                          key={`${item[suggestionScriptField] || "item"}-${item[suggestionReadingField] || "reading"}-${index}`}
                          type="button"
                          onClick={() => applyWordSuggestion(item)}
                          className="suggestion-item flex w-full flex-col items-start border-b px-3 py-2 text-left last:border-b-0"
                        >
                          <span className="font-medium text-amber-950">
                            {item[suggestionScriptField]}
                            {item[suggestionSecondaryScriptField] &&
                            item[suggestionSecondaryScriptField] !== item[suggestionScriptField]
                              ? ` (${item[suggestionSecondaryScriptField]})`
                              : ""}
                          </span>
                          <span className="text-xs text-amber-800">{item[suggestionReadingField]}</span>
                          <span className="text-xs text-amber-900">{item.translation}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                  </div>
                </FormField>
                <FormField label={labels.reading}>
                  <input
                    className="input-field w-full"
                    placeholder={placeholders.wordReading}
                    value={wordForm.pinyin}
                    onChange={(event) =>
                      setWordForm((prev) => ({ ...prev, pinyin: event.target.value }))
                    }
                  />
                </FormField>
                <FormField label={labels.translation}>
                  <input
                    className="input-field w-full"
                    placeholder={placeholders.wordTranslation}
                    value={wordForm.translation}
                    onChange={(event) =>
                      setWordForm((prev) => ({ ...prev, translation: event.target.value }))
                    }
                  />
                </FormField>

                <div className="text-xs text-amber-800">
                  {isWordLookupLoading ? <p>Buscando no dicionario publico...</p> : null}
                  {wordLookupError ? <p className="text-red-700">{wordLookupError}</p> : null}
                  {!wordLookupError && dictionaryAttribution ? <p>{dictionaryAttribution}</p> : null}
                </div>

                <div className="form-actions">
                  <PrimaryButton type="submit" disabled={isSaving}>
                    {editingWordId ? "Salvar edicao" : `Adicionar ${labels.word.toLowerCase()}`}
                  </PrimaryButton>
                  {editingWordId ? (
                    <GhostButton
                      type="button"
                      onClick={() => {
                        setEditingWordId(null);
                        setWordForm({ hanzi: "", pinyin: "", translation: "" });
                        resetWordLookup();
                      }}
                    >
                      Cancelar
                    </GhostButton>
                  ) : null}
                </div>
              </form>
            </SectionCard>

            <SectionCard title={`Lista de ${labels.words}`}>
              <div className="mb-3">
                <SearchInput
                  value={wordQuery}
                  onChange={setWordQuery}
                  placeholder={placeholders.wordSearch}
                />
              </div>
              <div className="word-list-scroll max-h-120 space-y-2 overflow-y-auto pr-1">
                {filteredWords.slice(0, WORD_LIST_LIMIT).map((item) => (
                  <ItemCard
                    key={item.id}
                    title={`${item.hanzi} (${item.pinyin})`}
                    subtitle={item.translation}
                    meta={`Criado em ${formatDate(item.createdAt)}`}
                    onEdit={() => {
                      setEditingWordId(item.id);
                      setWordForm({
                        hanzi: item.hanzi,
                        pinyin: item.pinyin,
                        translation: item.translation,
                      });
                      resetWordLookup();
                    }}
                    onDelete={() => removeItem("words", item.id)}
                  />
                ))}
                {filteredWords.length === 0 ? (
                  <EmptyState
                    symbol="字"
                    title={wordQuery ? "Nenhuma palavra encontrada" : "Sua coleção começa aqui"}
                    description={wordQuery ? "Tente buscar por outro termo." : "Adicione a primeira palavra para criar sua fila de revisão."}
                  />
                ) : null}
                {filteredWords.length > WORD_LIST_LIMIT ? (
                  <p className="text-xs text-[var(--ink-muted)]">
                    Mostrando {WORD_LIST_LIMIT} de {filteredWords.length} palavras.
                  </p>
                ) : null}
              </div>
            </SectionCard>
          </div>
        ) : null}

        {activeTab === "review" ? (
          <SectionCard className="review-section" title="Revisão espaçada">
            {totalDueCount === 0 ? (
              <EmptyState symbol="✓" title="Tudo em dia" description="Não há cartões vencidos. Use esse tempo para ler um texto ou descobrir palavras novas." />
            ) : (
              <div className="space-y-3">
                {currentItem ? (
                  (() => {
                    const section = currentItem._section;
                    const itemLabel =
                      section === "words"
                        ? labels.word
                        : section === "phrases"
                          ? labels.phrase
                          : labels.grammar;
                    const frontText =
                      section === "words"
                        ? currentItem.hanzi
                        : section === "phrases"
                          ? currentItem.chinese
                          : currentItem.title;

                    return (
                      <>
                        <div className="review-session-meta">
                          <span>Progresso da sessão</span>
                          <strong>{currentReviewIndex + 1} <em>/ {reviewSessionItems.length}</em></strong>
                        </div>
                        <article className="review-card review-card-modern rounded-xl p-4">
                          <p className="review-card-label">{itemLabel}</p>
                          <p
                            className={
                              section === "grammar"
                                ? "review-card-front text-xl font-bold"
                                : section === "phrases"
                                  ? "review-card-front text-2xl font-bold"
                                  : "review-card-front text-3xl font-bold"
                            }
                          >
                            {frontText}
                          </p>

                          {isRevealed ? (
                            <>
                              {section === "words" ? (
                                <>
                                  <p className="text-lg text-amber-700 italic">{currentItem.pinyin}</p>
                                  <p className="text-sm text-amber-900">
                                    Tradução: {currentItem.translation}
                                  </p>
                                </>
                              ) : null}
                              {section === "phrases" ? (
                                <>
                                  <p className="text-lg text-amber-700 italic">{currentItem.pinyin}</p>
                                  <p className="text-sm text-amber-900">
                                    Tradução: {currentItem.translation}
                                  </p>
                                </>
                              ) : null}
                              {section === "grammar" ? (
                                <>
                                  <p className="text-sm text-amber-900">{currentItem.explanation}</p>
                                  <p className="text-sm text-amber-800">Exemplo: {currentItem.example}</p>
                                </>
                              ) : null}
                            </>
                          ) : null}

                          <p className="review-card-meta mt-1 text-xs text-amber-700">
                            Revisões: {currentItem.reviewsCount} · Intervalo:{" "}
                            {formatReviewInterval(currentItem.intervalDays)} · Próxima:{" "}
                            {formatDate(currentItem.dueDate)}
                          </p>
                          {isLearning(currentItem.phase) && (
                            <p className="review-card-learning text-xs text-blue-700">
                              Aprendendo - Passo {(currentItem.stepIndex ?? 0) + 1}
                            </p>
                          )}
                          {isLeech(currentItem) && (
                            <p className="review-card-leech text-xs font-semibold text-red-700">
                              Leech - Considere deletar ou editar
                            </p>
                          )}

                          {!isRevealed ? (
                            <div className="mt-3">
                              <PrimaryButton onClick={() => setIsRevealed(true)}>Revelar</PrimaryButton>
                            </div>
                          ) : (
                            <div className="mt-3 flex flex-wrap gap-2">
                              {reviewOptions.map(({ difficulty, nextItem }) => {
                                const ActionButton = difficulty === "easy" ? PrimaryButton : GhostButton;

                                return (
                                  <ActionButton
                                    key={difficulty}
                                    disabled={isSaving}
                                    onClick={() => reviewItem(section, currentItem.id, difficulty)}
                                  >
                                    {reviewDifficultyLabel(difficulty)}: {formatReviewInterval(nextItem.intervalDays)}
                                  </ActionButton>
                                );
                              })}
                            </div>
                          )}
                        </article>
                      </>
                    );
                  })()
                ) : (
                  <EmptyState symbol="✓" title="Sessão concluída" description="Bom trabalho. Seu próximo ciclo já foi programado." />
                )}
              </div>
            )}
          </SectionCard>
        ) : null}

        {activeTab === "grammar" ? (
          <div className="study-module-grid grid gap-4 lg:grid-cols-2">
            <div className="space-y-4">
              <SectionCard title={editingGrammarId ? `Editar ${labels.grammar}` : `Nova ${labels.grammar}`}>
                <form onSubmit={upsertGrammar} className="study-form">
                  <FormField label="Tópico ou estrutura">
                    <input
                      className="input-field w-full"
                      placeholder={placeholders.grammarTitle}
                      value={grammarForm.title}
                      onChange={(event) =>
                        setGrammarForm((prev) => ({ ...prev, title: event.target.value }))
                      }
                    />
                  </FormField>
                  <FormField label="Explicação" hint="Escreva a regra com suas próprias palavras">
                    <textarea
                      className="input-field textarea-field h-24 w-full"
                      placeholder={placeholders.grammarExplanation}
                      value={grammarForm.explanation}
                      onChange={(event) =>
                        setGrammarForm((prev) => ({ ...prev, explanation: event.target.value }))
                      }
                    />
                  </FormField>
                  <FormField label="Exemplo em contexto">
                    <textarea
                      className="input-field textarea-field h-20 w-full"
                      placeholder={placeholders.grammarExample}
                      value={grammarForm.example}
                      onChange={(event) =>
                        setGrammarForm((prev) => ({ ...prev, example: event.target.value }))
                      }
                    />
                  </FormField>
                  <div className="form-actions">
                    <PrimaryButton type="submit" disabled={isSaving}>
                      {editingGrammarId ? "Salvar edicao" : `Adicionar ${labels.grammar.toLowerCase()}`}
                    </PrimaryButton>
                    {editingGrammarId ? (
                      <GhostButton
                        type="button"
                        onClick={() => {
                          setEditingGrammarId(null);
                          setGrammarForm({ title: "", explanation: "", example: "" });
                        }}
                      >
                        Cancelar
                      </GhostButton>
                    ) : null}
                  </div>
                </form>
              </SectionCard>

              <GrammarGeneratorPanel
                key={language}
                language={language}
                labels={labels}
                grammarGeneration={config.grammarGeneration}
                isSaving={isSaving}
                onApplyGeneratedGrammar={applyGeneratedGrammar}
              />
            </div>

            <SectionCard title={`Lista de ${labels.grammar}`}>
              <div className="mb-3">
                <SearchInput
                  value={grammarQuery}
                  onChange={setGrammarQuery}
                  placeholder={placeholders.grammarSearch}
                />
              </div>
              <div className="space-y-2">
                {filteredGrammar.map((item) => (
                  <ItemCard
                    key={item.id}
                    title={item.title}
                    subtitle={item.explanation}
                    meta={`Exemplo: ${item.example}`}
                    onEdit={() => {
                      setEditingGrammarId(item.id);
                      setGrammarForm({
                        title: item.title,
                        explanation: item.explanation,
                        example: item.example,
                      });
                    }}
                    onDelete={() => removeItem("grammar", item.id)}
                  />
                ))}
                {filteredGrammar.length === 0 ? (
                  <EmptyState
                    symbol="文"
                    title={grammarQuery ? "Nenhum tópico encontrado" : "Nenhum tópico de gramática"}
                    description={grammarQuery ? "Tente buscar por outra palavra." : "Salve uma estrutura e um exemplo para revisá-los depois."}
                  />
                ) : null}
              </div>
            </SectionCard>
          </div>
        ) : null}

        {activeTab === "phrases" ? (
          <div className="study-module-grid grid gap-4 lg:grid-cols-2">
            <div className="space-y-4">
              <SectionCard title={editingPhraseId ? `Editar ${labels.phrase}` : `Nova ${labels.phrase}`}>
                <form onSubmit={upsertPhrase} className="study-form">
                  <FormField label={labels.sentence}>
                    <input
                      className="input-field w-full"
                      placeholder={placeholders.phraseSentence}
                      value={phraseForm.chinese}
                      onChange={(event) =>
                        setPhraseForm((prev) => ({ ...prev, chinese: event.target.value }))
                      }
                    />
                  </FormField>
                  <FormField label={labels.reading}>
                    <input
                      className="input-field w-full"
                      placeholder={placeholders.phraseReading}
                      value={phraseForm.pinyin}
                      onChange={(event) =>
                        setPhraseForm((prev) => ({ ...prev, pinyin: event.target.value }))
                      }
                    />
                  </FormField>
                  <FormField label={labels.translation}>
                    <input
                      className="input-field w-full"
                      placeholder={placeholders.phraseTranslation}
                      value={phraseForm.translation}
                      onChange={(event) =>
                        setPhraseForm((prev) => ({ ...prev, translation: event.target.value }))
                      }
                    />
                  </FormField>
                  <div className="form-actions">
                    <PrimaryButton type="submit" disabled={isSaving}>
                      {editingPhraseId ? "Salvar edicao" : `Adicionar ${labels.phrase.toLowerCase()}`}
                    </PrimaryButton>
                    {editingPhraseId ? (
                      <GhostButton
                        type="button"
                        onClick={() => {
                          setEditingPhraseId(null);
                          setPhraseForm({ chinese: "", pinyin: "", translation: "" });
                        }}
                      >
                        Cancelar
                      </GhostButton>
                    ) : null}
                  </div>
                </form>
              </SectionCard>

              <PhraseGeneratorPanel
                key={language}
                language={language}
                labels={labels}
                words={data.words}
                phrases={data.phrases}
                phraseGeneration={config.phraseGeneration}
                isSaving={isSaving}
                onApplyGeneratedPhrases={applyGeneratedPhrases}
              />
            </div>

            <SectionCard title={`Lista de ${labels.phrases}`}>
              <div className="mb-3">
                <SearchInput
                  value={phraseQuery}
                  onChange={setPhraseQuery}
                  placeholder={placeholders.phraseSearch}
                />
              </div>
              <div className="space-y-2">
                {filteredPhrases.map((item) => (
                  <ItemCard
                    key={item.id}
                    title={`${item.chinese} (${item.pinyin})`}
                    subtitle={item.translation}
                    meta={`Criado em ${formatDate(item.createdAt)}`}
                    onEdit={() => {
                      setEditingPhraseId(item.id);
                      setPhraseForm({
                        chinese: item.chinese,
                        pinyin: item.pinyin,
                        translation: item.translation,
                      });
                    }}
                    onDelete={() => removeItem("phrases", item.id)}
                  />
                ))}
                {filteredPhrases.length === 0 ? (
                  <EmptyState
                    symbol="句"
                    title={phraseQuery ? "Nenhuma frase encontrada" : "Nenhuma frase salva"}
                    description={phraseQuery ? "Tente buscar por outro termo." : "Adicione uma frase real para estudar palavras dentro de um contexto."}
                  />
                ) : null}
              </div>
            </SectionCard>
          </div>
        ) : null}

        {activeTab === "texts" ? (
          <TextLibraryPanel
            config={config}
            dictionaryStatus={dictionaryStatus}
            onVocabularyWordSaved={mergeVocabularyWord}
            onApplyGeneratedPhrases={applyGeneratedPhrases}
          />
        ) : null}
          </section>
        </div>
      </div>
    </main>
  );
}
