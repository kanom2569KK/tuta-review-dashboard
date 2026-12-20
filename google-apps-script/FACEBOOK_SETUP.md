# วิธีเชื่อม Facebook Page (Meta Graph API — ฟรี 100%) เข้า TUTAตอบรีวิว

ใช้ดึงคอมเมนต์จริงใต้โพสต์ล่าสุดของเพจ **ตลาดอุดมสุขกบินทร์บุรี** ทุกวันเวลา **09:00 น.** พร้อมติดป้ายพิเศษ **`Facebook (สนใจเช่าแผง!)`** ทันทีเมื่อมีลูกค้าคอมเมนต์ถามเรื่องเช่าแผง/ล็อคว่าง!

---

## ขั้นที่ 1: สร้างแอปใน Meta for Developers (ฟรี)
1. เข้า https://developers.facebook.com/apps/ (ล็อกอินด้วยบัญชี Facebook ที่เป็นแอดมินเพจตลาด)
2. กด **Create App (สร้างแอป)** → เลือก **Other** → **Business** → ตั้งชื่อว่า `TUTA Market Bot`
3. เพิ่ม Product ที่ชื่อว่า **Graph API Explorer** หรือเปิดที่เมนู **Tools → Graph API Explorer**

## ขั้นที่ 2: ขอ `FB_PAGE_ID` และ `FB_PAGE_ACCESS_TOKEN`
1. ใน **Graph API Explorer**:
   * เลือก **App:** `TUTA Market Bot`
   * กด **Add a Permission** และเลือกสิทธิ์ 2 ตัว:
     * `pages_show_list`
     * `pages_read_engagement`
   * กด **Generate Access Token** → ติ๊กเลือกเพจ **ตลาดอุดมสุขกบินทร์บุรี**
2. ในช่องค้นหาด้านบนพิมพ์ `me/accounts` → กด **Submit**:
   * จะได้ **`id`** = **`FB_PAGE_ID`**
   * จะได้ **`access_token`** = **`FB_PAGE_ACCESS_TOKEN`** (แนะนำนำไปกด Extend ใน Access Token Debugger เพื่อให้อยู่ได้นาน 60 วัน หรือแบบถาวร)

## ขั้นที่ 3: นำไปใส่ใน Apps Script (ปลอดภัย 100% ไม่ขึ้น GitHub)
1. เปิด Apps Script: https://script.google.com/u/0/home/projects/1vExe95OYNgConIyUStAzXuOPZEae79Uo_KZmJ46DsRLyCuawxmrIep_f/edit
2. วางโค้ดล่าสุดจาก `google-apps-script/Code.gs` → กด **Save**
3. ไปที่ **การตั้งค่าโครงการ (Project Settings) → พร็อพเพอร์ตี้ของสคริปต์ (Script Properties)** → เพิ่ม 2 ตัว:
   * **`FB_PAGE_ID`** = รหัสเพจที่ได้จากขั้นที่ 2
   * **`FB_PAGE_ACCESS_TOKEN`** = Page Token ที่ได้จากขั้นที่ 2
4. กด **Deploy → Manage deployments → Edit → New version → Deploy**
5. ทดลองรันฟังก์ชัน **`fetchNewFacebookComments`** 1 ครั้ง — คอมเมนต์จริงจากเพจจะไหลเข้า Google Sheet และแดชบอร์ด **TUTAตอบรีวิว** พร้อมร่างคำตอบรอ **TuTa** ตรวจทันทีครับ!
