const IMAGE = "https://res.cloudinary.com/dqqyvozdw/image/upload/v1794829406/lxzzqilpwcoxhypl940a.jpg";
const KEY = "hillai.chats";
const $ = (id) => document.getElementById(id);
const thread = $("thread"), input = $("input"), sidebar = $("sidebar");
let chats = load(), active = chats[0] || freshChat(), pending = null;
const errors = {};

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

function button(cls, icon, label, onClick) {
  const b = el("button", cls);
  b.type = "button";
  b.setAttribute("aria-label", label);
  if (icon) b.append(el("i", icon));
  b.onclick = onClick;
  return b;
}

function avatar(size = "") {
  const img = el("img", "ava " + size);
  img.alt = "Hill AI";
  img.addEventListener("error", () => img.replaceWith(el("span", "ava fallback " + size, "H")), { once: true });
  img.src = IMAGE;
  return img;
}

function freshChat() {
  const now = Date.now();
  return { id: now.toString(36) + Math.random().toString(36).slice(2), title: "", createdAt: now, updatedAt: now, messages: [] };
}

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || "[]");
    const valid = Array.isArray(data) && data.every((c) =>
      c && typeof c.id === "string" && typeof c.title === "string" &&
      Number.isFinite(c.createdAt) && Number.isFinite(c.updatedAt) && Array.isArray(c.messages) &&
      c.messages.every((m) => m && ["user", "assistant"].includes(m.role) &&
        typeof m.content === "string" && Number.isFinite(m.timestamp)));
    return valid ? data.sort((a, b) => b.updatedAt - a.updatedAt) : [];
  } catch {
    return [];
  }
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(chats)); } catch { /* Chat still works in memory. */ }
}

const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function inline(text) {
  const codes = [];
  return escapeHtml(text.replace(/\u0000/g, ""))
    .replace(/`([^`]+)`/g, (_, code) => `\u0000${codes.push(code) - 1}\u0000`)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

// Everything is escaped before it reaches innerHTML.
function markdown(source) {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  let html = "", list = "";
  const closeList = () => { if (list) html += `</${list}>`; list = ""; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = line.match(/^(\s*)(`{3,})\s*([^\s`]*)/);
    const heading = line.match(/^(#{1,3})\s+(.*)/);
    const item = line.match(/^\s*(?:([-*+])|(\d+)[.)])\s+(.*)/);
    if (fence) {
      closeList();
      const [, indent, ticks, lang] = fence, code = [];
      const end = new RegExp("^\\s*`{" + ticks.length + ",}\\s*$");
      while (++i < lines.length && !end.test(lines[i])) {
        code.push(lines[i].startsWith(indent) ? lines[i].slice(indent.length) : lines[i]);
      }
      html += `<div class="block"><div><span>${escapeHtml(lang || "code")}</span><button type="button" class="copy-code" aria-label="Copy code">Copy code</button></div><pre><code>${escapeHtml(code.join("\n"))}</code></pre></div>`;
    } else if (heading) {
      closeList();
      const level = heading[1].length + 1;
      html += `<h${level}>${inline(heading[2])}</h${level}>`;
    } else if (item) {
      const type = item[1] ? "ul" : "ol";
      if (list !== type) {
        closeList();
        list = type;
        html += type === "ol" ? `<ol start="${Number(item[2])}">` : "<ul>";
      }
      html += `<li>${inline(item[3])}</li>`;
    } else if (line.trim()) {
      closeList();
      html += `<p>${inline(line)}</p>`;
    }
  }
  closeList();
  return html;
}

async function copyText(text, btn) {
  let ok = true;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = el("textarea");
    area.value = text;
    area.style.cssText = "position:fixed;opacity:0";
    document.body.append(area);
    area.select();
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    area.remove();
    btn.focus();
  }
  btn.original ??= [...btn.childNodes];
  btn.textContent = ok ? "Copied" : "Copy failed";
  clearTimeout(btn.timer);
  btn.timer = setTimeout(() => btn.replaceChildren(...btn.original), 1500);
}

function messageNode(message) {
  const row = el("div", "msg " + message.role);
  if (message.role === "user") {
    row.append(el("div", "bubble", message.content));
    return row;
  }
  const body = el("div", "body"), content = el("div"), actions = el("div", "actions");
  content.innerHTML = markdown(message.content);
  content.querySelectorAll(".copy-code").forEach((b) => {
    b.onclick = () => copyText(b.closest(".block").querySelector("code").textContent, b);
  });
  const copy = button("icon", "fa-regular fa-copy", "Copy reply", () => copyText(message.content, copy));
  actions.append(copy, el("time", "", new Date(message.timestamp).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })));
  const thumbs = ["up", "down"].map((value) => {
    const b = button("icon", "fa-regular fa-thumbs-" + value, "Thumbs " + value, () => {
      message.feedback = message.feedback === value ? null : value;
      paint();
      save();
    });
    b.value = value;
    return b;
  });
  const paint = () => thumbs.forEach((b) => {
    const on = message.feedback === b.value;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", on);
    b.firstChild.className = `${on ? "fa-solid" : "fa-regular"} fa-thumbs-${b.value}`;
  });
  paint();
  actions.append(...thumbs);
  body.append(content, actions);
  row.append(avatar(), body);
  return row;
}

