import { BrandLogo } from './Brand';

import React, { useState, useEffect } from 'react';
import { 
    LogOut, RefreshCw, MapPin, Calendar, HardHat, FileText, 
    ChevronLeft, CheckCircle2, Package, AlertTriangle, User, 
    ArrowRight, Play, Clock, Loader2, Download,
    MessageSquare, History, Lock, Unlock
} from 'lucide-react';
import { CalculatorState, EstimateRecord, InventoryItem, UserSession } from '../types';
import { logCrewTime, completeJob, startJob } from '../services/api';
import { getActiveSession } from '../services/sessionStore';
import { generateWorkOrderPDF } from '../utils/pdfGenerator';

interface CrewDashboardProps {
  state: CalculatorState;
  session?: UserSession | null;
  onLogout: () => void;
  syncStatus: string;
  onSync: () => Promise<void>;
  installPrompt: boolean;
  isIOS?: boolean;
  onInstall: () => void;
}

const isSafeHttpsUrl = (url?: string): boolean => {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

export const CrewDashboard: React.FC<CrewDashboardProps> = ({ state, session, onLogout, syncStatus, onSync, installPrompt, isIOS = false, onInstall }) => {
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [isDeviceLocked, setIsDeviceLocked] = useState(false);
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const workerId = session?.userId || 'crew';
  const workerName = session?.displayName || session?.username || 'Crew Member';
  const timerStartKey = `foamPro_crewStartTime_${workerId}`;
  const timerJobKey = `foamPro_crewActiveJob_${workerId}`;
  
  // Timer State
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [jobStartTime, setJobStartTime] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isSyncingTime, setIsSyncingTime] = useState(false);
  
  // Completion Modal State
  const [showCompletionModal, setShowCompletionModal] = useState(false);
  const [actuals, setActuals] = useState({
      openCellSets: 0,
      closedCellSets: 0,
      openCellStrokes: 0,
      closedCellStrokes: 0,
      laborHours: 0,
      inventory: [] as InventoryItem[],
      notes: ''
  });
  const [isCompleting, setIsCompleting] = useState(false);

  // --- AUTOMATIC BACKGROUND SYNC ---
  useEffect(() => {
    // Poll for new jobs every 45 seconds
    const syncInterval = setInterval(() => {
        // Only sync if we aren't in the middle of a critical action (Timer/Modal)
        // This prevents UI resets while typing notes or tracking time
        if (!isTimerRunning && !showCompletionModal && !isCompleting) {
            console.log("Auto-syncing crew dashboard...");
            onSync();
        }
    }, 45000);

    return () => clearInterval(syncInterval);
  }, [isTimerRunning, showCompletionModal, isCompleting, onSync]);

  // Restore timer state scoped to this signed-in worker
  useEffect(() => {
      const savedStart = localStorage.getItem(timerStartKey);
      const savedJobId = localStorage.getItem(timerJobKey);
      
      if (savedStart && savedJobId) {
          setJobStartTime(savedStart);
          setIsTimerRunning(true);
          setSelectedJobId(savedJobId);
      }
  }, [timerStartKey, timerJobKey]);

  // Timer Tick
  useEffect(() => {
      let interval: ReturnType<typeof setInterval>;
      if (isTimerRunning && jobStartTime) {
          interval = setInterval(() => {
              const start = new Date(jobStartTime).getTime();
              const now = new Date().getTime();
              setElapsedSeconds(Math.floor((now - start) / 1000));
          }, 1000);
      }
      return () => clearInterval(interval);
  }, [isTimerRunning, jobStartTime]);

  const formatTime = (secs: number) => {
      const h = Math.floor(secs / 3600);
      const m = Math.floor((secs % 3600) / 60);
      const s = secs % 60;
      return `${h.toString().padStart(2,'0')}:${m.toString().padStart(2,'0')}:${s.toString().padStart(2,'0')}`;
  };

  const round2 = (num: number) => Math.round((num + Number.EPSILON) * 100) / 100;

  const activeWorkOrders = state.savedEstimates.filter(e => e.status === 'Work Order' && e.executionStatus !== 'Completed');
  const completedWorkOrders = state.savedEstimates.filter(e => e.status === 'Work Order' && e.executionStatus === 'Completed');
  
  const displayedJobs = showHistory ? completedWorkOrders : activeWorkOrders;
  const selectedJob = selectedJobId ? state.savedEstimates.find(j => j.id === selectedJobId) : null;

  const extraOptions = (state.supplyOptions ?? []).filter(option =>
    !actuals.inventory.some(line => line.warehouseItemId === option.id ||
      (!line.warehouseItemId && line.name === option.name)));
  const addSupply = (id: string) => {
    const supply = extraOptions.find(row => row.id === id);
    if (!supply) return;
    setActuals(prev => ({ ...prev, inventory: [...prev.inventory, {
      id: 'extra:' + supply.id, warehouseItemId: supply.id, name: supply.name, unit: supply.unit, quantity: NaN,
    }] }));
  };

  const handleStartTimer = async () => {
      if (!selectedJobId || isSyncingTime) return;
      setIsSyncingTime(true);
      try {
          if (!await startJob(selectedJobId)) {
              setBanner({ type: 'error', message: 'Unable to start. Refresh the job and retry.' });
              await onSync();
              return;
          }
          const now = new Date().toISOString();
          setJobStartTime(now);
          setIsTimerRunning(true);
          localStorage.setItem(timerStartKey, now);
          localStorage.setItem(timerJobKey, selectedJobId);
      } finally {
          setIsSyncingTime(false);
      }
  };

  const handleStopTimer = async (isCompletion: boolean) => {
      if (!selectedJob || !jobStartTime) return;
      
      try {
          const endTime = new Date().toISOString();
          setIsSyncingTime(true);
          
          const activeSession = session || getActiveSession();
          const activeUser = activeSession?.displayName || activeSession?.email || "Crew";
          const woRef = selectedJob.workOrderSheetUrl || selectedJob.id;
          if (!await logCrewTime(woRef, jobStartTime, endTime, activeUser)) {
              throw new Error('Time was not confirmed. The timer is still running. Reconnect and retry.');
          }

          const sessionDurationHours = (new Date(endTime).getTime() - new Date(jobStartTime).getTime()) / (1000 * 60 * 60);

          // Clear local state
          setIsTimerRunning(false);
          setJobStartTime(null);
          setElapsedSeconds(0);
          localStorage.removeItem(timerStartKey);
          localStorage.removeItem(timerJobKey);
          
          if (isCompletion) {
              const estLabor = selectedJob.expenses?.manHours || 0;
              const estInventory = selectedJob.materials?.inventory ? [...selectedJob.materials.inventory] : [];
              const ocSets = selectedJob.materials?.openCellSets || 0;
              const ccSets = selectedJob.materials?.closedCellSets || 0;
              
              setActuals({
                  openCellSets: selectedJob.actuals?.openCellSets ?? (ocSets ? NaN : 0),
                  closedCellSets: selectedJob.actuals?.closedCellSets ?? (ccSets ? NaN : 0),
                  openCellStrokes: selectedJob.actuals?.openCellStrokes || 0,
                  closedCellStrokes: selectedJob.actuals?.closedCellStrokes || 0,
                  laborHours: selectedJob.actuals?.laborHours || round2(parseFloat((estLabor || sessionDurationHours).toFixed(2))),
                  inventory: selectedJob.actuals?.inventory ?? estInventory.map(item => ({ ...item, quantity: NaN })),
                  notes: selectedJob.actuals?.notes || ''
              });
              setShowCompletionModal(true);
          }
      } catch (e: any) {
          setBanner({ type: 'error', message: `Error updating timer: ${e.message || 'Unknown error'}` });
      } finally {
          setIsSyncingTime(false);
      }
  };

  const handleCompleteJobSubmit = async () => {
      if (!selectedJob) return;
      setBanner(null);
      setIsCompleting(true);
      
      try {
        const activeSession = session || getActiveSession();
        if (!activeSession?.spreadsheetId) {
            throw new Error("Session expired. Please sign out and back in.");
        }

        const values = [actuals.openCellSets, actuals.closedCellSets, actuals.laborHours,
          actuals.openCellStrokes, actuals.closedCellStrokes, ...actuals.inventory.map(item => item.quantity)];
        if (values.some(value => !Number.isFinite(value) || value < 0)) {
          throw new Error('Enter a non-negative quantity for each material. Use 0 for unused materials.');
        }
        const success = await completeJob(selectedJob.id, actuals, selectedJob.completionVersion ?? 0);

        if (success) {
            setShowCompletionModal(false);
            setSelectedJobId(null);
            setBanner({ type: 'success', message: 'Actual usage saved and inventory reconciled.' });
            setTimeout(() => setBanner(null), 4000);
            try {
                await onSync();
            } catch (e) {
                console.error("Sync failed after completion", e);
            }
        } else {
            setBanner({ type: 'error', message: 'Error syncing completion. Please check your internet connection.' });
        }
      } catch (error: any) {
         console.error("Completion Error:", error);
         setBanner({ type: 'error', message: error.message || "Unknown completion error" });
      } finally {
         setIsCompleting(false);
      }
  };

  const handleQuickUnlock = async () => {
      setIsUnlocking(true);
      try {
          await onSync();
          setIsDeviceLocked(false);
      } finally {
          setIsUnlocking(false);
      }
  };

  // --- QUICK DEVICE UNLOCK SCREEN FOR RETURNING WORKERS ---
  if (isDeviceLocked) {
      return (
        <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
            <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center space-y-6 shadow-2xl">
                <div className="w-16 h-16 rounded-2xl bg-slate-800 flex items-center justify-center mx-auto text-brand-yellow">
                    <Lock className="w-8 h-8" />
                </div>
                <div>
                    <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Device Locked</p>
                    <h2 className="text-2xl font-black mt-1">{workerName}</h2>
                    {session?.email && (
                        <p className="text-sm text-slate-400 mt-1">{session.email}</p>
                    )}
                </div>
                <div className="space-y-3 pt-2">
                    <button
                        type="button"
                        onClick={handleQuickUnlock}
                        disabled={isUnlocking}
                        className="primary w-full min-h-[48px]"
                    >
                        {isUnlocking ? (
                            <><Loader2 className="w-5 h-5 animate-spin" /> Syncing shift…</>
                        ) : (
                            <><Unlock className="w-5 h-5" /> Resume as {workerName}</>
                        )}
                    </button>
                    <button
                        type="button"
                        onClick={onLogout}
                        disabled={isUnlocking}
                        className="w-full min-h-[48px] rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                    >
                        <LogOut className="w-4 h-4" /> Switch crew member
                    </button>
                </div>
            </div>
        </div>
      );
  }

  // --- JOB DETAIL VIEW ---
  if (selectedJob) {
      return (
        <div className="min-h-screen bg-slate-50 text-slate-900 pb-28 animate-in slide-in-from-right-4 duration-300">
            {/* Same detail view logic as before ... keeping it consistent */}
            <div className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-sm">
                <div className="max-w-3xl mx-auto px-4 py-4 flex justify-between items-center">
                    <button 
                        onClick={() => !isTimerRunning && setSelectedJobId(null)} 
                        disabled={isTimerRunning}
                        className={`flex items-center gap-2 font-bold transition-colors ${isTimerRunning ? 'text-slate-300' : 'text-slate-500 hover:text-slate-900'}`}
                    >
                        <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center">
                            <ChevronLeft className="w-5 h-5" />
                        </div>
                        <span className="text-sm uppercase tracking-wider">Back</span>
                    </button>
                    <div className="text-right">
                        <div className="text-[10px] text-slate-400 font-black uppercase tracking-widest">Work Order</div>
                        <div className="text-lg font-black text-slate-900">#{selectedJob.id.substring(0,8).toUpperCase()}</div>
                    </div>
                </div>
                
                {/* Time Clock Bar */}
                <div className={`p-4 ${isTimerRunning ? 'bg-red-50 border-b border-red-100' : 'bg-slate-50 border-b border-slate-100'}`}>
                    <div className="max-w-3xl mx-auto flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <Clock className={`w-6 h-6 ${isTimerRunning ? 'text-brand animate-pulse' : 'text-slate-400'}`} />
                            <div>
                                <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">Time Clock</div>
                                <div className={`text-xl font-mono font-black ${isTimerRunning ? 'text-brand' : 'text-slate-600'}`}>
                                    {isTimerRunning ? formatTime(elapsedSeconds) : '00:00:00'}
                                </div>
                            </div>
                        </div>
                        <div className="flex gap-2">
                            {selectedJob.executionStatus === 'Completed' ? (
                                <button 
                                    onClick={() => {
                                        // Allow editing completion details without timer
                                        setActuals({
                                            openCellSets: selectedJob.actuals?.openCellSets || 0,
                                            closedCellSets: selectedJob.actuals?.closedCellSets || 0,
                                            openCellStrokes: selectedJob.actuals?.openCellStrokes || 0,
                                            closedCellStrokes: selectedJob.actuals?.closedCellStrokes || 0,
                                            laborHours: selectedJob.actuals?.laborHours || 0,
                                            inventory: selectedJob.actuals?.inventory || [],
                                            notes: selectedJob.actuals?.notes || ''
                                        });
                                        setShowCompletionModal(true);
                                    }}
                                    className="bg-slate-900 text-white px-6 py-2 rounded-xl font-black text-xs uppercase tracking-widest flex items-center gap-2"
                                >
                                    Edit Details
                                </button>
                            ) : !isTimerRunning ? (
                                <button 
                                    disabled={isSyncingTime}
                                    onClick={handleStartTimer}
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-2 rounded-xl font-black text-xs uppercase tracking-widest flex items-center gap-2 shadow-lg shadow-emerald-200"
                                >
                                    <Play className="w-4 h-4 fill-current" /> Start Job
                                </button>
                            ) : (
                                <>
                                    <button 
                                        onClick={() => handleStopTimer(false)}
                                        disabled={isSyncingTime}
                                        className="bg-slate-200 hover:bg-slate-300 text-slate-700 px-4 py-2 rounded-xl font-bold text-xs uppercase tracking-widest flex items-center gap-2"
                                    >
                                        {isSyncingTime ? <Loader2 className="w-4 h-4 animate-spin"/> : "Pause / End Day"}
                                    </button>
                                    <button 
                                        onClick={() => handleStopTimer(true)}
                                        disabled={isSyncingTime}
                                        className="bg-brand hover:bg-brand-hover text-white px-4 py-2 rounded-xl font-bold text-xs uppercase tracking-widest flex items-center gap-2 shadow-lg shadow-red-200"
                                    >
                                        <CheckCircle2 className="w-4 h-4" /> Complete Job
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            <div className="max-w-3xl mx-auto p-4 space-y-6">
                
                {/* Completed Banner */}
                {selectedJob.executionStatus === 'Completed' && (
                    <div className="bg-emerald-100 border border-emerald-200 p-4 rounded-xl flex items-center gap-3 text-emerald-800">
                        <CheckCircle2 className="w-6 h-6" />
                        <div>
                            <div className="font-black uppercase text-xs tracking-widest">Job Completed</div>
                            <div className="text-sm">Submitted by {selectedJob.actuals?.completedBy} on {new Date(selectedJob.actuals?.completionDate || "").toLocaleDateString()}</div>
                        </div>
                    </div>
                )}

                {banner && (
                    <div className={`p-4 rounded-xl border text-sm font-bold flex items-center justify-between ${banner.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'}`}>
                        <span>{banner.message}</span>
                        <button type="button" onClick={() => setBanner(null)} className="text-xs uppercase tracking-wider opacity-70 hover:opacity-100">Dismiss</button>
                    </div>
                )}

                {/* Primary Actions */}
                <div className="grid grid-cols-2 gap-4">
                    <a 
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(selectedJob.customer.address + ' ' + selectedJob.customer.zip)}`} 
                        target="_blank" 
                        rel="noopener noreferrer" 
                        className="bg-white active:bg-slate-50 text-slate-900 border border-slate-200 p-4 rounded-2xl shadow-sm flex flex-col items-center justify-center gap-2 transition-transform active:scale-95"
                    >
                        <MapPin className="w-6 h-6 text-brand" /> 
                        <span className="font-bold text-sm uppercase tracking-wide">GPS Map</span>
                    </a>
                    {isSafeHttpsUrl(selectedJob.workOrderSheetUrl) ? (
                         <a 
                            href={selectedJob.workOrderSheetUrl} 
                            target="_blank" 
                            rel="noopener noreferrer" 
                            className="bg-white active:bg-slate-50 text-slate-900 border border-slate-200 p-4 rounded-2xl shadow-sm flex flex-col items-center justify-center gap-2 transition-transform active:scale-95"
                        >
                             <FileText className="w-6 h-6 text-emerald-600" /> 
                             <span className="font-bold text-sm uppercase tracking-wide">Work Order</span>
                         </a>
                    ) : (
                         <button
                            type="button"
                            onClick={() => generateWorkOrderPDF(state, selectedJob)}
                            className="bg-white active:bg-slate-50 text-slate-900 border border-slate-200 p-4 rounded-2xl shadow-sm flex flex-col items-center justify-center gap-2 transition-transform active:scale-95"
                         >
                             <FileText className="w-6 h-6 text-emerald-600" /> 
                             <span className="font-bold text-sm uppercase tracking-wide">Work Order PDF</span>
                         </button>
                    )}
                </div>

                {/* Customer Info Card */}
                <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200">
                    <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                        <User className="w-4 h-4" /> Client & Location
                    </h3>
                    <div>
                        <div className="text-2xl font-black text-slate-900 mb-1">{selectedJob.customer.name}</div>
                        <div className="text-slate-500 font-medium text-lg leading-snug">
                            {selectedJob.customer.address}<br/>
                            {selectedJob.customer.city}, {selectedJob.customer.state} {selectedJob.customer.zip}
                        </div>
                    </div>
                </div>

                {/* Scope Card */}
                <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200">
                    <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2"> 
                        <HardHat className="w-4 h-4"/> Install Specifications
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {selectedJob.results.totalWallArea > 0 && (
                            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                                <div className="text-[10px] text-brand font-black uppercase tracking-widest mb-1">Walls</div>
                                <div className="text-slate-900 font-bold text-lg leading-tight">{selectedJob.wallSettings.type}</div>
                                <div className="text-slate-600 font-medium text-sm mt-1">@ {selectedJob.wallSettings.thickness}" Depth</div>
                                <div className="mt-3 pt-3 border-t border-slate-200 text-xs font-bold text-slate-400 text-right">{Math.round(selectedJob.results.totalWallArea).toLocaleString()} sqft</div>
                            </div>
                        )}
                        {selectedJob.results.totalRoofArea > 0 && (
                            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100">
                                <div className="text-[10px] text-brand font-black uppercase tracking-widest mb-1">Roof / Ceiling</div>
                                <div className="text-slate-900 font-bold text-lg leading-tight">{selectedJob.roofSettings.type}</div>
                                <div className="text-slate-600 font-medium text-sm mt-1">@ {selectedJob.roofSettings.thickness}" Depth</div>
                                <div className="mt-3 pt-3 border-t border-slate-200 text-xs font-bold text-slate-400 text-right">{Math.round(selectedJob.results.totalRoofArea).toLocaleString()} sqft</div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Load List Card */}
                <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-200">
                    <h3 className="text-xs font-black text-slate-400 uppercase tracking-widest mb-4 flex items-center gap-2">
                        <Package className="w-4 h-4" /> Truck Load List
                    </h3>
                    <div className="space-y-3">
                         {selectedJob.materials?.openCellSets > 0 && (
                             <div className="flex justify-between items-center p-4 bg-slate-50 rounded-2xl border border-slate-100">
                                 <div>
                                     <span className="font-bold text-slate-700 block">Open Cell Foam</span>
                                     <span className="text-[10px] text-slate-400 font-black uppercase tracking-wider">
                                         Est. {selectedJob.results.openCellStrokes?.toLocaleString()} Strokes
                                     </span>
                                 </div>
                                 <span className="bg-white px-3 py-1 rounded-lg border border-slate-200 text-brand font-black shadow-sm">{selectedJob.materials.openCellSets.toFixed(2)} Sets</span>
                             </div>
                         )}
                         {selectedJob.materials?.closedCellSets > 0 && (
                             <div className="flex justify-between items-center p-4 bg-slate-50 rounded-2xl border border-slate-100">
                                 <div>
                                     <span className="font-bold text-slate-700 block">Closed Cell Foam</span>
                                     <span className="text-[10px] text-slate-400 font-black uppercase tracking-wider">
                                         Est. {selectedJob.results.closedCellStrokes?.toLocaleString()} Strokes
                                     </span>
                                 </div>
                                 <span className="bg-white px-3 py-1 rounded-lg border border-slate-200 text-brand font-black shadow-sm">{selectedJob.materials.closedCellSets.toFixed(2)} Sets</span>
                             </div>
                         )}
                         {selectedJob.materials?.inventory?.map((item) => (
                             <div key={item.id} className="flex justify-between items-center p-4 bg-slate-50 rounded-2xl border border-slate-100">
                                 <span className="font-bold text-slate-700">{item.name}</span>
                                 <span className="text-slate-500 font-bold">{item.quantity} {item.unit}</span>
                             </div>
                         ))}
                    </div>
                </div>

                {/* Notes Card */}
                {selectedJob.notes && (
                    <div className="bg-amber-50 p-6 rounded-3xl shadow-sm border border-amber-100">
                        <h3 className="text-xs font-black text-amber-600 uppercase tracking-widest mb-2 flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4" /> Job Notes
                        </h3>
                        <p className="text-amber-900 text-sm font-medium leading-relaxed">
                            {selectedJob.notes}
                        </p>
                    </div>
                )}
            </div>

            {/* Completion Modal */}
            {showCompletionModal && (
                <div className="fixed inset-0 bg-slate-900/90 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-3xl w-full max-w-md p-8 shadow-2xl animate-in fade-in zoom-in duration-300 max-h-[90vh] overflow-y-auto">
                        <h3 className="text-xl font-black text-slate-900 uppercase tracking-tight mb-6">{selectedJob.executionStatus === 'Completed' ? 'Correct job usage' : 'Complete job'}</h3>
                        <p className="text-sm text-slate-600 mb-4">Enter total quantities used for the entire job. Inventory adjusts by the difference.</p>
                        {banner?.type === 'error' && <p className="mb-4 text-red-700" role="alert">{banner.message}</p>}
                        
                        <div className="space-y-6">
                            <div>
                                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">Total Labor Hours</label>
                                <input 
                                    type="number" 
                                    value={actuals.laborHours || ''} 
                                    onChange={(e) => setActuals({...actuals, laborHours: parseFloat(e.target.value) || 0})}
                                    className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl font-bold text-2xl text-center focus:ring-4 focus:ring-brand/20 outline-none"
                                />
                            </div>

                            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 space-y-4">
                                <h4 className="text-xs font-black text-slate-900 uppercase tracking-widest border-b border-slate-200 pb-2">Material Usage (Sets)</h4>
                                <div>
                                    <label className="text-xs font-bold text-slate-500 flex justify-between mb-1"><span>Open Cell</span> <span>Est: {selectedJob.materials?.openCellSets.toFixed(2)}</span></label>
                                    <input 
                                        type="number" min="0" step="0.01" inputMode="decimal"
                                        value={Number.isFinite(actuals.openCellSets) ? actuals.openCellSets : ''}
                                        onChange={(e) => setActuals({...actuals, openCellSets: e.target.valueAsNumber})}
                                        placeholder="0.00"
                                        className="w-full p-4 bg-white border border-slate-200 rounded-xl font-bold text-lg text-slate-900 focus:ring-2 focus:ring-brand outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-slate-500 flex justify-between mb-1"><span>Closed Cell</span> <span>Est: {selectedJob.materials?.closedCellSets.toFixed(2)}</span></label>
                                    <input 
                                        type="number" min="0" step="0.01" inputMode="decimal"
                                        value={Number.isFinite(actuals.closedCellSets) ? actuals.closedCellSets : ''}
                                        onChange={(e) => setActuals({...actuals, closedCellSets: e.target.valueAsNumber})}
                                        placeholder="0.00"
                                        className="w-full p-4 bg-white border border-slate-200 rounded-xl font-bold text-lg text-slate-900 focus:ring-2 focus:ring-brand outline-none"
                                    />
                                </div>
                            </div>

                            {actuals.inventory.map((item, index) => (
                                <label key={item.id} className="block text-sm font-bold text-slate-800">
                                    {item.name} ({item.unit})
                                    <span className="ml-2 font-normal text-slate-600">
                                      Planned {selectedJob.materials.inventory.find(line => line.id === item.id)?.quantity ?? 0}
                                    </span>
                                    <input type="number" min="0" step="0.01" inputMode="decimal"
                                      className="mt-2 w-full min-h-[48px] rounded-xl bg-slate-50 p-3 text-lg"
                                      value={Number.isFinite(item.quantity) ? item.quantity : ''}
                                      onChange={event => {
                                        const quantity = event.target.valueAsNumber;
                                        setActuals(prev => ({ ...prev, inventory: prev.inventory.map((line, i) =>
                                          i === index ? { ...line, quantity } : line) }));
                                      }} />
                                </label>
                            ))}

                            {extraOptions.length > 0 && (
                              <label className="block text-sm font-bold text-slate-800">
                                Extra supplies used
                                <select value="" onChange={event => addSupply(event.target.value)}
                                  className="mt-2 w-full min-h-[48px] rounded-xl bg-slate-50 px-3 text-base">
                                  <option value="">Add a warehouse item</option>
                                  {extraOptions.map(option => (
                                    <option key={option.id} value={option.id}>{option.name} ({option.unit})</option>
                                  ))}
                                </select>
                              </label>
                            )}

                            {/* STROKE COUNTS */}
                            <div className="p-4 bg-sky-50 rounded-2xl border border-sky-100 space-y-4">
                                <h4 className="text-xs font-black text-sky-900 uppercase tracking-widest border-b border-sky-200 pb-2">Machine Counters (Strokes)</h4>
                                <div>
                                    <label className="text-xs font-bold text-sky-700 flex justify-between mb-1"><span>Open Cell Strokes</span> <span>Est: {selectedJob.results.openCellStrokes?.toLocaleString()}</span></label>
                                    <input 
                                        type="number"
                                        value={actuals.openCellStrokes || ''} 
                                        onChange={(e) => setActuals({...actuals, openCellStrokes: parseInt(e.target.value) || 0})}
                                        placeholder="0"
                                        className="w-full p-4 bg-white border border-sky-200 rounded-xl font-bold text-lg text-sky-900 focus:ring-2 focus:ring-sky-500 outline-none"
                                    />
                                </div>
                                <div>
                                    <label className="text-xs font-bold text-sky-700 flex justify-between mb-1"><span>Closed Cell Strokes</span> <span>Est: {selectedJob.results.closedCellStrokes?.toLocaleString()}</span></label>
                                    <input 
                                        type="number"
                                        value={actuals.closedCellStrokes || ''} 
                                        onChange={(e) => setActuals({...actuals, closedCellStrokes: parseInt(e.target.value) || 0})}
                                        placeholder="0"
                                        className="w-full p-4 bg-white border border-sky-200 rounded-xl font-bold text-lg text-sky-900 focus:ring-2 focus:ring-sky-500 outline-none"
                                    />
                                </div>
                            </div>

                            {/* CREW NOTES */}
                            <div>
                                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1 flex items-center gap-1">
                                    <MessageSquare className="w-3 h-3"/> Crew Notes / Issues
                                </label>
                                <textarea
                                    className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl font-medium text-sm text-slate-900 focus:ring-2 focus:ring-brand outline-none resize-none h-24"
                                    placeholder="Mention any issues, extra materials used, or specific details for the office..."
                                    value={actuals.notes}
                                    onChange={(e) => setActuals({...actuals, notes: e.target.value})}
                                />
                            </div>

                            <div className="flex gap-3 pt-4">
                                <button onClick={() => setShowCompletionModal(false)} disabled={isCompleting} className="flex-1 p-4 border-2 border-slate-100 rounded-2xl font-black uppercase text-xs tracking-widest text-slate-400 hover:bg-slate-50">Cancel</button>
                                <button onClick={handleCompleteJobSubmit} disabled={isCompleting} className="flex-1 p-4 bg-brand text-white rounded-2xl font-black uppercase text-xs tracking-widest hover:bg-brand-hover shadow-lg shadow-red-200 flex items-center justify-center gap-2">
                                    {isCompleting ? <Loader2 className="w-4 h-4 animate-spin"/> : selectedJob.executionStatus === 'Completed' ? 'Save correction' : 'Submit & finish'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
      );
  }

  // --- JOB LIST VIEW ---
  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 pb-20">
        
        {/* Header */}
        <header className="crew-header bg-brand-black text-white p-4 sm:p-6 pb-12 sm:pb-12 relative overflow-hidden">
            <div className="relative z-10 flex justify-between flex-wrap gap-3 items-center mb-6">
                <BrandLogo />
                <div className="flex gap-2">
                    <div className="text-right">
                        <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">Status</div>
                        <div className="text-xs font-bold text-emerald-400 flex items-center justify-end gap-1">
                            {syncStatus === 'syncing' ? <RefreshCw className="w-3 h-3 animate-spin"/> : <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></div>}
                            {syncStatus === 'syncing' ? 'Syncing…' : syncStatus === 'error' ? 'Offline' : syncStatus === 'success' ? 'Synced' : syncStatus === 'pending' ? 'Pending' : 'Ready'}
                        </div>
                    </div>
                    {installPrompt && (
                        <button
                            type="button"
                            onClick={onInstall}
                            aria-label={isIOS ? 'Add to iPhone Home Screen' : 'Install App'}
                            title={isIOS ? 'Add to iPhone Home Screen' : 'Install App'}
                            className="min-w-[44px] min-h-[44px] p-2 bg-emerald-500/20 text-emerald-400 rounded-xl hover:bg-emerald-500/40 transition-colors flex items-center justify-center"
                        >
                            <Download className="w-5 h-5" />
                        </button>
                    )}
                    <button
                        type="button"
                        aria-label="Lock device screen"
                        title="Quick lock device"
                        onClick={() => setIsDeviceLocked(true)}
                        className="min-w-[44px] min-h-[44px] p-2 bg-slate-800 rounded-xl text-slate-300 hover:text-white hover:bg-slate-700 transition-colors flex items-center justify-center"
                    >
                        <Lock className="w-5 h-5" />
                    </button>
                    <button aria-label="Sign out" onClick={onLogout} className="min-w-[44px] min-h-[44px] p-2 bg-slate-800 rounded-xl text-slate-400 hover:text-white hover:bg-slate-700 transition-colors flex items-center justify-center">
                        <LogOut className="w-5 h-5" />
                    </button>
                </div>
            </div>
            <div className="relative z-10 flex justify-between items-center flex-wrap gap-3">
                <div>
                    <h1 className="text-2xl font-black mb-1">Crew dashboard</h1>
                    <p className="text-slate-400 text-sm font-medium">
                        Signed in as <span className="text-white font-semibold">{workerName}</span> · Select a work order to begin.
                    </p>
                </div>
                <button 
                    onClick={() => setShowHistory(!showHistory)}
                    className={`min-h-[44px] text-xs font-bold uppercase tracking-widest px-3.5 py-2 rounded-lg border transition-colors flex items-center gap-2 ${showHistory ? 'bg-white text-slate-900 border-white' : 'bg-transparent text-slate-400 border-slate-700 hover:border-slate-500'}`}
                >
                    <History className="w-4 h-4" /> {showHistory ? 'Hide history' : 'History'}
                </button>
            </div>
        </header>

        {/* List */}
        <div className="px-4 -mt-8 relative z-20 space-y-4 max-w-2xl mx-auto">
            {displayedJobs.length === 0 ? (
                <div className="bg-white rounded-3xl p-10 text-center shadow-lg border border-slate-100">
                    <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4 text-slate-400">
                        <CheckCircle2 className="w-8 h-8" />
                    </div>
                    <h3 className="text-lg font-black text-slate-900 mb-2">{showHistory ? 'No completed jobs' : 'All caught up!'}</h3>
                    <p className="text-slate-500 text-sm">{showHistory ? 'Completed work orders will appear here.' : 'No pending work orders assigned.'}</p>
                    {!showHistory && (
                        <button onClick={() => onSync()} className="mt-6 text-brand font-bold text-xs uppercase tracking-widest flex items-center justify-center gap-2 hover:underline">
                            <RefreshCw className="w-4 h-4" /> Refresh list
                        </button>
                    )}
                </div>
            ) : (
                displayedJobs.map(job => (
                    <button 
                        key={job.id}
                        onClick={() => setSelectedJobId(job.id)}
                        className={`w-full bg-white p-6 rounded-3xl shadow-sm border border-slate-200 text-left hover:scale-[1.02] transition-transform active:scale-95 group relative overflow-hidden ${job.executionStatus === 'Completed' ? 'opacity-80 hover:opacity-100' : ''}`}
                    >
                        <div className={`absolute top-0 left-0 w-1 h-full transition-colors ${job.executionStatus === 'Completed' ? 'bg-emerald-500' : 'bg-slate-200 group-hover:bg-brand'}`}></div>
                        <div className="flex justify-between items-start mb-4 pl-4">
                            <div>
                                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1 flex items-center gap-2">
                                    Work Order {job.executionStatus === 'Completed' && <span className="bg-emerald-100 text-emerald-600 px-1.5 py-0.5 rounded">DONE</span>}
                                </div>
                                <div className="text-xl font-black text-slate-900">#{job.id.substring(0,8).toUpperCase()}</div>
                            </div>
                            <div className="bg-slate-50 p-2 rounded-xl text-slate-400 group-hover:text-brand transition-colors">
                                <ArrowRight className="w-5 h-5" />
                            </div>
                        </div>
                        <div className="pl-4 space-y-2">
                             <div className="flex items-center gap-2 text-sm font-bold text-slate-700">
                                <User className="w-4 h-4 text-slate-400" /> {job.customer.name}
                             </div>
                             <div className="flex items-center gap-2 text-sm font-medium text-slate-500">
                                <MapPin className="w-4 h-4 text-slate-400" /> {job.customer.city}, {job.customer.state}
                             </div>
                             <div className="flex items-center gap-2 text-sm font-medium text-slate-500">
                                <Calendar className="w-4 h-4 text-slate-400" /> {job.scheduledDate ? new Date(job.scheduledDate).toLocaleDateString() : "Unscheduled"}
                             </div>
                        </div>
                    </button>
                ))
            )}
        </div>
    </div>
  );
};
