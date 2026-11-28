// AssemblyAI Website-Demo Free TTS plugin for LNReader React Native JS runtime.
// Reverse-engineered from AssemblyAI website product demonstration endpoint.
// No API key required. Synthesizes 24 kHz raw PCM and wraps it in standard WAV.
// Runs on the JS thread; the app handles parallel chunk synthesis.

const ENDPOINT = 'https://assemblyai-website.vercel.app/api/tts-speak';
const REFERER = 'https://www.assemblyai.com/products/text-to-speech';
const ORIGIN = 'https://www.assemblyai.com';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const SAMPLE_RATE = 24000;
const MAX_TEXT_LENGTH = 500;
const DEFAULT_VOICE_ID = 'aai-kyla';
const DEFAULT_LANGUAGE = 'english';

const VOICE_ID_REGEX = /^aai-[a-z0-9][a-z0-9-]{0,59}$/;

const VOICES = [
  { id: 'aai-kyla', name: 'Kyla (American English)', language: 'english', languages: ['en'], accent: 'American English' },
  { id: 'aai-steven', name: 'Steven (Australian English)', language: 'english', languages: ['en'], accent: 'Australian English' },
  { id: 'aai-aaliyah', name: 'Aaliyah (American English)', language: 'english', languages: ['en'], accent: 'American English' },
  { id: 'aai-aaron', name: 'Aaron (British English)', language: 'english', languages: ['en'], accent: 'British English' },
  { id: 'aai-abby', name: 'Abby (American English)', language: 'english', languages: ['en'], accent: 'American English' },
  { id: 'aai-audrey', name: 'Audrey (American English)', language: 'english', languages: ['en'], accent: 'American English' },
  { id: 'aai-carrie', name: 'Carrie (British English)', language: 'english', languages: ['en'], accent: 'British English' },
  { id: 'aai-ernest', name: 'Ernest (American English)', language: 'english', languages: ['en'], accent: 'American English' },
  { id: 'aai-ewald', name: 'Ewald (American English)', language: 'english', languages: ['en'], accent: 'American English' },
  { id: 'aai-malvina', name: 'Malvina (Mexican Spanish)', language: 'spanish', languages: ['es'], accent: 'Mexican Spanish' },
  { id: 'aai-aurelius', name: 'Aurelius (German)', language: 'german', languages: ['de'], accent: 'German' },
  { id: 'aai-donatien', name: 'Donatien (French)', language: 'french', languages: ['fr'], accent: 'French' },
  { id: 'aai-abdallah', name: 'Abdallah (French)', language: 'french', languages: ['fr'], accent: 'French' },
  { id: 'aai-amerigo', name: 'Amerigo (Italian)', language: 'italian', languages: ['it'], accent: 'Italian' },
  { id: 'aai-nelson', name: 'Nelson (Brazilian Portuguese)', language: 'portuguese', languages: ['pt'], accent: 'Brazilian Portuguese' },
];

