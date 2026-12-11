"use strict";
globalThis.LGConnect = (() => {
  const available = () =>
    !!globalThis.chrome?.scripting?.executeScript && !!chrome.runtime?.id;
  const pattern = (url) => {
    const u = new URL(url);
    return u.protocol + "//" + u.hostname + "/*";
  };
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  // Serialized into the isolated world of one explicitly selected tab. Keep self-contained.
  async function inspect(src, cutoff) {
    try {
      const tidy = (v) => (v || "").replace(/\s+/g, " ").trim();
      const norm = (v) =>
        tidy(v)
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/đ/gi, "d")
          .toLowerCase();
      const notes = [];
      const source = new URL(src.url),
        current = new URL(location.href);
      if (current.origin !== source.origin)
        throw Error(
          "Trang đã chuyển tên miền. Kiểm tra đăng nhập và URL nguồn.",
        );
      if (
        src.type !== "zalo" &&
        (current.pathname.replace(/\/$/, "") !==
          source.pathname.replace(/\/$/, "") ||
          current.search !== source.search ||
          current.hash !== source.hash)
      )
        throw Error("Trang đã đổi địa chỉ. Hãy mở đúng trang nguồn.");
      if (
        document.querySelector("input[type=password]") &&
        !document.querySelector("main table tbody tr")
      )
        throw Error(
          "Phiên đăng nhập tại " +
            location.hostname +
            " đã hết hạn hoặc đang ở trang đăng nhập. Hãy mở trang web và đăng nhập trước.",
        );
      if (src.type === "zalo") {
        if (location.hostname !== "chat.zalo.me")
          throw Error("Nguồn nhóm cần dùng chat.zalo.me.");
        const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const header = () =>
          document.querySelector(
            src.header ||
              "#header .header-title, #header .header-title-name, #header .truncate, #conversationHeader .truncate, .chat-header__title, .chat-info__header__title, [data-lg-chat-title]",
          );
        const area = () =>
          document.querySelector(
            src.scope ||
              "#messageView, #messageViewContainer, #message-view, [data-lg-messages]",
          );
        const firstMessage = () =>
          area()?.querySelector(
            ".chat-message[id], [data-message-id], [data-lg-message]",
          );
        if (
          document.querySelector(
            ".qrcode, [data-translate-inner='STR_LOGIN_QR'], .login-box",
          ) &&
          !area() &&
          !document.querySelector(".conv-item, #contact-search-input")
        )
          throw Error(
            "Zalo Web chưa đăng nhập trên trình duyệt này. Hãy mở chat.zalo.me quét QR rồi thử lại.",
          );
        const setReactInput = (inp, val) => {
          const setter = Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
          )?.set;
          if (setter) setter.call(inp, val);
          else inp.value = val;
          inp.dispatchEvent(new Event("input", { bubbles: true }));
          inp.dispatchEvent(new Event("change", { bubbles: true }));
        };
        const waitSwitch = async (previous) => {
          for (let n = 0; n < 26; n++) {
            await wait(200);
            if (
              tidy(header()?.textContent) === src.group &&
              firstMessage() &&
              (!previous || previous !== firstMessage())
            )
              return true;
          }
          return tidy(header()?.textContent) === src.group;
        };
        if (tidy(header()?.textContent) !== src.group && src.switchGroup) {
          const matches = [
            ...document.querySelectorAll(".conv-item, [data-lg-conversation]"),
          ].filter((el) => {
            const name = el.querySelector(
              ".conv-item-title__name, .conv-item-title .truncate, .conv-item-title, [data-lg-name]",
            );
            return name && tidy(name.textContent) === src.group;
          });
          if (matches.length === 1) {
            const previous = firstMessage();
            matches[0].click();
            if (!(await waitSwitch(previous)) && previous && previous === firstMessage())
              throw Error("Nội dung nhóm mới chưa tải xong. Cập nhật lại sau.");
          } else if (matches.length === 0) {
            const searchInput = document.querySelector(
              src.searchInput ||
                '#contact-search-input, input[data-id="txt_Main_Search"], input[placeholder*="Tìm kiếm"], [data-lg-search]',
            );
            if (searchInput) {
              searchInput.focus();
              setReactInput(searchInput, src.group);
              let found = [];
              for (let n = 0; n < 15; n++) {
                await wait(200);
                const items = [
                  ...document.querySelectorAll(
                    '.friend-item, .search-result-item, .conv-item, [data-id^="div_SearchResult"], [data-lg-search-item]',
                  ),
                ];
                found = items.filter((el) => {
                  const nameEl = el.querySelector(
                    ".name, .conv-item-title__name, .conv-item-title .truncate, .truncate, [data-lg-name]",
                  );
                  return nameEl && tidy(nameEl.textContent) === src.group;
                });
                if (found.length) break;
              }
              const clearSearch = () => {
                const closeBtn = document.querySelector(
                  '#search-close-btn, .search-close, [data-id="btn_Close_Search"]',
                );
                if (closeBtn) closeBtn.click();
                else setReactInput(searchInput, "");
              };
              if (found.length > 1) {
                clearSearch();
                throw Error(
                  "Tìm thấy nhiều nhóm/người trùng tên “" +
                    src.group +
                    "” trên Zalo. Hãy đặt biệt danh riêng hoặc mở trực tiếp cuộc hội thoại.",
                );
              }
              if (found.length === 1) {
                const previous = firstMessage();
                found[0].click();
                await waitSwitch(previous);
                clearSearch();
                await wait(200);
              } else {
                clearSearch();
              }
            }
          }
        }
        if (tidy(header()?.textContent) !== src.group)
          throw Error(
            "Chưa mở được nhóm/người “" +
              src.group +
              "” trong Zalo Web. Kiểm tra chính xác tên hoặc bật cho phép tự tìm nhóm.",
          );
        const root = area();
        if (!root)
          throw Error(
            "Chưa nhận ra vùng hội thoại. Hãy cấu hình bộ chọn vùng tin nhắn.",
          );
        const rows = [],
          keySet = new Set(),
          from = new Date(cutoff).getTime();
        let min = Infinity,
          unavailable = 0,
          messageCount = 0;
        const scanVisible = () => {
          if (tidy(header()?.textContent) !== src.group || root !== area())
            throw Error("Nhóm đã thay đổi trong lúc đọc.");
          const messages = root.querySelectorAll(
            src.row ||
              '.chat-message[id^="bb_msg_id_"], [data-lg-message], [data-message-id], .chat-message[id]',
          );
          messageCount = Math.max(messages.length, messageCount);
          let lastSender = "";
          for (const el of messages) {
            const senderEl = el.querySelector(
              ".message-sender-name-content, .sender-name, .card-sender-name, [data-lg-sender]",
            );
            const senderFound = tidy(senderEl?.textContent);
            if (senderFound) lastSender = senderFound;
            const isMe =
              el.classList.contains("me") ||
              el.classList.contains("chat-message--me");
            const sender = senderFound || (isMe ? "Tôi" : lastSender);
            const timestamp =
              el.dataset.timestamp ||
              el.querySelector("time[datetime]")?.dateTime ||
              el.getAttribute("data-time");
            const msgId =
              el.dataset.messageId || el.dataset.msgId || el.id || "";
            const encoded = msgId.match(/(?:^|\D)(1[5-9]\d{11})(?:\D|$)/);
            const fallback = encoded?.[1];
            const raw = timestamp || fallback;
            let t = NaN;
            if (/^\d{10,13}$/.test(raw || ""))
              t = Number(raw) * (String(raw).length === 10 ? 1000 : 1);
            else if (raw) t = Date.parse(raw);
            if (!Number.isFinite(t)) {
              unavailable++;
              continue;
            }
            min = Math.min(min, t);
            if (t < from || t > Date.now() + 60000) continue;
            const body =
              el.querySelector(
                src.body ||
                  "[data-lg-text], .text-message, .text, .content-message, .card--text, .text--cell",
              ) || el;
            const text = tidy(body.innerText || body.textContent).slice(
              0,
              1800,
            );
            const key = msgId || t + "|" + text;
            if (text && !keySet.has(key)) {
              rows.push({
                text,
                sender: sender.slice(0, 80),
                at: new Date(t).toISOString(),
                key,
              });
              keySet.add(key);
            }
          }
        };
        const visibleScroller = [root, ...root.querySelectorAll("div")].find(
          (el) =>
            el.scrollHeight > el.clientHeight + 40 &&
            el.clientHeight > 100 &&
            /auto|scroll/.test(getComputedStyle(el).overflowY),
        );
        scanVisible();
        if (
          visibleScroller &&
          min > from &&
          !(messageCount > 0 && min === Infinity)
        ) {
          const original = visibleScroller.scrollTop;
          let stalled = 0;
          try {
            for (let n = 0; n < 18 && min > from && stalled < 3; n++) {
              const previous = min,
                oldTop = visibleScroller.scrollTop;
              visibleScroller.scrollTop = Math.max(
                0,
                oldTop - Math.max(250, 0.8 * visibleScroller.clientHeight),
              );
              await wait(280);
              scanVisible();
              stalled =
                previous === min && oldTop === visibleScroller.scrollTop
                  ? stalled + 1
                  : 0;
            }
          } finally {
            if (root === area() && tidy(header()?.textContent) === src.group)
              visibleScroller.scrollTop = original;
          }
        }
        if (min > from && !(messageCount > 0 && min === Infinity))
          notes.push(
            "Phần tin đã tải chưa phủ hết mốc bắt đầu. Cuộn lên trong nhóm rồi cập nhật lại.",
          );
        if (unavailable)
          notes.push(unavailable + " mục thiếu mốc thời gian đọc được.");
        if (!messageCount)
          notes.push("Chưa nhận ra tin nhắn ở giao diện hiện tại.");
        return { mode: "chat", rows, notes };
      }
      const extractMoodleDoc = (doc, pageUrl) => {
        const out = [];
        const pUrl = new URL(pageUrl);
        const isActivity = /\/mod\/(assign|quiz)\/view\.php$/.test(
          pUrl.pathname,
        );
        if (isActivity) {
          const title = tidy(doc.querySelector("h1")?.textContent),
            lines = [
              ...doc.querySelectorAll(
                '[data-region="activity-dates"] div, .activity-dates div, .submissionstatustable tr, #intro + .box p',
              ),
            ];
          const line = lines
            .map((el) => ({
              text: tidy(el.innerText || el.textContent),
              ts: el.querySelector("time")?.getAttribute("datetime"),
            }))
            .filter((x) =>
              /due date|due:|close[sd]?:|han (nop|chot)|dong (bai|de)|ket thuc|dong:/.test(
                norm(x.text),
              ),
            )
            .sort((a, b) => a.text.length - b.text.length)[0];
          if (title && line)
            out.push({
              title,
              raw: line.ts || line.text,
              key: pageUrl,
              link: pageUrl,
            });
        }
        const blocks = doc.querySelectorAll(
          '[data-region="event-list-item"], .eventlist .event, .calendar_event_course, [data-event-id]',
        );
        for (const b of blocks) {
          const a = b.querySelector(
            'a[href*="/mod/assign/"],a[href*="/mod/quiz/"],[data-action="view-event"]',
          );
          if (!a) continue;
          const href = a.getAttribute("href");
          const resolved = href ? new URL(href, pageUrl).href : pageUrl;
          const title = tidy(a.getAttribute("aria-label") || a.textContent);
          const t = b.querySelector("time[datetime], [data-timestamp]"),
            ts =
              t?.getAttribute("datetime") ||
              t?.dataset.timestamp ||
              b.dataset.timesort;
          if (title)
            out.push({
              title,
              key: b.dataset.eventId || resolved,
              link: resolved,
              raw:
                ts || tidy(b.querySelector(".date, .dimmed_text")?.textContent),
            });
        }
        return out;
      };
      const extractCardsDoc = (doc, pageUrl) => {
        const root = src.scope ? doc.querySelector(src.scope) : doc;
        if (!root) return null;
        const cards = [...root.querySelectorAll(src.cardRow)];
        if (!cards.length) return null;
        if (cards.length > 1500)
          notes.push("Danh sách dài hơn 1.500 thẻ. Chỉ đọc phần đầu.");
        const rows = [["id", "title", "due", "start"]],
          links = [];
        for (const card of cards.slice(0, 1500)) {
          const value = (k) => {
            const selector = src.card?.[k],
              el = selector && card.querySelector(selector);
            if (!el) return "";
            return (
              el.getAttribute?.("datetime") ||
              el.dateTime ||
              tidy(el.innerText || el.textContent)
            );
          };
          rows.push([
            value("key") || card.dataset?.id || card.id || "",
            value("title"),
            value("due"),
            value("start"),
          ]);
          const href = card.querySelector("a[href]")?.getAttribute("href");
          links.push(href ? new URL(href, pageUrl).href : pageUrl);
        }
        return { rows, links };
      };
      const extractTablesDoc = (doc, pageUrl) => {
        const tbls = [...doc.querySelectorAll(src.scope || "table")];
        return tbls.map((table) => {
          const tr = [...table.querySelectorAll("tr")].filter(
            (r) => r.closest("table") === table,
          );
          const head =
            tr.findIndex((r) => r.querySelector("th")) >= 0
              ? tr.findIndex((r) => r.querySelector("th"))
              : 0;
          const selected = tr.slice(head, head + 1501);
          if (tr.length - head > 1501)
            notes.push("Bảng dài hơn 1.500 dòng. Chỉ đọc phần đầu.");
          const spans = [];
          const grid = tr.slice(0, 1501).map((r) => {
            const cells = [];
            let col = 0;
            for (const cell of r.cells) {
              while (spans[col] > 0) col++;
              cells[col] = (cell.innerText || cell.textContent || "").trim();
              for (let n = 0; n < cell.colSpan; n++)
                spans[col + n] = cell.rowSpan || 1;
              col += cell.colSpan;
            }
            for (let k = 0; k < spans.length; k++) if (spans[k]) spans[k]--;
            return cells;
          });
          return {
            grid,
            rows: selected.map((r) =>
              [...r.cells].map((c) => tidy(c.innerText || c.textContent)),
            ),
            links: selected.slice(1).map((r) => {
              const href = r.querySelector("a[href]")?.getAttribute("href");
              return href ? new URL(href, pageUrl).href : "";
            }),
          };
        });
      };
      const fetchChildDocs = async (urls) => {
        const docs = [];
        let loginWarn = false;
        const parser = new DOMParser();
        for (let i = 0; i < urls.length; i += 4) {
          const batchUrls = urls.slice(i, i + 4);
          const results = await Promise.all(
            batchUrls.map(async (u) => {
              try {
                const res = await fetch(u, {
                  credentials: "include",
                  redirect: "follow",
                  signal: AbortSignal.timeout(15000),
                });
                if (!res.ok) return null;
                const finalU = new URL(res.url || u);
                if (finalU.origin !== location.origin) return null;
                const html = await res.text();
                const doc = parser.parseFromString(html, "text/html");
                if (
                  doc.querySelector("input[type=password]") &&
                  !doc.querySelector("main table tbody tr")
                ) {
                  loginWarn = true;
                  return null;
                }
                return { url: finalU.href, doc };
              } catch {
                return null;
              }
            }),
          );
          for (const r of results) if (r) docs.push(r);
        }
        if (loginWarn)
          notes.push("Một số trang con yêu cầu đăng nhập lại phiên trên trình duyệt.");
        return docs;
      };
      const collectChildUrls = (doc, baseUrl, defaultSel, maxPages, seenUrls) => {
        const els = [...doc.querySelectorAll(src.linkSelector || defaultSel)];
        const urls = [];
        for (const a of els) {
          try {
            const href = a.getAttribute("href");
            if (!href) continue;
            const u = new URL(href, baseUrl);
            u.hash = "";
            if (u.origin !== location.origin) continue;
            if (src.linkPattern && !u.href.includes(src.linkPattern)) continue;
            if (seenUrls.has(u.href)) continue;
            seenUrls.add(u.href);
            urls.push(u.href);
            if (urls.length >= maxPages) break;
          } catch {}
        }
        return urls;
      };
      if (src.type === "moodle") {
        const entries = extractMoodleDoc(document, location.href);
        if (src.crawlLinks) {
          const maxPages = Math.min(25, Math.max(1, Number(src.maxChildPages) || 12));
          const seenUrls = new Set([location.href.split("#")[0]]);
          const firstHop = collectChildUrls(
            document,
            location.href,
            'a[href*="/course/view.php"], a[href*="/mod/assign/"], a[href*="/mod/quiz/"]',
            maxPages,
            seenUrls,
          );
          const childDocs = await fetchChildDocs(firstHop);
          const secondHop = [];
          for (const ch of childDocs) {
            entries.push(...extractMoodleDoc(ch.doc, ch.url));
            if (/\/course\/view\.php/.test(new URL(ch.url).pathname)) {
              const acts = collectChildUrls(
                ch.doc,
                ch.url,
                'a[href*="/mod/assign/view.php"], a[href*="/mod/quiz/view.php"]',
                Math.max(0, maxPages - secondHop.length),
                seenUrls,
              );
              secondHop.push(...acts);
            }
          }
          if (secondHop.length) {
            const actDocs = await fetchChildDocs(secondHop.slice(0, maxPages));
            for (const ch of actDocs)
              entries.push(...extractMoodleDoc(ch.doc, ch.url));
          }
        }
        if (entries.length) return { mode: "moodle", entries, notes };
      }
      if (src.type === "web" && src.cardRow) {
        const allTables = [];
        const firstCardTbl = extractCardsDoc(document, location.href);
        if (firstCardTbl) allTables.push(firstCardTbl);
        if (src.crawlLinks) {
          const maxPages = Math.min(25, Math.max(1, Number(src.maxChildPages) || 12));
          const seenUrls = new Set([location.href.split("#")[0]]);
          const childUrls = collectChildUrls(
            document,
            location.href,
            "a[href]",
            maxPages,
            seenUrls,
          );
          const childDocs = await fetchChildDocs(childUrls);
          for (const ch of childDocs) {
            const tbl = extractCardsDoc(ch.doc, ch.url);
            if (tbl) allTables.push(tbl);
          }
        }
        if (!allTables.length)
          throw Error("Chưa thấy bảng hoặc thẻ công việc theo bộ chọn đã lưu.");
        return { mode: "tables", tables: allTables, notes };
      }
      const tablesOut = extractTablesDoc(document, location.href);
      if (src.crawlLinks && src.type === "web") {
        const maxPages = Math.min(25, Math.max(1, Number(src.maxChildPages) || 12));
        const seenUrls = new Set([location.href.split("#")[0]]);
        const childUrls = collectChildUrls(
          document,
          location.href,
          "a[href]",
          maxPages,
          seenUrls,
        );
        const childDocs = await fetchChildDocs(childUrls);
        for (const ch of childDocs)
          tablesOut.push(...extractTablesDoc(ch.doc, ch.url));
      }
      if (!tablesOut.length)
        throw Error(
          "Chưa thấy bảng. Mở trang danh sách, trang hoạt động LMS hoặc chọn nguồn iCalendar.",
        );
      const selectedWeek =
        [...document.querySelectorAll("select option:checked")]
          .map((o) => o.textContent)
          .find((t) => /\d{1,2}\/\d{1,2}\/20\d\d\s*(?:[-–]|đến)/i.test(t)) ||
        "";
      return {
        mode: "tables",
        selectedWeek,
        tables: tablesOut,
        notes,
      };
    } catch (error) {
      return { error: error.message };
    }
  }
  const canonical = (v) => {
    const u = new URL(v);
    return u.origin + u.pathname.replace(/\/$/, "") + u.search + u.hash;
  };
  async function read(src, cutoff) {
    if (!available())
      throw Error(
        "Để đọc tab đã đăng nhập, cài thư mục dự án làm tiện ích Chrome/Edge và mở Lịch Gọn từ biểu tượng tiện ích.",
      );
    if (!(await chrome.permissions.contains({ origins: [pattern(src.url)] })))
      throw Error("Thiếu quyền tên miền. Chọn Cấp quyền trong thẻ nguồn.");
    if (src.type === "ics") {
      const r = await fetch(src.url, {
        credentials: "omit",
        redirect: "follow",
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });
      const finalUrl = new URL(r.url || src.url);
      if (
        finalUrl.protocol !== "https:" &&
        !(
          finalUrl.protocol === "http:" &&
          ["127.0.0.1", "localhost"].includes(finalUrl.hostname)
        )
      )
        throw Error("Chuyển hướng tới địa chỉ HTTP không an toàn.");
      if (!r.ok) throw Error("Máy chủ trả HTTP " + r.status);
      return LGImport.ics(await r.text(), src.asTasks);
    }
    let tabs = await chrome.tabs.query({ url: pattern(src.url) });
    tabs = tabs.filter(
      (t) =>
        src.type === "zalo" ||
        (t.url && canonical(t.url) === canonical(src.url)),
    );
    let ownedTab;
    const fresh = src.fresh ?? (src.type === "web" || src.type === "moodle");
    if ((!tabs.length || fresh) && src.type !== "zalo") {
      const tab = await chrome.tabs.create({ url: src.url, active: false });
      ownedTab = tab.id;
      for (let n = 0; n < 40; n++) {
        await pause(300);
        if ((await chrome.tabs.get(tab.id)).status === "complete") break;
      }
      tabs = [tab];
    } else if (!tabs.length && src.type === "zalo" && src.switchGroup) {
      const tab = await chrome.tabs.create({
        url: "https://chat.zalo.me/",
        active: false,
      });
      ownedTab = tab.id;
      for (let n = 0; n < 45; n++) {
        await pause(300);
        if ((await chrome.tabs.get(tab.id)).status === "complete") break;
      }
      await pause(1800);
      tabs = [tab];
    }
    if (!tabs.length)
      throw Error(
        "Mở Zalo Web và chọn nhóm “" +
          src.group +
          "” trên laptop (hoặc bật tự tìm nhóm trong cấu hình nguồn).",
      );
    let lastError;
    try {
      for (const tab of tabs) {
        try {
          let scan;
          for (let attempt = 0; attempt < 5; attempt++) {
            const response = await chrome.scripting.executeScript({
              target: { tabId: tab.id },
              func: inspect,
              args: [src, cutoff],
            });
            scan = response[0]?.result;
            const retryable =
              scan?.error?.includes("Chưa thấy") ||
              scan?.error?.includes("Chưa mở được nhóm") ||
              scan?.error?.includes("Chưa nhận ra") ||
              (scan?.mode === "moodle" && !scan.entries?.length);
            if (!ownedTab || !retryable) break;
            await pause(src.type === "zalo" ? 900 : 400);
          }
          if (scan?.error) throw Error(scan.error);
          if (!scan)
            throw Error(
              "Trang chưa sẵn sàng hoặc trình duyệt chặn đọc. Kiểm tra nhóm, URL và bộ chọn.",
            );
          if (scan.mode === "chat") {
            const data = LGImport.fromChat(scan.rows);
            data.notes.push(...scan.notes);
            data.rawRows = scan.rows.slice(-120);
            return data;
          }
          if (scan.mode === "moodle") {
            const items = [],
              notes = [...scan.notes];
            for (const row of scan.entries) {
              let due = LG.readDate(row.raw);
              if (/^\d{10,13}$/.test(row.raw || ""))
                due = LG.stamp(
                  new Date(+row.raw * (row.raw.length === 10 ? 1000 : 1)),
                );
              else if (
                /^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(row.raw || "")
              )
                due = LG.stamp(new Date(row.raw));
              else if (
                !due &&
                /[A-Za-z]{3,}\s+\d{4}|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s/i.test(
                  row.raw || "",
                )
              ) {
                const t = Date.parse(
                  row.raw.replace(/^.*?:\s+(?=[A-Za-z])/, ""),
                );
                if (Number.isFinite(t)) due = LG.stamp(new Date(t));
              }
              if (due)
                items.push({
                  key: String(row.key),
                  title: row.title,
                  kind: "task",
                  due,
                  link: row.link,
                });
              else notes.push("Chưa đọc được hạn của " + row.title);
            }
            return { items, notes };
          }
          const parts = [],
            notes = [...scan.notes];
          for (const t of scan.tables) {
            if (src.type === "ute") {
              const anchor = LG.readDate(scan.selectedWeek);
              const monday =
                anchor && new Date(anchor + "T12:00").getDay() === 1
                  ? anchor
                  : "";
              const grid = LGImport.weeklyGrid(
                t.grid,
                src.periodMap,
                monday,
                !!src.trustSource,
              );
              if (grid) {
                parts.push(...grid.items);
                notes.push(...grid.notes);
                continue;
              }
            }
            try {
              const x = LGImport.fromTable(t.rows, {
                map: src.cardRow && src.type === "web" ? {} : src.map,
                fixed: src.type === "ute" || src.fixedWeb,
                links: t.links,
                trustSource: !!src.trustSource,
              });
              parts.push(...x.items);
              notes.push(...x.notes);
            } catch {
              /* Skip layout tables. */
            }
          }
          if (!parts.length && !notes.length)
            throw Error(
              "Chưa thấy dòng lịch có tên và ngày cụ thể. Chọn bảng dạng danh sách, ánh xạ cột hoặc nhập CSV/ICS.",
            );
          return { items: parts, notes };
        } catch (e) {
          lastError = e;
        }
      }
      throw lastError || Error("Chưa đọc được nguồn.");
    } finally {
      if (ownedTab !== undefined)
        await chrome.tabs.remove(ownedTab).catch(() => {});
    }
  }
  // Serialized into one user-selected tab for visual selector picking. Keep self-contained.
  function pickElements() {
    return new Promise((resolve) => {
      try {
        const old = document.getElementById("__lg_picker_host");
        if (old) old.remove();
        const oldStyle = document.getElementById("__lg_picker_style");
        if (oldStyle) oldStyle.remove();

        const style = document.createElement("style");
        style.id = "__lg_picker_style";
        style.textContent =
          "[data-lg-pick-hover]{outline:2px solid #4f46e5 !important;outline-offset:2px !important;cursor:crosshair !important;}" +
          "[data-lg-pick-match]{outline:2px dashed #0d9488 !important;background-color:rgba(13,148,136,0.08) !important;}";
        document.head.appendChild(style);

        const host = document.createElement("div");
        host.id = "__lg_picker_host";
        host.style.cssText =
          "position:fixed;top:14px;right:14px;z-index:2147483647;font-family:system-ui,-apple-system,sans-serif;";
        const shadow = host.attachShadow({ mode: "open" });
        shadow.innerHTML =
          '<style>' +
          '.box{background:#0f172a;color:#f8fafc;border:1px solid #334155;border-radius:12px;padding:14px 16px;width:320px;box-shadow:0 16px 40px rgba(0,0,0,0.4);font-size:13px;line-height:1.45;}' +
          '.top{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-weight:700;font-size:14px;color:#818cf8;}' +
          '.msg{margin:0 0 10px;color:#e2e8f0;}' +
          '.meta{font-size:12px;color:#94a3b8;margin-bottom:10px;word-break:break-all;}' +
          '.btns{display:flex;gap:6px;flex-wrap:wrap;}' +
          'button{border:1px solid #475569;background:#1e293b;color:#f8fafc;padding:6px 10px;border-radius:7px;cursor:pointer;font-size:12px;font-weight:600;}' +
          'button:hover{background:#334155;}' +
          'button.primary{background:#4f46e5;border-color:#4f46e5;}' +
          'button.primary:hover{background:#4338ca;}' +
          'button:disabled{opacity:0.45;cursor:default;}' +
          '</style>' +
          '<div class="box">' +
          '<div class="top"><span>Lịch Gọn · Chọn vùng</span><span id="stepTag">Bước 1/3</span></div>' +
          '<p class="msg" id="prompt"></p>' +
          '<div class="meta" id="meta"></div>' +
          '<div class="btns">' +
          '<button type="button" id="resetBtn">Chọn lại</button>' +
          '<button type="button" id="skipBtn" hidden>Bỏ qua</button>' +
          '<button type="button" id="doneBtn" class="primary" disabled>Hoàn tất</button>' +
          '<button type="button" id="cancelBtn">Hủy</button>' +
          '</div></div>';
        document.documentElement.appendChild(host);

        const promptEl = shadow.getElementById("prompt");
        const stepTag = shadow.getElementById("stepTag");
        const metaEl = shadow.getElementById("meta");
        const resetBtn = shadow.getElementById("resetBtn");
        const skipBtn = shadow.getElementById("skipBtn");
        const doneBtn = shadow.getElementById("doneBtn");
        const cancelBtn = shadow.getElementById("cancelBtn");

        const esc = (s) =>
          String(s).replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, "\\$1");
        const cleanClasses = (el) =>
          [...(el.classList || [])].filter(
            (c) =>
              c &&
              c.length <= 28 &&
              !/^(active|hover|focus|selected|open|show|ng-|css-|sc-)/.test(c) &&
              !/\d{4,}/.test(c),
          );
        const nodeSeg = (el) => {
          const tag = el.tagName.toLowerCase();
          const cls = cleanClasses(el).slice(0, 2).map((c) => "." + esc(c)).join("");
          return tag + cls;
        };
        const findCardSelector = (el) => {
          let cur = el;
          for (let depth = 0; cur && cur !== document.body && depth < 5; depth++) {
            const seg = nodeSeg(cur);
            const count = document.querySelectorAll(seg).length;
            if (count >= 2 && count <= 300) return { selector: seg, count };
            if (cur.parentElement) {
              const pSeg = nodeSeg(cur.parentElement) + " > " + seg;
              const pCount = document.querySelectorAll(pSeg).length;
              if (pCount >= 2 && pCount <= 300) return { selector: pSeg, count: pCount };
            }
            cur = cur.parentElement;
          }
          return { selector: nodeSeg(el), count: document.querySelectorAll(nodeSeg(el)).length };
        };
        const relSelector = (cardEl, targetEl) => {
          if (cardEl === targetEl) return ":scope";
          const parts = [];
          let cur = targetEl;
          while (cur && cur !== cardEl && parts.length < 4) {
            parts.unshift(nodeSeg(cur));
            cur = cur.parentElement;
          }
          const full = parts.join(" > ");
          const short = nodeSeg(targetEl);
          try {
            if (short && cardEl.querySelector(short) === targetEl) return short;
          } catch {}
          return full || short;
        };

        let step = 1,
          hovered = null,
          cardRow = "",
          cardCount = 0,
          titleSel = "",
          dueSel = "";

        const clearMarks = () => {
          document
            .querySelectorAll("[data-lg-pick-hover]")
            .forEach((n) => n.removeAttribute("data-lg-pick-hover"));
          document
            .querySelectorAll("[data-lg-pick-match]")
            .forEach((n) => n.removeAttribute("data-lg-pick-match"));
        };
        const updateUI = () => {
          if (step === 1) {
            stepTag.textContent = "Bước 1/3";
            promptEl.textContent = "Bấm vào MỘT thẻ hoặc dòng công việc trên trang.";
            metaEl.textContent = "";
            skipBtn.hidden = true;
            doneBtn.disabled = true;
          } else if (step === 2) {
            stepTag.textContent = "Bước 2/3";
            promptEl.textContent = "Bấm vào TÊN công việc bên trong một thẻ đã tô viền.";
            metaEl.textContent = "Đã nhận " + cardCount + " thẻ (" + cardRow + ")";
            skipBtn.hidden = true;
            doneBtn.disabled = true;
          } else if (step === 3) {
            stepTag.textContent = "Bước 3/3";
            promptEl.textContent = "Bấm vào NGÀY / HẠN CHÓT bên trong thẻ (hoặc Bỏ qua).";
            metaEl.textContent = "Tên: " + titleSel;
            skipBtn.hidden = false;
            doneBtn.disabled = false;
          } else {
            stepTag.textContent = "Xong";
            promptEl.textContent = "Đã chọn đủ vùng dữ liệu. Bấm Hoàn tất để lưu vào form.";
            metaEl.textContent =
              "Thẻ: " + cardRow + " · Tên: " + titleSel + (dueSel ? " · Hạn: " + dueSel : "");
            skipBtn.hidden = true;
            doneBtn.disabled = false;
          }
        };
        const cleanup = () => {
          document.removeEventListener("mouseover", onHover, true);
          document.removeEventListener("click", onClick, true);
          clearMarks();
          host.remove();
          style.remove();
        };
        const onHover = (e) => {
          if (host.contains(e.target)) return;
          if (hovered) hovered.removeAttribute("data-lg-pick-hover");
          hovered = e.target;
          if (hovered && hovered.setAttribute)
            hovered.setAttribute("data-lg-pick-hover", "1");
        };
        const onClick = (e) => {
          if (host.contains(e.target)) return;
          e.preventDefault();
          e.stopPropagation();
          const el = e.target;
          if (step === 1) {
            const res = findCardSelector(el);
            cardRow = res.selector;
            cardCount = res.count;
            clearMarks();
            document.querySelectorAll(cardRow).forEach((m) =>
              m.setAttribute("data-lg-pick-match", "1"),
            );
            step = 2;
            updateUI();
            return;
          }
          const matchedCard = el.closest(cardRow);
          if (!matchedCard) {
            metaEl.textContent = "Hãy bấm vào phần tử nằm BÊN TRONG vùng thẻ đã tô viền.";
            return;
          }
          if (step === 2) {
            titleSel = relSelector(matchedCard, el);
            step = 3;
            updateUI();
            return;
          }
          if (step === 3) {
            dueSel = relSelector(matchedCard, el);
            step = 4;
            updateUI();
          }
        };
        resetBtn.onclick = () => {
          step = 1;
          cardRow = "";
          cardCount = 0;
          titleSel = "";
          dueSel = "";
          clearMarks();
          updateUI();
        };
        skipBtn.onclick = () => {
          dueSel = "";
          step = 4;
          updateUI();
        };
        doneBtn.onclick = () => {
          cleanup();
          resolve({
            cardRow,
            card: { title: titleSel, due: dueSel },
            count: cardCount,
          });
        };
        cancelBtn.onclick = () => {
          cleanup();
          resolve({ cancelled: true });
        };
        document.addEventListener("mouseover", onHover, true);
        document.addEventListener("click", onClick, true);
        updateUI();
      } catch (err) {
        resolve({ error: err.message });
      }
    });
  }
  async function pick(url) {
    if (!available())
      throw Error("Cần cài tiện ích Chrome/Edge để chọn trực quan trên trang.");
    if (!(await chrome.permissions.contains({ origins: [pattern(url)] })))
      throw Error("Chưa cấp quyền tên miền cho địa chỉ này.");
    const [callerTab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    let tabs = await chrome.tabs.query({ url: pattern(url) });
    tabs = tabs.filter((t) => t.url && canonical(t.url) === canonical(url));
    let ownedTab;
    let targetTab = tabs[0];
    if (!targetTab) {
      targetTab = await chrome.tabs.create({ url, active: true });
      ownedTab = targetTab.id;
      for (let n = 0; n < 40; n++) {
        await pause(300);
        const info = await chrome.tabs.get(targetTab.id);
        if (info.status === "complete") break;
      }
    } else {
      await chrome.tabs.update(targetTab.id, { active: true });
      await chrome.windows.update(targetTab.windowId, { focused: true });
    }
    try {
      const response = await chrome.scripting.executeScript({
        target: { tabId: targetTab.id },
        func: pickElements,
      });
      const result = response[0]?.result;
      if (!result) throw Error("Không mở được bộ chọn trên trang này.");
      if (result.error) throw Error(result.error);
      return result;
    } finally {
      if (ownedTab !== undefined)
        await chrome.tabs.remove(ownedTab).catch(() => {});
      if (callerTab?.id) {
        await chrome.tabs.update(callerTab.id, { active: true }).catch(() => {});
        await chrome.windows.update(callerTab.windowId, { focused: true }).catch(() => {});
      }
    }
  }
  // Self-contained Zalo conversation list scanner.
  function scanZaloGroups() {
    try {
      const tidy = (v) => (v || "").replace(/\s+/g, " ").trim();
      const set = new Set();
      const items = document.querySelectorAll(
        ".conv-item, [data-lg-conversation]",
      );
      for (const el of items) {
        const nameEl = el.querySelector(
          ".conv-item-title__name, .conv-item-title .truncate, .conv-item-title, [data-lg-name]",
        );
        const name = tidy(nameEl?.textContent);
        if (name) set.add(name);
      }
      const header = document.querySelector(
        "#header .header-title, #header .header-title-name, #header .truncate, #conversationHeader .truncate, .chat-header__title, [data-lg-chat-title]",
      );
      const cur = tidy(header?.textContent);
      if (cur) set.add(cur);
      return { groups: [...set] };
    } catch (e) {
      return { error: e.message };
    }
  }
  async function listZaloGroups() {
    if (!available())
      throw Error("Cần cài và ghép tiện ích trình duyệt để đọc danh sách nhóm Zalo.");
    const zaloUrl = "https://chat.zalo.me/";
    if (!(await chrome.permissions.contains({ origins: [pattern(zaloUrl)] })))
      throw Error(
        "Chưa cấp quyền cho chat.zalo.me. Hãy thêm hoặc cấp quyền ít nhất 1 nguồn Zalo trước.",
      );
    let tabs = await chrome.tabs.query({ url: pattern(zaloUrl) });
    let ownedTab;
    if (!tabs.length) {
      const tab = await chrome.tabs.create({ url: zaloUrl, active: false });
      ownedTab = tab.id;
      for (let n = 0; n < 40; n++) {
        await pause(300);
        if ((await chrome.tabs.get(tab.id)).status === "complete") break;
      }
      await pause(2000);
      tabs = [tab];
    }
    try {
      const res = await chrome.scripting.executeScript({
        target: { tabId: tabs[0].id },
        func: scanZaloGroups,
      });
      const out = res[0]?.result;
      if (out?.error) throw Error(out.error);
      if (!out?.groups?.length)
        throw Error(
          "Chưa thấy danh sách hội thoại trên Zalo Web. Kiểm tra đã đăng nhập chat.zalo.me chưa.",
        );
      return out.groups;
    } finally {
      if (ownedTab !== undefined)
        await chrome.tabs.remove(ownedTab).catch(() => {});
    }
  }
  return { available, pattern, read, inspect, pick, listZaloGroups };
})();
