"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GhostButton, PrimaryButton, SearchInput } from "@/components/study/ui";
import { makeId } from "@/lib/study-schema";
import {
  CONTENT_KIND_INFO,
  CONTENT_KINDS,
  validateContentLanguage,
} from "@/lib/text-schema";

const EMPTY_FORM = {
  kind: "text",
  title: "",
  author: "",
  artist: "",
  composer: "",
  collection: "",
  source: "",
  content: "",
  notes: "",
};

const EDGE_PUNCTUATION = /^[\s\u3001\u3002\uff01\uff1f\u2026\u300c\u300d\u300e\u300f\uff08\uff09(),.!?;:\uff0c\uff1a\uff1b]+|[\s\u3001\u3002\uff01\uff1f\u2026\u300c\u300d\u300e\u300f\uff08\uff09(),.!?;:\uff0c\uff1a\uff1b]+$/gu;

function itemToForm(item) {
  return {
    kind: item?.kind || "text",
    title: item?.title || "",
    author: item?.author || "",
    artist: item?.artist || "",
    composer: item?.composer || "",
    collection: item?.collection || "",
    source: item?.source || "",
    content: item?.content || "",
    notes: item?.notes || "",
  };
}

function kindInfo(kind) {
  return CONTENT_KIND_INFO[kind] || CONTENT_KIND_INFO.text;
}

function itemSubtitle(item) {
  if (item.kind === "song") return item.artist || item.composer || "Artista nao informado";
  return item.author || item.source || "Autoria nao informada";
}

function contentLabel(kind) {
  if (kind === "song") return "Letra";
  if (kind === "poem") return "Poema";
  return "Texto";
}

function dictionaryStatusLabel(status) {
  if (status === "ready") return "Dicionario pronto";
  if (status === "error") return "Dicionario indisponivel";
  if (status === "unavailable") return "Sem dicionario";
  return "Carregando dicionario";
}

function getSelectionRange(root) {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;

  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;

  const prefixRange = range.cloneRange();
  prefixRange.selectNodeContents(root);
  prefixRange.setEnd(range.startContainer, range.startOffset);

  const rawText = range.toString();
  const text = rawText.replace(EDGE_PUNCTUATION, "");
  if (!text || /\s/u.test(text) || text.length > 40) return null;

  const leadingOffset = rawText.indexOf(text);
  const start = prefixRange.toString().length + Math.max(leadingOffset, 0);
  return { start, end: start + text.length, text };
}

