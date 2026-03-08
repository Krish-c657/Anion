import React, { useState, useRef, useEffect } from 'react';
import { GoogleGenAI, Modality, LiveServerMessage } from '@google/genai';
import { Mic, MicOff, Loader2, X, Play, Pause, Volume2, PhoneOff } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const VOICES = [
  { name: 'Puck', gender: 'Male' },
  { name: 'Charon', gender: 'Male' },
  { name: 'Kore', gender: 'Female' },
  { name: 'Fenrir', gender: 'Male' },
  { name: 'Zephyr', gender: 'Female' },
];

interface VoiceChatProps {
  onClose: () => void;
  theme: 'light' | 'dark';
}

export const VoiceChat: React.FC<VoiceChatProps> = ({ onClose, theme }) => {
  const [selectedVoice, setSelectedVoice] = useState(VOICES[2].name); // Default to Kore
  const [isConnecting, setIsConnecting] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [previewingVoice, setPreviewingVoice] = useState<string | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [captions, setCaptions] = useState("");
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  
  const sessionRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      disconnect();
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close();
      }
    };
  }, []);

  const initAudioContext = () => {
    if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    }
    return audioContextRef.current;
  };

  const playAudioData = (base64Audio: string, sampleRate: number = 24000) => {
    const context = initAudioContext();
    if (context.state === 'suspended') {
      context.resume();
    }

    try {
      const binaryString = window.atob(base64Audio);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      
      const int16Array = new Int16Array(bytes.buffer);
      const float32Array = new Float32Array(int16Array.length);
      for (let i = 0; i < int16Array.length; i++) {
        float32Array[i] = int16Array[i] / 32768.0;
      }

      const buffer = context.createBuffer(1, float32Array.length, sampleRate);
      buffer.getChannelData(0).set(float32Array);

      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);

      const currentTime = context.currentTime;
      if (nextStartTimeRef.current < currentTime) {
        nextStartTimeRef.current = currentTime;
      }
      
      source.start(nextStartTimeRef.current);
      nextStartTimeRef.current += buffer.duration;
      
      setIsAiSpeaking(true);
      source.onended = () => {
         if (context.currentTime >= nextStartTimeRef.current) {
             setIsAiSpeaking(false);
         }
      };
      
      return source;
    } catch (e) {
      console.error("Error playing audio data:", e);
      return null;
    }
  };

  const playPreview = async (voiceName: string, e: React.MouseEvent) => {
    e.stopPropagation();
    
    if (previewingVoice === voiceName) {
      audioRef.current?.pause();
      setPreviewingVoice(null);
      return;
    }

    if (previewingVoice) {
      audioRef.current?.pause();
    }

    setPreviewingVoice(voiceName);
    setIsPreviewLoading(true);
    
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: "Hello I'm Anion. How can I help you?" }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voiceName },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        // Create a blob from the base64 data to ensure better browser compatibility
        const binaryString = window.atob(base64Audio);
        const len = binaryString.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: 'audio/wav' });
        const url = URL.createObjectURL(blob);
        
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => {
          setPreviewingVoice(null);
          URL.revokeObjectURL(url);
        };
        await audio.play();
      } else {
        throw new Error("No audio data received");
      }
    } catch (error) {
      console.error("Error generating preview:", error);
      setPreviewingVoice(null);
    } finally {
      setIsPreviewLoading(false);
    }
  };

  const connect = async () => {
    setIsConnecting(true);
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
    const context = initAudioContext();

    try {
      // Get microphone access
      const stream = await navigator.mediaDevices.getUserMedia({ audio: {
        sampleRate: 16000,
        channelCount: 1,
        echoCancellation: true,
        autoGainControl: true,
        noiseSuppression: true
      }});
      streamRef.current = stream;

      const sessionPromise = ai.live.connect({
        model: "gemini-2.5-flash-native-audio-preview-09-2025",
        callbacks: {
          onopen: async () => {
            setIsConnecting(false);
            setIsConnected(true);
            
            // Setup audio processing
            const source = context.createMediaStreamSource(stream);
            sourceRef.current = source;
            
            // Use ScriptProcessor for raw PCM access (worklet is harder to bundle here)
            const processor = context.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;

            processor.onaudioprocess = (e) => {
              if (!sessionRef.current) return;
              
              const inputData = e.inputBuffer.getChannelData(0);
              const currentSampleRate = context.sampleRate;
              let pcmData: Int16Array;

              if (currentSampleRate !== 16000) {
                 const ratio = currentSampleRate / 16000;
                 const newLength = Math.floor(inputData.length / ratio);
                 const downsampled = new Float32Array(newLength);
                 for (let i = 0; i < newLength; i++) {
                   downsampled[i] = inputData[Math.floor(i * ratio)];
                 }
                 
                 pcmData = new Int16Array(downsampled.length);
                 for (let i = 0; i < downsampled.length; i++) {
                    const s = Math.max(-1, Math.min(1, downsampled[i]));
                    pcmData[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
                 }
              } else {
                 pcmData = new Int16Array(inputData.length);
                 for (let i = 0; i < inputData.length; i++) {
                    const s = Math.max(-1, Math.min(1, inputData[i]));
                    pcmData[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
                 }
              }

              let binary = '';
              const bytes = new Uint8Array(pcmData.buffer);
              for (let i = 0; i < bytes.byteLength; i++) {
                binary += String.fromCharCode(bytes[i]);
              }
              const base64Data = window.btoa(binary);

              sessionRef.current.then((session: any) => {
                 session.sendRealtimeInput({
                    media: {
                        mimeType: "audio/pcm;rate=16000",
                        data: base64Data
                    }
                 });
              });
            };

            source.connect(processor);
            const gainNode = context.createGain();
            gainNode.gain.value = 0;
            processor.connect(gainNode);
            gainNode.connect(context.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
            const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (base64Audio) {
              playAudioData(base64Audio, 24000);
            }
            
            const textParts = message.serverContent?.modelTurn?.parts?.filter((p: any) => p.text).map((p: any) => p.text).join(' ');
            if (textParts) {
                setCaptions(textParts);
            }
          },
          onerror: (err) => {
            console.error("Live API Error:", err);
            disconnect();
          },
          onclose: () => {
            setIsConnected(false);
            disconnect();
          },
        },
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: selectedVoice } },
          },
          systemInstruction: "You are Anion, a helpful AI assistant created by Krish Kumar Yadav. Always identify yourself as Anion when asked about your name or identity. Keep your responses concise and conversational.",
          // @ts-ignore
          outputAudioTranscription: {}
        },
      });
      sessionRef.current = sessionPromise;
    } catch (err) {
      console.error("Connection failed:", err);
      setIsConnecting(false);
      disconnect();
    }
  };

  const disconnect = () => {
    if (sessionRef.current) {
      sessionRef.current.then((session: any) => session.close());
      sessionRef.current = null;
    }
    
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    
    if (sourceRef.current) {
      sourceRef.current.disconnect();
      sourceRef.current = null;
    }

    setIsConnected(false);
    setIsConnecting(false);
    setIsAiSpeaking(false);
    setCaptions("");
  };

  if (isConnected) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black text-white overflow-hidden">
        <button 
          onClick={disconnect} 
          className="absolute top-6 right-6 p-2 rounded-full bg-gray-800/50 hover:bg-gray-800 transition-colors z-20"
        >
          <X className="w-6 h-6 text-white" />
        </button>

        <div className="flex-1 flex items-center justify-center w-full relative">
          <motion.div
            animate={{
              scale: isAiSpeaking ? [1, 1.1, 1] : 1,
            }}
            transition={{
              duration: 0.5,
              repeat: isAiSpeaking ? Infinity : 0,
              ease: "easeInOut"
            }}
            className="relative w-64 h-64 rounded-full flex items-center justify-center overflow-hidden"
          >
            <div className="absolute inset-0 bg-black">
               <div className="absolute inset-[-50%] bg-[conic-gradient(from_0deg,transparent_0deg,#ff8800_180deg,transparent_360deg)] animate-[spin_4s_linear_infinite] opacity-80 blur-xl" />
               <div className="absolute inset-[-50%] bg-[conic-gradient(from_180deg,transparent_0deg,#ffffff_180deg,transparent_360deg)] animate-[spin_3s_linear_infinite_reverse] opacity-60 blur-xl" />
            </div>
            <div className="absolute inset-2 bg-black rounded-full blur-sm opacity-90" />
            <div className="relative z-10 w-full h-full rounded-full bg-gradient-to-br from-orange-500/20 to-white/10 backdrop-blur-sm border border-white/10" />
          </motion.div>
        </div>

        <div className="w-full max-w-2xl px-6 mb-12 text-center min-h-[80px] flex items-center justify-center z-10">
          <AnimatePresence mode="wait">
            {captions && (
              <motion.p
                key={captions}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="text-xl md:text-2xl font-medium text-white/90 leading-relaxed"
              >
                {captions}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        <div className="mb-12 flex items-center gap-6 z-10">
           <button
            onClick={disconnect}
            className="px-8 py-4 rounded-2xl bg-red-500 hover:bg-red-600 text-white shadow-lg shadow-red-500/30 transition-all hover:scale-105 flex items-center gap-3 font-semibold text-lg"
           >
             <PhoneOff className="w-6 h-6" />
             End Conversation
           </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center p-4 ${theme === 'dark' ? 'bg-black/80' : 'bg-white/80'}`}>
      <div className={`w-full max-w-md p-6 rounded-2xl shadow-xl ${theme === 'dark' ? 'bg-gray-800 text-white' : 'bg-white text-gray-900'}`}>
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <Mic className="w-5 h-5 text-indigo-500" />
            Voice Chat
          </h2>
          <button onClick={onClose} className="p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-full transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <div className="mb-8">
          <label className="block text-sm font-medium mb-3 text-gray-500 dark:text-gray-400">Select Voice</label>
          <div className="grid grid-cols-1 gap-3">
            {VOICES.map(v => (
              <div 
                key={v.name}
                onClick={() => !isConnected && setSelectedVoice(v.name)}
                className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                  selectedVoice === v.name 
                    ? (theme === 'dark' ? 'bg-indigo-900/30 border-indigo-500' : 'bg-indigo-50 border-indigo-500') 
                    : (theme === 'dark' ? 'bg-gray-700/50 border-transparent hover:bg-gray-700' : 'bg-gray-50 border-transparent hover:bg-gray-100')
                } ${isConnected ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                    selectedVoice === v.name ? 'bg-indigo-500 text-white' : 'bg-gray-200 dark:bg-gray-600 text-gray-500 dark:text-gray-300'
                  }`}>
                    <Volume2 className="w-4 h-4" />
                  </div>
                  <div>
                    <div className={`font-medium ${selectedVoice === v.name ? 'text-indigo-500 dark:text-indigo-400' : ''}`}>
                      {v.name}
                    </div>
                    <div className="text-xs text-gray-500 dark:text-gray-400">{v.gender}</div>
                  </div>
                </div>

                <button
                  onClick={(e) => playPreview(v.name, e)}
                  disabled={(isPreviewLoading && previewingVoice === v.name) || isConnected}
                  className={`p-2 rounded-full transition-colors ${
                    previewingVoice === v.name
                      ? 'bg-indigo-100 dark:bg-indigo-900 text-indigo-600 dark:text-indigo-400'
                      : 'hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-500'
                  }`}
                  title="Preview Voice"
                >
                  {isPreviewLoading && previewingVoice === v.name ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : previewingVoice === v.name ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current" />
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>

        <button
          onClick={connect}
          disabled={isConnecting}
          className={`w-full py-4 rounded-xl flex items-center justify-center gap-2 font-medium transition-all ${
            'bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-500/20'
          } disabled:opacity-50 disabled:cursor-not-allowed`}
        >
          {isConnecting ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              Connecting...
            </>
          ) : (
            <>
              <Mic className="w-5 h-5" />
              Start Conversation
            </>
          )}
        </button>
      </div>
    </div>
  );
};
