
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  onAuthStateChanged,
  getIdTokenResult
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  getFirestore,
  doc,
  setDoc,
  collection,
  getDocs,
  addDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

// ------------------------------------------
// FIREBASE CONFIGURATION
// ------------------------------------------

const firebaseConfig = {
  apiKey: "AIzaSyDSAVNDTMmu_q85W_7NQYDdHkpHVVmG8u0",
  authDomain: "zavitv-8c7d5.firebaseapp.com",
  projectId: "zavitv-8c7d5",
  storageBucket: "zavitv-8c7d5.firebasestorage.app",
  messagingSenderId: "2556562789",
  appId: "1:2556562789:web:c97d66f3eda0f5b503a58c",
  measurementId: "G-4C407DG6JE"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Set this to your backend URL when server.js is deployed.
// Leave empty if the backend will share this website's domain.
const API_BASE_URL = "";

// ------------------------------------------
// GLOBAL STATE
// ------------------------------------------

let currentUser = null;
let isAdmin = false;
let authMode = "signin";
let adminTab = "movie";
let hlsInstance = null;

let catalogue = {
  movies: [],
  series: [],
  live: [],
  radio: []
};

const $ = id => document.getElementById(id);

const packages = {
  daily: { price: 1000, data: 5, duration: "24 hours" },
  weekly: { price: 5000, data: 35, duration: "7 days" }
};

// ------------------------------------------
// GENERAL HELPERS
// ------------------------------------------

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function notify(message) {
  const notice = $("notice");
  if (!notice) {
    alert(message);
    return;
  }

  notice.textContent = message;
  notice.classList.remove("hidden");

  clearTimeout(notice._timer);
  notice._timer = setTimeout(() => {
    notice.classList.add("hidden");
  }, 4500);
}

function setMessage(id, message) {
  const element = $(id);
  if (element) element.textContent = message;
}

function showModal(id) {
  $(id)?.classList.remove("hidden");
}

function hideModal(id) {
  $(id)?.classList.add("hidden");
}

// ------------------------------------------
// PAGE NAVIGATION
// ------------------------------------------

function showPage(page) {
  const validPages = [
    "home", "movies", "series", "live",
    "radio", "account", "admin"
  ];

  if (!validPages.includes(page)) page = "home";

  if (page === "account" && !currentUser) {
    showAuth("signin");
    return;
  }

  if (page === "admin" && !isAdmin) {
    notify("Administrator access is required.");
    return;
  }

  document.querySelectorAll(".page-section").forEach(section => {
    section.classList.add("hidden");
  });

  const selected = $(page + "-page");
  if (selected) selected.classList.remove("hidden");

  const hero = $("hero");
  if (hero) {
    hero.classList.toggle("hidden", page !== "home");
  }

  if (page === "home") {
    $("home-page")?.classList.remove("hidden");
    $("plans")?.classList.remove("hidden");
  } else {
    $("plans")?.classList.add("hidden");
  }

  document.querySelectorAll("[data-page]").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.page === page
    );
  });

  $("mobile-menu")?.classList.add("hidden");

  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.addEventListener("click", event => {
  const pageButton = event.target.closest("[data-page]");
  if (pageButton) {
    event.preventDefault();
    showPage(pageButton.dataset.page);
  }
});

// ------------------------------------------
// MOBILE MENU
// ------------------------------------------

$("menu-toggle")?.addEventListener("click", () => {
  $("mobile-menu")?.classList.toggle("hidden");
});

// ------------------------------------------
// SEARCH
// ------------------------------------------

$("search-toggle")?.addEventListener("click", () => {
  $("search-bar")?.classList.toggle("hidden");

  if (!$("search-bar")?.classList.contains("hidden")) {
    $("search-input")?.focus();
  }
});

$("search-input")?.addEventListener("input", event => {
  const term = event.target.value.toLowerCase().trim();

  document.querySelectorAll(".media-card, .radio-card").forEach(card => {
    card.classList.toggle(
      "hidden",
      !card.textContent.toLowerCase().includes(term)
    );
  });
});

// ------------------------------------------
// AUTHENTICATION MODAL
// ------------------------------------------

