import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js";
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, sendPasswordResetEmail, signOut,
  updateProfile
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import {
  getFirestore, doc, setDoc, getDoc, collection, addDoc, query,
  where, orderBy, limit, getDocs, onSnapshot, serverTimestamp, runTransaction, Timestamp
} from "https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const $ = (id) => document.getElementById(id);
const configReady = firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("PASTE_")
  && firebaseConfig.projectId && !firebaseConfig.projectId.startsWith("YOUR_");
let auth = null, db = null, currentUser = null, profile = null, authMode = "signin";
let adminTab = "movie", playerHls = null, userUnsubscribe = null;
let catalogue = { movies: [], series: [], radio: [], live: [] };

function showBrandLoader() {
  const loader = $("brand-loader");
  if (!loader) return Promise.resolve();
  const progress = $("loader-progress");
  const status = $("loader-status");
  loader.classList.remove("is-hidden", "run-progress");
  loader.classList.add("is-reloading");
  if (progress) { progress.style.animation = "none"; progress.style.width = "0"; }
  if (progress) void progress.offsetWidth;
  if (progress) { progress.style.animation = ""; progress.style.width = ""; }
  loader.classList.remove("is-reloading");
  loader.classList.add("run-progress");
  if (status) status.textContent = "Preparing your entertainment…";
  return new Promise(resolve => setTimeout(() => {
    loader.classList.add("is-hidden");
    loader.classList.remove("run-progress");
    if (status) status.textContent = "Ready";
    resolve();
  }, 4500));
}

showBrandLoader();

if (configReady) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  onAuthStateChanged(auth, handleAuthState);
} else {
  showNotice("Add your Firebase project settings to firebase-config.js to enable accounts and the live catalogue.");
}

$("year").textContent = new Date().getFullYear();

function showNotice(message) {
  const n = $("notice");
  n.textContent = message;
  n.classList.remove("hidden");
  clearTimeout(showNotice.timer);
  showNotice.timer = setTimeout(() => n.classList.add("hidden"), 4500);
}

function setMessage(id, message, success = false) {
  const el = $(id);
  el.textContent = message;
  el.classList.toggle("success", success);
}

function friendlyError(error) {
  const code = error?.code || "";
  const messages = {
    "auth/email-already-in-use": "That email is already registered. Please sign in.",
    "auth/invalid-email": "Please enter a valid email address.",
    "auth/weak-password": "Use a password with at least 8 characters.",
    "auth/invalid-credential": "Email or password is incorrect.",
    "auth/user-not-found": "No account was found with that email.",
    "auth/too-many-requests": "Too many attempts. Please wait and try again.",
    "auth/network-request-failed": "Network connection failed. Check your internet."
  };
  return messages[code] || error?.message || "Something went wrong. Please try again.";
}

