// DOM Elements
const sidebar = document.getElementById('sidebar');
const sidebarToggle = document.getElementById('sidebar-toggle');
const chatMessages = document.getElementById('chat-messages');
const welcomeScreen = document.getElementById('welcome-screen');
const chatForm = document.getElementById('chat-form');
const userInput = document.getElementById('user-input');
const sendBtn = document.getElementById('send-btn');
const newChatBtn = document.getElementById('new-chat-btn');
const modelSelect = document.getElementById('model-select');
const clearChatBtn = document.getElementById('clear-chat-btn');
const activeChatTitle = document.getElementById('active-chat-title');
const activeModelBadge = document.getElementById('active-model-badge');
const historyList = document.getElementById('history-list');

// Application State
let conversations = JSON.parse(localStorage.getItem('groq_conversations')) || [];
let currentConversationId = localStorage.getItem('groq_current_id') || null;
let isStreaming = false;

// Configure Marked Markdown Parser with custom code blocks
marked.use({
    renderer: {
        code(code, infostring, escaped) {
            const lang = infostring || 'plaintext';
            // Extract literal code text from marked block
            const cleanCode = typeof code === 'object' ? code.text : code;
            return `
                <div class="code-block-container">
                    <div class="code-header">
                        <span class="code-lang">${lang}</span>
                        <button class="copy-code-btn" onclick="copyCode(this)">
                            <i class="fa-regular fa-copy"></i> <span>Copy</span>
                        </button>
                    </div>
                    <pre><code class="hljs language-${lang}">${escapeHtml(cleanCode)}</code></pre>
                </div>
            `;
        }
    }
});

// HTML Escape helper for code block injection
function escapeHtml(text) {
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// Copy Code helper
window.copyCode = async function(button) {
    const container = button.closest('.code-block-container');
    const codeEl = container.querySelector('code');
    const text = codeEl.textContent;

    try {
        await navigator.clipboard.writeText(text);
        const icon = button.querySelector('i');
        const span = button.querySelector('span');
        
        icon.className = 'fa-solid fa-check';
        span.textContent = 'Copied!';
        button.style.color = '#10b981';
        
        setTimeout(() => {
            icon.className = 'fa-regular fa-copy';
            span.textContent = 'Copy';
            button.style.color = '';
        }, 2000);
    } catch (err) {
        console.error('Failed to copy text: ', err);
    }
};

// Generate UUID
function generateId() {
    return crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 15);
}

// Initialise App
function init() {
    // Event Listeners
    sidebarToggle.addEventListener('click', () => {
        sidebar.classList.toggle('open');
    });

    // Close sidebar clicking outside on mobile
    document.addEventListener('click', (e) => {
        if (window.innerWidth <= 768 && 
            !sidebar.contains(e.target) && 
            !sidebarToggle.contains(e.target) && 
            sidebar.classList.contains('open')) {
            sidebar.classList.remove('open');
        }
    });

    userInput.addEventListener('input', handleInputResize);
    chatForm.addEventListener('submit', handleFormSubmit);
    newChatBtn.addEventListener('click', startNewChat);
    clearChatBtn.addEventListener('click', clearCurrentChat);
    modelSelect.addEventListener('change', handleModelChange);

    // Quick prompts click listener
    document.querySelectorAll('.quick-prompt-card').forEach(card => {
        card.addEventListener('click', () => {
            const prompt = card.getAttribute('data-prompt');
            userInput.value = prompt;
            handleInputResize();
            userInput.focus();
            handleFormSubmit();
        });
    });

    // Load conversation or welcome screen
    if (currentConversationId) {
        const current = conversations.find(c => c.id === currentConversationId);
        if (current) {
            loadConversation(current);
        } else {
            startNewChat();
        }
    } else {
        startNewChat();
    }

    renderHistory();
}

// Resizing input text area
function handleInputResize() {
    userInput.style.height = 'auto';
    userInput.style.height = userInput.scrollHeight + 'px';
    sendBtn.disabled = userInput.value.trim() === '' || isStreaming;
}

// Model Select change handler
function handleModelChange() {
    if (currentConversationId) {
        const current = conversations.find(c => c.id === currentConversationId);
        if (current) {
            current.model = modelSelect.value;
            saveConversations();
            updateModelBadge(current.model);
        }
    }
}

