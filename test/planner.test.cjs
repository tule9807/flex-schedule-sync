const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
require("../app/core.js");
require("../app/importers.js");
require("../app/ai.js");
require("../app/presets.js");
const source = { id: "A", name: "Bảng lớp" };
const row = {
  key: "a",
  title: "Báo cáo",
  kind: "task",
  due: "2027-01-15T19:00",
};
const ical = (lines) =>
  [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    "UID:exam",
    "SUMMARY:Lớp thử",
    ...lines,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
test("CSV cập nhật đúng ID, không nhân đôi khi nhập lại", () => {
  const s = LG.empty();
  for (const file of ["lich-mau.csv", "doi-han.csv", "doi-han.csv"]) {
    const text = fs.readFileSync(
      path.join(__dirname, "../examples", file),
      "utf8",
    );
    const batch = LGImport.fromTable(LGImport.csv(text));
    assert.equal(batch.notes.length, 0);
    for (const c of batch.items) LG.upsert(s, source, c);
  }
  assert.equal(s.items.length, 3);
  assert.equal(
    s.items.find((i) => i.key === "report-01").due,
    "2027-01-15T18:00",
  );
});
test("việc đã làm/hủy không được mở lại khi nguồn đổi", () => {
  for (const status of ["done", "cancelled"]) {
    const s = LG.empty();
    LG.upsert(s, source, row);
    s.items[0].status = status;
    LG.upsert(s, source, { ...row, due: "2027-02-01" });
    assert.equal(s.items[0].status, status);
    assert.equal(s.items.length, 1);
  }
});
test("hai nguồn trùng tên chuyển sang chờ, không tự dời hạn", () => {
  const s = LG.empty();
  LG.upsert(s, source, row);
  LG.upsert(s, { id: "B", name: "Nhóm" }, { ...row, due: "2027-01-14" });
  assert.equal(s.items.length, 1);
  assert.equal(s.pending.length, 1);
  assert.equal(s.items[0].due, row.due);
});
test("xếp lịch giữ khung cứng, kiểm tra quá tải và không chồng lấn", () => {
  const s = LG.empty(),
    fixed = LG.item({ kind: "fixed", start: "2027-01-15T08:00", minutes: 80 }),
    t = LG.item({ ...row, start: "2027-01-15T08:30", minutes: 30 });
  s.items = [fixed, t, LG.item({ due: "2027-01-15T08:10", minutes: 60 })];
  const out = LG.plan(s, new Date("2027-01-15T08:00"));
  assert.equal(fixed.start, "2027-01-15T08:00");
  assert.equal(t.start, "2027-01-15T09:30");
  assert.equal(out.unplaced, 1);
});
test("chat có định dạng rõ được tự áp dụng, đọc lại và tin cũ không tạo bản sao", () => {
  const msgs = [
    {
      text: "Deadline: Báo cáo | 15/01/2027 21:00",
      at: "2027-01-11T04:00:00Z",
      key: "1",
    },
    {
      text: "Deadline: Báo cáo | 15/01/2027 18:00",
      at: "2027-01-12T04:00:00Z",
      key: "2",
    },
  ];
  const s = LG.empty();
  for (let i = 0; i < 2; i++)
    for (const c of LGImport.fromChat(msgs).items) LG.upsert(s, source, c);
  assert.equal(s.pending.length, 0);
  assert.equal(s.items.length, 1);
  assert.equal(s.items[0].due, "2027-01-15T18:00");
});
test("lời đề xuất và tin không rõ hạn chỉ vào hàng chờ", () => {
  const s = LG.empty(),
    msg = {
      text: "Hay dời lịch họp sang ngày mai?",
      at: "2027-01-10T05:00:00Z",
      key: "3",
    };
  for (const c of LGImport.fromChat([msg]).items) LG.upsert(s, source, c);
  assert.equal(s.items.length, 0);
  assert.equal(s.pending.length, 1);
});
test("ICS UTC, all-day, hủy và chuỗi tuần có ngoại lệ", () => {
  const parsed = LGImport.ics(
    ical(["DTSTART:20270112T020000Z", "DTEND:20270112T030000Z"]),
  );
  assert.equal(parsed.items[0].minutes, 60);
  assert.equal(parsed.items[0].start, LG.stamp(new Date("2027-01-12T02:00Z")));
  const s = LG.empty();
  LG.upsert(s, source, parsed.items[0]);
  const cancel = LGImport.ics(ical(["STATUS:CANCELLED"]));
  LG.upsert(s, source, cancel.items[0]);
  assert.equal(s.items[0].status, "cancelled");
  const recurring = LGImport.ics(
    ical([
      "DTSTART:20270112T080000",
      "DTEND:20270112T090000",
      "RRULE:FREQ=WEEKLY;COUNT=3;BYDAY=TU",
      "EXDATE:20270119T080000",
    ]),
    false,
    new Date("2027-01-10T12:00"),
  );
  assert.equal(recurring.items.length, 3);
  assert.equal(recurring.items[1].action, "cancel");
  assert.equal(
    LGImport.ics(
      ical(["DTSTART;VALUE=DATE:20270112", "DTEND;VALUE=DATE:20270113"]),
    ).items[0].minutes,
    1440,
  );
});
test("bảng tuần giữ đúng ngày và giờ học người dùng khai báo", () => {
  const rows = [
    ["Tiết", "Thứ 2", "Thứ 3", "Thứ 4"],
    ["Tiết 1-2", "", "Toán\nTiết 1-2\nPhòng A1", ""],
  ];
  const grid = LGImport.weeklyGrid(
    rows,
    { 1: ["07:00", "07:50"], 2: ["08:00", "08:50"] },
    "2027-01-11",
  );
  assert.deepEqual(
    [grid.items[0].start, grid.items[0].minutes, grid.items[0].location],
    ["2027-01-12T07:00", 110, "A1"],
  );
  assert.ok(LGImport.weeklyGrid(rows).notes.length);
});
test("từ chối ngày sai, liên kết ngoài http(s), mã trùng trong bảng", () => {
  assert.equal(LG.readDate("31/02/2027"), "");
  assert.equal(LG.safeUrl("javascript:alert(1)"), "");
  const r = LGImport.fromTable([
    ["ID", "Tên việc", "Deadline"],
    ["1", "A", "01/01/2027"],
    ["1", "B", "02/01/2027"],
  ]);
  assert.equal(r.items.length, 0);
  assert.ok(r.notes.length);
});
test("sự kiện all-day ICS không khóa ngày khi xếp việc linh hoạt", () => {
  const s = LG.empty();
  const parsed = LGImport.ics(
    ical(["DTSTART;VALUE=DATE:20270115", "DTEND;VALUE=DATE:20270116"]),
  );
  assert.equal(parsed.items[0].allDay, true);
  LG.upsert(s, source, parsed.items[0]);
  const task = LG.item({ title: "Làm bài", due: "2027-01-15T20:00", minutes: 45 });
  s.items.push(task);
  const res = LG.plan(s, new Date("2027-01-15T08:00"));
  assert.equal(res.unplaced, 0);
  assert.equal(task.start, "2027-01-15T08:00");
});
test("xếp lịch tôn trọng khung giờ làm việc và tránh giờ nghỉ trưa", () => {
  const s = LG.empty();
  s.settings.workStart = "09:00";
  s.settings.workEnd = "18:00";
  s.settings.useBreak = true;
  s.settings.breakStart = "12:00";
  s.settings.breakEnd = "13:00";
  const fixed = LG.item({
    kind: "fixed",
    start: "2027-01-15T09:00",
    minutes: 180,
  });
  const task = LG.item({
    title: "Viết báo cáo",
    due: "2027-01-15T18:00",
    minutes: 60,
  });
  s.items = [fixed, task];
  LG.plan(s, new Date("2027-01-15T08:00"));
  assert.equal(task.start, "2027-01-15T13:00");
});
test("readDate không bắt nhầm số thứ tự có dấu hai chấm, hiểu buổi và tự nhảy năm", () => {
  assert.equal(
    LG.readDate("Bài 3: nộp ngày 15/01/2027"),
    "2027-01-15",
  );
  assert.equal(
    LG.readDate("Nhóm 5: họp 19h ngày 15/01/2027"),
    "2027-01-15T19:00",
  );
  assert.equal(
    LG.readDate("15/01/2027 3h chiều"),
    "2027-01-15T15:00",
  );
  assert.equal(
    LG.readDate("15/01/2027 7h tối"),
    "2027-01-15T19:00",
  );
  assert.equal(
    LG.readDate("hạn 15/01", new Date("2026-12-11T10:00")),
    "2027-01-15",
  );
});
test("fromChat phân loại họp nhóm là fixed và không nhận nhầm câu phủ định hủy", () => {
  const res = LGImport.fromChat([
    {
      text: "Họp nhóm lúc 19h ngày 15/01/2027",
      at: "2027-01-10T08:00:00Z",
      key: "m1",
    },
    {
      text: "Không hủy buổi họp ngày mai",
      at: "2027-01-10T09:00:00Z",
      key: "m2",
    },
  ]);
  assert.equal(res.items.length, 2);
  assert.equal(res.items[0].kind, "fixed");
  assert.equal(res.items[0].start, "2027-01-15T19:00");
  assert.equal(res.items[1].action, "");
});
test("normalize điền đủ settings mặc định cho dữ liệu cũ v0.2", () => {
  const legacy = {
    version: 1,
    items: [],
    sources: [],
    pending: [],
    seen: {},
    logs: [],
  };
  const out = LG.normalize(legacy);
  assert.equal(out.settings.workStart, "08:00");
  assert.equal(out.settings.workEnd, "21:30");
  assert.equal(out.settings.useBreak, true);
  assert.equal(out.settings.breakStart, "12:00");
  assert.equal(out.settings.breakEnd, "13:00");
  assert.equal(out.settings.theme, "auto");
  assert.equal(out.settings.remindEnabled, true);
  assert.equal(out.settings.remindMinutes, 15);
  assert.equal(out.settings.aiProvider, "off");
  assert.equal(out.settings.aiModel, "gemini-2.5-flash");
  assert.equal(out.settings.ollamaUrl, "http://127.0.0.1:11434");
});
test("upcomingReminders tính đúng mốc nhắc trong 24h và bỏ qua đã xong/all-day", () => {
  const s = LG.empty();
  s.settings.remindMinutes = 15;
  s.items = [
    LG.item({
      title: "Họp nhóm",
      kind: "fixed",
      start: "2027-01-15T10:00",
      minutes: 60,
    }),
    LG.item({
      title: "Nộp báo cáo",
      kind: "task",
      due: "2027-01-15T20:00",
      minutes: 45,
    }),
    LG.item({
      title: "Đã xong",
      kind: "fixed",
      start: "2027-01-15T11:00",
      status: "done",
    }),
    LG.item({
      title: "Ngày lễ",
      kind: "fixed",
      start: "2027-01-15T00:00",
      allDay: true,
      minutes: 1440,
    }),
    LG.item({
      title: "Tuần sau",
      kind: "fixed",
      start: "2027-01-22T09:00",
    }),
  ];
  const rems = LG.upcomingReminders(s, new Date("2027-01-15T08:00"));
  assert.equal(rems.length, 2);
  assert.equal(rems[0].title, "Họp nhóm");
  assert.equal(rems[0].at, new Date("2027-01-15T09:45").getTime());
  assert.equal(rems[1].title, "Nộp báo cáo");
  assert.equal(rems[1].at, new Date("2027-01-15T19:45").getTime());
});
test("LGAI.parseAIResponse bóc JSON fenced, gán review đúng và bỏ dữ liệu lỗi", () => {
  const raw =
    "```json\n" +
    JSON.stringify([
      {
        title: "Họp sprint",
        kind: "fixed",
        start: "2027-01-16T09:30",
        minutes: 60,
        location: "Phòng B2",
        confidence: 0.95,
        reason: "Chốt lịch họp",
      },
      {
        title: "Làm slide",
        kind: "task",
        due: "2027-01-17",
        confidence: 0.65,
        reason: "Tin hỏi dò",
      },
      { title: "" },
      null,
    ]) +
    "\n```";
  const parsed = LGAI.parseAIResponse(raw, new Date("2027-01-15T08:00"));
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].kind, "fixed");
  assert.equal(parsed[0].review, false);
  assert.equal(parsed[0].location, "Phòng B2");
  assert.equal(parsed[1].review, true);
  assert.equal(parsed[1].due, "2027-01-17");
});
test("LGPresets có đủ các mẫu cấu hình cộng đồng hợp lệ", () => {
  assert.ok(Array.isArray(LGPresets.list) && LGPresets.list.length >= 5);
  const ute = LGPresets.get("ute-tkb");
  assert.equal(ute.type, "ute");
  assert.ok(ute.periodMap[1]);
  assert.equal(LGPresets.get("moodle").crawlLinks, true);
});
test("expandRecurrence sinh đúng chuỗi lặp hằng ngày, hằng tuần và T2-T6", () => {
  const weekly = LG.expandRecurrence(
    { title: "Học Toán", kind: "fixed", start: "2027-01-11T08:00", minutes: 90 },
    { freq: "weekly", count: 3 },
  );
  assert.equal(weekly.length, 3);
  assert.equal(weekly[0].seriesId, weekly[2].seriesId);
  assert.deepEqual(
    weekly.map((x) => x.start),
    ["2027-01-11T08:00", "2027-01-18T08:00", "2027-01-25T08:00"],
  );
  // 2027-01-15 is Friday -> next weekdays skip Sat(16) and Sun(17) -> Mon(18)
  const wkdays = LG.expandRecurrence(
    { title: "Standup", kind: "fixed", start: "2027-01-15T09:00", minutes: 15 },
    { freq: "weekdays", count: 3 },
  );
  assert.deepEqual(
    wkdays.map((x) => x.start),
    ["2027-01-15T09:00", "2027-01-18T09:00", "2027-01-19T09:00"],
  );
});
test("trustSource bỏ qua cờ review trên weeklyGrid và fromTable", () => {
  const rows = [
    ["Tiết", "Thứ 2", "Thứ 3", "Thứ 4"],
    ["Tiết 1-2", "", "Toán\nTiết 1-2\nPhòng A1", ""],
  ];
  const trusted = LGImport.weeklyGrid(
    rows,
    { 1: ["07:00", "07:50"], 2: ["08:00", "08:50"] },
    "2027-01-11",
    true,
  );
  assert.equal(trusted.items[0].review, false);
  const tbl = LGImport.fromTable(
    [
      ["Tên việc", "Ngày giờ", "Loại"],
      ["Họp tuần", "15/01/2027 09:00", "fixed"],
    ],
    { trustSource: true },
  );
  assert.equal(tbl.items[0].review, false);
});
test("LGAI.selectNewRows lọc đúng tin mới, đính kèm ngữ cảnh và không gọi lại tin cũ", () => {
  const msgs = [
    { key: "k1", at: "2027-01-10T08:00:00Z", sender: "An", text: "Bài 3 khi nào nộp?" },
    { key: "k2", at: "2027-01-10T08:01:00Z", sender: "Bình", text: "Đợi thầy báo" },
    { key: "k3", at: "2027-01-10T09:00:00Z", sender: "Thầy A", text: "Thứ 6 18h nộp nhé" },
  ];
  const r1 = LGAI.selectNewRows(msgs, ["k1", "k2"]);
  assert.equal(r1.fresh.length, 1);
  assert.equal(r1.fresh[0].key, "k3");
  assert.equal(r1.context.length, 2);
  const r2 = LGAI.selectNewRows(msgs, ["k1", "k2", "k3"]);
  assert.equal(r2.fresh.length, 0);
  assert.equal(r2.processedKeys.length, 0);
});
test("parseQuickAdd phân loại đúng lịch cứng/mềm, giờ và thời lượng phút", () => {
  const base = new Date("2027-01-11T09:00");
  const meet = LG.parseQuickAdd("Họp nhóm 19h thứ 5 60p", base);
  assert.equal(meet.kind, "fixed");
  assert.equal(meet.start, "2027-01-14T19:00");
  assert.equal(meet.minutes, 60);
  const task = LG.parseQuickAdd("Nộp báo cáo 15/01/2027 18h 90p", base);
  assert.equal(task.kind, "task");
  assert.equal(task.start, "");
  assert.equal(task.due, "2027-01-15T18:00");
  assert.equal(task.minutes, 90);
});
test("toIcs xuất tệp iCalendar hợp lệ và đọc lại được bằng LGImport.ics", () => {
  const s = LG.empty();
  s.items = [
    LG.item({
      title: "Họp dự án",
      kind: "fixed",
      start: "2027-01-15T09:00",
      minutes: 60,
      location: "Phòng A",
    }),
    LG.item({
      title: "Đã xong không xuất",
      kind: "fixed",
      start: "2027-01-15T11:00",
      status: "done",
    }),
  ];
  const icsText = LG.toIcs(s);
  assert.ok(icsText.includes("BEGIN:VCALENDAR"));
  const parsed = LGImport.ics(icsText);
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].title, "Họp dự án");
  assert.equal(parsed.items[0].minutes, 60);
  assert.equal(parsed.items[0].location, "Phòng A");
});