function goTo(page) {
  document.querySelectorAll(".page-section").forEach(el => el.classList.add("hidden"));
  const pageEl = $(`${page}-page`);
  if (pageEl) pageEl.classList.remove("hidden");
  document.querySelectorAll(".nav-link").forEach(el => el.classList.toggle("active", el.dataset.page === page));
  $("hero").classList.toggle("hidden", page !== "home");
  $("plans").classList.toggle("hidden", page !== "home");
  $("mobile-menu").classList.add("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (page === "account") renderAccount();
  if (page === "admin") checkAdminPage();
}

document.querySelectorAll("[data-page]").forEach(button =>
  button.addEventListener("click", () => goTo(button.dataset.page))
);

$("search-toggle").addEventListener("click", () => {
  $("search-bar").classList.toggle("hidden");
  if (!$("search-bar").classList.contains("hidden")) $("search-input").focus();
});

$("menu-toggle").addEventListener("click", () =>
  $("mobile-menu").classList.toggle("hidden")
);

$("search-input").addEventListener("input", () =>
  renderSearch($("search-input").value.trim().toLowerCase())
);

function openAuth(mode = "signin") {
  authMode = mode;
  updateAuthMode();
  $("auth-modal").classList.remove("hidden");
  $("auth-message").textContent = "";
}

function closeAuth() {
  $("auth-modal").classList.add("hidden");
}

$("account-button").addEventListener("click", () =>
  currentUser ? goTo("account") : openAuth()
);

const ADMIN_EMAIL = "brianomara83@gmail.com";
const ADMIN_UID = "XJHnbbKm7hXgVEPOY4xBcH1viuO2";

const isDesignatedAdmin = user =>
  Boolean(user && user.uid === ADMIN_UID &&
    (user.email || "").toLowerCase() === ADMIN_EMAIL);

$("admin-login-button")?.addEventListener("click", () => {
  $("admin-login-modal").classList.remove("hidden");
  $("admin-login-message").textContent = "";
  $("admin-login-email").value = ADMIN_EMAIL;
});

$("admin-login-close")?.addEventListener("click", () =>
  $("admin-login-modal").classList.add("hidden")
);

$("admin-login-modal")?.addEventListener("click", e => {
  if (e.target === $("admin-login-modal")) {
    $("admin-login-modal").classList.add("hidden");
  }
});

$("admin-login-form")?.addEventListener("submit", async e => {
  e.preventDefault();

  if (!auth) return setMessage("admin-login-message", "Firebase is not configured.");

  const email = $("admin-login-email").value.trim().toLowerCase();
  const password = $("admin-login-password").value;
  const submit = $("admin-login-submit");

  if (email !== ADMIN_EMAIL) {
    return setMessage("admin-login-message", "This email is not the designated ZAVI TV administrator account.");
  }

  submit.disabled = true;

  try {
    const credential = await signInWithEmailAndPassword(auth, email, password);

    if (!isDesignatedAdmin(credential.user)) {
      await signOut(auth);
      setMessage("admin-login-message", "This Firebase account is not the designated ZAVI TV administrator.");
      return;
    }

    $("admin-login-password").value = "";
    await showBrandLoader();
    $("admin-login-modal").classList.add("hidden");
    goTo("admin");
    showNotice("Administrator access confirmed.");
  } catch (err) {
    setMessage("admin-login-message", friendlyError(err));
  } finally {
    submit.disabled = false;
  }
});

$("auth-close").addEventListener("click", closeAuth);

$("auth-modal").addEventListener("click", e => {
  if (e.target === $("auth-modal")) closeAuth();
});

document.querySelectorAll("[data-auth-mode]").forEach(b =>
  b.addEventListener("click", () => {
    authMode = b.dataset.authMode;
    updateAuthMode();
  })
);

function updateAuthMode() {
  const signup = authMode === "signup";
  $("auth-title").textContent = signup ? "Create your account" : "Sign in";
  $("name-field").classList.toggle("hidden", !signup);
  $("auth-name").required = signup;
  $("auth-password").autocomplete = signup ? "new-password" : "current-password";
  $("auth-submit").textContent = signup ? "Create account" : "Sign in";

  document.querySelectorAll("[data-auth-mode]").forEach(b =>
    b.classList.toggle("active", b.dataset.authMode === authMode)
  );

  $("forgot-password").classList.toggle("hidden", signup);
}

$("auth-form").addEventListener("submit", async e => {
  e.preventDefault();

  if (!auth) {
    return setMessage("auth-message", "Firebase is not configured yet. Follow README.md first.");
  }

  const email = $("auth-email").value.trim();
  const password = $("auth-password").value;
  $("auth-submit").disabled = true;

  try {
    if (authMode === "signup") {
      const name = $("auth-name").value.trim();
      const result = await createUserWithEmailAndPassword(auth, email, password);

      await updateProfile(result.user, { displayName: name });

      await setDoc(doc(db, "users", result.user.uid), {
        displayName: name,
        email,
        createdAt: serverTimestamp(),
        package: null,
        accessUnlimited: false,
        subscriptionExpiresAt: null
      });

      setMessage("auth-message", "Account created successfully.", true);
    } else {
      await signInWithEmailAndPassword(auth, email, password);
      setMessage("auth-message", "Signed in successfully.", true);
    }

    await showBrandLoader();
    closeAuth();
  } catch (err) {
    setMessage("auth-message", friendlyError(err));
  } finally {
    $("auth-submit").disabled = false;
  }
});

$("forgot-password").addEventListener("click", async () => {
  if (!auth) return setMessage("auth-message", "Configure Firebase first.");

  const email = $("auth-email").value.trim();

  if (!email) {
    return setMessage("auth-message", "Enter your registered email address first.");
  }

  try {
    await sendPasswordResetEmail(auth, email);
    setMessage("auth-message", "If an account exists for this email, a password-reset message has been sent. Check your inbox and spam folder.", true);
  } catch (err) {
    setMessage("auth-message", friendlyError(err));
  }
});

async function handleAuthState(user) {
  currentUser = user;

  if (userUnsubscribe) {
    userUnsubscribe();
    userUnsubscribe = null;
  }

  $("account-button").textContent =
    user ? (user.displayName?.split(" ")[0] || "My account") : "Sign in";

  if (user) {
    userUnsubscribe = onSnapshot(doc(db, "users", user.uid), snap => {
      profile = snap.exists() ? snap.data() : null;

      if (!snap.exists()) {
        setDoc(doc(db, "users", user.uid), {
          displayName: user.displayName || "",
          email: user.email || "",
          createdAt: serverTimestamp(),
          package: null,
          accessUnlimited: false,
          subscriptionExpiresAt: null
        }, { merge: true });
      }

      if (!$("account-page").classList.contains("hidden")) renderAccount();
    });

    if (isDesignatedAdmin(user)) {
      if (!document.querySelector('[data-page="admin"]')) {
        const adminNav = document.createElement("button");
        adminNav.className = "nav-link";
        adminNav.dataset.page = "admin";
        adminNav.textContent = "Admin";
        adminNav.addEventListener("click", () => goTo("admin"));
        document.querySelector(".desktop-nav").append(adminNav);

        const mobileAdmin = document.createElement("button");
        mobileAdmin.dataset.page = "admin";
        mobileAdmin.textContent = "Admin";
        mobileAdmin.addEventListener("click", () => goTo("admin"));
        $("mobile-menu").append(mobileAdmin);
      }
    }
  } else {
    profile = null;
    document.querySelectorAll('[data-page="admin"]').forEach(el => {
      if (el.textContent === "Admin") el.remove();
    });
  }

  if ($("account-page") && !$("account-page").classList.contains("hidden")) {
    renderAccount();
  }
}

function renderAccount() {
  if (!currentUser) {
    $("account-content").innerHTML = `
      <p>You are not signed in.</p>
      <button class="primary-button" id="account-signin">Sign in / Create account</button>
    `;
    $("account-signin").addEventListener("click", () => openAuth());
    return;
  }

  const expiry = profile?.subscriptionExpiresAt?.toDate
    ? profile.subscriptionExpiresAt.toDate()
    : (profile?.subscriptionExpiresAt ? new Date(profile.subscriptionExpiresAt) : null);

  const active = !!(
    profile?.accessUnlimited &&
    expiry &&
    expiry.getTime() > Date.now()
  );

  const expiryText = expiry && !Number.isNaN(expiry.getTime())
    ? expiry.toLocaleString("en-UG", { dateStyle: "medium", timeStyle: "short" })
    : "Not active";

  $("account-content").innerHTML = `
    <div class="account-row"><strong>Name</strong><span>${escapeHtml(profile?.displayName || currentUser.displayName || "Zavi TV user")}</span></div>
    <div class="account-row"><strong>Email</strong><span>${escapeHtml(currentUser.email || "")}</span></div>
    <div class="account-row"><strong>Package</strong><span>${active ? escapeHtml(profile?.package || "Subscription") : "No active package"}</span></div>
    <div class="account-row"><strong>Streaming access</strong><span>${active ? "UNLIMITED" : "Inactive / expired"}</span></div>
    <div class="account-row"><strong>Access expires</strong><span>${escapeHtml(active ? expiryText : "—")}</span></div>
    <p class="fine-print">Unlimited ZAVI TV streaming while your paid subscription is active. This does not include mobile-network data for other apps or websites.</p>
    <div class="payment-panel">
      <h3>Buy a ZAVI TV package</h3>
      <p>Send payment to MTN Mobile Money number <strong>0784961499</strong>, then submit a payment request below. Your package activates only after the administrator checks the payment.</p>
      <label>Choose package
        <select id="payment-package">
          <option value="daily">Daily — UGX 1,000 (Unlimited / 24 hours)</option>
          <option value="weekly">Weekly — UGX 5,000 (Unlimited / 7 days)</option>
        </select>
      </label>
      <label>Your MTN number used to send payment
        <input id="payment-phone" type="tel" inputmode="tel" placeholder="e.g. 0771234567" maxlength="13" required>
      </label>
      <button class="primary-button" id="payment-submit" type="button">I've Paid — Submit for confirmation</button>
      <p id="payment-message" class="form-message" role="status"></p>
      <div id="my-payment-list" class="payment-history"><p class="fine-print">Your payment requests will appear here.</p></div>
    </div>
    <button class="outline-button" id="account-reset">Send password reset email</button>
    <button class="outline-button" id="account-logout" style="color:#a33;border-color:#e8caca;margin-left:8px">Sign out</button>
  `;

  $("payment-submit").addEventListener("click", submitManualPaymentRequest);
  loadMyPaymentRequests();

  $("account-reset").addEventListener("click", async () => {
    try {
      await sendPasswordResetEmail(auth, currentUser.email);
      showNotice("Password reset email sent. Check your inbox.");
    } catch (e) {
      showNotice(friendlyError(e));
    }
  });

  $("account-logout").addEventListener("click", () => signOut(auth));
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function safeUrl(value) {
  try {
    const u = new URL(value);
    return ["https:", "http:"].includes(u.protocol) ? u.href : "";
  } catch {
    return "";
  }
}

function posterMarkup(item) {
  const src = safeUrl(item.posterUrl || item.logoUrl);
  return src
    ? `<img class="poster" src="${escapeHtml(src)}" alt="" loading="lazy">`
    : `<div class="poster">Z</div>`;
}

function mediaCard(item, kind) {
  const title = escapeHtml(item.title || "Untitled");
  const desc = escapeHtml(item.category || item.location || kind);
  const poster = posterMarkup(item);
  const action = kind === "movie" || kind === "series" ? "Watch" : "Open";

  return `
    <article class="media-card">
      ${poster}
      <div class="media-info">
        <strong>${title}</strong>
        <small>${desc}</small>
        <button class="card-action" data-play-kind="${kind}" data-id="${escapeHtml(item.id)}">${action}</button>
      </div>
    </article>
  `;
}

function radioCard(item) {
  const logo = safeUrl(item.logoUrl);

  return `
    <article class="radio-card">
      <div class="radio-logo">
        ${logo ? `<img src="${escapeHtml(logo)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:12px">` : "♫"}
      </div>
      <div class="radio-details">
        <strong>${escapeHtml(item.title || "Radio station")}</strong>
        <small>${escapeHtml(item.frequency || "")} ${escapeHtml(item.location || "")}</small>
      </div>
      <button data-radio-id="${escapeHtml(item.id)}">Listen</button>
    </article>
  `;
}

function hasActiveSubscription() {
  const expiry = profile?.subscriptionExpiresAt?.toDate
    ? profile.subscriptionExpiresAt.toDate()
    : (profile?.subscriptionExpiresAt ? new Date(profile.subscriptionExpiresAt) : null);

  return !!(
    currentUser &&
    profile?.accessUnlimited &&
    expiry &&
    expiry.getTime() > Date.now()
  );
}

function requireActiveSubscription() {
  if (hasActiveSubscription()) return true;

  showNotice(
    currentUser
      ? "A paid Daily or Weekly package is required. Please buy a package and wait for payment approval."
      : "Please sign in and buy a package to stream on ZAVI TV."
  );

  if (!currentUser) openAuth();
  else goTo("account");

  return false;
}

function attachCardActions() {
  document.querySelectorAll("[data-play-kind]").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!requireActiveSubscription()) return;

      const item = catalogue[
        btn.dataset.playKind === "series" ? "series" : "movies"
      ].find(x => x.id === btn.dataset.id)
        || catalogue.live.find(x => x.id === btn.dataset.id);

      if (!item) return;
      if (btn.dataset.playKind === "live") return playVideo(item);
      playVideo(item);
    });
  });

  document.querySelectorAll("[data-radio-id]").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!requireActiveSubscription()) return;

      const item = catalogue.radio.find(x => x.id === btn.dataset.radioId);
      if (item) playRadio(item);
    });
  });
}

