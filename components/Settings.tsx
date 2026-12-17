
import React from 'react';
import { Save, Loader2, ArrowRight } from 'lucide-react';
import { CalculatorState } from '../types';

interface SettingsProps {
  state: CalculatorState;
  onUpdateState: (newState: Partial<CalculatorState>) => void;
  onManualSync: () => void;
  syncStatus: string;
  onNext?: () => void; // Optional callback for onboarding flow
  username?: string; 
}

export const Settings: React.FC<SettingsProps> = ({ state, onUpdateState, onManualSync, syncStatus, onNext }) => {
  
  const handleSave = () => {
     onManualSync();
     if (onNext) onNext();
  };

  return (
     <div className="max-w-2xl mx-auto space-y-6 animate-in fade-in zoom-in duration-200">
         <div className="flex justify-between items-end mb-2">
             <div>
                <h2 className="text-2xl font-black text-slate-900 uppercase tracking-tight">System settings</h2>
                <p className="text-slate-500 font-medium text-sm">Configure material yields, stroke counts, and baseline costs.</p>
             </div>
         </div>
         <div className="bg-white p-8 rounded-3xl border shadow-sm space-y-8">
             
             {/* Note about Team & Crew Access */}
             <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs text-slate-600 font-medium">
                Open <strong>Account → Company profile</strong> to invite individual crew members, manage access, and review field activity.
             </div>

             <div className="space-y-6">
                <h3 className="font-black text-slate-900 uppercase text-base border-b border-slate-100 pb-3">Material yields & strokes</h3>
                
                {/* Yields */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div> <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">Open cell yield (bdft)</label> <input type="number" value={state.yields.openCell} onChange={(e) => onUpdateState({ yields: { ...state.yields, openCell: parseFloat(e.target.value) } })} className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl font-bold focus:ring-brand outline-none" /> </div>
                    <div> <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">Closed cell yield (bdft)</label> <input type="number" value={state.yields.closedCell} onChange={(e) => onUpdateState({ yields: { ...state.yields, closedCell: parseFloat(e.target.value) } })} className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl font-bold focus:ring-brand outline-none" /> </div>
                </div>

                {/* Stroke Counts */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                    <div> <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">OC strokes per set</label> <input type="number" value={state.yields.openCellStrokes || 6600} onChange={(e) => onUpdateState({ yields: { ...state.yields, openCellStrokes: parseFloat(e.target.value) } })} className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl font-bold focus:ring-brand outline-none text-slate-600" /> </div>
                    <div> <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">CC strokes per set</label> <input type="number" value={state.yields.closedCellStrokes || 6600} onChange={(e) => onUpdateState({ yields: { ...state.yields, closedCellStrokes: parseFloat(e.target.value) } })} className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl font-bold focus:ring-brand outline-none text-slate-600" /> </div>
                </div>
             </div>

             <div className="space-y-6">
                <h3 className="font-black text-slate-900 uppercase text-base border-b border-slate-100 pb-3">Unit costs</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div> <label className="block text-[10px] font-black text-slate-400 uppercase mb-2 ml-1">Open cell cost/set</label> <input type="number" value={state.costs.openCell} onChange={(e) => onUpdateState({ costs: { ...state.costs, openCell: parseFloat(e.target.value) } })} className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl font-bold focus:ring-brand outline-none" /> </div>
                    <div> <label className="block text-[10px] font-black text-slate-400 uppercase mb-2 ml-1">Closed cell cost/set</label> <input type="number" value={state.costs.closedCell} onChange={(e) => onUpdateState({ costs: { ...state.costs, closedCell: parseFloat(e.target.value) } })} className="w-full p-4 bg-slate-50 border border-slate-200 rounded-2xl font-bold focus:ring-brand outline-none" /> </div>
                </div>
             </div>
             
             <div className="pt-4 border-t border-slate-100 flex justify-end">
                <button 
                    onClick={handleSave}
                    className="primary w-full md:w-auto"
                >
                    {syncStatus === 'syncing' ? <Loader2 className="w-4 h-4 animate-spin"/> : (
                         onNext ? (
                            <>Save and set up inventory <ArrowRight className="w-4 h-4"/></>
                        ) : (
                            <><Save className="w-4 h-4" /> Save settings</>
                        )
                    )}
                </button>
             </div>
         </div>
     </div>
  );
};
