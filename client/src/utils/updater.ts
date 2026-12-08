export interface ReleasePatchNote {
  version: string;
  title: string;
  publishedAt: string;
  body: string;
  url: string;
}

export interface AppUpdateInfo {
  updateAvailable: boolean;
  currentVersion: string;
  latestVersion: string;
  downloadUrl: string | null;
  releaseNotes: string;
  patchNotes?: ReleasePatchNote[];
  releasePageUrl: string;
  canSelfUpdate: boolean;
}

interface GitHubReleasePayload {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: Array<{ name?: string; browser_download_url?: string }>;
}

const GITHUB_RELEASES_API =
  'https://api.github.com/repos/averageomen/TimberTower/releases?per_page=8';
const GITHUB_LATEST_API =
  'https://api.github.com/repos/averageomen/TimberTower/releases/latest';
const GITHUB_COMPARE_API_PREFIX =
  'https://api.github.com/repos/averageomen/TimberTower/compare/';
export const GITHUB_RELEASES_PAGE =
  'https://github.com/averageomen/TimberTower/releases';

export const APP_VERSION =
  typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '1.0.38';

export function compareSemver(a: string, b: string): number {
  const cleanA = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const cleanB = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(cleanA.length, cleanB.length, 3);
  for (let i = 0; i < len; i++) {
    const partA = cleanA[i] ?? 0;
    const partB = cleanB[i] ?? 0;
    if (partA > partB) return 1;
    if (partA < partB) return -1;
  }
  return 0;
}

function isCompareLinkOnlyBody(body: string): boolean {
  const trimmed = body.trim();
  if (!trimmed) return true;
  const nonEmptyLines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return (
    nonEmptyLines.length > 0 &&
    nonEmptyLines.every((line) =>
      /^\*\*Full Changelog\*\*:|^Full Changelog:|^https?:\/\/github\.com\/.+\/compare\//i.test(
        line
      )
    )
  );
}

async function enrichReleaseBodyFromCompare(
  rawBody: string,
  tagName: string,
  previousTagName?: string
): Promise<string> {
  const trimmed = rawBody.trim();
  if (!isCompareLinkOnlyBody(trimmed)) {
    return trimmed;
  }

  let compareRange: string | null = null;
  const match = trimmed.match(/\/compare\/([^\s)]+)/i);
  if (match?.[1]) {
    compareRange = match[1];
  } else if (previousTagName && tagName) {
    compareRange = `${previousTagName}...${tagName}`;
  }

  if (!compareRange) return trimmed;

  try {
    const res = await fetch(`${GITHUB_COMPARE_API_PREFIX}${compareRange}`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return trimmed;
    const data = (await res.json()) as {
      commits?: Array<{ commit?: { message?: string } }>;
    };
    const bullets: string[] = [];
    for (const item of data.commits ?? []) {
      const msg = String(item.commit?.message ?? '').trim();
      if (!msg) continue;
      const lines = msg
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const subject = lines[0];
      if (!subject || /^merge\b/i.test(subject)) continue;
      bullets.push(`- ${subject}`);
      for (const extra of lines.slice(1)) {
        if (/^[-*•]\s+/.test(extra)) {
          bullets.push(`  - ${extra.replace(/^[-*•]\s+/, '')}`);
        }
      }
    }
    if (bullets.length > 0) {
      return `### What's Changed\n${bullets.join('\n')}`;
    }
  } catch {
    // Keep original body if compare fetch fails or times out
  }

  return trimmed;
}

