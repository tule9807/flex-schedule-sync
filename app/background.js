"use strict";
importScripts("core.js", "importers.js", "connect.js");
// Địa chỉ GitHub Pages chính thức và các tên miền tùy chỉnh được phép ghép tiện ích
const OFFICIAL_SITE = "https://tule9807.github.io/flex-schedule-sync";
const CUSTOM_ORIGINS = [];
function dashboard(url) {
  try {
    const u = new URL(url);
    const localHost =
      u.protocol === "http:" &&
      (u.hostname === "127.0.0.1" || u.hostname === "localhost");
    const custom = CUSTOM_ORIGINS.includes(u.origin);
    if (localHost || custom) {
      if (!["/", "/index.html"].includes(u.pathname)) return "";
      return u.origin;
    }
    const clean = u.origin + u.pathname;
    if (
      clean === OFFICIAL_SITE ||
      clean === OFFICIAL_SITE + "/" ||
      clean === OFFICIAL_SITE + "/index.html"
    )
      return OFFICIAL_SITE;
    return "";
  } catch {
    return "";
  }
}
const siteKey = (site) => "site:" + site;
const sourceKey = (site, id) => "source:" + JSON.stringify([site, id]);
const readStored = async (store, key) => (await store.get(key))[key];
const local = chrome.storage.local,
  session = chrome.storage.session;
const requestKey = (id) => "request:" + id;
const REMINDER_KEY = "lg:reminders";
const BG_UPDATES_KEY = "lg:bgUpdates";
const LAST_SYNC_KEY = "lg:lastSync";
const LAST_NUDGE_KEY = "lg:lastNudgeDay";
const BG_ICS_AT_KEY = "lg:bgIcsAt";
const AUTOSYNC_ALARM = "lg-autosync-check";

function ensureAutoSyncAlarm() {
  chrome.alarms.get(AUTOSYNC_ALARM, (existing) => {
    if (!existing)
      chrome.alarms.create(AUTOSYNC_ALARM, { periodInMinutes: 60 });
  });
}
chrome.runtime.onInstalled.addListener(ensureAutoSyncAlarm);
chrome.runtime.onStartup.addListener(ensureAutoSyncAlarm);
ensureAutoSyncAlarm();

async function pruneUnusedOrigins(urls) {
  const candidates = (urls || []).filter((u) => LG.safeUrl(u));
  if (!candidates.length) return;
  const entries = await local.get(null);
  const used = new Set();
  for (const [k, v] of Object.entries(entries)) {
    if (k.startsWith("source:") && v?.url && LG.safeUrl(v.url))
      used.add(LGConnect.pattern(v.url));
  }
  const removed = new Set();
  for (const u of candidates) {
    const pat = LGConnect.pattern(u);
    if (!used.has(pat) && !removed.has(pat)) {
      removed.add(pat);
      await chrome.permissions.remove({ origins: [pat] }).catch(() => {});
    }
  }
}

async function openFromTab(tab) {
  const site = dashboard(tab?.url);
  if (site && !tab.incognito) {
    const marked = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () =>
        !!document.querySelector(
          'meta[name="lich-gon-app"][content="planner"]',
        ),
    });
    if (marked[0]?.result) {
      await local.set({ [siteKey(site)]: true });
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [chrome.runtime.id, site],
        func: (id, baseSite) => {
          const clean = location.origin + location.pathname;
          const ok =
            clean === baseSite ||
            clean === baseSite + "/" ||
            clean === baseSite + "/index.html";
          if (
            !ok ||
            !document.querySelector(
              'meta[name="lich-gon-app"][content="planner"]',
            )
          )
            return;
          document.documentElement.dataset.lichGonHelper = id;
          document.dispatchEvent(
            new Event("lich-gon-paired", { bubbles: true }),
          );
        },
      });
      return;
    }
  }
  const url = chrome.runtime.getURL("index.html");
  const [existing] = await chrome.tabs.query({ url });
  if (existing) {
    await chrome.tabs.update(existing.id, { active: true });
    await chrome.windows.update(existing.windowId, { focused: true });
  } else await chrome.tabs.create({ url });
}
chrome.action.onClicked.addListener(openFromTab);

function recipe(raw) {
  if (
    !raw ||
    typeof raw.id !== "string" ||
    raw.id.length > 100 ||
    !["web", "ute", "moodle", "zalo", "ics"].includes(raw.type) ||
    !LG.safeUrl(raw.url)
  )
    throw Error("Cấu hình nguồn không hợp lệ.");
  if (
    raw.type === "zalo" &&
    (new URL(raw.url).origin !== "https://chat.zalo.me" ||
      !raw.group?.trim() ||
      !/^\d{4}-\d{2}-\d{2}$/.test(raw.since))
  )
    throw Error("Nguồn Zalo cần tên nhóm và mốc bắt đầu.");
  const result = {};
  for (const key of [
    "id",
    "name",
    "url",
    "type",
    "asTasks",
    "group",
    "since",
    "switchGroup",
    "scope",
    "row",
    "body",
    "header",
    "cardRow",
    "card",
    "fixedWeb",
    "periodMap",
    "fresh",
    "map",
    "crawlLinks",
    "linkSelector",
    "linkPattern",
    "maxChildPages",
    "trustSource",
    "searchInput",
    "ephemeral",
  ])
    if (Object.hasOwn(raw, key)) result[key] = raw[key];
  return result;
}

