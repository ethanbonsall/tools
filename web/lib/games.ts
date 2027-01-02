import {
  WholeWord,
  Blocks,
  Route,
  Hexagon,
  Grid3X3,
  Globe,
  Sparkles,
  History,
  Fish,
  Eye,
  Ruler,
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
    title: "Strands",
    url: "https://www.nytimes.com/games/strands",
    icon: Route,
  },
  {
    title: "Spelling Bee",
    url: "https://www.nytimes.com/puzzles/spelling-bee",
    icon: Hexagon,
  },
  {
    title: "Mini Crossword",
    url: "https://www.nytimes.com/crosswords/game/mini",
    icon: Grid3X3,
  },
  {
    title: "Worldle",
    url: "https://worldle.teuteuf.fr/",
    icon: Globe,
  },
  {
    title: "Contexto",
    url: "https://contexto.me/",
    icon: Sparkles,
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
