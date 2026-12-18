
import React, { useState, useEffect } from 'react';
import { 
  Calendar, 
  User, 
  MapPin, 
  FileText, 
  HardHat, 
  Loader2,
  Wrench,
  Plus,
  Trash2,
  Users
} from 'lucide-react';
import { CalculatorState, CalculationResults, InvoiceLineItem, TeamMemberRecord } from '../types';
import { listTeamAndActivity } from '../services/api';

interface WorkOrderStageProps {
  state: CalculatorState;
  results: CalculationResults;
  isEdit: boolean;
  initialCrewIds?: string[];
  onUpdateState: (field: keyof CalculatorState, value: any) => void;
  onCancel: () => void;
  onConfirm: (lines: InvoiceLineItem[], assignedMemberIds?: string[]) => Promise<void>;
}

export const WorkOrderStage: React.FC<WorkOrderStageProps> = ({ 
  state, 
  results, 
  isEdit,
  initialCrewIds = [],
  onUpdateState, 
  onCancel, 
  onConfirm 
}) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [lines, setLines] = useState<InvoiceLineItem[]>([]);
  const [crewMembers, setCrewMembers] = useState<TeamMemberRecord[]>([]);
  const [selectedCrewIds, setSelectedCrewIds] = useState<string[]>(initialCrewIds);

  useEffect(() => {
    let active = true;
    listTeamAndActivity()
      .then((res) => {
        if (!active) return;
        setCrewMembers(res.members.filter((m) => m.status === 'active' && m.role === 'crew'));
      })
      .catch(() => {
        // Non-blocking: team assignment selector is optional
      });
    return () => {
      active = false;
    };
  }, []);

  const toggleCrewMember = (memberId: string) => {
    setSelectedCrewIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  // Initialize Default Lines on Mount
  useEffect(() => {
      const defaultLines: InvoiceLineItem[] = [];
      
      // 1. Scope Lines
      if (results.wallBdFt > 0) {
          defaultLines.push({
              id: 'wall',
              item: 'Wall Scope',
              description: `Install ${state.wallSettings.type} @ ${state.wallSettings.thickness}" depth.`,
              qty: `${Math.round(results.totalWallArea).toLocaleString()} sqft`,
              amount: 0
          });
      }
      if (results.roofBdFt > 0) {
          defaultLines.push({
              id: 'roof',
              item: 'Roof/Ceiling Scope',
              description: `Install ${state.roofSettings.type} @ ${state.roofSettings.thickness}" depth.`,
              qty: `${Math.round(results.totalRoofArea).toLocaleString()} sqft`,
              amount: 0
          });
      }

      // 2. Material Lines (With Stroke Counts)
      if (results.openCellSets > 0) {
          defaultLines.push({ 
              id: 'oc', 
              item: 'Open Cell Foam', 
              description: `Load Sets (Est. ${results.openCellStrokes.toLocaleString()} Strokes)`, 
              qty: `${results.openCellSets.toFixed(2)} Sets`, 
              amount: 0 
          });
      }
      if (results.closedCellSets > 0) {
          defaultLines.push({ 
              id: 'cc', 
              item: 'Closed Cell Foam', 
              description: `Load Sets (Est. ${results.closedCellStrokes.toLocaleString()} Strokes)`, 
              qty: `${results.closedCellSets.toFixed(2)} Sets`, 
              amount: 0 
          });
      }
      state.inventory.forEach((inv, i) => {
          defaultLines.push({ id: `inv-${i}`, item: inv.name, description: 'Warehouse Item', qty: `${inv.quantity} ${inv.unit}`, amount: 0 });
      });

      // 3. Equipment
      state.jobEquipment.forEach((eq, i) => {
          defaultLines.push({ id: `eq-${i}`, item: `EQUIPMENT: ${eq.name}`, description: 'Ensure Loaded', qty: '1', amount: 0 });
      });

      setLines(defaultLines);
  }, []);

  const updateLine = (index: number, field: keyof InvoiceLineItem, value: any) => {
      const newLines = [...lines];
      newLines[index] = { ...newLines[index], [field]: value };
      setLines(newLines);
  };

  const removeLine = (index: number) => setLines(lines.filter((_, i) => i !== index));
  
  const addLine = () => setLines([...lines, { id: Math.random().toString(), item: 'Custom Item', description: '', qty: '1', amount: 0 }]);

  const handleConfirm = async () => {
      setIsProcessing(true);
      try { await onConfirm(lines, selectedCrewIds); } finally { setIsProcessing(false); }
  };

  return (
    <div className="max-w-6xl mx-auto animate-in fade-in slide-in-from-bottom-4 duration-300">
      
      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <div>
           <h1 className="text-2xl font-black text-slate-900 uppercase tracking-tight">Review work order</h1>
           <p className="text-slate-500 text-sm font-medium">{isEdit ? 'Schedule or edit this job without deducting materials again.' : 'Confirming the sale deducts the estimated materials from inventory.'}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Main Form Area */}
        <div className="md:col-span-2 space-y-6">
            
            {/* Scheduling Card */}
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                <h2 className="flex items-center gap-2 text-sm font-black text-brand uppercase tracking-widest mb-4">
                   <Calendar className="w-5 h-5" /> Schedule
                </h2>
                <div>
                   <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Installation date</label>
                   <input 
                      type="date" 
                      className="w-full p-4 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-brand"
                      value={state.scheduledDate || ''}
                      onChange={(e) => onUpdateState('scheduledDate', e.target.value)}
                   />
                </div>
            </div>

            {/* Crew Assignment Card */}
            {crewMembers.length > 0 && (
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                  <h2 className="flex items-center gap-2 text-sm font-black text-brand uppercase tracking-widest mb-2">
                     <Users className="w-5 h-5" /> Assign field crew
                  </h2>
                  <p className="text-xs text-slate-500 mb-4">
                     Only selected crew members can see this job. Leave it unassigned to keep it visible to admins only.
                  </p>
                  <div className="space-y-2">
                     {crewMembers.map((member) => {
                       const checked = selectedCrewIds.includes(member.id);
                       return (
                         <label
                           key={member.id}
                           className={`flex items-center justify-between p-3.5 rounded-xl border cursor-pointer min-h-[48px] transition-colors ${
                             checked
                               ? 'bg-red-50/60 border-brand text-slate-900'
                               : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                           }`}
                         >
                           <div>
                             <div className="font-bold text-sm">{member.displayName}</div>
                             <div className="text-xs text-slate-500">{member.email}</div>
                           </div>
                           <input
                             type="checkbox"
                             checked={checked}
                             onChange={() => toggleCrewMember(member.id)}
                             className="w-5 h-5 accent-brand"
                           />
                         </label>
                       );
                     })}
                  </div>
              </div>
            )}

            {/* Crew Instructions Card */}
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                <h2 className="flex items-center gap-2 text-sm font-black text-brand uppercase tracking-widest mb-4">
                   <FileText className="w-5 h-5" /> Crew Instructions
                </h2>
                <div>
                   <label className="block text-xs font-bold text-slate-500 uppercase mb-2">Job notes, gate codes and hazards</label>
                   <textarea 
                      className="w-full h-24 p-4 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-700 outline-none focus:ring-2 focus:ring-brand resize-none"
                      placeholder="Enter specific details for the crew here..."
                      value={state.jobNotes || ''}
                      onChange={(e) => onUpdateState('jobNotes', e.target.value)}
                   />
                </div>
            </div>

            {/* EDITABLE LINE ITEMS TABLE */}
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                <div className="flex justify-between items-center mb-4">
                    <h2 className="text-sm font-black text-brand uppercase tracking-widest flex items-center gap-2">
                        <Wrench className="w-5 h-5" /> Work scope
                    </h2>
                    <button onClick={addLine} className="text-xs bg-red-50 hover:bg-red-100 text-brand font-bold px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1">
                        <Plus className="w-3 h-3"/> Add item
                    </button>
                </div>

                <div className="space-y-4">
                    {lines.map((line, idx) => (
                        <div key={idx} className="line-editor p-4 bg-slate-50 rounded-xl border border-slate-200 group hover:border-red-200 transition-colors">
                            <div className="flex justify-between items-start mb-2">
                                <input 
                                    type="text" 
                                    className="bg-transparent font-bold text-slate-800 text-sm w-full outline-none placeholder-slate-400"
                                    aria-label={`Line ${idx + 1} name`} value={line.item}
                                    onChange={(e) => updateLine(idx, 'item', e.target.value)}
                                    placeholder="Item / Task Name"
                                />
                                <button aria-label={`Remove line ${idx + 1}`} onClick={() => removeLine(idx)} className="text-slate-300 hover:text-red-500 transition-colors p-1 -mt-1 -mr-1">
                                    <Trash2 className="w-4 h-4"/>
                                </button>
                            </div>
                            
                            <textarea 
                                className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs text-slate-600 mb-3 outline-none focus:border-brand resize-none h-16 font-medium"
                                aria-label={`Line ${idx + 1} description`} value={line.description}
                                onChange={(e) => updateLine(idx, 'description', e.target.value)}
                                placeholder="Instructions for crew..."
                            />

                            <div>
                                <label className="block text-[9px] font-black text-slate-400 uppercase mb-1">Qty / Spec</label>
                                <input 
                                    type="text" 
                                    className="w-full bg-white border border-slate-200 rounded-lg p-2 text-xs font-bold text-slate-700 outline-none focus:border-brand"
                                    aria-label={`Line ${idx + 1} quantity`} value={line.qty}
                                    onChange={(e) => updateLine(idx, 'qty', e.target.value)}
                                />
                            </div>
                        </div>
                    ))}
                </div>
            </div>

        </div>

        {/* Sidebar Summary */}
        <div className="space-y-5">
            <div className="bg-[#111113] text-white p-5 rounded-2xl">
                <h3 className="text-sm font-bold text-[#cfc7bc] mb-3">Customer</h3>
                <div className="space-y-3">
                    <div className="flex items-start gap-3">
                        <User className="w-5 h-5 text-[#D4AF37] mt-0.5 shrink-0" />
                        <div>
                            <div className="font-bold text-lg">{state.customerProfile.name || 'Unknown'}</div>
                            {state.customerProfile.phone && (
                              <div className="text-sm text-[#cfc7bc]">{state.customerProfile.phone}</div>
                            )}
                        </div>
                    </div>
                    <div className="flex items-start gap-3">
                        <MapPin className="w-5 h-5 text-[#D4AF37] mt-0.5 shrink-0" />
                        <div className="text-sm text-[#cfc7bc] leading-relaxed">
                            {state.customerProfile.address || 'No Address'}
                            {(state.customerProfile.city || state.customerProfile.state || state.customerProfile.zip) && (
                              <>
                                <br/>
                                {state.customerProfile.city} {state.customerProfile.state} {state.customerProfile.zip}
                              </>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Planned Inventory Deduction Summary (Section 13) */}
            <div className="bg-white p-5 rounded-2xl border border-[#dfd9d0] space-y-3">
                <h3 className="text-base font-bold text-[#141211]">
                  Planned inventory deduction
                </h3>
                <div className="divide-y divide-[#dfd9d0] text-sm tabular-nums">
                  {results.closedCellSets > 0 && (
                    <div className="py-2 flex justify-between gap-3">
                      <span className="text-[#4a443e]">Closed-cell foam</span>
                      <span className="font-bold text-[#141211]">{results.closedCellSets.toFixed(2)} sets</span>
                    </div>
                  )}
                  {results.openCellSets > 0 && (
                    <div className="py-2 flex justify-between gap-3">
                      <span className="text-[#4a443e]">Open-cell foam</span>
                      <span className="font-bold text-[#141211]">{results.openCellSets.toFixed(2)} sets</span>
                    </div>
                  )}
                  {state.inventory.map((inv, idx) => (
                    <div key={inv.id || idx} className="py-2 flex justify-between gap-3">
                      <span className="text-[#4a443e] truncate">
                        {inv.name}
                        {!inv.warehouseItemId && <span className="text-xs text-[#615a53]"> (custom)</span>}
                      </span>
                      <span className="font-bold text-[#141211] shrink-0">
                        {inv.quantity} {inv.unit}
                      </span>
                    </div>
                  ))}
                  {results.closedCellSets === 0 && results.openCellSets === 0 && state.inventory.length === 0 && (
                    <div className="py-2 text-[#615a53]">No inventory items to deduct.</div>
                  )}
                </div>
                <p className="text-xs text-[#615a53] pt-1">
                  {isEdit
                    ? 'Saving edits to this work order will not deduct materials a second time.'
                    : 'Confirming this work order will atomically deduct these materials from warehouse stock.'}
                </p>
            </div>
        </div>
      </div>
      <div className="task-actions">
        <button type="button" onClick={onCancel} disabled={isProcessing} aria-label="Back to estimate">Back</button>
        <button type="button" onClick={handleConfirm} disabled={isProcessing} className="primary">
          {isProcessing ? <><Loader2 size={18} className="animate-spin" /> Confirming…</> : <><HardHat size={18} /> {isEdit ? 'Save work order' : 'Confirm sale & create work order'}</>}
        </button>
      </div>
    </div>
  );
};
