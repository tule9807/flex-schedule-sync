"use strict";
globalThis.LGPresets = (() => {
  const list = [
    {
      id: "zalo-class",
      label: "Nhóm Zalo lớp / dự án",
      desc: "Quét tin nhắn 72 giờ gần nhất theo mốc thời gian bạn chọn.",
      type: "zalo",
      name: "Nhóm Zalo lớp",
      url: "https://chat.zalo.me/",
      fresh: false,
    },
    {
      id: "moodle",
      label: "LMS Moodle / UTExLMS",
      desc: "Đọc trang tổng và tự động đọc ngầm các môn/bài tập con trên Moodle.",
      type: "moodle",
      name: "Bài tập LMS",
      url: "https://utexlms.hcmute.edu.vn/my/",
      fresh: true,
      crawlLinks: true,
    },
    {
      id: "ute-tkb",
      label: "Thời khóa biểu UTE Online",
      desc: "Đọc lịch học tuần từ cổng đào tạo (điền sẵn giờ tiết mẫu).",
      type: "ute",
      name: "Thời khóa biểu UTE",
      url: "https://online.hcmute.edu.vn/",
      fresh: false,
      periodMap: {
        1: ["07:00", "07:50"],
        2: ["07:50", "08:40"],
        3: ["08:50", "09:40"],
        4: ["09:40", "10:30"],
        5: ["10:40", "11:30"],
        6: ["12:30", "13:20"],
        7: ["13:20", "14:10"],
        8: ["14:20", "15:10"],
        9: ["15:10", "16:00"],
        10: ["16:10", "17:00"],
      },
    },
    {
      id: "gcal-ics",
      label: "Lịch Google / Notion (.ics)",
      desc: "Đồng bộ luồng iCalendar từ Google Calendar, Notion hoặc Canvas.",
      type: "ics",
      name: "Lịch iCalendar",
      url: "",
      asTasks: false,
    },
    {
      id: "company-web",
      label: "Web công ty / bảng việc khác",
      desc: "Đọc bảng HTML hoặc thẻ công việc bằng Visual Picker.",
      type: "web",
      name: "Bảng việc trên web",
      url: "",
      fresh: true,
      fixedWeb: false,
    },
  ];
  const get = (id) => list.find((p) => p.id === id) || null;
  return { list, get };
})();