function InteractiveContent({ item, rootRef, onSelection, onMarkedWordSelect }) {
  const [tooltip, setTooltip] = useState(null);

  useEffect(() => {
    if (!tooltip) return;
    const close = () => setTooltip(null);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [tooltip]);

  function showTooltip(element, message, id) {
    const rect = element.getBoundingClientRect();
    const gap = 8;
    const width = Math.min(320, document.documentElement.clientWidth - gap * 2);
    const viewportHeight = document.documentElement.clientHeight;
    const above = Math.max(0, rect.top - gap * 2);
    const below = Math.max(0, viewportHeight - rect.bottom - gap * 2);
    const showAbove = above >= 96 || above > below;
    const left = Math.max(gap, Math.min(rect.left + (rect.width - width) / 2, document.documentElement.clientWidth - width - gap));
    setTooltip({
      id,
      message,
      style: {
        width,
        left,
        maxHeight: showAbove ? above : below,
        ...(showAbove ? { bottom: viewportHeight - rect.top + gap } : { top: rect.bottom + gap }),
      },
    });
  }

  useEffect(() => {
    let timeoutId = null;

    function handleSelectionChange() {
      const selection = window.getSelection();
      const root = rootRef.current;
      if (
        !selection ||
        selection.isCollapsed ||
        !root ||
        !root.contains(selection.anchorNode) ||
        !root.contains(selection.focusNode)
      ) {
        return;
      }

      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(onSelection, 60);
    }

    document.addEventListener("selectionchange", handleSelectionChange);
    return () => {
      document.removeEventListener("selectionchange", handleSelectionChange);
      window.clearTimeout(timeoutId);
    };
  }, [onSelection, rootRef]);

  function scheduleSelectionCapture() {
    window.setTimeout(onSelection, 60);
  }

  const segments = [];
  const translations = [...(item.translations || [])]
    .filter((translation) => item.content.slice(translation.start, translation.end) === translation.text)
    .sort((a, b) => a.start - b.start);
  let cursor = 0;

  for (const translation of translations) {
    if (translation.start < cursor) continue;
    if (translation.start > cursor) segments.push(item.content.slice(cursor, translation.start));
    const dictionaryForm =
      translation.dictionaryForm && translation.dictionaryForm !== translation.text
        ? `${translation.text} -> ${translation.dictionaryForm}`
        : "";
    const message = [
      dictionaryForm,
      translation.conjugation,
      translation.reading,
      translation.translation,
    ].filter(Boolean).join(" - ");
    segments.push(
      <mark
        key={translation.id}
        className="song-word-translation"
        tabIndex={0}
        role="button"
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") showTooltip(event.currentTarget, message, translation.id);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse" && document.activeElement !== event.currentTarget) setTooltip(null);
        }}
        onFocus={(event) => showTooltip(event.currentTarget, message, translation.id)}
        onBlur={() => setTooltip(null)}
        onClick={(event) => {
          onMarkedWordSelect(translation);
          showTooltip(event.currentTarget, message, translation.id);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") setTooltip(null);
          else if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onMarkedWordSelect(translation);
            showTooltip(event.currentTarget, message, translation.id);
          }
        }}
        aria-label={`${translation.text}: ${message}`}
      >
        {item.content.slice(translation.start, translation.end)}
      </mark>
    );
    cursor = translation.end;
  }
  if (cursor < item.content.length) segments.push(item.content.slice(cursor));

  return (
    <div
      ref={rootRef}
      className="song-lyrics-text"
      onPointerUp={scheduleSelectionCapture}
      onKeyUp={onSelection}
    >
      {segments}
      {tooltip && translations.some((translation) => translation.id === tooltip.id) && createPortal(
        <div className="song-translation-tooltip" style={tooltip.style} role="tooltip">{tooltip.message}</div>,
        document.body
      )}
    </div>
  );
}

