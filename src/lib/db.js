import Database from "better-sqlite3";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  DEFAULT_LANGUAGE,
  DEFAULT_STUDY_DATA,
  normalizeStudyData,
  normalizeStudyWord,
} from "@/lib/study-schema";
import { normalizeStudyText } from "@/lib/text-schema";

const configuredDataDirectory = process.env.GENGO_DATA_DIR?.trim();

if (configuredDataDirectory && !path.isAbsolute(configuredDataDirectory)) {
  throw new Error("GENGO_DATA_DIR precisa ser um caminho absoluto.");
}

const DATABASE_DIR = configuredDataDirectory
  ? path.normalize(configuredDataDirectory)
  : path.join(process.cwd(), "src", "data");
const DATABASE_PATH = path.join(DATABASE_DIR, "study-guide.db");
const LEGACY_DATA_PATH = path.join(DATABASE_DIR, "study-guide.json");
const SRS_TIMESTAMP_TABLES = ["words", "grammar", "phrases"];
const TIMEZONE_SUFFIX_PATTERN = /(z|[+-]\d{2}:?\d{2})$/i;

function ensureDatabaseDirectory() {
  if (!existsSync(DATABASE_DIR)) {
    mkdirSync(DATABASE_DIR, { recursive: true });
  }
}

function createConnection() {
  ensureDatabaseDirectory();

  const connection = new Database(DATABASE_PATH);
  connection.pragma("journal_mode = WAL");
  connection.pragma("foreign_keys = ON");
  initializeDatabase(connection);

  return connection;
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
    ON words(language, hanzi, pinyin, translation)
  `);

  seedFromLegacyJsonIfNeeded(connection);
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

function seedFromLegacyJsonIfNeeded(connection) {
  const hasWords = connection.prepare("SELECT 1 FROM words LIMIT 1").get();
  const hasGrammar = connection.prepare("SELECT 1 FROM grammar LIMIT 1").get();
  const hasPhrases = connection.prepare("SELECT 1 FROM phrases LIMIT 1").get();
  const hasAnyData = Boolean(hasWords || hasGrammar || hasPhrases);

  if (hasAnyData || !existsSync(LEGACY_DATA_PATH)) {
    return;
  }

  const raw = readFileSync(LEGACY_DATA_PATH, "utf8");
  const parsed = JSON.parse(raw);
  const data = normalizeStudyData(parsed, { language: DEFAULT_LANGUAGE });

  writeStudyData(connection, data, { language: DEFAULT_LANGUAGE });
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
        phase, lapses, step_index
      ) VALUES (
        @id, @language, @hanzi, @pinyin, @translation, @createdAt,
        @reviewsCount, @intervalDays, @easeFactor, @dueDate, @lastReviewedAt,
        @phase, @lapses, @stepIndex
      )
    `);

    const insertGrammar = connection.prepare(`
      INSERT INTO grammar (
        id, language, title, explanation, example, created_at,
        reviews_count, interval_days, ease_factor, due_date, last_reviewed_at,
        phase, lapses, step_index
      ) VALUES (
        @id, @language, @title, @explanation, @example, @createdAt,
        @reviewsCount, @intervalDays, @easeFactor, @dueDate, @lastReviewedAt,
        @phase, @lapses, @stepIndex
      )
    `);

    const insertPhrase = connection.prepare(`
      INSERT INTO phrases (
        id, language, chinese, pinyin, translation, created_at,
        reviews_count, interval_days, ease_factor, due_date, last_reviewed_at,
        phase, lapses, step_index
      ) VALUES (
        @id, @language, @chinese, @pinyin, @translation, @createdAt,
        @reviewsCount, @intervalDays, @easeFactor, @dueDate, @lastReviewedAt,
        @phase, @lapses, @stepIndex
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
        step_index AS stepIndex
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
        step_index AS stepIndex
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
        step_index AS stepIndex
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
        phase, lapses, step_index AS stepIndex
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

    connection.prepare(`
      INSERT INTO words (
        id, language, hanzi, pinyin, translation, created_at,
        reviews_count, interval_days, ease_factor, due_date, last_reviewed_at,
        phase, lapses, step_index
      ) VALUES (
        @id, @language, @hanzi, @pinyin, @translation, @createdAt,
        @reviewsCount, @intervalDays, @easeFactor, @dueDate, @lastReviewedAt,
        @phase, @lapses, @stepIndex
      )
    `).run(word);

    return { item: savedItem, word, wordCreated: true };
  });

  return saveTranslation();
}

const globalForDatabase = globalThis;

export const db = globalForDatabase.__gengoDb ?? createConnection();
globalForDatabase.__gengoDb = db;

export {
  DATABASE_PATH,
  deleteStudyText,
  readStudyData,
  readStudyText,
  readStudyTexts,
  saveStudyTextTranslation,
  writeStudyData,
  writeStudyText,
};
