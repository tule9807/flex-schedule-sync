"use strict";
(() => {
  const $ = (id) => document.getElementById(id),
    { day, stamp, dateAt, uid, fold } = LG;
  const key = "lich-gon.v1",
    aiKeyStorage = "lich-gon.ai.key",
    h = (v) =>
      String(v ?? "").replace(
        /[&<>"']/g,
        (c) =>
          ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;",
          })[c],
      );
  const getAiKey = () => localStorage.getItem(aiKeyStorage) || "";
  const setAiKey = (v) => {
    const clean = String(v || "").trim();
    if (clean) localStorage.setItem(aiKeyStorage, clean);
    else localStorage.removeItem(aiKeyStorage);
  };
  const firedReminders = new Set();
  async function syncAllReminders(st) {
    try {
      const reminders = LG.upcomingReminders(st);
      if (!WebHelper.local && WebHelper.available()) {
        await WebHelper.syncReminders(reminders).catch(() => {});
      } else if (WebHelper.local && globalThis.chrome?.alarms) {
        const alarms = await chrome.alarms.getAll();
        for (const a of alarms)
          if (a.name.startsWith("lg-rem:")) await chrome.alarms.clear(a.name);
        const map = {};
        const now = Date.now();
        for (const r of reminders) {
          if (r.at <= now - 60000) continue;
          const name = "lg-rem:" + r.id.slice(0, 120);
          map[name] = { title: r.title, label: r.label };
          chrome.alarms.create(name, { when: Math.max(now + 1000, r.at) });
        }
        await chrome.storage.local.set({ "lg:reminders": map });
      }
    } catch {
      /* Ignore reminder sync errors when extension is detached. */
    }
  }
  function checkWebReminders() {
    if (!state.settings?.remindEnabled) return;
    const due = LG.upcomingReminders(state, new Date(), 1);
    const now = Date.now();
    for (const r of due) {
      if (r.at <= now + 30000 && !firedReminders.has(r.id)) {
        firedReminders.add(r.id);
        say("Nhắc lịch: " + r.title + " · " + r.label);
        if (
          "Notification" in globalThis &&
          Notification.permission === "granted"
        ) {
          new Notification(r.title, {
            body: r.label,
            icon: "app/assets/icon-48.png",
          });
        }
      }
    }
  }
  function sanitizeBackupState(st) {
    const clone = JSON.parse(JSON.stringify(st));
    for (const src of clone.sources || []) {
      if (src.url) {
        try {
          const u = new URL(src.url);
          if (src.type !== "zalo" || u.search || u.hash)
            src.url = u.origin + "/[da-an]";
        } catch {
          src.url = "[da-an]";
        }
      }
    }
    for (const p of clone.pending || []) {
      if (p.c) p.c.reason = "[da-an-trich-doan]";
    }
    for (const l of clone.logs || []) {
      if (l.message)
        l.message = String(l.message).replace(/https?:\/\/\S+/gi, "[url-da-an]");
    }
    return clone;
  }
  const labels = {
    day: "Lịch của tôi",
    all: "Tất cả công việc",
    sources: "Nguồn dữ liệu",
    review: "Chờ xác nhận",
    history: "Nhật ký cập nhật",
  };
  const types = {
    zalo: "Nhóm Zalo Web",
    moodle: "UTExLMS / Moodle",
    ute: "Thời khóa biểu UTE Online",
    web: "Bảng công việc trên web",
    ics: "Đường dẫn iCalendar",
    file: "Tệp đã nhập",
  };
  const storageError = (msg) => {
    throw Error(msg);
  };
  function load() {
    const raw = localStorage.getItem(key);
    if (!raw) return LG.empty();
    const s = JSON.parse(raw);
    if (
      s.version !== 1 ||
      !Array.isArray(s.items) ||
      !Array.isArray(s.sources) ||
      !Array.isArray(s.pending) ||
      !s.seen ||
      !Array.isArray(s.logs)
    )
      storageError(
        "Dữ liệu hiện tại chưa đọc được. Giữ bản sao trước khi đổi phiên bản.",
      );
    return LG.normalize(s);
  }
  let state = LG.empty(),
    view = "day",
    dayMode = "list",
    selected = day(),
    filter = "open",
    search = "",
    busy = false,
    syncCancel = false,
    syncRows = [],
    submitAction,
    broken = false,
    draggedId = "";
  const say = (message) => {
    $("message").textContent = message;
  };
  function renderSyncPanel() {
    const box = $("sync-progress");
    if (!box) return;
    if (!syncRows.length) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    const doneCount = syncRows.filter((r) =>
      ["ok", "warn", "err", "skip"].includes(r.status),
    ).length;
    box.hidden = false;
    box.innerHTML =
      '<div class="sync-panel"><div class="sync-panel-head"><strong>' +
      (busy
        ? "Đang đồng bộ nguồn (" + doneCount + "/" + syncRows.length + ")…"
        : "Kết quả cập nhật (" + doneCount + "/" + syncRows.length + " nguồn)") +
      "</strong>" +
      (busy
        ? b("stop-sync", "Dừng cập nhật", "", "compact btn-danger")
        : b("close-sync-panel", "Đóng ×", "", "compact flat")) +
      '</div><div class="sync-rows">' +
      syncRows
        .map((r) => {
          const safeLogin =
            r.status === "err" &&
            /đăng nhập|QR/i.test(r.detail || "") &&
            LG.safeUrl(r.url);
          const prefix =
            r.status === "run"
              ? "⏳ "
              : r.status === "ok"
                ? "✓ "
                : r.status === "warn"
                  ? "⚠ "
                  : r.status === "err"
                    ? "✗ "
                    : r.status === "skip"
                      ? "— "
                      : "• ";
          return (
            '<div class="sync-row ' +
            h(r.status) +
            '"><span class="sync-row-name">' +
            h(r.name) +
            '</span><span class="sync-row-state">' +
            h(prefix + r.detail) +
            (safeLogin
              ? ' <a href="' +
                h(safeLogin) +
                '" target="_blank" rel="noreferrer">Mở trang đăng nhập ↗</a>'
              : "") +
            "</span></div>"
          );
        })
        .join("") +
      "</div></div>";
  }
  const dt = (v) => {
    if (!v) return "Chưa xếp giờ";
    const [d, t] = v.split("T");
    return d.split("-").reverse().join("/") + (t ? " · " + t : "");
  };
  const srcName = (i) =>
    state.sources.find((x) => x.id === i.source)?.name ||
    (i.source ? "Nguồn đã gỡ" : "Tự nhập");
  const active = (i) => i.status === "open";
  const eqDay = (i, d) => [i.start, i.due].some((v) => v?.slice(0, 10) === d);
  const isOverdue = (i, nowStr = stamp(new Date())) => {
    if (!active(i) || !i.due) return false;
    const dueCmp = i.due.length === 10 ? i.due + "T23:59" : i.due;
    return dueCmp < nowStr;
  };
  const toMin = (hhmm) => {
    const [hh, mm] = (hhmm || "00:00").split(":").map(Number);
    return hh * 60 + mm;
  };
  const fmtDuration = (mins) => {
    const m = Math.max(0, Math.round(mins));
    const hh = Math.floor(m / 60),
      mm = m % 60;
    if (!hh) return mm + " phút";
    return mm ? hh + "g " + mm + "p" : hh + " giờ";
  };
  const sorted = (items) =>
    [...items].sort(
      (a, b) =>
        (a.start || a.due || "9999").localeCompare(
          b.start || b.due || "9999",
        ) || a.title.localeCompare(b.title, "vi"),
    );
  const b = (act, label, id = "", cl = "compact") =>
    '<button type="button" class="' +
    cl +
    '" data-act="' +
    act +
    '" data-id="' +
    h(id) +
    '">' +
    label +
    "</button>";
  const field = (id, label, type = "text", value = "", extra = "") =>
    '<label for="' +
    id +
    '">' +
    label +
    '</label><input id="' +
    id +
    '" name="' +
    id +
    '" type="' +
    type +
    '" value="' +
    h(value) +
    '" ' +
    extra +
    ">";
  const option = (v, l, selectedVal) =>
    '<option value="' +
    h(v) +
    '" ' +
    (v === selectedVal ? "selected" : "") +
    ">" +
    h(l) +
    "</option>";
  const opts = (obj, selectedVal) =>
    Object.entries(obj)
      .map(([v, l]) => option(v, l, selectedVal))
      .join("");
  const sourceUrl = (i) => (i.type === "ics" ? new URL(i.url).origin : i.url);
  function applyTheme() {
    const theme = state.settings?.theme || "auto";
    if (theme === "auto") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    const isDark =
      theme === "dark" ||
      (theme === "auto" &&
        globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches);
    const btn = $("themeToggle");
    if (btn) {
      btn.innerHTML = icon(isDark ? "sun" : "moon");
      btn.title = isDark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối";
    }
  }
  async function change(fn) {
    if (broken) throw Error("Lưu trữ đang lỗi. Chưa thể thay đổi dữ liệu.");
    const commit = () => {
      const draft = load();
      const result = fn(draft);
      localStorage.setItem(key, JSON.stringify(draft));
      state = draft;
      render();
      syncAllReminders(state);
      return result;
    };
    if (navigator.locks) return navigator.locks.request(key, commit);
    return commit();
  }
  function modal(title, fields, action, caption = "Lưu", extra = null) {
    $("modalTitle").textContent = title;
    $("fields").innerHTML = fields;
    $("formError").textContent = "";
    $("submit").textContent = caption;
    const extraBtn = $("modalExtra");
    if (extra) {
      extraBtn.hidden = false;
      extraBtn.textContent = extra.label;
      extraBtn.className = extra.cls || "compact";
      extraBtn.onclick = extra.onClick;
    } else {
      extraBtn.hidden = true;
      extraBtn.onclick = null;
    }
    submitAction = action;
    $("modal").showModal();
    $("modal").scrollTop = 0;
  }
  const close = () => $("modal").close();
  $("closeModal").onclick = close;
  $("back").onclick = close;
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    const btn = $("submit");
    btn.disabled = true;
    try {
      await submitAction(new FormData(e.currentTarget));
      close();
    } catch (err) {
      $("formError").textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  };
  const icon = (name) =>
    '<svg class="ico" aria-hidden="true" focusable="false"><use href="#icon-' +
    name +
    '"></use></svg>';
  const dateLabel = (k, options) =>
    new Intl.DateTimeFormat("vi-VN", options)
      .format(new Date(k + "T12:00"))
      .replace(/^tháng/, "Tháng");
  const iconButton = (act, label, name, id = "") =>
    '<button type="button" class="icon-button" data-act="' +
    act +
    '" data-id="' +
    h(id) +
    '" aria-label="' +
    h(label) +
    '" title="' +
    h(label) +
    '">' +
    icon(name) +
    "</button>";
  function taskTime(i, agenda) {
    if (i.allDay) {
      return (
        '<div class="row-time"><span>Cả ngày</span><small>' +
        h(agenda ? "Sự kiện" : dt(i.start?.slice(0, 10))) +
        "</small></div>"
      );
    }
    const deadlineOnly =
      agenda &&
      i.start?.slice(0, 10) !== selected &&
      i.due?.slice(0, 10) === selected;
    const value = deadlineOnly ? i.due : i.start,
      time = value?.slice(11, 16);
    if (!value)
      return '<div class="row-time"><span>—</span><small>Chưa xếp</small></div>';
    let sub = agenda ? "Hạn chót" : dt(value.slice(0, 10));
    if (agenda && !deadlineOnly && time) {
      const end = new Date(new Date(value).getTime() + i.minutes * 60000);
      sub = end.toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
      });
      if (day(end) !== value.slice(0, 10))
        sub +=
          " +" +
          Math.round(
            (new Date(day(end) + "T12:00") -
              new Date(value.slice(0, 10) + "T12:00")) /
              86400000,
          );
    }
    return (
      '<div class="row-time"><span>' +
      h(time || "Cả ngày") +
      "</span><small>" +
      h(sub) +
      "</small></div>"
    );
  }
  function row(i, agenda = false) {
    const closed = !active(i),
      overdue = isOverdue(i),
      locked = i.kind === "fixed",
      pinnedOnly = !locked && i.pinned;
    const kind = i.allDay
      ? "Cả ngày"
      : locked
        ? "Cố định"
        : pinnedOnly
          ? "Ghim giờ"
          : "Linh hoạt";
    const tag = closed ? (i.status === "done" ? "Đã xong" : "Đã hủy") : kind;
    const secondary = [
      srcName(i),
      i.location,
      !i.allDay && i.minutes ? i.minutes + " phút" : "",
      i.due ? "Hạn " + dt(i.due) : "",
    ]
      .filter(Boolean)
      .map(h)
      .join(' <span class="sep">·</span> ');
    const cls = [
      "task",
      closed
        ? "closed"
        : overdue
          ? "overdue-task"
          : locked
            ? "fixed"
            : pinnedOnly
              ? "pinned-task"
              : "flexible",
    ].join(" ");
    return (
      '<article class="' +
      cls +
      '" draggable="' +
      String(active(i)) +
      '" data-drag-id="' +
      h(i.id) +
      '">' +
      taskTime(i, agenda) +
      '<div class="task-copy"><div class="task-top">' +
      b(
        "tick",
        closed ? icon(i.status === "done" ? "check" : "x") : "",
        i.id,
        "check",
      ) +
      '<button type="button" class="task-title" data-act="edit" data-id="' +
      h(i.id) +
      '">' +
      h(i.title) +
      '</button></div><div class="task-meta"><span class="kind-badge">' +
      tag +
      "</span>" +
      (overdue ? '<span class="kind-badge overdue-badge">Quá hạn</span>' : "") +
      (secondary ? '<span class="sep">·</span><span>' + secondary + "</span>" : "") +
      '</div></div><div class="task-actions">' +
      (active(i)
        ? '<span class="drag-handle" title="Kéo sang ngày trên lịch">' +
          icon("grip-vertical") +
          "</span>" +
          iconButton("defer", "Dời sang ngày mai (+1 ngày)", "skip-forward", i.id) +
          (i.kind === "task"
            ? iconButton("pause", "Tạm dừng / cập nhật phút còn lại", "pause", i.id)
            : "") +
          iconButton("cancel-quick", "Hủy nhanh công việc này", "x", i.id)
        : "") +
      iconButton("edit", "Sửa hoặc xóa " + i.title, "pencil", i.id) +
      "</div></article>"
    );
  }
  const empty = (title, body) =>
    '<div class="empty"><strong>' +
    title +
    "</strong><p>" +
    body +
    "</p></div>";
  let month = selected.slice(0, 7),
    expanded = false;
  function monthRail() {
    const first = month + "-01",
      firstWeek = dateAt(
        first,
        -((new Date(first + "T12:00").getDay() + 6) % 7),
      );
    const last = new Date(+month.slice(0, 4), +month.slice(5), 0).getDate();
    const count =
      7 *
      Math.ceil((((new Date(first + "T12:00").getDay() + 6) % 7) + last) / 7);
    const populated = new Set(
      state.items
        .filter((i) => active(i))
        .flatMap((i) => [i.start?.slice(0, 10), i.due?.slice(0, 10)])
        .filter(Boolean),
    );
    const cells = Array.from({ length: count }, (_, n) => {
      const d = dateAt(firstWeek, n),
        cls = [
          d.slice(0, 7) !== month ? "outside" : "",
          selected === d ? "selected" : "",
          d === day() ? "today" : "",
          populated.has(d) ? "has-items" : "",
        ].join(" ");
      const desc =
        dateLabel(d, {
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric",
        }) + (populated.has(d) ? ", có lịch" : "");
      return (
        '<button type="button" data-act="select" data-id="' +
        d +
        '" data-drop-day="' +
        d +
        '" class="' +
        cls +
        '" aria-label="' +
        h(desc) +
        '" aria-pressed="' +
        (d === selected) +
        '">' +
        Number(d.slice(-2)) +
        "</button>"
      );
    }).join("");
    const nowStr = stamp(new Date());
    const next = state.items
      .filter((i) => active(i) && i.due)
      .sort((a, b) => a.due.localeCompare(b.due))
      .slice(0, 4);
    const pending = state.items.filter(
      (i) => active(i) && !i.start && i.kind === "task",
    ).length;
    return (
      '<div class="month-head"><h2>' +
      h(
        dateLabel(first, { month: "long", year: "numeric" }).replace(
          " năm ",
          ", ",
        ),
      ) +
      '</h2><div class="buttons">' +
      iconButton("month-prev", "Tháng trước", "chevron-left") +
      iconButton("month-next", "Tháng sau", "chevron-right") +
      "</div></div>" +
      '<div class="month-grid" role="group" aria-label="Chọn ngày">' +
      ["T2", "T3", "T4", "T5", "T6", "T7", "CN"]
        .map((x) => "<span>" + x + "</span>")
        .join("") +
      cells +
      "</div>" +
      '<div class="rail-block"><h2>' +
      icon("flag") +
      "Hạn cần theo dõi</h2>" +
      (next
        .map(
          (i) =>
            '<button class="due-line ' +
            (isOverdue(i, nowStr) ? "overdue" : "") +
            '" data-act="edit" data-id="' +
            h(i.id) +
            '"><span class="due-date">' +
            h((isOverdue(i, nowStr) ? "Quá hạn · " : "") + dt(i.due)) +
            "</span><strong>" +
            h(i.title) +
            "</strong></button>",
        )
        .join("") || '<p class="quiet">Chưa có việc đến hạn.</p>') +
      "</div>" +
      '<div class="rail-block"><h2>' +
      icon("calendar-clock") +
      'Xếp lịch tự động</h2><p class="quiet">' +
      pending +
      " việc đang chờ xếp giờ.</p>" +
      b("plan", "Xếp lại việc linh hoạt", "", "text-button") +
      "</div>"
    );
  }
  function dayStats(list, alerts) {
    const done = list.filter((i) => i.status === "done").length;
    const total = list.length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const scheduledMin = list
      .filter(
        (i) =>
          active(i) &&
          !i.allDay &&
          i.start?.slice(0, 10) === selected &&
          i.start.length > 10,
      )
      .reduce((acc, i) => acc + (Number(i.minutes) || 0), 0);
    const cfg = state.settings || LG.defaultSettings();
    const workSpan =
      toMin(cfg.workEnd) -
      toMin(cfg.workStart) -
      (cfg.useBreak ? Math.max(0, toMin(cfg.breakEnd) - toMin(cfg.breakStart)) : 0);
    const freeMin = Math.max(0, workSpan - scheduledMin);
    return (
      '<div class="day-stats">' +
      '<div class="stat-card"><div class="stat-label"><span>Hoàn thành</span><span>' +
      pct +
      '%</span></div><div class="stat-val">' +
      done +
      " / " +
      total +
      ' việc</div><div class="progress-bar"><div class="progress-fill" style="width:' +
      pct +
      '%"></div></div></div>' +
      '<div class="stat-card"><div class="stat-label"><span>Đã xếp giờ</span><span>' +
      h(cfg.workStart + "–" + cfg.workEnd) +
      '</span></div><div class="stat-val">' +
      fmtDuration(scheduledMin) +
      "</div></div>" +
      '<div class="stat-card"><div class="stat-label"><span>Quỹ trống dự kiến</span></div><div class="stat-val">' +
      fmtDuration(freeMin) +
      "</div></div>" +
      '<div class="stat-card"><div class="stat-label"><span>Quá hạn / Chưa xếp</span></div><div class="stat-val" style="' +
      (alerts.length ? "color:var(--danger)" : "") +
      '">' +
      alerts.length +
      " việc</div></div>" +
      "</div>"
    );
  }
  function alertStrip(alerts) {
    if (!alerts.length) return "";
    const top = alerts.slice(0, 5);
    return (
      '<section class="alert-strip"><div class="alert-head"><strong>' +
      icon("alert-circle") +
      "Cần xử lý (" +
      alerts.length +
      " việc quá hạn hoặc chưa có giờ)</strong>" +
      b("plan", icon("calendar-clock") + " Xếp lại việc linh hoạt", "", "compact") +
      '</div><div class="alert-items">' +
      top
        .map(
          (i) =>
            '<div class="alert-item"><div class="alert-item-info"><strong>' +
            h(i.title) +
            "</strong><small>" +
            h(
              (isOverdue(i) ? "Quá hạn: " + dt(i.due) : "Chưa xếp giờ") +
                (i.minutes ? " · " + i.minutes + " phút" : ""),
            ) +
            '</small></div><div class="alert-item-actions">' +
            iconButton("defer", "Dời sang ngày mai", "skip-forward", i.id) +
            iconButton("cancel-quick", "Hủy nhanh", "x", i.id) +
            iconButton("edit", "Sửa chi tiết", "pencil", i.id) +
            "</div></div>",
        )
        .join("") +
      (alerts.length > 5
        ? '<small class="muted">Và ' +
          (alerts.length - 5) +
          ' việc khác trong tab "Công việc".</small>'
        : "") +
      "</div></section>"
    );
  }
  function renderTimeline(list) {
    const cfg = state.settings || LG.defaultSettings();
    const allDayItems = list.filter(
      (i) => i.allDay || i.start?.slice(0, 10) !== selected || i.start.length <= 10,
    );
    const timed = list
      .filter(
        (i) =>
          !i.allDay &&
          i.start?.slice(0, 10) === selected &&
          i.start.length > 10,
      )
      .map((i) => {
        const sMin = toMin(i.start.slice(11, 16));
        const eMin = Math.min(1440, sMin + Math.max(15, Number(i.minutes) || 45));
        return { i, sMin, eMin };
      })
      .sort((a, b) => a.sMin - b.sMin || a.eMin - b.eMin);
    let minHour = Math.floor(toMin(cfg.workStart) / 60);
    let maxHour = Math.ceil(toMin(cfg.workEnd) / 60);
    for (const ev of timed) {
      minHour = Math.min(minHour, Math.floor(ev.sMin / 60));
      maxHour = Math.max(maxHour, Math.ceil(ev.eMin / 60));
    }
    minHour = Math.max(0, Math.min(minHour, 8));
    maxHour = Math.min(24, Math.max(maxHour, 21));
    const startBase = minHour * 60;
    const hours = Array.from(
      { length: maxHour - minHour },
      (_, k) => minHour + k,
    );
    // Assign columns for overlapping events in timeline.
    const clusters = [];
    for (const ev of timed) {
      let placedCluster = clusters.find((cl) => ev.sMin < cl.maxEnd);
      if (!placedCluster) {
        placedCluster = { maxEnd: ev.eMin, cols: [], events: [] };
        clusters.push(placedCluster);
      }
      placedCluster.maxEnd = Math.max(placedCluster.maxEnd, ev.eMin);
      let col = placedCluster.cols.findIndex((end) => end <= ev.sMin);
      if (col < 0) {
        col = placedCluster.cols.length;
        placedCluster.cols.push(ev.eMin);
      } else placedCluster.cols[col] = ev.eMin;
      ev.col = col;
      ev.cluster = placedCluster;
      placedCluster.events.push(ev);
    }
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const showNow =
      selected === day(now) && nowMin >= startBase && nowMin <= maxHour * 60;
    const breakTop = toMin(cfg.breakStart) - startBase;
    const breakHeight = Math.max(0, toMin(cfg.breakEnd) - toMin(cfg.breakStart));
    return (
      '<div class="timeline-wrap">' +
      (allDayItems.length
        ? '<div class="allday-strip"><span class="allday-label">Cả ngày / Hạn chót</span>' +
          allDayItems
            .map(
              (i) =>
                '<button type="button" class="allday-chip ' +
                (i.kind === "fixed" ? "fixed" : "") +
                '" data-act="edit" data-id="' +
                h(i.id) +
                '">' +
                h(i.title) +
                (i.due && !i.allDay ? " · hạn " + h(i.due.slice(11, 16) || "trong ngày") : "") +
                "</button>",
            )
            .join("") +
          "</div>"
        : "") +
      '<div class="timeline-grid">' +
      '<div class="tl-hours">' +
      hours
        .map(
          (hr) =>
            '<div class="tl-hour-label">' +
            String(hr).padStart(2, "0") +
            ":00</div>",
        )
        .join("") +
      "</div>" +
      '<div class="tl-track">' +
      hours
        .map((hr) => {
          const slot = String(hr).padStart(2, "0") + ":00";
          return (
            '<div class="tl-hour-slot" data-act="new-slot" data-id="' +
            slot +
            '" title="Bấm để thêm việc lúc ' +
            slot +
            '"></div>'
          );
        })
        .join("") +
      (cfg.useBreak && breakHeight > 0 && breakTop >= 0
        ? '<div class="tl-break" style="top:' +
          breakTop +
          "px;height:" +
          breakHeight +
          'px">Giờ nghỉ trưa (' +
          h(cfg.breakStart + "–" + cfg.breakEnd) +
          ")</div>"
        : "") +
      (showNow
        ? '<div class="tl-now-line" style="top:' + (nowMin - startBase) + 'px"></div>'
        : "") +
      timed
        .map((ev) => {
          const totalCols = ev.cluster.cols.length || 1;
          const widthPct = 100 / totalCols;
          const leftPct = ev.col * widthPct;
          const top = ev.sMin - startBase;
          const height = Math.max(26, ev.eMin - ev.sMin);
          const cls = [
            "tl-event",
            !active(ev.i)
              ? "closed"
              : ev.i.kind === "fixed"
                ? "fixed"
                : ev.i.pinned
                  ? "pinned-task"
                  : "",
          ].join(" ");
          return (
            '<button type="button" class="' +
            cls +
            '" data-act="edit" data-id="' +
            h(ev.i.id) +
            '" style="top:' +
            top +
            "px;height:" +
            height +
            "px;left:calc(" +
            leftPct +
            "% + 4px);width:calc(" +
            widthPct +
            '% - 8px)"><strong>' +
            h(ev.i.title) +
            "</strong><small>" +
            h(ev.i.start.slice(11, 16)) +
            " · " +
            ev.i.minutes +
            "p" +
            (ev.i.location ? " · " + h(ev.i.location) : "") +
            "</small></button>"
          );
        })
        .join("") +
      "</div></div></div>"
    );
  }
  function renderWeek() {
    const dow = (new Date(selected + "T12:00").getDay() + 6) % 7;
    const monday = dateAt(selected, -dow);
    const names = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
    const todayStr = day();
    const cols = Array.from({ length: 7 }, (_, n) => {
      const d = dateAt(monday, n);
      const dayItems = state.items
        .filter((i) => eqDay(i, d))
        .sort((a, b) =>
          (a.start || a.due || "9999").localeCompare(
            b.start || b.due || "9999",
          ),
        );
      const colCls = [
        "week-col",
        d === todayStr ? "is-today" : "",
        d === selected ? "is-selected" : "",
      ]
        .filter(Boolean)
        .join(" ");
      return (
        '<div class="' +
        colCls +
        '" data-drop-day="' +
        d +
        '">' +
        '<button type="button" class="week-col-head" data-act="select-list" data-id="' +
        d +
        '"><strong>' +
        names[n] +
        "</strong><span>" +
        h(d.slice(8) + "/" + d.slice(5, 7)) +
        '</span></button><div class="week-col-body">' +
        (dayItems.length
          ? dayItems
              .map((i) => {
                const cls = [
                  "week-card",
                  !active(i)
                    ? "closed"
                    : i.kind === "fixed"
                      ? "fixed"
                      : i.pinned
                        ? "pinned-task"
                        : "",
                ].join(" ");
                const tm = i.allDay
                  ? "Cả ngày"
                  : i.start?.slice(0, 10) === d
                    ? i.start.slice(11, 16) || "Trong ngày"
                    : "Hạn " + (i.due?.slice(11, 16) || "trong ngày");
                return (
                  '<button type="button" class="' +
                  cls +
                  '" draggable="' +
                  String(active(i)) +
                  '" data-drag-id="' +
                  h(i.id) +
                  '" data-act="edit" data-id="' +
                  h(i.id) +
                  '"><small>' +
                  h(tm) +
                  "</small><span>" +
                  h(i.title) +
                  "</span></button>"
                );
              })
              .join("")
          : '<small class="muted" style="padding:6px">Trống</small>') +
        "</div></div>"
      );
    }).join("");
    return '<div class="week-grid">' + cols + "</div>";
  }
  function daily() {
    const nowStr = stamp(new Date());
    const list = state.items
      .filter((i) => eqDay(i, selected))
      .sort((a, b) => {
        const at = (i) =>
          i.start?.slice(0, 10) === selected
            ? i.start
            : i.due?.length === 10
              ? i.due + "T23:59"
              : i.due || "";
        return (
          at(a).localeCompare(at(b)) || a.title.localeCompare(b.title, "vi")
        );
      });
    const alerts = state.items
      .filter(
        (i) =>
          active(i) &&
          (isOverdue(i, nowStr) || (i.kind === "task" && !i.start)),
      )
      .sort((a, b) =>
        (a.due || "9999").localeCompare(b.due || "9999") ||
        a.title.localeCompare(b.title, "vi"),
      );
    const done = list.filter((i) => i.status === "done").length;
    const blanks = [
      ["08:00", "Buổi sáng"],
      ["13:30", "Buổi chiều"],
      ["19:30", "Buổi tối"],
    ]
      .map(
        ([time, label]) =>
          '<button class="blank-slot" type="button" data-act="new-slot" data-id="' +
          time +
          '" aria-label="Thêm việc lúc ' +
          time +
          '"><time>' +
          time +
          "</time><span>" +
          label +
          "</span>" +
          icon("plus") +
          "</button>",
      )
      .join("");
    let body = "";
    if (dayMode === "timeline") body = renderTimeline(list);
    else if (dayMode === "week") body = renderWeek();
    else {
      body = list.length
        ? '<div class="task-list">' + list.map((i) => row(i, true)).join("") + "</div>"
        : '<div class="blank-intro"><strong>Ngày này còn trống.</strong> Chọn một khung giờ để thêm việc nhanh.</div><div class="blank-list">' +
          blanks +
          "</div>";
    }
    const staleZalo = state.sources.filter(
      (s) =>
        s.type === "zalo" &&
        (((s.complete || s.last) &&
          Date.now() - new Date(s.complete || s.last).getTime() >
            70 * 3600000) ||
          (s.note && s.note.includes("72 giờ"))),
    );
    const staleBanner = staleZalo.length
      ? '<section class="alert-strip"><div class="alert-head"><strong>' +
        icon("alert-circle") +
        "Nguồn Zalo đã quá 72 giờ chưa đọc đầy đủ (" +
        staleZalo.length +
        " nhóm)</strong>" +
        staleZalo
          .slice(0, 3)
          .map((s) =>
            b("backfill", "Đọc bù: " + h(s.name), s.id, "primary compact"),
          )
          .join("") +
        "</div></section>"
      : "";
    const rolloverCount = state.items.filter(
      (i) =>
        active(i) &&
        i.kind === "task" &&
        (i.start?.slice(0, 10) === selected || isOverdue(i, nowStr)),
    ).length;
    const isBrandNew = !state.items.length && !state.sources.length;
    const helperOn = WebHelper.available();
    const onboarding = isBrandNew
      ? '<section class="onboarding-card"><h2>Bắt đầu với Lịch Gọn trong 3 bước</h2><p>Gom lịch học, deadline từ Zalo Web, LMS và bảng công việc về một chỗ — chạy ngay trên trình duyệt của bạn.</p><div class="ob-steps">' +
        '<div class="ob-step ' +
        (helperOn ? "done" : "") +
        '"><div class="ob-step-head"><span class="ob-num">' +
        (helperOn ? "✓" : "1") +
        "</span><span>" +
        (helperOn ? "Tiện ích đã sẵn sàng" : "Kết nối tiện ích trình duyệt") +
        "</span></div><p>" +
        (helperOn
          ? "Trình duyệt đã sẵn sàng đọc ngầm Zalo Web, UTExLMS và các trang lịch bạn đăng nhập."
          : "Cài gói tiện ích để đọc nguồn đã đăng nhập — hoặc bấm trực tiếp biểu tượng tiện ích để dùng không cần mở file .cmd.") +
        '</p><div class="rowbuttons">' +
        (helperOn
          ? ""
          : b("install", "Hướng dẫn cài (1 phút)", "", "compact primary")) +
        "</div></div>" +
        '<div class="ob-step"><div class="ob-step-head"><span class="ob-num">2</span><span>Thêm nguồn lịch đầu tiên</span></div><p>Chọn nhóm Zalo lớp/dự án, dán link trang tổng LMS, nhập file .ics/.csv hoặc trải nghiệm ngay với lịch mẫu.</p><div class="rowbuttons">' +
        b("source", icon("plus") + " Thêm nguồn", "", "compact primary") +
        b("demo", "Thử lịch mẫu", "", "compact") +
        "</div></div>" +
        '<div class="ob-step"><div class="ob-step-head"><span class="ob-num">3</span><span>Bấm Cập nhật & bật AI (tùy chọn)</span></div><p>Bấm nút Cập nhật lịch ở góc trên phải để quét mới. Có thể bật AI trong Cài đặt để hiểu tin nhắn tự nhiên và ảnh chụp.</p><div class="rowbuttons">' +
        b("settings", icon("settings") + " Mở Cài đặt / AI", "", "compact") +
        "</div></div>" +
        "</div></section>"
      : "";
    const quickAdd =
      '<form class="quick-add-form" id="quickAddForm"><input id="quickAddInput" autocomplete="off" placeholder="Thêm nhanh: ví dụ \'Họp nhóm 19h thứ 5\' hoặc \'Nộp báo cáo 15/01 18h 60p\' rồi nhấn Enter" aria-label="Thêm nhanh công việc"><button type="submit" class="compact primary">' +
      icon("plus") +
      " Thêm nhanh</button></form>";
    return (
      (isBrandNew ? onboarding : dayStats(list, alerts)) +
      staleBanner +
      alertStrip(alerts) +
      quickAdd +
      '<section class="agenda"><div class="sectionhead"><h2>' +
      (dayMode === "week"
        ? "Lịch trình trong tuần"
        : dayMode === "timeline"
          ? "Dòng thời gian trong ngày"
          : "Danh sách trong ngày") +
      '</h2><div class="rowbuttons" style="margin-top:0">' +
      (rolloverCount
        ? b(
            "rollover",
            icon("skip-forward") + " Dời việc chưa xong sang mai (" + rolloverCount + ")",
            "",
            "compact",
          )
        : "") +
      b("new", icon("plus") + " Thêm chi tiết", "", "compact") +
      "</div></div>" +
      body +
      '<div class="agenda-end">' +
      (list.length || dayMode !== "list"
        ? "<span>" +
          done +
          " / " +
          list.length +
          ' mục hoàn thành trong ngày</span><span class="keymark"><span><i></i>Cố định</span><span><i class="k-pin"></i>Ghim giờ</span><span><i class="k-flex"></i>Linh hoạt</span></span>'
        : b("sources", icon("layers") + " Kết nối nguồn", "", "text-button") +
          b("ai-scan", icon("sparkles") + " Quét ảnh / tin nhắn", "", "text-button") +
          (!state.items.length
            ? b("demo", "Thử lịch mẫu", "", "text-button")
            : "")) +
      "</div></section>"
    );
  }
  function pageHead() {
    if (view !== "day")
      return '<div class="view-head"><h1>' + h(labels[view]) + "</h1></div>";
    return (
      '<div class="day-head"><h1 aria-label="' +
      h(
        dateLabel(selected, {
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric",
        }),
      ) +
      '"><span class="folio">' +
      Number(selected.slice(-2)) +
      '</span><span class="day-words"><span>' +
      h(dateLabel(selected, { weekday: "long" })) +
      "</span><small>" +
      h(
        dateLabel(selected, { month: "long", year: "numeric" }).replace(
          " năm ",
          ", ",
        ),
      ) +
      "</small></span></h1>" +
      '<div class="day-controls">' +
      '<div class="segmented" role="group" aria-label="Chế độ hiển thị lịch">' +
      '<button type="button" data-act="day-mode" data-id="list" class="' +
      (dayMode === "list" ? "active" : "") +
      '">' +
      icon("list-checks") +
      "Danh sách</button>" +
      '<button type="button" data-act="day-mode" data-id="timeline" class="' +
      (dayMode === "timeline" ? "active" : "") +
      '">' +
      icon("clock") +
      "Dòng thời gian</button>" +
      '<button type="button" data-act="day-mode" data-id="week" class="' +
      (dayMode === "week" ? "active" : "") +
      '">' +
      icon("columns") +
      "Tuần</button>" +
      "</div>" +
      '<div class="date-switch">' +
      iconButton("day-prev", "Ngày trước", "chevron-left") +
      b("today", "Hôm nay", "", "today-button") +
      iconButton("day-next", "Ngày sau", "chevron-right") +
      "</div></div></div>"
    );
  }
  function renderAllRows() {
    const list = sorted(
      state.items.filter(
        (i) =>
          (filter === "any" || i.status === filter) &&
          fold(i.title).includes(fold(search)),
      ),
    );
    return list.length
      ? '<div class="task-list">' + list.map((i) => row(i)).join("") + "</div>"
      : empty(
          "Chưa có mục phù hợp",
          "Bạn có thể đổi bộ lọc hoặc thêm việc mới.",
        );
  }
  function all() {
    return (
      '<div class="toolbar">' +
      b("new", icon("plus") + " Thêm việc", "", "primary") +
      '<label for="statusFilter">Trạng thái</label><select style="width:auto" id="statusFilter">' +
      opts(
        {
          open: "Đang mở",
          done: "Đã xong",
          cancelled: "Đã hủy",
          any: "Tất cả",
        },
        filter,
      ) +
      '</select><input id="search" placeholder="Tìm theo tên việc..." aria-label="Tìm công việc" value="' +
      h(search) +
      '"></div><section id="all-list">' +
      renderAllRows() +
      "</section>"
    );
  }
  function sources() {
    const helperReady = WebHelper.available();
    return (
      '<div class="toolbar-split"><div class="toolbar-group">' +
      b("source", icon("plus") + " Thêm nguồn", "", "primary") +
      (helperReady
        ? b("pick-zalo-groups", icon("list-checks") + " Chọn nhanh nhóm Zalo")
        : "") +
      '</div><div class="toolbar-group">' +
      b("file", "Nhập CSV / ICS", "", "compact") +
      b("ai-scan", icon("sparkles") + " Quét ảnh / AI", "", "compact") +
      "</div></div>" +
      (!WebHelper.local
        ? '<div class="notice connection">' +
          (helperReady
            ? "<strong>Đã kết nối tiện ích đồng bộ.</strong> " +
              b("detach", "Ngắt kết nối", "", "compact flat")
            : "<strong>Chưa kết nối tiện ích.</strong> Cài tiện ích để tự đọc Zalo Web và trang học tập đã đăng nhập — hoặc bấm trực tiếp biểu tượng tiện ích để dùng không cần mở file .cmd. " +
              b("install", "Hướng dẫn kết nối", "", "compact primary")) +
          "</div>"
        : "") +
      '<div class="records">' +
      (state.sources
        .map(
          (s) =>
            '<article class="record"><div class="sectionhead"><h2>' +
            h(s.name) +
            '</h2><span class="pill">' +
            h(types[s.type]) +
            '</span></div><p class="sourceurl muted">' +
            h(s.group || (s.url ? sourceUrl(s) : s.filename || "")) +
            "</p><small>" +
            h(
              s.last
                ? "Lần đọc gần nhất · " +
                    new Date(s.last).toLocaleString("vi-VN")
                : "Chưa cập nhật",
            ) +
            "</small>" +
            (s.note ? '<div class="warning">' + h(s.note) + "</div>" : "") +
            '<div class="rowbuttons">' +
            (s.type === "file"
              ? b("file", "Nhập lại tệp", s.id)
              : b("refresh", "Cập nhật nguồn", s.id) +
                b("configure", "Cấu hình", s.id) +
                (s.type === "zalo" ? b("backfill", "Đọc bù", s.id) : "") +
                (WebHelper.available() ? b("grant", "Cấp quyền", s.id) : "")) +
            b("remove", "Gỡ nguồn", s.id, "compact flat") +
            "</div></article>",
        )
        .join("") ||
        empty(
          "Chọn nguồn đầu tiên",
          "Kết nối một nhóm Zalo, trang LMS, bảng thời khóa biểu, web công ty hoặc lịch iCalendar.",
        )) +
      "</div>"
    );
  }
  function review() {
    const bulkBar = state.pending.length
      ? '<div class="toolbar">' +
        b(
          "approve-all",
          icon("check") + " Duyệt nhanh tất cả (" + state.pending.length + ")",
          "",
          "primary compact",
        ) +
        b("ignore-all", icon("x") + " Bỏ qua tất cả", "", "compact flat") +
        "</div>"
      : "";
    return (
      bulkBar +
      '<div class="records">' +
      (state.pending
        .map(
          (p) =>
            '<article class="record"><small>' +
            h(
              state.sources.find((s) => s.id === p.source)?.name ||
                "Nguồn đã gỡ",
            ) +
            "</small><h2>" +
            h(p.c.title) +
            "</h2><p>" +
            h(p.c.reason || "Có mục tương tự hoặc thông tin cần đối chiếu.") +
            "</p><small>" +
            h(
              [
                p.c.start && "Giờ " + dt(p.c.start),
                p.c.due && "Hạn " + dt(p.c.due),
                p.c.at && "Gửi " + new Date(p.c.at).toLocaleString("vi-VN"),
              ]
                .filter(Boolean)
                .join(" · "),
            ) +
            '</small><div class="rowbuttons">' +
            b("approve-one", icon("check") + " Duyệt nhanh", p.id, "primary compact") +
            b("resolve", "Xem & sửa", p.id, "compact") +
            b("ignore", "Bỏ qua", p.id, "compact flat") +
            "</div></article>",
        )
        .join("") ||
        empty(
          "Đã xử lý hết",
          "Thông tin thiếu giờ, lịch trùng và tin nhắn cần đối chiếu sẽ xuất hiện ở đây.",
        )) +
      "</div>"
    );
  }
  function render() {
    applyTheme();
    $("page-head").innerHTML = pageHead();
    $("calendar-rail").innerHTML = monthRail();
    document.body.classList.toggle("month-open", expanded);
    document
      .querySelector(".mobile-month")
      .setAttribute("aria-expanded", String(expanded));
    $("badge").hidden = state.pending.length === 0;
    $("badge").textContent = state.pending.length;
    document.querySelectorAll("[data-view]").forEach((el) => {
      const on = el.dataset.view === view;
      el.classList.toggle("active", on);
      if (on) el.setAttribute("aria-current", "page");
      else el.removeAttribute("aria-current");
    });
    $("content").innerHTML =
      view === "day"
        ? daily()
        : view === "all"
          ? all()
          : view === "sources"
            ? sources()
            : view === "review"
              ? review()
              : '<section class="panel">' +
                (state.logs
                  .map(
                    (l) =>
                      '<div class="line"><small>' +
                      h(new Date(l.at).toLocaleString("vi-VN")) +
                      "</small><div>" +
                      h(l.message) +
                      "</div></div>",
                  )
                  .join("") ||
                  empty(
                    "Chưa có cập nhật",
                    "Các thay đổi lịch sẽ xuất hiện tại đây.",
                  )) +
                "</section>";
    for (const el of document.querySelectorAll('[data-act="tick"]'))
      el.setAttribute(
        "aria-label",
        "Đổi trạng thái " +
          (state.items.find((i) => i.id === el.dataset.id)?.title || ""),
      );
    if ($("statusFilter"))
      $("statusFilter").onchange = (e) => {
        filter = e.target.value;
        $("all-list").innerHTML = renderAllRows();
      };
    if ($("search"))
      $("search").oninput = (e) => {
        search = e.target.value;
        $("all-list").innerHTML = renderAllRows();
      };
    if ($("quickAddForm"))
      $("quickAddForm").onsubmit = async (e) => {
        e.preventDefault();
        const inp = $("quickAddInput");
        const parsed = LG.parseQuickAdd(inp.value, new Date(selected + "T12:00"));
        if (!parsed) return;
        let placed = "";
        await change((st) => {
          const created = LG.item(parsed);
          st.items.push(created);
          if (created.kind === "task" && !created.start) LG.plan(st);
          placed = created.start;
          LG.log(st, "Thêm nhanh · " + created.title);
        });
        say(
          "Đã thêm “" +
            parsed.title +
            "”" +
            (placed ? " · xếp lúc " + dt(placed) + "." : "."),
        );
      };
  }
  function navigate(v) {
    view = v;
    expanded = false;
    render();
  }
  function edit(i, reviewEntry, slot = "09:00") {
    const c = reviewEntry?.c;
    const head = reviewEntry
      ? "Áp dụng thay đổi"
      : i
        ? "Chi tiết công việc"
        : "Thêm việc";
    const v = i || LG.item({ start: selected + "T" + slot });
    const values = c
      ? {
          ...v,
          ...c,
          title: c.title,
          start: c.start || "",
          due: c.due || "",
          location: c.location || "",
          pinned: c.kind === "fixed",
        }
      : v;
    const orig = {
      title: values.title || "",
      kind: values.kind || "task",
      minutes: values.minutes || 45,
      start: values.start || "",
      dueDay: (values.due || "").slice(0, 10),
      dueTime: (values.due || "").slice(11, 16),
      location: values.location || "",
      pinned: !!values.pinned,
    };
    const before = reviewEntry
      ? '<div class="notice">' +
        h(c.reason || "Đối chiếu với lịch hiện có.") +
        '</div><label for="target">Áp dụng vào</label><select id="target" name="target">' +
        option("", "Tạo mục mới", reviewEntry.match) +
        state.items
          .filter(active)
          .map((x) =>
            option(
              x.id,
              x.title + " · " + dt(x.start || x.due),
              reviewEntry.match,
            ),
          )
          .join("") +
        "</select>"
      : "";
    const safe = LG.safeUrl(values.link);
    const fields =
      before +
      field(
        "title",
        "Tên công việc",
        "text",
        values.title,
        'required maxlength="260"',
      ) +
      '<div class="pair"><div><label for="kind">Loại lịch</label><select id="kind" name="kind">' +
      opts(
        { task: "Việc linh hoạt", fixed: "Khung giờ cố định" },
        values.kind,
      ) +
      "</select></div><div>" +
      field(
        "minutes",
        "Số phút còn lại",
        "number",
        values.minutes || 45,
        'min="1" max="10080" required',
      ) +
      "</div></div>" +
      field(
        "start",
        "Giờ dự định làm / bắt đầu",
        "datetime-local",
        values.start,
      ) +
      '<div class="pair"><div>' +
      field("dueDay", "Ngày đến hạn", "date", values.due?.slice(0, 10)) +
      "</div><div>" +
      field(
        "dueTime",
        "Giờ đến hạn (nếu có)",
        "time",
        values.due?.slice(11, 16),
      ) +
      "</div></div>" +
      field("location", "Địa điểm", "text", values.location) +
      (!i && !reviewEntry
        ? '<div class="pair"><div><label for="recFreq">Lặp lại định kỳ</label><select id="recFreq" name="recFreq">' +
          opts(
            {
              none: "Không lặp",
              daily: "Hằng ngày",
              weekly: "Hằng tuần (cùng thứ)",
              weekdays: "Thứ 2 – Thứ 6",
            },
            "none",
          ) +
          "</select></div><div>" +
          field("recCount", "Số buổi lặp", "number", 4, 'min="2" max="30"') +
          "</div></div>"
        : "") +
      '<label><input name="pinned" id="pinnedBox" type="checkbox" ' +
      (values.pinned ? "checked" : "") +
      '>Ghim giờ đã chọn</label><label for="status">Trạng thái</label><select name="status" id="status">' +
      opts(
        { open: "Đang mở", done: "Đã hoàn thành", cancelled: "Đã hủy" },
        c?.action === "cancel" ? "cancelled" : v.status,
      ) +
      "</select>" +
      (safe
        ? '<p style="margin-top:10px"><a href="' +
          h(safe) +
          '" target="_blank" rel="noreferrer">Mở nguồn gốc</a></p>'
        : "");
    const extraDelete =
      i && !reviewEntry
        ? {
            label: "Xóa vĩnh viễn",
            cls: "btn-danger compact",
            onClick: () => {
              close();
              modal(
                "Xóa công việc",
                "<p>Xóa vĩnh viễn “" +
                  h(i.title) +
                  "” khỏi checklist?</p>" +
                  (i.seriesId
                    ? '<label><input type="checkbox" name="dropSeries">Xóa luôn tất cả các buổi còn mở sắp tới trong chuỗi lặp này</label>'
                    : ""),
                async (df) => {
                  const dropSeries = i.seriesId && df.has("dropSeries");
                  await change((st) => {
                    st.items = st.items.filter((x) => {
                      if (x.id === i.id) return false;
                      if (
                        dropSeries &&
                        x.seriesId === i.seriesId &&
                        x.status === "open" &&
                        (x.start || x.due || "") >= (i.start || i.due || "")
                      )
                        return false;
                      return true;
                    });
                    LG.log(
                      st,
                      (dropSeries ? "Xóa chuỗi · " : "Xóa · ") + i.title,
                    );
                  });
                  say(dropSeries ? "Đã xóa các buổi trong chuỗi lặp." : "Đã xóa công việc.");
                },
                "Xác nhận xóa",
              );
            },
          }
        : null;
    modal(
      head,
      fields,
      async (f) => {
        const title = f.get("title").trim(),
          kind = f.get("kind"),
          start = f.get("start"),
          due =
            f.get("dueDay") +
            (f.get("dueDay") && f.get("dueTime") ? "T" + f.get("dueTime") : "");
        if (!title) throw Error("Nhập tên công việc.");
        if (f.get("dueTime") && !f.get("dueDay"))
          throw Error("Chọn ngày đến hạn.");
        if (
          (kind === "fixed" || f.has("pinned")) &&
          !start &&
          f.get("status") === "open"
        )
          throw Error("Lịch cố định hoặc đã ghim cần có giờ bắt đầu.");
        const data = {
          title,
          kind,
          start,
          due,
          minutes: +f.get("minutes"),
          location: f.get("location").trim(),
          pinned: kind === "fixed" || f.has("pinned"),
          allDay: i?.allDay && i.start === start && kind === "fixed",
          status: f.get("status"),
        };
        await change((s) => {
          if (reviewEntry) {
            const p = s.pending.find((x) => x.id === reviewEntry.id);
            if (!p || LG.signature(p.c) !== LG.signature(c))
              throw Error("Đề xuất đã thay đổi. Mở lại để kiểm tra.");
            const src = s.sources.find((x) => x.id === p.source),
              target = s.items.find((x) => x.id === f.get("target"));
            if (!src) throw Error("Nguồn đã được gỡ.");
            if (!target && data.status === "cancelled")
              throw Error("Chọn công việc cần hủy.");
            const existing = target || LG.item({ source: src.id, key: c.key });
            if (!target) s.items.push(existing);
            Object.assign(existing, data);
            if (c.at) existing.sourceAt = c.at;
            existing.links = Array.from(
              new Set([...(existing.links || []), p.id]),
            );
            if (c.link) existing.link = LG.safeUrl(c.link);
            s.seen[p.id] = LG.signature(c);
            if (c.messageKey)
              s.seen[LG.token(p.source, "message:" + c.messageKey)] =
                LG.signature(c);
            s.pending = s.pending.filter((x) => x.id !== p.id);
            LG.log(s, "Đã xác nhận · " + title);
          } else if (i) {
            const stored = s.items.find((x) => x.id === i.id);
            if (!stored) throw Error("Mục đã thay đổi.");
            Object.assign(stored, data, {
              manualTime: stored.manualTime || stored.start !== start,
            });
            LG.log(s, "Chỉnh sửa · " + title);
          } else {
            const generated = LG.expandRecurrence(data, {
              freq: f.get("recFreq") || "none",
              count: Number(f.get("recCount")) || 4,
            });
            s.items.push(...generated);
            if (generated.some((g) => g.kind === "task" && !g.start))
              LG.plan(s);
            LG.log(
              s,
              "Tự thêm · " +
                title +
                (generated.length > 1 ? " (" + generated.length + " buổi)" : ""),
            );
          }
        });
        say(
          due &&
            start &&
            start.slice(0, 10) >= due.slice(0, 10) &&
            new Date(start).getTime() + data.minutes * 60000 >
              new Date(due.length === 10 ? due + "T23:59" : due).getTime()
            ? "Đã lưu. Khung làm việc vượt quá hạn chót."
            : "Đã lưu công việc.",
        );
      },
      "Lưu",
      extraDelete,
    );
    if ($("target"))
      $("target").onchange = (e) => {
        const t = state.items.find((x) => x.id === e.target.value);
        if (t) {
          $("title").value = t.title;
          $("minutes").value = t.minutes;
          $("kind").value = t.kind;
          $("start").value = c.start || t.start || "";
          $("dueDay").value = (c.due || t.due || "").slice(0, 10);
          $("dueTime").value = (c.due || t.due || "").slice(11, 16);
          $("location").value = c.location || t.location || "";
          $("pinnedBox").checked = c.kind === "fixed" || !!t.pinned;
        } else {
          $("title").value = orig.title;
          $("minutes").value = orig.minutes;
          $("kind").value = orig.kind;
          $("start").value = orig.start;
          $("dueDay").value = orig.dueDay;
          $("dueTime").value = orig.dueTime;
          $("location").value = orig.location;
          $("pinnedBox").checked = orig.pinned;
        }
      };
    if (reviewEntry?.match) $("target").dispatchEvent(new Event("change"));
  }
  function settingsModal(initialTab = "general") {
    const cfg = state.settings || LG.defaultSettings();
    const hasDemo = state.sources.some((s) => s.name === "Dữ liệu mẫu");
    const aiKey = getAiKey();
    const notifPerm =
      "Notification" in globalThis ? Notification.permission : "unsupported";
    modal(
      "Cài đặt hệ thống",
      '<div class="modal-tabs" role="tablist">' +
        '<button type="button" data-stab="general" class="active">Lịch & Giao diện</button>' +
        '<button type="button" data-stab="ai">Trợ lý AI</button>' +
        '<button type="button" data-stab="backup">Sao lưu & Xuất lịch</button>' +
        "</div>" +
        '<div id="stab-general">' +
        '<div class="pair"><div>' +
        field("workStart", "Giờ bắt đầu làm việc", "time", cfg.workStart, "required") +
        "</div><div>" +
        field("workEnd", "Giờ kết thúc làm việc", "time", cfg.workEnd, "required") +
        "</div></div>" +
        '<label><input type="checkbox" name="useBreak" id="useBreak" ' +
        (cfg.useBreak ? "checked" : "") +
        ">Tránh xếp việc vào giờ nghỉ trưa</label>" +
        '<div class="pair" id="breakPair"><div>' +
        field("breakStart", "Bắt đầu nghỉ trưa", "time", cfg.breakStart) +
        "</div><div>" +
        field("breakEnd", "Kết thúc nghỉ trưa", "time", cfg.breakEnd) +
        "</div></div>" +
        '<label for="themeSel">Giao diện</label><select id="themeSel" name="theme">' +
        opts(
          {
            auto: "Tự động theo hệ thống",
            light: "Sáng (Light)",
            dark: "Tối (Dark)",
          },
          cfg.theme,
        ) +
        "</select>" +
        '<div class="settings-group"><h3>' +
        icon("bell") +
        ' Nhắc lịch tự động</h3><label><input type="checkbox" name="remindEnabled" ' +
        (cfg.remindEnabled ? "checked" : "") +
        '>Bật thông báo nhắc trước giờ học / hạn nộp</label><div class="pair"><div><label for="remindMinutes">Nhắc trước</label><select id="remindMinutes" name="remindMinutes">' +
        opts(
          {
            5: "5 phút",
            10: "10 phút",
            15: "15 phút",
            30: "30 phút",
            60: "60 phút",
          },
          String(cfg.remindMinutes || 15),
        ) +
        '</select></div><div style="display:flex;align-items:end"><button type="button" id="reqNotifBtn" class="compact">' +
        (notifPerm === "granted"
          ? "Đã cấp quyền thông báo web"
          : "Bật quyền thông báo web") +
        "</button></div></div></div>" +
        '<label><input type="checkbox" name="replanNow" checked>Xếp lại việc linh hoạt ngay sau khi lưu</label>' +
        "</div>" +
        '<div id="stab-ai" hidden>' +
        '<div class="settings-group" style="margin-top:8px"><h3>' +
        icon("sparkles") +
        ' Trợ lý AI đọc tin nhắn & ảnh (Tùy chọn)</h3><p class="muted" style="font-size:0.83rem">Mặc định tắt. Khi bật, AI thay thế bộ lọc quy tắc trên Zalo (chỉ gửi tin nhắn mới) và hỗ trợ quét ảnh chụp thời khóa biểu. API Key lưu riêng trên trình duyệt, không xuất vào tệp sao lưu.</p><label for="aiProvider">Nhà cung cấp AI</label><select id="aiProvider" name="aiProvider">' +
        opts(
          {
            off: "Tắt (chỉ dùng quy tắc cục bộ miễn phí)",
            gemini: "Google Gemini API (dùng API Key cá nhân)",
            ollama: "Ollama chạy cục bộ trên máy (Local LLM)",
          },
          cfg.aiProvider || "off",
        ) +
        '</select><div id="aiFields"><div class="pair"><div>' +
        field(
          "aiModel",
          "Tên model",
          "text",
          cfg.aiModel || "gemini-2.5-flash",
          'placeholder="gemini-2.5-flash hoặc qwen2.5:7b"',
        ) +
        '</div><div id="aiKeyWrap">' +
        field(
          "aiKey",
          "Gemini API Key",
          "password",
          aiKey,
          'autocomplete="off" placeholder="AIza..."',
        ) +
        '</div></div><div id="ollamaWrap">' +
        field(
          "ollamaUrl",
          "Địa chỉ Ollama local",
          "url",
          cfg.ollamaUrl || "http://127.0.0.1:11434",
        ) +
        '</div><div class="backup-row"><button type="button" id="testAiBtn" class="compact">Kiểm tra kết nối AI</button><small id="aiTestMsg" class="muted"></small></div></div></div>' +
        "</div>" +
        '<div id="stab-backup" hidden>' +
        '<div class="settings-group" style="margin-top:8px"><h3>' +
        icon("calendar-days") +
        ' Xuất lịch sang điện thoại (.ics)</h3><p class="muted" style="font-size:0.83rem">Xuất toàn bộ lịch đang mở thành tệp .ics để nhập vào Google Calendar hoặc Apple Calendar xem trên điện thoại.</p><div class="backup-row"><button type="button" id="exportIcs" class="compact primary">' +
        icon("download") +
        " Tải lịch (.ics)</button></div></div>" +
        '<div class="settings-group"><h3>' +
        icon("shield") +
        ' Sao lưu & Khôi phục dữ liệu</h3><p class="muted" style="font-size:0.83rem">Dữ liệu hiện lưu trong trình duyệt. Không chia sẻ bản sao lưu đầy đủ nếu có link iCal cá nhân hoặc trích đoạn chat nội bộ.</p><div class="backup-row">' +
        '<button type="button" id="exportJson" class="compact">' +
        icon("download") +
        " Sao lưu đầy đủ (.json)</button>" +
        '<button type="button" id="exportCleanJson" class="compact">' +
        icon("shield") +
        " Bản đã ẩn thông tin nhạy cảm</button>" +
        '<button type="button" id="importJsonBtn" class="compact">' +
        icon("upload") +
        " Khôi phục từ JSON</button>" +
        '<input type="file" id="importJsonFile" accept=".json,application/json" hidden>' +
        (hasDemo
          ? '<button type="button" id="clearDemo" class="compact btn-danger">' +
            icon("trash-2") +
            " Xóa dữ liệu mẫu</button>"
          : "") +
        '<button type="button" id="clearAll" class="compact btn-danger">' +
        icon("trash-2") +
        " Xóa toàn bộ dữ liệu</button>" +
        "</div></div></div>",
      async (f) => {
        const workStart = f.get("workStart"),
          workEnd = f.get("workEnd"),
          useBreak = f.has("useBreak"),
          breakStart = f.get("breakStart"),
          breakEnd = f.get("breakEnd"),
          theme = f.get("theme"),
          aiProvider = f.get("aiProvider"),
          aiModel = f.get("aiModel").trim(),
          ollamaUrl = f.get("ollamaUrl").trim();
        if (!workStart || !workEnd || workStart >= workEnd)
          throw Error("Giờ bắt đầu phải trước giờ kết thúc làm việc.");
        if (useBreak && (!breakStart || !breakEnd || breakStart >= breakEnd))
          throw Error("Khung giờ nghỉ trưa không hợp lệ.");
        if (aiProvider === "gemini") setAiKey(f.get("aiKey"));
        const res = await change((st) => {
          st.settings = LG.normalize({
            settings: {
              workStart,
              workEnd,
              useBreak,
              breakStart: breakStart || "12:00",
              breakEnd: breakEnd || "13:00",
              theme,
              remindEnabled: f.has("remindEnabled"),
              remindMinutes: Number(f.get("remindMinutes")) || 15,
              aiProvider,
              aiModel:
                aiModel ||
                (aiProvider === "ollama" ? "qwen2.5:7b" : "gemini-2.5-flash"),
              ollamaUrl: ollamaUrl || "http://127.0.0.1:11434",
            },
          }).settings;
          LG.log(st, "Cập nhật cài đặt hệ thống");
          return f.has("replanNow") ? LG.plan(st) : null;
        });
        say(
          res
            ? "Đã lưu cài đặt · " + res.moved + " việc được xếp lại giờ."
            : "Đã lưu cài đặt.",
        );
      },
      "Lưu cài đặt",
    );
    const switchTab = (name) => {
      document.querySelectorAll("[data-stab]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.stab === name);
      });
      for (const id of ["general", "ai", "backup"]) {
        if ($("stab-" + id)) $("stab-" + id).hidden = id !== name;
      }
    };
    document.querySelectorAll("[data-stab]").forEach((btn) => {
      btn.onclick = () => switchTab(btn.dataset.stab);
    });
    switchTab(initialTab);
    const syncAiVisibility = () => {
      const p = $("aiProvider").value;
      $("aiFields").hidden = p === "off";
      $("aiKeyWrap").hidden = p !== "gemini";
      $("ollamaWrap").hidden = p !== "ollama";
      if (p === "ollama" && $("aiModel").value === "gemini-2.5-flash")
        $("aiModel").value = "qwen2.5:7b";
      if (p === "gemini" && $("aiModel").value === "qwen2.5:7b")
        $("aiModel").value = "gemini-2.5-flash";
    };
    $("aiProvider").onchange = syncAiVisibility;
    syncAiVisibility();
    $("exportIcs").onclick = () => {
      const icsText = LG.toIcs(state);
      const blob = new Blob([icsText], { type: "text/calendar;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "lich-gon-" + day() + ".ics";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      say("Đã xuất lịch ra tệp .ics cho Google / Apple Calendar.");
    };
    $("reqNotifBtn").onclick = async () => {
      if (!("Notification" in globalThis)) {
        $("formError").textContent =
          "Trình duyệt này không hỗ trợ Notification API.";
        return;
      }
      const perm = await Notification.requestPermission();
      $("reqNotifBtn").textContent =
        perm === "granted"
          ? "Đã cấp quyền thông báo web"
          : "Chưa được cấp quyền (" + perm + ")";
    };
    $("testAiBtn").onclick = async () => {
      const msg = $("aiTestMsg");
      msg.textContent = "Đang kiểm tra…";
      try {
        const res = await LGAI.testConnection(
          {
            aiProvider: $("aiProvider").value,
            aiModel: $("aiModel").value.trim(),
            ollamaUrl: $("ollamaUrl").value.trim(),
          },
          $("aiKey").value,
        );
        msg.textContent = res;
      } catch (err) {
        msg.textContent = err.message;
      }
    };
    const downloadJson = (payload, suffix) => {
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "lich-gon-" + suffix + "-" + day() + ".json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    $("exportJson").onclick = () => {
      downloadJson(state, "backup");
      say("Đã tải xuống bản sao lưu đầy đủ (.json).");
    };
    $("exportCleanJson").onclick = () => {
      downloadJson(sanitizeBackupState(state), "backup-an-thong-tin");
      say("Đã tải xuống bản sao lưu đã ẩn URL bí mật và trích đoạn chat.");
    };
    $("importJsonBtn").onclick = () => $("importJsonFile").click();
    $("importJsonFile").onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        if (
          parsed?.version !== 1 ||
          !Array.isArray(parsed.items) ||
          !Array.isArray(parsed.sources) ||
          !Array.isArray(parsed.pending) ||
          !parsed.seen ||
          !Array.isArray(parsed.logs)
        )
          throw Error("Tệp JSON không đúng định dạng sao lưu của Lịch Gọn.");
        const normalized = LG.normalize(parsed);
        close();
        confirmBox(
          "Khôi phục từ sao lưu",
          "Khôi phục " +
            normalized.items.length +
            " mục lịch và " +
            normalized.sources.length +
            " nguồn từ tệp? Dữ liệu hiện tại trên trình duyệt sẽ được thay thế.",
          async () => {
            await change((st) => {
              Object.assign(st, normalized);
              LG.log(st, "Khôi phục dữ liệu từ bản sao lưu JSON");
            });
            say("Đã khôi phục dữ liệu từ sao lưu.");
          },
        );
      } catch (err) {
        $("formError").textContent = err.message;
      }
    };
    if ($("clearDemo"))
      $("clearDemo").onclick = () => {
        close();
        confirmBox(
          "Xóa dữ liệu mẫu",
          "Xóa toàn bộ các mục và nguồn có tên Dữ liệu mẫu?",
          async () => {
            await change((st) => {
              const demoIds = new Set(
                st.sources.filter((s) => s.name === "Dữ liệu mẫu").map((s) => s.id),
              );
              st.sources = st.sources.filter((s) => !demoIds.has(s.id));
              st.items = st.items.filter((i) => !demoIds.has(i.source));
              st.pending = st.pending.filter((p) => !demoIds.has(p.source));
              LG.log(st, "Đã xóa dữ liệu mẫu");
            });
            say("Đã xóa dữ liệu mẫu.");
          },
        );
      };
    $("clearAll").onclick = () => {
      close();
      confirmBox(
        "Xóa toàn bộ dữ liệu",
        "Xóa sạch toàn bộ công việc, nguồn lịch, hàng chờ và nhật ký trên trình duyệt này? Thao tác không thể hoàn tác.",
        async () => {
          await change((st) => {
            const keepSettings = st.settings;
            Object.assign(st, LG.empty(), { settings: keepSettings });
            LG.log(st, "Đặt lại toàn bộ dữ liệu");
          });
          say("Đã xóa toàn bộ dữ liệu lịch.");
        },
      );
    };
  }
  function sourceForm(old) {
    const base = old || {},
      draftId = old?.id || uid(),
      choices = { ...types };
    delete choices.file;
    const presetHtml =
      !old && globalThis.LGPresets?.list?.length
        ? '<label>Mẫu cấu hình nhanh</label><div class="preset-row">' +
          LGPresets.list
            .map(
              (pr) =>
                '<button type="button" class="preset-chip" data-preset="' +
                h(pr.id) +
                '" title="' +
                h(pr.desc) +
                '">' +
                h(pr.label) +
                "</button>",
            )
            .join("") +
          "</div>"
        : "";
    modal(
      old ? "Cấu hình nguồn" : "Thêm nguồn",
      presetHtml +
        '<label for="stype">Loại nguồn</label><select id="stype" name="stype">' +
        opts(choices, base.type || "zalo") +
        "</select>" +
        field(
          "name",
          "Tên hiển thị",
          "text",
          base.name,
          'required maxlength="90"',
        ) +
        field(
          "url",
          "Địa chỉ trang hoặc đường dẫn lịch",
          "url",
          base.url || "https://chat.zalo.me/",
          "required",
        ) +
        '<div id="pickerBox" class="picker-box" hidden><small>Trang dạng thẻ hoặc danh sách? Bấm nút để chọn trực tiếp trên trang web thay vì tự viết CSS selector.</small><button type="button" id="pickWebBtn" class="compact">' +
        icon("crosshair") +
        " Chọn trực quan trên trang web</button></div>" +
        '<div id="zfields">' +
        field(
          "group",
          "Tên chính xác của nhóm hoặc người dùng Zalo",
          "text",
          base.group,
        ) +
        field(
          "since",
          "Bắt đầu đọc từ ngày",
          "date",
          base.since || dateAt(day(), -2),
        ) +
        '<small>Lần đầu đọc từ ngày này. Những lần sau đọc 72 giờ gần nhất; nếu bật AI sẽ chỉ phân tích tin nhắn mới.</small><label><input type="checkbox" name="switchGroup" ' +
        ((old ? base.switchGroup : true) ? "checked" : "") +
        '>Tự mở tab nền & tự tìm kiếm nhóm/người dùng này trên Zalo Web (Zalo sẽ đánh dấu đã xem).</label></div><div id="freshfields"><label><input type="checkbox" name="fresh" id="fresh">Tải lại URL trong tab tạm ẩn (không cần mở sẵn tab)</label><small>Bỏ chọn nếu cần đọc đúng bộ lọc hoặc tuần đang hiện trên tab.</small></div><div id="crawlfields"><label><input type="checkbox" name="crawlLinks" id="crawlLinks" ' +
        (base.crawlLinks ? "checked" : "") +
        '>Tự động đọc ngầm các trang con từ trang mẹ (ví dụ 1 trang tổng → 6 môn học, không cần mở nhiều tab)</label><div id="crawlDetail" class="pair"><div>' +
        field(
          "linkPattern",
          "Lọc đường dẫn con chứa chuỗi (tùy chọn)",
          "text",
          base.linkPattern,
          'placeholder="/course/view.php hoặc /tasks/"',
        ) +
        "</div><div>" +
        field(
          "maxChildPages",
          "Số trang con tối đa",
          "number",
          base.maxChildPages || 12,
          'min="1" max="25"',
        ) +
        "</div></div></div><div id=\"trustfields\"><label><input type=\"checkbox\" name=\"trustSource\" " +
        (base.trustSource ? "checked" : "") +
        '>Tin cậy nguồn này (tự áp dụng lịch cố định, không cần duyệt từng buổi ở Chờ xác nhận)</label></div><div id="icsfields"><label><input type="checkbox" name="asTasks" ' +
        (base.asTasks ? "checked" : "") +
        '>Dùng ngày sự kiện làm hạn nộp (lịch LMS)</label></div><details id="advanced"><summary>Tùy chỉnh nâng cao (chỉ dùng khi trang web không tự đọc được)</summary>' +
        field(
          "scope",
          "Vùng chứa danh sách hoặc khung tin nhắn (để trống nếu tự nhận)",
          "text",
          base.scope,
        ) +
        field(
          "linkSelector",
          "Vùng link trang con trên trang mẹ (để trống dùng mặc định)",
          "text",
          base.linkSelector,
        ) +
        '<div id="cardfields"><label><input type="checkbox" name="fixedWeb" ' +
        (base.fixedWeb ? "checked" : "") +
        '>Các mục trên trang này là lịch cố định (buổi họp, ca làm)</label><p class="muted">Nên dùng nút "Chọn trực quan trên trang web" ở trên để tự điền các ô dưới đây.</p>' +
        field("cardRow", "Vùng của từng thẻ công việc", "text", base.cardRow) +
        ["title", "due", "start", "key"]
          .map((k, n) =>
            field(
              "card_" + k,
              [
                "Ô tên việc (ví dụ h3)",
                "Ô hạn chót (ví dụ time.due)",
                "Ô giờ bắt đầu (nếu có)",
                "Ô mã việc (nếu có)",
              ][n],
              "text",
              base.card?.[k],
            ),
          )
          .join("") +
        '</div><div id="chatselectors">' +
        field("headerSelector", "Vùng tiêu đề tên nhóm (nâng cao)", "text", base.header) +
        field("searchInput", "Vùng ô tìm kiếm Zalo (nâng cao)", "text", base.searchInput) +
        field("rowSelector", "Vùng từng tin nhắn (nâng cao)", "text", base.row) +
        field(
          "textSelector",
          "Vùng nội dung chữ trong tin (nâng cao)",
          "text",
          base.body,
        ) +
        '</div><div id="periodfields">' +
        field(
          "periods",
          "Giờ từng tiết (ví dụ 1=07:00-07:50, 2=08:00-08:50)",
          "text",
          Object.entries(base.periodMap || {})
            .map(([k, v]) => k + "=" + v.join("-"))
            .join(", "),
        ) +
        '</div><div id="mapfields"><p class="muted">Điền tên tiêu đề đúng như trên bảng. Để trống để nhận diện tự động.</p>' +
        ["key", "title", "date", "start", "end", "due", "location", "minutes"]
          .map((k, i) =>
            field(
              "map_" + k,
              [
                "Mã riêng của mục",
                "Tên việc / môn",
                "Ngày",
                "Giờ bắt đầu",
                "Giờ kết thúc",
                "Hạn chót",
                "Địa điểm",
                "Thời lượng phút",
              ][i],
              "text",
              base.map?.[k],
            ),
          )
          .join("") +
        "</div></details>",
      async (f) => {
        const type = f.get("stype"),
          url = LG.safeUrl(f.get("url")),
          name = f.get("name").trim();
        if (!url || !name)
          throw Error("Cần tên nguồn và địa chỉ http(s) hợp lệ.");
        if (
          type === "zalo" &&
          (!f.get("group").trim() ||
            !f.get("since") ||
            new URL(url).hostname !== "chat.zalo.me")
        )
          throw Error("Điền tên nhóm, mốc bắt đầu và URL chat.zalo.me.");
        const map = {};
        for (const [k, v] of f)
          if (k.startsWith("map_") && v.trim()) map[k.slice(4)] = v.trim();
        for (const k of [
          "scope",
          "linkSelector",
          "headerSelector",
          "searchInput",
          "rowSelector",
          "textSelector",
        ])
          if (f.get(k)?.trim()) document.querySelector(f.get(k));
        const periodMap = {};
        for (const part of (f.get("periods") || "")
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean)) {
          const m = part.match(
            /^(\d{1,2})\s*=\s*((?:[01]\d|2[0-3]):[0-5]\d)\s*-\s*((?:[01]\d|2[0-3]):[0-5]\d)$/,
          );
          if (!m || m[2] >= m[3])
            throw Error("Giờ tiết cần có dạng 1=07:00-07:50.");
          periodMap[m[1]] = [m[2], m[3]];
        }
        const fields = {
          cardRow: f.get("cardRow").trim(),
          fixedWeb: type === "web" && f.has("fixedWeb"),
          card: Object.fromEntries(
            ["title", "due", "start", "key"].map((k) => [
              k,
              f.get("card_" + k).trim(),
            ]),
          ),
          periodMap,
          fresh: f.has("fresh"),
          crawlLinks: (type === "moodle" || type === "web") && f.has("crawlLinks"),
          linkSelector: (f.get("linkSelector") || "").trim(),
          linkPattern: (f.get("linkPattern") || "").trim(),
          maxChildPages: Math.min(25, Math.max(1, Number(f.get("maxChildPages")) || 12)),
          trustSource: (type === "ute" || type === "web") && f.has("trustSource"),
          id: draftId,
          name,
          type,
          url,
          group: f.get("group").trim(),
          since: f.get("since"),
          switchGroup: f.has("switchGroup"),
          scope: f.get("scope").trim(),
          searchInput: (f.get("searchInput") || "").trim(),
          row: f.get("rowSelector").trim(),
          body: f.get("textSelector").trim(),
          header: f.get("headerSelector").trim(),
          map,
          asTasks: f.has("asTasks"),
        };
        if (type === "web" && fields.cardRow) {
          if (!fields.card.title || !(fields.card.due || fields.card.start))
            throw Error(
              "Nguồn dạng thẻ cần bộ chọn tên và hạn hoặc giờ bắt đầu.",
            );
          for (const sel of [fields.cardRow, ...Object.values(fields.card)])
            if (sel) document.querySelector(sel);
        }
        if (old && (old.url !== url || old.type !== type))
          throw Error(
            "Để đổi sang trang web hoặc loại nguồn khác, hãy thêm nguồn mới. Riêng tên nhóm Zalo có thể sửa trực tiếp.",
          );
        if (
          WebHelper.available() &&
          !(await (WebHelper.local
            ? chrome.permissions.request({ origins: [LGConnect.pattern(url)] })
            : WebHelper.grant(fields)))
        )
          throw Error("Trình duyệt chưa cấp quyền cho tên miền.");
        await change((s) => {
          if (old)
            Object.assign(
              s.sources.find((x) => x.id === old.id),
              fields,
            );
          else s.sources.push(fields);
          LG.log(s, "Cấu hình nguồn · " + name);
        });
        say("Đã lưu nguồn. Bấm Cập nhật lịch để đọc.");
      },
    );
    const toggle = (preset = false) => {
      const t = $("stype").value,
        z = t === "zalo";
      $("zfields").hidden = !z;
      $("pickerBox").hidden = t !== "web";
      $("freshfields").hidden = z || t === "ics";
      $("crawlfields").hidden = t !== "moodle" && t !== "web";
      $("trustfields").hidden = t !== "ute" && t !== "web";
      $("fresh").checked = preset
        ? t === "web" || t === "moodle"
        : (base.fresh ?? (t === "web" || t === "moodle"));
      $("icsfields").hidden = t !== "ics";
      $("advanced").hidden = t === "ics";
      $("chatselectors").hidden = !z;
      $("cardfields").hidden = t !== "web";
      $("mapfields").hidden = z;
      $("periodfields").hidden = t !== "ute";
      if (preset) {
        $("url").value =
          {
            zalo: "https://chat.zalo.me/",
            moodle: "https://utexlms.hcmute.edu.vn/my/",
            ute: "https://online.hcmute.edu.vn/",
          }[t] || "";
        if ($("crawlLinks")) $("crawlLinks").checked = t === "moodle";
      }
      if ($("crawlDetail") && $("crawlLinks"))
        $("crawlDetail").hidden = !$("crawlLinks").checked;
    };
    if ($("crawlLinks"))
      $("crawlLinks").onchange = () => {
        $("crawlDetail").hidden = !$("crawlLinks").checked;
      };
    $("stype").onchange = () => toggle(true);
    toggle();
    for (const chip of document.querySelectorAll("[data-preset]")) {
      chip.onclick = () => {
        const pr = LGPresets.get(chip.dataset.preset);
        if (!pr) return;
        document
          .querySelectorAll("[data-preset]")
          .forEach((c) => c.classList.toggle("active", c === chip));
        $("stype").value = pr.type;
        toggle(false);
        $("name").value = pr.name || "";
        if (pr.url !== undefined) $("url").value = pr.url;
        if (typeof pr.fresh === "boolean") $("fresh").checked = pr.fresh;
        if (typeof pr.crawlLinks === "boolean" && $("crawlLinks")) {
          $("crawlLinks").checked = pr.crawlLinks;
          $("crawlDetail").hidden = !pr.crawlLinks;
        }
        if (pr.periodMap) {
          $("periods").value = Object.entries(pr.periodMap)
            .map(([k, v]) => k + "=" + v.join("-"))
            .join(", ");
          $("advanced").open = true;
        }
      };
    }
    if ($("pickWebBtn"))
      $("pickWebBtn").onclick = async () => {
        const url = LG.safeUrl($("url").value);
        if (!url) {
          $("formError").textContent =
            "Nhập địa chỉ trang web hợp lệ trước khi chọn trực quan.";
          return;
        }
        if (!WebHelper.available()) {
          $("formError").textContent =
            "Cần kết nối tiện ích trình duyệt để mở bộ chọn trực quan.";
          return;
        }
        $("formError").textContent = "";
        $("pickWebBtn").disabled = true;
        try {
          const tempSource = {
            id: draftId,
            name: $("name").value.trim() || "Nguồn web",
            type: "web",
            url,
          };
          const granted = await (WebHelper.local
            ? chrome.permissions.request({ origins: [LGConnect.pattern(url)] })
            : WebHelper.grant(tempSource));
          if (!granted)
            throw Error("Trình duyệt chưa cấp quyền truy cập trang web này.");
          const res = await (WebHelper.local
            ? LGConnect.pick(url)
            : WebHelper.pick(url));
          if (res?.cancelled) return;
          $("cardRow").value = res.cardRow || "";
          $("card_title").value = res.card?.title || "";
          $("card_due").value = res.card?.due || "";
          $("advanced").open = true;
          say("Đã nhận diện " + (res.count || 0) + " thẻ công việc từ trang web.");
        } catch (err) {
          $("formError").textContent = err.message;
        } finally {
          $("pickWebBtn").disabled = false;
        }
      };
  }
  function aiScanModal() {
    const cfg = state.settings || LG.defaultSettings();
    if (cfg.aiProvider === "off") {
      modal(
        "Quét ảnh & văn bản bằng AI",
        "<p>Tính năng AI hiện đang <strong>tắt</strong>. Bật Google Gemini API (dùng API Key cá nhân) hoặc Ollama local trong <b>Cài đặt → Trợ lý AI</b> để quét ảnh chụp thời khóa biểu hoặc đoạn chat dài.</p>",
        () => settingsModal("ai"),
        "Mở cài đặt AI",
      );
      return;
    }
    let imageBase64 = "",
      mimeType = "";
    modal(
      "Quét ảnh / Tin nhắn bằng AI",
      '<p class="muted" style="font-size:0.86rem">Dán đoạn hội thoại (nhiều tin nhắn), thông báo học vụ, hoặc dán/tải ảnh chụp thời khóa biểu (hỗ trợ <code>Ctrl+V</code> ảnh trực tiếp).</p>' +
        '<label for="aiText">Nội dung văn bản / đoạn chat</label><textarea id="aiText" name="aiText" rows="5" placeholder="Ví dụ: Tuần sau thứ 4 nộp báo cáo lúc 18h, nghỉ buổi thứ 6..."></textarea>' +
        '<div class="dropzone" id="aiDrop"><label for="aiImgFile" style="margin:0;cursor:pointer">' +
        icon("image") +
        ' Chọn ảnh hoặc bấm Ctrl+V để dán ảnh lịch</label><input id="aiImgFile" type="file" accept="image/*" hidden><div id="aiPreview"></div></div>' +
        '<label><input type="checkbox" name="queueAll" checked>Đưa vào mục Chờ xác nhận để kiểm tra trước khi thêm vào lịch</label>',
      async (f) => {
        const text = f.get("aiText");
        const items = await LGAI.extractFromInput(
          { text, imageBase64, mimeType },
          cfg,
          getAiKey(),
        );
        if (!items.length)
          throw Error("AI không tìm thấy công việc hay lịch trình nào trong nội dung này.");
        const queueAll = f.has("queueAll");
        const counts = { added: 0, updated: 0, review: 0, same: 0 };
        await change((st) => {
          let src = st.sources.find(
            (x) => x.type === "file" && x.name === "AI Trích xuất",
          );
          if (!src) {
            src = {
              id: uid(),
              type: "file",
              name: "AI Trích xuất",
              filename: "Văn bản / Hình ảnh",
            };
            st.sources.push(src);
          }
          src.last = new Date().toISOString();
          for (const c of items) {
            if (queueAll) c.review = true;
            counts[LG.upsert(st, src, c)]++;
          }
          if (!queueAll) LG.plan(st);
          LG.log(
            st,
            "AI Trích xuất · " +
              counts.added +
              " mới · " +
              counts.review +
              " chờ xác nhận",
          );
        });
        if (counts.review > 0) navigate("review");
        say(
          "AI đã trích xuất " +
            items.length +
            " mục (" +
            counts.added +
            " đã thêm, " +
            counts.review +
            " chờ xác nhận).",
        );
      },
      "Phân tích bằng AI",
    );
    const loadImageFile = (file) => {
      if (!file || !file.type.startsWith("image/")) return;
      if (file.size > 6 * 1024 * 1024) {
        $("formError").textContent = "Chọn ảnh tối đa 6 MB.";
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || "");
        const comma = res.indexOf(",");
        imageBase64 = comma >= 0 ? res.slice(comma + 1) : "";
        mimeType = file.type;
        $("aiPreview").innerHTML = '<img alt="Ảnh xem trước" src="' + res + '">';
      };
      reader.readAsDataURL(file);
    };
    $("aiImgFile").onchange = (e) => loadImageFile(e.target.files?.[0]);
    $("modal").onpaste = (e) => {
      const img = [...(e.clipboardData?.items || [])].find((it) =>
        it.type.startsWith("image/"),
      );
      if (img) loadImageFile(img.getAsFile());
    };
  }
  function applyBatch(s, src, batch) {
    const counts = { added: 0, updated: 0, review: 0, same: 0 };
    for (const c of batch.items) counts[LG.upsert(s, src, c)]++;
    const summary =
      counts.added +
      " mới · " +
      counts.updated +
      " đổi · " +
      counts.review +
      " chờ xác nhận";
    src.last = new Date().toISOString();
    src.note = batch.notes.slice(0, 5).join(" · ");
    if (!batch.notes.length) src.complete = src.last;
    LG.log(s, src.name + " · " + summary + (src.note ? " · " + src.note : ""));
    return summary;
  }
  function importFile(old) {
    modal(
      "Nhập lịch từ tệp",
      field(
        "fileName",
        "Tên bộ lịch",
        "text",
        old?.name || "Lịch nhập từ tệp",
        "required",
      ) +
        '<label for="upload">Tệp CSV hoặc iCalendar (.ics)</label><input id="upload" name="upload" type="file" accept=".csv,.ics" required><p class="muted">CSV hỗ trợ các cột id, title, kind, start, due, minutes, location. Nhập lại cùng nguồn để cập nhật theo ID.</p><label><input type="checkbox" name="asTasks" ' +
        (old?.asTasks ? "checked" : "") +
        ">Lấy hạn nộp từ lịch ICS của LMS</label>",
      async (f) => {
        const file = f.get("upload");
        if (!file?.size || file.size > 5000000)
          throw Error("Chọn tệp tối đa 5 MB.");
        const text = (await file.text()).replace(/^\uFEFF/, ""),
          name = f.get("fileName").trim();
        if (!name) throw Error("Nhập tên bộ lịch.");
        const batch = /\.ics$/i.test(file.name)
          ? LGImport.ics(text, f.has("asTasks"))
          : LGImport.fromTable(LGImport.csv(text));
        const result = await change((s) => {
          let src = old
            ? s.sources.find((x) => x.id === old.id)
            : s.sources.find(
                (x) =>
                  x.type === "file" &&
                  x.name === name &&
                  x.filename === file.name,
              );
          if (!src) {
            src = { id: uid(), type: "file" };
            s.sources.push(src);
          }
          Object.assign(src, {
            name,
            filename: file.name,
            asTasks: f.has("asTasks"),
          });
          return applyBatch(s, src, batch);
        });
        say(
          result +
            (batch.notes.length ? " · Xem cảnh báo trong thẻ nguồn." : ""),
        );
      },
      "Nhập lịch",
    );
  }
  async function sync(only, backfill = false) {
    if (busy) return;
    if (!navigator.onLine) {
      say("Đang ngoại tuyến. Bạn vẫn có thể sửa lịch đã lưu.");
      return;
    }
    const list = state.sources.filter(
      (s) => s.type !== "file" && (!only || only === s.id),
    );
    if (!list.length) {
      navigate("sources");
      say("Thêm nguồn web hoặc dùng Nhập tệp CSV / ICS để tạo lịch ban đầu.");
      return;
    }
    if (!WebHelper.available()) {
      navigate("sources");
      say(
        "Mở trang lịch trong Chrome hoặc Edge rồi bấm biểu tượng tiện ích Lịch Gọn để ghép kết nối.",
      );
      return;
    }
    busy = true;
    syncCancel = false;
    $("sync").disabled = true;
    $("sync").classList.add("syncing");
    syncRows = list.map((s) => ({
      id: s.id,
      name: s.name,
      url: s.url || "",
      status: "wait",
      detail: "Đang chờ lượt…",
    }));
    renderSyncPanel();
    let good = 0,
      failed = 0,
      partial = 0;
    try {
      for (const source of list) {
        const rowState = syncRows.find((r) => r.id === source.id);
        if (syncCancel) {
          if (rowState) {
            rowState.status = "skip";
            rowState.detail = "Đã dừng theo yêu cầu";
            renderSyncPanel();
          }
          continue;
        }
        if (rowState) {
          rowState.status = "run";
          rowState.detail = "Đang đọc nguồn…";
          renderSyncPanel();
        }
        say("Đang đọc " + source.name + "…");
        try {
          const initial = source.since
            ? new Date(source.since + "T00:00").getTime()
            : 0;
          const cut = Math.max(
            initial,
            backfill
              ? source.complete
                ? new Date(source.complete).getTime()
                : initial
              : source.last
                ? Date.now() - 72 * 3600000
                : initial || Date.now() - 72 * 3600000,
          );
          const batch = await (
            WebHelper.local ? LGConnect.read : WebHelper.read
          )(source, new Date(cut).toISOString());
          let processedAiKeys = [];
          if (
            source.type === "zalo" &&
            batch.rawRows?.length &&
            state.settings?.aiProvider &&
            state.settings.aiProvider !== "off" &&
            globalThis.LGAI
          ) {
            try {
              if (rowState) {
                rowState.detail = "Đang phân tích tin nhắn mới bằng AI…";
                renderSyncPanel();
              }
              say("Đang phân tích tin nhắn mới của " + source.name + " bằng AI…");
              const aiRes = await LGAI.extractFromChat(
                batch.rawRows,
                state.settings,
                getAiKey(),
                source.aiSeenKeys || [],
              );
              batch.items = aiRes.items;
              processedAiKeys = aiRes.processedKeys || [];
            } catch (aiErr) {
              batch.notes.push(
                "AI bỏ qua (" + aiErr.message + "), dùng bộ lọc quy tắc.",
              );
            }
          }
          if (
            source.type === "zalo" &&
            source.complete &&
            new Date(source.complete).getTime() < cut - 60000
          )
            batch.notes.push(
              "Có khoảng trống trước cửa sổ 72 giờ của lần cập nhật này.",
            );
          let summaryText = "";
          const saved = await change((s) => {
            const src = s.sources.find((x) => x.id === source.id);
            if (!src) return false;
            if (processedAiKeys.length) {
              src.aiSeenKeys = Array.from(
                new Set([...(src.aiSeenKeys || []), ...processedAiKeys]),
              ).slice(-300);
            }
            summaryText = applyBatch(s, src, batch);
            return true;
          });
          if (saved) {
            good++;
            if (batch.notes.length) partial++;
            if (rowState) {
              rowState.status = batch.notes.length ? "warn" : "ok";
              rowState.detail =
                summaryText +
                (batch.notes.length ? " · " + batch.notes[0] : "");
              renderSyncPanel();
            }
          }
        } catch (e) {
          failed++;
          if (rowState) {
            rowState.status = "err";
            rowState.detail = e.message;
            renderSyncPanel();
          }
          await change((s) => {
            const src = s.sources.find((x) => x.id === source.id);
            if (src) {
              src.note = e.message;
              LG.log(s, "Chưa đọc được " + src.name + " · " + e.message);
            }
          });
        }
      }
      let extra = "";
      if (good) {
        const p = await change((s) => LG.plan(s));
        extra =
          " · " + p.moved + " việc đổi giờ · " + p.unplaced + " chưa xếp được";
        if (!WebHelper.local && WebHelper.available())
          WebHelper.markSynced().catch(() => {});
      }
      say(
        (syncCancel ? "Đã dừng giữa chừng · " : "") +
          "Đã đọc " +
          good +
          "/" +
          list.length +
          " nguồn · " +
          partial +
          " đọc một phần · " +
          failed +
          " lỗi" +
          extra +
          ".",
      );
    } finally {
      busy = false;
      $("sync").classList.remove("syncing");
      renderSyncPanel();
      updateNetwork();
    }
  }
  function applyPendingEntry(st, p) {
    const src = st.sources.find((x) => x.id === p.source);
    if (!src || !p.c?.title) return false;
    const target = p.match ? st.items.find((x) => x.id === p.match) : null;
    if (p.c.action === "cancel" && !target) return false;
    if (p.c.kind === "fixed" && p.c.action !== "cancel" && !p.c.start?.includes("T"))
      return false;
    LG.upsert(st, src, p.c, target || undefined, true);
    return true;
  }
  async function pickZaloGroupsModal() {
    if (!WebHelper.available()) {
      say("Cần kết nối tiện ích Chrome/Edge để đọc danh sách nhóm Zalo.");
      return;
    }
    say("Đang đọc danh sách nhóm từ Zalo Web…");
    const zaloUrl = "https://chat.zalo.me/";
    const probe = {
      id: "zalo-scan",
      name: "Đọc danh sách hội thoại Zalo",
      type: "zalo",
      url: zaloUrl,
      group: "(Đọc danh sách nhóm)",
      since: day(),
      ephemeral: true,
    };
    const granted = await (WebHelper.local
      ? chrome.permissions.request({ origins: [LGConnect.pattern(zaloUrl)] })
      : WebHelper.grant(probe));
    if (!granted) {
      say("Chưa cấp quyền truy cập chat.zalo.me.");
      return;
    }
    const groups = await (WebHelper.local
      ? LGConnect.listZaloGroups()
      : WebHelper.listZaloGroups());
    const existing = new Set(
      state.sources.filter((s) => s.type === "zalo").map((s) => s.group),
    );
    const listHtml = groups
      .map((g, idx) => {
        const added = existing.has(g);
        return (
          '<label style="font-weight:500;margin:6px 0"><input type="checkbox" name="zgrp" value="' +
          h(g) +
          '" ' +
          (added ? "disabled checked" : "") +
          ">" +
          h(g) +
          (added ? ' <small class="muted">(đã thêm)</small>' : "") +
          "</label>"
        );
      })
      .join("");
    modal(
      "Chọn nhanh nhóm / người dùng Zalo",
      '<p class="muted" style="font-size:0.86rem">Đánh dấu các nhóm lớp, nhóm dự án hoặc người thường báo lịch trên Zalo Web để thêm nhanh nhiều nguồn cùng lúc.</p>' +
        field("zsince", "Bắt đầu đọc từ ngày", "date", dateAt(day(), -2), "required") +
        '<div class="settings-group" style="max-height:260px;overflow:auto">' +
        listHtml +
        "</div>",
      async (f) => {
        const chosen = f.getAll("zgrp").filter((g) => g && !existing.has(g));
        const since = f.get("zsince");
        if (!chosen.length) throw Error("Hãy chọn ít nhất 1 nhóm mới.");
        const created = chosen.map((g) => ({
          id: uid(),
          name: g,
          type: "zalo",
          url: zaloUrl,
          group: g,
          since,
          switchGroup: true,
          scope: "",
          row: "",
          body: "",
          header: "",
          searchInput: "",
          map: {},
          periodMap: {},
          card: {},
        }));
        if (!WebHelper.local) {
          const ok = await WebHelper.grantBatch(created);
          if (!ok) throw Error("Chưa duyệt danh sách nhóm Zalo.");
        }
        await change((st) => {
          st.sources.push(...created);
          LG.log(st, "Thêm nhanh " + created.length + " nhóm Zalo");
        });
        say("Đã thêm " + created.length + " nguồn Zalo. Bấm Cập nhật lịch để quét.");
      },
      "Thêm các nhóm đã chọn",
    );
  }
  async function applyBackgroundUpdates() {
    if (WebHelper.local || !WebHelper.available()) return;
    try {
      const updates = await WebHelper.pullBgUpdates();
      if (!Array.isArray(updates) || !updates.length) return;
      let applied = 0;
      await change((st) => {
        for (const u of updates) {
          const src = st.sources.find((x) => x.id === u.sourceId);
          if (!src) continue;
          applyBatch(st, src, { items: u.items || [], notes: u.notes || [] });
          applied++;
        }
        if (applied) LG.plan(st);
      });
      if (applied)
        say("Đã tự động nạp cập nhật lịch nền từ " + applied + " nguồn iCalendar.");
    } catch {
      /* Ignore background pull error if helper is not paired yet. */
    }
  }
  function confirmBox(title, body, fn) {
    modal(title, "<p>" + body + "</p>", fn, "Xác nhận");
  }
  async function moveItemToDay(itemId, targetDay) {
    if (!itemId || !targetDay) return;
    let movedTitle = "";
    await change((st) => {
      const t = st.items.find((x) => x.id === itemId);
      if (!t || !active(t)) return;
      const tm = t.start?.slice(11, 16) || st.settings?.workStart || "08:00";
      t.start = targetDay + "T" + tm;
      t.allDay = false;
      t.manualTime = true;
      movedTitle = t.title;
      LG.log(st, "Dời ngày · " + t.title + " → " + dt(t.start));
    });
    if (movedTitle)
      say("Đã dời “" + movedTitle + "” sang ngày " + targetDay.split("-").reverse().join("/") + ".");
  }
  async function action(act, id) {
    const i = state.items.find((x) => x.id === id),
      s = state.sources.find((x) => x.id === id),
      p = state.pending.find((x) => x.id === id);
    if (act === "home") {
      selected = day();
      month = selected.slice(0, 7);
      return navigate("day");
    }
    if (act === "toggle-theme") {
      const current = state.settings?.theme || "auto";
      const prefersDark = globalThis.matchMedia?.(
        "(prefers-color-scheme: dark)",
      ).matches;
      const next =
        current === "dark" || (current === "auto" && prefersDark)
          ? "light"
          : "dark";
      await change((st) => {
        st.settings.theme = next;
      });
      return;
    }
    if (act === "settings") return settingsModal();
    if (act === "ai-scan") return aiScanModal();
    if (act === "day-mode") {
      dayMode = id;
      return render();
    }
    if (act === "select-list") {
      selected = id;
      month = selected.slice(0, 7);
      dayMode = "list";
      expanded = false;
      return navigate("day");
    }
    if (act === "new-slot") return edit(null, null, id);
    if (act === "toggle-month") {
      expanded = !expanded;
      return render();
    }
    if (act === "month-prev" || act === "month-next") {
      const d = new Date(month + "-01T12:00");
      d.setMonth(d.getMonth() + (act === "month-prev" ? -1 : 1));
      month = day(d).slice(0, 7);
      return render();
    }
    if (
      act === "day-prev" ||
      act === "day-next" ||
      act === "select" ||
      act === "today"
    ) {
      selected =
        act === "today"
          ? day()
          : act === "select"
            ? id
            : dateAt(selected, act === "day-prev" ? -1 : 1);
      month = selected.slice(0, 7);
      expanded = false;
      return navigate("day");
    }
    if (act === "new") return edit();
    if (act === "edit" && i) return edit(i);
    if (act === "defer" && i) {
      const baseDay = i.start ? i.start.slice(0, 10) : selected;
      const nextDay = dateAt(baseDay < day() ? day() : baseDay, 1);
      return moveItemToDay(i.id, nextDay);
    }
    if (act === "cancel-quick" && i) {
      await change((st) => {
        const t = st.items.find((x) => x.id === id);
        if (t) {
          t.status = "cancelled";
          LG.log(st, "Hủy nhanh · " + t.title);
        }
      });
      say("Đã hủy “" + i.title + "”.");
      return;
    }
    if (act === "pause" && i)
      return modal(
        "Tạm dừng công việc",
        field(
          "left",
          "Còn bao nhiêu phút để hoàn thành?",
          "number",
          i.minutes,
          'required min="1" max="10080"',
        ) +
          '<label><input type="checkbox" name="replan" checked>Tự xếp lại giờ mới ngay</label>',
        async (f) => {
          const res = await change((st) => {
            const task = st.items.find((x) => x.id === id);
            task.minutes = +f.get("left");
            task.start = "";
            task.pinned = false;
            LG.log(
              st,
              "Tạm dừng · " + task.title + " · còn " + task.minutes + " phút",
            );
            return f.has("replan") ? LG.plan(st) : null;
          });
          say(
            res
              ? "Đã cập nhật phần còn lại và xếp lại lịch (" +
                  res.moved +
                  " việc đổi giờ)."
              : "Đã lưu phần còn lại. Bấm Xếp lại việc linh hoạt khi muốn tìm giờ mới.",
          );
        },
      );
    if (act === "sources") return navigate("sources");
    if (act === "source" || act === "configure") return sourceForm(s);
    if (act === "file") return importFile(s);
    if (act === "stop-sync") {
      syncCancel = true;
      say("Đang dừng sau khi xong nguồn hiện tại…");
      return;
    }
    if (act === "close-sync-panel") {
      syncRows = [];
      renderSyncPanel();
      return;
    }
    if (act === "refresh" || act === "backfill")
      return sync(id, act === "backfill");
    if (act === "detach")
      return confirmBox(
        "Ngắt kết nối tiện ích",
        "Lần cập nhật tiếp theo sẽ cần ghép lại và cấp quyền cho nguồn.",
        async () => {
          await WebHelper.detach();
          say("Đã ngắt kết nối tiện ích.");
        },
      );
    if (act === "install")
      return modal(
        "Kết nối các tab trên laptop",
        $("install").innerHTML,
        () => {},
        "Đã hiểu",
      );
    if (act === "grant" && s) {
      say(
        (await (WebHelper.local
          ? chrome.permissions.request({ origins: [LGConnect.pattern(s.url)] })
          : WebHelper.grant(s)))
          ? "Đã cấp quyền tên miền."
          : "Chưa cấp quyền.",
      );
      return;
    }
    if (act === "remove" && s)
      return confirmBox(
        "Gỡ nguồn " + h(s.name),
        "Các mục đã nhập vẫn có trong checklist của bạn.",
        async () => {
          await change((st) => {
            st.sources = st.sources.filter((x) => x.id !== id);
            st.pending = st.pending.filter((x) => x.source !== id);
            LG.log(st, "Gỡ nguồn · " + s.name);
          });
          if (
            s.url &&
            WebHelper.local &&
            !state.sources.some(
              (x) =>
                x.url && LGConnect.pattern(x.url) === LGConnect.pattern(s.url),
            )
          )
            await chrome.permissions.remove({
              origins: [LGConnect.pattern(s.url)],
            });
          if (s.url && !WebHelper.local && WebHelper.available())
            await WebHelper.drop(id);
        },
      );
    if (act === "tick" && i) {
      await change((st) => {
        const t = st.items.find((x) => x.id === id);
        t.status = t.status === "open" ? "done" : "open";
        LG.log(
          st,
          (t.status === "done" ? "Hoàn thành · " : "Mở lại · ") + t.title,
        );
      });
      return;
    }
    if (act === "plan") {
      const res = await change((st) => {
        const pRes = LG.plan(st);
        LG.log(
          st,
          "Xếp lịch · " +
            pRes.moved +
            " việc đổi giờ, " +
            pRes.unplaced +
            " chưa xếp được",
        );
        return pRes;
      });
      say(
        res.moved +
          " việc đổi giờ · " +
          res.unplaced +
          " việc chưa có khung phù hợp trong 31 ngày tới.",
      );
      return;
    }
    if (act === "rollover") {
      const targetDay = dateAt(selected < day() ? day() : selected, 1);
      const nowStr = stamp(new Date());
      const moved = await change((st) => {
        let count = 0;
        for (const t of st.items) {
          if (
            active(t) &&
            t.kind === "task" &&
            (t.start?.slice(0, 10) === selected || isOverdue(t, nowStr))
          ) {
            const tm = t.start?.slice(11, 16) || st.settings?.workStart || "08:00";
            t.start = targetDay + "T" + tm;
            t.manualTime = true;
            count++;
          }
        }
        if (count) {
          LG.plan(st);
          LG.log(
            st,
            "Dời hàng loạt " + count + " việc chưa xong sang " + dt(targetDay),
          );
        }
        return count;
      });
      say(
        moved
          ? "Đã dời " + moved + " việc chưa xong sang ngày " + targetDay.split("-").reverse().join("/") + "."
          : "Không có việc linh hoạt nào cần dời.",
      );
      return;
    }
    if (act === "pick-zalo-groups") return pickZaloGroupsModal();
    if (act === "approve-one" && p) {
      const ok = await change((st) => {
        const entry = st.pending.find((x) => x.id === id);
        if (!entry) return false;
        const applied = applyPendingEntry(st, entry);
        if (applied) LG.plan(st);
        return applied;
      });
      if (ok) say("Đã duyệt nhanh và áp dụng vào lịch.");
      else {
        say("Mục này thiếu giờ bắt buộc hoặc mục đích để hủy. Hãy xem và bổ sung.");
        return edit(null, p);
      }
      return;
    }
    if (act === "approve-all") {
      const res = await change((st) => {
        let ok = 0,
          skipped = 0;
        for (const entry of [...st.pending]) {
          if (applyPendingEntry(st, entry)) ok++;
          else skipped++;
        }
        if (ok) LG.plan(st);
        return { ok, skipped };
      });
      say(
        "Đã duyệt nhanh " +
          res.ok +
          " mục" +
          (res.skipped
            ? " · còn " + res.skipped + " mục thiếu giờ cần Xem & sửa."
            : "."),
      );
      return;
    }
    if (act === "ignore-all") {
      return confirmBox(
        "Bỏ qua tất cả đề xuất",
        "Bỏ qua toàn bộ " + state.pending.length + " mục trong Chờ xác nhận?",
        async () => {
          await change((st) => {
            for (const entry of st.pending) {
              st.seen[entry.id] = LG.signature(entry.c);
              if (entry.c.messageKey)
                st.seen[
                  LG.token(entry.source, "message:" + entry.c.messageKey)
                ] = LG.signature(entry.c);
            }
            const count = st.pending.length;
            st.pending = [];
            LG.log(st, "Bỏ qua tất cả " + count + " mục chờ xác nhận");
          });
          say("Đã bỏ qua toàn bộ mục chờ xác nhận.");
        },
      );
    }
    if (act === "resolve" && p) return edit(null, p);
    if (act === "ignore" && p) {
      await change((st) => {
        st.pending = st.pending.filter((x) => x.id !== id);
        st.seen[id] = LG.signature(p.c);
        if (p.c.messageKey)
          st.seen[LG.token(p.source, "message:" + p.c.messageKey)] =
            LG.signature(p.c);
        LG.log(st, "Bỏ qua · " + p.c.title);
      });
      return;
    }
    if (act === "demo") {
      await change((st) => {
        if (st.items.length) return;
        const src = {
          id: uid(),
          type: "file",
          name: "Dữ liệu mẫu",
          filename: "Ví dụ minh họa",
        };
        st.sources.push(src);
        for (const data of [
          {
            title: "Buổi học mẫu",
            kind: "fixed",
            start: day() + "T09:00",
            minutes: 90,
            pinned: true,
          },
          {
            title: "Soạn báo cáo mẫu",
            start: day() + "T14:00",
            due: dateAt(day(), 1) + "T18:00",
            minutes: 45,
          },
          {
            title: "Ôn tập chương 2 (mẫu)",
            start: day() + "T16:15",
            minutes: 30,
          },
        ])
          st.items.push(LG.item({ ...data, source: src.id }));
        LG.log(st, "Đã thêm 3 mục minh họa");
      });
      say("Đã thêm 3 mục có nhãn nguồn Dữ liệu mẫu.");
    }
  }
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act],[data-view]");
    if (!el) return;
    if (el.dataset.view) navigate(el.dataset.view);
    else action(el.dataset.act, el.dataset.id).catch((err) => say(err.message));
  });
  document.addEventListener("dragstart", (e) => {
    const card = e.target.closest("[data-drag-id]");
    if (!card || card.getAttribute("draggable") !== "true") return;
    draggedId = card.dataset.dragId;
    card.classList.add("dragging");
    e.dataTransfer?.setData("text/plain", draggedId);
  });
  document.addEventListener("dragend", (e) => {
    draggedId = "";
    e.target.closest("[data-drag-id]")?.classList.remove("dragging");
    document
      .querySelectorAll(".drag-over")
      .forEach((el) => el.classList.remove("drag-over"));
  });
  document.addEventListener("dragover", (e) => {
    const target = e.target.closest("[data-drop-day]");
    if (!target || !draggedId) return;
    e.preventDefault();
    target.classList.add("drag-over");
  });
  document.addEventListener("dragleave", (e) => {
    const target = e.target.closest("[data-drop-day]");
    if (target) target.classList.remove("drag-over");
  });
  document.addEventListener("drop", (e) => {
    const target = e.target.closest("[data-drop-day]");
    if (!target) return;
    e.preventDefault();
    target.classList.remove("drag-over");
    const id = draggedId || e.dataTransfer?.getData("text/plain");
    draggedId = "";
    if (id) moveItemToDay(id, target.dataset.dropDay).catch((err) => say(err.message));
  });
  function updateNetwork() {
    const online = navigator.onLine;
    $("network").hidden = online;
    $("sync").disabled = busy || !online;
    $("sync").title = online
      ? "Cập nhật các nguồn đã chọn"
      : "Kết nối mạng để lấy thông tin mới";
  }
  addEventListener("online", updateNetwork);
  addEventListener("offline", updateNetwork);
  updateNetwork();
  addEventListener("lich-gon-helper-change", () => {
    render();
    syncAllReminders(state);
    applyBackgroundUpdates();
  });
  $("sync").onclick = () => sync().catch((e) => say(e.message));
  addEventListener("storage", (e) => {
    if (e.key === key) {
      try {
        state = load();
        render();
        syncAllReminders(state);
      } catch (ex) {
        broken = true;
        say(ex.message);
      }
    }
  });
  globalThis.matchMedia?.("(prefers-color-scheme: dark)")?.addEventListener(
    "change",
    () => {
      if ((state.settings?.theme || "auto") === "auto") applyTheme();
    },
  );
  try {
    state = load();
  } catch (e) {
    broken = true;
    say("Không đọc được bộ nhớ trình duyệt. " + e.message);
  }
  render();
  syncAllReminders(state);
  applyBackgroundUpdates();
  checkWebReminders();
  setInterval(checkWebReminders, 60000);
})();
