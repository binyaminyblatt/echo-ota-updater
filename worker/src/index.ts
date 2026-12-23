interface Env {
  GITHUB_REPO: string;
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      const url = new URL(request.url);
      const path = url.pathname;
      const base = `https://github.com/${env.GITHUB_REPO}/releases/latest/download`;

      if (path === "/health") {
        return Response.json({ ok: true, repo: env.GITHUB_REPO });
      }

      // Download proxy: GET /download/:filename
      if (path.startsWith("/download/")) {
        const filename = decodeURIComponent(path.slice("/download/".length));
        const headers = new Headers();
        const range = request.headers.get("Range");
        if (range) headers.set("Range", range);
        headers.set("User-Agent", "echo-ota-worker/1.0");

        const upstream = await fetch(`${base}/${encodeURIComponent(filename)}`, {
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

        const metaRes = await fetch(`${base}/ota.json`, {
          headers: { "User-Agent": "echo-ota-worker/1.0" },
          redirect: "follow",
        });
        if (metaRes.status === 404) {
          return Response.json({ response: [] });
        }
        if (!metaRes.ok) {
          throw new Error(`GitHub release error: ${metaRes.status} ${await metaRes.text()}`);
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
    } catch (err) {
      console.error(JSON.stringify({ level: "error", message: String(err) }));
      return Response.json({ error: String(err), response: [] }, { status: 502 });
    }
  },
};
