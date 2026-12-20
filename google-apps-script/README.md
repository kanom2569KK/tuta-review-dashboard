# วิธีติดตั้งระบบอัตโนมัติ Google 100% (Gmail → Google Sheets → TUTAตอบรีวิว)

**ฟรี 0 บาทตลอดชีพ** ใช้บริการของ Google ล้วน ไม่ต้องง้อ Make.com และไม่ต้องรอ Google อนุมัติ GBP API ครับ

## ขั้นที่ 1: เปิด Google Sheet ฐานข้อมูล
* เปิดไฟล์ **`TUTAตอบรีวิว - ฐานข้อมูลรีวิว`** ในโฟลเดอร์ Google Drive `TUTAตอบรีวิว`
  * ลิงก์: https://docs.google.com/spreadsheets/d/1kTW_fIQFCNnSFl_ROw86x2M7vVjWU0JF7ih0QABeP1s/edit

## ขั้นที่ 2: วางโค้ด Google Apps Script
1. ในหน้า Google Sheet กดเมนูด้านบน **ส่วนขยาย (Extensions) → Apps Script**
2. ลบโค้ดเดิมทิ้งทั้งหมด แล้วคัดลอกโค้ดทั้งหมดจากไฟล์ `Code.gs` ไปวาง
3. กด **บันทึก (Save)**

## ขั้นที่ 3: ตั้งเวลาดึงรีวิวอัตโนมัติ (ทุกวัน เวลา 09:00 น.)
1. ในหน้า Apps Script เลือกฟังก์ชัน **`setupDaily9amTrigger`** ด้านบน
2. กดปุ่ม **Run (เรียกใช้)** → กดอนุญาตสิทธิ์เข้าถึง Gmail & Sheets ครั้งเดียว
3. จากนี้ทุกวันเวลา **09:00 น.** ระบบจะเช็กอีเมลรีวิวใหม่ใน Gmail แล้วนำมาลง Google Sheet พร้อมร่างคำตอบรอคุณตรวจสอบวันละ 1 ครั้งครับ!

## ขั้นที่ 4: เปิด Web App URL เพื่อเชื่อมกับแดชบอร์ด TUTAตอบรีวิว
1. กดปุ่ม **ทำให้ใช้งานได้ (Deploy) → การทำให้ใช้งานได้รายการใหม่ (New deployment)**
2. เลือกประเภทเป็น **เว็บแอป (Web app)**
   * ดำเนินการในฐานะ (Execute as): **ฉัน (Me)**
   * ผู้ที่มีสิทธิ์เข้าถึง (Who has access): **ทุกคน (Anyone)**
3. กด **Deploy** แล้วคัดลอก **Web app URL** (`https://script.google.com/macros/s/.../exec`)
4. เปิดแดชบอร์ด **TUTAตอบรีวิว** (บนคอม หรือบน **E-Ink Reader Android**) → กด **ตั้งค่า E-Ink & Agent** → วาง **Apps Script Web App URL** → กด **ซิงก์กับ Google Sheets** ได้เลยครับ!

## (สำคัญ) ตั้งรหัสผ่านฝั่ง Server (`TUTA_ADMIN_PIN`) เพื่อป้องกันคนนอกแก้ไขข้อมูล
* ใน Apps Script ไปที่ **การตั้งค่าโปรเจกต์ (Project Settings) → Script Properties**
* เพิ่มตัวแปร **`TUTA_ADMIN_PIN`** = รหัส PIN ส่วนตัวของ TuTa (แนะนำตั้งเป็นตัวเลข 6 หลักขึ้นไป ไม่ใช้ `1234`)
* *(เสริม)* หากเชื่อมกลุ่ม LINE เรียบร้อยแล้ว สามารถเพิ่ม **`LOCK_LINE_GROUP_ID`** = `true` เพื่อล็อกไม่ให้แชทอื่นมาเปลี่ยนกลุ่มปลายทาง
* กด **Deploy → Manage deployments → Edit → New version → Deploy**
* หากต้องการล้างข้อมูลตัวอย่าง (`Sample`), อีเมลการตลาด และ URL ดิบที่ค้างอยู่ใน Sheet:
  * กดรันฟังก์ชัน **`cleanupInvalidRows`** ใน Apps Script 1 ครั้ง หรือกดปุ่ม **"ล้างข้อมูล Sample/ขยะ ใน Sheets"** ในหน้าตั้งค่าของแดชบอร์ด (โหมด TuTa Admin)

## (เสริม) อยากให้ Gemini AI ร่างคำตอบเฉพาะเจาะจงยิ่งขึ้น
* ใน Apps Script ไปที่ **การตั้งค่าโปรเจกต์ (Project Settings) → Script Properties**
* เพิ่มตัวแปร `GEMINI_API_KEY` = คีย์จาก Google AI Studio (ฟรีเทียร์)
* ระบบจะใช้ Gemini ร่างคำตอบให้อัตโนมัติทันที (และถ้าไม่ใส่ก็จะใช้ Smart Agent ในตัวฟรี 100%)
