import {
  WholeWord,
  Blocks,
  Grid3X3,
  History,
  Fish,
  Eye,
  Ruler,
  KeyRound,
  Clapperboard,
  AudioLines,
  Compass,
} from "lucide-react";

export const games = [
  {
    title: "Wordle",
    url: "https://www.nytimes.com/games/wordle/index.html",
    icon: WholeWord,
  },
  {
    title: "Connections",
    url: "https://www.nytimes.com/games/connections",
    icon: Blocks,
  },
  {
    title: "Mini Crossword",
    url: "https://www.nytimes.com/crosswords/game/mini",
    icon: Grid3X3,
  },
  {
    title: "TimeGuessr",
    url: "https://timeguessr.com/play?mode=daily",
    icon: History,
  },
  {
    title: "Krillion",
    url: "https://krillion.io/",
    icon: Fish,
  },
  {
    title: "Perceptle",
    url: "https://perceptle.com/",
    icon: Eye,
  },
  {
    title: "Size It Up",
    url: "https://magnitudle.com/size-it-up",
    icon: Ruler,
  },
  {
    title: "Minute Cryptic",
    url: "https://www.minutecryptic.com/",
    icon: KeyRound,
  },
  {
    title: "Framed",
    url: "https://framed.wtf/",
    icon: Clapperboard,
  },
  {
    title: "Songless",
    url: "https://lessgames.com/songless",
    icon: AudioLines,
  },
  {
    title: "Calibrate",
    url: "/calibrate",
    icon: Compass,
  },
] as const;

export type Game = (typeof games)[number];

export function playedGames(items: readonly { title: string }[]) {
  const titles = new Set(items.map((item) => item.title));
  return new Set(
    games.filter((game) => titles.has(game.title)).map((game) => game.title),
  );
}
