// The Discuss panel, shared by the reader and the watch page. It copies the Discuss text, then offers: the
// visitor's saved Claude Code session for this book, a fresh session with the text typed in, or a session link to
// paste (kept for this book). Each choice opens its window inside its own click, so browsers allow it.
import "../theme/discuss.css";
import { ICON } from "../theme/icons.ts";
import { cleanSessionUrl, freshSessionUrl } from "./claudeLink.ts";
import type { Visitor } from "./visitor.ts";

let dialog: HTMLDialogElement | null = null;

/** Copy inside the click; falls back to a selected textarea for browsers without the clipboard API. */
async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back */ }
  const ta = document.createElement("textarea");
  ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;opacity:0;top:0;left:0";
  document.body.append(ta); ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { /* */ }
  ta.remove();
  return ok;
}

const open = (url: string) => window.open(url, "_blank", "noopener");
const shortUrl = (u: string) => u.replace(/^https:\/\//, "");

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const { cls, ...rest } = props;
  const e = Object.assign(document.createElement(tag), rest);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}
const icon = (name: keyof typeof ICON) => { const s = h("span", { cls: "dz-ico" }); s.innerHTML = ICON[name]; return s; };

/** Must be called from a click (the copy needs it). `onClose` gets focus back to where it was. */
export function openDiscuss(opts: { bookId: string; text: string; visitor: Visitor; onClose?: () => void }): void {
  const { bookId, text, visitor } = opts;
  const copied = copy(text);
  dialog?.remove();
  const d = (dialog = h("dialog", { cls: "discuss", id: "discuss" }));
  d.setAttribute("aria-labelledby", "dz-title");

  const status = h("p", { cls: "dz-status", id: "dz-status" }, "Copying the passage…");
  const manual = h("textarea", { cls: "dz-manual", readOnly: true, value: text, hidden: true });
  manual.setAttribute("aria-label", "The text to paste in Claude");
  void copied.then((ok) => {
    status.textContent = ok ? "Copied. Paste it in Claude." : "Copy the text below, then paste it in Claude.";
    d.dataset.copied = ok ? "1" : "0";
    if (!ok) { manual.hidden = false; manual.select(); }
  });

  const choices = h("div", { cls: "dz-choices" });
  const saved = h("div", { cls: "dz-saved" });
  const form = h("form", { cls: "dz-paste", hidden: true });
  const formLabel = h("label", { htmlFor: "dz-url", cls: "dz-label" });
  const input = h("input", { id: "dz-url", type: "url", placeholder: "https://claude.ai/code/…", autocomplete: "off", spellcheck: false });
  input.setAttribute("autocapitalize", "off");
  const formBtn = h("button", { type: "submit", cls: "dz-btn primary" });
  const formErr = h("p", { cls: "dz-err", hidden: true }, "That isn't a Claude Code session address. It starts with https://claude.ai/code/");
  form.append(formLabel, h("div", { cls: "dz-row" }, input, formBtn), formErr);
  let openAfterSave = true;

  const close = () => d.close();
  const showForm = (label: string, button: string, andOpen: boolean) => {
    openAfterSave = andOpen;
    formLabel.textContent = label; formBtn.textContent = button;
    input.value = ""; formErr.hidden = true; form.hidden = false;
    input.focus();
  };

  function paint() {
    const url = visitor.claudeSession(bookId);
    const mine = h("button", { type: "button", cls: "dz-btn primary", id: "dz-mine" }, icon("ask"), "Open my session");
    mine.onclick = () => { open(url!); close(); };
    const fresh = h("button", { type: "button", cls: "dz-btn", id: "dz-fresh" }, icon("plus"), "Fresh session");
    fresh.onclick = () => {
      open(freshSessionUrl(text));
      showForm("When the new session has started, paste its address here to keep it for this book.", "Keep", false);
    };
    const paste = h("button", { type: "button", cls: "dz-btn", id: "dz-paste" }, icon("link"), "Paste a session link");
    paste.onclick = () => showForm("A Claude Code session address. It is kept for this book and opened now.", "Keep and open", true);
    choices.replaceChildren(...(url ? [mine] : []), fresh, paste);

    saved.replaceChildren();
    if (url) {
      const change = h("button", { type: "button", cls: "dz-link", id: "dz-change" }, "Change");
      change.onclick = () => showForm("The new session address for this book.", "Keep", false);
      const forget = h("button", { type: "button", cls: "dz-link", id: "dz-forget" }, "Forget");
      forget.onclick = () => { visitor.setClaudeSession(bookId, null); form.hidden = true; paint(); (choices.firstElementChild as HTMLElement).focus(); };
      saved.append(h("span", { cls: "dz-saved-label" }, "This book's session"), h("span", { cls: "dz-saved-url", title: url }, shortUrl(url)), h("span", { cls: "dz-actions" }, change, forget));
    } else {
      saved.append(h("span", { cls: "dz-saved-label" }, visitor.signedIn ? "No session kept for this book yet." : "No session kept for this book yet. Kept on this device; sign in on the shelf to keep it in your Google Drive."));
    }
  }

  form.onsubmit = (e) => {
    e.preventDefault();
    const url = cleanSessionUrl(input.value);
    if (!url) { formErr.hidden = false; input.focus(); return; }
    visitor.setClaudeSession(bookId, url);
    form.hidden = true;
    paint();
    if (openAfterSave) { open(url); close(); }
    else { status.textContent = "Kept for this book."; (choices.firstElementChild as HTMLElement).focus(); }
  };

  const shut = h("button", { type: "button", cls: "dz-close", ariaLabel: "Close" });
  shut.innerHTML = ICON.close;
  shut.onclick = close;
  d.append(
    h("div", { cls: "dz-head" }, h("h2", { id: "dz-title", cls: "dz-title" }, "Discuss with Claude"), shut),
    h("i", { cls: "dz-rule" }),
    status, manual, choices, form, saved,
  );
  paint();

  // The page's own keys (space, arrows) must not reach the player while the panel is open. Arrows move between the
  // panel's buttons, for a TV remote.
  d.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
    const t = e.target as HTMLElement;
    if ((t.tagName === "INPUT" || t.tagName === "TEXTAREA") && (e.key === "ArrowLeft" || e.key === "ArrowRight")) return;
    const all = [...d.querySelectorAll<HTMLElement>("button, input, textarea")].filter((x) => !x.closest("[hidden]") && !(x as HTMLButtonElement).disabled);
    const k = all.indexOf(t);
    const next = all[(k + (e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 1) + all.length) % all.length];
    if (next) { e.preventDefault(); next.focus(); }
  });
  d.addEventListener("keyup", (e) => e.stopPropagation());
  d.addEventListener("click", (e) => { if (e.target === d) close(); }); // a click outside the panel
  d.addEventListener("close", () => { d.remove(); if (dialog === d) dialog = null; opts.onClose?.(); });
  document.body.append(d);
  d.showModal();
  (choices.firstElementChild as HTMLElement).focus();
}
