"use strict";
globalThis.WebHelper = (() => {
  const local = Boolean(
    globalThis.chrome?.scripting?.executeScript && chrome.runtime?.id,
  );
  const key = "lich-gon.helper.id";
  let id = "",
    ready = false;
  const send = async (action, data = {}) => {
    if (!id || !globalThis.chrome?.runtime?.sendMessage)
      throw Error("Hãy kết nối tiện ích trong mục Nguồn lịch.");
    const reply = await chrome.runtime.sendMessage(id, {
      protocol: "lich-gon/2",
      action,
      ...data,
    });
    if (!reply?.ok)
      throw Error(
        reply?.error || "Tiện ích chưa trả lời. Kiểm tra lại kết nối.",
      );
    return reply.value;
  };
  async function probe() {
    if (local) return;
    try {
      id =
        document.documentElement.dataset.lichGonHelper ||
        localStorage.getItem(key) ||
        "";
      ready = !!(await send("hello"));
      if (ready) localStorage.setItem(key, id);
    } catch {
      ready = false;
    }
    window.dispatchEvent(new Event("lich-gon-helper-change"));
  }
  async function approved(action, data) {
    const result = await send(action, data);
    if (result === true) return true;
    const stop = Date.now() + 120000;
    while (Date.now() < stop) {
      await new Promise((r) => setTimeout(r, 800));
      const status = await send("grant-result", { request: result });
      if (status === "allowed") return true;
      if (status && typeof status === "object" && status.legacy)
        return status.legacy;
      if (status === "denied") return false;
    }
    throw Error(
      "Cửa sổ duyệt nguồn đã hết thời gian. Chọn Cấp quyền để thử lại.",
    );
  }
  async function detach() {
    await send("disconnect");
    localStorage.removeItem(key);
    delete document.documentElement.dataset.lichGonHelper;
    id = "";
    ready = false;
    window.dispatchEvent(new Event("lich-gon-helper-change"));
  }
  window.addEventListener("lich-gon-paired", probe);
  if (/^https?:$/.test(location.protocol) && "serviceWorker" in navigator) {
    window.addEventListener("load", () =>
      navigator.serviceWorker.register("./sw.js").catch(() => {
        if (!navigator.onLine)
          document.querySelector("#network").textContent =
            "Đang ngoại tuyến. Giữ tab này mở để tiếp tục dùng lịch đã lưu.";
      }),
    );
  }
  if (!local && /^https?:$/.test(location.protocol)) {
    queueMicrotask(probe);
    window.addEventListener("focus", probe);
  }
  return {
    local,
    available: () => local || ready,
    grant: (source) => approved("grant", { source }),
    grantBatch: (sources) => approved("grant-batch", { sources }),
    detach,
    read: (source, cutoff) => send("read", { id: source.id, cutoff }),
    drop: (id) => send("remove", { id }),
    pick: (url) => send("pick", { url }),
    syncReminders: (reminders) => send("sync-reminders", { reminders }),
    listZaloGroups: () => send("list-zalo"),
    markSynced: () => send("mark-synced"),
    pullBgUpdates: () => send("pull-bg-updates"),
  };
})();
