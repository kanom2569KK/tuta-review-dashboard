/**
 * TUTAตอบรีวิว — Google Apps Script (100% Google Native, ฟรี 0 บาท)
 * ---------------------------------------------------------------
 * หน้าที่:
 * 1. อ่านอีเมลแจ้งเตือนรีวิวใหม่จาก Google Business Profile ใน Gmail อัตโนมัติ
 * 2. ดึงชื่อลูกค้า, คะแนนดาว, ข้อความรีวิว และลิงก์ตอบกลับ ลงแท็บ "Reviews" ใน Google Sheets
 * 3. ให้ Smart Agent (หรือ Gemini AI ถ้าใส่ GEMINI_API_KEY) ร่างคำตอบผ่านกฎความปลอดภัยธุรกิจรอไว้
 *    ** ห้ามส่งคำตอบอัตโนมัติ 100% — รอเจ้าของกด "ตกลง" ในแดชบอร์ด TUTAตอบรีวิว เสมอ **
 * 4. เปิด Web App Endpoint (doGet / doPost) ให้แดชบอร์ด TUTAตอบรีวิว ดึงและบันทึกคำตอบได้ทั้งบน PC และ E-Ink Reader
 */

const SHEET_NAME = "Reviews";
const BUSINESS_NAME = "ตลาดอุดมสุขกบินทร์บุรี";
const POLITE_WORD = "ครับ";
const PROCESSED_LABEL = "TUTA_Review_Synced";

/**
 * 1) ดึงรีวิวใหม่จาก Gmail → ลง Google Sheets → ร่างคำตอบรอตรวจ
 * ตั้งให้รันอัตโนมัติได้ด้วยฟังก์ชัน setupHourlyTrigger()
 */
function fetchNewReviewsFromGmail() {
  const sheet = getReviewsSheet_();
  const existingIds = getExistingReviewIds_(sheet);

  // ค้นหาอีเมลแจ้งเตือนรีวิวจาก Google Business Profile
  const query = '(from:google.com (subject:"review" OR subject:"รีวิว")) -label:' + PROCESSED_LABEL;
  const threads = GmailApp.search(query, 0, 25);
  const label = getOrCreateLabel_(PROCESSED_LABEL);

  let addedCount = 0;

  for (const thread of threads) {
    const messages = thread.getMessages();
    for (const msg of messages) {
      const msgId = "gmail-" + msg.getId();
      if (existingIds.has(msgId)) continue;

      const subject = msg.getSubject() || "";
      const plain = msg.getPlainBody() || "";
      const html = msg.getBody() || "";

      // กรองเฉพาะอีเมลแจ้งเตือนรีวิวลูกค้าจริง (ข้ามอีเมลการตลาดของ Google)
      const isMarketing = /รีวิวเพิ่มเติม ความน่าเชื่อถือมากขึ้น|ขอรีวิวเพิ่มจากลูกค้า/.test(plain);
      const hasReviewLink = /business\.google\.com\/n\/\d+\/reviews/i.test(html + " " + plain);
      if (isMarketing || !hasReviewLink) {
        continue;
      }

      const parsed = parseReviewEmail_(subject, plain, html);
      const draft = generateSafeDraft_(parsed.author, parsed.rating, parsed.text);
      const nowStr = Utilities.formatDate(msg.getDate(), "Asia/Bangkok", "yyyy-MM-dd HH:mm");

      sheet.appendRow([
        msgId,
        nowStr,
        parsed.author,
        parsed.rating,
        parsed.text,
        draft,
        "",
        "pending_approval",
        parsed.replyUrl,
        "Gmail",
        Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm"),
      ]);

      existingIds.add(msgId);
      addedCount++;
    }
    thread.addLabel(label);
  }

  Logger.log("fetchNewReviewsFromGmail completed. Added: " + addedCount);
  return { added: addedCount };
}

/**
 * 2) ตั้งเวลาอัตโนมัติ (Time-driven Trigger) — รันวันละ 1 ครั้ง เวลา 09:00 น. (ฟรี 100%)
 * กดปุ่ม Run ฟังก์ชันนี้เพียงครั้งเดียวในหน้า Apps Script Editor
 */
function setupDaily9amTrigger() {
  const existing = ScriptApp.getProjectTriggers();
  for (const t of existing) {
    if (t.getHandlerFunction() === "fetchNewReviewsFromGmail") {
      ScriptApp.deleteTrigger(t);
    }
  }
  ScriptApp.newTrigger("fetchNewReviewsFromGmail")
    .timeBased()
    .everyDays(1)
    .atHour(9)
    .nearMinute(0)
    .inTimezone("Asia/Bangkok")
    .create();
  Logger.log("ตั้งเวลาดึงรีวิวจาก Gmail ทุกวัน เวลา 09:00 น. (Asia/Bangkok) เรียบร้อยแล้ว!");
}

