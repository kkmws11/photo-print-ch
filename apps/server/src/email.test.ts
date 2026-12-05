import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const { sendMock } = vi.hoisted(() => {
  process.env.RESEND_API_KEY = 're_test_key';
  process.env.EMAIL_FROM = 'photos@example.com';
  return { sendMock: vi.fn() };
});

vi.mock('resend', () => ({
  Resend: class {
    emails = { send: sendMock };
  }
}));

const { createApp } = await import('./app.js');
const { config } = await import('./config.js');
const { getBoothConfig } = await import('./db.js');
const { createSession } = await import('./sessions.js');
const { maybeSendCompletionEmail } = await import('./email.js');

const app = createApp();
const adminKey = config.LOCAL_ADMIN_KEY;

const setEmailSettings = async (patch: Record<string, unknown>) => {
  const response = await request(app)
    .put('/api/settings')
    .set('x-local-admin-key', adminKey)
    .send({ ...getBoothConfig(), ...patch });
  expect(response.status).toBe(200);
};

const newSession = () => createSession({
  layoutId: 'strip-3',
  layout: {
    id: 'strip-3', name: 'Strip', photoCount: 3, orientation: 'portrait',
    width: 600, height: 1800, padding: 20, gap: 20, border: 0, cells: []
  },
  photoCount: 3,
  countdown: 7,
  backgroundColor: '#ffffff',
  lightingColor: '#ffffff',
  mirror: true
});

describe('email share links', () => {
  beforeEach(() => {
    sendMock.mockReset();
    sendMock.mockResolvedValue({ data: { id: 'email-1' }, error: null });
  });

  it('is off by default and refuses to send', async () => {
    await setEmailSettings({ emailEnabled: false, emailTo: '', emailFrom: 'photos@example.com' });
    const session = newSession();
    const response = await request(app)
      .post(`/api/public/${session.publicToken}/email`)
      .send({ email: 'guest@example.com' });
    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('EMAIL_DISABLED');
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('uses the operator recipient when the guest leaves the email blank', async () => {
    await setEmailSettings({ emailEnabled: true, emailTo: 'event@example.com', emailFrom: 'photos@example.com' });
    const session = newSession();
    const response = await request(app)
      .post(`/api/public/${session.publicToken}/email`)
      .send({});
    expect(response.status).toBe(200);
    expect(response.body.to).toBe('event@example.com');
    expect(sendMock).toHaveBeenCalledTimes(1);
    const payload = sendMock.mock.calls[0]![0];
    expect(payload.to).toBe('event@example.com');
    expect(payload.html).toContain(`/p/${session.publicToken}`);
  });

  it('lets a guest supply their own address without requiring it', async () => {
    await setEmailSettings({ emailEnabled: true, emailTo: '', emailFrom: 'photos@example.com' });
    const session = newSession();
    const response = await request(app)
      .post(`/api/public/${session.publicToken}/email`)
      .send({ email: ' GUEST@Example.com ' });
    expect(response.status).toBe(200);
    expect(response.body.to).toBe('guest@example.com');
    expect(sendMock.mock.calls[0]![0].to).toBe('guest@example.com');
  });

  it('sends automatically on completion when a recipient is configured', async () => {
    await setEmailSettings({ emailEnabled: true, emailTo: 'event@example.com', emailFrom: 'photos@example.com' });
    const session = newSession();
    maybeSendCompletionEmail(session.publicToken, session.id);
    await vi.waitFor(() => expect(sendMock).toHaveBeenCalledTimes(1));
    expect(sendMock.mock.calls[0]![0].to).toBe('event@example.com');
  });

  it('never exposes operator addresses in the public config', async () => {
    await setEmailSettings({ emailEnabled: true, emailTo: 'private@example.com', emailFrom: 'photos@example.com' });
    const response = await request(app).get('/api/config');
    expect(response.status).toBe(200);
    expect(response.body.emailEnabled).toBe(true);
    expect(response.body.emailRecipientConfigured).toBe(true);
    expect(response.body).not.toHaveProperty('emailTo');
    expect(response.body).not.toHaveProperty('emailFrom');
  });

  it('sends an operator test email', async () => {
    await setEmailSettings({ emailEnabled: true, emailTo: 'event@example.com', emailFrom: 'photos@example.com' });
    const response = await request(app)
      .post('/api/email/test')
      .set('x-local-admin-key', adminKey)
      .send({});
    expect(response.status).toBe(200);
    expect(response.body.to).toBe('event@example.com');
    expect(sendMock).toHaveBeenCalledTimes(1);
  });
});
