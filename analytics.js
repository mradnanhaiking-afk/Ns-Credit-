
(() => {
  "use strict";

  const STORAGE_KEY = "nsCreditAnalyticsV1";
  const VISITOR_KEY = "nsCreditVisitorV1";
  const DEMO_LIVE_KEY = "nsCreditDemoLiveV1";

  const today = () => new Date().toISOString().slice(0, 10);

  function getDevice() {
    const ua = navigator.userAgent || "";
    if (/ipad|tablet|playbook|silk/i.test(ua) ||
        (/android/i.test(ua) && !/mobile/i.test(ua))) return "Tablet";
    if (/mobile|iphone|ipod|android/i.test(ua)) return "Mobile";
    return "Desktop";
  }

  function getVisitorId() {
    let id = localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = "visitor-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  }

  function readData() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (data && Array.isArray(data.events)) return data;
    } catch (error) {}
    return { events: [] };
  }

  function saveData(data) {
    try {
      // Keep the most recent 5,000 events in this browser.
      data.events = data.events.slice(-5000);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (error) {
      console.warn("NS Analytics: local storage unavailable.", error);
    }
  }

  function recordEvent(type, details = {}) {
    const data = readData();
    data.events.push({
      type,
      page: location.pathname.split("/").pop() || "index.html",
      title: document.title || "Untitled page",
      date: today(),
      timestamp: Date.now(),
      visitor: getVisitorId(),
      device: getDevice(),
      details
    });
    saveData(data);
  }

  function setupTracking() {
    const page = location.pathname.split("/").pop() || "index.html";

    // Do not count visits to the analytics dashboard itself.
    if (page !== "analytics.html") {
      recordEvent("page_view");
    }

    document.addEventListener("click", event => {
      const link = event.target.closest("a, button");
      if (!link) return;

      const href = (link.getAttribute("href") || "").toLowerCase();
      const label = (link.innerText || link.getAttribute("aria-label") || "")
        .trim().slice(0, 100);

      if (href.includes("wa.me") || href.includes("whatsapp")) {
        recordEvent("whatsapp_click", { label });
      } else if (href.startsWith("tel:")) {
        recordEvent("call_click", { label });
      } else if (href.startsWith("mailto:")) {
        recordEvent("email_click", { label });
      }
    });

    document.addEventListener("submit", event => {
      if (event.target.matches("form")) {
        recordEvent("form_submit", {
          formId: event.target.id || "unnamed-form"
        });
      }
    });
  }

  function getEventsInRange(events, range) {
    if (range === "all") return events;
    const days = Number(range) || 30;
    const cutoff = Date.now() - days * 86400000;
    return events.filter(item => item.timestamp >= cutoff);
  }

  function countType(events, type) {
    return events.filter(item => item.type === type).length;
  }

  function setText(id, value) {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  function renderDashboard() {
    const rangeEl = document.getElementById("dateRange");
    if (!rangeEl) return;

    const data = readData();
    const range = rangeEl.value;
    const events = getEventsInRange(data.events, range);
    const pageViews = events.filter(e => e.type === "page_view");
    const visitorIds = new Set(pageViews.map(e => e.visitor));
    const interactions = events.filter(e => e.type.endsWith("_click"));
    const enquiries = countType(events, "form_submit");

    setText("pageViews", pageViews.length.toLocaleString());
    setText("uniqueVisitors", visitorIds.size.toLocaleString());
    setText("interactions", interactions.length.toLocaleString());
    setText("enquiries", enquiries.toLocaleString());

    setText("whatsappClicks", countType(events, "whatsapp_click"));
    setText("callClicks", countType(events, "call_click"));
    setText("emailClicks", countType(events, "email_click"));
    setText("formEvents", enquiries);

    const devices = { Mobile: 0, Desktop: 0, Tablet: 0 };
    pageViews.forEach(event => {
      if (devices[event.device] !== undefined) devices[event.device]++;
    });

    const totalDevices = pageViews.length || 1;
    ["Mobile", "Desktop", "Tablet"].forEach(device => {
      const key = device.toLowerCase();
      const count = devices[device];
      setText(key + "Count", count);
      const bar = document.getElementById(key + "Bar");
      if (bar) bar.style.width = (count / totalDevices * 100) + "%";
    });

    renderPageList(pageViews);
    renderTrafficChart(pageViews, range);
    renderDemoLive();
  }

  function renderPageList(events) {
    const container = document.getElementById("pageList");
    if (!container) return;

    const counts = {};
    events.forEach(event => {
      const page = event.page || "Unknown page";
      counts[page] = (counts[page] || 0) + 1;
    });

    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);

    if (!sorted.length) {
      container.innerHTML =
        '<div class="table-row"><span>No page activity recorded yet.</span><strong>0</strong></div>';
      return;
    }

    container.innerHTML = sorted.map(([page, count]) => `
      <div class="table-row">
        <span>${escapeHTML(page)}</span>
        <strong>${count.toLocaleString()}</strong>
      </div>
    `).join("");
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[char]);
  }

  function renderTrafficChart(events, range) {
    const canvas = document.getElementById("trafficChart");
    const empty = document.getElementById("trafficEmpty");
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    const width = canvas.clientWidth || 600;
    const height = canvas.clientHeight || 210;
    const ratio = window.devicePixelRatio || 1;

    canvas.width = width * ratio;
    canvas.height = height * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);

    if (!events.length) {
      if (empty) empty.style.display = "block";
      return;
    }
    if (empty) empty.style.display = "none";

    let days = range === "all" ? 30 : Number(range);
    days = Math.min(days || 30, 90);

    const labels = [];
    const values = [];
    const now = new Date();

    for (let i = days - 1; i >= 0; i--) {
      const date = new Date(now);
      date.setDate(now.getDate() - i);
      const key = date.toISOString().slice(0, 10);
      labels.push(key);
      values.push(events.filter(e => e.date === key).length);
    }

    const max = Math.max(1, ...values);
    const left = 32, right = 12, top = 12, bottom = 29;
    const chartW = width - left - right;
    const chartH = height - top - bottom;

    ctx.font = "10px DM Sans";
    ctx.strokeStyle = "#edf0f3";
    ctx.fillStyle = "#98a2ad";
    ctx.lineWidth = 1;

    for (let i = 0; i <= 3; i++) {
      const y = top + chartH * i / 3;
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(width - right, y);
      ctx.stroke();
      ctx.fillText(Math.round(max * (1 - i / 3)), 3, y + 3);
    }

    const points = values.map((value, i) => ({
      x: left + (values.length === 1 ? chartW / 2 : chartW * i / (values.length - 1)),
      y: top + chartH - (value / max) * chartH
    }));

    // Gold gradient area
    if (points.length) {
      ctx.beginPath();
      ctx.moveTo(points[0].x, top + chartH);
      points.forEach(p => ctx.lineTo(p.x, p.y));
      ctx.lineTo(points[points.length - 1].x, top + chartH);
      ctx.closePath();

      const gradient = ctx.createLinearGradient(0, top, 0, height);
      gradient.addColorStop(0, "rgba(214,179,106,.28)");
      gradient.addColorStop(1, "rgba(214,179,106,0)");
      ctx.fillStyle = gradient;
      ctx.fill();
    }

    // Line
    ctx.beginPath();
    points.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.strokeStyle = "#c39b50";
    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    ctx.stroke();

    // Date labels
    ctx.fillStyle = "#98a2ad";
    ctx.font = "9px DM Sans";
    const step = Math.max(1, Math.ceil(labels.length / 6));
    labels.forEach((label, i) => {
      if (i % step === 0 || i === labels.length - 1) {
        const x = points[i].x;
        ctx.fillText(label.slice(5), Math.max(left, x - 13), height - 7);
      }
    });
  }

  function renderDemoLive() {
    const el = document.getElementById("demoLive");
    if (!el) return;

    let value = Number(sessionStorage.getItem(DEMO_LIVE_KEY));
    if (!value) {
      value = 18;
      sessionStorage.setItem(DEMO_LIVE_KEY, String(value));
    }
    el.textContent = value;
  }

  function setupDashboard() {
    const range = document.getElementById("dateRange");
    if (!range) return;

    range.addEventListener("change", renderDashboard);

    const refresh = document.getElementById("refreshBtn");
    if (refresh) refresh.addEventListener("click", renderDashboard);

    const menuBtn = document.getElementById("menuBtn");
    const sidebar = document.getElementById("sidebar");
    if (menuBtn && sidebar) {
      menuBtn.addEventListener("click", () => sidebar.classList.toggle("open"));
    }

    document.querySelectorAll(".side-link").forEach(link => {
      link.addEventListener("click", () => {
        if (sidebar) sidebar.classList.remove("open");
      });
    });

    renderDashboard();
    window.addEventListener("resize", () => renderDashboard());
  }

  function start() {
    setupTracking();
    setupDashboard();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }

  // Optional global method for future integrations and testing.
  window.NSCreditAnalytics = {
    track: recordEvent,
    getData: readData
  };
})();
