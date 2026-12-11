"use strict";
globalThis.LGImport = (() => {
  const { fold, readDate, stamp, day, safeUrl } = LG;
  function csv(text) {
    const rows = [];
    let row = [],
      cell = "",
      quoted = false;
    const sep = text.split(/\r?\n/, 1)[0].includes(",") ? "," : ";";
    for (let n = 0; n < text.length; n++) {
      const ch = text[n];
      if (ch === '"') {
        if (quoted && text[n + 1] === '"') {
          cell += '"';
          n++;
        } else quoted = !quoted;
      } else if (!quoted && ch === sep) {
        row.push(cell.trim());
        cell = "";
      } else if (!quoted && ch === "\n") {
        row.push(cell.trim());
        rows.push(row);
        row = [];
        cell = "";
      } else cell += ch;
    }
    if (quoted) throw Error("CSV có dấu ngoặc kép chưa đóng.");
    row.push(cell.trim());
    if (row.some(Boolean)) rows.push(row);
    return rows;
  }
  function fromTable(rows, opts = {}) {
    const [headers, ...body] = rows;
    if (!headers) throw Error("Chưa thấy bảng dữ liệu.");
    const h = headers.map(fold);
    const fields = {
      key: ["id", "ma viec", "ma su kien"],
      title: [
        "title",
        "task",
        "ten viec",
        "cong viec",
        "ten mon hoc",
        "mon hoc",
        "noi dung",
        "ten cong viec",
        "tieu de",
        "name",
        "subject",
      ],
      due: [
        "due",
        "deadline",
        "han nop",
        "han chot",
        "due date",
        "ngay het han",
      ],
      start: ["start", "bat dau", "gio bat dau", "ngay bat dau", "ngay gio"],
      date: ["date", "ngay", "ngay hoc"],
      end: ["end", "ket thuc", "gio ket thuc"],
      minutes: ["minutes", "phut", "thoi luong"],
      location: ["location", "phong hoc", "phong", "dia diem"],
      kind: ["kind", "loai"],
      link: ["url", "link"],
      status: ["status", "trang thai"],
    };
    const idx = {};
    for (const [k, names] of Object.entries(fields)) {
      const mapped = opts.map?.[k];
      idx[k] = mapped
        ? h.indexOf(fold(mapped))
        : h.findIndex((v) => names.includes(v));
    }
    if (idx.title < 0 || (idx.due < 0 && idx.start < 0 && idx.date < 0))
      throw Error(
        "Chưa nhận ra cột tên và ngày/giờ. Chọn bảng đúng hoặc khai báo tên cột.",
      );
    const out = [],
      notes = [],
      keys = new Map();
    for (const [index, row] of body.entries()) {
      const get = (k) => String(row[idx[k]] ?? "").trim();
      const title = get("title");
      if (!title) continue;
      const fixed =
        opts.fixed ||
        /^(fixed|event|lich cung|co dinh)$/.test(fold(get("kind")));
      const parse = (v) =>
        readDate(v) || (get("date") && readDate(get("date") + " " + v));
      const start = get("start")
        ? parse(get("start"))
        : fixed
          ? readDate(get("date"))
          : "";
      const due = get("due")
        ? parse(get("due"))
        : !fixed
          ? readDate(get("date"))
          : "";
      if ((fixed && !start?.includes("T")) || (!fixed && !due && !start)) {
        notes.push("Dòng " + (index + 2) + " thiếu ngày/giờ hợp lệ.");
        continue;
      }
      let minutes = Number(get("minutes")) || 45;
      if (start && get("end")) {
        const end =
          readDate(get("end")) ||
          readDate(start.slice(0, 10) + " " + get("end"));
        if (end) minutes = (new Date(end) - new Date(start)) / 60000;
      }
      if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 10080) {
        notes.push("Dòng " + (index + 2) + " có thời lượng không hợp lệ.");
        continue;
      }
      const link = safeUrl(get("link") || opts.links?.[index]);
      const key =
        get("key") ||
        link ||
        (fixed ? title + "@" + start.slice(0, 10) : title);
      const c = {
        key,
        title,
        kind: fixed ? "fixed" : "task",
        start: start || "",
        due: due || "",
        minutes,
        location: get("location"),
        link,
        action: /^(cancelled|canceled|huy|da huy)$/.test(fold(get("status")))
          ? "cancel"
          : "",
        review: !opts.trustSource && !get("key") && !link && fixed,
        reason: "Lịch cứng thiếu mã riêng. Kiểm tra buổi học trước khi gộp.",
      };
      keys.set(key, (keys.get(key) || 0) + 1);
      out.push(c);
    }
    const items = out.filter((c) => keys.get(c.key) === 1);
    if (items.length < out.length)
      notes.push(
        "Bỏ qua các dòng trùng mã. Hãy chọn cột ID riêng cho từng mục.",
      );
    return { items, notes };
  }
  function ics(raw, asTasks = false, today = new Date()) {
    if (!/BEGIN:VCALENDAR/i.test(raw))
      throw Error("Nguồn chưa trả về dữ liệu iCalendar.");
    const lines = raw.replace(/\r?\n[ \t]/g, "").split(/\r?\n/),
      items = [],
      notes = [];
    let ev = null,
      alarm = false,
      component = "",
      method = "";
    const unescape = (v) =>
      v.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1");
    function iso(p) {
      if (!p) return "";
      const m = p.value.match(
        /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/,
      );
      if (!m) throw Error("Ngày iCalendar không hợp lệ");
      const simple = m[1] + "-" + m[2] + "-" + m[3];
      if (!m[4]) return simple;
      const anchor = simple + "T" + m[4] + ":" + m[5];
      if (m[7]) return stamp(new Date(anchor + "Z"));
      if (!p.tz) return anchor;
      const fmt = new Intl.DateTimeFormat("sv-SE", {
        timeZone: p.tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      });
      const expected = Date.parse(anchor + "Z");
      let guess = expected;
      for (let i = 0; i < 3; i++) {
        const parts = Object.fromEntries(
          fmt.formatToParts(new Date(guess)).map((x) => [x.type, x.value]),
        );
        const actual = Date.parse(
          parts.year +
            "-" +
            parts.month +
            "-" +
            parts.day +
            "T" +
            parts.hour +
            ":" +
            parts.minute +
            "Z",
        );
        if (actual === expected) break;
        guess += expected - actual;
      }
      return stamp(new Date(guess));
    }
    for (const line of lines) {
      const at = line.indexOf(":");
      if (at < 0) continue;
      const left = line.slice(0, at),
        key = left.split(";")[0].toUpperCase(),
        value = line.slice(at + 1).trim();
      if (key === "METHOD") {
        method = value;
        continue;
      }
      if (key === "BEGIN" && /^(VEVENT|VTODO)$/.test(value)) {
        ev = {};
        component = value;
        continue;
      }
      if (!ev) continue;
      if (key === "BEGIN" && value === "VALARM") {
        alarm = true;
        continue;
      }
      if (key === "END" && value === "VALARM") {
        alarm = false;
        continue;
      }
      if (alarm) continue;
      if (key === "END" && value === component) {
        try {
          const title = unescape(ev.SUMMARY?.value || "Sự kiện"),
            uid = ev.UID?.value;
          if (!uid) throw Error("Thiếu UID");
          if (ev.RDATE || (ev.EXDATE && !ev.RRULE))
            throw Error("Chuỗi lặp nâng cao cần xuất thành từng buổi");
          const start = iso(ev.DTSTART),
            end = iso(ev.DTEND),
            due = iso(ev.DUE),
            cancelled = ev.STATUS?.value === "CANCELLED" || method === "CANCEL";
          const task = asTasks || component === "VTODO";
          const id =
            uid + (ev["RECURRENCE-ID"] ? "@" + iso(ev["RECURRENCE-ID"]) : "");
          if (!start && !due && !cancelled) throw Error("Thiếu ngày");
          const allDay = !!start && start.length === 10;
          const minutes =
            end && start
              ? Math.round(
                  (new Date(end + (end.length === 10 ? "T00:00" : "")) -
                    new Date(start + (allDay ? "T00:00" : ""))) /
                    60000,
                )
              : allDay
                ? 1440
                : 45;
          if (minutes <= 0) throw Error("Giờ kết thúc trước giờ bắt đầu");
          const entry = {
            key: id,
            title,
            kind: task ? "task" : "fixed",
            allDay: !task && allDay,
            start: task ? "" : allDay ? start + "T00:00" : start,
            due: task ? due || start : "",
            minutes: task ? 45 : minutes,
            location: unescape(ev.LOCATION?.value || ""),
            link: safeUrl(ev.URL?.value),
            action: cancelled ? "cancel" : "",
          };
          if (!ev.RRULE) items.push(entry);
          else {
            const rule = Object.fromEntries(
              ev.RRULE.value.split(";").map((v) => v.split("=")),
            );
            const supported = [
              "FREQ",
              "INTERVAL",
              "BYDAY",
              "COUNT",
              "UNTIL",
              "WKST",
            ];
            if (
              rule.FREQ !== "WEEKLY" ||
              (rule.WKST && rule.WKST !== "MO") ||
              Object.keys(rule).some((k) => !supported.includes(k)) ||
              !ev.DTSTART ||
              task
            )
              throw Error("Kiểu lặp chưa hỗ trợ. Hãy xuất thành từng buổi.");
            const baseRaw = ev.DTSTART.value,
              interval = Number(rule.INTERVAL || 1);
            const utcDate = (rawDate) =>
              Date.UTC(
                +rawDate.slice(0, 4),
                +rawDate.slice(4, 6) - 1,
                +rawDate.slice(6, 8),
              );
            const origin = utcDate(baseRaw),
              days = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"],
              weekday = new Date(origin).getUTCDay();
            const weekdays = rule.BYDAY
              ? rule.BYDAY.split(",")
              : [days[weekday]];
            if (
              weekdays.some((d) => !days.includes(d)) ||
              interval < 1 ||
              !Number.isInteger(interval)
            )
              throw Error("Quy tắc theo tuần chưa hỗ trợ.");
            const horizon = +today + 183 * 86400000,
              low = LG.dateAt(day(today), -1),
              until = rule.UNTIL
                ? iso({ ...ev.DTSTART, value: rule.UNTIL })
                : "";
            const excluded = new Set(
              (ev.EXDATE?.value || "")
                .split(",")
                .filter(Boolean)
                .map((value) => iso({ ...ev.EXDATE, value })),
            );
            let count = 0;
            if ((horizon - origin) / 86400000 > 50000)
              throw Error("Mốc lặp nằm ngoài khoảng hỗ trợ.");
            for (let off = 0; origin + off * 86400000 <= horizon; off++) {
              if (Math.floor((off + ((weekday + 6) % 7)) / 7) % interval)
                continue;
              const occurrence = new Date(origin + off * 86400000);
              if (!weekdays.includes(days[occurrence.getUTCDay()])) continue;
              const value =
                occurrence.toISOString().slice(0, 10).replaceAll("-", "") +
                baseRaw.slice(8);
              const local = iso({ ...ev.DTSTART, value });
              if (
                (rule.COUNT && ++count > Number(rule.COUNT)) ||
                (until &&
                  (until.length === 10 ? local.slice(0, 10) : local) > until)
              )
                break;
              if (local.slice(0, 10) < low) continue;
              items.push({
                ...entry,
                key: uid + "@" + local,
                start: local + (local.length === 10 ? "T00:00" : ""),
                action: excluded.has(local) ? "cancel" : entry.action,
                series: true,
              });
            }
          }
        } catch (e) {
          notes.push((ev.SUMMARY?.value || "Mục lịch") + " · " + e.message);
        }
        ev = null;
        continue;
      }
      if (key === "EXDATE" && ev.EXDATE) ev.EXDATE.value += "," + value;
      else ev[key] = { value, tz: left.match(/;TZID="?([^";]+)"?/i)?.[1] };
    }
    if (notes.length === 0 && !items.length && !/END:VCALENDAR/i.test(raw))
      throw Error("Tệp lịch chưa đầy đủ.");
    const unique = new Map();
    for (const entry of items)
      if (!unique.has(entry.key) || !entry.series) unique.set(entry.key, entry);
    return { items: [...unique.values()], notes };
  }
  // Weekly timetables use one column per day. Read only dates and times
  // that are printed on the page or supplied in the user's period mapping.
  function weeklyGrid(rows, periodMap = {}, weekStart = "", trustSource = false) {
    const headerAt = rows.findIndex(
      (r) =>
        r.filter((x) =>
          /thu\s*[2-7]|chu nhat|^t[2-7]\b|^cn\b|monday|tuesday/i.test(fold(x)),
        ).length >= 3,
    );
    if (headerAt < 0) return null;
    const header = rows[headerAt];
    const offsets = { hai: 0, ba: 1, tu: 2, nam: 3, sau: 4, bay: 5 };
    const cols = header.map((txt) => {
      let d = readDate(txt);
      const f = fold(txt);
      if (!d && weekStart) {
        const digit = f.match(/(?:thu\s*|\bt)([2-7])/),
          word = f.match(/thu\s+(hai|ba|tu|nam|sau|bay)/);
        const idx = digit
          ? Number(digit[1]) - 2
          : word
            ? offsets[word[1]]
            : /chu nhat|\bcn\b/.test(f)
              ? 6
              : null;
        if (idx !== null) d = LG.dateAt(weekStart, idx);
      }
      return d?.slice(0, 10) || "";
    });
    const notes = [],
      items = [];
    if (!cols.some(Boolean))
      return {
        items,
        notes: [
          "Lưới tuần thiếu ngày cụ thể. Chọn tuần có ngày tháng hiện rõ trên trang hoặc nhập file lịch.",
        ],
      };
    for (const row of rows.slice(headerAt + 1)) {
      for (let j = 0; j < row.length; j++) {
        const text = row[j] || "",
          date = cols[j];
        if (!date || text.trim().length < 4) continue;
        const f = fold(text);
        const clock = f.match(
          /(\d{1,2})[:h]([0-5]\d)\s*[-–→]\s*(\d{1,2})[:h]([0-5]\d)/,
        );
        const periods =
          f.match(/tiet\s*:?\s*(\d{1,2})\s*[-–]\s*(\d{1,2})/) ||
          fold(row[0]).match(/tiet\s*:?\s*(\d{1,2})\s*[-–]\s*(\d{1,2})/);
        const pad = (n) => n.padStart(2, "0");
        const first = clock
          ? pad(clock[1]) + ":" + clock[2]
          : periods
            ? periodMap[periods[1]]?.[0]
            : "";
        const last = clock
          ? pad(clock[3]) + ":" + clock[4]
          : periods
            ? periodMap[periods[2]]?.[1]
            : "";
        if (!first || !last) {
          notes.push("Chưa xác định giờ của " + text.slice(0, 65));
          continue;
        }
        const start = date + "T" + first,
          minutes = (new Date(date + "T" + last) - new Date(start)) / 60000;
        if (!(minutes > 0)) {
          notes.push("Giờ không hợp lệ ở " + date);
          continue;
        }
        const title =
          text
            .split(/\n|\bTiết\b|\bPhòng\b/i)[0]
            .replace(/^(tên môn học|môn học)\s*:\s*/i, "")
            .trim() || text.slice(0, 80);
        const location =
          text.match(/Phòng\s*:?\s*([^\n,;]+)/i)?.[1]?.trim() || "";
        items.push({
          key: date + "|" + title + "|" + first,
          title,
          kind: "fixed",
          start,
          minutes,
          location,
          review: !trustSource,
          reason: "Buổi học từ lưới tuần, hãy đối chiếu với lịch đang có.",
        });
      }
    }
    return { items, notes };
  }
  function fromChat(rows) {
    const items = [];
    for (const row of [...rows].sort((a, b) => a.at.localeCompare(b.at))) {
      const body = row.text.trim(),
        f = fold(body);
      if (
        !/(deadline|\bhan\b|\bnop\b|\bhop\b|\blich\b|bai tap|bao cao|\bquiz\b|thoi khoa bieu|giao viec|chuyen sang|doi sang|ca lam|lich thi|seminar|workshop)/.test(
          f,
        )
      )
        continue;
      const negatedCancel = /\b(khong|ko|k|dung|chua)\s+(huy|nghi)\b/.test(f);
      const action =
        !negatedCancel && /(^|\s)(huy|nghi buoi|nghi hoc)\b/.test(f)
          ? "cancel"
          : "";
      const hasTaskCue =
        /(deadline|han nop|\bnop bai\b|bai tap|bao cao|\bquiz\b)/.test(f);
      const hasFixedCue =
        /(buoi hop|lich hop|hop nhom|hop lop|hop du an|\bhop\b|lich hoc|buoi hoc|ca lam|lich thi|seminar|workshop)/.test(
          f,
        );
      const task = hasTaskCue || !hasFixedCue;
      const base = new Date(row.at);
      const marker = body.match(
        /^(?:deadline|hạn nộp|lịch họp|lịch học|bài tập)\s*[:：]\s*(.{2,100}?)\s*[|–]\s*/iu,
      );
      const notice = body.match(
        /^(?:hạn nộp|deadline)\s+(.{2,90}?)\s+(?:(?:đã\s+)?(?:dời|đổi|chuyển)\s+(?:(?:từ\s+.+?\s+)?sang|đến|thành)|là|vào)\s+(.+)$/iu,
      );
      const recent = body
        .split(/(?:dời|đổi|chuyển)\s+(?:lại\s+)?(?:sang|thành|đến)|\bsang\b/iu)
        .pop();
      const datePart = marker
        ? body.slice(marker[0].length)
        : notice
          ? notice[2]
          : recent;
      const when = readDate(datePart, base, true);
      const title =
        marker?.[1]?.trim() || notice?.[1]?.trim() || body.slice(0, 135);
      const messageKey = row.key || row.at + "|" + body;
      const explicit =
        (marker || notice) &&
        when.includes("T") &&
        !action &&
        !/[?？]/.test(body) &&
        !/du kien|co the|chua chot|de xuat|chua doi|neu |tam tinh/.test(f) &&
        !/[|–]/.test(datePart);
      const key = explicit
        ? "notice:" +
          fold(title) +
          ":" +
          (task ? "task" : "fixed") +
          (task ? "" : ":" + when.slice(0, 10))
        : messageKey;
      items.push({
        key,
        messageKey,
        title,
        kind: task ? "task" : "fixed",
        start: !task && when.includes("T") ? when : "",
        due: task ? when : "",
        minutes: 45,
        action,
        review: !explicit,
        reason: body.slice(0, 360),
        at: row.at,
        link: "",
      });
    }
    return { items, notes: [] };
  }
  return { csv, fromTable, weeklyGrid, ics, fromChat };
})();
