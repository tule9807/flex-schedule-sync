"use strict";
globalThis.LG = (() => {
  const uid = () => crypto.randomUUID();
  const pad = (n) => String(n).padStart(2, "0");
  const day = (d = new Date()) =>
    [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join("-");
  const stamp = (d) =>
    day(d) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
  const dateAt = (key, offset = 0) => {
    const d = new Date(key + "T12:00");
    d.setDate(d.getDate() + offset);
    return day(d);
  };
  const fold = (value) =>
    String(value || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/\s+/g, " ")
      .trim();
  function safeUrl(value) {
    try {
      const u = new URL(value);
      return /^https?:$/.test(u.protocol) && !u.username && !u.password
        ? u.href
        : "";
    } catch {
      return "";
    }
  }
  const HHMM = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  function defaultSettings() {
    return {
      workStart: "08:00",
      workEnd: "21:30",
      breakStart: "12:00",
      breakEnd: "13:00",
      useBreak: true,
      theme: "auto",
      remindEnabled: true,
      remindMinutes: 15,
      aiProvider: "off",
      aiModel: "gemini-2.5-flash",
      ollamaUrl: "http://127.0.0.1:11434",
    };
  }
  function normalize(state) {
    const base = empty();
    if (!state || typeof state !== "object") return base;
    if (!Array.isArray(state.items)) state.items = [];
    if (!Array.isArray(state.sources)) state.sources = [];
    if (!Array.isArray(state.pending)) state.pending = [];
    if (!state.seen || typeof state.seen !== "object") state.seen = {};
    if (!Array.isArray(state.logs)) state.logs = [];
    const def = defaultSettings();
    const raw = state.settings && typeof state.settings === "object" ? state.settings : {};
    const validWindow = (a, b) => HHMM.test(a || "") && HHMM.test(b || "") && a < b;
    const workOk = validWindow(raw.workStart, raw.workEnd);
    const breakOk = validWindow(raw.breakStart, raw.breakEnd);
    const remMin = Number(raw.remindMinutes);
    const provider = ["off", "gemini", "ollama"].includes(raw.aiProvider)
      ? raw.aiProvider
      : def.aiProvider;
    const ollamaSafe = safeUrl(raw.ollamaUrl);
    state.settings = {
      workStart: workOk ? raw.workStart : def.workStart,
      workEnd: workOk ? raw.workEnd : def.workEnd,
      breakStart: breakOk ? raw.breakStart : def.breakStart,
      breakEnd: breakOk ? raw.breakEnd : def.breakEnd,
      useBreak: typeof raw.useBreak === "boolean" ? raw.useBreak : def.useBreak,
      theme: ["auto", "light", "dark"].includes(raw.theme) ? raw.theme : def.theme,
      remindEnabled:
        typeof raw.remindEnabled === "boolean"
          ? raw.remindEnabled
          : def.remindEnabled,
      remindMinutes:
        Number.isFinite(remMin) && remMin >= 1 && remMin <= 180
          ? Math.round(remMin)
          : def.remindMinutes,
      aiProvider: provider,
      aiModel:
        typeof raw.aiModel === "string" && raw.aiModel.trim()
          ? raw.aiModel.trim().slice(0, 80)
          : provider === "ollama"
            ? "qwen2.5:7b"
            : def.aiModel,
      ollamaUrl: ollamaSafe ? ollamaSafe.replace(/\/$/, "") : def.ollamaUrl,
    };
    return state;
  }
  function empty() {
    return {
      version: 1,
      items: [],
      sources: [],
      pending: [],
      seen: {},
      logs: [],
      settings: defaultSettings(),
    };
  }
  function log(state, message) {
    state.logs.unshift({ at: new Date().toISOString(), message });
    state.logs.length = Math.min(120, state.logs.length);
  }
  function item(fields) {
    return Object.assign(
      {
        id: uid(),
        title: "",
        kind: "task",
        start: "",
        due: "",
        minutes: 45,
        status: "open",
        pinned: false,
        allDay: false,
        seriesId: "",
        source: "",
        key: "",
        link: "",
        location: "",
        links: [],
        manualTime: false,
      },
      fields,
    );
  }
  function readDate(raw, base = new Date(), allowRelative = false) {
    const s = fold(raw);
    if (
      /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/i.test(
        s,
      )
    ) {
      const instant = new Date(String(raw));
      if (Number.isFinite(+instant)) return stamp(instant);
    }
    let m = s.match(/\b(20\d\d)-(\d{1,2})-(\d{1,2})/),
      y,
      mo,
      d;
    if (m) [, y, mo, d] = m;
    else if (
      (m = s.match(/\b(\d{1,2})\s+thang\s+(\d{1,2})(?:\s+nam)?\s+(20\d\d)\b/))
    )
      [, d, mo, y] = m;
    else if (
      (m = s.match(/\b(\d{1,2})[/.](\d{1,2})(?:[/.](20\d\d|\d{2}))?(?![\d/.])/))
    ) {
      [, d, mo, y] = m;
      if (y) y = +y < 100 ? +y + 2000 : +y;
      else {
        y = base.getFullYear();
        const candidate = Date.UTC(y, +mo - 1, +d);
        const refDay = Date.UTC(
          base.getFullYear(),
          base.getMonth(),
          base.getDate(),
        );
        if (refDay - candidate > 180 * 86400000) y += 1;
      }
    } else if (allowRelative && /ngay mai|\bmai\b|hom nay|hom qua/.test(s)) {
      const ref = new Date(base);
      ref.setDate(
        ref.getDate() + (/hom qua/.test(s) ? -1 : /mai/.test(s) ? 1 : 0),
      );
      [y, mo, d] = [ref.getFullYear(), ref.getMonth() + 1, ref.getDate()];
    } else if (
      allowRelative &&
      /\b(thu (?:hai|ba|tu|nam|sau|bay|[2-7])|chu nhat)\b/.test(s)
    ) {
      const weekday = s.match(
        /\b(thu (?:hai|ba|tu|nam|sau|bay|[2-7])|chu nhat)\b/,
      )[1];
      const names = [
        "thu hai",
        "thu ba",
        "thu tu",
        "thu nam",
        "thu sau",
        "thu bay",
        "chu nhat",
      ];
      const index = /\d/.test(weekday)
        ? +weekday.slice(-1) - 2
        : names.indexOf(weekday);
      const ref = new Date(base),
        current = (ref.getDay() + 6) % 7;
      ref.setDate(
        ref.getDate() +
          (/tuan sau|tuan toi/.test(s)
            ? 7 - current + index
            : (index - current + 7) % 7),
      );
      [y, mo, d] = [ref.getFullYear(), ref.getMonth() + 1, ref.getDate()];
    } else return "";
    const clock = s.match(
      /(?:\b|(?<=\d)t)(?:([01]?\d|2[0-3]):([0-5]\d)|([01]?\d|2[0-3])\s*(?:h|gio)\s*([0-5]\d)?)(?!\d)/,
    );
    let hour = clock ? +(clock[1] ?? clock[3]) : 0;
    const minute = clock ? +(clock[2] ?? clock[4] ?? 0) : 0;
    if (clock) {
      const ctx = s.slice(clock.index, clock.index + clock[0].length + 14);
      if (/\b(?:am|pm)\b/.test(ctx) && hour >= 1 && hour <= 12)
        hour = (hour % 12) + (/\bpm\b/.test(ctx) ? 12 : 0);
      else if (
        hour >= 1 &&
        hour <= 11 &&
        /(?:\b|\d\s*h\s*)(?:chieu|toi|dem)\b/.test(ctx)
      )
        hour += 12;
    }
    const dt = new Date(+y, +mo - 1, +d, hour, minute);
    if (
      dt.getFullYear() !== +y ||
      dt.getMonth() !== +mo - 1 ||
      dt.getDate() !== +d
    )
      return "";
    return clock ? stamp(dt) : day(dt);
  }
  function signature(c) {
    return JSON.stringify([
      c.title,
      c.kind,
      c.start || "",
      c.due || "",
      c.minutes || 0,
      c.action || "",
      c.location || "",
      !!c.allDay,
    ]);
  }
  function token(source, key) {
    return JSON.stringify([source, key]);
  }
  function sameLabel(a, b) {
    return fold(a) === fold(b);
  }
  function upsert(state, s, c, target, accept = false) {
    const id = token(s.id, c.key),
      sig = signature(c);
    const observation = c.messageKey
      ? token(s.id, "message:" + c.messageKey)
      : "";
    if (observation && state.seen[observation] === sig) return "same";
    if (!accept && state.seen[id] === sig) return "same";
    const owned = state.items.find((i) => i.links?.includes(id));
    const existing = target || owned;
    if (!accept && c.at && existing?.sourceAt && c.at < existing.sourceAt)
      return "same";
    const similar = state.items.filter(
      (i) =>
        sameLabel(i.title, c.title) &&
        i.kind === c.kind &&
        i.status === "open" &&
        (c.kind !== "fixed" || i.start.slice(0, 10) === c.start?.slice(0, 10)),
    );
    const crossSource = existing && existing.source !== s.id;
    if (
      !accept &&
      (c.review ||
        (!existing && similar.length) ||
        crossSource ||
        (existing && existing.manualTime && c.kind === "fixed"))
    ) {
      const p = state.pending.find((x) => x.id === id);
      const entry = {
        id,
        source: s.id,
        c,
        match: existing?.id || (similar.length === 1 ? similar[0].id : ""),
      };
      if (p) Object.assign(p, entry);
      else state.pending.push(entry);
      return "review";
    }
    state.pending = state.pending.filter((x) => x.id !== id);
    state.seen[id] = sig;
    if (observation) state.seen[observation] = sig;
    if (existing && existing.status !== "open") return "same";
    if (c.action === "cancel" && !existing) return "same";
    const i = existing || item({ source: s.id, key: c.key });
    if (!existing) state.items.push(i);
    i.links = Array.from(new Set([...(i.links || []), id]));
    if (c.at) i.sourceAt = c.at;
    if (c.action === "cancel") i.status = "cancelled";
    else {
      i.title = c.title;
      i.kind = c.kind;
      i.allDay = !!c.allDay;
      if (c.link) i.link = safeUrl(c.link);
      if (c.due) i.due = c.due;
      if (c.start && (c.kind === "fixed" || !i.start)) i.start = c.start;
      if (c.minutes && (c.kind === "fixed" || !existing)) i.minutes = c.minutes;
      if (c.location) i.location = c.location;
      if (c.kind === "fixed") i.pinned = true;
    }
    log(
      state,
      (existing ? "Cập nhật" : "Thêm") + " · " + i.title + " · " + s.name,
    );
    return existing ? "updated" : "added";
  }
  function plan(state, now = new Date()) {
    const cfg = normalize(state).settings;
    const occupied = [],
      flex = [];
    const time = (v) => new Date(v).getTime();
    const isAllDay = (i) =>
      Boolean(
        i.allDay ||
          (i.kind === "fixed" &&
            i.minutes >= 1440 &&
            i.start?.endsWith("T00:00")),
      );
    for (const i of state.items.filter((x) => x.status === "open")) {
      if (i.kind === "fixed" || i.pinned) {
        if (i.start && !isAllDay(i))
          occupied.push([time(i.start), time(i.start) + i.minutes * 60000]);
      } else flex.push(i);
    }
    if (cfg.useBreak) {
      for (let n = 0; n < 31; n++) {
        const key = dateAt(day(now), n);
        occupied.push([
          time(key + "T" + cfg.breakStart),
          time(key + "T" + cfg.breakEnd),
        ]);
      }
    }
    const inWorkWindow = (a, len) => {
      const s = stamp(new Date(a));
      const key = s.slice(0, 10);
      return a >= time(key + "T" + cfg.workStart) && a + len <= time(key + "T" + cfg.workEnd);
    };
    flex.sort(
      (a, b) =>
        (a.due || "9999").localeCompare(b.due || "9999") ||
        (a.start || "9999").localeCompare(b.start || "9999") ||
        a.id.localeCompare(b.id),
    );
    let moved = 0,
      unplaced = 0;
    for (const i of flex) {
      const len = i.minutes * 60000,
        due = i.due
          ? time(i.due.length === 10 ? i.due + "T23:59" : i.due)
          : Infinity;
      const original = i.start && time(i.start);
      const free = (a) => !occupied.some(([x, y]) => a < y && a + len > x);
      let best = 0;
      if (
        original &&
        original < +now &&
        original + len > +now &&
        free(original) &&
        original + len <= due
      )
        best = original;
      if (
        !best &&
        original >= +now &&
        free(original) &&
        inWorkWindow(original, len) &&
        original + len <= due
      )
        best = original;
      for (let n = 0; !best && n < 31; n++) {
        const key = dateAt(day(now), n),
          from = time(key + "T" + cfg.workStart),
          end = Math.min(time(key + "T" + cfg.workEnd), due);
        let a = Math.ceil(Math.max(from, +now) / 900000) * 900000;
        for (; a + len <= end; a += 900000)
          if (free(a)) {
            best = a;
            break;
          }
      }
      if (best) {
        const updated = stamp(new Date(best));
        if (i.start !== updated) {
          i.start = updated;
          moved++;
        }
        occupied.push([best, best + len]);
      } else {
        i.start = "";
        unplaced++;
      }
    }
    return { moved, unplaced };
  }
  function upcomingReminders(state, now = new Date(), horizonHours = 24) {
    const cfg = normalize(state).settings;
    if (!cfg.remindEnabled) return [];
    const nowMs = +now,
      endMs = nowMs + horizonHours * 3600000,
      leadMs = cfg.remindMinutes * 60000;
    const out = [];
    for (const i of state.items) {
      if (i.status !== "open" || i.allDay) continue;
      const startMs =
        i.start && i.start.length > 10 ? new Date(i.start).getTime() : NaN;
      if (Number.isFinite(startMs) && startMs > nowMs) {
        const at = Math.max(nowMs, startMs - leadMs);
        if (at <= endMs)
          out.push({
            id: "start:" + i.id + ":" + i.start,
            itemId: i.id,
            title: i.title,
            eventAt: startMs,
            at,
            label:
              (i.kind === "fixed" ? "Lịch cố định lúc " : "Bắt đầu làm lúc ") +
              i.start.slice(11, 16) +
              (i.location ? " · " + i.location : ""),
          });
      }
      const dueMs =
        i.due && i.due.length > 10 ? new Date(i.due).getTime() : NaN;
      if (Number.isFinite(dueMs) && dueMs > nowMs && dueMs !== startMs) {
        const at = Math.max(nowMs, dueMs - leadMs);
        if (at <= endMs)
          out.push({
            id: "due:" + i.id + ":" + i.due,
            itemId: i.id,
            title: i.title,
            eventAt: dueMs,
            at,
            label: "Hạn nộp lúc " + i.due.slice(11, 16),
          });
      }
    }
    return out.sort((a, b) => a.at - b.at).slice(0, 30);
  }
  function expandRecurrence(baseData, rule) {
    if (!rule || !rule.freq || rule.freq === "none") return [item(baseData)];
    const freq = rule.freq;
    const maxCount = Math.min(30, Math.max(1, Math.round(Number(rule.count) || 4)));
    const until =
      typeof rule.until === "string" && /^\d{4}-\d\d-\d\d$/.test(rule.until)
        ? rule.until
        : "";
    const anchor = baseData.start
      ? baseData.start.slice(0, 10)
      : baseData.due
        ? baseData.due.slice(0, 10)
        : day();
    const startTime =
      baseData.start && baseData.start.length > 10 ? baseData.start.slice(10) : "";
    const dueTime =
      baseData.due && baseData.due.length > 10 ? baseData.due.slice(10) : "";
    const dueGap =
      baseData.start && baseData.due
        ? Math.round(
            (new Date(baseData.due.slice(0, 10) + "T12:00") -
              new Date(baseData.start.slice(0, 10) + "T12:00")) /
              86400000,
          )
        : 0;
    const seriesId = uid();
    const out = [];
    const step = freq === "weekly" ? 7 : 1;
    for (let off = 0; off < 366 && out.length < maxCount; off += step) {
      const d = dateAt(anchor, off);
      if (until && d > until) break;
      if (freq === "weekdays") {
        const dow = new Date(d + "T12:00").getDay();
        if (dow === 0 || dow === 6) continue;
      }
      const nextStart = baseData.start ? d + startTime : "";
      const nextDue = baseData.due
        ? (baseData.start ? dateAt(d, dueGap) : d) + dueTime
        : "";
      out.push(
        item({
          ...baseData,
          id: uid(),
          start: nextStart,
          due: nextDue,
          seriesId,
        }),
      );
    }
    return out.length ? out : [item(baseData)];
  }
  function parseQuickAdd(raw, base = new Date()) {
    const text = String(raw || "").replace(/\s+/g, " ").trim();
    if (!text) return null;
    const f = fold(text);
    const durMatch = f.match(/\b(\d{1,3})\s*(?:p|ph|phut)\b|\b(\d{1,2})\s*(?:tieng|gio)\b(?!\s*\d)/);
    let minutes = 45;
    if (durMatch) {
      if (durMatch[1]) minutes = Math.min(10080, Math.max(5, Number(durMatch[1])));
      else if (durMatch[2] && !/\b\d{1,2}\s*gio\s*\d{1,2}/.test(f)) {
        const hrs = Number(durMatch[2]);
        if (hrs >= 1 && hrs <= 8 && /(trong|mat|khoang|lam)\s+\d{1,2}\s*(?:tieng|gio)/.test(f))
          minutes = hrs * 60;
      }
    }
    const when = readDate(text, base, true);
    const hasTaskCue = /(deadline|han nop|\bnop\b|bai tap|bao cao|\bquiz\b|on tap|lam bai)/.test(f);
    const hasFixedCue = /(buoi hop|lich hop|hop nhom|hop lop|\bhop\b|lich hoc|buoi hoc|ca lam|lich thi|seminar|workshop|kham|hen)/.test(f);
    const isFixed = hasFixedCue && !hasTaskCue && when.includes("T");
    return {
      title: text.slice(0, 260),
      kind: isFixed ? "fixed" : "task",
      start: isFixed ? when : "",
      due: !isFixed ? when : "",
      minutes,
      pinned: isFixed,
    };
  }
  function toIcs(state) {
    const esc = (v) =>
      String(v || "")
        .replace(/\\/g, "\\\\")
        .replace(/;/g, "\\;")
        .replace(/,/g, "\\,")
        .replace(/\r?\n/g, "\\n");
    const fmtLocal = (iso) =>
      iso.replace(/[-:]/g, "") + (iso.length === 16 ? "00" : "");
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Lich Gon//Personal Planner 0.6//VI",
      "CALSCALE:GREGORIAN",
    ];
    const nowStamp = new Date()
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d+Z$/, "Z");
    for (const i of state.items || []) {
      if (i.status !== "open") continue;
      if (!i.start && !i.due) continue;
      lines.push("BEGIN:VEVENT");
      lines.push("UID:" + esc(i.id) + "@lich-gon");
      lines.push("DTSTAMP:" + nowStamp);
      lines.push("SUMMARY:" + esc(i.title));
      if (i.allDay && i.start) {
        const d0 = i.start.slice(0, 10);
        const d1 = dateAt(d0, 1);
        lines.push("DTSTART;VALUE=DATE:" + d0.replaceAll("-", ""));
        lines.push("DTEND;VALUE=DATE:" + d1.replaceAll("-", ""));
      } else if (i.start && i.start.length > 10) {
        const end = new Date(
          new Date(i.start).getTime() + (Number(i.minutes) || 45) * 60000,
        );
        lines.push("DTSTART:" + fmtLocal(i.start));
        lines.push("DTEND:" + fmtLocal(stamp(end)));
      } else if (i.due) {
        if (i.due.length > 10) {
          const end = new Date(new Date(i.due).getTime() + 30 * 60000);
          lines.push("DTSTART:" + fmtLocal(i.due));
          lines.push("DTEND:" + fmtLocal(stamp(end)));
        } else {
          const d0 = i.due.slice(0, 10);
          lines.push("DTSTART;VALUE=DATE:" + d0.replaceAll("-", ""));
          lines.push("DTEND;VALUE=DATE:" + dateAt(d0, 1).replaceAll("-", ""));
        }
      }
      if (i.location) lines.push("LOCATION:" + esc(i.location));
      if (i.due && i.start) lines.push("DESCRIPTION:" + esc("Hạn chót: " + i.due));
      lines.push("END:VEVENT");
    }
    lines.push("END:VCALENDAR");
    return lines.join("\r\n") + "\r\n";
  }
  return {
    uid,
    day,
    stamp,
    dateAt,
    fold,
    safeUrl,
    defaultSettings,
    normalize,
    empty,
    log,
    item,
    readDate,
    signature,
    token,
    upsert,
    plan,
    upcomingReminders,
    expandRecurrence,
    parseQuickAdd,
    toIcs,
  };
})();
