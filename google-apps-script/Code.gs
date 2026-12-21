/**
 * TUTAตอบรีวิว — Google Apps Script (100% Google Native + LINE Flex Message, ฟรี 0 บาท)
 * -----------------------------------------------------------------------------------
 * หน้าที่:
 * 1. อ่านอีเมลแจ้งเตือนรีวิวใหม่จาก Google Business Profile ใน Gmail อัตโนมัติ (ทุกวัน 09:00 น.)
 * 2. ดึงคะแนนดาว และลิงก์ตอบกลับ ลงแท็บ "Reviews" ใน Google Sheets (กรองอีเมลการตลาดและตัด URL ออก)
 * 3. ให้ Smart Agent (หรือ Gemini AI ถ้าใส่ GEMINI_API_KEY) ร่างคำตอบด้วย "คุณ ลูกค้า" รอตรวจ
 *    ** ห้ามส่งคำตอบอัตโนมัติ 100% — รอเจ้าของกด "ตกลง" ในแดชบอร์ด TUTAตอบรีวิว เสมอ **
 * 4. ส่งการ์ด LINE Flex Message (ใช้ภาพปกแผนที่ 3D Isometric) เข้ากลุ่ม "บ้านคุณอุดมแนวสุข (4)" ทุกวัน 09:00 น.
 * 5. เปิด Web App Endpoint (doGet / doPost) ให้แดชบอร์ด และรับ LINE Webhook เพื่อเก็บ LINE_GROUP_ID อัตโนมัติ
 */

const SHEET_NAME = "Reviews";
const BUSINESS_NAME = "ตลาดอุดมสุขกบินทร์บุรี";
const POLITE_WORD = "ครับ";
const PROCESSED_LABEL = "TUTA_Review_Synced";
const DASHBOARD_URL = "https://kanom2569kk.github.io/tuta-review-dashboard/";
const SHEET_URL = "https://docs.google.com/spreadsheets/d/1kTW_fIQFCNnSFl_ROw86x2M7vVjWU0JF7ih0QABeP1s/edit";
const HERO_MAP_URL = "https://kanom2569kk.github.io/tuta-review-dashboard/udomsuk-market-3d-map-v2.jpg";

/**
 * 1) ดึงรีวิวใหม่จาก Gmail → ลง Google Sheets → ร่างคำตอบรอตรวจ → ส่งสรุปเข้ากลุ่ม LINE
 */
function fetchNewReviewsFromGmail() {
  const sheet = getReviewsSheet_();
  const existingIds = getExistingReviewIds_(sheet);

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
      const isMarketing = isMarketingEmail_(plain + " " + subject);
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
        parsed.isDigest ? "Gmail (สรุปรวม)" : "Gmail",
        Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm"),
      ]);

      existingIds.add(msgId);
      addedCount++;
    }
    thread.addLabel(label);
  }

  // ดึงคอมเมนต์ใหม่จากเพจ Facebook ผ่าน Meta Graph API (ถ้าตั้งค่า FB_PAGE_ID และ FB_PAGE_ACCESS_TOKEN ไว้)
  let fbAdded = 0;
  try {
    const fbRes = fetchNewFacebookComments();
    fbAdded = fbRes.added || 0;
  } catch (err) {
    Logger.log("Facebook sync skipped/error: " + err);
  }

  // ตรวจวันครบกำหนดต่ออายุ Facebook Token (1 ปี) — แจ้งเตือนทางอีเมลพร้อมปุ่มยืนยันคลิกเดียว
  try {
    checkFbTokenRenewalReminder_();
  } catch (err) {
    Logger.log("FB renewal check error: " + err);
  }

  // ส่งสรุป LINE Flex Message ประจำวัน (ถ้าตั้งค่า LINE_CHANNEL_ACCESS_TOKEN และ LINE_GROUP_ID ไว้แล้ว)
  try {
    sendDailyLineSummary(addedCount + fbAdded);
  } catch (err) {
    Logger.log("LINE send skipped/error: " + err);
  }

  Logger.log("Daily sync completed. Gmail: " + addedCount + ", Facebook: " + fbAdded);
  return { added: addedCount + fbAdded, gmailAdded: addedCount, fbAdded: fbAdded };
}

/**
 * 1.2) ล้างข้อมูล Sample, อีเมลการตลาด และ URL ดิบที่ค้างอยู่ใน Google Sheet
 * สามารถกด Run จากหน้า Apps Script โดยตรง หรือเรียกจากปุ่มในแดชบอร์ดโหมด TuTa Admin
 */
function cleanupInvalidRows() {
  const sheet = getReviewsSheet_();
  const vals = sheet.getDataRange().getValues();
  let removedSample = 0;
  let removedMarketing = 0;
  let cleanedTextCount = 0;

  // ลบจากล่างขึ้นบนเพื่อไม่ให้เลขแถวเลื่อน
  for (let i = vals.length - 1; i >= 1; i--) {
    const row = vals[i];
    const id = String(row[0] || "").trim();
    const text = String(row[4] || "");
    const source = String(row[9] || "").trim();

    if (!id) continue;

    if (source === "Sample" || /^rev-\d+$/i.test(id)) {
      sheet.deleteRow(i + 1);
      removedSample++;
      continue;
    }

    if (isMarketingEmail_(text)) {
      sheet.deleteRow(i + 1);
      removedMarketing++;
      continue;
    }

    const cleaned = cleanReviewText_(text);
    if (cleaned !== text) {
      sheet.getRange(i + 1, 5).setValue(cleaned);
      cleanedTextCount++;
    }
  }

  const summary = {
    ok: true,
    removedSample: removedSample,
    removedMarketing: removedMarketing,
    cleanedTextCount: cleanedTextCount,
  };
  Logger.log("cleanupInvalidRows result: " + JSON.stringify(summary));
  return summary;
}

