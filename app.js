// Подключите ваши ключи Supabase при необходимости:
// const SUPABASE_URL = "https://YOUR_PROJECT.supabase.co";
// const SUPABASE_ANON_KEY = "YOUR_ANON_KEY";

const initialVisitors = [
  {
    ipv4: "109.81.160.192",
    ipv6: "2a00:1450:4001:825::200e",
    ipv6_prefix: "2a00:1450:4001::/48",
    browser: "Chrome"
  },
  {
    ipv4: "109.81.160.192",
    ipv6: null,
    ipv6_prefix: null,
    browser: "Samsung Browser"
  },
  {
    ipv4: "93.184.216.34",
    ipv6: "2606:2800:220:1:248:1893:25c8:1946",
    ipv6_prefix: "2606:2800:220::/48",
    browser: "Safari"
  }
];

function detectBrowser(ua = navigator.userAgent) {
  if (/Edg\//i.test(ua)) return "Edge";
  if (/SamsungBrowser/i.test(ua)) return "Samsung Browser";
  if (/OPR\//i.test(ua) || /Opera/i.test(ua)) return "Opera";
  if (/Firefox\//i.test(ua)) return "Firefox";
  if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) return "Chrome";
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return "Safari";
  return "Other";
}

function computeIpv6Prefix(ipv6) {
  if (!ipv6 || !ipv6.includes(":")) return null;
  const parts = ipv6.split(":").filter(Boolean);
  return `${parts.slice(0, 3).join(":")}::/48`;
}

function renderVisitors(rows) {
  const tbody = document.getElementById("visitorsBody");
  tbody.innerHTML = "";

  for (const row of rows) {
    const tr = document.createElement("tr");
    const cells = [row.ipv4, row.ipv6, row.ipv6_prefix, row.browser];
    for (const val of cells) {
      const td = document.createElement("td");
      if (val === null || val === undefined || val === "") {
        td.textContent = "NULL";
        td.className = "null-val";
      } else {
        td.textContent = val;
      }
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }

  document.getElementById("totalVisitors").textContent = String(rows.length);
  document.getElementById("ipv6Count").textContent = String(
    rows.filter((r) => Boolean(r.ipv6)).length
  );
  document.getElementById("ipv4OnlyCount").textContent = String(
    rows.filter((r) => Boolean(r.ipv4) && !r.ipv6).length
  );
  document.getElementById("browserCount").textContent = String(
    new Set(rows.map((r) => r.browser).filter(Boolean)).size
  );
}

async function checkCurrentNetwork() {
  const badge = document.getElementById("statusBadge");
  badge.textContent = "Проверка IPv4 / IPv6...";

  let ipv4 = null;
  let ipv6 = null;

  try {
    const res4 = await fetch("https://api.ipify.org?format=json");
    if (res4.ok) {
      const data4 = await res4.json();
      ipv4 = data4.ip || null;
    }
  } catch (_) {}

  try {
    const res6 = await fetch("https://api64.ipify.org?format=json");
    if (res6.ok) {
      const data6 = await res6.json();
      if (data6.ip && data6.ip.includes(":")) {
        ipv6 = data6.ip;
      }
    }
  } catch (_) {}

  const currentRow = {
    ipv4,
    ipv6,
    ipv6_prefix: computeIpv6Prefix(ipv6),
    browser: detectBrowser()
  };

  renderVisitors([currentRow, ...initialVisitors]);
  badge.textContent = ipv6 ? "IPv6 обнаружен" : "IPv6 не получен (только IPv4)";
}

document.getElementById("refreshBtn").addEventListener("click", () => {
  renderVisitors(initialVisitors);
  document.getElementById("statusBadge").textContent = "Демо-режим";
});

document.getElementById("testPingBtn").addEventListener("click", checkCurrentNetwork);

renderVisitors(initialVisitors);
