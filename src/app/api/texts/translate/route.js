import { db, saveStudyTextTranslation } from "@/lib/db";

export const dynamic = "force-dynamic";

function errorResponse(error, status = 500) {
  return Response.json(
    { ok: false, message: error instanceof Error ? error.message : String(error) },
    { status }
  );
}

export async function POST(request) {
  try {
    const body = await request.json();
    const language = String(body?.language || "").trim().toLowerCase();
    const textId = String(body?.textId || "").trim();
    if (!language || !textId || !body?.translation) {
      return errorResponse(new Error("Conteudo, idioma ou traducao nao informados."), 400);
    }

    const result = saveStudyTextTranslation(
      db,
      { textId, translation: body.translation },
      { language }
    );
    if (!result) return errorResponse(new Error("Conteudo nao encontrado."), 404);

    return Response.json({ ok: true, ...result }, { status: result.wordCreated ? 201 : 200 });
  } catch (error) {
    return errorResponse(error);
  }
}
