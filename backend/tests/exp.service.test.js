import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { User } from "../src/models/user.model.js";
import { expRequired, getEffectiveStreak, grantExp } from "../src/services/exp.service.js";

const origFindById = User.findById;

afterEach(() => {
  User.findById = origFindById;
});

describe("exp.service", () => {
  it("expRequired scales with Math.floor(300 * level^1.6)", () => {
    assert.equal(expRequired(1), 300);
    assert.equal(expRequired(2), Math.floor(300 * Math.pow(2, 1.6)));
    assert.equal(expRequired(10), Math.floor(300 * Math.pow(10, 1.6)));
    assert.equal(expRequired(100), Math.floor(300 * Math.pow(100, 1.6)));
  });

  it("getEffectiveStreak returns 0 on missing data or expired streak (>1 IST day) and keeps active streak within 1 day", (t) => {
    // 2026-12-19 00:10 IST === 2026-12-18T18:40:00.000Z
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-18T18:40:00.000Z").getTime() });

    assert.equal(getEffectiveStreak(null), 0);
    assert.equal(getEffectiveStreak({ currentStreak: 0, lastActionDate: new Date() }), 0);
    assert.equal(getEffectiveStreak({ currentStreak: 4, lastActionDate: null }), 0);

    // Last action at 2026-12-18 23:50 IST (18:20 UTC same UTC day, yesterday in IST -> diffDays = 1)
    assert.equal(
      getEffectiveStreak({
        currentStreak: 5,
        lastActionDate: new Date("2026-12-18T18:20:00.000Z"),
      }),
      5
    );

    // Last action at 2026-12-17 23:50 IST (diffDays = 2 -> broken streak)
    assert.equal(
      getEffectiveStreak({
        currentStreak: 5,
        lastActionDate: new Date("2026-12-17T18:20:00.000Z"),
      }),
      0
    );
  });

  it("grantExp validates baseExp against NaN, Infinity, non-numbers, and <= 0", async () => {
    for (const badVal of [0, -25, NaN, Infinity, -Infinity, "25", null, undefined]) {
      await assert.rejects(() => grantExp("user-1", badVal), /Invalid EXP value/);
    }
  });

  it("grantExp updates IST streaks accurately across midnight boundaries, caps multiplier at 2x, and caps level at 100", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-18T18:40:00.000Z").getTime() });

    const userId = new mongoose.Types.ObjectId().toString();
    const state = {
      _id: userId,
      level: 1,
      exp: 290,
      totalExp: 290,
      currentStreak: 25, // capped multiplier: 1 + min(26 * 0.05, 1) = 2.0
      // 2026-12-18 23:50 IST -> 1 IST calendar day before 2026-12-19 00:10 IST
      lastActionDate: new Date("2026-12-18T18:20:00.000Z"),
      async save() {
        return this;
      },
    };
    User.findById = async (id) => (id === userId ? state : null);

    const result = await grantExp(userId, 100, true);
    assert.equal(result.streak, 26);
    assert.equal(result.gainedExp, 200); // 100 * 2.0
    assert.equal(result.level, 2); // 290 + 200 = 490 -> -300 = 190
    assert.equal(result.exp, 190);
    assert.equal(state.totalExp, 490);

    // Same IST day (18:50 UTC = 00:20 IST on Dec 19): streak must NOT increment again
    t.mock.timers.setTime(new Date("2026-12-18T18:50:00.000Z").getTime());
    const sameDay = await grantExp(userId, 100, true);
    assert.equal(sameDay.streak, 26);

    // Future lastActionDate (diffDays < 0) keeps streak and lastActionDate untouched
    const futureDate = new Date("2026-12-25T10:00:00.000Z");
    state.lastActionDate = futureDate;
    await grantExp(userId, 100, true);
    assert.equal(state.currentStreak, 26);
    assert.equal(state.lastActionDate.getTime(), futureDate.getTime());

    // Level 100 cap: exp cannot exceed expRequired(100)
    state.level = 100;
    state.exp = expRequired(100) - 10;
    const capped = await grantExp(userId, 500, false);
    assert.equal(capped.level, 100);
    assert.equal(capped.exp, expRequired(100));
  });

  it("grantExp serializes concurrent EXP updates per user without lost updates", async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const state = {
      _id: userId,
      level: 1,
      exp: 0,
      totalExp: 0,
      currentStreak: 0,
      lastActionDate: null,
      async save() {
        await new Promise((r) => setTimeout(r, 10));
        return this;
      },
    };
    User.findById = async () => state;

    await Promise.all([
      grantExp(userId, 50, false),
      grantExp(userId, 50, false),
      grantExp(userId, 50, false),
      grantExp(userId, 50, false),
      grantExp(userId, 50, false),
    ]);

    assert.equal(state.totalExp, 250);
    assert.equal(state.exp, 250);
  });
});
