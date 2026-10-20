// Xiaomi MiMo TTS (v2.5) plugin for LNReader React Native JS runtime.
// Uses Xiaomi MiMo's OpenAI-compatible Chat Completions API (/v1/chat/completions)
// with the mimo-v2.5-tts model family.
// Reference: https://mimo.mi.com/docs/en-US/quick-start/usage-guide/audio/speech-synthesis-v2.5

const DEFAULT_BASE_URL = 'https://api.xiaomimimo.com/v1';
const DEFAULT_MODEL = 'mimo-v2.5-tts';
const DEFAULT_SAMPLE_RATE = 24000;

// Curated built-in preset voices for mimo-v2.5-tts
const VOICES = [
  {
    id: 'mimo_default',
    name: 'MiMo Default',
    languages: ['zh', 'en'],
    gender: 'female',
    description: 'Default adaptive stock voice (Bingtang in CN cluster, Mia in Global cluster)',
  },
  {
    id: '冰糖',
    name: 'Bingtang (冰糖)',
    languages: ['zh', 'zh-cn'],
    gender: 'female',
    description: 'Clear and sweet young Chinese female voice',
  },
  {
    id: '茉莉',
    name: 'Moli (茉莉)',
    languages: ['zh', 'zh-cn'],
    gender: 'female',
    description: 'Gentle and intellectual Chinese female voice',
  },
  {
    id: '苏打',
    name: 'Suda (苏打)',
    languages: ['zh', 'zh-cn'],
    gender: 'male',
    description: 'Bright and energetic young Chinese male voice',
  },
  {
    id: '白桦',
    name: 'Baihua (白桦)',
    languages: ['zh', 'zh-cn'],
    gender: 'male',
    description: 'Steady and magnetic mature Chinese male voice',
  },
  {
    id: 'Mia',
    name: 'Mia',
    languages: ['en', 'en-us'],
    gender: 'female',
    description: 'Bright and youthful English female voice',
  },
  {
    id: 'Chloe',
    name: 'Chloe',
    languages: ['en', 'en-us'],
    gender: 'female',
    description: 'Warm and expressive English female voice',
  },
  {
    id: 'Milo',
    name: 'Milo',
    languages: ['en', 'en-us'],
    gender: 'male',
    description: 'Energetic and friendly English male voice',
  },
  {
    id: 'Dean',
    name: 'Dean',
    languages: ['en', 'en-us'],
    gender: 'male',
    description: 'Deep and authoritative English male voice',
  },
];

function log(msg) {
  console.log('[MiMoTTS]', msg);
}

function sleep(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

function base64ToBytes(base64) {
  if (typeof base64ToArrayBuffer === 'function') {
    return new Uint8Array(base64ToArrayBuffer(base64));
  }
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function synthesizeSingleRequest(endpoint, headers, payload, outputFormat) {
  log(`Request to ${endpoint} model=${payload.model} format=${outputFormat}`);

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: headers,
    body: JSON.stringify(payload),
  });

  log(`Response status=${resp.status}`);

  if (!resp.ok) {
    const errText = await resp.text();
    log(`HTTP ERROR ${resp.status}: ${errText.slice(0, 300)}`);
    if (resp.status === 401 || resp.status === 403) {
      throw new Error('Xiaomi MiMo API key is invalid or unauthorized. Please verify your API key in plugin settings.');
    }
    throw new Error(`MiMo TTS HTTP ${resp.status}: ${errText.slice(0, 200)}`);
  }

  const result = await resp.json();

  let audioB64;
  if (result.choices && result.choices[0] && result.choices[0].message) {
    const msg = result.choices[0].message;
    if (msg.audio && msg.audio.data) {
      audioB64 = msg.audio.data;
    } else if (typeof msg.audio === 'string') {
      audioB64 = msg.audio;
    }
  } else if (result.audio && result.audio.data) {
    audioB64 = result.audio.data;
  } else if (typeof result.audio === 'string') {
    audioB64 = result.audio;
  }

  if (!audioB64) {
    const errMsg = result.error
      ? (result.error.message || JSON.stringify(result.error))
      : JSON.stringify(result).slice(0, 200);
    throw new Error('MiMo TTS response missing audio data: ' + errMsg);
  }

  if (audioB64.indexOf('data:') === 0) {
    const comma = audioB64.indexOf(',');
    if (comma >= 0) {
      audioB64 = audioB64.slice(comma + 1);
    }
  }

  const audioBytes = base64ToBytes(audioB64);
  log(`SUCCESS audio=${audioBytes.length} bytes`);
  return audioBytes;
}

async function synthesizeWithRetry(endpoint, headers, payload, outputFormat, retries) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await synthesizeSingleRequest(endpoint, headers, payload, outputFormat);
    } catch (err) {
      lastErr = err;
      if (err.message && (err.message.includes('API key') || err.message.includes('No speakable text'))) {
        throw err;
      }
      if (attempt < retries) {
        log(`Retry attempt ${attempt + 1} after error: ${err.message}`);
        await sleep(1000 * (attempt + 1));
      }
    }
  }
  throw lastErr;
}

