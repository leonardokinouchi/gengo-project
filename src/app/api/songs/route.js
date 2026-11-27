import { protectedRoute, RequestError, routeError } from "@/lib/accounts";
import { deleteStudyText, ensureItemCapacity, readStudyText, readStudyTexts, requireLanguage, withStudyDatabase, writeStudyText } from "@/lib/db";
import { makeId } from "@/lib/study-schema";
import {
  normalizeStudyText,
  studyTextToLegacySong,
  validateStudyText,
} from "@/lib/text-schema";

export const dynamic = "force-dynamic";

function languageFrom(request, body) {
  return requireLanguage(body?.language || new URL(request.url).searchParams.get("language"));
}

function errorResponse(error, status = 500) {
  return Response.json(
    { ok: false, message: error instanceof Error ? error.message : String(error) },
    { status }
  );
}

export const GET = protectedRoute((request, account) => {
  try {
    const language = languageFrom(request);
    if (!language) return errorResponse(new Error("Idioma nao informado."), 400);
    const songs = withStudyDatabase(account, (db) => readStudyTexts(db, { language }))
      .filter((item) => item.kind === "song")
      .map(studyTextToLegacySong);
    return Response.json({ ok: true, songs });
  } catch (error) {
    return routeError(error);
  }
});

async function save(request, account, isUpdate) {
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

    const song = studyTextToLegacySong(withStudyDatabase(account, (db) => db.transaction(() => {
      const existing = isUpdate && readStudyText(db, input.id, { language });
      if (isUpdate && !existing) throw new RequestError(404, "Conteúdo não encontrado.");
      ensureItemCapacity(db, account, isUpdate ? 0 : 1);
      return writeStudyText(db, input, { language });
    }).immediate()));
    return Response.json({ ok: true, song }, { status: isUpdate ? 200 : 201 });
  } catch (error) {
    return routeError(error);
  }
}

export const POST = protectedRoute((request, account) => save(request, account, false));
export const PUT = protectedRoute((request, account) => save(request, account, true));

export const DELETE = protectedRoute(async (request, account) => {
  try {
    const body = await request.json();
    const language = languageFrom(request, body);
    const id = String(body?.id || "").trim();
    if (!language || !id) return errorResponse(new Error("Musica ou idioma nao informado."), 400);

    const result = withStudyDatabase(account, (db) => deleteStudyText(db, id, { language }));
    if (result.changes === 0) return errorResponse(new Error("Musica nao encontrada."), 404);
    return Response.json({ ok: true });
  } catch (error) {
    return routeError(error);
  }
});
