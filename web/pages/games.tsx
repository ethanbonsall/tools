import Head from "next/head";
import { ArrowUpRight, Check } from "lucide-react";
import { Skeleton } from "@/components/tools/Skeleton";
import { GuideButton, PageGuide } from "@/components/homebase/PageGuide";
import { useRequireAuth } from "@/lib/auth";
import { useEntries } from "@/lib/entries";
import { games, playedGames, type Game } from "@/lib/games";
import { useGameCheck } from "@/lib/useGameCheck";
import { useToday } from "@/lib/useToday";

function GameTile({
  game,
  day,
  played,
}: {
  game: Game;
  day: string;
  played: boolean;
}) {
  const { title, url, icon: Icon } = game;
  const setPlayed = useGameCheck(title, day);
  return (
    <article className="game-tile panel" data-complete={played}>
      <a
        href={url}
        onClick={() => setPlayed(true)}
        onAuxClick={(event) => {
          if (event.button === 1) setPlayed(true);
        }}
        aria-label={"Play " + title + " (opens in a new tab)"}
        target="_blank"
        rel="noopener noreferrer"
      >
        <span className="game-symbol">
          <Icon />
        </span>
        <ArrowUpRight className="game-launch" aria-hidden="true" />
        <h2>{title}</h2>
      </a>
      <label className="game-check">
        <input
          type="checkbox"
          aria-label={"Played " + title}
          checked={played}
          onChange={(event) => setPlayed(event.currentTarget.checked)}
        />
        <span aria-hidden="true">{played && <Check />}</span>
      </label>
    </article>
  );
}

export default function GamesPage() {
  const { userId, loading } = useRequireAuth();
  const today = useToday();
  const { items, query } = useEntries("games");
  const checked = playedGames(items);
  return (
    <main className="hb-page game-room">
      <Head>
        <title>Daily Games · Homebase</title>
      </Head>
      <header className="hb-title">
        <div>
          <h1>Daily Games</h1>
          <p>
            {new Date(today + "T12:00").toLocaleDateString("en-US", {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </p>
        </div>
        {query.data && (
          <div className="game-score">
            <span aria-live="polite">
              <b>
                {checked.size} / {games.length}
              </b>{" "}
              played
            </span>
            <progress
              aria-label="Games played today"
              value={checked.size}
              max={games.length}
            />
          </div>
        )}
      </header>
      <PageGuide
        userId={userId}
        pageId="games"
        hideTrigger
        title="Daily Games"
        summary="A lightweight checklist for your favorite daily puzzles. Launching a game opens it in a new tab and automatically checks it off for today."
        steps={[
          "Click any tile to open the puzzle in a new tab.",
          "Toggle the checkbox manually if you already played on another device.",
        ]}
        links={[
          { label: "Home", href: "/app", note: "shows today’s puzzle check-off grid" },
        ]}
      />
      {query.isLoadingError ? (
        <button className="hb-secondary" onClick={() => query.refetch()}>
          Retry loading games
        </button>
      ) : (
        <div className="game-grid">
          {games.map((game) =>
            loading || query.isPending ? (
              <Skeleton key={game.title} className="h-36" />
            ) : (
              <GameTile
                key={game.title}
                day={today}
                game={game}
                played={checked.has(game.title)}
              />
            ),
          )}
        </div>
      )}
      <div className="mt-auto flex justify-end pt-4">
        <GuideButton userId={userId} pageId="games" label="Guide" />
      </div>
    </main>
  );
}
