import { db, deleteStudyText, readStudyTexts, writeStudyText } from "@/lib/db";
import { makeId } from "@/lib/study-schema";
import {
  normalizeStudyText,
  studyTextToLegacySong,
  validateStudyText,
} from "@/lib/text-schema";

export const dynamic = "force-dynamic";

function languageFrom(request, body) {
  return String(
    body?.language || new URL(request.url).searchParams.get("language") || ""
  ).trim().toLowerCase();
}

function errorResponse(error, status = 500) {
  return Response.json(
    { ok: false, message: error instanceof Error ? error.message : String(error) },
    { status }
  );
}

export async function GET(request) {
  try {
    const language = languageFrom(request);
    if (!language) return errorResponse(new Error("Idioma nao informado."), 400);
    const songs = readStudyTexts(db, { language })
      .filter((item) => item.kind === "song")
      .map(studyTextToLegacySong);
    return Response.json({ ok: true, songs });
  } catch (error) {
    return errorResponse(error);
  }
}

async function save(request, isUpdate) {
  try {
    const body = await request.json();
    const language = languageFrom(request, body);
    const input = normalizeStudyText(
      {
        ...body,
        kind: "song",
        collection: body?.collection ?? body?.album,
        content: body?.content ?? body?.lyrics,
        id: isUpdate ? body?.id : makeId("song"),
        createdAt: body?.createdAt,
        updatedAt: new Date().toISOString(),
      },
      { language }
    );
    const validationError = validateStudyText(input);
    if (validationError) return errorResponse(new Error(validationError), 400);
    if (isUpdate && !input.id) return errorResponse(new Error("Musica nao informada."), 400);

    const song = studyTextToLegacySong(writeStudyText(db, input, { language }));
    return Response.json({ ok: true, song }, { status: isUpdate ? 200 : 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export function POST(request) {
  return save(request, false);
}

export function PUT(request) {
  return save(request, true);
}

export async function DELETE(request) {
  try {
    const body = await request.json();
    const language = languageFrom(request, body);
    const id = String(body?.id || "").trim();
    if (!language || !id) return errorResponse(new Error("Musica ou idioma nao informado."), 400);

    const result = deleteStudyText(db, id, { language });
    if (result.changes === 0) return errorResponse(new Error("Musica nao encontrada."), 404);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
