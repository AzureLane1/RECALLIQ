import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  FolderOpen,
  Home,
  Info,
  Layers,
  LogOut,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  UploadCloud,
  XCircle,
} from 'lucide-react';
import type {
  ActivityAttempt,
  ActivitySet,
  ActivityType,
  AppDatabase,
  AppSettings,
  AuthUser,
  ExtractedFigure,
  ItemResult,
  NavRoute,
  StudyMaterial,
  StudyNoteDocument,
} from './types';
import {
  DEFAULT_SETTINGS,
  EMPTY_DB,
  clearDatabase,
  loadDatabase,
  saveDatabase,
} from './lib/storage';
import { api, getStoredToken, setStoredToken } from './lib/api';
import { buildSampleMaterials } from './lib/sampleMaterials';
import { analyzeStudyMaterial } from './lib/analyzer';
import { tryAnalyzeTopicsWithAI } from './lib/aiTopicAnalyzer';
import { getActiveProviderLabel, isAIConfigured } from './lib/aiClient';
import { generateStructuredNotes, tryGenerateAINotes } from './lib/noteMaker';
import {
  generateActivitySet,
  generateMissedItemsFlashcards,
  tryGenerateAIEnhancedQuiz,
} from './lib/activityGenerator';
import {
  buildAttemptFromResults,
  computeAnalytics,
  updateSRSCard,
} from './lib/analytics';
import { AuthView } from './components/AuthView';
import { AdminConsoleView } from './components/AdminConsoleView';
import {
  ActivitiesView,
  DashboardView,
  LibraryView,
  MaterialDetailView,
  UploadView,
} from './components/StudyViews';
import { AnalyticsView, SettingsView } from './components/InsightsViews';
import { ActivityPlayer } from './components/ActivityPlayer';
import { EndReportView } from './components/EndReportView';
import { NotesView } from './components/NotesView';
import {
  CreateActivityModal,
  type CreateActivityPayload,
} from './components/CreateActivityModal';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface ToastMessage {
  id: number;
  text: string;
  tone: 'ok' | 'err' | 'info';
}