function playVideo(item) {
  const url = safeUrl(item.streamUrl);
  if (!url) return showNotice("This programme has no valid stream URL yet.");

  const video = $("video-player");

  if (playerHls) {
    playerHls.destroy();
    playerHls = null;
  }

  video.pause();
  video.removeAttribute("src");
  video.load();

  if (url.includes(".m3u8") && window.Hls && Hls.isSupported()) {
    playerHls = new Hls();
    playerHls.loadSource(url);
    playerHls.attachMedia(video);
  } else {
    video.src = url;
  }

  $("player-title").textContent = item.title || "Now playing";
  $("player-description").textContent = item.description || "";
  $("player-modal").classList.remove("hidden");

  video.play().catch(() =>
    showNotice("Press play to start the stream. The stream may require a supported browser or provider access.")
  );
}

function closePlayer() {
  const video = $("video-player");
  video.pause();
  video.removeAttribute("src");
  video.load();

  if (playerHls) {
    playerHls.destroy();
    playerHls = null;
  }

  $("player-modal").classList.add("hidden");
}

$("player-close").addEventListener("click", closePlayer);

$("player-modal").addEventListener("click", e => {
  if (e.target === $("player-modal")) closePlayer();
});

function playRadio(item) {
  const url = safeUrl(item.streamUrl);
  if (!url) return showNotice("This station has no valid online audio stream.");

  $("audio-title").textContent = item.title || "Radio";
  $("radio-audio").src = url;
  $("audio-player").classList.remove("hidden");

  $("radio-audio").play().catch(() =>
    showNotice("Press play in the audio player to listen.")
  );
}

