
const ADMIN_UID = "XJHnbbKm7hXgVEPOY4xBcH1viuO2";
const ADMIN_EMAIL = "brianomara83@gmail.com";

const ALLOWED_ORIGINS = [
  "https://zavitv.github.io"
];

function json(data, status = 200, origin = "") {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    }
  });
}

async function verifyAdmin(request, env) {
  const authorization = request.headers.get("Authorization");

  if (!authorization || !authorization.startsWith("Bearer ")) {
    throw new Error("Please sign in first.");
  }

  if (!env.FIREBASE_API_KEY) {
    throw new Error("Firebase configuration is missing.");
  }

  const idToken = authorization.substring(7);

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${env.FIREBASE_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken })
    }
  );

  if (!response.ok) {
    throw new Error("Your login has expired. Please sign in again.");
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

    if (!ALLOWED_ORIGINS.includes(origin)) {
      return new Response("Website origin not allowed.", {
        status: 403
      });
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Access-Control-Max-Age": "86400"
        }
      });
    }

    const url = new URL(request.url);

    try {
      if (url.pathname === "/" && request.method === "GET") {
        return json({
          success: true,
          service: "ZAVIMORA TV Streaming API",
          status: "online"
        }, 200, origin);
      }

      if (
        url.pathname === "/admin/create-upload" &&
        request.method === "POST"
      ) {
        await verifyAdmin(request, env);

        if (!env.STREAM) {
          return json({
            success: false,
            message: "Cloudflare Stream binding is not configured."
          }, 500, origin);
        }

        const body = await request.json();

        const title = String(body.title || "").trim();

        if (!title || title.length > 150) {
          return json({
            success: false,
            message: "Enter a valid video title."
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

        const upload = await env.STREAM.createDirectUpload({
          maxDurationSeconds: 14400,
          expiry: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          creator: ADMIN_UID,
          requireSignedURLs: true,
          meta: {
            title,
            category,
            platform: "ZAVIMORA TV"
          }
        });

        return json({
          success: true,
          message: "Upload link created.",
          videoId: upload.id,
          uploadURL: upload.uploadURL,
          title,
          category,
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
      }, 400, origin);
    }
  }
};