// Update model display badge
function updateModelBadge(modelName) {
    let readable = 'Llama 3.3';
    if (modelName.includes('llama3-8b')) readable = 'Llama 3 8B';
    if (modelName.includes('mixtral')) readable = 'Mixtral 8x7B';
    if (modelName.includes('gemma')) readable = 'Gemma 2';
    
    activeModelBadge.textContent = readable;
}

// Save to localStorage
function saveConversations() {
    localStorage.setItem('groq_conversations', JSON.stringify(conversations));
    localStorage.setItem('groq_current_id', currentConversationId);
}

// Render conversation list in sidebar
function renderHistory() {
    historyList.innerHTML = '';
    
    if (conversations.length === 0) {
        historyList.innerHTML = `<div class="history-empty">No conversations yet</div>`;
        return;
    }

    conversations.forEach(chat => {
        const item = document.createElement('div');
        item.className = `history-item ${chat.id === currentConversationId ? 'active' : ''}`;
        item.setAttribute('data-id', chat.id);
        
        item.innerHTML = `
            <div class="history-item-details">
                <i class="fa-regular fa-message"></i>
                <span class="history-title">${escapeHtml(chat.title)}</span>
            </div>
            <button class="history-delete-btn" title="Delete conversation">
                <i class="fa-solid fa-trash-can"></i>
            </button>
        `;

        item.addEventListener('click', (e) => {
            // Prevent trigger if clicking delete button
            if (e.target.closest('.history-delete-btn')) {
                deleteConversation(chat.id);
                return;
            }
            if (chat.id !== currentConversationId) {
                loadConversation(chat);
            }
            if (window.innerWidth <= 768) {
                sidebar.classList.remove('open');
            }
        });

        historyList.appendChild(item);
    });
}

// Load a specific conversation
function loadConversation(chat) {
    currentConversationId = chat.id;
    localStorage.setItem('groq_current_id', currentConversationId);
    
    // Set UI states
    activeChatTitle.textContent = chat.title;
    modelSelect.value = chat.model;
    updateModelBadge(chat.model);
    
    // Clear chat screen
    chatMessages.innerHTML = '';
    welcomeScreen.style.display = 'none';

    // Render messages
    chat.messages.forEach(msg => {
        appendMessage(msg.role, msg.content, false);
    });

    scrollToBottom();
    renderHistory();
}

// Start clean new chat
function startNewChat() {
    currentConversationId = null;
    localStorage.removeItem('groq_current_id');
    
    activeChatTitle.textContent = 'New Conversation';
    updateModelBadge(modelSelect.value);
    
    chatMessages.innerHTML = '';
    chatMessages.appendChild(welcomeScreen);
    welcomeScreen.style.display = 'block';
    
    userInput.value = '';
    handleInputResize();
    renderHistory();
}

// Clear active chat message list
function clearCurrentChat() {
    if (!currentConversationId) return;
    
    const index = conversations.findIndex(c => c.id === currentConversationId);
    if (index !== -1) {
        conversations[index].messages = [];
        conversations[index].title = "New Conversation";
        saveConversations();
        loadConversation(conversations[index]);
    }
}

// Delete specific conversation
function deleteConversation(id) {
    conversations = conversations.filter(c => c.id !== id);
    saveConversations();
    
    if (currentConversationId === id) {
        startNewChat();
    } else {
        renderHistory();
    }
}

