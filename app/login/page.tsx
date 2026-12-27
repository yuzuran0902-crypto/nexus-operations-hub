import { getNexusOperatorNames, hasNexusSession, safeReturnTo } from "@/lib/nexus-auth";
import { redirect } from "next/navigation";
import "./style.css";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const returnTo = safeReturnTo(params.returnTo ?? "/");
  if (await hasNexusSession()) redirect(returnTo);
  const names = await getNexusOperatorNames();

  return <main className="login-page">
    <section className="login-card">
      <img className="login-mark" src="/app-icon-192.png" alt="管理アプリ"/>
      <h1>NEXUS 管理アプリ</h1>
      <p>自分の名前を選び、合言葉をカタカナで入力してください。</p>
      {params.error === "1" && <p className="login-error" role="alert">名前または合言葉が違います。入力内容を確認してください。</p>}
      {params.logout === "1" && <p className="login-success">ログアウトしました。</p>}
      <form action="/api/login" method="post">
        <input type="hidden" name="returnTo" value={returnTo}/>
        <label htmlFor="name">名前</label>
        <select id="name" name="name" required defaultValue="">
          <option value="" disabled>自分の名前を選択</option>
          {names.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <label htmlFor="password">合言葉</label>
        <input id="password" name="password" type="text" lang="ja" inputMode="text" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="カタカナで入力" required autoFocus/>
        <button type="submit">ログイン</button>
      </form>
      <p className="login-hint"><strong>ヒント：</strong>準運営になると見ることができる動画コンテンツ名は、◯◯クラス</p>
      <small>日本語入力・変換中はそのまま入力できます。変換を確定してからログインしてください。</small>
    </section>
  </main>;
}
