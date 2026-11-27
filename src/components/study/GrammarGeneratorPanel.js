"use client";

import { useMemo, useState } from "react";
import { GhostButton, PrimaryButton, SectionCard } from "@/components/study/ui";

function parseTopics(input) {
  return input
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 5);
}

export default function GrammarGeneratorPanel({
  language,
  labels,
  grammarGeneration,
  isSaving,
  onApplyGeneratedGrammar,
}) {
  const levelOptions = grammarGeneration?.levels || [];
  const [level, setLevel] = useState(grammarGeneration?.defaultLevel || "");
  const [topicsInput, setTopicsInput] = useState("");
  const [generatedResults, setGeneratedResults] = useState([]);
  const [usage, setUsage] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);

  const topics = useMemo(() => parseTopics(topicsInput), [topicsInput]);
  const generatedGrammarCount = useMemo(
    () =>
      generatedResults.reduce(
        (sum, result) => sum + (Array.isArray(result.grammar) ? result.grammar.length : 0),
        0
      ),
    [generatedResults]
  );

  async function generateGrammarBatch() {
    setIsGenerating(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/ai/generate-grammar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language,
          count: 1,
          level: level || undefined,
          topics: topics.length > 0 ? topics : undefined,
        }),
      });

      const payload = await response.json();

      if (!response.ok || !payload.ok) {
        throw new Error(payload.message || "Nao foi possivel gerar gramatica.");
      }

      setGeneratedResults(Array.isArray(payload.results) ? payload.results : []);
      setUsage(payload.usage || null);
      setMessage(
        payload.message ||
          (topics.length > 0
            ? "Topicos de gramatica gerados com sucesso."
            : "Topicos fundamentais gerados com sucesso.")
      );
    } catch (generationError) {
      setGeneratedResults([]);
      setUsage(null);
      setError(String(generationError));
    } finally {
      setIsGenerating(false);
    }
  }

  async function applyGeneratedGrammar() {
    if (generatedResults.length === 0) return;

    setError("");
    setMessage("");
    try {
      await onApplyGeneratedGrammar(generatedResults);
      setGeneratedResults([]);
      setUsage(null);
      setMessage("Pontos de gramática adicionados na lista atual.");
    } catch (error) {
      setError(error.message);
    }
  }

  return (
    <SectionCard title="Gerar Gramatica">
      <div className="space-y-4">
        <p className="text-sm text-[var(--ink-soft)]">
          Gere pontos de {labels.grammar.toLowerCase()} automaticamente para este idioma. Voce
          pode deixar a IA escolher os topicos fundamentais ou informar topicos especificos, um
          por linha.
        </p>

        <div className="space-y-2">
          <label className="text-sm text-[var(--ink-soft)]" htmlFor="grammar-generator-topics">
            Topicos especificos (opcional)
          </label>
          <textarea
            id="grammar-generator-topics"
            className="input-field textarea-field h-28 w-full"
            placeholder={"Exemplo:\nparticula は (wa)\nforma て\nexpressao 〜たい"}
            value={topicsInput}
            onChange={(event) => setTopicsInput(event.target.value)}
            disabled={isGenerating || isSaving}
          />
          <p className="text-xs text-[var(--ink-muted)]">
            {topics.length > 0
              ? `${topics.length} topico(s) informado(s). Maximo: 5.`
              : "Sem topicos informados: a API vai gerar topicos fundamentais do idioma."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-[var(--ink-soft)]">1 item por topico</span>
          {levelOptions.length > 0 ? (
            <>
              <label className="text-sm text-[var(--ink-soft)]" htmlFor="grammar-generator-level">
                {grammarGeneration?.label || "Nivel"}
              </label>
              <select
                id="grammar-generator-level"
                className="input-field min-w-24"
                value={level}
                onChange={(event) => setLevel(event.target.value)}
                disabled={isGenerating || isSaving}
              >
                {levelOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </>
          ) : null}
          <PrimaryButton type="button" onClick={generateGrammarBatch} disabled={isGenerating || isSaving}>
            {isGenerating ? "Gerando..." : "Gerar gramatica"}
          </PrimaryButton>
          {generatedResults.length > 0 ? (
            <GhostButton type="button" onClick={applyGeneratedGrammar} disabled={isGenerating || isSaving}>
              Adicionar {generatedGrammarCount} item(ns)
            </GhostButton>
          ) : null}
        </div>

        {message ? <p className="text-sm text-[var(--jade)]">{message}</p> : null}
        {error ? <p className="text-sm text-[var(--cinnabar)]">{error}</p> : null}

        {usage ? (
          <p className="text-xs text-[var(--ink-muted)]">
            Topicos processados: {usage.topicsProcessed} | Itens gerados: {usage.grammarGenerated}
          </p>
        ) : null}

        {generatedResults.length > 0 ? (
          <div className="space-y-3">
            {generatedResults.map((result, resultIndex) => (
              <div key={`${result.topic}-${resultIndex}`} className="item-card rounded-xl p-4">
                <p className="text-sm font-semibold text-[var(--ink-strong)]">
                  Topico base: {result.topic}
                </p>
                <div className="mt-3 space-y-3">
                  {(result.grammar || []).map((item, grammarIndex) => (
                    <div key={`${result.topic}-${grammarIndex}`} className="rounded-lg bg-amber-50/80 p-3">
                      <p className="font-medium text-[var(--ink-strong)]">{item.title}</p>
                      <p className="mt-1 text-sm text-[var(--ink-soft)]">{item.explanation}</p>
                      <p className="mt-2 text-sm text-[var(--ink-soft)]">Exemplo: {item.example}</p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </SectionCard>
  );
}
