import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

const FROM = '"RideSync" <ridesync.app11@gmail.com>';

const transporter = nodemailer.createTransport({
  host: env.SMTP_HOST,
  port: env.SMTP_PORT,
  // Port 465 uses TLS from the start; 587 starts plain then upgrades (STARTTLS).
  secure: env.SMTP_PORT === 465,
  auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
});

// Called once at startup so a wrong SMTP password shows up in the log right
// away, not only when someone tries to register. It doesn't stop the server.
export async function checkMailer() {
  try {
    await transporter.verify();
    console.log('SMTP ready');
  } catch (err) {
    console.warn('SMTP not ready, emails will fail:', err.message);
  }
}

// The user's name goes into HTML, so escape it: a name like "<a href=...>"
// must show as text, not become a link.
const escapeHtml = (s) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export async function sendVerificationEmail({ to, name, token }) {
  const link = `${env.CLIENT_URL}/verify-email?token=${token}`;

  await transporter.sendMail({
    from: FROM,
    to,
    subject: 'Verify your RideSync account',
    // Plain-text version for mail apps that don't show HTML.
    text: `Hi ${name},\n\nConfirm your college email to start using RideSync:\n${link}\n\nThis link expires in 24 hours. If you didn't sign up, ignore this email.`,
    html: `
      <p>Hi ${escapeHtml(name)},</p>
      <p>Confirm your college email to start using RideSync:</p>
      <p><a href="${link}">Verify my email</a></p>
      <p>This link expires in 24 hours. If you didn't sign up, you can ignore this email.</p>`,
  });
}
