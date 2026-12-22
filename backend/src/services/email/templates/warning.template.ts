import { escapeHtml, renderBrandedEmail } from "./template.util.js";

export interface WarningEmailData {
    reason: string;
    notes?: string | undefined;
}

export function renderWarningEmail(data: WarningEmailData): { subject: string; text: string; html: string } {
    const reasonLabel = data.reason.replace(/_/g, " ").toLowerCase();
    const notes = data.notes;

    const subject = "[Notice] Marketplace guideline reminder on SellOnCampus";

    const text = [
        `Dear Student,`,
        ``,
        `We've received a report regarding your activity on SellOnCampus for: ${reasonLabel}.`,
        notes ? `Admin notes: ${notes}` : "",
        ``,
        `This is a formal warning. Please review our campus marketplace guidelines to avoid further action on your account.`,
        ``,
        `If you believe this was a mistake, please contact the SellOnCampus admin.`,
        ``,
        `— SellOnCampus Team`,
    ].filter(Boolean).join("\n");

    const html = renderBrandedEmail({
        accentColor: "#f59e0b",
        headerLabel: "Notice",
        headerLabelColor: "#fcd34d",
        footerText: "SellOnCampus Community Safety Team",
        bodyHtml: `<h2 style="margin: 0 0 12px 0; font-size: 18px; font-weight: 700; color: #0f172a;">Community Guideline Reminder</h2>
      <p style="margin: 0 0 16px 0; font-size: 14px; color: #475569;">Dear Student,</p>
      <p style="margin: 0 0 16px 0; font-size: 14px; color: #475569;">
        We received a report regarding your activity on SellOnCampus for: <strong style="color: #b45309;">${escapeHtml(reasonLabel)}</strong>.
      </p>
      ${notes ? `
      <div style="background-color: #fffbeb; border: 1px solid #fef3c7; border-radius: 8px; padding: 14px 18px; margin-bottom: 20px;">
        <strong style="color: #92400e; font-size: 13px; display: block; margin-bottom: 4px;">Admin Notes:</strong>
        <p style="margin: 0; font-size: 13px; color: #78350f;">"${escapeHtml(notes)}"</p>
      </div>` : ""}
      <p style="margin: 0 0 16px 0; font-size: 14px; color: #475569;">
        This is a formal warning. Please review our campus marketplace guidelines to keep SellOnCampus safe for all students.
      </p>
      <p style="margin: 0; font-size: 13px; color: #94a3b8;">If you believe this was sent in error, please reply to contact the administration.</p>`,
    });

    return { subject, text, html };
}

