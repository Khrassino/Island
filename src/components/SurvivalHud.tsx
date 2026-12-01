import React from 'react';
import { ALL_ITEM_IDS, getItemDefinition } from '../game/items/ItemData';
import { SurvivalStatKey } from '../game/needs/SurvivalNeeds';
import { GameUiActions, GameUiState } from '../game/scenes/SurvivalScene';

interface SurvivalHudProps {
  uiState: GameUiState;
  actions: GameUiActions;
}

function stopUiEvent(e: React.SyntheticEvent): void {
  e.stopPropagation();
}

function runButtonAction(
  e: React.MouseEvent<HTMLButtonElement>,
  fn: () => void
): void {
  e.stopPropagation();
  e.currentTarget.blur();
  fn();
}

const STAT_ROWS: Array<{
  key: SurvivalStatKey;
  label: string;
  barColor: string;
}> = [
  { key: 'health', label: 'Saúde', barColor: 'bg-[#8f523d]' },
  { key: 'hunger', label: 'Fome', barColor: 'bg-[#9c8459]' },
  { key: 'thirst', label: 'Sede', barColor: 'bg-[#455f66]' },
  { key: 'energy', label: 'Energia', barColor: 'bg-[#5e6e4e]' },
  { key: 'sleep', label: 'Sono', barColor: 'bg-[#777a73]' },
];

const TIME_SCALES = [1, 2, 5, 10, 25];

const DEBUG_HOURS: Array<{ label: string; hour: number; minute: number }> = [
  { label: '05:30', hour: 5, minute: 30 },
  { label: '12:00', hour: 12, minute: 0 },
  { label: '18:15', hour: 18, minute: 15 },
  { label: '22:30', hour: 22, minute: 30 },
];

