"use strict";
globalThis.LGAI = (() => {
  const getLG = () => globalThis.LG;
  function normalizeWhen(val, baseDate) {
    if (!val || typeof val !== "string") return "";
    const trimmed = val.trim();
    if (/^\d{4}-\d\d-\d\d(?:T\d\d:\d\d)?$/.test(trimmed)) return trimmed;
    const lg = getLG();
    return lg ? lg.readDate(trimmed, baseDate, true) : "";
  }
  function extractJsonPayload(raw) {
    const text = String(raw || "").trim();
    if (!text) throw Error("AI trả về nội dung rỗng.");
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenced ? fenced[1].trim() : text;
    try {
      return JSON.parse(candidate);
    } catch {
      const start = candidate.indexOf("[");
      const end = candidate.lastIndexOf("]");
      if (start >= 0 && end > start)
        return JSON.parse(candidate.slice(start, end + 1));
      const objStart = candidate.indexOf("{");
      const objEnd = candidate.lastIndexOf("}");
      if (objStart >= 0 && objEnd > objStart)
        return JSON.parse(candidate.slice(objStart, objEnd + 1));
      throw Error("Không phân tích được JSON từ phản hồi AI.");
    }
  }
  function parseAIResponse(rawText, baseDate = new Date()) {
    const lg = getLG();
    const parsed = extractJsonPayload(rawText);
    const arr = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.items)
        ? parsed.items
        : [];
    const out = [];
    for (const entry of arr) {
      if (!entry || typeof entry !== "object") continue;
      const title = String(entry.title || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 220);
      if (!title) continue;
      const kind = entry.kind === "fixed" ? "fixed" : "task";
      const action = entry.action === "cancel" ? "cancel" : "";
      const start = normalizeWhen(entry.start, baseDate);
      const due = normalizeWhen(entry.due, baseDate);
      const rawMin = Number(entry.minutes);
      const minutes =
        Number.isFinite(rawMin) && rawMin >= 1 && rawMin <= 10080
          ? Math.round(rawMin)
          : 45;
      const location = String(entry.location || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 120);
      const conf = Number(entry.confidence);
      const confidence =
        Number.isFinite(conf) && conf >= 0 && conf <= 1 ? conf : 0.7;
      const needsReview =
        confidence < 0.85 ||
        action === "cancel" ||
        (kind === "fixed" && !start.includes("T")) ||
        (kind === "task" && !due && !start);
      const key =
        "ai:" +
        (lg ? lg.fold(title) : title.toLowerCase()) +
        ":" +
        kind +
        (kind === "fixed" && start ? ":" + start.slice(0, 10) : "");
      const reasonText = String(entry.reason || "Trích xuất bằng AI").trim();
      out.push({
        key,
        title,
        kind,
        start: kind === "fixed" && start.includes("T") ? start : "",
        due: kind === "task" ? due || start : due,
        minutes,
        location,
        action,
        review: needsReview,
        reason:
          reasonText.slice(0, 280) +
          " (AI · " +
          Math.round(confidence * 100) +
          "%)",
        at:
          typeof entry.at === "string" && entry.at
            ? entry.at
            : new Date(baseDate).toISOString(),
        link: "",
      });
    }
    return out;
  }
  async function callProvider(prompt, { imageBase64, mimeType } = {}, config, apiKey) {
    const provider = config?.aiProvider || "off";
    if (provider === "off")
      throw Error("Chế độ AI đang tắt. Bật trong Cài đặt.");
    if (provider === "gemini") {
      if (!apiKey?.trim())
        throw Error("Thiếu Gemini API Key. Nhập key trong Cài đặt.");
      const model = encodeURIComponent(config.aiModel || "gemini-2.5-flash");
      const endpoint =
        "https://generativelanguage.googleapis.com/v1beta/models/" +
        model +
        ":generateContent?key=" +
        encodeURIComponent(apiKey.trim());
      const parts = [{ text: prompt }];
      if (imageBase64 && mimeType)
        parts.push({ inline_data: { mime_type: mimeType, data: imageBase64 } });
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
        signal: AbortSignal.timeout(35000),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw Error(
          err?.error?.message || "Gemini API lỗi HTTP " + res.status,
        );
      }
      const data = await res.json();
      return (
        data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || "")
          .join("\n") || ""
      );
    }
    if (provider === "ollama") {
      const base = (config.ollamaUrl || "http://127.0.0.1:11434").replace(
        /\/$/,
        "",
      );
      const model = config.aiModel || "qwen2.5:7b";
      const message = { role: "user", content: prompt };
      if (imageBase64) message.images = [imageBase64];
      let res;
      try {
        res = await fetch(base + "/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            messages: [message],
            stream: false,
            format: "json",
          }),
          signal: AbortSignal.timeout(60000),
        });
      } catch (e) {
        throw Error(
          "Không kết nối được Ollama tại " +
            base +
            ". Kiểm tra Ollama đã bật và đặt OLLAMA_ORIGINS=* nếu bị chặn CORS.",
        );
      }
      if (!res.ok) throw Error("Ollama lỗi HTTP " + res.status);
      const data = await res.json();
      return data?.message?.content || "";
    }
    throw Error("Nhà cung cấp AI không hợp lệ.");
  }
  function buildSchemaInstruction(now = new Date()) {
    const lg = getLG();
    const todayIso = lg ? lg.stamp(now) : now.toISOString().slice(0, 16);
    return (
      "Hôm nay là " +
      todayIso +
      ". Trích xuất các công việc, deadline, lịch học, lịch họp hoặc thông báo dời/hủy lịch bằng tiếng Việt.\n" +
      "Trả về DUY NHẤT một mảng JSON (không thêm giải thích ngoài JSON). Mỗi phần tử gồm:\n" +
      '- "title": tên công việc/buổi học/cuộc họp ngắn gọn, rõ nghĩa\n' +
      '- "kind": "fixed" (họp, học, thi, ca làm có giờ cố định) hoặc "task" (bài tập, báo cáo, việc cần làm có hạn chót)\n' +
      '- "start": "YYYY-MM-DDTHH:MM" nếu là lịch fixed (để "" nếu không rõ)\n' +
      '- "due": "YYYY-MM-DDTHH:MM" hoặc "YYYY-MM-DD" nếu là task có hạn (để "" nếu không rõ)\n' +
      '- "minutes": số phút ước lượng (mặc định 45 nếu là task, hoặc đúng thời lượng nếu có)\n' +
      '- "location": địa điểm/phòng/link nếu có, ngược lại ""\n' +
      '- "action": "cancel" nếu thông báo hủy lịch/nghỉ học, ngược lại ""\n' +
      '- "confidence": số từ 0.0 đến 1.0 (dưới 0.85 nếu thông tin còn mơ hồ hoặc câu hỏi/đề xuất)\n' +
      '- "reason": tóm tắt ngắn lý do/trích đoạn gốc\n' +
      "Nếu không có thông tin lịch trình nào, trả về []."
    );
  }
  function rowKey(r) {
    return String(r?.key || (r?.at || "") + "|" + (r?.text || ""));
  }
  function selectNewRows(rows, seenKeys = []) {
    const ordered = [...(rows || [])]
      .filter((r) => r && r.text)
      .sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")))
      .slice(-120);
    const seen = new Set(seenKeys || []);
    const firstNewIdx = ordered.findIndex((r) => !seen.has(rowKey(r)));
    if (firstNewIdx < 0) return { fresh: [], context: [], processedKeys: [] };
    const context = ordered.slice(Math.max(0, firstNewIdx - 3), firstNewIdx);
    const fresh = ordered
      .slice(firstNewIdx)
      .filter((r) => !seen.has(rowKey(r)))
      .slice(-80);
    return {
      fresh,
      context,
      processedKeys: fresh.map(rowKey),
    };
  }
  async function extractFromChat(rows, config, apiKey, seenKeys = []) {
    const { fresh, context, processedKeys } = selectNewRows(rows, seenKeys);
    if (!fresh.length) return { items: [], processedKeys: [] };
    const fmt = (r) =>
      "[" +
      String(r.at || "").slice(0, 16).replace("T", " ") +
      (r.sender ? " - " + r.sender : "") +
      "] " +
      r.text;
    const contextBlock = context.length
      ? "\n\n[Ngữ cảnh trước đó - chỉ dùng để hiểu hội thoại, KHÔNG trích xuất lại nếu không đổi]:\n" +
        context.map(fmt).join("\n")
      : "";
    const freshBlock =
      "\n\n[Tin nhắn mới cần trích xuất]:\n" + fresh.map(fmt).join("\n");
    const prompt =
      buildSchemaInstruction(new Date()) +
      "\nGộp các tin nhắn hỏi-đáp liên tiếp về cùng một việc thành 1 mục hoàn chỉnh. Phân biệt người chốt lịch (giảng viên/nhóm trưởng/sếp) với người hỏi dò." +
      contextBlock +
      freshBlock;
    const raw = await callProvider(prompt, {}, config, apiKey);
    return {
      items: parseAIResponse(raw, new Date()),
      processedKeys,
    };
  }
  async function extractFromInput({ text, imageBase64, mimeType }, config, apiKey) {
    if (!text?.trim() && !imageBase64)
      throw Error("Hãy dán văn bản hoặc chọn ảnh lịch để quét.");
    const prompt =
      buildSchemaInstruction(new Date()) +
      (text?.trim() ? "\n\nNội dung người dùng cung cấp:\n" + text.trim() : "\n\nĐọc toàn bộ lịch/deadline trong hình ảnh đính kèm.");
    const raw = await callProvider(
      prompt,
      { imageBase64, mimeType },
      config,
      apiKey,
    );
    return parseAIResponse(raw, new Date());
  }
  async function testConnection(config, apiKey) {
    if (config?.aiProvider === "ollama") {
      const base = (config.ollamaUrl || "http://127.0.0.1:11434").replace(
        /\/$/,
        "",
      );
      let res;
      try {
        res = await fetch(base + "/api/tags", {
          signal: AbortSignal.timeout(8000),
        });
      } catch {
        throw Error(
          "Không kết nối được Ollama tại " +
            base +
            ". Hãy chạy Ollama và đặt biến môi trường OLLAMA_ORIGINS=*.",
        );
      }
      if (!res.ok) throw Error("Ollama trả HTTP " + res.status);
      return "Kết nối Ollama thành công (" + base + ").";
    }
    const text = await callProvider(
      'Trả lời đúng chuỗi JSON: {"ok":true}',
      {},
      config,
      apiKey,
    );
    if (!text) throw Error("Không nhận được phản hồi từ Gemini.");
    return "Kết nối Gemini thành công (" + (config.aiModel || "gemini-2.5-flash") + ").";
  }
  return {
    selectNewRows,
    parseAIResponse,
    extractFromChat,
    extractFromInput,
    testConnection,
  };
})();
