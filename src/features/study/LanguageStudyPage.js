"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { makeId, normalizeStudyWord } from "@/lib/study-schema";
import {
  formatReviewInterval,
  getDueItems,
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
import { JapaneseAudioButton, useJapaneseAudio } from "@/features/study/japanese-audio";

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

export default function LanguageStudyPage({ account, config }) {
  const { labels, placeholders, copy } = config;
  const dictionary = config.dictionary || {};
  const suggestionScriptField = dictionary.resultScriptField || "hanzi";
  const suggestionReadingField = dictionary.resultReadingField || "pinyin";
  const suggestionSecondaryScriptField = dictionary.secondaryScriptField || "traditional";
  const language = config.languageCode;
  const isJapanese = language === "ja";
  const japaneseAudio = useJapaneseAudio(isJapanese);
  const dictionaryStatus = useDictionaryWarmup(config);
  const { data, setData, isLoading, isSaving, error, loadError, retryLoad, saveMessage, persistData } =
    useStudyData(language);
  const [activeTab, setActiveTab] = useState("dashboard");
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [sound, setSound] = useState(false);
  const [soundVolume, setSoundVolume] = useState(50);
  const soundContext = useRef(null);
  const [reviewStatus, setReviewStatus] = useState({ pending: 0, error: "" });
  const [hasReviewed, setHasReviewed] = useState(false);
  const outboundReviews = useRef([]);
  const reviewSending = useRef(false);
  const lastClick = useRef("");
  const reviewFocus = useRef(false);
  const wordInput = useRef(null);
  const soundKey = "gengo-review-sound:" + account.id;
  const volumeKey = "gengo-review-volume:" + account.id;

  useEffect(() => {
    queueMicrotask(() => {
      const storedVolume = localStorage.getItem(volumeKey);
      setSound(localStorage.getItem(soundKey) === "on");
      setSoundVolume(storedVolume !== null && /^\d{1,3}$/.test(storedVolume)
        ? Math.min(100, Number(storedVolume)) : 50);
    });
    function warn(event) {
      if (!outboundReviews.current.length) return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [soundKey, volumeKey]);

  function feedbackTone() {
    if (!sound || soundVolume === 0 || !window.AudioContext) return;
    try {
      const context = soundContext.current ||= new AudioContext();
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.frequency.value = 490;
      gain.gain.setValueAtTime(0.07 * soundVolume / 100, context.currentTime);
      gain.gain.linearRampToValueAtTime(0, context.currentTime + 0.12);
      tone.connect(gain).connect(context.destination);
      context.resume().catch(() => {});
      tone.start();
      tone.stop(context.currentTime + 0.13);
    } catch {
      // Sinal visual continua disponível quando o áudio local é bloqueado.
    }
  }

  async function signOut() {
    setLogoutError("");
    setIsLoggingOut(true);
    try {
      const response = await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "logout" }) });
      if (!response.ok) throw new Error("Logout failed");
      window.location.assign("/");
    } catch {
      setLogoutError("Não foi possível sair. Tente novamente.");
      setIsLoggingOut(false);
    }
  }

  const [wordQuery, setWordQuery] = useState("");
  const [visibleWordCount, setVisibleWordCount] = useState(WORD_LIST_LIMIT);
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
  const nextReviewAt = useMemo(() => {
    let next = Infinity;
    for (const item of [...data.words, ...data.phrases, ...data.grammar]) {
      const due = Date.parse(item.dueDate);
      if (due < next) next = due;
    }
    return Number.isFinite(next) ? next : null;
  }, [data.words, data.phrases, data.grammar]);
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

    if (!await persistData({ ...data, words: nextWords })) return;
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

    if (!await persistData({ ...data, grammar: nextItems })) return;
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

    if (!await persistData({ ...data, phrases: nextItems })) return;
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

    if (nextItems.length === 0) throw new Error("Nenhuma frase nova para salvar.");

    const saved = await persistData({
      ...data,
      phrases: [...nextItems, ...data.phrases],
    });
    if (!saved) throw new Error("Não foi possível salvar as frases. A prévia continua disponível.");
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

    if (nextItems.length === 0) throw new Error("Nenhum tópico novo para salvar.");

    const saved = await persistData({
      ...data,
      grammar: [...nextItems, ...data.grammar],
    });
    if (!saved) throw new Error("Não foi possível salvar os tópicos. A prévia continua disponível.");
  }

  async function removeItem(section, id) {
    if (!window.confirm("Excluir este item e seu progresso de revisão?")) return;
    const nextData = {
      ...data,
      [section]: data[section].filter((item) => item.id !== id),
    };
    await persistData(nextData);
  }

  function focusReviewControl(element) {
    if (!element || !reviewFocus.current) return;
    reviewFocus.current = false;
    element.focus({ preventScroll: true });
  }

  async function syncReviews() {
    if (reviewSending.current || !outboundReviews.current.length) return;
    reviewSending.current = true;
    setReviewStatus({ pending: outboundReviews.current.length, error: "" });
    try {
      while (outboundReviews.current.length) {
        const review = outboundReviews.current[0];
        const response = await fetch("/api/reviews", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(review),
          signal: AbortSignal.timeout(10000),
        });
        const result = await response.json();
        if (!response.ok) {
          const error = new Error(result.message || "Não foi possível salvar a avaliação.");
          error.restart = response.status === 409 || response.status === 404;
          throw error;
        }
        outboundReviews.current.shift();
        if (result.item) {
          setData((before) => ({
            ...before,
            [review.section]: before[review.section].map((item) =>
              item.id === review.id && item.reviewRevision <= result.item.reviewRevision
                ? { ...item, ...result.item }
                : item
            ),
          }));
        }
        setReviewStatus({ pending: outboundReviews.current.length, error: "" });
      }
    } catch (error) {
      setReviewStatus({
        pending: outboundReviews.current.length,
        error: error.restart ? error.message : "Avaliação pendente. Confira a conexão e tente novamente.",
        restart: Boolean(error.restart),
      });
    } finally {
      reviewSending.current = false;
    }
  }

  function reviewItem(difficulty) {
    if (!currentItem || reviewStatus.error || isSaving) return;
    const { _section: section, id, reviewRevision } = currentItem;
    const clickKey = [section, id, reviewRevision, currentReviewIndex].join(":");
    if (lastClick.current === clickKey) return;
    lastClick.current = clickKey;
    const next = { ...scheduleReviewItem(currentItem, difficulty), reviewRevision: reviewRevision + 1 };
    outboundReviews.current.push({ section, id, reviewRevision, difficulty, language, eventId: crypto.randomUUID() });
    setHasReviewed(true);
    setReviewStatus({ pending: outboundReviews.current.length, error: "" });
    setData((before) => ({ ...before, [section]: before[section].map((item) => item.id === id ? next : item) }));
    setIsRevealed(false);
    reviewFocus.current = true;
    if (difficulty === "again") {
      setReviewQueue((queue) => [...queue.slice(0, currentReviewIndex), ...queue.slice(currentReviewIndex + 1), next]);
    } else {
      setCurrentReviewIndex((index) => index + 1);
    }
    feedbackTone();
    void syncReviews();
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
    resetWordLookup(suggestion[suggestionScriptField] || wordForm.hanzi);
  }


  return (
    <main className="ancient-page app-page study-page min-h-screen">
      <div className="study-shell">
        <div className="study-mobile-bar">
          <button type="button" aria-expanded={menuOpen} aria-controls="gengo-sidebar" onClick={() => setMenuOpen(!menuOpen)}>☰<span className="sr-only"> Menu</span></button>
          <Link className="gengo-logo" href="/" onNavigate={(event) => { if (reviewStatus.pending) event.preventDefault(); }}>Gengo 語</Link>
        </div>
        <aside id="gengo-sidebar" className={`study-sidebar ${menuOpen ? "menu-open" : ""}`}>
          <Link href="/" className="gengo-logo study-desktop-logo" onNavigate={(event) => { if (reviewStatus.pending) event.preventDefault(); }}>Gengo 語</Link>
          <nav className="gengo-study-nav" aria-label="Módulos de estudo">
            {STUDY_TABS.map((tab) => (
              <button type="button" key={tab.id}
                onClick={() => { setActiveTab(tab.id); setMenuOpen(false); lastClick.current = ""; }}
                aria-current={activeTab === tab.id ? "page" : undefined}
                className="gengo-nav-item">
                {tab.label}
              </button>
            ))}
          </nav>
          <div className="study-account">
            <span>Plano {account.plan === "pro" ? "Pro" : "Free"}</span>
            <button type="button" disabled={Boolean(reviewStatus.pending) || isLoggingOut} onClick={signOut}>
              {isLoggingOut ? "Saindo…" : "Sair"}
            </button>
            {logoutError && <p className="account-error" role="alert">{logoutError}</p>}
          </div>
        </aside>
        <div className="study-main">
          <header className="gengo-study-header">
            <h1>{STUDY_TABS.find((tab) => tab.id === activeTab)?.label}</h1>
            <div className="language-switch" aria-label="Idioma de estudo">
              <Link href="/japones" onNavigate={(event) => { if (reviewStatus.pending) event.preventDefault(); }} aria-current={language === "ja" ? "page" : undefined}>Japonês</Link>
              <Link href="/mandarim" onNavigate={(event) => { if (reviewStatus.pending) event.preventDefault(); }} aria-current={language === "zh" ? "page" : undefined}>Mandarim</Link>
            </div>
          </header>
          {isJapanese && (japaneseAudio.status !== "ready" || japaneseAudio.playbackError) && (
            <div className="gengo-audio-status">
              <span role="status">
                {japaneseAudio.status === "loading" && "Carregando voz japonesa…"}
                {japaneseAudio.status === "error" && "Não foi possível carregar a voz japonesa."}
                {japaneseAudio.playbackError}
              </span>
              {japaneseAudio.status === "error" && (
                <button type="button" className="gengo-secondary" onClick={japaneseAudio.retry}>Tentar novamente</button>
              )}
            </div>
          )}
          {(isLoading || isSaving || saveMessage || error) && (
            <p className={`study-status ${error ? "account-error" : ""}`} role="status">
              {error || (isLoading ? "Carregando…" : isSaving ? "Salvando…" : saveMessage)}
            </p>
          )}
          {loadError && !isLoading && (
            <div className="review-notice" role="alert">
              <span>{loadError}</span>
              <button className="gengo-secondary" type="button" onClick={retryLoad}>Tentar novamente</button>
            </div>
          )}
          {reviewStatus.pending > 0 && !reviewStatus.error && activeTab !== "review" && (
            <p className="study-status" role="status">Sincronizando avaliações…</p>
          )}
          {reviewStatus.error && (
            <div className="review-notice" role="alert">
              {reviewStatus.error}
              <button className="gengo-secondary" type="button" onClick={() => {
                if (reviewStatus.restart) {
                  if (!window.confirm("As avaliações ainda pendentes serão descartadas. Recarregar?")) return;
                  outboundReviews.current = [];
                  window.location.reload();
                } else void syncReviews();
              }}>{reviewStatus.restart ? "Recarregar revisão" : "Tentar novamente"}</button>
            </div>
          )}
          <section className="study-content">
        {activeTab === "settings" && (
          <section className="gengo-settings" aria-labelledby="sound-settings-title">
            <h2 id="sound-settings-title">Som da revisão</h2>
            <label className="gengo-sound-toggle">
              <input type="checkbox" checked={sound} onChange={(event) => {
                setSound(event.target.checked);
                localStorage.setItem(soundKey, event.target.checked ? "on" : "off");
              }} />
              Ativar efeitos sonoros
            </label>
            <div className="gengo-volume">
              <label htmlFor="review-sound-volume">Volume</label>
              <output htmlFor="review-sound-volume">{soundVolume}%</output>
              <input id="review-sound-volume" type="range" min="0" max="100" value={soundVolume}
                aria-valuetext={`${soundVolume}%`} disabled={!sound}
                onChange={(event) => {
                  setSoundVolume(event.target.valueAsNumber);
                  localStorage.setItem(volumeKey, event.target.value);
                }} />
            </div>
            <button className="gengo-secondary" type="button" onClick={feedbackTone} disabled={!sound || soundVolume === 0}>
              Testar som
            </button>
          </section>
        )}
        {activeTab === "dashboard" && (
          <div className="gengo-dashboard">
            {!isLoading && !loadError && (
              <>
                <section className="gengo-today" aria-labelledby="dashboard-review-title">
                  <div>
                    <h2 id="dashboard-review-title">Revisão</h2>
                    {totalDueCount > 0 ? (
                      <p>{totalDueCount} {totalDueCount === 1 ? "cartão para revisar" : "cartões para revisar"}</p>
                    ) : nextReviewAt ? (
                      <p>Próxima revisão em <time dateTime={new Date(nextReviewAt).toISOString()}>
                        {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(nextReviewAt)}
                      </time></p>
                    ) : <p>Nenhum cartão pendente.</p>}
                  </div>
                  {totalDueCount > 0 && (
                    <button className="gengo-primary" type="button" onClick={() => setActiveTab("review")}>Começar revisão</button>
                  )}
                </section>
                <section aria-labelledby="dashboard-collection-title">
                  <h2 className="gengo-dashboard-heading" id="dashboard-collection-title">Seu acervo</h2>
                  <div className="gengo-metrics">
                    <div><strong>{data.words.length}</strong><span>Palavras</span></div>
                    <div><strong>{data.phrases.length}</strong><span>Frases</span></div>
                    <div><strong>{data.grammar.length}</strong><span>Tópicos de gramática</span></div>
                  </div>
                </section>
              </>
            )}
          </div>
        )}

        {activeTab === "words" ? (
          <div className="study-module-grid grid gap-4 lg:grid-cols-2">
            <SectionCard title={editingWordId ? `Editar ${labels.word}` : `Nova ${labels.word}`}>
              <form onSubmit={upsertWord} className="study-form">
                <div className="form-field">
                  <label className="form-field-label" htmlFor="word-script"><strong>{labels.script}</strong></label>
                  <input
                    id="word-script"
                    className="input-field w-full"
                    placeholder={placeholders.wordScript}
                    ref={wordInput}
                    value={wordForm.hanzi}
                    onChange={(event) => {
                      const nextHanzi = event.target.value;
                      setWordForm((prev) => ({ ...prev, hanzi: nextHanzi }));
                      resetWordLookup();
                    }}
                  />
                  {wordSuggestions.length > 0 ? (
                    <div className="gengo-dictionary-results" role="group" aria-label="Sugestões do dicionário">
                      {wordSuggestions.map((item, index) => (
                        <div
                          key={`${item[suggestionScriptField] || "item"}-${item[suggestionReadingField] || "reading"}-${index}`}
                          className="gengo-dictionary-row"
                        >
                          <button type="button" onClick={() => applyWordSuggestion(item)} className="gengo-dictionary-result">
                            <strong>
                              {item[suggestionScriptField]}
                              {item[suggestionSecondaryScriptField] &&
                              item[suggestionSecondaryScriptField] !== item[suggestionScriptField]
                                ? ` (${item[suggestionSecondaryScriptField]})`
                                : ""}
                            </strong>
                            <span className="gengo-dictionary-reading">{item[suggestionReadingField]}</span>
                            <span>{item.translation}</span>
                          </button>
                          {isJapanese && (
                            <JapaneseAudioButton
                              word={item[suggestionScriptField] || item[suggestionSecondaryScriptField]}
                              reading={item[suggestionReadingField]}
                              audio={japaneseAudio}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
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
                  onChange={(value) => {
                    setWordQuery(value);
                    setVisibleWordCount(WORD_LIST_LIMIT);
                  }}
                  placeholder={placeholders.wordSearch}
                />
              </div>
              <div className="word-list-scroll max-h-120 space-y-2 overflow-y-auto pr-1">
                {filteredWords.slice(0, visibleWordCount).map((item) => (
                  <ItemCard
                    key={item.id}
                    title={isJapanese ? (
                      <span className="gengo-pronunciation-row">
                        <span lang="ja">{item.hanzi} ({item.pinyin})</span>
                        <JapaneseAudioButton word={item.hanzi} reading={item.pinyin} audio={japaneseAudio} />
                      </span>
                    ) : `${item.hanzi} (${item.pinyin})`}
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
                      wordInput.current?.focus();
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
              </div>
              {filteredWords.length > visibleWordCount && (
                <div className="form-actions">
                  <GhostButton type="button" onClick={() => setVisibleWordCount((count) => count + WORD_LIST_LIMIT)}>
                    Mostrar mais palavras
                  </GhostButton>
                  <span className="text-sm">Mostrando {visibleWordCount} de {filteredWords.length}</span>
                </div>
              )}
            </SectionCard>
          </div>
        ) : null}

        {activeTab === "review" && !isLoading && !loadError && (
          <section className="gengo-review" aria-label="Revisão espaçada">
            {currentItem ? (
              <>
                <div className="gengo-review-progress">
                  <strong>{currentReviewIndex + 1} de {reviewSessionItems.length}</strong>
                  <span role="status">{reviewStatus.error ? "" : reviewStatus.pending ? "Sincronizando…" : hasReviewed ? "Salvo" : ""}</span>
                </div>
                <progress value={currentReviewIndex + 1} max={reviewSessionItems.length} />
                <article className="gengo-review-card">
                  <div className="gengo-pronunciation-row justify-center">
                    <strong lang={language}>{currentItem.hanzi || currentItem.chinese || currentItem.title}</strong>
                    {isJapanese && isRevealed && currentItem.hanzi && (
                      <JapaneseAudioButton word={currentItem.hanzi} reading={currentItem.pinyin} audio={japaneseAudio} />
                    )}
                  </div>
                  {isRevealed && <>
                    {currentItem.pinyin && <span lang={language}>{currentItem.pinyin}</span>}
                    <hr />
                    <p>{currentItem.translation || currentItem.explanation}</p>
                    {currentItem.example && <span>{currentItem.example}</span>}
                  </>}
                </article>
                {isRevealed ? (
                  <div className="gengo-review-actions">
                    {reviewOptions.map(({ difficulty, nextItem }) => (
                      <button type="button" className={difficulty === "good" ? "gengo-primary" : "gengo-secondary"}
                        key={difficulty} ref={difficulty === "again" ? focusReviewControl : undefined}
                        disabled={Boolean(reviewStatus.error) || isSaving} onClick={() => reviewItem(difficulty)}>
                        {reviewDifficultyLabel(difficulty)}
                        <small>{formatReviewInterval(nextItem.intervalDays)}</small>
                      </button>
                    ))}
                  </div>
                ) : (
                  <button className="gengo-primary" type="button" ref={focusReviewControl}
                    onClick={() => { reviewFocus.current = true; setIsRevealed(true); feedbackTone(); }}>Virar cartão</button>
                )}
              </>
            ) : (
              <div ref={focusReviewControl} tabIndex={-1}>
                <EmptyState symbol="✓" title={currentReviewIndex > 0 ? "Revisão concluída" : "Tudo em dia"}
                  description={reviewStatus.pending ? "Há avaliações para sincronizar." : "Nenhum cartão pendente."} />
              </div>
            )}
          </section>
        )}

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
