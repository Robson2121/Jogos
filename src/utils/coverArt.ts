import { ConsolePlatform } from '../types/app';

export function getLibretroGithubRepos(consolePlatform: ConsolePlatform): string[] {
  switch (consolePlatform) {
    case 'Super Nintendo':
      return ['Nintendo_-_Super_Nintendo_Entertainment_System'];
    case 'NES / Famicom':
      return ['Nintendo_-_Nintendo_Entertainment_System'];
    case 'Mega Drive / Genesis':
      return ['Sega_-_Mega_Drive_-_Genesis'];
    case 'Master System / Game Gear':
      return ['Sega_-_Master_System_-_Mark_III', 'Sega_-_Game_Gear'];
    case 'Game Boy / GBA':
      return [
        'Nintendo_-_Game_Boy_Advance',
        'Nintendo_-_Game_Boy_Color',
        'Nintendo_-_Game_Boy',
      ];
    case 'Nintendo DS':
      return ['Nintendo_-_Nintendo_DS'];
    case 'Nintendo 64':
      return ['Nintendo_-_Nintendo_64'];
    case 'PlayStation 1':
      return ['Sony_-_PlayStation'];
    case 'PlayStation 2':
      return ['Sony_-_PlayStation_2'];
    case 'PlayStation 3':
      return ['Sony_-_PlayStation_3'];
    case 'PSP / Vita':
      return ['Sony_-_PlayStation_Portable', 'Sony_-_PlayStation_Vita'];
    case 'GameCube / Wii':
      return ['Nintendo_-_GameCube', 'Nintendo_-_Wii'];
    case 'Dreamcast':
      return ['Sega_-_Dreamcast'];
    case 'Sega Saturn':
      return ['Sega_-_Saturn'];
    case 'Atari 2600 / 7800':
      return ['Atari_-_2600', 'Atari_-_7800'];
    case 'PC Engine':
      return ['NEC_-_PC_Engine_-_TurboGrafx_16'];
    case 'Neo Geo':
      return ['SNK_-_Neo_Geo'];
    case 'Xbox 360':
      return ['Microsoft_-_Xbox_360'];
    case 'Nintendo Switch':
      return [];
    default:
      return [];
  }
}

export function cleanGameTitleForCover(rawTitle: string): string {
  return rawTitle
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^\d{3,5}\s*[-–—.]\s*(?=[A-Za-z])/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeTitle(input: string): string[] {
  const normalized = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\bii\b/g, '2')
    .replace(/\biii\b/g, '3')
    .replace(/\biv\b/g, '4')
    .replace(/[^a-z0-9\s]/g, ' ');
  return normalized.split(/\s+/).filter(Boolean);
}

const boxartTreeCache = new Map<string, string[]>();
const coverResultCache = new Map<string, string | null>();
let githubApiBlockedUntil = 0;

async function getRepoBoxartFiles(repo: string): Promise<string[]> {
  if (boxartTreeCache.has(repo)) {
    return boxartTreeCache.get(repo)!;
  }

  const storageKey = `vektor_boxarts_v1_${repo}`;
  try {
    const cached = sessionStorage.getItem(storageKey);
    if (cached) {
      const parsed = JSON.parse(cached) as string[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        boxartTreeCache.set(repo, parsed);
        return parsed;
      }
    }
  } catch {
    // Ignore sessionStorage failures
  }

  if (Date.now() < githubApiBlockedUntil) {
    return [];
  }

  try {
    const masterRes = await fetch(
      `https://api.github.com/repos/libretro-thumbnails/${repo}/git/trees/master`,
      { headers: { Accept: 'application/vnd.github+json' } }
    );
    if (masterRes.status === 403 || masterRes.status === 429) {
      githubApiBlockedUntil = Date.now() + 5 * 60 * 1000;
      return [];
    }
    if (!masterRes.ok) return [];

    const masterJson = (await masterRes.json()) as {
      tree?: { path: string; sha: string; type: string }[];
    };
    const boxartEntry = masterJson.tree?.find(
      (item) => item.path === 'Named_Boxarts' && item.type === 'tree'
    );
    if (!boxartEntry) return [];

    const boxartRes = await fetch(
      `https://api.github.com/repos/libretro-thumbnails/${repo}/git/trees/${boxartEntry.sha}`,
      { headers: { Accept: 'application/vnd.github+json' } }
    );
    if (boxartRes.status === 403 || boxartRes.status === 429) {
      githubApiBlockedUntil = Date.now() + 5 * 60 * 1000;
      return [];
    }
    if (!boxartRes.ok) return [];

    const boxartJson = (await boxartRes.json()) as {
      tree?: { path: string; type: string }[];
    };
    const files = (boxartJson.tree || [])
      .filter((item) => item.type === 'blob' && item.path.toLowerCase().endsWith('.png'))
      .map((item) => item.path);

    boxartTreeCache.set(repo, files);
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(files));
    } catch {
      // Ignore quota exceeded
    }
    return files;
  } catch {
    return [];
  }
}

