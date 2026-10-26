# TV-owned singing score design

**Date:** 2026-10-26
**Status:** Proposed
**Decision owner:** SureRod product owner

## Goal

ย้ายการให้คะแนนร้องเพลงจากอุปกรณ์รีโมตไปเป็นความรับผิดชอบของหน้า TV ในห้อง
คาราโอเกะ เพื่อให้ไมโครโฟน/อุปกรณ์รับเสียงอยู่ฝั่งเดียวกับหน้าจอและระบบเสียง
คะแนนหลักคำนวณในเบราว์เซอร์ TV และแสดงผลบน TV โดยไม่ส่งเสียงร้องไป Oracle

มือถือยังทำหน้าที่ค้นหาเพลง เพิ่ม/จัดคิว และควบคุมการเล่นเหมือนเดิมเท่านั้น
การเปิดไมค์และเริ่ม/หยุดคะแนนจะทำจาก TV เท่านั้น

## Existing behavior

- `SingingScorePanel` อยู่ใน device settings ของหน้ารีโมต
- `useSingingScore` ใช้ `getUserMedia` และ Web Audio ในอุปกรณ์ที่กด Start
- `@vkara/singing-score` มีทั้ง reference score และ basic performance fallback
- TV route เข้าห้องด้วย `isTvClient: true`, มี WebSocket และ player lifecycle อยู่แล้ว
- YouTube เป็น cross-origin iframe จึงไม่สามารถนำเสียงวิดีโอเข้า Web Audio เพื่อแยกเสียงร้องได้

## Decision

ใช้ **TV-local scoring + ephemeral room score events**:

1. TV เป็นอุปกรณ์เดียวที่ขอ microphone permission, เก็บ pitch samples ใน memory และเรียก scorer
2. TV ส่งผ่าน WebSocket เฉพาะ lifecycle/status และผลคะแนนที่เป็นตัวเลข ไม่ส่ง raw audio หรือ pitch samples
3. Server ออก capability แบบผูกกับ WebSocket session ของ TV และรับ score event เฉพาะ connection/participant ที่ผ่าน capability นี้ ตรวจสอบห้องและ `videoId` ปัจจุบัน แล้ว broadcast ผลแบบชั่วคราวให้สมาชิก
4. TV แสดงปุ่มเริ่ม/หยุดและผลคะแนนหลักในแผง TV settings; ไม่เพิ่มปุ่มซ้อนบน video controls bar
5. รีโมตไม่แสดงปุ่มเริ่มคะแนนและไม่ขอไมโครโฟน อาจแสดงสถานะว่า TV กำลังให้คะแนน/คะแนนล่าสุดของเพลงนั้นได้ในภายหลัง แต่ไม่ใช่ตัวควบคุม
6. score event ไม่ถูกเก็บใน Redis/PostgreSQL และไม่ถูกกู้คืนหลัง TV refresh; room playback และ queue ไม่ขึ้นกับ score

## User flow

### TV

1. เปิดห้องบน `/th/tv` และมีเพลงกำลังเล่น
2. เปิดแผงการตั้งค่า TV แล้วเห็นส่วน `คะแนนร้องเพลง`
3. กด `เริ่มให้คะแนน`; browser ของ TV จึงขอสิทธิ์ไมโครโฟน
4. เมื่อได้ไมค์แล้ว TV แสดงสถานะ `กำลังฟังเสียง...` และส่งสถานะ recording ให้สมาชิกในห้อง
5. กด `จบและดูคะแนน` หรือปล่อยให้เพลงหยุด/เปลี่ยนเพลง ระบบหยุด tracks และ AudioContext แล้วคำนวณผล
6. TV แสดง overall, vocal stability/pitch accuracy, coverage/timing และคำอธิบายว่าเป็น basic performance score หากไม่มี reference
7. เมื่อเพลงเปลี่ยน, ห้องออก, TV refresh, playback pause หรือ component unmount ต้องหยุด capture และล้าง samples

### Mobile remote

- ไม่มีปุ่ม Start/Stop คะแนนและไม่ขอ microphone permission
- ค้นหาเพลง, เพิ่มคิว, จัดคิว, play/pause/next ได้เหมือนเดิม
- ถ้ารับ event จาก TV ให้แสดงเพียงสถานะ/ผลแบบ read-only ในภายหลัง โดยต้องทิ้ง event ที่ `videoId` ไม่ตรงกับเพลงปัจจุบัน

## Transport contract

เพิ่ม client message สำหรับผลจาก TV:

```ts
{
  type: 'publishSingingScore',
  videoId: string,
  playbackRevision: number,
  tvScoreCapability: string,
  status: 'recording' | 'completed' | 'idle' | 'error',
  result?: SingingScoreSummary,
  error?: 'microphone_denied' | 'microphone_unsupported'
}
```

เพิ่ม server message ที่ broadcast ในห้อง:

```ts
{
  type: 'singingScoreUpdated',
  videoId: string,
  status: 'recording' | 'completed' | 'idle' | 'error',
  result?: SingingScoreSummary,
  error?: 'microphone_denied' | 'microphone_unsupported'
}
```

`SingingScoreSummary` เป็น DTO ที่มีเฉพาะค่าที่ bounded และ finite:

- `mode`: `reference | performance`
- `overall`, `pitchAccuracy`, `timingAccuracy`: 0–100
- `coveredDurationMs`, `durationMs`: 0 ถึง configured duration bound
- `matchedNotes`, `totalNotes`: non-negative integers; ใช้เฉพาะ reference mode