async function loadCollection(collectionName, filterPublished = true) {
  if (!db) return [];

  try {
    const constraints = [];

    if (filterPublished) {
      constraints.push(where("published", "==", true));
    }

    constraints.push(orderBy("createdAt", "desc"), limit(60));

    const snap = await getDocs(
      query(collection(db, collectionName), ...constraints)
    );

    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (error) {
    console.warn(`Could not load ${collectionName}`, error);
    return [];
  }
}

async function loadCatalogue() {
  if (!db) return;

  const [movies, series, radio, live] = await Promise.all([
    loadCollection("movies"),
    loadCollection("series"),
    loadCollection("radioStations"),
    loadCollection("liveChannels")
  ]);

  catalogue = { movies, series, radio, live };

  $("featured-movies").innerHTML = movies.length
    ? movies.slice(0, 5).map(x => mediaCard(x, "movie")).join("")
    : `<div class="empty-state">No published movies yet. The administrator can add authorised content.</div>`;

  $("movies-grid").innerHTML = movies.length
    ? movies.map(x => mediaCard(x, "movie")).join("")
    : `<div class="empty-state">No movies have been published yet.</div>`;

  $("series-grid").innerHTML = series.length
    ? series.map(x => mediaCard(x, "series")).join("")
    : `<div class="empty-state">No series have been published yet.</div>`;

  $("live-grid").innerHTML = live.length
    ? live.map(x => mediaCard(x, "live")).join("")
    : `<div class="empty-state">No live channels are available yet.</div>`;

  $("featured-radio").innerHTML = radio.length
    ? radio.slice(0, 3).map(radioCard).join("")
    : `<div class="empty-state">No radio stations have been published yet.</div>`;

  $("radio-grid").innerHTML = radio.length
    ? radio.map(radioCard).join("")
    : `<div class="empty-state">No radio stations have been published yet.</div>`;

  attachCardActions();
}

function renderSearch(term) {
  if (!term) return;

  const all = [
    ...catalogue.movies,
    ...catalogue.series,
    ...catalogue.radio,
    ...catalogue.live
  ].filter(x =>
    `${x.title || ""} ${x.category || ""} ${x.location || ""}`
      .toLowerCase().includes(term)
  );

  showNotice(`${all.length} matching result${all.length === 1 ? "" : "s"} found. Open a category to browse.`);
}

async function checkAdminPage() {
  if (!currentUser) {
    goTo("home");
    openAuth();
    return;
  }

  if (!isDesignatedAdmin(currentUser)) {
    goTo("home");
    showNotice("This account has not been authorised as an administrator.");
  } else {
    loadAdminPaymentRequests();
  }
}

document.querySelectorAll("[data-admin-tab]").forEach(button => {
  button.addEventListener("click", () => {
    adminTab = button.dataset.adminTab;

    document.querySelectorAll("[data-admin-tab]").forEach(b =>
      b.classList.toggle("active", b === button)
    );

    $("movie-fields").classList.toggle("hidden", adminTab !== "movie");
    $("radio-fields").classList.toggle("hidden", adminTab !== "radio");
    $("live-fields").classList.toggle("hidden", adminTab !== "live");
  });
});

const STREAM_API_BASE = "https://zavi-stream-api.brianomara83.workers.dev";
const STREAM_BASIC_UPLOAD_LIMIT = 200 * 1024 * 1024;

async function uploadAdminVideo(file, title) {
  if (!file || !file.type.startsWith("video/")) {
    throw new Error("Please choose a valid video file.");
  }

  if (file.size > STREAM_BASIC_UPLOAD_LIMIT) {
    throw new Error("This video is larger than 200 MB. The current Worker uses Cloudflare's basic upload method. We must add resumable TUS uploads before uploading larger movie files.");
  }

  if (!currentUser) {
    throw new Error("Please sign in again as the administrator.");
  }

  const token = await currentUser.getIdToken(true);

  const createResponse = await fetch(
    `${STREAM_API_BASE}/admin/create-upload`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      },
      body: JSON.stringify({ title })
    }
  );

  const createResult = await createResponse.json().catch(() => ({}));

  if (
    !createResponse.ok ||
    !createResult.success ||
    !createResult.uploadURL ||
    !createResult.videoId
  ) {
    throw new Error(
      createResult.message ||
      `Could not prepare Cloudflare upload (HTTP ${createResponse.status}).`
    );
  }

  const progressWrap = $("video-upload-wrap");
  const progress = $("video-upload-progress");
  const status = $("video-upload-status");

  progressWrap?.classList.remove("hidden");

  if (progress) progress.value = 0;

  if (status) {
    status.textContent = `Uploading ${file.name} to Cloudflare Stream… 0%`;
  }

  await new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file, file.name);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", createResult.uploadURL, true);

    xhr.upload.onprogress = event => {
      if (!event.lengthComputable) return;

      const percent = Math.round((event.loaded / event.total) * 100);

      if (progress) progress.value = percent;

      if (status) {
        status.textContent = `Uploading ${file.name} to Cloudflare Stream… ${percent}%`;
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        if (progress) progress.value = 100;

        if (status) {
          status.textContent = `Upload received by Cloudflare. Video ID: ${createResult.videoId}`;
        }

        resolve();
      } else {
        let detail = "";

        try {
          const data = JSON.parse(xhr.responseText || "{}");
          detail =
            data.errors?.map(x => x.message).filter(Boolean).join("; ") ||
            data.message ||
            "";
        } catch (_) {}

        reject(
          new Error(detail || `Cloudflare upload failed (HTTP ${xhr.status}).`)
        );
      }
    };

    xhr.onerror = () => reject(
      new Error("Network error while uploading to Cloudflare. Check your internet connection and try again.")
    );

    xhr.onabort = () => reject(
      new Error("The video upload was cancelled.")
    );

    xhr.send(formData);
  });

  return {
    videoId: createResult.videoId,
    fileName: file.name,
    sizeBytes: file.size,
    contentType: file.type || "video/mp4"
  };
}

