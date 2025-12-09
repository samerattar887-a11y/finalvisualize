
import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useAuth } from './Auth';
import { useFunnels } from '../hooks/useSupabase';
import { Lead, Funnel } from '../types';
import { JourneyIcon, SearchIcon, ClockIcon, CheckCircleIcon, ExcelIcon, PlayIcon, CloseIcon, ChevronDownIcon, PlusIcon } from './Icons';
import { useLanguage } from '../i18n/LanguageContext';
import { supabase } from '../services/supabaseClient';
import { LeadJourneyModal } from './LeadManagement';

// --- PERFORMANCE: Code Splitting & Memoization ---
const LeadItem: React.FC<{ 
    lead: Lead; 
    funnel?: Funnel; 
    onSelect: (lead: Lead) => void;
}> = React.memo(({ lead, funnel, onSelect }) => {
    
    // Memoize status calculation
    const statusInfo = useMemo(() => {
        const isActive = (dateString?: string) => {
            if (!dateString) return false;
            const diff = new Date().getTime() - new Date(dateString).getTime();
            return diff < 2 * 60 * 1000;
        };

        const active = isActive(lead.lastActive);
        const completed = lead.progress.completed;
        
        if (completed) return { label: 'أكمل المسار بنجاح', color: 'bg-emerald-100 text-emerald-700', icon: <CheckCircleIcon className="w-4 h-4"/>, pulsing: false };
        
        if (active) {
            const currentStepIdx = lead.progress.currentStep || 0;
            const currentStep = funnel?.steps?.[currentStepIdx];
            
            if (currentStep?.videoUrl) {
                return { label: 'يشاهد الفيديو الآن...', color: 'bg-indigo-100 text-indigo-700', icon: <PlayIcon className="w-4 h-4 animate-pulse"/>, pulsing: true };
            } else if (currentStep?.questions?.length > 0) {
                return { label: 'يجيب على الاختبار...', color: 'bg-amber-100 text-amber-700', icon: <ClockIcon className="w-4 h-4 animate-spin-slow"/>, pulsing: true };
            }
            return { label: 'متصل الآن', color: 'bg-green-100 text-green-700', icon: <div className="w-2 h-2 bg-green-500 rounded-full animate-ping"/>, pulsing: true };
        }

        const lastSeen = lead.lastActive ? new Date(lead.lastActive) : new Date(lead.createdAt);
        const diffMins = Math.floor((new Date().getTime() - lastSeen.getTime()) / 60000);
        
        let timeText = '';
        if (diffMins < 60) timeText = `قبل ${diffMins} دقيقة`;
        else if (diffMins < 1440) timeText = `قبل ${Math.floor(diffMins / 60)} ساعة`;
        else timeText = lastSeen.toLocaleDateString();

        return { label: `غادر المنصة (${timeText})`, color: 'bg-slate-100 text-slate-500', icon: <CloseIcon className="w-4 h-4"/>, pulsing: false };
    }, [lead.lastActive, lead.progress.completed, lead.createdAt, funnel, lead.progress.currentStep]);

    const stepCount = (lead.progress.currentStep || 0) + 1;
    const totalSteps = funnel?.steps?.length || 1;
    const progressPercent = lead.progress.completed ? 100 : Math.round(((stepCount - 1) / totalSteps) * 100);

    return (
        <div className={`relative bg-white rounded-[24px] p-6 transition-all duration-300 hover:-translate-y-1 group border ${statusInfo.pulsing ? 'border-indigo-200 shadow-lg shadow-indigo-50 ring-1 ring-indigo-100' : 'border-slate-100 shadow-sm hover:shadow-md'}`}>
            {statusInfo.pulsing && (
                <span className="absolute top-6 left-6 flex h-3 w-3">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-3 w-3 bg-indigo-500"></span>
                </span>
            )}

            <div className="flex items-center gap-4 mb-6">
                <div className={`w-14 h-14 rounded-2xl flex items-center justify-center text-xl font-bold text-white shadow-md ${lead.progress.completed ? 'bg-gradient-to-br from-emerald-500 to-teal-600' : 'bg-gradient-to-br from-indigo-500 to-purple-600'}`}>
                    {lead.name.charAt(0).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-slate-900 text-lg truncate">{lead.name}</h3>
                    <div className="flex items-center gap-2 text-xs text-slate-500 mt-1">
                        <span className="bg-slate-100 px-2 py-0.5 rounded font-mono">{lead.phone}</span>
                        <span>•</span>
                        <span className="truncate">{lead.country}</span>
                    </div>
                </div>
            </div>

            <div className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold mb-5 ${statusInfo.color}`}>
                {statusInfo.icon}
                <span>{statusInfo.label}</span>
            </div>

            <div className="space-y-2 mb-6">
                <div className="flex justify-between text-xs font-semibold text-slate-500">
                    <span>{funnel?.name || 'Unknown Funnel'}</span>
                    <span>{progressPercent}%</span>
                </div>
                <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                    <div 
                        className={`h-full rounded-full transition-all duration-1000 ${lead.progress.completed ? 'bg-emerald-500' : 'bg-indigo-500'}`} 
                        style={{ width: `${progressPercent}%` }}
                    ></div>
                </div>
            </div>

            <button 
                onClick={() => onSelect(lead)} 
                className="w-full py-3 bg-slate-900 text-white rounded-xl font-bold text-sm hover:bg-black transition-colors flex items-center justify-center gap-2 shadow-lg shadow-slate-200"
            >
                <JourneyIcon className="w-4 h-4"/>
                عرض التفاصيل الكاملة
            </button>
        </div>
    );
});

const CustomerJourney: React.FC = () => {
    const { user } = useAuth();
    const { data: funnels = [], isLoading: isFunnelsLoading } = useFunnels();
    const { t } = useLanguage();
    
    const [leads, setLeads] = useState<Lead[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [hasSearched, setHasSearched] = useState(false); // New state to track if search occurred
    
    // Search & Filter States
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'in_progress' | 'active_now' | 'left_platform'>('all');
    const [funnelFilter, setFunnelFilter] = useState('all');
    
    // Date Filter States
    const [startDate, setStartDate] = useState('');
    const [endDate, setEndDate] = useState('');

    const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
    const [hasMore, setHasMore] = useState(true);

    const abortControllerRef = useRef<AbortController | null>(null);
    const leadsLengthRef = useRef(0); 

    const INITIAL_LIMIT = 50; 
    const LOAD_MORE_LIMIT = 50;

    useEffect(() => {
        leadsLengthRef.current = leads.length;
    }, [leads]);

    const myFunnels = useMemo(() => {
        if (!user) return [];
        if (user.role === 'SUPER_ADMIN') return funnels;
        return funnels.filter(f => f.ownerId === user.id);
    }, [user, funnels]);

    const isActiveNowCheck = useCallback((dateString?: string) => {
        if (!dateString) return false;
        const diff = new Date().getTime() - new Date(dateString).getTime();
        return diff < 2 * 60 * 1000;
    }, []);

    const fetchLeads = useCallback(async (isLoadMore = false) => {
        if (!user) return;
        
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        const abortController = new AbortController();
        abortControllerRef.current = abortController;

        if (isLoadMore) {
            setIsLoadingMore(true);
        } else {
            setIsLoading(true);
            setHasSearched(true); // Mark that we have attempted a search
        }

        try {
            let query = supabase.from('leads')
                .select('*')
                .order('last_active', { ascending: false });

            // 1. Permission Filter
            if (user.role !== 'SUPER_ADMIN') {
                const myFunnelIds = myFunnels.map(f => f.id);
                if (myFunnelIds.length > 0) {
                    query = query.in('funnel_id', myFunnelIds);
                } else {
                    setLeads([]);
                    setHasMore(false);
                    setIsLoading(false);
                    return;
                }
            }

            // 2. Text Search
            if (searchQuery) {
                query = query.or(`name.ilike.%${searchQuery}%,phone.ilike.%${searchQuery}%`);
            }
            
            // 3. Funnel Filter (From State)
            if (funnelFilter !== 'all') {
                query = query.eq('funnel_id', funnelFilter);
            }

            // 4. Date Filter (From State)
            if (startDate) {
                query = query.gte('created_at', `${startDate}T00:00:00`);
            }
            if (endDate) {
                query = query.lte('created_at', `${endDate}T23:59:59`);
            }

            // 5. Pagination
            const currentCount = isLoadMore ? leadsLengthRef.current : 0;
            const limit = isLoadMore ? LOAD_MORE_LIMIT : INITIAL_LIMIT;
            query = query.range(currentCount, currentCount + limit); 

            const { data, error } = await query.abortSignal(abortController.signal);
            
            if (error) {
                if (error.code !== '20') { 
                    console.error("Supabase error fetching leads:", error);
                    throw error;
                }
                return;
            }

            if (abortController.signal.aborted) return;

            const fetchedData = data || [];
            const hasMoreItems = fetchedData.length > limit;
            const dataToProcess = hasMoreItems ? fetchedData.slice(0, limit) : fetchedData;

            setHasMore(hasMoreItems);

            let mappedData: Lead[] = dataToProcess.map((l: any) => ({
                id: l.id,
                funnelId: l.funnel_id,
                name: l.name,
                country: l.country,
                phone: l.phone,
                progress: l.progress,
                createdAt: l.created_at,
                lastActive: l.last_active
            }));

            // Client-side status filtering (Since some statuses are calculated properties)
            if (statusFilter !== 'all') {
                mappedData = mappedData.filter(l => {
                    const active = isActiveNowCheck(l.lastActive);
                    if (statusFilter === 'completed') return l.progress.completed;
                    if (statusFilter === 'in_progress') return !l.progress.completed;
                    if (statusFilter === 'active_now') return active;
                    if (statusFilter === 'left_platform') return !active;
                    return true;
                });
            }

            if (isLoadMore) {
                setLeads(prev => {
                    const existingIds = new Set(prev.map(p => p.id));
                    const newItems = mappedData.filter(p => !existingIds.has(p.id));
                    return [...prev, ...newItems];
                });
            } else {
                setLeads(mappedData);
            }

        } catch (error: any) {
            if (error.name !== 'AbortError') {
                console.error("Error fetching customer journey leads:", error.message || error);
            }
        } finally {
            if (!abortController.signal.aborted) {
                setIsLoading(false);
                setIsLoadingMore(false);
            }
        }
    }, [searchQuery, funnelFilter, statusFilter, startDate, endDate, user, myFunnels, isActiveNowCheck]);

    // Removed the useEffect that triggered automatic fetching. 
    // Now fetching only happens via the button or 'load more'.

    const handleExportExcel = () => {
        if (!window.XLSX) return;
        const exportData = leads.map(l => ({
            'الاسم': l.name,
            'الهاتف': l.phone,
            'الدولة': l.country,
            'الحالة': isActiveNowCheck(l.lastActive) ? 'متصل الآن' : 'غادر المنصة',
            'آخر ظهور': l.lastActive ? new Date(l.lastActive).toLocaleString() : '-',
            'تاريخ التسجيل': new Date(l.createdAt).toLocaleDateString()
        }));
        const ws = window.XLSX.utils.json_to_sheet(exportData);
        const wb = window.XLSX.utils.book_new();
        window.XLSX.utils.book_append_sheet(wb, ws, "Customer Journey");
        window.XLSX.writeFile(wb, `journey_report_${new Date().toISOString().split('T')[0]}.xlsx`);
    };

    return (
        <div className="space-y-8 animate-fade-in-up pb-20">
            <div className="bg-white rounded-3xl p-8 shadow-sm border border-slate-100 flex flex-col md:flex-row justify-between items-center gap-6">
                <div>
                    <h2 className="text-3xl font-bold text-slate-900 tracking-tight">{t('customerJourneyTitle')}</h2>
                    <p className="text-slate-500 mt-2 text-sm">استخدم الفلاتر أدناه لعرض بيانات العملاء.</p>
                </div>
                {/* Buttons are removed from here and placed below filters for better flow */}
            </div>

            {/* Filter Section */}
            <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                    {/* Search */}
                    <div className="md:col-span-4 relative group">
                        <label className="block text-xs font-bold text-slate-500 mb-1">بحث</label>
                        <div className="relative">
                            <SearchIcon className="absolute left-4 top-3.5 h-5 w-5 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
                            <input 
                                type="text" 
                                placeholder={t('searchByNamePhone')} 
                                value={searchQuery} 
                                onChange={e => setSearchQuery(e.target.value)} 
                                className="w-full pl-12 pr-4 py-3.5 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all shadow-sm text-sm font-medium"
                            />
                        </div>
                    </div>
                    {/* Funnel Filter */}
                    <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-slate-500 mb-1">المسار</label>
                        <select 
                            value={funnelFilter} 
                            onChange={e => setFunnelFilter(e.target.value)} 
                            className="w-full py-3.5 px-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none shadow-sm text-sm font-medium appearance-none cursor-pointer"
                        >
                            <option value="all">📂 كل المسارات</option>
                            {myFunnels.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                        </select>
                    </div>
                    {/* Status Filter */}
                    <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-slate-500 mb-1">الحالة</label>
                        <select 
                            value={statusFilter} 
                            onChange={e => setStatusFilter(e.target.value as any)} 
                            className="w-full py-3.5 px-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none shadow-sm text-sm font-medium appearance-none cursor-pointer"
                        >
                            <option value="all">🔍 كل الحالات</option>
                            <option value="active_now">🟢 متصل الآن</option>
                            <option value="left_platform">⚪ غادر المنصة</option>
                            <option value="completed">✅ مكتمل</option>
                            <option value="in_progress">⏳ جاري التنفيذ</option>
                        </select>
                    </div>
                    {/* Start Date */}
                    <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-slate-500 mb-1">من تاريخ</label>
                        <input 
                            type="date" 
                            value={startDate} 
                            onChange={e => setStartDate(e.target.value)} 
                            className="w-full py-3.5 px-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none shadow-sm text-sm font-medium"
                        />
                    </div>
                    {/* End Date */}
                    <div className="md:col-span-2">
                        <label className="block text-xs font-bold text-slate-500 mb-1">إلى تاريخ</label>
                        <input 
                            type="date" 
                            value={endDate} 
                            onChange={e => setEndDate(e.target.value)} 
                            className="w-full py-3.5 px-4 bg-slate-50 border border-slate-200 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none shadow-sm text-sm font-medium"
                        />
                    </div>
                </div>
                
                <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-slate-100">
                    <button onClick={handleExportExcel} disabled={!hasSearched || leads.length === 0} className="flex items-center gap-2 bg-white text-slate-700 border border-slate-300 px-6 py-3 rounded-xl font-bold hover:bg-slate-50 transition-all text-sm disabled:opacity-50 disabled:cursor-not-allowed">
                        <ExcelIcon className="w-4 h-4" /> تصدير تقرير
                    </button>
                    <button onClick={() => fetchLeads(false)} className="px-8 py-3 bg-indigo-600 text-white rounded-xl text-sm font-bold flex items-center gap-2 shadow-lg shadow-indigo-200 hover:bg-indigo-700 transition-all transform hover:-translate-y-0.5">
                        <CheckCircleIcon className="w-5 h-5" /> عرض النتائج
                    </button>
                </div>
            </div>

            {/* Results Area */}
            {isLoading ? (
                <div className="text-center p-20">
                    <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-600 mx-auto mb-4"></div>
                    <p className="text-slate-400 text-sm font-medium">جاري تحميل البيانات...</p>
                </div>
            ) : !hasSearched ? (
                <div className="flex flex-col items-center justify-center py-24 bg-white rounded-3xl border border-dashed border-slate-200">
                    <div className="w-20 h-20 bg-indigo-50 rounded-full flex items-center justify-center mb-6">
                        <SearchIcon className="h-10 w-10 text-indigo-300"/>
                    </div>
                    <h3 className="text-xl font-bold text-slate-800">بانتظار الفلترة</h3>
                    <p className="text-slate-500 mt-2">يرجى تحديد التاريخ والمسار والحالة ثم الضغط على "عرض النتائج"</p>
                </div>
            ) : leads.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-24 bg-white rounded-3xl border border-dashed border-slate-200">
                    <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mb-6">
                        <SearchIcon className="h-10 w-10 text-slate-300"/>
                    </div>
                    <h3 className="text-xl font-bold text-slate-700">لا توجد نتائج</h3>
                    <p className="text-slate-400 mt-2">لم يتم العثور على عملاء مطابقين للبحث المختار</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
                    {leads.map(lead => (
                        <LeadItem 
                            key={lead.id} 
                            lead={lead} 
                            funnel={funnels.find(f => f.id === lead.funnelId)}
                            onSelect={setSelectedLead}
                        />
                    ))}
                </div>
            )}

            {/* Load More Button */}
            {!isLoading && hasSearched && hasMore && leads.length > 0 && (
                <div className="flex justify-center pt-6">
                    <button 
                        onClick={() => fetchLeads(true)} 
                        disabled={isLoadingMore}
                        className="px-8 py-3 bg-white border border-slate-200 text-slate-600 rounded-xl font-bold shadow-sm hover:bg-slate-50 hover:text-indigo-600 transition-all flex items-center gap-2 disabled:opacity-50"
                    >
                        {isLoadingMore ? (
                            <>
                                <span className="animate-spin w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full"></span>
                                جاري التحميل...
                            </>
                        ) : (
                            <>
                                <ChevronDownIcon className="w-5 h-5" />
                                عرض المزيد
                            </>
                        )}
                    </button>
                </div>
            )}

            {selectedLead && (
                <LeadJourneyModal 
                    lead={selectedLead} 
                    funnel={funnels.find(f => f.id === selectedLead.funnelId)}
                    onClose={() => setSelectedLead(null)}
                />
            )}
        </div>
    );
};

export default CustomerJourney;
