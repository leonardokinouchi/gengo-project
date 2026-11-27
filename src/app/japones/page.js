import { getAccount } from "@/lib/accounts";
import { redirect } from "next/navigation";
import LanguageStudyPage from "@/features/study/LanguageStudyPage";
import japonesConfig from "@/lib/languages/japones";

export default async function JaponesPage() {
  const account = await getAccount();
  if (!account) redirect("/entrar");
  return <LanguageStudyPage account={{ id: account.id, plan: account.plan }} config={japonesConfig} />;
}
