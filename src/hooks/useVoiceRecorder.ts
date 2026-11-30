/**
 * Voice Recorder Hook
 * Custom hook for managing audio recording with Web Audio API
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

/** Maximum recording duration in seconds (5 minutes) */
const MAX_RECORDING_DURATION = 5 * 60;

/** Recordings shorter than this are discarded (milliseconds) */
const MIN_RECORDING_MS = 500;

/** Audio level (RMS) below which the input counts as silence */
const SILENCE_THRESHOLD = 0.02;

/** Silence after speech that stops a toggle-mode recording (milliseconds) */
const SILENCE_DURATION_MS = 3000;

/** How often the input level is checked (milliseconds) */
const SILENCE_CHECK_INTERVAL_MS = 100;

/** Preferred container formats, best first. The backend takes webm and mp4. */
const MIME_TYPE_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];

/** Used only when the browser reports no type for the recorder at all */
const FALLBACK_MIME_TYPE = 'audio/mp4';

/** Recording mode type */
type RecordingMode = 'hold' | 'toggle' | null;

/** Keys of `voiceRecorder.errors.*` in the meals translations */
type RecordingErrorCode =
  | 'notSupported'
  | 'permissionDenied'
  | 'noMicrophone'
  | 'microphoneFailed'
  | 'recordingFailed'
  | 'tooShort';

/** Recording state interface */
interface RecordingState {
  isRecording: boolean;
  duration: number;
  audioBlob: Blob | null;
  errorCode: RecordingErrorCode | null;
  stream: MediaStream | null;
  recordingMode: RecordingMode;
}

/** Public part of the state: the error is already translated */
type PublicRecordingState = Omit<RecordingState, 'errorCode'> & {
  error: string | null;
};

/** Voice recorder hook return type */
interface UseVoiceRecorderReturn extends PublicRecordingState {
  startRecording: (mode: RecordingMode) => Promise<void>;
  stopRecording: () => void;
  resetRecording: () => void;
  getAudioFile: () => File | null;
  setRecordingMode: (mode: RecordingMode) => void;
}

const INITIAL_STATE: RecordingState = {
  isRecording: false,
  duration: 0,
  audioBlob: null,
  errorCode: null,
  stream: null,
  recordingMode: null,
};

/** First container type this browser can record, or null to use its default. */
function pickSupportedMimeType(): string | null {
  const supported = MIME_TYPE_CANDIDATES.find((candidate) =>
    MediaRecorder.isTypeSupported(candidate),
  );
  return supported ?? null;
}

/** Map a getUserMedia failure to a message key. */
function microphoneErrorCode(error: unknown): RecordingErrorCode {
  let code: RecordingErrorCode = 'microphoneFailed';
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') {
      code = 'permissionDenied';
    } else if (error.name === 'NotFoundError') {
      code = 'noMicrophone';
    }
  }
  return code;
}

/**
 * Custom hook for voice recording functionality
 * Uses MediaRecorder API for capturing audio
 */
