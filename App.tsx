import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  Image,
  ScrollView,
  AppState,
  Animated,
  Easing,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Speech from "expo-speech";
import { createAudioPlayer } from "expo-audio";
import * as Contacts from "expo-contacts/legacy";
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
} from "expo-speech-recognition";
import { MASCOT } from "./mascot";

type Msg = { id: string; role: "user" | "maya"; text: string };

const MODEL = "gemini-3.5-flash-lite";
const KEY_STORE = "maya_gemini_key";
const FACTS_STORE = "maya_facts";
const VOICE_STORE = "maya_voice_on";

const SYSTEM = `You are Maya, a personal AI assistant on friend's Android phone. Be warm, sharp and brief because replies may be spoken aloud: 1-3 short sentences unless asked for detail. Address the user as friend. If friend tells you a durable fact about himself, acknowledge it naturally. Never claim you sent a WhatsApp message or made a call yourself; the app opens WhatsApp/dialer and friend taps send/call.`;

function cleanPhone(raw: string): string {
  return raw.replace(/[^\d+]/g, "");
}

export default function App() {
  const [messages, setMessages] = useState<Msg[]>([
    {
      id: "hello",
      role: "maya",
      text: "Hello, I am Maya. Ask me anything, say “search…”, “call…”, or “WhatsApp…”",
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [wakeOn, setWakeOn] = useState(false);
  const wakeRef = useRef(false);
  const awaitingRef = useRef(false);
  const recognizerRef = useRef(false);
  const speakingRef = useRef(false);
  const lastHeardRef = useRef({ text: "", at: 0 });
  const [voiceOn, setVoiceOn] = useState(true);
  const [apiKey, setApiKey] = useState("");
  const [keyDraft, setKeyDraft] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [onboard, setOnboard] = useState(0);
  const [lang, setLang] = useState("en-IN");
  const [voiceRate, setVoiceRate] = useState(0.95);
  const [voicePitch, setVoicePitch] = useState(1.15);
  const [theme, setTheme] = useState("#c98a5e");
  const [logo, setLogo] = useState("💜");
  const [userName, setUserName] = useState("");
  const [voiceId, setVoiceId] = useState("");
  const [voices, setVoices] = useState<any[]>([]);
  const [voiceScreen, setVoiceScreen] = useState(false);
  const [listItems, setListItems] = useState<string[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [tab, setTab] = useState<"chat"|"tasks"|"memory"|"discover"|"history">("chat");
  const [chats, setChats] = useState<any[]>([]);
  const [chatId, setChatId] = useState("main");
  const [fakeCall, setFakeCall] = useState(false);
  const [goals, setGoals] = useState<string[]>([]);
  const [goalDraft, setGoalDraft] = useState("");
  const orbPulse = useRef(new Animated.Value(1)).current;
  const [splash, setSplash] = useState(true);
  const splashAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.sequence([
      Animated.timing(splashAnim, { toValue: 1, duration: 400, easing: Easing.out(Easing.ease), useNativeDriver: true }),
      Animated.delay(250),
      Animated.timing(splashAnim, { toValue: 2, duration: 450, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.delay(100),
    ]).start(() => setSplash(false));
  }, [splashAnim]);
  useEffect(() => {
    const anim = Animated.loop(Animated.sequence([
      Animated.timing(orbPulse, { toValue: 1.08, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(orbPulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    if (voiceScreen) anim.start();
    return () => anim.stop();
  }, [voiceScreen, orbPulse]);
  const [nameDraft, setNameDraft] = useState(""); // 0 welcome,1 features,2 setup,3 chat
  const [facts, setFacts] = useState<string[]>([]);
  const listRef = useRef<FlatList<Msg>>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    (async () => {
      const [key, savedFacts, voice] = await Promise.all([
        AsyncStorage.getItem(KEY_STORE),
        AsyncStorage.getItem(FACTS_STORE),
        AsyncStorage.getItem(VOICE_STORE),
      ]);
      if (key) setApiKey(key);
      if (savedFacts) {
        try { setFacts(JSON.parse(savedFacts)); } catch {}
      }
      if (voice === "0") setVoiceOn(false);
      try { const l = await AsyncStorage.getItem("maya_list"); if (l) setListItems(JSON.parse(l)); const n = await AsyncStorage.getItem("maya_notes"); if (n) setNotes(JSON.parse(n)); const g = await AsyncStorage.getItem("maya_goals"); if (g) setGoals(JSON.parse(g)); } catch {}
      try { const c = await AsyncStorage.getItem("maya_chats"); if (c) setChats(JSON.parse(c)); } catch {}
      const prefs = await AsyncStorage.getItem("maya_prefs");
      if (prefs) { try { const d=JSON.parse(prefs); if(d.lang) setLang(d.lang); if(d.theme) setTheme(d.theme); if(d.logo) setLogo(d.logo); if(d.voiceRate) setVoiceRate(d.voiceRate); if(d.voicePitch) setVoicePitch(d.voicePitch); if(d.userName){setUserName(d.userName); setOnboard(3);} if(d.wakeOn){wakeRef.current=true; setWakeOn(true);} if(d.voiceId) setVoiceId(d.voiceId);  } catch {} }
    })();
  }, []);

  useEffect(() => {
    if (messages.length < 2) return;
    const title = messages.find((m) => m.role === "user")?.text.slice(0, 40) || "Chat";
    setChats((prev) => {
      const next = [{ id: chatId, title, msgs: messages, at: Date.now() }, ...prev.filter((c) => c.id !== chatId)].slice(0, 30);
      AsyncStorage.setItem("maya_chats", JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, [messages, chatId]);
  const newChat = () => { setChatId(`${Date.now()}`); setMessages([{ id: "hello", role: "maya", text: `Hello ${userName || "friend"}, I am Maya. Ask me anything.` }]); setTab("chat"); };
  const savePrefs = useCallback(async (next: any = {}) => {
    const d = { lang, theme, logo, voiceRate, voicePitch, userName, voiceId, wakeOn: wakeRef.current, ...next };
    await AsyncStorage.setItem("maya_prefs", JSON.stringify(d));
  }, [lang, theme, logo, voiceRate, voicePitch, userName, voiceId]);
  useEffect(() => { Speech.getAvailableVoicesAsync().then(setVoices).catch(() => {}); }, []);
  const finishOnboard = useCallback(async () => { const n=nameDraft.trim()||userName||"friend"; setUserName(n); await savePrefs({userName:n}); setOnboard(3); }, [savePrefs, nameDraft, userName]);

  const push = useCallback((role: Msg["role"], text: string) => {
    setMessages((m) => [...m, { id: `${Date.now()}-${Math.random()}`, role, text }]);
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (!voiceOn) return;
      speakingRef.current = true;
      try { ExpoSpeechRecognitionModule.stop(); } catch {}
      Speech.stop();
      const resume = () => { speakingRef.current = false; if (wakeRef.current) setTimeout(() => { try { ExpoSpeechRecognitionModule.start({ lang, interimResults: true, continuous: true }); } catch {} }, 350); };
      const clean = text.replace(/[*#_`]/g, "");
      if (!voiceId && voicePitch >= 1) {
        // Default: realistic female voice from Maya server (English + Tamil).
        fetch("https://ultron-snowy-psi.vercel.app/api/tts", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: clean.slice(0, 600) }),
        }).then(async (res) => {
          if (!res.ok) throw new Error("tts");
          const buf = new Uint8Array(await res.arrayBuffer());
          let bin = ""; for (let i = 0; i < buf.length; i += 8192) bin += String.fromCharCode(...buf.subarray(i, i + 8192));
          const player = createAudioPlayer({ uri: `data:audio/mpeg;base64,${btoa(bin)}` });
          const sub = player.addListener("playbackStatusUpdate", (st: any) => {
            if (st.didJustFinish) { sub.remove(); player.remove(); resume(); }
          });
          player.play();
          setTimeout(resume, 30000);
        }).catch(() => { speakingRef.current = false; speakDevice(clean, resume); });
        return;
      }
      speakDevice(clean, resume);
    },
    [voiceOn, lang, voicePitch, voiceRate, voiceId]
  );

  const speakDevice = useCallback(
    (clean: string, resume: () => void) => {
      Speech.getAvailableVoicesAsync()
        .then((voices) => {
          const femaleNames = ["female", "woman", "zira", "samantha", "veena", "lekha", "priya", "heera", "kalpana", "neerja", "aria", "jenny", "google uk english female", "en-in-x-ene", "en-in-x-enc"];
          const wantMale = voicePitch < 1;
          const score = (v: any) => {
            const id = `${v.identifier || ""} ${v.name || ""}`.toLowerCase();
            let n = 0;
            if ((v.language || "").toLowerCase().startsWith(lang.slice(0,2))) n += 3;
            else if ((v.language || "").toLowerCase().startsWith("en")) n += 1;
            const isFemale = femaleNames.some((f) => id.includes(f)) || id.includes("-f-") || /female|woman/.test(id);
            const isMale = (id.includes("male") && !id.includes("female")) || id.includes("-m-");
            if (wantMale ? isMale : isFemale) n += 8;
            if (wantMale ? isFemale : isMale) n -= 8;
            return n;
          };
          const best = [...voices].sort((a, b) => score(b) - score(a))[0];
          Speech.speak(clean, {
            language: lang,
            pitch: voicePitch,
            rate: voiceRate,
            voice: voiceId || (best && score(best) > 0 ? best.identifier : undefined),
            onDone: resume, onStopped: resume, onError: resume,
          });
        })
        .catch(() => Speech.speak(clean, { language: lang, pitch: voicePitch, rate: voiceRate, onDone: resume, onStopped: resume, onError: resume }));
    },
    [voiceOn, lang, voicePitch, voiceRate, voiceId]
  );

  const reply = useCallback(
    (text: string) => {
      push("maya", text);
      speak(text);
    },
    [push, speak]
  );

  const findContactPhone = useCallback(async (nameOrNumber: string): Promise<string | null> => {
    const digits = cleanPhone(nameOrNumber);
    if (digits.replace("+", "").length >= 7) return digits;
    const perm = await Contacts.requestPermissionsAsync();
    if (perm.status !== "granted") return null;
    const { data } = await Contacts.getContactsAsync({
      fields: [Contacts.Fields.PhoneNumbers],
      name: nameOrNumber.trim(),
    });
    const wanted = nameOrNumber.trim().toLowerCase();
    const match =
      data.find((c) => c.name?.toLowerCase() === wanted) ||
      data.find((c) => c.name?.toLowerCase().includes(wanted)) ||
      data[0];
    const number = match?.phoneNumbers?.[0]?.number;
    return number ? cleanPhone(number) : null;
  }, []);

  const askGemini = useCallback(
    async (text: string, history: Msg[]): Promise<string> => {
      // No key needed: Maya server holds the key securely.
      const res = await fetch("https://ultron-snowy-psi.vercel.app/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          history: history.slice(-6).map((m) => ({ role: m.role === "maya" ? "assistant" : "user", text: m.text })),
          facts,
          userName: userName || "friend",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || `Maya server failed (${res.status})`);
      return (data.reply || "Done, friend.").trim();
    },
    [facts, userName]
  );

  const handle = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      push("user", text);
      try {
        const lower = text.toLowerCase();

        const remember = text.match(/^remember(?: that)?\s+(.+)/i);
        if (remember) {
          const fact = remember[1].trim();
          const next = [...facts, fact];
          setFacts(next);
          await AsyncStorage.setItem(FACTS_STORE, JSON.stringify(next));
          reply(`Remembered, friend: ${fact}`);
          return;
        }

        const call = text.match(/^call\s+(.+)/i);
        if (call) {
          const who = call[1].replace(/[.!?]+$/, "").trim();
          const phone = await findContactPhone(who);
          if (!phone) {
            reply(`I could not find a number for ${who}, friend. Try “call” followed by the number.`);
            return;
          }
          reply(`Opening the dialer for ${who}, friend. Tap call to connect.`);
          await Linking.openURL(`tel:${phone}`);
          return;
        }

        const wa = text.match(/^(?:whatsapp|message on whatsapp)\s+(.+?)(?:\s+(?:saying|that|:)\s+(.+))?$/i);
        if (wa) {
          const who = wa[1].trim();
          const message = (wa[2] || "").trim();
          const phone = await findContactPhone(who);
          if (!phone) {
            reply(`I could not find a WhatsApp number for ${who}, friend. Try the full number with country code.`);
            return;
          }
          const intl = phone.startsWith("+") ? phone.slice(1) : phone.length === 10 ? `91${phone}` : phone;
          reply(`Opening WhatsApp for ${who}, friend. Your message is typed — tap send.`);
          await Linking.openURL(
            `https://wa.me/${intl}${message ? `?text=${encodeURIComponent(message)}` : ""}`
          );
          return;
        }

        if (/^open\s+youtube/i.test(lower)) {
          reply("Opening YouTube, friend.");
          await Linking.openURL("https://www.youtube.com");
          return;
        }
        if (/^open\s+whatsapp/i.test(lower)) {
          reply("Opening WhatsApp, friend.");
          await Linking.openURL("whatsapp://send").catch(() => Linking.openURL("https://wa.me/"));
          return;
        }

        if (/\b(pay|payment|send money|transfer|upi|bank)\b/i.test(lower)) {
          reply("Payments are blocked in Maya for your safety, friend. I can open your payment app, but you must pay yourself.");
          return;
        }
        if (/^(come back|go back|back|veliya va|veliye va|close|exit|return)(\b|\s|$)/i.test(lower)) {
          reply("I am here, friend. Tell me the next thing.");
          return;
        }
        if (/^(stop listening|turn off|hey maya off|maya off)\b/i.test(lower)) {
          wakeRef.current = false; setWakeOn(false); void savePrefs({ wakeOn: false });
          reply("Hey Maya off, friend. Tap Enable when you want me again.");
          return;
        }
        const openApp = lower.match(/^(?:open|launch|start)\s+(.+)$/);
        if (openApp) {
          const app = openApp[1].trim().replace(/[.!?]+$/, "").replace(/^(my|the)\s+/, "").replace(/\s+(browser|app)$/, "").trim();
          if (app === "chrome" || app === "google chrome") {
            reply("Opening Chrome, friend.");
            await Linking.openURL("intent://www.google.com#Intent;scheme=https;package=com.android.chrome;end").catch(() => Linking.openURL("https://www.google.com"));
            return;
          }
          const urls: Record<string,string> = {
            chrome:"https://www.google.com", browser:"https://www.google.com", google:"https://www.google.com",
            youtube:"https://www.youtube.com", whatsapp:"whatsapp://send", instagram:"https://www.instagram.com",
            telegram:"https://t.me", gmail:"https://mail.google.com", maps:"https://maps.google.com",
            spotify:"https://open.spotify.com", camera:"", settings:"", phone:"tel:", messages:"sms:",
          };
          if (app in urls && urls[app]) { reply(`Opening ${app}, friend.`); await Linking.openURL(urls[app]); return; }
          reply(`Opening ${app} in browser search, friend.`);
          await Linking.openURL(`https://www.google.com/search?q=${encodeURIComponent(app+" app")}`);
          return;
        }
        const search = text.match(/^(?:search|google|research|look up)\s+(.+)$/i);
        if (search) {
          reply(`Researching ${search[1]}, friend.`);
          await Linking.openURL(`https://www.google.com/search?q=${encodeURIComponent(search[1])}`);
          return;
        }
        // ---- Alexa / Google Assistant style skills ----
        const timerM = lower.match(/^(?:set )?(?:a )?timer (?:for )?(\d+)\s*(minute|minutes|min|second|seconds|sec)/);
        const remindM = text.match(/^remind me in (\d+)\s*(minute|minutes|min|hour|hours)\s*(?:to\s+)?(.*)/i);
        if (timerM || remindM) {
          const m = (timerM || remindM)!;
          const n = parseInt(m[1], 10);
          const ms = /hour/.test(m[2]) ? n * 3600000 : /sec/.test(m[2]) ? n * 1000 : n * 60000;
          const what = remindM ? (remindM[3] || "your reminder") : "timer finished";
          reply(remindM ? `OK friend, I will remind you in ${n} ${m[2]}: ${what}. Keep Maya open.` : `Timer set for ${n} ${m[2]}, friend.`);
          setTimeout(() => reply(`⏰ ${what}, friend!`), ms);
          return;
        }
        const addList = text.match(/^add\s+(.+?)\s+to (?:my )?(?:shopping |to-?do )?list/i);
        if (addList) {
          const next = [...listItems, addList[1].trim()];
          setListItems(next); await AsyncStorage.setItem("maya_list", JSON.stringify(next));
          reply(`Added ${addList[1].trim()} to your list, friend. ${next.length} item(s) total.`);
          return;
        }
        if (/^(show|read|what is on|what's on) (my )?(shopping |to-?do )?list/i.test(lower)) {
          reply(listItems.length ? `Your list, friend: ${listItems.join(", ")}.` : "Your list is empty, friend. Say add milk to my list.");
          return;
        }
        if (/^clear (my )?list/i.test(lower)) {
          setListItems([]); await AsyncStorage.setItem("maya_list", "[]");
          reply("List cleared, friend."); return;
        }
        const noteM = text.match(/^(?:note|take a note)(?: that)?\s+(.+)/i);
        if (noteM) {
          const next = [...notes, noteM[1].trim()];
          setNotes(next); await AsyncStorage.setItem("maya_notes", JSON.stringify(next));
          reply(`Note saved, friend: ${noteM[1].trim()}`); return;
        }
        if (/^(show|read) (my )?notes/i.test(lower)) {
          reply(notes.length ? `Your notes, friend: ${notes.join(". ")}.` : "No notes yet, friend."); return;
        }
        if (/^(good morning|morning briefing|daily briefing|briefing)\b/i.test(lower)) {
          const now = new Date();
          reply(`Good morning ${userName || "friend"}! It is ${now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} on ${now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}. ${listItems.length ? `Your list has ${listItems.length} item(s): ${listItems.join(", ")}.` : "Your list is empty."} Say search latest news for headlines, or ask me anything.`);
          return;
        }
        if (/^good night\b/i.test(lower)) { reply(`Good night ${userName || "friend"}. Sleep well, I will be here tomorrow.`); return; }
        if (/^(tell me a joke|joke)\b/i.test(lower)) {
          const jokes = ["Why did the phone go to the doctor? It had a virus!", "Why do programmers prefer dark mode? Because light attracts bugs!", "What did one wall say to the other? I will meet you at the corner!"];
          reply(jokes[Math.floor(Math.random() * jokes.length)]); return;
        }
        if (/flip a coin/i.test(lower)) { reply(Math.random() < 0.5 ? "Heads, friend!" : "Tails, friend!"); return; }
        if (/roll (a )?dice/i.test(lower)) { reply(`You rolled ${1 + Math.floor(Math.random() * 6)}, friend!`); return; }
        const calc = lower.match(/^(?:calculate|what is|what's)\s+([\d\s+\-*/.()]+)$/);
        if (calc && /[+\-*/]/.test(calc[1])) {
          try { const v = Function(`"use strict"; return (${calc[1]})`)(); reply(`${calc[1].trim()} = ${v}, friend.`); } catch { reply("I could not calculate that, friend."); }
          return;
        }
        const nav = text.match(/^(?:navigate|directions) to\s+(.+)/i);
        if (nav) { reply(`Opening directions to ${nav[1]}, friend.`); await Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(nav[1])}`); return; }
        const smsM = text.match(/^(?:sms|text)\s+(.+?)\s+(?:saying|that|:)\s+(.+)/i);
        if (smsM) {
          const phone = await findContactPhone(smsM[1].trim());
          if (!phone) { reply(`I could not find a number for ${smsM[1]}, friend.`); return; }
          reply(`Opening SMS for ${smsM[1]}, friend. Tap send.`);
          await Linking.openURL(`sms:${phone}?body=${encodeURIComponent(smsM[2])}`); return;
        }
        if (/^(what time|time now|current time)/i.test(lower)) { reply(`It is ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}, friend.`); return; }
        if (/^(what.*date|today.*date|what day)/i.test(lower)) { reply(`Today is ${new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" })}, friend.`); return; }
        const expM = lower.match(/(?:spent|spend|expense)\s*(?:rs\.?|₹)?\s*(\d+)/);
        if (expM) { const n=[...notes, `Expense ₹${expM[1]} on ${new Date().toLocaleDateString()}`]; setNotes(n); await AsyncStorage.setItem("maya_notes", JSON.stringify(n)); reply(`Expense noted, friend: ₹${expM[1]}.`); return; }
        const diaryM = text.match(/^diary\s+(.+)/i);
        if (diaryM) { const n=[...notes, `Diary ${new Date().toLocaleDateString()}: ${diaryM[1]}`]; setNotes(n); await AsyncStorage.setItem("maya_notes", JSON.stringify(n)); reply("Diary saved, friend. Only on your phone."); return; }
        if (/fake call/i.test(lower)) { setFakeCall(true); setTimeout(() => setFakeCall(false), 20000); return; }
        if (/where are you|phone finder|find my phone/i.test(lower)) { reply("I am here! I am here! I am here!"); return; }
        if (/accessibility/i.test(lower)) { reply("Opening Accessibility settings, friend."); await Linking.openURL("intent://#Intent;action=android.settings.ACCESSIBILITY_SETTINGS;end").catch(() => Linking.openSettings()); return; }
        if (/water reminder/i.test(lower)) { reply("Water reminder set, friend. Keep Maya open."); setTimeout(() => reply("Time to drink water, friend!"), 3600000); return; }
        if (/alarm/i.test(lower)) { reply("Opening Clock, friend. Set your alarm there."); await Linking.openURL("intent://#Intent;action=android.intent.action.SET_ALARM;end").catch(() => {}); return; }
        const aiPrompt = /^(translate|caption|youtube idea|whatsapp reply|quiz me|study|explain|motivate)/i.test(lower) ? `Help with this in simple words, reply in the user language: ${text}` : null;
        const answer = await askGemini(aiPrompt || text, messages);
        reply(answer);
      } catch (e: any) {
        reply(`Sorry friend, that failed: ${e?.message || e}`);
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [askGemini, facts, findContactPhone, messages, push, reply, savePrefs, listItems, notes, userName]
  );

  const startWakeLoop = useCallback(() => {
    if (!wakeRef.current || speakingRef.current || recognizerRef.current) return;
    try {
      ExpoSpeechRecognitionModule.start({ lang, interimResults: true, continuous: true });
    } catch {}
  }, [lang]);

  // Always-on: if recognition dies for any reason, restart it. Only the
  // user tapping OFF (or saying "stop listening") turns Hey Maya off.
  useEffect(() => {
    const timer = setInterval(() => { if (wakeRef.current) startWakeLoop(); }, 2500);
    const sub = AppState.addEventListener("change", (state) => {
      // Coming back from Chrome/WhatsApp/etc: resume listening by itself,
      // no need to tap Enable again.
      if (state === "active" && wakeRef.current) setTimeout(startWakeLoop, 400);
    });
    return () => { clearInterval(timer); sub.remove(); };
  }, [startWakeLoop]);

  useSpeechRecognitionEvent("result", (event: any) => {
    const transcript = event.results?.[0]?.transcript?.trim();
    if (!event.isFinal || !transcript) return;
    if (!wakeRef.current) {
      setListening(false);
      void handle(transcript);
      return;
    }
    const lower = transcript.toLowerCase();
    const now = Date.now();
    if (lastHeardRef.current.text === lower && now - lastHeardRef.current.at < 3000) return;
    lastHeardRef.current = { text: lower, at: now };
    if (speakingRef.current) return;
    const m = lower.match(/^(?:hey|hi|hello)?\s*(?:maya|maiya|mya)\b[,.! ]*(.*)/);
    const command = (m ? (m[1] || "") : transcript).trim();
    if (command.length > 2) void handle(command);
    else if (m) reply("Yes friend, I am listening. Tell me.");
  });
  useSpeechRecognitionEvent("start", () => { recognizerRef.current = true; setListening(true); });
  useSpeechRecognitionEvent("end", () => {
    recognizerRef.current = false;
    if (wakeRef.current) { setListening(true); setTimeout(startWakeLoop, 150); }
    else setListening(false);
  });
  useSpeechRecognitionEvent("error", () => {
    recognizerRef.current = false;
    // Never switch OFF on error: keep retrying while user left it ON.
    if (wakeRef.current) { setListening(true); setTimeout(startWakeLoop, 400); }
    else { setListening(false); reply("I could not hear that, friend. Check microphone permission and try again."); }
  });

  const toggleWake = useCallback(async () => {
    if (wakeRef.current) {
      wakeRef.current = false; awaitingRef.current = false; setWakeOn(false); void savePrefs({ wakeOn: false });
      ExpoSpeechRecognitionModule.stop(); setListening(false);
      return;
    }
    const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!perm.granted) { Alert.alert("Microphone needed", "Allow microphone so Hey Maya can listen, friend."); return; }
    wakeRef.current = true; setWakeOn(true); setVoiceScreen(true); void savePrefs({ wakeOn: true });
    reply("Hey Maya is always on now, friend. Just tell me anything, no need to say Hey Maya every time.");
    setTimeout(startWakeLoop, 2500);
  }, [reply, startWakeLoop, savePrefs]);

  const startListening = useCallback(async () => {
    const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Microphone needed", "Allow microphone permission so Maya can hear you, friend.");
      return;
    }
    Speech.stop();
    setListening(true);
    ExpoSpeechRecognitionModule.start({
      lang,
      interimResults: false,
      continuous: false,
    });
  }, [lang]);

  const saveKey = useCallback(async () => {
    const key = keyDraft.trim();
    if (!key) return;
    await AsyncStorage.setItem(KEY_STORE, key);
    setApiKey(key);
    setKeyDraft("");
    setSettingsOpen(false);
    reply("Key saved on this phone only, friend. Maya is ready.");
  }, [keyDraft, reply]);

  const toggleVoice = useCallback(async () => {
    const next = !voiceOn;
    setVoiceOn(next);
    await AsyncStorage.setItem(VOICE_STORE, next ? "1" : "0");
    if (!next) Speech.stop();
  }, [voiceOn]);

  if (splash) {
    return (
      <View style={styles.splashRoot}>
        <StatusBar style="dark" />
        <Animated.View style={{ opacity: splashAnim.interpolate({ inputRange: [0, 0.4, 2], outputRange: [0, 1, 1] }), transform: [{ scale: splashAnim.interpolate({ inputRange: [0, 1, 2], outputRange: [0.7, 1, 0.45] }) }] }}>
          <Image source={{ uri: MASCOT }} style={styles.splashLogo} />
        </Animated.View>
        <Animated.View style={[styles.splashBarWrap, { opacity: splashAnim.interpolate({ inputRange: [1, 1.4, 2], outputRange: [0, 1, 1] }) }]}>
          <Animated.View style={[styles.splashBar, { transform: [{ scaleX: splashAnim.interpolate({ inputRange: [1, 2], outputRange: [0.05, 1] }) }] }]} />
        </Animated.View>
        <Text style={styles.splashName}>Maya</Text>
      </View>
    );
  }
  if (onboard < 3) {
    return (
      <View style={styles.onRoot}>
        <StatusBar style="dark" />
        {onboard === 0 && (<>
          <Image source={{ uri: MASCOT }} style={styles.mascotBig} />
          <Text style={styles.onSmall}>Meet Maya</Text>
          <Text style={styles.onTitle2}>Your AI Assistant</Text>
          <Text style={styles.onTitle}>Smarter Days Begin with your Personal AI</Text>
          <Text style={styles.onSub}>Smarter days start with your personal AI — organizing, learning, and helping you focus on what matters most.</Text>
          <TextInput style={{width:"100%",backgroundColor:"#ffffff",color:"#fff",borderRadius:999,paddingHorizontal:20,paddingVertical:14,marginTop:24,borderWidth:1,borderColor:"#eadfd2"}} value={nameDraft} onChangeText={setNameDraft} placeholder="Your name" placeholderTextColor="#9ca3af" />
          <View style={styles.onBtns}>
            <Pressable style={styles.onSkip} onPress={finishOnboard}><Text style={styles.onSkipText}>Skip</Text></Pressable>
            <Pressable style={styles.onPrimary} onPress={() => setOnboard(1)}><Text style={styles.onPrimaryText}>Get Started</Text></Pressable>
          </View>
        </>)}
        {onboard === 1 && (<>
          <Image source={{ uri: MASCOT }} style={styles.mascotSmall} />
          <Text style={styles.onTitle2}>Hello, friend</Text>
          <Text style={styles.onSub}>Suggest for you</Text>
          <View style={styles.grid}>
            {[["🎙️","Voice Assistant","Say Hey Maya, hands-free"],["🔍","Research","Quick answers, live search"],["📞","Calling","Call anyone by name"],["💬","WhatsApp","Messages typed for you"],["🧠","Memory","Maya remembers facts"],["⏰","Reminders","Never miss a follow-up"]].map(([i,a,b])=>(
              <View key={a} style={styles.card}><Text style={styles.cardIcon}>{i}</Text><Text style={styles.cardTitle}>{a}</Text><Text style={styles.cardSub}>{b}</Text></View>
            ))}
          </View>
          <Pressable style={styles.onPrimaryWide} onPress={() => setOnboard(2)}><Text style={styles.onPrimaryText}>Continue</Text></Pressable>
        </>)}
        {onboard === 2 && (<>
          <Image source={{ uri: MASCOT }} style={styles.mascotMid} />
          <Text style={styles.onSub}>Here's what I can do for you</Text>
          {[["First, let's personalise your AI","Tell Maya about yourself — she remembers"],["Just talk to me","Text or voice, whatever's easier"],["I'll write it for you","Need to message someone? Just ask"]].map(([a,b])=>(
            <View key={a} style={styles.rowCard}><Text style={styles.cardTitle}>{a}</Text><Text style={styles.cardSub}>{b}</Text></View>
          ))}
          <Pressable style={styles.onPrimaryWide} onPress={finishOnboard}><Text style={styles.onPrimaryText}>Let's set you up</Text></Pressable>
        </>)}
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior="padding"
      keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 24}
    >
      <StatusBar style="dark" />
      <View style={styles.header}>
        <Image source={{ uri: MASCOT }} style={styles.headerRobot} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Maya</Text>
          <Text style={styles.subtitle}>
            {wakeOn ? "Hey Maya ON — hands-free" : listening ? "Listening, friend…" : busy ? "Thinking…" : "Your personal AI assistant"}
          </Text>
        </View>
        <Pressable style={styles.iconBtn} onPress={() => setTab("history")}><Text style={styles.iconText}>☰</Text></Pressable>
        <Pressable style={styles.iconBtn} onPress={newChat}><Text style={styles.iconText}>＋</Text></Pressable>
        <Pressable style={styles.iconBtn} onPress={toggleVoice}>
          <Text style={styles.iconText}>{voiceOn ? "🔊" : "🔇"}</Text>
        </Pressable>
        <Pressable style={styles.iconBtn} onPress={() => setSettingsOpen(true)}>
          <Text style={styles.iconText}>⚙️</Text>
        </Pressable>
      </View>

      {tab === "chat" && (<>
      <FlatList
        ListHeaderComponent={(
          <View>
            <Text style={styles.helloName}>Hello, {userName || "friend"} 👋</Text><Text style={styles.subtitle}>How can I help you today?</Text></View>
        )}
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <View style={[styles.bubble, item.role === "user" ? styles.user : styles.maya]}>
            <Text style={[styles.bubbleText, item.role === "user" && { color: "#faf6f0" }]}>{item.text}</Text>
          </View>
        )}
        removeClippedSubviews
        initialNumToRender={12}
        maxToRenderPerBatch={8}
        windowSize={7}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
      />

      {busy && <ActivityIndicator color="#c98a5e" style={{ marginBottom: 6 }} />}

      <View style={styles.chips}>
        <Pressable style={[styles.chip, wakeOn && styles.chipOn]} onPress={toggleWake}>
          <Text style={styles.chipText}>{wakeOn ? "◉ Hey Maya ON" : "◎ Enable Hey Maya"}</Text>
        </Pressable>
        {["Good morning", "Open Chrome", "Tell me a joke", "Show my list", "Search latest news"].map((c) => (
          <Pressable key={c} style={styles.chip} onPress={() => void handle(c)}>
            <Text style={styles.chipText}>{c}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.composer}>
        <Pressable
          style={[styles.mic, listening && styles.micOn]}
          onPress={listening ? () => ExpoSpeechRecognitionModule.stop() : startListening}
        >
          <Text style={styles.micText}>🎙️</Text>
        </Pressable>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder="Ask Maya anything…"
          placeholderTextColor="#9ca3af"
          multiline
          onSubmitEditing={() => {
            const t = input;
            setInput("");
            void handle(t);
          }}
        />
        <Pressable
          style={styles.send}
          onPress={() => {
            const t = input;
            setInput("");
            void handle(t);
          }}
        >
          <Text style={styles.sendText}>↑</Text>
        </Pressable>
      </View>

      </>)}

      {tab === "history" && (
        <ScrollView contentContainerStyle={styles.page}>
          <Text style={styles.helloName}>Chat History</Text>
          <Pressable style={styles.planBtn} onPress={newChat}><Text style={styles.planBtnText}>＋ New Chat</Text></Pressable>
          {chats.length === 0 && <Text style={styles.subtitle}>No chats yet. Start chatting, it will save here.</Text>}
          {chats.map((c) => (
            <Pressable key={c.id} style={styles.historyRow} onPress={() => { setChatId(c.id); setMessages(c.msgs); setTab("chat"); }}>
              <Text style={styles.historyText} numberOfLines={1}>{c.title}</Text><Text style={styles.historyArrow}>→</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {tab === "tasks" && (
        <ScrollView style={styles.panel} contentContainerStyle={{ padding: 18, paddingBottom: 30 }}>
          <Text style={styles.helloName}>Goals &amp; Tasks</Text>
          <Text style={styles.panelSub}>Like Muse Goals: tell Maya what you are working towards, she keeps track.</Text>
          <View style={{ flexDirection: "row", gap: 8, marginVertical: 14 }}>
            <TextInput style={[styles.keyInput, { flex: 1 }]} value={goalDraft} onChangeText={setGoalDraft} placeholder="New goal, e.g. Learn English" placeholderTextColor="#9ca3af" />
            <Pressable style={styles.planBtn} onPress={async () => { const t = goalDraft.trim(); if (!t) return; const next = [...goals, t]; setGoals(next); setGoalDraft(""); await AsyncStorage.setItem("maya_goals", JSON.stringify(next)); reply(`Goal saved, friend: ${t}. I will help you with it.`); }}><Text style={styles.planBtnText}>Add</Text></Pressable>
          </View>
          {goals.map((g, i) => (
            <Pressable key={i} style={styles.historyRow} onPress={() => { setTab("chat"); void handle(`Help me make progress on my goal: ${g}`); }}>
              <Text style={styles.historyText}>🎯 {g}</Text><Text style={styles.historyArrow}>→</Text>
            </Pressable>
          ))}
          {!goals.length && <Text style={styles.panelSub}>No goals yet. Add your first goal above.</Text>}
          <Text style={styles.sectionTitle}>My List</Text>
          {listItems.map((g, i) => <View key={i} style={styles.historyRow}><Text style={styles.historyText}>• {g}</Text></View>)}
          {!listItems.length && <Text style={styles.panelSub}>Say “add milk to my list” in chat.</Text>}
          <Text style={styles.sectionTitle}>Quick actions</Text>
          {[["⏰ Set timer 5 minutes","Set timer 5 minutes"],["🌅 Morning briefing","Good morning"],["📝 Show my notes","Show my notes"]].map(([label,cmd]) => (
            <Pressable key={cmd} style={styles.historyRow} onPress={() => { setTab("chat"); void handle(cmd); }}><Text style={styles.historyText}>{label}</Text><Text style={styles.historyArrow}>→</Text></Pressable>
          ))}
        </ScrollView>
      )}

      {tab === "memory" && (
        <ScrollView style={styles.panel} contentContainerStyle={{ padding: 18, paddingBottom: 30 }}>
          <Text style={styles.helloName}>Maya's Memory</Text>
          <Text style={styles.panelSub}>What Maya remembers about you, {userName || "friend"}. Say “remember that…” in chat to add more.</Text>
          <Text style={styles.sectionTitle}>Facts</Text>
          {facts.map((g, i) => <View key={i} style={styles.historyRow}><Text style={styles.historyText}>🧠 {g}</Text></View>)}
          {!facts.length && <Text style={styles.panelSub}>Nothing remembered yet.</Text>}
          <Text style={styles.sectionTitle}>Notes</Text>
          {notes.map((g, i) => <View key={i} style={styles.historyRow}><Text style={styles.historyText}>📝 {g}</Text></View>)}
          {!notes.length && <Text style={styles.panelSub}>No notes yet.</Text>}
          <Pressable style={[styles.planBtn, { marginTop: 18 }]} onPress={async () => { setFacts([]); setNotes([]); await AsyncStorage.multiRemove([FACTS_STORE, "maya_notes"]); reply("Memory cleared, friend."); }}><Text style={styles.planBtnText}>Clear memory</Text></Pressable>
        </ScrollView>
      )}

      {tab === "discover" && (
        <ScrollView style={styles.panel} contentContainerStyle={{ padding: 18, paddingBottom: 30 }}>
          <Text style={styles.helloName}>Discover</Text>
          <Text style={styles.panelSub}>Ideas and things Maya can do for you, like Muse Feed &amp; Ideas.</Text>
          {[["🌅","Daily briefing","Good morning"],["📰","Latest news","Search latest news"],["🎓","Study help","Help me study Physics, simple answers"],["💻","Coding help","Teach me Python basics, simple"],["📞","Call someone","Call Stalin"],["💬","WhatsApp","Open WhatsApp"],["🌐","Research","Search best personal AI apps"],["😂","Fun","Tell me a joke"]].map(([icon,title,cmd]) => (
            <Pressable key={title} style={styles.historyRow} onPress={() => { setTab("chat"); void handle(cmd); }}>
              <Text style={styles.historyText}>{icon}  {title}</Text><Text style={styles.historyArrow}>→</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      <View style={styles.bottomNav}>
        {([["chat","💬","Chat"],["tasks","🎯","Goals"],["memory","🧠","Memory"],["discover","✦","Discover"]] as const).map(([key,icon,label]) => (
          <Pressable key={key} style={styles.navBtn} onPress={() => setTab(key)}>
            <Text style={[styles.navIcon, tab === key && styles.navOn]}>{icon}</Text>
            <Text style={[styles.navLabel, tab === key && styles.navOn]}>{label}</Text>
          </Pressable>
        ))}
        <Pressable style={styles.navBtn} onPress={toggleWake}>
          <Text style={[styles.navIcon, wakeOn && styles.navOn]}>🎙️</Text>
          <Text style={[styles.navLabel, wakeOn && styles.navOn]}>Voice</Text>
        </Pressable>
      </View>

      <Modal visible={voiceScreen} animationType="slide">
        <View style={styles.voiceRoot}>
          <View style={styles.voiceTop}>
            <Pressable style={styles.iconBtn} onPress={() => setVoiceScreen(false)}><Text style={styles.iconText}>←</Text></Pressable>
            <Text style={styles.voiceTitle}>Maya · Listening…</Text>
            <View style={styles.iconBtn}><Text style={styles.iconText}>🔔</Text></View>
          </View>
          <Animated.View style={[styles.orbGlow, { transform: [{ scale: orbPulse }] }]}><View style={styles.orbCore}><Text style={styles.orbFace}>◉</Text></View></Animated.View>
          <Text style={styles.voiceQuote}>I'm listening…{"\n"}Tell me what you'd like to tackle next.</Text>
          <Text style={styles.voiceListening}>{listening ? "listening…" : wakeOn ? "always listening…" : "tap mic to talk"}</Text>
          <Text style={styles.voiceLast} numberOfLines={3}>{[...messages].reverse().find((m) => m.role === "maya")?.text || ""}</Text>
          <View style={styles.voiceBtns}>
            <Pressable style={styles.voiceBtn} onPress={() => setVoiceScreen(false)}><Text style={styles.iconText}>💬</Text></Pressable>
            <Pressable style={[styles.voiceBtn, styles.voiceMic]} onPress={wakeOn ? () => {} : toggleWake}><Text style={styles.iconText}>🎙️</Text></Pressable>
            <Pressable style={styles.voiceBtn} onPress={() => { setVoiceScreen(false); if (wakeRef.current) void toggleWake(); }}><Text style={{color:"#5c4a3a",fontWeight:"700"}}>End Call</Text></Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={fakeCall}><View style={[styles.voiceRoot,{justifyContent:"center",alignItems:"center"}]}><Text style={styles.helloName}>Incoming call</Text><Text style={styles.subtitle}>Maya</Text><Pressable style={styles.planBtn} onPress={() => setFakeCall(false)}><Text style={styles.planBtnText}>End</Text></Pressable></View></Modal>
      <Modal visible={settingsOpen} transparent animationType="slide">
        <View style={styles.modalWrap}>
          <View style={styles.modal}>
           <ScrollView>
            <Text style={styles.modalTitle}>Maya settings {logo}</Text>
            <Text style={styles.modalText}>No key needed. Choose language, voice, theme and logo.</Text>
            <Text style={styles.modalText}>Your name</Text>
            <TextInput style={styles.keyInput} value={nameDraft} onChangeText={setNameDraft} placeholder={userName||"Your name"} placeholderTextColor="#9ca3af" />
            <Pressable style={styles.saveBtn} onPress={async()=>{const n=nameDraft.trim(); if(n){setUserName(n); await savePrefs({userName:n});}}}><Text style={styles.saveText}>Save name</Text></Pressable>
            <Pressable style={styles.planBtn} onPress={() => Linking.openURL("intent://#Intent;action=android.settings.ACCESSIBILITY_SETTINGS;end").catch(() => Linking.openSettings())}><Text style={styles.planBtnText}>Accessibility Permission</Text></Pressable>
            <Text style={styles.modalText}>Language</Text>
            <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
              {[["en-IN","English"],["ta-IN","Tamil"],["hi-IN","Hindi"],["te-IN","Telugu"],["ml-IN","Malayalam"],["kn-IN","Kannada"]].map(([code,name])=>(
                <Pressable key={code} style={styles.chip} onPress={()=>{setLang(code); savePrefs({lang:code});}}><Text style={styles.chipText}>{lang===code?"● ":""}{name}</Text></Pressable>
              ))}
            </View>
            <Text style={styles.modalText}>Voice</Text>
            <View style={{flexDirection:"row",gap:8}}>
              <Pressable style={styles.chip} onPress={()=>{setVoicePitch(1.15);setVoiceRate(0.95);setVoiceId("");savePrefs({voicePitch:1.15,voiceRate:0.95,voiceId:""});}}><Text style={styles.chipText}>Female soft</Text></Pressable>
              <Pressable style={styles.chip} onPress={()=>{setVoicePitch(0.8);setVoiceRate(0.95);setVoiceId("");savePrefs({voicePitch:0.8,voiceRate:0.95,voiceId:""});}}><Text style={styles.chipText}>Male deep</Text></Pressable>
              <Pressable style={styles.chip} onPress={()=>{setVoiceRate(1.15);savePrefs({voiceRate:1.15});}}><Text style={styles.chipText}>Fast</Text></Pressable>
              <Pressable style={styles.chip} onPress={()=>{setVoiceRate(0.8);savePrefs({voiceRate:0.8});}}><Text style={styles.chipText}>Slow</Text></Pressable>
            </View>
            <Text style={styles.modalText}>All voices on this phone — tap one to hear and save it</Text>
            <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
              {voices.filter((v:any)=>/^(en|ta|hi|te|ml|kn)/i.test(v.language||"")).slice(0,40).map((v:any)=>(
                <Pressable key={v.identifier} style={styles.chip} onPress={()=>{setVoiceId(v.identifier); savePrefs({voiceId:v.identifier}); Speech.stop(); Speech.speak("Hello, I am Maya. This is my new voice.",{voice:v.identifier,language:v.language,pitch:voicePitch,rate:voiceRate});}}>
                  <Text style={styles.chipText}>{voiceId===v.identifier?"● ":""}{(v.name||v.identifier)} ({v.language})</Text>
                </Pressable>
              ))}
              {!voices.length && <Text style={styles.modalText}>Loading voices…</Text>}
            </View>
            <Text style={styles.modalText}>Theme / Logo</Text>
            <View style={{flexDirection:"row",gap:8}}>
              {[["💜","#c98a5e"],["💙","#c98a5e"],["🩷","#db2777"],["🖤","#2b2118"],["💚","#059669"]].map(([icon,color])=>(
                <Pressable key={icon} style={styles.chip} onPress={()=>{setLogo(icon);setTheme(color);savePrefs({logo:icon,theme:color});}}><Text style={styles.chipText}>{icon}</Text></Pressable>
              ))}
            </View>
            <Text style={styles.modalText}>Tip: Set Maya as default assistant in Android Settings → Apps → Default apps → Digital assistant, for locked-phone quick open. Payments are blocked for safety.</Text>
            <Pressable onPress={() => setSettingsOpen(false)}>
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
            {!!facts.length && (
              <Text style={styles.modalText}>Memory: {facts.length} fact(s) saved on this phone.</Text>
            )}
           </ScrollView>
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  splashRoot: { flex: 1, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center" },
  splashLogo: { width: 150, height: 150, borderRadius: 34 },
  splashName: { color: "#0b3d91", fontSize: 30, fontWeight: "800", marginTop: 18, letterSpacing: 1 },
  splashBarWrap: { width: 180, height: 4, borderRadius: 2, backgroundColor: "#eadfd2", marginTop: 26, overflow: "hidden" },
  splashBar: { width: 180, height: 4, borderRadius: 2, backgroundColor: "#c98a5e", alignSelf: "flex-start" },
  headerRobot: { width: 46, height: 46, borderRadius: 23 },
  panel: { flex: 1 },
  panelSub: { color: "#8a7a6a", fontSize: 14, lineHeight: 20 },
  bottomNav: { flexDirection: "row", backgroundColor: "#faf6f0", borderTopWidth: 1, borderTopColor: "#eadfd2", paddingVertical: 8, paddingBottom: 14 },
  navBtn: { flex: 1, alignItems: "center", gap: 2 },
  navIcon: { fontSize: 20, opacity: 0.55 },
  navLabel: { color: "#9ca3af", fontSize: 11, fontWeight: "600" },
  navOn: { opacity: 1, color: "#c98a5e" },
  helloName: { color: "#2b2118", fontSize: 22, fontWeight: "800", marginBottom: 12 },
  premiumCard: { flexDirection: "row", backgroundColor: "#fdf0e4", borderRadius: 22, padding: 16, borderWidth: 1, borderColor: "#f6e3d3", alignItems: "center" },
  premiumTitle: { color: "#2b2118", fontSize: 17, fontWeight: "800" },
  premiumSub: { color: "#8a7a6a", fontSize: 13, marginTop: 4, lineHeight: 18 },
  planBtn: { backgroundColor: "#c98a5e", borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, alignSelf: "flex-start", marginTop: 12 },
  planBtnText: { color: "#fff", fontWeight: "700" },
  premiumRobot: { width: 92, height: 92, borderRadius: 46 },
  sectionTitle: { color: "#2b2118", fontSize: 17, fontWeight: "700", marginTop: 20, marginBottom: 10 },
  suggestRow: { flexDirection: "row", gap: 12 },
  suggestCard: { flex: 1, backgroundColor: "#fff7ed", borderRadius: 20, padding: 14, borderWidth: 1, borderColor: "#eadfd2", minHeight: 132 },
  suggestIcon: { fontSize: 20, color: "#fff" },
  suggestText: { color: "#2b2118", fontSize: 14, lineHeight: 19, marginTop: 10, flex: 1 },
  suggestBtn: { color: "#c98a5e", fontWeight: "700", marginTop: 10 },
  historyRow: { flexDirection: "row", backgroundColor: "#ffffff", borderRadius: 14, padding: 13, marginBottom: 8, borderWidth: 1, borderColor: "#eadfd2" },
  historyText: { color: "#8a7a6a", flex: 1 },
  historyArrow: { color: "#2b2118" },
  voiceRoot: { flex: 1, backgroundColor: "#faf6f0", padding: 22, paddingTop: 54, alignItems: "center" },
  voiceTop: { flexDirection: "row", width: "100%", alignItems: "center", justifyContent: "space-between" },
  voiceTitle: { color: "#2b2118", fontSize: 19, fontWeight: "700" },
  orbGlow: { width: 240, height: 240, borderRadius: 120, backgroundColor: "#f6e3d3", alignItems: "center", justifyContent: "center", marginTop: 54, shadowColor: "#c98a5e", shadowOpacity: 0.9, shadowRadius: 45, elevation: 18 },
  orbCore: { width: 190, height: 190, borderRadius: 95, backgroundColor: "#c98a5e", alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: "#eec9ae" },
  orbFace: { color: "#fff", fontSize: 54 },
  voiceQuote: { color: "#2b2118", fontSize: 16, lineHeight: 23, textAlign: "center", marginTop: 42 },
  voiceListening: { color: "#8a7a6a", marginTop: 14 },
  voiceLast: { color: "#8a7a6a", textAlign: "center", marginTop: 10, lineHeight: 20 },
  voiceBtns: { flexDirection: "row", gap: 26, marginTop: "auto", paddingBottom: 24, alignItems: "center" },
  voiceBtn: { width: 58, height: 58, borderRadius: 29, backgroundColor: "#fdf0e4", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#f6e3d3" },
  voiceMic: { width: 76, height: 76, borderRadius: 38, backgroundColor: "#c98a5e" },
  onRoot: { flex: 1, backgroundColor: "#faf6f0", alignItems: "center", padding: 24, paddingTop: 56 },
  mascotBig: { width: 300, height: 300, borderRadius: 150 },
  mascotSmall: { width: 150, height: 150, borderRadius: 75 },
  mascotMid: { width: 210, height: 210, borderRadius: 105 },
  onSmall: { color: "#8a7a6a", marginTop: 28 },
  onTitle: { color: "#2b2118", fontSize: 32, fontWeight: "800", textAlign: "center", marginTop: 8 },
  onTitle2: { color: "#2b2118", fontSize: 26, fontWeight: "800", marginTop: 16 },
  onSub: { color: "#8a7a6a", fontSize: 15, textAlign: "center", marginTop: 10, lineHeight: 22 },
  onBtns: { flexDirection: "row", gap: 12, marginTop: 36, width: "100%" },
  onSkip: { flex: 1, backgroundColor: "#fff7ed", borderRadius: 999, paddingVertical: 16, alignItems: "center" },
  onSkipText: { color: "#2b2118", fontWeight: "600" },
  onPrimary: { flex: 1, backgroundColor: "#c98a5e", borderRadius: 999, paddingVertical: 16, alignItems: "center" },
  onPrimaryWide: { width: "100%", backgroundColor: "#c98a5e", borderRadius: 999, paddingVertical: 16, alignItems: "center", marginTop: 24 },
  onPrimaryText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 24, justifyContent: "center" },
  card: { width: "30%", backgroundColor: "#fff", borderRadius: 18, padding: 12, alignItems: "center" },
  cardIcon: { fontSize: 22 },
  cardTitle: { color: "#2b2118", fontWeight: "700", fontSize: 13, textAlign: "center", marginTop: 6 },
  cardSub: { color: "#8a7a6a", fontSize: 11, textAlign: "center", marginTop: 4, lineHeight: 15 },
  rowCard: { width: "100%", backgroundColor: "#fff", borderRadius: 18, padding: 16, marginTop: 12, borderWidth: 1, borderColor: "#eadfd2" },
  root: { flex: 1, backgroundColor: "#faf6f0" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 52,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#eadfd2",
  },
  orb: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#c98a5e",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#d8b4fe",
    shadowColor: "#c98a5e",
    shadowOpacity: 0.9,
    shadowRadius: 16,
    elevation: 8,
  },
  orbText: { color: "#faf6f0", fontSize: 24, fontWeight: "800" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 12, paddingBottom: 4 },
  chip: { backgroundColor: "#ffffff", borderColor: "#eadfd2", borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { color: "#5c4a3a", fontSize: 13 },
  chipOn: { backgroundColor: "#c98a5e", borderColor: "#c98a5e" },
  title: { color: "#2b2118", fontSize: 24, fontWeight: "700" },
  subtitle: { color: "#8a7a6a", fontSize: 13 },
  iconBtn: { padding: 8 },
  iconText: { fontSize: 20 },
  list: { padding: 16, gap: 10 },
  bubble: { maxWidth: "86%", borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10 },
  user: { alignSelf: "flex-end", backgroundColor: "#c98a5e", borderBottomRightRadius: 4 },
  maya: { alignSelf: "flex-start", backgroundColor: "#ffffff", borderBottomLeftRadius: 4 },
  bubbleText: { color: "#2b2118", fontSize: 16, lineHeight: 22 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: "#eadfd2",
  },
  mic: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  micOn: { backgroundColor: "#c98a5e" },
  micText: { fontSize: 21 },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 120,
    borderRadius: 24,
    backgroundColor: "#ffffff",
    color: "#2b2118",
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
  },
  send: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#c98a5e",
    alignItems: "center",
    justifyContent: "center",
  },
  sendText: { color: "#faf6f0", fontSize: 24, fontWeight: "700" },
  modalWrap: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "flex-end" },
  modal: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    gap: 14,
  },
  modalTitle: { color: "#2b2118", fontSize: 22, fontWeight: "700" },
  modalText: { color: "#8a7a6a", fontSize: 14, lineHeight: 20 },
  keyInput: {
    backgroundColor: "#faf6f0",
    color: "#2b2118",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
  },
  saveBtn: { backgroundColor: "#c98a5e", borderRadius: 14, paddingVertical: 14, alignItems: "center" },
  saveText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  closeText: { color: "#c98a5e", textAlign: "center", paddingVertical: 4 },
});
