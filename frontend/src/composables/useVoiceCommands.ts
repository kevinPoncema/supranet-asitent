import { ref } from 'vue'

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean
  readonly 0: { readonly transcript: string }
}

interface SpeechRecognitionEventLike extends Event {
  readonly resultIndex: number
  readonly results: ArrayLike<SpeechRecognitionResultLike>
}

interface SpeechRecognitionErrorEventLike extends Event {
  readonly error: string
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  start(): void
  stop(): void
  abort(): void
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null
  onend: (() => void) | null
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike

function getSpeechCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null
}

export interface VoiceActionHandlers {
  onCommandText: (text: string) => void
  onSwitchMode?: (mode: 'aura' | 'standard' | 'utility') => void
  onNavigate?: (route: 'tactical' | 'command_center' | 'utility') => void
  onCancel?: () => void
  onApprove?: () => void
  onReject?: () => void
}

const isSupported = ref(Boolean(getSpeechCtor()))
const isListening = ref(false)
const interimTranscript = ref('')
const lastFinalTranscript = ref('')
const voiceError = ref<string | null>(null)
const lastActionLabel = ref<string | null>(null)

let recognition: SpeechRecognitionLike | null = null
let activeHandlers: VoiceActionHandlers | null = null
let clearLabelTimer: number | null = null

function showAction(label: string) {
  lastActionLabel.value = label
  if (clearLabelTimer !== null) window.clearTimeout(clearLabelTimer)
  clearLabelTimer = window.setTimeout(() => {
    lastActionLabel.value = null
  }, 3000)
}

function dispatchTranscript(raw: string) {
  const clean = raw.trim()
  if (!clean || !activeHandlers) return

  lastFinalTranscript.value = clean
  const norm = clean
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

  // Comandos directos de navegación / control por voz
  if (norm.includes('modo aura') || norm === 'aura') {
    activeHandlers.onSwitchMode?.('aura')
    showAction('VOZ → Modo Aura 3D')
    return
  }
  if (norm.includes('modo estandar') || norm.includes('sin 3d') || norm === 'estandar') {
    activeHandlers.onSwitchMode?.('standard')
    showAction('VOZ → Modo Estándar')
    return
  }
  if (
    norm.includes('modo utilitario') ||
    norm.includes('modo sueno') ||
    norm.includes('modo descanso') ||
    norm.includes('chat simple')
  ) {
    activeHandlers.onSwitchMode?.('utility')
    showAction('VOZ → Modo 💤 Utilitario')
    return
  }
  if (norm.includes('centro de mando') || norm.includes('configuracion') || norm.includes('facturacion')) {
    activeHandlers.onNavigate?.('command_center')
    showAction('VOZ → Centro de Mando')
    return
  }
  if (norm.includes('muro tactico') || norm === 'muro' || norm === 'inicio') {
    activeHandlers.onNavigate?.('tactical')
    showAction('VOZ → Muro Táctico')
    return
  }
  if (norm === 'cancelar' || norm === 'detener' || norm === 'para') {
    activeHandlers.onCancel?.()
    showAction('VOZ → Cancelar orden')
    return
  }
  if (norm === 'aprobar' || norm === 'autorizar') {
    activeHandlers.onApprove?.()
    showAction('VOZ → Aprobar operación')
    return
  }
  if (norm === 'rechazar' || norm === 'denegar') {
    activeHandlers.onReject?.()
    showAction('VOZ → Rechazar operación')
    return
  }

  // Cualquier otra frase se envía directamente al agente como comando
  activeHandlers.onCommandText(clean)
  showAction(`VOZ → "${clean.slice(0, 38)}"`)
}

function stopListening() {
  if (recognition && isListening.value) {
    recognition.stop()
  }
  isListening.value = false
}

function startListening(handlers: VoiceActionHandlers) {
  activeHandlers = handlers
  voiceError.value = null

  const Ctor = getSpeechCtor()
  if (!Ctor) {
    isSupported.value = false
    voiceError.value = 'Tu navegador no soporta reconocimiento de voz (Web Speech API).'
    return
  }

  if (isListening.value) {
    stopListening()
    return
  }

  try {
    recognition = new Ctor()
    recognition.lang = 'es-MX'
    recognition.continuous = false
    recognition.interimResults = true
    recognition.maxAlternatives = 1

    recognition.onresult = (event) => {
      let interim = ''
      let finalChunk = ''

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i]
        const text = result[0]?.transcript ?? ''
        if (result.isFinal) {
          finalChunk += text
        } else {
          interim += text
        }
      }

      interimTranscript.value = interim
      if (finalChunk.trim()) {
        interimTranscript.value = ''
        dispatchTranscript(finalChunk)
      }
    }

    recognition.onerror = (event) => {
      if (event.error === 'no-speech') {
        voiceError.value = 'No se detectó voz. Intenta hablar más cerca del micrófono.'
      } else if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        voiceError.value = 'Permiso de micrófono denegado.'
      } else {
        voiceError.value = `Error de voz: ${event.error}`
      }
      isListening.value = false
      interimTranscript.value = ''
    }

    recognition.onend = () => {
      isListening.value = false
      interimTranscript.value = ''
    }

    recognition.start()
    isListening.value = true
  } catch (err) {
    voiceError.value = err instanceof Error ? err.message : 'No se pudo iniciar el micrófono.'
    isListening.value = false
  }
}

export function useVoiceCommands() {
  return {
    isSupported,
    isListening,
    interimTranscript,
    lastFinalTranscript,
    voiceError,
    lastActionLabel,
    startListening,
    stopListening,
    registerHandlers(handlers: VoiceActionHandlers) {
      activeHandlers = handlers
    },
  }
}