export default function App() {
  const [db, setDb] = useState<AppDatabase>(EMPTY_DB);
  const [hydrated, setHydrated] = useState(false);

  // Auth & backend status
  const [backendOnline, setBackendOnline] = useState(false);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [offlineBypass, setOfflineBypass] = useState(false);

  const [route, setRoute] = useState<NavRoute>('dashboard');
  const [activeMaterialId, setActiveMaterialId] = useState<string | null>(null);
  const [activeActivityId, setActiveActivityId] = useState<string | null>(null);
  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(null);
  const [analyticsMaterialFilter, setAnalyticsMaterialFilter] = useState<string>('all');

  const [createModal, setCreateModal] = useState<{
    open: boolean;
    materialId?: string;
    type?: ActivityType;
    topicIds?: string[];
  }>({ open: false });
  const [isCreating, setIsCreating] = useState(false);
  const [isGeneratingNotes, setIsGeneratingNotes] = useState(false);
  const [isAiReanalyzing, setIsAiReanalyzing] = useState(false);

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((text: string, tone: 'ok' | 'err' | 'info' = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const hydrateFromServer = useCallback(async (userHint?: AuthUser) => {
    const boot = await api.bootstrap();
    setCurrentUser(boot.user);
    setOfflineBypass(false);

    // Give brand-new accounts the 3 sample study materials so they can explore immediately
    let materials = boot.materials;
    if (materials.length === 0 && boot.activities.length === 0 && boot.attempts.length === 0) {
      const samples = buildSampleMaterials();
      materials = samples;
      for (const s of samples) {
        api.saveMaterial(s).catch(() => {});
      }
    }

    const mergedSettings: AppSettings = {
      ...DEFAULT_SETTINGS,
      ...(boot.settings ?? {}),
      studentName: boot.settings?.studentName || (userHint?.name ?? boot.user.name),
    };

    const nextDb: AppDatabase = {
      version: 1,
      materials,
      activities: boot.activities,
      attempts: boot.attempts,
      srs: boot.srs ?? {},
      settings: mergedSettings,
    };
    setDb(nextDb);
    void saveDatabase(nextDb);

    if (boot.user.role === 'admin') {
      setRoute('admin');
    } else {
      const params = new URLSearchParams(window.location.search);
      const qRoute = params.get('route');
      if (qRoute === 'upload' || qRoute === 'analytics' || qRoute === 'library' || qRoute === 'activities') {
        setRoute(qRoute);
      } else {
        setRoute('dashboard');
      }
    }
  }, []);

  // Initial startup: check backend health + restore session or offline DB
  useEffect(() => {
    let mounted = true;
    (async () => {
      const local = await loadDatabase();
      if (!mounted) return;

      let isOnline = false;
      try {
        await api.health();
        isOnline = true;
      } catch {
        isOnline = false;
      }
      if (!mounted) return;
      setBackendOnline(isOnline);

      const token = getStoredToken();
      if (isOnline && token) {
        try {
          await hydrateFromServer();
          setHydrated(true);
          return;
        } catch {
          setStoredToken(null);
        }
      }

      if (!isOnline) {
        // Offline / static hosting fallback: keep local app fully usable!
        const isFresh =
          local.materials.length === 0 &&
          local.activities.length === 0 &&
          local.attempts.length === 0 &&
          !localStorage.getItem('recalliq_local_init');
        if (isFresh) {
          const seeded: AppDatabase = { ...local, materials: buildSampleMaterials() };
          localStorage.setItem('recalliq_local_init', '1');
          setDb(seeded);
          void saveDatabase(seeded);
        } else {
          setDb(local);
        }
        setOfflineBypass(true);
      } else {
        setDb(local);
      }
      setHydrated(true);
    })();
    return () => {
      mounted = false;
    };
  }, [hydrateFromServer]);

  // Persist local cache whenever db changes
  useEffect(() => {
    if (!hydrated) return;
    void saveDatabase(db);
  }, [db, hydrated]);

  // Apply theme & reduced motion on :root
  useEffect(() => {
    const root = document.documentElement;
    if (db.settings.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', db.settings.theme);

    if (db.settings.reduceMotionOverride) root.setAttribute('data-reduce-motion', 'true');
    else root.removeAttribute('data-reduce-motion');
  }, [db.settings.theme, db.settings.reduceMotionOverride]);

  // PWA install prompt
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res.outcome === 'accepted') notify('RecallIQ installed!', 'ok');
    setInstallPrompt(null);
  };

  const handleAuthenticated = async (user: AuthUser) => {
    setHydrated(false);
    try {
      await hydrateFromServer(user);
      notify(`Welcome, ${user.name}!`, 'ok');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load account.', 'err');
    } finally {
      setHydrated(true);
    }
  };

  const handleContinueOffline = () => {
    if (db.materials.length === 0 && !localStorage.getItem('recalliq_local_init')) {
      const seeded: AppDatabase = { ...db, materials: buildSampleMaterials() };
      localStorage.setItem('recalliq_local_init', '1');
      setDb(seeded);
    }
    setOfflineBypass(true);
    setRoute('dashboard');
  };

  const handleSignOut = async () => {
    if (currentUser && backendOnline) {
      await api.logout().catch(() => {});
    }
    setStoredToken(null);
    setCurrentUser(null);
    setOfflineBypass(false);
    setActiveMaterialId(null);
    setActiveActivityId(null);
    setActiveAttemptId(null);
    setRoute('dashboard');
    notify('Signed out.', 'info');
  };

  const handleSyncLocalToServer = async () => {
    if (!currentUser || !backendOnline) return;
    try {
      const res = await api.syncImport({
        materials: db.materials,
        activities: db.activities,
        attempts: db.attempts,
        srs: db.srs,
      });
      notify(
        `Synced ${res.imported.materials} files, ${res.imported.activities} activities, ${res.imported.attempts} runs!`,
        'ok'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Sync failed.', 'err');
    }
  };

  const analytics = useMemo(
    () => computeAnalytics(db.materials, db.activities, db.attempts),
    [db.materials, db.activities, db.attempts]
  );

  const activeMaterial = db.materials.find((m) => m.id === activeMaterialId) ?? null;
  const activeActivity = db.activities.find((a) => a.id === activeActivityId) ?? null;
  const activeAttempt = db.attempts.find((a) => a.id === activeAttemptId) ?? null;

  const navigate = (nextRoute: NavRoute) => {
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const addAndLaunchActivity = useCallback(
    (activity: ActivitySet) => {
      setDb((prev) => ({
        ...prev,
        activities: [activity, ...prev.activities],
      }));
      if (currentUser && backendOnline) {
        api.saveActivity(activity).catch(() => {});
      }
      setActiveActivityId(activity.id);
      setActiveMaterialId(activity.materialId);
      setRoute('play');
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [currentUser, backendOnline]
  );

  const handleReanalyzeWithAI = useCallback(
    async (materialId: string, materialOverride?: StudyMaterial) => {
      const target = materialOverride ?? db.materials.find((m) => m.id === materialId);
      if (!target || !target.rawText) return;
      if (!isAIConfigured(db.settings)) {
        notify(
          'Configure an AI provider (Gemini, Groq, OpenRouter, OpenAI, or FreeLLMAPI) in Settings → AI Integration first.',
          'info'
        );
        navigate('settings');
        return;
      }
      setIsAiReanalyzing(true);
      try {
        const result = await tryAnalyzeTopicsWithAI(target, db.settings);
        if (!result.material) {
          notify(result.error || 'AI topic analysis failed. Using local topics.', 'err');
          return;
        }
        const updated = result.material;
        setDb((prev) => ({
          ...prev,
          materials: prev.materials.map((m) => (m.id === materialId ? updated : m)),
        }));
        if (currentUser && backendOnline) {
          try {
            await api.saveMaterial(updated);
          } catch (err) {
            notify(
              `AI topics applied locally, but server save failed: ${err instanceof Error ? err.message : 'unknown error'}`,
              'err'
            );
            return;
          }
        }
        notify(
          `AI grouped "${updated.title}" into ${updated.topics.length} main topics (${getActiveProviderLabel(db.settings)}: ${db.settings.aiModel || 'auto'})!`,
          'ok'
        );
      } finally {
        setIsAiReanalyzing(false);
      }
    },
    [db.materials, db.settings, currentUser, backendOnline, notify]
  );

  const handleMaterialCreated = (material: StudyMaterial) => {
    setDb((prev) => ({
      ...prev,
      materials: [material, ...prev.materials],
    }));
    if (currentUser && backendOnline) {
      api.saveMaterial(material).catch(() => {});
    }
    setActiveMaterialId(material.id);
    navigate('material');
    if (isAIConfigured(db.settings)) {
      void handleReanalyzeWithAI(material.id, material);
    }
  };

  const handleLoadSamples = () => {
    const samples = buildSampleMaterials();
    setDb((prev) => {
      const existingIds = new Set(prev.materials.map((m) => m.id));
      const newOnes = samples.filter((s) => !existingIds.has(s.id));
      if (newOnes.length === 0) {
        notify('Sample packs are already in your library!', 'info');
        return prev;
      }
      if (currentUser && backendOnline) {
        for (const s of newOnes) api.saveMaterial(s).catch(() => {});
      }
      notify(`Added ${newOnes.length} sample study pack${newOnes.length > 1 ? 's' : ''}!`, 'ok');
      return { ...prev, materials: [...newOnes, ...prev.materials] };
    });
    navigate('library');
  };

  const handleDeleteMaterial = (materialId: string) => {
    setDb((prev) => ({
      ...prev,
      materials: prev.materials.filter((m) => m.id !== materialId),
      activities: prev.activities.filter((a) => a.materialId !== materialId),
      attempts: prev.attempts.filter((a) => a.materialId !== materialId),
    }));
    if (currentUser && backendOnline) {
      api.deleteMaterial(materialId).catch(() => {});
    }
    if (activeMaterialId === materialId) {
      setActiveMaterialId(null);
      navigate('library');
    }
    notify('Study material deleted.', 'info');
  };

  const handleReanalyzeMaterial = useCallback(
    async (materialId: string) => {
      const target = db.materials.find((m) => m.id === materialId);
      if (!target || !target.rawText) return;
      const reanalyzed = analyzeStudyMaterial({
        id: target.id,
        title: target.title,
        fileName: target.fileName,
        fileType: target.fileType,
        fileSizeBytes: target.fileSizeBytes,
        pageOrSlideCount: target.pageOrSlideCount,
        text: target.rawText,
        figures: target.figures ?? [],
        isSample: target.isSample,
      });
      const updated: StudyMaterial = {
        ...reanalyzed,
        createdAt: target.createdAt,
        reviewedTopicIds: [],
        notes: undefined, // Rebuild notes cleanly on next open with new chapter IDs
      };
      setDb((prev) => ({
        ...prev,
        materials: prev.materials.map((m) => (m.id === materialId ? updated : m)),
      }));
      if (currentUser && backendOnline) {
        try {
          await api.saveMaterial(updated);
        } catch (err) {
          notify(
            `Topics updated locally, but saving to server failed: ${err instanceof Error ? err.message : 'unknown error'}`,
            'err'
          );
          return;
        }
      }
      notify(
        `Re-analyzed "${updated.title}" into ${updated.topics.length} clean ${updated.topics.some((t) => /^chapter\s+\d+/i.test(t.title)) ? 'chapters' : 'topics'}!`,
        'ok'
      );
    },
    [db.materials, currentUser, backendOnline, notify]
  );

  const saveMaterialUpdate = useCallback(
    (materialId: string, updater: (m: StudyMaterial) => StudyMaterial) => {
      setDb((prev) => {
        const nextMaterials = prev.materials.map((m) =>
          m.id === materialId ? updater(m) : m
        );
        const changed = nextMaterials.find((m) => m.id === materialId);
        if (changed && currentUser && backendOnline) {
          api.saveMaterial(changed).catch(() => {});
        }
        return { ...prev, materials: nextMaterials };
      });
    },
    [currentUser, backendOnline]
  );

  const handleOpenNotes = useCallback(
    (materialId: string) => {
      const mat = db.materials.find((m) => m.id === materialId);
      if (!mat) return;
      if (!mat.notes || mat.notes.sections.length !== mat.topics.length) {
        const generated = generateStructuredNotes(mat);
        saveMaterialUpdate(materialId, (m) => ({
          ...m,
          notes: generated,
          updatedAt: Date.now(),
        }));
      }
      setActiveMaterialId(materialId);
      navigate('notes');
    },
    [db.materials, saveMaterialUpdate]
  );

  const handleRegenerateNotes = useCallback(
    async (materialId: string, useAi: boolean) => {
      const mat = db.materials.find((m) => m.id === materialId);
      if (!mat) return;
      setIsGeneratingNotes(true);
      try {
        let nextNotes: StudyNoteDocument | null = null;
        if (useAi) {
          nextNotes = await tryGenerateAINotes(mat, db.settings);
          if (!nextNotes) notify('AI endpoint unavailable — generated locally instead.', 'info');
        }
        if (!nextNotes) nextNotes = generateStructuredNotes(mat);
        saveMaterialUpdate(materialId, (m) => ({
          ...m,
          notes: nextNotes!,
          updatedAt: Date.now(),
        }));
        notify(
          nextNotes.origin === 'ai_enhanced'
            ? 'Refined notes with AI!'
            : 'Rebuilt clean structured study notes!',
          'ok'
        );
      } finally {
        setIsGeneratingNotes(false);
      }
    },
    [db.materials, db.settings, saveMaterialUpdate, notify]
  );

  const handleAttachFigures = useCallback(
    (materialId: string, figures: ExtractedFigure[]) => {
      saveMaterialUpdate(materialId, (m) => {
        const updatedMat: StudyMaterial = {
          ...m,
          figures,
          updatedAt: Date.now(),
        };
        const rebuiltNotes = generateStructuredNotes(updatedMat);
        return { ...updatedMat, notes: rebuiltNotes };
      });
    },
    [saveMaterialUpdate]
  );

  const handleRemoveFigure = useCallback(
    (materialId: string, figureId: string) => {
      saveMaterialUpdate(materialId, (m) => ({
        ...m,
        figures: (m.figures ?? []).filter((f) => f.id !== figureId),
        notes: m.notes
          ? {
              ...m.notes,
              updatedAt: Date.now(),
              sections: m.notes.sections.map((s) => ({
                ...s,
                figureIds: s.figureIds.filter((id) => id !== figureId),
              })),
            }
          : undefined,
        updatedAt: Date.now(),
      }));
    },
    [saveMaterialUpdate]
  );

  const handleUpdateFigureCaption = useCallback(
    (materialId: string, figureId: string, caption: string) => {
      saveMaterialUpdate(materialId, (m) => ({
        ...m,
        figures: (m.figures ?? []).map((f) =>
          f.id === figureId ? { ...f, caption } : f
        ),
        updatedAt: Date.now(),
      }));
    },
    [saveMaterialUpdate]
  );

  const handleRenameTopic = (materialId: string, topicId: string, newTitle: string) => {
    setDb((prev) => {
      const updatedMaterials = prev.materials.map((m) =>
        m.id !== materialId
          ? m
          : {
              ...m,
              updatedAt: Date.now(),
              topics: m.topics.map((t) => (t.id === topicId ? { ...t, title: newTitle } : t)),
            }
      );
      const changed = updatedMaterials.find((m) => m.id === materialId);
      if (changed && currentUser && backendOnline) {
        api.saveMaterial(changed).catch(() => {});
      }
      return { ...prev, materials: updatedMaterials };
    });
    notify(`Renamed topic to "${newTitle}".`, 'ok');
  };

  const handleToggleTopicReviewed = (materialId: string, topicId: string) => {
    setDb((prev) => {
      const updatedMaterials = prev.materials.map((m) => {
        if (m.id !== materialId) return m;
        const exists = m.reviewedTopicIds.includes(topicId);
        return {
          ...m,
          reviewedTopicIds: exists
            ? m.reviewedTopicIds.filter((id) => id !== topicId)
            : [...m.reviewedTopicIds, topicId],
        };
      });
      const changed = updatedMaterials.find((m) => m.id === materialId);
      if (changed && currentUser && backendOnline) {
        api.saveMaterial(changed).catch(() => {});
      }
      return { ...prev, materials: updatedMaterials };
    });
  };

  const getRecentSourceTerms = useCallback(
    (materialId: string): string[] => {
      const seen = new Set<string>();
      const recentActs = db.activities
        .filter((a) => a.materialId === materialId)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 2);
      for (const act of recentActs) {
        for (const it of act.items) {
          if ('sourceTerm' in it && it.sourceTerm) seen.add(it.sourceTerm);
        }
      }
      return Array.from(seen);
    },
    [db.activities]
  );

  const handleCreateActivityFromModal = async (payload: CreateActivityPayload) => {
    setIsCreating(true);
    try {
      let created: ActivitySet | null = null;
      if (payload.useAi && payload.type === 'quiz') {
        created = await tryGenerateAIEnhancedQuiz(
          payload.material,
          payload.topicIds,
          payload.itemCount,
          db.settings,
          payload.academicLevel
        );
        if (!created) notify('AI endpoint unavailable — created locally instead.', 'info');
      }
      if (!created) {
        created = generateActivitySet({
          material: payload.material,
          type: payload.type,
          topicIds: payload.topicIds,
          itemCount: payload.itemCount,
          difficultyFilter: payload.difficultyFilter,
          academicLevel: payload.academicLevel,
          excludeSourceTerms: getRecentSourceTerms(payload.material.id),
          timerMinutes: payload.timerMinutes,
          title: payload.title,
          origin: 'manual',
        });
      }
      setCreateModal({ open: false });
      addAndLaunchActivity(created);
      notify(`Saved "${created.title}" to Analytics & Activities!`, 'ok');
    } finally {
      setIsCreating(false);
    }
  };

  const handleQuickCreateActivity = (
    material: StudyMaterial,
    type: ActivityType,
    topicIds?: string[],
    origin: ActivitySet['origin'] = 'manual',
    title?: string
  ) => {
    const act = generateActivitySet({
      material,
      type,
      topicIds,
      itemCount: type === 'matching' ? 8 : 10,
      excludeSourceTerms: getRecentSourceTerms(material.id),
      origin,
      title,
    });
    addAndLaunchActivity(act);
    notify(`Saved "${act.title}" to Analytics!`, 'ok');
  };

  const handleDrillWeakAcrossAll = () => {
    const weak = analytics.weakTopics;
    if (weak.length > 0) {
      const targetMatId = weak[0].materialId;
      const mat = db.materials.find((m) => m.id === targetMatId);
      if (mat) {
        const weakIds = weak.filter((w) => w.materialId === targetMatId).map((w) => w.topicId);
        handleQuickCreateActivity(
          mat,
          'quiz',
          weakIds,
          'weak_spot_drill',
          `Weak-Spot Drill — ${mat.title}`
        );
        return;
      }
    }
    if (db.materials[0]) handleQuickCreateActivity(db.materials[0], 'quiz');
  };

  const handleCompleteActivity = (activity: ActivitySet, results: ItemResult[], startedAt: number) => {
    const attempt = buildAttemptFromResults({ activity, startedAt, itemResults: results });

    setDb((prev) => {
      const updatedActivities = prev.activities.map((a) => {
        if (a.id !== activity.id) return a;
        const best = Math.max(a.bestAccuracy ?? 0, attempt.accuracy);
        return {
          ...a,
          attemptCount: a.attemptCount + 1,
          bestAccuracy: best,
          lastAccuracy: attempt.accuracy,
          lastAttemptAt: attempt.completedAt,
          updatedAt: attempt.completedAt,
          status: 'completed' as const,
        };
      });
      return {
        ...prev,
        attempts: [attempt, ...prev.attempts],
        activities: updatedActivities,
      };
    });

    if (currentUser && backendOnline) {
      api.saveAttempt(attempt).catch(() => {});
    }

    setActiveAttemptId(attempt.id);
    setActiveActivityId(activity.id);
    setActiveMaterialId(activity.materialId);
    setRoute('report');
    window.scrollTo({ top: 0, behavior: 'auto' });
    notify(`Session saved! ${attempt.accuracy}% accuracy (+${attempt.xpEarned} XP)`, 'ok');
  };

  const handleSrsRate = (itemKey: string, rating: 'again' | 'hard' | 'good' | 'easy') => {
    setDb((prev) => {
      const nextCard = updateSRSCard(prev.srs[itemKey], itemKey, rating);
      if (currentUser && backendOnline) {
        api.saveSrs(nextCard).catch(() => {});
      }
      return {
        ...prev,
        srs: { ...prev.srs, [itemKey]: nextCard },
      };
    });
  };

  const handleCreateMissedFlashcards = (attempt: ActivityAttempt, missed: ItemResult[]) => {
    const mat = db.materials.find((m) => m.id === attempt.materialId);
    if (!mat || missed.length === 0) return;
    const deck = generateMissedItemsFlashcards(mat, missed, attempt.activityTitle);
    addAndLaunchActivity(deck);
    notify(`Created ${deck.itemCount}-card review deck from missed items!`, 'ok');
  };

  const handleDeleteActivity = (id: string) => {
    setDb((prev) => ({
      ...prev,
      activities: prev.activities.filter((a) => a.id !== id),
    }));
    if (currentUser && backendOnline) {
      api.deleteActivity(id).catch(() => {});
    }
    notify('Activity removed (past attempt stats remain saved).', 'info');
  };

  const handleUpdateSettings = (patch: Partial<AppSettings>) => {
    setDb((prev) => {
      const nextSettings = { ...prev.settings, ...patch };
      if (currentUser && backendOnline) {
        api.saveSettings(nextSettings).catch(() => {});
      }
      return { ...prev, settings: nextSettings };
    });
  };

  const handleToggleQuickTheme = () => {
    const currentIsDark =
      db.settings.theme === 'dark' ||
      (db.settings.theme === 'system' &&
        window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    handleUpdateSettings({ theme: currentIsDark ? 'light' : 'dark' });
  };

  const handleResetDb = () => {
    void clearDatabase();
    localStorage.setItem('recalliq_local_init', '1');
    setDb(structuredClone(EMPTY_DB));
    setActiveMaterialId(null);
    setActiveActivityId(null);
    setActiveAttemptId(null);
    navigate('dashboard');
    notify('Local cache cleared.', 'info');
  };

  // Show loading screen during startup check
  if (!hydrated) {
    return (
      <div style={{ minBlockSize: '100dvh', display: 'grid', placeItems: 'center', background: 'var(--bg-canvas)' }}>
        <div className="stack-sm" style={{ alignItems: 'center' }}>
          <img src="./icon.svg" alt="RecallIQ" width={48} height={48} style={{ borderRadius: '0.85rem' }} />
          <p className="text-secondary text-sm">Loading RecallIQ…</p>
        </div>
      </div>
    );
  }

  // Show Auth screen when backend is online and user hasn't signed in or chosen offline mode
  if (!currentUser && !offlineBypass) {
    return (
      <AuthView
        backendOnline={backendOnline}
        onAuthenticated={(u) => void handleAuthenticated(u)}
        onContinueOffline={handleContinueOffline}
      />
    );
  }

  const isAdmin = currentUser?.role === 'admin';

  const navItems: { id: NavRoute; label: string; shortLabel: string; icon: typeof Home; badge?: number }[] = [
    ...(isAdmin
      ? [{ id: 'admin' as NavRoute, label: 'Admin Console', shortLabel: 'Admin', icon: ShieldCheck }]
      : []),
    { id: 'dashboard', label: 'Home', shortLabel: 'Home', icon: Home },
    { id: 'upload', label: 'Upload & Analyze', shortLabel: 'Upload', icon: UploadCloud },
    { id: 'library', label: 'Study Library', shortLabel: 'Library', icon: FolderOpen },
    { id: 'activities', label: 'Saved Activities', shortLabel: 'Activities', icon: Layers },
    {
      id: 'analytics',
      label: 'Analytics',
      shortLabel: 'Analytics',
      icon: BarChart3,
      badge: analytics.weakTopics.length > 0 ? analytics.weakTopics.length : undefined,
    },
  ];

  // Bottom nav keeps max 5 crisp thumb targets on Android
  const mobileNavItems = isAdmin
    ? navItems.filter((n) => ['admin', 'dashboard', 'upload', 'activities', 'analytics'].includes(n.id))
    : navItems.slice(0, 5);

  const isNavActive = (id: NavRoute) => {
    if (route === id) return true;
    if (id === 'library' && route === 'material') return true;
    if (id === 'activities' && route === 'play') return true;
    if (id === 'analytics' && route === 'report') return true;
    return false;
  };

  const isDarkUi =
    db.settings.theme === 'dark' ||
    (db.settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  const dailyPct = Math.min(
    100,
    Math.round((analytics.todayCompletedCount / Math.max(1, db.settings.dailyGoalActivities)) * 100)
  );

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside className="sidebar" aria-label="Primary navigation">
        <div className="brand">
          <img src="./icon.svg" alt="" className="brand-mark" width={38} height={38} />
          <div>
            <div className="brand-name">RecallIQ</div>
            <div className="brand-tag">
              {currentUser ? `${currentUser.role === 'admin' ? 'Admin' : 'Student'} Portal` : 'Offline Studio'}
            </div>
          </div>
        </div>

        <nav className="nav-list">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.id);
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${active ? 'is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  if (item.id === 'analytics') setAnalyticsMaterialFilter('all');
                  navigate(item.id);
                }}
              >
                <Icon size={19} aria-hidden="true" />
                <span>{item.label}</span>
                {item.badge ? <span className="nav-badge">{item.badge}</span> : null}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="goal-mini">
            <div className="goal-mini-row">
              <span>{currentUser ? currentUser.name : 'Daily Goal'}</span>
              <span className="tabular text-accent">
                {analytics.todayCompletedCount}/{db.settings.dailyGoalActivities}
              </span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ inlineSize: `${dailyPct}%` }} />
            </div>
            <span className="text-xs text-muted">
              {analytics.totalAttempts} runs • {analytics.totalXp} XP
            </span>
          </div>

          <button
            type="button"
            className={`nav-item ${route === 'settings' ? 'is-active' : ''}`}
            onClick={() => navigate('settings')}
          >
            <Settings size={18} aria-hidden="true" />
            <span>Settings & App</span>
          </button>

          <button type="button" className="nav-item" onClick={handleToggleQuickTheme}>
            {isDarkUi ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            <span>{isDarkUi ? 'Light Mode' : 'Dark Mode'}</span>
          </button>

          <button type="button" className="nav-item" onClick={() => void handleSignOut()}>
            <LogOut size={18} aria-hidden="true" />
            <span>{currentUser ? 'Sign Out' : 'Sign In'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="main-area">
        <header className="mobile-topbar">
          <div className="row" style={{ gap: '0.55rem' }}>
            <img src="./icon.svg" alt="" className="brand-mark" style={{ inlineSize: '2rem', blockSize: '2rem' }} />
            <span className="brand-name" style={{ fontSize: '1.05rem' }}>RecallIQ</span>
            {isAdmin ? <span className="badge badge-accent">Admin</span> : null}
          </div>
          <div className="row" style={{ gap: '0.2rem' }}>
            <button
              type="button"
              className="icon-btn"
              onClick={handleToggleQuickTheme}
              aria-label={isDarkUi ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDarkUi ? <Sun size={19} /> : <Moon size={19} />}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => navigate('settings')}
              aria-label="Settings"
            >
              <Settings size={19} />
            </button>
          </div>
        </header>

        <main id="main-content" className="page-container">
          {route === 'admin' && isAdmin && currentUser ? (
            <AdminConsoleView currentUser={currentUser} onNotify={notify} />
          ) : null}

          {route === 'dashboard' ? (
            <DashboardView
              studentName={currentUser?.name || db.settings.studentName}
              dailyGoal={db.settings.dailyGoalActivities}
              materials={db.materials}
              activities={db.activities}
              attempts={db.attempts}
              onUploadClick={() => navigate('upload')}
              onLoadSamples={handleLoadSamples}
              onOpenMaterial={(id) => {
                setActiveMaterialId(id);
                navigate('material');
              }}
              onOpenCreateModal={(matId, type) =>
                setCreateModal({ open: true, materialId: matId, type })
              }
              onPlayActivity={(act) => {
                setActiveActivityId(act.id);
                setActiveMaterialId(act.materialId);
                navigate('play');
              }}
              onDrillWeak={handleDrillWeakAcrossAll}
              onOpenAnalytics={() => {
                setAnalyticsMaterialFilter('all');
                navigate('analytics');
              }}
            />
          ) : null}

          {route === 'upload' ? (
            <UploadView
              onMaterialCreated={handleMaterialCreated}
              onLoadSamples={handleLoadSamples}
              onNotify={notify}
            />
          ) : null}

          {route === 'library' ? (
            <LibraryView
              materials={db.materials}
              activities={db.activities}
              attempts={db.attempts}
              onOpenMaterial={(id) => {
                setActiveMaterialId(id);
                navigate('material');
              }}
              onDeleteMaterial={handleDeleteMaterial}
              onUploadClick={() => navigate('upload')}
              onLoadSamples={handleLoadSamples}
            />
          ) : null}

          {route === 'material' && activeMaterial ? (
            <MaterialDetailView
              material={activeMaterial}
              activities={db.activities}
              attempts={db.attempts}
              onBack={() => navigate('library')}
              onRenameTopic={(tid, newTitle) => handleRenameTopic(activeMaterial.id, tid, newTitle)}
              onReanalyze={() => handleReanalyzeMaterial(activeMaterial.id)}
              onReanalyzeWithAI={() => handleReanalyzeWithAI(activeMaterial.id)}
              aiReanalyzing={isAiReanalyzing}
              aiConfigured={isAIConfigured(db.settings)}
              onOpenNotes={() => handleOpenNotes(activeMaterial.id)}
              onQuickCreateActivity={(type, topicIds) =>
                handleQuickCreateActivity(activeMaterial, type, topicIds)
              }
              onOpenCreateModal={(type, topicIds) =>
                setCreateModal({
                  open: true,
                  materialId: activeMaterial.id,
                  type,
                  topicIds,
                })
              }
              onPlayActivity={(act) => {
                setActiveActivityId(act.id);
                setActiveMaterialId(act.materialId);
                navigate('play');
              }}
              onOpenAnalyticsForMaterial={() => {
                setAnalyticsMaterialFilter(activeMaterial.id);
                navigate('analytics');
              }}
            />
          ) : null}

          {route === 'notes' && activeMaterial && activeMaterial.notes ? (
            <NotesView
              material={activeMaterial}
              notes={activeMaterial.notes}
              settings={db.settings}
              isGenerating={isGeneratingNotes}
              onBack={() => navigate('material')}
              onRegenerate={(useAi) => void handleRegenerateNotes(activeMaterial.id, useAi)}
              onUpdateNotes={(nextNotes) =>
                saveMaterialUpdate(activeMaterial.id, (m) => ({
                  ...m,
                  notes: nextNotes,
                  updatedAt: Date.now(),
                }))
              }
              onAttachFigures={(figs) => handleAttachFigures(activeMaterial.id, figs)}
              onRemoveFigure={(fid) => handleRemoveFigure(activeMaterial.id, fid)}
              onUpdateFigureCaption={(fid, cap) =>
                handleUpdateFigureCaption(activeMaterial.id, fid, cap)
              }
              onQuizTopic={(tid) => handleQuickCreateActivity(activeMaterial, 'quiz', [tid])}
              onNotify={notify}
            />
          ) : null}

          {route === 'activities' ? (
            <ActivitiesView
              materials={db.materials}
              activities={db.activities}
              attempts={db.attempts}
              onOpenCreateModal={(matId, type) =>
                setCreateModal({ open: true, materialId: matId, type })
              }
              onPlayActivity={(act) => {
                setActiveActivityId(act.id);
                setActiveMaterialId(act.materialId);
                navigate('play');
              }}
              onDeleteActivity={handleDeleteActivity}
              onInspectAttempt={(att) => {
                setActiveAttemptId(att.id);
                setActiveActivityId(att.activityId);
                setActiveMaterialId(att.materialId);
                navigate('report');
              }}
              onDrillWeak={handleDrillWeakAcrossAll}
            />
          ) : null}

          {route === 'play' && activeActivity ? (
            <ActivityPlayer
              key={activeActivity.id + '-' + activeActivity.attemptCount}
              activity={activeActivity}
              settings={db.settings}
              reviewedTopicIds={
                db.materials.find((m) => m.id === activeActivity.materialId)?.reviewedTopicIds ?? []
              }
              onToggleTopicReviewed={(topicId) =>
                handleToggleTopicReviewed(activeActivity.materialId, topicId)
              }
              onComplete={(res, startedAt) => handleCompleteActivity(activeActivity, res, startedAt)}
              onExit={() => navigate('activities')}
              onSrsRate={handleSrsRate}
              onLaunchTopicQuiz={(topicId) => {
                const mat = db.materials.find((m) => m.id === activeActivity.materialId);
                if (mat) handleQuickCreateActivity(mat, 'quiz', [topicId]);
              }}
            />
          ) : null}

          {route === 'report' && activeAttempt ? (
            <EndReportView
              attempt={activeAttempt}
              onRetry={() => {
                const act = db.activities.find((a) => a.id === activeAttempt.activityId);
                if (act) {
                  setActiveActivityId(act.id);
                  navigate('play');
                } else {
                  const mat = db.materials.find((m) => m.id === activeAttempt.materialId);
                  if (mat) handleQuickCreateActivity(mat, activeAttempt.type);
                }
              }}
              onDrillWeakTopics={(topicIds) => {
                const mat = db.materials.find((m) => m.id === activeAttempt.materialId);
                if (mat) {
                  handleQuickCreateActivity(
                    mat,
                    'quiz',
                    topicIds,
                    'weak_spot_drill',
                    `Weak-Spot Drill — ${mat.title}`
                  );
                }
              }}
              onCreateMissedFlashcards={(missed) =>
                handleCreateMissedFlashcards(activeAttempt, missed)
              }
              onOpenAnalytics={() => {
                setAnalyticsMaterialFilter(activeAttempt.materialId);
                navigate('analytics');
              }}
              onBackToMaterial={() => {
                if (db.materials.some((m) => m.id === activeAttempt.materialId)) {
                  setActiveMaterialId(activeAttempt.materialId);
                  navigate('material');
                } else {
                  navigate('library');
                }
              }}
            />
          ) : null}

          {route === 'analytics' ? (
            <AnalyticsView
              key={analyticsMaterialFilter}
              materials={db.materials}
              activities={db.activities}
              attempts={db.attempts}
              initialMaterialFilter={analyticsMaterialFilter}
              onInspectAttempt={(att) => {
                setActiveAttemptId(att.id);
                setActiveActivityId(att.activityId);
                setActiveMaterialId(att.materialId);
                navigate('report');
              }}
              onPlayActivity={(act) => {
                setActiveActivityId(act.id);
                setActiveMaterialId(act.materialId);
                navigate('play');
              }}
              onDrillWeakTopic={(matId, topicId) => {
                const mat = db.materials.find((m) => m.id === matId);
                if (mat) handleQuickCreateActivity(mat, 'quiz', [topicId], 'weak_spot_drill');
              }}
              onDrillAllWeak={handleDrillWeakAcrossAll}
              onNotify={notify}
            />
          ) : null}

          {route === 'settings' ? (
            <SettingsView
              db={db}
              currentUser={currentUser}
              backendOnline={backendOnline}
              canInstallPwa={Boolean(installPrompt)}
              onInstallPwa={() => void handleInstallPwa()}
              onUpdateSettings={handleUpdateSettings}
              onImportDb={(next) => {
                setDb(next);
                navigate('dashboard');
              }}
              onResetDb={handleResetDb}
              onSignOut={() => void handleSignOut()}
              onSyncLocalToServer={() => void handleSyncLocalToServer()}
              onNotify={notify}
            />
          ) : null}
        </main>
      </div>

      {/* Mobile Android Bottom Navigation */}
      <nav className="bottom-nav" aria-label="Mobile navigation">
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          const active = isNavActive(item.id);
          return (
            <button
              key={item.id}
              type="button"
              className={`bottom-nav-btn ${active ? 'is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                if (item.id === 'analytics') setAnalyticsMaterialFilter('all');
                navigate(item.id);
              }}
            >
              <Icon size={21} aria-hidden="true" />
              <span>{item.shortLabel}</span>
              {item.badge ? <span className="bottom-dot" aria-hidden="true" /> : null}
            </button>
          );
        })}
      </nav>

      {/* Create Activity Modal */}
      <CreateActivityModal
        open={createModal.open}
        materials={db.materials}
        initialMaterialId={createModal.materialId}
        initialType={createModal.type}
        initialTopicIds={createModal.topicIds}
        settings={db.settings}
        isCreating={isCreating}
        onClose={() => setCreateModal({ open: false })}
        onCreate={(payload) => void handleCreateActivityFromModal(payload)}
      />

      {/* Toast Stack */}
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.tone === 'ok' ? (
              <CheckCircle2 size={18} className="text-emerald" aria-hidden="true" />
            ) : t.tone === 'err' ? (
              <XCircle size={18} className="text-rose" aria-hidden="true" />
            ) : (
              <Info size={18} className="text-accent" aria-hidden="true" />
            )}
            <span>{t.text}</span>
          </div>
        ))}
      </div>

      {/* Keep BookOpen import used cleanly if needed */}
      <span className="sr-only" aria-hidden="true"><BookOpen size={1} /></span>
    </div>
  );
}