function welcome() {
  const box = el("div", "welcome"), cards = el("div", "cards");
  [
    ["bug", "Help me debug an error in my code"],
    ["rotate", "Explain recursion with a simple Python example"],
    ["code", "Review my JavaScript and suggest improvements"],
    ["sitemap", "Teach me how binary search works"]
  ].forEach(([icon, text]) => {
    const card = button("", "fa-solid fa-" + icon, text, () => send(text));
    card.append(text);
    card.disabled = Boolean(pending);
    cards.append(card);
  });
  box.append(avatar("lg"), el("h2", "", "Hi, I’m Hill AI"), el("p", "", "I help students with coding and debugging."), cards);
  return box;
}

function render() {
  thread.replaceChildren(...(active.messages.length ? active.messages.map(messageNode) : [welcome()]));
  if (pending === active.id) {
    const row = el("div", "msg"), dots = el("div", "dots");
    dots.setAttribute("role", "status");
    dots.setAttribute("aria-label", "Hill AI is typing");
    dots.append(el("span"), el("span"), el("span"));
    row.append(avatar(), dots);
    thread.append(row);
  }
  if (errors[active.id]) {
    const error = el("p", "error", errors[active.id]);
    error.setAttribute("role", "alert");
    thread.append(error);
  }
  renderList();
  $("chat").scrollTop = active.messages.length ? $("chat").scrollHeight : 0;
  updateSend();
}

function renderList() {
  chats.sort((a, b) => b.updatedAt - a.updatedAt);
  $("chatList").replaceChildren(...chats.map((chat) => {
    const li = el("li", chat.id === active.id ? "active" : "");
    const open = button("open", "", "Open chat: " + chat.title, () => { active = chat; toggleSidebar(false); render(); });
    open.textContent = chat.title;
    li.append(open, button("icon", "fa-solid fa-trash", "Delete chat: " + chat.title, () => {
      chats = chats.filter((c) => c !== chat);
      delete errors[chat.id];
      if (active === chat) active = chats[0] || freshChat();
      save();
      render();
    }));
    return li;
  }));
}

async function send(text) {
  if (pending || !text.trim()) return;
  const chat = active, now = Date.now();
  if (!chat.messages.length) {
    chat.title = text.trim().replace(/\s+/g, " ").slice(0, 45);
    chats.unshift(chat);
  }
  chat.messages.push({ role: "user", content: text, timestamp: now });
  chat.updatedAt = now;
  delete errors[chat.id];
  pending = chat.id;
  input.value = "";
  resize();
  save();
  render();

  // Keep the history within the server's size limits.
  const messages = chat.messages.slice(-20).map(({ role, content }) => ({ role, content: content.slice(0, 12000) }));
  while (messages.length > 1 && messages.reduce((n, m) => n + m.content.length, 0) > 50000) messages.shift();

  try {
    const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages }) });
    let data = null;
    try { data = JSON.parse(await res.text()); } catch { /* Non-JSON response. */ }
    if (!res.ok || typeof data?.reply !== "string" || !data.reply.trim()) {
      throw new Error(typeof data?.error === "string" ? data.error : `The server could not answer (HTTP ${res.status}). Please try again.`);
    }
    if (chats.includes(chat)) {
      chat.updatedAt = Date.now();
      chat.messages.push({ role: "assistant", content: data.reply, timestamp: chat.updatedAt, feedback: null });
      save();
    }
  } catch (error) {
    errors[chat.id] = error instanceof TypeError ? "Could not reach Hill AI. Check your connection and try again." : error.message;
  }
  pending = null;
  if (active === chat) render();
  else {
    renderList();
    thread.querySelectorAll(".cards button").forEach((b) => (b.disabled = false));
    updateSend();
  }
}

function updateSend() { $("send").disabled = Boolean(pending) || !input.value.trim(); }

function resize() {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 160) + "px";
  updateSend();
}

function toggleSidebar(open) {
  const wasOpen = sidebar.classList.contains("show");
  sidebar.classList.toggle("show", open);
  $("overlay").hidden = !open;
  if (open) setTimeout(() => $("closeBtn").focus(), 260);
  else if (wasOpen) $("menuBtn").focus();
}

input.addEventListener("input", resize);
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !matchMedia("(pointer: coarse)").matches) {
    e.preventDefault();
    send(input.value);
  }
});
$("form").addEventListener("submit", (e) => { e.preventDefault(); send(input.value); });
$("newChat").onclick = () => { active = freshChat(); toggleSidebar(false); render(); input.focus(); };
$("menuBtn").onclick = () => toggleSidebar(true);
$("closeBtn").onclick = $("overlay").onclick = () => toggleSidebar(false);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") toggleSidebar(false); });
matchMedia("(min-width: 769px)").addEventListener("change", () => toggleSidebar(false));

$("headerAvatar").append(avatar());
render();
