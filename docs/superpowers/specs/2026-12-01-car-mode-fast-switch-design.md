# Car Mode Fast Switch Design

## Intent

ลดเวลาที่โหมดขึ้นรถค้างอยู่ที่ “กำลังเตรียมเพลง” สำหรับการใช้งานคารารถคนเดียว โดยเตรียมเพลงถัดไปในคิว SureRod Music ตั้งแต่ห้องคาราโอเกะมีเพลงนั้นในคิว และข้ามเพลงกลางของ SureRod Music อัตโนมัติเมื่อโฮสต์กำลังจะเล่นเพลงของห้อง

## Goals

- เพลงถัดไปถูกส่งเข้า SureRod Music ก่อนถึงเวลาสลับเพลง
- โฮสต์สามารถ fast-switch จากเพลงกลางที่ไม่ตรงกับเพลงของห้องได้
- ใช้ proxy origin เดิมของคารารถ ไม่เปิด endpoint ของ SureRod Music เพิ่มสู่ browser โดยตรง
- ปิด fast-switch ได้ด้วย public feature flag เมื่อย้ายไป stream แยกต่อห้อง
- ไม่เปลี่ยนพฤติกรรมภาพ/เสียงของ TV และไม่เปลี่ยนสิทธิ์ควบคุมคิวของห้อง

## Non-goals

- ยังไม่แยก audio stream ต่อห้องในรอบนี้
- ยังไม่เปลี่ยน worker หรือฐานข้อมูลของ SureRod Music
- ยังไม่ทำระบบจัดการหลายห้องพร้อมกันแบบ production-grade

## Constraints and risk

ปัจจุบัน SureRod Music มีคิวและ stream กลางเดียว การ auto-skip จึงเหมาะกับโหมดใช้งานคนเดียวตามที่อนุมัติ และต้องมี flag ปิดได้ก่อนเปิดให้ผู้ใช้หลายห้องในอนาคต

## Approaches

1. **Pre-warm อย่างเดียว** — เปลี่ยนเพลงนุ่มนวลและปลอดภัยกว่า แต่ถ้า stream กลางกำลังเล่นเพลงอื่นจะยังต้องรอเพลงนั้นจบ
2. **Auto-skip อย่างเดียว** — เริ่มเพลงใหม่ได้เร็วสำหรับผู้ใช้คนเดียว แต่เพลงถัดไปอาจยังไม่ถูก queue และเกิดช่วงรออีกครั้ง
3. **Pre-warm + auto-skip (เลือกใช้)** — queue เพลงถัดไปล่วงหน้า และข้ามเพลงกลางเมื่อ host ต้องการเพลงของห้อง ทำให้ตรงกับเป้าหมายตอนนี้ โดยมี flag สำหรับปิดในอนาคต

## Design

- เพิ่ม `NEXT_PUBLIC_VKARA_CAR_MODE_FAST_SWITCH` โดยค่าเริ่มต้นเปิด เพื่อให้ deployment ปัจจุบันใช้งานได้ทันที
- เพิ่ม proxy paths `listeners/heartbeat` และ `votes` ใน music bridge
- ให้ `CarModeAudioPlayer` queue เพลงปัจจุบันและเพลงแรกของ room queue เมื่อ host sync สถานะ
- เมื่อเพลงกลางของ SureRod Music ไม่ตรงกับ `playingNow` ให้ host heartbeat แล้วส่ง skip vote หนึ่งครั้งต่อช่วง cooldown
- reset skip cooldown เมื่อเพลงตรงกันหรือปิด car mode
- เก็บ logic ที่เป็น pure function ใน `car-mode-music.ts` และทดสอบด้วย unit tests

## Future upgrade

เปลี่ยน music bridge ให้รับ `carSessionId`/`roomId` และแยกคิวกับ stream ต่อ session โดยคง interface ของ `CarModeAudioPlayer` เดิม แล้วปิด fast-switch ของคิวกลางด้วย feature flag
