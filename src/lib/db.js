import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DATA_DIRECTORY, FREE_ITEMS, RequestError } from "@/lib/accounts";
import { scheduleReviewItem } from "@/lib/srs";
import {
  DEFAULT_LANGUAGE,
  DEFAULT_STUDY_DATA,
  normalizeStudyData,
  normalizeStudyWord,
} from "@/lib/study-schema";
import { normalizeStudyText } from "@/lib/text-schema";

const SRS_TIMESTAMP_TABLES = ["words", "grammar", "phrases"];
const TIMEZONE_SUFFIX_PATTERN = /(z|[+-]\d{2}:?\d{2})$/i;

const initializedAccounts = new Set();

export function requireLanguage(value) {
  if (value !== "ja" && value !== "zh") throw new RequestError(400, "Idioma inválido.");
  return value;
}

export function withStudyDatabase(account, operation) {
  if (!/^(owner|[a-f0-9-]{36})$/.test(account.id)) throw new Error("Invalid internal account ID");
  const directory = path.join(DATA_DIRECTORY, "users");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const connection = new Database(path.join(directory, account.id + ".sqlite3"));
  try {
    connection.pragma("foreign_keys = ON");
    if (!initializedAccounts.has(account.id)) {
      connection.pragma("journal_mode = WAL");
      initializeDatabase(connection);
      initializedAccounts.add(account.id);
    }
    return operation(connection);
  } finally {
    connection.close();
  }
}

function initializeDatabase(connection) {
  connection.exec(`
    CREATE TABLE IF NOT EXISTS words (
      id TEXT PRIMARY KEY,
      language TEXT NOT NULL DEFAULT 'zh',
      hanzi TEXT NOT NULL,
      pinyin TEXT NOT NULL,
      translation TEXT NOT NULL,
      created_at TEXT NOT NULL,
      reviews_count INTEGER NOT NULL DEFAULT 0,
      interval_days REAL NOT NULL DEFAULT 0,
      ease_factor REAL NOT NULL DEFAULT 2.5,
      due_date TEXT NOT NULL,
      last_reviewed_at TEXT,
      phase TEXT NOT NULL DEFAULT 'learning',
      lapses INTEGER NOT NULL DEFAULT 0,
      step_index INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS grammar (
      id TEXT PRIMARY KEY,
      language TEXT NOT NULL DEFAULT 'zh',
      title TEXT NOT NULL,
      explanation TEXT NOT NULL,
      example TEXT NOT NULL,
      created_at TEXT NOT NULL,
      reviews_count INTEGER NOT NULL DEFAULT 0,
      interval_days REAL NOT NULL DEFAULT 0,
      ease_factor REAL NOT NULL DEFAULT 2.5,
      due_date TEXT NOT NULL,
      last_reviewed_at TEXT,
      phase TEXT NOT NULL DEFAULT 'learning',
      lapses INTEGER NOT NULL DEFAULT 0,
      step_index INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS phrases (
      id TEXT PRIMARY KEY,
      language TEXT NOT NULL DEFAULT 'zh',
      chinese TEXT NOT NULL,
      pinyin TEXT NOT NULL,
      translation TEXT NOT NULL,
      created_at TEXT NOT NULL,
      reviews_count INTEGER NOT NULL DEFAULT 0,
      interval_days REAL NOT NULL DEFAULT 0,
      ease_factor REAL NOT NULL DEFAULT 2.5,
      due_date TEXT NOT NULL,
      last_reviewed_at TEXT,
      phase TEXT NOT NULL DEFAULT 'learning',
      lapses INTEGER NOT NULL DEFAULT 0,
      step_index INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS study_texts (
      id TEXT PRIMARY KEY,
      language TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('text', 'song', 'poem')),
      title TEXT NOT NULL,
      author TEXT NOT NULL DEFAULT '',
      artist TEXT NOT NULL DEFAULT '',
      composer TEXT NOT NULL DEFAULT '',
      collection TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      translations_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_study_texts_language_updated
    ON study_texts(language, updated_at DESC);

  `);

  ensureLanguageColumn(connection, "words");
  ensureLanguageColumn(connection, "grammar");
  ensureLanguageColumn(connection, "phrases");

  ensureSrsColumns(connection, "words");
  ensureSrsColumns(connection, "grammar");
  ensureSrsColumns(connection, "phrases");

  connection.exec(`
    CREATE INDEX IF NOT EXISTS idx_words_language_identity
    ON words(language, hanzi, pinyin, translation);
    CREATE TABLE IF NOT EXISTS review_events (
      id TEXT PRIMARY KEY, section TEXT NOT NULL, item_id TEXT NOT NULL,
      difficulty TEXT NOT NULL, language TEXT NOT NULL
    );
  `);

  migrateSongsToStudyTexts(connection);
  normalizeStoredSrsTimestamps(connection);
  connection.pragma("optimize");
}

