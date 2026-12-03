
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import admin from "firebase-admin";
import crypto from "crypto";

const app = express();

app.use(helmet());
app.use(cors({
  origin: process.env.ALLOWED_ORIGIN || "http://localhost:3000"
}));

app.use(express.json({ limit: "100kb" }));

app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100
}));

// --------------------------------------
// FIREBASE ADMIN INITIALIZATION
// --------------------------------------

if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
  throw new Error("Missing FIREBASE_SERVICE_ACCOUNT environment variable.");
}

const serviceAccount = JSON.parse(
  process.env.FIREBASE_SERVICE_ACCOUNT
);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();
const auth = admin.auth();

// --------------------------------------
// SUBSCRIPTION PACKAGES
// --------------------------------------

const PACKAGES = {
  daily: {
    name: "Daily",
    price: 1000,
    allowanceBytes: 5 * 1024 * 1024 * 1024,
    durationHours: 24
  },

  weekly: {
    name: "Weekly",
    price: 5000,
    allowanceBytes: 35 * 1024 * 1024 * 1024,
    durationHours: 168
  }
};

// --------------------------------------
// AUTHENTICATE FIREBASE CUSTOMERS
// --------------------------------------

async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || "";

    if (!header.startsWith("Bearer ")) {
      return res.status(401).json({
        message: "Login required."
      });
    }

    const token = header.substring(7);

    req.user = await auth.verifyIdToken(token);

    next();
  } catch (error) {
    return res.status(401).json({
      message: "Invalid or expired login session."
    });
  }
}

// --------------------------------------
// HEALTH CHECK
// --------------------------------------

app.get("/", (req, res) => {
  res.json({
    service: "ZAVI TV API",
    status: "running"
  });
});

// --------------------------------------
// CUSTOMER ACCOUNT
// --------------------------------------

app.get("/api/account", authenticate, async (req, res) => {
  try {
    const ref = db.collection("users").doc(req.user.uid);
    const snapshot = await ref.get();

    if (!snapshot.exists) {
      return res.status(404).json({
        message: "Customer account not found."
      });
    }

    const data = snapshot.data();
    const sub = data.subscription || null;

    let result = {
      email: req.user.email,
      subscription: null
    };

    if (sub) {
      const expired =
        !sub.active ||
        !sub.expiresAt ||
        sub.expiresAt.toMillis() <= Date.now();

      result.subscription = {
        package: sub.package,
        active: !expired,
        remainingBytes: Math.max(
          0,
          (sub.allowanceBytes || 0) - (sub.usedBytes || 0)
        ),
        expiresAt: sub.expiresAt
          ? sub.expiresAt.toDate().toISOString()
          : null
      };
    }

    res.json(result);
  } catch (error) {
    console.error("Account error:", error);
    res.status(500).json({
      message: "Unable to load account."
    });
  }
});

// --------------------------------------
// REQUEST MTN PAYMENT
// --------------------------------------

app.post(
  "/api/payments/request",
  authenticate,
  async (req, res) => {
    try {
      const { packageId, phoneNumber } = req.body;

      const selectedPackage = PACKAGES[packageId];

      if (!selectedPackage) {
        return res.status(400).json({
          message: "Invalid subscription package."
        });
      }

      if (
        typeof phoneNumber !== "string" ||
        !/^(\+256|0)7[0-9]{8}$/.test(phoneNumber)
      ) {
        return res.status(400).json({
          message: "Enter a valid Ugandan mobile number."
        });
      }

      // Payment integration is deliberately disabled
      // until MTN provides approved production credentials.

      return res.status(503).json({
        status: "payment_not_configured",
        message:
          "MTN payment integration is not yet activated. No money has been collected.",
        package: packageId,
        amountUGX: selectedPackage.price
      });

    } catch (error) {
      console.error("Payment request error:", error);

      res.status(500).json({
        message: "Unable to process payment request."
      });
    }
  }
);

// --------------------------------------
// MTN PAYMENT CALLBACK
// --------------------------------------

// Do not activate a subscription using an
// unverified payment notification.
//
// This endpoint must be completed using MTN's
// approved callback authentication and transaction
// status verification instructions.

app.post("/api/payments/mtn/callback", async (req, res) => {
  return res.status(503).json({
    message: "MTN payment verification is not configured."
  });
});

// --------------------------------------
// ACTIVATE SUBSCRIPTION AFTER VERIFIED PAYMENT
// --------------------------------------

// This function is called internally only after
// the server has independently verified a successful
// payment with the payment provider.

async function activateSubscription(uid, packageId, transactionId) {
  const selectedPackage = PACKAGES[packageId];

  if (!selectedPackage) {
    throw new Error("Invalid package.");
  }

  const paymentRef = db.collection("payments").doc(transactionId);
  const userRef = db.collection("users").doc(uid);

  await db.runTransaction(async transaction => {
    const payment = await transaction.get(paymentRef);

    if (payment.exists) {
      throw new Error("Payment has already been processed.");
    }

    const now = admin.firestore.Timestamp.now();

    const expiresAt = admin.firestore.Timestamp.fromMillis(
      now.toMillis() +
      selectedPackage.durationHours * 60 * 60 * 1000
    );

    transaction.create(paymentRef, {
      uid,
      packageId,
      amountUGX: selectedPackage.price,
      provider: "MTN",
      transactionId,
      status: "verified",
      createdAt: now
    });

    transaction.set(userRef, {
      subscription: {
        package: packageId,
        active: true,
        allowanceBytes: selectedPackage.allowanceBytes,
        usedBytes: 0,
        startedAt: now,
        expiresAt,
        transactionId
      }
    }, { merge: true });
  });
}

// --------------------------------------
// STREAM ACCESS CHECK
// --------------------------------------

// This checks whether a customer is entitled
// to stream. It does not measure delivered bytes.
// Actual measurement must come from the streaming
// server or trusted CDN.

app.get("/api/stream/access", authenticate, async (req, res) => {
  try {
    const snapshot = await db
      .collection("users")
      .doc(req.user.uid)
      .get();

    const sub = snapshot.data()?.subscription;

    if (!sub || !sub.active || !sub.expiresAt) {
      return res.status(403).json({
        allowed: false,
        message: "No active subscription."
      });
    }

    const remaining =
      (sub.allowanceBytes || 0) - (sub.usedBytes || 0);

    if (
      sub.expiresAt.toMillis() <= Date.now() ||
      remaining <= 0
    ) {
      return res.status(403).json({
        allowed: false,
        message: "Your package has expired or your data is finished."
      });
    }

    res.json({
      allowed: true,
      remainingBytes: remaining,
      expiresAt: sub.expiresAt.toDate().toISOString()
    });

  } catch (error) {
    console.error("Stream access error:", error);

    res.status(500).json({
      message: "Unable to check streaming access."
    });
  }
});

// --------------------------------------
// START SERVER
// --------------------------------------

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`ZAVI TV API running on port ${PORT}`);
});