// Scroll to bottom helper
function scrollToBottom() {
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// Append visual message bubble to UI
function appendMessage(role, content, isNew = true) {
    // Remove welcome screen if visible
    if (welcomeScreen.parentNode === chatMessages && chatMessages.contains(welcomeScreen)) {
        chatMessages.removeChild(welcomeScreen);
    }

    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${role === 'user' ? 'user' : 'bot'}`;
    
    const avatarChar = role === 'user' ? 'U' : '<i class="fa-solid fa-robot"></i>';
    const senderName = role === 'user' ? 'You' : 'AI Assistant';

    messageDiv.innerHTML = `
        <div class="message-avatar">${avatarChar}</div>
        <div class="message-content-wrapper">
            <span class="message-sender">${senderName}</span>
            <div class="message-bubble"></div>
        </div>
    `;

    chatMessages.appendChild(messageDiv);
    
    const bubble = messageDiv.querySelector('.message-bubble');
    
    if (role === 'user') {
        bubble.textContent = content;
    } else {
        // If content is empty initially (waiting for stream)
        if (content) {
            bubble.innerHTML = marked.parse(content);
            highlightCodeBlocks(bubble);
        }
    }
    
    if (isNew) {
        scrollToBottom();
    }
    
    return bubble;
}

// Append Typing Indicator
function appendTypingIndicator() {
    const indicatorDiv = document.createElement('div');
    indicatorDiv.className = 'message bot typing-msg';
    
    indicatorDiv.innerHTML = `
        <div class="message-avatar"><i class="fa-solid fa-robot"></i></div>
        <div class="message-content-wrapper">
            <span class="message-sender">AI Assistant</span>
            <div class="message-bubble">
                <div class="typing-indicator">
                    <span></span>
                    <span></span>
                    <span></span>
                </div>
            </div>
        </div>
    `;
    
    chatMessages.appendChild(indicatorDiv);
    scrollToBottom();
    return indicatorDiv;
}

// Apply syntax highlighting
function highlightCodeBlocks(container) {
    container.querySelectorAll('pre code').forEach((block) => {
        hljs.highlightElement(block);
    });
}

// Form submit handler
async function handleFormSubmit(e) {
    if (e) e.preventDefault();
    
    const content = userInput.value.trim();
    if (!content || isStreaming) return;

    // Reset input states
    userInput.value = '';
    handleInputResize();
    isStreaming = true;
    sendBtn.disabled = true;

    // Create a new conversation in storage if none active
    if (!currentConversationId) {
        const newChat = {
            id: generateId(),
            title: content.length > 30 ? content.substring(0, 30) + '...' : content,
            model: modelSelect.value,
            messages: []
        };
        conversations.unshift(newChat);
        currentConversationId = newChat.id;
        saveConversations();
        loadConversation(newChat);
    }

    // Append User Message to UI
    appendMessage('user', content);

    // Get current active conversation
    const activeChat = conversations.find(c => c.id === currentConversationId);
    if (!activeChat) return;

    // Update title if it was default
    if (activeChat.messages.length === 0 && activeChat.title === "New Conversation") {
        activeChat.title = content.length > 25 ? content.substring(0, 25) + '...' : content;
        activeChatTitle.textContent = activeChat.title;
        renderHistory();
    }

    // Push message to conversation object
    activeChat.messages.push({ role: 'user', content: content });
    saveConversations();

    // Show Typing Indicator
    const typingIndicator = appendTypingIndicator();

    // Setup Bot Streaming Bubble
    let botBubble = null;
    let accumulatedText = "";

    try {
        const response = await fetch('/chat', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                messages: activeChat.messages,
                model: activeChat.model
            })
        });

        // Remove typing indicator as soon as connection succeeds
        if (chatMessages.contains(typingIndicator)) {
            chatMessages.removeChild(typingIndicator);
        }

        if (!response.ok) {
            throw new Error(`Server returned HTTP ${response.status}`);
        }

        // Setup streaming body reader
        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        
        // Append Bot message bubble (initially empty)
        botBubble = appendMessage('assistant', '');

        let done = false;
        while (!done) {
            const { value, done: doneReading } = await reader.read();
            done = doneReading;
            
            if (value) {
                const chunk = decoder.decode(value, { stream: !done });
                accumulatedText += chunk;
                
                // Parse markdown in real-time
                botBubble.innerHTML = marked.parse(accumulatedText);
                highlightCodeBlocks(botBubble);
                scrollToBottom();
            }
        }

        // Add assistant response to storage
        activeChat.messages.push({ role: 'assistant', content: accumulatedText });
        saveConversations();
        renderHistory();

    } catch (err) {
        console.error('Error during chat stream:', err);
        
        if (chatMessages.contains(typingIndicator)) {
            chatMessages.removeChild(typingIndicator);
        }

        if (!botBubble) {
            botBubble = appendMessage('assistant', '');
        }
        
        botBubble.innerHTML = `<span style="color: #ef4444;"><i class="fa-solid fa-triangle-exclamation"></i> Error streaming response: ${err.message}</span>`;
    } finally {
        isStreaming = false;
        handleInputResize();
    }
}

// Run init on load
document.addEventListener('DOMContentLoaded', init);