function migrateSongsToStudyTexts(connection) {
  const legacyTable = connection.prepare(`
    SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'songs'
  `).get();
  if (!legacyTable) return;

  const migrate = connection.transaction(() => {
    connection.prepare(`
      INSERT OR IGNORE INTO study_texts (
        id, language, kind, title, author, artist, composer, collection,
        source, content, notes, translations_json, created_at, updated_at
      )
      SELECT
        id, language, 'song', title, '', artist, composer, album,
        '', lyrics, notes, translations_json, created_at, updated_at
      FROM songs
    `).run();
    const unresolved = connection.prepare(`
      SELECT count(*) AS count
      FROM songs
      LEFT JOIN study_texts
        ON study_texts.id = songs.id
        AND study_texts.language = songs.language
        AND study_texts.kind = 'song'
      WHERE study_texts.id IS NULL
    `).get();
    if (unresolved.count > 0) {
      throw new Error("Nao foi possivel migrar todas as musicas antigas.");
    }
    connection.exec("DROP TABLE songs");
  });

  migrate();
}

function ensureLanguageColumn(connection, tableName) {
  const columns = connection.prepare(`PRAGMA table_info(${tableName})`).all();
  const hasLanguage = columns.some((column) => column.name === "language");

  if (!hasLanguage) {
    connection.exec(`ALTER TABLE ${tableName} ADD COLUMN language TEXT NOT NULL DEFAULT 'zh'`);
  }
}

function ensureSrsColumns(connection, tableName) {
  const columns = connection.prepare(`PRAGMA table_info(${tableName})`).all();
  const columnNames = columns.map((col) => col.name);

  if (!columnNames.includes("review_revision")) {
    connection.exec(`ALTER TABLE ${tableName} ADD COLUMN review_revision INTEGER NOT NULL DEFAULT 0`);
  }
  if (!columnNames.includes("phase")) {
    connection.exec(`ALTER TABLE ${tableName} ADD COLUMN phase TEXT NOT NULL DEFAULT 'learning'`);
  }
  if (!columnNames.includes("lapses")) {
    connection.exec(`ALTER TABLE ${tableName} ADD COLUMN lapses INTEGER NOT NULL DEFAULT 0`);
  }
  if (!columnNames.includes("step_index")) {
    connection.exec(`ALTER TABLE ${tableName} ADD COLUMN step_index INTEGER NOT NULL DEFAULT 0`);
  }
}

function normalizeTimestampToUtc(value) {
  if (typeof value !== "string") {
    return value;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return value;
  }

  const timestamp = TIMEZONE_SUFFIX_PATTERN.test(trimmed) ? trimmed : `${trimmed}Z`;
  const parsed = new Date(timestamp);

  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return parsed.toISOString();
}

function normalizeStoredSrsTimestamps(connection) {
  const normalizeTimestamps = connection.transaction(() => {
    for (const tableName of SRS_TIMESTAMP_TABLES) {
      const rows = connection
        .prepare(`SELECT id, due_date, last_reviewed_at FROM ${tableName}`)
        .all();
      const update = connection.prepare(`
        UPDATE ${tableName}
        SET due_date = @dueDate, last_reviewed_at = @lastReviewedAt
        WHERE id = @id
      `);

      for (const row of rows) {
        const dueDate = normalizeTimestampToUtc(row.due_date);
        const lastReviewedAt = normalizeTimestampToUtc(row.last_reviewed_at);

        if (dueDate !== row.due_date || lastReviewedAt !== row.last_reviewed_at) {
          update.run({
            id: row.id,
            dueDate,
            lastReviewedAt,
          });
        }
      }
    }
  });

  normalizeTimestamps();
}