/**
 * 1.5) ดึงคอมเมนต์จริงใต้โพสต์ล่าสุดของเพจ Facebook ผ่าน Meta Graph API (รองรับหลายเพจ / หลายธุรกิจ ฟรี 100%)
 * - เพจหลัก (ตลาดสด): FB_PAGE_ID + FB_PAGE_ACCESS_TOKEN ใน Script Properties
 * - เพจเสริม (เช่น อพาร์ทเม้นท์ย่ากง): FB_EXTRA_PAGES_JSON = [{"id":"...","name":"ย่ากง","businessType":"apartment","token":"..."}]
 */
function fetchNewFacebookComments() {
  const props = PropertiesService.getScriptProperties();
  const pages = [];

  const mainPageId = props.getProperty("FB_PAGE_ID");
  const mainToken = props.getProperty("FB_PAGE_ACCESS_TOKEN");
  if (mainPageId && mainToken) {
    pages.push({
      id: String(mainPageId).trim(),
      name: BUSINESS_NAME,
      shortName: "",
      businessType: "market",
      token: String(mainToken).trim(),
    });
  }

  const extraRaw = props.getProperty("FB_EXTRA_PAGES_JSON");
  if (extraRaw) {
    try {
      const extraList = JSON.parse(extraRaw);
      if (Array.isArray(extraList)) {
        for (const p of extraList) {
          if (p && p.id && p.token) {
            pages.push({
              id: String(p.id).trim(),
              name: String(p.name || "เพจเสริม").trim(),
              shortName: String(p.shortName || p.name || "").trim(),
              businessType: String(p.businessType || "general").trim(),
              token: String(p.token).trim(),
            });
          }
        }
      }
    } catch (err) {
      Logger.log("Invalid FB_EXTRA_PAGES_JSON: " + err);
    }
  }

  if (pages.length === 0) {
    Logger.log("ยังไม่ได้ตั้งค่า FB_PAGE_ID / FB_PAGE_ACCESS_TOKEN หรือ FB_EXTRA_PAGES_JSON ใน Script Properties");
    return { ok: false, added: 0, reason: "missing_fb_config" };
  }

  const sheet = getReviewsSheet_();
  const existingIds = getExistingReviewIds_(sheet);
  let totalAdded = 0;
  const pageResults = [];

  for (const page of pages) {
    const r = fetchCommentsForSinglePage_(page, sheet, existingIds);
    totalAdded += r.added || 0;
    pageResults.push({ page: page.name, ...r });
  }

  Logger.log("fetchNewFacebookComments total added: " + totalAdded + " | " + JSON.stringify(pageResults));
  return { ok: true, added: totalAdded, pages: pageResults };
}

function fetchCommentsForSinglePage_(page, sheet, existingIds) {
  const fields = encodeURIComponent(
    "id,message,permalink_url,comments.limit(20){id,from,message,created_time,permalink_url}"
  );
  const url =
    `https://graph.facebook.com/v21.0/${encodeURIComponent(page.id)}/posts?fields=${fields}&limit=10&access_token=${encodeURIComponent(page.token)}`;

  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  const data = JSON.parse(res.getContentText() || "{}");
  if (res.getResponseCode() !== 200 || !Array.isArray(data.data)) {
    Logger.log(`Facebook API error [${page.name}] (${res.getResponseCode()}): ` + res.getContentText());
    return { ok: false, added: 0, error: data.error ? data.error.message : "fb_api_error" };
  }

  let added = 0;
  for (const post of data.data) {
    const comments = (post.comments && post.comments.data) || [];
    for (const c of comments) {
      const cid = "fb-" + c.id;
      if (existingIds.has(cid)) continue;

      const text = String(c.message || "").trim();
      if (!text) continue;

      // ข้ามคอมเมนต์ที่เพจตัวเองเป็นคนตอบ
      if (c.from && String(c.from.id) === String(page.id)) continue;

      const isApartment = page.businessType === "apartment";
      const isLead = isApartment
        ? /ห้องว่าง|ว่างไหม|ว่างมั้ย|เช่า|รายเดือน|รายวัน|ค่าเช่า|มัดจำ|ประกัน|ค่าน้ำ|ค่าไฟ|เลี้ยงสัตว์|จอดรถ|สนใจห้อง|ดูห้อง|ราคา|ติดต่อ|เบอร์/.test(text)
        : /เช่า|แผง|ล็อค|ล็อก|ว่าง|ค่าเช่า|สนใจเปิดร้าน|ติดต่อเช่า/.test(text);

      const author = (c.from && c.from.name) || "ลูกค้า Facebook";
      const timeStr = c.created_time
        ? Utilities.formatDate(new Date(c.created_time), "Asia/Bangkok", "yyyy-MM-dd HH:mm")
        : Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm");
      const draft = generateSafeFacebookDraft_(text, isLead, page);

      let sourceLabel = "Facebook";
      if (isApartment) {
        const tag = page.shortName || page.name;
        sourceLabel = isLead ? `Facebook ${tag} (สนใจเช่าห้อง!)` : `Facebook ${tag}`;
      } else if (page.shortName) {
        sourceLabel = isLead ? `Facebook ${page.shortName} (สนใจเช่าแผง!)` : `Facebook ${page.shortName}`;
      } else {
        sourceLabel = isLead ? "Facebook (สนใจเช่าแผง!)" : "Facebook";
      }

      const link = c.permalink_url || post.permalink_url || "";

      sheet.appendRow([
        cid,
        timeStr,
        author,
        5, // คะแนนเริ่มต้นสำหรับการแสดงผล (คอมเมนต์ FB ไม่มีดาว)
        text,
        draft,
        "",
        "pending_approval",
        link,
        sourceLabel,
        Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm"),
      ]);

      existingIds.add(cid);
      added++;
    }
  }

  return { ok: true, added: added };
}

