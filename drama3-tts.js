// Drama 3 AI Speech (Free) plugin for LNReader React Native JS runtime.
// Uses the reverse-engineered drama3.app speech generation and task polling API.
// Supports expressive emotion directing via narrative tags ([whispering], [sigh], [laughing], etc.)
// and 20 character voice presets.
// Automatically bootstraps an anonymous guest session and ephemeral API key on-the-fly.
// Runs on the JS thread; LNReader handles parallel chunk dispatching.

var PLUGIN_ID = 'drama3-tts';
var PLUGIN_NAME = 'Drama 3 AI Speech (Free)';
var PLUGIN_VERSION = '1.0.0';

var BASE_URL = 'https://drama3.app';
var BROWSER_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

var POLL_INTERVAL_MS = 1500;
var POLL_TIMEOUT_MS = 60000;

var VOICES = [
  // Male voices (14)
  { id: 'Adam', name: 'Adam (Male)', languages: ['en'], gender: 'male' },
  { id: 'Bill', name: 'Bill (Male)', languages: ['en'], gender: 'male' },
  { id: 'Brian', name: 'Brian (Male)', languages: ['en'], gender: 'male' },
  { id: 'Callum', name: 'Callum (Male)', languages: ['en'], gender: 'male' },
  { id: 'Charlie', name: 'Charlie (Male)', languages: ['en'], gender: 'male' },
  { id: 'Chris', name: 'Chris (Male)', languages: ['en'], gender: 'male' },
  { id: 'Daniel', name: 'Daniel (Male)', languages: ['en'], gender: 'male' },
  { id: 'Eric', name: 'Eric (Male)', languages: ['en'], gender: 'male' },
  { id: 'George', name: 'George (Male)', languages: ['en'], gender: 'male' },
  { id: 'Harry', name: 'Harry (Male)', languages: ['en'], gender: 'male' },
  { id: 'Liam', name: 'Liam (Male)', languages: ['en'], gender: 'male' },
  { id: 'River', name: 'River (Male)', languages: ['en'], gender: 'male' },
  { id: 'Roger', name: 'Roger (Male)', languages: ['en'], gender: 'male' },
  { id: 'Will', name: 'Will (Male)', languages: ['en'], gender: 'male' },
  // Female voices (6)
  { id: 'Alice', name: 'Alice (Female)', languages: ['en'], gender: 'female' },
  { id: 'Jessica', name: 'Jessica (Female)', languages: ['en'], gender: 'female' },
  { id: 'Laura', name: 'Laura (Female)', languages: ['en'], gender: 'female' },
  { id: 'Lily', name: 'Lily (Female)', languages: ['en'], gender: 'female' },
  { id: 'Matilda', name: 'Matilda (Female)', languages: ['en'], gender: 'female' },
  { id: 'Sarah', name: 'Sarah (Female)', languages: ['en'], gender: 'female' }
];

var cachedSession = null;

function sleep(ms) {
  return new Promise(function(resolve) { setTimeout(resolve, ms); });
}

