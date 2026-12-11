// AniTaku — the JSON API behind the AniTaku Android app (an EasyPlex backend).
// Episodes are files on MediaFire and Pixeldrain; each is turned into its
// direct video file so it plays in storm's own player.

import {
  SourceError,
  chapterNumber,
  clean,
  defineAnimeSource,
  defineExtension,
  demographic,
  genreKey,
  year,
  type AnimeDetails,
  type AnimeSummary,
  type Context,
  type Episode,
  type Paged,
  type Text,
  type VideoServer,
} from "@storm-sources/sdk";
import { withDirect } from "../../../players";

const API = "https://anitakuapp.hasalaty.com/public/api";
// What the app sends: a fixed token, its package name, and a salt after every path.
const SALT = "UECatLeZvbJKKgjRMwTPv6trTk8wuxV9qab4tJ20YACgtSWvLAWTSu1LEbi0JPLTwfhupKyRM2H483M52qfmYfly8iCdG44JTOtJ171jBgQ1UEVCXxjHYrvkjhb9bkGP";
const APP_HEADERS = {
  "User-Agent": "EasyPlex (Android 7.1.2; SM-G977N; samsung beyond1q; en)",
  Packagename: "com.anitaku",
  Authorization: "Bearer greenfubukitatsumakisaitamayellowgenosopmthirdseaoson",
};
const L = (en: string, ar: string): Text => ({ en, ar });

interface AtCard {
  id: number;
  type?: string;
  name?: string;
  title?: string;
  poster_path?: string;
  vote_average?: number;
}
interface AtVideo {
  server?: string;
  link?: string;
  lang?: string;
  embed?: number;
  hls?: number;
}
interface AtEpisode {
  id: number;
  episode_number?: number;
  name?: string;
  air_date?: string;
  still_path?: string;
  videos?: AtVideo[];
}
interface AtShow extends AtCard {
  original_name?: string;
  overview?: string;
  backdrop_path?: string;
  first_air_date?: string;
  release_date?: string;
  genres?: { name?: string }[];
  networks?: { name?: string }[];
  tmdb_id?: number | string;
  imdb_external_id?: string;
  seasons?: { season_number: number; episodes?: AtEpisode[] }[];
  videos?: AtVideo[];
}

const api = <T>(ctx: Context, path: string, query?: Record<string, string | number>, cacheMs?: number) =>
  ctx.http.json<T>(`${API}/${path}/${SALT}`, { query, headers: APP_HEADERS, cacheMs });

const card = (o: AtCard): AnimeSummary => ({
  id: `${o.type === "movie" ? "movie" : "serie"}:${o.id}`,
  title: clean(o.name ?? o.title),
  cover: o.poster_path,
  type: o.type === "movie" ? "movie" : "tv",
});

const split = (id: string) => {
  const m = /^(serie|movie):(\d+)$/.exec(id);
  if (!m) throw new SourceError("not-found", `AniTaku has no title "${id}"`);
  return { kind: m[1], num: m[2] };
};

const show = (ctx: Context, id: string) => {
  const { kind, num } = split(id);
  return api<AtShow>(ctx, kind === "movie" ? `media/detail/${num}` : `series/show/${num}`, undefined, 10 * 60_000);
};

async function paged(ctx: Context, path: string, page: number): Promise<Paged<AnimeSummary>> {
  const d = await api<{ data?: AtCard[]; current_page?: number; last_page?: number }>(ctx, path, { page });
  return { items: (d.data ?? []).map(card), hasNext: (d.current_page ?? 1) < (d.last_page ?? 1) };
}

