const COLORS = [
  "#34d399", // emerald
  "#5eead4", // mint
  "#60a5fa", // sky
  "#fbbf24", // amber
  "#f472b6", // rose
  "#a78bfa", // violet
];

export function burstConfetti(target: HTMLElement | null | undefined, count = 12) {
  if (typeof window === "undefined" || !target) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (typeof document.body.animate !== "function") return;

  const rect = target.getBoundingClientRect();
  const originX = rect.left + rect.width / 2;
  const originY = rect.top + rect.height / 2;

  const container = document.createElement("div");
  container.setAttribute("aria-hidden", "true");
  container.style.cssText =
    "position:fixed;inset:0;pointer-events:none;z-index:9999;overflow:hidden";
  document.body.appendChild(container);

  const pieces: Animation[] = [];
  for (let i = 0; i < count; i++) {
    const dot = document.createElement("span");
    const isStrip = i % 3 === 0;
    const size = isStrip ? 3 : 5;
    dot.style.cssText =
      `position:fixed;left:${originX}px;top:${originY}px;` +
      `width:${isStrip ? 7 : size}px;height:${size}px;` +
      `border-radius:${isStrip ? 1.5 : 999}px;` +
      `background:${COLORS[i % COLORS.length]};` +
      `transform:translate(-50%,-50%);`;
    container.appendChild(dot);

    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const distance = 26 + Math.random() * 26;
    const dx = Math.cos(angle) * distance;
    const dy = Math.sin(angle) * distance - 14;
    const spin = (Math.random() - 0.5) * 320;

    pieces.push(
      dot.animate(
        [
          {
            transform: "translate(-50%, -50%) scale(0.4) rotate(0deg)",
            opacity: 1,
          },
          {
            transform: `translate(calc(-50% + ${dx * 0.78}px), calc(-50% + ${dy * 0.78}px)) scale(1.05) rotate(${spin * 0.6}deg)`,
            opacity: 1,
            offset: 0.48,
          },
          {
            transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 22}px)) scale(0.4) rotate(${spin}deg)`,
            opacity: 0,
          },
        ],
        {
          duration: 580 + Math.random() * 140,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "forwards",
        },
      ),
    );
  }

  window.setTimeout(() => container.remove(), 800);
}
