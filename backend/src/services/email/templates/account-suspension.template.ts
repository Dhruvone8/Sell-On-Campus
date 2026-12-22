import { escapeHtml, renderBrandedEmail } from "./template.util.js";

export interface AccountSuspensionEmailData {
    action: "USER_SUSPENDED" | "USER_BANNED";
    reason: string;
    notes?: string | undefined;
}

export function renderAccountSuspensionEmail(data: AccountSuspensionEmailData): { subject: string; text: string; html: string } {
    const status = data.action === "USER_SUSPENDED" ? "suspended" : "permanently banned";
    const actionLabel = data.action === "USER_SUSPENDED" ? "Suspended" : "Banned";
    const reasonLabel = data.reason.replace(/_/g, " ").toLowerCase();
    const notes = data.notes;

    const subject = `SellOnCampus Account ${actionLabel}`;

    const text = [
        `Dear Student,`,
        ``,
        `Your SellOnCampus account has been ${status}.`,
        ``,
        `Reason: ${reasonLabel}.`,
        notes ? `Admin notes: ${notes}` : "",
        ``,
        `If you believe this decision was made in error, please contact the SellOnCampus admin`,
        ``,
        `— SellOnCampus Team`,
    ].filter(Boolean).join("\n");

    const html = renderBrandedEmail({
        accentColor: "#b91c1c",
        headerLabel: "Account Alert",
        headerLabelColor: "#fca5a5",
        footerText: "SellOnCampus Community Safety Team",
        bodyHtml: `<h2 style="margin: 0 0 12px 0; font-size: 18px; font-weight: 700; color: #991b1b;">Your Account Has Been ${actionLabel}</h2>
      <p style="margin: 0 0 16px 0; font-size: 14px; color: #475569;">Dear Student,</p>
      <p style="margin: 0 0 16px 0; font-size: 14px; color: #475569;">
        Your SellOnCampus account has been <strong style="color: #991b1b;">${status}</strong> due to community guideline violations.
      </p>
      <div style="background-color: #fef2f2; border: 1px solid #fee2e2; border-radius: 8px; padding: 14px 18px; margin-bottom: 20px;">
        <p style="margin: 0 0 6px 0; font-size: 13px; color: #991b1b;">
          <strong>Reason:</strong> ${escapeHtml(reasonLabel)}
        </p>
        ${notes ? `<p style="margin: 0; font-size: 13px; color: #991b1b;"><strong>Admin Notes:</strong> "${escapeHtml(notes)}"</p>` : ""}
      </div>
      <p style="margin: 0; font-size: 13px; color: #64748b;">If you believe this decision was made in error, please contact the campus administrator.</p>`,
    });

    return { subject, text, html };
}

