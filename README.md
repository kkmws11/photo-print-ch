# Photo Booth

เว็บตู้ถ่ายภาพสำหรับงานอีเวนต์ ผู้ร่วมงานถ่ายและจัดภาพจากหน้าบูธ แล้วเปิดลิงก์หรือ QR Code บนมือถือเพื่อดูและดาวน์โหลดภาพได้ เจ้าหน้าที่จัดการคำขอพิมพ์จากคิวส่วนกลางได้

แอปทำงานบนเครื่องของผู้จัดงาน ใช้ SQLite เก็บข้อมูล และเก็บภาพไว้ในโฟลเดอร์ข้อมูลภายในเครื่อง

## ความสามารถหลัก

- ถ่ายภาพผ่านกล้อง เลือกเลย์เอาต์ ตั้งเวลานับถอยหลัง และถ่ายซ้ำได้
- ปรับพื้นหลังและจัดองค์ประกอบภาพก่อนบันทึก
- สร้างหน้าสำหรับแชร์ภาพให้แขกผ่านลิงก์หรือ QR Code พร้อมดาวน์โหลดภาพทั้งหมดเป็น ZIP
- รองรับไฟล์ GIF และวิดีโอจากบูธ
- มีหน้าคิวพิมพ์สำหรับเจ้าหน้าที่ และหน้าตั้งค่าระบบที่ป้องกันด้วยรหัสผู้ดูแล
- เลือกเปิดคำขอพิมพ์และการส่งลิงก์ทางอีเมลได้

## ความต้องการ

- Node.js 22 ขึ้นไป
- npm 9 ขึ้นไป

## เริ่มใช้งานในเครื่อง

ติดตั้ง dependencies และสร้างไฟล์ตั้งค่าจากตัวอย่าง:

```bash
npm install
cp .env.example .env
```

บน Windows PowerShell ใช้คำสั่งนี้แทน `cp`:

```powershell
Copy-Item .env.example .env
```

เปิด `.env` แล้วกำหนด `LOCAL_ADMIN_KEY` ให้เป็นค่าสุ่มที่ไม่ซ้ำและยาวอย่างน้อย 16 ตัวอักษร จากนั้นเริ่มเซิร์ฟเวอร์และเว็บ:

```bash
npm run dev
```

เปิด `http://localhost:3000` จากเครื่องเดียวกับที่รันแอป ระหว่างพัฒนา Vite ให้บริการหน้าเว็บที่พอร์ต 3000 และส่งต่อ API ไปยังเซิร์ฟเวอร์ที่พอร์ต 3001

## ตั้งค่าสำหรับบูธและการแชร์

แก้ค่าใน `.env` ก่อนเปิดให้แขกใช้งาน:

| ตัวแปร | ใช้สำหรับ |
| --- | --- |
| `LOCAL_ADMIN_KEY` | รหัสเข้า Settings และเครื่องมือสำหรับเจ้าหน้าที่ ต้องตั้งก่อนเริ่มเซิร์ฟเวอร์ |
| `PUBLIC_BASE_URL` | URL ที่แขกเข้าถึงได้จริง ใช้สร้างลิงก์แชร์และ QR Code เช่น `http://192.168.1.20:3000` |
| `DATA_DIR` | ที่เก็บฐานข้อมูลและไฟล์ภาพ ค่าเริ่มต้นคือ `./data` |
| `HOST`, `PORT` | ที่อยู่และพอร์ตของเซิร์ฟเวอร์ ค่าเริ่มต้นคือ `0.0.0.0:3000` |
| `TRUST_PROXY` | ตั้งเป็น `1` เมื่อแอปอยู่หลัง reverse proxy ที่เชื่อถือได้เท่านั้น |
| `TLS_CERT_PATH`, `TLS_KEY_PATH` | ใบรับรองและ private key สำหรับเปิด HTTPS ในตัว ต้องกำหนดทั้งคู่หรือเว้นว่างทั้งคู่ |
| `RESEND_API_KEY`, `EMAIL_FROM` | ตั้งค่าเสริมสำหรับส่งลิงก์ทางอีเมลผ่าน Resend |

ค่าเริ่มต้นของงาน เช่น ชื่องาน เลย์เอาต์ พื้นหลัง และระยะเวลาเก็บภาพ กำหนดไว้ใน `config.json` และปรับค่าการใช้งานเพิ่มเติมได้จากหน้า `/settings`

การเปิดกล้องจากอุปกรณ์อื่นในเครือข่ายต้องใช้ HTTPS; เบราว์เซอร์อนุญาตกล้องบน `localhost` โดยไม่ใช้ HTTPS สำหรับการพัฒนาใน LAN ให้ตั้ง `BOOTH_ALLOWED_HOSTS` ตามคำแนะนำใน [คู่มือ Deploy](docs/DEPLOYMENT.md)

## เปิดให้เข้าจากอินเทอร์เน็ตด้วย Cloudflare Tunnel

