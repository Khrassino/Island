import React, { useRef, useState } from 'react';
import {
  ManualSaveSlotId,
  SaveSlotId,
  SaveSlotSummary,
} from '../game/save/SaveTypes';
import { GameUiActions, GameUiState } from '../game/scenes/SurvivalScene';

interface SavePanelProps {
  uiState: GameUiState;
  actions: GameUiActions;
}

type PendingConfirmation =
  | { kind: 'overwrite'; slotId: ManualSaveSlotId; label: string }
  | { kind: 'delete'; slotId: SaveSlotId; label: string }
  | { kind: 'new_game' };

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

function formatSavedDate(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const SavePanel: React.FC<SavePanelProps> = ({ uiState, actions }) => {
  const [confirmState, setConfirmState] = useState<PendingConfirmation | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!uiState.savePanelOpen) {
    return null;
  }

  const cannotSaveReason = uiState.needs.isDead
    ? 'Não é possível salvar após a morte.'
    : uiState.isVaulting
      ? 'Não é possível salvar durante um salto.'
      : null;

  const handleSlotSaveClick = (slot: SaveSlotSummary) => {
    if (cannotSaveReason || uiState.savePanelBusy || slot.isAutosave) {
      return;
    }
    const manualId = slot.slotId as ManualSaveSlotId;
    if (slot.occupied) {
      setConfirmState({
        kind: 'overwrite',
        slotId: manualId,
        label: slot.label,
      });
      return;
    }
    setConfirmState(null);
    actions.saveToSlot(manualId);
  };

  const handleConfirm = () => {
    if (!confirmState) return;
    const current = confirmState;
    setConfirmState(null);

    if (current.kind === 'overwrite') {
      actions.saveToSlot(current.slotId);
    } else if (current.kind === 'delete') {
      actions.deleteSlot(current.slotId);
    } else if (current.kind === 'new_game') {
      actions.startNewGame();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      setConfirmState(null);
      actions.importSaveJson(text);
    } catch {
      // Fall back to empty invalid payload so validator/scene reports readable error
      actions.importSaveJson('');
    }
  };

  return (
    <div
      onMouseDown={stopUiEvent}
      onPointerDown={stopUiEvent}
      onClick={stopUiEvent}
      onWheel={stopUiEvent}
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3"
    >
      <section className="w-full max-w-md border border-[#614937] bg-[#1c1a17]/95 p-3 text-xs text-[#e5dcc9] shadow-2xl">
        <header className="mb-2.5 flex items-center justify-between border-b border-[#3b3228] pb-2">
          <div>
            <h2 className="text-sm font-semibold text-[#efe7d6]">
              Salvamento e Jogo
            </h2>
            <p className="text-[11px] text-[#9c8459]">
              Jogo pausado · {uiState.clock.formattedDay} ·{' '}
              {uiState.clock.formattedTime}
            </p>
          </div>
          <button
            type="button"
            onClick={(e) => runButtonAction(e, () => actions.toggleSavePanel())}
            className="border border-[#4a372a] bg-[#2a251f] px-2 py-1 text-[11px] text-[#c4b8a0] hover:bg-[#3a332b]"
          >
            Fechar (P)
          </button>
        </header>

        {cannotSaveReason && (
          <div className="mb-2 border border-[#8f523d]/80 bg-[#2d1d17] px-2 py-1 text-[11px] text-[#e8c6b8]">
            {cannotSaveReason}
          </div>
        )}

        {uiState.savePanelFeedback && (
          <div
            className={`mb-2 border px-2 py-1 text-[11px] ${
              uiState.savePanelFeedback.kind === 'error'
                ? 'border-[#8f523d] bg-[#2d1d17] text-[#e8c6b8]'
                : 'border-[#5e6e4e] bg-[#232b1e] text-[#d9e5ce]'
            }`}
          >
            {uiState.savePanelFeedback.message}
          </div>
        )}

        {confirmState && (
          <div className="mb-2.5 border border-[#9c8459] bg-[#2a241b] p-2 text-[11px]">
            <p className="mb-2 text-[#efe7d6]">
              {confirmState.kind === 'overwrite' &&
                `Sobrescrever o salvamento em "${confirmState.label}"?`}
              {confirmState.kind === 'delete' &&
                `Apagar permanentemente "${confirmState.label}"?`}
              {confirmState.kind === 'new_game' &&
                'Iniciar um novo jogo? Todo progresso não salvo será perdido.'}
            </p>
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={(e) => runButtonAction(e, () => setConfirmState(null))}
                className="border border-[#4a372a] bg-[#24201b] px-2.5 py-0.5 text-[#c4b8a0] hover:bg-[#332a20]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={(e) => runButtonAction(e, handleConfirm)}
                className="border border-[#8f523d] bg-[#4a2b21] px-2.5 py-0.5 text-[#efe7d6] hover:bg-[#63392b]"
              >
                Confirmar
              </button>
            </div>
          </div>
        )}

        <div className="space-y-2">
          {uiState.saveSlots.map((slot) => (
            <div
              key={slot.slotId}
              className="border border-[#3b3228] bg-[#24201b] p-2"
            >
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="font-medium text-[#efe7d6]">{slot.label}</span>
                {slot.occupied ? (
                  slot.corrupted ? (
                    <span className="text-[10px] text-[#e8c6b8]">
                      Arquivo corrompido
                    </span>
                  ) : (
                    <span className="text-[10px] text-[#b09f7c]">
                      Dia {slot.day} · {slot.formattedTime} · Saúde{' '}
                      {slot.playerHealth ?? '?'}% ·{' '}
                      {formatSavedDate(slot.savedAt)}
                    </span>
                  )
                ) : (
                  <span className="text-[10px] text-[#777a73]">Vazio</span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {!slot.isAutosave && (
                  <button
                    type="button"
                    disabled={Boolean(cannotSaveReason) || uiState.savePanelBusy}
                    onClick={(e) =>
                      runButtonAction(e, () => handleSlotSaveClick(slot))
                    }
                    className="border border-[#5e6e4e] bg-[#2b3822] px-2 py-0.5 text-[11px] text-[#efe7d6] hover:bg-[#3a4b2d] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Salvar
                  </button>
                )}

                <button
                  type="button"
                  disabled={
                    !slot.occupied || slot.corrupted || uiState.savePanelBusy
                  }
                  onClick={(e) =>
                    runButtonAction(e, () => {
                      setConfirmState(null);
                      actions.loadFromSlot(slot.slotId);
                    })
                  }
                  className="border border-[#614937] bg-[#332a20] px-2 py-0.5 text-[11px] text-[#efe7d6] hover:bg-[#4a372a] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Carregar
                </button>

                <button
                  type="button"
                  disabled={!slot.occupied || uiState.savePanelBusy}
                  onClick={(e) =>
                    runButtonAction(e, () =>
                      setConfirmState({
                        kind: 'delete',
                        slotId: slot.slotId,
                        label: slot.label,
                      })
                    )
                  }
                  className="border border-[#8f523d]/80 bg-[#2d1d17] px-2 py-0.5 text-[11px] text-[#e8c6b8] hover:bg-[#422a21] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Apagar
                </button>

                <button
                  type="button"
                  disabled={
                    !slot.occupied || slot.corrupted || uiState.savePanelBusy
                  }
                  onClick={(e) =>
                    runButtonAction(e, () =>
                      actions.exportSlotJson(slot.slotId)
                    )
                  }
                  className="border border-[#455f66] bg-[#222c30] px-2 py-0.5 text-[11px] text-[#d4e0e3] hover:bg-[#2f3d42] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Exportar JSON
                </button>
              </div>
            </div>
          ))}
        </div>

        <footer className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#3b3228] pt-2.5">
          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={uiState.savePanelBusy}
              onClick={(e) =>
                runButtonAction(e, () => fileInputRef.current?.click())
              }
              className="border border-[#455f66] bg-[#222c30] px-2.5 py-1 text-[11px] text-[#d4e0e3] hover:bg-[#2f3d42] disabled:opacity-40"
            >
              Importar JSON
            </button>
          </div>

          <button
            type="button"
            disabled={uiState.savePanelBusy}
            onClick={(e) =>
              runButtonAction(e, () => setConfirmState({ kind: 'new_game' }))
            }
            className="border border-[#8f523d] bg-[#3d231b] px-2.5 py-1 text-[11px] text-[#efe7d6] hover:bg-[#573226] disabled:opacity-40"
          >
            Novo jogo
          </button>
        </footer>
      </section>
    </div>
  );
};