$("content-form").addEventListener("submit", async e => {
  e.preventDefault();

  if (!currentUser || !db) {
    return setMessage("admin-message", "Sign in and configure Firebase first.");
  }

  if (!isDesignatedAdmin(currentUser)) {
    return setMessage("admin-message", "Administrator permission is required.");
  }

  const submitButton = $("content-form").querySelector('button[type="submit"]');
  const file = adminTab === "movie"
    ? $("content-video-file")?.files?.[0]
    : null;

  submitButton.disabled = true;

  try {
    let target, payload;

    if (adminTab === "movie") {
      target = $("content-type").value === "series" ? "series" : "movies";

      const title = $("content-title").value.trim();

      if (!title) throw new Error("Enter a title.");

      let streamUrl = safeUrl($("content-stream").value);
      let uploaded = null;

      if (file) {
        uploaded = await uploadAdminVideo(file, title);
        streamUrl = "";
      }

      if (!uploaded && !streamUrl) {
        throw new Error("Choose a video file to upload to Cloudflare Stream, or enter an authorised existing stream URL.");
      }

      payload = {
        title,
        description: $("content-description").value.trim(),
        posterUrl: safeUrl($("content-poster").value),
        streamUrl,

        ...(uploaded ? {
          cloudflareVideoId: uploaded.videoId,
          streamProvider: "cloudflare",
          streamStatus: "uploaded_pending_secure_playback",
          videoFileName: uploaded.fileName,
          videoSizeBytes: uploaded.sizeBytes,
          videoContentType: uploaded.contentType
        } : {}),

        category: $("content-category").value.trim(),

        // Cloudflare uploads remain drafts until signed playback
        // and subscription verification are connected in the Worker.
        published: uploaded ? false : $("content-published").checked,

        createdAt: serverTimestamp(),
        createdBy: currentUser.uid
      };
    } else if (adminTab === "radio") {
      target = "radioStations";

      payload = {
        title: $("radio-title").value.trim(),
        frequency: $("radio-frequency").value.trim(),
        location: $("radio-location").value.trim(),
        logoUrl: safeUrl($("radio-logo").value),
        streamUrl: safeUrl($("radio-stream").value),
        published: $("content-published").checked,
        createdAt: serverTimestamp(),
        createdBy: currentUser.uid
      };

      if (!payload.title || !payload.streamUrl) {
        throw new Error("Enter a station name and authorised online stream URL.");
      }
    } else {
      target = "liveChannels";

      payload = {
        title: $("live-title").value.trim(),
        location: $("live-location").value.trim(),
        logoUrl: safeUrl($("live-logo").value),
        streamUrl: safeUrl($("live-stream").value),
        published: $("content-published").checked,
        createdAt: serverTimestamp(),
        createdBy: currentUser.uid
      };

      if (!payload.title || !payload.streamUrl) {
        throw new Error("Enter a broadcaster name and authorised live stream URL.");
      }
    }

    await addDoc(collection(db, target), payload);

    $("content-form").reset();
    $("video-upload-wrap")?.classList.add("hidden");

    const savedMessage = payload.streamProvider === "cloudflare"
      ? "Video uploaded to Cloudflare Stream and saved in Firestore as a draft. It will remain unpublished until secure subscription playback is connected."
      : payload.published
        ? "Content saved and published."
        : "Content saved as an unpublished draft.";

    setMessage("admin-message", savedMessage, true);

    await loadCatalogue();
  } catch (err) {
    setMessage("admin-message", err.message || friendlyError(err));
  } finally {
    submitButton.disabled = false;
  }
});

