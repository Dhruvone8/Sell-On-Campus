import { escapeHtml, renderBrandedEmail } from "./template.util.js";

export interface RegistrationOtpEmailData {
    otp: string;
}

export function renderRegistrationOtpEmail(data: RegistrationOtpEmailData): { subject: string; text: string; html: string } {
    const otp = escapeHtml(data.otp);
    const subject = "SellOnCampus Email Verification";
    const text = `Your SellOnCampus verification code is ${data.otp}. This code expires in 5 minutes`;
    const html = renderBrandedEmail({
        maxWidth: 520,
        bodyHtml: `<h2 style="margin: 0 0 12px 0; font-size: 18px; font-weight: 700; color: #0f172a;">Verify Your Student Email</h2>
      <p style="margin: 0 0 20px 0; font-size: 14px; color: #475569;">Use the verification code below to complete your registration:</p>
      <div style="background-color: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; padding: 16px; text-align: center; margin-bottom: 20px;">
        <span style="font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #ea580c; font-family: monospace;">${otp}</span>
      </div>
      <p style="margin: 0; font-size: 13px; color: #64748b;">This code expires in <strong>5 minutes</strong>. If you did not request this, please ignore this email.</p>`,
    });

    return { subject, text, html };
}

