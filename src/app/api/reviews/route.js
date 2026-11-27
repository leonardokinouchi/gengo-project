import { protectedRoute } from "@/lib/accounts";
import { recordReview, requireLanguage, withStudyDatabase } from "@/lib/db";

export const POST = protectedRoute(async (request, account) => {
  const body = await request.json();
  const language = requireLanguage(body?.language);
  const item = withStudyDatabase(account, (db) => recordReview(db, language, body));
  return Response.json({ ok: true, item });
});