async function submitManualPaymentRequest() {
  if (!currentUser || !db) {
    return setMessage("payment-message", "Please sign in first.");
  }

  const pkg = $("payment-package").value;
  const phone = $("payment-phone").value.trim().replace(/[\s-]/g, "");

  if (!/^(0[37]\d{8}|\+256[37]\d{8}|256[37]\d{8})$/.test(phone)) {
    return setMessage("payment-message", "Enter a valid Uganda MTN number, for example 0771234567.");
  }

  const amount = pkg === "daily" ? 1000 : 5000;
  const button = $("payment-submit");

  button.disabled = true;

  try {
    await addDoc(collection(db, "payments"), {
      userId: currentUser.uid,
      userEmail: currentUser.email || "",
      displayName: currentUser.displayName || "ZAVI TV customer",
      package: pkg,
      amountUGX: amount,
      paymentNumber: "0784961499",
      customerPhone: phone,
      status: "pending",
      createdAt: serverTimestamp()
    });

    setMessage(
      "payment-message",
      "Payment request submitted. Your package remains pending until the administrator confirms receipt.",
      true
    );

    await loadMyPaymentRequests();
  } catch (error) {
    setMessage(
      "payment-message",
      error.code === "permission-denied"
        ? "Payment request was blocked by Firestore rules. The administrator must publish the updated rules first."
        : friendlyError(error)
    );
  } finally {
    button.disabled = false;
  }
}

