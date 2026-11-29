/**
 * Minimal split-screen authentication layout (light mode).
 *
 * Desktop (>= 1024px): 2-column split with centered form on the left and a
 * clean UniSchedule wordmark panel on the right (no icon, no crossing divider).
 * Mobile (< 1024px): compact wordmark stacked above the form.
 */
export function AuthLayout({ children, alignTop = false }) {
  return (
    <div className="min-h-screen min-h-svh grid grid-cols-1 lg:grid-cols-2 bg-white text-slate-900 font-sans selection:bg-[#14213D]/15 selection:text-[#0F172A]">
      <main
        className={`flex flex-col bg-white px-6 ${
          alignTop ? "justify-start pt-14 pb-12 lg:pt-20" : "justify-center py-12"
        }`}
      >
        <div className="w-full max-w-[380px] mx-auto">
          <div className="mb-8 lg:hidden">
            <span className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
              UniSchedule
            </span>
          </div>
          {children}
        </div>
      </main>

      <aside
        aria-label="UniSchedule brand"
        className="hidden lg:flex flex-col items-center justify-center bg-[#F8FAFC] border-l border-slate-200/80 px-12 select-none"
      >
        <span className="font-display text-4xl font-bold tracking-tight text-[#0F172A]">
          UniSchedule
        </span>
        <p className="mt-2 text-sm text-slate-500">University scheduling</p>
      </aside>
    </div>
  );
}
