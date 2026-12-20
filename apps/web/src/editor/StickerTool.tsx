import { useState } from 'react';
import { useBoothStore } from '../booth/store';
import {
  MAX_STICKERS,
  STICKER_CATEGORIES,
  stickerById,
  stickerSvgUrl,
  stickersInCategory,
  type StickerCategoryId
} from './stickers';

/**
 * Sticker picker only.
 *
 * Tapping a sticker drops it straight onto the sheet (the store fans fresh
 * placements out so several taps do not stack in one pile) and selects it.
 * Resizing and rotating happen by dragging the selection-box handles on the
 * preview; small tap-only buttons (done, delete, duplicate, flip) sit just
 * outside the box corners - never in this panel.
 * The Christmas preset dresses the whole sheet in one tap.
 */
export function StickerTool() {
  const stickers = useBoothStore(state => state.stickers);
  const stickerHistory = useBoothStore(state => state.stickerHistory);
  const addSticker = useBoothStore(state => state.addSticker);
  const clearStickers = useBoothStore(state => state.clearStickers);
  const undoStickers = useBoothStore(state => state.undoStickers);
  const applyChristmasPreset = useBoothStore(state => state.applyChristmasPreset);

  const [category, setCategory] = useState<StickerCategoryId>('christmas');
  const atLimit = stickers.length >= MAX_STICKERS;

  return (
    <>
      <div className="pb-editor__section-head pb-editor__section-head--with-sub">
        <div>
          <span className="pb-editor__section-title">สติกเกอร์</span>
          <span className="pb-editor__section-sub">แตะเพื่อวาง · ลากมุมขยาย · ลากจุดบนหมุน</span>
        </div>
        <div className="pb-sticker__head-actions">
          <button
            type="button"
            className="pb-sticker__undo-btn"
            onClick={undoStickers}
            disabled={!stickerHistory.length}
            aria-label="ย้อนกลับการแก้ไขสติกเกอร์"
            title="ย้อนกลับ"
          >
            ↩ ย้อนกลับ
          </button>
          <button
            type="button"
            className="pb-sticker__undo-btn"
            onClick={clearStickers}
            disabled={!stickers.length}
            aria-label="ลบสติกเกอร์ทั้งหมด"
            title="ลบทั้งหมด"
          >
            ลบทั้งหมด
          </button>
        </div>
      </div>

      <button
        type="button"
        className="pb-sticker__christmas-preset"
        onClick={applyChristmasPreset}
        aria-label="ใช้ชุดตกแต่งคริสต์มาสทั้งภาพ"
      >
        <span className="pb-sticker__christmas-preset-art" aria-hidden="true">
          <img src={stickerSvgUrl(stickerById('xmas-tree')!)} alt="" />
        </span>
        <span className="pb-sticker__christmas-preset-text">
          <strong>ชุดคริสต์มาสทั้งภาพ</strong>
          <small>แตะครั้งเดียว · พื้นหลัง + สติกเกอร์มุมพร้อมใช้</small>
        </span>
        <span className="pb-sticker__christmas-preset-arrow" aria-hidden="true">→</span>
      </button>

      <div className="pb-segmented pb-sticker__categories" role="tablist" aria-label="หมวดสติกเกอร์">
        {STICKER_CATEGORIES.map(item => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={category === item.id}
            className={category === item.id ? 'is-active' : ''}
            onClick={() => setCategory(item.id)}
          >
            {item.name}
          </button>
        ))}
      </div>

      <div className="pb-sticker__grid" role="group" aria-label="เลือกลักษณะสติกเกอร์">
        {stickersInCategory(category).map(def => (
          <button
            key={def.id}
            type="button"
            className="pb-sticker__card"
            onClick={() => { if (!atLimit) addSticker(def.id); }}
            disabled={atLimit}
            aria-label={`วางสติกเกอร์${def.name}`}
            title={def.name}
          >
            <span className="pb-sticker__thumb" aria-hidden="true"><img src={stickerSvgUrl(def)} alt="" /></span>
            <span className="pb-sticker__name">{def.name}</span>
          </button>
        ))}
      </div>

      <p className="pb-sticker__count" aria-live="polite">
        ใส่สติกเกอร์ไปแล้ว {stickers.length} / {MAX_STICKERS} อัน
      </p>

      <p className="pb-sticker__hint">
        แตะสติกเกอร์บนภาพเพื่อเลือก แล้วลากจุดที่มุมทั้งสี่เพื่อขยาย/ย่อ หรือลากจุดสีเหลืองด้านบนเพื่อหมุนได้เลย · ปุ่มกลมเล็กๆ รอบกรอบ: ✓ ปิด · 🗑 ลบ · ⧉ คัดลอก · ⇋ พลิก · ลากตัวสติกเกอร์เพื่อย้ายตำแหน่ง
      </p>
    </>
  );
}
