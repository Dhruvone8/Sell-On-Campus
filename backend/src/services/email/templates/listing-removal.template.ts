import { escapeHtml, renderBrandedEmail } from "./template.util.js";

export interface ListingRemovalEmailData {
    listingTitle: string;
    reason: string;
    notes?: string | undefined;
}

export function renderListingRemovalEmail(data: ListingRemovalEmailData): { subject: string; text: string; html: string } {
    const reasonLabel = data.reason.replace(/_/g, " ").toLowerCase();
    const listingTitle = data.listingTitle;
    const notes = data.notes;

    const subject = `Your listing "${listingTitle}" was removed on SellOnCampus`;

    const text = [
        `Dear Student,`,
        ``,
        `Your listing "${listingTitle}" has been removed from SellOnCampus.`,
        ``,
        `Reason: ${reasonLabel}.`,
        notes ? `Admin notes: ${notes}` : "",
        ``,
        `Repeated violations may result in account suspension. If you believe this was a mistake, please contact the SellOnCampus admin.`,
        ``,
        `— SellOnCampus Team`,
    ].filter(Boolean).join("\n");

    const html = renderBrandedEmail({
        accentColor: "#dc2626",
        headerLabel: "Listing Removed",
        headerLabelColor: "#fca5a5",
        footerText: "SellOnCampus Community Safety Team",
        bodyHtml: `<h2 style="margin: 0 0 12px 0; font-size: 18px; font-weight: 700; color: #0f172a;">Your Listing Has Been Removed</h2>
      <p style="margin: 0 0 16px 0; font-size: 14px; color: #475569;">Dear Student,</p>
      <p style="margin: 0 0 16px 0; font-size: 14px; color: #475569;">
        Your listing <strong style="color: #0f172a;">"${escapeHtml(listingTitle)}"</strong> has been removed from SellOnCampus for violating campus marketplace rules.
      </p>
      <div style="background-color: #fef2f2; border: 1px solid #fee2e2; border-radius: 8px; padding: 14px 18px; margin-bottom: 20px;">
        <p style="margin: 0 0 6px 0; font-size: 13px; color: #991b1b;">
          <strong>Reason:</strong> ${escapeHtml(reasonLabel)}
        </p>
        ${notes ? `<p style="margin: 0; font-size: 13px; color: #991b1b;"><strong>Admin Notes:</strong> "${escapeHtml(notes)}"</p>` : ""}
      </div>
      <p style="margin: 0 0 16px 0; font-size: 13px; color: #475569;">
        Repeated violations may lead to account suspension. If you believe this removal was a mistake, please reach out to the campus administrator.
      </p>`,
    });

    return { subject, text, html };
}