/**
 * 3) Web App GET — ส่งรายการรีวิวทั้งหมดจาก Google Sheets ให้แดชบอร์ด TUTAตอบรีวิว
 */
function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || "list";
  if (action === "sync") {
    const syncResult = fetchNewReviewsFromGmail();
    const list = readAllReviews_();
    return jsonResponse_({ ok: true, added: syncResult.added, reviews: list });
  }
  return jsonResponse_({ ok: true, reviews: readAllReviews_() });
}

/**
 * 4) Web App POST — รับคำตอบที่เจ้าของกด "ตกลง" จากแดชบอร์ด TUTAตอบรีวิว มาบันทึกลง Google Sheets
 */
function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const sheet = getReviewsSheet_();
    const nowStr = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm");

    if (body.action === "save_reply") {
      const id = String(body.id || "");
      const data = sheet.getDataRange().getValues();
      for (let i = 1; i < data.length; i++) {
        if (String(data[i][0]) === id) {
          sheet.getRange(i + 1, 6).setValue(body.agentDraft || data[i][5]); // ร่างคำตอบ Agent
          sheet.getRange(i + 1, 7).setValue(body.finalReply || "");          // คำตอบที่อนุมัติ
          sheet.getRange(i + 1, 8).setValue(body.status || "replied");       // สถานะ
          sheet.getRange(i + 1, 11).setValue(nowStr);                        // อัปเดตล่าสุด
          return jsonResponse_({ ok: true, updated: id });
        }
      }
      // ถ้ายังไม่มีแถว ให้เพิ่มใหม่
      sheet.appendRow([
        id || "dash-" + Date.now(),
        body.timeLabel || nowStr,
        body.author || "ลูกค้า Google",
        Number(body.rating) || 5,
        body.text || "",
        body.agentDraft || "",
        body.finalReply || "",
        body.status || "replied",
        body.replyUrl || "",
        "Dashboard",
        nowStr,
      ]);
      return jsonResponse_({ ok: true, created: id });
    }

    if (body.action === "add_review") {
      const r = body.review || {};
      const newId = r.id || "dash-" + Date.now();
      const draft = r.agentDraft || generateSafeDraft_(r.author || "ลูกค้า", Number(r.rating) || 5, r.text || "");
      sheet.appendRow([
        newId,
        r.timeLabel || nowStr,
        r.author || "ลูกค้า Google",
        Number(r.rating) || 5,
        r.text || "",
        draft,
        "",
        "pending_approval",
        r.replyUrl || "",
        "Dashboard",
        nowStr,
      ]);
      return jsonResponse_({ ok: true, id: newId, agentDraft: draft });
    }

    return jsonResponse_({ ok: false, error: "Unknown action" });
  } catch (err) {
    return jsonResponse_({ ok: false, error: String(err) });
  }
}

/* ==================== Helpers ==================== */

function getReviewsSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow([
      "ReviewID",
      "เวลา",
      "ชื่อลูกค้า",
      "คะแนนดาว",
      "ข้อความรีวิว",
      "ร่างคำตอบ Agent",
      "คำตอบที่อนุมัติ",
      "สถานะ",
      "ลิงก์รีวิว",
      "แหล่งที่มา",
      "อัปเดตล่าสุด",
    ]);
  }
  return sheet;
}

function getExistingReviewIds_(sheet) {
  const vals = sheet.getDataRange().getValues();
  const set = new Set();
  for (let i = 1; i < vals.length; i++) {
    if (vals[i][0]) set.add(String(vals[i][0]));
  }
  return set;
}

function readAllReviews_() {
  const sheet = getReviewsSheet_();
  const vals = sheet.getDataRange().getValues();
  const rows = [];
  for (let i = 1; i < vals.length; i++) {
    const r = vals[i];
    if (!r[0]) continue;
    rows.push({
      id: String(r[0]),
      timeLabel: String(r[1] || ""),
      author: String(r[2] || "ลูกค้า Google"),
      rating: Number(r[3]) || 5,
      photos: 0,
      text: String(r[4] || ""),
      agentDraft: String(r[5] || ""),
      finalReply: String(r[6] || ""),
      status: String(r[7] || "unanswered"),
      replyUrl: String(r[8] || ""),
      source: String(r[9] || "Sheets"),
      repliedAt: String(r[10] || ""),
      replyMode: r[6] ? "agent" : null,
    });
  }
  return rows.reverse(); // ใหม่สุดขึ้นก่อน
}

