import React, { useState } from 'react';
import { GoogleGenAI } from '@google/genai';
import { Image, Loader2, Send, Download, RefreshCw, Edit, Plus, Sparkles, Wand2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface ImageGeneratorProps {
  theme: 'light' | 'dark';
}

export const ImageGenerator: React.FC<ImageGeneratorProps> = ({ theme }) => {
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  // Edit state
  const [isEditing, setIsEditing] = useState(false);
  const [editPrompt, setEditPrompt] = useState('');

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;

    setIsGenerating(true);
    setError(null);
    setGeneratedImage(null);
    setIsEditing(false);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [
            {
              text: prompt,
            },
          ],
        },
      });

      let imageFound = false;
      if (response.candidates?.[0]?.content?.parts) {
        for (const part of response.candidates[0].content.parts) {
          if (part.inlineData) {
            const base64EncodeString = part.inlineData.data;
            const imageUrl = `data:image/png;base64,${base64EncodeString}`;
            setGeneratedImage(imageUrl);
            imageFound = true;
            break;
          }
        }
      }

      if (!imageFound) {
        setError('No image was generated. Please try a different prompt.');
      }
    } catch (err) {
      console.error('Error generating image:', err);
      setError('Failed to generate image. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPrompt.trim() || !generatedImage) return;

    setIsGenerating(true);
    setError(null);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
      
      // Convert data URL to base64 string (remove header)
      const base64Image = generatedImage.split(',')[1];
      
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: {
          parts: [
            {
              inlineData: {
                data: base64Image,
                mimeType: 'image/png',
              },
            },
            {
              text: editPrompt,
            },
          ],
        },
      });

      let imageFound = false;
      if (response.candidates?.[0]?.content?.parts) {
        for (const part of response.candidates[0].content.parts) {
          if (part.inlineData) {
            const base64EncodeString = part.inlineData.data;
            const imageUrl = `data:image/png;base64,${base64EncodeString}`;
            setGeneratedImage(imageUrl);
            setPrompt(prev => `${prev} + Edit: ${editPrompt}`);
            setEditPrompt('');
            setIsEditing(false);
            imageFound = true;
            break;
          }
        }
      }

      if (!imageFound) {
        setError('No edited image was generated. Please try a different prompt.');
      }
    } catch (err) {
      console.error('Error editing image:', err);
      setError('Failed to edit image. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = () => {
    if (generatedImage) {
      const link = document.createElement('a');
      link.href = generatedImage;
      link.download = `generated-image-${Date.now()}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  return (
    <div className="h-full overflow-y-auto custom-scrollbar p-6">
      <div className="max-w-4xl mx-auto">
        <div className="mb-8 text-center">
          <h1 className={`text-3xl font-semibold mb-3 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`}>
            Image Generator
          </h1>
          <p className={theme === 'dark' ? 'text-gray-400' : 'text-gray-500'}>
            Create and edit images from text descriptions using Gemini Flash Image.
          </p>
        </div>

        <div className={`rounded-2xl shadow-sm border p-6 mb-8 ${
          theme === 'dark' ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
        }`}>
          <form onSubmit={handleGenerate} className="flex gap-4">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe the image you want to generate..."
              className={`flex-1 rounded-xl border px-4 py-3 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all ${
                theme === 'dark' 
                  ? 'bg-gray-700 border-gray-600 text-white placeholder-gray-400' 
                  : 'bg-gray-50 border-gray-200 text-gray-900 placeholder-gray-500'
              }`}
              disabled={isGenerating}
            />
            <button
              type="submit"
              disabled={isGenerating || !prompt.trim()}
              className={`px-6 py-3 rounded-xl font-medium transition-colors flex items-center gap-2 ${
                theme === 'dark'
                  ? 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-700 disabled:text-gray-500 text-white'
                  : 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-100 disabled:text-gray-400 text-white'
              }`}
            >
              {isGenerating ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
              Generate
            </button>
          </form>
        </div>

        {error && (
          <motion.div 
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className={`p-4 rounded-xl mb-8 text-center ${
            theme === 'dark' ? 'bg-red-900/20 text-red-400' : 'bg-red-50 text-red-600'
          }`}>
            {error}
          </motion.div>
        )}

        <AnimatePresence mode="wait">
          {generatedImage ? (
            <motion.div
              key="result"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.4 }}
              className={`rounded-2xl shadow-lg overflow-hidden border ${
                theme === 'dark' ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
              }`}
            >
              <div className="p-4 border-b flex justify-between items-center bg-opacity-50" style={{ borderColor: theme === 'dark' ? '#374151' : '#e5e7eb' }}>
                <h3 className={`font-medium ${theme === 'dark' ? 'text-gray-200' : 'text-gray-800'}`}>Generated Result</h3>
                <div className="flex gap-2">
                  <button
                    onClick={() => setIsEditing(!isEditing)}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                      isEditing 
                        ? (theme === 'dark' ? 'bg-indigo-900/50 text-indigo-400' : 'bg-indigo-100 text-indigo-600')
                        : (theme === 'dark' ? 'hover:bg-gray-700 text-gray-400' : 'hover:bg-gray-100 text-gray-500')
                    }`}
                    title="Edit Image"
                  >
                    <Wand2 className="w-4 h-4" />
                    Edit
                  </button>
                  <button
                    onClick={handleGenerate}
                    className={`p-2 rounded-lg transition-colors ${
                      theme === 'dark' ? 'hover:bg-gray-700 text-gray-400' : 'hover:bg-gray-100 text-gray-500'
                    }`}
                    title="Regenerate"
                  >
                    <RefreshCw className="w-5 h-5" />
                  </button>
                  <button
                    onClick={handleDownload}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                      theme === 'dark' 
                        ? 'bg-indigo-600 hover:bg-indigo-700 text-white' 
                        : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                    }`}
                  >
                    <Download className="w-4 h-4" />
                    Download
                  </button>
                </div>
              </div>
              
              <AnimatePresence>
                {isEditing && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className={`overflow-hidden border-b ${theme === 'dark' ? 'border-gray-700 bg-gray-900/50' : 'border-gray-200 bg-gray-50'}`}
                  >
                    <div className="p-4">
                      <form onSubmit={handleEdit} className="flex gap-3">
                        <input
                          type="text"
                          value={editPrompt}
                          onChange={(e) => setEditPrompt(e.target.value)}
                          placeholder="What would you like to change? (e.g., 'add a hat', 'make it night time')"
                          className={`flex-1 rounded-lg border px-3 py-2 text-sm focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none ${
                            theme === 'dark' 
                              ? 'bg-gray-700 border-gray-600 text-white placeholder-gray-400' 
                              : 'bg-white border-gray-300 text-gray-900 placeholder-gray-500'
                          }`}
                          autoFocus
                        />
                        <button
                          type="submit"
                          disabled={isGenerating || !editPrompt.trim()}
                          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2 ${
                            theme === 'dark'
                              ? 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-700 disabled:text-gray-500 text-white'
                              : 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-100 disabled:text-gray-400 text-white'
                          }`}
                        >
                          {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                          Apply Edit
                        </button>
                      </form>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="p-8 flex justify-center bg-black/5 dark:bg-black/20">
                <img 
                  src={generatedImage} 
                  alt={prompt} 
                  className="max-w-full max-h-[600px] rounded-lg shadow-md object-contain"
                  referrerPolicy="no-referrer"
                />
              </div>
              <div className={`p-4 text-sm ${theme === 'dark' ? 'text-gray-400' : 'text-gray-500'}`}>
                <span className="font-medium">Current Prompt:</span> {prompt}
              </div>
            </motion.div>
          ) : isGenerating ? (
            <motion.div
              key="loading"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className={`relative overflow-hidden text-center py-20 rounded-2xl border ${
                theme === 'dark' ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
              }`}
            >
              <motion.div
                className="absolute inset-0 opacity-20"
                style={{
                  background: "linear-gradient(45deg, #6366f1, #a855f7, #ec4899)",
                  backgroundSize: "200% 200%"
                }}
                animate={{
                  backgroundPosition: ["0% 50%", "100% 50%", "0% 50%"]
                }}
                transition={{
                  duration: 3,
                  ease: "easeInOut",
                  repeat: Infinity
                }}
              />
              
              <div className="relative z-10 flex flex-col items-center justify-center">
                 <div className="relative mb-8">
                   <motion.div
                     animate={{ rotate: 360 }}
                     transition={{ duration: 3, repeat: Infinity, ease: "linear" }}
                     className="absolute -inset-4 rounded-full border-t-2 border-indigo-500 opacity-50"
                   />
                   <motion.div
                     animate={{ rotate: -360 }}
                     transition={{ duration: 4, repeat: Infinity, ease: "linear" }}
                     className="absolute -inset-2 rounded-full border-b-2 border-purple-500 opacity-50"
                   />
                   <div className={`w-20 h-20 rounded-full flex items-center justify-center ${theme === 'dark' ? 'bg-gray-700' : 'bg-white'} shadow-xl`}>
                      <Sparkles className="w-10 h-10 text-indigo-500" />
                   </div>
                 </div>
  
                 <motion.h3
                   animate={{ opacity: [0.5, 1, 0.5] }}
                   transition={{ duration: 2, repeat: Infinity }}
                   className={`text-2xl font-semibold mb-3 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`}
                 >
                   {isEditing ? 'Refining your masterpiece...' : 'Dreaming up your image...'}
                 </motion.h3>
                 
                 <p className={`text-base ${theme === 'dark' ? 'text-gray-400' : 'text-gray-500'}`}>
                   Applying AI magic to your prompt
                 </p>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className={`text-center py-20 rounded-2xl border-2 border-dashed ${
                theme === 'dark' ? 'border-gray-700 text-gray-500' : 'border-gray-200 text-gray-400'
              }`}
            >
              <Image className="w-16 h-16 mx-auto mb-4 opacity-50" />
              <p className="text-lg font-medium">Ready to create</p>
              <p className="text-sm opacity-70">Enter a prompt above to generate an image</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