function writeStudyData(connection, data, options = {}) {
  const language = options.language || DEFAULT_LANGUAGE;
  const normalized = normalizeStudyData(data, { language });
  const replaceLanguageData = connection.transaction((nextData, nextLanguage) => {
    connection.prepare("DELETE FROM words WHERE language = ?").run(nextLanguage);
    connection.prepare("DELETE FROM grammar WHERE language = ?").run(nextLanguage);
    connection.prepare("DELETE FROM phrases WHERE language = ?").run(nextLanguage);

    const insertWord = connection.prepare(`
      INSERT INTO words (
        id, language, hanzi, pinyin, translation, created_at,
        reviews_count, interval_days, ease_factor, due_date, last_reviewed_at,
        phase, lapses, step_index, review_revision
      ) VALUES (
        @id, @language, @hanzi, @pinyin, @translation, @createdAt,
        @reviewsCount, @intervalDays, @easeFactor, @dueDate, @lastReviewedAt,
        @phase, @lapses, @stepIndex, @reviewRevision
      )
    `);

    const insertGrammar = connection.prepare(`
      INSERT INTO grammar (
        id, language, title, explanation, example, created_at,
        reviews_count, interval_days, ease_factor, due_date, last_reviewed_at,
        phase, lapses, step_index, review_revision
      ) VALUES (
        @id, @language, @title, @explanation, @example, @createdAt,
        @reviewsCount, @intervalDays, @easeFactor, @dueDate, @lastReviewedAt,
        @phase, @lapses, @stepIndex, @reviewRevision
      )
    `);

    const insertPhrase = connection.prepare(`
      INSERT INTO phrases (
        id, language, chinese, pinyin, translation, created_at,
        reviews_count, interval_days, ease_factor, due_date, last_reviewed_at,
        phase, lapses, step_index, review_revision
      ) VALUES (
        @id, @language, @chinese, @pinyin, @translation, @createdAt,
        @reviewsCount, @intervalDays, @easeFactor, @dueDate, @lastReviewedAt,
        @phase, @lapses, @stepIndex, @reviewRevision
      )
    `);

    for (const item of nextData.words) {
      insertWord.run(item);
    }

    for (const item of nextData.grammar) {
      insertGrammar.run(item);
    }

    for (const item of nextData.phrases) {
      insertPhrase.run(item);
    }
  });

  replaceLanguageData(normalized, language);
  return normalized;
}

function readStudyData(connection, options = {}) {
  const language = options.language || DEFAULT_LANGUAGE;
  const words = connection
    .prepare(`
      SELECT
        id,
        language,
        hanzi,
        pinyin,
        translation,
        created_at AS createdAt,
        reviews_count AS reviewsCount,
        interval_days AS intervalDays,
        ease_factor AS easeFactor,
        due_date AS dueDate,
        last_reviewed_at AS lastReviewedAt,
        phase,
        lapses,
        step_index AS stepIndex, review_revision AS reviewRevision
      FROM words
      WHERE language = ?
      ORDER BY datetime(created_at) DESC, id DESC
    `)
    .all(language);

  const grammar = connection
    .prepare(`
      SELECT
        id,
        language,
        title,
        explanation,
        example,
        created_at AS createdAt,
        reviews_count AS reviewsCount,
        interval_days AS intervalDays,
        ease_factor AS easeFactor,
        due_date AS dueDate,
        last_reviewed_at AS lastReviewedAt,
        phase,
        lapses,
        step_index AS stepIndex, review_revision AS reviewRevision
      FROM grammar
      WHERE language = ?
      ORDER BY datetime(created_at) DESC, id DESC
    `)
    .all(language);

  const phrases = connection
    .prepare(`
      SELECT
        id,
        language,
        chinese,
        pinyin,
        translation,
        created_at AS createdAt,
        reviews_count AS reviewsCount,
        interval_days AS intervalDays,
        ease_factor AS easeFactor,
        due_date AS dueDate,
        last_reviewed_at AS lastReviewedAt,
        phase,
        lapses,
        step_index AS stepIndex, review_revision AS reviewRevision
      FROM phrases
      WHERE language = ?
      ORDER BY datetime(created_at) DESC, id DESC
    `)
    .all(language);

  return normalizeStudyData({
    ...DEFAULT_STUDY_DATA,
    words,
    grammar,
    phrases,
  }, { language });
}

function parseTranslations(value) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function mapStudyTextRow(row) {
  return normalizeStudyText({
    ...row,
    translations: parseTranslations(row.translationsJson),
  }, { language: row.language });
}

function readStudyTexts(connection, options = {}) {
  const language = options.language || DEFAULT_LANGUAGE;
  return connection.prepare(`
    SELECT
      id, language, kind, title, author, artist, composer, collection,
      source, content, notes,
      translations_json AS translationsJson,
      created_at AS createdAt,
      updated_at AS updatedAt
    FROM study_texts
    WHERE language = ?
    ORDER BY datetime(updated_at) DESC, title COLLATE NOCASE ASC
  `).all(language).map(mapStudyTextRow);
}