async function buildPatchNotes(
  releases: GitHubReleasePayload[],
  currentVersion: string
): Promise<ReleasePatchNote[]> {
  const published = releases.filter((r) => !r.draft && !r.prerelease && r.tag_name);
  if (published.length === 0) return [];

  const newer = published.filter((r) => {
    const ver = String(r.tag_name ?? '').replace(/^v/i, '');
    return compareSemver(ver, currentVersion) > 0;
  });

  const selected = (newer.length > 0 ? newer : [published[0]]).slice(0, 6);
  const results = await Promise.all(
    selected.map(async (rel) => {
      const idx = published.indexOf(rel);
      const prevRel = idx >= 0 ? published[idx + 1] : undefined;
      const tag = String(rel.tag_name ?? '');
      const version = tag.replace(/^v/i, '');
      const body = await enrichReleaseBodyFromCompare(
        String(rel.body ?? ''),
        tag,
        prevRel?.tag_name
      );
      return {
        version,
        title: String(rel.name || tag || `v${version}`),
        publishedAt: String(rel.published_at ?? ''),
        body,
        url: String(rel.html_url || GITHUB_RELEASES_PAGE),
      };
    })
  );

  return results;
}

export async function getCurrentAppVersion(): Promise<string> {
  if (typeof window !== 'undefined' && window.jengaUpdater) {
    try {
      return await window.jengaUpdater.getVersion();
    } catch {
      return APP_VERSION;
    }
  }
  return APP_VERSION;
}

export async function checkForAppUpdate(): Promise<AppUpdateInfo> {
  if (typeof window !== 'undefined' && window.jengaUpdater) {
    const info = await window.jengaUpdater.checkForUpdate();
    return {
      ...info,
      canSelfUpdate: true,
    };
  }

  // Fallback check when running in browser / Vite dev mode
  const currentVersion = APP_VERSION;
  try {
    let releases: GitHubReleasePayload[] = [];
    const listRes = await fetch(GITHUB_RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(4500),
    });
    if (listRes.ok) {
      const json = (await listRes.json()) as unknown;
      if (Array.isArray(json)) {
        releases = (json as GitHubReleasePayload[]).filter((r) => !r.draft && !r.prerelease);
      }
    }

    if (releases.length === 0) {
      const latestRes = await fetch(GITHUB_LATEST_API, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(4500),
      });
      if (!latestRes.ok) {
        return {
          updateAvailable: false,
          currentVersion,
          latestVersion: currentVersion,
          downloadUrl: null,
          releaseNotes: '',
          patchNotes: [],
          releasePageUrl: GITHUB_RELEASES_PAGE,
          canSelfUpdate: false,
        };
      }
      releases = [(await latestRes.json()) as GitHubReleasePayload];
    }

    const release = releases[0];
    const latestVersion = String(release.tag_name ?? currentVersion).replace(/^v/i, '');
    const isMacBrowser =
      typeof navigator !== 'undefined' &&
      /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');

    const asset = isMacBrowser
      ? release.assets?.find((a) => /\.dmg$/i.test(a.name ?? '') && /arm64/i.test(a.name ?? '')) ??
        release.assets?.find((a) => /\.dmg$/i.test(a.name ?? '')) ??
        release.assets?.find((a) => /mac.*\.zip$/i.test(a.name ?? '')) ??
        null
      : release.assets?.find((a) => /portable.*\.exe$/i.test(a.name ?? '')) ??
        release.assets?.find((a) => /\.exe$/i.test(a.name ?? '')) ??
        null;

    const patchNotes = await buildPatchNotes(releases, currentVersion);
    const primaryBody = patchNotes[0]?.body ?? String(release.body ?? '');

    return {
      updateAvailable:
        compareSemver(latestVersion, currentVersion) > 0 &&
        Boolean(asset?.browser_download_url),
      currentVersion,
      latestVersion,
      downloadUrl: asset?.browser_download_url ?? null,
      releaseNotes: primaryBody,
      patchNotes,
      releasePageUrl: release.html_url ?? GITHUB_RELEASES_PAGE,
      canSelfUpdate: false,
    };
  } catch {
    return {
      updateAvailable: false,
      currentVersion,
      latestVersion: currentVersion,
      downloadUrl: null,
      releaseNotes: '',
      patchNotes: [],
      releasePageUrl: GITHUB_RELEASES_PAGE,
      canSelfUpdate: false,
    };
  }
}

