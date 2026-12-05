import { describe, expect, it } from 'vitest';
import { CONFIRM_DIALOG_TEXT } from './confirmDialog';

describe('frame selection confirmation popup', () => {
  it('has the expected title and confirmation warning text', () => {
    expect(CONFIRM_DIALOG_TEXT.title).toBe('ยืนยันการเลือกใช่หรือไม่');
    expect(CONFIRM_DIALOG_TEXT.message).toContain('จะไม่สามารถย้อนกลับได้');
    expect(CONFIRM_DIALOG_TEXT.messageFormal).toContain('จะไม่สามารถย้อนกลับได้');
  });

  it('provides cancel and confirm action labels', () => {
    expect(CONFIRM_DIALOG_TEXT.cancel).toBe('ยกเลิก');
    expect(CONFIRM_DIALOG_TEXT.confirm).toBe('ยืนยัน');
  });
});
