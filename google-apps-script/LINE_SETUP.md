# วิธีเชื่อม LINE Official Account (ฟรี 200 ข้อความ/เดือน) เข้ากลุ่ม "บ้านคุณอุดมแนวสุข (4)"

ใช้ **LINE Messaging API** ของ LINE เอง ส่งการ์ด **LINE Flex Message** (ภาพปกแผนที่ 3D Isometric) ทุกวันเวลา **09:00 น.** ฟรี 0 บาทตลอดชีพ (วันละ 1 ข้อความ = 30 ข้อความ/เดือน)

---

## ขั้นที่ 1: สร้าง LINE Official Account & เปิด Messaging API (ฟรี)
1. เข้า https://developers.line.biz/console/ ล็อกอินด้วยบัญชี LINE ของคุณ
2. กด **Create a new provider** (ตั้งชื่อเช่น `TUTA`)
3. กด **Create a Messaging API channel**
   * ตั้งชื่อบอท: **`TUTA Marketing Bot`**
   * ตั้งค่ารูปโปรไฟล์ด้วยไอคอน `tuta-icon.png` หรือภาพแผนที่ 3D
4. เข้าแท็บ **Messaging API**:
   * เลื่อนลงล่างสุดตรง **Channel access token (long-lived)** → กด **Issue** → คัดลอก Token เก็บไว้
   * ตรง **Use webhook** → เปิดเป็น **ON**
   * ตรง **Webhook URL** → วางลิงก์ Apps Script Web App ของคุณ:
     `https://script.google.com/macros/s/AKfycbyrc7xSfG2jFY5Lc4GJzSleUDfd5rqt3N7AMzOz0v1RftQFJn98UVqDeTc7uANQ8sq9/exec`
5. เข้า **LINE Official Account Manager** → ตั้งค่าการตอบกลับ:
   * เปิด **Allow bot to join group chats** (อนุญาตให้บอทเข้าร่วมแชทกลุ่ม)

## ขั้นที่ 2: วางโค้ด `Code.gs` เวอร์ชันใหม่ลง Apps Script
1. เปิด Apps Script: https://script.google.com/u/0/home/projects/1vExe95OYNgConIyUStAzXuOPZEae79Uo_KZmJ46DsRLyCuawxmrIep_f/edit
2. วางโค้ดล่าสุดจาก `google-apps-script/Code.gs` → กด **Save**
3. ไปที่ **การตั้งค่าโปรเจกต์ (Project Settings) → Script Properties** → กด **Add script property**:
   * **`LINE_CHANNEL_ACCESS_TOKEN`** = Token ที่ได้จากขั้นที่ 1
4. กด **Deploy → Manage deployments → Edit (ดินสอ) → New version → Deploy** (ใช้ URL เดิมได้เลย!)

## ขั้นที่ 3: เชิญบอทเข้ากลุ่ม "บ้านคุณอุดมแนวสุข (4)" (จับ Group ID อัตโนมัติ!)
1. สแกน QR Code แอดเพื่อนกับ **`TUTA Marketing Bot`**
2. เชิญบอทเข้ากลุ่ม **`บ้านคุณอุดมแนวสุข (4)`**
3. พิมพ์ข้อความในกลุ่มว่า **`เริ่ม`** — บอทจะบันทึก `LINE_GROUP_ID` ลงระบบอัตโนมัติและตอบกลับยืนยันทันที!

## ขั้นที่ 4: ทดสอบส่งการ์ดใบแรก!
* ใน Apps Script เลือกฟังก์ชัน **`testSendLineSummary`** แล้วกด **Run**
* การ์ด **LINE Flex Message** พร้อมภาพปก **แผนที่ 3D Isometric ตลาดอุดมสุขกบินทร์บุรี** จะเด้งเข้ากลุ่ม **`บ้านคุณอุดมแนวสุข (4)`** ทันที และส่งอัตโนมัติทุกเช้าเวลา **09:00 น.** ครับ!
