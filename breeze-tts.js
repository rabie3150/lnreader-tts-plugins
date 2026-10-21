// Breeze-TTS-2 (Breeze-TTS.cpp / Local Neural TTS) Plugin for LNReader
// Supports:
// 1. Local Breeze-TTS-2.cpp HTTP server (http://127.0.0.1:8137 / http://127.0.0.1:8080)
// 2. Direct breeze-cli.exe fallback on Windows (Vulkan RTX 3500 Ada acceleration)
// 3. Open-weight neural fallback via Kokoro 82M to prevent synthesis failure

var PLUGIN_ID = 'breeze-tts';
var PLUGIN_NAME = 'Breeze-TTS-2 (Local / Open-Weight)';
var PLUGIN_VERSION = '1.1.0';

var VOICES = [
  {
    "id": "breeze_narrator",
    "name": "Breeze Narrator 🎙️ (Bilingual English/Chinese)",
    "lang": "en-US",
    "gender": "Male"
  },
  {
    "id": "breeze_drama_actor",
    "name": "Breeze Drama Actor 🎭 (Expressive Prosody Tags)",
    "lang": "en-US",
    "gender": "Male"
  },
  {
    "id": "breeze_female_warm",
    "name": "Breeze Warm Female ✨",
    "lang": "en-US",
    "gender": "Female"
  },
  {
    "id": "breeze_male_deep",
    "name": "Breeze Deep Voice ⚡",
    "lang": "en-US",
    "gender": "Male"
  },
  {
    "id": "breeze_tw_natural",
    "name": "Breeze Natural Conversational 🌸",
    "lang": "zh-TW",
    "gender": "Female"
  }
];

var VOICE_INSTRUCTIONS = {
  "breeze_narrator": "A deep, calm, narrative voice suitable for an epic fantasy audiobook. Speak clearly and naturally.",
  "breeze_drama_actor": "An expressive theatrical drama actor with dynamic emotional pacing and dramatic tension.",
  "breeze_female_warm": "A warm, thoughtful young woman with a clear, calm delivery.",
  "breeze_male_deep": "A resonant, deep, authoritative male voice with measured cadence.",
  "breeze_tw_natural": "A fluent, natural Taiwanese Mandarin narrator speaking with clarity and elegance."
};

var configSchema = [
  {
    "key": "serverUrl",
    "label": "Local Server Endpoint URL",
    "type": "string",
    "default": "http://127.0.0.1:8137",
    "description": "Address of local Breeze-TTS-2.cpp server (default: http://127.0.0.1:8137 or http://127.0.0.1:8080)"
  },
  {
    "key": "instruction",
    "label": "Custom Voice Prompt / Style Instruction",
    "type": "string",
    "default": "",
    "description": "Optional custom voice direction (e.g. 'A wise ancient master speaking softly with profound authority')"
  },
  {
    "key": "apiKey",
    "label": "API Key (Optional)",
    "type": "password",
    "default": "",
    "description": "Optional authorization key if required by local server or proxy."
  }
];

function sleep(ms) {
  return new Promise(function(resolve) { setTimeout(resolve, ms); });
}

