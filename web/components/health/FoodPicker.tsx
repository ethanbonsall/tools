import { useEffect, useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Skeleton } from "@/components/tools/Skeleton";
import {
  indexFoods,
  searchFoods,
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
  add,
  reuse,
  loading,
  failed,
}: {
  foods: Food[];
  recent: Recent[];
  add: (s: Serving) => void;
  reuse: (r: Recent) => void;
  loading: boolean;
  failed: boolean;
}) {
  const index = useMemo(() => indexFoods(foods), [foods]);
  const [query, setQuery] = useState("");
  const [brandsOnly, setBrandsOnly] = useState(false);
  const text = query.trim().toLowerCase();
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(text), 220);
    return () => clearTimeout(timer);
  }, [text]);

  const ready = text.length >= 3 && debounced === text;
  const brands = useQuery({
    queryKey: ["health-food-search", text],
    enabled: ready,
    staleTime: 30 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: false,
    queryFn: ({ signal }) => lookupBrands({ query: text }, signal),
  });

  const generic = useMemo(
    () => (brandsOnly ? [] : searchFoods(index, text)),
    [index, text, brandsOnly],
  );
  const pending =
    text.length >= 3 && !brands.data && (!ready || brands.isPending);
  const products = brands.data ?? [];
  const results = [...generic.slice(0, 3), ...products, ...generic.slice(3)];

  function select(food: Food) {
    add({ food, portion: portionsFor(food)[0], quantity: "1" });
    setQuery("");
  }

  return (
    <div className={s.search}>
      <label>
        Search foods
        <input
          type="search"
          placeholder="Food, brand or barcode"
          autoComplete="off"
          data-focus
          maxLength={90}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (results.length) select(results[0]);
            }
          }}
        />
      </label>

      <div className={s.sources}>
        {["All foods", "Branded"].map((label, i) => (
          <button
            key={label}
            type="button"
            aria-pressed={brandsOnly === Boolean(i)}
            onClick={() => setBrandsOnly(Boolean(i))}
          >
            {label}
          </button>
        ))}
      </div>

      <div className={s.fixedResults} aria-label="Food matches">
        {text.length >= 2 ? (
          results.length > 0 ? (
            <div className={s.results}>
              {results.map((f) => (
                <button key={f.id} type="button" onClick={() => select(f)}>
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
          <>
            <div className={s.fixedHeader}>Recently added</div>
            <div className={s.results}>
              {recent.map((r) => (
                <button key={r.key} type="button" onClick={() => reuse(r)}>
                  <span>
                    {r.name}
                    <small>
                      {"serving" in r
                        ? servingSummary(r.serving)
                        : r.manual?.calories != null
                          ? r.manual.calories + " kcal"
                          : "Manual entry"}
                    </small>
                  </span>
                  <Plus />
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className={s.fixedEmpty}>
            Type to search foods, or switch to Manual entry.
          </div>
        )}
      </div>

      {failed && (
        <p>
          Some food details are unavailable. You can still enter foods manually.
        </p>
      )}
    </div>
  );
}
