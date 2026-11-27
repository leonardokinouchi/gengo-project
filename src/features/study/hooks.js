"use client";

import { useEffect, useRef, useState } from "react";
import { DEFAULT_STUDY_DATA } from "@/lib/study-schema";

export function useStudyData(language) {
  const [data, setData] = useState(DEFAULT_STUDY_DATA);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");

  useEffect(() => {
    let isMounted = true;

    async function loadData() {
      setIsLoading(true);
      setError("");

      try {
        const response = await fetch(`/api/study-data?language=${encodeURIComponent(language)}`, {
          cache: "no-store",
        });
        const payload = await response.json();

        if (!response.ok || !payload.ok) {
          throw new Error(payload.message || "Nao foi possivel carregar os dados.");
        }

        if (isMounted) {
          setData(payload.data);
        }
      } catch (loadError) {
        if (isMounted) {
          setError(String(loadError));
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadData();

    return () => {
      isMounted = false;
    };
  }, [language]);

  async function persistData(nextData) {
    const changes = ["words", "grammar", "phrases"].flatMap((section) => {
      const before = new Map(data[section].map((item) => [item.id, item]));
      const after = new Map(nextData[section].map((item) => [item.id, item]));
      return [
        ...[...after.values()].filter((item) => before.get(item.id) !== item)
          .map((item) => ({ section, id: item.id, values: item })),
        ...[...before.keys()].filter((id) => !after.has(id))
          .map((id) => ({ section, id, values: null })),
      ];
    });
    if (!changes.length) return true;
    setIsSaving(true);
    setError("");
    setSaveMessage("");

    try {
      const response = await fetch("/api/study-data", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language, changes }),
      });

      const payload = await response.json();

      if (!response.ok || !payload.ok) {
        throw new Error(payload.message || "Nao foi possivel salvar os dados.");
      }

      setData(payload.data);
      setSaveMessage("Alterações salvas.");
      return true;
    } catch (saveError) {
      setError(saveError.message || "Não foi possível salvar.");
      return false;
    } finally {
      setIsSaving(false);
      window.setTimeout(() => setSaveMessage(""), 1800);
    }
  }

  return {
    data,
    setData,
    isLoading,
    isSaving,
    error,
    saveMessage,
    persistData,
  };
}

export function useWordLookup({ activeTab, value, config, setWordForm }) {
  const [wordSuggestions, setWordSuggestions] = useState([]);
  const [isWordLookupLoading, setIsWordLookupLoading] = useState(false);
  const [wordLookupError, setWordLookupError] = useState("");
  const [dictionaryAttribution, setDictionaryAttribution] = useState("");
  const lookupRequestRef = useRef(0);

  useEffect(() => {
    const query = value.trim();
    if (!config.dictionary.enabled || activeTab !== "words" || query.length < 1) {
      return undefined;
    }

    const currentRequestId = lookupRequestRef.current + 1;
    lookupRequestRef.current = currentRequestId;

    const timeoutId = window.setTimeout(async () => {
      setIsWordLookupLoading(true);
      setWordLookupError("");

      try {
        const endpoint = config.dictionary.endpoint || "/api/dictionary/search";
        const response = await fetch(
          `${endpoint}?q=${encodeURIComponent(query)}&limit=50`
        );
        const payload = await response.json();

        if (lookupRequestRef.current !== currentRequestId) return;

        if (!response.ok || !payload.ok) {
          throw new Error(payload.message || "Nao foi possivel consultar o dicionario.");
        }

        const results = Array.isArray(payload.results) ? payload.results : [];
        setWordSuggestions(results);
        setDictionaryAttribution(payload.attribution || "");

        const exactMatch = results.find((item) =>
          config.dictionary.exactMatchFields.some((field) => item[field] === query)
        );

        if (exactMatch) {
          const scriptField = config.dictionary.resultScriptField || "hanzi";
          const readingField = config.dictionary.resultReadingField || "pinyin";
          setWordForm((prev) => ({
            ...prev,
            hanzi: exactMatch[scriptField] || prev.hanzi,
            pinyin: exactMatch[readingField] || prev.pinyin,
            translation: exactMatch.translation || prev.translation,
          }));
        }
      } catch (lookupError) {
        if (lookupRequestRef.current !== currentRequestId) return;
        setWordLookupError(String(lookupError));
        setWordSuggestions([]);
      } finally {
        if (lookupRequestRef.current === currentRequestId) {
          setIsWordLookupLoading(false);
        }
      }
    }, 350);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [activeTab, config, setWordForm, value]);

  function resetWordLookup() {
    setWordSuggestions([]);
    setWordLookupError("");
    setIsWordLookupLoading(false);
  }

  return {
    wordSuggestions,
    isWordLookupLoading,
    wordLookupError,
    dictionaryAttribution,
    resetWordLookup,
    setWordSuggestions,
    setWordLookupError,
  };
}

export function useDictionaryWarmup(config) {
  const [status, setStatus] = useState(() =>
    config.dictionary?.enabled && config.dictionary?.endpoint ? "loading" : "unavailable"
  );

  useEffect(() => {
    const controller = new AbortController();
    const endpoint = config.dictionary?.endpoint;

    if (!config.dictionary?.enabled || !endpoint) {
      return () => controller.abort();
    }

    fetch(`${endpoint}?warm=1`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Dictionary warmup failed");
        setStatus("ready");
      })
      .catch((error) => {
        if (error.name !== "AbortError") setStatus("error");
      });

    return () => controller.abort();
  }, [config]);

  return status;
}
