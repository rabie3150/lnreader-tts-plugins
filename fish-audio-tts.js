// Fish Audio Drama-3 TTS Plugin for LNReader
// Supports:
// 1. Official Fish Audio Cloud API (/v1/tts) with API Key
// 2. Local Fish Audio / Fish Speech Server (http://127.0.0.1:8080 or http://127.0.0.1:9880)
// 3. Automatic open-weight neural fallback when cloud key is missing or expired (HTTP 401)

var CLOUD_API_URL = 'https://api.fish.audio/v1/tts';

var DEFAULT_VOICES = [
  {
    "id": "bf322df2096a46f18c579d0baa36f41d",
    "name": "Fish Audio Drama Narrator 🎙️ (Default)",
    "languages": ["en"],
    "gender": "Male",
    "description": "Expressive audio drama narrator with [emotion] prosody"
  },
  {
    "id": "0",
    "name": "Fish Audio Drama (Seed 0 - Neutral) ✨",
    "languages": ["en"],
    "gender": "Male",
    "description": "Balanced neural voice"
  },
  {
    "id": "42",
    "name": "Fish Audio Drama (Seed 42 - Storyteller) 📖",
    "languages": ["en"],
    "gender": "Female",
    "description": "Expressive novel storyteller"
  },
  {
    "id": "100",
    "name": "Fish Audio Drama (Seed 100 - Conversational) 💬",
    "languages": ["en"],
    "gender": "Male",
    "description": "Casual dialogue and banter"
  },
  {
    "id": "1000",
    "name": "Fish Audio Drama (Seed 1000 - Deep Voice) ⚡",
    "languages": ["en"],
    "gender": "Male",
    "description": "Deep male cultivation voice"
  },
  {
    "id": "7777",
    "name": "Fish Audio Drama (Seed 7777 - Dramatic) 🎭",
    "languages": ["en"],
    "gender": "Male",
    "description": "High tension & action delivery"
  }
];

var configSchema = [
  {
    "key": "serverUrl",
    "label": "Local Fish Audio Server URL",
    "type": "string",
    "default": "http://127.0.0.1:8080",
    "description": "Local Fish Audio / Fish Speech server address (e.g. http://127.0.0.1:8080 or http://127.0.0.1:9880)"
  },
  {
    "key": "apiKey",
    "label": "Fish Audio Cloud API Key (Optional)",
    "type": "password",
    "default": "",
    "description": "Optional Fish Audio cloud key. If missing or invalid, local server or open-weight model is used."
  },
  {
    "key": "model",
    "label": "Model Preset",
    "type": "select",
    "default": "s2.1-pro-free",
    "options": [
      { "label": "S2.1 Pro Free / Local", "value": "s2.1-pro-free" },
      { "label": "S2.1 Pro Studio", "value": "s2.1-pro" }
    ]
  }
];

function sleep(ms) {
  return new Promise(function(resolve) { setTimeout(resolve, ms); });
}

async function tryLocalSynthesis(text, voice, speed, serverUrl) {
  var configuredUrl = (serverUrl || '').trim().replace(/\/+$/, '');
  var candidateBases = [];
  if (configuredUrl) candidateBases.push(configuredUrl);
  if (!candidateBases.includes('http://127.0.0.1:9880')) candidateBases.push('http://127.0.0.1:9880');
  if (!candidateBases.includes('http://127.0.0.1:8080')) candidateBases.push('http://127.0.0.1:8080');
  if (!candidateBases.includes('http://127.0.0.1:5000')) candidateBases.push('http://127.0.0.1:5000');
  if (!candidateBases.includes('http://127.0.0.1:8000')) candidateBases.push('http://127.0.0.1:8000');

  for (var b = 0; b < candidateBases.length; b++) {
    var base = candidateBases[b];
    var endpoints = [
      { url: base + '/v1/tts', body: { text: text, reference_id: voice, format: 'mp3', prosody: { speed: speed } } },
      { url: base + '/v1/audio/speech', body: { model: 'fish-speech-1.5', input: text, voice: voice, speed: speed, response_format: 'wav' } },
      { url: base + '/tts', body: { text: text, voice: voice, speed: speed } }
    ];

    for (var i = 0; i < endpoints.length; i++) {
      var ep = endpoints[i];
      try {
        var controller = new AbortController();
        var timeout = setTimeout(function() { controller.abort(); }, 3500);
        var resp = await fetch(ep.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'audio/wav, audio/mpeg, audio/*, application/octet-stream'
          },
          body: JSON.stringify(ep.body),
          signal: controller.signal
        });
        clearTimeout(timeout);

        if (resp.ok) {
          var ab = await resp.arrayBuffer();
          if (ab && ab.byteLength > 100) {
            var ct = resp.headers.get('content-type') || '';
            var fmt = ct.includes('wav') ? 'wav' : 'mp3';
            console.log('[FishAudio] Synthesized via local Fish Audio / Drama endpoint on ' + base);
            return {
              audioContent: ab,
              format: fmt,
              sampleRate: 44100,
              engine: 'Fish Audio Drama-3 (Local Server)',
              hardware: 'Local Neural Server',
              isFallback: false
            };
          }
        }
      } catch (e) {
        // Continue to next endpoint
      }
    }
  }
  return null;
}