function showAuth(mode = "signin") {
  authMode = mode;
  updateAuthMode();
  showModal("auth-modal");
}

function updateAuthMode() {
  const signup = authMode === "signup";

  $("auth-title").textContent = signup
    ? "Create account"
    : "Sign in";

  $("auth-submit").textContent = signup
    ? "Create account"
    : "Sign in";

  $("name-field")?.classList.toggle("hidden", !signup);
  $("forgot-password")?.classList.toggle("hidden", signup);

  document.querySelectorAll("[data-auth-mode]").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.authMode === authMode
    );
  });
}

document.querySelectorAll("[data-auth-mode]").forEach(button => {
  button.addEventListener("click", () => {
    authMode = button.dataset.authMode;
    updateAuthMode();
    setMessage("auth-message", "");
  });
});

$("account-button")?.addEventListener("click", () => {
  if (currentUser) {
    showPage("account");
  } else {
    showAuth("signin");
  }
});

$("auth-close")?.addEventListener("click", () => {
  hideModal("auth-modal");
});

$("auth-modal")?.addEventListener("click", event => {
  if (event.target.id === "auth-modal") {
    hideModal("auth-modal");
  }
});

// ------------------------------------------
// REGISTER AND SIGN IN
// ------------------------------------------

$("auth-form")?.addEventListener("submit", async event => {
  event.preventDefault();

  const email = $("auth-email").value.trim();
  const password = $("auth-password").value;
  const name = $("auth-name").value.trim();

  const submit = $("auth-submit");

  submit.disabled = true;
  setMessage("auth-message", "Please wait...");

  try {
    if (authMode === "signup") {
      if (!name) {
        throw new Error("Please enter your full name.");
      }

      const result = await createUserWithEmailAndPassword(
        auth, email, password
      );

      await setDoc(doc(db, "users", result.user.uid), {
        name,
        email,
        subscription: null,
        createdAt: serverTimestamp()
      });

      setMessage("auth-message", "Account created successfully.");
    } else {
      await signInWithEmailAndPassword(auth, email, password);
      setMessage("auth-message", "Welcome to ZAVI TV.");
    }

    hideModal("auth-modal");
    $("auth-form").reset();

  } catch (error) {
    console.error(error);

    const messages = {
      "auth/email-already-in-use": "This email already has an account.",
      "auth/invalid-email": "Please enter a valid email address.",
      "auth/weak-password": "Use a stronger password of at least 8 characters.",
      "auth/invalid-credential": "Incorrect email or password.",
      "auth/network-request-failed": "Check your internet connection."
    };

    setMessage(
      "auth-message",
      messages[error.code] || error.message || "Authentication failed."
    );
  } finally {
    submit.disabled = false;
  }
});

// ------------------------------------------
// PASSWORD RECOVERY
// ------------------------------------------

$("forgot-password")?.addEventListener("click", async () => {
  const email = $("auth-email").value.trim();

  if (!email) {
    setMessage("auth-message", "Enter your email address first.");
    return;
  }

  try {
    await sendPasswordResetEmail(auth, email);
    setMessage("auth-message", "Password reset email sent.");
  } catch (error) {
    setMessage("auth-message", error.message);
  }
});

// ------------------------------------------
// AUTHENTICATION STATE
// ------------------------------------------

onAuthStateChanged(auth, async user => {
  currentUser = user;
  isAdmin = false;

  const accountButton = $("account-button");

  if (user) {
    accountButton.textContent = "My account";

    try {
      const token = await getIdTokenResult(user);
      isAdmin = token.claims.admin === true;
    } catch (error) {
      console.error("Could not verify administrator:", error);
    }

    await loadAccount();
  } else {
    accountButton.textContent = "Sign in";

    $("account-content").innerHTML =
      "<p>Sign in to view your account.</p>";
  }

  updateAdminNavigation();
  await loadCatalogue();
});

async function logout() {
  try {
    await signOut(auth);
    notify("You have signed out.");
    showPage("home");
  } catch (error) {
    notify(error.message);
  }
}

// ------------------------------------------
// ADMIN NAVIGATION
// ------------------------------------------

