const defaultConfig = {
    apiEndpoint: 'https://api.openai.com/v1/chat/completions',
    apiKey: '',
    modelName: 'gpt-4o-mini',
    systemPrompt: 'تو جارویس (J.A.R.V.I.S) هستی، یک دستیار هوش مصنوعی بسیار باهوش، مودب، دقیق و سریع که به زبان فارسی صحبت می‌کند. اگر دستوری برای کنترل گوشی یا سیستم داده شد، آن را با ساختار JSON مشخص برگردان.',
    temperature: 0.7,
    autoSpeak: true,
    googleClientId: ''
};

let config = JSON.parse(localStorage.getItem('jarvis_config')) || defaultConfig;
let chatHistory = JSON.parse(localStorage.getItem('jarvis_history')) || [];
let attachedFile = null;

const chatBox = document.getElementById('chatBox');
const userInput = document.getElementById('userInput');
const sendBtn = document.getElementById('sendBtn');
const voiceBtn = document.getElementById('voiceBtn');
const attachBtn = document.getElementById('attachBtn');
const fileInput = document.getElementById('fileInput');
const filePreviewBar = document.getElementById('filePreviewBar');
const fileNamePreview = document.getElementById('fileNamePreview');
const removeFileBtn = document.getElementById('removeFileBtn');
const statusText = document.getElementById('statusText');
const reactorStatus = document.getElementById('reactorStatus');
const bridgeStatus = document.getElementById('bridgeStatus');

const settingsModal = document.getElementById('settingsModal');
document.getElementById('settingsBtn').onclick = () => openSettings();
document.getElementById('closeSettingsBtn').onclick = () => settingsModal.classList.add('hidden');
document.getElementById('saveSettingsBtn').onclick = () => saveSettings();
document.getElementById('clearChatBtn').onclick = () => clearHistory();
document.getElementById('temperature').oninput = (e) => {
    document.getElementById('tempVal').innerText = e.target.value;
};

if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(console.error);
}

function hasAndroidBridge() {
    return typeof window.JarvisAndroidBridge !== 'undefined';
}

if (hasAndroidBridge()) {
    bridgeStatus.innerText = 'فعال (متصل به هسته اندروید / دسترسی صفحه)';
    bridgeStatus.style.color = '#00f3ff';
}

chatHistory.forEach(msg => appendMessage(msg.role === 'user' ? 'user' : 'ai', msg.displayContent || msg.content));

function openSettings() {
    document.getElementById('apiEndpoint').value = config.apiEndpoint;
    document.getElementById('apiKey').value = config.apiKey;
    document.getElementById('modelName').value = config.modelName;
    document.getElementById('systemPrompt').value = config.systemPrompt;
    document.getElementById('temperature').value = config.temperature;
    document.getElementById('tempVal').innerText = config.temperature;
    document.getElementById('autoSpeak').checked = config.autoSpeak;
    document.getElementById('googleClientId').value = config.googleClientId || '';
    settingsModal.classList.remove('hidden');
}

function saveSettings() {
    config = {
        apiEndpoint: document.getElementById('apiEndpoint').value.trim(),
        apiKey: document.getElementById('apiKey').value.trim(),
        modelName: document.getElementById('modelName').value.trim(),
        systemPrompt: document.getElementById('systemPrompt').value.trim(),
        temperature: parseFloat(document.getElementById('temperature').value),
        autoSpeak: document.getElementById('autoSpeak').checked,
        googleClientId: document.getElementById('googleClientId').value.trim()
    };
    localStorage.setItem('jarvis_config', JSON.stringify(config));
    settingsModal.classList.add('hidden');
    setStatus('تنظیمات ذخیره شد');
}

function clearHistory() {
    chatHistory = [];
    localStorage.removeItem('jarvis_history');
    chatBox.innerHTML = '';
    appendMessage('ai', 'تاریخچه پاک شد. دستور جدید شما چیست؟');
    settingsModal.classList.add('hidden');
}

function setStatus(text, mode = '') {
    statusText.innerText = text;
    reactorStatus.className = 'arc-reactor ' + mode;
}

function appendMessage(sender, text) {
    const div = document.createElement('div');
    div.className = `message ${sender === 'user' ? 'user-msg' : 'ai-msg'}`;
    div.textContent = text;
    chatBox.appendChild(div);
    chatBox.scrollTop = chatBox.scrollHeight;
}