function generateSafeFacebookDraft_(text, isLead, page) {
  const bizName = (page && page.name) || BUSINESS_NAME;
  const bizType = (page && page.businessType) || "market";

  if (bizType === "apartment") {
    if (isLead) {
      return `ขอบคุณที่สนใจห้องพักที่${bizName}นะ${POLITE_WORD} ทางทีมงานยินดีแจ้งรายละเอียดห้องว่าง อัตราค่าเช่า และนัดเข้าชมห้องพัก สามารถทักแชทเพจ (Inbox) หรือโทรสอบถามได้เลยนะ${POLITE_WORD}`;
    }
    return `ขอบคุณคุณ ลูกค้า ที่แวะมาทักทายและติดตามเพจ${bizName}นะ${POLITE_WORD} หากต้องการสอบถามข้อมูลห้องพักเพิ่มเติม สามารถทักแชทเพจได้ตลอดเลยนะ${POLITE_WORD}`;
  }

  if (isLead) {
    return `ขอบคุณที่สนใจพื้นที่เช่าใน${bizName}นะ${POLITE_WORD} ทางทีมงานยินดีให้รายละเอียดล็อคว่างและเงื่อนไขการเช่า สามารถทักแชทเพจ (Inbox) หรือโทรสอบถามฝ่ายจัดการตลาดได้เลยนะ${POLITE_WORD}`;
  }
  return `ขอบคุณคุณ ลูกค้า ที่แวะมาทักทายและติดตามเพจ${bizName}นะ${POLITE_WORD} หากต้องการสอบถามข้อมูลเพิ่มเติม สามารถทักแชทเพจได้ตลอดเลยนะ${POLITE_WORD}`;
}

/**
 * 2) ตั้งเวลาอัตโนมัติ (Time-driven Trigger) — รันวันละ 1 ครั้ง เวลา 09:00 น. (ฟรี 100%)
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
  Logger.log("ตั้งเวลาดึงรีวิวและส่งสรุป LINE ทุกวัน เวลา 09:00 น. (Asia/Bangkok) เรียบร้อยแล้ว!");
}

/**
 * 3) กด Run ฟังก์ชันนี้เพื่อทดสอบส่งการ์ด LINE Flex Message เข้ากลุ่มทันที
 */
function testSendLineSummary() {
  return sendDailyLineSummary(0);
}

/**
 * 4) ส่งการ์ด LINE Flex Message (แผนที่ 3D Isometric + KPI + ปุ่มกด 2 ปุ่ม)
 */
