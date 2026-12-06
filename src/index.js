
const ADMIN_UID = "XJHnbbKm7hXgVEPOY4xBcH1viuO2";
const ADMIN_EMAIL = "brianomara83@gmail.com";

const ALLOWED_ORIGINS = [
  "https://zavitv.github.io"
];

function makeHeaders(origin = "") {
  const headers = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin"
  };

  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] =
      "Content-Type, Authorization";
  }

  return headers;
}

function json(data, status = 200, origin = "") {
  return new Response(JSON.stringify(data), {
    status,
    headers: makeHeaders(origin)
  });
}

async function verifyAdmin(request, env) {
  const authorization = request.headers.get("Authorization");

  if (!authorization || !authorization.startsWith("Bearer ")) {
    throw new Error("Please sign in first.");
  }

  if (!env.FIREBASE_API_KEY) {
    throw new Error("FIREBASE_API_KEY secret is missing.");
  }

  const idToken = authorization.slice(7);

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${env.FIREBASE_API_KEY}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ idToken })
    }
  );

  if (!response.ok) {
    throw new Error("Firebase login is invalid or expired.");
  }

  const result = await response.json();
  const user = result.users?.[0];

  if (
    !user ||
    user.localId !== ADMIN_UID ||
    user.email?.toLowerCase() !== ADMIN_EMAIL ||
    user.emailVerified !== true
  ) {
    throw new Error("Verified administrator account required.");
  }

  return user;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const url = new URL(request.url);

    // 1. PUBLIC HEALTH CHECK
    // Direct browser visits are allowed here.
    if (url.pathname === "/" && request.method === "GET") {
      return json({
        success: true,
        service: "ZAVIMORA TV",
        status: "online",
        message: "ZAVI TV streaming API is running."
      }, 200, ALLOWED_ORIGINS.includes(origin) ? origin : "");
    }

    // 2. PROTECT ALL OTHER ENDPOINTS
    if (!origin || !ALLOWED_ORIGINS.includes(origin)) {
      return json({
        success: false,
        message: "Website origin not allowed.",
        receivedOrigin: origin || "No origin supplied"
      }, 403);
    }

    // 3. BROWSER PREFLIGHT
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...makeHeaders(origin),
          "Access-Control-Max-Age": "86400"
        }
      });
    }

    try {
      // 4. ADMIN VIDEO UPLOAD LINK
      if (
        url.pathname === "/admin/create-upload" &&
        request.method === "POST"
      ) {
        await verifyAdmin(request, env);

        if (!env.STREAM) {
          return json({
            success: false,
            message: "STREAM binding is missing. Check Wrangler configuration."
          }, 500, origin);
        }

        let body;

        try {
          body = await request.json();
        } catch {
          return json({
            success: false,
            message: "Invalid JSON request."
          }, 400, origin);
        }

        const title = String(body.title || "").trim();

        if (!title || title.length > 150) {
          return json({
            success: false,
            message: "Enter a title between 1 and 150 characters."
          }, 400, origin);
        }

        const category = String(body.category || "movie")
          .trim()
          .toLowerCase();

        if (!["movie", "series"].includes(category)) {
          return json({
            success: false,
            message: "Category must be movie or series."
          }, 400, origin);
        }

        // 5. CREATE CLOUDFLARE STREAM UPLOAD
        const upload = await env.STREAM.createDirectUpload({
          maxDurationSeconds: 14400,
          expiry: new Date(
            Date.now() + 30 * 60 * 1000
          ).toISOString(),
          creator: ADMIN_UID,
          requireSignedURLs: true,
          meta: {
            title: title,
            category: category,
            platform: "ZAVIMORA TV"
          }
        });

        return json({
          success: true,
          message: "Upload link created successfully.",
          videoId: upload.id,
          uploadURL: upload.uploadURL,
          title: title,
          category: category,
          uploadExpiresInMinutes: 30,
          maximumDurationSeconds: 14400,
          maximumFileSize: "200 MB"
        }, 200, origin);
      }

      // 6. UNKNOWN ENDPOINT
      return json({
        success: false,
        message: "Endpoint not found."
      }, 404, origin);

    } catch (error) {
      return json({
        success: false,
        message: error.message || "Unexpected server error."
      }, 500, origin);
    }
  }
};
