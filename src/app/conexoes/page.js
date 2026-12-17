import AccountForm from "@/components/AccountForm";
import { getAccount } from "@/lib/accounts";
import { connections, validConnection } from "@/lib/mcp-auth";
import { getPending } from "@/lib/mcp-oauth";
import Connections from "./Connections";

export default async function Page({ searchParams }) {
  const params = await searchParams;
  const pending = Object.keys(params).length > 0;
  const oauth = params.oauth && getPending(params.oauth);
  if (pending && (params.oauth !== undefined ? !oauth : !validConnection(params))) {
    return <main className="account-page"><p role="alert">Solicitação inválida. Reinicie a conexão pelo terminal.</p></main>;
  }
  const account = await getAccount();
  if (!account) return <AccountForm connecting />;
  const { state, challenge, redirect } = params;
  return <Connections account={account} items={connections(account)}
    pending={oauth ? { oauth: oauth.id } : pending ? { state, challenge, redirect } : null} />;
}