async function loadMyPaymentRequests() {
  const target = $("my-payment-list");

  if (!target || !currentUser || !db) return;

  try {
    const snap = await getDocs(
      query(
        collection(db, "payments"),
        where("userId", "==", currentUser.uid),
        limit(10)
      )
    );

    const rows = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) =>
        (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)
      );

    target.innerHTML = rows.length
      ? `<h4>Recent payment requests</h4>` +
        rows.map(x => `
          <div class="payment-history-row">
            <strong>${x.package === "daily" ? "Daily" : "Weekly"} — UGX ${Number(x.amountUGX || 0).toLocaleString("en-UG")}</strong>
            <span class="payment-status status-${escapeHtml(x.status || "pending")}">${escapeHtml((x.status || "pending").toUpperCase())}</span>
          </div>
        `).join("")
      : `<p class="fine-print">No payment requests yet.</p>`;
  } catch (error) {
    target.innerHTML = `<p class="fine-print">Could not load payment history: ${escapeHtml(friendlyError(error))}</p>`;
  }
}

async function loadAdminPaymentRequests() {
  const target = $("admin-payment-list");

  if (!target || !currentUser || !db) return;
  if (!isDesignatedAdmin(currentUser)) return;

  target.innerHTML = `<p class="empty-state">Loading pending requests…</p>`;

  try {
    const snap = await getDocs(
      query(
        collection(db, "payments"),
        where("status", "==", "pending"),
        limit(100)
      )
    );

    const rows = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) =>
        (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)
      );

    if (!rows.length) {
      target.innerHTML = `<p class="empty-state">There are no pending payment requests.</p>`;
      return;
    }

    target.innerHTML = rows.map(x => `
      <article class="admin-payment-row">
        <div>
          <strong>${escapeHtml(x.displayName || "Customer")}</strong>
          <small>${escapeHtml(x.userEmail || "")}</small>
          <p>${x.package === "daily" ? "Daily" : "Weekly"} · UGX ${Number(x.amountUGX || 0).toLocaleString("en-UG")} · Sent from ${escapeHtml(x.customerPhone || "Not provided")}</p>
          <small>Send to: ${escapeHtml(x.paymentNumber || "0784961499")}</small>
        </div>
        <div class="payment-admin-actions">
          <button type="button" class="primary-button" data-approve-payment="${escapeHtml(x.id)}">Approve</button>
          <button type="button" class="outline-button" data-reject-payment="${escapeHtml(x.id)}">Reject</button>
        </div>
      </article>
    `).join("");

    target.querySelectorAll("[data-approve-payment]").forEach(b =>
      b.addEventListener("click", () =>
        approveManualPayment(b.dataset.approvePayment)
      )
    );

    target.querySelectorAll("[data-reject-payment]").forEach(b =>
      b.addEventListener("click", () =>
        rejectManualPayment(b.dataset.rejectPayment)
      )
    );
  } catch (error) {
    target.innerHTML = `<p class="form-message">Could not load requests: ${escapeHtml(friendlyError(error))}. Check admin permissions and Firestore rules.</p>`;
  }
}