function sendDailyLineSummary(newCount) {
  const props = PropertiesService.getScriptProperties();
  const token = props.getProperty("LINE_CHANNEL_ACCESS_TOKEN");
  const targetId = props.getProperty("LINE_GROUP_ID");

  if (!token || !targetId) {
    Logger.log("ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN หรือ LINE_GROUP_ID ใน Script Properties");
    return { ok: false, reason: "missing_line_config" };
  }

  const all = readAllReviews_();
  const total = all.length;
  const pending = all.filter((r) => r.status === "pending_approval" || r.status === "unanswered").length;
  const avg = total
    ? (all.reduce((s, r) => s + (Number(r.rating) || 0), 0) / total).toFixed(1)
    : "0.0";
  const lowStar = all.filter((r) => r.rating <= 2 && r.status !== "replied").length;

  const sample = all.find((r) => r.status !== "replied" && r.agentDraft) || all[0];
  const draftPreview =
    (sample && sample.agentDraft) ||
    `ขอบคุณคุณ ลูกค้า มากๆ นะ${POLITE_WORD}สำหรับคะแนน 5 ดาว ดีใจที่แวะมาเดินเที่ยว${BUSINESS_NAME}`;

  const dateThai = Utilities.formatDate(new Date(), "Asia/Bangkok", "dd/MM/yyyy");
  const alertText =
    lowStar > 0
      ? `เตือน: มีรีวิว 1-2 ดาว ${lowStar} รายการ รอตรวจสอบ`
      : "มีรีวิวรอตรวจและกดตกลงก่อนตอบ";

  const flexBubble = {
    type: "bubble",
    size: "mega",
    hero: {
      type: "image",
      url: HERO_MAP_URL,
      size: "full",
      aspectRatio: "16:9",
      aspectMode: "cover",
    },
    body: {
      type: "box",
      layout: "vertical",
      backgroundColor: "#FFF1CA",
      paddingAll: "16px",
      contents: [
        {
          type: "text",
          text: `รายงานประจำวัน • ${dateThai} (09:00 น.)`,
          size: "xs",
          weight: "bold",
          color: "#708A58",
        },
        {
          type: "text",
          text: BUSINESS_NAME,
          size: "xl",
          weight: "bold",
          color: "#2D4F2B",
          margin: "xs",
        },
        {
          type: "text",
          text: "สวัสดีครับคุณพ่อนายก อุดม • พี่ Tum • TuTa • น้อง Puiky",
          size: "xs",
          weight: "bold",
          color: "#2D4F2B",
          margin: "xs",
          wrap: true,
        },
        {
          type: "text",
          text: "ผู้มีสิทธิ์อนุมัติตอบ: TuTa เท่านั้น (ท่านอื่นดูรายงานได้)",
          size: "xxs",
          color: "#708A58",
          margin: "none",
          wrap: true,
        },
        {
          type: "box",
          layout: "horizontal",
          spacing: "sm",
          margin: "md",
          contents: [
            kpiBox_(`${avg} ★`, "คะแนนเฉลี่ย", "#2D4F2B", "#FFB823", "#FFF1CA"),
            kpiBox_(String(newCount || 0), "รีวิวใหม่", "#FFB823", "#2D4F2B", "#2D4F2B"),
            kpiBox_(String(pending), "รออนุมัติ", "#708A58", "#FFF1CA", "#FFF1CA"),
          ],
        },
        {
          type: "text",
          text: alertText,
          size: "xs",
          weight: "bold",
          color: "#2D4F2B",
          margin: "md",
          wrap: true,
        },
        {
          type: "box",
          layout: "vertical",
          backgroundColor: "#FFFFFF",
          borderColor: "#2D4F2B",
          borderWidth: "1px",
          cornerRadius: "10px",
          paddingAll: "10px",
          margin: "sm",
          contents: [
            {
              type: "text",
              text: "ร่างคำตอบจาก Agent (รอตรวจก่อนส่ง)",
              size: "xxs",
              weight: "bold",
              color: "#708A58",
            },
            {
              type: "text",
              text: draftPreview.slice(0, 140),
              size: "xs",
              color: "#2D4F2B",
              wrap: true,
              margin: "xs",
            },
          ],
        },
      ],
    },
    footer: {
      type: "box",
      layout: "vertical",
      backgroundColor: "#FFF1CA",
      spacing: "sm",
      paddingAll: "14px",
      paddingTop: "0px",
      contents: [
        {
          type: "button",
          style: "primary",
          color: "#FFB823",
          height: "sm",
          action: {
            type: "uri",
            label: "เปิดตรวจ & กดตกลง",
            uri: DASHBOARD_URL,
          },
        },
        {
          type: "button",
          style: "primary",
          color: "#2D4F2B",
          height: "sm",
          action: {
            type: "uri",
            label: "เปิด Google Sheets",
            uri: SHEET_URL,
          },
        },
      ],
    },
  };

  const payload = {
    to: targetId,
    messages: [
      {
        type: "flex",
        altText: `สรุปรีวิว ${BUSINESS_NAME} ประจำวัน (${dateThai})`,
        contents: flexBubble,
      },
    ],
  };

  const res = UrlFetchApp.fetch("https://api.line.me/v2/bot/message/push", {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: "Bearer " + token },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });

  Logger.log("LINE Push response (" + res.getResponseCode() + "): " + res.getContentText());
  return { ok: res.getResponseCode() === 200, status: res.getResponseCode(), body: res.getContentText() };
}

function kpiBox_(val, label, bg, valColor, lblColor) {
  return {
    type: "box",
    layout: "vertical",
    backgroundColor: bg,
    cornerRadius: "10px",
    paddingAll: "8px",
    flex: 1,
    alignItems: "center",
    contents: [
      { type: "text", text: val, weight: "bold", size: "lg", color: valColor },
      { type: "text", text: label, size: "xxs", weight: "bold", color: lblColor },
    ],
  };
}

/**
 * 5) Web App GET — ส่งรายการรีวิวทั้งหมดจาก Google Sheets ให้แดชบอร์ด TUTAตอบรีวิว
 */
