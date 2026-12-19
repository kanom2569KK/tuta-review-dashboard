const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = 5179;
const ROOT = __dirname;
const CONFIG_FILE = path.join(ROOT, ".gbp-config.json");
const TOKEN_FILE = path.join(ROOT, ".gbp-tokens.json");
const REDIRECT_URI = `http://localhost:${PORT}/api/gbp/callback`;
const GBP_SCOPE = "https://www.googleapis.com/auth/business.manage";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
};

function readJson(file, fallback = {}) {
  try {
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
}

function sendJson(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1e6) req.destroy();
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

async function getValidAccessToken() {
  const cfg = readJson(CONFIG_FILE, {});
  const tokens = readJson(TOKEN_FILE, {});
  if (!tokens.access_token && !tokens.refresh_token) {
    throw new Error("ยังไม่ได้เชื่อมต่อบัญชี Google Business Profile");
  }

  const now = Date.now();
  if (tokens.access_token && tokens.expires_at && now < tokens.expires_at - 60000) {
    return tokens.access_token;
  }

  if (!tokens.refresh_token) {
    throw new Error("Token หมดอายุ กรุณากดเชื่อมต่อบัญชี Google ใหม่อีกครั้ง");
  }

  const params = new URLSearchParams({
    client_id: cfg.clientId || "",
    client_secret: cfg.clientSecret || "",
    refresh_token: tokens.refresh_token,
    grant_type: "refresh_token",
  });

  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });
  const data = await resp.json();
  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || "ไม่สามารถรีเฟรช Google Token ได้");
  }

  tokens.access_token = data.access_token;
  tokens.expires_at = Date.now() + (data.expires_in || 3600) * 1000;
  writeJson(TOKEN_FILE, tokens);
  return tokens.access_token;
}

function mapStarRating(starStr) {
  const map = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
  return map[starStr] || 5;
}

