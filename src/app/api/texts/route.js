import { db, deleteStudyText, readStudyTexts, writeStudyText } from "@/lib/db";
import { makeId } from "@/lib/study-schema";
import { normalizeStudyText, validateStudyText } from "@/lib/text-schema";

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
    return Response.json({ ok: true, items: readStudyTexts(db, { language }) });
  } catch (error) {
    return errorResponse(error);
  }
}

async function save(request, isUpdate) {
  try {
    const body = await request.json();
    const language = languageFrom(request, body);
    const item = normalizeStudyText(
      {
        ...body,
        id: isUpdate ? body?.id : makeId("text"),
        createdAt: body?.createdAt,
        updatedAt: new Date().toISOString(),
      },
      { language }
    );
    const validationError = validateStudyText(item);
    if (validationError) return errorResponse(new Error(validationError), 400);
    if (isUpdate && !item.id) return errorResponse(new Error("Conteudo nao informado."), 400);

    const savedItem = writeStudyText(db, item, { language });
    return Response.json({ ok: true, item: savedItem }, { status: isUpdate ? 200 : 201 });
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
    if (!language || !id) return errorResponse(new Error("Conteudo ou idioma nao informado."), 400);

    const result = deleteStudyText(db, id, { language });
    if (result.changes === 0) return errorResponse(new Error("Conteudo nao encontrado."), 404);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
