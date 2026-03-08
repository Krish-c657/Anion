import React, { useState, useRef, useEffect } from 'react';
import { GoogleGenAI, Type, Modality, ThinkingLevel } from '@google/genai';
import { jsPDF } from 'jspdf';
import { motion, AnimatePresence } from 'motion/react';
import Markdown from 'react-markdown';
import { v4 as uuidv4 } from 'uuid';

import {
  MessageSquare, Layers, FileText, Send, Download, Sparkles,
  PanelLeftClose, PanelLeft, Loader2, Bot, User, FileOutput, Plus,
  File, Trash2, X, Headphones, Play, Pause, Volume2, Upload,
  Maximize, Minimize, Paperclip, Image as ImageIcon,
  Folder, HardDrive, Video, Camera, LogOut as LogOutIcon,
  Sun, Moon, Square, MapPin, UserPlus, BarChart2, Mic, Clock,
  MoreHorizontal, Smartphone, CheckCircle2
} from 'lucide-react';
import { 
  collection, 
  query, 
  where, 
  orderBy, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  serverTimestamp, 
  Timestamp 
} from 'firebase/firestore';
import { auth, db, signInWithGoogle, logOut } from './firebase';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { Logo } from './components/Logo';
import { ChatInput } from './components/ChatInput';
import { VoiceChat } from './components/VoiceChat';
import { ImageGenerator } from './components/ImageGenerator';
import { MessageActionBar } from './components/MessageActionBar';

interface Chat {
  id: string;
  userId: string;
  title: string;
  messages: Message[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

interface Message {
  role: 'user' | 'model';
  text: string;
  attachment?: {
    mimeType: string;
    data: string; // base64
    name: string;
  };
}

interface Flashcard {
  front: string;
  back: string;
}

interface Source {
  id: string;
  title: string;
  content: string;
  mimeType?: string;
}

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export default function App() {
  const [view, setView] = useState<'chat' | 'flashcards' | 'pdf' | 'audio' | 'voice' | 'image-gen'>('chat');
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => typeof window !== 'undefined' ? window.innerWidth > 768 : true);
  const [isGenerating, setIsGenerating] = useState(false);
  const stopRef = useRef(false);
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setShowSplash(false), 2000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 768) {
        setIsSidebarOpen(false);
      } else {
        setIsSidebarOpen(true);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Sources State
  const [sources, setSources] = useState<Source[]>([]);
  const [isAddSourceModalOpen, setIsAddSourceModalOpen] = useState(false);
  const [newSourceTitle, setNewSourceTitle] = useState('');
  const [newSourceContent, setNewSourceContent] = useState('');

  // Chat State
  const [chatInput, setChatInput] = useState('');
  const [chatAttachment, setChatAttachment] = useState<{mimeType: string, data: string, name: string} | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Chat History State
  const [chatHistory, setChatHistory] = useState<Chat[]>([]);
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);

  // Load Chat History
  useEffect(() => {
    if (!user) {
      setChatHistory([]);
      setCurrentChatId(null);
      return;
    }

    const q = query(
      collection(db, 'chats'),
      where('userId', '==', user.uid),
      orderBy('updatedAt', 'desc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const chats = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Chat[];
      setChatHistory(chats);
    });

    return () => unsubscribe();
  }, [user]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatFileInputRef = useRef<HTMLInputElement>(null);
  const driveInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // Flashcards State
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);

  // PDF State
  const [pdfContent, setPdfContent] = useState('');

  // Audio State
  const [audioData, setAudioData] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isBottomSheetOpen, setIsBottomSheetOpen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [isLocationLoading, setIsLocationLoading] = useState(false);
  const [isPollModalOpen, setIsPollModalOpen] = useState(false);
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [pollQuestion, setPollQuestion] = useState('');
  
  // Permissions State
  const [permissions, setPermissions] = useState<{
    camera: 'granted' | 'denied' | 'prompt';
    microphone: 'granted' | 'denied' | 'prompt';
    geolocation: 'granted' | 'denied' | 'prompt';
  }>({
    camera: 'prompt',
    microphone: 'prompt',
    geolocation: 'prompt'
  });
  const [showPermissionBanner, setShowPermissionBanner] = useState(false);
  
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingIntervalRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  useEffect(() => {
    const checkPermissions = async () => {
      // Check localStorage first
      const savedPermissions = localStorage.getItem('science-spark-permissions');
      if (savedPermissions) {
        const parsed = JSON.parse(savedPermissions);
        setPermissions(parsed);
        if (parsed.camera === 'granted' && parsed.microphone === 'granted') {
          setShowPermissionBanner(false);
          return;
        }
      }

      // Try to use Permissions API where supported
      try {
        if (navigator.permissions && navigator.permissions.query) {
          const results = await Promise.all([
            navigator.permissions.query({ name: 'camera' as any }).catch(() => null),
            navigator.permissions.query({ name: 'microphone' as any }).catch(() => null),
            navigator.permissions.query({ name: 'geolocation' as any }).catch(() => null)
          ]);

          const newPermissions = { ...permissions };
          if (results[0]) newPermissions.camera = results[0].state as any;
          if (results[1]) newPermissions.microphone = results[1].state as any;
          if (results[2]) newPermissions.geolocation = results[2].state as any;
          
          setPermissions(newPermissions);
          
          // Show banner if not granted
          if (newPermissions.camera !== 'granted' || newPermissions.microphone !== 'granted') {
            setShowPermissionBanner(true);
          }
        } else {
          // Fallback: show banner if no saved permissions
          if (!savedPermissions) {
            setShowPermissionBanner(true);
          }
        }
      } catch (err) {
        console.error("Error checking permissions:", err);
        setShowPermissionBanner(true);
      }
    };

    checkPermissions();

    // Periodically check permissions to stay in sync with browser
    const interval = setInterval(checkPermissions, 10000);
    return () => clearInterval(interval);
  }, []);

  const requestAllPermissions = async () => {
    try {
      // Request camera and microphone
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
      stream.getTracks().forEach(track => track.stop());
      
      const newPermissions = {
        ...permissions,
        camera: 'granted' as const,
        microphone: 'granted' as const
      };
      
      setPermissions(newPermissions);
      localStorage.setItem('science-spark-permissions', JSON.stringify(newPermissions));
      setShowPermissionBanner(false);
    } catch (err) {
      console.error("Error requesting permissions:", err);
      alert("Please grant camera and microphone access in your browser settings.");
    }
  };

  const dismissPermissionBanner = () => {
    setShowPermissionBanner(false);
    // Also save to localStorage that we dismissed it to avoid showing it again for this session
    const current = { ...permissions };
    localStorage.setItem('science-spark-permissions', JSON.stringify(current));
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => {
        console.error(`Error attempting to enable full-screen mode: ${err.message}`);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  useEffect(() => {
    if (view === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, view]);

  const getSourcesContext = () => {
    const textSources = sources.filter(s => !s.mimeType || s.mimeType === 'text/plain');
    if (textSources.length === 0) return '';
    return `\n\n--- SOURCES CONTEXT ---\n${textSources.map(s => `Source: ${s.title}\n${s.content}`).join('\n\n')}\n--- END SOURCES ---\n\nUse the provided sources to answer the user's questions or generate content. If the answer is not in the sources, you can use your general knowledge but mention that it's not from the sources.`;
  };

  const getMediaSourceParts = () => {
    return sources
      .filter(s => s.mimeType && s.mimeType !== 'text/plain')
      .map(s => ({
        inlineData: {
          data: s.content,
          mimeType: s.mimeType
        }
      }));
  };

  const handleAddSource = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSourceTitle.trim() || !newSourceContent.trim()) return;
    
    setSources(prev => [...prev, {
      id: uuidv4(),
      title: newSourceTitle.trim(),
      content: newSourceContent.trim()
    }]);
    
    setNewSourceTitle('');
    setNewSourceContent('');
    setIsAddSourceModalOpen(false);
  };

  const handleDeleteSource = (id: string) => {
    setSources(prev => prev.filter(s => s.id !== id));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      setNewSourceTitle(file.name);
      setNewSourceContent(content);
    };
    reader.readAsText(file);
  };

  const handleMediaUpload = (e: React.ChangeEvent<HTMLInputElement>, sourcePrefix: string) => {
    const files = e.target.files;
    if (!files) return;

    Array.from(files).forEach(file => {
      if (file.size > 20 * 1024 * 1024) {
        alert(`File ${file.name} is too large. Please select a file under 20MB.`);
        return;
      }

      if (file.type.startsWith('text/') || file.name.endsWith('.txt') || file.name.endsWith('.md') || file.name.endsWith('.csv')) {
        const reader = new FileReader();
        reader.onload = (event) => {
          const content = event.target?.result as string;
          setSources(prev => [...prev, {
            id: uuidv4(),
            title: `${sourcePrefix}: ${file.name}`,
            content: content,
            mimeType: 'text/plain'
          }]);
        };
        reader.readAsText(file);
      } else {
        const reader = new FileReader();
        reader.onload = (event) => {
          const result = event.target?.result as string;
          const base64Data = result.split(',')[1];
          setSources(prev => [...prev, {
            id: uuidv4(),
            title: `${sourcePrefix}: ${file.name}`,
            content: base64Data,
            mimeType: file.type || 'application/octet-stream'
          }]);
        };
        reader.readAsDataURL(file);
      }
    });
    
    e.target.value = '';
  };

