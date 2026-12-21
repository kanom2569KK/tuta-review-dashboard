// TUTAตอบรีวิว — Dashboard Logic & Business-Safe Agent Engine
(() => {
  const STORAGE_KEY = "tuta_review_dashboard_v1";
  const SETTINGS_KEY = "tuta_review_settings_v1";

  const DEFAULT_SHEETS_WEBAPP_URL =
    "https://script.google.com/macros/s/AKfycbyrc7xSfG2jFY5Lc4GJzSleUDfd5rqt3N7AMzOz0v1RftQFJn98UVqDeTc7uANQ8sq9/exec";

  const DEFAULT_SETTINGS = {
    businessName: "ตลาดอุดมสุขกบินทร์บุรี",
    politeWord: "ครับ",
    defaultTone: "warm",
    geminiApiKey: "",
    sheetsWebAppUrl: DEFAULT_SHEETS_WEBAPP_URL,
    tutaPin: "1234",
    theme: "ci-green", // ci-green (Color E-Ink CI) | eink-mono (B&W E-Ink)
    fontScale: "large", // normal | large | xlarge
    showPageBar: true,
  };
  const ROLE_KEY = "tuta_is_responder_v1";
  let isTuTaResponder = localStorage.getItem(ROLE_KEY) === "true";

  function applyRoleUI() {
    document.body.classList.toggle("role-readonly", !isTuTaResponder);
    const badgeShort = document.getElementById("roleBadgeShort");
    const roleTitle = document.getElementById("roleStatusTitle");
    const roleDesc = document.getElementById("roleStatusDesc");
    const btnUnlock = document.getElementById("btnUnlockTuTa");
    const btnLock = document.getElementById("btnLockReadOnly");

    if (isTuTaResponder) {
      if (badgeShort) badgeShort.textContent = "TUTA ADMIN";
      if (roleTitle) roleTitle.textContent = "โหมด TuTa (ผู้มีสิทธิ์ตอบ)";
      if (roleDesc) roleDesc.innerHTML = "ปลดล็อกสิทธิ์แก้ไข ร่างคำตอบ และอนุมัติส่งคำตอบแล้ว";
      btnUnlock?.classList.add("hidden");
      btnLock?.classList.remove("hidden");
    } else {
      if (badgeShort) badgeShort.textContent = "VIEW ONLY";
      if (roleTitle) roleTitle.textContent = "โหมดดูรายงานเท่านั้น";
      if (roleDesc)
        roleDesc.innerHTML =
          "สำหรับคุณพ่อนายก อุดม, พี่ Tum และน้อง Puiky — ดูข้อมูลได้เท่านั้น ผู้มีสิทธิ์ตอบรีวิวคือ <strong>TuTa</strong>";
      btnUnlock?.classList.remove("hidden");
      btnLock?.classList.add("hidden");
      openManualIds.clear();
    }
  }

  const INITIAL_REVIEWS = [
    {
      id: "rev-1",
      author: "BlueHunterX",
      rating: 5,
      photos: 2,
      timeLabel: "19 ชั่วโมงที่ผ่านมา",
      text: "",
      status: "unanswered", // unanswered | pending_approval | replied
      replyMode: null,
      agentDraft: "",
      finalReply: "",
      repliedAt: "",
    },
    {
      id: "rev-2",
      author: "Suprawee Chuwong",
      rating: 5,
      photos: 0,
      timeLabel: "เมื่อวานนี้",
      text: "",
      status: "replied",
      replyMode: "manual",
      agentDraft: "",
      finalReply: "ขอบคุณสำหรับรีวิวนะครับ",
      repliedAt: "เมื่อสักครู่",
    },
    {
      id: "rev-3",
      author: "นภาพร สุขใจ",
      rating: 5,
      photos: 3,
      timeLabel: "2 วันที่ผ่านมา",
      text: "ของกินเยอะมาก เดินเพลิน ราคาไม่แพง ชอบโซนอาหารเย็นมากๆ ค่ะ",
      status: "unanswered",
      replyMode: null,
      agentDraft: "",
      finalReply: "",
      repliedAt: "",
    },
    {
      id: "rev-4",
      author: "กิตติพงษ์ ว.",
      rating: 3,
      photos: 0,
      timeLabel: "3 วันที่ผ่านมา",
      text: "ตลาดของเยอะดี แต่ช่วงเย็นวันเสาร์ที่จอดรถหายากไปหน่อยครับ",
      status: "unanswered",
      replyMode: null,
      agentDraft: "",
      finalReply: "",
      repliedAt: "",
    },
    {
      id: "rev-5",
      author: "ธนกร พ.",
      rating: 2,
      photos: 1,
      timeLabel: "4 วันที่ผ่านมา",
      text: "ห้องน้ำช่วงค่ำอยากให้แม่บ้านเข้ามาดูแลทำความสะอาดถี่กว่านี้หน่อยครับ",
      status: "unanswered",
      replyMode: null,
      agentDraft: "",
      finalReply: "",
      repliedAt: "",
    },
  ];

  // คำต้องห้าม/คำเสี่ยงที่อาจทำให้เกิดผลเสียกับธุรกิจ
  const FORBIDDEN_PATTERNS = [
    { word: "ลูกค้าผิด", reason: "ห้ามกล่าวโทษลูกค้า" },
    { word: "ไม่จริง", reason: "หลีกเลี่ยงการโต้เถียงหรือปฏิเสธลูกค้าตรงๆ" },
    { word: "มั่ว", reason: "ใช้ถ้อยคำไม่สุภาพ" },
    { word: "โง่", reason: "ใช้ถ้อยคำไม่สุภาพ" },
    { word: "ฟ้อง", reason: "ห้ามข่มขู่ทางกฎหมายในพื้นที่สาธารณะ" },
    { word: "คืนเงินให้", reason: "ห้ามสัญญาคืนเงิน/ชดเชยโดยยังไม่ตรวจสอบข้อเท็จจริง" },
    { word: "ไปร้านอื่น", reason: "ห้ามไล่ลูกค้า" },
    { word: "เรื่องของ", reason: "ถ้อยคำเชิงลบ/ประชดประชัน" },
  ];

  let settings = loadSettings();
  let reviews = loadReviews();
  let activeTab = "all";
  let currentModalReviewId = null;
  let currentModalTone = settings.defaultTone;
  let openManualIds = new Set();
  let gbpState = {
    backendAvailable: false,
    configured: false,
    connected: false,
    accountName: "",
    locationName: "",
    locationTitle: "",
  };
  let discoveredLocations = [];

  // DOM References
  const reviewListEl = document.getElementById("reviewList");
  const searchInput = document.getElementById("searchInput");
  const starFilter = document.getElementById("starFilter");
  const defaultModeSelect = document.getElementById("defaultModeSelect");
  const pageTitleEl = document.getElementById("pageTitle");
  const sidebarBusinessNameEl = document.getElementById("sidebarBusinessName");

  const approvalDialog = document.getElementById("approvalDialog");
  const approvalTextarea = document.getElementById("approvalTextarea");
  const confirmSafeCheckbox = document.getElementById("confirmSafeCheckbox");
  const btnApproveAndCopy = document.getElementById("btnApproveAndCopy");
  const safetyWarningAlert = document.getElementById("safetyWarningAlert");
  const safetyChecksList = document.getElementById("safetyChecksList");

  const addReviewDialog = document.getElementById("addReviewDialog");
  const settingsDialog = document.getElementById("settingsDialog");
  const toastEl = document.getElementById("toast");

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      const parsed = raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : { ...DEFAULT_SETTINGS };
      if (!parsed.sheetsWebAppUrl) parsed.sheetsWebAppUrl = DEFAULT_SHEETS_WEBAPP_URL;
      return parsed;
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    applyTheme();
    sidebarBusinessNameEl.textContent = settings.businessName;
  }

  function loadReviews() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : structuredClone(INITIAL_REVIEWS);
    } catch {
      return structuredClone(INITIAL_REVIEWS);
    }
  }

  function saveReviews() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(reviews));
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", settings.theme || "ci-green");
    document.documentElement.setAttribute("data-font-scale", settings.fontScale || "large");
    const pageBar = document.getElementById("einkPageBar");
    if (pageBar) {
      pageBar.classList.toggle("hidden", settings.showPageBar === false);
    }
    const toggleBtn = document.getElementById("btnToggleTheme");
    if (toggleBtn) {
      toggleBtn.textContent =
        settings.theme === "eink-mono"
          ? "สลับเป็น Color E-Ink (CI เขียว-เหลือง)"
          : "สลับเป็น E-Ink ขาว-ดำ (Mono)";
    }
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toastEl.classList.remove("show"), 3200);
  }

  function getRiskLevel(review) {
    if (review.rating <= 2) {
      return {
        level: "high",
        label: "ความเสี่ยงสูง (ต้องตรวจละเอียด)",
        bannerClass: "pill-risk-high",
        advice: "รีวิว 1–2 ดาว: เน้นขออภัยอย่างจริงใจ รับฟัง และไม่โต้เถียง",
      };
    }
    if (review.rating === 3) {
      return {
        level: "med",
        label: "ควรตรวจสอบ (3 ดาว)",
        bannerClass: "pill-risk-med",
        advice: "รีวิว 3 ดาว: ขอบคุณและน้อมรับข้อเสนอแนะไปปรับปรุง",
      };
    }
    return {
      level: "low",
      label: "ปลอดภัย (รีวิวเชิงบวก)",
      bannerClass: "pill-risk-low",
      advice: "รีวิว 4–5 ดาว: ขอบคุณอย่างอบอุ่นและเชิญกลับมาใช้บริการอีก",
    };
  }

  // Safety Guardrail Checker
  function runSafetyCheck(text, review) {
    const trimmed = (text || "").trim();
    const violations = [];

    for (const item of FORBIDDEN_PATTERNS) {
      if (trimmed.includes(item.word)) {
        violations.push(`พบคำเสี่ยง "${item.word}" — ${item.reason}`);
      }
    }

    const checks = [
      {
        ok: trimmed.length >= 10,
        label: "ความยาวข้อความเหมาะสม (อย่างน้อย 10 ตัวอักษร)",
      },
      {
        ok: violations.length === 0,
        label: "ไม่พบคำโต้เถียง คำไม่สุภาพ หรือคำสัญญาที่เสี่ยงต่อธุรกิจ",
      },
      {
        ok: review.rating > 3 || /ขออภัย|ขอโทษ|ปรับปรุง|น้อมรับ|แก้ไข/.test(trimmed),
        label:
          review.rating <= 3
            ? "มีถ้อยคำขออภัย/รับฟังสำหรับรีวิว 1–3 ดาว"
            : "ใช้โทนสุภาพเป็นมิตรสำหรับรีวิวเชิงบวก",
      },
    ];

    return {
      isSafe: violations.length === 0 && trimmed.length >= 10,
      violations,
      checks,
    };
  }

  // Smart Local Business-Safe Agent (ทำงานได้ทันทีแม้ไม่ใส่ API Key)
  function generateLocalAgentReply(review, tone = settings.defaultTone) {
    const name = "คุณ ลูกค้า";
    const biz = settings.businessName;
    const end = settings.politeWord;
    const text = (review.text || "").toLowerCase();
    const hasPhotos = (review.photos || 0) > 0;

    // Detect topic keywords
    const mentionsParking = /จอดรถ|ที่จอด|รถติด|การจราจร/.test(text);
    const mentionsClean = /สะอาด|ห้องน้ำ|ขยะ|เหม็น|แม่บ้าน/.test(text);
    const mentionsFood = /ของกิน|อร่อย|อาหาร|ราคา|ชิม/.test(text);
    const mentionsService = /บริการ|แม่ค้า|พ่อค้า|พนักงาน|พูดจา/.test(text);

    // 1-2 Stars (High Risk — Always empathetic, apologetic, non-defensive)
    if (review.rating <= 2) {
      let specific = `ทาง${biz}ต้องขออภัยเป็นอย่างสูงหาก${name}ไม่ได้รับความสะดวกในการมาใช้บริการครั้งนี้${end}`;
      if (mentionsClean) {
        specific = `ขออภัย${name}เป็นอย่างสูง${end}สำหรับความไม่สะดวกเรื่องความสะอาด/ห้องน้ำ ทาง${biz}จะรีบแจ้งทีมดูแลพื้นที่ให้เพิ่มรอบการตรวจและทำความสะอาดทันที${end}`;
      } else if (mentionsParking) {
        specific = `ต้องขออภัย${name}ในความไม่สะดวกเรื่องที่จอดรถด้วยนะ${end} ทางทีมงานจะนำข้อเสนอแนะนี้ไปปรับปรุงการจัดระเบียบพื้นที่จอดรถให้สะดวกยิ่งขึ้น${end}`;
      } else if (mentionsService) {
        specific = `ต้องขออภัย${name}สำหรับประสบการณ์ด้านการบริการที่ไม่น่าประทับใจในครั้งนี้${end} ทางตลาดจะนำเรื่องนี้ไปประสานงานและตักเตือนร้านค้าที่เกี่ยวข้องเพื่อปรับปรุงทันที${end}`;
      }

      if (tone === "short") {
        return `${specific} ขอบคุณที่แจ้งให้เราทราบเพื่อนำไปปรับปรุง${end}`;
      }
      if (tone === "formal") {
        return `เรียน ${name}\n\n${specific} ทางเราไม่ได้นิ่งนอนใจและขอน้อมรับทุกความคิดเห็นเพื่อนำไปแก้ไขให้ดียิ่งขึ้น หากมีรายละเอียดเพิ่มเติมสามารถแจ้งให้ทางทีมงานทราบได้เสมอ${end}\n\nขอขอบพระคุณ${end}\nทีมงาน${biz}`;
      }
      return `${specific} ขอบคุณที่สละเวลาแจ้งให้ทางเราทราบนะ${end} ทางทีมงานจะนำไปแก้ไขให้ดียิ่งขึ้น หวังว่าจะได้มีโอกาสต้อนรับ${name}อีกครั้งนะ${end} 🙏`;
    }

    // 3 Stars (Neutral / Constructive)
    if (review.rating === 3) {
      let mid = "ทางตลาดยินดีรับฟังทุกความคิดเห็นเพื่อนำไปพัฒนาให้ดียิ่งขึ้น";
      if (mentionsParking) {
        mid = "สำหรับข้อเสนอแนะเรื่องที่จอดรถ ทางทีมงานขอน้อมรับไปวางแผนจัดสรรพื้นที่และการจราจรให้สะดวกยิ่งขึ้น";
      } else if (mentionsClean) {
        mid = "สำหรับข้อเสนอแนะเรื่องความสะอาด ทางทีมงานจะกำชับเจ้าหน้าที่ให้ดูแลพื้นที่อย่างใกล้ชิดมากขึ้น";
      }
      if (tone === "short") {
        return `ขอบคุณ${name}สำหรับรีวิวนะ${end} ${mid}${end} 🙏`;
      }
      if (tone === "formal") {
        return `เรียน ${name}\n\nขอบพระคุณที่แวะมาใช้บริการที่${biz}และร่วมแสดงความคิดเห็น${end} ${mid}${end} หวังเป็นอย่างยิ่งว่าจะได้มีโอกาสต้อนรับอีกครั้ง${end}`;
      }
      return `ขอบคุณ${name}ที่แวะมา${biz}และสละเวลารีวิวนะ${end} 🙏 ${mid}${end} โอกาสหน้าแวะมาเดินเล่นกันใหม่นะ${end}`;
    }

    // 4-5 Stars (Positive)
    const photoPhrase = hasPhotos ? "และรูปภาพสวยๆ " : "";
    let foodPhrase = mentionsFood ? " ดีใจที่ถูกใจของอร่อยในตลาดนะ" + end : "";

    if (tone === "short") {
      return `ขอบคุณ${name}สำหรับคะแนน ${review.rating} ดาว${photoPhrase}นะ${end}${foodPhrase} โอกาสหน้าแวะมา${biz}อีกนะ${end} 🙏`;
    }
    if (tone === "formal") {
      return `เรียน ${name}\n\nขอบพระคุณเป็นอย่างยิ่งสำหรับคะแนน ${review.rating} ดาว${photoPhrase}และกำลังใจที่มอบให้${biz}${end}${foodPhrase} ทางเราจะรักษามาตรฐานและพัฒนาบริการให้ดียิ่งขึ้นต่อไป${end}`;
    }
    return `ขอบคุณ${name} มากๆ นะ${end}สำหรับคะแนน ${review.rating} ดาว${photoPhrase}🙏${foodPhrase} ดีใจที่แวะมาเดินเที่ยว${biz} โอกาสหน้าแวะมาช้อป มาชิมของอร่อยกันอีกนะ${end} ยินดีต้อนรับเสมอ${end} 😊`;
  }

  // Optional Gemini AI Draft (Falls back safely to Local Agent)
  async function generateAgentDraft(review, tone = settings.defaultTone) {
    if (!settings.geminiApiKey || !settings.geminiApiKey.trim()) {
      return generateLocalAgentReply(review, tone);
    }

    const toneDesc =
      tone === "short"
        ? "กระชับ อ่านง่าย 1-2 ประโยค"
        : tone === "formal"
        ? "สุภาพเป็นทางการ"
        : "อบอุ่น เป็นกันเอง สุภาพ";

    const prompt = `คุณคือผู้ช่วยตอบรีวิวของ "${settings.businessName}"
กฎความปลอดภัยสูงสุด:
- ห้ามโต้เถียง ห้ามกล่าวโทษลูกค้า ห้ามใช้ถ้อยคำประชดหรือรุนแรง
- ห้ามสัญญาคืนเงินหรือชดเชยโดยพลการ
- ไม่ต้องระบุชื่อลูกค้า ให้ใช้คำว่า "คุณ ลูกค้า" แทน
- ลงท้ายด้วยคำว่า "${settings.politeWord}"
- ใช้โทน: ${toneDesc}
- ตอบเป็นข้อความพร้อมส่งเท่านั้น ไม่ต้องอธิบายเพิ่มเติม

ข้อมูลรีวิว:
- คะแนน: ${review.rating} ดาว
- จำนวนรูปภาพที่แนบ: ${review.photos || 0} รูป
- ข้อความรีวิว: ${review.text || "(ไม่มีข้อความ ให้เฉพาะดาว)"}`;

    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
          settings.geminiApiKey.trim()
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
        }
      );
      if (!res.ok) throw new Error("Gemini API error");
      const data = await res.json();
      const aiText = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      return aiText || generateLocalAgentReply(review, tone);
    } catch {
      showToast("เชื่อมต่อ Gemini ไม่สำเร็จ — ใช้ Smart Agent ในเครื่องร่างแทนให้แล้ว");
      return generateLocalAgentReply(review, tone);
    }
  }

  function isMarketingReview(r) {
    return /รีวิวเพิ่มเติม ความน่าเชื่อถือมากขึ้น|ขอรีวิวเพิ่มจากลูกค้า|ให้ลูกค้าแชร์ความประทับใจ/.test(
      String(r?.text || "")
    );
  }

  function isSampleReview(r) {
    return String(r?.source || "").trim() === "Sample" || /^rev-\d+$/i.test(String(r?.id || ""));
  }

  function getValidReviews() {
    const hasRealData = reviews.some((r) => !isSampleReview(r) && !isMarketingReview(r));
    return reviews.filter((r) => {
      if (isMarketingReview(r)) return false;
      if (hasRealData && isSampleReview(r)) return false;
      return true;
    });
  }

  function cleanReviewText(text) {
    return String(text || "")
      .replace(/<https?:\/\/[^>]*>?/gi, " ")
      .replace(/https?:\/\/\S+/gi, " ")
      .replace(/อ่านรีวิว/g, " ")
      .replace(/ดูรีวิวทั้งหมด/g, " ")
      .replace(/[<>]+/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  function getActivePin() {
    return String(settings.tutaPin || "1234").trim();
  }

  // Render Dashboard
  function render() {
    updateCountsAndStats();

    const query = searchInput.value.trim().toLowerCase();
    const starVal = starFilter.value;
    const validReviews = getValidReviews();

    const filtered = validReviews.filter((r) => {
      if (activeTab !== "all" && r.status !== activeTab) return false;
      if (starVal !== "all" && String(r.rating) !== starVal) return false;
      if (query) {
        const hay = `${r.author} ${r.source || ""} ${cleanReviewText(r.text)} ${r.agentDraft} ${r.finalReply}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      reviewListEl.innerHTML = `
        <div class="empty-state">
          <p style="font-size:16px;font-weight:600;margin-bottom:6px;">ไม่พบรีวิวในหมวดนี้</p>
          <p style="font-size:13.5px;">ลองเปลี่ยนตัวกรอง หรือกดปุ่ม "+ เพิ่มรีวิวใหม่" เพื่อนำรีวิวเข้ามาจัดการ</p>
        </div>
      `;
      return;
    }

    reviewListEl.innerHTML = filtered.map(renderReviewCard).join("");
  }

  function renderReviewCard(r) {
    const risk = getRiskLevel(r);
    const stars = "★".repeat(r.rating) + "☆".repeat(5 - r.rating);
    const statusPill =
      r.status === "replied"
        ? `<span class="status-pill pill-replied">ตอบแล้ว (${r.replyMode === "agent" ? "Agent + อนุมัติ" : "ตอบเอง"})</span>`
        : r.status === "pending_approval"
        ? `<span class="status-pill pill-pending">Agent ร่างแล้ว — รอกดตกลง</span>`
        : `<span class="status-pill pill-unanswered">ยังไม่ได้ตอบ</span>`;

    const cardExtraClass =
      r.status === "pending_approval"
        ? "pending-card"
        : r.rating <= 2 && r.status !== "replied"
        ? "high-risk-card"
        : "";

    const photoBadge = r.photos > 0 ? ` • ${r.photos} ภาพ` : "";
    const cleanedText = cleanReviewText(r.text);
    const bodyHtml = cleanedText
      ? `<p class="review-body">${escapeHtml(cleanedText)}</p>`
      : `<p class="review-body empty-body">(ลูกค้าให้คะแนน ${r.rating} ดาว โดยไม่ได้พิมพ์ข้อความ)</p>`;
    const rawSource = String(r.source || "").trim();
    const isFacebook = rawSource.toLowerCase().includes("facebook");
    const isRentalLead = rawSource.includes("สนใจเช่า");
    const isDigest = rawSource.includes("สรุปรวม") || /รีวิวธุรกิจของคุณเมื่อเร็วๆ นี้/.test(cleanedText);
    const fbLabel = rawSource.replace(/\s*\(([^)]+)\)\s*/, " • $1").trim() || "Facebook";
    const sourcePill = isRentalLead
      ? `<span class="status-pill pill-pending">${escapeHtml(fbLabel)}</span>`
      : isFacebook
      ? `<span class="status-pill pill-risk-med">${escapeHtml(fbLabel)}</span>`
      : isDigest
      ? `<span class="status-pill pill-risk-med">Gmail • สรุปรวมหลายรีวิว</span>`
      : "";
    const googleLinkBtn = isTuTaResponder && r.replyUrl
      ? `<a class="btn btn-secondary" href="${escapeHtml(r.replyUrl)}" target="_blank" rel="noopener">${
          isFacebook ? "เปิดดูและตอบบน Facebook" : "เปิดดูและตอบรีวิวนี้บน Google"
        }</a>`
      : "";

    let replySection = "";
    if (r.status === "pending_approval" && r.agentDraft) {
      replySection = `
        <div class="reply-box draft-box">
          <div class="reply-box-label">
            <span>ร่างคำตอบจาก Agent (ยังไม่ถูกส่ง — รอคุณตรวจสอบ)</span>
          </div>
          <div class="reply-box-text">${escapeHtml(r.agentDraft)}</div>
        </div>
      `;
    } else if (r.status === "replied" && r.finalReply) {
      replySection = `
        <div class="reply-box">
          <div class="reply-box-label">
            <span>คำตอบของ ${escapeHtml(settings.businessName)}</span>
            <span>${escapeHtml(r.repliedAt || "ตอบแล้ว")}</span>
          </div>
          <div class="reply-box-text">${escapeHtml(r.finalReply)}</div>
        </div>
      `;
    }

    const isManualOpen = openManualIds.has(r.id);
    const manualEditorHtml = isManualOpen
      ? `
        <div class="manual-editor">
          <div class="template-chips">
            <button type="button" class="chip" data-action="insert-tpl" data-id="${r.id}" data-tpl="5star">ขอบคุณ 5 ดาว</button>
            <button type="button" class="chip" data-action="insert-tpl" data-id="${r.id}" data-tpl="food">ชมของอร่อย</button>
            <button type="button" class="chip" data-action="insert-tpl" data-id="${r.id}" data-tpl="apology">ขออภัยและรับฟัง</button>
          </div>
          <textarea id="manual-input-${r.id}" rows="3" placeholder="พิมพ์คำตอบด้วยตัวเองที่นี่...">${escapeHtml(
            r.finalReply || r.agentDraft || ""
          )}</textarea>
          <div class="card-actions">
            <button type="button" class="btn btn-success" data-action="submit-manual" data-id="${r.id}">
              ${r.isLiveGoogle ? "บันทึกและส่งขึ้น Google จริงทันที (ตอบเอง)" : "บันทึกและคัดลอกคำตอบ (ตอบเอง)"}
            </button>
            <button type="button" class="btn btn-ghost" data-action="close-manual" data-id="${r.id}">ยกเลิก</button>
          </div>
        </div>
      `
      : "";

    let actionButtons = "";
    if (!isTuTaResponder) {
      actionButtons = `<span class="status-pill pill-unanswered">ดูรายงานเท่านั้น (รอ TuTa ดำเนินการ)</span>`;
    } else if (r.status === "unanswered") {
      actionButtons = `
        <button type="button" class="btn btn-agent" data-action="agent-draft" data-id="${r.id}">
          ให้ Agent ร่างคำตอบ (ดูก่อนตกลง)
        </button>
        <button type="button" class="btn btn-secondary" data-action="open-manual" data-id="${r.id}">
          ตอบเอง
        </button>
      `;
    } else if (r.status === "pending_approval") {
      actionButtons = `
        <button type="button" class="btn btn-success" data-action="open-approval" data-id="${r.id}">
          ตรวจสอบ / แก้ไข และกดตกลง
        </button>
        <button type="button" class="btn btn-secondary" data-action="open-manual" data-id="${r.id}">
          เปลี่ยนเป็นตอบเอง
        </button>
      `;
    } else {
      actionButtons = `
        <button type="button" class="btn btn-secondary" data-action="copy-reply" data-id="${r.id}">
          คัดลอกคำตอบ
        </button>
        <button type="button" class="btn btn-ghost" data-action="open-manual" data-id="${r.id}">
          แก้ไขคำตอบ
        </button>
      `;
    }

    return `
      <article class="review-card ${cardExtraClass}" data-review-id="${r.id}">
        <div class="review-header">
          <div class="reviewer-info">
            <div class="avatar avatar-basket">${BASKET_ICON_SVG}</div>
            <div>
              <div class="reviewer-name">${escapeHtml(r.author)}</div>
              <div class="reviewer-meta">${escapeHtml(r.timeLabel)}${photoBadge}</div>
            </div>
          </div>
          <div class="card-badges">
            ${sourcePill}
            <span class="status-pill ${risk.bannerClass}">${risk.label}</span>
            ${statusPill}
          </div>
        </div>
        <div class="review-stars" aria-label="${r.rating} จาก 5 ดาว">${stars}</div>
        ${bodyHtml}
        ${replySection}
        <div class="card-actions">${actionButtons}${googleLinkBtn}</div>
        ${manualEditorHtml}
      </article>
    `;
  }

  function updateCountsAndStats() {
    const valid = getValidReviews();
    const total = valid.length;
    const unanswered = valid.filter((r) => r.status === "unanswered").length;
    const pending = valid.filter((r) => r.status === "pending_approval").length;
    const replied = valid.filter((r) => r.status === "replied").length;
    const highRisk = valid.filter((r) => r.rating <= 3 && r.status !== "replied").length;
    const avg = total ? (valid.reduce((sum, r) => sum + (Number(r.rating) || 0), 0) / total).toFixed(1) : "0.0";

    document.getElementById("countAll").textContent = total;
    document.getElementById("countUnanswered").textContent = unanswered;
    document.getElementById("countPending").textContent = pending;
    document.getElementById("countReplied").textContent = replied;

    document.getElementById("statAvgRating").textContent = avg;
    document.getElementById("statTotalReviews").textContent = `จาก ${total} รีวิวในแดชบอร์ด`;
    document.getElementById("statUnanswered").textContent = unanswered;
    document.getElementById("statPending").textContent = pending;
    document.getElementById("statHighRisk").textContent = highRisk;
  }

  // Open Approval Modal (Mandatory Preview before Confirm)
  function openApprovalModal(reviewId) {
    const review = reviews.find((r) => r.id === reviewId);
    if (!review) return;

    currentModalReviewId = reviewId;
    currentModalTone = settings.defaultTone;
    const risk = getRiskLevel(review);

    document.getElementById("modalAvatar").innerHTML = BASKET_ICON_SVG;
    document.getElementById("modalAuthor").textContent = review.author;
    document.getElementById("modalMeta").textContent = `${review.rating} ดาว • ${review.timeLabel}${
      review.photos > 0 ? ` • ${review.photos} ภาพ` : ""
    }`;
    document.getElementById("modalStars").textContent =
      "★".repeat(review.rating) + "☆".repeat(5 - review.rating);
    const modalCleanText = cleanReviewText(review.text);
    document.getElementById("modalReviewText").textContent =
      modalCleanText || `(ลูกค้าให้ ${review.rating} ดาว โดยไม่ได้พิมพ์ข้อความ)`;

    const banner = document.getElementById("modalRiskBanner");
    banner.className = `risk-banner ${risk.bannerClass}`;
    banner.textContent = risk.advice;

    approvalTextarea.value = review.agentDraft || generateLocalAgentReply(review, currentModalTone);
    confirmSafeCheckbox.checked = false;
    btnApproveAndCopy.textContent = review.isLiveGoogle
      ? "ตกลง อนุมัติและส่งขึ้น Google จริงทันที"
      : "ตกลงและคัดลอกคำตอบ";

    updateToneButtons();
    validateApprovalModal();
    approvalDialog.showModal();
  }

  function updateToneButtons() {
    document.querySelectorAll(".pill-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tone === currentModalTone);
    });
  }

  function validateApprovalModal() {
    const review = reviews.find((r) => r.id === currentModalReviewId);
    if (!review) return;

    const text = approvalTextarea.value;
    document.getElementById("charCount").textContent = `${text.trim().length} ตัวอักษร`;

    const result = runSafetyCheck(text, review);
    safetyChecksList.innerHTML = result.checks
      .map((c) => `<li>[${c.ok ? "ผ่าน" : "เตือน"}] ${escapeHtml(c.label)}</li>`)
      .join("");

    if (result.violations.length > 0) {
      safetyWarningAlert.classList.remove("hidden");
      safetyWarningAlert.textContent = `ตรวจพบความเสี่ยงต่อธุรกิจ: ${result.violations.join(" | ")}`;
    } else {
      safetyWarningAlert.classList.add("hidden");
      safetyWarningAlert.textContent = "";
    }

    btnApproveAndCopy.disabled = !(result.isSafe && confirmSafeCheckbox.checked);
  }

  async function copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  // Solid Minimalist Shopping Basket SVG Icon (exact silhouette requested)
  const BASKET_ICON_SVG = `
    <svg class="basket-icon" viewBox="0 0 64 64" width="26" height="26" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <!-- Angled handle with cutout halo -->
      <path d="M29 29 L41 14" stroke="var(--basket-bg, #FFF1CA)" stroke-width="11" stroke-linecap="round"/>
      <!-- Basket body -->
      <path d="M11 26 H53 A4.5 4.5 0 0 1 57.5 30.5 A4.5 4.5 0 0 1 53.5 35 L50.5 52 A5 5 0 0 1 45.6 56 H18.4 A5 5 0 0 1 13.5 52 L10.5 35 A4.5 4.5 0 0 1 6.5 30.5 A4.5 4.5 0 0 1 11 26 Z" fill="var(--basket-fg, #2D4F2B)"/>
      <!-- 3 vertical rounded cutouts -->
      <rect x="20.5" y="36" width="5" height="15" rx="2.5" fill="var(--basket-bg, #FFF1CA)"/>
      <rect x="29.5" y="36" width="5" height="15" rx="2.5" fill="var(--basket-bg, #FFF1CA)"/>
      <rect x="38.5" y="36" width="5" height="15" rx="2.5" fill="var(--basket-bg, #FFF1CA)"/>
      <!-- Handle cutout ring + solid handle -->
      <path d="M29 29 L41 14" stroke="var(--basket-bg, #FFF1CA)" stroke-width="10.5" stroke-linecap="round"/>
      <path d="M29 29 L41 14" stroke="var(--basket-fg, #2D4F2B)" stroke-width="6" stroke-linecap="round"/>
    </svg>
  `;

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Event Listeners
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      activeTab = btn.dataset.tab;
      const titles = {
        all: "รีวิวทั้งหมด",
        unanswered: "รีวิวที่ยังไม่ได้ตอบ",
        pending_approval: "Agent ร่างแล้ว — รอคุณกดตกลง",
        replied: "รีวิวที่ตอบแล้ว",
      };
      pageTitleEl.textContent = titles[activeTab] || "รีวิวทั้งหมด";
      render();
    });
  });

  searchInput.addEventListener("input", render);
  starFilter.addEventListener("change", render);

  // Review Card Actions (Event Delegation)
  reviewListEl.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    const review = reviews.find((r) => r.id === id);
    if (!review) return;

    if (action === "agent-draft") {
      btn.disabled = true;
      btn.textContent = "Agent กำลังร่างคำตอบ...";
      const draft = await generateAgentDraft(review, settings.defaultTone);
      review.agentDraft = draft;
      review.status = "pending_approval";
      saveReviews();
      saveReplyToSheets(review);
      render();
      openApprovalModal(id);
    } else if (action === "open-approval") {
      openApprovalModal(id);
    } else if (action === "open-manual") {
      openManualIds.add(id);
      render();
    } else if (action === "close-manual") {
      openManualIds.delete(id);
      render();
    } else if (action === "insert-tpl") {
      const textarea = document.getElementById(`manual-input-${id}`);
      if (!textarea) return;
      const end = settings.politeWord;
      const biz = settings.businessName;
      const templates = {
        "5star": `ขอบคุณคุณ ${review.author} สำหรับคะแนน 5 ดาวนะ${end} 🙏 ดีใจที่แวะมาเดินเที่ยว${biz} โอกาสหน้าแวะมาอุดหนุนกันอีกนะ${end}`,
        food: `ขอบคุณมากๆ นะ${end} ดีใจที่คุณ ${review.author} ถูกใจของอร่อยที่${biz} โอกาสหน้าแวะมาลองร้านอื่นเพิ่มอีกนะ${end} 😊`,
        apology: `ทาง${biz}ต้องขออภัยคุณ ${review.author} เป็นอย่างสูงสำหรับความไม่สะดวกในครั้งนี้นะ${end} ทางทีมงานขอน้อมรับคำแนะนำไปปรับปรุงแก้ไขให้ดียิ่งขึ้น${end}`,
      };
      textarea.value = templates[btn.dataset.tpl] || "";
      textarea.focus();
    } else if (action === "submit-manual") {
      const textarea = document.getElementById(`manual-input-${id}`);
      const replyText = (textarea?.value || "").trim();
      const check = runSafetyCheck(replyText, review);
      if (check.violations.length > 0) {
        showToast(check.violations[0]);
        return;
      }
      if (replyText.length < 5) {
        showToast("กรุณาพิมพ์คำตอบก่อนบันทึก");
        return;
      }
      if (review.isLiveGoogle && review.gbpReviewName) {
        btn.disabled = true;
        btn.textContent = "กำลังส่งคำตอบขึ้น Google จริง...";
        const ok = await postRealGoogleReply(review.gbpReviewName, replyText);
        if (!ok) {
          btn.disabled = false;
          btn.textContent = "บันทึกและส่งขึ้น Google จริงทันที (ตอบเอง)";
          return;
        }
      }
      review.finalReply = replyText;
      review.status = "replied";
      review.replyMode = "manual";
      review.repliedAt = review.isLiveGoogle ? "ส่งขึ้น Google จริงแล้ว" : "เมื่อสักครู่";
      openManualIds.delete(id);
      saveReviews();
      saveReplyToSheets(review);
      render();
      if (review.isLiveGoogle) {
        showToast("ส่งคำตอบขึ้น Google Business Profile จริงเรียบร้อยแล้ว");
      } else {
        if (review.replyUrl) {
          window.open(review.replyUrl, "_blank", "noopener");
        }
        const copied = await copyToClipboard(replyText);
        showToast(
          review.replyUrl
            ? "คัดลอกคำตอบและเปิดหน้ารีวิว Google แล้ว กดวาง (Ctrl+V) ได้เลย"
            : copied
            ? "บันทึกและคัดลอกคำตอบแล้ว พร้อมวางใน Google"
            : "บันทึกคำตอบเรียบร้อยแล้ว"
        );
      }
    } else if (action === "copy-reply") {
      const copied = await copyToClipboard(review.finalReply);
      showToast(copied ? "คัดลอกคำตอบลงคลิปบอร์ดแล้ว" : "ไม่สามารถคัดลอกอัตโนมัติได้");
    }
  });

  // Batch Agent Draft All Unanswered
  document.getElementById("btnAgentDraftAll").addEventListener("click", async () => {
    const targets = getValidReviews().filter((r) => r.status === "unanswered");
    if (targets.length === 0) {
      showToast("ไม่มีรีวิวค้างที่ยังไม่ได้ตอบแล้วครับ");
      return;
    }
    for (const r of targets) {
      r.agentDraft = await generateAgentDraft(r, settings.defaultTone);
      r.status = "pending_approval";
      await saveReplyToSheets(r);
    }
    saveReviews();
    // Switch to pending approval tab so user reviews them
    document.querySelector('[data-tab="pending_approval"]').click();
    showToast(`Agent ร่างคำตอบให้แล้ว ${targets.length} รายการ — กรุณาตรวจสอบก่อนกดตกลง`);
  });

  // Approval Modal Events
  approvalTextarea.addEventListener("input", validateApprovalModal);
  confirmSafeCheckbox.addEventListener("change", validateApprovalModal);

  document.querySelectorAll(".pill-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const review = reviews.find((r) => r.id === currentModalReviewId);
      if (!review) return;
      currentModalTone = btn.dataset.tone;
      updateToneButtons();
      approvalTextarea.value = await generateAgentDraft(review, currentModalTone);
      validateApprovalModal();
    });
  });

  document.getElementById("btnRegenerateAgent").addEventListener("click", async () => {
    const review = reviews.find((r) => r.id === currentModalReviewId);
    if (!review) return;
    approvalTextarea.value = await generateAgentDraft(review, currentModalTone);
    validateApprovalModal();
    showToast("Agent ร่างคำตอบใหม่ให้แล้ว");
  });

  document.getElementById("btnSaveDraftOnly").addEventListener("click", () => {
    const review = reviews.find((r) => r.id === currentModalReviewId);
    if (!review) return;
    review.agentDraft = approvalTextarea.value.trim();
    review.status = "pending_approval";
    saveReviews();
    saveReplyToSheets(review);
    approvalDialog.close();
    render();
    showToast("บันทึกฉบับร่างไว้ในหมวดรออนุมัติแล้ว");
  });

  btnApproveAndCopy.addEventListener("click", async () => {
    const review = reviews.find((r) => r.id === currentModalReviewId);
    if (!review) return;
    const finalText = approvalTextarea.value.trim();

    if (review.isLiveGoogle && review.gbpReviewName) {
      btnApproveAndCopy.disabled = true;
      btnApproveAndCopy.textContent = "กำลังส่งคำตอบขึ้น Google จริง...";
      const ok = await postRealGoogleReply(review.gbpReviewName, finalText);
      if (!ok) {
        validateApprovalModal();
        btnApproveAndCopy.textContent = "ตกลง อนุมัติและส่งขึ้น Google จริงทันที";
        return;
      }
    }

    review.finalReply = finalText;
    review.agentDraft = finalText;
    review.status = "replied";
    review.replyMode = "agent";
    review.repliedAt = review.isLiveGoogle ? "อนุมัติและส่งขึ้น Google จริงแล้ว" : "อนุมัติเมื่อสักครู่";
    saveReviews();
    saveReplyToSheets(review);
    approvalDialog.close();
    render();

    if (review.isLiveGoogle) {
      showToast("อนุมัติและส่งคำตอบขึ้น Google Business Profile จริงเรียบร้อยแล้ว");
    } else {
      if (review.replyUrl) {
        window.open(review.replyUrl, "_blank", "noopener");
      }
      const copied = await copyToClipboard(finalText);
      showToast(
        review.replyUrl
          ? "คัดลอกคำตอบและเปิดหน้ารีวิว Google แล้ว กดวาง (Ctrl+V) ได้เลย"
          : copied
          ? "คัดลอกคำตอบลงคลิปบอร์ดแล้ว"
          : "บันทึกคำตอบเรียบร้อยแล้ว"
      );
    }
  });

  // Add Review Modal
  document.getElementById("btnAddReview").addEventListener("click", () => {
    document.getElementById("addReviewForm").reset();
    addReviewDialog.showModal();
  });

  document.getElementById("addReviewForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const author = document.getElementById("newAuthor").value.trim();
    const rating = Number(document.getElementById("newRating").value);
    const photos = Number(document.getElementById("newPhotoCount").value) || 0;
    const text = document.getElementById("newText").value.trim();
    const autoDraft = document.getElementById("newAutoDraft").checked;

    const newReview = {
      id: "dash-" + Date.now(),
      author,
      rating,
      photos,
      timeLabel: "เมื่อสักครู่",
      text,
      source: "Dashboard",
      status: "unanswered",
      replyMode: null,
      agentDraft: "",
      finalReply: "",
      repliedAt: "",
    };

    if (autoDraft) {
      newReview.agentDraft = await generateAgentDraft(newReview, settings.defaultTone);
      newReview.status = "pending_approval";
    }

    reviews.unshift(newReview);
    saveReviews();
    addReviewToSheets(newReview);
    addReviewDialog.close();
    render();
    showToast(
      autoDraft
        ? "เพิ่มรีวิวแล้ว และ Agent ร่างคำตอบรอให้คุณตรวจสอบแล้ว"
        : "เพิ่มรีวิวใหม่เข้าระบบแล้ว"
    );
  });

  // Google Business Profile Live API Bridge Functions
  async function refreshGbpStatus() {
    const badge = document.getElementById("gbpLiveBadge");
    const detail = document.getElementById("gbpStatusDetail");
    try {
      const res = await fetch("/api/gbp/status");
      if (!res.ok) throw new Error("no backend");
      const data = await res.json();
      gbpState = { backendAvailable: true, ...data };

      if (data.connected) {
        badge.className = "status-pill pill-replied";
        badge.textContent = data.locationTitle
          ? `เชื่อมต่อ Google จริง: ${data.locationTitle}`
          : "เชื่อมต่อ Google จริงแล้ว (เลือกร้านในตั้งค่า)";
        if (detail) {
          detail.textContent = data.locationTitle
            ? `สถานะ: เชื่อมต่อบัญชี Google จริงแล้ว — ร้าน: ${data.locationTitle}`
            : "สถานะ: เชื่อมต่อบัญชี Google แล้ว — กรุณากด 'ค้นหาร้านค้า/สาขา'";
        }
      } else {
        badge.className = "status-pill pill-unanswered";
        badge.textContent = "โหมดทดลอง (ยังไม่เชื่อม Google จริง)";
        if (detail) {
          detail.textContent = data.configured
            ? "สถานะ: บันทึก Client ID/Secret แล้ว — กด 'บันทึกคีย์และล็อกอิน Google' เพื่อเชื่อมต่อ"
            : "สถานะ: ยังไม่ได้ใส่ Google OAuth Client ID / Client Secret";
        }
      }
    } catch {
      gbpState.backendAvailable = false;
      badge.className = "status-pill pill-unanswered";
      badge.textContent = "โหมดเว็บสแตติก (เปิดผ่าน localhost เพื่อเชื่อม Google จริง)";
      if (detail) {
        detail.textContent = "หมายเหตุ: การเชื่อมต่อ Google จริงต้องเปิดผ่านเซิร์ฟเวอร์ในเครื่อง (http://localhost:5179)";
      }
    }
  }

  async function postRealGoogleReply(gbpReviewName, comment) {
    try {
      const res = await fetch("/api/gbp/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gbpReviewName, comment }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(`ส่งขึ้น Google ไม่สำเร็จ: ${data.error || res.status}`);
        return false;
      }
      return true;
    } catch (err) {
      showToast(`เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ: ${err.message}`);
      return false;
    }
  }

  async function syncRealGoogleReviews() {
    if (!gbpState.backendAvailable) {
      showToast("กรุณาเปิดผ่านไอคอนบนเดสก์ท็อป (http://localhost:5179) เพื่อเชื่อม Google จริง");
      return;
    }
    if (!gbpState.connected) {
      showToast("ยังไม่ได้เชื่อมต่อ Google — กำลังเปิดหน้าตั้งค่าเชื่อมต่อให้ครับ");
      document.getElementById("btnOpenSettings").click();
      return;
    }

    const syncBtn = document.getElementById("btnSyncGoogle");
    if (syncBtn) {
      syncBtn.disabled = true;
      syncBtn.textContent = "กำลังดึงรีวิวจริงจาก Google...";
    }
    try {
      const res = await fetch("/api/gbp/reviews");
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "ไม่สามารถดึงรีวิวจาก Google ได้");
        return;
      }

      // Preserve any existing local agentDrafts for unanswered live reviews
      const draftById = new Map(reviews.map((r) => [r.id, r.agentDraft]));
      reviews = (data.reviews || []).map((r) => {
        const oldDraft = draftById.get(r.id);
        if (r.status === "unanswered" && oldDraft) {
          return { ...r, agentDraft: oldDraft, status: "pending_approval" };
        }
        return r;
      });
      if (data.locationTitle) {
        settings.businessName = data.locationTitle;
        saveSettings();
      }
      saveReviews();
      render();
      showToast(`ดึงรีวิวจริงจาก Google สำเร็จ ${reviews.length} รายการ`);
    } catch (err) {
      showToast(`ดึงรีวิวไม่สำเร็จ: ${err.message}`);
    } finally {
      if (syncBtn) {
        syncBtn.disabled = false;
        syncBtn.textContent = "ดึงรีวิวจริงจาก Google";
      }
    }
  }

  document.getElementById("btnSyncGoogle")?.addEventListener("click", syncRealGoogleReviews);

  document.getElementById("btnConnectGoogle")?.addEventListener("click", async () => {
    if (!gbpState.backendAvailable) {
      showToast("กรุณาเปิดผ่าน http://localhost:5179 เพื่อเชื่อมต่อ Google Business Profile");
      return;
    }
    const clientId = document.getElementById("setGbpClientId").value.trim();
    const clientSecret = document.getElementById("setGbpClientSecret").value.trim();
    if (!clientId) {
      showToast("กรุณากรอก Google OAuth Client ID ก่อน");
      return;
    }
    await fetch("/api/gbp/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId, clientSecret }),
    });
    const res = await fetch("/api/gbp/auth-url");
    const data = await res.json();
    if (!res.ok || !data.url) {
      showToast(data.error || "สร้างลิงก์ล็อกอิน Google ไม่สำเร็จ");
      return;
    }
    window.location.href = data.url;
  });

  document.getElementById("btnFetchLocations")?.addEventListener("click", async () => {
    const res = await fetch("/api/gbp/locations");
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "ดึงรายชื่อร้านค้าไม่สำเร็จ");
      return;
    }
    discoveredLocations = data.locations || [];
    const wrap = document.getElementById("gbpLocationWrap");
    const sel = document.getElementById("setGbpLocation");
    if (discoveredLocations.length === 0) {
      showToast("ไม่พบร้านค้าในบัญชี Google นี้");
      return;
    }
    sel.innerHTML = discoveredLocations
      .map(
        (loc, idx) =>
          `<option value="${idx}" ${loc.locationName === data.selected ? "selected" : ""}>${escapeHtml(
            loc.title
          )} (${escapeHtml(loc.accountDisplayName)})</option>`
      )
      .join("");
    wrap.style.display = "flex";
    await refreshGbpStatus();
    showToast(`พบร้านค้า ${discoveredLocations.length} แห่ง — เลือกแล้วกดบันทึก`);
  });

  document.getElementById("setGbpLocation")?.addEventListener("change", async (e) => {
    const loc = discoveredLocations[Number(e.target.value)];
    if (!loc) return;
    await fetch("/api/gbp/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountName: loc.accountName,
        locationName: loc.locationName,
        locationTitle: loc.title,
      }),
    });
    await refreshGbpStatus();
    showToast(`เลือกร้าน: ${loc.title}`);
  });

  document.getElementById("btnDisconnectGoogle")?.addEventListener("click", async () => {
    await fetch("/api/gbp/disconnect", { method: "POST" });
    await refreshGbpStatus();
    showToast("ยกเลิกการเชื่อมต่อบัญชี Google แล้ว (กลับสู่โหมดทดลอง)");
  });

  // Google Sheets + Gmail (Apps Script Web App — 100% Google Native, Free)
  async function syncFromGoogleSheets(pullGmail = false) {
    const url = (settings.sheetsWebAppUrl || "").trim();
    if (!url) {
      showToast("กรุณาวาง Apps Script Web App URL ในหน้าตั้งค่าก่อนครับ");
      document.getElementById("btnOpenSettings").click();
      return;
    }

    const syncBtn = document.getElementById("btnSyncSheets");
    if (syncBtn) {
      syncBtn.disabled = true;
      syncBtn.textContent = pullGmail ? "กำลังดึงอีเมล Gmail..." : "กำลังซิงก์ Sheets...";
    }

    try {
      const sep = url.includes("?") ? "&" : "?";
      const endpoint = pullGmail
        ? `${url}${sep}action=sync&pin=${encodeURIComponent(getActivePin())}`
        : `${url}${sep}action=list`;
      const res = await fetch(endpoint);
      const data = await res.json();
      if (!data.ok || !Array.isArray(data.reviews)) {
        throw new Error(data.error || "รูปแบบข้อมูลจาก Google Sheets ไม่ถูกต้อง");
      }

      reviews = data.reviews;
      saveReviews();
      render();

      const validCount = getValidReviews().length;
      const badge = document.getElementById("gbpLiveBadge");
      if (badge) {
        badge.className = "status-pill pill-replied";
        badge.textContent = `ซิงก์ Google Sheets แล้ว (${validCount} รีวิว)`;
      }
      showToast(
        pullGmail
          ? `ดึงอีเมลใหม่จาก Gmail +${data.added || 0} รายการ (รวม ${validCount} รีวิว)`
          : `ซิงก์ข้อมูลจาก Google Sheets สำเร็จ (${validCount} รีวิว)`
      );
    } catch (err) {
      showToast(`ซิงก์ Google Sheets ไม่สำเร็จ: ${err.message}`);
    } finally {
      if (syncBtn) {
        syncBtn.disabled = false;
        syncBtn.textContent = "ซิงก์ Google Sheets";
      }
    }
  }

  async function saveReplyToSheets(review) {
    const url = (settings.sheetsWebAppUrl || "").trim();
    if (!url) return false;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "save_reply",
          pin: getActivePin(),
          id: review.id,
          timeLabel: review.timeLabel,
          author: review.author,
          rating: review.rating,
          text: cleanReviewText(review.text),
          agentDraft: review.agentDraft,
          finalReply: review.finalReply,
          status: review.status,
          replyUrl: review.replyUrl || "",
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        showToast(`บันทึกขึ้น Sheets ไม่สำเร็จ: ${data.error || "PIN ไม่ถูกต้อง"}`);
        return false;
      }
      return true;
    } catch {
      // keep local copy even if offline
      return false;
    }
  }

  async function addReviewToSheets(review) {
    const url = (settings.sheetsWebAppUrl || "").trim();
    if (!url) return false;
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "add_review",
          pin: getActivePin(),
          review,
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        showToast(`ซิงก์รีวิวใหม่ขึ้น Sheets ไม่สำเร็จ: ${data.error || "PIN ไม่ถูกต้อง"}`);
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  async function cleanupGoogleSheets() {
    const url = (settings.sheetsWebAppUrl || "").trim();
    if (!url) {
      showToast("กรุณาวาง Apps Script Web App URL ก่อนครับ");
      return;
    }
    if (!confirm("ต้องการลบแถว Sample, อีเมลการตลาด และล้าง URL ดิบออกจาก Google Sheets หรือไม่?")) {
      return;
    }
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "cleanup_sheet",
          pin: getActivePin(),
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        showToast(`ล้างข้อมูลไม่สำเร็จ: ${data.error || "ตรวจสอบ PIN หรืออัปเดต Code.gs"}`);
        return;
      }
      if (Array.isArray(data.reviews)) {
        reviews = data.reviews;
        saveReviews();
        render();
      }
      showToast(
        `ล้างข้อมูลสำเร็จ! ลบ Sample ${data.removedSample || 0} แถว, อีเมลการตลาด ${
          data.removedMarketing || 0
        } แถว, ทำความสะอาดข้อความ ${data.cleanedTextCount || 0} แถว`
      );
    } catch (err) {
      showToast(`ล้างข้อมูลไม่สำเร็จ: ${err.message}`);
    }
  }

  document.getElementById("btnSyncSheets")?.addEventListener("click", () => syncFromGoogleSheets(false));
  document.getElementById("btnTestSheetsSync")?.addEventListener("click", () => {
    settings.sheetsWebAppUrl = document.getElementById("setSheetsWebAppUrl").value.trim();
    saveSettings();
    syncFromGoogleSheets(false);
  });
  document.getElementById("btnPullGmailNow")?.addEventListener("click", () => {
    settings.sheetsWebAppUrl = document.getElementById("setSheetsWebAppUrl").value.trim();
    saveSettings();
    syncFromGoogleSheets(true);
  });
  document.getElementById("btnCleanupSheets")?.addEventListener("click", () => {
    settings.sheetsWebAppUrl = document.getElementById("setSheetsWebAppUrl").value.trim();
    saveSettings();
    cleanupGoogleSheets();
  });

  // Settings Modal
  document.getElementById("btnOpenSettings").addEventListener("click", async () => {
    document.getElementById("setBusinessName").value = settings.businessName;
    document.getElementById("setPoliteWord").value = settings.politeWord;
    document.getElementById("setDefaultTone").value = settings.defaultTone;
    document.getElementById("setGeminiKey").value = settings.geminiApiKey || "";
    document.getElementById("setSheetsWebAppUrl").value = settings.sheetsWebAppUrl || "";
    document.getElementById("setTuTaPin").value = settings.tutaPin || "1234";
    document.getElementById("setEinkMode").value = settings.theme || "ci-green";
    document.getElementById("setFontScale").value = settings.fontScale || "large";
    document.getElementById("setShowPageBar").checked = settings.showPageBar !== false;
    await refreshGbpStatus();
    if (gbpState.clientId) {
      document.getElementById("setGbpClientId").value = gbpState.clientId;
    }
    settingsDialog.showModal();
  });

  document.getElementById("settingsForm").addEventListener("submit", (e) => {
    e.preventDefault();
    settings.businessName = document.getElementById("setBusinessName").value.trim() || DEFAULT_SETTINGS.businessName;
    settings.politeWord = document.getElementById("setPoliteWord").value;
    settings.defaultTone = document.getElementById("setDefaultTone").value;
    settings.geminiApiKey = document.getElementById("setGeminiKey").value.trim();
    settings.sheetsWebAppUrl = document.getElementById("setSheetsWebAppUrl").value.trim();
    const newPin = document.getElementById("setTuTaPin").value.trim();
    if (newPin) settings.tutaPin = newPin;
    settings.theme = document.getElementById("setEinkMode").value;
    settings.fontScale = document.getElementById("setFontScale").value;
    settings.showPageBar = document.getElementById("setShowPageBar").checked;
    saveSettings();
    settingsDialog.close();
    render();
    showToast("บันทึกการตั้งค่า E-Ink & Agent เรียบร้อยแล้ว");
  });

  // TuTa Responder Role Login / Lock
  const tutaLoginDialog = document.getElementById("tutaLoginDialog");
  const tutaPinInput = document.getElementById("tutaPinInput");
  const tutaPinError = document.getElementById("tutaPinError");

  document.getElementById("btnUnlockTuTa")?.addEventListener("click", () => {
    tutaPinError.classList.add("hidden");
    tutaPinInput.value = "";
    tutaLoginDialog.showModal();
  });

  document.getElementById("tutaLoginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const entered = tutaPinInput.value.trim();
    let authorized = false;

    // ตรวจสอบ PIN กับ Apps Script Server ก่อน (หากเชื่อมต่ออยู่และอัปเดต Code.gs แล้ว)
    const url = (settings.sheetsWebAppUrl || "").trim();
    if (url) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "verify_pin", pin: entered }),
        });
        const data = await res.json();
        if (typeof data.serverPinConfigured === "boolean") {
          authorized = Boolean(data.ok);
        } else {
          // Fallback กรณี Apps Script ยังเป็นเวอร์ชันเก่าที่ยังไม่รองรับ verify_pin
          authorized = entered === (settings.tutaPin || "1234");
        }
      } catch {
        authorized = entered === (settings.tutaPin || "1234");
      }
    } else {
      authorized = entered === (settings.tutaPin || "1234");
    }

    if (authorized) {
      settings.tutaPin = entered;
      saveSettings();
      isTuTaResponder = true;
      localStorage.setItem(ROLE_KEY, "true");
      tutaLoginDialog.close();
      applyRoleUI();
      render();
      showToast("เข้าสู่โหมด TuTa (ผู้มีสิทธิ์ตอบรีวิว) แล้ว");
    } else {
      tutaPinError.classList.remove("hidden");
    }
  });

  document.getElementById("btnLockReadOnly")?.addEventListener("click", () => {
    isTuTaResponder = false;
    localStorage.removeItem(ROLE_KEY);
    applyRoleUI();
    render();
    showToast("สลับกลับเป็นโหมดดูรายงานเท่านั้นแล้ว");
  });

  document.getElementById("btnExportJson").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ settings, reviews }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `TUTA-reviews-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("ดาวน์โหลดไฟล์สำรองข้อมูลแล้ว");
  });

  document.getElementById("btnResetDemo").addEventListener("click", () => {
    if (!confirm("ต้องการรีเซ็ตข้อมูลรีวิวกลับเป็นค่าเริ่มต้นตัวอย่างหรือไม่?")) return;
    reviews = structuredClone(INITIAL_REVIEWS);
    saveReviews();
    settingsDialog.close();
    render();
    showToast("รีเซ็ตข้อมูลตัวอย่างแล้ว");
  });

  document.getElementById("btnToggleTheme").addEventListener("click", () => {
    settings.theme = settings.theme === "eink-mono" ? "ci-green" : "eink-mono";
    saveSettings();
    showToast(
      settings.theme === "eink-mono"
        ? "เปิดโหมด E-Ink ขาว-ดำ คอนทราสต์สูง"
        : "เปิดโหมด Color E-Ink (CI เขียวเข้ม-เหลืองเข้ม)"
    );
  });

  // E-Ink Page-Turn Controls (instant jump, no smooth scroll animation to avoid ghosting)
  document.getElementById("btnPageDown")?.addEventListener("click", () => {
    window.scrollBy({ top: Math.round(window.innerHeight * 0.78), behavior: "instant" });
  });
  document.getElementById("btnPageUp")?.addEventListener("click", () => {
    window.scrollBy({ top: -Math.round(window.innerHeight * 0.78), behavior: "instant" });
  });
  document.getElementById("btnPageTop")?.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "instant" });
  });

  // Close Dialog Buttons & Backdrop Click
  document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const dlg = document.getElementById(btn.dataset.closeDialog);
      if (dlg) dlg.close();
    });
  });

  [approvalDialog, addReviewDialog, settingsDialog].forEach((dlg) => {
    dlg.addEventListener("click", (e) => {
      if (e.target === dlg) dlg.close();
    });
  });

  // Init
  applyTheme();
  applyRoleUI();
  sidebarBusinessNameEl.textContent = settings.businessName;
  defaultModeSelect.addEventListener("change", () => {
    showToast(
      defaultModeSelect.value === "agent"
        ? "ตั้งค่าโหมดแนะนำ: ให้ Agent ช่วยร่างก่อนอนุมัติ"
        : "ตั้งค่าโหมดตอบเองเป็นหลัก"
    );
  });
  render();
  if (settings.sheetsWebAppUrl) {
    syncFromGoogleSheets(false);
  }
  refreshGbpStatus().then(() => {
    if (new URLSearchParams(window.location.search).get("gbp") === "connected") {
      history.replaceState({}, "", "/");
      showToast("เชื่อมต่อบัญชี Google Business Profile สำเร็จแล้ว กำลังค้นหาร้านค้า...");
      fetch("/api/gbp/locations").then(() => refreshGbpStatus().then(syncRealGoogleReviews));
    }
  });
})();
