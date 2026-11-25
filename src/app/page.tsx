import HomeFeed from "@/_components/home-feed"

export default function Home() {
  return (
    <main className="grid w-full min-w-0 grid-cols-1 gap-6 px-4 py-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,42rem)_minmax(0,1fr)] lg:px-6">
      <div className="min-w-0 lg:col-start-2">
        <HomeFeed />
      </div>
      <aside aria-label="Messages" className="hidden min-w-0 self-start rounded-xl border p-4 lg:col-start-3 lg:block">
        <p>TODO chat</p>
      </aside>
    </main>
  )
}