export function useVoiceRecorder(): UseVoiceRecorderReturn {
  const { t } = useTranslation('meals');
  const [state, setState] = useState<RecordingState>(INITIAL_STATE);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const silenceCheckIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  /** True while a recording is running (read from timers and callbacks) */
  const isRecordingRef = useRef<boolean>(false);
  /** True while getUserMedia is pending (the permission prompt) */
  const isStartingRef = useRef<boolean>(false);
  /** Set when the user let go or stopped while getUserMedia was pending */
  const stopRequestedRef = useRef<boolean>(false);
  /** Id of the current recording; callbacks of older sessions are ignored */
  const sessionRef = useRef<number>(0);

  /** Stop the timers and close the audio context. Keeps the stream. */
  const stopMonitoring = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (silenceCheckIntervalRef.current !== null) {
      clearInterval(silenceCheckIntervalRef.current);
      silenceCheckIntervalRef.current = null;
    }
    const audioContext = audioContextRef.current;
    audioContextRef.current = null;
    analyserRef.current = null;
    if (audioContext !== null && audioContext.state !== 'closed') {
      audioContext.close().catch(() => {
        // Already closing; nothing to do.
      });
    }
  }, []);

  /** Stop every track of the stream so the microphone indicator goes off. */
  const stopStream = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream !== null) {
      stream.getTracks().forEach((track) => track.stop());
    }
  }, []);

  /**
   * Release everything and invalidate the current session, so that a late
   * `onstop` or a pending getUserMedia cannot produce a recording.
   */
  const cleanup = useCallback(() => {
    sessionRef.current += 1;
    isStartingRef.current = false;
    stopRequestedRef.current = false;
    isRecordingRef.current = false;

    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (recorder !== null) {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // The recorder is already stopping.
        }
      }
    }
    stopMonitoring();
    stopStream();
    chunksRef.current = [];
  }, [stopMonitoring, stopStream]);

  /**
   * Stop recording. During the permission prompt this cancels the start.
   */
  const stopRecording = useCallback(() => {
    if (isStartingRef.current) {
      stopRequestedRef.current = true;
      return;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder === null || !isRecordingRef.current) {
      return;
    }
    isRecordingRef.current = false;
    stopMonitoring();
    setState((prev) => ({ ...prev, isRecording: false, stream: null }));
    if (recorder.state !== 'inactive') {
      recorder.stop(); // onstop builds the blob and releases the stream
    }
  }, [stopMonitoring]);

  /** Stop automatically after a pause in speech (toggle mode only). */
  const startSilenceDetection = useCallback(() => {
    let lastSoundTime = Date.now();
    let hasSoundStarted = false; // Only count silence after the user spoke

    silenceCheckIntervalRef.current = setInterval(() => {
      const analyser = analyserRef.current;
      if (analyser === null) {
        return;
      }
      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);
      analyser.getByteTimeDomainData(dataArray);

      let sum = 0;
      for (let i = 0; i < bufferLength; i++) {
        const normalized = (dataArray[i] - 128) / 128;
        sum += normalized * normalized;
      }
      const rms = Math.sqrt(sum / bufferLength);

      if (rms > SILENCE_THRESHOLD) {
        hasSoundStarted = true;
        lastSoundTime = Date.now();
      } else if (hasSoundStarted && Date.now() - lastSoundTime >= SILENCE_DURATION_MS) {
        stopRecording();
      }
    }, SILENCE_CHECK_INTERVAL_MS);
  }, [stopRecording]);

  /**
   * Start recording audio
   */
  const startRecording = useCallback(async (mode: RecordingMode = 'toggle') => {
    if (isStartingRef.current || isRecordingRef.current) {
      return;
    }
    if (
      typeof MediaRecorder === 'undefined'
      || navigator.mediaDevices === undefined
      || typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setState({ ...INITIAL_STATE, errorCode: 'notSupported' });
      return;
    }

    sessionRef.current += 1;
    const sessionId = sessionRef.current;
    isStartingRef.current = true;
    stopRequestedRef.current = false;
    chunksRef.current = [];
    setState({ ...INITIAL_STATE, recordingMode: mode });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 44100,
        },
      });

      // Reset, unmount, or release before the prompt was answered.
      if (sessionId !== sessionRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      isStartingRef.current = false;
      if (stopRequestedRef.current) {
        stopRequestedRef.current = false;
        stream.getTracks().forEach((track) => track.stop());
        setState(INITIAL_STATE);
        return;
      }
      streamRef.current = stream;

      // Analyser for silence detection (toggle mode only)
      if (mode === 'toggle') {
        const audioContext = new AudioContext();
        audioContextRef.current = audioContext;
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 2048;
        audioContext.createMediaStreamSource(stream).connect(analyser);
        analyserRef.current = analyser;
      }

      const selectedMimeType = pickSupportedMimeType();
      const mediaRecorder = selectedMimeType === null
        ? new MediaRecorder(stream)
        : new MediaRecorder(stream, { mimeType: selectedMimeType });
      mediaRecorderRef.current = mediaRecorder;
      const blobType = mediaRecorder.mimeType.length > 0
        ? mediaRecorder.mimeType
        : selectedMimeType ?? FALLBACK_MIME_TYPE;

      mediaRecorder.ondataavailable = (event) => {
        if (sessionId === sessionRef.current && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        if (sessionId !== sessionRef.current) {
          return; // cancelled or reset: never produce a recording
        }
        const audioBlob = new Blob(chunksRef.current, { type: blobType });
        const elapsedMs = Date.now() - startTimeRef.current;
        chunksRef.current = [];
        mediaRecorderRef.current = null;
        stopStream();
        if (audioBlob.size === 0 || elapsedMs < MIN_RECORDING_MS) {
          setState({ ...INITIAL_STATE, errorCode: 'tooShort' });
        } else {
          setState((prev) => ({ ...prev, isRecording: false, stream: null, audioBlob }));
        }
      };

      mediaRecorder.onerror = () => {
        cleanup();
        setState({ ...INITIAL_STATE, errorCode: 'recordingFailed' });
      };

      mediaRecorder.start(1000); // Collect data every second
      startTimeRef.current = Date.now();
      isRecordingRef.current = true;
      setState((prev) => ({ ...prev, isRecording: true, stream }));

      timerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - startTimeRef.current) / 1000);
        if (elapsed >= MAX_RECORDING_DURATION) {
          stopRecording();
        } else {
          setState((prev) => ({ ...prev, duration: elapsed }));
        }
      }, 1000);

      if (mode === 'toggle' && analyserRef.current !== null) {
        startSilenceDetection();
      }
    } catch (error) {
      if (sessionId === sessionRef.current) {
        // No stream yet means getUserMedia itself failed.
        const isMicrophoneError = streamRef.current === null;
        cleanup();
        setState({
          ...INITIAL_STATE,
          errorCode: isMicrophoneError ? microphoneErrorCode(error) : 'recordingFailed',
        });
      }
    }
  }, [cleanup, startSilenceDetection, stopRecording, stopStream]);

  /**
   * Cancel any recording and reset to the initial state
   */
  const resetRecording = useCallback(() => {
    cleanup();
    setState(INITIAL_STATE);
  }, [cleanup]);

  // Release the microphone when the component goes away.
  useEffect(() => cleanup, [cleanup]);

  /**
   * Get audio file from blob. The name matches the actual container.
   */
  const getAudioFile = useCallback((): File | null => {
    if (state.audioBlob === null) {
      return null;
    }
    const extension = state.audioBlob.type.includes('webm') ? 'webm' : 'm4a';
    const filename = `meal_recording_${Date.now()}.${extension}`;

    return new File([state.audioBlob], filename, { type: state.audioBlob.type });
  }, [state.audioBlob]);

  /**
   * Set recording mode
   */
  const setRecordingMode = useCallback((mode: RecordingMode) => {
    setState((prev) => ({ ...prev, recordingMode: mode }));
  }, []);

  const { errorCode, ...rest } = state;

  return {
    ...rest,
    error: errorCode === null ? null : t(`voiceRecorder.errors.${errorCode}`),
    startRecording,
    stopRecording,
    resetRecording,
    getAudioFile,
    setRecordingMode,
  };
}
