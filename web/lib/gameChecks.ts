// One pending mutation per account, local date and game. Clicks during a
// request update the desired value without racing the request in flight.
export type GameCheck = {
  desired: boolean;
  confirmed: boolean;
  changedAt: number;
};

export async function flushGameCheck(
  check: GameCheck,
  write: (played: boolean) => Promise<void>,
  isCurrent: () => boolean,
  delay = 220,
) {
  while (isCurrent()) {
    const remaining = check.changedAt + delay - Date.now();
    if (remaining > 0) {
      await new Promise((resolve) => setTimeout(resolve, remaining));
      continue;
    }
    if (check.desired === check.confirmed) return;
    const played = check.desired;
    await write(played);
    check.confirmed = played;
  }
}
