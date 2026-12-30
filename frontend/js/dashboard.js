import {
  initialize,
  inventory,
  inventoryToday,
  login,
  logout,
  saveAsset,
  archiveAsset,
} from "./cloud.js";
import { report } from "./report.js";
const $ = (selector) => document.querySelector(selector);
const titles = {
  dashboard: "Overview",
  assets: "All assets",
  expired: "Expired",
  expiring: "Expiring soon",
};
const categories = ["Laptop", "Desktop", "Printer", "Network Device"];
const statuses = ["Active", "Maintenance", "Expired"];
const editor = $("#editor"),
  modal = $("dialog");
let data = [],
  user,
  shown = [],
  editing;
function el(tag, text, cls) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS(svg.namespaceURI, "use");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "#" + name);
  svg.append(use);
  return svg;
}
$(".logo").append($("#brand").content.cloneNode(true));
for (const link of document.querySelectorAll("h2 a"))
  link.append(icon("arrow"));

const nav = $("nav");
const indicator = $("#indicator");
function alignIndicator() {
  const link = nav.querySelector("[aria-current]");
  if (!link || !link.offsetWidth) return;
  indicator.style.transform =
    "translateX(" + link.offsetLeft + "px) scaleX(" + link.offsetWidth + ")";
}
const observer = new ResizeObserver(alignIndicator);
for (const link of nav.querySelectorAll("a")) observer.observe(link);
observer.observe(nav);

