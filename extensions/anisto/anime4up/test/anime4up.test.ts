import { afterAll } from "bun:test";
import { contractTests } from "@storm-sources/host/testkit";
import anime4up from "../src/index";

// new episodes come in batches, so a whole page can be two shows

// the recordings are of fall 2026 and "this season" goes by the date, so the clock runs from then
if (!process.env.STORM_LIVE) {
  const Real = Date;
  const shift = Real.parse("2026-11-15T12:00:00Z") - Real.now();
  globalThis.Date = class extends Real {
    constructor(...a: ConstructorParameters<DateConstructor>) {
      super(...((a.length ? a : [Real.now() + shift]) as [number]));
    }
    static now = () => Real.now() + shift;
  } as DateConstructor;
  afterAll(() => void (globalThis.Date = Real));
}

contractTests(anime4up, [{ source: "anime4up", item: "death-note", search: { query: "death note", expect: "Death Note" }, minItems: 2, minChapters: 30 }], `${import.meta.dir}/fixtures`);