function updateAdminNavigation() {
  document.querySelectorAll(".dynamic-admin-link").forEach(el => el.remove());

  if (!isAdmin) return;

  const button = document.createElement("button");
  button.className = "nav-link dynamic-admin-link";
  button.textContent = "Admin";
  button.dataset.page = "admin";

  document.querySelector(".desktop-nav")?.appendChild(button);

  const mobileButton = document.createElement("button");
  mobileButton.className = "dynamic-admin-link";
  mobileButton.textContent = "Admin";
  mobileButton.dataset.page = "admin";

  $("mobile-menu")?.appendChild(mobileButton);
}

// ------------------------------------------
// LOAD CONTENT FROM FIRESTORE
// ------------------------------------------

async function readCollection(name) {
  try {
    const snapshot = await getDocs(collection(db, name));

    return snapshot.docs
      .map(item => ({ id: item.id, ...item.data() }))
      .filter(item => item.published === true);

  } catch (error) {
    console.error("Could not load " + name, error);
    return [];
  }
}

async function loadCatalogue() {
  try {
    const [movies, series, live, radio] = await Promise.all([
      readCollection("movies"),
      readCollection("series"),
      readCollection("liveChannels"),
      readCollection("radioStations")
    ]);

    catalogue = { movies, series, live, radio };

    renderCatalogue();
  } catch (error) {
    console.error(error);
    notify("Unable to load the catalogue. Check Firebase setup.");
  }
}

// ------------------------------------------
// MEDIA CARD RENDERING
// ------------------------------------------

function mediaCard(item, kind) {
  const title = escapeHTML(item.title || item.name || "Untitled");
  const description = escapeHTML(item.description || item.category || "");
  const poster = escapeHTML(item.poster || item.posterUrl || item.logo || "");

  return `
    <article class="media-card">
      <div class="media-poster">
        ${poster
          ? `<img src="${poster}" alt="${title}" loading="lazy">`
          : `<div class="poster-placeholder">ZAVI TV</div>`}
      </div>
      <div class="media-info">
        <h3>${title}</h3>
        <p>${description}</p>
        <button class="primary-button"
          data-play-kind="${kind}"
          data-content-id="${escapeHTML(item.id)}">
          ${kind === "radio" ? "Listen now" : "Watch now"}
        </button>
      </div>
    </article>
  `;
}

function radioCard(item) {
  return `
    <article class="radio-card">
      <div class="radio-info">
        <h3>${escapeHTML(item.title || item.name || "Radio station")}</h3>
        <p>${escapeHTML(item.frequency || "")}</p>
        <p>${escapeHTML(item.location || "")}</p>
        <button class="outline-button"
          data-play-kind="radio"
          data-content-id="${escapeHTML(item.id)}">
          Listen now
        </button>
      </div>
    </article>
  `;
}

function renderCatalogue() {
  const movies = catalogue.movies;
  const series = catalogue.series;
  const live = catalogue.live;
  const radio = catalogue.radio;

  $("movies-grid").innerHTML = movies.length
    ? movies.map(item => mediaCard(item, "movies")).join("")
    : '<div class="empty-state">No published movies yet.</div>';

  $("series-grid").innerHTML = series.length
    ? series.map(item => mediaCard(item, "series")).join("")
    : '<div class="empty-state">No published series yet.</div>';

  $("live-grid").innerHTML = live.length
    ? live.map(item => mediaCard(item, "live")).join("")
    : '<div class="empty-state">No approved live channels yet.</div>';

  $("radio-grid").innerHTML = radio.length
    ? radio.map(radioCard).join("")
    : '<div class="empty-state">No approved radio stations yet.</div>';

  $("featured-movies").innerHTML = movies.length
    ? movies.slice(0, 4).map(item => mediaCard(item, "movies")).join("")
    : '<div class="empty-state">Featured movies will appear here.</div>';

  $("featured-radio").innerHTML = radio.length
    ? radio.slice(0, 4).map(radioCard).join("")
    : '<div class="empty-state">Approved radio stations will appear here.</div>';
}

// ------------------------------------------
// VIDEO PLAYER
// ------------------------------------------