function readStudyText(connection, id, options = {}) {
  const language = options.language || DEFAULT_LANGUAGE;
  const row = connection.prepare(`
    SELECT
      id, language, kind, title, author, artist, composer, collection,
      source, content, notes,
      translations_json AS translationsJson,
      created_at AS createdAt,
      updated_at AS updatedAt
    FROM study_texts
    WHERE id = ? AND language = ?
  `).get(id, language);
  return row ? mapStudyTextRow(row) : null;
}

function writeStudyText(connection, input, options = {}) {
  const item = normalizeStudyText(input, { language: options.language || input?.language });
  connection.prepare(`
    INSERT INTO study_texts (
      id, language, kind, title, author, artist, composer, collection,
      source, content, notes,
      translations_json, created_at, updated_at
    ) VALUES (
      @id, @language, @kind, @title, @author, @artist, @composer, @collection,
      @source, @content, @notes,
      @translationsJson, @createdAt, @updatedAt
    )
    ON CONFLICT(id) DO UPDATE SET
      kind = excluded.kind,
      title = excluded.title,
      author = excluded.author,
      artist = excluded.artist,
      composer = excluded.composer,
      collection = excluded.collection,
      source = excluded.source,
      content = excluded.content,
      notes = excluded.notes,
      translations_json = excluded.translations_json,
      updated_at = excluded.updated_at
    WHERE study_texts.language = excluded.language
  `).run({
    ...item,
    translationsJson: JSON.stringify(item.translations),
  });
  return item;
}

function deleteStudyText(connection, id, options = {}) {
  const language = options.language || DEFAULT_LANGUAGE;
  return connection.prepare("DELETE FROM study_texts WHERE id = ? AND language = ?").run(id, language);
}

function saveStudyTextTranslation(connection, input, options = {}) {
  const language = options.language || DEFAULT_LANGUAGE;
  const saveTranslation = connection.transaction(() => {
    const item = readStudyText(connection, input?.textId, { language });
    if (!item) return null;

    const normalizedTranslation = normalizeStudyText(
      { ...item, translations: [input?.translation] },
      { language }
    ).translations[0];
    if (!normalizedTranslation) {
      throw new Error("A palavra selecionada nao corresponde ao conteudo salvo.");
    }

    const word = normalizeStudyWord(
      {
        hanzi: normalizedTranslation.dictionaryForm || normalizedTranslation.text,
        pinyin: normalizedTranslation.reading,
        translation: normalizedTranslation.translation,
      },
      { language }
    );
    if (!word.hanzi || !word.pinyin || !word.translation) {
      throw new Error("O resultado do dicionario nao possui palavra, leitura e traducao completas.");
    }

    const translations = [
      ...(item.translations || []).filter(
        (translation) =>
          translation.end <= normalizedTranslation.start ||
          translation.start >= normalizedTranslation.end
      ),
      normalizedTranslation,
    ];
    const savedItem = writeStudyText(
      connection,
      { ...item, translations, updatedAt: new Date().toISOString() },
      { language }
    );

    const existingWord = connection.prepare(`
      SELECT
        id, language, hanzi, pinyin, translation,
        created_at AS createdAt,
        reviews_count AS reviewsCount,
        interval_days AS intervalDays,
        ease_factor AS easeFactor,
        due_date AS dueDate,
        last_reviewed_at AS lastReviewedAt,
        phase, lapses, step_index AS stepIndex, review_revision AS reviewRevision
      FROM words
      WHERE language = ? AND hanzi = ? AND pinyin = ? AND translation = ?
      ORDER BY datetime(created_at) ASC, id ASC
      LIMIT 1
    `).get(language, word.hanzi, word.pinyin, word.translation);

    if (existingWord) {
      return {
        item: savedItem,
        word: normalizeStudyWord(existingWord, { language }),
        wordCreated: false,
      };
    }

    ensureItemCapacity(connection, options.account, 1);
    connection.prepare(`
      INSERT INTO words (
        id, language, hanzi, pinyin, translation, created_at,
        reviews_count, interval_days, ease_factor, due_date, last_reviewed_at,
        phase, lapses, step_index, review_revision
      ) VALUES (
        @id, @language, @hanzi, @pinyin, @translation, @createdAt,
        @reviewsCount, @intervalDays, @easeFactor, @dueDate, @lastReviewedAt,
        @phase, @lapses, @stepIndex, @reviewRevision
      )
    `).run(word);

    return { item: savedItem, word, wordCreated: true };
  });

  return saveTranslation();
}

