import React, { useState, useRef, useEffect } from 'react';
import { Plus, Mic, Square, Loader2, Send } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onAttachment: () => void;
  onTranscribe: (audioBlob: Blob) => Promise<string>;
  theme: 'light' | 'dark';
  disabled?: boolean;
}

export const ChatInput: React.FC<ChatInputProps> = ({ 
  value, onChange, onSend, onAttachment, onTranscribe, theme, disabled 
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        setIsTranscribing(true);
        try {
          const text = await onTranscribe(audioBlob);
          onChange(value + (value ? ' ' : '') + text);
        } catch (err) {
          alert("Could not understand audio. Please try again.");
        } finally {
          setIsTranscribing(false);
        }
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingTime(0);
      timerRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);
    } catch (err) {
      alert("Please grant microphone access.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (timerRef.current) clearInterval(timerRef.current);
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="w-full max-w-3xl mx-auto px-4 pb-6">
      <AnimatePresence>
        {isRecording && (
          <motion.div 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="flex items-center justify-center gap-2 mb-2 text-sm font-medium text-red-500"
          >
            <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
            Recording {formatTime(recordingTime)}
          </motion.div>
        )}
      </AnimatePresence>
      <motion.div 
        layout
        initial={false}
        animate={{
          scale: isFocused ? 1.02 : 1,
          boxShadow: isFocused 
            ? `0 0 0 2px ${theme === 'dark' ? '#6366f1' : '#818cf8'}, 0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)`
            : '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.1)'
        }}
        transition={{ type: "spring", stiffness: 400, damping: 25 }}
        className={`flex items-center gap-2 rounded-3xl border p-2 transition-colors relative z-50 ${
          theme === 'dark' 
            ? 'bg-gray-800 border-gray-700' 
            : 'bg-white border-gray-200'
        }`}
      >
        <button
          type="button"
          onClick={onAttachment}
          className={`p-3 rounded-full transition-colors ${
            theme === 'dark' ? 'text-gray-400 hover:bg-gray-700' : 'text-gray-500 hover:bg-gray-100'
          }`}
        >
          <Plus className="w-6 h-6" />
        </button>
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          placeholder="Ask Anion"
          className={`flex-1 bg-transparent border-none resize-none focus:ring-0 py-3 px-2 outline-none ${
            theme === 'dark' ? 'text-gray-100 placeholder-gray-500' : 'text-gray-900 placeholder-gray-400'
          }`}
          rows={1}
          disabled={disabled || isRecording}
        />
        <button
          type="button"
          onClick={isRecording ? stopRecording : startRecording}
          className={`p-3 rounded-full transition-all ${
            isRecording 
              ? 'bg-red-500 text-white animate-pulse' 
              : (theme === 'dark' ? 'text-gray-400 hover:bg-gray-700' : 'text-gray-500 hover:bg-gray-100')
          }`}
          style={{ minWidth: '48px', minHeight: '48px' }}
        >
          {isTranscribing ? <Loader2 className="w-6 h-6 animate-spin" /> : <Mic className="w-6 h-6" />}
        </button>
        <button
          type="button"
          onClick={onSend}
          disabled={disabled || !value.trim()}
          className={`p-3 rounded-full transition-all ${
            theme === 'dark' 
              ? 'text-gray-400 hover:bg-gray-700 disabled:opacity-50' 
              : 'text-gray-500 hover:bg-gray-100 disabled:opacity-50'
          }`}
          style={{ minWidth: '48px', minHeight: '48px' }}
        >
          <Send className="w-6 h-6" />
        </button>
      </motion.div>
    </div>
  );
};