Server validation:

- ต้องอยู่ในห้อง
- ต้องมาจาก participant/connection ที่ `isTvConnection === true`
- ต้องมี `tvScoreCapability` ตรงกับ capability ที่ server ออกให้ connection นั้น
- `videoId` ต้องตรงกับ `room.playingNow.id` ยกเว้น `idle` ที่ส่งตอนกำลังล้าง state
- `playbackRevision` ต้องตรงกับ session ของการเล่นปัจจุบัน เพื่อกัน replay/late event ของเพลงเดิม
- reject payload ที่มีค่า NaN, Infinity, เกิน bounds หรือ result ไม่สอดคล้องกับ mode
- ไม่ persist event และไม่ให้ event เปลี่ยน room playback state

## Component and state boundaries

- คง `useSingingScore` เป็น engine lifecycle เดิมและ reuse บน TV
- แยก `TvSingingScorePanel` เป็น UI adapter สำหรับ TV settings/spatial focus
- ย้าย `SingingScorePanel` ออกจาก `DeviceSettingsSection` เพื่อไม่ให้รีโมตเปิดไมค์
- เพิ่ม helper บริสุทธิ์สำหรับ `SingingScoreSummary`/transport validation และ session eligibility เพื่อทดสอบโดยไม่ต้อง mock browser audio
- TV panel จะใช้ current `playingNow`, `currentTime`, duration และ feature flag จาก store
- `NEXT_PUBLIC_VKARA_SINGING_SCORE=false` ยังคงซ่อนส่วนนี้ทั้ง TV และรีโมต; เมื่อเปิด flag แล้วจึงแสดงเฉพาะ TV
- API reference lookup ย้ายไปเรียกจาก TV panel; หากไม่มี reference ใช้ performance fallback ที่ติดป้ายชัดเจน

## UI placement

วางส่วนคะแนนใน TV settings rail ที่มี spatial focus อยู่แล้ว ไม่วางทับมุม QR,
playlist หรือ video controls bar ซึ่งเคยมีปัญหาปุ่มซ้อนกัน:

- heading + สถานะห้อง/เพลงที่กำลังเล่น
- ปุ่ม focusable `เริ่มให้คะแนน` หรือ `จบและดูคะแนน`
- สถานะไมค์/ข้อผิดพลาด
- result card ที่มีตัวเลขใหญ่ อ่านได้จากระยะไกล
- ไม่เพิ่มปุ่มเปิดคิวหรือปุ่มลอยใหม่ใน player chrome

เมื่อปิด settings แล้ว ผลล่าสุดยังคงอยู่ใน TV state สำหรับเปิดดูซ้ำจนกว่าเพลงจะเปลี่ยน
หรือ TV reload; ไม่มี overlay ใหม่ใน MVP เพื่อลดความเสี่ยงชนกับ QR/fullscreen/playlist

## Privacy and failure behavior

- ไม่ใช้ `MediaRecorder`, ไม่อัปโหลดเสียง, ไม่เก็บไฟล์เสียง และไม่ส่ง pitch samples
- `getUserMedia` เริ่มหลังผู้ใช้กด Start เท่านั้น
- ปฏิเสธไมค์/เบราว์เซอร์ไม่รองรับ: แสดงข้อความบน TV, ส่ง error status แบบไม่มีเสียง และ playback ต้องเล่นต่อ
- score failure ห้ามหยุด queue, WebSocket, YouTube player หรือ auto-next
- samples มีเพดานตามที่ hook กำหนด และถูกล้างเมื่อจบ session
- browser permission เป็นสิทธิ์ของอุปกรณ์ TV; ไม่พยายามขอจากมือถือผ่าน WebSocket

## Testing strategy

1. **RED/GREEN pure tests**
   - session start อนุญาตเฉพาะ TV + feature flag + playing video
   - summary normalization ปฏิเสธค่าที่ไม่ finite/เกิน bounds
   - event ทิ้งเมื่อ `videoId` เก่า หรือ source ไม่ใช่ TV
2. **WebSocket/schema tests**
   - validator รับ payload ที่ถูกต้องและปฏิเสธ payload เสียง/ค่าผิด
   - room service broadcast ได้เฉพาะ TV connection และไม่ mutate room playback
3. **TV panel tests**
   - TV แสดง Start/Stop และ result; remote ไม่ mount score panel
   - pause, track change, error และ unmount เรียก cleanup
4. **Regression checks**
   - existing singing-score package tests
   - full `bun run ci`, typecheck, lint, build และ `git diff --check`
   - browser QA: TV start/deny/stop, remote queue control during scoring, next song cleanup, refresh, WebSocket reconnect

## Non-goals

- server-side/AI scoring หรือ vocal separation
- ส่งเสียงร้องระหว่างสมาชิกแบบ WebRTC
- leaderboard หรือประวัติคะแนนถาวร
- ให้มือถือเลือกว่าจะใช้ไมค์ของตัวเอง
- เปลี่ยนระบบ queue, playback, QR, fullscreen หรือ playlist

## Rollback

Feature flag ปิดได้ทันทีโดยไม่แตะ room data:

```dotenv
NEXT_PUBLIC_VKARA_SINGING_SCORE=false
```

หากต้อง rollback code ให้ใช้ image/commit ก่อนหน้า โดยไม่ลบ Redis/PostgreSQL volume
และตรวจ health, room join, queue, WebSocket และ YouTube playback ตาม release checklist เดิม
