"use client";

import { useMemo, useState } from "react";
import { GhostButton, PrimaryButton, SectionCard } from "@/components/study/ui";
import { computeWordCoverage } from "@/lib/study-utils";

const COUNT_OPTIONS = [1, 2, 3, 4, 5];
const REQUEST_WORD_LIMIT = 10;
const PHRASE_STYLES = [
  {
    id: "daily",
    label: "Cotidiano",
    description: "situacoes comuns e naturais",
  },
  {
    id: "conversation",
    label: "Conversacao",
    description: "fala curta e espontanea",
  },
  {
    id: "reading",
    label: "Leitura",
    description: "frases com mais contexto",
  },
  {
    id: "exam",
    label: "Prova",
    description: "vocabulário focado no nivel",
  },
];

function wordKey(word) {
  return word.id || `${word.hanzi}-${word.pinyin}`;
}

function toPromptWord(word) {
  return {
    script: word.hanzi,
    reading: word.pinyin,
    translation: word.translation,
  };
}

export default function PhraseGeneratorPanel({
  language,
  labels,
  words,
  phrases,
  phraseGeneration,
  isSaving,
  onApplyGeneratedPhrases,
}) {
  const [count, setCount] = useState(2);
  const levelOptions = phraseGeneration?.levels || [];
  const [level, setLevel] = useState(phraseGeneration?.defaultLevel || "");
  const [style, setStyle] = useState("daily");
  const [selectedWordIds, setSelectedWordIds] = useState([]);
  const [generatedResults, setGeneratedResults] = useState([]);
  const [usage, setUsage] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState(null);

  const uncoveredWords = useMemo(
    () => computeWordCoverage(words, phrases, language).uncoveredWords,
    [language, phrases, words]
  );

  const uncoveredWordIds = useMemo(
    () => uncoveredWords.map((word) => wordKey(word)),
    [uncoveredWords]
  );

  const selectedWords = useMemo(
    () =>
      uncoveredWords.filter((word) => selectedWordIds.includes(wordKey(word))),
    [selectedWordIds, uncoveredWords]
  );

  const allWordsSelected =
    uncoveredWords.length > 0 && selectedWords.length === uncoveredWords.length;

  const generatedPhraseCount = useMemo(
    () =>
      generatedResults.reduce(
        (sum, result) => sum + (Array.isArray(result.phrases) ? result.phrases.length : 0),
        0
      ),
    [generatedResults]
  );

  const selectedStyle = PHRASE_STYLES.find((item) => item.id === style) || PHRASE_STYLES[0];

  function toggleWord(word) {
    const key = wordKey(word);
    setSelectedWordIds((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
    );
    setMessage("");
    setError("");
  }

  function toggleAllWords() {
    setSelectedWordIds(allWordsSelected ? [] : uncoveredWordIds);
    setMessage("");
    setError("");
  }

  function clearGenerated() {
    setGeneratedResults([]);
    setUsage(null);
    setProgress(null);
    setMessage("");
    setError("");
  }

  async function requestPhraseBatch(batch) {
    const response = await fetch("/api/ai/generate-phrases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        language,
        count,
        level: level || undefined,
        style,
        words: batch.map(toPromptWord),
      }),
    });

    const payload = await response.json();
    if (!response.ok || !payload.ok) {
      throw new Error(payload.message || "Nao foi possivel gerar frases.");
    }

    return payload;
  }

  async function generateSelectedPhrases() {
    if (selectedWords.length === 0) {
      setError("Escolha pelo menos uma palavra para gerar frases.");
      return;
    }

    setIsGenerating(true);
    setError("");
    setMessage("");
    setGeneratedResults([]);
    setUsage(null);

    const batches = [];
    for (let index = 0; index < selectedWords.length; index += REQUEST_WORD_LIMIT) {
      batches.push(selectedWords.slice(index, index + REQUEST_WORD_LIMIT));
    }

    const allResults = [];
    const totalUsage = { wordsProcessed: 0, phrasesGenerated: 0 };

    try {
      for (let index = 0; index < batches.length; index += 1) {
        setProgress({ current: index + 1, total: batches.length });
        const payload = await requestPhraseBatch(batches[index]);
        const results = Array.isArray(payload.results) ? payload.results : [];
        allResults.push(...results);
        totalUsage.wordsProcessed += Number(payload.usage?.wordsProcessed || batches[index].length);
        totalUsage.phrasesGenerated += Number(
          payload.usage?.phrasesGenerated ||
            results.reduce(
              (sum, result) => sum + (Array.isArray(result.phrases) ? result.phrases.length : 0),
              0
            )
        );
        setGeneratedResults([...allResults]);
        setUsage({ ...totalUsage });
      }

      setMessage(
        `${totalUsage.phrasesGenerated} frase${totalUsage.phrasesGenerated === 1 ? "" : "s"} gerada${totalUsage.phrasesGenerated === 1 ? "" : "s"} para ${selectedWords.length} palavra${selectedWords.length === 1 ? "" : "s"}.`
      );
    } catch (generationError) {
      setError(String(generationError.message || generationError));
      if (allResults.length > 0) {
        setMessage("A geracao foi interrompida, mas a previa parcial continua disponivel.");
      }
    } finally {
      setIsGenerating(false);
      setProgress(null);
    }
  }

  async function applyGeneratedPhrases() {
    if (generatedPhraseCount === 0) return;

    try {
      await onApplyGeneratedPhrases(generatedResults);
      setSelectedWordIds([]);
      clearGenerated();
      setMessage("Frases adicionadas ao modulo Frases.");
    } catch (saveError) {
      setError(String(saveError.message || saveError));
    }
  }

  return (
    <SectionCard
      title="Oficina de frases"
      right={
        <span className="phrase-generator-counter">
          {uncoveredWords.length} sem exemplo
        </span>
      }
    >
      <div className="phrase-generator-panel">
        <div className="phrase-generator-intro">
          <div>
            <p className="eyebrow">Aprenda em contexto</p>
            <h3>Escolha o que merece uma frase agora</h3>
            <p>
              Selecione palavras individuais ou todas as palavras salvas que ainda nao aparecem
              em {labels.phrases.toLowerCase()}. O Gengo gera em lotes automaticamente.
            </p>
          </div>
          <div className="phrase-generator-total" aria-label={`${uncoveredWords.length} palavras sem frase`}>
            <strong>{uncoveredWords.length}</strong>
            <span>palavras<br />sem frases</span>
          </div>
        </div>

        <div className="phrase-generator-controls">
          <label className="phrase-generator-field">
            <span>Frases por palavra</span>
            <select
              className="input-field"
              value={count}
              onChange={(event) => setCount(Number(event.target.value))}
              disabled={isGenerating || isSaving}
            >
              {COUNT_OPTIONS.map((option) => (
                <option key={option} value={option}>{option}</option>
              ))}
            </select>
          </label>
          {levelOptions.length > 0 ? (
            <label className="phrase-generator-field">
              <span>{phraseGeneration?.label || "Nivel"}</span>
              <select
                className="input-field"
                value={level}
                onChange={(event) => setLevel(event.target.value)}
                disabled={isGenerating || isSaving}
              >
                {levelOptions.map((option) => (
                  <option key={option} value={option}>{option}</option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="phrase-generator-field phrase-generator-field-wide">
            <span>Intencao da frase</span>
            <select
              className="input-field"
              value={style}
              onChange={(event) => setStyle(event.target.value)}
              disabled={isGenerating || isSaving}
            >
              {PHRASE_STYLES.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </select>
            <small>{selectedStyle.description}</small>
          </label>
        </div>

        <div className="phrase-selection-toolbar">
          <div>
            <strong>Palavras disponiveis</strong>
            <span>{selectedWords.length} de {uncoveredWords.length} selecionadas</span>
          </div>
          <div>
            <GhostButton type="button" onClick={toggleAllWords} disabled={isGenerating || uncoveredWords.length === 0}>
              {allWordsSelected ? "Limpar selecao" : "Selecionar todas"}
            </GhostButton>
            <PrimaryButton type="button" onClick={generateSelectedPhrases} disabled={isGenerating || isSaving || selectedWords.length === 0}>
              {isGenerating
                ? progress
                  ? `Gerando lote ${progress.current}/${progress.total}`
                  : "Gerando..."
                : "Gerar frases"}
            </PrimaryButton>
          </div>
        </div>

        {uncoveredWords.length > 0 ? (
          <div className="phrase-word-grid">
            {uncoveredWords.map((word) => {
              const key = wordKey(word);
              const isSelected = selectedWordIds.includes(key);
              return (
                <label key={key} className={`phrase-word-option ${isSelected ? "phrase-word-option-selected" : ""}`}>
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleWord(word)}
                    disabled={isGenerating || isSaving}
                  />
                  <span className="phrase-word-check" aria-hidden="true">{isSelected ? "✓" : ""}</span>
                  <span className="phrase-word-content">
                    <strong>{word.hanzi}</strong>
                    <span>{word.pinyin}</span>
                    <small>{word.translation}</small>
                  </span>
                </label>
              );
            })}
          </div>
        ) : (
          <div className="phrase-generator-empty">
            <span aria-hidden="true">✓</span>
            <strong>Tudo coberto por contexto</strong>
            <p>As palavras salvas ja aparecem em pelo menos uma frase.</p>
          </div>
        )}

        {message ? <p className="phrase-generator-message" role="status">{message}</p> : null}
        {error ? <p className="phrase-generator-error" role="alert">{error}</p> : null}

        {usage ? (
          <p className="phrase-generator-usage">
            {usage.wordsProcessed} palavras processadas · {usage.phrasesGenerated} frases na previa
          </p>
        ) : null}

        {generatedPhraseCount > 0 ? (
          <div className="phrase-generation-results">
            <div className="phrase-generation-results-heading">
              <div>
                <p className="eyebrow">Revise antes de salvar</p>
                <h3>{generatedPhraseCount} frases prontas</h3>
              </div>
              <div>
                <GhostButton type="button" onClick={clearGenerated} disabled={isGenerating}>Descartar</GhostButton>
                <PrimaryButton type="button" onClick={applyGeneratedPhrases} disabled={isGenerating || isSaving}>
                  Adicionar ao modulo
                </PrimaryButton>
              </div>
            </div>
            <div className="phrase-generation-result-grid">
              {generatedResults.map((result, resultIndex) => (
                <article key={`${result.word}-${resultIndex}`} className="phrase-generation-result">
                  <div className="phrase-generation-result-word">
                    <span>Palavra base</span>
                    <strong>{result.word}</strong>
                  </div>
                  <div className="phrase-generation-result-list">
                    {(result.phrases || []).map((phrase, phraseIndex) => (
                      <div key={`${result.word}-${phrase.script}-${phraseIndex}`} className="phrase-preview-card">
                        <strong>{phrase.script}</strong>
                        <span>{labels.reading}: {phrase.reading}</span>
                        <p>{labels.translation}: {phrase.translation}</p>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </SectionCard>
  );
}