export const SurvivalHud: React.FC<SurvivalHudProps> = ({
  uiState,
  actions,
}) => {
  const { needs, clock } = uiState;

  return (
    <>
      {/* Top-left: World clock + Simple status bars with numbers + low warnings */}
      <div className="pointer-events-none fixed top-3 left-3 z-20 flex flex-col gap-2">
        <div className="w-52 border border-[#4a372a] bg-[#1c1a17]/90 px-2 py-1.5 text-[11px] text-[#e5dcc9] shadow-md">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#efe7d6]">
              {clock.formattedDay} · {clock.formattedTime}
            </span>
            <span className="text-[10px] text-[#b09f7c]">
              {clock.phaseLabel}
            </span>
          </div>
          {uiState.savePanelOpen && (
            <div className="mt-0.5 text-[10px] text-[#9c8459]">Pausado</div>
          )}
        </div>

        <div className="w-52 border border-[#4a372a] bg-[#1c1a17]/90 p-2 text-[11px] text-[#e5dcc9] shadow-md">
          <div className="space-y-1.5">
            {STAT_ROWS.map((row) => {
              const value = needs[row.key];
              return (
                <div key={row.key}>
                  <div className="mb-0.5 flex items-center justify-between">
                    <span className="text-[#c4b8a0]">{row.label}</span>
                    <span className="tabular-nums text-[#efe7d6]">
                      {value}/100
                    </span>
                  </div>
                  <div className="h-2 w-full bg-[#2b2620]">
                    <div
                      className={`h-full transition-[width] duration-100 ${row.barColor}`}
                      style={{ width: `${value}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          {uiState.debugTimeScale > 1 && (
            <div className="mt-1.5 border-t border-[#3b3228] pt-1 text-[10px] text-[#9c8459]">
              Tempo: {uiState.debugTimeScale}x
            </div>
          )}
        </div>

        {needs.warnings.length > 0 && !needs.isDead && (
          <div className="w-52 border border-[#8f523d] bg-[#1c1a17]/90 px-2 py-1.5 text-[11px] text-[#e8c6b8] shadow-md">
            <ul className="space-y-0.5">
              {needs.warnings.map((warning) => (
                <li key={warning}>• {warning}</li>
              ))}
            </ul>
          </div>
        )}

        {uiState.isSleeping && !needs.isDead && (
          <div
            onMouseDown={stopUiEvent}
            onPointerDown={stopUiEvent}
            onClick={stopUiEvent}
            className="pointer-events-auto flex w-52 items-center justify-between border border-[#5e6e4e] bg-[#1c1a17]/95 px-2 py-1.5 text-[11px] text-[#efe7d6] shadow-md"
          >
            <span>Dormindo...</span>
            <button
              type="button"
              onClick={(e) => runButtonAction(e, () => actions.wakeUp())}
              className="border border-[#5e6e4e] bg-[#2b3822] px-2 py-0.5 text-[11px] text-[#efe7d6] hover:bg-[#3a4b2d]"
            >
              Acordar
            </button>
          </div>
        )}
      </div>

      {/* F3 Debug Panel */}
      {uiState.debugPanelOpen && !needs.isDead && (
        <div
          onMouseDown={stopUiEvent}
          onPointerDown={stopUiEvent}
          onClick={stopUiEvent}
          onWheel={stopUiEvent}
          className="pointer-events-auto fixed bottom-10 left-3 z-30 w-72 border border-[#614937] bg-[#1c1a17]/95 p-2.5 text-xs text-[#e5dcc9] shadow-xl"
        >
          <header className="mb-2 flex items-center justify-between border-b border-[#3b3228] pb-1">
            <span className="font-semibold text-[#c4b8a0]">
              Depuração (F3)
            </span>
            <button
              type="button"
              onClick={(e) =>
                runButtonAction(e, () => actions.toggleDebugPanel())
              }
              className="border border-[#4a372a] bg-[#2a251f] px-1.5 py-0.5 text-[10px] text-[#c4b8a0] hover:bg-[#3a332b]"
            >
              Fechar
            </button>
          </header>

          <div className="mb-2.5 space-y-1.5">
            {STAT_ROWS.map((row) => {
              const value = needs[row.key];
              return (
                <div key={row.key} className="flex items-center gap-2">
                  <span className="w-12 text-[11px] text-[#c4b8a0]">
                    {row.label}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={value}
                    onChange={(e) => {
                      actions.setDebugStat(row.key, Number(e.target.value));
                      e.currentTarget.blur();
                    }}
                    className="h-1.5 flex-1 cursor-pointer accent-[#9c8459]"
                  />
                  <span className="w-7 text-right text-[11px] tabular-nums text-[#efe7d6]">
                    {value}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mb-2.5 border-t border-[#3b3228] pt-2">
            <div className="mb-1 text-[11px] text-[#b09f7c]">
              Velocidade do tempo
            </div>
            <div className="flex flex-wrap gap-1">
              {TIME_SCALES.map((scale) => (
                <button
                  key={scale}
                  type="button"
                  onClick={(e) =>
                    runButtonAction(e, () => actions.setDebugTimeScale(scale))
                  }
                  className={`border px-2 py-0.5 text-[11px] ${
                    uiState.debugTimeScale === scale
                      ? 'border-[#9c8459] bg-[#4a372a] text-[#efe7d6]'
                      : 'border-[#3b3228] bg-[#24201b] text-[#c4b8a0] hover:border-[#5a4b3c]'
                  }`}
                >
                  {scale}x
                </button>
              ))}
            </div>
          </div>

          <div className="mb-2.5 border-t border-[#3b3228] pt-2">
            <div className="mb-1 text-[11px] text-[#b09f7c]">
              Hora do dia
            </div>
            <div className="flex flex-wrap gap-1">
              {DEBUG_HOURS.map((entry) => (
                <button
                  key={entry.label}
                  type="button"
                  onClick={(e) =>
                    runButtonAction(e, () =>
                      actions.setDebugTimeOfDay(entry.hour, entry.minute)
                    )
                  }
                  className="border border-[#3b3228] bg-[#24201b] px-2 py-0.5 text-[11px] text-[#c4b8a0] hover:border-[#9c8459] hover:text-[#efe7d6]"
                >
                  {entry.label}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-[#3b3228] pt-2">
            <div className="mb-1 text-[11px] text-[#b09f7c]">
              Adicionar item
            </div>
            <div className="flex flex-wrap gap-1">
              {ALL_ITEM_IDS.map((itemId) => {
                const def = getItemDefinition(itemId);
                return (
                  <button
                    key={itemId}
                    type="button"
                    onClick={(e) =>
                      runButtonAction(e, () => actions.debugAddItem(itemId, 1))
                    }
                    className="border border-[#3b3228] bg-[#24201b] px-1.5 py-0.5 text-[10px] text-[#efe7d6] hover:border-[#9c8459] hover:bg-[#332a20]"
                  >
                    + {def.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Death Overlay */}
      {needs.isDead && !uiState.savePanelOpen && (
        <div
          onMouseDown={stopUiEvent}
          onPointerDown={stopUiEvent}
          onClick={stopUiEvent}
          className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/70"
        >
          <div className="border border-[#8f523d] bg-[#1c1a17] px-6 py-5 text-center shadow-2xl">
            <h2 className="mb-3 text-base font-semibold text-[#efe7d6]">
              Você não sobreviveu
            </h2>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={(e) => runButtonAction(e, () => actions.restartGame())}
                className="border border-[#9c8459] bg-[#4a372a] px-4 py-1.5 text-xs font-medium text-[#efe7d6] hover:bg-[#614937]"
              >
                Reiniciar teste
              </button>
              <button
                type="button"
                onClick={(e) =>
                  runButtonAction(e, () => actions.toggleSavePanel())
                }
                className="border border-[#614937] bg-[#2a251f] px-3 py-1.5 text-xs text-[#c4b8a0] hover:bg-[#3a332b]"
              >
                Carregar (P)
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