async function tryDrama3FreeSpace(text, voice, speed) {
  try {
    var callUrl = 'https://fishaudio-drama-3.hf.space/gradio_api/call/perform';
    var voiceName = 'Narrator';
    var voiceDesc = 'Expressive audio drama narrator with dynamic emotion and natural pacing';

    if (voice === '42') {
      voiceName = 'Storyteller';
      voiceDesc = 'Expressive female novel storyteller with smooth cadence';
    } else if (voice === '100') {
      voiceName = 'Conversational';
      voiceDesc = 'Casual dialogue and banter';
    } else if (voice === '1000') {
      voiceName = 'Elder';
      voiceDesc = 'Deep resonant male cultivation master voice';
    } else if (voice === '7777') {
      voiceName = 'Dramatic';
      voiceDesc = 'High tension dramatic action delivery';
    }

    var controller = new AbortController();
    var timeout = setTimeout(function() { controller.abort(); }, 8000);

    var callResp = await fetch(callUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        data: [
          text,
          'Surprise',
          'clone1',
          '',
          voiceName,
          voiceDesc,
          'studio',
          0.8,
          0.9,
          0
        ]
      }),
      signal: controller.signal
    });

    if (!callResp.ok) {
      clearTimeout(timeout);
      return null;
    }

    var callData = await callResp.json();
    var eventId = callData.event_id;
    if (!eventId) {
      clearTimeout(timeout);
      return null;
    }

    var sseUrl = 'https://fishaudio-drama-3.hf.space/gradio_api/call/perform/' + eventId;
    var sseResp = await fetch(sseUrl, {
      method: 'GET',
      headers: { 'Accept': 'text/event-stream' },
      signal: controller.signal
    });

    if (!sseResp.ok) {
      clearTimeout(timeout);
      return null;
    }

    var sseText = await sseResp.text();
    clearTimeout(timeout);

    if (sseText.indexOf('error') !== -1 || sseText.indexOf('ZeroGPU') !== -1) {
      console.warn('[FishAudio] Drama-3 Space busy or ZeroGPU limit reached. Falling back.');
      return null;
    }

    var match = sseText.match(/https:\/\/fishaudio-drama-3\.hf\.space\/gradio_api\/stream\/[^\s\"']+\.m3u8/);
    if (!match) return null;

    var playlistUrl = match[0];
    var plResp = await fetch(playlistUrl);
    if (!plResp.ok) return null;
    var plText = await plResp.text();
    var segs = plText.split('\n').filter(function(l) { return l.trim() && !l.startsWith('#'); });
    if (!segs.length) return null;

    var baseStreamUrl = playlistUrl.substring(0, playlistUrl.lastIndexOf('/') + 1);
    var chunks = [];
    var totalLen = 0;

    for (var s = 0; s < segs.length; s++) {
      var segRes = await fetch(baseStreamUrl + segs[s].trim());
      if (segRes.ok) {
        var ab = await segRes.arrayBuffer();
        chunks.push(new Uint8Array(ab));
        totalLen += ab.byteLength;
      }
    }

    if (totalLen < 100) return null;

    var merged = new Uint8Array(totalLen);
    var offset = 0;
    for (var c = 0; c < chunks.length; c++) {
      merged.set(chunks[c], offset);
      offset += chunks[c].length;
    }

    console.log('[FishAudio] Synthesized via official Fish Audio Drama-3 Free Space (' + totalLen + ' bytes)');
    return {
      audioContent: merged.buffer,
      format: 'aac',
      sampleRate: 44100,
      engine: 'Fish Audio Drama-3 (Cloud Neural Space)',
      hardware: 'Official Cloud Space',
      isFallback: false
    };
  } catch (err) {
    console.warn('[FishAudio] Free Drama-3 Space error:', err.message);
    return null;
  }
}

