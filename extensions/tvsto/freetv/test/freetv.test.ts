import { contractTests } from "@storm-sources/host/testkit";
import freetv from "../src/index";

contractTests(freetv, [{ source: "freetv", item: "BBCOne.uk", search: { query: "bbc", expect: "BBC One" } }], `${import.meta.dir}/fixtures`);
