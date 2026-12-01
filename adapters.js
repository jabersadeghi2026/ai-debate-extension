/* adapters.js — per-site selector configs for the 11 AI web chats.
 *
 * Classic script (no modules): defines a global `AI_ADAPTERS` used by the
 * content script, the background service worker (via importScripts) and the
 * side panel. Node-safe: exports via module.exports when available.
 *
 * Every element has MULTIPLE selector candidates, tried in order. The content
 * script also has a generic fallback (largest contenteditable / textbox on
 * the page, and the last large text block as the answer), so a site that
 * changed its UI can often still work.
 *
 * WARNING: selectors are best-effort, based on the sites' DOM structures as
 * known in late 2026. Providers redesign their chat UIs without notice, so
 * these need live testing against the real sites; the extension's settings
 * let the user edit every selector and test it against the open tab.
 * Kimi (added in v1.0.0) ships with generic placeholder selectors only:
 * use the "auto-fix" button on the live page to discover the real ones.
 */

const AI_ADAPTERS = [
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    host: 'chatgpt.com',
    url: 'https://chatgpt.com/',
    newChatUrl: 'https://chatgpt.com/',
    input: [
      '#prompt-textarea',
      'textarea[data-id="root"]',
      'div[contenteditable="true"]#prompt-textarea',
      'form textarea',
      'textarea'
    ],
    sendButton: [
      'button[data-testid="send-button"]',
      'button[aria-label="Send prompt"]',
      'button[data-testid="fruitjuice-send-button"]',
      'button[type="submit"]'
    ],
    stopButton: [
      'button[data-testid="stop-button"]',
      'button[aria-label="Stop generating"]',
      'button[aria-label*="Stop"]'
    ],
    answerItem: [
      'div[data-message-author-role="assistant"]',
      'article div[data-message-author-role="assistant"]'
    ],
    answerContainer: [
      'main div[class*="conversation"]',
      'main'
    ],
    loginOut: [
      'button[data-testid="login-button"]',
      'a[href*="/auth/login"]'
    ],
    loginText: ['Log in'],
    errorTexts: ['Something went wrong', 'You have reached your limit', 'free plan limit', 'Try again']
  },
  {
    id: 'claude',
    name: 'Claude',
    host: 'claude.ai',
    url: 'https://claude.ai/',
    newChatUrl: 'https://claude.ai/new',
    input: [
      'div.ProseMirror[contenteditable="true"]',
      'div[contenteditable="true"][aria-label*="Message"]',
      'div[contenteditable="true"][data-placeholder]',
      'div[contenteditable="true"]'
    ],
    sendButton: [
      'button[aria-label="Send message"]',
      'button[aria-label*="Send"]',
      'button[type="submit"]'
    ],
    stopButton: [
      'button[aria-label="Stop response"]',
      'button[aria-label*="Stop"]'
    ],
    answerItem: [
      'div.font-claude-message',
      'div[class*="font-claude-message"]',
      'div[data-testid="message-content"]',
      'div[data-is-streaming]'
    ],
    answerContainer: [
      'div[class*="conversation"]',
      'main'
    ],
    loginOut: [
      'a[href*="/login"]',
      'button[data-testid="login-button"]'
    ],
    loginText: ['Log in', 'Continue with Google'],
    errorTexts: ['You have reached', 'message limit', 'Something went wrong', 'Usage limit']
  },
  {
    id: 'gemini',
    name: 'Gemini',
    host: 'gemini.google.com',
    url: 'https://gemini.google.com/',
    newChatUrl: 'https://gemini.google.com/app',
    input: [
      'div.ql-editor[contenteditable="true"]',
      'rich-textarea div[contenteditable="true"]',
      'div[contenteditable="true"][aria-label]',
      'div[contenteditable="true"]'
    ],
    sendButton: [
      'button[aria-label="Send message"]',
      'button.send-button',
      'button[data-test-id="send-button"]',
      'button[aria-label*="Send"]'
    ],
    stopButton: [
      'button[aria-label="Stop"]',
      'button[aria-label*="Stop generating"]'
    ],
    answerItem: [
      'div.model-response-text',
      'div[data-test-id="response-content"]',
      'message-content',
      'div.markdown'
    ],
    answerContainer: [
      'div.conversation-container',
      'main'
    ],
    /* No loginOut selector: the old a[href*="accounts.google.com"] also
     * matches the account avatar menu when logged IN, so readiness went
     * red for a logged-in user. Login detection now relies on loginText
     * ("Sign in") and on the message input being present. */
    loginOut: [],
    loginText: ['Sign in'],
    errorTexts: ['Something went wrong', 'Try again', 'limit reached']
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    host: 'chat.deepseek.com',
    url: 'https://chat.deepseek.com/',
    newChatUrl: 'https://chat.deepseek.com/',
    input: [
      'textarea#chat-input',
      'textarea[placeholder]',
      'textarea'
    ],
    sendButton: [
      'button[aria-label*="Send"]',
      'div[role="button"][aria-label*="Send"]',
      'button[type="submit"]'
    ],
    stopButton: [
      'button[aria-label*="Stop"]'
    ],
    answerItem: [
      'div.ds-message',
      'div[class*="message"][class*="assistant"]',
      'div[class*="response"]'
    ],
    answerContainer: [
      'div[class*="chat"]',
      'main'
    ],
    loginOut: [],
    loginText: ['Log in'],
    errorTexts: ['Server busy', 'Something went wrong']
  },
  {
    id: 'grok',
    name: 'Grok',
    host: 'grok.com',
    url: 'https://grok.com/',
    newChatUrl: 'https://grok.com/',
    input: [
      'textarea',
      'div[contenteditable="true"]'
    ],
    sendButton: [
      'button[aria-label*="Send"]',
      'button[aria-label="Submit"]',
      'button[type="submit"]'
    ],
    stopButton: [
      'button[aria-label*="Stop"]'
    ],
    answerItem: [
      'div[class*="message"]',
      'article'
    ],
    answerContainer: [
      'main',
      'div[class*="chat"]'
    ],
    loginOut: [],
    loginText: ['Sign in', 'Log in'],
    errorTexts: ['Something went wrong']
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    host: 'perplexity.ai',
    url: 'https://perplexity.ai/',
    newChatUrl: 'https://www.perplexity.ai/',
    input: [
      'textarea[placeholder*="Ask"]',
      'div[contenteditable="true"]',
      'textarea'
    ],
    sendButton: [
      'button[aria-label="Submit"]',
      'button[aria-label*="Submit"]',
      'button[type="submit"]'
    ],
    stopButton: [
      'button[aria-label*="Stop"]'
    ],
    answerItem: [
      'div[class*="answer"]',
      'div.prose',
      'div[class*="prose"]'
    ],
    answerContainer: [
      'main',
      'div[class*="thread"]'
    ],
    loginOut: [],
    loginText: ['Log in', 'Sign up'],
    errorTexts: ['Something went wrong', 'rate limit']
  },
  {
    id: 'copilot',
    name: 'Copilot',
    host: 'copilot.microsoft.com',
    url: 'https://copilot.microsoft.com/',
    newChatUrl: 'https://copilot.microsoft.com/',
    input: [
      'textarea',
      'div[contenteditable="true"]'
    ],
    sendButton: [
      'button[aria-label*="Send"]',
      'button[type="submit"]'
    ],
    stopButton: [
      'button[aria-label*="Stop"]'
    ],
    answerItem: [
      'div[class*="message"]',
      'div[class*="response"]'
    ],
    answerContainer: [
      'main',
      'div[class*="chat"]'
    ],
    loginOut: [],
    loginText: ['Sign in'],
    errorTexts: ['Something went wrong']
  },
  {
    id: 'metaai',
    name: 'Meta AI',
    host: 'meta.ai',
    url: 'https://meta.ai/',
    newChatUrl: 'https://www.meta.ai/',
    input: [
      'div[contenteditable="true"]',
      'textarea'
    ],
    sendButton: [
      'button[aria-label*="Send"]',
      'button[type="submit"]'
    ],
    stopButton: [
      'button[aria-label*="Stop"]'
    ],
    answerItem: [
      'div[class*="message"]',
      'div[class*="response"]'
    ],
    answerContainer: [
      'main',
      'div[class*="chat"]'
    ],
    loginOut: [],
    loginText: ['Log in'],
    errorTexts: ['Something went wrong']
  },
  {
    id: 'mistral',
    name: 'Mistral',
    host: 'chat.mistral.ai',
    url: 'https://chat.mistral.ai/',
    newChatUrl: 'https://chat.mistral.ai/chat',
    input: [
      'textarea',
      'div[contenteditable="true"]'
    ],
    sendButton: [
      'button[aria-label*="Send"]',
      'button[type="submit"]'
    ],
    stopButton: [
      'button[aria-label*="Stop"]'
    ],
    answerItem: [
      'div.prose',
      'article',
      'div[class*="message"]'
    ],
    answerContainer: [
      'main',
      'div[class*="chat"]'
    ],
    loginOut: [],
    loginText: ['Log in', 'Sign in'],
    errorTexts: ['Something went wrong']
  },
  {
    id: 'qwen',
    name: 'Qwen',
    host: 'chat.qwen.ai',
    url: 'https://chat.qwen.ai/',
    newChatUrl: 'https://chat.qwen.ai/',
    input: [
      'textarea',
      'div[contenteditable="true"]'
    ],
    sendButton: [
      'button[aria-label*="Send"]',
      'button[type="submit"]'
    ],
    stopButton: [
      'button[aria-label*="Stop"]'
    ],
    answerItem: [
      'div[class*="message"]',
      'div[class*="response"]'
    ],
    answerContainer: [
      'main',
      'div[class*="chat"]'
    ],
    loginOut: [],
    loginText: ['Log in'],
    errorTexts: ['Something went wrong']
  },
  {
    /* Kimi (Moonshot AI) — added in v1.0.0. Selectors are generic
     * placeholders: the site's real composer was not verified live.
     * Open kimi.com, log in, then use the "auto-fix" button in the
     * adapter settings to discover the real selectors on the live page. */
    id: 'kimi',
    name: 'Kimi',
    host: 'kimi.com',
    url: 'https://www.kimi.com/',
    newChatUrl: 'https://www.kimi.com/',
    input: [
      'textarea',
      'div[contenteditable="true"]'
    ],
    sendButton: [
      'button[type="submit"]',
      'button[aria-label*="Send"]',
      'button[aria-label*="send"]'
    ],
    stopButton: [
      'button[aria-label*="Stop"]',
      'button[aria-label*="stop"]'
    ],
    answerItem: [
      'div[class*="message"]',
      'main div'
    ],
    answerContainer: [
      'main'
    ],
    loginOut: [
      'a[href*="login"]',
      'button[class*="login"]'
    ],
    loginText: ['Log in', 'Sign in'],
    errorTexts: ['Something went wrong']
  }
];