function randId(n) {
  var len = n || 12;
  var chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  var out = '';
  for (var i = 0; i < len; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

async function ensureSession(settings) {
  var customApiKey = settings && settings.apiKey ? String(settings.apiKey).trim() : '';
  var customCookie = settings && settings.customCookie ? String(settings.customCookie).trim() : '';

  // Use user-provided credentials if both are provided
  if (customApiKey && customCookie) {
    return {
      apiKey: customApiKey,
      cookie: customCookie.indexOf('ZA_AUTH=') === 0 ? customCookie : 'ZA_AUTH=' + customCookie
    };
  }

  // Use cached session if still valid
  if (cachedSession && cachedSession.apiKey && cachedSession.cookie && Date.now() < cachedSession.expiresAt) {
    return cachedSession;
  }

  console.log('[Drama3] Bootstrapping anonymous guest session...');
  var fid = 'ln_' + randId(8) + '_' + Date.now().toString(36);

  // Step 1: POST /api/auth/guest
  var guestResp = await fetch(BASE_URL + '/api/auth/guest', {
    method: 'POST',
    headers: {
      'Accept': 'application/json, text/plain, */*',
      'Content-Type': 'application/json',
      'User-Agent': BROWSER_USER_AGENT
    },
    body: JSON.stringify({ fingerprint_id: fid })
  });

  if (!guestResp.ok) {
    var guestErr = await guestResp.text();
    throw new Error('Drama 3 guest bootstrap failed: HTTP ' + guestResp.status + ' ' + guestErr.slice(0, 100));
  }

  var guestData = await guestResp.json();
  if (!guestData || guestData.code !== 200) {
    throw new Error('Drama 3 guest login returned non-200 code: ' + JSON.stringify(guestData));
  }

  // Extract or synthesize ZA_AUTH cookie
  var cookieStr = '';
  var setCookieHeader = guestResp.headers && (guestResp.headers.get('set-cookie') || guestResp.headers.get('Set-Cookie'));
  if (setCookieHeader && setCookieHeader.indexOf('ZA_AUTH=') !== -1) {
    var parts = setCookieHeader.split(';');
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      if (p.indexOf('ZA_AUTH=') === 0) {
        cookieStr = p;
        break;
      }
    }
  }

  if (!cookieStr && guestData.token && guestData.user) {
    var payload = JSON.stringify({ token: guestData.token, user: guestData.user });
    cookieStr = 'ZA_AUTH=' + encodeURIComponent(payload);
  }

  if (!cookieStr) {
    throw new Error('Drama 3 failed to acquire ZA_AUTH cookie');
  }

  // Step 2: POST /api/keys/ensure
  var keyResp = await fetch(BASE_URL + '/api/keys/ensure', {
    method: 'POST',
    headers: {
      'Accept': 'application/json, text/plain, */*',
      'Content-Type': 'application/json',
      'Cookie': cookieStr,
      'User-Agent': BROWSER_USER_AGENT
    }
  });

  if (!keyResp.ok) {
    var keyErr = await keyResp.text();
    throw new Error('Drama 3 API key provisioning failed: HTTP ' + keyResp.status + ' ' + keyErr.slice(0, 100));
  }

  var keyData = await keyResp.json();
  var apiKey = (keyData && keyData.data && keyData.data.api_key) || (keyData && keyData.api_key);
  if (!apiKey) {
    throw new Error('Drama 3 failed to retrieve api_key: ' + JSON.stringify(keyData));
  }

  cachedSession = {
    apiKey: apiKey,
    cookie: cookieStr,
    expiresAt: Date.now() + 20 * 3600 * 1000 // Cache for 20 hours (token lasts 24h)
  };

  console.log('[Drama3] Session established (key=' + apiKey.slice(0, 10) + '...)');
  return cachedSession;
}

async function submitSpeech(text, voice, instruction, session) {
  var payload = {
    text: text.trim(),
    voice: voice || '',
    language_hint: 'en',
    instruction: instruction || null
  };

  var resp = await fetch(BASE_URL + '/api/speech/drama-3/generate', {
    method: 'POST',
    headers: {
      'Accept': 'application/json, text/plain, */*',
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + session.apiKey,
      'Cookie': session.cookie,
      'User-Agent': BROWSER_USER_AGENT
    },
    body: JSON.stringify(payload)
  });

  var status = resp.status;
  var data = null;
  try {
    data = await resp.json();
  } catch (e) {
    var rawText = await resp.text();
    data = { raw_text: rawText };
  }

  var msg = (data && data.message) || '';
  var codeVal = (data && data.code) || status;

  if (status === 400 || status === 402 || status === 404 || codeVal === 400 || codeVal === 402 || codeVal === 404) {
    if (msg.indexOf('Insufficient credits') !== -1 ||
        msg.indexOf('Credit account not found') !== -1 ||
        msg.indexOf('No credit') !== -1) {
      cachedSession = null; // Invalidate session so next chunk can retry
      var quotaErr = new Error('Drama 3 quota: ' + msg);
      quotaErr.quotaExceeded = true;
      throw quotaErr;
    }
  }

  if (!resp.ok || !data || data.code !== 200) {
    throw new Error('Drama 3 generate error: HTTP ' + status + ' ' + (msg || JSON.stringify(data).slice(0, 120)));
  }

  var taskData = data.data || {};
  var taskId = taskData.task_id || data.task_id;
  if (!taskId) {
    throw new Error('Drama 3 submit returned no task_id: ' + JSON.stringify(data));
  }

  // Check if audio URL was already produced synchronously
  var audioUrl = taskData.audio_url || (taskData.response && taskData.response.audio_url);
  return { taskId: taskId, audioUrl: audioUrl };
}

async function pollTask(taskId, session) {
  var deadline = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await sleep(POLL_INTERVAL_MS);

    var resp = await fetch(BASE_URL + '/api/speech/drama-3/status?task_id=' + encodeURIComponent(taskId), {
      method: 'GET',
      headers: {
        'Accept': 'application/json, text/plain, */*',
        'Authorization': 'Bearer ' + session.apiKey,
        'Cookie': session.cookie,
        'User-Agent': BROWSER_USER_AGENT
      }
    });

    if (!resp.ok) {
      var errText = await resp.text();
      throw new Error('Drama 3 poll HTTP ' + resp.status + ': ' + errText.slice(0, 120));
    }

    var data = await resp.json();
    var task = (data && data.data) || data || {};
    var currentStatus = String(task.status || '').toUpperCase();

    if (currentStatus === 'SUCCESS') {
      var audioUrl = task.audio_url || (task.response && task.response.audio_url);
      if (!audioUrl) {
        throw new Error('Drama 3 task SUCCESS but audio_url missing: ' + JSON.stringify(task));
      }
      return audioUrl;
    }

    if (currentStatus === 'FAILED') {
      var errMsg = task.error_message || 'Task failed on server';
      throw new Error('Drama 3 synthesis task failed: ' + errMsg);
    }
  }

  throw new Error('Drama 3 task ' + taskId + ' timed out after ' + (POLL_TIMEOUT_MS / 1000) + 's');
}

