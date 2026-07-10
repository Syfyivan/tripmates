// Common Chinese names for popular travel destinations, mapped to the
// English/romanized query that Open-Meteo's geocoder actually indexes them
// under, plus the ISO country code we expect back. Open-Meteo's geocoding
// dataset is unreliable for Chinese city names of *foreign* cities: it either
// finds nothing ("首尔", "纽约", "大阪") or silently matches an unrelated
// same-named place inside China ("东京" resolves to a small town in Jiangsu,
// not Tokyo). Looking the alias up first and querying in the language the
// place is actually indexed under fixes both failure modes. Every entry here
// was verified against the live API (see scratchpad/validate-aliases.js).
//
// country is used as a safety filter: if the geocoder's top candidates for
// the aliased query don't include a match for this country, we treat it as a
// miss and return null rather than risk showing weather for the wrong place.
export type CityAlias = { query: string; country: string };

export const CITY_ALIASES: Record<string, CityAlias> = {
  东京: { query: 'Tokyo', country: 'JP' },
  大阪: { query: 'Osaka', country: 'JP' },
  京都: { query: 'Kyoto', country: 'JP' },
  名古屋: { query: 'Nagoya', country: 'JP' },
  横滨: { query: 'Yokohama', country: 'JP' },
  福冈: { query: 'Fukuoka', country: 'JP' },
  神户: { query: 'Kobe', country: 'JP' },
  札幌: { query: 'Sapporo', country: 'JP' },
  那霸: { query: 'Naha', country: 'JP' },
  首尔: { query: 'Seoul', country: 'KR' },
  釜山: { query: 'Busan', country: 'KR' },
  曼谷: { query: 'Bangkok', country: 'TH' },
  普吉岛: { query: 'Phuket', country: 'TH' },
  清迈: { query: 'Chiang Mai', country: 'TH' },
  新加坡: { query: 'Singapore', country: 'SG' },
  吉隆坡: { query: 'Kuala Lumpur', country: 'MY' },
  槟城: { query: 'Penang', country: 'MY' },
  河内: { query: 'Hanoi', country: 'VN' },
  胡志明市: { query: 'Ho Chi Minh City', country: 'VN' },
  岘港: { query: 'Da Nang', country: 'VN' },
  马尼拉: { query: 'Manila', country: 'PH' },
  巴厘岛: { query: 'Denpasar', country: 'ID' },
  雅加达: { query: 'Jakarta', country: 'ID' },
  纽约: { query: 'New York City', country: 'US' },
  洛杉矶: { query: 'Los Angeles', country: 'US' },
  旧金山: { query: 'San Francisco', country: 'US' },
  拉斯维加斯: { query: 'Las Vegas', country: 'US' },
  芝加哥: { query: 'Chicago', country: 'US' },
  华盛顿: { query: 'Washington', country: 'US' },
  波士顿: { query: 'Boston', country: 'US' },
  西雅图: { query: 'Seattle', country: 'US' },
  多伦多: { query: 'Toronto', country: 'CA' },
  温哥华: { query: 'Vancouver', country: 'CA' },
  伦敦: { query: 'London', country: 'GB' },
  巴黎: { query: 'Paris', country: 'FR' },
  罗马: { query: 'Rome', country: 'IT' },
  米兰: { query: 'Milan', country: 'IT' },
  威尼斯: { query: 'Venice', country: 'IT' },
  巴塞罗那: { query: 'Barcelona', country: 'ES' },
  马德里: { query: 'Madrid', country: 'ES' },
  阿姆斯特丹: { query: 'Amsterdam', country: 'NL' },
  柏林: { query: 'Berlin', country: 'DE' },
  慕尼黑: { query: 'Munich', country: 'DE' },
  法兰克福: { query: 'Frankfurt', country: 'DE' },
  苏黎世: { query: 'Zurich', country: 'CH' },
  日内瓦: { query: 'Genève', country: 'CH' },
  维也纳: { query: 'Vienna', country: 'AT' },
  布拉格: { query: 'Prague', country: 'CZ' },
  雅典: { query: 'Athens', country: 'GR' },
  里斯本: { query: 'Lisbon', country: 'PT' },
  都柏林: { query: 'Dublin', country: 'IE' },
  悉尼: { query: 'Sydney', country: 'AU' },
  墨尔本: { query: 'Melbourne', country: 'AU' },
  奥克兰: { query: 'Auckland', country: 'NZ' },
  迪拜: { query: 'Dubai', country: 'AE' },
  伊斯坦布尔: { query: 'Istanbul', country: 'TR' },
  开罗: { query: 'Cairo', country: 'EG' },
  莫斯科: { query: 'Moscow', country: 'RU' },
};
