"use client";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="error-recovery">
    <section>
      <h1>画面を更新してください</h1>
      <p>古い画面を開いたまま更新された可能性があります。この案内は自動では消えません。ページを再読み込みしてから、もう一度お試しください。</p>
      <div>
        <button onClick={() => window.location.reload()}>ページを再読み込み</button>
        <button className="secondary" onClick={reset}>もう一度試す</button>
      </div>
    </section>
  </main>;
}