let currentPage;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let entrances = [];
function stopEntrances() {
  for (const effect of entrances) effect.cancel();
  entrances = [];
}
reducedMotion.addEventListener("change", stopEntrances);
function enterView(home) {
  stopEntrances();
  if (reducedMotion.matches) return;
  const ease = getComputedStyle(document.documentElement)
    .getPropertyValue("--ease")
    .trim();
  const reveal = (node, delay = 0) =>
    entrances.push(
      node.animate(
        [
          { opacity: 0, transform: "translateY(7px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        { duration: 220, easing: ease, delay, fill: "backwards" },
      ),
    );
  reveal($("main"));
  if (!home) return;
  for (const [selector, delay] of [
    ["#metrics a", 0],
    ["tbody tr", 60],
    [".charts article", 140],
  ]) {
    document
      .querySelectorAll(selector)
      .forEach((node, i) => reveal(node, delay + 28 * i));
  }
}

const toast = $("#toast");
let toastTimer;
function notify(message) {
  clearTimeout(toastTimer);
  toast.replaceChildren(icon("check"), document.createTextNode(message));
  toast.classList.add("visible");
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2800);
}
function signedIn(on) {
  $("#shell").hidden = !on;
  $("#signin").hidden = on;
  if (!on) {
    document.title = "Sign in - IT Asset Tracker";
    stopEntrances();
    currentPage = null;
    clearTimeout(toastTimer);
    toast.classList.remove("visible");
    toast.replaceChildren();
    $("#notice").textContent = "";
    $("#login [role=alert]").textContent = "";
    indicator.style.removeProperty("transform");
    user = null;
    data = [];
    shown = [];
    modal.close();
    $("tbody").replaceChildren();
  }
}
async function load() {
  const result = await inventory();
  data = result.data;
  user = result.user;
  $("#profile").textContent = $("#profile").title = user.username;
  $("#role").textContent = user.role === "Admin" ? "Administrator" : "IT staff";
  signedIn(true);
  render();
}
function options(select, values, current) {
  select.replaceChildren(
    ...[...new Set([...values, current])]
      .filter(Boolean)
      .map((v) => new Option(v, v)),
  );
  if (current) select.value = current;
}
function syncExpiryStatus() {
  const { expiry_date, status } = editor.elements;
  const past = !!expiry_date.value && expiry_date.value < inventoryToday();
  const active = status.querySelector('option[value="Active"]');
  if (past && status.value === "Active") status.value = "Expired";
  active.disabled = past;
  $("#expiry-hint").hidden = !past;
}
editor.elements.expiry_date.oninput = syncExpiryStatus;
editor.elements.status.onfocus = syncExpiryStatus;
function edit(asset) {
  editing = asset?.id;
  editor.reset();
  $("#formTitle").textContent = editing ? "Edit asset" : "Add asset";
  $("#archive").hidden = !editing || user.role !== "Admin";
  $("#editor p").textContent = "";
  options(editor.elements.category, categories, asset?.category);
  options(editor.elements.status, statuses, asset?.status);
  if (asset)
    for (const k of Object.keys(asset))
      if (editor.elements[k]) editor.elements[k].value = asset[k];
  syncExpiryStatus();
  modal.showModal();
}
const fmt = (s) =>
  new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
function render() {
  const hash = location.hash.slice(1);
  if (hash === "active") {
    history.replaceState(null, "", "#assets");
    document.getElementById("filter").value = "Active";
    return render();
  }
  const page = Object.hasOwn(titles, hash) ? hash : "dashboard";
  const home = page === "dashboard";
  $("#heading").textContent = titles[page];
  document.title = titles[page] + " - IT Asset Tracker";
  const emptyHome = home && !data.length;
  $("main").classList.toggle("empty-home", emptyHome);
  $(".charts").hidden = !home || !data.length;
  $(".register h2").hidden = emptyHome;
  if (emptyHome) {
    $("#heading").textContent = "Your inventory is empty.";
    $("#empty").hidden = true;
  }
  document.querySelectorAll("nav a").forEach((a) => {
    if (a.hash === "#" + page) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  alignIndicator();
  $("#overview").hidden = !home || emptyHome;
  $("#more").hidden = !home;
  $("#filters").hidden = home;
  const today = inventoryToday();
  const end = new Date(today);
  const day = end.getUTCDate();
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() + 2, 0);
  end.setUTCDate(Math.min(day, end.getUTCDate()));
  const cutoff = end.toISOString().slice(0, 10);
  const expired = (a) => a.status === "Expired" || a.expiry_date < today;
  const soon = (a) => !expired(a) && a.expiry_date <= cutoff;
  const upcoming = data
    .filter(soon)
    .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));
  const overdue = data.filter(expired);
  const counts = [
    data.length,
    data.filter((a) => !expired(a) && a.status === "Active").length,
    upcoming.length,
    overdue.length,
  ];
  $("#metrics").replaceChildren(
    ...counts.map((n, i) => {
      const card = el("a", "");
      card.href = "#" + ["assets", "active", "expiring", "expired"][i];
      card.append(
        icon(["box", "check", "clock", "alert"][i]),
        el("span", ["Total assets", "Active", "Expiring soon", "Expired"][i]),
        el("strong", n),
        icon("arrow"),
      );
      return card;
    }),
  );
  $("#legend").replaceChildren(
    ...categories.map((name) => {
      const count = data.filter((a) => a.category === name).length;
      const line = el("div", name);
      const track = el("span", "");
      const fill = el("i", "");
      fill.style.width = (count / Math.max(data.length, 1)) * 100 + "%";
      track.append(fill);
      line.append(track, el("b", count));
      return line;
    }),
  );
  $("#queue").replaceChildren(
    ...upcoming.slice(0, 3).map((a) => {
      const line = el("button", a.asset_number);
      line.append(el("span", fmt(a.expiry_date)));
      line.onclick = () => edit(a);
      return line;
    }),
  );
  if (!upcoming.length)
    $("#queue").append(el("p", "No assets expire in the next month."));
  const q = $("#search").value.trim().toLowerCase();
  const status = $("#filter").value;
  shown = home
    ? data.slice(0, 5)
    : { assets: data, expiring: upcoming, expired: overdue }[page].filter(
        (a) =>
          (!status || status === (expired(a) ? "Expired" : a.status)) &&
          [a.asset_number, a.category, a.user_owned].some((v) =>
            v.toLowerCase().includes(q),
          ),
      );
  $("#listTitle").textContent = home
    ? "Recently added"
    : "Inventory (" + shown.length + ")";
  $("tbody").replaceChildren(
    ...shown.map((a) => {
      const row = el("tr", "");
      for (const v of [
        a.asset_number,
        a.category,
        a.user_owned,
        fmt(a.expiry_date),
      ])
        row.append(el("td", v));
      const state = el("td", ""),
        action = el("td", ""),
        button = el("button", "Edit");
      state.append(
        el(
          "span",
          expired(a) ? "Expired" : a.status,
          expired(a)
            ? "badge expired"
            : a.status === "Maintenance"
              ? "badge maintenance"
              : "badge",
        ),
      );
      button.prepend(icon("pencil"));
      button.setAttribute("aria-label", "Edit " + a.asset_number);
      button.onclick = () => edit(a);
      action.append(button);
      row.append(state, action);
      Array.from(row.cells).forEach(
        (cell, i) =>
          (cell.dataset.label = document.querySelectorAll("th")[i].textContent),
      );
      return row;
    }),
  );

  const empty = $("#empty");
  $(".scroll").hidden = !shown.length;
  empty.hidden = emptyHome || !!shown.length;
  if (!empty.hidden) {
    const filtered = !!(q || status);
    let title = "Your inventory is empty.";
    let hint = "Add an asset to start tracking it here.";
    if (filtered) {
      title = "No matching assets";
      hint = "Try another search or clear your filters.";
    } else if (page === "expired") {
      title = "No expired assets";
      hint = "Assets will appear here when they expire.";
    } else if (page === "expiring") {
      title = "No upcoming expiries";
      hint = "Nothing expires in the next month.";
    }
    empty.replaceChildren(
      icon(filtered ? "box" : "clock"),
      el("strong", title),
      el("p", hint),
    );
    if (filtered) {
      const clear = el("button", "Clear filters");
      clear.onclick = () => {
        $("#search").value = $("#filter").value = "";
        render();
        $("#search").focus();
      };
      empty.append(clear);
    }
  }
  if (currentPage !== page) {
    currentPage = page;
    enterView(home && !emptyHome);
  }
  $("#doc").disabled = $("#pdf").disabled = !shown.length;
}
for (const v of statuses) $("#filter").add(new Option(v, v));
$("#filter").onchange = $("#search").oninput = render;
window.onhashchange = () => {
  $("#search").value = $("#filter").value = "";
  if (user) render();
  if (location.hash === "#details" && user) edit();
};
$("#add").onclick = () => edit();
$("#cancel").onclick = () => modal.close();
async function save(archive) {
  const submit = $("#editor .primary");
  if (submit.disabled) return;
  const message = archive
    ? "Asset archived"
    : editing
      ? "Asset updated"
      : "Asset added";
  submit.disabled = $("#archive").disabled = true;
  try {
    if (archive) await archiveAsset(editing);
    else await saveAsset(editing, Object.fromEntries(new FormData(editor)));
    modal.close();
    notify(message);
    $("#notice").textContent = "";
    try {
      await load();
    } catch {
      $("#notice").textContent = "Saved. Reload to refresh the inventory.";
    }
  } catch (e) {
    syncExpiryStatus();
    $("#editor p").textContent = e.message;
  } finally {
    submit.disabled = $("#archive").disabled = false;
  }
}
editor.onsubmit = (e) => {
  e.preventDefault();
  save(false);
};
$("#archive").onclick = () => {
  if (confirm("Archive this asset and remove it from inventory?")) save(true);
};
$("#pdf").onclick = () => window.print();
$("#doc").onclick = async () => {
  try {
    const file = await report(shown);
    const link = el("a", "");
    link.href = URL.createObjectURL(file);
    link.download = "IT_Asset_Report.docx";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  } catch (e) {
    $("#notice").textContent = e.message;
  }
};
const password = $("#password");
function showPassword(visible) {
  password.type = visible ? "text" : "password";
  $("#reveal").setAttribute(
    "aria-label",
    visible ? "Hide password" : "Show password",
  );
}
$("#reveal").onclick = () => showPassword(password.type === "password");
$("#login").oninput = () => {
  $("#login p[role]").textContent = "";
};
$("#login").onsubmit = async (e) => {
  e.preventDefault();
  const submit = $("#login .primary");
  if (submit.disabled) return;
  submit.disabled = true;
  submit.setAttribute("aria-busy", "true");
  submit.querySelector("span").textContent = "Signing in...";
  showPassword(false);
  try {
    $("#login p[role]").textContent = "";
    await login(
      e.target.elements.email.value,
      e.target.elements.password.value,
    );
    e.target.reset();
    await load();
  } catch (err) {
    $("#login p[role]").textContent = err.message;
  } finally {
    submit.disabled = false;
    submit.removeAttribute("aria-busy");
    submit.querySelector("span").textContent = "Sign in";
  }
};
$("#logout").onclick = async () => {
  try {
    await logout();
    signedIn(false);
    location.hash = "";
  } catch (err) {
    $("#notice").textContent = err.message;
  }
};
initialize()
  .then((ready) => (ready ? load() : signedIn(false)))
  .catch((err) => {
    signedIn(false);
    if (err.message !== "Please sign in.")
      $("#login p[role]").textContent = err.message;
  });