async function downloadAudio(audioUrl) {
  // Public Goglo AI CDN — no auth header required
  var resp = await fetch(audioUrl, {
    method: 'GET',
    headers: {
      'User-Agent': BROWSER_USER_AGENT
    }
  });

  if (!resp.ok) {
    throw new Error('Drama 3 audio download failed: HTTP ' + resp.status);
  }

  var buffer = await resp.arrayBuffer();
  return new Uint8Array(buffer);
}

module.exports.default = {
  id: PLUGIN_ID,
  name: PLUGIN_NAME,
  version: PLUGIN_VERSION,
  description:
    'Free Drama 3 expressive narrative speech synthesis with emotion tags ([whispering], [sigh], [laughing], etc.) and 20 character voices. Returns 44.1 kHz MP3 audio.',
  maxCharsPerRequest: 1000,
  supportsSpeedControl: false,
  estimatedCharsPerSecond: 15,

  configSchema: [
    {
      key: 'voice',
      type: 'select',
      label: 'Voice',
      defaultValue: 'Adam',
      options: VOICES.map(function(v) {
        return { label: v.name, value: v.id };
      })
    },
    {
      key: 'instruction',
      type: 'string',
      label: 'Style / Acting Direction',
      defaultValue: '',
      description: 'Optional director instruction (e.g. "Suspenseful with breathless tension" or "Warm storytelling")'
    },
    {
      key: 'apiKey',
      type: 'password',
      label: 'Custom API Key (Optional)',
      defaultValue: '',
      description: 'Leave empty for automatic anonymous guest session, or supply your own sk-... API key'
    },
    {
      key: 'customCookie',
      type: 'password',
      label: 'Custom ZA_AUTH Cookie (Optional)',
      defaultValue: '',
      description: 'Leave empty for automatic anonymous session, or supply your session cookie'
    }
  ],

  getVoices: async function () {
    return VOICES.map(function(v) {
      return {
        id: v.id,
        name: v.name,
        languages: v.languages,
        gender: v.gender
      };
    });
  },

  synthesize: async function (text, options) {
    if (!text || !/\p{L}|\p{N}/u.test(text)) {
      console.log('[Drama3] SKIP empty/non-speakable text');
      throw new Error('No speakable text');
    }

    var settings = (options && options.pluginSettings) || {};
    var voiceId = (options && options.voiceId) || settings.voice || 'Adam';
    var instruction = settings.instruction || '';

    console.log('[Drama3] synthesize START len=' + text.length + ' voice=' + voiceId);

    try {
      var session = await ensureSession(settings);
      var subResult = await submitSpeech(text, voiceId, instruction, session);
      var audioUrl = subResult.audioUrl;

      if (!audioUrl) {
        audioUrl = await pollTask(subResult.taskId, session);
      }

      console.log('[Drama3] task completed, downloading from CDN...');
      var audio = await downloadAudio(audioUrl);
      console.log('[Drama3] FINAL audio=' + audio.length + ' bytes');

      return {
        audioContent: audio.buffer,
        format: 'mp3',
        sampleRate: 44100,
        engine: 'Drama 3 AI Speech',
        hardware: 'Cloudflare CDN',
        isFallback: false
      };
    } catch (err) {
      console.warn('[Drama3] Drama 3 API unavailable (' + err.message + '). Routing to open-weight Kokoro CPU fallback.');
      var kokoroModule = require('./kokoro-free-tts.js');
      if (kokoroModule && kokoroModule.default && kokoroModule.default.synthesize) {
        var fallbackRes = await kokoroModule.default.synthesize(text, options);
        fallbackRes.isFallback = true;
        fallbackRes.engine = 'Kokoro-82M (CPU Fallback · Drama 3 Quota/Offline)';
        fallbackRes.hardware = 'CPU (0 MB VRAM)';
        return fallbackRes;
      }
      throw err;
    }
  }
};
