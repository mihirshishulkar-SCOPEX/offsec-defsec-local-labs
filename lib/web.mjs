export function readBody(req) {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (c) => {
      body += c;
      if (body.length > 2_000_000) req.destroy();
    });
    req.on("end", () => resolve(body));
    req.on("error", () => resolve(body));
  });
}

export async function readJson(req) {
  const raw = await readBody(req);
  try {
    const v = JSON.parse(raw || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function sendJson(res, status, data, extra) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(body),
    ...(extra || {}),
  });
  res.end(body);
}

export function sendText(res, status, text, contentType, extra) {
  const buf = Buffer.from(String(text == null ? "" : text));
  res.writeHead(status, {
    "content-type": contentType || "text/plain; charset=utf-8",
    "cache-control": "no-store",
    "content-length": buf.length,
    ...(extra || {}),
  });
  res.end(buf);
}

export function sendHtml(res, status, html, extra) {
  return sendText(res, status, html, "text/html; charset=utf-8", extra);
}

export function redirect(res, location, status, extra) {
  res.writeHead(status || 302, { location, "cache-control": "no-store", ...(extra || {}) });
  res.end();
}

export function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function clientIp(req) {
  const xf = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return xf || (req.socket && req.socket.remoteAddress) || "127.0.0.1";
}
