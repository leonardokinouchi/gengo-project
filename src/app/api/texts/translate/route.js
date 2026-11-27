import { protectedRoute, RequestError } from "@/lib/accounts";
import { requireLanguage, saveStudyTextTranslation, withStudyDatabase } from "@/lib/db";

export const POST = protectedRoute(async (request, account) => {
  const body = await request.json();
  const language = requireLanguage(body?.language);
  const textId = String(body?.textId || "").trim();
  if (!textId || !body?.translation) throw new RequestError(400, "Selecione um trecho do texto.");
  const result = withStudyDatabase(account, (db) =>
    saveStudyTextTranslation(db, { textId, translation: body.translation }, { language, account })
  );
  if (!result) throw new RequestError(404, "Conteúdo não encontrado.");
  return Response.json({ ok: true, ...result }, { status: result.wordCreated ? 201 : 200 });
});