module.exports.default = {
  id: 'mimo-tts',
  name: 'Xiaomi MiMo TTS',
  version: '1.0.0',
  description:
    'Xiaomi MiMo V2.5 speech synthesis (mimo-v2.5-tts) supporting expressiveness, style instructions, and high-quality Chinese and English voices. Requires a MiMo API key.',
  maxCharsPerRequest: 3000,
  supportsSpeedControl: false,
  estimatedCharsPerSecond: 20,

  configSchema: [
    {
      key: 'apiKey',
      type: 'text',
      label: 'API Key',
      defaultValue: '',
      description: 'Xiaomi MiMo API key (obtain from platform.xiaomimimo.com / mimo.mi.com).',
      required: true,
    },
    {
      key: 'baseUrl',
      type: 'text',
      label: 'API Base URL',
      defaultValue: 'https://api.xiaomimimo.com/v1',
      description:
        'Base URL for MiMo API (default: https://api.xiaomimimo.com/v1, or https://token-plan-cn.xiaomimimo.com/v1 for Token Plan).',
    },
    {
      key: 'model',
      type: 'select',
      label: 'Model',
      defaultValue: 'mimo-v2.5-tts',
      options: [
        { label: 'mimo-v2.5-tts (Preset Built-in Voices)', value: 'mimo-v2.5-tts' },
        { label: 'mimo-v2.5-tts-voicedesign (Voice Design)', value: 'mimo-v2.5-tts-voicedesign' },
      ],
      description: 'Select MiMo TTS model variant.',
    },
    {
      key: 'outputFormat',
      type: 'select',
      label: 'Audio Format',
      defaultValue: 'mp3',
      options: [
        { label: 'MP3 (24 kHz)', value: 'mp3' },
        { label: 'WAV (24 kHz)', value: 'wav' },
      ],
      description: 'Output audio format.',
    },
    {
      key: 'stylePrompt',
      type: 'text',
      label: 'Style / Emotion Instructions',
      defaultValue: '',
      description:
        'Optional natural language style guidance (e.g. "Warm and gentle storytelling tone", "<style>Happy</style>", or dialect tags like "(东北话)").',
    },
  ],

  getVoices: async function () {
    return VOICES.map(function (v) {
      return {
        id: v.id,
        name: v.name,
        languages: v.languages,
        gender: v.gender,
        description: v.description,
      };
    });
  },

  synthesize: async function (text, options) {
    if (!text || !/\p{L}|\p{N}/u.test(text)) {
      log('SKIP empty/non-speakable text');
      throw new Error('No speakable text');
    }

    const settings = (options && options.pluginSettings) || {};
    const apiKey = (settings.apiKey || '').trim();

    if (!apiKey) {
      throw new Error('Xiaomi MiMo API key is required. Please set your API key in the plugin settings.');
    }

    const rawBaseUrl = (settings.baseUrl || DEFAULT_BASE_URL).trim();
    const baseUrl = rawBaseUrl.replace(/\/+$/, '');
    const endpoint = `${baseUrl}/chat/completions`;

    const model = (settings.model || DEFAULT_MODEL).trim();
    const outputFormat = (settings.outputFormat || 'mp3').trim().toLowerCase();
    const stylePrompt = (settings.stylePrompt || '').trim();
    const voiceId = (options && options.voiceId) || 'mimo_default';

    const isVoiceDesign = model.indexOf('voicedesign') >= 0;
    const messages = [];

    if (stylePrompt) {
      messages.push({
        role: 'user',
        content: stylePrompt,
      });
    } else if (isVoiceDesign) {
      messages.push({
        role: 'user',
        content: 'Natural, clear storytelling voice',
      });
    }

    messages.push({
      role: 'assistant',
      content: text,
    });

    const audioConfig = {
      format: outputFormat === 'wav' ? 'wav' : 'mp3',
    };
    if (!isVoiceDesign) {
      audioConfig.voice = voiceId;
    }

    const payload = {
      model: model,
      messages: messages,
      audio: audioConfig,
    };

    const headers = {
      'Content-Type': 'application/json',
      'Authorization': 'Bearer ' + apiKey,
      'api-key': apiKey,
    };

    log(`synthesize START textLen=${text.length} voice=${voiceId} model=${model} format=${outputFormat}`);

    const audioBytes = await synthesizeWithRetry(endpoint, headers, payload, outputFormat, 2);

    return {
      audioContent: audioBytes.buffer,
      format: outputFormat === 'wav' ? 'wav' : 'mp3',
      sampleRate: DEFAULT_SAMPLE_RATE,
    };
  },
};