function sleep(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

function resolveVoiceAndLanguage(voiceInput, languageOverride) {
  var resolvedVoice = DEFAULT_VOICE_ID;
  var resolvedLanguage = DEFAULT_LANGUAGE;

  if (voiceInput) {
    var trimmed = String(voiceInput).trim();
    for (var i = 0; i < VOICES.length; i++) {
      var v = VOICES[i];
      if (v.id === trimmed || v.id.replace('aai-', '').toLowerCase() === trimmed.toLowerCase()) {
        resolvedVoice = v.id;
        resolvedLanguage = v.language;
        break;
      }
    }
    if (resolvedVoice === DEFAULT_VOICE_ID && VOICE_ID_REGEX.test(trimmed)) {
      resolvedVoice = trimmed;
    }
  }

  if (languageOverride && languageOverride !== 'auto') {
    resolvedLanguage = String(languageOverride).trim().toLowerCase();
  }

  return {
    voice: resolvedVoice,
    language: resolvedLanguage,
  };
}

function base64ToBytes(base64) {
  var binaryString = atob(base64);
  var len = binaryString.length;
  var bytes = new Uint8Array(len);
  for (var i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function parseAudioResponse(arrayBuffer) {
  var bytes = new Uint8Array(arrayBuffer);
  var prefix = 'data:audio/pcm;base64,';

  if (bytes.length >= prefix.length) {
    var match = true;
    for (var i = 0; i < prefix.length; i++) {
      if (bytes[i] !== prefix.charCodeAt(i)) {
        match = false;
        break;
      }
    }
    if (match) {
      var b64 = '';
      var chunkSize = 8192;
      for (var j = prefix.length; j < bytes.length; j += chunkSize) {
        var slice = bytes.subarray(j, Math.min(j + chunkSize, bytes.length));
        b64 += String.fromCharCode.apply(null, slice);
      }
      b64 = b64.replace(/\s+/g, '');
      return base64ToBytes(b64);
    }
  }

  return bytes;
}

function buildWav(pcmData, sampleRate) {
  var channels = 1;
  var sampleWidth = 2; // 16-bit
  var dataChunkSize = pcmData.length;
  var fileSize = 36 + dataChunkSize;

  var wav = new Uint8Array(44 + dataChunkSize);
  var view = new DataView(wav.buffer);

  var offset = 0;
  function writeString(str) {
    for (var i = 0; i < str.length; i++) {
      wav[offset++] = str.charCodeAt(i);
    }
  }
  function writeUint32LE(val) {
    view.setUint32(offset, val, true);
    offset += 4;
  }
  function writeUint16LE(val) {
    view.setUint16(offset, val, true);
    offset += 2;
  }

  writeString('RIFF');
  writeUint32LE(fileSize);
  writeString('WAVE');
  writeString('fmt ');
  writeUint32LE(16);
  writeUint16LE(1); // PCM format
  writeUint16LE(channels);
  writeUint32LE(sampleRate);
  writeUint32LE(sampleRate * channels * sampleWidth);
  writeUint16LE(channels * sampleWidth);
  writeUint16LE(sampleWidth * 8);
  writeString('data');
  writeUint32LE(dataChunkSize);
  wav.set(pcmData, offset);

  return wav;
}

async function synthesizeSingleRequest(text, voice, language) {
  var payload = JSON.stringify({
    text: text,
    voice: voice,
    language: language,
  });

  console.log('[AssemblyAI] POST ' + ENDPOINT + ' voice=' + voice + ' lang=' + language + ' textLen=' + text.length);

  var resp = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Accept': '*/*',
      'Content-Type': 'application/json',
      'Origin': ORIGIN,
      'Referer': REFERER,
      'User-Agent': USER_AGENT,
    },
    body: payload,
  });

  if (!resp.ok) {
    var errMsg = 'HTTP ' + resp.status;
    try {
      var errText = await resp.text();
      var parsed = JSON.parse(errText);
      if (parsed && (parsed.error || parsed.message)) {
        errMsg += ': ' + (parsed.error || parsed.message);
      } else if (errText) {
        errMsg += ': ' + errText.slice(0, 150);
      }
    } catch (_) {}
    throw new Error('[AssemblyAI] ' + errMsg);
  }

  var rawBuffer = await resp.arrayBuffer();
  var pcmBytes = parseAudioResponse(rawBuffer);

  if (!pcmBytes || pcmBytes.length === 0) {
    throw new Error('[AssemblyAI] Received empty audio payload');
  }

  if (pcmBytes.length % 2 !== 0) {
    throw new Error('[AssemblyAI] Received odd-length 16-bit PCM buffer: ' + pcmBytes.length + ' bytes');
  }

  return buildWav(pcmBytes, SAMPLE_RATE);
}

async function synthesizeWithRetry(text, voice, language, maxRetries) {
  var lastErr;
  for (var attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await synthesizeSingleRequest(text, voice, language);
    } catch (err) {
      lastErr = err;
      console.log('[AssemblyAI] Attempt ' + (attempt + 1) + '/' + (maxRetries + 1) + ' failed: ' + err.message);
      if (attempt < maxRetries) {
        await sleep(1000 * (attempt + 1));
      }
    }
  }
  throw lastErr;
}

module.exports.default = {
  id: 'assemblyai-free-tts',
  name: 'AssemblyAI TTS (Free)',
  version: '1.0.0',
  description:
    'Free neural speech synthesis via AssemblyAI website demo. Features 15 expressive voices across 6 languages. Returns 24 kHz WAV.',
  author: 'LNReader',
  url: 'assemblyai-free-tts.js',

  maxCharsPerRequest: 500,
  supportsSpeedControl: false,
  estimatedCharsPerSecond: 18,

  configSchema: [
    {
      key: 'voice',
      type: 'select',
      label: 'Default Voice',
      defaultValue: 'aai-kyla',
      options: VOICES.map(function (v) {
        return { label: v.name, value: v.id };
      }),
    },
    {
      key: 'language',
      type: 'select',
      label: 'Language Override',
      defaultValue: 'auto',
      options: [
        { label: 'Match Voice Language (Auto)', value: 'auto' },
        { label: 'English', value: 'english' },
        { label: 'Spanish', value: 'spanish' },
        { label: 'German', value: 'german' },
        { label: 'French', value: 'french' },
        { label: 'Italian', value: 'italian' },
        { label: 'Portuguese', value: 'portuguese' },
      ],
    },
    {
      key: 'customVoiceId',
      type: 'text',
      label: 'Custom Voice ID (Optional)',
      defaultValue: '',
      description: 'Optional custom aai-* voice slug (e.g. aai-antonioluis)',
    },
  ],

  getVoices: async function () {
    return VOICES.map(function (v) {
      return {
        id: v.id,
        name: v.name,
        languages: v.languages,
        description: v.accent,
      };
    });
  },

  synthesize: async function (text, options) {
    if (!text || !/\p{L}|\p{N}/u.test(text)) {
      console.log('[AssemblyAI] SKIP empty/non-speakable text');
      throw new Error('No speakable text');
    }

    if (text.length > MAX_TEXT_LENGTH) {
      throw new Error(
        '[AssemblyAI] Text exceeds maximum limit of ' +
          MAX_TEXT_LENGTH +
          ' characters (' +
          text.length +
          ' provided)'
      );
    }

    var settings = (options && options.pluginSettings) || {};
    var selectedVoice = (options && options.voiceId) || settings.voice || DEFAULT_VOICE_ID;
    if (settings.customVoiceId && String(settings.customVoiceId).trim()) {
      selectedVoice = String(settings.customVoiceId).trim();
    }

    var resolved = resolveVoiceAndLanguage(selectedVoice, settings.language);

    console.log(
      '[AssemblyAI] synthesize START textLen=' +
        text.length +
        ' voice=' +
        resolved.voice +
        ' lang=' +
        resolved.language
    );

    var wavAudio = await synthesizeWithRetry(text, resolved.voice, resolved.language, 2);
    console.log('[AssemblyAI] FINAL wav audio=' + wavAudio.length + ' bytes');

    return {
      audioContent: wavAudio.buffer,
      format: 'wav',
      sampleRate: SAMPLE_RATE,
    };
  },
};
