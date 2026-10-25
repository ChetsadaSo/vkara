# Browser-local singing score MVP

**Status:** Implemented and deployed in `kararod-159c271`; exact reference catalog remains disabled

## Intent

ให้ผู้ร้องใช้มือถือเป็นไมค์และดูคะแนนได้ โดยไม่ต้องใช้ AI, ไม่อัปโหลดเสียง,
และไม่ทำให้การเล่น YouTube/ห้องคาราโอเกะเดิมสะดุด

## Goals

- เปิดใช้คะแนนจากหน้า Settings ของมือถือเมื่อผู้ร้องกดเริ่มเอง
- วิเคราะห์ pitch และ timing ใน browser ด้วย Web Audio ที่มีอยู่แล้ว
- แสดงคะแนนรวม, ความคงที่ของเสียง และช่วงที่ร้องหลังร้องจบ
- ใช้ reference melody ที่ตรวจสอบสิทธิ์แล้วเมื่อมีข้อมูล; เพลงทั่วไปใช้ basic performance fallback
- เก็บสถิติว่าเพลงใดถูกเปิดร้องบ่อยเพื่อทำเพลงแนะนำในงานถัดไปเป็นงานถัดไป โดยไม่เก็บเสียง

## Non-goals

- ไม่ใช้ AI หรือ server-side audio processing
- ไม่บันทึกหรือส่ง microphone audio ไป Oracle
- ไม่แยกเสียงร้องออกจาก YouTube Embed
- ยังไม่ทำ leaderboard หรือแชร์คะแนนข้ามห้องใน MVP
- ระบบเสียงทางไกล WebRTC เป็นงานแยกจากระบบคะแนน

## Existing components to reuse

- `packages/singing-score`: schema และ scoring math แบบ pure
- `apps/web/src/lib/pitch-detection.ts`: autocorrelation pitch detector
- `apps/web/src/hooks/use-singing-score.ts`: microphone lifecycle และ cleanup
- `apps/web/src/components/settings/singing-score-panel.tsx`: UI Start/Stop/result
- `apps/api/src/modules/singing-score`: private reference lookup ที่มี feature flag
- `play-attribution` และ PostgreSQL user-data: จุดบันทึกเพลงที่เริ่มเล่น

## Approaches considered

1. **Browser-local score with reference-first/fallback modes — selected.** ใช้โค้ดที่มีอยู่,
   เบาและรักษาความเป็นส่วนตัว; exact melody accuracy ใช้เฉพาะ catalog ที่อนุมัติ ส่วนเพลงทั่วไปได้คะแนนพื้นฐานทันที
2. **AI/server scoring — not selected.** เพิ่มค่าใช้จ่าย, latency และความเสี่ยงด้าน
   ข้อมูลเสียง โดยไม่จำเป็นสำหรับคะแนน MVP
3. **สร้าง reference จาก YouTube อัตโนมัติ — not selected.** เข้าถึงเสียงจาก
   cross-origin iframe ไม่ได้ และมีประเด็นสิทธิ์ในการดึง/แปลงสื่อ

## Product decisions proposed

- แสดงคะแนนหลักบนมือถือของคนร้องก่อน; TV ไม่ต้องรับเสียงหรือคะแนนใน MVP
- ขอ microphone permission หลังผู้ร้องกด `เริ่มให้คะแนน` เท่านั้น
- เพลงไม่มี reference แสดง `ใช้คะแนนพื้นฐานได้ทันที`; วัดความคงที่ของเสียงและ coverage
  ไม่อ้างว่าเป็นความแม่นของเมโลดี้ และเล่นเพลงต่อได้ปกติ
- Reference catalog อยู่นอก public/static directory และเปิดด้วย API/web feature flags
- สถิติเพลงยอดนิยมใช้ event ตอนเพลงเริ่มเล่น นับแบบไม่เก็บชื่อบุคคลหรือเสียง

## Vocal separation decision

YouTube Embed ไม่สามารถส่ง audio เข้า Web Audio ของเราเพื่อแยกเสียงร้องได้
เพราะเป็น cross-origin iframe. Browser DSP แบบตัดเสียงกลางซ้าย/ขวาทำได้เฉพาะ
ไฟล์ที่เราเข้าถึงเองและคุณภาพไม่แน่นอน. Demucs ที่มีอยู่เหมาะกับไฟล์ MP3/WAV/FLAC
ที่ผู้ใช้มีสิทธิ์และอัปโหลดเอง แต่ยังไม่เปิดบน Oracle เพราะหนักและไม่ใช่ส่วนของ MVP นี้

## Acceptance criteria

- เปิด flag แล้วมือถือเห็นแผงคะแนน; ปิด flag แล้ว UI/API ไม่กระทบระบบเดิม
- เพลงที่มี reference เริ่ม/หยุดไมค์และคืนคะแนน finite ได้
- ปฏิเสธสิทธิ์ไมค์หรือ refresh แล้ว stream/audio context ถูกปิด
- เพลงที่ไม่มี reference ใช้ fallback ได้เมื่อเพลงกำลังเล่นและมี duration; ไม่ขอสิทธิ์ไมค์จนกดเริ่ม
  และไม่ทำให้ playback เสีย
- มี test สำหรับ reference, pitch/timing score, permission failure และ feature flag
- Production เปิดเฉพาะ web fallback; API/catalog และ vocal worker ยังคงปิดจนกว่าจะมี
  reference melody ที่อนุมัติและทดสอบบนมือถือจริง

## Release note

Implementation and Oracle deployment are complete. The production release keeps the
API reference catalog, AI vocal separation, remote WebRTC audio, and popularity
aggregation deferred.