async function approveManualPayment(paymentId) {
  if (!currentUser || !db) return;

  if (!isDesignatedAdmin(currentUser)) {
    return setMessage("admin-payment-message", "Administrator permission is required.");
  }

  if (!confirm("Have you checked your MTN confirmation message and confirmed that the exact payment was received?")) {
    return;
  }

  try {
    await runTransaction(db, async tx => {
      const paymentRef = doc(db, "payments", paymentId);
      const paymentSnap = await tx.get(paymentRef);

      if (!paymentSnap.exists() || paymentSnap.data().status !== "pending") {
        throw new Error("This payment is no longer pending.");
      }

      const payment = paymentSnap.data();
      const plan = payment.package;

      if (!payment.userId || !["daily", "weekly"].includes(plan)) {
        throw new Error("Invalid payment request.");
      }

      const durationMs = plan === "daily"
        ? 24 * 60 * 60 * 1000
        : 7 * 24 * 60 * 60 * 1000;

      const userRef = doc(db, "users", payment.userId);
      const userSnap = await tx.get(userRef);

      if (!userSnap.exists()) {
        throw new Error("Customer account profile was not found.");
      }

      const now = Date.now();

      const previousExpiry = userSnap.data().subscriptionExpiresAt?.toDate
        ? userSnap.data().subscriptionExpiresAt.toDate().getTime()
        : 0;

      const startsAt = Math.max(
        now,
        Number.isFinite(previousExpiry) ? previousExpiry : 0
      );

      const expiresAt = Timestamp.fromDate(
        new Date(startsAt + durationMs)
      );

      tx.update(userRef, {
        package: plan,
        accessUnlimited: true,
        subscriptionExpiresAt: expiresAt
      });

      tx.update(paymentRef, {
        status: "approved",
        reviewedBy: currentUser.uid,
        reviewedAt: serverTimestamp()
      });
    });

    setMessage(
      "admin-payment-message",
      "Payment approved and subscription activated.",
      true
    );

    await loadAdminPaymentRequests();
  } catch (error) {
    setMessage("admin-payment-message", friendlyError(error));
  }
}

async function rejectManualPayment(paymentId) {
  if (!currentUser || !db) return;

  if (!isDesignatedAdmin(currentUser)) {
    return setMessage("admin-payment-message", "Administrator permission is required.");
  }

  if (!confirm("Reject this payment request? No subscription will be activated.")) {
    return;
  }

  try {
    await runTransaction(db, async tx => {
      const ref = doc(db, "payments", paymentId);
      const snap = await tx.get(ref);

      if (!snap.exists() || snap.data().status !== "pending") {
        throw new Error("This payment is no longer pending.");
      }

      tx.update(ref, {
        status: "rejected",
        reviewedBy: currentUser.uid,
        reviewedAt: serverTimestamp()
      });
    });

    setMessage("admin-payment-message", "Payment request rejected.", true);
    await loadAdminPaymentRequests();
  } catch (error) {
    setMessage("admin-payment-message", friendlyError(error));
  }
}

$("payment-requests-refresh")?.addEventListener(
  "click",
  loadAdminPaymentRequests
);

document.querySelectorAll(".package-button").forEach(button => {
  button.addEventListener("click", () => {
    const pkg = button.dataset.package;

    if (!currentUser) return openAuth("signup");

    goTo("account");

    const select = $("payment-package");
    if (select) select.value = pkg;

    showNotice("Package selected. Follow the payment instructions in My Account.");
  });
});

// Load public catalogue when Firebase is configured.
if (configReady) loadCatalogue();

// Expose a small status marker for troubleshooting in the browser console.
window.ZAVI_TV_STATUS = () => ({
  firebaseConfigured: configReady,
  signedIn: Boolean(currentUser),
  userEmail: currentUser?.email || null,
  catalogueCounts: Object.fromEntries(
    Object.entries(catalogue).map(([k, v]) => [k, v.length])
  )
});
