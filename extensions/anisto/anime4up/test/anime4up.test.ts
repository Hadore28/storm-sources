import { contractTests } from "@storm-sources/host/testkit";
import anime4up from "../src/index";

// new episodes come in batches, so a whole page can be two shows

contractTests(anime4up, [{ source: "anime4up", item: "death-note", search: { query: "death note", expect: "Death Note" }, minItems: 2, minChapters: 30 }], `${import.meta.dir}/fixtures`);
