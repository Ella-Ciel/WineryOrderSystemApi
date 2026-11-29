import { apiRequest, getUser, formatCurrency, escapeHtml } from './api.js';
import { getCachedWines } from './catalog.js';

const CHAT_STORAGE_KEY = 'ovc_sommelier_chat';
const QUICK_PROMPTS = [
  'What is the price range of your wines?',
  'Which wines are currently in stock?',
  'Do you offer delivery to my address?',
  'How should I store wine after opening?'
];

let chatState = null;

function createDefaultState() {
  return {
    backendSessionId: null,
    messages: [
      {
        role: 'bot',
        text: 'Welcome to Oak Vine Cellar. Ask me for wine prices, live bottle stock, storage tips, or delivery details.'
      }
    ]
  };
}

function loadChatState() {
  try {
    const raw = localStorage.getItem(CHAT_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && Array.isArray(parsed.messages) && parsed.messages.length) {
      chatState = parsed;
      return;
    }
  } catch {
    /* Fall back to default state */
  }
  chatState = createDefaultState();
  saveChatState();
}

function saveChatState() {
  localStorage.setItem(
    CHAT_STORAGE_KEY,
    JSON.stringify({
      backendSessionId: chatState.backendSessionId,
      messages: chatState.messages.slice(-50)
    })
  );
}

function renderMessages() {
  const feed = document.getElementById('chatMessages');
  if (!feed || !chatState) return;

  feed.innerHTML = chatState.messages.map(m => {
    if (m.role === 'user') {
      return `<div class="chat-bubble user">${escapeHtml(m.text)}</div>`;
    }
    const ref = m.replyTo
      ? `<div class="chat-reply-ref"><strong>Re:</strong><span>${escapeHtml(m.replyTo)}</span></div>`
      : '';
    return `<div class="chat-bubble bot">${ref}${escapeHtml(m.text)}</div>`;
  }).join('');

  feed.scrollTop = feed.scrollHeight;
}

function buildLocalFallbackReply(question) {
  const wines = getCachedWines();
  const q = question.toLowerCase();
  const inStock = wines.filter(w => w.stockQuantity > 0);

  if (q.includes('delivery') || q.includes('shipping')) {
    return 'We deliver across Metro Manila and surrounding provinces. Standard delivery takes 2 to 4 business days.';
  }
  if (inStock.length) {
    const picks = inStock.slice(0, 3).map(w => `• ${w.wineName} (${w.category}) — ${formatCurrency(w.price)} [${w.stockQuantity} in stock]`).join('\n');
    return `Here are available selections currently in our cellar:\n${picks}`;
  }
  return 'Please sign in or browse the Wines Catalog tab for live bottle availability.';
}

async function sendMessage(text) {
  const prompt = String(text || '').trim();
  if (!prompt) return;

  chatState.messages.push({ role: 'user', text: prompt });
  saveChatState();
  renderMessages();

  const feed = document.getElementById('chatMessages');
  const loader = document.createElement('div');
  loader.className = 'chat-bubble bot loading';
  loader.innerHTML = `
    <div class="chat-reply-ref"><strong>Re:</strong><span>${escapeHtml(prompt)}</span></div>
    <div class="chat-typing-row">
      <div class="typing-dots"><span></span><span></span><span></span></div>
      <span>Consulting cellar ledger...</span>
    </div>
  `;
  feed?.appendChild(loader);
  if (feed) feed.scrollTop = feed.scrollHeight;

  const input = document.getElementById('chatInput');
  const sendBtn = document.getElementById('chatSendBtn');
  if (input) input.disabled = true;
  if (sendBtn) sendBtn.disabled = true;

  const user = getUser();
  let replyText = '';
  try {
    const res = await apiRequest('/api/Chatbot/message', {
      method: 'POST',
      body: {
        userId: Number(user?.userId || 0),
        sessionId: chatState.backendSessionId ? Number(chatState.backendSessionId) : null,
        prompt
      }
    });
    if (res?.sessionId) {
      chatState.backendSessionId = Number(res.sessionId);
    }
    replyText = res?.response || res?.reply || (typeof res === 'string' ? res : '');
  } catch {
    replyText = buildLocalFallbackReply(prompt);
  } finally {
    loader.remove();
    if (input) input.disabled = false;
    if (sendBtn) sendBtn.disabled = false;
    input?.focus();
  }

  chatState.messages.push({
    role: 'bot',
    replyTo: prompt,
    text: replyText || buildLocalFallbackReply(prompt)
  });
  saveChatState();
  renderMessages();
}

export function openChatbot() {
  document.getElementById('chatbotRoot')?.classList.remove('hidden');
  document.getElementById('chatWidget')?.classList.remove('hidden');
  document.getElementById('chatInput')?.focus();
}

export function initChatbot() {
  loadChatState();
  renderMessages();

  const promptsEl = document.getElementById('chatQuickPrompts');
  if (promptsEl) {
    promptsEl.innerHTML = QUICK_PROMPTS
      .map(p => `<button class="prompt-chip" type="button" data-prompt="${escapeHtml(p)}">${escapeHtml(p)}</button>`)
      .join('');

    // Convert vertical mouse wheel to horizontal scroll
    promptsEl.addEventListener(
      'wheel',
      e => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          e.preventDefault();
          promptsEl.scrollLeft += e.deltaY;
        }
      },
      { passive: false }
    );

    // Enable click-and-drag horizontal scrolling
    let isDragging = false;
    let moved = false;
    let startX = 0;
    let startScrollLeft = 0;

    promptsEl.addEventListener('mousedown', e => {
      isDragging = true;
      moved = false;
      startX = e.clientX;
      startScrollLeft = promptsEl.scrollLeft;
      promptsEl.classList.add('dragging');
    });

    window.addEventListener('mousemove', e => {
      if (!isDragging) return;
      const walk = e.clientX - startX;
      if (Math.abs(walk) > 4) moved = true;
      promptsEl.scrollLeft = startScrollLeft - walk;
    });

    window.addEventListener('mouseup', () => {
      if (!isDragging) return;
      isDragging = false;
      promptsEl.classList.remove('dragging');
    });

    promptsEl.addEventListener('click', e => {
      if (moved) {
        moved = false;
        return;
      }
      const btn = e.target.closest('[data-prompt]');
      if (btn) sendMessage(btn.dataset.prompt);
    });
  }

  document.getElementById('chatFab')?.addEventListener('click', () => {
    document.getElementById('chatWidget')?.classList.toggle('hidden');
  });

  document.getElementById('chatCloseBtn')?.addEventListener('click', () => {
    document.getElementById('chatWidget')?.classList.add('hidden');
  });

  document.getElementById('chatForm')?.addEventListener('submit', e => {
    e.preventDefault();
    const input = document.getElementById('chatInput');
    const val = input.value;
    input.value = '';
    sendMessage(val);
  });
}