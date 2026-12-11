"use strict";
(async () => {
  const key = "request:" + location.hash.slice(1),
    result = document.querySelector("#result"),
    approve = document.querySelector("#allow");
  const r = (await chrome.storage.session.get(key))[key];
  if (!r || r.expires <= Date.now() || r.status !== "pending") {
    result.textContent = "Yêu cầu đã hết hạn. Quay lại trang lịch để thử lại.";
    return;
  }
  const srcs = Array.isArray(r.srcs) ? r.srcs : r.src ? [r.src] : [];
  if (!srcs.length) {
    result.textContent = "Yêu cầu không chứa nguồn hợp lệ.";
    return;
  }
  const first = srcs[0];
  const url = new URL(first.url);
  const rows = [["Trang nhận dữ liệu", r.site]];
  if (srcs.length === 1) {
    rows.push(
      ["Tên nguồn", first.name],
      [
        "Trang nguồn",
        first.type === "ics"
          ? url.origin + " (luồng iCalendar)"
          : url.origin + url.pathname,
      ],
    );
    if (first.type === "zalo")
      rows.push(
        ["Nhóm / Người dùng Zalo", first.group],
        ["Đọc từ", first.since],
        ["Tự tìm và mở hội thoại", first.switchGroup ? "Có" : "Tắt"],
      );
    else if (first.crawlLinks)
      rows.push(["Đọc ngầm trang con", "Có (tối đa " + (first.maxChildPages || 12) + " trang)"]);
    else if (first.scope || first.cardRow)
      rows.push(["Vùng đọc", first.scope || first.cardRow]);
  } else {
    document.querySelector("h1").textContent =
      "Kết nối " + srcs.length + " nguồn cùng lúc";
    approve.textContent = "Cho phép cả " + srcs.length + " nguồn";
    rows.push(
      ["Trang nguồn", url.origin],
      ["Số lượng", srcs.length + " nguồn"],
      [
        "Danh sách",
        srcs.map((s) => s.group || s.name).join(", "),
      ],
    );
    if (first.since) rows.push(["Đọc từ", first.since]);
  }
  for (const [label, value] of rows) {
    const dt = document.createElement("dt"),
      dd = document.createElement("dd");
    dt.textContent = label;
    dd.textContent = value;
    document.querySelector("dl").append(dt, dd);
  }
  const finish = async (status) => {
    await chrome.storage.session.set({ [key]: { ...r, status } });
    result.textContent =
      status === "allowed"
        ? "Đã cho phép. Bạn có thể quay lại trang lịch."
        : "Đã từ chối.";
    setTimeout(() => window.close(), 350);
  };
  approve.disabled = false;
  approve.onclick = async () => {
    try {
      approve.disabled = true;
      const ok = await chrome.permissions.request({
        origins: [url.protocol + "//" + url.hostname + "/*"],
      });
      if (
        !ok ||
        r.expires < Date.now() ||
        !(await chrome.storage.local.get("site:" + r.site))["site:" + r.site]
      )
        return finish("denied");
      const toSave = {};
      for (const s of srcs) {
        if (!s.ephemeral)
          toSave["source:" + JSON.stringify([r.site, s.id])] = s;
      }
      if (Object.keys(toSave).length) await chrome.storage.local.set(toSave);
      await finish("allowed");
    } catch (e) {
      result.textContent = e.message;
      approve.disabled = false;
    }
  };
  document.querySelector("#deny").onclick = () => finish("denied");
})().catch((e) => (document.querySelector("#result").textContent = e.message));