async function syncReminders(list) {
  if (!Array.isArray(list)) return false;
  const alarms = await chrome.alarms.getAll();
  for (const a of alarms) {
    if (a.name.startsWith("lg-rem:")) await chrome.alarms.clear(a.name);
  }
  const map = {};
  const now = Date.now();
  for (const r of list.slice(0, 30)) {
    if (!r?.id || !r?.title || !Number.isFinite(r.at)) continue;
    if (r.at <= now - 60000) continue;
    const name = "lg-rem:" + String(r.id).slice(0, 120);
    map[name] = {
      title: String(r.title).slice(0, 140),
      label: String(r.label || "").slice(0, 180),
    };
    chrome.alarms.create(name, { when: Math.max(now + 1000, r.at) });
  }
  await local.set({ [REMINDER_KEY]: map });
  return true;
}

async function runAutoSyncCheck() {
  const entries = await local.get(null);
  const now = Date.now();
  const icsAt = entries[BG_ICS_AT_KEY] || {};
  const updates = entries[BG_UPDATES_KEY] || {};
  const siteHasInteractive = new Set();
  let updatesChanged = false;
  let icsAtChanged = false;

  for (const [k, src] of Object.entries(entries)) {
    if (!k.startsWith("source:") || !src?.url) continue;
    let site = "";
    try {
      site = JSON.parse(k.slice(7))[0];
    } catch {
      continue;
    }
    if (src.type !== "ics") {
      siteHasInteractive.add(site);
      continue;
    }
    const lastBg = icsAt[k] || 0;
    if (now - lastBg < 6 * 3600000) continue;
    try {
      const batch = await LGConnect.read(src, new Date(0).toISOString());
      updates[site] = updates[site] || [];
      updates[site] = updates[site].filter((x) => x.sourceId !== src.id);
      updates[site].push({
        sourceId: src.id,
        items: batch.items,
        notes: batch.notes,
        at: new Date(now).toISOString(),
      });
      icsAt[k] = now;
      updatesChanged = true;
      icsAtChanged = true;
    } catch {
      /* Ignore transient offline/server errors in background ICS sync. */
    }
  }
  if (updatesChanged) await local.set({ [BG_UPDATES_KEY]: updates });
  if (icsAtChanged) await local.set({ [BG_ICS_AT_KEY]: icsAt });

  // 48-hour sync nudge during daytime (08:00-21:00), max once per day.
  const hour = new Date(now).getHours();
  const todayKey = LG.day(new Date(now));
  const lastSync = entries[LAST_SYNC_KEY] || {};
  const lastNudge = entries[LAST_NUDGE_KEY] || "";
  if (hour >= 8 && hour <= 21 && lastNudge !== todayKey) {
    for (const site of siteHasInteractive) {
      const last = lastSync[site] || 0;
      if (last > 0 && now - last >= 48 * 3600000) {
        await local.set({ [LAST_NUDGE_KEY]: todayKey });
        chrome.notifications.create("lg-nudge-" + todayKey, {
          type: "basic",
          iconUrl: chrome.runtime.getURL("app/assets/icon-128.png"),
          title: "Lịch Gọn · Nhắc cập nhật lịch",
          message:
            "Đã hơn 2 ngày chưa đồng bộ Zalo/web học tập. Bấm để cập nhật kẻo trôi cửa sổ 72 giờ.",
          priority: 1,
        });
        break;
      }
    }
  }
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm?.name === AUTOSYNC_ALARM) {
    await runAutoSyncCheck();
    return;
  }
  if (!alarm?.name?.startsWith("lg-rem:")) return;
  const map = (await readStored(local, REMINDER_KEY)) || {};
  const info = map[alarm.name];
  if (!info) return;
  chrome.notifications.create(alarm.name, {
    type: "basic",
    iconUrl: chrome.runtime.getURL("app/assets/icon-128.png"),
    title: info.title,
    message: info.label || "Đến giờ trong Lịch Gọn",
    priority: 2,
  });
});

chrome.notifications.onClicked.addListener(async (notifId) => {
  chrome.notifications.clear(notifId).catch(() => {});
  const entries = await local.get(null);
  const sites = Object.keys(entries)
    .filter((k) => k.startsWith("site:") && entries[k])
    .map((k) => k.slice(5));
  for (const site of sites) {
    const tabs = await chrome.tabs.query({ url: new URL(site).origin + "/*" });
    const match = tabs.find((t) => dashboard(t.url) === site);
    if (match) {
      await chrome.tabs.update(match.id, { active: true });
      await chrome.windows.update(match.windowId, { focused: true });
      return;
    }
  }
  const url = chrome.runtime.getURL("index.html");
  const [existing] = await chrome.tabs.query({ url });
  if (existing) {
    await chrome.tabs.update(existing.id, { active: true });
    await chrome.windows.update(existing.windowId, { focused: true });
  } else await chrome.tabs.create({ url });
});