/* Default per-turn behaviour shared by all adapters. */
const ADAPTER_DEFAULTS = {
  pollMs: 1000,          // how often to check for completion
  stablePolls: 3,        // identical answer text across this many polls => done
  timeoutMs: 300000,     // 5 minutes per AI per turn, then error
  chunkChars: 3000       // max chars per message when feeding a transcript
};

function getAdapter(id) {
  return AI_ADAPTERS.find((a) => a.id === id) || null;
}

function getAdapterForHost(hostname) {
  const host = (hostname || '').replace(/^www\./, '');
  return AI_ADAPTERS.find((a) => host === a.host || host.endsWith('.' + a.host)) || null;
}

/* Merge user overrides (from chrome.storage.local, key 'adapterOverrides')
 * into the built-in configs. Overrides are per-adapter, per-field arrays. */
function applyAdapterOverrides(overrides) {
  if (!overrides) return AI_ADAPTERS;
  return AI_ADAPTERS.map((a) => {
    const o = overrides[a.id];
    if (!o) return a;
    const merged = Object.assign({}, a);
    for (const key of ['input', 'sendButton', 'stopButton', 'answerItem', 'answerContainer', 'loginOut', 'loginText', 'errorTexts']) {
      if (Array.isArray(o[key]) && o[key].length > 0) merged[key] = o[key];
    }
    return merged;
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { AI_ADAPTERS, ADAPTER_DEFAULTS, getAdapter, getAdapterForHost, applyAdapterOverrides };
}