function playVideo(item) {
  const url = item.streamUrl || item.stream || "";

  if (!url) {
    notify("This content does not have a stream URL yet.");
    return;
  }

  const player = $("video-player");

  if (hlsInstance) {
    hlsInstance.destroy();
    hlsInstance = null;
  }

  player.pause();
  player.removeAttribute("src");

  $("player-title").textContent = item.title || "Now playing";
  $("player-description").textContent = item.description || "";

  if (url.includes(".m3u8") && window.Hls && Hls.isSupported()) {
    hlsInstance = new Hls();
    hlsInstance.loadSource(url);
    hlsInstance.attachMedia(player);

    hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => {
      player.play().catch(() => notify("Press play to start streaming."));
    });
  } else {
    player.src = url;
    player.play().catch(() => notify("Press play to start streaming."));
  }

  showModal("player-modal");
}

$("player-close")?.addEventListener("click", closePlayer);

function closePlayer() {
  const player = $("video-player");
  player.pause();
  player.removeAttribute("src");
  player.load();

  if (hlsInstance) {
    hlsInstance.destroy();
    hlsInstance = null;
  }

  hideModal("player-modal");
}

// ------------------------------------------
// RADIO PLAYER
// ------------------------------------------

function playRadio(item) {
  const url = item.streamUrl || item.stream || "";

  if (!url) {
    notify("This station has no authorised online stream yet.");
    return;
  }

  $("audio-title").textContent = item.title || item.name || "Radio station";

  const audio = $("radio-audio");
  audio.src = url;

  $("audio-player").classList.remove("hidden");

  audio.play().catch(() => {
    notify("Press play on the audio player to listen.");
  });

  $("audio-player").scrollIntoView({ behavior: "smooth" });
}

// ------------------------------------------
// PLAY BUTTONS
// ------------------------------------------

document.addEventListener("click", event => {
  const button = event.target.closest("[data-play-kind]");
  if (!button) return;

  const kind = button.dataset.playKind;
  const id = button.dataset.contentId;

  const list = catalogue[kind] || [];
  const item = list.find(entry => entry.id === id);

  if (!item) {
    notify("This content is not available.");
    return;
  }

  if (kind === "radio") {
    playRadio(item);
  } else {
    playVideo(item);
  }
});

// ------------------------------------------
// ACCOUNT DISPLAY
// ------------------------------------------

async function loadAccount() {
  if (!currentUser) return;

  try {
    const response = await fetch(
      `${API_BASE_URL}/api/account`,
      {
        headers: {
          Authorization: "Bearer " + await currentUser.getIdToken()
        }
      }
    );

    if (!response.ok) {
      throw new Error("Account balance service is not connected yet.");
    }

    const data = await response.json();
    const sub = data.subscription;

    if (!sub || !sub.active) {
      $("account-content").innerHTML = `
        <h3>Welcome to ZAVI TV</h3>
        <p>${escapeHTML(currentUser.email)}</p>
        <p>You do not currently have an active package.</p>
        <button class="primary-button" data-scroll-plans>
          Choose a package
        </button>
        <button class="outline-button" id="logout-button">Sign out</button>
      `;
    } else {
      const remainingGB =
        (sub.remainingBytes / (1024 ** 3)).toFixed(2);

      $("account-content").innerHTML = `
        <h3>My ZAVI TV subscription</h3>
        <p>${escapeHTML(currentUser.email)}</p>
        <h2>${remainingGB} GB remaining</h2>
        <p>Package: ${escapeHTML(sub.package)}</p>
        <p>Expires: ${escapeHTML(sub.expiresAt || "")}</p>
        <button class="outline-button" id="logout-button">Sign out</button>
      `;
    }

  } catch (error) {
    $("account-content").innerHTML = `
      <h3>Welcome to ZAVI TV</h3>
      <p>${escapeHTML(currentUser.email)}</p>
      <p>Your account is connected. Subscription balance will appear after the secure backend is configured.</p>
      <button class="outline-button" id="logout-button">Sign out</button>
    `;
  }

  $("logout-button")?.addEventListener("click", logout);

  document.querySelector("[data-scroll-plans]")?.addEventListener("click", () => {
    $("plans")?.scrollIntoView({ behavior: "smooth" });
  });
}

