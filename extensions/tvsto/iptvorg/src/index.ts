// IPTV-org: the big public catalog of free-to-air channels, published as static JSON.
// streams.json holds the feeds, channels.json the names, countries and categories, logos.json the logos,
// feeds.json each feed's languages. storm keeps the Arabic and English channels.

import { SourceError, clean, defineExtension, defineTvSource, type ChannelSummary, type Context } from "@storm-sources/sdk";
import { AR_EN_COUNTRIES, L, unwanted, channelFilters, feedServers, filterChannels, memo, paged, type Feed } from "../../shared";

const API = "https://iptv-org.github.io/api";

interface Stream {
  channel: string | null;
  title: string;
  url: string;
  quality: string | null;
  referrer: string | null;
  user_agent: string | null;
}
interface Channel {
  id: string;
  name: string;
  alt_names?: string[];
  country?: string;
  categories?: string[];
  is_nsfw?: boolean;
  closed?: string | null;
  website?: string | null;
}
interface FeedInfo {
  channel: string;
  languages?: string[];
}
interface Logo {
  channel: string;
  feed: string | null;
  url: string;
}

interface Rec extends ChannelSummary {
  names: string;
  website?: string;
  feeds: Feed[];
}

const catalog = memo(6 * 3_600_000, async (ctx: Context) => {
  const get = <T>(file: string) => ctx.http.json<T>(`${API}/${file}`, { timeoutMs: 60_000, cacheMs: 6 * 3_600_000 });
  const [streams, channels, logos, feeds] = await Promise.all([
    get<Stream[]>("streams.json"),
    get<Channel[]>("channels.json"),
    get<Logo[]>("logos.json").catch(() => [] as Logo[]),
    get<FeedInfo[]>("feeds.json").catch(() => [] as FeedInfo[]),
  ]);
  const byChannel = new Map(channels.map((c) => [c.id, c]));
  const logo = new Map<string, string>();
  for (const l of logos) if (l.channel && (!logo.has(l.channel) || !l.feed)) logo.set(l.channel, l.url);
  const languages = new Map<string, Set<string>>();
  for (const f of feeds) {
    let set = languages.get(f.channel);
    if (!set) languages.set(f.channel, (set = new Set()));
    for (const l of f.languages ?? []) set.add(l);
  }
  // by the feeds' languages, or by country when no feed names one
  const wanted = (ch: Channel) => {
    const langs = languages.get(ch.id);
    return langs?.size ? langs.has("ara") || langs.has("eng") : !!ch.country && AR_EN_COUNTRIES.has(ch.country);
  };

  const recs = new Map<string, Rec>();
  for (const s of streams) {
    if (!s.url) continue;
    // a stream with no channel has no known language
    const ch = s.channel ? byChannel.get(s.channel) : undefined;
    if (!ch || !wanted(ch) || unwanted(s.url, ch.name)) continue;
    if (ch.is_nsfw || ch.categories?.includes("xxx") || ch.closed) continue;
    let rec = recs.get(ch.id);
    if (!rec) {
      const title = clean(ch.name);
      if (!title) continue;
      rec = {
        id: ch.id,
        title,
        names: [title, ...(ch.alt_names ?? [])].join(" "),
        cover: logo.get(ch.id) || undefined,
        country: ch.country && /^[A-Z]{2}$/.test(ch.country) ? ch.country : undefined,
        categories: ch.categories ?? [],
        website: ch.website ?? undefined,
        feeds: [],
      };
      recs.set(ch.id, rec);
    }
    rec.feeds.push({ url: s.url, quality: s.quality ?? undefined, referrer: s.referrer ?? undefined, userAgent: s.user_agent ?? undefined });
  }
  const list = [...recs.values()]
    .map((r) => ({ ...r, streams: r.feeds.length, quality: [...r.feeds].sort((a, b) => (parseInt(b.quality ?? "") || 0) - (parseInt(a.quality ?? "") || 0))[0]?.quality }))
    .sort((a, b) => Number(!!b.cover) - Number(!!a.cover) || a.title.localeCompare(b.title));
  return { list, byId: new Map(list.map((r) => [r.id, r])) };
});

const summary = ({ feeds: _f, names: _n, website: _w, ...c }: Rec): ChannelSummary => c;

const iptvorg = defineTvSource({
  id: "iptvorg",
  name: "IPTV-org",
  lang: "all",
  baseUrl: "https://iptv-org.github.io",
  listings: [{ id: "channels", label: L("Channels", "القنوات"), filters: true }],
  filters: async (ctx) => channelFilters((await catalog(ctx)).list),
  searchFilters: true,

  async list(ctx, { page, filters }) {
    return paged(filterChannels((await catalog(ctx)).list, filters).map(summary), page);
  },

  async search(ctx, { query, page, filters }) {
    return paged(filterChannels((await catalog(ctx)).list, filters, query).map(summary), page);
  },

  async details(ctx, id) {
    const c = (await catalog(ctx)).byId.get(id);
    if (!c) throw new SourceError("not-found", `IPTV-org has no channel ${id}`);
    return { ...summary(c), website: c.website };
  },

  async servers(ctx, id) {
    const c = (await catalog(ctx)).byId.get(id);
    if (!c) throw new SourceError("not-found", `IPTV-org has no channel ${id}`);
    return feedServers(c.feeds);
  },
});

export default defineExtension({
  pkg: "storm.tvsto.iptvorg",
  name: "IPTV-org",
  version: "1.0.3",
  app: "tvsto",
  sources: [iptvorg],
});
