import React, { useState, useEffect } from 'react';
import { 
  Copy, 
  ThumbsUp, 
  ThumbsDown, 
  Volume2, 
  Share2, 
  MoreVertical, 
  Check, 
  Pause,
  Edit2,
  RefreshCw,
  Bookmark,
  FileText,
  AlertTriangle
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

interface MessageActionBarProps {
  messageText: string;
  userMessage?: string; // For sharing context
  isLast: boolean;
  isGenerating: boolean;
  onRegenerate?: () => void;
  onEditPrompt?: () => void; // This might be complex to implement fully, maybe just a callback
}

export const MessageActionBar: React.FC<MessageActionBarProps> = ({ 
  messageText, 
  userMessage,
  isLast, 
  isGenerating,
  onRegenerate,
  onEditPrompt
}) => {
  const [isCopied, setIsCopied] = useState(false);
  const [feedback, setFeedback] = useState<'like' | 'dislike' | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [speechSynthesisUtterance, setSpeechSynthesisUtterance] = useState<SpeechSynthesisUtterance | null>(null);

  // Reset states when message changes (though usually component is re-mounted or key changes)
  useEffect(() => {
    setIsCopied(false);
    setFeedback(null);
    setIsSpeaking(false);
    setShowMoreMenu(false);
    if (speechSynthesisUtterance) {
      window.speechSynthesis.cancel();
    }
  }, [messageText]);

  // Handle speech synthesis cleanup
  useEffect(() => {
    return () => {
      if (speechSynthesisUtterance) {
        window.speechSynthesis.cancel();
      }
    };
  }, [speechSynthesisUtterance]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy text: ', err);
    }
  };

  const handleLike = () => {
    if (feedback === 'like') {
      setFeedback(null);
      // Remove analytics event
    } else {
      setFeedback('like');
      // Send analytics event
      console.log('User liked message');
    }
  };

  const handleDislike = () => {
    if (feedback === 'dislike') {
      setFeedback(null);
    } else {
      setFeedback('dislike');
      // Send analytics event
      console.log('User disliked message');
      // Optional: Show feedback modal
    }
  };

  const handleSpeak = () => {
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }

    const utterance = new SpeechSynthesisUtterance(messageText);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    
    // Simple language detection based on text (very basic) or default to browser
    // For now, let browser detect or use default
    
    setSpeechSynthesisUtterance(utterance);
    window.speechSynthesis.speak(utterance);
    setIsSpeaking(true);
  };

  const handleShare = async () => {
    const shareData = {
      title: 'AI Conversation',
      text: `User Question: ${userMessage || '...'}\n\nAI Answer: ${messageText}`,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          console.error('Error sharing:', err);
        }
      }
    } else {
      // Fallback to copy
      handleCopy();
      alert('Sharing not supported on this device. Copied to clipboard instead.');
    }
  };

  // Don't show if generating (unless it's not the last message, but usually we only care about the last one being generated)
  // The requirement says "Buttons must appear only after the AI response is fully completed."
  // So if it is the last message AND isGenerating is true, we hide it.
  if (isLast && isGenerating) {
    return null;
  }

  return (
    <motion.div 
      initial={{ opacity: 0, y: 5 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: 0.2 }}
      className="flex items-center gap-2 mt-4 relative z-10"
    >
      {/* Copy Button */}
      <div className="relative">
        <button 
          onClick={handleCopy}
          className={`p-1.5 rounded-full transition-colors ${isCopied ? 'text-green-500 bg-green-50 dark:bg-green-900/20' : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'}`}
          title="Copy to clipboard"
        >
          {isCopied ? <Check size={16} /> : <Copy size={16} />}
        </button>
        <AnimatePresence>
          {isCopied && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              className="absolute left-0 bottom-full mb-2 px-2 py-1 bg-black text-white text-xs rounded shadow-lg whitespace-nowrap z-10"
            >
              Copied to clipboard ✓
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Like Button */}
      <button 
        onClick={handleLike}
        className={`p-1.5 rounded-full transition-colors ${feedback === 'like' ? 'text-indigo-500 bg-indigo-50 dark:bg-indigo-900/20' : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'}`}
        title="Like"
      >
        <ThumbsUp size={16} fill={feedback === 'like' ? "currentColor" : "none"} />
      </button>

      {/* Dislike Button */}
      <button 
        onClick={handleDislike}
        className={`p-1.5 rounded-full transition-colors ${feedback === 'dislike' ? 'text-red-500 bg-red-50 dark:bg-red-900/20' : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'}`}
        title="Dislike"
      >
        <ThumbsDown size={16} fill={feedback === 'dislike' ? "currentColor" : "none"} />
      </button>

      {/* Read Aloud Button */}
      <button 
        onClick={handleSpeak}
        className={`p-1.5 rounded-full transition-colors ${isSpeaking ? 'text-indigo-500 bg-indigo-50 dark:bg-indigo-900/20' : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'}`}
        title={isSpeaking ? "Stop speaking" : "Read aloud"}
      >
        {isSpeaking ? <Pause size={16} /> : <Volume2 size={16} />}
      </button>

      {/* Share Button */}
      <button 
        onClick={handleShare}
        className="p-1.5 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        title="Share"
      >
        <Share2 size={16} />
      </button>

      {/* More Options Button */}
      <div className="relative">
        <button 
          onClick={() => setShowMoreMenu(!showMoreMenu)}
          className="p-1.5 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          title="More options"
        >
          <MoreVertical size={16} />
        </button>
        
        <AnimatePresence>
          {showMoreMenu && (
            <>
              <div 
                className="fixed inset-0 z-10" 
                onClick={() => setShowMoreMenu(false)}
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 5 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 5 }}
                className="absolute left-0 bottom-full mb-2 w-48 bg-white dark:bg-gray-800 rounded-lg shadow-xl border border-gray-200 dark:border-gray-700 z-20 overflow-hidden"
              >
                <div className="py-1">
                  {onEditPrompt && (
                    <button 
                      onClick={() => { onEditPrompt(); setShowMoreMenu(false); }}
                      className="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <Edit2 size={14} /> Edit prompt
                    </button>
                  )}
                  {onRegenerate && (
                    <button 
                      onClick={() => { onRegenerate(); setShowMoreMenu(false); }}
                      className="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                    >
                      <RefreshCw size={14} /> Regenerate
                    </button>
                  )}
                  <button 
                    onClick={() => { /* Save logic */ setShowMoreMenu(false); }}
                    className="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <Bookmark size={14} /> Save message
                  </button>
                  <button 
                    onClick={() => { 
                      const blob = new Blob([messageText], { type: 'text/plain' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `ai-response-${Date.now()}.txt`;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      URL.revokeObjectURL(url);
                      setShowMoreMenu(false); 
                    }}
                    className="w-full px-4 py-2 text-left text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                  >
                    <FileText size={14} /> Export as text
                  </button>
                  <div className="border-t border-gray-200 dark:border-gray-700 my-1" />
                  <button 
                    onClick={() => { /* Report logic */ setShowMoreMenu(false); }}
                    className="w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-2"
                  >
                    <AlertTriangle size={14} /> Report message
                  </button>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
};
