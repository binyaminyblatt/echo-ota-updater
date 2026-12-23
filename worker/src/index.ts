interface Env {
  GITHUB_REPO: string;
}

interface GitHubAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface GitHubRelease {
  tag_name: string;
  name: string;
  assets: GitHubAsset[];
}

interface OtaMetadata {
  datetime: number;
  filename: string;
  id: string;
  romtype: string;
  size: number;
  version: string;
  magisk?: string;
}

async function fetchLatestRelease(repo: string): Promise<GitHubRelease | null> {
  const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: {
      "User-Agent": "echo-ota-worker/1.0",
      Accept: "application/vnd.github+json",
    },
    cf: { cacheTtl: 60, cacheEverything: true },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`GitHub API error: ${res.status} ${await res.text()}`);
  }
  return (await res.json()) as GitHubRelease;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/health") {
      return Response.json({ ok: true, repo: env.GITHUB_REPO });
    }

    // Download proxy: GET /download/:filename
    if (path.startsWith("/download/")) {
      const filename = decodeURIComponent(path.slice("/download/".length));
      const release = await fetchLatestRelease(env.GITHUB_REPO);
      if (!release) {
        return new Response("No releases published yet", { status: 404 });
      }
      const asset = release.assets.find((a) => a.name === filename);
      if (!asset) {
        return new Response("Asset not found", { status: 404 });
      }
      const headers = new Headers();
      const range = request.headers.get("Range");
      if (range) headers.set("Range", range);
      headers.set("User-Agent", "echo-ota-worker/1.0");

      const upstream = await fetch(asset.browser_download_url, {
        headers,
        redirect: "follow",
      });

      const respHeaders = new Headers(upstream.headers);
      respHeaders.set("Cache-Control", "public, max-age=3600");
      return new Response(upstream.body, {
        status: upstream.status,
        headers: respHeaders,
      });
    }

    // LineageOS Updater endpoint: /api/v1/:device/:type/:incr (or /api/v1/:device)
    if (path.startsWith("/api/v1/")) {
      const parts = path.slice("/api/v1/".length).split("/").filter(Boolean);
      const device = parts[0] || "cronos";
      if (device !== "cronos") {
        return Response.json({ response: [] });
      }

      const release = await fetchLatestRelease(env.GITHUB_REPO);
      if (!release) {
        return Response.json({ response: [] });
      }

      const otaJsonAsset = release.assets.find((a) => a.name === "ota.json");
      if (!otaJsonAsset) {
        return Response.json({ response: [] });
      }

      const metaRes = await fetch(otaJsonAsset.browser_download_url, {
        headers: { "User-Agent": "echo-ota-worker/1.0" },
        cf: { cacheTtl: 60, cacheEverything: true },
      });
      if (!metaRes.ok) {
        return new Response("Failed to load ota.json", { status: 502 });
      }
      const meta = (await metaRes.json()) as OtaMetadata;

      return Response.json({
        response: [
          {
            datetime: meta.datetime,
            filename: meta.filename,
            id: meta.id,
            romtype: meta.romtype,
            size: meta.size,
            url: `${url.origin}/download/${encodeURIComponent(meta.filename)}`,
            version: meta.version,
          },
        ],
      });
    }

    return new Response("Echo OTA Updater API", { status: 200 });
  },
};