export function ensureItemCapacity(connection, account, added) {
  if (account.plan === "pro" || added <= 0) return;
  const { count } = connection.prepare(`
    SELECT (SELECT count(*) FROM words) + (SELECT count(*) FROM phrases)
      + (SELECT count(*) FROM grammar) + (SELECT count(*) FROM study_texts) AS count
  `).get();
  if (count + added > FREE_ITEMS) throw new RequestError(409, "Você atingiu o limite de itens do plano Free.");
}

const editableFields = {
  words: ["hanzi", "pinyin", "translation"],
  phrases: ["chinese", "pinyin", "translation"],
  grammar: ["title", "explanation", "example"],
};

export function applyStudyChanges(connection, account, language, changes) {
  if (!Array.isArray(changes) || changes.length > 250) throw new RequestError(400, "Alterações inválidas.");
  return connection.transaction(() => {
    const data = readStudyData(connection, { language });
    const before = data.words.length + data.phrases.length + data.grammar.length;
    for (const change of changes) {
      const { section, id, values } = change || {};
      if (!SRS_TIMESTAMP_TABLES.includes(section) || typeof id !== "string" || id.length > 128 || !id) {
        throw new RequestError(400, "Item de estudo inválido.");
      }
      const index = data[section].findIndex((item) => item.id === id);
      if (values === null) {
        if (index >= 0) data[section].splice(index, 1);
        continue;
      }
      if (editableFields[section].some((key) => typeof values?.[key] !== "string" || values[key].length > 10000)) {
        throw new RequestError(400, "Preencha os campos do item de estudo.");
      }
      const fields = Object.fromEntries(editableFields[section].map((key) => [key, values[key]]));
      if (index < 0) data[section].unshift({ ...fields, id, language });
      else data[section][index] = { ...data[section][index], ...fields };
    }
    const after = data.words.length + data.phrases.length + data.grammar.length;
    ensureItemCapacity(connection, account, after - before);
    return writeStudyData(connection, data, { language });
  }).immediate();
}

export function recordReview(connection, language, input) {
  const { section, id, difficulty, eventId, reviewRevision, reviewedAt } = input || {};
  if (!SRS_TIMESTAMP_TABLES.includes(section) || !["again", "hard", "good", "easy"].includes(difficulty)
      || typeof id !== "string" || id.length > 128 || typeof eventId !== "string" || !/^[a-f0-9-]{36}$/.test(eventId)
      || !Number.isInteger(reviewRevision) || reviewRevision < 0) {
    throw new RequestError(400, "Avaliação inválida.");
  }
  const now = Date.now();
  const reviewTime = Number.isSafeInteger(reviewedAt) && reviewedAt > 0 ? Math.min(reviewedAt, now) : now;
  return connection.transaction(() => {
    const previous = connection.prepare("SELECT * FROM review_events WHERE id = ?").get(eventId);
    if (previous && (previous.item_id !== id || previous.language !== language || previous.section !== section || previous.difficulty !== difficulty)) {
      throw new RequestError(409, "Identificador de revisão já usado.");
    }
    const item = connection.prepare(`
      SELECT id, language, reviews_count AS reviewsCount, interval_days AS intervalDays,
        ease_factor AS easeFactor, due_date AS dueDate, last_reviewed_at AS lastReviewedAt,
        phase, lapses, step_index AS stepIndex, review_revision AS reviewRevision
      FROM ${section} WHERE id = ? AND language = ?
    `).get(id, language);
    if (previous) return item || null;
    if (!item) throw new RequestError(404, "Cartão não encontrado.");
    if (item.reviewRevision !== reviewRevision) throw new RequestError(409, "Este cartão mudou em outra sessão. Reabra a revisão.");
    const saved = { ...scheduleReviewItem(item, difficulty, Math.max(reviewTime, Date.parse(item.lastReviewedAt) || 0)), reviewRevision: item.reviewRevision + 1 };
    connection.prepare(`
      UPDATE ${section} SET reviews_count = @reviewsCount, interval_days = @intervalDays,
        ease_factor = @easeFactor, due_date = @dueDate, last_reviewed_at = @lastReviewedAt,
        phase = @phase, lapses = @lapses, step_index = @stepIndex, review_revision = @reviewRevision
      WHERE id = @id AND language = @language
    `).run(saved);
    connection.prepare("INSERT INTO review_events VALUES (?, ?, ?, ?, ?)").run(eventId, section, id, difficulty, language);
    return saved;
  }).immediate();
}

export {
  deleteStudyText,
  readStudyData,
  readStudyText,
  readStudyTexts,
  saveStudyTextTranslation,
  writeStudyData,
  writeStudyText,
};
