export function Footer() {
  return (
    <footer className="border-t border-swiss-black bg-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-3 py-5 text-xs text-swiss-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-6 lg:px-8 xl:max-w-[1440px] 2xl:max-w-[1600px]">
        <div className="flex min-w-0 items-center gap-2.5 font-display uppercase tracking-[0.1em] text-swiss-black sm:tracking-[0.12em]">
          <img
            src="/images/reclaim-logo.jpg"
            alt="ReClaim logo"
            className="h-5 w-5 shrink-0 object-contain"
          />
          <span className="break-words">ReClaim Management System</span>
        </div>
        <div className="font-mono text-[11px] uppercase tracking-wider break-words">
          React 19 · Vite 6 · Express · Supabase · Socket.IO · FastAPI
        </div>
      </div>
    </footer>
  );
}
