import type { Message } from "@beacon/db";

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const dots: Record<string, string> = { CRITICAL: "#e5484d", SERIOUS: "#f76b15", MODERATE: "#e2a336", MINOR: "#8d8d8d" };

export function emailBody(message: Message) {
  const line = ({ text, url, impact }: Message["lines"][number]) => {
    const body = url ? `<a href="${escape(url)}" style="color:#18181b;text-decoration:underline;text-decoration-color:#d4d4d8">${escape(text)}</a>` : escape(text);
    const dot = impact && dots[impact]
      ? `<span aria-hidden="true" style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${dots[impact]};margin-right:10px"></span>`
      : "";
    return `<p style="margin:0 0 12px">${dot}${body}</p>`;
  };
  const button = message.action
    ? `<p style="margin:28px 0 0"><a href="${escape(message.action.url)}" style="display:inline-block;background:#18181b;color:#fff;border-radius:8px;padding:11px 18px;text-decoration:none">${escape(message.action.label)}</a></p>`
    : "";
  return {
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(message.title)}</title></head><body style="margin:0;background:#f4f4f5"><div style="max-width:560px;margin:0 auto;padding:32px 20px;font:15px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif;color:#18181b"><div style="background:#fff;border-radius:14px;padding:32px"><h1 style="font-size:20px;line-height:1.3;margin:0 0 20px">${escape(message.title)}</h1>${message.lines.map(line).join("")}${button}</div></div></body></html>`,
    text: [message.title, "", ...message.lines.map(({ text, url }) => (url ? `${text}\n${url}` : text)), "", ...(message.action ? [`${message.action.label}: ${message.action.url}`] : [])].join("\n"),
  };
}
