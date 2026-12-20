import React, { useRef } from 'react';
import { Plus, RotateCcw } from 'lucide-react';
import {
  AdditionalArea,
  AreaType,
  CalculationMode,
  EstimateDraft,
  EstimateDraftInputs,
} from '../../../types';
import { MeasurementInput } from '../shared/MeasurementInput';

interface MeasurementStepProps {
  draft: EstimateDraft;
  errors: Record<string, string>;
  recentlyRemovedArea: { area: AdditionalArea; index: number } | null;
  onModeChange: (mode: CalculationMode) => void;
  onInputChange: <K extends keyof EstimateDraftInputs>(field: K, value: EstimateDraftInputs[K]) => void;
  onIncludeGablesChange: (value: boolean) => void;
  onMetalSurfaceChange: (value: boolean) => void;
  onAddArea: () => void;
  onEditArea: (index: number) => void;
  onUndoRemoveArea: () => void;
  onAdvanceNext: () => void;
}

const MODES: { value: CalculationMode; label: string }[] = [
  { value: CalculationMode.BUILDING, label: 'Building' },
  { value: CalculationMode.WALLS_ONLY, label: 'Walls' },
  { value: CalculationMode.FLAT_AREA, label: 'Flat' },
];

export const MeasurementStep: React.FC<MeasurementStepProps> = ({
  draft,
  errors,
  recentlyRemovedArea,
  onModeChange,
  onInputChange,
  onIncludeGablesChange,
  onMetalSurfaceChange,
  onAddArea,
  onEditArea,
  onUndoRemoveArea,
  onAdvanceNext,
}) => {
  const widthRef = useRef<HTMLInputElement>(null);
  const heightRef = useRef<HTMLInputElement>(null);
  const pitchRef = useRef<HTMLInputElement>(null);

  const isBuilding = draft.mode === CalculationMode.BUILDING;
  const isWallsOnly = draft.mode === CalculationMode.WALLS_ONLY;
  const isFlat = draft.mode === CalculationMode.FLAT_AREA;
  const isLegacyCustom = draft.mode === CalculationMode.CUSTOM;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[26px] leading-[1.15] font-bold tracking-[-0.03em] text-[#141211]">
          Measurements
        </h1>
        {errors.coverage && (
          <p role="alert" className="mt-2 text-sm font-semibold text-[#a81a20]">
            {errors.coverage}
          </p>
        )}
      </div>

      {/* Mode segmented control */}
      <div
        role="group"
        aria-label="Calculation mode"
        className="grid grid-cols-3 gap-1.5 p-1 bg-[#ebe4d9] rounded-[12px] border border-[#dfd9d0]"
      >
        {MODES.map((m) => {
          const active = draft.mode === m.value;
          return (
            <button
              key={m.value}
              type="button"
              aria-pressed={active}
              onClick={() => onModeChange(m.value)}
              className={`min-h-[48px] rounded-[9px] text-base font-bold transition-all ${
                active
                  ? 'bg-[#111113] text-white shadow-sm'
                  : 'text-[#615a53] hover:text-[#141211]'
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {isLegacyCustom && (
        <div className="p-3.5 rounded-[12px] bg-white border border-[#dfd9d0] text-sm text-[#4a443e]">
          This saved estimate uses Custom areas mode. Add or edit areas below, or switch to Building, Walls or Flat above.
        </div>
      )}

      {/* Primary dimensions */}
      {!isLegacyCustom && (
        <div className="bg-white rounded-[16px] border border-[#dfd9d0] p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <MeasurementInput
              id="meas-length"
              label={isWallsOnly ? 'Total linear feet' : 'Length'}
              unit="ft"
              value={draft.inputs.length}
              onChange={(v) => onInputChange('length', v)}
              error={errors.length}
              enterKeyHint="next"
              onEnterNext={() => {
                if (isWallsOnly) heightRef.current?.focus();
                else widthRef.current?.focus();
              }}
            />

            {!isWallsOnly && (
              <MeasurementInput
                id="meas-width"
                inputRef={widthRef}
                label="Width"
                unit="ft"
                value={draft.inputs.width}
                onChange={(v) => onInputChange('width', v)}
                error={errors.width}
                enterKeyHint={isFlat ? 'done' : 'next'}
                onEnterNext={() => {
                  if (isBuilding) heightRef.current?.focus();
                  else onAdvanceNext();
                }}
              />
            )}

            {(isBuilding || isWallsOnly) && (
              <MeasurementInput
                id="meas-wall-height"
                inputRef={heightRef}
                label="Wall height"
                unit="ft"
                value={draft.inputs.wallHeight}
                onChange={(v) => onInputChange('wallHeight', v)}
                error={errors.wallHeight}
                enterKeyHint={isWallsOnly ? 'done' : 'next'}
                onEnterNext={() => {
                  if (isBuilding && draft.inputs.pitchFormat !== 'flat') {
                    pitchRef.current?.focus();
                  } else {
                    onAdvanceNext();
                  }
                }}
              />
            )}

            {/* Roof pitch / slope control (hidden in Walls-only mode) */}
            {!isWallsOnly && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="meas-pitch" className="text-sm font-semibold text-[#141211]">
                    {isFlat ? 'Slope' : 'Roof pitch'}
                  </label>
                  <div className="flex items-center gap-1 text-xs font-semibold">
                    {(
                      [
                        { id: 'rise', label: '/12' },
                        { id: 'flat', label: 'Flat' },
                        { id: 'deg', label: 'Deg' },
                      ] as const
                    ).map((fmt) => {
                      const active = draft.inputs.pitchFormat === fmt.id;
                      return (
                        <button
                          key={fmt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            onInputChange('pitchFormat', fmt.id);
                            if (fmt.id === 'flat') {
                              onInputChange('roofPitch', '0');
                            } else if (draft.inputs.roofPitch === '0' || !draft.inputs.roofPitch) {
                              onInputChange('roofPitch', fmt.id === 'rise' ? '4' : '18');
                            }
                          }}
                          className={`min-h-[36px] min-w-[44px] px-2.5 rounded-[8px] transition-colors ${
                            active
                              ? 'bg-[#111113] text-white'
                              : 'bg-[#f4f0e9] text-[#615a53] hover:text-[#141211]'
                          }`}
                        >
                          {fmt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {draft.inputs.pitchFormat === 'flat' ? (
                  <div className="min-h-[52px] px-3.5 rounded-[10px] border border-[#dfd9d0] bg-[#f4f0e9] flex items-center justify-between text-base font-semibold text-[#141211]">
                    <span>Flat roof (0/12)</span>
                    <span className="text-sm text-[#615a53]">1.00×</span>
                  </div>
                ) : (
                  <div
                    className={`flex items-center min-h-[52px] bg-white rounded-[10px] border ${
                      errors.roofPitch
                        ? 'border-[#E60012]'
                        : 'border-[#92897f] focus-within:border-[#141211] focus-within:ring-2 focus-within:ring-[#a81a20]/20'
                    }`}
                  >
                    <input
                      ref={pitchRef}
                      id="meas-pitch"
                      type="text"
                      inputMode="decimal"
                      enterKeyHint="done"
                      value={draft.inputs.roofPitch}
                      placeholder={draft.inputs.pitchFormat === 'deg' ? '18' : '4'}
                      onFocus={(e) => {
                        if (e.currentTarget.value) e.currentTarget.select();
                      }}
                      onChange={(e) => {
                        const cleaned = e.target.value.replace(/[^0-9.]/g, '');
                        onInputChange('roofPitch', cleaned);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          onAdvanceNext();
                        }
                      }}
                      className="w-full min-h-[52px] px-3.5 bg-transparent text-base font-semibold text-[#141211] tabular-nums outline-none border-0"
                    />
                    <span className="pr-3.5 pl-1 text-sm font-semibold text-[#615a53] shrink-0">
                      {draft.inputs.pitchFormat === 'deg' ? '°' : '/12'}
                    </span>
                  </div>
                )}

                {errors.roofPitch && (
                  <p role="alert" className="text-sm font-medium text-[#a81a20]">
                    {errors.roofPitch}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Surface toggles */}
          <div className="pt-2 border-t border-[#dfd9d0] divide-y divide-[#dfd9d0]">
            {isBuilding && (
              <div className="flex items-center justify-between gap-4 py-2.5 min-h-[52px]">
                <div>
                  <div className="text-base font-semibold text-[#141211]">Include gables</div>
                  <div className="text-sm text-[#615a53]">Add triangular end-wall area from pitch</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.includeGables}
                  onClick={() => onIncludeGablesChange(!draft.includeGables)}
                  className={`min-w-[56px] min-h-[48px] flex items-center justify-end`}
                >
                  <span
                    className={`w-12 h-7 rounded-full p-0.5 flex items-center transition-colors ${
                      draft.includeGables ? 'bg-[#E60012] justify-end' : 'bg-[#cfc7bc] justify-start'
                    }`}
                  >
                    <span className="w-6 h-6 rounded-full bg-white shadow-sm block" />
                  </span>
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-4 py-2.5 min-h-[52px]">
              <div>
                <div className="text-base font-semibold text-[#141211]">Metal surface</div>
                <div className="text-sm text-[#615a53]">Add 15% corrugation coverage factor</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draft.isMetalSurface}
                onClick={() => onMetalSurfaceChange(!draft.isMetalSurface)}
                className="min-w-[56px] min-h-[48px] flex items-center justify-end"
              >
                <span
                  className={`w-12 h-7 rounded-full p-0.5 flex items-center transition-colors ${
                    draft.isMetalSurface ? 'bg-[#E60012] justify-end' : 'bg-[#cfc7bc] justify-start'
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-white shadow-sm block" />
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Compact Additional Areas list */}
      <section aria-labelledby="additional-areas-heading" className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 id="additional-areas-heading" className="text-sm font-bold text-[#615a53]">
            Additional areas{draft.additionalAreas.length > 0 ? ` (${draft.additionalAreas.length})` : ''}
          </h2>
        </div>

        {recentlyRemovedArea && (
          <div
            role="status"
            className="px-4 py-2.5 rounded-[12px] bg-[#111113] text-white flex items-center justify-between gap-3 text-sm"
          >
            <span>
              Removed {recentlyRemovedArea.area.type === AreaType.WALL ? 'wall' : 'roof'} area (
              {Math.round(recentlyRemovedArea.area.length * recentlyRemovedArea.area.width).toLocaleString()} ft²)
            </span>
            <button
              type="button"
              onClick={onUndoRemoveArea}
              className="min-h-[44px] px-3 rounded-[8px] font-bold text-[#D4AF37] hover:bg-white/10 inline-flex items-center gap-1.5 shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              Undo
            </button>
          </div>
        )}

        <div className="bg-white rounded-[16px] border border-[#dfd9d0] divide-y divide-[#dfd9d0] overflow-hidden">
          {draft.additionalAreas.map((area, idx) => {
            const sqFt = Math.round(area.length * area.width * 100) / 100;
            return (
              <button
                key={area.id || idx}
                type="button"
                onClick={() => onEditArea(idx)}
                className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-[#f4f0e9]/70 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-base font-semibold text-[#141211] truncate">
                    {area.type === AreaType.WALL ? 'Wall' : 'Roof'}
                    {area.description ? ` · ${area.description}` : ''}
                  </div>
                  <div className="text-sm text-[#615a53] tabular-nums">
                    {area.length} × {area.width} ft
                  </div>
                </div>
                <span className="text-base font-bold text-[#141211] tabular-nums shrink-0">
                  {sqFt.toLocaleString()} ft²
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onAddArea}
            className="w-full min-h-[52px] px-4 py-3 flex items-center gap-2 text-base font-bold text-[#a81a20] hover:bg-[#f4f0e9]/70 transition-colors"
          >
            <Plus className="w-5 h-5" />
            <span>Additional area</span>
          </button>
        </div>
      </section>
    </div>
  );
};
