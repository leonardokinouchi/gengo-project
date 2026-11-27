import AccountForm from "@/components/AccountForm";
import { getAccount } from "@/lib/accounts";
import { redirect } from "next/navigation";

export default async function Page({ searchParams }) {
  if (await getAccount()) redirect("/japones");
  return <AccountForm register owner={(await searchParams).ativar === "1"} />;
}