export default function TextLibraryPanel({
  config,
  dictionaryStatus,
  onVocabularyWordSaved,
  onApplyGeneratedPhrases,
}) {
  const language = config.languageCode;
  const phraseGeneration = config.phraseGeneration || {};
  const phraseLevelOptions = phraseGeneration.levels || [];
  const [items, setItems] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [mode, setMode] = useState("view");
  const [form, setForm] = useState(EMPTY_FORM);
  const [query, setQuery] = useState("");
  const [kindFilter, setKindFilter] = useState("all");
  const [selectionRange, setSelectionRange] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isGeneratingPhrases, setIsGeneratingPhrases] = useState(false);
  const [isApplyingPhrases, setIsApplyingPhrases] = useState(false);
  const [phraseCount, setPhraseCount] = useState(2);
  const [phraseLevel, setPhraseLevel] = useState(phraseGeneration.defaultLevel || "");
  const [generatedPhraseResults, setGeneratedPhraseResults] = useState([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const contentRef = useRef(null);

  const selectedItem = items.find((item) => item.id === selectedId) || null;
  const selectedTranslation = useMemo(() => {
    if (!selectedItem || !selectionRange) return null;
    return (
      selectedItem.translations?.find(
        (translation) =>
          translation.start === selectionRange.start && translation.end === selectionRange.end
      ) || null
    );
  }, [selectedItem, selectionRange]);
  const generatedPhraseCount = useMemo(
    () =>
      generatedPhraseResults.reduce(
        (total, result) => total + (Array.isArray(result.phrases) ? result.phrases.length : 0),
        0
      ),
    [generatedPhraseResults]
  );
  const filteredItems = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("pt-BR");
    return items.filter((item) => {
      if (kindFilter !== "all" && item.kind !== kindFilter) return false;
      if (!normalized) return true;
      return [
        item.title,
        item.author,
        item.artist,
        item.composer,
        item.collection,
        item.source,
      ].some((value) => value.toLocaleLowerCase("pt-BR").includes(normalized));
    });
  }, [items, kindFilter, query]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/texts?language=${encodeURIComponent(language)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok || !payload.ok) throw new Error(payload.message || "Falha ao carregar conteudos.");
        setItems(payload.items);
        setSelectedId(payload.items[0]?.id || null);
        if (payload.items.length === 0) {
          setForm(EMPTY_FORM);
          setMode("edit");
        }
      })
      .catch((loadError) => {
        if (loadError.name !== "AbortError") setError(String(loadError.message || loadError));
      })
      .finally(() => setIsLoading(false));

    return () => controller.abort();
  }, [language]);

  function selectItem(item) {
    setSelectedId(item.id);
    setMode("view");
    setSelectionRange(null);
    setMessage("");
    setError("");
  }

  function startNewItem(kind = kindFilter === "all" ? "text" : kindFilter) {
    setSelectedId(null);
    setForm({ ...EMPTY_FORM, kind });
    setMode("edit");
    setSelectionRange(null);
    setMessage("");
    setError("");
  }

  function startEditing() {
    if (!selectedItem) return;
    setForm(itemToForm(selectedItem));
    setMode("edit");
    setMessage("");
    setError("");
  }

  function cancelEditing() {
    if (!selectedItem) setSelectedId(items[0]?.id || null);
    setMode("view");
    setError("");
  }

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function requestJson(url, options) {
    const response = await fetch(url, options);
    const payload = await response.json();
    if (!response.ok || !payload.ok) throw new Error(payload.message || "Nao foi possivel concluir a operacao.");
    return payload;
  }

  function mergeSavedItem(item) {
    setItems((current) => [item, ...current.filter((currentItem) => currentItem.id !== item.id)]);
    setSelectedId(item.id);
  }

  async function saveForm(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    const label = kindInfo(form.kind).label.toLowerCase();
    if (!form.title.trim()) {
      setError(`Informe o titulo do ${label}.`);
      return;
    }
    if (!form.content.trim()) {
      setError(`Informe o conteudo do ${label}.`);
      return;
    }
    const languageError = validateContentLanguage(form.content, language);
    if (languageError) {
      setError(languageError);
      return;
    }

    setIsSaving(true);
    try {
      const isEditing = Boolean(selectedItem);
      const contentChanged = isEditing && selectedItem.content !== form.content.trim();
      const kindChanged = isEditing && selectedItem.kind !== form.kind;
      const payload = await requestJson("/api/texts", {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEditing ? selectedItem : {}),
          ...form,
          language,
          translations: contentChanged || kindChanged ? [] : selectedItem?.translations || [],
        }),
      });
      mergeSavedItem(payload.item);
      setKindFilter("all");
      setMode("view");
      setMessage(isEditing ? "Alteracoes salvas." : `${kindInfo(payload.item.kind).label} adicionado.`);
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setIsSaving(false);
    }
  }

  async function removeSelectedItem() {
    if (!selectedItem || !window.confirm(`Excluir "${selectedItem.title}"?`)) return;
    setIsSaving(true);
    setError("");
    try {
      await requestJson("/api/texts", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selectedItem.id, language }),
      });
      const remaining = items.filter((item) => item.id !== selectedItem.id);
      setItems(remaining);
      setSelectedId(remaining[0]?.id || null);
      setMode(remaining.length ? "view" : "edit");
      setForm(EMPTY_FORM);
      setMessage("Conteudo excluido.");
    } catch (deleteError) {
      setError(deleteError.message);
    } finally {
      setIsSaving(false);
    }
  }

  function captureSelection() {
    const nextSelection = contentRef.current ? getSelectionRange(contentRef.current) : null;
    if (!nextSelection) return;
    setSelectionRange(nextSelection);
    setGeneratedPhraseResults([]);
    setError("");
  }

  function selectMarkedTranslation(translation) {
    setSelectionRange({
      start: translation.start,
      end: translation.end,
      text: translation.text,
    });
    setGeneratedPhraseResults([]);
    setError("");
  }

  async function removeSelectedMark() {
    if (!selectedItem || !selectedTranslation) return;

    setIsSaving(true);
    setError("");
    setMessage("");
    try {
      const payload = await requestJson("/api/texts", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...selectedItem,
          language,
          translations: selectedItem.translations.filter(
            (translation) => translation.id !== selectedTranslation.id
          ),
        }),
      });
      mergeSavedItem(payload.item);
      setSelectionRange(null);
      window.getSelection()?.removeAllRanges();
      setMessage("Marcacao removida do texto. A palavra continua no vocabulario.");
    } catch (removeError) {
      setError(removeError.message);
    } finally {
      setIsSaving(false);
    }
  }

  async function generatePhrasesForSelection() {
    if (!selectionRange) {
      setError("Selecione uma palavra antes de gerar frases.");
      return;
    }

    setIsGeneratingPhrases(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/ai/generate-phrases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language,
          count: phraseCount,
          level: phraseLevel || undefined,
          words: [
            {
              script: selectedTranslation?.dictionaryForm || selectionRange.text,
              reading: selectedTranslation?.reading || "",
              translation: selectedTranslation?.translation || "",
            },
          ],
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        throw new Error(payload.message || "Nao foi possivel gerar frases.");
      }

      const results = Array.isArray(payload.results) ? payload.results : [];
      setGeneratedPhraseResults(results);
      setMessage(
        results.length > 0
          ? "Frases geradas para a palavra selecionada."
          : "Nenhuma frase foi gerada."
      );
    } catch (generationError) {
      setGeneratedPhraseResults([]);
      setError(generationError.message);
    } finally {
      setIsGeneratingPhrases(false);
    }
  }

  async function saveGeneratedPhrases() {
    if (!onApplyGeneratedPhrases || generatedPhraseCount === 0) return;

    setIsApplyingPhrases(true);
    setError("");
    try {
      await onApplyGeneratedPhrases(generatedPhraseResults);
      setGeneratedPhraseResults([]);
      setMessage("Frases adicionadas ao modulo de frases.");
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setIsApplyingPhrases(false);
    }
  }

  async function translateSelection() {
    if (!selectedItem || !selectionRange) {
      setError("Selecione apenas uma palavra do conteudo antes de traduzir.");
      return;
    }
    if (dictionaryStatus !== "ready") {
      setError("O dicionario ainda nao esta pronto. Aguarde alguns instantes.");
      return;
    }

    setIsTranslating(true);
    setError("");
    setMessage("");
    try {
      const payload = await requestJson(
        `${config.dictionary.endpoint}?q=${encodeURIComponent(selectionRange.text)}&limit=20`,
        { method: "GET" }
      );
      const exactFields = config.dictionary.exactMatchFields || [];
      const match = (payload.results || []).find((result) =>
        exactFields.some((field) => result[field] === selectionRange.text)
      );
      if (!match) {
        setError(`"${selectionRange.text}" nao foi encontrada no dicionario.`);
        return;
      }

      const readingField = config.dictionary.resultReadingField || "pinyin";
      const nextTranslation = {
        id: makeId("translation"),
        ...selectionRange,
        reading: match[readingField] || "",
        translation: match.translation || "",
        source: payload.source || "",
        dictionaryForm: match.dictionaryForm || match[config.dictionary.resultScriptField] || "",
        conjugation: match.conjugation || "",
      };
      const saved = await requestJson("/api/texts/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language,
          textId: selectedItem.id,
          translation: nextTranslation,
        }),
      });
      mergeSavedItem(saved.item);
      onVocabularyWordSaved?.(saved.word);
      setSelectionRange(null);
      window.getSelection()?.removeAllRanges();
      setMessage(
        saved.wordCreated
          ? `"${nextTranslation.text}" foi marcada e "${saved.word.hanzi}" foi adicionada a revisao.`
          : `"${nextTranslation.text}" foi marcada; "${saved.word.hanzi}" ja estava no vocabulario.`
      );
    } catch (translationError) {
      setError(translationError.message);
    } finally {
      setIsTranslating(false);
    }
  }

  const currentInfo = kindInfo(selectedItem?.kind || form.kind);

  return (
    <section className="songs-workspace" aria-label="Biblioteca de textos">
      <aside className="songs-library">
        <div className="songs-library-header">
          <div>
            <h2 className="text-xl font-semibold">Biblioteca de textos</h2>
          </div>
          <button className="gengo-primary" type="button" onClick={() => startNewItem()}>Novo conteúdo</button>
        </div>
        <SearchInput value={query} onChange={setQuery} placeholder="Buscar titulo, autor ou artista" />
        <div className="content-kind-filters" aria-label="Filtrar por tipo">
          <button type="button" className={kindFilter === "all" ? "active" : ""} onClick={() => setKindFilter("all")}>Todos</button>
          {CONTENT_KINDS.map((kind) => (
            <button type="button" key={kind} className={kindFilter === kind ? "active" : ""} onClick={() => setKindFilter(kind)}>
              {kindInfo(kind).plural}
            </button>
          ))}
        </div>
        {isLoading ? <p className="songs-empty">Carregando sua coleção…</p> : null}
        {!isLoading && !error && filteredItems.length === 0 ? <p className="songs-empty">Nenhum conteúdo encontrado.</p> : null}
        <ul className="songs-list" aria-label="Conteúdos salvos">
          {filteredItems.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => selectItem(item)}
                aria-pressed={item.id === selectedId}
                className={`song-list-item ${item.id === selectedId ? "song-list-item-active" : ""}`}
              >
                <span className="song-list-glyph" aria-hidden="true">{kindInfo(item.kind).glyph}</span>
                <span className="min-w-0 text-left">
                  <strong className="block truncate">{item.title}</strong>
                  <span className="block truncate text-xs">{itemSubtitle(item)}</span>
                </span>
                <span className="song-annotation-count" title="Palavras traduzidas">{item.translations?.length || 0}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className={`dictionary-memory-status dictionary-memory-${dictionaryStatus}`}>
          <span aria-hidden="true" />
          {dictionaryStatusLabel(dictionaryStatus)}
        </div>
      </aside>

      <div className="songs-main-panel">
        {error ? <div className="song-feedback song-feedback-error" role="alert">{error}</div> : null}
        {message ? <div className="song-feedback song-feedback-success" role="status">{message}</div> : null}

        {mode === "edit" ? (
          <form onSubmit={saveForm} className="song-editor">
            <div className="song-editor-heading">
              <div>
                <p className="eyebrow">{selectedItem ? "Editando" : "Novo conteudo"}</p>
                <h2 className="text-2xl font-semibold">
                  {selectedItem ? selectedItem.title : `Adicionar em ${language === "ja" ? "japones" : "mandarim"}`}
                </h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {selectedItem || items.length ? <GhostButton type="button" onClick={cancelEditing}>Cancelar</GhostButton> : null}
                <PrimaryButton type="submit" disabled={isSaving}>{isSaving ? "Salvando..." : "Salvar conteudo"}</PrimaryButton>
              </div>
            </div>

            <fieldset className="content-kind-picker">
              <legend>Tipo de conteudo</legend>
              {CONTENT_KINDS.map((kind) => (
                <button type="button" key={kind} className={form.kind === kind ? "active" : ""} onClick={() => updateForm("kind", kind)}>
                  <span aria-hidden="true">{kindInfo(kind).glyph}</span>
                  {kindInfo(kind).label}
                </button>
              ))}
            </fieldset>

            <div className="song-fields-grid">
              <label className="song-field song-field-wide">
                <span>Titulo *</span>
                <input className="input-field" value={form.title} onChange={(event) => updateForm("title", event.target.value)} placeholder={`Titulo do ${currentInfo.label.toLowerCase()}`} />
              </label>

              {form.kind === "song" ? (
                <>
                  <label className="song-field"><span>Cantor / Banda</span><input className="input-field" value={form.artist} onChange={(event) => updateForm("artist", event.target.value)} placeholder="Nome do artista" /></label>
                  <label className="song-field"><span>Compositor</span><input className="input-field" value={form.composer} onChange={(event) => updateForm("composer", event.target.value)} placeholder="Nome do compositor" /></label>
                  <label className="song-field song-field-wide"><span>Album</span><input className="input-field" value={form.collection} onChange={(event) => updateForm("collection", event.target.value)} placeholder="Album ou colecao" /></label>
                </>
              ) : (
                <>
                  <label className="song-field"><span>Autor</span><input className="input-field" value={form.author} onChange={(event) => updateForm("author", event.target.value)} placeholder="Nome do autor" /></label>
                  <label className="song-field"><span>{form.kind === "poem" ? "Obra / Coletanea" : "Colecao / Categoria"}</span><input className="input-field" value={form.collection} onChange={(event) => updateForm("collection", event.target.value)} placeholder="Onde este conteudo pertence" /></label>
                  <label className="song-field song-field-wide"><span>Fonte</span><input className="input-field" value={form.source} onChange={(event) => updateForm("source", event.target.value)} placeholder="Livro, site ou referencia" /></label>
                </>
              )}

              <label className="song-field song-field-full">
                <span>{contentLabel(form.kind)} em {language === "ja" ? "japones" : "mandarim"} *</span>
                <textarea className="input-field song-lyrics-editor" value={form.content} onChange={(event) => updateForm("content", event.target.value)} placeholder={`Cole ou escreva o ${contentLabel(form.kind).toLowerCase()} aqui...`} lang={language} />
                <small>Ao alterar o conteudo ou seu tipo, as marcacoes antigas sao removidas para manter as posicoes corretas.</small>
              </label>
              <label className="song-field song-field-full">
                <span>Anotacoes</span>
                <textarea className="input-field h-24" value={form.notes} onChange={(event) => updateForm("notes", event.target.value)} placeholder="Contexto, interpretacao ou pontos para estudar" />
              </label>
            </div>
          </form>
        ) : selectedItem ? (
          <article className="song-reader">
            <header className="song-reader-header">
              <div>
                <p className="eyebrow">{currentInfo.label}</p>
                <h2>{selectedItem.title}</h2>
                <p className="song-byline">{itemSubtitle(selectedItem)}</p>
                <div className="song-meta-row">
                  {selectedItem.collection ? <span>{selectedItem.kind === "song" ? "Album" : "Colecao"}: {selectedItem.collection}</span> : null}
                  {selectedItem.kind === "song" && selectedItem.composer ? <span>Compositor: {selectedItem.composer}</span> : null}
                  {selectedItem.source ? <span>Fonte: {selectedItem.source}</span> : null}
                  <span>{selectedItem.translations?.length || 0} palavras marcadas</span>
                </div>
              </div>
              <div className="song-reader-actions">
                <GhostButton type="button" onClick={startEditing}>Editar</GhostButton>
                <GhostButton type="button" onClick={removeSelectedItem} className="border-red-300 text-red-700">Excluir</GhostButton>
              </div>
            </header>

            <div
              className={`song-translation-toolbar ${
                selectionRange ? "song-translation-toolbar-active" : ""
              }`}
            >
              <div>
                <strong>
                  {selectionRange
                    ? `${selectedTranslation ? "Marcada" : "Selecionada"}: ${selectionRange.text}`
                    : "Selecione uma palavra no conteudo"}
                </strong>
                <p>Depois escolha uma acao. Palavras marcadas ficam coloridas e podem ser tocadas para editar.</p>
              </div>
              <div className="song-translation-actions">
                <PrimaryButton
                  type="button"
                  onClick={translateSelection}
                  disabled={!selectionRange || isTranslating || dictionaryStatus !== "ready"}
                >
                  {isTranslating ? "Traduzindo..." : "Traduzir selecao"}
                </PrimaryButton>
                <GhostButton
                  type="button"
                  onClick={generatePhrasesForSelection}
                  disabled={!selectionRange || isGeneratingPhrases || isApplyingPhrases}
                >
                  {isGeneratingPhrases ? "Gerando..." : "Gerar frases"}
                </GhostButton>
                {selectedTranslation ? (
                  <GhostButton
                    type="button"
                    onClick={removeSelectedMark}
                    disabled={isSaving || isGeneratingPhrases || isApplyingPhrases}
                    className="border-red-300 text-red-700 hover:bg-red-50"
                  >
                    Remover marcacao
                  </GhostButton>
                ) : null}
              </div>
            </div>

            {selectionRange ? (
              <div className="song-phrase-options">
                <label htmlFor="text-phrase-count">Frases</label>
                <select
                  id="text-phrase-count"
                  className="input-field"
                  value={phraseCount}
                  onChange={(event) => setPhraseCount(Number(event.target.value))}
                  disabled={isGeneratingPhrases || isApplyingPhrases}
                >
                  {[1, 2, 3, 4, 5].map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
                {phraseLevelOptions.length > 0 ? (
                  <>
                    <label htmlFor="text-phrase-level">
                      {phraseGeneration.label || "Nivel"}
                    </label>
                    <select
                      id="text-phrase-level"
                      className="input-field"
                      value={phraseLevel}
                      onChange={(event) => setPhraseLevel(event.target.value)}
                      disabled={isGeneratingPhrases || isApplyingPhrases}
                    >
                      {phraseLevelOptions.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </>
                ) : null}
              </div>
            ) : null}

            {generatedPhraseCount > 0 ? (
              <div className="song-generated-phrases">
                <div className="song-generated-phrases-heading">
                  <strong>
                    {generatedPhraseCount} frase{generatedPhraseCount === 1 ? "" : "s"} para{" "}
                    {selectionRange?.text}
                  </strong>
                  <GhostButton
                    type="button"
                    onClick={saveGeneratedPhrases}
                    disabled={isApplyingPhrases || isGeneratingPhrases}
                  >
                    {isApplyingPhrases ? "Salvando..." : "Adicionar ao modulo frases"}
                  </GhostButton>
                </div>
                {generatedPhraseResults
                  .flatMap((result) => result.phrases || [])
                  .map((phrase, index) => (
                    <article key={`${phrase.script}-${index}`} className="song-generated-phrase">
                      <strong>{phrase.script}</strong>
                      <span>{phrase.reading}</span>
                      <p>{phrase.translation}</p>
                    </article>
                  ))}
              </div>
            ) : null}

            <InteractiveContent
              item={selectedItem}
              rootRef={contentRef}
              onSelection={captureSelection}
              onMarkedWordSelect={selectMarkedTranslation}
            />
            {selectedItem.notes ? <aside className="song-notes"><strong>Anotacoes</strong><p>{selectedItem.notes}</p></aside> : null}
          </article>
        ) : (
          <div className="song-reader-empty">
            <span aria-hidden="true">T</span>
            <h2>Abra um conteudo para estudar</h2>
            <p>Selecione um item salvo ou adicione um texto, uma musica ou um poema.</p>
            <PrimaryButton type="button" onClick={() => startNewItem()}>Adicionar conteudo</PrimaryButton>
          </div>
        )}
      </div>
    </section>
  );
}
