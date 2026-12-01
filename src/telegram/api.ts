import { createHmac } from "node:crypto";
import { env, settings } from "../lib/config.js";
import { log } from "../lib/log.js";

export interface InlineButton {
  text: string;
  callback_data?: string;
  url?: string;
}

/**
 * Webhook secret derived from the bot token, so there is no extra secret to manage.
 * Telegram echoes it in a header on every update; anything without it is rejected.
 */
export function webhookSecret(token = env("TELEGRAM_BOT_TOKEN")): string {
  return createHmac("sha256", token).update("opportunity-agent-webhook").digest("hex");
}

/** Owner chat id: TELEGRAM_CHAT_ID if set, otherwise the one the bot stored on the owner's /start. */
let cachedChatId: string | null = null;
export async function ownerChatId(): Promise<string | null> {
  if (process.env.TELEGRAM_CHAT_ID) return process.env.TELEGRAM_CHAT_ID;
  if (cachedChatId) return cachedChatId;
  const { Store } = await import("../db/store.js");
  const v = await new Store().getSetting<string>("owner_chat_id");
  cachedChatId = v ? String(v) : null;
  return cachedChatId;
}

export async function call(method: string, body: Record<string, unknown>) {
  if (settings.dryRun) {
    log.info("[dry-run] telegram", { method, text: String(body.text ?? "").slice(0, 400) });
    return { ok: true, result: {} };
  }
  const r = await fetch(`https://api.telegram.org/bot${env("TELEGRAM_BOT_TOKEN")}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = (await r.json()) as { ok: boolean; description?: string; result?: unknown };
  if (!j.ok) log.error("telegram error", { method, description: j.description });
  return j;
}

export async function sendMessage(text: string, buttons?: InlineButton[][], chatId?: string) {
  const to = chatId ?? (settings.dryRun ? "dry-run" : await ownerChatId());
  if (!to) {
    log.warn("no owner chat yet — send /start to the bot", { preview: text.slice(0, 80) });
    return { ok: false };
  }
  return call("sendMessage", {
    chat_id: to,
    text,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
  });
}

export function answerCallback(id: string, text: string) {
  return call("answerCallbackQuery", { callback_query_id: id, text });
}

export function editButtons(chatId: number | string, messageId: number, buttons: InlineButton[][]) {
  return call("editMessageReplyMarkup", { chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: buttons } });
}

/** Send a file (e.g. a tailored CV) to a chat. */
export async function sendDocument(chatId: string, name: string, data: Buffer, caption?: string) {
  if (settings.dryRun) {
    log.info("[dry-run] telegram sendDocument", { name, bytes: data.length });
    return { ok: true };
  }
  const form = new FormData();
  form.append("chat_id", chatId);
  if (caption) {
    form.append("caption", caption);
    form.append("parse_mode", "HTML");
  }
  form.append("document", new Blob([new Uint8Array(data)]), name);
  const r = await fetch(`https://api.telegram.org/bot${env("TELEGRAM_BOT_TOKEN")}/sendDocument`, { method: "POST", body: form });
  const j = (await r.json()) as { ok: boolean; description?: string };
  if (!j.ok) log.error("telegram error", { method: "sendDocument", description: j.description });
  return j;
}

/** Ask a question the owner answers by replying (Telegram shows a reply box). Returns the message id. */
export async function askQuestion(chatId: string, text: string): Promise<number | null> {
  const r = (await call("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    reply_markup: { force_reply: true, input_field_placeholder: "Type your answer" },
  })) as { ok: boolean; result?: { message_id?: number } };
  return r.ok ? (r.result?.message_id ?? null) : null;
}

/** Download a file the owner sent to the bot (Telegram allows bots up to 20 MB). */
export async function downloadFile(fileId: string): Promise<Buffer> {
  const r = (await call("getFile", { file_id: fileId })) as { ok: boolean; result?: { file_path?: string } };
  if (!r.ok || !r.result?.file_path) throw new Error("Telegram getFile failed");
  const res = await fetch(`https://api.telegram.org/file/bot${env("TELEGRAM_BOT_TOKEN")}/${r.result.file_path}`);
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Replace a message's text and buttons (used when you tick a plan step). */
export function editText(chatId: number | string, messageId: number, text: string, buttons?: InlineButton[][]) {
  return call("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
  });
}

/** The tap menu under the chat box, and the "/" command list. */
export const MENU: Record<string, string> = {
  "📋 Today": "/today",
  "🎯 Plan": "/plan",
  "💾 Saved": "/saved",
  "📅 Calendar": "/calendar",
  "📁 Docs": "/docs",
  "❓ Help": "/help",
};

export const COMMANDS: { command: string; description: string }[] = [
  { command: "today", description: "Today's leads again (and why others were left out)" },
  { command: "plan", description: "Step-by-step plan for open scholarships (tick steps off)" },
  { command: "saved", description: "Saved and in-progress items" },
  { command: "deadlines", description: "Deadlines in the next 7 days" },
  { command: "calendar", description: "Yearly scholarship windows" },
  { command: "docs", description: "Your stored documents" },
  { command: "tracker", description: "Everything by status" },
  { command: "web", description: "Private tracker page link" },
  { command: "pause", description: "Stop all automation" },
  { command: "resume", description: "Start again" },
  { command: "help", description: "All commands" },
];

export async function sendWithMenu(text: string, chatId: string) {
  const keys = Object.keys(MENU);
  await call("setMyCommands", { commands: COMMANDS });
  return call("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: { keyboard: [keys.slice(0, 2), keys.slice(2, 4), keys.slice(4, 6)].map((r) => r.map((t) => ({ text: t }))), resize_keyboard: true, is_persistent: true },
  });
}