function server(v: AtVideo): VideoServer | null {
  const link = v.link?.trim();
  if (!link || !/^https?:\/\//.test(link)) return null;
  const quality = /\b(4K|FHD|HD|SD)\b/i.exec(v.server ?? "")?.[1]?.toUpperCase();
  const base = { name: clean((v.server ?? "").replace(/\b(4K|FHD|HD|SD)\b/i, "")) || new URL(link).host, quality, audio: "sub" as const, lang: /arab/i.test(v.lang ?? "") ? "ar" : undefined };
  if (v.hls || /\.m3u8(\?|$)/.test(link)) return { ...base, url: link, kind: "hls" };
  if (/\.(mp4|webm)(\?|$)/.test(link)) return { ...base, url: link, kind: "mp4" };
  return { ...base, url: link, kind: "embed" };
}

// file pages (MediaFire, Pixeldrain) only count once they've turned into a video
const isFilePage = (s: VideoServer) => s.kind === "embed" && /mediafire\.com|pixeldrain\.com/.test(s.url);

// Seasons here are story arcs; episodes are numbered straight through, as the app shows them.
// season 0 holds the specials; they go after the regular seasons
function allEpisodes(s: AtShow): (AtEpisode & { n: number; special: boolean })[] {
  let n = 0;
  const rank = (season: number) => (season === 0 ? Number.MAX_SAFE_INTEGER : season);
  return (s.seasons ?? [])
    .slice()
    .sort((a, b) => rank(a.season_number) - rank(b.season_number))
    .flatMap((season) =>
      (season.episodes ?? [])
        .slice()
        .sort((a, b) => (a.episode_number ?? 0) - (b.episode_number ?? 0))
        .map((e) => ({ ...e, special: season.season_number === 0 })),
    )
    .map((e) => ({ ...e, n: ++n }));
}

// "الحلقة 1078.5" is the number fans know; titles that restart every season keep the running count
function numbered(list: ReturnType<typeof allEpisodes>) {
  const titled = list.map((e) => chapterNumber(e.name));
  const regular = list.flatMap((e, i) => (e.special ? [] : [titled[i]]));
  const rising = regular.every((v, i) => v !== undefined && (i === 0 || v > regular[i - 1]!));
  const taken = new Set(rising ? regular : list.filter((e) => !e.special).map((e) => e.n));
  return list.map((e, i) => {
    if (!e.special) return rising ? titled[i] : e.n;
    const t = titled[i];
    return t !== undefined && !taken.has(t) ? t : undefined;
  });
}

const anitaku = defineAnimeSource({
  id: "anitaku",
  name: "AniTaku",
  lang: "ar",
  baseUrl: "https://anitakuapp.hasalaty.com",
  rateLimit: { requests: 4, perMs: 1000 },
  cache: { servers: 8 * 60_000 },
  listings: [
    { id: "latest", label: L("Recently added", "أُضيفت حديثاً") },
    { id: "popular", label: L("Most watched", "الأكثر مشاهدة") },
  ],
  filters: [],

  list: (ctx, { listing, page }) => paged(ctx, listing === "popular" ? "series/byviews" : "genres/latestseries/all", page),

  async search(ctx, { query, page }) {
    if (page > 1) return { items: [], hasNext: false };
    const d = await api<{ search?: AtCard[] }>(ctx, `search/${encodeURIComponent(query)}`);
    return { items: (d.search ?? []).map(card), hasNext: false };
  },

  async details(ctx, id): Promise<AnimeDetails> {
    const { kind } = split(id);
    const s = await show(ctx, id);
    if (!s?.id) throw new SourceError("not-found", `AniTaku has no title "${id}"`);
    const tags = (s.genres ?? []).map((g) => clean(g.name)).filter(Boolean);
    const episodes = kind === "movie" ? 1 : allEpisodes(s).length;
    return {
      ...card({ ...s, type: kind === "movie" ? "movie" : "serie" }),
      altTitles: [clean(s.original_name)].filter(Boolean),
      description: clean(s.overview) || undefined,
      year: year(s.first_air_date ?? s.release_date),
      genres: [...new Set(tags)].filter((g) => !demographic(g) && g !== "جوسي").map((name) => ({ name, key: genreKey(name) })),
      studios: (s.networks ?? []).map((n) => clean(n.name)).filter(Boolean),
      episodeCount: episodes || undefined,
      links: { tmdb: s.tmdb_id ? String(s.tmdb_id) : undefined, imdb: s.imdb_external_id || undefined },
    };
  },

  async episodes(ctx, id): Promise<Episode[]> {
    if (split(id).kind === "movie") return [{ id: "movie", number: 1 }];
    const list = allEpisodes(await show(ctx, id));
    const numbers = numbered(list);
    return list.map((e, i) => ({
      id: String(e.id),
      number: numbers[i],
      title: clean(e.name) || undefined,
      date: e.air_date,
      thumbnail: e.still_path,
    }));
  },

  async servers(ctx, animeId, episodeId) {
    const s = await show(ctx, animeId);
    const videos = split(animeId).kind === "movie" ? (s.videos ?? []) : (allEpisodes(s).find((e) => String(e.id) === episodeId)?.videos ?? []);
    if (!videos.length) throw new SourceError("not-found", `AniTaku has no video for episode ${episodeId}`);
    const found = (await withDirect(ctx, videos.slice(0, 8).map(server).filter((v): v is VideoServer => !!v), "https://anitakuapp.hasalaty.com/")).filter((s) => !isFilePage(s));
    if (!found.length) throw new SourceError("not-found", "AniTaku's files for this episode were removed");
    return found;
  },
});

export default defineExtension({
  pkg: "storm.anisto.anitaku",
  name: "AniTaku",
  version: "1.0.18",
  app: "anisto",
  sources: [anitaku],
});
