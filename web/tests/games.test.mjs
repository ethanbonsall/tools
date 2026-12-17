import { test } from "node:test";
import assert from "node:assert/strict";
import { games, playedGames } from "../lib/games.ts";

test("the home widget and daily grid share eleven distinct games", () => {
  assert.deepEqual(
    games.map((game) => game.title),
    [
      "Wordle",
      "Connections",
      "Mini Crossword",
      "TimeGuessr",
      "Krillion",
      "Perceptle",
      "Size It Up",
      "Minute Cryptic",
      "Framed",
      "Songless",
      "Calibrate",
    ],
  );
  assert.equal(
    games.find((game) => game.title === "Minute Cryptic").url,
    "https://www.minutecryptic.com/",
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
        { title: "Strands" },
        { title: "Krillion" },
        { title: "Krillion" },
      ]),
    ],
    ["Krillion"],
  );
});
