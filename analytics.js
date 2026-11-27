/* =====================================================
   NS CREDIT SOLUTIONS
   ANALYTICS TRACKING ENGINE
   DEMO MODE — LOCAL BROWSER STORAGE
   ===================================================== */

(() => {
  "use strict";

  const CONFIG = {
    storageKey: "ns_credit_analytics_v1",
    visitorKey: "ns_credit_visitor_id",
    sessionKey: "ns_credit_session_id",
    maxEvents: 5000,
    dashboardPage: "analytics.html"
  };

  // Do not track activity on the analytics dashboard itself.
  if (location.pathname.toLowerCase().endsWith(CONFIG.dashboardPage)) {
    return;
  }

  const now = () => new Date().toISOString();

  function createId() {
    return (
      Date.now().toString(36) +
      Math.random().toString(36).slice(2, 10)
    );
  }

  function getOrCreate(key) {
    let value = sessionStorage.getItem(key);

    if (key === CONFIG.visitorKey) {
      value = localStorage.getItem(key);
      if (!value) {
        value = createId();
        localStorage.setItem(key, value);
      }
      return value;
    }

    if (!value) {
      value = createId();
      sessionStorage.setItem(key, value);
    }

    return value;
  }

  function readDatabase() {
    try {
      const saved = localStorage.getItem(CONFIG.storageKey);
      return saved ? JSON.parse(saved) : { events: [] };
    } catch {
      return { events: [] };
    }
  }

  function saveDatabase(database) {
    try {
      localStorage.setItem(
        CONFIG.storageKey,
        JSON.stringify(database)
      );
    } catch (error) {
      console.warn("NS Analytics: Storage unavailable.", error);
    }
  }

  const visitorId = getOrCreate(CONFIG.visitorKey);
  const sessionId = getOrCreate(CONFIG.sessionKey);

  function track(eventName, details = {}) {
    const database = readDatabase();

    const event = {
      id: createId(),
      event: eventName,
      timestamp: now(),
      page: location.pathname,
      pageTitle: document.title,
      visitorId,
      sessionId,
      device: /Mobi|Android|iPhone/i.test(navigator.userAgent)
        ? "Mobile"
        : "Desktop",
      language: navigator.language || "Unknown",
      referrer: document.referrer || "Direct",
      details
    };

    database.events.push(event);

    if (database.events.length > CONFIG.maxEvents) {
      database.events = database.events.slice(-CONFIG.maxEvents);
    }

    saveDatabase(database);

    window.dispatchEvent(
      new CustomEvent("nsAnalyticsEvent", { detail: event })
    );
  }

  // 1. Page view
  track("page_view");

  // 2. Track unique session page visit
  const sessionPagesKey = "ns_credit_session_pages";
  let sessionPages = [];

  try {
    sessionPages = JSON.parse(
      sessionStorage.getItem(sessionPagesKey) || "[]"
    );
  } catch {
    sessionPages = [];
  }

  if (!sessionPages.includes(location.pathname)) {
    sessionPages.push(location.pathname);
    sessionStorage.setItem(
      sessionPagesKey,
      JSON.stringify(sessionPages)
    );
    track("unique_page_visit");
  }

  // 3. Track clicks on links and buttons
  document.addEventListener("click", (event) => {
    const target = event.target.closest(
      "a, button, [role='button'], input[type='submit']"
    );

    if (!target) return;

    const label = (
      target.innerText ||
      target.getAttribute("aria-label") ||
      target.getAttribute("title") ||
      target.value ||
      "Unnamed element"
    ).trim().slice(0, 100);

    const href = target.getAttribute("href") || "";

    track("button_click", {
      label,
      element: target.tagName.toLowerCase(),
      destination: href.slice(0, 250)
    });

    // 4. WhatsApp click tracking
    if (
      href.includes("wa.me") ||
      href.includes("whatsapp.com")
    ) {
      track("whatsapp_click", {
        label,
        destination: "WhatsApp"
      });
    }

    // 5. Phone and email click tracking
    if (href.startsWith("tel:")) {
      track("phone_click");
    }

    if (href.startsWith("mailto:")) {
      track("email_click");
    }

    // 6. External link tracking
    if (
      href.startsWith("http") &&
      !href.includes(location.hostname)
    ) {
      track("external_link_click", {
        label,
        destination: href.slice(0, 250)
      });
    }
  });

  // 7. Form interaction tracking — never store entered personal data
  document.addEventListener("submit", (event) => {
    const form = event.target;

    track("form_submit", {
      formId: form.id || "unnamed-form",
      formName: form.getAttribute("name") || "Unnamed form"
    });
  });

  // 8. Track form starts
  document.addEventListener("focusin", (event) => {
    const form = event.target.closest("form");
    if (!form) return;

    const formKey = "ns_form_started_" + (form.id || "default");

    if (!sessionStorage.getItem(formKey)) {
      sessionStorage.setItem(formKey, "true");
      track("form_start", {
        formId: form.id || "unnamed-form"
      });
    }
  });

  // 9. Track scroll depth
  let scrollMarks = [25, 50, 75, 90];
  let reachedMarks = [];

  window.addEventListener("scroll", () => {
    const scrollable =
      document.documentElement.scrollHeight - window.innerHeight;

    if (scrollable <= 0) return;

    const percent = Math.round(
      (window.scrollY / scrollable) * 100
    );

    scrollMarks.forEach((mark) => {
      if (percent >= mark && !reachedMarks.includes(mark)) {
        reachedMarks.push(mark);
        track("scroll_depth", { percent: mark });
      }
    });
  }, { passive: true });

  // 10. Track outbound WhatsApp handoff and page exit
  window.addEventListener("pagehide", () => {
    track("page_exit");
  });

  // Public tracking method for future custom events
  window.NSAnalytics = {
    track,
    getEvents() {
      return readDatabase().events;
    },
    clearDemoData() {
      localStorage.removeItem(CONFIG.storageKey);
    }
  };

  console.log(
    "%cNS CREDIT ANALYTICS — DEMO ACTIVE",
    "color:#b8955b;font-weight:bold;font-size:13px;"
  );

})();
