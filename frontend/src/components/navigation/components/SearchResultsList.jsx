import { ExternalLink, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils.js";
import { CATEGORY_CONFIG } from "./search-config.js";

export function SearchResultsList({
  resultsListRef,
  isLoading,
  dataCache,
  error,
  flatResults,
  debouncedQuery,
  groupedResults,
  safeSelectedIndex,
  onSelect,
  onHoverIndex,
}) {
  let currentIndexTracker = 0;

  return (
    <div
      ref={resultsListRef}
      className="w-full bg-white border border-slate-200 rounded-lg p-3 shadow-sm max-h-[62vh] overflow-y-auto no-scrollbar text-slate-900"
    >
      {isLoading && !dataCache ? (
        <div className="flex flex-col items-center justify-center py-10 text-slate-500 gap-2.5">
          <div className="size-5 border-2 border-slate-200 border-t-[#0F172A] rounded-full animate-spin" />
          <p className="text-xs">Searching UniSchedule…</p>
        </div>
      ) : error ? (
        <div className="py-6 text-center text-signal text-xs">
          <p>{error}</p>
        </div>
      ) : flatResults.length === 0 ? (
        <div className="py-10 text-center text-ink-soft text-xs">
          <p className="font-medium text-ink text-sm">No results found for &ldquo;{debouncedQuery}&rdquo;</p>
          <p className="mt-1 text-ink-soft">Check your spelling or try searching for another faculty name, subject code, or room.</p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {groupedResults.map((group) => {
            const config = CATEGORY_CONFIG[group.category] || { label: group.category, icon: Sparkles };
            const CategoryIcon = config.icon;

            return (
              <div key={group.category} className="space-y-1">
                <div className="flex items-center gap-2 px-2.5 py-1 text-[11px] font-semibold text-ink-soft uppercase tracking-wider">
                  <CategoryIcon className="size-3.5 opacity-70" />
                  <span>{config.label}</span>
                  <span className="text-[10px] text-ink-soft/70 font-normal">({group.items.length})</span>
                </div>

                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const itemIndex = currentIndexTracker++;
                    const isSelected = itemIndex === safeSelectedIndex;

                    return (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelect(item)}
                        onMouseEnter={() => onHoverIndex(itemIndex)}
                        className={cn(
                          "group flex items-center justify-between px-3 py-2 rounded-xl cursor-pointer transition-all",
                          isSelected
                            ? "bg-steel-tint text-steel shadow-xs border border-steel/20"
                            : "text-ink hover:bg-paper"
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0 pr-2">
                          <div
                            className={cn(
                              "size-8 rounded-lg flex items-center justify-center shrink-0 text-xs font-semibold",
                              isSelected ? "bg-steel text-white" : "bg-paper text-ink-soft"
                            )}
                          >
                            <CategoryIcon className="size-4" />
                          </div>

                          <div className="min-w-0">
                            <p className={cn("text-sm font-semibold truncate", isSelected ? "text-steel font-bold" : "text-ink")}>
                              {item.title}
                            </p>
                            <p className={cn("text-xs truncate", isSelected ? "text-steel/80" : "text-ink-soft")}>
                              {item.subtitle}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {item.actionHint ? (
                            <span
                              className={cn(
                                "hidden sm:inline-block text-[11px] px-2 py-0.5 rounded font-medium",
                                isSelected
                                  ? "bg-steel/15 text-steel"
                                  : "bg-paper text-ink-soft group-hover:bg-line/60"
                              )}
                            >
                              {item.actionHint}
                            </span>
                          ) : null}
                          <ExternalLink className={cn("size-3.5 opacity-40 group-hover:opacity-100", isSelected && "opacity-80 text-steel")} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