function formatThaiTime(iso) {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleString("th-TH", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;

  // 1. Connection status
  if (pathname === "/api/gbp/status" && req.method === "GET") {
    const cfg = readJson(CONFIG_FILE, {});
    const tokens = readJson(TOKEN_FILE, {});
    return sendJson(res, 200, {
      configured: Boolean(cfg.clientId && cfg.clientSecret),
      connected: Boolean(tokens.access_token || tokens.refresh_token),
      clientId: cfg.clientId || "",
      hasClientSecret: Boolean(cfg.clientSecret),
      accountName: cfg.accountName || "",
      locationName: cfg.locationName || "",
      locationTitle: cfg.locationTitle || "",
      redirectUri: REDIRECT_URI,
    });
  }

  // 2. Save OAuth Client Config (kept locally in .gbp-config.json)
  if (pathname === "/api/gbp/config" && req.method === "POST") {
    const body = await readBody(req);
    const cfg = readJson(CONFIG_FILE, {});
    if (body.clientId !== undefined) cfg.clientId = String(body.clientId).trim();
    if (body.clientSecret !== undefined && String(body.clientSecret).trim() !== "") {
      cfg.clientSecret = String(body.clientSecret).trim();
    }
    if (body.accountName !== undefined) cfg.accountName = String(body.accountName).trim();
    if (body.locationName !== undefined) cfg.locationName = String(body.locationName).trim();
    if (body.locationTitle !== undefined) cfg.locationTitle = String(body.locationTitle).trim();
    writeJson(CONFIG_FILE, cfg);
    return sendJson(res, 200, { ok: true, redirectUri: REDIRECT_URI });
  }

  // 3. Disconnect Google account
  if (pathname === "/api/gbp/disconnect" && req.method === "POST") {
    if (fs.existsSync(TOKEN_FILE)) fs.unlinkSync(TOKEN_FILE);
    return sendJson(res, 200, { ok: true });
  }

  // 4. Generate OAuth Login URL
  if (pathname === "/api/gbp/auth-url" && req.method === "GET") {
    const cfg = readJson(CONFIG_FILE, {});
    if (!cfg.clientId || !cfg.clientSecret) {
      return sendJson(res, 400, {
        error: "กรุณากรอก Google OAuth Client ID และ Client Secret ในเมนูตั้งค่าก่อน",
      });
    }
    const params = new URLSearchParams({
      client_id: cfg.clientId,
      redirect_uri: REDIRECT_URI,
      response_type: "code",
      scope: GBP_SCOPE,
      access_type: "offline",
      prompt: "consent",
    });
    return sendJson(res, 200, {
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    });
  }

  // 5. OAuth Callback
  if (pathname === "/api/gbp/callback" && req.method === "GET") {
    const code = urlObj.searchParams.get("code");
    const err = urlObj.searchParams.get("error");
    if (err || !code) {
      res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<h3>เชื่อมต่อ Google ไม่สำเร็จ: ${err || "ไม่มี authorization code"}</h3><a href="/">กลับหน้าแดชบอร์ด</a>`);
      return;
    }

    const cfg = readJson(CONFIG_FILE, {});
    const params = new URLSearchParams({
      code,
      client_id: cfg.clientId || "",
      client_secret: cfg.clientSecret || "",
      redirect_uri: REDIRECT_URI,
      grant_type: "authorization_code",
    });

    const resp = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    });
    const data = await resp.json();
    if (!resp.ok || !data.access_token) {
      res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
      res.end(`<h3>ขอ Token ไม่สำเร็จ: ${data.error_description || data.error}</h3><a href="/">กลับหน้าแดชบอร์ด</a>`);
      return;
    }

    const existing = readJson(TOKEN_FILE, {});
    writeJson(TOKEN_FILE, {
      access_token: data.access_token,
      refresh_token: data.refresh_token || existing.refresh_token || "",
      expires_at: Date.now() + (data.expires_in || 3600) * 1000,
    });

    res.writeHead(302, { Location: "/?gbp=connected" });
    res.end();
    return;
  }

  // 6. List Accounts & Locations
  if (pathname === "/api/gbp/locations" && req.method === "GET") {
    const token = await getValidAccessToken();
    const accResp = await fetch("https://mybusinessaccountmanagement.googleapis.com/v1/accounts", {
      headers: { Authorization: `Bearer ${token}` },
    });
    const accData = await accResp.json();
    if (!accResp.ok) {
      return sendJson(res, accResp.status, {
        error: accData.error?.message || "ไม่สามารถดึงบัญชี Google Business ได้ (ตรวจสอบการอนุมัติ GBP API)",
      });
    }

    const locations = [];
    for (const acc of accData.accounts || []) {
      const locResp = await fetch(
        `https://mybusinessbusinessinformation.googleapis.com/v1/${acc.name}/locations?readMask=name,title,storefrontAddress`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const locData = await locResp.json();
      if (locResp.ok && Array.isArray(locData.locations)) {
        for (const loc of locData.locations) {
          locations.push({
            accountName: acc.name,
            accountDisplayName: acc.accountName || acc.name,
            locationName: loc.name, // e.g. locations/12345
            title: loc.title || loc.name,
          });
        }
      }
    }

    // Auto-select first location if none selected yet
    const cfg = readJson(CONFIG_FILE, {});
    if (!cfg.locationName && locations.length > 0) {
      cfg.accountName = locations[0].accountName;
      cfg.locationName = locations[0].locationName;
      cfg.locationTitle = locations[0].title;
      writeJson(CONFIG_FILE, cfg);
    }

    return sendJson(res, 200, { locations, selected: cfg.locationName || "" });
  }

  // 7. Fetch Real Reviews from Google Business Profile
  if (pathname === "/api/gbp/reviews" && req.method === "GET") {
    const token = await getValidAccessToken();
    const cfg = readJson(CONFIG_FILE, {});
    if (!cfg.accountName || !cfg.locationName) {
      return sendJson(res, 400, {
        error: "กรุณากด 'ค้นหาร้านค้า/สาขา' และเลือกร้าน ตลาดอุดมสุขกบินทร์บุรี ในตั้งค่าก่อน",
      });
    }

    // v4 reviews endpoint uses accounts/{accountId}/locations/{locationId}/reviews
    const locId = cfg.locationName.replace(/^locations\//, "");
    const reviewsUrl = `https://mybusiness.googleapis.com/v4/${cfg.accountName}/locations/${locId}/reviews?pageSize=50`;
    const revResp = await fetch(reviewsUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const revData = await revResp.json();
    if (!revResp.ok) {
      return sendJson(res, revResp.status, {
        error: revData.error?.message || "ไม่สามารถดึงรีวิวจาก Google ได้",
      });
    }

    const mapped = (revData.reviews || []).map((r) => {
      const hasReply = Boolean(r.reviewReply && r.reviewReply.comment);
      return {
        id: r.reviewId || r.name,
        gbpReviewName: r.name, // accounts/{acc}/locations/{loc}/reviews/{revId}
        isLiveGoogle: true,
        author: r.reviewer?.displayName || "ลูกค้า Google",
        rating: mapStarRating(r.starRating),
        photos: 0,
        timeLabel: formatThaiTime(r.updateTime || r.createTime),
        text: r.comment || "",
        status: hasReply ? "replied" : "unanswered",
        replyMode: hasReply ? "google" : null,
        agentDraft: "",
        finalReply: hasReply ? r.reviewReply.comment : "",
        repliedAt: hasReply ? formatThaiTime(r.reviewReply.updateTime) : "",
      };
    });

    return sendJson(res, 200, {
      reviews: mapped,
      averageRating: revData.averageRating || null,
      totalReviewCount: revData.totalReviewCount || mapped.length,
      locationTitle: cfg.locationTitle || "",
    });
  }

  // 8. Post Real Reply to Google Business Profile (ONLY called after user clicks Approve)
  if (pathname === "/api/gbp/reply" && req.method === "POST") {
    const token = await getValidAccessToken();
    const body = await readBody(req);
    const { gbpReviewName, comment } = body;

    if (!gbpReviewName || !comment || !String(comment).trim()) {
      return sendJson(res, 400, { error: "ข้อมูล gbpReviewName หรือข้อความคำตอบไม่ครบถ้วน" });
    }

    const replyUrl = `https://mybusiness.googleapis.com/v4/${gbpReviewName}/reply`;
    const resp = await fetch(replyUrl, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ comment: String(comment).trim() }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      return sendJson(res, resp.status, {
        error: data.error?.message || "ส่งคำตอบขึ้น Google ไม่สำเร็จ",
      });
    }

    return sendJson(res, 200, { ok: true, reply: data });
  }

  return sendJson(res, 404, { error: "API route not found" });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || "/", `http://localhost:${PORT}`);

  if (urlObj.pathname.startsWith("/api/")) {
    try {
      await handleApi(req, res, urlObj);
    } catch (err) {
      sendJson(res, 500, { error: err.message || "Internal Server Error" });
    }
    return;
  }

  const cleanPath = urlObj.pathname === "/" ? "index.html" : urlObj.pathname.replace(/^\/+/, "");
  const filePath = path.join(ROOT, cleanPath);

  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
    res.end(data);
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`TUTAตอบรีวิว (Live GBP API Bridge) running at http://localhost:${PORT}`);
});
