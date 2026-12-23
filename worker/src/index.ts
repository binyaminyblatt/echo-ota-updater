interface Env {
  GITHUB_REPO: string;
  OTA_KV: KVNamespace;
}

interface OtaMetadata {
  datetime: number;
  filename: string;
  id: string;
  romtype: string;
  size: number;
  version: string;
  url?: string;
  magisk?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/health") {
      return Response.json({ ok: true, repo: env.GITHUB_REPO });
    }

    // Download redirect: GET /download/:filename
    if (path.startsWith("/download/")) {
      const filename = decodeURIComponent(path.slice("/download/".length));
      const target = `https://github.com/${env.GITHUB_REPO}/releases/latest/download/${encodeURIComponent(filename)}`;
      return Response.redirect(target, 302);
    }

    // LineageOS Updater endpoint: /api/v1/:device/:type/:incr (or /api/v1/:device)
    if (path.startsWith("/api/v1/")) {
      const parts = path.slice("/api/v1/".length).split("/").filter(Boolean);
      const device = parts[0] || "cronos";
      if (device !== "cronos") {
        return Response.json({ response: [] });
      }

      const raw = await env.OTA_KV.get("cronos:latest");
      if (!raw) {
        return Response.json({ response: [] });
      }
      const meta = JSON.parse(raw) as OtaMetadata;

      return Response.json({
        response: [
          {
            datetime: meta.datetime,
            filename: meta.filename,
            id: meta.id,
            romtype: meta.romtype,
            size: meta.size,
            url: meta.url || `${url.origin}/download/${encodeURIComponent(meta.filename)}`,
            version: meta.version,
          },
        ],
      });
    }

    return new Response("Echo OTA Updater API", { status: 200 });
  },
};
