import { User } from "../models/user.model.js";

const DEFAULT_TIMEZONE = "Asia/Kolkata";
const userExpQueues = new Map();

const getDayEpochInTimeZone = (date, timeZone = DEFAULT_TIMEZONE) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(date));

  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  return Date.UTC(year, month - 1, day);
};

export const getEffectiveStreak = (user, timeZone = DEFAULT_TIMEZONE) => {
  if (!user || !user.currentStreak || !user.lastActionDate) return 0;
  const todayEpoch = getDayEpochInTimeZone(new Date(), timeZone);
  const lastEpoch = getDayEpochInTimeZone(user.lastActionDate, timeZone);
  const diffDays = Math.round((todayEpoch - lastEpoch) / 86400000);
  if (diffDays > 1) return 0;
  return user.currentStreak;
};

/* =================================
EXP REQUIRED FOR NEXT LEVEL
================================= */

export const expRequired = (level) => {
  return Math.floor(300 * Math.pow(level, 1.6));
};

const runGrantExp = async (
  userId,
  baseExp,
  updateStreak = false,
  timeZone = DEFAULT_TIMEZONE
) => {
  const user = await User.findById(userId);

  if (!user) {
    throw new Error("User not found");
  }

  let streak = user.currentStreak;

  /* =========================
     STREAK LOGIC
  ========================= */

  if (updateStreak) {
    const now = new Date();
    const todayEpoch = getDayEpochInTimeZone(now, timeZone);

    if (user.lastActionDate) {
      const lastEpoch = getDayEpochInTimeZone(user.lastActionDate, timeZone);
      const diffDays = Math.round((todayEpoch - lastEpoch) / 86400000);

      if (diffDays === 1) {
        streak += 1;
        user.currentStreak = streak;
        user.lastActionDate = now;
      } else if (diffDays > 1) {
        streak = 1;
        user.currentStreak = 1;
        user.lastActionDate = now;
      }
      // If diffDays <= 0 (same day or future lastActionDate), keep streak & lastActionDate unchanged
    } else {
      streak = 1;
      user.currentStreak = 1;
      user.lastActionDate = now;
    }
  }

  /* =========================
     EXP MULTIPLIER
  ========================= */

  const multiplier = 1 + Math.min(streak * 0.05, 1);
  const gainedExp = Math.floor(baseExp * multiplier);

  user.exp += gainedExp;
  user.totalExp += gainedExp;

  /* =========================
     LEVEL UP SYSTEM
  ========================= */

  let required = expRequired(user.level);

  while (user.level < 100 && user.exp >= required) {
    user.exp -= required;
    user.level += 1;
    required = expRequired(user.level);
  }

  if (user.level >= 100) {
    user.level = 100;
    user.exp = Math.min(user.exp, expRequired(100));
  }

  await user.save();

  return {
    gainedExp,
    level: user.level,
    exp: user.exp,
    streak: user.currentStreak
  };
};

/* =================================
GRANT EXP TO USER
================================= */

export const grantExp = async (
  userId,
  baseExp,
  updateStreak = false,
  timeZone = DEFAULT_TIMEZONE
) => {
  if (typeof baseExp !== "number" || !Number.isFinite(baseExp) || baseExp <= 0) {
    throw new Error("Invalid EXP value");
  }

  const key = String(userId);
  const prev = userExpQueues.get(key) || Promise.resolve();
  const task = prev.then(
    () => runGrantExp(userId, baseExp, updateStreak, timeZone),
    () => runGrantExp(userId, baseExp, updateStreak, timeZone)
  );
  const tail = task.catch(() => {});
  userExpQueues.set(key, tail);

  try {
    return await task;
  } finally {
    if (userExpQueues.get(key) === tail) {
      userExpQueues.delete(key);
    }
  }
};