async function external(msg, sender) {
  const site = dashboard(sender.url);
  if (
    msg?.protocol !== "lich-gon/2" ||
    !site ||
    sender.frameId !== 0 ||
    sender.tab?.incognito ||
    !(await readStored(local, siteKey(site)))
  )
    throw Error("Chọn biểu tượng Lịch Gọn trên trang này để ghép tiện ích.");
  if (msg.action === "hello") return true;
  if (msg.action === "disconnect") {
    const entries = await local.get(null);
    const prefix = "source:[" + JSON.stringify(site) + ",";
    const dropKeys = [];
    const dropUrls = [];
    for (const [k, v] of Object.entries(entries)) {
      if (k.startsWith(prefix)) {
        dropKeys.push(k);
        if (v?.url) dropUrls.push(v.url);
      }
    }
    await local.remove([siteKey(site), ...dropKeys]);
    await pruneUnusedOrigins(dropUrls);
    return true;
  }
  if (msg.action === "sync-reminders") {
    ensureAutoSyncAlarm();
    return syncReminders(msg.reminders);
  }
  if (msg.action === "mark-synced") {
    ensureAutoSyncAlarm();
    const map = (await readStored(local, LAST_SYNC_KEY)) || {};
    map[site] = Date.now();
    await local.set({ [LAST_SYNC_KEY]: map });
    return true;
  }
  if (msg.action === "pull-bg-updates") {
    const all = (await readStored(local, BG_UPDATES_KEY)) || {};
    const list = all[site] || [];
    if (list.length) {
      delete all[site];
      await local.set({ [BG_UPDATES_KEY]: all });
    }
    return list;
  }
  if (msg.action === "list-zalo") {
    return LGConnect.listZaloGroups();
  }
  if (msg.action === "pick") {
    const url = LG.safeUrl(msg.url);
    if (!url) throw Error("Nhập địa chỉ http(s) hợp lệ trước khi chọn vùng.");
    return LGConnect.pick(url);
  }
  if (msg.action === "grant" || msg.action === "grant-batch") {
    const srcs =
      msg.action === "grant-batch"
        ? (Array.isArray(msg.sources) ? msg.sources : []).slice(0, 30).map(recipe)
        : [recipe(msg.source)];
    if (!srcs.length) throw Error("Danh sách nguồn cần cấp quyền đang trống.");
    const firstOrigin = LGConnect.pattern(srcs[0].url);
    if (srcs.some((s) => LGConnect.pattern(s.url) !== firstOrigin))
      throw Error("Các nguồn duyệt hàng loạt phải thuộc cùng một tên miền.");
    if (srcs.length === 1) {
      const src = srcs[0];
      const saved = await readStored(local, sourceKey(site, src.id));
      if (
        !src.ephemeral &&
        JSON.stringify(src) === JSON.stringify(saved) &&
        (await chrome.permissions.contains({ origins: [firstOrigin] }))
      )
        return true;
    }
    for (const [key, r] of Object.entries(await session.get(null)))
      if (key.startsWith("request:") && r.expires < Date.now())
        await session.remove(key);
    const id = crypto.randomUUID(),
      pending = {
        site,
        srcs,
        expires: Date.now() + 120000,
        status: "pending",
      };
    await session.set({ [requestKey(id)]: pending });
    await chrome.tabs.create({
      url: chrome.runtime.getURL("app/allow.html") + "#" + id,
    });
    return id;
  }
  if (msg.action === "grant-result") {
    const r = await readStored(session, requestKey(msg.request));
    if (!r || r.site !== site || r.expires < Date.now()) return "denied";
    if (r.status !== "pending") await session.remove(requestKey(msg.request));
    return r.status;
  }
  const key = sourceKey(site, msg.id);
  if (msg.action === "remove") {
    const src = await readStored(local, key);
    await local.remove(key);
    if (src?.url) await pruneUnusedOrigins([src.url]);
    return true;
  }
  if (msg.action !== "read") throw Error("Thao tác không được hỗ trợ.");
  const src = await readStored(local, key);
  if (!src)
    throw Error(
      "Nguồn này chưa được tiện ích cấp quyền. Chọn Cấp quyền trong thẻ nguồn.",
    );
  const since =
    src.type === "zalo" ? new Date(src.since + "T00:00").getTime() : 0;
  const cut = Math.max(since, Date.parse(msg.cutoff));
  if (!Number.isFinite(cut)) throw Error("Mốc thời gian không hợp lệ.");
  return LGConnect.read(src, new Date(cut).toISOString());
}
chrome.runtime.onMessageExternal.addListener((message, sender, reply) => {
  external(message, sender)
    .then((value) => reply({ ok: true, value }))
    .catch((e) => reply({ ok: false, error: e.message }));
  return true;
});
