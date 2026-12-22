export function escapeHtml(str: string): string {
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

interface BrandedEmailOptions {
    maxWidth?: number;
    accentColor?: string;
    headerLabel?: string;
    headerLabelColor?: string;
    bodyHtml: string;
    footerText?: string;
}

export function renderBrandedEmail({
    maxWidth = 560,
    accentColor = "#f95a1e",
    headerLabel,
    headerLabelColor = "#fca5a5",
    bodyHtml,
    footerText,
}: BrandedEmailOptions): string {
    const labelHtml = headerLabel
        ? ` <span style="font-size: 13px; font-weight: 500; color: ${headerLabelColor}; margin-left: 8px;">${escapeHtml(headerLabel)}</span>`
        : "";
    const footerHtml = footerText
        ? `\n    <div style="background-color: #f1f5f9; padding: 14px 24px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; text-align: center;">\n      ${escapeHtml(footerText)}\n    </div>`
        : "";

    return `<!DOCTYPE html>
<html>
<body style="margin: 0; padding: 24px; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
  <div style="max-width: ${maxWidth}px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);">
    <div style="background-color: #1e293b; padding: 20px 24px; border-bottom: 3px solid ${accentColor};">
      <h1 style="margin: 0; font-size: 20px; font-weight: 700; color: #ffffff;">Sell<span style="color: #f95a1e;">On</span>Campus${labelHtml}</h1>
    </div>
    <div style="padding: 28px 24px;">
      ${bodyHtml}
    </div>${footerHtml}
  </div>
</body>
</html>`;
}

