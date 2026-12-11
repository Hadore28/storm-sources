// Free-TV: a hand-checked playlist of free channels, grouped by country. storm keeps the Arabic and English ones.

import { defineExtension } from "@storm-sources/sdk";
import { m3uSource } from "../../m3u";
import { AR_EN_COUNTRIES } from "../../shared";

// the playlist's country groups, for entries that carry no country code
const GROUPS = new Set([
  "UK", "USA", "Canada", "Australia", "Ireland", "New Zealand",
  "United Arab Emirates", "Saudi Arabia", "Iraq", "Qatar", "Egypt", "Lebanon", "Somalia", "Jordan", "Kuwait", "Bahrain", "Oman",
  "Syria", "Palestine", "Yemen", "Libya", "Tunisia", "Algeria", "Morocco", "Sudan", "Mauritania", "Djibouti", "Comoros",
]);

export default defineExtension({
  pkg: "storm.tvsto.freetv",
  name: "Free-TV",
  version: "1.0.4",
  app: "tvsto",
  sources: [
    m3uSource({
      id: "freetv",
      name: "Free-TV",
      lang: "all",
      baseUrl: "https://github.com/Free-TV/IPTV",
      playlists: ["https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8"],
      groupsAreCountries: true,
      // groups like "News (AR)" and "VOD Movies (EN)" name their language
      keep: (country, group) => /\((?:AR|EN)\)\s*$/i.test(group ?? "") || GROUPS.has(group ?? "") || (!!country && AR_EN_COUNTRIES.has(country)),
    }),
  ],
});