export interface SpecificVersionReleaseInfo {
  found: boolean;
  version: string;
  downloadUrl: string | null;
  releaseNotes: string;
  releasePageUrl: string;
  canSelfUpdate: boolean;
}

export async function findReleaseForVersion(
  targetVersion: string
): Promise<SpecificVersionReleaseInfo> {
  const cleanVer = targetVersion.trim().replace(/^v/i, '');
  if (!cleanVer) {
    return {
      found: false,
      version: '',
      downloadUrl: null,
      releaseNotes: '',
      releasePageUrl: GITHUB_RELEASES_PAGE,
      canSelfUpdate: false,
    };
  }

  if (typeof window !== 'undefined' && window.jengaUpdater?.findVersionRelease) {
    try {
      const info = await window.jengaUpdater.findVersionRelease(cleanVer);
      return {
        ...info,
        canSelfUpdate: true,
      };
    } catch {
      // Fall through to direct GitHub fetch
    }
  }

  const isMacBrowser =
    typeof navigator !== 'undefined' &&
    /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');

  for (const tag of [`v${cleanVer}`, cleanVer]) {
    try {
      const res = await fetch(
        `https://api.github.com/repos/averageomen/TimberTower/releases/tags/${encodeURIComponent(tag)}`,
        {
          headers: { Accept: 'application/vnd.github+json' },
          signal: AbortSignal.timeout(4500),
        }
      );
      if (!res.ok) continue;
      const release = (await res.json()) as GitHubReleasePayload;
      if (!release || release.draft) continue;
      const asset = isMacBrowser
        ? release.assets?.find((a) => /\.dmg$/i.test(a.name ?? '') && /arm64/i.test(a.name ?? '')) ??
          release.assets?.find((a) => /\.dmg$/i.test(a.name ?? '')) ??
          release.assets?.find((a) => /mac.*\.zip$/i.test(a.name ?? '')) ??
          null
        : release.assets?.find((a) => /portable.*\.exe$/i.test(a.name ?? '')) ??
          release.assets?.find((a) => /\.exe$/i.test(a.name ?? '')) ??
          null;
      return {
        found: Boolean(asset?.browser_download_url),
        version: cleanVer,
        downloadUrl: asset?.browser_download_url ?? null,
        releaseNotes: String(release.body ?? ''),
        releasePageUrl: String(release.html_url ?? GITHUB_RELEASES_PAGE),
        canSelfUpdate: Boolean(typeof window !== 'undefined' && window.jengaUpdater),
      };
    } catch {
      // Try next tag format
    }
  }

  return {
    found: false,
    version: cleanVer,
    downloadUrl: null,
    releaseNotes: '',
    releasePageUrl: GITHUB_RELEASES_PAGE,
    canSelfUpdate: false,
  };
}

export async function startAppSelfUpdate(
  downloadUrl?: string | null,
  fallbackReleaseUrl?: string
): Promise<void> {
  if (downloadUrl) {
    if (typeof window !== 'undefined' && window.jengaUpdater) {
      await window.jengaUpdater.startUpdate(downloadUrl);
      return;
    }
    window.open(downloadUrl, '_blank', 'noopener,noreferrer');
    return;
  }
  window.open(fallbackReleaseUrl || GITHUB_RELEASES_PAGE, '_blank', 'noopener,noreferrer');
}

export function subscribeUpdateEvents(
  onProgress: (percent: number) => void,
  onError: (message: string) => void
): () => void {
  if (typeof window === 'undefined' || !window.jengaUpdater) {
    return () => undefined;
  }
  const offProgress = window.jengaUpdater.onProgress(onProgress);
  const offError = window.jengaUpdater.onError(onError);
  return () => {
    offProgress();
    offError();
  };
}
