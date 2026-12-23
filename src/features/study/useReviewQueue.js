"use client";

import { useEffect, useRef, useState } from "react";
import { scheduleReviewItem } from "@/lib/srs";

function cardKey(review) {
  return JSON.stringify([review.language, review.section, review.id]);
}

function retryDelay(response, attempts) {
  const backoff = Math.min(60_000, 1_000 * 2 ** Math.min(attempts, 6));
  const header = response?.headers.get("Retry-After");
  if (!header) return backoff;
  const seconds = Number(header);
  const delay = Number.isFinite(seconds) ? seconds * 1_000 : Date.parse(header) - Date.now();
  return Number.isFinite(delay) ? Math.min(2_147_483_647, Math.max(backoff, delay)) : backoff;
}

export function applyPendingReviews(data, reviews, language) {
  if (!reviews.some((review) => review.language === language)) return data;
  const byCard = Map.groupBy(reviews, cardKey);
  return Object.fromEntries(Object.entries(data).map(([section, items]) => {
    if (!["words", "grammar", "phrases"].includes(section)) return [section, items];
    return [section, items.map((item) => {
      const pending = byCard.get(cardKey({ language, section, id: item.id })) ?? [];
      return pending.reduce((current, review) => {
        if (current.reviewRevision !== review.reviewRevision) return current;
        return { ...scheduleReviewItem(current, review.difficulty, review.reviewedAt),
          reviewRevision: current.reviewRevision + 1 };
      }, item);
    })];
  }));
}

export function useReviewQueue({ accountId, language, setData, isLoading }) {
  const prefix = "gengo-review-event:" + accountId + ":";
  const [reviews, setReviews] = useState([]);
  const [rejected, setRejected] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const volatile = useRef(new Map());
  const wake = useRef(null);

  function enqueue(review) {
    const key = prefix + review.eventId;
    try {
      localStorage.setItem(key, JSON.stringify(review));
    } catch {
      volatile.current.set(key, review);
      setStorageError(true);
    }
    setReviews((current) => [...current, review]);
    wake.current?.();
  }

  useEffect(() => {
    if (isLoading) return undefined;
    const memory = volatile.current;
    const controller = new AbortController();
    const retries = new Map();
    let sending = false;
    let timer;

    function pendingReviews() {
      const pending = new Map([...memory].filter(([key]) => key.startsWith(prefix)));
      try {
        for (let index = 0; index < localStorage.length; index++) {
          const key = localStorage.key(index);
          if (!key?.startsWith(prefix)) continue;
          try {
            const review = JSON.parse(localStorage.getItem(key));
            if (review) pending.set(key, review);
          } catch {
            // Ignore an unreadable entry without interrupting other cards.
          }
        }
      } catch {
        setStorageError(true);
      }
      return [...pending.values()].sort((a, b) => a.reviewRevision - b.reviewRevision);
    }

    function remove(review) {
      const key = prefix + review.eventId;
      if (!memory.delete(key)) localStorage.removeItem(key);
      retries.delete(review.eventId);
    }

    async function sync() {
      if (sending || controller.signal.aborted) return;
      clearTimeout(timer);
      sending = true;
      try {
        while (!controller.signal.aborted) {
          const pending = pendingReviews();
          setReviews(pending);
          if (!pending.length || navigator.onLine === false) return;

          const firstByCard = [...Map.groupBy(pending, cardKey).values()].map(([first]) => first);
          const nextAttempt = (review) => retries.get(review.eventId)?.at ?? 0;
          const review = firstByCard.find((entry) => nextAttempt(entry) <= Date.now());
          if (!review) {
            const delay = Math.min(...firstByCard.map(nextAttempt)) - Date.now();
            timer = setTimeout(sync, delay);
            return;
          }

          let response;
          try {
            response = await fetch("/api/reviews", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...review, accountId }),
              signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
            });
            if (controller.signal.aborted) return;
            if ([400, 404, 409, 422].includes(response.status)) {
              for (const entry of pendingReviews()) {
                if (cardKey(entry) === cardKey(review)) remove(entry);
              }
              setRejected(true);
              continue;
            }
            if (response.ok) {
              const result = await response.json();
              if (controller.signal.aborted) return;
              if (result.ok) {
                if (result.item && review.language === language) {
                  setData((before) => ({
                    ...before,
                    [review.section]: before[review.section].map((item) =>
                      item.id === review.id && item.reviewRevision <= result.item.reviewRevision
                        ? { ...item, ...result.item }
                        : item
                    ),
                  }));
                }
                remove(review);
                continue;
              }
            }
          } catch {
            if (controller.signal.aborted) return;
          }
          const attempts = retries.get(review.eventId)?.attempts ?? 0;
          retries.set(review.eventId, { attempts: attempts + 1, at: Date.now() + retryDelay(response, attempts) });
        }
      } finally {
        sending = false;
      }
    }

    wake.current = () => queueMicrotask(sync);
    wake.current();
    window.addEventListener("online", sync);
    return () => {
      wake.current = null;
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener("online", sync);
    };
  }, [accountId, isLoading, language, prefix, setData]);

  return { enqueue, reviews, rejected, storageError, clearRejected: () => setRejected(false) };
}
