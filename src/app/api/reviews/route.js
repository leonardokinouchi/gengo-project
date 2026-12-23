import { protectedRoute, RequestError } from "@/lib/accounts";
import { recordReview, requireLanguage, withStudyDatabase } from "@/lib/db";

export const POST = protectedRoute(async (request, account) => {
  const body = await request.json();
  if (body?.accountId !== undefined && body.accountId !== account.id) {
    throw new RequestError(403, "Entre na conta que registrou a avaliação.");
  }
  const language = requireLanguage(body?.language);
  const item = withStudyDatabase(account, (db) => recordReview(db, language, body));
  return Response.json({ ok: true, item });
});
