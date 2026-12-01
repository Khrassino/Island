import React, { useEffect, useState } from 'react';
import { GameUiActions, GameUiState } from '../game/scenes/SurvivalScene';

interface InventoryPanelsProps {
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

export const InventoryPanels: React.FC<InventoryPanelsProps> = ({
  uiState,
  actions,
}) => {
  const [selectedPlayerSlot, setSelectedPlayerSlot] = useState<number | null>(
    null
  );
  const [selectedContainerSlot, setSelectedContainerSlot] = useState<
    number | null
  >(null);

  const playerSlots = uiState.playerInventory.slots;
  const containerSlots = uiState.openContainer?.inventory.slots ?? [];

  useEffect(() => {
    if (
      selectedPlayerSlot !== null &&
      selectedPlayerSlot >= playerSlots.length
    ) {
      setSelectedPlayerSlot(
        playerSlots.length > 0 ? playerSlots.length - 1 : null
      );
    }
  }, [playerSlots.length, selectedPlayerSlot]);

  useEffect(() => {
    if (
      selectedContainerSlot !== null &&
      selectedContainerSlot >= containerSlots.length
    ) {
      setSelectedContainerSlot(
        containerSlots.length > 0 ? containerSlots.length - 1 : null
      );
    }
  }, [containerSlots.length, selectedContainerSlot]);

  const showPlayerPanel = uiState.inventoryOpen;
  const showContainerPanel = uiState.openContainer !== null;

  if (!showPlayerPanel && !showContainerPanel && !uiState.notice) {
    return null;
  }

  const activePlayerSlot =
    selectedPlayerSlot !== null ? playerSlots[selectedPlayerSlot] ?? null : null;
  const activeContainerSlot =
    selectedContainerSlot !== null
      ? containerSlots[selectedContainerSlot] ?? null
      : null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-20 flex flex-col items-end justify-start gap-2 p-3"
    >
      {uiState.notice && (
        <div
          onMouseDown={stopUiEvent}
          onPointerDown={stopUiEvent}
          onClick={stopUiEvent}
          className="pointer-events-auto border border-[#8f523d] bg-[#1c1a17]/95 px-3 py-1.5 text-xs text-[#efe7d6] shadow-md"
        >
          {uiState.notice}
        </div>
      )}

      {(showPlayerPanel || showContainerPanel) && (
        <div
          onMouseDown={stopUiEvent}
          onPointerDown={stopUiEvent}
          onClick={stopUiEvent}
          onWheel={stopUiEvent}
          className="pointer-events-auto flex max-w-full flex-wrap items-start justify-end gap-3"
        >
          {showPlayerPanel && (
            <section className="w-64 border border-[#4a372a] bg-[#1c1a17]/95 p-2.5 text-xs text-[#e5dcc9] shadow-lg">
              <header className="mb-2 flex items-center justify-between border-b border-[#3b3228] pb-1.5">
                <span className="font-semibold tracking-wide text-[#c4b8a0]">
                  Inventário
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[#9c8459]">
                    {uiState.playerInventory.currentWeight.toFixed(1)} /{' '}
                    {uiState.playerInventory.maxWeight.toFixed(1)} kg
                  </span>
                  <button
                    type="button"
                    onClick={(e) =>
                      runButtonAction(e, () => actions.toggleInventory())
                    }
                    className="border border-[#4a372a] bg-[#2a251f] px-1.5 py-0.5 text-[10px] text-[#c4b8a0] hover:bg-[#3a332b]"
                  >
                    I
                  </button>
                </div>
              </header>

              {playerSlots.length === 0 ? (
                <p className="py-3 text-center text-[11px] text-[#8b8374]">
                  Inventário vazio
                </p>
              ) : (
                <ul className="max-h-52 space-y-1 overflow-y-auto pr-0.5">
                  {playerSlots.map((slot) => {
                    const isSelected = selectedPlayerSlot === slot.index;
                    return (
                      <li key={`${slot.itemId}-${slot.index}`}>
                        <button
                          type="button"
                          onClick={(e) =>
                            runButtonAction(e, () =>
                              setSelectedPlayerSlot(
                                isSelected ? null : slot.index
                              )
                            )
                          }
                          className={`flex w-full items-center justify-between border px-2 py-1 text-left ${
                            isSelected
                              ? 'border-[#9c8459] bg-[#332a20]'
                              : 'border-[#2f2922] bg-[#24201b] hover:border-[#4a372a]'
                          }`}
                        >
                          <div className="min-w-0 pr-2">
                            <div className="truncate font-medium text-[#efe7d6]">
                              {slot.name}{' '}
                              <span className="text-[#9c8459]">
                                x{slot.quantity}
                              </span>
                            </div>
                            <div className="text-[10px] text-[#8b8374]">
                              {slot.category}
                            </div>
                          </div>
                          <span className="shrink-0 text-[11px] text-[#b09f7c]">
                            {slot.totalWeight.toFixed(1)} kg
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {activePlayerSlot && (
                <div className="mt-2 border-t border-[#3b3228] pt-2">
                  <div className="mb-1.5 truncate text-[11px] text-[#b09f7c]">
                    Selecionado: {activePlayerSlot.name} (x
                    {activePlayerSlot.quantity})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activePlayerSlot.useLabel && (
                      <button
                        type="button"
                        onClick={(e) =>
                          runButtonAction(e, () =>
                            actions.useItem(activePlayerSlot.index)
                          )
                        }
                        className="border border-[#7a5e48] bg-[#4a372a] px-2 py-1 text-[11px] font-medium text-[#efe7d6] hover:bg-[#614937]"
                      >
                        {activePlayerSlot.useLabel}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) =>
                        runButtonAction(e, () =>
                          actions.dropItem(activePlayerSlot.index, 'one')
                        )
                      }
                      className="border border-[#5a4b3c] bg-[#33251c] px-2 py-1 text-[11px] text-[#efe7d6] hover:bg-[#4a372a]"
                    >
                      Largar 1
                    </button>
                    {activePlayerSlot.quantity > 1 && (
                      <button
                        type="button"
                        onClick={(e) =>
                          runButtonAction(e, () =>
                            actions.dropItem(activePlayerSlot.index, 'all')
                          )
                        }
                        className="border border-[#5a4b3c] bg-[#33251c] px-2 py-1 text-[11px] text-[#efe7d6] hover:bg-[#4a372a]"
                      >
                        Largar tudo
                      </button>
                    )}
                    {showContainerPanel && (
                      <>
                        <button
                          type="button"
                          onClick={(e) =>
                            runButtonAction(e, () =>
                              actions.transferToContainer(
                                activePlayerSlot.index,
                                'one'
                              )
                            )
                          }
                          className="border border-[#5e6e4e] bg-[#2b3822] px-2 py-1 text-[11px] text-[#efe7d6] hover:bg-[#3a4b2d]"
                        >
                          Guardar 1
                        </button>
                        {activePlayerSlot.quantity > 1 && (
                          <button
                            type="button"
                            onClick={(e) =>
                              runButtonAction(e, () =>
                                actions.transferToContainer(
                                  activePlayerSlot.index,
                                  'all'
                                )
                              )
                            }
                            className="border border-[#5e6e4e] bg-[#2b3822] px-2 py-1 text-[11px] text-[#efe7d6] hover:bg-[#3a4b2d]"
                          >
                            Guardar tudo
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {showContainerPanel && uiState.openContainer && (
            <section className="w-64 border border-[#614937] bg-[#1c1a17]/95 p-2.5 text-xs text-[#e5dcc9] shadow-lg">
              <header className="mb-2 flex items-center justify-between border-b border-[#3b3228] pb-1.5">
                <span className="truncate pr-2 font-semibold tracking-wide text-[#c4b8a0]">
                  {uiState.openContainer.name}
                </span>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-[11px] text-[#9c8459]">
                    {uiState.openContainer.inventory.currentWeight.toFixed(1)} /{' '}
                    {uiState.openContainer.inventory.maxWeight.toFixed(1)} kg
                  </span>
                  <button
                    type="button"
                    onClick={(e) =>
                      runButtonAction(e, () => actions.closeContainer())
                    }
                    className="border border-[#4a372a] bg-[#2a251f] px-1.5 py-0.5 text-[10px] text-[#c4b8a0] hover:bg-[#3a332b]"
                  >
                    X
                  </button>
                </div>
              </header>

              {containerSlots.length === 0 ? (
                <p className="py-3 text-center text-[11px] text-[#8b8374]">
                  Caixa vazia
                </p>
              ) : (
                <ul className="max-h-52 space-y-1 overflow-y-auto pr-0.5">
                  {containerSlots.map((slot) => {
                    const isSelected = selectedContainerSlot === slot.index;
                    return (
                      <li key={`c-${slot.itemId}-${slot.index}`}>
                        <button
                          type="button"
                          onClick={(e) =>
                            runButtonAction(e, () =>
                              setSelectedContainerSlot(
                                isSelected ? null : slot.index
                              )
                            )
                          }
                          className={`flex w-full items-center justify-between border px-2 py-1 text-left ${
                            isSelected
                              ? 'border-[#9c8459] bg-[#332a20]'
                              : 'border-[#2f2922] bg-[#24201b] hover:border-[#4a372a]'
                          }`}
                        >
                          <div className="min-w-0 pr-2">
                            <div className="truncate font-medium text-[#efe7d6]">
                              {slot.name}{' '}
                              <span className="text-[#9c8459]">
                                x{slot.quantity}
                              </span>
                            </div>
                            <div className="text-[10px] text-[#8b8374]">
                              {slot.category}
                            </div>
                          </div>
                          <span className="shrink-0 text-[11px] text-[#b09f7c]">
                            {slot.totalWeight.toFixed(1)} kg
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {activeContainerSlot && (
                <div className="mt-2 border-t border-[#3b3228] pt-2">
                  <div className="mb-1.5 truncate text-[11px] text-[#b09f7c]">
                    Selecionado: {activeContainerSlot.name} (x
                    {activeContainerSlot.quantity})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={(e) =>
                        runButtonAction(e, () =>
                          actions.transferFromContainer(
                            activeContainerSlot.index,
                            'one'
                          )
                        )
                      }
                      className="border border-[#5e6e4e] bg-[#2b3822] px-2 py-1 text-[11px] text-[#efe7d6] hover:bg-[#3a4b2d]"
                    >
                      Pegar 1
                    </button>
                    {activeContainerSlot.quantity > 1 && (
                      <button
                        type="button"
                        onClick={(e) =>
                          runButtonAction(e, () =>
                            actions.transferFromContainer(
                              activeContainerSlot.index,
                              'all'
                            )
                          )
                        }
                        className="border border-[#5e6e4e] bg-[#2b3822] px-2 py-1 text-[11px] text-[#efe7d6] hover:bg-[#3a4b2d]"
                      >
                        Pegar tudo
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
};
