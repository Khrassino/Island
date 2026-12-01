import { useEffect, useRef, useState } from 'react';
import { InventoryPanels } from './components/InventoryPanels';
import { SavePanel } from './components/SavePanel';
import { SurvivalHud } from './components/SurvivalHud';
import { createSurvivalGame } from './game/createSurvivalGame';
import { GameUiActions, GameUiState } from './game/scenes/SurvivalScene';
import { TIME_CONFIG } from './game/time/TimeConfig';

const INITIAL_UI_STATE: GameUiState = {
  inventoryOpen: false,
  debugPanelOpen: false,
  savePanelOpen: false,
  debugTimeScale: 1,
  isSleeping: false,
  isVaulting: false,
  clock: {
    day: TIME_CONFIG.initialDay,
    hour: TIME_CONFIG.initialHour,
    minute: TIME_CONFIG.initialMinute,
    minuteOfDay: TIME_CONFIG.initialHour * 60 + TIME_CONFIG.initialMinute,
    formattedDay: `Dia ${TIME_CONFIG.initialDay}`,
    formattedTime: `${String(TIME_CONFIG.initialHour).padStart(2, '0')}:${String(TIME_CONFIG.initialMinute).padStart(2, '0')}`,
    phase: 'day',
    phaseLabel: 'Dia',
    dayDurationRealMs: TIME_CONFIG.defaultDayDurationRealMs,
  },
  needs: {
    health: 100,
    hunger: 100,
    thirst: 100,
    energy: 100,
    sleep: 100,
    isDead: false,
    warnings: [],
  },
  playerInventory: {
    slots: [],
    currentWeight: 0,
    maxWeight: 4.0,
  },
  openContainer: null,
  notice: null,
  saveSlots: [],
  savePanelBusy: false,
  savePanelFeedback: null,
};

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [uiActions, setUiActions] = useState<GameUiActions | null>(null);
  const [uiState, setUiState] = useState<GameUiState>(INITIAL_UI_STATE);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const handle = createSurvivalGame(container, (nextState) => {
      setUiState(nextState);
    });
    setUiActions(handle.actions);

    return () => {
      setUiActions(null);
      handle.destroy();
    };
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#1c221b]">
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="Área de jogo"
      />
      {uiActions && (
        <>
          <SurvivalHud uiState={uiState} actions={uiActions} />
          <InventoryPanels uiState={uiState} actions={uiActions} />
          <SavePanel uiState={uiState} actions={uiActions} />
        </>
      )}
      <div className="pointer-events-none fixed bottom-3 left-3 text-xs tracking-wide text-[#d4cbb8]/75 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
        WASD Mover · Shift Correr · E Interagir · Espaço Pular · I Inventário · P Salvar · V Visão · F3 Depurar
      </div>
    </main>
  );
}