function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || "list";
  const pin = (e && e.parameter && e.parameter.pin) || "";

  if (action === "sync") {
    if (!verifyAdminPin_(pin)) {
      return jsonResponse_({ ok: false, error: "Unauthorized: รหัส PIN ของ TuTa ไม่ถูกต้อง" });
    }
    const syncResult = fetchNewReviewsFromGmail();
    return jsonResponse_({ ok: true, added: syncResult.added, reviews: readAllReviews_() });
  }
  if (action === "test_line") {
    if (!verifyAdminPin_(pin)) {
      return jsonResponse_({ ok: false, error: "Unauthorized: รหัส PIN ของ TuTa ไม่ถูกต้อง" });
    }
    return jsonResponse_(testSendLineSummary());
  }
  if (action === "sync_fb") {
    if (!verifyAdminPin_(pin)) {
      return jsonResponse_({ ok: false, error: "Unauthorized: รหัส PIN ของ TuTa ไม่ถูกต้อง" });
    }
    const fbRes = fetchNewFacebookComments();
    return jsonResponse_({ ok: fbRes.ok, added: fbRes.added || 0, error: fbRes.error || "" });
  }
  if (action === "cleanup") {
    if (!verifyAdminPin_(pin)) {
      return jsonResponse_({ ok: false, error: "Unauthorized: รหัส PIN ของ TuTa ไม่ถูกต้อง" });
    }
    const res = cleanupInvalidRows();
    return jsonResponse_({ ...res, reviews: readAllReviews_() });
  }
  if (action === "renew_fb_1yr") {
    return handleFbOneClickRenewal_(e && e.parameter && e.parameter.key);
  }
  return jsonResponse_({ ok: true, reviews: readAllReviews_() });
}

/**
 * 6) Web App POST — รับทั้งคำตอบจากแดชบอร์ด AND LINE Webhook (จับ Group ID อัตโนมัติ!)
 */