// ------------------------------------------
// PACKAGE SELECTION
// ------------------------------------------

document.querySelectorAll(".package-button").forEach(button => {
  button.addEventListener("click", async () => {
    const packageId = button.dataset.package;
    const selected = packages[packageId];

    if (!selected) return;

    if (!currentUser) {
      showAuth("signin");
      notify("Please sign in before choosing a package.");
      return;
    }

    const phoneNumber = prompt(
      `Selected ${packageId} package: UGX ${selected.price.toLocaleString()}\nEnter your MTN payment phone number:`
    );

    if (!phoneNumber) return;

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/payments/request`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + await currentUser.getIdToken()
          },
          body: JSON.stringify({ packageId, phoneNumber })
        }
      );

      const result = await response.json();

      notify(result.message || "Payment service response received.");

    } catch (error) {
      notify("Payment service is not connected yet.");
    }
  });
});

// ------------------------------------------
// ADMIN TABS
// ------------------------------------------

function selectAdminTab(tab) {
  adminTab = tab;

  $("movie-fields")?.classList.toggle("hidden", tab !== "movie");
  $("radio-fields")?.classList.toggle("hidden", tab !== "radio");
  $("live-fields")?.classList.toggle("hidden", tab !== "live");

  document.querySelectorAll("[data-admin-tab]").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.adminTab === tab
    );
  });
}

document.querySelectorAll("[data-admin-tab]").forEach(button => {
  button.addEventListener("click", () => {
    selectAdminTab(button.dataset.adminTab);
  });
});

// ------------------------------------------
// ADMIN CONTENT PUBLISHING
// ------------------------------------------

$("content-form")?.addEventListener("submit", async event => {
  event.preventDefault();

  if (!currentUser || !isAdmin) {
    setMessage("admin-message", "Administrator permission required.");
    return;
  }

  const button = $("content-form").querySelector(
    'button[type="submit"]'
  );

  button.disabled = true;
  setMessage("admin-message", "Saving content...");

  try {
    let data;
    let destination;

    if (adminTab === "movie") {
      const type = $("content-type").value;

      data = {
        title: $("content-title").value.trim(),
        description: $("content-description").value.trim(),
        poster: $("content-poster").value.trim(),
        streamUrl: $("content-stream").value.trim(),
        category: $("content-category").value.trim(),
        published: $("content-published").checked,
        createdAt: serverTimestamp()
      };

      if (!data.title || !data.streamUrl) {
        throw new Error("Enter a title and authorised stream URL.");
      }

      destination = type === "series" ? "series" : "movies";

    } else if (adminTab === "radio") {
      data = {
        title: $("radio-title").value.trim(),
        frequency: $("radio-frequency").value.trim(),
        location: $("radio-location").value.trim(),
        logo: $("radio-logo").value.trim(),
        streamUrl: $("radio-stream").value.trim(),
        published: $("content-published").checked,
        createdAt: serverTimestamp()
      };

      if (!data.title) throw new Error("Enter a station name.");
      destination = "radioStations";

    } else {
      data = {
        title: $("live-title").value.trim(),
        location: $("live-location").value.trim(),
        logo: $("live-logo").value.trim(),
        streamUrl: $("live-stream").value.trim(),
        published: $("content-published").checked,
        createdAt: serverTimestamp()
      };

      if (!data.title || !data.streamUrl) {
        throw new Error("Enter a channel name and stream URL.");
      }

      destination = "liveChannels";
    }

    await addDoc(collection(db, destination), data);

    $("content-form").reset();
    setMessage("admin-message", "Content saved successfully.");

    await loadCatalogue();

  } catch (error) {
    console.error(error);
    setMessage("admin-message", error.message || "Unable to save content.");
  } finally {
    button.disabled = false;
  }
});

// ------------------------------------------
// FOOTER YEAR
// ------------------------------------------

if ($("year")) {
  $("year").textContent = new Date().getFullYear();
}

// ------------------------------------------
// INITIAL PAGE
// ------------------------------------------

showPage("home");
selectAdminTab("movie");

console.log("ZAVI TV application initialized.");
