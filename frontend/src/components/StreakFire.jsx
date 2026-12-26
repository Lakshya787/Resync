import { DotLottieReact } from "@lottiefiles/dotlottie-react";
import fire from "../assets/fire.lottie";

export default function StreakFire({ streak = 0 }) {
  const safeStreak = Number.isFinite(Number(streak)) ? Math.max(0, Number(streak)) : 0;

  const getFireSize = () => {
    if (safeStreak <= 1) return 60;
    if (safeStreak <= 3) return 80;
    if (safeStreak <= 7) return 110;
    if (safeStreak <= 14) return 150;
    if (safeStreak <= 30) return 200;
    return 260;
  };

  const size = getFireSize();

  return (
    <div className="flex flex-col items-center justify-center">
      
      <div
        style={{ width: size, height: size }}
        className={safeStreak === 0 ? "opacity-30 grayscale" : ""}
      >
        <DotLottieReact
          src={fire}
          autoplay={safeStreak > 0}
          loop={safeStreak > 0}
        />
      </div>

      <p className="text-sm text-slate-400 mt-2">
        {safeStreak} Day Streak
      </p>

    </div>
  );
}