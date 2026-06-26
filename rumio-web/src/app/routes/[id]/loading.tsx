export default function RouteLoading() {
  return (
    <div className="container animate-pulse py-8">
      <div className="mb-4 h-8 w-2/3 rounded bg-muted" />
      <div className="mb-6 h-4 w-32 rounded bg-muted" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="h-[420px] w-full rounded-lg bg-muted" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-20 rounded-lg bg-muted" />
            ))}
          </div>
          <div className="h-56 w-full rounded-lg bg-muted" />
        </div>
        <aside className="space-y-6">
          <div className="h-24 rounded-lg bg-muted" />
          <div className="h-40 rounded-lg bg-muted" />
        </aside>
      </div>
    </div>
  );
}