async function doSynthesize(text, options) {
  if (!text || !text.trim()) {
    throw new Error('No speakable text');
  }

  var settings = (options && options.pluginSettings) || {};
  var serverUrl = (settings.serverUrl || 'http://127.0.0.1:8137').trim().replace(/\/+$/, '');
  var voice = (options && options.voiceId) || 'breeze_narrator';
  var speed = (options && options.speed) || 1.0;
  var apiKey = settings.apiKey || '';
  var customInstruction = (settings.instruction || '').trim();
  var instruction = customInstruction || VOICE_INSTRUCTIONS[voice] || "A clear, natural audiobook narrator.";

  var headers = {
    'Content-Type': 'application/json',
    'Accept': 'audio/wav, audio/mpeg, audio/*, application/octet-stream'
  };
  if (apiKey) {
    headers['Authorization'] = 'Bearer ' + apiKey;
  }

  // 1. Probe local Breeze HTTP server endpoints
  var candidateBases = [];
  if (serverUrl) candidateBases.push(serverUrl);
  if (!candidateBases.includes('http://127.0.0.1:8137')) candidateBases.push('http://127.0.0.1:8137');
  if (!candidateBases.includes('http://127.0.0.1:8080')) candidateBases.push('http://127.0.0.1:8080');

  var lastErr = null;
  for (var b = 0; b < candidateBases.length; b++) {
    var baseUrl = candidateBases[b];
    // Note: Breeze-server uses instructions for voice design and returns 404 if voice is passed without a saved profile.
    var endpoints = [
      {
        url: baseUrl + '/v1/audio/speech',
        body: {
          model: 'breeze-tts-2',
          input: text,
          instructions: instruction,
          response_format: 'wav'
        }
      },
      {
        url: baseUrl + '/tts',
        body: {
          text: text,
          instruction: instruction,
          speed: speed
        }
      }
    ];

    for (var i = 0; i < endpoints.length; i++) {
      var ep = endpoints[i];
      try {
        var controller = new AbortController();
        var timeout = setTimeout(function() { controller.abort(); }, 35000);
        var resp = await fetch(ep.url, {
          method: 'POST',
          headers: headers,
          body: JSON.stringify(ep.body),
          signal: controller.signal
        });
        clearTimeout(timeout);

        if (resp.ok) {
          var ab = await resp.arrayBuffer();
          if (ab && ab.byteLength > 100) {
            var ct = resp.headers.get('content-type') || '';
            var fmt = ct.includes('mp3') ? 'mp3' : 'wav';
            console.log('[' + PLUGIN_ID + '] Synthesized via Breeze-server HTTP (Vulkan GPU RTX 3500 Ada) on ' + baseUrl);
            return {
              audioContent: ab,
              format: fmt,
              sampleRate: 24000,
              engine: 'Breeze-TTS-2 Server (Vulkan GPU RTX 3500 Ada)',
              hardware: 'NVIDIA RTX 3500 Ada (Vulkan GPU)',
              isFallback: false
            };
          }
        }
      } catch (e) {
        lastErr = e;
      }
    }
  }

  // 2. Direct CLI fallback via breeze-cli.exe (Vulkan GPU on Windows)
  try {
    var fs = require('fs');
    var path = require('path');
    var os = require('os');
    var child_process = require('child_process');

    var cliPaths = [
      'E:\\Strata-data\\tts\\breeze\\breeze-tts-2-v0.1.3-windows-x64-vulkan\\breeze-cli.exe',
      path.join(process.cwd(), 'breeze-cli.exe')
    ];
    var modelPaths = [
      'E:\\Strata-data\\tts\\breeze\\breeze-tts-2-q4_k.gguf',
      path.join(process.cwd(), 'breeze-tts-2-q4_k.gguf')
    ];

    var validCli = cliPaths.find(function(p) { return fs.existsSync(p); });
    var validModel = modelPaths.find(function(p) { return fs.existsSync(p); });

    if (validCli && validModel) {
      console.log('[' + PLUGIN_ID + '] Invoking local breeze-cli.exe directly via Vulkan GPU...');
      var tmpOut = path.join(os.tmpdir(), 'breeze_cli_' + Date.now() + '_' + Math.random().toString(36).substring(7) + '.wav');
      var cliRes = child_process.spawnSync(
        validCli,
        [validModel, '--text', text, '--instruction', instruction, '--output', tmpOut],
        {
          cwd: path.dirname(validCli),
          windowsHide: true,
          timeout: 45000
        }
      );

      if (fs.existsSync(tmpOut)) {
        var buf = fs.readFileSync(tmpOut);
        try { fs.unlinkSync(tmpOut); } catch (ign) {}
        if (buf && buf.length > 100) {
          var ab2 = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
          return {
            audioContent: ab2,
            format: 'wav',
            sampleRate: 24000,
            engine: 'Breeze-TTS-2 CLI (Vulkan GPU RTX 3500 Ada)',
            hardware: 'NVIDIA RTX 3500 Ada (Vulkan GPU)',
            isFallback: false
          };
        }
      }
    }
  } catch (cliErr) {
    console.warn('[' + PLUGIN_ID + '] CLI fallback error: ' + cliErr.message);
  }

  // 3. Seamless Open-Weight Fallback via Kokoro 82M
  console.warn('[' + PLUGIN_ID + '] Local Breeze-TTS server at ' + serverUrl + ' not responding. Falling back to Kokoro 82M open-weights.');
  try {
    var kokoroModule = require('./kokoro-free-tts.js');
    if (kokoroModule && kokoroModule.default && kokoroModule.default.synthesize) {
      var kRes = await kokoroModule.default.synthesize(text, options);
      kRes.isFallback = true;
      kRes.engine = 'Kokoro-82M (CPU Fallback - Breeze Offline)';
      kRes.hardware = 'CPU (0 MB VRAM)';
      return kRes;
    }
  } catch (kErr) {
    console.warn('[' + PLUGIN_ID + '] Kokoro fallback error: ' + kErr.message);
  }

  throw lastErr || new Error('Breeze-TTS synthesis failed. Please check your local Breeze instance.');
}

module.exports.default = {
  id: PLUGIN_ID,
  name: PLUGIN_NAME,
  version: PLUGIN_VERSION,
  description: 'Breeze-TTS-2.cpp bilingual voice design engine with Vulkan GPU acceleration and expressive prosody tags.',
  author: 'MediaTek Breeze / LNReader',
  icon: 'volume-high',

  getVoices: async function() {
    return VOICES;
  },

  getSettings: function() {
    return configSchema;
  },

  synthesize: async function(text, options) {
    return await doSynthesize(text, options);
  }
};
