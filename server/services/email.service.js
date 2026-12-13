import nodemailer from "nodemailer";

import { env } from "../config/env.js";

const configured = Boolean(
  process.env.SMTP_HOST &&
  process.env.SMTP_USER &&
  process.env.SMTP_PASS
);

const transporter = configured
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure:
        process.env.SMTP_SECURE === "true" ||
        Number(process.env.SMTP_PORT) === 465,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    })
  : null;

let lastTestInvitation = null;

export async function sendWorkspaceInvitation({
  email,
  workspaceName,
  inviterName,
  invitationUrl,
}) {
  if (env.emailTestMode) {
    lastTestInvitation = { email, invitationUrl, createdAt: new Date() };
    return { messageId: "team-os-test-mail-sink" };
  }

  if (!transporter) {
    throw new Error("Email service is not configured.");
  }

  await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: email,
    subject: `Invitation to join ${workspaceName} on TeamOS AI`,
    text: `
Hello,

${inviterName} has invited you to join "${workspaceName}" on TeamOS AI.

Accept your invitation here:
${invitationUrl}

This invitation expires in 48 hours.

If you were not expecting this invitation, you can ignore this email.
    `,
    html: `
      <div style="font-family:Arial,sans-serif;line-height:1.6">
        <h2>You're invited to TeamOS AI!</h2>
        <p>
          <strong>${escapeHtml(inviterName)}</strong>
          has invited you to join
          <strong>${escapeHtml(workspaceName)}</strong>.
        </p>
        <p>
          <a href="${escapeHtml(invitationUrl)}">
            Accept invitation
          </a>
        </p>
        <p>This invitation expires in 48 hours.</p>
      </div>
    `,
  });
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

export function getLastTestInvitation() {
  return lastTestInvitation;
}