แนะนำให้ใช้ Cloudflare Tunnel เมื่อต้องการให้แขกเปิดบูธหรือหน้ารูปที่แชร์จากเครือข่ายมือถือ โดยไม่ต้องเปิดพอร์ตขาเข้าที่เราเตอร์ ใช้โดเมนที่จัดการผ่าน Cloudflare และติดตั้ง `cloudflared` บนเครื่องเดียวกับแอปตาม [คู่มือเริ่มต้น Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/get-started/)

1. ตั้งค่า `.env` สำหรับ URL สาธารณะ โดยใช้ hostname ที่จะผูกกับ Tunnel:

   ```dotenv
   PUBLIC_BASE_URL=https://booth.example.com
   TRUST_PROXY=1
   ```

   เปลี่ยน `booth.example.com` เป็นโดเมนของคุณ และใช้ `TRUST_PROXY=1` เมื่อแอปอยู่หลัง Cloudflare Tunnel ซึ่งเป็น reverse proxy ที่คุณควบคุม
2. สร้าง Tunnel ใน Cloudflare Dashboard ที่ **Networking > Tunnels** แล้วเพิ่ม **Published application route** โดยกำหนด hostname เป็น `booth.example.com` และ Service URL เป็น `http://localhost:3000` (หรือพอร์ตที่ตั้งไว้ใน `PORT`) ดู [วิธี publish แอปผ่าน Tunnel](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/get-started/)
3. รันแอปแบบ production บนเครื่องบูธ:

   ```bash
   npm run build
   npm start
   ```

   จากนั้นให้ `cloudflared` ทำงานและเชื่อมต่อ Tunnel ค้างไว้ แขกจะเข้าผ่าน `https://booth.example.com`; ไม่ต้องตั้ง `TLS_CERT_PATH`/`TLS_KEY_PATH` ในแอปเมื่อ HTTPS จบการเชื่อมต่อที่ Cloudflare
4. เปิด URL สาธารณะจากมือถือและลองถ่ายภาพกับสแกน QR Code ตรวจสอบว่า `PUBLIC_BASE_URL` ตรงกับ hostname นี้ เพื่อให้ลิงก์แชร์และ QR ชี้กลับมาที่อยู่สาธารณะที่ถูกต้อง

Tunnel ทำให้ hostname เข้าถึงได้จากอินเทอร์เน็ต ให้ตั้ง `LOCAL_ADMIN_KEY` ที่คาดเดายากและไม่เปิดเผยแก่แขก หากต้องการจำกัดการเข้าถึงหน้าเจ้าหน้าที่ด้วย Cloudflare Access ให้วางนโยบายโดยยังอนุญาตหน้า `/booth` และ `/p/:token` ที่แขกต้องใช้

## หน้าต่าง ๆ

- `/` — หน้าเริ่มต้นและเปิดโหมดบูธ
- `/booth` — ขั้นตอนถ่ายภาพและจัดภาพ
- `/p/:token` — หน้ารับชมและดาวน์โหลดภาพของแขก
- `/staff` — คิวคำขอพิมพ์และเครื่องมือเจ้าหน้าที่
- `/settings` — ตั้งค่าบูธและระบบ ต้องใช้ `LOCAL_ADMIN_KEY`

## คำสั่งที่ใช้บ่อย

```bash
npm run dev          # เริ่ม server และ web สำหรับพัฒนา
npm run build        # build shared package, server และ web
npm start            # เริ่มใช้งานจาก build
npm test             # รันทดสอบของ server และ web
npm run typecheck    # ตรวจ TypeScript
```

## ข้อมูลและการสำรอง

ข้อมูลทั้งหมดอยู่ใต้ `DATA_DIR` โดยปกติคือ `data/` รวมฐานข้อมูล `photo-booth.db` และไฟล์ภาพใน `sessions/` ควรสำรองทั้งโฟลเดอร์นี้เป็นประจำ และตรวจสอบว่าแอปมีสิทธิ์เขียนไฟล์ได้

เมื่อติดตั้งเวอร์ชันใหม่ ฐานข้อมูลจะอัปเดต schema ผ่าน migrations ตอนเริ่มระบบ หากย้ายข้อมูลจากเวอร์ชันเก่า ให้ดูคำสั่ง `npm run storage:migrate` และข้อควรระวังใน [คู่มือแก้ปัญหา](docs/TROUBLESHOOTING.md)

## โครงสร้างโปรเจกต์

- `apps/web` — เว็บแอป React และ Vite
- `apps/server` — Express API, SQLite, จัดเก็บไฟล์และสร้าง ZIP
- `packages/shared` — types และ configuration ที่ใช้ร่วมกัน
- `database` — schema และ migrations
- `assets` — แค็ตตาล็อกเลย์เอาต์และไฟล์ประกอบ
- `docs` — เอกสาร API, architecture, deployment และ troubleshooting

อ่านเพิ่มเติม: [Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Deployment](docs/DEPLOYMENT.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Attribution](docs/ATTRIBUTION.md)