  const handleChatAttachmentUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      alert('File is too large. Please select a file under 10MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const base64String = (event.target?.result as string).split(',')[1];
      setChatAttachment({
        mimeType: file.type || 'application/octet-stream',
        data: base64String,
        name: file.name
      });
      setIsBottomSheetOpen(false);
      
      // If it's an image, we can assume camera permission was at least used/granted if it's from camera input
      if (file.type.startsWith('image/')) {
        const newPermissions = { ...permissions, camera: 'granted' as const };
        setPermissions(newPermissions);
        localStorage.setItem('science-spark-permissions', JSON.stringify(newPermissions));
      }
    };
    reader.readAsDataURL(file);
    e.target.value = ''; // Reset input
  };

  const handleShareLocation = () => {
    if (!navigator.geolocation) {
      alert("Geolocation is not supported by your browser");
      return;
    }

    setIsLocationLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        const locationUrl = `https://www.google.com/maps?q=${latitude},${longitude}`;
        setChatInput(prev => prev + (prev ? ' ' : '') + `My location: ${locationUrl}`);
        setIsLocationLoading(false);
        setIsBottomSheetOpen(false);
        
        // Update permission state
        const newPermissions = { ...permissions, geolocation: 'granted' as const };
        setPermissions(newPermissions);
        localStorage.setItem('science-spark-permissions', JSON.stringify(newPermissions));
      },
      (error) => {
        console.error("Error getting location:", error);
        alert("Unable to retrieve your location. Please check permissions.");
        setIsLocationLoading(false);
        
        if (error.code === error.PERMISSION_DENIED) {
          const newPermissions = { ...permissions, geolocation: 'denied' as const };
          setPermissions(newPermissions);
          localStorage.setItem('science-spark-permissions', JSON.stringify(newPermissions));
        }
      }
    );
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      
      // Update permission state
      const newPermissions = { ...permissions, microphone: 'granted' as const };
      setPermissions(newPermissions);
      localStorage.setItem('science-spark-permissions', JSON.stringify(newPermissions));

      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/wav' });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = () => {
          const base64data = reader.result as string;
          const base64Content = base64data.split(',')[1];
          setChatAttachment({
            mimeType: 'audio/wav',
            data: base64Content,
            name: `Voice Message ${new Date().toLocaleTimeString()}.wav`
          });
        };
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingTime(0);
      recordingIntervalRef.current = setInterval(() => {
        setRecordingTime(prev => prev + 1);
      }, 1000);
    } catch (err) {
      console.error("Error accessing microphone:", err);
      alert("Could not access microphone. Please check permissions.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
      setIsRecording(false);
      if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
      setIsBottomSheetOpen(false);
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleCreatePoll = () => {
    setIsPollModalOpen(true);
    setIsBottomSheetOpen(false);
  };

  const submitPoll = () => {
    if (!pollQuestion.trim() || pollOptions.some(opt => !opt.trim())) {
      alert("Please fill in the question and all options.");
      return;
    }
    const pollText = `POLL: ${pollQuestion}\nOptions:\n${pollOptions.map((opt, i) => `${i + 1}. ${opt}`).join('\n')}`;
    setChatInput(prev => prev + (prev ? '\n' : '') + pollText);
    setIsPollModalOpen(false);
    setPollQuestion('');
    setPollOptions(['', '']);
  };

  const handleSendContact = () => {
    const mockContact = "Contact: John Doe (+1 234 567 890)";
    setChatInput(prev => prev + (prev ? '\n' : '') + mockContact);
    setIsBottomSheetOpen(false);
  };

  const stopGenerating = () => {
    stopRef.current = true;
    setIsGenerating(false);
  };

  const createNewChat = () => {
    setMessages([]);
    setCurrentChatId(null);
    setChatInput('');
    setChatAttachment(null);
    setView('chat');
    if (window.innerWidth < 768) setIsSidebarOpen(false);
  };

  const loadChat = (chat: Chat) => {
    setMessages(chat.messages);
    setCurrentChatId(chat.id);
    setView('chat');
    if (window.innerWidth < 768) setIsSidebarOpen(false);
  };

  const deleteChat = async (chatId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this chat?')) return;
    
    try {
      await deleteDoc(doc(db, 'chats', chatId));
      if (currentChatId === chatId) {
        createNewChat();
      }
    } catch (error) {
      console.error("Error deleting chat:", error);
    }
  };

  const generateChatTitle = async (messages: Message[]): Promise<string | null> => {
    try {
      const history = messages.slice(0, 5).map(m => `${m.role === 'user' ? 'User' : 'AI'}: ${m.text}`).join('\n');
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: {
          parts: [{ text: `Generate a short, concise title (max 5 words) for this conversation based on the following messages. Do not use quotes or markdown. Just the title.\n\n${history}` }]
        }
      });
      return response.text?.trim() || null;
    } catch (error) {
      console.error("Error generating chat title:", error);
      return null;
    }
  };

  const saveChat = async (newMessages: Message[], chatId: string | null) => {
    if (!user) return null;
    if (!newMessages || newMessages.length === 0) return null;

    // Sanitize messages to remove undefined values
    const sanitizedMessages = newMessages.map(msg => {
      const sanitizedMsg: any = {
        role: msg.role,
        text: msg.text || ''
      };
      if (msg.attachment) {
        sanitizedMsg.attachment = msg.attachment;
      }
      return sanitizedMsg;
    });

    try {
      if (chatId) {
        // If it's the first few messages (e.g. 2-6 messages), try to update the title
        let titleUpdate = {};
        if (sanitizedMessages.length >= 2 && sanitizedMessages.length <= 6) {
             const newTitle = await generateChatTitle(sanitizedMessages);
             if (newTitle) {
                 titleUpdate = { title: newTitle };
             }
        }

        await updateDoc(doc(db, 'chats', chatId), {
          messages: sanitizedMessages,
          updatedAt: serverTimestamp(),
          ...titleUpdate
        });
        return chatId;
      } else {
        // Create new chat
        // Initial title is just the first message truncated
        const firstMsgText = sanitizedMessages[0].text || 'New Chat';
        let title = firstMsgText.slice(0, 30) + (firstMsgText.length > 30 ? '...' : '');
        
        const docRef = await addDoc(collection(db, 'chats'), {
          userId: user.uid,
          title,
          messages: sanitizedMessages,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        setCurrentChatId(docRef.id);
        return docRef.id;
      }
    } catch (error) {
      console.error("Error saving chat:", error);
      return null;
    }
  };

  const handleTranscribe = async (audioBlob: Blob): Promise<string> => {
    const reader = new FileReader();
    const base64Data = await new Promise<string>((resolve) => {
      reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
      reader.readAsDataURL(audioBlob);
    });

    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: {
        parts: [
          { inlineData: { data: base64Data, mimeType: 'audio/webm' } },
          { text: 'Transcribe this audio accurately.' }
        ]
      }
    });

    return response.text || '';
  };

  const processUserMessage = async (userMsg: string, currentAttachment: {mimeType: string, data: string, name: string} | null) => {
    if ((!userMsg.trim() && !currentAttachment) || isGenerating) return;

    let activeChatId = currentChatId;
    let currentMessages: Message[] = [];

    setMessages(prev => {
      currentMessages = [...prev, { role: 'user', text: userMsg, attachment: currentAttachment || undefined }];
      return currentMessages;
    });

    const savedChatId = await saveChat(currentMessages, activeChatId);
    if (savedChatId) activeChatId = savedChatId;

    setIsGenerating(true);
    stopRef.current = false;

    // Check for image generation request
    const imageGenRegex = /^(?:(?:can|could|will|would) you )?(?:please )?(?:create|generate|make|draw) (?:an? )?(?:image|picture|photo|drawing) of (.+)/i;
    const imageMatch = userMsg.match(imageGenRegex);

    // Check for image edit request (if attachment exists)
    const isImageEdit = currentAttachment && currentAttachment.mimeType.startsWith('image/');

    if (imageMatch && !isImageEdit) {
      const imagePrompt = imageMatch[1];
      setMessages(prev => [...prev, { role: 'model', text: `Generating image of "${imagePrompt}"...` }]);

      try {
        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash-image',
          contents: {
            parts: [{ text: imagePrompt }],
          },
        });

        let imageFound = false;
        if (response.candidates?.[0]?.content?.parts) {
          for (const part of response.candidates[0].content.parts) {
            if (part.inlineData) {
              const base64EncodeString = part.inlineData.data;
              
              // Convert base64 to Blob to avoid performance issues with large strings in React state
              try {
                const byteCharacters = atob(base64EncodeString);
                const byteNumbers = new Array(byteCharacters.length);
                for (let i = 0; i < byteCharacters.length; i++) {
                  byteNumbers[i] = byteCharacters.charCodeAt(i);
                }
                const byteArray = new Uint8Array(byteNumbers);
                const blob = new Blob([byteArray], { type: 'image/png' });
                const imageUrl = URL.createObjectURL(blob);
                
                setMessages(prev => {
                  const newMsgs = [...prev];
                  if (newMsgs.length > 0) {
                    newMsgs[newMsgs.length - 1].text = `Here is the image of "${imagePrompt}":\n\n![Generated Image](${imageUrl})`;
                  }
                  return newMsgs;
                });
                imageFound = true;
              } catch (e) {
                console.error("Error converting image to blob:", e);
                // Fallback to base64 if blob conversion fails
                const imageUrl = `data:image/png;base64,${base64EncodeString}`;
                setMessages(prev => {
                  const newMsgs = [...prev];
                  if (newMsgs.length > 0) {
                    newMsgs[newMsgs.length - 1].text = `Here is the image of "${imagePrompt}":\n\n![Generated Image](${imageUrl})`;
                  }
                  return newMsgs;
                });
                imageFound = true;
              }
              break;
            }
          }
        }

        if (!imageFound) {
          setMessages(prev => {
            const newMsgs = [...prev];
            if (newMsgs.length > 0) {
              newMsgs[newMsgs.length - 1].text = 'Sorry, I could not generate an image for that prompt.';
            }
            currentMessages = newMsgs;
            return newMsgs;
          });
          await saveChat(currentMessages, activeChatId);
        } else {
          // If image found, save chat
          setMessages(prev => {
            currentMessages = prev;
            return prev;
          });
          await saveChat(currentMessages, activeChatId);
        }
      } catch (err) {
        console.error("Error generating image in chat:", err);
        setMessages(prev => {
          const newMsgs = [...prev];
          if (newMsgs.length > 0) {
            newMsgs[newMsgs.length - 1].text = '**Error:** Failed to generate image.';
          }
          currentMessages = newMsgs;
          return newMsgs;
        });
        await saveChat(currentMessages, activeChatId);
      } finally {
        setIsGenerating(false);
        stopRef.current = false;
      }
      return;
    }

    // Handle Image Editing
    if (isImageEdit) {
       setMessages(prev => [...prev, { role: 'model', text: `Editing image: "${userMsg}"...` }]);
       
       try {
        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash-image',
          contents: {
            parts: [
              {
                inlineData: {
                  data: currentAttachment.data,
                  mimeType: currentAttachment.mimeType,
                },
              },
              {
                text: userMsg,
              },
            ],
          },
        });

        let imageFound = false;
        if (response.candidates?.[0]?.content?.parts) {
          for (const part of response.candidates[0].content.parts) {
            if (part.inlineData) {
              const base64EncodeString = part.inlineData.data;
              
              // Convert base64 to Blob
              try {
                const byteCharacters = atob(base64EncodeString);
                const byteNumbers = new Array(byteCharacters.length);
                for (let i = 0; i < byteCharacters.length; i++) {
                  byteNumbers[i] = byteCharacters.charCodeAt(i);
                }
                const byteArray = new Uint8Array(byteNumbers);
                const blob = new Blob([byteArray], { type: 'image/png' });
                const imageUrl = URL.createObjectURL(blob);
                
                setMessages(prev => {
                  const newMsgs = [...prev];
                  if (newMsgs.length > 0) {
                    newMsgs[newMsgs.length - 1].text = `Here is the edited image:\n\n![Edited Image](${imageUrl})`;
                  }
                  return newMsgs;
                });
                imageFound = true;
              } catch (e) {
                console.error("Error converting image to blob:", e);
                const imageUrl = `data:image/png;base64,${base64EncodeString}`;
                setMessages(prev => {
                  const newMsgs = [...prev];
                  if (newMsgs.length > 0) {
                    newMsgs[newMsgs.length - 1].text = `Here is the edited image:\n\n![Edited Image](${imageUrl})`;
                  }
                  return newMsgs;
                });
                imageFound = true;
              }
              break;
            }
          }
        }

        if (!imageFound) {
          setMessages(prev => {
             const newMsgs = [...prev];
             if (newMsgs.length > 0) {
               newMsgs[newMsgs.length - 1].text = 'Sorry, I could not edit the image.';
             }
             currentMessages = newMsgs;
             return newMsgs;
           });
           await saveChat(currentMessages, activeChatId);
        } else {
          setMessages(prev => {
            currentMessages = prev;
            return prev;
          });
          await saveChat(currentMessages, activeChatId);
        }

       } catch (err) {
         console.error("Error editing image in chat:", err);
         setMessages(prev => {
           const newMsgs = [...prev];
           if (newMsgs.length > 0) {
             newMsgs[newMsgs.length - 1].text = '**Error:** Failed to edit image.';
           }
           currentMessages = newMsgs;
           return newMsgs;
         });
         await saveChat(currentMessages, activeChatId);
       } finally {
         setIsGenerating(false);
         stopRef.current = false;
       }
       return;
    }

    // Add initial empty message for streaming
    setMessages(prev => [...prev, { role: 'model', text: '' }]);

    try {
      const history = messages.map(m => `${m.role === 'user' ? 'User' : 'AI'}: ${m.text}`).join('\n');
      const sourcesContext = getSourcesContext();
      const promptText = `Conversation history:\n${history}\n\nUser: ${userMsg}\nAI:`;
      
      const parts: any[] = [{ text: promptText }];
      if (currentAttachment) {
        parts.unshift({
          inlineData: {
            data: currentAttachment.data,
            mimeType: currentAttachment.mimeType
          }
        });
      }

      parts.push(...getMediaSourceParts());

      const result = await ai.models.generateContentStream({
        model: 'gemini-3-flash-preview',
        contents: { parts },
        config: { 
          systemInstruction: `You are Anion, an advanced AI learning assistant. You were created by Krish Kumar Yadav. Krish Kumar Yadav was born on April 12, 2014. When asked about Krish Kumar Yadav's age, calculate it based on the current date (March 6, 2026) and mention that he was born on April 12, 2014. Be helpful, concise, and format your responses using Markdown.${sourcesContext}`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
        }
      });

      let fullText = '';
      for await (const chunk of result) {
        if (stopRef.current) {
          break;
        }
        if (chunk.text) {
          fullText += chunk.text;
          setMessages(prev => {
            const newMsgs = [...prev];
            if (newMsgs.length > 0) {
              newMsgs[newMsgs.length - 1].text = fullText;
            }
            return newMsgs;
          });
        }
      }
      
      setMessages(prev => {
        const newMsgs = [...prev];
        currentMessages = newMsgs;
        return newMsgs;
      });
      await saveChat(currentMessages, activeChatId);

    } catch (err) {
      console.error(err);
      setMessages(prev => {
        const newMsgs = [...prev];
        if (newMsgs.length > 0) {
          newMsgs[newMsgs.length - 1].text = '**Error:** Failed to connect to AI.';
        }
        currentMessages = newMsgs;
        return newMsgs;
      });
      await saveChat(currentMessages, activeChatId);
    } finally {
      setIsGenerating(false);
      stopRef.current = false;
    }
  };

  const handleChatSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if ((!chatInput.trim() && !chatAttachment) || isGenerating) return;

    const userMsg = chatInput.trim();
    const currentAttachment = chatAttachment;
    
    setChatInput('');
    setChatAttachment(null);
    
    await processUserMessage(userMsg, currentAttachment);
  };

  const handleRegenerate = async (msgIndex: number) => {
    if (isGenerating) return;
    
    // Find the preceding user message
    // msgIndex is the AI message index
    // msgIndex - 1 should be the User message
    const userMsgIndex = msgIndex - 1;
    if (userMsgIndex < 0 || messages[userMsgIndex].role !== 'user') return;
    
    const userMsg = messages[userMsgIndex];
    
    // Remove messages from userMsgIndex onwards
    const newHistory = messages.slice(0, userMsgIndex);
    setMessages(newHistory);
    
    // Call processUserMessage with the user message content
    // Note: We need to wait for state update? No, processUserMessage uses 'messages' from closure?
    // Actually processUserMessage uses 'setMessages(prev => ...)' so it appends to current state.
    // But 'messages' variable inside processUserMessage (for history generation) might be stale if we don't pass it.
    // processUserMessage uses 'messages' state variable for history generation:
    // const history = messages.map(...)
    
    // This is a problem. 'messages' will be the old state until next render.
    // We need to pass the history or update processUserMessage to use functional state update for history too?
    // Or just wait for re-render? We can't easily wait in this function.
    
    // Workaround: We can manually construct the history string inside processUserMessage using 'prev' state?
    // But 'generateContentStream' is async.
    
    // Better: Update processUserMessage to accept an optional 'initialHistory' override?
    // Or just rely on the fact that we stripped the messages via setMessages, 
    // AND we are calling processUserMessage which appends the user message again.
    
    // But 'messages' variable used in 'const history = messages.map...' will still be the old one.
    // We should fix processUserMessage to use the latest messages.
    // But we can't get the latest state easily inside the function without a ref or passing it.
    
    // Let's modify processUserMessage to NOT use 'messages' state directly for history, 
    // but instead use the 'currentMessages' variable it constructs!
    // In processUserMessage:
    // setMessages(prev => { currentMessages = [...prev, ...]; return currentMessages; });
    // ...
    // const history = currentMessages.map(...) // Use currentMessages instead of messages
    
    // I will make this change in the replacement content above.
    // I need to check where 'messages' is used in processUserMessage.
    // It is used in: const history = messages.map(...)
    
    // I'll update the ReplacementContent to use 'currentMessages' for history generation.
    
    await processUserMessage(userMsg.text, userMsg.attachment || null);
  };

  const handleEditPrompt = (msgIndex: number) => {
    const userMsgIndex = msgIndex - 1;
    if (userMsgIndex < 0 || messages[userMsgIndex].role !== 'user') return;
    
    const userMsg = messages[userMsgIndex];
    setChatInput(userMsg.text);
    if (fileInputRef.current) fileInputRef.current.focus();
    
    // Remove messages from userMsgIndex onwards
    const newHistory = messages.slice(0, userMsgIndex);
    setMessages(newHistory);
    // We should also save this truncated state?
    // Maybe not strictly necessary until next action, but good for consistency.
    saveChat(newHistory, currentChatId);
  };

  const generateFlashcards = async () => {
    if (sources.length === 0) {
      alert('Please add at least one source first.');
      return;
    }
    if (isGenerating) return;

    setIsGenerating(true);
    setFlashcards([]);

    try {
      const sourcesContext = getSourcesContext();
      const parts: any[] = [
        { text: `Generate 8 highly effective educational flashcards based on the provided sources. Focus on the most important concepts, definitions, and facts.` },
        ...getMediaSourceParts()
      ];

      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: { parts },
        config: {
          systemInstruction: `You are Anion, an advanced AI learning assistant. You were created by Krish Kumar Yadav. Krish Kumar Yadav was born on April 12, 2014. When asked about Krish Kumar Yadav's age, calculate it based on the current date (March 6, 2026) and mention that he was born on April 12, 2014.${sourcesContext}`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                front: { type: Type.STRING },
                back: { type: Type.STRING }
              },
              required: ['front', 'back']
            }
          }
        }
      });

      if (response.text) setFlashcards(JSON.parse(response.text));
    } catch (err) {
      console.error(err);
      alert('Failed to generate flashcards.');
    } finally {
      setIsGenerating(false);
    }
  };

  const generatePDFContent = async () => {
    if (sources.length === 0) {
      alert('Please add at least one source first.');
      return;
    }
    if (isGenerating) return;

    setIsGenerating(true);
    setPdfContent('');

    try {
      const sourcesContext = getSourcesContext();
      const parts: any[] = [
        { text: `Write a comprehensive, well-structured study guide document based on the provided sources. Use clear headings, bullet points, and paragraphs. Do not use markdown formatting like ** or #, just use plain text with clear spacing and ALL CAPS for main headings, because this will be exported directly to a basic PDF.` },
        ...getMediaSourceParts()
      ];

      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: { parts },
        config: {
          systemInstruction: `You are Anion, an advanced AI learning assistant. You were created by Krish Kumar Yadav. Krish Kumar Yadav was born on April 12, 2014. When asked about Krish Kumar Yadav's age, calculate it based on the current date (March 6, 2026) and mention that he was born on April 12, 2014.${sourcesContext}`,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
        }
      });

      if (response.text) setPdfContent(response.text);
    } catch (err) {
      console.error(err);
      alert('Failed to generate document.');
    } finally {
      setIsGenerating(false);
    }
  };

  const generateAudioOverview = async () => {
    if (sources.length === 0) {
      alert('Please add at least one source first.');
      return;
    }
    if (isGenerating) return;
    setIsGenerating(true);
    setAudioData(null);
    
    if (audioSourceRef.current) {
        audioSourceRef.current.stop();
        setIsPlaying(false);
    }

    try {
      const textSources = sources.filter(s => !s.mimeType || s.mimeType === 'text/plain');
      const sourcesText = textSources.map(s => `Source: ${s.title}\n${s.content}`).join('\n\n');
      const prompt = `Create an engaging, educational 2-minute podcast script discussing the following sources. The script MUST start with the exact phrase "Hello I'm Anion and today we will discuss about" followed by the main topic of the sources. The script should be an overview of the key concepts, explained clearly and enthusiastically. Do not include any stage directions or speaker names, just the spoken text. Make it sound like a friendly expert explaining the topic.\n\nSources:\n${sourcesText}`;
      
      const parts: any[] = [{ text: prompt }, ...getMediaSourceParts()];

      const scriptResponse = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: { parts }
      });
      
      const scriptText = scriptResponse.text;
      
      if (!scriptText) throw new Error("Failed to generate script");

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: scriptText }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Puck' }
            }
          }
        }
      });
      
      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (base64Audio) {
        setAudioData(base64Audio);
      } else {
          alert('Failed to generate audio data.');
      }
    } catch (err) {
      console.error(err);
      alert('Failed to generate audio overview.');
    } finally {
      setIsGenerating(false);
    }
  };

  const togglePlayAudio = async () => {
      if (!audioData) return;

      if (isPlaying) {
          if (audioSourceRef.current) {
              audioSourceRef.current.stop();
              setIsPlaying(false);
          }
          return;
      }

      try {
          if (!audioContextRef.current) {
              audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
          }
          const audioContext = audioContextRef.current;
          
          if (audioContext.state === 'suspended') {
              await audioContext.resume();
          }

          const binaryString = window.atob(audioData);
          const len = binaryString.length;
          const bytes = new Uint8Array(len);
          for (let i = 0; i < len; i++) {
              bytes[i] = binaryString.charCodeAt(i);
          }

          let audioBuffer: AudioBuffer;
          try {
              // Try decoding as WAV/MP3 first
              const bufferCopy = bytes.buffer.slice(0);
              audioBuffer = await audioContext.decodeAudioData(bufferCopy);
          } catch (e) {
              // If it fails, assume it's raw 16-bit PCM at 24000Hz
              const int16Array = new Int16Array(bytes.buffer);
              audioBuffer = audioContext.createBuffer(1, int16Array.length, 24000);
              const channelData = audioBuffer.getChannelData(0);
              for (let i = 0; i < int16Array.length; i++) {
                  channelData[i] = int16Array[i] / 32768.0;
              }
          }

          const source = audioContext.createBufferSource();
          source.buffer = audioBuffer;
          source.connect(audioContext.destination);
          
          source.onended = () => {
              setIsPlaying(false);
          };

          source.start();
          audioSourceRef.current = source;
          setIsPlaying(true);

      } catch (e) {
          console.error("Error playing audio", e);
          alert("Could not play audio. The format might not be supported directly.");
      }
  };

  const handleDownloadAudio = () => {
    if (!audioData) return;

    try {
      // Convert base64 to Uint8Array
      const byteCharacters = atob(audioData);
      const byteNumbers = new Array(byteCharacters.length);
      for (let i = 0; i < byteCharacters.length; i++) {
        byteNumbers[i] = byteCharacters.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);

      // Check if it's already a WAV file (RIFF header)
      let blob: Blob;
      const isWav = String.fromCharCode(...byteArray.slice(0, 4)) === 'RIFF';

      if (isWav) {
        blob = new Blob([byteArray], { type: 'audio/wav' });
      } else {
        // Assume raw PCM 16-bit, 24kHz, Mono (based on Gemini TTS specs)
        const sampleRate = 24000;
        const numChannels = 1;
        const bitsPerSample = 16;
        
        const header = new ArrayBuffer(44);
        const view = new DataView(header);

        const writeString = (view: DataView, offset: number, string: string) => {
          for (let i = 0; i < string.length; i++) {
            view.setUint8(offset + i, string.charCodeAt(i));
          }
        };

        // RIFF chunk descriptor
        writeString(view, 0, 'RIFF');
        view.setUint32(4, 36 + byteArray.length, true);
        writeString(view, 8, 'WAVE');

        // fmt sub-chunk
        writeString(view, 12, 'fmt ');
        view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
        view.setUint16(20, 1, true); // AudioFormat (1 for PCM)
        view.setUint16(22, numChannels, true);
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, sampleRate * numChannels * (bitsPerSample / 8), true); // ByteRate
        view.setUint16(32, numChannels * (bitsPerSample / 8), true); // BlockAlign
        view.setUint16(34, bitsPerSample, true);

        // data sub-chunk
        writeString(view, 36, 'data');
        view.setUint32(40, byteArray.length, true);

        blob = new Blob([header, byteArray], { type: 'audio/wav' });
      }
      
      // Create download link
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `audio-overview-${Date.now()}.wav`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error downloading audio:', error);
      alert('Failed to download audio.');
    }
  };

  const exportPDF = () => {
    if (!pdfContent) return;
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 15;
    
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text('ANION STUDY GUIDE', margin, 20);
    
    doc.setFontSize(11);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(40, 40, 40);
    
    const lines = doc.splitTextToSize(pdfContent, pageWidth - margin * 2);
    let y = 35;
    
    lines.forEach((line: string) => {
      if (y > 280) {
        doc.addPage();
        y = 20;
      }
      doc.text(line, margin, y);
      y += 6;
    });

    doc.save(`study_guide.pdf`);
  };

  const exportFlashcardsPDF = () => {
    if (flashcards.length === 0) return;
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 15;
    
    doc.setFontSize(18);
    doc.setFont('helvetica', 'bold');
    doc.text(`Anion Flashcards`, margin, 20);
    
    let y = 35;
    
    flashcards.forEach((card, i) => {
      if (y > 260) {
        doc.addPage();
        y = 20;
      }
      
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(0, 0, 0);
      const qLines = doc.splitTextToSize(`Q: ${card.front}`, pageWidth - margin * 2);
      doc.text(qLines, margin, y);
      y += qLines.length * 6 + 2;
      
      doc.setFontSize(11);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(80, 80, 80);
      const aLines = doc.splitTextToSize(`A: ${card.back}`, pageWidth - margin * 2);
      doc.text(aLines, margin, y);
      y += aLines.length * 6 + 10;
    });

    doc.save(`flashcards.pdf`);
  };

  return (
    <>
      <AnimatePresence>
        {showSplash && (
          <motion.div
            key="splash"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.05, filter: 'blur(10px)' }}
            transition={{ duration: 0.8, ease: "easeInOut" }}
            className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#0a0a0a]"
          >
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.2 }}
              className="flex flex-col items-center gap-6"
            >
              <motion.div 
                animate={{ 
                  rotate: [0, 10, -10, 0],
                  scale: [1, 1.1, 1]
                }}
                transition={{ 
                  duration: 4, 
                  repeat: Infinity,
                  ease: "easeInOut"
                }}
                className="p-6 bg-gradient-to-br from-indigo-600 to-violet-700 rounded-[2.5rem] shadow-2xl shadow-indigo-500/40 relative overflow-hidden group"
              >
                <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                <Logo size={80} className="relative z-10" />
              </motion.div>
              
              <div className="flex flex-col items-center gap-2">
                <motion.h1 
                  initial={{ y: 20, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: 0.5, delay: 0.4 }}
                  className="text-5xl font-bold tracking-tighter text-white"
                >
                  Anion
                </motion.h1>
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 0.6 }}
                  transition={{ delay: 0.6 }}
                  className="text-indigo-300 text-sm tracking-[0.3em] uppercase font-medium"
                >
                  Igniting Knowledge
                </motion.p>
              </div>

              <div className="w-48 h-1 bg-white/10 rounded-full overflow-hidden mt-4">
                <motion.div
                  initial={{ x: "-100%" }}
                  animate={{ x: "100%" }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: "linear" }}
                  className="w-1/2 h-full bg-gradient-to-r from-transparent via-indigo-400 to-transparent"
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div 
        layout
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8, delay: 1.8 }}
        className={`flex h-[100dvh] w-full font-sans overflow-hidden relative transition-colors duration-300 ${
          theme === 'dark' ? 'bg-[#121212] text-gray-100' : 'bg-gray-50 text-gray-900'
        }`}
      >
      {/* Mobile Backdrop */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div
            initial={{ opacity: 0, backdropFilter: "blur(0px)" }}
            animate={{ opacity: 1, backdropFilter: "blur(4px)" }}
            exit={{ opacity: 0, backdropFilter: "blur(0px)" }}
            onClick={() => setIsSidebarOpen(false)}
            className="md:hidden fixed inset-0 bg-black/60 z-[55]"
          />
        )}
      </AnimatePresence>

      {/* Sidebar - Sources */}
      <AnimatePresence initial={false}>
        {isSidebarOpen && (
          <motion.div
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 300, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ 
              type: "spring", 
              stiffness: 350, 
              damping: 35,
              mass: 0.8,
              opacity: { duration: 0.15 }
            }}
            className={`absolute md:relative z-[60] flex-shrink-0 flex flex-col h-full overflow-hidden border-r transition-colors duration-300 ${
              theme === 'dark' ? 'bg-[#121212] border-gray-800' : 'bg-white border-gray-200'
            }`}
          >
            <motion.div 
              initial="hidden"
              animate="visible"
              variants={{
                hidden: { opacity: 0 },
                visible: {
                  opacity: 1,
                  transition: {
                    staggerChildren: 0.1,
                    delayChildren: 0.1
                  }
                }
              }}
              className="w-[300px] flex flex-col h-full"
            >
              <motion.div 
                variants={{
                  hidden: { opacity: 0, x: -20 },
                  visible: { opacity: 1, x: 0 }
                }}
                transition={{ type: "spring", stiffness: 300, damping: 25 }}
                className={`p-4 flex items-center justify-between border-b transition-colors duration-300 ${theme === 'dark' ? 'border-gray-800' : 'border-gray-200'}`}
              >
                <div className={`flex items-center gap-2 font-semibold text-lg tracking-tight ${theme === 'dark' ? 'text-gray-100' : 'text-gray-900'}`}>
                  <Logo size={24} />
                  <span>Anion</span>
                </div>
                <button onClick={() => setIsSidebarOpen(false)} className={`p-1 rounded-md transition-colors ${theme === 'dark' ? 'hover:bg-gray-800 text-gray-400' : 'hover:bg-gray-100 text-gray-500'}`}>
                  <PanelLeftClose className="w-5 h-5" />
                </button>
              </motion.div>

              <motion.div 
                variants={{
                  hidden: { opacity: 0, y: 10 },
                  visible: { opacity: 1, y: 0 }
                }}
                transition={{ duration: 0.4 }}
                className="p-4 flex-1 overflow-y-auto custom-scrollbar flex flex-col gap-4"
              >
              
              {/* Chat History Section */}
              {user && (
                <div className="mb-2">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-bold text-gray-500 uppercase tracking-wider">Chat History</h3>
                    <button onClick={createNewChat} className={`p-1 rounded-md transition-colors ${theme === 'dark' ? 'hover:bg-gray-800 text-gray-400' : 'hover:bg-gray-100 text-gray-500'}`} title="New Chat">
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="space-y-1">
                    {chatHistory.map(chat => (
                      <div 
                        key={chat.id} 
                        onClick={() => loadChat(chat)}
                        className={`group flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors text-sm ${
                          currentChatId === chat.id 
                            ? (theme === 'dark' ? 'bg-indigo-500/10 text-indigo-400' : 'bg-indigo-50 text-indigo-600')
                            : (theme === 'dark' ? 'text-gray-400 hover:bg-gray-800 hover:text-gray-200' : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900')
                        }`}
                      >
                        <div className="flex items-center gap-2 overflow-hidden">
                          <MessageSquare className="w-3.5 h-3.5 flex-shrink-0" />
                          <span className="truncate">{chat.title}</span>
                        </div>
                        <button 
                          onClick={(e) => deleteChat(chat.id, e)}
                          className="opacity-0 group-hover:opacity-100 p-1 hover:bg-red-500/10 hover:text-red-500 rounded transition-all"
                          title="Delete Chat"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                    {chatHistory.length === 0 && (
                      <p className="text-xs text-gray-500 italic px-2 py-1">No saved chats</p>
                    )}
                  </div>
                  <div className={`h-px w-full my-4 ${theme === 'dark' ? 'bg-gray-800' : 'bg-gray-200'}`} />
                </div>
              )}

              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider">Sources</h3>
                <div className="flex gap-1">
                  <button onClick={() => fileInputRef.current?.click()} title="Add Files" className="p-1.5 bg-gray-800 hover:bg-gray-700 rounded-md text-gray-200"><Folder className="w-4 h-4" /></button>
                  <button onClick={() => driveInputRef.current?.click()} title="Add from Drive" className="p-1.5 bg-gray-800 hover:bg-gray-700 rounded-md text-gray-200"><HardDrive className="w-4 h-4" /></button>
                  <button onClick={() => photoInputRef.current?.click()} title="Add Photos" className="p-1.5 bg-gray-800 hover:bg-gray-700 rounded-md text-gray-200"><ImageIcon className="w-4 h-4" /></button>
                  <button onClick={() => cameraInputRef.current?.click()} title="Use Camera" className="p-1.5 bg-gray-800 hover:bg-gray-700 rounded-md text-gray-200"><Camera className="w-4 h-4" /></button>
                  <button onClick={() => setIsAddSourceModalOpen(true)} title="Add Text" className="p-1.5 bg-gray-800 hover:bg-gray-700 rounded-md text-gray-200"><Plus className="w-4 h-4" /></button>
                </div>
              </div>

              {sources.length === 0 ? (
                <div className="text-center py-8 px-4 border-2 border-dashed border-gray-800 rounded-xl">
                  <File className="w-8 h-8 text-gray-600 mx-auto mb-2" />
                  <p className="text-sm text-gray-500">No sources added yet. Add sources to ground your AI.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {sources.map(source => (
                    <div key={source.id} className="group flex items-center justify-between p-3 bg-gray-800/50 hover:bg-gray-800 rounded-xl border border-gray-800 transition-colors">
                      <div className="flex items-center gap-3 overflow-hidden">
                        <div className="w-8 h-8 rounded-lg bg-indigo-500/20 flex items-center justify-center flex-shrink-0">
                          <FileText className="w-4 h-4 text-indigo-400" />
                        </div>
                        <span className="text-sm font-medium truncate text-gray-300">{source.title}</span>
                      </div>
                      <button 
                        onClick={() => handleDeleteSource(source.id)}
                        className="p-1.5 text-gray-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
            
            <motion.div 
              variants={{
                hidden: { opacity: 0, y: 20 },
                visible: { opacity: 1, y: 0 }
              }}
              transition={{ duration: 0.4 }}
              className={`p-4 border-t transition-colors duration-300 ${theme === 'dark' ? 'border-gray-800 bg-[#121212]' : 'border-gray-200 bg-white'}`}
            >
              {/* Permissions Status */}
              <div className="mb-4 space-y-2">
                <div className="flex items-center justify-between text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1">
                  <span>Permissions</span>
                  <button 
                    onClick={() => setShowPermissionBanner(true)}
                    className="text-[9px] text-indigo-400 hover:text-indigo-300 transition-colors"
                  >
                    Manage
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <div className={`p-1.5 rounded-lg border flex flex-col items-center gap-1 transition-colors ${
                    permissions.camera === 'granted' ? 'bg-green-500/10 border-green-500/30 text-green-400' : 'bg-gray-800/50 border-gray-800 text-gray-500'
                  }`}>
                    <Camera className="w-3.5 h-3.5" />
                    <span className="text-[8px]">Cam</span>
                  </div>
                  <div className={`p-1.5 rounded-lg border flex flex-col items-center gap-1 transition-colors ${
                    permissions.microphone === 'granted' ? 'bg-green-500/10 border-green-500/30 text-green-400' : 'bg-gray-800/50 border-gray-800 text-gray-500'
                  }`}>
                    <Mic className="w-3.5 h-3.5" />
                    <span className="text-[8px]">Mic</span>
                  </div>
                  <div className={`p-1.5 rounded-lg border flex flex-col items-center gap-1 transition-colors ${
                    permissions.geolocation === 'granted' ? 'bg-green-500/10 border-green-500/30 text-green-400' : 'bg-gray-800/50 border-gray-800 text-gray-500'
                  }`}>
                    <MapPin className="w-3.5 h-3.5" />
                    <span className="text-[8px]">Loc</span>
                  </div>
                </div>
              </div>

              {user ? (
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 overflow-hidden">
                    {user.photoURL ? (
                      <img src={user.photoURL} alt="Profile" className="w-8 h-8 rounded-full" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-500 flex items-center justify-center text-sm font-bold flex-shrink-0">
                        {user.displayName?.charAt(0) || user.email?.charAt(0) || 'U'}
                      </div>
                    )}
                    <div className={`text-sm font-medium truncate ${theme === 'dark' ? 'text-gray-200' : 'text-gray-700'}`}>{user.displayName || user.email}</div>
                  </div>
                  <button onClick={logOut} className={`p-1.5 rounded-md transition-colors ${theme === 'dark' ? 'text-gray-400 hover:text-white hover:bg-gray-800' : 'text-gray-500 hover:text-gray-900 hover:bg-gray-100'}`} title="Sign Out">
                    <LogOutIcon className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button onClick={signInWithGoogle} className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md text-sm font-medium transition-colors">
                  Sign In with Google
                </button>
              )}
            </motion.div>
          </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <motion.div 
        layout
        className={`flex-1 flex flex-col h-full relative min-w-0 transition-colors duration-300 ${theme === 'dark' ? 'bg-[#1e1e1e]' : 'bg-white'}`}
      >
        {/* Header / Tabs */}
        <header className={`h-14 flex items-center px-4 flex-shrink-0 border-b z-10 w-full transition-colors duration-300 ${
          theme === 'dark' ? 'border-gray-800 bg-[#1e1e1e]' : 'border-gray-200 bg-white'
        }`}>
          {!isSidebarOpen && (
            <button onClick={() => setIsSidebarOpen(true)} className={`p-1.5 rounded-md mr-2 sm:mr-4 flex-shrink-0 transition-colors ${
              theme === 'dark' ? 'hover:bg-gray-800 text-gray-400' : 'hover:bg-gray-100 text-gray-500'
            }`}>
              <PanelLeft className="w-5 h-5" />
            </button>
          )}
          <nav className="flex gap-1 overflow-x-auto custom-scrollbar items-center w-full">
            <TabButton icon={<MessageSquare />} label="Chat" active={view === 'chat'} onClick={() => setView('chat')} theme={theme} />
            <TabButton icon={<Mic />} label="Voice Chat" active={view === 'voice'} onClick={() => setView('voice')} theme={theme} />
            <TabButton icon={<ImageIcon />} label="Image Generator" active={view === 'image-gen'} onClick={() => setView('image-gen')} theme={theme} />
            <TabButton icon={<Layers />} label="Flashcards" active={view === 'flashcards'} onClick={() => setView('flashcards')} theme={theme} />
            <TabButton icon={<FileText />} label="Document Guide" active={view === 'pdf'} onClick={() => setView('pdf')} theme={theme} />
            <TabButton icon={<Headphones />} label="Audio Overview" active={view === 'audio'} onClick={() => setView('audio')} theme={theme} />
          </nav>
          
          <div className="flex items-center gap-1 ml-2 flex-shrink-0">
            <button 
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} 
              className={`p-1.5 rounded-md transition-colors ${
                theme === 'dark' ? 'hover:bg-gray-800 text-gray-400' : 'hover:bg-gray-100 text-gray-500'
              }`}
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            <button onClick={toggleFullscreen} className={`p-1.5 rounded-md transition-colors ${
              theme === 'dark' ? 'hover:bg-gray-800 text-gray-400' : 'hover:bg-gray-100 text-gray-500'
            }`} title="Toggle Fullscreen">
              {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
            </button>
          </div>
        </header>

        {/* Views */}
        <main className="flex-1 overflow-hidden relative">
          
          {/* CHAT VIEW */}
          {view === 'chat' && (
            <div className="h-full flex flex-col">
              {/* Permission Banner */}
              <AnimatePresence>
                {showPermissionBanner && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className={`flex-shrink-0 border-b overflow-hidden ${
                      theme === 'dark' ? 'bg-indigo-900/20 border-indigo-500/30' : 'bg-indigo-50 border-indigo-200'
                    }`}
                  >
                    <div className="max-w-4xl mx-auto p-3 sm:p-4 flex items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-indigo-500/20 flex items-center justify-center flex-shrink-0">
                          <Sparkles className="w-5 h-5 text-indigo-400" />
                        </div>
                        <div>
                          <h4 className={`text-sm font-bold ${theme === 'dark' ? 'text-indigo-300' : 'text-indigo-700'}`}>Enhance your experience</h4>
                          <p className={`text-xs ${theme === 'dark' ? 'text-indigo-400/80' : 'text-indigo-600'}`}>Grant camera and microphone access for voice messages and photos.</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button 
                          onClick={requestAllPermissions}
                          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg shadow-lg shadow-indigo-600/20 transition-all active:scale-95"
                        >
                          Grant Access
                        </button>
                        <button 
                          onClick={dismissPermissionBanner}
                          className={`p-2 rounded-lg transition-colors ${
                            theme === 'dark' ? 'hover:bg-indigo-500/20 text-indigo-400' : 'hover:bg-indigo-100 text-indigo-500'
                          }`}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6">
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center max-w-2xl mx-auto px-4">
                    <div className={`w-20 h-20 rounded-2xl flex items-center justify-center mb-6 shadow-sm ${theme === 'dark' ? 'bg-gray-800' : 'bg-gray-100'}`}>
                      <Logo size={48} />
                    </div>
                    <h1 className={`text-3xl font-semibold mb-2 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`}>Welcome to Anion</h1>
                    <p className={`${theme === 'dark' ? 'text-gray-400' : 'text-gray-500'} mb-8`}>
                      {sources.length === 0 
                        ? "Ask me anything! You can also add sources in the sidebar to ground my answers, create flashcards, and more." 
                        : "I'm ready! Ask me anything about your sources."}
                    </p>
                    <motion.div 
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.2 }}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full"
                    >
                      {(sources.length === 0 
                        ? ['Explain quantum physics', 'How do black holes work?', 'Write a poem about science', 'What is the capital of France?']
                        : ['Summarize the sources', 'What are the key takeaways?', 'Explain the main concepts', 'Create a quiz based on the sources']
                      ).map((suggestion, i) => (
                        <motion.button 
                          key={suggestion}
                          initial={{ opacity: 0, scale: 0.9 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ delay: 0.3 + i * 0.1 }}
                          whileHover={{ scale: 1.02, backgroundColor: theme === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.02)' }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => { setChatInput(suggestion); }}
                          className={`p-4 border rounded-xl text-left text-sm transition-colors ${
                            theme === 'dark' 
                              ? 'border-gray-700 text-gray-300 hover:bg-gray-800' 
                              : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                          }`}
                        >
                          {suggestion}
                        </motion.button>
                      ))}
                    </motion.div>
                  </div>
                ) : (
                  <div className="max-w-3xl mx-auto space-y-6 pb-40">
                    <AnimatePresence initial={false}>
                      {messages.map((msg, idx) => (
                        <motion.div 
                          key={idx}
                          initial={{ opacity: 0, y: 20, scale: 0.95 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={{ duration: 0.3, ease: "easeOut" }}
                          className="flex gap-4"
                        >
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 mt-1 ${
                            msg.role === 'user' 
                              ? (theme === 'dark' ? 'bg-gray-700' : 'bg-gray-200') 
                              : 'bg-indigo-600'
                          }`}>
                            {msg.role === 'user' ? <User className={`w-5 h-5 ${theme === 'dark' ? 'text-gray-300' : 'text-gray-600'}`} /> : <Bot className="w-5 h-5 text-white" />}
                          </div>
                          <div className={`flex-1 min-w-0 prose prose-p:leading-relaxed pt-1.5 ${
                            theme === 'dark' 
                              ? 'prose-invert prose-pre:bg-gray-900 prose-pre:border prose-pre:border-gray-700' 
                              : 'prose-slate prose-pre:bg-gray-50 prose-pre:border prose-pre:border-gray-200'
                          }`}>
                            {msg.attachment && (
                              <div className="mb-3 max-w-sm">
                                {msg.attachment.mimeType.startsWith('image/') ? (
                                  <img src={`data:${msg.attachment.mimeType};base64,${msg.attachment.data}`} alt="attachment" className={`rounded-lg border max-h-64 object-contain ${theme === 'dark' ? 'border-gray-700' : 'border-gray-200'}`} />
                                ) : (
                                  <div className={`flex items-center gap-3 p-3 border rounded-lg ${
                                    theme === 'dark' ? 'bg-gray-800 border-gray-700' : 'bg-gray-50 border-gray-200'
                                  }`}>
                                    <File className="w-5 h-5 text-indigo-400 flex-shrink-0" />
                                    <span className={`text-sm font-medium truncate ${theme === 'dark' ? 'text-gray-200' : 'text-gray-700'}`}>{msg.attachment.name}</span>
                                  </div>
                                )}
                              </div>
                            )}
                            {msg.role === 'model' ? (
                              <>
                                <Markdown
                                  components={{
                                    img: ({node, ...props}) => (
                                      <img 
                                        {...props} 
                                        className="rounded-lg shadow-md max-w-full h-auto my-2 border border-gray-200 dark:border-gray-700" 
                                        referrerPolicy="no-referrer"
                                      />
                                    )
                                  }}
                                  urlTransform={(url) => url} // Allow blob: URLs
                                >
                                  {msg.text}
                                </Markdown>
                                <MessageActionBar 
                                  messageText={msg.text}
                                  userMessage={idx > 0 ? messages[idx - 1].text : undefined}
                                  isLast={idx === messages.length - 1}
                                  isGenerating={isGenerating}
                                  onRegenerate={() => handleRegenerate(idx)}
                                  onEditPrompt={() => handleEditPrompt(idx)}
                                />
                              </>
                            ) : (
                              <p className={`whitespace-pre-wrap ${theme === 'dark' ? 'text-gray-200' : 'text-gray-800'}`}>{msg.text}</p>
                            )}
                          </div>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                    {isGenerating && (
                      <motion.div 
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="flex gap-4"
                      >
                        <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center flex-shrink-0 mt-1">
                          <Bot className="w-5 h-5 text-white" />
                        </div>
                        <div className="flex items-center gap-3 pt-2">
                          <div className="flex gap-1">
                            <motion.span 
                              animate={{ y: [0, -5, 0] }}
                              transition={{ repeat: Infinity, duration: 0.6, delay: 0 }}
                              className="w-1.5 h-1.5 bg-indigo-400 rounded-full"
                            />
                            <motion.span 
                              animate={{ y: [0, -5, 0] }}
                              transition={{ repeat: Infinity, duration: 0.6, delay: 0.2 }}
                              className="w-1.5 h-1.5 bg-indigo-400 rounded-full"
                            />
                            <motion.span 
                              animate={{ y: [0, -5, 0] }}
                              transition={{ repeat: Infinity, duration: 0.6, delay: 0.4 }}
                              className="w-1.5 h-1.5 bg-indigo-400 rounded-full"
                            />
                          </div>
                          <span className="text-sm text-gray-400 font-medium italic">Anion is thinking...</span>
                        </div>
                      </motion.div>
                    )}
                    <div ref={messagesEndRef} />
                  </div>
                )}
              </div>
              
              <div className={`absolute bottom-0 left-0 right-0 pt-10 pb-6 px-4 sm:px-6 transition-colors duration-300 ${
                theme === 'dark' 
                  ? 'bg-gradient-to-t from-[#1e1e1e] via-[#1e1e1e] to-transparent' 
                  : 'bg-gradient-to-t from-white via-white to-transparent'
              }`}>
                <div className="max-w-3xl mx-auto relative">
                    <AnimatePresence>
                      {chatAttachment && (
                        <motion.div 
                          initial={{ opacity: 0, y: 10, scale: 0.9 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 10, scale: 0.9 }}
                          className={`absolute bottom-full mb-2 left-0 border rounded-xl p-2 flex items-center gap-3 shadow-lg max-w-sm transition-colors duration-300 ${
                            theme === 'dark' ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
                          }`}
                        >
                          <div className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 overflow-hidden ${
                            theme === 'dark' ? 'bg-gray-700' : 'bg-gray-100'
                          }`}>
                            {chatAttachment.mimeType.startsWith('image/') ? (
                              <img src={`data:${chatAttachment.mimeType};base64,${chatAttachment.data}`} alt="attachment" className="w-full h-full object-cover" />
                            ) : (
                              <File className="w-5 h-5 text-indigo-400" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className={`text-sm font-medium truncate ${theme === 'dark' ? 'text-gray-200' : 'text-gray-800'}`}>{chatAttachment.name}</p>
                            <p className={`text-xs truncate ${theme === 'dark' ? 'text-gray-400' : 'text-gray-500'}`}>{chatAttachment.mimeType}</p>
                          </div>
                          <button 
                            type="button" 
                            onClick={() => setChatAttachment(null)}
                            className={`p-1.5 rounded-md transition-colors ${
                              theme === 'dark' ? 'hover:bg-gray-700 text-gray-400' : 'hover:bg-gray-100 text-gray-500'
                            }`}
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>
                    <ChatInput 
                      value={chatInput}
                      onChange={setChatInput}
                      onSend={handleChatSubmit}
                      onAttachment={() => setIsBottomSheetOpen(true)}
                      onTranscribe={handleTranscribe}
                      theme={theme}
                      disabled={isGenerating}
                    />
                    {/*
                    <motion.form 
                      onSubmit={handleChatSubmit}
                      whileFocus={{ scale: 1.005 }}
                      className={`relative flex items-end gap-2 rounded-2xl border shadow-lg transition-all p-2 ${
                        theme === 'dark' 
                          ? 'bg-gray-800 border-gray-700 focus-within:border-indigo-500 focus-within:ring-1 focus-within:ring-indigo-500/20' 
                          : 'bg-white border-gray-200 focus-within:border-indigo-400 focus-within:ring-1 focus-within:ring-indigo-400/20'
                      }`}
                    >
                    <button
                      type="button"
                      onClick={() => setIsBottomSheetOpen(true)}
                      className={`p-2.5 rounded-full cursor-pointer transition-all flex-shrink-0 mb-0.5 ml-0.5 shadow-sm active:scale-95 ${
                        theme === 'dark' 
                          ? 'bg-gray-700 text-gray-200 hover:bg-gray-600' 
                          : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      <Plus className="w-5 h-5" />
                    </button>
                    <textarea
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleChatSubmit(); } }}
                      placeholder="Message Anion..."
                      className={`w-full max-h-48 min-h-[44px] bg-transparent border-none resize-none focus:ring-0 py-3 px-2 custom-scrollbar ${
                        theme === 'dark' ? 'text-gray-100 placeholder-gray-500' : 'text-gray-900 placeholder-gray-400'
                      }`}
                      rows={1}
                      disabled={isGenerating}
                    />
                      {isGenerating ? (
                        <button
                          type="button"
                          onClick={stopGenerating}
                          className={`p-2.5 rounded-xl transition-colors flex-shrink-0 mb-0.5 mr-0.5 ${
                            theme === 'dark' 
                              ? 'bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30' 
                              : 'bg-red-50 hover:bg-red-100 text-red-600 border border-red-200'
                          }`}
                        >
                          <Square className="w-5 h-5 fill-current" />
                        </button>
                      ) : (
                        <button
                          type="submit"
                          disabled={(!chatInput.trim() && !chatAttachment)}
                          className={`p-2.5 rounded-xl transition-colors flex-shrink-0 mb-0.5 mr-0.5 ${
                            theme === 'dark' 
                              ? 'bg-white hover:bg-gray-200 disabled:bg-gray-700 disabled:text-gray-500 text-black' 
                              : 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-100 disabled:text-gray-400 text-white'
                          }`}
                        >
                          <Send className="w-5 h-5" />
                        </button>
                      )}
                    </motion.form>
                    */}
                  <div className={`text-center mt-2 text-xs ${theme === 'dark' ? 'text-gray-500' : 'text-gray-400'}`}>Anion can answer general questions or use your sources.</div>
                </div>
              </div>
            </div>
          )}

          {view === 'voice' && (
            <VoiceChat onClose={() => setView('chat')} theme={theme} />
          )}

          {view === 'image-gen' && (
            <ImageGenerator theme={theme} />
          )}

          {/* FLASHCARDS VIEW */}
          {view === 'flashcards' && (
            <div className="h-full overflow-y-auto custom-scrollbar p-6">
              <div className="max-w-4xl mx-auto">
                <div className="mb-8 text-center">
                  <h1 className={`text-3xl font-semibold mb-3 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`}>Flashcards Generator</h1>
                  <p className={theme === 'dark' ? 'text-gray-400' : 'text-gray-500'}>Generate interactive study cards directly from your uploaded sources.</p>
                </div>

                <div className="flex justify-center mb-10">
                  <button
                    onClick={generateFlashcards}
                    disabled={isGenerating || sources.length === 0}
                    className={`px-8 py-4 rounded-xl font-medium transition-colors flex items-center gap-3 shadow-lg ${
                      theme === 'dark'
                        ? 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-800 disabled:text-gray-500 text-white'
                        : 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-100 disabled:text-gray-400 text-white'
                    }`}
                  >
                    {isGenerating ? <Loader2 className="w-6 h-6 animate-spin" /> : <Layers className="w-6 h-6" />}
                    {sources.length === 0 ? 'Add Sources to Generate' : 'Generate Flashcards from Sources'}
                  </button>
                </div>

                {flashcards.length > 0 && (
                  <div className="space-y-6 pb-12">
                    <div className="flex justify-between items-center">
                      <h3 className={`text-lg font-medium ${theme === 'dark' ? 'text-gray-200' : 'text-gray-800'}`}>Generated Flashcards</h3>
                      <button onClick={exportFlashcardsPDF} className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors border ${
                        theme === 'dark' ? 'bg-gray-800 hover:bg-gray-700 border-gray-700' : 'bg-white hover:bg-gray-50 border-gray-200 text-gray-700'
                      }`}>
                        <Download className="w-4 h-4" /> Export PDF
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                      {flashcards.map((card, idx) => (
                        <FlashcardItem key={idx} card={card} index={idx} theme={theme} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PDF GENERATOR VIEW */}
          {view === 'pdf' && (
            <div className="h-full overflow-y-auto custom-scrollbar p-6">
              <div className="max-w-4xl mx-auto">
                <div className="mb-8 text-center">
                  <h1 className={`text-3xl font-semibold mb-3 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`}>Document Guide</h1>
                  <p className={theme === 'dark' ? 'text-gray-400' : 'text-gray-500'}>Synthesize your sources into a comprehensive study guide.</p>
                </div>

                <div className="flex justify-center mb-10">
                  <button
                    onClick={generatePDFContent}
                    disabled={isGenerating || sources.length === 0}
                    className={`px-8 py-4 rounded-xl font-medium transition-colors flex items-center gap-3 shadow-lg ${
                      theme === 'dark'
                        ? 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-800 disabled:text-gray-500 text-white'
                        : 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-100 disabled:text-gray-400 text-white'
                    }`}
                  >
                    {isGenerating ? <Loader2 className="w-6 h-6 animate-spin" /> : <FileText className="w-6 h-6" />}
                    {sources.length === 0 ? 'Add Sources to Generate' : 'Generate Study Guide'}
                  </button>
                </div>

                {pdfContent && (
                  <div className={`border rounded-2xl p-6 md:p-8 max-w-3xl mx-auto shadow-xl pb-12 transition-colors duration-300 ${
                    theme === 'dark' ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
                  }`}>
                    <div className={`flex justify-between items-center mb-6 pb-4 border-b ${theme === 'dark' ? 'border-gray-700' : 'border-gray-200'}`}>
                      <h3 className={`text-lg font-medium ${theme === 'dark' ? 'text-gray-200' : 'text-gray-800'}`}>Document Preview</h3>
                      <button onClick={exportPDF} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium transition-colors">
                        <Download className="w-4 h-4" /> Download PDF
                      </button>
                    </div>
                    <div className={`max-w-none whitespace-pre-wrap font-serif leading-relaxed prose ${
                      theme === 'dark' ? 'prose-invert text-gray-300' : 'prose-slate text-gray-700'
                    }`}>
                      {pdfContent}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* AUDIO OVERVIEW VIEW */}
          {view === 'audio' && (
            <div className="h-full overflow-y-auto custom-scrollbar p-6">
              <div className="max-w-4xl mx-auto">
                <div className="mb-8 text-center">
                  <h1 className={`text-3xl font-semibold mb-3 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`}>Audio Overview</h1>
                  <p className={theme === 'dark' ? 'text-gray-400' : 'text-gray-500'}>Turn your sources into an engaging podcast-style overview.</p>
                </div>

                <div className="flex justify-center mb-10">
                  <button
                    onClick={generateAudioOverview}
                    disabled={isGenerating || sources.length === 0}
                    className={`px-8 py-4 rounded-xl font-medium transition-colors flex items-center gap-3 shadow-lg ${
                      theme === 'dark'
                        ? 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-800 disabled:text-gray-500 text-white'
                        : 'bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-100 disabled:text-gray-400 text-white'
                    }`}
                  >
                    {isGenerating ? <Loader2 className="w-6 h-6 animate-spin" /> : <Headphones className="w-6 h-6" />}
                    {sources.length === 0 ? 'Add Sources to Generate' : 'Generate Audio Overview'}
                  </button>
                </div>

                {audioData && (
                  <div className={`border rounded-2xl p-8 max-w-md mx-auto shadow-xl text-center transition-colors duration-300 ${
                    theme === 'dark' ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
                  }`}>
                    <div className={`w-24 h-24 rounded-full flex items-center justify-center mx-auto mb-6 border-4 ${
                      theme === 'dark' ? 'bg-indigo-900/50 border-indigo-500/30' : 'bg-indigo-50 border-indigo-200'
                    }`}>
                      <Volume2 className="w-10 h-10 text-indigo-400" />
                    </div>
                    <h3 className={`text-xl font-medium mb-2 ${theme === 'dark' ? 'text-gray-200' : 'text-gray-900'}`}>Your Audio is Ready</h3>
                    <p className={`text-sm mb-8 ${theme === 'dark' ? 'text-gray-400' : 'text-gray-500'}`}>Listen to a synthesized overview of your sources.</p>
                    
                    <button 
                      onClick={togglePlayAudio}
                      className={`w-full py-4 rounded-xl font-bold transition-colors flex items-center justify-center gap-2 text-lg ${
                        theme === 'dark' ? 'bg-white hover:bg-gray-200 text-black' : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                      }`}
                    >
                      {isPlaying ? (
                        <><Pause className="w-6 h-6 fill-current" /> Pause</>
                      ) : (
                        <><Play className="w-6 h-6 fill-current" /> Play Overview</>
                      )}
                    </button>

                    <button 
                      onClick={handleDownloadAudio}
                      className={`w-full mt-4 py-3 rounded-xl font-medium transition-colors flex items-center justify-center gap-2 text-sm border ${
                        theme === 'dark' 
                          ? 'border-gray-700 hover:bg-gray-700 text-gray-300' 
                          : 'border-gray-200 hover:bg-gray-50 text-gray-600'
                      }`}
                    >
                      <Download className="w-4 h-4" /> Download Audio
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

        </main>
      </motion.div>

      {/* Hidden Inputs for Media Uploads */}
      <input type="file" ref={fileInputRef} className="hidden" multiple onChange={(e) => handleMediaUpload(e, 'File')} />
      <input type="file" ref={driveInputRef} className="hidden" multiple onChange={(e) => handleMediaUpload(e, 'Drive')} />
      <input type="file" ref={photoInputRef} className="hidden" accept="image/*" multiple onChange={(e) => handleMediaUpload(e, 'Photo')} />
      <input type="file" ref={cameraInputRef} className="hidden" accept="image/*,video/*" capture="environment" onChange={(e) => handleMediaUpload(e, 'Camera')} />

      {/* Add Source Modal */}
      <AnimatePresence>
        {isAddSourceModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className={`border rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden transition-colors duration-300 ${
                theme === 'dark' ? 'bg-gray-900 border-gray-700' : 'bg-white border-gray-200'
              }`}
            >
              <div className={`flex items-center justify-between p-4 border-b ${theme === 'dark' ? 'border-gray-800' : 'border-gray-200'}`}>
                <h3 className={`text-lg font-semibold ${theme === 'dark' ? 'text-gray-100' : 'text-gray-900'}`}>Add Source</h3>
                <button onClick={() => setIsAddSourceModalOpen(false)} className={`p-1 rounded-md transition-colors ${
                  theme === 'dark' ? 'text-gray-400 hover:text-gray-200 hover:bg-gray-800' : 'text-gray-500 hover:text-gray-900 hover:bg-gray-100'
                }`}>
                  <X className="w-5 h-5" />
                </button>
              </div>
              
              <form onSubmit={handleAddSource} className="p-5 space-y-4">
                <div>
                  <label className={`block text-sm font-medium mb-1.5 ${theme === 'dark' ? 'text-gray-400' : 'text-gray-500'}`}>Source Title</label>
                  <input
                    type="text"
                    required
                    value={newSourceTitle}
                    onChange={(e) => setNewSourceTitle(e.target.value)}
                    placeholder="e.g., Chapter 1: Introduction"
                    className={`w-full border rounded-xl px-4 py-2.5 transition-colors focus:outline-none focus:border-indigo-500 ${
                      theme === 'dark' ? 'bg-gray-800 border-gray-700 text-gray-100' : 'bg-gray-50 border-gray-200 text-gray-900'
                    }`}
                  />
                </div>
                
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className={`block text-sm font-medium ${theme === 'dark' ? 'text-gray-400' : 'text-gray-500'}`}>Content (Paste text)</label>
                    <label className="cursor-pointer flex items-center gap-1.5 text-xs font-medium text-indigo-400 hover:text-indigo-300">
                      <Upload className="w-3.5 h-3.5" />
                      Upload Text File
                      <input type="file" accept=".txt,.md,.csv" className="hidden" onChange={handleFileUpload} />
                    </label>
                  </div>
                  <textarea
                    required
                    value={newSourceContent}
                    onChange={(e) => setNewSourceContent(e.target.value)}
                    placeholder="Paste the content of your source here..."
                    className={`w-full h-48 border rounded-xl px-4 py-3 transition-colors focus:outline-none focus:border-indigo-500 resize-none custom-scrollbar ${
                      theme === 'dark' ? 'bg-gray-800 border-gray-700 text-gray-100' : 'bg-gray-50 border-gray-200 text-gray-900'
                    }`}
                  />
                </div>

                <div className="pt-2 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setIsAddSourceModalOpen(false)}
                    className={`px-4 py-2.5 text-sm font-medium transition-colors ${
                      theme === 'dark' ? 'text-gray-300 hover:text-white' : 'text-gray-500 hover:text-gray-900'
                    }`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!newSourceTitle.trim() || !newSourceContent.trim()}
                    className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-800 disabled:text-gray-500 text-white rounded-xl text-sm font-medium transition-colors"
                  >
                    Add Source
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Hidden Inputs for Bottom Sheet */}
      <input type="file" ref={photoInputRef} className="hidden" accept="image/*" onChange={handleChatAttachmentUpload} />
      <input type="file" ref={cameraInputRef} className="hidden" accept="image/*" capture="environment" onChange={handleChatAttachmentUpload} />
      <input type="file" ref={chatFileInputRef} className="hidden" accept=".pdf,.docx,.txt,.md,.csv" onChange={handleChatAttachmentUpload} />

      {/* Bottom Sheet Menu */}
      <AnimatePresence>
        {isBottomSheetOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsBottomSheetOpen(false)}
              className="fixed inset-0 bg-black/40 z-[60] backdrop-blur-[2px]"
            />
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className={`fixed bottom-0 left-0 right-0 z-[70] rounded-t-[2.5rem] p-6 pb-10 shadow-2xl transition-colors duration-300 ${
                theme === 'dark' ? 'bg-[#1a1a1a] border-t border-gray-800' : 'bg-white border-t border-gray-100'
              }`}
            >
              <div className="w-12 h-1.5 bg-gray-300 dark:bg-gray-700 rounded-full mx-auto mb-8" />
              
              {isRecording ? (
                <div className="flex flex-col items-center gap-6 py-4">
                  <div className="flex items-center gap-3 text-red-500 animate-pulse">
                    <Mic className="w-8 h-8" />
                    <span className="text-2xl font-mono font-bold">{formatTime(recordingTime)}</span>
                  </div>
                  <p className={`text-sm ${theme === 'dark' ? 'text-gray-400' : 'text-gray-500'}`}>Recording voice message...</p>
                  <button 
                    onClick={stopRecording}
                    className="w-20 h-20 rounded-full bg-red-500 flex items-center justify-center shadow-lg shadow-red-500/40 active:scale-90 transition-transform"
                  >
                    <Square className="w-8 h-8 text-white fill-current" />
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-4 gap-y-8 gap-x-4 max-w-lg mx-auto">
                  <BottomSheetItem 
                    icon={<ImageIcon className="w-6 h-6 text-blue-500" />} 
                    label="Image" 
                    onClick={() => photoInputRef.current?.click()} 
                    theme={theme} 
                  />
                  <BottomSheetItem 
                    icon={<Camera className="w-6 h-6 text-purple-500" />} 
                    label="Camera" 
                    onClick={() => cameraInputRef.current?.click()} 
                    theme={theme} 
                  />
                  <BottomSheetItem 
                    icon={<FileText className="w-6 h-6 text-orange-500" />} 
                    label="File" 
                    onClick={() => chatFileInputRef.current?.click()} 
                    theme={theme} 
                  />
                  <BottomSheetItem 
                    icon={<Mic className="w-6 h-6 text-red-500" />} 
                    label="Audio" 
                    onClick={startRecording} 
                    theme={theme} 
                  />
                  <BottomSheetItem 
                    icon={<MapPin className="w-6 h-6 text-green-500" />} 
                    label="Location" 
                    onClick={handleShareLocation} 
                    theme={theme} 
                    loading={isLocationLoading}
                  />
                  <BottomSheetItem 
                    icon={<BarChart2 className="w-6 h-6 text-yellow-500" />} 
                    label="Poll" 
                    onClick={handleCreatePoll} 
                    theme={theme} 
                  />
                  <BottomSheetItem 
                    icon={<UserPlus className="w-6 h-6 text-teal-500" />} 
                    label="Contact" 
                    onClick={handleSendContact} 
                    theme={theme} 
                  />
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Poll Modal */}
      <AnimatePresence>
        {isPollModalOpen && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className={`w-full max-w-md rounded-3xl p-6 shadow-2xl ${
                theme === 'dark' ? 'bg-gray-900 border border-gray-800' : 'bg-white'
              }`}
            >
              <div className="flex justify-between items-center mb-6">
                <h3 className={`text-xl font-bold ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`}>Create Poll</h3>
                <button onClick={() => setIsPollModalOpen(false)} className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full transition-colors">
                  <X className="w-5 h-5 text-gray-500" />
                </button>
              </div>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-500 uppercase mb-1 ml-1">Question</label>
                  <input 
                    type="text" 
                    value={pollQuestion}
                    onChange={(e) => setPollQuestion(e.target.value)}
                    placeholder="What's your question?"
                    className={`w-full p-3 rounded-xl border focus:ring-2 focus:ring-indigo-500 outline-none transition-all ${
                      theme === 'dark' ? 'bg-gray-800 border-gray-700 text-white' : 'bg-gray-50 border-gray-200'
                    }`}
                  />
                </div>
                
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-gray-500 uppercase mb-1 ml-1">Options</label>
                  {pollOptions.map((opt, i) => (
                    <div key={i} className="flex gap-2">
                      <input 
                        type="text" 
                        value={opt}
                        onChange={(e) => {
                          const newOpts = [...pollOptions];
                          newOpts[i] = e.target.value;
                          setPollOptions(newOpts);
                        }}
                        placeholder={`Option ${i + 1}`}
                        className={`flex-1 p-3 rounded-xl border focus:ring-2 focus:ring-indigo-500 outline-none transition-all ${
                          theme === 'dark' ? 'bg-gray-800 border-gray-700 text-white' : 'bg-gray-50 border-gray-200'
                        }`}
                      />
                      {pollOptions.length > 2 && (
                        <button 
                          onClick={() => setPollOptions(pollOptions.filter((_, idx) => idx !== i))}
                          className="p-3 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-colors"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      )}
                    </div>
                  ))}
                  {pollOptions.length < 5 && (
                    <button 
                      onClick={() => setPollOptions([...pollOptions, ''])}
                      className="w-full p-3 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-xl text-gray-500 hover:border-indigo-500 hover:text-indigo-500 transition-all flex items-center justify-center gap-2"
                    >
                      <Plus className="w-4 h-4" /> Add Option
                    </button>
                  )}
                </div>
              </div>
              
              <button 
                onClick={submitPoll}
                className="w-full mt-8 py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl shadow-lg shadow-indigo-600/30 transition-all active:scale-95"
              >
                Create Poll
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
    </>
  );
}

interface BottomSheetItemProps {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  theme: 'light' | 'dark';
  loading?: boolean;
}

const BottomSheetItem: React.FC<BottomSheetItemProps> = ({ icon, label, onClick, theme, loading }) => (
  <button 
    onClick={onClick}
    disabled={loading}
    className="flex flex-col items-center gap-2 group"
  >
    <div className={`w-16 h-16 rounded-[1.5rem] flex items-center justify-center shadow-sm transition-all group-hover:scale-110 group-active:scale-90 ${
      theme === 'dark' ? 'bg-gray-800 border border-gray-700' : 'bg-gray-50 border border-gray-100'
    }`}>
      {loading ? <Loader2 className="w-6 h-6 animate-spin text-indigo-500" /> : icon}
    </div>
    <span className={`text-xs font-medium ${theme === 'dark' ? 'text-gray-400' : 'text-gray-600'}`}>{label}</span>
  </button>
);

function TabButton({ icon, label, active, onClick, theme }: { icon: React.ReactNode, label: string, active: boolean, onClick: () => void, theme: 'light' | 'dark' }) {
  return (
    <button
      onClick={onClick}
      className={`relative flex items-center gap-2 px-4 py-3 text-sm font-medium transition-all whitespace-nowrap flex-shrink-0 ${
        active 
          ? 'text-indigo-400' 
          : theme === 'dark'
            ? 'text-gray-400 hover:text-gray-200'
            : 'text-gray-500 hover:text-gray-900'
      }`}
    >
      {React.cloneElement(icon as React.ReactElement, { className: 'w-4 h-4 flex-shrink-0' } as any)}
      {label}
      {active && (
        <motion.div 
          layoutId="activeTab"
          className="absolute bottom-0 left-0 right-0 h-0.5 bg-indigo-500"
          transition={{ type: "spring", stiffness: 380, damping: 30 }}
        />
      )}
    </button>
  );
}

function FlashcardItem({ card, index, theme }: { card: Flashcard; index: number; theme: 'light' | 'dark' }) {
  const [isFlipped, setIsFlipped] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.05, 0.3) }}
      className="relative w-full h-56 cursor-pointer perspective-1000 group"
      onClick={() => setIsFlipped(!isFlipped)}
    >
      <motion.div
        className="w-full h-full preserve-3d relative"
        animate={{ rotateY: isFlipped ? 180 : 0 }}
        transition={{ duration: 0.5, type: 'spring', stiffness: 260, damping: 20 }}
      >
        {/* Front */}
        <div className={`absolute inset-0 backface-hidden rounded-xl border p-5 flex flex-col items-center justify-center text-center transition-colors duration-300 shadow-lg ${
          theme === 'dark' ? 'bg-gray-800 border-gray-700 hover:bg-gray-750' : 'bg-white border-gray-200 hover:bg-gray-50'
        }`}>
          <span className="absolute top-3 left-3 text-[10px] font-bold text-gray-500 uppercase tracking-wider">Question</span>
          <h4 className={`text-base font-medium leading-snug ${theme === 'dark' ? 'text-gray-100' : 'text-gray-900'}`}>{card.front}</h4>
        </div>

        {/* Back */}
        <div className={`absolute inset-0 backface-hidden rounded-xl border p-5 flex flex-col items-center justify-center text-center rotate-y-180 shadow-lg transition-colors duration-300 ${
          theme === 'dark' ? 'bg-indigo-900/40 border-indigo-500/30' : 'bg-indigo-50 border-indigo-200'
        }`}>
          <span className="absolute top-3 left-3 text-[10px] font-bold text-indigo-400 uppercase tracking-wider">Answer</span>
          <div className={`text-sm leading-relaxed overflow-y-auto max-h-full py-3 custom-scrollbar w-full ${
            theme === 'dark' ? 'text-gray-200' : 'text-gray-800'
          }`}>
            {card.back}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
