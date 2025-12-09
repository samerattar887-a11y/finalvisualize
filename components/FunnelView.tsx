
import React, { useState, useEffect, useRef, Suspense, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { useDb, toCamel } from './Auth';
import { Funnel, Lead, PageCustomizationSettings, User, FunnelStep, InteractionEvent } from '../types';
import { CheckCircleIcon, PlayIcon, PauseIcon, ThreeDHeartIcon, ThreeDFireIcon, ThreeDLikeIcon } from './Icons';
import { useLanguage } from '../i18n/LanguageContext';
import { useNotification } from '../contexts/NotificationContext';
import { supabase } from '../services/supabaseClient';

// Static Imports for Core Components
import { IntroPage } from './IntroPage';
import DynamicLeadCapturePage from './DynamicLeadCapturePage';

// Lazy Loaded Components
const Chatbot = React.lazy(() => import('./Chatbot'));
const Quiz = React.lazy(() => import('./Quiz'));
const CommentsSection = React.lazy(() => import('./CommentsSection'));

// --- Types ---
interface Reaction {
    id: number;
    type: 'heart' | 'fire' | 'like';
    x: number;
    delay: number;
}

// --- Local Helpers ---
const ensureAbsoluteUrl = (url: string | undefined): string | undefined => {
    if (!url) return undefined;
    const trimmedUrl = url.trim();
    if (!trimmedUrl) return undefined;
    if (trimmedUrl.startsWith('http://') || trimmedUrl.startsWith('https://')) return trimmedUrl;
    return `https://${trimmedUrl}`;
};

const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
};

// --- SKELETON LOADER ---
const FunnelSkeleton = () => (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md space-y-6">
            <div className="h-48 bg-gray-200 rounded-2xl animate-pulse"></div>
            <div className="space-y-3">
                <div className="h-12 bg-gray-200 rounded-xl animate-pulse"></div>
                <div className="h-12 bg-gray-200 rounded-xl animate-pulse"></div>
            </div>
        </div>
    </div>
);

// --- Transition Loader ---
const TransitionLoader = () => (
    <div className="fixed inset-0 z-[100] bg-white/95 backdrop-blur-xl flex flex-col items-center justify-center text-center animate-fade-in-up">
        <div className="relative mb-8">
            <div className="w-24 h-24 border-4 border-indigo-100 border-t-indigo-600 rounded-full animate-spin"></div>
            <div className="absolute inset-0 flex items-center justify-center">
                <PlayIcon className="w-8 h-8 text-indigo-600 animate-pulse" />
            </div>
        </div>
        <h3 className="text-2xl font-black text-gray-800 mb-2">جاري تجهيز الفيديو...</h3>
        <p className="text-gray-500 font-medium">لحظات وسيبدأ العرض</p>
    </div>
);