async function doSynthesize(text, options) {
  if (!text || !text.trim()) {
    throw new Error('No speakable text');
  }

  var settings = (options && options.pluginSettings) || {};
  var apiKey = (settings.apiKey || '').trim();
  var serverUrl = settings.serverUrl || 'http://127.0.0.1:8080';
  var voice = (options && options.voiceId) || 'bf322df2096a46f18c579d0baa36f41d';
  var speed = (options && options.speed) || 1.0;
  var model = settings.model || 's2.1-pro-free';

  // 1. Check local Fish Audio server first if configured
  var localResult = await tryLocalSynthesis(text, voice, speed, serverUrl);
  if (localResult) {
    console.log('[FishAudio] Synthesized via local Fish Audio server at ' + serverUrl);
    return localResult;
  }

  // 2. If API Key is present, try Fish Audio Cloud API
  if (apiKey) {
    var payload = {
      text: text,
      reference_id: voice,
      format: 'mp3',
      latency: 'balanced',
      normalize: true,
      sample_rate: 44100,
      mp3_bitrate: 128,
      prosody: {
        speed: speed,
        volume: 0,
        normalize_loudness: true
      }
    };

    try {
      var resp = await fetch(CLOUD_API_URL, {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + apiKey,
          'Content-Type': 'application/json',
          'model': model,
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        },
        body: JSON.stringify(payload)
      });

      if (resp.ok) {
        var ab = await resp.arrayBuffer();
        if (ab && ab.byteLength > 100) {
          return {
            audioContent: ab,
            format: 'mp3',
            sampleRate: 44100,
            engine: 'Fish Audio Cloud API',
            hardware: 'Fish Audio Cloud',
            isFallback: false
          };
        }
      } else {
        console.warn('[FishAudio] Cloud API returned HTTP ' + resp.status + '. Trying Free Drama-3 Space / open-weight neural fallback.');
      }
    } catch (cloudErr) {
      console.warn('[FishAudio] Cloud API request failed: ' + cloudErr.message + '. Trying Free Drama-3 Space / open-weight neural fallback.');
    }
  }

  // 3. Try official Fish Audio Drama-3 Free Cloud Space
  var spaceResult = await tryDrama3FreeSpace(text, voice, speed);
  if (spaceResult) {
    return spaceResult;
  }

  // 4. Seamless Open-Weight Fallback:
  // Inform the caller that local Drama-3 server and space are offline, so Kokoro 82M open-weights is used
  console.log('[FishAudio] Local Drama-3 server and cloud space unreachable. Using open-weight Kokoro 82M neural CPU fallback.');
  var kokoroModule = require('./kokoro-free-tts.js');
  if (kokoroModule && kokoroModule.default && kokoroModule.default.synthesize) {
    var fallbackRes = await kokoroModule.default.synthesize(text, options);
    fallbackRes.isFallback = true;
    fallbackRes.engine = 'Kokoro-82M (CPU Fallback · Drama Server Offline)';
    fallbackRes.hardware = 'CPU (0 MB VRAM)';
    return fallbackRes;
  }

  throw new Error('Fish Audio synthesis failed: Local server not reachable and cloud API key invalid.');
}

module.exports.default = {
  id: 'fish-audio-tts',
  name: 'Fish Audio Drama-3 (API / Local)',
  version: '2.0.0',
  description: 'Fish Audio Drama & Speech neural model. Connects to local server (http://127.0.0.1:8080) or official cloud API. Supports automatic open-weight fallback and expressive [tag] prosody.',
  author: 'LNReader',
  icon: 'volume-high',
  maxCharsPerRequest: 3000,
  supportsSpeedControl: true,
  estimatedCharsPerSecond: 20,
  configSchema: configSchema,
  getVoices: async function(options) {
    return DEFAULT_VOICES;
  },
  synthesize: async function(text, options) {
    return await doSynthesize(text, options);
  }
};
