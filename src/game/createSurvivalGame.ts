import Phaser from 'phaser';
import {
  GameUiActions,
  GameUiState,
  SurvivalScene,
} from './scenes/SurvivalScene';

export interface SurvivalGameHandle {
  game: Phaser.Game;
  actions: GameUiActions;
  destroy: () => void;
}

export function createSurvivalGame(
  parent: HTMLElement,
  onUiStateChange?: (state: GameUiState) => void
): SurvivalGameHandle {
  const scene = new SurvivalScene(onUiStateChange);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: parent.clientWidth || window.innerWidth,
    height: parent.clientHeight || window.innerHeight,
    backgroundColor: '#1c221b',
    pixelArt: true,
    antialias: false,
    roundPixels: true,
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.NO_CENTER,
    },
    physics: {
      default: 'arcade',
      arcade: {
        gravity: { x: 0, y: 0 },
        debug: false,
      },
    },
    scene: [scene],
  });

  return {
    game,
    actions: scene.getUiActions(),
    destroy: () => game.destroy(true),
  };
}