function findBestBoxartFilename(query: string, files: string[]): string | null {
  const queryTokens = tokenizeTitle(query);
  if (queryTokens.length === 0 || files.length === 0) return null;

  let bestFile: string | null = null;
  let bestScore = 0;

  for (const fileName of files) {
    const baseWithoutExt = fileName.replace(/\.png$/i, '');
    const baseTitleOnly = baseWithoutExt.replace(/\([^)]*\)/g, ' ').replace(/\[[^\]]*\]/g, ' ');
    const candTokens = tokenizeTitle(baseTitleOnly);
    if (candTokens.length === 0) continue;

    const candSet = new Set(candTokens);
    let hits = 0;
    for (const qt of queryTokens) {
      if (candSet.has(qt)) hits += 1;
    }

    const coverage = hits / queryTokens.length;
    if (coverage < 0.72) continue;

    const extraTokens = Math.max(0, candTokens.length - hits);
    let score = coverage - extraTokens * 0.035;

    if (candTokens.length === queryTokens.length && hits === queryTokens.length) {
      score += 0.25;
    }

    if (/\(USA/i.test(fileName)) score += 0.2;
    else if (/\(World/i.test(fileName)) score += 0.16;
    else if (/\(Europe/i.test(fileName)) score += 0.13;
    else if (/\(Brazil/i.test(fileName)) score += 0.12;
    else if (/\(Japan/i.test(fileName)) score += 0.06;

    if (/\((Demo|Kiosk|Beta|Proto|Sample|Promo)/i.test(fileName) || /\[b\]/i.test(fileName)) {
      score -= 0.45;
    }

    if (score > bestScore) {
      bestScore = score;
      bestFile = fileName;
    }
  }

  return bestScore >= 0.65 ? bestFile : null;
}

function buildLibretroRawUrl(repo: string, fileName: string): string {
  return `https://raw.githubusercontent.com/libretro-thumbnails/${repo}/master/Named_Boxarts/${encodeURIComponent(fileName)}`;
}

async function probeImageUrl(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD' });
    if (res.ok) return true;
  } catch {
    // Fallback to image element probe
  }
  return false;
}

async function tryDirectLibretroProbes(repo: string, cleanTitle: string): Promise<string | null> {
  const libretroSanitized = cleanTitle.replace(/[:/*?"<>|]/g, '_').replace(/\s+/g, ' ').trim();
  const dashSanitized = cleanTitle.replace(/:\s+/g, ' - ').replace(/[/*?"<>|]/g, '_').trim();
  const baseVariants = Array.from(new Set([libretroSanitized, dashSanitized])).filter(Boolean);
  const suffixes = [
    ' (USA)',
    ' (USA) (En,Fr,De,Es,It)',
    ' (World)',
    ' (Europe)',
    ' (Europe) (En,Fr,De,Es,It)',
    ' (USA, Europe)',
    '',
  ];

  for (const base of baseVariants) {
    for (const suffix of suffixes) {
      const url = buildLibretroRawUrl(repo, `${base}${suffix}.png`);
      if (await probeImageUrl(url)) {
        return url;
      }
    }
  }
  return null;
}

async function searchWikipediaGameCover(
  cleanTitle: string,
  consolePlatform: ConsolePlatform
): Promise<string | null> {
  const consoleHint = consolePlatform.split('/')[0].trim();
  const queries = [
    { lang: 'en', q: `${cleanTitle} ${consoleHint} video game` },
    { lang: 'en', q: `${cleanTitle} video game` },
    { lang: 'pt', q: `${cleanTitle} jogo eletronico` },
  ];

  for (const item of queries) {
    try {
      const apiUrl =
        `https://${item.lang}.wikipedia.org/w/api.php?action=query&generator=search` +
        `&gsrsearch=${encodeURIComponent(item.q)}&gsrlimit=5` +
        `&prop=pageimages|pageterms&piprop=thumbnail&pithumbsize=600&format=json&origin=*`;
      const res = await fetch(apiUrl);
      if (!res.ok) continue;
      const data = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              index?: number;
              title?: string;
              thumbnail?: { source?: string };
              terms?: { description?: string[] };
            }
          >;
        };
      };

      const pages = Object.values(data.query?.pages || {}).sort(
        (a, b) => (a.index ?? 99) - (b.index ?? 99)
      );

      for (const page of pages) {
        const src = page.thumbnail?.source;
        if (!src || /\.svg/i.test(src)) continue;
        const pageTokens = tokenizeTitle(page.title || '');
        const queryTokens = tokenizeTitle(cleanTitle);
        const hits = queryTokens.filter((t) => pageTokens.includes(t)).length;
        if (queryTokens.length > 0 && hits / queryTokens.length < 0.5) continue;
        return src;
      }
    } catch {
      // Try next query
    }
  }

  return null;
}

async function probeImageElement(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(false);
      return;
    }
    const img = new Image();
    const timer = window.setTimeout(() => resolve(false), 5000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img.naturalWidth > 40 && img.naturalHeight > 40);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(false);
    };
    img.src = url;
  });
}

async function resolveGameTdbPs3Cover(ps3TitleId: string): Promise<string | null> {
  const cleanId = ps3TitleId.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!/^[A-Z]{4}\d{5}$/.test(cleanId)) return null;

  const regionGuess = cleanId.includes('US') || cleanId.includes('UB') || cleanId.includes('UA')
    ? ['US', 'EN', 'JA']
    : cleanId.includes('ES') || cleanId.includes('EB') || cleanId.includes('EA')
    ? ['EN', 'PT', 'US']
    : cleanId.includes('JM') || cleanId.includes('JS') || cleanId.includes('JB')
    ? ['JA', 'US', 'EN']
    : ['US', 'EN', 'PT', 'JA'];

  for (const reg of regionGuess) {
    const url = `https://art.gametdb.com/ps3/coverHQ/${reg}/${cleanId}.jpg`;
    if (await probeImageElement(url)) {
      return url;
    }
  }
  return null;
}

export async function resolveOriginalGameCover(
  rawTitle: string,
  consolePlatform: ConsolePlatform,
  ps3TitleId?: string
): Promise<string | null> {
  const cleanTitle = cleanGameTitleForCover(rawTitle);
  if ((!cleanTitle || cleanTitle.length < 2) && !ps3TitleId) return null;

  const cacheKey = `${consolePlatform}::${cleanTitle.toLowerCase()}::${ps3TitleId || ''}`;
  if (coverResultCache.has(cacheKey)) {
    return coverResultCache.get(cacheKey) ?? null;
  }

  const repos = getLibretroGithubRepos(consolePlatform);

  if (cleanTitle.length >= 2 && !/^ps3\s+[a-z]{4}\d{5}$/i.test(cleanTitle)) {
    // 1. Exact/fuzzy match against official Libretro Boxarts catalog via GitHub Tree
    for (const repo of repos) {
      const files = await getRepoBoxartFiles(repo);
      const bestFile = findBestBoxartFilename(cleanTitle, files);
      if (bestFile) {
        const url = buildLibretroRawUrl(repo, bestFile);
        coverResultCache.set(cacheKey, url);
        return url;
      }
    }

    // 2. Direct raw.githubusercontent probes (no API rate limit)
    for (const repo of repos) {
      const directUrl = await tryDirectLibretroProbes(repo, cleanTitle);
      if (directUrl) {
        coverResultCache.set(cacheKey, directUrl);
        return directUrl;
      }
    }

    // 3. Wikipedia infobox cover fallback (ideal for Switch / PS3 / Xbox 360 / modern games)
    const wikiUrl = await searchWikipediaGameCover(cleanTitle, consolePlatform);
    if (wikiUrl) {
      coverResultCache.set(cacheKey, wikiUrl);
      return wikiUrl;
    }
  }

  // 4. PS3 TitleID GameTDB official boxart fallback
  if (consolePlatform === 'PlayStation 3' && ps3TitleId) {
    const tdbUrl = await resolveGameTdbPs3Cover(ps3TitleId);
    if (tdbUrl) {
      coverResultCache.set(cacheKey, tdbUrl);
      return tdbUrl;
    }
  }

  coverResultCache.set(cacheKey, null);
  return null;
}
