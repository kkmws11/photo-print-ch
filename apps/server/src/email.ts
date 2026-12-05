import { Resend } from 'resend';
import { config } from './config.js';
import { getBoothConfig } from './db.js';
import { logger } from './logger.js';
import { HttpError } from './util.js';

const EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const MAX_EMAIL_LENGTH = 254;

export const isValidEmail = (value: string): boolean =>
  value.length <= MAX_EMAIL_LENGTH && EMAIL_PATTERN.test(value);

export const normalizeEmail = (value: string): string => value.trim().toLowerCase();

export const emailConfigured = (): boolean => Boolean(config.RESEND_API_KEY?.trim());

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char] ?? char);

let client: Resend | null = null;
const resend = (): Resend => {
  if (!emailConfigured()) {
    throw new HttpError(503, 'EMAIL_NOT_CONFIGURED', 'ระบบส่งอีเมลยังไม่ได้ตั้งค่า RESEND_API_KEY');
  }
  client ??= new Resend(config.RESEND_API_KEY);
  return client;
};

type EmailSettings = { enabled: boolean; to: string; from: string };
const settings = (): EmailSettings => {
  const booth = getBoothConfig();
  return {
    enabled: booth.emailEnabled === true,
    to: normalizeEmail(booth.emailTo ?? ''),
    from: normalizeEmail(booth.emailFrom ?? config.EMAIL_FROM ?? '')
  };
};

const assertCanSend = (setting: EmailSettings): void => {
  if (!setting.enabled) {
    throw new HttpError(403, 'EMAIL_DISABLED', 'ระบบส่งลิงก์ทางอีเมลปิดอยู่ในขณะนี้');
  }
  if (!isValidEmail(setting.from)) {
    throw new HttpError(503, 'EMAIL_FROM_MISSING', 'ยังไม่ได้ตั้งค่าอีเมลผู้ส่ง (EMAIL_FROM หรือชื่อผู้ส่งในหน้าตั้งค่า)');
  }
};

const deliver = async (input: {
  to: string;
  from: string;
  subject: string;
  html: string;
  text: string;
}) => {
  const { error } = await resend().emails.send(input);
  if (error) {
    logger.error('Resend rejected an email', { message: error.message, to: input.to });
    throw new HttpError(502, 'EMAIL_SEND_FAILED', 'ส่งอีเมลไม่สำเร็จ กรุณาลองใหม่อีกครั้ง');
  }
  logger.info('Email sent', { to: input.to, subject: input.subject });
};

/**
 * Send the guest's share link. `to` is optional: when omitted the operator's
 * configured recipient is used, so guests never have to type an address.
 */
export const sendSessionLinkEmail = async (
  token: string,
  options: { to?: string; sessionId?: string } = {}
): Promise<{ to: string }> => {
  const setting = settings();
  assertCanSend(setting);
  const to = normalizeEmail(options.to ?? setting.to);
  if (!isValidEmail(to)) {
    throw new HttpError(400, 'EMAIL_REQUIRED', 'กรุณาใส่อีเมลให้ถูกต้อง หรือติดต่อเจ้าหน้าที่เพื่อส่งไปยังอีเมลที่ตั้งไว้');
  }

  const eventName = getBoothConfig().event.name || 'Photo Booth';
  const shareUrl = `${config.publicBaseUrl}/p/${token}`;
  const zipUrl = `${config.publicBaseUrl}/api/public/${token}/download-all`;
  await deliver({
    from: setting.from,
    to,
    subject: `รูปถ่ายของคุณจาก ${eventName}`,
    html: `
      <div style="font-family:sans-serif;line-height:1.6;color:#18181b">
        <p>สวัสดีครับ/ค่ะ</p>
        <p>ภาพถ่ายจาก <strong>${escapeHtml(eventName)}</strong> พร้อมให้ดาวน์โหลดแล้วครับ/ค่ะ</p>
        <p><a href="${escapeHtml(shareUrl)}" style="display:inline-block;padding:12px 20px;background:#18181b;color:#fff;border-radius:8px;text-decoration:none">ดูและดาวน์โหลดรูปถ่าย</a></p>
        <p>หรือดาวน์โหลดภาพทั้งหมดเป็นไฟล์ ZIP ได้ที่<br><a href="${escapeHtml(zipUrl)}">${escapeHtml(zipUrl)}</a></p>
        <p style="color:#71717a;font-size:12px">ลิงก์นี้ใช้สำหรับเซสชันของคุณ กรุณาอย่าแชร์ให้ผู้อื่นหากไม่ต้องการ</p>
      </div>`,
    text: `ภาพถ่ายจาก ${eventName} พร้อมดาวน์โหลดแล้ว\n\nดูรูปถ่าย: ${shareUrl}\nดาวน์โหลดทั้งหมด (ZIP): ${zipUrl}\n`
  });
  return { to };
};

/** Operator-triggered test from the settings screen. */
export const sendTestEmail = async (to?: string): Promise<{ to: string }> => {
  const setting = settings();
  assertCanSend(setting);
  const recipient = normalizeEmail(to ?? setting.to);
  if (!isValidEmail(recipient)) {
    throw new HttpError(400, 'EMAIL_REQUIRED', 'กรุณาใส่อีเมลทดสอบให้ถูกต้อง หรือตั้งอีเมลปลายทางในหน้าตั้งค่า');
  }
  await deliver({
    from: setting.from,
    to: recipient,
    subject: 'ทดสอบระบบส่งลิงก์รูปถ่าย',
    html: '<p>ระบบส่งอีเมลของตู้ถ่ายภาพทำงานได้ปกติครับ/ค่ะ</p>',
    text: 'ระบบส่งอีเมลของตู้ถ่ายภาพทำงานได้ปกติครับ/ค่ะ'
  });
  return { to: recipient };
};

/**
 * Optional automatic delivery when the operator configured a recipient.
 * Fire-and-forget: a mail outage must never hold up the booth or the guest.
 */
export const maybeSendCompletionEmail = (token: string, sessionId: string): void => {
  if (!emailConfigured()) return;
  const setting = settings();
  if (!setting.enabled || !setting.to || !isValidEmail(setting.from)) return;
  void sendSessionLinkEmail(token, { sessionId }).catch((error: unknown) => {
    logger.warn('Automatic session email failed', {
      sessionId,
      message: error instanceof Error ? error.message : String(error)
    });
  });
};
