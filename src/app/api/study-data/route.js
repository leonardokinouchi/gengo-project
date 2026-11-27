import { db, readStudyData, writeStudyData } from "@/lib/db";
import { DEFAULT_LANGUAGE, normalizeStudyData } from "@/lib/study-schema";

export const dynamic = "force-dynamic";

function getLanguageFromRequest(request) {
  const searchParams = new URL(request.url).searchParams;
  return searchParams.get("language") || DEFAULT_LANGUAGE;
}

export async function GET(request) {
  try {
    const language = getLanguageFromRequest(request);
    const data = readStudyData(db, { language });
    return Response.json({ ok: true, language, data });
  } catch (error) {
    return Response.json(
      { ok: false, message: "Falha ao ler dados", detail: String(error) },
      { status: 500 }
    );
  }
}

export async function PUT(request) {
  try {
    const body = await request.json();
    const language = body?.language || DEFAULT_LANGUAGE;
    const data = normalizeStudyData(body?.data, { language });
    writeStudyData(db, data, { language });
    return Response.json({ ok: true, language, data });
  } catch (error) {
    return Response.json(
      { ok: false, message: "Falha ao salvar dados", detail: String(error) },
      { status: 500 }
    );
  }
}
