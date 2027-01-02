import { test } from "node:test";
import assert from "node:assert/strict";
import { games, playedGames } from "../lib/games.ts";

test("the home widget and daily grid share fourteen distinct games", () => {
  assert.deepEqual(
    games.map((game) => game.title),
    [
      "Wordle",
      "Connections",
      "Strands",
      "Spelling Bee",
      "Mini Crossword",
      "Worldle",
      "Contexto",
      "TimeGuessr",
      "Krillion",
      "Perceptle",
      "Size It Up",
      "Framed",
      "Songless",
      "Calibrate",
    ],
  );
  assert.equal(
    games.find((game) => game.title === "Strands").url,
    "https://www.nytimes.com/games/strands",
  );
  assert.equal(
    games.find((game) => game.title === "Calibrate").url,
    "/calibrate",
  );
  assert.equal(new Set(games.map((game) => game.icon)).size, games.length);
});
test("previous checks for retired games do not inflate progress", () => {
  assert.deepEqual(
    [
      ...playedGames([
        { title: "Minute Cryptic" },
        { title: "Krillion" },
        { title: "Krillion" },
      ]),
    ],
    ["Krillion"],
  );
});
