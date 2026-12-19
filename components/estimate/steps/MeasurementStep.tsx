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
    <div className="space-y-8">
      <div>
        <h1 className="text-[26px] leading-[1.15] font-bold tracking-[-0.03em] text-[#1F1E1B]">
          Measurements
        </h1>
        {errors.coverage && (
          <p role="alert" className="mt-2 text-sm font-medium text-[#B83232]">
            {errors.coverage}
          </p>
        )}
      </div>

      {/* Mode segmented control */}
      <div
        role="group"
        aria-label="Calculation mode"
        className="grid grid-cols-3 gap-1 p-1 bg-[#F2EFE9] rounded-[10px]"
      >
        {MODES.map((m) => {
          const active = draft.mode === m.value;
          return (
            <button
              key={m.value}
              type="button"
              aria-pressed={active}
              onClick={() => onModeChange(m.value)}
              className={`min-h-[44px] rounded-[8px] text-base transition-all duration-150 ${
                active
                  ? 'bg-[#262420] text-[#FAF9F6] font-semibold'
                  : 'text-[#5C5850] font-medium hover:text-[#1F1E1B]'
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {isLegacyCustom && (
        <div className="py-3 border-y border-[#E5E0D6] text-sm text-[#5C5850]">
          This saved estimate uses Custom areas mode. Add or edit areas below, or switch to
          Building, Walls, or Flat above.
        </div>
      )}

      {/* Primary dimensions directly on canvas (no outer white box) */}
      {!isLegacyCustom && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-5">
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

            {/* Roof pitch / slope control */}
            {!isWallsOnly && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="meas-pitch" className="text-sm font-medium text-[#5C5850]">
                    {isFlat ? 'Slope' : 'Roof pitch'}
                  </label>
                  <div className="flex items-center gap-1 text-xs font-medium">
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
                          className={`min-h-[44px] min-w-[44px] px-2.5 rounded-[8px] transition-colors duration-150 ${
                            active
                              ? 'bg-[#262420] text-[#FAF9F6] font-semibold'
                              : 'bg-[#F2EFE9] text-[#5C5850] hover:text-[#1F1E1B]'
                          }`}
                        >
                          {fmt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {draft.inputs.pitchFormat === 'flat' ? (
                  <div className="min-h-[48px] px-3.5 rounded-[9px] bg-[#F2EFE9] flex items-center justify-between text-base font-medium text-[#1F1E1B]">
                    <span>Flat roof (0/12)</span>
                    <span className="text-sm text-[#8E887D] tabular-nums">1.00×</span>
                  </div>
                ) : (
                  <div
                    className={`flex items-center min-h-[48px] rounded-[9px] border transition-colors duration-150 ${
                      errors.roofPitch
                        ? 'bg-[#FAF9F6] border-[#B83232]'
                        : 'bg-[#F2EFE9] border-transparent focus-within:bg-[#FAF9F6] focus-within:border-[#C9C2B5]'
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
                      className="w-full min-h-[48px] px-3.5 bg-transparent text-base font-medium text-[#1F1E1B] placeholder:text-[#8E887D] tabular-nums outline-none border-0"
                    />
                    <span className="pr-3.5 pl-1 text-sm font-medium text-[#8E887D] shrink-0">
                      {draft.inputs.pitchFormat === 'deg' ? '°' : '/12'}
                    </span>
                  </div>
                )}

                {errors.roofPitch && (
                  <p role="alert" className="text-sm font-medium text-[#B83232]">
                    {errors.roofPitch}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Surface toggles separated by hairline dividers */}
          <div className="border-t border-b border-[#E5E0D6] divide-y divide-[#E5E0D6]">
            {isBuilding && (
              <div className="flex items-center justify-between gap-4 py-3.5 min-h-[56px]">
                <div>
                  <div id="toggle-gables-label" className="text-base font-medium text-[#1F1E1B]">
                    Include gables
                  </div>
                  <div className="text-sm text-[#8E887D]">
                    Add triangular end-wall area from pitch
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.includeGables}
                  aria-labelledby="toggle-gables-label"
                  onClick={() => onIncludeGablesChange(!draft.includeGables)}
                  className="min-w-[52px] min-h-[44px] flex items-center justify-end"
                >
                  <span
                    className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors duration-150 ${
                      draft.includeGables
                        ? 'bg-[#262420] justify-end'
                        : 'bg-[#D6D0C4] justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-[#FAF9F6] block" />
                  </span>
                </button>
              </div>
            )}

            <div className="flex items-center justify-between gap-4 py-3.5 min-h-[56px]">
              <div>
                <div id="toggle-metal-label" className="text-base font-medium text-[#1F1E1B]">
                  Metal surface
                </div>
                <div className="text-sm text-[#8E887D]">Add 15% corrugation coverage factor</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draft.isMetalSurface}
                aria-labelledby="toggle-metal-label"
                onClick={() => onMetalSurfaceChange(!draft.isMetalSurface)}
                className="min-w-[52px] min-h-[44px] flex items-center justify-end"
              >
                <span
                  className={`w-11 h-6 rounded-full p-0.5 flex items-center transition-colors duration-150 ${
                    draft.isMetalSurface
                      ? 'bg-[#262420] justify-end'
                      : 'bg-[#D6D0C4] justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-[#FAF9F6] block" />
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Additional Areas directly on canvas with hairline dividers */}
      <section aria-labelledby="additional-areas-heading" className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 id="additional-areas-heading" className="text-sm font-medium text-[#8E887D]">
            Additional areas
            {draft.additionalAreas.length > 0 ? ` (${draft.additionalAreas.length})` : ''}
          </h2>
        </div>

        {recentlyRemovedArea && (
          <div
            role="status"
            className="px-4 py-2.5 rounded-[9px] bg-[#F2EFE9] border border-[#E5E0D6] text-[#1F1E1B] flex items-center justify-between gap-3 text-sm"
          >
            <span>
              Removed {recentlyRemovedArea.area.type === AreaType.WALL ? 'wall' : 'roof'} area (
              {Math.round(
                recentlyRemovedArea.area.length * recentlyRemovedArea.area.width
              ).toLocaleString()}{' '}
              ft²)
            </span>
            <button
              type="button"
              onClick={onUndoRemoveArea}
              className="min-h-[44px] px-3 rounded-[8px] font-semibold text-[#1F1E1B] hover:bg-[#E5E0D6]/60 inline-flex items-center gap-1.5 shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              Undo
            </button>
          </div>
        )}

        <div className="architectural-list border-t border-b border-[#E5E0D6] divide-y divide-[#E5E0D6]">
          {draft.additionalAreas.map((area, idx) => {
            const sqFt = Math.round(area.length * area.width * 100) / 100;
            return (
              <button
                key={area.id || idx}
                type="button"
                onClick={() => onEditArea(idx)}
                className="w-full min-h-[56px] py-3.5 px-1 flex items-center justify-between gap-3 text-left hover:bg-[#F2EFE9] transition-colors duration-150"
              >
                <div className="min-w-0">
                  <div className="text-base font-medium text-[#1F1E1B] truncate">
                    {area.type === AreaType.WALL ? 'Wall' : 'Roof'}
                    {area.description ? ` · ${area.description}` : ''}
                  </div>
                  <div className="text-sm text-[#8E887D] tabular-nums">
                    {area.length} × {area.width} ft
                  </div>
                </div>
                <span className="text-base font-semibold text-[#1F1E1B] tabular-nums shrink-0">
                  {sqFt.toLocaleString()} ft²
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onAddArea}
            className="w-full min-h-[52px] py-3 px-1 flex items-center gap-2 text-base font-medium text-[#5C5850] hover:text-[#1F1E1B] hover:bg-[#F2EFE9] transition-colors duration-150"
          >
            <Plus className="w-4 h-4" />
            <span>Add additional area</span>
          </button>
        </div>
      </section>
    </div>
  );
};
