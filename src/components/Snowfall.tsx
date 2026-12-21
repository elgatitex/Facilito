import type { CSSProperties } from "react";

interface FlakeSpec {
  left: string;
  size: number;
  opacity: number;
  duration: string;
  delay: string;
}

const FLAKES: FlakeSpec[] = [
  { left: "4%", size: 5, opacity: 0.4, duration: "15s", delay: "-2s" },
  { left: "11%", size: 7, opacity: 0.35, duration: "19s", delay: "-8s" },
  { left: "19%", size: 4, opacity: 0.45, duration: "14s", delay: "-5s" },
  { left: "27%", size: 6, opacity: 0.3, duration: "21s", delay: "-11s" },
  { left: "35%", size: 5, opacity: 0.38, duration: "17s", delay: "-3s" },
  { left: "44%", size: 8, opacity: 0.25, duration: "22s", delay: "-14s" },
  { left: "53%", size: 4, opacity: 0.42, duration: "13s", delay: "-6s" },
  { left: "61%", size: 6, opacity: 0.35, duration: "18s", delay: "-9s" },
  { left: "70%", size: 5, opacity: 0.4, duration: "16s", delay: "-1s" },
  { left: "79%", size: 7, opacity: 0.28, duration: "20s", delay: "-12s" },
  { left: "87%", size: 4, opacity: 0.44, duration: "15s", delay: "-7s" },
  { left: "94%", size: 6, opacity: 0.32, duration: "19s", delay: "-4s" },
];

export function Snowfall() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 overflow-hidden pointer-events-none z-0"
    >
      {FLAKES.map((flake, idx) => {
        const style = {
          left: flake.left,
          width: `${flake.size}px`,
          height: `${flake.size}px`,
          opacity: flake.opacity,
          "--snow-duration": flake.duration,
          "--snow-delay": flake.delay,
        } as CSSProperties;

        return <span key={idx} className="snowflake" style={style} />;
      })}
    </div>
  );
}
