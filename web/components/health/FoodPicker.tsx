import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Skeleton } from "@/components/tools/Skeleton";
import {
  indexFoods,
  searchFoods,
  searchSavedFoods,
  portionLabel,
  portionsFor,
  type Food,
  type Recent,
  type Serving,
} from "@/lib/foods";
import s from "@/styles/health.module.css";

export async function lookupBrands(
  body: { query: string } | { ids: number[] },
  signal: AbortSignal,
): Promise<Food[]> {
  const response = await fetch("/api/foods", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Homebase": "1" },
    body: JSON.stringify(body),
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw Error("Product lookup unavailable");
  return response.json();
}

function servingSummary({ food, portion, quantity }: Serving) {
  return (
    (Number(quantity) === 1 ? "" : quantity + " × ") +
    portionLabel(portion, food.unit) +
    " · " +
    Math.round((food.per100[0] * portion[1] * Number(quantity)) / 100) +
    " kcal"
  );
}

export function FoodPicker({
  foods,
  recent,
  saved = recent,
  add,
  reuse,
  loading,
  failed,
}: {
  foods: Food[];
  recent: Recent[];
  saved?: Recent[];
  add: (s: Serving) => void;
  reuse: (r: Recent) => void;
  loading: boolean;
  failed: boolean;
}) {
  const index = useMemo(() => indexFoods(foods), [foods]);
  const [query, setQuery] = useState("");
  const [brandsOnly, setBrandsOnly] = useState(false);
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const readyForFocusOpen = useRef(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      readyForFocusOpen.current = true;
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const text = query.trim().toLowerCase();
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(text), 220);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !menuRef.current?.contains(target) &&
        !inputRef.current?.contains(target)
      ) {
        setOpen(false);
        inputRef.current?.blur();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        inputRef.current?.blur();
      }
    };
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const ready = text.length >= 3 && debounced === text;
  const brands = useQuery({
    queryKey: ["health-food-search", text],
    enabled: ready,
    staleTime: 30 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => lookupBrands({ query: text }, signal),
  });

  const savedMatches = useMemo(() => {
    if (brandsOnly) return [];
    const customOnly = saved.filter((r) => "manual" in r);
    return searchSavedFoods(customOnly, text);
  }, [saved, text, brandsOnly]);
  const generic = useMemo(
    () => (brandsOnly ? [] : searchFoods(index, text)),
    [index, text, brandsOnly],
  );
  const pending =
    text.length >= 3 && !brands.data && (!ready || brands.isPending);
  const products = brands.data ?? [];
  const results = [...generic.slice(0, 3), ...products, ...generic.slice(3)];
  const hasAnyMatches = savedMatches.length > 0 || results.length > 0;

  function closeAfterPick() {
    setQuery("");
    setOpen(false);
    inputRef.current?.blur();
  }

  function selectFood(food: Food) {
    add({ food, portion: portionsFor(food)[0], quantity: "1" });
    closeAfterPick();
  }

  function selectRecent(r: Recent) {
    reuse(r);
    closeAfterPick();
  }

  return (
    <div className={s.search}>
      <label>
        Search foods
        <input
          ref={inputRef}
          type="search"
          placeholder="Food, brand or barcode"
          autoComplete="off"
          data-focus
          maxLength={90}
          value={query}
          onFocus={() => {
            if (readyForFocusOpen.current) setOpen(true);
          }}
          onClick={() => setOpen(true)}
          onBlur={(e) => {
            const next = e.relatedTarget as Node | null;
            if (!next || !menuRef.current?.contains(next)) {
              setOpen(false);
            }
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (savedMatches.length) selectRecent(savedMatches[0]);
              else if (results.length) selectFood(results[0]);
            }
          }}
        />
      </label>

      {open && (
        <div
          ref={menuRef}
          className={s.floatingMenu}
          aria-label="Food matches"
          onMouseDown={(e) => e.preventDefault()}
        >
          <div className={s.floatingBar}>
            <span>{text.length >= 2 ? "Matches" : "Recently added"}</span>
            <div className={s.sources}>
              {["All foods", "Branded"].map((label, i) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={brandsOnly === Boolean(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setBrandsOnly(Boolean(i))}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className={s.floatingList}>
            {text.length >= 2 ? (
              hasAnyMatches ? (
                <div className={s.results}>
                  {savedMatches.map((r) => {
                    const cal = "manual" in r ? r.manual?.calories : null;
                    const pro = "manual" in r ? r.manual?.protein : null;
                    const sub = [
                      "Your food",
                      cal != null ? cal + " kcal" : null,
                      pro != null ? pro + "g P" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    return (
                      <button
                        key={r.key}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => selectRecent(r)}
                      >
                        <span>
                          {r.name}
                          <small>{sub}</small>
                        </span>
                        <Plus />
                      </button>
                    );
                  })}
                  {results.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => selectFood(f)}
                    >
                      <span>
                        {f.name}
                        <small>
                          {f.branded ? "Branded · " : ""}
                          {servingSummary({
                            food: f,
                            portion: portionsFor(f)[0],
                            quantity: "1",
                          })}
                        </small>
                      </span>
                      <Plus />
                    </button>
                  ))}
                </div>
              ) : pending || loading ? (
                <div className={s.fixedEmpty}>
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : text.length < 3 && brandsOnly ? (
                <div className={s.fixedEmpty}>
                  Enter at least 3 characters for branded foods.
                </div>
              ) : brands.isError && ready ? (
                <div className={s.fixedEmpty}>
                  <span>
                    Product search unavailable.{" "}
                    <button
                      type="button"
                      className="underline"
                      onClick={() => brands.refetch()}
                    >
                      Retry
                    </button>
                  </span>
                </div>
              ) : (
                <div className={s.fixedEmpty}>
                  No matches. Try another search or switch to Manual entry.
                </div>
              )
            ) : recent.length > 0 ? (
              <div className={s.results}>
                {recent.map((r) => {
                  const sub =
                    "serving" in r
                      ? servingSummary(r.serving)
                      : r.manual?.calories != null
                        ? r.manual.calories + " kcal"
                        : "";
                  return (
                    <button
                      key={r.key}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => selectRecent(r)}
                    >
                      <span>
                        {r.name}
                        {sub && <small>{sub}</small>}
                      </span>
                      <Plus />
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className={s.fixedEmpty}>
                Type at least 2 characters to search foods.
              </div>
            )}
          </div>
        </div>
      )}

      {failed && (
        <p>
          Some food details are unavailable. You can still enter foods manually.
        </p>
      )}
    </div>
  );
}