function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");

    // กรณีเป็น LINE Webhook Event (โหมดเงียบ 100%: จับ Group ID อัตโนมัติแล้วล็อกทันที ไม่ตอบแทรกแชทในกลุ่ม)
    if (Array.isArray(body.events)) {
      const props = PropertiesService.getScriptProperties();
      const existingGroupId = props.getProperty("LINE_GROUP_ID");
      const lockGroup = props.getProperty("LOCK_LINE_GROUP_ID") === "true";
      for (const ev of body.events) {
        const src = ev.source || {};
        // รับเฉพาะ groupId หรือ roomId เพื่อไม่ให้แชท 1-on-1 มาทับกลุ่มครอบครัว
        const groupId = src.groupId || src.roomId;
        if (groupId && !lockGroup && !existingGroupId) {
          props.setProperty("LINE_GROUP_ID", groupId);
          props.setProperty("LOCK_LINE_GROUP_ID", "true");
          Logger.log("Captured & auto-locked LINE_GROUP_ID: " + groupId);
        }
      }
      return jsonResponse_({ ok: true });
    }

    // ตรวจสอบสิทธิ์ TuTa Admin PIN สำหรับคำสั่งแก้ไขข้อมูลทุกประเภท
    if (body.action === "verify_pin") {
      const valid = verifyAdminPin_(body.pin);
      return jsonResponse_({
        ok: valid,
        serverPinConfigured: Boolean(getConfiguredAdminPin_()),
        error: valid ? "" : "รหัส PIN ไม่ถูกต้อง",
      });
    }

    if (!verifyAdminPin_(body.pin)) {
      return jsonResponse_({ ok: false, error: "Unauthorized: รหัส PIN ของ TuTa ไม่ถูกต้อง" });
    }

    if (body.action === "cleanup_sheet") {
      const res = cleanupInvalidRows();
      return jsonResponse_({ ...res, reviews: readAllReviews_() });
    }

    const sheet = getReviewsSheet_();
    const nowStr = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm");

    if (body.action === "save_reply") {
      const id = String(body.id || "");
      const data = sheet.getDataRange().getValues();
      for (let i = 1; i < data.length; i++) {
        if (String(data[i][0]) === id) {
          sheet.getRange(i + 1, 6).setValue(body.agentDraft || data[i][5]);
          sheet.getRange(i + 1, 7).setValue(body.finalReply || "");
          sheet.getRange(i + 1, 8).setValue(body.status || "replied");
          sheet.getRange(i + 1, 11).setValue(nowStr);
          return jsonResponse_({ ok: true, updated: id });
        }
      }
      sheet.appendRow([
        id || "dash-" + Date.now(),
        body.timeLabel || nowStr,
        body.author || "ลูกค้า Google",
        Number(body.rating) || 5,
        cleanReviewText_(body.text || ""),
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
      const cleanedText = cleanReviewText_(r.text || "");
      const draft = r.agentDraft || generateSafeDraft_(r.author || "ลูกค้า", Number(r.rating) || 5, cleanedText);
      const status = r.status || (draft ? "pending_approval" : "unanswered");
      sheet.appendRow([
        newId,
        r.timeLabel || nowStr,
        r.author || "ลูกค้า Google",
        Number(r.rating) || 5,
        cleanedText,
        draft,
        "",
        status,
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

function getConfiguredAdminPin_() {
  return String(PropertiesService.getScriptProperties().getProperty("TUTA_ADMIN_PIN") || "").trim();
}

function verifyAdminPin_(pin) {
  const configured = getConfiguredAdminPin_();
  // หากตั้งค่า TUTA_ADMIN_PIN ใน Script Properties แล้ว ต้องตรงกันเป๊ะ
  // หากยังไม่ตั้งค่า ใช้ค่าเริ่มต้น "1234" เพื่อไม่ให้ระบบเดิมหยุดทำงาน
  const expected = configured || "1234";
  return String(pin || "").trim() === expected;
}

function isMarketingEmail_(text) {
  return /รีวิวเพิ่มเติม ความน่าเชื่อถือมากขึ้น|ขอรีวิวเพิ่มจากลูกค้า|ให้ลูกค้าแชร์ความประทับใจ/.test(
    String(text || "")
  );
}

function cleanReviewText_(text) {
  return String(text || "")
    .replace(/<https?:\/\/[^>]*>?/gi, " ")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/อ่านรีวิว/g, " ")
    .replace(/ดูรีวิวทั้งหมด/g, " ")
    .replace(/[<>]+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function getReviewsSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow([
      "ReviewID", "เวลา", "ชื่อลูกค้า", "คะแนนดาว", "ข้อความรีวิว",
      "ร่างคำตอบ Agent", "คำตอบที่อนุมัติ", "สถานะ", "ลิงก์รีวิว", "แหล่งที่มา", "อัปเดตล่าสุด",
    ]);
  }
  return sheet;
}

function getExistingReviewIds_(sheet) {
  const vals = sheet.getDataRange().getValues();
  const set = new Set();
  for (let i = 1; i < vals.length; i++) if (vals[i][0]) set.add(String(vals[i][0]));
  return set;
}

function readAllReviews_() {
  const sheet = getReviewsSheet_();
  const vals = sheet.getDataRange().getValues();
  const rows = [];
  for (let i = 1; i < vals.length; i++) {
    const r = vals[i];
    const id = String(r[0] || "").trim();
    if (!id) continue;

    const rawText = String(r[4] || "");
    const source = String(r[9] || "Sheets").trim();

    // กรองข้อมูลตัวอย่างและอีเมลการตลาดออกเสมอ เพื่อให้ KPI แม่นยำ
    if (source === "Sample" || /^rev-\d+$/i.test(id)) continue;
    if (isMarketingEmail_(rawText)) continue;

    rows.push({
      id: id,
      timeLabel: String(r[1] || ""),
      author: String(r[2] || "ลูกค้า Google"),
      rating: Number(r[3]) || 5,
      photos: 0,
      text: cleanReviewText_(rawText),
      agentDraft: String(r[5] || ""),
      finalReply: String(r[6] || ""),
      status: String(r[7] || "unanswered"),
      replyUrl: String(r[8] || ""),
      source: source,
      repliedAt: String(r[10] || ""),
      replyMode: r[6] ? "agent" : null,
    });
  }
  return rows.reverse();
}

function parseReviewEmail_(subject, plain, html) {
  let author = "ลูกค้า Google";
  const enMatch = subject.match(/^(.+?)\s+left a review/i);
  const thMatch = subject.match(/^(.+?)\s*(?:เขียนรีวิว|ได้แสดงความคิดเห็น|ให้คะแนน)/i);
  if (enMatch) author = enMatch[1].trim();
  else if (thMatch) author = thMatch[1].trim();

  const isDigest = /รีวิวธุรกิจของคุณเมื่อเร็วๆ นี้|recent reviews/i.test(plain + " " + subject);

  let rating = 5;
  const starCount = (plain.match(/★/g) || []).length;
  if (isDigest) {
    // อีเมลสรุปรวมหลายรีวิว: หาคะแนนดาวต่ำสุดที่ปรากฏ เพื่อไม่ให้พลาดรีวิว 1-3 ดาว
    const foundStars = [];
    const starRegex = /([1-5])\s*(?:ดาว|star)/gi;
    let m;
    while ((m = starRegex.exec(plain)) !== null) {
      foundStars.push(Number(m[1]));
    }
    if (foundStars.length > 0) {
      rating = Math.min.apply(null, foundStars);
    }
  } else {
    const outOfMatch = plain.match(/([1-5])\s*(?:out of 5|\/\s*5|ดาว)/i);
    if (starCount >= 1 && starCount <= 5) rating = starCount;
    else if (outOfMatch) rating = Number(outOfMatch[1]);
  }

  const stripped = cleanReviewText_(plain);
  let text = "";
  const lines = stripped
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/unsubscribe|view review|ตอบกลับ|reply|google llc/i.test(l));
  if (lines.length > 0) {
    text = lines.slice(0, 4).join(" ").replace(/\s{2,}/g, " ").trim().slice(0, 400);
  }

  let replyUrl = "";
  const linkMatch = (html || plain).match(/https:\/\/business\.google\.com\/[^\s"'<>]+|https:\/\/www\.google\.com\/maps\/reviews\/[^\s"'<>]+/i);
  if (linkMatch) replyUrl = linkMatch[0].replace(/&amp;/g, "&");

  return { author, rating, text, replyUrl, isDigest };
}

function generateSafeDraft_(author, rating, text) {
  const apiKey = PropertiesService.getScriptProperties().getProperty("GEMINI_API_KEY");
  if (apiKey) {
    try {
      const prompt = `คุณคือผู้ช่วยตอบรีวิวของ "${BUSINESS_NAME}"
กฎความปลอดภัย: ห้ามโต้เถียง ห้ามกล่าวโทษลูกค้า ห้ามสัญญาคืนเงินโดยพลการ ไม่ต้องระบุชื่อลูกค้าให้ใช้ "คุณ ลูกค้า" ลงท้ายด้วย "${POLITE_WORD}" ตอบเฉพาะข้อความพร้อมส่งเท่านั้น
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
    } catch (err) {}
  }

  const name = "คุณ ลูกค้า";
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

/* ==================== Facebook 1-Year Renewal Infographic Email ==================== */

/**
 * ตรวจสอบวันครบกำหนด 1 ปีของ Facebook Token (แจ้งเตือนล่วงหน้า 7 วัน ไปที่ kanom6tu@gmail.com)
 */
function checkFbTokenRenewalReminder_() {
  const props = PropertiesService.getScriptProperties();
  const expiresStr = props.getProperty("FB_TOKEN_EXPIRES_AT"); // YYYY-MM-DD
  if (!expiresStr) return;

  const expiresDate = new Date(expiresStr + "T09:00:00+07:00");
  const now = new Date();
  const daysLeft = Math.ceil((expiresDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  const lastReminded = props.getProperty("FB_RENEWAL_REMINDED_FOR");

  if (daysLeft <= 7 && lastReminded !== expiresStr) {
    sendFbRenewalEmail_(expiresStr, daysLeft);
    props.setProperty("FB_RENEWAL_REMINDED_FOR", expiresStr);
  }
}

/**
 * ทดสอบส่งอีเมล Infographic แจ้งเตือนต่ออายุ 1 ปี ไปที่ kanom6tu@gmail.com ทันที
 */
function testSendRenewalEmail() {
  const props = PropertiesService.getScriptProperties();
  const expiresStr = props.getProperty("FB_TOKEN_EXPIRES_AT") || "2027-12-21";
  return sendFbRenewalEmail_(expiresStr, 7);
}

function sendFbRenewalEmail_(expiresStr, daysLeft) {
  const props = PropertiesService.getScriptProperties();
  let renewKey = props.getProperty("FB_RENEW_SECRET");
  if (!renewKey) {
    renewKey = Utilities.getUuid().replace(/-/g, "");
    props.setProperty("FB_RENEW_SECRET", renewKey);
  }

  const webAppUrl =
    "https://script.google.com/macros/s/AKfycbyrc7xSfG2jFY5Lc4GJzSleUDfd5rqt3N7AMzOz0v1RftQFJn98UVqDeTc7uANQ8sq9/exec";
  const renewUrl = `${webAppUrl}?action=renew_fb_1yr&key=${encodeURIComponent(renewKey)}`;
  const recipient = "kanom6tu@gmail.com";
  const subject = `[TUTAตอบรีวิว] แจ้งเตือนต่ออายุการเชื่อมต่อ Facebook เพจ${BUSINESS_NAME} (ครบ 1 ปี)`;

  const htmlBody = `
  <div style="font-family:'Segoe UI',Tahoma,sans-serif;background:#708A58;padding:24px;margin:0;">
    <div style="max-width:600px;margin:0 auto;background:#FFF1CA;border:3px solid #2D4F2B;border-radius:16px;overflow:hidden;">
      <!-- Top CI Banner -->
      <div style="background:#2D4F2B;color:#FFF1CA;padding:18px 22px;border-bottom:4px solid #FFB823;">
        <div style="display:inline-block;background:#FFB823;color:#2D4F2B;font-size:12px;font-weight:700;padding:4px 12px;border-radius:999px;margin-bottom:8px;">
          แจ้งเตือนต่ออายุระบบอัตโนมัติ • ครบกำหนด 1 ปี
        </div>
        <h1 style="margin:4px 0 0;font-size:22px;color:#FFF1CA;">ต่ออายุการเชื่อมต่อ Facebook เพจ${BUSINESS_NAME}</h1>
      </div>

      <!-- Hero 3D Isometric Map Visual -->
      <img src="${HERO_MAP_URL}" alt="ตลาดอุดมสุขกบินทร์บุรี" style="width:100%;max-height:220px;object-fit:cover;display:block;border-bottom:3px solid #2D4F2B;" />

      <!-- Infographic Summary Boxes -->
      <div style="padding:20px 22px;color:#2D4F2B;">
        <p style="margin:0 0 14px;font-size:15px;line-height:1.6;">
          สวัสดีครับ <strong>คุณ TuTa</strong> — ระบบดึงคอมเมนต์อัตโนมัติจากเพจ <strong>Facebook ${BUSINESS_NAME}</strong> กำลังจะครบกำหนดรอบ 1 ปีแล้วครับ
        </p>

        <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:16px;">
          <tr>
            <td width="33%" style="padding:4px;">
              <div style="background:#2D4F2B;color:#FFB823;border:2px solid #2D4F2B;border-radius:10px;padding:12px 8px;text-align:center;">
                <div style="font-size:18px;font-weight:700;">Facebook</div>
                <div style="font-size:11px;color:#FFF1CA;margin-top:3px;">เพจตลาดสด</div>
              </div>
            </td>
            <td width="33%" style="padding:4px;">
              <div style="background:#FFB823;color:#2D4F2B;border:2px solid #2D4F2B;border-radius:10px;padding:12px 8px;text-align:center;">
                <div style="font-size:16px;font-weight:700;">${expiresStr}</div>
                <div style="font-size:11px;color:#2D4F2B;margin-top:3px;">วันครบกำหนด</div>
              </div>
            </td>
            <td width="33%" style="padding:4px;">
              <div style="background:#708A58;color:#FFF1CA;border:2px solid #2D4F2B;border-radius:10px;padding:12px 8px;text-align:center;">
                <div style="font-size:18px;font-weight:700;">${daysLeft > 0 ? daysLeft + " วัน" : "ถึงกำหนด"}</div>
                <div style="font-size:11px;color:#FFF1CA;margin-top:3px;">เวลาที่เหลือ</div>
              </div>
            </td>
          </tr>
        </table>

        <!-- Visual 1-Click Action Box -->
        <div style="background:#FFFFFF;border:2px solid #2D4F2B;border-radius:12px;padding:16px;text-align:center;margin-bottom:14px;">
          <p style="margin:0 0 12px;font-size:14px;font-weight:600;color:#2D4F2B;">
            ต้องการให้ระบบดึงคอมเมนต์ Facebook และส่งสรุปเข้ากลุ่ม LINE ต่ออีก 1 ปี กดปุ่มด้านล่างเพียงครั้งเดียวครับ:
          </p>
          <a href="${renewUrl}" style="display:inline-block;background:#FFB823;color:#2D4F2B;font-size:16px;font-weight:700;text-decoration:none;padding:13px 26px;border-radius:10px;border:2.5px solid #2D4F2B;">
            ยืนยันต่ออายุอีก 1 ปี (คลิกเดียว)
          </a>
        </div>

        <p style="margin:0;font-size:12px;color:#708A58;text-align:center;">
          ส่งอัตโนมัติจากระบบ TUTAตอบรีวิว &amp; TUTABOT • ฟรี 100% • หากไม่ต้องการต่ออายุสามารถปล่อยผ่านได้เลยครับ
        </p>
      </div>
    </div>
  </div>`;

  MailApp.sendEmail({
    to: recipient,
    subject: subject,
    htmlBody: htmlBody,
    body: `แจ้งเตือนต่ออายุการเชื่อมต่อ Facebook เพจ${BUSINESS_NAME} (ครบกำหนด ${expiresStr}) กดยืนยันต่ออายุอีก 1 ปีได้ที่: ${renewUrl}`,
  });

  Logger.log("Sent FB 1-year renewal infographic email to " + recipient);
  return { ok: true, sentTo: recipient, expiresAt: expiresStr };
}

function handleFbOneClickRenewal_(key) {
  const props = PropertiesService.getScriptProperties();
  const expected = props.getProperty("FB_RENEW_SECRET");
  if (!expected || String(key || "") !== expected) {
    return HtmlService.createHtmlOutput(
      '<div style="font-family:sans-serif;padding:32px;text-align:center;color:#2D4F2B;"><h2>ลิงก์ไม่ถูกต้องหรือหมดอายุแล้ว</h2></div>'
    );
  }

  const nextYear = new Date();
  nextYear.setFullYear(nextYear.getFullYear() + 1);
  const nextStr = Utilities.formatDate(nextYear, "Asia/Bangkok", "yyyy-MM-dd");
  props.setProperty("FB_TOKEN_EXPIRES_AT", nextStr);
  props.setProperty("FB_RENEW_SECRET", Utilities.getUuid().replace(/-/g, ""));
  props.deleteProperty("FB_RENEWAL_REMINDED_FOR");

  const html = `
  <div style="font-family:'Segoe UI',sans-serif;background:#708A58;min-height:100vh;padding:36px 16px;box-sizing:border-box;">
    <div style="max-width:520px;margin:0 auto;background:#FFF1CA;border:3px solid #2D4F2B;border-radius:16px;padding:28px;text-align:center;color:#2D4F2B;">
      <div style="display:inline-block;background:#FFB823;color:#2D4F2B;font-weight:700;padding:5px 14px;border-radius:999px;font-size:13px;margin-bottom:12px;">
        ต่ออายุสำเร็จแล้ว
      </div>
      <h1 style="margin:6px 0 10px;font-size:22px;">ยืนยันต่ออายุ Facebook อีก 1 ปีเรียบร้อย!</h1>
      <p style="font-size:15px;line-height:1.6;">
        ระบบจะดึงคอมเมนต์เพจ <strong>${BUSINESS_NAME}</strong> และแจ้งเตือนในกลุ่ม LINE ต่อเนื่องจนถึงวันที่ <strong>${nextStr}</strong> ครับ
      </p>
      <a href="${DASHBOARD_URL}" style="display:inline-block;margin-top:16px;background:#2D4F2B;color:#FFF1CA;padding:11px 22px;border-radius:10px;text-decoration:none;font-weight:700;">
        กลับไปที่แดชบอร์ด TUTAตอบรีวิว
      </a>
    </div>
  </div>`;

  return HtmlService.createHtmlOutput(html).setTitle("ต่ออายุ TUTAตอบรีวิว สำเร็จ");
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}
