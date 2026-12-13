// Which player hosts each video source uses, and how many storm turns into direct streams:
//   bun scripts/survey.ts [titles per source]
import type { AnimeDetails, FilmDetails } from "@storm-sources/sdk";
import { SourceHost, importExtension } from "@storm-sources/host";
import { readdirSync } from "node:fs";

const per = Number(process.argv[2] ?? 2);
const tally = new Map<string, { direct: number; embed: number; gone: number; samples: string[] }>();
const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "?";
  }
};

for (const app of ["anisto", "movisto"]) {
  for (const folder of readdirSync(`extensions/${app}`)) {
    const ext = await importExtension(`extensions/${app}/${folder}/src/index.ts`).catch(() => null);
    if (!ext) continue;
    const host = new SourceHost({});
    host.register(ext);
    for (const info of host.sources()) {
      try {
        const page = await host.list<{ id: string }>(info.id, info.listings[0].id, 1);
        for (const item of page.items.slice(0, per)) {
          let episode: string | undefined;
          if (info.app === "anisto") {
            await host.details<AnimeDetails>(info.id, item.id);
            episode = (await host.episodes(info.id, item.id)).at(-1)?.id;
          } else {
            const f = await host.details<FilmDetails>(info.id, item.id);
            episode = f.seasons?.length ? (await host.episodes(info.id, item.id, f.seasons[0].id))[0]?.id : undefined;
          }
          const servers = await host.servers(info.id, item.id, episode);
          for (const s of servers) {
            if (s.download) continue;
            const key = `${info.id} ${s.kind === "embed" ? hostOf(s.url) : s.name}`;
            const t = tally.get(key) ?? { direct: 0, embed: 0, gone: 0, samples: [] };
            if (s.unavailable) t.gone++;
            else if (s.kind === "embed") t.embed++;
            else t.direct++;
            if (s.kind === "embed" && !s.unavailable && t.samples.length < 2) t.samples.push(s.url);
            tally.set(key, t);
          }
        }
        console.error(`ok ${info.id}`);
      } catch (e) {
        console.error(`FAIL ${info.id}: ${String(e).slice(0, 200)}`);
      }
    }
  }
}
for (const [k, t] of [...tally].sort((a, b) => b[1].embed - a[1].embed)) console.log(`${k}\tdirect=${t.direct} embed=${t.embed} gone=${t.gone}\t${t.samples.join(" ")}`);
