// Run behind HTTPS on a separate, private origin. Node 24+.
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { readFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
const { EDITOR_PASSWORD, VIEWER_PASSWORD, PORT = 8787 } = process.env;
const origin = process.env.BOQ_ORIGIN || "http://127.0.0.1:" + PORT;
if (
  ![EDITOR_PASSWORD, VIEWER_PASSWORD].every((s) => s?.length >= 16) ||
  EDITOR_PASSWORD === VIEWER_PASSWORD
)
  throw Error("Set two distinct secrets of at least 16 characters");
if (!origin.startsWith("https://") && origin !== "http://127.0.0.1:" + PORT)
  throw Error("HTTPS required");
const dir = resolve(process.env.BOQ_DATA || homedir() + "/.hvac-team");
mkdirSync(dir, { recursive: true, mode: 0o700 });
const sql = new DatabaseSync(dir + "/boq.sqlite");
sql.exec(
  "CREATE TABLE IF NOT EXISTS versions (revision INTEGER PRIMARY KEY, data TEXT NOT NULL)",
);
const sessions = new Map(),
  attempts = [];
const assets = [
  "/",
  "/app.js",
  "/style.css",
  "/export.js",
  "/calc.js",
  "/icon.svg",
  "/pipes.svg",
  "/manifest.webmanifest",
  "/vendor/400.woff2",
  "/vendor/600.woff2",
  "/vendor/lucide.min.js",
  "/vendor/exceljs.min.js",
];
const mime = {
  css: "text/css",
  js: "application/javascript",
  svg: "image/svg+xml",
  woff2: "font/woff2",
  webmanifest: "application/manifest+json",
};
const login =
  '<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>HVAC BOQ Team</title><form method="post" action="/login"><h1>HVAC BOQ Team</h1><label>รหัสผ่านทีม <input name="password" type="password" required></label><button>เข้าสู่ระบบ</button></form></html>';
const digest = (s) => createHash("sha256").update(s).digest();
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'",
  );
  const send = (code, body = "") => {
    res.writeHead(code);
    res.end(body);
  };
  try {
    const { method, url } = req;
    if (method !== "GET" && req.headers.origin !== origin) return send(403);
    const key = req.headers.cookie?.match(/(?:^|; *)boqsid=([a-f0-9]+)/)?.[1];
    const session = sessions.get(key);
    const now = Date.now();
    for (const [k, s] of sessions) if (s.until <= now) sessions.delete(k);
    async function body(limit) {
      let data = [],
        size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > limit) throw Error();
        data.push(chunk);
      }
      return Buffer.concat(data).toString();
    }
    if (url === "/login" && method === "POST") {
      while (attempts.length && attempts[0] < now - 60000) attempts.shift();
      if (attempts.length >= 15) return send(429, "Try later");
      const password =
        new URLSearchParams(await body(4096)).get("password") || "";
      const role = timingSafeEqual(digest(password), digest(EDITOR_PASSWORD))
        ? "editor"
        : timingSafeEqual(digest(password), digest(VIEWER_PASSWORD))
          ? "viewer"
          : null;
      if (!role) {
        attempts.push(now);
        return send(401, login);
      }
      const token = randomBytes(32).toString("hex");
      sessions.set(token, { role, until: now + 28800000 });
      res.setHeader(
        "Set-Cookie",
        "boqsid=" +
          token +
          "; HttpOnly; Path=/; SameSite=Strict; Max-Age=28800" +
          (origin.startsWith("https:") ? "; Secure" : ""),
      );
      res.setHeader("Location", "/");
      return send(303);
    }
    if (!session || session.until <= now)
      return send(401, url === "/" ? login : "");
    if (url === "/logout" && method === "POST") {
      sessions.delete(key);
      res.setHeader("Set-Cookie", "boqsid=; Max-Age=0; Path=/");
      return send(204);
    }
    if (url === "/api/team") {
      res.setHeader("Content-Type", "application/json");
      if (method === "PUT") {
        if (session.role !== "editor") return send(403);
        const { versions, book, revision } = JSON.parse(await body(4000000));
        if (
          !Array.isArray(versions) ||
          !book ||
          typeof book !== "object" ||
          !Number.isSafeInteger(revision) ||
          revision < 0 ||
          !versions.every(
            (v) =>
              Array.isArray(v?.p?.entries) &&
              v.p.prices &&
              typeof v.p.name === "string",
          )
        )
          return send(400);
        const result = sql
          .prepare(
            "INSERT INTO versions SELECT ?,? WHERE ?=(SELECT coalesce(max(revision),0) FROM versions)",
          )
          .run(revision + 1, JSON.stringify({ versions, book }), revision);
        if (!result.changes) return send(409);
        return send(200, JSON.stringify({ revision: revision + 1 }));
      }
      if (method !== "GET") return send(405);
      const row = sql
        .prepare("SELECT * FROM versions ORDER BY revision DESC LIMIT 1")
        .get();
      return send(
        200,
        row
          ? JSON.stringify({ ...JSON.parse(row.data), revision: row.revision })
          : '{"revision":0,"versions":[],"book":{}}',
      );
    }
    if (method !== "GET" || !assets.includes(url)) return send(404);
    if (url === "/")
      return send(
        200,
        readFileSync(new URL("index.html", import.meta.url), "utf8").replace(
          "<body>",
          '<body data-team="' + session.role + '">',
        ),
      );
    res.setHeader("Content-Type", mime[url.split(".").pop()]);
    send(200, readFileSync(new URL("." + url, import.meta.url)));
  } catch {
    return send(400);
  }
}).listen(Number(PORT), "127.0.0.1");
