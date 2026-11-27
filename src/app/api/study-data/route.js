import { protectedRoute } from "@/lib/accounts";
import { applyStudyChanges, readStudyData, requireLanguage, withStudyDatabase } from "@/lib/db";

export const GET = protectedRoute((request, account) => {
  const language = requireLanguage(new URL(request.url).searchParams.get("language") || "zh");
  const data = withStudyDatabase(account, (db) => readStudyData(db, { language }));
  return Response.json({ ok: true, language, data });
});

export const PUT = protectedRoute(async (request, account) => {
  const body = await request.json();
  const language = requireLanguage(body?.language);
  const data = withStudyDatabase(account, (db) => applyStudyChanges(db, account, language, body.changes));
  return Response.json({ ok: true, language, data });
});