attachBtn.onclick = () => fileInput.click();
fileInput.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    if (file.type.startsWith('image/')) {
        reader.onload = () => {
            attachedFile = { name: file.name, type: 'image', content: reader.result };
            showFilePreview(file.name);
        };
        reader.readAsDataURL(file);
    } else {
        reader.onload = () => {
            attachedFile = { name: file.name, type: 'text', content: reader.result };
            showFilePreview(file.name);
        };
        reader.readAsText(file);
    }
};

function showFilePreview(name) {
    fileNamePreview.innerText = `📎 ${name}`;
    filePreviewBar.classList.remove('hidden');
}

removeFileBtn.onclick = () => {
    attachedFile = null;
    fileInput.value = '';
    filePreviewBar.classList.add('hidden');
};

sendBtn.onclick = sendMessage;
userInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
});

async function sendMessage() {
    const text = userInput.value.trim();
    if (!text && !attachedFile) return;

    if (!config.apiKey && config.apiEndpoint.includes('openai')) {
        appendMessage('ai', '⚠️ لطفاً ابتدا کلید API خود را در بخش تنظیمات وارد کنید.');
        openSettings();
        return;
    }

    let displayMsg = text;
    let apiContent = text;

    if (attachedFile) {
        displayMsg += `\n[فایل پیوست: ${attachedFile.name}]`;
        if (attachedFile.type === 'text') {
            apiContent = `${text}\n\nمحتوای فایل (${attachedFile.name}):\n${attachedFile.content}`;
        } else if (attachedFile.type === 'image') {
            apiContent = [
                { type: 'text', text: text || 'این تصویر را با دقت تحلیل کن.' },
                { type: 'image_url', image_url: { url: attachedFile.content } }
            ];
        }
    }

    appendMessage('user', displayMsg);
    userInput.value = '';
    removeFileBtn.click();

    chatHistory.push({ role: 'user', content: apiContent, displayContent: displayMsg });
    setStatus('در حال پردازش...', 'thinking');

    try {
        const messagesPayload = [
            { role: 'system', content: config.systemPrompt },
            ...chatHistory.slice(-15).map(m => ({ role: m.role, content: m.content }))
        ];

        const response = await fetch(config.apiEndpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(config.apiKey ? { 'Authorization': `Bearer ${config.apiKey}` } : {})
            },
            body: JSON.stringify({
                model: config.modelName,
                messages: messagesPayload,
                temperature: config.temperature
            })
        });

        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || 'خطا در ارتباط با API');

        const aiReply = data.choices[0].message.content;
        appendMessage('ai', aiReply);
        chatHistory.push({ role: 'assistant', content: aiReply });
        localStorage.setItem('jarvis_history', JSON.stringify(chatHistory));

        tryExecuteAndroidAction(aiReply);
        if (config.autoSpeak) speakText(aiReply);
        setStatus('سیستم آماده است');
    } catch (err) {
        appendMessage('ai', `❌ خطا: ${err.message}`);
        setStatus('خطا در اتصال');
    }
}

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let isRecording = false;

if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.lang = 'fa-IR';
    recognition.interimResults = false;
    recognition.onstart = () => {
        isRecording = true;
        voiceBtn.classList.add('recording');
        setStatus('در حال گوش دادن...', 'listening');
    };
    recognition.onresult = (event) => {
        userInput.value = event.results[0][0].transcript;
        sendMessage();
    };
    recognition.onend = () => {
        isRecording = false;
        voiceBtn.classList.remove('recording');
        if (statusText.innerText.includes('گوش دادن')) setStatus('سیستم آماده است');
    };
}

voiceBtn.onclick = () => {
    if (!recognition) return alert('مرورگر شما از تشخیص گفتار پشتیبانی نمی‌کند.');
    isRecording ? recognition.stop() : recognition.start();
};

function speakText(text) {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'fa-IR';
    utterance.rate = 1.05;
    window.speechSynthesis.speak(utterance);
}

document.getElementById('googleConnectBtn').onclick = () => {
    if (!config.googleClientId) {
        alert('برای اتصال به حساب گوگل، ابتدا Google Client ID خود را در تنظیمات وارد کنید.');
        openSettings();
        return;
    }
    const redirectUri = window.location.origin + window.location.pathname;
    const scope = encodeURIComponent('openid profile email https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/gmail.readonly');
    window.location.href = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${config.googleClientId}&redirect_uri=${redirectUri}&response_type=token&scope=${scope}`;
};

function tryExecuteAndroidAction(aiReply) {
    if (!hasAndroidBridge()) return;
    try {
        const match = aiReply.match(/\{[\s\S]*"action"[\s\S]*\}/);
        if (match) {
            window.JarvisAndroidBridge.performAction(match[0]);
        }
    } catch (e) {
        console.warn('Bridge error:', e);
    }
}