function parseReviewEmail_(subject, plain, html) {
  // ชื่อลูกค้าจากหัวข้ออีเมล เช่น "BlueHunterX left a review for..." หรือ "คุณสมชาย เขียนรีวิว..."
  let author = "ลูกค้า Google";
  const enMatch = subject.match(/^(.+?)\s+left a review/i);
  const thMatch = subject.match(/^(.+?)\s*(?:เขียนรีวิว|ได้แสดงความคิดเห็น)/i);
  if (enMatch) author = enMatch[1].trim();
  else if (thMatch) author = thMatch[1].trim();

  // คะแนนดาว (นับ ★ หรือหาตัวเลข x/5 หรือ x out of 5)
  let rating = 5;
  const starCount = (plain.match(/★/g) || []).length;
  const outOfMatch = plain.match(/([1-5])\s*(?:out of 5|\/\s*5|ดาว)/i);
  if (starCount >= 1 && starCount <= 5) rating = starCount;
  else if (outOfMatch) rating = Number(outOfMatch[1]);

  // ข้อความรีวิว (ตัดลิงก์ <https://...> และ URL ทั้งหมดออก)
  const stripped = plain
    .replace(/<https?:\/\/[^>]+>/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/อ่านรีวิว/g, " ")
    .replace(/ดูรีวิวทั้งหมด/g, " ");
  let text = "";
  const lines = stripped
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/unsubscribe|view review|ตอบกลับ|reply|google llc/i.test(l));
  if (lines.length > 0) {
    text = lines.slice(0, 4).join(" ").replace(/\s{2,}/g, " ").trim().slice(0, 400);
  }

  // ลิงก์กดเปิดไปตอบรีวิวบน Google โดยตรง
  let replyUrl = "";
  const linkMatch = (html || plain).match(/https:\/\/business\.google\.com\/[^\s"'<>]+|https:\/\/www\.google\.com\/maps\/reviews\/[^\s"'<>]+/i);
  if (linkMatch) replyUrl = linkMatch[0].replace(/&amp;/g, "&");

  return { author, rating, text, replyUrl };
}

function generateSafeDraft_(author, rating, text) {
  const apiKey = PropertiesService.getScriptProperties().getProperty("GEMINI_API_KEY");
  if (apiKey) {
    try {
      const prompt = `คุณคือผู้ช่วยตอบรีวิวของ "${BUSINESS_NAME}"
กฎความปลอดภัย: ห้ามโต้เถียง ห้ามกล่าวโทษลูกค้า ห้ามสัญญาคืนเงินโดยพลการ ลงท้ายด้วย "${POLITE_WORD}" ตอบเฉพาะข้อความพร้อมส่งเท่านั้น
ลูกค้า: ${author}
คะแนน: ${rating} ดาว
ข้อความรีวิว: ${text || "(ไม่มีข้อความ ให้เฉพาะดาว)"}`;

      const res = UrlFetchApp.fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" + encodeURIComponent(apiKey),
        {
          method: "post",
          contentType: "application/json",
          payload: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
          muteHttpExceptions: true,
        }
      );
      if (res.getResponseCode() === 200) {
        const json = JSON.parse(res.getContentText());
        const aiText = json.candidates && json.candidates[0] && json.candidates[0].content.parts[0].text;
        if (aiText && aiText.trim()) return aiText.trim();
      }
    } catch (err) {
      Logger.log("Gemini fallback: " + err);
    }
  }

  // Fallback Smart Agent ในตัว (ฟรี 100% ไม่ต้องใช้ API Key)
  const name = author ? "คุณ " + author : "คุณลูกค้า";
  if (rating <= 2) {
    return `ทาง${BUSINESS_NAME}ต้องขออภัยเป็นอย่างสูงหาก${name}ไม่ได้รับความสะดวกในการมาใช้บริการครั้งนี้${POLITE_WORD} ทางทีมงานขอน้อมรับคำแนะนำไปแก้ไขปรับปรุงให้ดียิ่งขึ้น ขอบคุณที่แจ้งให้เราทราบนะ${POLITE_WORD}`;
  }
  if (rating === 3) {
    return `ขอบคุณ${name}ที่แวะมา${BUSINESS_NAME}และสละเวลารีวิวนะ${POLITE_WORD} หากมีส่วนไหนอยากให้ปรับปรุงเพิ่มเติม สามารถแจ้งได้เลยนะ${POLITE_WORD} ทางเรายินดีรับฟังครับ`;
  }
  return `ขอบคุณ${name} มากๆ นะ${POLITE_WORD}สำหรับคะแนน ${rating} ดาว ดีใจที่แวะมาเดินเที่ยว${BUSINESS_NAME} โอกาสหน้าแวะมาช้อป มาชิมของอร่อยกันอีกนะ${POLITE_WORD}`;
}

function getOrCreateLabel_(name) {
  let label = GmailApp.getUserLabelByName(name);
  if (!label) label = GmailApp.createLabel(name);
  return label;
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
