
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
    throw new Error("Firebase API key is missing.");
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
    throw new Error("Invalid or expired Firebase login.");
  }

  const result = await response.json();
  const user = result.users?.[0];

  if (
    !user ||
    user.localId !== ADMIN_UID ||
    user.email?.toLowerCase() !== ADMIN_EMAIL
  ) {
    throw new Error("Administrator permission required.");
  }

  return user;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const url = new URL(request.url);

    // Allow direct browser health checks without an Origin header.
    if (origin && !ALLOWED_ORIGINS.includes(origin)) {
      return json({
        success: false,
        message: "Website origin not allowed."
      }, 403);
    }

    // Handle browser preflight requests.
    if (request.method === "OPTIONS") {
      if (!origin) {
        return new Response(null, { status: 400 });
      }

      return new Response(null, {
        status: 204,
        headers: {
          ...makeHeaders(origin),
          "Access-Control-Max-Age": "86400"
        }
      });
    }

    // Public health check.
    if (url.pathname === "/" && request.method === "GET") {
      return json({
        success: true,
        service: "ZAVIMORA TV",
        status: "online",
        message: "ZAVI TV streaming API is running."
      }, 200, origin);
    }

    try {
      // Only the verified administrator can create upload links.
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

        // Create a Cloudflare Stream direct upload.
        const upload = await env.STREAM.createDirectUpload({
          maxDurationSeconds: 14400,
          expiry: new Date(
            Date.now() + 30 * 60 * 1000
          ).toISOString(),
          creator: ADMIN_UID,
          requireSignedURLs: true,
          allowedOrigins: ALLOWED_ORIGINS,
          meta: {
            title,
            category,
            platform: "ZAVIMORA TV"
          }
        });

        return json({
          success: true,
          message: "Upload link created successfully.",
          videoId: upload.id,
          uploadURL: upload.uploadURL,
          title,
          category,
          uploadExpiresInMinutes: 30,
          maximumDurationSeconds: 14400,
          maximumFileSize: "200 MB"
        }, 200, origin);
      }

      return json({
        success: false,
        message: "Endpoint not found."
      }, 404, origin);

    } catch (error) {
      return json({
        success: false,
        message: error.message || "An unexpected error occurred."
      }, error.statusCode || 500, origin);
    }
  }
};
