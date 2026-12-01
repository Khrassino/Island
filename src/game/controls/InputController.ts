import Phaser from 'phaser';
import { MoveVector } from '../types';

/**
 * Common movement and optional aim/action interface shared by Player input and future NPC controllers.
 */
export interface CharacterController {
  getMoveVector(): MoveVector;
  isSprintHeld?(): boolean;
  getAimWorldPoint?(camera: Phaser.Cameras.Scene2D.Camera): { x: number; y: number } | null;
  consumeInteractPress?(): boolean;
  consumeVaultPress?(): boolean;
  consumeInventoryTogglePress?(): boolean;
  consumeDebugTogglePress?(): boolean;
  consumeSavePanelTogglePress?(): boolean;
  resetKeys?(): void;
  destroy?(): void;
}

/**
 * WASD 8-directional keyboard + Shift sprint + mouse-aim controller with normalized
 * diagonal velocity and window-blur key reset so held keys never stick.
 */
export class KeyboardInputController implements CharacterController {
  private readonly scene: Phaser.Scene;
  private readonly keys: {
    w: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
    shift: Phaser.Input.Keyboard.Key;
    e: Phaser.Input.Keyboard.Key;
    space: Phaser.Input.Keyboard.Key;
    i: Phaser.Input.Keyboard.Key;
    f3: Phaser.Input.Keyboard.Key;
    p: Phaser.Input.Keyboard.Key;
  };
  private readonly onWindowBlur: () => void;
  private readonly onKeyDown: (event: KeyboardEvent) => void;
  private hasPointerMoved = false;
  private readonly onPointerMove: () => void;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    const keyboard = scene.input.keyboard;
    if (!keyboard) {
      throw new Error('Keyboard plugin is required for KeyboardInputController');
    }

    this.keys = {
      w: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      a: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      s: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      d: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      shift: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT),
      e: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E),
      space: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      i: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.I),
      f3: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.F3),
      p: keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.P),
    };

    // Prevent browser Find dialog when toggling F3 debug panel
    this.onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'F3') {
        event.preventDefault();
      }
    };
    window.addEventListener('keydown', this.onKeyDown);

    this.onPointerMove = () => {
      this.hasPointerMoved = true;
    };
    this.scene.input.on(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove);

    this.onWindowBlur = () => {
      this.resetKeys();
    };
    window.addEventListener('blur', this.onWindowBlur);
  }

  public getMoveVector(): MoveVector {
    let dx = 0;
    let dy = 0;

    if (this.keys.a.isDown) dx -= 1;
    if (this.keys.d.isDown) dx += 1;
    if (this.keys.w.isDown) dy -= 1;
    if (this.keys.s.isDown) dy += 1;

    if (dx !== 0 && dy !== 0) {
      const length = Math.hypot(dx, dy);
      dx /= length;
      dy /= length;
    }

    return { x: dx, y: dy };
  }

  public isSprintHeld(): boolean {
    return this.keys.shift.isDown;
  }

  public getAimWorldPoint(
    camera: Phaser.Cameras.Scene2D.Camera
  ): { x: number; y: number } | null {
    if (!this.hasPointerMoved) {
      return null;
    }
    const pointer = this.scene.input.activePointer;
    const worldPoint = camera.getWorldPoint(pointer.x, pointer.y);
    return { x: worldPoint.x, y: worldPoint.y };
  }

  public consumeInteractPress(): boolean {
    return Phaser.Input.Keyboard.JustDown(this.keys.e);
  }

  public consumeVaultPress(): boolean {
    return Phaser.Input.Keyboard.JustDown(this.keys.space);
  }

  public consumeInventoryTogglePress(): boolean {
    return Phaser.Input.Keyboard.JustDown(this.keys.i);
  }

  public consumeDebugTogglePress(): boolean {
    return Phaser.Input.Keyboard.JustDown(this.keys.f3);
  }

  public consumeSavePanelTogglePress(): boolean {
    return Phaser.Input.Keyboard.JustDown(this.keys.p);
  }

  public resetKeys(): void {
    this.keys.w.reset();
    this.keys.a.reset();
    this.keys.s.reset();
    this.keys.d.reset();
    this.keys.shift.reset();
    this.keys.e.reset();
    this.keys.space.reset();
    this.keys.i.reset();
    this.keys.f3.reset();
    this.keys.p.reset();
  }

  public destroy(): void {
    this.scene.input.off(Phaser.Input.Events.POINTER_MOVE, this.onPointerMove);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('blur', this.onWindowBlur);
  }
}
