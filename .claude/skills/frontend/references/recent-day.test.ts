import {
  isRecentDay,
  mondayFirstColumn,
  recentDayKeys,
  recentDayLabel,
} from "@/lib/utils/recent-day";
import { describe, expect, it } from "vitest";

describe("recent-day", () => {
  it("lists the last 30 running days ending today, across the month change", () => {
    const days = recentDayKeys("2026-11-09");
    expect(days).toHaveLength(30);
    expect(days[0]).toBe("2026-10-11");
    expect(days.at(-1)).toBe("2026-11-09");
  });

  it("can span three months when February is in the window", () => {
    expect(recentDayKeys("2026-03-01")[0]).toBe("2026-01-31");
  });

  it("accepts exactly today back to 29 days ago", () => {
    expect(isRecentDay("2026-11-09", "2026-11-09")).toBe(true);
    expect(isRecentDay("2026-10-11", "2026-11-09")).toBe(true);
    expect(isRecentDay("2026-10-10", "2026-11-09")).toBe(false);
    expect(isRecentDay("2026-11-10", "2026-11-09")).toBe(false);
  });

  it("puts Monday in the first column and Sunday in the last", () => {
    expect(mondayFirstColumn("2026-11-09")).toBe(0);
    expect(mondayFirstColumn("2026-11-08")).toBe(6);
  });

  it("names the day with weekday and date", () => {
    expect(recentDayLabel("2026-11-06")).toBe("sex., 06/11");
  });
});
