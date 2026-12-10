import { escapeHtml } from "./template.util.js";

export interface UnreadMessageReminderEmailData {
    recipientFirstName: string;
    senderName: string;
    listingTitle: string;
    unreadCount: number;
    conversationUrl: string;
    notificationsUrl: string;
    logoUrl?: string;
}

function sanitizeSubjectSegment(value: string): string {
    return value.replace(/[\r\n]+/g, " ").trim();
}

export function renderUnreadMessageReminderEmail(
    data: UnreadMessageReminderEmailData
): { subject: string; text: string; html: string } {
    const safeFirstName = escapeHtml(data.recipientFirstName);
    const safeSenderName = escapeHtml(data.senderName);
    const safeListingTitle = escapeHtml(data.listingTitle);
    const senderFirstName = sanitizeSubjectSegment(
        data.senderName.trim().split(/\s+/)[0] || "Someone"
    );
    const cleanListingTitle = sanitizeSubjectSegment(data.listingTitle);
    const logoUrl = data.logoUrl || "cid:selloncampus-logo";

    const countLabel =
        data.unreadCount === 1
            ? "1 unread message"
            : `${data.unreadCount} unread messages`;

    const subject =
        data.unreadCount === 1
            ? `New message from ${senderFirstName} on ${cleanListingTitle} — SellOnCampus`
            : `${data.unreadCount} unread messages from ${senderFirstName} on ${cleanListingTitle} — SellOnCampus`;

    const text = [
        `Hey ${data.recipientFirstName},`,
        ``,
        `${data.senderName} sent you ${countLabel} regarding "${data.listingTitle}" on SellOnCampus.`,
        ``,
        `We noticed you haven't enabled real-time Web Push notifications yet, so you didn't receive an instant alert when they replied.`,
        ``,
        `View & Reply: ${data.conversationUrl}`,
        `Enable Push Notifications: ${data.notificationsUrl}`,
        ``,
        `Happy buying and selling!`,
        `Team SellOnCampus`,
        ``,
        `Your campus. Your marketplace.`,
    ].join("\n");

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin: 0; padding: 40px 16px; background-color: #fafafa; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; color: #18181b; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;">
  <div style="display: none; max-height: 0; overflow: hidden; font-size: 1px; line-height: 1px; color: #fafafa;">
    ${safeSenderName} sent you ${escapeHtml(countLabel)} on ${safeListingTitle}.
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 560px; background-color: #ffffff; border: 1px solid #e4e4e7; border-radius: 8px; overflow: hidden; text-align: left;">
          <!-- Header -->
          <tr>
            <td style="padding: 36px 36px 24px 36px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="vertical-align: middle; padding-right: 12px;">
                    <img src="${logoUrl}" alt="" width="32" height="32" style="display: block; width: 32px; height: 32px; max-width: 32px; border: 0; outline: none; text-decoration: none; border-radius: 4px;" />
                  </td>
                  <td style="vertical-align: middle;">
                    <span style="font-size: 20px; font-weight: 700; letter-spacing: -0.4px; color: #18181b; line-height: 1; text-decoration: none;">
                      Sell<span style="color: #f95a1e;">On</span>Campus
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 0 36px 36px 36px;">
              <h1 style="margin: 0 0 18px 0; font-size: 22px; font-weight: 700; line-height: 1.3; color: #18181b; letter-spacing: -0.3px;">
                You have ${escapeHtml(countLabel)}
              </h1>

              <p style="margin: 0 0 16px 0; font-size: 15px; line-height: 1.6; color: #3f3f46;">
                Hey ${safeFirstName},
              </p>

              <p style="margin: 0 0 18px 0; font-size: 15px; line-height: 1.6; color: #3f3f46;">
                <strong>${safeSenderName}</strong> sent you <strong>${escapeHtml(countLabel)}</strong> regarding <strong>${safeListingTitle}</strong>.
              </p>

              <p style="margin: 0 0 24px 0; font-size: 14px; line-height: 1.6; color: #52525b; padding: 14px 16px; background-color: #fafafa; border: 1px solid #e4e4e7; border-left: 3px solid #f95a1e; border-radius: 6px;">
                You're receiving this reminder because real-time Web Push notifications aren't enabled on your account yet. Enable them to get instant alerts as soon as replies arrive.
              </p>

              <!-- CTA Buttons -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin: 24px 0 32px 0;">
                <tr>
                  <td align="left" style="padding-right: 12px;">
                    <a href="${data.conversationUrl}" target="_blank" style="display: inline-block; padding: 12px 22px; font-size: 14px; font-weight: 600; color: #ffffff; background-color: #f95a1e; text-decoration: none; border-radius: 6px;">
                      View &amp; Reply
                    </a>
                  </td>
                  <td align="left">
                    <a href="${data.notificationsUrl}" target="_blank" style="display: inline-block; padding: 11px 18px; font-size: 14px; font-weight: 600; color: #18181b; background-color: #f4f4f5; border: 1px solid #e4e4e7; text-decoration: none; border-radius: 6px;">
                      Enable Push Notifications
                    </a>
                  </td>
                </tr>
              </table>

              <!-- Sign-off -->
              <p style="margin: 0 0 4px 0; font-size: 14px; line-height: 1.5; color: #52525b;">
                Happy buying and selling!
              </p>
              <p style="margin: 0; font-size: 14px; font-weight: 600; color: #18181b;">
                Team SellOnCampus
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 18px 36px; background-color: #fafafa; border-top: 1px solid #f4f4f5; font-size: 12px; color: #71717a;">
              Your campus. Your marketplace.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

    return { subject, text, html };
}
