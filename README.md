# 🇨🇳 Shanghai Trip 2026 · แผนเที่ยวเซี่ยงไฮ้

เว็บแอปพลิเคชันสำหรับวางแผนและจัดการทริปเที่ยวเซี่ยงไฮ้ 16–20 ธันวาคม 2026

## ✨ คุณสมบัติเด่น
- ✈️ **เที่ยวบิน & ที่พัก:** ตารางบินไป-กลับ (FM842 / MU547), ข้อมูลโรงแรมพร้อมชื่อภาษาจีน
- 🗓️ **ไทม์ไลน์รายวัน (Day 1 - 5):** กิจกรรมพร้อมเวลา, โน้ตการเดินทาง, พิกัด Amap, ลิงก์รีวิว TikTok
- 🇨🇳 **ชื่อภาษาจีน & ปุ่มคัดลอก (📋 คัดลอก):** มีชื่อจีนทุกสถานที่ กดคลิกเดียวเพื่อนำไปค้นหาใน Amap หรือเรียก Didi
- ✏️ **แก้ไขข้อมูลได้ผ่านหน้าเว็บ:** ปรับเวลา, เพิ่ม/ลบ/ย้ายกิจกรรม, สลับวัน หรือย้ายไปไอเดียสำรอง
- 💰 **คำนวณงบ & ค่าใช้จ่าย:** บันทึกค่าใช้จ่ายระหว่างทริป (หยวน/บาท) และสรุปยอดค่าใช้จ่าย
- ☁️ **ซิงค์ข้อมูลร่วมกัน:** เมื่อเปิดผ่านเซิร์ฟเวอร์ การแก้ไขจะบันทึกรวมกันที่ `trip.json` แบบเรียลไทม์

## 🚀 วิธีเปิดใช้งานภายในเครื่อง (Local)
```bash
# รันเซิร์ฟเวอร์
python3 server.py 8000
```
เปิดเบราว์เซอร์ไปที่ `http://localhost:8000`

## ☁️ วิธี Deploy ขึ้น Render.com (ฟรี)
1. สมัครใช้งานที่ [render.com](https://render.com)
2. กด **New +** -> **Web Service**
3. เชื่อมต่อกับ Repository นี้
4. ตั้งค่า:
   - **Environment:** `Python 3`
   - **Start Command:** `python3 server.py`
5. กด **Deploy Web Service**

## ⚙️ Environment Variables (ตั้งใน Render → Environment)
| ชื่อ | ค่า | ใช้ทำอะไร |
|---|---|---|
| `TRIP_PASSWORD` | รหัสผ่านของทริป | เปิดหน้า Login (ไม่ตั้ง = ไม่ต้องใส่รหัส) |
| `GITHUB_TOKEN` | Fine-grained token | เก็บข้อมูลถาวรบน GitHub (ไม่ตั้ง = เก็บในไฟล์ ซึ่งหายเมื่อ Render deploy/พักเครื่อง) |
| `GITHUB_REPO` | `whachiragorn/trip-planner` | repo ที่ใช้เก็บข้อมูล |
| `GITHUB_BRANCH` | `data` (ค่าเริ่มต้น) | branch ที่เก็บ `trip.json` แยกจาก `main` เพื่อไม่ให้ Render deploy ทุกครั้งที่แก้ |

### สร้าง GitHub token
1. GitHub → Settings → Developer settings → **Fine-grained tokens** → Generate new token
2. Repository access: **Only select repositories** → `trip-planner`
3. Permissions → Repository permissions → **Contents: Read and write**
4. คัดลอก token ไปใส่ `GITHUB_TOKEN` ใน Render

การแก้ไขบนเว็บจะถูกรวมเป็น commit ทุก ~3 วินาทีหลังแก้ล่าสุด ไปที่ branch `data` (ดูประวัติ/ย้อนกลับได้ใน GitHub)
ตรวจสถานะได้ที่ `/api/status`
