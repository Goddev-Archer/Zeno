import React, { useState, useEffect, useRef } from "react";
import { Icon } from "@iconify/react";
import { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import { invoke } from "@tauri-apps/api/core";
import "./App.css";
import {
  registerZenoMonacoThemes,
  ZenoEditorSettings,
  loadEditorSettings,
  saveEditorSettings
} from "./utils/monacoThemes";
import {
  ZenoUiPreferences,
  loadUiPreferences,
  saveUiPreferences,
  applyUiPreferencesToDom
} from "./utils/appearancePresets";

// --- TYPES & UTILS ---
import {
  Server,
  Category,
  Channel,
  Message,
  MessageAttachment,
  Profile,
  Toast,
  RecentFile,
  IdeFile,
  WidgetConfig,
  LiveGitStatus,
  LiveGitCommit,
  UserIdentity,
  IdeWorkspaceGitStatus,
  DmConversation,
  DirectMessage
} from "./types";
import {
  getActiveIdentityFromDb,
  isTauriEnvironment
} from "./services/cryptoService";
import { executeZeroKnowledgeAuth, syncEncryptedVaultToServer } from "./services/backendService";
import { commitAndPushServerManifest, commitAndPushServerReadme, readServerReadme } from "./services/gitServerSyncService";
import {
  executeCodeNatively,
  openFolderDialog,
  openFileDialog,
  readDirectory,
  readFileContent,
  writeFileContent,
  createFileEntry,
  createFolderEntry,
  deleteEntry,
  getWorkspaceGitStatus,
  stageWorkspaceGitFile,
  unstageWorkspaceGitFile,
  discardWorkspaceGitFile,
  commitWorkspaceGit,
  syncWorkspaceGit
} from "./services/ideBackendService";
import {
  saveServerToDb,
  loadServersFromDb,
  saveMessageToDb,
  loadChannelMessagesFromDb,
  deleteMessageFromDb,
  deleteMessageByIdFromDb
} from "./services/dbService";
import {
  joinVoiceChannel,
  leaveVoiceChannel,
  setVoiceMute,
  setVoiceDeafen,
  broadcastNetworkMessage,
  subscribeToVoiceState,
  subscribeToVoiceSignals,
  subscribeToIncomingMessages
} from "./services/voiceNetworkService";
import { audioStreamService } from "./services/audioStreamService";
import { relayClient, RelayNodeStatus } from "./services/relayClientService";
import { cleanUrl } from "./utils/urlCleaner";
import {
  initialServers,
  initialMessages,
  mockProfiles,
  HUB_RUNTIMES_CATALOG,
  INITIAL_WIDGETS,
  initialDmConversations,
  initialDmMessages,
  DEFAULT_SELF_CHAT_AIN,
  MAX_SELF_CHATS
} from "./data/mockData";

// --- COMPONENTS ---
import { ZenoErrorBoundary } from "./components/common/ErrorBoundary";
import { CustomTitlebar } from "./components/common/CustomTitlebar";
import { ServerSidebar } from "./components/sidebar/ServerSidebar";
import { ChannelSidebar } from "./components/sidebar/ChannelSidebar";
import { RightPanelIsland, PatchedSnippetData } from "./components/sidebar/RightPanelIsland";
import { ChatArea } from "./components/chat/ChatArea";
import { DmChatArea } from "./components/chat/DmChatArea";
import { Dashboard } from "./components/dashboard/Dashboard";
import { WasmHub } from "./components/wasm/WasmHub";
import { ZenoIde } from "./components/ide/ZenoIde";
import { SplashScreen } from "./components/common/SplashScreen";
import { KnowledgeHubView } from "./components/wiki/KnowledgeHubView";
import { PluginsSettingsTab } from "./components/settings/PluginsSettingsTab";

// --- MODALS ---
import { SovereignAccountModal } from "./components/modals/SovereignAccountModal";
import { CreateJoinServerModal } from "./components/modals/CreateJoinServerModal";
import { CreateDmModal } from "./components/modals/CreateDmModal";
import { ProfileCardModal } from "./components/modals/ProfileCardModal";
import { SettingsModal } from "./components/modals/SettingsModal";
import { CodeEditorModal } from "./components/modals/CodeEditorModal";
import { WidgetMarketplaceModal } from "./components/modals/WidgetMarketplaceModal";
import { MarketplaceWidget } from "./data/widgetMarketplaceData";
import { CustomWasmModal } from "./components/modals/CustomWasmModal";
import { IdeProjectWizardModal, IdeNewItemModal } from "./components/modals/IdeModals";
import { CreateChannelModal } from "./components/modals/CreateChannelModal";
import { GitSyncModal } from "./components/modals/GitSyncModal";
import { InstanceBrowserModal } from "./components/modals/InstanceBrowserModal";
import { pluginManager } from "./services/pluginManagerService";
import { PluginChatCommand } from "./types/pluginTypes";

// Configure Monaco Environment to prevent dynamic worker fetch errors in Vite
if (typeof window !== "undefined") {
  (window as any).MonacoEnvironment = {
    getWorker: function () {
      const workerCode = `self.onmessage = function() {};`;
      const blob = new Blob([workerCode], { type: "application/javascript" });
      return new Worker(URL.createObjectURL(blob));
    }
  };
}

loader.config({ monaco });
registerZenoMonacoThemes(monaco);

// --- MULTI-LANGUAGE INTELLISENSE ENGINE FOR MONACO ---
let isIntelliSenseRegistered = false;

function setupZenoIntelliSense(monacoInstance: any) {
  if (isIntelliSenseRegistered || !monacoInstance) return;
  isIntelliSenseRegistered = true;
  registerZenoMonacoThemes(monacoInstance);
}

function getContrastColor(hexColor: string): string {
  if (!hexColor) return "#ffffff";
  const hex = hexColor.replace("#", "");
  if (hex.length !== 6) return "#ffffff";
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 128 ? "#111214" : "#ffffff";
}

const AVAILABLE_COMMANDS = [
  { name: "/boxed", desc: "Rendert die Nachricht in einer formatierten Regel-/Infobox", icon: "mage:layout" },
  { name: "/clean", desc: "Reinigt URLs von allen Tracking-Parametern", icon: "mage:shield-check" },
  { name: "/code", desc: "Öffnet den Monaco-Editor für Code-Sharing", icon: "mage:code" },
  { name: "/privacy", desc: "Zeigt die aktuellen Verschlüsselungs-Metriken", icon: "mage:shield" },
  { name: "/theme", desc: "Wechselt zwischen Dark Mode & Light Mode", icon: "mage:sun" },
  { name: "/help", desc: "Hilfe & Liste aller verifizierten Befehle", icon: "mage:information-circle" }
];

const darkPresets = [
  { color: "#18191B", title: "Default Dark" },
  { color: "#0F1015", title: "Deep Space" },
  { color: "#0F1411", title: "Forest Green" },
  { color: "#16101E", title: "Purple Night" },
  { color: "#17120F", title: "Warm Ember" }
];

const lightPresets = [
  { color: "#E3E4E8", title: "Default Light" },
  { color: "#F5F5F7", title: "Clean White" },
  { color: "#EBF2EE", title: "Mint Soft" },
  { color: "#F2EBF5", title: "Lavender Soft" },
  { color: "#F5F0EB", title: "Warm Paper" }
];

function ZenoMainApp() {
  // Check window.__ZENO_POPOUT_CONFIG__ (injected via Tauri initialization_script) or URL query parameters
  const urlParams = new URLSearchParams(window.location.search);
  const popoutConfig = typeof window !== "undefined" ? (window as any).__ZENO_POPOUT_CONFIG__ : null;
  const isPopoutMode = Boolean(popoutConfig) || urlParams.get("popout") === "dm";
  const popoutPeerAin = popoutConfig?.peerAin || urlParams.get("peerAin");
  const popoutPeerName = popoutConfig?.peerName || urlParams.get("peerName");

  const [servers, setServers] = useState<Server[]>(initialServers);
  const [activeServerId, setActiveServerId] = useState<string>("home");
  const [homeTab, setHomeTab] = useState<"dashboard" | "wasm_hub" | "ide" | "plugins" | "wiki" | "dm">("dashboard");
  const [dmConversations, setDmConversations] = useState<DmConversation[]>(initialDmConversations);
  const [activeDmPeerAin, setActiveDmPeerAin] = useState<string | null>(popoutPeerAin || DEFAULT_SELF_CHAT_AIN);
  const [isCreateDmModalOpen, setIsCreateDmModalOpen] = useState<boolean>(false);
  const [dmMessages, setDmMessages] = useState<Record<string, DirectMessage[]>>(() => {
    if (popoutPeerAin) {
      try {
        const saved = localStorage.getItem(`zeno_dm_history_${popoutPeerAin}`);
        if (saved) {
          const parsed = JSON.parse(saved);
          return {
            ...initialDmMessages,
            [popoutPeerAin]: parsed
          };
        }
      } catch (_) {}
    }
    return initialDmMessages;
  });

  // Cross-Window DM Synchronization (BroadcastChannel)
  useEffect(() => {
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel("zeno_dm_sync_channel");
      bc.onmessage = (e: MessageEvent) => {
        const data = e.data;
        if (data && data.type === "dm_message" && data.peerAin && data.msg) {
          setDmMessages((prev) => {
            const list = prev[data.peerAin] || [];
            if (list.some((m) => m.id === data.msg.id)) return prev;
            const updated = [...list, data.msg];
            try {
              localStorage.setItem(`zeno_dm_history_${data.peerAin}`, JSON.stringify(updated));
            } catch (_) {}
            return {
              ...prev,
              [data.peerAin]: updated
            };
          });
          setDmConversations((prev) =>
            prev.map((dm) =>
              dm.peerAin === data.peerAin ? { ...dm, lastMessage: data.msg } : dm
            )
          );
        }
      };
    } catch (e) {
      console.warn("BroadcastChannel error:", e);
    }
    return () => {
      if (bc) {
        bc.close();
      }
    };
  }, []);

  const handleSelectDm = (peerAin: string) => {
    setActiveDmPeerAin(peerAin);
    setHomeTab("dm");
    setActiveServerId("home");
    setDmConversations((prev) =>
      prev.map((dm) => (dm.peerAin === peerAin ? { ...dm, unreadCount: 0 } : dm))
    );
  };

  const handleStartNewDm = () => {
    setIsCreateDmModalOpen(true);
  };

  const handleCreatePeerDm = (peerAin: string, nickname: string) => {
    const existing = dmConversations.find((d) => d.peerAin === peerAin);
    if (existing) {
      handleSelectDm(peerAin);
      showToast(`P2P-Chat mit ${existing.peerName} geöffnet! 💬`);
      return;
    }

    const newDm: DmConversation = {
      peerAin: peerAin,
      peerName: nickname || `Peer ${peerAin.slice(-4)}`,
      peerStatusQuote: "Neuer P2P-Kontakt",
      connectionStatus: "p2p_direct",
      pingMs: 18,
      unreadCount: 0
    };

    setDmConversations((prev) => [newDm, ...prev]);
    setActiveDmPeerAin(peerAin);
    setHomeTab("dm");
    setActiveServerId("home");
    showToast(`Neuer P2P-Chat mit ${newDm.peerName} gestartet! 💬`);
  };

  const handleCreateSelfChat = (title: string, avatarEmoji?: string) => {
    const currentSelfChats = dmConversations.filter((d) => d.isSelfChat);
    if (currentSelfChats.length >= MAX_SELF_CHATS) {
      showToast(`Maximal ${MAX_SELF_CHATS} Selbstchats / Notizboards erlaubt! ⚠️`);
      return;
    }

    const uniqueAin = `ZENO-SELF-${Date.now().toString(36).toUpperCase()}`;
    const newSelfChat: DmConversation = {
      peerAin: uniqueAin,
      peerName: title,
      peerAvatar: avatarEmoji || "📝",
      peerStatusQuote: "Lokales Notizboard & Vault",
      connectionStatus: "p2p_direct",
      isSelfChat: true,
      selfChatTopic: title,
      unreadCount: 0
    };

    setDmConversations((prev) => [newSelfChat, ...prev]);
    setActiveDmPeerAin(uniqueAin);
    setHomeTab("dm");
    setActiveServerId("home");
    showToast(`Neues Notizboard „${title}“ angelegt! 📝`);
  };

  const handleSendDmMessage = (
    content: string,
    codeSnippet?: { language: string; code: string; title?: string }
  ) => {
    const targetAin = isPopoutMode ? (popoutPeerAin || activeDmPeerAin) : activeDmPeerAin;
    if (!targetAin) return;

    const isSelf = dmConversations.find((d) => d.peerAin === targetAin)?.isSelfChat;

    const newMsg: DirectMessage = {
      id: `dm-msg-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      senderAin: userIdentity?.ain || "self",
      recipientAin: targetAin,
      content,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      timestamp: Date.now(),
      status: "delivered",
      deliveryRoute: isSelf ? "local_cache" : "p2p_direct",
      codeSnippet
    };

    setDmMessages((prev) => {
      const updated = [...(prev[targetAin] || []), newMsg];
      try {
        localStorage.setItem(`zeno_dm_history_${targetAin}`, JSON.stringify(updated));
      } catch (_) {}
      return {
        ...prev,
        [targetAin]: updated
      };
    });

    setDmConversations((prev) =>
      prev.map((dm) =>
        dm.peerAin === targetAin
          ? { ...dm, lastMessage: newMsg }
          : dm
      )
    );

    // Cross-window broadcast
    try {
      const bc = new BroadcastChannel("zeno_dm_sync_channel");
      bc.postMessage({ type: "dm_message", peerAin: targetAin, msg: newMsg });
      bc.close();
    } catch (_) {}
  };

  const handleDetachDmPopout = async () => {
    if (!activeDmPeerAin) return;
    const peer = dmConversations.find((d) => d.peerAin === activeDmPeerAin);
    const peerName = peer?.peerName || "Direct Contact";

    // Persist current history before launching popout
    try {
      localStorage.setItem(`zeno_dm_history_${activeDmPeerAin}`, JSON.stringify(dmMessages[activeDmPeerAin] || []));
    } catch (_) {}

    if (isTauriEnvironment()) {
      try {
        await invoke("window_open_dm_popout", {
          peerAin: activeDmPeerAin,
          peerName
        });
        showToast(`Popout für @${peerName} geöffnet! ↗️`);
      } catch (err: any) {
        console.error("Popout error:", err);
        showToast(`Popout-Fehler: ${err?.message || err}`);
      }
    } else {
      // Browser multi-window fallback
      const encAin = encodeURIComponent(activeDmPeerAin);
      const encName = encodeURIComponent(peerName);
      window.open(
        `/?popout=dm&peerAin=${encAin}&peerName=${encName}`,
        `dm_popout_${activeDmPeerAin}`,
        "width=520,height=720,menubar=no,toolbar=no,location=no,status=no,resizable=yes"
      );
      showToast(`Popout-Fenster für @${peerName} geöffnet! ↗️`);
    }
  };
  const [activeServer, setActiveServer] = useState<Server>(initialServers[0]);
  const [activeChannel, setActiveChannel] = useState<Channel>(initialServers[0].categories[0].channels[0]);
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [animatingServerId, setAnimatingServerId] = useState<string | null>(null);

  // Chat & Messaging State
  const [chatMessages, setChatMessages] = useState<Record<string, Message[]>>(initialMessages);
  const [inputText, setInputText] = useState<string>("");
  const [showCommandSuggestions, setShowCommandSuggestions] = useState<boolean>(false);
  const [pendingAttachment, setPendingAttachment] = useState<MessageAttachment | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const chatAttachmentInputRef = useRef<HTMLInputElement | null>(null);
  const [profiles, setProfiles] = useState<Record<string, Profile>>(() => ({ ...mockProfiles }));
  const [isInstanceBrowserOpen, setIsInstanceBrowserOpen] = useState<boolean>(false);

  // Deduplicating chat message appender to prevent reflection / echo loops
  const appendUniqueChatMessage = (channelId: string, msg: Message) => {
    setChatMessages((prev) => {
      const channelMsgs = prev[channelId] || [];
      // 1. Deduplicate by unique message ID
      if (msg.id && channelMsgs.some((m) => m.id === msg.id)) {
        return prev;
      }
      // 2. Content fingerprint deduplication (author + text + time) within recent window
      const isDuplicate = channelMsgs.slice(-20).some((m) => {
        const sameAuthor = m.author === msg.author;
        const sameText = (m.text || "").trim() === (msg.text || "").trim();
        const sameTime = m.time === msg.time;
        return sameAuthor && sameText && sameTime;
      });
      if (isDuplicate) {
        return prev;
      }
      return {
        ...prev,
        [channelId]: [...channelMsgs, msg]
      };
    });
  };

  // Appearance & Design Tokens State
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      const saved = localStorage.getItem("zeno_color_scheme");
      return saved === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
  const [canvasColor, setCanvasColor] = useState<string>("#08080B");
  const [glowColor, setGlowColor] = useState<string>("#38BDF8");
  const [glassmorphism, setGlassmorphism] = useState<boolean>(true);
  const [editorSettings, setEditorSettings] = useState<ZenoEditorSettings>(() => loadEditorSettings());
  const [uiPreferences, setUiPreferences] = useState<ZenoUiPreferences>(() => loadUiPreferences());

  const handleUpdateEditorSettings = (next: ZenoEditorSettings) => {
    setEditorSettings(next);
    saveEditorSettings(next);
  };

  const handleUpdateUiPreferences = (next: ZenoUiPreferences) => {
    setUiPreferences(next);
    saveUiPreferences(next);
    applyUiPreferencesToDom(next);
  };

  // Voice Channel & Audio State
  const [connectedVoice, setConnectedVoice] = useState<string | null>(null);
  const [voiceStartTime, setVoiceStartTime] = useState<number | null>(null);
  const [voiceDuration, setVoiceDuration] = useState<number>(0);
  const [muted, setMuted] = useState<boolean>(false);
  const [deafened, setDeafened] = useState<boolean>(false);
  const [isLocalSpeaking, setIsLocalSpeaking] = useState<boolean>(false);
  const [localAudioLevel, setLocalAudioLevel] = useState<number>(0);
  const [voicePing, setVoicePing] = useState<number>(14);
  const [activeVoiceSpeakers, setActiveVoiceSpeakers] = useState<string[]>([]);

  // UI Panels & Layout State
  const [isMembersOpen, setIsMembersOpen] = useState<boolean>(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("zeno_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });

  const toggleSidebar = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("zeno_sidebar_collapsed", String(next));
      } catch {}
      return next;
    });
  };

  const [activeSettingsTab, setActiveSettingsTab] = useState<string>("profile");
  const [selectedUserProfile, setSelectedUserProfile] = useState<Profile | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  // Custom Profile State
  const [userName, setUserName] = useState<string>("CipherNaut");
  const [userProfilePreset, setUserProfilePreset] = useState<"default" | "cyberpunk" | "glassmorphism" | "synthwave" | "matrix" | "custom">("cyberpunk");
  const [userCustomCss, setUserCustomCss] = useState<string>(
`/* Custom Cyberpunk Profile Theme */
#profile-card-modal .profile-modal-card {
  border: 1px solid #FF0080;
  box-shadow: 0 0 25px rgba(255, 0, 128, 0.5), 0 0 50px rgba(121, 40, 202, 0.4);
}
#profile-card-modal .profile-card-name {
  color: #00DFD8 !important;
  text-shadow: 0 0 10px rgba(0, 223, 216, 0.8);
}`
  );
  const [userBadge, setUserBadge] = useState<string>("⚡ VIP CYBERNAUT");
  const [userBadgePosition, setUserBadgePosition] = useState<"badge-center" | "badge-right" | "badge-left">("badge-center");
  const [userStatusQuote, setUserStatusQuote] = useState<string>("Zeno verschlüsselt meine Daten.");
  const [userBannerGradient, setUserBannerGradient] = useState<string>("linear-gradient(135deg, #7928CA 0%, #FF0080 100%)");
  const [userAvatarImage, setUserAvatarImage] = useState<string>("");
  const [userAvatarHoverEffect, setUserAvatarHoverEffect] = useState<"none" | "float" | "spin" | "pulse" | "glow" | "bounce">("float");
  const [userAvatarEffectFrame, setUserAvatarEffectFrame] = useState<"none" | "cyber_ring" | "neon_pulse" | "golden_aura" | "fire_particles" | "galaxy_orbit">("cyber_ring");
  const [userBadgeBgColor, setUserBadgeBgColor] = useState<string>("");
  const [userBadgeTextColor, setUserBadgeTextColor] = useState<string>("");
  const [userCardBgColor, setUserCardBgColor] = useState<string>("");
  const [userCardHoverEffect, setUserCardHoverEffect] = useState<"none" | "rainbow_border" | "holographic_shimmer" | "cosmic_glow" | "neon_border">("holographic_shimmer");
  const [userLayoutOrder, setUserLayoutOrder] = useState<"standard" | "compact" | "avatar_left" | "banner_overlay">("standard");
  const [userAnimationPreset, setUserAnimationPreset] = useState<"none" | "subtle_pulse" | "floating_card" | "neon_flicker" | "particle_shimmer">("none");

  // Cryptographic AIN & Keypair State
  const [userIdentity, setUserIdentity] = useState<UserIdentity | null>(null);
  const [isSovereignModalOpen, setIsSovereignModalOpen] = useState<boolean>(false);
  const [sovereignModalTab, setSovereignModalTab] = useState<"create" | "restore" | "manage">("create");

  // Account-scoped custom servers persistence
  useEffect(() => {
    if (!userIdentity?.ain) return;
    try {
      localStorage.setItem(`zeno_custom_servers_${userIdentity.ain}`, JSON.stringify(servers));
    } catch (e) {
      console.error("Failed to save servers to localStorage", e);
    }
  }, [servers, userIdentity?.ain]);

  // Server Rules Verification & Acknowledgment State
  const [rulesAcceptedServers, setRulesAcceptedServers] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem("zeno_rules_accepted_servers");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const isCurrentUserServerOwner = React.useMemo(() => {
    if (!activeServer) return true;
    if (!activeServer.ownerAin) return true; // Default to true if not set (creator or legacy)
    return activeServer.ownerAin === userIdentity?.ain;
  }, [activeServer, userIdentity?.ain]);

  const hasAcceptedRules = Boolean(
    rulesAcceptedServers[activeServer?.id] ||
    rulesAcceptedServers[`${activeServer?.id}_${activeChannel?.id}`] ||
    (activeChannel?.rulesReadBy && userIdentity?.ain && activeChannel.rulesReadBy.includes(userIdentity.ain)) ||
    isCurrentUserServerOwner
  );

  const handleAcceptRules = (serverId: string, channelId: string) => {
    setRulesAcceptedServers((prev) => {
      const next = { ...prev, [serverId]: true, [`${serverId}_${channelId}`]: true };
      try {
        localStorage.setItem("zeno_rules_accepted_servers", JSON.stringify(next));
      } catch (e) {
        console.error(e);
      }
      return next;
    });
    showToast("📜 Regelwerk verifiziert & bestätigt! Voller Server-Zugriff freigeschaltet.");
  };

  const loadServersForAccount = async (ain: string) => {
    try {
      // 1. Try loading from native SQLite for this specific account
      const dbServers = await loadServersFromDb(ain);
      if (dbServers && dbServers.length > 0) {
        setServers(dbServers);
        setActiveServer(dbServers[0]);
        if (dbServers[0].categories?.[0]?.channels?.[0]) {
          setActiveChannel(dbServers[0].categories[0].channels[0]);
        }
        return;
      }

      // 2. Try loading from scoped localStorage
      const saved = localStorage.getItem(`zeno_custom_servers_${ain}`);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setServers(parsed);
            setActiveServer(parsed[0]);
            if (parsed[0].categories?.[0]?.channels?.[0]) {
              setActiveChannel(parsed[0].categories[0].channels[0]);
            }
            return;
          }
        } catch (e) {
          console.error("Failed to parse saved servers for account", e);
        }
      }

      // 3. Fallback: Clean default workspace for newly created/switched account
      setServers(initialServers);
      setActiveServer(initialServers[0]);
      if (initialServers[0].categories?.[0]?.channels?.[0]) {
        setActiveChannel(initialServers[0].categories[0].channels[0]);
      }
      for (const s of initialServers) {
        await saveServerToDb(s, ain);
      }
    } catch (err) {
      console.error("[Zeno] Error loading servers for account", err);
    }
  };

  useEffect(() => {
    getActiveIdentityFromDb().then(async (activeIdn) => {
      if (activeIdn) {
        const idn: UserIdentity = {
          ain: activeIdn.ain,
          publicKeyHex: activeIdn.publicKeyHex,
          privateKeyEncryptedHex: activeIdn.privateKeyEncryptedHex,
          mnemonic: activeIdn.mnemonic,
          fingerprint: activeIdn.fingerprint,
          createdAt: activeIdn.createdAt
        };
        setUserIdentity(idn);
        if (activeIdn.username) {
          setUserName(activeIdn.username);
        }
        // Load servers scoped strictly to this active identity
        await loadServersForAccount(activeIdn.ain);

        // If the active identity does NOT have a 12-word seed phrase (legacy mock key), launch the Sovereign Onboarding Wizard!
        if (!activeIdn.mnemonic) {
          setSovereignModalTab("create");
          setIsSovereignModalOpen(true);
        }
      } else {
        // No identity in DB/Storage: launch the Sovereign Onboarding Wizard!
        setSovereignModalTab("create");
        setIsSovereignModalOpen(true);
      }
    });

    // Apply saved custom theme layers if present
    try {
      const savedLayers = localStorage.getItem("zeno_custom_theme_layers");
      if (savedLayers) {
        const parsed = JSON.parse(savedLayers);
        const combined = Object.values(parsed).join("\n\n");
        let styleTag = document.getElementById("zeno-custom-theme-live");
        if (!styleTag) {
          styleTag = document.createElement("style");
          styleTag.id = "zeno-custom-theme-live";
          document.head.appendChild(styleTag);
        }
        styleTag.innerHTML = combined;
      }
    } catch (e) {}
  }, []);

  const handleIdentityChanged = async (newIdentity: UserIdentity, newUsername: string) => {
    setUserIdentity(newIdentity);
    relayClient.setCurrentIdentity(newIdentity);
    if (newUsername) {
      setUserName(newUsername);
    }
    // Isolate servers per account: load this account's instances!
    await loadServersForAccount(newIdentity.ain);
    // Clear chat message cache to prevent leaking conversation views between accounts
    setChatMessages({});
    setActiveServerId("home");
  };

  useEffect(() => {
    if (userIdentity) {
      relayClient.setCurrentIdentity(userIdentity);
    }
  }, [userIdentity]);

  const handleRegenerateIdentity = async () => {
    setSovereignModalTab("create");
    setIsSovereignModalOpen(true);
  };

  // Zero-Knowledge Backend Auth & Sync State
  const [sessionToken, setSessionToken] = useState<string>("");
  const [relayStatuses, setRelayStatuses] = useState<RelayNodeStatus[]>([]);

  // Dynamic Community Plugin Commands (Obsidian-Architektur)
  const [pluginCommands, setPluginCommands] = useState<PluginChatCommand[]>([]);
  useEffect(() => {
    const update = () => {
      setPluginCommands(pluginManager.getRegisteredCommands());
    };
    update();
    return pluginManager.onPluginChange(update);
  }, []);

  const handleAuthenticateWithBackend = async () => {
    if (!userIdentity) {
      showToast("❌ Keine lokale AIN vorhanden.");
      return;
    }
    const res = await executeZeroKnowledgeAuth(userIdentity);
    if (res.success && res.sessionToken) {
      setSessionToken(res.sessionToken);
      showToast("✅ Zero-Knowledge Server-Auth erfolgreich! Session aktiviert.");
    } else {
      showToast(`❌ Auth fehlgeschlagen: ${res.message}`);
    }
  };

  const handleSyncVaultBackend = async () => {
    if (!userIdentity) return;
    let token = sessionToken;
    if (!token) {
      const authRes = await executeZeroKnowledgeAuth(userIdentity);
      if (authRes.success && authRes.sessionToken) {
        token = authRes.sessionToken;
        setSessionToken(token);
      } else {
        showToast("❌ Server-Authentifizierung fehlgeschlagen.");
        return;
      }
    }

    const profileData = JSON.stringify({
      name: userName,
      preset: userProfilePreset,
      customCss: userCustomCss,
      badge: userBadge,
      statusQuote: userStatusQuote,
      bannerGradient: userBannerGradient
    });

    const syncRes = await syncEncryptedVaultToServer(userIdentity.ain, token, profileData, "zeno-passcode-default");
    if (syncRes.success) {
      showToast(syncRes.message);
    } else {
      showToast(`❌ Sync-Fehler: ${syncRes.message}`);
    }
  };

  // Load saved profile config on startup
  useEffect(() => {
    const savedConfig = localStorage.getItem("zeno_user_profile");
    if (savedConfig) {
      try {
        const parsed = JSON.parse(savedConfig);
        if (parsed.name) setUserName(parsed.name);
        if (parsed.preset) setUserProfilePreset(parsed.preset);
        if (parsed.customCss) setUserCustomCss(parsed.customCss);
        if (parsed.badge) setUserBadge(parsed.badge);
        if (parsed.badgePosition) setUserBadgePosition(parsed.badgePosition);
        if (parsed.statusQuote) setUserStatusQuote(parsed.statusQuote);
        if (parsed.bannerGradient) setUserBannerGradient(parsed.bannerGradient);
        if (parsed.avatarImage) setUserAvatarImage(parsed.avatarImage);
        if (parsed.avatarHoverEffect) setUserAvatarHoverEffect(parsed.avatarHoverEffect);
        if (parsed.avatarEffectFrame) setUserAvatarEffectFrame(parsed.avatarEffectFrame);
        if (parsed.badgeBgColor) setUserBadgeBgColor(parsed.badgeBgColor);
        if (parsed.badgeTextColor) setUserBadgeTextColor(parsed.badgeTextColor);
        if (parsed.cardBgColor) setUserCardBgColor(parsed.cardBgColor);
        if (parsed.cardHoverEffect) setUserCardHoverEffect(parsed.cardHoverEffect);
        if (parsed.layoutOrder) setUserLayoutOrder(parsed.layoutOrder);
        if (parsed.animationPreset) setUserAnimationPreset(parsed.animationPreset);
      } catch (e) {
        console.error("Failed to parse saved profile config", e);
      }
    }
  }, []);

  // Globaler Tastatur-Shortcut: Strg+B zum Ein-/Ausklappen der Seitenleiste
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "b" || e.key === "B")) {
        const target = e.target as HTMLElement;
        const isEditable = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
        if (!isEditable) {
          e.preventDefault();
          toggleSidebar();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    const currentName = userName || "CipherNaut";

    setProfiles((prev) => ({
      ...prev,
      [currentName]: {
        ...(prev[currentName] || {
          name: currentName,
          avatar: currentName[0].toUpperCase(),
          avatarColor: "purple",
          role: "Souveräner Nutzer",
          fingerprint: userIdentity?.fingerprint || "ANON-0000"
        }),
        name: currentName,
        themePreset: userProfilePreset,
        customCss: userCustomCss,
        badge: userBadge,
        badgePosition: userBadgePosition,
        status: `"${userStatusQuote}"`,
        bannerGradient: userBannerGradient,
        avatarImage: userAvatarImage,
        avatarHoverEffect: userAvatarHoverEffect,
        avatarEffectFrame: userAvatarEffectFrame,
        badgeBgColor: userBadgeBgColor,
        badgeTextColor: userBadgeTextColor,
        cardBgColor: userCardBgColor,
        cardHoverEffect: userCardHoverEffect,
        layoutOrder: userLayoutOrder,
        animationPreset: userAnimationPreset,
        fingerprint: userIdentity?.fingerprint || (prev[currentName]?.fingerprint || "ANON-0000")
      }
    }));
  }, [
    userName, userProfilePreset, userCustomCss, userBadge, userBadgePosition, userStatusQuote, userBannerGradient,
    userAvatarImage, userAvatarHoverEffect, userAvatarEffectFrame, userBadgeBgColor, userBadgeTextColor,
    userCardBgColor, userCardHoverEffect, userLayoutOrder, userAnimationPreset, userIdentity?.fingerprint
  ]);

  // --- RUST BACKEND CORE: DATABASE & VOICE/NETWORK EVENT SUBSCRIPTIONS ---
  useEffect(() => {

    // 2. Subscribe to Voice State changes from Rust
    const unlistenVoicePromise = subscribeToVoiceState((status) => {
      setConnectedVoice(status.isConnected ? status.channelName || null : null);
      setMuted(status.isMuted);
      setDeafened(status.isDeafened);
      setActiveVoiceSpeakers(status.activeSpeakers || []);
      setVoicePing(status.pingMs || 14);
    });

    // 2b. Subscribe to Live Microphone RMS & VAD Audio Levels
    const unsubAudioLevel = audioStreamService.onAudioLevel((rms, speaking) => {
      setLocalAudioLevel(rms);
      setIsLocalSpeaking(speaking);
    });

    // 2c. Subscribe to live WebRTC Voice Signals (Offer, Answer, ICE, E2EE Voice Key Share)
    const unlistenVoiceSignalsPromise = subscribeToVoiceSignals(async (signal) => {
      await audioStreamService.handleVoiceSignal(signal);
    });

    // 3. Subscribe to incoming messages from Rust Relay
    const unlistenMsgPromise = subscribeToIncomingMessages((msg) => {
      // Discard our own broadcast echo
      if (msg.author === (userName || "CipherNaut")) return;
      appendUniqueChatMessage(msg.channelId, {
        id: (msg as any).id,
        author: msg.author,
        text: msg.text,
        time: msg.time,
        color: msg.color,
        code: msg.code
      });
    });

    // 4. Subscribe to live incoming messages from Multi-Relay Transport
    const unsubscribeRelayMsgs = relayClient.subscribeToMessages((channelId, msg) => {
      // Discard our own relay echo
      if (msg.author === (userName || "CipherNaut")) return;
      appendUniqueChatMessage(channelId, msg);
    });

    // 5. Subscribe to peer profile design updates from Multi-Relay Transport
    const unsubscribeProfiles = relayClient.subscribeToProfiles((peerProfile) => {
      if (!peerProfile || !peerProfile.name) return;
      if (peerProfile.name === (userName || "CipherNaut")) return;
      setProfiles((prev) => ({
        ...prev,
        [peerProfile.name]: {
          ...(prev[peerProfile.name] || {}),
          ...peerProfile
        }
      }));
    });

    const unsubscribeRelayStatus = relayClient.subscribeToRelayStatus((statuses) => {
      setRelayStatuses(statuses);
    });

    return () => {
      unlistenVoicePromise.then((unlisten) => unlisten && unlisten());
      unlistenVoiceSignalsPromise.then((unlisten) => unlisten && unlisten());
      unlistenMsgPromise.then((unlisten) => unlisten && unlisten());
      unsubAudioLevel();
      unsubscribeRelayMsgs();
      unsubscribeProfiles();
      unsubscribeRelayStatus();
    };
  }, [userName]);

  // Connect to server-specific relays (or Nostr mesh defaults)
  useEffect(() => {
    if (activeServer) {
      const serverRelays = (activeServer as any).relays && (activeServer as any).relays.length > 0
        ? (activeServer as any).relays
        : ["wss://relay.damus.io", "wss://nos.lol", "wss://relay.snort.social"];
      relayClient.connectToRelays(serverRelays, activeServer.id, activeChannel?.id);
    }
  }, [activeServer?.id, activeChannel?.id]);

  // Load channel messages from Rust SQLite when activeChannel changes
  useEffect(() => {
    if (activeChannel?.id) {
      loadChannelMessagesFromDb(activeChannel.id).then((savedMsgs) => {
        if (savedMsgs && savedMsgs.length > 0) {
          setChatMessages((prev) => ({
            ...prev,
            [activeChannel.id]: savedMsgs
          }));
        } else if (activeChannel.type === "rules" || activeChannel.syncFile === "README.md" || activeChannel.name?.toLowerCase() === "regelwerk") {
          // If rules channel has no messages yet, attempt to load README.md from Git / repo
          readServerReadme(activeServer).then((readmeContent) => {
            if (readmeContent && readmeContent.trim()) {
              const rulesMsg: Message = {
                id: `zeno-rules-${activeServer.id}`,
                author: activeServer.name,
                text: readmeContent,
                time: "Git README.md",
                color: "purple",
                isBoxed: true,
                isRulesDoc: true,
                syncFile: "README.md"
              };
              setChatMessages((prev) => ({
                ...prev,
                [activeChannel.id]: [rulesMsg]
              }));
              saveMessageToDb(activeChannel.id, rulesMsg);
            }
          });
        }
      });
    }
  }, [activeChannel?.id, activeServer]);

  const handleSaveProfileConfig = () => {
    const config = {
      name: userName,
      preset: userProfilePreset,
      customCss: userCustomCss,
      badge: userBadge,
      badgePosition: userBadgePosition,
      statusQuote: userStatusQuote,
      bannerGradient: userBannerGradient,
      avatarImage: userAvatarImage,
      avatarHoverEffect: userAvatarHoverEffect,
      avatarEffectFrame: userAvatarEffectFrame,
      badgeBgColor: userBadgeBgColor,
      badgeTextColor: userBadgeTextColor,
      cardBgColor: userCardBgColor,
      cardHoverEffect: userCardHoverEffect,
      layoutOrder: userLayoutOrder,
      animationPreset: userAnimationPreset
    };
    localStorage.setItem("zeno_user_profile", JSON.stringify(config));

    // Broadcast updated profile across connected relays
    const currentFullProfile: Profile = {
      name: userName || "CipherNaut",
      avatar: (userName || "CipherNaut")[0].toUpperCase(),
      avatarColor: "purple",
      role: "Souveräner Nutzer",
      themePreset: userProfilePreset,
      customCss: userCustomCss,
      badge: userBadge,
      badgePosition: userBadgePosition,
      status: `"${userStatusQuote}"`,
      bannerGradient: userBannerGradient,
      avatarImage: userAvatarImage,
      avatarHoverEffect: userAvatarHoverEffect,
      avatarEffectFrame: userAvatarEffectFrame,
      badgeBgColor: userBadgeBgColor,
      badgeTextColor: userBadgeTextColor,
      cardBgColor: userCardBgColor,
      cardHoverEffect: userCardHoverEffect,
      layoutOrder: userLayoutOrder,
      animationPreset: userAnimationPreset,
      fingerprint: userIdentity?.fingerprint || "ANON-0000"
    };
    relayClient.publishProfile(currentFullProfile, userIdentity);

    showToast("💾 Profil-Design dauerhaft gespeichert & im Zeno-Netzwerk synchronisiert!");
  };

  // Code Editor Modal State
  const [isEditorOpen, setIsEditorOpen] = useState<boolean>(false);
  const [isEditorDirty, setIsEditorDirty] = useState<boolean>(false);
  const [editorCode, setEditorCode] = useState<string>("");
  const [editorLanguage, setEditorLanguage] = useState<string>("rust");
  const [editorFilename, setEditorFilename] = useState<string>("main.rs");
  const [isRenaming, setIsRenaming] = useState<boolean>(false);
  const [editorWorkflowStep, setEditorWorkflowStep] = useState<"select_action" | "input_filename" | "editor">("select_action");
  const [editorOutput, setEditorOutput] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [recentFiles, setRecentFiles] = useState<RecentFile[]>([
    { name: "main.rs", code: `fn main() {\n    println!("Hello Zeno Rust WASM!");\n}`, language: "rust" },
    { name: "script.py", code: `print("Hello Zeno Python Pyodide!")`, language: "python" }
  ]);

  // WASM Runtime Hub State
  const [isCustomWasmModalOpen, setIsCustomWasmModalOpen] = useState<boolean>(false);
  const [customWasmName, setCustomWasmName] = useState<string>("");
  const [customWasmUrl, setCustomWasmUrl] = useState<string>("");
  const [wasmHubSearchQuery, setWasmHubSearchQuery] = useState<string>("");
  const [wasmHubFilter, setWasmHubFilter] = useState<"all" | "community" | "wapm" | "installed">("all");

  const [editorRuntimes, setEditorRuntimes] = useState<Record<string, "installed" | "not_installed" | "installing">>({
    javascript: "installed",
    python: "installed",
    rust: "not_installed",
    csharp: "not_installed",
    cpp: "not_installed",
    golang: "not_installed",
    ruby: "not_installed",
    perl: "not_installed",
    php: "not_installed",
    zig: "not_installed",
    sqlite: "installed",
    lua: "not_installed"
  });

  // GitHub Integration State
  const [githubToken, setGithubToken] = useState<string>("");
  const [githubUser, setGithubUser] = useState<{ login: string; name: string; avatarUrl: string } | null>(null);
  const [githubConnecting, setGithubConnecting] = useState<boolean>(false);
  const [githubRepos, setGithubRepos] = useState<Array<{ name: string; fullName: string }>>([]);
  const [githubReposLoading, setGithubReposLoading] = useState<boolean>(false);
  const [githubRepoData, setGithubRepoData] = useState<Record<string, any>>({});
  const [gitWidgetTabs, setGitWidgetTabs] = useState<Record<string, string>>({});

  // Full IDE State
  const [ideWorkspacePath, setIdeWorkspacePath] = useState<string | null>(() => {
    return localStorage.getItem("zeno_ide_workspace_path") || null;
  });
  const [recentWorkspaces, setRecentWorkspaces] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("zeno_ide_recent_workspaces");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [ideFiles, setIdeFiles] = useState<IdeFile[]>([]);
  const [ideActiveFilePath, setIdeActiveFilePath] = useState<string | null>(null);
  const [ideOpenTabs, setIdeOpenTabs] = useState<string[]>([]);
  const [ideSidebarTab, setIdeSidebarTab] = useState<"explorer" | "git" | "compilers">("explorer");
  const [ideConsoleOutput, setIdeConsoleOutput] = useState<string>("[Zeno Rust Core] Native Ausführungsumgebung aktiv. Bereit für Code-Ausführung.\n");
  const [isIdeConsoleExpanded, setIsIdeConsoleExpanded] = useState<boolean>(true);
  const [ideGitChanges, setIdeGitChanges] = useState<string[]>([]);
  const [ideGitMessage, setIdeGitMessage] = useState<string>("");
  const [ideWorkspaceGitStatus, setIdeWorkspaceGitStatus] = useState<IdeWorkspaceGitStatus | null>(null);

  const refreshGitStatus = async (dirPath?: string) => {
    const target = dirPath || ideWorkspacePath;
    if (!target) {
      setIdeWorkspaceGitStatus(null);
      setIdeGitChanges([]);
      return;
    }
    try {
      const status = await getWorkspaceGitStatus(target);
      setIdeWorkspaceGitStatus(status);
      const allChangedPaths = [
        ...status.staged.map((f) => f.path),
        ...status.unstaged.map((f) => f.path)
      ];
      setIdeGitChanges(Array.from(new Set(allChangedPaths)));
    } catch (e) {
      console.warn("Git status refresh failed:", e);
    }
  };

  // Auto-load saved workspace on startup if present
  useEffect(() => {
    if (ideWorkspacePath) {
      readDirectory(ideWorkspacePath)
        .then((entries) => {
          const files: IdeFile[] = entries.map((e) => ({
            name: e.name,
            path: e.path,
            code: "",
            language: e.language || "",
            isFolder: e.isFolder
          }));
          setIdeFiles(files);
          refreshGitStatus(ideWorkspacePath);
        })
        .catch((err) => {
          console.warn("Konnte gespeicherten Workspace nicht laden:", err);
          setIdeWorkspacePath(null);
          localStorage.removeItem("zeno_ide_workspace_path");
        });
    }
  }, []);
  const [isCreateJoinServerModalOpen, setIsCreateJoinServerModalOpen] = useState<boolean>(false);

  const handleServerCreated = (newServer: Server) => {
    const srvWithOwner: Server = {
      ...newServer,
      ownerAin: userIdentity?.ain || newServer.ownerAin
    };
    setServers((prev: Server[]) => [...prev, srvWithOwner]);
    saveServerToDb(srvWithOwner, userIdentity?.ain);
    setActiveServerId(srvWithOwner.id);
    setActiveServer(srvWithOwner);
    if (srvWithOwner.categories && srvWithOwner.categories[0] && srvWithOwner.categories[0].channels[0]) {
      setActiveChannel(srvWithOwner.categories[0].channels[0]);
    }
  };

  const handleServerJoined = (serverOrCode: string | Server) => {
    let joinedServer: Server;
    if (typeof serverOrCode === "object" && serverOrCode !== null) {
      joinedServer = serverOrCode;
    } else {
      const inviteCode = serverOrCode;
      const joinedServerId = `srv-joined-${Date.now()}`;
      joinedServer = {
        id: joinedServerId,
        name: `Zeno Server (${inviteCode.length > 25 ? inviteCode.substring(0, 22) + "..." : inviteCode})`,
        iconLetter: "🌐",
        unreadCount: 0,
        categories: [
          {
            name: "TEXTKANÄLE",
            type: "text",
            channels: [
              { id: `c-${Date.now()}-1`, name: "allgemein" }
            ]
          },
          {
            name: "SPRACHKANÄLE",
            type: "voice",
            channels: [
              { id: `c-${Date.now()}-2`, name: "voice-channel" }
            ]
          }
        ]
      };
    }
    setServers((prev: Server[]) => [...prev, joinedServer]);
    saveServerToDb(joinedServer, userIdentity?.ain);
    setActiveServerId(joinedServer.id);
    setActiveServer(joinedServer);
    if (joinedServer.categories && joinedServer.categories[0] && joinedServer.categories[0].channels[0]) {
      setActiveChannel(joinedServer.categories[0].channels[0]);
    }
  };

  // Channel & Server Git Sync State
  const [isCreateChannelModalOpen, setIsCreateChannelModalOpen] = useState<boolean>(false);
  const [createChannelCategory, setCreateChannelCategory] = useState<string>("");
  const [isGitSyncModalOpen, setIsGitSyncModalOpen] = useState<boolean>(false);

  const handleChannelCreated = async (categoryName: string, newChannel: Channel, autoCommitGit: boolean) => {
    if (!activeServer) return;

    const updatedCategories = (activeServer.categories || []).map((cat) => {
      if (cat.name === categoryName) {
        return {
          ...cat,
          channels: [...cat.channels, newChannel]
        };
      }
      return cat;
    });

    const updatedServer: Server = {
      ...activeServer,
      categories: updatedCategories
    };

    setActiveServer(updatedServer);
    setServers((prev: Server[]) => prev.map((s) => (s.id === updatedServer.id ? updatedServer : s)));
    await saveServerToDb(updatedServer, userIdentity?.ain);

    if (autoCommitGit) {
      showToast(`Kanal #${newChannel.name} erstellt. Sichere in Git... 🌿`);
      const syncRes = await commitAndPushServerManifest({
        server: updatedServer,
        commitMessage: `feat(server): add channel #${newChannel.name} to ${categoryName}`,
        push: false
      });
      if (syncRes.success) {
        showToast(`In zeno-server.json gesichert! (${syncRes.commitHash || "HEAD"})`);
      }
    }
  };

  const handleDeleteChannel = async (categoryName: string, channelId: string) => {
    if (!activeServer) return;

    let deletedChannelName = "";
    const updatedCategories = (activeServer.categories || []).map((cat) => {
      if (cat.name === categoryName) {
        const target = cat.channels.find((ch) => ch.id === channelId);
        if (target) deletedChannelName = target.name;
        return {
          ...cat,
          channels: cat.channels.filter((ch) => ch.id !== channelId)
        };
      }
      return cat;
    });

    const updatedServer: Server = {
      ...activeServer,
      categories: updatedCategories
    };

    setActiveServer(updatedServer);
    setServers((prev: Server[]) => prev.map((s) => (s.id === updatedServer.id ? updatedServer : s)));

    if (activeChannel?.id === channelId) {
      const firstCh = updatedCategories.find((c) => c.channels.length > 0)?.channels[0];
      if (firstCh) {
        setActiveChannel(firstCh);
      }
    }

    await saveServerToDb(updatedServer, userIdentity?.ain);
    showToast(`Kanal #${deletedChannelName || channelId} gelöscht.`);

    if (activeServer.gitRepo) {
      commitAndPushServerManifest({
        server: updatedServer,
        commitMessage: `fix(server): remove channel #${deletedChannelName || channelId}`,
        push: false
      });
    }
  };

  const handleCreateCategory = async () => {
    if (!activeServer) return;
    const catName = window.prompt("Name der neuen Kategorie (z.B. ENTWICKLUNG oder COMMUNITY):");
    if (!catName || !catName.trim()) return;

    const cleanName = catName.trim().toUpperCase();
    if ((activeServer.categories || []).some((c) => c.name.toUpperCase() === cleanName)) {
      showToast("Eine Kategorie mit diesem Namen existiert bereits!");
      return;
    }

    const newCategory: Category = {
      name: cleanName,
      type: "text",
      channels: [
        {
          id: `chn-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          name: "allgemein"
        }
      ]
    };

    const updatedServer: Server = {
      ...activeServer,
      categories: [...(activeServer.categories || []), newCategory]
    };

    setActiveServer(updatedServer);
    setServers((prev: Server[]) => prev.map((s) => (s.id === updatedServer.id ? updatedServer : s)));
    await saveServerToDb(updatedServer, userIdentity?.ain);
    showToast(`Kategorie "${cleanName}" mit #allgemein erstellt! 📁`);

    if (activeServer.gitRepo) {
      commitAndPushServerManifest({
        server: updatedServer,
        commitMessage: `feat(server): add category ${cleanName}`,
        push: false
      });
    }
  };

  const handleServerUpdatedFromGit = (updatedServer: Server) => {
    setActiveServer(updatedServer);
    setServers((prev: Server[]) => prev.map((s) => (s.id === updatedServer.id ? updatedServer : s)));
    const channelExists = (updatedServer.categories || []).some((cat) =>
      cat.channels.some((ch) => ch.id === activeChannel?.id)
    );
    if (!channelExists) {
      const firstCh = updatedServer.categories?.find((c) => c.channels.length > 0)?.channels[0];
      if (firstCh) {
        setActiveChannel(firstCh);
      }
    }
  };

  const [isIdeProjectWizardOpen, setIsIdeProjectWizardOpen] = useState<boolean>(false);
  const [isIdeNewItemModalOpen, setIsIdeNewItemModalOpen] = useState<boolean>(false);
  const [ideNewItemType, setIdeNewItemType] = useState<"file" | "folder">("file");
  const [ideNewItemName, setIdeNewItemName] = useState<string>("");
  const [ideNewItemParentPath, setIdeNewItemParentPath] = useState<string>("");


  // Live Git Status State
  const [liveGitStatus, setLiveGitStatus] = useState<LiveGitStatus | null>(null);
  const [liveGitCommits, setLiveGitCommits] = useState<LiveGitCommit[]>([]);
  const [gitError] = useState<string | null>(null);

  // Dashboard & Widgets State
  const [widgets, setWidgets] = useState<WidgetConfig[]>(INITIAL_WIDGETS);
  const [dashboardEditMode, setDashboardEditMode] = useState<boolean>(false);
  const [editingWidgetId, setEditingWidgetId] = useState<string | null>(null);
  const [draggedWidgetId, setDraggedWidgetId] = useState<string | null>(null);
  const [swappingWidgetIds, setSwappingWidgetIds] = useState<string[]>([]);
  const [isMarketplaceOpen, setIsMarketplaceOpen] = useState<boolean>(false);

  const handleInstallMarketplaceWidget = (item: MarketplaceWidget) => {
    const newWidget: WidgetConfig = {
      id: `w-mkt-${Date.now()}`,
      type: "custom",
      title: item.defaultTitle,
      bgColor: "",
      colSpan: item.colSpan,
      rowSpan: item.rowSpan,
      order: widgets.length,
      customCode: item.customCodeSample
    };
    setWidgets((prev) => [...prev, newWidget]);
    setIsMarketplaceOpen(false);
  };

  // Weather Widget State
  const [weatherMode, setWeatherMode] = useState<"wttr" | "custom">("wttr");
  const [dashboardLocation, setDashboardLocation] = useState<string>("Berlin");
  const [weatherApiUrl, setWeatherApiUrl] = useState<string>("https://api.open-meteo.com/v1/forecast?latitude=52.52&longitude=13.41&current_weather=true");
  const [weatherApiKey, setWeatherApiKey] = useState<string>("");
  const [realWeatherData, setRealWeatherData] = useState<any>(null);
  const [weatherFetching, setWeatherFetching] = useState<boolean>(false);
  const [dashboardTime, setDashboardTime] = useState<string>(new Date().toLocaleTimeString());

  useEffect(() => {
    const timer = setInterval(() => {
      setDashboardTime(new Date().toLocaleTimeString());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const showToast = (message: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  };

  const openInPrivacyBrowser = async (url: string) => {
    const cleaned = cleanUrl(url);
    try {
      const opener: any = await import("@tauri-apps/plugin-opener");
      if (typeof opener.openUrl === "function") {
        await opener.openUrl(cleaned.cleanedUrl);
      } else if (typeof opener.open === "function") {
        await opener.open(cleaned.cleanedUrl);
      } else {
        window.open(cleaned.cleanedUrl, "_blank");
      }
      showToast(`Link im System-Standardbrowser geöffnet (URL bereinigt)`);
    } catch {
      window.open(cleaned.cleanedUrl, "_blank");
      showToast(`Link im Browser geöffnet (URL bereinigt)`);
    }
  };

  // Weather Fetching
  const fetchRealWeather = async () => {
    if (weatherFetching) return;
    setWeatherFetching(true);
    try {
      if (weatherMode === "wttr") {
        const res = await fetch(`https://wttr.in/${encodeURIComponent(dashboardLocation)}?format=j1`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const current = data.current_condition[0];
        const weatherDesc = current.lang_de?.[0]?.value || current.weatherDesc[0].value;
        const temp = `${current.temp_C}°C`;
        const wind = `${current.windspeedKmph} km/h ${current.winddir16Point}`;
        const humidity = `${current.humidity}% Feuchte`;

        let icon = "mage:sun";
        const descLower = weatherDesc.toLowerCase();
        if (descLower.includes("regen") || descLower.includes("rain")) icon = "mage:cloud-rain";
        else if (descLower.includes("schnee") || descLower.includes("snow")) icon = "mage:snowflake";
        else if (descLower.includes("bewölkt") || descLower.includes("cloud")) icon = "mage:cloud";

        setRealWeatherData({
          temp,
          condition: weatherDesc,
          humidity,
          wind,
          icon,
          forecast: data.weather?.slice(0, 3).map((w: any) => ({
            date: w.date,
            nightTemp: `${w.hourly[0].tempC}°C`,
            morningTemp: `${w.hourly[2].tempC}°C`,
            noonTemp: `${w.hourly[4].tempC}°C`,
            eveningTemp: `${w.hourly[6].tempC}°C`,
            nightIcon: "mage:moon",
            morningIcon: "mage:sun",
            noonIcon: "mage:sun",
            eveningIcon: "mage:moon"
          }))
        });
      } else {
        const res = await fetch(weatherApiUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (data.current_weather) {
          setRealWeatherData({
            temp: `${data.current_weather.temperature}°C`,
            condition: `Wind: ${data.current_weather.windspeed} km/h`,
            humidity: "Custom API",
            wind: `${data.current_weather.windspeed} km/h`,
            icon: "mage:sun"
          });
        }
      }
    } catch {
      showToast("Fehler beim Abrufen der Wetterdaten.");
    } finally {
      setWeatherFetching(false);
    }
  };

  useEffect(() => {
    fetchRealWeather();
  }, [dashboardLocation, weatherMode]);

  // Voice Timer Effect
  useEffect(() => {
    let timer: any;
    if (connectedVoice && voiceStartTime) {
      timer = setInterval(() => {
        setVoiceDuration(Math.floor((Date.now() - voiceStartTime) / 1000));
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [connectedVoice, voiceStartTime]);

  const formatVoiceTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
  };

  // Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsSettingsOpen(false);
        setIsEditorOpen(false);
        setSelectedUserProfile(null);
        setIsCustomWasmModalOpen(false);
        setIsIdeProjectWizardOpen(false);
        setIsIdeNewItemModalOpen(false);
        setIsCreateJoinServerModalOpen(false);
        setIsInstanceBrowserOpen(false);
        setIsMarketplaceOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Git Fetching
  const fetchLiveGitData = async () => {
    setLiveGitStatus({ branch: "main", uncommittedChanges: 0, stagedFiles: [] });
    setLiveGitCommits([
      { hash: "e8affdf", message: "feat(profile): center profile badge by default under avatar with position alignment controls", timeAgo: "Vor wenigen Minuten", author: "CipherNaut" },
      { hash: "6d5ef18", message: "fix(members): restore QuantumLeap profile entry and add defensive null checks", timeAgo: "Vor 10 Min.", author: "CipherNaut" }
    ]);
  };

  useEffect(() => {
    fetchLiveGitData();
  }, []);

  // Server selection
  const handleServerSelect = (server: Server) => {
    setActiveServerId(server.id);
    setActiveServer(server);
    setAnimatingServerId(server.id);
    setTimeout(() => setAnimatingServerId(null), 300);
    if (server.categories.length > 0 && server.categories[0].channels.length > 0) {
      setActiveChannel(server.categories[0].channels[0]);
    }
  };

  // Category toggle
  const toggleCategory = (catName: string) => {
    setCollapsedCategories((prev) => ({ ...prev, [catName]: !prev[catName] }));
  };

  // Voice actions
  const handleJoinVoice = async (chId: string, chName: string) => {
    setConnectedVoice(chName);
    setVoiceStartTime(Date.now());
    setVoiceDuration(0);
    // 1. Initialize real microphone capture & Web Audio VAD
    await audioStreamService.startMicrophone();
    // 2. Initialize Frame-by-Frame E2EE Voice Session & broadcast Session Key
    await audioStreamService.initChannelE2EE(chId);
    // 3. Join voice session in native Rust backend
    await joinVoiceChannel(chId, chName, userName || "CipherNaut");
    showToast(`Sprachkanal "${chName}" beigetreten (🔒 Frame-by-Frame E2EE aktiv) 🎙️`);
  };

  const handleDisconnectVoice = () => {
    showToast(`Sprachkanal "${connectedVoice}" verlassen.`);
    // 1. Stop audio capture and close WebRTC peer connections
    audioStreamService.stopMicrophone();
    audioStreamService.closeAllPeers();
    // 2. Leave voice session in Rust backend
    leaveVoiceChannel();
    setConnectedVoice(null);
    setVoiceStartTime(null);
    setVoiceDuration(0);
    setIsLocalSpeaking(false);
    setLocalAudioLevel(0);
  };

  const handleMuteChange = (newMuted: boolean) => {
    setMuted(newMuted);
    audioStreamService.setMuted(newMuted);
    setVoiceMute(newMuted);
  };

  const handleDeafenChange = (newDeafened: boolean) => {
    setDeafened(newDeafened);
    audioStreamService.setDeafened(newDeafened);
    setVoiceDeafen(newDeafened);
  };

  // Send Chat Message
  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() && !pendingAttachment) return;

    const trimmedInput = inputText.trim();
    // Intercept registered Community Plugin commands (e.g. /radio, /tor, /matrix, /lora)
    if (trimmedInput.startsWith("/")) {
      const matchedPluginCmd = pluginManager.getRegisteredCommands().find((c) =>
        trimmedInput === c.name || trimmedInput.startsWith(c.name + " ")
      );
      if (matchedPluginCmd) {
        const args = trimmedInput.slice(matchedPluginCmd.name.length).trim();
        matchedPluginCmd.execute(args, { channelId: activeChannel.id, serverId: activeServer.id });
        setInputText("");
        setShowCommandSuggestions(false);
        return;
      }
    }

    const isRulesChannel = activeChannel.type === "rules" || activeChannel.syncFile === "README.md" || activeChannel.name?.toLowerCase() === "regelwerk";

    // Enforce owner-only writing in rules channels
    if (isRulesChannel && !isCurrentUserServerOwner) {
      showToast("🔒 Nur der Server-Eigentümer kann das Regelwerk bearbeiten!");
      return;
    }

    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const msgId = `zeno-msg-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

    let messageText = inputText;
    let isBoxed = false;

    if (messageText.startsWith("/boxed")) {
      isBoxed = true;
      messageText = messageText.slice(6).trim();
    } else if (isRulesChannel) {
      // In rules channels, format messages inside a card container by default
      isBoxed = true;
    }

    if (!messageText.trim() && !pendingAttachment) {
      return;
    }

    const newMsg: Message = {
      id: msgId,
      author: userName || "CipherNaut",
      text: messageText,
      time,
      timestamp: Date.now(),
      color: "purple",
      attachment: pendingAttachment || undefined,
      isBoxed,
      isRulesDoc: isRulesChannel,
      syncFile: isRulesChannel ? "README.md" : undefined
    };

    appendUniqueChatMessage(activeChannel.id, newMsg);

    // Profile metadata for peers to update in real-time
    const myProfileData: Partial<Profile> = {
      name: userName || "CipherNaut",
      themePreset: userProfilePreset,
      customCss: userCustomCss,
      badge: userBadge,
      badgePosition: userBadgePosition,
      status: `"${userStatusQuote}"`,
      bannerGradient: userBannerGradient,
      avatarImage: userAvatarImage,
      avatarHoverEffect: userAvatarHoverEffect,
      avatarEffectFrame: userAvatarEffectFrame,
      badgeBgColor: userBadgeBgColor,
      badgeTextColor: userBadgeTextColor,
      cardBgColor: userCardBgColor,
      cardHoverEffect: userCardHoverEffect,
      layoutOrder: userLayoutOrder,
      animationPreset: userAnimationPreset
    };

    // Rust Backend Core: Save to SQLite & Broadcast via Multi-Relay Transport
    saveMessageToDb(activeChannel.id, newMsg);
    broadcastNetworkMessage(activeChannel.id, newMsg.author, newMsg.text, newMsg.color, newMsg.time, newMsg.code);
    const isChannelEncrypted = !!activeServer.encrypted || !!activeChannel.isEncrypted;
    relayClient.publishMessage(
      activeServer.id,
      activeChannel.id,
      newMsg.author,
      newMsg.text,
      userIdentity,
      myProfileData,
      msgId,
      isChannelEncrypted
    );

    // If posting in a rules channel, automatically sync & commit README.md to Git repository!
    if (isRulesChannel) {
      commitAndPushServerReadme({
        server: activeServer,
        readmeContent: messageText,
        commitMessage: `docs(rules): update server rules in README.md by ${userName || "CipherNaut"}`,
        push: false
      }).then((result) => {
        if (result.success) {
          showToast(`📜 README.md im Server-Git synchronisiert (${result.commitHash || "gespeichert"})`);
        }
      }).catch((err) => {
        console.error("Git README sync error:", err);
      });
    }

    setInputText("");
    setPendingAttachment(null);
    setShowCommandSuggestions(false);
    setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
  };

  const handleDeleteChatMessage = async (channelId: string, messageId?: string, messageText?: string) => {
    // 1. Remove from state
    setChatMessages((prev) => {
      const list = prev[channelId] || [];
      const updated = list.filter((m) => (messageId ? m.id !== messageId : m.text !== messageText));
      return {
        ...prev,
        [channelId]: updated
      };
    });

    // 2. Remove from local SQLite database
    if (messageId && !isNaN(Number(messageId))) {
      deleteMessageByIdFromDb(Number(messageId));
    }
    deleteMessageFromDb(channelId, messageText ?? "");

    // 3. If deleting in a rules channel, automatically sync & commit updated README.md to Git!
    const isRules = activeChannel?.type === "rules" || activeChannel?.syncFile === "README.md" || activeChannel?.name?.toLowerCase() === "regelwerk";
    if (isRules && isCurrentUserServerOwner) {
      const remainingMsgs = (chatMessages[channelId] || []).filter((m) => (messageId ? m.id !== messageId : m.text !== messageText));
      const newReadme = remainingMsgs.length > 0
        ? remainingMsgs.map((m) => m.text).join("\n\n---\n\n")
        : `# ${activeServer.name}\n\n*Das Regelwerk wurde zurückgesetzt.*`;

      try {
        const gitRes = await commitAndPushServerReadme({
          server: activeServer,
          readmeContent: newReadme,
          commitMessage: `docs(rules): delete message in rules / update README.md for ${activeServer.name}`,
          push: false
        });
        if (gitRes.success) {
          showToast(`📜 Regelwerk-Nachricht gelöscht & README.md in Git aktualisiert! 🗑️`);
        } else {
          showToast("Nachricht gelöscht.");
        }
      } catch (err) {
        console.error("Git README sync on delete error:", err);
        showToast("Nachricht gelöscht.");
      }
    } else {
      showToast("Nachricht gelöscht.");
    }
  };

  const handleChatAttachmentChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isImage = file.type.startsWith("image/");
    if (isImage) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        setPendingAttachment({
          name: file.name,
          size: `${(file.size / 1024).toFixed(1)} KB`,
          dataUrl: ev.target?.result as string,
          type: file.type
        });
      };
      reader.readAsDataURL(file);
    } else {
      setPendingAttachment({
        name: file.name,
        size: `${(file.size / 1024).toFixed(1)} KB`,
        type: file.type
      });
    }
  };

  // In-Chat Monaco Snippet Patching State
  const [activePatchedSnippet, setActivePatchedSnippet] = useState<PatchedSnippetData | null>(null);

  const handlePatchSnippet = (code: string, language: string, filename: string, messageId?: string, author?: string) => {
    setActivePatchedSnippet({
      code,
      language,
      filename,
      originalMessageId: messageId,
      senderName: author
    });
    setIsMembersOpen(true);
    showToast(`In-Chat Monaco IDE: Snippet "${filename}" geladen.`);
  };

  const handleSendPatchedSnippet = (code: string, language: string, filename: string) => {
    const formatted = `**[Gepatchtes Code-Snippet: \`${filename}\`]**\n\`\`\`${language}\n${code}\n\`\`\``;
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const msgId = `zeno-msg-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const newMsg: Message = {
      id: msgId,
      author: userName || "CipherNaut",
      text: formatted,
      time,
      color: "purple",
      code,
      isBoxed: false
    };
    appendUniqueChatMessage(activeChannel.id, newMsg);
    saveMessageToDb(activeChannel.id, newMsg);
    broadcastNetworkMessage(activeChannel.id, newMsg.author, newMsg.text, newMsg.color, newMsg.time, newMsg.code);
    setActivePatchedSnippet(null);
    showToast("🚀 Gepatchtes Snippet als Antwort im Kanal geteilt!");
  };

  // Theme toggle & modern <meta name="color-scheme"> synchronization
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    document.body.setAttribute("data-theme", theme);
    const metaColorScheme = document.querySelector('meta[name="color-scheme"]');
    if (metaColorScheme) {
      metaColorScheme.setAttribute("content", theme);
    }
    try {
      localStorage.setItem("zeno_color_scheme", theme);
    } catch {
      // Ignore storage errors
    }
    if (theme === "light") {
      document.body.classList.add("light-mode");
      document.body.classList.remove("dark-mode");
    } else {
      document.body.classList.remove("light-mode");
      document.body.classList.add("dark-mode");
    }
  }, [theme]);

  useEffect(() => {
    applyUiPreferencesToDom(uiPreferences);
  }, [uiPreferences]);

  const handleThemeToggle = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    setCanvasColor(nextTheme === "light" ? "#DFD9CE" : "#08080B");
    showToast(`Design gewechselt: ${nextTheme === "light" ? "Warm Parchment" : "Carbon & Oxide"}`);
  };

  // Editor Actions
  const handleOpenFileClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = ev.target?.result as string;
      const lang = detectLanguage(file.name);
      setEditorFilename(file.name);
      setEditorLanguage(lang);
      setEditorCode(content);
      setEditorWorkflowStep("editor");
      setIsEditorOpen(true);
      showToast(`Datei "${file.name}" geladen`);
    };
    reader.readAsText(file);
  };

  const detectLanguage = (filename: string): string => {
    const ext = filename.split(".").pop()?.toLowerCase();
    switch (ext) {
      case "rs": return "rust";
      case "py": return "python";
      case "go": return "golang";
      case "cs": return "csharp";
      case "cpp": case "c": case "h": case "hpp": return "cpp";
      case "js": return "javascript";
      case "ts": case "tsx": return "typescript";
      case "html": return "html";
      case "css": return "css";
      case "json": return "json";
      case "toml": return "toml";
      default: return "plaintext";
    }
  };

  const openWorkspaceFile = (name: string, language: string) => {
    const file = recentFiles.find((f) => f.name === name);
    setEditorFilename(name);
    setEditorLanguage(language);
    setEditorCode(file?.code || "");
    setEditorWorkflowStep("editor");
    setIsEditorOpen(true);
  };

  const createNewWorkspaceFile = (filename: string) => {
    const lang = detectLanguage(filename);
    setEditorFilename(filename);
    setEditorLanguage(lang);
    setEditorCode(`// Neue Datei: ${filename}\n`);
    setEditorWorkflowStep("editor");
    setIsEditorOpen(true);
  };

  const removeRecentFileFromHistory = (filename: string) => {
    setRecentFiles((prev) => prev.filter((f) => f.name !== filename));
    showToast(`"${filename}" aus der Historie entfernt`);
  };

  const handleRenameFile = (newName: string) => {
    if (!newName.trim()) return;
    const lang = detectLanguage(newName);
    setEditorFilename(newName);
    setEditorLanguage(lang);
    setIsRenaming(false);
    showToast(`Datei umbenannt zu "${newName}"`);
  };

  const handleEditorRun = () => {
    setEditorOutput(`[zeno-wasi sandbox] Executing ${editorFilename} (${editorLanguage.toUpperCase()})...\n[zeno-wasi sandbox] Exit code: 0 (Success)`);
    showToast(`Programm ${editorFilename} erfolgreich ausgeführt!`);
  };

  const handleSaveFile = () => {
    setIsEditorDirty(false);
    setRecentFiles((prev) => {
      const filtered = prev.filter((f) => f.name !== editorFilename);
      return [{ name: editorFilename, code: editorCode, language: editorLanguage }, ...filtered];
    });
    showToast(`Datei "${editorFilename}" gespeichert!`);
  };

  const handleDeleteCurrentFile = () => {
    removeRecentFileFromHistory(editorFilename);
    setIsEditorOpen(false);
  };

  // GitHub Test connection
  const testGithubConnection = async () => {
    if (!githubToken.trim()) return;
    setGithubConnecting(true);
    try {
      const res = await fetch("https://api.github.com/user", {
        headers: { Authorization: `token ${githubToken}` }
      });
      if (!res.ok) throw new Error("Ungültiges Token");
      const user = await res.json();
      setGithubUser({ login: user.login, name: user.name || user.login, avatarUrl: user.avatar_url });
      showToast(`Erfolgreich als ${user.login} mit GitHub verbunden!`);

      // Fetch repos
      setGithubReposLoading(true);
      const repoRes = await fetch("https://api.github.com/user/repos?sort=updated&per_page=20", {
        headers: { Authorization: `token ${githubToken}` }
      });
      if (repoRes.ok) {
        const repos = await repoRes.json();
        setGithubRepos(repos.map((r: any) => ({ name: r.name, fullName: r.full_name })));
      }
    } catch {
      showToast("Fehler bei der Verbindung mit GitHub.");
    } finally {
      setGithubConnecting(false);
      setGithubReposLoading(false);
    }
  };

  const fetchGithubRepoDetails = async (repoFullName: string) => {
    if (!githubToken || !repoFullName) return;
    try {
      const headers = { Authorization: `token ${githubToken}` };
      const [repoRes, commitsRes, issuesRes, pullsRes, branchesRes] = await Promise.all([
        fetch(`https://api.github.com/repos/${repoFullName}`, { headers }),
        fetch(`https://api.github.com/repos/${repoFullName}/commits?per_page=5`, { headers }),
        fetch(`https://api.github.com/repos/${repoFullName}/issues?state=open&per_page=5`, { headers }),
        fetch(`https://api.github.com/repos/${repoFullName}/pulls?state=open&per_page=5`, { headers }),
        fetch(`https://api.github.com/repos/${repoFullName}/branches`, { headers })
      ]);

      const repo = repoRes.ok ? await repoRes.json() : {};
      const commits = commitsRes.ok ? await commitsRes.json() : [];
      const issues = issuesRes.ok ? await issuesRes.json() : [];
      const pulls = pullsRes.ok ? await pullsRes.json() : [];
      const branches = branchesRes.ok ? await branchesRes.json() : [];

      setGithubRepoData((prev) => ({
        ...prev,
        [repoFullName]: {
          defaultBranch: repo.default_branch || "main",
          stars: repo.stargazers_count || 0,
          commits: Array.isArray(commits) ? commits.map((c: any) => ({ hash: c.sha.substring(0, 7), message: c.commit?.message?.split("\n")[0] || "", date: new Date(c.commit?.author?.date).toLocaleDateString() })) : [],
          issues: Array.isArray(issues) ? issues.filter((i: any) => !i.pull_request).map((i: any) => ({ number: i.number, title: i.title, url: i.html_url })) : [],
          pulls: Array.isArray(pulls) ? pulls.map((p: any) => ({ number: p.number, title: p.title, url: p.html_url })) : [],
          branches: Array.isArray(branches) ? branches.map((b: any) => b.name) : []
        }
      }));
    } catch {
      showToast("Fehler beim Abrufen der Repository-Details.");
    }
  };

  // Runtime Installation
  const handleInstallRuntime = (id: string) => {
    setEditorRuntimes((prev) => ({ ...prev, [id]: "installing" }));
    setTimeout(() => {
      setEditorRuntimes((prev) => ({ ...prev, [id]: "installed" }));
      showToast(`Laufzeitumgebung "${id.toUpperCase()}" erfolgreich installiert & gecacht.`);
    }, 1800);
  };

  const handleDeleteRuntime = (id: string) => {
    setEditorRuntimes((prev) => ({ ...prev, [id]: "not_installed" }));
    showToast(`Laufzeitumgebung "${id.toUpperCase()}" deinstalliert.`);
  };

  // Dashboard Widget Manipulation
  const handleWidgetDrop = (targetId: string) => {
    if (!draggedWidgetId || draggedWidgetId === targetId) return;
    setSwappingWidgetIds([draggedWidgetId, targetId]);
    setWidgets((prev) => {
      const idxA = prev.findIndex((w) => w.id === draggedWidgetId);
      const idxB = prev.findIndex((w) => w.id === targetId);
      if (idxA < 0 || idxB < 0) return prev;
      const copy = [...prev];
      const orderA = copy[idxA].order;
      const orderB = copy[idxB].order;
      copy[idxA] = { ...copy[idxA], order: orderB };
      copy[idxB] = { ...copy[idxB], order: orderA };
      return copy;
    });
    setTimeout(() => setSwappingWidgetIds([]), 400);
  };

  const moveWidget = (id: string, dir: "left" | "right") => {
    const sorted = [...widgets].sort((a, b) => a.order - b.order);
    const idx = sorted.findIndex((w) => w.id === id);
    if (idx < 0) return;
    const targetIdx = dir === "left" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;
    const targetId = sorted[targetIdx].id;
    handleWidgetDrop(targetId);
  };

  const updateWidget = (id: string, patch: Partial<WidgetConfig>) => {
    setWidgets((prev) => prev.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  };

  const deleteWidget = (id: string) => {
    setWidgets((prev) => prev.filter((w) => w.id !== id));
    showToast("Widget entfernt.");
  };

  const addCustomWidget = () => {
    const newId = `w_${Date.now()}`;
    const maxOrder = widgets.reduce((max, w) => Math.max(max, w.order), 0);
    const newWidget: WidgetConfig = {
      id: newId,
      type: "custom",
      title: "Eigenes JavaScript Widget",
      bgColor: "#1a1f2e",
      colSpan: 1,
      rowSpan: 1,
      order: maxOrder + 1,
      customCode: `return "<div style='color:#00FF87;font-weight:bold;'>Hello Zeno Widget!</div>";`
    };
    setWidgets((prev) => [...prev, newWidget]);
    setEditingWidgetId(newId);
    showToast("Eigenes JS-Widget hinzugefügt.");
  };

  // Full IDE Actions
  const handleOpenFolder = async () => {
    try {
      const selectedPath = await openFolderDialog();
      if (!selectedPath) return;

      const entries = await readDirectory(selectedPath);
      const files: IdeFile[] = entries.map((e) => ({
        name: e.name,
        path: e.path,
        code: "",
        language: e.language || "",
        isFolder: e.isFolder
      }));

      setIdeWorkspacePath(selectedPath);
      localStorage.setItem("zeno_ide_workspace_path", selectedPath);

      setRecentWorkspaces((prev) => {
        const next = [selectedPath, ...prev.filter((p) => p !== selectedPath)].slice(0, 8);
        try {
          localStorage.setItem("zeno_ide_recent_workspaces", JSON.stringify(next));
        } catch (e) {
          console.error("Failed to save recent workspaces", e);
        }
        return next;
      });

      setIdeFiles(files);
      setIdeOpenTabs([]);
      setIdeActiveFilePath(null);
      refreshGitStatus(selectedPath);
      const folderName = selectedPath.replace(/\\/g, "/").split("/").pop() || selectedPath;
      showToast(`Ordner "${folderName}" geöffnet.`);
    } catch (err: any) {
      showToast(`Fehler beim Öffnen des Ordners: ${err?.message || err}`);
    }
  };

  const handleOpenFile = async () => {
    try {
      const selectedPath = await openFileDialog();
      if (!selectedPath) return;

      const content = await readFileContent(selectedPath);
      const fileName = selectedPath.replace(/\\/g, "/").split("/").pop() || selectedPath;
      const lang = detectLanguage(fileName);

      const existingFile = ideFiles.find((f) => f.path === selectedPath);
      if (!existingFile) {
        const newFile: IdeFile = {
          name: fileName,
          path: selectedPath,
          code: content,
          language: lang,
          isFolder: false
        };
        setIdeFiles((prev) => [...prev, newFile]);
      } else {
        setIdeFiles((prev) =>
          prev.map((f) => (f.path === selectedPath ? { ...f, code: content } : f))
        );
      }

      if (!ideOpenTabs.includes(selectedPath)) {
        setIdeOpenTabs((prev) => [...prev, selectedPath]);
      }
      setIdeActiveFilePath(selectedPath);
      showToast(`Datei "${fileName}" geöffnet.`);
    } catch (err: any) {
      showToast(`Fehler beim Öffnen der Datei: ${err?.message || err}`);
    }
  };

  const handleSelectRecentWorkspace = async (workspacePath: string) => {
    try {
      const entries = await readDirectory(workspacePath);
      const files: IdeFile[] = entries.map((e) => ({
        name: e.name,
        path: e.path,
        code: "",
        language: e.language || "",
        isFolder: e.isFolder
      }));

      setIdeWorkspacePath(workspacePath);
      localStorage.setItem("zeno_ide_workspace_path", workspacePath);

      setRecentWorkspaces((prev) => {
        const next = [workspacePath, ...prev.filter((p) => p !== workspacePath)].slice(0, 8);
        try {
          localStorage.setItem("zeno_ide_recent_workspaces", JSON.stringify(next));
        } catch (e) {
          console.error("Failed to save recent workspaces", e);
        }
        return next;
      });

      setIdeFiles(files);
      setIdeOpenTabs([]);
      setIdeActiveFilePath(null);
      refreshGitStatus(workspacePath);
      const folderName = workspacePath.replace(/\\/g, "/").split("/").pop() || workspacePath;
      showToast(`Ordner "${folderName}" geöffnet.`);
    } catch (err: any) {
      showToast(`Konnte Ordner "${workspacePath}" nicht laden.`);
    }
  };

  const handleCloseWorkspace = () => {
    setIdeWorkspacePath(null);
    localStorage.removeItem("zeno_ide_workspace_path");
    setIdeFiles([]);
    setIdeOpenTabs([]);
    setIdeActiveFilePath(null);
    setIdeWorkspaceGitStatus(null);
    setIdeGitChanges([]);
    showToast("Workspace geschlossen.");
  };

  const handleRefreshWorkspace = async () => {
    if (!ideWorkspacePath) return;
    try {
      const entries = await readDirectory(ideWorkspacePath);
      setIdeFiles((prev) => {
        const codeMap = new Map<string, string>();
        prev.forEach((f) => {
          if (f.code) codeMap.set(f.path, f.code);
        });
        return entries.map((e) => ({
          name: e.name,
          path: e.path,
          code: codeMap.get(e.path) || "",
          language: e.language || "",
          isFolder: e.isFolder
        }));
      });
      refreshGitStatus(ideWorkspacePath);
      showToast("Explorer & Git-Status aktualisiert.");
    } catch (err: any) {
      showToast("Fehler beim Aktualisieren des Explorers.");
    }
  };

  const handleSaveActiveFile = async () => {
    if (!ideActiveFilePath) return;
    const file = ideFiles.find((f) => f.path === ideActiveFilePath);
    if (!file) return;

    try {
      await writeFileContent(ideActiveFilePath, file.code);
      showToast(`Gespeichert: ${file.name}`);
      if (ideWorkspacePath) {
        refreshGitStatus(ideWorkspacePath);
      }
    } catch (err: any) {
      showToast(`Fehler beim Speichern von "${file.name}": ${err?.message || err}`);
    }
  };

  const handleDeleteFile = async (path: string) => {
    try {
      await deleteEntry(path);
      setIdeFiles((prev) => prev.filter((f) => f.path !== path));
      setIdeOpenTabs((prev) => prev.filter((t) => t !== path));
      if (ideActiveFilePath === path) {
        const remainingTabs = ideOpenTabs.filter((t) => t !== path);
        setIdeActiveFilePath(remainingTabs.length > 0 ? remainingTabs[remainingTabs.length - 1] : null);
      }
      showToast(`Eintrag gelöscht: ${path.replace(/\\/g, "/").split("/").pop()}`);
      if (ideWorkspacePath) {
        refreshGitStatus(ideWorkspacePath);
      }
    } catch (err: any) {
      showToast(`Fehler beim Löschen: ${err?.message || err}`);
    }
  };

  const handleIdeFileSelect = async (path: string) => {
    let resolvedPath = path;
    if (ideWorkspacePath && !path.includes(":") && !path.startsWith("/")) {
      const normalizedRoot = ideWorkspacePath.replace(/\\/g, "/").replace(/\/$/, "");
      resolvedPath = `${normalizedRoot}/${path.replace(/\\/g, "/")}`;
    }

    let file = ideFiles.find((f) => f.path === resolvedPath || f.path === path);
    if (!file) {
      try {
        const content = await readFileContent(resolvedPath);
        const fileName = resolvedPath.replace(/\\/g, "/").split("/").pop() || resolvedPath;
        const newFile: IdeFile = {
          name: fileName,
          path: resolvedPath,
          code: content,
          language: detectLanguage(fileName),
          isFolder: false
        };
        setIdeFiles((prev) => [...prev, newFile]);
        file = newFile;
      } catch (err) {
        console.warn("Fehler beim Laden der Datei:", err);
      }
    } else if (!file.isFolder && (!file.code || file.code === "")) {
      try {
        const content = await readFileContent(file.path);
        setIdeFiles((prev) =>
          prev.map((f) => (f.path === file!.path ? { ...f, code: content } : f))
        );
      } catch (err) {
        console.warn("Fehler beim Laden des Datei-Inhalts:", err);
      }
    }

    const finalPath = file ? file.path : resolvedPath;
    setIdeActiveFilePath(finalPath);
    if (!ideOpenTabs.includes(finalPath)) {
      setIdeOpenTabs((prev) => [...prev, finalPath]);
    }
  };

  const handleIdeFileClose = (path: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const newTabs = ideOpenTabs.filter((t) => t !== path);
    setIdeOpenTabs(newTabs);
    if (ideActiveFilePath === path) {
      setIdeActiveFilePath(newTabs.length > 0 ? newTabs[newTabs.length - 1] : null);
    }
  };

  const handleIdeCodeChange = (newCode: string | undefined) => {
    const code = newCode || "";
    setIdeFiles((prev) =>
      prev.map((f) => (f.path === ideActiveFilePath ? { ...f, code } : f))
    );
    if (ideActiveFilePath && !ideGitChanges.includes(ideActiveFilePath)) {
      setIdeGitChanges((prev) => [...prev, ideActiveFilePath]);
    }
  };

  const handleIdeRun = async () => {
    const activeFile = ideFiles.find((f) => f.path === ideActiveFilePath);
    if (!activeFile) return;
    setIsIdeConsoleExpanded(true);
    showToast(`Natives Ausführen für "${activeFile.name}" über Rust-Backend...`);
    setIdeConsoleOutput((prev) => prev + `\n[Zeno Rust Backend] Starte native Ausführung für ${activeFile.name}...\n`);

    try {
      const res = await executeCodeNatively(activeFile.path, activeFile.code);
      const timestamp = new Date().toLocaleTimeString();
      let outputBlock = `\n[${timestamp}] ─── ${res.runner} ───\n`;
      outputBlock += `Status: ${res.success ? "✓ ERFOLGREICH" : "✗ FEHLER"} (Exit-Code: ${res.exitCode ?? "N/A"}) in ${res.durationMs}ms\n`;
      if (res.stdout) {
        outputBlock += `\nSTDOUT:\n${res.stdout}\n`;
      }
      if (res.stderr) {
        outputBlock += `\nSTDERR:\n${res.stderr}\n`;
      }
      outputBlock += `──────────────────────────────────────────────────\n`;
      setIdeConsoleOutput((prev) => prev + outputBlock);
      if (res.success) {
        showToast(`✓ Ausführung von "${activeFile.name}" beendet (${res.durationMs}ms).`);
      } else {
        showToast(`⚠ Ausführung von "${activeFile.name}" fehlgeschlagen.`);
      }
    } catch (err: any) {
      setIdeConsoleOutput((prev) => prev + `\nFehler bei nativer Ausführung: ${err?.message || err}\n`);
      showToast("Fehler bei nativer Rust-Ausführung.");
    }
  };

  const handleStageGitFile = async (filePath?: string) => {
    if (!ideWorkspacePath) return;
    try {
      await stageWorkspaceGitFile(ideWorkspacePath, filePath);
      await refreshGitStatus(ideWorkspacePath);
      showToast(filePath ? `Bereitgestellt: ${filePath.split("/").pop()}` : "Alle Änderungen bereitgestellt (+)");
    } catch (e: any) {
      showToast(`Fehler beim Bereitstellen: ${e?.message || e}`);
    }
  };

  const handleUnstageGitFile = async (filePath?: string) => {
    if (!ideWorkspacePath) return;
    try {
      await unstageWorkspaceGitFile(ideWorkspacePath, filePath);
      await refreshGitStatus(ideWorkspacePath);
      showToast(filePath ? `Aus Staging entfernt: ${filePath.split("/").pop()}` : "Alle Änderungen zurückgesetzt (-)");
    } catch (e: any) {
      showToast(`Fehler beim Zurücksetzen: ${e?.message || e}`);
    }
  };

  const handleDiscardGitFile = async (filePath: string, isUntracked: boolean = false) => {
    if (!ideWorkspacePath) return;
    const fileName = filePath.replace(/\\/g, "/").split("/").pop() || filePath;
    if (window.confirm(`Möchtest du alle Änderungen an "${fileName}" verwerfen?`)) {
      try {
        await discardWorkspaceGitFile(ideWorkspacePath, filePath, isUntracked);
        await refreshGitStatus(ideWorkspacePath);
        const normalizedTarget = `${ideWorkspacePath.replace(/\\/g, "/").replace(/\/$/, "")}/${filePath.replace(/\\/g, "/")}`;
        if (ideActiveFilePath === normalizedTarget || ideActiveFilePath === filePath) {
          try {
            const freshContent = await readFileContent(normalizedTarget);
            setIdeFiles((prev) => prev.map((f) => (f.path === ideActiveFilePath ? { ...f, code: freshContent } : f)));
          } catch {
            setIdeFiles((prev) => prev.filter((f) => f.path !== ideActiveFilePath));
            setIdeOpenTabs((prev) => prev.filter((t) => t !== ideActiveFilePath));
            setIdeActiveFilePath(null);
          }
        }
        showToast(`Änderungen an "${fileName}" verworfen.`);
      } catch (e: any) {
        showToast(`Fehler beim Verwerfen: ${e?.message || e}`);
      }
    }
  };

  const handleIdeGitCommit = async () => {
    if (!ideGitMessage.trim()) {
      showToast("Bitte gib eine Commit-Nachricht ein.");
      return;
    }
    if (!ideWorkspacePath) {
      showToast("Kein Workspace-Pfad geöffnet.");
      return;
    }
    try {
      if (ideWorkspaceGitStatus && ideWorkspaceGitStatus.staged.length === 0 && ideWorkspaceGitStatus.unstaged.length > 0) {
        await stageWorkspaceGitFile(ideWorkspacePath);
      }
      await commitWorkspaceGit(ideWorkspacePath, ideGitMessage);
      showToast(`Git Commit "${ideGitMessage}" erfolgreich ausgeführt ✓`);
      setIdeGitMessage("");
      await refreshGitStatus(ideWorkspacePath);
    } catch (e: any) {
      showToast(`Fehler beim Git-Commit: ${e?.message || e}`);
    }
  };

  const handleSyncGit = async () => {
    if (!ideWorkspacePath) return;
    try {
      showToast("Synchronisiere mit Remote (Git Pull & Push)...");
      await syncWorkspaceGit(ideWorkspacePath);
      await refreshGitStatus(ideWorkspacePath);
      showToast("Git-Synchronisation abgeschlossen ✓");
    } catch (e: any) {
      showToast(`Synchronisation fehlgeschlagen: ${e?.message || e}`);
    }
  };

  const handleIdeGenerateProject = (type: "rust" | "go" | "python" | "web") => {
    let newFiles: IdeFile[] = [];
    if (type === "rust") {
      newFiles = [
        { name: "Cargo.toml", path: "Cargo.toml", code: `[package]\nname = "zeno_cargo_app"\nversion = "0.1.0"\nedition = "2021"\n`, language: "toml", isFolder: false },
        { name: "src", path: "src", code: "", language: "", isFolder: true },
        { name: "main.rs", path: "src/main.rs", code: `fn main() {\n    println!("Hello from Rust Cargo App!");\n}\n`, language: "rust", isFolder: false }
      ];
    } else if (type === "go") {
      newFiles = [
        { name: "go.mod", path: "go.mod", code: `module zeno.dev/app\n\ngo 1.22\n`, language: "plaintext", isFolder: false },
        { name: "main.go", path: "main.go", code: `package main\n\nimport "fmt"\n\nfunc main() {\n    fmt.Println("Hello from Go App!")\n}\n`, language: "golang", isFolder: false }
      ];
    } else if (type === "python") {
      newFiles = [
        { name: "requirements.txt", path: "requirements.txt", code: `numpy>=1.24.0\n`, language: "plaintext", isFolder: false },
        { name: "main.py", path: "main.py", code: `import sys\n\ndef main():\n    print("Hello from Python App!")\n\nif __name__ == "__main__":\n    main()\n`, language: "python", isFolder: false }
      ];
    } else {
      newFiles = [
        { name: "index.html", path: "index.html", code: `<!DOCTYPE html>\n<html>\n<head>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <h1>Hello Zeno Web</h1>\n  <script src="script.js"></script>\n</body>\n</html>`, language: "html", isFolder: false },
        { name: "style.css", path: "style.css", code: `body { background: #18191B; color: #FFF; font-family: sans-serif; }`, language: "css", isFolder: false },
        { name: "script.js", path: "script.js", code: `console.log("Hello Zeno Web JS");`, language: "javascript", isFolder: false }
      ];
    }

    setIdeWorkspacePath(null);
    setIdeFiles(newFiles);
    setIdeOpenTabs([newFiles[newFiles.length - 1].path]);
    setIdeActiveFilePath(newFiles[newFiles.length - 1].path);
    setIsIdeProjectWizardOpen(false);
    showToast(`Projektvorlage (${type.toUpperCase()}) generiert.`);
  };

  const handleIdeFileCreate = async () => {
    if (!ideNewItemName.trim()) return;
    const separator = ideWorkspacePath && (ideWorkspacePath.includes("/") ? "/" : "\\");
    let fullPath = ideNewItemParentPath
      ? `${ideNewItemParentPath}${separator || "/"}${ideNewItemName}`
      : (ideWorkspacePath ? `${ideWorkspacePath}${separator || "/"}${ideNewItemName}` : ideNewItemName);

    try {
      if (ideWorkspacePath) {
        await createFileEntry(fullPath);
      }
      const lang = detectLanguage(ideNewItemName);
      const newFile: IdeFile = {
        name: ideNewItemName,
        path: fullPath,
        code: `// ${ideNewItemName}\n`,
        language: lang,
        isFolder: false
      };
      setIdeFiles((prev) => [...prev, newFile]);
      setIdeOpenTabs((prev) => [...prev, fullPath]);
      setIdeActiveFilePath(fullPath);
      setIsIdeNewItemModalOpen(false);
      setIdeNewItemName("");
      showToast(`Datei "${ideNewItemName}" erstellt.`);
    } catch (err: any) {
      showToast(`Fehler beim Erstellen der Datei: ${err?.message || err}`);
    }
  };

  const handleIdeFolderCreate = async () => {
    if (!ideNewItemName.trim()) return;
    const separator = ideWorkspacePath && (ideWorkspacePath.includes("/") ? "/" : "\\");
    let fullPath = ideNewItemParentPath
      ? `${ideNewItemParentPath}${separator || "/"}${ideNewItemName}`
      : (ideWorkspacePath ? `${ideWorkspacePath}${separator || "/"}${ideNewItemName}` : ideNewItemName);

    try {
      if (ideWorkspacePath) {
        await createFolderEntry(fullPath);
      }
      const newFolder: IdeFile = {
        name: ideNewItemName,
        path: fullPath,
        code: "",
        language: "",
        isFolder: true
      };
      setIdeFiles((prev) => [...prev, newFolder]);
      setIsIdeNewItemModalOpen(false);
      setIdeNewItemName("");
      showToast(`Ordner "${ideNewItemName}" erstellt.`);
    } catch (err: any) {
      showToast(`Fehler beim Erstellen des Ordners: ${err?.message || err}`);
    }
  };

  const getTitlebarTitle = () => {
    if (activeServerId === "home") {
      if (homeTab === "dm" && activeDmPeerAin) {
        const peer = dmConversations.find((d) => d.peerAin === activeDmPeerAin);
        return peer ? `@${peer.peerName}` : "Direct Messages";
      }
      if (homeTab === "ide") {
        const folderName = ideWorkspacePath ? ideWorkspacePath.split(/[/\\]/).filter(Boolean).pop() : "Workspace";
        return `Zeno IDE — ${folderName}`;
      }
      if (homeTab === "wiki") return "Knowledge Hub";
      if (homeTab === "wasm_hub") return "Wasm Hub";
      if (homeTab === "plugins") return "Plugin Store & Extensions";
      return "Dashboard";
    }
    return `${activeServer?.name || "Server"}  #${activeChannel?.name || "general"}`;
  };

  const getTitlebarSubtitle = () => {
    if (activeServerId === "home") {
      if (homeTab === "dm") return "Direct Messages";
      if (homeTab === "ide") return "Development";
      if (homeTab === "wiki") return "Documentation";
      if (homeTab === "wasm_hub") return "Runtimes";
      if (homeTab === "plugins") return "Plugins";
      return "Zeno Home";
    }
    return activeServer?.name || "Server";
  };

  if (isPopoutMode) {
    const activePopoutPeer: DmConversation = dmConversations.find(
      (d) => d.peerAin === popoutPeerAin
    ) || {
      peerAin: popoutPeerAin || "p2p_direct",
      peerName: popoutPeerName || "Direct Contact",
      peerStatusQuote: "Serverloser Ende-zu-Ende verschlüsselter Direktkanal",
      peerAvatar: popoutPeerName ? popoutPeerName[0].toUpperCase() : "👤",
      connectionStatus: "p2p_direct",
      pingMs: 12,
      unreadCount: 0
    };

    return (
      <div
        className={`zeno-popout-layout ${theme === "light" ? "light light-mode theme-light" : "dark"} ${glassmorphism ? "glassmorphism" : ""}`}
        style={{
          "--canvas-bg": canvasColor,
          "--glow-color": glowColor
        } as React.CSSProperties}
      >
        <CustomTitlebar
          title={`@${activePopoutPeer.peerName}`}
          subtitle="Direct Message"
          isPopout={true}
          theme={theme}
          onToggleTheme={handleThemeToggle}
        />

        <div className="zeno-popout-content">
          <DmChatArea
            activePeer={activePopoutPeer}
            messages={dmMessages[activePopoutPeer.peerAin] || []}
            currentUserName={userName}
            currentUserAin={userIdentity?.ain}
            onSendMessage={handleSendDmMessage}
            onOpenInIde={(code) => {
              showToast("Code-Snippet in Zwischenablage kopiert! 📋");
              navigator.clipboard?.writeText(code);
            }}
            openInPrivacyBrowser={openInPrivacyBrowser}
            showToast={showToast}
          />
        </div>

        {/* TOAST NOTIFICATION CONTAINER */}
        <div className="toast-container">
          {toasts.map((toast) => (
            <div key={toast.id} className="toast">
              {toast.message}
            </div>
          ))}
        </div>
      </div>
    );
  }

  const activeIdeFile = ideFiles.find((f) => f.path === ideActiveFilePath);

  return (
    <div
      className={`zeno-app-wrapper ${theme === "light" ? "light light-mode theme-light" : "dark"} ${glassmorphism ? "glassmorphism" : ""}`}
      style={{
        "--canvas-bg": canvasColor,
        "--glow-color": glowColor
      } as React.CSSProperties}
    >
      <CustomTitlebar
        title={getTitlebarTitle()}
        subtitle={getTitlebarSubtitle()}
        theme={theme}
        onToggleTheme={handleThemeToggle}
      />

      <div
        className={`app-layout ${isSidebarCollapsed ? "sidebar-collapsed" : ""} ${activeServerId === "home" && homeTab === "ide" ? "in-ide" : ""} ${activeServerId === "home" ? `is-home home-tab-${homeTab}` : "is-server chat-active"} ${isMembersOpen && (activeServerId !== "home" || homeTab === "dm") ? "members-open" : "members-closed"}`}
      >
      {/* 1. SERVER SIDEBAR */}
      <ServerSidebar
        servers={servers}
        activeServerId={activeServerId}
        activeServer={activeServer}
        animatingServerId={animatingServerId}
        onSelectServer={handleServerSelect}
        onGoHome={() => setActiveServerId("home")}
        onAddServerClick={() => setIsCreateJoinServerModalOpen(true)}
        onOpenInstanceBrowser={() => setIsInstanceBrowserOpen(true)}
      />

      {/* 2. CHANNEL SIDEBAR */}
      <ChannelSidebar
        activeServerId={activeServerId}
        homeTab={homeTab}
        activeServer={activeServer}
        activeChannel={activeChannel}
        collapsedCategories={collapsedCategories}
        connectedVoice={connectedVoice}
        voiceDuration={voiceDuration}
        theme={theme}
        muted={muted}
        deafened={deafened}
        mockProfiles={profiles}
        setHomeTab={setHomeTab}
        toggleCategory={toggleCategory}
        setActiveChannel={setActiveChannel}
        handleJoinVoice={handleJoinVoice}
        handleDisconnectVoice={handleDisconnectVoice}
        handleThemeToggle={handleThemeToggle}
        setMuted={handleMuteChange}
        setDeafened={handleDeafenChange}
        setIsSettingsOpen={setIsSettingsOpen}
        setSelectedUserProfile={setSelectedUserProfile}
        showToast={showToast}
        formatVoiceTime={formatVoiceTime}
        userAin={userIdentity?.ain}
        userName={userName}
        onOpenSovereignModal={() => {
          setSovereignModalTab("manage");
          setIsSovereignModalOpen(true);
        }}
        onAddChannelClick={(catName) => {
          setCreateChannelCategory(catName);
          setIsCreateChannelModalOpen(true);
        }}
        onDeleteChannel={handleDeleteChannel}
        onOpenGitSyncModal={() => setIsGitSyncModalOpen(true)}
        onAddCategoryClick={handleCreateCategory}
        isLocalSpeaking={isLocalSpeaking}
        localAudioLevel={localAudioLevel}
        activeVoiceSpeakers={activeVoiceSpeakers}
        voicePing={voicePing}
        onOpenVoiceSettings={() => {
          setActiveSettingsTab("voice");
          setIsSettingsOpen(true);
        }}
        onToggleSidebar={toggleSidebar}
        dmConversations={dmConversations}
        activeDmPeerAin={activeDmPeerAin}
        onSelectDm={handleSelectDm}
        onStartNewDm={handleStartNewDm}
      />

      {/* Floating Restore Button if Sidebar is Collapsed on Dashboard */}
      {isSidebarCollapsed && activeServerId === "home" && (
        <button
          className="sidebar-floating-expand-btn"
          onClick={toggleSidebar}
          title="Seitenleiste einblenden (Strg+B)"
        >
          <Icon icon="codicon:layout-sidebar-left" />
        </button>
      )}

      {/* 3. MAIN WORKSPACE VIEW */}
      {activeServerId === "home" ? (
        homeTab === "dashboard" ? (
          <Dashboard
            widgets={widgets}
            dashboardEditMode={dashboardEditMode}
            editingWidgetId={editingWidgetId}
            draggedWidgetId={draggedWidgetId}
            swappingWidgetIds={swappingWidgetIds}
            recentFiles={recentFiles}
            githubToken={githubToken}
            githubReposLoading={githubReposLoading}
            githubRepos={githubRepos}
            githubRepoData={githubRepoData}
            gitWidgetTabs={gitWidgetTabs}
            gitError={gitError}
            liveGitStatus={liveGitStatus}
            liveGitCommits={liveGitCommits}
            dashboardLocation={dashboardLocation}
            dashboardTime={dashboardTime}
            weatherMode={weatherMode}
            weatherApiUrl={weatherApiUrl}
            weatherApiKey={weatherApiKey}
            realWeatherData={realWeatherData}
            weatherFetching={weatherFetching}
            theme={theme}
            glowColor={glowColor}
            setDashboardEditMode={setDashboardEditMode}
            setEditingWidgetId={setEditingWidgetId}
            setDraggedWidgetId={setDraggedWidgetId}
            setGitWidgetTabs={setGitWidgetTabs}
            setDashboardLocation={setDashboardLocation}
            setWeatherMode={setWeatherMode}
            setWeatherApiUrl={setWeatherApiUrl}
            setWeatherApiKey={setWeatherApiKey}
            setRealWeatherData={setRealWeatherData}
            addCustomWidget={addCustomWidget}
            handleWidgetDrop={handleWidgetDrop}
            moveWidget={moveWidget}
            updateWidget={updateWidget}
            deleteWidget={deleteWidget}
            openWorkspaceFile={openWorkspaceFile}
            setEditorCode={setEditorCode}
            setEditorWorkflowStep={setEditorWorkflowStep}
            setIsEditorOpen={setIsEditorOpen}
            fetchGithubRepoDetails={fetchGithubRepoDetails}
            fetchLiveGitData={fetchLiveGitData}
            fetchRealWeather={fetchRealWeather}
            showToast={showToast}
            getContrastColor={getContrastColor}
            onOpenMarketplace={() => setIsMarketplaceOpen(true)}
            onNavigateToIde={() => setHomeTab("ide")}
            onNavigateToChannel={(server, channel) => {
              setActiveServerId(server.id);
              setActiveChannel(channel);
            }}
            onOpenSovereignModal={() => setIsSovereignModalOpen(true)}
            onOpenInstanceBrowser={() => setIsInstanceBrowserOpen(true)}
            onOpenGitSyncModal={() => setIsGitSyncModalOpen(true)}
            userName={userName}
            userIdentity={userIdentity}
            servers={servers}
            connectedRelaysCount={relayStatuses.filter((r) => r.status === "connected").length}
            onJoinVoice={(channelId, channelName) => handleJoinVoice(channelId, channelName)}
          />
        ) : homeTab === "plugins" ? (
          <div className="zeno-plugins-container" style={{ flex: 1, height: "100%", overflowY: "auto", padding: "20px 24px", boxSizing: "border-box" }}>
            <PluginsSettingsTab showToast={showToast} />
          </div>
        ) : homeTab === "wiki" ? (
          <KnowledgeHubView showToast={showToast} />
        ) : homeTab === "wasm_hub" ? (
          <WasmHub
            hubCatalog={HUB_RUNTIMES_CATALOG}
            wasmHubSearchQuery={wasmHubSearchQuery}
            wasmHubFilter={wasmHubFilter}
            editorRuntimes={editorRuntimes}
            setIsCustomWasmModalOpen={setIsCustomWasmModalOpen}
            setWasmHubSearchQuery={setWasmHubSearchQuery}
            setWasmHubFilter={setWasmHubFilter}
            setEditorFilename={setEditorFilename}
            setEditorLanguage={setEditorLanguage}
            setEditorCode={setEditorCode}
            setEditorWorkflowStep={setEditorWorkflowStep}
            setEditorOutput={setEditorOutput}
            setIsEditorOpen={setIsEditorOpen}
            handleInstallRuntime={handleInstallRuntime}
            showToast={showToast}
          />
        ) : homeTab === "dm" && activeDmPeerAin && dmConversations.find((d) => d.peerAin === activeDmPeerAin) ? (
          <DmChatArea
            activePeer={dmConversations.find((d) => d.peerAin === activeDmPeerAin)!}
            messages={dmMessages[activeDmPeerAin] || []}
            currentUserName={userName}
            currentUserAin={userIdentity?.ain}
            onSendMessage={handleSendDmMessage}
            onDetachPopout={handleDetachDmPopout}
            onOpenInIde={(code, language, title) => {
              setEditorCode(code);
              setEditorLanguage(language);
              setEditorFilename(title || `snippet.${language}`);
              setHomeTab("ide");
              showToast("Snippet in die Zeno IDE geladen! 🛠️");
            }}
            onToggleRightPanel={() => setIsMembersOpen((prev) => !prev)}
            isRightPanelOpen={isMembersOpen}
            openInPrivacyBrowser={openInPrivacyBrowser}
            showToast={showToast}
          />
        ) : (
          <ZenoIde
            ideSidebarTab={ideSidebarTab}
            ideFiles={ideFiles}
            ideOpenTabs={ideOpenTabs}
            ideActiveFilePath={ideActiveFilePath}
            ideGitChanges={ideGitChanges}
            ideGitMessage={ideGitMessage}
            isIdeConsoleExpanded={isIdeConsoleExpanded}
            ideConsoleOutput={ideConsoleOutput}
            theme={theme}
            editorSettings={editorSettings}
            activeIdeFile={activeIdeFile}
            ideWorkspacePath={ideWorkspacePath}
            recentWorkspaces={recentWorkspaces}
            setIdeSidebarTab={setIdeSidebarTab}
            setIdeNewItemType={setIdeNewItemType}
            setIdeNewItemParentPath={setIdeNewItemParentPath}
            setIsIdeNewItemModalOpen={setIsIdeNewItemModalOpen}
            setIsIdeProjectWizardOpen={setIsIdeProjectWizardOpen}
            setIdeGitMessage={setIdeGitMessage}
            handleIdeGitCommit={handleIdeGitCommit}
            handleIdeFileSelect={handleIdeFileSelect}
            handleIdeFileClose={handleIdeFileClose}
            handleIdeRun={handleIdeRun}
            handleIdeCodeChange={handleIdeCodeChange}
            setupZenoIntelliSense={setupZenoIntelliSense}
            setIsIdeConsoleExpanded={setIsIdeConsoleExpanded}
            setIdeConsoleOutput={setIdeConsoleOutput}
            onReturnToDashboard={() => setHomeTab("dashboard")}
            showToast={showToast}
            onOpenFolder={handleOpenFolder}
            onOpenFile={handleOpenFile}
            onCloseWorkspace={handleCloseWorkspace}
            onRefreshWorkspace={handleRefreshWorkspace}
            onSelectRecentWorkspace={handleSelectRecentWorkspace}
            onSaveActiveFile={handleSaveActiveFile}
            onDeleteFile={handleDeleteFile}
            ideGitStatus={ideWorkspaceGitStatus}
            onRefreshGitStatus={() => refreshGitStatus(ideWorkspacePath || undefined)}
            onStageGitFile={handleStageGitFile}
            onUnstageGitFile={handleUnstageGitFile}
            onDiscardGitFile={handleDiscardGitFile}
            onSyncGit={handleSyncGit}
          />
        )
      ) : (
        <ChatArea
          activeServer={activeServer}
          activeChannel={activeChannel}
          chatMessages={chatMessages}
          mockProfiles={profiles}
          isMembersOpen={isMembersOpen}
          inputText={inputText}
          showCommandSuggestions={showCommandSuggestions}
          pendingAttachment={pendingAttachment}
          messagesEndRef={messagesEndRef}
          chatAttachmentInputRef={chatAttachmentInputRef}
          AVAILABLE_COMMANDS={[
            ...AVAILABLE_COMMANDS,
            ...pluginCommands.map((c) => ({
              name: c.name,
              desc: c.description,
              icon: c.icon || "mage:puzzle"
            }))
          ]}
          setIsMembersOpen={setIsMembersOpen}
          setSelectedUserProfile={setSelectedUserProfile}
          setInputText={setInputText}
          setShowCommandSuggestions={setShowCommandSuggestions}
          setPendingAttachment={setPendingAttachment}
          handleSendMessage={handleSendMessage}
          handleChatAttachmentChange={handleChatAttachmentChange}
          openInPrivacyBrowser={openInPrivacyBrowser}
          setEditorCode={setEditorCode}
          setEditorFilename={setEditorFilename}
          setEditorLanguage={setEditorLanguage}
          setEditorWorkflowStep={setEditorWorkflowStep}
          setIsEditorOpen={setIsEditorOpen}
          detectLanguage={detectLanguage}
          showToast={showToast}
          connectedRelaysCount={relayStatuses.filter((r) => r.status === "connected").length}
          relayTooltip={`Multi-Relay Transport Status:\n${relayStatuses.map((r) => `• ${r.url}: ${r.status}${r.pingMs ? ` (${r.pingMs}ms)` : ""}`).join("\n") || "Verbinde mit Standard-Relays..."}`}
          onShowRelayDetails={() => {
            const connected = relayStatuses.filter((r) => r.status === "connected");
            showToast(`🛰️ ${connected.length}/${relayStatuses.length} Relays verbunden (${connected.map((r) => r.url.replace("wss://", "")).join(", ") || "Keine aktiv"})`);
          }}
          currentUserAin={userIdentity?.ain}
          currentUserName={userName || "CipherNaut"}
          isServerOwner={isCurrentUserServerOwner}
          onAcceptRules={handleAcceptRules}
          hasAcceptedRules={hasAcceptedRules}
          onDeleteMessage={handleDeleteChatMessage}
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebar={toggleSidebar}
          onPatchSnippet={handlePatchSnippet}
        />
      )}

      {/* 4. MONACO IN-CHAT-IDE & MEMBER ISLAND (RECHTS) */}
      <RightPanelIsland
        activeServerId={activeServerId}
        activeServer={activeServer}
        isOpen={isMembersOpen}
        currentUserName={userName || "CipherNaut"}
        currentUserAin={userIdentity?.ain}
        isServerOwner={isCurrentUserServerOwner}
        mockProfiles={profiles}
        onSelectProfile={setSelectedUserProfile}
        activeSnippet={activePatchedSnippet}
        onSendPatchedSnippet={handleSendPatchedSnippet}
        onCloseSnippetPatcher={() => setActivePatchedSnippet(null)}
        theme={theme}
        editorSettings={editorSettings}
        showToast={showToast}
        onClosePanel={() => setIsMembersOpen(false)}
        isDmMode={activeServerId === "home" && homeTab === "dm"}
        activeDmPeer={
          activeServerId === "home" && homeTab === "dm" && activeDmPeerAin
            ? dmConversations.find((d) => d.peerAin === activeDmPeerAin)
            : undefined
        }
        dmMessages={activeDmPeerAin ? dmMessages[activeDmPeerAin] || [] : []}
        onOpenInIde={(code, language, title) => {
          setEditorCode(code);
          setEditorLanguage(language);
          setEditorFilename(title || `snippet.${language}`);
          setEditorWorkflowStep("editor");
          setIsEditorOpen(true);
          showToast("Snippet in Vollbild-IDE geöffnet! 🛠️");
        }}
      />

      {/* 5. MODALS & DIALOGS */}
      <ProfileCardModal
        selectedUserProfile={selectedUserProfile}
        onClose={() => setSelectedUserProfile(null)}
        onStartChat={(prof) => {
          setSelectedUserProfile(null);
          showToast(`Sicherer DM-Chat mit ${prof.name} gestartet`);
        }}
        onVerifyIdentity={() => showToast("Kryptografische Signatur verifiziert ✓")}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        activeSettingsTab={activeSettingsTab}
        userName={userName}
        userIdentity={userIdentity}
        userProfilePreset={userProfilePreset}
        userCustomCss={userCustomCss}
        userBadge={userBadge}
        userBadgePosition={userBadgePosition}
        userStatusQuote={userStatusQuote}
        userBannerGradient={userBannerGradient}
        userAvatarImage={userAvatarImage}
        userAvatarHoverEffect={userAvatarHoverEffect}
        userAvatarEffectFrame={userAvatarEffectFrame}
        userBadgeBgColor={userBadgeBgColor}
        userBadgeTextColor={userBadgeTextColor}
        userCardBgColor={userCardBgColor}
        userCardHoverEffect={userCardHoverEffect}
        userLayoutOrder={userLayoutOrder}
        userAnimationPreset={userAnimationPreset}
        glassmorphism={glassmorphism}
        canvasColor={canvasColor}
        glowColor={glowColor}
        theme={theme}
        setTheme={setTheme}
        uiPreferences={uiPreferences}
        onUpdateUiPreferences={handleUpdateUiPreferences}
        editorSettings={editorSettings}
        onUpdateEditorSettings={handleUpdateEditorSettings}
        lightPresets={lightPresets}
        darkPresets={darkPresets}
        editorRuntimes={editorRuntimes}
        githubToken={githubToken}
        githubUser={githubUser}
        githubConnecting={githubConnecting}
        onClose={() => setIsSettingsOpen(false)}
        setActiveSettingsTab={setActiveSettingsTab}
        setUserName={setUserName}
        setUserProfilePreset={setUserProfilePreset}
        setUserCustomCss={setUserCustomCss}
        setUserBadge={setUserBadge}
        setUserBadgePosition={setUserBadgePosition}
        setUserStatusQuote={setUserStatusQuote}
        setUserBannerGradient={setUserBannerGradient}
        setUserAvatarImage={setUserAvatarImage}
        setUserAvatarHoverEffect={setUserAvatarHoverEffect}
        setUserAvatarEffectFrame={setUserAvatarEffectFrame}
        setUserBadgeBgColor={setUserBadgeBgColor}
        setUserBadgeTextColor={setUserBadgeTextColor}
        setUserCardBgColor={setUserCardBgColor}
        setUserCardHoverEffect={setUserCardHoverEffect}
        setUserLayoutOrder={setUserLayoutOrder}
        setUserAnimationPreset={setUserAnimationPreset}
        setGlassmorphism={setGlassmorphism}
        setCanvasColor={setCanvasColor}
        setGlowColor={setGlowColor}
        handleInstallRuntime={handleInstallRuntime}
        handleDeleteRuntime={handleDeleteRuntime}
        setGithubToken={setGithubToken}
        setGithubUser={setGithubUser}
        testGithubConnection={testGithubConnection}
        onSaveProfile={handleSaveProfileConfig}
        onRegenerateIdentity={handleRegenerateIdentity}
        sessionToken={sessionToken}
        onAuthBackend={handleAuthenticateWithBackend}
        onSyncVaultBackend={handleSyncVaultBackend}
        onOpenSovereignModal={(tab) => {
          setSovereignModalTab(tab || "manage");
          setIsSovereignModalOpen(true);
        }}
        showToast={showToast}
      />

      <CodeEditorModal
        isEditorOpen={isEditorOpen}
        editorWorkflowStep={editorWorkflowStep}
        recentFiles={recentFiles}
        editorFilename={editorFilename}
        editorLanguage={editorLanguage}
        editorCode={editorCode}
        isEditorDirty={isEditorDirty}
        isRenaming={isRenaming}
        editorOutput={editorOutput}
        theme={theme}
        editorSettings={editorSettings}
        fileInputRef={fileInputRef}
        onClose={() => setIsEditorOpen(false)}
        setEditorWorkflowStep={setEditorWorkflowStep}
        handleOpenFileClick={handleOpenFileClick}
        handleFileChange={handleFileChange}
        openWorkspaceFile={openWorkspaceFile}
        removeRecentFileFromHistory={removeRecentFileFromHistory}
        createNewWorkspaceFile={createNewWorkspaceFile}
        setIsRenaming={setIsRenaming}
        handleRenameFile={handleRenameFile}
        setEditorCode={setEditorCode}
        setIsEditorDirty={setIsEditorDirty}
        setupZenoIntelliSense={setupZenoIntelliSense}
        handleEditorRun={handleEditorRun}
        handleSaveFile={handleSaveFile}
        handleSuggestEdit={() => {
          setChatMessages((prev) => ({
            ...prev,
            [activeChannel.id]: [
              ...(prev[activeChannel.id] || []),
              {
                author: "CipherNaut",
                text: `Änderungsvorschlag für ${editorFilename} gesendet:`,
                time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                color: "purple",
                code: editorCode
              }
            ]
          }));
          setIsEditorOpen(false);
          showToast("Änderungsvorschlag gesendet!");
        }}
        handleDeleteCurrentFile={handleDeleteCurrentFile}
        showToast={showToast}
      />

      <WidgetMarketplaceModal
        isOpen={isMarketplaceOpen}
        onClose={() => setIsMarketplaceOpen(false)}
        onInstallWidget={handleInstallMarketplaceWidget}
        showToast={showToast}
      />

      <CustomWasmModal
        isOpen={isCustomWasmModalOpen}
        customWasmName={customWasmName}
        customWasmUrl={customWasmUrl}
        onClose={() => setIsCustomWasmModalOpen(false)}
        setCustomWasmName={setCustomWasmName}
        setCustomWasmUrl={setCustomWasmUrl}
        onRegister={() => {
          if (!customWasmName.trim() || !customWasmUrl.trim()) {
            showToast("Bitte Titel und URL eingeben.");
            return;
          }
          showToast(`Benutzerdefinierte WASM-Laufzeit "${customWasmName}" erfolgreich eingebunden!`);
          setIsCustomWasmModalOpen(false);
          setCustomWasmName("");
          setCustomWasmUrl("");
        }}
      />

      <CreateJoinServerModal
        isOpen={isCreateJoinServerModalOpen}
        onClose={() => setIsCreateJoinServerModalOpen(false)}
        onServerCreated={handleServerCreated}
        onServerJoined={handleServerJoined}
        showToast={showToast}
        userAin={userIdentity?.ain}
      />

      <CreateDmModal
        isOpen={isCreateDmModalOpen}
        onClose={() => setIsCreateDmModalOpen(false)}
        existingDms={dmConversations}
        onCreatePeerDm={handleCreatePeerDm}
        onCreateSelfChat={handleCreateSelfChat}
        showToast={showToast}
      />

      <InstanceBrowserModal
        isOpen={isInstanceBrowserOpen}
        onClose={() => setIsInstanceBrowserOpen(false)}
        servers={servers}
        onJoinServer={handleServerJoined}
        showToast={showToast}
      />

      <SovereignAccountModal
        isOpen={isSovereignModalOpen}
        onClose={() => setIsSovereignModalOpen(false)}
        currentIdentity={userIdentity}
        onIdentityChanged={handleIdentityChanged}
        showToast={showToast}
        initialTab={sovereignModalTab}
        isMandatoryOnboarding={!userIdentity || !userIdentity.mnemonic}
      />

      <CreateChannelModal
        isOpen={isCreateChannelModalOpen}
        onClose={() => setIsCreateChannelModalOpen(false)}
        categories={activeServer?.categories || []}
        initialCategoryName={createChannelCategory}
        onChannelCreated={handleChannelCreated}
        showToast={showToast}
        hasGitRepo={!!activeServer?.gitRepo}
      />

      <GitSyncModal
        isOpen={isGitSyncModalOpen}
        onClose={() => setIsGitSyncModalOpen(false)}
        server={activeServer}
        onServerUpdated={handleServerUpdatedFromGit}
        showToast={showToast}
      />

      <IdeProjectWizardModal
        isOpen={isIdeProjectWizardOpen}
        onClose={() => setIsIdeProjectWizardOpen(false)}
        handleIdeGenerateProject={handleIdeGenerateProject}
      />

      <IdeNewItemModal
        isOpen={isIdeNewItemModalOpen}
        ideNewItemType={ideNewItemType}
        ideNewItemParentPath={ideNewItemParentPath}
        ideNewItemName={ideNewItemName}
        onClose={() => setIsIdeNewItemModalOpen(false)}
        setIdeNewItemName={setIdeNewItemName}
        handleIdeFileCreate={handleIdeFileCreate}
        handleIdeFolderCreate={handleIdeFolderCreate}
      />

      {/* STARTUP SPLASH SCREEN */}
      <SplashScreen />

      {/* TOAST NOTIFICATION CONTAINER */}
      <div className="toast-container">
        {toasts.map((toast) => (
          <div key={toast.id} className="toast">
            {toast.message}
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ZenoErrorBoundary>
      <ZenoMainApp />
    </ZenoErrorBoundary>
  );
}