// --- Visual Components ---
const FunnelProgress: React.FC<{ steps: FunnelStep[], currentStepIndex: number, isCompleted: boolean }> = React.memo(({ steps, currentStepIndex, isCompleted }) => {
    if (!steps || steps.length === 0) return null;
    return (
        <div className="flex items-center justify-center w-full px-4 py-3 overflow-x-hidden bg-white/80 backdrop-blur-md sticky top-0 z-40 border-b border-gray-100 md:rounded-b-2xl md:bg-transparent md:backdrop-blur-none md:static md:border-none transition-all duration-500">
            <div className="flex items-center gap-1">
                {steps.map((step, index) => {
                    let status = 'upcoming';
                    if (isCompleted || index < currentStepIndex) status = 'completed';
                    else if (index === currentStepIndex) status = 'current';

                    return (
                        <div key={index} className="flex items-center">
                            {index > 0 && (
                                <div className={`w-3 md:w-8 h-0.5 mx-0.5 rounded-full transition-all duration-700 ${index <= currentStepIndex || isCompleted ? 'bg-indigo-500' : 'bg-slate-200'}`}></div>
                            )}
                            <div className={`flex items-center justify-center w-6 h-6 md:w-10 md:h-10 rounded-full border-2 transition-all duration-500 ${status === 'completed' ? 'bg-indigo-600 border-indigo-600 text-white' : ''} ${status === 'current' ? 'bg-white border-indigo-600 text-indigo-600 shadow-md ring-2 ring-indigo-100' : ''} ${status === 'upcoming' ? 'bg-white border-slate-200 text-slate-300' : ''}`}>
                                {status === 'completed' ? <CheckCircleIcon className="w-3 h-3 md:w-5 md:h-5" /> : <span className="font-bold text-[10px] md:text-sm">{index + 1}</span>}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
});

const CustomVideoPlayer: React.FC<{ src: string; onEnded: () => void; onMilestone: (percentage: number) => void; onTrackingEvent: (type: 'video_interaction', details: string) => void; }> = React.memo(({ src, onEnded, onMilestone, onTrackingEvent }) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [progress, setProgress] = useState(0);
    const [playbackRate, setPlaybackRate] = useState(1);
    const [showControls, setShowControls] = useState(true);
    const reachedMilestones = useRef<Set<number>>(new Set());
    const lastUpdateRef = useRef(0);

    const togglePlay = () => {
        if (videoRef.current) {
            if (isPlaying) {
                videoRef.current.pause();
                onTrackingEvent('video_interaction', `Paused at ${formatTime(videoRef.current.currentTime)}`);
            } else {
                videoRef.current.play();
                onTrackingEvent('video_interaction', `Resumed at ${formatTime(videoRef.current.currentTime)}`);
            }
            setIsPlaying(!isPlaying);
        }
    };

    const handleTimeUpdate = () => {
        if (!videoRef.current) return;
        const now = Date.now();
        if (now - lastUpdateRef.current < 200) return;
        lastUpdateRef.current = now;
        const current = videoRef.current.currentTime;
        const duration = videoRef.current.duration;
        if (duration > 0) {
            const ratio = current / duration;
            setProgress(ratio * 100);
            const milestones = [0.25, 0.50, 0.75, 0.95];
            milestones.forEach(m => {
                if (ratio >= m && !reachedMilestones.current.has(m)) {
                    onMilestone(m * 100);
                    reachedMilestones.current.add(m);
                }
            });
        }
    };

    return (
        <div className="relative w-full bg-black group overflow-hidden md:rounded-3xl shadow-xl aspect-video md:aspect-[16/9] border-b border-gray-800 md:border-none" onClick={() => setShowControls(true)}>
            <video ref={videoRef} src={src} className="w-full h-full object-contain" onEnded={() => { setIsPlaying(false); setShowControls(true); onEnded(); }} onTimeUpdate={handleTimeUpdate} playsInline preload="metadata" onClick={(e) => { e.stopPropagation(); togglePlay(); }} onPlay={() => { setIsPlaying(true); onMilestone(0.1); }} onPause={() => setIsPlaying(false)} />
            <div className={`absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent pt-12 pb-3 px-4 transition-opacity duration-300 z-20 ${showControls || !isPlaying ? 'opacity-100' : 'opacity-0'}`}>
                <div className="w-full h-1 bg-white/30 rounded-full mb-3 cursor-pointer relative overflow-hidden" onClick={(e) => { e.stopPropagation(); if(videoRef.current) { const rect = e.currentTarget.getBoundingClientRect(); const pos = (e.clientX - rect.left) / rect.width; videoRef.current.currentTime = pos * videoRef.current.duration; } }}>
                    <div className="h-full bg-indigo-500 rounded-full relative" style={{ width: `${progress}%` }}></div>
                </div>
                <div className="flex items-center justify-between">
                    <button onClick={(e) => { e.stopPropagation(); togglePlay(); }} className="text-white hover:text-indigo-400 transition">{isPlaying ? <PauseIcon className="w-6 h-6 md:w-8 md:h-8" /> : <PlayIcon className="w-6 h-6 md:w-8 md:h-8" />}</button>
                    <div className="flex bg-black/30 backdrop-blur-md rounded-lg p-0.5 gap-0.5 border border-white/5">{[1, 1.5, 2].map(rate => (<button key={rate} onClick={(e) => { e.stopPropagation(); setPlaybackRate(rate); if(videoRef.current) videoRef.current.playbackRate = rate; }} className={`px-2 py-0.5 text-[10px] font-bold rounded transition ${playbackRate === rate ? 'bg-white/20 text-white' : 'text-gray-400 hover:text-white'}`}>{rate}x</button>))}</div>
                </div>
            </div>
            {!isPlaying && <div className="absolute inset-0 flex items-center justify-center bg-black/20 backdrop-blur-[1px] z-10 pointer-events-none"><div className="bg-white/10 backdrop-blur-md p-4 md:p-6 rounded-full border border-white/20 shadow-2xl animate-pulse"><PlayIcon className="w-10 h-10 md:w-16 md:h-16 text-white ml-1" /></div></div>}
        </div>
    );
});

// --- Main Component ---
const FunnelView: React.FC = () => {
    const { username, funnelSlug } = useParams<{ username?: string, funnelSlug?: string }>();
    const { saveDoc } = useDb();
    const { t } = useLanguage();
    const { showNotification } = useNotification();
    
    const [funnel, setFunnel] = useState<Funnel | null>(null);
    const [owner, setOwner] = useState<User | null>(null);
    const [localSettings, setLocalSettings] = useState<PageCustomizationSettings | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [currentLead, setCurrentLead] = useState<Lead | null>(null);
    const [currentStepIndex, setCurrentStepIndex] = useState(0);
    const [view, setView] = useState<'intro' | 'capture' | 'transition' | 'video' | 'quiz' | 'completed'>('capture');
    const [isVideoCompleted, setIsVideoCompleted] = useState(false);
    
    // Visit Counting Logic: Use a ref to track the last counted ID to prevent duplicate counts on re-renders
    const lastCountedFunnelId = useRef<string | null>(null);

    useEffect(() => {
        const fetchInitialData = async () => {
            if (!username || !funnelSlug) { setError("Missing URL parameters"); setIsLoading(false); return; }
            try {
                let decodedUsername = '';
                try { decodedUsername = decodeURIComponent(username.replace(/\+/g, ' ')).trim(); } catch { decodedUsername = username; }

                const { data: userProfile, error: userError } = await supabase.from('profiles').select('id, username').ilike('username', decodedUsername).maybeSingle();
                if (userError || !userProfile) throw new Error("User not found");
                setOwner(toCamel(userProfile));

                const [funnelRes, settingsRes] = await Promise.all([
                    // Added 'visits' to selection to ensure fallback update works correctly
                    supabase.from('funnels').select('id, name, slug, owner_id, intro_video_url, show_intro_video, show_intro_page, webhook_url, webhook_enabled, bot_provider, bot_api_key, chatbot_instructions, cta_buttons, visits').eq('slug', funnelSlug).eq('owner_id', userProfile.id).maybeSingle(),
                    supabase.from('page_customization_settings').select('*').eq('owner_id', userProfile.id).maybeSingle()
                ]);

                if (funnelRes.error || !funnelRes.data) throw new Error("Funnel not found");
                const funnelData = toCamel(funnelRes.data);
                setFunnel(funnelData);
                if (settingsRes.data) setLocalSettings(toCamel(settingsRes.data));

                // --- ATOMIC VISIT COUNTING ---
                // Only count if we haven't counted this funnel ID in this session context yet
                if (funnelData.id && lastCountedFunnelId.current !== funnelData.id) {
                    lastCountedFunnelId.current = funnelData.id;
                    // Use RPC for atomic increment safe for high concurrency
                    supabase.rpc('increment_funnel_visits', { funnel_id: funnelData.id }).then(({ error }) => {
                        if (error) {
                            // Fallback: Manually increment if RPC fails (e.g. not defined)
                            // Note: This requires 'visits' to be fetched above.
                            const currentVisits = funnelData.visits || 0;
                            supabase.from('funnels')
                                .update({ visits: currentVisits + 1 })
                                .eq('id', funnelData.id)
                                .then(({ error: updateError }) => {
                                    if (updateError) console.error("Failed to increment visits (fallback)", updateError);
                                });
                        }
                    });
                }

            } catch (err: any) {
                console.error("Load error:", err);
                setError(err.message || "Failed to load");
            } finally {
                setIsLoading(false);
            }
        };
        fetchInitialData();
    }, [username, funnelSlug]);

    // View Logic
    useEffect(() => {
        if (funnel && funnel.showIntroPage && view === 'capture' && !currentLead) {
            setView('intro');
        }
    }, [funnel]); 

    // --- Handlers (Submit, Video, Quiz) ---
    const handleLeadSubmit = useCallback(async (leadData: any) => {
        if (!funnel) return;
        const { data: existing } = await supabase.from('leads').select('id').eq('funnel_id', funnel.id).eq('phone', leadData.phone).maybeSingle();
        if (existing) { showNotification("رقم الهاتف مسجل مسبقاً", 'error'); return; }

        setView('transition');
        const minDelay = new Promise(resolve => setTimeout(resolve, 2000));
        
        const saveOperation = async () => {
            const newLead = { funnelId: funnel.id, ownerId: funnel.ownerId, ...leadData, progress: { currentStep: 0, completed: false, interactionLog: [] }, createdAt: new Date().toISOString(), lastActive: new Date().toISOString() };
            return await saveDoc('leads', newLead);
        };

        const fetchStepsOperation = async () => {
             const { data } = await supabase.from('funnels').select('steps').eq('id', funnel.id).single();
             if (data && data.steps) setFunnel(prev => prev ? ({...prev, steps: toCamel(data.steps)}) : null);
        };

        try {
            const [_, savedLead] = await Promise.all([minDelay, saveOperation(), fetchStepsOperation()]);
            setCurrentLead(savedLead);
            setView('video');
        } catch (e: any) {
            console.error("Save error:", e);
            showNotification("حدث خطأ أثناء الحفظ", 'error');
            setView('capture');
        }
    }, [funnel, saveDoc, showNotification]);

    const handleVideoEnd = useCallback(() => setIsVideoCompleted(true), []);
    
    const handleStepComplete = async (answers: any) => {
        if (!currentLead || !funnel || !funnel.steps) return;
        const nextIdx = currentStepIndex + 1;
        const isComplete = nextIdx >= funnel.steps.length;
        
        const updatedLead = { ...currentLead, lastActive: new Date().toISOString(), progress: { ...currentLead.progress, currentStep: nextIdx, completed: isComplete, quizAnswers: { ...currentLead.progress.quizAnswers, [funnel.steps[currentStepIndex].id]: answers } } };
        setCurrentLead(updatedLead);
        saveDoc('leads', updatedLead);
        
        if (isComplete) setView('completed');
        else { setCurrentStepIndex(nextIdx); setIsVideoCompleted(false); setView('video'); }
    };

    if (isLoading || (!funnel && !error)) return <FunnelSkeleton />;
    if (error || !funnel) return <div className="text-center p-10 font-bold text-xl">{error || "Not Found"}</div>;

    const displaySettings = { ownerId: funnel.ownerId, title: t('welcomeToFunnel', {funnelName: funnel.name}), description: t('leadFormDescription'), pageBackground: { type: 'solid' as const, color1: '#f3f4f6' }, cardBackground: { type: 'solid' as const, color1: '#ffffff' }, buttonBackground: { type: 'solid' as const, color1: '#6366f1' }, textColor: '#1f2937', ...(localSettings || {}) };
    const currentStep = funnel.steps ? funnel.steps[currentStepIndex] : null;

    return (
        <div className="bg-slate-50 min-h-screen font-sans">
            <div className="max-w-3xl w-full mx-auto md:py-6">
                {view === 'intro' && <IntroPage settings={displaySettings} onProceed={() => setView('capture')} owner={owner} currentFunnelId={funnel.id} />}
                {view === 'capture' && <DynamicLeadCapturePage settings={displaySettings} funnelName={funnel.name} funnelId={funnel.id} introVideoUrl={funnel.introVideoUrl} showIntroVideo={funnel.showIntroVideo} onLeadSubmit={handleLeadSubmit} />}
                {view === 'transition' && <TransitionLoader />}
                
                {(view === 'video' || view === 'quiz' || view === 'completed') && funnel.steps && (
                    <>
                        <div className="hidden md:block mb-4 text-center"><h1 className="text-2xl font-black text-slate-800 mb-2">{funnel.name}</h1><FunnelProgress steps={funnel.steps} currentStepIndex={currentStepIndex} isCompleted={view === 'completed'} /></div>
                        <div className="md:hidden"><FunnelProgress steps={funnel.steps} currentStepIndex={currentStepIndex} isCompleted={view === 'completed'} /></div>
                    </>
                )}

                {view === 'video' && currentStep && (
                    <div className="md:px-4">
                        <div className="relative group bg-black md:rounded-3xl overflow-hidden shadow-2xl">
                            {currentStep.videoUrl ? (
                                <Suspense fallback={<div className="aspect-video bg-black" />}>
                                    <CustomVideoPlayer src={currentStep.videoUrl} onEnded={handleVideoEnd} onMilestone={() => {}} onTrackingEvent={() => {}} />
                                </Suspense>
                            ) : <div className="h-64 flex items-center justify-center text-white bg-slate-900"><button onClick={() => setIsVideoCompleted(true)}>تجاوز (لا يوجد فيديو)</button></div>}
                        </div>
                        <div className="px-0"><Suspense fallback={null}><CommentsSection /></Suspense></div>
                        {isVideoCompleted && (
                            <div className="fixed bottom-0 left-0 right-0 p-4 bg-white/95 backdrop-blur-xl border-t border-slate-200 shadow-lg z-50 flex justify-center pb-8 md:pb-6 animate-fade-in-up">
                                <button onClick={() => { if (currentStep.questions?.length > 0) setView('quiz'); else handleStepComplete({}); }} className="bg-indigo-600 text-white w-full max-w-md py-4 rounded-xl font-bold text-lg shadow-lg flex items-center justify-center gap-3"><span>الخطوة التالية</span><PlayIcon className="w-5 h-5 rtl:rotate-180" /></button>
                            </div>
                        )}
                        {isVideoCompleted && <div className="h-32"></div>}
                    </div>
                )}

                {view === 'quiz' && currentStep && (
                    <div className="px-4 py-4 md:px-0"><Suspense fallback={null}><Quiz questions={currentStep.questions} onComplete={handleStepComplete} /></Suspense></div>
                )}

                {view === 'completed' && (
                    <div className="px-4 md:px-0 mt-8">
                        <div className="bg-white p-10 rounded-3xl text-center shadow-xl animate-fade-in-up border border-slate-100">
                            <div className="w-24 h-24 bg-green-50 rounded-full flex items-center justify-center mx-auto mb-6"><CheckCircleIcon className="w-12 h-12 text-green-500" /></div>
                            <h2 className="text-3xl font-black text-slate-800 mb-3">{t('congratsTitle')}</h2>
                            <p className="text-slate-500 mb-8 text-lg">{t('congratsMessage')}</p>
                            <div className="flex flex-col md:flex-row justify-center gap-4">{funnel.ctaButtons.map((btn, i) => (<a key={i} href={ensureAbsoluteUrl(btn.url)} target="_blank" className="bg-indigo-600 text-white px-10 py-4 rounded-xl font-bold hover:bg-indigo-700 shadow-lg block md:inline-block">{btn.label}</a>))}</div>
                        </div>
                    </div>
                )}
            </div>
            <Suspense fallback={null}><Chatbot instructions={funnel.chatbotInstructions || ''} provider={funnel.botProvider} apiKey={funnel.botApiKey} /></Suspense>
        </div>
    );
};

export default React.memo(FunnelView);
