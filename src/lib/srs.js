const DEFAULT_EASE = 2.5;
const MIN_EASE = 1.3;
const EASY_BONUS = 1.3;
const INTERVAL_MODIFIER = 1;
const NEW_INTERVAL_FACTOR = 0;
const MINIMUM_INTERVAL_DAYS = 1;
const MAXIMUM_INTERVAL_DAYS = 36500;
const HARD_INTERVAL = 1.2;
const LEECH_THRESHOLD = 5;
const GRADUATING_INTERVAL_DAYS = 1;
const EASY_INTERVAL_DAYS = 1;
const LEARNING_STEPS_MINUTES = [1, 10];
const RELEARNING_STEPS_MINUTES = [10];

function minutesToDays(minutes) {
  return minutes / 1440;
}

function minutesFromNow(minutes) {
  const next = new Date();
  next.setMinutes(next.getMinutes() + minutes);
  return next.toISOString();
}

function daysFromNow(days) {
  const next = new Date();
  next.setDate(next.getDate() + days);
  return next.toISOString();
}

function clampInterval(days) {
  return Math.min(MAXIMUM_INTERVAL_DAYS, Math.max(MINIMUM_INTERVAL_DAYS, days));
}

function roundedReviewInterval(days, previousInterval = 0) {
  const rounded = Math.round(days * INTERVAL_MODIFIER);
  return clampInterval(Math.max(rounded, previousInterval + 1));
}

function getLearningSteps(phase) {
  return phase === "relearning" ? RELEARNING_STEPS_MINUTES : LEARNING_STEPS_MINUTES;
}

function getHardLearningDelay(stepIndex, steps) {
  if (stepIndex === 0) {
    if (steps.length > 1) {
      return Math.round((steps[0] + steps[1]) / 2);
    }
    return Math.min(Math.round(steps[0] * 1.5), steps[0] + 1440);
  }

  return steps[stepIndex] || steps[steps.length - 1];
}

function getDaysLate(item) {
  if (!item.dueDate) return 0;
  const due = new Date(item.dueDate);
  if (Number.isNaN(due.getTime())) return 0;
  const diff = Date.now() - due.getTime();
  return Math.max(0, diff / 86400000);
}

export function reviewEventId(provider = globalThis.crypto) {
  if (provider.randomUUID) return provider.randomUUID();
  // Web Crypto still exposes getRandomValues on HTTP LAN origins.
  const bytes = provider.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

export function getDueItems(items) {
  const now = new Date();
  return items.filter((item) => {
    const due = new Date(item.dueDate);
    return !Number.isNaN(due.getTime()) && due <= now;
  });
}

export function isLeech(item) {
  return (item.lapses || 0) >= LEECH_THRESHOLD;
}

export function isLearning(phase) {
  return phase === "learning" || phase === "relearning";
}

export function formatReviewInterval(intervalDays) {
  if (!Number.isFinite(intervalDays)) return "-";

  if (intervalDays < 1) {
    const minutes = Math.max(1, Math.round(intervalDays * 1440));
    return `${minutes} min`;
  }

  const days = Math.round(intervalDays);
  return `${days} dia(s)`;
}

function getPhase(item) {
  return item.phase || (item.reviewsCount === 0 ? "learning" : "review");
}

function handleLearningStep(item, difficulty) {
  const stepIndex = item.stepIndex ?? 0;
  const phase = getPhase(item);
  const steps = getLearningSteps(phase);
  const firstStep = steps[0] || 1;

  if (difficulty === "again") {
    return {
      ...item,
      phase,
      stepIndex: 0,
      intervalDays: minutesToDays(firstStep),
      dueDate: minutesFromNow(0),
    };
  }

  if (difficulty === "hard") {
    const delay = getHardLearningDelay(stepIndex, steps);
    return {
      ...item,
      phase,
      stepIndex,
      intervalDays: minutesToDays(delay),
      dueDate: minutesFromNow(delay),
    };
  }

  if (difficulty === "good") {
    const nextStep = stepIndex + 1;
    if (nextStep >= steps.length) {
      return graduateCard(item, "review");
    }
    const delay = steps[nextStep];
    return {
      ...item,
      phase,
      stepIndex: nextStep,
      intervalDays: minutesToDays(delay),
      dueDate: minutesFromNow(delay),
    };
  }

  if (difficulty === "easy") {
    return graduateCard(item, "review", true);
  }

  return item;
}

function graduateCard(item, nextPhase, easy = false) {
  const currentPhase = getPhase(item);
  let interval = easy ? EASY_INTERVAL_DAYS : GRADUATING_INTERVAL_DAYS;

  if (currentPhase === "relearning" && !easy) {
    interval = clampInterval(Math.round(item.intervalDays || MINIMUM_INTERVAL_DAYS));
  }

  return {
    ...item,
    phase: nextPhase,
    stepIndex: 0,
    intervalDays: interval,
    easeFactor: Number.isFinite(item.easeFactor) ? item.easeFactor : DEFAULT_EASE,
    reviewsCount: (item.reviewsCount || 0) + 1,
    lastReviewedAt: new Date().toISOString(),
    dueDate: daysFromNow(interval),
  };
}

function handleReviewPhase(item, difficulty) {
  let ef = Number.isFinite(item.easeFactor) ? item.easeFactor : DEFAULT_EASE;
  const interval = clampInterval(Number.isFinite(item.intervalDays) ? item.intervalDays : 1);
  const daysLate = getDaysLate(item);
  let nextInterval = 1;
  let nextPhase = "review";

  if (difficulty === "again") {
    ef = Math.max(MIN_EASE, ef - 0.2);
    nextInterval = clampInterval(Math.round(interval * NEW_INTERVAL_FACTOR));
    nextPhase = "relearning";
  } else if (difficulty === "hard") {
    ef = Math.max(MIN_EASE, ef - 0.15);
    nextInterval = roundedReviewInterval((interval + daysLate / 4) * HARD_INTERVAL, interval);
  } else if (difficulty === "good") {
    nextInterval = roundedReviewInterval((interval + daysLate / 2) * ef, interval);
  } else if (difficulty === "easy") {
    ef = Math.min(3.0, ef + 0.15);
    nextInterval = roundedReviewInterval((interval + daysLate) * ef * EASY_BONUS, interval);
  } else {
    throw new Error(`Invalid review difficulty: ${difficulty}`);
  }

  return {
    ...item,
    phase: nextPhase,
    stepIndex: nextPhase === "relearning" ? 0 : item.stepIndex ?? 0,
    intervalDays: nextInterval,
    easeFactor: Number(ef.toFixed(2)),
    reviewsCount: (item.reviewsCount || 0) + 1,
    lapses: difficulty === "again" ? (item.lapses || 0) + 1 : item.lapses || 0,
    lastReviewedAt: new Date().toISOString(),
    dueDate: difficulty === "again" ? minutesFromNow(0) : daysFromNow(nextInterval),
  };
}

export function scheduleReviewItem(item, difficulty) {
  if (!["again", "hard", "good", "easy"].includes(difficulty)) {
    throw new Error(`Invalid review difficulty: ${difficulty}`);
  }

  const phase = getPhase(item);

  if (isLearning(phase)) {
    return handleLearningStep(item, difficulty);
  }

  return handleReviewPhase(item, difficulty);
}

export function reviewDifficultyLabel(difficulty) {
  switch (difficulty) {
    case "again":
      return "Rever agora";
    case "hard":
      return "Difícil";
    case "good":
      return "Bom";
    case "easy":
      return "Fácil";
    default:
      return difficulty;
  }
}
