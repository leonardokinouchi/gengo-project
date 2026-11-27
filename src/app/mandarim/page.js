import { getAccount } from "@/lib/accounts";
import { redirect } from "next/navigation";
import LanguageStudyPage from "@/features/study/LanguageStudyPage";
import mandarimConfig from "@/lib/languages/mandarim";

export default async function MandarimPage() {
  const account = await getAccount();
  if (!account) redirect("/entrar");
  return <LanguageStudyPage account={{ id: account.id, plan: account.plan }} config={mandarimConfig} />;
}
